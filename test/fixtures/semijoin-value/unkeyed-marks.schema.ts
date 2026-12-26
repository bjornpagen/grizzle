/**
 * Projected semijoins and antijoins over an unkeyed attribute of Mark with no other read of Mark
 * (test/pg/cli/semijoin-value.test.ts): only the projected marks seek Mark(tag), so the planner creates and retains
 * one B-tree index on Mark(tag) for them alone.
 */
import * as g from "@bjornpagen/grizzle/schema"

const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Item = g.mutable(Keys, "Item", { k: g.int8, tag: g.int8, pinned: g.bool }, (t) => [t.k])
const Mark = g.mutable(Keys, "Mark", { k: g.int8, tag: g.int8 }, (t) => [t.k])

export const Marks = g.schema("Marks", [Item, Mark], [Keys])

/** The item `k`, and whether any mark holds tag `t`. */
export const tagged = g
	.query("tagged", Marks)
	.params({ k: g.int8, t: g.int8 })
	.rule((r, p) => {
		const { tag, pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k: p.k, tag, pinned })
			.project({ k: p.k, tag, pinned, marked: r.semijoin(Mark, { tag: p.t }) })
	})

/** The item `k`, and whether no mark holds tag `t`. */
export const untagged = g
	.query("untagged", Marks)
	.params({ k: g.int8, t: g.int8 })
	.rule((r, p) => {
		const { tag, pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k: p.k, tag, pinned })
			.project({ k: p.k, tag, pinned, unmarked: r.antijoin(Mark, { tag: p.t }) })
	})

/** Every item, and whether any mark holds that item's tag: one probe of Mark's tag index per item. */
export const listedByTag = g
	.query("listedByTag", Marks)
	.scans(Item)
	.rule((r) => {
		const { k, tag, pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k, tag, pinned })
			.project({ k, tag, pinned, marked: r.semijoin(Mark, { tag }) })
	})

/** Every item, and whether no mark holds that item's tag: one probe of Mark's tag index per item. */
export const unmarkedByTag = g
	.query("unmarkedByTag", Marks)
	.scans(Item)
	.rule((r) => {
		const { k, tag, pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k, tag, pinned })
			.project({ k, tag, pinned, unmarked: r.antijoin(Mark, { tag }) })
	})

export const reader = g.principal(
	"reader",
	Marks,
	[],
	[tagged, untagged, listedByTag, unmarkedByTag],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Mark, g.allTuples)],
	[],
	[]
)
export const marks_app = g.loginRole("marks_app", Marks, [reader], 4, 10_000)
