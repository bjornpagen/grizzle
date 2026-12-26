/**
 * `grizzle drain`, verified end-to-end on live PostgreSQL 19 over the two-folder drop of a served table
 * (test/pg/cli/migrate-drop-served-table.test.ts's lifecycle):
 *
 * - `grizzle migrate` refuses the `--contract --drop` folder while the deployment `drn-v1` leases a binding the
 *   folder's contracts do not hold (GZ0918), and its words name `grizzle drain`.
 * - `grizzle drain` of a name that leases nothing is refused (GZ0936) naming it and the deployments that do lease,
 *   and drains nothing, alone or beside a deployment that leases; while another session holds the installation's
 *   history lock it is refused at once (GZ0916), draining nothing.
 * - `grizzle drain grizzle.config.ts drn-v1` ends that deployment's one lease and prints it. PostgreSQL holds nothing
 *   that tells a deployment still serving from one that is gone, so a `drn-v1` that still serves is drained all the
 *   same: its next cold start leases again, and `grizzle migrate` refuses the folder over it again.
 * - Drained once it is gone, the folder applies: `pg_catalog` holds no `Legacy`. A `drn-v1` process started after the
 *   retirement is refused whole (`Stale`, `Migrated`), writing nothing.
 * - Several deployments drain in one command, each printed.
 *
 * Oracle: `apply.ts`'s `drain` and lease admission, `Migrate.Admin`'s `historyDrain` and `historyLive`, the runtime's
 * handshake (`lease_binding`), and PostgreSQL 19's `pg_class`.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import {
	asSuperuser,
	client as superuserClient,
	dropRoles,
	grizzle,
	node,
	rows,
	stateOf
} from "#test/pg/cli/cli.fixtures.ts"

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
	name: "drain",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Drn"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["drn.schema.ts"],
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

const clientPrologue = (module: string, deployment: string): ReadonlyArray<string> => [
	`import { Effect, Logger } from "effect"`,
	`import * as G from "@bjornpagen/grizzle/run"`,
	`import * as T from "./${module}"`,
	`const layer = G.NodeDb.layer({ login: T.app, deploymentId: ${JSON.stringify(deployment)}, reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
	`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
	`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`
]

/** The `v1` deployment `drn-v1`: `mark` and `seed`, one row each. */
const v1Client = (itemId: number, legacyId: number): string =>
	Arr.join(
		[
			...clientPrologue("drn.v1.g.js", "drn-v1"),
			`must("mark", await call(G.write(T.mark, { rows: [{ id: ${String(itemId)}, note: "v1" }] }, G.principal(T.app.roles.writer, {}))))`,
			`must("seed", await call(G.write(T.seed, { rows: [{ id: ${String(legacyId)}, code: "old" }] }, G.principal(T.app.roles.migrator, {}))))`
		],
		"\n"
	)

/** A deployment of the current generated module: `mark`, one row. */
const currentClient = (deployment: string, itemId: number): string =>
	Arr.join(
		[
			...clientPrologue("drn.schema.g.js", deployment),
			`must("mark", await call(G.write(T.mark, { rows: [{ id: ${String(itemId)}, note: ${JSON.stringify(deployment)} }] }, G.principal(T.app.roles.writer, {}))))`
		],
		"\n"
	)

/** A `drn-v1` process started now: what its call of `mark` answered, its tag and (refused stale) the fence's reason. */
const v1Verdict = (itemId: number): string =>
	Arr.join(
		[
			...clientPrologue("drn.v1.g.js", "drn-v1"),
			`const r = await call(G.write(T.mark, { rows: [{ id: ${String(itemId)}, note: "late" }] }, G.principal(T.app.roles.writer, {})))`,
			`console.log(r._tag === "Success" ? "Success" : r.failure._tag + ":" + String(r.failure.reason))`
		],
		"\n"
	)

