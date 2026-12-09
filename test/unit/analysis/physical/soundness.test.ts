/**
 * Soundness of the physical analysis against the rows themselves.
 *
 * Over generated cases (the oracle generator, test/support/oracle/gen, and the mutant suite's rooted and hand-built
 * cases), every claim the analysis makes about a node is checked against what that node's plain SQL delivers, computed
 * by the fragment evaluator: each physical key, each maximum cardinality, every node it says owes no elimination, every
 * obligation it says is discharged. "Unknown evidence gets conservative duplicate elimination, never guessed
 * uniqueness": a single counterexample fails the suite. The same check runs with every node realized
 * `distinct`, the conservative lowering's shape, where every claim must still hold.
 *
 * Suites: plain and distinct realizations over generated cases, the mutant suite's population, its rooted cases, and
 * noninjective key expressions (k % 2, k % 3 and abs(k) over a key, test/support/oracle/mutants/cases.ts), each against
 * the fragment evaluator; the order of a filter's conjuncts, which neither analysis reads, a metamorphic relation; and
 * the values a filter's equalities of columns carry from a column it fixes, through a chain of them in every order of
 * its conjuncts, a specification of their closure (analysis/physical/rules.ts closeFixed).
 *
 * Features: each claim checked (a key, nothing owed, an obligation discharged, a bound), each node kind evaluated, a
 * correlated node evaluated per outer tuple, a node read by two consumers, a constant read laterally; a filter of two
 * conjuncts and a column fixed to two values for the conjunct order; a value carried across an equality of columns,
 * through two, and an equality written before the value it carries.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { aimed, boolean, finite, steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { type PhysicalEnv, unplaced } from "#compiler/analysis/physical/analyze.ts"
import { genCatalog } from "#test/support/evidence.ts"
import {
	defaultGenConfig,
	queryCaseGen,
	soundnessGenConfig
} from "#test/support/oracle/gen/case.ts"
import { noninjectiveKeyCaseGen } from "#test/support/oracle/mutants/cases.ts"
import {
	type ChainFeature,
	chainFixed,
	chainGen,
	claimsOf,
	fixedTwice,
	hasTwoConjuncts,
	reversedConjuncts,
	twiceFixed
} from "#test/unit/analysis/physical/order.ts"
import {
	check,
	claimAim,
	type CounterexampleRoot,
	counterexampleRoots,
	inputOf,
	orderAim,
	type OrderFeature,
	populationAim,
	rootedAim,
	rootedCases,
	type PhysicalSoundnessFeature
} from "#test/unit/analysis/physical/soundness.fixtures.ts"

/**
 * Every physical claim holds on the delivered rows generated cases, plain realization.
 *
 * @limitKind derived
 * @derivation floor 100, a quarter of 400, what its suite stated before it became a property
 *   (test/unit/analysis/physical/soundness.test.ts:194 at 8cad5bce)
 */
export const everyPhysicalClaimHoldsOnTheDeliveredRowsGeneratedCasesPlainRealization =
	property.explore(
		aimed(queryCaseGen(defaultGenConfig), {
			"a key claimed": claimAim(defaultGenConfig)("a key claimed"),
			"nothing owed": claimAim(defaultGenConfig)("nothing owed"),
			"an obligation discharged": claimAim(defaultGenConfig)("an obligation discharged"),
			"a bound claimed": claimAim(defaultGenConfig)("a bound claimed")
		}),
		{
			needs: {},
			budget: { floor: 100 },
			check: (_, c: Case<PhysicalSoundnessFeature>) => (q) =>
				Effect.sync(() => {
					check(q.query.dag, inputOf(q), undefined, c)
				}),
			oracle: {
				kind: "second-implementation",
				name: "the fragment evaluator: what each node's plain SQL delivers"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/physical/fds.ts",
					original: "\t\t\tif (narrower !== undefined) {",
					replacement: "\t\t\tif (narrower === undefined) {",
					why: "Operator mutant fa08c4e02c at packages/engine/src/analysis/physical/fds.ts:790 in #minimized: `!==` becomes `===`; the property fails (the census, lane TESTPOLICY2)."
				}
			]
		}
	)

/**
 * Every physical claim holds on the delivered rows generated cases, every node deduplicated.
 *
 * @limitKind derived
 * @derivation floor 50, a quarter of 200, what its suite stated before it became a property
 *   (test/unit/analysis/physical/soundness.test.ts:221 at 8cad5bce)
 */
