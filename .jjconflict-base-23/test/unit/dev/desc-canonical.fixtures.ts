/**
 * What desc-canonical.test.ts reads: every description fixture of the repository (`*.desc` under compiler/ and test/,
 * scripts/dev/shared/desc-canonical.ts isDescFixture), every file embedding a description, and the format version.
 *
 * A description fixture is a compile input's text, and a reader takes exactly its canonical text
 * (packages/schema/src/wire.ts decodeInput, Grizzle.Desc's decoder alike): members, sets and whitespace in their one
 * form, the current format version, no byte after the value (an editor's trailing newline is one).
 */
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { isDescFixture } from "#scripts/dev/shared/desc-canonical.ts"
import {
	embeddedDescriptions,
	formatVersionOf,
	isBareDescription,
	isSearched,
	searchedRoots
} from "#scripts/dev/shared/desc-embeds.ts"
import { directoryEntries, fileText, repoRoot } from "#test/support/files.ts"

/** Every description fixture of the repository, by its path from the repository's root, sorted. */
export const descFixturesItems: ReadonlyArray<string> = await Effect.map(
	Effect.all([directoryEntries(`${repoRoot}compiler`), directoryEntries(`${repoRoot}test`)]),
	([compiler, test]) =>
		Arr.sort(
			Arr.filter(
				[...Arr.map(compiler, (e) => `compiler/${e}`), ...Arr.map(test, (e) => `test/${e}`)],
				isDescFixture
			),
			Str.Order
		)
).pipe(Effect.runPromise)

/**
 * Every file of the repository that embeds a description, stating its own version or written bare (isBareDescription,
 * which the test refuses), whatever its type (a .desc fixture, a request fixture, an Idris test's escaped string), by
 * its path from the repository's root, sorted: the finder every Desc bump's crossing reads
 * (scripts/dev/shared/desc-embeds.ts, by the description's format marker).
 */
export const embeddingItems: ReadonlyArray<string> = await Effect.flatMap(
	Effect.forEach(searchedRoots, (root) =>
		Effect.map(directoryEntries(`${repoRoot}${root}`), (entries) =>
			Arr.filter(
				Arr.map(entries, (e) => `${root}/${e}`),
				isSearched
			)
		)
	),
	(roots) =>
		Effect.filter(Arr.sort(Arr.flatten(roots), Str.Order), (file) =>
			Effect.map(
				fileText(`${repoRoot}${file}`),
				(text) => Arr.isReadonlyArrayNonEmpty(embeddedDescriptions(text)) || isBareDescription(text)
			)
		)
).pipe(Effect.runPromise)

/** The format version the compiler reads (Grizzle.Desc.Ast's formatVersion). */
export const formatVersion: number = await Effect.gen(function* () {
	const ast = yield* fileText(`${repoRoot}compiler/core/src/Grizzle/Desc/Ast.idr`)
	return yield* Option.match(formatVersionOf(ast), {
		onNone: () => Effect.die("Grizzle.Desc.Ast states no formatVersion"),
		onSome: Effect.succeed
	})
}).pipe(Effect.runPromise)
