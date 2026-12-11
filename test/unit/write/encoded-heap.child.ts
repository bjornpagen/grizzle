/**
 * The child encoded-heap.test.ts starts, given a case (encoded-heap.fixtures.ts HeapCase): the served write's call of
 * the case's facts readied for its flight (adapter/apply/run.ts encodedInputs) and held alone by one object (`Readied`),
 * then V8's heap snapshot (node:v8 getHeapSnapshot) read for what that object retains: every node reachable from the
 * snapshot's root only through it, by strong edges, and their bytes (self sizes), an ArrayBuffer's store among them;
 * and the bytes of every parameter of every statement its flight sends, a text's UTF-8 and a binary array's own. It
 * prints one JSON line (HeapReport).
 *
 * What a node retains is a fact of the heap's graph, never of when a collection ran or what an earlier readying left
 * unswept: a snapshot holds the graph as it stands, so the census reads the same bytes in every run of the same case.
 */
import { getHeapSnapshot } from "node:v8"
import { indices } from "@bjornpagen/grizzle-text/base/array"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Number as Num, Option, Result } from "effect"
import { type EncodedInputs, encodedInputs } from "#adapter/apply/run.ts"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import {
	factsOf,
	type HeapCase,
	type HeapKind,
	type HeapReport,
	loadedWriter,
	memberOf
} from "#test/unit/write/encoded-heap.fixtures.ts"

/** V8's heap snapshot as it serializes it: flat node and edge tables, their fields named by `meta`. */
interface HeapSnapshot {
	readonly snapshot: {
		readonly meta: {
			readonly node_fields: ReadonlyArray<string>
			readonly node_types: readonly [ReadonlyArray<string>, ...ReadonlyArray<unknown>]
			readonly edge_fields: ReadonlyArray<string>
			readonly edge_types: readonly [ReadonlyArray<string>, ...ReadonlyArray<unknown>]
		}
	}
	readonly nodes: ReadonlyArray<number>
	readonly edges: ReadonlyArray<number>
	readonly strings: ReadonlyArray<string>
}

/** The one object holding the readied inputs, found in the snapshot by its constructor's name. */
class Readied {
	readonly inputs: EncodedInputs
	constructor(inputs: EncodedInputs) {
		this.inputs = inputs
	}
}

/** The snapshot the process's heap is now. */
const snapshot = Effect.map(
	Effect.promise(() => Array.fromAsync(getHeapSnapshot(), String)),
	(chunks) => trustedJson<HeapSnapshot>(Arr.join(chunks, ""))
)

/**
 * The bytes the one node named `name` retains in `heap`: the self sizes of the nodes the root reaches by strong
 * edges, less those it reaches with that node removed.
 */
const retainedBy = (heap: HeapSnapshot, name: string): number => {
	const { meta } = heap.snapshot
	const nodeWidth = meta.node_fields.length
	const edgeWidth = meta.edge_fields.length
	const field = (fields: ReadonlyArray<string>, f: string): number => {
		const at = fields.indexOf(f)
		assert.ok(at >= 0, `the snapshot's fields name ${f}`)
		return at
	}
	const nodeType = field(meta.node_fields, "type")
	const nodeName = field(meta.node_fields, "name")
	const selfSize = field(meta.node_fields, "self_size")
	const edgeCount = field(meta.node_fields, "edge_count")
	const edgeType = field(meta.edge_fields, "type")
	const toNode = field(meta.edge_fields, "to_node")
	const weak = meta.edge_types[0].indexOf("weak")
	const object = meta.node_types[0].indexOf("object")
	const count = heap.nodes.length / nodeWidth
	const firstEdge = new Int32Array(count + 1)
	for (let n = 0; n < count; n++) {
		firstEdge[n + 1] = (firstEdge[n] ?? 0) + (heap.nodes[n * nodeWidth + edgeCount] ?? 0)
	}
	const held = Arr.filter(
		indices(count),
		(n) =>
			heap.nodes[n * nodeWidth + nodeType] === object &&
			heap.strings[heap.nodes[n * nodeWidth + nodeName] ?? -1] === name
	)
	assert.equal(held.length, 1, `one ${name} is live`)
	const removed = held[0] ?? -1
	const reached = (without: number): Uint8Array => {
		const seen = new Uint8Array(count)
		const stack = [0]
		seen[0] = 1
		for (let n = stack.pop(); n !== undefined; n = stack.pop()) {
			for (let e = firstEdge[n] ?? 0; e < (firstEdge[n + 1] ?? 0); e++) {
				const to = (heap.edges[e * edgeWidth + toNode] ?? 0) / nodeWidth
				if (heap.edges[e * edgeWidth + edgeType] !== weak && to !== without && seen[to] === 0) {
					seen[to] = 1
					stack.push(to)
				}
			}
		}
		return seen
	}
	const all = reached(-1)
	const others = reached(removed)
	return Num.sumAll(
		Arr.map(
			Arr.filter(indices(count), (n) => all[n] === 1 && others[n] === 0),
			(n) => heap.nodes[n * nodeWidth + selfSize] ?? 0
		)
	)
}

/** The change that writes facts of `kind` (encoded-heap.fixtures.ts memberOf), and how its call reads them. */
const changeOf = (kind: HeapKind) => {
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
 * The case's call, held as its caller holds it, beside the one object holding its readied inputs, made in a frame of
 * its own that has returned before the snapshot is read: nothing else, a stack slot among them, holds the inputs, so
 * what the object retains is theirs.
 */
const readiedCall = (c: HeapCase) => {
	const { entry, call } = changeOf(c.kind)
	const host = Result.getOrThrow(call.call(factsOf(c), {}))
	const inputs = Effect.runSync(encodedInputs(entry, host))
	if (inputs.kind !== "encoded") {
		throw new Error("the call is readied for its flight")
	}
	return { host, readied: new Readied(inputs) }
}

const live = readiedCall(trustedJson<HeapCase>(process.argv[2] ?? ""))
const heap = await Effect.runPromise(snapshot)
const report: HeapReport = {
	held: retainedBy(heap, Readied.name),
	encoded: Num.sumAll(
		Arr.flatMap(live.readied.inputs.written.statements, (statement) =>
			Arr.map(statement.params, (param) =>
				typeof param === "string" ? utf8Length(param) : param.byteLength
			)
		)
	)
}
process.stdout.write(`${jsonText(report)}\n`)
