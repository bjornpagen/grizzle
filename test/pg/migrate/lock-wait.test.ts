/**
 * A migrate run waits out a stray holder of a table a folder locks at once, never forming a lock cycle with it, on
 * PostgreSQL 19 (adapter/migrate/apply.ts runFile, LockWait): a file whose statement is a LOCK TABLE ... NOWAIT, as the
 * crossing's first statement is (deploy/diff/relocate.ts), refused 55P03 while another session holds the table, rolls
 * back holding nothing and is tried again each deadlock_timeout until the run's lock wait ends.
 *
 * Each case installs Sets with one row and a custom migration whose one file locks the installation's sealed sessions'
 * table ACCESS EXCLUSIVE NOWAIT, then updates Sets' row (inside its bracket, Sets being immutable); a stray session holds
 * the sessions' table in ACCESS SHARE (a read in an open transaction), which ACCESS EXCLUSIVE conflicts with:
 *
 * - **waited out:** the run, under a lock wait no case reaches, is refused 55P03 once; the stray then commits, and the
 *   next try applies the folder, the row as the folder writes it, no deadlock (40P01) ever raised;
 * - **past its wait:** the run, under no lock wait, is refused with LockWaitExpired at its first refusal, naming the
 *   stray's pid among the holders, the folder unapplied and the row as it stood;
 * - **the ledger held, the fence served:** the stray, the substrate's owner, whose role stores no transaction_timeout,
 *   reads the ledger itself; the run is never queued behind it, so every Db transaction's fence (ACCESS SHARE NOWAIT on
 *   the ledger) taken until its first refusal, and once after, is granted; the stray then commits and the run applies;
 * - **the ledger held by a login, queued:** the stray is the installation's login `desk`, whose role stores its SLA's
 *   transaction_timeout (ten minutes, past any case), reading the ledger; after its first refusal the run's next attempt
 *   waits in the ledger's queue, an AccessExclusiveLock blocked by the stray, before any second refusal; a fence taken
 *   while it waits is refused 55P03; the stray then commits, the queued lock is granted and the run applies.
 *
 * Oracle: specification, the wait's claim: a run never holds a lock while it waits, so it ends applied once the holder
 * ends, or refused naming the holder past its wait; and it queues for the ledger only behind holders the server ends
 * within a bound.
 */
import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Clock, Deferred, Effect, Fiber, Option } from "effect"
import { applyOnSession } from "#adapter/migrate/apply.ts"
import { committedInput } from "#adapter/migrate/input.ts"
import type { MigrationSession } from "#adapter/migrate/session.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { waits } from "#test/pg/migrate/lock-wait.dictionary.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import { customDataStep } from "#test/support/migrate/kit.ts"
import { installFirst, setsOf } from "#test/support/pg/closed/codes.fixtures.ts"
import { openMigrator, parsedTarget } from "#test/support/pg/migrate/support.ts"
import {
	baseSubstrate,
	ownerSession,
	roleSession,
	Substrate
} from "#test/support/substrate/substrate.ts"

type Wait = Parameters<(typeof waits)["includes"]>[0]

/** `m`, which resolves `refused` the first time a transaction of it is refused 55P03, and `again` the second time. */
const signalling = (
	m: MigrationSession,
	refused: Deferred.Deferred<void>,
	again: Deferred.Deferred<void>
): MigrationSession => ({
	...m,
	transaction: (statements) =>
		Effect.tapError(m.transaction(statements), (failure) =>
			failure._tag === "BatchRefused" && failure.failure.sqlstate === sqlstates.lockNotAvailable
				? refused.pipe(
						Deferred.isDone,
						Effect.flatMap((before) => Deferred.succeed(before ? again : refused, undefined))
					)
				: Effect.void
		)
})

