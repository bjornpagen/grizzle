import * as g from "@bjornpagen/grizzle/schema"

const RunStage = g.enumeration("RunStage", ["observe", "send"])
const RunOutcomeKind = g.enumeration("RunOutcomeKind", ["done", "blocked", "crashed"])
const RunOutcome = g.sum(
	"RunOutcome",
	RunOutcomeKind,
	{
		done: {},
		blocked: { reason: g.str.bytes(64) },
		crashed: { stage: RunStage.one }
	},
	{ done: g.noCheck, blocked: g.noCheck, crashed: g.noCheck }
)
const Entry = g.relation("Entry", { id: g.int8, outcome: RunOutcome }, (v) => [v.id])
export const Variants = g.schema("Variants", [Entry], [])
export const entryById = g
	.query("entryById", Variants)
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { e } = r.vars({ e: Entry })
		return r.atom(Entry, { id: p.id, outcome: e.outcome }).project({ outcome: e.outcome })
	})
export const reader = g.principal(
	"reader",
	Variants,
	[],
	[entryById],
	[],
	[],
	[],
	[g.policy(Entry, g.allTuples)],
	[],
	[]
)
export const variantsuser = g.loginRole("variantsuser", Variants, [reader], 4, 10000)
