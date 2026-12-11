import type { Reached } from "@bjornpagen/testing/features"
/**
 * The rows a containment's source and its target's relations lose, judged by the probes of a rule over an open unit
 * (analysis/theory/query.ts ProbedRule): a containment whose target reads a relation is probed from the rows it loses,
 * and one whose target never reads its source from no row the source loses, since such a row opens no fact through it.
 * Such as metis's Assignment ⊆ AssignmentStatus, whose status of a sitting with no event reads Assignment at the
 * containment's fields (METIS-PERFBAR).
 *
 * On PostgreSQL 19, over Withdrawn (rule-withdrawn.fixtures.ts): mutable assignments and their sittings' events, in the
 * unit of the child, an open unit, and two containments of the assignments the judge probes: into Status, which reads
 * Assignment at its key, and into Started, which reads Event and no row of Assignment, each target read live (Noted, an
 * aggregate).
 *
 * - **withdrawn**: a schedule of direct SQL transactions at SERIALIZABLE, each judged at its end against each rule's
 *   whole check (its violation query over every fact, lowered by the oracle baseline, which reads no delta): the judge
 *   refuses exactly the states a rule breaks, naming one it breaks, and commits the others. And Assignment ⊆ Started is
 *   probed from the rows Event loses and from no row Assignment loses (rule-withdrawn.fixtures.ts `coverage`). Each
 *   situation is required, a constructed case aiming at each.
 */
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	coverage,
	runSchedule,
	runUnion,
	type WithdrawnUnionFeature,
	withdrawnFeatures,
	withdrawnSpace,
	withdrawnTemplate,
	withdrawnUnionSpace,
	withdrawnUnionTemplate
} from "#test/pg/laws/rule-withdrawn.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The probes of each rule read the rows the relations its target reads lose, never those of a source its target reads at
 * a key of it, and the judge breaks no verdict.
 */
export const theProbesOfARuleOverAnOpenUnitJudgeTheRowsItsTargetsRelationsLoseAsItsWholeCheckDoes =
	property.explore(withdrawnSpace, {
		needs: { withdrawn: Substrate.fresh(withdrawnTemplate) },
		situations: withdrawnFeatures,
		check:
			({ withdrawn }, c) =>
			(schedule) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* withdrawn
					coverage(value)
					const session = yield* substrate.session({ ...ownerSession(), label: "withdrawn" })
					yield* runSchedule(value, session, schedule, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "each rule's whole check, its violation query lowered by the oracle baseline, read on the state: the judge refuses exactly the states one finds broken, naming a law it finds broken; and Assignment ⊆ Started probed from the rows Event loses, from none Assignment loses"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					'\tif (proofs.kind === "none") {\n\t\treturn false\n\t}\n\t/** The fields of `relation` a source arm\'s terms are',
				replacement:
					'\tif (proofs.kind === "none" || relation.length > 0) {\n\t\treturn false\n\t}\n\t/** The fields of `relation` a source arm\'s terms are',
				why: "A containment whose target reads its source at the containment's fields, a key of it, is probed from the rows its source loses again: Assignment ⊆ Status reads every assignment a write deletes against the target, though no fact can break there (METIS-PERFBAR's olds_assignment, qti-pie's beacon's PartClock)."
			}
		]
	})

/** A root that matches a relation only along one rule of a union it reads reads the rows that relation loses. */
export const aRowARootMatchesAlongOneRuleOfAUnionIsReadWhereItsRelationLosesIt = property.exhaust(
	withdrawnUnionSpace,
	{
		needs: { withdrawn: Substrate.fresh(withdrawnUnionTemplate) },
		situations: [
			"refused by a rule",
			"committed",
			"an assignment deleted beside its extra, refused"
		] satisfies ReadonlyArray<Reached<WithdrawnUnionFeature>>,
		check:
			({ withdrawn }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* withdrawn
					const session = yield* substrate.session({ ...ownerSession(), label: "withdrawn union" })
					yield* runUnion(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "each rule's whole check, its violation query lowered by the oracle baseline, read on the state: the judge refuses exactly the states one finds broken, naming a law it finds broken"
		},
		box: "every pair of subsets of sitting (1, 1)'s assignment, extra and start: the rows a first transaction writes, then the rows a second leaves",
		kept: [],
		kills: []
	}
)
