import { topoOrder } from "#compiler/ir/dag.ts"
import { inputsOf, type RelDag, type RelNode } from "#compiler/ir/rel.ts"

/**
 * What a lowering asks of one DAG about a node beside the node itself: the nodes that take it as an input, and whether
 * it is a root. A lowering asks it of a union a take alone reads (take/index.ts armBoundable), a question of the DAG's,
 * as no read's is: what a read keeps of a node's rows is the read's own, carried down to the lowering of that read alone
 * (context.ts Kept). Each question is answered from the index, where each walked the whole DAG again: work linear in the
 * DAG for every node asked, quadratic over a DAG of many takes.
 *
 * Built by one walk of the DAG's nodes in topological order (ir/dag.ts topoOrder), each node's distinct inputs given it
 * as a reader in that order: the reversed adjacency lists of the DAG, the textbook inversion of a graph's edges, in
 * time linear in its nodes and edges.
 */
export class DagIndex {
	readonly #readers = new Map<RelNode, Array<RelNode>>()
	readonly #roots: ReadonlySet<RelNode>
	/** How many nodes the build visited: each node of the DAG once, the index's whole work. */
	readonly visited: number

	constructor(dag: RelDag) {
		const nodes = topoOrder(dag)
		for (const node of nodes) {
			for (const input of inputsOf(node)) {
				const readers = this.#readers.get(input)
				if (readers === undefined) {
					this.#readers.set(input, [node])
				} else {
					readers.push(node)
				}
			}
		}
		this.#roots = new Set(dag.roots)
		this.visited = nodes.length
	}

	/** The nodes that take `node` as an input, each once, in topological order. */
	readersOf(node: RelNode): ReadonlyArray<RelNode> {
		return this.#readers.get(node) ?? []
	}

	/** Whether `node` is a root of the DAG: a statement delivers its rows. */
	isRoot(node: RelNode): boolean {
		return this.#roots.has(node)
	}
}
