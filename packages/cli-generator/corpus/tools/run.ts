import { homedir } from "node:os"
import { jsonText, type Json } from "@bjornpagen/grizzle-text/utf8"
import * as NodeCrypto from "@effect/platform-node/NodeCrypto"
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import {
	Array as Arr,
	Function as Fn,
	Config,
	Console,
	Data,
	Duration,
	Effect,
	FileSystem,
	Option,
	Order,
	Path,
	Record,
	Result,
	Runtime,
	Stream,
	String as Str
} from "effect"
import { FetchHttpClient } from "effect/http"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { coverageOf } from "#corpus/tools/coverage.ts"
import type { Coverage, Invented, Missing } from "#corpus/tools/coverage.ts"
import { fetchPinned, githubSource, locate, readCorpus } from "#corpus/tools/fetch.ts"
import type { CorpusEntry } from "#corpus/tools/fetch.ts"
import { readGeneration, reportFile } from "#corpus/tools/generate.ts"
import type { GenerationRequest, TwinComparison } from "#corpus/tools/generate.ts"
import { walk } from "#corpus/tools/walk.ts"
import { catalogWorkspace, workspaceRoot } from "#corpus/tools/workspace.ts"
import { GenerateRefused } from "#generate.ts"
import { loadBytes } from "#load/index.ts"
import { isDocumentUri } from "#model/brands.ts"
import { sha256Hex } from "#model/digest.ts"
import { declaredOpenapi } from "#model/spec-section.ts"
import type { TwinEquality, Verdict, VerdictCoverage } from "#model/verdict.ts"
import { collectInformational } from "#normalize/informational.ts"
import generatorPackage from "#package.json" with { type: "json" }
import { makeVerdict, printVerdict } from "#report/verdict.ts"
import { resolve } from "#resolve/index.ts"
import { readDescription } from "#runtime/describe.ts"
import type { Description } from "#runtime/describe.ts"
import { parseJson } from "#runtime/json.ts"
import { member, members, record, string } from "#runtime/read.ts"
import { lineOf } from "#validate/dispatch.ts"

/** The corpus manifest read from its text, as the run and the benchmark read `corpus/corpus.json`. */
export const decodeCorpus = (text: string) => Effect.fromResult(readCorpus(text))

const generateEntry = new URL("generate.ts", import.meta.url).pathname

/**
 * A step of the run that cannot produce a verdict: a build step that exited non-zero, a bin that
 * did not describe itself, a spec the generator could not read.
 */
export class CorpusRunFailed extends Data.TaggedError("CorpusRunFailed")<{
	readonly id: string
	readonly output: string
	readonly step: string
}> {}

/**
 * The generation process for one spec ended without writing its result: a defect of the generator
 * or of its input that the process has already logged. The run stops, as it does for any failure
 * of generation other than a refusal.
 */
export class CorpusGenerateFailed extends Data.TaggedError("CorpusGenerateFailed")<{
	readonly exitCode: number | null
	readonly id: string
}> {
	override get message(): string {
		return `${this.id}: generation exited ${String(this.exitCode)} without a result`
	}
}

/**
 * What the run found that a verdict records but the gate does not accept, other than a coverage
 * gap: a refused spec, an unequal twin, a verdict that differs from the committed file, bad
 * arguments. The process exits 1.
 */
export class CorpusFindings extends Data.TaggedError("CorpusFindings")<{
	readonly findings: readonly string[]
}> {
	override readonly [Runtime.errorExitCode] = 1

	override get message(): string {
		return Arr.join(this.findings, "\n")
	}
}

/**
 * The only thing the run found is coverage: the join reports an element nothing accounts for, or a
 * claim nothing in the spec stands behind. The process exits 3, so a caller can tell a coverage
 * proof that failed from a spec that did not build or was refused.
 */
export class CorpusCoverageGaps extends Data.TaggedError("CorpusCoverageGaps")<{
	readonly findings: readonly string[]
}> {
	override readonly [Runtime.errorExitCode] = 3

	override get message(): string {
		return Arr.join(this.findings, "\n")
	}
}

/**
 * A generated package built and described, as `Context.exercise` reads it: its directory, its built
 * bin's absolute path, its `--describe` commands, and the specification's parsed value.
 */
