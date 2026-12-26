/**
 * `grizzle migrate <config> --lock-wait <seconds>`: applies every installation's committed folders
 * (`migrations/<root>/<n>_<name>/`, by ordinal) to the database the process's PostgreSQL environment names (PGHOST,
 * PGDATABASE, ...), over one non-pipelined client, with the history statements of each installation's generated admin
 * module (`admin/<root>.ts`, packages/run's Admin), in ONE transaction, publishers before their readers (`migrate`).
 * Each installation's history lock is taken NOWAIT in it, every transaction attempt bounds PostgreSQL lock waits with
 * `SET LOCAL lock_timeout` (capped per attempt so a pending `ACCESS EXCLUSIVE` DDL request never wedges PostgreSQL's
 * FIFO lock queue behind a slow reader), and any `55P03` lock refusal (history lock, retirement barrier, or DDL file
 * lock timeout) rolls back and retries until the lock-wait budget, a monotonic deadline, runs out (`Busy` or
 * `RetirementBusy`); each installation's recorded
 * generations are read and held against its folders (every earlier folder's and none of this one's: pending; every
 * earlier folder's and exactly this one's, its receipts its files': already applied; anything else: Diverged,
 * refused). A pending folder holds every contract its snapshot accepts and each of its members, writes its generation
 * (ordinal, folder, contract), runs every file in name order with one receipt each (folder, file, the SHA-256 of its
 * text), installs the installation under the snapshot's advice mode or moves its state and sets that mode, withdraws
 * the accepted contracts and accepts the snapshot's. A folder of no file, a restamp, writes its generation alike. The
 * transaction COMMITs when any folder was pending; when none was, it is a no-op. Any error but the lock's is
 * answered, never retried.
 */

import { registerHooks } from "node:module"
import {
	type Admin,
	type AdminHistory,
	adminConnection,
	type Answer,
	type Connection,
	type Failure,
	SqlStateCode,
	sqlStateText,
	type StatementOutcome
} from "@bjornpagen/grizzle-run"
import { compareText, contractId, type Installer } from "@bjornpagen/grizzle-text/protocol"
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
	type Scope,
	String as Str
} from "effect"
import type { LockWait } from "#cli/command.ts"
import {
	AdminUnloaded,
	Busy,
	type CliError,
	ConnectNotGrantable,
	ExtensionsAbsent,
	AdvicePreloadMissing,
	InstallerLacks,
	type InstallerShortfall,
	LargeObjectsStored,
	LockTableShort,
	type StoredLargeObject,
	OwnerBridges,
	type HeldRole,
	type RoleHold,
	RolesHeld,
	OnlineFolderUnresumable,
	cliError,
	DatabaseFault,
	Diverged,
	DrainBusy,
	Leased,
	NotLeased,
	RetirementBusy
} from "#cli/errors.ts"
import { fileFault, type Installation, installationsOf, textOrder } from "#cli/installations.ts"
import {
	applyParallelCrossing,
	type CrossingExecutionConfig,
	defaultCrossingExecutionConfig,
	isParallelCrossing
} from "#cli/parallel-cross.ts"
import type { Project } from "#cli/project.ts"
import { sha256 } from "#cli/sha256.ts"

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
const sha256Hex = (text: string): string => sha256(new TextEncoder().encode(text)).toHex()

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
				const digest = sha256Hex(text)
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

const isStatementRecord = (v: unknown): boolean =>
	isRecord(v) && typeof v["name"] === "string" && typeof v["text"] === "string"

const isUtilityRecord = (v: unknown): boolean => isRecord(v) && typeof v["utility"] === "string"

const historyStatementKeys = [
	"lockCapacity",
	"extensionsAbsent",
	"installer",
	"unadministered",
	"largeObjects",
	"ownerForeign",
	"applied",
	"receipt",
	"install",
	"fence",
	"rollback",
	"serveFromReady",
	"serveRetry",
	"adviceMode",
	"withdraw",
	"accept",
	"contract",
	"member",
	"generation",
	"live",
	"drain",
	"connectGrantable",
	"installation",
	"accepted",
	"generations",
	"members"
] as const

const isAdminHistory = (v: unknown): boolean => {
	if (!isRecord(v)) {
		return false
	}
	const retirement = v["retirement"]
	return (
		typeof v["migrationLocks"] === "number" &&
		Number.isSafeInteger(v["migrationLocks"]) &&
		v["migrationLocks"] >= 0 &&
		isUtilityRecord(v["lock"]) &&
		isRecord(retirement) &&
		isUtilityRecord(retirement["lock"]) &&
		Arr.every(historyStatementKeys, (k) => isStatementRecord(v[k]))
	)
}

/** Validates that a loaded `admin/<root>.ts` export holds a complete `grizzle.admin` v3 record and all history statements. */
export const isAdmin = (v: unknown): v is Admin =>
	isRecord(v) &&
	v["format"] === "grizzle.admin" &&
	v["version"] === 3 &&
	typeof v["root"] === "string" &&
	typeof v["internals"] === "string" &&
	typeof v["position"] === "number" &&
	Number.isSafeInteger(v["position"]) &&
	isAdminHistory(v["history"])

/**
 * The installation's generated admin module, `admin/<root>.ts`, imported by the one fixed specifier `grizzle:admin`
 * (a resolve hook registered for this import alone, as the configuration's): its export `admin`, an Admin of `root`.
 */
export const adminOf = (
	project: Project,
	root: string
): Effect.Effect<Admin, CliError, Path.Path> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const at = `admin/${root}.ts`
		const url = (yield* path.toFileUrl(path.join(project.root, at)).pipe(
			Effect.mapError((e) =>
				cliError(
					new AdminUnloaded({
						at,
						detail: `does not load: ${e.message}; run grizzle generate`
					})
				)
			)
		)).href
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
					detail: `its export admin is no grizzle.admin version 3 of ${root}; run grizzle generate`
				})
			)
		}
		return value
	})

/** A database failure, as the command line's fault: what was being done, and the server's SQLSTATE and message. */
export const faultOf = (what: string, failure: Failure): CliError =>
	cliError(
		new DatabaseFault({
			detail: `${what}: ${failure.tag === "Lost" ? failure.message : `${sqlStateText(failure.code)} ${failure.message}`}`
		})
	)

export const settled = (run: () => Promise<StatementOutcome>): Effect.Effect<Answer, Failure> =>
	Effect.flatMap(Effect.promise(run), (outcome) =>
		outcome.tag === "Answered" ? Effect.succeed(outcome.answer) : Effect.fail(outcome.failure)
	)

/** A statement of no parameters (a folder's file, a transaction's control, a history read), its rows' text cells. */
export const utility = (db: Connection, what: string, text: string) =>
	settled(() => db.utility(text)).pipe(Effect.mapError((failure) => faultOf(what, failure)))

/** A statement with parameters, as the unnamed statement. */
export const statement = (
	db: Connection,
	what: string,
	text: string,
	values: ReadonlyArray<string>
) =>
	settled(() => db.statement("", text, values)).pipe(
		Effect.mapError((failure) => faultOf(what, failure))
	)

/**
 * What asking one installation's history lock NOWAIT met, inside the migration's one transaction: the lock; another
 * session holding it (55P03), the one refusal the wait retries; or no installation's internals yet, their schema or a
 * table of it missing (3F000, 42P01): a fresh installation.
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

/**
 * The history lock of one installation, taken NOWAIT under a savepoint of the migration's one transaction, so a refusal
 * ends only the savepoint: locked; held by another session; or fresh, the installation's internals not there yet.
 */
const lockOf = (db: Connection, root: string, h: AdminHistory): Effect.Effect<Asked, CliError> =>
	Effect.gen(function* () {
		yield* utility(db, `${root}: marking the lock's savepoint`, "SAVEPOINT grizzle__lock")
		const asked = yield* settled(() => db.utility(h.lock.utility)).pipe(
			Effect.as<Asked>("locked"),
			Effect.catch(lockRefusal(root))
		)
		if (asked !== "locked") {
			yield* utility(db, `${root}: undoing a refused lock`, "ROLLBACK TO SAVEPOINT grizzle__lock")
		}
		yield* utility(db, `${root}: releasing the lock's savepoint`, "RELEASE SAVEPOINT grizzle__lock")
		return asked
	})

/**
 * The owner fence, first in the migration's transaction and before any lock: a role that owns anything outside the
 * installations the transaction migrates would bridge two installations by ownership (GZ0924).
 */
const fenced = (db: Connection, root: string, h: AdminHistory): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const foreign = yield* statement(
			db,
			`${root}: reading what its role owns outside it`,
			h.ownerForeign.text,
			[]
		)
		const schemas = Arr.map(foreign.rows, (row) => row[0] ?? "")
		if (Arr.isReadonlyArrayNonEmpty(schemas)) {
			return yield* cliError(new OwnerBridges({ at: root, foreign: schemas }))
		}
	})

/**
 * The superuser-only extensions an installation's types live in, read before the migration's transaction begins: only a
 * superuser creates one, so a folder whose own CREATE EXTENSION would fail mid-transaction is refused first, naming
 * each (GZ0925).
 */
const extensionsPresent = (
	db: Connection,
	root: string,
	h: AdminHistory
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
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

/**
 * Whether an installation is installed, read before BEGIN: its applied receipts answer, or its internals' schema or
 * history table is missing (3F000, 42P01), a fresh installation.
 */
const isFresh = (db: Connection, root: string, h: AdminHistory): Effect.Effect<boolean, CliError> =>
	settled(() => db.statement("", h.applied.text, [])).pipe(
		Effect.as(false),
		Effect.catch((failure) =>
			failure.tag === "Server" &&
			(failure.code.tag === SqlStateCode.InvalidSchemaName ||
				failure.code.tag === SqlStateCode.UndefinedTable)
				? Effect.succeed(true)
				: Effect.fail(faultOf(`${root}: reading whether it is installed`, failure))
		)
	)

/**
 * A first install's lock demand held against the server's whole lock table, before BEGIN: the sum of the fresh
 * installations' migrationLocks (each exactly what its first install holds, the compiler's Migrate.Demand) against the
 * table's capacity (lockCapacity, PostgreSQL 19's NLOCKENTS, every transaction's together). Past it no server state
 * could run the install, so it is refused (LockTableShort); below it the transaction runs, and where live sessions crowd
 * the table PostgreSQL's own 53200 rolls it back whole. An installed installation's pending folders take what their own
 * statements lock, far below any table that holds its first install, so it adds nothing here.
 */
const lockTableHolds = (
	db: Connection,
	fresh: ReadonlyArray<Loaded>
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const first = fresh[0]
		if (first === undefined) {
			return
		}
		const demand = Arr.reduce(fresh, 0, (sum, l) => sum + l.admin.history.migrationLocks)
		if (demand === 0) {
			return
		}
		const read = yield* statement(
			db,
			"reading the lock table's capacity",
			first.admin.history.lockCapacity.text,
			[]
		)
		const capacity = Number(read.rows[0]?.[0] ?? "0")
		if (demand > capacity) {
			return yield* cliError(new LockTableShort({ demand, capacity }))
		}
	})

/**
 * The roles named in $1 that stand in the cluster, one row per role and thing that holds it (a role nothing holds has
 * one row of an empty kind): the role, its quoted name, the hold's kind and what it names. A hold is a pg_shdepend row
 * that references the role (ownership, a privilege, a policy, a membership it granted: `database` naming the database
 * the dependent object is in or is, `shared` naming the shared catalog of any other cluster-wide object), a member of
 * it that is neither a role of $1 nor the role running the statement (`member`), or a role it is a member of that is
 * no role of $1 (`memberOf`). pg_shdepend is the cluster's, so every database's dependencies are read from any one.
 * Each role costs one pg_authid lookup by name, one pg_shdepend scan by its reference index and two pg_auth_members
 * scans by their indexes, whatever else the cluster holds.
 */
export const standingRolesQuery = `SELECT r.rolname::text, pg_catalog.quote_ident(r.rolname::text), coalesce(h.kind, ''), coalesce(h.name, '')
FROM pg_catalog.pg_roles AS r
LEFT JOIN LATERAL (
	SELECT DISTINCT 'database' AS kind,
		coalesce((SELECT d.datname::text FROM pg_catalog.pg_database AS d
			WHERE d.oid = CASE WHEN s.dbid = 0 THEN s.objid ELSE s.dbid END), '') AS name
	FROM pg_catalog.pg_shdepend AS s
	WHERE s.refclassid = 'pg_catalog.pg_authid'::pg_catalog.regclass AND s.refobjid = r.oid
		AND (s.dbid <> 0 OR s.classid = 'pg_catalog.pg_database'::pg_catalog.regclass)
	UNION ALL
	SELECT DISTINCT 'shared', s.classid::pg_catalog.regclass::text
	FROM pg_catalog.pg_shdepend AS s
	WHERE s.refclassid = 'pg_catalog.pg_authid'::pg_catalog.regclass AND s.refobjid = r.oid
		AND s.dbid = 0 AND s.classid <> 'pg_catalog.pg_database'::pg_catalog.regclass
	UNION ALL
	SELECT DISTINCT 'member', pg_catalog.pg_get_userbyid(m.member)::text
	FROM pg_catalog.pg_auth_members AS m
	WHERE m.roleid = r.oid
		AND NOT EXISTS (SELECT FROM pg_catalog.pg_roles AS o WHERE o.oid = m.member
			AND (o.rolname = CURRENT_USER OR o.rolname = ANY ($1::text[])))
	UNION ALL
	SELECT DISTINCT 'memberOf', pg_catalog.pg_get_userbyid(m.roleid)::text
	FROM pg_catalog.pg_auth_members AS m
	WHERE m.member = r.oid
		AND NOT EXISTS (SELECT FROM pg_catalog.pg_roles AS o WHERE o.oid = m.roleid AND o.rolname = ANY ($1::text[]))
) AS h ON true
WHERE r.rolname = ANY ($1::text[])
ORDER BY 1, 3, 4`

/** A hold as standingRolesQuery's row names it; a kind it does not know holds the role all the same. */
const holdOf = (kind: string, name: string): RoleHold => {
	switch (kind) {
		case "database":
			return { tag: "Database", database: name }
		case "member":
			return { tag: "Member", member: name }
		case "memberOf":
			return { tag: "MemberOf", role: name }
		default:
			return { tag: "Shared", catalog: name }
	}
}

/**
 * The orphaned roles of every fresh installation dropped, in one transaction of its own before the migration's, so the
 * folders' CREATE ROLE creates each again and nothing of a role that stood before survives: no attribute, password,
 * setting, connection limit or membership. A role is the cluster's and outlives its database, so a database dropped
 * beneath its installation leaves them standing. The transaction reads each fresh installation's stated roles that
 * stand (standingRolesQuery) and drops them only when nothing holds any of them; one held role refuses the installation
 * (RolesHeld), the transaction rolled back, no role dropped: an installed installation's internals are owned by one of
 * its roles, so its roles are never all unheld and never dropped. DROP ROLE checks pg_shdepend again under the role's
 * lock. Its own transaction, so the migration's holds exactly the locks its admin module states.
 */
const orphansDropped = (
	db: Connection,
	fresh: ReadonlyArray<Loaded>
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		if (Arr.isReadonlyArrayEmpty(fresh)) {
			return
		}
		yield* utility(db, "beginning the orphaned roles' drop", "BEGIN ISOLATION LEVEL READ COMMITTED")
		const dropped = yield* Effect.gen(function* () {
			let any = false
			for (const l of fresh) {
				const read = yield* statement(
					db,
					`${l.root}: reading its roles that stand in the cluster`,
					standingRolesQuery,
					[pgArrayLiteral(rolesOf(l))]
				)
				const held: ReadonlyArray<HeldRole> = Arr.filterMap(
					Arr.dedupe(Arr.map(read.rows, (row) => row[0] ?? "")),
					(role) => {
						const holds = Arr.filterMap(read.rows, ([named, , kind, name]) =>
							named !== role || kind === "" || kind === undefined
								? Result.failVoid
								: Result.succeed(holdOf(kind, name ?? ""))
						)
						return Arr.isReadonlyArrayNonEmpty(holds)
							? Result.succeed({ role, holds })
							: Result.failVoid
					}
				)
				if (Arr.isReadonlyArrayNonEmpty(held)) {
					return yield* cliError(new RolesHeld({ at: l.root, held }))
				}
				const orphans = Arr.dedupe(Arr.map(read.rows, (row) => row[1] ?? ""))
				if (Arr.isReadonlyArrayNonEmpty(orphans)) {
					yield* utility(
						db,
						`${l.root}: dropping its orphaned roles`,
						`DROP ROLE ${Arr.join(orphans, ", ")}`
					)
					any = true
				}
			}
			return any
		}).pipe(
			Effect.tapError(() =>
				Effect.ignore(utility(db, "rolling back the orphaned roles' drop", "ROLLBACK"))
			)
		)
		const ended = yield* utility(
			db,
			"ending the orphaned roles' drop",
			dropped ? "COMMIT" : "ROLLBACK"
		)
		if (dropped && ended.command !== "COMMIT") {
			return yield* cliError(
				new DatabaseFault({
					detail: `committing the orphaned roles' drop: COMMIT answered ${ended.command}`
				})
			)
		}
	})

/** One contract the committed snapshot accepts: its id and each login's member, every digest in lower-case hex. */
interface Contract {
	readonly id: string
	readonly members: ReadonlyArray<Readonly<{ login: string; member: string }>>
}

/**
 * What the installation's committed snapshot (`migrations/<root>/<n>_<name>/snapshot.json`, the engine's format, version 5) says a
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
export const isHex32 = (v: unknown): v is string =>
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

/** Each folder serves its own contract and may keep contracts accepted by its immediate predecessor. */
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
		const objects = memberAt(snapshot, "objects")
		const roles = Arr.filterMap(Arr.isArray(objects) ? objects : [], (o) => {
			const key = memberAt(o, "key")
			const parts = memberAt(key, "parts")
			const name = Arr.isArray(parts) ? parts[0] : undefined
			return memberAt(key, "class") === "role" && typeof name === "string"
				? Result.succeed(name)
				: Result.failVoid
		})
		const priorAccepted =
			prior._tag === "Some"
				? new Set(Arr.map(prior.value.stated.accepted, (c) => c.id))
				: new Set<string>()
		const priorContract = prior._tag === "Some" ? prior.value.stated.contract : ""
		const window = memberAt(snapshot, "window")
		const windowRetires = memberAt(window, "retires")
		const windowPrevious = memberAt(window, "previous")
		const retainedBesidesOwn = Arr.filter(contracts, (c) => c.id !== contract)
		const breakingRetainedValid =
			prior._tag === "Some" &&
			memberAt(window, "kind") === "breaking" &&
			typeof windowRetires === "number" &&
			Number.isSafeInteger(windowRetires) &&
			windowRetires >= 0 &&
			BigInt(windowRetires) === prior.value.stated.ordinal &&
			priorContract !== contract &&
			!Arr.some(contracts, (c) => c.id === priorContract) &&
			Arr.isArray(windowPrevious) &&
			Arr.isReadonlyArrayNonEmpty(windowPrevious) &&
			windowPrevious.length === retainedBesidesOwn.length &&
			Arr.every(windowPrevious, (id, index) => id === retainedBesidesOwn[index]?.id)
		const retainsValid =
			contracts.length === 1 ||
			(prior._tag === "Some" &&
				(priorContract === contract ||
					Arr.some(contracts, (c) => c.id === priorContract) ||
					breakingRetainedValid))
		return isHex32(contract) &&
			(advice === "off" || advice === "on") &&
			Arr.isArray(objects) &&
			Arr.isArray(listed) &&
			contracts.length === accepted.length &&
			retainsValid &&
			Arr.every(contracts, (c, index) => {
				const previous = contracts[index - 1]
				return (
					(previous === undefined || previous.id < c.id) &&
					(c.id === contract || priorAccepted.has(c.id))
				)
			}) &&
			Arr.some(contracts, (c) => c.id === contract)
			? {
					ordinal,
					contract,
					accepted: contracts,
					advice: advice === "off" ? "Off" : "On",
					roles
				}
			: yield* cliError(
					new Diverged({
						at: file,
						detail:
							"expected the current contract and at most its predecessor's accepted contracts, with ordered members matching each digest and a valid advice mode"
					})
				)
	})

