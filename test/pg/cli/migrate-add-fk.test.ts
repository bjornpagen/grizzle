/**
 * Live PostgreSQL 19 end-to-end verification of incremental cross-table foreign key migrations (`Grizzle.Migrate.Draft`
 * + `Grizzle.Migrate.Gate` + `Grizzle.Migrate.Coordinated` + `packages/cli/src/apply.ts`):
 *
 * - Scenario A1 (existing `Child` -> existing `Parent`): adding `g.inclusion` between two already-installed tables
 *   drafts two verified transactions (`ADD CONSTRAINT ... FOREIGN KEY ... NOT VALID`, then
 *   `-- grizzle: new-transaction` + `VALIDATE CONSTRAINT`). Verified on PG19 with:
 *   1. valid pre-existing rows: migrates cleanly, leaves `pg_constraint.convalidated = true`, re-runs idempotently,
 *      accepts valid writes, and rejects orphan inserts with `23503`;
 *   2. pre-existing orphan row in `Child`: refuses migration with `23503`, leaves `generation` at 1, and once the
 *      orphan row is repaired, re-running `grizzle migrate` idempotently skips the already-added `NOT VALID` FK,
 *      validates it cleanly, advances `generation` to 2, and enforces the FK on subsequent writes.
 * - Scenario A2 (existing `Child` -> existing `Parent` + new table `Audit` with FK `Audit -> Parent` + new `CheckLaw`
 *   on `Parent` in the same migration folder): drafts verified multi-transaction SQL, applies cleanly on PG19, leaves
 *   both FKs validated (`convalidated = true`), and enforces both FKs and the `CheckLaw`.
 * - Scenario B (brand-new `Written` `NewChild` with FK `NewChild -> Parent` + new `CheckLaw` touching existing `Parent`
 *   in the same migration folder): drafts two verified transactions (read-only `CheckLaw` first, then
 *   `-- grizzle: new-transaction` `CREATE TABLE NewChild` + validated `FOREIGN KEY`, zero `NOT VALID`). Verified on
 *   PG19 with a pre-existing violating row in `Parent` (refused `23514`, leaving zero `NewChild` table and `generation`
 *   at 1), followed by repair and clean migration enforcing both the FK and the law.
 *
 * Oracle: PostgreSQL 19 `pg_constraint` (`contype`, `convalidated`), `pg_class`, `__grizzle__MigAddFk.generation`,
 * and live generated client writes.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the incremental add-FK migration test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-add-fk",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "MigAddFk"
const internals = `"__grizzle__${root}"`

const configText = (retireZero: boolean) => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["mig-add-fk.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: [${retireZero ? `{ root: "${root}", ordinal: 0 }` : ""}]
} satisfies gConfig.Config
`

interface SchemaOpts {
	readonly includeChild: boolean
	readonly includeChildFk: boolean
	readonly includeAudit: boolean
	readonly includeAuditFk: boolean
	readonly includeParentLaw: boolean
}

const schemaSource = (opts: SchemaOpts): string => {
	const rels = Arr.filter(
		["Parent", opts.includeChild ? "Child" : "", opts.includeAudit ? "Audit" : ""],
		Str.isNonEmpty
	)
	const constraints = Arr.filter(
		[
			"ParentUnit",
			opts.includeChild && opts.includeChildFk
				? `g.inclusion(
			"ChildOfParent",
			g.hidden,
			g.on(Child, (c) => [c.parentId]),
			g.on(Parent, (p) => [p.id])
		)`
				: "",
			opts.includeAudit && opts.includeAuditFk
				? `g.inclusion(
			"AuditOfParent",
			g.hidden,
			g.on(Audit, (a) => [a.parentId]),
			g.on(Parent, (p) => [p.id])
		)`
				: "",
			opts.includeParentLaw
				? `g.denialConstraint("ParentWeightPositive", g.hidden, (r) => {
			const { p } = r.vars({ p: Parent })
			return r
				.atom(Parent, { id: p.id, weight: p.weight })
				.select(g.le(p.weight, 0n))
				.project({ id: p.id })
		})`
				: ""
		],
		Str.isNonEmpty
	)
	const writes = Arr.filter(
		["addParents", opts.includeChild ? "addChildren" : "", opts.includeAudit ? "addAudits" : ""],
		Str.isNonEmpty
	)
	const policies = Arr.filter(
		[
			"g.policy(Parent, g.allTuples)",
			opts.includeChild ? "g.policy(Child, g.allTuples)" : "",
			opts.includeAudit ? "g.policy(Audit, g.allTuples)" : ""
		],
		Str.isNonEmpty
	)
	return `import * as g from "@bjornpagen/grizzle/schema"

export const ParentUnit = g.lockGroup("ParentUnit", { id: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
export const Parent = g.relationUnder(ParentUnit, "Parent", { id: g.int8, weight: g.int8 }, (p) => [p.id])
${opts.includeChild ? `export const Child = g.relation("Child", { id: g.int8, parentId: g.int8 }, (c) => [c.id])` : ""}
${opts.includeAudit ? `export const Audit = g.relation("Audit", { id: g.int8, parentId: g.int8 }, (a) => [a.id])` : ""}

export const MigAddFk = g.schema(
	"MigAddFk",
	[${Arr.join(rels, ", ")}],
	[${Arr.join(constraints, ",\n\t\t")}]
)

export const addParents = g.updateProgram(
	"addParents",
	MigAddFk,
	g.call,
	g
		.transition(MigAddFk)
		.params({ rows: g.tuplesOf(Parent) })
		.changes((u, p) => [u.insert(Parent, p.rows)]),
	[],
	[],
	() => []
)
${
	opts.includeChild
		? `
export const addChildren = g.updateProgram(
	"addChildren",
	MigAddFk,
	g.call,
	g
		.transition(MigAddFk)
		.params({ rows: g.tuplesOf(Child) })
		.changes((u, p) => [u.insert(Child, p.rows)]),
	[],
	[],
	() => []
)`
		: ""
}
${
	opts.includeAudit
		? `
export const addAudits = g.updateProgram(
	"addAudits",
	MigAddFk,
	g.call,
	g
		.transition(MigAddFk)
		.params({ rows: g.tuplesOf(Audit) })
		.changes((u, p) => [u.insert(Audit, p.rows)]),
	[],
	[],
	() => []
)`
		: ""
}

export const writer = g.principal(
	"writer",
	MigAddFk,
	[],
	[],
	[${Arr.join(writes, ", ")}],
	[],
	[],
	[${Arr.join(policies, ", ")}],
	[],
	[]
)

export const fk_app = g.loginRole("fk_app", MigAddFk, [writer], 4, 10_000)
`
}

const writeClientScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/mig-add-fk.schema.g.js"

const req = JSON.parse(process.argv[process.argv.length - 1])
const who = G.principal(T.fk_app.roles.writer, {})
const layer = G.NodeDb.layer({
	login: T.fk_app,
	deploymentId: "mig-add-fk-test",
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
		return G.write(T.addParents, { rows: req.rows.map((r) => ({ id: BigInt(r.id), weight: BigInt(r.weight) })) }, who)
	}
	if (req.op === "addChildren") {
		return G.write(T.addChildren, { rows: req.rows.map((r) => ({ id: BigInt(r.id), parentId: BigInt(r.parentId) })) }, who)
	}
	if (req.op === "addAudits") {
		return G.write(T.addAudits, { rows: req.rows.map((r) => ({ id: BigInt(r.id), parentId: BigInt(r.parentId) })) }, who)
	}
	throw new Error("unknown op " + req.op)
}

const r = await Effect.runPromise(
	Effect.result(runOp()).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer))
)
if (r._tag === "Success") {
	console.log(JSON.stringify({ ok: true }))
} else {
	console.log(JSON.stringify({ ok: false, tag: r.failure._tag, constraint: r.failure.constraint ?? null }))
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
	"A1-valid",
	"A1-orphan-repair",
	"A2-combined",
	"B-new-child-with-law"
] as const
type ScenarioKind = (typeof scenarioKinds)[number]

const scenarioBox = finite<ScenarioKind>((source) => source.draw(element(scenarioKinds)))

export const incrementalCrossTableFkMigrationsOnPg19 = property.exhaust(scenarioBox, {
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
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-mig-fk-${scenario}-` })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(false))

					const q = (sql: string) => rows(member, database, sql)
					const ok = (argv: ReadonlyArray<string>) =>
						runOk(checkoutRoot, dir, argv, member, database)
					const runRaw = (argv: ReadonlyArray<string>) =>
						grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
					const callClient = (payload: unknown) =>
						Effect.map(
							node(
								dir,
								writeClientScript(checkoutRoot, dir),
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
					const fkState = (table: string, con: string) =>
						q(
							`SELECT c.contype::text, c.convalidated::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = '${root}' AND r.relname = '${table}' AND c.conname = '${con}'`
						)
					const genCount = () => q(`SELECT count(*) FROM ${internals}.generation`)

					if (scenario === "A1-valid" || scenario === "A1-orphan-repair") {
						yield* fs.writeFileString(
							`${dir}/mig-add-fk.schema.ts`,
							schemaSource({
								includeChild: true,
								includeChildFk: false,
								includeAudit: false,
								includeAuditFk: false,
								includeParentLaw: false
							})
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

						yield* q(`INSERT INTO "${root}"."Parent" (id, weight) VALUES (1, 10), (2, 20)`)
						yield* q(
							scenario === "A1-valid"
								? `INSERT INTO "${root}"."Child" (id, "parentId") VALUES (100, 1), (101, 2)`
								: `INSERT INTO "${root}"."Child" (id, "parentId") VALUES (100, 1), (101, 999)`
						)

						yield* fs.writeFileString(
							`${dir}/mig-add-fk.schema.ts`,
							schemaSource({
								includeChild: true,
								includeChildFk: true,
								includeAudit: false,
								includeAuditFk: false,
								includeParentLaw: false
							})
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "add_fk"])
						const v2Dir = `${dir}/migrations/${root}/2_add_fk`
						const v2Files = yield* readFolderSql(v2Dir)
						assert.ok(
							Arr.some(v2Files, (f) =>
								Str.includes(
									`ALTER TABLE "${root}"."Child" ADD CONSTRAINT "ChildOfParent" FOREIGN KEY ("parentId") REFERENCES "${root}"."Parent" ("id") NOT VALID;`
								)(f.sql)
							),
							`expected NOT VALID FK statement in v2 folder: ${Arr.join(
								Arr.map(v2Files, (f) => `${f.name}: ${f.sql}`),
								"\n"
							)}`
						)
						assert.ok(
							Arr.some(v2Files, (f) =>
								Str.includes(
									`-- grizzle: new-transaction\nALTER TABLE "${root}"."Child" VALIDATE CONSTRAINT "ChildOfParent";`
								)(f.sql)
							),
							`expected -- grizzle: new-transaction VALIDATE CONSTRAINT in v2 folder: ${Arr.join(
								Arr.map(v2Files, (f) => `${f.name}: ${f.sql}`),
								"\n"
							)}`
						)
						yield* ok(["generate", "grizzle.config.ts"])

						if (scenario === "A1-orphan-repair") {
							const refused = yield* runRaw(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
							assert.ok(
								refused.status !== 0 &&
									Arr.some(refused.lines, Str.includes("23503")) &&
									Arr.some(refused.lines, Str.includes("ChildOfParent")),
								`orphan row in Child must fail validation with 23503 naming ChildOfParent: ${String(refused.status)} ${Arr.join(refused.lines, "; ")}`
							)
							assert.deepEqual(
								yield* genCount(),
								["1"],
								"refused FK validation leaves generation history at 1"
							)
							yield* q(`DELETE FROM "${root}"."Child" WHERE id = 101`)
						}

						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(yield* genCount(), ["2"], "v2 generation committed")
						assert.deepEqual(
							yield* fkState("Child", "ChildOfParent"),
							["f|true"],
							"ChildOfParent FK exists and is validated (convalidated = true)"
						)

						const repeat = yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.ok(
							Arr.some(repeat.lines, Str.includes("2_add_fk already applied")),
							`repeat migrate is idempotent: ${Arr.join(repeat.lines, "; ")}`
						)

						const goodWrite = yield* callClient({
							op: "addChildren",
							rows: [{ id: 102, parentId: 1 }]
						})
						assert.ok(
							Str.includes('"ok":true')(goodWrite),
							`valid child insert commits: ${goodWrite}`
						)
						const badWrite = yield* callClient({
							op: "addChildren",
							rows: [{ id: 103, parentId: 888 }]
						})
						assert.ok(
							Str.includes('"ok":false')(badWrite) && Str.includes("ChildOfParent")(badWrite),
							`orphan child insert refused by ChildOfParent FK: ${badWrite}`
						)
						return
					}

					if (scenario === "A2-combined") {
						yield* fs.writeFileString(
							`${dir}/mig-add-fk.schema.ts`,
							schemaSource({
								includeChild: true,
								includeChildFk: false,
								includeAudit: false,
								includeAuditFk: false,
								includeParentLaw: false
							})
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						yield* q(`INSERT INTO "${root}"."Parent" (id, weight) VALUES (1, 10)`)
						yield* q(`INSERT INTO "${root}"."Child" (id, "parentId") VALUES (10, 1)`)

						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(true))
						yield* fs.writeFileString(
							`${dir}/mig-add-fk.schema.ts`,
							schemaSource({
								includeChild: true,
								includeChildFk: true,
								includeAudit: true,
								includeAuditFk: true,
								includeParentLaw: true
							})
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "fk_audit_law"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

						assert.deepEqual(yield* genCount(), ["2"], "combined v2 generation committed")
						assert.deepEqual(yield* fkState("Child", "ChildOfParent"), ["f|true"])
						assert.deepEqual(yield* fkState("Audit", "AuditOfParent"), ["f|true"])

						const badChild = yield* callClient({
							op: "addChildren",
							rows: [{ id: 11, parentId: 999 }]
						})
						assert.ok(
							Str.includes('"ok":false')(badChild) && Str.includes("ChildOfParent")(badChild),
							`ChildOfParent FK enforced: ${badChild}`
						)
						const badAudit = yield* callClient({
							op: "addAudits",
							rows: [{ id: 20, parentId: 999 }]
						})
						assert.ok(
							Str.includes('"ok":false')(badAudit) && Str.includes("AuditOfParent")(badAudit),
							`AuditOfParent FK enforced: ${badAudit}`
						)
						const badParent = yield* callClient({
							op: "addParents",
							rows: [{ id: 2, weight: 0 }]
						})
						assert.ok(
							Str.includes('"ok":false')(badParent) &&
								Str.includes("ParentWeightPositive")(badParent),
							`ParentWeightPositive law enforced: ${badParent}`
						)
						const okAudit = yield* callClient({
							op: "addAudits",
							rows: [{ id: 21, parentId: 1 }]
						})
						assert.ok(Str.includes('"ok":true')(okAudit), `valid Audit insert commits: ${okAudit}`)
						return
					}

					yield* fs.writeFileString(
						`${dir}/mig-add-fk.schema.ts`,
						schemaSource({
							includeChild: false,
							includeChildFk: false,
							includeAudit: false,
							includeAuditFk: false,
							includeParentLaw: false
						})
					)
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					yield* q(`INSERT INTO "${root}"."Parent" (id, weight) VALUES (1, 10), (2, 0)`)

					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(true))
					yield* fs.writeFileString(
						`${dir}/mig-add-fk.schema.ts`,
						schemaSource({
							includeChild: false,
							includeChildFk: false,
							includeAudit: true,
							includeAuditFk: true,
							includeParentLaw: true
						})
					)
					yield* ok(["migrate", "new", "grizzle.config.ts", "new_child_and_law"])
					const v2Files = yield* readFolderSql(`${dir}/migrations/${root}/2_new_child_and_law`)
					const allV2Sql = Arr.join(
						Arr.map(v2Files, (f) => f.sql),
						"\n"
					)
					assert.ok(
						Str.includes("-- grizzle: new-transaction\n")(allV2Sql) &&
							Str.includes("ParentWeightPositive")(allV2Sql) &&
							Str.includes(
								`ALTER TABLE "${root}"."Audit" ADD CONSTRAINT "AuditOfParent" FOREIGN KEY`
							)(allV2Sql) &&
							!Str.includes("NOT VALID")(allV2Sql),
						`Scenario B drafts read-only CheckLaw tx followed by atomic new-table + validated FK tx: ${allV2Sql}`
					)
					yield* ok(["generate", "grizzle.config.ts"])

					const refusedLaw = yield* runRaw(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					assert.ok(
						refusedLaw.status !== 0 &&
							Arr.some(refusedLaw.lines, Str.includes("23514")) &&
							Arr.some(refusedLaw.lines, Str.includes("ParentWeightPositive")),
						`violating Parent row refuses CheckLaw with 23514 before creating Audit: ${String(refusedLaw.status)} ${Arr.join(refusedLaw.lines, "; ")}`
					)
					assert.deepEqual(yield* genCount(), ["1"], "refused Scenario B keeps generation at 1")
					const auditExistsBeforeRepair = yield* q(
						`SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Audit'`
					)
					assert.deepEqual(
						auditExistsBeforeRepair,
						["0"],
						"read-only CheckLaw failed before CREATE TABLE Audit ran (zero leftover table)"
					)

					yield* q(`UPDATE "${root}"."Parent" SET weight = 5 WHERE id = 2`)
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					assert.deepEqual(yield* genCount(), ["2"], "repaired Scenario B migrates cleanly")
					assert.deepEqual(yield* fkState("Audit", "AuditOfParent"), ["f|true"])

					const badAudit = yield* callClient({
						op: "addAudits",
						rows: [{ id: 1, parentId: 999 }]
					})
					assert.ok(
						Str.includes('"ok":false')(badAudit) && Str.includes("AuditOfParent")(badAudit),
						`AuditOfParent FK enforced after Scenario B migration: ${badAudit}`
					)
					const okAudit = yield* callClient({
						op: "addAudits",
						rows: [{ id: 2, parentId: 2 }]
					})
					assert.ok(Str.includes('"ok":true')(okAudit), `valid Audit insert commits: ${okAudit}`)
				})
			),
	oracle: {
		kind: "specification",
		name: "PG19-safe multi-transaction incremental FK migrations (NOT VALID + VALIDATE on existing child, read-only CheckLaw + validated FK on new empty child)"
	},
	box: "(scenario: A1-valid | A1-orphan-repair | A2-combined | B-new-child-with-law)",
	kept: [],
	kills: []
})
