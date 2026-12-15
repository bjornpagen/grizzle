/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * What desc-canonical.test.ts reads: every description fixture of the repository (`*.desc` under compiler/ and test/),
 * and the fixtures a test reads as a refused input, each with why it must not decode.
=======
 * What desc-canonical.test.ts reads: every description fixture of the repository (`*.desc` under compiler/ and test/,
 * scripts/dev/shared/desc-canonical.ts isDescFixture), every file embedding a description, and the format version.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * What desc-canonical.test.ts reads: every description fixture of the repository (`*.desc` under compiler/ and test/,
 * scripts/dev/shared/desc-canonical.ts isDescFixture), every file embedding a description, and the format version.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * What desc-canonical.test.ts reads: every description fixture of the repository (`*.desc` under compiler/ and test/,
 * scripts/dev/shared/desc-canonical.ts isDescFixture), every file embedding a description, and the format version.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 *
 * A description fixture is a compile input's text, and a reader takes exactly its canonical text
 * (packages/schema/src/wire.ts decodeInput, Grizzle.Desc's decoder alike): members, sets and whitespace in their one
 * form, the current format version, no byte after the value (an editor's trailing newline is one).
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import { regex } from "arkregex"
import { Array as Arr, Effect, Option, String as Str } from "effect"
=======
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { isDescFixture } from "#scripts/dev/shared/desc-canonical.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { isDescFixture } from "#scripts/dev/shared/desc-canonical.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { isDescFixture } from "#scripts/dev/shared/desc-canonical.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	embeddedDescriptions,
	formatVersionOf,
	isSearched,
	searchedRoots
} from "#scripts/dev/shared/desc-embeds.ts"
import { directoryEntries, fileText, repoRoot } from "#test/support/files.ts"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** A description fixture: a `.desc` file of compiler/ or test/, outside a build directory. */
const isDescFixture = (file: string): boolean =>
	regex("\\.desc$").test(file) && !regex("(^|/)(build|node_modules)/").test(file)

=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** The fixtures a test reads as refused inputs: each must not decode, for the reason its test states. */
export const refusedFixtures: ReadonlyMap<string, string> = new Map([
	[
		"compiler/ir/test/stamp/checked-heads-no-clock.desc",
		"StampRun: a v5 insert-only relation that states no clock does not decode (has no member clock)"
	]
])

=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * Every file of the repository that embeds a description stating its own version, whatever its type (a .desc fixture,
 * a request fixture, an Idris test's escaped string), by its path from the repository's root, sorted: the finder every
 * Desc bump's crossing reads (scripts/dev/shared/desc-embeds.ts, by the description's format marker).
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
			Effect.map(fileText(`${repoRoot}${file}`), (text) =>
				Arr.isReadonlyArrayNonEmpty(embeddedDescriptions(text))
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