export const everyPhysicalClaimHoldsOnTheDeliveredRowsGeneratedCasesEveryNodeDeduplicated =
	property.explore(
		aimed(queryCaseGen(defaultGenConfig), {
			"a key claimed": claimAim(defaultGenConfig)("a key claimed"),
			"nothing owed": claimAim(defaultGenConfig)("nothing owed"),
			"an obligation discharged": claimAim(defaultGenConfig)("an obligation discharged"),
			"a bound claimed": claimAim(defaultGenConfig)("a bound claimed")
		}),
		{
			needs: {},
			budget: { floor: 50 },
			check: (_, c: Case<PhysicalSoundnessFeature>) => (q) =>
				Effect.sync(() => {
					check(q.query.dag, inputOf(q), "distinct", c)
				}),
			oracle: {
				kind: "second-implementation",
				name: "the fragment evaluator: what each node's plain SQL delivers"
			},
			kept: [
				{
					token: ReplayToken(
						"test/unit/analysis/physical/soundness.test.ts#everyPhysicalClaimHoldsOnTheDeliveredRowsGeneratedCasesEveryNodeDeduplicated:-:2.0.1.1.3.0.1.b.0.0.0.0.0.0.0.0.2.1.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.9.8.5.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.1.3.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
					),
					reason:
						"a relation parameter of a real column holding 0 and -0, realized distinct, was identified by its whole heading as a key, though its facts are a set by their identity, two facts PostgreSQL's equality holds equal",
					since: "2026-11-22"
				}
			],
			kills: [
				{
					file: "packages/engine/src/analysis/physical/rules.ts",
					original: '\t\t\t\tdedup: { kind: "facts" },',
					replacement: "\t\t\t\tdedup: placed,",
					why: "A relation parameter realized distinct is identified by its whole heading under native equality (analysis/physical/rules.ts InputSet), as a placed DISTINCT would be, though its facts stay a set by their identity: the kept case fails."
				},
				{
					file: "packages/engine/src/core/ids.ts",
					original: "\t\tcounts[kind] += 1",
					replacement: "\t\tcounts[kind] += 0",
					why: "Operator mutant b0e061e231 at packages/engine/src/core/ids.ts:243 in next: `1` becomes `0`; the property fails (the census, lane TESTPOLICY2)."
				}
			]
		}
	)

/**
 * Every physical claim holds on the delivered rows the soundness population, both realizations: lateral sources,
 * correlated variables and takes, shared nodes, windows and approximate searches.
 *
 * @limitKind derived
 * @derivation floor 100, a quarter of 400, what its suite stated before it became a property
 *   (test/unit/analysis/physical/soundness.test.ts:248 at 8cad5bce)
 */
