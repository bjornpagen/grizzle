import { Array as Arr, Option, Order, String as Str } from "effect"
import type { AssertionModules, WorkspaceFinding } from "#workspace/rules.ts"

/**
 * The assertion modules (assertion-modules): the toolchain's `assertionModules` lift typescript/consistent-type-assertions
 * on the files they name and on no other (preset.ts), so each names one file of the repository's own (a path git shows),
 * that file lies in a workspace package (the innermost package whose directory holds it), and no package holds two: a
 * package's assertions live in one module, its one door, and every other file of it is held to assertionStyle never.
 * Each finding stands at the path's line of toolchain.config.ts; a package that holds two or more declared modules (each
 * a file, a path naming none counting for no package) has every one of them refused, none chosen over another. No exception excuses it, since it judges the toolchain's own
 * declarations.
 */

/** The innermost workspace package, by its repository-relative directory (`.` the root's own, which holds every file),
 * whose directory holds `file`; none where no package does. */
const packageOf = (packages: ReadonlyArray<string>, file: string): Option.Option<string> =>
	Arr.last(
		Arr.sort(
			Arr.filter(
				packages,
				(directory) => directory === "." || Str.startsWith(`${directory}/`)(file)
			),
			Order.mapInput(Order.Number, Str.length)
		)
	)

/** The 1-based line of toolchain.config.ts that first holds `path` in quotes, else the first. */
const lineOf = (text: string, path: string): number =>
	Option.getOrElse(Arr.findFirstIndex(Str.split("\n")(text), Str.includes(`"${path}"`)), () => 0) +
	1

/**
 * The findings of the declared assertion modules: one for each path that names no file of `files` (the repository's
 * own, repository-relative), one for each file in no package of `packages` (repository-relative directories), and one
 * for each module of a package that two or more name, each at its line of the toolchain's text.
 */
export const assertionModuleFindings = (
	input: Readonly<{
		root: string
		files: ReadonlyArray<string>
		packages: ReadonlyArray<string>
		toolchain: Readonly<{ path: string; text: string; modules: AssertionModules }>
	}>
): ReadonlyArray<WorkspaceFinding<"assertion-modules">> => {
	const { root, files, packages, toolchain } = input
	const at = (
		path: string,
		message: string,
		suggestion: string
	): WorkspaceFinding<"assertion-modules"> => ({
		file: `${root}/${toolchain.path}`,
		line: lineOf(toolchain.text, path),
		column: 1,
		rule: "assertion-modules",
		message,
		suggestion
	})
	const owners = Arr.map(toolchain.modules, (path) => ({
		path,
		owner: Arr.contains(files, path) ? packageOf(packages, path) : Option.none()
	}))
	return Arr.flatMap(owners, ({ path, owner }) => {
		if (!Arr.contains(files, path)) {
			return [
				at(
					path,
					`assertionModules names ${path}, which is no file of the repository, so the assertion rule is lifted on nothing.`,
					`Name the package's one assertion module as its path from the root, or drop ${path}.`
				)
			]
		}
		return Option.match(owner, {
			onNone: () => [
				at(
					path,
					`assertionModules names ${path}, which lies in no workspace package: an assertion module is its package's one door.`,
					`Move the assertions into a module of the package that uses them, or drop ${path}.`
				)
			],
			onSome: (directory) => {
				const count = Arr.length(
					Arr.filter(owners, (other) => Option.contains(other.owner, directory))
				)
				return count > 1
					? [
							at(
								path,
								`assertionModules names ${String(count)} modules of the package ${directory}: a package's assertions live in one module.`,
								`Keep one assertion module for ${directory} and move every assertion of the others into it.`
							)
						]
					: []
			}
		})
	})
}
