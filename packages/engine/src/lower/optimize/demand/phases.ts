import { closedPass } from "#compiler/lower/optimize/closed/index.ts"
import { type FramePass, sequence } from "#compiler/lower/optimize/demand/frame.ts"
import { eliminatePass } from "#compiler/lower/optimize/eliminate/index.ts"
import { filterBelowPass } from "#compiler/lower/optimize/existence/below.ts"
import { existencePass, loneFactorPass } from "#compiler/lower/optimize/existence/index.ts"
import { fusePass } from "#compiler/lower/optimize/fuse/index.ts"
import { lateFetchPass } from "#compiler/lower/optimize/late-fetch/index.ts"
import { prunePass } from "#compiler/lower/optimize/prune/index.ts"
import { simplifyPass } from "#compiler/lower/optimize/simplify/index.ts"

/**
 * The rewrite phases of the optimized pipeline, in their fixed order (lower/optimize/pipeline.ts):
 *
 * - simplify, "semantic simplification": literal and finite folding, equality propagation and branch removal, then
 *   R01 fusion, then the same simplifications over the fused regions, whose projections now compose;
 * - rewrites, "relational rewrites": demand pruning (so a dead witness is an existential, which R03, R07 and R02
 *   need), R03 elimination, R07 closed membership (before R02, so a closed relation's facts become a read of its
 *   installed key set rather than an EXISTS over VALUES), R02 semi-joins, each lone factor of a region read apart at
 *   the columns the region reads of it (R02.loneFactor, after them), each filter they leave over a test that reads only
 *   its left side's columns moved below it (R02.filterBelow), a simplification of the filters they leave
 *   adjacent, pruning again over the narrowed graph, and R06 late payload fetch.
 *
 * The demanded columns and physical evidence are recomputed by every rewrite that reads them ("recompute evidence after
 * changes"): demand analysis and the physical analysis are pure functions of the current DAG.
 * The CTE policy (../cte-policy) runs at emission, over the DAG dedup placement leaves.
 *
 * The passes of the "semantic simplification", in order.
 */
export const semanticSimplificationPasses: ReadonlyArray<FramePass> = [
	simplifyPass,
	fusePass,
	simplifyPass
]

export const semanticSimplification: FramePass = sequence("simplify", semanticSimplificationPasses)

/** The passes of the "relational rewrites", in order. */
export const relationalRewritePasses: ReadonlyArray<FramePass> = [
	prunePass,
	eliminatePass,
	closedPass,
	existencePass,
	loneFactorPass,
	filterBelowPass,
	simplifyPass,
	prunePass,
	lateFetchPass
]

/** The "relational rewrites" pass, under the compilation's catalog (PassContext). */
export const relationalRewrites: FramePass = sequence("rewrites", relationalRewritePasses)
