/**
 * `grizzle ready <config>`: read-only deploy pre-flight proving the target database already accepts this build's
 * compiled contract for every installation in `<config>`.
 *
 * Scope: `reports/<root>/build.json` is not cryptographically signed or authenticated. `ready` closes stale outputs
 * after a schema, configuration, history, or compiler change, accidental edits to generated files, partial checkouts,
 * and missing or orphaned artifacts. It does not provide tamper-evidence against coordinated edits to both a generated
 * file and its `build.json` digest (`grizzle check` regenerates and compares in CI).
 *
 * Before executing a single `import()` of any generated file or connecting to PostgreSQL:
 * 1. Validates every committed migration folder's sequence and snapshot metadata (canonical JSON, format/version,
 *    root, ordinal, and contract on every non-head folder; full schema description, `adviceMode`, and contract on the
 *    head folder) and constructs each installation's canonical `history` text matching `generate`.
 * 2. Reads every installation's compiler-emitted build report (`reports/<root>/build.json`, format `grizzle.build` v1,
 *    exact canonical byte form with trailing newline) and cross-checks `grizzle.generated.json` against the closed
 *    manifest set (`manifestPathsOf`, shared with `generate.ts`) plus any listed outside-project package module that
 *    emits nothing whose generated `<m>.g.js` still stands.
 * 3. Resolves the expected compiler identity from the engine artifact this CLI would run (`expectedEngine`): when
 *    present (`known`, read from `engine.json` or build stamp), checks every `build.engine` against it; when absent
 *    (`absent`, as in `--prod` deploy closures without the `@bjornpagen/grizzle-engine` devDependency), checks every
 *    installation shares one `build.engine`. Computes `bundleDigest` over that engine identity and every installation's
 *    `(root, planAdvice, installer, description, emit, history)` and verifies `build.bundle` plus exact raw-byte SHA-256
 *    of every generated artifact (`admin/<root>.ts`, every emitted `<m>.g.js` + `<m>.g.d.ts`, `clients/`, `openapi/`,
 *    `mcp/`, `publications/`) for every installation BEFORE executing a single `import()`.
 * 4. Serves the exact hashed buffers to Node's ESM loader via `load` hooks (`shortCircuit: true`) so the bytes Node
 *    executes are the exact bytes verified, loads `admin/<root>.ts` and the verified `<m>.g.js` modules to extract each
 *    login role's `contractId`, computes the framed installation contract digest (`contractId`), and cross-checks the
 *    committed head snapshot (`contract`, `planAdvice`, and schema description).
 *
 * Against PostgreSQL:
 * Queries each installation inside a `REPEATABLE READ READ ONLY` transaction (`installation`, `accepted`, `members`,
 * plus `generations` only when reporting pending folders), taking zero write locks and creating zero rows in
 * `binding_lease`, to prove `state === "ready"`, `buildContract ∈ accepted_contract`, and every login role's member
 * stands in `contract_member` under `buildContract`, reporting every unready installation in one run.
 *
 * Exits 0 (printing `<root> ready: contract <digest>` per installation) only when every installation is accepted;
 * exits 1 (`GZ0938` `NotReady`, `GZ0939` `BindingUnloaded`, `GZ0915` `AdminUnloaded`, `GZ0908` `ManifestMalformed`,
 * `GZ0914` `Symlinked`, `GZ0906` `SnapshotMissing`/`SnapshotMalformed`, or `GZ0917` `Diverged`) otherwise; exits 70
 * (`GZ0922` or `GZ0920`) when the database cannot be reached or an engine manifest faults.
 */