/** The decision a folder's recorded generations make under the lock. */
type Decision = "pending" | "applied"

/** A digest as a bytea parameter's text. */
const bytea = (hex: string): string => `\\x${hex}`

/** A bytea cell's text (`\x` and its hex) as the digest's lower-case hex. */
export const hexOf = (cell: string): string =>
	Str.startsWith("\\x")(cell) ? Str.slice(2)(cell) : cell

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
 * The longest one attempt of `grizzle migrate` may wait in PostgreSQL's lock queue (`SET LOCAL lock_timeout`): a
 * pending `ACCESS EXCLUSIVE` DDL request sits behind any active reader and blocks every incoming query behind it in
 * PostgreSQL's FIFO lock queue, so each attempt yields after at most this window, rolls back (releasing waiting
 * application queries), and retries cleanly within the caller's `--lock-wait` budget.
 *
 * @limitKind provisional
 * @owner grizzle's migration applier (packages/cli/src/apply.ts)
 * @unit milliseconds
 * @scope one transaction attempt's PostgreSQL `SET LOCAL lock_timeout` inside `migrate`
 * @guards without a per-attempt cap below `--lock-wait`, an `ACCESS EXCLUSIVE` DDL statement behind a slow reader
 *   holds PostgreSQL's FIFO lock queue for the whole `--lock-wait` (or forever when unset), stalling production traffic
 * @measure run an `ACCESS EXCLUSIVE` DDL migration against a populated PostgreSQL 19 table under steady read/write
 *   traffic beside a 5 s slow reader at 100, 250, 500, 1_000 and 2_000 ms attempt caps and keep the largest cap whose
 *   p99 application query stall stays under the login SLA
 * @origin PGL-04 pre-go-live lock safety audit (06-grizzle-apply-lock-timeout-and-retirement-retry.patch)
 * @recorded 2026-12-15
 */
const attemptLockTimeoutMaxMillis = 1_000

const nanosPerMillisecond = 1_000_000n

/**
 * Linear step per lock refusal when backing off between `grizzle migrate` retry attempts so contention does not
 * spin at 1 ms intervals and flood PostgreSQL with aborted transactions.
 *
 * @limitKind provisional
 * @owner grizzle's migration applier (packages/cli/src/apply.ts)
 * @unit milliseconds
 * @scope sleep increment per consecutive `55P03` lock refusal inside `migrate`'s retry loop
 * @guards a 1 ms fixed sleep spins up to 1,000 aborted transactions/sec under sustained lock contention
 * @measure contend `grizzle migrate --lock-wait 10` against a 3 s holder at 1, 5, 10 and 25 ms linear steps and
 *   keep the smallest step whose aborted transaction rate stays below 50/s while adding < 50 ms post-release latency
 * @origin PGL-05 pre-go-live CLI hardening audit (03-cli-apply-safety-and-hardening.patch)
 * @recorded 2026-12-15
 */
const retryPauseStepMillis = 5

/**
 * Maximum pause between consecutive `grizzle migrate` lock-wait retry attempts so sustained contention caps
 * transaction churn while still waking promptly when the blocking lock releases.
 *
 * @limitKind provisional
 * @owner grizzle's migration applier (packages/cli/src/apply.ts)
 * @unit milliseconds
 * @scope maximum sleep between consecutive `55P03` retry attempts inside `migrate`
 * @guards unbounded backoff misses short release windows within `--lock-wait`; too small a cap hammers PostgreSQL
 * @measure contend `grizzle migrate --lock-wait 10` against a 5 s holder at 25, 50, 100 and 250 ms pause caps and
 *   keep the largest cap whose post-release acquisition latency stays under 150 ms
 * @origin PGL-05 pre-go-live CLI hardening audit (03-cli-apply-safety-and-hardening.patch)
 * @recorded 2026-12-15
 */
const retryPauseMaxMillis = 100

const retryPauseMaxSteps = Math.ceil(retryPauseMaxMillis / retryPauseStepMillis)

/**
 * Pause duration in nanoseconds before the next migration lock-wait retry after `refusals` prior refusals (0-based):
 * scales linearly by `retryPauseStepMillis` up to `retryPauseMaxMillis`, clamped to `[0, remainingNanos]`.
 */
export const retryPauseNanos = (refusals: number, remainingNanos: bigint): bigint => {
	if (remainingNanos <= 0n) {
		return 0n
	}
	const steps =
		refusals < 0 ? 1 : refusals + 1 < retryPauseMaxSteps ? refusals + 1 : retryPauseMaxSteps
	const pauseNanos = BigInt(steps * retryPauseStepMillis) * nanosPerMillisecond
	return pauseNanos < remainingNanos ? pauseNanos : remainingNanos
}

/**
 * One attempt's `SET LOCAL lock_timeout` in milliseconds: at least 1 ms (never 0, which disables PostgreSQL's
 * `lock_timeout`) and at most `attemptLockTimeoutMaxMillis`.
 */
export const attemptLockTimeoutMillis = (remainingNanos: bigint): number => {
	const remainingMillis = remainingNanos / nanosPerMillisecond
	if (remainingMillis <= 1n) {
		return 1
	}
	const maxMillis = BigInt(attemptLockTimeoutMaxMillis)
	return Number(remainingMillis < maxMillis ? remainingMillis : maxMillis)
}

const isLockNotAvailable = (failure: Failure): boolean =>
	failure.tag === "Server" && failure.code.tag === SqlStateCode.LockNotAvailable

/**
 * What a pending folder writes, in its transaction, beside its files: every contract the snapshot accepts and each of
 * its members, the folder's generation, one receipt per file of `f` (its ordinal the history's next, `first` the
 * first's), the SQL files `filesToRun` in name order, and, after `serve` (the installation's install or state move),
 * the accepted contracts withdrawn and the snapshot's accepted.
 */
