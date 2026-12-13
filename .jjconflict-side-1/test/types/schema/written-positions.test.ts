/**
 * A field of a writing of its own at a value type's position (test/types/schema/written-positions.ts): a place and the
 * clock's instant are refused as a drawn, accumulated or generated field's type and as a variant arm's field, and
 * natural and instant.stored, the value types of the same values, admitted, as the builders admit and refuse them at
 * run time. Each statement is a cell of the box; a batch's cells are one program, checked disarmed. Oracle: the one
 * exclusion of a field of a writing of its own (NoWriting at the types, isSelfWritten at run time), stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { writtenPositionsBox } from "#test/types/schema/written-positions.dictionary.ts"
import { writtenPositionsProgram } from "#test/types/schema/written-positions.ts"

/** Refuses a place and the clock's instant at every value type's position, and admits natural and instant.stored. */
export const writtenPositions = boxAgreement(finite(word(writtenPositionsBox)), {
	box: "a place and natural drawn; the clock's instant and instant.stored accumulated, generated and as a variant arm's field",
	situations: [],
	notes: () => [],
	program: writtenPositionsProgram,
	oracle: {
		kind: "specification",
		name: "no field of a writing of its own stands where a value type does: NoWriting, as isSelfWritten at run time"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/field.ts",
			original: '\treadonly writing: "instant"\n',
			replacement: "\treadonly instant: true\n",
			why: "The clock's instant carries no writing, so NoWriting admits it: a generated and an accumulated clock instant and an arm of one typecheck, their directives unused; the program fails."
		},
		{
			file: "packages/engine/src/types/fields/constructors.ts",
			original:
				"\ttype: F & NoWriting<F> & DrawnType<F>,\n\t...key: MintKey<F>\n) => DrawnField<F>",
			replacement: "\ttype: F & DrawnType<F>,\n\t...key: MintKey<F>\n) => DrawnField<F>",
			why: "drawn takes a place, natural's, which drawnField refuses: the drawn place cell raises nothing, its directive unused; the program fails."
		}
	]
})
