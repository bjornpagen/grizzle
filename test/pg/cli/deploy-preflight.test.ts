/**
 * Live PostgreSQL 19 end-to-end verification of Gap 15(b): `grizzle ready <config>`, the read-only deploy pre-flight
 * proving that the target database already accepts every installation's compiled contract for this build before the
 * build is deployed (matching the runtime fence `GZ001` exactly):
 *
 * - `single-login-lifecycle`: empty DB (`GZ0938`, `Unavailable:signInRefused`), v1 installed (0 leases, 0 write locks
 *   under concurrent `SHARE ROW EXCLUSIVE`), v2 unmigrated (`GZ0938` vs `Stale:NotInstalled`), v2 expand window (v1 +
 *   v2 both pass), `migrating` state (`GZ0938`), v3 `--contract` retiring v1 (`GZ0938` vs `Stale:Migrated`), missing
 *   `.schema.g.js` (`GZ0939`), and unreachable DB (`GZ0922`, exit 70).
 * - `multi-login-and-stale-artifacts`: multi-login role drift (adding a 3rd login role, advancing one login role's
 *   contract under `--contract` to retire v1, corrupting or deleting a single `contract_member` row while
 *   `accepted_contract` still holds `buildContract`) plus real-artifact stale-build refusal (`A-pf1`: stale extra
 *   login role export in `.schema.g.js`, stale `.schema.g.js` disagreeing with committed head `snapshot.json`, and
 *   stale `.schema.g.js` in `grizzle.generated.json`).
 * - `multi-installation-bundle`: three installations in one `grizzle.config.ts` (`PreFlBundA` ready, `PreFlBundB` not
 *   installed with pending `1_init`, `PreFlBundC` at v1 with pending `2_c_v2`), proving one `grizzle ready` run
 *   reports every unready installation with exact accepted contracts and pending folder names, creates 0 leases, and
 *   prints all three ready once migrated.
 *
 * Oracle: `Migrate.AdminFunctions.acceptedWhileReady`, `packages/cli/src/ready.ts`, and live PostgreSQL 19 fence
 * behaviour (`GZ001` -> `Stale`).
 */

import {
	type ArtifactFile,
	artifactDigest,
	manifestText,
	readManifest,
	type Target,
	targetOf
} from "@bjornpagen/grizzle-text/engine-manifest"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, type Need, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Path, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { parseBuildReport } from "#cli/build-report.ts"
import { builtEngineIdentity } from "#cli/engine.ts"
import {
	asSuperuser,
	client as superuserClient,
	dropRoles,
	grizzle,
	node,
	rows,
	stateOf
} from "#test/pg/cli/cli.fixtures.ts"
import { copyFile, copyTree } from "#test/support/files.ts"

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
const multiRoot = "PreFlMulti"
const multiInternals = `"__grizzle__${multiRoot}"`
const bundA = "PreFlBundA"
const bundB = "PreFlBundB"
const bundC = "PreFlBundC"
const diaA = "PreFlDiaA"
const diaB = "PreFlDiaB"
const diaC = "PreFlDiaC"
const diaD = "PreFlDiaD"
const vecPub = "PreFlVecPub"
const vecUnread = "PreFlVecUnread"
const vecPubRead = "PreFlVecPubR"
const vecRead = "PreFlVecRead"
const mcpPub = "PreFlMcpPub"
const mcpCons = "PreFlMcpCons"
const histSum = "PreFlHistSum"
const histIdx = "PreFlHistIdx"
const skewRoot = "PreFlSkew"

const configText = (
	modules: ReadonlyArray<string>
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: [${Arr.join(
		Arr.map(modules, (m) => JSON.stringify(m)),
		", "
	)}],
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

const multiLoginSchemaText = (
	withAuditLogin: boolean,
	withExtraRead: boolean
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4, note: g.str.bytes(64) }, (i) => [i.id])
export const Log = g.relation("Log", { id: g.int4, msg: g.str.bytes(64) }, (l) => [l.id])
export const ${multiRoot} = g.schema("${multiRoot}", [Item, Log], [])

export const items = g.query("items", ${multiRoot}).scans(Item).rule((r) => {
	const { i } = r.vars({ i: Item })
	return r.atom(Item, { id: i.id, note: i.note }).project({ id: i.id, note: i.note })
})
${
	withExtraRead
		? `export const logs = g.query("logs", ${multiRoot}).scans(Log).rule((r) => {
	const { l } = r.vars({ l: Log })
	return r.atom(Log, { id: l.id, msg: l.msg }).project({ id: l.id, msg: l.msg })
})`
		: ""
}
export const addItems = g.updateProgram(
	"addItems",
	${multiRoot},
	g.call,
	g.transition(${multiRoot}).params({ rows: g.tuplesOf(Item) }).changes((u, p) => [u.insert(Item, p.rows)]),
	[],
	[],
	() => []
)

export const writer = g.principal("writer", ${multiRoot}, [], [items], [addItems], [], [], [g.policy(Item, g.allTuples)], [], [])
export const reader = g.principal("reader", ${multiRoot}, [], [${withExtraRead ? "items, logs" : "items"}], [], [], [], [g.policy(Item, g.allTuples)${withExtraRead ? ", g.policy(Log, g.allTuples)" : ""}], [], [])

export const app = g.loginRole("app", ${multiRoot}, [writer], 4, 10_000)
export const worker = g.loginRole("worker", ${multiRoot}, [reader], 4, 10_000)
export const workerApi = g.http("workerApi", ${multiRoot}, worker, reader, [g.route(g.GET, items, () => ["items"])])
${withAuditLogin ? `export const audit_app = g.loginRole("audit_app", ${multiRoot}, [reader], 4, 10_000)` : ""}
`

const bundleRootSchema = (
	schemaRoot: string,
	withExtra: boolean
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Entry = g.relation("Entry", { id: g.int4, note: g.str.bytes(64) }, (e) => [e.id])
${withExtra ? `export const Extra = g.relation("Extra", { id: g.int4, tag: g.str.bytes(32) }, (x) => [x.id])` : ""}
export const ${schemaRoot} = g.schema("${schemaRoot}", [${withExtra ? "Entry, Extra" : "Entry"}], [])

export const entries = g.query("entries", ${schemaRoot}).scans(Entry).rule((r) => {
	const { e } = r.vars({ e: Entry })
	return r.atom(Entry, { id: e.id, note: e.note }).project({ id: e.id, note: e.note })
})
${
	withExtra
		? `export const extras = g.query("extras", ${schemaRoot}).scans(Extra).rule((r) => {
	const { x } = r.vars({ x: Extra })
	return r.atom(Extra, { id: x.id, tag: x.tag }).project({ id: x.id, tag: x.tag })
})`
		: ""
}

export const viewer = g.principal(
	"viewer",
	${schemaRoot},
	[],
	[${withExtra ? "entries, extras" : "entries"}],
	[],
	[],
	[],
	[${withExtra ? "g.policy(Entry, g.allTuples), g.policy(Extra, g.allTuples)" : "g.policy(Entry, g.allTuples)"}],
	[],
	[]
)

export const app = g.loginRole("app", ${schemaRoot}, [viewer], 4, 10_000)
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

const readProbe = (loginExport: string, roleName: string, deployment: string): string =>
	Arr.join(
		[
			`import { Effect, Logger } from "effect"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as T from "./app.schema.g.js"`,
			`const layer = G.NodeDb.layer({ login: T.${loginExport}, deploymentId: ${JSON.stringify(deployment)}, reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
			`const res = await Effect.runPromise(Effect.result(G.read(T.items, {}, G.principal(T.${loginExport}.roles.${roleName}, {}))).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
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
		yield* copyFile(fs, `${fromDir}/grizzle.config.ts`, `${toDir}/grizzle.config.ts`)
		yield* copyFile(fs, `${fromDir}/app.schema.ts`, `${toDir}/app.schema.ts`)
		yield* copyFile(fs, `${fromDir}/app.schema.g.js`, `${toDir}/app.schema.g.js`)
		yield* copyFile(fs, `${fromDir}/app.schema.g.d.ts`, `${toDir}/app.schema.g.d.ts`)
		yield* copyFile(fs, `${fromDir}/grizzle.generated.json`, `${toDir}/grizzle.generated.json`)
		yield* copyTree(fs, `${fromDir}/admin`, `${toDir}/admin`)
		yield* copyTree(fs, `${fromDir}/migrations`, `${toDir}/migrations`)
		if (yield* fs.exists(`${fromDir}/clients`)) {
			yield* copyTree(fs, `${fromDir}/clients`, `${toDir}/clients`)
		}
		if (yield* fs.exists(`${fromDir}/openapi`)) {
			yield* copyTree(fs, `${fromDir}/openapi`, `${toDir}/openapi`)
		}
		if (yield* fs.exists(`${fromDir}/mcp`)) {
			yield* copyTree(fs, `${fromDir}/mcp`, `${toDir}/mcp`)
		}
		if (yield* fs.exists(`${fromDir}/publications`)) {
			yield* copyTree(fs, `${fromDir}/publications`, `${toDir}/publications`)
		}
		if (yield* fs.exists(`${fromDir}/reports`)) {
			yield* copyTree(fs, `${fromDir}/reports`, `${toDir}/reports`)
		}
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${toDir}/node_modules`)
	})

