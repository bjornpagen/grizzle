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
import { type Case, ReplayToken, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import { typedPlants } from "#test/pg/oracle/optimized/support.ts"
import { type PlantFeature, plantsOf } from "#test/pg/oracle/optimized/type-plant.fixtures.ts"
import { optimizerGenConfig, queryCaseGen } from "#test/support/oracle/gen/case.ts"
import { namedPlacement, oracleProperty, PropertyFailed } from "#test/support/oracle/runner.ts"

/** Every part as lowered passes the type oracle, and an attachment's part planted another column type is reported there alone. */
export const typePlant = oracleProperty(
	queryCaseGen(optimizerGenConfig),
	{
		situations: ["a part planted"] satisfies ReadonlyArray<Reached<PlantFeature>>,
		perturb: "none",
		oracle: {
			kind: "specification",
			name: "the type oracle (test/support/oracle/verify/types.ts) over each part as lowered"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/type-plant.test.ts#typePlant:-:~p1.0.2.0.1.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.6.a.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.6.5.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1/s"
				),
				reason:
					"the ir/decimal.ts kill's witness, shrunk from its steered case 11 (seed 0x610e6f62): a case whose facts hold a numeric of a fraction, which a parse that leaves the point unread refuses as the space draws it, where the kill's witness was a floor or steered case its draw fixed",
				since: "2026-12-01"
			}
		],
		/**
		 * Its budget: runs 1, the rotating stream's exploration as it stood, which no claim reads; the kill's witness is the
		 * kept case, every run's, where it was the floor's case 4. The steered phase's cap:
		 *
		 * @limitKind provisional
		 * @owner test/pg/oracle/optimized/type-plant.test.ts typePlant
		 * @unit cases of the steered phase
		 * @scope one search of this property in one run, while its one situation is pending
		 * @guards a steered phase drawn from the optimizer's population, unaimed, which without a cap would draw until some
		 *   case offered an attachment's part to plant
		 * @measure aim "a part planted" at a case built to reach it (an attachment's part of a statement of tagged parts),
		 *   then the cap is one case a situation, derived
		 * @origin its pre-conversion 150 (lane CULL-ORACLE, 2026-11-23), measured at 96 cases
		 * @recorded 2026-12-01
		 */
		budget: { floor: 1, steered: 150 },
		kills: [
			{
				file: "packages/engine/src/ir/decimal.ts",
				original: '\t\tif (text[i] === ".") {\n\t\t\ti++\n\t\t\tfracStart = i',
				replacement: '\t\tif (text[i] === ".") {\n\t\t\t{}\n\t\t\tfracStart = i',
				why: "Operator mutant (statement) at packages/engine/src/ir/decimal.ts:80 in <module>: `i++` becomes `{}`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		],
		show: Formatter.format,
		check: (k: Case<PlantFeature>) => (queryCase) =>
			Effect.gen(function* () {
				const placement = yield* namedPlacement("typeplant")
				const typed = yield* typedPlants(queryCase, { placement }, plantsOf).pipe(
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
