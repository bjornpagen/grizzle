/**
 * Live PostgreSQL 19 end-to-end verification of online-safe in-place `ALTER TABLE` / `ALTER DOMAIN` migrations and
 * guarded empty-table `--reshape` (`Grizzle.Migrate.Draft` + `Grizzle.Migrate.Gate` + `Grizzle.Migrate.Sequence` +
 * `Grizzle.Ddl.Alter` + `packages/cli/src/apply.ts`):
 *
 * - `populated-online-lifecycle`:
 *   1. v1: installs populated `TblAlt.Item` with rows `(1, 'a', 100, 'old1')` and `(2, 'b', 200, 'old2')` and
 *      `UNIQUE(code)`.
 *   2. v2: adds supplied column `tag: g.str.bytes(32)` (refusing `GZ1002` without `--fill` and `GZ1005` on wrong fill
 *      type), adds table CHECK `PricePositive` (`price >= 1`), drops `UNIQUE(code)` and adds online `UNIQUE(code, tag)`
 *      (`CREATE UNIQUE INDEX CONCURRENTLY` -> `ADD CONSTRAINT ... UNIQUE USING INDEX`), and applies cleanly on populated
 *      PG19: existing rows receive `'default-tag'`, `tag` default is kept while prior contract serves beside v2
 *      (inserts omitting `tag` succeed using `'default-tag'` without `23502`),
 *      `PricePositive` rejects `price <= 0` (`23514`), `UNIQUE(code, tag)` rejects duplicates (`23505`), and valid
 *      client writes commit.
 *   3. v3: drops unused column `obsolete` (refusing `GZ1001` without `--drop`, refusing `GZ0090` while retained v2
 *      write program still references `obsolete`, and dropping cleanly once the open window contracts with `--contract
 *      --drop TblAlt.Item.obsolete`): verifies `obsolete` is gone, existing rows remain intact, and reads/writes succeed.
 * - `check-violation-and-repair`:
 *   Populates `Item` with a row violating `PricePositive` (`price = -5`), verifies v2 fails cleanly at
 *   `VALIDATE CONSTRAINT "PricePositive"` (`23514`) with generation history unchanged at 1, repairs the row, and
 *   verifies `grizzle migrate` resumes idempotently and validates `PricePositive` (`convalidated = true`).
 * - `empty-table-reshape-and-populated-guard`:
 *   1. v1: installs `TblAlt.Config(id: int4, kind: KindEnum, code)` with `KindEnum = ['alpha']`.
 *   2. v2: retypes `Config.id` (`int4 -> int8`), changes `Config` PK `(id) -> (id, slug)`, drops `code`, adds `slug`,
 *      and widens `KindEnum` to `['alpha', 'beta']`. Refuses `GZ1007` without `--reshape TblAlt.Config`.
 *   3. Drafts with `--contract --reshape TblAlt.Config`. Inserting 1 row into `Config` before applying MUST fail with
 *      `GZ010` (`not empty: empty-table reshape refused`), leaving `Config` and generation 1 untouched. Deleting that
 *      row and re-running `grizzle migrate` reshapes `Config` in place (preserving `pg_class.oid`!), validates
 *      `KindEnum` (`convalidated = true`), and commits writes using `kind = 'beta'`.
 *
 * Oracle: PostgreSQL 19 `pg_class.oid`, `pg_attribute`, `pg_attrdef`, `pg_constraint` (`contype`, `convalidated`),
 * `__grizzle__TblAlt.generation`, and live generated client reads/writes.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Cause, Effect, Exit, FileSystem, Order, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the in-place table alter migration test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-table-alter",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "TblAlt"
const internals = `"__grizzle__${root}"`

const configText = (
	retireOrdinal: number | undefined
) => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["tbl-alt.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: [${retireOrdinal !== undefined ? `{ root: "${root}", ordinal: ${String(retireOrdinal)} }` : ""}]
} satisfies gConfig.Config
`

interface PopulatedOpts {
	readonly hasTag: boolean
	readonly hasObsolete: boolean
	readonly writeObsolete: boolean
	readonly hasPricePositive: boolean
	readonly uniqueMode: "code" | "codeTag"
}

const populatedSchema = (opts: PopulatedOpts): string => {
	const itemAttrs = Arr.filter(
		[
			"id: g.int8",
			"code: g.str.bytes(64)",
			"price: g.int8",
			opts.hasObsolete ? "obsolete: g.str.bytes(64)" : "",
			opts.hasTag ? "tag: g.str.bytes(32)" : ""
		],
		Str.isNonEmpty
	)
	const constraints = Arr.filter(
		[
			opts.uniqueMode === "code"
				? `g.key("ItemCode", g.hidden, g.on(Item, (i) => [i.code]))`
				: `g.key("ItemCodeTag", g.hidden, g.on(Item, (i) => [i.code, i.tag]))`,
			opts.hasPricePositive
				? `g.tupleConstraint("PricePositive", g.hidden, Item, (i) => g.ge(i.price, 1n))`
				: ""
		],
		Str.isNonEmpty
	)
	const readFields = Arr.filter(
		["id: i.id", "code: i.code", "price: i.price", opts.hasTag ? "tag: i.tag" : ""],
		Str.isNonEmpty
	)
	const writes = opts.writeObsolete || !opts.hasObsolete ? ["addItems"] : []
	return `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { ${Arr.join(itemAttrs, ", ")} }, (i) => [i.id])

export const TblAlt = g.schema(
	"TblAlt",
	[Item],
	[${Arr.join(constraints, ",\n\t\t")}]
)

export const allItems = g.query("allItems", TblAlt).scans(Item).rule((r) => {
	const { i } = r.vars({ i: Item })
	return r.atom(Item, { ${Arr.join(readFields, ", ")} }).project({ ${Arr.join(readFields, ", ")} })
})
${
	writes.length > 0
		? `
export const addItems = g.updateProgram(
	"addItems",
	TblAlt,
	g.call,
	g
		.transition(TblAlt)
		.params({ rows: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.rows)]),
	[],
	[],
	() => []
)`
		: ""
}

export const app = g.principal(
	"app",
	TblAlt,
	[],
	[allItems],
	[${Arr.join(writes, ", ")}],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const tbl_app = g.loginRole("tbl_app", TblAlt, [app], 4, 10_000)
`
}

const reshapeSchema = (phase: "v1" | "v1-drain" | "v2"): string => {
	const v2 = phase === "v2"
	const withConfigOps = phase !== "v1-drain"
	return `import * as g from "@bjornpagen/grizzle/schema"

export const KindEnum = g.enumeration("KindEnum", [${v2 ? `"alpha", "beta"` : `"alpha"`}])
export const Ping = g.relation("Ping", { id: g.int8 }, (p) => [p.id])
${
	v2
		? `export const Config = g.relation("Config", { id: g.int8, slug: g.str.bytes(32), kind: KindEnum.one }, (c) => [c.id, c.slug])`
		: `export const Config = g.relation("Config", { id: g.int4, code: g.str.bytes(32), kind: KindEnum.one }, (c) => [c.id])`
}

export const TblAlt = g.schema("TblAlt", [Ping, Config], [])

export const allPings = g.query("allPings", TblAlt).scans(Ping).rule((r) => {
	const { p } = r.vars({ p: Ping })
	return r.atom(Ping, { id: p.id }).project({ id: p.id })
})
${
	withConfigOps
		? `
export const addConfigs = g.updateProgram(
	"addConfigs",
	TblAlt,
	g.call,
	g
		.transition(TblAlt)
		.params({ rows: g.tuplesOf(Config) })
		.changes((u, p) => [u.insert(Config, p.rows)]),
	[],
	[],
	() => []
)

export const allConfigs = g.query("allConfigs", TblAlt).scans(Config).rule((r) => {
	const { c } = r.vars({ c: Config })
	return r
		.atom(Config, { id: c.id, ${v2 ? "slug: c.slug" : "code: c.code"}, kind: c.kind })
		.project({ id: c.id, ${v2 ? "slug: c.slug" : "code: c.code"}, kind: c.kind })
})`
		: ""
}

export const app = g.principal(
	"app",
	TblAlt,
	[],
	[${withConfigOps ? "allPings, allConfigs" : "allPings"}],
	[${withConfigOps ? "addConfigs" : ""}],
	[],
	[],
	[${withConfigOps ? "g.policy(Ping, g.allTuples), g.policy(Config, g.allTuples)" : "g.policy(Ping, g.allTuples)"}],
	[],
	[]
)

export const tbl_app = g.loginRole("tbl_app", TblAlt, [app], 4, 10_000)
`
}

const clientScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/tbl-alt.schema.g.js"

const req = JSON.parse(process.argv[process.argv.length - 1])
const who = G.principal(T.tbl_app.roles.app, {})
const layer = G.NodeDb.layer({
	login: T.tbl_app,
	deploymentId: "tbl-alt-test",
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
	if (req.op === "addItems") {
		const rows = req.rows.map((r) => ({
			...r,
			id: BigInt(r.id),
			price: BigInt(r.price)
		}))
		return G.write(T.addItems, { rows }, who)
	}
	if (req.op === "allItems") {
		return G.read(T.allItems, {}, who)
	}
	if (req.op === "addConfigs") {
		const rows = req.rows.map((r) => ({
			...r,
			id: typeof r.id === "string" ? BigInt(r.id) : r.id
		}))
		return G.write(T.addConfigs, { rows }, who)
	}
	if (req.op === "allConfigs") {
		return G.read(T.allConfigs, {}, who)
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

const scenarioKinds = [
	"populated-online-lifecycle",
	"check-violation-and-repair",
	"empty-table-reshape-and-populated-guard"
] as const
type ScenarioKind = (typeof scenarioKinds)[number]

const scenarioBox = finite<ScenarioKind>((source) => source.draw(element(scenarioKinds)))

export const onlineTableAlterAndEmptyReshapeOnPg19 = property.exhaust(scenarioBox, {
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
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-tbl-alt-${scenario}-` })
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

					if (scenario === "populated-online-lifecycle") {
						const v1: PopulatedOpts = {
							hasTag: false,
							hasObsolete: true,
							writeObsolete: true,
							hasPricePositive: false,
							uniqueMode: "code"
						}
						yield* fs.writeFileString(`${dir}/tbl-alt.schema.ts`, populatedSchema(v1))
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

						yield* q(
							`INSERT INTO "${root}"."Item" (id, code, price, obsolete) VALUES (1, 'a', 100, 'old1'), (2, 'b', 200, 'old2')`
						)
						const oidBefore = yield* q(
							`SELECT c.oid::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Item'`
						)

						const v2: PopulatedOpts = {
							hasTag: true,
							hasObsolete: true,
							writeObsolete: false,
							hasPricePositive: true,
							uniqueMode: "codeTag"
						}
						yield* fs.writeFileString(`${dir}/tbl-alt.schema.ts`, populatedSchema(v2))

						const missingFill = yield* runRaw(["migrate", "new", "grizzle.config.ts", "v2_no_fill"])
						assert.ok(
							missingFill.status === 1 && Arr.some(missingFill.lines, Str.includes("GZ1002")),
							`adding supplied column without --fill refuses GZ1002: ${Arr.join(missingFill.lines, "\n")}`
						)

						const badFill = yield* runRaw([
							"migrate",
							"new",
							"grizzle.config.ts",
							"v2_bad_fill",
							"--fill",
							`${root}.Item.tag=123`
						])
						assert.ok(
							badFill.status === 1 && Arr.some(badFill.lines, Str.includes("GZ1005")),
							`wrong-type --fill refuses GZ1005: ${Arr.join(badFill.lines, "\n")}`
						)

						yield* ok([
							"migrate",
							"new",
							"grizzle.config.ts",
							"v2_online_alter",
							"--fill",
							`${root}.Item.tag="default-tag"`
						])
						const v2Files = yield* readFolderSql(`${dir}/migrations/${root}/2_v2_online_alter`)
						const v2Sql = Arr.join(
							Arr.map(v2Files, (f) => f.sql),
							"\n"
						)
						assert.ok(
							Str.includes(
								`ADD COLUMN "tag" text CONSTRAINT "tag__not_null" NOT NULL DEFAULT E'default-tag'`
							)(v2Sql) &&
								!Str.includes(`ALTER COLUMN "tag" DROP DEFAULT`)(v2Sql) &&
								Str.includes(`DROP CONSTRAINT "Item__ItemCode__key"`)(v2Sql) &&
								Str.includes(`ADD CONSTRAINT "PricePositive" CHECK`)(v2Sql) &&
								Str.includes(`NOT VALID;`)(v2Sql) &&
								Str.includes(
									`-- grizzle: no-transaction\nCREATE UNIQUE INDEX CONCURRENTLY "Item__ItemCodeTag__key"`
								)(v2Sql) &&
								Str.includes(
									`ADD CONSTRAINT "Item__ItemCodeTag__key" UNIQUE USING INDEX "Item__ItemCodeTag__key"`
								)(v2Sql) &&
								Str.includes(`VALIDATE CONSTRAINT "PricePositive";`)(v2Sql),
							`v2 drafts online ADD COLUMN (keeping DEFAULT under ServesBeside) + CHECK NOT VALID + CONCURRENT UNIQUE + VALIDATE:\n${v2Sql}`
						)

						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(yield* genCount(), ["2"], "v2 generation committed")

						const oidAfterV2 = yield* q(
							`SELECT c.oid::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Item'`
						)
						assert.deepEqual(oidAfterV2, oidBefore, "v2 altered Item in place preserving OID")

						const filledRows = yield* q(
							`SELECT id || '|' || code || '|' || price || '|' || tag FROM "${root}"."Item" ORDER BY id`
						)
						assert.deepEqual(
							filledRows,
							["1|a|100|default-tag", "2|b|200|default-tag"],
							"existing rows receive exact --fill value"
						)

						const defaultCount = yield* q(
							`SELECT count(*) FROM pg_catalog.pg_attrdef d JOIN pg_catalog.pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum JOIN pg_catalog.pg_class c ON c.oid = d.adrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Item' AND a.attname = 'tag'`
						)
						assert.deepEqual(
							defaultCount,
							["1"],
							"tag default kept while prior contract serves beside v2"
						)

						yield* q(
							`INSERT INTO "${root}"."Item" (id, code, price, obsolete) VALUES (99, 'prior-gen', 50, 'x')`
						)
						const priorGenTag = yield* q(`SELECT tag FROM "${root}"."Item" WHERE id = 99`)
						assert.deepEqual(
							priorGenTag,
							["default-tag"],
							"prior-generation INSERT omitting tag succeeds via kept DEFAULT without 23502"
						)
						yield* q(`DELETE FROM "${root}"."Item" WHERE id = 99`)

						const badPriceErr = yield* qFail(
							`INSERT INTO "${root}"."Item" (id, code, price, obsolete, tag) VALUES (3, 'c', 0, 'x', 't1')`
						)
						assert.ok(
							Str.includes("PricePositive")(badPriceErr) || Str.includes("23514")(badPriceErr),
							`violating PricePositive fails 23514: ${badPriceErr}`
						)

						const dupUniqueErr = yield* qFail(
							`INSERT INTO "${root}"."Item" (id, code, price, obsolete, tag) VALUES (3, 'a', 50, 'x', 'default-tag')`
						)
						assert.ok(
							Str.includes("Item__ItemCodeTag__key")(dupUniqueErr) ||
								Str.includes("23505")(dupUniqueErr),
							`violating new UNIQUE(code, tag) fails 23505: ${dupUniqueErr}`
						)

						yield* q(
							`INSERT INTO "${root}"."Item" (id, code, price, obsolete, tag) VALUES (3, 'a', 50, 'old3', 'other-tag')`
						)

						const v3: PopulatedOpts = {
							hasTag: true,
							hasObsolete: false,
							writeObsolete: false,
							hasPricePositive: true,
							uniqueMode: "codeTag"
						}
						yield* fs.writeFileString(`${dir}/tbl-alt.schema.ts`, populatedSchema(v3))

						const noDropAuth = yield* runRaw(["migrate", "new", "grizzle.config.ts", "v3_no_drop"])
						assert.ok(
							noDropAuth.status === 1 && Arr.some(noDropAuth.lines, Str.includes("GZ1001")),
							`dropping column without --drop refuses GZ1001: ${Arr.join(noDropAuth.lines, "\n")}`
						)

						const openWindowBlocked = yield* runRaw([
							"migrate",
							"new",
							"grizzle.config.ts",
							"v3_open_drop",
							"--drop",
							`${root}.Item.obsolete`
						])
						assert.ok(
							openWindowBlocked.status === 1 &&
								Arr.some(openWindowBlocked.lines, Str.includes("GZ0090")),
							`dropping column referenced by retained open-window writeFunction refuses GZ0090: ${Arr.join(openWindowBlocked.lines, "\n")}`
						)

						yield* fs.writeFileString(`${dir}/tbl-alt.schema.ts`, populatedSchema(v2))
						yield* ok(["migrate", "new", "grizzle.config.ts", "v2_close", "--contract"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

						yield* fs.writeFileString(`${dir}/tbl-alt.schema.ts`, populatedSchema(v3))
						yield* ok([
							"migrate",
							"new",
							"grizzle.config.ts",
							"v3_drop_col",
							"--contract",
							"--drop",
							`${root}.Item.obsolete`
						])
						const v4Files = yield* readFolderSql(`${dir}/migrations/${root}/4_v3_drop_col`)
						const v4Sql = Arr.join(
							Arr.map(v4Files, (f) => f.sql),
							"\n"
						)
						assert.ok(
							Str.includes(`ALTER TABLE "${root}"."Item" DROP COLUMN "obsolete";`)(v4Sql),
							`v3 drafts ALTER TABLE DROP COLUMN obsolete:\n${v4Sql}`
						)
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(yield* genCount(), ["4"], "v3 drop column committed")

						const colGone = yield* q(
							`SELECT count(*) FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Item' AND a.attname = 'obsolete' AND NOT a.attisdropped`
						)
						assert.deepEqual(colGone, ["0"], "obsolete column dropped from pg_attribute")

						const written = yield* callClient({
							op: "addItems",
							rows: [{ id: 4, code: "d", price: 400, tag: "live-tag" }]
						})
						assert.ok(Str.includes('"ok":true')(written), `v3 client insert commits: ${written}`)
						const readBack = yield* callClient({ op: "allItems" })
						assert.ok(
							Str.includes('"ok":true')(readBack) &&
								Str.includes('"default-tag"')(readBack) &&
								Str.includes('"live-tag"')(readBack),
							`v3 client read returns preserved + new rows: ${readBack}`
						)
						return
					}

					if (scenario === "check-violation-and-repair") {
						yield* fs.writeFileString(
							`${dir}/tbl-alt.schema.ts`,
							populatedSchema({
								hasTag: false,
								hasObsolete: true,
								writeObsolete: true,
								hasPricePositive: false,
								uniqueMode: "code"
							})
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						yield* q(
							`INSERT INTO "${root}"."Item" (id, code, price, obsolete) VALUES (1, 'ok', 10, 'x'), (2, 'bad', -5, 'y')`
						)

						yield* fs.writeFileString(
							`${dir}/tbl-alt.schema.ts`,
							populatedSchema({
								hasTag: false,
								hasObsolete: true,
								writeObsolete: true,
								hasPricePositive: true,
								uniqueMode: "code"
							})
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "v2_add_check"])
						yield* ok(["generate", "grizzle.config.ts"])

						const refused = yield* runRaw(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.ok(
							refused.status !== 0 &&
								Arr.some(refused.lines, Str.includes("23514")) &&
								Arr.some(refused.lines, Str.includes("PricePositive")),
							`existing row violating new CHECK fails cleanly at VALIDATE CONSTRAINT with 23514: ${Arr.join(refused.lines, "\n")}`
						)
						assert.deepEqual(yield* genCount(), ["1"], "failed VALIDATE leaves generation at 1")

						yield* q(`UPDATE "${root}"."Item" SET price = 5 WHERE id = 2`)
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(
							yield* genCount(),
							["2"],
							"repaired row resumes idempotently to generation 2"
						)
						const conState = yield* q(
							`SELECT c.contype::text, c.convalidated::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = '${root}' AND r.relname = 'Item' AND c.conname = 'PricePositive'`
						)
						assert.deepEqual(conState, ["c|true"], "PricePositive CHECK is validated")
						return
					}

					yield* fs.writeFileString(`${dir}/tbl-alt.schema.ts`, reshapeSchema("v1"))
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

					const configOidBefore = yield* q(
						`SELECT c.oid::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Config'`
					)

					yield* fs.writeFileString(`${dir}/tbl-alt.schema.ts`, reshapeSchema("v2"))
					const noReshape = yield* runRaw(["migrate", "new", "grizzle.config.ts", "v2_no_reshape"])
					assert.ok(
						noReshape.status === 1 && Arr.some(noReshape.lines, Str.includes("GZ1007")),
						`PK + column type change without --reshape refuses GZ1007: ${Arr.join(noReshape.lines, "\n")}`
					)

					const openReshape = yield* runRaw([
						"migrate",
						"new",
						"grizzle.config.ts",
						"v2_open_reshape",
						"--reshape",
						`${root}.Config`
					])
					assert.ok(
						openReshape.status === 1 && Arr.some(openReshape.lines, Str.includes("GZ0090")),
						`--reshape while retained open-window writeFunction depends on Config refuses GZ0090: ${Arr.join(openReshape.lines, "\n")}`
					)

					yield* fs.writeFileString(`${dir}/tbl-alt.schema.ts`, reshapeSchema("v1-drain"))
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1_drain"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1_close", "--contract"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

					yield* fs.writeFileString(`${dir}/tbl-alt.schema.ts`, reshapeSchema("v2"))
					yield* ok([
						"migrate",
						"new",
						"grizzle.config.ts",
						"v2_reshape",
						"--contract",
						"--reshape",
						`${root}.Config`
					])
					yield* ok(["generate", "grizzle.config.ts"])

					yield* q(`INSERT INTO "${root}"."Config" (id, code, kind) VALUES (1, 'c1', 0)`)
					const guardRefused = yield* runRaw(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					assert.ok(
						guardRefused.status !== 0 && Arr.some(guardRefused.lines, Str.includes("GZ010")),
						`--reshape on a non-empty table refuses at runtime with GZ010: ${Arr.join(guardRefused.lines, "\n")}`
					)
					assert.deepEqual(yield* genCount(), ["3"], "GZ010 guard refusal leaves generation at 3")

					yield* q(`DELETE FROM "${root}"."Config"`)
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					assert.deepEqual(yield* genCount(), ["4"], "empty-table --reshape commits cleanly")

					const configOidAfter = yield* q(
						`SELECT c.oid::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Config'`
					)
					assert.deepEqual(
						configOidAfter,
						configOidBefore,
						"empty-table --reshape preserves Config pg_class.oid in place"
					)

					const domainValid = yield* q(
						`SELECT c.convalidated::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'KindEnum' AND c.contype = 'c'`
					)
					assert.deepEqual(domainValid, ["true"], "widened KindEnum domain constraint is validated")

					const wroteV2 = yield* callClient({
						op: "addConfigs",
						rows: [{ id: "9007199254740991", slug: "main", kind: "beta" }]
					})
					assert.ok(
						Str.includes('"ok":true')(wroteV2),
						`v2 client write with int8 id, new PK slug, and widened enum 'beta' commits: ${wroteV2}`
					)
					const readV2 = yield* callClient({ op: "allConfigs" })
					assert.ok(
						Str.includes('"ok":true')(readV2) &&
							Str.includes('"main"')(readV2) &&
							Str.includes('"beta"')(readV2),
						`v2 client read returns reshaped row: ${readV2}`
					)
				})
			),
	oracle: {
		kind: "specification",
		name: "PG19-safe online in-place ALTER TABLE/DOMAIN (AddColumn+DropDefault, DropColumn, NOT VALID+VALIDATE CHECK, CONCURRENT UNIQUE+USING INDEX) and runtime-guarded empty-table --reshape"
	},
	box: "(scenario: populated-online-lifecycle | check-violation-and-repair | empty-table-reshape-and-populated-guard)",
	kept: [],
	kills: []
})
