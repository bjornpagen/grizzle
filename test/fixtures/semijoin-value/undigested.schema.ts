/**
 * A test projected as a value binding an unbounded text column with no digest (test/pg/cli/semijoin-value.test.ts):
 * no B-tree entry holds an unbounded text and Mark declares no SHA-256 digest of it, so the read is refused GZ0305.
 */
import * as g from "@bjornpagen/grizzle/schema"

const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Item = g.mutable(Keys, "Item", { k: g.int8, pinned: g.bool }, (t) => [t.k])
const Mark = g.mutable(Keys, "Mark", { k: g.int8, note: g.str.any }, (t) => [t.k])

export const Marks = g.schema("Marks", [Item, Mark], [Keys])

/** The item `k`, and whether a mark holds the unbounded text `n`. */
export const noted = g
	.query("noted", Marks)
	.params({ k: g.int8, n: g.str.any })
	.rule((r, p) => {
		const { pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k: p.k, pinned })
			.project({ k: p.k, pinned, marked: r.semijoin(Mark, { note: p.n }) })
	})

export const reader = g.principal(
	"reader",
	Marks,
	[],
	[noted],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Mark, g.allTuples)],
	[],
	[]
)
export const marks_app = g.loginRole("marks_app", Marks, [reader], 4, 10_000)
