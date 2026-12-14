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
import { compareText, contractId } from "@bjornpagen/grizzle-engine/protocol"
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
	OwnerBridges,
	cliError,
	DatabaseFault,
	Diverged,
	Leased
} from "#cli/errors.ts"
import { fileFault, type Installation, installationsOf, textOrder } from "#cli/installations.ts"
import type { Project } from "#cli/project.ts"

/** One file of a committed folder, with its receipt's digest. */
interface FolderFile {
	readonly file: string
	readonly text: string
	readonly digest: string
}

/** A committed folder: its name and its files in name order, none for a restamp. */
interface Folder {
	readonly stated: Stated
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
	installation: Installation
): Effect.Effect<ReadonlyArray<Folder>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const at = `migrations/${installation.root}`
		const dir = path.join(project.root, at)
		const folders: Array<Folder> = []
		if (Arr.isReadonlyArrayEmpty(installation.folders)) {
			return yield* cliError(new Diverged({ at, detail: "no committed migration to apply" }))
		}
		for (const committed of installation.folders) {
			const { folder } = committed
			const stated = yield* statedOf(committed, folders)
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
			folders.push({ folder, files, stated })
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
	/** A missing privileged extension is refused before any folder DDL. */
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
 * What the installation's committed snapshot (`migrations/<root>/<n>_<name>/snapshot.json`, the engine's format, version 4) says a
 * pending folder serves: its generation (the ordinal of the folder that wrote it and the contract it serves), every
 * contract it accepts, and the advice mode its plans were made under, as the installation table holds it (Off, On).
 */
interface Stated {
	readonly ordinal: bigint
	readonly contract: string
	readonly accepted: ReadonlyArray<Contract>
	readonly advice: "Off" | "On"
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
	if (!isHex32(id) || !Arr.isArray(members) || Arr.isReadonlyArrayEmpty(members)) {
		return undefined
	}
	const read: Array<Readonly<{ login: string; member: string }>> = []
	for (const m of members) {
		const login = memberAt(m, "login")
		const member = memberAt(m, "member")
		const last = Arr.last(read)
		if (
			typeof login !== "string" ||
			!isHex32(member) ||
			(last._tag === "Some" && compareText(last.value.login, login) !== -1)
		) {
			return undefined
		}
		read.push({ login, member })
	}
	const digest = contractId(
		Arr.map(read, (m) => ({ login: m.login, member: Uint8Array.fromHex(m.member) }))
	)
	return id === digest ? { id, members: read } : undefined
}

/** Each folder serves its own contract and may keep exactly its immediate predecessor's contract. */
const statedOf = (
	committed: Installation["folders"][number],
	earlier: ReadonlyArray<Folder>
): Effect.Effect<Stated, CliError> =>
	Effect.gen(function* () {
		const { snapshot: file, value: snapshot, ordinal } = committed
		const prior = Arr.last(earlier)
		const generation = memberAt(snapshot, "generation")
		const contract = memberAt(generation, "contract")
		const advice = memberAt(snapshot, "adviceMode")
		const listed = memberAt(snapshot, "accepted")
		const accepted = Arr.isArray(listed) ? Arr.map(listed, contractOf) : []
		const contracts = Arr.filter(accepted, Predicate.isNotUndefined)
		return isHex32(contract) &&
			(advice === "off" || advice === "on") &&
			Arr.isArray(listed) &&
			contracts.length === accepted.length &&
			Arr.every(contracts, (c, index) => {
				const previous = contracts[index - 1]
				return (
					(previous === undefined || previous.id < c.id) &&
					(c.id === contract || (prior._tag === "Some" && prior.value.stated.contract === c.id))
				)
			}) &&
			Arr.some(contracts, (c) => c.id === contract)
			? {
					ordinal,
					contract,
					accepted: contracts,
					advice: advice === "off" ? "Off" : "On"
				}
			: yield* cliError(
					new Diverged({
						at: file,
						detail:
							"expected the current contract and at most its predecessor, with ordered members matching each digest and a valid advice mode"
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
 * Under the history lock each accepted contract must hold exactly its snapshot's login-to-member map.
 * A contract may return after withdrawal. Its insert preserves existing rows, so the rows must agree
 * before committing as well as on a repeat. Withdrawn contracts otherwise remain history.
 */
const holdsMembers = (
	db: Connection,
	h: AdminHistory,
	at: string,
	stated: Stated
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const missing = new Map<string, Map<string, string>>()
		const differs = (id: string) =>
			cliError(
				new Diverged({ at, detail: `contract ${id}'s members differ from the committed snapshot` })
			)
		for (const c of stated.accepted) {
			const members = new Map(Arr.map(c.members, (m) => [m.login, m.member] as const))
			missing.set(c.id, members)
		}
		const held = yield* statement(db, `${at}: reading the contract members`, h.members.text, [])
		for (const [contract, login, member] of held.rows) {
			if (contract === undefined || login === undefined || member === undefined) {
				return yield* cliError(new Diverged({ at, detail: "incomplete contract member" }))
			}
			const id = hexOf(contract)
			const members = missing.get(id)
			if (members !== undefined) {
				if (members.get(login) !== hexOf(member)) {
					return yield* differs(id)
				}
				members.delete(login)
			}
		}
		for (const [id, members] of missing) {
			if (members.size !== 0) {
				return yield* differs(id)
			}
		}
	})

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
		yield* holdsMembers(db, h, at, stated)
	})

/**
 * The last folder applied to the database must still hold under this lock, including its contracts, members and
 * advice mode. Only a pending successor may resume from Migrating. The checked state selects its transition.
 */
const holdsStated = (
	db: Connection,
	root: string,
	h: AdminHistory,
	at: string,
	stated: Stated,
	generations: ReadonlyArray<ReadonlyArray<string>>,
	action: "repeat" | "advance"
): Effect.Effect<AdminHistory["serveFromReady"], CliError> =>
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
		const validState = state === "ready" || (action === "advance" && state === "migrating")
		const expected = action === "repeat" ? "ready" : "ready or migrating"
		const differs = [
			...(hexOf(contract) === stated.contract
				? []
				: [`its generation's contract is ${hexOf(contract)}, not ${stated.contract}`]),
			...(ids.length === wanted.length && Arr.every(Arr.zip(ids, wanted), ([x, y]) => x === y)
				? []
				: [`the accepted contracts are ${Arr.join(ids, ", ")}, not ${Arr.join(wanted, ", ")}`]),
			...(validState && mode === stated.advice
				? []
				: [`the installation is ${state} under ${mode}, not ${expected} under ${stated.advice}`])
		]
		if (Arr.isReadonlyArrayNonEmpty(differs)) {
			const status = action === "repeat" ? "applied" : "the previous folder is applied"
			return yield* cliError(
				new Diverged({
					at,
					detail: `${status}, but the database differs from the committed snapshot: ${Arr.join(differs, "; ")}`
				})
			)
		}
		yield* holdsMembers(db, h, at, stated)
		return state === "migrating" ? h.serveRetry : h.serveFromReady
	})

