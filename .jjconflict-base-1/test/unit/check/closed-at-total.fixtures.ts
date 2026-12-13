import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import { array, int as between, element, type Gen, subset } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { type ClosedSubset, closedId, int4 } from "#compiler/public/fields.ts"
import { check, closed, relation, schema } from "#compiler/public/schema.ts"

/**
 * The read a case's row check makes of Pick, a closed relation keyed by a kind and holding some of the kinds: at the
 * row's kind, bare; at one handle, a literal; at the row's kind inside Logic.whenHolds of Pick.has at it; at the row's
 * kind inside Logic.whenHolds of Pick.has at the row's other kind; or at Map.at("to", the row's kind), Map holding every
 * kind the row's can be and mapping each to a drawn target.
 */
export type ReadForm = "bare" | "literal" | "guarded" | "otherGuard" | "nested"

const readForms = ["bare", "literal", "guarded", "otherGuard", "nested"] as const

/**
 * The kinds a closed id of a case can be, as positions of the roster's handles in its order: every handle, stated by
 * no subset, or some, stated by `only` (the handles held) or by `except` (the others), so one set is spelled each way.
 */
interface Kinds {
	readonly held: ReadonlyArray<number>
	readonly spelling: "only" | "except"
}

/**
 * A case: the roster's size; the kinds Pick's key can be (`key`) and the kinds a row's kind and other can be, some of
 * the key's (`row`), each a closed id's subset of the roster or every handle; which of the key's kinds Pick holds (some
 * of them); the handle a literal read names, one of the key's; each of the row's kinds' Map target, one of the key's;
 * and the read.
 */
interface ClosedAtCase {
	readonly kinds: number
	readonly key: Kinds
	readonly row: Kinds
	readonly held: ReadonlyArray<number>
	readonly literal: number
	readonly targets: ReadonlyArray<number>
	readonly form: ReadForm
}

/** Some of `from`, one at least, and how a closed id spells them. */
const kindsOf =
	(from: ReadonlyArray<number>): Gen<Kinds> =>
	(source) => ({
		held: source.draw(subset(from, { min: 1, max: from.length })),
		spelling: source.draw(element(["only", "except"] as const))
	})

export const closedAtCaseGen: Gen<ClosedAtCase> = (source) => {
	const kinds = source.draw(between(2, 4))
	const key = source.draw(kindsOf(indices(kinds)))
	const row = source.draw(kindsOf(key.held))
	const pick = (s: ReadonlyArray<number>): Gen<number> =>
		element(nonEmpty(s, "a closed id's kinds, one at least"))
	return {
		kinds,
		key,
		row,
		held: source.draw(subset(key.held, { min: 1, max: key.held.length })),
		literal: source.draw(pick(key.held)),
		targets: source.draw(array(pick(key.held), { min: row.held.length, max: row.held.length })),
		form: defined(readForms[source.draw(between(0, readForms.length - 1))], "a read form")
	}
}

const handle = (i: number): string => `k${i}`

/**
 * Whether compilation admits the case's read, by the rule: C.at stands only at a key its relation is proved to hold,
 * every value a key term can be held (docs/schema.md), a closed id's values its subset's handles. So a bare read where
 * Pick holds every kind the row's can be, a literal at a handle it holds, any guarded read at its guard's own key, a
 * guard on another key where Pick holds every kind the row's can be, and a nested read where every Map target is a kind
 * Pick holds.
 */
export const admitted = (c: ClosedAtCase): boolean => {
	const covers = Arr.every(c.row.held, (k) => c.held.includes(k))
	switch (c.form) {
		case "bare":
		case "otherGuard":
			return covers
		case "literal":
			return c.held.includes(c.literal)
		case "guarded":
			return true
		case "nested":
			return Arr.every(c.targets, (t) => c.held.includes(t))
	}
}

/**
 * The case's schema: Kind; Pick over the held kinds, keyed by a closed id of the key's kinds; Map over every kind the
 * row's can be, keyed by a closed id of them, to the key's kinds; and Row, its kind and other of the row's kinds, whose
 * check makes the read.
 */
export const closedAtSchema = (c: ClosedAtCase) => {
	const handles = Arr.map(indices(c.kinds), handle)
	const Kind = closed.ordered("Kind", handles)
	const listed = (positions: ReadonlyArray<number>) =>
		nonEmpty(Arr.map(positions, handle), "a subset's spelling lists a handle")
	const idOf = (k: Kinds) => {
		if (k.held.length === c.kinds) {
			return closedId(Kind)
		}
		const subset: ClosedSubset<typeof Kind> =
			k.spelling === "only"
				? { only: listed(k.held) }
				: { except: listed(Arr.filter(indices(c.kinds), (i) => !k.held.includes(i))) }
		return closedId(Kind, subset)
	}
	const KeyKind = idOf(c.key)
	const RowKind = idOf(c.row)
	const Pick = closed.relation(
		"Pick",
		{ kind: KeyKind, v: int4 },
		["kind"],
		Arr.map(c.held, (i) => ({ kind: handle(i), v: i }))
	)
	const Map = closed.relation(
		"Map",
		{ kind: RowKind, to: KeyKind },
		["kind"],
		Arr.map(c.row.held, (i, at) => ({
			kind: handle(i),
			to: handle(defined(c.targets[at], "a target"))
		}))
	)
	const Row = relation("Row", { id: int4, kind: RowKind, other: RowKind, v: int4 }, ["id"])
	const read = check("Read", Row, (r) => {
		switch (c.form) {
			case "bare":
				return Logic.eq(Pick.at("v", r.kind), r.v)
			case "literal":
				return Logic.eq(Pick.at("v", handle(c.literal)), r.v)
			case "guarded":
				return Logic.whenHolds(Pick.has(r.kind), () => Logic.eq(Pick.at("v", r.kind), r.v), true)
			case "otherGuard":
				return Logic.whenHolds(Pick.has(r.other), () => Logic.eq(Pick.at("v", r.kind), r.v), true)
			case "nested":
				return Logic.eq(Pick.at("v", Map.at("to", r.kind)), r.v)
		}
	})
	return schema("ClosedAt", [Kind, Pick, Map, Row], [read])
}
