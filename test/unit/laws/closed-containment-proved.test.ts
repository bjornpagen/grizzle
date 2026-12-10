/**
 * A containment into a closed relation that the source's types prove compiles to no check (laws/model/plan.ts
 * intoClosed, rosterPlan): a closed side holding a row at every live handle of its key's roster, stated over no payload,
 * is met by every value the source's closed-id domain admits, so no CHECK on the source's table states its law; a side
 * that lacks a handle is a ClosedCheck, one CHECK on the source. Either compiles where a level above states it over a
 * base relation (schema/own.ts #keyOf holds a closed relation's key).
 *
 * The box: Rooms, a roster of one and two; Seat, a base relation whose room is a Rooms id; Room, a closed relation of the
 * level above holding room one alone or both, and the level above's containment of Seat's room in Room's.
 *
 * The oracle, the specification: no CHECK states the containment's law where Room holds both rooms, and one does where it
 * holds room one alone.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { closed, contained, on, relation, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile } from "#test/support/compile.ts"

const Rooms = closed.ordered("ProvedRooms", ["one", "two"] as const)

const Seat = relation("ProvedSeat", { id: int4, room: closedId(Rooms) }, ["id"])

const base = schema("ClosedProved", [Rooms, Seat], [])

/** The level above over Room holding `held`, and its containment of Seat's room in Room's. */
const aboveOf = (held: ReadonlyArray<"one" | "two">) => {
	const Room = closed.relation(
		"ProvedRoom",
		{ room: closedId(Rooms) },
		["room"],
		Arr.map(held, (room) => ({ room }))
	)
	return schema.extend(
		[base],
		"ClosedProved_1",
		[Room],
		[contained(on(Seat, "room"), on(Room, "room"))]
	)
}

type ProvedFeature = "every room held, no check" | "a room missing, one check"

/** No CHECK states a containment into a closed relation every value of its source meets; one states one that some value breaks. */
export const aContainmentIntoClosedContentTheSourcesTypesProveEmitsNoCheck = property.exhaust(
	finite((source) => source.draw(element(["both", "one"] as const))),
	{
		needs: {},
		situations: ["every room held, no check", "a room missing, one check"],
		check: (_, k: Case<ProvedFeature>) => (held) =>
			Effect.sync(() => {
				const artifacts = succeeded(
					testArtifacts(aboveOf(held === "both" ? ["one", "two"] : ["one"]), testCompile)
				)
				const checks = Arr.filter(
					artifacts.constraintLaws,
					(c) => c.kind === "check" && Arr.some(c.laws, (l) => l.described.kind === "contained")
				)
				if (held === "both") {
					assert.equal(checks.length, 0, "no CHECK states a containment its source's types prove")
					k.note("every room held, no check")
				} else {
					assert.equal(
						checks.length,
						1,
						"one CHECK on Seat states the containment Room's content narrows"
					)
					k.note("a room missing, one check")
				}
			}),
		oracle: {
			kind: "specification",
			name: "no check where every room is held, one where a room is missing"
		},
		box: "Seat's room contained above in Room, a closed relation of the level above holding both rooms or room one alone",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\tif (proved) {\n",
				replacement: "\t\tif (false) {\n",
				why: "A containment the source's types prove is a ClosedCheck all the same: a CHECK on Seat states a law no row can break."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: '\t\t\tcase "closedRelation":\n\t\t\t\treturn held(desc.key)\n',
				replacement: '\t\t\tcase "closedRelation":\n\t\t\t\treturn false\n',
				why: "A closed relation's key is no key a containment from a lower relation lands on, so the level above's containment into Room is refused at compile."
			}
		]
	}
)
