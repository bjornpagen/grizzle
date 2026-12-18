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

export const book = g.updateProgram(
	"book",
	Calendar,
	g.call,
	g
		.transition(Calendar)
		.params({ rows: g.tuplesOf(Booking) })
		.changes((u, p) => [u.insert(Booking, p.rows)]),
	[],
	[],
	() => []
)
export const publish = g.updateProgram(
	"publish",
	Calendar,
	g.call,
	g
		.transition(Calendar)
		.params({ rows: g.tuplesOf(Window) })
		.changes((u, p) => [u.insert(Window, p.rows)]),
	[],
	[],
	() => []
)

export const windows = g
	.query("windows", Calendar)
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { w } = r.vars({ w: Window })
		return r
			.atom(Window, { id: p.id, account: w.account, span: w.span })
			.project({ account: w.account, span: w.span })
	})
export const bookings = g
	.query("bookings", Calendar)
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { b } = r.vars({ b: Booking })
		return r
			.atom(Booking, { id: p.id, account: b.account, stay: b.stay })
			.project({ account: b.account, stay: b.stay })
	})
export const agent = g.principal(
	"agent",
	Calendar,
	[],
	[windows, bookings],
	[book, publish],
	[],
	[],
	[g.policy(Booking, g.allTuples), g.policy(Window, g.allTuples)],
	[],
	[]
)
export const calendaruser = g.loginRole("calendaruser", Calendar, [agent], 4, 10000)
