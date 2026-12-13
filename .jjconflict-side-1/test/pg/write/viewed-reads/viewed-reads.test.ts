/**
 * A member a stratum reads through a role's view after a statement of its own writes what the view reads is read as
 * the stratum found it, on PostgreSQL 19: a statement that would read the member inline after that write, the view's
 * stored relation changed, reads it from a carrier its stratum's first statement fills instead (write/schedule/plan.ts
 * changedBefore, inlineSteps), as one reading the stored relation itself is. A view projecting its rows past its filter
 * is read at the key its reader binds: its definition, lowered apart from the statement reading it, may name its
 * sources as the statement names its own, and the key carried into it is renamed apart from them
 * (program/isolation/extract.ts pushedInto, Statement.apart).
 *
 * Schema: Fruit(id, size) and two sheets, Crate(id) and Tray(id); all mutable, each under the unit of its id. Role
 * writer, in a login of its own, holds Fruit whole, the sheets, Ripe, a query entry of the fruits of size above 0, and
 * RipeIds, one of their ids alone, each a view reading Fruit; it inserts into the sheets and writes Fruit. Stored:
 * fruits 1 of size 4, 2 of 3, 3 of 0.
 *
 * The box, exhausted: one stratum deleting fruits 2 and 3 and putting 1 resized 0 and 4 afresh of size 6, each given as
 * an array, so its statements run one after another, admitting nothing, and fill no carrier for them; beside the
 * insertion into a sheet of each fruit a relation parameter picks, 1 to 4, that reads as ripe through Ripe, RipeIds or
 * Fruit itself filtered alike: into Tray, whose statement runs after Fruit's, or Crate, whose runs before them, a
 * stratum ordering the actions no key orders by relation (write/frontend/schedule.ts canonicalActionOrder). Each case
 * installs the schema, stores the fruits through the role and applies its ChangeSet once.
 *
 * Property, per case: the call is accepted; the sheet holds the fruits ripe before the call, 1 and 2; and Fruit holds 1
 * of size 0 and 4 of size 6. Oracle: specification, every action of a stratum reads the state before it
 * (docs/reads-and-writes.md "Writes"). Kills: a read taken for its name alone, not the stored relations a role's view
 * reads, so Tray read through Ripe inline after the writes of Fruit holds fruit 4 alone; and the key carried into a
 * view's definition left as it is, so RipeIds's definition, naming a source as its reader names one of its own, reads
 * Fruit at no key and the call is refused.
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
		box: "fruits deleted and put as arrays beside a sheet of the picked fruits ripe through one of the role's views, Ripe or RipeIds, or Fruit itself, whose statement runs after the writes of Fruit or before them",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					"\t\treads.some((r) => [r, ...storedReads(frontend.schema.world, r)].some((s) => written.has(s)))\n",
				replacement: "\t\treads.some((r) => written.has(r))\n",
				why: "A read taken for its name alone, not the stored relations a role's view reads: Tray read through Ripe is read inline after the deletion and the put of Fruit, fruit 4 alone."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\tif (renamed.size === 0) {\n",
				replacement: "\t\tif (renamed.size >= 0) {\n",
				why: "The key carried into a view's definition left as it is: RipeIds's definition names a source as the statement reading it names one of its own, so the key's equality equates a column with itself, Fruit is read at no key and the ChangeSet is refused (BorrowRefused, statement 0, Fruit's key missing id)."
			}
		]
	})
