/** What the property of plain-upkeep.test.ts reads: its schema, its space and each case's run. */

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
import { Logic } from "#compiler/public/compute.ts"
import { int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { readerLogin } from "#test/support/serving.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A note of a child, under the unit of its child. */
const Note = relation("Note", { child: int8, n: int8, v: int8 }, ["child", "n"])

/** The notes of a value at least 0, a selection of Note's rows, which the installation stores where a served read
 * reaches it (analysis/derived/storage.ts copiedRelation, DerivedReaders): the login `serving`'s reader reads it whole
 * (test/support/serving.ts readerLogin), and its upkeep keeps it at the children a write touched. */
const built = (name: string) => {
	const base = schema(name, [Note], [unit("Child", { child: int8 }, "keyed")])
	const Kept = derived(
		"Kept",
		query(base).rule((r) => {
			const { child, n, v: x } = v(Note, "note")
			return r.match(Note, { child, n, v: x }).where(Logic.ge(x, 0n)).find({ child, n, v: x })
		})
	)
	return { top: schema.extend([base], `${name}_1`, [Kept], []), Kept }
}

const build = (name: string) => built(name).top

type Schema = ReturnType<typeof build>

/** A case: how many notes the write adds, beside how many it repeats, of one child. */
interface UpkeepCase {
	readonly n: 1 | 16
	readonly stored: 0 | 4
}

export const upkeepGen: Gen<UpkeepCase> = (s) => ({
	n: s.draw(element([1, 16] as const)),
	stored: s.draw(element([0, 4] as const))
})

export type UpkeepFeature = `an upkeep of new rows beside ${"none" | "kept ones"}`

/** A ChangeSet applied, accepted. */
const applied = (db: OpenedDb, changes: unknown, what: string) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply({})
		assert.equal(outcome.value._tag, "accepted", `${what} is accepted`)
	})

/** The insert of notes `from` to `to` less one of child 1, each of value 0. */
const notes = (S: Schema, from: number, to: number) =>
	ChangeSet.empty(S).insert(
		Note,
		Arr.map(indices(to - from), (i) => ({ child: 1n, n: BigInt(from + i), v: 0n }))
	)

/**
 * One case on a fresh installation: `stored` notes inserted, then `n` more; the WAL the second write's upkeep wrote at
 * Kept's table, read as stored (pg_walinspect, its records whose block reference names the table's relfilenode): one
 * heap INSERT record per kept row the write adds and no HEAP_CONFIRM, the upkeep's INSERT a plain one under the judge's
 * borrow; and Kept holding every note.
 */
export const runUpkeep = (c: UpkeepCase, noteReached: (f: UpkeepFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("PlainUpkeep"), "plainupkeep", {
				programs: { add: notes(build("PlainUpkeep"), 0, 1) },
				writes: {},
				logins: (name) => {
					const { top, Kept } = built(name)
					return [readerLogin(top, [Kept])]
				}
			})
			const S: Schema = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			if (c.stored > 0) {
				yield* applied(db, notes(S, 0, c.stored), "the stored notes")
			}
			const substrate = yield* Substrate
			yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pg_walinspect")
			const table = fx.table("Kept")
			const [before, node] = yield* substrate.superuserRead((rows) =>
				Effect.all([
					rows("SELECT pg_catalog.pg_current_wal_insert_lsn()::text"),
					rows(`SELECT pg_catalog.pg_relation_filenode('${table}'::pg_catalog.regclass)::text`)
				])
			)
			yield* applied(db, notes(S, c.stored, c.stored + c.n), "the new notes")
			const records = yield* substrate.superuserRead((rows) =>
				Effect.gen(function* () {
					const at = yield* rows(
						"SELECT extnamespace::pg_catalog.regnamespace::text FROM pg_catalog.pg_extension WHERE extname = 'pg_walinspect'"
					)
					const ns = String(at[0]?.[0])
					return yield* rows(
						`SELECT record_type, count(*)::text FROM ${ns}.pg_get_wal_records_info('${String(before[0]?.[0])}'::pg_catalog.pg_lsn, pg_catalog.pg_current_wal_insert_lsn()) WHERE resource_manager = 'Heap' AND block_ref ~ ('/' || '${String(node[0]?.[0])}' || '[^0-9]') GROUP BY record_type ORDER BY record_type`
					)
				})
			)
			const byType = new Map(Arr.map(records, (r) => [String(r[0]), String(r[1])] as const))
			assert.deepEqual(
				{
					inserted: String(
						Number(byType.get("INSERT") ?? 0) + Number(byType.get("INSERT+INIT") ?? 0)
					),
					confirmed: byType.get("HEAP_CONFIRM") ?? "0"
				},
				{ inserted: String(c.n), confirmed: "0" },
				`an upkeep of ${c.n} new kept rows beside ${c.stored}: its heap INSERT and HEAP_CONFIRM records at Kept's table`
			)
			const kept = yield* substrate.admin.queryValues(`SELECT count(*)::text FROM ${table}`, [])
			assert.deepEqual(kept, [[String(c.stored + c.n)]], "Kept holds every note")
			noteReached(`an upkeep of new rows beside ${c.stored === 0 ? "none" : "kept ones"}`)
		})
	)
