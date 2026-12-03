/**
 * A login's served module costs an application's typecheck the module and nothing of its served file. `grizzle
 * generate` writes the module, `served/<login>.ts`, which states its type and imports the served file's JSON by a
 * specifier its login's name computes, which TypeScript resolves no module for. A served file is megabytes of JSON
 * (metis's 24 come to 67 MB), and a JSON module that enters a program is parsed and its whole literal type made: an 8
 * MB served file alone costs a program 143,055 types, 243 MB and 1.7 s (tsgo 7.1, --extendedDiagnostics), so a module
 * that imported it by a written specifier would cost every program that holds it that much again. The bound is zero:
 * the served file is no file of the program.
 *
 * A case takes the first draft of the served shop (served.fixtures.ts baseNeed) and one way a program's compiler
 * options resolve modules, and lists the files of an application of one module, `app.ts`, importing the login's
 * served module under the repository's compiler options (tsgo --listFilesOnly). The oracle is TypeScript's resolution
 * of a written specifier alone: the program holds the module, and not its served file.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem } from "effect"
import { moduleReadings } from "#test/unit/cli/served-types.dictionary.ts"
import { applicationFiles, servedEntry } from "#test/unit/cli/served-types.fixtures.ts"
import { baseNeed } from "#test/unit/cli/served.fixtures.ts"

/** An application of a login's served module reads the module, never its served file. */
export const anApplicationImportingALoginsServedModuleReadsTheModuleAndNeverItsServedFile =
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
						!files.includes(servedEntry(".json")),
						`the program holds ${servedEntry(".json")}: ${Arr.join(files, ", ")}`
					)
				}),
		oracle: {
			kind: "specification",
			name: "TypeScript's resolution of a written module specifier alone"
		},
		show: (reading) => reading,
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/generate.ts",
				original: `\t\t\t\t\t\`const file = await import(\\\`./\\\${login}.json\\\`, { with: { type: "json" } })\`,`,
				replacement: `\t\t\t\t\t\`const file = await import(\${jsonText(\`./\${login}.json\`)}, { with: { type: "json" } })\`,`,
				why: "The served module imports its served file by a written specifier, which TypeScript resolves, so every program that holds the module parses the file's JSON and makes its whole type."
			}
		]
	})
