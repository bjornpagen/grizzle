/**
 * v over a source mints a variable exactly for each field every arm of the source delivers (test/types/query/union-vars.ts):
 * over a relation every field, over a union of two headings and a take over it the fields both arms deliver, and never a
 * field only one arm delivers, which the builder mints no variable for (query/build/query.ts v), so its destructuring
 * is refused at its line where it was a field typed a term and undefined at run time. Each field of each source is a
 * cell of the box; a batch's cells are one program, checked disarmed. Oracle: the builder's own variables over each
 * source (query/build/query.ts varsOver).
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { unionVarsBox } from "#test/types/query/union-vars.dictionary.ts"
import { unionVarsProgram } from "#test/types/query/union-vars.ts"

/** v's variables over a relation, a union and a take over it are exactly the variables the builder mints. */
export const unionVars = boxAgreement(finite(word(unionVarsBox)), {
	box: "each field of a relation, of a union of two headings (an open task's title, a done task's memo) and of a take over that union, destructured from v",
	situations: [],
	notes: () => [],
	program: unionVarsProgram,
	oracle: {
		kind: "second-implementation",
		name: "the builder's own variables over each source (varsOver)"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/query/query.ts",
			original:
				"\t): ShownVars<HeadingIn<R>, DeliveredCarriers<F, Head>, RN, ShownOrigins<R, N, RN, F>>",
			replacement: "\t): ShownVars<HeadingIn<R>, F, RN, ShownOrigins<R, N, RN, F>>",
			why: "v's type mints a variable for every carrier of a union's heading, a field only one arm delivers among them, which the builder mints none for: a destructured title or text of the union or its take typechecks as a term and is undefined at run time, so its directive is unused; the program fails."
		}
	]
})
