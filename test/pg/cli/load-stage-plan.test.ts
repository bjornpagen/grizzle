/**
 * End-to-end scale and semantic verification of Grizzle's set-based `g.load` under `planAdvice: "off"` on stock
 * PostgreSQL 19 (Grizzle Bug #4: eliminating O(N^2) `StageProbe` nested loops over unanalyzed `st__*` staging tables
 * on both cold fresh sessions and warm `LongLived` sessions under `plan_cache_mode = force_generic_plan`).
 *
 * First-principles theoretical bound:
 * - For N staged rows per relation against M stored rows, every law check in `a__*` executes at most O(N log M)
 *   B-tree index probes against base tables plus O(N log N) Sort + WindowAgg work over the N staged rows — zero
 *   stage-to-stage or unindexed stage-to-CTE nested loops.
 * - Target bound on local PG19: `< 2,000 ms` total for N = 4,000 items (10,000 total staged rows across Item,
 *   Outline, and GroupingItem with UniqueKey, partial UniqueKey, KeyReplay, dual FKs, and filtered inclusion) on
 *   BOTH cold and warm `LongLived` sessions, with near-linear scaling from N = 400 to N = 4,000 (not 100x quadratic).
 *
 * Oracle: the specification for `Lower.LoadLaws` (windowed stage lowering + per-call write semantic parity across
 * domain prepass, UniqueKey, partial UniqueKey, KeyReplay, FK inclusion, filtered inclusion, intra-document clashes,
 * stored-table clashes, and multi-pass cross-document chains).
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
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the load stage plan scale test (test/pg/cli/load-stage-plan.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

/**
 * Maximum wall time (ms) for a 4,000-item (10,000-staged-row) `g.load` under `planAdvice: "off"` on BOTH a cold
 * fresh session and a warm `LongLived` session poisoned by a prior N = 50 call.
 *
 * @limitKind provisional
 * @owner the load stage plan scale test (test/pg/cli/load-stage-plan.test.ts)
 * @unit milliseconds of wall time
 * @scope one `g.load` of 4,000 Item + 4,000 Outline + 2,000 GroupingItem rows against PG19 with `planAdvice: "off"`
 * @guards prevents O(N^2) Nested Loop regression (previously 60,000 ms SQLSTATE 57014 timeout on warm sessions)
 */
const load4000BoundMillis = 2_000

/**
 * Maximum scaling ratio `t(4,000) / max(t(400), 1)` on a warm `LongLived` session. Near-linear O(N log N) scaling
 * for a 10x input growth is ~10-12x; quadratic O(N^2) scaling is ~100x.
 *
 * @limitKind provisional
 * @owner the load stage plan scale test (test/pg/cli/load-stage-plan.test.ts)
 * @unit dimensionless ratio of wall-clock durations
 * @scope warm `LongLived` session comparing N = 4,000 against N = 400 on the same connection
 * @guards distinguishes O(N log N) (~10x) from O(N^2) (~100x) even under noisy machine load
 */
const tenXScalingMaxRatio = 25

