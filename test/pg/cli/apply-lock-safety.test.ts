/**
 * `grizzle migrate` lock safety on stock PostgreSQL 19 (packages/cli/src/apply.ts, PGL-04 P0-2b & P1-2):
 *
 * 1. An `ACCESS EXCLUSIVE` DDL statement inside a pending folder runs under per-attempt `SET LOCAL lock_timeout`: when
 *    a reader holds `ACCESS SHARE` on the target table past `--lock-wait`, the migration refuses with `GZ0916` (`Busy`)
 *    rather than wedging PostgreSQL's FIFO lock queue indefinitely, leaving history unchanged.
 * 2. When that `ACCESS SHARE` reader holds across at least one per-attempt `1000ms` `SET LOCAL lock_timeout` rollback
 *    (observed via `pg_stat_database.xact_rollback`) and then releases within `--lock-wait`, `grizzle migrate` retries
 *    past the `55P03` lock timeout and applies the folder cleanly.
 * 3. During a contract retirement, `retirement.lock` (`NOWAIT` on `accepted_contract` and `binding_lease`) retries
 *    transient `55P03` refusals cleanly within `--lock-wait`: once `pg_stat_database.xact_rollback` proves `migrate`
 *    rolled back and retried against the held `call_gate`, releasing `call_gate` lets the retirement commit cleanly
 *    instead of aborting a rolling deploy on a single-shot `NOWAIT`.
 *
 * Oracle: the specification, apply.ts's bounded lock-timeout and retirement-barrier retry contract.
 */

import { readCanonical, textOf } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { awaitFact } from "@bjornpagen/testing/fact"
import { finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Fiber, FileSystem, Option, Predicate, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, copied, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the apply lock-safety test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "apply-lock-safety",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "TimebackLists"
const internals = `"__grizzle__${root}"`
const targetTable = `"TimebackStored"."MediaFile"`

/** A release's parsed snapshot and own contract, as `test/fixtures/apply` holds it. */
const releaseOf = (text: string) => {
	const parsed = readCanonical(text)
	if (parsed.kind === "malformed") {
		return assert.fail(parsed.detail)
	}
	const s = parsed.value
	if (
		!Predicate.isObject(s) ||
		!Predicate.hasProperty(s, "accepted") ||
		!Arr.isArray(s.accepted) ||
		!Predicate.hasProperty(s, "generation") ||
		!Predicate.isObject(s.generation) ||
		!Predicate.hasProperty(s.generation, "contract") ||
		typeof s.generation.contract !== "string"
	) {
		return assert.fail("expected the fixture's accepted contracts and generation")
	}
	const serving = s.generation.contract
	const own = Option.getOrElse(
		Arr.findFirst(
			s.accepted,
			(c) => Predicate.isObject(c) && Predicate.hasProperty(c, "id") && c.id === serving
		),
		() => assert.fail("expected the contract the generation serves among the accepted ones")
	)
	return { snapshot: s, serving, own }
}

/** Opens a bootstrap-superuser session holding `lockSql` inside a transaction until its scope closes. */
const lockHolder = (member: PgMember, database: string, lockSql: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return client
				.connect()
				.then(() => client.query("BEGIN READ ONLY"))
				.then(() => client.query(lockSql))
				.then(() => client)
		}),
		(client) => Effect.promise(() => client.query("ROLLBACK").then(() => client.end()))
	)

