/**
 * What the properties of check.test.ts read: the golden package's inputs laid out under a root as a caller would keep
 * them, a generation of them as `generate` runs it (file URLs of the real paths, as main.ts names a document), and the
 * faults an output directory can carry against a fresh generation.
 */

import { defined } from "@bjornpagen/testing/assert"
import { element, type FiniteSpace, finite, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, FileSystem, Order, Path, Stream, String as Str } from "effect"
import { checkGeneration, generate } from "#generate.ts"
import { entryAlone } from "#load/document-set.ts"
import { fixedDocumentUri, isDocumentUri } from "#model/brands.ts"
import { writeFiles } from "#write/index.ts"
import type { CheckDifference, WriteRefused } from "#write/index.ts"
import { manifestFileName } from "#write/manifest.ts"

/**
 * Where a caller keeps the spec, the author config and the output directory, each relative to one root: the config
 * beside the spec or in a directory of its own, the output beside them or nested deeper; and how the spec is read, from
 * its file or from standard input (`generate -`, whose entry is `stdin:`), the config a file either way.
 */
type Layout = Readonly<{ spec: string; config: string; out: string; read: "file" | "stdin" }>

const LAYOUTS: Arr.NonEmptyReadonlyArray<Layout> = [
	{ spec: "openapi.json", config: "author-config.json", out: "out", read: "file" },
	{
		spec: "spec/openapi.json",
		config: "config/author-config.json",
		out: "generated/cli",
		read: "file"
	},
	{ spec: "api/v1/openapi.json", config: "author-config.json", out: "packages/cli", read: "file" },
	{ spec: "openapi.json", config: "config/author-config.json", out: "out", read: "stdin" }
]

/** The entry and source of a spec as a layout reads it: its file by its file URL, or standard input as `stdin:`. */
const specInput = (layout: Layout, spec: string, text: string) =>
	layout.read === "file"
		? Effect.map(documentOf(spec), (document) => ({
				document,
				source: { _tag: "File" as const, path: spec }
			}))
		: Effect.succeed({
				document: fixedDocumentUri("stdin:"),
				source: { _tag: "Stream" as const, stream: Stream.make(new TextEncoder().encode(text)) }
			})

/** Every layout once. */
export const layouts: FiniteSpace<Layout> = finite((source) => source.draw(element(LAYOUTS)))

/** The golden package's spec and author config, as text. */
const goldenTexts = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const golden = path.join(import.meta.dirname, "../fixtures/golden/users-update")
	return {
		spec: yield* fs.readFileString(path.join(golden, "openapi.json")),
		config: yield* fs.readFileString(path.join(golden, "author-config.json"))
	}
})

/** A file URL of an absolute path, as main.ts names a document: its retrieval URI. */
const documentOf = (absolute: string) =>
	Path.Path.pipe(
		Effect.flatMap((path) => path.toFileUrl(absolute)),
		Effect.map((url) =>
			defined(isDocumentUri(url.href) ? url.href : undefined, "a file URL is a URI")
		)
	)

/** The inputs of one generation under `root`: the golden texts written where the layout puts them. */
const inputsUnder = (root: string, layout: Layout) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const texts = yield* goldenTexts
		const spec = path.join(root, layout.spec)
		const config = path.join(root, layout.config)
		yield* fs.makeDirectory(path.dirname(spec), { recursive: true })
		yield* fs.makeDirectory(path.dirname(config), { recursive: true })
		yield* fs.makeDirectory(path.dirname(path.join(root, layout.out)), { recursive: true })
		yield* fs.writeFileString(spec, texts.spec)
		yield* fs.writeFileString(config, texts.config)
		const input = {
			...(yield* specInput(layout, spec, texts.spec)),
			documents: entryAlone,
			outDir: path.join(root, layout.out),
			strict: false
		}
		return { input, config: { document: yield* documentOf(config), path: config } }
	})

/** Every file of a directory, by its path relative to it, in path order, with its text. */
const filesOf = (dir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const entries = yield* fs.readDirectory(dir, { recursive: true })
		const files = yield* Effect.filter(entries, (entry) =>
			Effect.map(fs.stat(path.join(dir, entry)), (info) => info.type === "File")
		)
		return yield* Effect.forEach(Arr.sort(files, Order.String), (file) =>
			Effect.map(fs.readFileString(path.join(dir, file)), (text) => [file, text] as const)
		)
	})

/** A generation under `root` in `layout`: every file it wrote, and the root's own absolute path. */
export const generatedUnder = (root: string, layout: Layout) =>
	Effect.gen(function* () {
		const { input, config } = yield* inputsUnder(root, layout)
		yield* generate(input, config)
		return yield* filesOf(input.outDir)
	})

/** Whether a text names a host path of `root`, as a path or inside a file URL. */
export const namesRoot = (text: string, root: string): boolean => Str.includes(root)(text)

/** A fault an output directory carries against a fresh generation, at one of its files where it names one. */
type Fault =
	| Readonly<{ kind: "none" }>
	| Readonly<{ kind: "edited" | "missing" | "symlinked"; at: number }>
	| Readonly<{ kind: "extra" }>
	| Readonly<{ kind: "outside" }>

