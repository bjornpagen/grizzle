/**
 * A declared function's signature is refused by the types exactly where ownership refuses it (test/types/schema/
 * signatures.ts): over one argument of each kind of descriptor, a value of a base type, a typmod's numeric, a closed
 * id, a digest, a text, a pattern's text, a computed numeric's bound, an exact value, money, bytes, a range, a set, a
 * vector and a search document, a cell is admitted exactly where ownership owns its function and refused, under the
 * refusal that names the roster's kinds, where it does not. Each kind is a cell of the box; a batch's cells are one
 * program, checked disarmed. Oracle: ownership of each cell's function (schema/function-own.ts signatureType).
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { signaturesBox } from "#test/types/schema/signatures.dictionary.ts"
import { signaturesProgram } from "#test/types/schema/signatures.ts"

/** Over every kind of descriptor, a function of one argument of it typechecks exactly where ownership owns it. */
export const signatures = boxAgreement(finite(word(signaturesBox)), {
	box: "a declared function of one argument of an integer, a bigint, numeric of no typmod and of a typmod, a uuid, a date, a digest, a closed id, a text, a pattern's text, a computed numeric's bound, an exact integer, exact money, money, bytes, a range, a set, a vector and a search document",
	situations: [],
	notes: () => [],
	program: signaturesProgram,
	oracle: { kind: "second-implementation", name: "ownership of each cell's function" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/field.ts",
			original: 'export type PatternField = Field<string, "text"> & Unsigned<"pattern">',
			replacement: 'export type PatternField = Field<string, "text">',
			why: "A pattern's text is plain text to the types, so a function of str.pattern, which ownership refuses, typechecks and its directive is unused; the program fails."
		},
		{
			file: "packages/engine/src/types/schema/function.ts",
			original: "\t\t\t: false\n\t\t: true",
			replacement: "\t\t\t: false\n\t\t: false",
			why: "The types read no descriptor's roster kind (Unsigned), so a function of money, an exact value, bytes, a range, a set, a vector, a search document, a pattern's text or a computed numeric's bound, which ownership refuses, typechecks and its directive is unused; the program fails."
		}
	]
})
