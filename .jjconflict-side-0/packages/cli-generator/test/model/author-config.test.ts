/**
 * The author config's reader (design 4.8, D-AD11): a config of every documented key, each one a config may leave out
 * present or not, reads to itself, each absent key decoded to what its absence means, its `security`'s credentials
 * apart from `add`; a config with faults planted in its members (a bin name missing, off its pattern or no string; a
 * package name npm refuses; a package version off semver 2.0.0 or missing; the tsconfig missing, with a key it does
 * not define or an empty `extends`; an unknown key at any depth; an accepted origin that is no origin, or an http one
 * the config does not allow; a commands module outside the package; a wrongly typed value; a naming override's field
 * pointer, field flag or alias entry; a non-standard switch; a root that is no object) is refused with exactly one
 * CFG-1 document refusal per fault, at the fault's own pointer, in pointer order, each echoing no value it refuses and
 * hinting nothing.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	actualOf,
	configSpace,
	expectedOf,
	type Feature,
	featuresOf
} from "#test/model/author-config.fixtures.ts"

/**
 * A drawn config reads to itself, or is refused exactly as its planted faults say. Its budget replaces 31 example
 * cases (author-config 21, author-config-aliases 5, author-config-non-standard 5): 31 independent cases, and up to 32
 * steered while one of its 19 situations is unreached, each reached by its own aimed arm.
 */
export const authorConfig = property.explore(configSpace, {
	needs: {},
	situations: [
		"a valid config",
		"a missing bin name",
		"an invalid bin name",
		"an unsafe commands module",
		"an invalid origin",
		"an insecure origin",
		"an unknown key",
		"a missing key",
		"an invalid package name",
		"an invalid version",
		"an invalid value",
		"an empty base",
		"an invalid field pointer",
		"an invalid field flag",
		"an alias refused",
		"a key escaped in its pointer",
		"a value at the root that is no object",
		"several refusals in pointer order"
	],
	check: (_, k: Case<Feature>) => (c) =>
		Effect.gen(function* () {
			k.noteAll(featuresOf(c))
			const actual = yield* actualOf(c)
			assert.deepEqual(actual, expectedOf(c))
		}),
	oracle: {
		kind: "specification",
		name: "the config itself, its security's credentials apart from add, or one CFG-1 document refusal per planted fault at its pointer, in pointer order"
	},
	kept: [],
	budget: { floor: 8, steered: 32 },
	kills: [
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: 'part !== "" && part !== "." && part !== ".."',
			replacement: "false",
			why: "A commands module's segments are never plain, so every commands module is refused as unsafe; the property fails (CATCH's evidence, mutant 84169df5f6)."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: 'Arr.every(Str.split(group, "."), Str.isNonEmpty)',
			replacement: "false",
			why: "A dotted alias group is never admitted, so a config whose alias names a group as a string is refused; the property fails (CATCH's evidence, mutant 851028c2ce)."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: "sortDiagnostics([context.document], diagnostics)",
			replacement: "diagnostics",
			why: "The refusals are not ordered by pointer, so several refusals come in the order the reader meets them; the property fails (CATCH's evidence, mutant 161e92aabd)."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: 'case "AdditionalProperties":\n\t\t\treturn Effect.succeed("unknown-key")',
			replacement:
				'case "AdditionalProperties":\n\t\t\treturn Effect.succeed("invalid-field-pointer")',
			why: "A key no object of the config declares is refused as a field pointer off its pattern, so an unknown key is refused under the wrong rule; the property fails (CATCH's evidence, mutant 19223c25f8)."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: 'keyWhere(Str.isNonEmpty, "unknown-key"),\n\t\t\t\tcredentialVariable',
			replacement: 'keyWhere((name) => name === "add", "unknown-key"),\n\t\t\t\tcredentialVariable',
			why: "A security scheme's name is admitted only when it is `add`, so a config naming a scheme's environment variable is refused; the property fails (CATCH's evidence, mutant 7195dc3ec1)."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: 'reason: because("missing-bin-name")',
			replacement: 'reason: because("invalid-bin-name")',
			why: "A missing bin name is refused as an invalid one; the property fails (CATCH's evidence, mutant 949f80d319)."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: "pointer: formatPointer(Arr.map(issue.path, String))",
			replacement: "pointer: formatPointer(Arr.map(Arr.takeRight(issue.path, 1), String))",
			why: "A refusal keeps only the last token of its place, so a refusal under package, naming or nonStandard points at the wrong place; the property fails (CATCH's evidence, mutant e1304fd8c3)."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: "onSome: Effect.succeed\n\t\t\t\t}",
			replacement: 'onSome: () => Effect.succeed("invalid-bin-name")\n\t\t\t\t}',
			why: "Every refusal a reader words is named for the bin name, so a refusal of a version, a flag or a commands module is named for the bin name; the property fails (CATCH's evidence, mutant ac1ffde917)."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: 'if (parsed.protocol === "http:" && !allowInsecure) {',
			replacement: "if (false) {",
			why: "An http origin is admitted though the config does not allow insecure origins, so a credential may be sent in the clear to it; the property fails."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: 'parsed.pathname === "/" &&',
			replacement: "",
			why: "An accepted origin with a path is admitted as its origin, so the config binds more than it names; the property fails."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: 'tsconfig: member(object, "tsconfig", tsconfig)',
			replacement: 'tsconfig: Result.succeed({ extends: "../tsconfig.json" })',
			why: "The tsconfig is never read, so a config without one is admitted and every config's base is ../tsconfig.json, whatever it names; the property fails."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: 'extends: member(object, "extends", nonEmptyText)',
			replacement: 'extends: member(object, "extends", string)',
			why: "An empty extends is admitted, so a config naming no base reads to a package that extends nothing; the property fails."
		},
		{
			file: "packages/cli-generator/src/model/author-config.ts",
			original: "value.length <= packageNameLimit && packageNamePattern.test(value)",
			replacement: "value.length > 0",
			why: "Any package name is admitted, so one with a quote breaks every service key's literal in the generated runtime and one with a capital or a space names a package npm refuses; the property fails."
		}
	]
})
