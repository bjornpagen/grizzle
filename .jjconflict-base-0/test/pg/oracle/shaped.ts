/**
 * Cases built to a shape: a query of the oracle's builder (unit/lower/conservative/fixtures.ts Q) over relations of
 * integers keyed by k, its facts drawn, which the oracle properties' aims construct to reach a situation on every draw
 * (conservative.fixtures.ts conservativeAims, optimized/aims.ts situationAims).
 */
import { array, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { ScalarExpr, TypedLiteral } from "#compiler/ir/expr.ts"
import { conservativeMeta, countedEvery, type Heading, type RelNode } from "#compiler/ir/rel.ts"
import type { QueryCase } from "#test/support/oracle/gen/case.ts"
import {
	boolType,
	canonicallySpelled,
	int4Type,
	type SpelledValue,
	spelledAt,
	valueClasses
} from "#test/support/oracle/gen/domain.ts"
import type { GenFacts } from "#test/support/oracle/gen/facts.ts"
import { aggregateOpId, aggregateResult, compareOpId } from "#test/support/oracle/gen/ops.ts"
import { type GenParam, normalQuery } from "#test/support/oracle/gen/query.ts"
import {
	closedHeading,
	type GenClosed,
	type GenContainment,
	type GenRelation,
	schemaName
} from "#test/support/oracle/gen/schema.ts"
import { elementAt } from "#test/support/oracle/pick.ts"
import { literalOfValue } from "#test/support/oracle/reference/values.ts"
import { type AggregateSpec, Q } from "#test/support/unit/lower/conservative/fixtures.ts"

/** A relation of integer columns, k first, keyed by k. */
export const keyedInts = (name: string, columns: ReadonlyArray<string>): GenRelation => ({
	name,
	columns: Arr.map(["k", ...columns], (c) => ({ name: statedFieldName(c), type: int4Type })),
	primaryKey: [statedFieldName("k")],
	keys: [],
	mutable: false
})

const ints = valueClasses(int4Type, false)

/** A small integer value, one of the first three integer classes, so values repeat across rows, in a spelling drawn. */
export const smallInt: Gen<SpelledValue> = (source) =>
	spelledAt(
		int4Type,
		elementAt(ints, source.draw(int(0, Math.min(3, ints.length) - 1)), "an int4 value"),
		source.draw(int(0, 3))
	)

/** An integer stored in its canonical spelling. */
export const storedInt = (value: number): SpelledValue =>
	canonicallySpelled(literalOfValue(BigInt(value), int4Type))

/**
 * Rows of `r`, as many as `range` draws: row i's k is i, every other column a value `value` draws for its name, so keys
 * never collide.
 */
export const rowsOf =
	(
		r: GenRelation,
		range: readonly [number, number],
		value: (column: string) => Gen<SpelledValue>
	): Gen<ReadonlyArray<ReadonlyArray<SpelledValue>>> =>
	(source) =>
		Array.from({ length: source.draw(int(range[0], range[1])) }, (_, k) =>
			Arr.map(r.columns, (c) => (c.name === "k" ? storedInt(k) : source.draw(value(c.name))))
		)

/** Every column's value a small integer (smallInt). */
export const smallEverywhere = (): Gen<SpelledValue> => smallInt

/** What a shape builds: its root, and the parameters it reads. */
interface Built {
	readonly root: RelNode
	readonly params?: Readonly<Record<string, GenParam>>
}

/** A shape: its schema's relations, rosters and containments, its facts where drawn otherwise, and its query. */
interface Shape {
	readonly relations: ReadonlyArray<GenRelation>
	readonly closed?: ReadonlyArray<GenClosed>
	readonly containments?: ReadonlyArray<GenContainment>
	/** The facts, where the shape's facts must hold a law (a containment) or a value of their own; rowsOf's elsewhere. */
	readonly facts?: Gen<GenFacts>
	/** The query `build` makes; `base` reads a stored relation by name. */
	readonly build: (q: Q, base: (name: string) => RelNode) => Built
}

/** The cases of a shape: its query over its schema, each relation holding one to four rows rowsOf draws. */
export const shaped =
	(shape: Shape): Gen<QueryCase> =>
	(source) => {
		const q = new Q()
		const base = (name: string): RelNode => {
			const r = elementAt(
				Arr.filter(shape.relations, (relation) => relation.name === name),
				0,
				`the relation ${name}`
			)
			return q.base(
				{ name: r.name, heading: r.columns, primaryKey: r.primaryKey },
				conservativeMeta
			)
		}
		const built = shape.build(q, base)
		const facts =
			shape.facts === undefined
				? Rec.fromEntries(
						Arr.map(
							shape.relations,
							(r) => [r.name, source.draw(rowsOf(r, [1, 4], smallEverywhere))] as const
						)
					)
				: source.draw(shape.facts)
		return {
			schema: {
				name: schemaName,
				relations: shape.relations,
				closed: shape.closed ?? [],
				containments: shape.containments ?? []
			},
			facts,
			query: { dag: normalQuery(q.b.build(Arr.of(built.root))), params: built.params ?? {} },
			spelling: { mode: "drawn", edge: false }
		}
	}

export const R0 = keyedInts("R0", ["a", "b"])
export const R1 = keyedInts("R1", ["a", "b"])

/** A region binding every column of R0. */
export const everyColumn = (q: Q, base: (name: string) => RelNode): RelNode =>
	q.region([{ source: base("R0"), bind: { k: "k", a: "a", b: "b" }, constants: {} }])

/** An integer comparison of a column of `node` with a term. */
export const compared = (
	q: Q,
	node: RelNode,
	column: string,
	op: "eq" | "le" | "ge",
	term: ScalarExpr
): ScalarExpr => q.op(compareOpId(int4Type, op), [q.col(node, column), term], boolType)

/** The fold a grouping counts. */
export const counted: AggregateSpec = {
	name: "n",
	fn: "count",
	op: aggregateOpId("count", undefined),
	args: [],
	counted: countedEvery,
	type: aggregateResult("count", undefined)
}

/** A roster of two handles, Open and Held, with no payload. */
export const K0: GenClosed = {
	name: "K0",
	handles: ["Open", "Held"],
	codes: [
		{ kind: "live", handle: "Open" },
		{ kind: "live", handle: "Held" }
	],
	payload: [],
	rows: [[{ kind: "handle", handle: "Open" }], [{ kind: "handle", handle: "Held" }]]
}

/** The roster K0's facts, matched whole. */
export const rosterRegion = (q: Q): RelNode =>
	q.region([
		{ source: q.closed(K0.name, closedHeading(K0), K0.rows), bind: { id: "id" }, constants: {} }
	])

/** R1's a, every value of which R0 keys: R1(a) contained in R0(k). */
export const contained: GenContainment = {
	from: { relation: "R1", fields: [statedFieldName("a")] },
	to: { relation: "R0", fields: [statedFieldName("k")] }
}

/** R0 holding keys 0 to 2, and R1 whose every a is one of them, so the containment holds. */
export const containedFacts: Gen<GenFacts> = (source) => ({
	R0: Arr.map([0, 1, 2], (k) => [storedInt(k), source.draw(smallInt), source.draw(smallInt)]),
	R1: source.draw(
		rowsOf(R1, [1, 4], (column) =>
			column === "a" ? (s) => storedInt(s.draw(int(0, 2))) : smallInt
		)
	)
})

/** The transitive closure `name` of `edges` (src, dst), a step joining the closure's dst to an edge's src. */
export const closureOver = (q: Q, edges: RelNode, name: string): RelNode => {
	const rec = q.b.reserve()
	const self = q.node({
		loc: undefined,
		meta: conservativeMeta,
		kind: "SelfRef",
		recursive: rec,
		heading: edges.heading
	})
	const step = q.project(
		q.region([
			{ source: self, bind: { src: "src", dst: "mid" }, constants: {} },
			{ source: edges, bind: { src: "mid", dst: "dst" }, constants: {} }
		]),
		[
			["src", "src"],
			["dst", "dst"]
		],
		conservativeMeta
	)
	return q.b.define(rec, {
		loc: undefined,
		meta: conservativeMeta,
		kind: "Recursive",
		name,
		base: edges,
		step,
		self,
		termination: { kind: "finiteCarrier", stateEstimate: 4096n, premises: [] },
		origin: [],
		heading: edges.heading
	})
}

/** The transitive closure of R0's edges, its a to its b. */
export const closureOf = (q: Q, base: (name: string) => RelNode): RelNode =>
	closureOver(
		q,
		q.project(
			everyColumn(q, base),
			[
				["src", "a"],
				["dst", "b"]
			],
			conservativeMeta
		),
		"closure1"
	)

/** A relation parameter of two integer columns, matched whole, its rows drawn: a set the runtime sends deduplicated. */
export const inputRead: Gen<QueryCase> = (source) => {
	const heading: Heading = [
		{ name: statedFieldName("i0"), type: int4Type },
		{ name: statedFieldName("i1"), type: int4Type }
	]
	const rows = source.draw(
		array(
			(s): ReadonlyArray<TypedLiteral> => [s.draw(smallInt).literal, s.draw(smallInt).literal],
			{
				min: 0,
				max: 4
			}
		)
	)
	return shaped({
		relations: [R0],
		build: (q) => ({
			root: q.region([
				{ source: q.input("r1", heading), bind: { i0: "i0", i1: "i1" }, constants: {} }
			]),
			params: { r1: { kind: "relation", heading, rows } }
		})
	})(source)
}
