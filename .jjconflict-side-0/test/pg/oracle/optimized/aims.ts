/**
 * The case built to reach each situation an optimized differential requires, on every draw: one constructor per
 * rewrite, elision, shape and feature, each a query of the oracle's builder (unit/lower/conservative/fixtures.ts Q)
 * over relations of integers keyed by k, its facts drawn. A situation is aimed by a mapped type over every roster that
 * requires one (situationAims), so a situation added to a roster with no aim does not compile, and a property's
 * steered phase reaches each of its situations in at most as many cases as it requires (aimedAt).
 */
import { casesToTarget, RISK_TARGET } from "@bjornpagen/testing/features"
import { type Gen, int, steeredAtList, type Steered } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { int4Max, int4Min } from "#compiler/core/integers.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { int4Digits } from "#compiler/ir/carriers.ts"
import { conservativeMeta } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { addBounds, ofRange } from "#compiler/scalar/compute/bounds.ts"
import { exactType } from "#compiler/scalar/compute/types.ts"
import { optimizerSituations } from "#test/pg/oracle/optimized/optimizer.fixtures.ts"
import { perEvaluationRequired } from "#test/pg/oracle/optimized/per-evaluation.fixtures.ts"
import { strataWitnesses } from "#test/pg/oracle/optimized/strata-witnesses.fixtures.ts"
import { resolvedStratum, strataSearched } from "#test/pg/oracle/optimized/strata.fixtures.ts"
import {
	foldKeyTwiceGen,
	type OptimizedFeature,
	owedDistinctGen,
	sharedJoinGen
} from "#test/pg/oracle/optimized/suite.ts"
import {
	closureOf,
	closureOver,
	compared,
	contained,
	containedFacts,
	counted,
	everyColumn,
	inputRead,
	K0,
	R0,
	R1,
	rosterRegion,
	rowsOf,
	shaped,
	smallInt,
	storedInt
} from "#test/pg/oracle/shaped.ts"
import type { QueryCase, QueryCaseSketch } from "#test/support/oracle/gen/case.ts"
import {
	boolType,
	canonicallySpelled,
	int4Type,
	scalarOfSpec,
	valueClasses
} from "#test/support/oracle/gen/domain.ts"
import { compareOpId } from "#test/support/oracle/gen/ops.ts"
import { closedHeading, closedIdType, type GenRelation } from "#test/support/oracle/gen/schema.ts"
import { elementAt } from "#test/support/oracle/pick.ts"
import { keyed as keyedMeta, plainRegion } from "#test/support/unit/lower/conservative/fixtures.ts"
import { acrossParentsCase, withinOneParentCase } from "#test/support/unit/lower/dedup/cases.ts"
import { witnessAim } from "#test/support/witnesses/search.ts"

/**
 * What the dense population must reach: a delivered row, a DISTINCT placed where its rows repeat, and two copies of one
 * set delivering different rows.
 */
export const denseSituations = [
	"nonempty",
	"R17.placement",
	"copies of one set delivering different rows"
] as const satisfies ReadonlyArray<OptimizedFeature>

/** A situation some optimized differential requires. */
type AimedSituation =
	| (typeof optimizerSituations)[number]
	| (typeof perEvaluationRequired)[number]
	| (typeof denseSituations)[number]
	| (typeof strataFeatures)[number]

/**
 * The features the optimized populations draw more seldom than a rotating stream converges over: each first reached
 * past case 150 of 3,000 drawn of the dense, optimizer or per-evaluation population, lowered without a database (a census
 * on one stream each, 2026-12-01): a seed pushed into a closure (one case in 1,500 of the dense population by its
 * constant), a recursion read by a recursion as its CTE (one in 1,500), an occurrence eliminated through a containment, a
 * membership test of a roster, an emptied arm, merged filters, an equality of two variables, a union without DISTINCT and
 * a late fetch, each aimed by a construction; and those only the optimized lowering's certificates decide, a
 * containment's owed equality (one in 750, the dense population's last first sighting at case 2,302), arms told apart by
 * a tag (one in 430), a column restricted and substituted at the value the statement holds it at, each aimed by a
 * searched witness (strata.fixtures.ts strataSearched). Each is a stratum of every optimized population (stratified).
 */
