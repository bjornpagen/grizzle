/**
 * A migration folder's step, derived from its own SQL files and what a catalog holds before it (deploy/ledger/compat.ts
 * folderStep), with no database: a base folder that creates a function, a table and an index it builds concurrently, over
 * a catalog of two functions and two triggers, and one statement of the box, or a pair, at its first place, its last,
 * or in a file of its own, transactional or of statements apart, its words in either case and its names quoted,
 * unquoted or unquoted upper case, which PostgreSQL folds alike.
 *
 * The oracle is the specification: each shape's class as compat.ts's header states it, so the folder is compatible
 * where the statement is, and breaking at the statement, its file, its place and its class where it is not.
 *
 * Features: compatible, breaking, quoted names, folded names.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { caseGen, type Feature, judge } from "#test/unit/deploy/compat.fixtures.ts"

/** A folder is compatible exactly where every statement is, and breaking at its first statement that is not. */
export const aFolderIsCompatibleExactlyWhereEveryStatementIs = property.exhaust(finite(caseGen), {
	box: "a base folder creating a table and an index, one statement of every shape at three places in three spellings",
	needs: {},
	situations: ["compatible", "breaking", "quoted names", "folded names"] satisfies ReadonlyArray<
		Reached<Feature>
	>,
	check: (_, c: Case<Feature>) => (compatCase) => Effect.sync(() => judge(compatCase, c.note)),
	oracle: {
		kind: "specification",
		name: "each statement shape's class as deploy/ledger/compat.ts states it"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original: '\t\t\t? compatible("repoint")\n\t\t\t: breaking("replace")\n',
			replacement: '\t\t\t? compatible("repoint")\n\t\t\t: compatible("create")\n',
			why: "CREATE OR REPLACE is compatible: a folder that redefines a function an earlier snapshot calls keeps its Dbs admitted."
		},
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original: '\t\tparts.push(t.kind === "word" ? folded(t.text) : t.text)\n',
			replacement: "\t\tparts.push(t.text)\n",
			why: "Names unfolded: an unquoted upper-case name is another name than the folder created, so an ALTER of a table it creates is breaking."
		},
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original:
				'\tif (!isWord(tokens, ifExists - 1, "EXISTS")) {\n\t\treturn breaking("existing")\n\t}\n',
			replacement: "",
			why: "A DROP INDEX without IF EXISTS of an index the folder creates is a rebuild, where the index stood before the folder."
		},
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original: "\t\tstands.shape === trigger.shape &&\n",
			replacement: "",
			why: "A repoint that also changes the trigger's events is compatible: an earlier snapshot's writes fire a trigger they never fired, or miss one."
		},
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original: "\t\tcontext.fresh.has(trigger.function)\n",
			replacement: "\t\ttrue\n",
			why: "A trigger moved onto a function that stood before the folder is compatible: a function an earlier statement called, or one rebodied in place."
		},
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original: '\tif (mode !== "transaction") {\n\t\treturn false\n\t}\n',
			replacement: "",
			why: "A constraint trigger's DROP and CREATE in a file of statements apart is compatible: between them a writer commits judged by no trigger."
		},
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original: "\t\t\t\tif (fn.kind === \"named\" && !standing.functions.has(fn.name)) {\n",
			replacement: "\t\t\t\tif (fn.kind === \"named\") {\n",
			why: "A CREATE FUNCTION of a name that stands is compatible: its new signature may win an earlier call's overload resolution."
		}
	]
})
