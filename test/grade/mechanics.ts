/**
 * GRADE's PostgreSQL 19 cases on the sealed v1 catalog, populated: what the database and the v1 installation already
 * decide, each measured, owned by GRADE. The setup (sealed digests, install, population, metadata invariants), the
 * same-key race between two writers of the real v1 role, per-key independence, first bind and admission at the v1
 * guard, old writers holding the ledger fence until they drain, the database-stamped instant, and the denial of any
 * role outside the installation.
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import { awaitFact } from "@bjornpagen/testing/fact"
import {
	Array as Arr,
	Effect,
	Fiber,
	Option,
	Number as Num,
	Record as Rec,
	String as Str
} from "effect"
import { fail, type Services } from "#test/e2e/harness.ts"
import { type Context, type GradeCase, v1Of } from "#test/grade/cases.ts"
import { refusedWith, scalar, session, show, timed } from "#test/grade/pg.ts"
import { v1Head, v1Schemas } from "#test/grade/sealed.ts"
import {
	dropV1,
	installV1,
	populateV1,
	populatedRows,
	roleOf,
	type V1,
	v1Invariants,
	v1Rows,
	verifySealed
} from "#test/grade/v1.ts"

/** A populated v1 installation of its own for `body`, dropped after however `body` ends. */
export const withV1 = <A>(
	ctx: Context,
	phase: string,
	tag: string,
	body: (v1: V1) => Effect.Effect<A, DevtoolFailure, Services>
): Effect.Effect<A, DevtoolFailure, Services> => {
	const v1 = v1Of(ctx, tag)
	return Effect.gen(function* () {
		yield* installV1(ctx.run, phase, ctx.server, ctx.sealed, v1)
		yield* populateV1(ctx.server, v1)
		return yield* body(v1)
	}).pipe(Effect.ensuring(Effect.orDie(dropV1(ctx.run, phase, ctx.server, v1)).pipe(Effect.ignore)))
}

/** A session of the v1 writer login before it takes its role: where v1's runtime runs its admission guard. */
const loginSession = (ctx: Context, v1: V1) =>
	session(ctx.server, v1.database, roleOf(v1, "timeback_lists__timeback_writer_app"))

/** A writer session as the v1 writer login, in the writer role, as QTI-service's writer runs. */
const writerSession = (ctx: Context, v1: V1) =>
	Effect.gen(function* () {
		const s = yield* loginSession(ctx, v1)
		yield* s.rows(`SET ROLE "${roleOf(v1, "timeback_lists__writer")}"`, [])
		return s
	})

/** A rubric's first version from writer `writer`: the same key from every writer, a body and digest of its own. */
const insertRubric = (family: string, writer: string) =>
	`INSERT INTO rubrics.rubric_version(family, version, body, combine, digest, form, model)
	 VALUES ('${family}', 1, 'body of ${writer}', 0, sha256(convert_to('${family} ${writer}', 'UTF8')), 0, 'grade-model')`

