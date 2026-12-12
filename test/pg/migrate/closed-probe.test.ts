/**
 * A closed relation's foreign keys hold no reverse index (laws/model/plan.ts ReverseProbe): no served write deletes or
 * re-keys a closed row. A data step under a lifted guard may, and PostgreSQL's RI trigger then reads the referencing
 * table once per deleted row (ri_triggers.c RI_FKey_noaction_del), each read a Seq Scan where no index leads with a
 * referencing column. So a draft's Structure builds, for each foreign key into a table its bracket lifts the guard of
 * that no standing index serves, a transient probe index over its referencing columns right after the guards lift, and
 * drops it again right before they stand, a reviewer probe where only a reviewer's statement may delete or re-key such
 * a row, which `grizzle migrate` runs only where one stands in the file (deploy/diff/diff.ts transientProbes).
 *
 * On PostgreSQL 19, over a closed Parent referenced by Loose, at k, a column no index of Loose leads, and by Held, at
 * (k, n), whose key over (k, place) the law column of k leads (closed-probe.fixtures.ts), each child 20,000 live rows,
 * analyzed, and 500 parents no row references:
 *
 * - a draft growing Note by a placeholder's field holds one reviewer probe, over Loose, built in structure and dropped
 *   in structure.constraints; a reviewer's statement at its data-step slot deleting the 500 parents reads Loose by the
 *   probe index at least once a parent, and neither Loose nor Held whole;
 * - the same draft as drafted stands as written, and the runner runs neither the probe's build nor its drop;
 * - a draft with no data step holds no reviewer probe;
 * - each migration applies, and Loose and Held hold after it exactly the indexes they held before.
 *
 * Oracle: the specification above, the scans read from PostgreSQL's own statistics of the transaction
 * (pg_stat_get_xact_numscans). Features: each case.
 */
import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { probeCases } from "#test/pg/migrate/closed-probe.dictionary.ts"
import { type ProbeCase, probeCase } from "#test/pg/migrate/closed-probe.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** A data step's deletes of closed rows read their referencing tables by a transient probe index, which the migration drops again and runs only where a reviewer's statement stands. */
export const aDataStepsDeletesOfClosedRowsReadTheirReferencingTablesByATransientProbeIndexDroppedAgain =
	property.exhaust(finite(word(probeCases)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: probeCases satisfies ReadonlyArray<Reached<ProbeCase>>,
		check:
			({ substrate }, c: Case<ProbeCase>) =>
			(probe) =>
				Effect.gen(function* () {
					c.note(probe)
					const outcome = yield* probeCase(probe)
					assert.equal(outcome.applied, "applied", "the migration applies")
					assert.deepEqual(
						outcome.after,
						outcome.before,
						"Loose and Held hold after the migration exactly the indexes they held before it"
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "docs/operations.md, data steps: a reviewer's delete of closed rows reads each referencing table by an index, built for the data steps and dropped before Structure commits; the scans read from pg_stat_get_xact_numscans"
		},
		box: "each way a draft meets a transient probe: a reviewer's statement at its data step, the draft as drafted, and a draft with no data step",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\t\tthis.push(\"structure\", probeDraft(p.runs, p.create))\n",
				replacement: "",
				why: "No probe built: the draft holds the probe's drop alone, and the reviewer's delete reads Loose whole once a parent."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\t\tthis.push(\"structure.constraints\", probeDraft(p.runs, p.drop))\n",
				replacement: "",
				why: "No probe dropped: Loose holds the probe index after the migration."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\tif (!isNonEmpty(columns) || columns.some((c) => leads.has(c))) {\n",
				replacement: "\t\t\tif (!isNonEmpty(columns)) {\n",
				why: "A probe where a standing index serves: the draft builds one over Held too, whose key the law column of k leads."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\tmarkedBy(statement, [reviewerRecheckMarker, reviewerProbeMarker])\n",
				replacement: "\tmarkedBy(statement, [reviewerRecheckMarker])\n",
				why: "A reviewer probe gated by nothing: the runner builds and drops the probe in a file as drafted, which no reviewer's statement reads."
			}
		]
	})