const emptyDb = Template.database({
	declaredIn: import.meta,
	name: "load-stage-plan-empty",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "LoadPlan"

const configText = Arr.join(
	[
		`import type * as gConfig from "@bjornpagen/grizzle"`,
		`export default {`,
		`  modules: ["catalog.schema.ts"],`,
		`  planAdvice: "off",`,
		`  installer: "bootstrapSuperuser",`,
		`  retirements: []`,
		`} satisfies gConfig.Config`
	],
	"\n"
)

const schemaText = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`const KgId = g.refinement("KgId", g.str.matchingWithin(g.regex("^[a-z0-9_-]+$"), 64))`,
		`const Title = g.str.bytes(64)`,
		`const ItemKind = g.enumeration("ItemKind", ["group", "leaf"])`,
		`const Item = g.relation("Item", { edition: KgId, id: KgId, slug: KgId, kind: ItemKind.one, title: Title }, (i) => [i.edition, i.id])`,
		`const Outline = g.relation("Outline", { edition: KgId, item: KgId, parent: KgId }, (o) => [o.edition, o.item, o.parent])`,
		`const GroupingItem = g.relation("GroupingItem", { edition: KgId, id: KgId }, (gi) => [gi.edition, gi.id])`,
		`const itemSlug = g.key("itemSlug", g.hidden, g.on(Item, (i) => [i.edition, i.slug]))`,
		`const groupTitle = g.key("groupTitle", g.hidden, g.on(g.select(Item, (i) => g.eq(i.kind, ItemKind.value.group)), (i) => [i.edition, i.title]))`,
		`const outlineItem = g.inclusion("outlineItem", g.hidden, g.on(Outline, (o) => [o.edition, o.item]), g.on(Item, (i) => [i.edition, i.id]))`,
		`const outlineParent = g.inclusion("outlineParent", g.hidden, g.on(Outline, (o) => [o.edition, o.parent]), g.on(Item, (i) => [i.edition, i.id]))`,
		`const groupingInGroups = g.inclusion("groupingInGroups", g.hidden, g.on(GroupingItem, (gi) => [gi.edition, gi.id]), g.on(g.select(Item, (i) => g.eq(i.kind, ItemKind.value.group)), (i) => [i.edition, i.id]))`,
		`export const ${root} = g.schema("${root}", [Item, Outline, GroupingItem], [itemSlug, groupTitle, outlineItem, outlineParent, groupingInGroups])`,
		`export const loadCatalog = g.updateProgram(`,
		`  "loadCatalog",`,
		`  ${root},`,
		`  g.load,`,
		`  g.transition(${root}).params({ items: g.tuplesOf(Item), outlines: g.tuplesOf(Outline), groupings: g.tuplesOf(GroupingItem) }).changes((u, p) => [`,
		`    u.insert(Item, p.items),`,
		`    u.insert(Outline, p.outlines),`,
		`    u.insert(GroupingItem, p.groupings)`,
		`  ]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const Loader = g.principal(`,
		`  "loader",`,
		`  ${root},`,
		`  [],`,
		`  [],`,
		`  [loadCatalog],`,
		`  [],`,
		`  [],`,
		`  [g.policy(Item, g.allTuples), g.policy(Outline, g.allTuples), g.policy(GroupingItem, g.allTuples)],`,
		`  [],`,
		`  []`,
		`)`,
		`export const loaders = g.loginRole("loaders", ${root}, [Loader], 8, 30_000)`
	],
	"\n"
)

