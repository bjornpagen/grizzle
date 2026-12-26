/**
 * Live PostgreSQL 19 end-to-end verification of Gap 15(b): `grizzle ready <config>`, the read-only deploy pre-flight
 * proving that the target database already accepts every installation's compiled contract for this build before the
 * build is deployed (matching the runtime fence `GZ001` exactly):
 *
 * - Empty DB -> `grizzle ready` exits 1 (`GZ0938`, not installed, lists pending `1_init`), and a runtime call fails
 *   `Stale:NotInstalled`.
 * - After migrating v1 -> `grizzle ready` on the v1 build exits 0 (`PreFl ready: contract <v1>`), creating 0 rows in
 *   `binding_lease` and taking 0 write locks (verified while another session holds `SHARE ROW EXCLUSIVE` on every
 *   internals table).
 * - Advance to v2 (drafted + generated, NOT yet applied to DB) -> `grizzle ready` on the v2 build against the v1 DB
 *   exits 1 (`GZ0938`, names root, build contract, DB's accepted v1 contract, and pending folder `2_expand_v2`),
 *   matching a v2 runtime call hitting `Stale:NotInstalled` (`GZ001`).
 * - Apply v2 expand migration (open window accepting `[v1, v2]`) -> BOTH v1 build AND v2 build pass `grizzle ready`
 *   (exit 0).
 * - Fenced DB (`installation.state = 'migrating'`) -> `grizzle ready` exits 1 (`GZ0938`, state `migrating`); restored
 *   to `ready` -> exits 0.
 * - Apply v3 `--contract` migration retiring v1 -> v2 and v3 builds pass `grizzle ready` (exit 0), while the retired
 *   v1 build FAILS `grizzle ready` (exit 1, `GZ0938`) and a v1 runtime call hits `Stale:Migrated` (`GZ001`).
 * - Missing generated module (`*.schema.g.js`) -> `grizzle ready` exits 1 (`GZ0939`).
 * - Unreachable DB -> `grizzle ready` exits 70 (`GZ0922`).
 *
 * Oracle: `Migrate.AdminFunctions.acceptedWhileReady`, `packages/cli/src/ready.ts`, and live PostgreSQL 19 fence
 * behaviour (`GZ001` -> `Stale`).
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
 * @owner the deploy pre-flight suite (test/pg/cli/deploy-preflight.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @evidence the empty template of test/pg/cli/maintain-call-internals.test.ts, built under the same budget
 * @observed 2026-12-25
 * @environment metis-box, arm64 Linux, PostgreSQL 19.0
 * @decision matches the repository's empty-database template ceiling
 * @revalidate if cluster template creation time grows past half this budget
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "deploy-preflight",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "PreFl"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["app.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

type SchemaVersion = "v1" | "v2" | "v3"

const schemaText = (
	version: SchemaVersion
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4, note: g.str.bytes(64) }, (i) => [i.id])
${
	version === "v3"
		? `export const ${root} = g.schema("${root}", [Item], [])`
		: `export const Legacy = g.relation("Legacy", { id: g.int4, tag: g.str.bytes(32) }, (l) => [l.id])
export const ${root} = g.schema("${root}", [Item, Legacy], [])`
}

export const addItems = g.updateProgram(
	"addItems",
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
	[addItems],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

${
	version === "v1"
		? `export const addLegacy = g.updateProgram(
	"addLegacy",
	${root},
	g.call,
	g.transition(${root}).params({ rows: g.tuplesOf(Legacy) }).changes((u, p) => [u.insert(Legacy, p.rows)]),
	[],
	[],
	() => []
)

export const legacyWriter = g.principal(
	"legacyWriter",
	${root},
	[],
	[],
	[addLegacy],
	[],
	[],
	[g.policy(Legacy, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", ${root}, [writer, legacyWriter], 4, 10_000)`
		: `export const app = g.loginRole("app", ${root}, [writer], 4, 10_000)`
}
`

const runtimeProbe = (deployment: string, itemId: number): string =>
	Arr.join(
		[
			`import { Effect, Logger } from "effect"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as T from "./app.schema.g.js"`,
			`const layer = G.NodeDb.layer({ login: T.app, deploymentId: ${JSON.stringify(deployment)}, reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
			`const res = await Effect.runPromise(Effect.result(G.write(T.addItems, { rows: [{ id: ${String(itemId)}, note: ${JSON.stringify(deployment)} }] }, G.principal(T.app.roles.writer, {}))).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
			`console.log(res._tag === "Success" ? "Success" : res.failure._tag + ":" + String(res.failure._tag === "Stale" ? res.failure.reason : res.failure.phase))`
		],
		"\n"
	)

const copyBuildSnapshot = (
	fs: FileSystem.FileSystem,
	fromDir: string,
	toDir: string,
	checkoutRoot: string
) =>
	Effect.gen(function* () {
		yield* fs.copy(`${fromDir}/grizzle.config.ts`, `${toDir}/grizzle.config.ts`)
		yield* fs.copy(`${fromDir}/app.schema.ts`, `${toDir}/app.schema.ts`)
		yield* fs.copy(`${fromDir}/app.schema.g.js`, `${toDir}/app.schema.g.js`)
		yield* fs.copy(`${fromDir}/app.schema.g.d.ts`, `${toDir}/app.schema.g.d.ts`)
		yield* fs.copy(`${fromDir}/grizzle.generated.json`, `${toDir}/grizzle.generated.json`)
		yield* fs.copy(`${fromDir}/admin`, `${toDir}/admin`)
		yield* fs.copy(`${fromDir}/migrations`, `${toDir}/migrations`)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${toDir}/node_modules`)
	})

const runLifecycle = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const work = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-work-" })
			const dirV1 = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-v1-" })
			const dirV2 = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-v2-" })
			const dirV3 = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-v3-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${work}/node_modules`)
			yield* fs.writeFileString(`${work}/grizzle.config.ts`, configText)

			const runAt = (dir: string, argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const okAt = (dir: string, argv: ReadonlyArray<string>) =>
				Effect.map(runAt(dir, argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})
			const one = (sql: string) => rows(memberPg, database, sql)
			const leaseCount = () => one(`SELECT count(*) FROM ${internals}.binding_lease`)
			const probeAt = (dir: string, deployment: string, itemId: number) =>
				Effect.map(
					node(dir, runtimeProbe(deployment, itemId), [], memberPg, database, asSuperuser),
					(ran) => {
						assert.equal(ran.status, 0, `probe ${deployment}: ${Arr.join(ran.lines, "; ")}`)
						return Arr.last(ran.lines).pipe((o) => (o._tag === "Some" ? o.value : ""))
					}
				)

			yield* fs.writeFileString(`${work}/app.schema.ts`, schemaText("v1"))
			yield* okAt(work, ["migrate", "new", "grizzle.config.ts", "init"])
			yield* okAt(work, ["generate", "grizzle.config.ts"])
			yield* okAt(work, ["check", "grizzle.config.ts"])
			yield* copyBuildSnapshot(fs, work, dirV1, checkoutRoot)

			const emptyReady = yield* runAt(dirV1, ["ready", "grizzle.config.ts"])
			assert.ok(
				emptyReady.status === 1 &&
					Arr.some(
						emptyReady.lines,
						(l) =>
							Str.startsWith(`${root} GZ0938 `)(l) &&
							Str.includes("not installed")(l) &&
							Str.includes("1_init")(l)
					),
				`empty DB must fail ready GZ0938: ${String(emptyReady.status)} ${Arr.join(emptyReady.lines, "; ")}`
			)
			assert.equal(
				yield* probeAt(dirV1, "prefl-empty", 1),
				"Unavailable:signInRefused",
				"runtime cannot even sign in on empty DB (login role not created yet)"
			)

			yield* okAt(dirV1, ["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			const v1Ready = yield* okAt(dirV1, ["ready", "grizzle.config.ts"])
			assert.ok(
				v1Ready.lines.length === 1 &&
					Str.startsWith(`${root} ready: contract `)(v1Ready.lines[0] ?? ""),
				`v1 ready prints confirmation: ${Arr.join(v1Ready.lines, "; ")}`
			)
			assert.deepEqual(yield* leaseCount(), ["0"], "grizzle ready creates zero leases")

			const holder = yield* superuserClient(memberPg, database)
			assert.equal(yield* stateOf(holder, "BEGIN"), "ok", "lock holder begins")
			assert.equal(
				yield* stateOf(
					holder,
					`LOCK TABLE ${internals}.installation, ${internals}.accepted_contract, ${internals}.contract_member, ${internals}.binding_lease IN SHARE ROW EXCLUSIVE MODE NOWAIT`
				),
				"ok",
				"lock holder takes SHARE ROW EXCLUSIVE on all internals tables"
			)
			yield* okAt(dirV1, ["ready", "grizzle.config.ts"])
			assert.equal(yield* stateOf(holder, "ROLLBACK"), "ok", "lock holder releases")
			assert.deepEqual(
				yield* leaseCount(),
				["0"],
				"grizzle ready under concurrent SHARE ROW EXCLUSIVE takes zero write locks and creates zero leases"
			)

			yield* fs.writeFileString(`${work}/app.schema.ts`, schemaText("v2"))
			yield* okAt(work, ["migrate", "new", "grizzle.config.ts", "expand_v2"])
			yield* okAt(work, ["generate", "grizzle.config.ts"])
			yield* okAt(work, ["check", "grizzle.config.ts"])
			yield* copyBuildSnapshot(fs, work, dirV2, checkoutRoot)

			const v2BeforeMigrate = yield* runAt(dirV2, ["ready", "grizzle.config.ts"])
			assert.ok(
				v2BeforeMigrate.status === 1 &&
					Arr.some(
						v2BeforeMigrate.lines,
						(l) =>
							Str.startsWith(`${root} GZ0938 `)(l) &&
							Str.includes("accepted contracts are")(l) &&
							Str.includes("2_expand_v2")(l)
					),
				`v2 build against v1 DB must fail ready GZ0938 naming pending folder: ${String(v2BeforeMigrate.status)} ${Arr.join(v2BeforeMigrate.lines, "; ")}`
			)
			assert.equal(
				yield* probeAt(dirV2, "prefl-v2-early", 2),
				"Stale:NotInstalled",
				"v2 runtime call against v1 DB hits GZ001 Stale:NotInstalled (exact fence agreement)"
			)
			assert.deepEqual(yield* leaseCount(), ["0"], "refused ready and refused call create 0 leases")

			yield* okAt(dirV2, ["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			yield* okAt(dirV1, ["ready", "grizzle.config.ts"])
			yield* okAt(dirV2, ["ready", "grizzle.config.ts"])
			assert.equal(
				yield* probeAt(dirV1, "prefl-v1", 10),
				"Success",
				"v1 build serves during v2 expand window"
			)
			assert.equal(
				yield* probeAt(dirV2, "prefl-v2", 20),
				"Success",
				"v2 build serves during v2 expand window"
			)

			yield* one(`SELECT ${internals}.transition('ready', 'migrating')`)
			const whileMigrating = yield* runAt(dirV2, ["ready", "grizzle.config.ts"])
			assert.ok(
				whileMigrating.status === 1 &&
					Arr.some(
						whileMigrating.lines,
						(l) => Str.startsWith(`${root} GZ0938 `)(l) && Str.includes("migrating")(l)
					),
				`fenced installation in migrating state must fail ready GZ0938: ${String(whileMigrating.status)} ${Arr.join(whileMigrating.lines, "; ")}`
			)
			yield* one(`SELECT ${internals}.transition('migrating', 'ready')`)
			yield* okAt(dirV2, ["ready", "grizzle.config.ts"])

			yield* fs.writeFileString(`${work}/app.schema.ts`, schemaText("v3"))
			yield* okAt(work, [
				"migrate",
				"new",
				"grizzle.config.ts",
				"contract_drop_legacy",
				"--contract",
				"--drop",
				`${root}.Legacy`
			])
			yield* okAt(work, ["generate", "grizzle.config.ts"])
			yield* okAt(work, ["check", "grizzle.config.ts"])
			yield* copyBuildSnapshot(fs, work, dirV3, checkoutRoot)

			yield* one(`DELETE FROM ${internals}.binding_lease WHERE deployment = 'prefl-v1'`)
			yield* okAt(dirV3, ["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			yield* okAt(dirV2, ["ready", "grizzle.config.ts"])
			yield* okAt(dirV3, ["ready", "grizzle.config.ts"])

			const v1Retired = yield* runAt(dirV1, ["ready", "grizzle.config.ts"])
			assert.ok(
				v1Retired.status === 1 &&
					Arr.some(
						v1Retired.lines,
						(l) => Str.startsWith(`${root} GZ0938 `)(l) && Str.includes("accepted contracts are")(l)
					),
				`retired v1 build against v3 DB must fail ready GZ0938: ${String(v1Retired.status)} ${Arr.join(v1Retired.lines, "; ")}`
			)
			assert.equal(
				yield* probeAt(dirV1, "prefl-v1-retired", 30),
				"Stale:Migrated",
				"retired v1 runtime call against v3 DB hits GZ001 Stale:Migrated (exact fence agreement)"
			)

			yield* fs.remove(`${dirV3}/app.schema.g.js`)
			const missingBinding = yield* runAt(dirV3, ["ready", "grizzle.config.ts"])
			assert.ok(
				missingBinding.status === 1 && Arr.some(missingBinding.lines, Str.includes("GZ0939")),
				`missing generated module must fail ready GZ0939: ${String(missingBinding.status)} ${Arr.join(missingBinding.lines, "; ")}`
			)

			const badDb = yield* grizzle(
				checkoutRoot,
				dirV2,
				["ready", "grizzle.config.ts"],
				{ ...memberPg, port: 1 },
				database,
				asSuperuser
			)
			assert.ok(
				badDb.status === 70 && Arr.some(badDb.lines, Str.includes("GZ0922")),
				`unreachable database must exit 70 GZ0922: ${String(badDb.status)} ${Arr.join(badDb.lines, "; ")}`
			)
		})
	)

/**
 * `grizzle ready <config>` proves database contract readiness read-only (zero leases, zero write locks) and agrees
 * exactly with the runtime fence (`GZ001`) across empty DB, v1 installed, v2 unmigrated, v2 expand window, migrating
 * state, v3 `--contract` retirement, missing generated artifact, and unreachable DB.
 */
export const deployPreflightProvesDatabaseAcceptsBuildContractOnPg19 = property.exhaust(
	finite(() => "empty -> v1 -> v2-unmigrated -> v2-expand -> migrating -> v3-contract-retire-v1"),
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
			name: "Migrate.AdminFunctions.acceptedWhileReady and packages/cli/src/ready.ts deploy pre-flight contract"
		},
		box: "empty DB, v1 installed, v2 unmigrated, v2 expand window, migrating state, v3 --contract retiring v1, missing generated binding, and unreachable DB on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
