/**
 * `grizzle migrate <config> --lock-wait <seconds>`: applies each installation's committed folders
 * (`migrations/<root>/<n>_<name>/`, by ordinal) to the database the process's PostgreSQL environment names (PGHOST,
 * PGDATABASE, ...), over one non-pipelined client, with the history statements of the installation's generated admin
 * module (`admin/<root>.ts`, packages/run's Admin). A folder is one transaction: the installation's history lock taken
 * NOWAIT and, while another session holds it (55P03), retried in a fresh transaction until the lock-wait budget, a
 * monotonic deadline, runs out (Busy); the recorded generations read and held against the folders (every earlier
 * folder's and none of this one's: pending; every earlier folder's and exactly this one's, its receipts its files':
 * already applied, a no-op; anything else: Diverged, refused). A pending folder, the one the committed snapshot names
 * (its `generation`, whose ordinal counts the folders before it), holds every contract the snapshot accepts and each
 * of its members, writes its generation (ordinal, folder, contract), runs every file in name order with one receipt
 * each (folder, file, the SHA-256 of its text), installs the installation under the snapshot's advice mode or moves
 * its state and sets that mode, withdraws the accepted contracts and accepts the snapshot's, then COMMITs. A folder of
 * no file, a restamp, writes its generation alike. Any error but the lock's is answered, never retried.
 */

