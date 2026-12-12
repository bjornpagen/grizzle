/**
 * A page whose order's index bounds no range its read states walks that index from its anchor, fenced from the range
 * (sql/bind.ts Binder `tableEntry`, `pageWalksPast`): the window's statement reads the walk in a derived table of its
 * own, its equalities and anchor its conditions, its rows in the order under OFFSET 0 (Binder `#walkTags`), the range
 * and the window's LIMIT above it, and no ORDER BY of the statement's own. So with no advice in force, as an
 * installation whose planAdvice is "absent" runs it (PlanetScale's), PostgreSQL pushes the range into no index of it and
 * plans the walk for the share of its rows the LIMIT asks: each window walks its index from its anchor and stops at its
 * size, each entry of the window's walk read by one window, h + n pages for every window of a range of n entries,
 * where a range of the sibling index ranged and sorted the M rows of the window for every window, M²/k for all of
 * them. Before, Timeback's exporter's window (qti-pie facet-lists.ts updatedWindowIdentifierAsc, LiveEntry of one kind
 * updated within a window of times, in identifier order) ranged its (kind, updatedAt, ...) index and sorted, 60 entries
 * a window of 3 where its walk reads 24.
 *
 * On PostgreSQL 19, Timeback's entries in small (page-walk.fixtures.ts): two kinds, 2,000 entries, update times spread
 * over the identifier order; the window in identifier order paged as a served Db pages it, from its first row and past
 * each window's last row, beside the window in update order, whose index ranges the times; in each pg_class state
 * (test/support/advice.ts PgClassState), under the cluster's effective_cache_size and one below the table.
 *
 * Oracle: a specification: the windows' rows, concatenated, are the kind's entries within the times in identifier order,
 * each once, computed from the load's formula, and the window at a position halfway in its entries there; and each window's generic plan with no advice in force, the first's and
 * the one past an anchor, sorts nothing and reads the table by one index scan, of the index whose keys lead with the
 * kind and the identifier. Stated as a cost, not a proof, and planned as a sort (page-walk.fixtures.ts `priced`): the
 * table counted empty, every path about a row; and a cache below the table, which prices each heap page the walk
 * fetches as a read of its own.
 *
 * Features: each window, each pg_class state, each cache.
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
 * window after window, and plans its walk, not a sort, with no advice in force.
 */
export const aPageWalksItsOrdersIndexFencedFromARangeItDoesNotStartAt = property.exhaust(
	finite(walkGen),
	{
		box: "each kind, window of times, page size, pg_class state and cache",
		needs: { stored: Substrate.rolledBack(walkTemplate) },
		situations: [
			"a tenth window",
			"every time window",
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
			name: "the windows' rows the kind's entries within the times in identifier order, each once; each window's generic plan with no advice a walk of the (kind, identifier, ...) index and no sort, but where the table is counted empty or the cache is below the table, a cost"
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
			}
		]
	}
)
