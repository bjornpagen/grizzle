/** What rule-parts.test.ts reads: its space, its schemas, and the judge's parts each compiles. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import type { FixtureSchema } from "#test/support/compile.ts"
import { judgedStatementsOf, judgePartsOf } from "#test/support/judge.ts"
import { owning } from "#test/support/policy.ts"

/**
 * One case: `rules` containments over relations apart, each of a learner's rows in the union of two relations at the
 * learner and key (`Held`), so each is probed from the rows its source gains and the rows each of its target's
 * relations loses, every relation mutable in the learner's unit, no sealed one.
 */
interface Rules {
	readonly rules: 1 | 2 | 3
}

export const rulesGen: Gen<Rules> = (s) => ({ rules: s.draw(element<Rules["rules"]>([1, 2, 3])) })

export type Reached = "one rule" | "two rules apart" | "three rules apart"

const row = { learner: int4, k: int4, x: int4 } as const
const keyed = ["learner", "k"] as const
const From0 = relation("From0", row, keyed)
const To0 = relation("To0", row, keyed)
const Also0 = relation("Also0", row, keyed)
const From1 = relation("From1", row, keyed)
const To1 = relation("To1", row, keyed)
const Also1 = relation("Also1", row, keyed)
const From2 = relation("From2", row, keyed)
const To2 = relation("To2", row, keyed)
const Also2 = relation("Also2", row, keyed)
const all = [From0, To0, Also0, From1, To1, Also1, From2, To2, Also2] as const
const Base = schema("rule_parts", all, [
	...Arr.map(all, (r) => mutable(r)),
	unit("Learner", { learner: int4 }, "keyed")
])

const Held0 = derived(
	"Held0",
	query(Base)
		.rule((r) => {
			const { learner, k } = v(To0, "to")
			return r.match(To0, { learner, k }).find({ learner, k })
		})
		.rule((r) => {
			const { learner, k } = v(Also0, "also")
			return r.match(Also0, { learner, k }).find({ learner, k })
		})
)
const rule0 = contained(on(From0, "learner", "k"), on(Held0, "learner", "k"))

const Held1 = derived(
	"Held1",
	query(Base)
		.rule((r) => {
			const { learner, k } = v(To1, "to")
			return r.match(To1, { learner, k }).find({ learner, k })
		})
		.rule((r) => {
			const { learner, k } = v(Also1, "also")
			return r.match(Also1, { learner, k }).find({ learner, k })
		})
)
const rule1 = contained(on(From1, "learner", "k"), on(Held1, "learner", "k"))

const Held2 = derived(
	"Held2",
	query(Base)
		.rule((r) => {
			const { learner, k } = v(To2, "to")
			return r.match(To2, { learner, k }).find({ learner, k })
		})
		.rule((r) => {
			const { learner, k } = v(Also2, "also")
			return r.match(Also2, { learner, k }).find({ learner, k })
		})
)
const rule2 = contained(on(From2, "learner", "k"), on(Held2, "learner", "k"))

/** The case's schema: its first `rules` rules, each with its target. */
const schemaOf = (c: Rules): FixtureSchema =>
	c.rules === 1
		? schema.extend([Base], "rule_parts_1", [Held0], [rule0])
		: c.rules === 2
			? schema.extend([Base], "rule_parts_1", [Held0, Held1], [rule0, rule1])
			: schema.extend([Base], "rule_parts_1", [Held0, Held1, Held2], [rule0, rule1, rule2])

/**
 * Judges case `c`: the judge holds one part a rule, the class of its probes, however many relations it reads, never one
 * a relation side its probes read.
 */
export const partsPerRule = (c: Rules, note: (r: Reached) => void): void => {
	const owned = owning(schemaOf(c))
	const installation = succeeded(fixtureInstallation(owned, installOptions(owned, "pinned")))
	note(c.rules === 1 ? "one rule" : c.rules === 2 ? "two rules apart" : "three rules apart")
	assert.equal(
		judgePartsOf(installation).length,
		c.rules,
		`${Formatter.format(c)}: one part a rule, its probes of its source's gains and its target's relations' losses in it`
	)
}

/**
 * The statements each rule's block runs where a write touches every side its arms read (`armsPerRule`): one per arm,
 * its source's gains and each of its target's relations' losses, by the rule's name.
 */
export const armsPerRule = (c: Rules): ReadonlyArray<number> => {
	const owned = owning(schemaOf(c))
	const installation = succeeded(fixtureInstallation(owned, installOptions(owned, "pinned")))
	const statements = judgedStatementsOf(installation)
	return Arr.map(
		Arr.dedupe(Arr.map(statements, (s) => s.rule)),
		(rule) => Arr.filter(statements, (s) => s.rule === rule).length
	)
}
