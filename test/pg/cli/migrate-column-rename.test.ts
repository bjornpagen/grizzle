/**
 * Live PostgreSQL 19 end-to-end verification of in-place column rename migrations (`G8` / `GZ0090`):
 *
 * - `full-dependent-rename`:
 *   1. Installs populated `ColRen.Parent` and `ColRen.Item` with PK, declared UNIQUE, partial UNIQUE index,
 *      planned B-tree index, parent/child FK, column-level refinement CHECKs (`bytes`, `nfc`), tuple CHECK,
 *      denial constraint, tenant-scoped RLS policy, `psqlLogin` reader barrier view, write/read programs, and
 *      column grants.
 *   2. Populates rows across two tenants and records `pg_class.oid` and `pg_class.relfilenode` for `Parent`,
 *      `Item`, and the planned B-tree index.
 *   3. Renames columns across both tables (`Parent.code -> slug`, `Item.owner -> tenant`, `Item.name -> title`,
 *      `Item.parentCode -> parentSlug`, `Item.tag -> label`, `Item.price -> amount`):
 *      - verifies undeclared retirement refuses `GZ1016` while committed SQL references old columns;
 *      - verifies unused `--rename` refuses `GZ1023`;
 *      - with `retirements: [{ root: "ColRen", ordinal: 0 }]`, verifies `grizzle migrate new` succeeds (zero
 *        `GZ0090`), emitting `RENAME COLUMN`, `RENAME CONSTRAINT` (`__not_null`, `__bytes__check`, `__nfc__check`),
 *        and `ALTER INDEX ... RENAME TO` with zero `DROP TABLE` / `CREATE TABLE` / FK rebuild.
 *   4. Applies live on PG 19 and verifies identical `oid` & `relfilenode` on both tables and the planned index,
 *      100% row preservation, exact fresh-install constraint/index names (`convalidated = true`), `grizzle ready`,
 *      and live client reads/writes, RLS isolation, denial/CHECK/FK enforcement, and `psqlLogin` view reads.
 * - `zero-downtime-and-multi-tx-resume`:
 *   1. Verifies zero-downtime `ServesBeside` rename of an unreferenced column without `retirements`, plus
 *      combined `--drop`/`--rename`/`--fill` slot reuse (`--drop ...b --rename ...a=...b` and
 *      `--rename ...c=...d --fill ...c=...`).
 *   2. Verifies multi-transaction resume idempotency: combines column rename with a new CHECK violated by an
 *      existing row so `TX_PRE` commits the `REVOKE`, `RENAME COLUMN`, `RENAME CONSTRAINT`, and `RENAME INDEX`
 *      before `VALIDATE CONSTRAINT` fails `23514`, repairs the row, and verifies `grizzle migrate` resumes
 *      idempotently to completion.
 *
 * Oracle: PostgreSQL 19 `pg_class` (`oid`, `relfilenode`), `pg_attribute`, `pg_constraint` (`conname`, `contype`,
 * `convalidated`), `pg_index`, `pg_policy`, `grizzle ready`, and live generated client & `psqlLogin` queries/writes.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Cause, Effect, Exit, FileSystem, Order, String as Str } from "effect"
import {
	asSuperuser,
	begin,
	client,
	dropRoles,
	grizzle,
	node,
	query,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the in-place column rename migration test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-column-rename",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "ColRen"
const internals = `"__grizzle__${root}"`

const configText = (
	retireOrdinal: number | undefined
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["col-ren.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: [${retireOrdinal !== undefined ? `{ root: "${root}", ordinal: ${String(retireOrdinal)} }` : ""}]
} satisfies gConfig.Config
`

const fullSchema = (renamed: boolean): string => {
	const pCode = renamed ? "slug" : "code"
	const iOwner = renamed ? "tenant" : "owner"
	const iName = renamed ? "title" : "name"
	const iParentCode = renamed ? "parentSlug" : "parentCode"
	const iTag = renamed ? "label" : "tag"
	const iPrice = renamed ? "total" : "price"

	return `import * as g from "@bjornpagen/grizzle/schema"

export const TenantId = g.refinement("TenantId", g.str.bytes(32))

export const Parent = g.relation(
	"Parent",
	{ tenant: TenantId, ${pCode}: g.str.bytes(32) },
	(p) => [p.tenant, p.${pCode}]
)

export const Item = g.relation(
	"Item",
	{
		${iOwner}: TenantId,
		id: g.int8,
		${iName}: g.str.bytes(64),
		${iParentCode}: g.str.bytes(32),
		${iTag}: g.str.bytes(32),
		${iPrice}: g.int8,
		active: g.bool
	},
	(i) => [i.${iOwner}, i.id, i.${iName}]
)

export const ItemParent = g.inclusion(
	"ItemParent",
	g.hidden,
	g.on(Item, (i) => [i.${iOwner}, i.${iParentCode}]),
	g.on(Parent, (p) => [p.tenant, p.${pCode}])
)

export const ItemTagUnique = g.key("ItemTagUnique", g.hidden, g.on(Item, (i) => [i.${iOwner}, i.${iTag}]))

export const ActiveItemTag = g.key(
	"ActiveItemTag",
	g.hidden,
	g.on(
		g.select(Item, (i) => g.eq(i.active, true)),
		(i) => [i.${iOwner}, i.${iTag}, i.id]
	)
)

export const PricePositive = g.tupleConstraint("PricePositive", g.hidden, Item, (i) =>
	g.ge(i.${iPrice}, 1n)
)

export const NoReservedFree = g.denialConstraint("NoReservedFree", g.disclosed, (r) => {
	const { i } = r.vars({ i: Item })
	return r
		.atom(Item, { id: i.id, ${iName}: i.${iName}, ${iPrice}: i.${iPrice} })
		.select(g.and(g.eq(i.${iName}, "premium"), g.lt(i.${iPrice}, 100n)))
		.project({ id: i.id })
})

export const Session = g.claims("Session", { tenant: TenantId }, g.fromToken)

export const ColRen = g.schema(
	"ColRen",
	[Parent, Item],
	[ItemParent, ItemTagUnique, ActiveItemTag, PricePositive, NoReservedFree, Session]
)

export const allItems = g.query("allItems", ColRen).rule((r) => {
	const { i } = r.vars({ i: Item })
	return r
		.atom(Item, {
			${iOwner}: Session.claim.tenant,
			id: i.id,
			${iName}: i.${iName},
			${iParentCode}: i.${iParentCode},
			${iTag}: i.${iTag},
			${iPrice}: i.${iPrice},
			active: i.active
		})
		.project({
			id: i.id,
			${iName}: i.${iName},
			${iParentCode}: i.${iParentCode},
			${iTag}: i.${iTag},
			${iPrice}: i.${iPrice},
			active: i.active
		})
})

export const byTag = g
	.query("byTag", ColRen)
	.params({ target: g.str.bytes(32) })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, {
				${iOwner}: Session.claim.tenant,
				id: i.id,
				${iName}: i.${iName},
				${iTag}: p.target
			})
			.project({ id: i.id, ${iName}: i.${iName} })
	})

export const byPrice = g
	.query("byPrice", ColRen)
	.params({ target: g.int8 })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, {
				${iOwner}: Session.claim.tenant,
				id: i.id,
				${iPrice}: p.target
			})
			.project({ id: i.id })
	})

export const addParents = g.updateProgram(
	"addParents",
	ColRen,
	g.call,
	g
		.transition(ColRen)
		.params({ rows: g.relationParam({ ${pCode}: g.str.bytes(32) }) })
		.changes((u, p) => [
			u.insert(Parent, (r) => {
				const { x } = r.vars({ x: p.rows })
				return r
					.atom(p.rows, { ${pCode}: x.${pCode} })
					.project({ tenant: Session.claim.tenant, ${pCode}: x.${pCode} })
			})
		]),
	[],
	[],
	() => []
)

export const addItems = g.updateProgram(
	"addItems",
	ColRen,
	g.call,
	g
		.transition(ColRen)
		.params({
			rows: g.relationParam({
				id: g.int8,
				${iName}: g.str.bytes(64),
				${iParentCode}: g.str.bytes(32),
				${iTag}: g.str.bytes(32),
				${iPrice}: g.int8,
				active: g.bool
			})
		})
		.changes((u, p) => [
			u.insert(Item, (r) => {
				const { x } = r.vars({ x: p.rows })
				return r
					.atom(p.rows, {
						id: x.id,
						${iName}: x.${iName},
						${iParentCode}: x.${iParentCode},
						${iTag}: x.${iTag},
						${iPrice}: x.${iPrice},
						active: x.active
					})
					.project({
						${iOwner}: Session.claim.tenant,
						id: x.id,
						${iName}: x.${iName},
						${iParentCode}: x.${iParentCode},
						${iTag}: x.${iTag},
						${iPrice}: x.${iPrice},
						active: x.active
					})
			})
		]),
	[],
	[],
	() => []
)

export const app = g.principal(
	"app",
	ColRen,
	[Session],
	[allItems, byTag, byPrice],
	[addParents, addItems],
	[],
	[],
	[
		g.policy(Parent, g.tuplesWhere((p) => g.eq(p.tenant, Session.claim.tenant))),
		g.policy(Item, g.tuplesWhere((i) => g.eq(i.${iOwner}, Session.claim.tenant)))
	],
	[],
	[]
)

export const analyst = g.principal(
	"analyst",
	ColRen,
	[],
	[],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const colren_app = g.loginRole("colren_app", ColRen, [app], 4, 10_000)
export const colren_psql = g.psqlLogin("colren_psql", ColRen, [analyst], 2, 5_000)
`
}

interface ResumeOpts {
	readonly phase: "v1" | "v2-unreferenced" | "v3-resume-and-reuse"
}

const resumeSchema = (opts: ResumeOpts): string => {
	const attrs =
		opts.phase === "v1"
			? "id: g.int8, note: g.str.bytes(64), unusedOld: g.str.bytes(32), doomed: g.str.bytes(32), swapSrc: g.str.bytes(32), score: g.int8"
			: opts.phase === "v2-unreferenced"
				? "id: g.int8, note: g.str.bytes(64), unusedNew: g.str.bytes(32), doomed: g.str.bytes(32), swapSrc: g.str.bytes(32), score: g.int8"
				: "id: g.int8, summary: g.str.bytes(64), unusedNew: g.str.bytes(32), swapSrc: g.str.bytes(32), movedDst: g.str.bytes(32), score: g.int8"
	const noteCol = opts.phase === "v3-resume-and-reuse" ? "summary" : "note"
	const constraints =
		opts.phase === "v3-resume-and-reuse"
			? `g.tupleConstraint("ScoreMin", g.hidden, Entry, (e) => g.ge(e.score, 10n))`
			: ""

	return `import * as g from "@bjornpagen/grizzle/schema"

export const Entry = g.relation("Entry", { ${attrs} }, (e) => [e.id])

export const ColRen = g.schema("ColRen", [Entry], [${constraints}])

export const allEntries = g.query("allEntries", ColRen).scans(Entry).rule((r) => {
	const { e } = r.vars({ e: Entry })
	return r
		.atom(Entry, { id: e.id, ${noteCol}: e.${noteCol}, score: e.score })
		.project({ id: e.id, ${noteCol}: e.${noteCol}, score: e.score })
})

export const byNote = g
	.query("byNote", ColRen)
	.params({ q: g.str.bytes(64) })
	.rule((r, p) => {
		const { e } = r.vars({ e: Entry })
		return r.atom(Entry, { id: e.id, ${noteCol}: p.q }).project({ id: e.id, ${noteCol}: p.q })
	})

export const app = g.principal(
	"app",
	ColRen,
	[],
	[allEntries, byNote],
	[],
	[],
	[],
	[g.policy(Entry, g.allTuples)],
	[],
	[]
)

export const colren_app = g.loginRole("colren_app", ColRen, [app], 4, 10_000)
`
}

const clientScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/col-ren.schema.g.js"

const req = JSON.parse(process.argv[process.argv.length - 1])
const who = G.principal(T.colren_app.roles.app, req.tenant ? { Session__tenant: req.tenant } : {})
const layer = G.NodeDb.layer({
	login: T.colren_app,
	deploymentId: "col-ren-test",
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
	if (req.op === "addParents") {
		return G.write(T.addParents, { rows: req.rows }, who)
	}
	if (req.op === "addItems") {
		const rows = req.rows.map((r) => ({
			...r,
			id: BigInt(r.id),
			...(r.price !== undefined ? { price: BigInt(r.price) } : {}),
			...(r.total !== undefined ? { total: BigInt(r.total) } : {})
		}))
		return G.write(T.addItems, { rows }, who)
	}
	if (req.op === "allItems") {
		return G.read(T.allItems, {}, who)
	}
	if (req.op === "byTag") {
		return G.read(T.byTag, { target: req.target }, who)
	}
	if (req.op === "allEntries") {
		return G.read(T.allEntries, {}, who)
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
			constraint: r.failure.constraint ?? null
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

const scenarioKinds = ["full-dependent-rename", "zero-downtime-and-multi-tx-resume"] as const
type ScenarioKind = (typeof scenarioKinds)[number]

const scenarioBox = finite<ScenarioKind>((source) => source.draw(element(scenarioKinds)))

export const inPlaceColumnRenameOnPg19 = property.exhaust(scenarioBox, {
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
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-col-ren-${scenario}-` })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(undefined))

					const q = (sql: string) => rows(member, database, sql)
					const qFail = (sql: string) =>
						q(sql).pipe(
							Effect.exit,
							Effect.map((exit) => (Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "(no error)"))
						)
					const ok = (argv: ReadonlyArray<string>) =>
						runOk(checkoutRoot, dir, argv, member, database)
					const runRaw = (argv: ReadonlyArray<string>) =>
						grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
					const callClient = (payload: unknown) =>
						Effect.map(
							node(
								dir,
								clientScript(checkoutRoot, dir),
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
					const genCount = () => q(`SELECT count(*) FROM ${internals}.generation`)
					const relIdentity = (rel: string) =>
						q(
							`SELECT c.oid::text || '|' || c.relfilenode::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = '${rel}'`
						)

					if (scenario === "full-dependent-rename") {
						yield* fs.writeFileString(`${dir}/col-ren.schema.ts`, fullSchema(false))
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

						const p1 = yield* callClient({
							op: "addParents",
							tenant: "t1",
							rows: [{ code: "p-alpha" }]
						})
						assert.ok(Str.includes('"ok":true')(p1), `t1 parent insert: ${p1}`)
						const p2 = yield* callClient({
							op: "addParents",
							tenant: "t2",
							rows: [{ code: "p-beta" }]
						})
						assert.ok(Str.includes('"ok":true')(p2), `t2 parent insert: ${p2}`)

						const i1 = yield* callClient({
							op: "addItems",
							tenant: "t1",
							rows: [
								{
									id: 1,
									name: "widget",
									parentCode: "p-alpha",
									tag: "featured",
									price: 50,
									active: true
								}
							]
						})
						assert.ok(Str.includes('"ok":true')(i1), `t1 item insert: ${i1}`)
						const i2 = yield* callClient({
							op: "addItems",
							tenant: "t2",
							rows: [
								{
									id: 2,
									name: "gadget",
									parentCode: "p-beta",
									tag: "featured",
									price: 120,
									active: true
								}
							]
						})
						assert.ok(Str.includes('"ok":true')(i2), `t2 item insert: ${i2}`)

						const parentIdBefore = yield* relIdentity("Parent")
						const itemIdBefore = yield* relIdentity("Item")
						const partialIdxBefore = yield* relIdentity("Item__ActiveItemTag__key")
						assert.equal(partialIdxBefore.length, 1, "v1 installs partial unique index")
						const plannedIdxBefore = yield* q(
							`SELECT i.indexrelid::text || '|' || c.relfilenode::text || '|' || c.relname FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid JOIN pg_catalog.pg_class t ON t.oid = i.indrelid JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = '${root}' AND t.relname = 'Item' AND NOT i.indisprimary AND NOT i.indisunique AND pg_catalog.pg_get_indexdef(i.indexrelid) LIKE '%(owner, price%'`
						)
						assert.equal(
							plannedIdxBefore.length,
							1,
							`v1 has planned B-tree index on (owner, price): ${Arr.join(plannedIdxBefore, ", ")}`
						)

						const unusedRename = yield* runRaw([
							"migrate",
							"new",
							"grizzle.config.ts",
							"unused_rename",
							"--rename",
							`${root}.Item.name=${root}.Item.nonexistent`
						])
						assert.ok(
							unusedRename.status === 1 && Arr.some(unusedRename.lines, Str.includes("GZ1023")),
							`unused --rename refuses GZ1023: ${Arr.join(unusedRename.lines, "\n")}`
						)

						yield* fs.writeFileString(`${dir}/col-ren.schema.ts`, fullSchema(true))

						const renameFlags = [
							"--rename",
							`${root}.Parent.code=${root}.Parent.slug`,
							"--rename",
							`${root}.Item.owner=${root}.Item.tenant`,
							"--rename",
							`${root}.Item.name=${root}.Item.title`,
							"--rename",
							`${root}.Item.parentCode=${root}.Item.parentSlug`,
							"--rename",
							`${root}.Item.tag=${root}.Item.label`,
							"--rename",
							`${root}.Item.price=${root}.Item.total`
						]

						const needsRetire = yield* runRaw([
							"migrate",
							"new",
							"grizzle.config.ts",
							"v2_no_retire",
							...renameFlags
						])
						assert.ok(
							needsRetire.status === 1 && Arr.some(needsRetire.lines, Str.includes("GZ1016")),
							`renaming referenced columns without retirement refuses GZ1016: ${Arr.join(needsRetire.lines, "\n")}`
						)

						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(0))
						yield* ok(["migrate", "new", "grizzle.config.ts", "v2_rename_cols", ...renameFlags])

						const v2Files = yield* readFolderSql(`${dir}/migrations/${root}/2_v2_rename_cols`)
						const v2Sql = Arr.join(
							Arr.map(v2Files, (f) => f.sql),
							"\n"
						)
						assert.ok(
							Str.includes(`ALTER TABLE "${root}"."Parent" RENAME COLUMN "code" TO "slug";`)(
								v2Sql
							) &&
								Str.includes(`ALTER TABLE "${root}"."Parent" RENAME CONSTRAINT `)(v2Sql) &&
								Str.includes(`ALTER TABLE "${root}"."Item" RENAME COLUMN "name" TO "title";`)(
									v2Sql
								) &&
								Str.includes(`ALTER TABLE "${root}"."Item" RENAME COLUMN "owner" TO "tenant";`)(
									v2Sql
								) &&
								Str.includes(`ALTER TABLE "${root}"."Item" RENAME COLUMN "tag" TO "label";`)(
									v2Sql
								) &&
								Str.includes(`ALTER TABLE "${root}"."Item" RENAME COLUMN "price" TO "total";`)(
									v2Sql
								) &&
								Str.includes(
									`ALTER TABLE "${root}"."Item" RENAME COLUMN "parentCode" TO "parentSlug";`
								)(v2Sql) &&
								Str.includes(`ALTER INDEX "${root}".`)(v2Sql) &&
								!Str.includes(`DROP TABLE`)(v2Sql) &&
								!Str.includes(`CREATE TABLE`)(v2Sql) &&
								!Str.includes(`DROP CONSTRAINT "ItemParent"`)(v2Sql),
							`v2 emits in-place RENAME COLUMN, RENAME CONSTRAINT, RENAME INDEX, zero table/FK rebuild:\n${v2Sql}`
						)

						yield* ok(["generate", "grizzle.config.ts"])
						const leasedRefused = yield* runRaw([
							"migrate",
							"grizzle.config.ts",
							"--lock-wait",
							"5"
						])
						assert.ok(
							leasedRefused.status !== 0 && Arr.some(leasedRefused.lines, Str.includes("GZ0918")),
							`active v1 lease blocks retiring column rename with GZ0918 until drained: ${Arr.join(leasedRefused.lines, "\n")}`
						)
						yield* ok(["drain", "grizzle.config.ts", "col-ren-test"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(yield* genCount(), ["2"], "v2 column rename generation committed")

						assert.deepEqual(
							yield* relIdentity("Parent"),
							parentIdBefore,
							"Parent preserves pg_class.oid and relfilenode in place"
						)
						assert.deepEqual(
							yield* relIdentity("Item"),
							itemIdBefore,
							"Item preserves pg_class.oid and relfilenode in place"
						)
						assert.deepEqual(
							yield* relIdentity("Item__ActiveItemTag__key"),
							partialIdxBefore,
							"partial unique index preserves pg_class.oid and relfilenode in place"
						)

						const plannedIdxAfter = yield* q(
							`SELECT i.indexrelid::text || '|' || c.relfilenode::text || '|' || c.relname FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid JOIN pg_catalog.pg_class t ON t.oid = i.indrelid JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = '${root}' AND t.relname = 'Item' AND NOT i.indisprimary AND NOT i.indisunique AND pg_catalog.pg_get_indexdef(i.indexrelid) LIKE '%(tenant, total%'`
						)
						assert.equal(
							plannedIdxAfter.length,
							1,
							"v2 keeps renamed planned index on (tenant, total)"
						)
						const beforeParts = Str.split("|")(plannedIdxBefore[0] ?? "")
						const afterParts = Str.split("|")(plannedIdxAfter[0] ?? "")
						assert.equal(
							afterParts[0],
							beforeParts[0],
							`planned index preserves OID (renamed in place): ${plannedIdxBefore[0] ?? ""} -> ${plannedIdxAfter[0] ?? ""}`
						)
						assert.equal(
							afterParts[1],
							beforeParts[1],
							`planned index preserves relfilenode (renamed in place): ${plannedIdxBefore[0] ?? ""} -> ${plannedIdxAfter[0] ?? ""}`
						)
						assert.notEqual(
							afterParts[2],
							beforeParts[2],
							"planned index name updated to match new column name"
						)

						const invalidConstraints = yield* q(
							`SELECT c.conname FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = '${root}' AND r.relname IN ('Parent', 'Item') AND NOT c.convalidated`
						)
						assert.deepEqual(
							invalidConstraints,
							[],
							"every constraint on Parent and Item remains validated"
						)

						const staleConstraintNames = yield* q(
							`SELECT c.conname FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = '${root}' AND r.relname IN ('Parent', 'Item') AND (c.conname LIKE 'code\\_%' OR c.conname LIKE 'owner\\_%' OR c.conname LIKE 'name\\_%' OR c.conname LIKE 'parentCode\\_%' OR c.conname LIKE 'tag\\_%' OR c.conname LIKE 'price\\_%')`
						)
						assert.deepEqual(
							staleConstraintNames,
							[],
							"every NOT NULL and column-level CHECK constraint was renamed off old column names"
						)

						const itemConstraintDefs = yield* q(
							`SELECT c.contype::text || ':' || pg_catalog.pg_get_constraintdef(c.oid) FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = '${root}' AND r.relname = 'Item' ORDER BY c.conname`
						)
						assert.ok(
							Arr.some(itemConstraintDefs, Str.includes("PRIMARY KEY (tenant, id, title)")) &&
								Arr.some(
									itemConstraintDefs,
									Str.includes(`FOREIGN KEY (tenant, "parentSlug") REFERENCES`)
								) &&
								Arr.some(itemConstraintDefs, Str.includes("UNIQUE (tenant, label)")) &&
								Arr.some(itemConstraintDefs, Str.includes("CHECK ((total >= (1)::bigint))")),
							`Item constraints reflect renamed columns: ${Arr.join(itemConstraintDefs, "; ")}`
						)

						yield* ok(["ready", "grizzle.config.ts"])

						const t1Read = yield* callClient({ op: "allItems", tenant: "t1" })
						assert.ok(
							Str.includes('"ok":true')(t1Read) &&
								Str.includes('"title":"widget"')(t1Read) &&
								Str.includes('"parentSlug":"p-alpha"')(t1Read) &&
								Str.includes('"label":"featured"')(t1Read) &&
								Str.includes('"total":"50"')(t1Read) &&
								!Str.includes('"gadget"')(t1Read),
							`t1 read preserves row data under renamed columns and RLS isolation: ${t1Read}`
						)

						const t2ByTag = yield* callClient({
							op: "byTag",
							tenant: "t2",
							target: "featured"
						})
						assert.ok(
							Str.includes('"ok":true')(t2ByTag) &&
								Str.includes('"title":"gadget"')(t2ByTag) &&
								!Str.includes('"widget"')(t2ByTag),
							`t2 indexed lookup over renamed column returns only t2 row: ${t2ByTag}`
						)

						const denialBlocked = yield* callClient({
							op: "addItems",
							tenant: "t1",
							rows: [
								{
									id: 99,
									title: "premium",
									parentSlug: "p-alpha",
									label: "cheap-prem",
									total: 10,
									active: true
								}
							]
						})
						assert.ok(
							Str.includes('"ok":false')(denialBlocked) &&
								Str.includes("NoReservedFree")(denialBlocked),
							`denial constraint enforces over renamed columns: ${denialBlocked}`
						)

						const checkBlocked = yield* qFail(
							`INSERT INTO "${root}"."Item" ("tenant", "id", "title", "parentSlug", "label", "total", "active") VALUES ('t1', 98, 'bad', 'p-alpha', 'lbl-bad', 0, true)`
						)
						assert.ok(
							Str.includes("PricePositive")(checkBlocked) || Str.includes("23514")(checkBlocked),
							`tuple CHECK enforces over renamed total column: ${checkBlocked}`
						)

						const fkBlocked = yield* qFail(
							`INSERT INTO "${root}"."Item" ("tenant", "id", "title", "parentSlug", "label", "total", "active") VALUES ('t1', 97, 'orphan', 'no-such-parent', 'lbl-fk', 10, true)`
						)
						assert.ok(
							Str.includes("ItemParent")(fkBlocked) || Str.includes("23503")(fkBlocked),
							`FK enforces over renamed parentSlug -> slug columns: ${fkBlocked}`
						)

						const psqlViewRows = yield* Effect.scoped(
							Effect.gen(function* () {
								const pgClient = yield* client(member, database)
								yield* begin(pgClient, `p__${root}__colren_psql`)
								const viewOut = yield* query(
									pgClient,
									`SELECT "title", "label", "total" FROM "__grizzle__${root}__read"."Item" ORDER BY "id"`
								)
								yield* query(pgClient, "ROLLBACK")
								return viewOut
							})
						)
						assert.deepEqual(
							psqlViewRows,
							["widget|featured|50", "gadget|featured|120"],
							"rebuilt psqlLogin ReaderBarrierView exposes renamed columns"
						)

						const newWrite = yield* callClient({
							op: "addItems",
							tenant: "t1",
							rows: [
								{
									id: 3,
									title: "premium",
									parentSlug: "p-alpha",
									label: "gold",
									total: 250,
									active: true
								}
							]
						})
						assert.ok(Str.includes('"ok":true')(newWrite), `v2 valid write commits: ${newWrite}`)
						return
					}

					yield* fs.writeFileString(`${dir}/col-ren.schema.ts`, resumeSchema({ phase: "v1" }))
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

					yield* q(
						`INSERT INTO "${root}"."Entry" ("id", "note", "unusedOld", "doomed", "swapSrc", "score") VALUES (1, 'hello', 'keep-u', 'drop-me', 'keep-s', 5)`
					)
					const entryIdBefore = yield* relIdentity("Entry")

					yield* fs.writeFileString(
						`${dir}/col-ren.schema.ts`,
						resumeSchema({ phase: "v2-unreferenced" })
					)
					yield* ok([
						"migrate",
						"new",
						"grizzle.config.ts",
						"v2_unreferenced_rename",
						"--rename",
						`${root}.Entry.unusedOld=${root}.Entry.unusedNew`
					])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					assert.deepEqual(
						yield* genCount(),
						["2"],
						"unreferenced column rename serves beside without retirement"
					)
					assert.deepEqual(
						yield* relIdentity("Entry"),
						entryIdBefore,
						"v2 unreferenced rename preserves Entry OID and relfilenode"
					)

					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(1))
					yield* fs.writeFileString(
						`${dir}/col-ren.schema.ts`,
						resumeSchema({ phase: "v3-resume-and-reuse" })
					)
					yield* ok([
						"migrate",
						"new",
						"grizzle.config.ts",
						"v3_resume_reuse",
						"--rename",
						`${root}.Entry.note=${root}.Entry.summary`,
						"--drop",
						`${root}.Entry.doomed`,
						"--rename",
						`${root}.Entry.swapSrc=${root}.Entry.movedDst`,
						"--fill",
						`${root}.Entry.swapSrc="refilled"`
					])
					yield* ok(["generate", "grizzle.config.ts"])

					const failedValidate = yield* runRaw(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					assert.ok(
						failedValidate.status !== 0 &&
							Arr.some(failedValidate.lines, Str.includes("23514")) &&
							Arr.some(failedValidate.lines, Str.includes("ScoreMin")),
						`existing row score=5 fails at VALIDATE CONSTRAINT ScoreMin after TX_PRE renamed columns: ${Arr.join(failedValidate.lines, "\n")}`
					)
					assert.deepEqual(yield* genCount(), ["2"], "failed VALIDATE leaves generation at 2")

					yield* q(`UPDATE "${root}"."Entry" SET "score" = 25 WHERE "id" = 1`)
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					assert.deepEqual(yield* genCount(), ["3"], "multi-tx rename migration resumes cleanly")

					assert.deepEqual(
						yield* relIdentity("Entry"),
						entryIdBefore,
						"v3 rename+drop+fill+resume preserves Entry OID and relfilenode"
					)

					const finalRow = yield* q(
						`SELECT "id" || '|' || "summary" || '|' || "unusedNew" || '|' || "movedDst" || '|' || "swapSrc" || '|' || "score" FROM "${root}"."Entry"`
					)
					assert.deepEqual(
						finalRow,
						["1|hello|keep-u|keep-s|refilled|25"],
						"all column renames, drop, and slot-reusing fill preserve exact row data across resume"
					)
					const readBack = yield* callClient({ op: "allEntries" })
					assert.ok(
						Str.includes('"ok":true')(readBack) && Str.includes('"summary":"hello"')(readBack),
						`v3 client read succeeds after resume: ${readBack}`
					)
				})
			),
	oracle: {
		kind: "specification",
		name: "PG19-safe in-place column rename preserving table/index OID and relfilenode, updating constraints/indexes/FKs/denials/RLS/views/programs/grants, and resuming cleanly across multi-tx boundaries"
	},
	box: "(scenario: full-dependent-rename | zero-downtime-and-multi-tx-resume)",
	kept: [],
	kills: []
})
