/** What the properties of head-writes.test.ts read: their schemas, their boxes, and each case's run. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Predicate, Record as Rec, String as Str } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openFull,
	type OpenedDb
} from "#bench/write/support/writes.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { instant, int4, place } from "#compiler/public/fields.ts"
import { relation, schema, unit } from "#compiler/public/schema.ts"
import { pgCluster } from "#test/support/env.ts"
import { openSession } from "#test/support/substrate/session.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Three relations of a learner's scope, each with a clock, `at`, which every insert of it stamps. */
const Visit = relation("Visit", { learner: int4, n: int4, at: instant }, ["learner", "n", "at"])
const Answer = relation("Answer", { learner: int4, n: int4, at: instant }, ["learner", "n", "at"])
const Mark = relation("Mark", { learner: int4, n: int4, at: instant }, ["learner", "n", "at"])

/** The relations, in the unit of their learner, whose scope's head every clock of them stamps from. */
const clocked = (name: string) =>
	schema(name, [Visit, Answer, Mark], [unit("Learner", { learner: int4 }, "keyed")])

/** A learner's tries, `n` a place whose group is the learner, which every insert of a try stamps. */
const Try = relation("Try", { learner: int4, n: place }, ["learner", "n"])

/** The tries, in the unit of their learner. */
const placed = (name: string) => schema(name, [Try], [unit("Learner", { learner: int4 }, "keyed")])

/** A case of a clock: how many of the scope's relations one call inserts a row of, each one stamping statement, and how many calls. */
interface ClockCase {
	readonly relations: 1 | 2 | 3
	readonly calls: 2 | 3
}

export const clockGen: Gen<ClockCase> = (s) => ({
	relations: s.draw(element([1, 2, 3] as const)),
	calls: s.draw(element([2, 3] as const))
})

export type ClockFeature = `a call stamping ${ClockCase["relations"]} relations of one learner`

/**
 * A case of a place: how many learners' groups one call inserts a try of, how many calls, and whether the head's table
 * is emptied, as a crash or a failover empties an unlogged table, before the last call.
 */
interface PlaceCase {
	readonly groups: 1 | 2
	readonly calls: 2 | 3
	readonly head: "kept" | "emptied"
}

export const placeGen: Gen<PlaceCase> = (s) => ({
	groups: s.draw(element([1, 2] as const)),
	calls: s.draw(element([2, 3] as const)),
	head: s.draw(element(["kept", "emptied"] as const))
})

export type PlaceFeature =
	| `a call stamping ${PlaceCase["groups"]} groups of a place`
	| "a place's head emptied before a call, as a crash or a failover to a promoted replica leaves it"

/** What one call wrote to a head's table, from the WAL between its start and its end: its records by type. */
interface HeadWrites {
	readonly locks: number
	readonly updates: number
	readonly inserts: number
}

/**
 * One case on a fresh installation of `installed`, whose one head table's name starts with `prefix`: `calls` calls,
 * the call `k` being `callOf(k)`, the head's table emptied before each call `truncated` names, as crash recovery and a
 * failover to a promoted replica leave an unlogged table: every row deleted by the bootstrap superuser, since the
 * installation refuses a TRUNCATE of any table and no test switches its triggers off, so the call meets the same state,
 * no head row at any key; for each call, the WAL records it wrote of the head's table as it stands then
 * (pg_walinspect, as the bootstrap superuser): a heap LOCK, an UPDATE or HOT_UPDATE, an INSERT; asserted equal to
 * `due(k)`; then `stored`, read of the relations' tables, each by its relation's name, before the installation is dropped.
 */
