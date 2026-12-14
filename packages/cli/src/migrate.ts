/**
 * `grizzle migrate new` and `grizzle plan`: each installation's committed history and its current description, sent to
 * the engine in one request with the declared authorization. migrate new writes each changed installation's next
 * folder, `migrations/<key>/<n>_<name>/`, whole (built beside it and renamed in), then its snapshot.json and its
 * interface.json (or deletes interface.json when the installation exports nothing); it never rewrites an existing
 * folder. plan prints one verdict per installation and refuses when any is breaking.
 */

import {
	type Answer,
	type Change,
	type NonEmpty,
	requestLine
} from "@bjornpagen/grizzle-engine/protocol"
import { Array as Arr, Console, Effect, FileSystem, Order, Path, String as Str } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { argumentAt, type Declared, isMigrationName } from "#cli/command.ts"
import { isOwnedSegment } from "#cli/config.ts"
import { type Engine, exchange } from "#cli/engine.ts"
import {
	Breaking,
	type CliError,
	cliError,
	FolderExists,
	FolderMisnamed,
	OrdinalRepeated
} from "#cli/errors.ts"
import {
	fileFault,
	installedOf,
	type Installation,
	installationsOf,
	internal,
	refusedLines,
	textOrder
} from "#cli/installations.ts"
import type { Project } from "#cli/project.ts"

type Services = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner

/** A committed migration folder of an installation: `<ordinal>_<name>`, its ordinal 1 or more. */
export interface CommittedFolder {
	readonly ordinal: bigint
	readonly folder: string
}

/** What a directory of migrations/<root>/ names: a migration folder, a misnamed one, or no folder of the history. */
type Entry =
	| { readonly kind: "folder"; readonly folder: CommittedFolder }
	| { readonly kind: "misnamed" }
	| { readonly kind: "other" }

const isDigit = (c: string): boolean => c >= "0" && c <= "9"

/**
 * A directory's entry: a name beginning with a digit is a migration folder's, a canonical ordinal (no leading zero, not
 * 0) then `_` and a migration's name (command.ts isMigrationName), or misnamed; any other name is no folder of the
 * history (the hidden names a draft is written under among them).
 */
const entryOf = (name: string): Entry => {
	const first = Str.charAt(0)(name)
	if (first._tag === "None" || !isDigit(first.value)) {
		return { kind: "other" }
	}
	const split = Str.indexOf("_")(name)
	if (split._tag === "None") {
		return { kind: "misnamed" }
	}
	const digits = Str.slice(0, split.value)(name)
	return Arr.every(Arr.fromIterable(digits), isDigit) &&
		!Str.startsWith("0")(digits) &&
		isMigrationName(Str.slice(split.value + 1)(name))
		? { kind: "folder", folder: { ordinal: BigInt(digits), folder: name } }
		: { kind: "misnamed" }
}

/**
 * An installation's committed migration folders, ascending by ordinal: the directories of migrations/<root>/ whose names
 * begin with a digit, none on a fresh installation. A misnamed one, or two of one ordinal, is refused (GZ0923).
 */
export const committedFolders = (
	project: Project,
	root: string
): Effect.Effect<ReadonlyArray<CommittedFolder>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const at = `migrations/${root}`
		const dir = path.join(project.root, at)
		const present = yield* fs.exists(dir).pipe(Effect.mapError(fileFault(at)))
		const entries = present ? yield* fs.readDirectory(dir).pipe(Effect.mapError(fileFault(at))) : []
		const byOrdinal = new Map<bigint, string>()
		for (const e of Arr.sort(entries, textOrder)) {
			const info = yield* fs.stat(path.join(dir, e)).pipe(Effect.mapError(fileFault(`${at}/${e}`)))
			const entry = entryOf(e)
			if (info.type !== "Directory" || entry.kind === "other") {
				continue
			}
			if (entry.kind === "misnamed") {
				return yield* cliError(new FolderMisnamed({ folder: `${at}/${e}` }))
			}
			const held = byOrdinal.get(entry.folder.ordinal)
			if (held !== undefined) {
				return yield* cliError(new OrdinalRepeated({ folders: [`${at}/${held}`, `${at}/${e}`] }))
			}
			byOrdinal.set(entry.folder.ordinal, e)
		}
		return Arr.sort(
			Arr.map(Arr.fromIterable(byOrdinal), ([ordinal, folder]) => ({ ordinal, folder })),
			Order.mapInput(Order.BigInt, (f: CommittedFolder) => f.ordinal)
		)
	})