import { registerHooks } from "node:module"
import { type Installer, readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import {
	type Admin,
	type AdminHistory,
	adminConnection,
	type Connection,
	type Failure,
	failureOf,
	SqlStateCode,
	sqlStateText
} from "@bjornpagen/grizzle-run"
import {
	Array as Arr,
	Clock,
	Console,
	Duration,
	Effect,
	FileSystem,
	Path,
	Option,
	Order,
	Predicate,
	Result,
	String as Str
} from "effect"
import type { LockWait } from "#cli/command.ts"
import {
	AdminUnloaded,
	Busy,
	type CliError,
	ConnectNotGrantable,
	ExtensionsAbsent,
	InstallerLacks,
	type InstallerShortfall,
	LargeObjectsStored,
	type StoredLargeObject,
	OwnerBridges,
	cliError,
	DatabaseFault,
	Diverged,
	Leased
} from "#cli/errors.ts"
import { fileFault, installationsOf, textOrder } from "#cli/installations.ts"
import { committedFolders } from "#cli/migrate.ts"
import type { Project } from "#cli/project.ts"

/** One file of a committed folder, with its receipt's digest. */
interface FolderFile {
	readonly file: string
	readonly text: string
	readonly digest: string
}

/** A committed folder: its name and its files in name order, none for a restamp. */
interface Folder {
	readonly folder: string
	readonly files: ReadonlyArray<FolderFile>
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

/** Each committed folder of `root`, by ordinal, each with its files in name order (none for a restamp). */
const foldersOf = (
	project: Project,
	root: string
): Effect.Effect<ReadonlyArray<Folder>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const at = `migrations/${root}`
		const dir = path.join(project.root, at)
		const folders: Array<Folder> = []
		for (const { folder } of yield* committedFolders(project, root)) {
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
			folders.push({ folder, files })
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
 * (a resolve hook registered for this import alone, as the configuration's): its export `admin`, an Admin of `root`.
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
		const value: unknown = loaded.admin
		if (!isAdmin(value) || value.root !== root) {
			return yield* cliError(
				new AdminUnloaded({
					at,
					detail: `its export admin is no grizzle.admin version 1 of ${root}; run grizzle generate`
				})
			)
		}
		return value
	})

/** A database failure, as the command line's fault: what was being done, and the server's SQLSTATE and message. */
const faultOf = (what: string, failure: Failure): CliError =>
	cliError(
		new DatabaseFault({
			detail: `${what}: ${failure.tag === "Lost" ? failure.message : `${sqlStateText(failure.code)} ${failure.message}`}`
		})
	)

const databaseFault =
	(what: string) =>
	(e: unknown): CliError =>
		faultOf(what, failureOf(e))

/** A statement of no parameters (a folder's file, a transaction's control, a history read), its rows' text cells. */
const utility = (db: Connection, what: string, text: string) =>
	Effect.tryPromise({ try: () => db.utility(text), catch: databaseFault(what) })

/** A statement with parameters, as the unnamed statement. */
const statement = (db: Connection, what: string, text: string, values: ReadonlyArray<string>) =>
	Effect.tryPromise({ try: () => db.statement("", text, values), catch: databaseFault(what) })

/**
 * What asking the history lock NOWAIT met: the lock; another session holding it (55P03), the one refusal the wait
 * retries; or no installation's internals yet, their schema or a table of it missing (3F000, 42P01): a fresh database.
 */
type Asked = "locked" | "held" | "fresh"

/** What the history lock's refusal means: held, fresh, or the database's fault. */
const lockRefusal =
	(root: string) =>
	(failure: Failure): Effect.Effect<Exclude<Asked, "locked">, CliError> => {
		if (failure.tag === "Server" && failure.code.tag === SqlStateCode.LockNotAvailable) {
			return Effect.succeed("held")
		}
		if (
			failure.tag === "Server" &&
			(failure.code.tag === SqlStateCode.InvalidSchemaName ||
				failure.code.tag === SqlStateCode.UndefinedTable)
		) {
			return Effect.succeed("fresh")
		}
		return Effect.fail(faultOf(`${root}: taking the history lock`, failure))
	}

/** What a transaction found of the installation: its history locked, or no internals yet, a fresh database. */
type Held = "locked" | "fresh"

/**
 * The history lock in a fresh transaction, taken NOWAIT: locked; or, where the database holds no installation's
 * internals yet, fresh, in a fresh transaction again, since the refused lock ended the first. While another session
 * holds the lock, the transaction is rolled back and the lock asked again until the monotonic deadline `until`
 * (Clock.monotonicTimeNanos) passes: then Busy, with the number of refusals met. Any other error ends the attempt.
 */
const acquire = (
	db: Connection,
	root: string,
	h: AdminHistory,
	until: bigint
): Effect.Effect<Held, CliError> => {
	const begin = utility(db, `${root}: beginning a transaction`, "BEGIN")
	// the owner fence, first in the transaction and before its lock: a role that owns anything outside the installation
	// would bridge two installations by ownership (GZ0924)
	const fenced = Effect.gen(function* () {
		const foreign = yield* statement(
			db,
			`${root}: reading what its role owns outside it`,
			h.ownerForeign.text,
			[]
		)
		const schemas = Arr.map(foreign.rows, (row) => row[0] ?? "")
		if (Arr.isReadonlyArrayNonEmpty(schemas)) {
			yield* Effect.ignore(utility(db, `${root}: rolling back`, "ROLLBACK"))
			return yield* cliError(new OwnerBridges({ at: root, foreign: schemas }))
		}
	})
	// the superuser-only extensions its types live in, read before BEGIN: only a superuser creates one, so a folder whose
	// own CREATE EXTENSION would fail mid-transaction is refused first, naming each (GZ0925)
	const extensions = Effect.gen(function* () {
		const absent = yield* statement(
			db,
			`${root}: reading which superuser-only extensions its database lacks`,
			h.extensionsAbsent.text,
			[]
		)
		const missing = Arr.map(absent.rows, (row) => ({
			extension: row[0] ?? "",
			schema: row[1] ?? ""
		}))
		if (Arr.isReadonlyArrayNonEmpty(missing)) {
			return yield* cliError(new ExtensionsAbsent({ at: root, missing }))
		}
	})
	const attempt = (refusals: number): Effect.Effect<Held, CliError> =>
		Effect.gen(function* () {
			yield* begin
			yield* fenced
			const asked = yield* Effect.tryPromise({
				try: () => db.utility(h.lock.utility),
				catch: failureOf
			}).pipe(
				Effect.as<Asked>("locked"),
				Effect.catch(lockRefusal(root)),
				Effect.tapError(() => Effect.ignore(utility(db, `${root}: rolling back`, "ROLLBACK")))
			)
			switch (asked) {
				case "locked":
					return asked
				case "fresh":
					yield* utility(db, `${root}: rolling back a lock of no internals`, "ROLLBACK").pipe(
						Effect.andThen(begin),
						Effect.tapError(() => Effect.ignore(utility(db, `${root}: rolling back`, "ROLLBACK")))
					)
					return asked
				case "held": {
					yield* utility(db, `${root}: rolling back a refused lock`, "ROLLBACK").pipe(
						Effect.tapError(() => Effect.ignore(utility(db, `${root}: rolling back`, "ROLLBACK")))
					)
					const now = yield* Clock.monotonicTimeNanos
					if (now >= until) {
						return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
					}
					yield* Effect.sleep(Duration.millis(1))
					return yield* attempt(refusals + 1)
				}
			}
		})
	return Effect.andThen(extensions, attempt(0))
}

/** One contract the committed snapshot accepts: its id and each login's member, every digest in lower-case hex. */
interface Contract {
	readonly id: string
	readonly members: ReadonlyArray<Readonly<{ login: string; member: string }>>
}

/**
 * What the installation's committed snapshot (`migrations/<root>/snapshot.json`, the engine's format, version 3) says a
 * pending folder serves: its generation (the ordinal of the folder that wrote it and the contract it serves), every
 * contract it accepts, and the advice mode its plans were made under, as the installation table holds it (Off, On).
 */
interface Stated {
	readonly ordinal: bigint
	readonly contract: string
	readonly accepted: ReadonlyArray<Contract>
	readonly advice: "Off" | "On"
	/** The roles the snapshot's objects create, by name: the installation's own. */
	readonly roles: ReadonlyArray<string>
}

const memberAt = (v: unknown, key: string): unknown =>
	Predicate.isObject(v) && Predicate.hasProperty(v, key) ? v[key] : undefined

/** The digits a digest's lower-case hex is written in. */
const HEX = "0123456789abcdef"

/** A SHA-256 digest's text: 64 lower-case hex digits. */
const isHex32 = (v: unknown): v is string =>
	typeof v === "string" &&
	v.length === 64 &&
	Arr.every(Str.split("")(v), (c) => Str.includes(c)(HEX))

const contractOf = (v: unknown): Contract | undefined => {
	const id = memberAt(v, "id")
	const members = memberAt(v, "members")
	if (!isHex32(id) || !Arr.isArray(members)) {
		return undefined
	}
	const read = Arr.map(members, (m) => ({
		login: memberAt(m, "login"),
		member: memberAt(m, "member")
	}))
	return Arr.every(read, (m) => typeof m.login === "string" && isHex32(m.member))
		? { id, members: Arr.map(read, (m) => ({ login: String(m.login), member: String(m.member) })) }
		: undefined
}

/** What the committed snapshot of `root` says its folder serves (Stated); a snapshot that says none is Diverged. */
const statedOf = (
	project: Project,
	root: string
): Effect.Effect<Stated, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const file = `migrations/${root}/snapshot.json`
		const text = yield* fs
			.readFileString(path.join(project.root, file))
			.pipe(Effect.mapError(fileFault(file)))
		const read = readCanonical(Str.trimEnd(text))
		const snapshot = read.kind === "read" ? read.value : undefined
		const generation = memberAt(snapshot, "generation")
		const ordinal = memberAt(generation, "ordinal")
		const contract = memberAt(generation, "contract")
		const advice = memberAt(snapshot, "adviceMode")
		const listed = memberAt(snapshot, "accepted")
		const accepted = Arr.isArray(listed) ? Arr.map(listed, contractOf) : []
		const contracts = Arr.filter(accepted, Predicate.isNotUndefined)
		const objects = memberAt(snapshot, "objects")
		const roles = Arr.filterMap(Arr.isArray(objects) ? objects : [], (o) => {
			const key = memberAt(o, "key")
			const parts = memberAt(key, "parts")
			const name = Arr.isArray(parts) ? parts[0] : undefined
			return memberAt(key, "class") === "role" && typeof name === "string"
				? Result.succeed(name)
				: Result.failVoid
		})
		return memberAt(snapshot, "version") === 3 &&
			typeof ordinal === "number" &&
			Number.isSafeInteger(ordinal) &&
			isHex32(contract) &&
			(advice === "off" || advice === "on") &&
			Arr.isArray(listed) &&
			contracts.length === accepted.length &&
			Arr.some(contracts, (c) => c.id === contract)
			? {
					ordinal: BigInt(ordinal),
					contract,
					accepted: contracts,
					advice: advice === "off" ? "Off" : "On",
					roles
				}
			: yield* cliError(
					new Diverged({
						at: file,
						detail:
							"the committed snapshot is no version 3 snapshot naming its generation, the contracts it accepts (its generation's among them) and its advice mode: write it with grizzle migrate new (a snapshot of another version is regenerated: uninstall the installation at its pin)"
					})
				)
	})

