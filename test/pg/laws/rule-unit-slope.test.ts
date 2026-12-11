/**
 * A save's, a suspension's and an end's judge work at COMMIT is bounded by the rows it wrote, however many rows the
 * learner's unit holds: a rule
 * over a query that a unit no transaction founds whole holds is judged by its probes from the rows a write adds
 * (analysis/theory/unit.ts wholeRule, analysis/theory/query.ts ProbedRule), never by its violation read over every
 * written unit whole, which re-read every snapshot of the learner at each save (qti-pie's "Test snapshot of its
 * session", 74 rows a save at 6 snapshots, 2,146 at 300; its saved member in its presented member, the presented
 * members read whole, 1 row a save fresh and 301 at 300 saves); and a suspension or an end, which withdraws the facts
 * of Inside's open rule, reads only the snapshots no sibling rule holds again, those after its instant, a key range
 * (analysis/theory/query.ts regainOf), where it read every snapshot of the learner (qti-pie's submit, 529 response
 * snapshot index scans fresh and 1,429 at 300 saves). On PostgreSQL 19, over RuleUnitSlope
 * (rule-unit-slope.fixtures.ts): a learner's visits, their suspensions, its end, what it was shown and its response
 * snapshots, closed, in the learner's unit; Inside, each snapshot taken inside a visit, live, three rules; Saved, each snapshot
 * taken in a visit, and Shown, each instant shown; and the containments of every snapshot in Inside and of Saved in
 * Shown.
 *
 * Each case gives learner 1 one or three visits, each but the last suspended, and a few snapshots in its last visit,
 * each shown at its instant, beside 2,048 other learners of one suspended visit and shown snapshot each, committed, and
 * measures the judge's work at the COMMIT of each write it measures, a save the open visit holds, one only a suspended
 * visit holds, the open visit's suspension and the learner's end in it, every statement the judge runs over the written deltas, explained with ANALYZE before the judge runs, in
 * a transaction rolled back (test/support/judge.ts judgeRun), each running a statement of the rule; then adds hundreds
 * of snapshots more to the same learner, committed, and measures again.
 *
 * Oracle: a bound and invariance: each statement does the same work, the rows it reads of stored relations and of the
 * deltas (explain.ts readWork), beside the few snapshots and beside the many, the rows counted over every loop, never a
 * clock. The probe reads the new snapshot's visits and their suspensions at the learner's keys, and a suspension's or an
 * end's the snapshots after its instant and the learner's visits; a read of the learner's unit whole, or of every
 * snapshot the open rule loses, reads every snapshot again, which the second measure's snapshots add to.
 *
 * The box, exhausted: four or sixteen snapshots before, 256 or 1,024 added, one or three visits.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runSlope,
	ruleUnitSlopeTemplate,
	type SlopeFeature,
	slopeGen
} from "#test/pg/laws/rule-unit-slope.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A save's judge work at COMMIT reads the same rows however many snapshots its learner's unit holds. */
export const aSavesJudgeWorkAtCommitIsBoundedByTheRowsItWroteHoweverManyRowsItsLearnersUnitHolds =
	property.exhaust(finite(slopeGen), {
		needs: { slope: Substrate.fresh(ruleUnitSlopeTemplate) },
		situations: [
			"a save the open visit holds",
			"a save only a suspended visit holds",
			"a suspension of the open visit",
			"an end in the open visit"
		] satisfies ReadonlyArray<Reached<SlopeFeature>>,
		check:
			({ slope }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* slope
					const session = yield* substrate.session({ ...ownerSession(), label: "rule unit slope" })
					yield* runSlope(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "universal",
			name: "a bound and invariance: each statement the judge runs at a save's COMMIT does the same work beside a few snapshots of the learner and beside many"
		},
		box: "four or sixteen snapshots of the learner before the save, 256 or 1,024 added, one or three visits",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original:
					'\tif (membership.kind !== "member" || !facts.sealed(membership.member.unit)) {\n',
				replacement: '\tif (membership.kind !== "member") {\n',
				why: "Every declared unit counts as sealed, so the containment is judged whole over the learner's unit: its violation re-reads every snapshot of the learner at each save, which the added snapshots grow."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					'\t\t\t\tconst regain = direction === "removed" ? memo.regain(arms, arm, n) : "unregained"\n',
				replacement: '\t\t\t\tconst regain = "unregained" as Regain | "unregained"\n',
				why: "No sibling regains a negation's loss: a suspension's and an end's probes read every snapshot of the learner the open rule loses, again at every one the second measure adds, where the suspended and the ended rules hold all but those after the instant."
			}
		]
	})
