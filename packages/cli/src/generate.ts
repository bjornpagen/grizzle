/**
 * `grizzle generate` and `grizzle check`, one computation (docs/engine.md): run the configuration's schema modules to
 * their compile inputs, read each installation's committed snapshot, send the engine one request holding every
 * installation, and hold its whole answer to the files it may name. Then `generate` writes each answered file whose
 * bytes changed (atomically, by a rename) and deletes each generated file the answer no longer names, and `check`
 * writes nothing and refuses every such file. Neither writes in `migrations/`.
 */

import {
	type Answer,
	compareText,
	documentKinds,
	type EngineRefusal,
	generateRequest,
	type HistoryText,
	readCanonical
} from "@bjornpagen/grizzle-engine/protocol"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { Array as Arr, Effect, FileSystem, Order, Path, Result, String as Str } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { isModulePath, isOwnedSegment } from "#cli/config.ts"
import { type Described, describe } from "#cli/describe.ts"
import { type Engine, exchange } from "#cli/engine.ts"
import {
	type CliError,
	cliError,
	EngineFault,
	FileFault,
	Refused,
	Stale,
	type Staleness
} from "#cli/errors.ts"
import { type Location, locator } from "#cli/locate.ts"
import type { Project } from "#cli/project.ts"

/** One file the run writes, by its path from the project root, with its whole text. */
interface OutputFile {
	readonly path: string
	readonly text: string
}

/** The generated files of a project, by their path from the root: what generate owns and may delete. */
const ownedPatterns: ReadonlyArray<string> = [
	"**/*.schema.g.js",
	"**/*.schema.g.d.ts",
	...Arr.map(documentKinds, (k) => `${k}/**`)
]

const internal = (detail: string): CliError => cliError(new EngineFault({ detail }))

const fileFault =
	(path: string) =>
	(cause: { readonly message: string }): CliError =>
		cliError(new FileFault({ path, detail: cause.message }))

const refusedAt = (at: string, line: string): CliError =>
	cliError(new Refused({ diagnostics: [`${at} ${line}`] }))

const stemOf = (module: string): string => Str.slice(0, -".ts".length)(module)

/** Reads one installation's history: none yet, or its committed snapshot, which must be one canonical JSON text. */
const historyOf = (
	project: Project,
	root: string
): Effect.Effect<HistoryText, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const folder = `migrations/${root}`
		const snapshot = `${folder}/snapshot.json`
		const folderPresent = yield* fs
			.exists(path.join(project.root, folder))
			.pipe(Effect.mapError(fileFault(folder)))
		if (!folderPresent) {
			return { kind: "fresh" }
		}
		const snapshotPresent = yield* fs
			.exists(path.join(project.root, snapshot))
			.pipe(Effect.mapError(fileFault(snapshot)))
		if (!snapshotPresent) {
			return yield* refusedAt(folder, "GZ0906 the installation's folder holds no snapshot.json")
		}
		const text = yield* fs
			.readFileString(path.join(project.root, snapshot))
			.pipe(Effect.mapError(fileFault(snapshot)))
		const read = readCanonical(text)
		if (read.kind === "malformed") {
			return yield* refusedAt(
				snapshot,
				`GZ0906 the snapshot is no canonical JSON text: ${read.detail}`
			)
		}
		return { kind: "installed", snapshot: text }
	})

/** The order of texts by their code points, which is the order of their UTF-8 bytes. */
const textOrder: Order.Order<string> = Order.make(compareText)

/** A refusal's diagnostic line, at its span (or, with no spanned ancestor, at the configuration with its path). */
const refusalLine = (
	project: Project,
	locators: ReadonlyMap<string, (node: number) => Location | undefined>,
	r: EngineRefusal
): string | undefined => {
	const locate = locators.get(r.root)
	if (locate === undefined) {
		return undefined
	}
	const at = locate(r.node)
	if (at === undefined) {
		return undefined
	}
	return at.kind === "spanned"
		? `${at.file}:${at.line}:${at.column} ${r.code} ${r.message}${at.path === "" ? "" : ` (at ${at.path})`}`
		: `${project.configFile} ${r.code} ${r.message} (at ${r.root}: ${at.path})`
}

