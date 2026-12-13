/**
 * A staged call's work per item is flat in its size, up to the widest call (lane COPY-PROOF): Timeback's metadata write
 * (staged-plans.fixtures.ts) called at each of `callSizes` items, each of ten metadata strings, each call over items of
 * its own, on one Db of one kept session. The calls below the widest run under the Db's transport narrowed so every
 * input stages (runtime/write/transport.ts narrowed), so each size is the staged path's; the widest, `mostItems` items,
 * 9.35 million facts, runs under the transport in force, which must stage it by itself: PostgreSQL's Bind cannot take
 * it (its statement 2 alone would bind 1.86 GB, past 1 GB).
 *
 * The law is in counted work, never time: a time per item on a shared cluster prices its cache and its checkpoints, not
 * the engine. Read around each call on the call's own backend, its statistics flushed (pg_stat_force_next_flush, as
 * test/support/history-invariant.ts reads a call), over the installation's relations:
 * - **Descents per item do not grow.** An index's descents are its scans and the rows its table took (each insert
 *   descends each of its indexes once): per item they are the write's own, a probe or an entry for each fact, plus the
 *   statements' few fixed scans, so a wider call's descents per item are at most the smallest call's.
 * - **Each descent reads its index's height.** Every B-tree index's blocks read are at most its descents times its height
 *   after the call (pageinspect bt_metap: its fast root's level, plus its leaf), and three blocks for each page it grew by
 *   (a split reads its page, its new sibling and its parent). So blocks per item grow with log n alone, by one level at
 *   most from 20,000 items to 850,000: the 4/3 a time ratio cannot price on a shared cluster.
 * - **Bookkeeping is a constant a call.** Every other index of the installation, the ledger's and the sessions', which a
 *   call reads for its fence and its entry, reads the same blocks at every size: no bookkeeping grows with the items.
 *
 * Measured, never asserted (lane COPY-PROOF, 2026-12-12, this case's first run): wall time per item 305 µs at 20,000,
 * 400 at 200,000, 421 at 400,000, 603 at 850,000, and peak resident memory past each call's start 75, 358, 588 and
 * 1,149 MiB, whose bound lands with the facts' order index (lane FACTS-INDEX).
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rec, Result, String as Str } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import { oneShotStatement, rowsAlone, unbounded } from "#adapter/wire/batch.ts"
import { quoteString } from "#compiler/core/text.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { narrowed } from "#compiler/plan/change.ts"
import {
	callSizes,
	itemRelations,
	mostItems,
	programsOf,
	stagedTemplate,
	worldOf
} from "#test/pg/write/staged-plans/staged-plans.fixtures.ts"
import { writeOnce } from "#test/support/calls.ts"
import { bounded, leaseOf } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { stagingBounds } from "#test/support/oracle/write/run.ts"
import { defaultPool, poolFor } from "#test/support/pg/adapter/support.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import { testSql } from "#test/support/sql.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Strings in each item's metadata: Timeback's widest. */
const strings = 10

/**
 * The CPU the case's process tree may spend: every call's host forming and copying, `callSizes`' 1.47 million items.
 *
 * @limitKind measured
 * @owner test/pg/write/staged-plans/staged-call.test.ts
 * @unit CPU milliseconds of the case's process tree
 * @scope one case: the four calls in turn
 * @observed 2026-12-12 09:40 to 10:20 UTC, one run, grizzle at the COPY landing stack (yozlqsru 95dcf9f6) with lane
 *   COPY-PROOF's change; metis-box, load from other lanes
 * @result 331 s of the case's process tree's CPU; per item 305 µs at 20,000, 400 at 200,000, 421 at 400,000, 603 at
 *   850,000 wall; every call committed
 * @decision 700 s, twice the observed, which a run on a loaded machine meets; a case past it hangs rather than runs slowly
 * @revalidate a change of `callSizes`, of the write's shape, or of the staged path's host work
 */
const callsCpu = 700_000

/** The call of `items` items from item `first`: every edit read at change 0, its metadata and strings at change 1. */
const callOf = (first: number, items: number) => {
	const texts = Arr.makeBy(strings, (k) => ({
		path: `field${Str.padStart(2, "0")(String(k))}`,
		value: `value ${String(k)} of an item's metadata`
	}))
	const value = jsonText(Rec.fromEntries(Arr.map(texts, (s) => [s.path, s.value] as const)))
	const identifiers = Array.from({ length: items }, (_, k) => String(first + k + 1))
	return {
		params: { edits: Arr.map(identifiers, (identifier) => ({ identifier, read: 0n })) },
		facts: {
			insert: {
				Metadata: Arr.map(identifiers, (identifier) => ({ identifier, seq: 1n, value })),
				MString: Arr.flatMap(identifiers, (identifier) =>
					Arr.map(texts, (s) => ({ identifier, seq: 1n, depth: 1n, path: s.path, value: s.value }))
				)
			}
		}
	}
}

