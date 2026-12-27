/**
 * `grizzle ready <config>`: read-only deploy pre-flight proving the target database already accepts this build's
 * compiled contract for every installation in `<config>`.
 *
 * Before connecting to PostgreSQL:
 * 1. Validates the build's generated manifest (`grizzle.generated.json`) and cross-checks its `admin/<root>.ts` and
 *    `<m>.g.js` entries against the configuration's declared installations and modules (plus any listed package
 *    module outside the project that no installation emits whose generated `<m>.g.js` still stands beside it).
 * 2. For each installation (ascending by root), loads `admin/<root>.ts` and every generated `<m>.schema.g.js` module
 *    the installation emits, refusing any stale login role export absent from the schema, any missing or malformed
 *    binding, any role name or internals mismatch, or any contract disagreement with the committed head snapshot.
 * 3. Computes the framed installation contract digest (`contractId`) from the sorted login role members.
 *
 * Against PostgreSQL:
 * Queries each installation inside a `REPEATABLE READ READ ONLY` transaction (`installation`, `accepted`, `members`,
 * plus `generations` only when reporting pending folders), taking zero write locks and creating zero rows in
 * `binding_lease`, to prove `state === "ready"`, `buildContract ∈ accepted_contract`, and every login role's member
 * stands in `contract_member` under `buildContract`, reporting every unready installation in one run.
 *
 * Exits 0 (printing `<root> ready: contract <digest>` per installation) only when every installation is accepted;
 * exits 1 (`GZ0938` `NotReady`, `GZ0939` `BindingUnloaded`, `GZ0915` `AdminUnloaded`, `GZ0908` `ManifestMalformed`,
 * or `GZ0914` `Symlinked`) otherwise; exits 70 (`GZ0922`) when the database cannot be reached or faults.
 */

import { registerHooks } from "node:module"
import {
	type Admin,
	adminConnection,
	type PipelinedConnection,
	SqlStateCode
} from "@bjornpagen/grizzle-run"
import { contractId } from "@bjornpagen/grizzle-text/protocol"
import {
	Array as Arr,
	Console,
	Effect,
	FileSystem,
	Order,
	Path,
	Predicate,
	Random,
	Record as Rec,
	String as Str
} from "effect"
import { adminOf, faultOf, hexOf, isHex32, settled, statement, utility } from "#cli/apply.ts"
import { isInsidePath, isPackageModule } from "#cli/config.ts"
import { packageModuleFiles } from "#cli/describe.ts"
import {
	AdminUnloaded,
	BindingUnloaded,
	type CliError,
	cliError,
	DatabaseFault,
	NotReady,
	type ReadyShortfall,
	type UnreadyInstallation
} from "#cli/errors.ts"
import { contained, manifestFile, readGeneratedManifest } from "#cli/generate.ts"
import { type ReadyInstallation, readyInstallationsOf, textOrder } from "#cli/installations.ts"
import type { Project } from "#cli/project.ts"

/** One login role's contract member read from a generated `<m>.schema.g.js` module. */
export interface BuildLoginMember {
	readonly login: string
	readonly member: string
}

/** One row of `<internals>.contract_member` as `history.members` reads it. */
export interface LiveContractMember {
	readonly contract: string
	readonly login: string
	readonly member: string
}

/** Outcome of checking one installation's live database state against this build's contract and login role members. */
export type ReadyVerdict =
	| { readonly kind: "ready" }
	| { readonly kind: "unready"; readonly shortfall: ReadyShortfall }

/** One installation's pre-flight inputs loaded and cross-checked from disk before connecting to PostgreSQL. */
export interface LoadedReady {
	readonly root: string
	readonly admin: Admin
	readonly buildContract: string
	readonly members: Arr.NonEmptyReadonlyArray<BuildLoginMember>
	readonly folders: ReadonlyArray<string>
}

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

const messageOf = (e: unknown): string =>
	isRecord(e) && typeof e["message"] === "string" ? e["message"] : String(e)

const stemOf = (module: string): string => Str.slice(0, -".ts".length)(module)

