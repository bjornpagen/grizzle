/**
 * A term's public type (test/types/query/term-of.ts): TermOf<typeof F, P, O> types a function over a field's term,
 * generic in P for a term that reads its caller's parameters, P unknown for one that reads none, which a parameter
 * does not meet; TermOf of a field alone is refused, so a term's type has one spelling. Each
 * statement is a cell of the box; a batch's cells are one program, checked disarmed. Oracle: Term's variance in P and
 * O (types/core/phantom.ts), stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { termOfBox } from "#test/types/query/term-of.dictionary.ts"
import { termOfProgram } from "#test/types/query/term-of.ts"

/** Types a field's term by TermOf<typeof F, P, O> alone, its P and O stated, and refuses every other spelling. */
export const termOf = boxAgreement(finite(word(termOfBox)), {
	box: "a function over an int8 term generic in P given a parameter, at P unknown given a variable and given a parameter; TermOf of a field alone",
	situations: [],
	notes: () => [],
	program: termOfProgram,
	oracle: {
		kind: "specification",
		name: "Term's variance: P contravariant, so unknown admits only a term of no parameter; O covariant"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/query/terms.ts",
			original: "export type TermOf<F, P, O> = Term<\n\tDomainOf<F>,\n\tP,\n\tO,\n",
			replacement:
				"export type TermOf<F, P = unknown, O = unknown> = Term<\n\tDomainOf<F>,\n\tP,\n\tO,\n",
			why: "TermOf defaults its parameters and origin, a one-argument shorthand of a term reading no parameter: TermOf of a field alone typechecks, its directive unused; the program fails."
		}
	]
})
