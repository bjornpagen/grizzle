/** What the properties of certificates.test.ts read: its spaces, models and helpers. */

import { indices, maxOf } from "@bjornpagen/grizzle-text/base/array"
import {
	array,
	boolean,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	recorded,
	weighted,
	steeredAtList,
	type Steered
} from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Order, pipe, Record as Rec, String as Str } from "effect"
import type { RecursionRefusal } from "#compiler/core/causes.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { MoneyText } from "#compiler/ir/carriers.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { DecimalText } from "#compiler/ir/decimal.ts"
import type { FieldDesc, PgScalarName } from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import { type LogicalQuery, paramColumns } from "#compiler/ir/products.ts"
import type { Heading, NodeOf, TerminationCert } from "#compiler/ir/rel.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import type { Uuid } from "#compiler/public/fields.ts"
import {
	decodedQuery,
	type AuthoredExprDesc as ExprDesc,
	type QueryDesc,
	type RuleDesc,
	textDesc
} from "#test/support/fixtures/ir/desc.ts"
import { idDesc } from "#test/support/ids.ts"
import { Identities, type Interned } from "#test/support/kernel/identity.ts"
import { canonicalFacts, type GenFacts } from "#test/support/oracle/gen/facts.ts"
import type { GenParam } from "#test/support/oracle/gen/query.ts"
import type { GenSchema } from "#test/support/oracle/gen/schema.ts"
import { nonEmptyList } from "#test/support/oracle/pick.ts"
import { noBindings, Reference, unobserved } from "#test/support/oracle/reference/evaluate.ts"
import { noFunctions } from "#test/support/oracle/reference/functions.ts"
import { valueIdentity } from "#test/support/oracle/reference/values.ts"
import { pickFrom, pickIndex } from "#test/support/pick.ts"
import {
	cast,
	compute,
	eq,
	lit,
	match,
	narrowed,
	param,
	plainVar,
	ref,
	relationSource,
	rule,
	typedLit,
	varRef,
	vars
} from "#test/support/unit/check/dsl.ts"

type Carrier = "int2" | "int4" | "int8"

const ranges: Readonly<Record<Carrier, readonly [bigint, bigint]>> = {
	int2: [-32768n, 32767n],
	int4: [-2147483648n, 2147483647n],
	int8: [-9223372036854775808n, 9223372036854775807n]
}

type Spelling = "typed" | "untyped" | "cast"

interface Lit {
	readonly value: number
	readonly spelling: Spelling
}

type Op = "lt" | "le" | "eq" | "ge" | "gt" | "ne"

/** A literal bound near one of the carrier's extremes: the extreme, or one or two inside it. */
interface Edge {
	readonly extreme: "min" | "max"
	readonly inside: 0 | 1 | 2
}

type Bound = number | "param" | Edge

type Guard =
	| { readonly kind: "compare"; readonly op: Op; readonly bound: Bound; readonly flipped: boolean }
	| { readonly kind: "between"; readonly low: number; readonly high: number }

type Step =
	| { readonly kind: "add" | "addLeft" | "sub"; readonly k: Lit }
	| { readonly kind: "copy" | "copyTag" | "mul" | "addCost" | "cost" | "costPlus" }
	| { readonly kind: "literal"; readonly value: Lit }

type Tag =
	| { readonly kind: "literal"; readonly value: Lit }
	| { readonly kind: "copy" | "cost" | "costPlus" | "mul" }

type Mark = { readonly kind: "literal"; readonly value: string } | { readonly kind: "copy" }

interface ArmSpec {
	readonly h: Step
	readonly t: Tag
	readonly m: Mark
	readonly guards: ReadonlyArray<Guard>
	/** The guards as one AND conjunct. */
	readonly nested: boolean
	readonly pinned: boolean
}

interface Spec {
	readonly carrier: Carrier
	readonly seeds: ReadonlyArray<{ readonly h: Lit; readonly t: Lit; readonly m: string }>
	readonly arms: ReadonlyArray<ArmSpec>
}

const litGen =
	(min: number, max: number): Gen<Lit> =>
	(source) => ({
		value: source.draw(int(min, max)),
		spelling: source.draw(element<Spelling>(["typed", "untyped", "cast"]))
	})

const guardGen: Gen<Guard> = weighted([
	[
		5,
		(source) => ({
			kind: source.draw(constant<"compare">("compare")),
			op: source.draw(element<Op>(["lt", "le", "eq", "ge", "gt", "ne"])),
			bound: source.draw(
				weighted<Bound>([
					[5, int(-2, 8)],
					[1, constant<"param">("param")],
					[
						1,
						(source) => ({
							extreme: source.draw(element<"min" | "max">(["min", "max"])),
							inside: source.draw(element<0 | 1 | 2>([0, 1, 2]))
						})
					]
				])
			),
			flipped: source.draw(boolean)
		})
	],
	[
		1,
		map(
			(source) => [source.draw(int(-2, 4)), source.draw(int(0, 6))] as const,
			([low, width]): Guard => ({ kind: "between", low, high: low + width })
		)
	]
])

const stepGen: Gen<Step> = weighted([
	[4, map(litGen(0, 3), (k): Step => ({ kind: "add", k }))],
	[3, map(litGen(0, 3), (k): Step => ({ kind: "sub", k }))],
	[1, map(litGen(1, 3), (k): Step => ({ kind: "addLeft", k }))],
	[1, element<Step>([{ kind: "copy" }, { kind: "copyTag" }, { kind: "mul" }])],
	[1, element<Step>([{ kind: "addCost" }, { kind: "cost" }, { kind: "costPlus" }])],
	[1, map(litGen(-3, 12), (value): Step => ({ kind: "literal", value }))]
])

const tagGen: Gen<Tag> = weighted([
	[4, map(litGen(0, 3), (value): Tag => ({ kind: "literal", value }))],
	[3, constant<Tag>({ kind: "copy" })],
	[2, element<Tag>([{ kind: "cost" }, { kind: "costPlus" }])],
	[1, constant<Tag>({ kind: "mul" })]
])

const marks = ["a", "b", "c"] as const

const markGen: Gen<Mark> = oneOf([
	map(element(marks), (value): Mark => ({ kind: "literal", value })),
	constant<Mark>({ kind: "copy" })
])

const armGen: Gen<ArmSpec> = (source) => ({
	h: source.draw(stepGen),
	t: source.draw(tagGen),
	m: source.draw(markGen),
	guards: source.draw(array(guardGen, { min: 0, max: 2 })),
	nested: source.draw(boolean),
	pinned: source.draw(
		weighted([
			[4, constant(false)],
			[1, constant(true)]
		])
	)
})

