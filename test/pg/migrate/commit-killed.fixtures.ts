/**
 * What commit-killed.test.ts reads: an installation at its first version, its migrate to the second run through a tap
 * that holds every byte the migrate's client writes once the second folder's body is on the wire, and the client killed
 * there, before its COMMIT reaches the server.
 */

import { defined } from "@bjornpagen/testing/assert"
import { regex } from "arkregex"
import { Array as Arr, Effect, Exit, Fiber, String as Str } from "effect"
import { applyOnSession } from "#adapter/migrate/apply.ts"
import { committedInput } from "#adapter/migrate/input.ts"
import { openMigrationSession } from "#adapter/migrate/session.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import {
	expectFreshCatalog,
	generatedHistory,
	installedSchemas,
	noPlaceholders
} from "#test/support/install-migrate.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { noLockWait } from "#test/support/migrate/lock-wait.ts"
import { clusterConnection, loginSignIn, migratingConnection } from "#test/support/pg.ts"
import { observedLedger } from "#test/support/pg/migrate/ledger-reads.ts"
import { openMigrator, parsedTarget } from "#test/support/pg/migrate/support.ts"
import { exploreEnv } from "#test/support/schedules/interleave.ts"
import { awaitBlockedBy } from "#test/support/substrate/barrier.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { makeTap } from "#test/support/wire-tap.ts"

const Kept = relation("Kept", { id: int4 }, ["id"])
const Added = relation("Added", { id: int4, n: int4 }, ["id"])

/**
 * The installation's version `step` under `name`: Kept, then Kept and Added, whose folder's one transactional body
 * creates Added's table (and every object over it), read whole by one role of one login.
 */
const versionAt = (step: 0 | 1) => (name: string) => {
	const base = schema(name, step === 0 ? [Kept] : [Kept, Added], [])
	return {
		schema: base,
		logins: [
			login(
				base,
				"server",
				[role(base, "reader", wholeEntriesOf(base), { writes: {}, contexts: [], scope: {} })],
				{ connections: 10, sla: { millis: 600_000 }, workload: [] }
			)
		],
		declarations: noDeclarations
	}
}

const versions = [versionAt(0), versionAt(1)] as const

/** A transaction's COMMIT, as a frontend message's text starts. */
const commitText = regex("^\\s*COMMIT\\b", "i")

/** Whether `text`, one frontend message's, is a transaction's COMMIT. */
const isCommit = (text: string): boolean => commitText.test(text)

/**
 * Where the client is killed, each point held on the server by an event trigger on the body's CREATE TABLE that waits
 * on an advisory lock a stray session holds: at the statement's end (ddl_command_end), the tap then holds every byte
 * the client writes, the stray lets the body answer, and the client is cut once it has written the folder's COMMIT
 * (`between body and COMMIT`); or at its start (ddl_command_start), the client cut while the backend is inside the
 * statement, every message it wrote after it already in the backend's input (`mid-statement`).
 */
export const killPoints = ["between body and COMMIT", "mid-statement", "lost COMMIT reply"] as const

export type KillPoint = (typeof killPoints)[number]

/** What a case observed. */
export interface KilledRun {
	/** Whether the folder's COMMIT applied on the server while its answer was held from the client, then the cut. */
	readonly replyLost: boolean
	/** Whether the event trigger's wait was seen on the server: the fault's point reached. */
	readonly hookFired: boolean
	/** Whether the client's COMMIT was written while the tap held its bytes, so the cut dropped it at the byte. */
	readonly commitHeld: boolean
	/** Whether the folder's COMMIT had left for the server before its body's answers came back. */
	readonly commitBeforeAnswers: boolean
	/** The killed run's outcome tag. */
	readonly killed: string
	/** The ledger's complete folders after the kill, and after the rerun, by name. */
	readonly afterKill: ReadonlyArray<string>
	readonly afterRerun: ReadonlyArray<string>
	/** Where the killed folder stood after the kill: no folder partial, or partial between two files (each recorded file
	 * a whole transaction's), never within one. */
	readonly stoppedAfterKill: "no folder partial" | "betweenFiles" | "withinFile"
	/** Whether Added's table, the killed file's, stood after the kill. */
	readonly addedAfterKill: boolean
	/** Each folder of the history, by name. */
	readonly folders: ReadonlyArray<string>
}

/**
 * Runs one case: the first version installed by the real runner; then the migrate to the second on a migration session
 * whose transport is a tap's (test/support/wire-tap.ts makeTap). Once the second folder's body (Added's CREATE TABLE) is
 * on the wire, the tap holds every later byte the client writes; once the body has answered, the client is killed: the
 * held bytes dropped, the connection to the server ended, so whatever the client had not yet sent never reaches the
 * server. Then a rerun on a fresh session.
 */
