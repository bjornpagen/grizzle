/**
 * A retired table's declared drop (core/errors.ts Named `retired`, deploy/diff/declared.ts) loses no row: the block the
 * draft drops it by (sql/ast.ts DropRetiredTable, sql/catalog.ts retiredDropBlock) raises SQLSTATE 55Z07
 * (sqlstates.grizzleRetiredRows), its constraint the table's name and its DETAIL the table's row count, where the table
 * holds a row, so nothing is dropped and the table stands with every row; and drops it where it holds none.
 *
 * Property, on PostgreSQL 19: a table `judge_log_old` of 0 or 3 rows, dropped by the block as the folder prints it.
 * Oracle: PostgreSQL's own ErrorResponse and pg_class. Features: empty, rows.
  *
 * And the crossing's lock protocol on PostgreSQL 19 (adapter/migrate/apply.ts underLockWait): the queued ledger lock,
 * and a view deparse under the session's lock_timeout.
*/
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Clock, Effect, Option, Result } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { notNullNames } from "#compiler/deploy/diff/relocate.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { baseSubstrate, ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** The reader fences the protocol property runs at once: metis's head readers. */
const readers = 12

/** How long a reader holds its fence, in milliseconds: a short served read's. */
const readMillis = 20

/** How long the exclusive holder keeps the lock once granted: the crossing's span, measured at about 0.08 s. */
const spanMillis = 80

/** One reader's attempt at its fence: when it began and ended, the clock's milliseconds, and whether it was granted. */
interface FenceTry {
	readonly began: number
	readonly ended: number
	readonly granted: boolean
	readonly sqlstate: string
}

/** Whether the retired table holds rows when its declared drop runs. */
type Holding = "empty" | "rows"

/** The rows the table holds in the `rows` case. */
const heldRows = 3

/** A retired table's declared drop runs only over an empty table: one holding rows is refused 55Z07 with its count. */
export const aRetiredTablesDeclaredDropRunsOnlyOverAnEmptyTable = property.exhaust(
	finite((source): Holding => source.draw(element(["empty", "rows"] as const))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["empty", "rows"],
		box: "a table judge_log_old of 0 or 3 rows, dropped by the retired table's drop block",
		check:
			({ substrate }, c: Case<Holding>) =>
			(holding: Holding) =>
				Effect.gen(function* () {
					c.note(holding)
					const s = yield* Substrate
					const schema = yield* s.schema({ create: true, label: "retired" })
					const retired: ObjectName = { schema, name: "judge_log_old" }
					const qualified = `${quoteIdent(schema)}.${quoteIdent(retired.name)}`
					yield* s.admin.query(`CREATE TABLE ${qualified} (id integer PRIMARY KEY)`, [])
					if (holding === "rows") {
						yield* s.admin.query(
							`INSERT INTO ${qualified} SELECT g FROM pg_catalog.generate_series(1, ${heldRows}) AS g`,
							[]
						)
					}
					const dropped = printStatement({ kind: "dropRetiredTable", table: retired })
					const guarded = yield* Effect.result(s.admin.query(dropped, []))
					const [stands] = yield* s.admin.queryValues(
						"SELECT pg_catalog.to_regclass($1) IS NOT NULL",
						[qualified]
					)
					if (holding === "empty") {
						assert.ok(Result.isSuccess(guarded), "the guard passes over an empty table")
						assert.deepEqual(stands, [false], "the empty retired table is dropped")
						return
					}
					assert.ok(Result.isFailure(guarded), "the guard refuses a table holding rows")
					if (Result.isFailure(guarded)) {
						const reason = guarded.failure.reason
						assert.deepEqual(
							reason._tag === "ServerError"
								? [
										reason.fields.code,
										reason.fields.constraint,
										Option.getOrUndefined(reason.fields.detail)
									]
								: [reason._tag],
							[sqlstates.grizzleRetiredRows, `${schema}.${retired.name}`, String(heldRows)],
							"refused 55Z07, naming the table, its DETAIL the row count, nothing dropped"
						)
					}
					assert.deepEqual(stands, [true], "the retired table holding rows stands")
					const [count] = yield* s.admin.queryValues(
						`SELECT pg_catalog.count(*)::int FROM ${qualified}`,
						[]
					)
					assert.deepEqual(count, [heldRows], "every row stands")
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's ErrorResponse of the guard and pg_class after its transaction"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/catalog.ts",
				original:
					'\t\t\t\t\t\tcondition: valueBinary("<>", { kind: "plVar", name: held }, lit.text("0", types.text)),\n',
				replacement: "\t\t\t\t\t\tcondition: lit.bool(false),\n",
				why: "The block never refuses: a retired table holding rows is dropped, its history lost."
			}
		]
	}
)

