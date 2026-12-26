/**
 * A test projected as a value beside the form that states no such value (test/pg/cli/semijoin-value.test.ts): each
 * read once with a semijoin or an antijoin as a projected attribute, and once as one rule an answer, the test a
 * selection's conjunct and the answer a literal.
 */
import * as g from "@bjornpagen/grizzle/schema"

const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Item = g.mutable(Keys, "Item", { k: g.int8, pinned: g.bool }, (t) => [t.k])
const Mark = g.mutable(Keys, "Mark", { k: g.int8 }, (t) => [t.k])

export const Marks = g.schema("Marks", [Item, Mark], [Keys])

/** The item `k`, and whether it is marked: the semijoin its attribute's value. */
export const shown = g
	.query("shown", Marks)
	.params({ k: g.int8 })
	.rule((r, p) => {
		const { pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k: p.k, pinned })
			.project({ k: p.k, pinned, marked: r.semijoin(Mark, { k: p.k }) })
	})

/** `shown`, a rule an answer. */
export const shownByRules = g
	.query("shownByRules", Marks)
	.params({ k: g.int8 })
	.rule((r, p) => {
		const { pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k: p.k, pinned })
			.select(r.semijoin(Mark, { k: p.k }))
			.project({ k: p.k, pinned, marked: g.bool.of(true) })
	})
	.rule((r, p) => {
		const { pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k: p.k, pinned })
			.select(r.antijoin(Mark, { k: p.k }))
			.project({ k: p.k, pinned, marked: g.bool.of(false) })
	})

/** The item `k`, and whether no mark holds it: the antijoin its attribute's value. */
export const bare = g
	.query("bare", Marks)
	.params({ k: g.int8 })
	.rule((r, p) => {
		const { pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k: p.k, pinned })
			.project({ k: p.k, pinned, unmarked: r.antijoin(Mark, { k: p.k }) })
	})

/** `bare`, a rule an answer. */
export const bareByRules = g
	.query("bareByRules", Marks)
	.params({ k: g.int8 })
	.rule((r, p) => {
		const { pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k: p.k, pinned })
			.select(r.antijoin(Mark, { k: p.k }))
			.project({ k: p.k, pinned, unmarked: g.bool.of(true) })
	})
	.rule((r, p) => {
		const { pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k: p.k, pinned })
			.select(r.semijoin(Mark, { k: p.k }))
			.project({ k: p.k, pinned, unmarked: g.bool.of(false) })
	})

/** Every item, and whether it is marked: the semijoin tests each item's own key. */
export const listed = g
	.query("listed", Marks)
	.scans(Item)
	.rule((r) => {
		const { k, pinned } = r.vars({ i: Item }).i
		return r.atom(Item, { k, pinned }).project({ k, pinned, marked: r.semijoin(Mark, { k }) })
	})

/** `listed`, a rule an answer. */
export const listedByRules = g
	.query("listedByRules", Marks)
	.scans(Item)
	.rule((r) => {
		const { k, pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k, pinned })
			.select(r.semijoin(Mark, { k }))
			.project({ k, pinned, marked: g.bool.of(true) })
	})
	.rule((r) => {
		const { k, pinned } = r.vars({ i: Item }).i
		return r
			.atom(Item, { k, pinned })
			.select(r.antijoin(Mark, { k }))
			.project({ k, pinned, marked: g.bool.of(false) })
	})

export const reader = g.principal(
	"reader",
	Marks,
	[],
	[shown, shownByRules, bare, bareByRules, listed, listedByRules],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Mark, g.allTuples)],
	[],
	[]
)
export const marks_app = g.loginRole("marks_app", Marks, [reader], 4, 10_000)
