/**
 * The term-is-no-field program (test/types/api/fields.ts): every public reader that takes a field, a relation's and a
 * generated relation's heading, accumulated's, generated's and a domain's type, and codecText's, lexicalForm's and
 * lexical's field, refuses a term in its place, as each builder refuses one at run time, a term being no descriptor the
 * field registry made. Each reader is a cell of the box; a batch's cells are one program, checked disarmed. Oracle: the
 * specification, a term is never a field.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { fieldsBox } from "#test/types/api/fields.dictionary.ts"
import { fieldsProgram } from "#test/types/api/fields.ts"

/** Every public reader that takes a field refuses a term in its place. */
export const fields = boxAgreement(finite(word(fieldsBox)), {
	box: "every public reader that takes a field: a relation's and a generated relation's heading, accumulated's, generated's and a domain's type, codecText's, lexicalForm's and lexical's field",
	situations: [],
	notes: () => [],
	program: fieldsProgram,
	oracle: { kind: "specification", name: "a term is never a field" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/field.ts",
			original:
				"export interface FieldBase extends Built, FieldMarked, Domained<unknown>, Languaged<unknown> {",
			replacement:
				"export interface FieldBase extends Built, Domained<unknown>, Languaged<unknown>, Partial<FieldMarked> {",
			why: "FieldBase does not require the field registry's mark, so a term, which carries a column and an SQL type as a descriptor does, is a field; every reader admits it and the program fails at each cell's directive."
		},
		{
			file: "test/types/api/fields.ts",
			original: `\`export const r\${at} = \${readers[reader]("term")}\``,
			replacement: `\`export const r\${at} = \${readers[reader]("terms")}\``,
			why: "Each refused line passes `terms`, a name the program does not declare: the line raises a name it cannot resolve, which refuses nothing a term's type decides, so its refused claim is not met (test/support/types/batch/batch.ts unresolvedCodes) and the program fails, where a bare does-not-compile passed it."
		}
	]
})
