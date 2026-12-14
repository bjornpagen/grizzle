/**
 * What desc-canonical.test.ts reads: every description fixture of the repository (`*.desc` under compiler/ and test/),
 * and the fixtures a test reads as a refused input, each with why it must not decode.
 *
 * A description fixture is a compile input's text, and a reader takes exactly its canonical text
 * (packages/schema/src/wire.ts decodeInput, Grizzle.Desc's decoder alike): members, sets and whitespace in their one
 * form, the current format version, no byte after the value (an editor's trailing newline is one).
 */
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import { directoryEntries, fileText, repoRoot } from "#test/support/files.ts"

/** A description fixture: a `.desc` file of compiler/ or test/, outside a build directory. */
const isDescFixture = (file: string): boolean =>
	regex("\\.desc$").test(file) && !regex("(^|/)(build|node_modules)/").test(file)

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

/** The fixtures a test reads as refused inputs: each must not decode, for the reason its test states. */
export const refusedFixtures: ReadonlyMap<string, string> = new Map([
	[
		"compiler/ir/test/stamp/checked-heads-no-clock.desc",
		"StampRun: a v5 insert-only relation that states no clock does not decode (has no member clock)"
	]
])

/** An Idris source of the compiler, outside a build directory. */
const isIdrisSource = (file: string): boolean =>
	regex("\\.idr$").test(file) && !regex("(^|/)(build|node_modules)/").test(file)

/**
 * Every Idris source of compiler/ that states a description inline (a test's compile input written as an Idris string,
 * `\"format\":\"grizzle.desc\"` escaped in it), by its path from the repository's root, sorted. A Desc bump crosses
 * these with the .desc fixtures; one it leaves behind no longer decodes, and its test fails as an unrelated red.
 */
export const inlineDescItems: ReadonlyArray<string> = await Effect.flatMap(
	directoryEntries(`${repoRoot}compiler`),
	(entries) =>
		Effect.filter(
			Arr.sort(
				Arr.filter(
					Arr.map(entries, (e) => `compiler/${e}`),
					isIdrisSource
				),
				Str.Order
			),
			(file) =>
				Effect.map(fileText(`${repoRoot}${file}`), Str.includes('\\"format\\":\\"grizzle.desc\\"'))
		)
).pipe(Effect.runPromise)

/** The format version the compiler reads (Grizzle.Desc.Ast's formatVersion). */
export const formatVersion: number = await Effect.map(
	fileText(`${repoRoot}compiler/core/src/Grizzle/Desc/Ast.idr`),
	(text) => Number(regex("\\nformatVersion = (\\d+)\\n").exec(text)?.[1] ?? Number.NaN)
).pipe(Effect.runPromise)

/** Each version an inline description of an Idris source states: its `\"version\":N}`, the compile input's last member. */
export const inlineVersions = (text: string): ReadonlyArray<number> =>
	Arr.map(Array.from(text.matchAll(/\\"version\\":(\d+)\}/g)), (m) => Number(m[1]))
