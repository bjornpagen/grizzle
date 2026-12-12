/**
 * The text of UTF-8 bytes (test/types/compute/utf8-bytes.ts): Bytes.utf8Text reads a bytea.utf8(n) field's term alone and
 * yields text a match takes; a plain or bounded bytea's term is refused there, and no bytes term is a match's subject.
 * Each statement is a cell of the box; a batch's cells are one program, checked disarmed. Oracle: the rule, stated per
 * cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { utf8BytesBox } from "#test/types/compute/utf8-bytes.dictionary.ts"
import { utf8BytesProgram } from "#test/types/compute/utf8-bytes.ts"

/** Bytes.utf8Text reads UTF-8 bytes alone, and a match reads text alone. */
export const utf8Bytes = boxAgreement(finite(word(utf8BytesBox)), {
	box: "a read matching a UTF-8 field's text, the text of a plain and of a bounded bytea, a match over bytes, and a digest of UTF-8 bytes",
	situations: [],
	notes: () => [],
	program: utf8BytesProgram,
	oracle: {
		kind: "specification",
		name: "Bytes.utf8Text reads Utf8Bytes alone and yields text (types/compute/compute.ts BytesApi); Text.matches reads text (TextApi matches)"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/field.ts",
			original: "export type Utf8Bytes = Uint8Array<ArrayBuffer> & { readonly [utf8Bytes]: true }",
			replacement: "export type Utf8Bytes = Uint8Array<ArrayBuffer>",
			why: "UTF-8 bytes are any bytes' domain: Bytes.utf8Text reads a plain or bounded bytea's term, which only the compile then refuses; the refused cells' directives are unused."
		}
	]
})
