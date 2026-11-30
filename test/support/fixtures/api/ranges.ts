import { ALLEN } from "#compiler/public/allen.ts"
import { closedId, domain, range, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, contained, key, on, relation, schema } from "#compiler/public/schema.ts"
import { Id } from "#test/support/ids.ts"

const RoomOpen = relation("RoomOpen", { room: Id, during: range(int8) }, ["room", "during"])
export const Booking = relation("Booking", { room: Id, during: range(int8), guest: Id }, [
	"room",
	"during"
])

/**
 * Ranges and calendars in public-API form: the Schedule schema of room openings and bookings with its range keys and range
 * containment, an Allen-mask query, the point-in-range day lookup over a calendar relation, and a range-typed window
 * parameter.
 */
export const Schedule = schema(
	"Schedule",
	[RoomOpen, Booking],
	[contained(on(Booking, "room", "during"), on(RoomOpen, "room", "during"))]
)

/** Bookings sharing a point with a range-typed window parameter. */
export const intersecting = query(Schedule).rule((r) => {
	const { room, during } = v(Booking, "booking")
	return r
		.match(Booking, { room, during })
		.where(r.allen(during, ALLEN.intersects, r.param("window", Booking.fields.during)))
		.find({ room, during })
})

/**
 * Bookings that lie inside an opening of their room, neither starting nor ending with it: the mask the range
 * containment law is pointwise about, read as a query over the two relations.
 */
export const strictlyInside = query(Schedule).rule((r) => {
	const { room, during } = v(Booking, "booking")
	const { during: open } = v(RoomOpen, "roomOpen")
	return r
		.match(Booking, { room, during })
		.match(RoomOpen, { room, during: open })
		.where(r.allen(during, ALLEN.during, open))
		.find({ room, during, open })
})

const instantKey = Symbol("Instant")
/** A calendar as a range relation, its days keyed and its ranges a nonoverlap key. */
const Instant = domain<typeof instantKey>()("Instant", int8)
const chicagoDayKey = Symbol("ChicagoDay")
const ChicagoDay = domain<typeof chicagoDayKey>()("ChicagoDay", int8)
const chicagoWeekKey = Symbol("ChicagoWeek")
const ChicagoWeek = domain<typeof chicagoWeekKey>()("ChicagoWeek", int8)
const Weekday = closed.ordered("Weekday", ["mon", "tue", "wed", "thu", "fri", "sat", "sun"])
export const ChicagoCalendar = relation(
	"ChicagoCalendar",
	{ day: ChicagoDay, range: range(Instant), week: ChicagoWeek, weekday: closedId(Weekday) },
	["day"]
)
/** A fact that carries only an instant, bucketed into days by the calendar join. */
const Visit = relation("Visit", { id: Id, at: Instant }, ["id"])
export const Calendars = schema(
	"Calendars",
	[Weekday, ChicagoCalendar, Visit],
	[key(on(ChicagoCalendar, "range"))]
)
