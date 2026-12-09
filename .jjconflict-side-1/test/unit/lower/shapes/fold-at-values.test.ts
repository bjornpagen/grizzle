/**
 * A fold every reader of a workload's read reads at a value of a grouping column is read where it stands at each
 * (lower/shapes/share/keys.ts KeyAnalysis readsAtValues, keyPlan atValues, share/keyed.ts StatementKeys atValues), so
 * PostgreSQL moves each reader's value below the grouping, where two readers made it one MATERIALIZED CTE of the whole
 * fold, filtered beside: edullm's learning-commons crosswalk reader, a rule at the asked state and one at the asked hub
 * over one fold of every pair of supports, folded all 28,271 pairs for each call (7,986 and 9,235 ms, where inline each
 * read 545 to 632 and 5.8 ms; D11's reader median 66 ms against 13,092). Their values, at columns no key set over one
 * set of columns holds, are arms the CTE would compute each apart, as each read inline does, and materialize besides.
 * And a fold read at its aggregate's value, which another relation's column binds, is computed whole, keyed on its
 * grouping columns alone (share/keys.ts computedAt), where keys at its count were keys keyedGroup refuses, an internal
 * compiler error.
 *
 * The box, exhausted: a read of the pairs of ends with their counts of supporting components, by one rule at the asked
 * state, or by two, one at the asked state and one at the asked hub; and a read of the pairs whose count is an ask's,
 * by one rule at the ask a parameter names, or by two, each at its own.
 *
 * Oracle: specification, Supports read once per rule, at the asked end itself: no CTE of the fold, whole or at its
 * keys; and the read at an ask's count lowered, the fold grouping Supports whole wherever it reads it.
 *
 * Features: two rules, a state's and a hub's; one rule, a state's; one ask's count; two asks' counts.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type Asked,
	askedGen,
	askedSqlOf,
	boxGen,
	optimizedOf,
	type Rules,
	scansAtTheEnd,
	supportScans,
	wholeGroupings
} from "#test/unit/lower/shapes/fold-at-values.fixtures.ts"

/** A fold every reader reads at a value of a grouping column is read inline at each, never in a CTE. */
export const aFoldEveryReaderReadsAtAValueOfAGroupingColumnIsReadInlineAtEachNeverInACte =
	property.exhaust(finite(boxGen), {
		needs: {},
		situations: ["two rules, a state's and a hub's", "one rule, a state's"],
		check: (_, k: Case<Rules>) => (box) =>
			Effect.sync(() => {
				k.note(box.rules)
				const sql = optimizedOf(box)
				assert.equal(
					supportScans(sql),
					box.rules === "one rule, a state's" ? 1 : 2,
					`${box.rules}: Supports read once in each rule\n${sql}`
				)
				assert.equal(
					scansAtTheEnd(sql),
					supportScans(sql),
					`${box.rules}: each rule reads the fold inline at its end, no CTE holds it\n${sql}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "Supports read once in each rule that reads the fold, at the asked end itself: no CTE of the fold, whole or at its keys"
		},
		box: "a read of the pairs of ends with their counts of supports, by one rule at the asked state or by two, at the asked state and at the asked hub",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					'\t\tif (!reads.every((read) => read.kind === "keys" && read.sources.every(atValues))) {\n',
				replacement: "\t\tif (reads.length >= 0) {\n",
				why: "A fold two rules read at their values is MATERIALIZED for the statement (rule 5, sharedExpensive) at its key set, an arm of each rule's value: one CTE of the fold at each value apart, LATERAL to a CTE of the value, united, each rule's value applied again beside it, Supports read at no parameter."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keyed.ts",
				original: "\t\t\tclasses.getOrInsertComputed(decision.copies, () => []).push(node)\n",
				replacement: "\t\t\tclasses.getOrInsertComputed(node.id, () => []).push(node)\n",
				why: "Each rule's copy of the fold is keyed apart, though the policy decided one CTE for the two (cte-policy copyClasses): no key set holds both rules' values, so the class's one CTE is the whole fold, every pair of supports."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					'\t\t\t\t(at === "values" && defined(order[i], "a sub-query\'s order").keys.kind !== "keys")\n',
				replacement:
					'\t\t\t\t(at === "values" && defined(order[i], "a sub-query\'s order").keys.kind === "whole")\n',
				why: "Reads at values no key set over one set of columns holds are MATERIALIZED at their arms (keyPlan atValues): the two rules' values, the state's and the hub's, are an arm each, so the fold is one CTE computed at each arm, each rule reading the union beside at its value again, where inline each rule reads Supports at its own."
			}
		]
	})

/**
 * A fold read at its aggregate's value, which another relation's column binds, is computed whole: a group's aggregate
 * is known only once the group is whole, and its reads restrict no column it groups by, so its key set is on its
 * grouping columns alone, none (share/keys.ts computedAt), where keys at its count restricted no group and keyedGroup
 * refused them, an internal compiler error of the lowering.
 */
export const aFoldReadAtItsAggregatesValueAnotherRelationBindsIsComputedWhole = property.exhaust(
	finite(askedGen),
	{
		needs: {},
		situations: ["one ask's count", "two asks' counts"],
		check: (_, k: Case<Asked>) => (asked) =>
			Effect.sync(() => {
				k.note(asked)
				const sql = askedSqlOf(asked)
				assert.ok(
					supportScans(sql) > 0 && wholeGroupings(sql) === supportScans(sql),
					`${asked}: the fold groups Supports whole wherever it reads it\n${sql}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the read lowers, and the fold groups Supports whole wherever it reads it"
		},
		box: "a read of the pairs of ends whose count of supports is an ask's, by one rule at the ask a parameter names or by two, each at its own",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: '\t\t: node.kind === "Group"\n',
				replacement: "\t\t: false\n",
				why: "A fold is computed at keys on its aggregate (share/keys.ts computedAt): the fold read at an ask's count is lowered at keys of its count, which keyedGroup refuses, an internal compiler error."
			}
		]
	}
)
