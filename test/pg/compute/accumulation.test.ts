/**
 * The aggregate order arm: every sum and mean is a function of its arguments' multiset (scalar/aggregate.ts), whatever
 * the order the rows are stored and scanned in, the plan, a parallel worker's partial aggregate, a window frame or a
 * second aggregate in the same head.
 *
 * Each case draws a ledger of up to forty entries over three groups, each a double precision, a real and a money amount
 * from the classes whose IEEE sums depend on their order (gen/domain.ts edge classes: 0.1, 0.2, 0.3, ±1e20 beside 1,
 * ±DBL_MAX, subnormals, money at and a few steps from its int8 bounds), stored in the drawn order, and a perturbation:
 * the planner settings and fact copies of perturb.ts, or every plan forced parallel. The reference states each exact
 * sum once, with no order in it, and every lowering must deliver it exactly (compare.ts, canonical cells): the
 * conservative lowering of each grouped sum and mean, alone and all in one head, and the catalog's window for R41's
 * running total over double precision scores of the same classes.
 *
 * The situations are computed here from the drawn values, never by the system under test: two sequential IEEE sums of
 * a group, forward and backward, that differ; a money or double total that one of those orders overflows and the
 * exact total does not.
 *
 * Oracle: the reference evaluator's exact sums and means, which state each total once, with no order in it.
 *
 * Features: the order situations below, each computed from the drawn values, and forced parallel plans.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	accumulationCases,
	judged,
	ledgerCase,
	ledgerQueries,
	type OrderSituation,
	situationsOf
} from "#test/pg/compute/accumulation.fixtures.ts"
import { CurrentPerturbation } from "#test/support/oracle/perturb.ts"
import { conservative } from "#test/support/oracle/runner.ts"
import { OracleSeat } from "#test/support/oracle/seat.ts"
import * as Q from "#test/support/pg/catalog/queries.ts"
import {
	type Facts,
	appliedRules,
	catalogLowering,
	labOptions,
	oracleCase
} from "#test/support/pg/catalog/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Two IEEE sums and means of a group that differ by order, a money and a double total one order overflows, and forced
 * parallel plans.
 */
const situations = [
	"float sum whose IEEE orders disagree",
	"float mean whose IEEE orders disagree",
	"money sum overflowing in some order but not in total",
	"float sum overflowing in some order but not in total",
	"aggregate under forced parallel plans"
] as const satisfies ReadonlyArray<Reached<OrderSituation>>

/**
 * Every float and money sum and mean is delivered as the exact reference states it, in any order and plan, each case in
 * its own rolled-back transaction on the worker's clone (Substrate.rolledBack, OracleSeat.rolledBack).
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/accumulation.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept cases, its floor, its steered phase and its rotating stream
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: its space is aimed (accumulation.fixtures.ts accumulationCases), a case
 *   whose turn aims at a situation a drawn case whose third group or perturbation reaches it, so it reaches it by
 *   construction, and the runner's turns aim a window's cases at distinct pending situations (the toolchain's
 *   features.ts Turns), so none is pending after as many steered cases as there are situations. Its kill's witness is
 *   its kept money case, which replays before any stream and stores a 0
 */
export const deliversEveryFloatAndMoneySumAndMeanAsTheExactReferenceStatesItInAnyOrderAndPlan =
	property.explore(accumulationCases, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations,
		check:
			({ tx }, c: Case<OrderSituation>) =>
			(k) =>
				Effect.flatMap(tx, (held) =>
					Effect.provideService(
						Effect.gen(function* () {
							c.noteAll(situationsOf(k))
							const schema = yield* held.schema("accumulation")
							for (const [label, desc] of ledgerQueries) {
								yield* judged(
									label,
									ledgerCase(label, desc, k.entries),
									conservative,
									k.perturbation,
									schema
								)
							}
							const side = catalogLowering(labOptions())
							const facts: Facts = { sittings: k.sittings, prices: [], points: [] }
							yield* judged(
								"R41 running total",
								oracleCase("R41 running total", Q.running(Q.plainSelfMatch), facts),
								side,
								k.perturbation,
								schema
							)
							assert.ok(appliedRules(side.last()).includes("R41"), "R41 rewrote the running total")
						}).pipe(Effect.provideService(CurrentPerturbation, k.perturbation)),
						OracleSeat,
						OracleSeat.rolledBack(held)
					)
				),
		oracle: {
			kind: "second-implementation",
			name: "the reference evaluator's exact sums and means"
		},
		show: Formatter.format,
		budget: { floor: 1, steered: situations.length },
		kept: [
			{
				token: ReplayToken(
					"test/pg/compute/accumulation.test.ts#deliversEveryFloatAndMoneySumAndMeanAsTheExactReferenceStatesItInAnyOrderAndPlan:-:1"
				),
				reason:
					"the issue's double sum whose IEEE orders disagree, in storage order: 1.6 and 0.26666666666666666 from every side (b35c479bb)",
				since: "2026-11-04"
			},
			{
				token: ReplayToken(
					"test/pg/compute/accumulation.test.ts#deliversEveryFloatAndMoneySumAndMeanAsTheExactReferenceStatesItInAnyOrderAndPlan:-:2"
				),
				reason: "the issue's group stored in reverse, its plans forced parallel (b35c479bb)",
				since: "2026-11-04"
			},
			{
				token: ReplayToken(
					"test/pg/compute/accumulation.test.ts#deliversEveryFloatAndMoneySumAndMeanAsTheExactReferenceStatesItInAnyOrderAndPlan:-:3"
				),
				reason:
					"the issue's money at its upper bound, a cent past it and back: 92233720368547758.07, never 22003 (b35c479bb)",
				since: "2026-11-04"
			}
		],
		kills: [
			{
				file: "test/support/oracle/gen/domain.ts",
				original: "\tfloat4: canonicalOnly,\n\tfloat8: canonicalOnly,",
				replacement:
					'\tfloat4: { kind: "twins", of: (literal) => (literal.kind === "float" && literal.value === 0 ? ["-0"] : []) },\n\tfloat8: { kind: "twins", of: (literal) => (literal.kind === "float" && literal.value === 0 ? ["-0"] : []) },',
				why: "A float's 0 is respelled -0 as a twin of one value, as before c067533e8 made -0 a value of its own: the kept money case stores a 0 as -0, its second reading another fact, and its sums deliver otherwise; this property fails."
			}
		]
	})
