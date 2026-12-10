/**
 * Which levels a level holds is the rule the types state (schema/levels.ts isLevelOf, types/schema/schema.ts LevelsOf),
 * read by content: a fragment is a level of the schema that lists it, and of no schema that only declares its relation,
 * nor of the listing schema read back from its Description; and a root schema built apart over another's relations is
 * no level of it, as attachments.test's child over DeliverApart is refused over Deliver at both. highestLevel names the
 * listing schema whatever order it reads the fragment and the two schemas of one content in.
 *
 * The box is level-content.fixtures.ts: each pair, and each order of the fragment and the two schemas. The oracle is
 * the rule restated.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { highestLevel } from "#compiler/schema/level.ts"
import { isLevelOf } from "#compiler/schema/levels.ts"
import {
	type Host,
	holdsFragment,
	hostContent,
	hosts,
	isListing,
	levelOrders,
	lowerContent,
	levelsOf,
	type Order
} from "#test/unit/schema/level-content.fixtures.ts"

/** A fragment is a level of a schema by the schema's content alone, however the schema holds its relation. */
export const aFragmentIsALevelOfASchemaByItsContentAlone = property.exhaust(hosts, {
	needs: {},
	situations: ["listed", "inlined", "decoded", "deciding", "apart"] satisfies ReadonlyArray<
		Reached<Host>
	>,
	check: (_, c: Case<Host>) => (host) =>
		Effect.sync(() => {
			c.note(host)
			assert.equal(
				isLevelOf(lowerContent(host), hostContent(host)),
				holdsFragment(host),
				`${host}: the fragment is a level of it exactly where the rule holds`
			)
		}),
	oracle: {
		kind: "specification",
		name: "a root level is a level of a schema that declares its relations alike and writes its statements, none of its own deciding how they are written"
	},
	box: "a fragment over a host listing it, declaring its relation, read back from its Description, or deciding how its relation is written, and a schema built apart over another's relation",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/schema/levels.ts",
			original:
				"\t\t(at) => sameLevel(at, lower) || at.fragments.some((f) => sameLevel(f, lower))\n",
			replacement: "\t\t(at) => sameLevel(at, lower)\n",
			why: "A listed fragment is no level of the schema that lists it: a program over the fragment is refused over its host, though the types admit it."
		}
	]
})

/** The highest of a fragment and two schemas of one content is the one listing the fragment, in every order. */
export const theHighestOfAFragmentAndTwoSchemasOfOneContentIsOrderFree = property.exhaust(
	levelOrders,
	{
		needs: {},
		situations: ["fragment", "listed", "inlined"] satisfies ReadonlyArray<Reached<Order[number]>>,
		check: (_, c: Case<Order[number]>) => (order) =>
			Effect.sync(() => {
				c.note(order[0])
				assert.ok(
					isListing(highestLevel(levelsOf(order))),
					`${order[0]}, ${order[1]}, ${order[2]}: the listing schema`
				)
			}),
		oracle: {
			kind: "specification",
			name: "two schemas of one content are each a level of the other, and only the listing one holds the fragment"
		},
		box: "every order of a fragment and two schemas of one content, one listing it and one declaring its relation",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/level.ts",
				original: "\tlevels.find((top) => levels.every((level) => isLevelOver(level, top)))\n",
				replacement:
					"\tlevels.every((level) => isLevelOver(level, levels.reduce((held, l) => (isLevelOver(held, l) ? l : held))))\n\t\t? levels.reduce((held, l) => (isLevelOver(held, l) ? l : held))\n\t\t: undefined\n",
				why: "The highest level found by a walk from level to level: a fragment read before the schema declaring its relation leaves the walk there, and the listing schema is missed."
			}
		]
	}
)