/** The decision a folder's recorded generations make under the lock. */
type Decision = "pending" | "applied"

/** A digest as a bytea parameter's text. */
const bytea = (hex: string): string => `\\x${hex}`

/** A bytea cell's text (`\x` and its hex) as the digest's lower-case hex. */
const hexOf = (cell: string): string => (Str.startsWith("\\x")(cell) ? Str.slice(2)(cell) : cell)

/**
 * What a pending folder writes, in its transaction, beside its files: every contract the snapshot accepts and each of
 * its members, the folder's generation, one receipt per file (its ordinal the history's next, `first` the first's),
 * the files themselves in name order, and, after `serve` (the installation's install or state move), the accepted
 * contracts withdrawn and the snapshot's accepted.
 */
const writeFolder = (
	db: Connection,
	root: string,
	h: AdminHistory,
	f: Folder,
	stated: Stated,
	first: number,
	serve: Effect.Effect<void, CliError>
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const at = `migrations/${root}/${f.folder}`
		for (const x of f.files) {
			yield* utility(db, `${at}/${x.file}`, x.text)
		}
		for (const c of stated.accepted) {
			yield* statement(db, `${root}: holding the contract ${c.id}`, h.contract.text, [bytea(c.id)])
			for (const m of c.members) {
				yield* statement(db, `${root}: holding ${m.login}'s member of ${c.id}`, h.member.text, [
					bytea(c.id),
					m.login,
					bytea(m.member)
				])
			}
		}
		yield* statement(db, `${root}: recording ${f.folder}'s generation`, h.generation.text, [
			String(stated.ordinal),
			f.folder,
			bytea(stated.contract)
		])
		for (const [n, r] of receiptsOf(f).entries()) {
			yield* statement(db, `${root}: recording ${r.file}`, h.receipt.text, [
				String(first + n),
				r.folder,
				r.file,
				bytea(r.digest)
			])
		}
		yield* serve
		yield* statement(db, `${root}: withdrawing the accepted contracts`, h.withdraw.text, [])
		for (const c of stated.accepted) {
			yield* statement(db, `${root}: accepting ${c.id}`, h.accept.text, [bytea(c.id)])
		}
	})

