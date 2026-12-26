/**
 * Dropping a table, its refinement type's domain, the write program that filled it and that program's principal, while
 * a deployment of the generation that calls the program still runs, verified end-to-end on live PostgreSQL 19:
 *
 * - `v1` installs `RetDrop.Item` and `RetDrop.Legacy` (a column of the domain `RetDrop.Code`), principal `writer`
 *   (`mark`, inserting `Item`) and principal `migrator` (`seed`, inserting `Legacy`) on login `app`. A `v1` client
 *   (deployment `retdrop-v1`) calls both, so its lease stands and `Legacy` holds rows.
 * - One folder cannot do it: the schema without `seed`, `migrator`, `Legacy` and `Code`, drafted with
 *   `--drop RetDrop.Legacy`, is refused GZ0090, with or without `--contract`, because the installation keeps `seed`'s
 *   write function for the generation it still serves beside. The refusal names the route (`--contract`, once that
 *   generation's deployments have drained) and no command the command line does not have; no folder is written.
 * - Two folders do it. `retire_seed` (the schema without `seed` and `migrator`, the table kept) drafts with no DROP and
 *   no REVOKE and applies while `retdrop-v1` runs, which goes on calling `seed`. `drop_legacy` (the schema without the
 *   table and the domain), drafted with `--contract --drop RetDrop.Legacy`, drops the kept write function, the table,
 *   the domain and `migrator`'s roles; without `--drop` it is refused GZ1001, the rows being the author's to lose.
 * - `grizzle migrate` refuses `drop_legacy` (GZ0918, naming `retdrop-v1`) while that deployment's lease stands, the
 *   table and its rows untouched; once the deployment has drained it applies, and `pg_catalog` holds no `Legacy`, no
 *   `Code`, one write function and no role of `migrator`, with `Item`'s rows as they were and a `v3` client writing.
 *
 * Oracle: `Migrate.Draft` (`place`, `nextObjects`, `releasedOf`), `apply.ts`'s lease admission, and PostgreSQL 19's
 * `pg_class` / `pg_type` / `pg_proc` / `pg_roles` catalogs.
 */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/cli/maintain-call-internals.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-drop-served-table",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** Whether `first` appears in `text`, and before `second` does. */
const precedes = (text: string, first: string, second: string): boolean => {
	const a = Str.indexOf(first)(text)
	const b = Str.indexOf(second)(text)
	return Option.isSome(a) && Option.isSome(b) && a.value < b.value
}

const root = "RetDrop"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["retdrop.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

/** `v1`: everything. `retired`: without `seed` and `migrator`. `dropped`: also without `Legacy` and `Code`. */
type SchemaVersion = "v1" | "retired" | "dropped"

const schemaText = (
	version: SchemaVersion
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4, note: g.str.bytes(64) }, (i) => [i.id])
${
	version === "dropped"
		? `export const ${root} = g.schema("${root}", [Item], [])`
		: `export const Code = g.refinement("Code", g.str.bytes(8))
export const Legacy = g.relation("Legacy", { id: g.int4, code: Code }, (l) => [l.id])
export const ${root} = g.schema("${root}", [Item, Legacy], [])`
}

