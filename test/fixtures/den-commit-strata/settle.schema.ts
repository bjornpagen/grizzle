/**
 * A document's check settled, as a project the den commit test (test/pg/run/den-commit-strata.test.ts) generates and
 * runs: a `Check` task ends through `settle`, a call program of two strata. Stratum 1 records each failed check of the
 * document as a `Verdict`; stratum 2 puts the document's `Head` to phase 2 (returned) where a verdict of it stands and
 * to phase 1 (cleared) where none does, one change of two branches (a semijoin and an antijoin of one source), reading
 * what stratum 1 wrote. Den commits the whole program under the claim's lease: a call that holds no live lease writes
 * no row of either stratum.
 */
import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const Docs = g.lockGroup("Docs", { doc: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Head = g.mutable(Docs, "Head", { doc: g.int8, phase: g.int2 }, (t) => [t.doc])
const Verdict = g.relation("Verdict", { doc: g.int8, check: g.int2 }, (t) => [t.doc, t.check])

export const Laws = g.schema("Laws", [Head, Verdict], [Docs])

const settled = {
	error: den.never,
	awaits: () => [],
	founded: () => [],
	waits: den.untilSettled,
	retry: den.untilSettled,
	uses: []
} as const

const params = { doc: g.int8, failed: g.relationParam({ check: g.int2 }) } as const

/** Stratum 1: each failed check of the document, a verdict. */
const verdicts = g
	.transition(Laws)
	.params(params)
	.changes((u, p) => [
		u.insert(Verdict, (r) => {
			const { f } = r.vars({ f: p.failed })
			return r.atom(p.failed, { check: f.check }).project({ doc: p.doc, check: f.check })
		})
	])

/** Stratum 2: the document's head, returned where a verdict of it stands, cleared where none does. */
const head = g
	.transition(Laws)
	.params(params)
	.changes((u, p) => [
		u.put(Head, (r) =>
			r.select(r.semijoin(Verdict, { doc: p.doc })).project({ doc: p.doc, phase: g.int2.of(2n) })
		),
		u.put(Head, (r) =>
			r.select(r.antijoin(Verdict, { doc: p.doc })).project({ doc: p.doc, phase: g.int2.of(1n) })
		)
	])

export const settle = g.updateProgram(
	"settle",
	Laws,
	g.call,
	g.sequential(verdicts, head),
	[],
	[],
	() => []
)

export const Check = den.task("Check", {
	input: den.payload({ doc: den.flat(g.int8) }),
	output: den.nothing,
	reads: () => [],
	due: () => den.dueWhenSpawned,
	commit: den.commitsThrough(settle, () => [], {}),
	...settled
})

export const Settle = den.root("Settle", {
	entry: den.commanded(den.given),
	input: den.payload({ doc: den.flat(g.int8) }),
	start: (input) => [Check.of({ doc: input.doc })],
	finish: { reads: [Check], output: den.nothing, commit: den.commitsNothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

/** The documents whose checks are asked for: the flow's `Settle` root requested for each. */
export const ask = g.updateProgram(
	"ask",
	Laws,
	g.call,
	g
		.transition(Laws)
		.params({ rows: g.tuplesOf(Settle.requests) })
		.changes((u, p) => [u.insert(Settle.requests, p.rows)]),
	[],
	[],
	() => []
)

export const Settler = g.principal(
	"settler",
	Laws,
	[],
	[],
	[settle],
	[],
	[],
	[g.policy(Head, g.allTuples), g.policy(Verdict, g.allTuples)],
	[],
	[]
)
export const Asker = g.principal("asker", Laws, [], [], [ask], [], [], [], [], [])

export const Settling = den.flow("Settling", Laws, {
	writer: Settler,
	tasks: [Check],
	groups: [],
	roots: [Settle],
	edges: [],
	resources: [],
	pauseHandles: []
})

/** The flow's one login: its writer, the settler, and the asker who asks for a document's check. */
export const settlers = g.loginRole("settlers", Laws, [Settler, Asker], 8, 10_000)