/**
 * The last folder, already applied, verified against what the committed snapshot states, under the lock: its
 * generation's contract the snapshot's, the accepted contracts exactly the snapshot's, the installation Ready under the
 * snapshot's advice mode; any other is Diverged, naming what differs, never passed as applied.
 */
const holdsStated = (
	db: Connection,
	root: string,
	h: AdminHistory,
	at: string,
	stated: Stated,
	generations: ReadonlyArray<ReadonlyArray<string>>
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const accepted = yield* statement(
			db,
			`${root}: reading the accepted contracts`,
			h.accepted.text,
			[]
		)
		const installation = yield* statement(
			db,
			`${root}: reading the installation`,
			h.installation.text,
			[]
		)
		const [contract = ""] = Arr.lastNonEmpty([[], ...generations])
		const ids = Arr.map(accepted.rows, ([id = ""]) => hexOf(id))
		const wanted = Arr.sort(
			Arr.map(stated.accepted, (c) => c.id),
			Order.String
		)
		const [state = "", mode = ""] = installation.rows[0] ?? []
		const differs = [
			...(hexOf(contract) === stated.contract
				? []
				: [`its generation's contract is ${hexOf(contract)}, not ${stated.contract}`]),
			...(ids.length === wanted.length && Arr.every(Arr.zip(ids, wanted), ([x, y]) => x === y)
				? []
				: [`the accepted contracts are ${Arr.join(ids, ", ")}, not ${Arr.join(wanted, ", ")}`]),
			...(state === "ready" && mode === stated.advice
				? []
				: [`the installation is ${state} under ${mode}, not ready under ${stated.advice}`])
		]
		if (Arr.isReadonlyArrayNonEmpty(differs)) {
			return yield* cliError(
				new Diverged({
					at,
					detail: `applied, but the database differs from the committed snapshot: ${Arr.join(differs, "; ")}`
				})
			)
		}
	})

