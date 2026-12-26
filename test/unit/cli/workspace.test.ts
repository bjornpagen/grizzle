/** Only a configured package export grants a module outside the project its generated pair. */
import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, FileSystem } from "effect"
import { check, generate } from "#cli/generate.ts"
import { migrateNew } from "#cli/migrate.ts"
import { loadProject } from "#cli/project.ts"
import { joinPath } from "#test/support/files.ts"
import { engine, inScratch } from "#test/unit/cli/generate.fixtures.ts"

/** Resolve the same schema through the package's listed export or a project path linked outside. */
const beside = (listed: boolean) =>
	inScratch(({ root }) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const lib = joinPath(root, "lib")
			const app = joinPath(root, "app")
			yield* fs.makeDirectory(lib)
			yield* fs.makeDirectory(joinPath(app, "node_modules/@t"), { recursive: true })
			yield* fs.rename(joinPath(root, "app.schema.ts"), joinPath(lib, "shop.schema.ts"))
			yield* fs.writeFileString(
				joinPath(lib, "package.json"),
				'{"name":"@t/lib","type":"module","exports":{"./shop":"./shop.schema.ts"}}'
			)
			yield* fs.symlink(lib, joinPath(app, "node_modules/@t/lib"))
			yield* fs.symlink(lib, joinPath(app, "src"))
			const config = joinPath(app, "grizzle.config.ts")
			const entry = listed ? "@t/lib/shop" : "src/shop.schema.ts"
			yield* fs.writeFileString(
				config,
				`export default { modules: ["${entry}"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`
			)
			const project = yield* loadProject(config)
			const run = generate(project, engine("generate"))
			if (listed) {
				yield* migrateNew(
					project,
					engine("generate"),
					"init",
					{
						authorization: { contract: false, renames: [], drops: [], fills: [], reshapes: [] },
						arguments: new Map()
					},
					[]
				)
				yield* run
				yield* check(project, engine("generate"))
			} else {
				const { reason } = yield* Effect.flip(run)
				assert.equal(reason._tag, "ModuleOutside", "a linked path grants no package file")
			}
			for (const suffix of [".g.js", ".g.d.ts"]) {
				const written = yield* fs.exists(joinPath(lib, `shop.schema${suffix}`))
				assert.equal(written, listed, "only the declared package owns this generated file")
			}
		})
	)

/** A listed export describes the file that owns the generated pair. A link alone does not. */
export const aPackageOwnsItsGeneratedPairOnlyThroughAListedExport = property.exhaust(
	finite(boolean),
	{
		needs: {},
		situations: [],
		check: () => beside,
		oracle: { kind: "specification", name: "packages/cli/src/config.ts package module ownership" },
		box: "a sibling module resolved through a listed package export or through a project link",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/installations.ts",
				original: "!packages.has(e.module)",
				replacement: "true",
				why: "The project-only gate refuses a declared workspace package before generation."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: "!packages.has(e.module)",
				replacement: "false",
				why: "A path leaving the project cannot be admitted without its package declaration."
			}
		]
	}
)
