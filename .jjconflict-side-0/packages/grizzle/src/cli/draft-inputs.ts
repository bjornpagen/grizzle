import { fileURLToPath } from "node:url"
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { type Json, jsonText } from "@bjornpagen/grizzle-text/utf8"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Order,
	Path,
	type PlatformError,
	Record as Rec,
	Stream,
	String as Str
} from "effect"
import type { DraftRequest } from "#cli/args.ts"
import { type CliError, cliError, DraftInputUnread, fileFailure } from "#cli/errors.ts"
import { visibleEntries } from "#cli/files.ts"
import {
	defect,
	type ProjectPath,
	projectPath,
	sha256Blocks,
	sha256Hex
} from "#compiler/plan/common.ts"
import { namedSpelling } from "#compiler/plan/migration.ts"

/**
 * What a draft is a function of: every input `grizzle generate` reads that can reach what it writes, named once, as
 * data (draftInputs), and read and digested by one code (draftKey, the key `grizzle draft-key` prints), so the inputs
 * CONTRIBUTING "Drafts and their key" names, which draft-key.test.ts holds to each member's `documented`, the inputs the
 * key digests and the inputs a traced generate reads are one roster (test/unit/cli/draft-key.test.ts).
 *
 * A draft is grizzle's compile of its configuration over its committed migrations directory, under its command line's
 * flags: what it reads is those, grizzle's own code, the packages both load, and the Node that runs it. Nothing else
 * reaches it: no clock, no environment variable but those Node reads of its own, no path but the ones these name, and
 * no order of a directory's listing (cli/files.ts visibleEntries sorts each).
 */

/**
 * What one run observed of its inputs, from which each member reads its own: the request, the configuration file and
 * every module its import loaded, the migrations directory the configuration names, the grizzle checkout whose
 * packages run the command, and the Node that runs it.
 */
export interface DraftContext {
	readonly request: DraftRequest
	/** The configuration file, absolute. */
	readonly config: string
	/** Every file module the configuration's import loaded, absolute: the configuration file's own, and what it loads. */
	readonly closure: ReadonlyArray<string>
	/** The configuration's migrations directory, absolute (cli/config.ts ResolvedConfig migrations). */
	readonly migrations: string
	/** The grizzle checkout: the directory holding its packages (grizzleCheckout). */
	readonly grizzle: string
	/** The Node that runs the command: its version (process.version). */
	readonly node: string
}

/**
 * One input a member reads: what names it within its member, and its bytes' SHA-256 in hex, all the key reads of them, a
 * file's hashed a block at a time as it is read (fileItem), so no file's bytes outlive their block.
 */
interface DraftItem {
	readonly label: string
	readonly digest: string
}

/** No lockfile stands at or above `directory`, the configuration file's, so none names the packages a draft loads. */
interface NoLockfile {
	readonly _tag: "NoLockfile"
	readonly directory: string
}

/**
 * What a member gathers: its inputs, or what keeps it from reading them, a file it could not read or, for the lockfile,
 * none to read (errors.ts DraftInputFault).
 */
type Gathered = Effect.Effect<
	ReadonlyArray<DraftItem>,
	PlatformError.PlatformError | NoLockfile,
	FileSystem.FileSystem | Path.Path
>

/** A member of the roster: CONTRIBUTING.md's text of it, word for word, and how it reads what it names. */
interface DraftInputMember {
	readonly documented: string
	readonly gather: (context: DraftContext) => Gathered
}

/** The directory holding grizzle's packages, absolute: three directories up from packages/grizzle/src/cli/. */
const packagesDirectory = fileURLToPath(new URL("../../../../packages", import.meta.url))

/** The checkout this module lies in, absolute: the directory holding packages/ (packagesDirectory). */
export const grizzleCheckout: string = Str.slice(0, -"/packages".length)(packagesDirectory)

/** The packages of grizzle a command loads, each under the checkout's packages/: the text, the engine, the OpenAPI
 * document's writer, and the shell. */
export const grizzlePackages = ["text", "engine", "openapi", "grizzle"] as const

/** The file that pins a pnpm workspace's packages: every package a module loads through node_modules is its entry. */
export const lockfileName = "pnpm-lock.yaml"

/** Whether a path is a package's file, reached through a node_modules directory: the lockfile names it. */
export const isPackageFile = (path: string): boolean =>
	Arr.contains(Str.split(path, "/"), "node_modules")

/** Whether a path is a file of grizzle's packages in the checkout at `grizzle`: a package's package.json, or under its src/. */
export const isGrizzleFile = (grizzle: string, path: string): boolean =>
	Arr.some(
		grizzlePackages,
		(p) =>
			path === `${grizzle}/packages/${p}/package.json` ||
			Str.startsWith(`${grizzle}/packages/${p}/src/`)(path)
	)

