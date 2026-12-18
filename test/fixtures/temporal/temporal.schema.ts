import * as g from "@bjornpagen/grizzle/schema"

const Window = g.relation("Window", { id: g.int8, account: g.int8, span: g.range(g.date) }, (r) => [
	r.id
])
const Booking = g.relation(
	"Booking",
	{ id: g.int8, account: g.int8, stay: g.range(g.date) },
	(r) => [r.id]
)

export const Calendar = g.schema(
	"Calendar",
	[Window, Booking],
	[
		g.key(
			"Disjoint",
			g.hidden,
			g.on(Window, (r) => [g.overlap(r.span)])
		),
		g.key(
			"Coverage",
			g.hidden,
			g.on(Window, (r) => [r.account, g.overlap(r.span)])
		),
		g.inclusion(
			"Booked",
			g.hidden,
			g.on(Booking, (r) => [r.account, g.overlap(r.stay)]),
			g.on(Window, (r) => [r.account, g.overlap(r.span)])
		)
	]
)

/** Read the two identities independently of the range encoder. The PostgreSQL fixture tests the catalog directly. */
export const windows = g
	.query("windows", Calendar)
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { w } = r.vars({ w: Window })
		return r.atom(Window, { id: p.id, account: w.account }).project({ account: w.account })
	})
export const bookings = g
	.query("bookings", Calendar)
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { b } = r.vars({ b: Booking })
		return r.atom(Booking, { id: p.id, account: b.account }).project({ account: b.account })
	})
export const agent = g.principal(
	"agent",
	Calendar,
	[],
	[windows, bookings],
	[],
	[],
	[],
	[g.policy(Booking, g.allTuples), g.policy(Window, g.allTuples)],
	[],
	[]
)
export const calendaruser = g.loginRole("calendaruser", Calendar, [agent], 4, 10000)
