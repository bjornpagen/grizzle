/**
 * The relative-import ban admits exactly grizzle's one admitted import (GZ0010): a schema module (`*.schema.ts`)
 * imports a schema module of its own directory as `./<name>.schema.ts`; every other relative import stays refused, a
 * schema module's of another directory or of a module that is no schema module, and a module's that is no schema
 * module. Each case runs oxlint over the file under the rule the preset's configuration holds for it. Oracle: the
 * specification, grizzle's GZ0010.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Effect } from "effect"
import { linted, schemaImports } from "#schema-imports.fixtures.ts"

export const aSchemaModuleImportsItsDirectorysSchemaModules = property.exhaust(schemaImports, {
	box: "a schema module's relative import of a schema module of its directory, of another directory's, of a module that is no schema module, and a plain module's of a schema module",
	needs: { dir: Scratch.dir, checkout: Checkout.dir },
	situations: [],
	check:
		({ dir, checkout }) =>
		(c) =>
			Effect.gen(function* () {
				const directory = yield* dir
				const packageRoot = yield* checkout
				const status = yield* linted(`${packageRoot}/../../node_modules/.bin/oxlint`, directory, c)
				assert.equal(status === 0, c.admitted, `${c.file} importing ${c.specifier}`)
			}),
	oracle: {
		kind: "specification",
		name: "grizzle's GZ0010: a schema module imports ./<name>.schema.ts"
	},
	kept: [],
	kills: [
		{
			file: "packages/devtools/src/preset.ts",
			original: '\tgroup: [".", "..", "./**", "../**", "!./*.schema.ts"],',
			replacement: '\tgroup: [".", "..", "./**", "../**"],',
			why: "A schema module's import of a schema module of its directory is refused, where grizzle generate loads it."
		}
	]
})
