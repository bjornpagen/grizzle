/**
 * `grizzle migrate <config> --lock-wait <seconds> [--root <key>] [--report]`: applies every installation's committed folders
 * (`migrations/<root>/<n>_<name>/`, by ordinal) to the database the process's PostgreSQL environment names (PGHOST,
 * PGDATABASE, ...), over one pipelined client, with the history statements of each installation's generated admin
 * module (`admin/<root>.ts`, packages/run's Admin), in ONE transaction, publishers before their readers (`migrate`),
 * pipelining single-transaction batches in O(1) wire round trips and qualifying online pre-final segments in two wire
 * round trips on first application (per file on resume, intra-segment dependency, implicit relation/type collision,
 * function overload, or whenever an always-run or unrecognised file precedes a probed file), and measuring real
 * post-startup wire round trips per connection for honest rehearsals.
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
	type Answer,
	type Failure,
	meteredAdminConnection,
	type MeteredConnection,
	type PipelinedConnection,
	SqlStateCode,
	sqlStateText,
	type StatementOutcome
} from "@bjornpagen/grizzle-run"
import { compareText, contractId, type Installer } from "@bjornpagen/grizzle-text/protocol"
import {
	Array as Arr,
	Clock,
	Console,
	Deferred,
	Duration,
	Effect,
	FileSystem,
	Number as Num,
	Path,
	Option,
	Order,
	Predicate,
	Random,
	Result,
	type Scope,
	String as Str
} from "effect"
import { verifyAdminBytesAgainstBuildReport } from "#cli/build-report.ts"
import type { DrainTarget, LockWait, MigrateDrain, MigrateTarget } from "#cli/command.ts"
import {
	adminConnectionError,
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
	InternalsFormatOutdated,
	Leased,
	NotLeased,
	RetirementBusy
} from "#cli/errors.ts"
import {
	assertInternalsV2,
	classifyInternalsFormat,
	detectInternalsFormat,
	detectInternalsFormatQuery,
	migrateInternalsV1ToV2,
	snapshotInternalsFormat,
	validateV1Generations,
	verifySnapshotCatalogMatch
} from "#cli/format-migration.ts"
import {
	fileFault,
	type Installation,
	installationsOf,
	isHex32,
	migrateInstallationsOf,
	textOrder
} from "#cli/installations.ts"
import { type MigrateDrained, planLeaseDrain } from "#cli/lease-drain.ts"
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

/** A committed folder: its name, its files in name order (none for a restamp), and its canonical snapshot value. */
interface Folder {
	readonly stated: Stated
	readonly folder: string
	readonly files: ReadonlyArray<FolderFile>
	readonly snapshotValue: unknown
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
			folders.push({ folder, files, stated, snapshotValue: committed.value })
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

const isUtilityList = (v: unknown): boolean => Arr.isArray(v) && Arr.every(v, isUtilityRecord)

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
	"advanceStaging",
	"enterApplying",
	"advanceApplying",
	"finishApplying",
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

const isFormatUpgrade = (v: unknown): boolean =>
	isRecord(v) &&
	v["formatVersion"] === 2 &&
	isHex32(v["formatDigest"]) &&
	isUtilityRecord(v["v1Lock"]) &&
	isUtilityRecord(v["installationLock"]) &&
	isStatementRecord(v["v1Install"]) &&
	isStatementRecord(v["v1Generation"]) &&
	isStatementRecord(v["v1Installation"]) &&
	isStatementRecord(v["v1Generations"]) &&
	isUtilityList(v["ddlBeforeUpdate"]) &&
	isUtilityList(v["updateRow"]) &&
	isUtilityList(v["ddlAfterUpdate"]) &&
	isUtilityList(v["ddlPhase2"]) &&
	isUtilityList(v["functionsOff"]) &&
	isUtilityList(v["functionsOn"]) &&
	isUtilityList(v["invokerFunctions"])

/**
 * Projects a v4 `Admin`'s history statements onto v1 internals (`installation(id, state, advice_mode)` and
 * `generation(ordinal, folder, contract)`) strictly while applying committed v1-drafted folders before the v1 -> v2
 * format upgrade runs.
 */
const v1HistoryOf = (admin: Admin): AdminHistory => {
	const h = admin.history
	const u = h.formatUpgrade
	return {
		...h,
		lock: u.v1Lock,
		install: u.v1Install,
		generation: u.v1Generation,
		installation: u.v1Installation,
		generations: u.v1Generations
	}
}

/**
 * Reads each committed folder's own `snapshot.json` internals format (`v1` or `v2`, failing closed on `"unknown"` or
 * any non-monotonic `v1` folder following a `v2` folder) and returns the exact length of the v1-drafted prefix.
 */
const classifyFolderChain = (
	root: string,
	internals: string,
	folders: ReadonlyArray<Folder>
): Effect.Effect<number, CliError> =>
	Effect.gen(function* () {
		let v1Count = 0
		let seenV2 = false
		for (const f of folders) {
			const at = `migrations/${root}/${f.folder}`
			const fmt = snapshotInternalsFormat(internals, f.snapshotValue)
			if (fmt === "unknown") {
				return yield* cliError(
					new Diverged({
						at,
						detail:
							"committed snapshot does not declare a valid v1 or v2 internals installation table"
					})
				)
			}
			if (fmt === "v1") {
				if (seenV2) {
					return yield* cliError(
						new Diverged({
							at,
							detail: "a v1-drafted folder cannot follow a v2-drafted folder in the committed chain"
						})
					)
				}
				v1Count += 1
			} else {
				seenV2 = true
			}
		}
		return v1Count
	})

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
		Arr.every(historyStatementKeys, (k) => isStatementRecord(v[k])) &&
		isFormatUpgrade(v["formatUpgrade"])
	)
}

/** Validates that a loaded `admin/<root>.ts` export holds a complete `grizzle.admin` v4 record and all history statements. */
export const isAdmin = (v: unknown): v is Admin =>
	isRecord(v) &&
	v["format"] === "grizzle.admin" &&
	v["version"] === 4 &&
	typeof v["root"] === "string" &&
	typeof v["internals"] === "string" &&
	typeof v["position"] === "number" &&
	Number.isSafeInteger(v["position"]) &&
	isAdminHistory(v["history"])

/**
 * Evaluates already SHA-256-verified raw bytes of `admin/<root>.ts` by serving that exact buffer directly to Node's
 * ESM loader through a `resolve` + `load` (`shortCircuit: true`) hook under a fresh query nonce so Node never re-reads
 * the file from disk and repeated in-process loads never reuse a stale cached module.
 */
export const loadVerifiedAdmin = (
	project: Project,
	root: string,
	verifiedBytes: Uint8Array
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
		const nonce = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
		const versionedUrl = `${url}?grizzle=${String(nonce)}`
		const loaded = yield* Effect.tryPromise({
			try: () => {
				const hook = registerHooks({
					resolve: (specifier, context, nextResolve) => {
						if (specifier === "grizzle:admin" && context.parentURL === import.meta.url) {
							return { url: versionedUrl, shortCircuit: true }
						}
						if (
							context.parentURL === versionedUrl &&
							(Str.startsWith("./")(specifier) ||
								Str.startsWith("../")(specifier) ||
								Str.startsWith("/")(specifier) ||
								Str.startsWith("file:")(specifier))
						) {
							throw new AdminUnloaded({
								at,
								detail: `imports unverified relative module ${specifier}; run grizzle generate`
							})
						}
						return nextResolve(specifier, context)
					},
					load: (loadedUrl, context, nextLoad) =>
						loadedUrl === versionedUrl
							? { format: "module-typescript", source: verifiedBytes, shortCircuit: true }
							: nextLoad(loadedUrl, context)
				})
				return import("grizzle:admin").finally(() => hook.deregister())
			},
			catch: (e) =>
				cliError(
					e instanceof AdminUnloaded
						? e
						: new AdminUnloaded({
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
					detail: `its export admin is no grizzle.admin version 4 of ${root}; run grizzle generate`
				})
			)
		}
		return value
	})

/**
 * The installation's generated admin module, `admin/<root>.ts`, verified once against `reports/<root>/build.json`
 * (`build.admin`) and served to Node from the exact verified buffer: closes lone edits to `admin/<root>.ts` and
 * missing or malformed build reports while intentionally accepting a stale self-consistent pair.
 */
export const adminOf = (
	project: Project,
	root: string
): Effect.Effect<Admin, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.flatMap(verifyAdminBytesAgainstBuildReport(project, root), (verifiedBytes) =>
		loadVerifiedAdmin(project, root, verifiedBytes)
	)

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
export const utility = (db: PipelinedConnection, what: string, text: string) =>
	settled(() => db.utility(text)).pipe(Effect.mapError((failure) => faultOf(what, failure)))

/** A statement with parameters, as the unnamed statement. */
export const statement = (
	db: PipelinedConnection,
	what: string,
	text: string,
	values: ReadonlyArray<string>
) =>
	settled(() => db.statement("", text, values)).pipe(
		Effect.mapError((failure) => faultOf(what, failure))
	)

/** One folder decision as `grizzle migrate` reports it. */
export interface MigrateFolderDecision {
	readonly at: string
	readonly decision: "applied" | "already applied"
}

/**
 * Structured outcome of `grizzle migrate`: the decided folders, post-startup PostgreSQL wire query/sync round-trip
 * counts measured separately on the main sequential connection (`mainRoundTrips`) and across any concurrent parallel
 * crossing worker connections (`workerRoundTrips`), the total number of PostgreSQL connections opened (`connections`,
 * each adding TCP/TLS/startup handshake round trips outside these query/sync counts), peak outgoing socket
 * write-buffer depth (`peakBufferedBytes`), and local elapsed monotonic duration in milliseconds (`elapsedMillis`).
 */
export interface MigrateReport {
	readonly folders: ReadonlyArray<MigrateFolderDecision>
	readonly drained: ReadonlyArray<MigrateDrained>
	readonly mainRoundTrips: number
	readonly workerRoundTrips: number
	readonly connections: number
	readonly peakBufferedBytes: number
	readonly elapsedMillis: number
}

/**
 * Renders a `MigrateReport` as one summary line for `grizzle migrate --report`, stating main and worker post-startup
 * query/sync round trips separately, connection count, and an estimate of added post-startup RTT latency (explicitly
 * noting what is counted and what is excluded: per-connection handshakes, server execution, lock waits, and bandwidth
 * transfer time).
 */
export const formatMigrateReport = (report: MigrateReport): string => {
	const connWord = report.connections === 1 ? "connection" : "connections"
	const prefix = `grizzle migrate: mainRoundTrips=${String(report.mainRoundTrips)} workerRoundTrips=${String(report.workerRoundTrips)} connections=${String(report.connections)} elapsedMs=${String(report.elapsedMillis)}`
	if (report.workerRoundTrips === 0 && report.connections === 1) {
		return `${prefix} (estimated added post-startup RTT latency at r ms/RTT: ${String(report.mainRoundTrips)} * r ms; counts post-startup query/sync RTTs only, excludes handshakes on 1 connection, server execution, lock waits, and transfer time)`
	}
	const sumTrips = report.mainRoundTrips + report.workerRoundTrips
	return `${prefix} (estimated added post-startup RTT latency at r ms/RTT: <= ${String(sumTrips)} * r ms since workers overlap; counts post-startup query/sync RTTs only, excludes handshakes on ${String(report.connections)} ${connWord}, server execution, lock waits, and transfer time)`
}

/** One queued query inside a pipelined PostgreSQL wire flight. */
type PipelineStep =
	| {
			readonly kind: "utility"
			readonly sql: string
			readonly onFailure: (failure: Failure) => CliError
	  }
	| {
			readonly kind: "statement"
			readonly text: string
			readonly values: ReadonlyArray<string>
			readonly onFailure: (failure: Failure) => CliError
	  }

const utilityStep = (what: string, sql: string): PipelineStep => ({
	kind: "utility",
	sql,
	onFailure: (failure) => faultOf(what, failure)
})

const statementStep = (
	what: string,
	text: string,
	values: ReadonlyArray<string>
): PipelineStep => ({
	kind: "statement",
	text,
	values,
	onFailure: (failure) => faultOf(what, failure)
})

/** One step's settled handle inside a flight: guaranteed 1-to-1 with its own step, never missing. */
interface FlightStepHandle {
	readonly outcome: Effect.Effect<StatementOutcome>
	readonly answer: Effect.Effect<Answer, CliError>
}

interface FlightBuilder {
	readonly add: (step: PipelineStep) => FlightStepHandle
	readonly utility: (what: string, sql: string) => FlightStepHandle
	readonly statement: (
		what: string,
		text: string,
		values: ReadonlyArray<string>
	) => FlightStepHandle
}

/**
 * Builds and executes ONE pipelined PostgreSQL wire flight on `metered`: `build` registers every step synchronously
 * and returns a typed structure carrying each step's own `FlightStepHandle`, so missing answers or index drift are
 * unrepresentable. Steps are submitted in corked bursts bounded by socket backpressure (`writeBuffer` / `waitDrain`),
 * and every queued outcome settles before returning so the wire is always drained ahead of any follow-up flight.
 */
const executeFlight = <A>(
	metered: MeteredConnection,
	build: (f: FlightBuilder) => A
): Effect.Effect<A> =>
	Effect.gen(function* () {
		const entries: Array<{
			readonly step: PipelineStep
			readonly cell: Deferred.Deferred<StatementOutcome>
		}> = []
		const add = (step: PipelineStep): FlightStepHandle => {
			const cell = Deferred.makeUnsafe<StatementOutcome>()
			entries.push({ step, cell })
			const outcome = Deferred.await(cell)
			const answer = Effect.flatMap(outcome, (o) =>
				o.tag === "Answered" ? Effect.succeed(o.answer) : Effect.fail(step.onFailure(o.failure))
			)
			return { outcome, answer }
		}
		const built = build({
			add,
			utility: (what, sql) => add(utilityStep(what, sql)),
			statement: (what, text, values) => add(statementStep(what, text, values))
		})
		const queued: Array<{
			readonly promise: Promise<StatementOutcome>
			readonly cell: Deferred.Deferred<StatementOutcome>
		}> = []
		let index = 0
		while (index < entries.length) {
			metered.cork()
			try {
				while (index < entries.length) {
					const entry = entries[index]
					if (entry === undefined) {
						break
					}
					index += 1
					const { step, cell } = entry
					queued.push({
						promise:
							step.kind === "utility"
								? metered.connection.utility(step.sql)
								: metered.connection.statement("", step.text, step.values),
						cell
					})
					if (index < entries.length && metered.writeBuffer() === "NeedsDrain") {
						break
					}
				}
			} finally {
				metered.uncork()
			}
			if (index < entries.length) {
				yield* metered.waitDrain
			}
		}
		yield* Effect.forEach(
			queued,
			({ promise, cell }) =>
				Effect.flatMap(
					Effect.promise(() => promise),
					(o) => Deferred.succeed(cell, o)
				),
			{ concurrency: "unbounded" }
		)
		return built
	})

/** One queued SQL step paired with its post-answer judgment, executed and judged strictly in submission order. */
interface JudgedStep {
	readonly step: PipelineStep
	readonly after: (answer: Answer) => Effect.Effect<void, CliError>
}

const uncheckedStep = (step: PipelineStep): JudgedStep => ({
	step,
	after: () => Effect.void
})

/**
 * Executes `steps` in one pipelined wire flight and judges every step's outcome and `after` check in exact submission
 * order, so an earlier folder's `Diverged` (e.g. `verifyMembersRows`) always wins over any later step's failure.
 */
const runJudgedSteps = (
	metered: MeteredConnection,
	steps: ReadonlyArray<JudgedStep>
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		if (steps.length === 0) {
			return
		}
		const handles = yield* executeFlight(metered, (f) =>
			Arr.map(steps, (item) => ({
				handle: f.add(item.step),
				after: item.after
			}))
		)
		for (const { handle, after } of handles) {
			const answer = yield* handle.answer
			yield* after(answer)
		}
	})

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
const lockOf = (
	db: PipelinedConnection,
	root: string,
	h: AdminHistory
): Effect.Effect<Asked, CliError> =>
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
 * Validates the owner fence rows: a role owning anything outside the installations the transaction migrates would
 * bridge two installations by ownership (GZ0924). Schemas present in an installation's currently-installed committed
 * snapshot that are dropped by pending folders of this migration run (`retiringSchemas`) belong to this project and
 * are actively being removed.
 */
const verifyFencedRows = (
	root: string,
	rows: ReadonlyArray<ReadonlyArray<string>>,
	retiringSchemas: ReadonlySet<string>
): Effect.Effect<void, CliError> => {
	const schemas = Arr.filter(
		Arr.map(rows, (row) => row[0] ?? ""),
		(s) => !retiringSchemas.has(s)
	)
	return Arr.isReadonlyArrayNonEmpty(schemas)
		? new OwnerBridges({ at: root, foreign: schemas }).pipe(cliError, Effect.fail)
		: Effect.void
}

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
 * Pipelines every pre-BEGIN check for all installations in `byRoot` into ONE autocommit wire round trip
 * (superuser-only extensions, installer standing and per-role ADMIN OPTION checks, large objects, installation
 * presence, lock-table capacity, and cluster standing roles), evaluates every refusal in original order, and drops
 * any unheld orphaned roles of fresh installations in one pipelined transaction of its own (0 extra round trips when
 * no orphaned roles stand). Returns the set of roots observed fresh before BEGIN.
 */
const checkPreFlight = (
	metered: MeteredConnection,
	installer: Installer,
	byRoot: ReadonlyArray<Loaded>
): Effect.Effect<
	{
		readonly freshRoots: Set<string>
		readonly v1Roots: Map<string, "v1" | "v2DrainingState">
	},
	CliError
> =>
	Effect.gen(function* () {
		const firstLoaded = byRoot[0]
		if (firstLoaded === undefined) {
			return {
				freshRoots: new Set<string>(),
				v1Roots: new Map<string, "v1" | "v2DrainingState">()
			}
		}
		const flight = yield* executeFlight(metered, (f) => {
			const slots = Arr.map(byRoot, (l) => {
				const h = l.admin.history
				const roles = rolesOf(l)
				const advice: "Off" | "On" = Arr.some(l.folders, (folder) => folder.stated.advice === "On")
					? "On"
					: "Off"
				const ext = f.statement(
					`${l.root}: reading which superuser-only extensions its database lacks`,
					h.extensionsAbsent.text,
					[]
				)
				const inst = f.statement(
					`${l.root}: reading the installer's standing`,
					h.installer.text,
					[]
				)
				const unadmin =
					installer === "managedAdministrator"
						? Arr.map(roles, (role) => ({
								role,
								handle: f.statement(
									`${l.root}: reading whether the installer administers ${role}`,
									h.unadministered.text,
									[role]
								)
							}))
						: []
				const lo = f.statement(
					`${l.root}: reading the stored large objects`,
					h.largeObjects.text,
					[]
				)
				const applied = f.statement(
					`${l.root}: reading whether it is installed`,
					h.applied.text,
					[]
				)
				const format = f.statement(
					`${l.root}: detecting internals format version`,
					detectInternalsFormatQuery,
					[l.admin.internals]
				)
				const standing = f.statement(
					`${l.root}: reading its roles that stand in the cluster`,
					standingRolesQuery,
					[pgArrayLiteral(roles)]
				)
				return { loaded: l, advice, ext, inst, unadmin, lo, applied, format, standing }
			})
			const lockCap = f.statement(
				"reading the lock table's capacity",
				firstLoaded.admin.history.lockCapacity.text,
				[]
			)
			return { slots, lockCap }
		})
		for (const slot of flight.slots) {
			const { loaded: l } = slot
			const absent = yield* slot.ext.answer
			const missing = Arr.map(absent.rows, (row) => ({
				extension: row[0] ?? "",
				schema: row[1] ?? ""
			}))
			if (Arr.isReadonlyArrayNonEmpty(missing)) {
				return yield* cliError(new ExtensionsAbsent({ at: l.root, missing }))
			}
			const read = yield* slot.inst.answer
			const [superuser, createRole, createOnDatabase, serverAdvice, database = ""] =
				read.rows[0] ?? []
			const unadministered: Array<ReadonlyArray<InstallerShortfall>> = []
			for (const entry of slot.unadmin) {
				const ans = yield* entry.handle.answer
				unadministered.push(
					Arr.map(ans.rows, (row) => ({
						tag: "NoAdminOption" as const,
						role: row[0] ?? entry.role
					}))
				)
			}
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
				return yield* cliError(new InstallerLacks({ at: l.root, installer, lacks }))
			}
			if (slot.advice === "On" && serverAdvice !== "On") {
				return yield* cliError(new AdvicePreloadMissing({ at: l.root, database }))
			}
			const stored = yield* slot.lo.answer
			const objects = Arr.map(stored.rows, ([id = "", owner = ""]): StoredLargeObject => ({
				id,
				owner
			}))
			if (Arr.isReadonlyArrayNonEmpty(objects)) {
				return yield* cliError(new LargeObjectsStored({ at: l.root, objects }))
			}
		}
		const freshSlots: Array<(typeof flight.slots)[number]> = []
		const freshRoots = new Set<string>()
		const v1Roots = new Map<string, "v1" | "v2DrainingState">()
		for (const slot of flight.slots) {
			const fmtAns = yield* slot.format.answer
			const fmt = classifyInternalsFormat(fmtAns.rows[0] ?? [])
			if (fmt === "corrupt") {
				return yield* cliError(
					new Diverged({
						at: slot.loaded.root,
						detail:
							"installation table matches neither internals format v1 (state) nor v2 (internals_version)"
					})
				)
			}
			if (fmt === "v1" || fmt === "v2DrainingState") {
				v1Roots.set(slot.loaded.root, fmt)
			}
			const appliedOutcome = yield* slot.applied.outcome
			if (appliedOutcome.tag === "Failed") {
				const failure = appliedOutcome.failure
				if (
					failure.tag === "Server" &&
					(failure.code.tag === SqlStateCode.InvalidSchemaName ||
						failure.code.tag === SqlStateCode.UndefinedTable)
				) {
					freshSlots.push(slot)
					freshRoots.add(slot.loaded.root)
				} else {
					return yield* faultOf(`${slot.loaded.root}: reading whether it is installed`, failure)
				}
			}
		}
		if (Arr.isReadonlyArrayNonEmpty(freshSlots)) {
			const demand = Arr.reduce(
				freshSlots,
				0,
				(sum, s) => sum + s.loaded.admin.history.migrationLocks
			)
			if (demand > 0) {
				const cap = yield* flight.lockCap.answer
				const capacity = Number(cap.rows[0]?.[0] ?? "0")
				if (demand > capacity) {
					return yield* cliError(new LockTableShort({ demand, capacity }))
				}
			}
			const dropSteps: Array<PipelineStep> = []
			for (const slot of freshSlots) {
				const read = yield* slot.standing.answer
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
					return yield* cliError(new RolesHeld({ at: slot.loaded.root, held }))
				}
				const orphans = Arr.dedupe(Arr.map(read.rows, (row) => row[1] ?? ""))
				if (Arr.isReadonlyArrayNonEmpty(orphans)) {
					dropSteps.push(
						utilityStep(
							`${slot.loaded.root}: dropping its orphaned roles`,
							`DROP ROLE ${Arr.join(orphans, ", ")}`
						)
					)
				}
			}
			if (Arr.isReadonlyArrayNonEmpty(dropSteps)) {
				const dropFlight = yield* executeFlight(metered, (f) => ({
					begin: f.utility(
						"beginning the orphaned roles' drop",
						"BEGIN ISOLATION LEVEL READ COMMITTED"
					),
					drops: Arr.map(dropSteps, (step) => f.add(step)),
					commit: f.utility("ending the orphaned roles' drop", "COMMIT")
				}))
				yield* dropFlight.begin.answer
				for (const drop of dropFlight.drops) {
					yield* drop.answer
				}
				const ended = yield* dropFlight.commit.answer
				if (ended.command !== "COMMIT") {
					return yield* cliError(
						new DatabaseFault({
							detail: `committing the orphaned roles' drop: COMMIT answered ${ended.command}`
						})
					)
				}
			}
		}
		return { freshRoots, v1Roots }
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
	/** The schemas the snapshot's objects create, by name: the installation's own. */
	readonly schemas: ReadonlyArray<string>
}