/** Expected PostgreSQL role name of a login role (`Grizzle.Name.spelling (LoginRole root name)`). */
const expectedLoginRoleName = (root: string, declaredName: string): string =>
	`l__${root}__${declaredName}`

/** Expected `callGate.utility` text targeting `internals` (`Grizzle.CallGate.callGateStmt`). */
const expectedCallGateUtility = (internals: string): string =>
	`LOCK TABLE "${Str.replaceAll('"', '""')(internals)}".call_gate IN ACCESS SHARE MODE`

/** Whether an export value in a generated `<m>.schema.g.js` module is a generated login role binding. */
const isLoginBindingExport = (v: unknown): boolean =>
	isRecord(v) && Rec.has(v, "bindingFormatVersion")

/**
 * Imports a generated schema module (`<m>.schema.g.js`) by the fixed specifier `grizzle:generated`, using a fresh
 * query nonce so repeated in-process checks never read a stale cached module.
 */
const importGenerated = (url: string): Promise<unknown> => {
	const hook = registerHooks({
		resolve: (specifier, context, nextResolve) =>
			specifier === "grizzle:generated" && context.parentURL === import.meta.url
				? nextResolve(url, context)
				: nextResolve(specifier, context)
	})
	return import("grizzle:generated").finally(() => hook.deregister())
}

/**
 * Pure decision matching `Migrate.AdminFunctions.acceptedWhileReady`: an installation serves this build without
 * hitting `GZ001` iff `state === "ready"`, `buildContract` stands in `acceptedContracts`, and every login role member
 * of this build matches its `contract_member` row under `buildContract`.
 */
export const evaluateReady = (
	buildContract: string,
	buildMembers: Arr.NonEmptyReadonlyArray<BuildLoginMember>,
	state: string,
	acceptedContracts: ReadonlyArray<string>,
	liveMembers: ReadonlyArray<LiveContractMember>,
	pendingFolders: ReadonlyArray<string>
): ReadyVerdict => {
	if (state !== "ready") {
		return { kind: "unready", shortfall: { kind: "notReadyState", buildContract, state } }
	}
	if (!Arr.contains(acceptedContracts, buildContract)) {
		return {
			kind: "unready",
			shortfall: {
				kind: "contractNotAccepted",
				buildContract,
				acceptedContracts,
				pendingFolders
			}
		}
	}
	const byLogin = new Map<string, string>()
	for (const row of liveMembers) {
		if (row.contract === buildContract) {
			byLogin.set(row.login, row.member)
		}
	}
	for (const bm of buildMembers) {
		const actual = byLogin.get(bm.login)
		if (actual === undefined) {
			return {
				kind: "unready",
				shortfall: {
					kind: "memberMissing",
					buildContract,
					login: bm.login,
					expectedMember: bm.member
				}
			}
		}
		if (actual !== bm.member) {
			return {
				kind: "unready",
				shortfall: {
					kind: "memberMismatch",
					buildContract,
					login: bm.login,
					expectedMember: bm.member,
					actualMember: actual
				}
			}
		}
	}
	return { kind: "ready" }
}

/** Loads a generated module at `absGenerated` once per run and returns its namespace object. */
const loadGeneratedModuleAt = (
	absGenerated: string,
	shown: string,
	cache: Map<string, unknown>
): Effect.Effect<unknown, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const cached = cache.get(absGenerated)
		if (cached !== undefined) {
			return cached
		}
		const present = yield* fs
			.exists(absGenerated)
			.pipe(
				Effect.mapError((e) =>
					cliError(new BindingUnloaded({ at: shown, detail: `does not read: ${e.message}` }))
				)
			)
		if (!present) {
			return yield* cliError(
				new BindingUnloaded({ at: shown, detail: "does not exist; run grizzle generate" })
			)
		}
		const baseUrl = yield* path.toFileUrl(absGenerated).pipe(
			Effect.mapError((e) =>
				cliError(
					new BindingUnloaded({
						at: shown,
						detail: `does not load: ${e.message}; run grizzle generate`
					})
				)
			)
		)
		const nonce = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
		const namespace = yield* Effect.tryPromise({
			try: () => importGenerated(`${baseUrl.href}?grizzle=${String(nonce)}`),
			catch: (e) =>
				cliError(
					new BindingUnloaded({
						at: shown,
						detail: `does not load: ${messageOf(e)}; run grizzle generate`
					})
				)
		})
		cache.set(absGenerated, namespace)
		return namespace
	})