/**
 * Applies one folder in one transaction. On a database holding no installation yet (acquire's fresh), the first
 * folder, the one the snapshot names, installs it: the installer must be able to grant CONNECT (connectGrantable),
 * then writeFolder and install under the snapshot's advice mode. Otherwise, under the history lock, the recorded
 * generations decide: already applied (they begin with every earlier folder's and this one's, and for the `last`
 * folder are exactly those, so a generation of no committed folder is never passed over; this folder's receipts must
 * be its files', or it is Diverged: a no-op), or pending (they are every earlier folder's): the folder the snapshot
 * names, applies once every leased binding is one a contract it accepts admits (its login's member there,
 * as the fence admits a session; Leased otherwise: a deployment the new contracts would refuse drains first), by
 * writeFolder and a state move with the snapshot's advice mode; anything else is
 * Diverged. The transaction is rolled back on any refusal or error before COMMIT.
 */
const applyFolder = (
	db: Connection,
	root: string,
	h: AdminHistory,
	earlier: ReadonlyArray<Folder>,
	f: Folder,
	last: boolean,
	until: bigint
): Effect.Effect<Decision, CliError> =>
	Effect.gen(function* () {
		const { stated } = f
		const held = yield* acquire(db, root, h, until)
		const at = `migrations/${root}/${f.folder}`
		const fresh = Effect.gen(function* () {
			if (stated.ordinal !== 0n) {
				return yield* cliError(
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
			const names = Arr.map(earlier, (folder) => folder.folder)
			const through = [...names, f.folder]
			const same = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
				a.length === b.length && Arr.every(Arr.zip(a, b), ([x, y]) => x === y)
			if (last ? same(folders, through) : same(Arr.take(folders, through.length), through)) {
				const [contract = ""] = recorded.rows[earlier.length] ?? []
				if (hexOf(contract) !== stated.contract) {
					return yield* cliError(
						new Diverged({
							at,
							detail:
								"the recorded generation serves a different contract from its committed snapshot"
						})
					)
				}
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
					yield* holdsStated(db, root, h, at, stated, recorded.rows, "repeat")
				}
				return "applied" as const
			}
			if (!same(folders, names)) {
				return yield* cliError(
					new Diverged({
						at,
						detail: `the history holds ${folders.length} generations that are neither every earlier folder's nor those and this folder's`
					})
				)
			}
			const previous = Arr.last(earlier)
			if (Option.isNone(previous)) {
				return yield* cliError(
					new Diverged({ at, detail: "the installation exists without an applied generation" })
				)
			}
			const serve = yield* holdsStated(
				db,
				root,
				h,
				at,
				previous.value.stated,
				recorded.rows,
				"advance"
			)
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
			yield* writeFolder(
				db,
				root,
				h,
				f,
				stated,
				applied.rows.length,
				Effect.gen(function* () {
					yield* statement(db, `${root}: serving ${f.folder}`, serve.text, [])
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
				const folders = yield* foldersOf(project, i)
				const earlier: Array<Folder> = []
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
						until
					)
					yield* Console.log(
						`migrations/${i.root}/${f.folder} ${decision === "applied" ? "already applied" : "applied"}`
					)
					earlier.push(f)
				}
			}
		}).pipe(Effect.scoped)
	})