const strataFeatures = [
	"graph.seedPushdown.constant",
	"graph.seedPushdown.filter",
	"graph.seedPushdown.region",
	"cte.recursive",
	"R03.elimination",
	"R07.closedMembership",
	"simplify.empty",
	"simplify.mergeFilters",
	"simplify.equality",
	"R17.unionAll",
	"R06.lateFetch",
	...strataSearched
] as const satisfies ReadonlyArray<OptimizedFeature>

/** Unbounded text, the wide payload a late fetch reads after its take. */
const longText: ScalarType = scalarOfSpec({ carrier: "longText" })

/** R0 read whole: its key is retained (R17.elide.retainedPrimaryKey), and every row it holds is delivered. */
const wholeRelation = shaped({
	relations: [R0],
	build: (q, base) => ({ root: everyColumn(q, base) })
})

/** R0 joined with itself on nothing: the two keys together key the product (R17.elide.combinedJoinKeys). */
const crossProduct = shaped({
	relations: [R0],
	build: (q, base) => ({
		root: q.region([
			{ source: base("R0"), bind: { k: "k", a: "a" }, constants: {} },
			{ source: base("R0"), bind: { k: "k2", a: "a2" }, constants: {} }
		])
	})
})

/**
 * R0 matched twice, the second occurrence equated to the first by its key and sharing its b: an occurrence that only
 * tests a row exists, which the rewrite makes a semi-join (R02.semiJoin) on an existence proof (R02.existence).
 */
const keyedExistence = shaped({
	relations: [R0],
	build: (q, base) => ({
		root: q.regionWith(
			[
				{ source: base("R0"), bind: { k: "k", b: "b" }, constants: {} },
				{ source: base("R0"), bind: { k: "k2", b: "b" }, constants: {} }
			],
			{ ...plainRegion, equalities: [["k2", "k"]] }
		)
	})
})

/**
 * The keys of R0 and of R1, each under a tag of its arm: two unique arms the tag tells apart, unioned without DISTINCT
 * (R17.unionAll).
 */
const taggedUnion = shaped({
	relations: [R0, R1],
	build: (q, base) => {
		const arm = (name: string, tag: number) => {
			const region = q.region([{ source: base(name), bind: { k: "k" }, constants: {} }])
			return q.project(
				region,
				[
					["x", "k"],
					["tag", [q.int(tag, int4Type), int4Type]]
				],
				conservativeMeta
			)
		}
		return { root: q.union([arm("R0", 0), arm("R1", 1)], []) }
	}
})

/**
 * R0's closure read whole: its recursive terms unioned without DISTINCT (R17.recursiveTerms), the closure a set over
 * the whole relation (R17.elide.globalRecursiveClosure).
 */
const wholeClosure = shaped({
	relations: [R0],
	build: (q, base) => ({ root: closureOf(q, base) })
})

/** R0's closure read from the source 0: a seed an occurrence's constant fixes (graph.seedPushdown.constant). */
const constantSeed = shaped({
	relations: [R0],
	build: (q, base) => ({
		root: q.region([
			{
				source: closureOf(q, base),
				bind: { dst: "dst" },
				constants: { src: q.int(0, int4Type) }
			}
		])
	})
})

/** R0's closure filtered to the source 0 directly: a seed of a filter over it (graph.seedPushdown.filter). */
const filterSeed = shaped({
	relations: [R0],
	build: (q, base) => {
		const closure = closureOf(q, base)
		return { root: q.filter(closure, compared(q, closure, "src", "eq", q.int(0, int4Type))) }
	}
})

/** R0's closure matched by a region, filtered to the source 0: a seed of the region's filter (graph.seedPushdown.region). */
const regionSeed = shaped({
	relations: [R0],
	build: (q, base) => {
		const region = q.region([
			{ source: closureOf(q, base), bind: { src: "src", dst: "dst" }, constants: {} }
		])
		return { root: q.filter(region, compared(q, region, "src", "eq", q.int(0, int4Type))) }
	}
})