const appScript = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./catalog.schema.g.js"`,
		`const makeLayer = (deploymentId) => G.NodeDb.layer({`,
		`  login: T.loaders,`,
		`  deploymentId,`,
		`  reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE },`,
		`  credential: { tag: "Peer" },`,
		`  host: { tag: "LongLived" }`,
		`})`,
		`const who = G.principal(T.loaders.roles.loader, {})`,
		`const makeBatch = (edition, n) => {`,
		`  const items = []`,
		`  const outlines = []`,
		`  const groupings = []`,
		`  for (let i = 0; i < n; i++) {`,
		`    const id = "i_" + i`,
		`    const kind = i % 2 === 0 ? "group" : "leaf"`,
		`    items.push({ edition, id, slug: "s_" + i, kind, title: "t_" + i })`,
		`    outlines.push({ edition, item: id, parent: i === 0 ? id : "i_" + (i - 1) })`,
		`    if (kind === "group") groupings.push({ edition, id })`,
		`  }`,
		`  return [{ items, outlines, groupings }]`,
		`}`,
		`const describeDocs = (res) => {`,
		`  if (res._tag !== "Success") return [{ kind: "failure", tag: res.failure._tag }]`,
		`  if (res.success.tag !== "committed") return [{ kind: "other", tag: res.success.tag }]`,
		`  return res.success.documents.map((d) => {`,
		`    if (d.tag === "Applied") return { tag: "Applied" }`,
		`    const r = d.refusal`,
		`    if (r._tag === "DomainRefused") return { tag: "DomainRefused", schema: r.schema, domain: r.domain }`,
		`    const keys = r.violating?.tag === "Confirmed" ? r.violating.rows.map((row) => row.key) : []`,
		`    return { tag: r._tag, constraint: r.constraint, keys }`,
		`  })`,
		`}`,
		`// 1. Cold session: fresh layer, N = 4,000 items (10,000 staged rows) immediately`,
		`const coldLayer = makeLayer("load-plan-cold")`,
		`const coldRun = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("30 seconds"), Effect.provide(coldLayer))))`,
		`const coldStart = performance.now()`,
		`const cold4000Res = await coldRun(G.load(T.loadCatalog, {}, makeBatch("ed_cold", 4000), who))`,
		`const cold4000Ms = Math.round(performance.now() - coldStart)`,
		`// 2. Warm LongLived session: N = 50 -> N = 400 -> N = 4,000 on the SAME connection/layer`,
		`const warmLayer = makeLayer("load-plan-warm")`,
		`const warmRun = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("30 seconds"), Effect.provide(warmLayer))))`,
		`const warm50Res = await warmRun(G.load(T.loadCatalog, {}, makeBatch("ed_warm_50", 50), who))`,
		`const w400Start = performance.now()`,
		`const warm400Res = await warmRun(G.load(T.loadCatalog, {}, makeBatch("ed_warm_400", 400), who))`,
		`const warm400Ms = Math.round(performance.now() - w400Start)`,
		`const w4000Start = performance.now()`,
		`const warm4000Res = await warmRun(G.load(T.loadCatalog, {}, makeBatch("ed_warm_4000", 4000), who))`,
		`const warm4000Ms = Math.round(performance.now() - w4000Start)`,
		`// 3. Semantic parity & multi-pass fixpoint batch on the SAME warm session`,
		`const semDocs = [`,
		`  // doc 0: domain prepass refusal (uppercase invalid for KgId)`,
		`  { items: [{ edition: "ed_sem", id: "BAD_ID", slug: "s_bad", kind: "group", title: "t_bad" }], outlines: [], groupings: [] },`,
		`  // doc 1: valid group g1 + leaf l1 + outline + grouping`,
		`  {`,
		`    items: [`,
		`      { edition: "ed_sem", id: "g1", slug: "slug_g1", kind: "group", title: "title_g1" },`,
		`      { edition: "ed_sem", id: "l1", slug: "slug_l1", kind: "leaf", title: "title_l1" }`,
		`    ],`,
		`    outlines: [{ edition: "ed_sem", item: "l1", parent: "g1" }],`,
		`    groupings: [{ edition: "ed_sem", id: "g1" }]`,
		`  },`,
		`  // doc 2: cross-doc UniqueKey conflict on slug with doc 1`,
		`  { items: [{ edition: "ed_sem", id: "x2", slug: "slug_g1", kind: "leaf", title: "title_x2" }], outlines: [], groupings: [] },`,
		`  // doc 3: cross-doc partial UniqueKey conflict on group title with doc 1`,
		`  { items: [{ edition: "ed_sem", id: "x3", slug: "slug_x3", kind: "group", title: "title_g1" }], outlines: [], groupings: [] },`,
		`  // doc 4: leaf sharing doc 1's group title (allowed because partial key is group-only)`,
		`  { items: [{ edition: "ed_sem", id: "l4", slug: "slug_l4", kind: "leaf", title: "title_g1" }], outlines: [], groupings: [] },`,
		`  // doc 5: cross-doc KeyReplay conflict (same PK as doc 1 g1, different title)`,
		`  { items: [{ edition: "ed_sem", id: "g1", slug: "slug_g1", kind: "group", title: "title_changed" }], outlines: [], groupings: [] },`,
		`  // doc 6: filtered inclusion violation (GroupingItem pointing to leaf l1, not a group)`,
		`  { items: [], outlines: [], groupings: [{ edition: "ed_sem", id: "l1" }] },`,
		`  // doc 7: cross-doc inclusion referencing doc 1 g1 + adding g2 for doc 8`,
		`  {`,
		`    items: [{ edition: "ed_sem", id: "g2", slug: "slug_g2", kind: "group", title: "title_g2" }],`,
		`    outlines: [{ edition: "ed_sem", item: "g2", parent: "g1" }],`,
		`    groupings: [{ edition: "ed_sem", id: "g2" }]`,
		`  },`,
		`  // doc 8: cross-doc inclusion chain referencing doc 7 g2`,
		`  {`,
		`    items: [{ edition: "ed_sem", id: "l8", slug: "slug_l8", kind: "leaf", title: "title_l8" }],`,
		`    outlines: [{ edition: "ed_sem", item: "l8", parent: "g2" }],`,
		`    groupings: []`,
		`  },`,
		`  // doc 9: intra-document UniqueKey clash (two rows in same doc sharing slug)`,
		`  {`,
		`    items: [`,
		`      { edition: "ed_sem", id: "a9", slug: "slug_dup9", kind: "leaf", title: "t_a9" },`,
		`      { edition: "ed_sem", id: "b9", slug: "slug_dup9", kind: "leaf", title: "t_b9" }`,
		`    ],`,
		`    outlines: [],`,
		`    groupings: []`,
		`  },`,
		`  // doc 10: stored-table UniqueKey clash against already-committed ed_cold`,
		`  { items: [{ edition: "ed_cold", id: "extra_10", slug: "s_0", kind: "leaf", title: "t_extra_10" }], outlines: [], groupings: [] }`,
		`]`,
		`const semRes = await warmRun(G.load(T.loadCatalog, {}, semDocs, who))`,
		`const db = new pg.Client()`,
		`await db.connect()`,
		`const counts = (await db.query('SELECT edition, count(*)::int AS n FROM "${root}"."Item" GROUP BY edition ORDER BY edition')).rows`,
		`const semItems = (await db.query('SELECT id, kind, title FROM "${root}"."Item" WHERE edition = $1 ORDER BY id', ["ed_sem"])).rows`,
		`const semGroupings = (await db.query('SELECT id FROM "${root}"."GroupingItem" WHERE edition = $1 ORDER BY id', ["ed_sem"])).rows.map((r) => r.id)`,
		`const applyFn = (await db.query("SELECT prosrc FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'a\\_\\_%'")).rows[0]?.prosrc ?? ""`,
		`await db.end()`,
		`console.log(JSON.stringify({`,
		`  cold4000Docs: describeDocs(cold4000Res),`,
		`  warm50Docs: describeDocs(warm50Res),`,
		`  warm400Docs: describeDocs(warm400Res),`,
		`  warm4000Docs: describeDocs(warm4000Res),`,
		`  cold4000Ms,`,
		`  warm400Ms,`,
		`  warm4000Ms,`,
		`  semDocs: describeDocs(semRes),`,
		`  counts,`,
		`  semItems,`,
		`  semGroupings,`,
		`  hasWindowOver: applyFn.includes("OVER (PARTITION BY")`,
		`}))`
	],
	"\n"
)

