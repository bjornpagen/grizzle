import { boolean, finite, type FiniteSpace, subset } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Record, Result, String as Str } from "effect"
import type { WorkspaceFinding } from "#workspace/rules.ts"

/**
 * What the assertion-modules property (assertion-modules.test.ts) draws: a toolchain's assertionModules, any three or
 * fewer of a small repository's paths, its first declared again or not, over a repository of three workspace packages,
 * one nested in another, a file in none of them and a path that names no file, its root a package of its own or not. And the findings the rule's contract gives each.
 */

/** The repository's workspace packages beside the root's, by repository-relative directory: packages/a/vendor/c lies in
 * packages/a. */
const PACKAGES = ["packages/a", "packages/b", "packages/a/vendor/c"] as const

/** What a path is to the contract, by value: a file of a package (the innermost holding it), a file in no package, or no
 * file of the repository. */
type Owner =
	| Readonly<{ kind: "package"; directory: string }>
	| Readonly<{ kind: "no package" }>
	| Readonly<{ kind: "no file" }>

const OWNERS = {
	"packages/a/src/door.ts": { kind: "package", directory: "packages/a" },
	"packages/a/src/other.ts": { kind: "package", directory: "packages/a" },
	"packages/b/src/door.ts": { kind: "package", directory: "packages/b" },
	"packages/a/vendor/c/src/door.ts": { kind: "package", directory: "packages/a/vendor/c" },
	"scripts/tool.ts": { kind: "no package" },
	"packages/a/src/gone.ts": { kind: "no file" }
} as const satisfies Readonly<Record<string, Owner>>

type Path = keyof typeof OWNERS

const PATHS: ReadonlyArray<Path> = Record.keys(OWNERS)

/** The repository's own files: every path but the one that names no file. */
export const FILES: ReadonlyArray<string> = Arr.filter(
	PATHS,
	(path) => OWNERS[path].kind !== "no file"
)

/** A toolchain's assertionModules as written, and whether the repository's root is a workspace package of its own. */
type Declared = Readonly<{ modules: ReadonlyArray<Path>; rootPackage: boolean }>

/** Every declaration of three paths or fewer, its first path declared a second time at its end or not. */
export const declarations = finite((source): Declared => {
	const chosen = source.draw(subset(PATHS, { min: 0, max: 3 }))
	const repeated = source.draw(boolean)
	return {
		modules: Option.match(Arr.head(chosen), {
			onNone: () => chosen,
			onSome: (first) => (repeated ? [...chosen, first] : chosen)
		}),
		rootPackage: source.draw(boolean)
	}
}) satisfies FiniteSpace<Declared>

/** The repository's workspace packages, as the gate names them: the root's own as `.`, where it is one. */
export const packagesOf = (declared: Declared): ReadonlyArray<string> =>
	declared.rootPackage ? [".", ...PACKAGES] : PACKAGES

/** A path's owner in a declaration's repository: a file in no other package is the root's, where the root is one. */
const ownerOf = (declared: Declared, path: Path): Owner => {
	const owner: Owner = OWNERS[path]
	return owner.kind === "no package" && declared.rootPackage
		? { kind: "package", directory: "." }
		: owner
}

/** toolchain.config.ts's text, each declared path on a line of its own from the third. */
export const textOf = (declared: Declared): string =>
	Arr.join(
		[
			"export default toolchain({",
			"\tassertionModules: [",
			...Arr.map(declared.modules, (path) => `\t\t"${path}",`),
			"\t]",
			"})",
			""
		],
		"\n"
	)

/** A finding as the property compares it: its file, line and rule, and which refusal its message states. */
export type Seen = Readonly<{ file: string; line: number; rule: string; refusal: Refusal }>

type Refusal = "no file" | "no package" | "a second module" | "unstated"

/** Which refusal a finding's message states. */
export const seenOf = (finding: WorkspaceFinding): Seen => ({
	file: finding.file,
	line: finding.line,
	rule: finding.rule,
	refusal: Str.includes("is no file of the repository")(finding.message)
		? "no file"
		: Str.includes("lies in no workspace package")(finding.message)
			? "no package"
			: Str.includes("modules of the package")(finding.message)
				? "a second module"
				: "unstated"
})

/** The findings the contract gives a declaration under `/repo`, in its order: one for each path that names no file, one
 * for each file in no package, and one for each module of a package two or more entries name, each at the line of the
 * path's first entry. */
export const expectedOf = (declared: Declared): ReadonlyArray<Seen> =>
	Arr.flatMap(declared.modules, (path): ReadonlyArray<Seen> => {
		const owner = ownerOf(declared, path)
		const at = (refusal: Refusal): ReadonlyArray<Seen> => [
			{
				file: "/repo/toolchain.config.ts",
				line:
					3 +
					Option.getOrElse(
						Arr.findFirstIndex(declared.modules, (other) => other === path),
						() => 0
					),
				rule: "assertion-modules",
				refusal
			}
		]
		switch (owner.kind) {
			case "no file":
				return at("no file")
			case "no package":
				return at("no package")
			case "package":
				return Arr.filter(declared.modules, (other) => {
					const its = ownerOf(declared, other)
					return its.kind === "package" && its.directory === owner.directory
				}).length > 1
					? at("a second module")
					: []
		}
	})

/** What a declaration holds, as the property names its situations. */
type Feature =
	| "no module"
	| "one module per package"
	| "a second module in a package"
	| "a module of a nested package beside its parent's"
	| "the same module twice"
	| "a file in no package"
	| "a module of the root's own package"
	| "a path naming no file"

export const featuresOf = (declared: Declared): ReadonlyArray<Feature> => {
	const packaged = Arr.filterMap(declared.modules, (path) => {
		const owner = ownerOf(declared, path)
		return owner.kind === "package" ? Result.succeed(owner.directory) : Result.failVoid
	})
	const unique = Arr.dedupe(declared.modules)
	return [
		...(Arr.isReadonlyArrayNonEmpty(declared.modules) ? [] : ["no module" as const]),
		...(Arr.isReadonlyArrayNonEmpty(packaged) && Arr.dedupe(packaged).length === packaged.length
			? ["one module per package" as const]
			: []),
		...(Arr.dedupe(packaged).length < packaged.length
			? ["a second module in a package" as const]
			: []),
		...(Arr.contains(packaged, "packages/a") && Arr.contains(packaged, "packages/a/vendor/c")
			? ["a module of a nested package beside its parent's" as const]
			: []),
		...(unique.length < declared.modules.length ? ["the same module twice" as const] : []),
		...(Arr.contains<Path>(declared.modules, "scripts/tool.ts")
			? [
					declared.rootPackage
						? ("a module of the root's own package" as const)
						: ("a file in no package" as const)
				]
			: []),
		...(Arr.contains<Path>(declared.modules, "packages/a/src/gone.ts")
			? ["a path naming no file" as const]
			: [])
	]
}
