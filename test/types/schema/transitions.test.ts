/**
 * The transitions types (test/types/schema/transitions.ts): laws over entered(R), step(R) and exited(R), their headings,
 * and the schemas that state them; a cell typechecks exactly where the rule admits it. Each statement is a cell of the
 * box; a batch's cells are one program, checked disarmed. Oracle: the rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { transitionsBox } from "#test/types/schema/transitions.dictionary.ts"
import { transitionsProgram } from "#test/types/schema/transitions.ts"

/** Admits laws over the transitions of an open relation, a step's of a kept one, and refuses a relation's side contained in a transition, mirrors over one, a step of a relation with no field outside its key or with a key field named as a step's field, a step law over a relation not kept, and a closed relation's transition. */
export const transitions = boxAgreement(finite(word(transitionsBox)), {
	box: "a check over entered and step, their headings, a selected step contained in a relation, a key over a transition, a transition contained in a transition, a relation contained in a transition, mirrors over one, step over an all-key relation and over one whose key is named as a step's field, empty over a step, and schemas keeping or not keeping a stepped relation and one stating a closed relation's transition",
	situations: [],
	notes: () => [],
	program: transitionsProgram,
	oracle: {
		kind: "specification",
		name: "a transition shows its relation's heading, a step's key once and old_/new_ pairs; it is read only positively, of an open relation, and a step only of a kept one"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/schema/statements.ts",
			original:
				"\t\t\t: Refusal<\"a containment into a transition reads a transition on its source too: a transition is read only positively, and a state's tuples are no one call's change\">\n",
			replacement: "\t\t\t: unknown\n",
			why: "A relation's side contained in a transition is admitted: its directive is unused."
		},
		{
			file: "packages/engine/src/types/schema/schema.ts",
			original:
				'\t\t? [Exclude<TransitionNames<Statements[number], "step">, KeptNames<All>>] extends [never]\n',
			replacement: "\t\t? [never] extends [never]\n",
			why: "A step law over a relation the schema does not keep is admitted: its directive is unused."
		}
	]
})