export const runKilled = (point: KillPoint) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const name = yield* substrate.schema({ create: false, label: "killed" })
		const history = yield* generatedHistory(versions, name, noPlaceholders)
		const first = Arr.headNonEmpty(history)
		const second = Arr.lastNonEmpty(history)
		const folders = Arr.map(history, (d) => d.folder)
		const at = {
			key: parsedKey(name),
			schema: defined(installedSchemas(first.plan.installation)[0], "root")
		}
		const targetAt = (step: number) =>
			Effect.fromResult(
				committedInput(
					parsedTarget({
						snapshot: defined(history[step], "the draft").snapshot,
						folders: Arr.take(folders, step + 1)
					})
				)
			)
		const firstTarget = yield* targetAt(0)
		yield* Effect.scoped(
			openMigrator(substrate, substrate.owner).pipe(
				Effect.flatMap((m) => applyOnSession(m, [firstTarget], noLockWait))
			)
		)
		const target = yield* targetAt(1)

		const tap = makeTap(substrate.cluster)
		const direct = clusterConnection(
			substrate.cluster,
			substrate.database,
			substrate.owner.password
		)
		const connection = migratingConnection(
			{ ...direct, transport: { ...tap.transport, credential: direct.transport.credential } },
			substrate.owner.role,
			loginSignIn(substrate.cluster)
		)
		const mark = tap.mark()
		/** The advisory lock the mid-statement point's event trigger waits on, a stray holding it. */
		const holdKey = 727_272
		const stray = yield* substrate.session({ ...ownerSession(), label: "stray" })
		yield* stray.values(`SELECT pg_catalog.pg_advisory_lock(${holdKey})`, [])
		yield* substrate.superuser(
			`CREATE FUNCTION public.killed_hold() RETURNS pg_catalog.event_trigger LANGUAGE plpgsql AS $$BEGIN PERFORM pg_catalog.pg_advisory_lock(${holdKey}); PERFORM pg_catalog.pg_advisory_unlock(${holdKey}); END$$`
		)
		yield* substrate.superuser(
			`CREATE EVENT TRIGGER killed_hold ON ${point === "mid-statement" ? "ddl_command_start" : "ddl_command_end"} WHEN TAG IN ('CREATE TABLE') EXECUTE FUNCTION public.killed_hold()`
		)
		const run = yield* Effect.scoped(
			openMigrationSession(connection).pipe(
				Effect.flatMap((m) => applyOnSession(m, [target], { millis: 3_600_000 }))
			)
		).pipe(Effect.result, Effect.forkChild)
		/**
		 * `wait`, or the run's end first: a run that ends before the fact the case waits for is the setup's failure,
		 * reported with how it ended, never a wait without end.
		 */
		const before = <A, E>(what: string, wait: Effect.Effect<A, E>) =>
			Effect.raceFirst(
				wait.pipe(Effect.as({ kind: "reached" as const })),
				Fiber.await(run).pipe(Effect.map((exit) => ({ kind: "ended" as const, exit })))
			).pipe(
				Effect.flatMap((reached) =>
					reached.kind === "reached"
						? Effect.void
						: Effect.die(
								new Error(
									`the killed run ended before ${what}: ${Exit.isSuccess(reached.exit) ? (reached.exit.value._tag === "Success" ? "applied" : `refused ${reached.exit.value.failure.message}`) : "interrupted"}`
								)
							)
				)
			)
		const strayPid = Number(
			defined(
				defined((yield* stray.values("SELECT pg_catalog.pg_backend_pid()", []))[0], "row")[0],
				"pid"
			)
		)
		const env = yield* exploreEnv(substrate)
		yield* before(
			"its backend waited in the event trigger at the body's CREATE TABLE",
			awaitBlockedBy(env.observer, strayPid, substrate.owner.role)
		)
		const hookFired = true
		const addedTable = defined(second.plan.tables["Added"], "Added's table").name.name
		/** Whether the client has written a COMMIT after the body's CREATE TABLE of Added: the folder's own. */
		const committed = () =>
			Arr.some(
				Arr.dropWhile(tap.since(mark).frontend, (m) => !Str.includes(addedTable)(m.text)),
				(m) => isCommit(m.text)
			)
		const commitBeforeAnswers = committed()
		/** Whether the server's answer to the folder's COMMIT was held from the client once the COMMIT had applied. */
		let replyLost = false
		if (point === "mid-statement") {
			tap.sent.hold()
			tap.sent.cut()
			yield* stray.values(`SELECT pg_catalog.pg_advisory_unlock(${holdKey})`, [])
		} else if (point === "between body and COMMIT") {
			tap.sent.hold()
			yield* stray.values(`SELECT pg_catalog.pg_advisory_unlock(${holdKey})`, [])
			yield* before(
				"its client wrote the folder's COMMIT",
				tap.until(() => committed())
			)
			tap.sent.cut()
		} else {
			const window = tap.since(mark)
			/** The body's ReadyForQuery messages still to come: its queries sent (each Sync or simple Query) less those
			 * answered, the session's startup's ReadyForQuery, which answers no query, aside; all of them let through, every
			 * byte after them held: the COMMIT's answer among them. */
			const outstanding =
				Arr.filter(window.frontend, (m) => m.type === "S" || m.type === "Q").length -
				(Arr.filter(window.backend, (m) => m.type === "Z").length -
					Arr.filter(window.frontend, (m) => m.type === "startup").length)
			tap.gate.hold(outstanding, { kind: "type", type: "Z" })
			yield* stray.values(`SELECT pg_catalog.pg_advisory_unlock(${holdKey})`, [])
			yield* before(
				"its client wrote the folder's COMMIT",
				tap.until(() => committed())
			)
			yield* before(
				"the folder's COMMIT applied on the server",
				Effect.gen(function* () {
					for (;;) {
						const rows = yield* env.observer.queryValues(
							"SELECT pg_catalog.count(*)::int4 FROM pg_catalog.pg_class AS c WHERE c.relname = $1 AND c.relkind = 'r'",
							[addedTable]
						)
						if (Number(defined(defined(rows[0], "row")[0], "count")) > 0) {
							return
						}
					}
				})
			)
			replyLost = tap.gate.delivered("Z") > 0 && committed()
			tap.sever({ kind: "cut" })
		}
		/** Whether the client's COMMIT was written while the tap held every byte, so the cut dropped it. */
		const commitHeld = point !== "lost COMMIT reply" && !commitBeforeAnswers && committed()
		for (;;) {
			const left = yield* env.observer.queryValues(
				"SELECT pg_catalog.count(*)::int4 FROM pg_catalog.pg_stat_activity AS a WHERE a.datname = pg_catalog.current_database() AND a.usename = $1::name AND a.pid <> pg_catalog.pg_backend_pid() AND a.pid <> $2::int4 AND a.state <> 'idle'",
				[substrate.owner.role, strayPid]
			)
			if (Number(defined(defined(left[0], "row")[0], "count")) === 0) {
				break
			}
		}
		yield* substrate.superuser("DROP EVENT TRIGGER killed_hold")
		yield* substrate.superuser("DROP FUNCTION public.killed_hold()")
		const killed = yield* Fiber.join(run)

		const ledgerNow = Effect.scoped(
			openMigrator(substrate, substrate.owner).pipe(Effect.flatMap((m) => observedLedger(m, at)))
		)
		const afterKillState = yield* ledgerNow
		const addedRows = yield* substrate.admin.queryValues(
			"SELECT pg_catalog.count(*)::int4 FROM pg_catalog.pg_class AS c WHERE c.relname = $1 AND c.relkind = 'r'",
			[addedTable]
		)
		const addedAfterKill = Number(defined(defined(addedRows[0], "row")[0], "count")) > 0
		yield* Effect.scoped(
			openMigrator(substrate, substrate.owner).pipe(
				Effect.flatMap((m) => applyOnSession(m, [target], noLockWait))
			)
		)
		const afterRerunState = yield* ledgerNow
		yield* expectFreshCatalog(second.plan.installation, (fresh) =>
			Effect.map(generatedHistory(versions, fresh, noPlaceholders), (h) => Arr.lastNonEmpty(h).plan)
		)
		return {
			hookFired,
			replyLost,
			commitHeld,
			commitBeforeAnswers,
			killed: killed._tag === "Success" ? "applied" : killed.failure.reason._tag,
			afterKill: Arr.map(afterKillState.complete, (f) => f.folder),
			afterRerun: Arr.map(afterRerunState.complete, (f) => f.folder),
			stoppedAfterKill:
				afterKillState.kind === "partial" ? afterKillState.partial.stopped : "no folder partial",
			addedAfterKill,
			folders: Arr.map(folders, (f) => f.name)
		} satisfies KilledRun
	}).pipe(Effect.scoped)
