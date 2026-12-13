/**
 * The served module generate writes for a login (cli/generate.ts servedModuleText), `served/<login>.ts`, with its
 * served file's loader `served/<login>.json.mjs` (servedLoaderText) and the loader's declaration
 * `served/<login>.json.d.mts` (servedDeclarationText), are modules their consumer's lint admits unchanged: every
 * import of a grizzle entry in them is the entry's one form, a namespace under the entry's own name (`import * as
 * gRuntime from "@bjornpagen/grizzle/runtime"`), as the dev tools' grizzle-star-imports rule holds a module to, and
 * every import in them is static, by a written specifier, as the dev tools' no-dynamic-imports rule holds one to,
 * allowing no dynamic import in a generated file the consumer may not edit. Each is a core rule every consumer's
 * standard lint runs on every file.
 *
 * Each case: the three files of one login of a box of login names and configuration modules, written to a scratch
 * directory as generate lays them out, and oxlint run over them under a configuration of those rules alone, loaded
 * from the dev tools' own plugin module as a consumer's lint loads it. Oxlint must report nothing.
 *
 * Oracle: the dev tools' grizzle-star-imports and no-dynamic-imports rules, run by oxlint as a consumer's lint runs
 * them.
 */

import { oxlintDiagnostics, NO_CATEGORIES } from "@bjornpagen/devtools/oxlint/fixtures"
import { PLUGIN_MODULE } from "@bjornpagen/devtools/preset"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Path } from "effect"
import { loginFiles } from "#cli/files.ts"
import { servedDeclarationText, servedLoaderText, servedModuleText } from "#cli/generate.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { joined } from "#test/support/chunked.ts"

/** A served module of the box: its login, and the configuration module it imports. */
interface ModuleCase {
	readonly login: string
	readonly configModule: string
}

const moduleCases = [
	{ login: "server", configModule: "../grizzle.config.ts" },
	{ login: "app", configModule: "../../src/grizzle.config.ts" }
] as const satisfies ReadonlyArray<ModuleCase>

/**
 * A configuration that runs the grizzle-star-imports and no-dynamic-imports rules alone, from the dev tools' plugin
 * module, the latter allowing no dynamic import.
 */
const consumerRulesConfig = jsonText({
	plugins: [],
	jsPlugins: [PLUGIN_MODULE],
	categories: NO_CATEGORIES,
	rules: {
		"devtools/grizzle-star-imports": "error",
		"devtools/no-dynamic-imports": ["error", { allowed: [] }]
	}
})

/**
 * A login's served module, its loader and the loader's declaration, as generate writes them, draw no report from the
 * consumer's grizzle-star-imports and no-dynamic-imports rules.
 */
export const aLoginsServedModuleAndItsLoaderAsGenerateWritesThemDrawNoReportFromTheConsumersImportRules =
	property.exhaust(
		finite((source) => source.draw(element(moduleCases))),
		{
			box: "two logins, each with a configuration module of its own",
			needs: {},
			situations: ["a served module linted"],
			check: (_, c: Case<"a served module linted">) => (module) =>
				Effect.scoped(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem
						const path = yield* Path.Path
						const scratch = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-served-module-" })
						const served = path.join(scratch, "served")
						yield* fs.makeDirectory(served)
						const config = path.join(scratch, ".oxlintrc.json")
						yield* fs.writeFileString(config, consumerRulesConfig)
						const written = [
							{ kind: "module", text: servedModuleText(module.login, module.configModule) },
							{ kind: "loader", text: servedLoaderText(module.login) },
							{ kind: "declaration", text: servedDeclarationText(module.login) }
						] as const
						const files = yield* Effect.forEach(written, (w) => {
							const file = path.join(served, `${module.login}${loginFiles[w.kind].extension}`)
							return Effect.as(fs.writeFileString(file, joined(w.text)), file)
						})
						const diagnostics = yield* oxlintDiagnostics({ config, cwd: scratch, files })
						assert.deepEqual(
							diagnostics,
							[],
							`the served module of ${module.login} and its loader, linted as a consumer's:\n${Arr.join(
								Arr.map(written, (w) => joined(w.text)),
								"\n"
							)}`
						)
						c.note("a served module linted")
					})
				),
			oracle: {
				kind: "specification",
				name: "the dev tools' grizzle-star-imports and no-dynamic-imports rules, run by oxlint as a consumer's lint runs them"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/cli/generate.ts",
					original: `'import * as gRuntime from "@bjornpagen/grizzle/runtime"',`,
					replacement: `'import { servedLogin as gRuntime } from "@bjornpagen/grizzle/runtime"',`,
					why: "The served module imports a name from grizzle's runtime entry, which every consumer's lint refuses on a generated file it may not edit."
				},
				{
					file: "packages/grizzle/src/cli/generate.ts",
					original: `\t\t\t\t\t\`import file from \${jsonText(\`./\${besideName("loader", login)}\`)}\`,`,
					replacement: `\t\t\t\t\t\`const { default: file } = await import(\${jsonText(\`./\${besideName("loader", login)}\`)})\`,`,
					why: "The served module loads its served file's loader by a dynamic import, which every consumer's lint refuses on a generated file it may not edit."
				}
			]
		}
	)
