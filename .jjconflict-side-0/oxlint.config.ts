import { type Restriction, standard } from "@bjornpagen/devtools/preset"
import { CASE_LISTS } from "@bjornpagen/testing/oxlint"
import { Array as Arr } from "effect"
import { defineConfig } from "oxlint"
import toolchain from "#toolchain.config.ts"

const { active, lintConfig } = standard(toolchain)

/**
 * The dictionary doors that mint (@bjornpagen/testing/dictionary's dictionary, which import-doors lets no other module
 * import): each holds the vocabularies of the test module beside it that are the domain itself, never cases a person
 * chose: the packages whose sources the optional-members property reads, the documents and headings the references property
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * resolves, and the files, allowances and verbs the retired-names property reads.
 */
const DICTIONARY_MINTS = [
	"test/unit/dev/optional-members.dictionary.ts",
	"test/unit/dev/references.dictionary.ts",
	"test/unit/dev/retired-names.dictionary.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * resolves, the files, allowances and verbs the retired-names property reads, and the compiler modules the string-bound
 * property counts.
 */
const DICTIONARY_MINTS = [
	"test/unit/dev/desc-canonical.dictionary.ts",
	"test/unit/dev/optional-members.dictionary.ts",
	"test/unit/dev/references.dictionary.ts",
	"test/unit/dev/retired-names.dictionary.ts",
	"test/unit/dev/string-bound.dictionary.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
] as const

/** Every dictionary door, by its path from the repository root. */
const DICTIONARY_MINT_FILES = DICTIONARY_MINTS

/** DICTIONARY_MINTS as the package's import map names them. */
const DICTIONARY_MINTS_SPECIFIERS = Arr.map(DICTIONARY_MINTS, (path) => `#${path}` as const)

/**
 * The dictionary doors of test scope (no-case-list): modules whose exported lists are vocabularies the code branches
 * on, never cases a person chose, so a search may draw from a list imported from one. A test module's own vocabularies,
 * minted with the testing library's dictionary(), are in a door beside it, <name>.dictionary.ts (DICTIONARY_MINTS).
 */
const DICTIONARY_DOORS = DICTIONARY_MINTS_SPECIFIERS

/** The dependency-free packages' clock and scheduling ban, one message for every global it names. */
const NO_CLOCK =
	"grizzle-text reads no clock and schedules nothing: a time it needs is an argument."

/** The dependency-free packages' synchrony ban. */
const SYNCHRONOUS = "grizzle-text is synchronous: it returns a value or a Result, never a Promise."

/** The dependency-free packages' randomness ban. */
const NO_RANDOMNESS = "grizzle-text draws no randomness: one input gives one output."

/** The dependency-free packages' I/O ban. */
const NO_IO = "grizzle-text does no I/O: its callers do."

/** The dependency-free packages' environment ban, on the globals beside the preset's environment bans. */
const NO_ENVIRONMENT = "grizzle-text reads no environment: what it needs is an argument."

/**
 * Bytes become text through one decoder (owner, 2026-11-15): a TextDecoder's defaults strip a leading U+FEFF and patch
 * malformed bytes with U+FFFD, so a decoder of a module's own reads another value than the bytes hold.
 */
const TEXT_DECODER = {
	name: "TextDecoder",
	message:
		"Bytes become text through @bjornpagen/grizzle-text/decode alone (utf8Text, utf8Chunks): it refuses bytes that are no UTF-8 and keeps a byte order mark, where a TextDecoder of its own strips a leading U+FEFF and may patch bytes with U+FFFD."
} as const

/** The globals grizzle-text never reads, but the one decoder of bytes into text, which grizzle-text's decode.ts alone builds. */
const TEXT_GLOBALS = [
	{ name: "Date", message: NO_CLOCK },
	{ name: "performance", message: NO_CLOCK },
	{ name: "setTimeout", message: NO_CLOCK },
	{ name: "clearTimeout", message: NO_CLOCK },
	{ name: "setInterval", message: NO_CLOCK },
	{ name: "clearInterval", message: NO_CLOCK },
	{ name: "setImmediate", message: NO_CLOCK },
	{ name: "clearImmediate", message: NO_CLOCK },
	{ name: "queueMicrotask", message: SYNCHRONOUS },
	{ name: "Promise", message: SYNCHRONOUS },
	{ name: "process", message: NO_ENVIRONMENT },
	{ name: "fetch", message: NO_IO },
	{ name: "WebSocket", message: NO_IO },
	{ name: "crypto", message: NO_RANDOMNESS },
	{ name: "navigator", message: NO_ENVIRONMENT }
] as const

/**
 * WellFormedText's one unchecked mint, grizzle-text's decode.ts `proved`, imported by its codec (utf8.ts) alone, which
 * mints the texts it makes; every other module checks a text (isWellFormedText) or reads one a decode or the codec made.
 */
const WELL_FORMED_MINT_DOORS = Arr.map(
	["#text/decode.ts", "@bjornpagen/grizzle-text/decode"],
	(module) => ({
		module,
		guards: { kind: "exports" as const, names: ["proved"] },
		doors: ["packages/text/src/utf8.ts"],
		message:
			"WellFormedText is minted unchecked by grizzle-text's codec (utf8.ts) alone: check a text with isWellFormedText, or take one a decode or the codec made."
	})
)

/** grizzle-text's globals and the decoder's, which every module of grizzle-text is refused but decode.ts. */
const TEXT_AND_DECODER = [...TEXT_GLOBALS, TEXT_DECODER] as const

/** Effect Schema's modules, as the effect barrel exports them. */
const SCHEMA_MODULES = [
	"Schema",
	"SchemaAST",
	"SchemaGetter",
	"SchemaIssue",
	"SchemaParser",
	"SchemaRepresentation",
	"SchemaTransformation"
] as const

/** grizzle parses JSON once and trusts it (owner, 2026-11-04): Effect Schema types values, and never runs in src. */
const NO_RUNTIME_SCHEMA =
	"Effect Schema is for types, never runtime validation (owner, 2026-11-04): JSON grizzle trusts is parsed once at its one door, a foreign value through a narrowing reader of its own, an error is a Data.TaggedError; a Schema used only as a type is `import type`."

/** Effect Schema at run time, from the barrel or a subpath; a type-only import passes. */
const SCHEMA_IMPORTS = {
	path: {
		name: "effect",
		importNames: SCHEMA_MODULES,
		allowTypeImports: true,
		message: NO_RUNTIME_SCHEMA
	},
	pattern: {
		group: [
			"effect/Schema",
			"effect/SchemaAST",
			"effect/SchemaGetter",
			"effect/SchemaIssue",
			"effect/SchemaParser",
			"effect/SchemaRepresentation",
			"effect/SchemaTransformation"
		],
		allowTypeImports: true,
		message: NO_RUNTIME_SCHEMA
	}
} as const

const PLATFORM_SDKS = {
	group: ["@vercel/*", "@aws-sdk/*"],
	message:
		"src loads no platform's SDK: the caller wires AWS's token signer through DbConfig.password."
} as const

/**
 * The library's imports, which every file is held to but the tiers' (test, scripts, the cluster's package) and
 * grizzle-text's, whose restrictions state their own: no Effect Schema at run time and no
 * platform's SDK (zod is the preset's, banned everywhere). The preset holds the shell's src to these and its
 * environment imports together.
 */
const LIBRARY_IMPORTS = {
	paths: [SCHEMA_IMPORTS.path],
	patterns: [PLATFORM_SDKS, SCHEMA_IMPORTS.pattern]
} as const

/**
 * The test tiers, each a directory of test/ run as a tier of its own (test.config.ts, scripts/tiers.sh): a module of
 * one imports its own tier and the shared layer alone, test/support, and no other tier's, so no tier's tests lean on
 * another's. A test directory, test/<tier>/<directory>, reads its own modules
 * and the shared layer's: a module two directories read is shared test code, and lives in test/support (CONTRIBUTING.md,
 * "Test layering").
 */
const TEST_TIERS = ["unit"] as const

/** One pattern of a restriction's imports, as the preset takes them. */
type RestrictedPattern = Restriction["restrictedImports"]["patterns"][number]

/** The imports a module of `own` may not make: another tier's, none of which test/support and the scripts import. */
const tierLayering = (
	own: (typeof TEST_TIERS)[number] | "shared"
): ReadonlyArray<RestrictedPattern> => [
	{
		group: Arr.map(
			Arr.filter(TEST_TIERS, (tier) => tier !== own),
			(tier) => `#test/${tier}/**`
		),
		message:
			'A test tier imports its own tier and the shared layer alone, test/support: a module another tier or test/support reads is shared test code, and moves into test/support (CONTRIBUTING.md, "Test layering").'
	}
]

/** grizzle-text's imports: no Effect at run time, no Node module, no driver and no platform SDK. */
const TEXT_IMPORTS: Restriction["restrictedImports"] = {
	paths: [
		{
			name: "effect",
			allowTypeImports: true,
			message: "grizzle-text loads no Effect at run time: import Effect's types with `import type`."
		},
		SCHEMA_IMPORTS.path
	],
	patterns: [
		SCHEMA_IMPORTS.pattern,
		{
			group: ["effect/*", "@effect/*"],
			allowTypeImports: true,
			message: "grizzle-text loads no Effect at run time: import Effect's types with `import type`."
		},
		{
			group: ["node:*"],
			message: "grizzle-text loads no Node module, so a browser loads all of it."
		},
		{ group: ["pg", "pg/*"], message: NO_IO },
		PLATFORM_SDKS
	]
}

/**
 * grizzle's lists, each on the files it holds, in order: a file several name takes the last one's whole, beside the
 * preset's shared bans and the environment and Effect-free bans of its place. Every file is held to the library's
 * imports and the one decoder of bytes into text; the tiers drop the platform's SDKs, which a test wires as a caller
 * does; grizzle-text, dependency-free and browser-safe, takes no Effect at run time, no Node module, no clock,
 * randomness or I/O; and decode.ts builds the decoder every other module is refused.
 */
const RESTRICTIONS: ReadonlyArray<Restriction> = [
	{
		paths: ["./"],
		restrictedImports: LIBRARY_IMPORTS,
		restrictedGlobals: [TEXT_DECODER],
		restrictedProperties: []
	},
	{
		paths: ["packages/pg/"],
		restrictedImports: { paths: [SCHEMA_IMPORTS.path], patterns: [SCHEMA_IMPORTS.pattern] },
		restrictedGlobals: [TEXT_DECODER],
		restrictedProperties: []
	},
	{
		/** The shared layer and what imports it from outside the tiers: test/support and the scripts import no tier. */
		paths: ["test/support/", "scripts/"],
		restrictedImports: {
			paths: [SCHEMA_IMPORTS.path],
			patterns: [SCHEMA_IMPORTS.pattern, ...tierLayering("shared")]
		},
		restrictedGlobals: [TEXT_DECODER],
		restrictedProperties: []
	},
	...Arr.map(TEST_TIERS, (tier) => ({
		paths: [`test/${tier}/`],
		restrictedImports: {
			paths: [SCHEMA_IMPORTS.path],
			patterns: [SCHEMA_IMPORTS.pattern, ...tierLayering(tier)]
		},
		restrictedGlobals: [TEXT_DECODER],
		restrictedProperties: []
	})),
	{
		paths: ["packages/text/"],
		restrictedImports: TEXT_IMPORTS,
		restrictedGlobals: TEXT_AND_DECODER,
		restrictedProperties: []
	},
	{
		/** The one decoder of bytes into text: it builds the TextDecoder every other module is refused. */
		paths: ["packages/text/src/decode.ts"],
		restrictedImports: TEXT_IMPORTS,
		restrictedGlobals: TEXT_GLOBALS,
		restrictedProperties: []
	}
]

/** The markers of the naming rule's production identifiers, which a test names through the naming door. */
const NAME_MARKERS = [
	"__pk",
	"__fk__",
	"__key__",
	"__check",
	"__ix__",
	"__text_",
	"__norm__",
	"__stats__",
	"__migrations"
] as const

/**
 * A name React's isHookName does not read as a hook's, /^use[A-Z0-9]/: a consumer's React Compiler compiles grizzle's
 * source and refuses a conditional call of anything named like a hook, and grizzle has no hooks. id-match takes no
 * look-ahead, so the pattern spells every other start.
 */
const HOOK_FREE_NAME = "^(?:[^u]|u$|u[^s]|us$|us[^e]|use$|use[^A-Z0-9])"

const ASSERTIONS_MESSAGE =
	"Import assertions from @bjornpagen/testing/assert: its equalities type the expected value by the actual one."

/** grizzle's lists for the shared standard; everything else comes from the dev tools' preset. */
export default defineConfig(
	lintConfig({
		ignorePatterns: [
			"packages/*/types/**",
			"vendor/**",
			"upstream/**",
			"**/*.g.ts",
			"**/*.g.js",
			"**/*.g.d.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			"test/e2e/consumer/*/main.ts"
=======
			"test/e2e/consumer/*/main.ts",
			"test/unit/codemod/fixtures/**"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			"test/e2e/consumer/*/main.ts",
			"test/unit/codemod/fixtures/**"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			"test/e2e/consumer/*/main.ts",
			"test/unit/codemod/fixtures/**"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			"test/e2e/consumer/*/main.ts",
			"test/unit/codemod/fixtures/**"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		],
		restrictedImports: { paths: [], patterns: [] },
		restrictedGlobals: [],
		restrictedProperties: [],
		restrictions: RESTRICTIONS,
		/**
		 * A counting child's first import, which starts its process's call counting before any module whose calls it counts
		 * loads (test/support/kernel/count-child.ts).
		 */
		unassignedImports: ["@bjornpagen/testing/calls-start"],
		environment: {
			/** The runtime's source, which reads no environment: a deployment passes what it needs as configuration. */
			library: ["packages/run/src", "packages/edge/src", "packages/cli/src", "packages/engine/src"],
			readers: ["packages/cli/src/bin.ts"]
		},
		ceremony: ["test/**", "scripts/**", "packages/pg/**"],
		plugin: {
			"bearer-owners": {
				owners: [
					"packages/edge/src/deploy.ts",
					"packages/edge/src/mcp.ts",
					"packages/edge/src/oauth/backend.ts",
					"packages/edge/src/oauth/resource.ts",
					"packages/edge/src/probe.ts",
					"packages/edge/src/sessions.ts",
					"packages/edge/test/edge.fixtures.ts",
					"packages/edge/test/oauth.test.ts"
				]
			},
			"side-effect-free": { modules: [] },
			"import-doors": {
				doors: [
					...WELL_FORMED_MINT_DOORS,
					{
						module: "node:assert",
						guards: { kind: "module" },
						doors: [],
						message: ASSERTIONS_MESSAGE
					},
					{
						module: "node:assert/strict",
						guards: { kind: "module" },
						doors: [],
						message: ASSERTIONS_MESSAGE
					},
					{
						module: "node:util",
						guards: { kind: "exports", names: ["isDeepStrictEqual"] },
						doors: [],
						message: "Use the typed deepEquals of @bjornpagen/testing/assert."
					},
					{
						module: "@bjornpagen/testing/dictionary",
						guards: { kind: "exports", names: ["dictionary"] },
						doors: DICTIONARY_MINT_FILES,
						message:
							"A dictionary is minted in a dictionary door beside its test module, <name>.dictionary.ts, listed in oxlint.config.ts DICTIONARY_MINTS: a vocabulary that is the domain itself, never cases a person chose."
					}
				]
			},
			"brands-sole-mint": { mints: [] },
			"no-raw-sql": { sources: [], writers: [] },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			"no-spread-argument": { tuples: [] },
=======
			"no-spread-argument": {
				tuples: [{ module: "#test/support/arguments.ts", names: ["argumentsOf"] }]
			},
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			"no-spread-argument": {
				tuples: [{ module: "#test/support/arguments.ts", names: ["argumentsOf"] }]
			},
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			"no-spread-argument": {
				tuples: [{ module: "#test/support/arguments.ts", names: ["argumentsOf"] }]
			},
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			"no-case-list": {
				searches: CASE_LISTS.searches,
				generators: CASE_LISTS.generators,
				mints: CASE_LISTS.mints,
				cases: [],
				dictionaries: DICTIONARY_DOORS
			},
			"single-permit-owners": { owners: [] },
			"no-dynamic-imports": {
				allowed: [
					{ file: "packages/cli/src/project.ts", specifier: "grizzle:config" },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					{ file: "packages/cli/src/describe.ts", specifier: "grizzle:schemas" }
=======
					{ file: "packages/cli/src/describe.ts", specifier: "grizzle:schemas" },
					{ file: "packages/cli/src/apply.ts", specifier: "grizzle:admin" },
					{ file: "packages/cli/src/step.ts", specifier: "grizzle:step" }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					{ file: "packages/cli/src/describe.ts", specifier: "grizzle:schemas" },
					{ file: "packages/cli/src/apply.ts", specifier: "grizzle:admin" },
					{ file: "packages/cli/src/step.ts", specifier: "grizzle:step" }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					{ file: "packages/cli/src/describe.ts", specifier: "grizzle:schemas" },
					{ file: "packages/cli/src/apply.ts", specifier: "grizzle:admin" },
					{ file: "packages/cli/src/step.ts", specifier: "grizzle:step" }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					{ file: "packages/cli/src/describe.ts", specifier: "grizzle:schemas" },
					{ file: "packages/cli/src/apply.ts", specifier: "grizzle:admin" },
					{ file: "packages/cli/src/step.ts", specifier: "grizzle:step" }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				]
			},
			"test-no-prose-search": {
				fields: ["capability", "what"],
				textHelpers: ["containsText", "lacksText", "contains", "lacks"],
				searchHelpers: ["contains", "containsText"]
			},
			"test-no-spelled-names": { markers: NAME_MARKERS }
		},
		ownPlugins: [],
		tests: { library: "installed", clockFree: ["test/**"] },
		overrides: [
			{
				/** grizzle-text, which loads no Effect at run time: `import type { T } from "effect"` passes allowTypeImports, but type stripping leaves `import {} from "effect"`, which loads Effect at run time. */
				files: ["packages/text/**"],
				rules: active({ "typescript/no-import-type-side-effects": "error" })
			},
			{
				/** The one decoder of bytes into text reads a fatal decoder's refusal of malformed bytes, a thrown TypeError, the platform's one signal of it. */
				files: ["packages/text/src/decode.ts"],
				rules: active({ "devtools/no-try": "off" })
			},
			{
				/** No declaration of the source a consumer compiles is named like a React hook (HOOK_FREE_NAME). */
				files: ["packages/run/src/**", "packages/edge/src/**"],
				rules: active({
					"eslint/id-match": [
						"error",
						HOOK_FREE_NAME,
						{ properties: true, classFields: true, onlyDeclarations: true }
					]
				})
			},
			{
				/** A package's entry point is its public surface, the modules it re-exports. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				files: ["packages/*/src/index.ts", "packages/cli/src/run.ts", "packages/cli/src/edge.ts"],
				rules: active({ "oxc/no-barrel-file": "off" })
			},
			{
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				files: [
					"packages/*/src/index.ts",
					"packages/cli/src/run.ts",
					"packages/cli/src/edge.ts",
					"packages/cli/src/schema.ts",
					"packages/cli/src/schema-flow.ts",
					"packages/cli/src/sha256.ts"
				],
				rules: active({ "oxc/no-barrel-file": "off" })
			},
			{
				/** `@bjornpagen/grizzle/schema` is the schema package's door in grizzle's umbrella: it re-exports the authoring entry whole. */
				files: ["packages/cli/src/schema.ts"],
				rules: active({ "devtools/grizzle-star-imports": "off" })
			},
			{
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				files: ["test/**"],
				rules: active({
					/** A test's support modules name production identifiers through the naming door too. */
					"devtools/test-no-spelled-names": ["error", { markers: NAME_MARKERS }]
				})
			}
		]
	})
)
