/** What keys-over.test.ts reads: its box, and the key set a statement computes each case's share at. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import { conservativeMeta, inputsOf, type RelNode } from "#compiler/ir/rel.ts"
import {
	keySetColumns,
	keyPlan,
	keySetReads,
	noPagedReads,
	rowReaders,
	whole
} from "#compiler/lower/shapes/share/keys.ts"
import {
	type OccurrenceSpec,
	Posting,
	Q,
	T,
	Task
} from "#test/support/unit/lower/conservative/fixtures.ts"

/**
 * How one copy of the share is read at a key set that reads a node computed over the share: a region reading it whose
 * key set reads that node (KeyAnalysis #crossing, its `above`), an anti-join's right side whose left is that node
 * (#atLeftRows), or a filter of it whose key set reads that node.
 */
type Via = "a region's key set" | "an anti-join's left rows" | "a filter's key set"

/**
 * The node computed over the share that the read's key set reads: an anti-join of the tasks against the copy read,
 * against the share's other copy, or against a copy of another sub-query computed once whose other copy reads the
 * share's other copy.
 */
type Over = "the copy read" | "a sibling copy" | "a copy of a sub-query over the share"

/** The tasks the anti-join keeps: one account's, the account a parameter names, or every one. */
type Tasks = "one account's" | "every account's"

export interface Box {
	readonly via: Via
	readonly over: Over
	readonly tasks: Tasks
}

export const vias = [
	"a region's key set",
	"an anti-join's left rows",
	"a filter's key set"
] as const satisfies ReadonlyArray<Via>

export const overs = [
	"the copy read",
	"a sibling copy",
	"a copy of a sub-query over the share"
] as const satisfies ReadonlyArray<Over>

export const tasksOf = ["one account's", "every account's"] as const satisfies ReadonlyArray<Tasks>

export const boxGen: Gen<Box> = element<Box>(
	Arr.flatMap(vias, (via) =>
		Arr.flatMap(overs, (over) => Arr.map(tasksOf, (tasks) => ({ via, over, tasks })))
	)
)

/**
 * What a case's statement computes its share at (keyPlan): its columns and the nodes its key set reads, each the
 * tasks or another by its kind (`keys`); `whole` where it computes the share whole; `in place` where every read of
 * every copy is made per row of a driver (lower/shapes/share/keys.ts rowReaders), an anti-join's right side read at
 * each left row's id, each lowered at that row, so no read reads a computation of the share.
 */
type ShareKeys =
	| {
			readonly kind: "keys"
			readonly columns: ReadonlyArray<string>
			readonly reads: ReadonlyArray<string>
	  }
	| { readonly kind: "whole" }
	| { readonly kind: "in place" }

/**
 * A case's statement, as metis's showItem: the share, a sub-query the statement computes once at two copies, S1 and
 * S2, each every posting; the tasks, one account's where a parameter names it; the node `over` the share, an anti-join
 * of the tasks against S1, against S2, or against P2, where P1, a projection of S2, and P2, one of another posting
 * region, are copies of a second sub-query computed once; and S1 read `via` a region joined to that anti-join at its
 * id in the root, an anti-join of that anti-join against S1, or a filter of S1 joined so. Every other copy is read at
 * the tasks' rows alone: S2 by an anti-join of the tasks against it, or by P1, which an anti-join of the tasks reads,
 * each read in the root at a variable of its own. The share's key set reads, at S1, a node over the share, its own
 * computation or one that reads it: keyed at it, a cycle no order computes first (keyedOrder); read past it
 * (KeyAnalysis #over, #readAt), the anti-join's tasks.
 */
export const shareKeysOf = (box: Box): ShareKeys => {
	const q = new Q()
	const postings = (): RelNode =>
		q.region([
			{
				source: q.base(Posting, conservativeMeta),
				bind: { id: "id", amount: "amount" },
				constants: {}
			}
		])
	const tasks = q.region([
		{
			source: q.base(Task, conservativeMeta),
			bind: { id: "id", account: "account", amount: "amount" },
			constants:
				box.tasks === "one account's" ? { account: q.param("account", T.uuid, "compare") } : {}
		}
	])
	const [s1, s2] = [postings(), postings()]
	const unkept = (of: RelNode): RelNode => q.anti(tasks, of, [["id", "id"]])
	/** The node over the share, the second sub-query's copies where there is one, and the reads of the other copies. */
	const { over, once, others } = ((): {
		readonly over: RelNode
		readonly once: ReadonlyArray<ReadonlyArray<RelNode>>
		readonly others: ReadonlyArray<RelNode>
	} => {
		switch (box.over) {
			case "the copy read":
				return { over: unkept(s1), once: [[s1, s2]], others: [unkept(s2)] }
			case "a sibling copy":
				return { over: unkept(s2), once: [[s1, s2]], others: [] }
			case "a copy of a sub-query over the share": {
				const p1 = q.project(s2, [["id", "id"]], conservativeMeta)
				const p2 = q.project(postings(), [["id", "id"]], conservativeMeta)
				return {
					over: unkept(p2),
					once: [
						[s1, s2],
						[p1, p2]
					],
					others: [unkept(p1)]
				}
			}
		}
	})()
	const read = ((): ReadonlyArray<OccurrenceSpec> => {
		switch (box.via) {
			case "a region's key set":
				return [
					{ source: over, bind: { id: "x" }, constants: {} },
					{
						source: q.region([{ source: s1, bind: { id: "x", amount: "amount" }, constants: {} }]),
						bind: { x: "x", amount: "amount" },
						constants: {}
					}
				]
			case "an anti-join's left rows":
				return [{ source: q.anti(over, s1, [["id", "id"]]), bind: { id: "x" }, constants: {} }]
			case "a filter's key set":
				return [
					{ source: over, bind: { id: "x" }, constants: {} },
					{
						source: q.filter(s1, q.op("int8ge", [q.col(s1, "amount"), q.int(0, T.int8)], T.bool)),
						bind: { id: "x", amount: "amount" },
						constants: {}
					}
				]
		}
	})()
	const root = q.region([
		...read,
		...Arr.map(others, (other, i) => ({ source: other, bind: { id: `y${i}` }, constants: {} }))
	])
	const dag = q.build(root).dag
	const plan = keyPlan({
		nodes: topoOrder(dag),
		roots: new Map(Arr.map(dag.roots, (r) => [r, whole] as const)),
		once,
		fixed: () => new Map(),
		paged: noPagedReads,
		inputs: inputsOf,
		height: () => 0
	})
	const nodes = topoOrder(dag)
	const perRow = rowReaders(nodes)
	const readers = (copy: RelNode) => Arr.filter(nodes, (n) => inputsOf(n).includes(copy))
	if (
		Arr.every([s1, s2], (copy) =>
			Arr.every(readers(copy), (reader) => perRow.get(copy)?.has(reader) === true)
		)
	) {
		return { kind: "in place" }
	}
	const keys = defined(plan.once[0], "the share's key set")
	return keys.kind === "whole"
		? { kind: "whole" }
		: {
				kind: "keys",
				columns: keySetColumns(keys),
				reads: Arr.map(keySetReads(keys), (n) => (n === tasks ? "the tasks" : n.kind))
			}
}
