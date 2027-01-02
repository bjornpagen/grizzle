/**
 * Live PostgreSQL 19 end-to-end verification of content-addressed `g.load` staging tables (`Grizzle.Lower.LoadStage`:
 * `stageObj`, `stageKeyObj`, `paramsObj`, `paramsKeyObj`) when a base table or guarded `g.load` evolves under an open
 * `ServesBeside` compatibility window:
 *
 * - `load-add-column-serves-beside`:
 *   1. v1 installs `LoadAdd.Item(id, code)` with a `g.load` (`g.tuplesOf(Item)`) program `loadItems` and seeds row 1
 *      via the v1 generated client.
 *   2. v2 adds NOT NULL column `tag: g.str.bytes(32)` to `Item`. Verifies `grizzle plan` and `grizzle migrate new`
 *      with `--fill LoadAdd.Item.tag="default-tag"` (no `--contract`, open `ServesBeside` window) succeed cleanly with
 *      zero `GZ0920`, emit a NEW content-addressed `st__<new>` staging table beside `st__<old>`, keep
 *      `DEFAULT E'default-tag'` alive on `Item`, and apply cleanly on PG19.
 *   3. Verifies BOTH v1's retained `g.load` client (COPYing `(id, code)` into `st__<old>` and omitting `tag`, filled
 *      by the kept `DEFAULT`) AND v2's `g.load` client (COPYing `(id, code, tag)` into `st__<new>`) commit cleanly on
 *      live PG19, and that `--contract` closes the window cleanly afterward.
 * - `guarded-load-scalar-param-change`:
 *   1. v1 installs a guarded `g.load` (`commitGuarded`) with scalar parameters `(task, holder)` and relation input
 *      `entries: g.tuplesOf(Entry)`, creating both an input stage `st__*` and a parameter stage `st__*`.
 *   2. v2 adds NOT NULL `Entry.note` (`--fill`) and a third scalar parameter `epoch: g.int8` (`Claim.epoch`,
 *      `Ended.epoch` via `--fill`) under `ServesBeside`. Verifies `grizzle plan` and `grizzle migrate new` succeed with
 *      zero `GZ0920`, create new input and parameter `st__*` tables beside the v1 ones (4 `st__*` tables total), apply
 *      cleanly on PG19, and BOTH retained v1 `commitGuarded` AND v2 `commitGuarded` commit cleanly.
 *
 * - `reader-barrier-view-add-column`:
 *   1. v1 installs `LoadAdd.Item(id, code)` alongside a `g.guarded(ItemSummary)` released derived relation served
 *      through a `g.psqlLogin` (`ReaderBarrierView` `"__grizzle__LoadAdd__read"."ItemSummary"`) and seeds rows via
 *      `g.load`.
 *   2. v2 adds NOT NULL column `tag: g.str.bytes(32)` to `Item` via `--fill` while `ItemSummary`'s SQL stays unchanged.
 *      Verifies `grizzle plan` and `grizzle migrate new` succeed with zero `GZ0920 ViewIdentityLost`, emit zero
 *      `DROP VIEW` of `ItemSummary`, apply cleanly on live PG19 preserving `ItemSummary`'s `pg_class.oid`, and keep
 *      `ItemSummary` readable with exact rows after migration.
 *
 * Oracle: PostgreSQL 19 `pg_class` (`__grizzle__LoadAdd.st__*`, `__grizzle__LoadAdd__read."ItemSummary"`,
 * `pg_class.oid`), `pg_attrdef`, live retained v1 and current v2 `G.load` clients, and CLI exit codes (zero `GZ0920`).
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the g.load add-column migration test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-load-add-column",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "LoadAdd"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["load-add.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const itemSchema = (hasTag: boolean): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation(
	"Item",
	{
		id: g.int8,
		code: g.str.bytes(64)${hasTag ? ",\n\t\ttag: g.str.bytes(32)" : ""}
	},
	(i) => [i.id]
)

export const ${root} = g.schema("${root}", [Item], [])

export const allItems = g.query("allItems", ${root}).scans(Item).rule((r) => {
	const { i } = r.vars({ i: Item })
	return r
		.atom(Item, { id: i.id, code: i.code${hasTag ? ", tag: i.tag" : ""} })
		.project({ id: i.id, code: i.code${hasTag ? ", tag: i.tag" : ""} })
})

export const loadItems = g.updateProgram(
	"loadItems",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ rows: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.rows)]),
	[],
	[],
	() => []
)

export const app = g.principal(
	"app",
	${root},
	[],
	[allItems],
	[loadItems],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const load_app = g.loginRole("load_app", ${root}, [app], 4, 10_000)
`

const guardedSchema = (v2: boolean): string => `import * as g from "@bjornpagen/grizzle/schema"

const Name = g.str.bytes(64)

export const Claim = g.relation(
	"Claim",
	{ task: Name, holder: Name${v2 ? ", epoch: g.int8" : ""} },
	(c) => [c.task]
)

export const Ended = g.relation(
	"Ended",
	{ task: Name, holder: Name${v2 ? ", epoch: g.int8" : ""} },
	(e) => [e.task]
)

export const Entry = g.relation(
	"Entry",
	{ release: Name, item: Name${v2 ? ", note: g.str.bytes(32)" : ""} },
	(e) => [e.release, e.item]
)

export const ${root} = g.schema("${root}", [Claim, Ended, Entry], [])

export const commitGuarded = g.updateProgram(
	"commitGuarded",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ task: Name, holder: Name${v2 ? ", epoch: g.int8" : ""}, entries: g.tuplesOf(Entry) })
		.changes((u, p) => [
			u.insert(Ended, (r) =>
				r
					.atom(Claim, { task: p.task, holder: p.holder${v2 ? ", epoch: p.epoch" : ""} })
					.select(r.antijoin(Ended, { task: p.task }))
					.project({ task: p.task, holder: p.holder${v2 ? ", epoch: p.epoch" : ""} })
			),
			u.insert(Entry, (r) => {
				const { q } = r.vars({ q: p.entries })
				return r
					.atom(p.entries, { release: q.release, item: q.item${v2 ? ", note: q.note" : ""} })
					.atom(Claim, { task: p.task, holder: p.holder${v2 ? ", epoch: p.epoch" : ""} })
					.select(r.antijoin(Ended, { task: p.task }))
					.project({ release: q.release, item: q.item${v2 ? ", note: q.note" : ""} })
			})
		]),
	[],
	[],
	() => []
)

export const app = g.principal(
	"app",
	${root},
	[],
	[],
	[commitGuarded],
	[],
	[],
	[g.policy(Claim, g.allTuples), g.policy(Ended, g.allTuples), g.policy(Entry, g.allTuples)],
	[],
	[]
)

export const load_app = g.loginRole("load_app", ${root}, [app], 4, 10_000)
`

const readerBarrierSchema = (
	hasTag: boolean
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Bucket = g.relation(
	"Bucket",
	{
		id: g.int8,
		label: g.str.bytes(64)
	},
	(b) => [b.id]
)

export const Item = g.relation(
	"Item",
	{
		id: g.int8,
		bucketId: g.int8,
		code: g.str.bytes(64)${hasTag ? ",\n\t\ttag: g.str.bytes(32)" : ""}
	},
	(i) => [i.id]
)

export const ActiveItem = g.derivedRelationKeyed(
	"ActiveItem",
	(r) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, { id: i.id, bucketId: i.bucketId, code: i.code${hasTag ? ", tag: i.tag" : ""} })
			.project({ id: i.id, bucketId: i.bucketId, code: i.code${hasTag ? ", tag: i.tag" : ""} })
	},
	(i) => [i.id]
)

export const ItemSummary = g.derivedRelationKeyed(
	"ItemSummary",
	(r) => {
		const { b } = r.vars({ b: Bucket })
		return r
			.atom(Bucket, { id: b.id, label: b.label })
			.select(r.antijoin(ActiveItem, { bucketId: b.id }))
			.project({ id: b.id, label: b.label })
	},
	(s) => [s.id]
)

export const ${root} = g.schema("${root}", [Bucket, Item, ActiveItem, ItemSummary], [])

export const loadItems = g.updateProgram(
	"loadItems",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ rows: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.rows)]),
	[],
	[],
	() => []
)

export const app = g.principal(
	"app",
	${root},
	[],
	[],
	[loadItems],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const analyst = g.principal(
	"analyst",
	${root},
	[],
	[],
	[],
	[g.guarded(ItemSummary)],
	[],
	[],
	[],
	[]
)

export const load_app = g.loginRole("load_app", ${root}, [app], 4, 10_000)
export const sql_reader = g.psqlLogin("sql_reader", ${root}, [analyst], 4, 10_000)
`

const clientScript = (checkoutRoot: string, modulePath: string, deploymentId: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${modulePath}"

const req = JSON.parse(process.argv[process.argv.length - 1])
const who = G.principal(T.load_app.roles.app, {})
const layer = G.NodeDb.layer({
	login: T.load_app,
	deploymentId: "${deploymentId}",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const runOp = () => {
	if (req.op === "loadItems") {
		const docs = req.docs.map((d) => ({
			rows: d.rows.map((r) => ({
				...r,
				id: BigInt(r.id),
				...(r.bucketId !== undefined ? { bucketId: BigInt(r.bucketId) } : {})
			}))
		}))
		return G.load(T.loadItems, {}, docs, who)
	}
	if (req.op === "allItems") {
		return G.read(T.allItems, {}, who)
	}
	if (req.op === "commitGuarded") {
		const params =
			req.params.epoch !== undefined
				? { ...req.params, epoch: BigInt(req.params.epoch) }
				: req.params
		return G.load(T.commitGuarded, params, req.docs, who)
	}
	throw new Error("unknown op " + req.op)
}

const r = await Effect.runPromise(
	Effect.result(runOp()).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer))
)
if (r._tag === "Success") {
	console.log(
		JSON.stringify({ ok: true, value: r.success }, (_, v) =>
			typeof v === "bigint" ? v.toString() : v
		)
	)
} else {
	console.log(
		JSON.stringify({
			ok: false,
			tag: r.failure._tag,
			message: String(r.failure.message ?? r.failure)
		})
	)
}
`

const readFolderSql = Effect.fn("readFolderSql")(function* (folderDir: string) {
	const fs = yield* FileSystem.FileSystem
	const names = Arr.sort(
		Arr.filter(yield* fs.readDirectory(folderDir), Str.endsWith(".sql")),
		Order.String
	)
	return yield* Effect.forEach(names, (name) =>
		Effect.map(fs.readFileString(`${folderDir}/${name}`), (sql) => ({ name, sql }))
	)
})

const runOk = Effect.fn("runOk")(function* (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) {
	const r = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
	assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
	return r
})

const scenarioKinds = [
	"load-add-column-serves-beside",
	"guarded-load-scalar-param-change",
	"reader-barrier-view-add-column"
] as const
type ScenarioKind = (typeof scenarioKinds)[number]

const scenarioBox = finite<ScenarioKind>((source) => source.draw(element(scenarioKinds)))

export const loadStagingTablesAddColumnServesBesideOnPg19 = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioKinds] satisfies ReadonlyArray<Reached<ScenarioKind>>,
	check:
		({ db, checkout }, c: Case<ScenarioKind>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-load-add-${scenario}-` })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

					const q = (sql: string) => rows(member, database, sql)
					const ok = (argv: ReadonlyArray<string>) =>
						runOk(checkoutRoot, dir, argv, member, database)
					const callClient = (modulePath: string, deploymentId: string, payload: unknown) =>
						Effect.map(
							node(
								dir,
								clientScript(checkoutRoot, modulePath, deploymentId),
								[JSON.stringify(payload)],
								member,
								database,
								asSuperuser
							),
							(ran) => {
								assert.equal(
									ran.status,
									0,
									`client exited ${ran.status}: ${Arr.join(ran.lines, "\n")}`
								)
								return Arr.join(ran.lines, "\n")
							}
						)
					const stageTables = () =>
						q(
							`SELECT c.relname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '__grizzle__${root}' AND c.relkind = 'r' AND c.relname LIKE 'st\\_\\_%' ORDER BY c.relname`
						)
					const genCount = () => q(`SELECT count(*) FROM ${internals}.generation`)
					const v1Mod = `${dir}/load-add.v1.schema.g.js`
					const v2Mod = `${dir}/load-add.schema.g.js`

					if (scenario === "load-add-column-serves-beside") {
						yield* fs.writeFileString(`${dir}/load-add.schema.ts`, itemSchema(false))
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

						yield* fs.copyFile(v2Mod, v1Mod)

						const v1Stages = yield* stageTables()
						assert.equal(
							v1Stages.length,
							1,
							`v1 creates 1 st__* staging table: ${Arr.join(v1Stages, ", ")}`
						)
						const oldStage = v1Stages[0]
						assert.ok(oldStage !== undefined, "v1 stage table name present")

						const seedV1 = yield* callClient(v1Mod, "load-v1", {
							op: "loadItems",
							docs: [{ rows: [{ id: 1, code: "seed-v1" }] }]
						})
						assert.ok(
							Str.includes('"ok":true')(seedV1) && Str.includes('"tag":"committed"')(seedV1),
							`v1 g.load commits seed row: ${seedV1}`
						)

						const oidBefore = yield* q(
							`SELECT c.oid::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Item'`
						)

						yield* fs.writeFileString(`${dir}/load-add.schema.ts`, itemSchema(true))

						const planned = yield* ok([
							"plan",
							"grizzle.config.ts",
							"--fill",
							`${root}.Item.tag="default-tag"`
						])
						assert.ok(
							!Arr.some(planned.lines, Str.includes("GZ0920")),
							`grizzle plan succeeds without GZ0920: ${Arr.join(planned.lines, "\n")}`
						)

						const drafted = yield* ok([
							"migrate",
							"new",
							"grizzle.config.ts",
							"v2_add_tag",
							"--fill",
							`${root}.Item.tag="default-tag"`
						])
						assert.ok(
							!Arr.some(drafted.lines, Str.includes("GZ0920")),
							`grizzle migrate new succeeds without GZ0920: ${Arr.join(drafted.lines, "\n")}`
						)

						const v2Files = yield* readFolderSql(`${dir}/migrations/${root}/2_v2_add_tag`)
						const v2Sql = Arr.join(
							Arr.map(v2Files, (f) => f.sql),
							"\n"
						)
						assert.ok(
							Str.includes(
								`ADD COLUMN "tag" text CONSTRAINT "tag__not_null" NOT NULL DEFAULT E'default-tag'`
							)(v2Sql) &&
								!Str.includes(`ALTER COLUMN "tag" DROP DEFAULT`)(v2Sql) &&
								Str.includes(`CREATE UNLOGGED TABLE "__grizzle__${root}".st__`)(v2Sql) &&
								!Str.includes(`DROP TABLE "__grizzle__${root}".${oldStage}`)(v2Sql),
							`v2 keeps DEFAULT on Item and installs a new st__* beside ${oldStage}:\n${v2Sql}`
						)

						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(yield* genCount(), ["2"], "v2 generation committed")

						const oidAfter = yield* q(
							`SELECT c.oid::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Item'`
						)
						assert.deepEqual(oidAfter, oidBefore, "v2 altered Item in place preserving OID")

						const v2Stages = yield* stageTables()
						assert.equal(
							v2Stages.length,
							2,
							`v2 installs st__<new> beside st__<old> (${oldStage}): ${Arr.join(v2Stages, ", ")}`
						)
						assert.ok(
							Arr.contains(v2Stages, oldStage),
							`v1 staging table ${oldStage} remains installed beside st__<new>`
						)

						const defaultCount = yield* q(
							`SELECT count(*) FROM pg_catalog.pg_attrdef d JOIN pg_catalog.pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum JOIN pg_catalog.pg_class c ON c.oid = d.adrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Item' AND a.attname = 'tag'`
						)
						assert.deepEqual(defaultCount, ["1"], "Item.tag DEFAULT stays live during ServesBeside")

						const fromV1 = yield* callClient(v1Mod, "load-v1", {
							op: "loadItems",
							docs: [{ rows: [{ id: 2, code: "from-v1" }] }]
						})
						assert.ok(
							Str.includes('"ok":true')(fromV1) &&
								Str.includes('"tag":"committed"')(fromV1) &&
								Str.includes('"tag":"Applied"')(fromV1),
							`retained v1 g.load commits via st__<old> + kept DEFAULT: ${fromV1}`
						)

						const fromV2 = yield* callClient(v2Mod, "load-v2", {
							op: "loadItems",
							docs: [{ rows: [{ id: 3, code: "from-v2", tag: "explicit-v2" }] }]
						})
						assert.ok(
							Str.includes('"ok":true')(fromV2) &&
								Str.includes('"tag":"committed"')(fromV2) &&
								Str.includes('"tag":"Applied"')(fromV2),
							`v2 g.load commits via st__<new>: ${fromV2}`
						)

						const storedOpen = yield* q(
							`SELECT id || '|' || code || '|' || tag FROM "${root}"."Item" ORDER BY id`
						)
						assert.deepEqual(
							storedOpen,
							["1|seed-v1|default-tag", "2|from-v1|default-tag", "3|from-v2|explicit-v2"],
							"seed row, retained v1 g.load row, and v2 g.load row all present with exact tags"
						)

						yield* ok(["drain", "grizzle.config.ts", "load-v1"])
						yield* ok(["migrate", "new", "grizzle.config.ts", "v3_contract", "--contract"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(yield* genCount(), ["3"], "v3 --contract committed")

						const afterContract = yield* callClient(v2Mod, "load-v2", {
							op: "loadItems",
							docs: [{ rows: [{ id: 4, code: "after-contract", tag: "v3-tag" }] }]
						})
						assert.ok(
							Str.includes('"ok":true')(afterContract) &&
								Str.includes('"tag":"committed"')(afterContract),
							`v2 g.load commits after --contract: ${afterContract}`
						)

						const readAll = yield* callClient(v2Mod, "load-v2", { op: "allItems" })
						assert.ok(
							Str.includes('"ok":true')(readAll) &&
								Str.includes('"from-v1"')(readAll) &&
								Str.includes('"explicit-v2"')(readAll) &&
								Str.includes('"v3-tag"')(readAll),
							`v2 query reads all rows across v1/v2/post-contract loads: ${readAll}`
						)
						return
					}

					if (scenario === "reader-barrier-view-add-column") {
						yield* fs.writeFileString(`${dir}/load-add.schema.ts`, readerBarrierSchema(false))
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

						yield* q(
							`INSERT INTO "${root}"."Bucket" (id, label) VALUES (1, 'has-items'), (2, 'empty-bucket')`
						)
						const seedV1 = yield* callClient(v2Mod, "load-v1", {
							op: "loadItems",
							docs: [{ rows: [{ id: 1, bucketId: 1, code: "alpha" }] }]
						})
						assert.ok(
							Str.includes('"ok":true')(seedV1) && Str.includes('"tag":"committed"')(seedV1),
							`v1 g.load commits seed rows: ${seedV1}`
						)

						const viewOidBefore = yield* q(
							`SELECT c.oid::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '__grizzle__${root}__read' AND c.relname = 'ItemSummary'`
						)
						assert.equal(viewOidBefore.length, 1, "v1 installs ItemSummary ReaderBarrierView")

						yield* fs.writeFileString(`${dir}/load-add.schema.ts`, readerBarrierSchema(true))

						const plannedRb = yield* ok([
							"plan",
							"grizzle.config.ts",
							"--fill",
							`${root}.Item.tag="default-tag"`
						])
						assert.ok(
							!Arr.some(plannedRb.lines, Str.includes("GZ0920")),
							`reader-barrier plan succeeds without GZ0920: ${Arr.join(plannedRb.lines, "\n")}`
						)

						const draftedRb = yield* ok([
							"migrate",
							"new",
							"grizzle.config.ts",
							"v2_add_tag",
							"--fill",
							`${root}.Item.tag="default-tag"`
						])
						assert.ok(
							!Arr.some(draftedRb.lines, Str.includes("GZ0920")),
							`reader-barrier migrate new succeeds without GZ0920: ${Arr.join(draftedRb.lines, "\n")}`
						)

						const rbFiles = yield* readFolderSql(`${dir}/migrations/${root}/2_v2_add_tag`)
						const rbSql = Arr.join(
							Arr.map(rbFiles, (f) => f.sql),
							"\n"
						)
						const addColIdx = Str.indexOf(
							`ADD COLUMN "tag" text CONSTRAINT "tag__not_null" NOT NULL DEFAULT E'default-tag'`
						)(rbSql)
						const grantTagIdx = Str.indexOf(
							`GRANT SELECT ("tag") ON TABLE "${root}"."Item" TO "${root}__reader_owner";`
						)(rbSql)
						const replaceViewIdx = Str.indexOf(
							`CREATE OR REPLACE VIEW "__grizzle__${root}__read"."ItemSummary"`
						)(rbSql)
						assert.ok(
							!Str.includes(`DROP VIEW "__grizzle__${root}__read"."ItemSummary"`)(rbSql) &&
								Option.isSome(addColIdx) &&
								Option.isSome(grantTagIdx) &&
								Option.isSome(replaceViewIdx) &&
								addColIdx.value < grantTagIdx.value &&
								grantTagIdx.value < replaceViewIdx.value,
							`v2 emits ADD COLUMN < GRANT SELECT(tag) < CREATE OR REPLACE VIEW with zero DROP VIEW:\n${rbSql}`
						)

						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(yield* genCount(), ["2"], "reader-barrier v2 generation committed")

						const viewOidAfter = yield* q(
							`SELECT c.oid::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '__grizzle__${root}__read' AND c.relname = 'ItemSummary'`
						)
						assert.deepEqual(
							viewOidAfter,
							viewOidBefore,
							"v2 preserves ItemSummary ReaderBarrierView OID via ReplaceView"
						)

						const summaryRows = yield* q(
							`SELECT id || '|' || label FROM "__grizzle__${root}__read"."ItemSummary" ORDER BY id`
						)
						assert.deepEqual(
							summaryRows,
							["2|empty-bucket"],
							"ItemSummary ReaderBarrierView reads exact rows after migration"
						)
						return
					}

					yield* fs.writeFileString(`${dir}/load-add.schema.ts`, guardedSchema(false))
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					yield* fs.copyFile(v2Mod, v1Mod)

					const v1GuardedStages = yield* stageTables()
					assert.equal(
						v1GuardedStages.length,
						2,
						`v1 guarded g.load creates 1 input stage + 1 params stage: ${Arr.join(v1GuardedStages, ", ")}`
					)

					yield* q(
						`INSERT INTO "${root}"."Claim" (task, holder) VALUES ('t-v1', 'h1'), ('t-v2', 'h1')`
					)

					yield* fs.writeFileString(`${dir}/load-add.schema.ts`, guardedSchema(true))

					const plannedGuarded = yield* ok([
						"plan",
						"grizzle.config.ts",
						"--fill",
						`${root}.Claim.epoch=0`,
						"--fill",
						`${root}.Ended.epoch=0`,
						"--fill",
						`${root}.Entry.note="init"`
					])
					assert.ok(
						!Arr.some(plannedGuarded.lines, Str.includes("GZ0920")),
						`guarded g.load plan succeeds without GZ0920: ${Arr.join(plannedGuarded.lines, "\n")}`
					)

					yield* ok([
						"migrate",
						"new",
						"grizzle.config.ts",
						"v2_guarded_evolve",
						"--fill",
						`${root}.Claim.epoch=0`,
						"--fill",
						`${root}.Ended.epoch=0`,
						"--fill",
						`${root}.Entry.note="init"`
					])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					assert.deepEqual(yield* genCount(), ["2"], "guarded v2 generation committed")

					const v2GuardedStages = yield* stageTables()
					assert.equal(
						v2GuardedStages.length,
						4,
						`v2 guarded g.load creates new input stage + new params stage beside v1 stages: ${Arr.join(v2GuardedStages, ", ")}`
					)
					for (const prev of v1GuardedStages) {
						assert.ok(
							Arr.contains(v2GuardedStages, prev),
							`v1 stage ${prev} stays installed beside new v2 stages`
						)
					}

					const guardedV1 = yield* callClient(v1Mod, "load-v1", {
						op: "commitGuarded",
						params: { task: "t-v1", holder: "h1" },
						docs: [{ entries: [{ release: "r1", item: "i1" }] }]
					})
					assert.ok(
						Str.includes('"ok":true')(guardedV1) &&
							Str.includes('"tag":"committed"')(guardedV1) &&
							Str.includes('"tag":"Applied"')(guardedV1),
						`retained v1 guarded g.load commits beside v2: ${guardedV1}`
					)

					const guardedV2 = yield* callClient(v2Mod, "load-v2", {
						op: "commitGuarded",
						params: { task: "t-v2", holder: "h1", epoch: 0 },
						docs: [{ entries: [{ release: "r2", item: "i2", note: "v2-note" }] }]
					})
					assert.ok(
						Str.includes('"ok":true')(guardedV2) &&
							Str.includes('"tag":"committed"')(guardedV2) &&
							Str.includes('"tag":"Applied"')(guardedV2),
						`v2 guarded g.load commits with new params stage + new input stage: ${guardedV2}`
					)

					const storedEntries = yield* q(
						`SELECT release || '|' || item || '|' || note FROM "${root}"."Entry" ORDER BY release, item`
					)
					assert.deepEqual(
						storedEntries,
						["r1|i1|init", "r2|i2|v2-note"],
						"both retained v1 and v2 guarded g.load entries committed with exact notes"
					)
					const storedEnded = yield* q(
						`SELECT task || '|' || holder || '|' || epoch FROM "${root}"."Ended" ORDER BY task`
					)
					assert.deepEqual(
						storedEnded,
						["t-v1|h1|0", "t-v2|h1|0"],
						"both retained v1 and v2 guarded g.load Ended rows committed with epoch = 0"
					)
				})
			),
	oracle: {
		kind: "specification",
		name: "Grizzle.Lower.LoadStage content-addressed st__* input and parameter staging tables under ServesBeside online ADD COLUMN --fill"
	},
	box: "(scenario: load-add-column-serves-beside | guarded-load-scalar-param-change | reader-barrier-view-add-column)",
	kept: [],
	kills: []
})
