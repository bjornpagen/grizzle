/**
 * A login's served module costs an application's typecheck the module and nothing of its served file. `grizzle
 * generate` writes the module, `served/<login>.ts`, which states its type and imports the served file through the
 * file's loader, `served/<login>.json.mjs`, the one module that imports the JSON, whose declaration
 * `served/<login>.json.d.mts` (`declare const file: unknown`) TypeScript resolves in the loader's place. A served file
 * is megabytes of JSON (metis's 24 come to 67 MB), and a JSON module that enters a program is parsed and its whole
 * literal type made: an 8 MB served file alone costs a program 143,055 types, 243 MB and 1.7 s (tsgo 7.1,
 * --extendedDiagnostics), so a module that imported it as JSON would cost every program that holds it that much again.
 * The bound is zero: the served file is no file of the program, nor is its loader.
 *
 * A case takes the first draft of the served shop (served.fixtures.ts baseNeed) and one way a program's compiler
 * options resolve modules, and lists the files of an application of one module, `app.ts`, importing the login's
 * served module under the toolchain's shared base, the configuration every consumer extends (tsgo --listFilesOnly).
 * The oracle is TypeScript's resolution of a written specifier alone: the program holds the module and the loader's
 * declaration, and neither the loader nor the served file. Every file grizzle generate wrote then typechecks clean in it,
 * Effect's diagnostics included, so every line it writes is one a consumer's typecheck admits.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem } from "effect"
import { moduleReadings } from "#test/unit/cli/served-types.dictionary.ts"
import {
	applicationFiles,
	generatedDiagnostics,
	servedEntry
} from "#test/unit/cli/served-types.fixtures.ts"
import { baseNeed } from "#test/unit/cli/served.fixtures.ts"

/**
 * An application of a login's served module reads the module, never its served file, and typechecks clean under the
 * toolchain's shared base.
 */
export const anApplicationImportingALoginsServedModuleReadsTheModuleNeverItsServedFileAndTypechecksUnderTheSharedBase =
	property.exhaust(moduleReadings, {
		box: "every way a program's compiler options resolve modules: Node's, a bundler's",
		needs: { baseNeed, checkout: Checkout.dir },
		situations: [],
		check:
			({ baseNeed, checkout }) =>
			(reading) =>
				Effect.gen(function* () {
					const { base } = yield* baseNeed
					const fs = yield* FileSystem.FileSystem
					const dir = yield* checkout
					const root = yield* fs.realPath(dir)
					const files = yield* applicationFiles(root, base, reading)
					assert.ok(
						files.includes(servedEntry(".ts")),
						`the program holds the served module: ${Arr.join(files, ", ")}`
					)
					assert.ok(
						files.includes(servedEntry(".json.d.mts")),
						`the program holds the loader's declaration: ${Arr.join(files, ", ")}`
					)
					for (const extension of [".json", ".json.mjs"]) {
						assert.ok(
							!files.includes(servedEntry(extension)),
							`the program holds ${servedEntry(extension)}: ${Arr.join(files, ", ")}`
						)
					}
					const diagnostics = yield* generatedDiagnostics(root, base, reading)
					assert.deepEqual(
						diagnostics,
						[],
						"every file grizzle generate wrote typechecks under the shared base"
					)
				}),
		oracle: {
			kind: "specification",
			name: "TypeScript's resolution of a written module specifier alone, and its typecheck under the toolchain's shared base"
		},
		show: (reading) => reading,
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/generate.ts",
				original: `\t\t\t\t\t\`import file from \${jsonText(\`./\${besideName("loader", login)}\`)}\`,`,
				replacement: `\t\t\t\t\t\`import file from \${jsonText(\`./\${besideName("served", login)}\`)} with { type: "json" }\`,`,
				why: "The served module imports its served file as JSON itself, past its loader's declaration, so every program that holds the module parses the file's JSON and makes its whole type."
			},
			{
				file: "packages/grizzle/src/cli/generate.ts",
				original: `\t\t\t\t\t'import { Result } from "effect"',`,
				replacement: `\t\t\t\t\t'import * as Result from "effect/Result"',`,
				why: "The served module imports Result from its own module, past the effect barrel that exports it, which the shared base refuses (preferBarrelImport, TS377148): every consumer's typecheck fails on the module grizzle generate wrote."
			}
		]
	})