/**
 * The crossing ends every other session of the installation's logins before its COMMIT (sql/ast.ts TerminateLogins,
 * sql/catalog.ts terminateLoginsBlock), in its transaction, once it holds the ledger: an idle session a login opened
 * before the crossing is gone after it, its next statement failing at the connection; the count of sessions ended is
 * set session-wide, `grizzle.terminated`, which the crossing's receipt reads after the COMMIT; a session the login opens
 * after it serves. The migration identity's own other sessions are none of them (it owns the ledger), nor a superuser's.
 *
 * Oracle: PostgreSQL 19's pg_terminate_backend and pg_stat_activity. Features: one box.
 */
export const theCrossingEndsEveryOtherSessionOfTheInstallationsLoginsBeforeItsCommit = property.exhaust(
	finite((source) => source.draw(element(["an idle session of a login"] as const))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["an idle session of a login"],
		box: "a ledger table the owner owns, a login holding SELECT on it with an idle session, an owner's second session; the crossing's terminate block in a transaction holding the ledger ACCESS EXCLUSIVE",
		check:
			({ substrate }, c: Case<"an idle session of a login">) =>
			(box) =>
				Effect.gen(function* () {
					c.note(box)
					const s = yield* Substrate
					const schema = yield* s.schema({ create: true, label: "ended" })
					const ledger: ObjectName = { schema, name: "ledger" }
					const qualified = `${quoteIdent(schema)}.${quoteIdent("ledger")}`
					yield* s.admin.query(`CREATE TABLE ${qualified} (id integer PRIMARY KEY)`, [])
					const login = yield* s.role(schema, "reader_app")
					yield* s.admin.query(`GRANT USAGE ON SCHEMA ${quoteIdent(schema)} TO ${quoteIdent(login.role)}`, [])
					yield* s.admin.query(`GRANT SELECT ON ${qualified} TO ${quoteIdent(login.role)}`, [])
					const [owner] = yield* s.admin.queryValues("SELECT current_user::text", [])
					yield* s.superuser(`GRANT pg_signal_backend TO ${quoteIdent(String(owner?.[0]))}`)
					const before = yield* s.session({ as: { _tag: "Login", credentials: login }, role: Option.none(), label: "before" })
					yield* Effect.orDie(before.query(`SELECT id FROM ${qualified}`, []))
					const sibling = yield* s.session({ ...ownerSession(), label: "the migration identity's other session" })
					const crossing = yield* s.session({ ...ownerSession(), label: "crossing" })
					yield* Effect.orDie(crossing.begin)
					yield* Effect.orDie(crossing.query("SELECT pg_catalog.set_config('lock_timeout', '5000ms', true)", []))
					yield* Effect.orDie(crossing.query(`LOCK TABLE ${qualified} IN ACCESS EXCLUSIVE MODE NOWAIT`, []))
					yield* Effect.orDie(crossing.query(printStatement({ kind: "terminateLogins", ledger }), []))
					yield* Effect.orDie(crossing.commit)
					const [ended] = yield* Effect.orDie(
						crossing.values("SELECT pg_catalog.current_setting('grizzle.terminated')", [])
					)
					assert.deepEqual(ended, ["1"], "one session ended, its count set session-wide past the COMMIT")
					const gone = yield* Effect.result(before.query("SELECT 1", []))
					assert.ok(Result.isFailure(gone), "the login's session opened before the crossing is gone")
					if (Result.isFailure(gone)) {
						const reason = gone.failure.reason
						assert.ok(
							reason._tag === "ConnectionError" || (reason._tag === "ServerError" && reason.fields.code === "57P01"),
							`its next statement fails at the connection: ${reason._tag === "ServerError" ? reason.fields.code : reason._tag}`
						)
					}
					yield* Effect.orDie(sibling.query("SELECT 1", []))
					const after = yield* s.session({ as: { _tag: "Login", credentials: login }, role: Option.none(), label: "after" })
					yield* Effect.orDie(after.query(`SELECT id FROM ${qualified}`, []))
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's pg_terminate_backend, which ends a backend and waits for its exit up to its timeout"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/catalog.ts",
				original: "\t\t\t\t\t\t\t\tlit.bool(false)\n\t\t\t\t\t\t\t])\n",
				replacement: "\t\t\t\t\t\t\t\tlit.bool(true)\n\t\t\t\t\t\t\t])\n",
				why: "The count is set local to the crossing's transaction: its COMMIT discards it, and the receipt reads none."
			}
		]
	}
)

