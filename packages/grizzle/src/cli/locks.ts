import { Effect, type FileSystem, type Path } from "effect"
import { readText } from "#adapter/boundary/files.ts"
import { toResult } from "#adapter/engine.ts"
import { committedInstallations } from "#cli/committed.ts"
import { type CliError, cliError, fileFailure, TreeRefused, TreeUnread } from "#cli/errors.ts"
import type { CompileError } from "#compiler/plan/common.ts"
import { replayLocks, servedReserve } from "#compiler/plan/migrate.ts"

/**
 * The most locks one transaction of `grizzle migrate` holds applying every migration the migrations directory
 * `directory` holds (a configuration's `migrations`): the largest any drafted file's meta.json states
 * (deploy/locks/demand.ts fileLockSets), or the drift check's replay of every object of an installation's snapshot, as a
 * first install's check replays them, with one apply lock for each installation, which the session holds through every
 * transaction (adapter/migrate/apply.ts lockTableHolds). The directory is read as the commands over the committed files
 * read it, by the one reading of it (committed.ts committedInstallations), so an entry those commands take for no
 * installation, a hidden one or an empty directory, adds no lock, and a directory they refuse is refused here alike;
 * a folder's meta.json that does not read as `grizzle migrate` reads it is refused.
 */
export const migrationLocks = Effect.fn("migrationLocks")(function* (
	directory: string
): Effect.fn.Return<number, CliError | CompileError, FileSystem.FileSystem | Path.Path> {
	const installations = yield* committedInstallations(directory)
	let most = 0
	for (const { committed, tree } of installations) {
		most = Math.max(
			most,
			replayLocks(committed.snapshot, () => true)
		)
		for (const folder of tree.folders) {
			const meta = yield* Effect.fromResult(folder.meta)
			if (meta.kind === "drafted") {
				for (const file of meta.record.files) {
					most = Math.max(most, file.locks)
				}
			}
		}
	}
	return most + installations.length
})

/**
 * The most entries of the server's lock table one served call's transaction holds beside its borrows, over every
 * installation the migrations directory `directory` holds: the largest reserve any change member's variant of any
 * committed served file states (engine served/reserve.ts servedReserve), the relations a session's first call locks
 * with their indexes and the TOAST relations it writes, as lockedRelationsOf counts them, plus the server's own locks
 * of a transaction. A server serves every call only where its max_locks_per_transaction holds this and the call's
 * keys beside it: a "keyed" unit's keys one entry each, a "bulk" unit's at most its own lock past the call's budget
 * (bulkKeys). The directory is read as migrationLocks reads it (committed.ts committedInstallations), each login's
 * committed served file as a layer reads it, so a file no `grizzle generate` of this grizzle wrote is refused.
 */
export const servedLocks = Effect.fn("servedLocks")(function* (
	directory: string
): Effect.fn.Return<number, CliError | CompileError, FileSystem.FileSystem | Path.Path> {
	let most = 0
	for (const { installation, tree } of yield* committedInstallations(directory)) {
		for (const path of tree.logins.served.values()) {
			const text = yield* readText(path).pipe(
				Effect.catchTags({
					PlatformError: (cause) =>
						new TreeUnread({
							declared: installation.declared,
							directory: path,
							failure: fileFailure(cause, path)
						}).pipe(cliError, Effect.fail),
					NotUtf8: (cause) =>
						new TreeRefused({
							declared: installation.declared,
							fault: { kind: "notUtf8", file: cause.path }
						}).pipe(cliError, Effect.fail)
				})
			)
			const reserve = yield* Effect.fromResult(toResult(servedReserve(text)))
			most = Math.max(most, reserve)
		}
	}
	return most
})
