/**
 * Every grizzle migrate ends with its installation's tables and indexes that pg_class counts empty stated of unknown
 * size (adapter/migrate/statistics.ts countedEmpty, sizesUnknown), so a keyed read PostgreSQL 19 plans with no plan advice
 * probes its key, whatever a VACUUM during a load counted.
 *
 * A VACUUM that meets a load still open counts none of its rows, and every later VACUUM that scans part of the table
 * keeps that density of 0 (vacuum.c vac_estimate_reltuples): counted empty, every index path of a keyed read costs a
 * row, and PostgreSQL keeps the index made last, a filter over every row its prefix holds. Stated unknown (reltuples
 * -1), the planner sizes the table by its pages, and the key wins.
 *
 * Property, over counted-empty.fixtures.ts's Answer, keyed by (sitting, item) with a second key (item, n) made after
 * it, holding 40,000 rows, and Unused, holding none: stood counted empty (test/support/advice.ts countedAt), the generic
 * plan of the keyed read takes the second key's index and filters; after migrate runs again over the same directory,
 * applying nothing, it probes the primary key and filters nothing, and the table is counted -1; analyzed by hand
 * instead, migrate keeps the count ANALYZE measured; and after `grizzle analyze` (adapter/migrate/statistics.ts
 * analyzeTargets) over the table counted empty, it is counted its 40,000 rows and the read probes the key. Unused stays
 * -1 throughout, never counted 0, and no table or index of the installation, its ledger's keys among them, is left
 * counted 0 (an index records no dependency on its namespace, so a read by the namespace's members alone missed them).
 *
 * Oracle: PostgreSQL 19's own generic plan of the read (EXPLAIN (GENERIC_PLAN)) and pg_class. Features: each standing.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { sizedAgain, type Standing, standings } from "#test/pg/migrate/counted-empty.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** Each standing, drawn. */
const standingGen: Gen<Standing> = (s) => s.draw(element(standings))

/** A keyed read probes its key after migrate, whatever a VACUUM during a load counted its table. */
export const aKeyedReadProbesItsKeyAfterMigrateWhateverAVacuumDuringALoadCountedItsTable =
	property.exhaust(finite(standingGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: standings satisfies ReadonlyArray<Reached<Standing>>,
		check:
			({ substrate }, c: Case<Standing>) =>
			(standing) =>
				Effect.gen(function* () {
					c.note(standing)
					yield* sizedAgain(standing)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's generic plan of the keyed read with no plan advice, and pg_class's count of each table"
		},
		box: "Answer keyed by (sitting, item), a second key (item, n) made after it, 40,000 rows, counted empty or analyzed, then migrated again or analyzed by grizzle analyze; Unused, no row",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/statistics.ts",
				original:
					'\t\t\t\tC.catalogCore(\n\t\t\t\t\t[i.col("indexrelid")],\n\t\t\t\t\t[C.join(t.item, i.item, C.eq(i.col("indrelid"), t.col("oid")))],\n\t\t\t\t\t[]\n\t\t\t\t)\n',
				replacement: "",
				why: "The installation's relations are read by their namespaces' members alone, which hold no index: every index, the ledger's keys among them, stays counted 0 after migrate."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "\t\tyield* sizesUnknown(session, p.checked.schema, p.checked.snapshot.levels)\n",
				replacement: "",
				why: "Migrate leaves a table counted empty as the VACUUM counted it: the keyed read ties every index path at a row and keeps the second key's index, made last, filtering the item's 2,000 sittings."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/statistics.ts",
				original:
					'\t\t\t\t{\n\t\t\t\t\tstage: analyzeStage,\n\t\t\t\t\tstatement: oneShotStatement(emitCatalog({ kind: "analyze", table }), [])\n\t\t\t\t},\n',
				replacement: "",
				why: "grizzle analyze ANALYZEs no table: Answer stays as the VACUUM counted it, stated unknown by its restatement, never its 40,000 rows."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/statistics.ts",
				original:
					"{ stage: analyzeStage, statement: oneShotStatement(restatedOf.sql, [textParam(oid)]) }",
				replacement:
					'{ stage: analyzeStage, statement: oneShotStatement(emitCatalog({ kind: "analyze", table }), []) }',
				why: "grizzle analyze leaves Unused as its ANALYZE counted it, 0 over no row, where it stood of unknown size."
			}
		]
	})
