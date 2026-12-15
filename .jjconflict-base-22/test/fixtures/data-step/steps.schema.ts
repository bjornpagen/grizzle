/**
 * The data-step fixture (test/pg/cli/data-step.test.ts): one lock group, one mutable relation of its keys, and one
 * write program, `bump`, updating the rows it is given by key, which a principal calls. A migration's data step is a
 * call of `bump`, so it takes `bump`'s keyed locks and touches the rows it names alone, whatever the relation holds.
 */

import * as g from "@bjornpagen/grizzle/schema"

export const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
export const Items = g.mutable(Keys, "Items", { k: g.int8, x: g.int8 }, (t) => [t.k])

export const Steps = g.schema("Steps", [Items], [Keys])

export const bump = g.updateProgram(
	"bump",
	Steps,
	g.call,
	g
		.transition(Steps)
		.params({ items: g.tuplesOf(Items) })
		.changes((u, p) => [u.update(Items, p.items)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"steps_writer",
	Steps,
	[],
	[Items],
	[bump],
	[],
	[],
	[g.policy(Items, g.allTuples)],
	[],
	[]
)

export const steps_app = g.loginRole("steps_app", Steps, [writer], 4, 10_000)
