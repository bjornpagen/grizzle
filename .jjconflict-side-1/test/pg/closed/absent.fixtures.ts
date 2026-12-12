/** What the properties of absent.test.ts read: its spaces, models and helpers. */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	element,
	type Gen,
	int,
	map,
	oneOf,
	subarray,
	weighted
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order, Record as Rec } from "effect"
import { Db } from "#adapter/public/db.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic, Type } from "#compiler/public/compute.ts"
import {
	accumulated,
	Bit,
	bit,
	closedId,
	domain,
	Numeric,
	drawn as drawnField,
	generated,
	mintOf,
	natural,
	int4,
	numeric
} from "#compiler/public/fields.ts"
import {
	check,
	closed,
	contained,
	fin,
	fold,
	key,
	Monoid,
	mutable,
	on,
	ordered,
	relation,
	type RelationName,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import type { Predicate, PredicateLike } from "#compiler/types/core/phantom.ts"
import type { RowScalars } from "#compiler/types/schema/statements.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { setText } from "#test/support/closed/bit-text.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { lawVerdict } from "#test/support/laws/verdict.ts"
import { installed } from "#test/support/pg/reads/support.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { upTo } from "#test/support/up-to.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A Pick row's payload: a flag's code, an integer, a numeric in tenths, a text, a Units value and a Short text. */
interface Payload {
	readonly flag: number
	readonly n: number
	readonly d: number
	readonly t: string
	readonly u: number
	readonly p: string
}

/**
 * What the double lookup reads: the sizes of the rosters Kind and Flag; FlagRel's completions of each flag, in code
 * order; and Slot's flag at each kind and flag, Slot holding every pair.
 */
interface Lookups {
	readonly kinds: number
	readonly flags: number
	readonly next: ReadonlyArray<ReadonlyArray<number>>
	readonly slot: ReadonlyArray<ReadonlyArray<number>>
}

/**
 * The closed relations' rows: the lookups'; Pick's payload at each kind, undefined where it holds none; FlagW's weight
 * at each flag, undefined where it holds none; and Allowed's flags of each kind.
 */
interface World extends Lookups {
	readonly pick: ReadonlyArray<Payload | undefined>
	readonly weight: ReadonlyArray<number | undefined>
	readonly allowed: ReadonlyArray<ReadonlyArray<number>>
}

/** What a read keys on: a row's kind and flag codes. */
interface Keys {
	readonly kind: number
	readonly flag: number
}

/** A row of every relation: its kind and flag codes, its set of flags, and a value of each payload type. */
interface Item extends Keys {
	readonly flags: ReadonlyArray<number>
	readonly n: number
	readonly d: number
	readonly t: string
	readonly u: number
	readonly p: string
}

/** Pick's payload fields other than its flag, which a flag read reads. */
const pickFields = ["n", "d", "t", "u", "p"] as const

type PickField = (typeof pickFields)[number]

/**
 * Where a read takes its flag: the row's own; `picked`, `Logic.when(Pick.has(kind), () => Pick.at("flag", kind),
 * last)`, Pick's flag where it holds the kind and the last flag where it does not; `slotted`, Slot.at("slot", kind,
 * flag), a read keyed by two fields that Slot, holding every pair, holds at any row, so FlagRel.row of it is the double
 * lookup; or `held`, Pick.at("flag", kind) bare, which stands only inside a guard of Pick.has(kind).
 */
const flagSources = ["own", "picked", "slotted"] as const

type FlagSource = (typeof flagSources)[number]

type Source = FlagSource | "held"

/** Where a Pick payload read takes its value: guarded by its own Logic.when, or bare inside a guard. */
type PickSource<S extends Source> = Extract<S, "picked" | "held">

/** The literal a guarded integer read takes where its key is absent: no payload a world draws is it. */
const absentInteger = 9

/** The literals a guarded Pick read takes where Pick lacks the kind, none a payload a world draws. */
const absentPayload = { n: absentInteger, d: 95, t: "z", u: 5, p: "z" } as const satisfies Readonly<
	Record<PickField, number | string>
>

/**
 * A read: a Pick payload field; a flag; FlagRel.row, a weight (`Logic.when(FlagW.has(flag), () => FlagW.at("w",
 * flag), 9)`), `Bit.singleton` or the union of the own flag's FlagRel.row with a singleton, each at a flag.
 */
type Read<S extends Source> =
	| { readonly kind: "at"; readonly field: PickField; readonly of: PickSource<S> }
	| { readonly kind: "flag" | "row" | "weight" | "single" | "joined"; readonly of: S }

/** The key a presence reads: Pick's at the row's kind; FlagW's at a flag; Allowed's at the kind and a flag; FlagRel's at two flags. */
type HasKey<S extends Source> =
	| { readonly relation: "Pick" }
	| { readonly relation: "FlagW" | "Allowed"; readonly of: S }
	| { readonly relation: "FlagRel"; readonly from: S; readonly to: S }

/** The set a membership tests a flag against: the row's flags, or FlagRel.row at a flag. */
type Within<S extends Source> =
	| { readonly kind: "flags" }
	| { readonly kind: "row"; readonly of: S }

/** A value a read or a row's field holds: a code, an integer or tenths, a text, or a set's codes in order. */
type Value = number | string | ReadonlyArray<number>

type Against = { readonly kind: "field" } | { readonly kind: "literal"; readonly value: Value }

/**
 * A predicate over sources S. `guarded` is `Logic.whenHolds(Pick.has(kind), () => arg, otherwise)`, whose branch may
 * read Pick at the kind bare (`held`).
 */
type Pred<S extends Source> =
	| { readonly kind: "eq"; readonly read: Read<S>; readonly against: Against }
	| { readonly kind: "subset" | "admits"; readonly of: S }
	| { readonly kind: "member"; readonly of: S; readonly within: Within<S> }
	| { readonly kind: "has"; readonly key: HasKey<S> }
	| { readonly kind: "kind"; readonly ne: boolean; readonly handle: number }
	| { readonly kind: "and" | "or"; readonly args: readonly [Pred<S>, Pred<S>] }
	| { readonly kind: "not"; readonly arg: Pred<S> }
	| { readonly kind: "guarded"; readonly arg: Pred<S | "held">; readonly otherwise: boolean }

/** A rule's predicate: no bare Pick read outside a guard. */
type Rule = Pred<FlagSource>

/** A predicate's leaf, one that reads no other predicate. */
type Leaf<S extends Source> = Exclude<Pred<S>, { readonly kind: "and" | "or" | "not" | "guarded" }>

interface AbsentCase {
	readonly world: World
	readonly checks: readonly [Rule, Rule]
	readonly contained: Rule
	readonly keyed: Rule
	readonly folded: Rule
	readonly items: NonEmptyReadonlyArray<Item>
}

/** The text at index i over {a, b} in bijective base 2: "", "a", "b", "aa", "ab", "ba", "bb", … */
const textAt = (i: number): string =>
	i === 0 ? "" : `${textAt(Math.floor((i - 1) / 2))}${i % 2 === 1 ? "a" : "b"}`

/** A numeric(3, 1) of `tenths` tenths, as PostgreSQL prints it. */
const tenthsText = (tenths: number): string =>
	`${tenths < 0 ? "-" : ""}${Math.floor(Math.abs(tenths) / 10)}.${Math.abs(tenths) % 10}`

const smallInt = int(0, 3)

const tenthsGen: Gen<number> = (s) => s.draw(int(-3, 3)) * 5

const wildGen: Gen<string> = (s) => textAt(s.draw(int(0, 6)))

const shortGen: Gen<string> = (s) => textAt(s.draw(int(1, 6)))

/** Codes 0 … n − 1. */
const codesBelow = (n: number): ReadonlyArray<number> => upTo(n, (code) => code)

const payloadGen =
	(flags: number): Gen<Payload> =>
	(s) => ({
		flag: s.draw(int(0, flags - 1)),
		n: s.draw(smallInt),
		d: s.draw(tenthsGen),
		t: s.draw(wildGen),
		u: s.draw(smallInt),
		p: s.draw(shortGen)
	})

/** Rosters of one to three kinds and one to eight flags, each flag's completions, and Slot's flag at every pair. */
const lookupsGen: Gen<Lookups> = (s) => {
	const kinds = s.draw(int(1, 3))
	const flags = s.draw(int(1, 8))
	const codes = codesBelow(flags)
	return {
		kinds,
		flags,
		next: Arr.map(codes, () => s.draw(subarray(codes))),
		slot: Arr.map(codesBelow(kinds), () => Arr.map(codes, () => s.draw(int(0, flags - 1))))
	}
}

const worldGen: Gen<World> = (s) => {
	const lookups = s.draw(lookupsGen)
	const codes = codesBelow(lookups.flags)
	return {
		...lookups,
		pick: Arr.map(codesBelow(lookups.kinds), () =>
			s.draw(boolean) ? s.draw(payloadGen(lookups.flags)) : undefined
		),
		weight: Arr.map(codes, () => (s.draw(boolean) ? s.draw(smallInt) : undefined)),
		allowed: Arr.map(codesBelow(lookups.kinds), () => s.draw(subarray(codes)))
	}
}

/** The sources a predicate draws its flags from, and the ones it reads Pick's payload by. */
interface Sources<S extends Source> {
	readonly flags: NonEmptyReadonlyArray<S>
	readonly picks: NonEmptyReadonlyArray<PickSource<S>>
}

const ruleSources: Sources<FlagSource> = { flags: flagSources, picks: ["picked"] }

/** A guard's branch reads Pick bare: its flags and payload are the held ones. */
const heldSources: Sources<"held"> = { flags: ["held"], picks: ["held"] }

const readGen = <S extends Source>(sources: Sources<S>): Gen<Read<S>> =>
	oneOf<Read<S>>([
		(s) => ({ kind: "at", field: s.draw(element(pickFields)), of: s.draw(element(sources.picks)) }),
		(s) => ({
			kind: s.draw(element(["flag", "row", "weight", "single", "joined"] as const)),
			of: s.draw(element(sources.flags))
		})
	])

const hasKeyGen = <S extends Source>(sources: Sources<S>): Gen<HasKey<S>> =>
	oneOf<HasKey<S>>([
		() => ({ relation: "Pick" }),
		(s) => ({
			relation: s.draw(element(["FlagW", "Allowed"] as const)),
			of: s.draw(element(sources.flags))
		}),
		(s) => ({
			relation: "FlagRel",
			from: s.draw(element(sources.flags)),
			to: s.draw(element(sources.flags))
		})
	])

const withinGen = <S extends Source>(sources: Sources<S>): Gen<Within<S>> =>
	oneOf<Within<S>>([
		() => ({ kind: "flags" }),
		(s) => ({ kind: "row", of: s.draw(element(sources.flags)) })
	])

/** A literal of a payload field's type. */
const atLiteralGen = (field: PickField): Gen<Value> => {
	switch (field) {
		case "n":
		case "u":
			return smallInt
		case "d":
			return tenthsGen
		case "t":
			return wildGen
		case "p":
			return shortGen
	}
}

/** A literal of a read's type, the integer a guarded read takes at an absent key among them. */
const literalGen = <S extends Source>(w: World, read: Read<S>): Gen<Value> => {
	switch (read.kind) {
		case "at":
			return oneOf<Value>([atLiteralGen(read.field), () => absentPayload[read.field]])
		case "flag":
			return int(0, w.flags - 1)
		case "row":
		case "single":
		case "joined":
			return subarray(codesBelow(w.flags))
		case "weight":
			return oneOf<Value>([smallInt, () => absentInteger])
	}
}

const againstGen = <S extends Source>(w: World, read: Read<S>): Gen<Against> =>
	oneOf<Against>([
		() => ({ kind: "field" }),
		(s) => ({ kind: "literal", value: s.draw(literalGen(w, read)) })
	])

/**
 * A leaf over `sources`: a presence or its negation, a read compared, a FlagRel.row within the flags or the flags
 * within it, a membership, the downstream membership of the own flag in FlagRel.row of the flag its kind picks, or the
 * kind compared with a handle.
 */
const leafGen = <S extends Source>(
	w: World,
	sources: Sources<S>,
	own: S,
	picked: S
): Gen<Pred<S>> =>
	oneOf<Pred<S>>([
		(s) => ({ kind: "has", key: s.draw(hasKeyGen(sources)) }),
		(s) => ({ kind: "not", arg: { kind: "has", key: s.draw(hasKeyGen(sources)) } }),
		(s) => {
			const read = s.draw(readGen(sources))
			return { kind: "eq", read, against: s.draw(againstGen(w, read)) }
		},
		(s) => ({
			kind: s.draw(element(["subset", "admits"] as const)),
			of: s.draw(element(sources.flags))
		}),
		(s) => ({
			kind: "member",
			of: s.draw(element(sources.flags)),
			within: s.draw(withinGen(sources))
		}),
		() => ({ kind: "member", of: own, within: { kind: "row", of: picked } }),
		(s) => ({ kind: "kind", ne: s.draw(boolean), handle: s.draw(int(0, w.kinds - 1)) })
	])

/**
 * A guard: `Logic.whenHolds(Pick.has(kind), () => φ, otherwise)`, φ a leaf that reads Pick bare at the kind, the
 * downstream shape among them, its otherwise what holds where Pick lacks the kind.
 */
const guardGen =
	(w: World): Gen<Rule> =>
	(s) => ({
		kind: "guarded",
		arg: s.draw(leafGen<FlagSource | "held">(w, heldSources, "own", "held")),
		otherwise: s.draw(boolean)
	})

/** A predicate nested at most `depth` levels: a leaf, a guard, AND or OR of two, or NOT of one. */
const predGen = (w: World, depth: number): Gen<Rule> => {
	const leaf = weighted<Rule>([
		[3, leafGen(w, ruleSources, "own", "picked")],
		[1, guardGen(w)]
	])
	return depth === 0
		? leaf
		: weighted<Rule>([
				[2, leaf],
				[
					2,
					(s) => ({
						kind: s.draw(element(["and", "or"] as const)),
						args: [s.draw(predGen(w, depth - 1)), s.draw(predGen(w, depth - 1))]
					})
				],
				[1, (s) => ({ kind: "not", arg: s.draw(predGen(w, depth - 1)) })]
			])
}

const itemGen =
	(w: World): Gen<Item> =>
	(s) => ({
		kind: s.draw(int(0, w.kinds - 1)),
		flag: s.draw(int(0, w.flags - 1)),
		flags: s.draw(subarray(codesBelow(w.flags))),
		n: s.draw(smallInt),
		d: s.draw(tenthsGen),
		t: s.draw(wildGen),
		u: s.draw(smallInt),
		p: s.draw(shortGen)
	})

export const caseGen: Gen<AbsentCase> = (s) => {
	const world = s.draw(worldGen)
	const pred = predGen(world, 2)
	const item = itemGen(world)
	return {
		world,
		checks: [s.draw(pred), s.draw(pred)],
		contained: s.draw(pred),
		keyed: s.draw(pred),
		folded: s.draw(pred),
		items: [s.draw(item), ...s.draw(array(item, { min: 0, max: 3 }))]
	}
}

/** Where a read stands: at a row, and inside a guard the Pick payload it holds at the row's kind. */
interface At {
	readonly item: Item
	readonly held: Payload | undefined
}

/** The payload a bare Pick read reads: its guard's, which holds the row's kind. */
const heldOf = (at: At): Payload => defined(at.held, "a bare Pick read stands inside its guard")

/** The flag a read keys on: every source's is a flag, the picked one the last flag where Pick lacks the kind. */
const flagFrom = (w: World, at: At, of: Source): number => {
	switch (of) {
		case "own":
			return at.item.flag
		case "picked":
			return w.pick[at.item.kind]?.flag ?? w.flags - 1
		case "slotted":
			return defined(w.slot[at.item.kind]?.[at.item.flag], "Slot holds every pair")
		case "held":
			return heldOf(at).flag
	}
}

/** FlagRel.row of a flag: its completions, empty where it completes nowhere. */
const rowOf = (w: World, flag: number): ReadonlyArray<number> => w.next[flag] ?? []

/** Whether a presence's relation holds its key at a row. */
const presentOf = <S extends Source>(w: World, at: At, key: HasKey<S>): boolean => {
	switch (key.relation) {
		case "Pick":
			return w.pick[at.item.kind] !== undefined
		case "FlagW":
			return w.weight[flagFrom(w, at, key.of)] !== undefined
		case "Allowed":
			return w.allowed[at.item.kind]?.includes(flagFrom(w, at, key.of)) === true
		case "FlagRel":
			return rowOf(w, flagFrom(w, at, key.from)).includes(flagFrom(w, at, key.to))
	}
}

/** A read's value over a row: each read has one, a guarded read its literal where its key is absent. */
const readOf = <S extends Source>(w: World, at: At, read: Read<S>): Value => {
	switch (read.kind) {
		case "at":
			return read.of === "held"
				? heldOf(at)[read.field]
				: (w.pick[at.item.kind]?.[read.field] ?? absentPayload[read.field])
		case "flag":
			return flagFrom(w, at, read.of)
		case "row":
			return rowOf(w, flagFrom(w, at, read.of))
		case "weight":
			return w.weight[flagFrom(w, at, read.of)] ?? absentInteger
		case "single":
			return [flagFrom(w, at, read.of)]
		case "joined":
			return Arr.sort(
				Arr.dedupe([...rowOf(w, at.item.flag), flagFrom(w, at, read.of)]),
				Order.Number
			)
	}
}

/** The row's own field a read is compared with: the field of its type, the integer for a weight. */
const fieldOf = <S extends Source>(item: Item, read: Read<S>): Value => {
	switch (read.kind) {
		case "at":
			return item[read.field]
		case "flag":
			return item.flag
		case "row":
		case "single":
		case "joined":
			return item.flags
		case "weight":
			return item.n
	}
}

const sameValue = (a: Value, b: Value): boolean =>
	typeof a === "object" && typeof b === "object"
		? a.length === b.length && Arr.every(a, (x, i) => x === b[i])
		: a === b

/** A membership's set over a row: the row's flags, or FlagRel.row at a flag. */
const withinOf = <S extends Source>(w: World, at: At, within: Within<S>): ReadonlyArray<number> =>
	within.kind === "flags" ? at.item.flags : rowOf(w, flagFrom(w, at, within.of))

/** A leaf's truth over a row. */
const leafTruth = <S extends Source>(w: World, at: At, p: Leaf<S>): boolean => {
	switch (p.kind) {
		case "eq": {
			const right = p.against.kind === "field" ? fieldOf(at.item, p.read) : p.against.value
			return sameValue(readOf(w, at, p.read), right)
		}
		case "subset":
			return Arr.every(rowOf(w, flagFrom(w, at, p.of)), (code) => at.item.flags.includes(code))
		case "admits": {
			const set = rowOf(w, flagFrom(w, at, p.of))
			return Arr.every(at.item.flags, (code) => set.includes(code))
		}
		case "member":
			return withinOf(w, at, p.within).includes(flagFrom(w, at, p.of))
		case "has":
			return presentOf(w, at, p.key)
		case "kind":
			return (at.item.kind === p.handle) !== p.ne
	}
}

/**
 * A predicate's truth over a row, two-valued: every read has a value, and a guard is its branch where Pick holds the
 * row's kind and its otherwise where it does not. `visit` meets each leaf the truth evaluates, where it stands.
 */
const truthAt = <S extends Source>(
	w: World,
	at: At,
	p: Pred<S>,
	visit: (leaf: Leaf<Source>, at: At) => void
): boolean => {
	switch (p.kind) {
		case "and":
		case "or": {
			const left = truthAt(w, at, p.args[0], visit)
			const right = truthAt(w, at, p.args[1], visit)
			return p.kind === "and" ? left && right : left || right
		}
		case "not":
			return !truthAt(w, at, p.arg, visit)
		case "guarded": {
			const held = w.pick[at.item.kind]
			return held === undefined ? p.otherwise : truthAt(w, { item: at.item, held }, p.arg, visit)
		}
		case "eq":
		case "subset":
		case "admits":
		case "member":
		case "has":
		case "kind":
			visit(p, at)
			return leafTruth(w, at, p)
	}
}

const truth = (w: World, item: Item, p: Rule): boolean =>
	truthAt(w, { item, held: undefined }, p, () => undefined)

/** Every leaf a predicate states, inside its guards among them. */
const leavesOf = <S extends Source>(p: Pred<S>): ReadonlyArray<Leaf<Source>> => {
	switch (p.kind) {
		case "and":
		case "or":
			return [...leavesOf(p.args[0]), ...leavesOf(p.args[1])]
		case "not":
			return leavesOf(p.arg)
		case "guarded":
			return leavesOf(p.arg)
		case "eq":
		case "subset":
		case "admits":
		case "member":
		case "has":
		case "kind":
			return [p]
	}
}

/** Whether a predicate states a guard. */
const guards = <S extends Source>(p: Pred<S>): boolean => {
	switch (p.kind) {
		case "and":
		case "or":
			return guards(p.args[0]) || guards(p.args[1])
		case "not":
			return guards(p.arg)
		case "guarded":
			return true
		case "eq":
		case "subset":
		case "admits":
		case "member":
		case "has":
		case "kind":
			return false
	}
}

/** The flags whose FlagRel.row a leaf reads. */
const rowSourcesOf = (leaf: Leaf<Source>): ReadonlyArray<Source> => {
	switch (leaf.kind) {
		case "eq":
			return leaf.read.kind === "row" ? [leaf.read.of] : []
		case "subset":
		case "admits":
			return [leaf.of]
		case "member":
			return leaf.within.kind === "row" ? [leaf.within.of] : []
		case "has":
		case "kind":
			return []
	}
}

/**
 * Whether a predicate is one set read, a subset or an admission of a FlagRel row, whose set at the row is the empty set
 * of a flag completed nowhere: the documented read the host's fill of a fold must take as the empty set.
 */
const oneEmptySetRead = (w: World, item: Item, p: Rule): boolean =>
	(p.kind === "subset" || p.kind === "admits") &&
	rowOf(w, flagFrom(w, { item, held: undefined }, p.of)).length === 0

const kindOf = (code: number): string => `k${code}`

const flagOf = (code: number): string => `f${code}`

/** Handles h(0) … h(n − 1). */
const handlesOf = (n: number, h: (code: number) => string): NonEmptyReadonlyArray<string> => [
	h(0),
	...upTo(n - 1, (code) => h(code + 1))
]

const unitsKey = Symbol("Units")
const Units = domain(unitsKey, "Units", int4, (x) => Logic.le(x, 5))
const toUnits = mintOf(unitsKey)

const Wild = str.regex("^.*$", "su")

const Short = str.regex("^[a-z]{1,8}$", "u")

/** The generated relations, each holding one generated field g, the read named. */
const generatedReads = {
	GenFlag: { kind: "flag", of: "picked" },
	GenSlot: { kind: "flag", of: "slotted" },
	GenN: { kind: "at", field: "n", of: "picked" },
	GenD: { kind: "at", field: "d", of: "picked" },
	GenT: { kind: "at", field: "t", of: "picked" },
	GenU: { kind: "at", field: "u", of: "picked" },
	GenP: { kind: "at", field: "p", of: "picked" },
	GenRowOwn: { kind: "row", of: "own" },
	GenRowPicked: { kind: "row", of: "picked" },
	GenRowSlotted: { kind: "row", of: "slotted" },
	GenWeightOwn: { kind: "weight", of: "own" },
	GenWeightPicked: { kind: "weight", of: "picked" },
	GenSingleOwn: { kind: "single", of: "own" },
	GenSinglePicked: { kind: "single", of: "picked" },
	GenJoinedPicked: { kind: "joined", of: "picked" }
} as const satisfies Readonly<Record<string, Read<FlagSource>>>

type Generated = keyof typeof generatedReads

/** The lookups' rosters Kind and Flag and closed relations FlagRel and Slot. */
const lookupsOf = (sizes: Lookups) => {
	const Kind = closed.ordered("Kind", handlesOf(sizes.kinds, kindOf))
	const Flag = closed.ordered("Flag", handlesOf(sizes.flags, flagOf))
	const FlagRel = closed.relation(
		"FlagRel",
		{ from: closedId(Flag), to: closedId(Flag) },
		["from", "to"],
		Arr.flatMap(sizes.next, (tos, from) =>
			Arr.map(tos, (to) => ({ from: flagOf(from), to: flagOf(to) }))
		)
	)
	const Slot = closed.relation(
		"Slot",
		{ kind: closedId(Kind), flag: closedId(Flag), slot: closedId(Flag) },
		["kind", "flag"],
		Arr.flatMap(sizes.slot, (slots, kind) =>
			Arr.map(slots, (slot, flag) => ({
				kind: kindOf(kind),
				flag: flagOf(flag),
				slot: flagOf(slot)
			}))
		)
	)
	return { Kind, Flag, FlagRel, Slot }
}

/**
 * The case's schema: its rosters, closed relations, the relations its rules hold, and the generated relations; and its
 * full world's workload, an insert into each relation its rules hold, one insert of every generated relation, an
 * owner's insert, and a member's put and delete, each of the facts each call gives.
 */
const schemaOf = (c: AbsentCase) => {
	const w = c.world
	const { Kind, Flag, FlagRel, Slot } = lookupsOf(w)
	const Pick = closed.relation(
		"Pick",
		{
			kind: closedId(Kind),
			flag: closedId(Flag),
			n: int4,
			d: numeric(3, 1),
			t: Wild,
			u: Units,
			p: Short
		},
		["kind"],
		Arr.flatMap(w.pick, (payload, kind) =>
			payload === undefined
				? []
				: [
						{
							kind: kindOf(kind),
							flag: flagOf(payload.flag),
							n: payload.n,
							d: Numeric.of(tenthsText(payload.d)),
							t: payload.t,
							u: toUnits(payload.u),
							p: payload.p
						}
					]
		)
	)
	const FlagW = closed.relation(
		"FlagW",
		{ flag: closedId(Flag), w: int4 },
		["flag"],
		Arr.flatMap(w.weight, (weight, flag) =>
			weight === undefined ? [] : [{ flag: flagOf(flag), w: weight }]
		)
	)
	const Allowed = closed.relation(
		"Allowed",
		{ kind: closedId(Kind), flag: closedId(Flag) },
		["kind", "flag"],
		Arr.flatMap(w.allowed, (flags, kind) =>
			Arr.map(flags, (flag) => ({ kind: kindOf(kind), flag: flagOf(flag) }))
		)
	)
	const itemFields = {
		id: int4,
		kind: closedId(Kind),
		flag: closedId(Flag),
		flags: bit(Flag),
		n: int4,
		d: numeric(3, 1),
		t: Wild,
		u: Units,
		p: Short
	}
	const itemOf = <const N extends string>(name: RelationName<N>) =>
		relation(name, itemFields, ["id"])
	type ItemRow = RowScalars<ReturnType<typeof itemOf>>
	const lastFlag = flagOf(w.flags - 1)
	type KeyRow = Pick<ItemRow, "kind" | "flag">
	const pickedFlag = (r: KeyRow) =>
		Logic.when(Pick.has(r.kind), () => Pick.at("flag", r.kind), lastFlag)
	const flagTerm = (r: KeyRow, of: Source) => {
		switch (of) {
			case "own":
				return r.flag
			case "picked":
				return pickedFlag(r)
			case "slotted":
				return Slot.at("slot", r.kind, r.flag)
			case "held":
				return Pick.at("flag", r.kind)
		}
	}
	const weightTerm = (r: KeyRow, of: Source) =>
		Logic.when(FlagW.has(flagTerm(r, of)), () => FlagW.at("w", flagTerm(r, of)), absentInteger)
	const joinedTerm = (r: KeyRow, of: Source) =>
		Bit.union(FlagRel.row(r.flag), Bit.singleton(flagTerm(r, of)))
	const presence = <S extends Source>(r: ItemRow, key: HasKey<S>): Predicate => {
		switch (key.relation) {
			case "Pick":
				return Pick.has(r.kind)
			case "FlagW":
				return FlagW.has(flagTerm(r, key.of))
			case "Allowed":
				return Allowed.has(r.kind, flagTerm(r, key.of))
			case "FlagRel":
				return FlagRel.has(flagTerm(r, key.from), flagTerm(r, key.to))
		}
	}
	const pickTerms = (r: KeyRow) => ({
		n: Logic.when(Pick.has(r.kind), () => Pick.at("n", r.kind), absentPayload.n),
		d: Logic.when(
			Pick.has(r.kind),
			() => Pick.at("d", r.kind),
			Type.literal(numeric(3, 1), Numeric.of(tenthsText(absentPayload.d)))
		),
		t: Logic.when(Pick.has(r.kind), () => Pick.at("t", r.kind), absentPayload.t),
		u: Logic.when(Pick.has(r.kind), () => Pick.at("u", r.kind), toUnits(absentPayload.u)),
		p: Logic.when(Pick.has(r.kind), () => Pick.at("p", r.kind), absentPayload.p)
	})
	const setOf = (r: ItemRow, literal: Value | undefined) =>
		typeof literal === "object" ? Bit.of(Flag, Arr.map(literal, flagOf)) : r.flags
	const eqAt = (
		r: ItemRow,
		field: PickField,
		of: Source,
		literal: Value | undefined
	): Predicate => {
		const held = of === "held"
		switch (field) {
			case "n":
				return Logic.eq(
					held ? Pick.at("n", r.kind) : pickTerms(r).n,
					typeof literal === "number" ? literal : r.n
				)
			case "d":
				return Logic.eq(
					held ? Pick.at("d", r.kind) : pickTerms(r).d,
					typeof literal === "number" ? Numeric.of(tenthsText(literal)) : r.d
				)
			case "t":
				return Logic.eq(
					held ? Pick.at("t", r.kind) : pickTerms(r).t,
					typeof literal === "string" ? literal : r.t
				)
			case "u":
				return Logic.eq(
					held ? Pick.at("u", r.kind) : pickTerms(r).u,
					typeof literal === "number" ? literal : r.u
				)
			case "p":
				return Logic.eq(
					held ? Pick.at("p", r.kind) : pickTerms(r).p,
					typeof literal === "string" ? literal : r.p
				)
		}
	}
	const eqRead = <S extends Source>(r: ItemRow, read: Read<S>, against: Against): Predicate => {
		const literal = against.kind === "literal" ? against.value : undefined
		switch (read.kind) {
			case "at":
				return eqAt(r, read.field, read.of, literal)
			case "flag":
				return Logic.eq(
					flagTerm(r, read.of),
					typeof literal === "number" ? flagOf(literal) : r.flag
				)
			case "row":
				return Logic.eq(FlagRel.row(flagTerm(r, read.of)), setOf(r, literal))
			case "weight":
				return Logic.eq(weightTerm(r, read.of), typeof literal === "number" ? literal : r.n)
			case "single":
				return Logic.eq(Bit.singleton(flagTerm(r, read.of)), setOf(r, literal))
			case "joined":
				return Logic.eq(joinedTerm(r, read.of), setOf(r, literal))
		}
	}
	const predicate = <S extends Source>(p: Pred<S>, r: ItemRow): PredicateLike => {
		switch (p.kind) {
			case "eq":
				return eqRead(r, p.read, p.against)
			case "subset":
				return Bit.subset(FlagRel.row(flagTerm(r, p.of)), r.flags)
			case "admits":
				return Bit.subset(r.flags, FlagRel.row(flagTerm(r, p.of)))
			case "member":
				return Bit.subset(
					Bit.singleton(flagTerm(r, p.of)),
					p.within.kind === "flags" ? r.flags : FlagRel.row(flagTerm(r, p.within.of))
				)
			case "has":
				return presence(r, p.key)
			case "kind":
				return p.ne ? Logic.ne(r.kind, kindOf(p.handle)) : Logic.eq(r.kind, kindOf(p.handle))
			case "and":
			case "or":
				return logicValue[p.kind]([predicate(p.args[0], r), predicate(p.args[1], r)])
			case "not":
				return Logic.not(predicate(p.arg, r))
			case "guarded":
				return Logic.whenHolds(Pick.has(r.kind), () => predicate(p.arg, r), p.otherwise)
		}
	}
	const Owner = relation(
		"Owner",
		{ owner: int4, members: drawnField(natural), total: accumulated(int4, 0) },
		["owner"]
	)
	const Member = relation(
		"Member",
		{
			...itemFields,
			owner: int4,
			at: drawnField(natural),
			before: accumulated(int4, 0),
			after: accumulated(int4, 0)
		},
		["id"]
	)
	const members = ordered(on(Member, "owner", "at"), fin(Owner, "members"))
	const Checked0 = itemOf("Checked0")
	const Checked1 = itemOf("Checked1")
	const Contained = itemOf("Contained")
	const Keyed = itemOf("Keyed")
	const genFields = { id: int4, kind: closedId(Kind), flag: closedId(Flag) }
	const generatedRelations = {
		GenFlag: relation.generated("GenFlag", genFields, ["id"], (r) => ({
			g: generated(closedId(Flag), pickedFlag(r))
		})),
		GenSlot: relation.generated("GenSlot", genFields, ["id"], (r) => ({
			g: generated(closedId(Flag), Slot.at("slot", r.kind, r.flag))
		})),
		GenN: relation.generated("GenN", genFields, ["id"], (r) => ({
			g: generated(int4, pickTerms(r).n)
		})),
		GenD: relation.generated("GenD", genFields, ["id"], (r) => ({
			g: generated(numeric(3, 1), pickTerms(r).d)
		})),
		GenT: relation.generated("GenT", genFields, ["id"], (r) => ({
			g: generated(Wild, pickTerms(r).t)
		})),
		GenU: relation.generated("GenU", genFields, ["id"], (r) => ({
			g: generated(Units, pickTerms(r).u)
		})),
		GenP: relation.generated("GenP", genFields, ["id"], (r) => ({
			g: generated(Short, pickTerms(r).p)
		})),
		GenRowOwn: relation.generated("GenRowOwn", genFields, ["id"], (r) => ({
			g: generated(bit(Flag), FlagRel.row(r.flag))
		})),
		GenRowPicked: relation.generated("GenRowPicked", genFields, ["id"], (r) => ({
			g: generated(bit(Flag), FlagRel.row(pickedFlag(r)))
		})),
		GenRowSlotted: relation.generated("GenRowSlotted", genFields, ["id"], (r) => ({
			g: generated(bit(Flag), FlagRel.row(Slot.at("slot", r.kind, r.flag)))
		})),
		GenWeightOwn: relation.generated("GenWeightOwn", genFields, ["id"], (r) => ({
			g: generated(int4, weightTerm(r, "own"))
		})),
		GenWeightPicked: relation.generated("GenWeightPicked", genFields, ["id"], (r) => ({
			g: generated(int4, weightTerm(r, "picked"))
		})),
		GenSingleOwn: relation.generated("GenSingleOwn", genFields, ["id"], (r) => ({
			g: generated(bit(Flag), Bit.singleton(r.flag))
		})),
		GenSinglePicked: relation.generated("GenSinglePicked", genFields, ["id"], (r) => ({
			g: generated(bit(Flag), Bit.singleton(pickedFlag(r)))
		})),
		GenJoinedPicked: relation.generated("GenJoinedPicked", genFields, ["id"], (r) => ({
			g: generated(bit(Flag), joinedTerm(r, "picked"))
		}))
	} satisfies Readonly<Record<Generated, unknown>>
	const statements = [
		check("Holds0", Checked0, (r) => predicate(c.checks[0], r)),
		check("Holds1", Checked1, (r) => predicate(c.checks[1], r)),
		contained(
			on(
				select(Contained, (r) => predicate(c.contained, r)),
				"kind",
				"flag"
			),
			on(Allowed, "kind", "flag")
		),
		key(
			on(
				select(Keyed, (r) => predicate(c.keyed, r)),
				"n"
			)
		),
		members,
		fold(
			members,
			Monoid.sum,
			on(
				select(Member, (r) => predicate(c.folded, r)),
				"owner",
				"n",
				"before",
				"after"
			),
			on(Owner, "owner", "total")
		),
		mutable(Owner),
		mutable(Member),
		unit("Holder", { id: int4 }, "keyed"),
		unit("Owner", { owner: int4 }, "keyed")
	] as const
	const relations = {
		Kind,
		Flag,
		Pick,
		FlagRel,
		FlagW,
		Allowed,
		Slot,
		Checked0,
		Checked1,
		Contained,
		Keyed,
		Owner,
		Member,
		...generatedRelations
	}
	const Absent = schema("Absent", Rec.values(relations), statements)
	return {
		Flag,
		checked: [Checked0, Checked1] as const,
		Owner,
		Member,
		generatedRelations,
		Absent,
		programs: {
			insertChecked0: ChangeSet.empty(Absent).insert(Checked0, []),
			insertChecked1: ChangeSet.empty(Absent).insert(Checked1, []),
			insertContained: ChangeSet.empty(Absent).insert(Contained, []),
			insertKeyed: ChangeSet.empty(Absent).insert(Keyed, []),
			insertGenerated: ChangeSet.empty(Absent).insertAll({
				GenFlag: [],
				GenSlot: [],
				GenN: [],
				GenD: [],
				GenT: [],
				GenU: [],
				GenP: [],
				GenRowOwn: [],
				GenRowPicked: [],
				GenRowSlotted: [],
				GenWeightOwn: [],
				GenWeightPicked: [],
				GenSingleOwn: [],
				GenSinglePicked: [],
				GenJoinedPicked: []
			}),
			insertOwner: ChangeSet.empty(Absent).insert(Owner, []),
			putMember: ChangeSet.empty(Absent).put(Member, []),
			deleteMember: ChangeSet.empty(Absent).delete(Member, [])
		}
	}
}

export type Feature =
	| "a check holds of a row"
	| "a check refuses a row it finds false"
	| "a check reads the empty set of a flag completed nowhere"
	| "a check reads FlagRel.row at the flag a guard takes where Pick lacks the kind"
	| "a check finds a membership true"
	| "a check finds a membership false"
	| "a check decides a membership of the flag a guard takes where Pick lacks the kind"
	| "a check decides a membership in a FlagRel row that the reversed pair decides otherwise"
	| "a check finds a key held"
	| "a check finds a key absent"
	| "a check holds of a row at a key its presence finds absent"
	| "a check's guard reads its branch where Pick holds the kind"
	| "a check's guard holds its otherwise true where Pick lacks the kind"
	| "a check's guard holds its otherwise false where Pick lacks the kind"
	| "a containment holds of a row its selection leaves out, outside its target"
	| "a containment refuses a selected row outside its target"
	| "a key holds apart only its selection: a row it leaves out shares a selected value"
	| "a key refuses a selected row at a selected row's value"
	| "a containment's selection reads a membership"
	| "a key's selection reads a membership"
	| "a fold's selection reads a membership"
	| "a containment's selection reads a presence"
	| "a key's selection reads a presence"
	| "a fold's selection reads a presence"
	| "a containment's selection reads a guard"
	| "a key's selection reads a guard"
	| "a fold's selection reads a guard"
	| "a conditional stores its payload at a held key"
	| "a conditional stores its literal at an absent key"
	| "a generated set stored empty"
	| "a singleton stored at the first code"
	| "a singleton stored at the last code"
	| "a singleton stored over a roster of whole bytes"
	| "a singleton stored over a padded roster"
	| "a fold steps a member its selection makes true"
	| "a fold steps a member its selection, one set read, makes true at the empty set of a flag completed nowhere"
	| "a fold decides a member by its guard's otherwise where Pick lacks the kind"
	| "a fold skips a member its selection makes false, filled with its owner"
	| "a fold skips a member its selection makes false, filled into a stored owner"
	| "a fold refills past a deleted member, skipping one its selection makes false"
	| "the fold's CHECK refuses the unstepped after of a member its selection makes true"
	| "the fold's CHECK refuses the stepped after of a member its selection makes false"

export const situations: NonEmptyReadonlyArray<Feature> = [
	"a check holds of a row",
	"a check refuses a row it finds false",
	"a check reads the empty set of a flag completed nowhere",
	"a check reads FlagRel.row at the flag a guard takes where Pick lacks the kind",
	"a check finds a membership true",
	"a check finds a membership false",
	"a check decides a membership of the flag a guard takes where Pick lacks the kind",
	"a check decides a membership in a FlagRel row that the reversed pair decides otherwise",
	"a check finds a key held",
	"a check finds a key absent",
	"a check holds of a row at a key its presence finds absent",
	"a check's guard reads its branch where Pick holds the kind",
	"a check's guard holds its otherwise true where Pick lacks the kind",
	"a check's guard holds its otherwise false where Pick lacks the kind",
	"a containment holds of a row its selection leaves out, outside its target",
	"a containment refuses a selected row outside its target",
	"a key holds apart only its selection: a row it leaves out shares a selected value",
	"a key refuses a selected row at a selected row's value",
	"a containment's selection reads a membership",
	"a key's selection reads a membership",
	"a fold's selection reads a membership",
	"a containment's selection reads a presence",
	"a key's selection reads a presence",
	"a fold's selection reads a presence",
	"a containment's selection reads a guard",
	"a key's selection reads a guard",
	"a fold's selection reads a guard",
	"a conditional stores its payload at a held key",
	"a conditional stores its literal at an absent key",
	"a generated set stored empty",
	"a singleton stored at the first code",
	"a singleton stored at the last code",
	"a singleton stored over a roster of whole bytes",
	"a singleton stored over a padded roster",
	"a fold steps a member its selection makes true",
	"a fold steps a member its selection, one set read, makes true at the empty set of a flag completed nowhere",
	"a fold decides a member by its guard's otherwise where Pick lacks the kind",
	"a fold skips a member its selection makes false, filled with its owner",
	"a fold skips a member its selection makes false, filled into a stored owner",
	"a fold refills past a deleted member, skipping one its selection makes false",
	"the fold's CHECK refuses the unstepped after of a member its selection makes true",
	"the fold's CHECK refuses the stepped after of a member its selection makes false"
]

/** A generated value as PostgreSQL prints it: a code, an integer, a numeric, a text, or a set's bits. */
const storedText = (w: World, read: Read<FlagSource>, value: Value): string =>
	typeof value === "object"
		? setText(w.flags, value)
		: read.kind === "at" && read.field === "d" && typeof value === "number"
			? tenthsText(value)
			: String(value)

/**
 * The key a generated read's guard tests, where its value is a conditional: Pick's at the row's kind for a Pick read
 * at the picked kind, FlagW's at its flag for a weight; none for a read with no guard of its own.
 */
const conditionalOf = (read: Read<FlagSource>): HasKey<FlagSource> | undefined =>
	read.kind === "at" || (read.kind === "flag" && read.of === "picked")
		? { relation: "Pick" }
		: read.kind === "weight"
			? { relation: "FlagW", of: read.of }
			: undefined

/** The id of the member of the stored owner 1 the item at `i` is written as, one insert each. */
const memberOfLater = (i: number): number => 100 + i

/** An owner's fold total over `members`: the sum of the integers of the members its selection makes true. */
const foldedTotal = (c: AbsentCase, members: ReadonlyArray<Item>): number =>
	Arr.reduce(members, 0, (sum, item) => (truth(c.world, item, c.folded) ? sum + item.n : sum))

/**
 * The rows written into Keyed: each item at every kind, so a row the selection keeps and one it leaves out, at a kind
 * Pick holds no row at, share their integer wherever the selection reads Pick.
 */
const keyedRows = (c: AbsentCase): ReadonlyArray<Item> =>
	Arr.flatMap(c.items, (item) => Arr.map(codesBelow(c.world.kinds), (kind) => ({ ...item, kind })))

/** Whether a rule's guards decide it at a row where Pick lacks the kind: it states one, and Pick holds no row there. */
const guardedAbsent = (w: World, item: Item, p: Rule): boolean =>
	guards(p) && w.pick[item.kind] === undefined

/**
 * A case aimed at a fold stepping a member by the empty set of a flag completed nowhere, which a case whose turn aims at
 * it draws (aimed): a drawn one with the fold's selection that set read alone, `subset` of the row's own flag, the first
 * member's flag completed nowhere in FlagRel and its integer 1, so the fold steps it exactly where the empty set is read
 * as the domain reads it.
 */
export const emptySetFoldGen: Gen<AbsentCase> = map(caseGen, (c) => {
	const [first, ...rest] = c.items
	return {
		...c,
		world: {
			...c.world,
			next: Arr.map(c.world.next, (completions, flag) => (flag === first.flag ? [] : completions))
		},
		folded: { kind: "subset", of: "own" },
		items: [{ ...first, n: 1 }, ...rest]
	}
})

/** One case: its schema installed, every row written into every relation, and the generated values read back. */
export const absentCase = (c: AbsentCase, notes: Case<Feature>) =>
	Effect.gen(function* () {
		const built = schemaOf(c)
		const o = yield* installed(
			built.Absent,
			{},
			{
				label: "absent",
				programs: built.programs
			}
		)
		const names = namesOf(o.installed)
		const w = c.world
		const where = (relation: string, id: number) =>
			`${relation} row ${id} of ${Formatter.format(c)}`
		const itemFact = (item: Item, id: number) => ({
			id,
			kind: kindOf(item.kind),
			flag: flagOf(item.flag),
			flags: Bit.of(built.Flag, Arr.map(item.flags, flagOf)),
			n: item.n,
			d: Numeric.of(tenthsText(item.d)),
			t: item.t,
			u: toUnits(item.u),
			p: item.p
		})
		/** The notes of one leaf a check's truth evaluates, where it stands. */
		const noteLeaf = (leaf: Leaf<Source>, at: At, absent: Array<boolean>) => {
			for (const of of rowSourcesOf(leaf)) {
				if (rowOf(w, flagFrom(w, at, of)).length === 0) {
					notes.note("a check reads the empty set of a flag completed nowhere")
				}
				if (of === "picked" && w.pick[at.item.kind] === undefined) {
					notes.note(
						"a check reads FlagRel.row at the flag a guard takes where Pick lacks the kind"
					)
				}
			}
			if (leaf.kind === "member") {
				notes.note(
					withinOf(w, at, leaf.within).includes(flagFrom(w, at, leaf.of))
						? "a check finds a membership true"
						: "a check finds a membership false"
				)
				if (leaf.within.kind === "row") {
					const flag = flagFrom(w, at, leaf.of)
					const prefix = flagFrom(w, at, leaf.within.of)
					if (rowOf(w, prefix).includes(flag) !== rowOf(w, flag).includes(prefix)) {
						notes.note(
							"a check decides a membership in a FlagRel row that the reversed pair decides otherwise"
						)
					}
				}
				if (leaf.of === "picked" && w.pick[at.item.kind] === undefined) {
					notes.note(
						"a check decides a membership of the flag a guard takes where Pick lacks the kind"
					)
				}
			}
			if (leaf.kind === "has") {
				const present = presentOf(w, at, leaf.key)
				absent.push(!present)
				notes.note(present ? "a check finds a key held" : "a check finds a key absent")
			}
		}
		/** The notes of a check's guards at a row. */
		const noteGuards = (p: Rule, item: Item): void => {
			switch (p.kind) {
				case "and":
				case "or":
					noteGuards(p.args[0], item)
					noteGuards(p.args[1], item)
					return
				case "not":
					noteGuards(p.arg, item)
					return
				case "guarded":
					notes.note(
						w.pick[item.kind] !== undefined
							? "a check's guard reads its branch where Pick holds the kind"
							: p.otherwise
								? "a check's guard holds its otherwise true where Pick lacks the kind"
								: "a check's guard holds its otherwise false where Pick lacks the kind"
					)
					return
				case "eq":
				case "subset":
				case "admits":
				case "member":
				case "has":
				case "kind":
					return
			}
		}
		const stored = yield* Effect.gen(function* () {
			const db = yield* Db.open(o.served.login.roles.app, {})
			for (const [at, relation] of built.checked.entries()) {
				const pred = c.checks[at === 0 ? 0 : 1]
				for (const [id, item] of c.items.entries()) {
					const absent: Array<boolean> = []
					const t = truthAt(w, { item, held: undefined }, pred, (leaf, place) =>
						noteLeaf(leaf, place, absent)
					)
					const applied = yield* Effect.result(
						at === 0
							? writeAnswerOf(
									db.workload.insertChecked0.once({
										params: {},
										facts: { insert: { Checked0: [itemFact(item, id)] } }
									})
								)
							: writeAnswerOf(
									db.workload.insertChecked1.once({
										params: {},
										facts: { insert: { Checked1: [itemFact(item, id)] } }
									})
								)
					)
					lawVerdict(applied, relation.name, t, where(relation.name, id), "one law")
					notes.note(t ? "a check holds of a row" : "a check refuses a row it finds false")
					if (t && absent.includes(true)) {
						notes.note("a check holds of a row at a key its presence finds absent")
					}
					noteGuards(pred, item)
				}
			}
			for (const [rule, at] of [
				[c.contained, "a containment's"],
				[c.keyed, "a key's"],
				[c.folded, "a fold's"]
			] as const) {
				const leaves = leavesOf(rule)
				if (Arr.some(leaves, (leaf) => leaf.kind === "member")) {
					notes.note(`${at} selection reads a membership`)
				}
				if (Arr.some(leaves, (leaf) => leaf.kind === "has")) {
					notes.note(`${at} selection reads a presence`)
				}
				if (guards(rule)) {
					notes.note(`${at} selection reads a guard`)
				}
			}
			for (const [id, item] of c.items.entries()) {
				const t = truth(w, item, c.contained)
				const inside = w.allowed[item.kind]?.includes(item.flag) === true
				const applied = yield* db.workload.insertContained
					.once({
						params: {},
						facts: { insert: { Contained: [itemFact(item, id)] } }
					})
					.pipe(writeAnswerOf, Effect.result)
				lawVerdict(applied, "Contained", !t || inside, where("Contained", id), "one law")
				if (!inside) {
					notes.note(
						t
							? "a containment refuses a selected row outside its target"
							: "a containment holds of a row its selection leaves out, outside its target"
					)
				}
			}
			const selected: Array<number> = []
			const left: Array<number> = []
			for (const [id, item] of keyedRows(c).entries()) {
				const t = truth(w, item, c.keyed)
				const taken = selected.includes(item.n)
				const applied = yield* db.workload.insertKeyed
					.once({
						params: {},
						facts: { insert: { Keyed: [itemFact(item, id)] } }
					})
					.pipe(writeAnswerOf, Effect.result)
				lawVerdict(applied, "Keyed", !t || !taken, where("Keyed", id), "one law")
				if (taken && t) {
					notes.note("a key refuses a selected row at a selected row's value")
				}
				if (t && !taken) {
					selected.push(item.n)
				}
				if (!t) {
					left.push(item.n)
				}
			}
			if (Arr.some(left, (n) => selected.includes(n))) {
				notes.note(
					"a key holds apart only its selection: a row it leaves out shares a selected value"
				)
			}
			const kept: Array<{ readonly relation: Generated; readonly rows: ReadonlyArray<string> }> = []
			for (const [name, read] of Arr.fromRecord(generatedReads)) {
				const rows: Array<string> = []
				for (const [id, item] of c.items.entries()) {
					const at: At = { item, held: undefined }
					const value = readOf(w, at, read)
					const fact = { id, kind: kindOf(item.kind), flag: flagOf(item.flag) }
					const applied = yield* db.workload.insertGenerated
						.once({
							params: {},
							facts: {
								insert: Rec.map(built.generatedRelations, (_, relation) =>
									relation === name ? [fact] : []
								)
							}
						})
						.pipe(writeAnswerOf, Effect.result)
					lawVerdict(applied, name, true, where(name, id), "one law")
					rows.push(`${id} ${storedText(w, read, value)}`)
					const guard = conditionalOf(read)
					if (guard !== undefined) {
						notes.note(
							presentOf(w, at, guard)
								? "a conditional stores its payload at a held key"
								: "a conditional stores its literal at an absent key"
						)
					}
					if (read.kind === "row" && typeof value === "object" && value.length === 0) {
						notes.note("a generated set stored empty")
					}
					if (read.kind === "single" && typeof value === "object") {
						if (value.includes(0)) {
							notes.note("a singleton stored at the first code")
						}
						if (w.flags > 1 && value.includes(w.flags - 1)) {
							notes.note("a singleton stored at the last code")
						}
						notes.note(
							w.flags % 8 === 0
								? "a singleton stored over a roster of whole bytes"
								: "a singleton stored over a padded roster"
						)
					}
				}
				kept.push({ relation: name, rows })
			}
			const memberFact = (item: Item, id: number, of: number) => ({
				...itemFact(item, id),
				owner: of
			})
			const members = Arr.map(c.items, (item, id) => itemFact(item, id))
			const together = yield* db.workload.insertOwner
				.once({
					params: {},
					facts: { insert: { Owner: [{ owner: 0, members }] } }
				})
				.pipe(writeAnswerOf, Effect.result)
			lawVerdict(together, "Member", true, where("Member", 0), "one law")
			const stored = yield* db.workload.insertOwner
				.once({
					params: {},
					facts: { insert: { Owner: [{ owner: 1, members: [] }] } }
				})
				.pipe(writeAnswerOf, Effect.result)
			lawVerdict(stored, "Owner", true, where("Owner", 1), "one law")
			for (const [i, item] of c.items.entries()) {
				const one = yield* db.workload.putMember
					.once({
						params: {},
						facts: { put: { Member: [memberFact(item, memberOfLater(i), 1)] } }
					})
					.pipe(writeAnswerOf, Effect.result)
				lawVerdict(one, "Member", true, where("Member", memberOfLater(i)), "one law")
			}
			const deleted = yield* db.workload.deleteMember
				.once({
					params: {},
					facts: { delete: { Member: [memberFact(c.items[0], 0, 0)] } }
				})
				.pipe(writeAnswerOf, Effect.result)
			lawVerdict(deleted, "Member", true, where("Member", 0), "one law")
			for (const item of c.items) {
				const t = truth(w, item, c.folded)
				if (item.n > 0 && t) {
					notes.note("a fold steps a member its selection makes true")
				}
				if (item.n > 0 && t && oneEmptySetRead(w, item, c.folded)) {
					notes.note(
						"a fold steps a member its selection, one set read, makes true at the empty set of a flag completed nowhere"
					)
				}
				if (item.n > 0 && guardedAbsent(w, item, c.folded)) {
					notes.note("a fold decides a member by its guard's otherwise where Pick lacks the kind")
				}
				if (item.n > 0 && !t) {
					notes.note("a fold skips a member its selection makes false, filled with its owner")
					notes.note("a fold skips a member its selection makes false, filled into a stored owner")
				}
			}
			if (
				c.items.length > 1 &&
				Arr.some(c.items.slice(1), (item) => item.n > 0 && !truth(w, item, c.folded))
			) {
				notes.note("a fold refills past a deleted member, skipping one its selection makes false")
			}
			return kept
		}).pipe(Effect.scoped, withLayer(o.served.layer))
		const s = yield* Substrate
		const owner = yield* s.session(ownerSession())
		for (const { relation, rows } of stored) {
			const target = built.generatedRelations[relation]
			const read = yield* owner.values(
				`SELECT ${names.column(target, "id")}::text, ${names.column(target, "g")}::text FROM ${names.table(target)} ORDER BY ${names.column(target, "id")}`,
				[]
			)
			const lines: ReadonlyArray<string> = Arr.map(read, (row) =>
				Arr.join(Arr.map(row, String), " ")
			)
			assert.deepEqual(
				lines,
				rows,
				`${relation} stores each row's read, a set its exact bits: ${Formatter.format(c)}`
			)
		}
		const totals = yield* owner.values(
			`SELECT ${names.column(built.Owner, "owner")}::text, ${names.column(built.Owner, "total")}::text FROM ${names.table(built.Owner)} ORDER BY ${names.column(built.Owner, "owner")}`,
			[]
		)
		const totalLines: ReadonlyArray<string> = Arr.map(totals, (row) =>
			Arr.join(Arr.map(row, String), " ")
		)
		assert.deepEqual(
			totalLines,
			[`0 ${foldedTotal(c, c.items.slice(1))}`, `1 ${foldedTotal(c, c.items)}`],
			`each owner's total sums the members its selection makes true: ${Formatter.format(c)}`
		)
		const probes = [
			...Arr.map(c.items.slice(1), (item, i) => ({ item, id: i + 1 })),
			...Arr.map(c.items, (item, i) => ({ item, id: memberOfLater(i) }))
		]
		for (const { item, id } of probes) {
			const t = truth(w, item, c.folded)
			const before = names.column(built.Member, "before")
			const unstepped = t ? before : `${before} + ${names.column(built.Member, "n")}`
			const updated = yield* Effect.result(
				owner.query(
					`UPDATE ${names.table(built.Member)} SET ${names.column(built.Member, "after")} = ${unstepped} WHERE ${names.column(built.Member, "id")} = ${id}`,
					[]
				)
			)
			const at = `the stored member ${id}'s after set to its other branch, the selection ${t}, of ${Formatter.format(c)}`
			if (item.n === 0) {
				assert.equal(updated._tag, "Success", `${at} is its own after, so it stands`)
				continue
			}
			const fields = updated._tag === "Failure" ? pgErrorFields(updated.failure) : undefined
			assert.equal(fields?.code, "23514", `${at} is refused by the fold's CHECK`)
			notes.note(
				t
					? "the fold's CHECK refuses the unstepped after of a member its selection makes true"
					: "the fold's CHECK refuses the stepped after of a member its selection makes false"
			)
		}
	}).pipe(Effect.scoped)
