/** What the property of range-in-place.test.ts reads: its schema, its box, and each case's run. */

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
import { int4, range } from "#compiler/public/fields.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A stay of a room over a stretch of nights, keyed by the room and the stretch, its ref the payload: the range key no
 * two stays of one room overlap at, an exclusion constraint, which no ON CONFLICT DO UPDATE arbitrates.
 */
const Stay = relation("Stay", { room: int4, during: range(int4), ref: int4 }, ["room", "during"])

/** Stay, mutable, in the unit of its room. */
const build = (name: string) =>
	schema(name, [Stay], [unit("Room", { room: int4 }, "keyed"), mutable(Stay)])

/** A stay as the ChangeSet states it. */
interface Fact {
	readonly room: number
	readonly during: { readonly start: number; readonly end: number }
	readonly ref: number
}

/**
 * A case: the stays stored, `n`, stay i of room i over [0, 4) at ref 0; how many the put changes, `changed`, the first
 * ones, each to ref 1 at its own range. The put states every stored stay, so every unchanged one is an occupant equal to
 * its fact, and every changed one an occupant at its fact's whole key.
 */
interface RangeCase {
	readonly n: 8 | 32
	readonly changed: 1 | 8
}

export const rangeGen: Gen<RangeCase> = (s) => ({
	n: s.draw(element([8, 32] as const)),
	changed: s.draw(element([1, 8] as const))
})

export type RangeFeature = `a put of ${RangeCase["n"]} stays updates in place`

const stays = (c: RangeCase, put: boolean): ReadonlyArray<Fact> =>
	Arr.map(indices(c.n), (i): Fact => ({
		room: i + 1,
		during: { start: 0, end: 4 },
		ref: put && i < c.changed ? 1 : 0
	}))

/** A ChangeSet applied with `params`, accepted. */
const applied = (db: OpenedDb, changes: unknown, params: ParamMap, what: string) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply(params)
		assert.equal(outcome.value._tag, "accepted", `${what} is accepted`)
		return observed
	})

/**
 * One case on a fresh installation: the stays stored; the put applied, its statements' DELETE deleting no row of a
 * stay its put keeps at its range; then Stay's one page read as stored (pageinspect): each changed stay's live row a
 * heap-only tuple, updated in place on its page with no index entry of its own, where the displacing deletion of the
 * changed stay and its insert half wrote a new tuple and a new entry in the key's GiST index for each; and Stay holding
 * exactly the facts put.
 */
export const runRange = (c: RangeCase, noteReached: (f: RangeFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("RangeInPlace"), "rangeinplace", {
				programs: {},
				writes: { Stay: "write" },
				logins: () => []
			})
			const S = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			yield* applied(db, ChangeSet.empty(S).insert(Stay, stays(c, false)), {}, "the stored stays")
			const observed = yield* applied(
				db,
				ChangeSet.empty(S).put(Stay, stays(c, true)),
				{},
				"the put"
			)
			const updates = Arr.filter(
				Arr.map(observed.statements, (s) => s.sql),
				(t) => Str.includes("UPDATE ")(t)
			)
			assert.equal(updates.length, 1, "the put's statements, one UPDATE among them")
			const substrate = yield* Substrate
			const table = fx.table("Stay")
			yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pageinspect")
			const heapOnly = yield* substrate.superuserRead((rows) =>
				Effect.gen(function* () {
					const at = yield* rows(
						"SELECT extnamespace::pg_catalog.regnamespace::text FROM pg_catalog.pg_extension WHERE extname = 'pageinspect'"
					)
					const ns = String(at[0]?.[0])
					const counted = yield* rows(
						`SELECT count(*)::text FROM ${ns}.heap_page_items(${ns}.get_raw_page('${table}', 0)) WHERE t_infomask2 & 32768 <> 0`
					)
					return String(counted[0]?.[0])
				})
			)
			assert.equal(
				Number(heapOnly),
				c.changed,
				`a put of ${c.n} stays changing ${c.changed}: each changed stay a heap-only tuple, updated in place`
			)
			const stored = yield* substrate.admin.queryValues(
				`SELECT room::text AS r, lower(during)::text AS l, upper(during)::text AS u, ref::text AS f FROM ${table} ORDER BY room`,
				[]
			)
			assert.deepEqual(
				stored,
				Arr.map(stays(c, true), (f) => [
					String(f.room),
					String(f.during.start),
					String(f.during.end),
					String(f.ref)
				]),
				"Stay holds exactly the facts put"
			)
			noteReached(`a put of ${c.n} stays updates in place`)
		})
	)
