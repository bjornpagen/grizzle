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
	counted,
	fin,
	login,
	mirrors,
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
