/**
 * r.relation's heading (test/types/query/relation-heading.ts): the query builder's JavaScript view takes a record of
 * field descriptors, a relation's fields, and refuses the relation itself by its type, as the builder refuses it at run
 * time. Each heading is a cell of the box; a batch's cells are one program. Oracle: the builder's run-time verdict.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { relationHeadingBox } from "#test/types/query/relation-heading.dictionary.ts"
import { relationHeadingProgram } from "#test/types/query/relation-heading.ts"

/** r.relation typechecks a relation's fields or a record of field descriptors as its heading, and refuses a relation. */
export const relationHeading = boxAgreement(finite(word(relationHeadingBox)), {
	box: "each value a caller passes as r.relation's heading: a relation's fields, a record of field descriptors written out, a heading typed as such a record, the relation itself, and a record holding a non-descriptor",
	situations: [],
	notes: () => [],
	program: relationHeadingProgram,
	oracle: {
		kind: "specification",
		name: "the builder's run-time verdict (query/build/state.ts relationParam): a record of field descriptors admitted, a relation or a non-descriptor member refused; an empty heading is refused at run time alone"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/query/build/rule.ts",
			original: "\t\theading: Readonly<Record<string, FieldBase>>,\n",
			replacement: "\t\theading: unknown | Readonly<Record<string, FieldBase>>,\n",
			why: "r.relation's heading is any value, so the relation cell typechecks and its directive is unused, as every fixture passing a relation typechecked from 3605fd8d on while the builder refused it at run time."
		},
		{
			file: "packages/engine/src/query/build/rule.ts",
			original: "\t\theading: Readonly<Record<string, FieldBase>>,\n",
			replacement: "\t\theading: Readonly<Record<string, unknown | FieldBase>>,\n",
			why: "A heading's members are any value, so a record holding a non-descriptor typechecks and its cell's directive is unused, where the builder refuses it at run time."
		}
	]
})