/** What a carrier lets an arm read: the edge's cost is an integer, a vertex's rank a smallint. */
const fitted = (carrier: Carrier, arm: ArmSpec): ArmSpec => {
	const costs = carrier === "int4"
	const h: Step =
		!costs && (arm.h.kind === "addCost" || arm.h.kind === "cost" || arm.h.kind === "costPlus")
			? { kind: "copy" }
			: arm.h
	const t: Tag =
		!costs && (arm.t.kind === "cost" || arm.t.kind === "costPlus") ? { kind: "copy" } : arm.t
	return { ...arm, h, t, pinned: arm.pinned && carrier === "int2" }
}

const seedsGen = array(
	(source) => ({
		h: source.draw(litGen(-3, 12)),
		t: source.draw(litGen(0, 3)),
		m: source.draw(element(marks))
	}),
	{ min: 1, max: 2 }
)

const populationGen: Gen<Spec> = map(
	(source) => ({
		carrier: source.draw(element<Carrier>(["int2", "int4", "int8"])),
		seeds: source.draw(seedsGen),
		arms: source.draw(array(armGen, { min: 1, max: 2 }))
	}),
	(s) => ({ ...s, arms: Arr.map(s.arms, (a) => fitted(s.carrier, a)) })
)

/**
 * An open counter beside a copy of t, whose estimate is its carrier's whole range, which the population reaches only
 * over smallint with every arm bounded, too rarely: over smallint, one arm copies t into h and another steps h by k
 * toward a literal bound, each arm's other parts drawn as the population draws them.
 */
const openCounterGen: Gen<Spec> = map(
	(source) => ({
		seeds: source.draw(seedsGen),
		copy: source.draw(armGen),
		counter: source.draw(armGen),
		k: source.draw(litGen(1, 3)),
		down: source.draw(boolean),
		bound: source.draw(int(-2, 8))
	}),
	({ seeds, copy, counter, k, down, bound }): Spec => {
		const toward: Guard = { kind: "compare", op: down ? "gt" : "lt", bound, flipped: false }
		return {
			carrier: "int2",
			seeds,
			arms: [
				fitted("int2", { ...copy, h: { kind: "copyTag" } }),
				fitted("int2", {
					...counter,
					h: { kind: down ? "sub" : "add", k },
					guards: [toward, ...counter.guards],
					pinned: false
				})
			]
		}
	}
)

/**
 * Data twice in one column, which the population reaches only over integer with two arms reading an edge's cost into
 * t: over integer, two arms whose t reads the cost, each arm's other parts drawn as the population draws them.
 */
const twoCostsGen: Gen<Spec> = map(
	(source) => ({
		seeds: source.draw(seedsGen),
		arms: source.draw((source) => [source.draw(armGen), source.draw(armGen)] as const),
		t: source.draw(
			(source) =>
				[
					source.draw(element<Tag>([{ kind: "cost" }, { kind: "costPlus" }])),
					source.draw(element<Tag>([{ kind: "cost" }, { kind: "costPlus" }]))
				] as const
		)
	}),
	({ seeds, arms, t }): Spec => ({
		carrier: "int4",
		seeds,
		arms: [fitted("int4", { ...arms[0], t: t[0] }), fitted("int4", { ...arms[1], t: t[1] })]
	})
)

/**
 * An estimate a vertex with a self-loop reaches exactly, which the population draws too rarely for the fixpoint to catch
 * an estimate one state short: one seed, a counter stepping by one toward a literal bound that copies t and m, and arms
 * that copy h and t and set a mark, so the fixpoint holds every value of the counter's range with every mark.
 */
const saturatingGen: Gen<Spec> = map(
	(source) => ({
		carrier: source.draw(element<Carrier>(["int2", "int4", "int8"])),
		seed: source.draw((source) => ({
			h: source.draw(litGen(-3, 12)),
			t: source.draw(litGen(0, 3)),
			m: source.draw(element(marks))
		})),
		k: source.draw(litGen(1, 1)),
		down: source.draw(boolean),
		inclusive: source.draw(boolean),
		bound: source.draw(int(-2, 8)),
		flipped: source.draw(boolean),
		switches: source.draw(array(element(marks), { min: 0, max: 2 }))
	}),
	({ carrier, seed, k, down, inclusive, bound, flipped, switches }): Spec => {
		const op: Op = down ? (inclusive ? "ge" : "gt") : inclusive ? "le" : "lt"
		return {
			carrier,
			seeds: [seed],
			arms: [
				{
					h: { kind: down ? "sub" : "add", k },
					t: { kind: "copy" },
					m: { kind: "copy" },
					guards: [{ kind: "compare", op, bound, flipped }],
					nested: false,
					pinned: false
				},
				...Arr.map(switches, (value): ArmSpec => ({
					h: { kind: "copy" },
					t: { kind: "copy" },
					m: { kind: "literal", value },
					guards: [],
					nested: false,
					pinned: false
				}))
			]
		}
	}
)

/**
 * A vertex holding more states than the estimate with its data once, which the population draws about one case in
 * 5,000: over integer, one seed, and two arms that copy h and m, one reading the edge's cost into t and the other the
 * cost plus one, so an edge into a vertex gives it two values of t where the estimate counts t's data as one. The
 * estimate with the data once is two, and the root entered by an edge whose cost is neither its seed's t nor one less,
 * or a vertex entered by edges of two costs, holds three states or more.
 */
const costsAtOneVertexGen: Gen<Spec> = map(
	(source) => ({
		h: source.draw(litGen(-3, 12)),
		t: source.draw(litGen(0, 3)),
		m: source.draw(element(marks))
	}),
	(seed): Spec => ({
		carrier: "int4",
		seeds: [seed],
		arms: Arr.map([{ kind: "cost" }, { kind: "costPlus" }] as const, (t): ArmSpec => ({
			h: { kind: "copy" },
			t,
			m: { kind: "copy" },
			guards: [],
			nested: false,
			pinned: false
		}))
	})
)

/**
 * A counter at the carrier's edge: a counter stepping by k (`steps`) toward a literal bound at the extreme it moves to,
 * the extreme or one or two inside it, so its next value leaves the carrier where k passes the room the bound leaves
 * and lands on the extreme or inside it where it does not; the counter's other parts and its other guards drawn by
 * `counters`, and the arms beside it by `others`.
 */
const carrierEdgeOf = (
	counters: Gen<ArmSpec>,
	steps: Gen<Lit>,
	others: Gen<ReadonlyArray<ArmSpec>>
): Gen<Spec> =>
	map(
		(source) => ({
			carrier: source.draw(element<Carrier>(["int2", "int4", "int8"])),
			seeds: source.draw(seedsGen),
			counter: source.draw(counters),
			k: source.draw(steps),
			down: source.draw(boolean),
			inclusive: source.draw(boolean),
			inside: source.draw(element<0 | 1 | 2>([0, 1, 2])),
			flipped: source.draw(boolean),
			others: source.draw(others)
		}),
		({ carrier, seeds, counter, k, down, inclusive, inside, flipped, others }): Spec => {
			const toward: Guard = {
				kind: "compare",
				op: down ? (inclusive ? "ge" : "gt") : inclusive ? "le" : "lt",
				bound: { extreme: down ? "min" : "max", inside },
				flipped
			}
			return {
				carrier,
				seeds,
				arms: [
					fitted(carrier, {
						...counter,
						h: { kind: down ? "sub" : "add", k },
						guards: [toward, ...counter.guards],
						pinned: false
					}),
					...Arr.map(others, (arm) => fitted(carrier, arm))
				]
			}
		}
	)