export interface Built {
	readonly bin: string
	readonly commands: Description["commands"]
	readonly dir: string
	readonly id: string
	readonly value: Json
}

export interface Context {
	/**
	 * How a generated package is built: `installed` as a user installs it, the root of a workspace
	 * whose catalog is grizzle's (catalogWorkspace), `pnpm install` from the store, then its build
	 * script; or `linked` to the workspace's installed dependencies, which are the very versions its
	 * `catalog:` dependencies name, then its build script, with no install and no network.
	 */
	readonly build: "installed" | "linked"
	readonly cacheDir: string
	/** What the run checks in a built package beyond its verdict; each string is a finding. */
	readonly exercise: (
		built: Built
	) => Effect.Effect<
		readonly string[],
		CorpusRunFailed,
		ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path
	>
	/** Where verdicts are written; `corpus/verdicts/` under `root` unless `--out` names a directory. */
	readonly out: string | undefined
	readonly root: string
	readonly work: string
}

/** What a run found, by cause: `coverage` is read from the `Coverage` value, never from verdict text. */
export interface Findings {
	readonly coverage: readonly string[]
	readonly other: readonly string[]
}

const noFindings: Findings = { coverage: [], other: [] }

interface Run {
	readonly findings: Findings
	readonly summary: string
	readonly verdict: Verdict
}

/**
 * One step at a time, so heavy steps never overlap: each runs to its end before the next starts.
 * `env` is the whole environment: proxy variables never reach the generated CLI (design C6).
 */
export const spawn = (
	id: string,
	step: string,
	command: readonly [string, ...string[]],
	options: { readonly cwd: string; readonly env?: Record<string, string> }
): Effect.Effect<string, CorpusRunFailed, ChildProcessSpawner.ChildProcessSpawner> =>
	Effect.gen(function* spawnStep() {
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const [file, ...args] = command
		const failed = (output: string) => new CorpusRunFailed({ id, output, step })
		const [stdout, stderr, exitCode] = yield* Effect.scoped(
			Effect.flatMap(
				spawner.spawn(
					ChildProcess.make(file, args, {
						cwd: options.cwd,
						env: options.env ?? {},
						extendEnv: options.env === undefined
					})
				),
				(handle) =>
					Effect.all(
						[
							Stream.mkString(Stream.decodeText(handle.stdout)),
							Stream.mkString(Stream.decodeText(handle.stderr)),
							handle.exitCode
						],
						{ concurrency: "unbounded" }
					)
			)
		).pipe(
			Effect.mapError((cause) => failed(String(cause))),
			Effect.timeoutOrElse({
				duration: Duration.minutes(10),
				orElse: () => Effect.fail(failed("timed out after 10 minutes"))
			})
		)

		return exitCode === 0 ? stdout : yield* failed(`exit ${String(exitCode)}\n${stdout}${stderr}`)
	})

const describeElement = (element: Missing): string => {
	if (element.kind === "refusedField") {
		return `refusedField ${element.pointer} ${element.mediaType} ${element.name}`
	}

	if (element.kind === "parameter") {
		return `parameter ${element.pointer} ${element.in} ${element.name}`
	}

	if (element.kind === "requestMedia") {
		return `requestMedia ${element.pointer} ${element.mediaType}`
	}

	if (element.kind === "response") {
		return `response ${element.pointer} ${element.key}`
	}

	if (element.kind === "securityAlternative") {
		return `securityAlternative ${element.pointer} ${jsonText(element.schemes)}`
	}

	return element.kind === "server"
		? `server ${element.pointer} ${element.url}`
		: `operation ${element.pointer}`
}

const describeInvented = (invented: Invented): string => {
	const head = `invented ${invented.kind} ${invented.document} ${invented.pointer}`

	if (invented.kind === "refusedField") {
		return `${head} ${invented.mediaType} ${invented.name}`
	}

	if (invented.kind === "requestMedia") {
		return `${head} ${invented.mediaType}`
	}

	if (invented.kind === "response") {
		return `${head} ${invented.key}`
	}

	if (invented.kind === "securityAlternative") {
		return `${head} ${jsonText(invented.schemes)}`
	}

	return invented.kind === "server" ? `${head} ${invented.url}` : head
}

