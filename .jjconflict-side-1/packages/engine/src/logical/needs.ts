/**
 * What a query's rows need of a call's inputs (ir/needs.ts Needs), proved from its node alone, kind by kind: a row exists
 * only where every relation it is joined from holds one, so a member whose every rule matches a relation parameter
 * holds no fact where that parameter holds none. Expressions never add a row, so none is read; a proof is sound where
 * it claims less, so every kind whose rows may exist without its inputs' claims `always` of what it does not read.
 */
import { always, both, either, needing, type Needs, never } from "#compiler/ir/needs.ts"
import { type RelNode, rowSupport } from "#compiler/ir/rel.ts"

/**
 * What `node`'s rows need of the call's inputs, each node of its DAG read once, by its row support (ir/rel.ts
 * rowSupport, the one statement emptiedBy reads too): of every input's where it needs a row of each, of any input's
 * where a row of any, nothing where its rows are free of its inputs, the facts of a call's input where it reads one,
 * and never where it holds no row.
 */
export const needsOf = (node: RelNode): Needs => {
	const proved = new Map<RelNode, Needs>()
	const of = (n: RelNode): Needs => {
		const known = proved.get(n)
		if (known !== undefined) {
			return known
		}
		const needs = own(n)
		proved.set(n, needs)
		return needs
	}
	const own = (n: RelNode): Needs => {
		const support = rowSupport(n)
		switch (support.kind) {
			case "every":
				return both(support.inputs.map(of))
			case "any":
				return either(support.inputs.map(of))
			case "free":
				return always
			case "input":
				return needing(support.input)
			case "none":
				return never
		}
	}
	return of(node)
}
