/**
 * The optimized lowering against the conservative lowering on the optimizer's population (gen/case.ts
 * optimizerGenConfig), each case under a plan perturbation drawn with it (test/support/oracle/perturb.ts), so joins,
 * fanout, groups, projected duplicates, unions and closures meet real rows.
 *
 * The population is the conservative suite's: one to four relations with composite and candidate keys, closed rosters,
 * pure sets, containments and mutable relations, small-domain facts including NaN, -0, numeric display scales and
 * supplementary-plane text, and queries over match, filter, project, semi- and anti-join, union, intersection,
 * difference, group, take, attach and recursion, at the root as a plain set, with attachments, or as a heterogeneous
 * union, with scalar and relation parameters; and it draws what each rewrite family needs besides: containments to read
 * through, wide payload under takes with stated orders, total computed terms, equations, filters read through regions
 * and rooted closures. Each case runs under the optimized artifact compiled for the `snapshot` context against the
 * installation's own evidence catalog, against the conservative lowering (support.ts), and
 * the population must reach every rewrite family (its required features). No generated term raises (every partial
 * operation is guarded, gen/compute.ts), so an execution error of any form is a defect.
 *
 * Oracle: the conservative lowering's raw text sets, no repeated row on the optimized side.
 *
 * Features: the population's required features (suite.ts and the file's own), "a fold key correlated with two parent
 * columns" among them, which a case whose turn aims at it reaches by the case built to (suite.ts foldKeyTwiceGen). Its
 * escaped counterexamples are recorded beside its population and kept by their tokens (optimizer.fixtures.ts
 * optimizerCounterexamples).
 */
import type { Reached } from "@bjornpagen/testing/features"
import { recorded } from "@bjornpagen/testing/gen"
import { ReplayToken } from "@bjornpagen/testing/property"
import { Function } from "effect"
import { aimedAt, stratified } from "#test/pg/oracle/optimized/aims.ts"
import {
	optimizerCounterexamples,
	optimizerSituations
} from "#test/pg/oracle/optimized/optimizer.fixtures.ts"
import { differentialProperty, type OptimizedFeature } from "#test/pg/oracle/optimized/suite.ts"
import { optimizerGenConfig, queryCaseGen } from "#test/support/oracle/gen/case.ts"
import { namedPlacement } from "#test/support/oracle/runner.ts"

/** The optimized lowering agrees with the conservative on the optimizer's population, raw text sets, no repeated row. */
export const optimizer = differentialProperty(
	aimedAt(
		recorded(stratified(queryCaseGen(optimizerGenConfig)), optimizerCounterexamples),
		optimizerSituations
	),
	Function.identity,
	namedPlacement("opt"),
	{
		situations: optimizerSituations satisfies ReadonlyArray<Reached<OptimizedFeature>>,
		/**
		 * Its witness budget: one floor case, and a steered case per situation, each aimed at it.
		 *
		 * @limitKind derived
		 * @owner test/pg/oracle/optimized/optimizer.test.ts optimizer
		 * @unit cases
		 * @scope one search of this property: `floor` cases of its floor stream; `steered` the most its steered phase runs
		 *   while a required situation is unreached
		 * @derivation floor 1, unchanged: the cull rule's measure (grizzle main, 2026-11-23, lane CULL-ORACLE) found 1 keeps
		 *   a floor case each run, and the floor is no coverage of a situation. steered, one case per situation: each steered
		 *   case reaches the situation its turn aims at on every draw (aims.ts situationAims, a total map over every
		 *   optimized differential's situations, so a situation with no aim does not compile), and the runner's turns aim a
		 *   window's cases at distinct pending situations, so no situation is pending after as many steered cases as there
		 *   are situations, where the steered phase ran to the measured 2,500 cap while the population drew a seed pushed into a closure by its constant one case in 200 (a census of 1,500 cases on one stream)
		 */
		budget: { floor: 1, steered: optimizerSituations.length },
		kept: [
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/optimizer.test.ts#optimizer:-:1.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"seed 0x97ccc399, steered case 411, shrunk by hand: a parent column paired with two child columns of a co-grouped attachment",
				since: "2026-11-24"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/optimizer.test.ts#optimizer:-:2.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"built by hand: a fold's key paired with two parent columns, read per key, which no drawn case reaches since DECIDE8 co-groups the aimed fold",
				since: "2026-11-24"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/dedup/place.ts",
				original: "\t\tconst outstanding = a.obligations.flatMap((o) => (o.discharged ? [] : [o]))",
				replacement: "\t\tconst outstanding = a.obligations.flatMap(() => [])",
				why: "The dedup placement discharges no obligation (lower/optimize/dedup/place.ts), so a DISTINCT owed is never placed and the optimized artifact repeats rows."
			},
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original:
					"\tconst correlation = pairs.map((c) => ({ column: c.child, value: columnIn(parentMap, c.parent) }))\n",
				replacement:
					'\tconst correlation = (\n\t\tchild.kind === "Group" ? [...new Map(pairs.map((c) => [c.child, c] as const)).values()] : pairs\n\t).map((c) => ({ column: c.child, value: columnIn(parentMap, c.parent) }))\n',
				why: "The fold an attachment restricts by its parent's values keeps one equality per key column (lower/shapes/attach/index.ts keyedRows), so a key paired with two parent columns is restricted by one of them and a parent whose two columns differ receives a group."
			}
		]
	}
)