import { registerHooks } from "node:module"
import {
	type Admin,
	adminConnection,
	type PipelinedConnection,
	SqlStateCode
} from "@bjornpagen/grizzle-run"
import {
	bundleDigestWithExternal,
	contractId,
	type DocumentKind
} from "@bjornpagen/grizzle-text/protocol"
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
import { faultOf, hexOf, loadVerifiedAdmin, settled, statement, utility } from "#cli/apply.ts"
import {
	buildReportName,
	type BuildReport,
	parseBuildReport,
	sha256Bytes
} from "#cli/build-report.ts"
import { isInsidePath, isPackageModule } from "#cli/config.ts"
import { packageModuleFiles } from "#cli/describe.ts"
import type { ExpectedEngineIdentity } from "#cli/engine.ts"
import {
	adminConnectionError,
	AdminUnloaded,
	BindingUnloaded,
	type CliError,
	cliError,
	NotReady,
	type ReadyShortfall,
	type UnreadyInstallation
} from "#cli/errors.ts"
import { assertInternalsV2 } from "#cli/format-migration.ts"
import {
	manifestFile,
	type ManifestInventory,
	manifestPathsOf,
	readGeneratedManifest
} from "#cli/generate.ts"
import {
	contained,
	externalCatalogsOf,
	isHex32,
	type ReadyInstallation,
	readyInstallationsOf,
	textOrder
} from "#cli/installations.ts"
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

/** One loaded verified login role export ready for narrowing by `grizzle verify`. */
export interface LoadedLoginBinding {
	readonly shown: string
	readonly exportKey: string
	readonly value: unknown
}

/** One installation's verified build artifacts plus its raw loaded login bindings for `grizzle verify`. */
export interface LoadedReadyBindings {
	readonly ready: LoadedReady
	readonly bindings: ReadonlyArray<LoadedLoginBinding>
}

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

const messageOf = (e: unknown): string =>
	isRecord(e) && typeof e["message"] === "string" ? e["message"] : String(e)

const stemOf = (module: string): string => Str.slice(0, -".ts".length)(module)

/** Whether an export value in a generated `<m>.schema.g.js` module is a generated login role binding. */
const isLoginBindingExport = (v: unknown): boolean =>
	isRecord(v) && Rec.has(v, "bindingFormatVersion")

/** Converts the compiler-emitted build reports into the closed `ManifestInventory` shared with `generate.ts`. */
const inventoryOfBuilds = (builds: ReadonlyArray<BuildReport>): ManifestInventory => {
	const modules: Array<string> = []
	const clients: Array<{ readonly root: string; readonly login: string }> = []
	const documents: Array<{
		readonly kind: DocumentKind
		readonly root: string
		readonly name: string
	}> = []
	const adminRoots: Array<string> = []
	const publicationRoots: Array<string> = []
	const reports: Array<{ readonly root: string; readonly name: string }> = []
	for (const b of builds) {
		adminRoots.push(b.root)
		reports.push({ root: b.root, name: buildReportName })
		for (const m of b.modules) {
			modules.push(m.module)
		}
		for (const c of b.clients) {
			clients.push({ root: b.root, login: c.login })
		}
		for (const d of b.documents) {
			documents.push({ kind: d.kind, root: b.root, name: d.name })
		}
		if (b.publications.kind === "present") {
			publicationRoots.push(b.root)
		}
	}
	return { modules, clients, documents, adminRoots, publicationRoots, reports }
}

/**
 * Imports an already SHA-256-verified generated schema module (`<m>.schema.g.js`) by the fixed specifier
 * `grizzle:generated`, serving the exact verified bytes from `entryBytes` and `verifiedModules` directly through a
 * `load` hook (`shortCircuit: true`) under a fresh query nonce so Node never re-reads any verified `.g.js` from disk
 * and repeated in-process loads never read a stale cached ESM entry. Any relative, absolute, or `file:` import from a
 * tracked module that does not stand in `verifiedModules` is refused instead of falling through to `nextResolve`.
 */
