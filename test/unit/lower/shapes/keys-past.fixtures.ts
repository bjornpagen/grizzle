/** What keys-past.test.ts reads: its box, and the key set the key analysis reads each case's share at. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import { conservativeMeta, type RelNode } from "#compiler/ir/rel.ts"
import {
	KeyAnalysis,
	keySetReads,
	Lookups,
	noPagedReads,
	whole
} from "#compiler/lower/shapes/share/keys.ts"
import { Posting, Q, T, Task } from "#test/support/unit/lower/conservative/fixtures.ts"

/** The node computed over the share that the region's key set reads: an anti-join of the tasks against it, or one over it. */
export type Over =
	| "an anti-join"
	| "a filter of an anti-join"
	| "a projection of an anti-join"
	| "a region of an anti-join"

/** The tasks the anti-join keeps: one account's, the account a parameter names, or every one. */
export type Tasks = "one account's" | "every account's"

export interface Box {
	readonly over: Over
	readonly tasks: Tasks
}

const overs = [
	"an anti-join",
	"a filter of an anti-join",
	"a projection of an anti-join",
	"a region of an anti-join"
] as const satisfies ReadonlyArray<Over>

export const boxGen: Gen<Box> = element<Box>(
	Arr.flatMap(overs, (over) =>
		Arr.map(["one account's", "every account's"] as const, (tasks) => ({ over, tasks }))
	)
)

/** What a case's share is keyed at: its columns, whole where it is computed whole, and the nodes its key set reads. */
export interface ShareKeys {
	readonly columns: ReadonlyArray<string> | "whole"
	/** Each node the key set reads: the tasks, or another by its kind. */
	readonly reads: ReadonlyArray<string>
}

/**
 * A case's program, as metis's showItem: the share, every posting; the tasks it does not hold, the tasks' anti-join
 * against it at their id, and `over` that anti-join (`over`); a region reading the share at its id, x; and the root,
 * a region joining `over`, its id at x, to that region at x. The region's key set is its one reader's, the root's,
 * which `over` restricts where the tasks are one account's, the account a parameter names: a key set that reads a node
 * computed over the share, and so the share is keyed, where at all, at that region's key set read past it
 * (keys.ts keysPast), the anti-join's tasks. Its key set is KeyAnalysis's over the DAG, its root whole.
 */
export const shareKeysOf = (box: Box): ShareKeys => {
	const q = new Q()
	const tasks = q.region([
		{
			source: q.base(Task, conservativeMeta),
			bind: { id: "id", account: "account", amount: "amount" },
			constants:
				box.tasks === "one account's" ? { account: q.param("account", T.uuid, "compare") } : {}
		}
	])
	const share = q.region([
		{
			source: q.base(Posting, conservativeMeta),
			bind: { id: "id", amount: "amount" },
			constants: {}
		}
	])
	const anti = q.anti(tasks, share, [["id", "id"]])
	const { node: over, id } = ((): { readonly node: RelNode; readonly id: string } => {
		switch (box.over) {
			case "an anti-join":
				return { node: anti, id: "id" }
			case "a filter of an anti-join":
				return {
					node: q.filter(anti, q.op("int8ge", [q.col(anti, "amount"), q.int(0, T.int8)], T.bool)),
					id: "id"
				}
			case "a projection of an anti-join":
				return { node: q.project(anti, [["task", "id"]], conservativeMeta), id: "task" }
			case "a region of an anti-join":
				return {
					node: q.region([{ source: anti, bind: { id: "task" }, constants: {} }]),
					id: "task"
				}
		}
	})()
	const region = q.region([{ source: share, bind: { id: "x", amount: "amount" }, constants: {} }])
	const root = q.region([
		{ source: over, bind: { [id]: "x" }, constants: {} },
		{ source: region, bind: { x: "x", amount: "amount" }, constants: {} }
	])
	const dag = q.build(root).dag
	const analysis = new KeyAnalysis(
		topoOrder(dag),
		new Map(Arr.map(dag.roots, (r) => [r, whole] as const)),
		[],
		() => new Map(),
		new Lookups(() => false),
		noPagedReads
	)
	const keys = analysis.keysOf(share)
	return keys.kind === "whole"
		? { columns: "whole", reads: [] }
		: {
				columns: keys.columns,
				reads: Arr.map(keySetReads(keys), (n) => (n === tasks ? "the tasks" : n.kind))
			}
}
