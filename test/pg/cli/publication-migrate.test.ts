/**
 * EXPLORATION (lane PUB-MIGRATE): what `grizzle migrate new` does today across a changed and a withdrawn publication.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the publication migration test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "publication-migrate",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const configWith = (retire: string) => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["rbx.schema.ts", "pbx.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: [${retire}]
} satisfies gConfig.Config
`

/** Pbx: Item, `items` publishing `projection`, and `codes` when `withCodes`. */
const pbx = (projection: string, withItems: boolean, withCodes: boolean) => `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4, title: g.int4 }, (i) => [i.id])
${withItems ? `export const items = g.publish("items", Item, (i) => [${projection}])` : ""}
${withCodes ? `export const codes = g.publish("codes", Item, (i) => [i.id])` : ""}
export const Pbx = g.schema("Pbx", [Item], [${Arr.join(Arr.filter([withItems ? "items" : "", withCodes ? "codes" : ""], Str.isNonEmpty), ", ")}])
export const editor = g.principal("editor", Pbx, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", Pbx, [editor], 4, 10_000)
`

/** Rbx: imports `items` (its id) when `imports`; its analyst is offered `items` (and `codes`). */
const rbx = (imports: boolean, withItems: boolean, withCodes: boolean) => `import * as g from "@bjornpagen/grizzle/schema"
import { ${Arr.join(Arr.filter([withItems || imports ? "items" : "", withCodes ? "codes" : ""], Str.isNonEmpty), ", ")} } from "./pbx.schema.ts"

${imports ? `export const Zone = g.import("Zone", { publication: items, definition: g.sameBundle }, (p) => [p.id], (z) => [z.id])` : ""}
export const RbxContent = g.schema("RbxContent", [${imports ? "Zone" : ""}], [])
export const Rbx = g.layer("Rbx", [RbxContent], [], [])
${
	imports
		? `export const zones = g
	.query("zones", Rbx)
	.scans(Zone)
	.rule((r) => {
		const { z } = r.vars({ z: Zone })
		return r.atom(Zone, { id: z.id }).project({ id: z.id })
	})`
		: ""
}
export const analyst = g.principal("analyst", Rbx, [], [${imports ? "zones" : ""}], [], [], [], [], [], [])
export const analyst_app = g.loginRole("analyst_app", Rbx, [analyst], 4, 10_000)
${withItems ? "export const itemsGrant = g.grant(items, [analyst])" : ""}
${withCodes ? "export const codesGrant = g.grant(codes, [analyst])" : ""}
`

const session = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({ host: member.socket, port: member.port, user: bootstrapSuperuser(), database })
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-pubmig-" })
			const note = (s: string) => fs.writeFileString(`${dir}/explore.log`, `${s}\n`, { flag: "a" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configWith(""))
			const write = (p: string, r: string) =>
				Effect.all([fs.writeFileString(`${dir}/pbx.schema.ts`, p), fs.writeFileString(`${dir}/rbx.schema.ts`, r)])
			const run = (argv: ReadonlyArray<string>) => grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const step = (name: string, p: string, r: string) =>
				Effect.gen(function* () {
					yield* write(p, r)
					const gen = yield* run(["generate", "grizzle.config.ts"])
					yield* note(`== ${name}: generate ${gen.status}: ${Arr.join(gen.lines, "\n   ")}`)
					if (gen.status !== 0) return
					const drafted = yield* run(["migrate", "new", "grizzle.config.ts", name])
					yield* note(`== ${name}: migrate new ${drafted.status}: ${Arr.join(drafted.lines, "\n   ")}`)
					if (drafted.status !== 0) return
					for (const root of ["Pbx", "Rbx"]) {
						const folder = `${dir}/migrations/${root}`
						if (yield* fs.exists(folder)) {
							const folders = Arr.filter(yield* fs.readDirectory(folder), Str.includes(name))
							for (const f of folders) {
								const sqls = Arr.filter(
									yield* fs.readDirectory(`${folder}/${f}`),
									Str.endsWith(".sql")
								)
								for (const s of sqls) {
									yield* note(`--- ${root}/${f}/${s}\n${yield* fs.readFileString(`${folder}/${f}/${s}`)}`)
								}
							}
						}
					}
					const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
					yield* note(`== ${name}: migrate ${applied.status}: ${Arr.join(applied.lines, "\n   ")}`)
				})
			yield* step("init", pbx("i.id", true, true), rbx(true, true, true))
			const client = yield* session(member, database)
			yield* Effect.promise(() => client.query(`INSERT INTO "Pbx"."Item" VALUES (1, 10), (2, 20)`))
			yield* note(
				`views: ${JSON.stringify(yield* rows(member, database, "SELECT n.nspname || '.' || c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind = 'v' AND n.nspname LIKE '__grizzle__%' ORDER BY 1"))}`
			)
			yield* step("widen", pbx("i.id, i.title", true, true), rbx(true, true, true))
			yield* step("unkey", pbx("i.title", true, true), rbx(true, true, true))
			yield* step("withdrawcodes", pbx("i.id", true, false), rbx(true, true, false))
			yield* step("unimport", pbx("i.id", true, false), rbx(false, true, false))
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configWith(`{ root: "Rbx", ordinal: 0 }`))
			yield* step("unimportretire", pbx("i.id", true, false), rbx(false, true, false))
			yield* step("withdrawall", pbx("i.id", false, false), rbx(false, false, false))
			yield* note(
				`views: ${JSON.stringify(yield* rows(member, database, "SELECT n.nspname || '.' || c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind = 'v' AND n.nspname LIKE '__grizzle__%' ORDER BY 1"))}`
			)
			assert.ok(true)
		})
	)

export const aPublicationMigrates = property.exhaust(
	finite((source) => source.draw(element(["Pbx publishing items to Rbx"]))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const drop = Effect.all([
							dropRoles(clone.member, clone.name, "Rbx"),
							dropRoles(clone.member, clone.name, "Pbx")
						])
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: { kind: "specification", name: "exploration" },
		box: "exploration",
		kept: [],
		kills: []
	}
)
