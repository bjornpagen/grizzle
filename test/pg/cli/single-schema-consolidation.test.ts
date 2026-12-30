/**
 * Live PostgreSQL 19 end-to-end verification of single-schema multi-layer consolidation (Lane L14):
 *
 * - `consolidate-into-existing-root`:
 *   1. v1 installs multi-schema `SscOldA` (refinement `Email`, enum `Status`, sum `Payload`, base table `Item`),
 *      `SscOldB` (base table `Tag` with FK -> `Item`), and `SscRoot` (base table `Summary` already standing in
 *      `"SscRoot"`, write/read programs, tenant-scoped RLS, and publication `PublishedItems` of `Item`), alongside
 *      a second consumer installation `SscConsumer` importing `PublishedItems`.
 *   2. Populates rows across two tenants via generated writes, records `pg_class.oid` and `relfilenode` for
 *      `Item`, `Tag`, and `Summary`, and verifies tenant RLS and consumer publication reads.
 *   3. v2 sets `.pgSchema("SscRoot")` on `SscOldA` and `SscOldB` (consolidating into the ALREADY-EXISTING
 *      `"SscRoot"` schema holding `Summary` and root objects). Drafting without retirement refuses `GZ1016`;
 *      drafting with `retirements: [{ root: "SscRoot", ordinal: 0 }]` emits zero `CREATE SCHEMA "SscRoot"`,
 *      zero `DROP TABLE`, zero `CREATE TABLE`, catalog-only `ALTER DOMAIN/TABLE ... SET SCHEMA "SscRoot"`,
 *      and `DROP SCHEMA "SscOldA"` / `DROP SCHEMA "SscOldB"`.
 *   4. Applies live on PG 19: proves identical `pg_class.oid` and `relfilenode` on every table, 100% row
 *      preservation, `"SscOldA"` and `"SscOldB"` dropped, `grizzle ready` green, and post-migration reads,
 *      writes, tenant-scoped RLS, and cross-installation publication reads passing.
 * - `consolidate-into-new-schema`:
 *   Migrates populated `SscUniA`, `SscUniB`, `SscUniRoot` into a brand-new consolidated PascalCase schema
 *   `"SscUnified"`, proving `CREATE SCHEMA "SscUnified"`, zero `DROP TABLE`, identical `oid`/`relfilenode`,
 *   100% row preservation, all three old schemas dropped, `grizzle ready` green, and reads/writes/RLS passing.
 * - `fresh-single-schema`:
 *   Fresh multi-layer install (`SscFreshA`, `SscFreshB`, `SscFresh` all targeting `"SscFresh"`), proving
 *   exactly one `CREATE SCHEMA "SscFresh"`, zero `"SscFreshA"`/`"SscFreshB"` schemas, separate bookkeeping
 *   schema `"__grizzle__SscFresh"`, `grizzle ready` green, and reads/writes/RLS passing.
 *
 * Oracle: PostgreSQL 19 `pg_class` (`oid`, `relfilenode`), `pg_namespace`, `grizzle ready`, and live generated
 * reads, writes, tenant RLS policies, and cross-installation publication reads.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the single-schema consolidation test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "single-schema-consolidation",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const testRoots = ["SscRoot", "SscConsumer", "SscUniRoot", "SscFresh"] as const

const configText = (
	modules: ReadonlyArray<string>,
	retirements: string
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: [${Arr.join(
		Arr.map(modules, (m) => JSON.stringify(m)),
		", "
	)}],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: ${retirements}
} satisfies gConfig.Config
`

const existingRootPublisherSchema = (
	consolidated: boolean
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const TenantId = g.refinement("TenantId", g.str.bytes(32))
export const Email = g.refinement("Email", g.str.bytes(64))
export const Status = g.enumeration("Status", ["active", "archived"])
export const PayloadKind = g.unorderedEnumeration("PayloadKind", ["empty", "note"])
export const Payload = g.sum(
	"Payload",
	PayloadKind,
	{
		empty: {},
		note: { text: g.str.bytes(64) }
	},
	{
		empty: g.noCheck,
		note: g.noCheck
	}
)

export const Item = g.relation(
	"Item",
	{ tenant: TenantId, id: g.int8, email: Email, status: Status.one, payload: Payload },
	(i) => [i.tenant, i.id]
)

export const SscOldA = g.schema("SscOldA", [Item], [])${consolidated ? `.pgSchema("SscRoot")` : ""}

export const Tag = g.relation(
	"Tag",
	{ tenant: TenantId, id: g.int8, itemId: g.int8, label: g.str.bytes(32) },
	(t) => [t.tenant, t.id]
)

export const TagOfItem = g.inclusion(
	"TagOfItem",
	g.hidden,
	g.on(Tag, (t) => [t.tenant, t.itemId]),
	g.on(Item, (i) => [i.tenant, i.id])
)

export const SscOldB = g.layer("SscOldB", [SscOldA], [Tag], [TagOfItem])${consolidated ? `.pgSchema("SscRoot")` : ""}

export const Summary = g.relation(
	"Summary",
	{ tenant: TenantId, id: g.int8, title: g.str.bytes(64) },
	(s) => [s.tenant, s.id]
)

export const Session = g.claims("Session", { tenant: TenantId }, g.fromToken)

export const PublishedItems = g.publish("PublishedItems", Item, (i) => [i.tenant, i.id, i.email])

export const SscRoot = g.layer("SscRoot", [SscOldB], [Summary], [Session, PublishedItems])

export const allItems = g
	.query("allItems", SscRoot)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, { tenant: Session.claim.tenant, id: i.id, email: i.email, status: i.status, payload: i.payload })
			.project({ id: i.id, tenant: Session.claim.tenant, email: i.email, status: i.status, payload: i.payload })
	})

export const allTags = g
	.query("allTags", SscRoot)
	.rule((r) => {
		const { t } = r.vars({ t: Tag })
		return r
			.atom(Tag, { tenant: Session.claim.tenant, id: t.id, itemId: t.itemId, label: t.label })
			.project({ id: t.id, itemId: t.itemId, tenant: Session.claim.tenant, label: t.label })
	})

export const allSummaries = g
	.query("allSummaries", SscRoot)
	.rule((r) => {
		const { s } = r.vars({ s: Summary })
		return r
			.atom(Summary, { tenant: Session.claim.tenant, id: s.id, title: s.title })
			.project({ id: s.id, tenant: Session.claim.tenant, title: s.title })
	})

export const addItems = g.updateProgram(
	"addItems",
	SscRoot,
	g.call,
	g
		.transition(SscRoot)
		.params({ rows: g.relationParam({ id: g.int8, email: Email, status: Status.one, payload: Payload }) })
		.changes((u, p) => [
			u.insert(Item, (r) => {
				const { i } = r.vars({ i: p.rows })
				return r
					.atom(p.rows, { id: i.id, email: i.email, status: i.status, payload: i.payload })
					.project({ tenant: Session.claim.tenant, id: i.id, email: i.email, status: i.status, payload: i.payload })
			})
		]),
	[],
	[],
	() => []
)

export const addTags = g.updateProgram(
	"addTags",
	SscRoot,
	g.call,
	g
		.transition(SscRoot)
		.params({ rows: g.relationParam({ id: g.int8, itemId: g.int8, label: g.str.bytes(32) }) })
		.changes((u, p) => [
			u.insert(Tag, (r) => {
				const { t } = r.vars({ t: p.rows })
				return r
					.atom(p.rows, { id: t.id, itemId: t.itemId, label: t.label })
					.project({ tenant: Session.claim.tenant, id: t.id, itemId: t.itemId, label: t.label })
			})
		]),
	[],
	[],
	() => []
)

export const addSummaries = g.updateProgram(
	"addSummaries",
	SscRoot,
	g.call,
	g
		.transition(SscRoot)
		.params({ rows: g.relationParam({ id: g.int8, title: g.str.bytes(64) }) })
		.changes((u, p) => [
			u.insert(Summary, (r) => {
				const { s } = r.vars({ s: p.rows })
				return r
					.atom(p.rows, { id: s.id, title: s.title })
					.project({ tenant: Session.claim.tenant, id: s.id, title: s.title })
			})
		]),
	[],
	[],
	() => []
)

export const app = g.principal(
	"app",
	SscRoot,
	[Session],
	[allItems, allTags, allSummaries],
	[addItems, addTags, addSummaries],
	[],
	[],
	[
		g.policy(Item, g.tuplesWhere((row) => g.eq(row.tenant, Session.claim.tenant))),
		g.policy(Tag, g.tuplesWhere((row) => g.eq(row.tenant, Session.claim.tenant))),
		g.policy(Summary, g.tuplesWhere((row) => g.eq(row.tenant, Session.claim.tenant)))
	],
	[],
	[]
)

export const ssc_app = g.loginRole("ssc_app", SscRoot, [app], 4, 10_000)
`

const consumerSchemaText = `import * as g from "@bjornpagen/grizzle/schema"
import { PublishedItems } from "./pub.schema.ts"

export const ImportedItem = g.import(
	"ImportedItem",
	{ publication: PublishedItems, definition: g.sameBundle },
	(p) => [p.tenant, p.id, p.email],
	(r) => [r.tenant, r.id]
)
export const SscConsumer = g.schema("SscConsumer", [ImportedItem], [])

export const readImported = g
	.query("readImported", SscConsumer)
	.scans(ImportedItem)
	.rule((r) => {
		const { i } = r.vars({ i: ImportedItem })
		return r.atom(ImportedItem, { tenant: i.tenant, id: i.id, email: i.email }).project({ tenant: i.tenant, id: i.id, email: i.email })
	})

export const reader = g.principal(
	"reader",
	SscConsumer,
	[],
	[readImported],
	[],
	[],
	[],
	[],
	[],
	[]
)

export const consumer_app = g.loginRole("consumer_app", SscConsumer, [reader], 4, 10_000)
export const pubGrant = g.grant(PublishedItems, [reader])
`

const unifiedSchemaText = (
	prefix: "SscUni" | "SscFresh",
	rootLayer: "SscUniRoot" | "SscFresh",
	targetPgSchema: string,
	consolidated: boolean
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const TenantKey = g.refinement("TenantKey", g.str.bytes(32))
export const Kind = g.enumeration("Kind", ["alpha", "beta"])

export const Alpha = g.relation(
	"Alpha",
	{ tenant: TenantKey, id: g.int8, kind: Kind.one },
	(a) => [a.tenant, a.id]
)

export const ${prefix}A = g.schema("${prefix}A", [Alpha], [])${consolidated ? `.pgSchema("${targetPgSchema}")` : ""}

export const Beta = g.relation(
	"Beta",
	{ tenant: TenantKey, id: g.int8, alphaId: g.int8, label: g.str.bytes(32) },
	(b) => [b.tenant, b.id]
)

export const BetaOfAlpha = g.inclusion(
	"BetaOfAlpha",
	g.hidden,
	g.on(Beta, (b) => [b.tenant, b.alphaId]),
	g.on(Alpha, (a) => [a.tenant, a.id])
)

export const ${prefix}B = g.layer("${prefix}B", [${prefix}A], [Beta], [BetaOfAlpha])${consolidated ? `.pgSchema("${targetPgSchema}")` : ""}

export const Auth = g.claims("Auth", { tenant: TenantKey }, g.fromToken)

export const ${rootLayer} = g.layer("${rootLayer}", [${prefix}B], [], [Auth])${consolidated && targetPgSchema !== rootLayer ? `.pgSchema("${targetPgSchema}")` : ""}

export const allAlphas = g
	.query("allAlphas", ${rootLayer})
	.rule((r) => {
		const { a } = r.vars({ a: Alpha })
		return r.atom(Alpha, { tenant: Auth.claim.tenant, id: a.id, kind: a.kind }).project({ id: a.id, tenant: Auth.claim.tenant, kind: a.kind })
	})

export const allBetas = g
	.query("allBetas", ${rootLayer})
	.rule((r) => {
		const { b } = r.vars({ b: Beta })
		return r.atom(Beta, { tenant: Auth.claim.tenant, id: b.id, alphaId: b.alphaId, label: b.label }).project({ id: b.id, alphaId: b.alphaId, tenant: Auth.claim.tenant, label: b.label })
	})

export const addAlphas = g.updateProgram(
	"addAlphas",
	${rootLayer},
	g.call,
	g
		.transition(${rootLayer})
		.params({ rows: g.relationParam({ id: g.int8, kind: Kind.one }) })
		.changes((u, p) => [
			u.insert(Alpha, (r) => {
				const { a } = r.vars({ a: p.rows })
				return r.atom(p.rows, { id: a.id, kind: a.kind }).project({ tenant: Auth.claim.tenant, id: a.id, kind: a.kind })
			})
		]),
	[],
	[],
	() => []
)

export const addBetas = g.updateProgram(
	"addBetas",
	${rootLayer},
	g.call,
	g
		.transition(${rootLayer})
		.params({ rows: g.relationParam({ id: g.int8, alphaId: g.int8, label: g.str.bytes(32) }) })
		.changes((u, p) => [
			u.insert(Beta, (r) => {
				const { b } = r.vars({ b: p.rows })
				return r.atom(p.rows, { id: b.id, alphaId: b.alphaId, label: b.label }).project({ tenant: Auth.claim.tenant, id: b.id, alphaId: b.alphaId, label: b.label })
			})
		]),
	[],
	[],
	() => []
)

export const app = g.principal(
	"app",
	${rootLayer},
	[Auth],
	[allAlphas, allBetas],
	[addAlphas, addBetas],
	[],
	[],
	[
		g.policy(Alpha, g.tuplesWhere((row) => g.eq(row.tenant, Auth.claim.tenant))),
		g.policy(Beta, g.tuplesWhere((row) => g.eq(row.tenant, Auth.claim.tenant)))
	],
	[],
	[]
)

export const app_login = g.loginRole("app_login", ${rootLayer}, [app], 4, 10_000)
`

const pubClientScript = (checkoutRoot: string, dir: string, mode: "seed" | "verify"): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as P from "${dir}/pub.schema.g.js"
import * as C from "${dir}/consumer.schema.g.js"

const reach = {
	tag: "Socket",
	directory: process.env.PGHOST,
	port: Number(process.env.PGPORT),
	database: process.env.PGDATABASE
}

const pubLayer = G.NodeDb.layer({
	login: P.ssc_app,
	deploymentId: "ssc-pub-${mode}",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const conLayer = G.NodeDb.layer({
	login: C.consumer_app,
	deploymentId: "ssc-con-${mode}",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const tA = G.principal(P.ssc_app.roles.app, { Session__tenant: "tenant-a" })
const tB = G.principal(P.ssc_app.roles.app, { Session__tenant: "tenant-b" })
const cWho = G.principal(C.consumer_app.roles.reader, {})

const runPub = (eff) => Effect.runPromise(eff.pipe(G.Deadline.within("20 seconds"), Effect.provide(pubLayer)))
const runCon = (eff) => Effect.runPromise(eff.pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer)))

if (${JSON.stringify(mode)} === "seed") {
	await runPub(G.write(P.addItems, { rows: [{ id: 1n, email: "a@example.com", status: "active", payload: { tag: "note", text: "hello-a" } }] }, tA))
	await runPub(G.write(P.addItems, { rows: [{ id: 2n, email: "b@example.com", status: "archived", payload: { tag: "empty" } }] }, tB))
	await runPub(G.write(P.addTags, { rows: [{ id: 10n, itemId: 1n, label: "ta-1" }] }, tA))
	await runPub(G.write(P.addTags, { rows: [{ id: 20n, itemId: 2n, label: "tb-1" }] }, tB))
	await runPub(G.write(P.addSummaries, { rows: [{ id: 100n, title: "sum-a" }] }, tA))
} else {
	await runPub(G.write(P.addItems, { rows: [{ id: 3n, email: "a2@example.com", status: "active", payload: { tag: "note", text: "post-move" } }] }, tA))
	await runPub(G.write(P.addTags, { rows: [{ id: 30n, itemId: 3n, label: "ta-2" }] }, tA))
}

const itemsA = await runPub(G.read(P.allItems, {}, tA))
const itemsB = await runPub(G.read(P.allItems, {}, tB))
const tagsA = await runPub(G.read(P.allTags, {}, tA))
const sumsA = await runPub(G.read(P.allSummaries, {}, tA))
const imported = await runCon(G.read(C.readImported, {}, cWho))
console.log("SSC_RESULT:" + JSON.stringify({ itemsA, itemsB, tagsA, sumsA, imported }, (_, v) => typeof v === "bigint" ? v.toString() : v))
`

const unifiedClientScript = (
	checkoutRoot: string,
	dir: string,
	mode: "seed" | "verify"
): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/unified.schema.g.js"

const layer = G.NodeDb.layer({
	login: T.app_login,
	deploymentId: "ssc-uni-${mode}",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const tA = G.principal(T.app_login.roles.app, { Auth__tenant: "tenant-a" })
const tB = G.principal(T.app_login.roles.app, { Auth__tenant: "tenant-b" })
const run = (eff) => Effect.runPromise(eff.pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))

if (${JSON.stringify(mode)} === "seed") {
	await run(G.write(T.addAlphas, { rows: [{ id: 1n, kind: "alpha" }] }, tA))
	await run(G.write(T.addAlphas, { rows: [{ id: 2n, kind: "beta" }] }, tB))
	await run(G.write(T.addBetas, { rows: [{ id: 10n, alphaId: 1n, label: "b-a" }] }, tA))
} else {
	await run(G.write(T.addAlphas, { rows: [{ id: 3n, kind: "beta" }] }, tA))
	await run(G.write(T.addBetas, { rows: [{ id: 30n, alphaId: 3n, label: "b-a2" }] }, tA))
}

const alphasA = await run(G.read(T.allAlphas, {}, tA))
const alphasB = await run(G.read(T.allAlphas, {}, tB))
const betasA = await run(G.read(T.allBetas, {}, tA))
console.log(JSON.stringify({ alphasA, alphasB, betasA }, (_, v) => typeof v === "bigint" ? v.toString() : v))
`

const scenarios = [
	"consolidate-into-existing-root",
	"consolidate-into-new-schema",
	"fresh-single-schema"
] as const
type Scenario = (typeof scenarios)[number]

const scenarioBox = finite<Scenario>((source) => source.draw(element(scenarios)))

export const consolidatesMultiLayerInstallationsIntoOnePgSchema = property.exhaust(scenarioBox, {
	box: "fresh multi-layer single-schema install, consolidation into existing root schema, and consolidation into new schema",
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarios] satisfies ReadonlyArray<Reached<Scenario>>,
	check:
		({ db, checkout }, c: Case<Scenario>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-ssc-${scenario}-` })
					yield* Effect.addFinalizer(() =>
						Effect.ignore(Effect.forEach(testRoots, (r) => dropRoles(member, database, r)))
					)
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)

					const q = (sql: string) => rows(member, database, sql)
					const runRaw = (argv: ReadonlyArray<string>) =>
						grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
					const ok = (argv: ReadonlyArray<string>) =>
						Effect.map(runRaw(argv), (r) => {
							assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
							return r
						})
					const tableIdentity = (schemaName: string, tableName: string) =>
						q(
							`SELECT c.oid::text || '|' || c.relfilenode::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${schemaName}' AND c.relname = '${tableName}'`
						)
					const schemaExists = (schemaName: string) =>
						Effect.map(
							q(`SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname = '${schemaName}'`),
							(rs) => rs.length > 0
						)
					const folderSql = (folder: string) =>
						Effect.gen(function* () {
							const names = Arr.sort(
								Arr.filter(yield* fs.readDirectory(folder), Str.endsWith(".sql")),
								Order.String
							)
							return Arr.join(
								yield* Effect.forEach(names, (name) => fs.readFileString(`${folder}/${name}`)),
								"\n"
							)
						})

					if (scenario === "consolidate-into-existing-root") {
						yield* fs.writeFileString(
							`${dir}/grizzle.config.ts`,
							configText(["pub.schema.ts", "consumer.schema.ts"], "[]")
						)
						yield* fs.writeFileString(`${dir}/pub.schema.ts`, existingRootPublisherSchema(false))
						yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumerSchemaText)
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						yield* ok(["ready", "grizzle.config.ts"])

						const seeded = yield* node(
							dir,
							pubClientScript(checkoutRoot, dir, "seed"),
							[],
							member,
							database,
							asSuperuser
						)
						assert.equal(seeded.status, 0, Arr.join(seeded.lines, "\n"))
						assert.ok(
							Str.includes('"email":"a@example.com"')(Arr.join(seeded.lines, "\n")) &&
								Str.includes('"email":"b@example.com"')(Arr.join(seeded.lines, "\n")),
							`seed reads expected rows: ${Arr.join(seeded.lines, "\n")}`
						)

						const itemBefore = yield* tableIdentity("SscOldA", "Item")
						const tagBefore = yield* tableIdentity("SscOldB", "Tag")
						const summaryBefore = yield* tableIdentity("SscRoot", "Summary")
						assert.equal(itemBefore.length, 1, "SscOldA.Item exists before consolidation")
						assert.equal(tagBefore.length, 1, "SscOldB.Tag exists before consolidation")
						assert.equal(summaryBefore.length, 1, "SscRoot.Summary exists before consolidation")

						yield* fs.writeFileString(`${dir}/pub.schema.ts`, existingRootPublisherSchema(true))
						const undeclared = yield* runRaw([
							"migrate",
							"new",
							"grizzle.config.ts",
							"v2_undeclared"
						])
						assert.ok(
							undeclared.status === 1 && Arr.some(undeclared.lines, Str.includes("GZ1016")),
							`consolidation without retirement refuses GZ1016: ${Arr.join(undeclared.lines, "\n")}`
						)

						yield* fs.writeFileString(
							`${dir}/grizzle.config.ts`,
							configText(
								["pub.schema.ts", "consumer.schema.ts"],
								`[{ root: "SscRoot", ordinal: 0 }]`
							)
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "consolidate"])
						const sql = yield* folderSql(`${dir}/migrations/SscRoot/2_consolidate`)
						assert.ok(
							!Str.includes('CREATE SCHEMA "SscRoot"')(sql),
							`must not duplicate CREATE SCHEMA "SscRoot":\n${sql}`
						)
						assert.ok(!Str.includes("DROP TABLE")(sql), `zero DROP TABLE:\n${sql}`)
						assert.ok(!Str.includes("CREATE TABLE")(sql), `zero CREATE TABLE:\n${sql}`)
						assert.ok(
							Str.includes('ALTER DOMAIN "SscOldA"."Email" SET SCHEMA "SscRoot"')(sql) &&
								Str.includes('ALTER DOMAIN "SscOldA"."Status" SET SCHEMA "SscRoot"')(sql) &&
								Str.includes('ALTER DOMAIN "SscOldA"."Payload" SET SCHEMA "SscRoot"')(sql) &&
								Str.includes('ALTER TABLE "SscOldA"."Item" SET SCHEMA "SscRoot"')(sql) &&
								Str.includes('ALTER TABLE "SscOldB"."Tag" SET SCHEMA "SscRoot"')(sql) &&
								Str.includes('DROP SCHEMA "SscOldA"')(sql) &&
								Str.includes('DROP SCHEMA "SscOldB"')(sql),
							`expected zero-copy SET SCHEMA + DROP SCHEMA statements:\n${sql}`
						)

						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["drain", "grizzle.config.ts", "ssc-pub-seed"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						yield* ok(["ready", "grizzle.config.ts"])

						const itemAfter = yield* tableIdentity("SscRoot", "Item")
						const tagAfter = yield* tableIdentity("SscRoot", "Tag")
						const summaryAfter = yield* tableIdentity("SscRoot", "Summary")
						assert.deepEqual(itemAfter, itemBefore, "Item preserved pg_class.oid and relfilenode")
						assert.deepEqual(tagAfter, tagBefore, "Tag preserved pg_class.oid and relfilenode")
						assert.deepEqual(
							summaryAfter,
							summaryBefore,
							"Summary preserved pg_class.oid and relfilenode"
						)
						assert.equal(yield* schemaExists("SscOldA"), false, "SscOldA dropped")
						assert.equal(yield* schemaExists("SscOldB"), false, "SscOldB dropped")
						assert.equal(yield* schemaExists("SscRoot"), true, "SscRoot stands")

						const verified = yield* node(
							dir,
							pubClientScript(checkoutRoot, dir, "verify"),
							[],
							member,
							database,
							asSuperuser
						)
						assert.equal(verified.status, 0, Arr.join(verified.lines, "\n"))
						const out = Arr.join(verified.lines, "\n")
						const resultLine = Arr.findFirst(verified.lines, Str.startsWith("SSC_RESULT:")).pipe(
							(o) => (o._tag === "Some" ? Str.slice("SSC_RESULT:".length)(o.value) : "{}")
						)
						const parsed: unknown = JSON.parse(resultLine)
						assert.ok(
							typeof parsed === "object" && parsed !== null,
							`expected JSON output from verify script: ${out}`
						)
						const itemsA: unknown = Reflect.get(parsed, "itemsA")
						const itemsB: unknown = Reflect.get(parsed, "itemsB")
						const tagsA: unknown = Reflect.get(parsed, "tagsA")
						const sumsA: unknown = Reflect.get(parsed, "sumsA")
						const imported: unknown = Reflect.get(parsed, "imported")
						assert.ok(
							Arr.isArray(itemsA) &&
								itemsA.length === 2 &&
								Arr.isArray(itemsB) &&
								itemsB.length === 1 &&
								Arr.isArray(tagsA) &&
								tagsA.length === 2 &&
								Arr.isArray(sumsA) &&
								sumsA.length === 1 &&
								Arr.isArray(imported) &&
								imported.length === 3,
							`expected strict RLS tenant isolation (itemsA=2, itemsB=1, tagsA=2, sumsA=1) and publication read (imported=3): ${out}`
						)
						assert.ok(
							Str.includes('"email":"a@example.com"')(JSON.stringify(itemsA)) &&
								Str.includes('"email":"a2@example.com"')(JSON.stringify(itemsA)) &&
								!Str.includes('"email":"b@example.com"')(JSON.stringify(itemsA)) &&
								Str.includes('"email":"b@example.com"')(JSON.stringify(itemsB)) &&
								!Str.includes('"email":"a@example.com"')(JSON.stringify(itemsB)),
							`tenant RLS must isolate tenant-a and tenant-b rows strictly: ${out}`
						)
						return
					}

					if (scenario === "consolidate-into-new-schema") {
						yield* fs.writeFileString(
							`${dir}/grizzle.config.ts`,
							configText(["unified.schema.ts"], "[]")
						)
						yield* fs.writeFileString(
							`${dir}/unified.schema.ts`,
							unifiedSchemaText("SscUni", "SscUniRoot", "SscUnified", false)
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

						const seeded = yield* node(
							dir,
							unifiedClientScript(checkoutRoot, dir, "seed"),
							[],
							member,
							database,
							asSuperuser
						)
						assert.equal(seeded.status, 0, Arr.join(seeded.lines, "\n"))

						const alphaBefore = yield* tableIdentity("SscUniA", "Alpha")
						const betaBefore = yield* tableIdentity("SscUniB", "Beta")

						yield* fs.writeFileString(
							`${dir}/grizzle.config.ts`,
							configText(["unified.schema.ts"], `[{ root: "SscUniRoot", ordinal: 0 }]`)
						)
						yield* fs.writeFileString(
							`${dir}/unified.schema.ts`,
							unifiedSchemaText("SscUni", "SscUniRoot", "SscUnified", true)
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "unify"])
						const sql = yield* folderSql(`${dir}/migrations/SscUniRoot/2_unify`)
						assert.ok(
							Str.includes('CREATE SCHEMA "SscUnified"')(sql) &&
								!Str.includes("DROP TABLE")(sql) &&
								Str.includes('ALTER TABLE "SscUniA"."Alpha" SET SCHEMA "SscUnified"')(sql) &&
								Str.includes('ALTER TABLE "SscUniB"."Beta" SET SCHEMA "SscUnified"')(sql) &&
								Str.includes('DROP SCHEMA "SscUniA"')(sql) &&
								Str.includes('DROP SCHEMA "SscUniB"')(sql) &&
								Str.includes('DROP SCHEMA "SscUniRoot"')(sql),
							`expected brand-new target schema consolidation SQL:\n${sql}`
						)

						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["drain", "grizzle.config.ts", "ssc-uni-seed"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						yield* ok(["ready", "grizzle.config.ts"])

						assert.deepEqual(
							yield* tableIdentity("SscUnified", "Alpha"),
							alphaBefore,
							"Alpha preserved oid and relfilenode"
						)
						assert.deepEqual(
							yield* tableIdentity("SscUnified", "Beta"),
							betaBefore,
							"Beta preserved oid and relfilenode"
						)
						assert.equal(yield* schemaExists("SscUniA"), false, "SscUniA dropped")
						assert.equal(yield* schemaExists("SscUniB"), false, "SscUniB dropped")
						assert.equal(yield* schemaExists("SscUniRoot"), false, "SscUniRoot dropped")
						assert.equal(yield* schemaExists("SscUnified"), true, "SscUnified stands")

						const verified = yield* node(
							dir,
							unifiedClientScript(checkoutRoot, dir, "verify"),
							[],
							member,
							database,
							asSuperuser
						)
						assert.equal(verified.status, 0, Arr.join(verified.lines, "\n"))
						const out = Arr.join(verified.lines, "\n")
						assert.ok(
							Str.includes('"label":"b-a"')(out) && Str.includes('"label":"b-a2"')(out),
							`preserved and new rows pass RLS in SscUnified: ${out}`
						)
						return
					}

					yield* fs.writeFileString(
						`${dir}/grizzle.config.ts`,
						configText(["unified.schema.ts"], "[]")
					)
					yield* fs.writeFileString(
						`${dir}/unified.schema.ts`,
						unifiedSchemaText("SscFresh", "SscFresh", "SscFresh", true)
					)
					yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
					const sql = yield* folderSql(`${dir}/migrations/SscFresh/1_init`)
					assert.ok(
						Str.includes('CREATE SCHEMA "SscFresh"')(sql) &&
							!Str.includes('CREATE SCHEMA "SscFreshA"')(sql) &&
							!Str.includes('CREATE SCHEMA "SscFreshB"')(sql) &&
							Str.includes('CREATE SCHEMA "__grizzle__SscFresh"')(sql),
						`fresh single-schema SQL creates only SscFresh and bookkeeping schema:\n${sql}`
					)
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					yield* ok(["ready", "grizzle.config.ts"])
					assert.equal(yield* schemaExists("SscFresh"), true, "SscFresh exists")
					assert.equal(yield* schemaExists("SscFreshA"), false, "SscFreshA never created")
					assert.equal(yield* schemaExists("SscFreshB"), false, "SscFreshB never created")

					const freshRun = yield* node(
						dir,
						unifiedClientScript(checkoutRoot, dir, "seed"),
						[],
						member,
						database,
						asSuperuser
					)
					assert.equal(freshRun.status, 0, Arr.join(freshRun.lines, "\n"))
					assert.ok(
						Str.includes('"label":"b-a"')(Arr.join(freshRun.lines, "\n")),
						`fresh single-schema reads/writes/RLS pass: ${Arr.join(freshRun.lines, "\n")}`
					)
				})
			),
	oracle: {
		kind: "postgresql",
		name: "PostgreSQL 19 pg_class.oid/relfilenode, pg_namespace, grizzle ready, and live generated client reads/writes/RLS/publications"
	},
	kept: [],
	kills: []
})
