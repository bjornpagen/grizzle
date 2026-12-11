/**
 * The type oracle (test/support/oracle/verify/types.ts) judges each part of a statement of tagged parts as lowered,
 * before its executable form casts its columns to texts, and not only through the rows the differential compares: over
 * the optimizer's population (gen/case.ts optimizerGenConfig), every optimized program's parts pass as lowered, and an
 * attachment's part whose outermost core's first output column is planted another type is reported at that part, and
 * only there. The plant casts the column through text to PostgreSQL's `name`, which no heading claims and which spells
 * a short value as its text does, so the differential's text comparison would not tell the part from the one lowered.
 *
 * Oracle: the type oracle (test/support/oracle/verify/types.ts) over each part as lowered.
 *
 * Features: an attachment's part planted, and each part passed.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import { typedPlants } from "#test/pg/oracle/optimized/support.ts"
import {
	type PlantFeature,
	plantsOf,
	typePlantSpace
} from "#test/pg/oracle/optimized/type-plant.fixtures.ts"
import { oracleProperty, PropertyFailed } from "#test/support/oracle/runner.ts"

const plantSituations = ["a part planted"] as const satisfies ReadonlyArray<Reached<PlantFeature>>

/** Every part as lowered passes the type oracle, and an attachment's part planted another column type is reported there alone. */
export const typePlant = oracleProperty(
	typePlantSpace,
	{
		situations: plantSituations,
		perturb: "none",
		oracle: {
			kind: "specification",
			name: "the type oracle (test/support/oracle/verify/types.ts) over each part as lowered"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/type-plant.test.ts#typePlant:-:3.0.6.0.b.1.1.1.0.1.4.1.2.3.3.2.1.7.u.0.0.0.1.1.5.6.1.4.3.3.d.0.2.q.2.0.0.2.1.5.2.1.2.j.h.0.0.3.0.6.4.3.3.0.9.2.b.1.c.0.e.3.7.1.0.0.0.9.0.e.1.3.1.1.3.7.1.a.3.7.3.e.3.1.2.3.e.0.d.1.4.1.8.2.8.3.3.2.6.0.0.9.0.5.3.a.2.2.3.4.3.e.2.0.0.e.2.2.4.2.f.1.8.1.1.2.2.3.8.2.a.2.3.2.6.7.2.6.3.b.1.f.3.c.1.6.3.6.2.3.1.2.3.e.3.c.0.9.1.d.2.2.2.3.3.7.3.e.2.1.1.2.7.2.f.3.6.1.c.2.a.2.6.0.8.0.2.2.1.2.3.a.2.a.0.0.0.f.2.d.2.6.0.2.2.9.2.3.3.6.0.8.3.b.0.e.2.3.0.0.0.2.4.0.e.1.d.1.4.0.f.3.3.1.1.0.7.2.1.1.1.1.c.2.0.4.0.5.e.0.5.6.7.3.1.4.9.3.9.0.6.0.4.5.a.3.6.6.f.0.0.6.9.6.9.2.9.4.e.0.4.2.4.3.4.6.2.2.4.4.3.3.9.7.3.1.1.0.4.3.1.1.3.0.1.1.2.4.1.2.f.7.0.0.0.7.2.0.1.0.0.c.0.4.1.1.0.f.1.0.5.1.0.1.3.0.6.0.1.0.f.0.3.9.1.1.1.1.0.e.0.1.2.0.1.1.1.0.2.2.4.5.3.1.1.0.2.3.7.0.0.1.2.2.0.0.1.2.4.1.1.0.8.1.2.0.3.1.0.8.5.0.2.7.3.a.0.9.2.e.2.7.2.2.1.3.2.a.2.8.4.9.1.0.6.0.4.4.2.7.1.2.1.1.6.d.1.6.1.a.0.0.4.a.3.2.0.b.1.0.2.3.4.3.0.6.6.a.1.7.5.8.2.4.5.4.0.7.6.9.1.6.7.8.0.1.7.5.2.9.4.1.3.4.0.0.0.0.0.1.0.b.3.2.1.6.0.7.9.2.3.4.d.3.8.3.8.3.4.0.3.0.1.3.0.1.9.7.6.1.0.1.9.7.d.2.1.4.a.0.7.0.6.1.9.1.c.1.1.3.3.1.5.0.5.0.0.0.3.0.7.d.1.1.3.r.3.4.1.2.0.1.0.2.3.0.0.1.0.2.1.7.1.1.0.7.1.7.1.1.0.0.0.0.0.0.2.1.1.c.1.1.0.3.0.0.0.0.8.1.0.3.2.1.1.2.5.0.5.1.1.0.3.0.2.2.1.1.1.0.d.3.7.0.1.1.0.6.0.3.2.0.2.0.7.1.6.0.0.2.0.9tv.k6l.wto.jes.hxr.8l8.66x.6p.5.2.3.1.1.2.1.2.3.3.1.1.2.0.0.3.1.1.2.3.2.3.3.0.0.1.2.0.0.0.0.0.1.1.2.0.0.0.2.1.1.0.0.0.1.1.0.1.0.1.0.0.0.0.1.1.0.c.fo"
				),
				reason:
					"lane ATTACH-DISTINCT's gate, seed 0x931c60eb case 55, before #formedAttachment: an attachment whose child nothing proves unique per parent, its part's rows the attachment's set (a SELECT DISTINCT) under its ORDER BY, the statement refining an output by a cast (a name column), so PostgreSQL refused the part, 42P10, for SELECT DISTINCT, ORDER BY expressions must appear in select list; such a part is now formed apart and ordered as it is read",
				since: "2026-12-11"
			}
		],
		/**
		 * Its budget:
		 *
		 * @limitKind derived
		 * @owner test/pg/oracle/optimized/type-plant.test.ts typePlant
		 * @unit cases: the floor stream's, and the steered phase's most
		 * @scope one search of this property in one run, on any run seed: its kept case, its floor and its steered phase
		 * @derivation floor 1, as it stood, which no claim reads; steered, one case per situation: its one situation is
		 *   aimed at an attachment's part to plant (type-plant.fixtures.ts typePlantSpace, attachedGen), where it was 150
		 *   and the situation reached after 96 steered cases
		 */
		budget: { floor: 1, steered: plantSituations.length },
		kills: [
			{
				file: "packages/engine/src/lower/shapes/index.ts",
				original: "\t\tif (attach.order === undefined || !deduplicates(built.rows)) {\n",
				replacement: "\t\tif (true) {\n",
				why: "An ordered attachment part whose rows its set deduplicates states its ORDER BY beside its DISTINCT: a refined output's cast leaves the ORDER BY reading no target, 42P10 on the kept case."
			}
		],
		show: Formatter.format,
		check: (k: Case<PlantFeature>) => (queryCase) =>
			Effect.gen(function* () {
				const typed = yield* typedPlants(queryCase, plantsOf).pipe(
					Effect.mapError(
						(e) => new PropertyFailed({ report: `${e.stage} failed on ${e.side}: ${e.message}` })
					)
				)
				assert.deepEqual(typed.clean, [], "every part as lowered is of its heading's types")
				for (const plant of typed.planted) {
					assert.ok(plant.problems.length > 0, `${plant.where}: the planted column reported`)
					assert.deepEqual(
						Arr.filter(plant.problems, (line) => !Str.startsWith(`${plant.where} column `)(line)),
						[],
						`${plant.where}: every problem at the planted part`
					)
				}
				k.note(typed.planted.length > 0 ? "a part planted" : "no attachment's part to plant")
			})
	},
	property.explore
)
