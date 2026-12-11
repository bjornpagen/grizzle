/**
 * What the per-evaluation population must reach: a take correlated per outer row, a region reading an outer column, an
 * attachment nested below another's child, a per-parent take over an attachment, a correlated child under a nested
 * attachment, a parent key set read without DISTINCT, whose parent rows the differential holds to its claim, and a fold
 * attached by a key the attachment pairs with two parent columns, which each evaluation of the fold restricts to both.
 */
import { Array as Arr, Record } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { type TypedLiteral } from "#compiler/ir/expr.ts"
import { conservativeMeta, countedEvery, type RelNode } from "#compiler/ir/rel.ts"
import { foldKeyTwiceCase, type OptimizedFeature } from "#test/pg/oracle/optimized/suite.ts"
import type { QueryCase } from "#test/support/oracle/gen/case.ts"
import { canonicallySpelled, int4Type, type SpelledValue } from "#test/support/oracle/gen/domain.ts"
import { canonicalFacts } from "#test/support/oracle/gen/facts.ts"
import { aggregateOpId, aggregateResult } from "#test/support/oracle/gen/ops.ts"
import { normalQuery } from "#test/support/oracle/gen/query.ts"
import { type GenRelation, integers, schemaName } from "#test/support/oracle/gen/schema.ts"
import { literalOfValue } from "#test/support/oracle/reference/values.ts"
import {
	type AggregateSpec,
	asc,
	type OccurrenceSpec,
	plainRegion,
	Q
} from "#test/support/unit/lower/conservative/fixtures.ts"
import { withinOneParentCase } from "#test/support/unit/lower/dedup/cases.ts"
export const perEvaluationRequired = [
	"correlated take",
	"correlated region",
	"nested attachment",
	"per-parent take over an attachment",
	"a correlated child under a nested attachment",
	"a key set read without DISTINCT",
	"a fold key correlated with two parent columns",
	"nonempty"
] as const satisfies ReadonlyArray<OptimizedFeature>

/**
 * The per-evaluation population's escaped counterexamples, kept, each a hand-built query over relations keyed by k:
 *
 * - a region one of whose occurrences only tests that a fact exists while another occurrence's constant reads its
 *   source (a lateral constant, the soundness shapes of gen/query.ts). Demand analysis counted no column a region's own
 *   constants read of its sources as read laterally, so R02 moved the tested occurrence into a semi-join, out of the
 *   constant's scope, and the optimized lowering refused the reference it left ("a column n#4.a of a node in scope"). The region reads R0 and R1 (k, a): R0 holds a = 1 and a = 2, R1 the facts
 *   (1, 1) and (3, 2), and R1's occurrence binds a with its k fixed to R0's a, which keeps a = 1 and excludes a = 2.
 *   The tested occurrence of R0 binds a variable R1's binds too, or binds nothing;
 * - a semi-join of a group with itself on two of its grouping columns (a right side shared with another reader).
 *   Demand analysis counted a node's readers, not its references, so the group read on both sides was the semi-join's
 *   alone, and pushdown.semiGroup moved the semi-join below the group, which then read itself ("an acyclic DAG: the node reaches itself
 *   through its inputs"). R0 (k, a, b) groups into (a, b) = (1, 2), (2, 3)
 *   twice and (3, 5); the semi-join keeps the groups whose a is some group's b, all but (1, 2).
 *
 * Beside them, the page/generated-optimized counterexample at TEST_SEED=28094260 and its twin
 * (test/support/unit/lower/dedup/cases.ts): a take of one row per parent with an attachment nested below it, whose key set over
 * a holds a key within one parent only and repeats a = 0 across the two parents unless it deduplicates, and the same
 * attachment paired on the column that fixes the parent too, whose key set is proved across parents and read as it is.
 *
 * And this population's counterexample at TEST_SEED=1951254937 (its rotating stream's case 107), shrunk by hand: a
 * fold attached on two pairs that name one key of it, on[b=b, d=b] there. The optimized lowering restricted the fold by
 * the last pair alone, so a parent whose b and d differ received the group at its d. Shrunk, it is suite.ts
 * foldKeyTwiceCase over integers: R0 holds (0, 1, 2) and (1, 2, 2), and the parent (0, 1, 2) has no group.
 */

