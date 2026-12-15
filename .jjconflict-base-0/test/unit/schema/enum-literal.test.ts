/**
 * An enumeration's literal is typed by the enumeration, never as a bare text: `Reason.value.late` describes as
 * `{ kind: "typed", type: { kind: "enum", name: "Reason", only: { kind: "every" } }, text: "late" }` wherever it stands,
 * so a derived head built of such literals (qti-pie's registry OutsideProfile `reason`, refused GZ0205 "expected
 * enum(ordered, ProfileReason), found text") and a cond's arms are the enumeration, as a refinement's literal is the
 * refinement (refinement-literal.test.ts).
 *
 * Oracle: the specification, enumerationOf's `member` in packages/schema/src/schema.ts (74ea9723).
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Reason = g.enumeration("Reason", ["early", "late"])
const Visit = g.relation("Visit", { id: g.int8, minutes: g.int8, reason: Reason.one }, (v) => [
	v.id
])
const judged = g.tupleConstraint("judged", g.hidden, Visit, (v) =>
	g.eq(v.reason, g.cond(g.gt(v.minutes, 10n), Reason.value.late, Reason.value.early))
)
const L = g.schema("Visits", [Visit], [judged])

/** Every literal value anywhere in a described node. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const literalsIn = (node: unknown): ReadonlyArray<D.Value> => {
=======
const literalsIn = (node: unknown): ReadonlyArray<unknown> => {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const literalsIn = (node: unknown): ReadonlyArray<unknown> => {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const literalsIn = (node: unknown): ReadonlyArray<unknown> => {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if (Arr.isArray(node)) {
		return Arr.flatMap(node, literalsIn)
	}
	if (typeof node !== "object" || node === null) {
		return []
	}
	const record: Readonly<Record<string, unknown>> = { ...node }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	const own: ReadonlyArray<D.Value> =
		record["kind"] === "literal" && typeof record["value"] === "object"
			? [record["value"] as D.Value]
			: []
=======
	const own: ReadonlyArray<unknown> =
		record["kind"] === "literal" && typeof record["value"] === "object" ? [record["value"]] : []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	const own: ReadonlyArray<unknown> =
		record["kind"] === "literal" && typeof record["value"] === "object" ? [record["value"]] : []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	const own: ReadonlyArray<unknown> =
		record["kind"] === "literal" && typeof record["value"] === "object" ? [record["value"]] : []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	return [...own, ...Arr.flatMap(Rec.values(record), literalsIn)]
}

const reasonOf = (text: string): D.Value => ({
	kind: "typed",
	type: { kind: "enum", name: "Reason", only: { kind: "every" } },
	text
})

const cases = ["a cond of two values of the enumeration"] as const
type Case = (typeof cases)[number]

export const anEnumerationsLiteralIsTypedByTheEnumeration = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (_c: Case) =>
			Effect.sync(() => {
				const described = descOf(repoRoot, [{ module: "visits.schema.ts", export: "L", value: L }])
				assert.ok(described.kind !== "refused", "the schema is described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const literals = literalsIn(input.description)
				assert.deepEqual(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					Arr.filter(literals, (v): boolean => v.kind !== "integer"),
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					Arr.filter(
						literals,
						(v): boolean =>
							typeof v !== "object" || v === null || Reflect.get(v, "kind") !== "integer"
					),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					[reasonOf("late"), reasonOf("early")],
					"each value of Reason is a literal typed by Reason"
				)
			}),
		oracle: {
			kind: "specification",
			name: "enumerationOf's member in packages/schema/src/schema.ts"
		},
		box: "two values of an enumeration as a cond's arms beside a column of it",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original:
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					'(l) => ({ kind: "typed", text: v, type: { kind: "enum", name: l.ref(ref), only: { kind: "every" } } }),',
				replacement: '() => ({ kind: "text", text: v }),',
=======
					'\t\t\t(l) => ({\n\t\t\t\tkind: "typed",\n\t\t\t\ttext: v,\n\t\t\t\ttype: { kind: "enum", name: l.ref(ref), only: { kind: "every" } }\n\t\t\t}),\n',
				replacement: '\t\t\t() => ({ kind: "text", text: v }),\n',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					'\t\t\t(l) => ({\n\t\t\t\tkind: "typed",\n\t\t\t\ttext: v,\n\t\t\t\ttype: { kind: "enum", name: l.ref(ref), only: { kind: "every" } }\n\t\t\t}),\n',
				replacement: '\t\t\t() => ({ kind: "text", text: v }),\n',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					'\t\t\t(l) => ({\n\t\t\t\tkind: "typed",\n\t\t\t\ttext: v,\n\t\t\t\ttype: { kind: "enum", name: l.ref(ref), only: { kind: "every" } }\n\t\t\t}),\n',
				replacement: '\t\t\t() => ({ kind: "text", text: v }),\n',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "The literal decays to a bare text, so a head of it is text, not the enumeration (GZ0205)."
			}
		]
	}
)
