/**
 * A load's refill credits a stored row to its unit's least document only where that is proved (load/derive.ts
 * creditedByUnit): every read of a relation under a sealed unit is positive and stands on an immediate containment from a
 * holder of the row's unit into that sealed unit, immediate or deferred (Shelf's Read). A read on the containment derives the refills; a negated read is an
 * internal compiler error naming the relation and the read. A read on no containment never reaches the credit: storage
 * inference stores no relation reading a sealed unit's relation by reference on no containment (analysis/derived/
 * storage.ts, live, not unit-local, lacking the reference's containment), so Lines is live, whatever reads it, and a load
 * derives no refill of it. Every other case claims Lines stored (derive-credit.fixtures.ts refillsOver). Oracle: the
 * specification.
 * Features: each read.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { creditReads } from "#test/unit/load/derive-credit.dictionary.ts"
import { type CreditRead, refillsOf } from "#test/unit/load/derive-credit.fixtures.ts"

export const aLoadsRefillCreditsAStoredRowToItsUnitOnlyWhereEveryReferenceReadStandsOnAnImmediateContainment =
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
				if (read === "on its containment" || read === "on its deferred containment") {
					assert.ok(compiled.value.refills() > 0, "the refills of Lines are derived")
					return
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
				assert.throws(
					() => compiled.value.refills(),
					(e: unknown) =>
						Str.includes("credits its rows to their unit's document, but its read of TextLine")(
							String(e)
						),
					`a ${read} read of TextLine is refused at compile`
				)
			}),
		oracle: { kind: "specification", name: "load/derive.ts creditedByUnit" },
		box: "a stored relation over a book's editions reading a sealed unit's lines on its containment, negated or on none",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/derive.ts",
				original: "\t\tcreditedByUnit(b, u)\n",
				replacement: "",
				why: "A refill crediting a row to its unit whatever it reads by reference: a negated read compiles."
			}
		]
	})
