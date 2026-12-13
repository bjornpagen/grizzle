import { type Restriction, standard } from "@bjornpagen/devtools/preset"
import { CASE_LISTS } from "@bjornpagen/testing/oxlint"
import { Array as Arr } from "effect"
import { defineConfig } from "oxlint"
import toolchain from "#toolchain.config.ts"

const { active, lintConfig } = standard(toolchain)

/**
 * The dictionary doors that mint (@bjornpagen/testing/dictionary's dictionary, which import-doors lets no other module
 * import): each holds the vocabularies of the test module beside it that are the domain itself, never cases a person
 * chose. The bench catalog's gate ids; the texts the grizzle skill documents; the repository's src modules and its
 * packages' entry points; the SQLSTATEs and failure sources a live call's error reads, and the live model's key forms;
 * the scalar namespace's plain descriptors and the ScalarTypes the test fixtures export; the world model's invalid
 * kinds; the registry's native operations and its operations over two sets; the integer carriers; the error reasons the
 * reference names; the declared names the naming door refuses and its alias pairs; the rules of a valid DAG the
 * reference evaluator reads and the fields that tell variant operations apart; and each type-tier box (test/types): the
 * source's own roster of cells a box agreement or a cost gate exhausts (every setting a config reader admits, every
 * kind of a builder, every kind of base a domain is over, every directive the README states, every probe of a scale
 * program, every dimension a cost gate measures).
 */
const DICTIONARY_MINTS = [
	"test/pg/adapter/copy-faults.dictionary.ts",
	"test/pg/adapter/copy-replan.dictionary.ts",
	"test/pg/adapter/copy-stage.dictionary.ts",
	"test/pg/adapter/stage-checks.dictionary.ts",
	"test/types/examples/planned-statements.dictionary.ts",
	"test/types/api/load-session.dictionary.ts",
	"test/types/served/ddl.dictionary.ts",
	"test/types/schema/closed-subset.dictionary.ts",
	"test/types/schema/signatures.dictionary.ts",
	"test/unit/dev/old-names.dictionary.ts",
	"test/unit/dev/optional-members.dictionary.ts",
	"test/unit/core/refusal-texts.dictionary.ts",
	"test/unit/ir/dag-digest.dictionary.ts",
	"test/unit/docs/error-reasons.dictionary.ts",
	"test/types/schema/variant-subset.dictionary.ts",
	"test/types/schema/whole-writes.dictionary.ts",
	"test/pg/served/absent-claims.dictionary.ts",
	"test/pg/served/sealed-claims.dictionary.ts",
	"test/pg/lower-conservative/vocabulary.dictionary.ts",
	"test/pg/scalar/registry.dictionary.ts",
	"test/pg/oracle/mutants/invalid.dictionary.ts",
	"test/types/api/anchor.dictionary.ts",
	"test/types/api/answered.dictionary.ts",
	"test/types/api/mcp-tools.dictionary.ts",
	"test/types/api/builder-returns.dictionary.ts",
	"test/types/api/client-input.dictionary.ts",
	"test/types/api/config.dictionary.ts",
	"test/types/api/config-settings.dictionary.ts",
	"test/types/api/domain-host.dictionary.ts",
	"test/types/api/key-refusals.dictionary.ts",
	"test/types/api/decoder.dictionary.ts",
	"test/types/api/fields.dictionary.ts",
	"test/types/api/handle.dictionary.ts",
	"test/types/api/names.dictionary.ts",
	"test/types/api/law-names.dictionary.ts",
	"test/types/api/command-refusals.dictionary.ts",
	"test/types/api/results.dictionary.ts",
	"test/types/api/surface.dictionary.ts",
	"test/types/api/fetch-websocket.dictionary.ts",
	"test/types/api/untyped.dictionary.ts",
	"test/types/changeset/bind-scope.dictionary.ts",
	"test/types/changeset/budget/members.dictionary.ts",
	"test/types/changeset/changeset-type.dictionary.ts",
	"test/types/changeset/computed-params.dictionary.ts",
	"test/types/changeset/delete-where.dictionary.ts",
	"test/types/changeset/entry-owner.dictionary.ts",
	"test/types/changeset/entry-owner-append.dictionary.ts",
	"test/types/changeset/insert-all-computed.dictionary.ts",
	"test/types/changeset/instants.dictionary.ts",
	"test/types/changeset/preview-law-ids.dictionary.ts",
	"test/types/changeset/preview-rows.dictionary.ts",
	"test/types/schema/stored-kinds.dictionary.ts",
	"test/types/schema/scoped-entries.dictionary.ts",
	"test/types/schema/empty-level.dictionary.ts",
	"test/types/schema/never-exited.dictionary.ts",
	"test/types/schema/transitions.dictionary.ts",
	"test/types/schema/derived-shape.dictionary.ts",
	"test/types/schema/fold-carriers.dictionary.ts",
	"test/types/changeset/nesting.dictionary.ts",
	"test/types/changeset/generic-role.dictionary.ts",
	"test/types/compute/compute.dictionary.ts",
	"test/types/compute/time.dictionary.ts",
	"test/types/compute/calls.dictionary.ts",
	"test/types/compute/bound-arguments.dictionary.ts",
	"test/types/compute/hosted.dictionary.ts",
	"test/types/compute/finite.dictionary.ts",
	"test/types/compute/casts.dictionary.ts",
	"test/types/compute/pattern-param.dictionary.ts",
	"test/types/compute/utf8-bytes.dictionary.ts",
	"test/types/evidence/agreement.dictionary.ts",
	"test/types/evidence/call-keys.dictionary.ts",
	"test/types/evidence/closed-keys.dictionary.ts",
	"test/types/evidence/partition-arms.dictionary.ts",
	"test/types/evidence/explicit.dictionary.ts",
	"test/types/evidence/generated-keys.dictionary.ts",
	"test/types/evidence/total-folds.dictionary.ts",
	"test/types/examples/blocks.dictionary.ts",
	"test/types/examples/examples.dictionary.ts",
	"test/types/examples/generates.dictionary.ts",
	"test/types/examples/budgets.dictionary.ts",
	"test/types/examples/served-bytes.dictionary.ts",
	"test/types/executor/boundary.dictionary.ts",
	"test/types/query/budget/combinators.dictionary.ts",
	"test/types/query/budget/guards.dictionary.ts",
	"test/types/query/budget/invariance.dictionary.ts",
	"test/types/query/budget/keys.dictionary.ts",
	"test/types/query/budget/plain.dictionary.ts",
	"test/types/query/budget/scaling.dictionary.ts",
	"test/types/query/budget/sources.dictionary.ts",
	"test/types/query/budget/unions.dictionary.ts",
	"test/types/query/budget/workloads.dictionary.ts",
	"test/types/query/relation-heading.dictionary.ts",
	"test/types/query/roster-generic.dictionary.ts",
	"test/types/query/roster-in.dictionary.ts",
	"test/types/query/take.dictionary.ts",
	"test/types/query/term-of.dictionary.ts",
	"test/types/query/union-join.dictionary.ts",
	"test/types/query/union-vars.dictionary.ts",
	"test/types/schema/agreement.dictionary.ts",
	"test/types/schema/budget/depth.dictionary.ts",
	"test/types/schema/budget/extension.dictionary.ts",
	"test/types/schema/budget/families.dictionary.ts",
	"test/types/schema/budget/invariance.dictionary.ts",
	"test/types/schema/budget/levels.dictionary.ts",
	"test/types/schema/budget/login-lists.dictionary.ts",
	"test/types/schema/budget/logins.dictionary.ts",
	"test/types/schema/budget/records-fragment.dictionary.ts",
	"test/types/schema/budget/roles.dictionary.ts",
	"test/types/schema/budget/scaling.dictionary.ts",
	"test/types/schema/budget/served-records.dictionary.ts",
	"test/types/schema/generic.dictionary.ts",
	"test/types/schema/generic-base.dictionary.ts",
	"test/types/schema/drawn-types.dictionary.ts",
	"test/types/schema/refining-containment.dictionary.ts",
	"test/types/schema/exact-fields.dictionary.ts",
	"test/types/schema/name-brands.dictionary.ts",
	"test/types/schema/positions.dictionary.ts",
	"test/types/schema/domain-stated.dictionary.ts",
	"test/types/schema/written-positions.dictionary.ts",
	"test/types/schema/fold-digests.dictionary.ts",
	"test/types/skeleton/budget/invariance.dictionary.ts",
	"test/types/text/regex.dictionary.ts",
	"test/unit/bench/harness.dictionary.ts",
	"test/unit/cli/cli.dictionary.ts",
	"test/unit/cli/draft-key.dictionary.ts",
	"test/unit/cli/placing.dictionary.ts",
	"test/unit/cli/renames.dictionary.ts",
	"test/unit/cli/served-types.dictionary.ts",
	"test/unit/cli/skill.dictionary.ts",
	"test/unit/client/document.dictionary.ts",
	"test/unit/http/attest.dictionary.ts",
	"test/unit/http/node-target.dictionary.ts",
	"test/unit/compute/bits.dictionary.ts",
	"test/unit/compute/evaluation.dictionary.ts",
	"test/unit/core/identity.dictionary.ts",
	"test/unit/core/limits.dictionary.ts",
	"test/unit/deps/deps.dictionary.ts",
	"test/unit/dev/references.dictionary.ts",
	"test/unit/live/call-error.dictionary.ts",
	"test/unit/adapter/replication-grant.dictionary.ts",
	"test/unit/live/values.dictionary.ts",
	"test/unit/load/derive-credit.dictionary.ts",
	"test/unit/oracle-runner/reference-faults.dictionary.ts",
	"test/pg/load/derive.dictionary.ts",
	"test/pg/load/plans.dictionary.ts",
	"test/pg/load/credit.dictionary.ts",
	"test/pg/migrate/custom-guard.dictionary.ts",
	"test/pg/migrate/data-step-recheck.dictionary.ts",
	"test/pg/migrate/decoder-again.dictionary.ts",
	"test/pg/migrate/kept-logins.dictionary.ts",
	"test/pg/migrate/branch-routing.dictionary.ts",
	"test/pg/adapter/commit-severed.dictionary.ts",
	"test/pg/migrate/lock-wait.dictionary.ts",
	"test/pg/migrate/sign-in.dictionary.ts",
	"test/pg/migrate/database-access.dictionary.ts",
	"test/pg/fields/nfc-cost.dictionary.ts",
	"test/unit/text/nfc-bound.dictionary.ts",
	"test/unit/physical/membership.dictionary.ts",
	"test/unit/program/describe.dictionary.ts",
	"test/unit/scalar/descriptors.dictionary.ts",
	"test/unit/scalar/lexical.dictionary.ts",
	"test/unit/scalar/registry.dictionary.ts",
	"test/unit/schema/dynamic.dictionary.ts",
	"test/unit/world-model/generate.dictionary.ts",
	"test/unit/codec/bytea.dictionary.ts"
] as const