export const everyPhysicalClaimHoldsOnTheDeliveredRowsTheSoundnessPopulationBothRealizationsLateralSourcesCorrelatedVariablesAndTakesSharedNodesWindowsAndApproximateSearches =
	property.explore(
		aimed(
			(source) => [source.draw(queryCaseGen(soundnessGenConfig)), source.draw(boolean)] as const,
			{
				"a key claimed": populationAim("a key claimed"),
				"nothing owed": populationAim("nothing owed"),
				"an obligation discharged": populationAim("an obligation discharged"),
				"a bound claimed": populationAim("a bound claimed"),
				"a constant read laterally": populationAim("a constant read laterally"),
				"a correlated MatchRegion evaluated per outer tuple": populationAim(
					"a correlated MatchRegion evaluated per outer tuple"
				),
				"a correlated Take evaluated per outer tuple": populationAim(
					"a correlated Take evaluated per outer tuple"
				),
				"a node read by two consumers": populationAim("a node read by two consumers"),
				"evaluated Window": populationAim("evaluated Window"),
				"evaluated ApproximateNearest": populationAim("evaluated ApproximateNearest")
			}
		),
		{
			needs: {},
			budget: { floor: 100 },
			check:
				(_, c: Case<PhysicalSoundnessFeature>) =>
				([q, distinct]) =>
					Effect.sync(() => {
						check(q.query.dag, inputOf(q), distinct ? "distinct" : undefined, c)
					}),
			oracle: {
				kind: "second-implementation",
				name: "the fragment evaluator: what each node's plain SQL delivers"
			},
			kept: [
				{
					token: ReplayToken(
						"test/unit/analysis/physical/soundness.test.ts#everyPhysicalClaimHoldsOnTheDeliveredRowsTheSoundnessPopulationBothRealizationsLateralSourcesCorrelatedVariablesAndTakesSharedNodesWindowsAndApproximateSearches:-:1.b.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.8.6.4.1.2.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0"
					),
					reason:
						"a relation parameter of a real column holding 0 and -0, two facts natively equal, was identified by its whole heading as a key",
					since: "2026-11-22"
				},
				{
					token: ReplayToken(
						"test/unit/analysis/physical/soundness.test.ts#everyPhysicalClaimHoldsOnTheDeliveredRowsTheSoundnessPopulationBothRealizationsLateralSourcesCorrelatedVariablesAndTakesSharedNodesWindowsAndApproximateSearches:0:1.0.1.2.2.1.b.0.0.b.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.2.2.1.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.b.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
					),
					reason:
						"a closed payload of float4 holding Open 0 and Done -0, one value under PostgreSQL's equality, claimed a key",
					since: "2026-11-19"
				}
			],
			kills: [
				{
					file: "packages/engine/src/analysis/physical/rules.ts",
					original: "\t\t\tif (!apart && facts !== undefined) {",
					replacement: "\t\t\tif ((apart || !apart) && facts !== undefined) {",
					why: "A relation parameter of a float column is identified by its whole heading (analysis/physical/rules.ts InputSet), though two of its facts apart in a zero's sign alone are natively equal; the kept case fails."
				},
				{
					file: "packages/engine/src/ir/expr.ts",
					original:
						'\t\t\tliteral.kind === "floatSpecial" && literal.value === "-0" ? floatLiteral(0) : literal',
					replacement: "\t\t\tliteral",
					why: "A literal's equality key tells -0 from +0, so a closed payload of both zeros claims a key PostgreSQL's equality breaks (ir/expr.ts nativeEqualityKey); the kept case fails."
				},
				{
					file: "packages/engine/src/analysis/physical/rules.ts",
					original: "\t\tif (new Set(values).size === values.length && rows.length > 0) {",
					replacement:
						"\t\tif ((new Set(values).size === values.length || new Set(values).size === 1) && rows.length > 0) {",
					why: "A closed relation's column of one repeated value claimed a key (analysis/physical/rules.ts closedProps); the evaluator suites fail."
				}
			]
		}
	)

/**
 * Every physical claim holds on the delivered rows the counterexample roots: projections, joins, witnesses, groups,
 * unions, bounds under EXISTS.
 *
 * @limitKind derived
 * @owner test/unit/analysis/physical/soundness.test.ts's counterexample roots' property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 20, a quarter of 80, what its suite stated before it became a property
 *   (test/unit/analysis/physical/soundness.test.ts:291 at 8cad5bce); steered, one case per situation: its space is
 *   aimed (soundness.fixtures.ts rootedAim), each steered case reaching the situation its turn aims at by construction,
 *   and the runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so
 *   no situation is pending after as many steered cases as there are situations
 */