/**
 * A walk element or field refusal as the verdict lists it: its use site, its kind and the kind's
 * value.
 */
const elementEntry = (element: Missing): VerdictCoverage["missing"][number] => {
	const site = { document: element.document, pointer: element.pointer }

	if (element.kind === "refusedField") {
		return { ...site, kind: element.kind, mediaType: element.mediaType, name: element.name }
	}

	if (element.kind === "parameter") {
		return { ...site, in: element.in, kind: element.kind, name: element.name }
	}

	if (element.kind === "requestMedia") {
		return { ...site, kind: element.kind, mediaType: element.mediaType }
	}

	if (element.kind === "response") {
		return { ...site, key: element.key, kind: element.kind }
	}

	if (element.kind === "securityAlternative") {
		return { ...site, kind: element.kind, schemes: element.schemes }
	}

	return element.kind === "server"
		? { ...site, kind: element.kind, url: element.url }
		: { ...site, kind: element.kind }
}

/** A claim as the verdict lists it: its kind, the command's path and the value. */
const inventedEntry = (invented: Invented): VerdictCoverage["invented"][number] => {
	const { path } = invented

	if (invented.kind === "refusedField") {
		return { kind: invented.kind, mediaType: invented.mediaType, name: invented.name, path }
	}

	if (invented.kind === "requestMedia") {
		return { kind: invented.kind, mediaType: invented.mediaType, path }
	}

	if (invented.kind === "response") {
		return { key: invented.key, kind: invented.kind, path }
	}

	if (invented.kind === "securityAlternative") {
		return { kind: invented.kind, path, schemes: invented.schemes }
	}

	return invented.kind === "server"
		? { kind: invented.kind, path, url: invented.url }
		: { kind: invented.kind, path }
}

/** The verdict's coverage (design 8.2): each list typed, none of them text. */
const coverageEntries = (coverage: Coverage): VerdictCoverage => ({
	byNotice: Arr.map(coverage.byNotice, elementEntry),
	invented: Arr.map(coverage.invented, inventedEntry),
	missing: Arr.map(coverage.missing, elementEntry)
})

/**
 * The causes a coverage join reports, one line each naming the spec id and the element: what
 * nothing accounts for, and what nothing in the spec stands behind. Elements accounted only by a
 * notice are not causes.
 */
export const coverageFindings = (id: string, coverage: Coverage): readonly string[] => [
	...Arr.map(coverage.missing, (element) => `${id}: missing ${describeElement(element)}`),
	...Arr.map(coverage.invented, (invented) => `${id}: ${describeInvented(invented)}`)
]

const twinState = (twin: TwinComparison): string => {
	if (!twin.checked) {
		return "unchecked"
	}

	return twin.differing.length === 0 ? "equal" : "unequal"
}

/** The verdict's twin equality: unchecked when no twin was generated, else whether no file differs. */
const twinEquality = (twin: TwinComparison): TwinEquality =>
	twin.checked ? { checked: true, equal: twin.differing.length === 0 } : { checked: false }

/**
 * The URI an entry's diagnostics name a document by: its source URL, or a repository path's
 * `file:///` URL, which the run fails on as a step of the entry's when it is no absolute URI.
 */
const documentNamed = (id: string, text: string) =>
	Effect.fromOption(Option.liftPredicate(text, isDocumentUri)).pipe(
		Effect.mapError(() => new CorpusRunFailed({ id, output: text, step: "document name" }))
	)

/**
 * Generates the package (and the twin) in a child process and reads back what the verdict needs.
 * The child's output and logs are the run's own; a refusal fails here as `generate` would.
 */
const generateApart = (id: string, request: GenerationRequest) =>
	Effect.gen(function* generateRun() {
		const fs = yield* FileSystem.FileSystem
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const encoded = jsonText(request)
		const exitCode = yield* spawner
			.exitCode(
				ChildProcess.make(process.execPath, [...process.execArgv, generateEntry, encoded], {
					extendEnv: true,
					stdout: "inherit",
					stderr: "inherit"
				})
			)
			.pipe(Effect.mapError(() => new CorpusGenerateFailed({ exitCode: null, id })))
		const written = yield* fs.exists(request.result)
		if (exitCode !== 0 || !written) {
			return yield* new CorpusGenerateFailed({ exitCode, id })
		}

		const text = yield* fs.readFileString(request.result)
		const generation = yield* Effect.fromResult(readGeneration(text))

		return generation._tag === "Refused"
			? yield* new GenerateRefused({
					diagnostics: generation.diagnostics,
					reason: generation.reason
				})
			: generation
	})

