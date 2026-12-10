/**
 * A variant over a subset of its roster (schema/variant.ts readArms, scalar/registry.ts variantAt and variantTagType):
 * the subset is the handles its arms name, every handle or some, and its tag is a closed id of that subset, as
 * closedId(roster, { only }) holds one.
 *
 * The box, exhausted over a four-handle roster: every ordered list of distinct handles, of none to all four, written as
 * the arms record's keys in that order, and each such list with a handle off the roster written at every place in it,
 * which only a JavaScript caller writes. The oracle is the subset as the arms name it, read here apart from the engine:
 * the listed handles in the roster's order. A record of no arm, and one naming a handle off the roster, is refused by
 * the rule; every other is admitted, its Description and its type holding its arms in the roster's order whatever order
 * they were listed in, its type crossing the IR's decoder as itself, and its tag typed as a closed id of the subset, of
 * no subset where its arms name every handle. Its Description or its type with two arms out of the roster's order is
 * malformed, refused at each boundary that reads one.
 *
 * Its terms read the arms its admission read and no other (schema/variant.ts variantField): over each such list of at
 * least one handle, as an arms record whose every arm a getter hands, an int4 field at its first read and an int8 at
 * every read after, the record's arms are read once each, a check on an arm and a cases over a value are each given
 * the arm's field carried by the int4 its admission read, and `arm` of a handle no arm names, the roster's or one off
 * it, is refused as malformed at the variant's arm, never a defect.
 *
 * A cases is typed by a term in some branch, wherever it stands: over each subset of one to four handles, each
 * handler returning its arm's field or a JavaScript value, the cases is a term of the field's type where some handler
 * returned a term, and refused as malformed where none did.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { SourceLoc } from "#compiler/core/loc.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { decodeScalarType } from "#compiler/ir/scalar-shape.ts"
import { onlyOf } from "#compiler/ir/scalar.ts"
import { type VariantArms, variant } from "#compiler/public/fields.ts"
import { termCarrier, typedTermOf } from "#compiler/scalar/compute/term.ts"
import { describeField, scalarTypeOf } from "#compiler/scalar/registry.ts"
import type { ArmChecks } from "#compiler/types/fields/field.ts"
import { placeOf, refusalLoc, refused, succeeded, throwsRefused } from "#test/support/assert.ts"
import {
	type CasesShape,
	casesShapes,
	foreign,
	type Handle,
	handles,
	type Listing,
	listings,
	Mark,
	namedBy,
	namedListings,
	shiftingArms,
	variantOf
} from "#test/unit/scalar/variant-subset.fixtures.ts"

type Feature =
	| "every handle"
	| "a subset"
	| "listed out of the roster's order"
	| "no arm refused"
	| "a handle off the roster refused"

const loc = SourceLoc("variant subset", [])

/** A variant's arms are the subset of its roster they name, held in its order, and its tag is a closed id of them. */
export const aVariantsArmsAreTheSubsetOfItsRosterTheyName = property.exhaust(finite(listings), {
	box: "every ordered list of distinct handles of four, none to all, as an arms record's keys, and each with a handle off the roster at every place in it",
	needs: {},
	situations: [
		"every handle",
		"a subset",
		"listed out of the roster's order",
		"no arm refused",
		"a handle off the roster refused"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, c: Case<Feature>) => (l: Listing) =>
		Effect.sync(() => {
			if (l.door === "foreign") {
				c.note("a handle off the roster refused")
				throwsRefused(
					() => variantOf(l.listed),
					"Refused",
					"an arm named by a handle off the roster is refused by the rule"
				)
				return
			}
			const named = namedBy(l.listed)
			if (named.length === 0) {
				c.note("no arm refused")
				throwsRefused(
					() => variantOf(l.listed),
					"Refused",
					"a variant of no arm is refused by the rule"
				)
				return
			}
			c.note(named.length === handles.length ? "every handle" : "a subset")
			if (Arr.some(l.listed, (handle, i) => handle !== named[i])) {
				c.note("listed out of the roster's order")
			}
			const V = variantOf(l.listed)
			const described = succeeded(describeField(V, loc), "the variant is a field descriptor")
			const { desc, scalar } = described
			if (desc.kind !== "variant" || scalar.carrier !== "variant") {
				return assert.fail("a variant's descriptor is described as a variant")
			}
			assert.deepEqual<ReadonlyArray<string>>(
				Arr.map(desc.arms, (arm) => arm.handle),
				named,
				"the Description holds the arms the record names, in the roster's order"
			)
			assert.deepEqual<ReadonlyArray<string>>(
				Arr.map(scalar.variant.arms, (arm) => arm.handle),
				named,
				"and so does its type"
			)
			assert.deepEqual(
				succeeded(decodeScalarType(scalar), "the type crosses the IR's decoder"),
				scalar,
				"as itself"
			)
			const first = defined(named[0], "an arm")
			const tag = defined(
				typedTermOf(V.tag(V.make(first, { value: 1 }))),
				"a variant's tag is a typed term"
			)
			assert.deepEqual<ReadonlyArray<string> | undefined>(
				onlyOf(tag.type),
				named.length === handles.length ? undefined : named,
				"the tag is a closed id of the subset the arms name, of no subset where they name every handle"
			)
			if (named.length < 2) {
				return
			}
			const reversed = Arr.reverse(desc.arms)
			const roster = scalar.variant.roster
			refused(
				scalarTypeOf(
					{ ...desc, arms: reversed },
					{ kind: "builder", roster: (name) => (name === roster.closed ? roster : undefined) },
					loc
				),
				"MalformedDescription",
				"a Description of two arms out of the roster's order is malformed"
			)
			refused(
				decodeScalarType({
					...scalar,
					variant: { ...scalar.variant, arms: Arr.reverse(scalar.variant.arms) }
				}),
				"MalformedDescription",
				"a type of two arms out of the roster's order is malformed"
			)
		}),
	oracle: {
		kind: "specification",
		name: "the subset as the arms name it: the listed handles, in the roster's order"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/schema/variant.ts",
			original: "\t\t\tif (keys.some((key) => !handles.includes(key))) {\n",
			replacement: "\t\t\tif (false) {\n",
			why: "An arm named by a handle off the roster is admitted and dropped, where the variant is refused by the rule."
		},
		{
			file: "packages/engine/src/schema/variant.ts",
			original: "\t\t\tfor (const handle of handles.filter((h) => keys.includes(h))) {\n",
			replacement: "\t\t\tfor (const handle of keys) {\n",
			why: "The arms are held in the order the record lists them, not the roster's: a variant listed out of order is a Description its own type refuses, so two spellings of one variant are not one."
		},
		{
			file: "packages/engine/src/scalar/registry.ts",
			original:
				'\t\t\truleRefused(loc, "a variant holds at least one arm, each named by a handle of its roster")\n\t\t)\n\t}\n\tconst unchecked',
			replacement:
				'\t\t\tmalformedDescription(loc, "a variant of at least one arm")\n\t\t)\n\t}\n\tconst unchecked',
			why: "A variant of no arm is a malformed description, not the rule's refusal its type states."
		},
		{
			file: "packages/engine/src/scalar/registry.ts",
			original:
				"\t\t!inRosterOrder(\n\t\t\troster.value,\n\t\t\tdesc.arms.map((arm) => arm.handle)\n\t\t)\n\t) {\n",
			replacement: "\t\tfalse\n\t) {\n",
			why: "A Description of arms out of the roster's order is typed as it stands: one variant has two Descriptions, and its layout's arms their codes' order apart from its own."
		},
		{
			file: "packages/engine/src/ir/scalar-shape.ts",
			original:
				"\t\tinRosterOrder(\n\t\t\tv.roster,\n\t\t\tv.arms.map((arm) => arm.handle)\n\t\t) &&\n",
			replacement: "\t\ttrue &&\n",
			why: "The IR's decoder admits a variant's type of arms out of the roster's order, which no compile makes."
		},
		{
			file: "packages/engine/src/scalar/registry.ts",
			original: "\t\tonly: variantOnly(variant)\n",
			replacement: "\t\tonly: undefined\n",
			why: "A variant's tag is typed as a closed id of every handle of its roster, the handles no arm names among them."
		},
		{
			file: "packages/engine/src/ir/scalar.ts",
			original: "\tvariant.arms.length === variant.roster.handles.length\n\t\t? undefined\n",
			replacement: "\tfalse\n\t\t? undefined\n",
			why: "A variant of every handle's tag is typed by a subset of all of them, a second spelling of the whole roster's closed id."
		}
	]
})