/**
 * The folder an installation's next draft is written as: one past the highest ordinal of a committed folder, 1 on a
 * fresh installation.
 */
export const nextFolder = (
	project: Project,
	root: string,
	name: string
): Effect.Effect<string, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.map(committedFolders(project, root), (folders) => {
		const last = Arr.last(folders)
		return `${last._tag === "Some" ? last.value.ordinal + 1n : 1n}_${name}`
	})

/** Fails with what an answer other than the one asked for means: the author's refusals, or the engine's fault. */
const otherAnswer = (
	project: Project,
	installations: NonEmpty<Installation>,
	declared: Declared,
	answer: Answer,
	asked: string
): Effect.Effect<never, CliError> => {
	switch (answer.kind) {
		case "refused":
			return refusedLines(project, installations, argumentAt(declared), answer.refusals)
		case "ice":
			return Effect.fail(internal(`internal compiler error: ${answer.message}`))
		case "unreadable":
			return Effect.fail(
				internal(
					`the engine could not read the request (${answer.code} at ${answer.path}): ${answer.message}`
				)
			)
		case "generated":
		case "migrations":
		case "plans":
			return Effect.fail(internal(`the engine answered a ${asked} request with ${answer.kind}`))
	}
}

/** That an answer names exactly the request's installations, in its order. */
const sameRoots = (
	installations: NonEmpty<Installation>,
	answered: ReadonlyArray<{ readonly root: string }>
): boolean =>
	answered.length === installations.length &&
	Arr.every(answered, (m, i) => m.root === installations[i]?.root)

/**
 * Writes one installation's draft: everything cleared under hidden names beside where it goes, then renamed in. A fresh
 * installation's whole directory (folder, snapshot, interface record) is one rename; an installed one's folder is
 * renamed in, then its snapshot, then its interface record (written, or deleted when it exports nothing).
 */
export const commit = (
	project: Project,
	root: string,
	folder: string,
	fresh: boolean,
	change: Extract<Change, { readonly kind: "folder" }>
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const migrations = path.join(project.root, "migrations")
		const dir = path.join(migrations, root)
		const pending = path.join(fresh ? migrations : dir, `.${fresh ? root : folder}.grizzle-write`)
		const cleared = (p: string): Effect.Effect<void, CliError> =>
			fs.remove(p, { recursive: true, force: true }).pipe(Effect.mapError(fileFault(p)))
		yield* cleared(pending)
		const folderIn = fresh ? path.join(pending, folder) : pending
		yield* fs.makeDirectory(folderIn, { recursive: true }).pipe(Effect.mapError(fileFault(pending)))
		for (const f of change.files) {
			yield* fs
				.writeFileString(path.join(folderIn, f.path), f.text)
				.pipe(Effect.mapError(fileFault(f.path)))
		}
		if (fresh) {
			yield* fs
				.writeFileString(path.join(pending, "snapshot.json"), change.snapshot)
				.pipe(Effect.mapError(fileFault(pending)))
			if (change.interface.kind === "exports") {
				yield* fs
					.writeFileString(path.join(pending, "interface.json"), change.interface.record)
					.pipe(Effect.mapError(fileFault(pending)))
			}
			yield* fs.rename(pending, dir).pipe(Effect.mapError(fileFault(`migrations/${root}`)))
			return
		}
		const snapshotPending = path.join(dir, ".snapshot.json.grizzle-write")
		yield* fs
			.writeFileString(snapshotPending, change.snapshot)
			.pipe(Effect.mapError(fileFault(snapshotPending)))
		const record = path.join(dir, "interface.json")
		const recordPending = path.join(dir, ".interface.json.grizzle-write")
		if (change.interface.kind === "exports") {
			yield* fs
				.writeFileString(recordPending, change.interface.record)
				.pipe(Effect.mapError(fileFault(recordPending)))
		}
		yield* fs
			.rename(pending, path.join(dir, folder))
			.pipe(Effect.mapError(fileFault(`migrations/${root}/${folder}`)))
		yield* fs
			.rename(snapshotPending, path.join(dir, "snapshot.json"))
			.pipe(Effect.mapError(fileFault(snapshotPending)))
		yield* change.interface.kind === "exports"
			? fs.rename(recordPending, record).pipe(Effect.mapError(fileFault(recordPending)))
			: fs.remove(record, { force: true }).pipe(Effect.mapError(fileFault(record)))
	})

