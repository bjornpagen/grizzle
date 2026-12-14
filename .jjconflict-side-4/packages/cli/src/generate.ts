/**
 * `grizzle generate` and `grizzle check`, one computation (packages/engine/src/protocol.ts): run the configuration's
 * schema modules to their compile inputs, send the engine one request holding every installation's, and hold its whole
 * answer to the files it may name. Ownership is explicit: generate lists every file it writes in
 * `grizzle.generated.json` beside the configuration, and owns exactly the files that record names, so a vendored copy or
 * another tool's output is never touched, wherever it lies. `generate` writes each answered file whose bytes changed
 * (atomically, by a rename), deletes each recorded file the answer no longer names, and rewrites the record, which
 * owns the union of both while it works, so an interrupted run leaves nothing on disk unowned; `check`
 * writes nothing and refuses every such file. Neither reads or writes `migrations/`.
 */

import {
	type Answer,
	jsonString,
	readCanonical,
	requestLine
} from "@bjornpagen/grizzle-engine/protocol"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { Array as Arr, Effect, FileSystem, Order, Path, Predicate, String as Str } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { isInsidePath, isOwnedSegment } from "#cli/config.ts"
import { type Engine, exchange } from "#cli/engine.ts"
import { type CliError, cliError, Stale, type Staleness } from "#cli/errors.ts"
import {
	fileFault,
	installationsOf,
	internal,
	refusedAt,
	refusedLines,
	textOrder
} from "#cli/installations.ts"
import type { Project } from "#cli/project.ts"

/** One file the run writes, by its path from the project root, with its whole text. */
interface OutputFile {
	readonly path: string
	readonly text: string
}

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

const stemOf = (module: string): string => Str.slice(0, -".ts".length)(module)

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
		for (const a of answer.admin) {
			if (!inputs.has(a.root)) {
				return yield* internal(
					`the engine answered admin/${a.root}.ts, which names no installation`
				)
			}
			files.push({ path: `admin/${a.root}.ts`, text: a.text })
		}
		for (const r of answer.reports) {
			if (!inputs.has(r.root) || !isOwnedSegment(r.name)) {
				return yield* internal(
					`the engine answered the report ${r.root}/${r.name}, which names no installation's`
				)
			}
			files.push({ path: `reports/${r.root}/${r.name}`, text: r.text })
		}
		const paths = new Set(Arr.map(files, (f) => f.path))
		if (paths.size !== files.length) {
			return yield* internal("the engine answered two files at one path")
		}
		return files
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
		const installations = yield* installationsOf(project)
		const inputs = new Map(Arr.map(installations, (i) => [i.root, i.input] as const))
		const [first, ...rest] = Arr.map(installations, (i) => i.text)
		const answer = yield* exchange(
			engine,
			requestLine({ kind: "generate", inputs: [first, ...rest] })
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
				const answered = yield* filesOf(inputs, answer)
				return [
					...answered,
					{ path: manifestFile, text: manifestText(Arr.map(answered, (f) => f.path)) }
				]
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
const manifestFile = "grizzle.generated.json"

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

/**
 * Refuses (GZ0914) a path whose existing part passes through a symbolic link: the real path of its longest existing
 * prefix must be that prefix under the root's real path, so no read, write or delete leaves the project.
 */
const contained = (
	project: Project,
	p: string
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const root = yield* fs.realPath(project.root).pipe(Effect.mapError(fileFault(".")))
		let prefix = p
		while (prefix !== ".") {
			const present = yield* fs
				.exists(path.join(project.root, prefix))
				.pipe(Effect.mapError(fileFault(p)))
			if (present) {
				break
			}
			prefix = path.dirname(prefix)
		}
		const real = yield* fs
			.realPath(path.join(project.root, prefix))
			.pipe(Effect.mapError(fileFault(p)))
		if (real !== path.join(root, prefix)) {
			return yield* refusedAt(
				p,
				"GZ0914 a generated file's path passes through a symbolic link; replace the link with a directory"
			)
		}
	})

/**
 * The files generate owns: those its committed manifest names (none before its first run). Ownership is explicit: a
 * file generate never wrote (a vendored copy, another tool's output) is never deleted or refused, wherever it lies.
 */
const owned = (
	project: Project
): Effect.Effect<ReadonlyArray<string>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const file = path.join(project.root, manifestFile)
		const present = yield* fs.exists(file).pipe(Effect.mapError(fileFault(manifestFile)))
		if (!present) {
			return []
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
			return yield* refusedAt(
				manifestFile,
				"GZ0908 the record of generated files is malformed; restore it from version control"
			)
		}
		return paths
	})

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
				return yield* refusedAt(
					f.path,
					"GZ0909 generate answers a file it does not own; move or delete the file on disk"
				)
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
		const files = yield* compile(project, engine)
		const drifted = yield* drift(project, files)
		if (drifted.length === 0) {
			return
		}
		const recorded = yield* owned(project)
		const answered = Arr.filter(
			Arr.map(files, (f) => f.path),
			(p) => p !== manifestFile
		)
		yield* writeFile(project, {
			path: manifestFile,
			text: manifestText(Arr.dedupe([...recorded, ...answered]))
		})
		for (const d of drifted) {
			switch (d.kind) {
				case "delete":
					yield* removeFile(project, d.path)
					break
				case "write":
					if (d.path !== manifestFile) {
						yield* writeFile(project, d)
					}
			}
		}
		yield* writeFile(project, { path: manifestFile, text: manifestText(answered) })
	})

/** Writes one file atomically: its text to a hidden sibling, renamed over it. */
const writeFile = (
	project: Project,
	f: OutputFile
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const abs = path.join(project.root, f.path)
		const directory = path.dirname(abs)
		const temporary = path.join(directory, `.${path.basename(abs)}.grizzle-write`)
		yield* fs.makeDirectory(directory, { recursive: true }).pipe(Effect.mapError(fileFault(f.path)))
		yield* fs.writeFileString(temporary, f.text).pipe(Effect.mapError(fileFault(f.path)))
		yield* fs.rename(temporary, abs).pipe(Effect.mapError(fileFault(f.path)))
	})

const removeFile = (
	project: Project,
	p: string
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		yield* fs
			.remove(path.join(project.root, p), { force: true })
			.pipe(Effect.mapError(fileFault(p)))
	})
