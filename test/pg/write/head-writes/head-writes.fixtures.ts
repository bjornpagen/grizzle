/** What the property of head-writes.test.ts reads: its schema, its box, and each case's run. */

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
import { instant, int4 } from "#compiler/public/fields.ts"
import { relation, schema, unit } from "#compiler/public/schema.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Three relations of a learner's scope, each with a clock, `at`, which every insert of it stamps. */
const Visit = relation("Visit", { learner: int4, n: int4, at: instant }, ["learner", "n", "at"])
const Answer = relation("Answer", { learner: int4, n: int4, at: instant }, ["learner", "n", "at"])
const Mark = relation("Mark", { learner: int4, n: int4, at: instant }, ["learner", "n", "at"])

/** The relations, in the unit of their learner, whose scope's head every clock of them stamps from. */
const build = (name: string) =>
	schema(name, [Visit, Answer, Mark], [unit("Learner", { learner: int4 }, "keyed")])

/** A case: how many of the scope's relations one call inserts a row of, each one stamping statement, and how many calls. */
interface HeadCase {
	readonly relations: 1 | 2 | 3
	readonly calls: 2 | 3
}

export const headGen: Gen<HeadCase> = (s) => ({
	relations: s.draw(element([1, 2, 3] as const)),
	calls: s.draw(element([2, 3] as const))
})

export type HeadFeature = `a call stamping ${HeadCase["relations"]} relations of one learner`

/** The call `k` of a case: a row of each of its first `relations` relations at the learner, at `n` = k. */
const callOf = (S: ReturnType<typeof build>, c: HeadCase, k: number) => {
	const rows = [{ learner: 1, n: k }]
	const one = ChangeSet.empty(S).insert(Visit, rows)
	switch (c.relations) {
		case 1:
			return one
		case 2:
			return one.insert(Answer, rows)
		case 3:
			return one.insert(Answer, rows).insert(Mark, rows)
	}
}

/** What one call wrote to the scope's head, from the WAL between its start and its end: its records by type. */
interface HeadWrites {
	readonly locks: number
	readonly updates: number
	readonly inserts: number
}

/**
 * One case on a fresh installation: `calls` calls, each inserting one row of each of the case's relations at one learner
 * and so stamping the learner's head once a statement; for each call after the first, the WAL records it wrote of the
 * head's table (pg_walinspect, as the bootstrap superuser): a heap LOCK, an UPDATE or HOT_UPDATE, an INSERT. The bound
 * (physical/ddl/stamps.ts, clocked.ts): one lock and one update of each key's head a call, whatever its statements; the
 * first call inserts the head too.
 */
export const runHead = (c: HeadCase, noteReached: (f: HeadFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("HeadWrites"), "headwrites", {
				programs: {},
				writes: { Visit: "insert", Answer: "insert", Mark: "insert" },
				logins: () => []
			})
			const S = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			const substrate = yield* Substrate
			yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pg_walinspect")
			const head = yield* substrate.superuserRead((rows) =>
				rows(
					`SELECT c.relfilenode::text, (SELECT d.oid::text FROM pg_catalog.pg_database AS d WHERE d.datname = pg_catalog.current_database()) FROM pg_catalog.pg_class AS c WHERE c.relnamespace = (SELECT v.relnamespace FROM pg_catalog.pg_class AS v WHERE v.oid = ${quoteLiteral(fx.table("Visit"))}::pg_catalog.regclass) AND c.relkind = 'r' AND pg_catalog.starts_with(c.relname, '__learner_head_')`
				)
			)
			assert.equal(head.length, 1, "the installation holds one head table, the learner scope's")
			const [filenode, database] = [String(head[0]?.[0]), String(head[0]?.[1])]
			const lsn = substrate.superuserRead((rows) =>
				Effect.map(rows("SELECT pg_catalog.pg_current_wal_insert_lsn()::text"), (r) =>
					String(r[0]?.[0])
				)
			)
			const writesBetween = (from: string, to: string) =>
				substrate.superuserRead((rows) =>
					Effect.map(
						rows(
							`SELECT count(*) FILTER (WHERE record_type = 'LOCK')::text, count(*) FILTER (WHERE record_type IN ('UPDATE', 'HOT_UPDATE'))::text, count(*) FILTER (WHERE record_type LIKE 'INSERT%')::text FROM ${walinspect}.pg_get_wal_records_info(${quoteLiteral(from)}::pg_lsn, ${quoteLiteral(to)}::pg_lsn) WHERE resource_manager IN ('Heap', 'Heap2') AND block_ref LIKE ${quoteLiteral(`%rel 1663/${database}/${filenode} %`)}`
						),
						(r): HeadWrites => ({
							locks: Number(r[0]?.[0]),
							updates: Number(r[0]?.[1]),
							inserts: Number(r[0]?.[2])
						})
					)
				)
			const calls: Array<HeadWrites> = []
			for (const k of indices(c.calls)) {
				const before = yield* lsn
				yield* applied(db, callOf(S, c, k), `call ${k}`)
				const after = yield* lsn
				const wrote = yield* writesBetween(before, after)
				calls.push(wrote)
			}
			assert.deepEqual(
				calls,
				Arr.map(indices(c.calls), (k): HeadWrites => ({
					locks: 1,
					updates: 1,
					inserts: k === 0 ? 1 : 0
				})),
				`each call stamping ${c.relations} relations of one learner locks and sets the learner's head once, the first inserting it`
			)
			noteReached(`a call stamping ${c.relations} relations of one learner`)
		})
	)

/** The schema pg_walinspect's functions stand in: the database's default, public. */
const walinspect = "public"

/** `text` as an SQL literal. */
const quoteLiteral = (text: string): string => `'${Str.replaceAll("'", "''")(text)}'`

/** A ChangeSet applied, accepted. */
const applied = (db: OpenedDb, changes: unknown, what: string) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply({})
		assert.equal(outcome.value._tag, "accepted", `${what} is accepted`)
		return observed
	})
