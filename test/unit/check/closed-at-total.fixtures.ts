import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/testing/assert"
import { array, int as between, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { check, closed, relation, schema } from "#compiler/public/schema.ts"

/**
 * The read a case's row check makes of Pick, a closed relation keyed by a kind and holding some of the kinds: at the
 * row's kind, bare; at one handle, a literal; at the row's kind inside Logic.whenHolds of Pick.has at it; at the row's
 * kind inside Logic.whenHolds of Pick.has at the row's other kind; or at Map.at("to", the row's kind), Map holding every
 * kind and mapping each to a drawn target.
 */
export type ReadForm = "bare" | "literal" | "guarded" | "otherGuard" | "nested"

const readForms = ["bare", "literal", "guarded", "otherGuard", "nested"] as const

/**
 * A case: the roster's size, which of its handles Pick holds (one flag per handle, some held), the handle a literal
 * read names, each kind's Map target, and the read.
 */
interface ClosedAtCase {
	readonly kinds: number
	readonly held: ReadonlyArray<boolean>
	readonly literal: number
	readonly targets: ReadonlyArray<number>
	readonly form: ReadForm
}

export const closedAtCaseGen: Gen<ClosedAtCase> = (source) => {
	const kinds = source.draw(between(2, 3))
	const held = Arr.map(
		source.draw(array(between(0, 1), { min: kinds, max: kinds })),
		(b) => b === 1
	)
	return {
		kinds,
		held: Arr.some(held, (h) => h) ? held : Arr.map(held, (_, i) => i === 0),
		literal: source.draw(between(0, kinds - 1)),
		targets: source.draw(array(between(0, kinds - 1), { min: kinds, max: kinds })),
		form: defined(readForms[source.draw(between(0, readForms.length - 1))], "a read form")
	}
}

const handle = (i: number): string => `k${i}`

/**
 * Whether compilation admits the case's read, by the rule: C.at stands only at a key its relation is proved to hold,
 * so a bare read where Pick holds every kind, a literal at a handle it holds, any guarded read at its guard's own key, a
 * guard on another key where Pick holds every kind, and a nested read where every Map target is a kind Pick holds.
 */
export const admitted = (c: ClosedAtCase): boolean => {
	const every = Arr.every(c.held, (h) => h)
	switch (c.form) {
		case "bare":
		case "otherGuard":
			return every
		case "literal":
			return c.held[c.literal] === true
		case "guarded":
			return true
		case "nested":
			return Arr.every(c.targets, (t) => c.held[t] === true)
	}
}

/** The case's schema: Kind, Pick over the held kinds, Map over every kind, and Row's check of the read. */
export const closedAtSchema = (c: ClosedAtCase) => {
	const handles = Arr.map(indices(c.kinds), handle)
	const Kind = closed.ordered("Kind", handles)
	const Pick = closed.relation(
		"Pick",
		{ kind: closedId(Kind), v: int4 },
		["kind"],
		Arr.flatMap(handles, (kind, i) => (c.held[i] === true ? [{ kind, v: i }] : []))
	)
	const Map = closed.relation(
		"Map",
		{ kind: closedId(Kind), to: closedId(Kind) },
		["kind"],
		Arr.map(handles, (kind, i) => ({ kind, to: handle(defined(c.targets[i], "a target")) }))
	)
	const Row = relation("Row", { id: int4, kind: closedId(Kind), other: closedId(Kind), v: int4 }, [
		"id"
	])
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