const factsOf = (
	rows: ReadonlyArray<ReadonlyArray<number>>
): ReadonlyArray<ReadonlyArray<TypedLiteral>> =>
	Arr.map(rows, (row) => Arr.map(row, (value) => literalOfValue(BigInt(value), int4Type)))

/** The case of the query `build` makes over the stored relations, each with its facts; `base` reads a relation. */
const keptCase = (
	stored: ReadonlyArray<readonly [GenRelation, ReadonlyArray<ReadonlyArray<number>>]>,
	build: (q: Q, base: (r: GenRelation) => RelNode) => RelNode
): QueryCase => {
	const q = new Q()
	const root = build(q, (r) =>
		q.base({ name: r.name, heading: r.columns, primaryKey: r.primaryKey }, conservativeMeta)
	)
	const dag = normalQuery(q.b.build(Arr.of(root)))
	return {
		schema: {
			name: schemaName,
			relations: Arr.map(stored, ([r]) => r),
			closed: [],
			containments: []
		},
		facts: canonicalFacts(
			Record.fromEntries(Arr.map(stored, ([r, rows]) => [r.name, factsOf(rows)]))
		),
		query: { dag, params: {} },
		spelling: { mode: "drawn", edge: false }
	}
}

/** The region of R0's occurrence `tested` (built over R0's node) and R1's occurrence fixing k to R0's a. */
const lateralConstantCase = (tested: (r0: RelNode) => OccurrenceSpec): QueryCase => {
	const r0 = integers("R0", ["k", "a"], ["k"])
	const r1 = integers("R1", ["k", "a"], ["k"])
	return keptCase(
		[
			[
				r0,
				[
					[1, 1],
					[2, 2]
				]
			],
			[
				r1,
				[
					[1, 1],
					[3, 2]
				]
			]
		],
		(q, base) => {
			const s0 = base(r0)
			return q.regionWith(
				[tested(s0), { source: base(r1), bind: { a: "a" }, constants: { k: q.col(s0, "a") } }],
				plainRegion
			)
		}
	)
}

/**
 * R0 grouped by (a, b), each group counted, semi-joined with the same grouping on a = b: two nodes of one grouping, since
 * a semi-join's condition over one node as both sides names neither (ir/dag.ts relNode, RED-D2).
 */
const selfSemiJoinCase = (): QueryCase => {
	const r0 = integers("R0", ["k", "a", "b"], ["k"])
	const count: AggregateSpec = {
		name: "n",
		fn: "count",
		op: aggregateOpId("count", undefined),
		args: [],
		counted: countedEvery,
		type: aggregateResult("count", undefined)
	}
	return keptCase(
		[
			[
				r0,
				[
					[1, 1, 2],
					[2, 2, 3],
					[3, 2, 3],
					[4, 3, 5]
				]
			]
		],
		(q, base) => {
			const grouped = () =>
				q.group(base(r0), ["k", "a", "b"], ["a", "b"], [count], conservativeMeta)
			return q.semi(grouped(), grouped(), [["a", "b"]])
		}
	)
}

/**
 * A region whose occurrence's source another occurrence's region reads laterally, under a semi-join: R0's one region
 * matching R0 and, at its a, a region over R0 correlated to the first R0's a; read by a region beside a third region
 * correlated to the first's a, which the semi-join's root tests each R0 row against. The first region, read once per
 * row of the region that reads it, was held as a CTE when this case was found (cte-policy rules 3b and 5b), where read
 * once it is now inlined before any holder is sought (sharedLateralReaderCase reads it twice). It reads no outer value:
 * its holder is its reader's own region, where the outermost region on its chain of dominators that sees every value
 * it reads, vacuously the root's, held its CTE in the root semi-join's SELECT, a WITH its reader's statement read out
 * of scope ("r9 is not a CTE in scope", the per-evaluation population's rotating stream at seed 0x6e1e5955, case 469).
 * R0 holds a = 1 and a = 2.
 */
const lateralReaderCase = (): QueryCase => {
	const r0 = integers("R0", ["k", "a"], ["k"])
	return keptCase(
		[
			[
				r0,
				[
					[1, 1],
					[2, 2]
				]
			]
		],
		(q, base) => {
			const tested = lateralReader(q, () => base(r0))
			const all = q.region([{ source: base(r0), bind: { a: "a" }, constants: {} }])
			return q.semi(all, tested, [["a", "a"]])
		}
	)
}

