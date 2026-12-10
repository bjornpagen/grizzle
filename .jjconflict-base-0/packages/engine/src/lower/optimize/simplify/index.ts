import {
	type FramePass,
	rewritePass,
	sequence,
	traversalPass
} from "#compiler/lower/optimize/demand/frame.ts"
import {
	allenNormalForm,
	markFilters,
	simplificationPotential,
	simplificationRules
} from "#compiler/lower/optimize/simplify/rules.ts"

const allen = traversalPass({ name: "simplify", step: allenNormalForm })

const marks = traversalPass({ name: "simplify", step: markFilters })

const rewrites = rewritePass({
	name: "simplify",
	rules: simplificationRules,
	potential: simplificationPotential
})

/**
 * Semantic simplification: the Allen normal form of range predicates, once over every filter, a mark join a filter
 * decides read as its semi- or anti-join, then literal and finite
 * folding, equality propagation, branch removal, and the filter and projection normalizations, as one rewrite pass. Fusion (R01, ../fuse) is the other half of the semantic simplification pass and runs beside it.
 */
export const simplifyPass: FramePass = sequence("simplify", [allen, marks, rewrites])
