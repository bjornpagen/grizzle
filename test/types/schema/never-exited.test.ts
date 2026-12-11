/**
 * The never-exited types (test/types/schema/never-exited.ts): empty(name, exited(R)) over open, closed and range-keyed
 * relations, and the writes of a schema keeping R; a cell typechecks exactly where the rule admits it. Each statement is
 * a cell of the box; a batch's cells are one program, checked disarmed. Oracle: the rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { neverExitedBox } from "#test/types/schema/never-exited.dictionary.ts"
import { neverExitedProgram } from "#test/types/schema/never-exited.ts"

/** Admits a transition of an open relation keyed by scalars and a put of a kept relation, and refuses a closed or range-keyed relation's transition and every write that removes a kept relation's rows. */
export const neverExited = boxAgreement(finite(word(neverExitedBox)), {
	box: "a schema keeping an open relation, one stating a closed relation's transition, a range-keyed relation's transition, an empty law over a relation itself, and a put, an update, a delete, a deleteWhere of a kept relation and a delete of its family's owner, beside the same deletes of a schema keeping nothing, and an update of a closed relation",
	situations: [],
	notes: () => [],
	program: neverExitedProgram,
	oracle: {
		kind: "specification",
		name: "a transition is an open scalar-keyed relation's, and no write of a schema keeping R removes a row of R"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/schema/schema.ts",
			original:
				"\t: [Exclude<TransitionNames<Statements[number]>, OpenedNames<All>>] extends [never]\n",
			replacement: "\t: [never] extends [never]\n",
			why: "A closed relation's transition is admitted, a law over rows no write changes: the closed schema's directive is unused."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original: "\t\t? RangeTransition\n",
			replacement: "\t\t? unknown\n",
			why: "A range-keyed relation's transition is admitted, whose put displaces other keys: its directive is unused."
		},
		{
			file: "packages/engine/src/types/changeset/changeset.ts",
			original: '\t\tEditCheck<S, R, "update"> &\n',
			replacement: "\t\tunknown &\n",
			why: "An update of a closed relation is admitted, a change of facts that are only ever inserted: its directive is unused."
		},
		{
			file: "packages/engine/src/types/changeset/changeset.ts",
			original: "\t\t\t? IsKept<S, NameOf<R> | UnitWrites<S, R>> extends true\n",
			replacement: "\t\t\t? IsKept<S, never> extends true\n",
			why: "A delete of a kept relation, or of the owner nesting it, is admitted: the three kept deletes' directives are unused."
		}
	]
})