const runSingleLoginLifecycle = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const work = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-work-" })
			const dirV1 = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-v1-" })
			const dirV2 = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-v2-" })
			const dirV3 = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-v3-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${work}/node_modules`)
			yield* fs.writeFileString(`${work}/grizzle.config.ts`, configText(["app.schema.ts"]))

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

			yield* one(`SELECT ${internals}.transition('ready', 'migrating_crossing')`)
			const whileMigrating = yield* runAt(dirV2, ["ready", "grizzle.config.ts"])
			assert.ok(
				whileMigrating.status === 1 &&
					Arr.some(
						whileMigrating.lines,
						(l) => Str.startsWith(`${root} GZ0938 `)(l) && Str.includes("migrating_crossing")(l)
					),
				`fenced installation in migrating_crossing state must fail ready GZ0938: ${String(whileMigrating.status)} ${Arr.join(whileMigrating.lines, "; ")}`
			)
			yield* one(`SELECT ${internals}.transition('migrating_crossing', 'ready')`)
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

const runMultiLoginAndStaleArtifacts = (
	checkoutRoot: string,
	memberPg: PgMember,
	database: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const work = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-multi-work-" })
			const dirV1 = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-multi-v1-" })
			const dirV2 = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-multi-v2-" })
			const dirV3 = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-multi-v3-" })
			const dirStaleExtraLogin = yield* fs.makeTempDirectoryScoped({
				prefix: "grizzle-ready-stale-login-"
			})
			const dirStaleSnapshot = yield* fs.makeTempDirectoryScoped({
				prefix: "grizzle-ready-stale-snap-"
			})
			const dirStaleManifest = yield* fs.makeTempDirectoryScoped({
				prefix: "grizzle-ready-stale-manifest-"
			})
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${work}/node_modules`)
			yield* fs.writeFileString(`${work}/grizzle.config.ts`, configText(["app.schema.ts"]))

			const runAt = (dir: string, argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const okAt = (dir: string, argv: ReadonlyArray<string>) =>
				Effect.map(runAt(dir, argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})
			const one = (sql: string) => rows(memberPg, database, sql)
			const readAt = (dir: string, loginExport: string, roleName: string, dep: string) =>
				Effect.map(
					node(dir, readProbe(loginExport, roleName, dep), [], memberPg, database, asSuperuser),
					(ran) => {
						assert.equal(ran.status, 0, `readProbe ${dep}: ${Arr.join(ran.lines, "; ")}`)
						return Arr.last(ran.lines).pipe((o) => (o._tag === "Some" ? o.value : ""))
					}
				)

			yield* fs.writeFileString(`${work}/app.schema.ts`, multiLoginSchemaText(false, false))
			yield* okAt(work, ["migrate", "new", "grizzle.config.ts", "init"])
			yield* okAt(work, ["generate", "grizzle.config.ts"])
			yield* okAt(work, ["check", "grizzle.config.ts"])
			yield* copyBuildSnapshot(fs, work, dirV1, checkoutRoot)

			yield* okAt(dirV1, ["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			yield* okAt(dirV1, ["ready", "grizzle.config.ts"])

			yield* fs.writeFileString(`${work}/app.schema.ts`, multiLoginSchemaText(true, false))
			yield* okAt(work, ["migrate", "new", "grizzle.config.ts", "add_audit_login"])
			yield* okAt(work, ["generate", "grizzle.config.ts"])
			yield* okAt(work, ["check", "grizzle.config.ts"])
			yield* copyBuildSnapshot(fs, work, dirV2, checkoutRoot)

			const addedBeforeMigrate = yield* runAt(dirV2, ["ready", "grizzle.config.ts"])
			assert.ok(
				addedBeforeMigrate.status === 1 &&
					Arr.some(
						addedBeforeMigrate.lines,
						(l) => Str.startsWith(`${multiRoot} GZ0938 `)(l) && Str.includes("2_add_audit_login")(l)
					),
				`newly added login role must fail ready before migrate: ${String(addedBeforeMigrate.status)} ${Arr.join(addedBeforeMigrate.lines, "; ")}`
			)
			assert.equal(
				yield* readAt(dirV2, "audit_app", "reader", "multi-audit-early"),
				"Unavailable:signInRefused",
				"unmigrated audit_app role cannot sign in yet"
			)

			yield* okAt(dirV2, ["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			const v2ReadyOut = yield* okAt(dirV2, ["ready", "grizzle.config.ts"])
			const v2Contract = Str.slice(`${multiRoot} ready: contract `.length)(
				v2ReadyOut.lines[0] ?? ""
			)
			assert.equal(yield* readAt(dirV2, "app", "writer", "multi-v2-app"), "Success")
			assert.equal(yield* readAt(dirV2, "worker", "reader", "multi-v2-worker"), "Success")
			assert.equal(yield* readAt(dirV2, "audit_app", "reader", "multi-v2-audit"), "Success")

			const savedRow = yield* one(
				`SELECT encode(member, 'hex') FROM ${multiInternals}.contract_member WHERE contract = decode('${v2Contract}', 'hex') AND login = 'l__${multiRoot}__worker'`
			)
			const origMember = savedRow[0] ?? assert.fail("expected worker contract_member row")

			yield* one(
				`UPDATE ${multiInternals}.contract_member SET member = decode(repeat('ff', 32), 'hex') WHERE contract = decode('${v2Contract}', 'hex') AND login = 'l__${multiRoot}__worker'`
			)
			const mismatch = yield* runAt(dirV2, ["ready", "grizzle.config.ts"])
			assert.ok(
				mismatch.status === 1 &&
					Arr.some(
						mismatch.lines,
						(l) =>
							Str.startsWith(`${multiRoot} GZ0938 `)(l) &&
							Str.includes(`l__${multiRoot}__worker`)(l) &&
							Str.includes(origMember)(l)
					),
				`corrupted single contract_member must fail ready GZ0938 memberMismatch: ${String(mismatch.status)} ${Arr.join(mismatch.lines, "; ")}`
			)

			yield* one(
				`DELETE FROM ${multiInternals}.contract_member WHERE contract = decode('${v2Contract}', 'hex') AND login = 'l__${multiRoot}__worker'`
			)
			const missingMember = yield* runAt(dirV2, ["ready", "grizzle.config.ts"])
			assert.ok(
				missingMember.status === 1 &&
					Arr.some(
						missingMember.lines,
						(l) =>
							Str.startsWith(`${multiRoot} GZ0938 `)(l) &&
							Str.includes(`lacks login role l__${multiRoot}__worker`)(l)
					),
				`missing single contract_member must fail ready GZ0938 memberMissing: ${String(missingMember.status)} ${Arr.join(missingMember.lines, "; ")}`
			)

			yield* one(
				`INSERT INTO ${multiInternals}.contract_member (contract, login, member) VALUES (decode('${v2Contract}', 'hex'), 'l__${multiRoot}__worker', decode('${origMember}', 'hex'))`
			)
			yield* okAt(dirV2, ["ready", "grizzle.config.ts"])

			yield* copyBuildSnapshot(fs, dirV2, dirStaleExtraLogin, checkoutRoot)
			yield* fs.writeFileString(
				`${dirStaleExtraLogin}/app.schema.ts`,
				multiLoginSchemaText(false, false)
			)
			yield* fs.remove(`${dirStaleExtraLogin}/migrations`, { recursive: true })
			yield* copyTree(fs, `${dirV1}/migrations`, `${dirStaleExtraLogin}/migrations`)
			const staleExtraLogin = yield* runAt(dirStaleExtraLogin, ["ready", "grizzle.config.ts"])
			assert.ok(
				staleExtraLogin.status === 1 &&
					Arr.some(
						staleExtraLogin.lines,
						(l) =>
							Str.startsWith(`reports/${multiRoot}/build.json GZ0939 `)(l) &&
							Str.includes(
								"was generated from different schema modules, history, configuration, or compiler"
							)(l)
					),
				`stale unregenerated build after removing login role must fail ready at reports/${multiRoot}/build.json GZ0939 before importing old modules: ${String(staleExtraLogin.status)} ${Arr.join(staleExtraLogin.lines, "; ")}`
			)

			yield* fs.writeFileString(`${work}/app.schema.ts`, multiLoginSchemaText(true, true))
			yield* okAt(work, ["migrate", "new", "grizzle.config.ts", "worker_extra_read", "--contract"])
			yield* okAt(work, ["generate", "grizzle.config.ts"])
			yield* okAt(work, ["check", "grizzle.config.ts"])
			yield* copyBuildSnapshot(fs, work, dirV3, checkoutRoot)

			yield* one(`DELETE FROM ${multiInternals}.binding_lease`)
			yield* okAt(dirV3, ["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			yield* okAt(dirV3, ["ready", "grizzle.config.ts"])
			const v1Retired = yield* runAt(dirV1, ["ready", "grizzle.config.ts"])
			assert.ok(
				v1Retired.status === 1 &&
					Arr.some(
						v1Retired.lines,
						(l) =>
							Str.startsWith(`${multiRoot} GZ0938 `)(l) && Str.includes("accepted contracts are")(l)
					),
				`retired v1 multi-login build must fail ready GZ0938: ${String(v1Retired.status)} ${Arr.join(v1Retired.lines, "; ")}`
			)

			yield* copyBuildSnapshot(fs, dirV2, dirStaleSnapshot, checkoutRoot)
			yield* fs.remove(`${dirStaleSnapshot}/migrations`, { recursive: true })
			yield* copyTree(fs, `${dirV3}/migrations`, `${dirStaleSnapshot}/migrations`)
			const staleAgainstSnapshot = yield* runAt(dirStaleSnapshot, ["ready", "grizzle.config.ts"])
			assert.ok(
				staleAgainstSnapshot.status === 1 &&
					Arr.some(
						staleAgainstSnapshot.lines,
						(l) =>
							Str.startsWith(`reports/${multiRoot}/build.json GZ0939 `)(l) &&
							Str.includes(
								"was generated from different schema modules, history, configuration, or compiler"
							)(l)
					),
				`stale build beside newer migrations/ must fail ready at reports/${multiRoot}/build.json GZ0939 before import: ${String(staleAgainstSnapshot.status)} ${Arr.join(staleAgainstSnapshot.lines, "; ")}`
			)

			yield* copyBuildSnapshot(fs, dirV3, dirStaleManifest, checkoutRoot)
			const manifestText = yield* fs.readFileString(`${dirStaleManifest}/grizzle.generated.json`)
			yield* fs.writeFileString(
				`${dirStaleManifest}/grizzle.generated.json`,
				Str.replace('"],"format"', '","stale.schema.g.js"],"format"')(manifestText)
			)
			const staleManifest = yield* runAt(dirStaleManifest, ["ready", "grizzle.config.ts"])
			assert.ok(
				staleManifest.status === 1 &&
					Arr.some(
						staleManifest.lines,
						(l) => Str.includes("GZ0939")(l) && Str.includes("stale.schema.g.js")(l)
					),
				`stale extra .schema.g.js recorded in grizzle.generated.json must fail ready GZ0939: ${String(staleManifest.status)} ${Arr.join(staleManifest.lines, "; ")}`
			)

			yield* fs.writeFileString(`${dirStaleManifest}/grizzle.generated.json`, manifestText)
			yield* copyFile(
				fs,
				`${dirV2}/clients/${multiRoot}/worker.client.g.ts`,
				`${dirStaleManifest}/clients/${multiRoot}/worker.client.g.ts`
			)
			const staleClient = yield* runAt(dirStaleManifest, ["ready", "grizzle.config.ts"])
			assert.ok(
				staleClient.status === 1 &&
					Arr.some(
						staleClient.lines,
						(l) =>
							Str.startsWith(`clients/${multiRoot}/worker.client.g.ts GZ0939 `)(l) &&
							Str.includes("generated HTTP client module differs from what grizzle generate wrote")(
								l
							)
					),
				`stale clients/${multiRoot}/worker.client.g.ts from v2 in v3 build must fail ready GZ0939: ${String(staleClient.status)} ${Arr.join(staleClient.lines, "; ")}`
			)

			yield* copyFile(
				fs,
				`${dirV3}/clients/${multiRoot}/worker.client.g.ts`,
				`${dirStaleManifest}/clients/${multiRoot}/worker.client.g.ts`
			)
			yield* copyFile(
				fs,
				`${dirV2}/openapi/${multiRoot}/worker.json`,
				`${dirStaleManifest}/openapi/${multiRoot}/worker.json`
			)
			const staleOpenApi = yield* runAt(dirStaleManifest, ["ready", "grizzle.config.ts"])
			assert.ok(
				staleOpenApi.status === 1 &&
					Arr.some(
						staleOpenApi.lines,
						(l) =>
							Str.startsWith(`openapi/${multiRoot}/worker.json GZ0939 `)(l) &&
							Str.includes("generated OpenAPI document differs from what grizzle generate wrote")(l)
					),
				`stale openapi/${multiRoot}/worker.json from v2 in v3 build must fail ready GZ0939: ${String(staleOpenApi.status)} ${Arr.join(staleOpenApi.lines, "; ")}`
			)

			yield* copyFile(
				fs,
				`${dirV3}/openapi/${multiRoot}/worker.json`,
				`${dirStaleManifest}/openapi/${multiRoot}/worker.json`
			)
			const origJs = yield* fs.readFileString(`${dirStaleManifest}/app.schema.g.js`)
			yield* fs.writeFileString(
				`${dirStaleManifest}/app.schema.g.js`,
				`await new Promise(() => {})\n${origJs}`
			)
			const hangingAwait = yield* runAt(dirStaleManifest, ["ready", "grizzle.config.ts"])
			assert.ok(
				hangingAwait.status === 1 &&
					Arr.some(
						hangingAwait.lines,
						(l) =>
							Str.startsWith("app.schema.g.js GZ0939 ")(l) &&
							Str.includes("generated module differs from what grizzle generate wrote")(l)
					),
				`non-settling top-level await in generated module must fail ready GZ0939 before import: ${String(hangingAwait.status)} ${Arr.join(hangingAwait.lines, "; ")}`
			)
		})
	)

const runMultiInstallationBundle = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-bundle-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				configText(["a.schema.ts", "b.schema.ts", "c.schema.ts"])
			)
			yield* fs.writeFileString(`${dir}/a.schema.ts`, bundleRootSchema(bundA, false))
			yield* fs.writeFileString(`${dir}/b.schema.ts`, bundleRootSchema(bundB, false))
			yield* fs.writeFileString(`${dir}/c.schema.ts`, bundleRootSchema(bundC, false))

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})
			const one = (sql: string) => rows(memberPg, database, sql)

			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["check", "grizzle.config.ts"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const cV1Ready = yield* ok(["ready", "grizzle.config.ts"])
			const cLine = Arr.findFirst(cV1Ready.lines, Str.startsWith(`${bundC} ready: contract `))
			assert.equal(cLine._tag, "Some", "bundC ready line present after v1 migrate")
			const cV1Contract =
				cLine._tag === "Some" ? Str.slice(`${bundC} ready: contract `.length)(cLine.value) : ""

			yield* one(`DROP SCHEMA "__grizzle__${bundB}", "${bundB}" CASCADE`)
			yield* dropRoles(memberPg, database, bundB)

			yield* fs.writeFileString(`${dir}/c.schema.ts`, bundleRootSchema(bundC, true))
			yield* ok(["migrate", "new", "grizzle.config.ts", "c_v2"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["check", "grizzle.config.ts"])

			const partialUnready = yield* run(["ready", "grizzle.config.ts"])
			assert.equal(
				partialUnready.status,
				1,
				`bundle with 2 of 3 unready must exit 1: ${Arr.join(partialUnready.lines, "; ")}`
			)
			assert.equal(
				partialUnready.lines.length,
				2,
				`bundle ready reports EVERY unready root in one run (not stopping at the first): ${Arr.join(partialUnready.lines, "; ")}`
			)
			assert.ok(
				Str.startsWith(`${bundB} GZ0938 `)(partialUnready.lines[0] ?? "") &&
					Str.includes("not installed")(partialUnready.lines[0] ?? "") &&
					Str.includes("1_init")(partialUnready.lines[0] ?? ""),
				`first shortfall names not-installed ${bundB} with pending 1_init: ${partialUnready.lines[0] ?? ""}`
			)
			assert.ok(
				Str.startsWith(`${bundC} GZ0938 `)(partialUnready.lines[1] ?? "") &&
					Str.includes(`accepted contracts are ${cV1Contract}`)(partialUnready.lines[1] ?? "") &&
					Str.includes("2_c_v2")(partialUnready.lines[1] ?? ""),
				`second shortfall names ${bundC} with accepted v1 contract and pending 2_c_v2: ${partialUnready.lines[1] ?? ""}`
			)
			assert.deepEqual(
				yield* one(`SELECT count(*) FROM "__grizzle__${bundA}".binding_lease`),
				["0"],
				"ready creates zero leases on ready installation in bundle"
			)
			assert.deepEqual(
				yield* one(`SELECT count(*) FROM "__grizzle__${bundC}".binding_lease`),
				["0"],
				"ready creates zero leases on unready installation in bundle"
			)

			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			const allReady = yield* ok(["ready", "grizzle.config.ts"])
			assert.equal(
				allReady.lines.length,
				3,
				`all three bundle roots print ready: ${Arr.join(allReady.lines, "; ")}`
			)
			assert.ok(
				Str.startsWith(`${bundA} ready: contract `)(allReady.lines[0] ?? "") &&
					Str.startsWith(`${bundB} ready: contract `)(allReady.lines[1] ?? "") &&
					Str.startsWith(`${bundC} ready: contract `)(allReady.lines[2] ?? ""),
				`ready lines printed in ascending root order: ${Arr.join(allReady.lines, "; ")}`
			)
			assert.deepEqual(
				yield* one(`SELECT count(*) FROM "__grizzle__${bundB}".binding_lease`),
				["0"],
				"zero leases after bundle ready"
			)

			const savedCInitSnap = yield* fs.readFile(
				`${dir}/migrations/${bundC}/1_init/snapshot.json.gz`
			)
			yield* copyFile(
				fs,
				`${dir}/migrations/${bundA}/1_init/snapshot.json.gz`,
				`${dir}/migrations/${bundC}/1_init/snapshot.json.gz`
			)
			const foreignNonHead = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				foreignNonHead.status === 1 &&
					Arr.some(
						foreignNonHead.lines,
						(l) =>
							Str.startsWith(`migrations/${bundC}/1_init/snapshot.json.gz GZ0917 `)(l) &&
							Str.includes(`expected a snapshot of ${bundC}, generation 0`)(l)
					),
				`non-head snapshot of another root must fail ready GZ0917: ${String(foreignNonHead.status)} ${Arr.join(foreignNonHead.lines, "; ")}`
			)
			yield* fs.writeFile(`${dir}/migrations/${bundC}/1_init/snapshot.json.gz`, savedCInitSnap)

			const soloA = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-solo-a-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${soloA}/node_modules`)
			yield* fs.writeFileString(`${soloA}/grizzle.config.ts`, configText(["a.schema.ts"]))
			yield* fs.writeFileString(`${soloA}/a.schema.ts`, bundleRootSchema(bundA, false))
			const soloGen = yield* grizzle(
				checkoutRoot,
				soloA,
				["generate", "grizzle.config.ts"],
				memberPg,
				database,
				asSuperuser
			)
			assert.equal(soloGen.status, 0, `solo generate: ${Arr.join(soloGen.lines, "; ")}`)
			const savedAdminA = yield* fs.readFileString(`${dir}/admin/${bundA}.ts`)
			yield* copyFile(fs, `${soloA}/admin/${bundA}.ts`, `${dir}/admin/${bundA}.ts`)
			const staleAdmin = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				staleAdmin.status === 1 &&
					Arr.some(
						staleAdmin.lines,
						(l) =>
							Str.startsWith(`admin/${bundA}.ts GZ0939 `)(l) &&
							Str.includes("admin module differs from what grizzle generate wrote")(l)
					),
				`stale admin/${bundA}.ts from single-root generation must fail ready GZ0939: ${String(staleAdmin.status)} ${Arr.join(staleAdmin.lines, "; ")}`
			)
			yield* fs.writeFileString(`${dir}/admin/${bundA}.ts`, savedAdminA)
			yield* ok(["ready", "grizzle.config.ts"])
		})
	)

const runDiamondImports = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-diamond-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				configText(["a.schema.ts", "b.schema.ts", "c.schema.ts", "d.schema.ts"])
			)
			yield* fs.writeFileString(
				`${dir}/a.schema.ts`,
				`import * as g from "@bjornpagen/grizzle/schema"
export const Base = g.relation("Base", { id: g.int4, tag: g.str.bytes(32) }, (b) => [b.id])
export const pubBase = g.publish("pubBase", Base, (b) => [b.id, b.tag])
export const ${diaA} = g.schema("${diaA}", [Base], [pubBase])
export const bases = g.query("bases", ${diaA}).scans(Base).rule((r) => {
	const { b } = r.vars({ b: Base })
	return r.atom(Base, { id: b.id, tag: b.tag }).project({ id: b.id })
})
export const viewerA = g.principal("viewerA", ${diaA}, [], [bases], [], [], [], [g.policy(Base, g.allTuples)], [], [])
export const appA = g.loginRole("appA", ${diaA}, [viewerA], 4, 10_000)
`
			)
			yield* fs.writeFileString(
				`${dir}/b.schema.ts`,
				`import * as g from "@bjornpagen/grizzle/schema"
import { pubBase } from "./a.schema.ts"
export const ImpA = g.import("ImpA", { publication: pubBase, definition: g.sameBundle }, (p) => [p.id, p.tag], (z) => [z.id])
export const MidB = g.relation("MidB", { id: g.int4 }, (m) => [m.id])
export const pubMidB = g.publish("pubMidB", MidB, (m) => [m.id])
export const ${diaB} = g.schema("${diaB}", [ImpA, MidB], [pubMidB])
export const midBs = g.query("midBs", ${diaB}).scans(MidB).rule((r) => {
	const { m } = r.vars({ m: MidB })
	return r.atom(MidB, { id: m.id }).project({ id: m.id })
})
export const viewerB = g.principal("viewerB", ${diaB}, [], [midBs], [], [], [], [g.policy(MidB, g.allTuples)], [], [])
export const appB = g.loginRole("appB", ${diaB}, [viewerB], 4, 10_000)
export const grantB = g.grant(pubBase, [viewerB])
`
			)
			yield* fs.writeFileString(
				`${dir}/c.schema.ts`,
				`import * as g from "@bjornpagen/grizzle/schema"
import { pubBase } from "./a.schema.ts"
export const ImpA = g.import("ImpA", { publication: pubBase, definition: g.sameBundle }, (p) => [p.id, p.tag], (z) => [z.id])
export const MidC = g.relation("MidC", { id: g.int4 }, (m) => [m.id])
export const pubMidC = g.publish("pubMidC", MidC, (m) => [m.id])
export const ${diaC} = g.schema("${diaC}", [ImpA, MidC], [pubMidC])
export const midCs = g.query("midCs", ${diaC}).scans(MidC).rule((r) => {
	const { m } = r.vars({ m: MidC })
	return r.atom(MidC, { id: m.id }).project({ id: m.id })
})
export const viewerC = g.principal("viewerC", ${diaC}, [], [midCs], [], [], [], [g.policy(MidC, g.allTuples)], [], [])
export const appC = g.loginRole("appC", ${diaC}, [viewerC], 4, 10_000)
export const grantC = g.grant(pubBase, [viewerC])
`
			)
			yield* fs.writeFileString(
				`${dir}/d.schema.ts`,
				`import * as g from "@bjornpagen/grizzle/schema"
import { pubMidB } from "./b.schema.ts"
import { pubMidC } from "./c.schema.ts"
export const ImpB = g.import("ImpB", { publication: pubMidB, definition: g.sameBundle }, (p) => [p.id], (z) => [z.id])
export const ImpC = g.import("ImpC", { publication: pubMidC, definition: g.sameBundle }, (p) => [p.id], (z) => [z.id])
export const Leaf = g.relation("Leaf", { id: g.int4 }, (l) => [l.id])
export const ${diaD} = g.schema("${diaD}", [ImpB, ImpC, Leaf], [])
export const leaves = g.query("leaves", ${diaD}).scans(Leaf).rule((r) => {
	const { l } = r.vars({ l: Leaf })
	return r.atom(Leaf, { id: l.id }).project({ id: l.id })
})
export const viewerD = g.principal("viewerD", ${diaD}, [], [leaves], [], [], [], [g.policy(Leaf, g.allTuples)], [], [])
export const appD = g.loginRole("appD", ${diaD}, [viewerD], 4, 10_000)
export const grantDB = g.grant(pubMidB, [viewerD])
export const grantDC = g.grant(pubMidC, [viewerD])
`
			)

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})

			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["check", "grizzle.config.ts"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			const readyOut = yield* ok(["ready", "grizzle.config.ts"])
			assert.equal(
				readyOut.lines.length,
				4,
				`all 4 diamond roots ready: ${Arr.join(readyOut.lines, "; ")}`
			)

			const origAdminD = yield* fs.readFileString(`${dir}/admin/${diaD}.ts`)
			yield* fs.writeFileString(
				`${dir}/admin/${diaD}.ts`,
				Str.replace("position: 3", "position: 0")(origAdminD)
			)
			const badAdminD = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				badAdminD.status === 1 &&
					Arr.some(
						badAdminD.lines,
						(l) =>
							Str.startsWith(`admin/${diaD}.ts GZ0939 `)(l) &&
							Str.includes("admin module differs from what grizzle generate wrote")(l)
					),
				`mutated diamond admin/${diaD}.ts must fail ready GZ0939: ${Arr.join(badAdminD.lines, "; ")}`
			)
			yield* fs.writeFileString(`${dir}/admin/${diaD}.ts`, origAdminD)

			const origPubA = yield* fs.readFileString(`${dir}/publications/${diaA}.json`)
			yield* fs.writeFileString(`${dir}/publications/${diaA}.json`, `${origPubA} `)
			const badPubA = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				badPubA.status === 1 &&
					Arr.some(
						badPubA.lines,
						(l) =>
							Str.startsWith(`publications/${diaA}.json GZ0939 `)(l) &&
							Str.includes("generated publications file differs from what grizzle generate wrote")(
								l
							)
					),
				`mutated publications/${diaA}.json must fail ready GZ0939: ${Arr.join(badPubA.lines, "; ")}`
			)
			yield* fs.writeFileString(`${dir}/publications/${diaA}.json`, origPubA)
			yield* ok(["ready", "grizzle.config.ts"])
		})
	)

const installVectorExtension = (memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* superuserClient(memberPg, database)
			yield* Effect.promise(() =>
				c.query(
					`CREATE SCHEMA IF NOT EXISTS __grizzle__shared__extensions;
					 GRANT USAGE ON SCHEMA __grizzle__shared__extensions TO PUBLIC;
					 CREATE EXTENSION IF NOT EXISTS vector SCHEMA __grizzle__shared__extensions;
					 ALTER EXTENSION vector SET SCHEMA __grizzle__shared__extensions;
					 DROP SCHEMA IF EXISTS vector_ext;`
				)
			)
		})
	)

const runVectorImportUnread = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-vec-unread-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* installVectorExtension(memberPg, database)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				configText(["pub.schema.ts", "cons.schema.ts"])
			)
			yield* fs.writeFileString(
				`${dir}/pub.schema.ts`,
				`import * as g from "@bjornpagen/grizzle/schema"
export const Doc = g.relation("Doc", { id: g.int4, emb: g.vector(3) }, (d) => [d.id])
export const pubDoc = g.publish("pubDoc", Doc, (d) => [d.id, d.emb])
export const ${vecPub} = g.schema("${vecPub}", [Doc], [pubDoc])
export const docs = g.query("docs", ${vecPub}).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id, emb: d.emb }).project({ id: d.id })
})
export const pubReader = g.principal("pubReader", ${vecPub}, [], [docs], [], [], [], [g.policy(Doc, g.allTuples)], [], [])
export const pubApp = g.loginRole("pubApp", ${vecPub}, [pubReader], 4, 10_000)
`
			)
			const consSource = (
				withExtra: boolean
			): string => `import * as g from "@bjornpagen/grizzle/schema"
