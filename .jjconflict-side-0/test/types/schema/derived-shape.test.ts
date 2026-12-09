/**
 * A derived definition's shape (test/types/schema/derived-shape.ts): derived relations over a plain query, a
 * parameterized one, an attaching one and one of no field; a cell typechecks exactly where the rule admits it, and each
 * refusal is named. Each statement is a cell of the box; a batch's cells are one program, checked disarmed. Oracle: the
 * rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { derivedShapeBox } from "#test/types/schema/derived-shape.dictionary.ts"
import { derivedShapeProgram } from "#test/types/schema/derived-shape.ts"

/** Admits a derived relation over a plain definition and names the refusal of each shape the engine refuses. */
export const derivedShape = boxAgreement(finite(word(derivedShapeBox)), {
	box: "derived relations over a plain query, one reading a parameter, one attaching a nested query and one of no field",
	situations: [],
	notes: () => [],
	program: derivedShapeProgram,
	oracle: {
		kind: "specification",
		name: "a derived definition reads no parameter, has at least one field and attaches no nested query, as the engine admits it (analysis/derived/analyze.ts definitionShape)"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/derived/derived.ts",
			original:
				'\t\t\t\t: Refusal<"a derived definition attaches no nested query: a stored table holds flat facts">',
			replacement: "\t\t\t\t: unknown",
			why: "A derived relation over an attaching query typechecks, and the engine refuses it only at compile."
		},
		{
			file: "packages/engine/src/types/derived/derived.ts",
			original:
				'\t\t? Refusal<"a derived definition reads no parameter: its rows are one relation\'s, the same at every read">\n',
			replacement: "\t\t? never\n",
			why: "A parameterized definition refused as a bare never, which names no rule."
		}
	]
})
