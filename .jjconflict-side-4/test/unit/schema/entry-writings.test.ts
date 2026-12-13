/**
 * A query entry's writability by who writes each field of its target (schema/entry.ts writableEntry, FieldWriter): a
 * field its caller writes is in the head or fixed, and refused unfixed where the entry leaves it out; a field the
 * database writes, generated, the clock's instant or a place, is in the head or nowhere, never fixed by a literal, and
 * in the head it stands written, never free, so the role holds no column UPDATE on it (physical/ddl/roles.ts
 * takesUpdate).
 *
 * The box, exhausted: T(k, x), keyed by k, x of each writing (caller, generated over k, instant, a place last in the
 * key (k, x)), each entry over T naming k in its head and x in the head, left out, or bound to a literal (a place's 0,
 * any other's 1; the instant has no literal, a value the database alone writes). Oracle: the rule above, restated.
 *
 * Features: each writing with each use.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { relation } from "#compiler/public/dynamic.ts"
import { generated, instant, int4, place } from "#compiler/public/fields.ts"
import { queryOver, queryValueDesc, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { writableEntry } from "#compiler/schema/entry.ts"
import { schemaBuilder as schema, schemaDescOf } from "#compiler/schema/schema.ts"
import {
	type Cell,
	type Feature,
	instantUses,
	uses,
	type Writer,
	writers
} from "#test/unit/schema/entry-writings.fixtures.ts"

/** T of the cell's writing. */
const targetOf = (writer: Writer) => {
	switch (writer) {
		case "caller":
			return relation("T", { k: int4, x: int4 }, ["k"])
		case "generated":
			return relation.generated("T", { k: int4 }, ["k"], (row) => ({ x: generated(int4, row.k) }))
		case "instant":
			return relation("T", { k: int4, x: instant }, ["k"])
		case "place":
			return relation("T", { k: int4, x: place }, ["k", "x"])
	}
}

/** The verdict the rule gives: x's head standing, a fixed x, or the refusal's reason. */
type Verdict =
	| {
			readonly kind: "writable"
			readonly x: string | undefined
			readonly fixed: ReadonlyArray<string>
	  }
	| { readonly kind: "refused"; readonly reason: string }

const expected = ({ writer, use }: Cell): Verdict => {
	const caller = writer === "caller"
	switch (use) {
		case "head":
			return {
				kind: "writable",
				x: writer === "place" ? "keyed" : caller ? "free" : "written",
				fixed: []
			}
		case "omitted":
			return caller
				? { kind: "refused", reason: "fieldNotFixed" }
				: { kind: "writable", x: undefined, fixed: [] }
		case "literal":
			return caller
				? { kind: "writable", x: undefined, fixed: ["x"] }
				: { kind: "refused", reason: "fixesWrittenField" }
	}
}

const cells = finite((source): Cell => {
	const writer = source.draw(element(writers))
	return {
		writer,
		use: source.draw(element(writer === "instant" ? instantUses : uses))
	}
})

/** A query entry's fields of T are fixed, left out or in the head by who writes each, as the rule states. */
export const aQueryEntrysFieldsOfItsTargetAreFixedLeftOutOrInTheHeadByWhoWritesEach =
	property.exhaust(cells, {
		needs: {},
		situations: Arr.flatMap(writers, (w) =>
			Arr.flatMap(w === "instant" ? instantUses : uses, (u): ReadonlyArray<Feature> => [
				`${w} ${u}`
			])
		) satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (cell) =>
			Effect.sync(() => {
				c.note(`${cell.writer} ${cell.use}`)
				const T = targetOf(cell.writer)
				const S = schema("S", [T], [], [])
				const entry = queryOver(S).rule((r: RuleValue) => {
					const { k, x } = varsOver(T, "t")
					switch (cell.use) {
						case "head":
							return r.match(T, { k, x }).find({ k, x })
						case "omitted":
							return r.match(T, { k }).find({ k })
						case "literal":
							return r.match(T, { k, x: cell.writer === "place" ? 0n : 1 }).find({ k })
					}
				})
				const analysed = writableEntry(defined(schemaDescOf(S), "S's Description"), {
					name: "E",
					query: defined(queryValueDesc(entry), "E's Description")
				})
				const actual: Verdict = analysed.ok
					? {
							kind: "writable",
							x: analysed.value.head.get("x")?.kind,
							fixed:
								analysed.value.kind === "filtered"
									? Arr.map(analysed.value.fixed, (f) => f.field)
									: []
						}
					: { kind: "refused", reason: analysed.error.reason.kind }
				assert.deepEqual(actual, expected(cell), `${cell.writer} ${cell.use}`)
			}),
		oracle: {
			kind: "specification",
			name: "schema/entry.ts writableEntry's rule by who writes a field (FieldWriter), restated"
		},
		box: "T(k, x) keyed by k, x written by its caller, generated, the instant or a place last in (k, x), x in the head, left out or bound to a literal",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/entry.ts",
				original:
					'\t\tif (writer !== "caller") {\n\t\t\treturn refused(name, { kind: "fixesWrittenField", field })\n\t\t}\n',
				replacement: "",
				why: "A literal fixes a field the database writes, so a write through the entry would fill a generated column or a place."
			},
			{
				file: "packages/engine/src/schema/entry.ts",
				original: '\tgenerated: "database",\n\tinstant: "database",\n',
				replacement: '\tgenerated: "caller",\n\tinstant: "caller",\n',
				why: "A generated or instant field is its caller's, as family alone held: an entry leaving it out is refused unfixed, and one in the head stands free, so its role takes column UPDATE on it."
			}
		]
	})
