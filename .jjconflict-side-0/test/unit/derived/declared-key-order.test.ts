/**
 * A key law's order orders the index that holds it, over a stored derived relation's table as over every table
 * (laws/model/plan.ts storedKey): a key law over fields the relation's definition proves no key of is a unique index of
 * its own in the law's order, beside the table's primary key, which its unit leads, so a read that seeks the law's order
 * (DECIDE7's prefix proof) finds an index of it. A key the definition proves is no law (analysis/theory/laws.ts `#key`),
 * held by the table's own index.
 *
 * The box is declared-key-order.fixtures.ts: a document's places in the unit of the document, Placed, each place's value,
 * stored at (doc, at), read by Reader besides its laws so a table serves it, and a key law over Placed stating (doc, v)
 * or (v, doc). The oracle is the rule restated: the
 * table's keys, read off the installation's statements, are its primary key (doc, at) and the law's key in the order
 * the law states it.
 *
 * Its index is judged as every UNIQUE the law model plans: a key law over a stored relation's text of no byte bound is
 * refused when the schema compiles, UnrepresentableKey naming the key and the text, where PostgreSQL would refuse the
 * upkeep's first insert whose entry outgrew it (54000); the same key over a bounded text installs.
 *
 * Features: each order; each value text.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { refused, refusedKey, succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"
import {
	columnOf,
	fieldsOf,
	keysOn,
	type Order,
	orderCase,
	schemaOf,
	textSchemaOf,
	type ValueText,
	valueTexts
} from "#test/unit/derived/declared-key-order.fixtures.ts"

type OrderFeature = `order ${Order}`

/** A key law over a stored derived relation is held by an index in the law's order. */
export const aKeyLawOverAStoredDerivedRelationIsHeldByAnIndexInTheLawsOrder = property.exhaust(
	finite(orderCase),
	{
		needs: {},
		situations: ["order doc, v", "order v, doc"] satisfies ReadonlyArray<Reached<OrderFeature>>,
		check: (_, c: Case<OrderFeature>) => (order) =>
			Effect.sync(() => {
				const owned = owning(schemaOf(order))
				const installation = succeeded(
					fixtureInstallation(owned, installOptions(owned, testKey, "pinned")),
					"the installation compiles"
				)
				const placed = installation.checked.canonicalOf("Placed")
				assert.equal(placed.holding.kind, "stored", "Placed is stored")
				const table = identifierOf(identity.view(placed.digest))
				const declared = Arr.join(Arr.map(fieldsOf(order), columnOf), ", ")
				const primary = Arr.join(Arr.map(["doc", "at"], columnOf), ", ")
				assertThat(
					keysOn(installation, table),
					setOf([primary, declared]),
					"the table's primary key, led by its unit, and the law's key in the law's order"
				)
				c.note(`order ${order}`)
			}),
		oracle: {
			kind: "specification",
			name: "laws/model/plan.ts storedKey: a key law over a stored derived relation's fields, which its definition proves no key of, is a unique index of its own over them in the law's order, beside its table's primary key"
		},
		box: "a stored relation of each place's value at (doc, at), and a key law over its (doc, v) in either order",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					'\t\tmapNonEmpty(d.fields, (field): PlannedColumn => ({ kind: "field", field })),\n',
				replacement:
					'\t\tmapNonEmpty(d.fields.toSorted((a, b) => a.position - b.position), (field): PlannedColumn => ({ kind: "field", field })),\n',
				why: "A key law over a stored relation is a unique index over its fields in their heading's order, not the law's: the law's order has no index, so a read seeking it finds none."
			}
		]
	}
)

type TextFeature = `value ${ValueText}`

/** A key law over a stored derived relation's text of no byte bound is refused as UnrepresentableKey; over a bounded one it installs. */
export const aKeyLawOverAStoredDerivedRelationsTextOfNoByteBoundIsRefusedAsUnrepresentableKey =
	property.exhaust(
		finite((s) => s.draw(element(valueTexts))),
		{
			needs: {},
			situations: ["value unbounded", "value bounded"] satisfies ReadonlyArray<
				Reached<TextFeature>
			>,
			check: (_, c: Case<TextFeature>) => (text) =>
				Effect.sync(() => {
					const owned = owning(textSchemaOf(text))
					const compiled = fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
					c.note(`value ${text}`)
					if (text === "bounded") {
						succeeded(compiled, "a key law over a bounded text installs")
						return
					}
					const refusal = refusedKey(
						refused(compiled, "UnrepresentableKey", "the key law over a text of no byte bound")
					)
					assert.deepEqual(
						refusal.kind === "lawIndex" ? refusal.index : refusal.kind,
						{ kind: "key", side: { relation: "Placed", rows: "every", terms: ["doc", "v"] } },
						"the refusal names the key law"
					)
					assert.equal(
						refusal.fault.kind,
						"unboundedText",
						"its fault is the text of no byte bound"
					)
				}),
			oracle: {
				kind: "specification",
				name: "docs/limits.md Keys and indexes: a key whose entry no B-tree holds, a text of no byte bound among them, is refused when the schema compiles as UnrepresentableKey"
			},
			box: "a stored relation of each place's text value at (doc, at), and a key law over its (doc, v), the text bounded or not",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/plan.ts",
					original:
						'\tjudgeEntry(keys, columns, index, loc)\n\treturn { kind: "Unique", relation, columns }\n',
					replacement: '\treturn { kind: "Unique", relation, columns }\n',
					why: "A UNIQUE the law model plans goes unjudged: a key law over a stored relation's text of no byte bound installs, and the upkeep's insert of a long value fails with 54000."
				}
			]
		}
	)
