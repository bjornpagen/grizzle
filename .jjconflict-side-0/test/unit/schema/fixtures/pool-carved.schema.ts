/**
 * metis's BlueprintPool flow (packages/blueprint/src/pool-flow.ts), carved as den's fixture
 * compiler/den/test/fixtures/pool-carved.desc, in the TypeScript API: the Pool root starts the group Round, which
 * starts Draw (reading drawGate, its output the tagged `drew` and the sequence `items` of (leaf, xml), committed
 * through cannotTestOf); EachDraft spawns Admit for each item (committed through pooledOf), and Round's finish
 * (`next`: Again | Settled) takes Again back to Round. The app's relations, programs and query are stand-ins of the
 * same names and shapes.
 */

import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const PoolTask = g.relation(
	"PoolTask",
	{ blueprint: g.str.bytes(64), cell: g.str.bytes(64), leaf: g.str.bytes(64), version: g.int8 },
	(t) => [t.blueprint, t.version, t.cell, t.leaf]
)
const CannotTest = g.relation(
	"CannotTest",
	{ blueprint: g.str.bytes(64), cell: g.str.bytes(64), reason: g.str.any, version: g.int8 },
	(c) => [c.blueprint, c.version, c.cell]
)

export const Jobs = g.schema("Jobs", [PoolTask, CannotTest], [])

export const drawGate = g
	.query("drawGate", Jobs)
	.params({ blueprint: g.str.bytes(64), cell: g.str.bytes(64) })
	.rule((r, p) => {
		const { c } = r.vars({ c: CannotTest })
		return r
			.atom(CannotTest, { blueprint: p.blueprint, cell: p.cell, reason: c.reason })
			.project({ reason: c.reason })
	})
export const cannotTestOf = g.updateProgram(
	"cannotTestOf",
	Jobs,
	g.call,
	g
		.transition(Jobs)
		.params({ cannotTestRows: g.tuplesOf(CannotTest) })
		.changes((u, p) => [u.insert(CannotTest, p.cannotTestRows)]),
	[],
	[],
	() => []
)
export const pooledOf = g.updateProgram(
	"pooledOf",
	Jobs,
	g.call,
	g
		.transition(Jobs)
		.params({ poolTaskRows: g.tuplesOf(PoolTask) })
		.changes((u, p) => [u.insert(PoolTask, p.poolTaskRows)]),
	[],
	[],
	() => []
)

export const PoolWriter = g.principal(
	"poolWriter",
	Jobs,
	[],
	[drawGate],
	[cannotTestOf, pooledOf],
	[],
	[],
	[g.policy(CannotTest, g.allTuples), g.policy(PoolTask, g.allTuples)],
	[],
	[]
)
export const Worker = g.loginRole("worker", Jobs, [PoolWriter], 10, 1000)

/** A pool's cell: which blueprint, at which version, and the cell. */
const cell = den.payload({
	blueprint: den.flat(g.str.any),
	cell: den.flat(g.str.any),
	version: den.flat(g.int8)
})

const settled = {
	error: den.never,
	uses: [],
	retry: den.untilSettled,
	waits: den.untilSettled
} as const

export const Draw = den.task("Draw", {
	input: cell,
	output: den.payload({
		drew: den.tagged({ Full: {}, Drafted: {}, CannotTest: { reason: g.str.any } }),
		items: den.sequenceOfTuples({ leaf: g.str.any, xml: g.str.any })
	}),
	reads: (input) => [den.read("gate", drawGate, { blueprint: input.blueprint, cell: input.cell })],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(cannotTestOf, () => []),
=======
	commit: den.commitsThrough(cannotTestOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...settled
})

export const Admit = den.task("Admit", {
	input: den.payload({
		blueprint: den.flat(g.str.any),
		cell: den.flat(g.str.any),
		leaf: den.flat(g.str.any),
		version: den.flat(g.int8),
		xml: den.flat(g.str.any)
	}),
	output: den.payload({
		admitted: den.tagged({ Pooled: { identifier: g.str.any }, Refused: { reason: g.str.any } })
	}),
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(pooledOf, () => []),
=======
	commit: den.commitsThrough(pooledOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...settled
})

export const Round = den.group("Round", {
	input: cell,
	start: (input) => [
		Draw.of({ blueprint: input.blueprint, cell: input.cell, version: input.version })
	],
	finish: {
		reads: [Draw],
		output: den.payload({ next: den.tagged({ Again: {}, Settled: {} }) }),
		commit: den.commitsNothing,
		...settled
	}
})

export const EachDraft = den.edge("EachDraft", Draw, Admit, (input, output) => [
	den.each(output.items, (item) =>
		Admit.of({
			blueprint: input.blueprint,
			cell: input.cell,
			leaf: item.leaf,
			version: input.version,
			xml: item.xml
		})
	)
])

export const Again = den.edge("Again", Round, Round, (input, output) => [
	den.byArm(output.next, {
		Again: () => [
			Round.of({ blueprint: input.blueprint, cell: input.cell, version: input.version })
		],
		Settled: () => []
	})
])

export const Pool = den.root("Pool", {
	entry: den.commanded(den.given),
	input: cell,
	start: (input) => [
		Round.of({ blueprint: input.blueprint, cell: input.cell, version: input.version })
	],
	finish: { output: den.nothing, reads: [], commit: den.commitsNothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

export const BlueprintPool = den.flow("BlueprintPool", Jobs, {
	writer: PoolWriter,
	tasks: [Draw, Admit],
	groups: [Round],
	roots: [Pool],
	edges: [EachDraft, Again],
	resources: [],
	pauseHandles: []
})
