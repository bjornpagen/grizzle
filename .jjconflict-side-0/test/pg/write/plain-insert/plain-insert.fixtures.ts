/** What the property of plain-insert.test.ts reads: its schema, its space and each case's run. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openFull,
	type OpenedDb
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int8 } from "#compiler/public/fields.ts"
import { relation, schema, unit } from "#compiler/public/schema.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A note of a child, under the unit of its child: every insertion borrows the unit exclusively at the child. */
const Note = relation("Note", { child: int8, n: int8, v: int8 }, ["child", "n"])

/** A tag, under no unit: two inserters of one tag race at its key, borrowing nothing there. */
const Tag = relation("Tag", { name: int8, v: int8 }, ["name"])

const build = (name: string) => schema(name, [Note, Tag], [unit("Child", { child: int8 }, "keyed")])

type Schema = ReturnType<typeof build>

/** Which relation a case inserts, and how many rows: some new, the stored ones repeated. */
interface PlainCase {
	readonly into: "Note" | "Tag"
	readonly n: 1 | 16
	readonly stored: 0 | 4
}

export const plainGen: Gen<PlainCase> = (s) => ({
	into: s.draw(element(["Note", "Tag"] as const)),
	n: s.draw(element([1, 16] as const)),
	stored: s.draw(element([0, 4] as const))
})

export type PlainFeature =
	`an insert into ${PlainCase["into"]} of new rows beside ${"none" | "repeats"}`

/** A ChangeSet applied with `params`, accepted or unchanged as `answer`. */
const applied = (
	db: OpenedDb,
	changes: unknown,
	params: ParamMap,
	answer: "accepted" | "unchanged",
	what: string
) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply(params)
		assert.equal(outcome.value._tag, answer, `${what} is ${answer}`)
		return observed
	})

/** The insert of rows 0 to `count` less one of a case's relation. */
const insertOf = (S: Schema, into: PlainCase["into"], count: number) =>
	into === "Note"
		? ChangeSet.empty(S).insert(
				Note,
				Arr.map(indices(count), (i) => ({ child: 1n, n: BigInt(i), v: 0n }))
			)
		: ChangeSet.empty(S).insert(
				Tag,
				Arr.map(indices(count), (i) => ({ name: BigInt(i), v: 0n }))
			)

/**
 * One case on a fresh installation: the first `stored` rows inserted; then rows 0 to `stored + n` less one inserted,
 * every stored one an exact repeat; its statements' text, and the WAL its INSERT wrote at the table, read as stored
 * (pg_walinspect, its records whose block reference names the table's relfilenode, which no concurrent writer of the
 * cluster touches): into Note, under its unit, no ON CONFLICT and no HEAP_CONFIRM, one heap INSERT record (or INSERT+INIT, the first on a fresh page) per new row; into
 * Tag, under no unit, ON CONFLICT DO SELECT and a HEAP_CONFIRM for each new row, the speculative insertion its race needs.
 */
export const runPlain = (c: PlainCase, noteReached: (f: PlainFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("PlainInsert"), "plaininsert", {
				programs: {},
				writes: { Note: "insert", Tag: "insert" },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			if (c.stored > 0) {
				yield* applied(db, insertOf(S, c.into, c.stored), {}, "accepted", "the stored rows")
			}
			const substrate = yield* Substrate
			yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pg_walinspect")
			const table = fx.table(c.into)
			/** The WAL insert position now, and the table's relfilenode. */
			const [before, node] = yield* substrate.superuserRead((rows) =>
				Effect.all([
					rows("SELECT pg_catalog.pg_current_wal_insert_lsn()::text"),
					rows(`SELECT pg_catalog.pg_relation_filenode('${table}'::pg_catalog.regclass)::text`)
				])
			)
			const observed = yield* applied(
				db,
				insertOf(S, c.into, c.stored + c.n),
				{},
				"accepted",
				`an insert into ${c.into}`
			)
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
			const texts = Arr.map(observed.statements, (s) => s.sql)
			const conflicts = Arr.filter(texts, Str.includes("ON CONFLICT")).length
			/** The joins that read an INSERT's RETURNING CTE: its name, from `"<name>"(...) AS (INSERT INTO`, read
			 * `FROM "<name>" AS "<alias>" JOIN`. */
			const returningJoins = Arr.reduce(texts, 0, (sum, text) =>
				Arr.reduce(
					Arr.map(
						Arr.fromIterable(
							Str.matchAll(regex('"(r\\d+)"\\([^)]*\\) AS \\(\\s*INSERT INTO', "g"))(text)
						),
						(m) => String(m[1])
					),
					sum,
					(n, name) =>
						n +
						Arr.filter(Arr.drop(Str.split(`FROM "${name}" AS `)(text), 1), (rest) =>
							regex('^"r\\d+" JOIN').test(rest)
						).length
				)
			)
			const plain = c.into === "Note"
			assert.deepEqual(
				{
					conflicts,
					returningJoins,
					inserted: String(
						Number(byType.get("INSERT") ?? 0) + Number(byType.get("INSERT+INIT") ?? 0)
					),
					confirmed: byType.get("HEAP_CONFIRM") ?? "0"
				},
				{
					conflicts: plain ? 0 : 1,
					returningJoins: plain ? 0 : 1,
					inserted: String(c.n),
					confirmed: plain ? "0" : String(c.n)
				},
				`an insert into ${c.into} of ${c.n} new rows beside ${c.stored} repeats: its ON CONFLICTs, and its heap INSERT and CONFIRM records at the table`
			)
			noteReached(
				`an insert into ${c.into} of new rows beside ${c.stored === 0 ? "none" : "repeats"}`
			)
		})
	)
