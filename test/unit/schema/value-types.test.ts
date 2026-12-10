/**
 * A value type is a descriptor, and every admission of one takes the same first step (schema/relation.ts
 * isSelfWritten): a field of a writing of its own, drawn, accumulated, a place or the clock's instant, is no value
 * type, refused by the admission's own reason before its value is described, where the description would refuse it as
 * no descriptor, as the types refuse it (types/fields NoWriting). The box: each such field at each admission that reads
 * a value type, beside the context's (test/unit/schema/worlds.test.ts): an accumulated field's type, a generated
 * field's type, a closed relation's field, a heading's field (rows, which a declared function's signature reads too)
 * and a variant arm's field. Before it, a variant arm's field was described with no first step, so an arm of `instant`
 * was admitted as instant.stored's, and of a place as natural's.
 *
 * Oracle: each admission's documented reason, a specification.
 *
 * Features: every admission at every written field.
 */
import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { compileReasonText } from "#compiler/core/errors.ts"
import {
	accumulated,
	drawn,
	instant,
	natural,
	int8,
	place,
	variant
} from "#compiler/public/fields.ts"
import { closed, rows } from "#compiler/public/schema.ts"
import { admitClosedRelation, generatedField } from "#compiler/schema/relation.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { throwsRefused } from "#test/support/assert.ts"

/** A roster of one handle, a variant's arm over it. */
const Arm = closed.ordered("Arm", ["a"])

/** The fields of a writing of their own, no value type: each a field builder's, a place and the clock's instant. */
const writtenFields = {
	"drawn(natural)": () => drawn(natural),
	"accumulated(int8, 0n)": () => accumulated(int8, 0n),
	place: () => place,
	instant: () => instant
} as const satisfies Readonly<Record<string, () => FieldBase>>

type Written = keyof typeof writtenFields

/** Each admission of a value type: how it is called with a value, and the reason it refuses a written field by. */
const admissions = {
	"an accumulated field's type": {
		admit: (value: FieldBase) => accumulated(value, 0n),
		tag: "Refused",
		reason:
			"an accumulated field is of a value type: no range, vector or field of a writing of its own"
	},
	"a generated field's type": {
		admit: (value: FieldBase) => generatedField(value, 0n, []),
		tag: "MalformedDescription",
		reason: "a value type, which no field of a writing of its own is"
	},
	"a closed relation's field": {
		admit: (value: FieldBase) => admitClosedRelation("Held", { f: value }, ["f"], [], []),
		tag: "MalformedDescription",
		reason: "fields its declaration's rows hold; f is written by grizzle"
	},
	"a heading's field": {
		admit: (value: FieldBase) => rows({ f: value }),
		tag: "MalformedDescription",
		reason: "a value type, which no field of a writing of its own is"
	},
	"a variant arm's field": {
		admit: (value: FieldBase) => variant("Held", Arm, { a: { f: value } }),
		tag: "MalformedDescription",
		reason: "a value type, which no field of a writing of its own is"
	}
} as const

type Admission = keyof typeof admissions

type ValueTypeFeature = `${Admission} at ${Written}`

/** Every admission at every written field. */
const cases = nonEmpty(
	Arr.flatMap(Rec.keys(admissions), (admission) =>
		Arr.map(Rec.keys(writtenFields), (written) => [admission, written] as const)
	),
	"the box's cases"
)

/** Every admission of a value type refuses a field a field builder made, by its own reason, before describing it. */
export const everyAdmissionOfAValueTypeRefusesAFieldAFieldBuilderMadeByItsOwnReasonBeforeDescribingIt =
	property.exhaust(
		finite((source) => source.draw(element(cases))),
		{
			box: "each field of a writing of its own (drawn, accumulated, a place, the clock's instant) at each admission that reads a value type, a variant arm's field among them",
			needs: {},
			situations: Arr.map(
				cases,
				([admission, written]): ValueTypeFeature => `${admission} at ${written}`
			) satisfies ReadonlyArray<Reached<ValueTypeFeature>>,
			check: (_, c: Case<ValueTypeFeature>) => (drawnCase) =>
				Effect.sync(() => {
					const [admission, written] = drawnCase
					const { admit, tag, reason } = admissions[admission]
					const e = throwsRefused(() => admit(writtenFields[written]()), tag)
					assert.equal(
						compileReasonText(e.reason),
						reason,
						`${admission} refuses ${written} by its own reason`
					)
					c.note(`${admission} at ${written}`)
				}),
			oracle: {
				kind: "specification",
				name: "each admission's documented reason for a field of a writing of its own"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/schema/relation.ts",
					original:
						'\treturn entry?.kind === "written" || entry?.kind === "instant" || entry?.kind === "generated"',
					replacement: "\treturn false",
					why: "No admission takes the first step: every written field is refused as no descriptor, by no admission's reason."
				},
				{
					file: "packages/engine/src/schema/relation.ts",
					original:
						'\t\tbuilderRefusal(\n\t\t\t"accumulated",\n\t\t\t"an accumulated field is of a value type',
					replacement:
						'\t\tmalformed(\n\t\t\t"accumulated",\n\t\t\t"an accumulated field is of a value type',
					why: "An accumulated field's written type refused as a malformed description, not by the rule the types name."
				},
				{
					file: "packages/engine/src/schema/relation.ts",
					original:
						'\t\tmalformed("generated", "a value type, which no field of a writing of its own is")',
					replacement: '\t\tmalformed("generated", "a value type")',
					why: "A generated field's written type refused by another reason."
				},
				{
					file: "packages/engine/src/schema/relation.ts",
					original: "is written by grizzle`)",
					replacement: "is written`)",
					why: "A closed relation's written field refused by another reason."
				},
				{
					file: "packages/engine/src/schema/variant.ts",
					original: "\t\tif (isSelfWritten(value)) {\n",
					replacement: "\t\tif (false) {\n",
					why: "A variant arm's field takes no first step: an arm of the clock's instant is admitted as instant.stored's, and of a place as natural's."
				},
				{
					file: "packages/engine/src/schema/variant.ts",
					original:
						'malformed(fieldLoc, "a value type, which no field of a writing of its own is")',
					replacement: 'malformed(fieldLoc, "a value type")',
					why: "A variant arm's written field refused by another reason."
				},
				{
					file: "packages/engine/src/schema/function.ts",
					original:
						'\t\tmalformed(label, "a value type, which no field of a writing of its own is")',
					replacement: '\t\tmalformed(label, "a value type")',
					why: "A heading's written field refused by another reason."
				}
			]
		}
	)
