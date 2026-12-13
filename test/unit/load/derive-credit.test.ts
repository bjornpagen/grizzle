/**
 * A load's refill credits each stored row to its unit's least document (load/derive.ts touchedUnits), which storage's
 * reach proves (analysis/theory/unit.ts unreachedReference): every relation a stored relation reads by reference under
 * a sealed unit is read at a key a row of its own unit reaches, so whatever it reads stands from that document on. A
 * read on a holder's containment, immediate or deferred (Shelf's Read), or negated at such a key, derives the refills,
 * never refused at compile. A read on no containment never reaches the credit: storage stores no relation reading a
 * sealed unit's relation on no containment (analysis/derived/storage.ts: live, not unit-local, lacking the reference's
 * containment), so Lines is live and a load derives no refill of it. Every other case claims Lines stored
 * (derive-credit.fixtures.ts refillsOver). Oracle: the specification. Features: each read.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { creditReads } from "#test/unit/load/derive-credit.dictionary.ts"
import { type CreditRead, refillsOf } from "#test/unit/load/derive-credit.fixtures.ts"

export const aLoadsRefillCreditsAStoredRowToItsUnitsLeastDocumentWhereverStorageStoresIt =
	property.exhaust(finite(word(creditReads)), {
		needs: {},
		situations: creditReads satisfies ReadonlyArray<Reached<CreditRead>>,
		check: (_, c: Case<CreditRead>) => (read) =>
			Effect.sync(() => {
				c.note(read)
				const compiled = refillsOf(read)
				if (!compiled.ok) {
					return assert.fail(`the case's schema compiles: ${compiled.error.message}`)
				}
				if (read === "on no containment") {
					assert.deepEqual(
						compiled.value.lines,
						{
							kind: "live",
							why: {
								kind: "notUnitLocal",
								lacks: {
									condition: "reference",
									relation: "TextLine",
									unit: "Texts",
									fields: ["text"]
								}
							}
						},
						"Lines reads TextLine under the sealed unit Texts on no containment: storage keeps it live, lacking the reference's containment"
					)
					assert.equal(
						compiled.value.refills(),
						0,
						"Lines reads TextLine by no reference, no holder of its unit inserted reaches it: no refill to credit"
					)
					return
				}
				assert.ok(compiled.value.refills() > 0, "the refills of Lines are derived")
			}),
		oracle: { kind: "specification", name: "load/derive.ts touchedUnits, by storage's reach" },
		box: "a stored relation over a book's editions reading a sealed unit's lines on its containment, negated or on none",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/derive.ts",
				original: "\t\tif (!u.stored.unit.holders.some((h) => twins.has(h.relation))) {\n",
				replacement: "\t\tif (true) {\n",
				why: "A load that refills no stored relation: Lines' rows are never made again at the units the apply touched, its negated and its contained reads alike."
			}
		]
	})
