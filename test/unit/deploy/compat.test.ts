/**
 * A migration folder's step, derived from its own SQL files (deploy/ledger/compat.ts folderStep), with no database: a
 * base folder that creates a table and builds an index concurrently, and one statement of the box at its first place,
 * its last, or in a file of its own, its words in either case and its names quoted, unquoted or unquoted upper case,
 * which PostgreSQL folds alike.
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
			original: '\tif (isWord(tokens, 1, "OR")) {\n\t\treturn breaking("replace")\n',
			replacement: '\tif (isWord(tokens, 1, "OR")) {\n\t\treturn compatible("create")\n',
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
			original: '\t\treturn ifExists ? compatible("rebuild") : breaking("existing")\n',
			replacement: '\t\treturn compatible("rebuild")\n',
			why: "A DROP INDEX without IF EXISTS of an index the folder creates is a rebuild, where the index stood before the folder."
		},
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original:
				'\t\t\treturn index === "unique" ? breaking("uniqueIndex") : compatible("indexDrop")\n',
			replacement: '\t\t\treturn compatible("indexDrop")\n',
			why: "A unique index's drop under absent advice is compatible: a constraint an earlier write is refused by disappears under it."
		},
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original: '\t\tcase "pinned":\n\t\t\treturn breaking("existing")\n',
			replacement: '\t\tcase "pinned":\n\t\t\treturn compatible("indexDrop")\n',
			why: "An index's drop under pinned advice is compatible: an earlier snapshot's advice naming it is no longer met."
		}
	]
})
