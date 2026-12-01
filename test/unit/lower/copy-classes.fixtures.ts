/**
 * What copy-classes.test.ts reads: its box and the DAG of a case.
 *
 * A DAG of `copies` copies of one fold, each over a scan of Task of its own, counting each account's tasks, beside
 * `others` folds over relations no copy reads, each counting its rows by its key: every fold a root, uncorrelated and
 * expensive, so each is a candidate of the CTE policy's classes of copies (cte-policy copyClasses, rule 3d).
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { conservativeMeta, type RelNode, type ValidDag } from "#compiler/ir/rel.ts"
import { Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"

/** A case: how many copies of the fold over Task, and how many folds beside them over other relations. */
export interface Box {
	readonly copies: 1 | 2 | 3
	readonly others: 0 | 1 | 4
}

export const boxGen: Gen<Box> = element<Box>(
	Arr.flatMap([1, 2, 3] as const, (copies) =>
		Arr.map([0, 1, 4] as const, (others) => ({ copies, others }))
	)
)

/** The relations the other folds count, none of them Task, each by its key. */
const otherFolds: ReadonlyArray<readonly [string, string]> = [
	["Account", "id"],
	["AutomaticTask", "task"],
	["ManualTask", "task"],
	["TaskNote", "task"]
]

/** A case's DAG, its copies of the fold over Task, in their order, and its other folds. */
export interface Built {
	readonly dag: ValidDag
	readonly copies: ReadonlyArray<RelNode>
	readonly others: ReadonlyArray<RelNode>
}

export const built = (box: Box): Built => {
	const ir = new Ir(workModel())
	const count = (relation: string, key: string, bound: ReadonlyArray<string>): RelNode =>
		ir.group(ir.base(relation), bound, [key], [{ name: "n", agg: "count" }], conservativeMeta)
	const copies = Array.from({ length: box.copies }, () =>
		count("Task", "account", ["id", "account"])
	)
	const others = Arr.map(otherFolds.slice(0, box.others), ([relation, key]) =>
		count(relation, key, [key])
	)
	return { dag: ir.b.build([...copies, ...others]), copies, others }
}