/** What a term over a variant's arms reaches: its arms, every handle or some. */
type ReadFeature = "every handle" | "a subset"

/** A row a check is given: its arm's field `value`, beside the row helpers. */
interface CheckedRow {
	readonly value: unknown
	readonly eq: (a: unknown, b: unknown) => unknown
}

/** The SQL type a term is carried by, none for a value that is no term. */
const sqlOf = (term: unknown): string | undefined => termCarrier(term)?.sql

/**
 * A variant's terms read the arms its admission read and no other: a check and a cases are given each arm's field as
 * its admission read it, the caller's record read once per arm, and `arm` of a handle no arm names is refused as
 * malformed at the variant's arm.
 */
export const aVariantsTermsReadTheArmsItsAdmissionReadAndNoOther = property.exhaust(
	finite(namedListings),
	{
		box: "every ordered list of distinct handles of four, one to all, as an arms record's keys, each arm a getter's",
		needs: {},
		situations: ["every handle", "a subset"] satisfies ReadonlyArray<Reached<ReadFeature>>,
		check: (_, c: Case<ReadFeature>) => (listed: ReadonlyArray<Handle>) =>
			Effect.sync(() => {
				const named = namedBy(listed)
				c.note(named.length === handles.length ? "every handle" : "a subset")
				const first = defined(named[0], "an arm")
				const { arms, reads } = shiftingArms(listed)
				const checked: Array<string | undefined> = []
				const V = variant(
					"Marked",
					Mark,
					arms,
					trusted<ArmChecks<"Marked", VariantArms<typeof Mark>, Handle>>(
						Rec.singleton(first, (row: CheckedRow) => {
							checked.push(sqlOf(row.value))
							return row.eq(row.value, 1)
						})
					)
				)
				assert.equal(reads(), named.length, "the admission reads each arm of the record once")
				assert.deepEqual(
					checked,
					["int4"],
					"a check is given its arm's field carried by the descriptor its admission read"
				)
				const value = V.make(first, { value: 1 })
				const cased: Array<string | undefined> = []
				const handlers = Rec.fromEntries(
					Arr.map(
						named,
						(handle) =>
							[
								handle,
								(fields: { readonly value: unknown }) => {
									cased.push(sqlOf(fields.value))
									return fields.value
								}
							] as const
					)
				)
				Reflect.apply(V.cases, undefined, [value, handlers])
				assert.deepEqual(
					cased,
					Arr.map(named, () => "int4"),
					"each cases handler is given its arm's field carried by the descriptor its admission read"
				)
				assert.equal(reads(), named.length, "and no term reads the caller's record again")
				const off = Option.getOrElse(Arr.head(Arr.difference(handles, named)), () => foreign)
				const refusal = throwsRefused(
					() => Reflect.apply(V.arm, undefined, [value, off]),
					"MalformedDescription",
					"arm of a handle no arm names is refused as malformed, never a defect"
				)
				assert.deepEqual(
					placeOf(refusalLoc(refusal)),
					{ label: "variant Marked.arm", path: [] },
					"at the variant's arm"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a variant's terms read the arms its admission read; an arm is one the variant holds"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/variant.ts",
				original: "\t\tif (arm === undefined) {\n",
				replacement: "\t\tif (false) {\n",
				why: "arm of a handle no arm names reaches the query builders with no arm, a defect where the caller's handle is malformed."
			},
			{
				file: "packages/engine/src/schema/variant.ts",
				original: "\tconst cases = variantCases(parts, tagColumn)\n",
				replacement:
					"\tconst cases = (value: unknown, handlers: unknown) =>\n\t\tvariantCases({ ...parts, arms: readArms(arms, admitted, loc) }, tagColumn)(value, handlers)\n",
				why: "A cases reads the caller's arms record again at every call, so its handlers are given fields carried by descriptors the variant never admitted."
			},
			{
				file: "packages/engine/src/schema/variant.ts",
				original:
					"\tconst parts = armChecks(\n\t\t{ name, roster: admitted, arms: readArms(arms, admitted, loc), loc },\n\t\tchecks\n\t)\n",
				replacement:
					"\tconst first = readArms(arms, admitted, loc)\n\tconst checked = armChecks({ name, roster: admitted, arms: readArms(arms, admitted, loc), loc }, checks)\n\tconst parts = { ...checked, arms: first.map((arm, i) => ({ ...arm, check: checked.arms[i]?.check })) }\n",
				why: "A check reads the caller's arms record again after its admission: its row's fields are carried by descriptors the variant never admitted, its Description by the ones it did."
			}
		]
	}
)

/** Where a cases's terms stand among its branches. */
type CasesFeature =
	| "every branch a term"
	| "the last two branches values"
	| "the last branch a value"
	| "no branch a term refused"

/** A cases is typed by a term in some branch, wherever among the arms it stands, and refused where no branch is one. */
export const aCasesIsTypedByATermInSomeBranchWhereverItStands = property.exhaust(
	finite(casesShapes),
	{
		box: "every subset of one to four handles, each arm's handler its field or a JavaScript value",
		needs: {},
		situations: [
			"every branch a term",
			"the last two branches values",
			"the last branch a value",
			"no branch a term refused"
		] satisfies ReadonlyArray<Reached<CasesFeature>>,
		check: (_, c: Case<CasesFeature>) => (shape: CasesShape) =>
			Effect.sync(() => {
				const V = variantOf(shape.named)
				const first = defined(shape.named[0], "an arm")
				const value = V.make(first, { value: 1 })
				const handlers = Rec.fromEntries(
					Arr.map(
						shape.named,
						(handle, i) =>
							[
								handle,
								(fields: { readonly value: unknown }) =>
									shape.terms[i] === true ? fields.value : 7
							] as const
					)
				)
				const cases = (): unknown => {
					const term: unknown = Reflect.apply(V.cases, undefined, [value, handlers])
					return term
				}
				if (!Arr.some(shape.terms, (term) => term)) {
					c.note("no branch a term refused")
					throwsRefused(cases, "MalformedDescription", "a cases of no term is malformed")
					return
				}
				if (Arr.every(shape.terms, (term) => term)) {
					c.note("every branch a term")
				} else if (shape.terms.length > 1 && Arr.every(shape.terms.slice(-2), (term) => !term)) {
					c.note("the last two branches values")
				} else if (shape.terms.at(-1) === false) {
					c.note("the last branch a value")
				}
				assert.equal(
					sqlOf(cases()),
					"int4",
					"a cases with a term in some branch is a term of that term's type, its values taking it"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a cases is typed by its branches' terms, a value taking their type; of no term it is malformed"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/builders.ts",
				original:
					"\tconst first = arms.map(([, branch]) => typedTermOf(branch)).find((t) => t !== undefined)\n",
				replacement: "\tconst first = arms.map(([, branch]) => typedTermOf(branch)).at(-1)\n",
				why: "The last arm's branch read as the one its type is read from, whatever its handler returned, so a cases whose last two handlers return values is refused, though an earlier arm's is a term."
			}
		]
	}
)
