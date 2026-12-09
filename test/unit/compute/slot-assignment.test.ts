/**
 * A value assigned to a slot of a declared type, a made variant's field here, is a term that meets the slot's type,
 * assigned as Type.cast assigns it (scalar/compute/typing.ts assigned): a slot whose type holds every value of the term's
 * takes it as it is, and a slot of a narrower refinement or typmod than the term's takes it only with the proof that
 * the value is within it, which a bare column's type does not give, so the made value is refused; a term of another
 * carrier meets no slot.
 *
 * The box, exhausted: a variant whose one arm's one field is an integer, a bigint, a numeric(5, 2), a numeric(10, 2), a
 * text of the pattern ^a+$ or any text, made of a column of each of those types, lowered in a query. The oracle: the
 * value is admitted exactly where the field's type holds every value of the column's, the same carrier and the field's
 * refinement no narrower, as the types state them here.
 *
 * Features: a slot that holds the term, a narrower typmod refused, a narrower pattern refused, another carrier refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { int4, int8, numeric, variant } from "#compiler/public/fields.ts"
import { closed } from "#compiler/public/schema.ts"
import { variantMake } from "#compiler/scalar/compute/builders.ts"
import { type Described, describeFieldOrThrow } from "#compiler/scalar/registry.ts"
import { regexField } from "#compiler/text/field.ts"
import {
	baseParams,
	lowerWith,
	spelledExpr,
	testPg,
	type TestField,
	v
} from "#test/support/unit/compute/support.ts"

/** The slot types and the term types, by name. */
const kinds = ["int4", "int8", "numeric(5, 2)", "numeric(10, 2)", "^a+$", "any text"] as const
type Kind = (typeof kinds)[number]

type Feature =
	| "a slot that holds the term"
	| "a narrower typmod refused"
	| "a narrower pattern refused"
	| "another carrier refused"

/** The roster the variants are tagged by, the compute suites' Mood, which their lowering's environment declares. */
const Mood = closed.ordered("Mood", ["sad", "ok", "happy"])

/** Whether a descriptor is a variant's: its SQL type is. */
const isVariant = (d: Described): d is Described<"variant"> => d.sql === "variant"

/** A variant field's descriptor as the builders read it, its SQL type the variant's. */
const describedVariant = (field: unknown): Described<"variant"> => {
	const d = describeFieldOrThrow(field, SourceLoc("slot assignment", []))
	return isVariant(d) ? d : assert.fail("a variant's descriptor")
}

/** A variant of one arm `sad` whose one field `x` is of each slot type. */
const fields = {
	int4: variant("SlotInt4", Mood, { sad: { x: int4 } }, undefined),
	int8: variant("SlotInt8", Mood, { sad: { x: int8 } }, undefined),
	"numeric(5, 2)": variant("SlotNarrow", Mood, { sad: { x: numeric(5, 2) } }, undefined),
	"numeric(10, 2)": variant("SlotWide", Mood, { sad: { x: numeric(10, 2) } }, undefined),
	"^a+$": variant("SlotPattern", Mood, { sad: { x: regexField("^a+$", ["u"]) } }, undefined),
	"any text": variant("SlotText", Mood, { sad: { x: regexField("^.*$", ["su"]) } }, undefined)
} as const

const variants = {
	int4: describedVariant(fields.int4),
	int8: describedVariant(fields.int8),
	"numeric(5, 2)": describedVariant(fields["numeric(5, 2)"]),
	"numeric(10, 2)": describedVariant(fields["numeric(10, 2)"]),
	"^a+$": describedVariant(fields["^a+$"]),
	"any text": describedVariant(fields["any text"])
} as const

/** A column of each term type. */
const columns: { readonly [K in Kind]: TestField } = {
	int4: testPg.integer,
	int8: testPg.bigint,
	"numeric(5, 2)": testPg.numericOf(5, 2),
	"numeric(10, 2)": testPg.numericOf(10, 2),
	"^a+$": testPg.regex("^a+$", "u"),
	"any text": testPg.text
}

/** The carrier family of each type, which a slot and its term share or not. */
const carrierOf = {
	int4: "int4",
	int8: "int8",
	"numeric(5, 2)": "numeric",
	"numeric(10, 2)": "numeric",
	"^a+$": "text",
	"any text": "text"
} as const satisfies Readonly<Record<Kind, string>>

/** Whether a slot's type holds every value of a term's of one carrier: no narrower typmod and no narrower pattern. */
const holds = (slot: Kind, term: Kind): boolean =>
	slot === term || slot === "numeric(10, 2)" || slot === "any text"

const box = finite((source) => ({
	slot: source.draw(element(kinds)),
	term: source.draw(element(kinds))
}))

/** A made variant's field takes a term only where its type holds the term's, or with the proof that the value fits. */
export const aSlotTakesATermOnlyWhereItsTypeHoldsTheTermsOrWithTheProofTheValueFits =
	property.exhaust(box, {
		box: "a variant field of int4, int8, numeric(5, 2), numeric(10, 2), ^a+$ or any text, made of a column of each",
		needs: {},
		situations: [
			"a slot that holds the term",
			"a narrower typmod refused",
			"a narrower pattern refused",
			"another carrier refused"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn) =>
			Effect.sync(() => {
				const column = columns[drawn.term]
				const lowered = catchCompileError(() => {
					const made = variantMake(variants[drawn.slot], "sad", { x: v("t", column) })
					return lowerWith(
						"query",
						spelledExpr(made.expr),
						{ t: { kind: "column", type: column.scalar } },
						false,
						baseParams
					)
				})
				const admitted = lowered.ok && lowered.value.ok
				const expected =
					carrierOf[drawn.slot] === carrierOf[drawn.term] && holds(drawn.slot, drawn.term)
				c.note(
					expected
						? "a slot that holds the term"
						: carrierOf[drawn.slot] !== carrierOf[drawn.term]
							? "another carrier refused"
							: carrierOf[drawn.slot] === "text"
								? "a narrower pattern refused"
								: "a narrower typmod refused"
				)
				assert.equal(
					admitted,
					expected,
					`a field of ${drawn.slot} made of a column of ${drawn.term} is ${expected ? "admitted" : "refused"}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a slot holds a term of its carrier whose typmod and pattern are no wider than its own"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\t\treturn this.castTo(term, slot, at)\n",
				replacement: "\t\treturn this.convert(term, slot, at)\n",
				why: "A slot of a narrower pattern or typmod takes a term restated at its type with no proof: a numeric(10, 2) column becomes a numeric(5, 2) argument and any text a text of ^a+$."
			}
		]
	})
