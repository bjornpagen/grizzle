/**
 * A test projected as a value whose binding fixes no key of Mark, beside a read that seeks Mark by the same binding
 * (test/pg/cli/semijoin-value.test.ts): the test probes the index that read has planned.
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

/** The marks holding the tag `t`: the read whose index `tagged`'s test probes. */
export const byTag = g
	.query("byTag", Marks)
	.params({ t: g.int8 })
	.rule((r, p) => {
		const { k } = r.vars({ m: Mark }).m
		return r.atom(Mark, { k, tag: p.t }).project({ k })
	})

export const reader = g.principal(
	"reader",
	Marks,
	[],
	[tagged, byTag],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Mark, g.allTuples)],
	[],
	[]
)
export const marks_app = g.loginRole("marks_app", Marks, [reader], 4, 10_000)
