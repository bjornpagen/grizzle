/**
 * The closed monoids a fold accumulates in, each over the carriers it admits: its planes, each the operation it
 * accumulates by and what it accumulates at a step, and its identity on each. Every operation but concat commutes, so a
 * fold over a counted family, whose order is hidden, has one value whatever order its members are in; concat, text's
 * free monoid, does not, so only a sequence, an ordered family or a tree, folds by it (check/fold.ts foldRule).
 *
 * A monoid is data, read by every site that draws or proves a fold: the CHECK that proves each after and the law of a
 * fold's ends (`combine` over descriptions), the host's fill (`combine` over host values), and each window a statement
 * draws a plane by (`accumulations`: its aggregate, its arithmetic, and a step off the fold's selection). No site
 * dispatches on a monoid's name.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { int8Min } from "#compiler/core/integers.ts"
import type { MonoidName } from "#compiler/core/writings.ts"
import { integerRanges, MoneyText } from "#compiler/ir/carriers.ts"
import { DecimalText } from "#compiler/ir/decimal.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { AggregateFn } from "#compiler/ir/rel.ts"
import { baseOf, codeHandles, naturalName, type ScalarType } from "#compiler/ir/scalar.ts"

/** The associative operations a plane accumulates by, each total over the carriers its monoid admits: an exact sum, a
 * set's union, the greater of two values, and text's concatenation. */
export type AccumulateFn = "add" | "union" | "greatest" | "concat"

/** The scalar operations a combine applies: a plane's accumulation, and the meet twos's second plane steps by. */
export type CombineFn = AccumulateFn | "intersection"

/** What a fold's step reads of its member: nothing, the count's step of one, or a value. */
export type CombineStep<E> = { readonly kind: "one" } | { readonly kind: "value"; readonly expr: E }

/**
 * How a combine builds an expression of its caller's representation: the constant one a count adds, and an
 * application of one of the scalar operations to two operands.
 */
export interface CombineBuild<E> {
	readonly one: E
	readonly apply: (fn: CombineFn, left: E, right: E) => E
}

/**
 * One plane of a monoid: its after is `fn(before, delta)`, the delta at a step its value (count's one), or (`met`)
 * that value met with the first plane's before, the handles a step sets that a step before it set (twos's second
 * plane).
 */
export interface MonoidPlane {
	readonly fn: AccumulateFn
	readonly delta: "step" | "met"
}

/**
 * A step off a fold's selection, as a window of masked steps reads it: a value the operation leaves any accumulation
 * unchanged by, its identity where it has one of its own (`zero`, add's 0; `empty`, concat's empty text), or, for an
 * idempotent operation (greatest, union), the plane's first before, which it combines with to itself.
 */
export type OffStep = "zero" | "empty" | "first"

/**
 * How an operation accumulates a run of steps: whether their order is invisible (`commutative`); the aggregate a window
 * of a group's rows in slot order accumulates them by, which is also the one a counted family's hidden end is stated by
 * where the theory has it (sum and max; a union's end is stated handle by handle, and concat's order is visible);
 * whether the steps accumulate exactly, in numeric (`exact`, add's), so no sum rounds or overflows before it is
 * stored; and the step off a fold's selection (`off`).
 */
export interface Accumulation {
	readonly commutative: boolean
	readonly aggregate: "sum" | "max" | "bit_or" | "string_agg"
	readonly exact: boolean
	readonly off: OffStep
}

/** Each operation's accumulation. */
export const accumulations: { readonly [F in AccumulateFn]: Accumulation } = Object.freeze({
	add: Object.freeze({
		commutative: true,
		aggregate: "sum",
		exact: true,
		off: "zero"
	}),
	union: Object.freeze({
		commutative: true,
		aggregate: "bit_or",
		exact: false,
		off: "first"
	}),
	greatest: Object.freeze({
		commutative: true,
		aggregate: "max",
		exact: false,
		off: "first"
	}),
	concat: Object.freeze({
		commutative: false,
		aggregate: "string_agg",
		exact: false,
		off: "empty"
	})
})

/** A closed monoid: its name, its planes, the step it reads, the carriers it admits and its identity. */
export interface MonoidSpec {
	readonly name: MonoidName
	readonly planes: NonEmptyReadonlyArray<MonoidPlane>
	/**
	 * Whether its combine's order is invisible, its planes' operations all commuting: count, sum, or, twos and max are,
	 * so a counted family admits each and refuses only a visible accumulator; concat is not, so a counted family refuses
	 * it.
	 */
	readonly commutative: boolean
	/** count takes no step value; the others one of a carrier it admits (`identityOf`). */
	readonly step: "none" | "value"
	/**
	 * The identity of each plane on `carrier` where the monoid admits it: 0, the empty set, the carrier's least value (a
	 * closed id's its roster's first live handle, which the lowering writes as its code), or the empty text; undefined
	 * where it does not, so admission and the identity are one answer (check/fold.ts foldRule reads both from it).
	 */
	readonly identityOf: (carrier: ScalarType) => NonEmptyReadonlyArray<TypedLiteral> | undefined
}