const writeFolder = (
	db: Connection,
	root: string,
	h: AdminHistory,
	f: Folder,
	filesToRun: ReadonlyArray<FolderFile>,
	stated: Stated,
	first: number,
	serve: Effect.Effect<void, CliError>
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const at = `migrations/${root}/${f.folder}`
		for (const x of filesToRun) {
			yield* settled(() => db.utility(x.text)).pipe(
				Effect.catch((failure) =>
					isLockNotAvailable(failure)
						? cliError(new Busy({ root, refusals: 1 }))
						: Effect.fail(faultOf(`${at}/${x.file}`, failure))
				)
			)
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
 * Decides one folder inside the migration's one transaction. For an installation whose internals are not there yet
 * (lockOf's fresh), its first folder installs it: the installer must be able to grant CONNECT (connectGrantable),
 * then writeFolder and install under the snapshot's advice mode. Otherwise, under the history lock, the recorded
 * generations decide: already applied (they begin with every earlier folder's and this one's, and for the `last`
 * folder are exactly those, so a generation of no committed folder is never passed over; this folder's receipts must
 * be its files', or it is Diverged: a no-op), or pending (they are every earlier folder's): the folder the snapshot
 * names, applies once every leased binding is one a contract it accepts admits (its login's member there,
 * as the fence admits a session; Leased otherwise: a deployment the new contracts would refuse drains first), by
 * writeFolder and a state move with the snapshot's advice mode; anything else is
 * Diverged. The caller rolls the transaction back on any refusal or error, and commits it once every folder is decided.
 */
const applyFolder = (
	db: Connection,
	root: string,
	h: AdminHistory,
	earlier: ReadonlyArray<Folder>,
	f: Folder,
	last: boolean,
	held: "locked" | "fresh"
): Effect.Effect<Decision, CliError> =>
	Effect.gen(function* () {
		const { stated } = f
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
				f.files,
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
			/**
			 * A folder retiring a contract the previous generation accepts first takes the retirement barrier: the accepted
			 * contracts and the leases ACCESS EXCLUSIVE NOWAIT, so no call is past its call gate while it retires (a 55P03
			 * rolls the attempt back and retries cleanly within `--lock-wait`, refusing GZ0931 once the budget runs out so
			 * the history stays as it was), and every call gated after it commits reads the retirement. The leases are read
			 * under the barrier.
			 */
			const retired = Arr.filter(
				previous.value.stated.accepted,
				(c) => !Arr.some(stated.accepted, (n) => n.id === c.id)
			)
			if (Arr.isReadonlyArrayNonEmpty(retired)) {
				yield* settled(() => db.utility(h.retirement.lock.utility)).pipe(
					Effect.catch((failure) =>
						isLockNotAvailable(failure)
							? cliError(new RetirementBusy({ at, contracts: Arr.map(retired, (c) => c.id) }))
							: Effect.fail(faultOf(`${root}: taking the retirement barrier`, failure))
					)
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
				f.files,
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
		return yield* held === "fresh" ? fresh : locked
	})

/** One installation as `grizzle migrate` reads it: its root, admin module and committed folders. */
interface Loaded {
	readonly root: string
	readonly admin: Admin
	readonly folders: ReadonlyArray<Folder>
}

/** The roles an installation's committed folders create, by name. */
const rolesOf = (l: Loaded): ReadonlyArray<string> =>
	Arr.dedupe(Arr.flatMap(l.folders, (f) => f.stated.roles))

/** An installation inside the migration's transaction: its history locked, or its internals not there yet. */
interface Locked extends Loaded {
	readonly state: "locked" | "fresh"
}

/**
 * The installations in the bundle's one apply order, publishers before readers: the engine's, which each admin module
 * states as its position (Migrate.Coordinated.applyOrder). The positions not exactly 0 to n - 1, one each, is Diverged:
 * the admin modules were generated from different bundles.
 */
const inApplyOrder = <L extends Loaded>(
	loaded: ReadonlyArray<L>
): Effect.Effect<ReadonlyArray<L>, CliError> =>
	Effect.gen(function* () {
		const placed = Arr.sort(
			loaded,
			Order.mapInput(Order.Number, (l: L) => l.admin.position)
		)
		for (const [n, l] of placed.entries()) {
			if (l.admin.position !== n) {
				return yield* cliError(
					new Diverged({
						at: `admin/${l.root}.ts`,
						detail: `its position ${l.admin.position} in the bundle's apply order is not the ${n} the installations' admin modules leave it: run grizzle generate`
					})
				)
			}
		}
		return placed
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
	advice: "Off" | "On",
	roles: ReadonlyArray<string>
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const read = yield* statement(
			db,
			`${root}: reading the installer's standing`,
			h.installer.text,
			[]
		)
		const [superuser, createRole, createOnDatabase, serverAdvice, database = ""] =
			read.rows[0] ?? []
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
		if (advice === "On" && serverAdvice !== "On") {
			return yield* cliError(new AdvicePreloadMissing({ at: root, database }))
		}
	})

/**
 * Every stored large object refused before any folder, each named with its owner and the statement that removes it
 * (GZ0928): grizzle writes none, so one is a breach of the read-only surface or of "only grizzle writes". grizzle never
 * removes one: deleting data is the operator's, who runs the named statements and migrates again.
 */
const largeObjectsRefused = (
	db: Connection,
	root: string,
	h: AdminHistory
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const stored = yield* statement(
			db,
			`${root}: reading the stored large objects`,
			h.largeObjects.text,
			[]
		)
		const objects = Arr.map(stored.rows, ([id = "", owner = ""]): StoredLargeObject => ({
			id,
			owner
		}))
		if (Arr.isReadonlyArrayNonEmpty(objects)) {
			return yield* cliError(new LargeObjectsStored({ at: root, objects }))
		}
	})

/** Exact first line marking a migration SQL file that PostgreSQL must execute outside any transaction block. */
export const noTransactionHeader = "-- grizzle: no-transaction\n"

/** Exact first line marking a transactional migration SQL file that begins a new transaction block. */
export const newTransactionHeader = "-- grizzle: new-transaction\n"

const isNoTransactionFile = (f: { readonly text: string }): boolean =>
	Str.startsWith(noTransactionHeader)(f.text)

const isNewTransactionFile = (f: { readonly text: string }): boolean =>
	Str.startsWith(newTransactionHeader)(f.text)

const hasMultiTransactionFiles = (f: Folder): boolean =>
	Arr.some(f.files, (file) => isNoTransactionFile(file) || isNewTransactionFile(file))

const isAsciiDigit = (c: string): boolean => c >= "0" && c <= "9"
const isAsciiLetter = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z")
const isPgIdentStart = (c: string): boolean => isAsciiLetter(c) || c === "_"
const isPgIdentChar = (c: string): boolean =>
	isAsciiLetter(c) || isAsciiDigit(c) || c === "_" || c === "$"
const isSqlSpace = (c: string): boolean => c === " " || c === "\t" || c === "\n" || c === "\r"

const skipSqlLeading = (text: string, start: number): number => {
	let i = start
	while (i < text.length) {
		const ch = text[i] ?? ""
		if (isSqlSpace(ch)) {
			i += 1
			continue
		}
		if (ch === "-" && text[i + 1] === "-") {
			const nl = Str.indexOf("\n")(Str.slice(i)(text))
			i = Option.isSome(nl) ? i + nl.value + 1 : text.length
			continue
		}
		break
	}
	return i
}

const matchSqlKeyword = (text: string, start: number, keyword: string): Option.Option<number> => {
	const at = skipSqlLeading(text, start)
	const end = at + keyword.length
	if (end > text.length || Str.toUpperCase(Str.slice(at, end)(text)) !== keyword) {
		return Option.none()
	}
	const after = text[end]
	return after === undefined || !isPgIdentChar(after) ? Option.some(end) : Option.none()
}

type PgIdentRead =
	| { readonly kind: "ident"; readonly name: string; readonly next: number }
	| { readonly kind: "none" }

const readPgIdent = (text: string, start: number): PgIdentRead => {
	const at = skipSqlLeading(text, start)
	const first = text[at]
	if (first === undefined) {
		return { kind: "none" }
	}
	if (first === '"') {
		let name = ""
		let i = at + 1
		while (i < text.length) {
			const ch = text[i] ?? ""
			if (ch === '"') {
				if (text[i + 1] === '"') {
					name += '"'
					i += 2
					continue
				}
				return { kind: "ident", name, next: i + 1 }
			}
			name += ch
			i += 1
		}
		return { kind: "none" }
	}
	if (!isPgIdentStart(first)) {
		return { kind: "none" }
	}
	let j = at + 1
	while (j < text.length && isPgIdentChar(text[j] ?? "")) {
		j += 1
	}
	return { kind: "ident", name: Str.toLowerCase(Str.slice(at, j)(text)), next: j }
}

const quotePgIdent = (name: string): string => `"${Str.replaceAll('"', '""')(name)}"`

/** Closed result of parsing a `-- grizzle: no-transaction` SQL file's leading statement. */
export type ParsedNoTxStatement =
	| {
			readonly kind: "createIndexConcurrently"
			readonly indexName: string
			readonly tableSchema: string
			readonly tableName: string
	  }
	| {
			readonly kind: "dropIndexConcurrently"
			readonly indexSchema: string
			readonly indexName: string
	  }
	| { readonly kind: "malformed"; readonly detail: string }
	| { readonly kind: "other" }

const parseConcurrentIndexDrop = (sql: string, afterDrop: number): ParsedNoTxStatement => {
	const afterIndex = matchSqlKeyword(sql, afterDrop, "INDEX")
	if (Option.isNone(afterIndex)) {
		return { kind: "other" }
	}
	const afterConcurrently = matchSqlKeyword(sql, afterIndex.value, "CONCURRENTLY")
	if (Option.isNone(afterConcurrently)) {
		return { kind: "other" }
	}
	let cursor = afterConcurrently.value
	const afterIf = matchSqlKeyword(sql, cursor, "IF")
	if (Option.isSome(afterIf)) {
		const afterExists = matchSqlKeyword(sql, afterIf.value, "EXISTS")
		if (Option.isNone(afterExists)) {
			return { kind: "malformed", detail: "malformed IF EXISTS in DROP INDEX CONCURRENTLY" }
		}
		cursor = afterExists.value
	}
	const schemaIdent = readPgIdent(sql, cursor)
	if (schemaIdent.kind === "none") {
		return {
			kind: "malformed",
			detail: "DROP INDEX CONCURRENTLY must name a schema-qualified index"
		}
	}
	const dotAt = skipSqlLeading(sql, schemaIdent.next)
	if (sql[dotAt] !== ".") {
		return {
			kind: "malformed",
			detail: "DROP INDEX CONCURRENTLY must name a schema-qualified index"
		}
	}
	const indexIdent = readPgIdent(sql, dotAt + 1)
	if (indexIdent.kind === "none") {
		return {
			kind: "malformed",
			detail: "DROP INDEX CONCURRENTLY must name a schema-qualified index"
		}
	}
	return {
		kind: "dropIndexConcurrently",
		indexSchema: schemaIdent.name,
		indexName: indexIdent.name
	}
}

/**
 * Extracts the index and schema-qualified identifiers from a `CREATE [UNIQUE] INDEX CONCURRENTLY` or
 * `DROP INDEX CONCURRENTLY [IF EXISTS]` file so the applier can verify `pg_index.indisvalid`, skip already-valid
 * indexes on re-runs, drop/rebuild leftover invalid indexes cleanly, and drop obsolete indexes idempotently outside a
 * transaction block.
 */
export const parseConcurrentIndexCreate = (sql: string): ParsedNoTxStatement => {
	const afterDrop = matchSqlKeyword(sql, 0, "DROP")
	if (Option.isSome(afterDrop)) {
		return parseConcurrentIndexDrop(sql, afterDrop.value)
	}
	const afterCreate = matchSqlKeyword(sql, 0, "CREATE")
	if (Option.isNone(afterCreate)) {
		return { kind: "other" }
	}
	let cursor = afterCreate.value
	const afterUnique = matchSqlKeyword(sql, cursor, "UNIQUE")
	if (Option.isSome(afterUnique)) {
		cursor = afterUnique.value
	}
	const afterIndex = matchSqlKeyword(sql, cursor, "INDEX")
	if (Option.isNone(afterIndex)) {
		return { kind: "other" }
	}
	const afterConcurrently = matchSqlKeyword(sql, afterIndex.value, "CONCURRENTLY")
	if (Option.isNone(afterConcurrently)) {
		return { kind: "other" }
	}
	cursor = afterConcurrently.value
	const afterIf = matchSqlKeyword(sql, cursor, "IF")
	if (Option.isSome(afterIf)) {
		const afterNot = matchSqlKeyword(sql, afterIf.value, "NOT")
		const afterExists = Option.flatMap(afterNot, (n) => matchSqlKeyword(sql, n, "EXISTS"))
		if (Option.isNone(afterExists)) {
			return { kind: "malformed", detail: "malformed IF NOT EXISTS in CREATE INDEX CONCURRENTLY" }
		}
		cursor = afterExists.value
	}
	const indexIdent = readPgIdent(sql, cursor)
	if (indexIdent.kind === "none") {
		return { kind: "malformed", detail: "CREATE INDEX CONCURRENTLY is missing an index name" }
	}
	const afterOn = matchSqlKeyword(sql, indexIdent.next, "ON")
	if (Option.isNone(afterOn)) {
		return { kind: "malformed", detail: "CREATE INDEX CONCURRENTLY is missing ON <table>" }
	}
	cursor = afterOn.value
	const afterOnly = matchSqlKeyword(sql, cursor, "ONLY")
	if (Option.isSome(afterOnly)) {
		cursor = afterOnly.value
	}
	const schemaIdent = readPgIdent(sql, cursor)
	if (schemaIdent.kind === "none") {
		return {
			kind: "malformed",
			detail: "CREATE INDEX CONCURRENTLY must name a schema-qualified target table"
		}
	}
	const dotAt = skipSqlLeading(sql, schemaIdent.next)
	if (sql[dotAt] !== ".") {
		return {
			kind: "malformed",
			detail: "CREATE INDEX CONCURRENTLY must name a schema-qualified target table"
		}
	}
	const tableIdent = readPgIdent(sql, dotAt + 1)
	if (tableIdent.kind === "none") {
		return {
			kind: "malformed",
			detail: "CREATE INDEX CONCURRENTLY must name a schema-qualified target table"
		}
	}
	return {
		kind: "createIndexConcurrently",
		indexName: indexIdent.name,
		tableSchema: schemaIdent.name,
		tableName: tableIdent.name
	}
}

/** Closed result of parsing an `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY ... NOT VALID` file. */
export type ParsedAddFkNotValid =
	| {
			readonly kind: "addForeignKeyNotValid"
			readonly tableSchema: string
			readonly tableName: string
			readonly constraintName: string
			readonly columns: Arr.NonEmptyReadonlyArray<string>
			readonly refSchema: string
			readonly refTable: string
			readonly refColumns: Arr.NonEmptyReadonlyArray<string>
			readonly onDeleteCascade: boolean
			readonly deferrable: boolean
			readonly initiallyDeferred: boolean
			readonly period: boolean
	  }
	| { readonly kind: "other" }

type PgQualRead =
	| {
			readonly kind: "qual"
			readonly schema: string
			readonly name: string
			readonly next: number
	  }
	| { readonly kind: "none" }

const readPgQualIdent = (text: string, start: number): PgQualRead => {
	const schemaIdent = readPgIdent(text, start)
	if (schemaIdent.kind === "none") {
		return { kind: "none" }
	}
	const dotAt = skipSqlLeading(text, schemaIdent.next)
	if (text[dotAt] !== ".") {
		return { kind: "none" }
	}
	const nameIdent = readPgIdent(text, dotAt + 1)
	if (nameIdent.kind === "none") {
		return { kind: "none" }
	}
	return {
		kind: "qual",
		schema: schemaIdent.name,
		name: nameIdent.name,
		next: nameIdent.next
	}
}

type PgColumnListRead =
	| {
			readonly kind: "columns"
			readonly columns: Arr.NonEmptyReadonlyArray<string>
			readonly period: boolean
			readonly next: number
	  }
	| { readonly kind: "none" }

const readPgFkColumnList = (text: string, start: number): PgColumnListRead => {
	const openAt = skipSqlLeading(text, start)
	if (text[openAt] !== "(") {
		return { kind: "none" }
	}
	let cursor = openAt + 1
	const cols: Array<string> = []
	let period = false
	for (;;) {
		const afterPeriod = matchSqlKeyword(text, cursor, "PERIOD")
		const itemHasPeriod = Option.isSome(afterPeriod)
		if (itemHasPeriod) {
			period = true
			cursor = afterPeriod.value
		}
		const col = readPgIdent(text, cursor)
		if (col.kind === "none") {
			return { kind: "none" }
		}
		cols.push(col.name)
		const sepAt = skipSqlLeading(text, col.next)
		const sep = text[sepAt]
		if (sep === ")") {
			if (!Arr.isReadonlyArrayNonEmpty(cols)) {
				return { kind: "none" }
			}
			return { kind: "columns", columns: cols, period, next: sepAt + 1 }
		}
		if (sep === "," && !itemHasPeriod) {
			cursor = sepAt + 1
			continue
		}
		return { kind: "none" }
	}
}

/**
 * Extracts structured foreign-key metadata from a single-statement
 * `ALTER TABLE "schema"."table" ADD CONSTRAINT "name" FOREIGN KEY (...) REFERENCES "refSchema"."refTable" (...) ... NOT VALID;`
 * file so pre-final transactional segments can skip an already-added identical `NOT VALID` (or validated) constraint
 * on retry after a failed `VALIDATE CONSTRAINT` or interrupted online migration, failing closed on any definition
 * mismatch.
 */
export const parseAddForeignKeyNotValid = (sql: string): ParsedAddFkNotValid => {
	const afterAlter = matchSqlKeyword(sql, 0, "ALTER")
	if (Option.isNone(afterAlter)) {
		return { kind: "other" }
	}
	const afterTable = matchSqlKeyword(sql, afterAlter.value, "TABLE")
	if (Option.isNone(afterTable)) {
		return { kind: "other" }
	}
	let cursor = afterTable.value
	const afterOnly = matchSqlKeyword(sql, cursor, "ONLY")
	if (Option.isSome(afterOnly)) {
		cursor = afterOnly.value
	}
	const tableQual = readPgQualIdent(sql, cursor)
	if (tableQual.kind === "none") {
		return { kind: "other" }
	}
	const afterAdd = matchSqlKeyword(sql, tableQual.next, "ADD")
	if (Option.isNone(afterAdd)) {
		return { kind: "other" }
	}
	const afterConstraint = matchSqlKeyword(sql, afterAdd.value, "CONSTRAINT")
	if (Option.isNone(afterConstraint)) {
		return { kind: "other" }
	}
	const conIdent = readPgIdent(sql, afterConstraint.value)
	if (conIdent.kind === "none") {
		return { kind: "other" }
	}
	const afterForeign = matchSqlKeyword(sql, conIdent.next, "FOREIGN")
	const afterKey = Option.flatMap(afterForeign, (n) => matchSqlKeyword(sql, n, "KEY"))
	if (Option.isNone(afterKey)) {
		return { kind: "other" }
	}
	const localCols = readPgFkColumnList(sql, afterKey.value)
	if (localCols.kind === "none") {
		return { kind: "other" }
	}
	const afterReferences = matchSqlKeyword(sql, localCols.next, "REFERENCES")
	if (Option.isNone(afterReferences)) {
		return { kind: "other" }
	}
	const refQual = readPgQualIdent(sql, afterReferences.value)
	if (refQual.kind === "none") {
		return { kind: "other" }
	}
	const refCols = readPgFkColumnList(sql, refQual.next)
	if (
		refCols.kind === "none" ||
		refCols.columns.length !== localCols.columns.length ||
		refCols.period !== localCols.period
	) {
		return { kind: "other" }
	}
	cursor = refCols.next
	let onDeleteCascade = false
	const afterOn = matchSqlKeyword(sql, cursor, "ON")
	if (Option.isSome(afterOn)) {
		const afterDelete = matchSqlKeyword(sql, afterOn.value, "DELETE")
		if (Option.isNone(afterDelete)) {
			return { kind: "other" }
		}
		const afterCascade = matchSqlKeyword(sql, afterDelete.value, "CASCADE")
		if (Option.isSome(afterCascade)) {
			onDeleteCascade = true
			cursor = afterCascade.value
		} else {
			const afterNo = matchSqlKeyword(sql, afterDelete.value, "NO")
			const afterAction = Option.flatMap(afterNo, (n) => matchSqlKeyword(sql, n, "ACTION"))
			if (Option.isNone(afterAction)) {
				return { kind: "other" }
			}
			cursor = afterAction.value
		}
	}
	let deferrable = false
	let initiallyDeferred = false
	const afterDeferrable = matchSqlKeyword(sql, cursor, "DEFERRABLE")
	if (Option.isSome(afterDeferrable)) {
		deferrable = true
		cursor = afterDeferrable.value
		const afterInitially = matchSqlKeyword(sql, cursor, "INITIALLY")
		if (Option.isSome(afterInitially)) {
			const afterDeferred = matchSqlKeyword(sql, afterInitially.value, "DEFERRED")
			if (Option.isSome(afterDeferred)) {
				initiallyDeferred = true
				cursor = afterDeferred.value
			} else {
				const afterImmediate = matchSqlKeyword(sql, afterInitially.value, "IMMEDIATE")
				if (Option.isNone(afterImmediate)) {
					return { kind: "other" }
				}
				cursor = afterImmediate.value
			}
		}
	}
	const afterNot = matchSqlKeyword(sql, cursor, "NOT")
	const afterValid = Option.flatMap(afterNot, (n) => matchSqlKeyword(sql, n, "VALID"))
	if (Option.isNone(afterValid)) {
		return { kind: "other" }
	}
	let endAt = skipSqlLeading(sql, afterValid.value)
	if (sql[endAt] === ";") {
		endAt = skipSqlLeading(sql, endAt + 1)
	}
	if (endAt !== sql.length) {
		return { kind: "other" }
	}
	return {
		kind: "addForeignKeyNotValid",
		tableSchema: tableQual.schema,
		tableName: tableQual.name,
		constraintName: conIdent.name,
		columns: localCols.columns,
		refSchema: refQual.schema,
		refTable: refQual.name,
		refColumns: refCols.columns,
		onDeleteCascade,
		deferrable,
		initiallyDeferred,
		period: localCols.period
	}
}

/** Closed result of parsing online DDL files in pre-final transactions for provably resumable retry. */
export type ParsedPreFinalDdl =
	| {
			readonly kind: "addCheckNotValid"
			readonly tableSchema: string
			readonly tableName: string
			readonly constraintName: string
	  }
	| {
			readonly kind: "addNotNullNotValid"
			readonly tableSchema: string
			readonly tableName: string
			readonly constraintName: string
	  }
	| {
			readonly kind: "addUniqueUsingIndex"
			readonly tableSchema: string
			readonly tableName: string
			readonly constraintName: string
	  }
	| {
			readonly kind: "addForeignKeyValid"
			readonly fk: Extract<ParsedAddFkNotValid, { readonly kind: "addForeignKeyNotValid" }>
	  }
	| {
			readonly kind: "dropTableConstraint"
			readonly tableSchema: string
			readonly tableName: string
			readonly constraintName: string
	  }
	| {
			readonly kind: "addColumn"
			readonly tableSchema: string
			readonly tableName: string
			readonly columnName: string
	  }
	| {
			readonly kind: "dropColumn"
			readonly tableSchema: string
			readonly tableName: string
			readonly columnName: string
	  }
	| {
			readonly kind: "alterColumnDropDefault"
			readonly tableSchema: string
			readonly tableName: string
			readonly columnName: string
	  }
	| {
			readonly kind: "alterTableRls"
			readonly tableSchema: string
			readonly tableName: string
			readonly enabled: boolean
	  }
	| {
			readonly kind: "validateTableConstraint"
			readonly tableSchema: string
			readonly tableName: string
			readonly constraintName: string
	  }
	| {
			readonly kind: "addDomainCheckNotValid"
			readonly domainSchema: string
			readonly domainName: string
			readonly constraintName: string
	  }
	| {
			readonly kind: "addDomainCheckValidated"
			readonly domainSchema: string
			readonly domainName: string
			readonly constraintName: string
	  }
	| {
			readonly kind: "dropDomainConstraint"
			readonly domainSchema: string
			readonly domainName: string
			readonly constraintName: string
	  }
	| {
			readonly kind: "validateDomainConstraint"
			readonly domainSchema: string
			readonly domainName: string
			readonly constraintName: string
	  }
	| {
			readonly kind: "createDomain"
			readonly domainSchema: string
			readonly domainName: string
			readonly asClause: string
	  }
	| {
			readonly kind: "createCompositeType"
			readonly typeSchema: string
			readonly typeName: string
			readonly asClause: string
	  }
	| {
			readonly kind: "installExtensions"
	  }
	| {
			readonly kind: "createSchema"
			readonly schemaName: string
	  }
	| {
			readonly kind: "createRole"
			readonly roleName: string
	  }
	| {
			readonly kind: "createTable"
			readonly tableSchema: string
			readonly tableName: string
	  }
	| {
			readonly kind: "createIndex"
			readonly tableSchema: string
			readonly tableName: string
			readonly indexName: string
	  }
	| {
			readonly kind: "createPolicy"
			readonly tableSchema: string
			readonly tableName: string
			readonly policyName: string
	  }
	| {
			readonly kind: "createOrReplace"
	  }
	| {
			readonly kind: "createFunction"
			readonly fnSchema: string
			readonly fnName: string
	  }
	| {
			readonly kind: "createView"
			readonly viewSchema: string
			readonly viewName: string
	  }
	| {
			readonly kind: "dropPolicy"
			readonly tableSchema: string
			readonly tableName: string
			readonly policyName: string
	  }
	| {
			readonly kind: "dropTable"
			readonly tableSchema: string
			readonly tableName: string
	  }
	| {
			readonly kind: "dropDomain"
			readonly domainSchema: string
			readonly domainName: string
	  }
	| {
			readonly kind: "dropType"
			readonly typeSchema: string
			readonly typeName: string
	  }
	| {
			readonly kind: "dropView"
			readonly viewSchema: string
			readonly viewName: string
	  }
	| {
			readonly kind: "dropFunction"
			readonly signature: string
	  }
	| {
			readonly kind: "grantOrRevoke"
	  }
	| {
			readonly kind: "revokeOnTable"
			readonly tableSchema: string
			readonly tableName: string
	  }
	| {
			readonly kind: "actingForBlock"
			readonly check:
				| { readonly kind: "alwaysRun" }
				| { readonly kind: "createFunction"; readonly fnSchema: string; readonly fnName: string }
				| { readonly kind: "createView"; readonly viewSchema: string; readonly viewName: string }
				| { readonly kind: "dropFunction"; readonly signature: string }
				| { readonly kind: "dropView"; readonly viewSchema: string; readonly viewName: string }
				| {
						readonly kind: "revokeOnTable"
						readonly tableSchema: string
						readonly tableName: string
				  }
	  }
	| {
			readonly kind: "idempotentLawCheck"
	  }
	| {
			readonly kind: "clearStoredTable"
			readonly tableSchema: string
			readonly tableName: string
	  }
	| {
			readonly kind: "guardedFirstTxBlock"
			readonly clearedTables: ReadonlyArray<
				Readonly<{ readonly schema: string; readonly name: string }>
			>
	  }
	| { readonly kind: "other" }

/**
 * Splits a SQL script into semicolon-delimited statements, respecting `--` comments, `'...'` / `E'...'`
 * strings, `"..."` identifiers, and `$tag$...$tag$` dollar-quoted literals.
 */
const splitSqlStatements = (sql: string): ReadonlyArray<string> => {
	const out: Array<string> = []
	let start = 0
	let i = 0
	const pushChunk = (end: number): void => {
		const trimmed = Str.trim(Str.slice(start, end)(sql))
		const lead = skipSqlLeading(trimmed, 0)
		if (lead < trimmed.length) {
			out.push(Str.slice(lead)(trimmed))
		}
	}
	while (i < sql.length) {
		const ch = sql[i] ?? ""
		if (ch === "-" && sql[i + 1] === "-") {
			const nl = Str.indexOf("\n")(Str.slice(i)(sql))
			i = Option.isSome(nl) ? i + nl.value + 1 : sql.length
			continue
		}
		if (ch === '"') {
			i += 1
			while (i < sql.length) {
				if (sql[i] === '"') {
					if (sql[i + 1] === '"') {
						i += 2
						continue
					}
					i += 1
					break
				}
				i += 1
			}
			continue
		}
		if ((ch === "E" || ch === "e") && sql[i + 1] === "'") {
			i += 2
			while (i < sql.length) {
				if (sql[i] === "\\") {
					i += 2
					continue
				}
				if (sql[i] === "'") {
					if (sql[i + 1] === "'") {
						i += 2
						continue
					}
					i += 1
					break
				}
				i += 1
			}
			continue
		}
		if (ch === "'") {
			i += 1
			while (i < sql.length) {
				if (sql[i] === "'") {
					if (sql[i + 1] === "'") {
						i += 2
						continue
					}
					i += 1
					break
				}
				i += 1
			}
			continue
		}
		if (ch === "$") {
			let j = i + 1
			while (j < sql.length && isPgIdentChar(sql[j] ?? "")) {
				j += 1
			}
			if (sql[j] === "$") {
				const tag = Str.slice(i, j + 1)(sql)
				const close = Str.indexOf(tag)(Str.slice(j + 1)(sql))
				if (Option.isSome(close)) {
					i = j + 1 + close.value + tag.length
					continue
				}
			}
		}
		if (ch === ";") {
			pushChunk(i)
			start = i + 1
			i += 1
			continue
		}
		i += 1
	}
	pushChunk(sql.length)
	return out
}

const isInstallExtensionStmt = (stmt: string): boolean => {
	const afterCreate = matchSqlKeyword(stmt, 0, "CREATE")
	if (Option.isSome(afterCreate)) {
		const afterSchema = matchSqlKeyword(stmt, afterCreate.value, "SCHEMA")
		if (Option.isSome(afterSchema)) {
			const afterIf = matchSqlKeyword(stmt, afterSchema.value, "IF")
			const afterNot = Option.flatMap(afterIf, (n) => matchSqlKeyword(stmt, n, "NOT"))
			const afterExists = Option.flatMap(afterNot, (n) => matchSqlKeyword(stmt, n, "EXISTS"))
			if (Option.isNone(afterExists)) {
				return false
			}
			const nm = readPgIdent(stmt, afterExists.value)
			return nm.kind !== "none" && isSingleStatementEnd(stmt, nm.next)
		}
		const afterExt = matchSqlKeyword(stmt, afterCreate.value, "EXTENSION")
		if (Option.isSome(afterExt)) {
			const afterIf = matchSqlKeyword(stmt, afterExt.value, "IF")
			const afterNot = Option.flatMap(afterIf, (n) => matchSqlKeyword(stmt, n, "NOT"))
			const afterExists = Option.flatMap(afterNot, (n) => matchSqlKeyword(stmt, n, "EXISTS"))
			return Option.isSome(afterExists)
		}
		return false
	}
	const afterGrant = matchSqlKeyword(stmt, 0, "GRANT")
	const afterUsage = Option.flatMap(afterGrant, (n) => matchSqlKeyword(stmt, n, "USAGE"))
	const afterOn = Option.flatMap(afterUsage, (n) => matchSqlKeyword(stmt, n, "ON"))
	const afterSchema = Option.flatMap(afterOn, (n) => matchSqlKeyword(stmt, n, "SCHEMA"))
	return Option.isSome(afterSchema)
}

const isGrantOrRevokeStmt = (stmt: string): boolean =>
	Option.isSome(matchSqlKeyword(stmt, 0, "GRANT")) ||
	Option.isSome(matchSqlKeyword(stmt, 0, "REVOKE"))

const parseRevokeOnTable = (stmt: string): PgQualRead => {
	const afterRevoke = matchSqlKeyword(stmt, 0, "REVOKE")
	if (Option.isNone(afterRevoke)) {
		return { kind: "none" }
	}
	const onIdx = Str.indexOf(" ON TABLE ")(stmt)
	if (Option.isNone(onIdx)) {
		return { kind: "none" }
	}
	return readPgQualIdent(stmt, onIdx.value + " ON TABLE ".length)
}

const isSetOrResetRoleStmt = (stmt: string): boolean => {
	const afterSet = matchSqlKeyword(stmt, 0, "SET")
	if (Option.isSome(afterSet)) {
		const afterLocal = matchSqlKeyword(stmt, afterSet.value, "LOCAL")
		return afterLocal.pipe(
			Option.flatMap((n) => matchSqlKeyword(stmt, n, "ROLE")),
			Option.isSome
		)
	}
	const afterReset = matchSqlKeyword(stmt, 0, "RESET")
	return afterReset.pipe(
		Option.flatMap((n) => matchSqlKeyword(stmt, n, "ROLE")),
		Option.isSome
	)
}

const parseAddForeignKeyValid = (
	stmt: string
):
	| Extract<ParsedPreFinalDdl, { readonly kind: "addForeignKeyValid" }>
	| { readonly kind: "other" } => {
	const withNotValid = `${stmt} NOT VALID;`
	const parsed = parseAddForeignKeyNotValid(withNotValid)
	return parsed.kind === "addForeignKeyNotValid"
		? { kind: "addForeignKeyValid", fk: parsed }
		: { kind: "other" }
}

const isReadOnlyCheckLawStmt = (stmt: string): boolean => {
	const afterDo = matchSqlKeyword(stmt, 0, "DO")
	if (Option.isNone(afterDo)) {
		return false
	}
	return (
		!Str.includes("empty-table reshape refused")(stmt) &&
		Str.includes("IF (SELECT EXISTS")(stmt) &&
		Str.includes("RAISE EXCEPTION")(stmt)
	)
}

const isEmptyGuardDoStmt = (stmt: string): boolean => {
	const afterDo = matchSqlKeyword(stmt, 0, "DO")
	return Option.isSome(afterDo) && Str.includes("empty-table reshape refused")(stmt)
}

const parseDeleteFromTable = (
	stmt: string
): Readonly<{ readonly schema: string; readonly name: string }> | null => {
	const afterDelete = matchSqlKeyword(stmt, 0, "DELETE")
	const afterFrom = Option.flatMap(afterDelete, (n) => matchSqlKeyword(stmt, n, "FROM"))
	if (Option.isNone(afterFrom)) {
		return null
	}
	const qual = readPgQualIdent(stmt, afterFrom.value)
	if (qual.kind === "none" || !isSingleStatementEnd(stmt, qual.next)) {
		return null
	}
	return { schema: qual.schema, name: qual.name }
}

/**
 * Whether an acting-for block's check read so far yields to the block's CREATE or DROP: none is read, or a table
 * revoke's alone. A block is told done by its one CREATE or DROP wherever a `REVOKE … ON TABLE` stands beside it, and
 * by the revoke's table only where it holds neither.
 */
const yieldsToWork = (
	check: Extract<ParsedPreFinalDdl, { readonly kind: "actingForBlock" }>["check"]
): boolean => check.kind === "alwaysRun" || check.kind === "revokeOnTable"

const parseActingForBlock = (
	stmts: ReadonlyArray<string>
): Extract<ParsedPreFinalDdl, { readonly kind: "actingForBlock" }> | { readonly kind: "other" } => {
	if (stmts.length < 3) {
		return { kind: "other" }
	}
	const first = stmts[0] ?? ""
	const last = stmts[stmts.length - 1] ?? ""
	if (
		!Option.isSome(matchSqlKeyword(first, 0, "GRANT")) ||
		!Str.includes("TO CURRENT_USER")(first) ||
		!Option.isSome(matchSqlKeyword(last, 0, "REVOKE")) ||
		!Str.includes("FROM CURRENT_USER")(last)
	) {
		return { kind: "other" }
	}
	let check: Extract<ParsedPreFinalDdl, { readonly kind: "actingForBlock" }>["check"] = {
		kind: "alwaysRun"
	}
	for (let idx = 1; idx < stmts.length - 1; idx += 1) {
		const s = stmts[idx] ?? ""
		const revokeTbl = parseRevokeOnTable(s)
		if (revokeTbl.kind === "qual") {
			if (check.kind === "alwaysRun") {
				check = {
					kind: "revokeOnTable",
					tableSchema: revokeTbl.schema,
					tableName: revokeTbl.name
				}
			}
			continue
		}
		if (isGrantOrRevokeStmt(s) || isSetOrResetRoleStmt(s) || isReadOnlyCheckLawStmt(s)) {
			continue
		}
		const afterAlterInner = matchSqlKeyword(s, 0, "ALTER")
		if (Option.isSome(afterAlterInner)) {
			const isFnOrViewOwner =
				(Option.isSome(matchSqlKeyword(s, afterAlterInner.value, "FUNCTION")) ||
					Option.isSome(matchSqlKeyword(s, afterAlterInner.value, "VIEW"))) &&
				Str.includes("OWNER TO")(s)
			if (isFnOrViewOwner) {
				continue
			}
			return { kind: "other" }
		}
		const afterCreate = matchSqlKeyword(s, 0, "CREATE")
		if (Option.isSome(afterCreate)) {
			const afterOr = matchSqlKeyword(s, afterCreate.value, "OR")
			const afterReplace = Option.flatMap(afterOr, (n) => matchSqlKeyword(s, n, "REPLACE"))
			if (Option.isSome(afterReplace)) {
				const isFnOrView =
					Option.isSome(matchSqlKeyword(s, afterReplace.value, "FUNCTION")) ||
					Option.isSome(matchSqlKeyword(s, afterReplace.value, "VIEW"))
				if (isFnOrView) {
					continue
				}
				return { kind: "other" }
			}
			const afterFn = matchSqlKeyword(s, afterCreate.value, "FUNCTION")
			if (Option.isSome(afterFn)) {
				const qual = readPgQualIdent(s, afterFn.value)
				if (qual.kind === "none" || !yieldsToWork(check)) {
					return { kind: "other" }
				}
				check = { kind: "createFunction", fnSchema: qual.schema, fnName: qual.name }
				continue
			}
			const afterView = matchSqlKeyword(s, afterCreate.value, "VIEW")
			if (Option.isSome(afterView)) {
				const qual = readPgQualIdent(s, afterView.value)
				if (qual.kind === "none" || !yieldsToWork(check)) {
					return { kind: "other" }
				}
				check = { kind: "createView", viewSchema: qual.schema, viewName: qual.name }
				continue
			}
			return { kind: "other" }
		}
		const afterDrop = matchSqlKeyword(s, 0, "DROP")
		if (Option.isSome(afterDrop)) {
			const afterFn = matchSqlKeyword(s, afterDrop.value, "FUNCTION")
			if (Option.isSome(afterFn)) {
				if (!yieldsToWork(check)) {
					return { kind: "other" }
				}
				check = { kind: "dropFunction", signature: Str.trim(Str.slice(afterFn.value)(s)) }
				continue
			}
			const afterView = matchSqlKeyword(s, afterDrop.value, "VIEW")
			if (Option.isSome(afterView)) {
				const qual = readPgQualIdent(s, afterView.value)
				if (qual.kind === "none" || !isSingleStatementEnd(s, qual.next) || !yieldsToWork(check)) {
					return { kind: "other" }
				}
				check = { kind: "dropView", viewSchema: qual.schema, viewName: qual.name }
				continue
			}
			return { kind: "other" }
		}
		return { kind: "other" }
	}
	return { kind: "actingForBlock", check }
}

const isFunctionGrantOrRevokeFor = (stmt: string, fnSchema: string, fnName: string): boolean => {
	const afterRevoke = matchSqlKeyword(stmt, 0, "REVOKE")
	if (Option.isSome(afterRevoke)) {
		const afterPriv = Option.orElse(matchSqlKeyword(stmt, afterRevoke.value, "ALL"), () =>
			matchSqlKeyword(stmt, afterRevoke.value, "EXECUTE")
		)
		const afterOn = Option.flatMap(afterPriv, (n) => matchSqlKeyword(stmt, n, "ON"))
		const afterFn = Option.flatMap(afterOn, (n) => matchSqlKeyword(stmt, n, "FUNCTION"))
		if (Option.isNone(afterFn)) {
			return false
		}
		const qual = readPgQualIdent(stmt, afterFn.value)
		return qual.kind !== "none" && qual.schema === fnSchema && qual.name === fnName
	}
	const afterGrant = matchSqlKeyword(stmt, 0, "GRANT")
	if (Option.isSome(afterGrant)) {
		const afterExec = matchSqlKeyword(stmt, afterGrant.value, "EXECUTE")
		const afterOn = Option.flatMap(afterExec, (n) => matchSqlKeyword(stmt, n, "ON"))
		const afterFn = Option.flatMap(afterOn, (n) => matchSqlKeyword(stmt, n, "FUNCTION"))
		if (Option.isNone(afterFn)) {
			return false
		}
		const qual = readPgQualIdent(stmt, afterFn.value)
		return qual.kind !== "none" && qual.schema === fnSchema && qual.name === fnName
	}
	return false
}

const parseFunctionBlock = (
	stmts: ReadonlyArray<string>
):
	| Extract<ParsedPreFinalDdl, { readonly kind: "createOrReplace" | "createFunction" }>
	| { readonly kind: "other" } => {
	const first = stmts[0] ?? ""
	const rest = Arr.drop(stmts, 1)
	const afterCreate = matchSqlKeyword(first, 0, "CREATE")
	if (Option.isNone(afterCreate)) {
		return { kind: "other" }
	}
	const afterOr = matchSqlKeyword(first, afterCreate.value, "OR")
	const afterReplace = Option.flatMap(afterOr, (n) => matchSqlKeyword(first, n, "REPLACE"))
	if (Option.isSome(afterReplace)) {
		const afterFn = matchSqlKeyword(first, afterReplace.value, "FUNCTION")
		if (Option.isNone(afterFn)) {
			return { kind: "other" }
		}
		const qual = readPgQualIdent(first, afterFn.value)
		if (
			qual.kind === "none" ||
			!Arr.every(rest, (s) => isFunctionGrantOrRevokeFor(s, qual.schema, qual.name))
		) {
			return { kind: "other" }
		}
		return { kind: "createOrReplace" }
	}
	const afterFn = matchSqlKeyword(first, afterCreate.value, "FUNCTION")
	if (Option.isNone(afterFn)) {
		return { kind: "other" }
	}
	const qual = readPgQualIdent(first, afterFn.value)
	if (
		qual.kind === "none" ||
		!Arr.every(rest, (s) => isFunctionGrantOrRevokeFor(s, qual.schema, qual.name))
	) {
		return { kind: "other" }
	}
	return { kind: "createFunction", fnSchema: qual.schema, fnName: qual.name }
}

type PgIdentListRead = { readonly kind: "list"; readonly next: number } | { readonly kind: "none" }

const readPgIdentList = (text: string, start: number): PgIdentListRead => {
	const openAt = skipSqlLeading(text, start)
	if (text[openAt] !== "(") {
		return { kind: "none" }
	}
	let cursor = openAt + 1
	for (;;) {
		const col = readPgIdent(text, cursor)
		if (col.kind === "none") {
			return { kind: "none" }
		}
		const sepAt = skipSqlLeading(text, col.next)
		const sep = text[sepAt]
		if (sep === ")") {
			return { kind: "list", next: sepAt + 1 }
		}
		if (sep === ",") {
			cursor = sepAt + 1
			continue
		}
		return { kind: "none" }
	}
}

const parseCreateTableHead = (stmt: string): PgQualRead => {
	const afterCreate = matchSqlKeyword(stmt, 0, "CREATE")
	if (Option.isNone(afterCreate)) {
		return { kind: "none" }
	}
	let cursor = afterCreate.value
	const afterUnlogged = matchSqlKeyword(stmt, cursor, "UNLOGGED")
	if (Option.isSome(afterUnlogged)) {
		cursor = afterUnlogged.value
	}
	const afterTable = matchSqlKeyword(stmt, cursor, "TABLE")
	if (Option.isNone(afterTable)) {
		return { kind: "none" }
	}
	return readPgQualIdent(stmt, afterTable.value)
}

type PgInsertSelectRead =
	| {
			readonly kind: "insertSelect"
			readonly schema: string
			readonly name: string
			readonly queryStart: number
	  }
	| { readonly kind: "none" }

const parseInsertSelectHead = (stmt: string): PgInsertSelectRead => {
	const afterInsert = matchSqlKeyword(stmt, 0, "INSERT")
	const afterInto = Option.flatMap(afterInsert, (n) => matchSqlKeyword(stmt, n, "INTO"))
	if (Option.isNone(afterInto)) {
		return { kind: "none" }
	}
	const tblQual = readPgQualIdent(stmt, afterInto.value)
	if (tblQual.kind === "none") {
		return { kind: "none" }
	}
	const cols = readPgIdentList(stmt, tblQual.next)
	if (cols.kind === "none") {
		return { kind: "none" }
	}
	const afterQuery = Option.orElse(matchSqlKeyword(stmt, cols.next, "SELECT"), () =>
		matchSqlKeyword(stmt, cols.next, "WITH")
	)
	if (Option.isNone(afterQuery)) {
		return { kind: "none" }
	}
	return {
		kind: "insertSelect",
		schema: tblQual.schema,
		name: tblQual.name,
		queryStart: afterQuery.value
	}
}

const endsWithSqlKeywords = (
	text: string,
	start: number,
	keywords: ReadonlyArray<string>
): boolean => {
	let end = text.length
	while (end > start && isSqlSpace(text[end - 1] ?? "")) {
		end -= 1
	}
	if (end > start && text[end - 1] === ";") {
		end -= 1
		while (end > start && isSqlSpace(text[end - 1] ?? "")) {
			end -= 1
		}
	}
	for (let idx = keywords.length - 1; idx >= 0; idx -= 1) {
		const kw = keywords[idx] ?? ""
		const kwStart = end - kw.length
		if (kwStart < start || Str.toUpperCase(Str.slice(kwStart, end)(text)) !== kw) {
			return false
		}
		if (kwStart === start) {
			return idx === 0
		}
		const before = text[kwStart - 1] ?? ""
		if (idx > 0) {
			if (!isSqlSpace(before)) {
				return false
			}
			end = kwStart - 1
			while (end > start && isSqlSpace(text[end - 1] ?? "")) {
				end -= 1
			}
		} else {
			return !isPgIdentChar(before)
		}
	}
	return true
}

const parseFilledTableBlock = (
	stmts: ReadonlyArray<string>
): Extract<ParsedPreFinalDdl, { readonly kind: "createTable" }> | { readonly kind: "other" } => {
	if (stmts.length !== 2) {
		return { kind: "other" }
	}
	const tblQual = parseCreateTableHead(stmts[0] ?? "")
	if (tblQual.kind === "none") {
		return { kind: "other" }
	}
	const ins = parseInsertSelectHead(stmts[1] ?? "")
	if (ins.kind === "none" || ins.schema !== tblQual.schema || ins.name !== tblQual.name) {
		return { kind: "other" }
	}
	return { kind: "createTable", tableSchema: tblQual.schema, tableName: tblQual.name }
}

const parseAlterRoleTarget = (stmt: string): PgIdentRead => {
	const afterAlter = matchSqlKeyword(stmt, 0, "ALTER")
	const afterRole = Option.flatMap(afterAlter, (n) => matchSqlKeyword(stmt, n, "ROLE"))
	if (Option.isNone(afterRole)) {
		return { kind: "none" }
	}
	const roleIdent = readPgIdent(stmt, afterRole.value)
	if (roleIdent.kind === "none" || isSingleStatementEnd(stmt, roleIdent.next)) {
		return { kind: "none" }
	}
	if (Option.isSome(matchSqlKeyword(stmt, roleIdent.next, "RENAME"))) {
		return { kind: "none" }
	}
	return roleIdent
}

const isAlterRoleBlock = (stmts: ReadonlyArray<string>): boolean => {
	const first = stmts[0]
	if (first === undefined) {
		return false
	}
	const target = parseAlterRoleTarget(first)
	if (target.kind === "none") {
		return false
	}
	return Arr.every(Arr.drop(stmts, 1), (s) => {
		const next = parseAlterRoleTarget(s)
		return next.kind !== "none" && next.name === target.name
	})
}

const parseCreateRoleBlock = (
	stmts: ReadonlyArray<string>
): Extract<ParsedPreFinalDdl, { readonly kind: "createRole" }> | { readonly kind: "other" } => {
	const first = stmts[0] ?? ""
	const afterCreate = matchSqlKeyword(first, 0, "CREATE")
	const afterRole = Option.flatMap(afterCreate, (n) => matchSqlKeyword(first, n, "ROLE"))
	if (Option.isNone(afterRole)) {
		return { kind: "other" }
	}
	const roleIdent = readPgIdent(first, afterRole.value)
	if (roleIdent.kind === "none") {
		return { kind: "other" }
	}
	const restOk = Arr.every(Arr.drop(stmts, 1), (s) => {
		const target = parseAlterRoleTarget(s)
		return (
			target.kind !== "none" &&
			target.name === roleIdent.name &&
			Option.isSome(matchSqlKeyword(s, target.next, "SET"))
		)
	})
	return restOk ? { kind: "createRole", roleName: roleIdent.name } : { kind: "other" }
}

const parseGuardedFirstTxBlock = (
	stmts: ReadonlyArray<string>
):
	| Extract<ParsedPreFinalDdl, { readonly kind: "guardedFirstTxBlock" }>
	| { readonly kind: "other" } => {
	if (stmts.length < 2 || !isEmptyGuardDoStmt(stmts[0] ?? "")) {
		return { kind: "other" }
	}
	const clearedTables: Array<Readonly<{ readonly schema: string; readonly name: string }>> = []
	for (let idx = 1; idx < stmts.length; idx += 1) {
		const s = stmts[idx] ?? ""
		const del = parseDeleteFromTable(s)
		if (del !== null) {
			clearedTables.push(del)
			continue
		}
		const afterAlter = matchSqlKeyword(s, 0, "ALTER")
		const isAlterTableOrDomain =
			afterAlter.pipe(
				Option.flatMap((n) => matchSqlKeyword(s, n, "TABLE")),
				Option.isSome
			) ||
			afterAlter.pipe(
				Option.flatMap((n) => matchSqlKeyword(s, n, "DOMAIN")),
				Option.isSome
			)
		if (!isAlterTableOrDomain) {
			return { kind: "other" }
		}
	}
	return { kind: "guardedFirstTxBlock", clearedTables }
}

const endsWithNotValidSemicolon = (sql: string, start: number): boolean => {
	let end = sql.length
	while (end > start && isSqlSpace(sql[end - 1] ?? "")) {
		end -= 1
	}
	if (end > start && sql[end - 1] === ";") {
		end -= 1
		while (end > start && isSqlSpace(sql[end - 1] ?? "")) {
			end -= 1
		}
	}
	const tail = Str.toUpperCase(Str.slice(start, end)(sql))
	return Str.endsWith(" NOT VALID")(tail)
}

const isSingleStatementEnd = (sql: string, cursor: number): boolean => {
	let endAt = skipSqlLeading(sql, cursor)
	if (sql[endAt] === ";") {
		endAt = skipSqlLeading(sql, endAt + 1)
	}
	return endAt === sql.length
}

/**
 * Extracts structured metadata from pre-final transactional DDL files so an online migration retry after a failed
 * `VALIDATE CONSTRAINT` or interrupted online migration resumes idempotently and verifies exact catalog definitions
 * (failing closed `Diverged` on any mismatch).
 */
export const parsePreFinalDdl = (sql: string): ParsedPreFinalDdl => {
	const stmts = splitSqlStatements(sql)
	if (stmts.length === 0) {
		return { kind: "other" }
	}
	if (isAlterRoleBlock(stmts)) {
		return { kind: "createOrReplace" }
	}
	if (stmts.length > 1) {
		if (Arr.every(stmts, isInstallExtensionStmt)) {
			return { kind: "installExtensions" }
		}
		const acting = parseActingForBlock(stmts)
		if (acting.kind !== "other") {
			return acting
		}
		const fnBlock = parseFunctionBlock(stmts)
		if (fnBlock.kind !== "other") {
			return fnBlock
		}
		const filledTable = parseFilledTableBlock(stmts)
		if (filledTable.kind !== "other") {
			return filledTable
		}
		const roleBlock = parseCreateRoleBlock(stmts)
		if (roleBlock.kind !== "other") {
			return roleBlock
		}
		return parseGuardedFirstTxBlock(stmts)
	}
	const stmt = stmts[0] ?? ""
	if (isInstallExtensionStmt(stmt)) {
		return { kind: "installExtensions" }
	}
	if (isGrantOrRevokeStmt(stmt)) {
		const revokeTbl = parseRevokeOnTable(stmt)
		return revokeTbl.kind === "qual"
			? { kind: "revokeOnTable", tableSchema: revokeTbl.schema, tableName: revokeTbl.name }
			: { kind: "grantOrRevoke" }
	}
	if (isReadOnlyCheckLawStmt(stmt)) {
		return { kind: "idempotentLawCheck" }
	}
	const delTbl = parseDeleteFromTable(stmt)
	if (delTbl !== null) {
		return { kind: "clearStoredTable", tableSchema: delTbl.schema, tableName: delTbl.name }
	}
	const ins = parseInsertSelectHead(stmt)
	if (ins.kind !== "none") {
		return endsWithSqlKeywords(stmt, ins.queryStart, ["ON", "CONFLICT", "DO", "NOTHING"])
			? { kind: "createOrReplace" }
			: { kind: "other" }
	}

	const afterCreate = matchSqlKeyword(stmt, 0, "CREATE")
	if (Option.isSome(afterCreate)) {
		const afterOr = matchSqlKeyword(stmt, afterCreate.value, "OR")
		const afterReplace = Option.flatMap(afterOr, (n) => matchSqlKeyword(stmt, n, "REPLACE"))
		if (Option.isSome(afterReplace)) {
			if (
				Option.isSome(matchSqlKeyword(stmt, afterReplace.value, "FUNCTION")) ||
				Option.isSome(matchSqlKeyword(stmt, afterReplace.value, "VIEW"))
			) {
				return { kind: "createOrReplace" }
			}
			return { kind: "other" }
		}
		const afterFn = matchSqlKeyword(stmt, afterCreate.value, "FUNCTION")
		if (Option.isSome(afterFn)) {
			const fnQual = readPgQualIdent(stmt, afterFn.value)
			if (fnQual.kind !== "none") {
				return { kind: "createFunction", fnSchema: fnQual.schema, fnName: fnQual.name }
			}
			return { kind: "other" }
		}
		const afterView = matchSqlKeyword(stmt, afterCreate.value, "VIEW")
		if (Option.isSome(afterView)) {
			const viewQual = readPgQualIdent(stmt, afterView.value)
			if (viewQual.kind !== "none") {
				return { kind: "createView", viewSchema: viewQual.schema, viewName: viewQual.name }
			}
			return { kind: "other" }
		}
		const afterDomain = matchSqlKeyword(stmt, afterCreate.value, "DOMAIN")
		if (Option.isSome(afterDomain)) {
			const domQual = readPgQualIdent(stmt, afterDomain.value)
			if (domQual.kind === "none") {
				return { kind: "other" }
			}
			const afterAs = matchSqlKeyword(stmt, domQual.next, "AS")
			if (Option.isNone(afterAs)) {
				return { kind: "other" }
			}
			const asClause = Str.trim(Str.slice(afterAs.value)(stmt))
			if (asClause === "") {
				return { kind: "other" }
			}
			return {
				kind: "createDomain",
				domainSchema: domQual.schema,
				domainName: domQual.name,
				asClause
			}
		}
		const afterType = matchSqlKeyword(stmt, afterCreate.value, "TYPE")
		if (Option.isSome(afterType)) {
			const typeQual = readPgQualIdent(stmt, afterType.value)
			if (typeQual.kind === "none") {
				return { kind: "other" }
			}
			const afterAs = matchSqlKeyword(stmt, typeQual.next, "AS")
			if (Option.isNone(afterAs)) {
				return { kind: "other" }
			}
			const asClause = Str.trim(Str.slice(afterAs.value)(stmt))
			if (!Str.startsWith("(")(asClause) || !Str.endsWith(")")(asClause)) {
				return { kind: "other" }
			}
			return {
				kind: "createCompositeType",
				typeSchema: typeQual.schema,
				typeName: typeQual.name,
				asClause
			}
		}
		const afterSchema = matchSqlKeyword(stmt, afterCreate.value, "SCHEMA")
		if (Option.isSome(afterSchema)) {
			let cur = afterSchema.value
			const afterIf = matchSqlKeyword(stmt, cur, "IF")
			if (Option.isSome(afterIf)) {
				const afterNot = matchSqlKeyword(stmt, afterIf.value, "NOT")
				const afterExists = Option.flatMap(afterNot, (n) => matchSqlKeyword(stmt, n, "EXISTS"))
				if (Option.isNone(afterExists)) {
					return { kind: "other" }
				}
				cur = afterExists.value
			}
			const nm = readPgIdent(stmt, cur)
			if (nm.kind !== "none" && isSingleStatementEnd(stmt, nm.next)) {
				return { kind: "createSchema", schemaName: nm.name }
			}
			return { kind: "other" }
		}
		const afterRole = matchSqlKeyword(stmt, afterCreate.value, "ROLE")
		if (Option.isSome(afterRole)) {
			const nm = readPgIdent(stmt, afterRole.value)
			if (nm.kind !== "none") {
				return { kind: "createRole", roleName: nm.name }
			}
			return { kind: "other" }
		}
		const afterUnlogged = matchSqlKeyword(stmt, afterCreate.value, "UNLOGGED")
		if (Option.isSome(afterUnlogged)) {
			const afterTable = matchSqlKeyword(stmt, afterUnlogged.value, "TABLE")
			if (Option.isSome(afterTable)) {
				const tblQual = readPgQualIdent(stmt, afterTable.value)
				if (tblQual.kind !== "none") {
					return { kind: "createTable", tableSchema: tblQual.schema, tableName: tblQual.name }
				}
			}
			return { kind: "other" }
		}
		const afterTable = matchSqlKeyword(stmt, afterCreate.value, "TABLE")
		if (Option.isSome(afterTable)) {
			const tblQual = readPgQualIdent(stmt, afterTable.value)
			if (tblQual.kind !== "none") {
				return { kind: "createTable", tableSchema: tblQual.schema, tableName: tblQual.name }
			}
			return { kind: "other" }
		}
		let idxCur = afterCreate.value
		const afterUnique = matchSqlKeyword(stmt, idxCur, "UNIQUE")
		if (Option.isSome(afterUnique)) {
			idxCur = afterUnique.value
		}
		const afterIndex = matchSqlKeyword(stmt, idxCur, "INDEX")
		if (Option.isSome(afterIndex)) {
			if (Option.isSome(matchSqlKeyword(stmt, afterIndex.value, "CONCURRENTLY"))) {
				return { kind: "other" }
			}
			const idxName = readPgIdent(stmt, afterIndex.value)
			if (idxName.kind === "none") {
				return { kind: "other" }
			}
			const afterOn = matchSqlKeyword(stmt, idxName.next, "ON")
			if (Option.isNone(afterOn)) {
				return { kind: "other" }
			}
			let tblCur = afterOn.value
			const afterOnly = matchSqlKeyword(stmt, tblCur, "ONLY")
			if (Option.isSome(afterOnly)) {
				tblCur = afterOnly.value
			}
			const tblQual = readPgQualIdent(stmt, tblCur)
			if (tblQual.kind !== "none") {
				return {
					kind: "createIndex",
					tableSchema: tblQual.schema,
					tableName: tblQual.name,
					indexName: idxName.name
				}
			}
			return { kind: "other" }
		}
		const afterPolicy = matchSqlKeyword(stmt, afterCreate.value, "POLICY")
		if (Option.isSome(afterPolicy)) {
			const polName = readPgIdent(stmt, afterPolicy.value)
			const afterOn =
				polName.kind !== "none" ? matchSqlKeyword(stmt, polName.next, "ON") : Option.none()
			const tblQual = Option.isSome(afterOn)
				? readPgQualIdent(stmt, afterOn.value)
				: ({ kind: "none" } as const)
			if (polName.kind !== "none" && tblQual.kind !== "none") {
				return {
					kind: "createPolicy",
					tableSchema: tblQual.schema,
					tableName: tblQual.name,
					policyName: polName.name
				}
			}
			return { kind: "other" }
		}
		return { kind: "other" }
	}

	const afterDropTop = matchSqlKeyword(stmt, 0, "DROP")
	if (Option.isSome(afterDropTop)) {
		const afterPolicy = matchSqlKeyword(stmt, afterDropTop.value, "POLICY")
		if (Option.isSome(afterPolicy)) {
			const polName = readPgIdent(stmt, afterPolicy.value)
			const afterOn =
				polName.kind !== "none" ? matchSqlKeyword(stmt, polName.next, "ON") : Option.none()
			const tblQual = Option.isSome(afterOn)
				? readPgQualIdent(stmt, afterOn.value)
				: ({ kind: "none" } as const)
			if (
				polName.kind !== "none" &&
				tblQual.kind !== "none" &&
				isSingleStatementEnd(stmt, tblQual.next)
			) {
				return {
					kind: "dropPolicy",
					tableSchema: tblQual.schema,
					tableName: tblQual.name,
					policyName: polName.name
				}
			}
			return { kind: "other" }
		}
		const afterTable = matchSqlKeyword(stmt, afterDropTop.value, "TABLE")
		if (Option.isSome(afterTable)) {
			const tblQual = readPgQualIdent(stmt, afterTable.value)
			if (tblQual.kind !== "none" && isSingleStatementEnd(stmt, tblQual.next)) {
				return { kind: "dropTable", tableSchema: tblQual.schema, tableName: tblQual.name }
			}
			return { kind: "other" }
		}
		const afterDomain = matchSqlKeyword(stmt, afterDropTop.value, "DOMAIN")
		if (Option.isSome(afterDomain)) {
			const domQual = readPgQualIdent(stmt, afterDomain.value)
			if (domQual.kind !== "none" && isSingleStatementEnd(stmt, domQual.next)) {
				return { kind: "dropDomain", domainSchema: domQual.schema, domainName: domQual.name }
			}
			return { kind: "other" }
		}
		const afterType = matchSqlKeyword(stmt, afterDropTop.value, "TYPE")
		if (Option.isSome(afterType)) {
			const typeQual = readPgQualIdent(stmt, afterType.value)
			if (typeQual.kind !== "none" && isSingleStatementEnd(stmt, typeQual.next)) {
				return { kind: "dropType", typeSchema: typeQual.schema, typeName: typeQual.name }
			}
			return { kind: "other" }
		}
		const afterView = matchSqlKeyword(stmt, afterDropTop.value, "VIEW")
		if (Option.isSome(afterView)) {
			const viewQual = readPgQualIdent(stmt, afterView.value)
			if (viewQual.kind !== "none" && isSingleStatementEnd(stmt, viewQual.next)) {
				return { kind: "dropView", viewSchema: viewQual.schema, viewName: viewQual.name }
			}
			return { kind: "other" }
		}
		const afterFn = matchSqlKeyword(stmt, afterDropTop.value, "FUNCTION")
		if (Option.isSome(afterFn)) {
			const signature = Str.trim(Str.slice(afterFn.value)(stmt))
			if (signature !== "") {
				return { kind: "dropFunction", signature }
			}
		}
		return { kind: "other" }
	}

	const afterAlter = matchSqlKeyword(sql, 0, "ALTER")
	if (Option.isNone(afterAlter)) {
		return { kind: "other" }
	}
	const afterPolicy = matchSqlKeyword(sql, afterAlter.value, "POLICY")
	if (Option.isSome(afterPolicy)) {
		const polName = readPgIdent(sql, afterPolicy.value)
		const afterOn =
			polName.kind !== "none" ? matchSqlKeyword(sql, polName.next, "ON") : Option.none()
		const tblQual = Option.isSome(afterOn)
			? readPgQualIdent(sql, afterOn.value)
			: ({ kind: "none" } as const)
		if (
			polName.kind !== "none" &&
			tblQual.kind !== "none" &&
			(Option.isSome(matchSqlKeyword(sql, tblQual.next, "TO")) ||
				Option.isSome(matchSqlKeyword(sql, tblQual.next, "USING")) ||
				Option.isSome(matchSqlKeyword(sql, tblQual.next, "WITH")))
		) {
			return { kind: "createOrReplace" }
		}
		return { kind: "other" }
	}
	const afterDomain = matchSqlKeyword(sql, afterAlter.value, "DOMAIN")
	if (Option.isSome(afterDomain)) {
		const domQual = readPgQualIdent(sql, afterDomain.value)
		if (domQual.kind === "none") {
			return { kind: "other" }
		}
		const afterAdd = matchSqlKeyword(sql, domQual.next, "ADD")
		if (Option.isSome(afterAdd)) {
			const afterCon = matchSqlKeyword(sql, afterAdd.value, "CONSTRAINT")
			const con = Option.isSome(afterCon)
				? readPgIdent(sql, afterCon.value)
				: { kind: "none" as const }
			if (con.kind !== "none") {
				const afterCheck = matchSqlKeyword(sql, con.next, "CHECK")
				if (Option.isSome(afterCheck)) {
					return {
						kind: endsWithNotValidSemicolon(sql, afterCheck.value)
							? "addDomainCheckNotValid"
							: "addDomainCheckValidated",
						domainSchema: domQual.schema,
						domainName: domQual.name,
						constraintName: con.name
					}
				}
			}
		}
		const afterDrop = matchSqlKeyword(sql, domQual.next, "DROP")
		if (Option.isSome(afterDrop)) {
			const afterCon = matchSqlKeyword(sql, afterDrop.value, "CONSTRAINT")
			const con = Option.isSome(afterCon)
				? readPgIdent(sql, afterCon.value)
				: { kind: "none" as const }
			if (con.kind !== "none" && isSingleStatementEnd(sql, con.next)) {
				return {
					kind: "dropDomainConstraint",
					domainSchema: domQual.schema,
					domainName: domQual.name,
					constraintName: con.name
				}
			}
		}
		const afterVal = matchSqlKeyword(sql, domQual.next, "VALIDATE")
		if (Option.isSome(afterVal)) {
			const afterCon = matchSqlKeyword(sql, afterVal.value, "CONSTRAINT")
			const con = Option.isSome(afterCon)
				? readPgIdent(sql, afterCon.value)
				: { kind: "none" as const }
			if (con.kind !== "none" && isSingleStatementEnd(sql, con.next)) {
				return {
					kind: "validateDomainConstraint",
					domainSchema: domQual.schema,
					domainName: domQual.name,
					constraintName: con.name
				}
			}
		}
		return { kind: "other" }
	}
	const afterTable = matchSqlKeyword(sql, afterAlter.value, "TABLE")
	if (Option.isNone(afterTable)) {
		return { kind: "other" }
	}
	let cursor = afterTable.value
	const afterOnly = matchSqlKeyword(sql, cursor, "ONLY")
	if (Option.isSome(afterOnly)) {
		cursor = afterOnly.value
	}
	const tblQual = readPgQualIdent(sql, cursor)
	if (tblQual.kind === "none") {
		return { kind: "other" }
	}
	const afterEnable = matchSqlKeyword(sql, tblQual.next, "ENABLE")
	const afterDisable = Option.isNone(afterEnable)
		? matchSqlKeyword(sql, tblQual.next, "DISABLE")
		: Option.none()
	const afterRlsVerb = Option.isSome(afterEnable) ? afterEnable : afterDisable
	if (Option.isSome(afterRlsVerb)) {
		const afterRow = matchSqlKeyword(sql, afterRlsVerb.value, "ROW")
		const afterLevel = Option.flatMap(afterRow, (n) => matchSqlKeyword(sql, n, "LEVEL"))
		const afterSec = Option.flatMap(afterLevel, (n) => matchSqlKeyword(sql, n, "SECURITY"))
		if (Option.isSome(afterSec) && isSingleStatementEnd(sql, afterSec.value)) {
			return {
				kind: "alterTableRls",
				tableSchema: tblQual.schema,
				tableName: tblQual.name,
				enabled: Option.isSome(afterEnable)
			}
		}
	}
	const afterAlterCol = matchSqlKeyword(sql, tblQual.next, "ALTER")
	if (Option.isSome(afterAlterCol)) {
		const afterCol = matchSqlKeyword(sql, afterAlterCol.value, "COLUMN")
		const col = Option.isSome(afterCol)
			? readPgIdent(sql, afterCol.value)
			: ({ kind: "none" } as const)
		const afterDropDef =
			col.kind !== "none" ? matchSqlKeyword(sql, col.next, "DROP") : Option.none()
		const afterDef = Option.flatMap(afterDropDef, (n) => matchSqlKeyword(sql, n, "DEFAULT"))
		if (
			col.kind !== "none" &&
			Option.isSome(afterDef) &&
			isSingleStatementEnd(sql, afterDef.value)
		) {
			return {
				kind: "alterColumnDropDefault",
				tableSchema: tblQual.schema,
				tableName: tblQual.name,
				columnName: col.name
			}
		}
	}
	const afterValidate = matchSqlKeyword(sql, tblQual.next, "VALIDATE")
	if (Option.isSome(afterValidate)) {
		const afterCon = matchSqlKeyword(sql, afterValidate.value, "CONSTRAINT")
		const con = Option.isSome(afterCon)
			? readPgIdent(sql, afterCon.value)
			: ({ kind: "none" } as const)
		if (con.kind !== "none" && isSingleStatementEnd(sql, con.next)) {
			return {
				kind: "validateTableConstraint",
				tableSchema: tblQual.schema,
				tableName: tblQual.name,
				constraintName: con.name
			}
		}
	}
	const afterAdd = matchSqlKeyword(sql, tblQual.next, "ADD")
	if (Option.isSome(afterAdd)) {
		const afterCol = matchSqlKeyword(sql, afterAdd.value, "COLUMN")
		if (Option.isSome(afterCol)) {
			const col = readPgIdent(sql, afterCol.value)
			if (col.kind !== "none") {
				return {
					kind: "addColumn",
					tableSchema: tblQual.schema,
					tableName: tblQual.name,
					columnName: col.name
				}
			}
		}
		const afterCon = matchSqlKeyword(sql, afterAdd.value, "CONSTRAINT")
		if (Option.isSome(afterCon)) {
			const con = readPgIdent(sql, afterCon.value)
			if (con.kind !== "none") {
				const afterCheck = matchSqlKeyword(sql, con.next, "CHECK")
				if (Option.isSome(afterCheck) && endsWithNotValidSemicolon(sql, afterCheck.value)) {
					return {
						kind: "addCheckNotValid",
						tableSchema: tblQual.schema,
						tableName: tblQual.name,
						constraintName: con.name
					}
				}
				const afterNot = matchSqlKeyword(sql, con.next, "NOT")
				const afterNull = Option.flatMap(afterNot, (n) => matchSqlKeyword(sql, n, "NULL"))
				if (Option.isSome(afterNull)) {
					const col = readPgIdent(sql, afterNull.value)
					const afterNotValidNot =
						col.kind !== "none" ? matchSqlKeyword(sql, col.next, "NOT") : Option.none()
					const afterValid = Option.flatMap(afterNotValidNot, (n) =>
						matchSqlKeyword(sql, n, "VALID")
					)
					if (Option.isSome(afterValid) && isSingleStatementEnd(sql, afterValid.value)) {
						return {
							kind: "addNotNullNotValid",
							tableSchema: tblQual.schema,
							tableName: tblQual.name,
							constraintName: con.name
						}
					}
				}
				const afterUnique = matchSqlKeyword(sql, con.next, "UNIQUE")
				const afterUsing = Option.flatMap(afterUnique, (n) => matchSqlKeyword(sql, n, "USING"))
				const afterIndex = Option.flatMap(afterUsing, (n) => matchSqlKeyword(sql, n, "INDEX"))
				if (Option.isSome(afterIndex)) {
					const idx = readPgIdent(sql, afterIndex.value)
					if (idx.kind !== "none" && isSingleStatementEnd(sql, idx.next)) {
						return {
							kind: "addUniqueUsingIndex",
							tableSchema: tblQual.schema,
							tableName: tblQual.name,
							constraintName: con.name
						}
					}
				}
				const fkValid = parseAddForeignKeyValid(stmt)
				if (fkValid.kind !== "other") {
					return fkValid
				}
			}
		}
		return { kind: "other" }
	}
	const afterDrop = matchSqlKeyword(sql, tblQual.next, "DROP")
	if (Option.isSome(afterDrop)) {
		const afterCol = matchSqlKeyword(sql, afterDrop.value, "COLUMN")
		if (Option.isSome(afterCol)) {
			const col = readPgIdent(sql, afterCol.value)
			if (col.kind !== "none" && isSingleStatementEnd(sql, col.next)) {
				return {
					kind: "dropColumn",
					tableSchema: tblQual.schema,
					tableName: tblQual.name,
					columnName: col.name
				}
			}
		}
		const afterCon = matchSqlKeyword(sql, afterDrop.value, "CONSTRAINT")
		if (Option.isSome(afterCon)) {
			const con = readPgIdent(sql, afterCon.value)
			if (con.kind !== "none" && isSingleStatementEnd(sql, con.next)) {
				return {
					kind: "dropTableConstraint",
					tableSchema: tblQual.schema,
					tableName: tblQual.name,
					constraintName: con.name
				}
			}
		}
	}
	return { kind: "other" }
}

/** One execution unit of a multi-transaction or online migration folder. */
export type OnlineSegment<F extends { readonly text: string } = FolderFile> =
	| { readonly kind: "tx"; readonly files: Arr.NonEmptyReadonlyArray<F> }
	| { readonly kind: "noTx"; readonly file: F }

/**
 * Splits a folder's SQL files into pre-final segments (short transactional runs separated by `-- grizzle: new-transaction`
 * and standalone `-- grizzle: no-transaction` statements executed in file order) and the trailing transactional files
 * that commit atomically with history.
 */
export const partitionOnlineFiles = <F extends { readonly text: string }>(
	files: ReadonlyArray<F>
): Readonly<{
	readonly preSegments: ReadonlyArray<OnlineSegment<F>>
	readonly finalTxFiles: ReadonlyArray<F>
}> => {
	const segments: Array<OnlineSegment<F>> = []
	let pendingTx: Array<F> = []
	const flushTx = (): void => {
		if (Arr.isReadonlyArrayNonEmpty(pendingTx)) {
			segments.push({ kind: "tx", files: pendingTx })
			pendingTx = []
		}
	}
	for (const file of files) {
		if (isNoTransactionFile(file)) {
			flushTx()
			segments.push({ kind: "noTx", file })
		} else if (isNewTransactionFile(file)) {
			flushTx()
			pendingTx.push(file)
		} else {
			pendingTx.push(file)
		}
	}
	flushTx()
	const tail = Arr.last(segments)
	if (Option.isSome(tail) && tail.value.kind === "tx") {
		return {
			preSegments: Arr.dropRight(segments, 1),
			finalTxFiles: tail.value.files
		}
	}
	return { preSegments: segments, finalTxFiles: [] }
}

/** Extracts every schema-qualified table checked by an `empty-table reshape refused` (`GZ010`) guard block. */
export const emptyGuardTablesInSql = (
	sql: string
): ReadonlyArray<Readonly<{ readonly schema: string; readonly name: string }>> => {
	if (!Str.includes("empty-table reshape refused")(sql)) {
		return []
	}
	const out: Array<Readonly<{ readonly schema: string; readonly name: string }>> = []
	const marker = "SELECT 1 FROM "
	let pos = 0
	while (pos < sql.length) {
		const idx = Str.indexOf(marker)(Str.slice(pos)(sql))
		if (Option.isNone(idx)) {
			break
		}
		const after = pos + idx.value + marker.length
		const qual = readPgQualIdent(sql, after)
		if (qual.kind !== "none") {
			out.push({ schema: qual.schema, name: qual.name })
			pos = qual.next
		} else {
			pos = after
		}
	}
	return out
}

const validatedDomainCheckAfterCommit =
	"a domain CHECK added validated (it fails 23514 on a stored row outside it) cannot be scheduled after a prior pre-final commit"

/**
 * Verifies that any multi-transaction / online migration folder (`-- grizzle: no-transaction` or
 * `-- grizzle: new-transaction`) is provably resumable: every pre-final transactional file is recognized by
 * `parseAddForeignKeyNotValid` or `parsePreFinalDdl`, every `-- grizzle: no-transaction` file is a valid concurrent
 * index create/drop, and no live-data guard (an uncleared `GZ010` empty-table guard; a domain CHECK added validated,
 * which fails 23514 on a stored row outside it) is scheduled after a pre-final commit.
 */
export const verifyOnlineFolderResumable = (
	folderPath: string,
	files: ReadonlyArray<Readonly<{ readonly file: string; readonly text: string }>>
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const isOnline = Arr.some(
			files,
			(f) =>
				Str.startsWith(noTransactionHeader)(f.text) || Str.startsWith(newTransactionHeader)(f.text)
		)
		if (!isOnline) {
			return
		}
		const { preSegments, finalTxFiles } = partitionOnlineFiles(files)
		const cleared = new Set<string>()
		for (let segIdx = 0; segIdx < preSegments.length; segIdx += 1) {
			const segment = preSegments[segIdx]
			if (segment === undefined) {
				continue
			}
			if (segment.kind === "noTx") {
				const parsed = parseConcurrentIndexCreate(segment.file.text)
				if (parsed.kind !== "createIndexConcurrently" && parsed.kind !== "dropIndexConcurrently") {
					return yield* cliError(
						new OnlineFolderUnresumable({
							at: `${folderPath}/${segment.file.file}`,
							detail:
								"a -- grizzle: no-transaction file must be a single CREATE/DROP INDEX CONCURRENTLY statement"
						})
					)
				}
				continue
			}
			for (const x of segment.files) {
				if (parseAddForeignKeyNotValid(x.text).kind === "addForeignKeyNotValid") {
					continue
				}
				const d = parsePreFinalDdl(x.text)
				if (d.kind === "other") {
					return yield* cliError(
						new OnlineFolderUnresumable({
							at: `${folderPath}/${x.file}`,
							detail:
								"pre-final online migration statement is not in the proven-resumable DDL set; retrying after a failure could leave the folder half-applied"
						})
					)
				}
				if (d.kind === "guardedFirstTxBlock") {
					if (segIdx > 0) {
						return yield* cliError(
							new OnlineFolderUnresumable({
								at: `${folderPath}/${x.file}`,
								detail:
									"a live-data empty-table guard (GZ010) cannot be scheduled after a prior pre-final commit"
							})
						)
					}
					for (const tbl of d.clearedTables) {
						cleared.add(`${tbl.schema}.${tbl.name}`)
					}
				} else if (d.kind === "clearStoredTable") {
					if (segIdx > 0) {
						return yield* cliError(
							new OnlineFolderUnresumable({
								at: `${folderPath}/${x.file}`,
								detail:
									"a stored-table clear (DELETE FROM) cannot be scheduled after a prior pre-final commit"
							})
						)
					}
					cleared.add(`${d.tableSchema}.${d.tableName}`)
				} else if (d.kind === "addDomainCheckValidated" && segIdx > 0) {
					return yield* cliError(
						new OnlineFolderUnresumable({
							at: `${folderPath}/${x.file}`,
							detail: validatedDomainCheckAfterCommit
						})
					)
				}
			}
		}
		if (preSegments.length > 0) {
			for (const x of finalTxFiles) {
				if (
					Str.includes("ALTER DOMAIN")(x.text) &&
					Arr.some(
						splitSqlStatements(x.text),
						(stmt) => parsePreFinalDdl(stmt).kind === "addDomainCheckValidated"
					)
				) {
					return yield* cliError(
						new OnlineFolderUnresumable({
							at: `${folderPath}/${x.file}`,
							detail: validatedDomainCheckAfterCommit
						})
					)
				}
				const guarded = emptyGuardTablesInSql(x.text)
				for (const tbl of guarded) {
					if (!cleared.has(`${tbl.schema}.${tbl.name}`)) {
						return yield* cliError(
							new OnlineFolderUnresumable({
								at: `${folderPath}/${x.file}`,
								detail: `live-data empty-table guard (GZ010) on uncleared table "${tbl.schema}"."${tbl.name}" is scheduled after a pre-final commit`
							})
						)
					}
				}
			}
		}
	})

/** A pending folder containing `-- grizzle: no-transaction` statements that must run outside the single-TX batch. */
interface PendingOnlineFolder {
	readonly root: string
	readonly admin: Admin
	readonly earlier: ReadonlyArray<Folder>
	readonly folder: Folder
}

/** Each installation's folders decided, in order, with what each decision was. */
type Decided = ReadonlyArray<Readonly<{ at: string; decision: Decision }>>

/** A pending parallel crossing folder that requires the 2-TX multi-worker executor outside the single-TX batch. */
interface PendingParallelCrossing {
	readonly root: string
	readonly admin: Admin
	readonly earlier: ReadonlyArray<Folder>
	readonly folder: Folder
}

/**
 * One pass of `decide`: finished every folder, yielded right before a pending parallel crossing folder, or yielded
 * right before a pending folder containing `-- grizzle: no-transaction` statements.
 */
type DecidePass =
	| { readonly kind: "done"; readonly decided: Decided }
	| {
			readonly kind: "crossing"
			readonly decided: Decided
			readonly target: PendingParallelCrossing
	  }
	| {
			readonly kind: "online"
			readonly decided: Decided
			readonly target: PendingOnlineFolder
	  }

const isRetryableLock = (err: CliError): boolean =>
	err.reason._tag === "Busy" || err.reason._tag === "RetirementBusy"

const checkOnlineLeases = (
	db: Connection,
	root: string,
	h: AdminHistory,
	at: string,
	stated: Stated
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const live = yield* statement(db, `${root}: reading the leases`, h.live.text, [])
		const isAdmitted = (login: string, member: string) =>
			Arr.some(stated.accepted, (c) =>
				Arr.some(c.members, (m) => m.login === login && m.member === member)
			)
		const deployments = Arr.dedupe(
			Arr.filterMap(live.rows, ([deployment = "", login = "", member = ""]) =>
				isAdmitted(login, hexOf(member)) ? Result.failVoid : Result.succeed(deployment)
			)
		)
		if (Arr.isReadonlyArrayNonEmpty(deployments)) {
			return yield* cliError(new Leased({ at, deployments }))
		}
	})

const indexStateQuery =
	"SELECT ix.indisvalid, tn.nspname, tc.relname FROM pg_catalog.pg_class ic JOIN pg_catalog.pg_namespace in_ns ON in_ns.oid = ic.relnamespace JOIN pg_catalog.pg_index ix ON ix.indexrelid = ic.oid JOIN pg_catalog.pg_class tc ON tc.oid = ix.indrelid JOIN pg_catalog.pg_namespace tn ON tn.oid = tc.relnamespace WHERE ic.relkind IN ('i', 'I') AND in_ns.nspname = $1 AND ic.relname = $2"

/**
 * Inspects a folder containing `-- grizzle: no-transaction` files inside a normal migration pass: validates it as
 * already applied (contract, all receipts, and final snapshot state), validates all preconditions (predecessor
 * snapshot, CONNECT WITH GRANT OPTION, and active deployment leases) before yielding `"online"`, or refuses
 * `Diverged` / `ConnectNotGrantable` / `Leased` otherwise.
 */
const inspectNoTxFolder = (
	db: Connection,
	root: string,
	h: AdminHistory,
	earlier: ReadonlyArray<Folder>,
	f: Folder,
	last: boolean,
	held: "locked" | "fresh"
): Effect.Effect<"applied" | "online", CliError> =>
	Effect.gen(function* () {
		const { stated } = f
		const at = `migrations/${root}/${f.folder}`
		if (held === "fresh") {
			return yield* cliError(
				new Diverged({
					at,
					detail:
						"the database holds no installation, though the folders before this one are applied"
				})
			)
		}
		const recorded = yield* statement(
			db,
			`${root}: reading the generations`,
			h.generations.text,
			[]
		)
		const folders = Arr.map(recorded.rows, ([, folder = ""]) => folder)
		const gap = Arr.findFirstIndex(recorded.rows, ([, , ordinal = ""], n) => ordinal !== String(n))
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
		yield* holdsStated(db, root, h, at, previous.value.stated, recorded.rows, "advance")
		const grantable = yield* statement(
			db,
			`${root}: reading whether CONNECT is grantable`,
			h.connectGrantable.text,
			[]
		)
		if (grantable.rows[0]?.[0] !== "t") {
			return yield* cliError(new ConnectNotGrantable({ at }))
		}
		yield* checkOnlineLeases(db, root, h, at, stated)
		return "online" as const
	})

const acquireOnlineAdvisoryLock = (
	db: Connection,
	root: string,
	until: bigint
): Effect.Effect<void, CliError, Scope.Scope> =>
	Effect.acquireRelease(
		Effect.gen(function* () {
			const lockKey = `grizzle:online:${root}`
			let refusals = 0
			for (;;) {
				const res = yield* statement(
					db,
					`${root}: acquiring the online migration advisory lock`,
					"SELECT pg_catalog.pg_try_advisory_lock(pg_catalog.hashtextextended($1, 0))",
					[lockKey]
				)
				if (res.rows[0]?.[0] === "t") {
					return lockKey
				}
				const now = yield* Clock.monotonicTimeNanos
				if (now >= until) {
					return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
				}
				yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
				refusals += 1
			}
		}),
		(lockKey) =>
			Effect.ignore(
				statement(
					db,
					`${root}: releasing the online migration advisory lock`,
					"SELECT pg_catalog.pg_advisory_unlock(pg_catalog.hashtextextended($1, 0))",
					[lockKey]
				)
			)
	)

const pgArrayLiteral = (items: ReadonlyArray<string>): string =>
	`{${Arr.join(
		Arr.map(items, (s) => `"${Str.replaceAll('"', '\\"')(Str.replaceAll("\\", "\\\\")(s))}"`),
		","
	)}}`

const foreignKeyStateQuery =
	"SELECT c.contype::text, COALESCE(fn.nspname, ''), COALESCE(fr.relname, ''), COALESCE((SELECT pg_catalog.array_agg(a.attname::text ORDER BY u.ord) FROM pg_catalog.unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord) JOIN pg_catalog.pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum AND NOT a.attisdropped) = $4::text[], false), COALESCE((SELECT pg_catalog.array_agg(fa.attname::text ORDER BY u.ord) FROM pg_catalog.unnest(c.confkey) WITH ORDINALITY AS u(attnum, ord) JOIN pg_catalog.pg_attribute fa ON fa.attrelid = c.confrelid AND fa.attnum = u.attnum AND NOT fa.attisdropped) = $5::text[], false), c.confdeltype::text, c.condeferrable, c.condeferred, c.conperiod, c.conenforced FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace LEFT JOIN pg_catalog.pg_class fr ON fr.oid = c.confrelid LEFT JOIN pg_catalog.pg_namespace fn ON fn.oid = fr.relnamespace WHERE n.nspname = $1 AND r.relname = $2 AND c.conname = $3"

const checkExistingForeignKey = (
	db: Connection,
	fileAt: string,
	parsed: Extract<ParsedAddFkNotValid, { readonly kind: "addForeignKeyNotValid" }>
): Effect.Effect<"absent" | "matches", CliError> =>
	Effect.gen(function* () {
		const res = yield* statement(
			db,
			`${fileAt}: inspecting constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.constraintName}`,
			foreignKeyStateQuery,
			[
				parsed.tableSchema,
				parsed.tableName,
				parsed.constraintName,
				pgArrayLiteral(parsed.columns),
				pgArrayLiteral(parsed.refColumns)
			]
		)
		if (res.rows.length === 0) {
			return "absent" as const
		}
		if (res.rows.length > 1) {
			return yield* cliError(
				new Diverged({
					at: fileAt,
					detail: `multiple pg_constraint entries named ${parsed.constraintName} on ${parsed.tableSchema}.${parsed.tableName}`
				})
			)
		}
		const [
			contype = "",
			refSchema = "",
			refTable = "",
			localColsMatch = "",
			refColsMatch = "",
			delType = "",
			deferrable = "",
			deferred = "",
			period = "",
			enforced = ""
		] = res.rows[0] ?? []
		const expectedDel = parsed.onDeleteCascade ? "c" : "a"
		const expectedDeferrable = parsed.deferrable ? "t" : "f"
		const expectedDeferred = parsed.initiallyDeferred ? "t" : "f"
		const expectedPeriod = parsed.period ? "t" : "f"
		if (
			contype === "f" &&
			refSchema === parsed.refSchema &&
			refTable === parsed.refTable &&
			localColsMatch === "t" &&
			refColsMatch === "t" &&
			delType === expectedDel &&
			deferrable === expectedDeferrable &&
			deferred === expectedDeferred &&
			period === expectedPeriod &&
			enforced === "t"
		) {
			return "matches" as const
		}
		return yield* cliError(
			new Diverged({
				at: fileAt,
				detail: `constraint ${parsed.constraintName} on ${parsed.tableSchema}.${parsed.tableName} already exists with a different definition`
			})
		)
	})

const tableConstraintStateQuery =
	"SELECT c.contype::text, c.conenforced FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = $1 AND r.relname = $2 AND c.conname = $3"

const tableColumnExistsQuery =
	"SELECT a.attnotnull FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class r ON r.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = $1 AND r.relname = $2 AND a.attname = $3 AND NOT a.attisdropped"

const domainConstraintStateQuery =
	"SELECT c.contype::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = $1 AND t.typname = $2 AND c.conname = $3"

const pgTypeKindQuery =
	"SELECT t.typtype::text FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = $1 AND t.typname = $2"

const domainMatchesTempCandidateQuery =
	"SELECT (e.typbasetype = c.typbasetype AND e.typtypmod = c.typtypmod AND e.typnotnull = c.typnotnull AND COALESCE((SELECT array_agg(ec.conname || '=' || pg_catalog.pg_get_constraintdef(ec.oid) ORDER BY ec.conname) FROM pg_catalog.pg_constraint ec WHERE ec.contypid = e.oid AND ec.contype = 'c'), ARRAY[]::text[]) = COALESCE((SELECT array_agg(cc.conname || '=' || pg_catalog.pg_get_constraintdef(cc.oid) ORDER BY cc.conname) FROM pg_catalog.pg_constraint cc WHERE cc.contypid = c.oid AND cc.contype = 'c'), ARRAY[]::text[])) FROM pg_catalog.pg_type e JOIN pg_catalog.pg_namespace en ON en.oid = e.typnamespace JOIN pg_catalog.pg_type c ON c.typname = '__grizzle_chk_pre' AND c.typnamespace = pg_catalog.pg_my_temp_schema() WHERE en.nspname = $1 AND e.typname = $2"

const compositeMatchesTempCandidateQuery =
	"SELECT (COALESCE((SELECT array_agg(ea.attnum || ':' || ea.attname || ':' || ea.atttypid || ':' || ea.atttypmod || ':' || ea.attndims ORDER BY ea.attnum) FROM pg_catalog.pg_attribute ea WHERE ea.attrelid = e.typrelid AND ea.attnum > 0 AND NOT ea.attisdropped), ARRAY[]::text[]) = COALESCE((SELECT array_agg(ca.attnum || ':' || ca.attname || ':' || ca.atttypid || ':' || ca.atttypmod || ':' || ca.attndims ORDER BY ca.attnum) FROM pg_catalog.pg_attribute ca WHERE ca.attrelid = c.typrelid AND ca.attnum > 0 AND NOT ca.attisdropped), ARRAY[]::text[])) FROM pg_catalog.pg_type e JOIN pg_catalog.pg_namespace en ON en.oid = e.typnamespace JOIN pg_catalog.pg_type c ON c.typname = '__grizzle_chk_pre' AND c.typnamespace = pg_catalog.pg_my_temp_schema() WHERE en.nspname = $1 AND e.typname = $2"

const schemaExistsQuery = "SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = $1"

const roleExistsQuery = "SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = $1"

const relationKindQuery =
	"SELECT c.relkind::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relname = $2"

const policyExistsQuery =
	"SELECT 1 FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid = p.polrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relname = $2 AND p.polname = $3"

const functionExistsQuery =
	"SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = $1 AND p.proname = $2"

const regprocedureExistsQuery = "SELECT (pg_catalog.to_regprocedure($1) IS NOT NULL)"

const verifyTypeWithTempCandidate = (
	db: Connection,
	fileAt: string,
	schema: string,
	name: string,
	expectedKind: "d" | "c",
	createTempSql: string,
	compareQuery: string,
	label: string
): Effect.Effect<boolean, CliError> =>
	Effect.gen(function* () {
		const existing = yield* statement(
			db,
			`${fileAt}: inspecting ${label} ${schema}.${name}`,
			pgTypeKindQuery,
			[schema, name]
		)
		if (existing.rows.length === 0) {
			return false
		}
		const foundKind = existing.rows[0]?.[0] ?? ""
		if (foundKind !== expectedKind) {
			return yield* cliError(
				new Diverged({
					at: fileAt,
					detail: `${label} ${schema}.${name} already exists with incompatible pg_type.typtype ${foundKind}`
				})
			)
		}
		yield* utility(db, `${fileAt}: opening verification savepoint`, "SAVEPOINT __grizzle_chk_pre")
		const cleanup = Effect.gen(function* () {
			yield* utility(
				db,
				`${fileAt}: rolling back verification savepoint`,
				"ROLLBACK TO SAVEPOINT __grizzle_chk_pre"
			)
			yield* utility(
				db,
				`${fileAt}: releasing verification savepoint`,
				"RELEASE SAVEPOINT __grizzle_chk_pre"
			)
		})
		const created = yield* settled(() => db.utility(createTempSql)).pipe(Effect.result)
		if (Result.isFailure(created)) {
			yield* cleanup
			return yield* cliError(
				new Diverged({
					at: fileAt,
					detail: `${label} ${schema}.${name} exists, and candidate definition could not be verified: ${created.failure.message}`
				})
			)
		}
		const cmp = yield* statement(
			db,
			`${fileAt}: verifying ${label} ${schema}.${name} definition`,
			compareQuery,
			[schema, name]
		).pipe(Effect.ensuring(Effect.ignore(cleanup)))
		if (cmp.rows.length === 1 && cmp.rows[0]?.[0] === "t") {
			return true
		}
		return yield* cliError(
			new Diverged({
				at: fileAt,
				detail: `${label} ${schema}.${name} already exists with a different definition`
			})
		)
	})

const shouldSkipCreateView = (
	db: Connection,
	fileAt: string,
	viewSchema: string,
	viewName: string
): Effect.Effect<boolean, CliError> =>
	Effect.gen(function* () {
		const res = yield* statement(
			db,
			`${fileAt}: inspecting view ${viewSchema}.${viewName}`,
			relationKindQuery,
			[viewSchema, viewName]
		)
		if (res.rows.length === 0) {
			return false
		}
		const relkind = res.rows[0]?.[0] ?? ""
		if (relkind !== "v") {
			return yield* cliError(
				new Diverged({
					at: fileAt,
					detail: `view ${viewSchema}.${viewName} already exists with incompatible relkind ${relkind}`
				})
			)
		}
		return true
	})

const shouldSkipPreFinalDdl = (
	db: Connection,
	fileAt: string,
	parsed: ParsedPreFinalDdl
): Effect.Effect<boolean, CliError> => {
	switch (parsed.kind) {
		case "other":
		case "installExtensions":
		case "validateDomainConstraint":
		case "addDomainCheckValidated":
		case "validateTableConstraint":
		case "alterColumnDropDefault":
		case "createOrReplace":
		case "grantOrRevoke":
		case "idempotentLawCheck":
		case "clearStoredTable":
		case "guardedFirstTxBlock":
			return Effect.succeed(false)
		case "alterTableRls":
			return parsed.enabled
				? Effect.succeed(false)
				: Effect.map(
						statement(
							db,
							`${fileAt}: inspecting relation ${parsed.tableSchema}.${parsed.tableName}`,
							relationKindQuery,
							[parsed.tableSchema, parsed.tableName]
						),
						(res) => res.rows.length === 0
					)
		case "revokeOnTable":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting relation ${parsed.tableSchema}.${parsed.tableName}`,
					relationKindQuery,
					[parsed.tableSchema, parsed.tableName]
				),
				(res) => res.rows.length === 0
			)
		case "createFunction":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting function ${parsed.fnSchema}.${parsed.fnName}`,
					functionExistsQuery,
					[parsed.fnSchema, parsed.fnName]
				),
				(res) => res.rows.length > 0
			)
		case "createView":
			return shouldSkipCreateView(db, fileAt, parsed.viewSchema, parsed.viewName)
		case "createDomain":
			return verifyTypeWithTempCandidate(
				db,
				fileAt,
				parsed.domainSchema,
				parsed.domainName,
				"d",
				`CREATE DOMAIN pg_temp.__grizzle_chk_pre AS ${parsed.asClause}`,
				domainMatchesTempCandidateQuery,
				"domain"
			)
		case "createCompositeType":
			return verifyTypeWithTempCandidate(
				db,
				fileAt,
				parsed.typeSchema,
				parsed.typeName,
				"c",
				`CREATE TYPE pg_temp.__grizzle_chk_pre AS ${parsed.asClause}`,
				compositeMatchesTempCandidateQuery,
				"composite type"
			)
		case "createSchema":
			return Effect.map(
				statement(db, `${fileAt}: inspecting schema ${parsed.schemaName}`, schemaExistsQuery, [
					parsed.schemaName
				]),
				(res) => res.rows.length > 0
			)
		case "createRole":
			return Effect.map(
				statement(db, `${fileAt}: inspecting role ${parsed.roleName}`, roleExistsQuery, [
					parsed.roleName
				]),
				(res) => res.rows.length > 0
			)
		case "createTable":
			return Effect.gen(function* () {
				const res = yield* statement(
					db,
					`${fileAt}: inspecting table ${parsed.tableSchema}.${parsed.tableName}`,
					relationKindQuery,
					[parsed.tableSchema, parsed.tableName]
				)
				if (res.rows.length === 0) {
					return false
				}
				const relkind = res.rows[0]?.[0] ?? ""
				if (relkind !== "r") {
					return yield* cliError(
						new Diverged({
							at: fileAt,
							detail: `table ${parsed.tableSchema}.${parsed.tableName} already exists with incompatible relkind ${relkind}`
						})
					)
				}
				return true
			})
		case "createIndex":
			return Effect.gen(function* () {
				const res = yield* statement(
					db,
					`${fileAt}: inspecting index ${parsed.tableSchema}.${parsed.indexName}`,
					indexStateQuery,
					[parsed.tableSchema, parsed.indexName]
				)
				if (res.rows.length === 0) {
					return false
				}
				const [indisvalid = "", tblSchema = "", tblName = ""] = res.rows[0] ?? []
				if (
					res.rows.length !== 1 ||
					indisvalid !== "t" ||
					tblSchema !== parsed.tableSchema ||
					tblName !== parsed.tableName
				) {
					return yield* cliError(
						new Diverged({
							at: fileAt,
							detail: `index ${parsed.tableSchema}.${parsed.indexName} already exists in an unexpected state (valid=${indisvalid}, table=${tblSchema}.${tblName})`
						})
					)
				}
				return true
			})
		case "createPolicy":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting policy ${parsed.policyName} on ${parsed.tableSchema}.${parsed.tableName}`,
					policyExistsQuery,
					[parsed.tableSchema, parsed.tableName, parsed.policyName]
				),
				(res) => res.rows.length > 0
			)
		case "dropPolicy":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting policy ${parsed.policyName} on ${parsed.tableSchema}.${parsed.tableName}`,
					policyExistsQuery,
					[parsed.tableSchema, parsed.tableName, parsed.policyName]
				),
				(res) => res.rows.length === 0
			)
		case "dropTable":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting table ${parsed.tableSchema}.${parsed.tableName}`,
					relationKindQuery,
					[parsed.tableSchema, parsed.tableName]
				),
				(res) => res.rows.length === 0
			)
		case "dropDomain":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting domain ${parsed.domainSchema}.${parsed.domainName}`,
					pgTypeKindQuery,
					[parsed.domainSchema, parsed.domainName]
				),
				(res) => res.rows.length === 0
			)
		case "dropType":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting type ${parsed.typeSchema}.${parsed.typeName}`,
					pgTypeKindQuery,
					[parsed.typeSchema, parsed.typeName]
				),
				(res) => res.rows.length === 0
			)
		case "dropView":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting view ${parsed.viewSchema}.${parsed.viewName}`,
					relationKindQuery,
					[parsed.viewSchema, parsed.viewName]
				),
				(res) => res.rows.length === 0
			)
		case "dropFunction":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting function ${parsed.signature}`,
					regprocedureExistsQuery,
					[parsed.signature]
				),
				(res) => res.rows[0]?.[0] !== "t"
			)
		case "actingForBlock":
			switch (parsed.check.kind) {
				case "alwaysRun":
					return Effect.succeed(false)
				case "createFunction":
					return Effect.map(
						statement(
							db,
							`${fileAt}: inspecting function ${parsed.check.fnSchema}.${parsed.check.fnName}`,
							functionExistsQuery,
							[parsed.check.fnSchema, parsed.check.fnName]
						),
						(res) => res.rows.length > 0
					)
				case "createView":
					return shouldSkipCreateView(db, fileAt, parsed.check.viewSchema, parsed.check.viewName)
				case "dropFunction":
					return Effect.map(
						statement(
							db,
							`${fileAt}: inspecting function ${parsed.check.signature}`,
							regprocedureExistsQuery,
							[parsed.check.signature]
						),
						(res) => res.rows[0]?.[0] !== "t"
					)
				case "dropView":
					return Effect.map(
						statement(
							db,
							`${fileAt}: inspecting view ${parsed.check.viewSchema}.${parsed.check.viewName}`,
							relationKindQuery,
							[parsed.check.viewSchema, parsed.check.viewName]
						),
						(res) => res.rows.length === 0
					)
				case "revokeOnTable":
					return Effect.map(
						statement(
							db,
							`${fileAt}: inspecting relation ${parsed.check.tableSchema}.${parsed.check.tableName}`,
							relationKindQuery,
							[parsed.check.tableSchema, parsed.check.tableName]
						),
						(res) => res.rows.length === 0
					)
			}
		case "addForeignKeyValid":
			return Effect.map(
				checkExistingForeignKey(db, fileAt, parsed.fk),
				(state) => state === "matches"
			)
		case "addCheckNotValid":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting check constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.constraintName}`,
					tableConstraintStateQuery,
					[parsed.tableSchema, parsed.tableName, parsed.constraintName]
				),
				(res) => res.rows.length === 1 && res.rows[0]?.[0] === "c" && res.rows[0][1] === "t"
			)
		case "addNotNullNotValid":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting not-null constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.constraintName}`,
					tableConstraintStateQuery,
					[parsed.tableSchema, parsed.tableName, parsed.constraintName]
				),
				(res) => res.rows.length === 1 && res.rows[0]?.[0] === "n" && res.rows[0][1] === "t"
			)
		case "addUniqueUsingIndex":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting unique constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.constraintName}`,
					tableConstraintStateQuery,
					[parsed.tableSchema, parsed.tableName, parsed.constraintName]
				),
				(res) => res.rows.length === 1 && res.rows[0]?.[0] === "u"
			)
		case "dropTableConstraint":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.constraintName}`,
					tableConstraintStateQuery,
					[parsed.tableSchema, parsed.tableName, parsed.constraintName]
				),
				(res) => res.rows.length === 0
			)
		case "addColumn":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting column ${parsed.tableSchema}.${parsed.tableName}.${parsed.columnName}`,
					tableColumnExistsQuery,
					[parsed.tableSchema, parsed.tableName, parsed.columnName]
				),
				(res) => res.rows.length === 1 && res.rows[0]?.[0] === "t"
			)
		case "dropColumn":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting column ${parsed.tableSchema}.${parsed.tableName}.${parsed.columnName}`,
					tableColumnExistsQuery,
					[parsed.tableSchema, parsed.tableName, parsed.columnName]
				),
				(res) => res.rows.length === 0
			)
		case "addDomainCheckNotValid":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting domain constraint ${parsed.domainSchema}.${parsed.domainName}.${parsed.constraintName}`,
					domainConstraintStateQuery,
					[parsed.domainSchema, parsed.domainName, parsed.constraintName]
				),
				(res) => res.rows.length === 1 && res.rows[0]?.[0] === "c"
			)
		case "dropDomainConstraint":
			return Effect.map(
				statement(
					db,
					`${fileAt}: inspecting domain constraint ${parsed.domainSchema}.${parsed.domainName}.${parsed.constraintName}`,
					domainConstraintStateQuery,
					[parsed.domainSchema, parsed.domainName, parsed.constraintName]
				),
				(res) => res.rows.length === 0
			)
	}
}

