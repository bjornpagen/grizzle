/**
 * What counterexamples.ts reads beside the mutant populations: each invalid mutant's counterexample, built by hand, the
 * case a witness whose turn aims at "mutant rewrote" or "mutant killed" draws. Each holds the construct the mutant's rule
 * rewrites, over facts on which its flaw shows: the mutant rewrites it and delivers other rows than the conservative
 * lowering, and the optimized lowering does not.
 */

import { constant, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import {
	conservativeMeta,
	countedEvery,
	type HeadingColumn,
	type RelNode,
	type VarDecl
} from "#compiler/ir/rel.ts"
import { exactType } from "#compiler/scalar/registry.ts"
import type { QueryCase } from "#test/support/oracle/gen/case.ts"
import { boolType, canonicallySpelled, int4Type } from "#test/support/oracle/gen/domain.ts"
import { aggregateOpId, aggregateResult, compareOpId } from "#test/support/oracle/gen/ops.ts"
import { normalQuery } from "#test/support/oracle/gen/query.ts"
import { type GenRelation, integers, schemaName } from "#test/support/oracle/gen/schema.ts"
import { literalOfValue } from "#test/support/oracle/reference/values.ts"
import { type AggregateSpec, Q } from "#test/support/unit/lower/conservative/fixtures.ts"

/** A row of integers in their canonical spelling. */
const row = (values: ReadonlyArray<number>) =>
	Arr.map(values, (v) => canonicallySpelled(literalOfValue(BigInt(v), int4Type)))

/** A query case over `relations`, each holding its rows of `facts`, its query `root` as `q` built it. */
const caseOf = (
	q: Q,
	relations: ReadonlyArray<GenRelation>,
	facts: Readonly<Record<string, ReadonlyArray<ReadonlyArray<number>>>>,
	root: RelNode
): QueryCase => ({
	schema: { name: schemaName, relations, closed: [], containments: [] },
	facts: Rec.fromEntries(
		Arr.map(relations, (r) => [r.name, Arr.map(facts[r.name] ?? [], row)] as const)
	),
	query: { dag: normalQuery(q.b.build(Arr.of(root))), params: {} },
	spelling: { mode: "drawn", edge: false }
})

/** A base read of `r` by `q`. */
const baseOf = (q: Q, r: GenRelation): RelNode =>
	q.base({ name: r.name, heading: r.columns, primaryKey: r.primaryKey }, conservativeMeta)

const R0 = integers("R0", ["k", "a"], ["k"])

/** I1: R0's a projected, its key dropped, over two rows of one a: the DISTINCT dropped delivers that a twice. */
const keyDropped = (): QueryCase => {
	const q = new Q()
	const read = q.region([{ source: baseOf(q, R0), bind: { k: "k", a: "a" }, constants: {} }])
	return caseOf(
		q,
		[R0],
		{
			R0: [
				[0, 1],
				[1, 1]
			]
		},
		q.project(read, [["a", "a"]], conservativeMeta)
	)
}

/**
 * I2: R0 joined to R1(p, c) at its k, R0's columns kept, R1 fanning each out: R1 holds two rows of R0's one k, so the
 * DISTINCT dropped delivers the parent twice.
 */
const fannedOut = (): QueryCase => {
	const R1 = integers("R1", ["p", "c"], ["p", "c"])
	const q = new Q()
	const root = q.region([
		{ source: baseOf(q, R0), bind: { k: "j", a: "a" }, constants: {} },
		{ source: baseOf(q, R1), bind: { p: "j" }, constants: {} }
	])
	return caseOf(
		q,
		[R0, R1],
		{
			R0: [[0, 1]],
			R1: [
				[0, 1],
				[0, 2]
			]
		},
		root
	)
}

/** I3: R0's key projected through abs, which -1 and 1 share: the DISTINCT dropped delivers 1 twice. */
const noninjectiveKey = (): QueryCase => {
	const q = new Q()
	const read = q.region([{ source: baseOf(q, R0), bind: { k: "k", a: "a" }, constants: {} }])
	const h = q.op("abs(integer)", [q.col(read, "k")], exactType("exactInteger", 10))
	return caseOf(
		q,
		[R0],
		{
			R0: [
				[-1, 0],
				[1, 0]
			]
		},
		q.project(read, [["h", [h, exactType("exactInteger", 10)]]], conservativeMeta)
	)
}

const counted: AggregateSpec = {
	name: "n",
	fn: "count",
	op: aggregateOpId("count", undefined),
	args: [],
	counted: countedEvery,
	type: aggregateResult("count", undefined)
}

/** I5: R0 counted by its k, the k projected away: two groups of one row each count 1, delivered twice. */
const groupKeysDropped = (): QueryCase => {
	const q = new Q()
	const read = q.region([{ source: baseOf(q, R0), bind: { k: "k", a: "a" }, constants: {} }])
	const grouped = q.group(read, ["k", "a"], ["k"], [counted], conservativeMeta)
	return caseOf(
		q,
		[R0],
		{
			R0: [
				[0, 0],
				[1, 0]
			]
		},
		q.project(grouped, [["n", "n"]], conservativeMeta)
	)
}

/** I6: the a of R0 and of R1(k, a), a union of no tags, both holding 1: UNION ALL delivers 1 twice. */
const untaggedUnion = (): QueryCase => {
	const R1 = integers("R1", ["k", "a"], ["k"])
	const q = new Q()
	const arm = (r: GenRelation) =>
		q.project(
			q.region([{ source: baseOf(q, r), bind: { k: "k", a: "a" }, constants: {} }]),
			[["a", "a"]],
			conservativeMeta
		)
	return caseOf(q, [R0, R1], { R0: [[0, 1]], R1: [[0, 1]] }, q.union([arm(R0), arm(R1)], []))
}

/**
 * I7: R0's k where it is among the first two of R0's k over R0's product with itself, ordered: the product repeats
 * each k, so the DISTINCT dropped beneath the EXISTS leaves the first two rows both 1, and 2 loses its witness.
 */
const existsOverTake = (): QueryCase => {
	const K = integers("K", ["v"], ["v"])
	const q = new Q()
	const left = q.region([{ source: baseOf(q, K), bind: { v: "v" }, constants: {} }])
	const product = q.region([
		{ source: baseOf(q, K), bind: { v: "v" }, constants: {} },
		{ source: baseOf(q, K), bind: { v: "w" }, constants: {} }
	])
	const projected = q.project(product, [["v", "v"]], conservativeMeta)
	const taken = q.take(
		projected,
		{ keys: [{ column: statedFieldName("v"), dir: "asc" }] },
		{ kind: "literal", k: 2n },
		[],
		conservativeMeta
	)
	return caseOf(q, [K], { K: [[1], [2]] }, q.semi(left, taken, [["v", "v"]]))
}

/** A column of int4 named `name`. */
const int4Column = (name: string): HeadingColumn => ({
	name: statedFieldName(name),
	type: int4Type
})

/**
 * I8: the closure of the edges E(s, d) read where s < d, the acyclic closure's base: 1 → 2 → 4 and 1 → 4 itself, so
 * (1, 4) is an edge and a path, which the base and the first step each deliver once, each under a DISTINCT of its own:
 * UNION ALL delivers it twice.
 */
const edgeAndPath = (): QueryCase => {
	const E = integers("E", ["s", "d"], ["s", "d"])
	const q = new Q()
	const b = q.b
	const read = q.region([{ source: baseOf(q, E), bind: { s: "s", d: "d" }, constants: {} }])
	const forward = b.node({
		loc: undefined,
		meta: conservativeMeta,
		kind: "Filter",
		input: read,
		pred: q.op(compareOpId(int4Type, "lt"), [q.col(read, "s"), q.col(read, "d")], boolType),
		heading: read.heading
	})
	const state = [int4Column("src"), int4Column("dst")]
	const edges = b.node({
		loc: undefined,
		meta: conservativeMeta,
		kind: "ProjectSet",
		input: forward,
		out: [
			{ name: statedFieldName("src"), expr: q.col(forward, "s") },
			{ name: statedFieldName("dst"), expr: q.col(forward, "d") }
		],
		heading: state
	})
	const rec = b.reserve()
	const self = b.node({
		loc: undefined,
		meta: conservativeMeta,
		kind: "SelfRef",
		recursive: rec,
		heading: state
	})
	const variable = (name: string): VarDecl => ({
		id: b.ids.var(),
		name: statedFieldName(name),
		type: int4Type
	})
	const [vSrc, vMid, vDst] = [variable("src"), variable("mid"), variable("dst")]
	const region = b.node({
		loc: undefined,
		meta: conservativeMeta,
		kind: "MatchRegion",
		scope: b.ids.scope(),
		vars: [vSrc, vMid, vDst],
		occurrences: [
			{
				id: b.ids.occurrence(),
				source: self,
				bindings: [
					{ column: statedFieldName("src"), var: vSrc },
					{ column: statedFieldName("dst"), var: vMid }
				],
				constants: []
			},
			{
				id: b.ids.occurrence(),
				source: edges,
				bindings: [
					{ column: statedFieldName("src"), var: vMid },
					{ column: statedFieldName("dst"), var: vDst }
				],
				constants: []
			}
		],
		equalities: [],
		correlated: [],
		heading: [int4Column("src"), int4Column("mid"), int4Column("dst")]
	})
	const step = b.node({
		loc: undefined,
		meta: conservativeMeta,
		kind: "ProjectSet",
		input: region,
		out: [
			{ name: statedFieldName("src"), expr: q.col(region, "src") },
			{ name: statedFieldName("dst"), expr: q.col(region, "dst") }
		],
		heading: state
	})
	const closure = b.define(rec, {
		loc: undefined,
		meta: conservativeMeta,
		kind: "Recursive",
		name: "closure1",
		base: edges,
		step,
		self,
		termination: { kind: "finiteCarrier", stateEstimate: 4096n, premises: [] },
		origin: [],
		heading: state
	})
	return caseOf(
		q,
		[E],
		{
			E: [
				[1, 2],
				[2, 4],
				[1, 4]
			]
		},
		closure
	)
}

/** Each invalid mutant's counterexample, built by hand. */
/** The invalid mutants the non-reproduction populations hold. */
export type CounterMutant = "I1" | "I2" | "I3" | "I5" | "I6" | "I7" | "I8"

export const counterexampleOf: { readonly [M in CounterMutant]: Gen<QueryCase> } = {
	I1: constant(keyDropped()),
	I2: constant(fannedOut()),
	I3: constant(noninjectiveKey()),
	I5: constant(groupKeysDropped()),
	I6: constant(untaggedUnion()),
	I7: constant(existsOverTake()),
	I8: constant(edgeAndPath())
}
