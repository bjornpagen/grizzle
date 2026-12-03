/**
 * The served module generate writes for a login (cli/generate.ts servedModuleText), `served/<login>.ts`, is a module
 * its consumer's lint admits unchanged: every import of a grizzle entry in it is the entry's one form, a namespace
 * under the entry's own name (`import * as gRuntime from "@bjornpagen/grizzle/runtime"`), as the dev tools'
 * grizzle-star-imports rule, which every consumer's standard lint runs on every file, holds a module to.
 *
 * Each case: the module of one login of a box of login names and configuration modules, written to a scratch directory
 * as generate lays it out, and oxlint run over it under a configuration of that rule alone, loaded from the dev tools'
 * own plugin module as a consumer's lint loads it. Oxlint must report nothing.
 *
 * Oracle: the dev tools' grizzle-star-imports rule, run by oxlint as a consumer's lint runs it.
 */

import { oxlintDiagnostics, NO_CATEGORIES } from "@bjornpagen/devtools/oxlint/fixtures"
import { PLUGIN_MODULE } from "@bjornpagen/devtools/preset"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, FileSystem, Path } from "effect"
import { servedModuleText } from "#cli/generate.ts"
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

/** A configuration that runs the grizzle-star-imports rule alone, from the dev tools' plugin module. */
const starImportsConfig = jsonText({
	plugins: [],
	jsPlugins: [PLUGIN_MODULE],
	categories: NO_CATEGORIES,
	rules: { "devtools/grizzle-star-imports": "error" }
})

/** A login's served module, as generate writes it, draws no report from the consumer's grizzle-star-imports rule. */
export const aLoginsServedModuleAsGenerateWritesItDrawsNoReportFromTheConsumersGrizzleStarImportsRule =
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
						yield* fs.writeFileString(config, starImportsConfig)
						const file = path.join(served, `${module.login}.ts`)
						const text = joined(servedModuleText(module.login, module.configModule))
						yield* fs.writeFileString(file, text)
						const diagnostics = yield* oxlintDiagnostics({
							config,
							cwd: scratch,
							files: [file]
						})
						assert.deepEqual(
							diagnostics,
							[],
							`the served module of ${module.login}, linted as a consumer's:\n${text}`
						)
						c.note("a served module linted")
					})
				),
			oracle: {
				kind: "specification",
				name: "the dev tools' grizzle-star-imports rule, run by oxlint as a consumer's lint runs it"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/cli/generate.ts",
					original: `'import * as gRuntime from "@bjornpagen/grizzle/runtime"',`,
					replacement: `'import { servedLogin as gRuntime } from "@bjornpagen/grizzle/runtime"',`,
					why: "The served module imports a name from grizzle's runtime entry, which every consumer's lint refuses on a generated file it may not edit."
				}
			]
		}
	)
