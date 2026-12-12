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
 * key folds too (title~'s form).
 *
 * Oracle: the window holds the one key no clause fails, and no node of its plan reads a stored relation once for each
 * key: the walk alone reads Live.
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
		name: "the one key no clause fails; no read of Live per key"
	},
	box: "3,000 keys of one kind, one clause only the last passes, in each pg_class state",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\tconst folded = sameRowFolded(once, identicalIn(catalog), keyedIn(catalog))\n",
			replacement: "\tconst folded = once\n",
			why: "No test of a level's own row folded: each key's filter reads Live again at its key, twice, a subplan a key."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original:
				"\t\tcatalog.table(table)?.keys.some((key) => key.every((c) => columns.has(c))) === true\n",
			replacement: "\t\tfalse\n",
			why: "A unique key the test's equalities hold ignored: the creation arm, which reads a column past the key, reads Live again at each key."
		}
	]
})