export const mark = g.updateProgram(
	"mark",
	${root},
	g.call,
	g.transition(${root}).params({ rows: g.tuplesOf(Item) }).changes((u, p) => [u.insert(Item, p.rows)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	${root},
	[],
	[],
	[mark],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

${
	version === "v1"
		? `export const seed = g.updateProgram(
	"seed",
	${root},
	g.call,
	g.transition(${root}).params({ rows: g.tuplesOf(Legacy) }).changes((u, p) => [u.insert(Legacy, p.rows)]),
	[],
	[],
	() => []
)

export const migrator = g.principal(
	"migrator",
	${root},
	[],
	[],
	[seed],
	[],
	[],
	[g.policy(Legacy, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", ${root}, [writer, migrator], 4, 10_000)`
		: `export const app = g.loginRole("app", ${root}, [writer], 4, 10_000)`
}
`

const readFolderSql = Effect.fn("readFolderSql")(function* (folderDir: string) {
	const fs = yield* FileSystem.FileSystem
	const names = Arr.sort(
		Arr.filter(yield* fs.readDirectory(folderDir), Str.endsWith(".sql")),
		Order.String
	)
	const texts = yield* Effect.forEach(names, (name) => fs.readFileString(`${folderDir}/${name}`))
	return Arr.join(texts, "\n")
})

const clientPrologue = (module: string, deployment: string): ReadonlyArray<string> => [
	`import { Effect, Logger } from "effect"`,
	`import * as G from "@bjornpagen/grizzle/run"`,
	`import * as T from "./${module}"`,
	`const layer = G.NodeDb.layer({ login: T.app, deploymentId: ${JSON.stringify(deployment)}, reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
	`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
	`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`
]

/** The `v1` deployment `retdrop-v1`: `mark` and `seed`, one row each. */
const v1Client = (itemId: number, legacyId: number): string =>
	Arr.join(
		[
			...clientPrologue("retdrop.v1.g.js", "retdrop-v1"),
			`must("mark", await call(G.write(T.mark, { rows: [{ id: ${String(itemId)}, note: "v1" }] }, G.principal(T.app.roles.writer, {}))))`,
			`must("seed", await call(G.write(T.seed, { rows: [{ id: ${String(legacyId)}, code: "old" }] }, G.principal(T.app.roles.migrator, {}))))`
		],
		"\n"
	)

/** A deployment of the current generated module: `mark`, one row. */
const currentClient = (deployment: string, itemId: number): string =>
	Arr.join(
		[
			...clientPrologue("retdrop.schema.g.js", deployment),
			`must("mark", await call(G.write(T.mark, { rows: [{ id: ${String(itemId)}, note: ${JSON.stringify(deployment)} }] }, G.principal(T.app.roles.writer, {}))))`
		],
		"\n"
	)

const runLifecycle = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-retdrop-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})
			const client = (label: string, program: string) =>
				Effect.map(node(dir, program, [], memberPg, database, asSuperuser), (r) => {
					assert.equal(r.status, 0, `${label}: ${Arr.join(r.lines, "; ")}`)
					return r
				})
			const one = (sql: string) => rows(memberPg, database, sql)
			const folders = fs.readDirectory(`${dir}/migrations/${root}`)
			const itemRows = one(`SELECT "id" || '|' || "note" FROM "${root}"."Item" ORDER BY "id"`)
			const legacyRows = one(`SELECT "id" || '|' || "code" FROM "${root}"."Legacy" ORDER BY "id"`)
			const legacyTables = one(
				`SELECT count(*) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Legacy'`
			)
			const codeDomains = one(
				`SELECT count(*) FROM pg_catalog.pg_type AS t JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'Code' AND t.typtype = 'd'`
			)
			const writeFunctions = one(
				`SELECT count(*) FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND pg_catalog.starts_with(p.proname, 'w__')`
			)
			const migratorRoles = one(
				`SELECT rolname FROM pg_catalog.pg_roles WHERE pg_catalog.strpos(rolname, '${root}__migrator') > 0 ORDER BY rolname`
			)

			yield* fs.writeFileString(`${dir}/retdrop.schema.ts`, schemaText("v1"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* fs.copyFile(`${dir}/retdrop.schema.g.js`, `${dir}/retdrop.v1.g.js`)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			yield* client("the v1 deployment calls mark and seed", v1Client(1, 1))
			assert.deepEqual(yield* legacyRows, ["1|old"], "seed filled Legacy")
			assert.deepEqual(
				yield* writeFunctions,
				["2"],
				"v1 installs mark's and seed's write functions"
			)

			yield* fs.writeFileString(`${dir}/retdrop.schema.ts`, schemaText("dropped"))
			for (const flags of [[], ["--contract"]]) {
				const said = Arr.isReadonlyArrayNonEmpty(flags) ? "with --contract" : "without --contract"
				const refused = yield* run([
					"migrate",
					"new",
					"grizzle.config.ts",
					"one_step",
					...flags,
					"--drop",
					`${root}.Legacy`
				])
				const text = Arr.join(refused.lines, "\n")
				assert.ok(
					refused.status === 1 && Str.includes("GZ0090")(text),
					`one folder drafted ${said} is refused GZ0090: ${text}`
				)
				assert.ok(
					Str.includes(`\`${root}\`.\`Legacy\``)(text) &&
						Str.includes(`\`__grizzle__${root}\`.\`w__`)(text),
					`the refusal of one folder drafted ${said} names the table and the kept write function: ${text}`
				)
				assert.ok(
					Str.includes("which a generation the installation still serves keeps")(text) &&
						Str.includes("--contract")(text) &&
						Str.includes("drained")(text) &&
						!Str.includes("if a generation")(text),
					`the refusal of one folder drafted ${said} names the exact non-hedging window route (--contract once drained): ${text}`
				)
				assert.ok(
					!Str.includes("grizzle gc")(text),
					`the refusal of one folder drafted ${said} names no command the command line does not have: ${text}`
				)
			}
			unorderedEqual(yield* folders, ["1_init"], "a refused draft writes no folder")

			yield* fs.writeFileString(`${dir}/retdrop.schema.ts`, schemaText("retired"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "retire_seed"])
			const retireSql = yield* readFolderSql(`${dir}/migrations/${root}/2_retire_seed`)
			assert.ok(
				!Str.includes("DROP ")(retireSql) && !Str.includes("REVOKE ")(retireSql),
				`2_retire_seed drops and revokes nothing:\n${retireSql}`
			)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			yield* client("the v1 deployment still calls seed beside generation 2", v1Client(2, 2))
			yield* client("a deployment of generation 2 calls mark", currentClient("retdrop-v2", 3))
			assert.deepEqual(yield* legacyRows, ["1|old", "2|old"], "the kept seed still fills Legacy")
			assert.deepEqual(yield* writeFunctions, ["2"], "generation 2 keeps seed's write function")
			assert.deepEqual(
				yield* migratorRoles,
				[`r__${root}__migrator`, `w__${root}__migrator`],
				"generation 2 keeps migrator's roles"
			)

			yield* fs.writeFileString(`${dir}/retdrop.schema.ts`, schemaText("dropped"))
			const unauthorized = yield* run([
				"migrate",
				"new",
				"grizzle.config.ts",
				"drop_legacy",
				"--contract"
			])
			assert.ok(
				unauthorized.status === 1 && Arr.some(unauthorized.lines, Str.includes("GZ1001")),
				`--contract without --drop loses no rows (GZ1001): ${Arr.join(unauthorized.lines, "; ")}`
			)
			yield* ok([
				"migrate",
				"new",
				"grizzle.config.ts",
				"drop_legacy",
				"--contract",
				"--drop",
				`${root}.Legacy`
			])
			const dropSql = yield* readFolderSql(`${dir}/migrations/${root}/3_drop_legacy`)
			for (const statement of [
				`DROP FUNCTION "__grizzle__${root}".w__`,
				`DROP TABLE "${root}"."Legacy"`,
				`DROP DOMAIN "${root}"."Code"`,
				`DROP ROLE "r__${root}__migrator"`,
				`DROP ROLE "w__${root}__migrator"`
			]) {
				assert.ok(Str.includes(statement)(dropSql), `3_drop_legacy holds ${statement}:\n${dropSql}`)
			}
			assert.ok(
				precedes(dropSql, "DROP FUNCTION", "DROP TABLE") &&
					precedes(dropSql, "DROP TABLE", "DROP DOMAIN"),
				`3_drop_legacy drops the write function, then the table, then the domain:\n${dropSql}`
			)
			yield* ok(["generate", "grizzle.config.ts"])

			const leased = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.ok(
				leased.status === 1 &&
					Arr.some(leased.lines, (l) => Str.includes("GZ0918")(l) && Str.includes("retdrop-v1")(l)),
				`3_drop_legacy is refused while retdrop-v1 leases its binding (GZ0918): ${Arr.join(leased.lines, "; ")}`
			)
			assert.deepEqual(yield* legacyRows, ["1|old", "2|old"], "a refused apply drops no row")

			yield* one(`DELETE FROM ${internals}.binding_lease WHERE deployment = 'retdrop-v1'`)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			assert.deepEqual(yield* legacyTables, ["0"], "Legacy is dropped")
			assert.deepEqual(yield* codeDomains, ["0"], "Code's domain is dropped")
			assert.deepEqual(yield* writeFunctions, ["1"], "seed's write function is dropped")
			assert.deepEqual(yield* migratorRoles, [], "migrator's roles are dropped")
			yield* client("a deployment of generation 3 calls mark", currentClient("retdrop-v3", 4))
			assert.deepEqual(
				yield* itemRows,
				["1|v1", "2|v1", "3|retdrop-v2", "4|retdrop-v3"],
				"Item holds every row written before, beside and after the drop"
			)
		})
	)

/**
 * A table, its domain, the program that filled it and that program's principal are dropped online in two folders
 * (expand, then `--contract --drop` once the old generation's deployments have drained), and the one folder that
 * cannot do it is refused in words that name that route.
 */
export const servedTableDropsInTwoFoldersAndTheOneFolderRefusalNamesTheRoute = property.exhaust(
	finite(() => "v1-one-folder-refused-retire-seed-drop-legacy-pg19"),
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
						const drop = dropRoles(clone.member, clone.name, root)
						yield* drop
						yield* runLifecycle(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Migrate.Draft's window (place, nextObjects, releasedOf) and apply.ts's lease admission on live PostgreSQL 19"
		},
		box: "v1 -> one folder refused (GZ0090) -> retire_seed (expand) -> drop_legacy (--contract --drop), leased then drained, on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
