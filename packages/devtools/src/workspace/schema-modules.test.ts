/**
 * The schema-modules rule (workspace/schema-modules.ts): each of the toolchain's schemaModules holds a grizzle schema
 * module (`*.schema.ts`) of the repository's own, so the preset's globs over it name files; a directory holding none,
 * or only other files, is refused at its line, and no directory declared is no finding. Oracle: the specification.
 */
import { assert } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { schemaModuleCases } from "#workspace/schema-modules.fixtures.ts"
import { schemaModuleFindings } from "#workspace/schema-modules.ts"

export const aSchemaModuleDirectoryHoldsASchemaModule = property.exhaust(schemaModuleCases, {
	box: "a declared directory holding a schema module, another file, a schema module of another directory or of a sibling of the same prefix, and none declared",
	needs: {},
	situations: [],
	check: () => (c) =>
		Effect.sync(() => {
			const text = `export default { schemaModules: [${Arr.join(
				Arr.map(c.directories, (d) => `"${d}"`),
				", "
			)}] }`
			const findings = schemaModuleFindings({
				root: "/r",
				files: c.files,
				toolchain: { path: "toolchain.config.ts", text, directories: c.directories }
			})
			assert.deepEqual(
				Arr.map(findings, (f): string => f.rule),
				Arr.map(c.refused, (): string => "schema-modules"),
				"each directory holding no schema module is refused"
			)
		}),
	oracle: {
		kind: "specification",
		name: "a declared schema-module directory holds a schema module"
	},
	kept: [],
	kills: [
		{
			file: "packages/devtools/src/workspace/schema-modules.ts",
			original: `\t\t\t(file) => Str.startsWith(\`\${directory}/\`)(file) && Str.endsWith(".schema.ts")(file)`,
			replacement: "\t\t\t(file) => Str.startsWith(directory)(file)",
			why: "A directory holding only other files, or a sibling sharing its prefix, is taken as a schema-module directory."
		}
	]
})
