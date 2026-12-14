/**
 * A sealed unit's stored relations equal their definitions after every COMMIT however many times the judge ran in the
 * founding transaction: a run reads only the rows written since the run before it, so a later run at a unit an earlier
 * one read keeps it by the unit form, its stale rows removed and its rows derived again from every row the unit holds,
 * never by the founded form, an INSERT alone over its own deltas and run only where they meet its rules' needs
 * (analysis/theory/unit.ts FoundedForm; physical/ddl/seal.ts FoundingProbes, each run marking the founding rows of the
 * keys it read). On PostgreSQL 19, over founding-runs.fixtures.ts: a document's items and rare marks sealed in the
 * document, Joined (a join needing both) and Lone (the items no mark negates), each stored.
 *
 * Each case runs one to three founding transactions, each of its own document, each a drawn sequence of inserts and
 * checkpoints (SET CONSTRAINTS ALL IMMEDIATE then DEFERRED, the judge run before COMMIT).
 *
 * Oracle: PostgreSQL's, each stored relation's rows and its definition's in one read-only snapshot after each COMMIT,
 * the definition evaluated by the conservative lowering (oracle/harness.ts).
 *
 * Features: a fact joined after a checkpoint (the founded form's needs over the later run's deltas alone skipped it), a
 * fact withdrawn after one (its INSERT alone kept it), and a founding with no checkpoint.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type FoundingRunsFeature,
	foundingRunsGen,
	foundingRunsRun,
	foundingRunsTemplate
} from "#test/pg/derived/founding-runs.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A founding transaction judged more than once leaves its stored relations equal to their definitions. */
export const aSealedUnitsStoredRelationsEqualTheirDefinitionsHoweverOftenItsFoundingTransactionIsJudged =
	property.explore(foundingRunsGen, {
		needs: { founding: Substrate.fresh(foundingRunsTemplate) },
		situations: [
			"a fact joined after a checkpoint",
			"a fact withdrawn after a checkpoint",
			"a founding with no checkpoint"
		] satisfies ReadonlyArray<Reached<FoundingRunsFeature>>,
		check:
			({ founding }, c: Case<FoundingRunsFeature>) =>
			(transactions) =>
				founding.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							foundingRunsRun(taken.value, transactions, c),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped
				),
		oracle: {
			kind: "postgresql",
			name: "each stored relation's rows and its definition's, evaluated by the conservative lowering, in one read-only snapshot after each COMMIT"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/derived/founding-runs.test.ts#aSealedUnitsStoredRelationsEqualTheirDefinitionsHoweverOftenItsFoundingTransactionIsJudged:7.0:1.3.1.1.2.0.1"
				),
				reason:
					"red at main ace582a7: a rare mark inserted, a checkpoint, then its item: the checkpoint's run cleared the founding deltas, so the later run's founded upkeep, gated by its needs over that run's deltas alone, kept Joined empty where it holds (2,1)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/seal.ts",
				original: "\t\t\t\t\t\t\t\t\t{ column: judgedColumn, value: plVar(runParam) }\n",
				replacement: "\t\t\t\t\t\t\t\t\t{ column: judgedColumn, value: marks.unjudged }\n",
				why: "A run marks the keys it read unjudged again, so a later run of the founding transaction finds them fresh and keeps them by the founded form, its INSERT alone over the later rows' deltas: Lone keeps the item a later mark withdrew, and Joined lacks the pair whose item an earlier run read."
			}
		]
	})
