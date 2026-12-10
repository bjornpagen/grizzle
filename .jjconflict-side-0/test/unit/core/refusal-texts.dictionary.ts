import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { refusalArms } from "#test/unit/core/refusal-texts.fixtures.ts"

/** Every arm of TermFault, TermGap, BuilderFault, DeclarationFault, ApproximateGap, CheckFault, CheckGap, LoweringFault, LoweringGap's page and catalog arms, AnalysisFault, AnalysisGap, NavigationFault, SchemaFault, SchemaGap and Malformation's own, a box: each named on every run. */
export const refusalArmWords = finite(
	word(dictionary(nonEmpty(refusalArms, "the closed causes hold arms")))
)