/** The files a generated answer writes, each member checked against the request. */
const filesOf = (
	inputs: ReadonlyMap<string, CompileInput>,
	answer: Extract<Answer, { readonly kind: "generated" }>
): Effect.Effect<ReadonlyArray<OutputFile>, CliError> =>
	Effect.gen(function* () {
		const emitted = new Set<string>()
		for (const input of inputs.values()) {
			for (const e of input.emit.exports) {
				emitted.add(e.module)
			}
		}
		const files: Array<OutputFile> = []
		for (const m of answer.modules) {
			if (!emitted.has(m.module)) {
				return yield* internal(
					`the engine answered the module ${m.module}, which no installation emits`
				)
			}
			files.push(
				{ path: `${stemOf(m.module)}.g.js`, text: m.js },
				{ path: `${stemOf(m.module)}.g.d.ts`, text: m.dts }
			)
		}
		for (const d of answer.documents) {
			if (!inputs.has(d.root) || !isOwnedSegment(d.name)) {
				return yield* internal(
					`the engine answered the document ${d.kind}/${d.root}/${d.name}, which names no installation's login`
				)
			}
			files.push({ path: `${d.kind}/${d.root}/${d.name}.json`, text: d.text })
		}
		return files
	})

/** The diagnostic lines of a refused answer, each refusal located; a refusal naming no node is the engine's fault. */
const refusedLines = (
	project: Project,
	inputs: ReadonlyMap<string, CompileInput>,
	refusals: Arr.NonEmptyReadonlyArray<EngineRefusal>
): Effect.Effect<never, CliError> =>
	Effect.gen(function* () {
		const locators = new Map(
			Arr.map(Arr.fromIterable(inputs), ([root, input]) => [root, locator(input)] as const)
		)
		const lines: Array<string> = []
		for (const r of refusals) {
			const line = refusalLine(project, locators, r)
			if (line === undefined) {
				return yield* internal(`a refusal names no node of an installation of this request`)
			}
			lines.push(line)
		}
		return Arr.isArrayNonEmpty(lines)
			? yield* cliError(new Refused({ diagnostics: lines }))
			: yield* internal("refused with no refusal")
	})

/**
 * Runs the schema modules and the engine to the files generate writes, every one checked: on the author's mistakes the
 * run fails `Refused`, each at its span, and nothing is answered.
 */
