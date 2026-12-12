import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	type LawIdentity,
	mentions,
	type ResolvedSelection,
	type TheoryLaw
} from "#compiler/analysis/theory/laws.ts"
import type { LawSide } from "#compiler/analysis/theory/query.ts"
import type { SpelledConjunct, Spelling } from "#compiler/analysis/theory/spelling.ts"
import { lawStatement } from "#compiler/analysis/theory/theory.ts"
import { ownedText, withoutSourceLocs } from "#compiler/core/canonical.ts"
import { conversionOf, identifierOf, identity, type Identity } from "#compiler/core/identity.ts"
import type { Identifier, LawId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type {
	ComputeFn,
	ExprDesc,
	FieldDesc,
	LiteralDesc,
	VariantFieldDesc,
	VariantOpDesc
} from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { LawField, TheoryRelation } from "#compiler/ir/law.ts"
import {
	armAt,
	baseOf,
	handlesInOrder,
	membersInRosterOrder,
	nonEmptyInRosterOrder,
	rosterOf,
	type RosterOrder,
	type ScalarType
} from "#compiler/ir/scalar.ts"
import { type LawModel, lawColumnStatement } from "#compiler/laws/model/model.ts"
import type { LawColumnPlan } from "#compiler/laws/model/plan.ts"
import { languagePattern, predicateSource } from "#compiler/scalar/compute/predicate-source.ts"
import { canonicalSelection } from "#compiler/schema/own.ts"

/**
 * How the previous snapshot names what the target names, as a draft reads its declarations (deploy/diff/declared.ts):
 * each relation and roster, each field of a relation, and each handle of a roster, by its names in the target, its
 * declared rename undone and an alike spelling the previous snapshot holds read as that spelling; none for a name new
 * to the migration, which the previous snapshot either does not hold or holds for something else, a name a rename took
 * away from it.
 *
 * A draft restates the target's laws, law columns and drawn fields under it: what a declaration only renames states
 * exactly what the previous snapshot recorded of it, so the migration keeps it, its columns and their values; anything
 * that names something new states something new, which the migration installs and draws again.
 */
export interface PreviousNames {
	readonly relation: (relation: string) => string | undefined
	readonly field: (relation: string, field: string) => string | undefined
	readonly handle: (roster: string, handle: string) => string | undefined
}

/**
 * How a statement is restated: under the previous snapshot's names (PreviousNames), each list of a roster's handles in
 * the roster's order (ir/scalar.ts handlesInOrder) again, `order` the target's order of each roster by its name. An
 * ordered roster's order is its codes', which a rename keeps; an unordered roster's is its handles' names', which a
 * rename moves, so such a list restated is held in its previous names' order, as the previous snapshot holds it.
 */
interface Restating extends PreviousNames {
	readonly order: (roster: string) => RosterOrder
}

/** `handles`, a list of the roster `roster`'s handles in its order, by their previous names, in its order again
 * (Restating); none where one is new. */
const previousHandles = (
	roster: string,
	handles: ReadonlyArray<string>,
	names: Restating
): ReadonlyArray<string> | undefined => {
	const was = each(handles, (h) => names.handle(roster, h))
	return was === undefined ? undefined : handlesInOrder(names.order(roster), was)
}

/** Restating under `names`, each roster's order read off the target's theory, whose closed relation of a roster holds
 * its one field, a closed id of it, typed by its Roster. */
const restating = (names: PreviousNames, target: Target): Restating => ({
	relation: (relation) => names.relation(relation),
	field: (relation, field) => names.field(relation, field),
	handle: (roster, handle) => names.handle(roster, handle),
	order: (roster) =>
		defined(
			rosterOf(
				defined(
					target.theory.relations[roster],
					"a roster a statement reads is a relation of its theory"
				).primary.fields[0].type
			),
			"a roster's field is a closed id of it"
		).order
})

/**
 * What the target's statements are restated in: its theory, whose relations type the fields of a stored relation and
 * the reads a selection makes of a closed one, and its checked schema, whose headings type a live derived relation's
 * head, which the theory holds no fields of.
 */
type Target = Pick<LawModel, "theory" | "checked">

/** Each of `xs` mapped by `f`, or none where `f` maps one to none. */
const each = <A, B>(
	xs: ReadonlyArray<A>,
	f: (a: A, at: number) => B | undefined
): ReadonlyArray<B> | undefined => {
	const out: Array<B> = []
	for (const [at, x] of xs.entries()) {
		const y = f(x, at)
		if (y === undefined) {
			return undefined
		}
		out.push(y)
	}
	return out
}

const eachNonEmpty = <A, B>(
	xs: NonEmptyReadonlyArray<A>,
	f: (a: A, at: number) => B | undefined
): NonEmptyReadonlyArray<B> | undefined => {
	const [head, ...tail] = xs
	const first = f(head, 0)
	const rest = each(tail, (a, at) => f(a, at + 1))
	return first === undefined || rest === undefined ? undefined : [first, ...rest]
}

/** A typed literal of a value of `field` as the previous snapshot spells it: a handle, or a set's handles, of the
 * field's roster (descHandled) by their previous names, none where one is new; any other literal as it is. */
const restatedLiteral = (
	value: TypedLiteral,
	field: LawField,
	names: Restating
): TypedLiteral | undefined => {
	const over = handledRoster(descHandled(field.desc))
	if (over.kind === "none") {
		return value
	}
	const { roster } = over
	switch (value.kind) {
		case "handle": {
			const handle = names.handle(roster, value.handle)
			return handle === undefined ? undefined : { ...value, handle }
		}
		case "handles": {
			const handles = previousHandles(roster, value.handles, names)
			return handles === undefined ? undefined : { ...value, handles }
		}
		case "bool":
		case "int":
		case "text":
		case "numeric":
		case "float":
		case "floatSpecial":
		case "money":
		case "uuid":
		case "sha256":
		case "date":
		case "inet":
		case "cidr":
		case "range":
		case "vector":
		case "pattern":
			return value
	}
}

/**
 * How a value names handles, in the target's names: as a handle of a roster or a set over it (`roster`: a closed id's,
 * a set's, a variant's tag's), or as a value of a variant (`variant`), whose tag is a handle of the variant's `roster`,
 * `field` how the field `name` of the arm `handle` names them, none where no arm of that handle holds such a field; or
 * as none (`none`).
 */
type Handled =
	| { readonly kind: "roster"; readonly roster: string }
	| {
			readonly kind: "variant"
			readonly roster: string
			readonly field: (handle: string, name: string) => Handled
	  }
	| { readonly kind: "none" }

/** The roster a value is a handle of or a set over, or none: a variant's value, which is no handle, names none so. */
type Over = Extract<Handled, { readonly kind: "roster" | "none" }>

/** A value that names no handle. */
const unhandled: Over = { kind: "none" }

/** `h`, or where it names no handle, `other`'s. */
const orElse = <H extends Handled>(h: H, other: () => H): H => (h.kind === "none" ? other() : h)

/** What a predicate is restated in: its relation's fields' previous names and how each names handles (Handled), each
 * by its name in the target, how its VALUE names them where it is a domain's predicate or a variant arm's check, and
 * the target's closed relations, whose fields type the terms a closed read meets and yields. */
interface Scope {
	readonly field: (name: string) => string | undefined
	readonly handled: (name: string) => Handled
	readonly value: Handled
	readonly closed: (relation: string) => TheoryRelation | undefined
}

/** The scope of a predicate over a VALUE alone, a domain's predicate or a variant arm's check, which reads no field and
 * no closed relation (scalar/compute/total.ts domainPredicateTable): its VALUE naming handles as `value` does. */
const valueScope = (value: Handled): Scope => ({
	field: () => undefined,
	handled: () => unhandled,
	value,
	closed: () => undefined
})

/** The roster a value naming handles as `handled` does is a handle of or a set over; none for a variant's value, which
 * is no handle, and for a value that names none. */
const handledRoster = (handled: Handled): Over => (handled.kind === "variant" ? unhandled : handled)

/** The roster of the `at`th key field of a closed relation, which the `at`th term of a read of it meets. */
const keyRoster = (relation: TheoryRelation, at: number): Over => {
	const field = relation.primary.fields[at]
	return field === undefined ? unhandled : handledRoster(descHandled(field.desc))
}

/** The fields of the arm `handle` of a variant, by its descriptor; none where no arm of it has that handle. */
const armFields = (
	variant: VariantFieldDesc,
	handle: string
): ReadonlyArray<{ readonly name: string; readonly desc: FieldDesc }> | undefined =>
	variant.arms.find((arm) => arm.handle === handle)?.fields

/** How a field descriptor's values name handles: a closed id's and a set's as their roster's, a domain's as its base's,
 * a variant's as its values, each arm's field as its descriptor in the variant's; none for any other descriptor. */
const descHandled = (t: FieldDesc): Handled => {
	switch (t.kind) {
		case "closedId":
		case "bit":
			return { kind: "roster", roster: t.roster }
		case "domain":
			return descHandled(t.base)
		case "variant":
			return {
				kind: "variant",
				roster: t.roster,
				field: (handle, name) => {
					const field = armFields(t, handle)?.find((f) => f.name === name)
					return field === undefined ? unhandled : descHandled(field.desc)
				}
			}
		case "pg":
		case "numeric":
		case "exact":
		case "computedNumeric":
		case "uuid":
		case "bytea":
		case "refinedBytea":
		case "sha256":
		case "text":
		case "pattern":
		case "callPattern":
		case "range":
		case "vector":
		case "search":
			return unhandled
	}
}

/** The roster a field descriptor's values are handles of or sets over (descHandled). */
const descRoster = (t: FieldDesc): Over => handledRoster(descHandled(t))

/** The variant a field descriptor's values are values of, a domain's its base's; none for any other descriptor. */
const variantDesc = (t: FieldDesc): VariantFieldDesc | undefined =>
	t.kind === "variant" ? t : t.kind === "domain" ? variantDesc(t.base) : undefined

/**
 * How a checked type's values name handles, as descHandled reads a descriptor's: a closed id's and a set's as their
 * roster's, a domain's as its base's, a variant's as its values, each arm's field as its type in the variant's; none
 * for any other type. A live derived relation's head is typed so (its analysis's read heading), by no descriptor.
 */
const typeHandled = (t: ScalarType): Handled => {
	const roster = rosterOf(t)
	if (roster !== undefined) {
		return { kind: "roster", roster: roster.closed }
	}
	const base = baseOf(t)
	if (base.carrier !== "variant") {
		return unhandled
	}
	const { variant } = base
	return {
		kind: "variant",
		roster: variant.roster.closed,
		field: (handle, name) => {
			const field = armAt(variant, handle)?.fields.find((f) => f.name === name)
			return field === undefined ? unhandled : typeHandled(field.type)
		}
	}
}

/** The compute functions whose value is over the roster of their arguments': a set's union, intersection, difference
 * and singleton, and a closed id's least and greatest. */
const rosterFns: ReadonlySet<ComputeFn> = new Set<ComputeFn>([
	"union",
	"intersection",
	"difference",
	"singleton",
	"least",
	"greatest"
])

/** How an expression's value names handles, in the target's names, where its typing says: a field's, a typed
 * literal's, a cast's, a VALUE's, a closed relation's field a read yields or the set of its last key field a row read
 * yields, what a conditional, a guard or a set function yields, and a variant's tag, an arm's field of it and a value
 * a make makes, each read off its variant's descriptor; none for any other value. */
const handledIn = (e: ExprDesc, scope: Scope): Handled => {
	switch (e.kind) {
		case "field":
			return scope.handled(e.field)
		case "value":
			return scope.value
		case "literal":
			return e.type === undefined ? unhandled : descHandled(e.type)
		case "cast":
		case "retype":
			return descHandled(e.to)
		case "guarded":
		case "base":
			return handledIn(e.arg, scope)
		case "cond":
			return orElse(handledIn(e.onTrue, scope), () => handledIn(e.onFalse, scope))
		case "cases":
			return firstHandled(
				e.arms.map((arm) => arm.branch),
				scope
			)
		case "when":
			return orElse(handledIn(e.proved, scope), () => handledIn(e.otherwise, scope))
		case "compute":
			return rosterFns.has(e.fn) ? firstRoster(e.args, scope) : unhandled
		case "variant":
			return opHandled(e.op, e.args, scope)
		case "closedAt": {
			const field = scope.closed(e.relation)?.fields.find((f) => f.name === e.field)
			return field === undefined ? unhandled : descHandled(field.desc)
		}
		case "closedRow": {
			const closed = scope.closed(e.relation)
			return closed === undefined ? unhandled : keyRoster(closed, e.args.length)
		}
		case "var":
		case "parent":
		case "param":
		case "compare":
		case "between":
		case "in":
		case "and":
		case "or":
		case "not":
		case "allen":
		case "pointIn":
		case "absent":
		case "exists":
		case "closedHas":
		case "call":
			return unhandled
	}
}

/** The roster an expression's value is a handle of or a set over (handledIn). */
const rosterIn = (e: ExprDesc, scope: Scope): Over => handledRoster(handledIn(e, scope))

/** How a variant operation's value names handles: its tag as a handle of its subject's variant's roster, an arm's
 * field as the variant says that field of that arm does, and a make's value as a value of its variant; none for a
 * digest. */
const opHandled = (op: VariantOpDesc, args: ReadonlyArray<ExprDesc>, scope: Scope): Handled => {
	switch (op.kind) {
		case "tag": {
			const variant = subjectVariant(args, scope)
			return variant === undefined ? unhandled : { kind: "roster", roster: variant.roster }
		}
		case "field":
			return subjectVariant(args, scope)?.field(op.handle, op.field) ?? unhandled
		case "make":
			return descHandled(op.variant)
		case "digest":
			return unhandled
	}
}

/** How the variant a variant operation's subject, its one argument, is a value of names handles; none where the scope
 * types it as no variant's. */
const subjectVariant = (
	args: ReadonlyArray<ExprDesc>,
	scope: Scope
): Extract<Handled, { readonly kind: "variant" }> | undefined => {
	const [subject] = args
	const handled = subject === undefined ? unhandled : handledIn(subject, scope)
	return handled.kind === "variant" ? handled : undefined
}

/** How the first of `es` that names handles names them (handledIn), as a cases' branches do; none where none does. */
const firstHandled = (es: ReadonlyArray<ExprDesc>, scope: Scope): Handled =>
	es.reduce<Handled>((handled, e) => orElse(handled, () => handledIn(e, scope)), unhandled)

/** The roster the first of `es` that is over one is over (rosterIn); none where none is. */
const firstRoster = (es: ReadonlyArray<ExprDesc>, scope: Scope): Over =>
	es.reduce<Over>((over, e) => orElse(over, () => rosterIn(e, scope)), unhandled)

/** A description literal of a value over `over`'s roster as the previous snapshot spells it: a handle by its previous
 * name, a set's handles each by theirs, none where one is new; any other literal, and any literal of no roster, as it
 * is. */
const restatedValue = (
	value: LiteralDesc,
	over: Over,
	names: Restating
): LiteralDesc | undefined => {
	if (over.kind === "none") {
		return value
	}
	const { roster } = over
	if (typeof value === "string") {
		return names.handle(roster, value)
	}
	if (typeof value === "object" && "handles" in value) {
		const handles = previousHandles(roster, value.handles, names)
		return handles === undefined ? undefined : { handles }
	}
	return value
}

/** A field descriptor as the previous snapshot spells it: each roster by its previous name, a variant's arms by their
 * handles' previous names, a domain's predicate and a variant arm's check each restated over its VALUE (restatedExpr,
 * valueScope); none where a roster or a handle is new. */
const restatedType = (t: FieldDesc, names: Restating): FieldDesc | undefined => {
	switch (t.kind) {
		case "closedId": {
			const roster = names.relation(t.roster)
			const only = previousHandles(t.roster, t.only ?? [], names)
			return roster === undefined || only === undefined
				? undefined
				: { ...t, roster, only: isNonEmpty(only) ? only : undefined }
		}
		case "bit": {
			const roster = names.relation(t.roster)
			return roster === undefined ? undefined : { ...t, roster }
		}
		case "range": {
			const endpoint = restatedType(t.endpoint, names)
			return endpoint === undefined ? undefined : { ...t, endpoint }
		}
		case "domain": {
			const base = restatedType(t.base, names)
			const predicate =
				t.predicate === undefined
					? undefined
					: restatedExpr(t.predicate, unhandled, valueScope(descHandled(t.base)), names)
			return base === undefined || (t.predicate !== undefined && predicate === undefined)
				? undefined
				: { ...t, base, predicate }
		}
		case "variant": {
			const roster = names.relation(t.roster)
			const value = valueScope(descHandled(t))
			const arms = each(t.arms, (arm) => {
				const handle = names.handle(t.roster, arm.handle)
				const fields = each(arm.fields, (f) => {
					const desc = restatedType(f.desc, names)
					return desc === undefined ? undefined : { name: f.name, desc }
				})
				const check =
					arm.check === undefined ? undefined : restatedExpr(arm.check, unhandled, value, names)
				return handle === undefined ||
					fields === undefined ||
					(arm.check !== undefined && check === undefined)
					? undefined
					: { handle, fields, check }
			})
			return roster === undefined || arms === undefined
				? undefined
				: {
						...t,
						roster,
						arms: membersInRosterOrder(names.order(t.roster), arms, (arm) => arm.handle)
					}
		}
		case "pg":
		case "numeric":
		case "exact":
		case "computedNumeric":
		case "uuid":
		case "bytea":
		case "refinedBytea":
		case "sha256":
		case "text":
		case "pattern":
		case "callPattern":
		case "vector":
		case "search":
			return t
	}
}

/** The fields of the arm a make makes, in declared order, each the field its argument at that place is; none where its
 * descriptor holds no such arm. */
const madeFields = (
	op: Extract<VariantOpDesc, { readonly kind: "make" }>
): ReadonlyArray<{ readonly name: string; readonly desc: FieldDesc }> | undefined => {
	const made = variantDesc(op.variant)
	return made === undefined ? undefined : armFields(made, op.handle)
}

/**
 * A variant operation as the previous snapshot spells it: an arm's field by its arm's previous handle in its subject's
 * variant's roster, and a make by its variant's restated descriptor and its arm's previous handle; a tag and a digest
 * as they are. A field of a subject the scope types as no variant's keeps its handle, as a literal of no roster does
 * (restatedValue). None where a handle or a roster is new.
 */
const restatedOp = (
	op: VariantOpDesc,
	args: ReadonlyArray<ExprDesc>,
	scope: Scope,
	names: Restating
): VariantOpDesc | undefined => {
	switch (op.kind) {
		case "tag":
		case "digest":
			return op
		case "field": {
			const variant = subjectVariant(args, scope)
			const handle = variant === undefined ? op.handle : names.handle(variant.roster, op.handle)
			return handle === undefined ? undefined : { ...op, handle }
		}
		case "make": {
			const made = variantDesc(op.variant)
			const variant = restatedType(op.variant, names)
			const handle = made === undefined ? undefined : names.handle(made.roster, op.handle)
			return variant === undefined || handle === undefined ? undefined : { ...op, variant, handle }
		}
	}
}

/**
 * A predicate as the previous snapshot spells it: each field of its relation by its previous name, each roster and
 * closed relation by its previous name, each variant operation's arm by its handle's previous name, and each literal
 * that meets a closed id or a set as its roster's previous handles, a literal's roster read off what it meets
 * (`expected`, rosterIn), as the checker types it: the other side of a comparison, an IN list's or a range's subject, a
 * conditional's other branch, a set function's other arguments, a cast's target, the key field of a closed relation a
 * read's term meets, the field of its arm a make's argument is, a cases' arm's handle by its subject's roster. None
 * where a name it reads is new to the migration, and for a source's existence or negation and a declared function's
 * call, which no law side's selection, domain predicate or arm check states (schema/own.ts and schema/terms.ts
 * foreignInput refuse each as a read beyond the row).
 */
const restatedExpr = (
	e: ExprDesc,
	expected: Over,
	scope: Scope,
	names: Restating
): ExprDesc | undefined => {
	const sub = (x: ExprDesc, over: Over): ExprDesc | undefined => restatedExpr(x, over, scope, names)
	const own = (x: ExprDesc): ExprDesc | undefined => sub(x, rosterIn(x, scope))
	switch (e.kind) {
		case "field": {
			const previous = scope.field(e.field)
			return previous === undefined ? undefined : { ...e, field: previous }
		}
		case "var":
		case "value":
		case "parent":
		case "param":
			return e
		case "literal": {
			const value = restatedValue(
				e.value,
				orElse(e.type === undefined ? unhandled : descRoster(e.type), () => expected),
				names
			)
			if (value === undefined) {
				return undefined
			}
			if (e.type === undefined) {
				return { ...e, value }
			}
			const type = restatedType(e.type, names)
			return type === undefined ? undefined : { ...e, value, type }
		}
		case "variant": {
			const op = restatedOp(e.op, e.args, scope, names)
			const fields = e.op.kind === "make" ? madeFields(e.op) : undefined
			const args = each(e.args, (a, at) => {
				const field = fields?.[at]
				const roster = field === undefined ? unhandled : descRoster(field.desc)
				return sub(
					a,
					orElse(roster, () => rosterIn(a, scope))
				)
			})
			return op === undefined || args === undefined ? undefined : { ...e, op, args }
		}
		case "compute": {
			const roster = rosterFns.has(e.fn)
				? orElse(expected, () => firstRoster(e.args, scope))
				: unhandled
			const args =
				e.fn === "subset" || e.fn === "disjoint" || e.fn === "cardinality"
					? each(e.args, (a) => sub(a, firstRoster(e.args, scope)))
					: each(e.args, (a) => (roster.kind === "none" ? own(a) : sub(a, roster)))
			return args === undefined ? undefined : { ...e, args }
		}
		case "cast":
		case "retype": {
			const to = restatedType(e.to, names)
			const arg = sub(
				e.arg,
				orElse(rosterIn(e.arg, scope), () => descRoster(e.to))
			)
			return to === undefined || arg === undefined ? undefined : { ...e, to, arg }
		}
		case "guarded":
		case "base": {
			const arg = sub(
				e.arg,
				orElse(expected, () => rosterIn(e.arg, scope))
			)
			return arg === undefined ? undefined : { ...e, arg }
		}
		case "not": {
			const arg = own(e.arg)
			return arg === undefined ? undefined : { ...e, arg }
		}
		case "in": {
			const roster = rosterIn(e.arg, scope)
			const arg = sub(e.arg, roster)
			const values = each(e.values, (v) => restatedValue(v, roster, names))
			return arg === undefined || values === undefined ? undefined : { ...e, arg, values }
		}
		case "cases": {
			const roster = orElse(expected, () => rosterIn(e, scope))
			const tags = rosterIn(e.subject, scope)
			const subject = sub(e.subject, tags)
			const arms = eachNonEmpty(e.arms, (arm) => {
				const handle = tags.kind === "none" ? undefined : names.handle(tags.roster, arm.handle)
				const branch = sub(arm.branch, roster)
				return handle === undefined || branch === undefined ? undefined : { handle, branch }
			})
			return tags.kind === "none" || subject === undefined || arms === undefined
				? undefined
				: {
						...e,
						subject,
						arms: nonEmptyInRosterOrder(names.order(tags.roster), arms, (arm) => arm.handle)
					}
		}
		case "cond": {
			const roster = orElse(expected, () => rosterIn(e, scope))
			const pred = own(e.pred)
			const onTrue = sub(e.onTrue, roster)
			const onFalse = sub(e.onFalse, roster)
			return pred === undefined || onTrue === undefined || onFalse === undefined
				? undefined
				: { ...e, pred, onTrue, onFalse }
		}
		case "when": {
			const roster = orElse(expected, () => rosterIn(e, scope))
			const subject = own(e.subject)
			const proved = sub(e.proved, roster)
			const otherwise = sub(e.otherwise, roster)
			return subject === undefined || proved === undefined || otherwise === undefined
				? undefined
				: { ...e, subject, proved, otherwise }
		}
		case "compare": {
			const left = sub(
				e.left,
				orElse(rosterIn(e.right, scope), () => rosterIn(e.left, scope))
			)
			const right = sub(
				e.right,
				orElse(rosterIn(e.left, scope), () => rosterIn(e.right, scope))
			)
			return left === undefined || right === undefined ? undefined : { ...e, left, right }
		}
		case "between": {
			const roster = firstRoster([e.arg, e.low, e.high], scope)
			const arg = sub(e.arg, roster)
			const low = sub(e.low, roster)
			const high = sub(e.high, roster)
			return arg === undefined || low === undefined || high === undefined
				? undefined
				: { ...e, arg, low, high }
		}
		case "and":
		case "or": {
			const args = eachNonEmpty(e.args, own)
			return args === undefined ? undefined : { ...e, args }
		}
		case "allen": {
			const left = own(e.left)
			const right = own(e.right)
			return left === undefined || right === undefined ? undefined : { ...e, left, right }
		}
		case "pointIn": {
			const point = own(e.point)
			const range = own(e.range)
			return point === undefined || range === undefined ? undefined : { ...e, point, range }
		}
		case "closedAt": {
			const closed = scope.closed(e.relation)
			const relation = names.relation(e.relation)
			const field = names.field(e.relation, e.field)
			const args =
				closed === undefined
					? undefined
					: eachNonEmpty(e.args, (a, at) => sub(a, keyRoster(closed, at)))
			return args === undefined || relation === undefined || field === undefined
				? undefined
				: { ...e, relation, field, args }
		}
		case "closedHas": {
			const closed = scope.closed(e.relation)
			const relation = names.relation(e.relation)
			const args =
				closed === undefined
					? undefined
					: eachNonEmpty(e.args, (a, at) => sub(a, keyRoster(closed, at)))
			return args === undefined || relation === undefined ? undefined : { ...e, relation, args }
		}
		case "closedRow": {
			const closed = scope.closed(e.relation)
			const relation = names.relation(e.relation)
			const args =
				closed === undefined ? undefined : each(e.args, (a, at) => sub(a, keyRoster(closed, at)))
			return args === undefined || relation === undefined ? undefined : { ...e, relation, args }
		}
		case "call":
		case "absent":
		case "exists":
			return undefined
	}
}

/**
 * A selection's conjuncts over the relation named `relation` as the previous snapshot spells them: each predicate
 * restated (restatedSelection), its literals and variant operations typed by `handled`, how each of the relation's
 * fields names handles, and each with its canonical text and the fields of `heading`, the relation's every field in its
 * order, it reads under their previous names. None where a conjunct does not restate: one that reads a field new to the
 * migration. A field new to the migration that no conjunct reads is no part of the selection, so a field added to the
 * relation leaves every selection over it, and every law and law column it names, as the previous snapshot spelled it.
 */
const restatedConjuncts = (
	relation: string,
	handled: (name: string) => Handled,
	heading: ReadonlyArray<string>,
	predicates: ReadonlyArray<ExprDesc>,
	names: Restating,
	target: Target
): ReadonlyArray<SpelledConjunct> | undefined => {
	const restated = restatedSelection(relation, handled, predicates, names, target)
	if (restated === undefined) {
		return undefined
	}
	const previousFields = heading.flatMap((f) => {
		const was = names.field(relation, f)
		return was === undefined ? [] : [was]
	})
	return restated.map((p) => ({
		text: ownedText(p, withoutSourceLocs),
		display: predicateSource(p, (f) => f, languagePattern),
		reads: previousFields.filter((f) => mentions(p, f))
	}))
}

/** How each of `fields` names handles, by its name: by its descriptor (descHandled). */
const fieldsHandled = (fields: ReadonlyArray<LawField>): ((name: string) => Handled) => {
	const handled = new Map<string, Handled>(
		fields.map((f) => [f.name, descHandled(f.desc)] as const)
	)
	return (name) => handled.get(name) ?? unhandled
}

/**
 * How each field of the relation named `relation` names handles, by its name: a relation of the target's theory's, an
 * ordinary, a closed or a stored derived relation, by its descriptor (fieldsHandled), and a live derived relation's,
 * which the theory holds none of, by its type in its heading, which the checked schema reads off its definition
 * (typeHandled), as every reader of its head types it (analysis/theory/columns.ts queryColumns).
 */
const sideHandled = (relation: string, target: Target): ((name: string) => Handled) => {
	const stored = target.theory.relations[relation]
	if (stored !== undefined) {
		return fieldsHandled(stored.fields)
	}
	const info = target.checked.relation(relation, SourceLoc(`relation ${relation}`, [relation]))
	const heading =
		info.kind === "relation" || info.kind === "closed" ? info.heading : info.analysis.read.heading
	const handled = new Map<string, Handled>(
		heading.map((c) => [c.name, typeHandled(c.type)] as const)
	)
	return (name) => handled.get(name) ?? unhandled
}

/**
 * A selection's conjuncts over the relation named `relation` as the previous snapshot spells them: each predicate
 * restated under the previous snapshot's names (restatedExpr), its literals and its variant operations typed by
 * `handled`, how each of the relation's fields names handles, the selection put in canonical form again (schema/own.ts
 * canonicalSelection), since a renamed field or handle may reorder it: the previous snapshot records every selection in
 * that one canonical form, so the selection it states is this one. None where a conjunct does not restate.
 */
const restatedSelection = (
	relation: string,
	handled: (name: string) => Handled,
	predicates: ReadonlyArray<ExprDesc>,
	names: Restating,
	target: Target
): ReadonlyArray<ExprDesc> | undefined => {
	const scope: Scope = {
		field: (name) => names.field(relation, name),
		handled,
		value: unhandled,
		closed: (name) => {
			const r = target.theory.relations[name]
			return r?.kind === "closed" ? r : undefined
		}
	}
	const restated = each(predicates, (p) => restatedExpr(p, unhandled, scope, names))
	if (restated === undefined) {
		return undefined
	}
	return canonicalSelection({ conjuncts: restated }).conjuncts
}

/** A spelling of a statement as the previous snapshot names what it reads (PreviousSpelling), as its readers take it:
 * whether it spelled every name, and each law it names as the previous snapshot states it. */
export interface RestatingSpelling extends Spelling {
	readonly complete: boolean
	readonly law: (law: TheoryLaw) => Identity<"law">
}

/**
 * The spelling of a statement as the previous snapshot names what it reads (PreviousNames). A name new to the migration
 * has no previous spelling, nor does a selection that does not restate (restatedConjuncts): the spelling then marks
 * itself incomplete, and a statement spelled by it is none the previous snapshot states, which its reader discards.
 */
class PreviousSpelling implements RestatingSpelling {
	readonly #names: Restating
	readonly #target: Target
	#complete = true

	constructor(names: PreviousNames, target: Target) {
		this.#names = restating(names, target)
		this.#target = target
	}

	/** Whether every name and selection the spelling was asked for has a previous spelling. */
	get complete(): boolean {
		return this.#complete
	}

	/** `own`, the target's spelling, where the previous snapshot spells none: the spelling is then incomplete. */
	#unspelled<S>(own: S): S {
		this.#complete = false
		return own
	}

	/** A law as the previous snapshot would have stated it (restatedLaw). */
	readonly law = (law: TheoryLaw): Identity<"law"> =>
		restatedLaw(law, this.#names, this.#target) ?? this.#unspelled(law.named)

	readonly relation = (relation: string): string =>
		this.#names.relation(relation) ?? this.#unspelled(relation)

	readonly field = (relation: string, field: string): string =>
		this.#names.field(relation, field) ?? this.#unspelled(field)

	/** A stored relation's side's conjuncts, over its fields, each typed by its descriptor. */
	readonly conjuncts = (
		relation: TheoryRelation,
		selection: ResolvedSelection
	): ReadonlyArray<SpelledConjunct> =>
		restatedConjuncts(
			relation.name,
			fieldsHandled(relation.fields),
			relation.fields.map((f) => f.name),
			selection.conjuncts.map((c) => c.predicate),
			this.#names,
			this.#target
		) ?? this.#unspelled([])

	/** A rule's side's conjuncts over its relation's heading, each field typed as its relation types it (sideHandled): a
	 * stored relation's by its descriptor, a live derived relation's head by its type in its heading, whose handles a
	 * declared rename renames as it does a stored field's. */
	readonly ruleConjuncts = (side: LawSide): ReadonlyArray<SpelledConjunct> =>
		restatedConjuncts(
			side.relation,
			sideHandled(side.relation, this.#target),
			side.heading,
			side.selection.conjuncts,
			this.#names,
			this.#target
		) ?? this.#unspelled([])

	readonly literal = (value: TypedLiteral, at: LawField): TypedLiteral =>
		restatedLiteral(value, at, this.#names) ?? this.#unspelled(value)
}

/**
 * What `restate` makes of the target's statements as the previous snapshot spells them (PreviousSpelling); none where
 * the spelling meets a name new to the migration. `target` is the target's law model, whose theory and checked schema
 * type what the statements read.
 */
export const restatedBy = <A>(
	names: PreviousNames,
	target: Target,
	restate: (spell: RestatingSpelling) => A | undefined
): A | undefined => {
	const spell = new PreviousSpelling(names, target)
	const a = restate(spell)
	return spell.complete ? a : undefined
}

/**
 * A law's identity as the previous snapshot would have minted it (PreviousNames): its statement (theory.ts
 * lawStatement) spelled with every relation, field, handle and conjunct it names under its previous name. None where
 * one of them is new to the migration: such a law is new to it.
 */
export const restatedLaw = (
	law: LawIdentity,
	names: PreviousNames,
	target: Target
): Identity<"law"> | undefined =>
	restatedBy(names, target, (spell) => identity.law(lawStatement(law, spell)))

/**
 * How the installation names what the target names (PreviousNames): each relation, roster and field by its conversion,
 * its table's, domain's or column's name, and each handle as it is. Two alike spellings of a name are one name to it.
 */
const installedNames: PreviousNames = Object.freeze({
	relation: (relation: string) => conversionOf(relation),
	field: (_relation: string, field: string) => conversionOf(field),
	handle: (_roster: string, handle: string) => handle
})

/**
 * A law's identity as the installation names what it reads (installedNames): its statement (theory.ts lawStatement)
 * spelled with every relation, roster and field it names by its conversion, so an alike spelling of one of them states
 * the same law, and two laws of one installation are two still, which no two alike names stand in. None where a
 * conjunct of it does not restate (restatedConjuncts). `target` is the law model, as restatedBy reads it.
 */
export const installedLaw = (law: LawIdentity, target: Target): Identity<"law"> | undefined =>
	restatedLaw(law, installedNames, target)

/**
 * A law column's identifier as the previous snapshot would have named it (PreviousNames): its statement with every
 * relation, field, handle and law it names restated (restatedLaw). A column a declaration only renames is then the very
 * column the previous snapshot holds under that identifier, its values unchanged, so the migration renames it; none
 * where its statement names something new to the migration, a column new to it. `laws` holds every law of the target's
 * theory by its identifier, and `target` is the target's law model (restatedBy).
 */
export const restatedLawColumn = (
	plan: LawColumnPlan,
	laws: ReadonlyMap<LawId, TheoryLaw>,
	names: PreviousNames,
	target: Target
): Identifier<"lawColumn"> | undefined =>
	restatedBy(names, target, (spell) => {
		const law = (named: Identity<"law">): Identity<"law"> => {
			const id = identifierOf(named)
			const stated = laws.get(id)
			if (stated === undefined) {
				defect(`the law ${id} a drawn column is named by is a law of the theory`)
			}
			return spell.law(stated)
		}
		return identifierOf(identity.lawColumn(lawColumnStatement(plan, spell, law)))
	})