/** R3(a, b), keyed by both. */
const R3: GenRelation = {
	name: "R3",
	columns: [
		{ name: statedFieldName("a"), type: int4Type },
		{ name: statedFieldName("b"), type: int4Type }
	],
	primaryKey: [statedFieldName("a"), statedFieldName("b")],
	keys: [],
	mutable: false
}

/**
 * R3 with its a equated to its b: the key's b is identified through the equality, a dependency of the region, not by
 * the row itself, so the row is matched at most once (R17.elide.oneToOneJoin). Row i's a is i, so the pairs are
 * distinct.
 */
const selfEquated = shaped({
	relations: [R3],
	facts: (source) => ({
		R3: Array.from({ length: source.draw(int(1, 4)) }, (_, a) => [
			storedInt(a),
			source.draw(smallInt)
		])
	}),
	build: (q, base) => ({
		root: q.regionWith([{ source: base("R3"), bind: { a: "a", b: "b" }, constants: {} }], {
			...plainRegion,
			equalities: [["a", "b"]]
		})
	})
})

/** R0's rows counted by a, the groups of two rows or more: the grouping keys key the output (R17.elide.groupedOutputKey). */
const groupedByA = shaped({
	relations: [R0],
	build: (q, base) => {
		const group = q.group(
			q.region([{ source: base("R0"), bind: { k: "k", a: "a" }, constants: {} }]),
			["k", "a"],
			["a"],
			[counted],
			conservativeMeta
		)
		const n = q.col(group, "n")
		return {
			root: q.filter(
				group,
				q.op(compareOpId(counted.type, "ge"), [n, q.int(2, counted.type)], boolType)
			)
		}
	}
})

/** The roster K0 matched: a set of declared facts (R17.elide.finiteFacts). */
const rosterRead = shaped({
	relations: [R0],
	closed: [K0],
	build: (q) => ({ root: rosterRegion(q) })
})

/**
 * The roster K0 projected onto no column, its one row, twice in a union of no column: once read plainly through a
 * semi-join with R0 on nothing, its rows repeating, and once counted, its rows a set under the count: two copies of one
 * set the placement realizes apart, each delivering its own rows (suite.ts copiesApart), which one class of copies read
 * through one lowering would deliver alike (dense's kept case, rotating seed 0xdf3498f0).
 */
const copiesApartCase = shaped({
	relations: [R0],
	closed: [K0],
	build: (q, base) => {
		const plain = q.project(
			q.project(
				q.semi(
					rosterRegion(q),
					q.region([{ source: base("R0"), bind: { k: "k" }, constants: {} }]),
					[]
				),
				[["id", "id"]],
				conservativeMeta
			),
			[],
			conservativeMeta
		)
		const count = q.group(
			q.region([
				{ source: q.project(rosterRegion(q), [], conservativeMeta), bind: {}, constants: {} }
			]),
			[],
			[],
			[counted],
			conservativeMeta
		)
		const existing = q.project(
			q.group(count, ["n"], [], [], conservativeMeta),
			[],
			conservativeMeta
		)
		return { root: q.union([plain, existing], []) }
	}
})

/** A region of a region of R0: the two fused into one (R01.fusion). */
const nestedRegion = shaped({
	relations: [R0],
	build: (q, base) => ({
		root: q.region([
			{ source: everyColumn(q, base), bind: { k: "k", a: "a", b: "b" }, constants: {} }
		])
	})
})

/** R0's (k, a) less R1's: a difference the rewrite makes an anti-join (R02.antiJoin). */
const difference = shaped({
	relations: [R0, R1],
	build: (q, base) => {
		const read = (name: string) =>
			q.region([{ source: base(name), bind: { k: "k", a: "a" }, constants: {} }])
		return { root: q.setOp("Difference", read("R0"), read("R1")) }
	}
})

/** Each row of R0 whose a is some R1 row's a: the columns of R1 the semi-join never reads pruned (prune.heading). */
const prunedRight = shaped({
	relations: [R0, R1],
	build: (q, base) => ({
		root: q.semi(
			everyColumn(q, base),
			q.region([{ source: base("R1"), bind: { k: "k", a: "a", b: "b" }, constants: {} }]),
			[["a", "a"]]
		)
	})
})

