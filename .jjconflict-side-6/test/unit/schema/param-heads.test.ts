/**
 * A parameter projected in a head is described at its declared type, as a constant is (QTI-service's putForbidden,
 * keptWithdrawal, clearingWithdrawal, facetedOf's kind pin and the list drivers): a query projecting it describes, and
 * bound as a source its heading's attribute is the parameter's own type, never one inferred from it.
 *
 * Oracle: the specification, rule.ts projectionHeading's JSDoc.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Kind = g.unorderedEnumeration("Kind", ["open", "shut"])
const Item = g.relation("Item", { id: g.int8, kind: Kind.one }, (i) => [i.id])
const L = g.schema("Params", [Item], [])

/** The items of one kind, the kind pinned by the parameter and projected beside them. */
const ofKind = g
	.query("ofKind", L)
	.params({ kind: Kind.one })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id, kind: p.kind }).project({ id: i.id, kind: p.kind })
	})

const cases = ["a parameter in a head"] as const

export const aProjectedParameterIsItsDeclaredType = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				const described = descOf(repoRoot, [
					{ module: "params.schema.ts", export: "L", value: L },
					{ module: "params.schema.ts", export: "Kind", value: Kind },
					{ module: "params.schema.ts", export: "ofKind", value: ofKind }
				])
				assert.ok(described.kind !== "refused", "the query projecting its parameter is described")
				const bound = ofKind.bind({ kind: Kind.value.open })
				assert.ok(
					bound.heading.kind.type === Kind.one.type,
					"bound, its heading's kind is the parameter's declared type"
				)
			}),
		oracle: { kind: "specification", name: "rule.ts projectionHeading's JSDoc" },
		box: "a query projecting a parameter of an enumeration's type, and that query bound",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/query.ts",
				original: "				type: spec.type\n",
				replacement: '				type: () => ({ kind: "inferred" })\n',
				why: "A projected parameter is inferred where its type is declared, so a reader binds it at a guess."
			}
		]
	}
)
