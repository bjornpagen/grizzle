/**
 * Polarity, cross-flow, and mounted edge wake fixture for PG19 tests (test/pg/run/den-wake.test.ts and
 * test/pg/edge/den-wake.test.ts):
 * - Flow `Works` has task `Work` awaiting `GateClear = Gate ▷ Blocker` (positive `Gate`, negative `Blocker`) and
 *   `VoteExactOne = Gate ⋈ (VoteCount[code="only", n=1])` (opaque `Vote` under `GroupBy`), and using pause handle
 *   `Hold` (`Paused` read negatively).
 * - Flow `FlowA` has task `StepA` committing through `writeHandOff` inserting `HandOff` (awaited positively by
 *   `FlowB`'s `StepB`), and `FlowB`'s root `StartB` has `precondition: den.idle(FlowA)` (reading `FlowAOpen`
 *   negatively, deleted by `FlowA`'s root finish).
 * - HTTP endpoints on `wakingApi` (waking write `addGate` + quiet write `jot`) and `quietApi` (quiet write `jot`
 *   alone) verify `gEdge.mount` `DenQueue` wiring on real generated modules.
 */
import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

export const Code = g.refinement("Code", g.str.bytes(32))
const Items = g.lockGroup("Items", { code: Code }, g.anyFirstInsert, g.keyed, g.kept)

export const Gate = g.mutable(Items, "Gate", { code: Code, note: Code }, (r) => [r.code])
export const Blocker = g.mutable(Items, "Blocker", { code: Code, reason: Code }, (r) => [r.code])
export const Vote = g.mutable(Items, "Vote", { code: Code, voter: Code }, (r) => [r.code, r.voter])
export const HandOff = g.relation("HandOff", { code: Code }, (r) => [r.code])
export const Note = g.relation("Note", { code: Code }, (r) => [r.code])

export const GateClear = g.derivedRelationKeyed(
	"GateClear",
	(r) => {
		const { gate } = r.vars({ gate: Gate })
		return r
			.atom(Gate, { code: gate.code, note: gate.note })
			.select(r.antijoin(Blocker, { code: gate.code }))
			.project({ code: gate.code })
	},
	(c) => [c.code]
)

export const VoteCount = g.derivedRelationKeyed(
	"VoteCount",
	(r) => {
		const { v } = r.vars({ v: Vote })
		return r.atom(Vote, { code: v.code, voter: v.voter }).project({ code: v.code, n: r.count() })
	},
	(c) => [c.code]
)

export const VoteExactOne = g.derivedRelationKeyed(
	"VoteExactOne",
	(r) => {
		const { g0, vc } = r.vars({ g0: Gate, vc: VoteCount })
		return r
			.atom(Gate, { code: g0.code, note: g0.note })
			.atom(VoteCount, { code: Code.of("only"), n: vc.n })
			.select(g.eq(vc.n, 1n))
			.project({ code: g0.code })
	},
	(c) => [c.code]
)

const Session = g.claims("Session", { sub: g.str.bytes(64) }, g.fromToken)

export const Polar = g.schema(
	"Polar",
	[Gate, Blocker, Vote, HandOff, Note, GateClear, VoteCount, VoteExactOne],
	[Items, Session]
)

const settled = {
	error: den.never,
	uses: [],
	retry: den.untilSettled,
	waits: den.untilSettled
} as const

const hold = den.pauseHandle("Hold")