/**
 * A counter at the carrier's edge, which the population draws a few times a run, too rarely to reach carrier overflow
 * at a literal bound every run: a counter stepping by one to three, its other guards and a second arm drawn as the
 * population draws them. It reaches carrier overflow at a literal bound about one case in four, and a narrowing unproved
 * one step past a literal bound one in nine.
 */
const carrierEdgeGen: Gen<Spec> = carrierEdgeOf(
	armGen,
	litGen(1, 3),
	array(armGen, { min: 0, max: 1 })
)

const specGen: Gen<Spec> = weighted([
	[14, populationGen],
	[1, openCounterGen],
	[1, twoCostsGen],
	[2, saturatingGen],
	[1, costsAtOneVertexGen],
	[1, carrierEdgeGen]
])

const typeOf = (carrier: Carrier): FieldDesc => ({
	kind: "pg",
	type: carrier satisfies PgScalarName
})

const markType: FieldDesc = textDesc("^[a-c]$", "u")

/** The host value a literal of the carrier is spelled in: a bigint for bigint, a number otherwise. */
const host = (carrier: Carrier, value: number): number | bigint =>
	carrier === "int8" ? BigInt(value) : value

/** A narrower integer type the carrier's literal can be cast from, exactly. */
const narrower: Readonly<Record<Carrier, FieldDesc | undefined>> = {
	int2: undefined,
	int4: { kind: "pg", type: "int2" },
	int8: { kind: "pg", type: "int4" }
}

/** A head literal in its spelling. */
const literal = (carrier: Carrier, l: Lit): ExprDesc => {
	const from = narrower[carrier]
	if (l.spelling === "cast" && from !== undefined) {
		return cast(typedLit(l.value, from), typeOf(carrier))
	}
	return l.spelling === "untyped"
		? lit(host(carrier, l.value))
		: typedLit(host(carrier, l.value), typeOf(carrier))
}

/** An operand literal, typed or untyped. */
const operand = (carrier: Carrier, l: Lit): ExprDesc =>
	l.spelling === "untyped"
		? lit(host(carrier, l.value))
		: typedLit(host(carrier, l.value), typeOf(carrier))

const h = varRef("self.h")

const t = varRef("self.t")

const m = varRef("self.m")

const cost = ref("Edge", "cost")

const flips: Readonly<Record<Op, Op>> = {
	lt: "gt",
	le: "ge",
	eq: "eq",
	ge: "le",
	gt: "lt",
	ne: "ne"
}

/** A literal bound's value in the carrier. */
const boundValue = (carrier: Carrier, bound: number | Edge): bigint => {
	if (typeof bound === "number") {
		return BigInt(bound)
	}
	const [min, max] = ranges[carrier]
	return bound.extreme === "max" ? max - BigInt(bound.inside) : min + BigInt(bound.inside)
}

/** The host value of a carrier's literal, exactly: a bigint for bigint, a number otherwise. */
const exact = (carrier: Carrier, value: bigint): number | bigint =>
	carrier === "int8" ? value : Number(value)

const guardDesc = (carrier: Carrier, g: Guard): ExprDesc => {
	if (g.kind === "between") {
		return {
			kind: "between",
			arg: h,
			low: lit(host(carrier, g.low)),
			high: lit(host(carrier, g.high))
		}
	}
	if (g.bound === "param") {
		return { kind: "compare", op: g.op, left: h, right: param("max", typeOf(carrier)) }
	}
	const bound = exact(carrier, boundValue(carrier, g.bound))
	return g.flipped
		? { kind: "compare", op: flips[g.op], left: typedLit(bound, typeOf(carrier)), right: h }
		: { kind: "compare", op: g.op, left: h, right: typedLit(bound, typeOf(carrier)) }
}

/**
 * A step h ± k over the current h is a counter, whose exact value the recursion's bound narrows into the carrier; every
 * other integer arithmetic, and a step over a pinned h, which is data, narrows under its guard, as a program writes it.
 */
const stepDesc = (carrier: Carrier, s: Step, pinned: boolean): ExprDesc => {
	const counter = (step: ExprDesc): ExprDesc => (pinned ? narrowed(step, carrier) : step)
	switch (s.kind) {
		case "add":
			return counter(compute("add", h, operand(carrier, s.k)))
		case "addLeft":
			return counter(compute("add", typedLit(host(carrier, s.k.value), typeOf(carrier)), h))
		case "sub":
			return counter(compute("sub", h, operand(carrier, s.k)))
		case "copy":
			return h
		case "copyTag":
			return t
		case "mul":
			return narrowed(compute("mul", h, lit(host(carrier, 2))), carrier)
		case "addCost":
			return narrowed(compute("add", h, cost), carrier)
		case "cost":
			return cost
		case "costPlus":
			return narrowed(compute("add", cost, lit(1)), carrier)
		case "literal":
			return literal(carrier, s.value)
	}
}

const tagDesc = (carrier: Carrier, tag: Tag): ExprDesc => {
	switch (tag.kind) {
		case "literal":
			return literal(carrier, tag.value)
		case "copy":
			return t
		case "cost":
			return cost
		case "costPlus":
			return narrowed(compute("add", cost, lit(1)), carrier)
		case "mul":
			return narrowed(compute("mul", t, lit(host(carrier, 2))), carrier)
	}
}

const recArm = (carrier: Carrier, arm: ArmSpec): RuleDesc => {
	const guards = Arr.map(arm.guards, (g) => guardDesc(carrier, g))
	return rule({
		vars: [
			plainVar("self.node"),
			plainVar("self.h"),
			plainVar("self.t"),
			plainVar("self.m"),
			...vars("Edge", "to", "cost")
		],
		matches: [
			match({ kind: "self" }, { node: varRef("self.node"), h, t, m }),
			match(relationSource("Edge"), { from: varRef("self.node"), to: ref("Edge", "to"), cost }),
			...(arm.pinned ? [match(relationSource("Vertex"), { id: varRef("self.node"), rank: h })] : [])
		],
		where:
			arm.nested && Arr.isReadonlyArrayNonEmpty(guards) && guards.length > 1
				? [{ kind: "and", args: guards }]
				: guards,
		head: {
			node: ref("Edge", "to"),
			h: stepDesc(carrier, arm.h, arm.pinned),
			t: tagDesc(carrier, arm.t),
			m: arm.m.kind === "copy" ? m : lit(arm.m.value)
		},
		interiors: [],
		attach: []
	})
}

