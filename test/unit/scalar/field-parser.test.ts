/**
 * A field's parse on the host (domain/parser.ts fieldParserOf, schemaOf's checker) answers the value its admission read
 * and its judgment held, never the caller's: a value of a variant or a range is the parse's own, so what the caller's
 * object answers after the parse, a getter's next read or a property it writes, is no part of it.
 *
 * The box, exhausted: a variant whose one arm's integer its check holds nonnegative, its value a getter's that answers
 * the drawn integer at its first read and a negative one at every read after; and a range of int4, its value a plain
 * record the caller writes another start into once the parse is done; each over integers 0 to 15.
 *
 * Oracle: the value the caller handed at the parse, as its first read answers it.
 *
 * A parse into a field takes a key for each consumer's domain the field holds a value of at any depth: over Cents or a
 * domain over it, held itself, as a range's endpoint, as a variant arm's field or as one beside Cents, each handed none
 * to three keys, the parser is built exactly where it is handed one key per such domain, else refused as malformed.
 * Oracle: the count of the domains each field holds, as its construction states them.
 *
 * A variant's identity image (domain/digest.ts variantDigestOf) reads a value by the parse's check: over the variant
 * whose arm's integer its check holds nonnegative, at integers -4 to 4, the image is the value's where the check holds
 * it and the value is refused by its domain where it does not, as no row holds it. Oracle: the arm's check.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, int, map, oneOf } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { variantDigestOf } from "#compiler/domain/digest.ts"
import { fieldParserOf } from "#compiler/domain/parser.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, range, variant } from "#compiler/public/fields.ts"
import { succeeded, throwsRefused } from "#test/support/assert.ts"
import {
	handed,
	type Holding,
	holdings,
	type KeyedField,
	keyedField,
	Shape
} from "#test/unit/scalar/field-parser.fixtures.ts"

/** A variant of one arm, its integer held nonnegative by the arm's check. */
const Counted = variant(
	"Counted",
	Shape,
	{ p: { value: int4 } },
	{ p: (row) => Logic.ge(row.value, 0) }
)

/** A range of int4. */
const IntRange = range(int4)

/** A case: the field it parses and the integer its value is of. */
type Parsed =
	| { readonly field: "variant"; readonly n: number }
	| { readonly field: "range"; readonly n: number }

type Feature = Parsed["field"]

const parsedSpace = oneOf<Parsed>([
	map(int(0, 15), (n) => ({ field: "variant", n })),
	map(int(0, 15), (n) => ({ field: "range", n }))
])

/** A parsed value is the one its admission read and its judgment held, never the caller's object. */
export const aParsedValueIsTheValueItsAdmissionReadNeverTheCallers = property.exhaust(
	finite(parsedSpace),
	{
		box: "a variant whose getter answers otherwise after its first read, and a range the caller writes after the parse, each over integers 0 to 15",
		needs: {},
		situations: ["variant", "range"] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (d: Parsed) =>
			Effect.sync(() => {
				c.note(d.field)
				switch (d.field) {
					case "variant": {
						let reads = 0
						const input = {
							tag: "p",
							get value(): number {
								reads += 1
								return reads === 1 ? d.n : -1 - d.n
							}
						}
						const parsed = succeeded(
							fieldParserOf<unknown>(Counted, []).parse(input),
							"a value its arm's check holds at its one read is parsed"
						)
						assert.deepEqual(
							parsed,
							{ tag: "p", value: d.n },
							"the parsed value is the one its check held, whatever the caller's getter answers after"
						)
						return
					}
					case "range": {
						const input = { start: d.n, end: d.n + 1 }
						const parsed = succeeded(
							fieldParserOf<unknown>(IntRange, []).parse(input),
							"a range of int4 is parsed"
						)
						input.start = d.n + 2
						assert.deepEqual(
							parsed,
							{ start: d.n, end: d.n + 1 },
							"the parsed range is the one admitted, whatever the caller writes into its own record after"
						)
						return
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the value the caller handed at the parse, as its first read answers it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/domain/parser.ts",
				original: "\t\t\t\t? read\n",
				replacement: "\t\t\t\t? Result.ok(value)\n",
				why: "The parse answers the caller's own object: a variant's getter answers a value outside its arm's check after the judgment held another, and a range is what the caller writes into it after the parse."
			}
		]
	}
)

/** A field and the count of keys its parse is handed. */
interface Keyed {
	readonly field: KeyedField
	readonly keys: number
}

/** A parse into a field takes a key for each consumer's domain it holds a value of at any depth, else is refused. */
export const aParseTakesAKeyForEachDomainItsFieldHoldsAtAnyDepth = property.exhaust(
	finite((s): Keyed => ({
		field: keyedField(s.draw(element(holdings)), s.draw(boolean)),
		keys: s.draw(int(0, handed.length))
	})),
	{
		box: "Cents or a domain over it, held itself, as a range's endpoint, as an arm's field, or as an arm's field beside Cents, each handed none to three keys",
		needs: {},
		situations: holdings satisfies ReadonlyArray<Reached<Holding>>,
		check: (_, c: Case<Holding>) => (d: Keyed) =>
			Effect.sync(() => {
				c.note(d.field.holding)
				const keys = handed.slice(0, d.keys)
				if (d.keys === d.field.held) {
					fieldParserOf<unknown>(d.field.field, keys)
					return
				}
				throwsRefused(
					() => fieldParserOf<unknown>(d.field.field, keys),
					"MalformedDescription",
					"a parse handed other than one key per domain its field holds is refused"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the count of the consumers' domains each field holds, as its declaration states them"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/domain.ts",
				original: "\tconst levels = ownedDomainNames(desc).length\n",
				replacement:
					'\tconst levels = desc.kind === "domain" ? (desc.base.kind === "domain" ? 2 : 1) : 0\n',
				why: "A mint counts the keys of a domain's chain alone, so a parse into a range or a variant holding a consumer's domain takes no key and mints the domain's values with none."
			}
		]
	}
)

/** Where an image's value stands against its arm's check. */
type ImageFeature = "held by its check" | "outside its check"

/** A variant's image reads a value by the parse's check: one outside an arm's check is refused, as no row holds it. */
export const aVariantsImageReadsAValueByItsParsesCheck = property.exhaust(finite(int(-4, 4)), {
	box: "integers -4 to 4, a value of the variant whose arm's check holds its integer nonnegative",
	needs: {},
	situations: ["held by its check", "outside its check"] satisfies ReadonlyArray<
		Reached<ImageFeature>
	>,
	check: (_, c: Case<ImageFeature>) => (n: number) =>
		Effect.sync(() => {
			const image = variantDigestOf(Counted)({ tag: "p", value: n })
			if (n >= 0) {
				c.note("held by its check")
				succeeded(image, "a value its arm's check holds has an image")
				return
			}
			c.note("outside its check")
			assert.deepEqual(
				image.ok ? undefined : image.error,
				{ _tag: "DomainRefused" },
				"a value outside its arm's check is refused by its domain, as no row holds it"
			)
		}),
	oracle: { kind: "specification", name: "the arm's check: its integer is nonnegative" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/domain/digest.ts",
			original: "Result.map(check(value),",
			replacement: "Result.map(Result.ok(value),",
			why: "A variant's image reads a value by its admission alone, so a value outside its arm's check, which no row holds, is given an image."
		}
	]
})
