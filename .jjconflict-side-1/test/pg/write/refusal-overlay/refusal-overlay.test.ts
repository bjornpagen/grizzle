/**
 * The refusal pass's overlay is the write (write/refusal/overlay.ts): on every write the flight commits, the pass, run
 * over the state the flight starts from, leaves each table the write writes holding exactly the rows the flight stores.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type OverlayFeature,
	overlayGen,
	runOverlay
} from "#test/pg/write/refusal-overlay/refusal-overlay.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

export const theRefusalPassLeavesEachTableAWriteWritesHoldingTheRowsTheWriteStores =
	property.explore(overlayGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"an accepted write of one stratum",
			"an accepted write of two strata",
			"a raced insertion meeting a stored row of another value",
			"a refused write"
		] satisfies ReadonlyArray<Reached<OverlayFeature>>,
		check:
			({ substrate }, c: Case<OverlayFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runOverlay(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: { kind: "second-implementation", name: "the flight's own statements, committed" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/refusal/overlay.ts",
				original: "\t\t\t\tremoved === undefined\n\t\t\t\t\t? []\n",
				replacement: "\t\t\t\ttrue\n\t\t\t\t\t? []\n",
				why: "A table's state keeps the rows its statement removes: a put's or a delete's old rows stay beside its new ones, where the write leaves only the new."
			},
			{
				file: "packages/engine/src/write/refusal/overlay.ts",
				original: '\t\t\t\t: t.inserts === "race"\n',
				replacement: "\t\t\t\t: false\n",
				why: "A raced relation's insertion meets a row at its key only where the row repeats it: a first value inserted again with another value is added beside the stored one, where the write leaves the stored one alone."
			}
		]
	})
