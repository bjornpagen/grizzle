import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { BuilderFault } from "#compiler/core/causes.ts"
import { malformedBy, malformedDescription } from "#compiler/core/errors.ts"
import { captureLoc, type SourceLoc } from "#compiler/core/loc.ts"
import { builtMark } from "#compiler/core/phantom.ts"
import type { OpenExpr } from "#compiler/ir/open.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { scalarTerm } from "#compiler/scalar/compute/builders.ts"
import { plainColumns } from "#compiler/scalar/compute/tables.ts"
import {
	type GuardValue,
	guarded,
	predicateExpr,
	registerGuard,
	type ScalarTerm,
	type TermCarrier,
	typedTermOf
} from "#compiler/scalar/compute/term.ts"
import { meets } from "#compiler/scalar/compute/types.ts"
import { literalDescFor } from "#compiler/scalar/literal.ts"
import { plainType } from "#compiler/scalar/native.ts"
import type { SqlTag } from "#compiler/scalar/registry.ts"
import { describeFault } from "#compiler/scalar/values/fault.ts"

/** A value a closed read delivers: its declared type and its carrier, the column that reads its cell and its SQL type. */
export interface ClosedValueTyping {
	readonly type: ScalarType
	readonly carrier: TermCarrier
}

/**
 * What the closed reads of one closed relation are typed by, which its builder resolved from the relation's own field
 * descriptors: its name; each key field in key order, its name and the declared type an argument at its position meets
 * or a handle literal there is of, which C.at and C.has read in full and C.row but its last; each field's declared
 * type; the payload fields, the ones C.at reads; and the set C.row delivers, over the last key field's roster.
 */
export interface ClosedReadTyping {
	readonly relation: string
	readonly key: NonEmptyReadonlyArray<{ readonly field: string; readonly type: ScalarType }>
	readonly types: ReadonlyMap<string, ScalarType>
	readonly payload: ReadonlySet<string>
	readonly row: ClosedValueTyping
}

/** A refusal at the read's own location, which names the relation it reads. */
function refuse(loc: SourceLoc, fault: BuilderFault): never {
	throw malformedBy(loc, { kind: "builder", fault })
}

/**
 * The argument at one key position: a term that meets the key field's type, or a JavaScript value, which is a literal of
 * that type, a handle of the field's roster. A predicate is no key value.
 */
const keyArgument = (
	value: unknown,
	position: { readonly field: string; readonly type: ScalarType },
	loc: SourceLoc
): OpenExpr => {
	const term = typedTermOf(value)
	if (term !== undefined) {
		if (!meets(term.type, position.type)) {
			return refuse(loc, { kind: "keyValueType", field: position.field })
		}
		return term.expr
	}
	if (predicateExpr(value) !== undefined) {
		return refuse(loc, { kind: "keyValuePredicate", field: position.field })
	}
	const literal = literalDescFor(position.type, value)
	if (!literal.ok) {
		throw malformedDescription(loc, `${position.field}: ${describeFault(literal.error)}`)
	}
	return { kind: "literal", value: literal.value }
}

/** A read whose arguments are not one per key position it reads, refused with the count it needs. */
const miscounted = (loc: SourceLoc, what: string, positions: number): never =>
	refuse(loc, { kind: "keyValues", read: what, count: positions })

/** C.row's arguments, its key prefix: one per key field but the last, in key order (keyArgument). */
const prefixArguments = (
	args: ReadonlyArray<unknown>,
	prefix: ReadonlyArray<{ readonly field: string; readonly type: ScalarType }>,
	loc: SourceLoc,
	what: string
): ReadonlyArray<OpenExpr> =>
	args.length === prefix.length
		? prefix.map((p, i) => keyArgument(args[i], p, loc))
		: miscounted(loc, what, prefix.length)

/**
 * A full key of `closed`, the arguments C.at and C.has read it at: one per key field in key order, each checked against
 * its field (keyArgument), as many as the key, which is nonempty, so the key read is too.
 */
