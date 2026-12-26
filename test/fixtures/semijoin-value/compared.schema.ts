/**
 * A test given as a value where no projected attribute holds it (test/pg/cli/semijoin-value.test.ts): an operand of a
 * comparison, in a selection and under a projected attribute's conditional.
 */
import * as g from "@bjornpagen/grizzle/schema"

const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Item = g.mutable(Keys, "Item", { k: g.int8, pinned: g.bool }, (t) => [t.k])
const Mark = g.mutable(Keys, "Mark", { k: g.int8 }, (t) => [t.k])

export const Marks = g.schema("Marks", [Item, Mark], [Keys])

/** The item `k` where its pin equals whether it is marked: the semijoin an operand of a selection's comparison. */
export const agreeing = g
	.query("agreeing", Marks)
	.params({ k: g.int8 })
	.rule((r, p) => {
		const { pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k: p.k, pinned })
			.select(g.eq(pinned, r.semijoin(Mark, { k: p.k })))
			.project({ k: p.k, pinned })
	})

/**
 * The item `k`, and whether its pin differs from whether no mark holds it: the antijoin an operand of a comparison
 * under a projected attribute's conditional.
 */
export const differing = g
	.query("differing", Marks)
	.params({ k: g.int8 })
	.rule((r, p) => {
		const { pinned } = r.vars({ i: Item }).i
		return r.atom(Item, { k: p.k, pinned }).project({
			k: p.k,
			differs: g.cond(g.eq(pinned, r.antijoin(Mark, { k: p.k })), g.bool.of(false), g.bool.of(true))
		})
	})

export const reader = g.principal(
	"reader",
	Marks,
	[],
	[agreeing, differing],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Mark, g.allTuples)],
	[],
	[]
)
export const marks_app = g.loginRole("marks_app", Marks, [reader], 4, 10_000)