const memberAt = (v: unknown, key: string): unknown =>
	Predicate.isObject(v) && Predicate.hasProperty(v, key) ? v[key] : undefined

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
		const schemas = Arr.filterMap(Arr.isArray(objects) ? objects : [], (o) => {
			const key = memberAt(o, "key")
			const parts = memberAt(key, "parts")
			const name = Arr.isArray(parts) ? parts[0] : undefined
			return memberAt(key, "class") === "schema" && typeof name === "string"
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
					roles,
					schemas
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
 * Validates that every accepted contract's rows in `contract_member` agree exactly with the committed snapshot's
 * login-to-member map. Withdrawn contracts otherwise remain history.
 */
const verifyMembersRows = (
	rows: ReadonlyArray<ReadonlyArray<string>>,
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
		for (const [contract, login, member] of rows) {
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
 * Appends a pending folder's SQL files and history writes to `steps` as `JudgedStep`s for single-flight pipelined
 * execution, ending with a `h.members` read whose `after` judgment verifies exact member agreement in flight order
 * before any subsequent folder's steps are examined or `COMMIT` is sent. Shared by both single-transaction and online
 * folder commits.
 */
const appendFolderWriteSteps = (
	steps: Array<JudgedStep>,
	root: string,
	h: AdminHistory,
	f: Folder,
	filesToRun: ReadonlyArray<FolderFile>,
	stated: Stated,
	first: number,
	serveSteps: ReadonlyArray<PipelineStep>
): void => {
	const at = `migrations/${root}/${f.folder}`
	for (const x of filesToRun) {
		steps.push(
			uncheckedStep({
				kind: "utility",
				sql: x.text,
				onFailure: (failure) =>
					isLockNotAvailable(failure)
						? cliError(new Busy({ root, refusals: 1 }))
						: faultOf(`${at}/${x.file}`, failure)
			})
		)
	}
	for (const c of stated.accepted) {
		steps.push(
			uncheckedStep(
				statementStep(`${root}: holding the contract ${c.id}`, h.contract.text, [bytea(c.id)])
			)
		)
		for (const m of c.members) {
			steps.push(
				uncheckedStep(
					statementStep(`${root}: holding ${m.login}'s member of ${c.id}`, h.member.text, [
						bytea(c.id),
						m.login,
						bytea(m.member)
					])
				)
			)
		}
	}
	steps.push(
		uncheckedStep(
			statementStep(`${root}: recording ${f.folder}'s generation`, h.generation.text, [
				String(stated.ordinal),
				f.folder,
				bytea(stated.contract)
			])
		)
	)
	for (const [n, r] of receiptsOf(f).entries()) {
		steps.push(
			uncheckedStep(
				statementStep(`${root}: recording ${r.file}`, h.receipt.text, [
					String(first + n),
					r.folder,
					r.file,
					bytea(r.digest)
				])
			)
		)
	}
	for (const s of serveSteps) {
		steps.push(uncheckedStep(s))
	}
	steps.push(
		uncheckedStep(statementStep(`${root}: withdrawing the accepted contracts`, h.withdraw.text, []))
	)
	for (const c of stated.accepted) {
		steps.push(
			uncheckedStep(statementStep(`${root}: accepting ${c.id}`, h.accept.text, [bytea(c.id)]))
		)
	}
	steps.push({
		step: statementStep(`${at}: reading the contract members`, h.members.text, []),
		after: (ans) => verifyMembersRows(ans.rows, at, stated)
	})
}

/**
 * The last folder applied to the database must still hold under this lock, including its contracts, members and
 * advice mode. Only a pending successor may resume from Migrating. The checked state selects its transition.
 */
const verifyStatedFrom = (
	h: AdminHistory,
	at: string,
	stated: Stated,
	generations: ReadonlyArray<ReadonlyArray<string>>,
	acceptedRows: ReadonlyArray<ReadonlyArray<string>>,
	installationRows: ReadonlyArray<ReadonlyArray<string>>,
	membersRows: ReadonlyArray<ReadonlyArray<string>>,
	action: "repeat" | "advance"
): Effect.Effect<AdminHistory["serveFromReady"], CliError> =>
	Effect.gen(function* () {
		const [contract = ""] = Arr.lastNonEmpty([[], ...generations])
		const ids = Arr.map(acceptedRows, ([id = ""]) => hexOf(id))
		const wanted = Arr.sort(
			Arr.map(stated.accepted, (c) => c.id),
			Order.String
		)
		const [state = "", mode = "", version = ""] = installationRows[0] ?? []
		const validState = state === "ready" || (action === "advance" && state === "migrating_crossing")
		const expected = action === "repeat" ? "ready" : "ready or migrating_crossing"
		const differs = [
			...(hexOf(contract) === stated.contract
				? []
				: [`its generation's contract is ${hexOf(contract)}, not ${stated.contract}`]),
			...(ids.length === wanted.length && Arr.every(Arr.zip(ids, wanted), ([x, y]) => x === y)
				? []
				: [`the accepted contracts are ${Arr.join(ids, ", ")}, not ${Arr.join(wanted, ", ")}`]),
			...(validState && mode === stated.advice
				? []
				: [`the installation is ${state} under ${mode}, not ${expected} under ${stated.advice}`]),
			...(version === "" || version === "2"
				? []
				: [`its internals format version is ${version}, not 2`])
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
		yield* verifyMembersRows(membersRows, at, stated)
		return state === "migrating_crossing" ? h.serveRetry : h.serveFromReady
	})

/** Whether the migrating role holds GRANT OPTION on CONNECT for the current database. */
type ConnectGrantability = "Grantable" | "NotGrantable"

const connectGrantabilityOf = (rows: ReadonlyArray<ReadonlyArray<string>>): ConnectGrantability =>
	rows[0]?.[0] === "t" ? "Grantable" : "NotGrantable"

/**
 * Whether an earlier refused `LOCK TABLE ... NOWAIT` left `SAVEPOINT grizzle__lock` aborted and standing
 * (`Standing`) or no lock savepoint awaits rollback and release (`Clear`).
 */
type LockSavepointState = "Clear" | "Standing"

/** History tables read once under the installation's history lock at transaction entry. */
interface LockedSnapshot {
	readonly generations: ReadonlyArray<ReadonlyArray<string>>
	readonly applied: ReadonlyArray<ReadonlyArray<string>>
	readonly accepted: ReadonlyArray<ReadonlyArray<string>>
	readonly installation: ReadonlyArray<ReadonlyArray<string>>
	readonly members: ReadonlyArray<ReadonlyArray<string>>
	readonly connectGrantability: ConnectGrantability
	readonly live: ReadonlyArray<ReadonlyArray<string>>
}

/** An installation's state inside the migration transaction: fresh (no internals yet) or locked with history read. */
type LockedState =
	| { readonly kind: "fresh"; readonly connectGrantability: ConnectGrantability }
	| { readonly kind: "locked"; readonly snapshot: LockedSnapshot }

/** One installation as `grizzle migrate` reads it: its root, admin module, committed folders, and final target schemas. */
interface Loaded {
	readonly root: string
	readonly admin: Admin
	readonly folders: ReadonlyArray<Folder>
	readonly finalSchemas: ReadonlyArray<string>
}

/** The roles an installation's committed folders create, by name. */
const rolesOf = (l: Loaded): ReadonlyArray<string> =>
	Arr.dedupe(Arr.flatMap(l.folders, (f) => f.stated.roles))

/** An installation inside the migration's transaction: its history locked with its snapshot, or fresh. */
interface Locked extends Loaded {
	readonly state: LockedState
}

/**
 * The installations in the bundle's one apply order, publishers before readers: the engine's, which each admin module
 * states as its position (Migrate.Coordinated.applyOrder). When migrating the whole bundle (`all`), the positions must
 * be exactly 0 to n - 1, one each (else Diverged: admin modules were generated from different bundles). When migrating
 * a single root (`root`), its bundle position must lie within `0 .. totalInstallations - 1` (e.g. a consumer at
 * position 1 or 2 may migrate alone once its publisher is already installed).
 */
const orderApplyTargets = <L extends Loaded>(
	loaded: ReadonlyArray<L>,
	target: MigrateTarget,
	totalInstallations: number
): Effect.Effect<ReadonlyArray<L>, CliError> =>
	Effect.gen(function* () {
		const placed = Arr.sort(
			loaded,
			Order.mapInput(Order.Number, (l: L) => l.admin.position)
		)
		if (target.kind === "root") {
			for (const l of placed) {
				if (l.admin.position < 0 || l.admin.position >= totalInstallations) {
					return yield* cliError(
						new Diverged({
							at: `admin/${l.root}.ts`,
							detail: `its position ${l.admin.position} in the bundle's apply order is not within the ${totalInstallations} installations' positions: run grizzle generate`
						})
					)
				}
			}
			return placed
		}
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
const isSqlSpace = (c: string): boolean =>
	c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v"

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
			readonly kind: "moveTableToSchema"
			readonly tableSchema: string
			readonly tableName: string
			readonly targetSchema: string
	  }
	| {
			readonly kind: "renameColumn"
			readonly tableSchema: string
			readonly tableName: string
			readonly fromColumn: string
			readonly toColumn: string
	  }
	| {
			readonly kind: "renameConstraint"
			readonly tableSchema: string
			readonly tableName: string
			readonly fromConstraint: string
			readonly toConstraint: string
	  }
	| {
			readonly kind: "renameIndex"
			readonly indexSchema: string
			readonly fromIndex: string
			readonly toIndex: string
	  }
	| {
			readonly kind: "moveDomainToSchema"
			readonly domainSchema: string
			readonly domainName: string
			readonly targetSchema: string
	  }
	| {
			readonly kind: "moveTypeToSchema"
			readonly typeSchema: string
			readonly typeName: string
			readonly targetSchema: string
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

/** Extracts column names from a column-level `REVOKE <priv> (<col>, ...) ON TABLE ...` statement (empty for table-level revokes). */
const revokeColumnsOfStmt = (stmt: string): ReadonlyArray<string> => {
	const afterRevoke = matchSqlKeyword(stmt, 0, "REVOKE")
	if (Option.isNone(afterRevoke)) {
		return []
	}
	const onIdx = Str.indexOf(" ON TABLE ")(stmt)
	if (Option.isNone(onIdx)) {
		return []
	}
	const head = Str.slice(afterRevoke.value, onIdx.value)(stmt)
	const openIdx = Str.indexOf("(")(head)
	if (Option.isNone(openIdx)) {
		return []
	}
	const cols: Array<string> = []
	let cur = openIdx.value + 1
	while (cur < head.length) {
		cur = skipSqlLeading(head, cur)
		if (head[cur] === ")") {
			break
		}
		const id = readPgIdent(head, cur)
		if (id.kind === "none") {
			return []
		}
		cols.push(id.name)
		cur = skipSqlLeading(head, id.next)
		if (head[cur] === ",") {
			cur += 1
		}
	}
	return cols
}

/** Extracts column names referenced by any `REVOKE ... ON TABLE` statement in a SQL file (standalone or inside an acting-for block). */
const revokeColumnsOfFile = (sql: string): ReadonlyArray<string> => {
	const cols: Array<string> = []
	for (const s of splitSqlStatements(sql)) {
		for (const c of revokeColumnsOfStmt(s)) {
			cols.push(c)
		}
	}
	return cols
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

const isSetSecurityBarrierOption = (sql: string, start: number): boolean => {
	const openAt = skipSqlLeading(sql, start)
	if (sql[openAt] !== "(") {
		return false
	}
	const afterBarrier = matchSqlKeyword(sql, openAt + 1, "SECURITY_BARRIER")
	if (Option.isNone(afterBarrier)) {
		return false
	}
	const eqAt = skipSqlLeading(sql, afterBarrier.value)
	if (sql[eqAt] !== "=") {
		return false
	}
	const afterTrue = matchSqlKeyword(sql, eqAt + 1, "TRUE")
	if (Option.isNone(afterTrue)) {
		return false
	}
	const closeAt = skipSqlLeading(sql, afterTrue.value)
	return sql[closeAt] === ")" && isSingleStatementEnd(sql, closeAt + 1)
}

const isResetSecurityBarrierOption = (sql: string, start: number): boolean => {
	const openAt = skipSqlLeading(sql, start)
	if (sql[openAt] !== "(") {
		return false
	}
	const afterBarrier = matchSqlKeyword(sql, openAt + 1, "SECURITY_BARRIER")
	if (Option.isNone(afterBarrier)) {
		return false
	}
	const closeAt = skipSqlLeading(sql, afterBarrier.value)
	return sql[closeAt] === ")" && isSingleStatementEnd(sql, closeAt + 1)
}

const isAlterViewSecurityBarrierStmt = (stmt: string): boolean => {
	const afterAlter = matchSqlKeyword(stmt, 0, "ALTER")
	const afterView = Option.flatMap(afterAlter, (n) => matchSqlKeyword(stmt, n, "VIEW"))
	if (Option.isNone(afterView)) {
		return false
	}
	const viewQual = readPgQualIdent(stmt, afterView.value)
	if (viewQual.kind === "none") {
		return false
	}
	const afterSet = matchSqlKeyword(stmt, viewQual.next, "SET")
	if (Option.isSome(afterSet)) {
		return isSetSecurityBarrierOption(stmt, afterSet.value)
	}
	const afterReset = matchSqlKeyword(stmt, viewQual.next, "RESET")
	if (Option.isSome(afterReset)) {
		return isResetSecurityBarrierOption(stmt, afterReset.value)
	}
	return false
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
			if (isFnOrViewOwner || isAlterViewSecurityBarrierStmt(s)) {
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

const isSetFillfactorOption = (sql: string, start: number): boolean => {
	const openAt = skipSqlLeading(sql, start)
	if (sql[openAt] !== "(") {
		return false
	}
	const afterFillfactor = matchSqlKeyword(sql, openAt + 1, "FILLFACTOR")
	if (Option.isNone(afterFillfactor)) {
		return false
	}
	const eqAt = skipSqlLeading(sql, afterFillfactor.value)
	if (sql[eqAt] !== "=") {
		return false
	}
	const numStart = skipSqlLeading(sql, eqAt + 1)
	let numEnd = numStart
	while (numEnd < sql.length && isAsciiDigit(sql[numEnd] ?? "")) {
		numEnd += 1
	}
	if (numEnd === numStart) {
		return false
	}
	const fillfactor = Number.parseInt(Str.slice(numStart, numEnd)(sql), 10)
	if (!Num.between({ minimum: 10, maximum: 100 })(fillfactor)) {
		return false
	}
	const closeAt = skipSqlLeading(sql, numEnd)
	return sql[closeAt] === ")" && isSingleStatementEnd(sql, closeAt + 1)
}

const isResetFillfactorOption = (sql: string, start: number): boolean => {
	const openAt = skipSqlLeading(sql, start)
	if (sql[openAt] !== "(") {
		return false
	}
	const afterFillfactor = matchSqlKeyword(sql, openAt + 1, "FILLFACTOR")
	if (Option.isNone(afterFillfactor)) {
		return false
	}
	const closeAt = skipSqlLeading(sql, afterFillfactor.value)
	return sql[closeAt] === ")" && isSingleStatementEnd(sql, closeAt + 1)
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
		const afterSet = matchSqlKeyword(sql, domQual.next, "SET")
		if (Option.isSome(afterSet)) {
			const afterSch = matchSqlKeyword(sql, afterSet.value, "SCHEMA")
			const tgt = Option.isSome(afterSch)
				? readPgIdent(sql, afterSch.value)
				: { kind: "none" as const }
			if (tgt.kind !== "none" && isSingleStatementEnd(sql, tgt.next)) {
				return {
					kind: "moveDomainToSchema",
					domainSchema: domQual.schema,
					domainName: domQual.name,
					targetSchema: tgt.name
				}
			}
		}
		return { kind: "other" }
	}
	const afterType = matchSqlKeyword(sql, afterAlter.value, "TYPE")
	if (Option.isSome(afterType)) {
		const typeQual = readPgQualIdent(sql, afterType.value)
		if (typeQual.kind === "none") {
			return { kind: "other" }
		}
		const afterSet = matchSqlKeyword(sql, typeQual.next, "SET")
		const afterSch = Option.flatMap(afterSet, (n) => matchSqlKeyword(sql, n, "SCHEMA"))
		const tgt = Option.isSome(afterSch)
			? readPgIdent(sql, afterSch.value)
			: { kind: "none" as const }
		if (tgt.kind !== "none" && isSingleStatementEnd(sql, tgt.next)) {
			return {
				kind: "moveTypeToSchema",
				typeSchema: typeQual.schema,
				typeName: typeQual.name,
				targetSchema: tgt.name
			}
		}
		return { kind: "other" }
	}
	const afterIndexTop = matchSqlKeyword(sql, afterAlter.value, "INDEX")
	if (Option.isSome(afterIndexTop)) {
		const idxQual = readPgQualIdent(sql, afterIndexTop.value)
		if (idxQual.kind === "none") {
			return { kind: "other" }
		}
		const afterRename = matchSqlKeyword(sql, idxQual.next, "RENAME")
		const afterTo = Option.flatMap(afterRename, (n) => matchSqlKeyword(sql, n, "TO"))
		const tgt = Option.isSome(afterTo)
			? readPgIdent(sql, afterTo.value)
			: ({ kind: "none" } as const)
		if (tgt.kind !== "none" && isSingleStatementEnd(sql, tgt.next)) {
			return {
				kind: "renameIndex",
				indexSchema: idxQual.schema,
				fromIndex: idxQual.name,
				toIndex: tgt.name
			}
		}
		return { kind: "other" }
	}
	if (isAlterViewSecurityBarrierStmt(stmt)) {
		return { kind: "createOrReplace" }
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
	const afterSet = matchSqlKeyword(sql, tblQual.next, "SET")
	if (Option.isSome(afterSet)) {
		const afterSch = matchSqlKeyword(sql, afterSet.value, "SCHEMA")
		const tgt = Option.isSome(afterSch)
			? readPgIdent(sql, afterSch.value)
			: { kind: "none" as const }
		if (tgt.kind !== "none" && isSingleStatementEnd(sql, tgt.next)) {
			return {
				kind: "moveTableToSchema",
				tableSchema: tblQual.schema,
				tableName: tblQual.name,
				targetSchema: tgt.name
			}
		}
		if (isSetFillfactorOption(sql, afterSet.value)) {
			return { kind: "createOrReplace" }
		}
	}
	const afterReset = matchSqlKeyword(sql, tblQual.next, "RESET")
	if (Option.isSome(afterReset) && isResetFillfactorOption(sql, afterReset.value)) {
		return { kind: "createOrReplace" }
	}
	const afterRename = matchSqlKeyword(sql, tblQual.next, "RENAME")
	if (Option.isSome(afterRename)) {
		const afterCon = matchSqlKeyword(sql, afterRename.value, "CONSTRAINT")
		if (Option.isSome(afterCon)) {
			const fromCon = readPgIdent(sql, afterCon.value)
			const afterTo =
				fromCon.kind !== "none" ? matchSqlKeyword(sql, fromCon.next, "TO") : Option.none()
			const toCon = Option.isSome(afterTo)
				? readPgIdent(sql, afterTo.value)
				: ({ kind: "none" } as const)
			if (
				fromCon.kind !== "none" &&
				toCon.kind !== "none" &&
				isSingleStatementEnd(sql, toCon.next)
			) {
				return {
					kind: "renameConstraint",
					tableSchema: tblQual.schema,
					tableName: tblQual.name,
					fromConstraint: fromCon.name,
					toConstraint: toCon.name
				}
			}
			return { kind: "other" }
		}
		const afterCol = matchSqlKeyword(sql, afterRename.value, "COLUMN")
		const colCur = Option.isSome(afterCol) ? afterCol.value : afterRename.value
		const fromCol = readPgIdent(sql, colCur)
		const afterTo =
			fromCol.kind !== "none" ? matchSqlKeyword(sql, fromCol.next, "TO") : Option.none()
		const toCol = Option.isSome(afterTo)
			? readPgIdent(sql, afterTo.value)
			: ({ kind: "none" } as const)
		if (fromCol.kind !== "none" && toCol.kind !== "none" && isSingleStatementEnd(sql, toCol.next)) {
			return {
				kind: "renameColumn",
				tableSchema: tblQual.schema,
				tableName: tblQual.name,
				fromColumn: fromCol.name,
				toColumn: toCol.name
			}
		}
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
	readonly retiringSchemas: ReadonlySet<string>
	readonly retiringSchemasAfter: ReadonlySet<string>
}

/**
 * Schemas present in `earlier`'s latest committed snapshot that are dropped by `f` or by a later pending folder before
 * `finalSchemas` (`(prev \ f) ∪ (prev \ finalSchemas)`): legitimately owned by this installation until dropped.
 */
const retiringSchemasForFolder = (
	earlier: ReadonlyArray<Folder>,
	f: Folder,
	finalSchemas: ReadonlyArray<string>
): ReadonlySet<string> => {
	const prev = Arr.last(earlier)
	if (prev._tag !== "Some") {
		return new Set<string>()
	}
	const nextSchemas = new Set(f.stated.schemas)
	const targetSchemas = new Set(finalSchemas)
	const retiring = new Set<string>()
	for (const s of prev.value.stated.schemas) {
		if (!nextSchemas.has(s) || !targetSchemas.has(s)) {
			retiring.add(s)
		}
	}
	return retiring
}

/**
 * Schemas still present in `f`'s own committed snapshot that are absent from `finalSchemas`: still legitimately owned
 * by this installation if `f` is already applied and a later consolidation folder has not yet dropped them.
 */
const retiringSchemasAfterFolder = (
	f: Folder,
	finalSchemas: ReadonlyArray<string>
): ReadonlySet<string> => {
	const targetSchemas = new Set(finalSchemas)
	const retiring = new Set<string>()
	for (const s of f.stated.schemas) {
		if (!targetSchemas.has(s)) {
			retiring.add(s)
		}
	}
	return retiring
}

/**
 * Schemas currently owned by locked installations in their currently-installed committed snapshots that are absent
 * from their final target snapshots (`l.finalSchemas`, preserved even when `runBundleV1Prefix` scopes `l.folders` to
 * the v1 prefix before a v2 consolidation folder) and therefore actively being dropped by pending folders of this run.
 */
const retiringSchemasOfLocked = (locked: ReadonlyArray<Locked>): ReadonlySet<string> => {
	const retiring = new Set<string>()
	for (const l of locked) {
		if (l.state.kind !== "locked") {
			continue
		}
		const appliedCount = l.state.snapshot.generations.length
		if (appliedCount === 0) {
			continue
		}
		const current = l.folders[appliedCount - 1]
		if (current === undefined) {
			continue
		}
		const targetSchemas = new Set(l.finalSchemas)
		for (const s of current.stated.schemas) {
			if (!targetSchemas.has(s)) {
				retiring.add(s)
			}
		}
	}
	return retiring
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
	| {
			readonly kind: "done"
			readonly decided: Decided
			readonly drained: ReadonlyArray<MigrateDrained>
	  }
	| {
			readonly kind: "crossing"
			readonly decided: Decided
			readonly drained: ReadonlyArray<MigrateDrained>
			readonly target: PendingParallelCrossing
	  }
	| {
			readonly kind: "online"
			readonly decided: Decided
			readonly drained: ReadonlyArray<MigrateDrained>
			readonly target: PendingOnlineFolder
	  }
	| {
			readonly kind: "onlineV1"
			readonly decided: Decided
			readonly drained: ReadonlyArray<MigrateDrained>
			readonly target: PendingOnlineFolder
	  }

const isRetryableLock = (err: CliError): boolean =>
	err.reason._tag === "Busy" || err.reason._tag === "RetirementBusy"

const indexStateQuery =
	"SELECT ix.indisvalid, tn.nspname, tc.relname FROM pg_catalog.pg_class ic JOIN pg_catalog.pg_namespace in_ns ON in_ns.oid = ic.relnamespace JOIN pg_catalog.pg_index ix ON ix.indexrelid = ic.oid JOIN pg_catalog.pg_class tc ON tc.oid = ix.indrelid JOIN pg_catalog.pg_namespace tn ON tn.oid = tc.relnamespace WHERE ic.relkind IN ('i', 'I') AND in_ns.nspname = $1 AND ic.relname = $2"

const preFinalCreateIndexProbeQuery =
	"SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_class ic JOIN pg_catalog.pg_namespace in_ns ON in_ns.oid = ic.relnamespace JOIN pg_catalog.pg_index ix ON ix.indexrelid = ic.oid WHERE ic.relkind IN ('i', 'I') AND in_ns.nspname = $1 AND ic.relname = $2), EXISTS (SELECT 1 FROM pg_catalog.pg_class tc JOIN pg_catalog.pg_namespace tn ON tn.oid = tc.relnamespace WHERE tn.nspname = $1 AND tc.relname = $3 AND (tc.relkind = 'p' OR tc.relhassubclass))"

const sameStringList = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
	a.length === b.length && Arr.every(Arr.zip(a, b), ([x, y]) => x === y)

/**
 * Acquires the online migration session advisory lock and reads recorded generations in one 1-RTT pipeline on each
 * attempt, releasing the advisory lock when the scope closes.
 */
const acquireOnlineAdvisoryLock = (
	metered: MeteredConnection,
	root: string,
	h: AdminHistory,
	until: bigint
): Effect.Effect<ReadonlyArray<ReadonlyArray<string>>, CliError, Scope.Scope> =>
	Effect.map(
		Effect.acquireRelease(
			Effect.gen(function* () {
				const lockKey = `grizzle:online:${root}`
				let refusals = 0
				for (;;) {
					const flight = yield* executeFlight(metered, (f) => ({
						lock: f.statement(
							`${root}: acquiring the online migration advisory lock`,
							"SELECT pg_catalog.pg_try_advisory_lock(pg_catalog.hashtextextended($1, 0))",
							[lockKey]
						),
						generations: f.statement(`${root}: reading the generations`, h.generations.text, [])
					}))
					const lockAns = yield* flight.lock.answer
					if (lockAns.rows[0]?.[0] === "t") {
						const genAns = yield* flight.generations.answer
						return { lockKey, generations: genAns.rows }
					}
					const now = yield* Clock.monotonicTimeNanos
					if (now >= until) {
						return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
					}
					yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
					refusals += 1
				}
			}),
			({ lockKey }) =>
				Effect.ignore(
					statement(
						metered.connection,
						`${root}: releasing the online migration advisory lock`,
						"SELECT pg_catalog.pg_advisory_unlock(pg_catalog.hashtextextended($1, 0))",
						[lockKey]
					)
				)
		),
		({ generations }) => generations
	)

const pgArrayLiteral = (items: ReadonlyArray<string>): string =>
	`{${Arr.join(
		Arr.map(items, (s) => `"${Str.replaceAll('"', '\\"')(Str.replaceAll("\\", "\\\\")(s))}"`),
		","
	)}}`

const foreignKeyStateQuery =
	"SELECT c.contype::text, COALESCE(fn.nspname, ''), COALESCE(fr.relname, ''), COALESCE((SELECT pg_catalog.array_agg(a.attname::text ORDER BY u.ord) FROM pg_catalog.unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord) JOIN pg_catalog.pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum AND NOT a.attisdropped) = $4::text[], false), COALESCE((SELECT pg_catalog.array_agg(fa.attname::text ORDER BY u.ord) FROM pg_catalog.unnest(c.confkey) WITH ORDINALITY AS u(attnum, ord) JOIN pg_catalog.pg_attribute fa ON fa.attrelid = c.confrelid AND fa.attnum = u.attnum AND NOT fa.attisdropped) = $5::text[], false), c.confdeltype::text, c.condeferrable, c.condeferred, c.conperiod, c.conenforced FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace LEFT JOIN pg_catalog.pg_class fr ON fr.oid = c.confrelid LEFT JOIN pg_catalog.pg_namespace fn ON fn.oid = fr.relnamespace WHERE n.nspname = $1 AND r.relname = $2 AND c.conname = $3"

const checkExistingForeignKey = (
	db: PipelinedConnection,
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

const preFinalAddColumnProbeQuery =
	"SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class r ON r.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = $1 AND r.relname = $2 AND a.attname = $3 AND NOT a.attisdropped), EXISTS (SELECT 1 FROM pg_catalog.pg_class r JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = $1 AND r.relname = $2 AND (r.relkind = 'p' OR r.relhassubclass))"

const domainConstraintStateQuery =
	"SELECT c.contype::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = $1 AND t.typname = $2 AND c.conname = $3"

const pgTypeKindQuery =
	"SELECT t.typtype::text FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = $1 AND t.typname = $2"

const quoteSqlIdent = (ident: string): string => `"${Str.replaceAll('"', '""')(ident)}"`

const domainMatchesTempCandidateQuery =
	"SELECT (e.typbasetype = c.typbasetype AND e.typtypmod = c.typtypmod AND e.typnotnull = c.typnotnull AND COALESCE((SELECT array_agg(ec.conname || '=' || pg_catalog.pg_get_constraintdef(ec.oid) ORDER BY ec.conname) FROM pg_catalog.pg_constraint ec WHERE ec.contypid = e.oid AND ec.contype = 'c'), ARRAY[]::text[]) = COALESCE((SELECT array_agg(cc.conname || '=' || pg_catalog.pg_get_constraintdef(cc.oid) ORDER BY cc.conname) FROM pg_catalog.pg_constraint cc WHERE cc.contypid = c.oid AND cc.contype = 'c'), ARRAY[]::text[])) FROM pg_catalog.pg_type e JOIN pg_catalog.pg_namespace en ON en.oid = e.typnamespace JOIN pg_catalog.pg_namespace cn ON cn.nspname = $3 JOIN pg_catalog.pg_type c ON c.typname = '__grizzle_chk_pre' AND c.typnamespace = cn.oid WHERE en.nspname = $1 AND e.typname = $2"

const compositeMatchesTempCandidateQuery =
	"SELECT (COALESCE((SELECT array_agg(ea.attnum || ':' || ea.attname || ':' || ea.atttypid || ':' || ea.atttypmod || ':' || ea.attndims ORDER BY ea.attnum) FROM pg_catalog.pg_attribute ea WHERE ea.attrelid = e.typrelid AND ea.attnum > 0 AND NOT ea.attisdropped), ARRAY[]::text[]) = COALESCE((SELECT array_agg(ca.attnum || ':' || ca.attname || ':' || ca.atttypid || ':' || ca.atttypmod || ':' || ca.attndims ORDER BY ca.attnum) FROM pg_catalog.pg_attribute ca WHERE ca.attrelid = c.typrelid AND ca.attnum > 0 AND NOT ca.attisdropped), ARRAY[]::text[])) FROM pg_catalog.pg_type e JOIN pg_catalog.pg_namespace en ON en.oid = e.typnamespace JOIN pg_catalog.pg_namespace cn ON cn.nspname = $3 JOIN pg_catalog.pg_type c ON c.typname = '__grizzle_chk_pre' AND c.typnamespace = cn.oid WHERE en.nspname = $1 AND e.typname = $2"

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
	db: PipelinedConnection,
	root: string,
	fileAt: string,
	schema: string,
	name: string,
	expectedKind: "d" | "c",
	createKind: "DOMAIN" | "TYPE",
	asClause: string,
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
		const internalsSchema = `__grizzle__${root}`
		const hasInternals = yield* statement(
			db,
			`${fileAt}: inspecting internals schema ${internalsSchema}`,
			schemaExistsQuery,
			[internalsSchema]
		)
		const scratchSchema = hasInternals.rows.length > 0 ? internalsSchema : schema
		const createTempSql = `CREATE ${createKind} ${quoteSqlIdent(scratchSchema)}.__grizzle_chk_pre AS ${asClause}`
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
			[schema, name, scratchSchema]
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
	db: PipelinedConnection,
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

const shouldSkipRevokeOnTable = (
	db: PipelinedConnection,
	fileAt: string,
	tableSchema: string,
	tableName: string,
	fileSql: string
): Effect.Effect<boolean, CliError> =>
	Effect.gen(function* () {
		const rel = yield* statement(
			db,
			`${fileAt}: inspecting relation ${tableSchema}.${tableName}`,
			relationKindQuery,
			[tableSchema, tableName]
		)
		if (rel.rows.length === 0) {
			return true
		}
		const cols = revokeColumnsOfFile(fileSql)
		for (const col of cols) {
			const att = yield* statement(
				db,
				`${fileAt}: inspecting column ${tableSchema}.${tableName}.${col}`,
				tableColumnExistsQuery,
				[tableSchema, tableName, col]
			)
			if (att.rows.length === 0) {
				return true
			}
		}
		return false
	})

const shouldSkipPreFinalDdl = (
	db: PipelinedConnection,
	root: string,
	fileAt: string,
	fileSql: string,
	parsed: ParsedPreFinalDdl,
	laterInSegment: ReadonlyArray<ParsedPreFinalDdl>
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
		case "moveTableToSchema":
			return Effect.gen(function* () {
				const src = yield* statement(
					db,
					`${fileAt}: inspecting source table ${parsed.tableSchema}.${parsed.tableName}`,
					relationKindQuery,
					[parsed.tableSchema, parsed.tableName]
				)
				if (src.rows.length > 0) {
					return false
				}
				const dst = yield* statement(
					db,
					`${fileAt}: inspecting moved table ${parsed.targetSchema}.${parsed.tableName}`,
					relationKindQuery,
					[parsed.targetSchema, parsed.tableName]
				)
				return dst.rows[0]?.[0] === "r"
			})
		case "renameColumn":
			return Effect.gen(function* () {
				const src = yield* statement(
					db,
					`${fileAt}: inspecting source column ${parsed.tableSchema}.${parsed.tableName}.${parsed.fromColumn}`,
					tableColumnExistsQuery,
					[parsed.tableSchema, parsed.tableName, parsed.fromColumn]
				)
				const dst = yield* statement(
					db,
					`${fileAt}: inspecting target column ${parsed.tableSchema}.${parsed.tableName}.${parsed.toColumn}`,
					tableColumnExistsQuery,
					[parsed.tableSchema, parsed.tableName, parsed.toColumn]
				)
				const hasFrom = src.rows.length > 0
				const hasTo = dst.rows.length > 0
				if (hasFrom && !hasTo) {
					return false
				}
				if (!hasFrom && hasTo) {
					return true
				}
				if (hasFrom && hasTo) {
					const reoccupiedLater = Arr.some(
						laterInSegment,
						(other) =>
							(other.kind === "addColumn" &&
								other.tableSchema === parsed.tableSchema &&
								other.tableName === parsed.tableName &&
								other.columnName === parsed.fromColumn) ||
							(other.kind === "renameColumn" &&
								other.tableSchema === parsed.tableSchema &&
								other.tableName === parsed.tableName &&
								other.toColumn === parsed.fromColumn)
					)
					if (reoccupiedLater) {
						return true
					}
				}
				return yield* cliError(
					new Diverged({
						at: fileAt,
						detail: `cannot verify column rename ${parsed.tableSchema}.${parsed.tableName}.${parsed.fromColumn} -> ${parsed.toColumn} (fromPresent=${String(hasFrom)}, toPresent=${String(hasTo)})`
					})
				)
			})
		case "renameConstraint":
			return Effect.gen(function* () {
				const src = yield* statement(
					db,
					`${fileAt}: inspecting source constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.fromConstraint}`,
					tableConstraintStateQuery,
					[parsed.tableSchema, parsed.tableName, parsed.fromConstraint]
				)
				const dst = yield* statement(
					db,
					`${fileAt}: inspecting target constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.toConstraint}`,
					tableConstraintStateQuery,
					[parsed.tableSchema, parsed.tableName, parsed.toConstraint]
				)
				const hasFrom = src.rows.length > 0
				const hasTo = dst.rows.length > 0
				if (hasFrom && !hasTo) {
					return false
				}
				if (!hasFrom && hasTo) {
					return true
				}
				if (hasFrom && hasTo) {
					const reoccupiedLater = Arr.some(
						laterInSegment,
						(other) =>
							(other.kind === "renameConstraint" &&
								other.tableSchema === parsed.tableSchema &&
								other.tableName === parsed.tableName &&
								other.toConstraint === parsed.fromConstraint) ||
							(other.kind === "addColumn" &&
								other.tableSchema === parsed.tableSchema &&
								other.tableName === parsed.tableName &&
								`${other.columnName}__not_null` === parsed.fromConstraint) ||
							((other.kind === "addCheckNotValid" ||
								other.kind === "addNotNullNotValid" ||
								other.kind === "addUniqueUsingIndex") &&
								other.tableSchema === parsed.tableSchema &&
								other.tableName === parsed.tableName &&
								other.constraintName === parsed.fromConstraint)
					)
					if (reoccupiedLater) {
						return true
					}
				}
				return yield* cliError(
					new Diverged({
						at: fileAt,
						detail: `cannot verify constraint rename ${parsed.tableSchema}.${parsed.tableName}.${parsed.fromConstraint} -> ${parsed.toConstraint} (fromPresent=${String(hasFrom)}, toPresent=${String(hasTo)})`
					})
				)
			})
		case "renameIndex":
			return Effect.gen(function* () {
				const src = yield* statement(
					db,
					`${fileAt}: inspecting source index ${parsed.indexSchema}.${parsed.fromIndex}`,
					relationKindQuery,
					[parsed.indexSchema, parsed.fromIndex]
				)
				const dst = yield* statement(
					db,
					`${fileAt}: inspecting target index ${parsed.indexSchema}.${parsed.toIndex}`,
					relationKindQuery,
					[parsed.indexSchema, parsed.toIndex]
				)
				const hasFrom = src.rows[0]?.[0] === "i"
				const hasTo = dst.rows[0]?.[0] === "i"
				if (hasFrom && !hasTo) {
					return false
				}
				if (!hasFrom && hasTo) {
					return true
				}
				return yield* cliError(
					new Diverged({
						at: fileAt,
						detail: `cannot verify index rename ${parsed.indexSchema}.${parsed.fromIndex} -> ${parsed.toIndex} (fromPresent=${String(hasFrom)}, toPresent=${String(hasTo)})`
					})
				)
			})
		case "moveDomainToSchema":
			return Effect.gen(function* () {
				const src = yield* statement(
					db,
					`${fileAt}: inspecting source domain ${parsed.domainSchema}.${parsed.domainName}`,
					pgTypeKindQuery,
					[parsed.domainSchema, parsed.domainName]
				)
				if (src.rows.length > 0) {
					return false
				}
				const dst = yield* statement(
					db,
					`${fileAt}: inspecting moved domain ${parsed.targetSchema}.${parsed.domainName}`,
					pgTypeKindQuery,
					[parsed.targetSchema, parsed.domainName]
				)
				return dst.rows[0]?.[0] === "d"
			})
		case "moveTypeToSchema":
			return Effect.gen(function* () {
				const src = yield* statement(
					db,
					`${fileAt}: inspecting source type ${parsed.typeSchema}.${parsed.typeName}`,
					pgTypeKindQuery,
					[parsed.typeSchema, parsed.typeName]
				)
				if (src.rows.length > 0) {
					return false
				}
				const dst = yield* statement(
					db,
					`${fileAt}: inspecting moved type ${parsed.targetSchema}.${parsed.typeName}`,
					pgTypeKindQuery,
					[parsed.targetSchema, parsed.typeName]
				)
				return dst.rows[0]?.[0] === "c"
			})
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
			return shouldSkipRevokeOnTable(db, fileAt, parsed.tableSchema, parsed.tableName, fileSql)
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
				root,
				fileAt,
				parsed.domainSchema,
				parsed.domainName,
				"d",
				"DOMAIN",
				parsed.asClause,
				domainMatchesTempCandidateQuery,
				"domain"
			)
		case "createCompositeType":
			return verifyTypeWithTempCandidate(
				db,
				root,
				fileAt,
				parsed.typeSchema,
				parsed.typeName,
				"c",
				"TYPE",
				parsed.asClause,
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
					return shouldSkipRevokeOnTable(
						db,
						fileAt,
						parsed.check.tableSchema,
						parsed.check.tableName,
						fileSql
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
			return Effect.gen(function* () {
				const res = yield* statement(
					db,
					`${fileAt}: inspecting constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.constraintName}`,
					tableConstraintStateQuery,
					[parsed.tableSchema, parsed.tableName, parsed.constraintName]
				)
				if (res.rows.length === 0) {
					return true
				}
				const reoccupier = Arr.findFirst(
					laterInSegment,
					(other): other is Extract<ParsedPreFinalDdl, { readonly kind: "renameConstraint" }> =>
						other.kind === "renameConstraint" &&
						other.tableSchema === parsed.tableSchema &&
						other.tableName === parsed.tableName &&
						other.toConstraint === parsed.constraintName
				)
				if (Option.isSome(reoccupier)) {
					const src = yield* statement(
						db,
						`${fileAt}: inspecting reoccupying source constraint ${parsed.tableSchema}.${parsed.tableName}.${reoccupier.value.fromConstraint}`,
						tableConstraintStateQuery,
						[parsed.tableSchema, parsed.tableName, reoccupier.value.fromConstraint]
					)
					if (src.rows.length === 0) {
						return true
					}
				}
				return false
			})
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
			return Effect.gen(function* () {
				const res = yield* statement(
					db,
					`${fileAt}: inspecting column ${parsed.tableSchema}.${parsed.tableName}.${parsed.columnName}`,
					tableColumnExistsQuery,
					[parsed.tableSchema, parsed.tableName, parsed.columnName]
				)
				if (res.rows.length === 0) {
					return true
				}
				const reoccupier = Arr.findFirst(
					laterInSegment,
					(other): other is Extract<ParsedPreFinalDdl, { readonly kind: "renameColumn" }> =>
						other.kind === "renameColumn" &&
						other.tableSchema === parsed.tableSchema &&
						other.tableName === parsed.tableName &&
						other.toColumn === parsed.columnName
				)
				if (Option.isSome(reoccupier)) {
					const src = yield* statement(
						db,
						`${fileAt}: inspecting reoccupying source column ${parsed.tableSchema}.${parsed.tableName}.${reoccupier.value.fromColumn}`,
						tableColumnExistsQuery,
						[parsed.tableSchema, parsed.tableName, reoccupier.value.fromColumn]
					)
					if (src.rows.length === 0) {
						return true
					}
				}
				return false
			})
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

/** Whether a pre-final catalog probe proves the file is definitely absent/unapplied (`MustRun`) or defers to per-file replay (`DeferPerFile`). */
type PreFinalProbeVerdict = "MustRun" | "DeferPerFile"

/** One read-only catalog probe step for a pre-final transactional DDL file. */
interface PreFinalCatalogProbeCheck {
	readonly kind: "check"
	readonly what: string
	readonly text: string
	readonly values: ReadonlyArray<string>
	readonly verdict: (rows: ReadonlyArray<ReadonlyArray<string>>) => PreFinalProbeVerdict
}

/**
 * Read-only catalog probe for one pre-final transactional DDL file: taking zero user-table locks, determines whether
 * the file is definitely not yet applied and not diverged (`MustRun`). Any `DeferPerFile` answer routes the segment
 * straight to `runPreFinalTxSegmentPerFile` without sending any DDL lock request.
 */
type PreFinalCatalogProbe = { readonly kind: "alwaysRun" } | PreFinalCatalogProbeCheck

const mustRunWhen =
	(predicate: (rows: ReadonlyArray<ReadonlyArray<string>>) => boolean) =>
	(rows: ReadonlyArray<ReadonlyArray<string>>): PreFinalProbeVerdict =>
		predicate(rows) ? "MustRun" : "DeferPerFile"

const preFinalCatalogProbeOf = (
	fileAt: string,
	fileSql: string,
	parsedFk: ParsedAddFkNotValid,
	parsed: ParsedPreFinalDdl
): PreFinalCatalogProbe => {
	if (parsedFk.kind === "addForeignKeyNotValid") {
		return {
			kind: "check",
			what: `${fileAt}: inspecting constraint ${parsedFk.tableSchema}.${parsedFk.tableName}.${parsedFk.constraintName}`,
			text: foreignKeyStateQuery,
			values: [
				parsedFk.tableSchema,
				parsedFk.tableName,
				parsedFk.constraintName,
				pgArrayLiteral(parsedFk.columns),
				pgArrayLiteral(parsedFk.refColumns)
			],
			verdict: mustRunWhen((rows) => rows.length === 0)
		}
	}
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
			return { kind: "alwaysRun" }
		case "moveTableToSchema":
			return {
				kind: "check",
				what: `${fileAt}: inspecting source table ${parsed.tableSchema}.${parsed.tableName}`,
				text: relationKindQuery,
				values: [parsed.tableSchema, parsed.tableName],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "renameColumn":
			return {
				kind: "check",
				what: `${fileAt}: inspecting source column ${parsed.tableSchema}.${parsed.tableName}.${parsed.fromColumn}`,
				text: tableColumnExistsQuery,
				values: [parsed.tableSchema, parsed.tableName, parsed.fromColumn],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "renameConstraint":
			return {
				kind: "check",
				what: `${fileAt}: inspecting source constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.fromConstraint}`,
				text: tableConstraintStateQuery,
				values: [parsed.tableSchema, parsed.tableName, parsed.fromConstraint],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "renameIndex":
			return {
				kind: "check",
				what: `${fileAt}: inspecting source index ${parsed.indexSchema}.${parsed.fromIndex}`,
				text: relationKindQuery,
				values: [parsed.indexSchema, parsed.fromIndex],
				verdict: mustRunWhen((rows) => rows[0]?.[0] === "i")
			}
		case "moveDomainToSchema":
			return {
				kind: "check",
				what: `${fileAt}: inspecting source domain ${parsed.domainSchema}.${parsed.domainName}`,
				text: pgTypeKindQuery,
				values: [parsed.domainSchema, parsed.domainName],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "moveTypeToSchema":
			return {
				kind: "check",
				what: `${fileAt}: inspecting source type ${parsed.typeSchema}.${parsed.typeName}`,
				text: pgTypeKindQuery,
				values: [parsed.typeSchema, parsed.typeName],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "alterTableRls":
			return parsed.enabled
				? { kind: "alwaysRun" }
				: {
						kind: "check",
						what: `${fileAt}: inspecting relation ${parsed.tableSchema}.${parsed.tableName}`,
						text: relationKindQuery,
						values: [parsed.tableSchema, parsed.tableName],
						verdict: mustRunWhen((rows) => rows.length > 0)
					}
		case "revokeOnTable": {
			const cols = revokeColumnsOfFile(fileSql)
			const firstCol = cols[0]
			return firstCol !== undefined && cols.length === 1
				? {
						kind: "check",
						what: `${fileAt}: inspecting column ${parsed.tableSchema}.${parsed.tableName}.${firstCol}`,
						text: tableColumnExistsQuery,
						values: [parsed.tableSchema, parsed.tableName, firstCol],
						verdict: mustRunWhen((rows) => rows.length > 0)
					}
				: {
						kind: "check",
						what: `${fileAt}: inspecting relation ${parsed.tableSchema}.${parsed.tableName}`,
						text: relationKindQuery,
						values: [parsed.tableSchema, parsed.tableName],
						verdict: mustRunWhen((rows) => rows.length > 0)
					}
		}
		case "createFunction":
			return {
				kind: "check",
				what: `${fileAt}: inspecting function ${parsed.fnSchema}.${parsed.fnName}`,
				text: functionExistsQuery,
				values: [parsed.fnSchema, parsed.fnName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "createView":
			return {
				kind: "check",
				what: `${fileAt}: inspecting view ${parsed.viewSchema}.${parsed.viewName}`,
				text: relationKindQuery,
				values: [parsed.viewSchema, parsed.viewName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "createDomain":
			return {
				kind: "check",
				what: `${fileAt}: inspecting domain ${parsed.domainSchema}.${parsed.domainName}`,
				text: pgTypeKindQuery,
				values: [parsed.domainSchema, parsed.domainName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "createCompositeType":
			return {
				kind: "check",
				what: `${fileAt}: inspecting composite type ${parsed.typeSchema}.${parsed.typeName}`,
				text: pgTypeKindQuery,
				values: [parsed.typeSchema, parsed.typeName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "createSchema":
			return {
				kind: "check",
				what: `${fileAt}: inspecting schema ${parsed.schemaName}`,
				text: schemaExistsQuery,
				values: [parsed.schemaName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "createRole":
			return {
				kind: "check",
				what: `${fileAt}: inspecting role ${parsed.roleName}`,
				text: roleExistsQuery,
				values: [parsed.roleName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "createTable":
			return {
				kind: "check",
				what: `${fileAt}: inspecting table ${parsed.tableSchema}.${parsed.tableName}`,
				text: relationKindQuery,
				values: [parsed.tableSchema, parsed.tableName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "createIndex":
			return {
				kind: "check",
				what: `${fileAt}: inspecting index ${parsed.tableSchema}.${parsed.indexName}`,
				text: preFinalCreateIndexProbeQuery,
				values: [parsed.tableSchema, parsed.indexName, parsed.tableName],
				verdict: mustRunWhen(
					(rows) => rows.length === 1 && rows[0]?.[0] === "f" && rows[0][1] === "f"
				)
			}
		case "createPolicy":
			return {
				kind: "check",
				what: `${fileAt}: inspecting policy ${parsed.policyName} on ${parsed.tableSchema}.${parsed.tableName}`,
				text: policyExistsQuery,
				values: [parsed.tableSchema, parsed.tableName, parsed.policyName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "dropPolicy":
			return {
				kind: "check",
				what: `${fileAt}: inspecting policy ${parsed.policyName} on ${parsed.tableSchema}.${parsed.tableName}`,
				text: policyExistsQuery,
				values: [parsed.tableSchema, parsed.tableName, parsed.policyName],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "dropTable":
			return {
				kind: "check",
				what: `${fileAt}: inspecting table ${parsed.tableSchema}.${parsed.tableName}`,
				text: relationKindQuery,
				values: [parsed.tableSchema, parsed.tableName],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "dropDomain":
			return {
				kind: "check",
				what: `${fileAt}: inspecting domain ${parsed.domainSchema}.${parsed.domainName}`,
				text: pgTypeKindQuery,
				values: [parsed.domainSchema, parsed.domainName],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "dropType":
			return {
				kind: "check",
				what: `${fileAt}: inspecting type ${parsed.typeSchema}.${parsed.typeName}`,
				text: pgTypeKindQuery,
				values: [parsed.typeSchema, parsed.typeName],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "dropView":
			return {
				kind: "check",
				what: `${fileAt}: inspecting view ${parsed.viewSchema}.${parsed.viewName}`,
				text: relationKindQuery,
				values: [parsed.viewSchema, parsed.viewName],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "dropFunction":
			return {
				kind: "check",
				what: `${fileAt}: inspecting function ${parsed.signature}`,
				text: regprocedureExistsQuery,
				values: [parsed.signature],
				verdict: mustRunWhen((rows) => rows[0]?.[0] === "t")
			}
		case "actingForBlock":
			switch (parsed.check.kind) {
				case "alwaysRun":
					return { kind: "alwaysRun" }
				case "createFunction":
					return {
						kind: "check",
						what: `${fileAt}: inspecting function ${parsed.check.fnSchema}.${parsed.check.fnName}`,
						text: functionExistsQuery,
						values: [parsed.check.fnSchema, parsed.check.fnName],
						verdict: mustRunWhen((rows) => rows.length === 0)
					}
				case "createView":
					return {
						kind: "check",
						what: `${fileAt}: inspecting view ${parsed.check.viewSchema}.${parsed.check.viewName}`,
						text: relationKindQuery,
						values: [parsed.check.viewSchema, parsed.check.viewName],
						verdict: mustRunWhen((rows) => rows.length === 0)
					}
				case "dropFunction":
					return {
						kind: "check",
						what: `${fileAt}: inspecting function ${parsed.check.signature}`,
						text: regprocedureExistsQuery,
						values: [parsed.check.signature],
						verdict: mustRunWhen((rows) => rows[0]?.[0] === "t")
					}
				case "dropView":
					return {
						kind: "check",
						what: `${fileAt}: inspecting view ${parsed.check.viewSchema}.${parsed.check.viewName}`,
						text: relationKindQuery,
						values: [parsed.check.viewSchema, parsed.check.viewName],
						verdict: mustRunWhen((rows) => rows.length > 0)
					}
				case "revokeOnTable": {
					const cols = revokeColumnsOfFile(fileSql)
					const firstCol = cols[0]
					return firstCol !== undefined && cols.length === 1
						? {
								kind: "check",
								what: `${fileAt}: inspecting column ${parsed.check.tableSchema}.${parsed.check.tableName}.${firstCol}`,
								text: tableColumnExistsQuery,
								values: [parsed.check.tableSchema, parsed.check.tableName, firstCol],
								verdict: mustRunWhen((rows) => rows.length > 0)
							}
						: {
								kind: "check",
								what: `${fileAt}: inspecting relation ${parsed.check.tableSchema}.${parsed.check.tableName}`,
								text: relationKindQuery,
								values: [parsed.check.tableSchema, parsed.check.tableName],
								verdict: mustRunWhen((rows) => rows.length > 0)
							}
				}
			}
		case "addForeignKeyValid":
			return {
				kind: "check",
				what: `${fileAt}: inspecting constraint ${parsed.fk.tableSchema}.${parsed.fk.tableName}.${parsed.fk.constraintName}`,
				text: foreignKeyStateQuery,
				values: [
					parsed.fk.tableSchema,
					parsed.fk.tableName,
					parsed.fk.constraintName,
					pgArrayLiteral(parsed.fk.columns),
					pgArrayLiteral(parsed.fk.refColumns)
				],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "addCheckNotValid":
			return {
				kind: "check",
				what: `${fileAt}: inspecting check constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.constraintName}`,
				text: tableConstraintStateQuery,
				values: [parsed.tableSchema, parsed.tableName, parsed.constraintName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "addNotNullNotValid":
			return {
				kind: "check",
				what: `${fileAt}: inspecting not-null constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.constraintName}`,
				text: tableConstraintStateQuery,
				values: [parsed.tableSchema, parsed.tableName, parsed.constraintName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "addUniqueUsingIndex":
			return {
				kind: "check",
				what: `${fileAt}: inspecting unique constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.constraintName}`,
				text: tableConstraintStateQuery,
				values: [parsed.tableSchema, parsed.tableName, parsed.constraintName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "dropTableConstraint":
			return {
				kind: "check",
				what: `${fileAt}: inspecting constraint ${parsed.tableSchema}.${parsed.tableName}.${parsed.constraintName}`,
				text: tableConstraintStateQuery,
				values: [parsed.tableSchema, parsed.tableName, parsed.constraintName],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "addColumn":
			return {
				kind: "check",
				what: `${fileAt}: inspecting column ${parsed.tableSchema}.${parsed.tableName}.${parsed.columnName}`,
				text: preFinalAddColumnProbeQuery,
				values: [parsed.tableSchema, parsed.tableName, parsed.columnName],
				verdict: mustRunWhen(
					(rows) => rows.length === 1 && rows[0]?.[0] === "f" && rows[0][1] === "f"
				)
			}
		case "dropColumn":
			return {
				kind: "check",
				what: `${fileAt}: inspecting column ${parsed.tableSchema}.${parsed.tableName}.${parsed.columnName}`,
				text: tableColumnExistsQuery,
				values: [parsed.tableSchema, parsed.tableName, parsed.columnName],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
		case "addDomainCheckNotValid":
			return {
				kind: "check",
				what: `${fileAt}: inspecting domain constraint ${parsed.domainSchema}.${parsed.domainName}.${parsed.constraintName}`,
				text: domainConstraintStateQuery,
				values: [parsed.domainSchema, parsed.domainName, parsed.constraintName],
				verdict: mustRunWhen((rows) => rows.length === 0)
			}
		case "dropDomainConstraint":
			return {
				kind: "check",
				what: `${fileAt}: inspecting domain constraint ${parsed.domainSchema}.${parsed.domainName}.${parsed.constraintName}`,
				text: domainConstraintStateQuery,
				values: [parsed.domainSchema, parsed.domainName, parsed.constraintName],
				verdict: mustRunWhen((rows) => rows.length > 0)
			}
	}
}

/**
 * Static pre-flight execution plan for one pre-final transactional segment: `twoFlight` only when no file's
 * catalog probe target (table, relation, implicit index/sequence/array type, column, constraint, index, policy,
 * domain, type, function, schema, or role) can be created, dropped, renamed, or altered by an earlier file of the
 * same segment and no always-run or unclassified file (including `CREATE EXTENSION`, `CREATE OR REPLACE`,
 * `actingForBlock`, or `other`) precedes any probed file; every other segment runs `perFile` directly before sending
 * anything.
 */
export type PreFinalSegmentPlan =
	| {
			readonly kind: "twoFlight"
			readonly probes: ReadonlyArray<PreFinalCatalogProbeCheck>
	  }
	| { readonly kind: "perFile" }

const qualKey = (schema: string, name: string): string => `${schema}\0${name}`
const memberKey = (schema: string, owner: string, member: string): string =>
	`${schema}\0${owner}\0${member}`

const stripTrailingAsciiDigits = (name: string): string => {
	let end = name.length
	while (end > 0 && isAsciiDigit(name[end - 1] ?? "")) {
		end -= 1
	}
	return Str.slice(0, end)(name)
}

/** Whether `name` carries a PostgreSQL auto-generated table relation suffix (`_pkey`, `_key`, `_excl`, `_seq`) with optional collision digits. */
const isImplicitRelationSuffix = (name: string): boolean => {
	const stem = stripTrailingAsciiDigits(name)
	return (
		Str.endsWith("_pkey")(stem) ||
		Str.endsWith("_key")(stem) ||
		Str.endsWith("_excl")(stem) ||
		Str.endsWith("_seq")(stem)
	)
}

type UniqueUsingIndexRead =
	| { readonly kind: "index"; readonly name: string }
	| { readonly kind: "none" }

/** Reads the index name `<idx>` of `ALTER TABLE [ONLY] <qual> ADD CONSTRAINT <con> UNIQUE USING INDEX <idx>`. */
const uniqueUsingIndexNameOf = (sql: string): UniqueUsingIndexRead => {
	const afterAlter = matchSqlKeyword(sql, 0, "ALTER")
	const afterTable = Option.flatMap(afterAlter, (n) => matchSqlKeyword(sql, n, "TABLE"))
	if (Option.isNone(afterTable)) {
		return { kind: "none" }
	}
	let cursor = afterTable.value
	const afterOnly = matchSqlKeyword(sql, cursor, "ONLY")
	if (Option.isSome(afterOnly)) {
		cursor = afterOnly.value
	}
	const tblQual = readPgQualIdent(sql, cursor)
	if (tblQual.kind === "none") {
		return { kind: "none" }
	}
	const afterAdd = matchSqlKeyword(sql, tblQual.next, "ADD")
	const afterCon = Option.flatMap(afterAdd, (n) => matchSqlKeyword(sql, n, "CONSTRAINT"))
	if (Option.isNone(afterCon)) {
		return { kind: "none" }
	}
	const con = readPgIdent(sql, afterCon.value)
	if (con.kind === "none") {
		return { kind: "none" }
	}
	const afterUnique = matchSqlKeyword(sql, con.next, "UNIQUE")
	const afterUsing = Option.flatMap(afterUnique, (n) => matchSqlKeyword(sql, n, "USING"))
	const afterIndex = Option.flatMap(afterUsing, (n) => matchSqlKeyword(sql, n, "INDEX"))
	if (Option.isNone(afterIndex)) {
		return { kind: "none" }
	}
	const idx = readPgIdent(sql, afterIndex.value)
	if (idx.kind === "none" || !isSingleStatementEnd(sql, idx.next)) {
		return { kind: "none" }
	}
	return { kind: "index", name: idx.name }
}

type ImplicitWildcardState = "None" | "Schema" | "AnySchema"

/**
 * Scans a `CREATE TABLE` or `ALTER TABLE ... ADD COLUMN` statement outside strings/comments for explicit
 * `CONSTRAINT <name>` declarations (whose PK/UNIQUE/EXCLUDE forms create backing relations named `<name>`),
 * `LIKE`/`INHERITS`/`PARTITION OF` clauses (which can copy or clone arbitrary constraint/index names in the table's
 * schema), and `SEQUENCE NAME` identity options (which can create a sequence in any schema).
 */
const scanTableImplicitDecls = (
	sql: string
): Readonly<{
	readonly explicitConstraints: ReadonlyArray<string>
	readonly wildcard: ImplicitWildcardState
}> => {
	const explicitConstraints: Array<string> = []
	let wildcard: ImplicitWildcardState = "None"
	let prevWord = ""
	let i = 0
	while (i < sql.length) {
		const ch = sql[i] ?? ""
		if (ch === "-" && sql[i + 1] === "-") {
			const nl = Str.indexOf("\n")(Str.slice(i)(sql))
			i = Option.isSome(nl) ? i + nl.value + 1 : sql.length
			continue
		}
		if (ch === "/" && sql[i + 1] === "*") {
			let depth = 1
			i += 2
			while (i < sql.length && depth > 0) {
				if (sql[i] === "/" && sql[i + 1] === "*") {
					depth += 1
					i += 2
				} else if (sql[i] === "*" && sql[i + 1] === "/") {
					depth -= 1
					i += 2
				} else {
					i += 1
				}
			}
			continue
		}
		if (ch === '"') {
			prevWord = ""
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
			prevWord = ""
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
			prevWord = ""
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
					prevWord = ""
					i = j + 1 + close.value + tag.length
					continue
				}
			}
		}
		if (isPgIdentStart(ch)) {
			let j = i + 1
			while (j < sql.length && isPgIdentChar(sql[j] ?? "")) {
				j += 1
			}
			const word = Str.toUpperCase(Str.slice(i, j)(sql))
			i = j
			if (word === "CONSTRAINT") {
				const nextIdent = readPgIdent(sql, i)
				if (nextIdent.kind !== "none") {
					explicitConstraints.push(nextIdent.name)
					i = nextIdent.next
				}
				prevWord = ""
			} else if (word === "LIKE" || word === "INHERITS") {
				if (wildcard === "None") {
					wildcard = "Schema"
				}
				prevWord = word
			} else if (prevWord === "PARTITION" && word === "OF") {
				if (wildcard === "None") {
					wildcard = "Schema"
				}
				prevWord = word
			} else if (prevWord === "SEQUENCE" && word === "NAME") {
				wildcard = "AnySchema"
				prevWord = word
			} else {
				prevWord = word
			}
			continue
		}
		if (!isSqlSpace(ch)) {
			prevWord = ""
		}
		i += 1
	}
	return { explicitConstraints, wildcard }
}

export const planPreFinalTxSegment = (
	at: string,
	files: ReadonlyArray<Readonly<{ readonly file: string; readonly text: string }>>
): PreFinalSegmentPlan => {
	let sawAlwaysRun = false
	let sawFunctionMutation = false
	let anySchemaImplicitWildcard = false
	const schemas = new Set<string>()
	const roles = new Set<string>()
	const wholeTables = new Set<string>()
	const relations = new Set<string>()
	const tableColumns = new Set<string>()
	const tableIndexes = new Set<string>()
	const constraints = new Set<string>()
	const indexes = new Set<string>()
	const policies = new Set<string>()
	const wholeTypes = new Set<string>()
	const domainConstraints = new Set<string>()
	const functions = new Set<string>()
	const schemaCreatedImplicitRelations = new Set<string>()
	const schemaImplicitWildcard = new Set<string>()
	const schemaDroppedRelations = new Set<string>()
	const schemaArrayTypeMutations = new Set<string>()
	const explicitConstraints = new Set<string>()
	const probes: Array<PreFinalCatalogProbeCheck> = []

	const couldBeImplicitRelation = (schema: string, name: string): boolean =>
		anySchemaImplicitWildcard ||
		schemaImplicitWildcard.has(schema) ||
		schemaDroppedRelations.has(schema) ||
		(schemaCreatedImplicitRelations.has(schema) && isImplicitRelationSuffix(name)) ||
		explicitConstraints.has(qualKey(schema, name)) ||
		explicitConstraints.has(qualKey(schema, stripTrailingAsciiDigits(name)))

	const couldBeImplicitType = (schema: string, name: string): boolean =>
		wholeTypes.has(qualKey(schema, name)) ||
		(schemaArrayTypeMutations.has(schema) && Str.startsWith("_")(name)) ||
		couldBeImplicitRelation(schema, name)

	const recordArrayType = (schema: string, name: string): void => {
		wholeTypes.add(qualKey(schema, `_${name}`))
		schemaArrayTypeMutations.add(schema)
	}

	const recordTableImplicitObjects = (schema: string, table: string, sql: string): void => {
		const pkey = qualKey(schema, `${table}_pkey`)
		relations.add(pkey)
		indexes.add(pkey)
		schemaCreatedImplicitRelations.add(schema)
		const scanned = scanTableImplicitDecls(sql)
		if (scanned.wildcard === "AnySchema") {
			anySchemaImplicitWildcard = true
		} else if (scanned.wildcard === "Schema") {
			schemaImplicitWildcard.add(schema)
		}
		for (const cname of scanned.explicitConstraints) {
			const rel = qualKey(schema, cname)
			relations.add(rel)
			indexes.add(rel)
			explicitConstraints.add(rel)
			constraints.add(memberKey(schema, table, cname))
		}
	}

	for (const x of files) {
		const parsedFk = parseAddForeignKeyNotValid(x.text)
		const parsed: ParsedPreFinalDdl =
			parsedFk.kind === "addForeignKeyNotValid" ? { kind: "other" } : parsePreFinalDdl(x.text)
		const probe = preFinalCatalogProbeOf(`${at}/${x.file}`, x.text, parsedFk, parsed)
		if (probe.kind === "check") {
			if (sawAlwaysRun) {
				return { kind: "perFile" }
			}
			probes.push(probe)
		}

		if (parsedFk.kind === "addForeignKeyNotValid") {
			const tbl = qualKey(parsedFk.tableSchema, parsedFk.tableName)
			const con = memberKey(parsedFk.tableSchema, parsedFk.tableName, parsedFk.constraintName)
			if (
				wholeTables.has(tbl) ||
				relations.has(tbl) ||
				constraints.has(con) ||
				couldBeImplicitRelation(parsedFk.tableSchema, parsedFk.tableName)
			) {
				return { kind: "perFile" }
			}
			constraints.add(con)
			continue
		}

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
				sawAlwaysRun = true
				break
			case "moveTableToSchema":
			case "moveDomainToSchema":
			case "moveTypeToSchema":
			case "renameColumn":
			case "renameConstraint":
			case "renameIndex":
				return { kind: "perFile" }
			case "alterTableRls": {
				if (parsed.enabled) {
					sawAlwaysRun = true
					break
				}
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				if (
					relations.has(tbl) ||
					wholeTables.has(tbl) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.tableName)
				) {
					return { kind: "perFile" }
				}
				wholeTables.add(tbl)
				break
			}
			case "revokeOnTable": {
				if (revokeColumnsOfFile(x.text).length > 1) {
					return { kind: "perFile" }
				}
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				if (
					relations.has(tbl) ||
					wholeTables.has(tbl) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.tableName)
				) {
					return { kind: "perFile" }
				}
				wholeTables.add(tbl)
				break
			}
			case "createSchema":
				if (schemas.has(parsed.schemaName)) {
					return { kind: "perFile" }
				}
				schemas.add(parsed.schemaName)
				break
			case "createRole":
				if (roles.has(parsed.roleName)) {
					return { kind: "perFile" }
				}
				roles.add(parsed.roleName)
				break
			case "createTable": {
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				if (
					relations.has(tbl) ||
					wholeTables.has(tbl) ||
					couldBeImplicitType(parsed.tableSchema, parsed.tableName)
				) {
					return { kind: "perFile" }
				}
				wholeTables.add(tbl)
				relations.add(tbl)
				wholeTypes.add(tbl)
				recordArrayType(parsed.tableSchema, parsed.tableName)
				recordTableImplicitObjects(parsed.tableSchema, parsed.tableName, x.text)
				break
			}
			case "dropTable": {
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				if (
					relations.has(tbl) ||
					wholeTables.has(tbl) ||
					couldBeImplicitType(parsed.tableSchema, parsed.tableName)
				) {
					return { kind: "perFile" }
				}
				wholeTables.add(tbl)
				relations.add(tbl)
				wholeTypes.add(tbl)
				recordArrayType(parsed.tableSchema, parsed.tableName)
				schemaDroppedRelations.add(parsed.tableSchema)
				break
			}
			case "createView":
			case "dropView": {
				const v = qualKey(parsed.viewSchema, parsed.viewName)
				if (
					relations.has(v) ||
					wholeTables.has(v) ||
					couldBeImplicitType(parsed.viewSchema, parsed.viewName)
				) {
					return { kind: "perFile" }
				}
				relations.add(v)
				wholeTypes.add(v)
				recordArrayType(parsed.viewSchema, parsed.viewName)
				break
			}
			case "createDomain":
			case "dropDomain": {
				const d = qualKey(parsed.domainSchema, parsed.domainName)
				if (relations.has(d) || couldBeImplicitType(parsed.domainSchema, parsed.domainName)) {
					return { kind: "perFile" }
				}
				wholeTypes.add(d)
				recordArrayType(parsed.domainSchema, parsed.domainName)
				break
			}
			case "createCompositeType":
			case "dropType": {
				const t = qualKey(parsed.typeSchema, parsed.typeName)
				if (relations.has(t) || couldBeImplicitType(parsed.typeSchema, parsed.typeName)) {
					return { kind: "perFile" }
				}
				wholeTypes.add(t)
				relations.add(t)
				recordArrayType(parsed.typeSchema, parsed.typeName)
				break
			}
			case "addDomainCheckNotValid":
			case "dropDomainConstraint": {
				const d = qualKey(parsed.domainSchema, parsed.domainName)
				const dc = memberKey(parsed.domainSchema, parsed.domainName, parsed.constraintName)
				if (
					couldBeImplicitType(parsed.domainSchema, parsed.domainName) ||
					domainConstraints.has(dc)
				) {
					return { kind: "perFile" }
				}
				wholeTypes.add(d)
				domainConstraints.add(dc)
				break
			}
			case "addColumn": {
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				if (
					wholeTables.has(tbl) ||
					relations.has(tbl) ||
					tableColumns.has(tbl) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.tableName)
				) {
					return { kind: "perFile" }
				}
				wholeTables.add(tbl)
				tableColumns.add(tbl)
				recordTableImplicitObjects(parsed.tableSchema, parsed.tableName, x.text)
				break
			}
			case "dropColumn": {
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				if (
					wholeTables.has(tbl) ||
					relations.has(tbl) ||
					tableColumns.has(tbl) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.tableName)
				) {
					return { kind: "perFile" }
				}
				wholeTables.add(tbl)
				tableColumns.add(tbl)
				schemaDroppedRelations.add(parsed.tableSchema)
				break
			}
			case "addCheckNotValid": {
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				const con = memberKey(parsed.tableSchema, parsed.tableName, parsed.constraintName)
				if (
					wholeTables.has(tbl) ||
					relations.has(tbl) ||
					constraints.has(con) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.tableName)
				) {
					return { kind: "perFile" }
				}
				wholeTables.add(tbl)
				constraints.add(con)
				break
			}
			case "addNotNullNotValid": {
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				const con = memberKey(parsed.tableSchema, parsed.tableName, parsed.constraintName)
				if (
					wholeTables.has(tbl) ||
					relations.has(tbl) ||
					constraints.has(con) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.tableName)
				) {
					return { kind: "perFile" }
				}
				constraints.add(con)
				tableColumns.add(tbl)
				break
			}
			case "addUniqueUsingIndex": {
				const idxRead = uniqueUsingIndexNameOf(x.text)
				if (idxRead.kind === "none") {
					return { kind: "perFile" }
				}
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				const con = memberKey(parsed.tableSchema, parsed.tableName, parsed.constraintName)
				const idxRel = qualKey(parsed.tableSchema, idxRead.name)
				const conRel = qualKey(parsed.tableSchema, parsed.constraintName)
				if (
					wholeTables.has(tbl) ||
					relations.has(tbl) ||
					tableIndexes.has(tbl) ||
					constraints.has(con) ||
					relations.has(idxRel) ||
					indexes.has(idxRel) ||
					relations.has(conRel) ||
					indexes.has(conRel) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.tableName) ||
					couldBeImplicitRelation(parsed.tableSchema, idxRead.name) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.constraintName)
				) {
					return { kind: "perFile" }
				}
				constraints.add(con)
				tableIndexes.add(tbl)
				relations.add(idxRel)
				indexes.add(idxRel)
				relations.add(conRel)
				indexes.add(conRel)
				break
			}
			case "addForeignKeyValid": {
				const tbl = qualKey(parsed.fk.tableSchema, parsed.fk.tableName)
				const con = memberKey(parsed.fk.tableSchema, parsed.fk.tableName, parsed.fk.constraintName)
				if (
					wholeTables.has(tbl) ||
					relations.has(tbl) ||
					constraints.has(con) ||
					couldBeImplicitRelation(parsed.fk.tableSchema, parsed.fk.tableName)
				) {
					return { kind: "perFile" }
				}
				constraints.add(con)
				break
			}
			case "dropTableConstraint": {
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				const con = memberKey(parsed.tableSchema, parsed.tableName, parsed.constraintName)
				const conRel = qualKey(parsed.tableSchema, parsed.constraintName)
				if (
					wholeTables.has(tbl) ||
					relations.has(tbl) ||
					constraints.has(con) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.tableName)
				) {
					return { kind: "perFile" }
				}
				wholeTables.add(tbl)
				constraints.add(con)
				tableColumns.add(tbl)
				tableIndexes.add(tbl)
				relations.add(conRel)
				indexes.add(conRel)
				schemaDroppedRelations.add(parsed.tableSchema)
				break
			}
			case "createIndex": {
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				const idxRel = qualKey(parsed.tableSchema, parsed.indexName)
				if (
					wholeTables.has(tbl) ||
					relations.has(tbl) ||
					tableIndexes.has(tbl) ||
					relations.has(idxRel) ||
					indexes.has(idxRel) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.tableName) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.indexName)
				) {
					return { kind: "perFile" }
				}
				indexes.add(idxRel)
				relations.add(idxRel)
				tableIndexes.add(tbl)
				break
			}
			case "createPolicy":
			case "dropPolicy": {
				const tbl = qualKey(parsed.tableSchema, parsed.tableName)
				const pol = memberKey(parsed.tableSchema, parsed.tableName, parsed.policyName)
				if (
					wholeTables.has(tbl) ||
					relations.has(tbl) ||
					policies.has(pol) ||
					couldBeImplicitRelation(parsed.tableSchema, parsed.tableName)
				) {
					return { kind: "perFile" }
				}
				policies.add(pol)
				break
			}
			case "createFunction": {
				const fn = qualKey(parsed.fnSchema, parsed.fnName)
				if (sawFunctionMutation || functions.has(fn)) {
					return { kind: "perFile" }
				}
				functions.add(fn)
				break
			}
			case "dropFunction":
				if (sawFunctionMutation || functions.size > 0) {
					return { kind: "perFile" }
				}
				sawFunctionMutation = true
				break
			case "actingForBlock":
				switch (parsed.check.kind) {
					case "alwaysRun":
						sawAlwaysRun = true
						break
					case "createFunction": {
						const fn = qualKey(parsed.check.fnSchema, parsed.check.fnName)
						if (sawFunctionMutation || functions.has(fn)) {
							return { kind: "perFile" }
						}
						functions.add(fn)
						sawAlwaysRun = true
						break
					}
					case "createView":
					case "dropView": {
						const v = qualKey(parsed.check.viewSchema, parsed.check.viewName)
						if (
							relations.has(v) ||
							wholeTables.has(v) ||
							couldBeImplicitType(parsed.check.viewSchema, parsed.check.viewName)
						) {
							return { kind: "perFile" }
						}
						relations.add(v)
						wholeTypes.add(v)
						recordArrayType(parsed.check.viewSchema, parsed.check.viewName)
						sawAlwaysRun = true
						break
					}
					case "dropFunction":
						if (sawFunctionMutation || functions.size > 0) {
							return { kind: "perFile" }
						}
						sawFunctionMutation = true
						sawAlwaysRun = true
						break
					case "revokeOnTable": {
						if (revokeColumnsOfFile(x.text).length > 1) {
							return { kind: "perFile" }
						}
						const tbl = qualKey(parsed.check.tableSchema, parsed.check.tableName)
						if (
							relations.has(tbl) ||
							wholeTables.has(tbl) ||
							couldBeImplicitRelation(parsed.check.tableSchema, parsed.check.tableName)
						) {
							return { kind: "perFile" }
						}
						wholeTables.add(tbl)
						sawAlwaysRun = true
						break
					}
				}
				break
		}
	}

	return { kind: "twoFlight", probes }
}

/**
 * Exact catalog-verifying per-file execution of a pre-final transactional segment: checks each file against
 * `pg_catalog` immediately before deciding whether to skip or run it, taking zero locks on already-applied objects.
 */
const runPreFinalTxSegmentPerFile = (
	db: PipelinedConnection,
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
			const parsedSegment: ReadonlyArray<ParsedPreFinalDdl> = Arr.map(files, (f) =>
				parseAddForeignKeyNotValid(f.text).kind === "addForeignKeyNotValid"
					? ({ kind: "other" } as const)
					: parsePreFinalDdl(f.text)
			)
			const outcome = yield* Effect.result(
				Effect.gen(function* () {
					for (let idx = 0; idx < files.length; idx += 1) {
						const x = files[idx]
						if (x === undefined) {
							continue
						}
						const parsedFk = parseAddForeignKeyNotValid(x.text)
						if (parsedFk.kind === "addForeignKeyNotValid") {
							const state = yield* checkExistingForeignKey(db, `${at}/${x.file}`, parsedFk)
							if (state === "matches") {
								continue
							}
						} else {
							const parsedDdl = parsedSegment[idx] ?? parsePreFinalDdl(x.text)
							const later = Arr.drop(parsedSegment, idx + 1)
							if (
								yield* shouldSkipPreFinalDdl(db, root, `${at}/${x.file}`, x.text, parsedDdl, later)
							) {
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

/**
 * Runs one pre-final transactional segment in 2 RTTs on first application for statically qualified segments and
 * per-file otherwise: `planPreFinalTxSegment` rejects any segment with intra-segment probe-target mutation (including
 * implicit indexes, identity sequences, array types, and `UNIQUE USING INDEX` renames) or an always-run/unclassified
 * file before a probed file up front before sending anything; for qualified segments, Flight 1 opens the transaction
 * (`BEGIN`) and runs all read-only catalog probes (zero user-table locks); if every probe answers `MustRun`, Flight 2
 * writes `SET LOCAL lock_timeout; ...files; COMMIT` ONCE with zero second pass on server errors (every non-55P03
 * failure maps directly through `faultOf`). Only `55P03` retries with fresh probes.
 *
 * Kill / disconnect contract once Flight 2 is written: because Flight 2 pipelines `SET LOCAL lock_timeout`, every
 * file of the segment, and `COMMIT` in one write burst, once sent the segment either commits whole or rolls back
 * whole. It commits only if every lock it requests is granted within the attempt's `lock_timeout` (at most 1 s;
 * `lock_timeout` bounds each lock wait, not how long a statement runs), every statement succeeds, and PostgreSQL
 * reaches `COMMIT` before it notices the lost client; otherwise it rolls back whole. On connection loss during
 * Flight 2, `grizzle migrate` exits 70 (`GZ0922`) naming `bounding migration lock wait` when the loss occurs before
 * the `SET LOCAL` reply, the first file whose reply was lost when a file reply was lost, or `committing pre-online
 * statements` when every file reply arrived and only the `COMMIT` reply was lost—even if PostgreSQL committed the
 * segment. In both outcomes, the next `grizzle migrate` run reads the catalog during Flight 1's read-only probes
 * (deferring to per-file checks and skipping any already-applied files without taking table locks) and converges to
 * the exact final catalog, rows, and history.
 */
const runPreFinalTxSegment = (
	metered: MeteredConnection,
	root: string,
	at: string,
	files: Arr.NonEmptyReadonlyArray<FolderFile>,
	until: bigint
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const plan = planPreFinalTxSegment(at, files)
		if (plan.kind === "perFile") {
			return yield* runPreFinalTxSegmentPerFile(metered.connection, root, at, files, until)
		}
		const rollback = Effect.ignore(
			utility(metered.connection, "rolling back the migration", "ROLLBACK")
		)
		const runAttempt = (refusals: number): Effect.Effect<void, CliError> =>
			Effect.gen(function* () {
				const probeFlight = yield* executeFlight(metered, (f) => ({
					begin: f.utility("beginning the migration", "BEGIN ISOLATION LEVEL READ COMMITTED"),
					checks: Arr.map(plan.probes, (probe) => ({
						probe,
						handle: f.statement(probe.what, probe.text, probe.values)
					}))
				}))
				yield* probeFlight.begin.answer
				for (const { probe, handle } of probeFlight.checks) {
					const ans = yield* handle.answer.pipe(Effect.tapError(() => rollback))
					if (probe.verdict(ans.rows) === "DeferPerFile") {
						yield* utility(metered.connection, "ending pre-flight probe transaction", "ROLLBACK")
						return yield* runPreFinalTxSegmentPerFile(metered.connection, root, at, files, until)
					}
				}
				const remainingMillis = attemptLockTimeoutMillis(until - (yield* Clock.monotonicTimeNanos))
				const flight = yield* executeFlight(metered, (f) => ({
					timeout: f.utility(
						"bounding migration lock wait",
						`SET LOCAL lock_timeout = '${String(remainingMillis)}ms'`
					),
					fileHandles: Arr.map(files, (x) => ({
						file: x,
						handle: f.add({
							kind: "utility",
							sql: x.text,
							onFailure: (failure) =>
								isLockNotAvailable(failure)
									? cliError(new Busy({ root, refusals: 1 }))
									: faultOf(`${at}/${x.file}`, failure)
						})
					})),
					commit: f.utility("committing pre-online statements", "COMMIT")
				}))
				yield* flight.timeout.answer
				for (const { file, handle } of flight.fileHandles) {
					const outcome = yield* handle.outcome
					if (outcome.tag !== "Failed") {
						continue
					}
					const failure = outcome.failure
					if (isLockNotAvailable(failure)) {
						const now = yield* Clock.monotonicTimeNanos
						if (now < until) {
							yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
							return yield* runAttempt(refusals + 1)
						}
						return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
					}
					return yield* faultOf(`${at}/${file.file}`, failure)
				}
				const committed = yield* flight.commit.answer
				if (committed.command !== "COMMIT") {
					return yield* cliError(
						new DatabaseFault({
							detail: `committing pre-online statements: COMMIT answered ${committed.command}`
						})
					)
				}
			})
		return yield* runAttempt(0)
	})

const runNoTransactionFile = (
	metered: MeteredConnection,
	at: string,
	file: FolderFile
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const db = metered.connection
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
			const flight = yield* executeFlight(metered, (f) => ({
				drop: f.utility(fileAt, dropSql),
				remaining: f.statement(
					`${fileAt}: verifying ${parsed.indexSchema}.${parsed.indexName} is dropped`,
					indexStateQuery,
					[parsed.indexSchema, parsed.indexName]
				)
			}))
			yield* flight.drop.answer
			const remaining = yield* flight.remaining.answer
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
		const built = yield* executeFlight(metered, (f) => ({
			build: f.utility(fileAt, file.text),
			verified: f.statement(
				`${fileAt}: verifying ${parsed.tableSchema}.${parsed.indexName} is valid`,
				indexStateQuery,
				[parsed.tableSchema, parsed.indexName]
			)
		}))
		yield* built.build.answer
		const verified = yield* built.verified.answer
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

type OnlineFolderResult =
	| { readonly kind: "applied"; readonly drained: ReadonlyArray<MigrateDrained> }
	| { readonly kind: "alreadyApplied" }

const commitOnlineFolder = (
	metered: MeteredConnection,
	root: string,
	h: AdminHistory,
	earlier: ReadonlyArray<Folder>,
	f: Folder,
	finalTxFiles: ReadonlyArray<FolderFile>,
	until: bigint,
	retiringSchemas: ReadonlySet<string>,
	retiringSchemasAfter: ReadonlySet<string>,
	migrateDrain: MigrateDrain
): Effect.Effect<OnlineFolderResult, CliError> => {
	const db = metered.connection
	const at = `migrations/${root}/${f.folder}`
	const rollback = Effect.ignore(utility(db, "rolling back the migration", "ROLLBACK"))
	const run = (refusals: number): Effect.Effect<OnlineFolderResult, CliError> =>
		Effect.gen(function* () {
			const remainingMillis = attemptLockTimeoutMillis(until - (yield* Clock.monotonicTimeNanos))
			const entered = yield* executeFlight(metered, (fl) => ({
				begin: fl.utility("beginning the migration", "BEGIN ISOLATION LEVEL READ COMMITTED"),
				timeout: fl.utility(
					"bounding migration lock wait",
					`SET LOCAL lock_timeout = '${String(remainingMillis)}ms'`
				),
				savepoint: fl.utility(`${root}: marking the lock's savepoint`, "SAVEPOINT grizzle__lock"),
				lock: fl.utility(`${root}: taking the history lock`, h.lock.utility),
				release: fl.utility(
					`${root}: releasing the lock's savepoint`,
					"RELEASE SAVEPOINT grizzle__lock"
				),
				foreign: fl.statement(
					`${root}: reading what its role owns outside it`,
					h.ownerForeign.text,
					[]
				),
				generations: fl.statement(`${root}: reading the generations`, h.generations.text, []),
				applied: fl.statement(`${root}: reading the applied receipts`, h.applied.text, []),
				accepted: fl.statement(`${root}: reading the accepted contracts`, h.accepted.text, []),
				installation: fl.statement(`${root}: reading the installation`, h.installation.text, []),
				members: fl.statement(`${at}: reading the contract members`, h.members.text, []),
				grantable: fl.statement(
					`${root}: reading whether CONNECT is grantable`,
					h.connectGrantable.text,
					[]
				),
				live: fl.statement(`${root}: reading the leases`, h.live.text, [])
			}))
			yield* entered.begin.answer
			yield* entered.timeout.answer.pipe(Effect.tapError(() => rollback))
			yield* entered.savepoint.answer.pipe(Effect.tapError(() => rollback))
			const lockOutcome = yield* entered.lock.outcome
			if (lockOutcome.tag === "Failed") {
				const asked = yield* lockRefusal(root)(lockOutcome.failure).pipe(
					Effect.tapError(() => rollback)
				)
				if (asked === "held") {
					yield* utility(db, `${root}: rolling back a refused lock`, "ROLLBACK")
					const now = yield* Clock.monotonicTimeNanos
					if (now >= until) {
						return yield* cliError(new Busy({ root, refusals: refusals + 1 }))
					}
					yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - now)))
					return yield* run(refusals + 1)
				}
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
					yield* entered.release.answer
					const foreign = yield* entered.foreign.answer
					const recorded = yield* entered.generations.answer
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
					const applied = yield* entered.applied.answer
					const names = Arr.map(earlier, (folder) => folder.folder)
					const through = [...names, f.folder]
					const alreadyApplied = sameStringList(Arr.take(folders, through.length), through)
					yield* verifyFencedRows(
						root,
						foreign.rows,
						alreadyApplied ? retiringSchemasAfter : retiringSchemas
					)
					if (alreadyApplied) {
						return { kind: "alreadyApplied" as const }
					}
					if (!sameStringList(folders, names)) {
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
					const acceptedAns = yield* entered.accepted.answer
					const instAns = yield* entered.installation.answer
					const membersAns = yield* entered.members.answer
					const grantableAns = yield* entered.grantable.answer
					let liveRows = (yield* entered.live.answer).rows
					const { stated } = f
					const serve = yield* verifyStatedFrom(
						h,
						at,
						previous.value.stated,
						recorded.rows,
						acceptedAns.rows,
						instAns.rows,
						membersAns.rows,
						"advance"
					)
					const retired = Arr.filter(
						previous.value.stated.accepted,
						(c) => !Arr.some(stated.accepted, (n) => n.id === c.id)
					)
					if (Arr.isReadonlyArrayNonEmpty(retired)) {
						const barrier = yield* executeFlight(metered, (fl) => ({
							lock: fl.add({
								kind: "utility",
								sql: h.retirement.lock.utility,
								onFailure: (failure) =>
									isLockNotAvailable(failure)
										? cliError(new RetirementBusy({ at, contracts: Arr.map(retired, (c) => c.id) }))
										: faultOf(`${root}: taking the retirement barrier`, failure)
							}),
							live: fl.statement(`${root}: reading the leases`, h.live.text, [])
						}))
						yield* barrier.lock.answer
						liveRows = (yield* barrier.live.answer).rows
					}
					if (grantableAns.rows[0]?.[0] !== "t") {
						return yield* cliError(new ConnectNotGrantable({ at }))
					}
					const leasePlan = planLeaseDrain(stated.accepted, liveRows, migrateDrain)
					if (leasePlan.kind === "refused") {
						return yield* cliError(new Leased({ at, deployments: leasePlan.deployments }))
					}
					const writeSteps: Array<JudgedStep> = []
					const drained: Array<MigrateDrained> = []
					for (const d of leasePlan.toDrain) {
						writeSteps.push(
							uncheckedStep(
								statementStep(`${root}: draining ${d.deployment}`, h.drain.text, [d.deployment])
							)
						)
						drained.push({ root, deployment: d.deployment, leases: d.leases })
					}
					appendFolderWriteSteps(
						writeSteps,
						root,
						h,
						f,
						finalTxFiles,
						stated,
						applied.rows.length,
						[
							statementStep(`${root}: serving ${f.folder}`, serve.text, []),
							statementStep(`${root}: setting the advice mode`, h.adviceMode.text, [stated.advice])
						]
					)
					yield* runJudgedSteps(metered, writeSteps)
					return { kind: "applied" as const, drained }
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
			if (outcome.success.kind === "alreadyApplied") {
				yield* utility(db, "ending a no-op", "ROLLBACK")
				return { kind: "alreadyApplied" as const }
			}
			const committed = yield* utility(db, "committing the migration", "COMMIT")
			if (committed.command !== "COMMIT") {
				return yield* cliError(
					new DatabaseFault({
						detail: `committing the migration: COMMIT answered ${committed.command}`
					})
				)
			}
			return outcome.success
		})
	return run(0)
}

/**
 * Applies one pending migration folder containing `-- grizzle: no-transaction` files (e.g. `CREATE INDEX
 * CONCURRENTLY`): acquires a session advisory lock for the installation, runs pre-final transactional segments (2 RTTs
 * on first application, exact catalog-verified per-file replay on resume) and non-transactional index builds
 * (inspecting before building so already-valid indexes return with zero lock, dropping invalid leftovers in their own
 * flight, and pipelining build + post-build verification), and finishes in one atomic history-locked commit
 * transaction recording all contracts, generation, and receipts.
 */
const applyOnlineFolder = (
	metered: MeteredConnection,
	root: string,
	h: AdminHistory,
	earlier: ReadonlyArray<Folder>,
	f: Folder,
	until: bigint,
	retiringSchemas: ReadonlySet<string>,
	retiringSchemasAfter: ReadonlySet<string>,
	migrateDrain: MigrateDrain
): Effect.Effect<OnlineFolderResult, CliError> =>
	Effect.gen(function* () {
		const recordedRows = yield* acquireOnlineAdvisoryLock(metered, root, h, until)
		const folders = Arr.map(recordedRows, ([, folder = ""]) => folder)
		const through = [...Arr.map(earlier, (folder) => folder.folder), f.folder]
		if (
			folders.length >= through.length &&
			Arr.every(Arr.zip(Arr.take(folders, through.length), through), ([x, y]) => x === y)
		) {
			return { kind: "alreadyApplied" as const }
		}
		const at = `migrations/${root}/${f.folder}`
		yield* verifyOnlineFolderResumable(at, f.files)
		const { preSegments, finalTxFiles } = partitionOnlineFiles(f.files)
		for (const segment of preSegments) {
			if (segment.kind === "tx") {
				yield* runPreFinalTxSegment(metered, root, at, segment.files, until)
			} else {
				yield* runNoTransactionFile(metered, at, segment.file)
			}
		}
		return yield* commitOnlineFolder(
			metered,
			root,
			h,
			earlier,
			f,
			finalTxFiles,
			until,
			retiringSchemas,
			retiringSchemasAfter,
			migrateDrain
		)
	}).pipe(Effect.scoped)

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

type EnterResult =
	| { readonly kind: "contended"; readonly root: string }
	| {
			readonly kind: "entered"
			readonly locked: ReadonlyArray<Locked>
			readonly lockSavepoint: LockSavepointState
	  }

/**
 * Opens the migration transaction (`BEGIN`, `SET LOCAL lock_timeout`), takes every installation's history lock NOWAIT,
 * checks the owner fence (`ownerForeign`) in one shared verification loop across every branch, and reads locked
 * installations' history tables in O(1) pipelined round trips: 1 RTT when all installations are installed or when a
 * single installation is fresh.
 */
const enterTransaction = (
	metered: MeteredConnection,
	byRoot: ReadonlyArray<Loaded>,
	freshRoots: Set<string>,
	remainingMillis: number
): Effect.Effect<EnterResult, CliError> =>
	Effect.gen(function* () {
		const db = metered.connection
		const rollback = Effect.ignore(utility(db, "rolling back the migration", "ROLLBACK"))
		const beginStep = utilityStep("beginning the migration", "BEGIN ISOLATION LEVEL READ COMMITTED")
		const timeoutStep = utilityStep(
			"bounding migration lock wait",
			`SET LOCAL lock_timeout = '${String(remainingMillis)}ms'`
		)
		const checkFences = (
			fences: ReadonlyArray<{
				readonly root: string
				readonly rows: ReadonlyArray<ReadonlyArray<string>>
			}>,
			retiringSchemas: ReadonlySet<string>
		): Effect.Effect<void, CliError> =>
			Effect.gen(function* () {
				for (const fence of fences) {
					yield* verifyFencedRows(fence.root, fence.rows, retiringSchemas).pipe(
						Effect.tapError(() => rollback)
					)
				}
			})

		const readLockedSnapshotAfterLock = (
			root: string,
			h: AdminHistory,
			connectGrantability: ConnectGrantability
		): Effect.Effect<LockedSnapshot, CliError> =>
			Effect.gen(function* () {
				const hist = yield* executeFlight(metered, (f) => ({
					release: f.utility(
						`${root}: releasing the lock's savepoint`,
						"RELEASE SAVEPOINT grizzle__lock"
					),
					generations: f.statement(`${root}: reading the generations`, h.generations.text, []),
					applied: f.statement(`${root}: reading the applied receipts`, h.applied.text, []),
					accepted: f.statement(`${root}: reading the accepted contracts`, h.accepted.text, []),
					installation: f.statement(`${root}: reading the installation`, h.installation.text, []),
					members: f.statement(`${root}: reading the contract members`, h.members.text, []),
					live: f.statement(`${root}: reading the leases`, h.live.text, [])
				}))
				yield* hist.release.answer.pipe(Effect.tapError(() => rollback))
				const generations = (yield* hist.generations.answer.pipe(Effect.tapError(() => rollback)))
					.rows
				const applied = (yield* hist.applied.answer.pipe(Effect.tapError(() => rollback))).rows
				const accepted = (yield* hist.accepted.answer.pipe(Effect.tapError(() => rollback))).rows
				const installation = (yield* hist.installation.answer.pipe(Effect.tapError(() => rollback)))
					.rows
				const members = (yield* hist.members.answer.pipe(Effect.tapError(() => rollback))).rows
				const live = (yield* hist.live.answer.pipe(Effect.tapError(() => rollback))).rows
				return {
					generations,
					applied,
					accepted,
					installation,
					members,
					connectGrantability,
					live
				}
			})

		const enterInstalled = (): Effect.Effect<
			EnterResult | { readonly kind: "retryFresh" },
			CliError
		> =>
			Effect.gen(function* () {
				const flight = yield* executeFlight(metered, (f) => ({
					begin: f.add(beginStep),
					timeout: f.add(timeoutStep),
					locks: Arr.map(byRoot, (l) => ({
						loaded: l,
						savepoint: f.utility(
							`${l.root}: marking the lock's savepoint`,
							"SAVEPOINT grizzle__lock"
						),
						lock: f.utility(`${l.root}: taking the history lock`, l.admin.history.lock.utility),
						release: f.utility(
							`${l.root}: releasing the lock's savepoint`,
							"RELEASE SAVEPOINT grizzle__lock"
						)
					})),
					fences: Arr.map(byRoot, (l) => ({
						loaded: l,
						foreign: f.statement(
							`${l.root}: reading what its role owns outside it`,
							l.admin.history.ownerForeign.text,
							[]
						)
					})),
					histories: Arr.map(byRoot, (l) => {
						const h = l.admin.history
						return {
							loaded: l,
							generations: f.statement(
								`${l.root}: reading the generations`,
								h.generations.text,
								[]
							),
							applied: f.statement(`${l.root}: reading the applied receipts`, h.applied.text, []),
							accepted: f.statement(
								`${l.root}: reading the accepted contracts`,
								h.accepted.text,
								[]
							),
							installation: f.statement(
								`${l.root}: reading the installation`,
								h.installation.text,
								[]
							),
							members: f.statement(`${l.root}: reading the contract members`, h.members.text, []),
							grantable: f.statement(
								`${l.root}: reading whether CONNECT is grantable`,
								h.connectGrantable.text,
								[]
							),
							live: f.statement(`${l.root}: reading the leases`, h.live.text, [])
						}
					})
				}))
				yield* flight.begin.answer
				yield* flight.timeout.answer.pipe(Effect.tapError(() => rollback))
				for (const item of flight.locks) {
					yield* item.savepoint.answer.pipe(Effect.tapError(() => rollback))
					const lockOut = yield* item.lock.outcome
					if (lockOut.tag === "Failed") {
						const asked = yield* lockRefusal(item.loaded.root)(lockOut.failure).pipe(
							Effect.tapError(() => rollback)
						)
						if (asked === "held") {
							return { kind: "contended" as const, root: item.loaded.root }
						}
						yield* rollback
						freshRoots.add(item.loaded.root)
						return { kind: "retryFresh" as const }
					}
					yield* item.release.answer.pipe(Effect.tapError(() => rollback))
				}
				const fenceRows: Array<{
					readonly root: string
					readonly rows: ReadonlyArray<ReadonlyArray<string>>
				}> = []
				for (const item of flight.fences) {
					const foreign = yield* item.foreign.answer.pipe(Effect.tapError(() => rollback))
					fenceRows.push({ root: item.loaded.root, rows: foreign.rows })
				}
				const locked: Array<Locked> = []
				for (const item of flight.histories) {
					const genAns = yield* item.generations.answer.pipe(Effect.tapError(() => rollback))
					const appliedAns = yield* item.applied.answer.pipe(Effect.tapError(() => rollback))
					const acceptedAns = yield* item.accepted.answer.pipe(Effect.tapError(() => rollback))
					const instAns = yield* item.installation.answer.pipe(Effect.tapError(() => rollback))
					const membersAns = yield* item.members.answer.pipe(Effect.tapError(() => rollback))
					const grantableAns = yield* item.grantable.answer.pipe(Effect.tapError(() => rollback))
					const liveAns = yield* item.live.answer.pipe(Effect.tapError(() => rollback))
					locked.push({
						...item.loaded,
						state: {
							kind: "locked",
							snapshot: {
								generations: genAns.rows,
								applied: appliedAns.rows,
								accepted: acceptedAns.rows,
								installation: instAns.rows,
								members: membersAns.rows,
								connectGrantability: connectGrantabilityOf(grantableAns.rows),
								live: liveAns.rows
							}
						}
					})
				}
				yield* checkFences(fenceRows, retiringSchemasOfLocked(locked))
				return { kind: "entered" as const, locked, lockSavepoint: "Clear" }
			})

		if (freshRoots.size === 0) {
			const fast = yield* enterInstalled()
			if (fast.kind !== "retryFresh") {
				return fast
			}
		}

		const only = byRoot[0]
		if (byRoot.length === 1 && only !== undefined) {
			const h = only.admin.history
			const flight = yield* executeFlight(metered, (f) => ({
				begin: f.add(beginStep),
				timeout: f.add(timeoutStep),
				foreign: f.statement(
					`${only.root}: reading what its role owns outside it`,
					h.ownerForeign.text,
					[]
				),
				grantable: f.statement(
					`${only.root}: reading whether CONNECT is grantable`,
					h.connectGrantable.text,
					[]
				),
				savepoint: f.utility(
					`${only.root}: marking the lock's savepoint`,
					"SAVEPOINT grizzle__lock"
				),
				lock: f.utility(`${only.root}: taking the history lock`, h.lock.utility)
			}))
			yield* flight.begin.answer
			yield* flight.timeout.answer.pipe(Effect.tapError(() => rollback))
			const foreign = yield* flight.foreign.answer.pipe(Effect.tapError(() => rollback))
			const grantable = yield* flight.grantable.answer.pipe(Effect.tapError(() => rollback))
			const connectGrantability = connectGrantabilityOf(grantable.rows)
			yield* flight.savepoint.answer.pipe(Effect.tapError(() => rollback))
			const lockOut = yield* flight.lock.outcome
			if (lockOut.tag === "Failed") {
				const asked = yield* lockRefusal(only.root)(lockOut.failure).pipe(
					Effect.tapError(() => rollback)
				)
				if (asked === "held") {
					return { kind: "contended" as const, root: only.root }
				}
				yield* checkFences([{ root: only.root, rows: foreign.rows }], new Set<string>())
				return {
					kind: "entered" as const,
					locked: [
						{
							...only,
							state: { kind: "fresh", connectGrantability }
						}
					],
					lockSavepoint: "Standing"
				}
			}
			const snapshot = yield* readLockedSnapshotAfterLock(only.root, h, connectGrantability)
			const lockedOnly: ReadonlyArray<Locked> = [{ ...only, state: { kind: "locked", snapshot } }]
			yield* checkFences(
				[{ root: only.root, rows: foreign.rows }],
				retiringSchemasOfLocked(lockedOnly)
			)
			return {
				kind: "entered" as const,
				locked: lockedOnly,
				lockSavepoint: "Clear"
			}
		}

		const initFlight = yield* executeFlight(metered, (f) => ({
			begin: f.add(beginStep),
			timeout: f.add(timeoutStep),
			roots: Arr.map(byRoot, (l) => ({
				loaded: l,
				foreign: f.statement(
					`${l.root}: reading what its role owns outside it`,
					l.admin.history.ownerForeign.text,
					[]
				),
				grantable: f.statement(
					`${l.root}: reading whether CONNECT is grantable`,
					l.admin.history.connectGrantable.text,
					[]
				)
			}))
		}))
		yield* initFlight.begin.answer
		yield* initFlight.timeout.answer.pipe(Effect.tapError(() => rollback))
		const initRoots: Array<{
			readonly loaded: Loaded
			readonly foreignRows: ReadonlyArray<ReadonlyArray<string>>
			readonly connectGrantability: ConnectGrantability
		}> = []
		for (const item of initFlight.roots) {
			const foreign = yield* item.foreign.answer.pipe(Effect.tapError(() => rollback))
			const grantable = yield* item.grantable.answer.pipe(Effect.tapError(() => rollback))
			initRoots.push({
				loaded: item.loaded,
				foreignRows: foreign.rows,
				connectGrantability: connectGrantabilityOf(grantable.rows)
			})
		}

		const locked: Array<Locked> = []
		let lockSavepoint: LockSavepointState = "Clear"
		for (const item of initRoots) {
			const { loaded: l, connectGrantability } = item
			const h = l.admin.history
			const expectingInstalled = !freshRoots.has(l.root)
			const savepointBeforeLock = lockSavepoint
			lockSavepoint = "Clear"
			const lockFlight = yield* executeFlight(metered, (f) => {
				const cleanup =
					savepointBeforeLock === "Standing"
						? [
								f.utility(
									`${l.root}: undoing a refused lock`,
									"ROLLBACK TO SAVEPOINT grizzle__lock"
								),
								f.utility(
									`${l.root}: releasing the lock's savepoint`,
									"RELEASE SAVEPOINT grizzle__lock"
								)
							]
						: []
				const savepoint = f.utility(
					`${l.root}: marking the lock's savepoint`,
					"SAVEPOINT grizzle__lock"
				)
				const lock = f.utility(`${l.root}: taking the history lock`, h.lock.utility)
				const installedHist = expectingInstalled
					? {
							kind: "some" as const,
							release: f.utility(
								`${l.root}: releasing the lock's savepoint`,
								"RELEASE SAVEPOINT grizzle__lock"
							),
							generations: f.statement(
								`${l.root}: reading the generations`,
								h.generations.text,
								[]
							),
							applied: f.statement(`${l.root}: reading the applied receipts`, h.applied.text, []),
							accepted: f.statement(
								`${l.root}: reading the accepted contracts`,
								h.accepted.text,
								[]
							),
							installation: f.statement(
								`${l.root}: reading the installation`,
								h.installation.text,
								[]
							),
							members: f.statement(`${l.root}: reading the contract members`, h.members.text, []),
							live: f.statement(`${l.root}: reading the leases`, h.live.text, [])
						}
					: { kind: "none" as const }
				return { cleanup, savepoint, lock, installedHist }
			})
			for (const c of lockFlight.cleanup) {
				yield* c.answer.pipe(Effect.tapError(() => rollback))
			}
			yield* lockFlight.savepoint.answer.pipe(Effect.tapError(() => rollback))
			const lockOut = yield* lockFlight.lock.outcome
			if (lockOut.tag === "Failed") {
				const asked = yield* lockRefusal(l.root)(lockOut.failure).pipe(
					Effect.tapError(() => rollback)
				)
				if (asked === "held") {
					return { kind: "contended" as const, root: l.root }
				}
				lockSavepoint = "Standing"
				locked.push({ ...l, state: { kind: "fresh", connectGrantability } })
				continue
			}
			if (lockFlight.installedHist.kind === "some") {
				const ih = lockFlight.installedHist
				yield* ih.release.answer.pipe(Effect.tapError(() => rollback))
				const genAns = yield* ih.generations.answer.pipe(Effect.tapError(() => rollback))
				const appliedAns = yield* ih.applied.answer.pipe(Effect.tapError(() => rollback))
				const acceptedAns = yield* ih.accepted.answer.pipe(Effect.tapError(() => rollback))
				const instAns = yield* ih.installation.answer.pipe(Effect.tapError(() => rollback))
				const membersAns = yield* ih.members.answer.pipe(Effect.tapError(() => rollback))
				const liveAns = yield* ih.live.answer.pipe(Effect.tapError(() => rollback))
				locked.push({
					...l,
					state: {
						kind: "locked",
						snapshot: {
							generations: genAns.rows,
							applied: appliedAns.rows,
							accepted: acceptedAns.rows,
							installation: instAns.rows,
							members: membersAns.rows,
							connectGrantability,
							live: liveAns.rows
						}
					}
				})
			} else {
				const snapshot = yield* readLockedSnapshotAfterLock(l.root, h, connectGrantability)
				locked.push({ ...l, state: { kind: "locked", snapshot } })
			}
		}
		yield* checkFences(
			Arr.map(initRoots, (item) => ({ root: item.loaded.root, rows: item.foreignRows })),
			retiringSchemasOfLocked(locked)
		)
		return { kind: "entered" as const, locked, lockSavepoint }
	})

/**
 * `grizzle migrate` with an explicit parallel crossing execution configuration (`pagesPerSlice` and `workerLimit`):
 * non-crossing folders apply in ONE transaction with each transaction segment pipelined into O(1) wire round trips;
 * any pending parallel crossing or online folder commits earlier non-crossing folders first, runs its executor, and
 * then continues with any remaining folders. Returns the structured `MigrateReport`.
 */
const migrateWithCrossingConfig = (
	project: Project,
	lockWait: LockWait,
	migrateDrain: MigrateDrain,
	migrateTarget: MigrateTarget,
	crossingConfig: CrossingExecutionConfig
): Effect.Effect<MigrateReport, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const startedNanos = yield* Clock.monotonicTimeNanos
		const { installations, totalInstallations } = yield* migrateInstallationsOf(
			project,
			migrateTarget
		)
		const loaded: Array<Loaded> = []
		for (const i of installations) {
			const admin = yield* adminOf(project, i.root)
			const folders = yield* foldersOf(project, i)
			const lastFolder = Arr.last(folders)
			const finalSchemas = Option.isSome(lastFolder) ? lastFolder.value.stated.schemas : []
			loaded.push({ root: i.root, admin, folders, finalSchemas })
		}
		const inApplyOrder = <L extends Loaded>(
			items: ReadonlyArray<L>
		): Effect.Effect<ReadonlyArray<L>, CliError> =>
			orderApplyTargets(items, migrateTarget, totalInstallations)
		const byRoot = Arr.sort(
			loaded,
			Order.mapInput(textOrder, (l: Loaded) => l.root)
		)
		const applyOrdered = yield* inApplyOrder(byRoot)
		const v1Counts = new Map<string, number>()
		for (const l of byRoot) {
			const count = yield* classifyFolderChain(l.root, l.admin.internals, l.folders)
			v1Counts.set(l.root, count)
		}
		let mainRoundTrips = 0
		let workerRoundTrips = 0
		let connections = 0
		let peakBufferedBytes = 0
		const allDrained: Array<MigrateDrained> = []
		const finalDecided = yield* Effect.gen(function* () {
			const metered = yield* Effect.mapError(meteredAdminConnection, (u) =>
				adminConnectionError(u, "connecting")
			)
			connections += 1
			const db = metered.connection
			const { freshRoots, v1Roots } = yield* checkPreFlight(metered, project.installer, byRoot)
			const now = yield* Clock.monotonicTimeNanos
			const until = now + lockWait.nanos
			const rollback = Effect.ignore(utility(db, "rolling back the migration", "ROLLBACK"))
			const appliedAts = new Set<string>()

			const decide = (
				locked: ReadonlyArray<Locked>,
				initialLockSavepoint: LockSavepointState,
				passMode: "v1Prefix" | "v2"
			): Effect.Effect<DecidePass, CliError> =>
				Effect.gen(function* () {
					const decided: Array<Readonly<{ at: string; decision: Decision }>> = []
					const drained: Array<MigrateDrained> = []
					const pendingSteps: Array<JudgedStep> = []
					let lockSavepoint: LockSavepointState = initialLockSavepoint

					const addSavepointCleanup = (target: Array<JudgedStep>): void => {
						if (lockSavepoint === "Standing") {
							target.push(
								uncheckedStep(
									utilityStep("undoing a refused lock", "ROLLBACK TO SAVEPOINT grizzle__lock")
								),
								uncheckedStep(
									utilityStep("releasing the lock's savepoint", "RELEASE SAVEPOINT grizzle__lock")
								)
							)
							lockSavepoint = "Clear"
						}
					}

					const flushPending = (): Effect.Effect<void, CliError> =>
						Effect.gen(function* () {
							if (pendingSteps.length === 0) {
								return
							}
							const batch = [...pendingSteps]
							pendingSteps.length = 0
							yield* runJudgedSteps(metered, batch)
						})

					/**
					 * Raises a TypeScript-decided refusal only after every earlier queued folder's SQL steps and
					 * member checks have executed and passed in exact base order.
					 */
					const refuse = (error: CliError): Effect.Effect<never, CliError> =>
						Effect.gen(function* () {
							yield* flushPending()
							return yield* error
						})

					const refuseReason = (reason: CliError["reason"]): Effect.Effect<never, CliError> =>
						reason.pipe(cliError, refuse)

					const judge = <A>(effect: Effect.Effect<A, CliError>): Effect.Effect<A, CliError> =>
						Effect.catch(effect, (err) => refuse(err))

					const orderedLocked =
						passMode === "v2"
							? yield* inApplyOrder(locked)
							: Arr.sort(
									locked,
									Order.mapInput(Order.Number, (l: Locked) => l.admin.position)
								)
					for (const l of orderedLocked) {
						const h = l.admin.history
						const v1Count = v1Counts.get(l.root) ?? 0
						const earlier: Array<Folder> = []
						let rootState:
							| { readonly kind: "fresh"; readonly connectGrantability: ConnectGrantability }
							| {
									readonly kind: "locked"
									readonly snapshot: LockedSnapshot
									live: ReadonlyArray<ReadonlyArray<string>>
							  }
							| {
									readonly kind: "queuedPending"
									previousStated: Stated
									receiptCount: number
									readonly connectGrantability: ConnectGrantability
									live: ReadonlyArray<ReadonlyArray<string>>
							  } =
							l.state.kind === "fresh"
								? { kind: "fresh", connectGrantability: l.state.connectGrantability }
								: {
										kind: "locked",
										snapshot: l.state.snapshot,
										live: l.state.snapshot.live
									}

						/**
						 * Flushes all earlier queued folders' SQL steps and member checks BEFORE taking the
						 * ACCESS EXCLUSIVE retirement barrier, so the barrier is never held during earlier folders'
						 * files and an earlier folder's failure never triggers or is masked by GZ0931.
						 */
						const takeRetirementBarrier = (
							at: string,
							retired: Arr.NonEmptyReadonlyArray<Contract>
						): Effect.Effect<ReadonlyArray<ReadonlyArray<string>>, CliError> =>
							Effect.gen(function* () {
								yield* flushPending()
								const savepointBeforeBarrier = lockSavepoint
								lockSavepoint = "Clear"
								const barrier = yield* executeFlight(metered, (f) => ({
									cleanup:
										savepointBeforeBarrier === "Standing"
											? [
													f.utility(
														"undoing a refused lock",
														"ROLLBACK TO SAVEPOINT grizzle__lock"
													),
													f.utility(
														"releasing the lock's savepoint",
														"RELEASE SAVEPOINT grizzle__lock"
													)
												]
											: [],
									lock: f.add({
										kind: "utility",
										sql: h.retirement.lock.utility,
										onFailure: (failure) =>
											isLockNotAvailable(failure)
												? cliError(
														new RetirementBusy({ at, contracts: Arr.map(retired, (c) => c.id) })
													)
												: faultOf(`${l.root}: taking the retirement barrier`, failure)
									}),
									live: f.statement(`${l.root}: reading the leases`, h.live.text, [])
								}))
								for (const c of barrier.cleanup) {
									yield* c.answer
								}
								yield* barrier.lock.answer
								return (yield* barrier.live.answer).rows
							})

						for (const [n, f] of l.folders.entries()) {
							const at = `migrations/${l.root}/${f.folder}`
							const last = n === l.folders.length - 1
							const { stated } = f
							const isCrossing = isParallelCrossing(f)
							const isOnline = !isCrossing && hasMultiTransactionFiles(f)

							if (rootState.kind === "fresh") {
								if (isCrossing || isOnline || stated.ordinal !== 0n) {
									return yield* refuseReason(
										new Diverged({
											at,
											detail:
												"the database holds no installation, though the folders before this one are applied"
										})
									)
								}
								if (passMode === "v2" && n < v1Count) {
									return yield* refuseReason(
										new Diverged({
											at,
											detail:
												"folder was drafted for internals format v1 and cannot be applied to a v2 database; redraft it with the current grizzle"
										})
									)
								}
								if (rootState.connectGrantability === "NotGrantable") {
									return yield* refuseReason(new ConnectNotGrantable({ at }))
								}
								addSavepointCleanup(pendingSteps)
								appendFolderWriteSteps(pendingSteps, l.root, h, f, f.files, stated, 0, [
									statementStep(`${l.root}: installing`, h.install.text, [stated.advice])
								])
								decided.push({ at, decision: "pending" })
								earlier.push(f)
								rootState = {
									kind: "queuedPending",
									previousStated: stated,
									receiptCount: f.files.length,
									connectGrantability: rootState.connectGrantability,
									live: []
								}
								continue
							}

							if (rootState.kind === "queuedPending") {
								if (isCrossing) {
									if (passMode === "v1Prefix") {
										return yield* refuseReason(
											new Diverged({
												at,
												detail:
													"v1-drafted parallel crossing folder cannot be applied by v2 grizzle; finish it with the v1 grizzle or redraft it on v2"
											})
										)
									}
									yield* flushPending()
									return {
										kind: "crossing" as const,
										decided,
										drained,
										target: { root: l.root, admin: l.admin, earlier, folder: f }
									}
								}
								if (isOnline) {
									if (rootState.connectGrantability === "NotGrantable") {
										return yield* refuseReason(new ConnectNotGrantable({ at }))
									}
									const prePlan = planLeaseDrain(stated.accepted, rootState.live, migrateDrain)
									if (prePlan.kind === "refused") {
										return yield* refuseReason(new Leased({ at, deployments: prePlan.deployments }))
									}
									yield* flushPending()
									const retiringSchemas = new Set<string>([
										...retiringSchemasOfLocked(locked),
										...retiringSchemasForFolder(earlier, f, l.finalSchemas)
									])
									const retiringSchemasAfter = new Set<string>([
										...retiringSchemasOfLocked(locked),
										...retiringSchemasAfterFolder(f, l.finalSchemas)
									])
									return {
										kind: passMode === "v1Prefix" ? ("onlineV1" as const) : ("online" as const),
										decided,
										drained,
										target: {
											root: l.root,
											admin: l.admin,
											earlier,
											folder: f,
											retiringSchemas,
											retiringSchemasAfter
										}
									}
								}
								const retired = Arr.filter(
									rootState.previousStated.accepted,
									(c) => !Arr.some(stated.accepted, (next) => next.id === c.id)
								)
								if (Arr.isReadonlyArrayNonEmpty(retired)) {
									rootState.live = yield* takeRetirementBarrier(at, retired)
								}
								if (rootState.connectGrantability === "NotGrantable") {
									return yield* refuseReason(new ConnectNotGrantable({ at }))
								}
								const leasePlan = planLeaseDrain(stated.accepted, rootState.live, migrateDrain)
								if (leasePlan.kind === "refused") {
									return yield* refuseReason(new Leased({ at, deployments: leasePlan.deployments }))
								}
								addSavepointCleanup(pendingSteps)
								for (const d of leasePlan.toDrain) {
									pendingSteps.push(
										uncheckedStep(
											statementStep(`${l.root}: draining ${d.deployment}`, h.drain.text, [
												d.deployment
											])
										)
									)
									drained.push({ root: l.root, deployment: d.deployment, leases: d.leases })
								}
								rootState.live = leasePlan.remainingLive
								appendFolderWriteSteps(
									pendingSteps,
									l.root,
									h,
									f,
									f.files,
									stated,
									rootState.receiptCount,
									[
										statementStep(`${l.root}: serving ${f.folder}`, h.serveFromReady.text, []),
										statementStep(`${l.root}: setting the advice mode`, h.adviceMode.text, [
											stated.advice
										])
									]
								)
								decided.push({ at, decision: "pending" })
								earlier.push(f)
								rootState.previousStated = stated
								rootState.receiptCount += f.files.length
								continue
							}

							const snap: LockedSnapshot = rootState.snapshot
							const folders = Arr.map(snap.generations, ([, folder = ""]) => folder)
							const gap = Arr.findFirstIndex(
								snap.generations,
								([, , ordinal = ""], pos) => ordinal !== String(pos)
							)
							if (Option.isSome(gap)) {
								return yield* refuseReason(
									new Diverged({
										at,
										detail: `the history's generations are not numbered 0 to ${snap.generations.length - 1} in order: the one in position ${gap.value} is numbered ${snap.generations[gap.value]?.[2] ?? ""}`
									})
								)
							}
							const names = Arr.map(earlier, (folder) => folder.folder)
							const through = [...names, f.folder]
							if (
								last
									? sameStringList(folders, through)
									: sameStringList(Arr.take(folders, through.length), through)
							) {
								const [contract = ""] = snap.generations[earlier.length] ?? []
								if (hexOf(contract) !== stated.contract) {
									return yield* refuseReason(
										new Diverged({
											at,
											detail:
												"the recorded generation serves a different contract from its committed snapshot"
										})
									)
								}
								const mine = Arr.filter(
									Arr.map(snap.applied, ([folder = "", file = "", digest = ""]) => ({
										folder,
										file,
										digest: hexOf(digest)
									})),
									(r) => r.folder === f.folder
								)
								if (!sameReceipts(mine, receiptsOf(f))) {
									return yield* refuseReason(
										new Diverged({
											at,
											detail: `applied with other files than it holds now: its ${mine.length} receipts are not its ${f.files.length} files'`
										})
									)
								}
								if (last) {
									yield* judge(
										verifyStatedFrom(
											h,
											at,
											stated,
											snap.generations,
											snap.accepted,
											snap.installation,
											snap.members,
											"repeat"
										)
									)
								}
								decided.push({ at, decision: "applied" })
								earlier.push(f)
								continue
							}
							if (!sameStringList(folders, names)) {
								return yield* refuseReason(
									new Diverged({
										at,
										detail: `the history holds ${folders.length} generations that are neither every earlier folder's nor those and this folder's`
									})
								)
							}
							if (passMode === "v2" && n < v1Count) {
								return yield* refuseReason(
									new Diverged({
										at,
										detail:
											"folder was drafted for internals format v1 and cannot be applied to a v2 database; redraft it with the current grizzle"
									})
								)
							}
							if (isCrossing) {
								if (passMode === "v1Prefix") {
									return yield* refuseReason(
										new Diverged({
											at,
											detail:
												"v1-drafted parallel crossing folder cannot be applied by v2 grizzle; finish it with the v1 grizzle or redraft it on v2"
										})
									)
								}
								yield* flushPending()
								return {
									kind: "crossing" as const,
									decided,
									drained,
									target: { root: l.root, admin: l.admin, earlier, folder: f }
								}
							}
							const previous = Arr.last(earlier)
							if (Option.isNone(previous)) {
								return yield* refuseReason(
									new Diverged({
										at,
										detail: "the installation exists without an applied generation"
									})
								)
							}
							const serve = yield* judge(
								verifyStatedFrom(
									h,
									at,
									previous.value.stated,
									snap.generations,
									snap.accepted,
									snap.installation,
									snap.members,
									"advance"
								)
							)
							if (isOnline) {
								if (snap.connectGrantability === "NotGrantable") {
									return yield* refuseReason(new ConnectNotGrantable({ at }))
								}
								const prePlan = planLeaseDrain(stated.accepted, rootState.live, migrateDrain)
								if (prePlan.kind === "refused") {
									return yield* refuseReason(new Leased({ at, deployments: prePlan.deployments }))
								}
								yield* flushPending()
								const retiringSchemas = new Set<string>([
									...retiringSchemasOfLocked(locked),
									...retiringSchemasForFolder(earlier, f, l.finalSchemas)
								])
								const retiringSchemasAfter = new Set<string>([
									...retiringSchemasOfLocked(locked),
									...retiringSchemasAfterFolder(f, l.finalSchemas)
								])
								return {
									kind: passMode === "v1Prefix" ? ("onlineV1" as const) : ("online" as const),
									decided,
									drained,
									target: {
										root: l.root,
										admin: l.admin,
										earlier,
										folder: f,
										retiringSchemas,
										retiringSchemasAfter
									}
								}
							}
							const retired = Arr.filter(
								previous.value.stated.accepted,
								(c) => !Arr.some(stated.accepted, (next) => next.id === c.id)
							)
							if (Arr.isReadonlyArrayNonEmpty(retired)) {
								rootState.live = yield* takeRetirementBarrier(at, retired)
							}
							if (snap.connectGrantability === "NotGrantable") {
								return yield* refuseReason(new ConnectNotGrantable({ at }))
							}
							const leasePlan = planLeaseDrain(stated.accepted, rootState.live, migrateDrain)
							if (leasePlan.kind === "refused") {
								return yield* refuseReason(new Leased({ at, deployments: leasePlan.deployments }))
							}
							addSavepointCleanup(pendingSteps)
							for (const d of leasePlan.toDrain) {
								pendingSteps.push(
									uncheckedStep(
										statementStep(`${l.root}: draining ${d.deployment}`, h.drain.text, [
											d.deployment
										])
									)
								)
								drained.push({ root: l.root, deployment: d.deployment, leases: d.leases })
							}
							rootState.live = leasePlan.remainingLive
							appendFolderWriteSteps(
								pendingSteps,
								l.root,
								h,
								f,
								f.files,
								stated,
								snap.applied.length,
								[
									statementStep(`${l.root}: serving ${f.folder}`, serve.text, []),
									statementStep(`${l.root}: setting the advice mode`, h.adviceMode.text, [
										stated.advice
									])
								]
							)
							decided.push({ at, decision: "pending" })
							earlier.push(f)
							rootState = {
								kind: "queuedPending",
								previousStated: stated,
								receiptCount: snap.applied.length + f.files.length,
								connectGrantability: snap.connectGrantability,
								live: rootState.live
							}
						}
					}
					yield* flushPending()
					return { kind: "done" as const, decided, drained }
				})

			const attemptFor = (
				targets: ReadonlyArray<Loaded>,
				targetFreshRoots: Set<string>,
				passMode: "v1Prefix" | "v2",
				refusals: number
			): Effect.Effect<DecidePass, CliError> =>
				Effect.gen(function* () {
					const remainingMillis = attemptLockTimeoutMillis(
						until - (yield* Clock.monotonicTimeNanos)
					)
					const entered = yield* enterTransaction(
						metered,
						targets,
						targetFreshRoots,
						remainingMillis
					)
					if (entered.kind === "contended") {
						yield* utility(db, `${entered.root}: rolling back a refused lock`, "ROLLBACK")
						const at = yield* Clock.monotonicTimeNanos
						if (at >= until) {
							return yield* cliError(new Busy({ root: entered.root, refusals: refusals + 1 }))
						}
						yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - at)))
						return yield* attemptFor(targets, targetFreshRoots, passMode, refusals + 1)
					}
					const outcome = yield* Effect.result(
						decide(entered.locked, entered.lockSavepoint, passMode).pipe(
							Effect.tapError(() => rollback)
						)
					)
					if (Result.isFailure(outcome)) {
						const err = outcome.failure
						if (err.reason._tag === "Busy" || err.reason._tag === "RetirementBusy") {
							const at = yield* Clock.monotonicTimeNanos
							if (at < until) {
								yield* Effect.sleep(Duration.nanos(retryPauseNanos(refusals, until - at)))
								return yield* attemptFor(targets, targetFreshRoots, passMode, refusals + 1)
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
						for (const d of pass.decided) {
							if (d.decision !== "pending") {
								continue
							}
							const parts = Str.split("/")(d.at)
							const committedRoot = parts[1]
							if (committedRoot !== undefined) {
								targetFreshRoots.delete(committedRoot)
							}
						}
					} else {
						yield* utility(db, "ending a no-op", "ROLLBACK")
					}
					return pass
				})

			const checkPendingV1Folders = (
				l: Loaded,
				fromIndex: number,
				v1Count: number
			): Effect.Effect<void, CliError> =>
				Effect.gen(function* () {
					for (let j = fromIndex; j < v1Count; j += 1) {
						const f = l.folders[j]
						if (f === undefined) {
							continue
						}
						const at = `migrations/${l.root}/${f.folder}`
						if (isParallelCrossing(f)) {
							return yield* cliError(
								new Diverged({
									at,
									detail:
										"v1-drafted parallel crossing folder cannot be applied by v2 grizzle; finish it with the v1 grizzle or redraft it on v2"
								})
							)
						}
						if (hasMultiTransactionFiles(f)) {
							yield* verifyOnlineFolderResumable(at, f.files)
						}
					}
				})

			const verifyV1RootPreflight = (
				l: Loaded,
				v1Count: number,
				allowPendingOnlineResume: boolean
			): Effect.Effect<{ readonly hasPendingV1: boolean }, CliError> =>
				Effect.gen(function* () {
					const u = l.admin.history.formatUpgrade
					const preInstOutcome = yield* settled(() =>
						db.statement("", u.v1Installation.text, [])
					).pipe(
						Effect.map((ans) => ({ kind: "read" as const, ans })),
						Effect.catch((failure) =>
							failure.tag === "Server" && failure.code.tag === SqlStateCode.UndefinedColumn
								? Effect.succeed({ kind: "alreadyUpgraded" as const })
								: Effect.fail(faultOf(`${l.root}: reading v1 installation state`, failure))
						)
					)
					if (preInstOutcome.kind === "alreadyUpgraded") {
						v1Roots.delete(l.root)
						return { hasPendingV1: false }
					}
					if (preInstOutcome.ans.rows.length !== 1) {
						return yield* cliError(
							new Diverged({
								at: l.root,
								detail: `v1 installation table holds ${String(preInstOutcome.ans.rows.length)} rows, expected 1`
							})
						)
					}
					const [preState = "", preAdvice = ""] = preInstOutcome.ans.rows[0] ?? []
					if (preState === "migrating") {
						return yield* cliError(
							new Diverged({
								at: l.root,
								detail:
									"installation is in v1 migrating state; finish or roll back the interrupted migration with the v1 grizzle that started it"
							})
						)
					}
					if (preState !== "ready") {
						return yield* cliError(
							new Diverged({
								at: l.root,
								detail: `installation is in v1 ${preState} state; finish or roll back the interrupted migration with the v1 grizzle that started it`
							})
						)
					}
					if (preAdvice !== "Off" && preAdvice !== "On") {
						return yield* cliError(
							new Diverged({
								at: l.root,
								detail: `installation holds unexpected advice_mode ${preAdvice}`
							})
						)
					}
					const preGensOutcome = yield* settled(() =>
						db.statement("", u.v1Generations.text, [])
					).pipe(
						Effect.map((ans) => ({ kind: "read" as const, ans })),
						Effect.catch((failure) =>
							failure.tag === "Server" && failure.code.tag === SqlStateCode.UndefinedColumn
								? Effect.succeed({ kind: "alreadyUpgraded" as const })
								: Effect.fail(faultOf(`${l.root}: reading v1 generations`, failure))
						)
					)
					if (preGensOutcome.kind === "alreadyUpgraded") {
						v1Roots.delete(l.root)
						return { hasPendingV1: false }
					}
					const { latestApplied, pending } = yield* validateV1Generations(
						l.root,
						l.folders,
						preGensOutcome.ans.rows
					)
					const appliedCount = preGensOutcome.ans.rows.length
					if (appliedCount > v1Count) {
						return yield* cliError(
							new Diverged({
								at: l.root,
								detail: `v1 installation holds ${String(appliedCount)} generations past its ${String(v1Count)} v1-drafted folders`
							})
						)
					}
					const hasPendingV1 = appliedCount < v1Count
					if (hasPendingV1) {
						yield* checkPendingV1Folders(l, appliedCount, v1Count)
					}
					const nextPending = l.folders[appliedCount]
					const nextIsResumableOnlineV1 =
						allowPendingOnlineResume &&
						hasPendingV1 &&
						nextPending !== undefined &&
						!isParallelCrossing(nextPending) &&
						hasMultiTransactionFiles(nextPending)
					if (
						!nextIsResumableOnlineV1 &&
						(byRoot.length > 1 || hasPendingV1 || !allowPendingOnlineResume)
					) {
						yield* verifySnapshotCatalogMatch(
							metered,
							l.root,
							latestApplied.folder,
							latestApplied.snapshotValue,
							pending
						)
					}
					return { hasPendingV1 }
				})

			const verifyAllRootsBeforeV1Work = (): Effect.Effect<
				{ readonly hasPendingV1: boolean },
				CliError
			> =>
				Effect.gen(function* () {
					let hasPendingV1 = false
					for (const l of applyOrdered) {
						const v1Count = v1Counts.get(l.root) ?? 0
						if (freshRoots.has(l.root)) {
							if (v1Count > 0) {
								hasPendingV1 = true
								yield* checkPendingV1Folders(l, 0, v1Count)
							}
							continue
						}
						const v1Fmt = v1Roots.get(l.root)
						if (v1Fmt === "v1") {
							const checked = yield* verifyV1RootPreflight(l, v1Count, true)
							if (checked.hasPendingV1) {
								hasPendingV1 = true
							}
							continue
						}
						if (v1Count > 0) {
							const gens = yield* statement(
								db,
								`${l.root}: reading v2 generations`,
								l.admin.history.generations.text,
								[]
							)
							if (gens.rows.length < v1Count) {
								const pendingV1 = l.folders[gens.rows.length]
								if (pendingV1 !== undefined) {
									return yield* cliError(
										new Diverged({
											at: `migrations/${l.root}/${pendingV1.folder}`,
											detail:
												"folder was drafted for internals format v1 and cannot be applied to a v2 database; redraft it with the current grizzle"
										})
									)
								}
							}
						}
					}
					return { hasPendingV1 }
				})

			const runBundleV1Prefix = (): Effect.Effect<void, CliError> =>
				Effect.gen(function* () {
					const v1Targets: Array<Loaded> = []
					const v1FreshRoots = new Set<string>()
					for (const l of byRoot) {
						const v1Count = v1Counts.get(l.root) ?? 0
						const isFreshV1 = freshRoots.has(l.root) && v1Count > 0
						const isInstalledV1 = v1Roots.get(l.root) === "v1" && v1Count > 0
						if (!isFreshV1 && !isInstalledV1) {
							continue
						}
						v1Targets.push({
							root: l.root,
							admin: { ...l.admin, history: v1HistoryOf(l.admin) },
							folders: Arr.take(l.folders, v1Count),
							finalSchemas: l.finalSchemas
						})
						if (isFreshV1) {
							v1FreshRoots.add(l.root)
						}
					}
					if (v1Targets.length === 0) {
						return
					}
					for (;;) {
						const pass = yield* attemptFor(v1Targets, v1FreshRoots, "v1Prefix", 0)
						for (const d of pass.drained) {
							allDrained.push(d)
						}
						for (const d of pass.decided) {
							if (d.decision !== "pending") {
								continue
							}
							appliedAts.add(d.at)
							const committedRoot = Str.split("/")(d.at)[1]
							if (committedRoot !== undefined && freshRoots.has(committedRoot)) {
								freshRoots.delete(committedRoot)
								v1Roots.set(committedRoot, "v1")
							}
						}
						if (pass.kind === "done") {
							break
						}
						if (pass.kind === "onlineV1" || pass.kind === "online") {
							const applied = yield* applyOnlineFolder(
								metered,
								pass.target.root,
								v1HistoryOf(pass.target.admin),
								pass.target.earlier,
								pass.target.folder,
								until,
								pass.target.retiringSchemas,
								pass.target.retiringSchemasAfter,
								migrateDrain
							)
							if (applied.kind === "applied") {
								for (const d of applied.drained) {
									allDrained.push(d)
								}
								appliedAts.add(`migrations/${pass.target.root}/${pass.target.folder.folder}`)
								freshRoots.delete(pass.target.root)
								v1FreshRoots.delete(pass.target.root)
								v1Roots.set(pass.target.root, "v1")
							}
							continue
						}
						return yield* cliError(
							new Diverged({
								at: `migrations/${pass.target.root}/${pass.target.folder.folder}`,
								detail:
									"v1-drafted parallel crossing folder cannot be applied by v2 grizzle; finish it with the v1 grizzle or redraft it on v2"
							})
						)
					}
				})

			const hasAnyV1Work =
				v1Roots.size > 0 ||
				Arr.some(byRoot, (l) => freshRoots.has(l.root) && (v1Counts.get(l.root) ?? 0) > 0)
			if (hasAnyV1Work) {
				const preflight = yield* verifyAllRootsBeforeV1Work()
				if (preflight.hasPendingV1) {
					yield* runBundleV1Prefix()
					if (byRoot.length > 1) {
						for (const l of applyOrdered) {
							if (v1Roots.get(l.root) === "v1") {
								yield* verifyV1RootPreflight(l, v1Counts.get(l.root) ?? 0, false)
							}
						}
					}
				}
				for (const l of applyOrdered) {
					if (v1Roots.has(l.root)) {
						yield* migrateInternalsV1ToV2(
							metered,
							l.root,
							l.admin,
							l.folders,
							until,
							attemptLockTimeoutMillis,
							retryPauseNanos
						)
					}
				}
			}

			const openWorker = Effect.mapError(meteredAdminConnection, (u) =>
				adminConnectionError(u, "connecting parallel crossing worker")
			).pipe(
				Effect.tap((worker) =>
					Effect.sync(() => {
						connections += 1
					}).pipe(
						Effect.andThen(
							Effect.addFinalizer(() =>
								Effect.sync(() => {
									workerRoundTrips += worker.roundTrips()
									const peak = worker.peakBufferedBytes()
									if (peak > peakBufferedBytes) {
										peakBufferedBytes = peak
									}
								})
							)
						)
					)
				),
				Effect.map((worker) => worker.connection)
			)
			let decidedAll: Decided = []
			for (;;) {
				const pass = yield* attemptFor(byRoot, freshRoots, "v2", 0)
				for (const d of pass.drained) {
					allDrained.push(d)
				}
				for (const d of pass.decided) {
					if (d.decision === "pending") {
						appliedAts.add(d.at)
					}
				}
				if (pass.kind === "done") {
					decidedAll = Arr.map(pass.decided, (d) =>
						appliedAts.has(d.at) ? { at: d.at, decision: "pending" as const } : d
					)
					break
				}
				if (pass.kind === "online" || pass.kind === "onlineV1") {
					const applied = yield* applyOnlineFolder(
						metered,
						pass.target.root,
						pass.target.admin.history,
						pass.target.earlier,
						pass.target.folder,
						until,
						pass.target.retiringSchemas,
						pass.target.retiringSchemasAfter,
						migrateDrain
					)
					if (applied.kind === "applied") {
						for (const d of applied.drained) {
							allDrained.push(d)
						}
						appliedAts.add(`migrations/${pass.target.root}/${pass.target.folder.folder}`)
						freshRoots.delete(pass.target.root)
					}
					continue
				}
				const crossed = yield* applyParallelCrossing(
					db,
					pass.target.root,
					pass.target.admin.history,
					pass.target.earlier,
					pass.target.folder,
					withCrossingLock(until),
					crossingConfig,
					openWorker,
					migrateDrain
				)
				for (const d of crossed.drained) {
					allDrained.push(d)
				}
				appliedAts.add(`migrations/${pass.target.root}/${pass.target.folder.folder}`)
				freshRoots.delete(pass.target.root)
			}
			mainRoundTrips = metered.roundTrips()
			const mainPeak = metered.peakBufferedBytes()
			if (mainPeak > peakBufferedBytes) {
				peakBufferedBytes = mainPeak
			}
			for (const d of allDrained) {
				yield* Console.log(`${d.root} drained ${d.deployment}: leases ended ${String(d.leases)}`)
			}
			for (const d of decidedAll) {
				yield* Console.log(`${d.at} ${d.decision === "applied" ? "already applied" : "applied"}`)
			}
			return decidedAll
		}).pipe(Effect.scoped)
		const elapsedMillis = Math.round(
			Number((yield* Clock.monotonicTimeNanos) - startedNanos) / Number(nanosPerMillisecond)
		)
		return {
			folders: Arr.map(finalDecided, (d): MigrateFolderDecision => ({
				at: d.at,
				decision: d.decision === "applied" ? "already applied" : "applied"
			})),
			drained: allDrained,
			mainRoundTrips,
			workerRoundTrips,
			connections,
			peakBufferedBytes,
			elapsedMillis
		}
	})

/**
 * `grizzle migrate`: every installation's committed folders (or only the single installation named by `target`) applied
 * in ONE transaction with pipelined segments (and parallel crossing / online folders running through their executors),
 * publishers before their readers, optionally draining blocked leases atomically inside each retiring folder's cutover
 * transaction (`migrateDrain`), returning the measured post-startup wire round-trip counts per connection and elapsed
 * duration for honest rehearsals.
 */
export const migrate = (
	project: Project,
	lockWait: LockWait,
	migrateDrain: MigrateDrain,
	target: MigrateTarget
): Effect.Effect<MigrateReport, CliError, FileSystem.FileSystem | Path.Path> =>
	migrateWithCrossingConfig(project, lockWait, migrateDrain, target, defaultCrossingExecutionConfig)

/** One deployment's leases in one installation, as `grizzle drain` read them under the installation's history lock. */
interface Drained {
	readonly root: string
	readonly history: AdminHistory
	readonly deployment: string
	readonly leases: number
}

/**
 * `grizzle drain <config> (--all | <deployment>...)`: every lease of each named deployment, or with `--all` every
 * standing deployment, ended in every installation the database holds, in ONE connection and ONE transaction, by each
 * installation's one drain statement (`history.drain`, keyed by the deployment), pipelining all deletes in one wire
 * flight. Each installation's history lock is asked NOWAIT first, as a migration asks it: held by another session (a
 * migration in flight) the drain is refused at once (DrainBusy), and under it no lease is registered, so the leases
 * read are every lease there is; an installation whose internals are not there yet holds none. With named deployments,
 * a deployment that holds no lease in any installation refuses the whole drain by name (NotLeased, with the
 * deployments that do lease), so a mistyped id is never reported as drained; with `--all`, zero standing leases is an
 * idempotent no-op. Each (installation, deployment) drained prints one line, in the installations' order and the order
 * the deployments were named (or `textOrder` under `--all`).
 *
 * PostgreSQL holds nothing that tells a deployment that still serves from one that is gone: a lease is its row, never
 * dated and never renewed, and a session is known by its login, which every deployment of that login shares. So a
 * deployment that still serves is drained like any other, on the caller's word: it leases again at its next cold
 * handshake while the installation accepts a contract it holds (and `grizzle migrate` refuses a retiring folder over it
 * again), and once a folder retires that contract the fence refuses each of its calls whole (the runtime's Stale).
 */
export const drain = (
	project: Project,
	target: DrainTarget
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const installations = yield* installationsOf(project)
		const admins: Array<{
			readonly root: string
			readonly internals: string
			readonly history: AdminHistory
		}> = []
		for (const i of installations) {
			const loadedAdmin = yield* adminOf(project, i.root)
			admins.push({ root: i.root, internals: loadedAdmin.internals, history: loadedAdmin.history })
		}
		const byRoot = Arr.sort(
			admins,
			Order.mapInput(textOrder, (a: { readonly root: string }) => a.root)
		)
		const drained = yield* Effect.gen(function* () {
			const metered = yield* Effect.mapError(meteredAdminConnection, (u) =>
				adminConnectionError(u, "connecting")
			)
			const db = metered.connection
			const observedFormats = yield* assertInternalsV2(db, project.configFile, "drain", byRoot)
			const rollback = Effect.ignore(utility(db, "rolling back the drain", "ROLLBACK"))
			const within = Effect.gen(function* () {
				const held: Array<Drained> = []
				const leasing: Array<string> = []
				for (const a of byRoot) {
					const lockHistory =
						observedFormats.get(a.root) === "v1"
							? { ...a.history, lock: a.history.formatUpgrade.v1Lock }
							: a.history
					const asked = yield* lockOf(db, a.root, lockHistory)
					if (asked === "held") {
						return yield* cliError(new DrainBusy({ root: a.root }))
					}
					if (asked === "fresh") {
						continue
					}
					const lockedFmt = yield* detectInternalsFormat(db, a.root, a.internals)
					if (lockedFmt === "v2DrainingState") {
						return yield* cliError(
							new InternalsFormatOutdated({
								configFile: project.configFile,
								command: "drain",
								installations: [{ root: a.root, format: "v2DrainingState" }]
							})
						)
					}
					if (lockedFmt === "corrupt") {
						return yield* cliError(
							new Diverged({
								at: a.root,
								detail:
									"installation table matches neither internals format v1 (state) nor v2 (internals_version)"
							})
						)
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
					const names =
						target.kind === "all" ? Arr.sort(Arr.dedupe(lessees), textOrder) : target.deployments
					for (const deployment of names) {
						const leases = Arr.filter(lessees, (d) => d === deployment).length
						if (leases > 0) {
							held.push({ root: a.root, history: a.history, deployment, leases })
						}
					}
				}
				if (target.kind === "named") {
					const absent = Arr.filter(
						target.deployments,
						(d) => !Arr.some(held, (h) => h.deployment === d)
					)
					if (Arr.isReadonlyArrayNonEmpty(absent)) {
						return yield* cliError(
							new NotLeased({
								deployments: absent,
								leasing: Arr.sort(Arr.dedupe(leasing), textOrder)
							})
						)
					}
				}
				if (Arr.isReadonlyArrayNonEmpty(held)) {
					const deleteHandles = yield* executeFlight(metered, (f) =>
						Arr.map(held, (h) =>
							f.statement(`${h.root}: draining ${h.deployment}`, h.history.drain.text, [
								h.deployment
							])
						)
					)
					for (const handle of deleteHandles) {
						yield* handle.answer
					}
				}
				return held
			})
			yield* utility(db, "beginning the drain", "BEGIN ISOLATION LEVEL READ COMMITTED")
			const held = yield* within.pipe(Effect.tapError(() => rollback))
			if (Arr.isReadonlyArrayNonEmpty(held)) {
				const committed = yield* utility(db, "committing the drain", "COMMIT")
				if (committed.command !== "COMMIT") {
					return yield* cliError(
						new DatabaseFault({
							detail: `committing the drain: COMMIT answered ${committed.command}`
						})
					)
				}
			} else {
				yield* utility(db, "ending a no-op drain", "ROLLBACK")
			}
			return held
		}).pipe(Effect.scoped)
		for (const d of drained) {
			yield* Console.log(`${d.root} drained ${d.deployment}: leases ended ${String(d.leases)}`)
		}
	})