const runPreFinalTxSegment = (
	db: Connection,
	root: string,
	at: string,
	files: Arr.NonEmptyReadonlyArray<FolderFile>,
	until: bigint
): Effect.Effect<void, CliError> => {
	const rollback = Effect.ignore(utility(db, "rolling back the migration", "ROLLBACK"))
	const run = (refusals: number): Effect.Effect<void, CliError> =>
		Effect.gen(function* () {
			const remainingMillis = attemptLockTimeoutMillis(until - (yield* Clock.monotonicTimeNanos))
			yield* utility(db, "beginning the migration", "BEGIN ISOLATION LEVEL READ COMMITTED")
			yield* utility(
				db,
				"bounding migration lock wait",
				`SET LOCAL lock_timeout = '${String(remainingMillis)}ms'`
			)
			const outcome = yield* Effect.result(
				Effect.gen(function* () {
					for (const x of files) {
						const parsedFk = parseAddForeignKeyNotValid(x.text)
						if (parsedFk.kind === "addForeignKeyNotValid") {
							const state = yield* checkExistingForeignKey(db, `${at}/${x.file}`, parsedFk)
							if (state === "matches") {
								continue
							}
						} else {
							const parsedDdl = parsePreFinalDdl(x.text)
							if (yield* shouldSkipPreFinalDdl(db, `${at}/${x.file}`, parsedDdl)) {
								continue
							}
						}
						yield* settled(() => db.utility(x.text)).pipe(
							Effect.catch((failure) =>
								isLockNotAvailable(failure)
									? cliError(new Busy({ root, refusals: 1 }))
									: Effect.fail(faultOf(`${at}/${x.file}`, failure))
							)
						)
					}
				}).pipe(Effect.tapError(() => rollback))
			)
			if (Result.isFailure(outcome)) {
				const err = outcome.failure
				if (err.reason._tag === "Busy") {
					const now = yield* Clock.monotonicTimeNanos
					if (now < until) {
						yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
						return yield* run(refusals + 1)
					}
					return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
				}
				return yield* err
			}
			const committed = yield* utility(db, "committing pre-online statements", "COMMIT")
			if (committed.command !== "COMMIT") {
				return yield* cliError(
					new DatabaseFault({
						detail: `committing pre-online statements: COMMIT answered ${committed.command}`
					})
				)
			}
		})
	return run(0)
}

