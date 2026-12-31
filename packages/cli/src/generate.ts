/**
 * `grizzle generate` and `grizzle check`, one computation (packages/engine/src/protocol.ts): run the configuration's
 * schema modules to their compile inputs, send the engine one request holding every installation's, and hold its whole
 * answer to the files it may name. Ownership is explicit: generate lists every file it writes in
 * `grizzle.generated.json` beside the configuration, and owns exactly the files that record names, so a vendored copy or
 * another tool's output is never touched, wherever it lies. `generate` compiles first and verifies ownership and
 * symlink confinement before touching disk (leaving every existing output untouched on any refusal or fault), stages
 * every changed or new output and the updated manifest into unique hidden sibling temporary files in their target
 * directories, atomically renames each output over its target, atomically renames `grizzle.generated.json`, and deletes
 * genuinely stale previously-owned files strictly at the end; `check` writes nothing and refuses every such file. Both
 * read committed snapshots and leave `migrations/` unchanged. A
 * listed package module's generated pair is written beside its `*.schema.ts` in the package that owns it (its runtime
 * imports it relatively), outside the manifest: the configuration's `modules` list is the closed set of those files,
 * and generate never writes a package module the list does not name.
 */

import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import {
	type Answer,
	type DocumentKind,
	jsonString,
	type NonEmpty,
	readCanonical,
	requestLineWithExternal
} from "@bjornpagen/grizzle-text/protocol"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Order,
	Path,
	Predicate,
	Random,
	String as Str
} from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { buildReportName, parseBuildReport } from "#cli/build-report.ts"
import { isInsidePath, isOwnedSegment } from "#cli/config.ts"
import { packageModuleFiles } from "#cli/describe.ts"
import { type Engine, type ExpectedEngineIdentity, exchange } from "#cli/engine.ts"
import {
	type CliError,
	cliError,
	ManifestMalformed,
	NotOwned,
	Stale,
	type Staleness,
	Undrafted,
	type UndraftedInstallation
} from "#cli/errors.ts"
import {
	contained,
	externalCatalogsOf,
	fileFault,
	type Installation,
	installedOf,
	installationsOf,
	internal,
	migrateNewRequestOf,
	noAuthorization,
	refusedLines,
	snapshotContractOf,
	textOrder
} from "#cli/installations.ts"
import type { Project } from "#cli/project.ts"

/** One file the run writes, by its path from the project root, with its whole text. */
interface OutputFile {
	readonly path: string
	readonly text: string
}

/**
 * One file of a listed package module's generated pair, written beside the module inside the package that owns it
 * (its `*.schema.ts`'s directory): its absolute path, its path as the project shows it, and its whole text. The
 * configuration's `modules` list is the closed set of such files: only a listed module's pair is ever one.
 */
interface BesideFile {
	readonly file: string
	readonly shown: string
	readonly text: string
}

/**
 * One file of the pair of a listed package module outside the project that the run does not answer (the module emits
 * nothing): its absolute path and its path as the project shows it. The listing owns the pair, so generate removes
 * the file and check refuses it. A listed package module inside the project is a project module: the manifest owns
 * its pair.
 */
interface UnansweredBeside {
	readonly file: string
	readonly shown: string
}

/**
 * Everything the run writes: the project's files, which the manifest owns, their closed manifest inventory, the pair
 * of each listed package module outside the project, and each file of such a pair the run does not answer.
 */
interface Outputs {
	readonly files: ReadonlyArray<OutputFile>
	readonly inventory: ManifestInventory
	readonly besides: ReadonlyArray<BesideFile>
	readonly unanswered: ReadonlyArray<UnansweredBeside>
}

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

const stemOf = (module: string): string => Str.slice(0, -".ts".length)(module)

/**
 * Closed inventory of every artifact category that `grizzle generate` can record in `grizzle.generated.json`:
 * shared by `generate` (`compile`/`filesOf`) and `ready` (`verifyManifestCoverage`) so both derive the exact same
 * closed manifest set by construction.
 */
export interface ManifestInventory {
	readonly modules: ReadonlyArray<string>
	readonly clients: ReadonlyArray<{ readonly root: string; readonly login: string }>
	readonly documents: ReadonlyArray<{
		readonly kind: DocumentKind
		readonly root: string
		readonly name: string
	}>
	readonly adminRoots: ReadonlyArray<string>
	readonly publicationRoots: ReadonlyArray<string>
	readonly reports: ReadonlyArray<{ readonly root: string; readonly name: string }>
}