/** Loads a generated module `<m>.schema.g.js` relative to `project.root` once per run. */
const loadGeneratedModule = (
	project: Project,
	modulePath: string,
	cache: Map<string, unknown>
): Effect.Effect<unknown, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const shown = `${stemOf(modulePath)}.g.js`
		if (isInsidePath(modulePath)) {
			yield* contained(project, shown)
		}
		const absGenerated = `${stemOf(path.resolve(project.root, modulePath))}.g.js`
		return yield* loadGeneratedModuleAt(absGenerated, shown, cache)
	})

/**
 * Cross-checks `grizzle.generated.json` against the configuration's declared installations and local schema modules:
 * refuses stale `admin/*.ts` or `*.g.js` entries left behind by removed roots or schema modules, and refuses
 * declared local modules or admin modules missing from the manifest.
 */
const verifyManifestCoverage = (
	installations: ReadonlyArray<ReadyInstallation>,
	manifestPaths: ReadonlyArray<string>
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const manifestSet = new Set(manifestPaths)
		const expectedAdmins = new Set(Arr.map(installations, (i) => `admin/${i.root}.ts`))
		for (const p of manifestPaths) {
			if (Str.startsWith("admin/")(p) && Str.endsWith(".ts")(p) && !expectedAdmins.has(p)) {
				return yield* cliError(
					new BindingUnloaded({
						at: p,
						detail: `is recorded in ${manifestFile} for no installation declared by the configuration; run grizzle generate`
					})
				)
			}
		}
		for (const inst of installations) {
			const adminPath = `admin/${inst.root}.ts`
			if (!manifestSet.has(adminPath)) {
				return yield* cliError(
					new AdminUnloaded({
						at: adminPath,
						detail: `is not recorded in ${manifestFile}; run grizzle generate`
					})
				)
			}
		}
		const expectedLocalJs = new Set<string>()
		for (const inst of installations) {
			for (const e of inst.input.emit.exports) {
				if (isInsidePath(e.module)) {
					expectedLocalJs.add(`${stemOf(e.module)}.g.js`)
				}
			}
		}
		for (const p of manifestPaths) {
			if (Str.endsWith(".g.js")(p) && !expectedLocalJs.has(p)) {
				return yield* cliError(
					new BindingUnloaded({
						at: p,
						detail: `is recorded in ${manifestFile} for no schema module declared by the configuration; run grizzle generate`
					})
				)
			}
		}
		for (const p of Arr.sort(Arr.fromIterable(expectedLocalJs), textOrder)) {
			if (!manifestSet.has(p)) {
				return yield* cliError(
					new BindingUnloaded({
						at: p,
						detail: `is not recorded in ${manifestFile}; run grizzle generate`
					})
				)
			}
		}
	})

/**
 * Refuses (`GZ0939`) a generated `<m>.g.js` standing beside a listed package module outside the project that no
 * installation emits (for example, a package module whose declarations were removed without re-running generate):
 * the listing owns that file, `grizzle generate` removes it and `grizzle check` refuses it, so a build that still
 * carries it is stale. A module inside the project, listed by its path or as a package module, is not judged here:
 * the manifest owns its pair (`verifyManifestCoverage`), and a file the manifest does not record is one generate
 * never wrote.
 */
