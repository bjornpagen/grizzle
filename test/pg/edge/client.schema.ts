/**
 * End-to-end browser-safe HTTP client schema (test/pg/edge/client.test.ts): GET reads (list + nested by path param)
 * and POST writes (read-back + expected conflict arm + path-bound POST param) over bigint, timestamp, sha256, enum,
 * sum and refinement wire types, gated by two token claim sets so unauthenticated (401) and missing-role (403)
 * requests exercise the full edge refusal path.
 */

import * as g from "@bjornpagen/grizzle/schema"

const ItemId = g.refinement("ItemId", g.str.bytes(64))
const Status = g.enumeration("Status", ["draft", "published"])
const PayloadTag = g.enumeration("PayloadTag", ["note", "score", "blank"])
const Payload = g.sum(
	"Payload",
	PayloadTag,
	{
		note: { body: g.str.bytes(200) },
		score: { points: g.int8 },
		blank: {}
	},
	{
		note: g.noCheck,
		score: g.noCheck,
		blank: g.noCheck
	}
)

const Item = g.relation(
	"Item",
	{
		id: ItemId,
		seq: g.int8,
		status: Status.one,
		payload: Payload,
		digest: g.sha256,
		createdAt: g.transactionTime(g.timestamp)
	},
	(i) => [i.id]
)

const Tag = g.relation("Tag", { item: ItemId, label: g.str.bytes(40) }, (t) => [t.item, t.label])

const taggedItem = g.inclusion(
	"taggedItem",
	g.hidden,
	g.on(Tag, (t) => [t.item]),
	g.on(Item, (i) => [i.id])
)

const uniqueSeq = g.key(
	"uniqueSeq",
	g.hidden,
	g.on(Item, (i) => [i.seq])
)

const Session = g.claims("Session", { sub: g.str.bytes(64) }, g.fromToken)
const EditorClaim = g.claims("EditorClaim", { role: g.str.bytes(32) }, g.fromToken)

export const Shop = g.schema("Shop", [Item, Tag], [taggedItem, uniqueSeq, Session, EditorClaim])

/** Every item in key order. */
export const listItems = g
	.query("listItems", Shop)
	.scans(Item)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, {
				id: i.id,
				seq: i.seq,
				status: i.status,
				payload: i.payload,
				digest: i.digest,
				createdAt: i.createdAt
			})
			.project({
				id: i.id,
				seq: i.seq,
				status: i.status,
				payload: i.payload,
				digest: i.digest,
				createdAt: i.createdAt
			})
	})

/** One item by id with its nested tags. */
export const getItem = g
	.query("getItem", Shop)
	.params({ id: ItemId })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, {
				id: p.id,
				seq: i.seq,
				status: i.status,
				payload: i.payload,
				digest: i.digest,
				createdAt: i.createdAt
			})
			.project({
				id: p.id,
				seq: i.seq,
				status: i.status,
				payload: i.payload,
				digest: i.digest,
				createdAt: i.createdAt
			})
	})
	.nest(
		{
			tags: (child, item) =>
				child.rule((r) => {
					const { t } = r.vars({ t: Tag })
					return r.atom(Tag, { item: item.id, label: t.label }).project({ label: t.label })
				})
		},
		g.many
	)

/** Creates an item with its first tag, reads the inserted row back with its commit timestamp, and answers duplicateSeq on seq conflict. */
export const createItem = g.updateProgram(
	"createItem",
	Shop,
	g.call,
	g
		.transition(Shop)
		.params({
			id: ItemId,
			seq: g.int8,
			status: Status.one,
			payload: Payload,
			digest: g.sha256,
			tag: g.str.bytes(40)
		})
		.changes((u, p) => [
			u.insert(Item, (r) =>
				r.project({
					id: p.id,
					seq: p.seq,
					status: p.status,
					payload: p.payload,
					digest: p.digest
				})
			),
			u.insert(Tag, (r) => r.project({ item: p.id, label: p.tag })),
			u.readBack("created", (q) =>
				q.rule((r) => {
					const { i } = r.vars({ i: Item })
					return r
						.atom(Item, {
							id: p.id,
							seq: i.seq,
							status: i.status,
							payload: i.payload,
							digest: i.digest,
							createdAt: i.createdAt
						})
						.project({
							id: p.id,
							seq: i.seq,
							status: i.status,
							payload: i.payload,
							digest: i.digest,
							createdAt: i.createdAt
						})
				})
			)
		]),
	[g.expected(uniqueSeq, "duplicateSeq")],
	[],
	() => []
)

/** Attaches a tag to an existing item, binding `id` from the URL path and `label` from the JSON body. */
export const addTag = g.updateProgram(
	"addTag",
	Shop,
	g.call,
	g
		.transition(Shop)
		.params({ id: ItemId, label: g.str.bytes(40) })
		.changes((u, p) => [
			u.insert(Tag, (r) => r.project({ item: p.id, label: p.label })),
			u.readBack("tags", (q) =>
				q.rule((r) => {
					const { t } = r.vars({ t: Tag })
					return r.atom(Tag, { item: p.id, label: t.label }).project({ label: t.label })
				})
			)
		]),
	[],
	[],
	() => []
)

export const editor = g.principal(
	"editor",
	Shop,
	[Session, EditorClaim],
	[listItems, getItem],
	[createItem, addTag],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Tag, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", Shop, [editor], 4, 5_000)

export const api = g.http("api", Shop, app, editor, [
	g.route(g.GET, listItems, () => ["items"]),
	g.route(g.GET, getItem, (p) => ["items", p.id]),
	g.route(g.POST, createItem, () => ["items"]),
	g.route(g.POST, addTag, (p) => ["items", p.id, "tags"])
])
