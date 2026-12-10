/**
 * Semantic simplification (lower/optimize/simplify): the host decides only comparisons and truth values, never
 * arithmetic; finite folding decides a filter over declared facts; branch removal keeps every union's discriminant
 * readable; equality propagation hands the region the filter's evidence; and every rewrite leaves the delivered result
 * unchanged and the DAG one the strict re-reader admits. No evaluation raises (scalar/compute/registry.ts Totality), so
 * folding drops, and merging moves, any evaluation.
 *
 * - Literal folding compares literals under PostgreSQL's equality and order: numeric by value whatever its scale,
 *   float8's NaN above every number and equal to itself, -0 equal to 0, text by code points.
 * - BETWEEN and IN over literals are decided, IN over vectors by pgvector's equality, the host's vector_cmp order; an
 *   IN of no member is false whatever its probe, a column's among them, and its negation true.
 * - Arithmetic is never evaluated on the host; a connective's deciding literal decides it, dropping the other operand.
 * - A filter over a roster's declared facts is the satisfying facts, as a set.
 * - An empty input is removed, whatever evaluations it drops.
 * - A filter every conjunct of which becomes a region equality gives the region its evidence, so an order total by it
 *   stays so.
 *
 * Oracle: each rule's documented statement (simplify/rules.ts, boolean.ts) as a checker over every shape of a small
 * space, the literal order computed independently of the compiler (a second implementation of PostgreSQL's order), the
 * reference evaluator's delivery on every database of a few posting and account facts, and the strict DAG re-reader.
 * The merges of filters and of projections are the rewrite population's (rewrite/generated.test.ts, which requires
 * simplify.mergeFilters and plants simplify.mergeProjections), held to the same delivery.
 *
 * Features: each decision and each type compared; a vector membership decided; facts satisfying and none;
 * each kind of branch removed; every conjunct an equality, and a conjunct left.
 */

import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, int, subset } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { VectorText } from "#compiler/ir/carriers.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import { conservativeMeta, countedEvery } from "#compiler/ir/rel.ts"
import { exactType } from "#compiler/scalar/registry.ts"
import { nonEmptyList } from "#test/support/oracle/pick.ts"
import {
	Account,
	asc,
	keyed,
	Posting,
	Q,
	T
} from "#test/support/unit/lower/conservative/fixtures.ts"
import { nodesOf, rulesOf } from "#test/support/unit/lower/rewrite/support.ts"
import { upTo } from "#test/support/up-to.ts"
import {
	comparedSign,
	comparisons,
	decide,
	type Decision,
	type FoldFeature,
	forms,
	type Handle,
	holds,
	literalPairs,
	operatorOf,
	postings,
	predicate,
	type Removed,
	roster,
	scalarOf,
	shapes,
	simplified,
	u
} from "#test/unit/lower/rewrite/simplify.fixtures.ts"

/** Literal folding compares literals under PostgreSQL's equality and order: numeric scale, NaN, -0, code points. */
export const literalFoldingComparesLiteralsUnderPostgreSQLsEqualityAndOrderNumericScaleNaN0CodePoints =
	property.exhaust(
		finite((source) => [source.draw(literalPairs), source.draw(comparisons)] as const),
		{
			needs: {},
			situations: [
				"decided true",
				"decided false",
				"compared numeric",
				"compared float8",
				"compared text"
			] satisfies ReadonlyArray<Reached<FoldFeature>>,
			check:
				(_, c: Case<FoldFeature>) =>
				([[a, b], cmp]) =>
					Effect.sync(() => {
						const expected: Decision = holds[cmp](comparedSign(a, b)) ? "true" : "false"
						c.note(`compared ${a.type}`)
						c.note(`decided ${expected}`)
						const type = scalarOf(a.type)
						assert.equal(
							decide(
								(q) =>
									q.op(
										operatorOf(a.type, cmp),
										[q.lit(a.literal, type), q.lit(b.literal, type)],
										T.bool
									),
								"by the reference"
							),
							expected
						)
					}),
			oracle: {
				kind: "second-implementation",
				name: "PostgreSQL's equality and order of each type, ranked independently of the compiler"
			},
			box: "every comparison between every two literals of one type of the dictionary: numerics either side of an integer, float8's NaN, infinities and signed zeros, text ordered by code points and by prefixes",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/scalar/values/identity.ts",
					original: "\tfloat8: (x, y) => compareFloat(x, y),",
					replacement:
						"\tfloat8: (x, y) => (Number.isNaN(x) || Number.isNaN(y) ? 0 : compareFloat(x, y)),",
					why: "The host's double precision order takes NaN as equal to every number (scalar/values/identity.ts compareValues, which folding reads through compute/evaluate.ts comparisonHolds); the simplify-literal-order search fails."
				}
			]
		}
	)