export const descOfSpec = (spec: Spec): QueryDesc =>
	decodedQuery({
		kind: "recursive",
		recursive: {
			name: "Gen",
			row: {
				node: idDesc,
				h: typeOf(spec.carrier),
				t: typeOf(spec.carrier),
				m: markType
			},
			base: Arr.map(nonEmptyList(spec.seeds, "a spec's seeds"), (seed) =>
				rule({
					vars: vars("Vertex", "id"),
					matches: [match(relationSource("Vertex"), { id: ref("Vertex", "id") })],
					where: [eq(ref("Vertex", "id"), param("start", idDesc))],
					head: {
						node: ref("Vertex", "id"),
						h: literal(spec.carrier, seed.h),
						t: literal(spec.carrier, seed.t),
						m: lit(seed.m)
					},
					interiors: [],
					attach: []
				})
			),
			rec: Arr.map(nonEmptyList(spec.arms, "a spec's arms"), (arm) => recArm(spec.carrier, arm))
		}
	})

/** A refusal of admission's rules, or the PartialOperation of a counter's narrowing no bound proves. */
type ModelRefusal =
	| { readonly kind: "carrierOverflow" }
	| { readonly kind: "unboundedState" }
	| { readonly kind: "unprovedNarrowing" }

type Verdict =
	| { readonly kind: "refused"; readonly refusal: ModelRefusal }
	| {
			readonly kind: "admitted"
			readonly family: TerminationCert["kind"]
			readonly estimate: bigint
			readonly counters: boolean
	  }

/**
 * What the rules estimate of a spec before any bound: a refusal they decide first, or the admitted family, its state
 * estimate, whether it counts, and whether its counter's exact step narrows into the carrier: every value the step
 * computes from every state h holds, the counter's least plus its most negative step through its greatest plus its most
 * positive one, lies in the carrier's range.
 */
type Estimate =
	| {
			readonly kind: "refused"
			readonly refusal: Exclude<ModelRefusal, { readonly kind: "unprovedNarrowing" }>
	  }
	| {
			readonly kind: "admitted"
			readonly family: TerminationCert["kind"]
			readonly estimate: bigint
			readonly counters: boolean
			readonly narrows: boolean
	  }

type Form =
	| { readonly kind: "literal"; readonly value: number }
	| { readonly kind: "data" }
	| { readonly kind: "copyOwn" }
	| { readonly kind: "copyTag" }
	| { readonly kind: "own" }
	| { readonly kind: "counter"; readonly delta: bigint; readonly produced: bigint }

/** The last value the guards let a counter moving by `delta` advance from. */
const limitOf = (
	carrier: Carrier,
	guards: ReadonlyArray<Guard>,
	delta: bigint
): bigint | undefined => {
	const [min, max] = ranges[carrier]
	const bounds = Arr.flatMap(guards, (g): ReadonlyArray<readonly [Op, bigint | undefined]> =>
		g.kind === "between"
			? [
					["ge", BigInt(g.low)],
					["le", BigInt(g.high)]
				]
			: g.op === "ne"
				? []
				: [[g.op, g.bound === "param" ? undefined : boundValue(carrier, g.bound)]]
	)
	const ends = Arr.flatMap(bounds, ([op, v]) => {
		const end =
			delta > 0n
				? op === "lt"
					? (v ?? max) - 1n
					: op === "le" || op === "eq"
						? (v ?? max)
						: undefined
				: op === "gt"
					? (v ?? min) + 1n
					: op === "ge" || op === "eq"
						? (v ?? min)
						: undefined
		return end === undefined ? [] : [end]
	})
	return Arr.reduce(ends, undefined, (limit: bigint | undefined, end): bigint | undefined =>
		limit === undefined || (delta > 0n ? end < limit : end > limit) ? end : limit
	)
}

/** A pinned h is data, so every term over it is. */
const hForm = (carrier: Carrier, arm: ArmSpec): Form | "overflow" => {
	const s = arm.h
	switch (s.kind) {
		case "literal":
			return { kind: "literal", value: s.value.value }
		case "copyTag":
			return { kind: "copyTag" }
		case "cost":
		case "costPlus":
			return { kind: "data" }
		case "copy":
			return arm.pinned ? { kind: "data" } : { kind: "copyOwn" }
		case "mul":
		case "addCost":
			return arm.pinned ? { kind: "data" } : { kind: "own" }
		case "add":
		case "addLeft":
		case "sub":
			return arm.pinned
				? { kind: "data" }
				: counterForm(
						carrier,
						arm.guards,
						s.kind === "sub" ? -BigInt(s.k.value) : BigInt(s.k.value)
					)
	}
}

/** A step h ± k under `guards`: a counter, unbounded state without a bound or with a zero step, or an overflow. */
const counterForm = (
	carrier: Carrier,
	guards: ReadonlyArray<Guard>,
	delta: bigint
): Form | "overflow" => {
	if (delta === 0n) {
		return { kind: "own" }
	}
	const limit = limitOf(carrier, guards, delta)
	if (limit === undefined) {
		return { kind: "own" }
	}
	const produced = limit + delta
	const [min, max] = ranges[carrier]
	return produced > max || produced < min ? "overflow" : { kind: "counter", delta, produced }
}

const tForm = (arm: ArmSpec): Form => {
	switch (arm.t.kind) {
		case "literal":
			return { kind: "literal", value: arm.t.value.value }
		case "copy":
			return { kind: "copyOwn" }
		case "cost":
		case "costPlus":
			return { kind: "data" }
		case "mul":
			return { kind: "own" }
	}
}

/**
 * The values a component without a counter takes: its distinct literals, its data's values, and what it copies from
 * other columns.
 */
const plainCount = (forms: ReadonlyArray<Form>, tagFactor: bigint, dataValues: bigint): bigint => {
	const literals = new Set(Arr.flatMap(forms, (f) => (f.kind === "literal" ? [f.value] : [])))
	const data = Arr.some(forms, (f) => f.kind === "data")
	const copied = Arr.filter(forms, (f) => f.kind === "copyTag").length
	const count = BigInt(literals.size) + (data ? dataValues : 0n) + BigInt(copied) * tagFactor
	return count < 1n ? 1n : count
}

/** The values the rules count for a column's data: once, per combination of carrier values. */
const dataCount = 1n

/**
 * How many values a column's data takes: the rules' count, or that count for each distinct value its data forms take
 * over a graph.
 */
type DataValues = Readonly<Record<"h" | "t", bigint>>

const dataOnce: DataValues = { h: dataCount, t: dataCount }

export const estimateOf = (spec: Spec): Estimate => estimateWith(spec, dataOnce)