export const Work = den.task("Work", {
	input: den.payload({ code: den.flat(Code) }),
	output: den.nothing,
	reads: () => [],
	awaits: (input) => [
		den.keyed(GateClear, { code: input.code }),
		den.keyed(VoteExactOne, { code: input.code })
	],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	commit: den.commitsNothing,
	error: den.never,
	uses: [hold],
	retry: den.untilSettled,
	waits: den.untilSettled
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

export const addGate = g.updateProgram(
	"addGate",
	Polar,
	g.call,
	g
		.transition(Polar)
		.params({ rows: g.tuplesOf(Gate) })
		.changes((u, p) => [u.insert(Gate, p.rows)]),
	[],
	[],
	() => []
)

export const delGate = g.updateProgram(
	"delGate",
	Polar,
	g.call,
	g
		.transition(Polar)
		.params({ rows: g.keysOf(Gate) })
		.changes((u, p) => [u.delete(Gate, p.rows)]),
	[],
	[],
	() => []
)

export const updGate = g.updateProgram(
	"updGate",
	Polar,
	g.call,
	g
		.transition(Polar)
		.params({ rows: g.tuplesOf(Gate) })
		.changes((u, p) => [u.update(Gate, p.rows)]),
	[],
	[],
	() => []
)

export const addBlocker = g.updateProgram(
	"addBlocker",
	Polar,
	g.call,
	g
		.transition(Polar)
		.params({ rows: g.tuplesOf(Blocker) })
		.changes((u, p) => [u.insert(Blocker, p.rows)]),
	[],
	[],
	() => []
)

export const delBlocker = g.updateProgram(
	"delBlocker",
	Polar,
	g.call,
	g
		.transition(Polar)
		.params({ rows: g.keysOf(Blocker) })
		.changes((u, p) => [u.delete(Blocker, p.rows)]),
	[],
	[],
	() => []
)

export const putBlocker = g.updateProgram(
	"putBlocker",
	Polar,
	g.call,
	g
		.transition(Polar)
		.params({ rows: g.tuplesOf(Blocker) })
		.changes((u, p) => [u.put(Blocker, p.rows)]),
	[],
	[],
	() => []
)

export const addVote = g.updateProgram(
	"addVote",
	Polar,
	g.call,
	g
		.transition(Polar)
		.params({ rows: g.tuplesOf(Vote) })
		.changes((u, p) => [u.insert(Vote, p.rows)]),
	[],
	[],
	() => []
)

export const delVote = g.updateProgram(
	"delVote",
	Polar,
	g.call,
	g
		.transition(Polar)
		.params({ rows: g.keysOf(Vote) })
		.changes((u, p) => [u.delete(Vote, p.rows)]),
	[],
	[],
	() => []
)

export const writeHandOff = g.updateProgram(
	"writeHandOff",
	Polar,
	g.call,
	g
		.transition(Polar)
		.params({ rows: g.tuplesOf(HandOff) })
		.changes((u, p) => [u.insert(HandOff, p.rows)]),
	[],
	[],
	() => []
)

export const jot = g.updateProgram(
	"jot",
	Polar,
	g.call,
	g
		.transition(Polar)
		.params({ rows: g.tuplesOf(Note) })
		.changes((u, p) => [u.insert(Note, p.rows)]),
	[],
	[],
	() => []
)

export const StepA = den.task("StepA", {
	input: den.payload({ code: den.flat(Code) }),
	output: den.nothing,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	commit: den.commitsThrough(writeHandOff, () => [], {}),
	...settled
})

export const StartA = den.root("StartA", {
	entry: den.commanded(den.given),
	input: den.payload({ code: den.flat(Code) }),
	start: (input) => [StepA.of({ code: input.code })],
	finish: { reads: [StepA], output: den.nothing, commit: den.commitsNothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

export const StepB = den.task("StepB", {
	input: den.payload({ code: den.flat(Code) }),
	output: den.nothing,
	reads: () => [],
	awaits: (input) => [den.keyed(HandOff, { code: input.code })],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	commit: den.commitsNothing,
	...settled
})

export const askWork = g.updateProgram(
	"askWork",
	Polar,
	g.call,
	g
		.transition(Polar)
		.params({ rows: g.tuplesOf(Begin.requests) })
		.changes((u, p) => [u.insert(Begin.requests, p.rows)]),
	[],
	[],
	() => []
)

const workerPolicies = [
	g.policy(Gate, g.allTuples),
	g.policy(Blocker, g.allTuples),
	g.policy(Vote, g.allTuples),
	g.policy(HandOff, g.allTuples)
] as const

const allBasePolicies = [...workerPolicies, g.policy(Note, g.allTuples)] as const

export const worker = g.principal(
	"worker",
	Polar,
	[],
	[],
	[writeHandOff],
	[],
	[],
	workerPolicies,
	[],
	[]
)

export const Works = den.flow("Works", Polar, {
	writer: worker,
	tasks: [Work],
	groups: [],
	roots: [Begin],
	edges: [],
	resources: [],
	pauseHandles: [hold]
})

export const FlowA = den.flow("FlowA", Polar, {
	writer: worker,
	tasks: [StepA],
	groups: [],
	roots: [StartA],
	edges: [],
	resources: [],
	pauseHandles: []
})

export const StartB = den.root("StartB", {
	entry: den.commanded(den.given),
	input: den.payload({ code: den.flat(Code) }),
	start: (input) => [StepB.of({ code: input.code })],
	finish: { reads: [StepB], output: den.nothing, commit: den.commitsNothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.idle(FlowA)
})

export const FlowB = den.flow("FlowB", Polar, {
	writer: worker,
	tasks: [StepB],
	groups: [],
	roots: [StartB],
	edges: [],
	resources: [],
	pauseHandles: []
})

export const asker = g.principal(
	"asker",
	Polar,
	[Session],
	[],
	[
		askWork,
		addGate,
		delGate,
		updGate,
		addBlocker,
		delBlocker,
		putBlocker,
		addVote,
		delVote,
		writeHandOff,
		jot,
		Begin.request,
		StartA.request,
		StartB.request
	],
	[],
	[],
	allBasePolicies,
	[],
	[]
)

export const quietCaller = g.principal(
	"quietCaller",
	Polar,
	[Session],
	[],
	[jot],
	[],
	[],
	[g.policy(Note, g.allTuples)],
	[],
	[]
)

export const workers = g.loginRole("workers", Polar, [worker], 8, 10_000)
export const askers = g.loginRole("askers", Polar, [asker], 8, 10_000)
export const quietLogin = g.loginRole("quietLogin", Polar, [quietCaller], 4, 10_000)

export const wakingApi = g.http("wakingApi", Polar, askers, asker, [
	g.route(g.POST, askWork, () => ["ask"]),
	g.route(g.POST, addGate, () => ["gate"]),
	g.route(g.POST, jot, () => ["jot"])
])

export const quietApi = g.http("quietApi", Polar, quietLogin, quietCaller, [
	g.route(g.POST, jot, () => ["quiet-jot"])
])
