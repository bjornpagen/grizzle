/**
 * A guarded float form binds its compound operands once per row, never in a SubPlan PostgreSQL runs again for every
 * row (lower/conservative/expr/lateral.ts), and computes what the reference evaluator computes.
 *
 * Each case draws a tree of IEEE 754 arithmetic over the double precision and real columns of a ledger, nested so an
 * operand is itself an operation, with casts between the two widths, and reads it where a statement evaluates it for
 * every row: delivered per entry, summed and averaged per group, filtered on, grouped by, tested in the condition of
 * a delivered conditional, which a CASE evaluates for every row as its first WHEN, and tested in the condition of a
 * conditional that keys a filter's closed read, whose dictionary payload the read indexes by an expression of that key.
 * Two fact sets run it:
 *
 * - the edge classes of each float type, NaN and the infinities among them, through the conservative and the optimized
 *   lowering against the reference evaluator, which must agree exactly, or, for the closed read, which the reference
 *   evaluates none of, the optimized lowering against the conservative one;
 * - moderate values, small dyadic fractions none of whose operations leaves the native range of its type
 *   (scalar/compute/native.ts nativeRange), so every guarded form takes its fast path: each statement both lowerings
 *   send is planned under EXPLAIN ANALYZE, and no SubPlan or InitPlan of it runs, since the exact paths, the only
 *   bindings left in a branch, are never taken. A binding a statement evaluated per row in a scalar subquery shows as
 *   a SubPlan that ran once per row.
 *
 * Oracle: the reference evaluator for the edge classes, the conservative lowering for the closed read, and EXPLAIN
 * ANALYZE's SubPlans and InitPlans for the binding.
 *
 * Features: every position a statement evaluates the tree in, and each float width and cast.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	aimedCaseGen,
	exprOf,
	type Feature,
	featuresOf,
	judged,
	ledgerCase,
	lowerings,
	positions,
	queryOf,
	subplansOf
} from "#test/pg/compute/float-binding.fixtures.ts"
import {
	comparisonFailed,
	defaultRunOptions,
	type RunOptions,
	runLabelledOracle
} from "#test/support/oracle/runner.ts"
import { OracleSeat } from "#test/support/oracle/seat.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Each width, an operand that is an operation, a cast of one, a division, a chain of three operations aggregated, and
 * each position a statement reads the term at.
 */
const situations = [
	"width:float8",
	"width:float4",
	"an operand that is an operation",
	"a cast of an operation",
	"a division",
	"an operation of an operation of an operation, aggregated",
	...Arr.map(positions, (p): Feature => `position:${p}`)
] as const satisfies ReadonlyArray<Reached<Feature>>

/**
 * Guarded float forms on PostgreSQL 19 bind their operands once per row and compute the reference's values, over
 * generated terms: each case one owner transaction, rolled back after it (Substrate.rolledBack), its oracle seat over
 * that transaction (OracleSeat.rolledBack), where its EXPLAIN ANALYZE reads the case's own schema.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/float-binding.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept cases, its floor, its steered phase and its rotating stream
 * @derivation runs 13, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: its space is aimed (float-binding.fixtures.ts aimedCaseGen), a case whose
 *   turn aims at a situation a drawn case changed at the one draw it reads, so it reaches it by construction, and the
 *   runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so none is
 *   pending after as many steered cases as there are situations. Each kill's witness is a kept case, which replays
 *   before any stream, or a situation's: a sum of a chain of three operations, whose guarded forms share a core, which a
 *   binding made once defines twice
 */