export const everyPhysicalClaimHoldsOnTheDeliveredRowsTheCounterexampleRootsProjectionsJoinsWitnessesGroupsUnionsBoundsUnderEXISTS =
	property.explore(
		steeredAtList(
			rootedCases,
			Arr.map(counterexampleRoots, ([root]) => [`root ${root}` as const, rootedAim(root)] as const)
		),
		{
			needs: {},
			budget: { floor: 20, steered: counterexampleRoots.length },
			situations: Arr.map(
				counterexampleRoots,
				([root]): `root ${CounterexampleRoot}` => `root ${root}`
			) satisfies ReadonlyArray<Reached<PhysicalSoundnessFeature | `root ${CounterexampleRoot}`>>,
			check:
				(_, c: Case<PhysicalSoundnessFeature | `root ${CounterexampleRoot}`>) =>
				([root, q]) =>
					Effect.sync(() => {
						c.note(`root ${root}`)
						check(q.query.dag, inputOf(q), undefined, c)
					}),
			oracle: {
				kind: "second-implementation",
				name: "the fragment evaluator: what each node's plain SQL delivers"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/rel.ts",
					original:
						'{\n\t\t\tconst input: S["node"] = yield n.input\n\t\t\tconst out = n.out.map((o) => ({ name: o.name, expr: m.expr(o.expr) }))\n\t\t\treturn { ...n, input, out, meta: m.meta(n.meta) }\n\t\t}\n\t\tcase "SemiJoin":\n\t\tcase "MarkJoin": {\n\t\t\tconst left: S["node"] = yield n.left\n\t\t\tconst right: S["node"] = yield n.right\n\t\t\tconst on = n.on.map((e) => m.expr(e))\n\t\t\treturn { ...n, left, right: keptRight(right), on, meta: m.meta(n.meta) }\n\t\t}',
					replacement:
						'{    const left: S["node"] = yield n.left    const right: S["node"] = yield n.right    const on = n.on.map((e) => m.expr(e))    return { ...n, left, right: keptRight(right), on, meta: m.meta(n.meta) }   }   case "SemiJoin":   case "MarkJoin": {    const input: S["node"] = yield n.input    const out = n.out.map((o) => ({ name: o.name, expr: m.expr(o.expr) }))    return { ...n, input, out, meta: m.meta(n.meta) }   }',
					why: 'Operator mutant ce9b2811c1 at packages/engine/src/ir/rel.ts:1528 in mapNode: `{    const input: S["node"] = yield n.input    const out = n.out.map((o) => ({ name: o.name, expr: m.expr(o.expr) }))    return { ...n, input, out, meta: m.meta(n.meta) }   }   case "SemiJoin": {    const left: S["node"] = yield n.left    const right: S["node"] = yield n.right    const on = n.on.map((e) => m.expr(e))    return { ...n, left, right: keptRight(right), on, meta: m.meta(n.meta) }   }` becomes `{    const left: S["node"] = yield n.left    const right: S["node"] = yield n.right    const on = n.on.map((e) => m.expr(e))    return { ...n, left, right: keptRight(right), on, meta: m.meta(n.meta) }   }   case "SemiJoin":   case "MarkJoin": {    const input: S["node"] = yield n.input    const out = n.out.map((o) => ({ name: o.name, expr: m.expr(o.expr) }))    return { ...n, input, out, meta: m.meta(n.meta) }   }`; the property fails (the census, lane TESTPOLICY2).'
				}
			]
		}
	)

/** The noninjective key expressions' property requires no situation of its notes. */
const noninjectiveSituations = [] as const satisfies ReadonlyArray<
	Reached<PhysicalSoundnessFeature>
>

/**
 * Every physical claim holds on the delivered rows noninjective key expressions.
 *
 * @limitKind derived
 * @owner test/unit/analysis/physical/soundness.test.ts's noninjective property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor and its rotating stream
 * @derivation floor 25, a quarter of 100, what its suite stated before it became a property
 *   (test/unit/analysis/physical/soundness.test.ts:327 at 8cad5bce); steered, one case per situation, none: it requires
 *   no situation, so no steered case runs
 */
export const everyPhysicalClaimHoldsOnTheDeliveredRowsNoninjectiveKeyExpressions = property.explore(
	noninjectiveKeyCaseGen,
	{
		needs: {},
		budget: { floor: 25, steered: noninjectiveSituations.length },
		situations: noninjectiveSituations,
		check: (_, c: Case<PhysicalSoundnessFeature>) => (q) =>
			Effect.sync(() => {
				check(q.query.dag, inputOf(q), undefined, c)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the fragment evaluator: what each node's plain SQL delivers"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/ir.ts",
				original: '\t\tif (max !== "unbounded" && max < min) {',
				replacement: '\t\tif (max !== "unbounded" && max >= min) {',
				why: "Operator mutant bb62591850 at packages/text/src/regex/ir.ts:596 in <module>: `<` becomes `>=`; the property fails (the census, lane TESTPOLICY2)."
			}
		]
	}
)

/**
 * Neither analysis reads the order of a filter's conjuncts generated cases, every filter's conjuncts reversed.
 *
 * @limitKind derived
 * @derivation floor 100, a quarter of 400, what its suite stated before it became a property
 *   (test/unit/analysis/physical/soundness.test.ts:363 at 8cad5bce)
 */
