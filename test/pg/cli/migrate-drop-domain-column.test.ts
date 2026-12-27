/**
 * Live PostgreSQL 19 verification that `--drop <schema>.<relation>.<attribute>` drops a column whose type is an
 * enumeration's domain or a composite-backed sum type from a populated table online, exactly as it drops a column of
 * a built-in type (`Grizzle.Migrate.Draft.planTableChange`), and that the no-longer-declared domain and composite
 * types are dropped after it.
 *
 * - `populated-domain-column-drop`:
 *   1. v1 installs `DomCol.Member(id, name, role: MemberRole)` and two rows are stored. No program reads or writes `role`.
 *   2. v2 declares neither `role` nor `MemberRole`. Drafting without `--drop` refuses `GZ1001` (never `GZ1007`: the
 *      table needs no reshape). Drafting with `--contract --drop DomCol.Member.role` drafts `ALTER TABLE ... DROP COLUMN
 *      "role"` and `DROP DOMAIN "DomCol"."MemberRole"`, with no empty-table guard.
 *   3. The folder applies over the two rows: they keep `id` and `name`, the column and the domain are gone, and the
 *      table's `pg_class.oid` and `relfilenode` are the ones it had (no row was rewritten).
 * - `populated-composite-column-drop`:
 *   1. v1 installs `DomCol.Member(id, name, payload: MemberPayload)` where `MemberPayload` is a `g.sum` backed by
 *      composite `CREATE TYPE` objects, and two rows (one per arm) are stored.
 *   2. v2 removes `payload` and `MemberPayload` (keeping `MemberPayloadKind` while generation 0's retained composite
 *      stays in the open window). Drafting without `--drop` refuses `GZ1001` (never `GZ1007`). Drafting with
 *      `--contract --drop DomCol.Member.payload` drafts `DROP COLUMN "payload"` and `DROP DOMAIN "DomCol"."MemberPayload"`
 *      with no empty-table guard. Applying over the two rows keeps `id` and `name` and leaves `oid` and `relfilenode`
 *      unchanged.
 *   3. v3 removes `MemberPayloadKind` under `--contract`, closing the window so both composite `CREATE TYPE` objects
 *      (`DROP TYPE`) and `MemberPayloadKind` (`DROP DOMAIN`) are dropped cleanly with zero remaining composite types.
 *
 * Bound: `ALTER TABLE ... DROP COLUMN` takes ACCESS EXCLUSIVE on the table for one catalog write and reads no row
 * (`Migrate.Axioms` `DropColumn`: `CatalogOnly`); the unchanged `relfilenode` is the measurement.
 *
 * Oracle: PostgreSQL 19 `pg_class`, `pg_attribute`, `pg_type`, `__grizzle__DomCol.generation`, and a generated read.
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
 * @owner the domain-typed column drop migration test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-drop-domain-column",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "DomCol"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["dom-col.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const domainSchemaText = (
	hasRole: boolean
): string => `import * as g from "@bjornpagen/grizzle/schema"
${hasRole ? `\nexport const MemberRole = g.enumeration("MemberRole", ["owner", "editor"])` : ""}
export const Member = g.relation(
	"Member",
	{ id: g.int8, name: g.str.bytes(64)${hasRole ? ", role: MemberRole.one" : ""} },
	(m) => [m.id]
)

export const DomCol = g.schema("DomCol", [Member], [])

export const allMembers = g
	.query("allMembers", DomCol)
	.scans(Member)
	.rule((r) => {
		const { m } = r.vars({ m: Member })
		return r.atom(Member, { id: m.id, name: m.name }).project({ id: m.id, name: m.name })
	})

export const app = g.principal(
	"app",
	DomCol,
	[],
	[allMembers],
	[],
	[],
	[],
	[g.policy(Member, g.allTuples)],
	[],
	[]
)

export const domcol_app = g.loginRole("domcol_app", DomCol, [app], 4, 10_000)
`

const compositeSchemaText = (
	phase: "v1" | "v2" | "v3"
): string => `import * as g from "@bjornpagen/grizzle/schema"
${
	phase === "v1"
		? `
export const MemberPayloadKind = g.unorderedEnumeration("MemberPayloadKind", ["none", "stated"])
export const MemberPayload = g.sum(
	"MemberPayload",
	MemberPayloadKind,
	{
		none: {},
		stated: { seq: g.int8, note: g.str.bytes(64) }
	},
	{
		none: g.noCheck,
		stated: g.noCheck
	}
)`
		: phase === "v2"
			? `\nexport const MemberPayloadKind = g.unorderedEnumeration("MemberPayloadKind", ["none", "stated"])`
			: ""
}
export const Member = g.relation(
	"Member",
	{ id: g.int8, name: g.str.bytes(64)${phase === "v1" ? ", payload: MemberPayload" : ""} },
	(m) => [m.id]
)

export const DomCol = g.schema("DomCol", [Member], [${phase === "v2" ? "MemberPayloadKind" : ""}])

export const allMembers = g
	.query("allMembers", DomCol)
	.scans(Member)
	.rule((r) => {
		const { m } = r.vars({ m: Member })
		return r.atom(Member, { id: m.id, name: m.name }).project({ id: m.id, name: m.name })
	})

export const app = g.principal(
	"app",
	DomCol,
	[],
	[allMembers],
	[],
	[],
	[],
	[g.policy(Member, g.allTuples)],
	[],
	[]
)

export const domcol_app = g.loginRole("domcol_app", DomCol, [app], 4, 10_000)
`

const clientScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/dom-col.schema.g.js"

const who = G.principal(T.domcol_app.roles.app, {})
const layer = G.NodeDb.layer({
	login: T.domcol_app,
	deploymentId: "dom-col-test",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const r = await Effect.runPromise(
	Effect.result(G.read(T.allMembers, {}, who)).pipe(
		G.Deadline.within("20 seconds"),
		Effect.provide(layer)
	)
)
if (r._tag === "Success") {
	console.log(
		JSON.stringify({ ok: true, value: r.success }, (_, v) => (typeof v === "bigint" ? v.toString() : v))
	)
} else {
	console.log(JSON.stringify({ ok: false, tag: r.failure._tag }))
}
`

const scenarioKinds = ["populated-domain-column-drop", "populated-composite-column-drop"] as const
type ScenarioKind = (typeof scenarioKinds)[number]

const scenarioBox = finite<ScenarioKind>((source) => source.draw(element(scenarioKinds)))

export const dropsDomainTypedColumnOfPopulatedTableOnline = property.exhaust(scenarioBox, {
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
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-dom-col-${scenario}-` })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

					const q = (sql: string) => rows(member, database, sql)
					const runRaw = (argv: ReadonlyArray<string>) =>
						grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
					const ok = (argv: ReadonlyArray<string>) =>
						Effect.map(runRaw(argv), (r) => {
							assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
							return r
						})
					const tableFile = () =>
						q(
							`SELECT c.oid::text || '|' || c.relfilenode::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Member'`
						)

					const isComposite = scenario === "populated-composite-column-drop"
					const droppedCol = isComposite ? "payload" : "role"

					yield* fs.writeFileString(
						`${dir}/dom-col.schema.ts`,
						isComposite ? compositeSchemaText("v1") : domainSchemaText(true)
					)
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					if (isComposite) {
						const compsBefore = yield* q(
							`SELECT count(*) FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace JOIN pg_catalog.pg_class c ON c.oid = t.typrelid WHERE n.nspname IN ('${root}', '__grizzle__${root}') AND t.typtype = 'c' AND c.relkind = 'c'`
						)
						assert.ok(
							Number(compsBefore[0] ?? "0") >= 2,
							`v1 installs the sum's composite types: ${Arr.join(compsBefore, ",")}`
						)
						yield* q(
							`INSERT INTO "${root}"."Member" (id, name, payload) VALUES (1, 'ada', ROW(0, '{}')::"${root}"."MemberPayload"), (2, 'bo', ROW(1, '{"(hi,42)"}')::"${root}"."MemberPayload")`
						)
					} else {
						yield* q(
							`INSERT INTO "${root}"."Member" (id, name, role) VALUES (1, 'ada', 0), (2, 'bo', 1)`
						)
					}
					const fileBefore = yield* tableFile()

					yield* fs.writeFileString(
						`${dir}/dom-col.schema.ts`,
						isComposite ? compositeSchemaText("v2") : domainSchemaText(false)
					)
					const noDrop = yield* runRaw(["migrate", "new", "grizzle.config.ts", "v2_no_drop"])
					assert.ok(
						noDrop.status === 1 &&
							Arr.some(noDrop.lines, Str.includes("GZ1001")) &&
							!Arr.some(noDrop.lines, Str.includes("GZ1007")),
						`dropping a ${isComposite ? "composite" : "domain"}-typed column without --drop refuses GZ1001, never GZ1007: ${Arr.join(noDrop.lines, "\n")}`
					)

					const migrationName = isComposite ? "v2_drop_payload" : "v2_drop_role"
					yield* ok([
						"migrate",
						"new",
						"grizzle.config.ts",
						migrationName,
						"--contract",
						"--drop",
						`${root}.Member.${droppedCol}`
					])
					const folder = `${dir}/migrations/${root}/2_${migrationName}`
					const names = Arr.sort(
						Arr.filter(yield* fs.readDirectory(folder), Str.endsWith(".sql")),
						Order.String
					)
					const sql = Arr.join(
						yield* Effect.forEach(names, (name) => fs.readFileString(`${folder}/${name}`)),
						"\n"
					)
					const dropColumnAt = Str.indexOf(
						`ALTER TABLE "${root}"."Member" DROP COLUMN "${droppedCol}";`
					)(sql)
					const droppedDomainName = isComposite ? "MemberPayload" : "MemberRole"
					const dropDomainAt = Str.indexOf(`DROP DOMAIN "${root}"."${droppedDomainName}"`)(sql)
					assert.ok(
						dropColumnAt._tag === "Some" &&
							dropDomainAt._tag === "Some" &&
							dropColumnAt.value < dropDomainAt.value &&
							!Str.includes("empty-table reshape refused")(sql),
						`drafts DROP COLUMN, then DROP DOMAIN, with no empty-table guard:\n${sql}`
					)

					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					assert.deepEqual(
						yield* q(`SELECT count(*) FROM ${internals}.generation`),
						["2"],
						"the drop committed as generation 2"
					)
					assert.deepEqual(
						yield* q(`SELECT id || '|' || name FROM "${root}"."Member" ORDER BY id`),
						["1|ada", "2|bo"],
						"both rows keep id and name"
					)
					assert.deepEqual(
						yield* q(
							`SELECT count(*) FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Member' AND a.attname = '${droppedCol}' AND NOT a.attisdropped`
						),
						["0"],
						"the column is gone"
					)
					if (isComposite) {
						yield* fs.writeFileString(`${dir}/dom-col.schema.ts`, compositeSchemaText("v3"))
						yield* ok(["migrate", "new", "grizzle.config.ts", "v3_drop_composites", "--contract"])
						const v3Folder = `${dir}/migrations/${root}/3_v3_drop_composites`
						const v3Names = Arr.sort(
							Arr.filter(yield* fs.readDirectory(v3Folder), Str.endsWith(".sql")),
							Order.String
						)
						const v3Sql = Arr.join(
							yield* Effect.forEach(v3Names, (name) => fs.readFileString(`${v3Folder}/${name}`)),
							"\n"
						)
						assert.ok(
							Str.includes("DROP TYPE ")(v3Sql) &&
								Str.includes(`DROP DOMAIN "${root}"."MemberPayloadKind"`)(v3Sql),
							`closing the window drafts DROP TYPE for the composites and DROP DOMAIN for the tag enum:\n${v3Sql}`
						)
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(
							yield* q(`SELECT count(*) FROM ${internals}.generation`),
							["3"],
							"composite cleanup committed as generation 3"
						)
						assert.deepEqual(
							yield* q(
								`SELECT count(*) FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname IN ('MemberPayload', 'MemberPayloadKind')`
							),
							["0"],
							"the sum domain and its tag domain are gone"
						)
						assert.deepEqual(
							yield* q(
								`SELECT count(*) FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace JOIN pg_catalog.pg_class c ON c.oid = t.typrelid WHERE n.nspname IN ('${root}', '__grizzle__${root}') AND t.typtype = 'c' AND c.relkind = 'c' AND NOT (n.nspname = '__grizzle__${root}' AND t.typname IN ('staging_arm', 'applying_arm', 'lifecycle_cell'))`
							),
							["0"],
							"all composite types for the dropped column are gone"
						)
					} else {
						assert.deepEqual(
							yield* q(
								`SELECT count(*) FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'MemberRole'`
							),
							["0"],
							"the domain is gone"
						)
					}
					assert.deepEqual(
						yield* tableFile(),
						fileBefore,
						"the table keeps its oid and its relfilenode: no row was rewritten"
					)

					const ran = yield* node(
						dir,
						clientScript(checkoutRoot, dir),
						[],
						member,
						database,
						asSuperuser
					)
					const read = Arr.join(ran.lines, "\n")
					assert.ok(
						ran.status === 0 &&
							Str.includes('"ok":true')(read) &&
							Str.includes('"ada"')(read) &&
							Str.includes('"bo"')(read),
						`the generated read returns both rows: ${read}`
					)
				})
			),
	oracle: {
		kind: "specification",
		name: "PG19 online DROP COLUMN of a domain-typed or composite-typed column of a populated table under --drop, then DROP DOMAIN / DROP TYPE"
	},
	box: "(scenario: populated-domain-column-drop | populated-composite-column-drop)",
	kept: [],
	kills: []
})