/**
 * One index's counts around a call: its table, whether that table is the write's own, its scans, its blocks read, its
 * pages, its height after.
 */
interface IndexWork {
	readonly index: string
	readonly table: string
	readonly own: boolean
	readonly scans: number
	readonly blocks: number
	readonly pages: number
	readonly height: number
}

/** The relations' counts the law reads, by name: each table's rows taken, each index's work (IndexWork). */
interface Reading {
	readonly inserted: ReadonlyMap<string, number>
	readonly indexes: ReadonlyArray<IndexWork>
}

/**
 * Every B-tree index of the installation, each read with its counts, pages and height (bt_metap), and whether its table
 * is one of the write's own (`itemRelations`), whose work the call's items do; the others are the bookkeeping a call
 * does whatever its size (the ledger's fence, the session's entry).
 */
const readingOf = (installed: Installed, pageinspect: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const n = namesOf(installed)
		const schemas = `ARRAY[${Arr.join(Arr.map(installed.installation.names.installed.schemas, quoteString), ", ")}]::pg_catalog.text[]`
		const tables = `ARRAY[${Arr.join(
			Arr.map(itemRelations, (r) => `${quoteString(n.table(r))}::pg_catalog.regclass`),
			", "
		)}]`
		const inserted = yield* substrate.superuserRead((rows) =>
			rows(
				`SELECT s.relname::pg_catalog.text, s.n_tup_ins::pg_catalog.text FROM pg_catalog.pg_stat_user_tables AS s WHERE s.schemaname = ANY (${schemas})`
			)
		)
		const indexes = yield* substrate.superuserRead((rows) =>
			rows(`WITH b AS MATERIALIZED (
					SELECT i.indexrelid, i.relid, i.indexrelname::pg_catalog.text AS name, i.relname::pg_catalog.text AS "table",
						i.idx_scan, io.idx_blks_hit + io.idx_blks_read AS blocks
					FROM pg_catalog.pg_stat_user_indexes AS i
					JOIN pg_catalog.pg_statio_user_indexes AS io ON io.indexrelid = i.indexrelid
					JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid
					JOIN pg_catalog.pg_am AS a ON a.oid = c.relam
					WHERE i.schemaname = ANY (${schemas}) AND a.amname = 'btree')
				SELECT b.name, b."table", (b.relid = ANY (${tables}))::pg_catalog.text, b.idx_scan::pg_catalog.text, b.blocks::pg_catalog.text,
					(pg_catalog.pg_relation_size(b.indexrelid) / 8192)::pg_catalog.text,
					((${pageinspect}.bt_metap(b.indexrelid::pg_catalog.regclass::pg_catalog.text)).fastlevel + 1)::pg_catalog.text
				FROM b`)
		)
		return {
			inserted: new Map(Arr.map(inserted, ([name, rows]) => [String(name), Number(rows)] as const)),
			indexes: Arr.map(indexes, ([index, table, own, scans, blocks, pages, height]) => ({
				index: String(index),
				table: String(table),
				own: own === "true",
				scans: Number(scans),
				blocks: Number(blocks),
				pages: Number(pages),
				height: Number(height)
			}))
		} satisfies Reading
	})

/**
 * One call's counted work: its items, its descents over the write's own indexes, each of them past its height's bound,
 * and the blocks each bookkeeping index read, by name.
 */
interface Work {
	readonly items: number
	readonly descents: number
	readonly over: ReadonlyArray<string>
	readonly bookkeeping: ReadonlyMap<string, number>
}

/** The work of a call between two readings (see the header). */
const workOf = (items: number, before: Reading, after: Reading): Work => {
	const was = new Map(Arr.map(before.indexes, (i) => [i.index, i] as const))
	const inserted = (table: string) =>
		(after.inserted.get(table) ?? 0) - (before.inserted.get(table) ?? 0)
	let descents = 0
	const over: Array<string> = []
	const bookkeeping = new Map<string, number>()
	for (const now of after.indexes) {
		const then = defined(was.get(now.index), `${now.index} read before the call`)
		const blocks = now.blocks - then.blocks
		if (!now.own) {
			bookkeeping.set(now.index, blocks)
			continue
		}
		const own = now.scans - then.scans + inserted(now.table)
		const bound = own * now.height + 3 * (now.pages - then.pages)
		descents += own
		if (blocks > bound) {
			over.push(
				`${now.index}: ${String(blocks)} blocks read for ${String(own)} descents of height ${String(now.height)} and ${String(now.pages - then.pages)} new pages, past its ${String(bound)}`
			)
		}
	}
	return { items, descents, over, bookkeeping }
}

