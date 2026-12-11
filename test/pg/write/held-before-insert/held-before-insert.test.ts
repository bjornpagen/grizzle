/**
 * An insert reads the relation it inserts into before its INSERT, never after, on PostgreSQL 19 (sql/after-insert.ts
 * noReadAfterInsert, write/insert/protocol.ts `withholding`): under a unit its INSERT is plain and withholds each
 * request a visible row holds the key of, and the statement reads those rows once, in the held requests the INSERT's
 * source reads whole and sorts before it inserts a row. A read after the INSERT meets in the index every entry the
 * INSERT made, each dead to the statement's snapshot, and where the planner reaches the read through an index of a
 * prefix the call's rows share, as it does with no plan advice over a table counted empty (qti-pie's Timeback publish:
 * a test's 20,000 references of one document, each read of XmlSlotReference walking every reference inserted before
 * it, 2.7 ms a read, 54.6 s of the statement's 62.6 s), the statement costs the square of its rows.
 *
 * The budget, per case: over Ref, keyed by its document and place under the unit of its document, with a second key of
 * the document and the start made after it, stood counted empty, an insert of four times the references of a new
 * document reads and writes at most 5/4 the pages a row the smaller insert does, both explained under no plan advice
 * (bench/write/support/writes.ts explainedUnadvised), and stores at most `storedBytesPerRow` bytes a row in its
 * statements' tuplestores (EXPLAIN's Maximum Storage of each CTE once); pages and bytes counted, never a clock.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type HeldFeature,
	heldFeatures,
	heldGen,
	runHeld
} from "#test/pg/write/held-before-insert/held-before-insert.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** An insert's pages a row do not grow with the rows it inserts: it reads its relation before its INSERT, never after. */
export const anInsertsPagesARowDoNotGrowWithTheRowsItInsertsSinceItReadsItsRelationBeforeItsInsertNeverAfter =
	property.exhaust(finite(heldGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: heldFeatures satisfies ReadonlyArray<Reached<HeldFeature>>,
		check:
			({ substrate }, c: Case<HeldFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runHeld(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "universal",
			name: "a counted budget: an insert of four times the rows reads and writes at most 5/4 the pages a row, under no plan advice over a table counted empty, and stores at most its measured bytes a row in tuplestores"
		},
		box: "inserts of 200 and 800, or 400 and 1,600, references of one document under its unit, Ref counted empty",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: "\t\t\t\t\t\t\t[cteRef(withholding.cte.name)],\n\t\t\t\t\t\t\trefusals()\n",
				replacement:
					'\t\t\t\t\t\t\t[cteRef(withholding.cte.name), probeKey(w, relation.name, arbiterAccess(w, relation, withholding.request), mapNonEmpty(all, column), "arbiter").source],\n\t\t\t\t\t\t\trefusals()\n',
				why: "The withheld rows read Ref again after the INSERT, as before: a read the statement makes after its INSERT, which compiles to an internal compiler error (sql/after-insert.ts), and which, unchecked, walks every entry the INSERT made for the document per row."
			}
		]
	})
