/**
 * A pattern its call states (test/types/compute/pattern-param.ts): Text.patternParam(name, flags) is Text.matches'
 * pattern alone, its read needs { name: string }, and a value of no string, flags of no match or a use as a text are
 * refused by the types as the engine refuses them. Each statement is a cell of the box; a batch's cells are one
 * program, checked disarmed. Oracle: the rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { patternParamBox } from "#test/types/compute/pattern-param.dictionary.ts"
import { patternParamProgram } from "#test/types/compute/pattern-param.ts"

/** A read over a pattern its call states needs its source, a string, and the parameter is no text. */
export const patternParam = boxAgreement(finite(word(patternParamBox)), {
	box: "a read over Text.patternParam's params, binds passing it through under its flags, under other flags and as a string, a call stating a string and one stating none, flags of no match, the parameter compared as a text, a call stating a relation parameter of patterns, an empty one and a row of no string, a pattern column of flags of no match, and a read over flags isu",
	situations: [],
	notes: () => [],
	program: patternParamProgram,
	oracle: {
		kind: "specification",
		name: "the parameter is Text.matches' pattern alone, its value a string, its flags a match's (scalar/compute/builders.ts matches, check/checker.ts paramType)"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/query/query.ts",
			original: "\t\t\t? AnyCallPattern<F>\n",
			replacement: "\t\t\t? AnyCallPattern\n",
			why: "A bind map binds a pattern parameter to a pattern parameter of any flags, so the other-flags cell typechecks where the checker refuses it (patternFlags); its directive is unused."
		},
		{
			file: "packages/engine/src/types/core/phantom.ts",
			original: "export interface PatternParamType<out F> {\n\treadonly language: string\n",
			replacement: "export interface PatternParamType<out F> {\n\treadonly language: unknown\n",
			why: "A pattern parameter's call states any value, so the read's params take a number as its source, which the engine refuses at the call; the refused cell's directive is unused."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original: "\tpatternColumn<const F extends MatchFlags>(flags: F): PatternColumnField<F>\n",
			replacement: "\tpatternColumn<const F extends string>(flags: F): PatternColumnField<F>\n",
			why: "A pattern column takes flags of no match, which the engine refuses (callPatternText reads no such text); the refused cell's directive is unused."
		}
	]
})