/**
 * R0's rows counted by a, read by two filters, the groups of two rows or more and those of fewer, the union of the two
 * the query: a fold read twice, which the CTE policy derives once, MATERIALIZED (cte-policy rule 5, cte.materialized).
 */
const foldedTwice = shaped({
	relations: [R0],
	build: (q, base) => {
		const group = q.group(
			q.region([{ source: base("R0"), bind: { k: "k", a: "a" }, constants: {} }]),
			["k", "a"],
			["a"],
			[counted],
			conservativeMeta
		)
		const counts = (op: "ge" | "lt") =>
			q.filter(
				group,
				q.op(compareOpId(counted.type, op), [q.col(group, "n"), q.int(2, counted.type)], boolType)
			)
		return { root: q.union([counts("ge"), counts("lt")], []) }
	}
})

/**
 * R1 matched with the R0 row its a names: an occurrence the containment proves holds, eliminated (R03.elimination). R0
 * holds keys 0 to 2, R1's a one of them.
 */
const containedJoin = shaped({
	relations: [R0, R1],
	containments: [contained],
	facts: containedFacts,
	build: (q, base) => ({
		root: q.region([
			{ source: base("R1"), bind: { k: "k", a: "a", b: "b" }, constants: {} },
			{ source: base("R0"), bind: { k: "a" }, constants: {} }
		])
	})
})

/** R2(k, a, w): an integer a and unbounded text w, the wide payload. */
const R2: GenRelation = {
	name: "R2",
	columns: [
		{ name: statedFieldName("k"), type: int4Type },
		{ name: statedFieldName("a"), type: int4Type },
		{ name: statedFieldName("w"), type: longText }
	],
	primaryKey: [statedFieldName("k")],
	keys: [],
	mutable: false
}

const texts = valueClasses(longText, false)

/** R2's first row by a, then k: its wide payload fetched after the take (R06.lateFetch). */
const wideTake = shaped({
	relations: [R2],
	facts: (source) => ({
		R2: source.draw(
			rowsOf(R2, [1, 4], (column) =>
				column === "w"
					? (s) =>
							canonicallySpelled(elementAt(texts, s.draw(int(0, texts.length - 1)), "a long text"))
					: smallInt
			)
		)
	}),
	build: (q, base) => ({
		root: q.take(
			q.project(
				q.region([{ source: base("R2"), bind: { k: "k", a: "a", w: "w" }, constants: {} }]),
				[
					["k", "k"],
					["a", "a"],
					["w", "w"]
				],
				keyedMeta(["k"], "many")
			),
			{
				keys: [
					{ column: statedFieldName("a"), dir: "asc" },
					{ column: statedFieldName("k"), dir: "asc" }
				]
			},
			{ kind: "literal", k: 1n },
			[],
			conservativeMeta
		)
	})
})

/** R0 under a filter that always holds: a constant condition folded (simplify.fold). */
const alwaysFiltered = shaped({
	relations: [R0],
	build: (q, base) => ({
		root: q.filter(everyColumn(q, base), q.lit({ kind: "bool", value: true }, boolType))
	})
})

/**
 * R0 under a filter that never holds, unioned with R1: the arm the false condition empties removed from the union
 * (simplify.empty).
 */
const emptyArm = shaped({
	relations: [R0, R1],
	build: (q, base) => ({
		root: q.union(
			[
				q.filter(everyColumn(q, base), q.lit({ kind: "bool", value: false }, boolType)),
				q.region([{ source: base("R1"), bind: { k: "k", a: "a", b: "b" }, constants: {} }])
			],
			[]
		)
	})
})

/** R0 × R0 filtered to a = a2: an equality of two variables made one variable (simplify.equality). */
const equatedProduct = shaped({
	relations: [R0],
	build: (q, base) => {
		const product = q.region([
			{ source: base("R0"), bind: { k: "k", a: "a" }, constants: {} },
			{ source: base("R0"), bind: { k: "k2", a: "a2" }, constants: {} }
		])
		return { root: q.filter(product, compared(q, product, "a", "eq", q.col(product, "a2"))) }
	}
})

/** R0's a alone, a projection of a region that binds only it once pruned (simplify.identityProjection). */
const projectedA = shaped({
	relations: [R0],
	build: (q, base) => ({ root: q.project(everyColumn(q, base), [["a", "a"]], conservativeMeta) })
})