const importGenerated = (
	url: string,
	shown: string,
	entryBytes: Uint8Array,
	nonce: number,
	verifiedModules: ReadonlyMap<string, Uint8Array>
): Promise<unknown> => {
	const queryTag = `?grizzle=${String(nonce)}`
	const versionedUrl = `${url}${queryTag}`
	const trackedSources = new Map<string, Uint8Array>([[versionedUrl, entryBytes]])
	const hook = registerHooks({
		resolve: (specifier, context, nextResolve) => {
			if (specifier === "grizzle:generated" && context.parentURL === import.meta.url) {
				return { url: versionedUrl, shortCircuit: true }
			}
			if (
				context.parentURL !== undefined &&
				trackedSources.has(context.parentURL) &&
				(Str.startsWith("./")(specifier) ||
					Str.startsWith("../")(specifier) ||
					Str.startsWith("/")(specifier) ||
					Str.startsWith("file:")(specifier))
			) {
				const resolvedTarget = new URL(specifier, context.parentURL)
				resolvedTarget.search = ""
				resolvedTarget.hash = ""
				const baseUrl = resolvedTarget.href
				const targetBytes = verifiedModules.get(baseUrl)
				if (targetBytes === undefined) {
					throw new BindingUnloaded({
						at: shown,
						detail: `imports unverified relative module ${specifier}; run grizzle generate`
					})
				}
				const finalUrl = `${baseUrl}${queryTag}`
				trackedSources.set(finalUrl, targetBytes)
				return { url: finalUrl, shortCircuit: true }
			}
			return nextResolve(specifier, context)
		},
		load: (loadedUrl, context, nextLoad) => {
			const source = trackedSources.get(loadedUrl)
			if (source !== undefined) {
				return { format: "module", source, shortCircuit: true }
			}
			return nextLoad(loadedUrl, context)
		}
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
	pendingFolders: ReadonlyArray<string>,
	activeFolder: string
): ReadyVerdict => {
	if (state !== "ready") {
		return {
			kind: "unready",
			shortfall: { kind: "notReadyState", buildContract, state, folder: activeFolder }
		}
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

/** Loads an already SHA-256-verified generated module at `absGenerated` once per run from `verifiedModules`. */
const loadGeneratedModuleAt = (
	absGenerated: string,
	shown: string,
	cache: Map<string, unknown>,
	verifiedModules: ReadonlyMap<string, Uint8Array>
): Effect.Effect<unknown, CliError, Path.Path> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const cached = cache.get(absGenerated)
		if (cached !== undefined) {
			return cached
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
		const verifiedBytes = verifiedModules.get(baseUrl.href)
		if (verifiedBytes === undefined) {
			return yield* cliError(
				new BindingUnloaded({
					at: shown,
					detail: "was not verified before load; run grizzle generate"
				})
			)
		}
		const nonce = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
		const namespace = yield* Effect.tryPromise({
			try: () => importGenerated(baseUrl.href, shown, verifiedBytes, nonce, verifiedModules),
			catch: (e) =>
				cliError(
					e instanceof BindingUnloaded
						? e
						: new BindingUnloaded({
								at: shown,
								detail: `does not load: ${messageOf(e)}; run grizzle generate`
							})
				)
		})
		cache.set(absGenerated, namespace)
		return namespace
	})

/** Loads a verified generated module `<m>.schema.g.js` relative to `project.root` once per run. */
const loadGeneratedModule = (
	project: Project,
	modulePath: string,
	cache: Map<string, unknown>,
	verifiedModules: ReadonlyMap<string, Uint8Array>
): Effect.Effect<unknown, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const shown = `${stemOf(modulePath)}.g.js`
		if (isInsidePath(modulePath)) {
			yield* contained(project, shown)
		}
		const absGenerated = `${stemOf(path.resolve(project.root, modulePath))}.g.js`
		return yield* loadGeneratedModuleAt(absGenerated, shown, cache, verifiedModules)
	})

/** Reads an expected project file's raw bytes under symlink confinement, refusing missing/unreadable files as `GZ0939`. */
const readExpectedArtifactBytes = (
	project: Project,
	relPath: string
): Effect.Effect<Uint8Array, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		yield* contained(project, relPath)
		const abs = path.join(project.root, relPath)
		const present = yield* fs
			.exists(abs)
			.pipe(
				Effect.mapError((e) =>
					cliError(new BindingUnloaded({ at: relPath, detail: `does not read: ${e.message}` }))
				)
			)
		if (!present) {
			return yield* cliError(
				new BindingUnloaded({ at: relPath, detail: "does not exist; run grizzle generate" })
			)
		}
		return yield* fs
			.readFile(abs)
			.pipe(
				Effect.mapError((e) =>
					cliError(new BindingUnloaded({ at: relPath, detail: `does not read: ${e.message}` }))
				)
			)
	})

