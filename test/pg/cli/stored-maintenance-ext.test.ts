/**
 * Maintenance of `Multiplicity` (Distinct multi-arm union) stored derived relations and stored derived relations with
 * cast/computed key columns on stock PostgreSQL 19:
 *
 * - `ItemSession` is a 3-arm union (Arm 0: `TestSession ⋈ TestMember ▷ PoolItem`, Arm 1: `TestSession ⋈ MemberPlace ⋈
 *   PoolItem`, Arm 2: `ItemStage`) stored with `Multiplicity`, where two `TestMember` slots may project the same item
 *   (requiring `SkipConflict`), `TestSession` and `TestMember` inserts name only part of the key (`PartlyKeyed`
 *   positive arrivals), and `PoolItem` inserts/deletes hit an antijoin naming no key column (`NotKeyed` negative
 *   `armTestReach`).
 * - `SittingTest` projects `stage: g.cast(StageId, number)` in its key (`KeyCell.FromApply`), referenced by an
 *   inclusion law from `TestSession`.
 *
 * Oracle: direct logical evaluation of `ItemSession` and `SittingTest` over the base tables after every write.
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
 * @limitKind provisional
 * @owner the extended stored-maintenance test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "stored-maintenance-ext",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Sessions"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["sessions.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = `import * as g from "@bjornpagen/grizzle/schema"

const AssignNum = g.natural
const StageId = g.int8

const LearnerGroup = g.lockGroup("Learner", { child: g.int4 }, g.anyFirstInsert, g.keyed, g.kept)
const TestGroup = g.lockGroup("Test", { test: g.int4 }, g.anyFirstInsert, g.keyed, g.kept)

export const AssignmentForm = g.mutable(
	LearnerGroup,
	"AssignmentForm",
	{ child: g.int4, number: AssignNum, test: g.int4 },
	(a) => [a.child, a.number]
)

export const SittingTest = g.derivedRelation("SittingTest", (r) => {
	const { child, number, test } = r.vars({ a: AssignmentForm }).a
	return r
		.atom(AssignmentForm, { child, number, test })
		.project({ child, number, stage: g.cast(StageId, number), test })
})

export const TestSession = g.mutable(
	LearnerGroup,
	"TestSession",
	{ child: g.int4, stage: StageId, test: g.int4 },
	(s) => [s.child, s.stage]
)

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

export const MemberPlace = g.relation(
	"MemberPlace",
	{ child: g.int4, stage: StageId, item: g.int4 },
	(m) => [m.child, m.stage, m.item]
)

export const ItemStage = g.relation(
	"ItemStage",
	{ child: g.int4, stage: StageId, item: g.int4 },
	(i) => [i.child, i.stage, i.item]
)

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
		const { child, stage, item } = r.vars({ i: ItemStage }).i
		return r.atom(ItemStage, { child, stage, item }).project({ child, stage, item })
	})

export const Sessions = g.schema(
	"Sessions",
	[AssignmentForm, SittingTest, TestSession, TestMember, PoolItem, MemberPlace, ItemStage, ItemSession],
	[LearnerGroup, TestGroup]
)

export const readSittingTests = g
	.query("readSittingTests", Sessions)
	.scans(SittingTest)
	.rule((r) => {
		const { t } = r.vars({ t: SittingTest })
		return r
			.atom(SittingTest, { child: t.child, number: t.number, stage: t.stage, test: t.test })
			.project({ child: t.child, number: t.number, stage: t.stage, test: t.test })
	})
	.orderBy((h) => [g.asc(h.child), g.asc(h.stage)])

export const readSittingTestByStage = g
	.query("readSittingTestByStage", Sessions)
	.params({ stage: StageId })
	.rule((r, p) => {
		const { t } = r.vars({ t: SittingTest })
		return r
			.atom(SittingTest, { child: t.child, number: t.number, stage: p.stage, test: t.test })
			.project({ child: t.child, number: t.number, stage: p.stage, test: t.test })
	})

export const readItemSessions = g
	.query("readItemSessions", Sessions)
	.scans(ItemSession)
	.rule((r) => {
		const { i } = r.vars({ i: ItemSession })
		return r
			.atom(ItemSession, { child: i.child, stage: i.stage, item: i.item })
			.project({ child: i.child, stage: i.stage, item: i.item })
	})
	.orderBy((h) => [g.asc(h.child), g.asc(h.stage), g.asc(h.item)])

export const readItemSessionByItem = g
	.query("readItemSessionByItem", Sessions)
	.params({ item: g.int4 })
	.rule((r, p) => {
		const { i } = r.vars({ i: ItemSession })
		return r
			.atom(ItemSession, { child: i.child, stage: i.stage, item: p.item })
			.project({ child: i.child, stage: i.stage, item: p.item })
	})

export const addForm = g.updateProgram(
	"addForm",
	Sessions,
	g.call,
	g
		.transition(Sessions)
		.params({ rows: g.tuplesOf(AssignmentForm) })
		.changes((u, p) => [u.insert(AssignmentForm, p.rows)]),
	[],
	[],
	() => []
)

export const dropForm = g.updateProgram(
	"dropForm",
	Sessions,
	g.call,
	g
		.transition(Sessions)
		.params({ keys: g.relationParam({ child: g.int4, number: AssignNum }) })
		.changes((u, p) => [u.delete(AssignmentForm, p.keys)]),
	[],
	[],
	() => []
)

export const addMembers = g.updateProgram(
	"addMembers",
	Sessions,
	g.call,
	g
		.transition(Sessions)
		.params({ rows: g.tuplesOf(TestMember) })
		.changes((u, p) => [u.insert(TestMember, p.rows)]),
	[],
	[],
	() => []
)

export const addSession = g.updateProgram(
	"addSession",
	Sessions,
	g.call,
	g
		.transition(Sessions)
		.params({ rows: g.tuplesOf(TestSession) })
		.changes((u, p) => [u.insert(TestSession, p.rows)]),
	[],
	[],
	() => []
)

export const dropSession = g.updateProgram(
	"dropSession",
	Sessions,
	g.call,
	g
		.transition(Sessions)
		.params({ keys: g.relationParam({ child: g.int4, stage: StageId }) })
		.changes((u, p) => [u.delete(TestSession, p.keys)]),
	[],
	[],
	() => []
)

export const addPool = g.updateProgram(
	"addPool",
	Sessions,
	g.call,
	g
		.transition(Sessions)
		.params({ rows: g.tuplesOf(PoolItem) })
		.changes((u, p) => [u.insert(PoolItem, p.rows)]),
	[],
	[],
	() => []
)

export const dropPool = g.updateProgram(
	"dropPool",
	Sessions,
	g.call,
	g
		.transition(Sessions)
		.params({ keys: g.relationParam({ test: g.int4, slot: g.int4 }) })
		.changes((u, p) => [u.delete(PoolItem, p.keys)]),
	[],
	[],
	() => []
)

export const addPlace = g.updateProgram(
	"addPlace",
	Sessions,
	g.call,
	g
		.transition(Sessions)
		.params({ rows: g.tuplesOf(MemberPlace) })
		.changes((u, p) => [u.insert(MemberPlace, p.rows)]),
	[],
	[],
	() => []
)

export const addItemStage = g.updateProgram(
	"addItemStage",
	Sessions,
	g.call,
	g
		.transition(Sessions)
		.params({ rows: g.tuplesOf(ItemStage) })
		.changes((u, p) => [u.insert(ItemStage, p.rows)]),
	[],
	[],
	() => []
)

const allRels = [
	AssignmentForm,
	SittingTest,
	TestSession,
	TestMember,
	PoolItem,
	MemberPlace,
	ItemStage,
	ItemSession
] as const

export const sessions_reader = g.principal(
	"sessions_reader",
	Sessions,
	[],
	[...allRels, readSittingTests, readSittingTestByStage, readItemSessions, readItemSessionByItem],
	[addForm, dropForm, addMembers, addSession, dropSession, addPool, dropPool, addPlace, addItemStage],
	[],
	[],
	allRels.map((rel) => g.policy(rel, g.allTuples)),
	[],
	[]
)

export const sessions_app = g.loginRole("sessions_app", Sessions, [sessions_reader], 4, 10_000)
`

const expected: Printed = {
	s1Forms: ["1:10:10:100"],
	s2Items: ["1:10:1001", "1:10:1002"],
	s3AfterPoolSlot3: ["1:10:1001"],
	s4AfterPlace1002: ["1:10:1001", "1:10:1002"],
	s5AfterPoolSlot1: ["1:10:1001", "1:10:1002"],
	s6AfterPoolSlot2: ["1:10:1002"],
	s7AfterDropPoolSlot2: ["1:10:1001", "1:10:1002"],
	s8AfterItemStage: ["1:10:1001", "1:10:1002", "1:20:2001"],
	s9ByItem1001: ["1:10:1001"],
	s10AfterDropSession: ["1:20:2001"],
	s11FormsAfterDrop: []
}

const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./sessions.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.sessions_app, deploymentId: "maint", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })))).then((r) => r, (e) => ({ _tag: "Defect", e: String(e) }))`,
		`const p = G.principal(T.sessions_app.roles.sessions_reader, {})`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const forms = async () => must("readSittingTests", await call(G.read(T.readSittingTests, {}, p))).map((x) => [x.child, x.number, x.stage, x.test].join(":")).sort()`,
		`const items = async () => must("readItemSessions", await call(G.read(T.readItemSessions, {}, p))).map((x) => [x.child, x.stage, x.item].join(":")).sort()`,
		`must("addMembers", await call(G.write(T.addMembers, { rows: [{ test: 100, slot: 1, item: 1001 }, { test: 100, slot: 2, item: 1001 }, { test: 100, slot: 3, item: 1002 }] }, p)))`,
		`must("addForm", await call(G.write(T.addForm, { rows: [{ child: 1, number: 10n, test: 100 }] }, p)))`,
		`const s1Forms = await forms()`,
		`must("addSession", await call(G.write(T.addSession, { rows: [{ child: 1, stage: 10n, test: 100 }] }, p)))`,
		`const s2Items = await items()`,
		`must("addPool3", await call(G.write(T.addPool, { rows: [{ test: 100, slot: 3, item: 1002 }] }, p)))`,
		`const s3AfterPoolSlot3 = await items()`,
		`must("addPlace", await call(G.write(T.addPlace, { rows: [{ child: 1, stage: 10n, item: 1002 }] }, p)))`,
		`const s4AfterPlace1002 = await items()`,
		`must("addPool1", await call(G.write(T.addPool, { rows: [{ test: 100, slot: 1, item: 1001 }] }, p)))`,
		`const s5AfterPoolSlot1 = await items()`,
		`must("addPool2", await call(G.write(T.addPool, { rows: [{ test: 100, slot: 2, item: 1001 }] }, p)))`,
		`const s6AfterPoolSlot2 = await items()`,
		`must("dropPool2", await call(G.write(T.dropPool, { keys: [{ test: 100, slot: 2 }] }, p)))`,
		`const s7AfterDropPoolSlot2 = await items()`,
		`must("addItemStage", await call(G.write(T.addItemStage, { rows: [{ child: 1, stage: 20n, item: 2001 }] }, p)))`,
		`const s8AfterItemStage = await items()`,
		`const s9ByItem1001 = must("readItemSessionByItem", await call(G.read(T.readItemSessionByItem, { item: 1001 }, p))).map((x) => [x.child, x.stage, x.item].join(":")).sort()`,
		`must("dropSession", await call(G.write(T.dropSession, { keys: [{ child: 1, stage: 10n }] }, p)))`,
		`const s10AfterDropSession = await items()`,
		`must("dropForm", await call(G.write(T.dropForm, { keys: [{ child: 1, number: 10n }] }, p)))`,
		`const s11FormsAfterDrop = await forms()`,
		`console.log(JSON.stringify({ s1Forms, s2Items, s3AfterPoolSlot3, s4AfterPlace1002, s5AfterPoolSlot1, s6AfterPoolSlot2, s7AfterDropPoolSlot2, s8AfterItemStage, s9ByItem1001, s10AfterDropSession, s11FormsAfterDrop }))`
	],
	"\n"
)

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-stored-maint-" })
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
			yield* fs.writeFileString(`${dir}/sessions.schema.ts`, schemaText)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.deepEqual(
				[drafted.status, ...drafted.lines],
				[0, `migrations/${root}/1_init`],
				"migrate new drafts Multiplicity and cast-key stored derived relations"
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
				`SELECT tablename FROM pg_tables WHERE schemaname = 'Sessions' AND tablename IN ('ItemSession', 'SittingTest') ORDER BY tablename`
			)
			assert.deepEqual(
				storedTables,
				["ItemSession", "SittingTest"],
				"both ItemSession (Multiplicity) and SittingTest (cast key) are materialized as stored tables"
			)
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
				"stored derived tables match the logical definition after every insert, duplicate projection, antijoin toggle and delete"
			)
		})
	)

/** Multiplicity multi-arm unions and cast-key stored derived relations maintain exact rows on stock PostgreSQL 19. */
export const multiplicityUnionAndCastKeyStoredRelationsStayExactThroughEveryWrite =
	property.exhaust(
		finite((source) => source.draw(element(["ItemSession multiplicity + SittingTest cast key"]))),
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
							yield* dropRoles(clone.member, clone.name, root)
							yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
								Effect.ensuring(dropRoles(clone.member, clone.name, root))
							)
						})
					),
			oracle: {
				kind: "specification",
				name: "direct logical evaluation of ItemSession (3-arm union with antijoin and duplicate projection) and SittingTest (cast key) over base tables"
			},
			box: "3-arm Multiplicity stored union with duplicate projection, antijoin toggle, PartlyKeyed arrival and cast-key stored relation",
			kept: [],
			kills: []
		}
	)
