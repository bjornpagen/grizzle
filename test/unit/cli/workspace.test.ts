/**
 * Only a configured package export grants a module outside the project its generated pair, and the listing owns that
 * pair: once the module emits nothing, check refuses the pair and generate removes it. That ready refuses a build
 * still carrying one is `test/unit/cli/ready.test.ts`'s. A package module the project lists of itself is a project
 * module: the manifest owns its pair.
 */
import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem } from "effect"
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
			const run = generate(project, engine("generate"), { kind: "absent" })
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
				yield* check(project, engine("generate"), { kind: "absent" })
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

const leftovers = ["js", "dts", "both"] as const

type Leftover = (typeof leftovers)[number]

/**
 * A listed package module that emits nothing, with files of its former generated pair left beside it: check names
 * each as extra, generate removes them, and then check passes.
 */
const unansweredPair = (left: Leftover) =>
	inScratch(({ root }) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const lib = joinPath(root, "lib")
			const app = joinPath(root, "app")
			yield* fs.makeDirectory(lib)
			yield* fs.makeDirectory(joinPath(app, "node_modules/@t"), { recursive: true })
			yield* fs.rename(joinPath(root, "app.schema.ts"), joinPath(app, "app.schema.ts"))
			yield* fs.writeFileString(joinPath(lib, "idle.schema.ts"), "export const unused = 1\n")
			yield* fs.writeFileString(
				joinPath(lib, "package.json"),
				'{"name":"@t/lib","type":"module","exports":{"./idle":"./idle.schema.ts"}}'
			)
			yield* fs.symlink(lib, joinPath(app, "node_modules/@t/lib"))
			const config = joinPath(app, "grizzle.config.ts")
			yield* fs.writeFileString(
				config,
				'export default { modules: ["app.schema.ts", "@t/lib/idle"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n'
			)
			const project = yield* loadProject(config)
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
			yield* generate(project, engine("generate"), { kind: "absent" })
			yield* check(project, engine("generate"), { kind: "absent" })
			const planted = Arr.filter(
				[".g.js", ".g.d.ts"] as const,
				(suffix) => left === "both" || (left === "js") === (suffix === ".g.js")
			)
			for (const suffix of planted) {
				yield* fs.writeFileString(
					joinPath(lib, `idle.schema${suffix}`),
					"export const stale = Object.freeze({ name: 'l__Shop__stale', bindingFormatVersion: 1 })\n"
				)
			}
			const { reason } = yield* Effect.flip(check(project, engine("generate"), { kind: "absent" }))
			if (reason._tag !== "Stale") {
				return assert.fail(
					`check refuses a listed package module's unanswered pair as stale, got ${reason._tag}`
				)
			}
			assert.deepEqual(
				Arr.fromIterable(Arr.map(reason.files, (f) => `${f.path} ${f.staleness}`)),
				Arr.map(planted, (suffix) => `../lib/idle.schema${suffix} extra`)
			)
			yield* generate(project, engine("generate"), { kind: "absent" })
			for (const suffix of [".g.js", ".g.d.ts"]) {
				const present = yield* fs.exists(joinPath(lib, `idle.schema${suffix}`))
				assert.equal(present, false, "generate removes the pair its listing owns")
			}
			yield* check(project, engine("generate"), { kind: "absent" })
		})
	)

/** The listing owns a package module's pair: an unanswered one is extra to check and removed by generate. */
export const aListedPackageModuleThatEmitsNothingKeepsNoGeneratedPair = property.exhaust(
	finite((source) => source.draw(element(leftovers))),
	{
		needs: {},
		situations: [],
		check: () => unansweredPair,
		oracle: {
			kind: "specification",
			name: "packages/cli/src/generate.ts package module ownership (the configuration's modules list is the closed set of beside files)"
		},
		box: "a listed package module that emits nothing with its former .g.js, .g.d.ts or both left beside it",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/generate.ts",
				original: '\t\t\t\tfound.push({ kind: "delete", file: u.file, shown: u.shown })',
				replacement: "\t\t\t\tcontinue",
				why: "An unanswered pair that check does not name and generate does not remove stays beside the package module forever."
			}
		]
	}
)

const besideIdle = ["nothing", "js", "dts", "both"] as const

type BesideIdle = (typeof besideIdle)[number]

/**
 * A project that lists its own modules as package modules (its package's exports name them): the one that emits
 * keeps its generated pair through generate, check and a second generate, and a file beside the one that emits
 * nothing is no generated file (the manifest does not record it), so check passes over it and generate leaves it.
 */
const ownPackage = (planted: BesideIdle) =>
	inScratch(({ root }) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const app = joinPath(root, "app")
			yield* fs.makeDirectory(app)
			yield* fs.rename(joinPath(root, "app.schema.ts"), joinPath(app, "app.schema.ts"))
			yield* fs.writeFileString(
				joinPath(app, "package.json"),
				'{"name":"@t/app","type":"module","exports":{"./app":"./app.schema.ts","./idle":"./idle.schema.ts"}}'
			)
			yield* fs.writeFileString(joinPath(app, "idle.schema.ts"), "export const unused = 1\n")
			const config = joinPath(app, "grizzle.config.ts")
			yield* fs.writeFileString(
				config,
				'export default { modules: ["@t/app/app", "@t/app/idle"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n'
			)
			const project = yield* loadProject(config)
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
			yield* generate(project, engine("generate"), { kind: "absent" })
			const suffixes = Arr.filter(
				[".g.js", ".g.d.ts"] as const,
				(suffix) =>
					planted === "both" ||
					(planted !== "nothing" && (planted === "js") === (suffix === ".g.js"))
			)
			for (const suffix of suffixes) {
				yield* fs.writeFileString(joinPath(app, `idle.schema${suffix}`), "export const mine = 1\n")
			}
			yield* check(project, engine("generate"), { kind: "absent" })
			yield* generate(project, engine("generate"), { kind: "absent" })
			for (const suffix of [".g.js", ".g.d.ts"]) {
				const kept = yield* fs.exists(joinPath(app, `app.schema${suffix}`))
				assert.equal(kept, true, "the project's own emitting module keeps its generated pair")
			}
			for (const suffix of suffixes) {
				const kept = yield* fs.exists(joinPath(app, `idle.schema${suffix}`))
				assert.equal(kept, true, "generate leaves a file it never wrote")
			}
			yield* check(project, engine("generate"), { kind: "absent" })
		})
	)

/** A package module inside the project is a project module: the manifest owns its pair, the listing removes nothing. */
export const aProjectListingItsOwnPackageModulesKeepsTheirPairs = property.exhaust(
	finite((source) => source.draw(element(besideIdle))),
	{
		needs: {},
		situations: [],
		check: () => ownPackage,
		oracle: {
			kind: "specification",
			name: "packages/cli/src/generate.ts package module ownership (a listed package module inside the project is a project module)"
		},
		box: "a project listing its own emitting module and its own module that emits nothing as package modules, with nothing, a .g.js, a .g.d.ts or both beside the latter",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/generate.ts",
				original: "\t\t\tif (isInsidePath(shownOf(file))) {",
				replacement: "\t\t\tif (false) {",
				why: "Judging the project's own package modules by the listing names their generated pair as extra and removes it at the next generate."
			}
		]
	}
)
