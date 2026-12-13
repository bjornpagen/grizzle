/** What correlated-keys.test.ts reads: its box, and the key set a statement computes each case's share at. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import { conservativeMeta, inputsOf } from "#compiler/ir/rel.ts"
import {
	keySetColumns,
	keyPlan,
	keySetReads,
	noPagedReads,
	whole
} from "#compiler/lower/shapes/share/keys.ts"
import {
	Account,
	type OccurrenceSpec,
	plainRegion,
	Posting,
	Q,
	T,
	Task
} from "#test/support/unit/lower/conservative/fixtures.ts"
import { outerCol } from "#test/support/unit/lower/rewrite/support.ts"
import { shapedFacts } from "#test/support/unit/lower/shapes/support.ts"

/**
 * How the region reads the postings correlated, as an import bound to an outer value is: a region of them whose
 * account's variable is correlated to the outer column, or such a region joining them to their account, two reads.
 */
type Read = "a region of the postings" | "a region of the postings and their account"

/**
 * The outer column the correlated postings' account equals: the id of the tasks read beside them, or the region's own
 * variable that id binds.
 */
type Outer = "the tasks' id" | "the region's variable"

export interface Box {
	readonly read: Read
	readonly outer: Outer
}

export const reads = [
	"a region of the postings",
	"a region of the postings and their account"
] as const satisfies ReadonlyArray<Read>

export const outers = [
	"the tasks' id",
	"the region's variable"
] as const satisfies ReadonlyArray<Outer>

export const boxGen: Gen<Box> = element<Box>(
	Arr.flatMap(reads, (read) => Arr.map(outers, (outer) => ({ read, outer })))
)

/**
 * What a case's statement computes its share at (keyPlan): its columns and the nodes its key set reads, the tasks or
 * another by its kind; undefined where it computes the share whole.
 */
type ShareKeys =
	| { readonly columns: ReadonlyArray<string>; readonly reads: ReadonlyArray<string> }
	| undefined

/**
 * A case's statement: a region reading one account's tasks, the account a parameter names, its id at `t`; the
 * postings `read` correlated to that id (`outer`), their account at `c`, a variable of its own the region equates with
 * nothing; and the accounts at `c`, a sub-query the statement computes once. The postings' account is `t` at every row,
 * which the physical analysis fixes (PhysicalProps fixed, outer), so the accounts are read at the tasks' ids
 * (KeyAnalysis #crossing, its classes merged), where `c` alone is bound by nothing the crossing reads where it stands.
 */
export const shareKeysOf = (box: Box): ShareKeys => {
	const q = new Q()
	const accounts = q.region([
		{ source: q.base(Account, conservativeMeta), bind: { id: "id", name: "name" }, constants: {} }
	])
	const tasks = q.base(Task, conservativeMeta)
	const region = q.b.reserve()
	const outer =
		box.outer === "the tasks' id"
			? outerCol(q, tasks.id, "id", T.uuid)
			: outerCol(q, region, "t", T.uuid)
	const postings: ReadonlyArray<OccurrenceSpec> = [
		{ source: q.base(Posting, conservativeMeta), bind: { id: "p", account: "of" }, constants: {} },
		...(box.read === "a region of the postings and their account"
			? [{ source: q.base(Account, conservativeMeta), bind: { id: "of" }, constants: {} }]
			: [])
	]
	const correlated: OccurrenceSpec = {
		source: q.regionWith(postings, {
			...plainRegion,
			correlated: [{ name: "of", type: T.uuid, expr: outer }]
		}),
		bind: { p: "p", of: "c" },
		constants: {}
	}
	const root = q.regionWith(
		[
			{
				source: tasks,
				bind: { id: "t" },
				constants: { account: q.param("account", T.uuid, "compare") }
			},
			correlated,
			{ source: accounts, bind: { id: "c" }, constants: {} }
		],
		{ ...plainRegion, id: { kind: "reserved", id: region } }
	)
	const dag = q.build(root).dag
	const plan = keyPlan({
		nodes: topoOrder(dag),
		roots: new Map(Arr.map(dag.roots, (r) => [r, whole] as const)),
		once: [[accounts]],
		fixed: shapedFacts(dag, {}, "placement").facts.fixed,
		paged: noPagedReads,
		inputs: inputsOf,
		height: () => 0
	})
	const keys = defined(plan.once[0], "the share's key set")
	return keys.kind === "whole"
		? undefined
		: {
				columns: keySetColumns(keys),
				reads: Arr.map(keySetReads(keys), (n) => (n === tasks ? "the tasks" : n.kind))
			}
}
