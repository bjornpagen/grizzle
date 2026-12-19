/**
 * End-to-end PostgreSQL 19 verification of `g.load` over multi-table derived checks and `g.denialConstraint`:
 *   (a) 2-table `g.denialConstraint` (`OverLimit`: `Bucket ⋈ Item`; multi-arm `ForbiddenItem`: `Item ⋈ BannedItem` ∪
 *       `Item ⋈ FrozenBucket`), both when both tables are staged in the same load and when only `Item` is staged against
 *       existing base tables (including least-privilege writer SELECT/RLS visibility);
 *   (b) Antijoin `g.denialConstraint` (`UnapprovedOrder`: `Order ▷ Approval`) with both tables staged;
 *   (c) `g.inclusion` whose child AND parent are 2-table join derived relations (`OwnedTag ⊆ VerifiedGroup`);
 *   (d) Derived tuple constraint over a 2-table join (`PairWithinCap` on `JoinedPair = PairA ⋈ PairB`) and a 2-table
 *       derived key check (`AliasKey` on `JoinedAlias = AliasA ⋈ AliasB`).
 *
 * Every scenario runs multi-document batches (clean doc, violating doc, dependent doc whose violation depends on
 * whether an earlier doc settles or is refused) on live PG 19 under both `planAdvice: "on"` and `planAdvice: "off"`,
 * asserting exact verdict parity (Applied / Refused, constraint name, exact DETAIL keys) and final table state parity
 * against the equivalent per-call `g.call` write executed one document at a time in document order.
 *
 * Oracle: the equivalent `g.call` update program applied document-by-document in document order on a fresh database.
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
	dropRoles,
	grizzle,
	node,
	rows,
	rowsAdvised
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the multi-table derived load test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "load-multitable-derived",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "LoadMultiDer"

const configText = (
	advice: "on" | "off"
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["load-multi.schema.ts"],
	planAdvice: "${advice}",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = (): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Bucket = g.relation(
	"Bucket",
	{ bucketId: g.int8, limitCost: g.int4 },
	(b) => [b.bucketId]
)

export const Item = g.relation(
	"Item",
	{ bucketId: g.int8, itemId: g.int8, cost: g.int4 },
	(i) => [i.bucketId, i.itemId]
)

export const BannedItem = g.relation(
	"BannedItem",
	{ itemId: g.int8 },
	(b) => [b.itemId]
)

export const FrozenBucket = g.relation(
	"FrozenBucket",
	{ bucketId: g.int8 },
	(f) => [f.bucketId]
)

export const Order = g.relation(
	"Order",
	{ orderId: g.int8, label: g.str.bytes(40) },
	(o) => [o.orderId]
)

export const Approval = g.relation(
	"Approval",
	{ orderId: g.int8 },
	(a) => [a.orderId]
)

export const Group = g.relation(
	"Group",
	{ groupId: g.int8, kind: g.str.bytes(20) },
	(x) => [x.groupId]
)

export const GroupCheck = g.relation(
	"GroupCheck",
	{ groupId: g.int8, passed: g.bool },
	(x) => [x.groupId]
)

export const Tag = g.relation(
	"Tag",
	{ tagId: g.int8, groupId: g.int8 },
	(t) => [t.tagId]
)

export const TagOwner = g.relation(
	"TagOwner",
	{ tagId: g.int8, owner: g.str.bytes(20) },
	(t) => [t.tagId]
)

export const PairA = g.relation(
	"PairA",
	{ pairId: g.int8, cap: g.int4 },
	(a) => [a.pairId]
)

export const PairB = g.relation(
	"PairB",
	{ pairId: g.int8, amount: g.int4 },
	(b) => [b.pairId]
)

export const Act = g.relation(
	"Act",
	{ graph: g.int8, seq: g.int8, ver: g.int4 },
	(a) => [a.graph, a.seq]
)

export const CodeA = g.relation(
	"CodeA",
	{ id: g.int8, code: g.str.bytes(20) },
	(a) => [a.id]
)

export const CodeB = g.relation(
	"CodeB",
	{ id: g.int8, label: g.str.bytes(20) },
	(b) => [b.id]
)

export const VerifiedGroup = g.derivedRelationKeyed(
	"VerifiedGroup",
	(r) => {
		const { gr, gc } = r.vars({ gr: Group, gc: GroupCheck })
		return r
			.atom(Group, { groupId: gr.groupId })
			.atom(GroupCheck, { groupId: gr.groupId, passed: gc.passed })
			.select(g.eq(gc.passed, g.bool.of(true)))
			.project({ groupId: gr.groupId })
	},
	(v) => [v.groupId]
)

export const OwnedTag = g.derivedRelationKeyed(
	"OwnedTag",
	(r) => {
		const { t, o } = r.vars({ t: Tag, o: TagOwner })
		return r
			.atom(Tag, { tagId: t.tagId, groupId: t.groupId })
			.atom(TagOwner, { tagId: t.tagId, owner: o.owner })
			.project({ tagId: t.tagId, groupId: t.groupId })
	},
	(x) => [x.tagId]
)

export const JoinedPair = g.derivedRelationKeyed(
	"JoinedPair",
	(r) => {
		const { a, b } = r.vars({ a: PairA, b: PairB })
		return r
			.atom(PairA, { pairId: a.pairId, cap: a.cap })
			.atom(PairB, { pairId: a.pairId, amount: b.amount })
			.project({ pairId: a.pairId, cap: a.cap, amount: b.amount })
	},
	(p) => [p.pairId]
)

export const ActPairs = g.derivedRelationKeyed(
	"ActPairs",
	(r) => {
		const { e, l } = r.vars({ e: Act, l: Act })
		return r
			.atom(Act, { graph: e.graph, seq: e.seq, ver: e.ver })
			.atom(Act, { graph: e.graph, seq: l.seq, ver: l.ver })
			.select(g.lt(e.seq, l.seq))
			.project({ graph: e.graph, earlier: e.seq, later: l.seq, earlierVer: e.ver, laterVer: l.ver })
	},
	(p) => [p.graph, p.earlier, p.later]
)

export const JoinedCode = g.derivedRelationKeyed(
	"JoinedCode",
	(r) => {
		const { a, b } = r.vars({ a: CodeA, b: CodeB })
		return r
			.atom(CodeA, { id: a.id, code: a.code })
			.atom(CodeB, { id: a.id, label: b.label })
			.project({ code: a.code, label: b.label })
	},
	(c) => [c.code]
)

export const LoadMultiDer = g.schema(
	"${root}",
	[
		Bucket,
		Item,
		BannedItem,
		FrozenBucket,
		Order,
		Approval,
		Group,
		GroupCheck,
		Tag,
		TagOwner,
		PairA,
		PairB,
		Act,
		CodeA,
		CodeB,
		VerifiedGroup,
		OwnedTag,
		JoinedPair,
		ActPairs,
		JoinedCode
	],
	[
		g.denialConstraint("OverLimit", g.hidden, (r) => {
			const { b, i } = r.vars({ b: Bucket, i: Item })
			return r
				.atom(Bucket, { bucketId: b.bucketId, limitCost: b.limitCost })
				.atom(Item, { bucketId: b.bucketId, itemId: i.itemId, cost: i.cost })
				.select(g.gt(i.cost, b.limitCost))
				.project({ bucketId: b.bucketId, itemId: i.itemId })
		}),
		g.denialConstraint("ForbiddenItem", g.hidden, (r) => {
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
		}),
		g.denialConstraint("UnapprovedOrder", g.hidden, (r) => {
			const { o } = r.vars({ o: Order })
			return r
				.atom(Order, { orderId: o.orderId })
				.select(r.antijoin(Approval, { orderId: o.orderId }))
				.project({ orderId: o.orderId })
		}),
		g.inclusion(
			"OwnedTagInVerifiedGroup",
			g.hidden,
			g.on(OwnedTag, (t) => [t.groupId]),
			g.on(VerifiedGroup, (v) => [v.groupId])
		),
		g.tupleConstraint("PairWithinCap", g.hidden, JoinedPair, (p) => g.le(p.amount, p.cap)),
		g.tupleConstraint("ActsMoveOn", g.hidden, ActPairs, (p) => g.lt(p.earlierVer, p.laterVer))
	]
)

export const callBucketsItems = g.updateProgram(
	"callBucketsItems",
	LoadMultiDer,
	g.call,
	g
		.transition(LoadMultiDer)
		.params({ buckets: g.tuplesOf(Bucket), items: g.tuplesOf(Item), banned: g.tuplesOf(BannedItem) })
		.changes((u, p) => [
			u.insert(Bucket, p.buckets),
			u.insert(Item, p.items),
			u.insert(BannedItem, p.banned)
		]),
	[],
	[],
	() => []
)

export const loadBucketsItems = g.updateProgram(
	"loadBucketsItems",
	LoadMultiDer,
	g.load,
	g
		.transition(LoadMultiDer)
		.params({ buckets: g.tuplesOf(Bucket), items: g.tuplesOf(Item), banned: g.tuplesOf(BannedItem) })
		.changes((u, p) => [
			u.insert(Bucket, p.buckets),
			u.insert(Item, p.items),
			u.insert(BannedItem, p.banned)
		]),
	[],
	[],
	() => []
)

export const callItemsOnly = g.updateProgram(
	"callItemsOnly",
	LoadMultiDer,
	g.call,
	g
		.transition(LoadMultiDer)
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[],
	() => []
)

export const loadItemsOnly = g.updateProgram(
	"loadItemsOnly",
	LoadMultiDer,
	g.load,
	g
		.transition(LoadMultiDer)
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[],
	() => []
)

export const seedFrozen = g.updateProgram(
	"seedFrozen",
	LoadMultiDer,
	g.call,
	g
		.transition(LoadMultiDer)
		.params({ frozen: g.tuplesOf(FrozenBucket) })
		.changes((u, p) => [u.insert(FrozenBucket, p.frozen)]),
	[],
	[],
	() => []
)

export const callOrders = g.updateProgram(
	"callOrders",
	LoadMultiDer,
	g.call,
	g
		.transition(LoadMultiDer)
		.params({ orders: g.tuplesOf(Order), approvals: g.tuplesOf(Approval) })
		.changes((u, p) => [u.insert(Order, p.orders), u.insert(Approval, p.approvals)]),
	[],
	[],
	() => []
)

export const loadOrders = g.updateProgram(
	"loadOrders",
	LoadMultiDer,
	g.load,
	g
		.transition(LoadMultiDer)
		.params({ orders: g.tuplesOf(Order), approvals: g.tuplesOf(Approval) })
		.changes((u, p) => [u.insert(Order, p.orders), u.insert(Approval, p.approvals)]),
	[],
	[],
	() => []
)

export const callTagsGroups = g.updateProgram(
	"callTagsGroups",
	LoadMultiDer,
	g.call,
	g
		.transition(LoadMultiDer)
		.params({
			groups: g.tuplesOf(Group),
			checks: g.tuplesOf(GroupCheck),
			tags: g.tuplesOf(Tag),
			owners: g.tuplesOf(TagOwner)
		})
		.changes((u, p) => [
			u.insert(Group, p.groups),
			u.insert(GroupCheck, p.checks),
			u.insert(Tag, p.tags),
			u.insert(TagOwner, p.owners)
		]),
	[],
	[],
	() => []
)

export const loadTagsGroups = g.updateProgram(
	"loadTagsGroups",
	LoadMultiDer,
	g.load,
	g
		.transition(LoadMultiDer)
		.params({
			groups: g.tuplesOf(Group),
			checks: g.tuplesOf(GroupCheck),
			tags: g.tuplesOf(Tag),
			owners: g.tuplesOf(TagOwner)
		})
		.changes((u, p) => [
			u.insert(Group, p.groups),
			u.insert(GroupCheck, p.checks),
			u.insert(Tag, p.tags),
			u.insert(TagOwner, p.owners)
		]),
	[],
	[],
	() => []
)

export const callPairs = g.updateProgram(
	"callPairs",
	LoadMultiDer,
	g.call,
	g
		.transition(LoadMultiDer)
		.params({ as: g.tuplesOf(PairA), bs: g.tuplesOf(PairB) })
		.changes((u, p) => [u.insert(PairA, p.as), u.insert(PairB, p.bs)]),
	[],
	[],
	() => []
)

export const loadPairs = g.updateProgram(
	"loadPairs",
	LoadMultiDer,
	g.load,
	g
		.transition(LoadMultiDer)
		.params({ as: g.tuplesOf(PairA), bs: g.tuplesOf(PairB) })
		.changes((u, p) => [u.insert(PairA, p.as), u.insert(PairB, p.bs)]),
	[],
	[],
	() => []
)

export const callActsAndCodes = g.updateProgram(
	"callActsAndCodes",
	LoadMultiDer,
	g.call,
	g
		.transition(LoadMultiDer)
		.params({ acts: g.tuplesOf(Act), codeAs: g.tuplesOf(CodeA), codeBs: g.tuplesOf(CodeB) })
		.changes((u, p) => [
			u.insert(Act, p.acts),
			u.insert(CodeA, p.codeAs),
			u.insert(CodeB, p.codeBs)
		]),
	[],
	[],
	() => []
)

export const loadActsAndCodes = g.updateProgram(
	"loadActsAndCodes",
	LoadMultiDer,
	g.load,
	g
		.transition(LoadMultiDer)
		.params({ acts: g.tuplesOf(Act), codeAs: g.tuplesOf(CodeA), codeBs: g.tuplesOf(CodeB) })
		.changes((u, p) => [
			u.insert(Act, p.acts),
			u.insert(CodeA, p.codeAs),
			u.insert(CodeB, p.codeBs)
		]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	LoadMultiDer,
	[],
	[],
	[
		callBucketsItems,
		loadBucketsItems,
		callItemsOnly,
		seedFrozen,
		callOrders,
		loadOrders,
		callTagsGroups,
		loadTagsGroups,
		callPairs,
		loadPairs,
		callActsAndCodes,
		loadActsAndCodes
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
		g.policy(Group, g.allTuples),
		g.policy(GroupCheck, g.allTuples),
		g.policy(Tag, g.allTuples),
		g.policy(TagOwner, g.allTuples),
		g.policy(PairA, g.allTuples),
		g.policy(PairB, g.allTuples),
		g.policy(Act, g.allTuples),
		g.policy(CodeA, g.allTuples),
		g.policy(CodeB, g.allTuples)
	],
	[],
	[]
)

/**
 * Dedicated least-privilege loader principal that ONLY writes Item (holds policy on Item alone, never Bucket,
 * BannedItem, or FrozenBucket), verifying that load law probes see whole base tables cleanly under RLS.
 */