/**
 * The exact closed set of project-local paths recorded in `grizzle.generated.json` for `inventory`, in code point
 * order: local `<m>.g.js` + `<m>.g.d.ts`, `clients/<root>/<login>.client.g.ts`, `<kind>/<root>/<name>.json`,
 * `admin/<root>.ts`, `publications/<root>.json`, and `reports/<root>/<name>`. Both `generate` and `ready` call this
 * single function so their closed manifest sets cannot diverge.
 */
export const manifestPathsOf = (inventory: ManifestInventory): ReadonlyArray<string> => {
	const paths: Array<string> = []
	for (const m of inventory.modules) {
		if (isInsidePath(m)) {
			paths.push(`${stemOf(m)}.g.js`, `${stemOf(m)}.g.d.ts`)
		}
	}
	for (const c of inventory.clients) {
		paths.push(`clients/${c.root}/${c.login}.client.g.ts`)
	}
	for (const d of inventory.documents) {
		paths.push(`${d.kind}/${d.root}/${d.name}.json`)
	}
	for (const root of inventory.adminRoots) {
		paths.push(`admin/${root}.ts`)
	}
	for (const root of inventory.publicationRoots) {
		paths.push(`publications/${root}.json`)
	}
	for (const r of inventory.reports) {
		paths.push(`reports/${r.root}/${r.name}`)
	}
	return Arr.sort(Arr.dedupe(paths), textOrder)
}

/**
 * The files a generated answer writes, each member checked against the request: a project module's pair beside it in
 * the project; a listed package module's (describe names it by its file's path from the root, which leaves the root)
 * beside its file in its package, which must be one of `packageFiles` (the listed package modules resolved); a module
 * no installation emits, or a path outside the root no listed module resolves to, is the engine's fault.
 */
const filesOf = (
	inputs: ReadonlyMap<string, CompileInput>,
	answer: Extract<Answer, { readonly kind: "generated" }>,
	packageFiles: ReadonlySet<string>,
	absoluteOf: (module: string) => string,
	shownOf: (file: string) => string
): Effect.Effect<Outputs, CliError> =>
	Effect.gen(function* () {
		const emitted = new Set<string>()
		for (const input of inputs.values()) {
			for (const e of input.emit.exports) {
				emitted.add(e.module)
			}
		}
		const files: Array<OutputFile> = []
		const besides: Array<BesideFile> = []
		const localModules: Array<string> = []
		const clients: Array<{ readonly root: string; readonly login: string }> = []
		const documents: Array<{
			readonly kind: DocumentKind
			readonly root: string
			readonly name: string
		}> = []
		const adminRoots: Array<string> = []
		const publicationRoots: Array<string> = []
		const reports: Array<{ readonly root: string; readonly name: string }> = []
		for (const m of answer.modules) {
			if (!emitted.has(m.module)) {
				return yield* internal(
					`the engine answered the module ${m.module}, which no installation emits`
				)
			}
			if (isInsidePath(m.module)) {
				localModules.push(m.module)
				files.push(
					{ path: `${stemOf(m.module)}.g.js`, text: m.js },
					{ path: `${stemOf(m.module)}.g.d.ts`, text: m.dts }
				)
				continue
			}
			const file = absoluteOf(m.module)
			if (!packageFiles.has(file)) {
				return yield* internal(
					`the engine answered the module ${m.module} outside the project, which no listed package module is`
				)
			}
			for (const [extension, text] of [
				[".g.js", m.js],
				[".g.d.ts", m.dts]
			] as const) {
				const pair = `${stemOf(file)}${extension}`
				besides.push({ file: pair, shown: shownOf(pair), text })
			}
		}
		for (const c of answer.clients) {
			if (!inputs.has(c.root) || !isOwnedSegment(c.login)) {
				return yield* internal(
					`the engine answered the client ${c.root}/${c.login}, which names no installation's login`
				)
			}
			clients.push({ root: c.root, login: c.login })
			files.push({ path: `clients/${c.root}/${c.login}.client.g.ts`, text: c.text })
		}
		for (const d of answer.documents) {
			if (!inputs.has(d.root) || !isOwnedSegment(d.name)) {
				return yield* internal(
					`the engine answered the document ${d.kind}/${d.root}/${d.name}, which names no installation's login`
				)
			}
			documents.push({ kind: d.kind, root: d.root, name: d.name })
			files.push({ path: `${d.kind}/${d.root}/${d.name}.json`, text: d.text })
		}
		for (const a of answer.admin) {
			if (!inputs.has(a.root)) {
				return yield* internal(
					`the engine answered admin/${a.root}.ts, which names no installation`
				)
			}
			adminRoots.push(a.root)
			files.push({ path: `admin/${a.root}.ts`, text: a.text })
		}
		for (const p of answer.publications) {
			if (!inputs.has(p.root)) {
				return yield* internal(
					`the engine answered publications/${p.root}.json, which names no installation`
				)
			}
			publicationRoots.push(p.root)
			files.push({ path: `publications/${p.root}.json`, text: p.text })
		}
		for (const r of answer.reports) {
			if (!inputs.has(r.root) || !isOwnedSegment(r.name)) {
				return yield* internal(
					`the engine answered the report ${r.root}/${r.name}, which names no installation's`
				)
			}
			reports.push({ root: r.root, name: r.name })
			files.push({ path: `reports/${r.root}/${r.name}`, text: r.text })
		}
		const paths = new Set(Arr.map(files, (f) => f.path))
		if (paths.size !== files.length) {
			return yield* internal("the engine answered two files at one path")
		}
		const answeredBesides = new Set(Arr.map(besides, (b) => b.file))
		const unanswered: Array<UnansweredBeside> = []
		for (const file of Arr.sort(Arr.fromIterable(packageFiles), textOrder)) {
			if (isInsidePath(shownOf(file))) {
				continue
			}
			for (const extension of [".g.js", ".g.d.ts"] as const) {
				const pair = `${stemOf(file)}${extension}`
				if (!answeredBesides.has(pair)) {
					unanswered.push({ file: pair, shown: shownOf(pair) })
				}
			}
		}
		const inventory: ManifestInventory = {
			modules: localModules,
			clients,
			documents,
			adminRoots,
			publicationRoots,
			reports
		}
		const outputs: Outputs = { files, inventory, besides, unanswered }
		return outputs
	})

