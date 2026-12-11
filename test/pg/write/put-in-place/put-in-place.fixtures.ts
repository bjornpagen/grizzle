/** What the property of put-in-place.test.ts reads: its schema, its box, and each case's run. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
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
import { query, v } from "#compiler/public/query.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import { toastLengths, toastText } from "#test/support/oracle/gen/toast.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A learner's latest presence by its key, its sign, its tick and its note the payload, no column of it indexed: metis's
 * PresenceLatest in small, which every beacon puts, with a note PostgreSQL stores out of line, an unbounded text past
 * the TOAST threshold.
 */
const Latest = relation(
	"Latest",
	{ child: int8, sign: int8, tick: int8, note: str.regex("^.*$", "su") },
	["child"]
)

/** Latest, mutable, in the unit of its child. */
const build = (name: string) =>
	schema(name, [Latest], [unit("Child", { child: int8 }, "keyed"), mutable(Latest)])

type Schema = ReturnType<typeof build>

/** A fact of Latest as the ChangeSet states it. */
interface Fact {
	readonly child: bigint
	readonly sign: bigint
	readonly tick: bigint
	readonly note: string
}

/** How a case's put states its facts: an array, or a query of a relation parameter, a described member. */
type Form = "enumerated" | "described"

/**
 * A case: the children stored, `n`, child i at sign 0, tick 0 and its own TOAST-sized note; how many of them the put
 * changes, `changed`, the first ones, each to tick 1, its note as stored; and the form the put takes. The put states
 * every stored child, so every unchanged one is an occupant equal to its fact.
 */
interface InPlaceCase {
	readonly n: 8 | 32
	readonly changed: 1 | 8
	readonly form: Form
}

export const inPlaceGen: Gen<InPlaceCase> = (s) => ({
	n: s.draw(element([8, 32] as const)),
	changed: s.draw(element([1, 8] as const)),
	form: s.draw(element(["enumerated", "described"] as const))
})

export type InPlaceFeature = `a put ${Form} updates in place`

/** Child i's note: incompressible, so PostgreSQL stores it out of line. */
const noteOf = (i: number): string => toastText(i + 1, toastLengths[0] ?? 2_100)

/** The stored facts: child i at sign 0, tick 0, with its note. */
const storedFacts = (n: number): ReadonlyArray<Fact> =>
	Arr.map(indices(n), (i): Fact => ({ child: BigInt(i + 1), sign: 0n, tick: 0n, note: noteOf(i) }))

/** The facts put: each child as stored, the first `changed` at tick 1. */
const putFacts = (c: InPlaceCase): ReadonlyArray<Fact> =>
	Arr.map(indices(c.n), (i): Fact => ({
		child: BigInt(i + 1),
		sign: 0n,
		tick: i < c.changed ? 1n : 0n,
		note: noteOf(i)
	}))

/** Latest's facts of the relation parameter `rows`, a described member. */
const rowsOf = (S: Schema) =>
	query(S).rule((r) => {
		const { child, sign, tick, note } = v(Latest, "row")
		return r
			.match(r.relation("rows", Latest.fields), { child, sign, tick, note })
			.find({ child, sign, tick, note })
	})

/** The put of a case and the parameters its call binds. */
const putOf = (S: Schema, c: InPlaceCase) => {
	switch (c.form) {
		case "enumerated":
			return { put: ChangeSet.empty(S).put(Latest, putFacts(c)), params: {} }
		case "described":
			return { put: ChangeSet.empty(S).put(Latest, rowsOf(S)), params: { rows: putFacts(c) } }
	}
}

/** A ChangeSet applied with `params`, accepted. */
const applied = (db: OpenedDb, changes: unknown, params: ParamMap, what: string) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply(params)
		assert.equal(outcome.value._tag, "accepted", `${what} is accepted`)
		return observed
	})

/**
 * One case on a fresh installation: the children stored; the put applied, its statements' text holding no DELETE and
 * one ON CONFLICT DO UPDATE; then Latest's one page and its primary key's one leaf read as stored (pageinspect): each
 * changed child's live row a heap-only tuple, the update of the row in place on its page with no index entry of its own,
 * and the primary key holding exactly one entry for each child, none for a row deleted and inserted again; each note's
 * out-of-line value the one stored before the put (pg_column_toast_chunk_id), the unchanged field given the stored datum
 * and its TOAST chunks never written again; and Latest holding exactly the facts put.
 */
export const runInPlace = (c: InPlaceCase, noteReached: (f: InPlaceFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("PutInPlace"), "putinplace", {
				programs: {},
				writes: { Latest: "write" },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			yield* applied(
				db,
				ChangeSet.empty(S).insert(Latest, storedFacts(c.n)),
				{},
				"the stored children"
			)
			const substrate = yield* Substrate
			const table = fx.table("Latest")
			/** Each child's note's TOAST value id, in child order. */
			const chunks = substrate.admin.queryValues(
				`SELECT child::text AS c, pg_catalog.pg_column_toast_chunk_id(note)::text AS t FROM ${table} ORDER BY child`,
				[]
			)
			const before = yield* chunks
			const { put, params } = putOf(S, c)
			const observed = yield* applied(db, put, params, "the put")
			const texts = Arr.map(observed.statements, (s) => s.sql)
			assert.deepEqual(
				Arr.filter(texts, Str.includes("DELETE FROM")),
				[],
				`a ${c.form} put's statements, no DELETE among them`
			)
			assert.equal(
				Arr.filter(texts, (t) => Str.includes("ON CONFLICT")(t) && Str.includes("DO UPDATE")(t))
					.length,
				1,
				`a ${c.form} put's statements, one ON CONFLICT DO UPDATE among them`
			)
			const after = yield* chunks
			assert.deepEqual(
				after,
				before,
				`a ${c.form} put of ${c.n} children changing ${c.changed}: each note's out-of-line value the one stored before it`
			)
			yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pageinspect")
			/** pageinspect's functions, in the schema its extension is installed in. */
			const [heapOnly, entries] = yield* substrate.superuserRead((rows) =>
				Effect.gen(function* () {
					const at = yield* rows(
						"SELECT extnamespace::pg_catalog.regnamespace::text FROM pg_catalog.pg_extension WHERE extname = 'pageinspect'"
					)
					const ns = String(at[0]?.[0])
					return yield* Effect.all([
						rows(
							`SELECT count(*)::text FROM ${ns}.heap_page_items(${ns}.get_raw_page('${table}', 0)) WHERE t_infomask2 & 32768 <> 0`
						),
						rows(
							`SELECT count(*)::text FROM ${ns}.bt_page_items((SELECT indexrelid::pg_catalog.regclass::text FROM pg_catalog.pg_index WHERE indrelid = '${table}'::pg_catalog.regclass AND indisprimary), 1)`
						)
					])
				})
			)
			assert.deepEqual(
				{ heapOnly: heapOnly[0]?.[0], entries: entries[0]?.[0] },
				{ heapOnly: String(c.changed), entries: String(c.n) },
				`a ${c.form} put of ${c.n} children changing ${c.changed}: each changed row a heap-only tuple, updated in place, and one primary key entry for each child`
			)
			const stored = yield* substrate.admin.queryValues(
				`SELECT child::text AS c, sign::text AS s, tick::text AS t, note AS n FROM ${table} ORDER BY child`,
				[]
			)
			assert.deepEqual(
				stored,
				Arr.map(putFacts(c), (f) => [String(f.child), String(f.sign), String(f.tick), f.note]),
				"Latest holds exactly the facts put"
			)
			noteReached(`a put ${c.form} updates in place`)
		})
	)