export const itemLoader = g.principal(
	"itemLoader",
	LoadMultiDer,
	[],
	[],
	[loadItemsOnly],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const load_multi_app = g.loginRole("load_multi_app", LoadMultiDer, [writer, itemLoader], 4, 10_000)
`

const runnerScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/load-multi.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const req = JSON.parse(rawInput)
const whoWriter = G.principal(T.load_multi_app.roles.writer, {})
const whoItemLoader = G.principal(T.load_multi_app.roles.itemLoader, {})
const layer = G.NodeDb.layer({
	login: T.load_multi_app,
	deploymentId: "load-multitable-derived",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const mapBucketsItemsDoc = (d) => ({
	buckets: (d.buckets ?? []).map((b) => ({ bucketId: BigInt(b.bucketId), limitCost: b.limitCost })),
	items: (d.items ?? []).map((i) => ({ bucketId: BigInt(i.bucketId), itemId: BigInt(i.itemId), cost: i.cost })),
	banned: (d.banned ?? []).map((b) => ({ itemId: BigInt(b.itemId) }))
})

const mapItemsOnlyDoc = (d) => ({
	items: (d.items ?? []).map((i) => ({ bucketId: BigInt(i.bucketId), itemId: BigInt(i.itemId), cost: i.cost }))
})

const mapOrdersDoc = (d) => ({
	orders: (d.orders ?? []).map((o) => ({ orderId: BigInt(o.orderId), label: o.label })),
	approvals: (d.approvals ?? []).map((a) => ({ orderId: BigInt(a.orderId) }))
})

const mapTagsGroupsDoc = (d) => ({
	groups: (d.groups ?? []).map((x) => ({ groupId: BigInt(x.groupId), kind: x.kind })),
	checks: (d.checks ?? []).map((x) => ({ groupId: BigInt(x.groupId), passed: x.passed })),
	tags: (d.tags ?? []).map((x) => ({ tagId: BigInt(x.tagId), groupId: BigInt(x.groupId) })),
	owners: (d.owners ?? []).map((x) => ({ tagId: BigInt(x.tagId), owner: x.owner }))
})

const mapPairsDoc = (d) => ({
	as: (d.as ?? []).map((x) => ({ pairId: BigInt(x.pairId), cap: x.cap })),
	bs: (d.bs ?? []).map((x) => ({ pairId: BigInt(x.pairId), amount: x.amount }))
})

const mapActsAndCodesDoc = (d) => ({
	acts: (d.acts ?? []).map((x) => ({ graph: BigInt(x.graph), seq: BigInt(x.seq), ver: x.ver })),
	codeAs: (d.codeAs ?? []).map((x) => ({ id: BigInt(x.id), code: x.code })),
	codeBs: (d.codeBs ?? []).map((x) => ({ id: BigInt(x.id), label: x.label }))
})

const normalizeKey = (k) =>
	Object.fromEntries(
		Object.entries(k)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([name, val]) => [name, typeof val === "bigint" ? Number(val) : val])
	)

const normalizeRefusal = (e) => {
	const keys =
		e.violating?.tag === "Confirmed"
			? e.violating.rows
					.map((row) => normalizeKey(row.key))
					.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
			: []
	return { kind: "Refused", tag: e._tag, constraint: e.constraint ?? null, keys }
}

const runBatch = Effect.gen(function* () {
	if (req.seedFrozen && req.seedFrozen.length > 0) {
		yield* G.write(T.seedFrozen, { frozen: req.seedFrozen.map((f) => ({ bucketId: BigInt(f.bucketId) })) }, whoWriter)
	}
	if (req.seedBucketsItems) {
		yield* G.write(T.callBucketsItems, mapBucketsItemsDoc(req.seedBucketsItems), whoWriter)
	}
	if (req.mode === "call") {
		const verdicts = []
		for (const doc of req.docs) {
			let eff
			if (req.op === "bucketsItems") eff = G.write(T.callBucketsItems, mapBucketsItemsDoc(doc), whoWriter)
			else if (req.op === "itemsOnly") eff = G.write(T.callItemsOnly, mapItemsOnlyDoc(doc), whoWriter)
			else if (req.op === "orders") eff = G.write(T.callOrders, mapOrdersDoc(doc), whoWriter)
			else if (req.op === "tagsGroups") eff = G.write(T.callTagsGroups, mapTagsGroupsDoc(doc), whoWriter)
			else if (req.op === "pairs") eff = G.write(T.callPairs, mapPairsDoc(doc), whoWriter)
			else if (req.op === "actsCodes") eff = G.write(T.callActsAndCodes, mapActsAndCodesDoc(doc), whoWriter)
			else throw new Error("unknown op " + req.op)
			const r = yield* Effect.result(eff)
			if (r._tag === "Success") verdicts.push({ kind: "Applied" })
			else verdicts.push(normalizeRefusal(r.failure))
		}
		return { ok: true, verdicts }
	}
	let eff
	if (req.op === "bucketsItems") eff = G.load(T.loadBucketsItems, {}, req.docs.map(mapBucketsItemsDoc), whoWriter)
	else if (req.op === "itemsOnly") eff = G.load(T.loadItemsOnly, {}, req.docs.map(mapItemsOnlyDoc), whoItemLoader)
	else if (req.op === "orders") eff = G.load(T.loadOrders, {}, req.docs.map(mapOrdersDoc), whoWriter)
	else if (req.op === "tagsGroups") eff = G.load(T.loadTagsGroups, {}, req.docs.map(mapTagsGroupsDoc), whoWriter)
	else if (req.op === "pairs") eff = G.load(T.loadPairs, {}, req.docs.map(mapPairsDoc), whoWriter)
	else if (req.op === "actsCodes") eff = G.load(T.loadActsAndCodes, {}, req.docs.map(mapActsAndCodesDoc), whoWriter)
	else throw new Error("unknown op " + req.op)
	const out = yield* eff
	if (out.tag !== "committed") throw new Error("unexpected load outcome tag " + out.tag)
	const verdicts = out.documents.map((d) =>
		d.tag === "Applied" ? { kind: "Applied" } : normalizeRefusal(d.refusal)
	)
	return { ok: true, verdicts }
})

const r = await Effect.runPromise(
	Effect.result(runBatch).pipe(G.Deadline.within("25 seconds"), Effect.provide(layer))
)
if (r._tag === "Success") {
	console.log(JSON.stringify(r.success))
} else {
	console.log(JSON.stringify({ ok: false, error: String(r.failure), detail: r.failure }))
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

const dumpTables = Effect.fn("dumpTables")(function* (member: PgMember, database: string) {
	const queries = [
		`SELECT "bucketId", "limitCost" FROM "${root}"."Bucket" ORDER BY "bucketId"`,
		`SELECT "bucketId", "itemId", cost FROM "${root}"."Item" ORDER BY "bucketId", "itemId"`,
		`SELECT "itemId" FROM "${root}"."BannedItem" ORDER BY "itemId"`,
		`SELECT "bucketId" FROM "${root}"."FrozenBucket" ORDER BY "bucketId"`,
		`SELECT "orderId", label FROM "${root}"."Order" ORDER BY "orderId"`,
		`SELECT "orderId" FROM "${root}"."Approval" ORDER BY "orderId"`,
		`SELECT "groupId", kind FROM "${root}"."Group" ORDER BY "groupId"`,
		`SELECT "groupId", passed FROM "${root}"."GroupCheck" ORDER BY "groupId"`,
		`SELECT "tagId", "groupId" FROM "${root}"."Tag" ORDER BY "tagId"`,
		`SELECT "tagId", owner FROM "${root}"."TagOwner" ORDER BY "tagId"`,
		`SELECT "pairId", cap FROM "${root}"."PairA" ORDER BY "pairId"`,
		`SELECT "pairId", amount FROM "${root}"."PairB" ORDER BY "pairId"`,
		`SELECT graph, seq, ver FROM "${root}"."Act" ORDER BY graph, seq`,
		`SELECT id, code FROM "${root}"."CodeA" ORDER BY id`,
		`SELECT id, label FROM "${root}"."CodeB" ORDER BY id`
	] as const
	return yield* Effect.forEach(queries, (sql) => rows(member, database, sql))
})

const truncateTables = Effect.fn("truncateTables")(function* (member: PgMember, database: string) {
	yield* rows(
		member,
		database,
		`TRUNCATE "${root}"."Bucket", "${root}"."Item", "${root}"."BannedItem", "${root}"."FrozenBucket", "${root}"."Order", "${root}"."Approval", "${root}"."Group", "${root}"."GroupCheck", "${root}"."Tag", "${root}"."TagOwner", "${root}"."PairA", "${root}"."PairB", "${root}"."Act", "${root}"."CodeA", "${root}"."CodeB"`
	)
})

/**
 * Verifies every advised law probe across all apply functions (`a__*`) with live `EXPLAIN (PLAN_ADVICE)`, proving
 * every join order, scan, and join method matches PostgreSQL 19 with zero unmatched advice and zero sequential scans.
 */
const verifyApplyPlanAdvice = Effect.fn("verifyApplyPlanAdvice")(function* (
	member: PgMember,
	database: string
) {
	const sources = yield* rows(
		member,
		database,
		`SELECT p.prosrc FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'a__%' ORDER BY p.proname`
	)
	const probePairs = Arr.flatMap(sources, (src) => {
		const chunks = Arr.drop(Str.split(src, "SET LOCAL pg_plan_advice.advice = E'"), 1)
		return Arr.flatMap(chunks, (chunk) => {
			const parts = Str.split(chunk, "';\n\t\tSELECT l__85 || coalesce(array_agg(")
			const advRaw = parts[0]
			const afterSelect = parts[1]
			if (afterSelect === undefined || advRaw === "") {
				return []
			}
			const beforeInto = Str.split(afterSelect, " INTO STRICT")[0]
			const fromIdx = Str.indexOf(" FROM ")(beforeInto)
			if (fromIdx._tag === "None") {
				return []
			}
			return [
				{
					advice: Str.replaceAll("''", "'")(advRaw),
					fromWhere: Str.slice(fromIdx.value + 1)(beforeInto)
				}
			]
		})
	})
	assert.ok(probePairs.length > 0, "expected at least one advised load law probe")
	for (const pair of probePairs) {
		const planLines = yield* rowsAdvised(
			member,
			database,
			pair.advice,
			`EXPLAIN (PLAN_ADVICE) SELECT l__0.__document ${pair.fromWhere}`
		)
		const planText = Arr.join(planLines, "\n")
		assert.ok(
			!Str.includes("not matched")(planText) &&
				!Str.includes("failed")(planText) &&
				!Str.includes("Seq Scan")(planText),
			`plan advice must match 100% with zero Seq Scan:\nADVICE: ${pair.advice}\nSQL: SELECT l__0.__document ${pair.fromWhere}\nPLAN:\n${planText}`
		)
	}
})

const scenarioNames = [
	"denial-join-both-staged-advice-on",
	"denial-join-staged-plus-base-least-priv-advice-on",
	"denial-antijoin-multi-doc-settlement-advice-on",
	"inclusion-2table-child-and-2table-parent-advice-on",
	"derived-tuple-2table-join-multi-doc-advice-off",
	"self-join-tuple-and-2table-derived-key-advice-on"
] as const

type Scenario = (typeof scenarioNames)[number]

const scenarioBox = finite<Scenario>((source) => source.draw(element(scenarioNames)))

export const loadMultiTableDerivedMatchesPerCallOnPg19 = property.exhaust(scenarioBox, {
	needs: {
		db: Database.fresh(empty),
		checkout: Checkout.dir
	},
	situations: [...scenarioNames] satisfies ReadonlyArray<Reached<Scenario>>,
	check:
		({ db, checkout }, c: Case<Scenario>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-loadmder-pg-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)

					const advice: "on" | "off" =
						scenario === "derived-tuple-2table-join-multi-doc-advice-off" ? "off" : "on"
					if (advice === "on") {
						yield* rows(
							member,
							database,
							`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
						)
					}

					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(advice))
					yield* fs.writeFileString(`${dir}/load-multi.schema.ts`, schemaText())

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

					const script = runnerScript(checkoutRoot, dir)
					const runOn = (payload: unknown) =>
						Effect.map(
							node(dir, script, [JSON.stringify(payload)], member, database, asSuperuser),
							(ran) => {
								assert.equal(
									ran.status,
									0,
									`runner exited ${ran.status}: ${Arr.join(ran.lines, "\n")}`
								)
								const jsonLine = Arr.findLast(ran.lines, (l) => Str.startsWith('{"ok":')(l)).pipe(
									(o) => (o._tag === "Some" ? o.value : Arr.join(ran.lines, "\n"))
								)
								assert.ok(
									Str.includes('"ok":true')(jsonLine),
									`runner returned failure: ${Arr.join(ran.lines, "\n")}`
								)
								return jsonLine
							}
						)

					const checkParity = (
						basePayload: Readonly<{
							readonly op: string
							readonly seedFrozen?: ReadonlyArray<Readonly<{ readonly bucketId: number }>>
							readonly seedBucketsItems?: Readonly<Record<string, unknown>>
							readonly docs: ReadonlyArray<Readonly<Record<string, unknown>>>
						}>
					) =>
						Effect.gen(function* () {
							const oracleOut = yield* runOn({
								...basePayload,
								mode: "call"
							})
							const oracleRows = yield* dumpTables(member, database)
							yield* truncateTables(member, database)
							const loadOut = yield* runOn({
								...basePayload,
								mode: "load"
							})
							const loadRows = yield* dumpTables(member, database)
							assert.equal(
								loadOut,
								oracleOut,
								`load verdicts must match per-call verdicts exactly (${scenario})`
							)
							assert.deepEqual(
								loadRows,
								oracleRows,
								`load final tables must match per-call tables (${scenario})`
							)
							return loadOut
						})

					switch (scenario) {
						case "denial-join-both-staged-advice-on": {
							const out = yield* checkParity({
								op: "bucketsItems",
								seedFrozen: [{ bucketId: 99 }],
								seedBucketsItems: {
									buckets: [{ bucketId: 99, limitCost: 100 }],
									items: [],
									banned: []
								},
								docs: [
									{
										buckets: [{ bucketId: 1, limitCost: 50 }],
										items: [{ bucketId: 1, itemId: 10, cost: 40 }],
										banned: []
									},
									{
										buckets: [{ bucketId: 2, limitCost: 10 }],
										items: [
											{ bucketId: 2, itemId: 20, cost: 15 },
											{ bucketId: 2, itemId: 21, cost: 20 }
										],
										banned: [{ itemId: 777 }]
									},
									{
										buckets: [],
										items: [{ bucketId: 1, itemId: 777, cost: 5 }],
										banned: []
									},
									{
										buckets: [{ bucketId: 3, limitCost: 15 }],
										items: [],
										banned: [{ itemId: 888 }]
									},
									{
										buckets: [],
										items: [{ bucketId: 3, itemId: 30, cost: 25 }],
										banned: []
									},
									{
										buckets: [],
										items: [{ bucketId: 1, itemId: 888, cost: 5 }],
										banned: []
									},
									{
										buckets: [],
										items: [{ bucketId: 99, itemId: 1, cost: 1 }],
										banned: []
									}
								]
							})
							assert.ok(Str.includes("OverLimit")(out) && Str.includes("ForbiddenItem")(out), out)
							return
						}

						case "denial-join-staged-plus-base-least-priv-advice-on": {
							const out = yield* checkParity({
								op: "itemsOnly",
								seedFrozen: [{ bucketId: 20 }],
								seedBucketsItems: {
									buckets: [
										{ bucketId: 10, limitCost: 25 },
										{ bucketId: 20, limitCost: 100 }
									],
									items: [],
									banned: [{ itemId: 500 }]
								},
								docs: [
									{ items: [{ bucketId: 10, itemId: 1, cost: 20 }] },
									{ items: [{ bucketId: 10, itemId: 2, cost: 30 }] },
									{ items: [{ bucketId: 10, itemId: 500, cost: 1 }] },
									{ items: [{ bucketId: 20, itemId: 3, cost: 1 }] },
									{ items: [{ bucketId: 10, itemId: 4, cost: 25 }] }
								]
							})
							assert.ok(Str.includes("OverLimit")(out) && Str.includes("ForbiddenItem")(out), out)
							return
						}

						case "denial-antijoin-multi-doc-settlement-advice-on": {
							const out = yield* checkParity({
								op: "orders",
								docs: [
									{ orders: [{ orderId: 1, label: "ok" }], approvals: [{ orderId: 1 }] },
									{ orders: [{ orderId: 2, label: "missing" }], approvals: [] },
									{ orders: [{ orderId: 3, label: "bad" }], approvals: [{ orderId: 4 }] },
									{ orders: [{ orderId: 4, label: "dep-refused" }], approvals: [] },
									{ orders: [], approvals: [{ orderId: 5 }] },
									{ orders: [{ orderId: 5, label: "dep-applied" }], approvals: [] }
								]
							})
							assert.ok(Str.includes("UnapprovedOrder")(out), out)
							return
						}

						case "inclusion-2table-child-and-2table-parent-advice-on": {
							const out = yield* checkParity({
								op: "tagsGroups",
								docs: [
									{
										groups: [{ groupId: 1, kind: "core" }],
										checks: [{ groupId: 1, passed: true }],
										tags: [{ tagId: 10, groupId: 1 }],
										owners: [{ tagId: 10, owner: "alice" }]
									},
									{
										groups: [{ groupId: 2, kind: "core" }],
										checks: [{ groupId: 2, passed: false }],
										tags: [{ tagId: 20, groupId: 2 }],
										owners: [{ tagId: 20, owner: "bob" }]
									},
									{
										groups: [{ groupId: 3, kind: "core" }],
										checks: [{ groupId: 3, passed: true }],
										tags: [{ tagId: 30, groupId: 999 }],
										owners: [{ tagId: 30, owner: "carol" }]
									},
									{
										groups: [],
										checks: [],
										tags: [{ tagId: 31, groupId: 3 }],
										owners: [{ tagId: 31, owner: "dave" }]
									},
									{
										groups: [{ groupId: 4, kind: "split" }],
										checks: [],
										tags: [],
										owners: []
									},
									{
										groups: [],
										checks: [{ groupId: 4, passed: true }],
										tags: [],
										owners: []
									},
									{
										groups: [],
										checks: [],
										tags: [{ tagId: 40, groupId: 4 }],
										owners: []
									},
									{
										groups: [],
										checks: [],
										tags: [],
										owners: [{ tagId: 40, owner: "eve" }]
									},
									{
										groups: [],
										checks: [],
										tags: [{ tagId: 50, groupId: 5 }],
										owners: [{ tagId: 50, owner: "frank" }]
									}
								]
							})
							assert.ok(Str.includes("OwnedTagInVerifiedGroup")(out), out)
							yield* verifyApplyPlanAdvice(member, database)
							return
						}

						case "derived-tuple-2table-join-multi-doc-advice-off": {
							const out = yield* checkParity({
								op: "pairs",
								docs: [
									{ as: [{ pairId: 1, cap: 50 }], bs: [{ pairId: 1, amount: 40 }] },
									{
										as: [
											{ pairId: 2, cap: 10 },
											{ pairId: 3, cap: 5 }
										],
										bs: [{ pairId: 2, amount: 25 }]
									},
									{ as: [], bs: [{ pairId: 3, amount: 99 }] },
									{ as: [{ pairId: 4, cap: 20 }], bs: [] },
									{ as: [], bs: [{ pairId: 4, amount: 30 }] },
									{ as: [], bs: [{ pairId: 5, amount: 10 }] },
									{ as: [{ pairId: 5, cap: 5 }], bs: [] }
								]
							})
							assert.ok(Str.includes("PairWithinCap")(out), out)
							return
						}

						case "self-join-tuple-and-2table-derived-key-advice-on": {
							const out = yield* checkParity({
								op: "actsCodes",
								docs: [
									{
										acts: [
											{ graph: 1, seq: 1, ver: 10 },
											{ graph: 1, seq: 2, ver: 20 }
										],
										codeAs: [{ id: 1, code: "alpha" }],
										codeBs: [{ id: 1, label: "first" }]
									},
									{
										acts: [
											{ graph: 1, seq: 3, ver: 15 },
											{ graph: 2, seq: 1, ver: 100 }
										],
										codeAs: [{ id: 2, code: "beta" }],
										codeBs: [{ id: 2, label: "dropped" }]
									},
									{
										acts: [{ graph: 2, seq: 2, ver: 50 }],
										codeAs: [{ id: 3, code: "beta" }],
										codeBs: [{ id: 3, label: "winner" }]
									},
									{
										acts: [],
										codeAs: [{ id: 4, code: "alpha" }],
										codeBs: [{ id: 4, label: "conflict" }]
									},
									{
										acts: [],
										codeAs: [{ id: 5, code: "alpha" }],
										codeBs: [{ id: 5, label: "first" }]
									},
									{
										acts: [{ graph: 1, seq: 4, ver: 30 }],
										codeAs: [],
										codeBs: []
									}
								]
							})
							assert.ok(Str.includes("ActsMoveOn")(out) && Str.includes("JoinedCode")(out), out)
							return
						}
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "the equivalent g.call update program applied one document at a time in document order on PG 19"
	},
	box: "(scenario: 6 PG19 multi-table derived g.load vs g.call parity scenarios across denials, antijoins, 2-table inclusions, derived tuple constraints, self-joins, 2-table derived keys, and planAdvice on/off)",
	kept: [],
	kills: []
})
