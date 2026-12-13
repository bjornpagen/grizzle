/**
 * A role's whole writes (test/types/schema/whole-writes.ts): over each relation's write in WholeWritesOf, a cell
 * typechecks exactly where the rule admits it: a closed relation by insert, an open one by write, and every relation by
 * either where the schema declares a relation mutable by a name known only at run time. Each statement is a cell of the
 * box; a batch's cells are one program, checked disarmed. Oracle: the rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { wholeWritesBox } from "#test/types/schema/whole-writes.dictionary.ts"
import { wholeWritesProgram } from "#test/types/schema/whole-writes.ts"

/** Types each relation's whole write as the run time gives it, a closed one's insert kept beside a relation named at run time. */
export const wholeWrites = boxAgreement(finite(word(wholeWritesBox)), {
	box: "each relation's whole write over a schema whose mutable names are known and over one naming a mutable relation at run time",
	situations: [],
	notes: () => [],
	program: wholeWritesProgram,
	oracle: {
		kind: "specification",
		name: "a closed relation is written by insert and an open one by write; every one by either where a mutable relation's name is known only at run time"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/schema/world.ts",
			original: "\tstring extends MutableNameOf<Base>\n",
			replacement: "\tstring extends never\n",
			why: "WholeWritesOf states the complement of the mutable names where they include a name known only at run time: Exclude of string leaves no closed relation, so Log is typed write alone and the admitted cell writing it by insert fails."
		}
	]
})
