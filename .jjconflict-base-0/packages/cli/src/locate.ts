/**
 * Where an engine refusal is in the author's code: the refusal names a node of its input's desc by its preorder index
 * (docs/desc.md section 1, the index of its `{` among every object's in desc's canonical text), and the input's
 * SpanTable gives the file, line and column of the nodes the writer spanned. A node with no span of its own is located
 * at its nearest spanned ancestor, with its path from there.
 */

import { compareText } from "@bjornpagen/grizzle-engine/protocol"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"

const textOrder: Order.Order<string> = Order.make(compareText)
import { Array as Arr, Order, Predicate, Record as Rec } from "effect"

/** Where a node is: at a span (with the node's path from the spanned node, "" when it is that node), or nowhere. */
export type Location =
	| {
			readonly kind: "spanned"
			readonly file: string
			readonly line: number
			readonly column: number
			readonly path: string
	  }
	| { readonly kind: "unspanned"; readonly path: string }

interface Visited {
	readonly parent: number
	readonly hop: string
}

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

/** Every object of `desc` in preorder: its parent's index (-1 for desc itself) and the hop from the parent to it. */
const preorderOf = (desc: unknown): ReadonlyArray<Visited> => {
	const nodes: Array<Visited> = []
	const walk = (v: unknown, parent: number, hop: string): void => {
		if (Arr.isArray(v)) {
			for (const [i, item] of v.entries()) {
				walk(item, parent, `${hop}[${i}]`)
			}
			return
		}
		if (!isRecord(v)) {
			return
		}
		const index = nodes.length
		nodes.push({ parent, hop })
		for (const k of Arr.sort(Rec.keys(v), textOrder)) {
			walk(v[k], index, `.${k}`)
		}
	}
	walk(desc, -1, "$")
	return nodes
}

/**
 * The locations of one input's nodes: `at(node)` climbs from the node to the nearest spanned one, collecting the
 * hops; a node past the last is none of the input's (the engine's fault, reported by the caller).
 */
export const locator = (input: CompileInput): ((node: number) => Location | undefined) => {
	const nodes = preorderOf(input.description)
	const spans = new Map(Arr.map(input.spans.spans, (s) => [s.node, s] as const))
	return (node) => {
		if (!Number.isSafeInteger(node) || node < 0 || node >= nodes.length) {
			return undefined
		}
		const hops: Array<string> = []
		let at = node
		while (at !== -1) {
			const span = spans.get(at)
			const visited = nodes[at]
			if (span !== undefined) {
				const file = input.spans.files[span.file]
				return file === undefined
					? undefined
					: {
							kind: "spanned",
							file,
							line: span.line,
							column: span.column,
							path: Arr.join(Arr.reverse(hops), "")
						}
			}
			if (visited === undefined) {
				return undefined
			}
			hops.push(visited.hop)
			at = visited.parent
		}
		return { kind: "unspanned", path: Arr.join(Arr.reverse(hops), "") }
	}
}
