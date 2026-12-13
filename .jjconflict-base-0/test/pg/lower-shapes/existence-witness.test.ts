/**
 * An existence test reads its right side at its left side's keys where that side holds a set, a join of two sources or
 * a fold, and its join columns restrict every relation it reads (lower/optimize/cte-policy rightAtLeft `keys`,
 * lower/conservative/semi-join/exists.ts atLeftKeys): the left side held once, the right side held once at the DISTINCT
 * keys the left side's rows hold of its join columns, and the test a NOT EXISTS between the two sets, so a test reads
 * the right side's relations at the left side's keys alone, never the whole of them. In a bare NOT EXISTS, a fold was
 * a grouped derived table PostgreSQL never restricted by the test's keys, so it folded every group the store holds for
 * each read (rule-aggregate's probe of a GROUP BY of Attempt, 980 rows read where 2 were expected); the binding now
 * pushes the test's key into it (sql/bind.ts Binder derivedEntry), its NOT EXISTS then a subplan run for each asked
 * key (Binder `#anti`); and a right side of several sources is pulled up into the anti-join, whose parameterizations of
 * every subset of its relations PostgreSQL plans (edullm's ledger grade write: 17 s for one test, past 8.5 minutes for
 * the statement).
 *
 * On PostgreSQL 19, over a store of 2,000 to 4,000 keys of one to four facts each, two to six asked keys: the asked keys
 * no fact of the right side matches, the right side a join of two stores by the key, a fold by the key, or a fold whose
 * count the test binds, every table in each pg_class state (test/support/advice.ts PgClassState), the read as a served
 * Db of the full world runs it, under the advice it carries.
 *
 * Oracle: the host's keys, and a bound: the read's scans of the store read at most the facts at the asked keys, and one
 * more for each witness's probe of a key it does not hold, where the right side is read at the left side's keys; and
 * the whole fold once, never once per asked key, where the test binds the fold's count, which restricts no relation it
 * reads; and the plan laws over the read's flight (test/support/advice.ts servedRun).
 *
 * Features: each shape; every table in each pg_class state.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	existenceWitnessTemplate,
	runWitness,
	type WitnessFeature,
	witnessGen
} from "#test/pg/lower-shapes/existence-witness.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A read that tests a join or a fold by the test's keys reads the store at the asked keys alone, whatever the store
 * holds beside them.
 *
 * Its budget, measured again at its kill's change (lane S-PUSH):
 *
 * @limitKind measured
 * @owner test/pg/lower-shapes/existence-witness.test.ts, this property's search
 * @unit cases of the rotating stream; the floor stream runs a quarter of them, rounded up
 * @scope one search of this property in one run; the steered phase's cases, its cap, run only while a required
 *   situation is pending
 * @evidence `TEST_SEED=2219874524 node_modules/.bin/toolchain-test kills test/pg/lower-shapes/existence-witness.test.ts
 *   test/pg/lower-shapes/row-sites.test.ts test/pg/lower-shapes/per-row-exists.test.ts` at this budget, its kill's
 *   verdict printed with where its witnesses went red (judgedLine with the red's headline, a local print), in
 *   ~/.cache/grizzle/S-PUSH-tmp/x-kills.log; the budget first measured by lane CULL-COMPUTE's cull against its kill
 *   then, of cte-policy rightAtLeft, in ~/.cache/grizzle-release/CULL-COMPUTE/kills-existence-witness.log
 * @observed 2026-12-08, 19:45 to 19:50 UTC
 * @environment metis-box, Ubuntu 26.04.1 on arm64, 64 cores and 494 GiB at load 31 to 34; PostgreSQL 19.0; Node
 *   26.13.1; grizzle at 5be7fcab with lane S-PUSH's change, vendor/toolchain at 24178bf
 * @workload its kill applied alone and judged on the property's witnesses: its kept case, its floor stream and its
 *   steered phase, which no run seed moves
 * @result its kill went red on its kept case, the fold by its count over 2,000 keys (Law 3)
 * @decision 1, the least a generative search draws: its kept case, which every budget replays, holds its kill's red; no
 *   headroom: a kill its witnesses stop killing fails the kill gate, which measures it again
 * @revalidate a change of its space, situations, kept cases or kill, of its label (the floor stream's seed), or of the
 *   runner's floor rule
 */
export const aReadThatTestsAJoinOrAFoldByTheTestsKeysReadsTheStoreAtTheAskedKeysAloneWhateverTheStoreHoldsBesideThem =
	property.explore(witnessGen, {
		needs: { stored: Substrate.rolledBack(existenceWitnessTemplate) },
		situations: [
			"the join by the key",
			"the fold by the key",
			"the fold by its count",
			...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
		] satisfies ReadonlyArray<WitnessFeature>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.flatMap(stored, (clone) => runWitness(clone, drawn, c)),
		oracle: {
			kind: "universal",
			name: "the host's asked keys the right side does not match, and bound: the read's scans of the store read at most the facts at the asked keys where the right side is read at the left side's keys, and the whole fold once where its count is bound"
		},
		budget: { floor: 1, steered: 200 },
		kept: [
			{
				token: ReplayToken(
					"test/pg/lower-shapes/existence-witness.test.ts#aReadThatTestsAJoinOrAFoldByTheTestsKeysReadsTheStoreAtTheAskedKeysAloneWhateverTheStoreHoldsBesideThem:ee.1:2.0.0.0.0"
				),
				reason:
					"the fold by its count over 2,000 keys of one fact each, two of them asked, every table never vacuumed: once rule 5b no longer held the fold the NOT EXISTS tests as a CTE of the statement, the binding pushed the test's k1 into the fold (sql/bind.ts Binder derivedEntry), whose FROM then read the asked row, a subplan PostgreSQL runs for each asked key, while the level's advice joined the fold by a hash, JOIN_ORDER(\"ASKED\" r2) HASH_JOIN(r2) matched in none of its statements (Law 3)",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t![...namedBy((t) => t.fromItems(body.from)).keys()].some((a) => seen.has(a))\n",
				replacement: "\t\t\ttrue\n",
				why: "A NOT EXISTS of the form PostgreSQL makes an anti join is one of its level whatever its FROM reads, as before: the fold by its count, the test's key pushed into it, is a subplan PostgreSQL runs for each asked key, while the level's advice joins it by a hash, which matches in none of its statements (Law 3)."
			}
		]
	})
