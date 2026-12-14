/**
 * An apply stopped at a point of a folder's file, as the migrate suites stop one: by a statement there that fails, or
 * by one that waits on a lock another session holds, the apply interrupted once the server reports it waiting.
 *
 * A point is where a statement goes in a reviewed file (`Point`): before it, after a no-transaction file, or after its
 * k-th statement, a no-transaction file's statements the runner's own split (render/markers.ts splitStatements). Either
 * stop leaves the ledger as the files before the point left it: the folder unfinished once a file of it was recorded,
 * or once a no-transaction file of it began, whose folder row is recorded before its first statement.
 */
import { indices } from "@bjornpagen/grizzle-text/base/array"
import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Cause, Effect, Exit, Fiber, String as Str } from "effect"
import { applyLockKey } from "#adapter/migrate/apply-lock.ts"
import type { FolderTexts } from "#adapter/migrate/input.ts"
import type { InstallationKey } from "#compiler/core/identity.ts"
import {
	isNoTransaction,
	noTransactionMarker,
	splitStatements
} from "#compiler/deploy/render/markers.ts"
import { catalogExpr } from "#compiler/sql/print.ts"
import { chunked, joined } from "#test/support/chunked.ts"
import {
	apply,
	noFurther,
	openMigrator,
	type TextTarget
} from "#test/support/pg/migrate/support.ts"
import type { Credentials, RawSession } from "#test/support/substrate/session.ts"
import { Substrate, type SubstrateShape } from "#test/support/substrate/substrate.ts"

/** A statement that fails when it runs (22012), without its terminator. */
export const failingStatement = "SELECT 1 / 0"

/**
 * The advisory lock an interrupted apply waits on, in the two-key space, which no lock of grizzle's takes (sql/catalog.ts
 * advisoryKey keys one bigint): the lock holder holds it while the apply's injected statement waits on it.
 */
const waitKey = "1, 1"

/** A statement that waits on `waitKey` until the end of its transaction, without its terminator. */
export const waitingStatement = `SELECT pg_catalog.pg_advisory_xact_lock(${waitKey})`

/** Where a statement goes in a reviewed file: before it, after a no-transaction file, or after its k-th statement. */
export type Point =
	| { readonly at: "before" | "after"; readonly ordinal: number }
	| { readonly at: "within"; readonly ordinal: number; readonly statement: number }

/** Each file's points; a no-transaction file's statements are the runner's own split (splitStatements). */
export const pointsOf = (folder: FolderTexts): ReadonlyArray<Point> =>
	Arr.flatMap(folder.files, (f, i): ReadonlyArray<Point> => {
		const ordinal = i + 1
		if (!isNoTransaction(new ChunkView(f.text))) {
			return [{ at: "before", ordinal }]
		}
		const within = Arr.map(
			indices(splitStatements(new ChunkView(f.text)).length - 1),
			(k): Point => ({
				at: "within",
				ordinal,
				statement: k + 1
			})
		)
		return [{ at: "before", ordinal }, ...within, { at: "after", ordinal }]
	})

/** `text` with `statement` at `point`. */
const inject = (text: string, point: Point, statement: string): string => {
	switch (point.at) {
		case "after":
			return `${text}\n${statement};\n`
		case "before":
			return isNoTransaction(text)
				? Arr.join([noTransactionMarker, `${statement};`, ...Str.split(text, "\n").slice(1)], "\n")
				: `${statement};\n${text}`
		case "within": {
			const split = splitStatements(text)
			return Arr.join(
				Arr.map(
					[...split.slice(0, point.statement), statement, ...split.slice(point.statement)],
					(s) => `${s};\n`
				),
				""
			)
		}
	}
}

/** `folder` with `statement` at `point` of its file of the point's ordinal: the folder, and that file's name. */
export const stoppedFolder = (
	folder: FolderTexts,
	point: Point,
	statement: string
): { readonly folder: FolderTexts; readonly file: string } => {
	const file = folder.files[point.ordinal - 1]
	assert.ok(file !== undefined, `a file of ${folder.name} at ordinal ${point.ordinal}`)
	return {
		folder: {
			...folder,
			files: Arr.map(folder.files, (x) =>
				x.name === file.name ? { ...x, text: chunked(inject(joined(x.text), point, statement)) } : x
			)
		},
		file: file.name
	}
}

