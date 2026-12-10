/**
 * A ChangeSet's type (test/types/changeset/changeset-type.ts): over every way a caller may name a ChangeSet's type, a
 * cell typechecks exactly where the rule admits it: ChangeSet is the constructor value alone, a ChangeSet's type its
 * value's, and AnyChangeSet the bound of any. Each statement is a cell of the box; a batch's cells are one program,
 * checked disarmed. Oracle: the rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { changeSetTypeBox } from "#test/types/changeset/changeset-type.dictionary.ts"
import { changeSetTypeProgram } from "#test/types/changeset/changeset-type.ts"

/** Names a ChangeSet's type by its value alone, so no annotation widens its contexts, strata or array members away. */
export const changeSetType = boxAgreement(finite(word(changeSetTypeBox)), {
	box: "a ChangeSet's type named by its value, under AnyChangeSet, and by the constructor's name",
	situations: [],
	notes: () => [],
	program: changeSetTypeProgram,
	oracle: {
		kind: "specification",
		name: "ChangeSet is a value alone: a ChangeSet's type is its value's, and AnyChangeSet bounds any"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/public/changeset.ts",
			original: "export const ChangeSet: ChangeSetConstructor = changeSets\n",
			replacement:
				'export const ChangeSet: ChangeSetConstructor = changeSets\nexport type ChangeSet<S, Params = unknown, Writes extends string = never> = import("#compiler/types/changeset/changeset.ts").ChangeSetOf<S, Params, Writes>\n',
			why: "A public type names a ChangeSet by three of its parameters, the rest at their defaults: an annotation by it widens the value's contexts, strata and array members away, and the refused cell's directive is unused."
		}
	]
})