const verifyOrphanPackageModules = (
	project: Project,
	installations: ReadonlyArray<ReadyInstallation>
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		if (project.inputs.kind !== "modules" || !Arr.some(project.inputs.modules, isPackageModule)) {
			return
		}
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const emittedAbs = new Set<string>()
		for (const inst of installations) {
			for (const e of inst.input.emit.exports) {
				emittedAbs.add(path.resolve(project.root, e.module))
			}
		}
		const pkgFiles = yield* packageModuleFiles(project, project.inputs.modules)
		for (const absTs of Arr.sort(Arr.fromIterable(pkgFiles.values()), textOrder)) {
			const absJs = `${stemOf(absTs)}.g.js`
			const shown = Arr.join(Str.split(path.sep)(path.relative(project.root, absJs)), "/")
			if (emittedAbs.has(absTs) || isInsidePath(shown)) {
				continue
			}
			const present = yield* fs
				.exists(absJs)
				.pipe(
					Effect.mapError((e) =>
						cliError(new BindingUnloaded({ at: shown, detail: `does not read: ${e.message}` }))
					)
				)
			if (present) {
				return yield* cliError(
					new BindingUnloaded({
						at: shown,
						detail:
							"is generated output of a listed package module that emits nothing; run grizzle generate"
					})
				)
			}
		}
	})

/**
 * Extracts and cross-checks this build's sorted login role members and framed installation contract digest directly
 * from every generated `<m>.schema.g.js` module emitted for `installation`, refusing stale extra login role exports,
 * mismatched role names or internals targets, missing exports, and head snapshot contract drift.
 */
const buildContractOf = (
	project: Project,
	installation: ReadyInstallation,
	admin: Admin,
	moduleCache: Map<string, unknown>
): Effect.Effect<
	{
		readonly buildContract: string
		readonly members: Arr.NonEmptyReadonlyArray<BuildLoginMember>
	},
	CliError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		const loginExports = Arr.filter(installation.input.emit.exports, (e) => e.kind === "loginRole")
		if (!Arr.isReadonlyArrayNonEmpty(loginExports)) {
			return yield* cliError(
				new BindingUnloaded({
					at: installation.root,
					detail: "installation declares no login role"
				})
			)
		}
		const allModules = Arr.sort(
			Arr.dedupe(Arr.map(installation.input.emit.exports, (e) => e.module)),
			textOrder
		)
		const expectedByModule = new Map<string, Map<string, string>>()
		for (const exp of loginExports) {
			const forModule = expectedByModule.get(exp.module) ?? new Map<string, string>()
			forModule.set(exp.export, exp.name)
			expectedByModule.set(exp.module, forModule)
		}
		const expectedGate = expectedCallGateUtility(admin.internals)
		const collected: Array<BuildLoginMember> = []
		for (const modulePath of allModules) {
			const ns = yield* loadGeneratedModule(project, modulePath, moduleCache)
			const shown = `${stemOf(modulePath)}.g.js`
			const expectedInModule = expectedByModule.get(modulePath) ?? new Map<string, string>()
			if (Predicate.isObject(ns)) {
				for (const exportKey of Arr.sort(Rec.keys(ns), textOrder)) {
					const val: unknown = Reflect.get(ns, exportKey)
					if (isLoginBindingExport(val) && !expectedInModule.has(exportKey)) {
						return yield* cliError(
							new BindingUnloaded({
								at: shown,
								detail: `exports stale login role ${exportKey} not declared by ${installation.root}; run grizzle generate`
							})
						)
					}
				}
			}
			const orderedExpected = Arr.sort(
				Arr.fromIterable(expectedInModule.entries()),
				Order.mapInput(textOrder, ([k]: readonly [string, string]) => k)
			)
			for (const [exportKey, declaredName] of orderedExpected) {
				const value: unknown = Predicate.isObject(ns) ? Reflect.get(ns, exportKey) : undefined
				const roleName = isRecord(value) ? value["name"] : undefined
				const formatVersion = isRecord(value) ? value["bindingFormatVersion"] : undefined
				const member = isRecord(value) ? value["contractId"] : undefined
				const callGate = isRecord(value) ? value["callGate"] : undefined
				const callGateUtility = isRecord(callGate) ? callGate["utility"] : undefined
				if (
					formatVersion !== 1 ||
					typeof roleName !== "string" ||
					roleName === "" ||
					!isHex32(member)
				) {
					return yield* cliError(
						new BindingUnloaded({
							at: shown,
							detail: `its export ${exportKey} is no generated login role binding; run grizzle generate`
						})
					)
				}
				const wantRole = expectedLoginRoleName(installation.root, declaredName)
				if (roleName !== wantRole) {
					return yield* cliError(
						new BindingUnloaded({
							at: shown,
							detail: `its export ${exportKey} binds login role ${roleName}, expected ${wantRole}; run grizzle generate`
						})
					)
				}
				if (callGateUtility !== expectedGate) {
					return yield* cliError(
						new BindingUnloaded({
							at: shown,
							detail: `its export ${exportKey} targets another installation's internals than ${admin.internals}; run grizzle generate`
						})
					)
				}
				collected.push({ login: roleName, member })
			}
		}
		const sorted = Arr.sort(
			collected,
			Order.mapInput(textOrder, (m: BuildLoginMember) => m.login)
		)
		const [first, ...rest] = sorted
		if (first === undefined) {
			return yield* cliError(
				new BindingUnloaded({
					at: installation.root,
					detail: "installation declares no login role"
				})
			)
		}
		for (let i = 1; i < sorted.length; i += 1) {
			const prev = sorted[i - 1]
			const cur = sorted[i]
			if (prev !== undefined && cur !== undefined && prev.login === cur.login) {
				return yield* cliError(
					new BindingUnloaded({
						at: installation.root,
						detail: `login role ${cur.login} is exported twice; run grizzle generate`
					})
				)
			}
		}
		const members: Arr.NonEmptyReadonlyArray<BuildLoginMember> = [first, ...rest]
		const buildContract = contractId(
			Arr.map(members, (m) => ({ login: m.login, member: Uint8Array.fromHex(m.member) }))
		)
		if (installation.head.kind === "head" && installation.head.contract !== buildContract) {
			return yield* cliError(
				new BindingUnloaded({
					at: installation.head.snapshot,
					detail: `generated login role bindings compute contract ${buildContract}, which differs from committed snapshot contract ${installation.head.contract}; run grizzle generate or grizzle migrate new ${project.configFile} <name>`
				})
			)
		}
		return { buildContract, members }
	})