/**
 * lateralReaderCase's tested region over R0 (`r0`): the region matching R0 and, at its a, a region over R0 correlated to
 * that R0's a, beside a third region correlated to the first's a.
 */
const lateralReader = (q: Q, r0: () => RelNode): RelNode => q.region(lateralReads(q, r0))

/**
 * lateralReader's two occurrences over R0 (`r0`): the region matching R0 and, at its a, a region over R0 correlated to
 * that R0's a, first; beside it a third region correlated to the first's a.
 */
const lateralReads = (q: Q, r0: () => RelNode): readonly [OccurrenceSpec, OccurrenceSpec] => {
	const first = r0()
	const inner = q.regionWith([{ source: r0(), bind: { a: "a" }, constants: {} }], {
		...plainRegion,
		correlated: [{ name: "at", type: int4Type, expr: q.col(first, "a") }]
	})
	const read = q.region([
		{ source: first, bind: { a: "a" }, constants: {} },
		{ source: inner, bind: { at: "at" }, constants: {} }
	])
	const beside = q.regionWith([{ source: r0(), bind: { a: "b" }, constants: {} }], {
		...plainRegion,
		correlated: [{ name: "at", type: int4Type, expr: q.col(read, "a") }]
	})
	return [
		{ source: read, bind: { a: "a" }, constants: {} },
		{ source: beside, bind: { b: "b" }, constants: {} }
	]
}

/**
 * lateralReaderCase's tested region, its first region read once more by a region of its own (echo) at a third
 * occurrence, read twice by one region beside R0, so the statement shares it as a CTE of its own, whose body every read
 * of the first region, held as a CTE, stands in: its holder is the first region on its chain of dominators (cte-policy
 * holderOf), inside that CTE's body. The echo makes the first region read twice, so it is held at all: read once, it is
 * inlined before any holder is sought. Since the rewrites read lateralReaderCase's tested region once, inline under its
 * semi-join, that case holds no CTE either way; here the outermost holder, the root region, held the first region's CTE
 * in the root's query while its reads stood in the shared CTE's body, out of its reach ("select reads the CTE ... where
 * no WITH in reach binds it"). R0 holds a = 1 and a = 2.
 */
const sharedLateralReaderCase = (): QueryCase => {
	const r0 = integers("R0", ["k", "a"], ["k"])
	return keptCase(
		[
			[
				r0,
				[
					[1, 1],
					[2, 2]
				]
			]
		],
		(q, base) => {
			const reads = lateralReads(q, () => base(r0))
			const echo = q.region([{ source: reads[0].source, bind: { a: "a" }, constants: {} }])
			const tested = q.region([...reads, { source: echo, bind: { a: "a" }, constants: {} }])
			return q.region([
				{ source: base(r0), bind: { a: "a" }, constants: {} },
				{ source: tested, bind: { a: "a", b: "b" }, constants: {} },
				{ source: tested, bind: { a: "a2", b: "b2" }, constants: {} }
			])
		}
	)
}

/**
 * A region's chain led by a closed relation K0 (p0, p1), bound at p0 alone, its second step a take of two rows per p0 of
 * K1 (p0, p1), correlated to the lead's p1, which no variable is bound to, and bound at p0 to the lead's p0: a source
 * the chain reads at the key set of the rows before it (lower/shapes/region heldChain), whose correlation reads a column
 * of the lead that is no class, so no key of its key set (keyBindings). Two rows, not one: a take of one row has the
 * empty key, so it would lead the chain (cte-policy) and no key set would bind it. Its rows are each lead row's own, at
 * its p1, never one key's, so the chain reads it per row, fenced (keyScope); read at its key set, its correlation would
 * read the lead's p1 where only the key is in scope, and the optimized lowering refuse the query ("a column ... of a
 * node in scope"). Each lead row (a, b) keeps the first two K1 rows at p0 = b where its p0 is a: (1, 1) takes (1, 1) and
 * (1, 3), (2, 2) takes (2, 1) and (2, 5), and (2, 1) takes (1, 1) and (1, 3), whose p0 is no 2. Its schema holds an
 * empty R0 (k), which the query never reads: an installation has a relation.
 */
