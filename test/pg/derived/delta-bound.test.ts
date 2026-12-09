/**
 * A derived relation whose unit, the learner, bounds no upkeep is stored by its delta form (analysis/derived/storage.ts
 * boundOf, analysis/theory/upkeep.ts deltaBoundOf): on PostgreSQL 19, over DeltaBound (delta-bound.fixtures.ts), a
 * package's test, items and controls in a unit sealed at founding, and each learner's sittings, item sessions, response
 * snapshots, candidate sessions, suspensions, ends, attempts, processings, assertions and enrolment in the learner's unit,
 * keyed by the learner and then apart; ledger's TestSnapshot, SessionSnapshot over its query imported, read by
 * TestSnapshot's name, ItemSessionControl over the package's controls read by reference, and SettledSitting over its two
 * negated imports with its learner's number, a field its head computes, each stored by its checked delta form; and each
 * enrolled learner's snapshots, the enrolment matched first, stored as monotone over closed relations.
 *
 * Exactness: a drawn sequence of transactions as the owner's direct SQL, each an insert of one row of a learner, every
 * relation closed, or a migration's data step removing a snapshot, a suspension, an enrolment or a processing; after
 * each COMMIT every stored relation's table holds exactly its definition's rows over the host's model. A served insert
 * gains each fact read from the rows it wrote outward and withdraws each fact a negated row's insert removes, read at the
 * fact and checked there; a data step's removal, which no capture
 * records, is followed by its bracket's re-check, which makes each stored relation over a closed relation its
 * definition's rows again (physical/ddl/recheck.ts). The oracle is the model: each definition read over the host's rows.
 *
 * The bound: the judge's work at COMMIT of each of learner 1's served writes at its measured sittings, a snapshot, a
 * suspension of a candidate session, an end, an item session, an attempt in an ended sitting and in an open one, and a
 * processing of a pending attempt, reads the rows it wrote, each stored relation beneath it at the keys they bind by
 * an index of its own (physical/ddl/rules.ts programRequests), and each fact it withdraws at the fact, however many
 * other learners and other sittings of the learner stand: a
 * suspension or an end withdraws the sitting's open snapshots, read from TestSnapshot's table at (child, stage), never
 * the learner's every snapshot (analysis/theory/query.ts lostFacts). A data step's removal is no write the judge reads:
 * no capture records a closed relation's removed rows, and its bracket's re-check, a whole read, makes each stored
 * relation its definition's rows again (physical/ddl/recheck.ts), which exactness holds. Each case stands none or 2,048 other
 * learners, so the tables are a page or a dozen and more, the measured sittings with one or four snapshots and their
 * ended ones, measures each write in a transaction rolled back, every statement explained with ANALYZE and BUFFERS before
 * the judge runs (test/support/judge.ts judgeRun); then adds sixteen or sixty-four other learners and as many other
 * sittings of learners 1 and 0, each with its snapshots, and measures again; each statement under its routine's advice
 * (test/support/advice.ts routineAdviceHeld). The oracle: each statement does the same work both times (explain.ts
 * readWork), rows counted over every loop, never a clock.
 *
 * Each row a transaction logs is judged once, wherever SET CONSTRAINTS moves its judge (physical/ddl/rules.ts claimed):
 * a drawn sequence of transactions, each of one to six moves, each SET CONSTRAINTS ALL IMMEDIATE, DEFERRED or neither
 * and then a step as exactness draws it, a data step's bracket among them, which runs its judge immediate and refills
 * each stored relation over a closed relation, so a stored relation's rows reach the log from outside the judge before
 * its first claim, beside those its upkeep writes inside it. The judge claims the rows logged since its last claim at
 * its start and again after each stratum, each side's rows the union of its claims; read before each COMMIT, after SET
 * CONSTRAINTS ALL IMMEDIATE, the transaction's claims deleted each delta row its captures inserted once and left none
 * (pg_stat_xact_user_tables), however the judge moves its head, and after each COMMIT every stored relation's table holds exactly its
 * definition's rows over the host's model, so each row reached each part that reads it.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type BoundFeature,
	boundGen,
	deltaBoundTemplate,
	type ExactFeature,
	exactCase,
	type InterleavedFeature,
	interleavedCase,
	runBound,
	runExact,
	runInterleaved
} from "#test/pg/derived/delta-bound.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A relation stored by its delta form equals its definition after every COMMIT, a served insert's and a data step's
 * removal alike. */