const runCalls = <S extends ReturnType<typeof clocked> | ReturnType<typeof placed>>(spec: {
	readonly build: (name: string) => S
	readonly label: string
	readonly writes: Readonly<Record<string, "insert">>
	readonly prefix: string
	readonly calls: number
	readonly callOf: (S: S, k: number) => unknown
	readonly truncated: ReadonlyArray<number>
	readonly due: (k: number) => HeadWrites
	readonly what: string
	readonly stored: (table: (relation: string) => string) => Effect.Effect<void, never, Substrate>
}) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(spec.build("HeadWrites"), spec.label, {
				programs: {},
				writes: spec.writes,
				logins: () => []
			})
			const S = spec.build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			const substrate = yield* Substrate
			yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pg_walinspect")
			const walinspect = yield* extensionSchema("pg_walinspect")
			const [first] = Rec.keys(spec.writes)
			const head = yield* substrate.superuserRead((rows) =>
				rows(
					`SELECT c.oid::pg_catalog.regclass::pg_catalog.text, (SELECT d.oid::text FROM pg_catalog.pg_database AS d WHERE d.datname = pg_catalog.current_database()) FROM pg_catalog.pg_class AS c WHERE c.relnamespace = (SELECT v.relnamespace FROM pg_catalog.pg_class AS v WHERE v.oid = ${quoteLiteral(fx.table(String(first)))}::pg_catalog.regclass) AND c.relkind = 'r' AND pg_catalog.starts_with(c.relname, ${quoteLiteral(spec.prefix)})`
				)
			)
			assert.equal(head.length, 1, `the installation holds one head table, ${spec.prefix}…`)
			const [table, database] = [String(head[0]?.[0]), String(head[0]?.[1])]
			/** The head's file as it stands, which a TRUNCATE replaces. */
			const filenode = substrate.superuserRead((rows) =>
				Effect.map(
					rows(
						`SELECT pg_catalog.pg_relation_filenode(${quoteLiteral(table)}::pg_catalog.regclass)::text`
					),
					(r) => String(r[0]?.[0])
				)
			)
			const lsn = substrate.superuserRead((rows) =>
				Effect.map(rows("SELECT pg_catalog.pg_current_wal_insert_lsn()::text"), (r) =>
					String(r[0]?.[0])
				)
			)
			const writesBetween = (from: string, to: string, file: string) =>
				substrate.superuserRead((rows) =>
					Effect.map(
						rows(
							`SELECT count(*) FILTER (WHERE record_type = 'LOCK')::text, count(*) FILTER (WHERE record_type IN ('UPDATE', 'HOT_UPDATE'))::text, count(*) FILTER (WHERE record_type LIKE 'INSERT%')::text FROM ${walinspect}.pg_get_wal_records_info(${quoteLiteral(from)}::pg_lsn, ${quoteLiteral(to)}::pg_lsn) WHERE resource_manager IN ('Heap', 'Heap2') AND block_ref LIKE ${quoteLiteral(`%rel 1663/${database}/${file} %`)}`
						),
						(r): HeadWrites => ({
							locks: Number(r[0]?.[0]),
							updates: Number(r[0]?.[1]),
							inserts: Number(r[0]?.[2])
						})
					)
				)
			const calls: Array<HeadWrites> = []
			for (const k of indices(spec.calls)) {
				if (spec.truncated.includes(k)) {
					yield* substrate.superuser(`DELETE FROM ${table}`)
				}
				const file = yield* filenode
				const before = yield* lsn
				yield* applied(db, spec.callOf(S, k), `call ${k}`)
				const after = yield* lsn
				const wrote = yield* writesBetween(before, after, file)
				calls.push(wrote)
			}
			assert.deepEqual(calls, Arr.map(indices(spec.calls), spec.due), spec.what)
			yield* spec.stored((relation) => fx.table(relation))
		})
	)

