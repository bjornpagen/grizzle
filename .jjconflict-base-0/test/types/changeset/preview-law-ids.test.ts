/**
 * A preview refusal's law ids (test/types/changeset/preview-law-ids.ts): over every way a caller may read the law an
 * insertion preview's refusal names, a cell typechecks exactly where the rule admits it: KeyConflict and OwnerAbsent
 * carry their law's `id`, the one identity lawsOf and a write's refusal name it by. Each statement is a cell of the box;
 * a batch's cells are one program, checked disarmed. Oracle: the rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { previewLawIdsBox } from "#test/types/changeset/preview-law-ids.dictionary.ts"
import { previewLawIdsProgram } from "#test/types/changeset/preview-law-ids.ts"

/** Types a preview's refusal of a law with the law's id, so a caller matches it by id alone. */
export const previewLawIds = boxAgreement(finite(word(previewLawIdsBox)), {
	box: "the law a preview's KeyConflict and OwnerAbsent name, read with its id, and an InputRefused's id",
	situations: [],
	notes: () => [],
	program: previewLawIdsProgram,
	oracle: {
		kind: "specification",
		name: "a preview's refusal of a law carries the law's identity, its LawId, beside it"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/changeset/preview.ts",
			original: "interface KeyConflict extends IdentifiedLaw<OwnLaw> {",
			replacement:
				'interface KeyConflict extends Omit<IdentifiedLaw<OwnLaw>, "id"> {\n\treadonly id: string',
			why: "A key conflict's id is a bare string, not the law's LawId: a caller reads no identity lawsOf and a write's refusal share from it, and the admitted cell reading its id as a LawId is refused."
		}
	]
})
