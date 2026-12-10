/** What encoded-heap.test.ts and its child read: the served write, its box and the child's report. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { loadServed } from "#adapter/served/load.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int8 } from "#compiler/public/fields.ts"
import { login, relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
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

const Docs = schema("Docs", [Wide], [])

const writer = role(Docs, "writer", wholeEntriesOf(Docs), {
	writes: { Wide: "insert" },
	contexts: [],
	scope: {}
})

const server = login(Docs, "server", [writer], {
	connections: 20,
	workload: [workload(writer, { put: ChangeSet.empty(Docs).insert(Wide, []) })]
})

/** The login's one role, loaded from its served file as a layer loads it. */
export const loadedWriter = defined(
	succeeded(loadServed(compiledServed(server).file, "server", { kind: "stems" })).roles[0],
	"the role writer"
)

/** A case: how many facts one call inserts, and how wide each fact's body is. */
export type HeapCase = {
	readonly facts: number
	readonly body: number
}

/**
 * Tens of thousands of narrow facts: each fact's encoding a few dozen bytes, as a shredded document's nodes are, where
 * the rows its bind fills hold several objects of each fact, and enough of them that what the inputs hold is the facts'
 * and not the few kilobytes of code and caches a second readying may still make.
 */
export const heapCaseGen: Gen<HeapCase> = (s) => ({
	facts: s.draw(element([16000, 32000] as const)),
	body: s.draw(element([8, 16, 24] as const))
})

/** A call's facts of a case: fact `i` of document i mod 7, a path, at i, a body `body` bytes wide. */
export const factsOf = (c: HeapCase) => ({
	insert: {
		Wide: Arr.map(indices(c.facts), (i) => ({
			doc: BigInt(i % 7),
			path: `document/${Str.padStart(6, "0")(String(i % 997))}/${Str.repeat(8)("p")}`,
			at: BigInt(i),
			body: `${Str.repeat(c.body)("b")}${String(i)}`
		}))
	}
})

/**
 * What the child reports: the heap live once every garbage is collected with the call's facts made and nothing bound,
 * then with the call's inputs readied for its flight and held, and the UTF-8 bytes of every parameter its flight sends.
 */
export type HeapReport = {
	readonly before: number
	readonly ready: number
	readonly encoded: number
}