/** Makes a generated package runnable the way `context.build` names. */
const buildPackage = (id: string, dir: string, build: Context["build"]) =>
	build === "installed"
		? catalogWorkspace(dir).pipe(
				Effect.mapError(
					(cause) => new CorpusRunFailed({ id, output: String(cause), step: "workspace" })
				),
				Effect.andThen(
					spawn(id, "install", ["pnpm", "install", "--prefer-offline", "--ignore-scripts"], {
						cwd: dir
					})
				),
				Effect.andThen(spawn(id, "build", ["pnpm", "run", "build"], { cwd: dir }))
			)
		: Effect.gen(function* linked() {
				const fs = yield* FileSystem.FileSystem
				const path = yield* Path.Path
				yield* fs
					.symlink(path.join(workspaceRoot, "node_modules"), path.join(dir, "node_modules"))
					.pipe(
						Effect.mapError(
							(cause) => new CorpusRunFailed({ id, output: String(cause), step: "link" })
						)
					)
				yield* spawn(id, "build", [process.execPath, "--run", "build"], { cwd: dir })
			})

/**
 * One spec through generation, twin, build, `--describe`, the coverage join and the context's
 * exercise. The spec is read in this process only after the build, so the build runs beside
 * nothing generation held. The spec is named by its source URL, or a committed one by its
 * repository path as the config is, never by a host path (C8); the twin is named as the JSON is,
 * so only the format differs.
 */