/**
 * Loads and cross-checks every local build artifact (`grizzle.generated.json`, `admin/<root>.ts`, generated
 * `<m>.schema.g.js` login role bindings, and committed head snapshot contracts) before connecting to PostgreSQL.
 */
export const loadReadyBuild = (
	project: Project
): Effect.Effect<
	Arr.NonEmptyReadonlyArray<LoadedReady>,
	CliError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		const installations = yield* readyInstallationsOf(project)
		const manifest = yield* readGeneratedManifest(project)
		if (manifest.kind === "missing") {
			return yield* cliError(
				new BindingUnloaded({
					at: manifestFile,
					detail: "does not exist; run grizzle generate"
				})
			)
		}
		yield* verifyManifestCoverage(installations, manifest.paths)
		const moduleCache = new Map<string, unknown>()
		yield* verifyOrphanPackageModules(project, installations)
		const loaded: Array<LoadedReady> = []
		for (const inst of installations) {
			yield* contained(project, `admin/${inst.root}.ts`)
			const admin = yield* adminOf(project, inst.root)
			const { buildContract, members } = yield* buildContractOf(project, inst, admin, moduleCache)
			loaded.push({
				root: inst.root,
				admin,
				buildContract,
				members,
				folders: inst.folders
			})
		}
		const byRoot = Arr.sort(
			loaded,
			Order.mapInput(textOrder, (l: LoadedReady) => l.root)
		)
		const [first, ...rest] = byRoot
		if (first === undefined) {
			return yield* cliError(
				new BindingUnloaded({
					at: project.configFile,
					detail: "configuration declares no installation"
				})
			)
		}
		return [first, ...rest]
	})