export const aRelationStoredByItsDeltaFormEqualsItsDefinitionAfterEveryCommit = property.explore(
	exactCase,
	{
		needs: { installed: Substrate.fresh(deltaBoundTemplate) },
		situations: [
			"a snapshot in an open session",
			"a session suspended over its snapshots",
			"a sitting ended over its snapshots",
			"an item session under a control",
			"an ended sitting settled",
			"a settled sitting unsettled",
			"an enrolled learner's snapshot",
			"a snapshot removed",
			"a suspension removed",
			"a suspension removed beneath an end in its session",
			"a sitting's last pending attempt processed",
			"a session's counted attempts reaching its limit",
			"an enrolment removed",
			"a processing removed"
		] satisfies ReadonlyArray<Reached<ExactFeature>>,
		check:
			({ installed }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* installed
					const session = yield* substrate.session({ ...ownerSession(), label: "delta exact" })
					yield* runExact(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "second-implementation",
			name: "the host's model: after each COMMIT each stored relation holds exactly its definition's rows over the rows the host wrote, its data steps' removals among them"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/derived/delta-bound.test.ts#aRelationStoredByItsDeltaFormEqualsItsDefinitionAfterEveryCommit:3fff.7:4.0.0.0.0.0.0.0.4.1.0.0.0.0.0.3.1.0.0.0.0.0.a.1.0.0.0.0.1"
				),
				reason:
					"A data step's removal of learner 2's suspension of candidate session 1, after a snapshot that session took past its suspension: the bracket's re-check refills SessionSnapshot, whose open rule now derives the snapshot, by a MERGE the binding read its table through at the tuple id a probe found, `USING <its definition> CROSS JOIN LATERAL (<S at the key> LIMIT 1) ON ctid`, an inner join that dropped every row of the definition S did not yet hold before its WHEN NOT MATCHED could insert it, so SessionSnapshot lacked (2,1,1,1,0,1,3,2) (main f9cb21bb, since the binding's cutover 2d024bca)",
				since: "2026-11-27"
			},
			{
				token: ReplayToken(
					"test/pg/derived/delta-bound.test.ts#aRelationStoredByItsDeltaFormEqualsItsDefinitionAfterEveryCommit:2204.2:4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.7.0.0.0.0.0.0.a.0.0.0.0.0.3"
				),
				reason:
					"Learner 1's processed attempt of item 0 removed by a data step: its bracket's re-check refills the unprocessed attempts' stored table, which UnsettledSitting reads, a stratum up, so the refill's capture logs a row of it before the judge, which the judge's first claim takes; the claim after the unprocessed attempts' stratum, whose upkeep wrote nothing, put the empty array in their sides' place, so UnsettledSitting's upkeep never ran and its table lacked (1,1) (GATE's census at 92b3a500, the judge's deltas in the installation's log)",
				since: "2026-11-29"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\tvalue: binary("||", variable(onto), variable(walkedOnes))\n',
				replacement: "\t\tvalue: variable(walkedOnes)\n",
				why: "Each walk after a stratum puts the rows it walks in place of the rows the judge walked before: a data step's re-check refills the unprocessed attempts' table, whose rows the judge's first walk took, and the walk after their stratum, which finds none, leaves no part a stratum up reading them, so UnsettledSitting never gains the sitting a removed processing unsettles."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original: "\t\t\t\t\t\t...arms.filter(meets).map((a): InferredExpr => ({\n",
				replacement: "\t\t\t\t\t\t...arms.filter(() => false).map((a): InferredExpr => ({\n",
				why: "A lost candidate deleted unchecked at the fact: a data step's removal of a suspension withdraws its session's suspended snapshots, those the sitting's end in that session still derives among them, which no gain restores."
			}
		]
	}
)

/** Each of a learner's writes keeps the relations stored by their delta forms by the rows it wrote and the facts it
 * withdraws, read at the sitting, whatever other learners and other sittings of the learner stand. */