/** R0 under a filter over a filter: the two merged (simplify.mergeFilters). */
const filteredTwice = shaped({
	relations: [R0],
	build: (q, base) => {
		const region = everyColumn(q, base)
		const first = q.filter(region, compared(q, region, "a", "le", q.int(1, int4Type)))
		return { root: q.filter(first, compared(q, first, "b", "ge", q.int(0, int4Type))) }
	}
})

/** R0's a, a projection of a projection: the two merged (simplify.mergeProjections). */
const projectedTwice = shaped({
	relations: [R0],
	build: (q, base) => {
		const inner = q.project(
			everyColumn(q, base),
			[
				["k", "k"],
				["a", "a"]
			],
			conservativeMeta
		)
		return { root: q.project(inner, [["a", "a"]], conservativeMeta) }
	}
})

/**
 * The type of an integer's sum with an integer: int4pl is exact (scalar/compute/registry.ts), so its result is the exact
 * integer of the digits two integers' sum bounds, a bigint, never an integer, as the checker types Num.add over them
 * (scalar/compute/typing.ts resultType).
 */
const int4SumType = exactType(
	"exactInteger",
	addBounds(
		ofRange(BigInt(int4Min), BigInt(int4Max), int4Digits),
		ofRange(BigInt(int4Min), BigInt(int4Max), int4Digits)
	).digits
)

/** R0's a plus its b, a computed term (computed term). */
const computedSum = shaped({
	relations: [R0],
	build: (q, base) => {
		const region = everyColumn(q, base)
		return {
			root: q.project(
				region,
				[
					["k", "k"],
					[
						"s",
						[q.op("int4pl", [q.col(region, "a"), q.col(region, "b")], int4SumType), int4SumType]
					]
				],
				conservativeMeta
			)
		}
	}
})

/**
 * Each row of R0 with the first of R1's rows whose a is its k, by b then k: a take correlated per parent, read LATERAL
 * once per parent (R20.lateral, correlated take), its attachment pipelined over the parents (pipelined attachment).
 */
const firstPerParent = shaped({
	relations: [R0, R1],
	build: (q, base) => {
		const parent = everyColumn(q, base)
		const first = q.take(
			q.region([{ source: base("R1"), bind: { k: "k", a: "a", b: "b" }, constants: {} }]),
			{
				keys: [
					{ column: statedFieldName("b"), dir: "asc" },
					{ column: statedFieldName("k"), dir: "asc" }
				]
			},
			{ kind: "literal", k: 1n },
			[{ column: "a", expr: q.col(parent, "k") }],
			conservativeMeta
		)
		return { root: q.attach(parent, first, "first", [["k", "a"]], "array", undefined) }
	}
})

/** R0's first row by k: one row at most (R17.elide.atMostOneRow). */
const firstRow = shaped({
	relations: [R0],
	build: (q, base) => ({
		root: q.take(
			everyColumn(q, base),
			{
				keys: [
					{ column: statedFieldName("k"), dir: "asc" },
					{ column: statedFieldName("a"), dir: "asc" },
					{ column: statedFieldName("b"), dir: "asc" }
				]
			},
			{ kind: "literal", k: 1n },
			[],
			conservativeMeta
		)
	})
})

/**
 * The first three of R0's values of a: a take over a region that binds a alone, whose rows repeat, so a DISTINCT is
 * placed below the take and the take's own SELECT reads it as a set (R17.elide.exactDeduplication).
 */
const distinctTaken = shaped({
	relations: [R0],
	build: (q, base) => ({
		root: q.take(
			q.region([{ source: base("R0"), bind: { a: "a" }, constants: {} }]),
			{ keys: [{ column: statedFieldName("a"), dir: "asc" }] },
			{ kind: "literal", k: 3n },
			[],
			conservativeMeta
		)
	})
})

/**
 * R0's (k, a) beside R1's (k, b), each arm tagged: a union of two headings told apart by the tag, delivered as heading
 * groups (heading groups).
 */