/** Checks one installation inside a `REPEATABLE READ READ ONLY` transaction (zero write locks, zero leases). */
const checkInstallationReady = (
	db: PipelinedConnection,
	loaded: LoadedReady
): Effect.Effect<ReadyVerdict, CliError> =>
	Effect.gen(function* () {
		const rollback = Effect.ignore(
			utility(db, `${loaded.root}: ending read-only pre-flight`, "ROLLBACK")
		)
		yield* utility(
			db,
			`${loaded.root}: beginning read-only pre-flight`,
			"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
		)
		return yield* Effect.gen(function* () {
			const h = loaded.admin.history
			const instOutcome = yield* settled(() => db.statement("", h.installation.text, [])).pipe(
				Effect.map((answer) => ({ kind: "read" as const, answer })),
				Effect.catch((failure) =>
					failure.tag === "Server" &&
					(failure.code.tag === SqlStateCode.InvalidSchemaName ||
						failure.code.tag === SqlStateCode.UndefinedTable)
						? Effect.succeed({ kind: "missing" as const })
						: Effect.fail(faultOf(`${loaded.root}: reading the installation`, failure))
				)
			)
			if (instOutcome.kind === "missing" || instOutcome.answer.rows.length === 0) {
				return {
					kind: "unready" as const,
					shortfall: {
						kind: "notInstalled" as const,
						buildContract: loaded.buildContract,
						pendingFolders: loaded.folders
					}
				}
			}
			const state = instOutcome.answer.rows[0]?.[0] ?? ""
			if (state !== "ready") {
				return {
					kind: "unready" as const,
					shortfall: {
						kind: "notReadyState" as const,
						buildContract: loaded.buildContract,
						state
					}
				}
			}
			const acceptedRead = yield* statement(
				db,
				`${loaded.root}: reading the accepted contracts`,
				h.accepted.text,
				[]
			)
			const acceptedContracts = Arr.map(acceptedRead.rows, ([id = ""]) => hexOf(id))
			if (!Arr.contains(acceptedContracts, loaded.buildContract)) {
				const gensRead = yield* statement(
					db,
					`${loaded.root}: reading the generations`,
					h.generations.text,
					[]
				)
				const appliedFolders = new Set(Arr.map(gensRead.rows, ([, folder = ""]) => folder))
				const pendingFolders = Arr.filter(loaded.folders, (f) => !appliedFolders.has(f))
				return evaluateReady(
					loaded.buildContract,
					loaded.members,
					state,
					acceptedContracts,
					[],
					pendingFolders
				)
			}
			const membersRead = yield* statement(
				db,
				`${loaded.root}: reading the contract members`,
				h.members.text,
				[]
			)
			const liveMembers = Arr.map(
				membersRead.rows,
				([contract = "", login = "", member = ""]): LiveContractMember => ({
					contract: hexOf(contract),
					login,
					member: hexOf(member)
				})
			)
			return evaluateReady(
				loaded.buildContract,
				loaded.members,
				state,
				acceptedContracts,
				liveMembers,
				[]
			)
		}).pipe(Effect.ensuring(rollback))
	})

/**
 * `grizzle ready <config>`: connects read-only to the target database PostgreSQL's environment names and proves every
 * installation in `<config>` is installed, in state `ready`, and accepts this build's compiled contract and login role
 * members.
 */
export const ready = (
	project: Project
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const byRoot = yield* loadReadyBuild(project)
		const shortfalls = yield* Effect.gen(function* () {
			const db = yield* Effect.mapError(adminConnection, (u) =>
				cliError(new DatabaseFault({ detail: `connecting: ${u.detail}` }))
			)
			const unready: Array<UnreadyInstallation> = []
			for (const l of byRoot) {
				const verdict = yield* checkInstallationReady(db, l)
				if (verdict.kind === "unready") {
					unready.push({ root: l.root, shortfall: verdict.shortfall })
				}
			}
			return unready
		}).pipe(Effect.scoped)
		if (Arr.isReadonlyArrayNonEmpty(shortfalls)) {
			return yield* cliError(
				new NotReady({ configFile: project.configFile, installations: shortfalls })
			)
		}
		for (const l of byRoot) {
			yield* Console.log(`${l.root} ready: contract ${l.buildContract}`)
		}
	})
