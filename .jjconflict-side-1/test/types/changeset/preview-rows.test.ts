/**
 * A preview's rows' types (test/types/changeset/preview-rows.ts): over every way a caller may hand a preview's row to
 * rowEvaluator's admit, a cell typechecks exactly where the rule admits it, a row of a relation with a clock or a place
 * refused until the caller states what the insert stamps. Each statement is a cell of the box; a batch's cells are one
 * program, checked disarmed. Oracle: the rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { previewRowsBox } from "#test/types/changeset/preview-rows.dictionary.ts"
import { previewRowsProgram } from "#test/types/changeset/preview-rows.ts"

/** Types a preview's row by exactly the fields the preview fills, so admit takes one whole only where nothing is stamped. */
export const previewRows = boxAgreement(finite(word(previewRowsBox)), {
	box: "a preview's row handed to admit as it is, of a relation with a clock, a place or neither, and with its stamped field stated, and a clock's instant read off one",
	situations: [],
	notes: () => [],
	program: previewRowsProgram,
	oracle: {
		kind: "specification",
		name: "a preview's row holds every stored field but the generated ones and those the insert stamps, a clock's instant and a place"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/changeset/preview.ts",
			original:
				"export type PreviewRow<R> = Omit<EvaluatedRow<R>, InstantFieldsOf<R> | PlaceFieldsOf<R>>",
			replacement: "export type PreviewRow<R> = EvaluatedRow<R>",
			why: "A preview's row is typed as a whole evaluated row, its clock's instant and its place among its fields, which no preview fills: a row of Shift or Turn typechecks into admit, which refuses it factShape at run time, and the refused cells' directives are unused."
		}
	]
})
