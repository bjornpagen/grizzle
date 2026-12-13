/**
 * A sealed unit's founded upkeep needs a row of each required occurrence's holder only where the judge captures the
 * holder's added side (analysis/theory/unit.ts foundingNeeds `captured`): a side the region spares, which a witness
 * proves, no capture holds, so its occurrence needs nothing. Over Item ⋈ Rare sealed in their document, a containment
 * of Rare into Item spares Item's added side, and the needs read delta.added(Item), which no part claims: the
 * installation was refused at compile ("delta.added(Item) outside a write program").
 *
 * Oracle: specification, the compiler's verdict: the installation compiles.
 *
 * Features: a containment that spares Item's added side, or none; either read matched first.
 */

import { type Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type Reached,
	sparedCompiles,
	sparedGen
} from "#test/unit/derived/founded-spared.fixtures.ts"

/** A sealed unit's founded upkeep compiles where a containment spares a side its join requires. */
export const aSealedUnitsFoundedUpkeepCompilesWhereAContainmentSparesASideItsJoinRequires =
	property.exhaust(finite(sparedGen), {
		needs: {},
		situations: [
			"a containment spares Item's added side",
			"no containment",
			"Item matched first",
			"Rare matched first"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (spared) => Effect.sync(() => sparedCompiles(spared, c.note)),
		oracle: { kind: "specification", name: "the compiler's verdict: the installation compiles" },
		box: "Item and Rare sealed in their document, Joined (Item ⋈ Rare at the place) stored and checked, matched either way, a containment of Rare into Item or none",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: '\t\t\t!captured.some((s) => s.relation === r.relation && s.side === "added")\n',
				replacement: "\t\t\tfalse\n",
				why: "Every required occurrence's holder needs a row of its added side, captured or not: under the containment the needs read delta.added(Item), which no part claims, and the installation is refused at compile; the property fails."
			}
		]
	})
