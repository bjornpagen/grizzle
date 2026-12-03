/**
 * A key law's order orders the index that holds it, over a stored derived relation's table as over every table
 * (laws/model/plan.ts storedKey): a key law over fields the relation's definition proves no key of is a unique index of
 * its own in the law's order, beside the table's primary key, which its unit leads, so a read that seeks the law's order
 * (DECIDE7's prefix proof) finds an index of it. A key the definition proves is no law (analysis/theory/laws.ts `#key`),
 * held by the table's own index.
 *
 * The box is declared-key-order.fixtures.ts: a document's places in the unit of the document, Placed, each place's value,
 * stored at (doc, at), and a key law over Placed stating (doc, v) or (v, doc). The oracle is the rule restated: the
 * table's keys, read off the installation's statements, are its primary key (doc, at) and the law's key in the order
 * the law states it.
 *
 * Features: each order.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { succeeded } from "#test/support/assert.ts"
import { owning } from "#test/support/policy.ts"
import {
	columnOf,
	fieldsOf,
	keysOn,
	type Order,
	orderCase,
	schemaOf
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
					compileInstallation(owned, installOptions(owned)),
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
					'\t\t\tcolumns: mapNonEmpty(side.terms, (t): PlannedColumn => ({ kind: "field", field: t.column }))\n',
				replacement:
					'\t\t\tcolumns: mapNonEmpty(side.terms.toSorted((a, b) => a.column.position - b.column.position), (t): PlannedColumn => ({ kind: "field", field: t.column }))\n',
				why: "A key law over a stored relation is a unique index over its fields in their heading's order, not the law's: the law's order has no index, so a read seeking it finds none."
			}
		]
	}
)
