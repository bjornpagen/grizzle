/**
 * Content-addressed function caller hashing (`MaintainSource` `w__*`, `JudgeFn` `j__*`, `RankFunction` `rf__*`)
 * across open-window migrations and `--contract` teardown on live PostgreSQL 19 (Blocker #4):
 *
 * - Case 1 (`MaintainSource` `w__*` — exact `Testing` `Ledger.MemberPlace` pattern):
 *   Stored derived relation `StoredView(bucket, item)` is maintained by TWO writer principals (`writerA`, `writerB`).
 *   - `v1`: BOTH `writerA` (`addMember`) and `writerB` (`addDirectNote`) call `StoredView` maintenance inline ->
 *     `MaintainSource` minted with `callers = [writerA, writerB]`.
 *   - `v2`: `writerA` switches to `addBucketMetaA` whose affected-key discovery joins `Member` (lifting `writerA` into
 *     an internals `m__*` helper!) while `writerB` stays inline -> `MaintainSource`'s inline callers shrink to
 *     `[writerB]` with the identical maintenance body!
 *   - Must NOT crash with `GZ0920` (`ContentDiffers`): mints a new content-addressed `MaintainSource` for `[writerB]`,
 *     retains `v1`'s `MaintainSource` (`[writerA, writerB]`) in the open window with ZERO `DROP FUNCTION`, runs both
 *     saved `v1` and new `v2` clients cleanly on PG19 with zero `42501` and exact stored rows, and drops `v1`'s retired
 *     `MaintainSource` on `--contract`.
 *
 * - Case 2 (Shared `JudgeFn` `j__*` caller set shrinks and grows):
 *   Commit-time denial constraint `BlockedJudgedKey` (`JudgedItem ⋈ BlockedKey`) mints a `j__*` judge.
 *   - `v1`: `writerA` and `writerB` share `addJudged` -> `j__*` callers = `[writerA, writerB]`.
 *   - `v2`: `writerA` drops `addJudged` -> `j__*` callers shrink to `[writerB]`.
 *   - `v3`: `writerC` joins `addJudged` -> `j__*` callers grow to `[writerB, writerC]`.
 *   - Must migrate cleanly with ZERO `GZ0920`, enforce `BlockedJudgedKey` (23514) and admit valid rows across saved
 *     `v1`, `v2`, and `v3` clients in the open window with zero `42501`, and drop retired `j__*` functions on
 *     `--contract`.
 *
 * - Case 3 (Positioned-page `RankFunction` `rf__*` reader set grows):
 *   Positioned page `pagedStored` over stored `StoredView` mints `RankSelect`/`RankCount` (`rf__*`) functions.
 *   - `v1`: `readerA` alone serves `pagedStored` -> `rf__*` callers = `[readerA]`.
 *   - `v2`: `readerB` joins `pagedStored` -> `rf__*` callers grow to `[readerA, readerB]`.
 *   - Must migrate cleanly with ZERO `GZ0920`, run both saved `v1` `readerA` and new `v2` `readerA`/`readerB`
 *     positioned pages cleanly on PG19 with exact ordered rows, and drop retired `v1` `rf__*` functions on `--contract`.
 *
 * - Case 4 (Blocker #5 — dense `JudgeFn` `j__*` parameter names across leading-parameter shifts):
 *   `addJudgedShifted` (served by `writerB` alone) inserts `JudgedItem` (probing `BlockedKey` via `j__*`).
 *   - `v1`: `addJudgedShifted({ rows })` binds `rows` at outer parameter `$1`.
 *   - `v2`: `addJudgedShifted({ leadTag, rows })` inserts a leading scalar `leadTag` at `$1`, shifting `rows` to `$2`.
 *   - Must migrate cleanly with ZERO `GZ0920` (no `p__1` vs `p__2` `ContentDiffers`), emit strictly dense `p__1..p__m`
 *     `proargnames` on every `j__*` function in `pg_proc`, and execute both saved `v1` and new `v2` clients on PG19.
 *
 * Oracle: direct logical union evaluation over base tables, `ORDER BY` positioned slice, `23514` constraint enforcement,
 * and PostgreSQL 19 `pg_proc` catalog inspection.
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
 * @evidence the empty template of test/pg/cli/migrate-retain-window-access.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "fn-caller-hash",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "FnCallerHash"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["fn-caller-hash.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

type SchemaVersion = "v1" | "v2" | "v3"

const schemaText = (
	version: SchemaVersion
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Member = g.relation("Member", { bucket: g.int4, item: g.int4 }, (m) => [m.bucket, m.item])
export const BucketMeta = g.relation("BucketMeta", { bucket: g.int4, code: g.int4 }, (b) => [b.bucket])
export const DirectNote = g.relation("DirectNote", { bucket: g.int4, item: g.int4 }, (d) => [d.bucket, d.item])
export const BlockedKey = g.relation("BlockedKey", { k: g.int4 }, (b) => [b.k])
export const JudgedItem = g.relation("JudgedItem", { id: g.int4, k: g.int4 }, (j) => [j.id])

export const Base = g.schema(
	"Base",
	[Member, BucketMeta, DirectNote, BlockedKey, JudgedItem],
	[
		g.denialConstraint("BlockedJudgedKey", g.hidden, (r) => {
			const { j } = r.vars({ j: JudgedItem })
			return r
				.atom(JudgedItem, { id: j.id, k: j.k })
				.atom(BlockedKey, { k: j.k })
				.project({ id: j.id })
		})
	]
)

export const StoredView = g
	.derivedRelation("StoredView", (r) => {
		const { bucket, item } = r.vars({ m: Member }).m
		const { code } = r.vars({ b: BucketMeta }).b
		return r
			.atom(Member, { bucket, item })
			.atom(BucketMeta, { bucket, code })
			.project({ bucket, item })
	})
	.rule((r) => {
		const { bucket, item } = r.vars({ d: DirectNote }).d
		return r.atom(DirectNote, { bucket, item }).project({ bucket, item })
	})

export const Views = g.layer("Views", [Base], [StoredView], [])
export const ${root} = g.layer("${root}", [Base, Views], [], [])

export const pagedStored = g
	.query("pagedStored", ${root})
	.params({ bucket: g.int4 })
	.rule((r, p) => {
		const { s } = r.vars({ s: StoredView })
		return r
			.atom(StoredView, { bucket: p.bucket, item: s.item })
			.project({ bucket: p.bucket, item: s.item })
	})
	.page((h) => [g.asc(h.item)], g.positioned)

export const seedSetup = g.updateProgram(
	"seedSetup",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ metas: g.tuplesOf(BucketMeta), blocked: g.tuplesOf(BlockedKey) })
		.changes((u, p) => [u.insert(BucketMeta, p.metas), u.insert(BlockedKey, p.blocked)]),
	[],
	[],
	() => []
)

export const addMember = g.updateProgram(
	"addMember",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ rows: g.tuplesOf(Member) })
		.changes((u, p) => [u.insert(Member, p.rows)]),
	[],
	[],
	() => []
)

${
	version === "v1"
		? ""
		: `export const addBucketMetaA = g.updateProgram(
	"addBucketMetaA",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ rows: g.tuplesOf(BucketMeta) })
		.changes((u, p) => [u.insert(BucketMeta, p.rows)]),
	[],
	[],
	() => []
)`
}

export const addDirectNote = g.updateProgram(
	"addDirectNote",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ rows: g.tuplesOf(DirectNote) })
		.changes((u, p) => [u.insert(DirectNote, p.rows)]),
	[],
	[],
	() => []
)

export const addJudged = g.updateProgram(
	"addJudged",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ rows: g.tuplesOf(JudgedItem) })
		.changes((u, p) => [u.insert(JudgedItem, p.rows)]),
	[],
	[],
	() => []
)

${
	version === "v1"
		? `export const addJudgedShifted = g.updateProgram(
	"addJudgedShifted",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ rows: g.tuplesOf(JudgedItem) })
		.changes((u, p) => [u.insert(JudgedItem, p.rows)]),
	[],
	[],
	() => []
)`
		: `export const addJudgedShifted = g.updateProgram(
	"addJudgedShifted",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ leadTag: g.int4, rows: g.tuplesOf(JudgedItem) })
		.changes((u, p) => [
			u.insert(DirectNote, (r) => r.project({ bucket: p.leadTag, item: p.leadTag })),
			u.insert(JudgedItem, p.rows)
		]),
	[],
	[],
	() => []
)`
}

export const seeder = g.principal(
	"seeder",
	${root},
	[],
	[],
	[seedSetup],
	[],
	[],
	[g.policy(BucketMeta, g.allTuples), g.policy(BlockedKey, g.allTuples)],
	[],
	[]
)

${
	version === "v1"
		? `export const writerA = g.principal(
	"writerA",
	${root},
	[],
	[],
	[addMember, addJudged],
	[],
	[],
	[g.policy(Member, g.allTuples), g.policy(JudgedItem, g.allTuples)],
	[],
	[]
)`
		: `export const writerA = g.principal(
	"writerA",
	${root},
	[],
	[],
	[addBucketMetaA],
	[],
	[],
	[g.policy(BucketMeta, g.allTuples)],
	[],
	[]
)`
}

export const writerB = g.principal(
	"writerB",
	${root},
	[],
	[],
	[addMember, addDirectNote, addJudged, addJudgedShifted],
	[],
	[],
	[
		g.policy(Member, g.allTuples),
		g.policy(DirectNote, g.allTuples),
		g.policy(JudgedItem, g.allTuples)
	],
	[],
	[]
)

${
	version === "v3"
		? `export const writerC = g.principal(
	"writerC",
	${root},
	[],
	[],
	[addJudged],
	[],
	[],
	[g.policy(JudgedItem, g.allTuples)],
	[],
	[]
)`
		: ""
}

export const readerA = g.principal(
	"readerA",
	${root},
	[],
	[pagedStored],
	[],
	[],
	[],
	[
		g.policy(Member, g.allTuples),
		g.policy(BucketMeta, g.allTuples),
		g.policy(DirectNote, g.allTuples),
		g.policy(StoredView, g.allTuples)
	],
	[],
	[]
)

${
	version === "v1"
		? `export const app = g.loginRole("app", ${root}, [seeder, writerA, writerB, readerA], 4, 10_000)`
		: `export const readerB = g.principal(
	"readerB",
	${root},
	[],
	[pagedStored],
	[],
	[],
	[],
	[
		g.policy(Member, g.allTuples),
		g.policy(BucketMeta, g.allTuples),
		g.policy(DirectNote, g.allTuples),
		g.policy(StoredView, g.allTuples)
	],
	[],
	[]
)

export const app = g.loginRole("app", ${root}, [${
				version === "v3"
					? "seeder, writerA, writerB, writerC, readerA, readerB"
					: "seeder, writerA, writerB, readerA, readerB"
			}], 4, 10_000)`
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
	assert.ok(!Str.includes("DROP FUNCTION")(sql), `${label}: must emit zero DROP FUNCTION:\n${sql}`)
	assert.ok(!Str.includes("DROP POLICY")(sql), `${label}: must emit zero DROP POLICY:\n${sql}`)
	assert.ok(!Str.includes("DROP ROLE")(sql), `${label}: must emit zero DROP ROLE:\n${sql}`)
	assert.ok(
		!Str.includes("REVOKE EXECUTE")(sql),
		`${label}: must emit zero REVOKE EXECUTE:\n${sql}`
	)
}

const listInternalsFns = (memberPg: PgMember, database: string, prefix: string) =>
	rows(
		memberPg,
		database,
		`SELECT p.proname
		 FROM pg_catalog.pg_proc p
		 JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
		 WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE '${prefix}%'
		 ORDER BY p.proname`
	)

const listMaintainFns = (memberPg: PgMember, database: string) =>
	rows(
		memberPg,
		database,
		`SELECT p.proname
		 FROM pg_catalog.pg_proc p
		 JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
		 WHERE n.nspname = '__grizzle__${root}'
		   AND p.proname LIKE 'w__%'
		   AND p.proowner = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = '${root}__internals')
		 ORDER BY p.proname`
	)

const listJudgedItemJudges = (memberPg: PgMember, database: string) =>
	rows(
		memberPg,
		database,
		`SELECT p.proname
		 FROM pg_catalog.pg_proc p
		 JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
		 WHERE n.nspname = '__grizzle__${root}'
		   AND p.proname LIKE 'j__%'
		   AND p.prosrc LIKE '%"BlockedKey"%'
		 ORDER BY p.proname`
	)

const runV1Client = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as V1 from "./fn-caller-hash.v1.g.js"`,
		`const layer = G.NodeDb.layer({ login: V1.app, deploymentId: "fch-v1", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const mustRefuse = (label, r) => { if (r._tag !== "Failure") throw new Error(label + ": expected refusal, got " + JSON.stringify(r)) }`,
		`const seeder = G.principal(V1.app.roles.seeder, {})`,
		`const wA = G.principal(V1.app.roles.writerA, {})`,
		`const wB = G.principal(V1.app.roles.writerB, {})`,
		`const rA = G.principal(V1.app.roles.readerA, {})`,
		`must("seedSetup", await call(G.write(V1.seedSetup, { metas: [{ bucket: 1, code: 10 }], blocked: [{ k: 999 }] }, seeder)))`,
		`must("v1.wA.addMember", await call(G.write(V1.addMember, { rows: [{ bucket: 1, item: 10 }, { bucket: 2, item: 20 }] }, wA)))`,
		`must("v1.wB.addDirectNote", await call(G.write(V1.addDirectNote, { rows: [{ bucket: 1, item: 15 }] }, wB)))`,
		`must("v1.wA.addJudged.ok", await call(G.write(V1.addJudged, { rows: [{ id: 1, k: 100 }] }, wA)))`,
		`must("v1.wB.addJudged.ok", await call(G.write(V1.addJudged, { rows: [{ id: 2, k: 101 }] }, wB)))`,
		`must("v1.wB.addJudgedShifted.ok", await call(G.write(V1.addJudgedShifted, { rows: [{ id: 11, k: 111 }] }, wB)))`,
		`mustRefuse("v1.wA.addJudged.blocked", await call(G.write(V1.addJudged, { rows: [{ id: 99, k: 999 }] }, wA)))`,
		`mustRefuse("v1.wB.addJudgedShifted.blocked", await call(G.write(V1.addJudgedShifted, { rows: [{ id: 95, k: 999 }] }, wB)))`,
		`const p1 = must("v1.rA.page0", await call(G.page(V1.pagedStored, { input: { bucket: 1 }, size: 1, from: { tag: "First" } }, rA)))`,
		`if (p1.after.tag !== "More") throw new Error("expected More after page 0")`,
		`const p2 = must("v1.rA.page1", await call(G.page(V1.pagedStored, { input: { bucket: 1 }, size: 2, from: { tag: "After", cursor: p1.after.cursor } }, rA)))`,
		`console.log(JSON.stringify({ items: [...p1.rows, ...p2.rows].map((r) => r.item) }))`
	],
	"\n"
)

const runV1AndV2OpenWindowClient = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as V1 from "./fn-caller-hash.v1.g.js"`,
		`import * as V2 from "./fn-caller-hash.v2.g.js"`,
		`const mkLayer = (login, deploymentId) => G.NodeDb.layer({ login, deploymentId, reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (layer, op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const mustRefuse = (label, r) => { if (r._tag !== "Failure") throw new Error(label + ": expected refusal, got " + JSON.stringify(r)) }`,
		`const l1 = mkLayer(V1.app, "fch-v1")`,
		`const l2 = mkLayer(V2.app, "fch-v2")`,
		`const wA1 = G.principal(V1.app.roles.writerA, {})`,
		`const wB1 = G.principal(V1.app.roles.writerB, {})`,
		`const rA1 = G.principal(V1.app.roles.readerA, {})`,
		`const wA2 = G.principal(V2.app.roles.writerA, {})`,
		`const wB2 = G.principal(V2.app.roles.writerB, {})`,
		`const rA2 = G.principal(V2.app.roles.readerA, {})`,
		`const rB2 = G.principal(V2.app.roles.readerB, {})`,
		`must("v1.wA.addMember", await call(l1, G.write(V1.addMember, { rows: [{ bucket: 1, item: 12 }] }, wA1)))`,
		`must("v1.wA.addJudged.ok", await call(l1, G.write(V1.addJudged, { rows: [{ id: 3, k: 102 }] }, wA1)))`,
		`mustRefuse("v1.wA.addJudged.blocked", await call(l1, G.write(V1.addJudged, { rows: [{ id: 98, k: 999 }] }, wA1)))`,
		`must("v1.wB.addDirectNote", await call(l1, G.write(V1.addDirectNote, { rows: [{ bucket: 1, item: 18 }] }, wB1)))`,
		`must("v2.wA.addBucketMetaA", await call(l2, G.write(V2.addBucketMetaA, { rows: [{ bucket: 2, code: 20 }] }, wA2)))`,
		`must("v2.wB.addDirectNote", await call(l2, G.write(V2.addDirectNote, { rows: [{ bucket: 2, item: 25 }] }, wB2)))`,
		`must("v2.wB.addJudged.ok", await call(l2, G.write(V2.addJudged, { rows: [{ id: 4, k: 103 }] }, wB2)))`,
		`must("v1.wB.addJudgedShifted.ok", await call(l1, G.write(V1.addJudgedShifted, { rows: [{ id: 12, k: 112 }] }, wB1)))`,
		`must("v2.wB.addJudgedShifted.ok", await call(l2, G.write(V2.addJudgedShifted, { leadTag: 77, rows: [{ id: 13, k: 113 }] }, wB2)))`,
		`mustRefuse("v2.wB.addJudged.blocked", await call(l2, G.write(V2.addJudged, { rows: [{ id: 97, k: 999 }] }, wB2)))`,
		`mustRefuse("v2.wB.addJudgedShifted.blocked", await call(l2, G.write(V2.addJudgedShifted, { leadTag: 78, rows: [{ id: 94, k: 999 }] }, wB2)))`,
		`const v1Page = must("v1.rA.page", await call(l1, G.page(V1.pagedStored, { input: { bucket: 1 }, size: 10, from: { tag: "First" } }, rA1)))`,
		`const v2PageA = must("v2.rA.page", await call(l2, G.page(V2.pagedStored, { input: { bucket: 2 }, size: 10, from: { tag: "First" } }, rA2)))`,
		`const v2PageB = must("v2.rB.page", await call(l2, G.page(V2.pagedStored, { input: { bucket: 1 }, size: 10, from: { tag: "First" } }, rB2)))`,
		`console.log(JSON.stringify({ v1b1: v1Page.rows.map((r) => r.item), v2b2: v2PageA.rows.map((r) => r.item), v2b1: v2PageB.rows.map((r) => r.item) }))`
	],
	"\n"
)

const runV3AndPostContractClient = (includePredecessors: boolean) =>
	Arr.join(
		[
			`import { Effect, Logger } from "effect"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			...(includePredecessors
				? [
						`import * as V1 from "./fn-caller-hash.v1.g.js"`,
						`import * as V2 from "./fn-caller-hash.v2.g.js"`
					]
				: []),
			`import * as V3 from "./fn-caller-hash.schema.g.js"`,
			`const mkLayer = (login, deploymentId) => G.NodeDb.layer({ login, deploymentId, reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
			`const call = (layer, op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
			`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
			`const mustRefuse = (label, r) => { if (r._tag !== "Failure") throw new Error(label + ": expected refusal, got " + JSON.stringify(r)) }`,
			`const l3 = mkLayer(V3.app, "fch-v3")`,
			`const wA3 = G.principal(V3.app.roles.writerA, {})`,
			`const wB3 = G.principal(V3.app.roles.writerB, {})`,
			`const wC3 = G.principal(V3.app.roles.writerC, {})`,
			`const rB3 = G.principal(V3.app.roles.readerB, {})`,
			...(includePredecessors
				? [
						`const l1 = mkLayer(V1.app, "fch-v1")`,
						`const l2 = mkLayer(V2.app, "fch-v2")`,
						`const wA1 = G.principal(V1.app.roles.writerA, {})`,
						`const wB2 = G.principal(V2.app.roles.writerB, {})`,
						`must("v1.wA.addJudged.v3win", await call(l1, G.write(V1.addJudged, { rows: [{ id: 5, k: 104 }] }, wA1)))`,
						`must("v2.wB.addJudged.v3win", await call(l2, G.write(V2.addJudged, { rows: [{ id: 6, k: 105 }] }, wB2)))`
					]
				: []),
			`must("v3.wC.addJudged.ok", await call(l3, G.write(V3.addJudged, { rows: [{ id: ${includePredecessors ? "7" : "8"}, k: 106 }] }, wC3)))`,
			`mustRefuse("v3.wC.addJudged.blocked", await call(l3, G.write(V3.addJudged, { rows: [{ id: 96, k: 999 }] }, wC3)))`,
			`must("v3.wA.addBucketMetaA", await call(l3, G.write(V3.addBucketMetaA, { rows: [{ bucket: ${includePredecessors ? "3" : "4"}, code: 30 }] }, wA3)))`,
			`must("v3.wB.addDirectNote", await call(l3, G.write(V3.addDirectNote, { rows: [{ bucket: ${includePredecessors ? "3" : "4"}, item: 35 }] }, wB3)))`,
			`const page = must("v3.rB.page", await call(l3, G.page(V3.pagedStored, { input: { bucket: ${includePredecessors ? "3" : "4"} }, size: 10, from: { tag: "First" } }, rB3)))`,
			`console.log(JSON.stringify({ items: page.rows.map((r) => r.item) }))`
		],
		"\n"
	)

const runLifecycle = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-fn-caller-hash-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})

			yield* fs.writeFileString(`${dir}/fn-caller-hash.schema.ts`, schemaText("v1"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* fs.copyFile(`${dir}/fn-caller-hash.schema.g.js`, `${dir}/fn-caller-hash.v1.g.js`)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const maintV1 = yield* listMaintainFns(memberPg, database)
			const judgesV1 = yield* listJudgedItemJudges(memberPg, database)
			const ranksV1 = yield* listInternalsFns(memberPg, database, "rf__")
			assert.equal(
				maintV1.length,
				1,
				`v1 has exactly 1 MaintainSource function: ${Arr.join(maintV1, ", ")}`
			)
			assert.equal(
				judgesV1.length,
				2,
				`v1 has exactly 2 JudgedItem JudgeFns ([writerA, writerB] + [writerB]): ${Arr.join(judgesV1, ", ")}`
			)
			assert.equal(
				ranksV1.length,
				7,
				`v1 has exactly 7 RankFunctions (ins/del/apply/2*select/2*count): ${Arr.join(ranksV1, ", ")}`
			)
			const judgeArgNamesV1 = yield* rows(
				memberPg,
				database,
				`SELECT array_to_string(p.proargnames, ',')
				 FROM pg_catalog.pg_proc p
				 JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
				 WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'j__%'
				 ORDER BY p.proname`
			)
			assert.ok(
				Arr.every(judgeArgNamesV1, (args) => args === "p__1"),
				`every v1 single-arg JudgeFn has strictly dense parameter name p__1: ${Arr.join(judgeArgNamesV1, "; ")}`
			)

			const v1Run = yield* node(dir, runV1Client, [], memberPg, database, asSuperuser)
			assert.equal(v1Run.status, 0, `v1 client runtime: ${Arr.join(v1Run.lines, "; ")}`)
			assert.ok(
				Arr.some(v1Run.lines, Str.includes('{"items":[10,15]}')),
				`v1 positioned page returns [10, 15]: ${Arr.join(v1Run.lines, "; ")}`
			)

			yield* fs.writeFileString(`${dir}/fn-caller-hash.schema.ts`, schemaText("v2"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "shrink_maint_and_judge_grow_rank"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* fs.copyFile(`${dir}/fn-caller-hash.schema.g.js`, `${dir}/fn-caller-hash.v2.g.js`)

			const v2Sql = yield* readFolderSql(
				`${dir}/migrations/${root}/2_shrink_maint_and_judge_grow_rank`
			)
			assertZeroExpandDrops("2_shrink_maint_and_judge_grow_rank (open window)", v2Sql)

			const noop = yield* ok(["migrate", "new", "grizzle.config.ts", "noop"])
			assert.deepEqual(
				noop.lines,
				[],
				`redrafting v2 must emit no folder: ${Arr.join(noop.lines, "; ")}`
			)
			unorderedEqual(
				yield* fs.readDirectory(`${dir}/migrations/${root}`),
				["1_init", "2_shrink_maint_and_judge_grow_rank"],
				"redrafting v2 without --contract writes zero folders"
			)

			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const maintV2 = yield* listMaintainFns(memberPg, database)
			const helpersV2 = yield* listInternalsFns(memberPg, database, "m__")
			const judgesV2 = yield* listJudgedItemJudges(memberPg, database)
			const ranksV2 = yield* listInternalsFns(memberPg, database, "rf__")
			assert.equal(
				maintV2.length,
				2,
				`open window holds BOTH v1 and v2 MaintainSource: ${Arr.join(maintV2, ", ")}`
			)
			assert.ok(
				helpersV2.length >= 1,
				`v2 installed m__* helper for writerA: ${Arr.join(helpersV2, ", ")}`
			)
			assert.equal(
				judgesV2.length,
				2,
				`open window holds retained v1 [writerA, writerB] and shared [writerB] JudgeFn (addJudged + shifted addJudgedShifted share 1 dense-param JudgeFn!): ${Arr.join(judgesV2, ", ")}`
			)
			const judgeArgNamesV2 = yield* rows(
				memberPg,
				database,
				`SELECT array_to_string(p.proargnames, ',')
				 FROM pg_catalog.pg_proc p
				 JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
				 WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'j__%'
				 ORDER BY p.proname`
			)
			assert.ok(
				Arr.every(judgeArgNamesV2, (args) => args === "p__1"),
				`every v2 JudgeFn (including shifted addJudgedShifted at outer $2) keeps strictly dense p__1: ${Arr.join(judgeArgNamesV2, "; ")}`
			)
			assert.equal(
				ranksV2.length,
				11,
				`open window holds 3 write rank fns + 4 v1 read rank fns + 4 v2 read rank fns: ${Arr.join(ranksV2, ", ")}`
			)

			const v1v2Run = yield* node(
				dir,
				runV1AndV2OpenWindowClient,
				[],
				memberPg,
				database,
				asSuperuser
			)
			assert.equal(
				v1v2Run.status,
				0,
				`v1 + v2 open-window client runtime: ${Arr.join(v1v2Run.lines, "; ")}`
			)
			assert.ok(
				Arr.some(
					v1v2Run.lines,
					Str.includes('{"v1b1":[10,12,15,18],"v2b2":[20,25],"v2b1":[10,12,15,18]}')
				),
				`both v1 and v2 writes & positioned pages match logical oracle: ${Arr.join(v1v2Run.lines, "; ")}`
			)

			const storedDiff = yield* rows(
				memberPg,
				database,
				`SELECT count(*)::text FROM (
					(SELECT "bucket", "item" FROM "Views"."StoredView"
					 EXCEPT
					 (SELECT m."bucket", m."item" FROM "Base"."Member" m JOIN "Base"."BucketMeta" b ON b."bucket" = m."bucket"
					  UNION
					  SELECT d."bucket", d."item" FROM "Base"."DirectNote" d))
					UNION ALL
					((SELECT m."bucket", m."item" FROM "Base"."Member" m JOIN "Base"."BucketMeta" b ON b."bucket" = m."bucket"
					  UNION
					  SELECT d."bucket", d."item" FROM "Base"."DirectNote" d)
					 EXCEPT
					 SELECT "bucket", "item" FROM "Views"."StoredView")
				) diff`
			)
			assert.deepEqual(
				storedDiff,
				["0"],
				"StoredView equals its logical union after concurrent v1 & v2 writes"
			)

			yield* fs.writeFileString(`${dir}/fn-caller-hash.schema.ts`, schemaText("v3"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "grow_judge_callers"])
			yield* ok(["generate", "grizzle.config.ts"])
			const v3Sql = yield* readFolderSql(`${dir}/migrations/${root}/3_grow_judge_callers`)
			assertZeroExpandDrops("3_grow_judge_callers (open window)", v3Sql)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const judgesV3 = yield* listJudgedItemJudges(memberPg, database)
			assert.equal(
				judgesV3.length,
				3,
				`open window holds v1, v2, and v3 JudgeFns: ${Arr.join(judgesV3, ", ")}`
			)

			const v3OpenRun = yield* node(
				dir,
				runV3AndPostContractClient(true),
				[],
				memberPg,
				database,
				asSuperuser
			)
			assert.equal(
				v3OpenRun.status,
				0,
				`v1 + v2 + v3 open-window client runtime: ${Arr.join(v3OpenRun.lines, "; ")}`
			)
			assert.ok(
				Arr.some(v3OpenRun.lines, Str.includes('{"items":[35]}')),
				`v3 positioned page returns [35]: ${Arr.join(v3OpenRun.lines, "; ")}`
			)

			yield* ok(["migrate", "new", "grizzle.config.ts", "contract_retired", "--contract"])
			const v4Sql = yield* readFolderSql(`${dir}/migrations/${root}/4_contract_retired`)
			assert.ok(
				Str.includes("DROP FUNCTION")(v4Sql),
				`4_contract_retired must drop retired v1/v2 MaintainSource, JudgeFn, and RankFunctions:\n${v4Sql}`
			)
			yield* rows(
				memberPg,
				database,
				`DELETE FROM ${internals}.binding_lease WHERE deployment IN ('fch-v1', 'fch-v2')`
			)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const maintAfterContract = yield* listMaintainFns(memberPg, database)
			const judgesAfterContract = yield* listJudgedItemJudges(memberPg, database)
			const ranksAfterContract = yield* listInternalsFns(memberPg, database, "rf__")
			assert.equal(
				maintAfterContract.length,
				1,
				`after --contract, retired v1 MaintainSource dropped, leaving 1: ${Arr.join(maintAfterContract, ", ")}`
			)
			assert.ok(
				!Arr.contains(maintAfterContract, maintV1[0] ?? ""),
				`retired v1 MaintainSource ${maintV1[0] ?? ""} must be dropped`
			)
			assert.equal(
				judgesAfterContract.length,
				2,
				`after --contract, retired v1 [writerA, writerB] JudgeFn dropped, leaving [writerB] (addJudgedShifted) and [writerB, writerC] (addJudged): ${Arr.join(judgesAfterContract, ", ")}`
			)
			assert.ok(
				Arr.some(judgesV1, (j) => !Arr.contains(judgesAfterContract, j)),
				`retired v1 [writerA, writerB] JudgeFn must be dropped from ${Arr.join(judgesV1, ", ")}`
			)
			assert.equal(
				ranksAfterContract.length,
				7,
				`after --contract, retired v1 RankSelect/RankCount dropped, leaving 7: ${Arr.join(ranksAfterContract, ", ")}`
			)

			const postContractRun = yield* node(
				dir,
				runV3AndPostContractClient(false),
				[],
				memberPg,
				database,
				asSuperuser
			)
			assert.equal(
				postContractRun.status,
				0,
				`post-contract v3 client runtime: ${Arr.join(postContractRun.lines, "; ")}`
			)
			assert.ok(
				Arr.some(postContractRun.lines, Str.includes('{"items":[35]}')),
				`post-contract v3 client reads bucket 4 cleanly: ${Arr.join(postContractRun.lines, "; ")}`
			)
		})
	)

/**
 * Live PostgreSQL 19 end-to-end verification of content-addressed caller hashing for `MaintainSource` (`w__*`),
 * `JudgeFn` (`j__*`), and `RankFunction` (`rf__*`) across `v1 -> v2 (expand) -> v3 (expand) -> v4 (--contract)`.
 */
export const fnCallerHashMigratesAndContractsCleanly = property.exhaust(
	finite(() => "v1-v2-v3-v4-fn-caller-hash-pg19"),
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
			name: "Content-addressed MaintainSource, JudgeFn, and RankFunction caller hashing across open-window migrations and --contract on PostgreSQL 19"
		},
		box: "v1 -> v2 (shrink MaintainSource inline->m__*, shrink JudgeFn, grow RankFunction) -> v3 (grow JudgeFn) -> v4 (--contract) on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
