import { DevtoolFailure, failureFrom } from "@bjornpagen/devtools/devtool"
import { runDevtool } from "@bjornpagen/devtools/run"
import { Array as Arr, Console, Effect, FileSystem, Option, Path } from "effect"
import { canonicalFault, isDescFixture } from "#scripts/dev/shared/desc-canonical.ts"
import {
	type Embedded,
	embeddedDescriptions,
	formatVersionOf,
	isBareDescription,
	isSearched,
	searchedRoots
} from "#scripts/dev/shared/desc-embeds.ts"

/** A file the search read: its path from the root and its text. */
type Read = Readonly<{ file: string; text: string }>

/**
 * Lists every description the repository embeds (scripts/dev/shared/desc-embeds.ts's finder, by the description's
 * format marker in any file), one `<file>:<line>: v<version>` line each, and fails when one is not at the compiler's
 * format version (Grizzle.Desc.Ast's formatVersion), or when a `.desc` fixture is not its own canonical text
 * (scripts/dev/shared/desc-canonical.ts, the check desc-canonical.test.ts holds; push-next's fixtures-check runs this):
 *
 *   node scripts/dev/desc-embeds.ts            every embedded description not at the current version and every .desc
 *                                              fixture out of its canonical text; fails if any
 *   node scripts/dev/desc-embeds.ts <version>  the files holding a description at <version>, one path a line
 *
 * A Desc bump's crossing reads the second form for the version it crosses from, so it carries every file that holds
 * one, whatever the file's type; the first form is what desc-canonical.test.ts holds.
 */
const main = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const args = yield* Effect.sync((): ReadonlyArray<string> => process.argv.slice(2))
	const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..")
	const ast = yield* fs
		.readFileString(path.join(root, "compiler/core/src/Grizzle/Desc/Ast.idr"))
		.pipe(Effect.mapError(failureFrom("Grizzle.Desc.Ast could not be read")))
	const current = yield* Option.match(formatVersionOf(ast), {
		onNone: () => DevtoolFailure.make({ detail: "Grizzle.Desc.Ast states no formatVersion" }),
		onSome: Effect.succeed
	})
	const listed = yield* Effect.forEach(searchedRoots, (r) =>
		fs.readDirectory(path.join(root, r), { recursive: true }).pipe(
			Effect.mapBoth({
				onSuccess: (entries) =>
					Arr.filter(
						Arr.map(entries, (e) => `${r}/${e}`),
						isSearched
					),
				onFailure: failureFrom(`${r} could not be listed`)
			})
		)
	)
	const read = yield* Effect.forEach(Arr.flatten(listed), (file) =>
		fs.readFileString(path.join(root, file)).pipe(
			Effect.mapBoth({
<<<<<<< 604343eda74f0250f674f39dea033add3077dd84
				onSuccess: (text): Read => ({ file, text }),
=======
				onSuccess: (text) =>
					[
						Arr.map(embeddedDescriptions(text), (e): Embedded & { file: string } => ({
							file,
							...e
						})),
						isBareDescription(text) ? Option.some(file) : Option.none()
					] as const,
>>>>>>> ad2738a4a9e8e693c55fbd3ed19b0cf024515031
				onFailure: failureFrom(`${file} could not be read`)
			})
		)
	)
<<<<<<< 604343eda74f0250f674f39dea033add3077dd84
	const found = Arr.flatMap(read, ({ file, text }) =>
		Arr.map(embeddedDescriptions(text), (e): Embedded & { file: string } => ({ file, ...e }))
	)
=======
	const found = Arr.flatten(Arr.map(read, ([e]) => e))
	const bare = Arr.getSomes(Arr.map(read, ([, b]) => b))
	if (Arr.isArrayNonEmpty(bare)) {
		yield* Effect.forEach(bare, (file) =>
			Console.log(`${file}: a description stating no format version`)
		)
		return yield* DevtoolFailure.make({
			detail: `${bare.length} files hold a description stating no format version: write each beside its format and version (encodeVersionedDesc)`
		})
	}
>>>>>>> ad2738a4a9e8e693c55fbd3ed19b0cf024515031
	const [asked] = args
	if (asked !== undefined) {
		const at = Arr.dedupe(
			Arr.map(
				Arr.filter(found, (e) => e.version === Number(asked)),
				(e) => e.file
			)
		)
		yield* Effect.forEach(at, (f) => Console.log(f))
		return 0
	}
	const stale = Arr.filter(found, (e) => e.version !== current)
	yield* Effect.forEach(stale, (e) => Console.log(`${e.file}:${e.line}: v${e.version}`))
	const faults = Arr.flatMap(
		Arr.filter(read, (r: Read): boolean => isDescFixture(r.file)),
		(r: Read) => Option.toArray(canonicalFault(r.file, r.text))
	)
	yield* Effect.forEach(faults, (f) => Console.log(f))
	if (Arr.isArrayNonEmpty(stale) || Arr.isArrayNonEmpty(faults)) {
		return yield* DevtoolFailure.make({
			detail: `${stale.length} embedded descriptions are not at format version ${current} (cross them), ${faults.length} .desc fixtures are not their canonical text (write them as encodeInput writes them)`
		})
	}
	yield* Console.log(
		`${found.length} embedded descriptions, every one at format version ${current}; every .desc fixture its canonical text`
	)
	return 0
})

runDevtool(main)
