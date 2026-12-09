/**
 * An installation whose replication slot was invalidated serves live reads again: its live leader finds the slot
 * standing invalidated, fans out `invalidated`, drops it and makes it again (adapter/live/leader.ts), as
 * `slotInvalidated`'s promise to retry says (live/events.ts unavailableCauses).
 *
 * A case installs a drawn live world fresh (test/support/live/harness.ts) and stands its live source with a read in
 * process (test/support/live/standing.ts standingOn), which makes the slot; releases the layer, so the leader's
 * replication connection ends and the slot is inactive; then, as the cluster's bootstrap superuser, invalidates the
 * slot by PostgreSQL's own idle timeout: idle_replication_slot_timeout set to one second for the case alone, and a
 * CHECKPOINT once the slot has been idle past it, which invalidates it `idle_timeout` (REL_19_0 slot.c
 * InvalidatePossiblyObsoleteSlot); the setting is reset at the case's end. Then it stands the source again on a fresh
 * layer.
 *
 * Property: the second read stands, and the slot then stands valid.
 *
 * Oracle: the specification, live/events.ts `slotInvalidated` ("its live leader makes it again"), read off
 * pg_replication_slots.
 *
 * Features: a read in process.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { slotInvalidatedCase, slotInvalidatedGen } from "#test/pg/live/slot-invalidated.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A read registered after its installation's slot was invalidated stands: the leader makes the slot again. */
export const aSlotInvalidatedIsMadeAgainByTheLeaderSoALiveReadRegisteredAfterItStands =
	property.explore(slotInvalidatedGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["a slot invalidated"] satisfies ReadonlyArray<Reached<"a slot invalidated">>,
		check:
			({ substrate }, c: Case<"a slot invalidated">) =>
			(value) =>
				Effect.provideServiceEffect(
					slotInvalidatedCase(value, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "live/events.ts slotInvalidated: its live leader makes it again"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/live/leader.ts",
				original: "\t\t\treturn [running.dropSlot, running.createSlot]\n",
				replacement: "\t\t\treturn [running.createSlot]\n",
				why: "The leader makes the slot over an invalidated one without dropping it, as leader.ts did, which PostgreSQL refuses (42710), so no read registers again; the property fails."
			}
		]
	})