/** Reads an expected project file as UTF-8 text under symlink confinement, refusing missing/unreadable files as `GZ0939`. */
const readExpectedArtifactText = (
	project: Project,
	relPath: string
): Effect.Effect<string, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		yield* contained(project, relPath)
		const abs = path.join(project.root, relPath)
		const present = yield* fs
			.exists(abs)
			.pipe(
				Effect.mapError((e) =>
					cliError(new BindingUnloaded({ at: relPath, detail: `does not read: ${e.message}` }))
				)
			)
		if (!present) {
			return yield* cliError(
				new BindingUnloaded({ at: relPath, detail: "does not exist; run grizzle generate" })
			)
		}
		return yield* fs
			.readFileString(abs)
			.pipe(
				Effect.mapError((e) =>
					cliError(new BindingUnloaded({ at: relPath, detail: `does not read: ${e.message}` }))
				)
			)
	})

/** Reads an expected generated file's raw bytes outside the project root (a listed package module's pair file). */
const readExpectedBesideBytes = (
	absPath: string,
	shown: string
): Effect.Effect<Uint8Array, CliError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const present = yield* fs
			.exists(absPath)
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
		return yield* fs
			.readFile(absPath)
			.pipe(
				Effect.mapError((e) =>
					cliError(new BindingUnloaded({ at: shown, detail: `does not read: ${e.message}` }))
				)
			)
	})

/** Reads and validates an installation's compiler-emitted `reports/<root>/build.json`. */
const readBuildReport = (
	project: Project,
	root: string
): Effect.Effect<BuildReport, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const relPath = `reports/${root}/${buildReportName}`
		const text = yield* readExpectedArtifactText(project, relPath)
		const parsed = parseBuildReport(text, root)
		if (parsed.kind === "malformed") {
			return yield* cliError(new BindingUnloaded({ at: relPath, detail: parsed.detail }))
		}
		return parsed.report
	})

/** Category-specific diagnostic message for an extra entry present in `grizzle.generated.json`. */
const extraManifestDetail = (p: string): string => {
	if (Str.startsWith("admin/")(p) && Str.endsWith(".ts")(p)) {
		return `is recorded in ${manifestFile} for no installation declared by the configuration; run grizzle generate`
	}
	if (Str.endsWith(".g.js")(p) || Str.endsWith(".g.d.ts")(p)) {
		return `is recorded in ${manifestFile} for no schema module declared by the configuration; run grizzle generate`
	}
	if (Str.startsWith("clients/")(p) || Str.startsWith("openapi/")(p)) {
		return `is recorded in ${manifestFile} for no HTTP endpoint declared by the configuration; run grizzle generate`
	}
	if (Str.startsWith("mcp/")(p)) {
		return `is recorded in ${manifestFile} for no MCP endpoint declared by the configuration; run grizzle generate`
	}
	if (Str.startsWith("publications/")(p)) {
		return `is recorded in ${manifestFile} for no publication declared by the configuration; run grizzle generate`
	}
	if (Str.startsWith("reports/")(p)) {
		return `is recorded in ${manifestFile} for no report declared by the build; run grizzle generate`
	}
	return `is recorded in ${manifestFile} for no artifact declared by the configuration; run grizzle generate`
}

/**
 * Cross-checks `grizzle.generated.json` against the exact closed manifest path set computed by `manifestPathsOf`
 * (the single function shared with `generate.ts`) from the compiler's `reports/<root>/build.json` reports: refuses
 * every extra entry regardless of suffix or directory, and every expected entry missing from the manifest.
 */
