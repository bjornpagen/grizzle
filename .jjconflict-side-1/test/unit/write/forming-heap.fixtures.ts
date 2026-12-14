/** What forming-heap.test.ts and its child read: the served write, its box and the child's report. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec, String as Str } from "effect"
import { loadServed } from "#adapter/served/load.ts"
import { jsonText } from "#compiler/core/trusted.ts"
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
import { succeeded } from "#test/support/assert.ts"
import { compiledServed } from "#test/support/compiled-served.ts"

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

const server = login(Items, "server", [writer], {
	connections: 20,
	sla: { millis: 600_000 },
	workload: [workload(writer, { edit })]
})

/** The login's one role, loaded from its served file as a layer loads it. */
export const loadedWriter = defined(
	succeeded(loadServed(compiledServed(server).file, "server", { kind: "stems" })).roles[0],
	"the role writer"
)

/**
 * A case: how many items one call edits, how many strings each item's metadata holds, and the order its caller states
 * them in: by identifier ascending, the facts' canonical order, which admission finds with one scan, or descending,
 * which it sorts.
 */
export type FormingCase = {
	readonly keys: number
	readonly strings: number
	readonly order: "ascending" | "descending"
}

/** Thousands of items, of one string or of ten, as Timeback's widest metadata holds, stated in either order. */
export const formingCaseGen: Gen<FormingCase> = (s) => ({
	keys: s.draw(element([2000, 4000] as const)),
	strings: s.draw(element([1, 10] as const)),
	order: s.draw(element(["ascending", "descending"] as const))
})

/**
 * The bytes of one tagged slot of V8's heap, an array's element: 4, as Node 26 builds V8 with pointer compression
 * (process.config.variables.v8_enable_pointer_compression is 1), each slot a 32-bit offset into the heap's cage.
 */
export const taggedSlotBytes = 4

/**
 * The slots a call of a case's admission holds a value in: each item's Metadata fact's stated fields (identifier, seq,
 * value) and the count of strings its fill draws (strings), and each of its MString facts' stated fields (identifier,
 * seq, depth, path, value). Its valueDigest, the one generated field, is a SHA-256 the host fills, held as its 32 bytes
 * (`digestsOf`), in no slot.
 */
export const admittedSlotsOf = (c: FormingCase): number => c.keys * (3 + 1 + 5 * c.strings)

/** The SHA-256 digests a call of a case's admission fills, one of each MString fact's value. */
export const digestsOf = (c: FormingCase): number => c.keys * c.strings

/** The facts a call of a case states: each item's metadata and each of its strings. */
export const factsOf = (c: FormingCase): number => c.keys * (1 + c.strings)

/** Item `k`'s identifier. */
const identifierOf = (k: number): string => `item-${Str.padStart(8, "0")(String(k))}`

/**
 * A call of a case as Timeback's caller states it: each item's edit, read at its change 0, and its metadata and strings
 * at change 1, its strings' paths and values shared among items, as a caller's of one shape are.
 */
export const callOf = (c: FormingCase) => {
	const strings = Arr.map(indices(c.strings), (k) => ({
		path: `field${Str.padStart(2, "0")(String(k))}`,
		value: `value ${String(k)} of an item's metadata`
	}))
	const value = jsonText(Rec.fromEntries(Arr.map(strings, (s) => [s.path, s.value] as const)))
	const ascending = Arr.map(indices(c.keys), identifierOf)
	const items = c.order === "ascending" ? ascending : Arr.reverse(ascending)
	return {
		params: { edits: Arr.map(items, (identifier) => ({ identifier, read: 0n })) },
		facts: {
			insert: {
				Metadata: Arr.map(items, (identifier) => ({ identifier, seq: 1n, value })),
				MString: Arr.flatMap(items, (identifier) =>
					Arr.map(strings, (s) => ({
						identifier,
						seq: 1n,
						depth: 1n,
						path: s.path,
						value: s.value
					}))
				)
			}
		}
	}
}

/**
 * What the child reports: the bytes the call's forming holds at its widest, its admission and its measured write
 * together, every node of V8's heap reachable only through them, and how many nodes they are; the bytes of every
 * parameter its flight sends; and the bytes its admission alone holds, at the case's items and at half of them.
 */
export type FormingReport = {
	readonly held: number
	readonly objects: number
	readonly encoded: number
	/** The bytes the admission alone holds of a call of the case, and of a call of half its items. */
	readonly admitted: { readonly whole: number; readonly half: number }
}