const unheldCorrelationCase = (): QueryCase =>
	keptCase([[integers("R0", ["k"], ["k"]), []]], (q) => {
		const heading = [
			{ name: statedFieldName("p0"), type: int4Type },
			{ name: statedFieldName("p1"), type: int4Type }
		]
		const lead = q.closed(
			"K0",
			heading,
			factsOf([
				[1, 1],
				[2, 1],
				[2, 2]
			])
		)
		const pool = q.closed(
			"K1",
			heading,
			factsOf([
				[1, 1],
				[1, 3],
				[2, 1],
				[2, 5]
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
			{ kind: "literal", k: 2n },
			[{ column: "p0", expr: q.col(lead, "p1") }],
			conservativeMeta
		)
		return q.region([
			{ source: lead, bind: { p0: "p0" }, constants: {} },
			{ source: taken, bind: { p0: "p0", p1: "taken" }, constants: {} }
		])
	})

/**
 * A lateral constant under an attachment: the child region matches R0 and, beside it, two regions over R0 correlated
 * to that R0's a, the first of them read with its key k held at the same R0's a, a constant reading another
 * occurrence's row (lateralConstantCase's shape) on a key of its source, which makes the source a correlated site. Its parent, R0's region, attaches it on a.
 * The optimized lowering counted every node the constant read other than the region itself as an outer row's
 * (cte-policy readsOuterRow), so the child region was read at a correlated site whose restriction, the constant, it
 * lowered where only the attachment's parent is in scope ("a column n#5.a of a node in scope", the per-evaluation
 * population's rotating stream at seed 0x65864fa3, case 4, R0 empty there); a node read by a region's expressions is an
 * outer row's only outside the region's locals (ir/rel.ts regionLocals). R0 holds (1, 1), (2, 2) and (3, 1).
 */
const attachedLateralConstantCase = (): QueryCase => {
	const r0 = integers("R0", ["k", "a"], ["k"])
	return keptCase(
		[
			[
				r0,
				[
					[1, 1],
					[2, 2],
					[3, 1]
				]
			]
		],
		(q, base) => {
			const lead = base(r0)
			const correlatedToLead = (): RelNode =>
				q.regionWith([{ source: base(r0), bind: { k: "k", a: "a" }, constants: {} }], {
					...plainRegion,
					correlated: [{ name: "at", type: int4Type, expr: q.col(lead, "a") }]
				})
			const child = q.region([
				{ source: lead, bind: { k: "k", a: "a" }, constants: {} },
				{ source: correlatedToLead(), bind: { a: "a2" }, constants: { k: q.col(lead, "a") } },
				{ source: correlatedToLead(), bind: { k: "k3", at: "at" }, constants: {} }
			])
			const parent = q.region([{ source: base(r0), bind: { k: "k", a: "a" }, constants: {} }])
			return q.attach(parent, child, "child", [["a", "a"]], "array", undefined)
		}
	)
}

/** An integer stored in its canonical spelling. */
const storedInt = (value: number): SpelledValue =>
	canonicallySpelled(literalOfValue(BigInt(value), int4Type))

/**
 * A closure whose base, read again at each row of its working table, is an existence test whose right side holds a set
 * (cte-policy holdsAtRow): R0's rows whose a is their b, tested at b against a region over R0 at a = p, beside two
 * regions over takes correlated to that R0's a and b, the rows of R0 at a = p before the last take and their DISTINCT
 * keys two CTEs of the region's (lower/shapes/region heldChain). The test reads its right side as a set where it stands,
 * restricted within by p (cte-policy rightAtLeft none). The closure's step reads its base at the working table's row,
 * and the restriction walk carried the row's value through the test's pair into its right side, so the step's EXISTS
 * held both CTEs at the row's value, a subplan PostgreSQL runs again for each row of the working table, which the plan
 * check refuses (verify/correlated.ts; the per-evaluation population's rotating stream at seed 0x61837f8b, case 457,
 * R0 empty there). A right side that holds a set is reached by no row's values (cte-policy rightAtRow). R0 holds (1, 2),
 * (2, 2), (2, 5) and (3, 3) at p = 1: the region reads R0's (1, 2), whose first take at a = 2 is (2, 2), so the test
 * keeps (2, 2) of the rows whose a is their b and excludes (3, 3), and the closure is (2, 2).
 */
const atRowClosureCase = (): QueryCase => {
	const r0 = integers("R0", ["a", "b"], ["a", "b"])
	const built = keptCase(
		[
			[
				r0,
				[
					[1, 2],
					[2, 2],
					[2, 5],
					[3, 3]
				]
			]
		],
		(q, base) => {
			const heading = [
				{ name: statedFieldName("src"), type: int4Type },
				{ name: statedFieldName("dst"), type: int4Type }
			]
			const rec = q.b.reserve()
			const self = q.node({
				kind: "SelfRef",
				recursive: rec,
				heading,
				loc: undefined,
				meta: conservativeMeta
			})
			const diagonal = q.regionWith(
				[{ source: base(r0), bind: { a: "a", b: "b" }, constants: {} }],
				{ ...plainRegion, equalities: [["b", "a"]] }
			)
			const at = base(r0)
			const takenAt = (k: bigint, column: string, name: string): RelNode =>
				q.regionWith(
					[
						{
							source: q.take(
								base(r0),
								asc("a", "b"),
								{ kind: "literal", k },
								[{ column: "a", expr: q.col(at, column) }],
								conservativeMeta
							),
							bind: { a: "a", b: "b" },
							constants: {}
						}
					],
					{ ...plainRegion, correlated: [{ name, type: int4Type, expr: q.col(at, column) }] }
				)
			const right = q.region([
				{ source: at, bind: { b: "b" }, constants: { a: q.param("p", int4Type, "compare") } },
				{ source: takenAt(2n, "a", "a_2"), bind: {}, constants: {} },
				{ source: takenAt(1n, "b", "b_2"), bind: { a: "a", b: "b_2", b_2: "b" }, constants: {} }
			])
			const tested = q.project(
				q.semi(diagonal, right, [["b", "a"]]),
				[
					["src", "b"],
					["dst", "a"]
				],
				conservativeMeta
			)
			const step = q.region([
				{ source: self, bind: { src: "src", dst: "mid" }, constants: {} },
				{ source: tested, bind: { src: "mid", dst: "dst" }, constants: {} }
			])
			return q.b.define(rec, {
				kind: "Recursive",
				name: "closure",
				base: tested,
				step: q.project(
					step,
					[
						["src", "src"],
						["dst", "dst"]
					],
					conservativeMeta
				),
				self,
				termination: { kind: "finiteCarrier", stateEstimate: 4096n, premises: [] },
				origin: [],
				heading,
				loc: undefined,
				meta: conservativeMeta
			})
		}
	)
	return {
		...built,
		query: {
			...built.query,
			params: { p: { kind: "scalar", type: int4Type, value: literalOfValue(1n, int4Type) } }
		}
	}
}

/**
 * The per-evaluation population's escaped counterexamples, each a red it caught or a shape a kill needs that it never
 * draws, kept by value since no population draws a hand-built query (toolchain-test keep reaches none), recorded beside
 * the population (gen.ts recorded): the two
 * lateral constants' regions, the semi-join of a group with itself, page/generated-optimized's counterexample at
 * TEST_SEED=28094260, the fold attached on two pairs that name one key of it (TEST_SEED=1951254937, case 107), a
 * region another reads laterally under a semi-join (lateralReaderCase), and a chain's take correlated to a column of
 * the lead its key set holds no class of (unheldCorrelationCase), which the key-sets population reaches never: the kept
 * case of the fallback that reads such a source per row; and lateralReaderCase's tested region shared as a statement CTE
 * (sharedLateralReaderCase), the kept case of a first region held in the first holder; a lateral constant in an
 * attachment's child beside two regions correlated to its source (attachedLateralConstantCase, seed 0x65864fa3, case 4);
 * and a closure whose base, read at each row of its working table, tests a right side that holds a set
 * (atRowClosureCase, seed 0x61837f8b, case 457).
 */
export const escapedCounterexamples: Arr.NonEmptyReadonlyArray<QueryCase> = [
	lateralConstantCase((s0) => ({ source: s0, bind: { a: "a" }, constants: {} })),
	lateralConstantCase((s0) => ({ source: s0, bind: {}, constants: {} })),
	selfSemiJoinCase(),
	withinOneParentCase(),
	foldKeyTwiceCase(
		int4Type,
		["a", "b"],
		[
			[storedInt(1), storedInt(2)],
			[storedInt(2), storedInt(2)]
		]
	),
	lateralReaderCase(),
	unheldCorrelationCase(),
	sharedLateralReaderCase(),
	attachedLateralConstantCase(),
	atRowClosureCase()
]