export const guardedFloatFormsBindTheirOperandsOncePerRowAndComputeTheReferencesValues =
	property.explore(aimedCaseGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations,
		check:
			({ tx }, cx: Case<Feature>) =>
			(k) =>
				Effect.flatMap(tx, (held) =>
					Effect.provideService(
						Effect.gen(function* () {
							const schema = yield* held.schema("floatbinding")
							const options: RunOptions = {
								...defaultRunOptions,
								schema: { kind: "named", name: schema }
							}
							cx.noteAll(featuresOf(k))
							const desc = queryOf(exprOf(k.term), k.term.width, k.position)
							const edge = ledgerCase("edge classes", desc, k.edge)
							const moderate = ledgerCase("moderate values", desc, k.moderate)
							for (const [lowering, judge] of judged(k.position)) {
								for (const c of [edge, moderate]) {
									const outcome = yield* runLabelledOracle(c, lowering, judge, options)
									if (!outcome.comparison.equal) {
										return yield* comparisonFailed(outcome)
									}
								}
							}
							for (const lowering of lowerings) {
								const ran = yield* subplansOf(moderate, lowering, schema, held)
								assert.deepEqual(
									ran,
									[],
									"no SubPlan or InitPlan runs over values every guarded form computes natively"
								)
							}
						}),
						OracleSeat,
						OracleSeat.rolledBack(held)
					)
				),
		oracle: {
			kind: "second-implementation",
			name: "the reference evaluator, the conservative lowering, and EXPLAIN ANALYZE"
		},
		budget: { floor: 4, steered: situations.length },
		kept: [
			{
				token: ReplayToken(
					"test/pg/compute/float-binding.test.ts#guardedFloatFormsBindTheirOperandsOncePerRowAndComputeTheReferencesValues:-:0.0.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0"
				),
				reason:
					"a float8 summed over moderate values (all 0), grouped and delivered in its group's order: the optimized lowering holds the grouped rows in a MATERIALIZED CTE it then sorts (lower/shapes/index.ts #formed), whose plan EXPLAIN reports as an InitPlan named for its CTE, which the plan-shape half read as a subquery expression's that ran (floor seed 0xd3c59360, case 1, at grizzle 26760a21; restated unsteered once the space was aimed, its position the case's own draw where a steered coin set it)",
				since: "2026-11-25"
			},
			{
				token: ReplayToken(
					"test/pg/compute/float-binding.test.ts#guardedFloatFormsBindTheirOperandsOncePerRowAndComputeTheReferencesValues:-:0.1.2.1.0.1.0.0.0.0.0.0.0.0.1.2.1.1.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0"
				),
				reason:
					"a float8 product summed over moderate values whose difference x - y is 0, so the sum's argument is a zero: the sum's zero, CASE WHEN the argument is 0 THEN the argument (group/index.ts zerosSum), named its bound argument in its first condition, read laterally, and computed it again in its result, a SubPlan that ran for the zero row, where the result reads the row's column (lateral.ts CoreBinder, census 3's red at 0d27b6311)",
				since: "2026-11-29"
			},
			{
				token: ReplayToken(
					"test/pg/compute/float-binding.test.ts#guardedFloatFormsBindTheirOperandsOncePerRowAndComputeTheReferencesValues:1fff.1:0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a float4 sum of a sum, x + x + x, delivered over moderate values: the conservative lowering's projection is a set of facts, grouped by its targets and by the float target's zero sign (ir/compare.ts factSet), so its targets were evaluated once per group and their guarded form stayed a scalar subquery, which the GROUP BY named in the target and twice in the zero sign, a SubPlan for every row, where the GROUP BY binds it laterally and the group reads its column (lateral.ts CoreBinder, floor seed 0xd3c59360, case 1, on G-LAWS's PAGE-NEGZERO-DISTINCT change)",
				since: "2026-12-05"
			}
		],
		kills: [
			{
				file: "test/pg/compute/float-binding.fixtures.ts",
				original: "\t\t\t!Option.exists(n.subplanName, (name) => ctes.has(name)) &&\n",
				replacement: "",
				why: "A WITH query's plan counts as a subquery expression's, as before: the summed position's held grouped rows, an InitPlan of the statement named for its CTE, read as a guarded form's exact path run over moderate values; the kept case fails."
			},
			{
				file: "packages/engine/src/lower/conservative/expr/lateral.ts",
				original: "\t\tcore: (c) => bindCore(c, supply, originals),",
				replacement:
					"\t\tcore: ((cores: Map<SelectCore, SelectCore>) => (c: SelectCore, original: SelectCore): SelectCore => { const bound = cores.get(original) ?? bindCore(c, supply, originals); cores.set(original, bound); return bound })(new Map()),",
				why: "A core the term shares between two operations is bound once and that one binding embedded at both, its LATERAL alias defined twice in one statement, which the conservative statement's structural audit refuses."
			},
			{
				file: "packages/engine/src/lower/conservative/expr/lateral.ts",
				original: "\t\t\t\t\t\treturn this.#boundRead(e.query) ?? e\n",
				replacement: "\t\t\t\t\t\treturn e\n",
				why: "A binding a core evaluates for every row stays a scalar subquery where a CASE names it again for some rows: a float sum's zero computes its argument again in a SubPlan for every zero row; the kept case fails."
			},
			{
				file: "packages/engine/src/lower/conservative/expr/lateral.ts",
				original: '\t\tc.groupBy.map((g) => binder.expr(g, "key")),\n',
				replacement: "\t\tc.groupBy,\n",
				why: "A GROUP BY's bindings stay scalar subqueries: a set of facts groups by its float target's guarded form and by that form's zero sign, a SubPlan for every row, and its targets, evaluated once per group, read no key column; the x + x + x kept case fails."
			}
		]
	})
