/**
 * A login's served module costs an application's typecheck its declaration and nothing of its served file. `grizzle
 * generate` writes the module, `served/<login>.js`, which imports the served file's JSON, and beside it the module's
 * declaration, `served/<login>.d.ts`, its type stated; the application imports the module, and TypeScript resolves the
 * import to the declaration in its place. A served file is megabytes of JSON (metis's 24 come to 67 MB), and a JSON
 * module that enters a program is parsed and its whole literal type made: an 8 MB served file alone costs a program
 * 143,055 types, 243 MB and 1.7 s (tsgo 7.1, --extendedDiagnostics), so a module that imported it from TypeScript would
 * cost every program that imports it that much again. The bound is zero: neither the served file nor the module's
 * JavaScript is a file of the program.
 *
 * A case takes the first draft of the served shop (served.fixtures.ts baseNeed) and one way a program's compiler
 * options read JavaScript, and lists the files of an application of one module, `app.ts`, importing the login's
 * served module under the repository's compiler options (tsgo --listFilesOnly). The oracle is the declaration's
 * resolution: the program holds the module's declaration, and neither its served file nor the module itself.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem } from "effect"
import { jsReadings } from "#test/unit/cli/served-types.dictionary.ts"
import { applicationFiles, servedEntry } from "#test/unit/cli/served-types.fixtures.ts"
import { baseNeed } from "#test/unit/cli/served.fixtures.ts"

/** An application of a login's served module reads its declaration, never its served file or its JavaScript. */
export const anApplicationImportingALoginsServedModuleReadsItsDeclarationAndNeitherItsServedFileNorItsJavaScript =
	property.exhaust(jsReadings, {
		box: "every way a program's compiler options read JavaScript: none, allowed, checked",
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
						files.includes(servedEntry(".d.ts")),
						`the program holds the served module's declaration: ${Arr.join(files, ", ")}`
					)
					for (const extension of [".json", ".js"]) {
						assert.ok(
							!files.includes(servedEntry(extension)),
							`the program holds ${servedEntry(extension)}: ${Arr.join(files, ", ")}`
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "TypeScript's resolution of an import to the declaration beside its module"
		},
		show: (reading) => reading,
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/files.ts",
				original: 'const servedModuleExtension = ".js"',
				replacement: 'const servedModuleExtension = ".ts"',
				why: "The served module is TypeScript, which TypeScript resolves the application's import to before its declaration, so every program that imports it parses its served file's JSON and makes its whole type."
			},
			{
				file: "packages/grizzle/src/cli/generate.ts",
				original:
					'\t\tcase "declaration":\n\t\t\treturn servedDeclarationText(entry.login, schema.configModule)',
				replacement: '\t\tcase "declaration":\n\t\t\treturn servedModuleText(entry.login)',
				why: "The declaration imports the served file as the module does, so the program the declaration types reads the JSON it was written to keep out."
			}
		]
	})
