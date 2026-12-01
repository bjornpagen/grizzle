/**
 * computeCore.power on PostgreSQL 19.
 *
 * - Numeric: every generated power, its base and exponent drawn about the values power_var turns on (underflow to
 *   zero, a result next to exp(6000)), agrees with PostgreSQL on its value, its display scale and its failure: a power
 *   compilation proves is one PostgreSQL computes, and one it refuses is one whose operands' bounds admit a failure.
 * - Guarded: a power over a base a guard bounds is never proved where PostgreSQL fails at the guard's ends.
 * - Float: a double power over bases of every binary exponent is never proved where PostgreSQL's dpow fails.
 *
 * Oracle: PostgreSQL itself, power's value or failure, beside the reference evaluator's value.
 *
 * Features: value agreement, a refusal at compilation, an underflow to zero, each side of exp(6000), a guarded power
 * refused and proved, and each float refusal.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { type ScalarTerm } from "#compiler/scalar/compute/term.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import {
	baseField,
	expr,
	floatBatches,
	floatPowerExpr,
	type FloatFeature,
	type FloatPower,
	type GuardedFeature,
	guardedBatches,
	leastNormal,
	leastPositive,
	type PowerFeature,
	powerBatches,
	powerPrecondition,
	powerEvaluator
} from "#test/pg/compute/power.fixtures.ts"
import { constantEnv, evaluate } from "#test/support/oracle/evaluate/catalog.ts"
import {
	caseChunk,
	compareAnswers,
	type EvalCase,
	parseAnswer,
	runCases
} from "#test/support/pg/compute/support.ts"
import { edges } from "#test/support/power-pairs.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import {
	baseParams,
	lowerWith,
	plainRender,
	renderSql,
	spelledExpr,
	testPg,
	v
} from "#test/support/unit/compute/support.ts"

/** A value agreed, a power refused at compilation, one underflowing to zero, and either side of exp(6000). */
const powerSituations = [
	"value agreement",
	"refused at compilation",
	"underflow to zero",
	"next to exp(6000), admitted",
	"next to exp(6000), refused"
] as const satisfies ReadonlyArray<Reached<PowerFeature>>

/**
 * Numeric power against PostgreSQL 19 agrees on the value, display scale and failure of every generated power.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/power.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept case, its floor, its steered phase and its rotating stream
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: every case runs the edges (power-pairs.ts edges), 0^1 among them, a value
 *   agreed and one zero, and 10^131072, refused, and its space is aimed (power.fixtures.ts powerBatches), a case whose
 *   turn aims at a side of exp(6000) a drawn batch beside a pair one percent on that side, so it reaches it by
 *   construction, and the runner's turns aim a window's cases at distinct pending situations (the toolchain's
 *   features.ts Turns), so none is pending after as many steered cases as there are situations. Its kill's witness is
 *   its kept case, which replays before any stream
 */