/**
 * Waits until `condition` holds, read on the harness's connection a millisecond apart, each read a transaction of its
 * own: one transaction's reads of pg_stat_activity answer its first snapshot of it throughout, and a snapshot held over
 * the wait would hold back a concurrent index build that waits for older snapshots.
 */
const until = (substrate: SubstrateShape, condition: string) =>
	Effect.gen(function* () {
		for (;;) {
			const answer = yield* substrate.admin.queryValues(
				`SELECT (${condition})::text FROM pg_catalog.pg_sleep(0.001)`,
				[]
			)
			if (answer[0]?.[0] === "true") {
				return
			}
		}
	})

/**
 * `target`, whose folder holds `waitingStatement` at a point, applied as `grizzle migrate` applies it, on a session of
 * its own as `credentials`, opened and closed with the apply, and, once the server reports it waiting on `holder`'s
 * lock, `waiting` run, then the apply interrupted: the apply ends as its interruption alone, nothing of it still waits once the interruption has ended,
 * every backend it opened ends, and the apply lock of the installation of key `installation` is free. `holder` holds the lock from before the apply
 * until every backend of it has ended.
 */
export const interruptedApply = <E, R>(
	holder: RawSession,
	credentials: Credentials,
	installation: InstallationKey,
	target: TextTarget,
	waiting: Effect.Effect<void, E, R>
) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		/** The case database's client backends before the apply: the lock holder's, any migration session's, the
		 * harness's. */
		const clients =
			"FROM pg_catalog.pg_stat_activity WHERE datname = pg_catalog.current_database() AND backend_type = 'client backend'"
		const pids = yield* substrate.admin.queryValues(`SELECT pid::text ${clients}`, [])
		const standing = Arr.map(pids, ([pid]) => String(pid))
		yield* holder.values(`SELECT pg_catalog.pg_advisory_lock(${waitKey})::text`, [])
		const applying = yield* Effect.forkChild(
			openMigrator(substrate, credentials).pipe(
				Effect.flatMap((m) => apply(m, target, noFurther)),
				Effect.scoped
			),
			{ startImmediately: true }
		)
		/** Whether a backend waits on the holder's lock. */
		const waitingOnHolder = `EXISTS (SELECT 1 FROM pg_catalog.pg_stat_activity WHERE ${String(holder.pid)} = ANY (pg_catalog.pg_blocking_pids(pid)))`
		/** The apply at the point: a backend waits on the holder's lock. */
		const atPoint = until(substrate, waitingOnHolder)
		yield* atPoint
		yield* waiting
		const exit = yield* applying.pipe(Fiber.interrupt, Effect.andThen(Fiber.await(applying)))
		assert.ok(
			Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause),
			"the apply ends as its interruption, nothing else"
		)
		const stillWaiting = yield* substrate.admin.queryValues(`SELECT (${waitingOnHolder})::text`, [])
		assert.deepEqual(
			stillWaiting,
			[["false"]],
			"the interruption ends once the server has stopped the waiting statement"
		)
		/** Every backend of the apply ended: none outlives its interruption. */
		const ended = until(
			substrate,
			`NOT EXISTS (SELECT 1 ${clients} AND pid <> ALL (ARRAY[${Arr.join(standing, ", ")}]::int4[]))`
		)
		yield* ended
		yield* holder.values(`SELECT pg_catalog.pg_advisory_unlock(${waitKey})::text`, [])
		const key = catalogExpr(applyLockKey(installation)).text
		const free = yield* holder.values(`SELECT pg_catalog.pg_try_advisory_lock(${key})::text`, [])
		assert.deepEqual(free, [["true"]], "the interrupted apply's lock is released")
		yield* holder.values(`SELECT pg_catalog.pg_advisory_unlock(${key})::text`, [])
	})
