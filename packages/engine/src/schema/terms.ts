import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { codeColumn } from "#compiler/core/decoder.ts"
import { type CompileError, malformedDescription, ruleRefused } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { builtMark, type Made } from "#compiler/core/phantom.ts"
import {
	exprChildren,
	type ExprDesc,
	type FieldDesc,
	type Located,
	mapExpr,
	type Refs,
	type SourceDesc
} from "#compiler/ir/desc.ts"
import type { OpenExpr } from "#compiler/ir/open.ts"
import { baseOf, Roster, type RosterHandles } from "#compiler/ir/scalar.ts"
import { heldPredicate, registerTerm, registerUntyped } from "#compiler/scalar/compute/term.ts"
import { describeField, scalarTypeOf } from "#compiler/scalar/registry.ts"
import { builderLoc, type HeadingTyping, malformed } from "#compiler/schema/protocol.ts"

export interface RowTerm extends Made {
	readonly expr: OpenExpr
}

/**
 * The typing of a field: the registry's own reading of a descriptor it defined or of a str.regex descriptor, its
 * column among it; otherwise its reading of the Description with the roster the host descriptor carries, whose
 * handles are the column. A field the registry cannot type here is untyped: Logic compares it as written, its literal
 * operands untyped, for the schema's compilation to type.
 */
const typingOf = (
	desc: FieldDesc,
	descriptor: unknown,
	rosterOf: () => RosterHandles | undefined
): HeadingTyping => {
	const described =
		descriptor === undefined ? undefined : describeField(descriptor, SourceLoc("check field", []))
	if (described?.ok === true) {
		return {
			kind: "typed",
			scalar: described.value.scalar,
			carrier: { column: described.value.column, sql: described.value.sql }
		}
	}
	if (desc.kind !== "closedId") {
		return { kind: "untyped" }
	}
	const roster = rosterOf()
	if (roster === undefined) {
		return { kind: "untyped" }
	}
	const scalar = scalarTypeOf(
		desc,
		{ kind: "builder", roster: (name) => Roster.of(name, roster.order, roster.handles) },
		SourceLoc("check field", [])
	)
	if (!scalar.ok) {
		return { kind: "untyped" }
	}
	const id = baseOf(scalar.value)
	return id.carrier === "code"
		? {
				kind: "typed",
				scalar: scalar.value,
				carrier: { column: codeColumn(id.roster.closed, roster.handles), sql: "code" }
			}
		: { kind: "untyped" }
}

/**
 * A term over `expr`, typed for the scalar catalogue by `typing`, whose literal operands Logic types by it (scalar/literal.ts
 * literalDescFor), or records as written where the field is untyped, for the schema's compilation to type.
 */
const termOver = (expr: OpenExpr, typing: HeadingTyping): RowTerm => {
	if (typing.kind === "untyped") {
		return registerUntyped(Object.freeze({ ...builtMark, expr }), expr)
	}
	const term = Object.freeze({
		...builtMark,
		expr,
		column: typing.carrier.column,
		sql: typing.carrier.sql
	})
	return registerTerm(term, expr, typing.scalar)
}

/**
 * A callback's row: each field a getter that builds the field's term (`term`) where the callback reads it, so a field
 * it never reads has no term built. The row holds its fields alone: a check compares them with Logic and measures them
 * with Text, the one vocabulary of comparisons and connectives (public/compute.ts).
 */
const rowOf = <A>(
	fields: Iterable<readonly [string, A]>,
	term: (name: string, field: A) => RowTerm
): Readonly<Record<string, unknown>> => {
	const row: Record<string, unknown> = {}
	for (const [name, field] of fields) {
		Object.defineProperty(row, name, { enumerable: true, get: () => term(name, field) })
	}
	return Object.freeze(row)
}

/**
 * The scalar terms a row check is built from.
 *
 * `check(name, R, (row) => predicate)` runs its callback once, at construction, over a RowScalars value and records the
 * predicate's ExprDesc (callbacks build descriptions; they never run per row). RowScalars exposes each field
 * of R as a Scalar, and nothing else: a check compares them with Logic and measures a text with Text
 * (public/compute.ts), as every other predicate does.
 *
 * A literal operand adopts the type of the term it meets and is checked at construction:
 * over a numeric field a JavaScript number is refused. Whether each partial operation's precondition is proved, a
 * divisor's nonzero among them, is the checker's judgment at compilation; this module records what was written. A row check reads its own row only: a parameter, a query variable or a
 * relational negation inside it is refused here, because a check has no inputs.
 *
 * A term of another package (a scalar expression) composes through the term protocol of protocol.ts: a term
 * any builder made and registered (scalar/compute/term.ts) is a term, and its literal operands are typed by the
 * checker.
 *
 * The row a check's callback receives: each field as a term over `{ kind: "field" }`, and nothing else, so every
 * name of the row is a field's. A field is typed by its descriptor, or by the roster it holds where it has none (a
 * closed relation's id).
 */
export const rowScalars = (
	fields: Readonly<Record<string, FieldDesc>>,
	descriptors: Readonly<Record<string, unknown>>,
	rosterOf: (field: string) => RosterHandles | undefined
): Readonly<Record<string, unknown>> =>
	rowOf(Object.entries(fields), (name, desc) =>
		termOver(
			{ kind: "field", field: name },
			typingOf(desc, descriptors[name], () => rosterOf(name))
		)
	)

