/**
 * An application's own write that enables a flow, as a project the commit ring's test (test/pg/run/den-wake.test.ts)
 * generates and runs: `ask` inserts the request row of the flow's commanded root `Begin` (the root's own request
 * relation, `Begin.requests`), so a committed `ask` makes work for `Works`; `jot` inserts a note the flow reads
 * nowhere, so it makes none. Nothing here says which write wakes which flow: the compiler reads it off the two
 * (Den.Wakes) and the generated `ask` carries it (`wakes`).
 */
import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

export const Code = g.refinement("Code", g.str.bytes(32))
export const Note = g.relation("Note", { code: Code }, (n) => [n.code])
export const Asks = g.schema("Asks", [Note], [])

const settled = {
	error: den.never,
	uses: [],
	retry: den.untilSettled,
	waits: den.untilSettled
} as const

export const Work = den.task("Work", {
	input: den.payload({ code: den.flat(Code) }),
	output: den.nothing,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	commit: den.commitsNothing,
	...settled
})

export const Begin = den.root("Begin", {
	entry: den.commanded(den.given),
	input: den.payload({ code: den.flat(Code) }),
	start: (input) => [Work.of({ code: input.code })],
	finish: { reads: [Work], output: den.nothing, commit: den.commitsNothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

/** The application's own write of the row that enables the flow, written like any other. */
export const ask = g.updateProgram(
	"ask",
	Asks,
	g.call,
	g
		.transition(Asks)
		.params({ rows: g.tuplesOf(Begin.requests) })
		.changes((u, p) => [u.insert(Begin.requests, p.rows)]),
	[],
	[],
	() => []
)

/** A write of a relation the flow reads nowhere. */
export const jot = g.updateProgram(
	"jot",
	Asks,
	g.call,
	g
		.transition(Asks)
		.params({ rows: g.tuplesOf(Note) })
		.changes((u, p) => [u.insert(Note, p.rows)]),
	[],
	[],
	() => []
)

export const worker = g.principal("worker", Asks, [], [], [], [], [], [], [], [])
export const asker = g.principal(
	"asker",
	Asks,
	[],
	[],
	[ask, jot],
	[],
	[],
	[g.policy(Note, g.allTuples)],
	[],
	[]
)

export const Works = den.flow("Works", Asks, {
	writer: worker,
	tasks: [Work],
	groups: [],
	roots: [Begin],
	edges: [],
	resources: [],
	pauseHandles: []
})

export const workers = g.loginRole("workers", Asks, [worker], 8, 10_000)
export const askers = g.loginRole("askers", Asks, [asker], 8, 10_000)
