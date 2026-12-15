import { toolchain } from "@bjornpagen/devtools/config"

/**
 * grizzle's toolchain: the rules and diagnostics it rejects, the workspace gate's exceptions, its Effect-free packages
 * and its packs. The grizzle pack's names, and every lint rule's exceptions, are oxlint.config.ts's.
 */
export default toolchain({
	rejected: {
		rules: {
			"eslint/constructor-super": "the compiler owns it (TS2335, TS2377)",
			"eslint/getter-return": "the compiler owns it (TS2378)",
			"eslint/init-declarations":
				"it forces an initializer on every let, which is a sentinel, and definite-assignment analysis already proves an uninitialized let is set on every path",
			"eslint/max-depth": "it breeds single-use helpers to cut nesting",
			"eslint/no-class-assign": "the compiler owns it (TS2629)",
			"eslint/no-const-assign": "the compiler owns it (TS2588)",
			"eslint/no-dupe-class-members": "the compiler owns it (TS2393, TS2300)",
			"eslint/no-dupe-keys": "the compiler owns it (TS1117)",
			"eslint/no-fallthrough": "the compiler owns it (noFallthroughCasesInSwitch)",
			"eslint/no-func-assign": "the compiler owns it (TS2630)",
			"eslint/no-implied-eval": "its type-aware counterpart typescript/no-implied-eval owns it",
			"eslint/no-import-assign": "the compiler owns it (TS2632, TS2540)",
			"eslint/no-inner-declarations":
				"it is an ES5-era rule: a block-level function is legal in a strict module",
			"eslint/no-new-native-nonconstructor": "the compiler owns it (TS7009)",
			"eslint/no-obj-calls": "the compiler owns it (TS2349)",
			"eslint/no-redeclare":
				"it flags a type and a value of the same name, such as a brand and its mint or a Schema and its type, which TypeScript allows, and TypeScript already refuses a real redeclaration",
			"eslint/no-setter-return": "the compiler owns it (TS2408)",
			"eslint/no-this-before-super": "the compiler owns it (TS2376, TS17009)",
			"eslint/no-throw-literal": "it is deprecated, and typescript/only-throw-error owns it",
			"eslint/no-underscore-dangle": "it is naming taste that already needs an allow-list",
			"eslint/no-unreachable": "the compiler owns it (allowUnreachableCode: false)",
			"eslint/no-unsafe-negation": "the compiler owns it (TS2365, TS2322, TS2358)",
			"eslint/no-unsafe-optional-chaining":
				"the compiler owns it (strictNullChecks: TS2722, TS18048)",
			"eslint/no-unused-labels": "the compiler owns it (allowUnusedLabels: false)",
			"eslint/no-unused-private-class-members":
				"the compiler owns it (noUnusedLocals, noUnusedParameters)",
			"eslint/no-unused-vars": "the compiler owns it (noUnusedLocals, noUnusedParameters)",
			"eslint/no-use-before-define":
				"with functions, classes and variables allowed only the temporal dead zone remains, which the compiler owns (TS2448, TS2449)",
			"eslint/no-with": "the compiler owns it (TS1101, TS2410)",
			"eslint/prefer-regex-literals":
				"it pushes toward regex literals, and arkregex's regex() is the only regex form",
			"eslint/prefer-spread":
				"it turns f.apply(this, list) into f(...list), a variable-length list on the call stack, which the dev tools' no-spread-argument refuses",
			"eslint/preserve-caught-error": "try/catch is Effect's tryCatchInEffectGen's",
			"eslint/require-await": "async is banned, and Effect's asyncFunction owns it",
			"import/no-absolute-path": "it came only with the suspicious category, which is off",
			"import/no-empty-named-blocks": "it came only with the suspicious category, which is off",
			"import/no-named-as-default": "it came only with the suspicious category, which is off",
			"import/no-named-as-default-member":
				"it came only with the suspicious category, which is off",
			"import/no-self-import": "it came only with the suspicious category, which is off",
			"node/no-sync": "Effect's nodeBuiltinImport owns it",
			"oxc/no-async-endpoint-handlers": "async is banned, and Effect's asyncFunction owns it",
			"oxc/no-const-enum": "erasableSyntaxOnly already refuses every enum",
			"typescript/ban-types":
				"it is deprecated, and no-empty-object-type, no-unsafe-function-type and no-wrapper-object-types own it",
			"typescript/consistent-return":
				"it contradicts Effect's missingReturnYieldStar (return yield*) and exhaustive switches without a default, and noImplicitReturns already refuses a real missing return",
			"typescript/consistent-type-exports":
				"verbatimModuleSyntax already makes it a compiler error",
			"typescript/consistent-type-imports":
				"verbatimModuleSyntax already makes it a compiler error",
			"typescript/no-confusing-void-expression":
				"it forces block bodies on void callbacks, and typescript/no-misused-promises and Effect's floatingEffect own the real bugs",
			"typescript/no-empty-interface":
				"it is deprecated, and typescript/no-empty-object-type owns it",
			"typescript/no-invalid-void-type":
				"oxlint's port refuses void as a type argument (Promise.withResolvers<void>()), which the rule exists to allow",
			"typescript/no-mixed-enums": "erasableSyntaxOnly already refuses every enum",
			"typescript/no-unnecessary-qualifier":
				"erasableSyntaxOnly already refuses every enum and runtime namespace",
			"typescript/no-unnecessary-type-assertion":
				"typescript/consistent-type-assertions already bans every cast",
			"typescript/no-unsafe-enum-comparison": "erasableSyntaxOnly already refuses every enum",
			"typescript/no-unsafe-type-assertion":
				"typescript/consistent-type-assertions already bans every cast",
			"typescript/non-nullable-type-assertion-style":
				"it recommends the non-null assertion, which typescript/no-non-null-assertion bans",
			"typescript/prefer-enum-initializers": "erasableSyntaxOnly already refuses every enum",
			"typescript/prefer-literal-enum-member": "erasableSyntaxOnly already refuses every enum",
			"typescript/prefer-readonly-parameter-types":
				"it needs an allow-list of every library, error and resource type, sees through no alias, and refuses state that is mutable by design",
			"typescript/promise-function-async": "async is banned",
			"typescript/require-await": "async is banned, and Effect's asyncFunction owns it",
			"typescript/return-await": "async is banned, and Effect's asyncFunction owns it",
			"typescript/strict-void-return":
				"it forces block bodies on void callbacks, and typescript/no-misused-promises and Effect's floatingEffect own the real bugs",
			"unicorn/consistent-function-scoping": "it moves a helper away from its one use",
			"unicorn/explicit-length-check": "it is opinion",
			"unicorn/no-array-for-each": "it misreads Effect's Arr.forEach and only enforces taste",
			"unicorn/no-instanceof-array": "unicorn/no-instanceof-builtins covers it",
			"unicorn/no-static-only-class":
				"its type-aware counterpart typescript/no-extraneous-class owns it",
			"unicorn/no-unnecessary-await":
				"its type-aware counterpart typescript/await-thenable owns it",
			"unicorn/prefer-array-index-of": "it pushes toward indexOf, whose -1 is a sentinel",
			"unicorn/prefer-date-now": "Effect's globalDate owns it",
			"unicorn/prefer-string-starts-ends-with":
				"its type-aware counterpart typescript/prefer-string-starts-ends-with owns it"
		},
		diagnostics: {
			apiStabilityLeak: "unstable Effect APIs stay usable, so exposing one is no defect",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			globalJson:
				"Effect Schema is for types, never runtime validation (owner, 2026-11-04), so JSON is written through each boundary's one typed encoder, whose input type proves it serializable; the diagnostic's remedy is the runtime Schema grizzle bans (lead, 2026-12-15)",
			globalJsonInEffect:
				"Effect Schema is for types, never runtime validation (owner, 2026-11-04), so JSON is written through each boundary's one typed encoder, whose input type proves it serializable; the diagnostic's remedy is the runtime Schema grizzle bans (lead, 2026-12-15)",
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
			experimentalApiUsage:
				"unstable Effect APIs stay usable, so using an experimental one is no defect",
			missingPipeableSignature:
				"Function.dual is an overload in disguise that dispatches on arguments.length on every call, for a data-last form almost nothing calls (owner, 2026-10-26)",
			preferSchemaTaggedError:
				"Effect Schema is for types, never runtime validation: errors are Data.TaggedError (owner, 2026-11-04)",
			unstableApiUsage: "Effect's whole Node platform layer is marked unstable"
		}
	},
	exceptions: [
		{
			rule: "ts-only-extensions",
			files: [
				"upstream/v8-unicode-end-anchor-astral-class/repro.js",
				"packages/run/test/fixtures/web.schema.g.js",
				"compiler/lower/test/golden/boundary/boundary.schema.g.js",
				"scripts/boundary/consumer.mjs",
				"scripts/boundary/surface.mjs"
			]
		},
		{
			rule: "root-files",
			files: [
				"test/e2e/consumer/blueprint/main.ts",
				"test/e2e/consumer/v1/main.ts",
				"test/e2e/consumer/v2/main.ts"
			]
		}
	],
	effectFree: ["packages/engine", "packages/schema", "packages/text"],
	packs: { grizzle: true },
	bannedPackages: [],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	assertionModules: ["packages/schema/src/claim.ts"]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	assertionModules: ["packages/schema/src/claim.ts"],
	schemaModules: [
		"test/e2e/consumer/v1",
		"test/e2e/consumer/v2",
		"test/fixtures/bound-query/qti",
		"test/fixtures/consumers/blueprint",
		"test/fixtures/consumers/qti",
		"test/fixtures/e2e-v1",
		"test/fixtures/next-gate/qti"
	]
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
})