export const estimateWith = (spec: Spec, dataValues: DataValues): Estimate => {
	const hForms: Array<Form> = Arr.map(spec.seeds, (s) => ({ kind: "literal", value: s.h.value }))
	const tForms: Array<Form> = Arr.map(spec.seeds, (s) => ({ kind: "literal", value: s.t.value }))
	for (const arm of spec.arms) {
		const form = hForm(spec.carrier, arm)
		if (form === "overflow") {
			return { kind: "refused", refusal: { kind: "carrierOverflow" } }
		}
		hForms.push(form)
		tForms.push(tForm(arm))
	}
	if (Arr.some(hForms, (f) => f.kind === "own") || Arr.some(tForms, (f) => f.kind === "own")) {
		return { kind: "refused", refusal: { kind: "unboundedState" } }
	}
	const tagFactor = plainCount(tForms, 1n, dataValues.t)
	const steps = Arr.flatMap(hForms, (f) => (f.kind === "counter" ? [f] : []))
	let hFactor: bigint
	let narrows = true
	if (steps.length === 0) {
		hFactor = plainCount(hForms, tagFactor, dataValues.h)
	} else {
		const [min, max] = ranges[spec.carrier]
		const inputs = Arr.filter(hForms, (f) => f.kind !== "counter" && f.kind !== "copyOwn")
		const known = Arr.flatMap(inputs, (f) => (f.kind === "literal" ? [BigInt(f.value)] : []))
		/** Every input a literal, and at least one: the counter starts among them, else anywhere in the range. */
		const start =
			known.length === inputs.length && Arr.isReadonlyArrayNonEmpty(known) ? known : undefined
		const lo = Arr.reduce(steps, start === undefined ? min : Arr.min(start, Order.BigInt), (x, s) =>
			s.delta < 0n && s.produced < x ? s.produced : x
		)
		const hi = Arr.reduce(steps, start === undefined ? max : Arr.max(start, Order.BigInt), (x, s) =>
			s.delta > 0n && s.produced > x ? s.produced : x
		)
		hFactor = hi >= lo ? hi - lo + 1n : 1n
		const deltas = Arr.map(steps, (x) => x.delta)
		const least = Arr.reduce(deltas, 0n, (x, d) => (d < x ? d : x))
		const most = Arr.reduce(deltas, 0n, (x, d) => (d > x ? d : x))
		narrows = lo + least >= min && hi + most <= max
	}
	const markLiterals = new Set([
		...Arr.map(spec.seeds, (s) => s.m),
		...Arr.flatMap(spec.arms, (a) => (a.m.kind === "literal" ? [a.m.value] : []))
	])
	return {
		kind: "admitted",
		family:
			steps.length === 0
				? "finiteCarrier"
				: Arr.some(steps, (s) => s.delta > 0n)
					? "boundedState"
					: "wellFounded",
		estimate: hFactor * tagFactor * BigInt(markLiterals.size),
		counters: steps.length > 0,
		narrows
	}
}

/**
 * The verdict: the estimate's refusal, the counter's narrowing left unproved, which admission decides after
 * termination, or the admission, at any estimate.
 */
export const verdict = (e: Estimate): Verdict => {
	if (e.kind === "refused") {
		return e
	}
	if (!e.narrows) {
		return { kind: "refused", refusal: { kind: "unprovedNarrowing" } }
	}
	return {
		kind: "admitted",
		family: e.family,
		estimate: e.estimate,
		counters: e.counters
	}
}

/** Whether admission refused for the rule the model decided. */
export const sameRefusal = (cause: RecursionRefusal, expected: ModelRefusal): boolean =>
	cause.kind === expected.kind

/**
 * A small graph over Graph's vertices: their ranks and the edges' costs drawn small, so a counter seeded from them stays
 * near its seeds.
 */
interface GraphSketch {
	readonly ranks: ReadonlyArray<number>
	readonly edges: ReadonlyArray<{
		readonly from: number
		readonly to: number
		readonly cost: number
	}>
	readonly start: number
	readonly max: number
}

const graphSketchGen: Gen<GraphSketch> = (source) => ({
	ranks: source.draw(array(int(-2, 6), { min: 1, max: 4 })),
	edges: source.draw(
		array(
			(source) => ({
				from: source.draw(int(0, 0xffff)),
				to: source.draw(int(0, 0xffff)),
				cost: source.draw(int(-2, 4))
			}),
			{ min: 0, max: 6 }
		)
	),
	start: source.draw(int(0, 0xffff)),
	max: source.draw(int(-1, 6))
})

const vertexId = (i: number): Uuid =>
	`00000000-0000-4000-8000-${pipe(String(i), Str.padStart(12, "0"))}`

const defined = <A>(value: A | undefined, what: string): A => {
	if (value === undefined) {
		throw new Error(`no ${what}`)
	}
	return value
}

/** A value of a column's type, for the columns a definition stores but never reads. */
const filler = (type: ScalarType, i: number): TypedLiteral => {
	const base = baseOf(type)
	switch (base.carrier) {
		case "uuid":
			return { kind: "uuid", value: vertexId(i) }
		case "date":
			return { kind: "date", value: `${Str.padStart(4, "0")(String(1 + i))}-01-01` }
		case "text":
			return { kind: "text", value: `v${i}` }
		case "bool":
			return { kind: "bool", value: true }
		case "inet":
			return { kind: "inet", value: `10.0.0.${i % 256}` }
		case "cidr":
			return { kind: "cidr", value: `10.${i % 256}.0.0/16` }
		case "code":
			return { kind: "handle", handle: defined(base.roster.handles[0], "a roster handle") }
		case "bits":
			return { kind: "handles", handles: [] }
		case "int2":
		case "int4":
		case "int8":
			return { kind: "int", value: BigInt(i) }
		case "money":
			return { kind: "money", value: defined(MoneyText.parse(String(i)), `the money text ${i}`) }
		case "numeric":
			return {
				kind: "numeric",
				value: defined(DecimalText.parse(`${i}`), `the decimal text ${i}`)
			}
		case "variant":
		case "sha256":
		case "bytes":
		case "float4":
		case "float8":
		case "range4":
		case "range8":
		case "rangeDate":
		case "vector":
		case "tsvector":
		case "exactInteger":
		case "exactMoney":
			throw new Error(`no filler for a ${base.carrier} column`)
	}
}

/** The relations the checked definition reads, as the reference reads them: each with the heading its scan holds. */
const schemaOf = (q: LogicalQuery): GenSchema => {
	const relations = new Map<string, Heading>()
	for (const n of topoOrder(q.dag)) {
		if (n.kind === "Base") {
			relations.set(n.relation, n.heading)
		}
	}
	return {
		name: "Graph",
		relations: Arr.map([...relations], ([name, columns]) => ({
			name,
			columns,
			primaryKey: Arr.map(name === "Edge" ? ["from", "to"] : ["id"], statedFieldName),
			keys: [],
			mutable: false
		})),
		closed: [],
		containments: []
	}
}

