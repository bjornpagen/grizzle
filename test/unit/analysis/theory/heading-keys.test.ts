/**
 * A key over a derived relation's whole heading states only that the facts it reads are a set, which every relation's
 * are, so it is proved by what a relation is and is no law: no trigger judges it and no write is checked against it
 * (schema/own.ts OwnedKeyLaw `heading`). A key narrower than the heading still states something, and stays a rule over
 * the query its triggers judge. metis's RecordingStart, the union of RecordingObject's epoch and LegacyRecording's
 * start each renamed to `at`, keyed by (number, generation, at), its whole heading, held a key law whose triggers read
 * both arms, so every carry and pin commit that wrote either was refused a borrow for a law that cannot fail (census
 * L13, 10 faults); PartOver, keyed by its whole heading (child, number, generation) over arms that rename nothing, is
 * the same statement.
 *
 * The box, exhausted: Start of one arm, of two arms each delivering its own `at`, or of two arms renaming their
 * columns to `at`; keyed by its whole heading in its order, by its whole heading in another, or by `number` alone;
 * over every fact of Start or the facts whose `at` is not 0.
 *
 * Oracle: a second implementation, the box's verdict read off its terms (heading-keys.fixtures.ts wholeHeading): the
 * compiled theory states no law of the key statement where its terms name the whole heading, and one where they do not.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	type HeadingFeature,
	headingGen,
	keyLawsOf,
	wholeHeading
} from "#test/unit/analysis/theory/heading-keys.fixtures.ts"

/**
 * A key over a derived relation's whole heading states no law; a narrower one states one.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aKeyOverADerivedRelationsWholeHeadingStatesNoLawAndANarrowerKeyStatesOne =
	property.exhaust(finite(headingGen), {
		needs: {},
		situations: [
			"a whole heading in its order",
			"a whole heading in another order",
			"a whole heading over renamed arms",
			"a whole heading over a selection",
			"a narrower key"
		] satisfies ReadonlyArray<HeadingFeature>,
		check: (_, c) => (drawn) =>
			Effect.sync(() => {
				const where = Formatter.format(drawn)
				const whole = wholeHeading(drawn)
				if (!whole) {
					c.note("a narrower key")
				} else {
					c.note(
						drawn.terms === "number, generation, at"
							? "a whole heading in its order"
							: "a whole heading in another order"
					)
					if (drawn.arms === "two arms renaming to at") {
						c.note("a whole heading over renamed arms")
					}
					if (drawn.selected) {
						c.note("a whole heading over a selection")
					}
				}
				assert.equal(
					keyLawsOf(drawn),
					whole ? 0 : 1,
					`${where}: the key statement states ${whole ? "no law, its facts being a set" : "one law"}`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the box's verdict read off its terms (heading-keys.fixtures.ts wholeHeading): no law where the key names the whole heading, one where it does not"
		},
		box: "Start of one arm, two arms delivering their own at, or two arms renaming to at; keyed by (number, generation, at), (at, number, generation) or number; over every fact or those whose at is not 0",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/own.ts",
				original: '\t\t\t\t\treturn { ...d, key: { kind: heading ? "heading" : "projected" } }\n',
				replacement: '\t\t\t\t\treturn { ...d, key: { kind: "projected" } }\n',
				why: "Every key over a derived relation is a rule over its query, its whole heading's among them, as RecordingStart's (number, generation, at) was, its triggers judging a law no database breaks; the property fails."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original:
					"\t\t\t\t\t\tfields !== undefined && read.fields.isSubsetOf(new Set(fields.map((t) => t.field)))\n",
				replacement: "\t\t\t\t\t\tfields !== undefined\n",
				why: "Every key over a derived relation's fields is taken for its whole heading, so a key over number alone, which two facts of one number and two instants break, states no law; the property fails."
			}
		]
	})