const runLifecycle = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-drain-" })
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
			const migrate = run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			const drain = (deployments: ReadonlyArray<string>) =>
				run(["drain", "grizzle.config.ts", ...deployments])
			const leasing = one(`SELECT deployment FROM ${internals}.binding_lease ORDER BY deployment`)
			const itemIds = one(`SELECT "id" FROM "${root}"."Item" ORDER BY "id"`)
			const legacyTables = one(
				`SELECT count(*) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Legacy'`
			)
			const refusedOverV1 = (what: string) =>
				Effect.map(migrate, (r) => {
					const line = Arr.findFirst(r.lines, Str.includes("GZ0918"))
					assert.ok(
						r.status === 1 &&
							line._tag === "Some" &&
							Str.startsWith(`migrations/${root}/3_drop_legacy GZ0918 drn-v1 still lease `)(
								line.value
							),
						`${what}: 3_drop_legacy is refused over drn-v1's lease (GZ0918): ${Arr.join(r.lines, "; ")}`
					)
					return line.value
				})

			yield* fs.writeFileString(`${dir}/drn.schema.ts`, schemaText("v1"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* fs.copyFile(`${dir}/drn.schema.g.js`, `${dir}/drn.v1.g.js`)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			yield* client("the v1 deployment calls mark and seed", v1Client(1, 1))

			yield* fs.writeFileString(`${dir}/drn.schema.ts`, schemaText("retired"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "retire_seed"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			yield* client("a deployment of generation 2 calls mark", currentClient("drn-v2", 2))

			yield* fs.writeFileString(`${dir}/drn.schema.ts`, schemaText("dropped"))
			yield* ok([
				"migrate",
				"new",
				"grizzle.config.ts",
				"drop_legacy",
				"--contract",
				"--drop",
				`${root}.Legacy`
			])
			yield* ok(["generate", "grizzle.config.ts"])
			assert.deepEqual(yield* leasing, ["drn-v1", "drn-v2"], "both deployments lease")
			const refusal = yield* refusedOverV1("before any drain")
			assert.ok(
				Str.includes("grizzle drain")(refusal),
				`GZ0918 names the command that ends a gone deployment's leases: ${refusal}`
			)

			for (const named of [["drn-v0"], ["drn-v1", "drn-v0"]]) {
				const said = Arr.join(named, " ")
				const absent = yield* drain(named)
				assert.deepEqual(
					[String(absent.status), ...absent.lines],
					[
						"1",
						"grizzle GZ0936 no installation of this database holds a lease of drn-v0: nothing was drained; the deployments that lease are drn-v1, drn-v2"
					],
					`grizzle drain ${said} is refused by the name that leases nothing`
				)
				assert.deepEqual(
					yield* leasing,
					["drn-v1", "drn-v2"],
					`a refused grizzle drain ${said} drains nothing`
				)
			}

			const migrating = yield* superuserClient(memberPg, database)
			assert.equal(yield* stateOf(migrating, "BEGIN"), "ok", "another session begins")
			assert.equal(
				yield* stateOf(
					migrating,
					`LOCK TABLE ${internals}.binding_lease IN SHARE ROW EXCLUSIVE MODE NOWAIT`
				),
				"ok",
				"another session holds the history lock's lease table"
			)
			const busy = yield* drain(["drn-v1"])
			assert.deepEqual(
				[String(busy.status), ...busy.lines],
				[
					"1",
					`${root} GZ0916 another session holds the migration history's lock: nothing was drained; drain again once its migration ends`
				],
				"grizzle drain beside a session holding the history lock is refused at once"
			)
			assert.equal(yield* stateOf(migrating, "ROLLBACK"), "ok", "the other session ends")
			assert.deepEqual(yield* leasing, ["drn-v1", "drn-v2"], "a busy drain drains nothing")

			const drained = yield* drain(["drn-v1"])
			assert.deepEqual(
				[String(drained.status), ...drained.lines],
				["0", `${root} drained drn-v1: leases ended 1`],
				"grizzle drain drn-v1 ends its one lease"
			)
			assert.deepEqual(yield* leasing, ["drn-v2"], "drn-v1 leases nothing")

			yield* client("a drn-v1 that still serves calls mark and seed", v1Client(3, 3))
			assert.deepEqual(
				yield* leasing,
				["drn-v1", "drn-v2"],
				"a drained deployment that still serves leases again at its next cold start"
			)
			yield* refusedOverV1("after a drain of a deployment that still serves")

			yield* ok(["drain", "grizzle.config.ts", "drn-v1"])
			const applied = yield* migrate
			assert.ok(
				applied.status === 0 &&
					Arr.some(applied.lines, (l) => l === `migrations/${root}/3_drop_legacy applied`),
				`drained once it is gone, 3_drop_legacy applies: ${Arr.join(applied.lines, "; ")}`
			)
			assert.deepEqual(yield* legacyTables, ["0"], "Legacy is dropped")

			const late = yield* node(dir, v1Verdict(4), [], memberPg, database, asSuperuser)
			assert.deepEqual(
				[String(late.status), ...late.lines],
				["0", "Stale:Migrated"],
				"a drn-v1 process started after the retirement is refused whole"
			)
			assert.deepEqual(yield* itemIds, ["1", "2", "3"], "the refused call wrote nothing")
			assert.deepEqual(yield* leasing, ["drn-v2"], "a refused binding registers no lease")

			yield* client("a deployment of generation 3 calls mark", currentClient("drn-v3", 5))
			const both = yield* drain(["drn-v3", "drn-v2", "drn-v3"])
			assert.deepEqual(
				[String(both.status), ...both.lines],
				["0", `${root} drained drn-v3: leases ended 1`, `${root} drained drn-v2: leases ended 1`],
				"several deployments drain in one command, each once, in the order named"
			)
			assert.deepEqual(yield* leasing, [], "no deployment leases")
			const none = yield* drain(["drn-v2"])
			assert.deepEqual(
				[String(none.status), ...none.lines],
				[
					"1",
					"grizzle GZ0936 no installation of this database holds a lease of drn-v2: nothing was drained; no deployment leases"
				],
				"a drain of an already drained deployment is refused by name"
			)
		})
	)

/**
 * `grizzle drain` ends a named deployment's leases so the folder GZ0918 refused applies, refuses a name that leases
 * nothing and a held history lock, and does not refuse a deployment that still serves, which leases again.
 */
export const drainEndsANamedDeploymentsLeasesAndRefusesANameThatLeasesNothing = property.exhaust(
	finite(() => "v1-retire-seed-drop-legacy-leased-drained-pg19"),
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
			name: "apply.ts's drain and lease admission, Migrate.Admin's historyDrain, and the runtime's handshake on live PostgreSQL 19"
		},
		box: "v1 -> retire_seed -> drop_legacy (--contract --drop) refused GZ0918 -> drain refused (no lease; lock held) -> drained -> leased again -> drained -> applied -> stale, on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
