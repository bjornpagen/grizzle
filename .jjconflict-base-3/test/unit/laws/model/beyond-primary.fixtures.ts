/** What the properties of beyond-primary.test.ts read: its spaces, models and helpers. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import {
	aimed,
	type Aimed,
	array,
	boolean,
	constant,
	element,
	type Gen,
	int
} from "@bjornpagen/testing/gen"
import { Array as Arr, Order, Record as Rec } from "effect"
import { canonicalEquals } from "#compiler/core/canonical.ts"
import type {
	PrimaryKeyObject,
	UniqueGuard,
	UniqueObject,
	UniqueObjects
} from "#compiler/laws/model/uniques.ts"

import { defined } from "@bjornpagen/testing/assert"
import { logicValue } from "#compiler/query/build/logic.ts"
import { bool, int4 } from "#compiler/scalar/pg.ts"
import { relationBuilder as relation } from "#compiler/schema/relation.ts"
import { schemaBuilder as schema } from "#compiler/schema/schema.ts"
import {
	containedBuilder,
	keyBuilder,
	onBuilder,
	selectBuilder
} from "#compiler/schema/statements.ts"
import type { RowTerm } from "#compiler/schema/terms.ts"
import type { Statement } from "#compiler/types/schema/statements.ts"
import { Id } from "#test/support/ids.ts"

/** A conjunct of a key's selection of T. */
type Atom =
	| { readonly kind: "kind"; readonly value: number }
	| { readonly kind: "flag"; readonly value: boolean }

/** A key of T: its fields, and the conjuncts of the selection it is over, none for a key over every fact. */
interface KeyDraw {
	readonly fields: Arr.NonEmptyReadonlyArray<"a" | "b">
	readonly guard: ReadonlyArray<Atom>
}

/**
 * A containment of an S's `t` in a key, K's, T's or an S's `id`, or of its `t` or (t, u) in one of T's drawn keys, at
 * its selection and fields, from every row of the S or its live ones.
 */
interface ContainmentDraw {
	readonly from: number
	readonly to:
		| { readonly kind: "K" }
		| { readonly kind: "T" }
		| { readonly kind: "TKey"; readonly at: number }
		| { readonly kind: "S"; readonly at: number }
	readonly selected: boolean
}

interface BeyondCase {
	readonly keys: Arr.NonEmptyReadonlyArray<KeyDraw>
	readonly sources: number
	readonly containments: ReadonlyArray<ContainmentDraw>
}

const atomGen: Gen<Atom> = (source) =>
	source.draw(boolean)
		? { kind: "kind", value: source.draw(int(0, 2)) }
		: { kind: "flag", value: source.draw(boolean) }

const keyGen: Gen<KeyDraw> = (source) => ({
	fields: source.draw(
		element<Arr.NonEmptyReadonlyArray<"a" | "b">>([["a"], ["b"], ["a", "b"], ["b", "a"]])
	),
	guard: source.draw(array(atomGen, { min: 0, max: 2 }))
})

/** A key's conjuncts' text. */
const guardText = (k: KeyDraw): string =>
	Arr.join(
		Arr.map(k.guard, (a) => `${a.kind}=${String(a.value)}`),
		"&"
	)

/** A key's text: its fields and its conjuncts, which tell two keys of one statement apart, a key over every fact by its
 * set of fields, since a second candidate key over one set is refused. */
const keyText = (k: KeyDraw): string =>
	`${Arr.join(k.guard.length === 0 ? Arr.sort(k.fields, Order.String) : k.fields, ",")}|${guardText(k)}`

/** Whether two drawn keys are over one selection and one set of fields in two orders: one key. */
export const sameKeyInTwoOrders = (x: KeyDraw, y: KeyDraw): boolean =>
	guardText(x) === guardText(y) &&
	Arr.join(x.fields, ",") !== Arr.join(y.fields, ",") &&
	Arr.join(Arr.sort(x.fields, Order.String), ",") ===
		Arr.join(Arr.sort(y.fields, Order.String), ",")

