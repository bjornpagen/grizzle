import { element, finite } from "@bjornpagen/testing/gen"
import { Effect, FileSystem, Schema } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { configOf, heldRulesOf } from "#preset.fixtures.ts"

/** One import a file of a package makes, and whether grizzle's language admits it (GZ0010). */
type SchemaImport = Readonly<{ file: string; specifier: string; admitted: boolean }>

/**
 * A schema module importing a schema module of its directory, the one relative import admitted; a schema module
 * importing a schema module of another directory or a module that is no schema module, and a module that is no schema
 * module importing a schema module: each refused.
 */
const CASES = [
	{ file: "a.schema.ts", specifier: "./b.schema.ts", admitted: true },
	{ file: "c.schema.ts", specifier: "../x.schema.ts", admitted: false },
	{ file: "d.schema.ts", specifier: "./y.ts", admitted: false },
	{ file: "e.ts", specifier: "./b.schema.ts", admitted: false }
] as const satisfies ReadonlyArray<SchemaImport>

export const schemaImports = finite((source): SchemaImport => source.draw(element(CASES)))

/** The preset's import rule for the file, as the configuration holds it, run by oxlint over the file: its exit status. */
export const linted = (oxlint: string, directory: string, c: SchemaImport) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const config = configOf({
			root: {
				restrictedImports: { paths: [], patterns: [] },
				restrictedGlobals: [],
				restrictedProperties: []
			},
			restrictions: [],
			library: [],
			readers: [],
			effectFree: [],
			assertionModules: [],
			schemaModules: ["packages/a"]
		})
		const rule = heldRulesOf(config, `packages/a/${c.file}`)["eslint/no-restricted-imports"]
		yield* fs.makeDirectory(`${directory}/packages/a`, { recursive: true })
		const text = yield* Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))({
			rules: { "eslint/no-restricted-imports": rule }
		})
		yield* fs.writeFileString(`${directory}/oxlint.json`, text)
		yield* fs.writeFileString(
			`${directory}/packages/a/${c.file}`,
			`import { x } from "${c.specifier}"\nexport const y = x\n`
		)
		const status = yield* spawner.exitCode(
			ChildProcess.make(oxlint, ["-c", `${directory}/oxlint.json`, `packages/a/${c.file}`], {
				cwd: directory,
				stdin: "ignore",
				stdout: "ignore",
				stderr: "ignore"
			})
		)
		return Number(status)
	})