const runNoTransactionFile = (
	db: Connection,
	at: string,
	file: FolderFile
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const fileAt = `${at}/${file.file}`
		const parsed = parseConcurrentIndexCreate(file.text)
		if (parsed.kind === "malformed") {
			return yield* cliError(new Diverged({ at: fileAt, detail: parsed.detail }))
		}
		if (parsed.kind === "other") {
			yield* utility(db, fileAt, file.text)
			return
		}
		if (parsed.kind === "dropIndexConcurrently") {
			const dropSql = `DROP INDEX CONCURRENTLY IF EXISTS ${quotePgIdent(parsed.indexSchema)}.${quotePgIdent(parsed.indexName)}`
			yield* utility(db, fileAt, dropSql)
			const remaining = yield* statement(
				db,
				`${fileAt}: verifying ${parsed.indexSchema}.${parsed.indexName} is dropped`,
				indexStateQuery,
				[parsed.indexSchema, parsed.indexName]
			)
			if (remaining.rows.length !== 0) {
				return yield* cliError(
					new DatabaseFault({
						detail: `${fileAt}: index ${parsed.indexSchema}.${parsed.indexName} still exists after DROP INDEX CONCURRENTLY`
					})
				)
			}
			return
		}
		const current = yield* statement(
			db,
			`${fileAt}: inspecting ${parsed.tableSchema}.${parsed.indexName}`,
			indexStateQuery,
			[parsed.tableSchema, parsed.indexName]
		)
		if (current.rows.length > 1) {
			return yield* cliError(
				new Diverged({
					at: fileAt,
					detail: `multiple pg_index entries named ${parsed.tableSchema}.${parsed.indexName}`
				})
			)
		}
		if (current.rows.length === 1) {
			const [indisvalid = "", tblSchema = "", tblName = ""] = current.rows[0] ?? []
			if (tblSchema !== parsed.tableSchema || tblName !== parsed.tableName) {
				return yield* cliError(
					new Diverged({
						at: fileAt,
						detail: `index ${parsed.tableSchema}.${parsed.indexName} belongs to ${tblSchema}.${tblName}, not ${parsed.tableSchema}.${parsed.tableName}`
					})
				)
			}
			if (indisvalid === "t") {
				return
			}
			const dropSql = `DROP INDEX CONCURRENTLY ${quotePgIdent(parsed.tableSchema)}.${quotePgIdent(parsed.indexName)}`
			yield* utility(
				db,
				`${fileAt}: dropping invalid index ${parsed.tableSchema}.${parsed.indexName}`,
				dropSql
			)
		}
		yield* utility(db, fileAt, file.text)
		const verified = yield* statement(
			db,
			`${fileAt}: verifying ${parsed.tableSchema}.${parsed.indexName} is valid`,
			indexStateQuery,
			[parsed.tableSchema, parsed.indexName]
		)
		const [validAfter = "", tblSchemaAfter = "", tblNameAfter = ""] = verified.rows[0] ?? []
		if (
			verified.rows.length !== 1 ||
			validAfter !== "t" ||
			tblSchemaAfter !== parsed.tableSchema ||
			tblNameAfter !== parsed.tableName
		) {
			return yield* cliError(
				new DatabaseFault({
					detail: `${fileAt}: index ${parsed.tableSchema}.${parsed.indexName} is not valid after CREATE INDEX CONCURRENTLY`
				})
			)
		}
	})

