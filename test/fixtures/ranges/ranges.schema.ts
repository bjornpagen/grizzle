import * as g from "@bjornpagen/grizzle/schema"

const GradeRank = g.checkedRefinement("GradeRank", g.int4, (v) => g.between(v, 0n, 12n))
const Moment = g.checkedRefinement("Moment", g.int8, (v) => g.ge(v, 0n))

const Presence = g.relation(
	"Presence",
	g.withComputed(
		{
			id: g.int4,
			subject: g.int4,
			during: g.range(g.timestamp)
		},
		(r) => ({
			digest: g.computed(g.sha256, g.framedSha256(r.subject, r.during))
		})
	),
	(r) => [r.id]
)

const PresenceEvent = g.relation(
	"PresenceEvent",
	{
		id: g.int4,
		subject: g.int4,
		window: g.range(g.timestamp)
	},
	(r) => [r.id]
)

const SlotBand = g.relation(
	"SlotBand",
	{
		id: g.int4,
		int4Span: g.range(g.int4)
	},
	(r) => [r.id]
)

const PolicyRule = g.relation(
	"PolicyRule",
	g.withComputed(
		{
			id: g.int4,
			band: g.range(GradeRank),
			span: g.range(Moment),
			int4Span: g.range(g.int4),
			int8Span: g.range(g.int8),
			daySpan: g.range(g.date),
			tsSpan: g.range(g.timestamp)
		},
		(r) => ({
			digest: g.computed(
				g.sha256,
				g.framedSha256(r.band, r.span, r.int4Span, r.int8Span, r.daySpan, r.tsSpan)
			)
		})
	),
	(r) => [r.id]
)

export const Ranges = g.schema(
	"Ranges",
	[Presence, PresenceEvent, SlotBand, PolicyRule],
	[
		g.key(
			"PresenceNoOverlap",
			g.hidden,
			g.on(Presence, (r) => [r.subject, g.overlap(r.during)])
		),
		g.inclusion(
			"WithinPresence",
			g.hidden,
			g.on(PresenceEvent, (r) => [r.subject, g.overlap(r.window)]),
			g.on(Presence, (r) => [r.subject, g.overlap(r.during)])
		),
		g.key(
			"SlotBandNoOverlap",
			g.hidden,
			g.on(SlotBand, (r) => [g.overlap(r.int4Span)])
		)
	]
)

const overlappingMask = 4n | 8n | 16n | 32n | 64n | 512n | 1024n | 2048n | 4096n

export const allPresence = g
	.query("allPresence", Ranges)
	.scans(Presence)
	.rule((r) => {
		const { p } = r.vars({ p: Presence })
		return r
			.atom(Presence, { id: p.id, subject: p.subject, during: p.during, digest: p.digest })
			.project({ id: p.id, subject: p.subject, during: p.during, digest: p.digest })
	})

export const presenceAt = g
	.query("presenceAt", Ranges)
	.params({ subject: g.int4, at: g.timestamp })
	.rule((r, p) => {
		const { row } = r.vars({ row: Presence })
		return r
			.atom(Presence, { id: row.id, subject: p.subject, during: row.during })
			.select(g.pointIn(p.at, row.during))
			.project({ id: row.id, during: row.during })
	})

export const presenceOverlapping = g
	.query("presenceOverlapping", Ranges)
	.scans(Presence)
	.params({ probe: g.range(g.timestamp) })
	.rule((r, p) => {
		const { row } = r.vars({ row: Presence })
		return r
			.atom(Presence, { id: row.id, subject: row.subject, during: row.during })
			.select(g.allen(row.during, overlappingMask, p.probe))
			.project({ id: row.id, subject: row.subject, during: row.during })
	})

export const presenceMeeting = g
	.query("presenceMeeting", Ranges)
	.scans(Presence)
	.params({ probe: g.range(g.timestamp) })
	.rule((r, p) => {
		const { row } = r.vars({ row: Presence })
		return r
			.atom(Presence, { id: row.id, during: row.during })
			.select(g.allen(row.during, 2n, p.probe))
			.project({ id: row.id, during: row.during })
	})

export const allRules = g
	.query("allRules", Ranges)
	.scans(PolicyRule)
	.rule((r) => {
		const { row } = r.vars({ row: PolicyRule })
		return r
			.atom(PolicyRule, {
				id: row.id,
				band: row.band,
				span: row.span,
				int4Span: row.int4Span,
				int8Span: row.int8Span,
				daySpan: row.daySpan,
				tsSpan: row.tsSpan,
				digest: row.digest
			})
			.project({
				id: row.id,
				band: row.band,
				span: row.span,
				int4Span: row.int4Span,
				int8Span: row.int8Span,
				daySpan: row.daySpan,
				tsSpan: row.tsSpan,
				digest: row.digest
			})
	})

