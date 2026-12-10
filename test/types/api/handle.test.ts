/**
 * The member-handle program (test/types/api/handle.ts): a function over MemberHandle<typeof p> takes exactly the handle
 * of its own program, over a role of the program's level and over a role of an extension of it, for every kind of
 * served program, each read kind's explain fails with its read's error, each kind's handle holds a watch exactly
 * where its program is live, an answered read's none, and each kind's calls take no argument exactly where its program
 * takes no input. Its header holds that a read's input holds no facts and a ChangeSet's does, that a relation parameter
 * is a required key of a call's params, and that a parameter name used as a scalar and a relation parameter, or at two
 * headings, takes no argument. Each pairing is a cell of the box, and so is each explain and each
 * watch; a batch's cells are one program, checked disarmed. Oracle: whether the handle is of the function's own program,
 * and whether its program is live.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { handleBox } from "#test/types/api/handle.dictionary.ts"
import { handleProgram } from "#test/types/api/handle.ts"

/**
 * Over every kind of served program, a function over MemberHandle<typeof p> admits exactly p's handles off a role of its
 * level and of an extension, and refuses another program's; each read's explain fails with its read's error and
 * answers its one statement's plan, a ChangeSet's its statements' plans, and a read's handle alone analyzes; an
 * answered read's handle holds no watch, and every other's holds one.
 */
export const handle = boxAgreement(finite(word(handleBox)), {
	box: "every kind of served program (a query, a paged query, a key, an answered query, paged query and key, a ChangeSet of query members, one of array members) by a Db of the level and of its extension by the function's own program's handle and the other's, each read kind's explain, each kind's explains, each kind's watch, and each kind's arguments",
	situations: [],
	notes: () => [],
	program: handleProgram,
	oracle: {
		kind: "specification",
		name: "a handle is admitted exactly when its program is the function's own, and holds a watch exactly when its program is live"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/core/phantom.ts",
			original: "\t\t? [RelationParamType<Row>] extends [X]",
			replacement: "\t\t? [X] extends [X]",
			why: "Two headings of one relation parameter take an argument of one of them, a call the checker refuses at build; twoHeadings fails."
		},
		{
			file: "packages/engine/src/types/core/phantom.ts",
			original:
				"\t: { readonly [K in keyof P]: ArgumentOf<P[K]> } & { readonly [K in keyof P]: ParamValue }",
			replacement:
				"\t: { readonly [K in keyof P]?: ArgumentOf<P[K]> } & { readonly [K in keyof P]?: ParamValue }",
			why: "A relation parameter is a key a call may leave out, its facts defaulted to none; relationStated fails."
		},
		{
			file: "packages/engine/src/live/program.ts",
			original: '\t\t\t? AnsweredShapeOf<ShapeOfRead<X["answered" & keyof X]>>',
			replacement: '\t\t\t? ShapeOfRead<X["answered" & keyof X]>',
			why: "An answered read's handle is typed as a live one's (live/program.ts ServedShape), so it holds a watch: answered treated as live; the program fails."
		},
		{
			file: "packages/grizzle/src/adapter/types/db.ts",
			original: "\t\t\t\tChangeExplain<In, A, Ps, Key> &",
			replacement: "\t\t\t\tReadExplain<In, A, Ps, Key> &",
			why: "A ChangeSet's handle explains as a read's, its one statement's plan and an explainAnalyze, though it sends several statements and runs none under EXPLAIN ANALYZE; each ChangeSet kind's explains fail."
		}
	]
})