import { pubDoc } from "./pub.schema.ts"
export const Local = g.relation("Local", { id: g.int4 }, (l) => [l.id])
${withExtra ? 'export const Note = g.relation("Note", { id: g.int4 }, (n) => [n.id])' : ""}
export const ImportedDoc = g.import("ImportedDoc", { publication: pubDoc, definition: g.sameBundle }, (p) => [p.id, p.emb], (z) => [z.id])
export const ${vecUnread} = g.schema("${vecUnread}", [${withExtra ? "Local, Note, ImportedDoc" : "Local, ImportedDoc"}], [])
export const locals = g.query("locals", ${vecUnread}).scans(Local).rule((r) => {
	const { l } = r.vars({ l: Local })
	return r.atom(Local, { id: l.id }).project({ id: l.id })
})
export const consReader = g.principal("consReader", ${vecUnread}, [], [locals], [], [], [], [g.policy(Local, g.allTuples)], [], [])
export const consApp = g.loginRole("consApp", ${vecUnread}, [consReader], 4, 10_000)
export const grantDoc = g.grant(pubDoc, [consReader])
`
			yield* fs.writeFileString(`${dir}/cons.schema.ts`, consSource(false))

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})

			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["check", "grizzle.config.ts"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const consAdmin = yield* fs.readFileString(`${dir}/admin/${vecUnread}.ts`)
			const pubAdmin = yield* fs.readFileString(`${dir}/admin/${vecPub}.ts`)
			assert.ok(
				Str.includes("pg_catalog.unnest('{}'::text[])")(consAdmin),
				"compiler emits empty superuser-only extension list for consumer that never reads imported vector column"
			)
			assert.ok(
				Str.includes("pg_catalog.unnest(ARRAY[E'vector']::text[])")(pubAdmin),
				"compiler emits vector superuser-only extension list for publisher owning vector column"
			)

			const readyOut = yield* ok(["ready", "grizzle.config.ts"])
			assert.equal(
				readyOut.lines.length,
				2,
				`both vector-unread roots ready: ${Arr.join(readyOut.lines, "; ")}`
			)

			yield* fs.writeFileString(
				`${dir}/admin/${vecUnread}.ts`,
				Str.replace(
					"pg_catalog.unnest('{}'::text[])",
					"pg_catalog.unnest(ARRAY[E'vector']::text[])"
				)(consAdmin)
			)
			const badAdmin = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				badAdmin.status === 1 &&
					Arr.some(
						badAdmin.lines,
						(l) =>
							Str.startsWith(`admin/${vecUnread}.ts GZ0939 `)(l) &&
							Str.includes("admin module differs from what grizzle generate wrote")(l)
					),
				`mutated admin/${vecUnread}.ts must fail ready GZ0939: ${Arr.join(badAdmin.lines, "; ")}`
			)
			yield* fs.writeFileString(`${dir}/admin/${vecUnread}.ts`, consAdmin)

			yield* fs.writeFileString(`${dir}/cons.schema.ts`, consSource(true))
			const staleSchema = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				staleSchema.status === 1 && Arr.some(staleSchema.lines, Str.includes("GZ0939")),
				`edited schema without generate must fail ready GZ0939: ${Arr.join(staleSchema.lines, "; ")}`
			)
			yield* fs.writeFileString(`${dir}/cons.schema.ts`, consSource(false))
			yield* ok(["ready", "grizzle.config.ts"])
		})
	)

const runVectorImportReadByProgram = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-vec-read-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* installVectorExtension(memberPg, database)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				configText(["pub.schema.ts", "cons.schema.ts"])
			)
			yield* fs.writeFileString(
				`${dir}/pub.schema.ts`,
				`import * as g from "@bjornpagen/grizzle/schema"
