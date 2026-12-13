/**
 * The workspace gate's assertion-modules rule (src/workspace/assertion-modules.ts assertionModuleFindings), exhausted
 * over the declarations its contract tells apart (assertion-modules.fixtures.ts): a toolchain's assertionModules, any
 * three or fewer paths of a repository of three workspace packages (packages/a/vendor/c nested in packages/a), a file
 * in none of them and a path that names no file, its first path declared a second time or not, the root a package of
 * its own (`.`, which holds every file) or not. It must refuse exactly a path
 * that names no file, a file in no package, and every module of a package two or more entries name (the innermost
 * package holding each), each at its first entry's line of toolchain.config.ts, and nothing else: one module of a
 * package, a nested package's beside its parent's among them, passes.
 *
 * Oracle: the specification, the rule's JSDoc, over the repository's owners written by value.
 */
import { assert } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	declarations,
	expectedOf,
	FILES,
	featuresOf,
	packagesOf,
	type Seen,
	seenOf,
	textOf
} from "#workspace/assertion-modules.fixtures.ts"
import { assertionModuleFindings } from "#workspace/assertion-modules.ts"

/** Refuse an assertion module that names no file, lies in no package, or shares its package with another. */
export const oneAssertionModulePerPackage = property.exhaust(declarations, {
	box: "assertionModules of three paths or fewer, the first declared twice or not, over files of three packages, one nested in another, a file in no package and a path naming no file, the root a package or not",
	needs: {},
	situations: [
		"no module",
		"one module per package",
		"a second module in a package",
		"a module of a nested package beside its parent's",
		"the same module twice",
		"a file in no package",
		"a module of the root's own package",
		"a path naming no file"
	],
	check: (_resources, c) => (declared) =>
		Effect.sync(() => {
			c.noteAll(featuresOf(declared))
			assert.deepEqual<ReadonlyArray<Seen>>(
				Arr.map(
					assertionModuleFindings({
						root: "/repo",
						files: FILES,
						packages: packagesOf(declared),
						toolchain: {
							path: "toolchain.config.ts",
							text: textOf(declared),
							modules: declared.modules
						}
					}),
					seenOf
				),
				expectedOf(declared)
			)
		}),
	oracle: { kind: "specification", name: "the assertion-modules rule's stated contract" },
	kept: [],
	kills: [
		{
			file: "packages/devtools/src/workspace/assertion-modules.ts",
			original: "\t\t\t\treturn count > 1\n",
			replacement: "\t\t\t\treturn count > 2\n",
			why: "A package may hold two assertion modules, the second door the ruling refuses (Bjorn, 2026-12-13: one declared assertion module per package); the declarations of two modules in packages/a fail."
		},
		{
			file: "packages/devtools/src/workspace/assertion-modules.ts",
			original: "\tArr.last(\n",
			replacement: "\tArr.head(\n",
			why: "A file is owned by the outermost package holding it, so a nested package's one module counts against its parent's; the declarations of packages/a/vendor/c's module beside one of packages/a's fail."
		},
		{
			file: "packages/devtools/src/workspace/assertion-modules.ts",
			original: '(directory) => directory === "." || Str',
			replacement: "(directory) => Str",
			why: "A repository whose root is its one package can declare no module, every file refused as in no package; the declarations of scripts/tool.ts with the root a package fail."
		},
		{
			file: "packages/devtools/src/workspace/assertion-modules.ts",
			original: "\t\tif (!Arr.contains(files, path)) {\n",
			replacement: "\t\tif (false) {\n",
			why: "A path naming no file passes, lifting the rule on nothing, so a stale entry outlives its module and lifts the rule on whatever file is later written there; the declarations of packages/a/src/gone.ts fail."
		},
		{
			file: "packages/devtools/src/workspace/assertion-modules.ts",
			original: "\t\tline: lineOf(toolchain.text, path),\n",
			replacement: "\t\tline: 1,\n",
			why: "Every finding names toolchain.config.ts's first line, so an editor's jump lands off the entry to fix; every refused declaration fails."
		}
	]
})
