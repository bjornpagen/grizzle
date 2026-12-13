/** What submit-budget.test.ts reads: its schema, its calls and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, contained, derived, on, relation, schema } from "#compiler/public/schema.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { userTicksOf } from "#test/pg/fields/nfc-cost.fixtures.ts"
import { autovacuumIdle, statsStood, storedOnce } from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { leaseOf } from "#test/support/deadline.ts"
import { pgCluster } from "#test/support/env.ts"
import { installFullWorld } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { backendPidOf, defaultPool, poolFor } from "#test/support/pg/adapter/support.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { copiedRows, makeTap } from "#test/support/wire-tap.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** A sitting, its learner's. */
const Sitting = relation("Sitting", { id: int4, learner: int4 }, ["id"])
/** A response of a sitting to one of its items, contained in its sitting. */
const Response = relation("Response", { sitting: int4, item: int4, value: int4 }, [
	"sitting",
	"item"
])

/** The bound the rule over the responses holds every value under: no submit reaches it. */
const bound = 1_000_000

/**
 * metis's submit's shape: a sitting and its responses, each contained in its sitting, under a level whose rule over a
 * query of the responses judges every submit at its COMMIT (physical/ddl/rules.ts).
 */
const build = (name: string) => {
	const Base = schema(
		name,
		[Sitting, Response],
		[contained(on(Response, "sitting"), on(Sitting, "id"))]
	)
	const Seen = derived(
		"Seen",
		query(Base).rule((r) => {
			const { sitting, item, value } = v(Response, "x")
			return r.match(Response, { sitting, item, value }).find({ sitting, item, value })
		})
	)
	return schema.extend(
		[Base],
		`${name}_1`,
		[Seen],
		[check("Bounded", Seen, (s) => Logic.lt(s.value, bound))]
	)
}

/**
 * The hot path's budget (Bjorn, 2026-11-24): a submit, as every hot-path write, answers within 50 ms warm and 250 ms
 * cold, held here as user-mode CPU, the backend's and the client's, never a clock.
 *
 * @limitKind ruling
 */
export const budgetMs = { warm: 50, cold: 250 } as const

/** The responses one submit writes: metis's submit saves fourteen items in one call. */
const responsesPerSubmit = 14

/** The rows one submit stages: its sitting and its responses, each copied once. */
const stagedRows = 1 + responsesPerSubmit

/** The sittings stored before the first submit. */
const standing = 1_000

/** The calls a case makes on its warm backend after its first, each timed. */
const warmCalls = 20

/** The brand-new backends a case opens, each one's first call timed cold. */
const coldBackends = 3

/**
 * A clock tick of /proc/<pid>/stat's utime in milliseconds: Linux's USER_HZ, 100 a second.
 *
 * @limitKind derived
 */
const msPerTick = 10

/**
 * A warm submit's work, the mean of its calls: the statements it runs and the pages they hit, read or write, shared
 * and local (pg_stat_statements read as the bootstrap superuser). Neither bound is derived: each is a margin over one
 * measurement, its measured mean with half again (26 statements times 1.5 is 39; 236.2 pages times 1.5 is 354.3,
 * rounded up to 355), so a submit whose statements do their work twice is past it and noise is not. The rows its stages
 * copy are counted exactly, beside these (`stagedRows`), since pg_stat_statements counts no COPY into a stage.
 *
 * @limitKind measured
 * @owner lane BULK-E, 2026-12-13
 * @unit statements, and pages hit, read or written, shared and local, of one warm submit, its calls' mean
 * @scope one warm submit of one sitting and fourteen responses on its served Db's backend, after its first
 * @constraint a margin, not a derivation: measured on PostgreSQL 19.0 aarch64 at 6a88f212, staged, 26 statements and
 *   236.2 pages a submit's mean (24 and 232.2 under Bind before the cutover), each bound that mean with half again
 * @source this file's property
 * @verified 2026-12-13
 */
const warmWork = { statements: 39, pages: 355 } as const

/** The one situation a case reaches: a submit, cold and warm. */
export const submitSituations = ["a submit"] as const

export const submitGen: Gen<(typeof submitSituations)[number]> = element(submitSituations)

/** The settings that turn pg_stat_statements on in the case's database alone, each the owner's to set. */
const tracked = [
	"compute_query_id = 'on'",
	"pg_stat_statements.track = 'all'",
	"pg_stat_statements.track_planning = 'on'"
] as const

