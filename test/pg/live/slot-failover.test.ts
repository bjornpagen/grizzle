/**
 * The slot an installation's live leader streams is a failover slot, whoever made it (adapter/live/leader.ts making):
 * one the leader makes (armed, a copy, which holds no failover flag) and one it finds standing are each altered into a
 * failover slot where it stands (engine live/replication.ts alterSlotTemplate), so a primary whose standbys synchronize
 * slots keeps it across a failover (PlanetScale's PostgreSQL pauses failovers while a logical slot without failover
 * stands).
 *
 * A case installs a drawn live world fresh (test/support/live/harness.ts); where it draws so, makes the source's slot by
 * hand first, as the bootstrap superuser, by pg_create_logical_replication_slot, whose failover is false unless asked;
 * stands the source by the probe read in process (test/support/live/standing.ts standingOn), which starts the leader;
 * registers the probe of row 1 (world.ts probeAtMember) and commits that row by the direct writer.
 *
 * Property: the probe's subscription is marked by the commit, and the database holds one slot, the source's, a failover
 * slot.
 *
 * Oracle: the specification, the leader's header and live/events.ts (a subscription is marked by a commit it reads),
 * read off pg_replication_slots.
 *
 * Features: the leader finds no slot, or a slot standing without failover.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	slotFailoverCase,
	type SlotFailoverFeature,
	slotFailoverGen
} from "#test/pg/live/slot-failover.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The leader streams a failover slot, made so or altered so where it stood without failover, and its reads hear commits. */
export const theSlotTheLeaderStreamsIsAFailoverSlotWhetherItMadeItOrFoundItStandingWithoutFailover =
	property.explore(slotFailoverGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"the leader finds none",
			"the leader finds a slot standing without failover"
		] satisfies ReadonlyArray<Reached<SlotFailoverFeature>>,
		check:
			({ substrate }, c: Case<SlotFailoverFeature>) =>
			(value) =>
				Effect.provideServiceEffect(
					slotFailoverCase(value, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "adapter/live/leader.ts: the slot it streams is a failover slot, made or found; read off pg_replication_slots"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/live/replication.ts",
				original: `\tafter: \` LOGICAL pgoutput (SNAPSHOT 'nothing', \${failoverOption})\`\n`,
				replacement: "\tafter: \" LOGICAL pgoutput (SNAPSHOT 'nothing')\"\n",
				why: "The leader makes its slot without failover, as it did, so a failover of a primary whose standbys synchronize slots loses it; the case where it finds none fails."
			},
			{
				file: "packages/grizzle/src/adapter/live/leader.ts",
				original: "\t\t\treturn [replication.run(candidacy.alterSlot)]\n",
				replacement: "\t\t\treturn []\n",
				why: "The leader streams a slot it finds standing as it stands, so one made without failover stays so; the case where it finds one fails."
			}
		]
	})
