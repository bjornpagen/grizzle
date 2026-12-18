import * as g from "@bjornpagen/grizzle/schema"

const Claim = g.relation("Claim", { job: g.int8, holder: g.int8 }, (row) => [row.job])
export const Unsafe = g.schema(
	"Unsafe",
	[Claim],
	[g.firstWriterWinsKey("FirstClaim", g.hidden, Claim)]
)
export const claim = g.updateProgram(
	"claim",
	Unsafe,
	g.call,
	g
		.transition(Unsafe)
		.params({ rows: g.tuplesOf(Claim) })
		.changes((u, p) => [u.insert(Claim, p.rows)]),
	[],
	[],
	() => []
)
export const worker = g.principal(
	"worker",
	Unsafe,
	[],
	[],
	[claim],
	[],
	[],
	[g.policy(Claim, g.allTuples)],
	[],
	[]
)
export const jobs = g.loginRole("jobs", Unsafe, [worker], 6, 10000)
