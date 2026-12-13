/**
 * The positions' types (test/types/schema/positions.ts): a stored type at each position the roster rules
 * (ir/positions.ts carrierPositions), a domain's base, an accumulated field's type and a variant arm's field,
 * typechecks exactly where the roster admits it, read off its carrier through every domain, and a refused one names the
 * roster's refusal. Each statement is a cell of the box; a batch's cells are one program, checked disarmed. Oracle: the
 * roster, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { positionsBox } from "#test/types/schema/positions.dictionary.ts"
import { positionsProgram } from "#test/types/schema/positions.ts"

/** Admits a stored type at every position the roster admits it, and refuses every other with the roster's refusal. */
export const positions = boxAgreement(finite(word(positionsBox)), {
	box: "a domain over an integer, a range, a set and a variant; an accumulated bigint, domain over a range and domain over a vector; a variant arm's field of an integer and of money",
	situations: [],
	notes: () => [],
	program: positionsProgram,
	oracle: {
		kind: "specification",
		name: "the roster's positions, read off each carrier through every domain"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/constructors.ts",
			original: '\t\tPositionAdmits<B["sql"], "domainBase"> &\n',
			replacement: "",
			why: "A domain's base is held to no roster: a domain over a set or a variant typechecks, and its directive is unused; the program fails."
		},
		{
			file: "packages/engine/src/types/fields/constructors.ts",
			original: '\t\t? PositionAdmits<Sql, "accumulated">\n',
			replacement: "\t\t? unknown\n",
			why: "An accumulated field's type is held to no roster: an accumulated domain over a range typechecks, and its directive is unused; the program fails."
		}
	]
})
