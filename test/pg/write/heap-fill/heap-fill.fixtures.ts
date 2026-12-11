/** What the property of heap-fill.test.ts reads: its schema, its box, and each case's run. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openFull,
	type OpenedDb
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int8 } from "#compiler/public/fields.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A learner's latest presence by its key, its sign and its tick the payload, no column of it indexed: metis's
 * PresenceLatest in small, which every beacon puts, its row three int8 columns, 48 bytes as a page stores it.
 */
const Latest = relation("Latest", { child: int8, sign: int8, tick: int8 }, ["child"])

/** Latest, mutable, in the unit of its child. */
const build = (name: string) =>
	schema(name, [Latest], [unit("Child", { child: int8 }, "keyed"), mutable(Latest)])

/** A fact of Latest as the ChangeSet states it. */
interface Fact {
	readonly child: bigint
	readonly sign: bigint
	readonly tick: bigint
}

/**
 * A case: the pages of rows stored, `pages`, each as many rows as Latest's fill leaves a page (75: a page of 8,168
 * bytes past its header holds 75 rows with room for a second version of each, 2 x (48 + 4) bytes and a redirect's line
 * pointer per row), child i at tick 0.
 */
interface FillCase {
	readonly pages: 1 | 2 | 4
}

/** The rows one page of Latest holds at its fill (physical/ddl/fill.ts rowsPerPage of its 48-byte row). */
const rowsPerPage = 75

export const fillGen: Gen<FillCase> = (s) => ({ pages: s.draw(element([1, 2, 4] as const)) })

export type FillFeature = `${FillCase["pages"]} pages of rows each updated once in place`

const facts = (n: number, tick: bigint): ReadonlyArray<Fact> =>
	Arr.map(indices(n), (i): Fact => ({ child: BigInt(i + 1), sign: 0n, tick }))

/** A ChangeSet applied with `params`, accepted. */
const applied = (db: OpenedDb, changes: unknown, params: ParamMap, what: string) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply(params)
		assert.equal(outcome.value._tag, "accepted", `${what} is accepted`)
		return observed
	})

/**
 * One case on a fresh installation: Latest installed with its derived fill (pg_class reloptions, fillfactor=48); its
 * pages filled with rows by one insert, every page holding the rows the fill admits; then one put of every row, each
 * changing its tick, so the statement holds every row's old version and its new one at once, no old version prunable
 * before its end. Read as stored (pageinspect): every new version a heap-only tuple, on the page its old one is on, so
 * the table holds the pages it did before the put. At PostgreSQL's own fill, 100, a page packs 157 such rows and its
 * first update past its free space moves to another page, with a new primary key entry.
 */
export const runFill = (c: FillCase, noteReached: (f: FillFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("HeapFill"), "heapfill", {
				programs: {},
				writes: { Latest: "write" },
				logins: () => []
			})
			const S = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			const substrate = yield* Substrate
			const table = fx.table("Latest")
			const options = yield* substrate.admin.queryValues(
				`SELECT pg_catalog.array_to_string(reloptions, ',') AS o FROM pg_catalog.pg_class WHERE oid = '${table}'::pg_catalog.regclass`,
				[]
			)
			assert.deepEqual(options, [["fillfactor=48"]], "Latest's table holds its derived fill")
			const n = c.pages * rowsPerPage
			yield* applied(db, ChangeSet.empty(S).insert(Latest, facts(n, 0n)), {}, "the stored rows")
			yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pageinspect")
			/** Latest's pages, and its heap-only tuples over all of them (pageinspect). */
			const read = substrate.superuserRead((rows) =>
				Effect.gen(function* () {
					const at = yield* rows(
						"SELECT extnamespace::pg_catalog.regnamespace::text FROM pg_catalog.pg_extension WHERE extname = 'pageinspect'"
					)
					const ns = String(at[0]?.[0])
					const pages = yield* rows(`SELECT (pg_catalog.pg_relation_size('${table}') / 8192)::text`)
					const heapOnly = yield* rows(
						`SELECT count(*)::text FROM pg_catalog.generate_series(0, (pg_catalog.pg_relation_size('${table}') / 8192)::int - 1) AS p, ${ns}.heap_page_items(${ns}.get_raw_page('${table}', p)) WHERE t_infomask2 & 32768 <> 0`
					)
					return { pages: String(pages[0]?.[0]), heapOnly: String(heapOnly[0]?.[0]) }
				})
			)
			const before = yield* read
			assert.deepEqual(
				before,
				{ pages: String(c.pages), heapOnly: "0" },
				`${n} rows fill ${c.pages} pages at the fill`
			)
			yield* applied(db, ChangeSet.empty(S).put(Latest, facts(n, 1n)), {}, "the put")
			const after = yield* read
			assert.deepEqual(
				after,
				{ pages: String(c.pages), heapOnly: String(n) },
				`a put of ${n} rows over ${c.pages} pages: every new version a heap-only tuple on its old one's page`
			)
			noteReached(`${c.pages} pages of rows each updated once in place`)
		})
	)
