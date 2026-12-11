/**
 * What an object retains on V8's heap, read off a heap snapshot (node:v8 getHeapSnapshot): every node reachable from the
 * snapshot's root only through it, by strong edges, and their bytes (self sizes), an ArrayBuffer's store among them.
 * What a node retains is a fact of the heap's graph, never of when a collection ran or what an earlier step left
 * unswept: a snapshot holds the graph as it stands, so a census reads the same bytes in every run of the same case. The
 * heap census of a test's child process (test/unit/write/encoded-heap.child.ts, forming-heap.child.ts).
 */
import { getHeapSnapshot } from "node:v8"
import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Number as Num } from "effect"
import { trustedJson } from "#compiler/core/trusted.ts"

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

/** What one object retains (`retainedBy`): the bytes of the nodes only it holds, and how many they are. */
interface Retained {
	readonly bytes: number
	readonly nodes: number
}

/** The snapshot the process's heap is now. */
export const snapshot = Effect.map(
	Effect.promise(() => Array.fromAsync(getHeapSnapshot(), String)),
	(chunks) => trustedJson<HeapSnapshot>(Arr.join(chunks, ""))
)

/**
 * What the one node named `name` retains in `heap` (`Retained`): the nodes the root reaches by strong edges only
 * through it, their self sizes summed and their count; the bytes, the self sizes of the nodes the root reaches by strong
 * edges, less those it reaches with that node removed.
 */
export const retainedBy = (heap: HeapSnapshot, name: string): Retained => {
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
	const only = Arr.filter(indices(count), (n) => all[n] === 1 && others[n] === 0)
	return {
		bytes: Num.sumAll(Arr.map(only, (n) => heap.nodes[n * nodeWidth + selfSize] ?? 0)),
		nodes: only.length
	}
}