/** Whether two containments reference one key: K's, T's, one of T's drawn keys, or one S's. */
const sameTarget = (x: ContainmentDraw["to"], y: ContainmentDraw["to"]): boolean =>
	x.kind === "S" || x.kind === "TKey" ? y.kind === x.kind && x.at === y.at : x.kind === y.kind

const caseGen: Gen<BeyondCase> = (source) => {
	const [first, ...rest] = Arr.dedupeWith(
		source.draw(array(keyGen, { min: 1, max: 7 })),
		(x, y) => keyText(x) === keyText(y)
	)
	const keys: Arr.NonEmptyReadonlyArray<KeyDraw> = [defined(first, "a drawn key"), ...rest]
	const sources = source.draw(int(0, 3))
	const containmentGen: Gen<ContainmentDraw> = (inner) => ({
		from: inner.draw(int(0, Math.max(0, sources - 1))),
		to: inner.draw(
			element<ContainmentDraw["to"]>([
				{ kind: "K" },
				{ kind: "T" },
				...Arr.map(keys, (_, at) => ({ kind: "TKey" as const, at })),
				...Arr.map(indices(sources), (at) => ({ kind: "S" as const, at }))
			])
		),
		selected: inner.draw(boolean)
	})
	return {
		keys,
		sources,
		containments:
			sources === 0
				? []
				: Arr.dedupeWith(
						source.draw(array(containmentGen, { min: 0, max: 3 })),
						(x, y) => x.from === y.from && x.selected === y.selected && sameTarget(x.to, y.to)
					)
	}
}

/** The guards a unique object's two facts must both meet: none for a key over every fact. */
const guardsOf = (u: UniqueObject | PrimaryKeyObject): ReadonlyArray<UniqueGuard> =>
	u.kind === "key" ? [] : u.within

/** The decision restated, two guards equal by encoding both, as it compared them before a guard carried its canonical
 * text. */
export const subsumes = (w: UniqueObject | PrimaryKeyObject, u: UniqueObject): boolean =>
	Arr.every(w.equal, (f) => Arr.some(u.equal, (e) => e === f)) &&
	Arr.every(guardsOf(w), (g) =>
		Arr.some(guardsOf(u), (h) => canonicalEquals(g.predicate, h.predicate))
	) &&
	(w.kind !== "range" || (u.kind === "range" && u.range === w.range))

export const restated = (uniques: UniqueObjects): ReadonlyArray<UniqueObject> =>
	Arr.filter(
		uniques.others,
		(u, i) =>
			!subsumes(uniques.primary, u) &&
			!Arr.some(uniques.others, (w, j) => j !== i && subsumes(w, u) && (j < i || !subsumes(u, w)))
	)

type TRow = { readonly kind: RowTerm; readonly flag: RowTerm }

type SRow = { readonly live: RowTerm }

/** The schema of a case: T with its keys, K, the S relations and their containments. */
export const schemaOf = (c: BeyondCase) => {
	const T = relation(
		"T",
		{
			id: Id,
			a: Id,
			b: Id,
			kind: int4,
			flag: bool
		},
		["id"],
		[]
	)
	const K = relation("K", { id: Id }, ["id"], [])
	const sources = Arr.map(indices(c.sources), (i) =>
		relation(`S${i}`, { id: Id, t: Id, u: Id, live: bool }, ["id"], [])
	)
	const atom = (r: TRow, a: Atom) =>
		a.kind === "kind" ? logicValue.eq(r.kind, a.value) : a.value ? r.flag : logicValue.not(r.flag)
	/** T, or its selection by a key's conjuncts. */
	const sideOf = (k: KeyDraw) => {
		const [first, second] = k.guard
		return first === undefined
			? T
			: selectBuilder(
					T,
					(r: TRow) =>
						second === undefined
							? atom(r, first)
							: logicValue.and([atom(r, first), atom(r, second)]),
					[]
				)
	}
	const keys: ReadonlyArray<Statement> = Arr.map(c.keys, (k) =>
		keyBuilder(onBuilder(sideOf(k), k.fields), [])
	)
	const containments: ReadonlyArray<Statement> = Arr.map(c.containments, (d) => {
		const from = defined(sources[d.from], "a source relation")
		const side = d.selected ? selectBuilder(from, (r: SRow) => r.live, []) : from
		const to = d.to
		if (to.kind === "TKey") {
			const k = defined(c.keys[to.at], "a key of T")
			return containedBuilder(
				onBuilder(side, k.fields.length === 1 ? ["t"] : ["t", "u"]),
				onBuilder(sideOf(k), k.fields),
				[]
			)
		}
		const target = to.kind === "K" ? K : to.kind === "T" ? T : defined(sources[to.at], "a target")
		return containedBuilder(onBuilder(side, ["t"]), onBuilder(target, ["id"]), [])
	})
	return schema(
		"Beyond",
		Rec.values(
			Rec.fromEntries([["T", T], ["K", K], ...Arr.map(sources, (s, i) => [`S${i}`, s] as const)])
		),
		[...keys, ...containments],
		[]
	)
}