/** Runs `runMigrate` while a separate session holds `lockSql` until `ready` observes contention, then releases it. */
const migrateAcrossObservedContention = <A, E, R>(
	member: PgMember,
	database: string,
	lockSql: string,
	ready: Effect.Effect<Option.Option<true>>,
	runMigrate: Effect.Effect<A, E, R>
): Effect.Effect<A, E, R> =>
	Effect.gen(function* () {
		const client = yield* Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return c
				.connect()
				.then(() => c.query("BEGIN READ ONLY"))
				.then(() => c.query(lockSql))
				.then(() => c)
		})
		const release = Effect.promise(() => client.query("ROLLBACK").then(() => client.end()))
		let done = false
		const fiber = yield* Effect.forkChild(
			runMigrate.pipe(
				Effect.ensuring(
					Effect.sync(() => {
						done = true
					})
				)
			)
		)
		const readyOrDone = Effect.gen(function* () {
			if (done) {
				return Option.some(true as const)
			}
			return yield* ready
		})
		yield* awaitFact(readyOrDone).pipe(Effect.ensuring(release))
		return yield* Fiber.join(fiber)
	})

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const gate = `${checkoutRoot}/test/fixtures/next-gate`
	yield* fs.copy(`${gate}/qti`, `${dir}/qti`)
	yield* copied(`${gate}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
	const history = yield* fs.readFileString(`${checkoutRoot}/test/fixtures/apply/history.json`)
	yield* fs.makeDirectory(`${dir}/admin`)
	yield* fs.writeFileString(
		`${dir}/admin/${root}.ts`,
		`export const admin = { format: "grizzle.admin", version: 3, root: "${root}", internals: "__grizzle__${root}", position: 0, history: ${history} }\n`
	)
	const folders = `${dir}/migrations/${root}`
	yield* fs.makeDirectory(`${folders}/1_init`, { recursive: true })
	const sql = `${checkoutRoot}/test/fixtures/apply/a/sql`
	for (const file of yield* fs.readDirectory(sql)) {
		yield* copied(`${sql}/${file}`, `${folders}/1_init/${file}`)
	}
	yield* copied(
		`${checkoutRoot}/test/fixtures/apply/a/snapshot.json`,
		`${folders}/1_init/snapshot.json`
	)
	return folders
})

const rollbacksOf = (member: PgMember, database: string): Effect.Effect<number> =>
	Effect.map(
		rows(
			member,
			database,
			"SELECT (SELECT pg_catalog.pg_stat_clear_snapshot()), xact_rollback::text FROM pg_catalog.pg_stat_database WHERE datname = pg_catalog.current_database()"
		),
		(out) => {
			const [, count = "0"] = Str.split("|")(out[0] ?? "")
			return Number(count)
		}
	)

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-apply-lock-" })
			const folders = yield* projectAt(checkoutRoot, dir)
			const runMigrate = (lockWaitSeconds: number) =>
				grizzle(
					checkoutRoot,
					dir,
					["migrate", "grizzle.config.ts", "--lock-wait", String(lockWaitSeconds)],
					member,
					database,
					asSuperuser
				)
			const q = (sql: string) => rows(member, database, sql)

			const init = yield* runMigrate(2)
			assert.equal(init.status, 0, `1_init applies: ${Arr.join(init.lines, "; ")}`)

			const bText = yield* fs.readFileString(`${checkoutRoot}/test/fixtures/apply/b/snapshot.json`)
			const b = releaseOf(bText)

			yield* fs.makeDirectory(`${folders}/2_ddl_lock`)
			yield* fs.writeFileString(`${folders}/2_ddl_lock/snapshot.json`, bText)
			yield* fs.writeFileString(
				`${folders}/2_ddl_lock/001.sql`,
				`ALTER TABLE ${targetTable} ENABLE ROW LEVEL SECURITY;\n`
			)

			const wedged = yield* lockHolder(
				member,
				database,
				`LOCK TABLE ${targetTable} IN ACCESS SHARE MODE`
			).pipe(Effect.andThen(runMigrate(1)), Effect.scoped)
			assert.equal(
				wedged.status,
				1,
				`held table lock refuses within --lock-wait: ${Arr.join(wedged.lines, "; ")}`
			)
			assert.ok(
				Arr.some(wedged.lines, Str.startsWith(`${root} GZ0916 `)),
				`expected GZ0916 Busy, got: ${Arr.join(wedged.lines, "; ")}`
			)
			assert.deepEqual(
				yield* q(`SELECT count(*) FROM ${internals}.generation`),
				["1"],
				"lock timeout refusal leaves generation history untouched"
			)

			const ddlRollbacksBefore = yield* rollbacksOf(member, database)
			const retriedDdl: Effect.Effect<Option.Option<true>> = Effect.map(
				rollbacksOf(member, database),
				(now) => (now >= ddlRollbacksBefore + 1 ? Option.some(true as const) : Option.none())
			)
			const recovered = yield* migrateAcrossObservedContention(
				member,
				database,
				`LOCK TABLE ${targetTable} IN ACCESS SHARE MODE`,
				retriedDdl,
				runMigrate(6)
			)
			assert.equal(
				recovered.status,
				0,
				`transient table lock retries and applies: ${Arr.join(recovered.lines, "; ")}`
			)
			assert.ok(
				Arr.some(recovered.lines, (l) => l === `migrations/${root}/2_ddl_lock applied`),
				`expected 2_ddl_lock applied: ${Arr.join(recovered.lines, "; ")}`
			)
			assert.deepEqual(
				yield* q(`SELECT count(*) FROM ${internals}.generation`),
				["2"],
				"generation advances after transient DDL lock retry"
			)

			yield* fs.makeDirectory(`${folders}/3_retire`)
			yield* fs.writeFileString(
				`${folders}/3_retire/snapshot.json`,
				textOf({
					...b.snapshot,
					generation: { ordinal: 2, contract: b.serving },
					accepted: [b.own],
					window: { kind: "alone", why: "same" }
				})
			)
			yield* fs.writeFileString(`${folders}/3_retire/001.sql`, "SELECT 1;\n")

			const rollbacksBefore = yield* rollbacksOf(member, database)
			const retriedRetirement: Effect.Effect<Option.Option<true>> = Effect.map(
				rollbacksOf(member, database),
				(now) => (now >= rollbacksBefore + 2 ? Option.some(true as const) : Option.none())
			)
			const retired = yield* migrateAcrossObservedContention(
				member,
				database,
				`LOCK TABLE ${internals}.call_gate IN ACCESS SHARE MODE`,
				retriedRetirement,
				runMigrate(5)
			)
			assert.equal(
				retired.status,
				0,
				`transient call_gate hold retries and retires cleanly: ${Arr.join(retired.lines, "; ")}`
			)
			assert.ok(
				Arr.some(retired.lines, (l) => l === `migrations/${root}/3_retire applied`),
				`expected 3_retire applied: ${Arr.join(retired.lines, "; ")}`
			)
			assert.deepEqual(
				yield* q(`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`),
				[b.serving],
				"only b's contract remains accepted after transient-retry retirement"
			)
		})
	)

/** DDL `SET LOCAL lock_timeout` bounds FIFO waits and retries both table DDL locks and retirement NOWAIT cleanly. */
export const migrateBoundsDdlLockWaitsAndRetriesTransientRetirementContention = property.exhaust(
	finite(() => "lock-safety"),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const drop = dropRoles(clone.member, clone.name, root)
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/apply.ts bounded lock_timeout and retirement NOWAIT retry"
		},
		box: "QTI fixture under persistent and transient ACCESS SHARE table lock, then transient call_gate hold on retirement, on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original:
					"\t\t\t\t\tisLockNotAvailable(failure)\n\t\t\t\t\t\t? cliError(new Busy({ root, refusals: 1 }))",
				replacement: "\t\t\t\t\tfalse\n\t\t\t\t\t\t? cliError(new Busy({ root, refusals: 1 }))",
				why: "A 55P03 lock timeout during a DDL file fails as a DatabaseFault instead of rolling back and retrying as Busy (GZ0916)."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: 'if (err.reason._tag === "Busy" || err.reason._tag === "RetirementBusy") {',
				replacement: 'if (err.reason._tag === "Busy") {',
				why: "A transient call_gate hold aborts a retiring migration on the first NOWAIT refusal instead of retrying within --lock-wait."
			}
		]
	}
)