/** Everything `compile` computes: the generated outputs plus the project's installations. */
interface Compiled extends Outputs {
	readonly installations: NonEmpty<Installation>
}

/**
 * Runs the schema modules and the engine to the files generate writes, every one checked: on the author's mistakes the
 * run fails `Refused`, each at its span, and nothing is answered. When `expectedEngine` is `known`, verifies every
 * installation's `reports/<root>/build.json` parses cleanly and carries `build.engine === expectedEngine.identity`,
 * closing any divergence between an engine artifact's declared identity and the binary's emitted reports.
 */
const compile = (
	project: Project,
	engine: Engine,
	expectedEngine: ExpectedEngineIdentity
): Effect.Effect<
	Compiled,
	CliError,
	FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const installations = yield* installationsOf(project)
		const externals = yield* externalCatalogsOf(
			project,
			Arr.map(installations, (i) => i.root)
		)
		const packageFiles = new Set(
			project.inputs.kind === "modules"
				? (yield* packageModuleFiles(project, project.inputs.modules)).values()
				: []
		)
		const inputs = new Map(Arr.map(installations, (i) => [i.root, i.input] as const))
		const answer = yield* exchange(
			engine,
			requestLineWithExternal(
				{
					kind: "generate",
					installations: yield* installedOf({ ...project, retirements: [] }, installations)
				},
				Arr.map(externals, (e) => e.text)
			)
		)
		switch (answer.kind) {
			case "ice":
				return yield* internal(`internal compiler error: ${answer.message}`)
			case "unreadable":
				return yield* internal(
					`the engine could not read the request (${answer.code} at ${answer.path}): ${answer.message}`
				)
			case "refused":
				return yield* refusedLines(project, installations, () => undefined, answer.refusals)
			case "generated": {
				const answered = yield* filesOf(
					inputs,
					answer,
					packageFiles,
					(module) => path.resolve(project.root, module),
					(file) => path.relative(project.root, file)
				)
				if (expectedEngine.kind === "known") {
					const seenBuildRoots = new Set<string>()
					for (const r of answer.reports) {
						if (r.name !== buildReportName) {
							continue
						}
						const parsed = parseBuildReport(r.text, r.root)
						if (parsed.kind === "malformed") {
							return yield* internal(
								`the engine at ${expectedEngine.at} answered a malformed reports/${r.root}/${r.name}; repack or reinstall the engine at ${expectedEngine.at}`
							)
						}
						if (parsed.report.engine !== expectedEngine.identity) {
							return yield* internal(
								`the engine at ${expectedEngine.at} declares identity ${expectedEngine.identity} but answered reports/${r.root}/${r.name} with engine ${parsed.report.engine}; repack or reinstall the engine at ${expectedEngine.at}`
							)
						}
						seenBuildRoots.add(r.root)
					}
					for (const root of inputs.keys()) {
						if (!seenBuildRoots.has(root)) {
							return yield* internal(
								`the engine at ${expectedEngine.at} omitted reports/${root}/${buildReportName}; repack or reinstall the engine at ${expectedEngine.at}`
							)
						}
					}
				}
				const compiled: Compiled = {
					files: [
						...answered.files,
						{ path: manifestFile, text: manifestText(manifestPathsOf(answered.inventory)) }
					],
					inventory: answered.inventory,
					besides: answered.besides,
					unanswered: answered.unanswered,
					installations
				}
				return compiled
			}
			case "migrations":
			case "plans":
				return yield* internal(`the engine answered a generate request with ${answer.kind}`)
		}
	})

