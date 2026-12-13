/**
 * The stored kinds' types (test/types/schema/stored-kinds.ts): over every way a caller would state a search document,
 * PostgreSQL's alone, or states a stored computed numeric (numeric.within), a cell typechecks exactly where the rule
 * admits it, and a refused one names the refusal its directive states, or none where the types refuse it as no fact of
 * its relation. Each statement is a cell of the box; a batch's cells are one program, checked disarmed. Oracle: the
 * rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { storedKindsBox } from "#test/types/schema/stored-kinds.dictionary.ts"
import { storedKindsProgram } from "#test/types/schema/stored-kinds.ts"

/** Admits every write of a stored document or computed numeric the rule admits, and refuses every other with the refusal its directive names. */
export const storedKinds = boxAgreement(finite(word(storedKindsBox)), {
	box: "an insert of host rows stating a generated document from a read's or a string, a parameter, a relation parameter's column and a domain of a document's type, and an insert stating a stored computed numeric from a Numeric, a read's sum or a bigint, and one compared with a numeric",
	situations: [],
	notes: () => [],
	program: storedKindsProgram,
	oracle: {
		kind: "specification",
		name: "a search document is a generated field's, which no caller states; a stored computed numeric a Numeric"
	},
	kept: [],
	kills: []
})