export const aLearnersWriteKeepsRelationsStoredByTheirDeltaFormsAtTheSittingItWrites =
	property.exhaust(finite(boundGen), {
		needs: { installed: Substrate.fresh(deltaBoundTemplate) },
		situations: [
			"TestSnapshot's upkeep ran",
			"SessionSnapshot's upkeep ran",
			"ItemSessionControl's upkeep ran",
			"SettledSitting's upkeep ran",
			"UnsettledSitting's upkeep ran",
			"ItemSessionOpen's upkeep ran",
			"EnrolledSnapshot's upkeep ran",
			"tables of a page",
			"tables of many pages"
		] satisfies ReadonlyArray<Reached<BoundFeature>>,
		check:
			({ installed }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* installed
					const session = yield* substrate.session({ ...ownerSession(), label: "delta bound" })
					yield* runBound(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "universal",
			name: "a bound and invariance: each statement the judge runs at each of learner 1's writes does the same work beside few learners and sittings of learner 1 and beside many, at tables of a page and of many"
		},
		box: "learner 1's measured sitting with one or four snapshots and its ended sitting, beside no other learner or 2,048; sixteen or sixty-four other learners and as many other sittings of learner 1 added",
		kept: [
			{
				token: ReplayToken(
					"test/pg/derived/delta-bound.test.ts#aLearnersWriteKeepsRelationsStoredByTheirDeltaFormsAtTheSittingItWrites:-:0.0.0"
				),
				reason:
					"No other learner, one snapshot, sixteen more sittings: at an attempt in an ended sitting the unprocessed attempts' unit form deleted through a self-join on ctid PostgreSQL planned as a Hash Join over a Seq Scan of their stored table; and at a suspension or an end SessionSnapshot's statements read TestSnapshot by its key at the learner, filtered by the stage, 7 rows of keyed work beside one sitting and 39 beside sixteen more, the seek's range on the snapshot's instant in no index request (MERGE2's tip, 204d1be1)",
				since: "2026-11-27"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t\t: where\n\t\t\t\t\t\t.map((c) => bindingOf(c, written, catalogTable))\n\t\t\t\t\t\t.find((b): b is Equality => b?.op === "=" && b.column === tupleId)\n',
				replacement: "\t\t\t\t: undefined\n",
				why: "A write's target its condition states at a tuple id read whole: ItemSessionOpen's upkeep deletes each stale row of its table by a Seq Scan of it at an end, every learner's open item session read for each, where a TID scan fetches the one row."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\tif (target === undefined || target.kind === "closed") {\n',
				replacement: '\t\tif (target === undefined || target.kind !== "relation") {\n',
				why: "No index on a stored relation's table for the seeks the statements over it print (physical/ddl/rules.ts programRequests), each a missed index at the installation where it was a read of the table: a suspension's or an end's open snapshots read from TestSnapshot's key at the learner and filtered by the sitting, the learner's every later snapshot read for each, 7 rows of keyed work beside one sitting and 39 beside sixteen more (the first run of this property)."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\tconst asked = (keys: LawIndexKeys): ReadonlyArray<IndexRequest> => [\n",
				replacement:
					'\t\tconst asked = (keys: LawIndexKeys): ReadonlyArray<IndexRequest> => ![target.primary, ...target.candidates].some((key) => key.fields.every((f) => [...keys.fixed.flat(), ...(keys.kind === "ranged" ? keys.ranged : [])].some((k) => k.column.kind === "field" && k.column.field.name === f.name))) ? [] : [\n',
				why: "An existence step admitted without its index: no seek binding a prefix of a key asks for one (physical/ddl/rules.ts programRequests), so UnsettledSitting's check at a sitting a processing touched, a seek of the unprocessed attempts at the learner and the stage, finds no index, a missed index at the installation, where it read every pending attempt of the learner."
			}
		]
	})

/** Each row a transaction logs is judged once, however its statements interleave SET CONSTRAINTS ALL IMMEDIATE and
 * DEFERRED with served writes and data steps: claimed once, and read by each part that reads its side.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from. */
export const everyRowATransactionLogsIsJudgedOnceWhereverSetConstraintsMovesItsJudge =
	property.explore(interleavedCase, {
		needs: { installed: Substrate.fresh(deltaBoundTemplate) },
		situations: [
			"a write judged at its statement",
			"a write deferred again after one judged at its statement",
			"a write after a data step in its transaction",
			"two data steps in one transaction",
			"a removed processing unsettling its sitting beside other writes"
		] satisfies ReadonlyArray<Reached<InterleavedFeature>>,
		check:
			({ installed }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* installed
					const session = yield* substrate.session({
						...ownerSession(),
						label: "delta interleaved"
					})
					yield* runInterleaved(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "second-implementation",
			name: "the host's model and the transaction's table statistics of the judge's log: before each COMMIT each delta row the captures inserted deleted once by a claim, none left; after it each stored relation holds exactly its definition's rows over the rows the host wrote"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\tvalue: binary("||", variable(onto), variable(walkedOnes))\n',
				replacement: "\t\tvalue: variable(walkedOnes)\n",
				why: "Each walk after a stratum puts the rows it walks in place of the rows the judge walked before: a data step's re-check refills the unprocessed attempts' table, whose rows the judge's first claim took, and the claim after their stratum replaces them with none, so UnsettledSitting never gains the sitting a removed processing unsettles."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t\tbinary("||", variable(judgeNames.tids), variable(judgeNames.nettedTids)),\n\t\t\t\t\t\tvariable(judgeNames.slot)\n',
				replacement:
					'\t\t\t\t\t\tbinary("||", variable(judgeNames.tids), variable(judgeNames.nettedTids)),\n\t\t\t\t\t\tvariable(judgeNames.netted)\n',
				why: "The judge leaves its transaction's head, so a capture after SET CONSTRAINTS ALL IMMEDIATE finds it standing, logs beside it and arms nothing: no judge runs at that statement or at COMMIT, and its rows stay in the log, unclaimed."
			}
		]
	})