/** How one file on disk differs from the answer: answered and missing or differing, or owned and not answered. */
type Drift =
	| {
			readonly kind: "write"
			readonly path: string
			readonly staleness: "missing" | "differs"
			readonly text: string
	  }
	| { readonly kind: "delete"; readonly path: string }

const stalenessOf = (d: Drift): Staleness => (d.kind === "write" ? d.staleness : "extra")

/** The project's record of the files generate wrote, beside its configuration: what generate owns, and nothing else. */
export const manifestFile = "grizzle.generated.json"

/** The manifest's canonical text: the files generate wrote, by their paths from the root, in code point order. */
const manifestText = (paths: ReadonlyArray<string>): string =>
	`{"files":[${Arr.join(
		Arr.map(Arr.sort(paths, textOrder), (p) => jsonString(p)),
		","
	)}],"format":"grizzle.generated","version":1}\n`

/**
 * A path generate may own: inside the root, under no hidden directory or `node_modules/`, outside `migrations/`, and
 * neither the manifest nor the configuration file.
 */
const isOwnedPath = (project: Project, p: string): boolean =>
	isInsidePath(p) &&
	Arr.every(Str.split("/")(p), isOwnedSegment) &&
	!Str.startsWith("migrations/")(p) &&
	p !== manifestFile &&
	p !== project.configFile

/** Result of reading `grizzle.generated.json`: absent before the first generate, or its validated owned paths. */
export type ManifestRead =
	| { readonly kind: "missing" }
	| { readonly kind: "present"; readonly paths: ReadonlyArray<string> }

/**
 * Reads and validates `grizzle.generated.json` under symlink confinement (GZ0914, GZ0908): absent when generate has
 * not yet written a manifest, or the canonical list of owned paths it records.
 */
export const readGeneratedManifest = (
	project: Project
): Effect.Effect<ManifestRead, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const file = path.join(project.root, manifestFile)
		yield* contained(project, manifestFile)
		const present = yield* fs.exists(file).pipe(Effect.mapError(fileFault(manifestFile)))
		if (!present) {
			return { kind: "missing" as const }
		}
		const text = yield* fs.readFileString(file).pipe(Effect.mapError(fileFault(manifestFile)))
		const read = readCanonical(Str.trimEnd(text))
		const files = read.kind === "read" && isRecord(read.value) ? read.value["files"] : undefined
		const paths = Arr.isArray(files) ? Arr.filter(files, Predicate.isString) : []
		if (
			read.kind === "malformed" ||
			!Arr.isArray(files) ||
			paths.length !== files.length ||
			manifestText(paths) !== text ||
			new Set(paths).size !== paths.length ||
			!Arr.every(paths, (p) => isOwnedPath(project, p))
		) {
			return yield* cliError(new ManifestMalformed({ file: manifestFile }))
		}
		return { kind: "present" as const, paths }
	})

