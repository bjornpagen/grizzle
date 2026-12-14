import { Array as Arr, Option, String as Str } from "effect"
import type { SchemaModules, WorkspaceFinding } from "#workspace/rules.ts"

/**
 * The schema-module directories (schema-modules): beneath each of the toolchain's `schemaModules`, a grizzle schema
 * module (`*.schema.ts`) may import `./<name>.schema.ts` (preset.ts), so each names a directory holding a schema module
 * of the repository's own (a path git shows), and the preset's globs over it name files. Each finding stands at the
 * directory's line of toolchain.config.ts. No exception excuses it, since it judges the toolchain's own declarations.
 */

/** The 1-based line of toolchain.config.ts that first holds `path` in quotes, else the first. */
const lineOf = (text: string, path: string): number =>
	Option.getOrElse(Arr.findFirstIndex(Str.split("\n")(text), Str.includes(`"${path}"`)), () => 0) +
	1

/** The findings of the declared schema-module directories: one for each that holds no `*.schema.ts` of `files` (the
 * repository's own, repository-relative), at its line of the toolchain's text. */
export const schemaModuleFindings = (
	input: Readonly<{
		root: string
		files: ReadonlyArray<string>
		toolchain: Readonly<{ path: string; text: string; directories: SchemaModules }>
	}>
): ReadonlyArray<WorkspaceFinding<"schema-modules">> => {
	const { root, files, toolchain } = input
	return Arr.flatMap(toolchain.directories, (directory) =>
		Arr.some(
			files,
			(file) => Str.startsWith(`${directory}/`)(file) && Str.endsWith(".schema.ts")(file)
		)
			? []
			: [
					{
						file: `${root}/${toolchain.path}`,
						line: lineOf(toolchain.text, directory),
						column: 1,
						rule: "schema-modules",
						message: `schemaModules names ${directory}, which holds no schema module of the repository, so the schema-module import lifts nothing.`,
						suggestion: `Name a directory holding *.schema.ts files as its path from the root, or drop ${directory}.`
					}
				]
	)
}