/** Literal folding decides BETWEEN and IN over literals, IN over vectors among them by pgvector's equality. */
export const literalFoldingDecidesBETWEENAndINOverLiteralsINOverVectorsAmongThemByPgvectorsEquality =
	property.exhaust(finite(forms), {
		needs: {},
		situations: [
			"decided true",
			"decided false",
			"a vector membership decided",
			"an IN of no member decided"
		] satisfies ReadonlyArray<Reached<FoldFeature>>,
		check: (_, c: Case<FoldFeature>) => (form) =>
			Effect.sync(() => {
				/** An IN of no member holds of no probe; one of the amount, which no fold knows, is decided by nothing else. */
				const member = (x: number | "amount", among: ReadonlyArray<number>): Decision =>
					among.length === 0
						? "false"
						: x === "amount"
							? "undecided"
							: among.includes(x)
								? "true"
								: "false"
				const negatedDecision = (d: Decision): Decision =>
					d === "undecided" ? d : d === "true" ? "false" : "true"
				const expected: Decision =
					form.kind === "between"
						? Num.between(form.x, { minimum: form.lo, maximum: form.hi })
							? "true"
							: "false"
						: form.kind === "in"
							? form.negated
								? negatedDecision(member(form.x, form.among))
								: member(form.x, form.among)
							: form.same
								? "true"
								: "false"
				c.note(form.kind === "vectors" ? "a vector membership decided" : `decided ${expected}`)
				if (form.kind === "in" && form.among.length === 0) {
					c.note("an IN of no member decided")
				}
				const decision = decide(
					(q, region) => {
						if (form.kind === "between") {
							return q.op(
								"between:bigint",
								Arr.map([form.x, form.lo, form.hi], (n) => q.int(n, T.int8)),
								T.bool
							)
						}
						if (form.kind === "in") {
							const probe = form.x === "amount" ? q.col(region, "amount") : q.int(form.x, T.int8)
							const membership = q.op(
								"in:bigint",
								[probe, ...Arr.map(form.among, (n) => q.int(n, T.int8))],
								T.bool
							)
							return form.negated ? q.op("not", [membership], T.bool) : membership
						}
						const vector = (...xs: ReadonlyArray<number>) =>
							q.lit(
								{ kind: "vector", value: defined(VectorText.of(Float32Array.from(xs))) },
								T.vector3
							)
						return q.op(
							"in:vector",
							[vector(1, 2, 3), form.same ? vector(1, 2, 3) : vector(3, 2, 1)],
							T.bool
						)
					},
					form.kind === "vectors" ? "outside the reference" : "by the reference"
				)
				assert.equal(decision, expected)
			}),
		oracle: {
			kind: "specification",
			name: "BETWEEN and IN decided by their bounds and members, an IN of no member false whatever its probe, a vector's by its components"
		},
		box: "BETWEEN over three of 0..2, IN of one of 0..2 or of the posting's amount among none, one or two, itself or negated, and IN over a vector equal to the list's or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/evaluate.ts",
				original:
					"\t\t\t\treturn compare(a, second(values)) >= 0 && compare(a, third(values)) <= 0",
				replacement:
					"\t\t\t\treturn compare(a, second(values)) > 0 && compare(a, third(values)) < 0",
				why: "BETWEEN decided strict on both bounds (compute/evaluate.ts comparisonHolds, which folding reads over literals); the simplify-between-in search fails."
			},
			{
				file: "packages/engine/src/scalar/values/identity.ts",
				original: "\tvector: (x, y) => Vector.compare(x, y),",
				replacement: "\tvector: () => 0,",
				why: "The host takes every two vectors as equal, so IN over a vector the list does not hold is decided true; the simplify-between-in search fails."
			},
			{
				file: "packages/engine/src/lower/optimize/simplify/boolean.ts",
				original:
					'\t\t\t\top.fn === "in" && inMembers(expr.args) === false ? false : compare(expr, op.fn, column)\n',
				replacement: "\t\t\t\tcompare(expr, op.fn, column)\n",
				why: "An IN of no member over a column is left to PostgreSQL, and its negation too: the filter stays, and the empty relation it is reaches the emptiness rules only as SQL's `false`, the reads under it emitted and advised though PostgreSQL plans none (TC21's Rel0x0 read: SEQ_SCAN(v1@r6) and NO_GATHER(v1@r6) matched, failed)."
			}
		]
	})