/** A staged call's descents per item do not grow with its size, and each descent reads its index's height. */
export const aStagedCallsWorkPerItemIsFlatInItsSizeUpToTheWidestCall = property.exhaust(
	finite((s) => s.draw((_) => mostItems)),
	{
		box: `calls of ${Arr.join(Arr.map(callSizes, String), ", ")} items of ${String(strings)} strings each`,
		needs: Substrate.oneOf({ staged: stagedTemplate }, Substrate.fresh),
		caseDeadline: callsCpu,
		situations: [],
		check: (templates) => () =>
			Effect.scoped(
				Effect.gen(function* () {
					const taken = yield* templates.staged
					yield* Effect.provideService(
						Effect.gen(function* () {
							const installed = taken.value.installed
							const substrate = yield* Substrate
							yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pageinspect")
							const [inspect] = yield* substrate.superuserRead((rows) =>
								rows(
									"SELECT pg_catalog.quote_ident(n.nspname) FROM pg_catalog.pg_extension AS e JOIN pg_catalog.pg_namespace AS n ON n.oid = e.extnamespace WHERE e.extname = 'pageinspect'"
								)
							)
							const pageinspect = String(defined(inspect?.[0], "pageinspect's schema"))
							const world = worldOf(installed.declared)
							const db = yield* Effect.orDie(openServedDb(installed, world.server.roles.app, {}))
							const loaded = yield* Effect.orDie(db.load(programsOf(installed.declared)))
							const pool = yield* poolFor(installed.as(world.server), {
								...defaultPool,
								seal: db.ctx.pool.seal,
								pool: { kind: "kept", max: 1 }
							})
							const kept = { ...db.ctx, pool }
							const edit = member(loaded, "edit")
							const inForce = memberCalls(kept, edit)
							const staged = memberCalls(
								{
									...kept,
									wire: { ...kept.wire, transport: narrowed(kept.wire.transport, stagingBounds) }
								},
								edit
							)
							/** The kept session's pending statistics flushed: every call of the Db runs on it. */
							const flushed = leaseOf(pool).pipe(
								Effect.flatMap((session) =>
									rowsAlone(
										session,
										oneShotStatement(testSql("SELECT pg_catalog.pg_stat_force_next_flush()"), []),
										unbounded
									)
								),
								Effect.scoped,
								Effect.orDie,
								Effect.asVoid
							)
							/**
							 * One staged call of one item before any is measured, so the session has made its stages and prepared
							 * its statements, work a session does once and no measured call does.
							 */
							const warmed = yield* Effect.result(writeOnce(staged)(callOf(0, 1)).pipe(bounded))
							assert.ok(Result.isSuccess(warmed), "the warming call commits")
							const measured: Array<Work> = []
							let first = 1
							for (const items of callSizes) {
								const input = callOf(first, items)
								first += items
								yield* flushed
								const before = yield* readingOf(installed, pageinspect)
								const applied = yield* Effect.result(
									writeOnce(items === mostItems ? inForce : staged)(input).pipe(bounded)
								)
								assert.ok(
									Result.isSuccess(applied) && applied.success._tag === "accepted",
									`a call of ${String(items)} items commits, got ${Result.isSuccess(applied) ? Formatter.format(applied.success) : Formatter.format(applied.failure)}`
								)
								yield* flushed
								const after = yield* readingOf(installed, pageinspect)
								measured.push(workOf(items, before, after))
							}
							const [smallest] = measured
							for (const w of measured) {
								assert.deepEqual(
									w.over,
									[],
									`a call of ${String(w.items)} items reads each index's height a descent`
								)
								assert.ok(
									smallest === undefined ||
										w.descents * smallest.items <= smallest.descents * w.items,
									`a call of ${String(w.items)} items descended ${String(w.descents)} times, more an item than the ${String(smallest?.descents)} of ${String(smallest?.items)}`
								)
							}
						}),
						Substrate,
						taken.substrate
					)
				})
			),
		oracle: {
			kind: "specification",
			name: "every call committed, its descents per item at most the smallest's, each descent its index's height"
		},
		kept: [],
		kills: []
	}
)
