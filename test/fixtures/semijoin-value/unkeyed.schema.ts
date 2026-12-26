/**
 * A test projected as a value whose binding fixes no key of Mark, with no other read of Mark
 * (test/pg/cli/semijoin-value.test.ts): the planner creates and retains a B-tree index on Mark(tag) for the mark's
 * seek alone.
 */
import * as g from "@bjornpagen/grizzle/schema"

const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Item = g.mutable(Keys, "Item", { k: g.int8, pinned: g.bool }, (t) => [t.k])
const Mark = g.mutable(Keys, "Mark", { k: g.int8, tag: g.int8 }, (t) => [t.k])

export const Marks = g.schema("Marks", [Item, Mark], [Keys])

/** The item `k`, and whether a mark holds the tag `t`. */
export const tagged = g
	.query("tagged", Marks)
	.params({ k: g.int8, t: g.int8 })
	.rule((r, p) => {
		const { pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k: p.k, pinned })
			.project({ k: p.k, pinned, marked: r.semijoin(Mark, { tag: p.t }) })
	})

export const reader = g.principal(
	"reader",
	Marks,
	[],
	[tagged],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Mark, g.allTuples)],
	[],
	[]
)
export const marks_app = g.loginRole("marks_app", Marks, [reader], 4, 10_000)
