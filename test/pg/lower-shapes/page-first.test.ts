/**
 * A page whose FROM states a guard's rows before the read its order orders, metis's analytics_students.directory (the
 * admin's claims, then Learner, each tested for a student role, by learner), walks that read's index in every window,
 * from the first row, past an anchor, from the last row and before an anchor alike: the binding leads the level with the
 * entry its ORDER BY orders, past a cross product of rows it never meets but whole (sql/bind.ts `orderedLead`), and a
 * derived table that leads so walks the order itself (`walkedInOrder`), so the window's LIMIT stops the walk once k rows
 * are out. Before, the order intent went to the level's first entry, the guard's claims: the first and last windows read
 * every learner by a SEQ_SCAN and sorted them, and the anchored ones ranged Learner's key from the anchor to its end
 * and sorted that, O(n) a window where the walk is O(k log n) (metis ANALYTICS-W-READERS, grizzle 4e793dde).
 *
 * On PostgreSQL 19, 3,000 learners, nine in ten students (page-first.fixtures.ts); each window of twenty, read as a
 * served Db reads it, under the advice its served record ships and under none (an installation whose planAdvice is
 * "absent", PlanetScale's).
 *
 * Oracle: a specification: the window's students computed from the load's formula; under advice the plan laws over
 * every window's statement; and the window's plan reads Learner by Index Only Scans of its key alone, at most the
 * entries the walk from the window's start passes to its last student.
 *
 * Features: each window, each advice mode.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type FirstFeature,
	firstGen,
	firstTemplate,
	runFirst
} from "#test/pg/lower-shapes/page-first.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Every window of a page whose guard's rows lead its FROM walks the ordered read's index and stops at its size. */
export const everyWindowOfAGuardedPageWalksItsOrdersIndex = property.exhaust(finite(firstGen), {
	box: "each window, under advice and under none",
	needs: { stored: Substrate.rolledBack(firstTemplate) },
	situations: [
		"the first window",
		"the after window",
		"the last window",
		"the before window",
		"advised",
		"unadvised"
	] satisfies ReadonlyArray<Reached<FirstFeature>>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const clone = yield* stored
				yield* runFirst(clone.value.installed, clone, drawn, c)
			}),
	oracle: {
		kind: "specification",
		name: "the window's students from the load's formula; the plan laws under advice; Learner read by Index Only Scans of its key, at most the entries the walk to the window's last student passes"
	},
	kept: [
		{
			token: ReplayToken(
				"test/pg/lower-shapes/page-first.test.ts#everyWindowOfAGuardedPageWalksItsOrdersIndex:-:0.0"
			),
			reason:
				"metis's analytics_students.directory, its first window under advice (ANALYTICS-W-READERS directory-first.sql, grizzle 4e793dde): the advice gave Learner SEQ_SCAN(learner) beside the guard's claims leading the level, top-k sorted, 3,000 entries read where the walk to the window's last student passes 22",
			since: "2026-12-13"
		}
	],
	kills: [
		{
			file: "packages/engine/src/sql/bind.ts",
			original:
				"\t\tconst out = order === undefined ? [...entries] : [...orderedLead(entries, where, order)]\n",
			replacement: "\t\tconst out = [...entries]\n",
			why: "The guard's claims lead the level and take its order intent: the first and last windows read every learner by a Seq Scan and sort them, the anchored ones range from the anchor to the end and sort."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\t\t\torder === undefined ? query : walkedInOrder(query, written, order)\n",
			replacement: "\t\t\tquery\n",
			why: "Learner's derived table leads but states no order of its own: its read is whole, or a range to the end, and the level sorts it."
		}
	]
})
