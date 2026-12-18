import * as g from "@bjornpagen/grizzle/schema"

const Windows = g.lockGroup("Windows", { id: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Window = g.mutable(
	Windows,
	"Window",
	{ id: g.int8, account: g.int8, span: g.range(g.date) },
	(r) => [r.id]
)
const Booking = g.relation(
	"Booking",
	{ id: g.int8, account: g.int8, stay: g.range(g.date) },
	(r) => [r.id]
)

const Seasons = g.lockGroup("Seasons", { id: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Season = g.mutable(Seasons, "Season", { id: g.int8, span: g.range(g.date) }, (r) => [r.id])

const Return = g.relation(
	"Return",
	{ batch: g.int8, id: g.int8, form: g.int8, span: g.range(g.date) },
	(r) => [r.batch, r.id]
)

export const Calendar = g.schema(
	"Calendar",
	[Window, Booking, Return, Season],
	[
		Windows,
		Seasons,
		g.key(
			"SeasonSpan",
			g.hidden,
			g.on(Season, (r) => [g.overlap(r.span)])
		),
		g.key(
			"SeasonCoverage",
			g.hidden,
			g.on(Season, (r) => [r.id, g.overlap(r.span)])
		),
		g.key(
			"ReturnSupport",
			g.hidden,
			g.on(Return, (r) => [r.batch, r.id, g.overlap(r.span)])
		),
		g.key(
			"ReturnId",
			g.hidden,
			g.on(Return, (r) => [r.id])
		),
		g.key(
			"ReturnPeriod",
			g.hidden,
			g.on(Return, (r) => [r.form, g.overlap(r.span)])
		),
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

export const withdraw = g.updateProgram(
	"withdraw",
	Calendar,
	g.call,
	g
		.transition(Calendar)
		.params({ rows: g.keysOf(Window) })
		.changes((u, p) => [u.delete(Window, p.rows)]),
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
export const fileReturn = g.updateProgram(
	"fileReturn",
	Calendar,
	g.call,
	g
		.transition(Calendar)
		.params({ rows: g.tuplesOf(Return) })
		.changes((u, p) => [u.insert(Return, p.rows)]),
	[],
	[],
	() => []
)

export const register = g.updateProgram(
	"register",
	Calendar,
	g.call,
	g
		.transition(Calendar)
		.params({ rows: g.tuplesOf(Season) })
		.changes((u, p) => [u.insert(Season, p.rows)]),
	[],
	[],
	() => []
)

export const agent = g.principal(
	"agent",
	Calendar,
	[],
	[windows, bookings],
	[book, publish, withdraw, fileReturn, register],
	[],
	[],
	[
		g.policy(Booking, g.allTuples),
		g.policy(Window, g.allTuples),
		g.policy(Return, g.allTuples),
		g.policy(Season, g.allTuples)
	],
	[],
	[]
)
export const calendaruser = g.loginRole("calendaruser", Calendar, [agent], 4, 10000)
