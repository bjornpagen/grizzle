import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
/**
 * A total fold's delivery (test/types/evidence/total-folds.ts): an Account parent's child folding its Task rows by a
 * count, a sum, a max or a count beside the parent's account, reaching its parent inline or through a function over a
 * TermOf, stated one or array. The types admit the one child exactly where the engine proves it, both deciding a fold
 * total from its head and the attachment alone (check/checker.ts #foldOver, types/evidence HeadFold and DeliveryClaim). A
 * batch's cells are one program, checked disarmed. Oracle: the engine's compile of each cell's read.
 */
import { totalFoldsBox } from "#test/types/evidence/total-folds.dictionary.ts"
import { totalFoldsProgram } from "#test/types/evidence/total-folds.ts"

/** The types admit a stated delivery of a fold's child exactly where the engine proves it. */
export const totalFolds = boxAgreement(finite(word(totalFoldsBox)), {
	box: "an account's child folding its tasks by count, sum, max and a count beside the account, reaching its parent inline and through a function over a TermOf, stated one and array",
	situations: [],
	notes: () => [],
	program: totalFoldsProgram,
	oracle: { kind: "second-implementation", name: "the engine's compile of each cell's read" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/evidence/evidence.ts",
			original:
				"\t\t\t[K in G & keyof H]-?: [OriginOfTerm<H[K]>] extends [InputOrigin] ? true : false",
			replacement:
				"\t\t\t[K in G & keyof H]-?: [ParentOriginOf<H[K]>] extends [never] ? false : true",
			why: "A fold's group term must carry a parent's origin (types/evidence HeadFold), so a count beside the parent's account written through a TermOf, which the engine folds total, is refused stated one; the program fails."
		}
	]
})