/**
 * The CLI generator's dictionary doors (packages/cli-generator), by their path in its package, whose import map names
 * them `#test/...`: each beside its test module, as DICTIONARY_MINTS are beside grizzle's.
 */
const GENERATOR_DICTIONARY_MINTS = [
	"test/check/document-set.dictionary.ts",
	"test/check/path-items.dictionary.ts",
	"test/generated/content-parameters.dictionary.ts",
	"test/generated/event-stream.dictionary.ts",
	"test/generated/lazy-root.dictionary.ts",
	"test/generated/object-parameters.dictionary.ts",
	"test/generated/printed-requests.dictionary.ts",
	"test/model/spec-section.dictionary.ts",
	"test/names/alias-cycles.dictionary.ts",
	"test/names/reserved-namespaces.dictionary.ts",
	"test/resolve/document-set.dictionary.ts",
	"test/runtime/sequential-media-parity.dictionary.ts",
	"test/validate/diagnostics.dictionary.ts",
	"test/validate/validate.dictionary.ts",
	"test/write/lock.dictionary.ts",
	"test/write/manifest.dictionary.ts"
] as const

/** Every dictionary door, by its path from the repository root: grizzle's and the CLI generator's. */
const DICTIONARY_MINT_FILES = [
	...DICTIONARY_MINTS,
	...Arr.map(GENERATOR_DICTIONARY_MINTS, (path) => `packages/cli-generator/${path}` as const)
] as const

/** DICTIONARY_MINTS as the package's import map names them. */
const DICTIONARY_MINTS_SPECIFIERS = Arr.map(DICTIONARY_MINTS, (path) => `#${path}` as const)