/**
 * The files generate owns: those its committed manifest names (none before its first run). Ownership is explicit: a
 * file generate never wrote (a vendored copy, another tool's output) is never deleted or refused, wherever it lies.
 */
const owned = (
	project: Project
): Effect.Effect<ReadonlyArray<string>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.map(readGeneratedManifest(project), (m) => (m.kind === "present" ? m.paths : []))

/** Every file on disk that differs from the answer, by path. */
const drift = (
	project: Project,
	files: ReadonlyArray<OutputFile>
): Effect.Effect<ReadonlyArray<Drift>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const recordedPaths = yield* owned(project)
		const recorded = new Set(recordedPaths)
		const found: Array<Drift> = []
		for (const f of files) {
			yield* contained(project, f.path)
			const abs = path.join(project.root, f.path)
			const present = yield* fs.exists(abs).pipe(Effect.mapError(fileFault(f.path)))
			if (!present) {
				found.push({ kind: "write", path: f.path, staleness: "missing", text: f.text })
				continue
			}
			if (f.path !== manifestFile && !recorded.has(f.path)) {
				return yield* cliError(new NotOwned({ path: f.path }))
			}
			const onDisk = yield* fs.readFileString(abs).pipe(Effect.mapError(fileFault(f.path)))
			if (onDisk !== f.text) {
				found.push({ kind: "write", path: f.path, staleness: "differs", text: f.text })
			}
		}
		const answered = new Set(Arr.map(files, (f) => f.path))
		for (const p of recorded) {
			if (answered.has(p)) {
				continue
			}
			yield* contained(project, p)
			const present = yield* fs
				.exists(path.join(project.root, p))
				.pipe(Effect.mapError(fileFault(p)))
			if (present) {
				found.push({ kind: "delete", path: p })
			}
		}
		return Arr.sort(
			found,
			Order.mapInput(textOrder, (d: Drift) => d.path)
		)
	})

/**
 * Verifies every installation's committed migration history covers the current schema and compiled objects: builds the
 * no-flag `migrateNew` request through the one request builder `grizzle migrate new` and `grizzle plan` share
 * (`migrateNewRequestOf`, with `noAuthorization()` and zero steps, writing nothing). Refuses stray `retirements`
 * entries (`GZ0902`), stale (`GZ1017`) or unused (`GZ1018`) retirements, undeclared breaking advances (`GZ1016`, naming
 * the conflict and the declaration the author must add before drafting), unauthorized drops/fills/reshapes, or broken
 * committed bundles (`GZ1013`) with the engine's own diagnostics; refuses any installation that would draft a folder
 * (no folder yet, expand-only advance, or a breaking advance whose declared retirement matches) with `Undrafted`
 * (`GZ0937`); and passes iff every installation is unchanged (including open compatibility windows, since `--contract`
 * is a drafting flag of `plan` and `migrate new`, never `check`).
 */
const verifyDrafted = (
	project: Project,
	engine: Engine,
	installations: NonEmpty<Installation>
): Effect.Effect<
	void,
	CliError,
	FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.gen(function* () {
		const { request } = yield* migrateNewRequestOf(
			project,
			installations,
			"check",
			noAuthorization(),
			[]
		)
		const answer = yield* exchange(engine, request)
		switch (answer.kind) {
			case "ice":
				return yield* internal(`internal compiler error: ${answer.message}`)
			case "unreadable":
				return yield* internal(
					`the engine could not read the request (${answer.code} at ${answer.path}): ${answer.message}`
				)
			case "refused":
				return yield* refusedLines(project, installations, () => undefined, answer.refusals)
			case "generated":
			case "plans":
				return yield* internal(`the engine answered a migrateNew request with ${answer.kind}`)
			case "migrations": {
				const sameRoots =
					answer.migrations.length === installations.length &&
					Arr.every(answer.migrations, (m, i) => m.root === installations[i]?.root)
				if (!sameRoots) {
					return yield* internal(
						"the engine's migrations name other installations than the request's"
					)
				}
				const undrafted: Array<UndraftedInstallation> = []
				for (const [m, inst] of Arr.zip(answer.migrations, installations)) {
					if (m.change.kind === "unchanged") {
						continue
					}
					const head = Arr.last(inst.folders)
					if (Option.isNone(head)) {
						undrafted.push({ root: inst.root, state: { kind: "noFolder" } })
						continue
					}
					const committed = snapshotContractOf(head.value.value)
					const parsed = readCanonical(m.change.snapshot)
					const compiled = parsed.kind === "read" ? snapshotContractOf(parsed.value) : Option.none()
					if (
						Option.isSome(committed) &&
						Option.isSome(compiled) &&
						committed.value !== compiled.value
					) {
						undrafted.push({
							root: inst.root,
							state: {
								kind: "contractChanged",
								latest: head.value.folder,
								committedContract: committed.value,
								compiledContract: compiled.value
							}
						})
					} else {
						undrafted.push({
							root: inst.root,
							state: { kind: "objectsChanged", latest: head.value.folder }
						})
					}
				}
				if (Arr.isReadonlyArrayNonEmpty(undrafted)) {
					return yield* cliError(
						new Undrafted({ configFile: project.configFile, installations: undrafted })
					)
				}
			}
		}
	})

