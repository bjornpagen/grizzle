/**
 * A page whose order's index bounds no range its read states walks that index from its anchor, fenced from the range
 * (sql/bind.ts Binder `tableEntry`, `pageWalksPast`), the index holding the range's column past its order, and the
 * table's key where the window reads a column the index does not hold (`walkCover`): the window's statement reads the
 * walk in a derived table of its own, its equalities and anchor its conditions, its rows in the order (Binder
 * `#walkTags`), the range and the window's LIMIT above it, and no ORDER BY of the statement's own; where the window reads
 * a column past the index, the walk is joined in a level of its own to a probe of the table at its key for each row,
 * the range between them. So with no advice in force, as an installation whose planAdvice is "absent" runs it
 * (PlanetScale's), PostgreSQL pushes the range into no index of it and plans the walk for the share of its rows the
 * LIMIT asks: each window walks its index from its anchor, reading each entry from the index alone (an Index Only
 * Scan), tests the range on what the entry holds, reads the rows it keeps again at their key, and stops at its size, each
 * entry of the window's walk read by one window, h + n pages for every window of a range of n entries, where a range of
 * the sibling index ranged and sorted the M rows of the window for every window, M²/k for all of them, and a walk that
 * delivered columns its index lacks fetched the heap's row of every entry it passed. Before, Timeback's exporter's
 * window (qti-pie facet-lists.ts updatedWindowIdentifierAsc, LiveEntry of one kind updated within a window of times, in
 * identifier order) ranged its (kind, updatedAt, ...) index and sorted, 60 entries a window of 3 where its walk reads
 * 24; walked, it fetched each of the 24 entries' rows to test its update time.
 *
 * An Index Only Scan reads no heap page of an entry whose page the visibility map proves all-visible, which a VACUUM
 * records; each case loads its rows in the transaction it rolls back, which no VACUUM may run in, so every page it
 * reads is unproven and its walk fetches each entry's row all the same. The case holds the plan's shape, an Index Only
 * Scan of the walk's index; its heap fetches are production's, none for a table at rest after autovacuum.
 *
 * On PostgreSQL 19, Timeback's entries in small (page-walk.fixtures.ts): two kinds, 2,000 entries, update times spread
 * over the identifier order; the window in identifier order paged as a served Db pages it, from its first row and past
 * each window's last row, reading the columns its walk's index holds or one past them, beside the window in update
 * order, whose index ranges the times; in each pg_class state (test/support/advice.ts PgClassState), under the
 * cluster's effective_cache_size and one below the table.
 *
 * Oracle: a specification: the windows' rows, concatenated, are the kind's entries within the times in identifier order,
 * each once, each with its own ordinal where it is read, computed from the load's formula, and the window at a position
 * halfway in its entries there; each window's generic plan with no advice in force, the first's and the one past an
 * anchor, in every state, tests the times in a filter above the walk and in no index condition of the table, and reads
 * the table again at its key at most k times, never where the walk's index holds every column the window reads; and it
 * sorts nothing and walks by an Index Only Scan the index whose keys lead with the kind and the identifier. That last is
 * stated as a cost, not a proof, and planned as a sort (page-walk.fixtures.ts `priced`): the table never vacuumed or
 * skewed, the kind's share misstated, or counted empty, every path about a row; and a cache below the table, which
 * prices each heap page the walk fetches as a read of its own.
 *
 * Features: each window, what it reads, each pg_class state, each cache.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	runWalk,
	type WalkFeature,
	walkGen,
	walkTemplate
} from "#test/pg/lower-shapes/page-walk.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A window walked past a range its order's index does not bound delivers the range's rows in its order, each once,
 * window after window, and plans its walk, not a sort, with no advice in force, reading each entry from its index
 * alone and the rows it keeps again at their key.
 */
export const aPageWalksItsOrdersIndexAloneFencedFromARangeItDoesNotStartAt = property.exhaust(
	finite(walkGen),
	{
		box: "each kind, window of times, reading, page size, pg_class state and cache",
		needs: { stored: Substrate.rolledBack(walkTemplate) },
		situations: [
			"a tenth window",
			"every time window",
			"reading the index's columns",
			"reading a column past them",
			...Arr.map(pgClassStates, (s) => `with every table ${s}` as const),
			"under the cluster's cache",
			"under below the table cache"
		] satisfies ReadonlyArray<Reached<WalkFeature>>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const clone = yield* stored
					yield* runWalk(clone.value.installed, clone, drawn, c)
				}),
		oracle: {
			kind: "specification",
			name: "the windows' rows the kind's entries within the times in identifier order, each once, each with its own ordinal; each window's generic plan with no advice the times a filter above the walk, no index condition of the table, the table read again at its key at most k times; an Index Only Scan of the (kind, identifier, ...) index and no sort, but in a priced state, a cost"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t\t!(ranged === undefined || walksFrom(index, ranged) || order.walksPast)\n",
				replacement: "\t\t\t\t!(ranged === undefined || walksFrom(index, ranged))\n",
				why: "The page seeks its range of update times and sorts what it matches, as a take does: every window's generic plan ranges the (kind, updatedAt, ...) index and sorts."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\t\torderBy: bound.walked ? [] : [...bound.leading, ...under.orderBy]\n",
				replacement: "\t\t\t\t\t\torderBy: [...bound.leading, ...under.orderBy]\n",
				why: "The window states its ORDER BY above the fence: PostgreSQL plans the walk for every row (allpaths.c set_subquery_pathlist), and the never-vacuumed table's window reads its kind by a bitmap and sorts it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t...ascending(index.covered)\n",
				replacement: "\t\t\t\t...ascending([])\n",
				why: "The walk's index holds no column past its order: the walk delivers updatedAt, which its index lacks, so its scan is a plain Index Scan fetching every entry's row it passes."
			}
		]
	}
)