/**
 * The queued ledger lock's protocol (adapter/migrate/apply.ts underLockWait): `readers` sessions each take the ledger's
 * fence in a loop, `LOCK … IN ACCESS SHARE MODE NOWAIT` held `readMillis` in its transaction, as every Db transaction's
 * fence is; meanwhile one session takes `LOCK … IN ACCESS EXCLUSIVE MODE`, queued, under a lock_timeout. PostgreSQL 19
 * grants no later request conflicting with a waiter ahead of it (lock.c LockAcquireExtended, waitMask): the exclusive
 * wait is bounded by the fences held when it queued, one read's duration (and a scheduling margin), never starved by
 * fences that keep arriving; every fence that tries while it waits or holds is refused 55P03 at once, never queued and
 * never granted ahead of it.
 *
 * Oracle: PostgreSQL 19's lock manager. Features: none, one box. The measured wait is the case's note.
 */
export const aQueuedExclusiveLockWaitsOneReadAndLaterFencesAreRefusedNotQueued = property.exhaust(
	finite((source) => source.draw(element(["twelve readers"] as const))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["twelve readers"],
		box: "12 sessions looping a 20 ms ACCESS SHARE NOWAIT fence on one table; one queued ACCESS EXCLUSIVE held 80 ms",
		check:
			({ substrate }, c: Case<"twelve readers">) =>
			(box) =>
				Effect.gen(function* () {
					const s = yield* Substrate
					const schema = yield* s.schema({ create: true, label: "fence" })
					const ledger = `${quoteIdent(schema)}.${quoteIdent("ledger")}`
					yield* s.admin.query(`CREATE TABLE ${ledger} (id integer PRIMARY KEY)`, [])
					const now = Clock.currentTimeMillis
					const sessions = yield* Effect.forEach(Arr.makeBy(readers, (i) => i), (i) =>
						s.session({ ...ownerSession(), label: `reader ${i}` })
					)
					const exclusive = yield* s.session({ ...ownerSession(), label: "migrate" })
					const started = yield* now
					/** The window the readers loop over: before, during and after the exclusive lock. */
					const until = started + 1500
					const fence = (r: (typeof sessions)[number]): Effect.Effect<ReadonlyArray<FenceTry>> =>
						Effect.gen(function* () {
							const tries: Array<FenceTry> = []
							while ((yield* now) < until) {
								const began = yield* now
								yield* Effect.orDie(r.begin)
								const locked = yield* Effect.result(
									r.query(`LOCK TABLE ${ledger} IN ACCESS SHARE MODE NOWAIT`, [])
								)
								if (Result.isSuccess(locked)) {
									yield* Effect.orDie(r.query(`SELECT pg_catalog.pg_sleep(${readMillis / 1000})`, []))
									yield* Effect.orDie(r.commit)
									tries.push({ began, ended: yield* now, granted: true, sqlstate: "" })
								} else {
									yield* Effect.orDie(r.rollback)
									const reason = locked.failure.reason
									tries.push({
										began,
										ended: yield* now,
										granted: false,
										sqlstate: reason._tag === "ServerError" ? reason.fields.code : reason._tag
									})
								}
							}
							return tries
						})
					const take = Effect.gen(function* () {
						yield* Effect.sleep(400)
						yield* Effect.orDie(exclusive.begin)
						yield* Effect.orDie(exclusive.query("SET LOCAL lock_timeout = '5000ms'", []))
						const asked = yield* now
						yield* Effect.orDie(exclusive.query(`LOCK TABLE ${ledger} IN ACCESS EXCLUSIVE MODE`, []))
						const granted = yield* now
						yield* Effect.orDie(exclusive.query(`SELECT pg_catalog.pg_sleep(${spanMillis / 1000})`, []))
						yield* Effect.orDie(exclusive.commit)
						const released = yield* now
						return { asked, granted, released }
					})
					const [held, ...fences] = yield* Effect.all([take, ...Arr.map(sessions, fence)], {
						concurrency: "unbounded"
					})
					const tries = Arr.flatten(fences)
					const waited = held.granted - held.asked
					c.note(box)
					yield* Effect.logInfo(`queued exclusive waited ${waited} ms; ${tries.length} fences tried`)
					/** A fence that began once the exclusive lock was asked for and ended before it was released. */
					const behind = Arr.filter(tries, (t) => t.began >= held.asked + 2 && t.ended <= held.released)
					const longestHold = Arr.reduce(
						Arr.filter(tries, (t) => t.granted),
						0,
						(most, t) => Math.max(most, t.ended - t.began)
					)
					assert.ok(
						waited <= longestHold + 100,
						`the exclusive wait, ${waited} ms, is bounded by one fence's hold, ${longestHold} ms at most, and a scheduling margin`
					)
					assert.ok(Arr.isReadonlyArrayNonEmpty(behind), "fences tried while the exclusive lock was queued or held")
					assert.deepEqual(
						Arr.dedupe(Arr.map(behind, (t) => (t.granted ? "granted" : t.sqlstate))),
						[sqlstates.lockNotAvailable],
						"every fence tried behind the queued exclusive lock is refused 55P03 at once, none granted ahead of it"
					)
					assert.ok(
						Arr.every(behind, (t) => t.ended - t.began < spanMillis),
						"no fence behind it waited: each was refused at once"
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's lock manager: a request conflicting with a waiter's mode waits behind it, or is refused NOWAIT"
		},
		kept: [],
		kills: []
	}
)

/**
 * A catalog read of migrate's session is bounded by the session's lock_timeout, set once as it opens (adapter/migrate/
 * apply.ts boundSession): the drift check deparses each whole view by pg_get_viewdef, which PostgreSQL 19 runs through
 * AcquireRewriteLocks (ruleutils.c), ACCESS SHARE on every relation the view reads; a session holding one of them ACCESS
 * EXCLUSIVE, idle in its transaction, stalled `grizzle migrate --lock-wait 0` with no bound. Under the session's
 * lock_timeout of its lock wait (here 0, set as 1 ms), the read is refused 55P03 at once, never waiting.
 *
 * Oracle: PostgreSQL 19's lock manager and ruleutils.c. Features: one box.
 */
export const aViewDeparseUnderTheSessionsLockTimeoutIsRefusedAtOnceNotStalled = property.exhaust(
	finite((source) => source.draw(element(["a holder of the view's table"] as const))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["a holder of the view's table"],
		box: "a table item, a view over it, a session holding item ACCESS EXCLUSIVE idle in its transaction; pg_get_viewdef under lock_timeout 1 ms",
		check:
			({ substrate }, c: Case<"a holder of the view's table">) =>
			(box) =>
				Effect.gen(function* () {
					c.note(box)
					const s = yield* Substrate
					const schema = yield* s.schema({ create: true, label: "deparse" })
					const item = `${quoteIdent(schema)}.${quoteIdent("item")}`
					const view = `${quoteIdent(schema)}.${quoteIdent("item_whole")}`
					yield* s.admin.query(`CREATE TABLE ${item} (id integer PRIMARY KEY)`, [])
					yield* s.admin.query(`CREATE VIEW ${view} AS SELECT id FROM ${item}`, [])
					const holder = yield* s.session({ ...ownerSession(), label: "holder" })
					const migrate = yield* s.session({ ...ownerSession(), label: "migrate" })
					yield* Effect.orDie(holder.begin)
					yield* Effect.orDie(holder.query(`LOCK TABLE ${item} IN ACCESS EXCLUSIVE MODE NOWAIT`, []))
					yield* Effect.orDie(migrate.query("SELECT pg_catalog.set_config('lock_timeout', '1ms', false)", []))
					const asked = yield* Clock.currentTimeMillis
					const read = yield* Effect.result(
						migrate.query(`SELECT pg_catalog.pg_get_viewdef($1::pg_catalog.regclass, false)`, [view])
					)
					const answered = yield* Clock.currentTimeMillis
					yield* Effect.orDie(holder.rollback)
					assert.ok(Result.isFailure(read), "the deparse is refused while the view's table is held")
					if (Result.isFailure(read)) {
						const reason = read.failure.reason
						assert.equal(
							reason._tag === "ServerError" ? reason.fields.code : reason._tag,
							sqlstates.lockNotAvailable,
							"refused 55P03, the lock_timeout's refusal"
						)
					}
					assert.ok(answered - asked < 1000, `refused at once, in ${answered - asked} ms, never stalled`)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19: pg_get_viewdef locks the view's relations; lock_timeout bounds the wait"
		},
		kept: [],
		kills: []
	}
)

/** Tables whose NOT NULL constraints' names PostgreSQL 19 chooses, by their names and their columns' names: short; a
 * table's name long enough to be cut; a column's name long enough to be cut; and two columns whose cut names meet. */
const namedShapes = [
	{ table: "ledger_files", columns: ["folder", "file", "ordinal", "digest"] },
	{ table: "drift_proofs_of_every_installation_and_more", columns: ["description", "object", "ddl"] },
	{ table: "t", columns: ["a_column_whose_name_is_long_enough_to_be_cut_by_postgres_itself"] },
	{
		table: "a_table_name_that_takes_most_of_the_sixty_three",
		columns: ["shared_prefix_of_a_long_column_one", "shared_prefix_of_a_long_column_two"]
	}
] as const

/**
 * The NOT NULL constraints' names a crossing renames with a carried table (deploy/diff/relocate.ts notNullNames) are
 * PostgreSQL 19's own choice (pg_constraint.c ChooseConstraintName, indexcmds.c makeObjectName): for each table of
 * `namedShapes`, created with its columns NOT NULL, each column's NOT NULL constraint in pg_constraint is named as
 * notNullNames names it, cut names and a meeting of two included.
 *
 * Oracle: PostgreSQL 19's pg_constraint. Features: one box.
 */
export const notNullNamesAreTheNamesPostgresChooses = property.exhaust(
	finite((source) => source.draw(element(["every shape"] as const))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["every shape"],
		box: "four tables: short names, a long table name, a long column name, two long columns whose cut names meet",
		check:
			({ substrate }, c: Case<"every shape">) =>
			(box) =>
				Effect.gen(function* () {
					c.note(box)
					const s = yield* Substrate
					const schema = yield* s.schema({ create: true, label: "notnull" })
					for (const shape of namedShapes) {
						const table = `${quoteIdent(schema)}.${quoteIdent(shape.table)}`
						yield* s.admin.query(
							`CREATE TABLE ${table} (${Arr.join(
								Arr.map(shape.columns, (col) => `${quoteIdent(col)} integer NOT NULL`),
								", "
							)})`,
							[]
						)
						const chosen = yield* s.admin.queryValues(
							"SELECT k.conname::text FROM pg_catalog.pg_constraint AS k JOIN pg_catalog.pg_attribute AS a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1] WHERE k.conrelid = $1::pg_catalog.regclass AND k.contype = 'n' ORDER BY a.attnum",
							[table]
						)
						assert.deepEqual(
							Arr.map(chosen, (r) => String(r[0])),
							[...notNullNames(shape.table, shape.columns)],
							`${shape.table}'s NOT NULL constraints are named as notNullNames names them`
						)
					}
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: { kind: "postgresql", name: "PostgreSQL 19's own choice of each NOT NULL constraint's name" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/relocate.ts",
				original: "\t\tif (chars1 > chars2) {\n",
				replacement: "\t\tif (chars1 >= chars2) {\n",
				why: "Two names of one length are cut from the table's first, where PostgreSQL cuts the column's: a crossing renames a constraint to a name no fresh installation gives it."
			}
		]
	}
)
