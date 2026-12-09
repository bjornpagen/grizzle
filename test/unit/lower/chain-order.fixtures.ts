/** What the property of chain-order.test.ts reads: its box, its regions and the order it restates. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { outerOf } from "#compiler/analysis/physical/rules.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { conservativeMeta, type NodeOf } from "#compiler/ir/rel.ts"
import type { ChainStep } from "#compiler/lower/optimize/cte-policy/index.ts"
import { int4Type } from "#test/support/oracle/gen/domain.ts"
import { normalQuery } from "#test/support/oracle/gen/query.ts"
import { literalOfValue } from "#test/support/oracle/reference/values.ts"
import { Q } from "#test/support/unit/lower/conservative/fixtures.ts"

export type Feature =
	| "a take chained after the occurrence it reads"
	| "the take written first"
	| "a chain the take would lead"

type Column = "p0" | "k" | "p1"

/**
 * One region of the box: a stored relation R0 (p0, k, p1) under its primary key `key`, and a take of one row of a
 * closed K1 (p0, p1) correlated, at its p0, to R0's column `reads`, binding its p0 to R0's variable p0 and its p1 to
 * `taken` (R0's k, or a variable of its own); written lead first or take first; its chain started at `bound`.
 */
interface Case {
	readonly key: ReadonlyArray<Column>
	readonly reads: Column
	readonly taken: "k" | "taken"
	readonly takeFirst: boolean
	readonly bound: ReadonlyArray<"p0" | "k">
}

export const caseGen: Gen<Case> = (source) => ({
	key: source.draw(element([["p0", "k"], ["k"], ["p0"]] as const)),
	reads: source.draw(element(["p1", "p0", "k"] as const)),
	taken: source.draw(element(["k", "taken"] as const)),
	takeFirst: source.draw(element([false, true])),
	bound: source.draw(element([[], ["p0"], ["k"]] as const))
})

const factsOf = (rows: ReadonlyArray<ReadonlyArray<number>>) =>
	Arr.map(rows, (row) => Arr.map(row, (value) => literalOfValue(BigInt(value), int4Type)))

/** The case's region, as the normalized DAG states it. */
export const regionOf = (c: Case): NodeOf<"MatchRegion"> => {
	const q = new Q()
	const column = (name: string) => ({ name: statedFieldName(name), type: int4Type })
	const lead = q.base(
		{ name: "R0", heading: [column("p0"), column("k"), column("p1")], primaryKey: c.key },
		conservativeMeta
	)
	const pool = q.closed(
		"K1",
		[column("p0"), column("p1")],
		factsOf([
			[1, 1],
			[1, 3],
			[2, 1]
		])
	)
	const taken = q.take(
		pool,
		{
			keys: [
				{ column: statedFieldName("p0"), dir: "asc" },
				{ column: statedFieldName("p1"), dir: "asc" }
			]
		},
		{ kind: "literal", k: 1n },
		[{ column: "p0", expr: q.col(lead, c.reads) }],
		conservativeMeta
	)
	const occurrences = [
		{ source: lead, bind: { p0: "p0", k: "k", p1: "p1" }, constants: {} },
		{ source: taken, bind: { p0: "p0", p1: c.taken }, constants: {} }
	] as const
	const root = q.region(c.takeFirst ? [occurrences[1], occurrences[0]] : occurrences)
	const [region, ...more] = Arr.filter(
		topoOrder(normalQuery(q.b.build(Arr.of(root)))),
		(n): n is NodeOf<"MatchRegion"> => n.kind === "MatchRegion"
	)
	if (region === undefined || more.length > 0) {
		throw new Error("the case's DAG holds one region")
	}
	return region
}

/**
 * The first step of `steps` that reads what no step before it binds, restated over the region: a variable no step
 * before it binds and the chain does not start at, or another occurrence's source no step before it reads; none
 * when every step follows what it reads.
 */
export const misplaced = (
	region: NodeOf<"MatchRegion">,
	steps: ReadonlyArray<ChainStep>,
	bound: ReadonlyArray<string>
): ChainStep | undefined => {
	const vars = new Set(bound)
	const before = new Set<string>()
	for (const step of steps) {
		const source = step.occurrence.source
		const reads = Arr.every(outerOf(source), (c) =>
			c.node === region.id
				? vars.has(c.column)
				: before.has(c.node) || Arr.every(region.occurrences, (o) => o.source.id !== c.node)
		)
		if (!reads) {
			return step
		}
		before.add(source.id)
		for (const b of step.occurrence.bindings) {
			vars.add(b.var.name)
		}
	}
	return undefined
}