/**
 * The dictionary doors of test scope (no-case-list): modules whose exported lists are vocabularies the code branches
 * on, never cases a person chose, so a search may draw from a list imported from one. test/support/kernel/dict.ts holds
 * the identifier, literal and parameter-name dictionaries the generators draw beside their own; the oracle generator's
 * value domain (test/support/oracle/gen/domain.ts) its carriers, type specs, paddings and float specials; and
 * test/support/worlds/invalid/kinds.ts the world model's roster of invalid kinds, each by the boundary it crosses. A
 * test module's own vocabularies, minted with the testing library's dictionary(), are in a door beside it,
 * <name>.dictionary.ts (DICTIONARY_MINTS).
 */
const DICTIONARY_DOORS = [
	"#test/support/kernel/dict.ts",
	"#test/support/oracle/gen/domain.ts",
	"#test/support/worlds/invalid/kinds.ts",
	...DICTIONARY_MINTS_SPECIFIERS,
	...Arr.map(GENERATOR_DICTIONARY_MINTS, (path) => `#${path}` as const)
] as const

/** The engine's clock and scheduling ban, one message for every global it names. */
const NO_CLOCK = "The engine reads no clock and schedules nothing: a time it needs is an argument."

/** The engine's synchrony ban. */
const SYNCHRONOUS = "The engine is synchronous: it returns a value or a Result, never a Promise."

/** The engine's randomness ban. */
const NO_RANDOMNESS = "The engine draws no randomness: one input compiles to one output."

/** The engine's I/O ban. */
const NO_IO = "The engine does no I/O: the shell does."

/** The engine's environment ban, on the globals beside the preset's environment bans. */
const NO_ENVIRONMENT = "The engine reads no environment: what it needs is an argument."

/**
 * Bytes become text through one decoder (owner, 2026-11-15): a TextDecoder's defaults strip a leading U+FEFF and patch
 * malformed bytes with U+FFFD, so a decoder of a module's own reads another value than the bytes hold.
 */
const TEXT_DECODER = {
	name: "TextDecoder",
	message:
		"Bytes become text through @bjornpagen/grizzle-text/decode alone (utf8Text, utf8Chunks): it refuses bytes that are no UTF-8 and keeps a byte order mark, where a TextDecoder of its own strips a leading U+FEFF and may patch bytes with U+FFFD."
} as const

/** The globals the engine never reads, but the one decoder of bytes into text, which grizzle-text's decode.ts alone builds. */
const ENGINE_GLOBALS = [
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
	["#text/decode.ts", "@bjornpagen/grizzle-text/decode", "#runtime/utf8.ts"],
	(module) => ({
		module,
		guards: { kind: "exports" as const, names: ["proved"] },
		doors: ["packages/text/src/utf8.ts"],
		message:
			"WellFormedText is minted unchecked by grizzle-text's codec (utf8.ts) alone: check a text with isWellFormedText, or take one a decode or the codec made."
	})
)

/** The engine's globals and the decoder's, which every module of the engine's packages is refused but decode.ts. */
const ENGINE_AND_DECODER = [...ENGINE_GLOBALS, TEXT_DECODER] as const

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
	"Effect Schema is for types, never runtime validation (owner, 2026-11-04): JSON grizzle trusts goes through #compiler/core/trusted.ts, a foreign value through a narrowing reader of its own, an error is a Data.TaggedError; a Schema used only as a type is `import type`."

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
 * The library's imports, which every file is held to but the tiers' (test, bench, scripts, the cluster's package), the
 * README's application and the engine's, whose restrictions state their own: no Effect Schema at run time and no
 * platform's SDK (zod is the preset's, banned everywhere). The preset holds the shell's src to these and its
 * environment imports together.
 */
const LIBRARY_IMPORTS = {
	paths: [SCHEMA_IMPORTS.path],
	patterns: [PLATFORM_SDKS, SCHEMA_IMPORTS.pattern]
} as const

/**
 * The registry's and the builders' readings of a descriptor, which no public reading of a field imports: a relation's
 * drawn, accumulated, retirement, generated or slot field is no descriptor a builder registered, so each reading of a
 * field describes it through schema/relation.ts describeDeclared, as its declared type, the one its column is.
 */
const FIELD_READINGS = [
	{
		name: "#compiler/scalar/registry.ts",
		importNames: ["describeField", "describeFieldOrThrow", "registeredField"],
		message:
			"A public reading of a field describes it through describeDeclared (#compiler/schema/relation.ts), which reads a drawn, accumulated, retirement, generated or slot field as its declared type, as its column is."
	},
	{
		name: "#compiler/schema/protocol.ts",
		importNames: ["describedField", "fieldDescOf"],
		message:
			"A public reading of a field describes it through describeDeclared (#compiler/schema/relation.ts), which reads a drawn, accumulated, retirement, generated or slot field as its declared type, as its column is."
	}
] as const

/**
 * The test tiers, each a directory of test/ run as a tier of its own (test.config.ts, scripts/tiers.sh): a module of
 * one imports its own tier and the shared layer alone, test/support and bench's shared harness (SHARED_BENCH), and no
 * other tier's, so no tier's tests lean on another's. A test directory, test/<tier>/<directory>, reads its own modules
 * and the shared layer's: a module two directories read is shared test code, and lives in test/support (CONTRIBUTING.md,
 * "Test layering").
 */
const TEST_TIERS = ["unit", "pg", "types", "schedules"] as const

/** One pattern of a restriction's imports, as the preset takes them. */
type RestrictedPattern = Restriction["restrictedImports"]["patterns"][number]

/**
 * bench's modules the shared layer holds where they are: the harness a test reads beside a bench, which measures time,
 * as bench's own code does and test scope's lint refuses, so it stays under bench/ (CONTRIBUTING.md, "Test layering").
 */
const SHARED_BENCH = [
	"#bench/cold/identity.ts",
	"#bench/cold/stats.ts",
	"#bench/compile/schema.ts",
	"#bench/harness/explain.ts",
	"#bench/harness/gate.ts",
	"#bench/harness/load.ts",
	"#bench/harness/outcome.ts",
	"#bench/harness/phases.ts",
	"#bench/harness/rules.ts",
	"#bench/harness/runner.ts",
	"#bench/harness/session.ts",
	"#bench/harness/transaction.ts",
	"#bench/harness/variant.ts",
	"#bench/harness/wal.ts",
	"#bench/query/support/kit.ts",
	"#bench/query/support/plans.ts",
	"#bench/write/support/writes.ts"
] as const