const fullKey = (
	closed: ClosedReadTyping,
	args: ReadonlyArray<unknown>,
	loc: SourceLoc,
	what: string
): NonEmptyReadonlyArray<OpenExpr> =>
	args.length === closed.key.length
		? mapNonEmpty(closed.key, (p, i) => keyArgument(args[i], p, loc))
		: miscounted(loc, what, closed.key.length)

/**
 * C.at(field, k…)'s key: `field` a payload field of `closed`, and `args` its full key (fullKey).
 */
export const closedAtKey = (
	closed: ClosedReadTyping,
	field: unknown,
	args: ReadonlyArray<unknown>
): NonEmptyReadonlyArray<OpenExpr> => {
	const loc = captureLoc(`${closed.relation}.at`, [])
	if (typeof field !== "string" || !closed.payload.has(field)) {
		return refuse(loc, {
			kind: "closedPayload",
			relation: closed.relation,
			given: JSON.stringify(field)
		})
	}
	return fullKey(closed, args, loc, `${closed.relation}.at`)
}

/**
 * C.has(k…): the guard that `closed` holds a row at the key k…, its full key (fullKey). As a predicate it is false at a
 * key no row holds, never NULL; as Logic.when's guard it establishes the key held inside the branch, so C.at reads a
 * row there: `Logic.when(C.has(k…), () => φ(C.at(f, k…)), otherwise)`, absence the otherwise branch. Its branch
 * receives the key's arguments as they were given, a tuple: held is a fact of the key's occurrences, never of one
 * parameter (scalar/compute/typing.ts heldKey).
 */
export const closedHasGuard = <const A extends ReadonlyArray<unknown>>(
	closed: ClosedReadTyping,
	args: A
): GuardValue<A> => {
	const what = `${closed.relation}.has`
	const key = fullKey(closed, args, captureLoc(what, []), what)
	const expr: OpenExpr = { kind: "closedHas", relation: closed.relation, args: key }
	const subject = scalarTerm(expr, plainType("bool"), { column: plainColumns.bool, sql: "bool" })
	return registerGuard(
		Object.freeze({ ...builtMark, predicate: true, expr, [guarded]: args }),
		expr,
		{ kind: "refines", guard: { kind: "held" } },
		subject,
		args
	)
}

/**
 * C.at(field, k…): the term of field `field` of the row of `closed` whose key is `key` (closedAtKey), of the field's
 * declared type, carried by `carrier`, the field's own descriptor. Its value at a key no row holds is NULL, never a
 * value: the checker admits the read where an absent key is refused, a predicate's IS TRUE and a generated column's
 * NOT NULL.
 */
export const closedAtTerm = <A, S extends SqlTag>(
	closed: ClosedReadTyping,
	field: string,
	key: NonEmptyReadonlyArray<OpenExpr>,
	carrier: TermCarrier<A, S>
): ScalarTerm<A, S> => {
	const type = closed.types.get(field)
	if (type === undefined) {
		return refuse(captureLoc(`${closed.relation}.at`, []), {
			kind: "closedField",
			relation: closed.relation,
			field
		})
	}
	return scalarTerm(
		{ kind: "closedAt", relation: closed.relation, field, args: key },
		type,
		carrier
	)
}

/**
 * C.row(k…): the term of the last key field's values of `closed` that complete the key prefix k…, one argument per key
 * field but the last, in key order: a set over the last key field's roster, typed and carried as `closed.row`.
 */
export const closedRowTerm = (
	closed: ClosedReadTyping,
	args: ReadonlyArray<unknown>
): ScalarTerm<unknown, "bit"> => {
	const loc = captureLoc(`${closed.relation}.row`, [])
	const exprs = prefixArguments(
		args,
		closed.key.slice(0, -1),
		loc,
		`${closed.relation}.row, which leaves its last key field open`
	)
	const expr: OpenExpr = { kind: "closedRow", relation: closed.relation, args: exprs }
	return scalarTerm(expr, closed.row.type, { column: closed.row.carrier.column, sql: "bit" })
}
