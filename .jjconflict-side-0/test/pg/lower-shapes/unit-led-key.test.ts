/**
 * A read that binds a stored relation's unit key reads one unit's rows by a prefix of its table's primary key, which
 * leads with its unit (cte-policy indexedKeys), so a semi-join whose right side the statement's values restrict drives it
 * at that key (cte-policy semiJoinDriven, keyPrefixBound). A stored derivation's declared key is what its definition
 * proves, its table keyed under its unit before it: Timeback's LiveQuestionFeedback, keyed (identifier, ordinal) and
 * stored under its question, was bound by no declared-key prefix at the question, so feedbackQuestionOf's count of a
 * question's live feedback read every stored row of it, each tested in an EXISTS against the call's question, a scan
 * of every question's feedback per call (qti-pie 926e7ddb, found by lane CTE-DISTINCT-CORR's missed-index measure of
 * per-row CTE reads).
 *
 * On PostgreSQL 19, 200 to 600 questions of one to four live feedback each, every table in each pg_class state
 * (test/support/advice.ts PgClassState), the read as a served Db of the full world runs it, under its carried advice and
 * with none in force.
 *
 * Oracle: the question and its live count; and a bound on the advised plan, and on the unadvised one at scale: the rows
 * the plan's nodes touch over their loops at most the question's own feedback and two for each node, however many
 * questions the store holds.
 *
 * Features: every table in each pg_class state.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	feedbacksGen,
	runQuestionOf,
	type UnitLedKeyFeature,
	unitLedKeyTemplate
} from "#test/pg/lower-shapes/unit-led-key.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A question's live feedback is read at the question by its table's unit-led key, its rows the question's alone.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aReadAtAUnitKeyReadsOneUnitsRowsByItsTablesKey = property.explore(feedbacksGen, {
	needs: { stored: Substrate.rolledBack(unitLedKeyTemplate) },
	situations: Arr.map(
		pgClassStates,
		(s) => `with every table ${s}` as const
	) satisfies ReadonlyArray<UnitLedKeyFeature>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.flatMap(stored, (clone) => runQuestionOf(clone, drawn, c)),
	oracle: {
		kind: "universal",
		name: "the question and its live count, and bound: the rows the plan's nodes touch at most the question's feedback and two for each node"
	},
	budget: { floor: 1, steered: 40 },
	kept: [
		{
			token: ReplayToken(
				"test/pg/lower-shapes/unit-led-key.test.ts#aReadAtAUnitKeyReadsOneUnitsRowsByItsTablesKey:-:2.0.1"
			),
			reason:
				"Timeback's feedbackQuestionOf, every table analyzed: LiveQuestionFeedback, stored under its question and keyed (identifier, ordinal), read whole with an EXISTS per row against the call's question (qti-pie 926e7ddb at grizzle 49eb4cb9)",
			since: "2026-12-12"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/unit-led-key.test.ts#aReadAtAUnitKeyReadsOneUnitsRowsByItsTablesKey:-:4.0.1"
			),
			reason: "Timeback's feedbackQuestionOf, every table counted large",
			since: "2026-12-12"
		}
	],
	kills: [
		{
			file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
			original: "\tindexedKeys(base).map((k) => keyHold(k, held))\n",
			replacement: "\t[base.primaryKey, ...base.keys].map((k) => keyHold(k, held))\n",
			why: "A read binding a stored derivation's unit key binds no declared-key prefix again: the question's live feedback is read whole, each row tested against the call's question."
		}
	]
})