export type BeyondFeature =
	| "a guarded key subsumed"
	| "two keys over one set in two orders, one object"
	| "a key beyond the primary"
	| "an immediate containment"
	| "a deferred containment"

/** A key of T over every fact by `a`: an object beyond T's primary key. */
const keyOnA: KeyDraw = { fields: ["a"], guard: [] }

/** A case of T keyed by `a`, and one S whose `t` is contained in `to`'s key. */
const containedIn = (to: ContainmentDraw["to"]): Gen<BeyondCase> =>
	constant<BeyondCase>({
		keys: [keyOnA],
		sources: 1,
		containments: [{ from: 0, to, selected: false }]
	})

/**
 * A case that reaches `feature` on every draw: a key by `a` beside one by `a` over the facts of kind 0, which it holds
 * (laws/model/uniques.ts objectSubsumes, a key over every fact holding any selection's), with two S contained in the
 * second, whose references place that key's UNIQUE where the first implies it and plans none of its own
 * (laws/model/plan.ts impliedKeysOf, #targetUnique), the superkey (a, kind) costing a constant on each S where that
 * UNIQUE and its guarded column cost two (plan.ts takingShared); one selection keyed by (a, b) and by (b, a), one object, with an
 * S contained in the second, whose reference places its UNIQUE, guarded at the selection's first term as the first's
 * is (plan.ts guardTerm); a key by `a`; or an S contained in K, which holds its key alone and references nothing (an
 * immediate containment), or in T (a deferred one).
 */
const aimOf = (feature: BeyondFeature): Gen<BeyondCase> => {
	switch (feature) {
		case "a guarded key subsumed":
			return constant<BeyondCase>({
				keys: [keyOnA, { fields: ["a"], guard: [{ kind: "kind", value: 0 }] }],
				sources: 2,
				containments: [
					{ from: 0, to: { kind: "TKey", at: 1 }, selected: false },
					{ from: 1, to: { kind: "TKey", at: 1 }, selected: false }
				]
			})
		case "two keys over one set in two orders, one object":
			return constant<BeyondCase>({
				keys: [
					{ fields: ["a", "b"], guard: [{ kind: "kind", value: 1 }] },
					{ fields: ["b", "a"], guard: [{ kind: "kind", value: 1 }] }
				],
				sources: 1,
				containments: [{ from: 0, to: { kind: "TKey", at: 1 }, selected: false }]
			})
		case "a key beyond the primary":
			return constant<BeyondCase>({ keys: [keyOnA], sources: 0, containments: [] })
		case "an immediate containment":
			return containedIn({ kind: "K" })
		case "a deferred containment":
			return containedIn({ kind: "T" })
	}
}

/**
 * The property's space: caseGen, and a steered case whose turn aims at a pending situation drawn at it (aimOf), so the
 * steered phase reaches every situation in at most as many cases as there are.
 */
export const caseSpace: Aimed<BeyondCase, BeyondFeature> = aimed(caseGen, {
	"a guarded key subsumed": aimOf("a guarded key subsumed"),
	"two keys over one set in two orders, one object": aimOf(
		"two keys over one set in two orders, one object"
	),
	"a key beyond the primary": aimOf("a key beyond the primary"),
	"an immediate containment": aimOf("an immediate containment"),
	"a deferred containment": aimOf("a deferred containment")
})
