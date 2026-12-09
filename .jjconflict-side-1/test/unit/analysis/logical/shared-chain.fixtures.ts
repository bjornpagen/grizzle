import { indices } from "@bjornpagen/grizzle-text/base/array"
import { conservativeMeta, type RelNode, type ValidDag } from "#compiler/ir/rel.ts"
import { Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"

/**
 * The shared chain of closure-cost.test.ts, split out of closure-cost.fixtures.ts: what an isolate that analyzes a
 * chain imports (closure-cost.isolate.fixtures.ts), so its heap holds the IR builder and the work model alone, never
 * the closure fixtures' tables and spaces.
 */

/**
 * Two queries of one compile reading one shared sub-DAG of n nodes, as a compile's queries read one closed import: a
 * chain of n projections over the tasks, each keeping their columns, and each query its own account with its tasks
 * attached; built by one builder, so the queries read the one chain node and hold their own nodes under labels apart.
 * `inner` is the node the chain's last projection reads, a node of the chain no attachment revises.
 */
export const sharedChain = (
	n: number
): {
	readonly shared: RelNode
	readonly inner: RelNode
	readonly queries: readonly [ValidDag, ValidDag]
} => {
	const q = new Ir(workModel())
	let inner = q.base("Task")
	let shared = inner
	for (const _ of indices(n)) {
		inner = shared
		shared = q.project(
			shared,
			[
				["id", "id"],
				["account", "account"],
				["kind", "kind"]
			],
			conservativeMeta
		)
	}
	const query = (name: string): ValidDag =>
		q.build(q.attach(q.base("Account"), shared, name, [["id", "account"]], "array", undefined)).dag
	return { shared, inner, queries: [query("tasks"), query("work")] }
}