const runEntry = (entry: CorpusEntry, corpusVersion: number, context: Context) =>
	Effect.gen(function* runOne() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const configName = `corpus/config/${entry.id}.json`
		const configPath = path.join(context.root, configName)
		const located = yield* locate(entry, context.root, context.cacheDir, githubSource)
		const specPath = located.path
		const document = yield* documentNamed(entry.id, located.document)
		const configDocument = yield* documentNamed(entry.id, `file:///${configName}`)

		yield* fs.makeDirectory(context.work, { recursive: true })

		const scratch = yield* fs.makeTempDirectoryScoped({
			directory: context.work,
			prefix: `corpus-${entry.id}-`
		})
		const jsonDir = path.join(scratch, "json")
		const request = {
			config: { document: configDocument, path: configPath },
			document,
			json: { outDir: jsonDir, specPath },
			result: path.join(scratch, "generation.json")
		}
		const twinPin = entry.source.kind === "fetched" ? entry.source.twin : Option.none()
		const generated = yield* generateApart(
			entry.id,
			Option.isNone(twinPin)
				? request
				: {
						...request,
						twin: {
							outDir: path.join(scratch, "yaml"),
							specPath: yield* fetchPinned(twinPin.value, context.cacheDir, githubSource)
						}
					}
		)
		const { twin } = generated

		yield* buildPackage(entry.id, jsonDir, context.build)

		const manifest = yield* fs.readFileString(path.join(jsonDir, "package.json"))
		const binPaths = Result.match(
			Result.flatMap(parseJson(manifest), (value) =>
				Result.flatMap(members(value), (object) => member(object, "bin", record(string, string)))
			),
			{ onFailure: () => [], onSuccess: Record.values }
		)
		const [binPath] = binPaths
		if (binPath === undefined || binPaths.length !== 1) {
			return yield* new CorpusRunFailed({ id: entry.id, output: manifest, step: "bin" })
		}

		const configBytes = yield* fs.readFile(configPath)
		const specBytes = yield* fs.readFile(specPath)
		const loaded = yield* loadBytes(specBytes, { document })
		const line = yield* lineOf(loaded.value)
		const resolution = yield* resolve({ document, line, value: loaded.value })
		const openapi = yield* Effect.fromOption(declaredOpenapi(loaded.value))
		const informational = (yield* collectInformational(resolution)).length
		const elements = yield* walk(resolution)
		const total = Arr.filter(elements, (element) => element.kind === "operation").length

		const describe = yield* spawn(
			entry.id,
			"describe",
			[process.execPath, path.join(jsonDir, binPath), "--describe"],
			{ cwd: jsonDir, env: {} }
		)
		const report = yield* fs.readFileString(path.join(jsonDir, reportFile))
		const coverage = yield* coverageOf({ describe, report, resolution }, Fn.constVoid)
		const { commands } = yield* Effect.fromResult(readDescription(describe)).pipe(
			Effect.mapError(
				() => new CorpusRunFailed({ id: entry.id, output: describe, step: "describe" })
			)
		)
		const inventedCommands = new Set(
			Arr.flatMap(coverage.invented, (invented) =>
				invented.kind === "command" ? [`${invented.document}\u0000${invented.pointer}`] : []
			)
		)
		const bound = Arr.dedupe(
			Arr.map(commands, (command) => `${command.document}\u0000${command.pointer}`)
		)
		const operations = {
			generated: Arr.filter(bound, (site) => !inventedCommands.has(site)).length,
			total
		}

		const { commandNames, nonStandard } = generated
		const configSha256 = yield* sha256Hex(configBytes)
		const verdict = makeVerdict({
			commandNames,
			corpusVersion,
			coverage: coverageEntries(coverage),
			diagnostics: generated.diagnostics,
			generator: { config: configName, configSha256, version: generatorPackage.version },
			informational,
			nonStandard,
			operations,
			spec: { id: entry.id, openapi, sha256: entry.sha256 },
			twinEquality: twinEquality(twin)
		})

		const exercised = yield* context.exercise({
			bin: path.join(jsonDir, binPath),
			commands,
			dir: jsonDir,
			id: entry.id,
			value: loaded.value
		})
		const findings: Findings = {
			coverage: coverageFindings(entry.id, coverage),
			other: [
				...(verdict.verdict === "refused" ? [`${entry.id}: verdict is refused`] : []),
				...Arr.map(
					twin.checked ? twin.differing : [],
					(file) => `${entry.id}: YAML twin differs at ${file}`
				),
				...exercised
			]
		}
		const summary = Arr.join(
			[
				`${entry.id}: ${String(commands.length)} commands, ${String(operations.generated)}/${String(total)} operations generated`,
				`refusals ${String(verdict.refusals.length)}, notices ${String(verdict.notices.length)}`,
				`coverage missing ${String(coverage.missing.length)} invented ${String(coverage.invented.length)} byNotice ${String(coverage.byNotice.length)}`,
				`twin ${twinState(twin)}`
			],
			"; "
		)
		const byNotice = Arr.map(
			coverage.byNotice,
			(element) => `${entry.id}: by notice ${describeElement(element)}`
		)

		const result: Run = { findings, summary: Arr.join([summary, ...byNotice], "\n"), verdict }

		return result
	})

/** A line of a text, or the end-of-file marker past its last line. */
const lineAt = (lines: readonly string[], at: number): string =>
	Option.getOrElse(Arr.get(lines, at), () => "(end of file)")

/** The first line where two different texts differ, each side shown as JSON. */
const firstDifference = (committed: string, regenerated: string) => {
	const left = Str.split("\n")(committed)
	const right = Str.split("\n")(regenerated)
	const at = Option.getOrElse(
		Arr.findFirstIndex(left, (text, index) => text !== right[index]),
		() => left.length
	)

	return {
		committed: jsonText(lineAt(left, at)),
		number: at + 1,
		regenerated: jsonText(lineAt(right, at))
	}
}

/**
 * The verdict file an entry owns under `corpus/verdicts/`: its id and the first 12 hex digits of its
 * pinned sha256.
 */
const verdictName = (entry: CorpusEntry): string =>
	`${entry.id}@${Str.slice(0, 12)(entry.sha256)}.json`

/** A refused document writes no package, so there is no verdict to build: the run names the codes. */
const refusedFinding = (id: string, refused: GenerateRefused): Findings => ({
	coverage: [],
	other: [
		`${id}: refused (${refused.reason}): ${Arr.join(
			Arr.map(refused.diagnostics, (diagnostic) => diagnostic.code),
			", "
		)}`
	]
})

