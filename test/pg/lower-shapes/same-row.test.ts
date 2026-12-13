/**
 * A filter tested at each key of a page, by a read of the page's own relation at that key's columns, tests the page's
 * row itself: the read is the driving row's (sql/same-row.ts), so no plan reads the relation again for each key.
 * qti-pie's Timeback listings (filters.ts `filteredOf` over `matching`, and `allFails`' identifier arm) read LiveEntry
 * at each listed key twice more, each read a fenced subplan: at 4.93M items, an unkeyed identifier filter (`identifier~`,
 * no keyed driver) walked every key at about 6.5 us a key, 32 s a page, against QTI-service's 10 s bar and TimeBack's
 * own p50 of 5.4 s; the same page over the key's own row, 3.2 s (research SEMI-JOIN m6: this shape at 4.93M keys,
 * stock PostgreSQL 19.0, generic plans; the bound is one walk of the kind's keys and a clause test a key).
 *
 * On PostgreSQL 19, 3,000 keys of one kind, every table in each pg_class state (test/support/advice.ts PgClassState),
 * the page's first window read as the reader serves it under one clause only the last key passes, so the page tests
 * every key, its plan with no advice in force.
 *
 * Live is keyed by (id, kind) as qti-pie keys LiveEntry by (identifier, kind), so the arm reading a column past the
 * key folds too (title~'s form); and a required owner~ clause every key's owner matches tests each key by allFails'
 * matchAll arm, a NOT EXISTS of the key's entry whose clause is matched by no row of textMatches' owner rule, which
 * reads the key's entry again at its id and kind, then its Owner at the entry's `owner` (qti-pie PATTERN-F-2's car P:
 * 259 scans of LiveEntry a page). The binding states each of those reads' correlation in its seek, and the second only
 * through a derived table's output, so only a fold of the bound statement, by the classes of its equalities, sees each
 * as the walked row.
 *
 * Oracle: the window holds the one key no clause fails, and no node of its plan reads Live once for each key: the walk
 * alone reads it.
 *
 * Features: every table in each pg_class state.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	keysGen,
	runSameRow,
	type SameRowFeature,
	sameRowTemplate
} from "#test/pg/lower-shapes/same-row.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A page's per-key filter reads its own row's columns, never its relation again at each key. */
export const aFilterOfAPagesOwnRowReadsNoRelationPerKey = property.exhaust(finite(keysGen), {
	needs: { stored: Substrate.rolledBack(sameRowTemplate) },
	situations: Arr.map(
		pgClassStates,
		(s) => `with every table ${s}` as const
	) satisfies ReadonlyArray<SameRowFeature>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.flatMap(stored, (clone) => runSameRow(clone.value.installed, clone, drawn, c)),
	oracle: {
		kind: "universal",
		name: "the one key no clause fails; no read of Live per key but the walk"
	},
	box: "3,000 keys of one kind, one clause only the last passes and an owner~ clause every key's owner matches, in each pg_class state",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/sql/same-row.ts",
			original: "\tconst statement = sameRowFolded(bound.statement, identical, keyed)\n",
			replacement: "\tconst statement = bound.statement\n",
			why: "No test of a level's own row folded: each key's filter reads Live again at its key, twice, a subplan a key."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original:
				"\t\treturn held !== undefined && keysOf(held).some((key) => key.every((c) => columns.has(c)))\n",
			replacement: "\t\treturn false\n",
			why: "A unique key the test's equalities hold ignored: the creation arm, which reads a column past the key, reads Live again at each key."
		},
		{
			file: "packages/engine/src/sql/same-row.ts",
			original: "\t\t\t\t\tfolding.equal(a, other, { table: o.alias, column: driven.name })\n",
			replacement: "\t\t\t\t\tother.table === o.alias && other.column === driven.name\n",
			why: "A leaf equated to the walked row only through a derived table's output taken for another row: the owner arm's entry, read at the matched clause's key, reads Live again at each key."
		},
		{
			file: "packages/engine/src/sql/same-row.ts",
			original: '\tconst folded = foldedLeaf(core, folding, "exact")\n',
			replacement:
				'\tconst folded = core.among.length < 0 ? foldedLeaf(core, folding, "exact") : undefined\n',
			why: "A leaf keyed at the walked row folded only under a test read for existence: the owner arm's entry, beneath its clause's derived rows, reads Live again at each key."
		}
	]
})
