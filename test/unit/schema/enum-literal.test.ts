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
const literalsIn = (node: unknown): ReadonlyArray<unknown> => {
	if (Arr.isArray(node)) {
		return Arr.flatMap(node, literalsIn)
	}
	if (typeof node !== "object" || node === null) {
		return []
	}
	const record: Readonly<Record<string, unknown>> = { ...node }
	const own: ReadonlyArray<unknown> =
		record["kind"] === "literal" && typeof record["value"] === "object" ? [record["value"]] : []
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
					Arr.filter(
						literals,
						(v): boolean =>
							typeof v !== "object" || v === null || Reflect.get(v, "kind") !== "integer"
					),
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
					'\t\t\t(l) => ({\n\t\t\t\tkind: "typed",\n\t\t\t\ttext: v,\n\t\t\t\ttype: { kind: "enum", name: l.ref(ref), only: { kind: "every" } }\n\t\t\t}),\n',
				replacement: '\t\t\t() => ({ kind: "text", text: v }),\n',
				why: "The literal decays to a bare text, so a head of it is text, not the enumeration (GZ0205)."
			}
		]
	}
)
