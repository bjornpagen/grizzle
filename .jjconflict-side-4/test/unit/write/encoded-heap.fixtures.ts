/** What encoded-heap.test.ts and its child read: the served write, its box and the child's report. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, String as Str } from "effect"
import { loadServed } from "#adapter/served/load.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { bytea, drawn, int8, natural } from "#compiler/public/fields.ts"
import {
	fin,
	login,
	on,
	ordered,
	relation,
	role,
	schema,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledServed } from "#test/support/compiled-served.ts"

const Text = str.bytes(512)

/** Nodes of documents, keyed (doc, path, at), each with a body: an insert of many facts, which its write only inserts. */
const Wide = relation("Wide", { doc: int8, path: Text, at: int8, body: Text }, [
	"doc",
	"path",
	"at"
])

/** Wide's nodes with their bodies in bytes: each a caller's array, which a fitted call's snapshot copies into its own. */
const WideBytes = relation("WideBytes", { doc: int8, path: Text, at: int8, body: bytea }, [
	"doc",
	"path",
	"at"
])

/** A document of an ordered family of Node, inserted with its nodes nested in it: a nested write. */
const Doc = relation("Doc", { doc: int8, path: Text, nodes: drawn(natural) }, ["doc"])

const Node = relation("Node", { doc: int8, at: drawn(natural), body: Text }, ["doc", "at"])

const Docs = schema(
	"Docs",
	[Wide, WideBytes, Doc, Node],
	[ordered(on(Node, "doc", "at"), fin(Doc, "nodes"))]
)

const writer = role(Docs, "writer", wholeEntriesOf(Docs), {
	writes: { Wide: "insert", WideBytes: "insert", Doc: "insert", Node: "insert" },
	contexts: [],
	scope: {}
})

const server = login(Docs, "server", [writer], {
	connections: 20,
	sla: { millis: 600_000 },
	workload: [
		workload(writer, {
			put: ChangeSet.empty(Docs).insert(Wide, []),
			putBytes: ChangeSet.empty(Docs).insert(WideBytes, []),
			putNested: ChangeSet.empty(Docs).insert(Doc, [])
		})
	]
})

/** The login's one role, loaded from its served file as a layer loads it. */
const loadedWriter = defined(
	succeeded(loadServed(compiledServed(server).file, "server", { kind: "stems" })).roles[0],
	"the role writer"
)

/**
 * A case: how many facts one call inserts, how wide each fact's body is, and what its body is: a text, a caller's bytes
 * array, or a text of a node nested eight to a document.
 */
export type HeapCase = {
	readonly facts: number
	readonly body: number
	readonly kind: HeapKind
}

/** What a case's facts are, by the member that writes them. */
export type HeapKind = "text" | "bytes" | "nested"

/** The member that writes a case's facts. */
const memberOf = (kind: HeapKind): string => {
	switch (kind) {
		case "text":
			return "put"
		case "bytes":
			return "putBytes"
		case "nested":
			return "putNested"
	}
}

/** The change that writes facts of `kind` (memberOf), and how its call reads them. */
export const heapChangeOf = (kind: HeapKind) => {
	const member = Option.getOrThrow(
		Arr.findFirst(loadedWriter.members, (m) => m.name === memberOf(kind))
	)
	if (member.kind !== "change" || member.variants.kind !== "change") {
		throw new Error(`${memberOf(kind)} is a change of one variant`)
	}
	const change = member.variants.change
	if (change.call.kind !== "facts") {
		throw new Error(`${memberOf(kind)} takes facts`)
	}
	return { entry: change.entry, call: change.call }
}

/**
 * Tens of thousands of narrow facts: each fact's encoding a few dozen bytes, as a shredded document's nodes are, where
 * the rows its bind fills hold several objects of each fact, and enough of them that what the inputs hold is the facts'
 * and not the few kilobytes of code and caches a second readying may still make.
 */
export const heapCaseGen: Gen<HeapCase> = (s) => ({
	facts: s.draw(element([16000, 32000] as const)),
	body: s.draw(element([8, 16, 24] as const)),
	kind: s.draw(element(["text", "bytes", "nested"] as const))
})

/** Fact `i`'s body, `body` bytes wide and its number. */
const bodyOf = (body: number, i: number): string => `${Str.repeat(body)("b")}${String(i)}`

/** Fact `i`'s path. */
const pathOf = (i: number): string =>
	`document/${Str.padStart(6, "0")(String(i % 997))}/${Str.repeat(8)("p")}`

/**
 * A call's facts of a case: fact `i` of document i mod 7, a path, at i, a body `body` bytes wide, as a text or as a
 * caller's bytes array; or, nested, documents of eight nodes, each node such a body.
 */
export const factsOf = (c: HeapCase) => {
	switch (c.kind) {
		case "text":
			return {
				insert: {
					Wide: Arr.map(indices(c.facts), (i) => ({
						doc: BigInt(i % 7),
						path: pathOf(i),
						at: BigInt(i),
						body: bodyOf(c.body, i)
					}))
				}
			}
		case "bytes":
			return {
				insert: {
					WideBytes: Arr.map(indices(c.facts), (i) => ({
						doc: BigInt(i % 7),
						path: pathOf(i),
						at: BigInt(i),
						body: new TextEncoder().encode(bodyOf(c.body, i))
					}))
				}
			}
		case "nested":
			return {
				insert: {
					Doc: Arr.map(indices(c.facts / 8), (d) => ({
						doc: BigInt(d),
						path: pathOf(d),
						nodes: Arr.map(indices(8), (n) => ({ body: bodyOf(c.body, d * 8 + n) }))
					}))
				}
			}
	}
}

/**
 * What the child reports: the bytes the call's inputs readied for its flight retain, every node of V8's heap reachable
 * only through them, and the UTF-8 bytes of every parameter its flight sends.
 */
export type HeapReport = {
	readonly held: number
	readonly encoded: number
}
