/**
 * A call of a declared function passes a closed id of its argument's own roster alone, a query calls a function of
 * values and rows of values alone, a declaration states its null input, which its type carries, and a call's rows are
 * matched only over a schema of which each level its rows arguments are written over is a level
 * (test/types/compute/calls.ts):
 * over every form an argument of a closed id is passed by, a term, a handle, a name, a code or rows of a query, a cell
 * is admitted exactly where the value is of the argument's roster, and refused where it is another roster's, a name
 * no handle has or a code. Each form is a cell of the box; a batch's cells are one program, checked disarmed. Oracle:
 * the rule every term meets by, a closed id standing only where a value of its own roster does.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { callsBox } from "#test/types/compute/calls.dictionary.ts"
import { callsProgram } from "#test/types/compute/calls.ts"

/** Over every form an argument of a closed id is passed by, admits exactly its own roster's values. */
export const calls = boxAgreement(finite(word(callsBox)), {
	box: "every form a call of a declared function passes an argument of a closed id by: a term, a handle, a name, a code and rows of a query, of its own roster and of another; a query's call of a function of one row, of rows that hold rows, and taking one row, and the value of one taking rows; a query's read of a field of a function's one row, of rows of its roster's ids read as its own and as another's, of a value, of one row and of rows that hold rows, and of the fields of a volatile function's row and of a function of rows; a declaration by its null input, strict, called, unstated and of another spelling, and a strict function's value; and a call's rows matched over a level of the rule's schema, above it and beside it",
	situations: [],
	notes: () => [],
	program: callsProgram,
	oracle: {
		kind: "specification",
		name: "the rule every term meets by: a closed id stands only where a value of its own roster does"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/query/rule.ts",
			original:
				'\t: "levels" extends keyof B\n\t\t? [UnheldLevels<S, B["levels" & keyof B]>] extends [never]\n',
			replacement:
				'\t: "levels" extends keyof B\n\t\t? [UnheldLevels<S, B["levels" & keyof B]>] extends [unknown]\n',
			why: "A rule matches a call whatever levels its rows arguments are written over, so a rule over Root or Aside matching a call of rows over Upper, which the builder refuses (ForeignLevel), typechecks and its directive is unused; the program fails."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original: '\t\tCallNumberings["declared"],\n\t\tCallLevels<A>\n',
			replacement: '\t\tCallNumberings["declared"],\n\t\tnever\n',
			why: "Fn.rows's rows carry no level of their arguments, so they are matched anywhere: a rule over Root or Aside matching Fn.rows of rows over Upper, which the builder refuses (ForeignLevel), typechecks and its directive is unused; the program fails."
		},
		{
			file: "packages/engine/src/types/compute/call.ts",
			original: '\t\t\t\tCallNumberings["field"],\n\t\t\t\tCallLevels<A>\n',
			replacement: '\t\t\t\tCallNumberings["field"],\n\t\t\t\tnever\n',
			why: "Fn.row's fields carry no level of the call's arguments, so they are matched anywhere: a rule over Root matching a field of Fn.row of rows over Upper, which the builder refuses (ForeignLevel), typechecks and its directive is unused; the program fails."
		},
		{
			file: "packages/engine/src/types/compute/call.ts",
			original:
				'\t\t? Refusal<"a value argument: Fn.call calls a function of values alone, and Fn.rows one of rows">\n',
			replacement: "\t\t? CallArgOf<Args[K]>\n",
			why: "Fn.call passes rows at a function's argument of rows, as Fn.rows does, so the value of a function taking rows, which the builder refuses (a function of value arguments), typechecks and its directive is unused; the program fails."
		},
		{
			file: "packages/engine/src/types/compute/call.ts",
			original: "\t\t\t? Meets<D, S> | LiteralOf<H>",
			replacement: "\t\t\t? Meets<unknown, S> | LiteralOf<H>",
			why: "An argument meets any term of its SQL type, whatever its domain, so a variable of another roster's ids typechecks and its directive is unused; the program fails."
		},
		{
			file: "packages/engine/src/types/compute/call.ts",
			original: "\t\t\t? K\n\t\t\t: never\n\t\t: never\n}[keyof Fields]",
			replacement: "\t\t\t? K\n\t\t\t: never\n\t\t: K\n}[keyof Fields]",
			why: "A field of a value or of one row is a key of the call's fields, a source of never, so the cells that read one typecheck and their directives are unused; the program fails."
		},
		{
			file: "packages/engine/src/types/compute/call.ts",
			original: '\tRow<Rows<Fields>>,\n\t"immutable" | "stable",\n\tFunctionNullInput\n>',
			replacement:
				'\tRow<Rows<Fields>>,\n\t"immutable" | "stable" | "volatile",\n\tFunctionNullInput\n>',
			why: "A volatile function's row is read by its fields, whose reads could not share its one evaluation, so its cell typechecks and its directive is unused; the program fails."
		},
		{
			file: "packages/engine/src/types/compute/call.ts",
			original: "\t\t\t\tBindMapParams<A>,\n\t\t\t\tF,\n\t\t\t\tCallReads<A>,\n",
			replacement: "\t\t\t\tBindMapParams<A>,\n\t\t\t\tCarriers,\n\t\t\t\tCallReads<A>,\n",
			why: "A field's rows are carried by no heading of their own, so a variable of them is untyped, passes for another roster's id, and that cell's directive is unused; the program fails."
		},
		{
			file: "packages/engine/src/types/schema/function.ts",
			original: "\treadonly volatility: V\n\treadonly nullInput: N\n",
			replacement: "\treadonly volatility: V\n\treadonly nullInput: FunctionNullInput\n",
			why: "A function's type carries every null input, not the one its declaration states, so a strict or a called declaration's read-back is no literal and its cell fails; the program fails."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original: "\t\treadonly volatility: V\n\t\treadonly nullInput: N\n",
			replacement: "\t\treadonly volatility: V\n\t\treadonly nullInput?: N\n",
			why: "A declaration may leave its null input unstated, a default the types choose for it, so the unstated cell typechecks and its directive is unused; the program fails."
		}
	]
})
