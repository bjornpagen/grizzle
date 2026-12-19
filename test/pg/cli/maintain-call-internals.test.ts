/**
 * Internals-owned `MaintainCall` helpers (`m__*`) on stock PostgreSQL 19 (Bug #12):
 *
 * - Principal `publisher` holds policies ONLY on `Content.TestMember` and `Content.PoolItem` (zero policy on
 *   `Learner.TestSession`, `Learner.MemberPlace`, or `Sessions.ItemSession`).
 * - Principal `learner` is claim-scoped by `Session.sub` on `Learner.TestSession`, `Learner.MemberPlace`, and
 *   stored derived `Sessions.ItemSession`, and opens `Content` (including writing shared `Content.SharedBonus`).
 * - Stored derived `Sessions.ItemSession` is a 3-arm union joining `Content.TestMember`, `Content.PoolItem`
 *   (antijoin + join), `Content.SharedBonus`, `Learner.TestSession`, and `Learner.MemberPlace`.
 *
 * Invariants verified on live PostgreSQL 19:
 * 1. `publisher` inserting `TestMember` and inserting/deleting `PoolItem` succeeds (no 42501 on `TestSession` or
 *    `MemberPlace`) and accurately maintains `Sessions.ItemSession` for both tenant A and tenant B.
 * 2. Strict least privilege: `w__MaintInt__publisher` and `r__MaintInt__publisher` hold zero privilege (neither
 *    table-level nor column-level SELECT/INSERT/UPDATE/DELETE) on `Learner.TestSession`, `Learner.MemberPlace`, and
 *    `Sessions.ItemSession`, and no `writer__reach_*` policy is emitted.
 * 3. Claim-scoped RLS isolation vs maintenance completeness: tenant A (scoped to `"tenant-a"`) writing shared
 *    `Content.SharedBonus` discovers and maintains tenant B's rows in `Sessions.ItemSession` (RLS does not hide
 *    tenant B's `TestSession` rows from maintenance), while each tenant's reads still see only its own rows.
 *
 * Oracle: direct logical 3-arm union evaluation over the base tables and `pg_catalog` privilege inspection.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	type Printed,
	printedJson,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/cli/access.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "maintain-call-internals",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "MaintInt"

const configText = (advice: "on" | "off") => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["maint-int.schema.ts"],
	planAdvice: "${advice}",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = `import * as g from "@bjornpagen/grizzle/schema"

const StageId = g.int8
const TestGroup = g.lockGroup("Test", { test: g.int4 }, g.anyFirstInsert, g.keyed, g.kept)

export const TestMember = g.relation(
	"TestMember",
	{ test: g.int4, slot: g.int4, item: g.int4 },
	(m) => [m.test, m.slot]
)

export const PoolItem = g.mutable(
	TestGroup,
	"PoolItem",
	{ test: g.int4, slot: g.int4, item: g.int4 },
	(p) => [p.test, p.slot]
)

export const SharedBonus = g.relation(
	"SharedBonus",
	{ test: g.int4, item: g.int4 },
	(b) => [b.test, b.item]
)

export const Content = g.schema("Content", [TestMember, PoolItem, SharedBonus], [TestGroup])

const LearnerId = g.refinement("LearnerId", g.str.bytes(64))
const Session = g.claims("Session", { sub: LearnerId }, g.fromToken)
const LearnerGroup = g.lockGroup("Learner", { child: LearnerId }, g.anyFirstInsert, g.keyed, g.kept)

export const TestSession = g.mutable(
	LearnerGroup,
	"TestSession",
	{ child: LearnerId, stage: StageId, test: g.int4 },
	(s) => [s.child, s.stage]
)

export const MemberPlace = g.relation(
	"MemberPlace",
	{ child: LearnerId, stage: StageId, item: g.int4 },
	(m) => [m.child, m.stage, m.item]
)

export const Learner = g.layer("Learner", [Content], [TestSession, MemberPlace], [Session, LearnerGroup])

export const ItemSession = g
	.derivedRelation("ItemSession", (r) => {
		const { child, stage, test } = r.vars({ s: TestSession }).s
		const { slot, item } = r.vars({ m: TestMember }).m
		return r
			.atom(TestSession, { child, stage, test })
			.atom(TestMember, { test, slot, item })
			.select(r.antijoin(PoolItem, { test, slot }))
			.project({ child, stage, item })
	})
	.rule((r) => {
		const { child, stage, test } = r.vars({ s: TestSession }).s
		const { item } = r.vars({ mp: MemberPlace }).mp
		return r
			.atom(TestSession, { child, stage, test })
			.atom(MemberPlace, { child, stage, item })
			.atom(PoolItem, { test, item })
			.project({ child, stage, item })
	})
	.rule((r) => {
		const { child, stage, test } = r.vars({ s: TestSession }).s
		const { item } = r.vars({ b: SharedBonus }).b
		return r
			.atom(TestSession, { child, stage, test })
			.atom(SharedBonus, { test, item })
			.project({ child, stage, item })
	})

export const Sessions = g.layer("Sessions", [Content, Learner], [ItemSession], [])

export const MaintInt = g.layer("MaintInt", [Content, Learner, Sessions], [], [])

export const myItemSessions = g
	.query("myItemSessions", MaintInt)
	.rule((r) => {
		const { i } = r.vars({ i: ItemSession })
		return r
			.atom(ItemSession, { child: Session.claim.sub, stage: i.stage, item: i.item })
			.project({ stage: i.stage, item: i.item })
	})
	.orderBy((h) => [g.asc(h.stage), g.asc(h.item)])

export const myItemSessionsByItem = g
	.query("myItemSessionsByItem", MaintInt)
	.params({ item: g.int4 })
	.rule((r, p) => {
		const { i } = r.vars({ i: ItemSession })
		return r
			.atom(ItemSession, { child: Session.claim.sub, stage: i.stage, item: p.item })
			.project({ stage: i.stage, item: p.item })
	})

export const publishTestMembers = g.updateProgram(
	"publishTestMembers",
	MaintInt,
	g.call,
	g
		.transition(MaintInt)
		.params({ rows: g.tuplesOf(TestMember) })
		.changes((u, p) => [u.insert(TestMember, p.rows)]),
	[],
	[],
	() => []
)

export const publishPoolItems = g.updateProgram(
	"publishPoolItems",
	MaintInt,
	g.call,
	g
		.transition(MaintInt)
		.params({ rows: g.tuplesOf(PoolItem) })
		.changes((u, p) => [u.insert(PoolItem, p.rows)]),
	[],
	[],
	() => []
)

export const removePoolItems = g.updateProgram(
	"removePoolItems",
	MaintInt,
	g.call,
	g
		.transition(MaintInt)
		.params({ keys: g.relationParam({ test: g.int4, slot: g.int4 }) })
		.changes((u, p) => [u.delete(PoolItem, p.keys)]),
	[],
	[],
	() => []
)

export const startSession = g.updateProgram(
	"startSession",
	MaintInt,
	g.call,
	g
		.transition(MaintInt)
		.params({ stage: StageId, test: g.int4 })
		.changes((u, p) => [
			u.insert(TestSession, (r) => r.project({ child: Session.claim.sub, stage: p.stage, test: p.test }))
		]),
	[],
	[],
	() => []
)

export const placeMember = g.updateProgram(
	"placeMember",
	MaintInt,
	g.call,
	g
		.transition(MaintInt)
		.params({ stage: StageId, item: g.int4 })
		.changes((u, p) => [
			u.insert(MemberPlace, (r) => r.project({ child: Session.claim.sub, stage: p.stage, item: p.item }))
		]),
	[],
	[],
	() => []
)

export const addSharedBonus = g.updateProgram(
	"addSharedBonus",
	MaintInt,
	g.call,
	g
		.transition(MaintInt)
		.params({ rows: g.tuplesOf(SharedBonus) })
		.changes((u, p) => [u.insert(SharedBonus, p.rows)]),
	[],
	[],
	() => []
)

export const publisher = g.principal(
	"publisher",
	MaintInt,
	[],
	[],
	[publishTestMembers, publishPoolItems, removePoolItems],
	[],
	[],
	[g.policy(TestMember, g.allTuples), g.policy(PoolItem, g.allTuples)],
	[],
	[]
)

export const learner = g.principal(
	"learner",
	MaintInt,
	[Session],
	[myItemSessions, myItemSessionsByItem],
	[startSession, placeMember, addSharedBonus],
	[],
	[],
	[],
	[g.scope(LearnerId, Session, "sub")],
	[Content]
)

export const publisher_app = g.loginRole("publisher_app", MaintInt, [publisher], 4, 10_000)
export const learner_app = g.loginRole("learner_app", MaintInt, [learner], 4, 10_000)
`

const expected: Printed = {
	afterPublishMembersA: ["10:1001", "10:1002"],
	afterPublishMembersB: ["20:1001", "20:1002"],
	afterPoolSlot2A: ["10:1001"],
	afterPoolSlot2B: ["20:1001", "20:1002"],
	afterRemovePoolSlot2A: ["10:1001", "10:1002"],
	afterRemovePoolSlot2B: ["20:1001", "20:1002"],
	afterTenantABonusA: ["10:1001", "10:1002", "10:9001"],
	afterTenantABonusB: ["20:1001", "20:1002", "20:9001"],
	tenantBByItem9001: ["20:9001"]
}

const clientProgram = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./maint-int.schema.g.js"`,
		`const dbLayer = (login) => G.NodeDb.layer({ login, deploymentId: "maint-int", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const callAs = (login, op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(dbLayer(login)), Effect.provide(Logger.layer([])))).then((r) => r, (e) => ({ _tag: "Defect", e: String(e) }))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const pub = G.principal(T.publisher_app.roles.publisher, {})`,
		`const tenantA = G.principal(T.learner_app.roles.learner, { Session__sub: "tenant-a" })`,
		`const tenantB = G.principal(T.learner_app.roles.learner, { Session__sub: "tenant-b" })`,
		`const readFor = async (who) => must("myItemSessions", await callAs(T.learner_app, G.read(T.myItemSessions, {}, who))).map((x) => [x.stage, x.item].join(":"))`,
		`must("startSessionA", await callAs(T.learner_app, G.write(T.startSession, { stage: 10n, test: 100 }, tenantA)))`,
		`must("startSessionB", await callAs(T.learner_app, G.write(T.startSession, { stage: 20n, test: 100 }, tenantB)))`,
		`must("placeMemberB", await callAs(T.learner_app, G.write(T.placeMember, { stage: 20n, item: 1002 }, tenantB)))`,
		`must("publishTestMembers", await callAs(T.publisher_app, G.write(T.publishTestMembers, { rows: [{ test: 100, slot: 1, item: 1001 }, { test: 100, slot: 2, item: 1002 }] }, pub)))`,
		`const afterPublishMembersA = await readFor(tenantA)`,
		`const afterPublishMembersB = await readFor(tenantB)`,
		`must("publishPoolItems", await callAs(T.publisher_app, G.write(T.publishPoolItems, { rows: [{ test: 100, slot: 2, item: 1002 }] }, pub)))`,
		`const afterPoolSlot2A = await readFor(tenantA)`,
		`const afterPoolSlot2B = await readFor(tenantB)`,
		`must("removePoolItems", await callAs(T.publisher_app, G.write(T.removePoolItems, { keys: [{ test: 100, slot: 2 }] }, pub)))`,
		`const afterRemovePoolSlot2A = await readFor(tenantA)`,
		`const afterRemovePoolSlot2B = await readFor(tenantB)`,
		`must("addSharedBonusByTenantA", await callAs(T.learner_app, G.write(T.addSharedBonus, { rows: [{ test: 100, item: 9001 }] }, tenantA)))`,
		`const afterTenantABonusA = await readFor(tenantA)`,
		`const afterTenantABonusB = await readFor(tenantB)`,
		`const tenantBByItem9001 = must("myItemSessionsByItem", await callAs(T.learner_app, G.read(T.myItemSessionsByItem, { item: 9001 }, tenantB))).map((x) => [x.stage, x.item].join(":"))`,
		`console.log(JSON.stringify({ afterPublishMembersA, afterPublishMembersB, afterPoolSlot2A, afterPoolSlot2B, afterRemovePoolSlot2A, afterRemovePoolSlot2B, afterTenantABonusA, afterTenantABonusB, tenantBByItem9001 }))`
	],
	"\n"
)

const logicalDiffSql = `
WITH defined AS (
  SELECT DISTINCT s."child", s."stage", m."item"
  FROM "Learner"."TestSession" s
  JOIN "Content"."TestMember" m ON m."test" = s."test"
  WHERE NOT EXISTS (
    SELECT 1 FROM "Content"."PoolItem" p WHERE p."test" = m."test" AND p."slot" = m."slot"
  )
  UNION
  SELECT DISTINCT s."child", s."stage", mp."item"
  FROM "Learner"."TestSession" s
  JOIN "Learner"."MemberPlace" mp ON mp."child" = s."child" AND mp."stage" = s."stage"
  JOIN "Content"."PoolItem" p ON p."test" = s."test" AND p."item" = mp."item"
  UNION
  SELECT DISTINCT s."child", s."stage", b."item"
  FROM "Learner"."TestSession" s
  JOIN "Content"."SharedBonus" b ON b."test" = s."test"
), stored AS (
  SELECT "child", "stage", "item" FROM "Sessions"."ItemSession"
)
SELECT 'extra', "child", "stage", "item" FROM (SELECT * FROM stored EXCEPT SELECT * FROM defined) e
UNION ALL
SELECT 'missing', "child", "stage", "item" FROM (SELECT * FROM defined EXCEPT SELECT * FROM stored) m
`

const sequence = (
	checkoutRoot: string,
	member: Parameters<typeof node>[3],
	database: string,
	advice: "on" | "off"
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-maint-int-" })
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(advice))
			yield* fs.writeFileString(`${dir}/maint-int.schema.ts`, schemaText)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.deepEqual(
				[drafted.status, ...drafted.lines],
				[0, `migrations/${root}/1_init`],
				"migrate new drafts multi-principal stored derived maintenance with internals helpers"
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[applied.status, ...applied.lines],
				[0, `migrations/${root}/1_init applied`],
				"migrate applies it"
			)
			const storedTables = yield* rows(
				member,
				database,
				`SELECT tablename FROM pg_tables WHERE schemaname = 'Sessions' AND tablename = 'ItemSession'`
			)
			assert.deepEqual(storedTables, ["ItemSession"], "Sessions.ItemSession is stored")
			const helpers = yield* rows(
				member,
				database,
				`SELECT r.rolname, p.prosecdef::text
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
JOIN pg_catalog.pg_roles r ON r.oid = p.proowner
WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'm__%'`
			)
			assert.ok(helpers.length > 0, "at least one m__* MaintainCall helper is installed")
			assert.ok(
				Arr.every(helpers, (h) => h === `${root}__internals|true`),
				`every m__* helper is SECURITY DEFINER owned by ${root}__internals: ${Arr.join(helpers, ", ")}`
			)
			const publisherLeaks = yield* rows(
				member,
				database,
				`WITH roles(rolname) AS (VALUES ('w__${root}__publisher'), ('r__${root}__publisher')),
tables(tbl) AS (VALUES ('"Learner"."TestSession"'::regclass), ('"Learner"."MemberPlace"'::regclass), ('"Sessions"."ItemSession"'::regclass)),
privs(priv) AS (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'))
SELECT r.rolname, t.tbl::text, p.priv
FROM roles r CROSS JOIN tables t CROSS JOIN privs p
WHERE pg_catalog.has_table_privilege(r.rolname, t.tbl, p.priv)
   OR (p.priv <> 'DELETE' AND pg_catalog.has_any_column_privilege(r.rolname, t.tbl, p.priv))
ORDER BY 1, 2, 3`
			)
			assert.deepEqual(
				publisherLeaks,
				[],
				"w__MaintInt__publisher and r__MaintInt__publisher have zero privilege on Learner.TestSession, Learner.MemberPlace, and Sessions.ItemSession"
			)
			const legacyReachPolicies = yield* rows(
				member,
				database,
				`SELECT polname FROM pg_catalog.pg_policy WHERE polname LIKE 'writer__reach_%'`
			)
			assert.deepEqual(legacyReachPolicies, [], "no writer__reach_* policy exists")
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
				"publisher writes and claim-scoped shared-table writes maintain Sessions.ItemSession for both tenants"
			)
			const diff = yield* rows(member, database, logicalDiffSql)
			assert.deepEqual(diff, [], "Sessions.ItemSession matches its exact 3-arm logical definition")
		})
	)

/**
 * Publisher writes and claim-scoped shared-table writes maintain cross-layer stored derived relations via
 * internals-owned `m__*` helpers without granting writer roles SELECT on other principals' tables or letting
 * claim-scoped RLS hide other tenants' rows.
 */
export const maintainCallRunsAsInternalsPreservingLeastPrivilegeAndMultiTenantSoundness =
	property.exhaust(
		finite((source) => source.draw(element(["on", "off"] as const))),
		{
			needs: { db: Database.fresh(empty), checkout: Checkout.dir },
			situations: [],
			check:
				({ db, checkout }) =>
				(advice) =>
					Effect.scoped(
						Effect.gen(function* () {
							const checkoutRoot = yield* checkout
							const clone = yield* db
							yield* dropRoles(clone.member, clone.name, root)
							yield* sequence(checkoutRoot, clone.member, clone.name, advice).pipe(
								Effect.ensuring(dropRoles(clone.member, clone.name, root))
							)
						})
					),
			oracle: {
				kind: "specification",
				name: "direct logical 3-arm union evaluation of Sessions.ItemSession and pg_catalog least-privilege checks"
			},
			box: "cross-principal publisher MaintainCall (no 42501, zero SELECT leak) + claim-scoped writer MaintainCall (no cross-tenant RLS omission) under both AdviceOn and AdviceOff",
			kept: [],
			kills: []
		}
	)