/** A step's value: its own, or the one a count adds. */
export const stepValue = <E>(step: CombineStep<E>, build: CombineBuild<E>): E =>
	step.kind === "value" ? step.expr : build.one

/**
 * A plane's delta at `step` (MonoidPlane): the step itself, or its value met with the first plane's before, `ones`,
 * which only a met plane reads.
 */
export const deltaOf = <E>(
	plane: MonoidPlane,
	step: CombineStep<E>,
	ones: () => E,
	build: CombineBuild<E>
): CombineStep<E> => {
	switch (plane.delta) {
		case "step":
			return step
		case "met":
			return { kind: "value", expr: build.apply("intersection", ones(), stepValue(step, build)) }
	}
}

/**
 * Each plane's after from the befores, one per plane, and the step, built by `build`: `fn(before, delta)` (MonoidPlane),
 * total operations only, so every after is a generation expression.
 */
export const combine = <E>(
	monoid: MonoidSpec,
	befores: NonEmptyReadonlyArray<E>,
	step: CombineStep<E>,
	build: CombineBuild<E>
): NonEmptyReadonlyArray<E> =>
	mapNonEmpty(monoid.planes, (plane, p) => {
		const before = defined(befores[p], "a combine reads a before per plane")
		const delta = stepValue(
			deltaOf(plane, step, () => befores[0], build),
			build
		)
		return build.apply(plane.fn, before, delta)
	})

/** Whether a type is natural: the builtin domain over bigint whose values are never below zero. */
const isNatural = (t: ScalarType): boolean => {
	const { domain } = t
	return domain?.name === naturalName && baseOf(t).carrier === "int8"
}

const zeroInteger: TypedLiteral = Object.freeze({ kind: "int", value: 0n })
const zeroNumeric: TypedLiteral = Object.freeze({
	kind: "numeric",
	value: defined(DecimalText.parse("0"), "0")
})
const emptySet: TypedLiteral = Object.freeze({ kind: "handles", handles: Object.freeze([]) })
const emptyText: TypedLiteral = Object.freeze({ kind: "text", value: "" })

/** A monoid's identity on a type of one carrier it admits: one literal per plane, or none where the type has none. */
type CarrierIdentity = (t: ScalarType) => NonEmptyReadonlyArray<TypedLiteral> | undefined

/** An identity that is the same literals on every type of its carrier. */
const always =
	(identity: NonEmptyReadonlyArray<TypedLiteral>): CarrierIdentity =>
	() =>
		identity

/** An integer carrier's least value, natural's 0. */
const leastInteger =
	(carrier: "int2" | "int4" | "int8"): CarrierIdentity =>
	(t) =>
		isNatural(t) ? [zeroInteger] : [{ kind: "int", value: integerRanges[carrier][0] }]

/**
 * The carriers each monoid's step value may be of, each with the monoid's identity on a type of it: the one roster of
 * what a fold accumulates, which each monoid's identityOf reads (`identityAt`) and the types read too
 * (types/schema/statements.ts MonoidSql), so the two never differ. count reads no step value, so it admits none here;
 * its accumulators are naturals.
 *
 * - sum: the carriers with a zero, each an exact one, whose sums never round and whose combine a CHECK proves in exact
 *   arithmetic: the integer types, natural and numeric, numeric(p, s) and numeric alike, never a float. numeric's
 *   addition is exact at every typmod and at none, its NaN and infinities combining as numeric.c says
 *   (scalar/compute/numeric.ts add), and a sum past what its plane holds, numeric(p, s)'s precision or numeric's own
 *   limit, is refused with 22003 as an integer's past its width is. Money is none: its exact arithmetic is through its
 *   STABLE cast to numeric, which no CHECK holds, and its own addition raises on overflow instead of failing the law, so
 *   a sum of money is a numeric or a bigint of its minor units.
 * - or and twos: a set, each plane's identity the empty set.
 * - max: the carriers with a least value: natural's 0, an integer type's minimum, money's, and an ordered roster's
 *   closed id's first handle it can be (ir/scalar.ts codeHandles), its subset's where it has one, which holds its least
 *   code. An unordered roster's closed id has none (ir/scalar.ts
 *   unorderedCodeCapabilities), since no handle comes before another, and an empty roster's has no value at all.
 * - concat: text, refined or not; an accumulator's start, the empty text, is of its language.
 */
export const stepCarriers = Object.freeze({
	count: Object.freeze({}),
	sum: Object.freeze({
		int2: always([zeroInteger]),
		int4: always([zeroInteger]),
		int8: always([zeroInteger]),
		numeric: always([zeroNumeric])
	}),
	or: Object.freeze({ bits: always([emptySet]) }),
	twos: Object.freeze({ bits: always([emptySet, emptySet]) }),
	max: Object.freeze({
		int2: leastInteger("int2"),
		int4: leastInteger("int4"),
		int8: leastInteger("int8"),
		code: (t: ScalarType): NonEmptyReadonlyArray<TypedLiteral> | undefined => {
			const base = baseOf(t)
			const first = base.carrier === "code" ? codeHandles(base)[0] : undefined
			return base.carrier === "code" && base.caps.includes("minMax") && first !== undefined
				? [{ kind: "handle", handle: first }]
				: undefined
		},
		money: always([
			{ kind: "money", value: defined(MoneyText.parse(`${int8Min}`), "money's least") }
		])
	}),
	concat: Object.freeze({ text: always([emptyText]) })
}) satisfies { readonly [M in MonoidName]: Readonly<Record<string, CarrierIdentity>> }

