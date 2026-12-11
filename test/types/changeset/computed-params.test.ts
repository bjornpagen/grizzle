/**
 * A computed record's parameters' and rows' types (test/types/changeset/computed-params.ts): over every way the
 * parameter of a record of computed fields meets the rows the record completes and a bind, and a served call of an
 * insertAllComputed or a putAllComputed member stating its rows, a cell typechecks exactly where the rule admits it,
 * the engine holding the record with the rows it completes (write/changeset/value.ts ArrayRows), and a call's rows of a
 * member typed as the member's builder takes them, less the fields its record computes (changeset.ts RowOfOp). Each
 * statement is a cell of the box; a batch's cells are one program, checked disarmed. Oracle: the rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { computedParamsBox } from "#test/types/changeset/computed-params.dictionary.ts"
import { computedParamsProgram } from "#test/types/changeset/computed-params.ts"

/** A record's parameters are the ChangeSet's exactly where its record of rows names a relation. */
export const computedParams = boxAgreement(finite(word(computedParamsBox)), {
	box: "a record of computed fields over rows of T, over an array of T of no rows and over no relation, its parameter bound, and a served call of an insertAllComputed or a putAllComputed member of T, its rows leaving x out or stating it",
	situations: [],
	notes: () => [],
	program: computedParamsProgram,
	oracle: {
		kind: "specification",
		name: "a record rides with the arrays whose rows it completes: one over no relation needs nothing"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/changeset/changeset.ts",
			original: "type ComputedParams<Rows, C> = [keyof Rows] extends [never]\n\t? unknown\n",
			replacement: "type ComputedParams<Rows, C> = [Rows] extends [never]\n\t? unknown\n",
			why: "A record's parameters join the ChangeSet's whatever rows it completes, so a record over no relation, which the engine holds no member of, needs p, and its bind typechecks where the engine refuses it; the refused cell's directive is unused."
		},
		{
			file: "packages/engine/src/types/changeset/changeset.ts",
			original: '\t: ComputedRow<Op extends "insert" ? AdditionIn<L, R> : Addition<R>, Computed>\n',
			replacement:
				'\t: Op extends "insert" ? ComputedRow<AdditionIn<L, R>, Computed> : Addition<R>\n',
			why: "A put's call rows are typed as the whole relation's facts, its computed field among them, while putAllComputed's argument leaves it out: a served putAllComputed's call stating its rows as the builder takes them is refused, a member fact not a fact of the relation (qti-pie T-LEDGER's defect)."
		}
	]
})