/** Literal folding never evaluates arithmetic on the host, and keeps an evaluation that could raise. */
export const literalFoldingNeverEvaluatesArithmeticOnTheHostAndKeepsAnEvaluationThatCouldRaise =
	property.exhaust(finite(shapes), {
		needs: {},
		situations: ["decided true", "decided false", "decided undecided"] satisfies ReadonlyArray<
			Reached<FoldFeature>
		>,
		check: (_, c: Case<FoldFeature>) => (shape) =>
			Effect.sync(() => {
				/**
				 * The documented fragment: no computed number is ever folded; a connective's deciding literal drops the
				 * other operand.
				 */
				const expected: Decision =
					shape.kind === "arithmetic" ? "undecided" : shape.connective === "and" ? "false" : "true"
				c.note(`decided ${expected}`)
				const decision = decide((q, region) => {
					if (shape.kind === "arithmetic") {
						/** As the engine types it: int8 arithmetic is exact, compared in the exact space. */
						const exact = exactType("exactInteger", 20)
						return q.op(
							"exact:numeric_eq",
							[
								q.op(shape.op, [q.int(1, T.int8), q.int(1, T.int8)], exact),
								q.int(shape.against, exact)
							],
							T.bool
						)
					}
					const literal = q.lit({ kind: "bool", value: shape.connective === "or" }, T.bool)
					const other = predicate(q, region)
					return q.op(
						shape.connective,
						shape.literalFirst ? [literal, other] : [other, literal],
						T.bool
					)
				}, "by the reference")
				assert.equal(decision, expected)
			}),
		oracle: {
			kind: "specification",
			name: "no computed number folded; a connective's deciding literal decides it"
		},
		box: "each arithmetic operator over literals compared with 0..2, and each connective with a deciding literal on either side of a column predicate",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/simplify/boolean.ts",
				original: '\t\t\t\treturn { kind: "value", value: decider }',
				replacement: '\t\t\t\treturn { kind: "value", value: !decider }',
				why: "A connective its deciding operand decides folds to the opposite value; the simplify-frontier-folding search fails."
			}
		]
	})

/** Finite folding a filter over declared facts is the satisfying facts. */
export const finiteFoldingAFilterOverDeclaredFactsIsTheSatisfyingFacts = property.exhaust(
	finite(
		(source) =>
			[
				source.draw(subset(roster, { min: 1, max: roster.length })),
				source.draw(element<"code:int2eq" | "code:int2ne">(["code:int2eq", "code:int2ne"])),
				source.draw(element<Handle>(roster))
			] as const
	),
	{
		needs: {},
		situations: ["some facts satisfy", "no fact satisfies"] satisfies ReadonlyArray<
			Reached<"some facts satisfy" | "no fact satisfies">
		>,
		check:
			(_, c: Case<"some facts satisfy" | "no fact satisfies">) =>
			([facts, op, against]) =>
				Effect.sync(() => {
					const q = new Q()
					const kinds = q.closed(
						"Kind",
						[{ name: statedFieldName("id"), type: T.kind }],
						Arr.map(facts, (h) => [{ kind: "handle", handle: h }])
					)
					const pred = q.op(
						op,
						[q.col(kinds, "id"), q.lit({ kind: "handle", handle: against }, T.kind)],
						T.bool
					)
					const ran = simplified(
						q.build(q.project(q.filter(kinds, pred), [["id", "id"]], conservativeMeta)).dag
					)
					const satisfying = Arr.filter(facts, (h) => (op === "code:int2eq") === (h === against))
					c.note(satisfying.length > 0 ? "some facts satisfy" : "no fact satisfies")
					assert.deepEqual(nodesOf(ran.query.dag, "Filter"), [])
					unorderedEqual(
						Arr.flatMap(nodesOf(ran.query.dag, "Closed"), (n) => n.rows),
						Arr.map(satisfying, (h): ReadonlyArray<TypedLiteral> => [{ kind: "handle", handle: h }])
					)
				}),
		oracle: {
			kind: "specification",
			name: "the filter's satisfying facts, decided fact by fact"
		},
		box: "every non-empty set of the roster's facts under equality and inequality with each handle",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/simplify/rules.ts",
				original: "\t\t\tif (folded.value) {",
				replacement: "\t\t\tif (!folded.value) {",
				why: "Finite folding keeps the facts the filter rejects in place of those it keeps; the simplify-finite-fold search fails."
			}
		]
	}
)