/**
 * Runs one `ci` entry and writes its verdict, or with `check` compares it with the committed file.
 * An entry without an author config is listed as skipped, and is a finding under `check`: every
 * `ci` entry has a config and a verdict (design 8.2). A failed step is a finding, so the other
 * selected specs still run and are reported. Returns the run's findings.
 */
export const verdictFor = (
	entry: CorpusEntry,
	corpusVersion: number,
	context: Context,
	check: boolean
) =>
	Effect.gen(function* verdictOne() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const { root } = context
		const configName = `corpus/config/${entry.id}.json`
		const configured = yield* fs.exists(path.join(root, configName))
		if (!configured) {
			if (check) {
				return { coverage: [], other: [`${entry.id}: no author config at ${configName}`] }
			}

			yield* Effect.log(`${entry.id}: skipped, no ${configName}`)

			return noFindings
		}

		const attempt = yield* Effect.scoped(runEntry(entry, corpusVersion, context)).pipe(
			Effect.map((run): Run | Findings => run),
			Effect.catchTags({
				CorpusRunFailed: (failure) =>
					Effect.logError(`${failure.id}: ${failure.step} failed\n${failure.output}`).pipe(
						Effect.as({ coverage: [], other: [`${failure.id}: ${failure.step} failed`] })
					),
				GenerateRefused: (refused) =>
					refused.reason === "document"
						? Effect.succeed(refusedFinding(entry.id, refused))
						: Effect.fail(refused)
			})
		)
		if (!("verdict" in attempt)) {
			return attempt
		}

		const result = attempt
		yield* Effect.log(result.summary)

		const printed = printVerdict(result.verdict)
		const name = verdictName(entry)
		const relative = `corpus/verdicts/${name}`
		const target =
			!check && context.out !== undefined ? path.join(context.out, name) : path.join(root, relative)

		if (!check) {
			yield* fs.makeDirectory(path.dirname(target), { recursive: true })
			yield* fs.writeFileString(target, printed)
			yield* Effect.log(
				`${entry.id}: wrote ${context.out === undefined ? relative : path.join(context.out, name)}`
			)

			return result.findings
		}

		const other = (text: string): Findings => ({
			coverage: result.findings.coverage,
			other: [...result.findings.other, text]
		})

		const present = yield* fs.exists(target)
		if (!present) {
			return other(`${entry.id}: no committed verdict at ${relative}`)
		}

		const committed = yield* fs.readFileString(target)
		if (committed !== printed) {
			const line = firstDifference(committed, printed)

			return other(
				`${entry.id}: ${relative} differs from the regenerated verdict at line ${String(line.number)}: committed ${line.committed}, regenerated ${line.regenerated}`
			)
		}

		return result.findings
	})

/**
 * The committed verdicts that no `ci` entry names (design 8.2 Drift check): a file left behind by a
 * pin change or a removed entry. Every `ci` entry names its file, whether `--only` selected it or not.
 */
const staleVerdicts = (ci: readonly CorpusEntry[], root: string) =>
	Effect.gen(function* stale() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const directory = path.join(root, "corpus", "verdicts")
		const present = yield* fs.exists(directory)
		if (!present) {
			return []
		}

		const named = new Set(Arr.map(ci, verdictName))
		const files = yield* fs.readDirectory(directory)

		const unnamed = Arr.filter(files, (file) => Str.endsWith(".json")(file) && !named.has(file))

		return Arr.map(
			Arr.sort(unnamed, Order.String),
			(file) => `corpus/verdicts/${file}: stale verdict, no ci entry has this name`
		)
	})

interface Options {
	readonly check: boolean
	readonly listCi: boolean
	readonly only: readonly string[]
	readonly out: string | undefined
	readonly root: string | undefined
}

/**
 * Turns the findings of every selected spec into the run's outcome: success, `CorpusFindings`
 * (exit 1) when anything but coverage failed, or `CorpusCoverageGaps` (exit 3) when coverage is the
 * only failure.
 */
