/**
 * What every engine request starts from: the project's installations, described by running its schema modules and
 * checked (each root a plain path segment, declared once; every emitting module inside the project), ordered by root;
 * each installation's committed history; and the diagnostic lines of an engine refusal, each at its location (a
 * description node at the TypeScript line that built it, a snapshot node at the snapshot, an authorization entry at the
 * argument it came from).
 */

import {
	compareText,
	type EngineRefusal,
	type HistoryText,
	type Installed,
	type NonEmpty,
	readCanonical
} from "@bjornpagen/grizzle-engine/protocol"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { Array as Arr, Effect, FileSystem, Order, Path } from "effect"
import { isModulePath, isOwnedSegment } from "#cli/config.ts"
import { type Described, describe } from "#cli/describe.ts"
import {
	type CliError,
	cliError,
	EngineFault,
	FileFault,
	ModuleOutside,
	NoInstallation,
	Refused,
	RootMalformed,
	SnapshotMalformed,
	SnapshotMissing
} from "#cli/errors.ts"
import { type Location, locator } from "#cli/locate.ts"
import type { Project } from "#cli/project.ts"

/** An engine fault: the engine's bug, never the author's. */
export const internal = (detail: string): CliError => cliError(new EngineFault({ detail }))

/** A file the command line reads or writes, failed at the file system. */
export const fileFault =
	(path: string) =>
	(cause: { readonly message: string }): CliError =>
		cliError(new FileFault({ path, detail: cause.message }))

/** The order of texts by their code points, which is the order of their UTF-8 bytes. */
export const textOrder: Order.Order<string> = Order.make(compareText)

/** One installation: its root, its compile input and that input's canonical text. */
export interface Installation {
	readonly root: string
	readonly input: CompileInput
	readonly text: string
}

/** The project's installations, ascending by root, each once, at least one. */
export const installationsOf = (
	project: Project
): Effect.Effect<NonEmpty<Installation>, CliError, Path.Path> =>
	Effect.gen(function* () {
		const described =
			project.inputs.kind === "modules"
				? yield* describe(project, project.inputs.modules)
				: project.inputs.described
		const byRoot = Arr.sort(
			described,
			Order.mapInput(textOrder, (d: Described) => d.input.description.root)
		)
		const seen = new Set<string>()
		const out: Array<Installation> = []
		for (const d of byRoot) {
			const root = d.input.description.root
			if (!isOwnedSegment(root) || seen.has(root)) {
				return yield* cliError(new RootMalformed({ file: project.configFile, root }))
			}
			const [outside] = Arr.filter(d.input.emit.exports, (e) => !isModulePath(e.module))
			if (outside !== undefined) {
				return yield* cliError(
					new ModuleOutside({ file: project.configFile, module: outside.module })
				)
			}
			seen.add(root)
			out.push({ root, input: d.input, text: d.text })
		}
		const [first, ...rest] = out
		return first === undefined
			? yield* cliError(new NoInstallation({ file: project.configFile }))
			: [first, ...rest]
	})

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
			return yield* cliError(new SnapshotMissing({ folder }))
		}
		const text = yield* fs
			.readFileString(path.join(project.root, snapshot))
			.pipe(Effect.mapError(fileFault(snapshot)))
		const read = readCanonical(text)
		if (read.kind === "malformed") {
			return yield* cliError(new SnapshotMalformed({ snapshot, detail: read.detail }))
		}
		return { kind: "installed", snapshot: text }
	})

/** A located node's text: at its span, or, with no spanned ancestor, at the configuration with its path. */
const nodeLine = (project: Project, root: string, at: Location, r: EngineRefusal): string =>
	at.kind === "spanned"
		? `${at.file}:${at.line}:${at.column} ${r.code} ${r.message}${at.path === "" ? "" : ` (at ${at.path})`}`
		: `${project.configFile} ${r.code} ${r.message} (at ${root}: ${at.path})`

/**
 * The diagnostic lines of a refused answer, each at its location; `argumentAt` names the argument an authorization path
 * came from (none for a request that carries no authorization). A refusal naming nothing of the request is the
 * engine's fault.
 */
export const refusedLines = (
	project: Project,
	installations: ReadonlyArray<Installation>,
	argumentAt: (path: string) => string | undefined,
	refusals: NonEmpty<EngineRefusal>
): Effect.Effect<never, CliError> =>
	Effect.gen(function* () {
		const locators = new Map(Arr.map(installations, (i) => [i.root, locator(i.input)] as const))
		const lineOf = (r: EngineRefusal): Effect.Effect<string, CliError> => {
			const at = r.at
			switch (at.kind) {
				case "node": {
					const locate = locators.get(at.root)
					const located = locate === undefined ? undefined : locate(at.node)
					return located === undefined
						? Effect.fail(internal(`a refusal names no node of the installation ${at.root}`))
						: Effect.succeed(nodeLine(project, at.root, located, r))
				}
				case "snapshot":
					return locators.has(at.root)
						? Effect.succeed(
								`migrations/${at.root}/snapshot.json ${at.path} ${r.code} ${r.message}`
							)
						: Effect.fail(internal(`a refusal names the snapshot of no installation, ${at.root}`))
				case "authorization": {
					const argument = argumentAt(at.path)
					return argument === undefined
						? Effect.fail(
								internal(`a refusal names no entry of the request's authorization, ${at.path}`)
							)
						: Effect.succeed(`grizzle ${argument} ${r.code} ${r.message}`)
				}
				case "source":
					return Effect.succeed(
						`grizzle migrate cross: the v1 source ${at.path} ${r.code} ${r.message}`
					)
			}
		}
		const [first, ...rest] = refusals
		const head = yield* lineOf(first)
		const tail = yield* Effect.forEach(rest, lineOf)
		return yield* cliError(new Refused({ diagnostics: [head, ...tail] }))
	})

/** Each installation as every request carries it (Installed): its input's text, its history and the plan-advice switch. */
export const installedOf = (
	project: Project,
	installations: Arr.NonEmptyReadonlyArray<Installation>
): Effect.Effect<
	Arr.NonEmptyReadonlyArray<Installed>,
	CliError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.forEach(installations, (i) =>
		Effect.map(historyOf(project, i.root), (history) => ({
			input: i.text,
			history,
			planAdvice: project.planAdvice,
			installer: project.installer
		}))
	)