/** Branch removal an empty input is removed, whatever evaluations it drops. */
export const branchRemovalAnEmptyInputIsRemovedWhateverEvaluationsItDrops = property.exhaust(
	finite((source) => {
		const arms = source.draw(int(1, 3))
		return {
			arms,
			vacuous: source.draw(int(0, 2 ** arms - 1)),
			anti: source.draw(boolean)
		}
	}),
	{
		needs: {},
		situations: [
			"an empty region",
			"an empty union arm",
			"an empty anti-join right side",
			"every input empty"
		] satisfies ReadonlyArray<Reached<Removed>>,
		check:
			(_, c: Case<Removed>) =>
			({ arms, vacuous, anti }) =>
				Effect.sync(() => {
					const q = new Q()
					const empty = () => {
						const p = postings(q)
						return q.project(
							q.region([
								{
									source: q.filter(p, predicate(q, p)),
									bind: { id: "id", account: "account" },
									constants: {}
								},
								{
									source: q.closed(
										"Nothing",
										[{ name: statedFieldName("account"), type: T.uuid }],
										[]
									),
									bind: { account: "account" },
									constants: {}
								}
							]),
							[["id", "id"]],
							conservativeMeta
						)
					}
					const isEmpty = (arm: number) => (vacuous & (1 << arm)) !== 0
					const built = nonEmptyList(
						upTo(arms, (arm) =>
							isEmpty(arm) ? empty() : q.project(postings(q), [["id", "id"]], conservativeMeta)
						),
						"the arms"
					)
					const [first] = built
					const left = arms === 1 ? first : q.union(built, [])
					const ran = simplified(q.build(anti ? q.anti(left, empty(), [["id", "id"]]) : left).dag)
					const dag = ran.query.dag
					const root = dag.root
					const live = Arr.filter(
						upTo(arms, (arm) => arm),
						(arm) => !isEmpty(arm)
					).length
					assert.equal(rulesOf(ran.certificates).includes("simplify.empty"), vacuous !== 0 || anti)
					if (vacuous !== 0) {
						c.note(arms === 1 ? "an empty region" : "an empty union arm")
					}
					if (anti) {
						c.note("an empty anti-join right side")
					}
					if (live === 0) {
						c.note("every input empty")
						assert.ok(root.kind === "Closed" && root.rows.length === 0, "the empty relation")
						return
					}
					assert.deepEqual(
						Arr.filter(nodesOf(dag, "Closed"), (n) => n.rows.length === 0),
						[]
					)
					if (arms > 1) {
						assert.equal(
							Arr.flatMap(nodesOf(dag, "Union"), (n) => Arr.flatMap(n.groups, (g) => g.arms))
								.length,
							live
						)
					}
					if (anti) {
						assert.equal(nodesOf(dag, "AntiJoin").length, 0)
					}
				}),
		oracle: {
			kind: "specification",
			name: "every empty input removed, the empty relation where nothing is left"
		},
		box: "one to three arms, every subset of them empty, under an anti-join with an empty right side or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/simplify/rules.ts",
				original: "\t\t\t\tconst live = g.arms.filter((a) => !gone(a))",
				replacement: "\t\t\t\tconst live = g.arms",
				why: "Branch removal keeps a union's empty arms; the simplify-empty search fails."
			}
		]
	}
)

/**
 * Branch removal a fold over an empty input is the empty relation, with keys or without: a fold of no key groups by its
 * input's present column (lower/conservative/group groupingOf), so over no row it is none, as the reference holds.
 */
