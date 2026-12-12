/**
 * An existence test over a left side no value bounds, a listing of one kind's every key, reads its right side as a set:
 * one pass of each side and a window over the union of the left rows and the right side's DISTINCT tuples, never a probe
 * per left row.
 * qti-pie's Timeback `metadata.orgId~` and `metadata.authorId~` over QTI-service's 1.35M tests probed MetadataString
 * once per key its page walked (lower/conservative/semi-join/exists.ts, a fenced EXISTS per row): a pattern few keys
 * met walked every key, 24 s at 1.35M, 18 us a key; as a set test 1.5-3.0 s in every pg_class state (cte-policy
 * rightAtLeft `set`, semi-join/exists.ts setTest).
 *
 * On PostgreSQL 19, 3,000 keys, every table in each pg_class state (test/support/advice.ts PgClassState), a semi-join,
 * an anti-join and a mark join, a pattern that meets none, a few or every key holding an org, the listing's first
 * window read as the reader serves it, its plan with no advice in force.
 *
 * Oracle: the window's keys, the first ten the test lists, newest first; a WindowAgg in its plan, no Nested Loop, and no
 * node run more often than the strings the pattern meets, whatever the statistics state.
 *
 * Features: every table in each pg_class state; each test; each selectivity.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	listedGen,
	type MetaBulkFeature,
	metaBulkTemplate,
	runMetaBulk
} from "#test/pg/lower-shapes/meta-bulk.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A listing of every key of a kind tests its keys by a set test, whatever its tables' statistics.
 *
 * Its budget is the runner's: an exhaustive property over its 45 cases.
 */
export const aListingOfEveryKeyTestsItsKeysAsASet = property.exhaust(finite(listedGen), {
	needs: { stored: Substrate.rolledBack(metaBulkTemplate) },
	situations: [
		...Arr.map(pgClassStates, (s) => `with every table ${s}` as const),
		"a semi test",
		"a anti test",
		"a mark test",
		"a pattern meeting none",
		"a pattern meeting few",
		"a pattern meeting every"
	] satisfies ReadonlyArray<MetaBulkFeature>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.flatMap(stored, (clone) => runMetaBulk(clone.value.installed, clone, drawn, c)),
	oracle: {
		kind: "universal",
		name: "the first keys the test lists, newest first; a window over both sides, no nested loop, no node run more than the matched strings, in every pg_class state"
	},
	box: "3,000 keys, every 4th with an org, every 6th with an author, every key a note and a stale org: qti-pie Timeback's metadata.orgId~ shape (QTI-service, 24 s a page at 1.35M tests as a probe per key) in every state",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
			original: "\tif (whole !== undefined && isNonEmpty(whole) && rowsUnbounded(node)) {\n",
			replacement:
				"\tif (whole !== undefined && isNonEmpty(whole) && rowsUnbounded(node) && whole.length < 0) {\n",
			why: "No set test: the listing probes Meta once per key its window walks, a SubPlan run per key."
		}
	]
})