const compile = (
	project: Project,
	engine: Engine
): Effect.Effect<
	ReadonlyArray<OutputFile>,
	CliError,
	FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.gen(function* () {
		const described = yield* describe(project)
		const byRoot = Arr.sort(
			described,
			Order.mapInput(textOrder, (d: Described) => d.input.description.root)
		)
		const inputs = new Map<string, CompileInput>()
		const installations: Array<{ readonly input: string; readonly history: HistoryText }> = []
		for (const d of byRoot) {
			const root = d.input.description.root
			if (!isOwnedSegment(root) || inputs.has(root)) {
				return yield* refusedAt(
					project.configFile,
					`GZ0905 the installation ${root} is no plain path segment (no separator, not hidden, not node_modules), or is declared twice`
				)
			}
			const [outside] = Arr.filter(d.input.emit.exports, (e) => !isModulePath(e.module))
			if (outside !== undefined) {
				return yield* refusedAt(
					project.configFile,
					`GZ0905 the schema module ${outside.module} lies outside the project root, or in migrations/, node_modules/ or a hidden directory`
				)
			}
			inputs.set(root, d.input)
			const history = yield* historyOf(project, root)
			installations.push({ input: d.text, history })
		}
		const answer = yield* exchange(engine, generateRequest(installations))
		switch (answer.kind) {
			case "ice":
				return yield* internal(`internal compiler error: ${answer.message}`)
			case "unreadable":
				return yield* internal(
					`the engine could not read the request (${answer.code} at ${answer.path}): ${answer.message}`
				)
			case "refused":
				return yield* refusedLines(project, inputs, answer.refusals)
			case "generated":
				return yield* filesOf(inputs, answer)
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

/** The configuration file every project is named by, so a directory holding one is another project. */
const conventionalConfig = "grizzle.config.ts"

/**
 * The generated files on disk: every regular file (no symbolic link) matching the owned patterns under the root, once
 * each, but in `node_modules/`, `migrations/`, a hidden directory (a glob's wildcard skips those), or a directory
 * holding another project's configuration.
 */
const ownedOnDisk = (
	project: Project
): Effect.Effect<ReadonlyArray<string>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const glob = (pattern: string) =>
			fs
				.glob(pattern, { root: project.root, exclude: ["**/node_modules/**", "migrations/**"] })
				.pipe(Effect.mapError(fileFault(project.root)))
		const conventional = yield* glob(`**/${conventionalConfig}`)
		const named = yield* glob(`**/${project.configFile}`)
		const configs = Arr.appendAll(conventional, named)
		const nested = Arr.filterMap(configs, (p) =>
			Str.includes("/")(p) ? Result.succeed(`${path.dirname(p)}/`) : Result.failVoid
		)
		const owned = new Set<string>()
		for (const pattern of ownedPatterns) {
			for (const p of yield* glob(pattern)) {
				if (owned.has(p) || Arr.some(nested, (dir) => Str.startsWith(dir)(p))) {
					continue
				}
				const info = yield* fs.lstat(path.join(project.root, p)).pipe(Effect.mapError(fileFault(p)))
				if (info.type === "File") {
					owned.add(p)
				}
			}
		}
		return Arr.fromIterable(owned)
	})

/** Every file on disk that differs from the answer, by path. */
const drift = (
	project: Project,
	files: ReadonlyArray<OutputFile>
): Effect.Effect<ReadonlyArray<Drift>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const found: Array<Drift> = []
		for (const f of files) {
			const abs = path.join(project.root, f.path)
			const present = yield* fs.exists(abs).pipe(Effect.mapError(fileFault(f.path)))
			if (!present) {
				found.push({ kind: "write", path: f.path, staleness: "missing", text: f.text })
				continue
			}
			const onDisk = yield* fs.readFileString(abs).pipe(Effect.mapError(fileFault(f.path)))
			if (onDisk !== f.text) {
				found.push({ kind: "write", path: f.path, staleness: "differs", text: f.text })
			}
		}
		const answered = new Set(Arr.map(files, (f) => f.path))
		for (const p of yield* ownedOnDisk(project)) {
			if (!answered.has(p)) {
				found.push({ kind: "delete", path: p })
			}
		}
		return Arr.sort(
			found,
			Order.mapInput(textOrder, (d: Drift) => d.path)
		)
	})

/** `grizzle check`: fails Stale naming every generated file that is not what generate writes. */
export const check = (
	project: Project,
	engine: Engine
): Effect.Effect<
	void,
	CliError,
	FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.gen(function* () {
		const files = yield* compile(project, engine)
		const drifted = yield* drift(project, files)
		const found = Arr.map(drifted, (d) => ({ path: d.path, staleness: stalenessOf(d) }))
		if (Arr.isArrayNonEmpty(found)) {
			return yield* cliError(new Stale({ files: found }))
		}
	})

/** `grizzle generate`: writes each missing or differing file by a rename over it, and deletes each unanswered one. */
export const generate = (
	project: Project,
	engine: Engine
): Effect.Effect<
	void,
	CliError,
	FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const files = yield* compile(project, engine)
		for (const d of yield* drift(project, files)) {
			const abs = path.join(project.root, d.path)
			switch (d.kind) {
				case "delete":
					yield* fs.remove(abs).pipe(Effect.mapError(fileFault(d.path)))
					break
				case "write": {
					const directory = path.dirname(abs)
					const temporary = path.join(directory, `.${path.basename(abs)}.grizzle-write`)
					yield* fs
						.makeDirectory(directory, { recursive: true })
						.pipe(Effect.mapError(fileFault(d.path)))
					yield* fs.writeFileString(temporary, d.text).pipe(Effect.mapError(fileFault(d.path)))
					yield* fs.rename(temporary, abs).pipe(Effect.mapError(fileFault(d.path)))
				}
			}
		}
	})