/** Whether `path` is `directory` or lies under it with no hidden entry between (files.ts visibleEntries). */
export const isVisibleUnder = (directory: string, path: string): boolean =>
	path === directory ||
	(Str.startsWith(`${directory}/`)(path) &&
		Arr.every(
			Str.split(Str.slice(directory.length + 1)(path), "/"),
			(part) => part !== "" && !Str.startsWith(".")(part)
		))

/**
 * A module of the configuration's closure as the key names it: its path from the configuration file's directory, the
 * project root (core/loc.ts projectPath), both real paths, as the runtime names a module it loads and the command line
 * resolves the configuration file (run.ts commandRan), so one module at two checkouts' paths is one input. Every module
 * of the closure is a file's (main.ts configAt records `file:` URLs alone), so each names one.
 */
const moduleLabel = (directory: string, module: string): ProjectPath => {
	const label = projectPath(directory, module)
	if (label === undefined) {
		return defect(
			`a configuration's module is a file's, by its path from the project root: ${module}`
		)
	}
	return label
}

const encoder = new TextEncoder()

/** An input that is a text, by `label`: the SHA-256 of its UTF-8. */
const textItem = (label: string, value: string): DraftItem => ({
	label,
	digest: sha256Hex(encoder.encode(value))
})

/** An input of no bytes, by `label`: a directory, whose name is an input and whose files are their own, or a file none is. */
const emptyItem = (label: string): DraftItem => ({ label, digest: sha256Hex(new Uint8Array()) })

/** The file at `path`, by `label`: the SHA-256 of its bytes, hashed a block at a time as they are read (sha256Blocks). */
const fileItem = (
	label: string,
	path: string
): Effect.Effect<DraftItem, PlatformError.PlatformError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const hash = sha256Blocks()
		yield* fs.stream(path).pipe(Stream.runForEach((block) => Effect.sync(() => hash.update(block))))
		return { label, digest: hash.hex() }
	})

/**
 * A request as the key reads it: what generate makes and its folder's name (none for one named after its change), the
 * installation `--installation` chooses (none for every one), and each declared rename and drop, spelled as the flags spell it, and
 * each declared write, its relation and then its fields.
 */
const requestJson = (request: DraftRequest): Json => {
	const mode = request.mode
	const installation = request.installation.kind === "named" ? request.installation.name : null
	switch (mode.kind) {
		case "custom":
			return { mode: mode.kind, name: mode.name, installation, renames: [], drops: [], writes: [] }
		case "draft":
			return {
				mode: mode.kind,
				name: mode.naming.kind === "named" ? mode.naming.name : null,
				installation,
				renames: Arr.map(mode.declared.renames, (r) => [
					namedSpelling(r.from),
					namedSpelling(r.to)
				]),
				drops: Arr.map(mode.declared.drops, namedSpelling),
				writes: Arr.map(mode.declared.writes, (w) => [w.relation, ...w.fields])
			}
	}
}

/** How a walk lists a directory it reads: its entries in code-unit order, read once. */
type Listing = (
	fs: FileSystem.FileSystem,
	directory: string
) => Effect.Effect<ReadonlyArray<string>, PlatformError.PlatformError>

/** Every entry of a directory, a hidden one's too, in code-unit order: grizzle's sources, which the key reads whole. */
const everyEntry: Listing = (fs, directory) =>
	Effect.map(fs.readDirectory(directory), (names) => Arr.sort(names, Order.String))

/**
 * Every file under `directory`, by its path from `root`, with its bytes' digest (fileItem); each directory listed by `list` (everyEntry,
 * or files.ts visibleEntries for the migrations directory) and walked in its order.
 */
const filesUnder = (
	root: string,
	directory: string,
	list: Listing
): Effect.Effect<
	ReadonlyArray<DraftItem>,
	PlatformError.PlatformError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const items: Array<DraftItem> = []
		for (const name of yield* list(fs, directory)) {
			const at = path.join(directory, name)
			const label = path.relative(root, at)
			const info = yield* fs.stat(at)
			if (info.type === "Directory") {
				items.push(emptyItem(`${label}/`))
				const under = yield* filesUnder(root, at, list)
				appendAll(items, under)
			} else {
				const file = yield* fileItem(label, at)
				items.push(file)
			}
		}
		return items
	})

/** The nearest lockfile at or above `directory`, or none. */
const lockfileAbove = (
	directory: string
): Effect.Effect<
	Option.Option<string>,
	PlatformError.PlatformError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const here = path.join(directory, lockfileName)
		if (yield* fs.exists(here)) {
			return Option.some(here)
		}
		const up = path.dirname(directory)
		return up === directory ? Option.none() : yield* lockfileAbove(up)
	})

/**
 * The variables Node's own code reads as it runs a command, its module loader's and its compile cache's: the only
 * variables a draft's process reads (draftInputs.node), none of which reaches what it writes.
 */
export const nodeVariables: ReadonlyArray<string> = [
	"NODE_COMPILE_CACHE",
	"NODE_COMPILE_CACHE_PORTABLE",
	"NODE_COMPILE_CACHE_READONLY",
	"NODE_V8_COVERAGE",
	"WATCH_REPORT_DEPENDENCIES"
]

