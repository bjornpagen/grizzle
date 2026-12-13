/**
 * Lineage's documents (reference.fixtures.ts): a document founds one parent and one child of it, and its call's input
 * (`documentOf`). It imports no compiler module, since every ingest worker of a load loads it through the facts module
 * (reference.facts.ts).
 *
 * @module
 */

/**
 * What a document breaks, beside its parent and child: nothing; `orphan`, its child's parent, which it does not state
 * and no document founds (the immediate foreign key into Parent, at its statement's end); `negative note`, a note of its
 * child of negative words (the CHECK Words_counted, as its row is inserted); or both, which the per-call statement meets
 * the CHECK of first, a row's CHECK raising as it is inserted and an immediate foreign key only at the statement's end.
 */
export const lineageFaults = ["none", "orphan", "negative note", "both"] as const
export type LineageFault = (typeof lineageFaults)[number]

/** One document: a parent `parent` and its child `child`, both its own, the child's note, and its fault. */
export interface Lineage {
	readonly parent: number
	readonly child: number
	readonly fault: LineageFault
}

/** A document's call of `load`: its parent and its child, and no parameter. */
export const documentOf = (d: Lineage) => ({
	params: {},
	facts: {
		insert: {
			Parent: d.fault === "orphan" || d.fault === "both" ? [] : [{ parent: d.parent }],
			Child: [{ parent: d.parent, child: d.child }],
			Note: [
				{ child: d.child, words: d.fault === "negative note" || d.fault === "both" ? -1 : d.child }
			]
		}
	}
})