/**
 * The graph's edges between its vertices, by index, one per pair: a later sketch edge between a pair replaces an
 * earlier one.
 */
const graphEdges = (
	g: GraphSketch
): ReadonlyArray<{ readonly from: number; readonly to: number; readonly cost: number }> => {
	const [first, ...rest] = [...indices(g.ranks.length)]
	const pairs = new Map<string, { from: number; to: number; cost: number }>()
	if (first !== undefined) {
		for (const e of g.edges) {
			const from = pickFrom([first, ...rest], e.from)
			const to = pickFrom([first, ...rest], e.to)
			pairs.set(`${from} ${to}`, { from, to, cost: e.cost })
		}
	}
	return [...pairs.values()]
}

/**
 * The value an arm delivers for h over an edge where h is data, from the edge's cost and the rank of the vertex it
 * leaves, which a pinned h is bound to; undefined where the arm's h is no data (hForm).
 */
const hDatum = (arm: ArmSpec, rank: bigint, edgeCost: bigint): bigint | undefined => {
	const s = arm.h
	switch (s.kind) {
		case "cost":
			return edgeCost
		case "costPlus":
			return edgeCost + 1n
		case "literal":
		case "copyTag":
			return undefined
		case "copy":
			return arm.pinned ? rank : undefined
		case "mul":
			return arm.pinned ? rank * 2n : undefined
		case "addCost":
			return arm.pinned ? rank + edgeCost : undefined
		case "add":
		case "addLeft":
			return arm.pinned ? rank + BigInt(s.k.value) : undefined
		case "sub":
			return arm.pinned ? rank - BigInt(s.k.value) : undefined
	}
}

/** The value an arm delivers for t over an edge where t is data; undefined where it is no data (tForm). */
const tDatum = (arm: ArmSpec, edgeCost: bigint): bigint | undefined =>
	arm.t.kind === "cost" ? edgeCost : arm.t.kind === "costPlus" ? edgeCost + 1n : undefined

/** The distinct values each column's data takes over a graph's edges, every arm's data forms together. */
export const dataValuesOver = (spec: Spec, g: GraphSketch): DataValues => {
	const data = Arr.flatMap([...graphEdges(g)], (e) => {
		const rank = BigInt(defined(g.ranks[e.from], "the rank of an edge's vertex"))
		return Arr.map(spec.arms, (arm) => ({
			hd: hDatum(arm, rank, BigInt(e.cost)),
			td: tDatum(arm, BigInt(e.cost))
		}))
	})
	const hs = new Set(Arr.flatMap(data, ({ hd }) => (hd === undefined ? [] : [hd])))
	const ts = new Set(Arr.flatMap(data, ({ td }) => (td === undefined ? [] : [td])))
	return { h: dataCount * BigInt(hs.size), t: dataCount * BigInt(ts.size) }
}

/** The graph's facts: each vertex its rank, each edge between two vertices its cost, one edge per pair. */
const factsOf = (schema: GenSchema, g: GraphSketch): GenFacts => {
	const columnsOf = (name: string) =>
		Option.match(
			Arr.findFirst(schema.relations, (r) => r.name === name),
			{ onNone: () => [], onSome: (r) => r.columns }
		)
	const vertices = Arr.map(g.ranks, (rank, i) =>
		Arr.map(columnsOf("Vertex"), (c): TypedLiteral =>
			c.name === "rank" ? { kind: "int", value: BigInt(rank) } : filler(c.type, i)
		)
	)
	const edges = Arr.map(graphEdges(g), (e) =>
		Arr.map(columnsOf("Edge"), (c): TypedLiteral => {
			if (c.name === "from") {
				return { kind: "uuid", value: vertexId(e.from) }
			}
			if (c.name === "to") {
				return { kind: "uuid", value: vertexId(e.to) }
			}
			if (c.name === "cost") {
				return { kind: "int", value: BigInt(e.cost) }
			}
			return filler(c.type, e.from)
		})
	)
	return canonicalFacts({ Vertex: vertices, Edge: edges, Blocked: [] })
}

/** The parameters the definition reads: the root vertex and the guards' bound, each at its declared type. */
const paramsOf = (q: LogicalQuery, g: GraphSketch): Readonly<Record<string, GenParam>> =>
	Rec.fromEntries(
		Arr.map(q.params, (p): readonly [string, GenParam] => {
			const type = defined(paramColumns(p)[0], `the type of ${p.name}`).type
			const value: TypedLiteral =
				baseOf(type).carrier === "uuid"
					? { kind: "uuid", value: vertexId(pickIndex(g.start, g.ranks.length)) }
					: { kind: "int", value: BigInt(g.max) }
			return [p.id, { kind: "scalar", type, value }]
		})
	)

/** The most distinct states any vertex carries at the fixpoint, which must reach it. */
export const statesPerVertex = (
	q: LogicalQuery,
	recursive: NodeOf<"Recursive">,
	g: GraphSketch
): number => {
	const schema = schemaOf(q)
	const reference = Reference.of(q.dag, {
		schema,
		facts: factsOf(schema, g),
		params: paramsOf(q, g),
		functions: noFunctions,
		observer: unobserved
	})
	const states = reference.eval(recursive, noBindings)
	const node = Option.getOrThrowWith(
		Arr.findFirstIndex(states.heading, (c) => c.name === "node"),
		() => new Error("a column the case's own heading holds")
	)
	const identities = new Identities()
	const perVertex = new Map<Interned, Set<Interned>>()
	for (const row of states.rows) {
		const nodeColumn = defined(states.heading[node], "the node column")
		const vertex = identities.of(valueIdentity(defined(row[node], "a node value"), nodeColumn.type))
		const state = identities.of(
			Arr.flatMap(row, (v, i) =>
				i === node
					? []
					: valueIdentity(
							defined(v, "a state value"),
							defined(states.heading[i], "a state column").type
						)
			)
		)
		const known = perVertex.get(vertex)
		if (known === undefined) {
			perVertex.set(vertex, new Set([state]))
		} else {
			known.add(state)
		}
	}
	return maxOf(
		Arr.map([...perVertex.values()], (set) => set.size),
		0
	)
}

