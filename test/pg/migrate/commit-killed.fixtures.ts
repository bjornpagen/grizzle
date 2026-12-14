/**
 * What commit-killed.test.ts reads: an installation at its first version, its migrate to the second run through a tap
 * that holds every byte the migrate's client writes once the second folder's body is on the wire, and the client killed
 * there, before its COMMIT reaches the server.
 */

import { defined } from "@bjornpagen/testing/assert"
import { regex } from "arkregex"
import { Array as Arr, Effect, Fiber, String as Str } from "effect"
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
import { makeTap, type WireWindow } from "#test/support/wire-tap.ts"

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
 * Where the client is killed: once the folder's body has answered and before its COMMIT is sent (`between body and
 * COMMIT`); or while the server's backend is inside the body's statement, held in a ddl_command_start event trigger
 * that waits on an advisory lock a stray session holds, every message the client wrote after it already in the
 * backend's input (`mid-statement`).
 */
export const killPoints = ["between body and COMMIT", "mid-statement"] as const

export type KillPoint = (typeof killPoints)[number]

/** What a case observed. */
export interface KilledRun {
	/** Whether the folder's COMMIT had left for the server before its body's answers came back. */
	readonly commitBeforeAnswers: boolean
	/** The killed run's outcome tag. */
	readonly killed: string
	/** The ledger's complete folders after the kill, and after the rerun, by name. */
	readonly afterKill: ReadonlyArray<string>
	readonly afterRerun: ReadonlyArray<string>
	/** Whether the ledger stood partial after the kill (a folder entered and not finished). */
	readonly partialAfterKill: boolean
	/** Each folder of the history, by name. */
	readonly folders: ReadonlyArray<string>
}

/** The messages of `window`'s frontend events, in order, each with whether a backend ReadyForQuery came after it. */
const commitLeftBeforeAnswer = (window: WireWindow, bodyMarker: string): boolean => {
	let bodySent = false
	for (const event of window.events) {
		if (event.side === "frontend") {
			for (const m of event.messages) {
				if (Str.includes(bodyMarker)(m.text)) {
					bodySent = true
				}
				if (bodySent && isCommit(m.text)) {
					return true
				}
			}
		} else if (bodySent && event.message.type === "Z") {
			return false
		}
	}
	return false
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
		const addedTable = defined(second.plan.tables["Added"], "Added's table").name.name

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
		if (point === "mid-statement") {
			yield* stray.values(`SELECT pg_catalog.pg_advisory_lock(${holdKey})`, [])
			yield* substrate.superuser(
				`CREATE FUNCTION public.killed_hold() RETURNS pg_catalog.event_trigger LANGUAGE plpgsql AS $$BEGIN PERFORM pg_catalog.pg_advisory_lock(${holdKey}); PERFORM pg_catalog.pg_advisory_unlock(${holdKey}); END$$`
			)
			yield* substrate.superuser(
				"CREATE EVENT TRIGGER killed_hold ON ddl_command_start WHEN TAG IN ('CREATE TABLE') EXECUTE FUNCTION public.killed_hold()"
			)
		}
		const run = yield* Effect.scoped(
			openMigrationSession(connection).pipe(
				Effect.flatMap((m) => applyOnSession(m, [target], noLockWait))
			)
		).pipe(Effect.result, Effect.forkChild)
		/** Whether the folder's COMMIT left before the body answered, read off the wire once the client is killed. */
		let commitBeforeAnswers = false
		if (point === "between body and COMMIT") {
			yield* tap.until(() =>
				Arr.some(tap.since(mark).frontend, (m) => Str.includes(addedTable)(m.text))
			)
			tap.sent.hold()
			yield* tap.until(() => {
				const window = tap.since(mark)
				const bodyAt = Arr.findFirstIndex(
					window.events,
					(e) =>
						e.side === "frontend" && Arr.some(e.messages, (m) => Str.includes(addedTable)(m.text))
				)
				return (
					bodyAt._tag === "Some" &&
					Arr.some(
						Arr.drop(window.events, bodyAt.value + 1),
						(e) => e.side === "backend" && e.message.type === "Z"
					)
				)
			})
			commitBeforeAnswers = commitLeftBeforeAnswer(tap.since(mark), addedTable)
			tap.sent.cut()
		} else {
			const strayPid = Number(
				defined(
					defined((yield* stray.values("SELECT pg_catalog.pg_backend_pid()", []))[0], "row")[0],
					"pid"
				)
			)
			const env = yield* exploreEnv(substrate)
			yield* awaitBlockedBy(env.observer, strayPid, substrate.owner.role)
			commitBeforeAnswers = Arr.some(tap.since(mark).frontend, (m) => isCommit(m.text))
			tap.sent.cut()
			yield* stray.values(`SELECT pg_catalog.pg_advisory_unlock(${holdKey})`, [])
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
		}
		const killed = yield* Fiber.join(run)

		const ledgerNow = Effect.scoped(
			openMigrator(substrate, substrate.owner).pipe(Effect.flatMap((m) => observedLedger(m, at)))
		)
		const afterKillState = yield* ledgerNow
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
			commitBeforeAnswers,
			killed: killed._tag === "Success" ? "applied" : killed.failure.reason._tag,
			afterKill: Arr.map(afterKillState.complete, (f) => f.folder),
			afterRerun: Arr.map(afterRerunState.complete, (f) => f.folder),
			partialAfterKill: afterKillState.kind === "partial",
			folders: Arr.map(folders, (f) => f.name)
		} satisfies KilledRun
	}).pipe(Effect.scoped)