const expectedSemDocs = [
	{ tag: "DomainRefused", schema: "LoadPlan", domain: "KgId" },
	{ tag: "Applied" },
	{
		tag: "Refused",
		constraint: "unique constraint LoadPlan.itemSlug",
		keys: [{ edition: "ed_sem", id: "x2" }]
	},
	{
		tag: "Refused",
		constraint: "unique constraint LoadPlan.groupTitle",
		keys: [{ edition: "ed_sem", id: "x3" }]
	},
	{ tag: "Applied" },
	{
		tag: "Refused",
		constraint: "key LoadPlan.Item",
		keys: [{ edition: "ed_sem", id: "g1" }]
	},
	{
		tag: "Refused",
		constraint: "constraint LoadPlan.groupingInGroups",
		keys: [{ edition: "ed_sem", id: "l1" }]
	},
	{ tag: "Applied" },
	{ tag: "Applied" },
	{
		tag: "Refused",
		constraint: "unique constraint LoadPlan.itemSlug",
		keys: [{ edition: "ed_sem", id: "b9" }]
	},
	{
		tag: "Refused",
		constraint: "unique constraint LoadPlan.itemSlug",
		keys: [{ edition: "ed_cold", id: "extra_10" }]
	}
] as const

export const loadStagePlansScaleLinearlyUnderPlanAdviceOff = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				"cold N=4,000 + warm LongLived N=50->400->4,000 + multi-law semantic parity under planAdvice off"
			])
		)
	),
	{
		needs: { db: Database.fresh(emptyDb), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* Effect.scoped(
							Effect.gen(function* () {
								const fs = yield* FileSystem.FileSystem
								const dir = yield* fs.makeTempDirectoryScoped({
									prefix: "grizzle-load-stage-plan-"
								})
								yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
								yield* fs.writeFileString(`${dir}/catalog.schema.ts`, schemaText)
								yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
								const cli = (argv: ReadonlyArray<string>) =>
									grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
								const generated = yield* cli(["generate", "grizzle.config.ts"])
								assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
								const drafted = yield* cli(["migrate", "new", "grizzle.config.ts", "init"])
								assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
								const applied = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
								assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
								const answered = yield* node(
									dir,
									appScript,
									[],
									clone.member,
									clone.name,
									asSuperuser
								)
								assert.equal(answered.status, 0, `the app: ${Arr.join(answered.lines, "; ")}`)
								const raw = printedJson(answered)
								if (typeof raw !== "object" || raw.tag !== "JsonObject") {
									assert.fail("app prints a JSON object")
								}
								const field = (name: string) => raw.members.get(name)
								assert.deepEqual(
									field("cold4000Docs"),
									jsonOf([{ tag: "Applied" }]),
									"cold N=4,000 commits"
								)
								assert.deepEqual(
									field("warm50Docs"),
									jsonOf([{ tag: "Applied" }]),
									"warm N=50 commits"
								)
								assert.deepEqual(
									field("warm400Docs"),
									jsonOf([{ tag: "Applied" }]),
									"warm N=400 commits"
								)
								assert.deepEqual(
									field("warm4000Docs"),
									jsonOf([{ tag: "Applied" }]),
									"warm N=4,000 commits"
								)
								assert.deepEqual(
									field("semDocs"),
									jsonOf(expectedSemDocs),
									"exact verdicts across domain prepass, UniqueKey, partial key, KeyReplay, filtered inclusion, intra-doc & stored clashes, and multi-pass chains"
								)
								assert.deepEqual(
									field("counts"),
									jsonOf([
										{ edition: "ed_cold", n: 4000 },
										{ edition: "ed_sem", n: 5 },
										{ edition: "ed_warm_400", n: 400 },
										{ edition: "ed_warm_4000", n: 4000 },
										{ edition: "ed_warm_50", n: 50 }
									]),
									"exact Item counts stored across all loads"
								)
								assert.deepEqual(
									field("semGroupings"),
									jsonOf(["g1", "g2"]),
									"exact surviving GroupingItem rows for ed_sem"
								)
								assert.equal(
									field("hasWindowOver"),
									true,
									"generated a__* uses window partitioning instead of stage-to-stage nested loops"
								)
								const numField = (name: string): number => {
									const v = field(name)
									assert.ok(
										v !== undefined && typeof v === "object" && v.tag === "JsonNumber",
										`${name} is a JsonNumber`
									)
									return Number(v.text)
								}
								const cold4000Ms = numField("cold4000Ms")
								const warm400Ms = numField("warm400Ms")
								const warm4000Ms = numField("warm4000Ms")
								assert.ok(
									cold4000Ms < load4000BoundMillis,
									`cold N=4,000 load took ${String(cold4000Ms)} ms, expected < ${String(load4000BoundMillis)} ms`
								)
								assert.ok(
									warm4000Ms < load4000BoundMillis,
									`warm LongLived N=4,000 load took ${String(warm4000Ms)} ms, expected < ${String(load4000BoundMillis)} ms`
								)
								const ratio = warm4000Ms / Math.max(warm400Ms, 1)
								assert.ok(
									ratio < tenXScalingMaxRatio,
									`warm scaling ratio t(4000)/t(400) = ${String(warm4000Ms)}/${String(warm400Ms)} = ${ratio.toFixed(1)}x, expected < ${String(tenXScalingMaxRatio)}x (non-quadratic)`
								)
							})
						).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, root)))
					})
				),
		oracle: {
			kind: "specification",
			name: "Lower.LoadLaws windowed stage lowering: O(N log N + N log M) scaling under planAdvice off on cold & warm sessions with exact per-call write parity"
		},
		box: "domain-typed Item/Outline/GroupingItem with UniqueKey, partial UniqueKey, KeyReplay, dual FKs, and filtered inclusion loaded at N=4,000 cold and N=50->400->4,000 warm under planAdvice off on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
