/**
 * The preset's lists (src/preset.ts): every file is held to the shared bans whatever lists a project passes, zod among
 * them, and a restriction only adds to what the file is held to.
 *
 * listsHeld searches projects drawn from a grammar of the contract (preset.fixtures.ts): a root's lists, none of them
 * zod; restrictions over directories and files of a small tree, each list stated or not; the library, its readers and
 * the Effect-free code over the same tree; and one file of it. The lists oxlint holds the file to, read from the built
 * configuration as oxlint reads one, must be the shared bans (the banned packages by pattern, so `zod/v3` with `zod`,
 * the relative-import ban, Effect's metrics and the platform's index, Temporal), the root's lists, the environment bans
 * in the library outside its readers, Math.random's in Effect-free code, and the lists of the last restriction naming
 * the file, whole.
 *
 * assertionsLifted exhausts the toolchain's assertion modules, any two files of the tree or fewer, against each file of
 * it: the configuration the preset builds lifts typescript/consistent-type-assertions on a declared module, so it may
 * assert, and holds every other file, one beside a declared module among them, at assertionStyle never, at error.
 *
 * Oracle: the specification, the preset's JSDoc for its lists and restrictions, over the environment's exported lists,
 * and for the toolchain's assertion modules.
 */
import { assert } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	assertionCases,
	assertionFeaturesOf,
	assertionsOf,
	cases,
	configOf,
	expectedAssertionsOf,
	expectedTypeTestHeldOf,
	expectedOf,
	featuresOf,
	resolvedOf,
	typeTestCases,
	typeTestHeldOf
} from "#preset.fixtures.ts"

/** Hold each case's file to exactly the lists the contract gives it. */
export const listsHeld = property.explore(cases, {
	needs: {},
	situations: [
		"a file no restriction names",
		"a restriction's imports on its file",
		"a later restriction's list over an earlier one's",
		"a later restriction of an empty list",
		"a restriction over a directory above the library",
		"a restricted file in the library",
		"a restricted reader",
		"a restricted file in Effect-free code"
	],
	check: (_resources, c) => (drawn) =>
		Effect.sync(() => {
			c.noteAll(featuresOf(drawn))
			assert.deepEqual(resolvedOf(configOf(drawn), drawn.file), expectedOf(drawn))
		}),
	oracle: {
		kind: "specification",
		name: "the preset's stated contract for its lists and restrictions over the environment's exported lists"
	},
	kept: [],
	kills: [
		{
			file: "packages/devtools/src/preset.ts",
			original: "\t\tpatterns: [...lists.patterns, ...Arr.map(banned, bannedImportOf), relative]",
			replacement: "\t\tpatterns: [...lists.patterns, relative]",
			why: "Zod is a project's to ban, as it was: a project whose lists leave it out lets every file import zod; every case fails."
		},
		{
			file: "packages/devtools/src/preset.ts",
			original: `\tgroup: [banned.name, \`\${banned.name}/**\`],`,
			replacement: "\tgroup: [banned.name],",
			why: "The ban names zod's path alone, so `zod/v3` passes it, as it passed alphatest-novus's; every case fails."
		},
		{
			file: "packages/devtools/src/preset.ts",
			original: "\t\t\t\t\t\t\t...project.restrictedImports.paths,",
			replacement: "",
			why: "A block's imports drop the root's paths, as alphatest-novus's narrower list dropped its zod ban; the cases with root paths fail."
		},
		{
			file: "packages/devtools/src/preset.ts",
			original: "\t\t\t\tArr.flatMap([{ areas, region: PLAIN }, ...places], (place) =>",
			replacement: "\t\t\t\tArr.flatMap([{ areas, region: PLAIN }], (place) =>",
			why: "A restriction over the library drops the environment bans on the files it names, and over Effect-free code Math.random's; the restricted files in the library and in Effect-free code fail."
		}
	]
})

/** Lift the assertion rule on the toolchain's assertion modules and on no other file. */
export const assertionsLifted = property.exhaust(assertionCases, {
	box: "the toolchain's assertion modules, any two files of the tree or fewer, against each file of the tree",
	needs: {},
	situations: [
		"a declared module",
		"an undeclared file beside a declared module",
		"no declared module"
	],
	check: (_resources, c) => (drawn) =>
		Effect.sync(() => {
			c.noteAll(assertionFeaturesOf(drawn))
			assert.equal(assertionsOf(drawn), expectedAssertionsOf(drawn))
		}),
	oracle: {
		kind: "specification",
		name: "the preset's stated contract for the toolchain's assertion modules"
	},
	kept: [],
	kills: [
		{
			file: "packages/devtools/src/preset.ts",
			original: '\t\t\t\t\t...block(toolchain.assertionModules, { [ASSERTION_RULE]: "off" })\n',
			replacement: "",
			why: "No file may assert, the declared modules with the rest, so a package's one door (grizzle's claim.ts rowOf) is refused; the declared cases fail."
		},
		{
			file: "packages/devtools/src/preset.ts",
			original: '\t\t\t\t\t...block(toolchain.assertionModules, { [ASSERTION_RULE]: "off" })\n',
			replacement: '\t\t\t\t\t...block(["**"], { [ASSERTION_RULE]: "off" })\n',
			why: "Every file may assert once any is lifted, as a block lifting the rule by a glob would; the undeclared cases fail."
		}
	]
})

/** Lift the rules that read an error-typed value as `any` on type tests (`*.types.ts`) and on no other file. */
export const typeTestsLifted = property.exhaust(typeTestCases, {
	box: "each rule a type test is not held to, against two type tests, a types.ts module, a type test's TSX twin, a test and a product module",
	needs: {},
	situations: [],
	check: () => (drawn) =>
		Effect.sync(() => {
			assert.equal(typeTestHeldOf(drawn), expectedTypeTestHeldOf(drawn))
		}),
	oracle: {
		kind: "specification",
		name: "the preset's stated contract for type tests (TYPE_TEST_LIFTED over TYPE_TESTS)"
	},
	kept: [],
	kills: [
		{
			file: "packages/devtools/src/preset.ts",
			original: "\t\t\t\t\t...block(TYPE_TESTS, TYPE_TEST_LIFTED),\n",
			replacement: "",
			why: "A type test is held to the unsafe reads, so its @ts-expect-error lines, which write the error type on purpose, are refused; the type-test cases fail."
		},
		{
			file: "packages/devtools/src/preset.ts",
			original: "\t\t\t\t\t...block(TYPE_TESTS, TYPE_TEST_LIFTED),\n",
			replacement: "\t\t\t\t\t...block([...TEST_SCOPE], TYPE_TEST_LIFTED),\n",
			why: "Every test module may read an error-typed value as any, as lifting the rules over test scope would; the test case fails."
		}
	]
})
