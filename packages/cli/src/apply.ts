/**
 * `grizzle migrate <config> --lock-wait <seconds>`: applies each installation's committed folders
 * (`migrations/<root>/<n>_<name>/`, by ordinal) to the database the process's PostgreSQL environment names (PGHOST,
 * PGDATABASE, ...), over one non-pipelined client, with the statements of the installation's generated admin module
 * (`admin/<root>.ts`, packages/run's Admin). A folder is one transaction: the installation's history lock taken NOWAIT
 * and, while another session holds it (55P03), retried in a fresh transaction until the lock-wait budget, a monotonic
 * deadline, runs out (Busy); the applied receipts read and held against the folders (every earlier folder's receipts
 * and none of this one's: pending; every earlier folder's and exactly this one's: already applied, a no-op; anything
 * else: Diverged, refused); every file in name order; one receipt per file (folder, file, the SHA-256 of its text);
 * then COMMIT. Any error but the lock's is answered, never retried.
 */

import { registerHooks } from "node:module"
import {
	type Admin,
	type AdminHistory,
	adminConnection,
	type Connection,
	failureOf
} from "@bjornpagen/grizzle-run"
import {
	Array as Arr,
	Clock,
	Console,
	Data,
	Duration,
	Effect,
	FileSystem,
	Path,
	Predicate,
	String as Str
} from "effect"
import {
	AdminUnloaded,
	Busy,
	type CliError,
	cliError,
	DatabaseFault,
	Diverged
} from "#cli/errors.ts"
import { fileFault, installationsOf, textOrder } from "#cli/installations.ts"
import { folderOrdinal } from "#cli/migrate.ts"
import type { Project } from "#cli/project.ts"

/** One file of a committed folder, with its receipt's digest. */
interface FolderFile {
	readonly file: string
	readonly text: string
	readonly digest: string
}

/** A committed folder: its name and its files in name order. */
interface Folder {
	readonly folder: string
	readonly files: Arr.NonEmptyReadonlyArray<FolderFile>
}

/** A receipt as the history holds it and as a folder's file states it. */
interface Receipt {
	readonly folder: string
	readonly file: string
	readonly digest: string
}

const receiptsOf = (f: Folder): ReadonlyArray<Receipt> =>
	Arr.map(f.files, (x) => ({ folder: f.folder, file: x.file, digest: x.digest }))

const sameReceipts = (a: ReadonlyArray<Receipt>, b: ReadonlyArray<Receipt>): boolean =>
	a.length === b.length &&
	Arr.every(
		Arr.zip(a, b),
		([x, y]) => x.folder === y.folder && x.file === y.file && x.digest === y.digest
	)

/** The SHA-256 of a text's UTF-8 bytes, in lower-case hex: a receipt's digest. */
const sha256Hex = (text: string): Effect.Effect<string> =>
	Effect.map(
		Effect.promise(() => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))),
		(d) =>
			Arr.join(
				Arr.map(Arr.fromIterable(new Uint8Array(d)), (b) => Str.padStart(2, "0")(b.toString(16))),
				""
			)
	)

/** Each committed folder of `root`, by ordinal, each with its files in name order; a folder holding no file is refused. */
const foldersOf = (
	project: Project,
	root: string
): Effect.Effect<ReadonlyArray<Folder>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const at = `migrations/${root}`
		const dir = path.join(project.root, at)
		const present = yield* fs.exists(dir).pipe(Effect.mapError(fileFault(at)))
		const entries = present ? yield* fs.readDirectory(dir).pipe(Effect.mapError(fileFault(at))) : []
		const ordered: Array<{ readonly ordinal: bigint; readonly folder: string }> = []
		for (const e of entries) {
			const ordinal = folderOrdinal(e)
			const info = yield* fs.stat(path.join(dir, e)).pipe(Effect.mapError(fileFault(`${at}/${e}`)))
			if (ordinal !== undefined && info.type === "Directory") {
				ordered.push({ ordinal, folder: e })
			}
		}
		ordered.sort((a, b) => (a.ordinal < b.ordinal ? -1 : a.ordinal > b.ordinal ? 1 : 0))
		const folders: Array<Folder> = []
		for (const { folder } of ordered) {
			const listed = yield* fs
				.readDirectory(path.join(dir, folder))
				.pipe(Effect.mapError(fileFault(`${at}/${folder}`)))
			const names = Arr.sort(listed, textOrder)
			const files: Array<FolderFile> = []
			for (const file of Arr.filter(names, Str.endsWith(".sql"))) {
				const text = yield* fs
					.readFileString(path.join(dir, folder, file))
					.pipe(Effect.mapError(fileFault(`${at}/${folder}/${file}`)))
				const digest = yield* sha256Hex(text)
				files.push({ file, text, digest })
			}
			const [first, ...rest] = files
			if (first === undefined) {
				return yield* cliError(
					new Diverged({ at: `${at}/${folder}`, detail: "the folder holds no SQL file" })
				)
			}
			folders.push({ folder, files: [first, ...rest] })
		}
		return folders
	})

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

