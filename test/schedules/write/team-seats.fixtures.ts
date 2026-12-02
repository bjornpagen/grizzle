/** What the property of team-seats.test.ts reads: its schemas, its space and its helpers. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	login,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { rigTemplate } from "#test/support/schedules/rig.ts"

/** A team, keyed by its number; under the unit Squad at it, or in no unit, its derived unit its own row. */
export const Team = relation("Team", { team: int4 }, ["team"])

/** A seat, keyed by its id, its crew a foreign key into Team's key, outside every unit (a field `team` would put it
 * under Squad). */
export const Seat = relation("Seat", { id: int4, crew: int4 }, ["id"])

/** The relation a held call inserts last, which the owner's SHARE lock holds it at. */
export const Gate = relation("Gate", { n: int4 }, ["n"])

/** The most seats `seat` lets a team hold. */
export const seatsPerTeam = 2

/**
 * The schema, Team under the unit Squad where `squad`, Seat's crew contained in Team's team, and the role `writer`,
 * which inserts Seat and Gate. Its login `server` serves `seat`, inserting a Seat at :team where the team holds fewer
 * than seatsPerTeam (a count of the group Seat(crew) -> Team(team), and the team's absence of seats); `enrol`,
 * inserting the Seats its facts state, reading no group; and each again as `held…`, followed in a later stratum by an
 * insert of a Gate row.
 */
const seats = (squad: boolean) => (name: string) => {
	const base = schema(
		name,
		[Team, Seat, Gate],
		[
			...(squad ? [unit("Squad", { team: int4 })] : []),
			contained(on(Seat, "crew"), on(Team, "team"))
		]
	)
	const writer = role(base, "writer", { Team, Seat, Gate }, { insert: ["Seat", "Gate"] })
	const direct = role(base, "direct", { Team, Seat, Gate })
	const mine = writer.relations
	const counted = query(writer).rule((r) => {
		const { id } = v(mine.Seat, "seat")
		return r.match(mine.Seat, { id, crew: r.param("team", int4) }).find({ seats: r.count() })
	})
	const seat = ChangeSet.empty(writer).insert(
		mine.Seat,
		query(writer)
			.rule((r) => {
				const count = counted.bind({ team: r.param("team", int4) })
				const { seats: held } = v(count, "count")
				return r
					.match(mine.Team, { team: r.param("team", int4) })
					.match(count, { seats: held })
					.where(r.lt(held, BigInt(seatsPerTeam)))
					.find({ id: r.param("id", int4), crew: r.param("team", int4) })
			})
			.rule((r) =>
				r
					.match(mine.Team, { team: r.param("team", int4) })
					.where(r.not(mine.Seat, { crew: r.param("team", int4) }))
					.find({ id: r.param("id", int4), crew: r.param("team", int4) })
			)
	)
	const enrol = ChangeSet.empty(writer).insert(mine.Seat, [])
	const gate = ChangeSet.empty(writer).insert(mine.Gate, [])
	return {
		schema: base,
		writer,
		direct,
		server: login(base, "server", [writer], {
			workload: [
				workload(writer, {
					seat,
					enrol,
					heldSeat: ChangeSet.sequence(seat, gate),
					heldEnrol: ChangeSet.sequence(enrol, gate)
				})
			]
		}),
		psql: login(base, "psql", [direct])
	}
}

export const squadSeats = seats(true)

export const looseSeats = seats(false)

/** W's member: `seat` or `enrol`. */
export type WMember = "seat" | "enrol"

/** One case of the box: W's member, A's `seat` at W's team or another, the seats W's team holds before, and where Team sits. */
export interface Race {
	readonly w: WMember
	readonly sameTeam: boolean
	readonly before: 0 | 1 | 2
	readonly squad: boolean
}

export const raceGen: Gen<Race> = (s) => ({
	w: s.draw(element(["seat", "enrol"] as const)),
	sameTeam: s.draw(element([false, true] as const)),
	before: s.draw(element([0, 1, 2] as const)),
	squad: s.draw(element([false, true] as const))
})

export type RaceFeature =
	| "W counts and inserts"
	| "W inserts reading no group"
	| "A at W's team"
	| "A at another team"
	| "A seated after W"
	| "A refused a seat after W"
	| "Team under Squad"
	| "Team in no unit"

/** W's team, A's other team, and the ids W's, A's and the seeded seats take. */
export const wTeam = 1

export const otherTeam = 2

export const wSeat = 10

export const aSeat = 20

/** The seats seeded at W's team, ids 1 and 2 as `before` asks. */
export const seededSeats = (before: number): ReadonlyArray<number> =>
	Arr.makeBy(before, (i) => i + 1)

/**
 * The serial order W, then A, over the seats seeded: the seats each team holds after it, as `id,team` texts, and
 * whether A's seat is inserted.
 */
export const serialWThenA = (c: Race): { readonly seats: ReadonlyArray<string>; readonly aSeated: boolean } => {
	const seeded = Arr.map(seededSeats(c.before), (id) => ({ id, team: wTeam }))
	const afterW =
		c.w === "enrol" || seeded.length < seatsPerTeam ? [...seeded, { id: wSeat, team: wTeam }] : seeded
	const aTeam = c.sameTeam ? wTeam : otherTeam
	const aSeated = Arr.filter(afterW, (s) => s.team === aTeam).length < seatsPerTeam
	const final = aSeated ? [...afterW, { id: aSeat, team: aTeam }] : afterW
	return { seats: Arr.sort(Arr.map(final, (s) => `${s.id},${s.team}`), Order.String), aSeated }
}

/** The schedule's installations made once per member (support/schedules/rig.ts rigTemplate), Team under Squad or not. */
export const squadRig = rigTemplate(import.meta, "team seats under Squad", squadSeats)

export const looseRig = rigTemplate(import.meta, "team seats in no unit", looseSeats)