/**
 * `grizzle check`: first compiles and requires every generated file to be current (failing `Stale` naming each
 * missing, differing, or extra file before the migration check runs), then runs `verifyDrafted`, which asks the
 * engine the no-flag `grizzle plan` question through the shared builder (`migrateNewRequestOf`) and passes only when
 * no-flag `plan` exits 0 and there is no folder to draft (failing `Undrafted` GZ0937 when any installation would draft
 * a folder, `ConfigMalformed` GZ0902 exit 2 on a stray retirement, or the engine's own refusal such as
 * GZ1016/GZ1017/GZ1018/GZ1001). Whether a committed online folder can resume (GZ0934) is judged where the folder is
 * drafted (`grizzle migrate new`) and where it is applied (`grizzle migrate`), never here, so a folder every database
 * has already applied cannot fail a check that nothing can then repair.
 */
export const check = (
	project: Project,
	engine: Engine,
	expectedEngine: ExpectedEngineIdentity
): Effect.Effect<
	void,
	CliError,
	FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.gen(function* () {
		const { files, besides, unanswered, installations } = yield* compile(
			project,
			engine,
			expectedEngine
		)
		const drifted = yield* drift(project, files)
		const besideDrifted = yield* besideDrift(besides, unanswered)
		const found = [
			...Arr.map(drifted, (d) => ({ path: d.path, staleness: stalenessOf(d) })),
			...Arr.map(besideDrifted, (d) =>
				d.kind === "write"
					? { path: d.beside.shown, staleness: d.staleness }
					: { path: d.shown, staleness: "extra" as const }
			)
		]
		if (Arr.isArrayNonEmpty(found)) {
			return yield* cliError(new Stale({ files: found }))
		}
		yield* verifyDrafted(project, engine, installations)
	})

/** One file queued to be written atomically via a unique hidden sibling temporary file and `rename`. */
interface PendingWrite {
	readonly abs: string
	readonly shown: string
	readonly text: string
}

/** One staged hidden sibling temporary file ready to rename atomically over `abs`. */
interface StagedWrite {
	readonly temporary: string
	readonly abs: string
	readonly shown: string
}

/** One stale previously-owned file queued for removal strictly after all writes and the manifest have landed. */
interface PendingDelete {
	readonly abs: string
	readonly shown: string
}

/**
 * `grizzle generate`: compiles first and verifies drift/ownership/symlinks before touching disk, stages every missing
 * or differing output (and the updated `grizzle.generated.json` manifest) to unique sibling temporary files beside
 * their targets, atomically renames every output over its target and then renames `grizzle.generated.json`, and
 * deletes genuinely stale previously-owned files strictly at the end.
 */
