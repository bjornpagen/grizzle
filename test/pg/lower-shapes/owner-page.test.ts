/**
 * A page driven by one range of an owner's keys, each key tested by two reads of a projection of a stored relation, reads
 * that range in the page's order and stops at the window's end, each key's tests read at that key: never the owner's
 * whole key set derived once for the statement and scanned per key. qti-pie's Timeback filterOwnerCreatedAtAsc
 * (qti-pie 42dead0a at grizzle 7d32f05c) ran a NOT EXISTS per row of its ordered LiveOwner range over a statement-scope
 * MATERIALIZED CTE of the owner's whole key set (lower/shapes/share/keys.ts KeyAnalysis, rule 5c magic sets), each row
 * scanning it: d² a page, and the driver unable to stop at its LIMIT. An existence test's right side read once per left
 * row is a row read (keys.ts rowReading, cte-policy perLeftRow), so no key set is built for it.
 *
 * On PostgreSQL 19, 3,000 keys, every fifth the owner's, every table in each pg_class state
 * (test/support/advice.ts PgClassState), the page's first window read as the reader serves it, its plan with no advice
 * in force.
 *
 * Oracle: the window's keys, the owner's first ten no test fails; no CTE Scan in its plan; and, where the statistics
 * state the tables as they stand (analyzed, large), no sort of the page and no Seq Scan.
 *
 * Features: every table in each pg_class state.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type OwnerPageFeature,
	ownerPageTemplate,
	ownersGen,
	runOwnerPage
} from "#test/pg/lower-shapes/owner-page.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * An owner's page reads one range of the owner's keys and tests each at its key, stopping at the window's end.
 *
 * Its budget is the runner's: an exhaustive property over its five cases.
 */
export const anOwnersPageTestsEachKeyAtItsKeyAndStopsAtItsWindow = property.exhaust(
	finite(ownersGen),
	{
		needs: { stored: Substrate.rolledBack(ownerPageTemplate) },
		situations: Arr.map(
			pgClassStates,
			(s) => `with every table ${s}` as const
		) satisfies ReadonlyArray<OwnerPageFeature>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.flatMap(stored, (clone) => runOwnerPage(clone.value.installed, clone, drawn, c)),
		oracle: {
			kind: "universal",
			name: "the owner's first keys no test fails; no CTE Scan; no page sort or Seq Scan where the statistics state the tables"
		},
		box: "3,000 keys, every fifth the owner's, in each pg_class state: TIMEBACK-PERF form 2 (qti-pie 42dead0a's filterOwnerCreatedAtAsc, at grizzle 7d32f05c the owner's whole key set a MATERIALIZED CTE each key's NOT EXISTS scanned) in every state",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\tconst tested = perLeftRow(node)\n",
				replacement: '\t\tconst tested = node.kind === "Union" ? perLeftRow(node) : undefined\n',
				why: "An existence test's right side read once per left row is no row read again: the owner's whole key set is derived once for the statement, and each key's NOT EXISTS scans it."
			}
		]
	}
)
