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
import { type CliError, cliError, EngineFault, FileFault, Refused } from "#cli/errors.ts"
import { type Location, locator } from "#cli/locate.ts"
import type { Project } from "#cli/project.ts"

/** An engine fault: the engine's bug, never the author's. */
export const internal = (detail: string): CliError => cliError(new EngineFault({ detail }))

/** A file the command line reads or writes, failed at the file system. */
export const fileFault =
	(path: string) =>
	(cause: { readonly message: string }): CliError =>
		cliError(new FileFault({ path, detail: cause.message }))

/** One refusal line at `at`. */
export const refusedAt = (at: string, line: string): CliError =>
	cliError(new Refused({ diagnostics: [`${at} ${line}`] }))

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
		const described = yield* describe(project)
		const byRoot = Arr.sort(
			described,
			Order.mapInput(textOrder, (d: Described) => d.input.description.root)
		)
		const seen = new Set<string>()
		const out: Array<Installation> = []
		for (const d of byRoot) {
			const root = d.input.description.root
			if (!isOwnedSegment(root) || seen.has(root)) {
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
			seen.add(root)
			out.push({ root, input: d.input, text: d.text })
		}
		const [first, ...rest] = out
		return first === undefined
			? yield* refusedAt(project.configFile, "GZ0905 the schema modules declare no installation")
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
		const lines: Array<string> = []
		for (const r of refusals) {
			const at = r.at
			switch (at.kind) {
				case "node": {
					const locate = locators.get(at.root)
					const located = locate === undefined ? undefined : locate(at.node)
					if (located === undefined) {
						return yield* internal(`a refusal names no node of the installation ${at.root}`)
					}
					lines.push(nodeLine(project, at.root, located, r))
					break
				}
				case "snapshot": {
					if (!locators.has(at.root)) {
						return yield* internal(`a refusal names the snapshot of no installation, ${at.root}`)
					}
					lines.push(`migrations/${at.root}/snapshot.json ${at.path} ${r.code} ${r.message}`)
					break
				}
				case "authorization": {
					const argument = argumentAt(at.path)
					if (argument === undefined) {
						return yield* internal(
							`a refusal names no entry of the request's authorization, ${at.path}`
						)
					}
					lines.push(`grizzle ${argument} ${r.code} ${r.message}`)
				}
			}
		}
		const [first, ...rest] = lines
		return first === undefined
			? yield* internal("refused with no refusal")
			: yield* cliError(new Refused({ diagnostics: [first, ...rest] }))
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
			planAdvice: project.config.planAdvice,
			installer: project.config.installer
		}))
	)