/** The features the population must reach, by name, each with the specs that reach it. */
export const featureTests = [
	["finiteCarrier", ({ verdict: v }) => v.kind === "admitted" && v.family === "finiteCarrier"],
	["boundedState", ({ verdict: v }) => v.kind === "admitted" && v.family === "boundedState"],
	["wellFounded", ({ verdict: v }) => v.kind === "admitted" && v.family === "wellFounded"],
	[
		"carrier overflow",
		({ verdict: v }) => v.kind === "refused" && v.refusal.kind === "carrierOverflow"
	],
	[
		"carrier overflow at a literal bound",
		({ spec: s, verdict: v }) =>
			v.kind === "refused" &&
			v.refusal.kind === "carrierOverflow" &&
			Arr.some(s.arms, (a) =>
				Arr.some(a.guards, (g) => g.kind === "compare" && typeof g.bound === "object")
			)
	],
	[
		"unbounded computed state",
		({ verdict: v }) => v.kind === "refused" && v.refusal.kind === "unboundedState"
	],
	[
		"a pinned counter",
		({ spec: s, verdict: v }) =>
			v.kind === "admitted" && Arr.some(s.arms, (a) => a.pinned && a.h.kind !== "literal")
	],
	[
		"a counter beside a copy of t, which leaves its narrowing unproved",
		({ spec: s, verdict: v }) =>
			v.kind === "refused" &&
			v.refusal.kind === "unprovedNarrowing" &&
			Arr.some(s.arms, (a) => a.h.kind === "copyTag")
	],
	[
		"a narrowing unproved one step past a literal bound",
		({ spec: s, verdict: v }) =>
			v.kind === "refused" &&
			v.refusal.kind === "unprovedNarrowing" &&
			Arr.every(
				s.arms,
				(a) =>
					!a.pinned &&
					a.h.kind !== "copyTag" &&
					Arr.every(a.guards, (g) => g.kind === "between" || g.bound !== "param")
			)
	],
	[
		"a bigint seed cast from an integer beside an equal one spelled otherwise",
		({ spec: s }) => {
			const tags = [
				...Arr.map(s.seeds, (x) => x.t),
				...Arr.flatMap(s.arms, (a) => (a.t.kind === "literal" ? [a.t.value] : []))
			]
			return (
				s.carrier === "int8" &&
				Arr.some(
					tags,
					(x) =>
						x.spelling === "cast" &&
						Arr.some(tags, (y) => x.value === y.value && y.spelling !== "cast")
				)
			)
		}
	],
	[
		"two marks",
		({ spec: s }) =>
			new Set([
				...Arr.map(s.seeds, (x) => x.m),
				...Arr.flatMap(s.arms, (a) => (a.m.kind === "literal" ? [a.m.value] : []))
			]).size > 1
	],
	[
		"two bounds on the side a counter moves",
		({ spec: s, verdict: v }) =>
			v.kind === "admitted" &&
			v.counters &&
			Arr.some(
				s.arms,
				(a) => Arr.filter(a.guards, (g) => g.kind === "compare" && g.op !== "ne").length > 1
			)
	],
	[
		"a seed past the counter's bound",
		({ spec: s, verdict: v }) =>
			v.kind === "admitted" &&
			v.counters &&
			Arr.some(s.arms, (a) =>
				Arr.some(
					a.guards,
					(g) =>
						g.kind === "compare" &&
						typeof g.bound === "number" &&
						Arr.some(s.seeds, (x) => typeof g.bound === "number" && x.h.value > g.bound)
				)
			)
	],
	[
		"data twice in one column",
		({ spec: s }) =>
			Arr.filter(s.arms, (a) => a.t.kind === "cost" || a.t.kind === "costPlus").length > 1
	]
] as const satisfies ReadonlyArray<
	readonly [string, (subject: { readonly spec: Spec; readonly verdict: Verdict }) => boolean]
>

export type CertificateFeature =
	| (typeof featureTests)[number][0]
	| "a fixpoint reached"
	| "a fixpoint at its estimate"
	| "a vertex holding more states than the estimate with its data once"
	| "a fixpoint past the reference's step limit"

/** A case: a definition, and the graphs its fixpoint runs over. */
type CertificateCase = readonly [Spec, ReadonlyArray<GraphSketch>]

/** A definition drawn from `specs`, and one or two graphs to run its fixpoint over. */
const certificateCaseOf =
	(specs: Gen<Spec>): Gen<CertificateCase> =>
	(source) =>
		[source.draw(specs), source.draw(array(graphSketchGen, { min: 1, max: 2 }))] as const

/** A literal spelled as typed. */
const typed = (value: number): Lit => ({ value, spelling: "typed" })

/** An arm that copies h, t and m and reads nothing else, but what `arm` states. */
const armOf = (arm: Partial<ArmSpec>): ArmSpec => ({
	h: { kind: "copy" },
	t: { kind: "copy" },
	m: { kind: "copy" },
	guards: [],
	nested: false,
	pinned: false,
	...arm
})

/** A definition over `carrier` of one seed (h, t 0, mark a) and its arms. */
const specOf = (carrier: Carrier, h: Lit, arms: ReadonlyArray<ArmSpec>): Spec => ({
	carrier,
	seeds: [{ h, t: typed(0), m: "a" }],
	arms
})

/** A guard comparing h with a bound. */
const compare = (op: Op, bound: Bound): Guard => ({ kind: "compare", op, bound, flipped: false })

/** The pick that selects vertex `i` of `n` (pickIndex's inverse). */
const vertexPick = (i: number, n: number): number => Math.ceil((i * 0x1_0000) / n)

/** One vertex of rank 0 and no edge, the root: a fixpoint of the seeds alone. */
const lone: GraphSketch = { ranks: [0], edges: [], start: 0, max: 0 }

/** One vertex of rank 0 with an edge to itself of cost 0, the root: a counter walks it to its bound. */
const selfLoop: GraphSketch = { ranks: [0], edges: [{ from: 0, to: 0, cost: 0 }], start: 0, max: 0 }

/** Two vertices from the root: vertex 1 entered by an edge of cost 1 and by its own loop of cost -1. */
const twoCostsInto: GraphSketch = {
	ranks: [0, 0],
	edges: [
		{ from: vertexPick(0, 2), to: vertexPick(1, 2), cost: 1 },
		{ from: vertexPick(1, 2), to: vertexPick(1, 2), cost: -1 }
	],
	start: vertexPick(0, 2),
	max: 0
}

/** A copy of every column: one state, no counter, the carrier's family. */
const copying = specOf("int4", typed(3), [armOf({})])

/** A counter stepping by one to 3 beside an arm that switches the mark: every state of the estimate reached. */
const saturating = specOf("int4", typed(0), [
	armOf({ h: { kind: "add", k: typed(1) }, guards: [compare("lt", 3)] }),
	armOf({ m: { kind: "literal", value: "b" } })
])

/** Two arms reading an edge's cost and the cost plus one into t, h and m copied: t's data counted once. */
const twoCosts = specOf("int4", typed(2), [
	armOf({ t: { kind: "cost" } }),
	armOf({ t: { kind: "costPlus" } })
])

/**
 * Each situation's definition and graph, built to hold it: a record over the situations, so a situation with no case
 * does not compile, each a definition the reference model (estimateOf, verdict) gives the feature its test names.
 */
