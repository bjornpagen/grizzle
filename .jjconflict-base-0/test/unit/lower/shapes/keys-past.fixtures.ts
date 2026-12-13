/** What keys-past.test.ts reads: its box, and the key set the key analysis reads each case's share at. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import { conservativeMeta, type RelNode } from "#compiler/ir/rel.ts"
import {
	armsIn,
	atomsOf,
	KeyAnalysis,
	keySetColumns,
	type Keys,
	Lookups,
	noPagedReads,
	whole
} from "#compiler/lower/shapes/share/keys.ts"
import { Posting, Q, T, Task } from "#test/support/unit/lower/conservative/fixtures.ts"

/** The node computed over the share that the region's key set reads: an anti-join of the tasks against it, or one over it. */
type Over =
	| "an anti-join"
	| "a filter of an anti-join"
	| "a projection of an anti-join"
	| "a region of an anti-join"

/** The tasks the anti-join keeps: one account's, the account a parameter names, or every one. */
type Tasks = "one account's" | "every account's"

/**
 * What else the root reads of `over`: nothing, or a stage a projection of it sets to the call's parameter, at a variable
 * nothing else binds, as metis's start and showItem read their sessions' parts at the call's stage.
 */
type Stage = "no stage" | "the call's stage"

export interface Box {
	readonly over: Over
	readonly tasks: Tasks
	readonly stage: Stage
}

const overs = [
	"an anti-join",
	"a filter of an anti-join",
	"a projection of an anti-join",
	"a region of an anti-join"
] as const satisfies ReadonlyArray<Over>

export const boxGen: Gen<Box> = element<Box>(
	Arr.flatMap(overs, (over) =>
		Arr.flatMap(["one account's", "every account's"] as const, (tasks) =>
			Arr.map(["no stage", "the call's stage"] as const, (stage) => ({ over, tasks, stage }))
		)
	)
)

/** What a case's share is keyed at: its columns, whole where it is computed whole, and the nodes its key set reads. */
interface ShareKeys {
	readonly columns: ReadonlyArray<string> | "whole"
	/** Each node the key set reads, the tasks or another by its kind, at the columns it binds to its source's keys. */
	readonly reads: ReadonlyArray<string>
}

/**
 * A case's program, as metis's showItem: the share, every posting; the tasks it does not hold, the tasks' anti-join
 * against it at their id, and `over` that anti-join (`over`); a region reading the share at its id, x; and the root,
 * a region joining `over`, its id at x, to that region at x, and where the case has the call's stage, `over` read
 * instead through a projection of its id and a stage the call's parameter sets, which the root binds to a variable
 * nothing else binds. The region's key set is its one reader's, the root's, which `over` restricts where the tasks are
 * one account's, the account a parameter names: a key set that reads a node computed over the share, and so the share
 * is keyed, where at all, at that region's key set read past it (keys.ts keysPast), the anti-join's tasks. Its key set
 * is KeyAnalysis's over the DAG, its root whole.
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
	const read =
		box.stage === "no stage"
			? { source: over, bind: { [id]: "x" }, constants: {} }
			: {
					source: q.project(
						over,
						[
							[id, id],
							["stage", [q.param("stage", T.text, "emit"), T.text]]
						],
						conservativeMeta
					),
					bind: { [id]: "x", stage: "stage" },
					constants: {}
				}
	const root = q.region([
		read,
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
	/** Each node `of`'s sources read, through the key sets they read, at the columns it binds to its source's keys. */
	const readsOf = (of: Keys): ReadonlyArray<string> =>
		Arr.flatMap(of.sources, (s) =>
			Arr.flatMap(atomsOf(s), (a): ReadonlyArray<string> => {
				if (a.kind === "keys") {
					return readsOf(a.keys)
				}
				const at = Arr.filter(a.bindings, (b) => Arr.some(s.keys, (k) => k.slot === b.slot))
				return [
					`${a.node === tasks ? "the tasks" : a.node.kind} at ${Arr.join(
						Arr.map(at, (b) => b.column),
						", "
					)}`
				]
			})
		)
	return keys.kind === "whole"
		? { columns: "whole", reads: [] }
		: { columns: keySetColumns(keys), reads: Arr.flatMap(armsIn(keys), readsOf) }
}
