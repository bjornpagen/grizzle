/**
 * What a domain states after its base (test/types/schema/domain-stated.ts): nothing, its predicate, or its predicate
 * and the facts it proves, each once, typecheck; facts with no predicate, a fact twice and an argument past the facts
 * are refused, a repeated fact by the rule the builder names. Each statement is a cell of the box; a batch's cells are
 * one program, checked disarmed. Oracle: scalar/domain.ts domainStated, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { domainStatedBox } from "#test/types/schema/domain-stated.dictionary.ts"
import { domainStatedProgram } from "#test/types/schema/domain-stated.ts"

/** Admits each arity of what a domain states, and refuses facts with no predicate, a fact twice and an extra argument. */
export const domainStated = boxAgreement(finite(word(domainStatedBox)), {
	box: "a domain stating nothing, its predicate, its predicate and one fact, and two facts; a fact twice, a fact with no predicate, and an argument past its facts",
	situations: [],
	notes: () => [],
	program: domainStatedProgram,
	oracle: {
		kind: "specification",
		name: "scalar/domain.ts domainStated: each arity its own case, facts after the predicate that proves them, each once"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/constructors.ts",
			original: "\t\t\tdeclared: { readonly proves: Proved & DistinctFacts<Proved> }\n",
			replacement: "\t\t\tdeclared: { readonly proves: Proved }\n",
			why: "A repeated fact typechecks, as the builder refuses it: the twice cell raises nothing, its directive unused; the program fails."
		}
	]
})
