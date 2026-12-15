/**
 * What imports.test.ts reads: a scratch tower of two workspace packages under the checkout's cache, so Node strips
 * their TypeScript outside node_modules while they resolve the workspace's TypeScript API. `lib` is a package,
 * `@t/lib`, whose `exports` name its schema module `./level`; `app` is the project, whose schema module imports
 * `@t/lib/level` through its node_modules link to `lib`, as pnpm links a workspace package.
 */

import { assert } from "@bjornpagen/testing/assert"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, Effect, FileSystem } from "effect"
import { describe } from "#cli/describe.ts"
import { diagnosticOf } from "#cli/errors.ts"
import { loadProject } from "#cli/project.ts"
import { joinPath, repoRoot } from "#test/support/files.ts"

const scratch = joinPath(repoRoot, ".turbo/grizzle-cli-tests")

/** Whether the project's configuration lists the package's module beside its own. */
export type Listing = "listed" | "unlisted"

export const listings: readonly [Listing, ...Array<Listing>] = ["listed", "unlisted"]

const libPackage = `{"name":"@t/lib","type":"module","exports":{"./level":"./level.schema.ts"}}`

const levelModule = `import * as g from "@bjornpagen/grizzle/schema"

const LevelId = g.refinement("LevelId", g.str.bytes(64))

export const Level = g.relation("Level", { id: LevelId, title: g.str.bytes(200) }, (l) => [l.id])

export const Levels = g.schema("Levels", [Level], [])
`

const appModule = `import * as g from "@bjornpagen/grizzle/schema"
import { Levels } from "@t/lib/level"

const Unit = g.relation("Unit", { level: g.str.bytes(64), name: g.str.bytes(200) }, (u) => [u.level, u.name])

export const Tower = g.layer("Tower", [Levels], [Unit], [])
`

const configOf = (listing: Listing): string =>
	`export default { modules: [${listing === "listed" ? `"app.schema.ts", "@t/lib/level"` : `"app.schema.ts"`}], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`

/** Lays out the tower, the project's configuration listing the package's module or not, and describes the project. */
export const describedTower = (listing: Listing) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs.makeDirectory(scratch, { recursive: true })
		const dir = yield* fs.makeTempDirectoryScoped({ directory: scratch, prefix: "tower-" })
		const lib = joinPath(dir, "lib")
		const app = joinPath(dir, "app")
		yield* fs.makeDirectory(lib)
		yield* fs.makeDirectory(joinPath(app, "node_modules/@t"), { recursive: true })
		yield* fs.writeFileString(joinPath(lib, "package.json"), libPackage)
		yield* fs.writeFileString(joinPath(lib, "level.schema.ts"), levelModule)
		yield* fs.symlink(lib, joinPath(app, "node_modules/@t/lib"))
		yield* fs.writeFileString(joinPath(app, "app.schema.ts"), appModule)
		yield* fs.writeFileString(joinPath(app, "grizzle.config.ts"), configOf(listing))
		const project = yield* loadProject(joinPath(app, "grizzle.config.ts"))
		assert.equal(project.inputs.kind, "modules", "the project describes its modules")
		if (project.inputs.kind !== "modules") {
			return
		}
		const run = describe(project, project.inputs.modules)
		if (listing === "listed") {
			const described = yield* run
			assert.deepEqual(
				Arr.map(described, (d) => d.input.description.root),
				["Tower"],
				"a schema module's import of a listed package module is admitted, and the installation is described"
			)
			assertThat(
				Arr.dedupe(Arr.flatMap(described, (d) => Arr.map(d.input.emit.exports, (e) => e.module))),
				setOf(["../lib/level.schema.ts", "app.schema.ts"]),
				"the package module is described under its file in the package that owns it, never under the project"
			)
		} else {
			const { reason } = yield* run.pipe(Effect.asVoid, Effect.flip)
			assert.deepEqual(
				diagnosticOf(reason),
				{
					lines: [
						'app.schema.ts GZ0010 a schema module imports only @bjornpagen/grizzle/schema, @bjornpagen/grizzle/schema/flow and the schema modules the configuration lists, not "@t/lib/level": add the module it names to modules'
					],
					status: 1
				},
				"an import of a schema module the configuration does not list is refused, naming the module and the fix"
			)
		}
	})