const twoHeadings = shaped({
	relations: [R0, R1],
	build: (q, base) => {
		const arm = (name: string, column: string, tag: number) =>
			q.project(
				q.region([{ source: base(name), bind: { k: "k", [column]: column }, constants: {} }]),
				[
					["k", "k"],
					[column, column],
					["tag", [q.int(tag, int4Type), int4Type]]
				],
				conservativeMeta
			)
		return { root: q.union([arm("R0", "a", 0), arm("R1", "b", 1)], ["tag"]) }
	}
})

/**
 * Each row of R0 with the R1 rows whose a its own k fixes, read by a region that copies the k into a variable of its
 * own (correlated region).
 */
const correlatedRead = shaped({
	relations: [R0, R1],
	build: (q, base) => {
		const r0 = base("R0")
		const inner = q.regionWith(
			[{ source: base("R1"), bind: { k: "j", a: "x", b: "b" }, constants: {} }],
			{ ...plainRegion, correlated: [{ name: "x", type: int4Type, expr: q.col(r0, "k") }] }
		)
		return {
			root: q.region([
				{ source: r0, bind: { k: "k", a: "a" }, constants: {} },
				{ source: inner, bind: { j: "j", x: "k", b: "b" }, constants: {} }
			])
		}
	}
})

/** R0's closure, its edges a closure of their own: a recursion read by a recursion, shared as its CTE (cte.recursive). */
const closureOfClosure = shaped({
	relations: [R0],
	build: (q, base) => ({ root: closureOver(q, closureOf(q, base), "closure2") })
})

/** R0's rows beside the roster K0's handle Open, matched only to test it is declared (R07.closedMembership). */
const rosterMember = shaped({
	relations: [R0],
	closed: [K0],
	build: (q, base) => ({
		root: q.region([
			{ source: base("R0"), bind: { k: "k", a: "a" }, constants: {} },
			{
				source: q.closed(K0.name, closedHeading(K0), K0.rows),
				bind: {},
				constants: { id: q.lit({ kind: "handle", handle: "Open" }, closedIdType(K0)) }
			}
		])
	})
})

/**
 * The case a searched witness resolves to (strata-witnesses.fixtures.ts, written by test/pg/witnesses/write.child.ts):
 * R03.containedEquality's region of R1 and R0 under the containment R1(a, b, c, d, e) -> R0(a, b, c, d, e), the fields
 * of R0 its occurrence binds to R1's variables holding a key of R0, so the containment owes the region the rest of the
 * pairs equal; R17.elide.disjointArms' union of two reads of R1 each tagged and fixing R1's d to a handle of its own,
 * read as a set by the filter over it, its arms told apart by the tag; propagate.restrict's region of R1 binding a and
 * c to one variable, filtered to a = p1, so the region keeps R1's read at p1; propagate.substitute's projections of
 * R0's region filtered to a = p1, the column the projection delivers held at p1 and read as it.
 */
const searchedWitness =
	(feature: (typeof strataSearched)[number]): Gen<QueryCase> =>
	(source) =>
		source.draw(
			resolvedStratum(
				trusted<QueryCaseSketch>(
					source.draw(
						witnessAim(
							strataWitnesses,
							feature,
							"test/pg/oracle/optimized/strata-witnesses.fixtures.ts"
						)
					)
				)
			)
		)

/** The population's share of each stratum: a draw lands on it with the chance stratumChance gives. */
const strataWidth = Math.ceil(1 / (1 - RISK_TARGET ** (1 / casesToTarget(0, 0))))

/**
 * `population` with each feature of strataFeatures a stratum of its own, drawn as its aim (situationAims) in one case of
 * strataWidth: a stream misses a stratum over the fewest cases any stream runs (casesToTarget(0, 0), 183) with chance at
 * most RISK_TARGET, its own bound, so its every feature's first sighting falls among its first hundred or so cases and
 * its length is the convergence of the drawn population's own features, where the dense population's last first
 * sighting was case 2,302 of 3,000. The draw shrinks toward the population: strata take its last values.
 *
 * @limitKind derived
 * @owner test/pg/oracle/optimized/aims.ts stratified
 * @unit draws: one stratum in strataWidth
 * @scope every case of an optimized population, its floor, steered and rotating streams alike
 * @derivation 1 − RISK_TARGET^(1 / casesToTarget(0, 0)) is the least chance per case at which a stratum is missed over
 *   the shortest stream with chance at most RISK_TARGET; strataWidth is its reciprocal, rounded up
 */