export const numericPowerAgainstPostgreSQL19AgreesOnTheValueDisplayScaleAndFailureOfEveryGeneratedPower =
	property.explore(powerBatches, {
		needs: { evaluator: Substrate.rolledBack(powerEvaluator) },
		situations: powerSituations,
		check:
			({ evaluator }, c: Case<PowerFeature>) =>
			(batch) =>
				Effect.scoped(
					Effect.flatMap(evaluator, ({ session: db, value: s }) =>
						Effect.gen(function* () {
							let refused = 0
							const cases: Array<EvalCase> = []
							const pairs = [
								...Arr.map([...edges, ...batch.ordinary], (pair) => ({ pair, near: false })),
								...Arr.map(batch.near, (pair) => ({ pair, near: true }))
							]
							for (const [ord, { pair, near }] of pairs.entries()) {
								yield* Effect.yieldNow
								const [a, b] = pair
								const base = Numeric.of(a)
								const field = baseField(base)
								if (field === undefined) {
									continue
								}
								const lowered = lowerWith(
									"query",
									expr,
									{
										a: { kind: "literal", field, value: base },
										b: { kind: "bare", value: Numeric.of(b) }
									},
									false,
									baseParams
								)
								if (!lowered.ok) {
									const reason = lowered.error.reason
									if (
										reason._tag !== "PartialOperation" ||
										!powerPrecondition(reason.precondition)
									) {
										throw new Error(`power(${a}, ${b}): ${String(lowered.error)}`)
									}
									refused++
									if (near) {
										c.note("next to exp(6000), refused")
									}
									continue
								}
								if (near) {
									c.note("next to exp(6000), admitted")
								}
								const { root } = lowered.value
								const sql = renderSql(root.expr, plainRender)
								cases.push({
									ord,
									label: `power(${a}, ${b})`,
									sql,
									valueSql: sql,
									type: root.actual,
									host: evaluate(root.expr, constantEnv)
								})
							}
							const answers = yield* runCases(db, s, cases, caseChunk)
							const result = compareAnswers(cases, answers)
							assert.deepEqual(result.mismatches.slice(0, 10), [])
							assert.equal(result.typedOnly, 0)
							if (result.values > 0) {
								c.note("value agreement")
							}
							if (refused > 0) {
								c.note("refused at compilation")
							}
							if (
								Arr.some(answers, (a) => a.kind === "value" && regex("^-?0(\\.0+)?$").test(a.text))
							) {
								c.note("underflow to zero")
							}
						})
					)
				),
		oracle: {
			kind: "postgresql",
			name: "power's value or failure, beside the reference evaluator"
		},
		budget: { floor: 1, steered: powerSituations.length },
		kept: [
			{
				token: ReplayToken(
					"test/pg/compute/power.test.ts#numericPowerAgainstPostgreSQL19AgreesOnTheValueDisplayScaleAndFailureOfEveryGeneratedPower:-:1"
				),
				reason:
					"a fractional exponent past power_var's exp(6000): power(9.5e400, 60.123456789) and power(5.5e10, 1000.123), recorded (pastExpPowers)",
				since: "2026-11-04"
			}
		],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/lower.ts",
				original:
					"return integral ? weight < numericMaxIntegerDigits : weight * Math.LN10 < powerExpLimit",
				replacement: "return weight < numericMaxIntegerDigits",
				why: "e7fd8b323's fix reverted: a power whose exponent is no integer is proved within numeric's integer digits alone, never held below power_var's exp(6000), so power(9.5e400, 60.123456789) is proved where PostgreSQL raises 22003."
			}
		]
	})

/** A guarded power refused, and one proved. */
const guardedSituations = [
	"guarded power refused",
	"guarded power proved"
] as const satisfies ReadonlyArray<Reached<GuardedFeature>>

/**
 * Numeric power against PostgreSQL 19 never proves a power over a guarded base that PostgreSQL fails at its guard's ends.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/power.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept case, its floor, its steered phase and its rotating stream
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: its space is aimed (power.fixtures.ts guardedBatches), a case whose turn
 *   aims at a refusal or a proof a drawn batch beside a power the proof refuses or proves, so it reaches it by
 *   construction, and the runner's turns aim a window's cases at distinct pending situations (the toolchain's
 *   features.ts Turns), so none is pending after as many steered cases as there are situations. Its kill's witness is
 *   its kept case, which replays before any stream, and the refusal's aim, which holds that power
 */
