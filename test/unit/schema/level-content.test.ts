/**
 * Which levels a level holds is a fact of content alone (schema/levels.ts isLevelOf): a fragment, a root level, is a
 * level of every schema some level of which declares its relations alike and writes its statements, beside none of
 * its own deciding how one of them is written, whether the schema lists the fragment, declares its relation itself or
 * is read back from its Description; so two schemas of one content (sameLevel) hold the same levels, and highestLevel
 * names one of them whatever order it reads the fragment and the two in.
 *
 * The box is level-content.fixtures.ts: each host, and each order of the fragment and the two schemas of one content.
 * The oracle is the rule restated: every host holds the fragment but the one whose key decides how its relation is
 * written, and the highest of the three is a schema of the content in every order.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { highestLevel } from "#compiler/schema/level.ts"
import { isLevelOf } from "#compiler/schema/levels.ts"
import {
	fragmentContent,
	type Host,
	holdsFragment,
	hostContent,
	hosts,
	isSchemaS,
	levelOrders,
	levelsOf,
	type Order
} from "#test/unit/schema/level-content.fixtures.ts"

/** A fragment is a level of a schema by the schema's content alone, however the schema holds its relation. */
export const aFragmentIsALevelOfASchemaByItsContentAlone = property.exhaust(hosts, {
	needs: {},
	situations: ["listed", "inlined", "decoded", "deciding"] satisfies ReadonlyArray<Reached<Host>>,
	check: (_, c: Case<Host>) => (host) =>
		Effect.sync(() => {
			c.note(host)
			assert.equal(
				isLevelOf(fragmentContent, hostContent(host)),
				holdsFragment(host),
				`${host}: the fragment is a level of it exactly where the rule holds`
			)
		}),
	oracle: {
		kind: "specification",
		name: "a root level is a level of a schema that declares its relations alike and writes its statements, none of its own deciding how they are written"
	},
	box: "a fragment's host listing it, declaring its relation, read back from its Description, or deciding how its relation is written",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/schema/levels.ts",
			original: "\treturn decidingStatement(root, statements) === undefined\n",
			replacement: "\treturn true\n",
			why: "A schema whose own key decides how a fragment's relation is written holds the fragment: a program over it would be written there under a key it never stated."
		}
	]
})

/** The highest of a fragment and two schemas of one content is one of the schemas, whatever order it reads them in. */
export const theHighestOfAFragmentAndTwoSchemasOfOneContentIsOrderFree = property.exhaust(
	levelOrders,
	{
		needs: {},
		situations: ["fragment", "listed", "inlined"] satisfies ReadonlyArray<Reached<Order[number]>>,
		check: (_, c: Case<Order[number]>) => (order) =>
			Effect.sync(() => {
				c.note(order[0])
				assert.ok(
					isSchemaS(highestLevel(levelsOf(order))),
					`${order[0]}, ${order[1]}, ${order[2]}: a schema of the content`
				)
			}),
		oracle: {
			kind: "specification",
			name: "two schemas of one content are each a level of the other and hold the fragment alike"
		},
		box: "every order of a fragment and two schemas of one content, one listing it and one declaring its relation",
		kept: [],
		kills: []
	}
)
