/** What the property of navigation-stored-keys.test.ts reads: its box, each case's fold and how navigation reads it. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Navigation } from "#compiler/analysis/theory/navigate.ts"
import { buildTheory } from "#compiler/analysis/theory/theory.ts"
import type { InferredRule } from "#compiler/ir/desc.ts"
import { queryInput } from "#compiler/program/input.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { checking } from "#test/support/policy.ts"

/**
 * Where the fold's starts are held: Part, an ordinary relation keyed by (number, start), or Start, a stored derived
 * relation of Part's starts of a positive size, its table keyed by its whole heading (number, start), its proven key,
 * stored since Part sits in a unit of each number sealed at founding (analysis/derived/storage.ts).
 */
type Over = "an ordinary relation" | "a stored derived relation"

/** The fold: each start's greatest start below it, qti-pie's prior part, or its least start above it. */
type Fold = "the greatest below" | "the least above"

interface FoldCase {
	readonly over: Over
	readonly fold: Fold
}

export const foldGen: Gen<FoldCase> = (s) => ({
	over: s.draw(element<Over>(["an ordinary relation", "a stored derived relation"])),
	fold: s.draw(element<Fold>(["the greatest below", "the least above"]))
})

export type Reached = `${Fold} over ${Over}`

const Part = relation("Part", { number: int4, start: int4, size: int4 }, ["number", "start"])

const Base = schema("StoredKeysBase", [Part], [unit.sealed("Book", { number: int4 }, "keyed")])

/** Part's starts of a positive size: no copy of Part's key (storage.ts copiedRelation), so stored. */
const Start = derived(
	"Start",
	query(Base).rule((r) => {
		const { number, start, size } = v(Part, "part")
		return r.match(Part, { number, start, size }).where(Logic.gt(size, 0)).find({ number, start })
	})
)

const StoredKeys = schema.extend([Base], "StoredKeys", [Start], [])

const checked = checking(StoredKeys)

/** The schema's region facts, which a navigation orders and descends by (analysis/theory/unit.ts RegionFacts `keys`). */
const facts = succeeded(buildTheory(checked)).regionFacts

/**
 * The case's fold over its relation R at a number: each start s of R with the greatest start of R below it or the least
 * above it, a fold of the last field of R's key whose other field, the number, the start's own match binds.
 */
const foldRuleOf = (c: FoldCase): InferredRule => {
	const desc = succeeded(queryInput(foldQueries[c.over][c.fold])).desc
	return desc.stage.kind === "rules"
		? desc.stage.arms[0]
		: assert.fail("a fold of one rule is one rules stage")
}

/** Each case's fold, by its relation and its fold. */
const foldQueries = {
	"an ordinary relation": {
		"the greatest below": query(StoredKeys).rule((r) => {
			const { number, start } = v(Part, "at")
			const { start: other } = v(Part, "other")
			return r
				.match(Part, { number, start })
				.match(Part, { number, start: other })
				.where(Logic.lt(other, start))
				.find({ number, start, nearest: r.max(other) })
		}),
		"the least above": query(StoredKeys).rule((r) => {
			const { number, start } = v(Part, "at")
			const { start: other } = v(Part, "other")
			return r
				.match(Part, { number, start })
				.match(Part, { number, start: other })
				.where(Logic.gt(other, start))
				.find({ number, start, nearest: r.min(other) })
		})
	},
	"a stored derived relation": {
		"the greatest below": query(StoredKeys).rule((r) => {
			const { number, start } = v(Start, "at")
			const { start: other } = v(Start, "other")
			return r
				.match(Start, { number, start })
				.match(Start, { number, start: other })
				.where(Logic.lt(other, start))
				.find({ number, start, nearest: r.max(other) })
		}),
		"the least above": query(StoredKeys).rule((r) => {
			const { number, start } = v(Start, "at")
			const { start: other } = v(Start, "other")
			return r
				.match(Start, { number, start })
				.match(Start, { number, start: other })
				.where(Logic.gt(other, start))
				.find({ number, start, nearest: r.min(other) })
		})
	}
} as const

/**
 * Judges case `c`: its relation is stored where the case says, the region facts hold its key, and navigation reads its
 * fold by one descent of that key past each start (Navigation `successorFold`).
 */
export const judgedFold = (c: FoldCase, note: (r: Reached) => void): void => {
	const name = c.over === "an ordinary relation" ? "Part" : "Start"
	assert.equal(
		checked.holding("Start")?.kind,
		"stored",
		"Start is stored, its unit sealed at founding"
	)
	assert.deepEqual(
		facts.keys.get(name),
		[["number", "start"]],
		`the region facts hold ${name}'s key (number, start)`
	)
	assert.ok(
		new Navigation(facts).successorFold(foldRuleOf(c)),
		`${c.fold} over ${name} is read by one descent of its key past each start`
	)
	note(`${c.fold} over ${c.over}`)
}