export const Doc = g.relation("Doc", { id: g.int4, emb: g.vector(3) }, (d) => [d.id])
export const pubDoc = g.publish("pubDoc", Doc, (d) => [d.id, d.emb])
export const ${vecPubRead} = g.schema("${vecPubRead}", [Doc], [pubDoc])
export const docs = g.query("docs", ${vecPubRead}).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id, emb: d.emb }).project({ id: d.id })
})
export const pubReader = g.principal("pubReader", ${vecPubRead}, [], [docs], [], [], [], [g.policy(Doc, g.allTuples)], [], [])
export const pubApp = g.loginRole("pubApp", ${vecPubRead}, [pubReader], 4, 10_000)
`
			)
			yield* fs.writeFileString(
				`${dir}/cons.schema.ts`,
				`import * as g from "@bjornpagen/grizzle/schema"
import { pubDoc } from "./pub.schema.ts"
export const ImportedDoc = g.import("ImportedDoc", { publication: pubDoc, definition: g.sameBundle }, (p) => [p.id, p.emb], (z) => [z.id])
export const ${vecRead} = g.schema("${vecRead}", [ImportedDoc], [])
export const readVectors = g.query("readVectors", ${vecRead}).scans(ImportedDoc).params({ probe: g.vector(3) }).rule((r, q) => {
	const { d } = r.vars({ d: ImportedDoc })
	return r.atom(ImportedDoc, { id: d.id, emb: d.emb }).project({ id: d.id, emb: d.emb, dist: g.cosineDistance(d.emb, q.probe) })
})
export const consReader = g.principal("consReader", ${vecRead}, [], [readVectors], [], [], [], [], [], [])
export const consApp = g.loginRole("consApp", ${vecRead}, [consReader], 4, 10_000)
export const grantDoc = g.grant(pubDoc, [consReader])
`
			)

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})

			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["check", "grizzle.config.ts"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const consAdmin = yield* fs.readFileString(`${dir}/admin/${vecRead}.ts`)
			const readyOut = yield* ok(["ready", "grizzle.config.ts"])
			assert.equal(
				readyOut.lines.length,
				2,
				`both vector-read roots ready: ${Arr.join(readyOut.lines, "; ")}`
			)

			const mutatedAdmin = Str.includes("pg_catalog.unnest(ARRAY[E'vector']::text[])")(consAdmin)
				? Str.replace(
						"pg_catalog.unnest(ARRAY[E'vector']::text[])",
						"pg_catalog.unnest('{}'::text[])"
					)(consAdmin)
				: Str.replace(
						"pg_catalog.unnest('{}'::text[])",
						"pg_catalog.unnest(ARRAY[E'vector']::text[])"
					)(consAdmin)
			assert.notEqual(mutatedAdmin, consAdmin, "admin mutation changes admin module text")
			yield* fs.writeFileString(`${dir}/admin/${vecRead}.ts`, mutatedAdmin)
			const badAdmin = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				badAdmin.status === 1 &&
					Arr.some(
						badAdmin.lines,
						(l) =>
							Str.startsWith(`admin/${vecRead}.ts GZ0939 `)(l) &&
							Str.includes("admin module differs from what grizzle generate wrote")(l)
					),
				`mutated admin/${vecRead}.ts must fail ready GZ0939: ${Arr.join(badAdmin.lines, "; ")}`
			)
			yield* fs.writeFileString(`${dir}/admin/${vecRead}.ts`, consAdmin)
			yield* ok(["ready", "grizzle.config.ts"])
		})
	)

const runMcpDoorAndPublications = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-mcp-pub-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				configText(["pub.schema.ts", "cons.schema.ts"])
			)
			yield* fs.writeFileString(
				`${dir}/pub.schema.ts`,
				`import * as g from "@bjornpagen/grizzle/schema"
export const Item = g.relation("Item", { id: g.int4, label: g.str.bytes(64) }, (i) => [i.id])
export const pubItem = g.publish("pubItem", Item, (i) => [i.id, i.label])
export const ${mcpPub} = g.schema("${mcpPub}", [Item], [pubItem])
export const items = g.query("items", ${mcpPub}).scans(Item).rule((r) => {
	const { i } = r.vars({ i: Item })
	return r.atom(Item, { id: i.id, label: i.label }).project({ id: i.id, label: i.label })
})
export const clerk = g.principal("clerk", ${mcpPub}, [], [items], [], [], [], [g.policy(Item, g.allTuples)], [], [])
export const app = g.loginRole("app", ${mcpPub}, [clerk], 4, 10_000)
export const api = g.http("api", ${mcpPub}, app, clerk, [g.route(g.GET, items, () => ["items"])])
export const door = g.mcp("door", ${mcpPub}, "Items Door", "List items", g.appsRead, [g.tool(items, "List items", g.unconfirmed, g.noView)], [], [])
`
			)
			yield* fs.writeFileString(
				`${dir}/cons.schema.ts`,
				`import * as g from "@bjornpagen/grizzle/schema"
