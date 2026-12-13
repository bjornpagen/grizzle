/**
 * A membership whose items a `<>` of its column excludes reads only the items the `<>` keeps, its column bound once by
 * its index condition and read in no filter beside it. Group 1's marks at 1, 2 or 3 but 2 read `x IN (1, 3)`, and at 1
 * or 2 but 1 read `x = 2` (sql/bind.ts gatedBinding, dropsItem). The binding once gave a `<>` up wherever one item of the
 * membership folded it false, so the read was `x IN (1, 2, 3)` beside a filter `x <> 2`, x read in the index condition
 * and again in the filter at each mark the index found (the plan laws' Law 2; serving's kept case of
 * `Logic.in(v0, [min, max])` beside `Logic.ne(v0, min)`).
 *
 * On PostgreSQL 19, over 1 to 400 groups of five marks, every table in each pg_class state (test/support/advice.ts
 * PgClassState), each program as a served Db of the full world runs it, under the advice it carries.
 *
 * Oracle: the host's marks of group 1 the conditions keep, and the plan laws over the read's flight
 * (test/support/advice.ts servedRun).
 *
 * Features: two items kept and one item kept; every table in each pg_class state.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type ExcludedMemberFeature,
	excludedMemberTemplate,
	markedGen,
	runMarked
} from "#test/pg/lower-shapes/excluded-member.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A membership reads only the items a `<>` of its column keeps, its column read in no filter beside it. */
export const aMembershipReadsOnlyTheItemsItsColumnsExclusionKeeps = property.explore(markedGen, {
	needs: { stored: Substrate.rolledBack(excludedMemberTemplate) },
	situations: [
		"two items kept",
		"one item kept",
		...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
	] satisfies ReadonlyArray<ExcludedMemberFeature>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.flatMap(stored, (clone) => runMarked(clone, drawn, c)),
	oracle: {
		kind: "universal",
		name: "the host's marks of group 1 the conditions keep, and the plan laws"
	},
	budget: { floor: 2, steered: 30 },
	kept: [
		{
			token: ReplayToken(
				"test/pg/lower-shapes/excluded-member.test.ts#aMembershipReadsOnlyTheItemsItsColumnsExclusionKeeps:7f.0:0.0.0"
			),
			reason:
				"One group, `x IN (1, 2, 3) AND x <> 2`, every table never vacuumed: x was bound in the Index Only Scan's condition and read again in its filter `x <> 2` (the plan laws' Law 2), red at main f3a7f384",
			since: "2026-12-11"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/excluded-member.test.ts#aMembershipReadsOnlyTheItemsItsColumnsExclusionKeeps:7f.0:0.1.0"
			),
			reason:
				"One group, `x IN (1, 2) AND x <> 1`, every table never vacuumed: x was bound in the Index Only Scan's condition and read again in its filter `x <> 1` (Law 2), red at main f3a7f384",
			since: "2026-12-11"
		}
	],
	kills: [
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\treturn f === false || f === null\n",
			replacement: "\treturn false\n",
			why: "A membership whose item a `<>` folds false gives the `<>` up: x is read in the index condition and again in a filter `x <> 2` at each mark the index finds."
		}
	]
})