export const mechanicsCases = (ctx: Context): ReadonlyArray<GradeCase> => [
	{
		name: "sealed-digests",
		owner: "GRADE",
		setup: true,
		needs: [],
		body: verifySealed(ctx.run, "sealed-digests", ctx.sealed)
	},
	{
		name: "v1-populated",
		owner: "GRADE",
		setup: true,
		needs: ["sealed-digests"],
		body: Effect.gen(function* () {
			const v1 = v1Of(ctx, "base")
			const installMs = yield* installV1(ctx.run, "v1-populated", ctx.server, ctx.sealed, v1)
			const populateMs = yield* populateV1(ctx.server, v1)
			const invariants = yield* v1Invariants(ctx.server, v1)
			const rows = yield* v1Rows(ctx.server, v1)
			return `install ${installMs} ms, populate ${populateMs} ms (${Num.sumAll(Rec.values(populatedRows))} rows); ${invariants}; ${rows}`
		}).pipe(
			Effect.ensuring(Effect.ignore(dropV1(ctx.run, "v1-populated", ctx.server, v1Of(ctx, "base"))))
		)
	},
	{
		name: "same-key-race",
		owner: "GRADE",
		setup: false,
		needs: ["v1-populated"],
		body: withV1(ctx, "same-key-race", "race", (v1) =>
			Effect.scoped(
				Effect.gen(function* () {
					const a = yield* writerSession(ctx, v1)
					const b = yield* writerSession(ctx, v1)
					yield* a.rows("BEGIN", [])
					yield* b.rows("BEGIN", [])
					yield* b.rows("SET lock_timeout = '10s'", [])
					yield* a.rows(insertRubric("raced-family", "a"), [])
					const raced = yield* b
						.run(insertRubric("raced-family", "b"), [])
						.pipe(timed, Effect.forkChild)
					const waiting = yield* Effect.scoped(
						Effect.gen(function* () {
							const su = yield* session(ctx.server, v1.database, ctx.server.superuser)
							return yield* awaitFact(
								Effect.gen(function* () {
									const waits = yield* su.rows(
										"SELECT wait_event = 'transactionid' AND $2 = ANY(pg_blocking_pids($1)) FROM pg_stat_activity WHERE pid = $1",
										[b.pid, a.pid]
									)
									if (scalar(waits) === "true") {
										return Option.some(true)
									}
									return raced.pollUnsafe() === undefined ? Option.none() : Option.some(false)
								})
							)
						})
					)
					if (!waiting) {
						yield* a.run("ROLLBACK", [])
						return yield* fail(
							"the second writer of the same key never waited on the first's transaction"
						)
					}
					yield* a.rows("COMMIT", [])
					const [outcome, ms] = yield* Fiber.join(raced)
					yield* b.run("ROLLBACK", [])
					const refused =
						outcome.tag === "Refused" &&
						outcome.code === "23505" &&
						Str.startsWith("__rubric_version_pk_")(outcome.constraint)
					if (!refused) {
						return yield* fail(
							`the second writer of the same key was not refused by the key: ${show(outcome)}`
						)
					}
					const count = yield* Effect.scoped(
						Effect.gen(function* () {
							const su = yield* session(ctx.server, v1.database, ctx.server.superuser)
							const counted = yield* su.rows(
								"SELECT count(*) || ':' || string_agg(body, ',') FROM rubrics.rubric_version WHERE family = 'raced-family'",
								[]
							)
							return scalar(counted)
						})
					)
					return count === "1:body of a"
						? `the second writer waited on the first's transaction and was refused ${outcome.code} ${outcome.constraint} ${ms} ms after its start; the first's row alone stands`
						: yield* fail(`${count} rows stand at the raced key`)
				})
			)
		)
	},
	{
		name: "per-key-independence",
		owner: "GRADE",
		setup: false,
		needs: ["v1-populated"],
		body: withV1(ctx, "per-key-independence", "indep", (v1) =>
			Effect.scoped(
				Effect.gen(function* () {
					const a = yield* writerSession(ctx, v1)
					const b = yield* writerSession(ctx, v1)
					yield* a.rows("BEGIN", [])
					yield* a.rows(insertRubric("family-x", "a"), [])
					yield* b.rows("SET lock_timeout = '2s'", [])
					const [outcome, ms] = yield* timed(b.run(insertRubric("family-y", "b"), []))
					yield* a.rows("COMMIT", [])
					return outcome.tag === "Done"
						? `a writer of another key committed in ${ms} ms while the first held its key open`
						: yield* fail(`a writer of another key waited or failed: ${show(outcome)}`)
				})
			)
		)
	},
	{
		name: "first-bind-admission",
		owner: "GRADE",
		setup: false,
		needs: ["v1-populated"],
		body: withV1(ctx, "first-bind-admission", "bind", (v1) =>
			Effect.scoped(
				Effect.gen(function* () {
					const su = yield* session(ctx.server, v1.database, ctx.server.superuser)
					const w = yield* loginSession(ctx, v1)
					const admitted = yield* w.run("SELECT qti.__snapshot_guard($1)", [v1Head])
					if (admitted.tag !== "Done") {
						return yield* fail(`the v1 writer is not admitted at the head: ${show(admitted)}`)
					}
					const otherRan = yield* w.run("SELECT qti.__snapshot_guard($1)", [Str.repeat(32)("11")])
					const other = yield* refusedWith(
						otherRan,
						"55Z01",
						"a writer bound to another fingerprint"
					)
					yield* su.rows("UPDATE qti.__ledger_head SET complete = false", [])
					const fencedRan = yield* w.run("SELECT qti.__snapshot_guard($1)", [v1Head])
					const fenced = yield* refusedWith(
						fencedRan,
						"55Z02",
						"a writer at the head while the ledger is part-way"
					)
					yield* su.rows("UPDATE qti.__ledger_head SET complete = true", [])
					yield* v1Invariants(ctx.server, v1)
					return `head admitted; ${other}; ${fenced}; invariants hold after reopening`
				})
			)
		)
	},
	{
		name: "old-writers-drain",
		owner: "GRADE",
		setup: false,
		needs: ["v1-populated"],
		body: withV1(ctx, "old-writers-drain", "drain", (v1) =>
			Effect.scoped(
				Effect.gen(function* () {
					const app = roleOf(v1, "timeback_lists__timeback_writer_app")
					const w = yield* loginSession(ctx, v1)
					yield* w.rows("BEGIN", [])
					yield* w.rows("SELECT qti.__snapshot_guard($1)", [v1Head])
					yield* w.rows("LOCK TABLE qti.__ledger IN ACCESS SHARE MODE", [])
					yield* w.rows(`SET LOCAL ROLE "${roleOf(v1, "timeback_lists__writer")}"`, [])
					yield* w.rows("SELECT count(*) FROM qti.document", [])
					const su = yield* session(ctx.server, v1.database, ctx.server.superuser)
					yield* su.rows(`ALTER ROLE "${app}" NOLOGIN`, [])
					const liveRows = yield* su.rows(
						"SELECT count(*) FROM pg_stat_activity WHERE usename = $1",
						[app]
					)
					const live = scalar(liveRows)
					if (live !== "1") {
						return yield* fail(
							`${live} live sessions of the v1 writer after NOLOGIN, not the one held open`
						)
					}
					yield* su.rows("BEGIN", [])
					const fenceRan = yield* su.run(
						"LOCK TABLE qti.__ledger IN ACCESS EXCLUSIVE MODE NOWAIT",
						[]
					)
					const blocked = yield* refusedWith(
						fenceRan,
						"55P03",
						"the ledger fence while a v1 writer is live"
					)
					yield* su.rows("ROLLBACK", [])
					const newLogin = yield* session(ctx.server, v1.database, app).pipe(
						Effect.match({
							onFailure: (e) =>
								Str.includes("is not permitted to log in")(e.detail)
									? "a new v1 login refused"
									: `a new v1 login failed otherwise: ${e.detail}`,
							onSuccess: () => "a new v1 login ADMITTED"
						}),
						Effect.scoped
					)
					if (newLogin !== "a new v1 login refused") {
						return yield* fail(`after the login fence: ${newLogin}`)
					}
					yield* w.rows(insertRubric("drained-family", "the live writer"), [])
					yield* w.rows("COMMIT", [])
					const kept = yield* su.rows(
						"SELECT count(*) FROM rubrics.rubric_version WHERE family = 'drained-family'",
						[]
					)
					if (scalar(kept) !== "1") {
						return yield* fail("the live writer's write after the login fence did not commit")
					}
					const [, ms] = yield* timed(
						Effect.gen(function* () {
							yield* su.rows("BEGIN", [])
							yield* su.rows("SET LOCAL lock_timeout = '5s'", [])
							yield* su.rows("LOCK TABLE qti.__ledger IN ACCESS EXCLUSIVE MODE", [])
							yield* su.rows("ROLLBACK", [])
						})
					)
					yield* su.rows(`ALTER ROLE "${app}" LOGIN`, [])
					return `${live} live v1 writer session after NOLOGIN; ${blocked}; ${newLogin}; the live writer wrote and committed; fence taken ${ms} ms after`
				})
			)
		)
	},
	{
		name: "database-stamped-instant",
		owner: "GRADE",
		setup: false,
		needs: ["v1-populated"],
		body: withV1(ctx, "database-stamped-instant", "clock", (v1) =>
			Effect.scoped(
				Effect.gen(function* () {
					const su = yield* session(ctx.server, v1.database, ctx.server.superuser)
					yield* su.rows("BEGIN", [])
					const first = yield* su.rows(
						"SELECT qti.__now(), (extract(epoch FROM transaction_timestamp()) * 1000000)::bigint",
						[]
					)
					yield* su.rows("SELECT pg_sleep(0.01)", [])
					const secondRows = yield* su.rows("SELECT qti.__now()", [])
					const second = scalar(secondRows)
					yield* su.rows("COMMIT", [])
					const laterRows = yield* su.rows("SELECT qti.__now()", [])
					const later = scalar(laterRows)
					const [now, tx] = first[0] ?? []
					if (now !== tx || now !== second) {
						return yield* fail(
							`v1's __now is not its transaction's start: ${String(now)}, ${String(tx)}, ${second}`
						)
					}
					return BigInt(later) > BigInt(second)
						? `__now is transaction_timestamp in microseconds, the same across a transaction's statements, later in a later one (METIS-058's clocked: ${second} then ${later})`
						: yield* fail(`a later transaction stamped ${later}, not after ${second}`)
				})
			)
		)
	},
	{
		name: "outside-role-denied",
		owner: "GRADE",
		setup: false,
		needs: ["v1-populated"],
		body: withV1(ctx, "outside-role-denied", "deny", (v1) =>
			Effect.scoped(
				Effect.gen(function* () {
					const outsider = `${v1.prefix}outsider`
					const su = yield* session(ctx.server, v1.database, ctx.server.superuser)
					yield* Effect.acquireRelease(su.rows(`CREATE ROLE "${outsider}" LOGIN`, []), () =>
						Effect.ignore(su.rows(`DROP ROLE IF EXISTS "${outsider}"`, []))
					)
					const granted = yield* su.rows(
						`SELECT format('%s %I.%I', c.relkind, n.nspname, c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
						 WHERE n.nspname = ANY($1::text[]) AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
						   AND (has_table_privilege($2, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
						     OR has_any_column_privilege($2, c.oid, 'SELECT, INSERT, UPDATE, REFERENCES'))
						 UNION ALL
						 SELECT format('function %s', p.oid::regprocedure) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
						 WHERE n.nspname = ANY($1::text[]) AND has_function_privilege($2, p.oid, 'EXECUTE')
						 UNION ALL
						 SELECT format('schema %I', nspname) FROM pg_namespace
						 WHERE nspname = ANY($1::text[]) AND has_schema_privilege($2, oid, 'USAGE, CREATE')
						 ORDER BY 1`,
						[[...v1Schemas], outsider]
					)
					if (Arr.isReadonlyArrayNonEmpty(granted)) {
						return yield* fail(
							`a role outside the installation holds privileges on ${show(granted)}`
						)
					}
					const tables = yield* su.rows(
						`SELECT format('%I.%I', n.nspname, c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
						 WHERE c.relkind = 'r' AND n.nspname = ANY($1::text[]) ORDER BY 1`,
						[[...v1Schemas]]
					)
					const result = yield* Effect.scoped(
						Effect.gen(function* () {
							const o = yield* session(ctx.server, v1.database, outsider)
							let denied = 0
							const opened: Array<string> = []
							for (const [t] of tables) {
								const r = yield* o.run(`SELECT 1 FROM ${String(t)} LIMIT 1`, [])
								if (r.tag === "Refused" && r.code === "42501") {
									denied++
								} else {
									opened.push(String(t))
								}
							}
							const slot = yield* o.run(
								"SELECT pg_create_logical_replication_slot('grade_denied', 'pgoutput')",
								[]
							)
							const publicationRows = yield* su.rows("SELECT count(*) FROM pg_publication", [])
							const publications = scalar(publicationRows)
							return { denied, opened, slot, publications }
						})
					)
					if (tables.length === 0 || result.publications !== "0") {
						return yield* fail(
							`${tables.length} tables probed, ${result.publications} publications in the database`
						)
					}
					if (result.opened.length > 0) {
						return yield* fail(
							`a role outside the installation reads ${Arr.join(result.opened, ", ")}`
						)
					}
					const slot = yield* refusedWith(
						result.slot,
						"42501",
						"a replication slot made by a role outside it"
					)
					return `no privilege of a role outside the installation on any relation, column, function or schema of it; ${result.denied} of ${tables.length} tables refused 42501 to its reads; ${slot}; no publication in the database`
				})
			)
		)
	}
]
