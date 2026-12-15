import { DevtoolFailure, failureFrom } from "@bjornpagen/devtools/devtool"
import { runDevtool } from "@bjornpagen/devtools/run"
import { Array as Arr, Console, Effect, FileSystem, Option, Path } from "effect"
import {
	type Embedded,
	embeddedDescriptions,
	formatVersionOf,
	isBareDescription,
	isSearched,
	searchedRoots
} from "#scripts/dev/shared/desc-embeds.ts"

/**
 * Lists every description the repository embeds (scripts/dev/shared/desc-embeds.ts's finder, by the description's
 * format marker in any file), one `<file>:<line>: v<version>` line each, and fails when one is not at the compiler's
 * format version (Grizzle.Desc.Ast's formatVersion):
 *
 *   node scripts/dev/desc-embeds.ts            every embedded description not at the current version; fails if any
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
				onSuccess: (text) =>
					[
						Arr.map(embeddedDescriptions(text), (e): Embedded & { file: string } => ({
							file,
							...e
						})),
						isBareDescription(text) ? Option.some(file) : Option.none()
					] as const,
				onFailure: failureFrom(`${file} could not be read`)
			})
		)
	)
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
	if (Arr.isArrayNonEmpty(stale)) {
		return yield* DevtoolFailure.make({
			detail: `${stale.length} embedded descriptions are not at format version ${current}: cross them`
		})
	}
	yield* Console.log(
		`${found.length} embedded descriptions, every one at format version ${current}`
	)
	return 0
})

runDevtool(main)
