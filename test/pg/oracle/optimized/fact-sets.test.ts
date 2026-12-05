/**
 * A relation parameter's facts that differ in a real column's zero's sign alone, (0, 1) and (-0, 1), are two facts every
 * lowering delivers as two: counted, bounded or delivered by a region that reads them whole, the optimized lowering
 * agrees with the conservative one, which reads the parameter as its set of facts by their identity
 * (lower/conservative/input-set), and both count both facts, 2, and deliver both as the result and as a bound of 2,
 * whose own duplicate elimination forms a set of facts by their identity in both lowerings (ir/compare.ts factSet), as
 * every set boundary does.
 *
 * The region over them proves no native key, since PostgreSQL's equality holds -0 and +0 equal
 * (analysis/physical/rules.ts InputSet), but its rows are distinct facts (PhysicalProps facts), which discharges each
 * observer: placement puts no set boundary on it, and the optimized artifact records no R17.placement. One placed as a
 * DISTINCT merged the two facts into one, a count of 1, as the optimized lowering did at 59d57455f; one placed now is a
 * set of facts, which keeps both, so its certificate alone tells a boundary nothing owes from none.
 *
 * Oracle: the conservative lowering on the same installation and facts, the facts' own count, and the optimized
 * artifact's certificates, no placement among them.
 *
 * Features: each observer over each real carrier.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case as PropertyCase, ReplayToken, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order } from "effect"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import {
	deliveredRows,
	factSetCase,
	factSetCaseGen,
	type FactSetCase,
	type FactSetFeature,
	factSetSituations
} from "#test/pg/oracle/optimized/fact-sets.fixtures.ts"
import {
	agrees,
	differentialCase,
	plainDifferential,
	printDifferential
} from "#test/pg/oracle/optimized/support.ts"
import { namedPlacement, oracleProperty, PropertyFailed } from "#test/support/oracle/runner.ts"

/**
 * Rows as the set they are: each row's canonical text, sorted, so one set delivered in any order reads alike. A root
 * that orders nothing delivers its rows in whatever order its plan yields, a hash aggregate's under enable_sort = off
 * among them, and PostgreSQL's order holds -0 and +0 tied besides.
 */
const asSet = (rows: ReadonlyArray<ReadonlyArray<string>>): ReadonlyArray<string> =>
	Arr.sort(
		Arr.map(rows, (row) => canonicalTextOf(row)),
		Order.String
	)

/** Two facts of a relation parameter apart in a zero's sign alone are two rows under both lowerings, counted 2. */
export const twoFactsApartInAZerosSignAreTwoRowsUnderBothLoweringsCountedTwo = oracleProperty(
	factSetCaseGen,
	{
		situations: factSetSituations satisfies ReadonlyArray<Reached<FactSetFeature>>,
		perturb: "planner",
		oracle: {
			kind: "second-implementation",
			name: "the conservative lowering on the same installation and facts, the facts' own count, and the optimized artifact's certificates, no placement among them"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/fact-sets.test.ts#twoFactsApartInAZerosSignAreTwoRowsUnderBothLoweringsCountedTwo:-:2.0.0.0.1.0.0.0.0.0.0"
				),
				reason:
					"rotating seed 0xfcd2b402, case 8, shrunk: the result over float4 under enable_sort = off, its two facts delivered -0 first",
				since: "2026-11-24"
			}
		],
		/**
		 * Its budget:
		 *
		 * @limitKind derived
		 * @owner test/pg/oracle/optimized/fact-sets.test.ts twoFactsApartInAZerosSignAreTwoRowsUnderBothLoweringsCountedTwo
		 * @unit cases: the rotating stream's runs, and the steered phase's most
		 * @scope one search of this property in one run, on any run seed: its kept case, its floor, its steered phase and
		 *   its rotating stream
		 * @derivation runs 13, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
		 *   situation: each steered case reaches the situation its turn aims at by construction (fact-sets.fixtures.ts
		 *   factSetCaseGen, the one case of each observer over each carrier), and the runner's turns aim a window's cases at
		 *   distinct pending situations (the toolchain's features.ts Turns), so none is pending after as many steered
		 *   cases as there are situations, where it was 24 and the floor's size the lever. Each kill's witness is a
		 *   situation's case: each observer over either carrier, over which a native key alone owes a set boundary the
		 *   facts owe none, R17.placement recorded; the count over either carrier, which a fact set grouped without its
		 *   zeros' signs counts 1; the bound over either carrier, which a set boundary of SELECT DISTINCT (context.ts
		 *   factSetCore) makes one row
		 */
		budget: { floor: 4, steered: factSetSituations.length },
		kills: [
			{
				file: "packages/engine/src/analysis/physical/analyze.ts",
				original: "\t\tconst found = input.facts\n",
				replacement: "\t\tconst found = input.dependencies.proof(heading)\n",
				why: "An observer is discharged by a native key alone (analysis/physical/analyze.ts obligations), as at 59d57455f: the region over the parameter proves none, so placement puts a set boundary on it that nothing owes, R17.placement among the optimized artifact's certificates; at 59d57455f that boundary was a DISTINCT, which merged (0, 1) and (-0, 1) and counted 1."
			},
			{
				file: "packages/engine/src/ir/compare.ts",
				original: "\t\tgroupBy: [...targets.map((t) => t.expr), ...signs]\n",
				replacement: "\t\tgroupBy: targets.map((t) => t.expr)\n",
				why: "A set of facts grouped under PostgreSQL's equality alone (ir/compare.ts factSet), its zeros' signs left out: the parameter's (0, 1) and (-0, 1) are one row of the result."
			},
			{
				file: "packages/engine/src/lower/conservative/context.ts",
				original:
					"\tisNonEmpty(columns) ? factSet(columns, from, where) : distinctCore(unitTargets, from, where)\n",
				replacement:
					"\tisNonEmpty(columns) ? distinctCore(mapNonEmpty(columns, (c) => c.target), from, where) : distinctCore(unitTargets, from, where)\n",
				why: "Each set boundary that forms a set of facts (lower/conservative/context.ts factSetCore) a SELECT DISTINCT under PostgreSQL's equality, as a take's was in both lowerings before PAGE-NEGZERO-DISTINCT: the bound of 2 over the parameter's (0, 1) and (-0, 1) delivers one of them, the one its plan meets first."
			}
		],
		show: Formatter.format,
		check: (k: PropertyCase<FactSetFeature>) => (c: FactSetCase) =>
			Effect.gen(function* () {
				k.note(`${c.observer} over ${c.carrier}`)
				const placement = yield* namedPlacement("facts")
				const o = yield* differentialCase(factSetCase(c), { ...plainDifferential, placement })
				const rows = Arr.flatMap(o.conservative.statements, (s) => s.rows)
				const expected = deliveredRows(c.observer)
				const decided = canonicalTextOf(asSet(rows)) === canonicalTextOf(asSet(expected))
				if (!agrees(o) || !decided) {
					return yield* new PropertyFailed({
						report: `two facts apart in a zero's sign are not two rows under both lowerings\n${printDifferential(o)}`
					})
				}
				if (Arr.some(o.certificates, (cert) => cert.rule === "R17.placement")) {
					return yield* new PropertyFailed({
						report: `a set boundary is placed over two facts apart in a zero's sign, whose rows are distinct facts and owe none\n${printDifferential(o)}`
					})
				}
			})
	},
	property.explore
)