export const settle = (found: readonly Findings[]) =>
	Effect.gen(function* settled() {
		const other = Arr.flatMap(found, (findings) => findings.other)
		const coverage = Arr.flatMap(found, (findings) => findings.coverage)

		if (other.length > 0) {
			return yield* new CorpusFindings({ findings: [...other, ...coverage] })
		}

		if (coverage.length > 0) {
			return yield* new CorpusCoverageGaps({ findings: coverage })
		}
	})

/**
 * The corpus run (design 8.2, CP-2): for each `ci` spec with an author config, generate from the
 * pinned bytes, compare the YAML twin, build, run `--describe`, join coverage and print the
 * verdict. `--check` compares the printed verdict with the committed one byte for byte, and fails
 * on a committed verdict file that no `ci` entry names. Generation runs in its own process
 * (`generate.ts`) that exits before the build, so the build never shares the memory ceiling with
 * what generation held. `--root` moves the corpus manifest, author configs, verdicts and scratch;
 * the generator and its pinned cache stay where they are.
 */
const run = (options: Options) =>
	Effect.gen(function* corpusRun() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const root =
			options.root === undefined
				? path.resolve(import.meta.dirname, "../..")
				: path.resolve(options.root)
		const cache = yield* Config.option(Config.String("CORPUS_CACHE"))
		const context: Context = {
			build: "installed",
			cacheDir: Option.getOrElse(cache, () => path.join(homedir(), ".cache/grizzle-cli-generator")),
			exercise: () => Effect.succeed([]),
			out: options.out === undefined ? undefined : path.resolve(options.out),
			root,
			work: path.join(root, "work")
		}
		const manifest = yield* fs.readFileString(path.join(root, "corpus/corpus.json"))
		const corpus = yield* decodeCorpus(manifest)
		const ci = Arr.filter(corpus.specs, (spec) => spec.tier === "ci")

		if (options.listCi) {
			yield* Effect.forEach(ci, (entry) => Console.log(entry.id), { discard: true })

			return
		}

		const unknownIds = Arr.filter(options.only, (id) => !Arr.some(ci, (entry) => entry.id === id))
		if (unknownIds.length > 0) {
			return yield* new CorpusFindings({
				findings: Arr.map(unknownIds, (id) => `--only ${id}: no ci entry with that id`)
			})
		}

		const selected =
			options.only.length === 0 ? ci : Arr.filter(ci, (e) => options.only.includes(e.id))
		const found = yield* Effect.forEach(selected, (entry) =>
			verdictFor(entry, corpus.version, context, options.check)
		)

		const stale = options.check ? yield* staleVerdicts(ci, root) : []

		yield* settle([...found, { coverage: [], other: stale }])
	})

/** `--only` repeats; `--only`, `--out` and `--root` each take a value. Anything else is refused. */
const parseArguments = (
	args: readonly string[]
): { readonly options: Options } | { readonly problems: readonly string[] } => {
	const only: string[] = []
	const problems: string[] = []
	let check = false
	let listCi = false
	let out: string | undefined
	let root: string | undefined

	for (let at = 0; at < args.length; at += 1) {
		const arg = args[at] ?? ""
		const value = args[at + 1]
		if (arg === "--check") {
			check = true
		} else if (arg === "--list-ci") {
			listCi = true
		} else if (arg === "--only" || arg === "--out" || arg === "--root") {
			if (value === undefined || Str.startsWith("--")(value)) {
				problems.push(`${arg} needs a value`)
			} else {
				at += 1
				if (arg === "--only") {
					only.push(value)
				} else if (arg === "--out") {
					out = value
				} else {
					root = value
				}
			}
		} else {
			problems.push(`unknown argument: ${arg}`)
		}
	}

	if (check && out !== undefined) {
		problems.push("--out cannot be used with --check: --check compares committed verdicts")
	}

	return problems.length > 0 ? { problems } : { options: { check, listCi, only, out, root } }
}

if (import.meta.main) {
	const parsed = parseArguments(process.argv.slice(2))
	const program =
		"problems" in parsed
			? Effect.fail(new CorpusFindings({ findings: parsed.problems }))
			: run(parsed.options)

	NodeRuntime.runMain(
		program.pipe(
			Effect.provide([NodeServices.layer, NodeCrypto.layerDigest, FetchHttpClient.layer])
		)
	)
}