export const numericPowerAgainstPostgreSQL19NeverProvesAPowerOverAGuardedBaseThatPostgreSQLFailsAtItsGuardsEnds =
	property.explore(guardedBatches, {
		needs: { evaluator: Substrate.rolledBack(powerEvaluator) },
		situations: guardedSituations,
		check:
			({ evaluator }, c: Case<GuardedFeature>) =>
			(batch) =>
				Effect.scoped(
					Effect.flatMap(evaluator, ({ session: db, value: s }) =>
						Effect.gen(function* () {
							const proved = Arr.flatMap(batch, (g) => {
								const x = v("x", testPg.computedNumeric)
								const power = (base: ScalarTerm) => computeCore.power(base, Numeric.of(g.exponent))
								const zero = Numeric.of("0")
								const guard = g.guard
								const term =
									guard.kind === "positive"
										? computeCore.when(
												computeCore.positive(x),
												(y: ScalarTerm) =>
													computeCore.when(
														computeCore.within(y, zero, Numeric.of(guard.high)),
														power,
														zero
													),
												zero
											)
										: computeCore.when(
												computeCore.within(x, Numeric.of(guard.low), Numeric.of(guard.high)),
												power,
												zero
											)
								const lowered = lowerWith(
									"query",
									spelledExpr(term.expr),
									{ x: { kind: "column", type: testPg.computedNumeric.scalar } },
									false,
									baseParams
								)
								if (!lowered.ok) {
									const reason = lowered.error.reason
									assert.ok(
										reason._tag === "PartialOperation" && powerPrecondition(reason.precondition),
										`${Formatter.format(g)}: ${String(lowered.error)}`
									)
									c.note("guarded power refused")
									return []
								}
								c.note("guarded power proved")
								const ends = [guard.kind === "positive" ? leastPositive : guard.low, guard.high]
								return Arr.map(ends, (end) => ({
									label: `power(${end}, ${g.exponent}) under ${Formatter.format(g.guard)}`,
									q: `"pg_catalog"."power"(${end}::numeric, (${g.exponent})::numeric)`
								}))
							})
							const rows = yield* db.values(
								`SELECT "${s}".try_eval(c.q, c.q) FROM jsonb_to_recordset($1::text::jsonb) AS c(ord int4, q text) ORDER BY c.ord`,
								[jsonText(Arr.map(proved, (k, ord) => ({ ord, q: k.q })))]
							)
							const failed = Arr.flatMap(proved, (k, i) => {
								const answer = parseAnswer(String(rows[i]?.[0]))
								return answer.kind === "error" ? [`${k.label}: ${answer.sqlstate}`] : []
							})
							assert.deepEqual(failed, [])
						})
					)
				),
		oracle: { kind: "postgresql", name: "power's failure at the guard's ends" },
		budget: { floor: 1, steered: guardedSituations.length },
		kept: [
			{
				token: ReplayToken(
					"test/pg/compute/power.test.ts#numericPowerAgainstPostgreSQL19NeverProvesAPowerOverAGuardedBaseThatPostgreSQLFailsAtItsGuardsEnds:-:1"
				),
				reason:
					"a base above zero and within [0, 10] raised to -10: its least value 10^-16383 overflows, recorded (overflowingGuardedPowers)",
				since: "2026-11-04"
			}
		],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\treturn Math.max(rising, falling)\n",
				replacement: "\treturn rising\n",
				why: "e7fd8b323's fix reverted: a power's weight counts its largest base raised to its largest exponent alone, never its least base raised to its most negative one, so a base within (0, 10] raised to -10 is proved where its least value, 10^-16383, overflows."
			}
		]
	})

/** A float power admitted, one over a subnormal base, and a refusal where dpow underflows and where it overflows. */
const floatSituations = [
	"admitted",
	"admitted over a subnormal base",
	"refused where dpow underflows",
	"refused where dpow overflows"
] as const satisfies ReadonlyArray<Reached<FloatFeature>>

/**
 * Numeric power against PostgreSQL 19 never proves a float power over bases of every binary exponent that PostgreSQL's dpow fails.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/power.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept case, its floor, its steered phase and its rotating stream
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: its space is aimed (power.fixtures.ts floatBatches), a case whose turn aims
 *   at a situation a drawn batch beside the power that reaches it, so it reaches it by construction, and the runner's
 *   turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so none is pending
 *   after as many steered cases as there are situations. Its kill's witness is its kept case, which replays before any
 *   stream, and the underflow's aim, which holds its second power
 */
