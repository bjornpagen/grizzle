/**
 * What borrow-input.test.ts reads: the shape of qti-pie Timeback's metadata write (lane HOST-FORM-MEM's forming-heap
 * repro), whose borrow statement keys unit Item by the identifier of its edits, its metadata and its strings.
 */

import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto, Logic, Num, Type } from "#compiler/public/compute.ts"
import { bool, drawn, generated, natural, sha256 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	counted,
	fin,
	login,
	mirrors,
	mutable,
	on,
	relation,
	role,
	schema,
	select,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"

const Ident = str.bytes(128)

/** An item's changes, keyed by item and seq: the edit reads one and states the next. */
const Change = relation(
	"Change",
	{ identifier: Ident, seq: natural, version: natural, hasMetadata: bool, metadataSeq: natural },
	["identifier", "seq"]
)

/** A change's metadata: its JSON value and its count of strings. */
const Metadata = relation(
	"Metadata",
	{ identifier: Ident, seq: natural, strings: drawn(natural), value: str.bytes(8192) },
	["identifier", "seq"]
)

/** Each string of a change's metadata, by its path, keyed by its value's digest, which the host fills. */
const MString = relation.generated(
	"MString",
	{ identifier: Ident, seq: natural, depth: natural, path: str.bytes(128), value: str.bytes(1024) },
	["identifier", "seq", "depth", "path", "valueDigest"],
	(m) => ({ valueDigest: generated(sha256, Crypto.sha256(m.value)) })
)

/**
 * The shape of qti-pie Timeback's metadata write (packages/timeback/src/logins.ts itemsMetadataWrite): items in one unit
 * each, a change mirrored by its metadata where it says so, and the metadata's strings a counted family.
 */
const Items = schema(
	"Items",
	[Change, Metadata, MString],
	[
		unit("Item", { identifier: Ident }, "bulk"),
		mirrors(
			on(
				select(Change, (c) => Logic.and([c.hasMetadata, Logic.eq(c.metadataSeq, c.seq)])),
				"identifier",
				"seq"
			),
			on(Metadata, "identifier", "seq")
		),
		counted(on(MString, "identifier", "seq"), fin(Metadata, "strings"))
	]
)

/**
 * The metadata write: each edit's item's change after the one it read, and the metadata and strings it states, its
 * call's facts, as Timeback's states them.
 */
const edit = ChangeSet.empty(Items)
	.insert(
		Change,
		query(Items).rule((r) => {
			const edits = r.relation("edits", { identifier: Ident, read: natural })
			const { identifier, read } = v(edits, "edit")
			const before = v(Change, "before")
			const seq = Logic.when(
				Num.within(Num.add(Type.base(read), 1n), 0n, 9_223_372_036_854_775_807n),
				(y) => Type.cast(y, natural),
				read
			)
			return r
				.match(edits, { identifier, read })
				.match(Change, {
					identifier,
					seq: read,
					version: before.version,
					hasMetadata: before.hasMetadata,
					metadataSeq: before.metadataSeq
				})
				.find({
					identifier,
					seq,
					version: before.version,
					hasMetadata: Type.literal(bool, true),
					metadataSeq: seq
				})
		})
	)
	.insertAll({ Metadata: [], MString: [] })

const writer = role(Items, "writer", wholeEntriesOf(Items), {
	writes: { Change: "insert", Metadata: "insert", MString: "insert" },
	contexts: [],
	scope: {}
})

export const server = login(Items, "server", [writer], {
	connections: 20,
	sla: { millis: 600_000 },
	workload: [workload(writer, { edit })]
})

/** A thing, in its own unit, whose parts a reader counts. */
const Thing = relation("Thing", { thing: natural, label: str.bytes(64) }, ["thing"])

/** An order, owning its parts, a counted family the host fills. */
const Order = relation("Order", { order: natural, parts: drawn(natural) }, ["order"])

/**
 * A part of an order, naming a thing behind the order in its key, keyed by its note's digest, which the host fills, so
 * its rows reach the write as the stratum's filled rows, `thing` their layout's second column.
 */
const Part = relation.generated(
	"Part",
	{ order: natural, thing: natural, note: str.bytes(64) },
	["order", "thing", "noteDigest"],
	(p) => ({ noteDigest: generated(sha256, Crypto.sha256(p.note)) })
)

/**
 * Orders in their unit, each part naming a thing in the thing's own unit, whose parts a reader counts: a part's insert
 * holds Stock at the part's `thing`, a column of the parts' filled rows behind their order.
 */
const Orders = schema(
	"Orders",
	[Thing, Order, Part],
	[
		unit("Placing", { order: natural }, "keyed"),
		unit("Stock", { thing: natural }, "keyed"),
		mutable(Thing),
		contained(on(Part, "thing"), on(Thing, "thing")),
		counted(on(Part, "order"), fin(Order, "parts"))
	]
)

const place = ChangeSet.empty(Orders).insertAll({ Order: [], Part: [] })

/** The things no part names: an absence of Part at a group of Thing, which holds Stock at the thing. */
const unused = query(Orders).rule((r) => {
	const { thing, label } = v(Thing, "thing")
	return r.match(Thing, { thing, label }).where(r.not(Part, { thing })).find({ thing })
})

const placer = role(Orders, "placer", wholeEntriesOf(Orders), {
	writes: { Order: "insert", Part: "insert", Thing: "write" },
	contexts: [],
	scope: {}
})

/** The login of the order write, whose borrow keys Stock by the parts' second column. */
export const ordering = login(Orders, "ordering", [placer], {
	connections: 20,
	sla: { millis: 600_000 },
	workload: [workload(placer, { place, unused })]
})
