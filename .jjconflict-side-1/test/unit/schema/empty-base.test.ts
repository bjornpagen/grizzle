/**
 * The empty level is no base (schema/schema.ts basesOf, schema/api.ts NoEmptyBase): schema.extend([schema.empty], ...),
 * alone or beside a root, is refused by the rule the types name, where a root of no relation, a schema of its own name,
 * is a base as any root is. The box is the three lists of bases. Oracle: the rule restated, the empty level below every root and the base of none.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { throwsRefused } from "#test/support/assert.ts"

const R = relation("R", { id: int4 }, ["id"])

type Base = "schema.empty" | "schema.empty beside a root" | "a root of no relation"

/** The empty level is refused as a base, and a root of no relation admitted as one. */
export const theEmptyLevelIsTheBaseOfNoLevel = property.exhaust(
	finite((source) =>
		source.draw(
			element(["schema.empty", "schema.empty beside a root", "a root of no relation"] as const)
		)
	),
	{
		needs: {},
		situations: ["schema.empty", "schema.empty beside a root", "a root of no relation"],
		check: (_, k: Case<Base>) => (base) =>
			Effect.sync(() => {
				k.note(base)
				if (base === "a root of no relation") {
					assert.equal(schema.extend([schema("Nothing", [], [])], "Over", [R], []).name, "Over")
					return
				}
				const e = throwsRefused(
					() =>
						Reflect.apply(schema.extend, undefined, [
							base === "schema.empty" ? [schema.empty] : [schema("Nothing", [], []), schema.empty],
							"Over",
							[R],
							[]
						]),
					"Refused"
				)
				assert.equal(
					e.reason.refusal,
					"schema.extend extends a schema: the empty level is below every root, the base of none"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the empty level is below every root, the base of none"
		},
		box: "schema.empty alone, schema.empty beside a root, and a root of no relation, each as schema.extend's bases",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\tif (entries.some((e) => e.desc.name === emptyLevelName)) {\n",
				replacement: '\tif (entries.some((e) => e.desc.name === "")) {\n',
				why: "schema.extend takes the empty level for a root: schema.extend([schema.empty], ...) builds a level over it."
			}
		]
	}
)
