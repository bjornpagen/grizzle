/**
 * Open-window access retention (`KPolicy`, `KGrant`, `KMembership`, `KRole`) during expand-only migrations and
 * clean teardown on `--contract`, verified end-to-end on live PostgreSQL 19:
 *
 * - `v1` installs `Vault.Secret` (separate schema `Vault`), `Work.Entry`, `Work.Log`, always-on principal `seeder`,
 *   principal `worker` (`writeEntryV1` reading `Vault.Secret` inline to populate `Work.Entry`, plus `readSecretV1`),
 *   and principal `retired_reader` (reading and writing `Work.Log`) on login `worker_app`.
 * - `v2` (without `--contract`, `WindowAdjacent`) replaces `worker`'s programs with `writeLogV2` / `readLogV2`
 *   touching ONLY `Work.Log` (dropping `Vault.Secret` and `Work.Entry` policies, column SELECT/INSERT grants, and
 *   `USAGE ON SCHEMA "Vault"` for `worker`), and removes principal `retired_reader` completely.
 *   - Generated SQL must emit ZERO `DROP POLICY`, ZERO `REVOKE SELECT/INSERT/UPDATE/DELETE/USAGE`, ZERO membership
 *     `REVOKE`, ZERO `DROP FUNCTION`, and ZERO `DROP ROLE`.
 *   - Redrafting `v2` without `--contract` must be `unchanged`.
 *   - After applying `v2` on live PG19, BOTH the saved `v1` client (`writeEntryV1` reading `Vault.Secret` into
 *     `Work.Entry`, `readSecretV1`, and `retired_reader`'s `writeRetiredV1`/`readRetiredV1`) AND the new `v2` client
 *     (`writeLogV2`/`readLogV2`) MUST succeed with zero `42501` and zero silent RLS row-hiding.
 * - `v3` (without `--contract`, `WindowRetained`) adds `readLogByIdV3`: still ZERO drops/revokes, and `v1` client
 *   still executes cleanly on live PG19.
 * - `v4` (`--contract`, closing window to `WindowAlone AloneSame`) MUST drop `v1`'s retired `w__*` functions,
 *   drop obsolete policies on `Vault.Secret` and `Work.Entry`, revoke obsolete `SELECT`/`USAGE`/membership grants,
 *   and drop retired `retired_reader` roles, verified against `pg_catalog` while `v3` continues working on PG19.
 *
 * Oracle: `Migrate.Draft.nextObjects` (`keptRolesOf`, `keptAccessOf`), `Migrate.Verified`, and PostgreSQL 19
 * `pg_policies` / `has_column_privilege` / `has_schema_privilege` / `pg_roles` / `pg_proc` catalogs.
 */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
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
	name: "migrate-retain-window-access",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "RetWinAcc"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["retwin.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

type SchemaVersion = "v1" | "v2" | "v3"

const schemaText = (
	version: SchemaVersion
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Secret = g.relation("Secret", { id: g.int4, tag: g.str.bytes(32) }, (s) => [s.id])
export const Vault = g.schema("Vault", [Secret], [])

export const Entry = g.relation(
	"Entry",
	{ id: g.int4, secretId: g.int4, note: g.str.bytes(64) },
	(e) => [e.id]
)
export const Log = g.relation("Log", { id: g.int4, note: g.str.bytes(64) }, (l) => [l.id])
export const Work = g.layer("Work", [Vault], [Entry, Log], [])

export const ${root} = g.layer("${root}", [Vault, Work], [], [])

export const seedSecrets = g.updateProgram(
	"seedSecrets",
	${root},
	g.call,
	g.transition(${root}).params({ rows: g.tuplesOf(Secret) }).changes((u, p) => [u.insert(Secret, p.rows)]),
	[],
	[],
	() => []
)

${
	version === "v1"
		? `export const readSecretV1 = g
	.query("readSecretV1", ${root})
	.params({ id: g.int4 })
	.rule((r, p) => {
		const { s } = r.vars({ s: Secret })
		return r.atom(Secret, { id: p.id, tag: s.tag }).project({ id: p.id, tag: s.tag })
	})

export const writeEntryV1 = g.updateProgram(
	"writeEntryV1",
	${root},
	g.call,
	g.transition(${root}).params({ id: g.int4, secretId: g.int4 }).changes((u, p) => [
		u.insert(Entry, (r) => {
			const { s } = r.vars({ s: Secret })
			return r
				.atom(Secret, { id: p.secretId, tag: s.tag })
				.project({ id: p.id, secretId: p.secretId, note: s.tag })
		})
	]),
	[],
	[],
	() => []
)

export const readRetiredV1 = g
	.query("readRetiredV1", ${root})
	.params({ id: g.int4 })
	.rule((r, p) => {
		const { l } = r.vars({ l: Log })
		return r.atom(Log, { id: p.id, note: l.note }).project({ id: p.id, note: l.note })
	})

export const writeRetiredV1 = g.updateProgram(
	"writeRetiredV1",
	${root},
	g.call,
	g.transition(${root}).params({ rows: g.tuplesOf(Log) }).changes((u, p) => [u.insert(Log, p.rows)]),
	[],
	[],
	() => []
)`
		: `export const readLogV2 = g
	.query("readLogV2", ${root})
	.params({ id: g.int4 })
	.rule((r, p) => {
		const { l } = r.vars({ l: Log })
		return r.atom(Log, { id: p.id, note: l.note }).project({ id: p.id, note: l.note })
	})

export const writeLogV2 = g.updateProgram(
	"writeLogV2",
	${root},
	g.call,
	g.transition(${root}).params({ rows: g.tuplesOf(Log) }).changes((u, p) => [u.insert(Log, p.rows)]),
	[],
	[],
	() => []
)`
}

${
	version === "v3"
		? `export const readLogByNoteV3 = g
	.query("readLogByNoteV3", ${root})
	.params({ note: g.str.bytes(64) })
	.rule((r, p) => {
		const { l } = r.vars({ l: Log })
		return r.atom(Log, { id: l.id, note: p.note }).project({ id: l.id, note: p.note })
	})`
		: ""
}

export const seeder = g.principal(
	"seeder",
	${root},
	[],
	[],
	[seedSecrets],
	[],
	[],
	[g.policy(Secret, g.allTuples)],
	[],
	[]
)

${
	version === "v1"
		? `export const worker = g.principal(
	"worker",
	${root},
	[],
	[readSecretV1],
	[writeEntryV1],
	[],
	[],
	[g.policy(Secret, g.allTuples), g.policy(Entry, g.allTuples)],
	[],
	[]
)

export const retired_reader = g.principal(
	"retired_reader",
	${root},
	[],
	[readRetiredV1],
	[writeRetiredV1],
	[],
	[],
	[g.policy(Log, g.allTuples)],
	[],
	[]
)

export const worker_app = g.loginRole("worker_app", ${root}, [seeder, worker, retired_reader], 4, 10_000)`
		: `export const worker = g.principal(
	"worker",
	${root},
	[],
	[${version === "v3" ? "readLogV2, readLogByNoteV3" : "readLogV2"}],
	[writeLogV2],
	[],
	[],
	[g.policy(Log, g.allTuples)],
	[],
	[]
)

export const worker_app = g.loginRole("worker_app", ${root}, [seeder, worker], 4, 10_000)`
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

const assertZeroExpandDrops = (label: string, sql: string): void => {
	assert.ok(!Str.includes("DROP POLICY")(sql), `${label}: must emit zero DROP POLICY:\n${sql}`)
	assert.ok(!Str.includes("DROP FUNCTION")(sql), `${label}: must emit zero DROP FUNCTION:\n${sql}`)
	assert.ok(!Str.includes("DROP ROLE")(sql), `${label}: must emit zero DROP ROLE:\n${sql}`)
	assert.ok(!Str.includes("REVOKE SELECT")(sql), `${label}: must emit zero REVOKE SELECT:\n${sql}`)
	assert.ok(!Str.includes("REVOKE INSERT")(sql), `${label}: must emit zero REVOKE INSERT:\n${sql}`)
	assert.ok(!Str.includes("REVOKE UPDATE")(sql), `${label}: must emit zero REVOKE UPDATE:\n${sql}`)
	assert.ok(!Str.includes("REVOKE DELETE")(sql), `${label}: must emit zero REVOKE DELETE:\n${sql}`)
	assert.ok(!Str.includes("REVOKE USAGE")(sql), `${label}: must emit zero REVOKE USAGE:\n${sql}`)
	assert.ok(
		!Str.includes(`REVOKE "r__${root}__`)(sql),
		`${label}: must emit zero membership REVOKE:\n${sql}`
	)
}

const seedAndRunV1Client = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./retwin.v1.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.worker_app, deploymentId: "retwin-v1", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const seeder = G.principal(T.worker_app.roles.seeder, {})`,
		`const worker = G.principal(T.worker_app.roles.worker, {})`,
		`const retired = G.principal(T.worker_app.roles.retired_reader, {})`,
		`must("seedSecrets", await call(G.write(T.seedSecrets, { rows: [{ id: 1, tag: "alpha-secret" }, { id: 2, tag: "beta-secret" }, { id: 3, tag: "gamma-secret" }] }, seeder)))`,
		`must("writeEntryV1", await call(G.write(T.writeEntryV1, { id: 10, secretId: 1 }, worker)))`,
		`const secret1 = must("readSecretV1", await call(G.read(T.readSecretV1, { id: 1 }, worker)))`,
		`must("writeRetiredV1", await call(G.write(T.writeRetiredV1, { rows: [{ id: 100, note: "v1-init" }] }, retired)))`,
		`const log100 = must("readRetiredV1", await call(G.read(T.readRetiredV1, { id: 100 }, retired)))`,
		`console.log(JSON.stringify({ secret1, log100 }))`
	],
	"\n"
)

const runBothV1AndV2Client = (
	entryId: number,
	secretId: number,
	retiredLogId: number,
	v2LogId: number,
	deploymentTag: string
) =>
	Arr.join(
		[
			`import { Effect, Logger } from "effect"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as V1 from "./retwin.v1.g.js"`,
			`import * as V2 from "./retwin.schema.g.js"`,
			`const mkLayer = (login, deploymentId) => G.NodeDb.layer({ login, deploymentId, reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
			`const call = (layer, op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
			`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
			`const l1 = mkLayer(V1.worker_app, "retwin-v1")`,
			`const l2 = mkLayer(V2.worker_app, ${JSON.stringify(deploymentTag)})`,
			`const w1 = G.principal(V1.worker_app.roles.worker, {})`,
			`const r1 = G.principal(V1.worker_app.roles.retired_reader, {})`,
			`const w2 = G.principal(V2.worker_app.roles.worker, {})`,
			`must("v1.writeEntryV1", await call(l1, G.write(V1.writeEntryV1, { id: ${String(entryId)}, secretId: ${String(secretId)} }, w1)))`,
			`const secretRow = must("v1.readSecretV1", await call(l1, G.read(V1.readSecretV1, { id: ${String(secretId)} }, w1)))`,
			`must("v1.writeRetiredV1", await call(l1, G.write(V1.writeRetiredV1, { rows: [{ id: ${String(retiredLogId)}, note: "v1-still-live" }] }, r1)))`,
			`const retiredRow = must("v1.readRetiredV1", await call(l1, G.read(V1.readRetiredV1, { id: ${String(retiredLogId)} }, r1)))`,
			`must("v2.writeLogV2", await call(l2, G.write(V2.writeLogV2, { rows: [{ id: ${String(v2LogId)}, note: "new-gen" }] }, w2)))`,
			`const v2Row = must("v2.readLogV2", await call(l2, G.read(V2.readLogV2, { id: ${String(v2LogId)} }, w2)))`,
			`console.log(JSON.stringify({ secretRow, retiredRow, v2Row }))`
		],
		"\n"
	)

const runPostContractV3Client = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as V3 from "./retwin.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: V3.worker_app, deploymentId: "retwin-v3", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const w = G.principal(V3.worker_app.roles.worker, {})`,
		`must("v3.writeLogV2", await call(G.write(V3.writeLogV2, { rows: [{ id: 300, note: "post-contract" }] }, w)))`,
		`const byId = must("v3.readLogV2", await call(G.read(V3.readLogV2, { id: 300 }, w)))`,
		`const byNote = must("v3.readLogByNoteV3", await call(G.read(V3.readLogByNoteV3, { note: "post-contract" }, w)))`,
		`console.log(JSON.stringify({ byId, byNote }))`
	],
	"\n"
)

const runLifecycle = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-retwin-acc-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})

			yield* fs.writeFileString(`${dir}/retwin.schema.ts`, schemaText("v1"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* fs.copyFile(`${dir}/retwin.schema.g.js`, `${dir}/retwin.v1.g.js`)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const v1Init = yield* node(dir, seedAndRunV1Client, [], memberPg, database, asSuperuser)
			assert.equal(v1Init.status, 0, `v1 init runtime: ${Arr.join(v1Init.lines, "; ")}`)
			const entriesAfterV1 = yield* rows(
				memberPg,
				database,
				`SELECT "id" || '|' || "secretId" || '|' || "note" FROM "Work"."Entry" ORDER BY "id"`
			)
			assert.deepEqual(
				entriesAfterV1,
				["10|1|alpha-secret"],
				"v1 writeEntryV1 reads Vault.Secret and inserts into Work.Entry"
			)

			yield* fs.writeFileString(`${dir}/retwin.schema.ts`, schemaText("v2"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "expand_v2"])
			yield* ok(["generate", "grizzle.config.ts"])
			const v2Sql = yield* readFolderSql(`${dir}/migrations/${root}/2_expand_v2`)
			assertZeroExpandDrops("2_expand_v2 (WindowAdjacent)", v2Sql)

			const noop = yield* ok(["migrate", "new", "grizzle.config.ts", "noop"])
			assert.deepEqual(
				noop.lines,
				[],
				`redrafting open window without --contract prints no new folder: ${Arr.join(noop.lines, "; ")}`
			)
			unorderedEqual(
				yield* fs.readDirectory(`${dir}/migrations/${root}`),
				["1_init", "2_expand_v2"],
				"redrafting open window without --contract writes zero folders"
			)

			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const bothV2 = yield* node(
				dir,
				runBothV1AndV2Client(20, 2, 101, 200, "retwin-v2"),
				[],
				memberPg,
				database,
				asSuperuser
			)
			assert.equal(
				bothV2.status,
				0,
				`v1 + v2 concurrent execution after expand_v2: ${Arr.join(bothV2.lines, "; ")}`
			)
			const entriesAfterV2 = yield* rows(
				memberPg,
				database,
				`SELECT "id" || '|' || "secretId" || '|' || "note" FROM "Work"."Entry" ORDER BY "id"`
			)
			assert.deepEqual(
				entriesAfterV2,
				["10|1|alpha-secret", "20|2|beta-secret"],
				"retained v1 writeEntryV1 actually sees Vault.Secret under RLS and inserts (20, 2, beta-secret) into Work.Entry"
			)

			yield* fs.writeFileString(`${dir}/retwin.schema.ts`, schemaText("v3"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "expand_v3"])
			yield* ok(["generate", "grizzle.config.ts"])
			const v3Sql = yield* readFolderSql(`${dir}/migrations/${root}/3_expand_v3`)
			assertZeroExpandDrops("3_expand_v3 (WindowRetained)", v3Sql)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const bothV3 = yield* node(
				dir,
				runBothV1AndV2Client(30, 3, 102, 201, "retwin-v3"),
				[],
				memberPg,
				database,
				asSuperuser
			)
			assert.equal(
				bothV3.status,
				0,
				`v1 + v3 concurrent execution after expand_v3: ${Arr.join(bothV3.lines, "; ")}`
			)
			const entriesAfterV3 = yield* rows(
				memberPg,
				database,
				`SELECT "id" || '|' || "secretId" || '|' || "note" FROM "Work"."Entry" ORDER BY "id"`
			)
			assert.deepEqual(
				entriesAfterV3,
				["10|1|alpha-secret", "20|2|beta-secret", "30|3|gamma-secret"],
				"retained v1 writeEntryV1 still succeeds across WindowRetained multi-predecessor window"
			)

			yield* ok(["migrate", "new", "grizzle.config.ts", "contract_v4", "--contract"])
			const v4Sql = yield* readFolderSql(`${dir}/migrations/${root}/4_contract_v4`)
			assert.ok(
				Str.includes("DROP FUNCTION")(v4Sql),
				`4_contract_v4 must drop retired v1 functions:\n${v4Sql}`
			)
			assert.ok(
				Str.includes(`DROP POLICY "worker__writer_select__policy" ON "Vault"."Secret"`)(v4Sql),
				`4_contract_v4 must drop obsolete Secret writer policy:\n${v4Sql}`
			)
			assert.ok(
				Str.includes(`DROP POLICY "worker__select__policy" ON "Vault"."Secret"`)(v4Sql),
				`4_contract_v4 must drop obsolete Secret reader policy:\n${v4Sql}`
			)
			assert.ok(
				Str.includes(`DROP POLICY "worker__insert__policy" ON "Work"."Entry"`)(v4Sql),
				`4_contract_v4 must drop obsolete Entry insert policy:\n${v4Sql}`
			)
			assert.ok(
				Str.includes(`REVOKE SELECT ("tag") ON TABLE "Vault"."Secret" FROM "w__${root}__worker"`)(
					v4Sql
				),
				`4_contract_v4 must revoke obsolete Vault.Secret SELECT from worker writer:\n${v4Sql}`
			)
			assert.ok(
				Str.includes(`REVOKE USAGE ON SCHEMA "Vault" FROM "w__${root}__worker"`)(v4Sql),
				`4_contract_v4 must revoke obsolete Vault USAGE from worker writer:\n${v4Sql}`
			)
			assert.ok(
				Str.includes(`REVOKE "r__${root}__retired_reader" FROM "l__${root}__worker_app"`)(v4Sql),
				`4_contract_v4 must revoke retired_reader membership:\n${v4Sql}`
			)
			assert.ok(
				Str.includes(`DROP ROLE "r__${root}__retired_reader"`)(v4Sql) &&
					Str.includes(`DROP ROLE "w__${root}__retired_reader"`)(v4Sql),
				`4_contract_v4 must drop retired_reader roles:\n${v4Sql}`
			)

			yield* rows(
				memberPg,
				database,
				`DELETE FROM ${internals}.binding_lease WHERE deployment IN ('retwin-v1', 'retwin-v2')`
			)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const leftoverPolicies = yield* rows(
				memberPg,
				database,
				`SELECT policyname
				 FROM pg_catalog.pg_policies
				 WHERE schemaname = 'Vault' AND tablename = 'Secret' AND policyname LIKE '%worker%'`
			)
			assert.deepEqual(
				leftoverPolicies,
				[],
				"after --contract, Vault.Secret has zero worker policies in pg_policies"
			)

			const leftoverPrivs = yield* rows(
				memberPg,
				database,
				`SELECT has_column_privilege('w__${root}__worker', '"Vault"."Secret"', 'tag', 'SELECT')::text
				        || '|' || has_schema_privilege('w__${root}__worker', 'Vault', 'USAGE')::text
				        || '|' || has_column_privilege('r__${root}__worker', '"Vault"."Secret"', 'tag', 'SELECT')::text`
			)
			assert.deepEqual(
				leftoverPrivs,
				["false|false|false"],
				"after --contract, worker writer and reader hold zero privilege on Vault.Secret or Vault schema"
			)

			const leftoverRoles = yield* rows(
				memberPg,
				database,
				`SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE '%${root}__retired_reader%'`
			)
			assert.deepEqual(leftoverRoles, [], "after --contract, retired_reader roles are dropped")

			const postContract = yield* node(
				dir,
				runPostContractV3Client,
				[],
				memberPg,
				database,
				asSuperuser
			)
			assert.equal(
				postContract.status,
				0,
				`post-contract v3 client runtime: ${Arr.join(postContract.lines, "; ")}`
			)
			assert.ok(
				Arr.some(postContract.lines, Str.includes('"post-contract"')),
				`post-contract v3 read/write returns inserted row: ${Arr.join(postContract.lines, "; ")}`
			)
		})
	)

/**
 * Live PostgreSQL 19 end-to-end verification of open-window access retention (`v1 -> v2 (WindowAdjacent) ->
 * v3 (WindowRetained) -> v4 (--contract)`): retained predecessor `w__*` functions, read queries, and removed
 * principals retain their policies, grants, memberships and roles across expand-only migrations and execute
 * without `42501` or silent RLS row-hiding beside the new generation, then drop cleanly on `--contract`.
 */
export const openWindowRetainsPredecessorAccessThenContractsCleanly = property.exhaust(
	finite(() => "v1-v2-adjacent-v3-retained-v4-contract-pg19"),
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
			name: "Migrate.Draft open-window retention of KPolicy, KGrant, KMembership and KRole on live PostgreSQL 19"
		},
		box: "v1 -> v2 (expand, drop Vault.Secret/Work.Entry access + retired_reader) -> v3 (retained expand) -> v4 (--contract) on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
