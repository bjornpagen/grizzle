/**
 * `grizzle ready <config>`: read-only deploy pre-flight proving the target database already accepts this build's
 * compiled contract for every installation in `<config>`.
 *
 * For each installation (ascending by root):
 * 1. Loads `admin/<root>.ts` (compiler-generated read statements over `__grizzle__<root>`).
 * 2. Loads each login role export from the build's generated `<m>.schema.g.js` artifacts — the exact `name` and
 *    `contractId` values the runtime sends to `<internals>.fence` (`GZ001`) — and computes the framed installation
 *    contract digest (`contractId`).
 * 3. Queries the target database inside a `REPEATABLE READ READ ONLY` transaction (`installation`, `accepted`,
 *    `members`, plus `generations` only when reporting pending folders), taking zero write locks and creating zero
 *    rows in `binding_lease`, to prove `state === "ready"`, `buildContract ∈ accepted_contract`, and every login role's
 *    member stands in `contract_member` under `buildContract`.
 *
 * Exits 0 (printing `<root> ready: contract <digest>` per installation) only when every installation is accepted;
 * exits 1 (`GZ0938` `NotReady`, `GZ0939` `BindingUnloaded`, or `GZ0915` `AdminUnloaded`) otherwise; exits 70 (`GZ0922`)
 * when the database cannot be reached or faults.
 */

import { registerHooks } from "node:module"
import { type Admin, adminConnection, type Connection, SqlStateCode } from "@bjornpagen/grizzle-run"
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
	String as Str
} from "effect"
import { adminOf, faultOf, hexOf, isHex32, settled, statement, utility } from "#cli/apply.ts"
import {
	BindingUnloaded,
	type CliError,
	cliError,
	DatabaseFault,
	NotReady,
	type ReadyShortfall,
	type UnreadyInstallation
} from "#cli/errors.ts"
import { type Installation, installationsOf, textOrder } from "#cli/installations.ts"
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

/** One installation's pre-flight inputs loaded from disk before connecting to PostgreSQL. */
interface LoadedReady {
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

/** Loads a generated module `<m>.schema.g.js` once per run and returns its namespace object. */
const loadGeneratedModule = (
	project: Project,
	modulePath: string,
	cache: Map<string, unknown>
): Effect.Effect<unknown, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const absGenerated = `${stemOf(path.resolve(project.root, modulePath))}.g.js`
		const cached = cache.get(absGenerated)
		if (cached !== undefined) {
			return cached
		}
		const shown = `${stemOf(modulePath)}.g.js`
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

/**
 * Extracts this build's sorted login role members and framed installation contract digest directly from the generated
 * `<m>.schema.g.js` modules emitted for `installation`.
 */
const buildContractOf = (
	project: Project,
	installation: Installation,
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
		const collected: Array<BuildLoginMember> = []
		for (const exp of loginExports) {
			const ns = yield* loadGeneratedModule(project, exp.module, moduleCache)
			const shown = `${stemOf(exp.module)}.g.js`
			const value: unknown = Predicate.isObject(ns) ? Reflect.get(ns, exp.export) : undefined
			const roleName = isRecord(value) ? value["name"] : undefined
			const formatVersion = isRecord(value) ? value["bindingFormatVersion"] : undefined
			const member = isRecord(value) ? value["contractId"] : undefined
			if (
				formatVersion !== 1 ||
				typeof roleName !== "string" ||
				roleName === "" ||
				!isHex32(member)
			) {
				return yield* cliError(
					new BindingUnloaded({
						at: shown,
						detail: `its export ${exp.export} is no generated login role binding; run grizzle generate`
					})
				)
			}
			collected.push({ login: roleName, member })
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
		return { buildContract, members }
	})

/** Checks one installation inside a `REPEATABLE READ READ ONLY` transaction (zero write locks, zero leases). */
const checkInstallationReady = (
	db: Connection,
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
		const installations = yield* installationsOf(project)
		const moduleCache = new Map<string, unknown>()
		const loaded: Array<LoadedReady> = []
		for (const inst of installations) {
			const admin = yield* adminOf(project, inst.root)
			const { buildContract, members } = yield* buildContractOf(project, inst, moduleCache)
			loaded.push({
				root: inst.root,
				admin,
				buildContract,
				members,
				folders: Arr.map(inst.folders, (f) => f.folder)
			})
		}
		const byRoot = Arr.sort(
			loaded,
			Order.mapInput(textOrder, (l: LoadedReady) => l.root)
		)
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
