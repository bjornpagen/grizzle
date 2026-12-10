/**
 * The scalar catalogue against PostgreSQL 19: every operation grizzle admits over the gate types (smallint, integer,
 * bigint, numeric, double precision, real and money), and each admitted cast between them, at operands drawn at every
 * boundary the operation turns on and spelled as PostgreSQL may store them (a display scale past the least, a float
 * zero's sign).
 *
 * A case is one catalogue entry (an operation at a carrier, a cast from one, numeric's width_bucket, or lcm over
 * fractional numerics) with operands of its own carrier, so a failure names its entry and shrinking it runs that entry
 * alone. Each witness case is aimed at an entry no witness has reached, so every entry runs on every run.
 *
 * - Each admitted case's SQL, as a query lowers it, runs in PostgreSQL, and its result type and value are the host
 *   evaluator's, or the host declines it by design; the reference evaluator (test/support/oracle/evaluate/catalog.ts)
 *   states the same.
 * - A case refused at compilation is refused for a precondition the operands' values justify.
 *
 * Oracle: PostgreSQL itself, each operation's value and type, beside the host and the reference evaluators.
 *
 * Features: each entry agreeing on a value, or declined by the host by design; each entry at each boundary class of its
 * carrier and read through each spelling; and lcm past its operands' digits.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { oneOf, steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	buildCases,
	catalogue,
	type CatalogueFeature,
	justified,
	labelOf,
	lcmPastOperandDigits,
	reached,
	situations,
	catalogueEvaluator
} from "#test/pg/compute/catalogue.fixtures.ts"
import {
	caseChunk,
	compareAnswers,
	type PgAnswer,
	runCases
} from "#test/support/pg/compute/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The scalar catalogue against PostgreSQL 19 agrees with PostgreSQL on the result type and value of every operation at every boundary, and refuses only what the values justify.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/catalogue.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: its space is aimed (catalogue.fixtures.ts catalogue's aims), a case whose
 *   turn aims at a situation a case of its entry, which reads every boundary class of its carrier at every operand
 *   position, -0 among a float's, so it reaches every situation of the entry; one at a numeric's padded spelling a case
 *   whose every boundary class is padded; and fractional lcm's, which holds 0.3 and 0.7, whose lcm 2.1 is past their
 *   integer digits. The runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts
 *   Turns), so none is pending after as many steered cases as there are situations. Each kill's witness is its entry's
 *   case: every float entry's pairs of classes, the least magnitude's negative times the least among them, which the
 *   exact path rounds to +0; and the padded aim of numeric division, a quotient of padded operands at its padding's
 *   scale
 */
export const theComputeCatalogueAgainstPostgreSQL19AgreesWithPostgreSQLOnTheResultTypeAndValueOfEveryOperationAtEveryBoundaryAndRefusesOnlyWhatTheValuesJustify =
	property.explore(
		steeredAtList(
			oneOf(Arr.map(catalogue, (e) => e.gen)),
			Arr.flatMap(catalogue, (e) => e.aims)
		),
		{
			needs: { evaluator: Substrate.rolledBack(catalogueEvaluator) },
			situations: situations satisfies ReadonlyArray<Reached<CatalogueFeature>>,
			check:
				({ evaluator }, c: Case<CatalogueFeature>) =>
				(k) =>
					evaluator.pipe(
						Effect.flatMap(({ session: db, value: s }) =>
							Effect.gen(function* () {
								const label = labelOf(k)
								const all = buildCases(k)
								const unjustified = Arr.flatMap(all, (r) =>
									r.built.kind === "refused" && !justified(r.built.precondition, r.read)
										? [
												`${r.built.label} refused for ${r.built.precondition} at ${Arr.join(
													Arr.map(r.read, (o) => Formatter.format(o.value)),
													", "
												)}`
											]
										: []
								)
								assert.deepEqual(unjustified.slice(0, 10), [])
								const ran = Arr.flatMap(all, (r) => (r.built.kind === "case" ? [r] : []))
								const cases = Arr.flatMap(ran, (r) =>
									r.built.kind === "case" ? [r.built.evalCase] : []
								)
								const answers: ReadonlyArray<PgAnswer> = yield* runCases(db, s, cases, caseChunk)
								assert.equal(answers.length, cases.length)
								const result = compareAnswers(cases, answers)
								assert.deepEqual(result.mismatches.slice(0, 10), [])
								assert.equal(result.typedOnly, 0)
								const agreed = new Map(
									Arr.map(ran, (r, i) => [r, result.agreed[i] === true] as const)
								)
								if (result.declined > 0) {
									c.note(`${label} declined by the host`)
								}
								c.noteAll(reached(all, agreed))
								if (Arr.some(ran, (r) => lcmPastOperandDigits(r, agreed.get(r) === true))) {
									c.note("lcm/numeric past its operands' integer digits")
								}
							})
						),
						Effect.scoped
					),
			oracle: {
				kind: "postgresql",
				name: "each operation's value and type, beside the host and the reference evaluators"
			},
			budget: { floor: 1, steered: situations.length },
			kept: [
				{
					token: ReplayToken(
						"test/pg/compute/catalogue.test.ts#theComputeCatalogueAgainstPostgreSQL19AgreesWithPostgreSQLOnTheResultTypeAndValueOfEveryOperationAtEveryBoundaryAndRefusesOnlyWhatTheValuesJustify:1fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003fffffffffffffffffffe0000000000000000000000000000000000000000.af:1.0.0.0.0"
					),
					reason:
						"an exact add over float8 boundaries, whose float sum's interval premise stated the exact sum's bounds, false of the float IEEE 754 rounded it to (2^63, 9223372036854776000): scalar/compute/native.ts ieeeBounds widened an IEEE 754 result's bounds for overflow and underflow alone, never for ordinary rounding, which the reference's premise check (oracle/evaluate/premises.ts, neon-r2 h-oracle-core#3) found (steered seed 0xe79442b2, case 174)",
					since: "2026-12-09"
				}
			],
			kills: [
				{
					file: "packages/engine/src/scalar/compute/native.ts",
					original:
						'\treturn rounded === undefined ? e : { kind: "at", value: rounded, open: false }',
					replacement: "\treturn e",
					why: "An IEEE 754 result's ends are its exact result's again, never rounded, so an interval premise over a float sum can exclude the float the sum rounds to; the reference's premise check refuses the kept exact add over float8 boundaries."
				},
				{
					file: "packages/engine/src/lower/conservative/expr/total.ts",
					original:
						"\t\troundToFloat(v, carrier, signedZeroOf(v, carrier, floatLit(0, carrier)))\n",
					replacement: "\t\troundToFloat(v, carrier, floatLit(0, carrier))\n",
					why: "The exact path rounds a negative value below half the least subnormal to +0: the least magnitude's negative times the least, or over 2.5, is 0 in the SQL where the host's IEEE 754 arithmetic gives -0."
				},
				{
					file: "packages/engine/src/lower/conservative/expr/ops.ts",
					original: '\t\t\treturn args.map((a) => call("trim_scale", [a]))',
					replacement: "\t\t\treturn args",
					why: "A reading of a numeric's display scale takes its operands at the scale they are spelled at: numeric_div of an operand padded past its least scale computes its quotient at the padding's scale, where the host reads the value's least, and the two quotients differ. A numeric's display scale is then part of a value grizzle computes, and its equality no identity (ir/scalar.ts equalityIsIdentityOf)."
				}
			]
		}
	)