export const stratified =
	(population: Gen<QueryCase>): Gen<QueryCase> =>
	(source) => {
		const u = source.draw(int(0, strataWidth - 1))
		const stratum = u - (strataWidth - strataFeatures.length)
		return stratum < 0
			? source.draw(population)
			: source.draw(situationAims[elementAt(strataFeatures, stratum, "a stratum")])
	}

/**
 * The case built to reach each situation an optimized differential requires, on every draw. A nested attachment
 * under a take per parent (test/support/unit/lower/dedup/cases.ts withinOneParentCase) reaches the nested chain, the
 * per-parent take over it, the correlated child under it and its correlated take; its twin paired on the column that
 * fixes the parent (acrossParentsCase) reads its key set without DISTINCT.
 */
const situationAims: { readonly [S in AimedSituation]: Gen<QueryCase> } = {
	"R17.elide.retainedPrimaryKey": wholeRelation,
	"R17.elide.combinedJoinKeys": crossProduct,
	"R02.existence": keyedExistence,
	"R17.unionAll": taggedUnion,
	"R17.recursiveTerms": wholeClosure,
	"R17.placement": owedDistinctGen,
	"R17.elide.oneToOneJoin": selfEquated,
	"R17.elide.groupedOutputKey": groupedByA,
	"R17.elide.finiteFacts": rosterRead,
	"R17.elide.deduplicatedInput": inputRead,
	"R17.elide.globalRecursiveClosure": wholeClosure,
	"R01.fusion": nestedRegion,
	"R02.semiJoin": keyedExistence,
	"R02.antiJoin": difference,
	"prune.heading": prunedRight,
	"cte.notMaterialized": sharedJoinGen,
	"cte.materialized": foldedTwice,
	"R03.elimination": containedJoin,
	"R06.lateFetch": wideTake,
	"simplify.empty": emptyArm,
	"simplify.equality": equatedProduct,
	"simplify.fold": alwaysFiltered,
	"simplify.identityProjection": projectedA,
	"simplify.mergeFilters": filteredTwice,
	"simplify.mergeProjections": projectedTwice,
	"graph.seedPushdown.constant": constantSeed,
	"graph.seedPushdown.filter": filterSeed,
	"graph.seedPushdown.region": regionSeed,
	"R20.lateral": firstPerParent,
	"R17.elide.atMostOneRow": firstRow,
	"R17.elide.exactDeduplication": distinctTaken,
	"pipelined attachment": firstPerParent,
	"heading groups": twoHeadings,
	"computed term": computedSum,
	"nested attachment": () => withinOneParentCase(),
	"per-parent take over an attachment": () => withinOneParentCase(),
	"a fold key correlated with two parent columns": foldKeyTwiceGen,
	nonempty: wholeRelation,
	"copies of one set delivering different rows": copiesApartCase,
	"correlated take": firstPerParent,
	"correlated region": correlatedRead,
	"a correlated child under a nested attachment": () => withinOneParentCase(),
	"a key set read without DISTINCT": () => acrossParentsCase(),
	"cte.recursive": closureOfClosure,
	"R07.closedMembership": rosterMember,
	"R03.containedEquality": searchedWitness("R03.containedEquality"),
	"R17.elide.disjointArms": searchedWitness("R17.elide.disjointArms"),
	"propagate.restrict": searchedWitness("propagate.restrict"),
	"propagate.substitute": searchedWitness("propagate.substitute")
}

/**
 * `space` aimed at `situations`: a steered case whose turn aims at a pending situation is the case built to reach it
 * (situationAims), so the steered phase reaches every situation the floor left in at most as many cases as there are
 * situations.
 */
export const aimedAt = (
	space: Gen<QueryCase>,
	situations: ReadonlyArray<AimedSituation>
): Steered<QueryCase, OptimizedFeature> =>
	steeredAtList(
		space,
		Arr.map(situations, (situation) => [situation, situationAims[situation]] as const)
	)