/**
 * The imports a module of `own` may not make: another tier's, none of which test/support, bench and the scripts import;
 * and, for a tier, bench's modules outside its shared harness, which bench alone imports.
 */
const tierLayering = (
	own: (typeof TEST_TIERS)[number] | "shared"
): ReadonlyArray<RestrictedPattern> => [
	{
		group: Arr.map(
			Arr.filter(TEST_TIERS, (tier) => tier !== own),
			(tier) => `#test/${tier}/**`
		),
		message:
			'A test tier imports its own tier and the shared layer alone, test/support and bench\'s shared harness: a module another tier or test/support reads is shared test code, and moves into test/support (CONTRIBUTING.md, "Test layering").'
	},
	...(own === "shared"
		? []
		: [
				{
					group: ["#bench/**", ...Arr.map(SHARED_BENCH, (module) => `!${module}`)],
					message:
						"A test reads bench's shared harness alone (SHARED_BENCH): any other bench module is bench's own, which no test imports."
				}
			])
]

/**
 * The engine's imports: no Effect at run time, no Node module but `crypto`, the one a module of `hashing` may import,
 * no driver and no platform SDK; and `readings`, the readings of a descriptor its module may not import.
 */
const engineImports = (
	hashing: "hashing" | "no Node module",
	readings: ReadonlyArray<(typeof FIELD_READINGS)[number]>
): Restriction["restrictedImports"] => ({
	paths: [
		...readings,
		{
			name: "effect",
			allowTypeImports: true,
			message:
				"The engine loads no Effect at run time: use its native forms (T | undefined for absence, @bjornpagen/grizzle-text/base/result) and import Effect's types with `import type`."
		},
		SCHEMA_IMPORTS.path
	],
	patterns: [
		SCHEMA_IMPORTS.pattern,
		{
			group: ["effect/*", "@effect/*"],
			allowTypeImports: true,
			message: "The engine loads no Effect at run time: import Effect's types with `import type`."
		},
		{
			group: hashing === "hashing" ? ["node:*", "!node:crypto"] : ["node:*"],
			message:
				"The engine loads no Node module but node:crypto, which core/sha256.ts and core/seal.ts alone import, so every module a browser loads, which never reaches them (.fallowrc.json's browser zones), loads none."
		},
		{ group: ["pg", "pg/*"], message: NO_IO },
		PLATFORM_SDKS
	]
})

/**
 * grizzle's lists, each on the files it holds, in order: a file several name takes the last one's whole, beside the
 * preset's shared bans and the environment and Effect-free bans of its place. Every file is held to the library's
 * imports and the one decoder of bytes into text; the tiers drop the platform's SDKs, which a test or a bench wires as
 * a caller does, and the README's application drops Effect Schema too; the engine and the packages it shares its bans
 * with (grizzle-openapi, which reads it, and grizzle-text, dependency-free and browser-safe) take the engine's imports
 * and globals, no Effect at run time, no Node module, no clock, randomness or I/O; decode.ts builds the decoder every
 * other module is refused; the hashing modules import node:crypto; and the public readings of a field import none of a
 * descriptor's other readings.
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
		/** The shared layer and what imports it from outside the tiers: test/support, bench and the scripts import no tier. */
		paths: ["test/support/", "bench/", "scripts/"],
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
		/**
		 * Reference props, the props oracle's second implementation: today's slice of the logical analysis, copied whole, so
		 * it reads no module the props rewrite changes (logical/*) and holds the analysis to what it was, not to itself.
		 */
		paths: ["test/support/reference-props/"],
		restrictedImports: {
			paths: [SCHEMA_IMPORTS.path],
			patterns: [
				SCHEMA_IMPORTS.pattern,
				...tierLayering("shared"),
				{
					group: ["#compiler/logical/*"],
					message:
						"Reference props reads no module of the logical analysis the props rewrite changes: copy today's version into test/support/reference-props, so the oracle is today's whole slice."
				}
			]
		},
		restrictedGlobals: [TEXT_DECODER],
		restrictedProperties: []
	},
	{
		/**
		 * The reference evaluator, the meaning a lowering is held to: it reads no module of the logical analysis the
		 * lowerings read, so a fault in one is not shared by the reference and the lowering it checks, which would cancel.
		 */
		paths: ["test/support/oracle/reference/"],
		restrictedImports: {
			paths: [SCHEMA_IMPORTS.path],
			patterns: [
				SCHEMA_IMPORTS.pattern,
				...tierLayering("shared"),
				{
					group: ["#compiler/logical/*"],
					message:
						"The reference evaluator reads no module of the logical analysis the lowerings read: read the reference's own (test/support/reference-props), so a fault there is not shared by the oracle and what it checks."
				}
			]
		},
		restrictedGlobals: [TEXT_DECODER],
		restrictedProperties: []
	},
	{
		/** The README's application decodes a foreign HTTP body with Effect Schema: the app's choice, which the README shows. */
		paths: ["test/types/examples/fixtures/readme.ts", "test/types/examples/fixtures/readme.app.ts"],
		restrictedImports: { paths: [], patterns: tierLayering("types") },
		restrictedGlobals: [TEXT_DECODER],
		restrictedProperties: []
	},
	{
		/**
		 * The host codec entry, @bjornpagen/grizzle/domain (adapter/public/domain.ts schemaOf): what it makes is the
		 * Effect Schema of a field's values, which the application decodes by; grizzle builds it and decodes nothing by it.
		 */
		paths: ["packages/grizzle/src/adapter/public/domain.ts"],
		restrictedImports: { paths: [], patterns: [PLATFORM_SDKS] },
		restrictedGlobals: [TEXT_DECODER],
		restrictedProperties: []
	},
	{
		/** The host codec's own properties decode by the Schema schemaOf makes, as the application does. */
		paths: ["test/unit/program/schema-of.test.ts"],
		restrictedImports: { paths: [], patterns: tierLayering("unit") },
		restrictedGlobals: [TEXT_DECODER],
		restrictedProperties: []
	},
	{
		/** The host codec's own properties decode by the Schema schemaOf makes, as the application does. */
		paths: ["test/pg/fields/schema-of.test.ts"],
		restrictedImports: { paths: [], patterns: tierLayering("pg") },
		restrictedGlobals: [TEXT_DECODER],
		restrictedProperties: []
	},
	{
		/**
		 * The type tier's declarations, a run need (test/support/types/batch/measured.ts declarationsBuilt): its value, a
		 * directory, crosses from the runner to each worker by the codec the toolchain's RunNeed states (Schema.String),
		 * which the toolchain encodes and decodes by; grizzle builds it and decodes nothing by it. Schema alone, from the
		 * barrel: every other Schema module stays refused.
		 */
		paths: ["test/support/types/batch/measured.ts"],
		restrictedImports: {
			paths: [
				{
					...SCHEMA_IMPORTS.path,
					importNames: Arr.filter(SCHEMA_MODULES, (name) => name !== "Schema")
				}
			],
			patterns: [SCHEMA_IMPORTS.pattern, ...tierLayering("shared")]
		},
		restrictedGlobals: [TEXT_DECODER],
		restrictedProperties: []
	},
	{
		paths: ["packages/engine/", "packages/openapi/", "packages/text/"],
		restrictedImports: engineImports("no Node module", []),
		restrictedGlobals: ENGINE_AND_DECODER,
		restrictedProperties: []
	},
	{
		/** The one decoder of bytes into text: it builds the TextDecoder every other module is refused. */
		paths: ["packages/text/src/decode.ts"],
		restrictedImports: engineImports("no Node module", []),
		restrictedGlobals: ENGINE_GLOBALS,
		restrictedProperties: []
	},
	{
		/** The engine's hashing modules: SHA-256 and AES-256-GCM over node:crypto, which no browser zone reaches. */
		paths: ["packages/engine/src/core/sha256.ts", "packages/engine/src/core/seal.ts"],
		restrictedImports: engineImports("hashing", []),
		restrictedGlobals: ENGINE_AND_DECODER,
		restrictedProperties: []
	},
	{
		/** The engine's public readings of a field and the programs they read: each describes a field as its declared type. */
		paths: ["packages/engine/src/public/", "packages/engine/src/program/"],
		restrictedImports: engineImports("no Node module", FIELD_READINGS),
		restrictedGlobals: ENGINE_AND_DECODER,
		restrictedProperties: []
	}
]