export const numericPowerAgainstPostgreSQL19NeverProvesAFloatPowerOverBasesOfEveryBinaryExponentThatPostgreSQLsDpowFails =
	property.explore(floatBatches, {
		needs: { evaluator: Substrate.rolledBack(powerEvaluator) },
		situations: floatSituations,
		check:
			({ evaluator }, c: Case<FloatFeature>) =>
			(batch) =>
				Effect.scoped(
					Effect.flatMap(evaluator, ({ session: db, value: s }) =>
						Effect.gen(function* () {
							const expr = floatPowerExpr

							const runs: Array<{
								readonly pair: FloatPower
								readonly admitted: boolean
								readonly q: string
							}> = []
							for (const pair of batch) {
								yield* Effect.yieldNow
								const lowered = lowerWith(
									"query",
									expr,
									{
										a: { kind: "literal", field: testPg.double, value: pair.base },
										b: { kind: "literal", field: testPg.double, value: pair.exponent }
									},
									false,
									baseParams
								)
								if (lowered.ok) {
									runs.push({
										pair,
										admitted: true,
										q: renderSql(lowered.value.root.expr, plainRender)
									})
									continue
								}
								const reason = lowered.error.reason
								assert.ok(
									reason._tag === "PartialOperation" && powerPrecondition(reason.precondition),
									`${Formatter.format(pair)}: ${String(lowered.error)}`
								)
								runs.push({
									pair,
									admitted: false,
									q: `"pg_catalog"."power"('${pair.base}'::float8, '${pair.exponent}'::float8)`
								})
							}
							const rows = yield* db.values(
								`SELECT "${s}".try_eval(c.q, c.q) FROM jsonb_to_recordset($1::text::jsonb) AS c(ord int4, q text) ORDER BY c.ord`,
								[jsonText(Arr.map(runs, (k, ord) => ({ ord, q: k.q })))]
							)
							const failed = Arr.flatMap(runs, (k, i) => {
								const answer = parseAnswer(String(rows[i]?.[0]))
								const { base, exponent } = k.pair
								if (k.admitted) {
									if (answer.kind === "error") {
										return [`power(${base}, ${exponent}): ${answer.sqlstate}`]
									}
									c.note("admitted")
									if (base > 0 && base < leastNormal) {
										c.note("admitted over a subnormal base")
									}
									return []
								}
								if (answer.kind === "error" && answer.sqlstate === "22003") {
									c.note(
										Math.log2(base) * exponent < 0
											? "refused where dpow underflows"
											: "refused where dpow overflows"
									)
								}
								return []
							})
							assert.deepEqual(failed, [])
						})
					)
				),
		oracle: {
			kind: "postgresql",
			name: "dpow's 22003 on a zero result of a nonzero base or an infinite one (float.c)"
		},
		budget: { floor: 1, steered: floatSituations.length },
		kept: [
			{
				token: ReplayToken(
					"test/pg/compute/power.test.ts#numericPowerAgainstPostgreSQL19NeverProvesAFloatPowerOverBasesOfEveryBinaryExponentThatPostgreSQLsDpowFails:-:1"
				),
				reason:
					"power(1.6466997816706438e-110, 9.5) and power(1.6466997816706438e-110, 527076835) underflow to zero, recorded (underflowingFloatPowers)",
				since: "2026-11-07"
			}
		],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/lower.ts",
				original: "Math.max(Math.abs(log2Magnitude(bLow)), Math.abs(log2Magnitude(bHigh)))",
				replacement: "Math.max(log2Magnitude(bLow), log2Magnitude(bHigh))",
				why: "73360caa6's catch again: a float power's reach reads each base's binary exponent with its sign, so a base below 1 never counts toward the underflow, and power(1.6466997816706438e-110, 9.5) is proved where dpow raises 22003 on its zero result."
			}
		]
	})