/**
 * The roster of a draft's inputs, in the order the key digests them. Each member's `documented` is its text in
 * CONTRIBUTING "Drafts and their key", word for word, and its `gather` reads exactly what that text names, by what
 * names it there: never an absolute path, so one input at two paths is one input.
 */
export const draftInputs = {
	flags: {
		documented:
			"the command line's flags: `--name`, `--custom`, `--installation`, and each `--rename`, `--drop` and `--writes` in order, as generate reads them, never the configuration file's path or `--phases`, which writes to stderr alone",
		gather: (context) =>
			Effect.succeed([textItem("request", jsonText(requestJson(context.request)))])
	},
	configuration: {
		documented:
			"the configuration: the configuration file's path from the migrations directory, by which each served module imports its type, and its bytes, and every module its import loads but grizzle's and a package's, each by its path from the configuration file's directory and its bytes",
		gather: (context) =>
			Effect.gen(function* () {
				const path = yield* Path.Path
				const directory = path.dirname(context.config)
				const own = Arr.filter(
					context.closure,
					(m) => m !== context.config && !isGrizzleFile(context.grizzle, m) && !isPackageFile(m)
				)
				const modules = yield* Effect.forEach(own, (m) => fileItem(moduleLabel(directory, m), m))
				return [
					textItem(
						"configuration file from the migrations directory",
						path.relative(context.migrations, context.config)
					),
					yield* fileItem("configuration file", context.config),
					...modules
				]
			})
	},
	lockfile: {
		documented:
			"the lockfile: the `pnpm-lock.yaml` nearest above the configuration file, by its bytes, which names every package a module loads through `node_modules`, grizzle's dependencies among them; a draft with none above its configuration has no key",
		gather: (context) =>
			Effect.gen(function* () {
				const path = yield* Path.Path
				const directory = path.dirname(context.config)
				const found = yield* lockfileAbove(directory)
				if (Option.isNone(found)) {
					return yield* Effect.fail<NoLockfile>({ _tag: "NoLockfile", directory })
				}
				return [yield* fileItem(lockfileName, found.value)]
			})
	},
	migrations: {
		documented:
			"the committed migrations directory: every visible entry of the directory the configuration's `migrations` names, by its path there and a file's bytes, none where it does not exist, as generate reads it; an entry whose name starts with `.`, an editor's or the scratch a write passes through, is none",
		gather: (context) =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				return (yield* fs.exists(context.migrations))
					? yield* filesUnder(context.migrations, context.migrations, visibleEntries)
					: []
			})
	},
	grizzle: {
		documented:
			"grizzle: each of its packages' `package.json` and every file under its `src/` (text, engine, openapi and grizzle), by its path in the checkout and its bytes, which a commit of grizzle names",
		gather: (context) =>
			Effect.gen(function* () {
				const items = yield* Effect.forEach(grizzlePackages, (p) =>
					Effect.gen(function* () {
						const root = `${context.grizzle}/packages/${p}`
						const manifest = yield* fileItem(`packages/${p}/package.json`, `${root}/package.json`)
						const sources = yield* filesUnder(context.grizzle, `${root}/src`, everyEntry)
						return [manifest, ...sources]
					})
				)
				return Arr.flatten(items)
			})
	},
	node: {
		documented: `Node: the version of the Node that runs it; the variables its own code reads (${Arr.join(
			Arr.map(nodeVariables, (v) => `\`${v}\``),
			", "
		)}) configure the runtime, never what a draft holds`,
		gather: (context) => Effect.succeed([textItem("version", context.node)])
	}
} as const satisfies Readonly<Record<string, DraftInputMember>>

/** A member of the roster, by its name. */
export type DraftInput = keyof typeof draftInputs

/**
 * The key of a draft: the SHA-256, in hex, of every member's inputs in roster order, each input by its member, what
 * names it there and its bytes' SHA-256, as one JSON text: equal for equal inputs, wherever and whenever they are read,
 * and other wherever one input differs; an input that cannot be read is the refusal naming its member, and a project
 * with no lockfile above its configuration, whose packages no input would name, the refusal naming its directory.
 */
export const draftKey = (
	context: DraftContext
): Effect.Effect<string, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const digested: Array<readonly [DraftInput, string, string]> = []
		for (const input of Rec.keys(draftInputs)) {
			const items = yield* Effect.mapError(draftInputs[input].gather(context), (failure) =>
				cliError(
					new DraftInputUnread({
						fault:
							failure._tag === "NoLockfile"
								? { kind: "noLockfile", lockfile: lockfileName, directory: failure.directory }
								: { kind: "unread", input, failure: fileFailure(failure, context.config) }
					})
				)
			)
			for (const item of Arr.sort(
				items,
				Order.mapInput(Order.String, (i: DraftItem) => i.label)
			)) {
				digested.push([input, item.label, item.digest])
			}
		}
		return sha256Hex(encoder.encode(jsonText(digested)))
	})