/** The markers of the naming rule's production identifiers, which a test or a bench names through the naming door. */
const NAME_MARKERS = [
	"__pk",
	"__fk__",
	"__key__",
	"__check",
	"__ix__",
	"__law_",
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
	"Import assertions from @bjornpagen/testing/assert (grizzle's own from #test/support/assert.ts): its equalities type the expected value by the actual one."

/** grizzle's lists for the shared standard; everything else comes from the dev tools' preset. */
export default defineConfig(
	lintConfig({
		ignorePatterns: [
			"packages/*/types/**",
			"vendor/**",
			"upstream/**",
			"packages/cli-generator/test/fixtures/**"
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
			library: ["packages/engine/src", "packages/grizzle/src", "packages/openapi/src"],
			/**
			 * The connection's one reader of the environment, which refuses the variables node-postgres would send at a
			 * session's startup; the command line's bin, which reads its own arguments to answer the usage before it loads
			 * the command line; the command line's module, which its bin loads, and which reads its own arguments and
			 * working directory and passes them on as its program's input; the one reader of the machine a load's ingest
			 * runs on (its processors, memory room and exec arguments), which the command line and a deploying program read
			 * it by; and a load's ingest child, its own process's entry, which reads its own heap to state its need.
			 */
			readers: [
				"packages/grizzle/src/adapter/connection/environment.ts",
				"packages/grizzle/src/cli/bin.ts",
				"packages/grizzle/src/cli/main.ts",
				"packages/grizzle/src/cli/machine.ts",
				"packages/grizzle/src/adapter/load/ingest-worker.ts"
			]
		},
		ceremony: [
			"test/**",
			"bench/**",
			"scripts/**",
			"packages/pg/**",
			"packages/cli-generator/test/**",
			"packages/cli-generator/scripts/**",
			"packages/cli-generator/corpus/tools/**"
		],
		plugin: {
			"bearer-owners": {
				owners: [
					"packages/grizzle/src/client/call.ts",
					"packages/grizzle/src/mcp/handler.ts",
					"test/pg/live/errors.test.ts",
					"test/pg/mcp/answers.test.ts",
					"test/unit/mcp/door.test.ts",
					"packages/cli-generator/src/runtime-src/runtime/auth.ts"
				]
			},
			"side-effect-free": {
				modules: [
					{
						file: "packages/engine/src/core/brand.ts",
						specifiers: ["#compiler/core/brand.ts"],
						functions: [{ name: "nominal", returns: "functions", invokes: [] }],
						constants: []
					},
					{
						file: "packages/engine/src/core/seal.ts",
						specifiers: ["#compiler/core/seal.ts"],
						functions: [],
						constants: ["sealNonceBytes", "sealTagBytes"]
					}
				]
			},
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
							"A dictionary is minted in a dictionary door beside its test module, <name>.dictionary.ts, listed in oxlint.config.ts DICTIONARY_MINTS (GENERATOR_DICTIONARY_MINTS for the CLI generator): a vocabulary that is the domain itself, never cases a person chose."
					}
				]
			},
			"brands-sole-mint": {
				mints: [
					{
						doors: ["packages/engine/src/core/identity.ts"],
						brands: [
							"LawId",
							"RelationIdent",
							"ColumnIdent",
							"ConstraintName",
							"IndexName",
							"DomainName",
							"TriggerName",
							"LawFunctionName"
						]
					},
					{
						doors: ["packages/engine/src/sql/emit.ts", "test/support/sql.ts"],
						brands: ["EmittedText"]
					},
					{ doors: ["packages/grizzle/src/adapter/migrate/input.ts"], brands: ["MigrationText"] },
					{ doors: ["packages/engine/src/runtime/explain.ts"], brands: ["ExplainText"] },
					{ doors: ["packages/engine/src/core/fingerprint.ts"], brands: ["ConstantDigest"] },
					{ doors: ["packages/engine/src/sql/definition.ts"], brands: ["DefinitionDigest"] },
					{ doors: ["packages/engine/src/codec/facts.ts"], brands: ["NormalFacts"] },
					{ doors: ["packages/engine/src/ir/desc.ts"], brands: ["AdmittedClosedRelation"] },
					{
						doors: ["packages/engine/src/runtime/write/normalize.ts"],
						brands: ["KeyNormalized"]
					},
					{
						doors: [
							"packages/engine/src/codec/scalar.ts",
							"packages/engine/src/codec/recordset.ts",
							"test/support/wire.ts"
						],
						brands: ["ParamText"]
					},
					{
						doors: [
							"packages/engine/src/runtime/lower/fused.ts",
							"packages/engine/src/runtime/write/refusal.ts",
							"packages/engine/src/scalar/values/convert.ts",
							"test/support/wire.ts"
						],
						brands: ["OutputText"]
					},
					{ doors: ["packages/grizzle/src/adapter/wire/session.ts"], brands: ["OutputRows"] },
					{
						doors: [
							"packages/engine/src/sql/type-schemas.ts",
							"packages/grizzle/src/adapter/admission/drift.ts",
							"test/support/sql.ts"
						],
						brands: ["TypeSchema"]
					}
				]
			},
			"no-raw-sql": { sources: [], writers: [] },
			"no-spread-argument": {
				tuples: [
					{ module: "#test/support/list.ts", names: ["argumentsOf", "nonEmptyArgumentsOf"] },
					{ module: "#compiler/allen/atoms.ts", names: ["atomOperands"] }
				]
			},
			"no-case-list": {
				searches: [
					...CASE_LISTS.searches,
					{
						module: "#test/support/oracle/runner.ts",
						name: "oracleCheck",
						space: { kind: "argument", index: 0 }
					},
					{
						module: "#test/support/oracle/runner.ts",
						name: "oracleKill",
						space: { kind: "argument", index: 0 }
					},
					{
						module: "#test/support/types/batch/agreement.ts",
						name: "agreement",
						space: { kind: "argument", index: 0 }
					},
					{
						module: "#test/support/types/batch/agreement.ts",
						name: "boxAgreement",
						space: { kind: "argument", index: 0 }
					}
				],
				generators: CASE_LISTS.generators,
				mints: CASE_LISTS.mints,
				cases: [],
				dictionaries: DICTIONARY_DOORS
			},
			"single-permit-owners": {
				owners: [
					{
						file: "test/support/pg.ts",
						reason:
							"A session's turn (connectOnce's `turn`): one connection's wire carries one statement and its answer at a time, so a session's statements take turns on it."
					},
					{
						file: "test/support/pg/fin/installed.ts",
						reason:
							"seatPool makes its seats one at a time: two installations migrating at once into one database fail, one of them with XX000 (tuple concurrently updated) in its publish step."
					},
					{
						file: "packages/cli-generator/test/support/connection.ts",
						reason:
							"A listener's observations take turns (makeSessions' observe): its one port serves the current observation's state, so a connection it accepts is served under the observation that made it; two observations at once would serve one's connections under the other's state."
					}
				]
			},
			"no-dynamic-imports": {
				allowed: [
					{ file: "packages/grizzle/src/cli/bin.ts", specifier: "#cli/main.ts" },
					{ file: "packages/grizzle/src/cli/main.ts", specifier: "grizzle:config" },
					{ file: "packages/grizzle/src/adapter/load/ingest-worker.ts", specifier: "grizzle:facts" },
					{ file: "packages/grizzle/src/cli/run.ts", specifier: "#cli/compile-commands.ts" },
					{ file: "packages/grizzle/src/cli/run.ts", specifier: "#cli/migrate.ts" },
					{
						file: "test/types/examples/fixtures/readme.ts",
						specifier: "#test/types/examples/fixtures/src/installations.ts"
					},
					{
						file: "test/types/examples/fixtures/skill.ts",
						specifier: "#test/types/examples/fixtures/src/installations.ts"
					},
					{
						file: "packages/cli-generator/test/grizzle/grizzle.config.ts",
						specifier: "#test/grizzle/installations.ts"
					},
					{ file: "test.config.ts", specifier: "#test/support/mutation/mutation.ts" }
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
		tests: { library: "installed", clockFree: ["test/**", "packages/cli-generator/test/**"] },
		overrides: [
			{
				files: ["test/support/pg/adapter/support.ts"],
				rules: active({
					/** until's pause between looks at a fact a live session's backend makes true (pg_stat_activity, a socket's close):
					 * the interval between reads of a state another process changes, which the test waits on; the verdict reads the
					 * fact, never the time, and a fact that never holds is the runner's hung case. */
					"testing/no-wall-clock-verdict": "off"
				})
			},
			{
				files: ["test/pg/adapter/warm-pool.fixtures.ts"],
				rules: active({
					/** The planted workload's own time on the live clock, which the pool under test reads: a burst's pause before it and
					 * the reaper's window an idle session outlives; each verdict reads the sessions and plans that time leaves, never
					 * the time. */
					"testing/no-wall-clock-verdict": "off"
				})
			},
			{
				files: ["packages/cli-generator/test/support/capture-server.ts"],
				rules: active({
					/** The capture server plays its script: a scripted response's delay and each chunk's delay are what the property drew for the server to do (an idle stream, a late answer), the behaviour the generated CLI is checked against, never a wait for a fact. */
					"testing/no-sleep-wait": "off"
				})
			},
			{
				files: ["test/pg/adapter/warm-pool.fixtures.ts"],
				rules: active({
					/** The bursts' pauses, a Node timer's least delay and a few times it: the subject's own time on the live clock, which any idle timer a pool set at the release before a pause would fire in, and a warm pool sets none; no verdict reads it. The reap case's silence is its own clock's (standingClock), which the case moves. */
					"testing/no-wall-clock-verdict": "off"
				})
			},
			{
				/** The engine, grizzle-openapi and grizzle-text, which load no Effect at run time: `import type { T } from "effect"` passes allowTypeImports, but type stripping leaves `import {} from "effect"`, which loads Effect at run time. */
				files: ["packages/engine/**", "packages/openapi/**", "packages/text/**"],
				rules: active({ "typescript/no-import-type-side-effects": "error" })
			},
			{
				/** A read's columns are allocated at their facts' count: `new Array(size)`, size a number, is V8's one form that
				 * allocates an array's backing store once at its length, where Array.from({ length }) grows it as it fills, by
				 * half again its slots, which a read of millions of facts holds. */
				files: ["packages/engine/src/codec/recordset.ts"],
				rules: active({ "unicorn/no-new-array": "off" })
			},
			{
				/** The one decoder of bytes into text reads a fatal decoder's refusal of malformed bytes, a thrown TypeError, the platform's one signal of it. */
				files: ["packages/text/src/decode.ts"],
				rules: active({ "devtools/no-try": "off" })
			},
			{
				files: ["packages/grizzle/src/adapter/wire/session.ts"],
				rules: active({
					/** pg's _handleAuthMD5Password hook, overridden to refuse PostgreSQL MD5 authentication (BearerUnoffered); the name is pg's, no digest is computed. */
					"devtools/sha256-digests": "off"
				})
			},
			{
				files: ["packages/engine/src/query/build/scope.ts"],
				rules: active({
					/** The query builder's hygiene: the build running now, which a variable minted in a rule's callback records and every later use checks, through callbacks that take no argument for it. */
					"devtools/no-module-state": "off"
				})
			},
			{
				files: ["test/support/kernel/long-keys.ts"],
				rules: active({
					/** A count of native keyings: it replaces Map's and Set's keying methods while one effect runs, each calling the native it saved, and restores them after (lengthHashedKeyings), the one way to see which keys a native Map or Set hashes. */
					"eslint/no-extend-native": "off",
					"typescript/unbound-method": "off"
				})
			},
			{
				/** No declaration of the source a consumer compiles is named like a React hook (HOOK_FREE_NAME). */
				files: ["packages/engine/src/**", "packages/grizzle/src/**", "packages/openapi/src/**"],
				rules: active({
					"eslint/id-match": [
						"error",
						HOOK_FREE_NAME,
						{ properties: true, classFields: true, onlyDeclarations: true }
					]
				})
			},
			{
				/** A package's entry points are its public surface, each the modules it re-exports: its index, grizzle's runtime entry, @bjornpagen/grizzle/runtime, and its domain entry, @bjornpagen/grizzle/domain. */
				files: [
					"packages/*/src/index.ts",
					"packages/grizzle/src/runtime.ts",
					"packages/grizzle/src/domain.ts"
				],
				rules: active({ "oxc/no-barrel-file": "off" })
			},
			{
				/** The engine's internal exports are its compiled outputs, each one module that re-exports what the shell reads of it. */
				files: ["packages/engine/src/plan/*.ts"],
				rules: active({ "oxc/no-barrel-file": "off" })
			},
			{
				files: ["packages/engine/src/types/**"],
				rules: active({
					/** The type layer declares the public API's signatures, whose optional and defaulted parameters are the API. */
					"devtools/no-default-parameter": "off",
					"devtools/no-optional-parameter": "off",
					"devtools/no-switch-default-bailout": "off",
					"devtools/no-try": "off",
					"devtools/no-new-error": "off"
				})
			},
			{
				files: ["packages/text/src/base/invariant.ts", "packages/engine/src/core/loc.ts"],
				rules: active({ "devtools/no-new-error": "off" })
			},
			{
				files: [
					"packages/engine/src/core/canonical.ts",
					"packages/engine/src/core/host.ts",
					"packages/engine/src/ir/shape.ts",
					"packages/text/src/base/result.ts"
				],
				rules: active({ "devtools/no-try": "off" })
			},
			{
				files: ["packages/engine/src/ir/shape.ts"],
				rules: active({
					/** Every shape's decode is a generator, so its driver runs them all alike on a stack on the heap: a leaf's waits on no part and answers at once, without a yield. */
					"eslint/require-yield": "off"
				})
			},
			{
				files: ["packages/engine/src/core/trusted.ts"],
				rules: active({
					/** trustedJson's T is the type its caller names for trusted JSON text: the door's whole purpose. */
					"typescript/no-unnecessary-type-parameters": "off",
					/** The one door from JSON text to a typed value (owner, 2026-11-04): parsed once, trusted, never validated. */
					"typescript/consistent-type-assertions": "off"
				})
			},
			{
				files: ["packages/engine/src/types/core/identical.ts"],
				rules: active({
					/** Identical's T is the probe of the checker's identity relation, the one way TypeScript compares two types for identity rather than assignability. */
					"typescript/no-unnecessary-type-parameters": "off"
				})
			},
			{
				files: ["packages/engine/src/schema/record.ts"],
				rules: active({
					/** assembled's R and describedHeading's C are the types the module's one assertion gives a record built key by key: TypeScript cannot derive them, so their callers name them. */
					"typescript/no-unnecessary-type-parameters": "off",
					/** The one sanctioned assertion: TypeScript cannot type a record built key by key as a homomorphic mapped type over its parts: an index write into a generic mapped type is refused, Object.fromEntries forgets the keys, and a computed generic key widens to an index signature; each value comes from the field under its key through a closure TypeScript checks, and the keys are distinct. */
					"typescript/consistent-type-assertions": "off"
				})
			},
			{
				files: ["packages/engine/src/types/fields/regex.ts"],
				rules: active({
					/** Record<never, never> stands in a conditional type's check position as a type-level probe of whether a key is a literal, a type no value holds. */
					"typescript/no-generated-empty-object-type": "off"
				})
			},
			{
				files: ["test/pg/oracle/mutants/invalid.test.ts"],
				rules: active({
					/** Its space is the oracle's seven invalid mutants (test/support/oracle/mutants/mutants.ts), each a hand-made flaw the harness must kill: the list is a kill set, which the conversion states as kills on the oracle's property. */
					"devtools/no-case-list": "off"
				})
			},
			{
				files: ["bench/query/support/kit.ts"],
				rules: active({
					/** The query bench's kit times a compile and its warm runs: the clock is what a bench measures, and bench is its own tool beside the tests, which the test scope reaches only through its support/ directory's name. */
					"testing/no-wall-clock-verdict": "off"
				})
			},
			{
				files: ["bench/write/support/writes.ts"],
				rules: active({
					/** The write bench's harness times a run (timed): the clock is what a bench measures, and bench is its own tool beside the tests, which the test scope reaches only through its support/ directory's name. */
					"testing/no-wall-clock-verdict": "off",
					/** It samples a role's sessions in pg_stat_activity on an interval while a run goes, and the samples, each an interval apart, are the measurement (lockWaitSessionMs). */
					"testing/no-sleep-wait": "off"
				})
			},
			{
				files: ["test/pg/physical/serving.ts"],
				rules: active({
					/** loadAtVolume's settle wait observes the horizon's holders (holdersBefore) at PostgreSQL's own step for a wait on another backend (backendWaitStep, published), so it checks the server's state no more often than the server checks its own, where awaitFact would query it back to back. */
					"testing/no-sleep-wait": "off"
				})
			},
			{
				files: ["test/support/drift/hand-change.ts"],
				rules: active({
					/** The one constructor of an operator's hand change a drift test reports (pg_trigger tgenabled): it states ALTER TABLE ... DISABLE TRIGGER as the operator types it. */
					"testing/no-trigger-switch": "off"
				})
			},
			{
				files: ["test/support/with-layer.ts"],
				rules: active({
					/** withLayer is the one Function.dual kept: 57 pipe uses call it data-last, and a dual's type is two call signatures. */
					"devtools/no-overload": "off"
				})
			},
			{
				files: ["test/support/assert.ts"],
				rules: active({
					/** A defect is an Error raised by grizzle's invariants (throwsDefect), which no typeof check sees. */
					"unicorn/no-instanceof-builtins": "off"
				})
			},
			{
				files: ["test/**", "bench/**"],
				rules: active({
					/** A test's support modules and a bench name production identifiers through the naming door too. */
					"devtools/test-no-spelled-names": ["error", { markers: NAME_MARKERS }]
				})
			},
			{
				files: ["test/support/kernel/naming.ts"],
				rules: active({ "devtools/test-no-spelled-names": "off" })
			},
			{
				files: [
					"test/pg/values/money.test.ts",
					"test/pg/values/numeric.fixtures.ts",
					"test/pg/values/numeric.test.ts",
					"test/unit/schema/constructors.fixtures.ts",
					"test/unit/values/decimal.test.ts"
				],
				rules: active({
					/** These suites hold grizzle's text to the text PostgreSQL prints, and a decimal to its canonical text, whose scale is part of the value: the text is the domain under test. */
					"testing/no-serialized-comparison": "off"
				})
			},
			{
				files: ["test/pg/sql/print.test.ts", "test/unit/substrate/substrate.test.ts"],
				rules: active({
					/** The message is the data under test: the text a printed RAISE carries, and PostgreSQL's verbose report as parsed. */
					"testing/no-error-prose": "off"
				})
			},
			{
				files: ["test/unit/schema/constructors.test.ts"],
				rules: active({
					/** A relation's fields are its heading in declaration order, which these suites assert. */
					"testing/no-ordered-unordered": "off"
				})
			},
			{
				files: [
					"bench/cold/probe.ts",
					"bench/harness/runner.ts",
					"test/support/kernel/count-child.ts",
					"test/unit/deps/runtime-probe.ts",
					"test/unit/kernel/calls.test.ts"
				],
				rules: active({
					/** The cold probe times a first load, the bench runner loads the bench files it runs, the counting child loads the work it is told to count, the runtime probe loads each module under its trap, and the call counter's test evaluates a stray module beside a count. */
					"devtools/no-dynamic-imports": "off"
				})
			},
			{
				files: [
					"bench/dfa/main.ts",
					"bench/query/fusion.bench.ts",
					"bench/query/page.bench.ts",
					"bench/query/ranges.bench.ts",
					"bench/query/workload.bench.ts",
					"bench/queue/claim.bench.ts",
					"bench/write/changeset.bench.ts",
					"bench/write/containment.bench.ts",
					"bench/write/insert.bench.ts",
					"bench/write/normalize.bench.ts"
				],
				rules: active({})
			},
			{
				files: ["test/types/**"],
				rules: active({
					/** Type tests assert exact-equality types, whose type parameters are the point. */
					"typescript/no-unnecessary-type-parameters": "off",
					/** Type tests use `{}` fixtures. */
					"typescript/no-empty-object-type": "off",
					"devtools/no-default-parameter": "off",
					"devtools/no-optional-parameter": "off"
				})
			},
			{
				files: ["test/types/**/fixtures/**"],
				rules: active({
					/** A type test's refusal is a `@ts-expect-error` that names what it refuses. */
					"typescript/ban-ts-comment": [
						"error",
						{
							"ts-check": true,
							"ts-expect-error": "allow-with-description",
							"ts-ignore": true,
							"ts-nocheck": true
						}
					]
				})
			},
			{
				files: ["test/unit/deps/fixtures/planted-regex.ts"],
				rules: active({
					/** The negative control constructs through the global RegExp and calls the native String.prototype.match, each on its own line. */
					"devtools/no-raw-regexp": "off",
					"typescript/prefer-regexp-exec": "off"
				})
			},
			{
				files: [
					"test/types/examples/fixtures/readme.ts",
					"test/types/examples/fixtures/readme.app.ts",
					"test/types/examples/fixtures/skill.ts"
				],
				rules: active({
					/** The fixture mirrors README.md's code blocks line for line, and the README's app code is a reader's, written with the platform's regex literal. */
					"devtools/no-raw-regexp": "off"
				})
			},
			{
				files: ["test/support/read-trace-probe.ts"],
				rules: active({
					/** The probe, loaded by `node --import` into draft-key's own child process, replaces the process's clock globals to record each read of them; that process's state is the probe's subject. */
					"devtools/no-module-state": "off",
					/** It wraps the clock to count its reads and decides no verdict by its values. */
					"testing/no-wall-clock-verdict": "off"
				})
			},
			{
				files: ["packages/engine/src/core/builder.ts"],
				rules: active({
					/** The boundary's trap forwards a call to its builder with the arguments the call was made with, once their count is one the builder's types admit: a list its caller already put on the stack, which forwarding never lengthens. */
					"devtools/no-spread-argument": "off"
				})
			},
			{
				files: ["test/unit/deps/runtime-probe.ts"],
				rules: active({
					/** The trap forwards to the native exec with the receiver it is called on. */
					"typescript/unbound-method": "off",
					/** The positive control constructs through the trapped global RegExp. */
					"devtools/no-raw-regexp": "off",
					/** The trap forwards a call to the native function with the arguments it was called with, a list no syntax sizes. */
					"devtools/no-spread-argument": "off"
				})
			},
			{
				files: ["test/types/examples/fixtures/readme.ts"],
				rules: active({
					/** A refusal fixture's return is refused by construction: the value is the checker's error type. */
					"typescript/no-unsafe-return": "off",
					/** The README's testing recipe is a reader's test, which asserts with Node's own node:assert. */
					"devtools/import-doors": "off"
				})
			}
		]
	})
)