/** Every fault, at each of the first eight files a generation writes, the manifest counted among them. */
export const faults: FiniteSpace<Fault> = finite((source) => {
	const kind = source.draw(
		element(["none", "edited", "missing", "symlinked", "extra", "outside"] as const)
	)
	switch (kind) {
		case "none":
		case "extra":
		case "outside":
			return { kind }
		case "edited":
		case "missing":
		case "symlinked":
			return { kind, at: source.draw(int(0, 7)) }
	}
})

/**
 * What a check of an output directory comes to: the differences it names, or the refusal a write there would meet,
 * by its reason and the path it names.
 */
type Checked =
	| Readonly<{ kind: "differences"; differences: readonly CheckDifference[] }>
	| Readonly<{ kind: "refused"; reason: WriteRefused["reason"]["_tag"]; subject: string }>

/** A path a stale manifest lists outside the output directory, beside it under the root, where a file stands. */
const OUTSIDE = "../outside.txt"

/** The name of an extra file a stale generation left: listed by the manifest, written by no fresh one. */
const STALE = "api/stale.ts"

/** The situation a fault reaches, by its kind and, for a faulted file, whether it is the manifest. */
export type CheckFeature =
	| "a fresh generation passes"
	| "an extra file the manifest lists"
	| "a manifest path outside the output directory"
	| "a generated file edited"
	| "a generated file missing"
	| "a generated file symlinked"
	| "the manifest edited"
	| "the manifest missing"
	| "the manifest symlinked"

/** What a fault leaves an output directory carrying against a fresh generation, and the situation it reaches. */
type Faulted = Readonly<{ expected: Checked; feature: CheckFeature }>

const differences = (found: readonly CheckDifference[]): Checked => ({
	kind: "differences",
	differences: found
})

/** One file a fault names, and the situation it reaches. */
const faulted = (
	written: readonly string[],
	at: number,
	kind: "edited" | "missing" | "symlinked"
) => {
	const file = defined(written[at % written.length], "the generation wrote a file there")
	const feature: CheckFeature =
		file === manifestFileName ? `the manifest ${kind}` : `a generated file ${kind}`
	return { file, feature }
}

/**
 * An output directory generated fresh, then given `fault`: what `checkGeneration` finds there, what the fault leaves
 * (the faulted file named; for an extra file, the manifest edited and the extra file it lists; nothing for none), and
 * the situation reached.
 */
export const checkedAfter = (root: string, fault: Fault) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const { input, config } = yield* inputsUnder(root, Arr.headNonEmpty(LAYOUTS))
		const result = yield* generate(input, config)
		const written = [manifestFileName, ...result.files]
		const left = () => {
			switch (fault.kind) {
				case "none":
					return Effect.succeed<Faulted>({
						expected: differences([]),
						feature: "a fresh generation passes"
					})
				case "edited": {
					const { file, feature } = faulted(written, fault.at, "edited")
					return Effect.as(
						fs.writeFileString(path.join(input.outDir, file), "edited\n", { flag: "a" }),
						{
							expected: differences([{ kind: "edited", path: file }]),
							feature
						} satisfies Faulted
					)
				}
				case "missing": {
					const { file, feature } = faulted(written, fault.at, "missing")
					return Effect.as(fs.remove(path.join(input.outDir, file)), {
						expected: differences([{ kind: "missing", path: file }]),
						feature
					} satisfies Faulted)
				}
				case "symlinked": {
					const { file, feature } = faulted(written, fault.at, "symlinked")
					const target = path.join(input.outDir, file)
					const moved = path.join(root, "moved-aside")
					return fs.rename(target, moved).pipe(
						Effect.andThen(fs.symlink(moved, target)),
						Effect.as({
							expected: { kind: "refused", reason: "Symlink", subject: file },
							feature
						} satisfies Faulted)
					)
				}
				case "outside": {
					const listed = path.join(input.outDir, manifestFileName)
					return Effect.gen(function* () {
						const text = yield* fs.readFileString(listed)
						yield* fs.writeFileString(path.join(input.outDir, OUTSIDE), "outside\n")
						yield* fs.writeFileString(
							listed,
							Str.replace(
								'"files": [',
								`"files": [{"path": "${OUTSIDE}", "sha256": "${Str.repeat(64)("0")}", "size": 0}, `
							)(text)
						)
						return {
							expected: differences([{ kind: "edited", path: manifestFileName }]),
							feature: "a manifest path outside the output directory"
						} satisfies Faulted
					})
				}
				case "extra":
					return Effect.flatMap(
						Effect.forEach(result.files, (file) =>
							Effect.map(fs.readFileString(path.join(input.outDir, file)), (content) => ({
								content,
								path: file
							}))
						),
						(kept) =>
							Effect.as(
								writeFiles(input.outDir, [...kept, { content: "export {}\n", path: STALE }]),
								{
									expected: differences([
										{ kind: "edited", path: manifestFileName },
										{ kind: "extra", path: STALE }
									]),
									feature: "an extra file the manifest lists"
								} satisfies Faulted
							)
					)
			}
		}
		const { expected, feature } = yield* left()
		const found = yield* checkGeneration(input, config).pipe(
			Effect.map(differences),
			Effect.catchTag("WriteRefused", (refusal) =>
				Effect.succeed<Checked>({
					kind: "refused",
					reason: refusal.reason._tag,
					subject: refusal.subject
				})
			)
		)
		return { expected, feature, found }
	})
