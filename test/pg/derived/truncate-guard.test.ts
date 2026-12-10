/**
 * Every table a law or an upkeep reads refuses a TRUNCATE, whoever runs it (physical/ddl/immutable.ts
 * addTruncateGuards): every relation's table, closed or mutable, and every stored relation's. PostgreSQL fires no row or
 * statement trigger of an INSERT, UPDATE or DELETE on a TRUNCATE, so a rule's capture, a row probe and a stored
 * relation's upkeep never see one: a migration's data step, run as the owner, who holds TRUNCATE, that truncated a
 * holder committed its stored relations' rows of it standing, and one that truncated a stored relation's table left its
 * reads empty. A data step's bracket lifts a closed relation's row guard alone (GuardLift `dataStep`), so it empties a table by
 * DELETE, which is captured and judged.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	caseGen,
	type TruncateFeature,
	truncateRun
} from "#test/pg/derived/delta-upkeep.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Every table a law or an upkeep reads refuses a TRUNCATE, whoever runs it, a migration's data step as the owner
 * included (physical/ddl/immutable.ts addTruncateGuards): a TRUNCATE fires no capture, row probe or upkeep, so a
 * holder's TRUNCATE in a data step left its stored relations' rows of it standing and committed, and a stored
 * relation's left its reads empty. At main an open holder carried no guard and a closed holder's TRUNCATE guard was
 * lifted by the data step's bracket, so every TRUNCATE ran.
 *
 * The box is caseGen's, unsteered: the case's inserts committed, then a TRUNCATE of each holder, open or closed, and of each
 * stored relation, each in a data step's bracket. The oracle is PostgreSQL's: each refused 42501 naming its table, and
 * each table's rows as they stood.
 */
export const everyTableALawOrAnUpkeepReadsRefusesATruncateADataStepIncluded = property.explore(
	caseGen,
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"an open holder's TRUNCATE refused",
			"a closed holder's TRUNCATE refused",
			"a stored relation's TRUNCATE refused"
		] satisfies ReadonlyArray<Reached<TruncateFeature>>,
		check:
			({ substrate }, c: Case<TruncateFeature>) =>
			(value) =>
				truncateRun(value, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "each TRUNCATE refused 42501 naming its table, its rows as they stood"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/derived/truncate-guard.test.ts#everyTableALawOrAnUpkeepReadsRefusesATruncateADataStepIncluded:7.0:1.0.0.0.0.1.0.0.0.0.0.1.1.1.0.0.0.0"
				),
				reason:
					"closed holders, one visit inserted: the data step's bracket lifted the closed holders' TRUNCATE guard with their row guard, and its TRUNCATE of Visit succeeded, every stored relation over it keeping the visit's rows (red at main 4c48eec8, lane NC-DATASTEP)",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/install/compile.ts",
				original: "\t\taddTruncateGuards(b)\n",
				replacement: "",
				why: "No table refuses a TRUNCATE but a closed one's, which a data step lifts: an open holder's TRUNCATE in a data step commits, its stored relations' rows of it standing."
			},
			{
				file: "packages/engine/src/physical/ddl/immutable.ts",
				original: '\tdataStep: ["rows"],',
				replacement: '\tdataStep: ["rows", "truncate"],',
				why: "A data step lifts every TRUNCATE guard with the row guards: its TRUNCATE of a holder commits, past every law and stored relation over it."
			},
			{
				file: "packages/engine/src/physical/ddl/immutable.ts",
				original: '\t"storedTable",\n',
				replacement: "",
				why: "A stored relation's table carries no TRUNCATE guard: a data step empties it and every read of it answers none while its definition holds rows."
			},
			{
				file: "packages/engine/src/physical/ddl/immutable.ts",
				original: '\t"ruleLog",\n\t"ruleRows"\n',
				replacement: "",
				why: "The rule judge's log and rows carry no TRUNCATE guard: a data step's TRUNCATE of the log drops the rows its captures logged before the judge reads them at COMMIT; the installed-catalog checker finds the guard missing."
			}
		]
	}
)