const verifyManifestCoverage = (
	installations: ReadonlyArray<ReadyInstallation>,
	builds: ReadonlyArray<BuildReport>,
	manifestPaths: ReadonlyArray<string>
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const manifestSet = new Set(manifestPaths)
		const expectedList = manifestPathsOf(inventoryOfBuilds(builds))
		const expectedPaths = new Set(expectedList)
		const expectedAdmins = new Set(Arr.map(installations, (inst) => `admin/${inst.root}.ts`))
		for (const p of manifestPaths) {
			if (!expectedPaths.has(p)) {
				return yield* cliError(
					new BindingUnloaded({
						at: p,
						detail: extraManifestDetail(p)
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
		for (const p of expectedList) {
			if (expectedAdmins.has(p)) {
				continue
			}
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

/** Verifies one project-local generated file matches the exact raw-byte SHA-256 recorded in `build.json` and returns those exact bytes. */
const verifyArtifactDigest = (
	project: Project,
	relPath: string,
	expectedSha256: string,
	what: string
): Effect.Effect<Uint8Array, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const bytes = yield* readExpectedArtifactBytes(project, relPath)
		if (sha256Bytes(bytes) !== expectedSha256) {
			return yield* cliError(
				new BindingUnloaded({
					at: relPath,
					detail: `${what} differs from what grizzle generate wrote; run grizzle generate`
				})
			)
		}
		return bytes
	})

/** Verifies one listed outside-project package module pair file matches the exact raw-byte SHA-256 recorded in `build.json` and returns those exact bytes. */
const verifyBesideDigest = (
	absPath: string,
	shown: string,
	expectedSha256: string,
	what: string
): Effect.Effect<Uint8Array, CliError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const bytes = yield* readExpectedBesideBytes(absPath, shown)
		if (sha256Bytes(bytes) !== expectedSha256) {
			return yield* cliError(
				new BindingUnloaded({
					at: shown,
					detail: `${what} differs from what grizzle generate wrote; run grizzle generate`
				})
			)
		}
		return bytes
	})

/**
 * Verifies `build.engine` (when `expectedEngine` is `known`), `build.bundle`, and every artifact recorded in `build`
 * (`admin/<root>.ts`, every emitted `.g.js` and `.g.d.ts`, `clients/`, `openapi/`, `mcp/`, `publications/`) against
 * disk BEFORE any `import()` runs, recording each verified `.g.js` buffer in `verifiedModules` and returning the
 * verified `admin/<root>.ts` bytes so Node imports the exact bytes hashed.
 */
const verifyBuildArtifacts = (
	project: Project,
	inst: ReadyInstallation,
	build: BuildReport,
	expectedEngine: ExpectedEngineIdentity,
	expectedBundle: string,
	verifiedModules: Map<string, Uint8Array>
): Effect.Effect<Uint8Array, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const reportAt = `reports/${build.root}/${buildReportName}`
		if (expectedEngine.kind === "known" && build.engine !== expectedEngine.identity) {
			return yield* cliError(
				new BindingUnloaded({
					at: reportAt,
					detail: `was generated by engine ${build.engine}; the engine installed at ${expectedEngine.at} is ${expectedEngine.identity}; if the checkout was generated by the newer engine, reinstall the engine; otherwise run grizzle generate`
				})
			)
		}
		if (build.bundle !== expectedBundle) {
			return yield* cliError(
				new BindingUnloaded({
					at: reportAt,
					detail:
						"was generated from different schema modules, history, configuration, or compiler; run grizzle generate"
				})
			)
		}
		const adminBytes = yield* verifyArtifactDigest(
			project,
			`admin/${build.root}.ts`,
			build.admin,
			"admin module"
		)
		const emittedModules = Arr.sort(
			Arr.dedupe(Arr.map(inst.input.emit.exports, (e) => e.module)),
			textOrder
		)
		const emittedSet = new Set(emittedModules)
		const reportedSet = new Set<string>()
		for (const m of build.modules) {
			if (!emittedSet.has(m.module)) {
				return yield* cliError(
					new BindingUnloaded({
						at: reportAt,
						detail: `lists module ${m.module}, which ${build.root} does not emit; run grizzle generate`
					})
				)
			}
			if (reportedSet.has(m.module)) {
				return yield* cliError(
					new BindingUnloaded({
						at: reportAt,
						detail: `lists module ${m.module} twice; run grizzle generate`
					})
				)
			}
			reportedSet.add(m.module)
		}
		for (const mod of emittedModules) {
			if (!reportedSet.has(mod)) {
				return yield* cliError(
					new BindingUnloaded({
						at: reportAt,
						detail: `omits emitted module ${mod}; run grizzle generate`
					})
				)
			}
		}
		for (const m of build.modules) {
			const jsRel = `${stemOf(m.module)}.g.js`
			const dtsRel = `${stemOf(m.module)}.g.d.ts`
			const absBase = stemOf(path.resolve(project.root, m.module))
			const absJs = `${absBase}.g.js`
			const jsBytes = isInsidePath(m.module)
				? yield* verifyArtifactDigest(project, jsRel, m.js, "generated module")
				: yield* verifyBesideDigest(absJs, jsRel, m.js, "generated module")
			if (isInsidePath(m.module)) {
				yield* verifyArtifactDigest(project, dtsRel, m.dts, "generated declaration")
			} else {
				yield* verifyBesideDigest(`${absBase}.g.d.ts`, dtsRel, m.dts, "generated declaration")
			}
			const jsUrl = yield* path.toFileUrl(absJs).pipe(
				Effect.mapError((e) =>
					cliError(
						new BindingUnloaded({
							at: jsRel,
							detail: `does not load: ${e.message}; run grizzle generate`
						})
					)
				)
			)
			verifiedModules.set(jsUrl.href, jsBytes)
		}
		const seenClients = new Set<string>()
		for (const c of build.clients) {
			if (seenClients.has(c.login)) {
				return yield* cliError(
					new BindingUnloaded({
						at: reportAt,
						detail: `lists client ${c.login} twice; run grizzle generate`
					})
				)
			}
			seenClients.add(c.login)
			yield* verifyArtifactDigest(
				project,
				`clients/${build.root}/${c.login}.client.g.ts`,
				c.sha256,
				"generated HTTP client module"
			)
		}
		const seenDocuments = new Set<string>()
		for (const d of build.documents) {
			const docKey = `${d.kind}/${d.name}`
			if (seenDocuments.has(docKey)) {
				return yield* cliError(
					new BindingUnloaded({
						at: reportAt,
						detail: `lists document ${docKey} twice; run grizzle generate`
					})
				)
			}
			seenDocuments.add(docKey)
			yield* verifyArtifactDigest(
				project,
				`${d.kind}/${build.root}/${d.name}.json`,
				d.sha256,
				d.kind === "openapi" ? "generated OpenAPI document" : "generated MCP catalogue"
			)
		}
		if (build.publications.kind === "present") {
			yield* verifyArtifactDigest(
				project,
				`publications/${build.root}.json`,
				build.publications.sha256,
				"generated publications file"
			)
		}
		return adminBytes
	})

/**
 * Extracts this build's sorted login role members and framed installation contract digest from already SHA-256-verified
 * `<m>.schema.g.js` buffers, refusing stale extra login role exports, missing or malformed bindings, duplicate login
 * roles, and committed head snapshot contract/`planAdvice`/description drift.
 */
const buildContractOf = (
	project: Project,
	installation: ReadyInstallation,
	moduleCache: Map<string, unknown>,
	verifiedModules: ReadonlyMap<string, Uint8Array>
): Effect.Effect<
	{
		readonly buildContract: string
		readonly members: Arr.NonEmptyReadonlyArray<BuildLoginMember>
		readonly bindings: ReadonlyArray<LoadedLoginBinding>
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
		const expectedByModule = new Map<string, Set<string>>()
		for (const exp of loginExports) {
			const forModule = expectedByModule.get(exp.module) ?? new Set<string>()
			forModule.add(exp.export)
			expectedByModule.set(exp.module, forModule)
		}
		const collected: Array<BuildLoginMember> = []
		const bindings: Array<LoadedLoginBinding> = []
		for (const modulePath of allModules) {
			const ns = yield* loadGeneratedModule(project, modulePath, moduleCache, verifiedModules)
			const shown = `${stemOf(modulePath)}.g.js`
			const expectedInModule = expectedByModule.get(modulePath) ?? new Set<string>()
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
			const orderedExpected = Arr.sort(Arr.fromIterable(expectedInModule), textOrder)
			for (const exportKey of orderedExpected) {
				const value: unknown = Predicate.isObject(ns) ? Reflect.get(ns, exportKey) : undefined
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
							detail: `its export ${exportKey} is no generated login role binding; run grizzle generate`
						})
					)
				}
				collected.push({ login: roleName, member })
				bindings.push({ shown, exportKey, value })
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
		if (installation.head.kind === "head" && installation.head.adviceMode !== project.planAdvice) {
			return yield* cliError(
				new BindingUnloaded({
					at: installation.head.snapshot,
					detail: `committed snapshot planAdvice ${installation.head.adviceMode} differs from configuration planAdvice ${project.planAdvice}; run grizzle migrate new ${project.configFile} <name>`
				})
			)
		}
		if (
			installation.head.kind === "head" &&
			installation.head.descriptionText !== installation.descriptionText
		) {
			return yield* cliError(
				new BindingUnloaded({
					at: installation.head.snapshot,
					detail: `committed snapshot description differs from current schema modules; run grizzle migrate new ${project.configFile} <name>`
				})
			)
		}
		return { buildContract, members, bindings }
	})

