/** What the property of computed-import.test.ts reads: its box, each case's schema, and its judgement. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { Logic, Num } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, on, relation, schema } from "#compiler/public/schema.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { opened } from "#test/support/open.ts"
import { owning } from "#test/support/policy.ts"

/** The term D matches the union's g at, of T's x: a sum or a conditional. */
const terms = ["a sum", "a conditional"] as const
/** What T, U and S are: closed in no unit, or open, each in the unit of its key's first field. Either way the
 * containment is judged by its probes (analysis/theory/unit.ts wholeRule: no relation sits in a sealed unit); over closed
 * relations each probe's chain reads Low whole at the term. */
const relationKinds = ["closed", "open"] as const

interface Case {
	readonly term: (typeof terms)[number]
	readonly relations: (typeof relationKinds)[number]
}

export const caseGen: Gen<Case> = (s) => ({
	term: s.draw(element(terms)),
	relations: s.draw(element(relationKinds))
})

export type Feature = Case["term"] | `over ${Case["relations"]} relations`

/**
 * The case's schema: T(package, id, x) and U(package, id, g, w), keyed by package first, and S(pack, w), keyed by its
 * pack, closed in no unit, or open, each inside the unit of its key's first field, so the containment reads two units; Low, the union of U's rows of w at most 5 and of w above 9, an import of two rules read
 * whole; D, the w of each Low row of a T row's package whose g is the case's term of the T row's x; and D in S.
 */
const schemaOf = (c: Case) => {
	const T = relation("T", { package: int4, id: int4, x: int4 }, ["package", "id"])
	const U = relation("U", { package: int4, id: int4, g: int4, w: int4 }, ["package", "id"])
	const S = relation("S", { pack: int4, w: int4 }, ["pack", "w"])
	const Base = schema("computed_import", [T, U, S], c.relations === "open" ? opened([T, U, S]) : [])
	const low = query(Base)
		.rule((r) => {
			const { package: unit, g, w } = v(U, "u")
			return r.match(U, { package: unit, g, w }).where(Logic.le(w, 5)).find({ package: unit, g, w })
		})
		.rule((r) => {
			const { package: unit, g, w } = v(U, "u")
			return r.match(U, { package: unit, g, w }).where(Logic.gt(w, 9)).find({ package: unit, g, w })
		})
	const D = derived(
		"D",
		query(Base).rule((r) => {
			const { package: unit, x } = v(T, "t")
			const { w } = v(low, "u")
			return r
				.match(T, { package: unit, x })
				.match(low, {
					package: unit,
					g: c.term === "a sum" ? Num.add(x, 1) : Logic.cond(Logic.le(x, 10), x, 0),
					w
				})
				.find({ package: unit, w })
		})
	)
	return schema.extend(
		[Base],
		"computed_import_1",
		[D],
		[contained(on(D, "package", "w"), on(S, "pack", "w"))]
	)
}

/** One case: the schema compiles to its installation, its judge's statements among it, the containment judged by its
 * probes. */
export const judged = (c: Case, note: (f: Feature) => void): void => {
	const owned = owning(schemaOf(c))
	const installation = fixtureInstallation(owned, installOptions(owned, "pinned"))
	assert.ok(
		installation.ok,
		`a containment over a union matched at ${c.term} of another match's variable compiles: ${installation.ok ? "" : installation.error.message}`
	)
	assert.ok(
		Arr.every(installation.value.laws.rules, (r) => r.rule.kind !== "whole"),
		"the containment is judged by its probes"
	)
	note(c.term)
	note(`over ${c.relations} relations`)
}
