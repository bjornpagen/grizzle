import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
/**
 * A drawn field of each type (test/types/schema/drawn-types.ts): `drawn(c)` takes natural or a domain over an integer,
 * smallint, integer or bigint, and refuses a domain over a numeric or a text and a plain integer; an ordered family's
 * index is of its count's type, a family whose index and count are of two types refused; and a field of the index's
 * domain is contained in the family's indexes and they in it, the containment's one base carrier rule pairing a
 * drawn field of a domain with any field of it, as metis's test number is. Each index type with each count type is a cell
 * of the box; a batch's cells are one program, checked disarmed. Oracle: the engine's rules for a drawn field and an
 * ordered family, stated apart from the types.
 */
import { drawnTypesBox } from "#test/types/schema/drawn-types.dictionary.ts"
import { drawnTypesProgram } from "#test/types/schema/drawn-types.ts"

/**
 * A drawn field is natural or a domain over an integer, an ordered family's index of its count's type, and a field of
 * its domain is contained in its indexes and they in it.
 */
export const drawnTypes = boxAgreement(finite(word(drawnTypesBox)), {
	box: "every index type with every count type of an ordered family: natural, a domain over smallint, integer and bigint, a domain over a numeric and over a text, and a plain integer, each with a field of the index's type contained in the indexes and they in it; and a series over a relation keyed by one field of each type, and by two",
	situations: [],
	notes: () => [],
	program: drawnTypesProgram,
	oracle: {
		kind: "specification",
		name: "drawn(type) takes natural or a domain whose base is an integer; an ordered family's index is of its count's type; a containment pairs fields of one base carrier"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/schema/api.ts",
			original: "\ttarget: R & SeriesKey<R>,\n",
			replacement: "\ttarget: R,\n",
			why: "series takes any relation at the types, a relation keyed by two fields or by a field of no type grizzle draws among them, which its run time refuses: the refused series cells raise nothing, their directives unused; the program fails."
		},
		{
			file: "packages/engine/src/types/fields/field.ts",
			original: '\t\t\t\t\treadonly sql: "int2" | "int4" | "int8"',
			replacement: '\t\t\t\t\treadonly sql: "int8"',
			why: "drawn takes a domain over int8 alone: a family indexed by a domain over int2 or int4, metis's int4 test number among them, is refused at its drawn field; the program fails."
		},
		{
			file: "packages/engine/src/types/schema/statements.ts",
			original: "\t? IndexOfCountField<C, T, OC, N>",
			replacement: "\t? unknown",
			why: "An ordered family's index is never held to its count's type: a family indexed by one domain and counted by another, or by natural, is admitted; the program fails."
		},
		{
			file: "packages/engine/src/types/schema/statements.ts",
			original: "\t? [N] extends [DrawnNaturalIn<OC>]",
			replacement: "\t? [N] extends [DrawnIn<OC>]",
			why: "A counted family counts by any drawn field: one counted by a domain over an integer is admitted beside its natural hidden index; the program fails."
		},
		{
			file: "packages/engine/src/types/fields/field.ts",
			original:
				'\t\tUnwrittenField,\n\t\tDomained<DomainOf<F>>,\n\t\tProving<FactsOf<F>>,\n\t\tLanguaged<LanguageOf<F>> {\n\treadonly writing: "drawn"',
			replacement:
				'\t\tUnwrittenField,\n\t\tDomained<DomainOf<NaturalField>>,\n\t\tProving<FactsOf<F>>,\n\t\tLanguaged<LanguageOf<F>> {\n\treadonly writing: "drawn"',
			why: "A drawn field of a domain is of natural's domain, as every drawn field was: a field of a domain over smallint or integer is refused in a containment with it, natural's base carrier int8 against the domain's, the sides' field types differing; the program fails."
		}
	]
})