/**
 * One case on a fresh clone: the submit's level installed, its rule's level over it, its tables standing large with
 * autovacuum idle, the clone's backends counting every statement's calls and pages; then `coldBackends` served Dbs of
 * the full world's login, each on a brand-new backend, its first submit's user-mode CPU, the backend's since it started
 * and the client's, held to the cold budget; then one more, its first submit uncounted and `warmCalls` after it, their
 * user-mode CPU, the backend's and the client's, held to the warm budget a submit, and their statements and pages to
 * the submit's work (`warmWork`). Every submit is accepted and staged: its call copies its inputs into its stages
 * (write/program/stages.ts), which its session's temporary schema holds after it.
 */
export const runSubmit = (
	_: (typeof submitSituations)[number],
	c: Case<(typeof submitSituations)[number]>
) =>
	Effect.gen(function* () {
		c.note("a submit")
		const declared = build("submit_budget")
		const done = yield* installFullWorld(declared, {}, [], {
			ambient: ordinarySession,
			label: "submit_budget"
		})
		const built = build(done.schema)
		const world = fullWorld(built, {}, [])
		const substrate = yield* Substrate
		const names = namesOf(done)
		const admin: BenchSession = { values: substrate.admin.queryValues }
		/**
		 * Every permanent table a submit writes, Sitting, Response and each stored relation the installation keeps of
		 * them, standing with `standing` sittings' rows counted large (advice.ts statsStood), so autovacuum has nothing to
		 * do with any of them while the submits run (autovacuumIdle): its analyze between two calls would plan every
		 * statement over the table again.
		 */
		const written: Arr.NonEmptyReadonlyArray<string> = [
			names.table(Sitting),
			names.table(Response),
			...Arr.flatMap(done.installation.statements, (statement) =>
				statement.kind === "createStoredTable" ? [printObjectName(statement.name)] : []
			)
		]
		const sitting = (field: "id" | "learner") => names.column(Sitting, field)
		const response = (field: "sitting" | "item" | "value") => names.column(Response, field)
		const stored = yield* storedOnce(
			admin,
			{
				tables: written,
				units: standing,
				load: (from, to) =>
					Effect.forEach(
						[
							"BEGIN",
							`INSERT INTO ${names.table(Sitting)} (${sitting("id")}, ${sitting("learner")}) SELECT g, g FROM pg_catalog.generate_series(${String(from)}, ${String(to)}) AS g`,
							`INSERT INTO ${names.table(Response)} (${response("sitting")}, ${response("item")}, ${response("value")}) SELECT g, i, i FROM pg_catalog.generate_series(${String(from)}, ${String(to)}) AS g CROSS JOIN pg_catalog.generate_series(1, ${String(responsesPerSubmit)}) AS i`,
							"COMMIT"
						],
						(sql) => substrate.admin.query(sql, []),
						{ discard: true }
					)
			},
			["large"]
		)
		yield* statsStood(admin, stored, "large")
		const submits = coldBackends + 1 + warmCalls
		yield* autovacuumIdle(
			admin,
			Arr.map(written, (table) => ({
				table,
				inserted: submits * (responsesPerSubmit + 1),
				deleted: 0
			}))
		)
		for (const setting of tracked) {
			yield* substrate.admin.query(
				`ALTER DATABASE ${quoteIdent(substrate.database)} SET ${setting}`,
				[]
			)
		}
		const statistics = yield* Effect.orDie(
			superuserClient(substrate.cluster, pgCluster.owner, "statement statistics")
		)
		/**
		 * Each statement of the clone's, by its role, query id and level: its plans, its calls, the pages it hit, read or
		 * wrote, shared and local, and its role's name and text, read as the bootstrap superuser, so every statement's text
		 * shows.
		 */
		const counted = Effect.map(
			statistics.query(
				"SELECT s.userid::text || ' ' || s.queryid::text || ' ' || s.toplevel::text, s.calls::int8, (s.shared_blks_hit + s.shared_blks_read + s.local_blks_hit + s.local_blks_read + s.local_blks_written)::int8, s.plans::int8, pg_catalog.pg_get_userbyid(s.userid)::text || ': ' || pg_catalog.left(s.query, 200) FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text",
				[substrate.database]
			),
			(rows) => {
				assert.ok(
					Arr.every(rows, (row) => row[0] !== null),
					"every statement of the clone's is counted under its query id"
				)
				return new Map(
					Arr.map(
						rows,
						(row) =>
							[
								String(row[0]),
								{
									calls: Number(row[1]),
									pages: Number(row[2]),
									plans: Number(row[3]),
									text: String(row[4])
								}
							] as const
					)
				)
			}
		)
		type Counted = Effect.Success<typeof counted>
		/** The statements planned between two counts, each its plans and its role's name and text. */
		const plannedBetween = (before: Counted, after: Counted): ReadonlyArray<string> =>
			Arr.flatMap([...after], ([id, now]) => {
				const then = before.get(id)?.plans ?? 0
				return now.plans > then ? [`${now.plans - then}x ${now.text}`] : []
			})
		const total = (of: Counted, field: "calls" | "pages"): number =>
			Arr.reduce([...of.values()], 0, (sum, entry) => sum + entry[field])
		const stages = Effect.map(
			substrate.admin.queryValues(
				"SELECT count(*)::int8 FROM pg_catalog.pg_class WHERE relpersistence = 't' AND relname LIKE 'grizzle\\_s\\_%'",
				[]
			),
			(rows) => Number(rows[0]?.[0])
		)
		let next = standing + 1
		const factsOf = () => {
			const id = next++
			return {
				Sitting: [{ id, learner: id }],
				Response: Arr.makeBy(responsesPerSubmit, (i) => ({ sitting: id, item: i + 1, value: i }))
			}
		}
		/**
		 * The submits of one served Db on its brand-new backend. Cold: its first alone, its CPU the backend's user-mode
		 * CPU since it started, its connection's included, and the client's user-mode CPU around the call. Warm: its first
		 * uncounted, then `warmCalls`, each counted by the statements it runs and the pages they touch, and all of them by
		 * the backend's and the client's user-mode CPU, each a submit's mean.
		 */
		const submitsOn = (backend: "cold" | "warm") =>
			withServedDb(done, world.server.roles.app, {}, ({ ctx, load }) =>
				Effect.gen(function* () {
					const members = yield* load({
						submit: ChangeSet.empty(built).insert(Sitting, []).insert(Response, [])
					})
					/** The Db's one session through a protocol tap, whose COPYs' command tags count the rows they copied. */
					const tap = makeTap(substrate.cluster)
					const pool = yield* poolFor(done.as(world.server), {
						...defaultPool,
						seal: ctx.pool.seal,
						transport: { kind: "given", transport: tap.transport },
						pool: { kind: "kept", max: 1 }
					})
					const submit = writeOnce(memberCalls({ ...ctx, pool }, member(members, "submit")))
					const pid = yield* leaseOf(pool).pipe(
						Effect.flatMap((session) => backendPidOf(session)),
						Effect.scoped,
						Effect.orDie
					)
					const call = Effect.gen(function* () {
						const client = process.cpuUsage()
						const outcome = yield* writeAnswerOf(
							submit({ params: {}, facts: { insert: factsOf() } })
						)
						assert.equal(outcome._tag, "accepted", `submit ${next - 1} is accepted`)
						return process.cpuUsage(client).user / 1000
					})
					const firstClientMs = yield* call
					if (backend === "cold") {
						const ticks = yield* userTicksOf(pid)
						return { cpuMs: ticks * msPerTick + firstClientMs, statements: 0, pages: 0 }
					}
					const staged = yield* stages
					assert.ok(
						staged > 0,
						"a submit is staged: its session's temporary schema holds its stages after it"
					)
					let clientMs = 0
					let statements = 0
					let pages = 0
					const ticksBefore = yield* userTicksOf(pid)
					for (let k = 1; k <= warmCalls; k++) {
						const before = yield* counted
						const mark = tap.mark()
						clientMs += yield* call
						const copied = copiedRows(tap.since(mark))
						assert.equal(
							copied,
							stagedRows,
							`warm submit ${k} copied ${copied} rows into its stages, where its inputs hold ${stagedRows}`
						)
						const after = yield* counted
						assert.deepEqual(
							plannedBetween(before, after),
							[],
							`warm submit ${k} planned statements`
						)
						statements += total(after, "calls") - total(before, "calls")
						pages += total(after, "pages") - total(before, "pages")
					}
					const ticks = (yield* userTicksOf(pid)) - ticksBefore
					return {
						cpuMs: (ticks * msPerTick + clientMs) / warmCalls,
						statements: statements / warmCalls,
						pages: pages / warmCalls
					}
				})
			)
		for (let b = 1; b <= coldBackends; b++) {
			const cold = yield* submitsOn("cold")
			assert.ok(
				cold.cpuMs <= budgetMs.cold,
				`the first submit on brand-new backend ${b} took ${cold.cpuMs} ms of user-mode CPU, its backend's and the client's, past the cold budget of ${budgetMs.cold} ms`
			)
		}
		const warm = yield* submitsOn("warm")
		assert.ok(
			warm.cpuMs <= budgetMs.warm,
			`a warm submit took ${warm.cpuMs} ms of user-mode CPU, its backend's and the client's, past the warm budget of ${budgetMs.warm} ms`
		)
		assert.ok(
			warm.statements <= warmWork.statements,
			`a warm submit ran ${warm.statements} statements, past its ${warmWork.statements}`
		)
		assert.ok(
			warm.pages <= warmWork.pages,
			`a warm submit touched ${warm.pages} shared pages, past its ${warmWork.pages}`
		)
	})