import { pubItem } from "./pub.schema.ts"
export const ImportedItem = g.import("ImportedItem", { publication: pubItem, definition: g.sameBundle }, (p) => [p.id, p.label], (z) => [z.id])
export const ${mcpCons} = g.schema("${mcpCons}", [ImportedItem], [])
export const importedItems = g.query("importedItems", ${mcpCons}).scans(ImportedItem).rule((r) => {
	const { i } = r.vars({ i: ImportedItem })
	return r.atom(ImportedItem, { id: i.id, label: i.label }).project({ id: i.id, label: i.label })
})
export const consReader = g.principal("consReader", ${mcpCons}, [], [importedItems], [], [], [], [], [], [])
export const consApp = g.loginRole("consApp", ${mcpCons}, [consReader], 4, 10_000)
export const grantItem = g.grant(pubItem, [consReader])
`
			)

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})

			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["check", "grizzle.config.ts"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			assert.equal(
				yield* fs.exists(`${dir}/mcp/${mcpPub}/app.json`),
				true,
				"real compiler emits MCP catalogue"
			)
			assert.equal(
				yield* fs.exists(`${dir}/publications/${mcpPub}.json`),
				true,
				"real compiler emits publications file"
			)
			assert.equal(
				yield* fs.exists(`${dir}/reports/${mcpPub}/build.json`),
				true,
				"real compiler emits build report"
			)

			const readyOut = yield* ok(["ready", "grizzle.config.ts"])
			assert.equal(
				readyOut.lines.length,
				2,
				`both MCP/publications roots ready: ${Arr.join(readyOut.lines, "; ")}`
			)

			const origMcp = yield* fs.readFileString(`${dir}/mcp/${mcpPub}/app.json`)
			yield* fs.writeFileString(`${dir}/mcp/${mcpPub}/app.json`, `${origMcp} `)
			const badMcp = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				badMcp.status === 1 &&
					Arr.some(
						badMcp.lines,
						(l) =>
							Str.startsWith(`mcp/${mcpPub}/app.json GZ0939 `)(l) &&
							Str.includes("generated MCP catalogue differs from what grizzle generate wrote")(l)
					),
				`mutated mcp/${mcpPub}/app.json must fail ready GZ0939: ${Arr.join(badMcp.lines, "; ")}`
			)

			yield* fs.remove(`${dir}/mcp/${mcpPub}/app.json`)
			const missingMcp = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				missingMcp.status === 1 &&
					Arr.some(
						missingMcp.lines,
						(l) =>
							Str.startsWith(`mcp/${mcpPub}/app.json GZ0939 `)(l) &&
							Str.includes("does not exist")(l)
					),
				`missing mcp/${mcpPub}/app.json must fail ready GZ0939: ${Arr.join(missingMcp.lines, "; ")}`
			)
			yield* fs.writeFileString(`${dir}/mcp/${mcpPub}/app.json`, origMcp)

			const origPub = yield* fs.readFileString(`${dir}/publications/${mcpPub}.json`)
			yield* fs.writeFileString(`${dir}/publications/${mcpPub}.json`, `${origPub} `)
			const badPub = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				badPub.status === 1 &&
					Arr.some(
						badPub.lines,
						(l) =>
							Str.startsWith(`publications/${mcpPub}.json GZ0939 `)(l) &&
							Str.includes("generated publications file differs from what grizzle generate wrote")(
								l
							)
					),
				`mutated publications/${mcpPub}.json must fail ready GZ0939: ${Arr.join(badPub.lines, "; ")}`
			)
			yield* fs.writeFileString(`${dir}/publications/${mcpPub}.json`, origPub)

			const origBuild = yield* fs.readFileString(`${dir}/reports/${mcpPub}/build.json`)
			assert.ok(
				Str.endsWith("\n")(origBuild) &&
					!Str.endsWith("\n\n")(origBuild) &&
					!Str.includes('"reports":')(origBuild),
				`compiler-emitted build.json must hold single trailing newline and no always-empty reports member: ${origBuild}`
			)
			yield* fs.writeFileString(`${dir}/reports/${mcpPub}/build.json`, "{corrupt")
			const badBuild = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				badBuild.status === 1 &&
					Arr.some(
						badBuild.lines,
						(l) =>
							Str.startsWith(`reports/${mcpPub}/build.json GZ0939 `)(l) &&
							Str.includes("is no generated build report")(l)
					),
				`corrupt reports/${mcpPub}/build.json must fail ready GZ0939: ${Arr.join(badBuild.lines, "; ")}`
			)
			yield* fs.writeFileString(`${dir}/reports/${mcpPub}/build.json`, origBuild)

			const origPubJs = yield* fs.readFileString(`${dir}/pub.schema.g.js`)
			yield* fs.writeFileString(`${dir}/pub.schema.g.js`, `for (;;) {}\n${origPubJs}`)
			const badLoopJs = yield* run(["ready", "grizzle.config.ts"])
			assert.ok(
				badLoopJs.status === 1 &&
					Arr.some(
						badLoopJs.lines,
						(l) =>
							Str.startsWith("pub.schema.g.js GZ0939 ")(l) &&
							Str.includes("generated module differs from what grizzle generate wrote")(l)
					),
				`for (;;) {} in pub.schema.g.js beside untouched real-compiler build.json must be refused immediately before import: ${Arr.join(badLoopJs.lines, "; ")}`
			)
			yield* fs.writeFileString(`${dir}/pub.schema.g.js`, origPubJs)
			yield* ok(["ready", "grizzle.config.ts"])
		})
	)

const runTwoHistoryDivergence = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const top = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-two-history-" })

			const armE = { tag: "e", fields: "{ n: g.natural }" }
			const armP = { tag: "p", fields: "{ s: g.str.bytes(8) }" }
			const armZ = { tag: "z", fields: "{ t: g.str.bytes(8) }" }
			const sumSchema = (
				arms: ReadonlyArray<Readonly<{ tag: string; fields: string }>>
			): string => `import * as g from "@bjornpagen/grizzle/schema"
export const EventKind = g.unorderedEnumeration("EventKind", [${Arr.join(
				Arr.map(arms, (a) => JSON.stringify(a.tag)),
				", "
			)}])
export const Event = g.sum("Event", EventKind, { ${Arr.join(
				Arr.map(arms, (a) => `${a.tag}: ${a.fields}`),
				", "
			)} }, { ${Arr.join(
				Arr.map(arms, (a) => `${a.tag}: g.noCheck`),
				", "
			)} })