/**
 * The row a check's or a selection's callback over a derived relation receives: each field of its definition's heading
 * as a term over `{ kind: "field" }`, typed for the scalar catalogue as the builder typed the definition's head.
 * A derived field's descriptor is inferred where the schema compiles, so a literal operand is recorded as written and
 * typed there (analysis/theory/query.ts), as one opposite a scalar term is.
 */
export const derivedRowScalars = (
	heading: ReadonlyMap<string, HeadingTyping>
): Readonly<Record<string, unknown>> =>
	rowOf(heading, (name, typing) => termOver({ kind: "field", field: name }, typing))

/**
 * The ExprDesc a check's callback returned, refusing anything but a predicate and any input a row check cannot have
 * (foreignInput, rowOnlyRefusal). Its builders checked every node where they made it (scalar/compute/term.ts), so what
 * remains, fields and literals under the scalar catalogue's nodes, is read as it is, its references closed and frozen
 * (`closedRow`), never decoded again.
 */
export const checkPredicate = (built: unknown, label: string): ExprDesc => {
	const expr = heldPredicate(built)
	if (expr === undefined) {
		throw malformed(label, "a predicate built from the row's comparisons, or a boolean term")
	}
	const found = foreignInput(expr)
	if (found !== undefined) {
		throw rowOnlyRefusal(
			found,
			builderLoc(label, []),
			(what) => `a predicate over the row's own fields only, not ${what}`
		)
	}
	return closedRow(expr)
}

/**
 * A row predicate's open expression foreignInput finds reads nothing beside its row, as a Description's: a field or a
 * literal as its builder made it, frozen, and every other node rebuilt over its operands', so its references are
 * closed. foreignInput refuses every other leaf and every source, so none is met here.
 */
const closedRow = (expr: OpenExpr): ExprDesc =>
	Object.freeze(
		mapExpr(expr, {
			leaf: (leaf): ExprDesc =>
				leaf.kind === "field" || leaf.kind === "literal"
					? Object.freeze(leaf)
					: defect("foreignInput refuses every leaf of a row predicate but a field and a literal"),
			term: closedRow,
			source: (): SourceDesc =>
				defect("foreignInput refuses every relational source of a row predicate")
		})
	)

/**
 * What a node of a schema predicate reads beside its row, by itself: a parameter, a rule the types name too, or an
 * input of another kind, named.
 */
export type RowForeign =
	| { readonly kind: "parameter" }
	| { readonly kind: "foreign"; readonly what: string }

/**
 * What a node of a schema predicate reads by itself: its row alone, or an input beside it (RowForeign).
 */
type RowRead = RowForeign | { readonly kind: "row" }

const ownRow: RowRead = Object.freeze({ kind: "row" })

/** An input of another kind than a parameter, named `what`. */
const foreignRead = (what: string): RowForeign => Object.freeze({ kind: "foreign", what })

/**
 * The refusal of a schema predicate at `loc` that reads `found` beside its row, one class for each kind whichever door
 * met it, the builder's or a Description's: a parameter Refused, as the types refuse it, and any other input
 * MalformedDescription, `stated` saying what the predicate is over.
 */
export const rowOnlyRefusal = (
	found: RowForeign,
	loc: SourceLoc,
	stated: (what: string) => string
): CompileError => {
	switch (found.kind) {
		case "parameter":
			return ruleRefused(loc, "a schema predicate reads no parameter")
		case "foreign":
			return malformedDescription(loc, stated(found.what))
	}
}

/**
 * What each kind of node reads beyond a row check's row, by itself: a query variable, a parameter, a parent column, a
 * domain's value or a relational negation; any other kind reads nothing beyond the row but through its children.
 */
const rowRead: { readonly [K in ExprDesc["kind"]]: RowRead } = {
	var: foreignRead("a query variable"),
	param: Object.freeze({ kind: "parameter" }),
	parent: foreignRead("a parent column"),
	value: foreignRead("a domain's value"),
	absent: foreignRead("a relational negation"),
	exists: foreignRead("a relational existence"),
	call: foreignRead("a declared function's call, which PostgreSQL alone evaluates"),
	field: ownRow,
	literal: ownRow,
	compute: ownRow,
	cast: ownRow,
	base: ownRow,
	retype: ownRow,
	guarded: ownRow,
	cond: ownRow,
	cases: ownRow,
	variant: ownRow,
	when: ownRow,
	compare: ownRow,
	between: ownRow,
	in: ownRow,
	and: ownRow,
	or: ownRow,
	not: ownRow,
	allen: ownRow,
	pointIn: ownRow,
	closedAt: ownRow,
	closedRow: ownRow,
	closedHas: ownRow
}

/** The first input `expr` reads beyond a row check's row (rowRead), in description order, if any. */
export const foreignInput = <R extends Refs>(
	expr: ExprDesc<Located, R>
): RowForeign | undefined => {
	const read = rowRead[expr.kind]
	return read.kind === "row"
		? exprChildren(expr).reduce<RowForeign | undefined>(
				(found, c) => found ?? foreignInput(c.term),
				undefined
			)
		: read
}