/** `grizzle migrate new`: drafts each changed installation's next folder; an unchanged one writes nothing. */
export const migrateNew = (
	project: Project,
	engine: Engine,
	name: string,
	declared: Declared
): Effect.Effect<void, CliError, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const installations = yield* installationsOf(project)
		const installed = yield* installedOf(project, installations)
		const drafted = yield* Effect.forEach(Arr.zip(installations, installed), ([i, inst]) =>
			Effect.map(nextFolder(project, i.root, name), (folder) => ({ installed: inst, folder }))
		)
		const request = requestLine({
			kind: "migrateNew",
			installations: drafted,
			authorization: declared.authorization
		})
		const answer = yield* exchange(engine, request)
		if (answer.kind !== "migrations") {
			return yield* otherAnswer(project, installations, declared, answer, "migrateNew")
		}
		if (!sameRoots(installations, answer.migrations)) {
			return yield* internal("the engine's migrations name other installations than the request's")
		}
		const changed: Array<{
			readonly root: string
			readonly folder: string
			readonly fresh: boolean
			readonly change: Extract<Change, { readonly kind: "folder" }>
		}> = []
		for (const [m, d] of Arr.zip(answer.migrations, drafted)) {
			if (m.change.kind === "unchanged") {
				continue
			}
			if (!Arr.every(m.change.files, (f) => isOwnedSegment(f.path))) {
				return yield* internal(
					`the engine answered a folder file of ${m.root} that is no plain path segment`
				)
			}
			const target = `migrations/${m.root}/${d.folder}`
			const exists = yield* fs
				.exists(path.join(project.root, target))
				.pipe(Effect.mapError(fileFault(target)))
			if (exists) {
				return yield* cliError(new FolderExists({ folder: target }))
			}
			changed.push({
				root: m.root,
				folder: d.folder,
				fresh: d.installed.history.kind === "fresh",
				change: m.change
			})
		}
		for (const c of changed) {
			yield* commit(project, c.root, c.folder, c.fresh, c.change)
			yield* Console.log(`migrations/${c.root}/${c.folder}`)
		}
	})

/** `grizzle plan`: one line per installation; Breaking when any installation's drafts would break a running binding. */
export const plan = (
	project: Project,
	engine: Engine,
	declared: Declared
): Effect.Effect<void, CliError, Services> =>
	Effect.gen(function* () {
		const installations = yield* installationsOf(project)
		const planned = yield* installedOf(project, installations)
		const request = requestLine({
			kind: "plan",
			installations: planned,
			authorization: declared.authorization
		})
		const answer = yield* exchange(engine, request)
		if (answer.kind !== "plans") {
			return yield* otherAnswer(project, installations, declared, answer, "plan")
		}
		if (!sameRoots(installations, answer.plans)) {
			return yield* internal("the engine's plans name other installations than the request's")
		}
		const lines = Arr.map(answer.plans, (p) =>
			p.verdict.kind === "compatible"
				? `${p.root} compatible`
				: `${p.root} breaking: ${Arr.join(p.verdict.objects, ", ")}`
		)
		yield* Console.log(Arr.join(lines, "\n"))
		const [b, ...more] = Arr.filter(answer.plans, (p) => p.verdict.kind === "breaking")
		if (b !== undefined) {
			return yield* cliError(new Breaking({ roots: [b.root, ...Arr.map(more, (p) => p.root)] }))
		}
	})
