/**
 * A field's lexical form is admitted once, where lexicalForm first reads the field (public/text.ts lexicalForms): its
 * admission builds and minimizes its pattern's automaton (scalar/regex/pattern.ts Pattern.ofForm, ir/pattern.ts
 * admitSpelling), so a schema that guards parses of one field in many places reads the one Pattern after (pantry's Qti
 * schema: lexicalForm(int8) four times and lexicalForm(int4) twice, 38 ms of its load's CPU in six admissions of two
 * forms).
 *
 * The box is exhausted: a field of each type with a lexical form a literal starts an accumulated field at, int2, int4,
 * int8, numeric(4, 1), float8, bool and date, read by lexicalForm once or three times. Each case's field is an
 * accumulated field made for it, so no case before it read the field.
 *
 * Oracle: the counted calls of admitSpelling, one whatever the reads, and lexicalForm's JSDoc: each read the one
 * Pattern, its source the form's own (scalar/lexical.ts formSource).
 */
import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	accumulated,
	bool,
	date,
	float8,
	int2,
	int4,
	int8,
	Numeric,
	numeric
} from "#compiler/public/fields.ts"
import { lexicalForm } from "#compiler/public/text.ts"
import { formSource, type LexicalTarget } from "#compiler/scalar/lexical.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"

/** A type with a lexical form, its form's target, and a value an accumulated field of it starts at. */
const types = [
	{ name: "int2", target: { kind: "integer", carrier: "int2" }, field: () => accumulated(int2, 0) },
	{ name: "int4", target: { kind: "integer", carrier: "int4" }, field: () => accumulated(int4, 0) },
	{
		name: "int8",
		target: { kind: "integer", carrier: "int8" },
		field: () => accumulated(int8, 0n)
	},
	{
		name: "numeric(4, 1)",
		target: { kind: "decimal", typmod: { precision: 4, scale: 1 } },
		field: () => accumulated(numeric(4, 1), Numeric.of("0"))
	},
	{ name: "float8", target: { kind: "double" }, field: () => accumulated(float8, 0) },
	{ name: "bool", target: { kind: "boolean" }, field: () => accumulated(bool, false) },
	{ name: "date", target: { kind: "date" }, field: () => accumulated(date, "2000-01-01") }
] as const satisfies ReadonlyArray<{
	readonly name: string
	readonly target: LexicalTarget
	readonly field: () => Parameters<typeof lexicalForm>[0]
}>

/** A case: the field's type, and how many times lexicalForm reads the field. */
interface FormCase {
	readonly type: (typeof types)[number]
	readonly reads: 1 | 3
}

const formCases = finite<FormCase>((source) => ({
	type: source.draw(element(types)),
	reads: source.draw(element([1, 3] as const))
}))

/** The admission a lexical form's pattern is made by (Pattern.ofForm). */
const admissions = Object.freeze({
	admitted: {
		file: "packages/engine/src/ir/pattern.ts",
		name: "admitSpelling"
	} satisfies CountedFunction
})

/**
 * A field's lexical form is admitted once, where lexicalForm first reads the field, and each read after is the one
 * Pattern, its source the form's own.
 *
 * Budget: one admission of a pattern (admitSpelling) for a field lexicalForm reads once or three times.
 */
export const aFieldsLexicalFormIsAdmittedOnceWhereLexicalFormFirstReadsTheField = property.exhaust(
	formCases,
	{
		box: "a fresh accumulated field of int2, int4, int8, numeric(4, 1), float8, bool or date, read by lexicalForm once or three times",
		needs: { calls: callCounting },
		situations: [],
		check: () => (c) =>
			Effect.map(
				callCounts(
					Effect.sync(() => {
						const field = c.type.field()
						const first = lexicalForm(field)
						return { first, rest: Array.from({ length: c.reads - 1 }, () => lexicalForm(field)) }
					}),
					admissions
				),
				([{ first, rest }, counts]) => {
					assert.equal(
						counts.admitted,
						1,
						`${c.type.name}'s form admitted once in ${String(c.reads)} reads`
					)
					assert.equal(first.source, formSource(c.type.target), `${c.type.name}'s form is its own`)
					assert.ok(
						Arr.every(rest, (read) => read === first),
						`each read of ${c.type.name}'s field is the one Pattern`
					)
				}
			),
		oracle: {
			kind: "specification",
			name: "lexicalForm's JSDoc: a field's form admitted once, where lexicalForm first reads the field, its source the form's own (formSource)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/public/text.ts",
				original: "\treturn lexicalForms.getOrInsertComputed(type, () => Pattern.ofForm(target))\n",
				replacement: "\treturn Pattern.ofForm(target)\n",
				why: "A field's form is admitted at every read, its automaton built and minimized each time: admitSpelling counted once per read."
			}
		]
	}
)
