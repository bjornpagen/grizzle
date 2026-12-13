/**
 * Lineage's documents (reference.fixtures.ts): a document founds one parent and one child of it, and its call's input
 * (`documentOf`). It imports no compiler module, since every ingest worker of a load loads it through the facts module
 * (reference.facts.ts).
 *
 * @module
 */

/** One document: a parent `parent` and its child `child`, both its own. */
export interface Lineage {
	readonly parent: number
	readonly child: number
}

/** A document's call of `load`: its parent and its child, and no parameter. */
export const documentOf = (d: Lineage) => ({
	params: {},
	facts: {
		insert: {
			Parent: [{ parent: d.parent }],
			Child: [{ parent: d.parent, child: d.child }]
		}
	}
})