export const branchRemovalAFoldOverAnEmptyInputIsTheEmptyRelationWithKeysOrWithout =
	property.exhaust(finite(boolean), {
		needs: {},
		situations: ["a fold by a key", "a fold of no key"] satisfies ReadonlyArray<
			Reached<"a fold by a key" | "a fold of no key">
		>,
		check: (_, c: Case<"a fold by a key" | "a fold of no key">) => (keyed) =>
			Effect.sync(() => {
				const q = new Q()
				const p = postings(q)
				const region = q.region([
					{
						source: q.filter(p, predicate(q, p)),
						bind: { id: "id", account: "account", amount: "amount" },
						constants: {}
					},
					{
						source: q.closed("Nothing", [{ name: statedFieldName("account"), type: T.uuid }], []),
						bind: { account: "account" },
						constants: {}
					}
				])
				const group = q.group(
					region,
					["id", "account", "amount"],
					keyed ? ["account"] : [],
					[
						{ name: "n", fn: "count", op: "count()", args: [], counted: countedEvery, type: T.int8 }
					],
					conservativeMeta
				)
				c.note(keyed ? "a fold by a key" : "a fold of no key")
				const ran = simplified(q.build(group).dag)
				const root = ran.query.dag.root
				assert.ok(root.kind === "Closed" && root.rows.length === 0, "the empty relation")
			}),
		oracle: {
			kind: "specification",
			name: "a fold over the empty relation is the empty relation, by the reference's delivery"
		},
		box: "a count over a region one of whose occurrences is the empty relation, grouped by the account or by no key",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/rel.ts",
				original: '\t\t\treturn n.over.kind === "total" ? free : every([n.input])\n',
				replacement: "\t\t\treturn free\n",
				why: "A fold over the empty relation is left standing, its region emptied beneath it; the simplify-empty-fold search fails."
			}
		]
	})

/** Normalization gives the region the filter's evidence when every conjunct becomes an equality, so an order total by it stays so. */
export const normalizationGivesTheRegionTheFiltersEvidenceWhenEveryConjunctBecomesAnEqualitySoAnOrderTotalByItStaysSo =
	property.exhaust(
		finite((source) => [source.draw(boolean), source.draw(boolean)] as const),
		{
			needs: {},
			situations: ["every conjunct an equality", "a conjunct left"] satisfies ReadonlyArray<
				Reached<"every conjunct an equality" | "a conjunct left">
			>,
			check:
				(_, c: Case<"every conjunct an equality" | "a conjunct left">) =>
				([swapped, extra]) =>
					Effect.sync(() => {
						const q = new Q()
						const region = q.region([
							{
								source: q.base(Posting, conservativeMeta),
								bind: { id: "id", account: "account" },
								constants: {}
							},
							{ source: q.base(Account, conservativeMeta), bind: { id: "acct" }, constants: {} }
						])
						const sides = [q.col(region, "account"), q.col(region, "acct")]
						const equality = q.op("uuid_eq", swapped ? Arr.reverse(sides) : sides, T.bool)
						const other = q.op("uuid_ne", [q.col(region, "id"), q.lit(u(9), T.uuid)], T.bool)
						/** The filter's rows are keyed by id, each posting meeting its one account; the bare region's are not. */
						const f = q.b.node({
							kind: "Filter",
							input: region,
							pred: extra ? q.op("and", [equality, other], T.bool) : equality,
							heading: region.heading,
							meta: keyed(["id"], "many"),
							loc: undefined
						})
						const ran = simplified(
							q.build(q.take(f, asc("id"), { kind: "literal", k: 1n }, [], conservativeMeta)).dag
						)
						c.note(extra ? "a conjunct left" : "every conjunct an equality")
						assert.equal(rulesOf(ran.certificates).includes("simplify.equality"), true)
						assert.equal(nodesOf(ran.query.dag, "Filter").length, extra ? 1 : 0)
					}),
			oracle: {
				kind: "specification",
				name: "every var = var conjunct a region equality, the region carrying the filter's evidence where none is left"
			},
			box: "an equality of the posting's account and the account's id, either way round, alone or beside another conjunct",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/simplify/rules.ts",
					original: "\t\ted.set(regionCell, { ...region, equalities, meta: filter.meta })",
					replacement: "\t\ted.set(regionCell, { ...region, equalities })",
					why: "Equality propagation leaves the region its own metadata, not the filter's evidence it takes over; the simplify-equality search fails."
				}
			]
		}
	)