/** A monoid's identity on a type, read off its carriers (stepCarriers): undefined where it admits no type of its carrier. */
const identityAt =
	(carriers: Readonly<Record<string, CarrierIdentity>>): MonoidSpec["identityOf"] =>
	(t) => {
		const { carrier } = baseOf(t)
		const identity = Object.hasOwn(carriers, carrier) ? carriers[carrier] : undefined
		return identity === undefined ? undefined : identity(t)
	}

/** A monoid of `planes`, its commutativity theirs. */
const monoid = (spec: Omit<MonoidSpec, "commutative">): MonoidSpec =>
	Object.freeze({
		...spec,
		planes: Object.freeze(mapNonEmpty(spec.planes, (p) => Object.freeze(p))),
		commutative: spec.planes.every((p) => accumulations[p.fn].commutative)
	})

const count = monoid({
	name: "count",
	planes: [{ fn: "add", delta: "step" }],
	step: "none",
	identityOf: (t) => (isNatural(t) ? [zeroInteger] : undefined)
})

const sum = monoid({
	name: "sum",
	planes: [{ fn: "add", delta: "step" }],
	step: "value",
	identityOf: identityAt(stepCarriers.sum)
})

const or = monoid({
	name: "or",
	planes: [{ fn: "union", delta: "step" }],
	step: "value",
	identityOf: identityAt(stepCarriers.or)
})

/** Two planes over a set: the handles some step sets, and the handles two steps set. */
const twos = monoid({
	name: "twos",
	planes: [
		{ fn: "union", delta: "step" },
		{ fn: "union", delta: "met" }
	],
	step: "value",
	identityOf: identityAt(stepCarriers.twos)
})

const max = monoid({
	name: "max",
	planes: [{ fn: "greatest", delta: "step" }],
	step: "value",
	identityOf: identityAt(stepCarriers.max)
})

/**
 * Text's free monoid: the empty text, and `before || x`. A separator is no part of it: a separated join has no identity
 * on text, since the empty text joined to x would be the separator and x. A sequence's member, which knows its index,
 * states the separator in its own step value instead: its token with the separator before it, but at index 0, so the
 * fold's end is the tokens joined by the separator.
 */
const concat = monoid({
	name: "concat",
	planes: [{ fn: "concat", delta: "step" }],
	step: "value",
	identityOf: identityAt(stepCarriers.concat)
})

/** The admitted monoids, by name. */
export const monoidSpecs: { readonly [M in MonoidName]: MonoidSpec } = Object.freeze({
	count,
	sum,
	or,
	twos,
	max,
	concat
})

/**
 * A sum's value over no row, its identity at the sum's result type (scalar/aggregate.ts sumOverloads): an exact sum's
 * zero, numeric's or an exact integer's; exact money's zero amount; and a float's -0, IEEE 754's additive identity, the
 * sum a float sum of no row is as one of rows that are each -0 is (lower/conservative/group signedZero, JavaScript's
 * Math.sumPrecise of none). A sum has no other result type.
 */
const sumOfNone = (result: ScalarType): readonly [] | readonly [TypedLiteral] => {
	const base = baseOf(result)
	switch (base.carrier) {
		case "numeric":
		case "int2":
		case "int4":
		case "int8":
			return [defined(identityAt(stepCarriers.sum)(result), "an exact sum's zero")[0]]
		case "exactInteger":
			return [zeroInteger]
		case "money":
		case "exactMoney":
			return [{ kind: "money", value: defined(MoneyText.parse("0"), "money's zero") }]
		case "float4":
		case "float8":
			return [{ kind: "floatSpecial", value: "-0" }]
		case "bool":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "text":
		case "bytes":
		case "sha256":
		case "enUsAl2Key":
		case "code":
		case "bits":
		case "range4":
		case "range8":
		case "rangeDate":
		case "vector":
		case "tsvector":
		case "variant":
			return []
	}
}

/**
 * An aggregate's value over no row of its input, its identity, where it has one: count's zero and a sum's
 * (sumOfNone), at its result type; none for a mean, a least, a greatest or a boolean fold, whose value over no row is
 * no value of its type. A total fold (ir/rel.ts FoldOver) holds one for each of its aggregates.
 */
export const aggregateIdentity = (
	fn: AggregateFn,
	result: ScalarType
): readonly [] | readonly [TypedLiteral] => {
	switch (fn) {
		case "count": {
			const found = count.identityOf(result)
			return found === undefined ? [] : [found[0]]
		}
		case "sum":
			return sumOfNone(result)
		case "avg":
		case "min":
		case "max":
		case "boolAnd":
		case "boolOr":
			return []
	}
}
