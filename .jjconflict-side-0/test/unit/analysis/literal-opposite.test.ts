/**
 * A bare literal opposite a column takes the column's type as written, wherever it meets one: a select() side's
 * selection, a rule's match binding a containment reads, a read's match binding, a negated match's, and a predicate's
 * operand by `eq`, `between` and `in` (literal-opposite.fixtures.ts places). It compiles where the type holds it, and is
 * refused at compile, MalformedDescription naming the literal and the type, where it has more digits than the type
 * holds (README, Arithmetic: "A bare literal takes its term's type ... and is refused where it has more digits than that
 * type holds"; scalar/compute/literal.ts comparedRounding). It is never rounded: PostgreSQL resolves `x = '1.25'`
 * at numeric of no typmod and compares exactly, coercing to a typmod only on assignment, so 1.25 rounded to a
 * numeric(5, 1) x's 1.3 would select rows the comparison never does. Before, three readings held: the selector, a match
 * binding and a negated match's rounded 1.25 to 1.3, and a predicate compared it exactly, so a containment into a rule
 * binding x to 1.25 lowered to a foreign key at 1.3 and committed A(1) beside B(1, 1.3), a row the rule never holds.
 *
 * Every place reads a compared literal in one pass (scalar/compute/literal.ts literalAt `compared`), so one literal
 * has one refusal wherever it stands: before, a selection, a containment's match binding and a read's match binding
 * read it first as a stored value, rounded to the column's scale, so 99999.9 and Infinity at numeric(5, 1) were
 * refused there as host prose ("a value that fits numeric(5,1) once rounded to its scale", "a finite value") where a
 * predicate refused them as literalOutside.
 *
 * Oracle: the README's rule for a bare literal, over each place and each literal of the box: 1.3, a value of
 * numeric(5, 1) as written, and 0.5, a value of real, compile; 1.25, 99999.9, 0.1 and 16777217, which numeric(5, 1)
 * and real would round into themselves or past which they hold no digits, are refused for their digits; Infinity, past
 * numeric(5, 1)'s range, is refused as outside it, and 1e40 as no value of real, by its builder.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	expectedOf,
	type LiteralForm,
	literals,
	type Place,
	type Placed,
	places,
	verdictOf
} from "#test/unit/analysis/literal-opposite.fixtures.ts"

/** Each place at each literal. */
const placedGen: Gen<Placed> = (source) => ({
	place: source.draw(element(places)),
	literal: source.draw(element(literals))
})

type Feature = `${Place} at ${LiteralForm}`

/** A bare literal opposite a column takes the column's type as written: compiled where the type holds it, refused for its digits where it has more than the type holds, at every place it meets a column. */
export const aBareLiteralOppositeAColumnTakesTheColumnsTypeAsWrittenCompiledWhereTheTypeHoldsItRefusedForItsDigitsWhereItHasMoreThanTheTypeHoldsAtEveryPlaceItMeetsAColumn =
	property.exhaust(finite(placedGen), {
		box: "each place a bare literal meets a numeric(5, 1) column, at 1.3, 1.25, 99999.9 and Infinity, and a real column, at 0.5, 0.1, 16777217 and 1e40",
		needs: {},
		situations: Arr.flatMap(places, (place) =>
			Arr.map(literals, (literal): Feature => `${place} at ${literal}`)
		) satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (placed) =>
			Effect.sync(() => {
				c.note(`${placed.place} at ${placed.literal}`)
				const verdict = verdictOf(placed)
				const expected = expectedOf(placed)
				assert.equal(
					verdict.kind,
					expected,
					`${placed.place} at ${placed.literal}: ${verdict.kind === "refused otherwise" ? verdict.message : verdict.kind}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "README's rule for a bare literal: it takes its term's type, and is refused where it has more digits than that type holds"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/literal.ts",
				original: "\t\tResult.mapError(parseNumeric(d, typmod), (fault) =>\n",
				replacement:
					'\t\tResult.mapError((parseNumeric(d, typmod).ok || parseNumeric(d, typmod).error !== "numericScale" ? parseNumeric : normalizeNumeric)(d, typmod), (fault) =>\n',
				why: "A bare decimal of more digits than its numeric(p, s) column holds is accepted: 1.25 compiles at every place, a read comparing exactly and a binding rounded to 1.3."
			},
			{
				file: "packages/engine/src/scalar/compute/literal.ts",
				original: "\t\tResult.mapError(parseReal(x), () =>",
				replacement: "\t\tResult.mapError(toReal(x), () =>",
				why: "A bare number no real holds is accepted opposite a real column: 0.1 compiles, rounded to binary32's nearest where the comparison reads it exactly."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original:
					'\t\t\tconst literal = this.cx.schema.literal(\n\t\t\t\te.value,\n\t\t\t\tcolumn.type,\n\t\t\t\tloc,\n\t\t\t\tthis.cx.patterns,\n\t\t\t\t"compared"\n\t\t\t)\n',
				replacement:
					'\t\t\tconst literal = this.cx.schema.literal(\n\t\t\t\te.value,\n\t\t\t\tcolumn.type,\n\t\t\t\tloc,\n\t\t\t\tthis.cx.patterns,\n\t\t\t\t"stored"\n\t\t\t)\n',
				why: "A match binding rounds a bare literal to its column's type: a read binding x to 1.25 compiles to x = 1.3::numeric(5, 1)."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					'\t\t\tif (role === "compare") {\n\t\t\t\tthis.asWritten(desc.value, against, at)\n\t\t\t}\n',
				replacement: "",
				why: "A predicate's bare operand is held to no type: a read's x = 1.25 compiles, comparing exactly a value x never holds."
			},
			{
				file: "packages/engine/src/scalar/compute/literal.ts",
				original: '\t\tcase "numeric": {\n\t\t\tif (typeof value === "number") {\n',
				replacement: '\t\tcase "numeric": {\n\t\t\tif (typeof value !== "bigint") {\n',
				why: "A numeric literal admitted only as a bigint, as an int8's is (scalar/compute/literal.ts literalOf; the census's operator mutant b39501fcb9 swapped the int8 and numeric arms, which does not parse, and survived in its typed form on the oracle runner's case interruption, which types no literal): a decimal literal opposite a numeric column is refused; the property fails."
			}
		]
	})