/** The call `k` of a clock's case: a row of each of its first `relations` relations at the learner, at `n` = k. */
const clockCall = (S: ReturnType<typeof clocked>, c: ClockCase, k: number) => {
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

/**
 * A clock's case: each call inserts one row of each of the case's relations at one learner and so stamps the learner's
 * head once a statement. The bound (physical/ddl/stamps.ts, clocked.ts): one update of each key's head a call, whatever
 * its statements, and at most two heap locks: the first guard's, which the call's stamp took already but for the first
 * call's, whose stamp inserted the head, and the second guard's of the version the first guard wrote, which PostgreSQL
 * locks before it reads the arbiter's WHERE (src/backend/executor/nodeModifyTable.c ExecOnConflictUpdate) and every
 * later guard finds locked already: no index probe and no update, where reading first whether its transaction set the
 * head is a B-tree descent a key.
 */
export const runClock = (c: ClockCase, noteReached: (f: ClockFeature) => void) =>
	Effect.tap(
		runCalls({
			build: clocked,
			label: "headwrites",
			writes: { Visit: "insert", Answer: "insert", Mark: "insert" },
			prefix: "__learner_head_",
			calls: c.calls,
			callOf: (S, k) => clockCall(S, c, k),
			truncated: [],
			due: (k) => ({ locks: Math.min(c.relations, 2), updates: 1, inserts: k === 0 ? 1 : 0 }),
			stored: () => Effect.void,
			what: `each call stamping ${c.relations} relations of one learner sets the learner's head once and locks it at most twice, the first inserting it`
		}),
		() => Effect.sync(() => noteReached(`a call stamping ${c.relations} relations of one learner`))
	)

/**
 * A place's case: each call inserts one try of each of the case's learners, so stamps each learner's group once. The
 * bound (physical/ddl/stamps.ts): the place is read from the group's rows and its head holds no state, so its table is
 * unlogged and a call writes no WAL of it, its lock and the insert of a head it meets missing alike; and the head
 * emptied before a call, its rows gone as a crash or a failover leaves an unlogged table, every group's places still
 * run 0, 1, … one a call, gapless.
 */
export const runPlace = (c: PlaceCase, noteReached: (f: PlaceFeature) => void) =>
	runCalls({
		build: placed,
		label: "placewrites",
		writes: { Try: "insert" },
		prefix: "__head_try_",
		calls: c.calls,
		callOf: (S, _k) =>
			ChangeSet.empty(S).insert(
				Try,
				Arr.map(indices(c.groups), (g) => ({ learner: g + 1 }))
			),
		truncated: c.head === "emptied" ? [c.calls - 1] : [],
		due: () => ({ locks: 0, updates: 0, inserts: 0 }),
		what: `each call stamping ${c.groups} groups of a place writes no WAL of its unlogged head`,
		stored: (table) =>
			Effect.gen(function* () {
				const substrate = yield* Substrate
				const tries = yield* Effect.orDie(
					substrate.superuserRead((rows) =>
						rows(
							`SELECT t.learner::text, pg_catalog.array_agg(t.n ORDER BY t.n)::text FROM ${table("Try")} AS t GROUP BY t.learner ORDER BY t.learner`
						)
					)
				)
				const gapless = `{${Arr.join(Arr.map(indices(c.calls), String), ",")}}`
				assert.deepEqual(
					tries,
					Arr.map(indices(c.groups), (g) => [String(g + 1), gapless]),
					"each group's places run 0, 1, … one a call, gapless"
				)
				noteReached(`a call stamping ${c.groups} groups of a place`)
				if (c.head === "emptied") {
					noteReached(
						"a place's head emptied before a call, as a crash or a failover to a promoted replica leaves it"
					)
				}
			})
	})

/** A case of a place's read: how many tries its group holds stored before the call that stamps it. */
interface ReadCase {
	readonly stored: 10 | 3000
}

export const readGen: Gen<ReadCase> = (s) => ({ stored: s.draw(element([10, 3000] as const)) })

export type ReadFeature = `a group of ${ReadCase["stored"]} stored places`

/**
 * A place's read on a fresh installation: the group of learner 1 holding `stored` tries, places 0 to `stored` - 1,
 * written by the owner; then one call inserting a try of it, stamped `stored`. The read of the group's greatest place,
 * the stamp's statement over Try's table, `ORDER BY "n" DESC LIMIT 1` (physical/ddl/stamps.ts), its blocks hit or read
 * as pg_stat_statements counts them, is one descent of Try's primary key, the group a prefix of it, to the group's last
 * entry, and one heap page of its row: at most the key's levels above its leaves, plus one leaf, plus one heap page
 * (pageinspect bt_metap), whatever the group holds.
 */
export const runPlaceRead = (c: ReadCase, noteReached: (f: ReadFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const fx = yield* installWrites(placed("HeadWrites"), "placereads", {
				programs: {},
				writes: { Try: "insert" },
				logins: () => []
			})
			for (const setting of tracked) {
				yield* substrate.admin.query(
					`ALTER DATABASE ${quoteIdent(substrate.database)} SET ${setting}`,
					[]
				)
			}
			const S = placed(fx.installed.declared)
			const tries = fx.table("Try")
			yield* substrate.superuser(
				`INSERT INTO ${tries} SELECT 1, n FROM pg_catalog.generate_series(0, ${c.stored - 1}) AS g (n)`
			)
			yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pageinspect")
			const pageinspect = yield* extensionSchema("pageinspect")
			const [levels, relname] = yield* substrate.superuserRead((rows) =>
				Effect.map(
					rows(
						`SELECT m.level::text, c.relname::text FROM pg_catalog.pg_class AS c, ${pageinspect}.bt_metap((SELECT i.indexrelid::pg_catalog.regclass::pg_catalog.text FROM pg_catalog.pg_index AS i WHERE i.indrelid = c.oid AND i.indisprimary)) AS m WHERE c.oid = ${quoteLiteral(tries)}::pg_catalog.regclass`
					),
					(r) => [Number(r[0]?.[0]), String(r[0]?.[1])] as const
				)
			)
			const db = yield* openFull(fx, S)
			yield* applied(db, ChangeSet.empty(S).insert(Try, [{ learner: 1 }]), "the stamping call")
			const statistics = yield* openSession(substrate.cluster, {
				database: pgCluster.owner,
				credentials: substrate.owner,
				label: "statement statistics"
			})
			const rows = yield* statistics.values(
				"SELECT coalesce(sum(s.calls), 0)::text, coalesce(sum(s.shared_blks_hit + s.shared_blks_read), 0)::text FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text AND NOT s.toplevel AND pg_catalog.strpos(s.query, 'DESC LIMIT') > 0 AND pg_catalog.strpos(s.query, pg_catalog.quote_ident($2::text)) > 0",
				[substrate.database, relname]
			)
			const [calls, blocks] = Arr.map(
				Arr.flatMap(rows, (row) => Arr.filter(row, Predicate.isString)),
				Number
			)
			assert.equal(calls, 1, "the call stamps its group once, one read of its greatest place")
			assert.ok(
				(blocks ?? Number.POSITIVE_INFINITY) <= levels + 2,
				`the read of a group of ${c.stored} places touches ${blocks} blocks, where one descent of the key (${levels} levels above its leaves, a leaf) and a heap page are ${levels + 2}`
			)
			noteReached(`a group of ${c.stored} stored places`)
		})
	)

/**
 * The settings that turn pg_stat_statements on in the case's database alone, nested statements counted (each the
 * owner's to set, pg.config.ts ownerParameters).
 */
const tracked = ["compute_query_id = 'on'", "pg_stat_statements.track = 'all'"] as const

/** The schema the extension `name` is installed in, which its functions stand in, as an SQL name. */
const extensionSchema = (name: string) =>
	Effect.flatMap(Substrate, (substrate) =>
		substrate.superuserRead((rows) =>
			Effect.map(
				rows(
					`SELECT e.extnamespace::pg_catalog.regnamespace::pg_catalog.text FROM pg_catalog.pg_extension AS e WHERE e.extname = ${quoteLiteral(name)}`
				),
				(r) => String(r[0]?.[0])
			)
		)
	)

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
