/** What negated-ties.test.ts reads: its space, its rules and the classes their witnesses give. */

import { assert } from "@bjornpagen/testing/assert"
import { array, boolean, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import {
	type LiveArm,
	type QueryRule,
	type RuleSide,
	type SideArm,
	witnesses
} from "#compiler/analysis/theory/query.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { everyFact } from "#compiler/ir/desc.ts"

/**
 * One case: a check whose arm R(p, q) negates a union at (p, q), or a containment of R's (p, q) in a union; each arm
 * of the union states its two fields with one variable, S(x) at (x, x), or apart, T(y, z, e) and E(e) at (y, z), e
 * quantified inside the union.
 */
interface Ties {
	readonly containment: boolean
	readonly arms: Arr.NonEmptyReadonlyArray<boolean>
}

export const tiesGen: Gen<Ties> = (s) => ({
	containment: s.draw(boolean),
	arms: [s.draw(boolean), ...s.draw(array(boolean, { min: 0, max: 1 }))]
})

export type Feature =
	| "a check"
	| "a containment"
	| "an arm stating two fields with one variable"
	| "an arm stating them apart"
	| "two arms"
	| "a variable quantified inside the union"

const loc = SourceLoc("negated-ties", [])

const term = (v: string) => ({ kind: "var" as const, var: v })

/**
 * An arm of the union, its variables prefixed by its place: S(x) at (x, x) where `joined`, else T(y, z, e) and E(e) at
 * (y, z).
 */
const unionArm = (joined: boolean, at: number): SideArm => {
	const [x, y, z, e] = [`u${at}x`, `u${at}y`, `u${at}z`, `u${at}e`]
	const [first, second] = joined ? [x, x] : [y, z]
	return {
		vars: Arr.map(joined ? [x] : [y, z, e], (id) => ({ id, origin: undefined, loc })),
		matches: joined
			? [{ kind: "stored", relation: "S", bindings: { s: term(x) }, loc }]
			: [
					{ kind: "stored", relation: "T", bindings: { t: term(y), u: term(z), v: term(e) }, loc },
					{ kind: "stored", relation: "E", bindings: { e: term(e) }, loc }
				],
		where: [],
		head: { a: term(first), b: term(second) },
		negated: [],
		terms: [term(first), term(second)]
	}
}

/** R(p, q), its fact (p, q), and the negations `negated` states. */
const rArm = (negated: LiveArm["negated"]): SideArm => ({
	vars: Arr.map(["p", "q"], (id) => ({ id, origin: undefined, loc })),
	matches: [{ kind: "stored", relation: "R", bindings: { r: term("p"), w: term("q") }, loc }],
	where: [],
	head: { a: term("p"), b: term("q") },
	negated,
	terms: [term("p"), term("q")]
})

const sideOf = (arms: Arr.NonEmptyReadonlyArray<SideArm>): RuleSide => ({
	relation: "Live",
	terms: [
		{ kind: "field" as const, field: "a" },
		{ kind: "field" as const, field: "b" }
	],
	selection: everyFact,
	heading: ["a", "b"],
	arms
})

/** The case's rule: the check that no R holds where the union does not, or R's containment in the union. */
const ruleOf = (c: Ties): QueryRule => {
	const union = Arr.map(c.arms, unionArm)
	return c.containment
		? { kind: "contained", from: sideOf([rArm([])]), to: sideOf(union), held: { kind: "none" } }
		: {
				kind: "check",
				name: "Covered",
				predicate: { kind: "literal", value: true },
				side: sideOf([
					rArm([
						{
							source: { kind: "relation", name: "S" },
							arms: union,
							bindings: { a: term("p"), b: term("q") }
						}
					])
				]),
				held: { kind: "none" }
			}
}

/**
 * Checks the case's one witness: R's two fields of two classes, which no arm of the union joins, as a violation holds
 * R(1, 2) with no fact of the union at (1, 2); S's field of r's class, the first term its arm's variable is tied to; T's
 * t of r's and u of w's; T's v and E's e of no class, e holding no one value in a violation, which no e delivers.
 */
export const judged = (c: Ties, note: (f: Feature) => void): void => {
	note(c.containment ? "a containment" : "a check")
	if (Arr.some(c.arms, (joined) => joined)) {
		note("an arm stating two fields with one variable")
	}
	if (Arr.some(c.arms, (joined) => !joined)) {
		note("an arm stating them apart")
	}
	if (c.arms.length > 1) {
		note("two arms")
	}
	if (Arr.some(c.arms, (joined) => !joined)) {
		note("a variable quantified inside the union")
	}
	const [witness, ...more] = witnesses(ruleOf(c))
	assert.equal(more.length, 0, "one witness, R's one arm")
	const [row] = witness.rows
	assert.equal(row.relation, "R", "the witness's row is R's")
	const [r, w] = [row.fields.get("r"), row.fields.get("w")]
	assert.ok(r !== undefined && w !== undefined, "R's fields are bound to variables")
	assert.notEqual(r, w, "R's two fields hold two classes: no arm of the union equates p and q")
	for (const o of witness.absent) {
		if (o.relation === "S") {
			assert.equal(
				o.fields.get("s"),
				r,
				"S's field takes the class of the first term it is tied to"
			)
		} else if (o.relation === "E") {
			assert.equal(o.fields.size, 0, "E's e, quantified inside the union, takes no class")
		} else {
			assert.equal(o.relation, "T", "an occurrence of the union's arms")
			assert.equal(o.fields.get("t"), r, "T's t takes r's class")
			assert.equal(o.fields.get("u"), w, "T's u takes w's class")
			assert.equal(
				o.fields.get("v"),
				undefined,
				"T's v, quantified inside the union, takes no class"
			)
		}
	}
	assert.equal(
		witness.absent.length,
		c.arms.length + Arr.filter(c.arms, (joined) => !joined).length,
		"S for an arm stating one variable, T and E for one stating two"
	)
}