/**
 * Applies one folder in one transaction. On a database holding no installation yet (acquire's fresh), the first
 * folder, the one the snapshot names, installs it: the installer must be able to grant CONNECT (connectGrantable),
 * then writeFolder and install under the snapshot's advice mode. Otherwise, under the history lock, the recorded
 * generations decide: already applied (they begin with every earlier folder's and this one's, and for the `last`
 * folder are exactly those, so a generation of no committed folder is never passed over; this folder's receipts must
 * be its files', or it is Diverged: a no-op), or pending (they are every earlier folder's): the folder the snapshot
 * names, the last, applies once every leased binding is one a contract it accepts admits (its login's member there,
 * as the fence admits a session; Leased otherwise: a deployment the new contracts would refuse drains first), by
 * writeFolder and a state move with the snapshot's advice mode; anything else is
 * Diverged. The transaction is rolled back on any refusal or error before COMMIT.
 */
const applyFolder = (
	db: Connection,
	root: string,
	h: AdminHistory,
	earlier: ReadonlyArray<string>,
	f: Folder,
	last: boolean,
	until: bigint,
	stated: Stated
): Effect.Effect<Decision, CliError> =>
	Effect.gen(function* () {
		const held = yield* acquire(db, root, h, until)
		const at = `migrations/${root}/${f.folder}`
		const unnamed = cliError(
			new Diverged({
				at,
				detail:
					"a folder the committed snapshot does not name (its generation) is pending: apply each folder as grizzle migrate new drafts it"
			})
		)
		const fresh = Effect.gen(function* () {
			if (!last || !Arr.isReadonlyArrayEmpty(earlier) || stated.ordinal !== 0n) {
				return yield* earlier.length === 0
					? unnamed
					: cliError(
							new Diverged({
								at,
								detail:
									"the database holds no installation, though the folders before this one are applied"
							})
						)
			}
			const grantable = yield* statement(
				db,
				`${root}: reading whether CONNECT is grantable`,
				h.connectGrantable.text,
				[]
			)
			if (grantable.rows[0]?.[0] !== "t") {
				return yield* cliError(new ConnectNotGrantable({ at }))
			}
			yield* writeFolder(
				db,
				root,
				h,
				f,
				stated,
				0,
				Effect.asVoid(statement(db, `${root}: installing`, h.install.text, [stated.advice]))
			)
			return "pending" as const
		})
		const locked = Effect.gen(function* () {
			const recorded = yield* statement(
				db,
				`${root}: reading the generations`,
				h.generations.text,
				[]
			)
			const folders = Arr.map(recorded.rows, ([, folder = ""]) => folder)
			const gap = Arr.findFirstIndex(
				recorded.rows,
				([, , ordinal = ""], n) => ordinal !== String(n)
			)
			if (Option.isSome(gap)) {
				return yield* cliError(
					new Diverged({
						at,
						detail: `the history's generations are not numbered 0 to ${recorded.rows.length - 1} in order: the one in position ${gap.value} is numbered ${recorded.rows[gap.value]?.[2] ?? ""}`
					})
				)
			}
			const applied = yield* statement(
				db,
				`${root}: reading the applied receipts`,
				h.applied.text,
				[]
			)
			const through = [...earlier, f.folder]
			const same = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
				a.length === b.length && Arr.every(Arr.zip(a, b), ([x, y]) => x === y)
			if (last ? same(folders, through) : same(Arr.take(folders, through.length), through)) {
				const mine = Arr.filter(
					Arr.map(applied.rows, ([folder = "", file = "", digest = ""]) => ({
						folder,
						file,
						digest: hexOf(digest)
					})),
					(r) => r.folder === f.folder
				)
				if (!sameReceipts(mine, receiptsOf(f))) {
					return yield* cliError(
						new Diverged({
							at,
							detail: `applied with other files than it holds now: its ${mine.length} receipts are not its ${f.files.length} files'`
						})
					)
				}
				if (last) {
					yield* holdsStated(db, root, h, at, stated, recorded.rows)
				}
				return "applied" as const
			}
			if (!same(folders, earlier)) {
				return yield* cliError(
					new Diverged({
						at,
						detail: `the history holds ${folders.length} generations that are neither every earlier folder's nor those and this folder's`
					})
				)
			}
			if (!last || BigInt(earlier.length) !== stated.ordinal) {
				return yield* unnamed
			}
			const live = yield* statement(db, `${root}: reading the leases`, h.live.text, [])
			const admitted = (login: string, member: string) =>
				Arr.some(stated.accepted, (c) =>
					Arr.some(c.members, (m) => m.login === login && m.member === member)
				)
			const deployments = Arr.dedupe(
				Arr.filterMap(live.rows, ([deployment = "", login = "", member = ""]) =>
					admitted(login, hexOf(member)) ? Result.failVoid : Result.succeed(deployment)
				)
			)
			if (Arr.isReadonlyArrayNonEmpty(deployments)) {
				return yield* cliError(new Leased({ at, deployments }))
			}
			const installation = yield* statement(
				db,
				`${root}: reading the installation`,
				h.installation.text,
				[]
			)
			const state = installation.rows[0]?.[0]
			yield* writeFolder(
				db,
				root,
				h,
				f,
				stated,
				applied.rows.length,
				Effect.gen(function* () {
					yield* statement(
						db,
						`${root}: serving ${f.folder}`,
						state === "migrating" ? h.serveRetry.text : h.serveFromReady.text,
						[]
					)
					yield* statement(db, `${root}: setting the advice mode`, h.adviceMode.text, [
						stated.advice
					])
				})
			)
			return "pending" as const
		})
		const decision = yield* (held === "fresh" ? fresh : locked).pipe(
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

/**
 * The installer the configuration states, held against the role running the migration before any folder: the bootstrap
 * superuser must be a superuser (its large-object revoke takes effect only then); a managed administrator must create
 * roles, create in the database, and hold ADMIN OPTION on every standing role of the installation, which it acts for
 * (each definer function is created, replaced and dropped acting for its owner). Every lack is named (GZ0927).
 */
const installerHolds = (
	db: Connection,
	root: string,
	h: AdminHistory,
	installer: Installer,
	roles: ReadonlyArray<string>
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const read = yield* statement(
			db,
			`${root}: reading the installer's standing`,
			h.installer.text,
			[]
		)
		const [superuser, createRole, createOnDatabase] = read.rows[0] ?? []
		const unadministered =
			installer === "managedAdministrator"
				? yield* Effect.forEach(roles, (role) =>
						Effect.map(
							statement(
								db,
								`${root}: reading whether the installer administers ${role}`,
								h.unadministered.text,
								[role]
							),
							(r): ReadonlyArray<InstallerShortfall> =>
								Arr.map(r.rows, (row) => ({ tag: "NoAdminOption", role: row[0] ?? role }))
						)
					)
				: []
		const lacks: ReadonlyArray<InstallerShortfall> =
			installer === "bootstrapSuperuser"
				? superuser === "t"
					? []
					: [{ tag: "NotSuperuser" }]
				: [
						...(createRole === "t" ? [] : [{ tag: "NoCreateRole" } as const]),
						...(createOnDatabase === "t" ? [] : [{ tag: "NoCreateOnDatabase" } as const]),
						...Arr.flatten(unadministered)
					]
		if (Arr.isReadonlyArrayNonEmpty(lacks)) {
			return yield* cliError(new InstallerLacks({ at: root, installer, lacks }))
		}
	})

/**
 * Every stored large object, removed where the installer can act for its owner and refused either way, naming each
 * (GZ0928): grizzle writes none, so one is a breach of the read-only surface or of "only grizzle writes", and a person
 * sees who wrote it. The removal is its own statement, committed before the refusal.
 */
const largeObjectsRemoved = (
	db: Connection,
	root: string,
	h: AdminHistory
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const objectsOf = (
			rows: ReadonlyArray<ReadonlyArray<string>>
		): ReadonlyArray<StoredLargeObject> => Arr.map(rows, ([id = "", owner = ""]) => ({ id, owner }))
		const before = yield* statement(
			db,
			`${root}: reading the stored large objects`,
			h.largeObjects.text,
			[]
		)
		if (Arr.isReadonlyArrayEmpty(before.rows)) {
			return
		}
		yield* utility(db, `${root}: removing the stored large objects`, h.unlinkLargeObjects.utility)
		const after = yield* statement(
			db,
			`${root}: reading the large objects left`,
			h.largeObjects.text,
			[]
		)
		const kept = objectsOf(after.rows)
		const removed = Arr.filter(objectsOf(before.rows), (o) => !Arr.some(kept, (k) => k.id === o.id))
		return yield* cliError(new LargeObjectsStored({ at: root, removed, kept }))
	})

/** `grizzle migrate`: every installation's committed folders applied, in order of root, each folder in its order. */
export const migrate = (
	project: Project,
	lockWait: LockWait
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
				const stated = yield* statedOf(project, i.root)
				yield* installerHolds(db, i.root, admin.history, project.installer, stated.roles)
				yield* largeObjectsRemoved(db, i.root, admin.history)
				if (BigInt(folders.length) !== stated.ordinal + 1n) {
					return yield* cliError(
						new Diverged({
							at: `migrations/${i.root}`,
							detail: `the committed snapshot names generation ${stated.ordinal}, the folder after ${stated.ordinal} others, but ${folders.length} folders are committed: a folder is missing (git keeps no empty folder) or one no migrate new drafted stands beside them`
						})
					)
				}
				const earlier: Array<string> = []
				for (const [n, f] of folders.entries()) {
					const now = yield* Clock.monotonicTimeNanos
					const until = now + lockWait.nanos
					const decision = yield* applyFolder(
						db,
						i.root,
						admin.history,
						earlier,
						f,
						n === folders.length - 1,
						until,
						stated
					)
					yield* Console.log(
						`migrations/${i.root}/${f.folder} ${decision === "applied" ? "already applied" : "applied"}`
					)
					earlier.push(f.folder)
				}
			}
		}).pipe(Effect.scoped)
	})