/**
 * Verifies every local build artifact and returns each installation's `LoadedReady` together with its verified loaded
 * login role binding exports (shared by `grizzle ready` and `grizzle verify` so generated `.g.js` modules pass through
 * one verified-bytes loader).
 */
export const loadReadyBuildBindings = (
	project: Project,
	expectedEngine: ExpectedEngineIdentity
): Effect.Effect<
	Arr.NonEmptyReadonlyArray<LoadedReadyBindings>,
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
		const pairs: Array<{ readonly inst: ReadyInstallation; readonly build: BuildReport }> = []
		for (const inst of installations) {
			const build = yield* readBuildReport(project, inst.root)
			pairs.push({ inst, build })
		}
		yield* verifyManifestCoverage(
			installations,
			Arr.map(pairs, (p) => p.build),
			manifest.paths
		)
		yield* verifyOrphanPackageModules(project, installations)
		const [firstPair] = pairs
		if (firstPair === undefined) {
			return yield* cliError(
				new BindingUnloaded({
					at: project.configFile,
					detail: "configuration declares no installation"
				})
			)
		}
		let bundleEngineId: string
		if (expectedEngine.kind === "known") {
			bundleEngineId = expectedEngine.identity
		} else {
			bundleEngineId = firstPair.build.engine
			for (const { build } of pairs) {
				if (build.engine !== bundleEngineId) {
					return yield* cliError(
						new BindingUnloaded({
							at: `reports/${build.root}/${buildReportName}`,
							detail:
								"was generated by a different compiler than another installation in this project; run grizzle generate"
						})
					)
				}
			}
		}
		const externals = yield* externalCatalogsOf(
			project,
			Arr.map(installations, (inst) => inst.root)
		)
		const expectedBundle = bundleDigestWithExternal(
			bundleEngineId,
			Arr.map(installations, (inst) => ({
				root: inst.root,
				planAdvice: project.planAdvice,
				installer: project.installer,
				descriptionText: inst.descriptionText,
				emitText: inst.emitText,
				historyText: inst.historyText
			})),
			Arr.map(externals, (e) => ({ root: e.root, text: e.text }))
		)
		const verifiedAdmins = new Map<string, Uint8Array>()
		const verifiedModules = new Map<string, Uint8Array>()
		const bindingsByRoot = new Map<string, ReadonlyArray<LoadedLoginBinding>>()
		for (const { inst, build } of pairs) {
			const adminBytes = yield* verifyBuildArtifacts(
				project,
				inst,
				build,
				expectedEngine,
				expectedBundle,
				verifiedModules
			)
			verifiedAdmins.set(inst.root, adminBytes)
		}
		const moduleCache = new Map<string, unknown>()
		const loaded: Array<LoadedReady> = []
		for (const { inst } of pairs) {
			const adminBytes = verifiedAdmins.get(inst.root)
			if (adminBytes === undefined) {
				return yield* cliError(
					new AdminUnloaded({
						at: `admin/${inst.root}.ts`,
						detail: "was not verified before load; run grizzle generate"
					})
				)
			}
			const admin = yield* loadVerifiedAdmin(project, inst.root, adminBytes)
			const { buildContract, members } = yield* buildContractOf(
				project,
				inst,
				moduleCache,
				verifiedModules
			)
			const path = yield* Path.Path
			const instBindings: Array<LoadedLoginBinding> = []
			for (const exp of Arr.filter(inst.input.emit.exports, (e) => e.kind === "loginRole")) {
				const absJs = `${stemOf(path.resolve(project.root, exp.module))}.g.js`
				const ns = moduleCache.get(absJs)
				const value: unknown = Predicate.isObject(ns) ? Reflect.get(ns, exp.export) : undefined
				instBindings.push({ shown: `${stemOf(exp.module)}.g.js`, exportKey: exp.export, value })
			}
			bindingsByRoot.set(inst.root, instBindings)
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
		const combined = Arr.map(byRoot, (item): LoadedReadyBindings => ({
			ready: item,
			bindings: bindingsByRoot.get(item.root) ?? []
		}))
		const [first, ...rest] = combined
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

/**
 * Verifies every local build artifact (`grizzle.generated.json`, compiler-emitted `reports/<root>/build.json`,
 * `engine` identity against `expectedEngine`, `bundle` digest covering history and inputs, and exact raw-byte SHA-256
 * of `admin/<root>.ts`, every generated module, declaration, client, OpenAPI document, MCP catalogue, and publications
 * file) BEFORE executing a single `import()`, then serves those exact verified buffers to Node via `load` hooks to
 * compute each installation's contract before connecting to PostgreSQL.
 */
export const loadReadyBuild = (
	project: Project,
	expectedEngine: ExpectedEngineIdentity
): Effect.Effect<
	Arr.NonEmptyReadonlyArray<LoadedReady>,
	CliError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.map(
		loadReadyBuildBindings(project, expectedEngine),
		Arr.map((entry) => entry.ready)
	)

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
			const [state = "", , , activeFolder = ""] = instOutcome.answer.rows[0] ?? []
			if (state !== "ready") {
				return {
					kind: "unready" as const,
					shortfall: {
						kind: "notReadyState" as const,
						buildContract: loaded.buildContract,
						state,
						folder: activeFolder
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
					pendingFolders,
					activeFolder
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
				[],
				activeFolder
			)
		}).pipe(Effect.ensuring(rollback))
	})

/**
 * `grizzle ready <config>`: connects read-only to the target database PostgreSQL's environment names and proves every
 * installation in `<config>` is installed, in state `ready`, and accepts this build's compiled contract and login role
 * members.
 */
export const ready = (
	project: Project,
	expectedEngine: ExpectedEngineIdentity
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const byRoot = yield* loadReadyBuild(project, expectedEngine)
		const shortfalls = yield* Effect.gen(function* () {
			const db = yield* Effect.mapError(adminConnection, (u) =>
				adminConnectionError(u, "connecting")
			)
			yield* assertInternalsV2(
				db,
				project.configFile,
				"ready",
				Arr.map(byRoot, (l) => ({ root: l.root, internals: l.admin.internals }))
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
