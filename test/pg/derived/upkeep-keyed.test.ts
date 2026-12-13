/**
 * A package's publish keeps every stored relation over its documents at the rows of that package alone, however many
 * packages the database holds: each upkeep is keyed by the publish's delta, its package, never a read of a whole table
 * (qti-pie COLD 2026-11-29: on grizzle 26760a21 the upkeep of ledger's UnplacedCatalogReference and Servable read every
 * catalog reference and every item document of the database at each publish, through an itemDocuments CTE materialized
 * with no key). On PostgreSQL 19, over UpkeepKeyed (upkeep-keyed.fixtures.ts): pantry's documents, includes, located
 * templates, references and placed references, closed in the package's unit; Unplaced, ledger's
 * UnplacedCatalogReference, every reference of an item's documents no control reaches, read through itemDocuments; and
 * Servable, every item none of whose references is unplaced.
 *
 * Each case publishes a few packages, committed, and measures the judge's work at the next package's publish, explained
 * with ANALYZE before the judge runs, in a transaction rolled back (test/support/judge.ts judgeRun), each statement under
 * its routine's advice; then publishes many more beside them, committed, and measures the same publish again.
 *
 * Oracle: invariance, the per-write budget: each statement reads the same rows beside a few packages and beside many,
 * the rows counted by PostgreSQL over every loop of every plan node (explain.ts readWork), never a clock. The bound is
 * the package's own rows: a publish of k rows costs O(k log n), each upkeep reading its delta and probing the stored
 * relations at the delta's keys.
 *
 * The box, exhausted: one or three items a package, one or four references a document, sixteen or sixty-four packages
 * before the first measure, 256 or 1,024 before the second.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type KeyedFeature,
	keyedGen,
	runKeyed,
	upkeepKeyedTemplate
} from "#test/pg/derived/upkeep-keyed.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A package's publish reads the same rows in every upkeep however many packages stand beside it. */
export const aPackagesPublishKeepsEveryStoredRelationAtItsOwnRowsHoweverManyPackagesStand =
	property.exhaust(finite(keyedGen), {
		needs: { keyed: Substrate.fresh(upkeepKeyedTemplate) },
		situations: ["Unplaced's upkeep ran", "Servable's upkeep ran"] satisfies ReadonlyArray<
			Reached<KeyedFeature>
		>,
		check:
			({ keyed }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* keyed
					const session = yield* substrate.session({ ...ownerSession(), label: "upkeep keyed" })
					yield* runKeyed(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "universal",
			name: "invariance: each statement the judge runs at a package's publish reads the same rows beside a few packages and beside many"
		},
		box: "one or three items a package, one or four references a document, 16 or 64 packages before the first measure, 256 or 1,024 before the second",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/install/compile.ts",
				original: "\t\t\t\t\t\t? [[s, bindRoutine(s, new AdviceScope(), routineCatalog(s))] as const]\n",
				replacement:
					'\t\t\t\t\t\t? [[s, { kind: "bound" as const, routine: bindWholeRoutine(s, new AdviceScope(), routineCatalog(s), () => false) }] as const]\n',
				why: "The judge's routines are bound as a data step is, every read of a stored relation whole: each upkeep reads every package's rows of the relations it joins at each publish, its work growing with the packages beside it, the per-write cost of grizzle 26760a21's upkeeps that COLD measured."
			}
		]
	})