export const Item = g.relation("Item", { id: g.int8, event: Event }, (r) => [r.id])
export const ${histSum} = g.schema("${histSum}", [Item], [])
export const readItems = g.query("readItems", ${histSum}).scans(Item).rule((r) => {
	const { id, event } = r.vars({ i: Item }).i
	return r.atom(Item, { id, event }).project({ id, event })
}).orderBy((h) => [g.asc(h.id)])
export const viewer = g.principal("viewer", ${histSum}, [], [readItems], [], [], [], [g.policy(Item, g.allTuples)], [], [])
export const app = g.loginRole("app", ${histSum}, [viewer], 4, 10_000)
`

			const setupDir = (dir: string) =>
				Effect.gen(function* () {
					yield* fs.makeDirectory(dir, { recursive: true })
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(["app.schema.ts"]))
				})
			const runAt = (dir: string, argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const okAt = (dir: string, argv: ReadonlyArray<string>) =>
				Effect.map(runAt(dir, argv), (r) => {
					assert.equal(r.status, 0, `${dir} ${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})

			const sumA = `${top}/sumA`
			const sumB = `${top}/sumB`
			yield* setupDir(sumA)
			yield* setupDir(sumB)

			yield* fs.writeFileString(`${sumA}/app.schema.ts`, sumSchema([armE, armP]))
			yield* okAt(sumA, ["migrate", "new", "grizzle.config.ts", "init"])
			yield* fs.writeFileString(`${sumA}/app.schema.ts`, sumSchema([armE, armP, armZ]))
			yield* okAt(sumA, ["migrate", "new", "grizzle.config.ts", "v2"])
			yield* okAt(sumA, ["generate", "grizzle.config.ts"])
			yield* okAt(sumA, ["check", "grizzle.config.ts"])

			yield* fs.writeFileString(`${sumB}/app.schema.ts`, sumSchema([armE, armZ]))
			yield* okAt(sumB, ["migrate", "new", "grizzle.config.ts", "init"])
			yield* fs.writeFileString(`${sumB}/app.schema.ts`, sumSchema([armE, armP, armZ]))
			yield* okAt(sumB, ["migrate", "new", "grizzle.config.ts", "v2"])
			yield* okAt(sumB, ["generate", "grizzle.config.ts"])
			yield* okAt(sumB, ["check", "grizzle.config.ts"])
			yield* okAt(sumB, ["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			yield* okAt(sumB, ["ready", "grizzle.config.ts"])

			const jsSumA = yield* fs.readFileString(`${sumA}/app.schema.g.js`)
			const jsSumB = yield* fs.readFileString(`${sumB}/app.schema.g.js`)
			const buildSumA = yield* fs.readFileString(`${sumA}/reports/${histSum}/build.json`)
			const buildSumB = yield* fs.readFileString(`${sumB}/reports/${histSum}/build.json`)
			assert.notEqual(
				jsSumA,
				jsSumB,
				"two sum expansion histories reaching the same head schema emit different .g.js codebook bytes"
			)
			assert.notEqual(
				buildSumA,
				buildSumB,
				"two histories reaching the same head schema emit different build.json bundle digests"
			)

			const sumCross = `${top}/sumCross`
			yield* fs.makeDirectory(sumCross, { recursive: true })
			yield* copyBuildSnapshot(fs, sumB, sumCross, checkoutRoot)
			yield* copyFile(fs, `${sumA}/app.schema.g.js`, `${sumCross}/app.schema.g.js`)
			yield* copyFile(fs, `${sumA}/app.schema.g.d.ts`, `${sumCross}/app.schema.g.d.ts`)
			yield* copyFile(fs, `${sumA}/admin/${histSum}.ts`, `${sumCross}/admin/${histSum}.ts`)
			yield* copyFile(
				fs,
				`${sumA}/reports/${histSum}/build.json`,
				`${sumCross}/reports/${histSum}/build.json`
			)
			yield* copyFile(fs, `${sumA}/grizzle.generated.json`, `${sumCross}/grizzle.generated.json`)
			const crossSum = yield* runAt(sumCross, ["ready", "grizzle.config.ts"])
			assert.ok(
				crossSum.status === 1 &&
					Arr.some(
						crossSum.lines,
						(l) =>
							Str.startsWith(`reports/${histSum}/build.json GZ0939 `)(l) &&
							Str.includes(
								"was generated from different schema modules, history, configuration, or compiler"
							)(l)
					),
				`artifacts + build.json from sum history A beside sum history B must fail ready at reports/${histSum}/build.json GZ0939 before import: ${Arr.join(crossSum.lines, "; ")}`
			)
			yield* rows(memberPg, database, `DROP SCHEMA "__grizzle__${histSum}", "${histSum}" CASCADE`)
			yield* dropRoles(memberPg, database, histSum)

			const idxSchema = (v: 1 | 2): string => `import * as g from "@bjornpagen/grizzle/schema"
export const Fact = g.relation("Fact", { id: g.int4, a: g.int4, b: g.int4, c: g.int4 }, (f) => [f.id])
export const ${histIdx} = g.schema("${histIdx}", [Fact], [])
export const readFact = g.query("readFact", ${histIdx}).params(${v === 1 ? "{ a: g.int4, b: g.int4, c: g.int4 }" : "{ a: g.int4, b: g.int4 }"}).rule((r, p) => {
	const { f } = r.vars({ f: Fact })
	return r.atom(Fact, ${v === 1 ? "{ id: f.id, a: p.a, b: p.b, c: p.c }" : "{ id: f.id, a: p.a, b: p.b, c: f.c }"}).project({ id: f.id })
})
export const viewer = g.principal("viewer", ${histIdx}, [], [readFact], [], [], [], [g.policy(Fact, g.allTuples)], [], [])
export const app = g.loginRole("app", ${histIdx}, [viewer], 4, 10_000)
`
			const idxA = `${top}/idxA`
			const idxB = `${top}/idxB`
			yield* setupDir(idxA)
			yield* setupDir(idxB)

			yield* fs.writeFileString(`${idxA}/app.schema.ts`, idxSchema(2))
			yield* okAt(idxA, ["migrate", "new", "grizzle.config.ts", "init"])
			yield* okAt(idxA, ["generate", "grizzle.config.ts"])
			yield* okAt(idxA, ["check", "grizzle.config.ts"])

			yield* fs.writeFileString(`${idxB}/app.schema.ts`, idxSchema(1))
			yield* okAt(idxB, ["migrate", "new", "grizzle.config.ts", "init"])
			yield* fs.writeFileString(`${idxB}/app.schema.ts`, idxSchema(2))
			yield* okAt(idxB, ["migrate", "new", "grizzle.config.ts", "v2"])
			yield* okAt(idxB, ["generate", "grizzle.config.ts"])
			yield* okAt(idxB, ["check", "grizzle.config.ts"])
			yield* okAt(idxB, ["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			yield* okAt(idxB, ["ready", "grizzle.config.ts"])

			const buildIdxA = yield* fs.readFileString(`${idxA}/reports/${histIdx}/build.json`)
			const buildIdxB = yield* fs.readFileString(`${idxB}/reports/${histIdx}/build.json`)
			assert.notEqual(
				buildIdxA,
				buildIdxB,
				"fresh vs migrated history with identical head description and contract emit different build.json bundle digests"
			)

			const idxCross = `${top}/idxCross`
			yield* fs.makeDirectory(idxCross, { recursive: true })
			yield* copyBuildSnapshot(fs, idxB, idxCross, checkoutRoot)
			yield* copyFile(fs, `${idxA}/app.schema.g.js`, `${idxCross}/app.schema.g.js`)
			yield* copyFile(fs, `${idxA}/app.schema.g.d.ts`, `${idxCross}/app.schema.g.d.ts`)
			yield* copyFile(fs, `${idxA}/admin/${histIdx}.ts`, `${idxCross}/admin/${histIdx}.ts`)
			yield* copyFile(
				fs,
				`${idxA}/reports/${histIdx}/build.json`,
				`${idxCross}/reports/${histIdx}/build.json`
			)
			yield* copyFile(fs, `${idxA}/grizzle.generated.json`, `${idxCross}/grizzle.generated.json`)
			const crossIdx = yield* runAt(idxCross, ["ready", "grizzle.config.ts"])
			assert.ok(
				crossIdx.status === 1 &&
					Arr.some(
						crossIdx.lines,
						(l) =>
							Str.startsWith(`reports/${histIdx}/build.json GZ0939 `)(l) &&
							Str.includes(
								"was generated from different schema modules, history, configuration, or compiler"
							)(l)
					),
				`same-contract build.json from fresh history beside migrated history must fail ready at reports/${histIdx}/build.json GZ0939: ${Arr.join(crossIdx.lines, "; ")}`
			)
		})
	)

/** Outcome of packing the standalone engine via `compiler/test/pack-standalone.sh` -> `scripts/dev/pack-engine.ts`. */
interface PackedEngineFixture {
	readonly hostTarget: Target
	readonly engineIdX: string
	readonly packStatus: number
	readonly packLines: ReadonlyArray<string>
	readonly targetDir: string
	readonly packedManifestText: string
	readonly packedFiles: ReadonlyArray<ArtifactFile>
}

/**
 * The CPU a worker may spend building and packing one native standalone engine via `compiler/test/pack-standalone.sh`
 * (`chez` `compile-program` at optimize-level 3 over the 13 MB Idris Scheme output, C link, `ldd`, `env -i` smoke test,
 * and `scripts/dev/pack-engine.ts`).
 *
 * @limitKind measured
 * @owner deploy pre-flight standalone pack test (test/pg/cli/deploy-preflight.test.ts)
 * @unit milliseconds of CPU
 * @scope one worker-scoped open of `packedEngineNeed`
 * @evidence `systemd-run --user --wait --pipe --slice=grizzle.slice ./compiler/test/pack-standalone.sh --allow-dirty --no-rebuild`
 *   in lane `preflight-followup-5` on 2026-12-27
 * @observed 2026-12-27 14:44 UTC
 * @environment metis-box, Ubuntu 26.04 arm64 (64 cores, 512 GiB), pinned Chez Scheme 10.4.1 and Node 26
 * @workload one full `pack-standalone.sh --allow-dirty --no-rebuild` + `pack-engine.ts` run on linux-arm64
 * @result 54,652 ms CPU (54.86 s wall), 3.4 GiB peak memory
 * @decision 180,000 ms (~3.3x measured) so shared-machine contention never falsely flags a hang while an actual loop
 *   is still bounded
 * @revalidate when the compiled Scheme size or Chez optimization flags change
 */
const packedEngineBudgetMillis = 180_000

const standaloneTargetFileNames = [
	{ name: "grizzle-compile", executable: true },
	{ name: "grizzle-compile.so", executable: false },
	{ name: "petite.boot", executable: false },
	{ name: "scheme.boot", executable: false }
] as const

const runShell = (
	cmd: string,
	args: ReadonlyArray<string>,
	cwd: string,
	extraEnv: Readonly<Record<string, string>>
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(cmd, args, {
					cwd,
					extendEnv: true,
					env: extraEnv,
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			return {
				status: Number(status),
				stdout: out,
				stderr: err,
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
		})
	)

const workspacePackages = ["cli", "edge", "engine", "pg-socket", "run", "schema", "text"] as const

const workspacePkgLinks: ReadonlyArray<readonly [string, string]> = [
	["grizzle", "cli"],
	["grizzle-edge", "edge"],
	["grizzle-engine", "engine"],
	["grizzle-pg-socket", "pg-socket"],
	["grizzle-run", "run"],
	["grizzle-schema", "schema"],
	["grizzle-text", "text"]
]

const populateTreeY = (fs: FileSystem.FileSystem, checkoutRoot: string, treeY: string) =>
	Effect.gen(function* () {
		for (const pkg of workspacePackages) {
			yield* copyTree(fs, `${checkoutRoot}/packages/${pkg}/src`, `${treeY}/packages/${pkg}/src`)
			yield* copyFile(
				fs,
				`${checkoutRoot}/packages/${pkg}/package.json`,
				`${treeY}/packages/${pkg}/package.json`
			)
		}
		yield* copyFile(fs, `${checkoutRoot}/package.json`, `${treeY}/package.json`)
		yield* fs.makeDirectory(`${treeY}/scripts/dev`, { recursive: true })
		yield* copyFile(
			fs,
			`${checkoutRoot}/scripts/dev/pack-engine.ts`,
			`${treeY}/scripts/dev/pack-engine.ts`
		)
		yield* fs.makeDirectory(`${treeY}/compiler`, { recursive: true })
		yield* copyFile(fs, `${checkoutRoot}/compiler/grizzle.ipkg`, `${treeY}/compiler/grizzle.ipkg`)
		yield* copyTree(fs, `${checkoutRoot}/compiler/src`, `${treeY}/compiler/src`)
		yield* copyTree(fs, `${checkoutRoot}/compiler/tools`, `${treeY}/compiler/tools`)
		yield* fs.makeDirectory(`${treeY}/node_modules/@bjornpagen`, { recursive: true })
		for (const ext of ["arkregex", "effect", "@effect", "pg"]) {
			yield* fs.symlink(`${checkoutRoot}/node_modules/${ext}`, `${treeY}/node_modules/${ext}`)
		}
		yield* fs.symlink(
			`${checkoutRoot}/node_modules/@bjornpagen/devtools`,
			`${treeY}/node_modules/@bjornpagen/devtools`
		)
		yield* fs.symlink(
			`${checkoutRoot}/packages/run/node_modules/pg-copy-streams`,
			`${treeY}/node_modules/pg-copy-streams`
		)
		for (const [npmName, dirName] of workspacePkgLinks) {
			yield* fs.symlink(
				`${treeY}/packages/${dirName}`,
				`${treeY}/node_modules/@bjornpagen/${npmName}`
			)
		}
	})

/** Resolves the checkout holding `compiler/build/exec/grizzle-compile` (directly, or through `node_modules` inside a mutant worker tree). */
const compilerBuildRoot = (fs: FileSystem.FileSystem, path: Path.Path, checkoutRoot: string) =>
	Effect.gen(function* () {
		if (yield* fs.exists(`${checkoutRoot}/compiler/build/exec/grizzle-compile`)) {
			return checkoutRoot
		}
		const realPnpm = yield* fs
			.realPath(`${checkoutRoot}/node_modules/.pnpm`)
			.pipe(Effect.orElseSucceed(() => `${checkoutRoot}/node_modules/.pnpm`))
		return path.dirname(path.dirname(realPnpm))
	})

/**
 * Worker-scoped `Need<PackedEngineFixture>` running the real `compiler/test/pack-standalone.sh` ->
 * `scripts/dev/pack-engine.ts` pipeline once per worker against `process.cwd()` (the mutated checkout in kill trials)
 * into a private read-only staging directory. Captures pack exit status and manifest text without throwing
 * `NeedFailed` so mutants breaking `pack-standalone.sh` or `pack-engine.ts` fail inside `check()` as killed rather
 * than unjudged.
 */
const packedEngineNeed: Need<PackedEngineFixture> = {
	key: "deploy-preflight.test.ts packedEngineNeed",
	budget: packedEngineBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const checkoutRoot = process.cwd()
			const fs = yield* FileSystem.FileSystem
			const path = yield* Path.Path
			const buildRoot = yield* Effect.orDie(compilerBuildRoot(fs, path, checkoutRoot))
			const host = targetOf(process.platform, process.arch)
			const hostTarget: Target = host.kind === "target" ? host.target : "linux-arm64"
			const builtExe = `${buildRoot}/compiler/build/exec/grizzle-compile`
			const builtSs = `${buildRoot}/compiler/build/exec/grizzle-compile_app/grizzle-compile.ss`
			const builtId = yield* Effect.orDie(builtEngineIdentity(builtExe))
			const engineIdX = builtId.kind === "known" ? builtId.identity : ""
			const top = yield* Effect.orDie(
				fs.makeTempDirectoryScoped({ prefix: "grizzle-packed-engine-" })
			)
			const stageRepo = `${top}/stage`
			yield* Effect.orDie(populateTreeY(fs, checkoutRoot, stageRepo))
			const packed = yield* Effect.orDie(
				runShell(
					"bash",
					[
						`${checkoutRoot}/compiler/test/pack-standalone.sh`,
						"--allow-dirty",
						"--no-rebuild",
						"--source-ss",
						builtSs,
						"--pack-repo",
						stageRepo
					],
					checkoutRoot,
					{}
				)
			)
			const targetDir = `${stageRepo}/packages/engine/targets/${hostTarget}`
			const manifestPresent = yield* Effect.orDie(fs.exists(`${targetDir}/engine.json`))
			const packedManifestText = manifestPresent
				? yield* Effect.orDie(fs.readFileString(`${targetDir}/engine.json`))
				: ""
			const packedFiles: Array<ArtifactFile> = []
			if (manifestPresent) {
				for (const item of standaloneTargetFileNames) {
					const bytes = yield* Effect.orDie(fs.readFile(`${targetDir}/${item.name}`))
					packedFiles.push({ path: item.name, executable: item.executable, bytes })
				}
			}
			return {
				hostTarget,
				engineIdX,
				packStatus: packed.status,
				packLines: packed.lines,
				targetDir,
				packedManifestText,
				packedFiles
			} satisfies PackedEngineFixture
		}),
		(fixture) => Effect.succeed(fixture)
	)
}