/** A run waits out a stray holder of a table a folder locks NOWAIT and applies it, or past its wait is refused naming the holder. */
export const aRunWaitsOutAStrayHolderOfATableItsFolderLocksAtOnceAndAppliesOrPastItsWaitIsRefusedNamingTheHolder =
	property.exhaust(finite(word(waits)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"waited out",
			"past its wait",
			"the ledger held, the fence served",
			"the ledger held by a login, queued",
			"a statement's lock bounded"
		] satisfies ReadonlyArray<Reached<Wait>>,
		check:
			({ substrate }, c: Case<Wait>) =>
			(wait) =>
				Effect.gen(function* () {
					c.note(wait)
					const taken = yield* Substrate
					const { m, first } = yield* installFirst("lock_wait", (name) =>
						setsOf(name, {
							closed: parsedName("Pair"),
							slots: [
								{ kind: "live", handle: "Left" },
								{ kind: "live", handle: "Right" }
							],
							spellings: { plain: 1 }
						})
					)
					const table = printObjectName(m.names.relation("Sets"))
					const id = quoteIdent(m.names.column("Sets", "id"))
					const members = quoteIdent(m.names.column("Sets", "members"))
					yield* m.owner.query(
						`INSERT INTO ${table} (${id}, ${members}) VALUES (1, X'C0'::bit(8))`,
						[]
					)
					/** The installation's sealed sessions' table, in its internals schema, which no statement of the folder
					 * but its NOWAIT lock and no bracket of its guards reaches, so only that lock meets the stray's hold. */
					const heldTable = printObjectName({
						schema: m.installation.names.schema,
						name: identifierOf(identity.sessions())
					})
					const folder = customDataStep(m.snapshot, m.folders.length, [
						wait === "a statement's lock bounded"
							? `LOCK TABLE ${heldTable} IN ACCESS EXCLUSIVE MODE;`
							: `LOCK TABLE ${heldTable} IN ACCESS EXCLUSIVE MODE NOWAIT;`,
						`UPDATE ${table} SET ${members} = X'00'::bit(8) WHERE ${id} = 1;`
					])
					/** The installation's ledger, which every transaction of the run locks first, NOWAIT. */
					const ledger = printObjectName({
						schema: m.installation.names.schema,
						name: identifierOf(identity.ledger())
					})
					/** The stray: the login `desk`, whose role stores its SLA's transaction_timeout, where the run queues
					 * behind it; else the substrate's owner, whose role stores none. */
					const stray = yield* taken.session({
						...(wait === "the ledger held by a login, queued"
							? roleSession(m.world(first.writer).login)
							: ownerSession()),
						label: "stray"
					})
					yield* stray.begin
					yield* stray.query(
						`SELECT 1 FROM ${wait === "the ledger held, the fence served" || wait === "the ledger held by a login, queued" ? ledger : heldTable}`,
						[]
					)
					const [pidRow] = yield* stray.values("SELECT pg_catalog.pg_backend_pid()::text", [])
					const strayPid = Number(pidRow?.[0])
					const refused = yield* Deferred.make<void>()
					const again = yield* Deferred.make<void>()
					const opened = yield* openMigrator(taken, m.ambientOwner.credentials)
					const migrator = signalling(opened, refused, again)
					const parsed = parsedTarget({ snapshot: m.snapshot, folders: [...m.folders, folder] })
					const target = yield* Effect.fromResult(committedInput(parsed))
					const held = Effect.map(
						m.owner.values(`SELECT ${members}::text FROM ${table} WHERE ${id} = 1`, []),
						(rows) => Arr.map(rows, (r) => String(r[0]))
					)
					if (wait === "past its wait") {
						const outcome = yield* Effect.result(applyOnSession(migrator, [target], { millis: 0 }))
						assert.ok(outcome._tag === "Failure", "the run is refused past its wait")
						const reason = outcome.failure.reason
						assert.ok(
							reason._tag === "LockWaitExpired" &&
								Arr.some(reason.holders, (h) => h.pid === strayPid),
							`the refusal is LockWaitExpired naming the stray's pid ${strayPid}: ${outcome.failure.message}`
						)
						yield* stray.commit
						const left = yield* held
						assert.deepEqual(left, ["11000000"], "the folder is unapplied, the row as it stood")
						return
					}
					if (wait === "a statement's lock bounded") {
						/** The file's LOCK waits, the ledger held, under the run's lock wait alone: refused past it, the stray
						 * holding on; with no bound it would wait for the stray, the ledger's every fence refused, for ever. */
						const outcome = yield* Effect.result(
							applyOnSession(migrator, [target], { millis: 2_000 })
						)
						assert.ok(
							outcome._tag === "Failure" && outcome.failure.reason._tag === "LockWaitExpired",
							`a statement's lock is waited for under the run's lock wait, then refused as LockWaitExpired: ${outcome._tag === "Failure" ? outcome.failure.message : "applied"}`
						)
						yield* stray.commit
						const left = yield* held
						assert.deepEqual(left, ["11000000"], "the folder is unapplied, the row as it stood")
						return
					}
					if (wait === "the ledger held, the fence served") {
						/** The run's ledger lock, queued first, waits behind the stray, a session the server ends at no bound,
						 * at most its lock wait (adapter/migrate/apply.ts underLockWait): every Db transaction's fence taken
						 * while it waits is refused 55P03 at once, and the run is refused LockWaitExpired at about 2 s, naming the
						 * stray, the ledger's place the installation's internals schema, nothing applied. */
						const waiting = yield* applyOnSession(migrator, [target], { millis: 2_000 }).pipe(
							Effect.result,
							Effect.forkChild
						)
						const asked = yield* Clock.currentTimeMillis
						yield* taken.awaitBlockedBy(strayPid, m.ambientOwner.credentials.role)
						const fence = yield* taken.session({ ...ownerSession(), label: "fence" })
						yield* fence.begin
						const taking = yield* Effect.result(
							fence.query(`LOCK TABLE ${ledger} IN ACCESS SHARE MODE NOWAIT`, [])
						)
						yield* fence.rollback
						assert.ok(
							taking._tag === "Failure" &&
								taking.failure.reason._tag === "ServerError" &&
								taking.failure.reason.fields.code === sqlstates.lockNotAvailable,
							`a Db transaction's fence is refused 55P03 while the run waits in the ledger's queue: ${taking._tag === "Failure" ? taking.failure.message : "it was granted"}`
						)
						const outcome = yield* Fiber.join(waiting)
						const ended = yield* Clock.currentTimeMillis
						assert.ok(
							outcome._tag === "Failure" &&
								outcome.failure.reason._tag === "LockWaitExpired" &&
								Arr.some(outcome.failure.reason.holders, (h) => h.pid === strayPid),
							`behind the stray the run is refused LockWaitExpired naming it: ${outcome._tag === "Failure" ? outcome.failure.message : "applied"}`
						)
						assert.ok(ended - asked < 4000, `refused at its lock wait of 2 s, never later: after ${ended - asked} ms`)
						yield* stray.commit
						const left = yield* held
						assert.deepEqual(left, ["11000000"], "the folder is unapplied, the row as it stood")
						return
					}
					const run = yield* applyOnSession(migrator, [target], { millis: 3_600_000 }).pipe(
						Effect.result,
						Effect.forkChild
					)
					if (wait === "the ledger held by a login, queued") {
						/** The run's first attempt: its wait in the ledger's queue behind the login, never refused NOWAIT first. */
						const queued = yield* Effect.raceFirst(
							taken.awaitBlockedBy(strayPid, m.ambientOwner.credentials.role).pipe(Effect.asSome),
							refused.pipe(Deferred.await, Effect.as(Option.none()))
						)
						assert.ok(
							Option.isSome(queued) &&
								queued.value.locktype === "relation" &&
								queued.value.mode === "AccessExclusiveLock",
							`the run's first attempt waits for the ledger's AccessExclusiveLock behind the login: ${Option.isSome(queued) ? `${queued.value.locktype} ${queued.value.mode}` : "refused NOWAIT"}`
						)
						const fence = yield* taken.session({ ...ownerSession(), label: "fence" })
						yield* fence.begin
						const taking = yield* Effect.result(
							fence.query(`LOCK TABLE ${ledger} IN ACCESS SHARE MODE NOWAIT`, [])
						)
						yield* fence.rollback
						assert.ok(
							taking._tag === "Failure" &&
								taking.failure.reason._tag === "ServerError" &&
								taking.failure.reason.fields.code === sqlstates.lockNotAvailable,
							`a Db transaction's fence is refused 55P03 while the run waits in the ledger's queue: ${taking._tag === "Failure" ? taking.failure.message : "it was granted"}`
						)
					}
					if (wait !== "the ledger held by a login, queued") {
						yield* Deferred.await(refused)
					}
					yield* stray.commit
					const outcome = yield* Fiber.join(run)
					assert.ok(
						outcome._tag === "Success",
						`the run applies once the stray commits: ${outcome._tag === "Failure" ? outcome.failure.message : ""}`
					)
					const written = yield* held
					assert.deepEqual(written, ["00000000"], "the folder wrote the row after the stray")
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (need) => need.substrate)
					)
				),
		oracle: { kind: "specification", name: "a run never holds a lock while it waits" },
		box: "each way a run meets a stray holder",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original:
					"\t\t\treturn [lockTimeoutStatement(lock.hold).text, statements.exclusive.text]\n",
				replacement: "\t\t\treturn [statements.exclusive.text]\n",
				why: "A statement's lock after the ledger's waits unbounded: the run waits for the stray for ever while it holds the ledger, every Db fence refused meanwhile, and the bounded case hangs."
			},
			{
				file: "packages/engine/src/deploy/ledger/ledger.ts",
				original: '\texclusive: ledgerLock(schema, "ACCESS EXCLUSIVE", "nowait"),\n',
				replacement: '\texclusive: ledgerLock(schema, "ACCESS EXCLUSIVE", "wait"),\n',
				why: "A NOWAIT try of the run's ledger lock after its queued attempt waits unbounded behind the stray: past the queued attempt's lock_timeout the run never ends at its lock wait."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "\t\t\tfailure.failure.sqlstate !== sqlstates.lockNotAvailable\n\t\t) {",
				replacement: "\t\t\tfailure.failure.sqlstate !== sqlstates.deadlockDetected\n\t\t) {",
				why: "A refused NOWAIT lock is never tried again: the run stops at its first 55P03 as a failed statement, never applying after the stray commits, nor refused as LockWaitExpired naming it; the property fails at both cases."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "\t\t\t\t\t\t\t\t\t\t\t\tOption.isSome(bound)\n",
				replacement: "\t\t\t\t\t\t\t\t\t\t\t\tOption.isNone(bound)\n",
				why: "A ledger held only by a login, whose role stores a transaction_timeout, is never waited for in the ledger's queue: the run's next attempt after its first refusal is NOWAIT again and refused a second time, no AccessExclusiveLock ever waits behind the login, so the queued case fails; every other case, whose holders hold no such bound, is queued under a lock_timeout of no value and fails too."
			}
		]
	})
