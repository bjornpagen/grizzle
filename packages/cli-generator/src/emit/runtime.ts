import {
	Array as Arr,
	Effect,
	FileSystem,
	Order,
	Path,
	type PlatformError,
	Record,
	String as Str
} from "effect"
import type { PackageName } from "#model/author-config.ts"
import generatorManifest from "#package.json" with { type: "json" }

/** One file of the generated runtime: its path under a generated package's `src/`, and the file it is read from. */
interface RuntimeFile {
	readonly file: string
	readonly key: string
}

/**
 * How a runtime service's key begins in the runtime source: a quote, the generator's own package name and
 * `runtime-src/`, the key Effect's deterministicKeys asks of a service declared in the generator's tree
 * (`<package>/<path below src/>/<Name>`).
 */
const sourceKeyLead = `"${generatorManifest.name}/runtime-src/`

/**
 * The generated runtime's sources for the package `name`, each file under `src/runtime-src/` by its path relative to
 * that directory with `/` separators, and the runtime's UTF-8 decoder, grizzle-text's decode.ts, as `runtime/utf8.ts`,
 * in path order: what every generated package holds under `src/`, verbatim but for its service keys, whose lead
 * (sourceKeyLead) becomes the package's own name, so each key is `<name>/runtime/<module>/<Name>`, the key
 * deterministicKeys asks of the same file in the package. A package name admits no quote, backslash or line terminator
 * (PackageName), so it is spliced into the key's literal as written. They are read from the generator's own tree at generation, never
 * copied into a build-time module, so the runtime a package gets is exactly the runtime source beside the generator
 * that wrote it; the decoder is the file the generator's own `#runtime/utf8.ts` import resolves to, so the runtime
 * source and the package it is carried into read one decoder. A file that cannot be read is a defect of the generator's own
 * install. Each directory's files are told apart from its subdirectories by its listing's own entry kinds
 * (readDirectoryEntries), never by a stat of each entry: a listing is a read the toolchain's runner keys by the tree it
 * lists, where a path's status is an observation past every verdict key, which would leave every property of the
 * worker that generated a package uncached.
 */
export const runtimeSources = (
	name: PackageName
): Effect.Effect<Readonly<Record<string, string>>, never, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const root = path.join(import.meta.dirname, "..", "runtime-src")
		/** The keys of the files under the directory `root/above`, `above` being `""` or a key ending in `/`. */
		const keysUnder = (
			above: string
		): Effect.Effect<ReadonlyArray<string>, PlatformError.PlatformError> =>
			Effect.flatMap(fs.readDirectoryEntries(path.join(root, above)), (entries) =>
				Effect.map(
					Effect.forEach(entries, (entry) => {
						const key = `${above}${entry.name}`
						switch (entry.type) {
							case "Directory":
								return keysUnder(`${key}/`)
							case "File":
								return Effect.succeed([key])
							case "SymbolicLink":
							case "BlockDevice":
							case "CharacterDevice":
							case "FIFO":
							case "Socket":
							case "Unknown":
								return Effect.succeed([])
						}
					}),
					Arr.flatten
				)
			)
		const keys = yield* keysUnder("")
		const decoder: RuntimeFile = {
			file: yield* path.fromFileUrl(new URL(import.meta.resolve("#runtime/utf8.ts"))),
			key: "runtime/utf8.ts"
		}
		const keyed = Arr.sort(
			Arr.append(
				Arr.map(keys, (key): RuntimeFile => ({ file: path.join(root, key), key })),
				decoder
			),
			Order.mapInput(Order.String, (entry: RuntimeFile) => entry.key)
		)
		const keyLead = `"${name}/`
		const contents = yield* Effect.forEach(keyed, ({ file, key }) =>
			Effect.map(
				fs.readFileString(file),
				(content) => [key, Str.replaceAll(sourceKeyLead, keyLead)(content)] as const
			)
		)
		return Record.fromEntries(contents)
	}).pipe(Effect.orDie)