const runPackedSkewAndNoCompilerDeploy = (
	checkoutRoot: string,
	packed: PackedEngineFixture,
	memberPg: PgMember,
	database: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const host = targetOf(process.platform, process.arch)
			assert.equal(host.kind, "target", "host platform must be a supported engine target")
			if (host.kind !== "target") {
				return
			}
			const { hostTarget, engineIdX, packedManifestText, packedFiles } = packed
			assert.ok(engineIdX.length === 64, "built engine .ss.stamp must provide 64-hex identity")
			assert.equal(
				packed.packStatus,
				0,
				`real pack-standalone.sh -> pack-engine.ts path must succeed: ${Arr.join(packed.packLines, "; ")}`
			)
			const packedManifest = readManifest(hostTarget, packedManifestText)
			assert.equal(
				packedManifest.kind,
				"read",
				`pack-engine.ts must emit canonical engine.json v2: ${packedManifestText}`
			)
			if (packedManifest.kind !== "read") {
				return
			}
			assert.equal(
				packedManifest.manifest.identity,
				engineIdX,
				"pack-standalone.sh -> pack-engine.ts must record exact compiler source identity X in engine.json"
			)

			const top = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-consumer-" })
			const treeY = `${top}/treeY`
			yield* populateTreeY(fs, checkoutRoot, treeY)
			const targetDir = `${treeY}/packages/engine/targets/${hostTarget}`
			yield* fs.makeDirectory(targetDir, { recursive: true })
			for (const file of packedFiles) {
				yield* fs.writeFile(`${targetDir}/${file.path}`, file.bytes)
				yield* fs.chmod(`${targetDir}/${file.path}`, file.executable ? 0o755 : 0o644)
			}
			yield* fs.writeFileString(`${targetDir}/engine.json`, packedManifestText)

			const pipelinePath = `${treeY}/compiler/src/Grizzle/Compile/Pipeline.idr`
			const origPipeline = yield* fs.readFileString(pipelinePath)
			yield* fs.writeFileString(pipelinePath, `${origPipeline}\n-- tree Y comment\n`)

			const projDir = `${top}/consumer`
			yield* fs.makeDirectory(projDir, { recursive: true })
			yield* fs.symlink(`${treeY}/node_modules`, `${projDir}/node_modules`)
			yield* fs.writeFileString(`${projDir}/grizzle.config.ts`, configText(["app.schema.ts"]))
			const consumerSchema = (
				maxBytes: number
			): string => `import * as g from "@bjornpagen/grizzle/schema"
export const Item = g.relation("Item", { id: g.int4, note: g.str.bytes(${String(maxBytes)}) }, (i) => [i.id])
export const ${skewRoot} = g.schema("${skewRoot}", [Item], [])
export const items = g.query("items", ${skewRoot}).scans(Item).rule((r) => {
	const { i } = r.vars({ i: Item })
	return r.atom(Item, { id: i.id, note: i.note }).project({ id: i.id, note: i.note })
})
export const viewer = g.principal("viewer", ${skewRoot}, [], [items], [], [], [], [g.policy(Item, g.allTuples)], [], [])
export const app = g.loginRole("app", ${skewRoot}, [viewer], 4, 10_000)
`
			yield* fs.writeFileString(`${projDir}/app.schema.ts`, consumerSchema(64))

			const runBinY = (argv: ReadonlyArray<string>) =>
				Effect.scoped(
					Effect.gen(function* () {
						const handle = yield* spawner.spawn(
							ChildProcess.make(process.execPath, [`${treeY}/packages/cli/src/bin.ts`, ...argv], {
								cwd: projDir,
								extendEnv: false,
								env: {
									PGHOST: memberPg.socket,
									PGPORT: String(memberPg.port),
									PGUSER: bootstrapSuperuser(),
									PGDATABASE: database
								},
								stdin: "ignore"
							})
						)
						const [out, err, status] = yield* Effect.all(
							[
								handle.stdout.pipe(Stream.decodeText, Stream.mkString),
								handle.stderr.pipe(Stream.decodeText, Stream.mkString),
								handle.exitCode
							],
							{ concurrency: "unbounded" }
						)
						return {
							status: Number(status),
							lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
						}
					})
				)

			const init = yield* runBinY(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(init.status, 0, `treeY migrate new: ${Arr.join(init.lines, "; ")}`)
			const gen = yield* runBinY(["generate", "grizzle.config.ts"])
			assert.equal(gen.status, 0, `treeY generate: ${Arr.join(gen.lines, "; ")}`)
			const reportText = yield* fs.readFileString(`${projDir}/reports/${skewRoot}/build.json`)
			const parsedReport = parseBuildReport(reportText, skewRoot)
			assert.equal(parsedReport.kind, "ok", "real engine emitted canonical grizzle.build v1")
			if (parsedReport.kind === "ok") {
				assert.equal(
					parsedReport.report.engine,
					engineIdX,
					"build.json records exact engine identity X baked into the packed target"
				)
			}
			const mig = yield* runBinY(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.equal(mig.status, 0, `treeY migrate: ${Arr.join(mig.lines, "; ")}`)

			const readyTreeY = yield* runBinY(["ready", "grizzle.config.ts"])
			assert.equal(
				readyTreeY.status,
				0,
				`engine packed from tree X with CLI sources of tree Y (differing in one .idr comment) must pass ready: ${Arr.join(readyTreeY.lines, "; ")}`
			)

			const engineIdZ = Str.repeat(64)("f")
			const forgedUnchangedDigest = manifestText({
				format: "grizzle.engine.manifest",
				version: 2,
				target: hostTarget,
				entry: "grizzle-compile",
				digest: packedManifest.manifest.digest,
				identity: engineIdZ
			})
			yield* fs.writeFileString(`${targetDir}/engine.json`, forgedUnchangedDigest)
			const genForgedUnchanged = yield* runBinY(["generate", "grizzle.config.ts"])
			assert.ok(
				genForgedUnchanged.status === 70 &&
					Arr.some(
						genForgedUnchanged.lines,
						(l) =>
							Str.includes("GZ0920")(l) &&
							Str.includes("does not hold its manifest's digest; repack or reinstall the engine")(l)
					),
				`altering identity without updating digest must fail generate GZ0920: ${Arr.join(genForgedUnchanged.lines, "; ")}`
			)

			const recomputedDigestZ = artifactDigest(
				hostTarget,
				"grizzle-compile",
				engineIdZ,
				packedFiles
			)
			yield* fs.writeFileString(
				`${targetDir}/engine.json`,
				manifestText({
					format: "grizzle.engine.manifest",
					version: 2,
					target: hostTarget,
					entry: "grizzle-compile",
					digest: recomputedDigestZ,
					identity: engineIdZ
				})
			)
			const readyRepinned = yield* runBinY(["ready", "grizzle.config.ts"])
			assert.ok(
				readyRepinned.status === 1 &&
					Arr.some(
						readyRepinned.lines,
						(l) =>
							Str.startsWith(`reports/${skewRoot}/build.json GZ0939 `)(l) &&
							Str.includes(`was generated by engine ${engineIdX}`)(l) &&
							Str.includes(`the engine installed at ${targetDir} is ${engineIdZ}`)(l) &&
							Str.includes("reinstall the engine")(l) &&
							Str.includes("run grizzle generate")(l)
					),
				`engine mismatch must fail ready GZ0939 naming both identities, path, and both remedies: ${Arr.join(readyRepinned.lines, "; ")}`
			)
			const genMismatch = yield* runBinY(["generate", "grizzle.config.ts"])
			assert.ok(
				genMismatch.status === 70 &&
					Arr.some(
						genMismatch.lines,
						(l) =>
							Str.includes("GZ0920")(l) &&
							Str.includes(engineIdZ)(l) &&
							Str.includes(engineIdX)(l) &&
							Str.includes(`repack or reinstall the engine at ${targetDir}`)(l)
					),
				`generate with manifest identity Z over binary X must refuse GZ0920 (closing non-converging state): ${Arr.join(genMismatch.lines, "; ")}`
			)

			const v1Manifest = `{"digest":"${packedManifest.manifest.digest}","entry":"grizzle-compile","format":"grizzle.engine.manifest","target":"${hostTarget}","version":1}`
			yield* fs.writeFileString(`${targetDir}/engine.json`, v1Manifest)
			const readyV1 = yield* runBinY(["ready", "grizzle.config.ts"])
			assert.ok(
				readyV1.status === 70 &&
					Arr.some(
						readyV1.lines,
						(l) =>
							Str.includes("GZ0920")(l) &&
							Str.includes("older pack")(l) &&
							Str.includes("repacked or reinstalled")(l) &&
							!Str.includes("malformed")(l)
					),
				`v1 engine.json must fail ready exit 70 naming older pack and repack/reinstall without saying malformed: ${Arr.join(readyV1.lines, "; ")}`
			)

			yield* fs.writeFileString(`${targetDir}/engine.json`, packedManifestText)

			yield* fs.remove(`${treeY}/compiler`, { recursive: true })
			assert.equal(yield* fs.exists(`${treeY}/compiler`), false, "treeY has no compiler/ directory")
			const readyNoCompiler = yield* runBinY(["ready", "grizzle.config.ts"])
			assert.equal(
				readyNoCompiler.status,
				0,
				`consumer with no compiler/ directory and packed engine target must pass ready: ${Arr.join(readyNoCompiler.lines, "; ")}`
			)

			yield* fs.remove(`${treeY}/node_modules/@bjornpagen/grizzle-engine`, { force: true })
			yield* fs.remove(`${treeY}/packages/engine`, { recursive: true })
			const readyProdNoEngine = yield* runBinY(["ready", "grizzle.config.ts"])
			assert.equal(
				readyProdNoEngine.status,
				0,
				`--prod deploy with no compiler/ and no @bjornpagen/grizzle-engine must pass ready: ${Arr.join(readyProdNoEngine.lines, "; ")}`
			)

			yield* fs.writeFileString(`${projDir}/app.schema.ts`, consumerSchema(128))
			const readyProdStale = yield* runBinY(["ready", "grizzle.config.ts"])
			assert.ok(
				readyProdStale.status === 1 &&
					Arr.some(
						readyProdStale.lines,
						(l) =>
							Str.startsWith(`reports/${skewRoot}/build.json GZ0939 `)(l) &&
							Str.includes(
								"was generated from different schema modules, history, configuration, or compiler"
							)(l)
					),
				`--prod deploy with absent engine must still refuse stale schema inputs via bundleDigest: ${Arr.join(readyProdStale.lines, "; ")}`
			)
		})
	)

const runBuildAndPackIdentityPlumbing = (checkoutRoot: string, packed: PackedEngineFixture) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const { engineIdX } = packed
			assert.ok(engineIdX.length === 64, "built engine .ss.stamp must provide 64-hex identity")
			const plumbingWork = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-id-plumbing-" })
			const compilerCopy = `${plumbingWork}/compiler`
			yield* fs.makeDirectory(compilerCopy, { recursive: true })
			yield* copyFile(fs, `${checkoutRoot}/compiler/grizzle.ipkg`, `${compilerCopy}/grizzle.ipkg`)
			yield* copyTree(fs, `${checkoutRoot}/compiler/src`, `${compilerCopy}/src`)
			yield* copyTree(fs, `${checkoutRoot}/compiler/tools`, `${compilerCopy}/tools`)

			const snapProbe = yield* runShell(
				"bash",
				[
					"-euo",
					"pipefail",
					"-c",
					`source "$1/compiler/test/snapshot.sh"
cache="$2/empty-cache"
snapshot_root="$2/snaps"
build_id="1111111111111111111111111111111111111111111111111111111111111111"
mkdir -p "$cache" "$snapshot_root"
take_snapshot "$3" "$3/grizzle.ipkg"
grep -qF 'engineIdentity = "'"$4"'"' "$snap/src/Grizzle/Compile/EngineIdentity.idr"
fake_ss="$2/fake.ss"
printf '(define x "%s")\n' "$4" > "$fake_ss"
write_engine_stamp "$snap" "$fake_ss" "$build_id" "$2"
grep -qF "engine_identity=$4" "$fake_ss.stamp"
rm -rf "$snap"`,
					"_",
					checkoutRoot,
					plumbingWork,
					compilerCopy,
					engineIdX
				],
				checkoutRoot,
				{}
			)
			assert.equal(
				snapProbe.status,
				0,
				`snapshot.sh take_snapshot + write_engine_stamp must stamp exact engine identity: ${Arr.join(snapProbe.lines, "; ")}`
			)

			const libProbeDir = `${plumbingWork}/lib-probe`
			yield* fs.makeDirectory(libProbeDir, { recursive: true })
			const libProbe = yield* runShell(
				"bash",
				[
					"-euo",
					"pipefail",
					"-c",
					`source "$1/compiler/test/lib.sh"
out_build="$2/out-build"
eid="$4"
build_snapshot() {
	snap=$(mktemp -d "$snapshot_root/stub.XXXXXX")
	cp "$3" "$snap/grizzle.ipkg"
	cp -a "$2/src" "$snap/src"
	cp -a "$2/tools" "$snap/tools"
	mkdir -p "$snap/build/exec/grizzle-compile_app" "$snap/build/ttc"
	cat <<'STUB' > "$snap/build/exec/grizzle-compile"
#!/bin/sh
cat >/dev/null
printf '%s\n' '{"answer":{"code":"GZ0001","kind":"unreadable","message":"x","path":"$"},"format":"grizzle.engine.answer","version":2}'
STUB
	chmod 0755 "$snap/build/exec/grizzle-compile"
	printf '(define x "%s")\n' "$eid" > "$snap/build/exec/grizzle-compile_app/grizzle-compile.ss"
}
publish() { :; }
give_back() {
	[ -n "$snap" ] || return 0
	if [ -d "$snap/build" ]; then
		rm -rf "$out_build"
		mv -T "$snap/build" "$out_build"
	fi
	rm -rf "$snap"
	snap=
}
build_engine`,
					"_",
					checkoutRoot,
					libProbeDir,
					compilerCopy,
					engineIdX
				],
				checkoutRoot,
				{}
			)
			assert.equal(
				libProbe.status,
				0,
				`lib.sh build_engine must invoke write_engine_stamp: ${Arr.join(libProbe.lines, "; ")}`
			)
			const libProbeId = yield* builtEngineIdentity(`${libProbeDir}/out-build/exec/grizzle-compile`)
			assert.equal(
				libProbeId.kind,
				"known",
				"lib.sh build_engine must write grizzle-compile.ss.stamp carrying engine_identity"
			)
			if (libProbeId.kind === "known") {
				assert.equal(libProbeId.identity, engineIdX)
			}

			const path = yield* Path.Path
			const buildRoot = yield* compilerBuildRoot(fs, path, checkoutRoot)
			const badPackDir = `${plumbingWork}/bad-pack`
			yield* fs.makeDirectory(badPackDir, { recursive: true })
			const realStampText = yield* fs.readFileString(
				`${buildRoot}/compiler/build/exec/grizzle-compile_app/grizzle-compile.ss.stamp`
			)
			const badIdentitySs = `${badPackDir}/bad-eid.ss`
			yield* fs.copyFile(
				`${buildRoot}/compiler/build/exec/grizzle-compile_app/grizzle-compile.ss`,
				badIdentitySs
			)
			yield* fs.writeFileString(
				`${badIdentitySs}.stamp`,
				Str.replace(
					`engine_identity=${engineIdX}`,
					`engine_identity=${Str.repeat(64)("0")}`
				)(realStampText)
			)
			const badEidPack = yield* runShell(
				"bash",
				[
					`${checkoutRoot}/compiler/test/pack-standalone.sh`,
					"--allow-dirty",
					"--no-rebuild",
					"--build-only",
					"--source-ss",
					badIdentitySs,
					`${badPackDir}/out-eid`
				],
				checkoutRoot,
				{}
			)
			assert.notEqual(
				badEidPack.status,
				0,
				`pack-standalone.sh must refuse stale engine_identity in .ss.stamp: ${Arr.join(badEidPack.lines, "; ")}`
			)
			assert.ok(
				Arr.some(badEidPack.lines, Str.includes("expected engine_identity")),
				`pack-standalone.sh must report expected engine_identity: ${Arr.join(badEidPack.lines, "; ")}`
			)

			const unbakedSs = `${badPackDir}/unbaked.ss`
			yield* fs.writeFileString(
				unbakedSs,
				'(load-shared-object "libidris2_support.so")\n(display "no-eid")\n'
			)
			const unbakedStampRes = yield* runShell(
				"bash",
				[
					"-euo",
					"pipefail",
					"-c",
					`source "$1/compiler/test/snapshot.sh"
idris_libdir=$("$1/compiler/test/idris2.sh" --libdir)
tc=$(dirname "$(dirname "$idris_libdir")")
bid=$(toolchain_build_id "$tc")
write_engine_stamp "$1/compiler" "$2" "$bid" "$1"`,
					"_",
					checkoutRoot,
					unbakedSs
				],
				checkoutRoot,
				{}
			)
			assert.equal(unbakedStampRes.status, 0, Arr.join(unbakedStampRes.lines, "; "))
			const unbakedPack = yield* runShell(
				"bash",
				[
					`${checkoutRoot}/compiler/test/pack-standalone.sh`,
					"--allow-dirty",
					"--no-rebuild",
					"--build-only",
					"--source-ss",
					unbakedSs,
					`${badPackDir}/out-unbaked`
				],
				checkoutRoot,
				{}
			)
			assert.notEqual(
				unbakedPack.status,
				0,
				`pack-standalone.sh must refuse .ss lacking baked engine_identity literal: ${Arr.join(unbakedPack.lines, "; ")}`
			)
			assert.ok(
				Arr.some(unbakedPack.lines, Str.includes("does not carry baked engine_identity")),
				`pack-standalone.sh must report missing baked engine_identity: ${Arr.join(unbakedPack.lines, "; ")}`
			)
		})
	)

