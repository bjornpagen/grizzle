/**
 * A load's refill credits a stored row to its unit's least document only where that is proved (load/derive.ts Credit):
 * every read of a relation under a sealed unit is positive and stands on a containment from a holder of the row's unit,
 * matched in the same rule, into that sealed unit, immediate or deferred (Shelf's Read). Where it is not proved, a
 * negated read, the relation is credited per document, its refills derived all the same, never refused at compile: a load cuts its
 * touching documents one to an apply (load/compile.ts cutArmsOf). A read on no containment never reaches the credit:
 * storage inference stores no relation reading a sealed unit's relation by reference on no containment (analysis/derived/
 * storage.ts, live, not unit-local, lacking the reference's containment), so Lines is live, whatever reads it, and a load
 * derives no refill of it. Every other case claims Lines stored (derive-credit.fixtures.ts refillsOver). Oracle: the
 * specification. Features: each read.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { creditReads } from "#test/unit/load/derive-credit.dictionary.ts"
import { type CreditRead, refillsOf } from "#test/unit/load/derive-credit.fixtures.ts"

export const aLoadsRefillCreditsAStoredRowToItsUnitOnlyWhereEveryReferenceReadStandsOnAHoldersContainmentAndPerDocumentElsewhere =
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
				assert.deepEqual(
					compiled.value.perDocument(),
					read === "negated" ? ["Lines"] : [],
					read === "negated"
						? "Lines, its negated read of TextLine unproved, is credited per document"
						: "Lines, every read of TextLine on a holder's containment, is credited by its unit"
				)
			}),
		oracle: { kind: "specification", name: "load/derive.ts Credit" },
		box: "a stored relation over a book's editions reading a sealed unit's lines on its containment, negated or on none",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/derive.ts",
				original: '\treturn first ?? { kind: "unit" }\n',
				replacement: '\treturn { kind: "unit" }\n',
				why: "A refill crediting a row to its unit whatever it reads by reference: Lines' negated read of TextLine claims its unit's credit, and a later document founding a text the apply's earlier edition reads is the same apply's."
			}
		]
	})
