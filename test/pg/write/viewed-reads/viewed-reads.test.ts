/**
 * A member a stratum reads through a role's view after a statement of its own writes what the view reads is read as
 * the stratum found it, on PostgreSQL 19: a statement that would read the member inline after that write, the view's
 * stored relation changed, reads it from a carrier its stratum's first statement fills instead (write/schedule/plan.ts
 * changedBefore, inlineSteps), as one reading the stored relation itself is.
 *
 * Schema: Fruit(id, size) and two sheets, Crate(id) and Tray(id); all mutable, each under the unit of its id. Role
 * writer, in a login of its own, holds Fruit whole, the sheets, and Ripe, a query entry of the fruits of size above 0,
 * its view reading Fruit; it inserts into the sheets and writes Fruit. Stored: fruits 1 of size 4, 2 of 3, 3 of 0.
 *
 * The box, exhausted: one stratum deleting fruits 2 and 3 and putting 1 resized 0 and 4 afresh of size 6, each given as
 * an array, so its statements run one after another, admitting nothing, and fill no carrier for them; beside the
 * insertion into a sheet of each fruit a relation parameter picks, 1 to 4, that reads as ripe through Ripe or Fruit
 * itself filtered alike: into Tray, whose statement runs after Fruit's, or Crate, whose runs before them, a stratum
 * ordering the actions no key orders by relation (write/frontend/schedule.ts canonicalActionOrder). Each case installs
 * the schema, stores the fruits through the role and applies its ChangeSet once.
 *
 * Property, per case: the call is accepted; the sheet holds the fruits ripe before the call, 1 and 2; and Fruit holds 1
 * of size 0 and 4 of size 6. Oracle: specification, every action of a stratum reads the state before it
 * (docs/reads-and-writes.md "Strata"). Kill: a read taken for its name alone, not the stored relations a role's view
 * reads, so Tray read through Ripe inline after the writes of Fruit holds fruit 4 alone.
 *
 * Features: each reader and each place of the sheet.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runViewed,
	viewedGen,
	viewedSituations
} from "#test/pg/write/viewed-reads/viewed-reads.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A member read through a role's view after a write of what the view reads is read as its stratum found it. */
export const aMemberReadThroughARolesViewAfterAWriteOfWhatTheViewReadsIsReadAsItsStratumFoundIt =
	property.exhaust(finite(viewedGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: viewedSituations satisfies ReadonlyArray<
			Reached<(typeof viewedSituations)[number]>
		>,
		check:
			({ substrate }, k: Case<(typeof viewedSituations)[number]>) =>
			(c) =>
				Effect.provideServiceEffect(
					Effect.sync(() => {
						k.note(c.reader)
						k.note(c.sheet)
					}).pipe(Effect.andThen(runViewed(c))),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "every action of a stratum reads the state before it: the sheet the fruits ripe before the call, Fruit as the writes leave it"
		},
		box: "fruits deleted and put as arrays beside a sheet of the picked fruits ripe through the role's view or Fruit itself, whose statement runs after the writes of Fruit or before them",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					"\t\treads.some((r) => [r, ...storedReads(frontend.schema.world, r)].some((s) => written.has(s)))\n",
				replacement: "\t\treads.some((r) => written.has(r))\n",
				why: "A read taken for its name alone, not the stored relations a role's view reads: Tray read through Ripe is read inline after the deletion and the put of Fruit, fruit 4 alone."
			}
		]
	})
