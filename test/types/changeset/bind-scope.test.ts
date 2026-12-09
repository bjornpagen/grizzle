/**
 * A bound query's parameters' types (test/types/changeset/bind-scope.ts): over every way the parameter of a query
 * ChangeSet.bind binds a relation parameter to meets the bindings, a cell typechecks exactly where the rule admits it,
 * and a refused one names the refusal its directive states. Each statement is a cell of the box; a batch's cells are
 * one program, checked disarmed. Oracle: the rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { bindScopeBox } from "#test/types/changeset/bind-scope.dictionary.ts"
import { bindScopeProgram } from "#test/types/changeset/bind-scope.ts"

/** Admits every bind the rule admits, and refuses a bound query reading a name its own bind closes by that refusal. */
export const bindScope = boxAgreement(finite(word(bindScopeBox)), {
	box: "a query ChangeSet.bind binds a relation parameter to, its parameter a free name, a name an earlier bind closed, a name the same bind closes, or the name it is bound to",
	situations: [],
	notes: () => [],
	program: bindScopeProgram,
	oracle: {
		kind: "specification",
		name: "one simultaneous binding: a bound query's parameters stay free, and none is a name the same bind closes"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/changeset/changeset.ts",
			original:
				"\t\t\t\t\t\tAgreeingParams<Omit<P, keyof A>, ParamsOf<A[K]>> &\n\t\t\t\t\t\tUnboundBySameBind<A, ParamsOf<A[K]>>\n",
			replacement: "\t\t\t\t\t\tAgreeingParams<Omit<P, keyof A>, ParamsOf<A[K]>>\n",
			why: "The types admit a bound query reading a name its own bind closes, which the engine refuses: the refused cells typecheck, their directives unused, and the program fails."
		}
	]
})