const commitOnlineFolder = (
	db: Connection,
	root: string,
	h: AdminHistory,
	earlier: ReadonlyArray<Folder>,
	f: Folder,
	finalTxFiles: ReadonlyArray<FolderFile>,
	until: bigint
): Effect.Effect<"applied" | "alreadyApplied", CliError> => {
	const at = `migrations/${root}/${f.folder}`
	const rollback = Effect.ignore(utility(db, "rolling back the migration", "ROLLBACK"))
	const run = (refusals: number): Effect.Effect<"applied" | "alreadyApplied", CliError> =>
		Effect.gen(function* () {
			const remainingMillis = attemptLockTimeoutMillis(until - (yield* Clock.monotonicTimeNanos))
			yield* utility(db, "beginning the migration", "BEGIN ISOLATION LEVEL READ COMMITTED")
			yield* utility(
				db,
				"bounding migration lock wait",
				`SET LOCAL lock_timeout = '${String(remainingMillis)}ms'`
			)
			const asked = yield* lockOf(db, root, h).pipe(Effect.tapError(() => rollback))
			if (asked === "held") {
				yield* utility(db, `${root}: rolling back a refused lock`, "ROLLBACK")
				const now = yield* Clock.monotonicTimeNanos
				if (now >= until) {
					return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
				}
				yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
				return yield* run(refusals + 1)
			}
			if (asked === "fresh") {
				yield* rollback
				return yield* cliError(
					new Diverged({
						at,
						detail:
							"the database holds no installation, though the folders before this one are applied"
					})
				)
			}
			const outcome = yield* Effect.result(
				Effect.gen(function* () {
					yield* fenced(db, root, h)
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
					if (same(Arr.take(folders, through.length), through)) {
						return "alreadyApplied" as const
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
							new Diverged({
								at,
								detail: "the installation exists without an applied generation"
							})
						)
					}
					const { stated } = f
					const serve = yield* holdsStated(
						db,
						root,
						h,
						at,
						previous.value.stated,
						recorded.rows,
						"advance"
					)
					const retired = Arr.filter(
						previous.value.stated.accepted,
						(c) => !Arr.some(stated.accepted, (n) => n.id === c.id)
					)
					if (Arr.isReadonlyArrayNonEmpty(retired)) {
						yield* settled(() => db.utility(h.retirement.lock.utility)).pipe(
							Effect.catch((failure) =>
								isLockNotAvailable(failure)
									? cliError(new RetirementBusy({ at, contracts: Arr.map(retired, (c) => c.id) }))
									: Effect.fail(faultOf(`${root}: taking the retirement barrier`, failure))
							)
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
					yield* checkOnlineLeases(db, root, h, at, stated)
					yield* writeFolder(
						db,
						root,
						h,
						f,
						finalTxFiles,
						stated,
						applied.rows.length,
						Effect.gen(function* () {
							yield* statement(db, `${root}: serving ${f.folder}`, serve.text, [])
							yield* statement(db, `${root}: setting the advice mode`, h.adviceMode.text, [
								stated.advice
							])
						})
					)
					return "applied" as const
				}).pipe(Effect.tapError(() => rollback))
			)
			if (Result.isFailure(outcome)) {
				const err = outcome.failure
				if (isRetryableLock(err)) {
					const now = yield* Clock.monotonicTimeNanos
					if (now < until) {
						yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
						return yield* run(refusals + 1)
					}
					if (err.reason._tag === "Busy") {
						return yield* cliError(new Busy({ root: err.reason.root, refusals: refusals + 1 }))
					}
				}
				return yield* err
			}
			if (outcome.success === "alreadyApplied") {
				yield* utility(db, "ending a no-op", "ROLLBACK")
				return "alreadyApplied" as const
			}
			const committed = yield* utility(db, "committing the migration", "COMMIT")
			if (committed.command !== "COMMIT") {
				return yield* cliError(
					new DatabaseFault({
						detail: `committing the migration: COMMIT answered ${committed.command}`
					})
				)
			}
			return "applied" as const
		})
	return run(0)
}

/**
 * Applies one pending migration folder containing `-- grizzle: no-transaction` files (e.g. `CREATE INDEX
 * CONCURRENTLY`): acquires a session advisory lock for the installation, runs pre-final transactional segments and
 * non-transactional index builds (skipping already-valid indexes and dropping/rebuilding any invalid leftovers), and
 * finishes in one atomic history-locked commit transaction recording all contracts, generation, and receipts.
 */
const applyOnlineFolder = (
	db: Connection,
	root: string,
	h: AdminHistory,
	earlier: ReadonlyArray<Folder>,
	f: Folder,
	until: bigint
): Effect.Effect<"applied" | "alreadyApplied", CliError> =>
	Effect.gen(function* () {
		yield* acquireOnlineAdvisoryLock(db, root, until)
		const recorded = yield* statement(
			db,
			`${root}: reading the generations`,
			h.generations.text,
			[]
		)
		const folders = Arr.map(recorded.rows, ([, folder = ""]) => folder)
		const through = [...Arr.map(earlier, (folder) => folder.folder), f.folder]
		if (
			folders.length >= through.length &&
			Arr.every(Arr.zip(Arr.take(folders, through.length), through), ([x, y]) => x === y)
		) {
			return "alreadyApplied" as const
		}
		const at = `migrations/${root}/${f.folder}`
		yield* verifyOnlineFolderResumable(at, f.files)
		const { preSegments, finalTxFiles } = partitionOnlineFiles(f.files)
		for (const segment of preSegments) {
			if (segment.kind === "tx") {
				yield* runPreFinalTxSegment(db, root, at, segment.files, until)
			} else {
				yield* runNoTransactionFile(db, at, segment.file)
			}
		}
		return yield* commitOnlineFolder(db, root, h, earlier, f, finalTxFiles, until)
	}).pipe(Effect.scoped)

/**
 * Inspects a parallel crossing folder inside a normal migration pass: validates it as already applied (contract,
 * receipts, and final snapshot state), yields `"crossing"` when pending so the caller commits earlier folders and
 * invokes `applyParallelCrossing`, or refuses `Diverged` otherwise.
 */
const inspectParallelFolder = (
	db: Connection,
	root: string,
	h: AdminHistory,
	earlier: ReadonlyArray<Folder>,
	f: Folder,
	last: boolean,
	held: "locked" | "fresh"
): Effect.Effect<"applied" | "crossing", CliError> =>
	Effect.gen(function* () {
		const { stated } = f
		const at = `migrations/${root}/${f.folder}`
		if (held === "fresh") {
			return yield* cliError(
				new Diverged({
					at,
					detail:
						"the database holds no installation, though the folders before this one are applied"
				})
			)
		}
		const recorded = yield* statement(
			db,
			`${root}: reading the generations`,
			h.generations.text,
			[]
		)
		const folders = Arr.map(recorded.rows, ([, folder = ""]) => folder)
		const gap = Arr.findFirstIndex(recorded.rows, ([, , ordinal = ""], n) => ordinal !== String(n))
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
		return "crossing" as const
	})

/**
 * Only the crossing's two coordinator transactions can signal a retryable lock refusal.
 * Each has already rolled back before we sleep. Share migrate's original deadline across
 * both, never repeating a committed fence, a worker, or a commit of unknown outcome.
 */
const withCrossingLock =
	(until: bigint) =>
	<A>(
		transaction: (lockTimeoutMillis: number) => Effect.Effect<A, CliError>
	): Effect.Effect<A, CliError> => {
		const attempt = (refusals: number): Effect.Effect<A, CliError> =>
			Effect.gen(function* () {
				const remaining = until - (yield* Clock.monotonicTimeNanos)
				const result = yield* Effect.result(transaction(attemptLockTimeoutMillis(remaining)))
				if (Result.isSuccess(result)) {
					return result.success
				}
				const err = result.failure
				if (!isRetryableLock(err)) {
					return yield* err
				}
				const now = yield* Clock.monotonicTimeNanos
				if (now >= until) {
					if (err.reason._tag === "Busy") {
						return yield* cliError(new Busy({ root: err.reason.root, refusals: refusals + 1 }))
					}
					return yield* err
				}
				yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
				return yield* attempt(refusals + 1)
			})
		return attempt(0)
	}

/**
 * `grizzle migrate` with an explicit parallel crossing execution configuration (`pagesPerSlice` and `workerLimit`):
 * non-crossing folders apply in ONE transaction; any pending parallel crossing folder commits earlier non-crossing
 * folders first, runs `applyParallelCrossing`, and then continues with any remaining folders.
 */
const migrateWithCrossingConfig = (
	project: Project,
	lockWait: LockWait,
	crossingConfig: CrossingExecutionConfig
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const installations = yield* installationsOf(project)
		const loaded: Array<Loaded> = []
		for (const i of installations) {
			const admin = yield* adminOf(project, i.root)
			const folders = yield* foldersOf(project, i)
			loaded.push({ root: i.root, admin, folders })
		}
		const byRoot = Arr.sort(
			loaded,
			Order.mapInput(textOrder, (l: Loaded) => l.root)
		)
		yield* Effect.gen(function* () {
			const db = yield* Effect.mapError(adminConnection, (u) =>
				cliError(new DatabaseFault({ detail: `connecting: ${u.detail}` }))
			)
			for (const l of byRoot) {
				yield* extensionsPresent(db, l.root, l.admin.history)
				const advice: "Off" | "On" = Arr.some(l.folders, (f) => f.stated.advice === "On")
					? "On"
					: "Off"
				yield* installerHolds(db, l.root, l.admin.history, project.installer, advice, rolesOf(l))
				yield* largeObjectsRefused(db, l.root, l.admin.history)
			}
			const fresh: Array<Loaded> = []
			for (const l of byRoot) {
				if (yield* isFresh(db, l.root, l.admin.history)) {
					fresh.push(l)
				}
			}
			yield* lockTableHolds(db, fresh)
			yield* orphansDropped(db, fresh)
			const now = yield* Clock.monotonicTimeNanos
			const until = now + lockWait.nanos
			const rollback = Effect.ignore(utility(db, "rolling back the migration", "ROLLBACK"))
			const enter = Effect.gen(function* () {
				const locked: Array<Locked> = []
				for (const l of byRoot) {
					const asked = yield* lockOf(db, l.root, l.admin.history)
					if (asked === "held") {
						return { kind: "contended", root: l.root } as const
					}
					locked.push({ ...l, state: asked })
				}
				for (const l of byRoot) {
					yield* fenced(db, l.root, l.admin.history)
				}
				return { kind: "entered", locked } as const
			})
			const decide = (locked: ReadonlyArray<Locked>): Effect.Effect<DecidePass, CliError> =>
				Effect.gen(function* () {
					const decided: Array<Readonly<{ at: string; decision: Decision }>> = []
					for (const l of yield* inApplyOrder(locked)) {
						const earlier: Array<Folder> = []
						for (const [n, f] of l.folders.entries()) {
							if (isParallelCrossing(f)) {
								const status = yield* inspectParallelFolder(
									db,
									l.root,
									l.admin.history,
									earlier,
									f,
									n === l.folders.length - 1,
									n === 0 ? l.state : "locked"
								)
								if (status === "crossing") {
									return {
										kind: "crossing" as const,
										decided,
										target: { root: l.root, admin: l.admin, earlier, folder: f }
									}
								}
								decided.push({ at: `migrations/${l.root}/${f.folder}`, decision: "applied" })
								earlier.push(f)
								continue
							}
							if (hasMultiTransactionFiles(f)) {
								const status = yield* inspectNoTxFolder(
									db,
									l.root,
									l.admin.history,
									earlier,
									f,
									n === l.folders.length - 1,
									n === 0 ? l.state : "locked"
								)
								if (status === "online") {
									return {
										kind: "online" as const,
										decided,
										target: { root: l.root, admin: l.admin, earlier, folder: f }
									}
								}
								decided.push({ at: `migrations/${l.root}/${f.folder}`, decision: "applied" })
								earlier.push(f)
								continue
							}
							const decision = yield* applyFolder(
								db,
								l.root,
								l.admin.history,
								earlier,
								f,
								n === l.folders.length - 1,
								n === 0 ? l.state : "locked"
							)
							decided.push({ at: `migrations/${l.root}/${f.folder}`, decision })
							earlier.push(f)
						}
					}
					return { kind: "done" as const, decided }
				})
			const attempt = (refusals: number): Effect.Effect<DecidePass, CliError> =>
				Effect.gen(function* () {
					const remainingMillis = attemptLockTimeoutMillis(
						until - (yield* Clock.monotonicTimeNanos)
					)
					yield* utility(db, "beginning the migration", "BEGIN ISOLATION LEVEL READ COMMITTED")
					yield* utility(
						db,
						"bounding migration lock wait",
						`SET LOCAL lock_timeout = '${String(remainingMillis)}ms'`
					)
					const entered = yield* enter.pipe(Effect.tapError(() => rollback))
					if (entered.kind === "contended") {
						yield* utility(db, `${entered.root}: rolling back a refused lock`, "ROLLBACK")
						const at = yield* Clock.monotonicTimeNanos
						if (at >= until) {
							return yield* cliError(new Busy({ root: entered.root, refusals: refusals + 1 }))
						}
						yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - at)))
						return yield* attempt(refusals + 1)
					}
					const outcome = yield* Effect.result(
						decide(entered.locked).pipe(Effect.tapError(() => rollback))
					)
					if (Result.isFailure(outcome)) {
						const err = outcome.failure
						if (err.reason._tag === "Busy" || err.reason._tag === "RetirementBusy") {
							const at = yield* Clock.monotonicTimeNanos
							if (at < until) {
								yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - at)))
								return yield* attempt(refusals + 1)
							}
							if (err.reason._tag === "Busy") {
								return yield* cliError(new Busy({ root: err.reason.root, refusals: refusals + 1 }))
							}
						}
						return yield* err
					}
					const pass = outcome.success
					if (Arr.some(pass.decided, (d) => d.decision === "pending")) {
						const committed = yield* utility(db, "committing the migration", "COMMIT")
						if (committed.command !== "COMMIT") {
							return yield* cliError(
								new DatabaseFault({
									detail: `committing the migration: COMMIT answered ${committed.command}`
								})
							)
						}
					} else {
						yield* utility(db, "ending a no-op", "ROLLBACK")
					}
					return pass
				})
			const appliedAts = new Set<string>()
			const openWorker = Effect.mapError(adminConnection, (u) =>
				cliError(new DatabaseFault({ detail: `connecting parallel crossing worker: ${u.detail}` }))
			)
			let finalDecided: Decided = []
			for (;;) {
				const pass = yield* attempt(0)
				for (const d of pass.decided) {
					if (d.decision === "pending") {
						appliedAts.add(d.at)
					}
				}
				if (pass.kind === "done") {
					finalDecided = Arr.map(pass.decided, (d) =>
						appliedAts.has(d.at) ? { at: d.at, decision: "pending" as const } : d
					)
					break
				}
				if (pass.kind === "online") {
					const status = yield* applyOnlineFolder(
						db,
						pass.target.root,
						pass.target.admin.history,
						pass.target.earlier,
						pass.target.folder,
						until
					)
					if (status === "applied") {
						appliedAts.add(`migrations/${pass.target.root}/${pass.target.folder.folder}`)
					}
					continue
				}
				yield* applyParallelCrossing(
					db,
					pass.target.root,
					pass.target.admin.history,
					pass.target.earlier,
					pass.target.folder,
					withCrossingLock(until),
					crossingConfig,
					openWorker
				)
				appliedAts.add(`migrations/${pass.target.root}/${pass.target.folder.folder}`)
			}
			for (const d of finalDecided) {
				yield* Console.log(`${d.at} ${d.decision === "applied" ? "already applied" : "applied"}`)
			}
		}).pipe(Effect.scoped)
	})

