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

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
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
						(l) => Str.includes("GZ0939")(l) && Str.includes("audit_app")(l)
					),
				`stale extra login role export in app.schema.g.js must fail ready GZ0939 even while v1 is accepted in DB: ${String(staleExtraLogin.status)} ${Arr.join(staleExtraLogin.lines, "; ")}`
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
						(l) => Str.includes("GZ0939")(l) && Str.includes("3_worker_extra_read/snapshot.json")(l)
					),
				`stale .schema.g.js contract disagreeing with head snapshot must fail ready GZ0939 even while v2 is accepted in DB: ${String(staleAgainstSnapshot.status)} ${Arr.join(staleAgainstSnapshot.lines, "; ")}`
			)

			yield* copyBuildSnapshot(fs, dirV3, dirStaleManifest, checkoutRoot)
			const manifestText = yield* fs.readFileString(`${dirStaleManifest}/grizzle.generated.json`)
			yield* fs.writeFileString(
				`${dirStaleManifest}/grizzle.generated.json`,
				Str.replace('"app.schema.g.js"', '"app.schema.g.js","stale.schema.g.js"')(manifestText)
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
		})
	)

const scenarios = [
	"single-login-lifecycle",
	"multi-login-and-stale-artifacts",
	"multi-installation-bundle"
] as const

type Scenario = (typeof scenarios)[number]

/**
 * `grizzle ready <config>` proves database contract readiness read-only (zero leases, zero write locks) across
 * single-login lifecycles, multi-login contract_member drift and `A-pf1` stale artifacts, and multi-installation
 * bundles on PostgreSQL 19.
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
								Effect.ignore(dropRoles(clone.member, clone.name, bundC))
							],
							{ discard: true }
						)
						yield* dropAll
						const body =
							scenario === "single-login-lifecycle"
								? runSingleLoginLifecycle(checkoutRoot, clone.member, clone.name)
								: scenario === "multi-login-and-stale-artifacts"
									? runMultiLoginAndStaleArtifacts(checkoutRoot, clone.member, clone.name)
									: runMultiInstallationBundle(checkoutRoot, clone.member, clone.name)
						yield* body.pipe(Effect.ensuring(dropAll))
					})
				),
		oracle: {
			kind: "specification",
			name: "Migrate.AdminFunctions.acceptedWhileReady and packages/cli/src/ready.ts deploy pre-flight contract"
		},
		box: "single-login lifecycle, multi-login drift + A-pf1 stale artifacts, and 3-installation bundle pre-flight on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
