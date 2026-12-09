import { Array as Arr, String as Str } from "effect"

/**
 * The README's program, as the tests that hold the README to checked code read it: its three modules, readme.ts, what
 * grizzle compiles, src/installations.ts, the schemas and logins its configuration imports, and readme.app.ts, the
 * application (test/types/examples/documents.ts), each laid out under readmeRoot as a reader's project lays them out,
 * and how a program written outside the repository (a type batch's, a consumer's) names them, by their files.
 */
export const readmeModules = [
	"test/types/examples/fixtures/readme.ts",
	"test/types/examples/fixtures/src/installations.ts",
	"test/types/examples/fixtures/readme.app.ts"
] as const

/** The directory the README's program, and SKILL.md's beside it, stand in: a reader's project root. */
const readmeRoot = "test/types/examples/fixtures"

/** A module under readmeRoot, `module` (repository-relative), at its path in a program outside the repository. */
export const outsidePath = (module: string): string => Str.slice(readmeRoot.length + 1)(module)

/**
 * The text of the module at `module` as a program outside the repository holds it: each module under readmeRoot it
 * names by the repository's # subpath named by its file, from the module's own directory (`./readme.ts` beside it,
 * `../readme.ts` one directory below).
 */
export const outsideTheRepository = (module: string, text: string): string => {
	const depth = Str.split(outsidePath(module), "/").length - 1
	const up =
		depth === 0
			? "./"
			: Arr.join(
					Array.from({ length: depth }, () => "../"),
					""
				)
	return Str.replaceAll(`"#${readmeRoot}/`, `"${up}`)(text)
}