export const generate = (
	project: Project,
	engine: Engine,
	expectedEngine: ExpectedEngineIdentity
): Effect.Effect<
	void,
	CliError,
	FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const { files, besides, unanswered } = yield* compile(project, engine, expectedEngine)
		const drifted = yield* drift(project, files)
		const besideDrifted = yield* besideDrift(besides, unanswered)
		if (drifted.length === 0 && besideDrifted.length === 0) {
			return
		}
		const outputWrites: Array<PendingWrite> = []
		const staleDeletes: Array<PendingDelete> = []
		let manifestWrite: PendingWrite | undefined
		for (const d of besideDrifted) {
			if (d.kind === "write") {
				outputWrites.push({ abs: d.beside.file, shown: d.beside.shown, text: d.beside.text })
			} else {
				staleDeletes.push({ abs: d.file, shown: d.shown })
			}
		}
		for (const d of drifted) {
			if (d.kind === "delete") {
				staleDeletes.push({ abs: path.join(project.root, d.path), shown: d.path })
			} else if (d.path === manifestFile) {
				manifestWrite = { abs: path.join(project.root, d.path), shown: d.path, text: d.text }
			} else {
				outputWrites.push({ abs: path.join(project.root, d.path), shown: d.path, text: d.text })
			}
		}
		yield* commitStagedWrites(
			manifestWrite === undefined ? outputWrites : [...outputWrites, manifestWrite]
		)
		for (const d of staleDeletes) {
			yield* removeAbsolute(d.abs, d.shown)
		}
	})

/**
 * Stages every file in `writes` to a unique hidden sibling temporary file in the target's directory, then atomically
 * renames each staged temporary file over its target in order. Any failure or interruption removes every unrenamed
 * temporary file so none are left behind; a staging failure leaves every existing target on disk untouched.
 */
const commitStagedWrites = (
	writes: ReadonlyArray<PendingWrite>
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		if (writes.length === 0) {
			return
		}
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const unrenamed = new Set<string>()
		const staged: Array<StagedWrite> = []
		yield* Effect.gen(function* () {
			for (const [index, w] of writes.entries()) {
				const directory = path.dirname(w.abs)
				const nonce = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
				const temporary = path.join(
					directory,
					`.${path.basename(w.abs)}.grizzle-tmp-${String(index)}-${String(nonce)}`
				)
				yield* fs
					.makeDirectory(directory, { recursive: true })
					.pipe(Effect.mapError(fileFault(w.shown)))
				unrenamed.add(temporary)
				yield* fs.writeFileString(temporary, w.text).pipe(Effect.mapError(fileFault(w.shown)))
				staged.push({ temporary, abs: w.abs, shown: w.shown })
			}
			for (const s of staged) {
				yield* fs.rename(s.temporary, s.abs).pipe(Effect.mapError(fileFault(s.shown)))
				unrenamed.delete(s.temporary)
			}
		}).pipe(
			Effect.onError(() =>
				Effect.forEach(
					Arr.fromIterable(unrenamed),
					(temporary) => Effect.ignore(fs.remove(temporary, { force: true })),
					{ discard: true }
				)
			)
		)
	})

/** How one listed package module's pair file on disk differs from the answer: answered and missing or differing, or not answered and present. */
type BesideDrift =
	| {
			readonly kind: "write"
			readonly beside: BesideFile
			readonly staleness: "missing" | "differs"
	  }
	| { readonly kind: "delete"; readonly file: string; readonly shown: string }

/**
 * Each listed package module's pair file that is missing or differs from the answer (generate writes it), or that the
 * run does not answer and is on disk (generate removes it): what check refuses.
 */
const besideDrift = (
	besides: ReadonlyArray<BesideFile>,
	unanswered: ReadonlyArray<UnansweredBeside>
): Effect.Effect<ReadonlyArray<BesideDrift>, CliError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const found: Array<BesideDrift> = []
		for (const b of besides) {
			const present = yield* fs.exists(b.file).pipe(Effect.mapError(fileFault(b.shown)))
			if (!present) {
				found.push({ kind: "write", beside: b, staleness: "missing" })
				continue
			}
			const onDisk = yield* fs.readFileString(b.file).pipe(Effect.mapError(fileFault(b.shown)))
			if (onDisk !== b.text) {
				found.push({ kind: "write", beside: b, staleness: "differs" })
			}
		}
		for (const u of unanswered) {
			const present = yield* fs.exists(u.file).pipe(Effect.mapError(fileFault(u.shown)))
			if (present) {
				found.push({ kind: "delete", file: u.file, shown: u.shown })
			}
		}
		return found
	})

/** Removes one file by its absolute path, `shown` naming it in a fault. */
const removeAbsolute = (
	abs: string,
	shown: string
): Effect.Effect<void, CliError, FileSystem.FileSystem> =>
	Effect.flatMap(FileSystem.FileSystem, (fs) =>
		fs.remove(abs, { force: true }).pipe(Effect.mapError(fileFault(shown)))
	)