/** A thrown value's message, read without trusting its realm. */
const messageOf = (e: unknown): string =>
	isRecord(e) && typeof e["message"] === "string" ? e["message"] : String(e)

const isAdmin = (v: unknown): v is Admin =>
	isRecord(v) &&
	v["format"] === "grizzle.admin" &&
	v["version"] === 1 &&
	typeof v["root"] === "string" &&
	isRecord(v["history"])

/**
 * The installation's generated admin module, `admin/<root>.ts`, imported by the one fixed specifier `grizzle:admin`
 * (a resolve hook registered for this import alone, as the configuration's): its default export, an Admin of `root`.
 */
const adminOf = (project: Project, root: string): Effect.Effect<Admin, CliError, Path.Path> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const at = `admin/${root}.ts`
		const url = new URL(`file://${path.join(project.root, at)}`).href
		const loaded = yield* Effect.tryPromise({
			try: () => {
				const hook = registerHooks({
					resolve: (specifier, context, nextResolve) =>
						specifier === "grizzle:admin" && context.parentURL === import.meta.url
							? nextResolve(url, context)
							: nextResolve(specifier, context)
				})
				return import("grizzle:admin").finally(() => hook.deregister())
			},
			catch: (e) =>
				cliError(
					new AdminUnloaded({
						at,
						detail: `does not load: ${messageOf(e)}; run grizzle generate`
					})
				)
		})
		const value: unknown = loaded.default
		if (!isAdmin(value) || value.root !== root) {
			return yield* cliError(
				new AdminUnloaded({
					at,
					detail: `its default export is no grizzle.admin version 1 of ${root}; run grizzle generate`
				})
			)
		}
		return value
	})

const databaseFault =
	(what: string) =>
	(e: unknown): CliError => {
		const failure = failureOf(e)
		return cliError(
			new DatabaseFault({
				detail: `${what}: ${failure.tag === "Server" ? `${failure.code} ${failure.message}` : failure.message}`
			})
		)
	}

/** A statement of no parameters (a folder's file, a transaction's control, a history read), its rows' text cells. */
const utility = (db: Connection, what: string, text: string) =>
	Effect.tryPromise({ try: () => db.utility(text), catch: databaseFault(what) })

/** A statement with parameters, as the unnamed statement. */
const statement = (db: Connection, what: string, text: string, values: ReadonlyArray<string>) =>
	Effect.tryPromise({ try: () => db.statement("", text, values), catch: databaseFault(what) })

/** The history lock is held by another session (55P03), the one refusal the lock's wait retries. */
class LockHeld extends Data.TaggedError("LockHeld")<{ readonly sqlstate: "55P03" }> {}

const isLockHeld = (e: unknown): boolean => {
	const failure = failureOf(e)
	return failure.tag === "Server" && failure.code === "55P03"
}

/**
 * The history lock in a fresh transaction, taken NOWAIT; while another session holds it (55P03), the transaction is
 * rolled back and the lock asked again until the monotonic deadline `until` (Clock.monotonicTimeNanos) passes: then
 * Busy, with the number of refusals met. Any other error ends the attempt.
 */
