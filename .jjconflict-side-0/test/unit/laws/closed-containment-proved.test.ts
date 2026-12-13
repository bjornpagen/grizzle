/**
 * A containment into a closed relation that the source's types prove compiles to no check (laws/model/plan.ts
 * intoClosed, rosterPlan): a closed side holding a row at every handle its source's key field can be (ir/scalar.ts
 * closedHandles, its subset's where its type states one; ir/cells.ts holdsEvery), stated over no payload, is met by
 * every value the source's closed-id type admits, so no CHECK on the source's table states its law; a side that lacks
 * one of those handles is a ClosedCheck, one CHECK on the source. Either compiles where a level above states it over a
 * base relation (schema/own.ts #keyOf holds a closed relation's key).
 *
 * The box, exhausted: Rooms, a roster of three; Seat, a base relation whose room is a Rooms id of every handle or of a
 * subset, spelled by `only` or by `except`; Room, a closed relation of the level above holding a nonempty subset of the
 * rooms, and the level above's containment of Seat's room in Room's.
 *
 * The oracle, the specification: no CHECK states the containment's law where Room holds every room Seat's can be, and
 * one does where it lacks one of them.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite, subset } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { type ClosedSubset, closedId, int4 } from "#compiler/public/fields.ts"
import { closed, contained, on, relation, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile } from "#test/support/compile.ts"

const rooms = ["one", "two", "three"] as const

type RoomName = (typeof rooms)[number]

const Rooms = closed.ordered("ProvedRooms", rooms)

/** A case: the rooms Seat's room can be and how its type spells them, and the rooms Room holds. */
interface ProvedCase {
	readonly seat: ReadonlyArray<RoomName>
	readonly spelling: "only" | "except"
	readonly held: ReadonlyArray<RoomName>
}

const provedCases = finite<ProvedCase>((source) => ({
	seat: source.draw(subset(rooms, { min: 1, max: rooms.length })),
	spelling: source.draw(element(["only", "except"] as const)),
	held: source.draw(subset(rooms, { min: 1, max: rooms.length }))
}))

/** Seat's room as closedId states it: of every room, else of its rooms, listed or as every room but the others. */
const seatRoom = (c: ProvedCase) => {
	const [first, ...rest] = c.seat
	const [other, ...others] = Arr.filter(rooms, (room) => !c.seat.includes(room))
	if (first === undefined || other === undefined) {
		return closedId(Rooms)
	}
	const subset: ClosedSubset<typeof Rooms> =
		c.spelling === "only" ? { only: [first, ...rest] } : { except: [other, ...others] }
	return closedId(Rooms, subset)
}

/** The schema of a case: Seat below, and the level above over Room holding its rooms, with the containment. */
const aboveOf = (c: ProvedCase) => {
	const Seat = relation("ProvedSeat", { id: int4, room: seatRoom(c) }, ["id"])
	const base = schema("ClosedProved", [Rooms, Seat], [])
	const Room = closed.relation(
		"ProvedRoom",
		{ room: closedId(Rooms) },
		["room"],
		Arr.map(c.held, (room) => ({ room }))
	)
	return schema.extend(
		[base],
		"ClosedProved_1",
		[Room],
		[contained(on(Seat, "room"), on(Room, "room"))]
	)
}

type ProvedFeature =
	| "every room held, no check"
	| "every room of a subset held, no check"
	| "a room missing, one check"

/** No CHECK states a containment into a closed relation every value of its source meets; one states one that some value breaks. */
export const aContainmentIntoClosedContentTheSourcesTypesProveEmitsNoCheck = property.exhaust(
	provedCases,
	{
		needs: {},
		situations: [
			"every room held, no check",
			"every room of a subset held, no check",
			"a room missing, one check"
		],
		check: (_, k: Case<ProvedFeature>) => (c) =>
			Effect.sync(() => {
				const artifacts = succeeded(testArtifacts(aboveOf(c), testCompile))
				const checks = Arr.filter(
					artifacts.constraintLaws,
					(law) =>
						law.kind === "check" && Arr.some(law.laws, (l) => l.described.kind === "contained")
				)
				if (Arr.every(c.seat, (room) => c.held.includes(room))) {
					assert.equal(checks.length, 0, "no CHECK states a containment its source's types prove")
					k.note(
						c.held.length === rooms.length
							? "every room held, no check"
							: "every room of a subset held, no check"
					)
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
			name: "no check where Room holds every room Seat's can be, one where one of them is missing"
		},
		box: "Seat's room, of every room or a subset, contained above in Room, a closed relation of the level above holding a nonempty subset of the rooms",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\tif (proved) {\n",
				replacement: "\t\tif (false) {\n",
				why: "A containment the source's types prove is a ClosedCheck all the same: a CHECK on Seat states a law no row can break."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\t\t\t\tclosedHandles(source.type),\n",
				replacement: "\t\t\t\t\tclosedHandles(target.type),\n",
				why: "The side read as covering its target's every handle, not the source's: Seat's room of a subset Room holds every room of, Room short of the roster, is a ClosedCheck."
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
