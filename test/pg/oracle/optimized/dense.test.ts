/**
 * The optimized lowering against the conservative lowering on the generator's own population with dense facts
 * (test/pg/oracle/support.ts denseQueryCaseGen): three to six sketched rows for every relation slot, so joins, fanout,
 * groups and projected duplicates meet real rows, each case under a plan perturbation drawn with it
 * (test/support/oracle/perturb.ts). Each case runs under the optimized artifact compiled for the `snapshot` context
 * against the installation's own evidence catalog, against the conservative lowering (support.ts).
 *
 * Oracle: the conservative lowering's raw text sets, no repeated row on the optimized side.
 *
 * Features: the population's required features (suite.ts and the file's own).
 */
import type { Reached } from "@bjornpagen/testing/features"
import { ReplayToken } from "@bjornpagen/testing/property"
import { Function } from "effect"
import { aimedAt, denseSituations, stratified } from "#test/pg/oracle/optimized/aims.ts"
import { differentialProperty, type OptimizedFeature } from "#test/pg/oracle/optimized/suite.ts"
import { denseQueryCaseGen } from "#test/pg/oracle/support.ts"
import { defaultGenConfig } from "#test/support/oracle/gen/case.ts"
import { namedPlacement } from "#test/support/oracle/runner.ts"

/** The optimized lowering agrees with the conservative on generated cases with dense facts, raw text sets, no repeated row. */
export const dense = differentialProperty(
	aimedAt(stratified(denseQueryCaseGen(defaultGenConfig)), denseSituations),
	Function.identity,
	namedPlacement("dense"),
	{
		situations: [
			...denseSituations,
			"copies of one set delivering different rows"
		] satisfies ReadonlyArray<Reached<OptimizedFeature>>,
		/**
		 * Its witness budget: one floor case, and a steered case per situation, each aimed at it.
		 *
		 * @limitKind derived
		 * @owner test/pg/oracle/optimized/dense.test.ts dense
		 * @unit cases
		 * @scope one search of this property: `floor` cases of its floor stream; `steered` the most its steered phase runs
		 *   while a required situation is unreached
		 * @derivation floor 1, unchanged: the cull rule's measure (grizzle main, 2026-11-23, lane CULL-ORACLE) found 1 keeps
		 *   a floor case each run, and the floor is no coverage of a situation. steered, one case per situation: each steered
		 *   case reaches the situation its turn aims at on every draw (aims.ts situationAims, a total map over every
		 *   optimized differential's situations, so a situation with no aim does not compile), and the runner's turns aim a
		 *   window's cases at distinct pending situations, so no situation is pending after as many steered cases as there
		 *   are situations, where the steered phase ran to the measured 1,250 cap while no case of the population was built to repeat a row
		 */
		budget: { floor: 1, steered: denseSituations.length },
		kept: [
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/dense.test.ts#dense:-:1.0.1.1.2.0.1.1.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.2.2.3.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.8.8.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"main@origin d4a60c2e, rotating seed 0xdf3498f0, case 8101 at TEST_SEED=2219874524, shrunk: a closed relation's projection onto no column, copied twice, read plainly by a union's arm and behind the DISTINCT count(*) needs, one CTE of the plain copy's two rows, which the verifier refused (statementRows)",
				since: "2026-12-01"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/dedup/place.ts",
				original: "\t\tconst outstanding = a.obligations.flatMap((o) => (o.discharged ? [] : [o]))",
				replacement: "\t\tconst outstanding = a.obligations.flatMap(() => [])",
				why: "The dedup placement discharges no obligation (lower/optimize/dedup/place.ts), so a DISTINCT owed is never placed and the optimized artifact repeats rows: R17.placement, which its aim reaches, stays pending, and its aim's first value stored twice is delivered twice."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: `\t\tconst key = \`\${unwrap(keys.key(node))} \${rows(node)}\``,
				replacement: "\t\tconst key = unwrap(keys.key(node))",
				why: "The CTE policy classes copies of one set by their share key alone (lower/optimize/cte-policy copyClasses), so a copy realized plainly, whose rows repeat, is the class of one realized DISTINCT, and the kept case's count(*) reads the plain copy's two rows."
			}
		]
	}
)
