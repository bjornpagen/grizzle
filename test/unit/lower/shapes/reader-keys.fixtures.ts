/** What reader-keys.test.ts reads: its box, and the key set the key analysis reads each case's share at. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import { conservativeMeta, countedEvery, type RelNode } from "#compiler/ir/rel.ts"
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

/**
 * The anti-join's left side: the tasks, a region of a stored relation an index reads; a projection of them the
 * statement computes once, a CTE no index reads, copying their account and setting their amount to the call's
 * parameter, as metis's start read a projection setting its sittings' stage to the call's; or a fold of the tasks at
 * their account and amount.
 */
type Left = "the tasks" | "a projection computed once" | "a fold of the tasks"

/** The tasks the left side is over: every one, or the one a parameter names, whose account it then binds. */
type Values = "every task" | "one task a parameter names"

/** The anti-join's pairs: the account alone, or the account and the amount, a column the reader keeps no key at. */
type Pairs = "account alone" | "account and amount"

export interface Box {
	readonly left: Left
	readonly values: Values
	readonly pairs: Pairs
}

export const lefts = [
	"the tasks",
	"a projection computed once",
	"a fold of the tasks"
] as const satisfies ReadonlyArray<Left>
export const valuesOf = [
	"every task",
	"one task a parameter names"
] as const satisfies ReadonlyArray<Values>
export const pairsOf = [
	"account alone",
	"account and amount"
] as const satisfies ReadonlyArray<Pairs>

export const boxGen: Gen<Box> = element<Box>(
	Arr.flatMap(lefts, (left) =>
		Arr.flatMap(valuesOf, (values) => Arr.map(pairsOf, (pairs) => ({ left, values, pairs })))
	)
)

/** What a case's share is keyed at: its columns, whole where it is computed whole, and what its key set reads. */
interface ShareKeys {
	readonly columns: ReadonlyArray<string> | "whole"
	/**
	 * Each atom of the key set's sources: the anti-join's own keys, or a node read where it stands, the left side by its
	 * name or another by its kind, at the columns it binds.
	 */
	readonly reads: ReadonlyArray<string>
}

/**
 * A case's program, as metis's start: the share, every posting; the left side (`left`) over the tasks (`values`); the
 * anti-join of the left side against the share at its pairs (`pairs`); and the root, a region reading the anti-join at
 * the account a parameter names, which keys the anti-join at its account. The share is read per left row at that row's
 * pair values, keyed at the pairs' right columns, the key set the anti-join's own keys and the left rows there where an
 * index reads the left side at them; where none does and the left side's values leave its account free, its rows at
 * the pairs read where they stand would hold every account's, so the share is keyed at the anti-join's account alone,
 * each posting there read once per left row it is tested for. Its key set is KeyAnalysis's over the DAG, its root
 * whole, the projection, where the left side is one, the one node the statement computes once.
 */
export const shareKeysOf = (box: Box): ShareKeys => {
	const q = new Q()
	const tasks = q.region([
		{
			source: q.base(Task, conservativeMeta),
			bind: { id: "id", account: "account", amount: "amount" },
			constants:
				box.values === "one task a parameter names"
					? { id: q.param("task", T.uuid, "compare") }
					: {}
		}
	])
	const left = ((): RelNode => {
		switch (box.left) {
			case "the tasks":
				return tasks
			case "a projection computed once":
				return q.project(
					tasks,
					[
						["id", "id"],
						["account", "account"],
						["amount", [q.param("amount", T.int8, "emit"), T.int8]]
					],
					conservativeMeta
				)
			case "a fold of the tasks":
				return q.group(
					tasks,
					["id", "account", "amount"],
					["account", "amount"],
					[
						{ name: "n", fn: "count", op: "count()", args: [], counted: countedEvery, type: T.int8 }
					],
					conservativeMeta
				)
		}
	})()
	const share = q.region([
		{
			source: q.base(Posting, conservativeMeta),
			bind: { id: "id", account: "account", amount: "amount" },
			constants: {}
		}
	])
	const anti = q.anti(
		left,
		share,
		box.pairs === "account alone"
			? [["account", "account"]]
			: [
					["account", "account"],
					["amount", "amount"]
				]
	)
	const root = q.region([
		{
			source: anti,
			bind: { amount: "amount" },
			constants: { account: q.param("account", T.uuid, "compare") }
		}
	])
	const dag = q.build(root).dag
	const analysis = new KeyAnalysis(
		topoOrder(dag),
		new Map(Arr.map(dag.roots, (r) => [r, whole] as const)),
		[],
		() => new Map(),
		new Lookups((n) => box.left === "a projection computed once" && n === left),
		noPagedReads
	)
	const keys = analysis.keysOf(share)
	const readsOf = (of: Keys): ReadonlyArray<string> =>
		Arr.flatMap(of.sources, (s) =>
			Arr.map(atomsOf(s), (a): string =>
				a.kind === "keys"
					? a.of === anti
						? "the anti-join's keys"
						: `the keys of a ${a.of.kind}`
					: `${a.node === left ? box.left : a.node.kind} at ${Arr.join(
							Arr.map(a.bindings, (b) => b.column),
							", "
						)}`
			)
		)
	return keys.kind === "whole"
		? { columns: "whole", reads: [] }
		: { columns: keySetColumns(keys), reads: Arr.flatMap(armsIn(keys), readsOf) }
}