/**
 * `grizzle migrate`: every installation's committed folders applied in ONE transaction (with parallel crossing
 * folders running through the atomic 2-TX parallel executor), publishers before their readers.
 */
export const migrate = (
	project: Project,
	lockWait: LockWait
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	migrateWithCrossingConfig(project, lockWait, defaultCrossingExecutionConfig)

/** One deployment's leases in one installation, as `grizzle drain` read them under the installation's history lock. */
interface Drained {
	readonly root: string
	readonly history: AdminHistory
	readonly deployment: string
	readonly leases: number
}

/**
 * `grizzle drain <config> <deployment>...`: every lease of each of `deployments` ended, in every installation the
 * database holds, in ONE transaction, by each installation's one drain statement (`history.drain`, keyed by the
 * deployment). Each installation's history lock is asked NOWAIT first, as a migration asks it: held by another session
 * (a migration in flight) the drain is refused at once (DrainBusy), and under it no lease is registered, so the leases
 * read are every lease there is; an installation whose internals are not there yet holds none. A named deployment that
 * holds no lease in any installation refuses the whole drain by name (NotLeased, with the deployments that do lease),
 * so a mistyped id is never reported as drained. Each (installation, deployment) drained prints one line, in the
 * installations' order and the order the deployments were named.
 *
 * PostgreSQL holds nothing that tells a deployment that still serves from one that is gone: a lease is its row, never
 * dated and never renewed, and a session is known by its login, which every deployment of that login shares. So a
 * deployment that still serves is drained like any other, on the caller's word: it leases again at its next cold
 * handshake while the installation accepts a contract it holds (and `grizzle migrate` refuses a retiring folder over it
 * again), and once a folder retires that contract the fence refuses each of its calls whole (the runtime's Stale).
 */
export const drain = (
	project: Project,
	deployments: Arr.NonEmptyReadonlyArray<string>
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const installations = yield* installationsOf(project)
		const admins: Array<{ readonly root: string; readonly history: AdminHistory }> = []
		for (const i of installations) {
			admins.push({ root: i.root, history: (yield* adminOf(project, i.root)).history })
		}
		const byRoot = Arr.sort(
			admins,
			Order.mapInput(textOrder, (a: { readonly root: string }) => a.root)
		)
		const drained = yield* Effect.gen(function* () {
			const db = yield* Effect.mapError(adminConnection, (u) =>
				cliError(new DatabaseFault({ detail: `connecting: ${u.detail}` }))
			)
			const rollback = Effect.ignore(utility(db, "rolling back the drain", "ROLLBACK"))
			const within = Effect.gen(function* () {
				const held: Array<Drained> = []
				const leasing: Array<string> = []
				for (const a of byRoot) {
					const asked = yield* lockOf(db, a.root, a.history)
					if (asked === "held") {
						return yield* cliError(new DrainBusy({ root: a.root }))
					}
					if (asked === "fresh") {
						continue
					}
					const live = yield* statement(
						db,
						`${a.root}: reading the leases`,
						a.history.live.text,
						[]
					)
					const lessees = Arr.map(live.rows, ([deployment = ""]) => deployment)
					for (const lessee of lessees) {
						leasing.push(lessee)
					}
					for (const deployment of deployments) {
						const leases = Arr.filter(lessees, (d) => d === deployment).length
						if (leases > 0) {
							held.push({ root: a.root, history: a.history, deployment, leases })
						}
					}
				}
				const absent = Arr.filter(deployments, (d) => !Arr.some(held, (h) => h.deployment === d))
				if (Arr.isReadonlyArrayNonEmpty(absent)) {
					return yield* cliError(
						new NotLeased({
							deployments: absent,
							leasing: Arr.sort(Arr.dedupe(leasing), textOrder)
						})
					)
				}
				for (const h of held) {
					yield* statement(db, `${h.root}: draining ${h.deployment}`, h.history.drain.text, [
						h.deployment
					])
				}
				return held
			})
			yield* utility(db, "beginning the drain", "BEGIN ISOLATION LEVEL READ COMMITTED")
			const held = yield* within.pipe(Effect.tapError(() => rollback))
			const committed = yield* utility(db, "committing the drain", "COMMIT")
			if (committed.command !== "COMMIT") {
				return yield* cliError(
					new DatabaseFault({
						detail: `committing the drain: COMMIT answered ${committed.command}`
					})
				)
			}
			return held
		}).pipe(Effect.scoped)
		for (const d of drained) {
			yield* Console.log(`${d.root} drained ${d.deployment}: leases ended ${String(d.leases)}`)
		}
	})
