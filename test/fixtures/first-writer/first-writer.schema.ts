import * as g from "@bjornpagen/grizzle/schema"

const Jobs = g.lockGroup("Jobs", { job: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Claim = g.relationUnder(Jobs, "Claim", { job: g.int8, holder: g.int8 }, (row) => [row.job])
const Ordinary = g.relation(
	"Ordinary",
	{ job: g.int8, holder: g.int8, label: g.str.matching(g.regex("^[a-z]+$")) },
	(row) => [row.job]
)

export const Claims = g.schema(
	"Claims",
	[Claim, Ordinary],
	[
		Jobs,
		g.key(
			"OneJobPerHolder",
			g.hidden,
			g.on(Claim, (row) => [row.holder])
		),
		g.firstWriterWinsKey("FirstClaim", g.hidden, Claim)
	]
)

/** Only a caller whose holder matches the row the program reads back owns the job. */
export const claim = g.updateProgram(
	"claim",
	Claims,
	g.call,
	g
		.transition(Claims)
		.params({ job: g.int8, holder: g.int8 })
		.changes((u, p) => [
			u.insert(Claim, (r) => r.project({ job: p.job, holder: p.holder })),
			u.readBack("winner", (q) =>
				q.rule((r) => {
					const { row } = r.vars({ row: Claim })
					return r.atom(Claim, { job: p.job, holder: row.holder }).project({ holder: row.holder })
				})
			)
		]),
	[],
	[],
	() => []
)

/** An ordinary relation in the same schema must continue to refuse conflicting replays. */
export const store = g.updateProgram(
	"store",
	Claims,
	g.call,
	g
		.transition(Claims)
		.params({ rows: g.tuplesOf(Ordinary) })
		.changes((u, p) => [u.insert(Ordinary, p.rows)]),
	[],
	[],
	() => []
)

export const worker = g.principal(
	"worker",
	Claims,
	[],
	[],
	[claim, store],
	[],
	[],
	[g.policy(Claim, g.allTuples), g.policy(Ordinary, g.allTuples)],
	[],
	[]
)
export const jobs = g.loginRole("jobs", Claims, [worker], 6, 10000)
