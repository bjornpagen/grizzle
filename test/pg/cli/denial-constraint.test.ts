/**
 * End-to-end verification of `g.denialConstraint` (single-arm joins, multi-arm `.rule(...)` unions,
 * antijoins across inserts and deletes, derived-aggregation denials, mutable updates, and migration
 * `LawCheck` enforcement) against the compiled engine and stock PostgreSQL 19.
 *
 * Oracle: Check.Catalogue (`DenialOf`), Logical.Build (`DenialIR`), Analysis.Catalogue (`DenialProbe`),
 * Plan.Catalogue (`denialArrivals` / `denialGainsAtKeys`), Lower.LawCheck (`denialCheckOf`),
 * Lower.Program (`refusalsOf`), and PostgreSQL 19 execution.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the denial constraint test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "denial-constraint",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Denials"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["denials.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

interface DenialSchemaOpts {
	readonly includeOverLimit: boolean
	readonly includeMultiArm: boolean
	readonly includeAntijoin: boolean
	readonly includeAggDenial: boolean
	readonly includeSumArmDenial: boolean
}

const denialSchema = (opts: DenialSchemaOpts): string => {
	const denials = Arr.filter(
		[
			opts.includeOverLimit
				? `g.denialConstraint("OverLimit", g.hidden, (r) => {
			const { b, i } = r.vars({ b: Bucket, i: Item })
			return r
				.atom(Bucket, { bucketId: b.bucketId, limitCost: b.limitCost })
				.atom(Item, { bucketId: b.bucketId, itemId: i.itemId, cost: i.cost })
				.select(g.gt(i.cost, b.limitCost))
				.project({ bucketId: b.bucketId, itemId: i.itemId })
		})`
				: "",
			opts.includeMultiArm
				? `g.denialConstraint("ForbiddenItem", g.hidden, (r) => {
			const { i, bn } = r.vars({ i: Item, bn: BannedItem })
			return r
				.atom(Item, { bucketId: i.bucketId, itemId: i.itemId })
				.atom(BannedItem, { itemId: i.itemId })
				.project({ bucketId: i.bucketId, itemId: i.itemId })
		}).rule((r) => {
			const { i, fr } = r.vars({ i: Item, fr: FrozenBucket })
			return r
				.atom(Item, { bucketId: i.bucketId, itemId: i.itemId })
				.atom(FrozenBucket, { bucketId: i.bucketId })
				.project({ bucketId: i.bucketId, itemId: i.itemId })
		})`
				: "",
			opts.includeAntijoin
				? `g.denialConstraint("UnapprovedOrder", g.hidden, (r) => {
			const { o } = r.vars({ o: Order })
			return r
				.atom(Order, { orderId: o.orderId })
				.select(r.antijoin(Approval, { orderId: o.orderId }))
				.project({ orderId: o.orderId })
		})`
				: "",
			opts.includeAggDenial
				? `g.denialConstraint("BucketSumOverCap", g.hidden, (r) => {
			const { b, t } = r.vars({ b: Bucket, t: BucketCostTotals })
			return r
				.atom(Bucket, { bucketId: b.bucketId, capTotal: b.capTotal })
				.atom(BucketCostTotals, { bucketId: b.bucketId, totalCost: t.totalCost })
				.select(g.gt(t.totalCost, b.capTotal))
				.project({ bucketId: b.bucketId })
		})`
				: "",
			opts.includeSumArmDenial
				? `g.denialConstraint("MissingRubric", g.hidden, (r) => {
			const { ts } = r.vars({ ts: TaskSpec })
			const arm = ScoringSpec.arm(ts.scoring, "rubric")
			const { rm } = r.vars({ rm: arm })
			return r
				.atom(TaskSpec, { groupId: ts.groupId, taskId: ts.taskId, scoring: ts.scoring })
				.atom(arm, { rubricId: rm.rubricId })
				.select(r.antijoin(Rubric, { groupId: ts.groupId, rubricId: rm.rubricId }))
				.project({ groupId: ts.groupId, taskId: ts.taskId, rubricId: rm.rubricId })
		})`
				: ""
		],
		Str.isNonEmpty
	)

	return `import * as g from "@bjornpagen/grizzle/schema"

const BucketKey = g.lockGroup("BucketKey", { bucketId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const OrderKey = g.lockGroup("OrderKey", { orderId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const RubricKey = g.lockGroup("RubricKey", { groupId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

const ScoringKind = g.enumeration("ScoringKind", ["exactMatch", "rubric"])
const ScoringSpec = g.sum(
	"ScoringSpec",
	ScoringKind,
	{
		exactMatch: {},
		rubric: { rubricId: g.int8 }
	},
	{ exactMatch: g.noCheck, rubric: g.noCheck }
)

export const Rubric = g.mutable(
	RubricKey,
	"Rubric",
	{ groupId: g.int8, rubricId: g.int8 },
	(r) => [r.groupId, r.rubricId]
)

export const TaskSpec = g.relationUnder(
	RubricKey,
	"TaskSpec",
	{ groupId: g.int8, taskId: g.int8, scoring: ScoringSpec },
	(t) => [t.groupId, t.taskId]
)

export const Bucket = g.mutable(
	BucketKey,
	"Bucket",
	{ bucketId: g.int8, limitCost: g.int4, capTotal: g.int8 },
	(b) => [b.bucketId]
)

export const Item = g.relationUnder(
	BucketKey,
	"Item",
	{ bucketId: g.int8, itemId: g.int8, cost: g.int4 },
	(i) => [i.bucketId, i.itemId]
)

export const BannedItem = g.relation(
	"BannedItem",
	{ itemId: g.int8 },
	(b) => [b.itemId]
)

export const FrozenBucket = g.relationUnder(
	BucketKey,
	"FrozenBucket",
	{ bucketId: g.int8 },
	(f) => [f.bucketId]
)

export const Order = g.mutable(
	OrderKey,
	"Order",
	{ orderId: g.int8, label: g.str.bytes(40) },
	(o) => [o.orderId]
)

export const Approval = g.mutable(
	OrderKey,
	"Approval",
	{ orderId: g.int8 },
	(a) => [a.orderId]
)

export const BucketCostTotals = g.derivedRelationKeyed(
	"BucketCostTotals",
	(r) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, { bucketId: i.bucketId, cost: i.cost })
			.project({ bucketId: i.bucketId, totalCost: r.sum(i.cost) })
	},
	(t) => [t.bucketId]
)

export const Denials = g.schema(
	"Denials",
	[Bucket, Item, BannedItem, FrozenBucket, Order, Approval, Rubric, TaskSpec, BucketCostTotals],
	[
		BucketKey,
		OrderKey,
		RubricKey,
		g.inclusion(
			"ItemBucket",
			g.hidden,
			g.on(Item, (i) => [i.bucketId]),
			g.on(Bucket, (b) => [b.bucketId])
		)${denials.length > 0 ? `,\n\t\t${Arr.join(denials, ",\n\t\t")}` : ""}
	]
)

export const saveBucketsAndItems = g.updateProgram(
	"saveBucketsAndItems",
	Denials,
	g.call,
	g
		.transition(Denials)
		.params({ buckets: g.tuplesOf(Bucket), items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Bucket, p.buckets), u.insert(Item, p.items)]),
	[],
	[],
	() => []
)

export const addItems = g.updateProgram(
	"addItems",
	Denials,
	g.call,
	g
		.transition(Denials)
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[],
	() => []
)

export const updateBucket = g.updateProgram(
	"updateBucket",
	Denials,
	g.call,
	g
		.transition(Denials)
		.params({ buckets: g.tuplesOf(Bucket) })
		.changes((u, p) => [u.update(Bucket, p.buckets)]),
	[],
	[],
	() => []
)

export const banItems = g.updateProgram(
	"banItems",
	Denials,
	g.call,
	g
		.transition(Denials)
		.params({ banned: g.tuplesOf(BannedItem) })
		.changes((u, p) => [u.insert(BannedItem, p.banned)]),
	[],
	[],
	() => []
)

export const freezeBuckets = g.updateProgram(
	"freezeBuckets",
	Denials,
	g.call,
	g
		.transition(Denials)
		.params({ frozen: g.tuplesOf(FrozenBucket) })
		.changes((u, p) => [u.insert(FrozenBucket, p.frozen)]),
	[],
	[],
	() => []
)

export const saveOrders = g.updateProgram(
	"saveOrders",
	Denials,
	g.call,
	g
		.transition(Denials)
		.params({ orders: g.tuplesOf(Order), approvals: g.tuplesOf(Approval) })
		.changes((u, p) => [u.insert(Order, p.orders), u.insert(Approval, p.approvals)]),
	[],
	[],
	() => []
)

export const revokeApprovals = g.updateProgram(
	"revokeApprovals",
	Denials,
	g.call,
	g
		.transition(Denials)
		.params({ approvals: g.keysOf(Approval) })
		.changes((u, p) => [u.delete(Approval, p.approvals)]),
	[],
	[],
	() => []
)

export const saveTasksAndRubrics = g.updateProgram(
	"saveTasksAndRubrics",
	Denials,
	g.call,
	g
		.transition(Denials)
		.params({ rubrics: g.tuplesOf(Rubric), tasks: g.tuplesOf(TaskSpec) })
		.changes((u, p) => [u.insert(Rubric, p.rubrics), u.insert(TaskSpec, p.tasks)]),
	[],
	[],
	() => []
)

export const deleteRubrics = g.updateProgram(
	"deleteRubrics",
	Denials,
	g.call,
	g
		.transition(Denials)
		.params({ rubrics: g.keysOf(Rubric) })
		.changes((u, p) => [u.delete(Rubric, p.rubrics)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	Denials,
	[],
	[],
	[
		saveBucketsAndItems,
		addItems,
		updateBucket,
		banItems,
		freezeBuckets,
		saveOrders,
		revokeApprovals,
		saveTasksAndRubrics,
		deleteRubrics
	],
	[],
	[],
	[
		g.policy(Bucket, g.allTuples),
		g.policy(Item, g.allTuples),
		g.policy(BannedItem, g.allTuples),
		g.policy(FrozenBucket, g.allTuples),
		g.policy(Order, g.allTuples),
		g.policy(Approval, g.allTuples),
		g.policy(Rubric, g.allTuples),
		g.policy(TaskSpec, g.allTuples)
	],
	[],
	[]
)

export const denials_app = g.loginRole("denials_app", Denials, [writer], 4, 10_000)
`
}

const runnerScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/denials.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const req = JSON.parse(rawInput)
const who = G.principal(T.denials_app.roles.writer, {})
const layer = G.NodeDb.layer({
	login: T.denials_app,
	deploymentId: "denial-constraint",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const runOp = () => {
	if (req.op === "saveBucketsAndItems") {
		return G.write(T.saveBucketsAndItems, {
			buckets: req.buckets.map((b) => ({ bucketId: BigInt(b.bucketId), limitCost: b.limitCost, capTotal: BigInt(b.capTotal) })),
			items: req.items.map((i) => ({ bucketId: BigInt(i.bucketId), itemId: BigInt(i.itemId), cost: i.cost }))
		}, who)
	}
	if (req.op === "addItems") {
		return G.write(T.addItems, {
			items: req.items.map((i) => ({ bucketId: BigInt(i.bucketId), itemId: BigInt(i.itemId), cost: i.cost }))
		}, who)
	}
	if (req.op === "updateBucket") {
		return G.write(T.updateBucket, {
			buckets: req.buckets.map((b) => ({ bucketId: BigInt(b.bucketId), limitCost: b.limitCost, capTotal: BigInt(b.capTotal) }))
		}, who)
	}
	if (req.op === "banItems") {
		return G.write(T.banItems, {
			banned: req.banned.map((b) => ({ itemId: BigInt(b.itemId) }))
		}, who)
	}
	if (req.op === "freezeBuckets") {
		return G.write(T.freezeBuckets, {
			frozen: req.frozen.map((f) => ({ bucketId: BigInt(f.bucketId) }))
		}, who)
	}
	if (req.op === "saveOrders") {
		return G.write(T.saveOrders, {
			orders: req.orders.map((o) => ({ orderId: BigInt(o.orderId), label: o.label })),
			approvals: req.approvals.map((a) => ({ orderId: BigInt(a.orderId) }))
		}, who)
	}
	if (req.op === "revokeApprovals") {
		return G.write(T.revokeApprovals, {
			approvals: req.approvals.map((a) => ({ orderId: BigInt(a.orderId) }))
		}, who)
	}
	if (req.op === "saveTasksAndRubrics") {
		return G.write(T.saveTasksAndRubrics, {
			rubrics: req.rubrics.map((r) => ({ groupId: BigInt(r.groupId), rubricId: BigInt(r.rubricId) })),
			tasks: req.tasks.map((t) => ({
				groupId: BigInt(t.groupId),
				taskId: BigInt(t.taskId),
				scoring: t.scoring.tag === "rubric"
					? { tag: "rubric", rubricId: BigInt(t.scoring.rubricId) }
					: { tag: "exactMatch" }
			}))
		}, who)
	}
	if (req.op === "deleteRubrics") {
		return G.write(T.deleteRubrics, {
			rubrics: req.rubrics.map((r) => ({ groupId: BigInt(r.groupId), rubricId: BigInt(r.rubricId) }))
		}, who)
	}
	throw new Error("unknown op " + req.op)
}

const normalizeKey = (k) =>
	Object.fromEntries(Object.entries(k).map(([name, val]) => [name, typeof val === "bigint" ? Number(val) : val]))

const r = await Effect.runPromise(
	Effect.result(runOp()).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer))
)
if (r._tag === "Success") {
	console.log(JSON.stringify({ ok: true }))
} else {
	const e = r.failure
	const keys = e.violating?.tag === "Confirmed" ? e.violating.rows.map((row) => normalizeKey(row.key)) : []
	console.log(JSON.stringify({ ok: false, tag: e._tag, constraint: e.constraint ?? null, keys }))
}
`

const runCli = Effect.fn("runCli")(function* (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) {
	const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
	assert.equal(ran.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "\n")}`)
	return ran
})

const scenarioNames = [
	"valid-multi-table-commits",
	"join-denial-insert-and-update-refused",
	"multi-arm-denial-both-arms-enforced",
	"antijoin-denial-insert-and-delete-enforced",
	"aggregation-denial-over-derived-sum-enforced",
	"sum-arm-denial-enforced",
	"migration-law-check-enforced"
] as const

type DenialScenario = (typeof scenarioNames)[number]

const scenarioBox = finite<DenialScenario>((source) => source.draw(element(scenarioNames)))

export const denialConstraintsEnforcedAtCommitOnPg19 = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioNames] satisfies ReadonlyArray<Reached<DenialScenario>>,
	check:
		({ db, checkout }, c: Case<DenialScenario>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-denial-pg-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

					const fullOpts: DenialSchemaOpts = {
						includeOverLimit: true,
						includeMultiArm: true,
						includeAntijoin: true,
						includeAggDenial: true,
						includeSumArmDenial: true
					}

					const script = runnerScript(checkoutRoot, dir)
					const call = (payload: unknown) =>
						Effect.map(
							node(dir, script, [JSON.stringify(payload)], member, database, asSuperuser),
							(ran) => {
								assert.equal(
									ran.status,
									0,
									`runner exited ${ran.status}: ${Arr.join(ran.lines, "\n")}`
								)
								return Arr.join(ran.lines, "\n")
							}
						)

					if (scenario === "migration-law-check-enforced") {
						yield* fs.writeFileString(
							`${dir}/denials.schema.ts`,
							denialSchema({ ...fullOpts, includeOverLimit: false })
						)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "v1"],
							member,
							database
						)
						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)

						const seed = yield* call({
							op: "saveBucketsAndItems",
							buckets: [{ bucketId: 1, limitCost: 10, capTotal: 100 }],
							items: [{ bucketId: 1, itemId: 10, cost: 25 }]
						})
						assert.ok(Str.includes('"ok":true')(seed), `v1 seed commits: ${seed}`)

						yield* fs.writeFileString(`${dir}/denials.schema.ts`, denialSchema(fullOpts))
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "v2"],
							member,
							database
						)
						const refusedApply = yield* grizzle(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database,
							asSuperuser
						)
						assert.ok(refusedApply.status !== 0, "migrating OverLimit onto broken row must fail")
						assert.ok(
							Str.includes("OverLimit")(Arr.join(refusedApply.lines, "\n")),
							`migration refusal names OverLimit: ${Arr.join(refusedApply.lines, "\n")}`
						)

						const repair = yield* call({
							op: "updateBucket",
							buckets: [{ bucketId: 1, limitCost: 30, capTotal: 100 }]
						})
						assert.ok(Str.includes('"ok":true')(repair), `repair commits: ${repair}`)

						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)
						return
					}

					yield* fs.writeFileString(`${dir}/denials.schema.ts`, denialSchema(fullOpts))
					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "new", "grizzle.config.ts", "init"],
						member,
						database
					)
					yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "grizzle.config.ts", "--lock-wait", "5"],
						member,
						database
					)

					switch (scenario) {
						case "valid-multi-table-commits": {
							const out1 = yield* call({
								op: "saveBucketsAndItems",
								buckets: [{ bucketId: 1, limitCost: 50, capTotal: 100 }],
								items: [
									{ bucketId: 1, itemId: 1, cost: 40 },
									{ bucketId: 1, itemId: 2, cost: 50 }
								]
							})
							assert.ok(Str.includes('"ok":true')(out1), `valid buckets+items commit: ${out1}`)
							const out2 = yield* call({
								op: "saveOrders",
								orders: [{ orderId: 7, label: "approved" }],
								approvals: [{ orderId: 7 }]
							})
							assert.ok(Str.includes('"ok":true')(out2), `valid order+approval commit: ${out2}`)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "bucketId", "itemId", cost FROM "Denials"."Item" ORDER BY "itemId"`
								),
								["1|1|40", "1|2|50"]
							)
							return
						}
						case "join-denial-insert-and-update-refused": {
							const badInsert = yield* call({
								op: "saveBucketsAndItems",
								buckets: [{ bucketId: 2, limitCost: 10, capTotal: 100 }],
								items: [{ bucketId: 2, itemId: 99, cost: 11 }]
							})
							assert.ok(
								Str.includes("constraint Denials.OverLimit")(badInsert) &&
									Str.includes('"bucketId":2,"itemId":99')(badInsert),
								`insert violating OverLimit names constraint and exact violation key: ${badInsert}`
							)
							assert.deepEqual(
								yield* rows(member, database, `SELECT "bucketId" FROM "Denials"."Bucket"`),
								[]
							)

							const seed = yield* call({
								op: "saveBucketsAndItems",
								buckets: [{ bucketId: 2, limitCost: 20, capTotal: 100 }],
								items: [{ bucketId: 2, itemId: 5, cost: 15 }]
							})
							assert.ok(Str.includes('"ok":true')(seed))

							const badUpdate = yield* call({
								op: "updateBucket",
								buckets: [{ bucketId: 2, limitCost: 10, capTotal: 100 }]
							})
							assert.ok(
								Str.includes("constraint Denials.OverLimit")(badUpdate) &&
									Str.includes('"bucketId":2,"itemId":5')(badUpdate),
								`update lowering limitCost below existing item refused: ${badUpdate}`
							)
							return
						}
						case "multi-arm-denial-both-arms-enforced": {
							const seed = yield* call({
								op: "saveBucketsAndItems",
								buckets: [{ bucketId: 3, limitCost: 50, capTotal: 100 }],
								items: [{ bucketId: 3, itemId: 30, cost: 10 }]
							})
							assert.ok(Str.includes('"ok":true')(seed))

							const badBan = yield* call({
								op: "banItems",
								banned: [{ itemId: 30 }]
							})
							assert.ok(
								Str.includes("constraint Denials.ForbiddenItem")(badBan) &&
									Str.includes('"bucketId":3,"itemId":30')(badBan),
								`arm 1 (BannedItem) refused with exact violation key: ${badBan}`
							)

							const badFreeze = yield* call({
								op: "freezeBuckets",
								frozen: [{ bucketId: 3 }]
							})
							assert.ok(
								Str.includes("constraint Denials.ForbiddenItem")(badFreeze) &&
									Str.includes('"bucketId":3,"itemId":30')(badFreeze),
								`arm 2 (FrozenBucket) refused with exact violation key: ${badFreeze}`
							)

							const okBan = yield* call({ op: "banItems", banned: [{ itemId: 404 }] })
							assert.ok(Str.includes('"ok":true')(okBan))
							const badItemIntoBanned = yield* call({
								op: "addItems",
								items: [{ bucketId: 3, itemId: 404, cost: 5 }]
							})
							assert.ok(
								Str.includes("constraint Denials.ForbiddenItem")(badItemIntoBanned) &&
									Str.includes('"bucketId":3,"itemId":404')(badItemIntoBanned),
								`inserting already-banned item refused: ${badItemIntoBanned}`
							)
							return
						}
						case "antijoin-denial-insert-and-delete-enforced": {
							const badOrder = yield* call({
								op: "saveOrders",
								orders: [{ orderId: 41, label: "missing-approval" }],
								approvals: []
							})
							assert.ok(
								Str.includes("constraint Denials.UnapprovedOrder")(badOrder) &&
									Str.includes('"orderId":41')(badOrder),
								`unapproved order refused with exact key: ${badOrder}`
							)

							const okOrder = yield* call({
								op: "saveOrders",
								orders: [{ orderId: 42, label: "approved" }],
								approvals: [{ orderId: 42 }]
							})
							assert.ok(Str.includes('"ok":true')(okOrder))

							const badRevoke = yield* call({
								op: "revokeApprovals",
								approvals: [{ orderId: 42 }]
							})
							assert.ok(
								Str.includes("constraint Denials.UnapprovedOrder")(badRevoke) &&
									Str.includes('"orderId":42')(badRevoke),
								`deleting Approval while Order exists refused: ${badRevoke}`
							)
							return
						}
						case "aggregation-denial-over-derived-sum-enforced": {
							const badBatch = yield* call({
								op: "saveBucketsAndItems",
								buckets: [{ bucketId: 5, limitCost: 60, capTotal: 100 }],
								items: [
									{ bucketId: 5, itemId: 1, cost: 60 },
									{ bucketId: 5, itemId: 2, cost: 50 }
								]
							})
							assert.ok(
								Str.includes("constraint Denials.BucketSumOverCap")(badBatch) &&
									Str.includes('"bucketId":5')(badBatch),
								`initial batch exceeding derived sum cap refused: ${badBatch}`
							)

							const okSeed = yield* call({
								op: "saveBucketsAndItems",
								buckets: [{ bucketId: 5, limitCost: 60, capTotal: 100 }],
								items: [{ bucketId: 5, itemId: 1, cost: 60 }]
							})
							assert.ok(Str.includes('"ok":true')(okSeed))

							const badAppend = yield* call({
								op: "addItems",
								items: [{ bucketId: 5, itemId: 2, cost: 41 }]
							})
							assert.ok(
								Str.includes("constraint Denials.BucketSumOverCap")(badAppend) &&
									Str.includes('"bucketId":5')(badAppend),
								`subsequent append pushing sum over cap refused: ${badAppend}`
							)

							const exactAppend = yield* call({
								op: "addItems",
								items: [{ bucketId: 5, itemId: 2, cost: 40 }]
							})
							assert.ok(Str.includes('"ok":true')(exactAppend), `exact cap commits: ${exactAppend}`)
							return
						}
						case "sum-arm-denial-enforced": {
							const okExact = yield* call({
								op: "saveTasksAndRubrics",
								rubrics: [],
								tasks: [{ groupId: 10, taskId: 1, scoring: { tag: "exactMatch" } }]
							})
							assert.ok(
								Str.includes('"ok":true')(okExact),
								`exactMatch task commits without rubric: ${okExact}`
							)

							const badRubric = yield* call({
								op: "saveTasksAndRubrics",
								rubrics: [],
								tasks: [{ groupId: 10, taskId: 2, scoring: { tag: "rubric", rubricId: 77 } }]
							})
							assert.ok(
								Str.includes("constraint Denials.MissingRubric")(badRubric) &&
									Str.includes('"groupId":10,"rubricId":77,"taskId":2')(badRubric),
								`rubric arm without Rubric row refused with exact violation key: ${badRubric}`
							)

							const okRubric = yield* call({
								op: "saveTasksAndRubrics",
								rubrics: [{ groupId: 10, rubricId: 77 }],
								tasks: [{ groupId: 10, taskId: 2, scoring: { tag: "rubric", rubricId: 77 } }]
							})
							assert.ok(
								Str.includes('"ok":true')(okRubric),
								`task with matching Rubric commits: ${okRubric}`
							)

							const badDeleteRubric = yield* call({
								op: "deleteRubrics",
								rubrics: [{ groupId: 10, rubricId: 77 }]
							})
							assert.ok(
								Str.includes("constraint Denials.MissingRubric")(badDeleteRubric) &&
									Str.includes('"groupId":10,"rubricId":77,"taskId":2')(badDeleteRubric),
								`deleting referenced Rubric refused via sum-arm antijoin denial: ${badDeleteRubric}`
							)
							return
						}
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "g.denialConstraint enforced at COMMIT on PostgreSQL 19 across joins, multi-arm .rule unions, antijoins (inserts and deletes), derived aggregations, sum-arm atoms, updates, and migration LawChecks"
	},
	box: "(scenario: 7 PG19 denial constraint execution & migration scenarios)",
	kept: [],
	kills: []
})