export const rulesAtGrade = g
	.query("rulesAtGrade", Ranges)
	.scans(PolicyRule)
	.params({ grade: GradeRank })
	.rule((r, p) => {
		const { row } = r.vars({ row: PolicyRule })
		return r
			.atom(PolicyRule, { id: row.id, band: row.band })
			.select(g.pointIn(p.grade, row.band))
			.project({ id: row.id, band: row.band })
	})

export const rulesAtMoment = g
	.query("rulesAtMoment", Ranges)
	.scans(PolicyRule)
	.params({ moment: Moment })
	.rule((r, p) => {
		const { row } = r.vars({ row: PolicyRule })
		return r
			.atom(PolicyRule, { id: row.id, span: row.span })
			.select(g.pointIn(p.moment, row.span))
			.project({ id: row.id, span: row.span })
	})

export const rulesAllen = g
	.query("rulesAllen", Ranges)
	.scans(PolicyRule)
	.params({
		probe4: g.range(g.int4),
		probe8: g.range(g.int8),
		probeDay: g.range(g.date)
	})
	.rule((r, p) => {
		const { row } = r.vars({ row: PolicyRule })
		return r
			.atom(PolicyRule, {
				id: row.id,
				int4Span: row.int4Span,
				int8Span: row.int8Span,
				daySpan: row.daySpan
			})
			.project({
				id: row.id,
				overlaps4: g.allen(row.int4Span, overlappingMask, p.probe4),
				equals8: g.allen(row.int8Span, 64n, p.probe8),
				meetsDay: g.allen(row.daySpan, 2n, p.probeDay)
			})
	})

export const addPresence = g.updateProgram(
	"addPresence",
	Ranges,
	g.call,
	g
		.transition(Ranges)
		.params({ rows: g.tuplesOf(Presence) })
		.changes((u, p) => [u.insert(Presence, p.rows)]),
	[],
	[],
	() => []
)

export const addPresenceEvent = g.updateProgram(
	"addPresenceEvent",
	Ranges,
	g.call,
	g
		.transition(Ranges)
		.params({ rows: g.tuplesOf(PresenceEvent) })
		.changes((u, p) => [u.insert(PresenceEvent, p.rows)]),
	[],
	[],
	() => []
)

export const addSlotBand = g.updateProgram(
	"addSlotBand",
	Ranges,
	g.call,
	g
		.transition(Ranges)
		.params({ rows: g.tuplesOf(SlotBand) })
		.changes((u, p) => [u.insert(SlotBand, p.rows)]),
	[],
	[],
	() => []
)

export const addRules = g.updateProgram(
	"addRules",
	Ranges,
	g.call,
	g
		.transition(Ranges)
		.params({ rows: g.tuplesOf(PolicyRule) })
		.changes((u, p) => [u.insert(PolicyRule, p.rows)]),
	[],
	[],
	() => []
)

export const loadRules = g.updateProgram(
	"loadRules",
	Ranges,
	g.load,
	g
		.transition(Ranges)
		.params({ rows: g.tuplesOf(PolicyRule) })
		.changes((u, p) => [u.insert(PolicyRule, p.rows)]),
	[],
	[],
	() => []
)

export const reader = g.principal(
	"reader",
	Ranges,
	[],
	[
		allPresence,
		presenceAt,
		presenceOverlapping,
		presenceMeeting,
		allRules,
		rulesAtGrade,
		rulesAtMoment,
		rulesAllen
	],
	[addPresence, addPresenceEvent, addSlotBand, addRules, loadRules],
	[],
	[],
	[
		g.policy(Presence, g.allTuples),
		g.policy(PresenceEvent, g.allTuples),
		g.policy(SlotBand, g.allTuples),
		g.policy(PolicyRule, g.allTuples)
	],
	[],
	[]
)

export const app = g.loginRole("app", Ranges, [reader], 10, 5000)

export const api = g.http("api", Ranges, app, reader, [
	g.route(g.POST, presenceAt, () => ["presence-at"]),
	g.route(g.POST, presenceOverlapping, () => ["presence-overlapping"]),
	g.route(g.POST, rulesAllen, () => ["rules-allen"]),
	g.route(g.POST, addRules, () => ["add-rules"])
])