const certificateCases: { readonly [F in CertificateFeature]: CertificateCase } = {
	finiteCarrier: [copying, [lone]],
	boundedState: [
		specOf("int4", typed(0), [
			armOf({ h: { kind: "add", k: typed(1) }, guards: [compare("lt", 3)] })
		]),
		[lone]
	],
	wellFounded: [
		specOf("int4", typed(3), [
			armOf({ h: { kind: "sub", k: typed(1) }, guards: [compare("gt", 0)] })
		]),
		[lone]
	],
	"carrier overflow": [
		specOf("int8", typed(-2), [
			armOf({ h: { kind: "sub", k: typed(2) }, guards: [compare("ge", "param")] })
		]),
		[lone]
	],
	"carrier overflow at a literal bound": [
		specOf("int2", typed(3), [
			armOf({
				h: { kind: "sub", k: typed(2) },
				guards: [compare("gt", { extreme: "min", inside: 0 })]
			})
		]),
		[lone]
	],
	"unbounded computed state": [specOf("int2", typed(6), [armOf({ t: { kind: "mul" } })]), [lone]],
	"a pinned counter": [specOf("int2", typed(-1), [armOf({ pinned: true })]), [lone]],
	"a counter beside a copy of t, which leaves its narrowing unproved": [
		specOf("int8", typed(1), [
			armOf({ h: { kind: "sub", k: typed(3) }, guards: [{ kind: "between", low: 0, high: 6 }] }),
			armOf({ h: { kind: "copyTag" } })
		]),
		[lone]
	],
	"a narrowing unproved one step past a literal bound": [
		specOf("int8", typed(1), [
			armOf({
				h: { kind: "sub", k: typed(2) },
				guards: [compare("gt", { extreme: "min", inside: 1 })]
			})
		]),
		[lone]
	],
	"a bigint seed cast from an integer beside an equal one spelled otherwise": [
		{
			carrier: "int8",
			seeds: [{ h: typed(4), t: typed(3), m: "a" }],
			arms: [armOf({ t: { kind: "literal", value: { value: 3, spelling: "cast" } } })]
		},
		[lone]
	],
	"two marks": [specOf("int2", typed(9), [armOf({ m: { kind: "literal", value: "b" } })]), [lone]],
	"two bounds on the side a counter moves": [
		specOf("int4", typed(-1), [
			armOf({ h: { kind: "add", k: typed(1) }, guards: [compare("lt", 3), compare("le", 5)] })
		]),
		[lone]
	],
	"a seed past the counter's bound": [
		specOf("int2", typed(8), [
			armOf({ h: { kind: "sub", k: typed(1) }, guards: [compare("ge", 7)] })
		]),
		[lone]
	],
	"data twice in one column": [twoCosts, [lone]],
	"a fixpoint reached": [copying, [lone]],
	"a fixpoint at its estimate": [saturating, [selfLoop]],
	"a vertex holding more states than the estimate with its data once": [twoCosts, [twoCostsInto]],
	"a fixpoint past the reference's step limit": [
		specOf("int4", typed(0), [
			armOf({
				h: { kind: "add", k: typed(1) },
				guards: [compare("lt", { extreme: "max", inside: 1 })]
			})
		]),
		[lone]
	]
}

/** The property's situations: each feature test's, and the fixpoint's four. */
export const certificateSituations = [
	...Arr.map(featureTests, ([name]) => name),
	"a fixpoint reached",
	"a fixpoint at its estimate",
	"a vertex holding more states than the estimate with its data once",
	"a fixpoint past the reference's step limit"
] as const satisfies ReadonlyArray<CertificateFeature>

/**
 * The cases the property keeps by value (the toolchain's gen.ts recorded), which its space draws no more: a counter
 * stepping by -3 toward a bound two inside smallint's minimum, beside a second counter that switches the mark, over a
 * graph of three vertices, once admitted with 131116 states per vertex, the reference's fixpoint over them running for
 * an hour; and two counters reading an edge's cost and the cost plus one into t, over a graph whose vertex is entered by
 * edges of costs 1 and -1, which holds 7 states where the estimate counting t's data once puts 6.
 */
const keptCases: Arr.NonEmptyReadonlyArray<CertificateCase> = [
	[
		{
			carrier: "int2",
			seeds: [
				{ h: { value: 3, spelling: "untyped" }, t: { value: 1, spelling: "untyped" }, m: "a" },
				{ h: { value: 10, spelling: "untyped" }, t: { value: 0, spelling: "cast" }, m: "a" }
			],
			arms: [
				{
					h: { kind: "sub", k: { value: 3, spelling: "typed" } },
					t: { kind: "copy" },
					m: { kind: "literal", value: "a" },
					guards: [
						{ kind: "compare", op: "gt", bound: { extreme: "min", inside: 2 }, flipped: true }
					],
					nested: true,
					pinned: false
				},
				{
					h: { kind: "sub", k: { value: 3, spelling: "typed" } },
					t: { kind: "copy" },
					m: { kind: "literal", value: "b" },
					guards: [{ kind: "between", low: 4, high: 8 }],
					nested: false,
					pinned: false
				}
			]
		},
		[
			{
				ranks: [1, 1, -2],
				edges: [
					{ from: 9, to: 14, cost: 2 },
					{ from: 58455, to: 61315, cost: 2 },
					{ from: 8839, to: 7037, cost: -1 },
					{ from: 56985, to: 2829, cost: -1 },
					{ from: 7334, to: 25523, cost: 4 },
					{ from: 34320, to: 34161, cost: 3 }
				],
				start: 65227,
				max: 5
			}
		]
	],
	[
		{
			carrier: "int4",
			seeds: [{ h: { value: 1, spelling: "typed" }, t: { value: 0, spelling: "typed" }, m: "a" }],
			arms: [
				{
					h: { kind: "sub", k: { value: 1, spelling: "typed" } },
					t: { kind: "cost" },
					m: { kind: "copy" },
					guards: [{ kind: "compare", op: "ge", bound: 0, flipped: false }],
					nested: false,
					pinned: false
				},
				{
					h: { kind: "sub", k: { value: 1, spelling: "typed" } },
					t: { kind: "costPlus" },
					m: { kind: "copy" },
					guards: [{ kind: "compare", op: "ge", bound: 0, flipped: false }],
					nested: false,
					pinned: false
				}
			]
		},
		[
			{
				ranks: [0, 0],
				edges: [
					{ from: 32768, to: 32768, cost: 1 },
					{ from: 32768, to: 0, cost: 0 },
					{ from: 0, to: 32768, cost: -1 }
				],
				start: 32768,
				max: 0
			}
		]
	]
]

/**
 * The property's space: generated definitions over generated graphs, and a steered case whose turn aims at a pending
 * situation drawn as the case built to hold it (certificateCases), so the steered phase reaches every situation in at
 * most as many cases as there are.
 */
export const certificateSpace: Steered<CertificateCase, CertificateFeature> = steeredAtList(
	recorded(certificateCaseOf(specGen), keptCases),
	Arr.map(
		certificateSituations,
		(situation) => [situation, constant(certificateCases[situation])] as const
	)
)