const acquire = (
	db: Connection,
	root: string,
	h: AdminHistory,
	until: bigint
): Effect.Effect<void, CliError> => {
	const attempt = (refusals: number): Effect.Effect<void, CliError> =>
		Effect.gen(function* () {
			yield* utility(db, `${root}: beginning a transaction`, "BEGIN ISOLATION LEVEL READ COMMITTED")
			const taken = yield* Effect.tryPromise({
				try: () => db.utility(h.lock.text),
				catch: (e) =>
					isLockHeld(e)
						? new LockHeld({ sqlstate: "55P03" })
						: databaseFault(`${root}: taking the history lock`)(e)
			}).pipe(
				Effect.as(true),
				Effect.catchTag("LockHeld", () =>
					Effect.as(utility(db, `${root}: rolling back a refused lock`, "ROLLBACK"), false)
				),
				Effect.tapError(() => Effect.ignore(utility(db, `${root}: rolling back`, "ROLLBACK")))
			)
			if (taken) {
				return
			}
			const now = yield* Clock.monotonicTimeNanos
			if (now >= until) {
				return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
			}
			yield* Effect.sleep(Duration.millis(1))
			return yield* attempt(refusals + 1)
		})
	return attempt(0)
}

/** The decision a folder's receipts make under the lock. */
type Decision = "pending" | "applied"

/**
 * Applies one folder in one transaction under the history lock: already applied (the history begins with every
 * folder's receipts through this one, and for the `last` folder is exactly those, so a receipt of no committed folder
 * is never passed over: a no-op), or pending (its files run
 * in name order, one receipt each, then COMMIT); anything else is Diverged. The transaction is rolled back on any
 * refusal or error before COMMIT.
 */
const applyFolder = (
	db: Connection,
	root: string,
	h: AdminHistory,
	earlier: ReadonlyArray<Receipt>,
	f: Folder,
	last: boolean,
	until: bigint
): Effect.Effect<Decision, CliError> =>
	Effect.gen(function* () {
		yield* acquire(db, root, h, until)
		const body = Effect.gen(function* () {
			const stored = yield* utility(db, `${root}: reading the applied receipts`, h.applied.text)
			const rows: ReadonlyArray<Receipt> = Arr.map(
				stored.rows,
				([folder = "", file = "", digest = ""]) => ({
					folder,
					file,
					digest
				})
			)
			const mine = receiptsOf(f)
			const through = [...earlier, ...mine]
			if (
				last ? sameReceipts(rows, through) : sameReceipts(Arr.take(rows, through.length), through)
			) {
				return "applied" as const
			}
			if (!sameReceipts(rows, earlier)) {
				return yield* cliError(
					new Diverged({
						at: `migrations/${root}/${f.folder}`,
						detail: `the history holds ${rows.length} receipts that are neither every earlier folder's nor those and this folder's`
					})
				)
			}
			for (const x of f.files) {
				yield* utility(db, `migrations/${root}/${f.folder}/${x.file}`, x.text)
			}
			for (const r of mine) {
				yield* statement(db, `${root}: recording ${r.file}`, h.record.text, [
					r.folder,
					r.file,
					r.digest
				])
			}
			return "pending" as const
		})
		const decision = yield* body.pipe(
			Effect.tapError(() =>
				Effect.ignore(utility(db, `${root}: rolling back ${f.folder}`, "ROLLBACK"))
			)
		)
		if (decision === "applied") {
			yield* utility(db, `${root}: ending a no-op`, "ROLLBACK")
			return decision
		}
		yield* utility(db, `${root}: committing ${f.folder}`, "COMMIT")
		return decision
	})

/** `grizzle migrate`: every installation's committed folders applied, in order of root, each folder in its order. */
export const migrate = (
	project: Project,
	lockWaitSeconds: number
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const installations = yield* installationsOf(project)
		yield* Effect.gen(function* () {
			const db = yield* Effect.mapError(adminConnection, (u) =>
				cliError(new DatabaseFault({ detail: `connecting: ${u.detail}` }))
			)
			for (const i of installations) {
				const admin = yield* adminOf(project, i.root)
				const folders = yield* foldersOf(project, i.root)
				const earlier: Array<Receipt> = []
				for (const [n, f] of folders.entries()) {
					const now = yield* Clock.monotonicTimeNanos
					const until = now + BigInt(lockWaitSeconds) * 1_000_000_000n
					const decision = yield* applyFolder(
						db,
						i.root,
						admin.history,
						earlier,
						f,
						n === folders.length - 1,
						until
					)
					yield* Console.log(
						`migrations/${i.root}/${f.folder} ${decision === "applied" ? "already applied" : "applied"}`
					)
					for (const r of receiptsOf(f)) {
						earlier.push(r)
					}
				}
			}
		}).pipe(Effect.scoped)
	})