const scenarios = [
	"single-login-lifecycle",
	"multi-login-and-stale-artifacts",
	"multi-installation-bundle",
	"diamond-imports",
	"vector-import-unread",
	"vector-import-read-by-program",
	"mcp-door-and-publications",
	"two-history-divergence"
] as const

type Scenario = (typeof scenarios)[number]

/**
 * `grizzle ready <config>` proves database contract readiness read-only (zero leases, zero write locks) across
 * single-login lifecycles, multi-login contract_member drift and `A-pf1` stale artifacts, multi-installation bundles,
 * diamond cross-installation imports, imported vector columns (unread and program-read), MCP doors, publications
 * files, and two-history divergence on PostgreSQL 19 with the real compiler.
 */
export const deployPreflightProvesDatabaseAcceptsBuildContractOnPg19 = property.exhaust(
	finite<Scenario>((source) => source.draw(element(scenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...scenarios] satisfies ReadonlyArray<Reached<Scenario>>,
		check:
			({ db, checkout }, c: Case<Scenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const dropAll = Effect.all(
							[
								Effect.ignore(dropRoles(clone.member, clone.name, root)),
								Effect.ignore(dropRoles(clone.member, clone.name, multiRoot)),
								Effect.ignore(dropRoles(clone.member, clone.name, bundA)),
								Effect.ignore(dropRoles(clone.member, clone.name, bundB)),
								Effect.ignore(dropRoles(clone.member, clone.name, bundC)),
								Effect.ignore(dropRoles(clone.member, clone.name, diaA)),
								Effect.ignore(dropRoles(clone.member, clone.name, diaB)),
								Effect.ignore(dropRoles(clone.member, clone.name, diaC)),
								Effect.ignore(dropRoles(clone.member, clone.name, diaD)),
								Effect.ignore(dropRoles(clone.member, clone.name, vecPub)),
								Effect.ignore(dropRoles(clone.member, clone.name, vecUnread)),
								Effect.ignore(dropRoles(clone.member, clone.name, vecPubRead)),
								Effect.ignore(dropRoles(clone.member, clone.name, vecRead)),
								Effect.ignore(dropRoles(clone.member, clone.name, mcpPub)),
								Effect.ignore(dropRoles(clone.member, clone.name, mcpCons)),
								Effect.ignore(dropRoles(clone.member, clone.name, histSum)),
								Effect.ignore(dropRoles(clone.member, clone.name, histIdx))
							],
							{ discard: true }
						)
						yield* dropAll
						const body = (() => {
							switch (scenario) {
								case "single-login-lifecycle":
									return runSingleLoginLifecycle(checkoutRoot, clone.member, clone.name)
								case "multi-login-and-stale-artifacts":
									return runMultiLoginAndStaleArtifacts(checkoutRoot, clone.member, clone.name)
								case "multi-installation-bundle":
									return runMultiInstallationBundle(checkoutRoot, clone.member, clone.name)
								case "diamond-imports":
									return runDiamondImports(checkoutRoot, clone.member, clone.name)
								case "vector-import-unread":
									return runVectorImportUnread(checkoutRoot, clone.member, clone.name)
								case "vector-import-read-by-program":
									return runVectorImportReadByProgram(checkoutRoot, clone.member, clone.name)
								case "mcp-door-and-publications":
									return runMcpDoorAndPublications(checkoutRoot, clone.member, clone.name)
								case "two-history-divergence":
									return runTwoHistoryDivergence(checkoutRoot, clone.member, clone.name)
							}
						})()
						yield* body.pipe(Effect.ensuring(dropAll))
					})
				),
		oracle: {
			kind: "specification",
			name: "Migrate.AdminFunctions.acceptedWhileReady and packages/cli/src/ready.ts deploy pre-flight contract"
		},
		box: "single-login lifecycle, multi-login drift + stale artifacts, 3-installation bundle, diamond imports, unread and program-read vector imports, MCP door + publications, and two-history divergence on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\t\tconst [state = "", , , activeFolder = ""] = instOutcome.answer.rows[0] ?? []',
				replacement: '\t\t\tconst state = "ready"\n\t\t\tconst activeFolder = ""',
				why: "Ignoring live installation.state from PostgreSQL accepts a migrating or fenced database."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\tif (!Arr.contains(acceptedContracts, loaded.buildContract)) {",
				replacement: "\t\t\tif (false) {",
				why: "Skipping accepted_contract membership check accepts an unmigrated or retired database."
			}
		]
	}
)

const packIdentityScenarios = [
	"packed-skew-and-no-compiler-deploy",
	"build-and-pack-identity-plumbing"
] as const

type PackIdentityScenario = (typeof packIdentityScenarios)[number]

/**
 * End-to-end proof of the real `pack-standalone.sh` -> `pack-engine.ts` engine-identity chain, tree-X/tree-Y skew,
 * Finding 3/4/6 diagnostics, no-`compiler/` and `--prod` absent-engine deploys on PostgreSQL 19, and `snapshot.sh` /
 * `lib.sh` / `pack-standalone.sh` provenance plumbing.
 */
export const packedEngineIdentitySkewAndNoCompilerDeploy = property.exhaust(
	finite<PackIdentityScenario>((source) => source.draw(element(packIdentityScenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir, packed: packedEngineNeed },
		situations: [...packIdentityScenarios] satisfies ReadonlyArray<Reached<PackIdentityScenario>>,
		check:
			({ db, checkout, packed }, c: Case<PackIdentityScenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const packedFixture = yield* packed
						if (scenario === "build-and-pack-identity-plumbing") {
							yield* runBuildAndPackIdentityPlumbing(checkoutRoot, packedFixture)
							return
						}
						const clone = yield* db
						const drop = Effect.ignore(dropRoles(clone.member, clone.name, skewRoot))
						yield* drop
						yield* runPackedSkewAndNoCompilerDeploy(
							checkoutRoot,
							packedFixture,
							clone.member,
							clone.name
						).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "compiler/test/snapshot.sh, compiler/test/lib.sh, compiler/test/pack-standalone.sh, scripts/dev/pack-engine.ts, and packages/cli/src/{engine,generate,ready}.ts single-source engine identity"
		},
		box: "real pack-standalone.sh/pack-engine.ts engine-identity skew, non-converging manifest refusal, v1 older-pack refusal, no-compiler/--prod deploys on PG19, and snapshot.sh/lib.sh/pack-standalone.sh identity plumbing (2 cases)",
		kept: [],
		kills: [
			{
				file: "compiler/test/snapshot.sh",
				original:
					'\tif [ "$name" = grizzle.ipkg ] && [ -f "$snap/src/Grizzle/Compile/EngineIdentity.idr" ]; then',
				replacement: "\tif false; then",
				why: "Disabling EngineIdentity.idr stamping in take_snapshot leaves engineIdentity at its placeholder."
			},
			{
				file: "compiler/test/snapshot.sh",
				original: "\t\tprintf 'engine_identity=%s\\n' \"$eid\"",
				replacement: "\t\ttrue",
				why: "Omitting engine_identity from write_engine_stamp drops compiler identity provenance from .ss.stamp."
			},
			{
				file: "compiler/test/lib.sh",
				original:
					'\twrite_engine_stamp "$snap" "$snap/build/exec/grizzle-compile_app/grizzle-compile.ss" "$build_id" "$repo"',
				replacement: "\ttrue",
				why: "Removing write_engine_stamp from build_engine leaves unpacked engine builds without identity stamps."
			},
			{
				file: "compiler/test/pack-standalone.sh",
				original: '\tif [[ "$s_eid" != "$expected_eid" ]]; then',
				replacement: "\tif false; then",
				why: "Removing engine_identity verification in verify_ss_provenance packs a binary from a stale stamp."
			},
			{
				file: "compiler/test/pack-standalone.sh",
				original:
					'if ! grep -qF "\\"$verified_engine_identity\\"" "$work/build/grizzle-compile.orig.ss"; then',
				replacement: "if false; then",
				why: "Removing the baked engine_identity grep lets pack-standalone.sh pack Scheme output lacking the stamped identity."
			},
			{
				file: "compiler/test/pack-standalone.sh",
				original:
					'node --disable-proto=delete --disable-sigusr1 "$pack_repo/scripts/dev/pack-engine.ts" "$target" "$out" grizzle-compile "$verified_engine_identity"',
				replacement:
					'node --disable-proto=delete --disable-sigusr1 "$pack_repo/scripts/dev/pack-engine.ts" "$target" "$out" grizzle-compile "0000000000000000000000000000000000000000000000000000000000000000"',
				why: "Passing a placeholder identity instead of verified_engine_identity to pack-engine.ts breaks manifest identity."
			},
			{
				file: "scripts/dev/pack-engine.ts",
				original:
					'\tconst manifest = manifestText({\n\t\tformat: "grizzle.engine.manifest",\n\t\tversion: 2,\n\t\ttarget,\n\t\tentry,\n\t\tdigest,\n\t\tidentity\n\t})',
				replacement:
					'\tconst manifest = manifestText({\n\t\tformat: "grizzle.engine.manifest",\n\t\tversion: 2,\n\t\ttarget,\n\t\tentry,\n\t\tdigest: artifactDigest(target, entry, Str.repeat(64)("0"), files),\n\t\tidentity: Str.repeat(64)("0")\n\t})',
				why: "Writing a placeholder identity in pack-engine.ts disconnects engine.json from the compiled engine identity."
			}
		]
	}
)