/** Which value a reader holds a posting's mark at, and which reader: a filter, or a region's constant over a copy. */
type MarkHeld =
	| "the mark held true"
	| "the mark held false"
	| "a filter holds it"
	| "a region holds it"

/**
 * A reader that holds a mark join's mark at one value, a filter or a region whose occurrence of a projection copying
 * the mark fixes the copy to a literal (a derived relation's mark matched at `{ extended: true }`), reads the semi-join
 * of its sides where the value is true and the anti-join where it is false (simplify.mark), no mark join left, and no
 * region's constant over the copy, which the copy's literal discharges, each delivering what the original does by the
 * reference evaluator over every database of the candidate postings.
 */
export const aReaderHoldingAMarkAtOneValueReadsTheSemiJoinOrTheAntiJoinOfItsSides =
	property.exhaust(
		finite((source) => [source.draw(boolean), source.draw(boolean) ? "filter" : "region"] as const),
		{
			needs: {},
			situations: [
				"the mark held true",
				"the mark held false",
				"a filter holds it",
				"a region holds it"
			] satisfies ReadonlyArray<Reached<MarkHeld>>,
			check:
				(_, c: Case<MarkHeld>) =>
				([value, reader]) =>
					Effect.sync(() => {
						const q = new Q()
						const bind = { id: "id", account: "account", amount: "amount" }
						const left = q.region([
							{ source: q.base(Posting, conservativeMeta), bind, constants: {} }
						])
						const right = q.region([
							{
								source: q.base(Posting, conservativeMeta),
								bind: { account: "account" },
								constants: {}
							}
						])
						const marked = q.mark(left, right, [["account", "account"]], "held")
						const held = q.lit({ kind: "bool", value }, T.bool)
						const read =
							reader === "filter"
								? q.filter(marked, q.op("booleq", [q.col(marked, "held"), held], T.bool))
								: q.region([
										{
											source: q.project(
												marked,
												[
													["id", "id"],
													["held", "held"]
												],
												conservativeMeta
											),
											bind: { id: "id" },
											constants: { held }
										}
									])
						const ran = simplified(q.build(read).dag)
						c.note(value ? "the mark held true" : "the mark held false")
						c.note(reader === "filter" ? "a filter holds it" : "a region holds it")
						assert.equal(nodesOf(ran.query.dag, "MarkJoin").length, 0, "no mark join is left")
						assert.equal(
							nodesOf(ran.query.dag, value ? "SemiJoin" : "AntiJoin").length,
							1,
							"the mark join read as its test"
						)
						assert.deepEqual(
							Arr.flatMap(nodesOf(ran.query.dag, "MatchRegion"), (r) =>
								Arr.flatMap(r.occurrences, (o) => Arr.map(o.constants, (k) => k.column))
							),
							[],
							"no region's constant holds the copy of the mark, a literal it would compare with itself"
						)
					}),
			oracle: {
				kind: "specification",
				name: "a mark a reader holds at true is the semi-join, at false the anti-join, delivering alike"
			},
			box: "a mark of each posting by its account over every posting, held at either value by a filter or a region",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/simplify/rules.ts",
					original: "\t\tconst value = failsAt(false) ? true : failsAt(true) ? false : undefined\n",
					replacement: "\t\tconst value = undefined\n",
					why: "A filter holding a mark at one value leaves the mark join: every left row is probed and its mark compared above, where a semi- or anti-join is the plan."
				},
				{
					file: "packages/engine/src/lower/optimize/simplify/rules.ts",
					original: '\t\t? {\n\t\t\t\tkind: "region",\n',
					replacement: '\t\t? undefined && {\n\t\t\t\tkind: "region",\n',
					why: "A region fixing a copied mark to a literal leaves the mark join: a derived relation's mark matched at a value probes every row."
				},
				{
					file: "packages/engine/src/lower/optimize/simplify/rules.ts",
					original: "\t\t\tdischarged(cx, holding)\n",
					replacement: "",
					why: "The region keeps its constant over the copy, now the literal it fixes: the SQL compares true with true."
				}
			]
		}
	)