export const neitherAnalysisReadsTheOrderOfAFiltersConjunctsGeneratedCasesEveryFiltersConjunctsReversed =
	property.explore(
		aimed(queryCaseGen(soundnessGenConfig), {
			"a filter of two conjuncts": orderAim("a filter of two conjuncts"),
			"a column fixed to two values": orderAim("a column fixed to two values")
		}),
		{
			needs: {},
			budget: { floor: 100 },
			check: (_, c: Case<OrderFeature>) => (q) =>
				Effect.sync(() => {
					const dag = twiceFixed(q.query.dag)
					const env: PhysicalEnv = {
						context: "snapshot",
						catalog: genCatalog(q.schema),
						realization: unplaced,
						roots: "result"
					}
					if (hasTwoConjuncts(dag)) {
						c.note("a filter of two conjuncts")
					}
					if (fixedTwice(dag, env)) {
						c.note("a column fixed to two values")
					}
					assert.deepEqual(claimsOf(reversedConjuncts(dag), env), claimsOf(dag, env))
				}),
			oracle: {
				kind: "universal",
				name: "metamorphic: both analyses claim the same of a DAG and of it with every filter's conjuncts reversed"
			},
			kept: [
				{
					token: ReplayToken(
						"test/unit/analysis/physical/soundness.test.ts#neitherAnalysisReadsTheOrderOfAFiltersConjunctsGeneratedCasesEveryFiltersConjunctsReversed:-:1.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.1.3.9.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.2.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
					),
					reason:
						"train C's gate C5 at 1170fa12, rotating seed 0xbe8b74d0, case 213, shrunk: a = 0 and a_2 = a, a twinned to a parameter, fixed a_2 to the literal alone and, its conjuncts reversed, to the parameter alone",
					since: "2026-11-26"
				}
			],
			kills: [
				{
					file: "packages/engine/src/analysis/physical/rules.ts",
					original: "\tconst held = heldPoints(conjuncts(node.pred))",
					replacement: "\tconst held = heldPoints(conjuncts(node.pred).slice(0, 1))",
					why: "A filter's first conjunct alone fixes a column (analysis/physical/rules.ts filterProps); the conjunct order fails."
				},
				{
					file: "packages/engine/src/analysis/physical/rules.ts",
					original: "\t\tequate(c)\n\t}\n\tcloseFixed(s.fixed, equalities)\n",
					replacement: "\t\tequate(c)\n\t\tcloseFixed(s.fixed, equalities.splice(0))\n\t}\n",
					why: "A filter's values are carried across each equality of columns as its conjunct is read, over the values the conjuncts before it fixed, so a value a later conjunct fixes never crosses it: a_2 = a fixes a_2 to what a = 0 fixed a to, never to the parameter its twin after it does, and the conjuncts reversed fix a_2 to the parameter alone (the kept case)."
				}
			]
		}
	)

/**
 * A filter fixes each column a chain of its equalities joins to a column it fixes to that column's value, whatever
 * order its conjuncts are written in and whichever way each equality reads.
 */
export const aFilterFixesEachColumnAChainOfItsEqualitiesJoinsToAFixedColumnToItsValueInAnyConjunctOrder =
	property.exhaust(finite(chainGen), {
		needs: {},
		situations: [
			"a value carried across an equality of columns",
			"a value carried through two equalities",
			"an equality written before the value it carries"
		] satisfies ReadonlyArray<Reached<ChainFeature>>,
		check: (_, c: Case<ChainFeature>) => (chain) =>
			Effect.sync(() => {
				c.note("a value carried across an equality of columns")
				if (chain.length === 2) {
					c.note("a value carried through two equalities")
				}
				if (chain.order[0] !== 0) {
					c.note("an equality written before the value it carries")
				}
				const [fixedA, ...carried] = chainFixed(chain)
				const [, value] = defined(fixedA, "a's fixed values")
				assert.ok(
					Str.startsWith(`${chain.value} `)(value) && !Str.includes(";")(value),
					`a is fixed to its ${chain.value} alone`
				)
				for (const [column, values] of carried) {
					assert.equal(values, value, `${column} is fixed to a's value`)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the closure of what a filter fixes under its equalities of columns (analysis/physical/rules.ts closeFixed)"
		},
		box: "filters over rows of three uuid columns fixing a to a literal or a parameter and equating b with a, and c with b where drawn, each equality either way, in every order of their conjuncts",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/physical/rules.ts",
				original:
					"\t\t\t\t\t\trecordFact(fixed, to, { fixed: f.fixed, just: joinJustifications([f.just, just]) })\n\t\t\t\t\t\tgrew = true\n",
				replacement: "\t\t\t\t\t\tvoid to\n",
				why: "A filter's equality of columns carries no value across it: of a = 0 and b = a, b is fixed to nothing."
			}
		]
	})
