/**
 * den flows' compile-fail register, held by the type checker: each `@ts-expect-error` is a flow den refuses (or a
 * string reference the typed API replaced), which tsc must refuse too, beside its control, the same program without the
 * bug, which type-checks (an unused directive is itself an error, so an API that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"
import * as den from "@bjornpagen/grizzle-schema/flow"
import { Array as Arr } from "effect"

const Code = g.refinement("FlowCode", g.str.bytes(32))
const Shelf = g.relation("FlowShelf", { code: Code, at: g.timestamp }, (s) => [s.code])
const Shelves = g.schema("FlowShelves", [Shelf], [])
const byCode = g
	.query("flowShelfByCode", Shelves)
	.params({ code: Code })
	.rule((r, p) => {
		const { s } = r.vars({ s: Shelf })
		return r.atom(Shelf, { code: p.code, at: s.at }).project({ at: s.at })
	})
const shelvesAmong = g
	.query("flowShelvesAmong", Shelves)
	.params({ codes: g.relationParam({ code: Code }) })
	.rule((r, p) => {
		const { c, s } = r.vars({ c: p.codes, s: Shelf })
		return r
			.atom(p.codes, { code: c.code })
			.atom(Shelf, { code: c.code, at: s.at })
			.project({ code: c.code, at: s.at })
	})

/** A shelf at one snapshot: its stamp, and every shelf's code. */
const shelfSnapshot = g
	.snapshot("flowShelfSnapshot", Shelves)
	.params({ code: Code })
	.bodies((q) => ({
		at: q.rule((r, p) => {
			const { s } = r.vars({ s: Shelf })
			return r.atom(Shelf, { code: p.code, at: s.at }).project({ at: s.at })
		}),
		codes: q.rule((r) => {
			const { s } = r.vars({ s: Shelf })
			return r.atom(Shelf, { code: s.code, at: s.at }).project({ code: s.code })
		})
	}))
const stamp = g.updateProgram(
	"flowStamp",
	Shelves,
	g.call,
	g
		.transition(Shelves)
		.params({ at: g.timestamp, code: Code, rows: g.tuplesOf(Shelf) })
		.changes((u, p) => [u.insert(Shelf, p.rows)]),
	[],
	[],
	() => []
)

const settled = {
	error: den.never,
	uses: [],
	retry: den.untilSettled,
	waits: den.once,
	commit: den.commitsNothing
} as const

const Fetch = den.task("FlowFetch", {
	input: den.payload({
		code: den.flat(Code),
		page: den.flat(g.natural),
		due: den.flat(g.timestamp)
	}),
	output: den.payload({
		read: den.tagged({ next: { cursor: g.str.any }, done: {} }),
		found: den.sequenceOfTuples({ code: Code }),
		count: den.flat(g.int8)
	}),
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})
const Keep = den.task("FlowKeep", {
	input: den.payload({ code: den.flat(Code) }),
	output: den.nothing,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

/** An edge binding every input attribute of its target at its type: the control of the spawn cases. */
export const nextPage = den.edge("flowNextPage", Fetch, Fetch, (input, output) => [
	den.byArm(output.read, {
		next: () => [Fetch.of({ code: input.code, page: g.add(input.page, 1n), due: input.due })],
		done: () => []
	})
])

export const attributeByName = den.edge("flowNextPage", Fetch, Fetch, (input, output) => [
	den.byArm(output.read, {
		// @ts-expect-error bug B01 (control nextPage): an attribute named by a string the payload does not declare
		next: () => [Fetch.of({ code: input.code, page: g.add(input.pages, 1n), due: input.due })],
		done: () => []
	})
])

export const wrongType = den.edge("flowNextPage", Fetch, Fetch, (input, output) => [
	den.byArm(output.read, {
		// @ts-expect-error bug B38 (control nextPage): a spawned attribute bound to a term of another type
		next: () => [Fetch.of({ code: input.code, page: input.code, due: input.due })],
		done: () => []
	})
])

export const missingAttribute = den.edge("flowNextPage", Fetch, Fetch, (input, output) => [
	den.byArm(output.read, {
		// @ts-expect-error bug B38 (control nextPage): a spawn binding no value to one of its target's input attributes
		next: () => [Fetch.of({ code: input.code, page: g.add(input.page, 1n) })],
		done: () => []
	})
])

const [code, page, due] = [Code.of("c"), g.natural.of(0n), g.timestamp.of("2026-01-01")] as const
export const strayAttribute = den.edge("flowNextPage", Fetch, Fetch, () => [
	// @ts-expect-error bug B38 (control nextPage): a spawn binding an attribute its target does not declare
	Fetch.of({ code, page, due, cursor: code })
])

export const missingArm = den.edge("flowNextPage", Fetch, Fetch, (input, output) => [
	// @ts-expect-error bug B38 (control nextPage): a spawn by arm that states no spawns for one of the tagged output's arms
	den.byArm(output.read, {
		next: () => [Fetch.of({ code: input.code, page: g.add(input.page, 1n), due: input.due })]
	})
])

export const untypedTerm = den.edge("flowNextPage", Fetch, Fetch, (input, output) => [
	den.byArm(output.read, {
		// @ts-expect-error bug B38 (control nextPage): a catalogue function over a payload attribute it takes no argument of
		next: () => [Fetch.of({ code: input.code, page: g.add(input.code, 1n), due: input.due })],
		done: () => []
	})
])

/** An edge spawning its own target: the control of the target and range cases. */
export const eachFound = den.edge("flowEachFound", Fetch, Keep, (_, output) => [
	den.each(output.found, (found) => Keep.of({ code: found.code }))
])

export const otherTarget = den.edge("flowEachFound", Fetch, Keep, (_, output) => [
	// @ts-expect-error bug B02 (control eachFound): an edge spawning a kind other than its target
	den.each(output.found, (found) =>
		Fetch.of({ code: found.code, page: g.natural.of(0n), due: g.timestamp.of("2026-01-01") })
	)
])

export const eachOverFlat = den.edge("flowEachFound", Fetch, Keep, (input, output) => [
	// @ts-expect-error bug B38 (control eachFound): an each ranging over a flat attribute, no sequence
	den.each(output.count, () => Keep.of({ code: input.code }))
])

/** A group whose start spawns from its input: the control of the start cases. */
export const Group = den.group("FlowGroup", {
	input: den.payload({ code: den.flat(Code), arm: den.tagged({ a: {}, b: {} }) }),
	start: (input) => [Keep.of({ code: input.code })],
	finish: { reads: [Keep], output: den.nothing, ...settled }
})

export const startByArm = den.group("FlowGroup", {
	input: den.payload({ code: den.flat(Code), arm: den.tagged({ a: {}, b: {} }) }),
	start: (input) => [
		// @ts-expect-error bug B38 (control Group): a spawn by arm in a start, which has no output to match
		den.byArm(input.arm, { a: () => [Keep.of({ code: input.code })], b: () => [] })
	],
	finish: { reads: [Keep], output: den.nothing, ...settled }
})

/** A task reading, awaiting and due by its typed input: the control of the task member cases. */
export const Read = den.task("FlowRead", {
	input: den.payload({ code: den.flat(Code), at: den.flat(g.timestamp) }),
	output: den.nothing,
	reads: (input) => [den.read("shelf", byCode, { code: input.code })],
	awaits: (input) => [den.keyed(Shelf, { code: input.code })],
	founded: () => [],
	due: (input) => den.dueAt(input.at),
	error: den.never,
	uses: [],
	retry: den.untilSettled,
	waits: den.once,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(stamp, (p) => [den.millis(p.at)])
=======
	commit: den.commitsThrough(stamp, (p) => [den.millis(p.at)], {})
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

export const readWrongParam = den.task("FlowRead", {
	input: den.payload({ code: den.flat(Code), at: den.flat(g.timestamp) }),
	output: den.nothing,
	// @ts-expect-error bug B02 (control Read): a read binding a parameter its query does not declare
	reads: (input) => [den.read("shelf", byCode, { kode: input.code })],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

/** A task reading a snapshot by its typed input: the control of the snapshot read case. */
export const ReadSnapshot = den.task("FlowReadSnapshot", {
	input: den.payload({ code: den.flat(Code), at: den.flat(g.timestamp) }),
	output: den.nothing,
	reads: (input) => [den.read("shelf", shelfSnapshot, { code: input.code })],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

export const readSnapshotWrongParam = den.task("FlowReadSnapshot", {
	input: den.payload({ code: den.flat(Code), at: den.flat(g.timestamp) }),
	output: den.nothing,
	// @ts-expect-error bug B02 (control ReadSnapshot): a read binding a parameter its snapshot does not declare
	reads: (input) => [den.read("shelf", shelfSnapshot, { kode: input.code })],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

export const awaitComputed = den.task("FlowRead", {
	input: den.payload({ code: den.flat(Code), at: den.flat(g.timestamp) }),
	output: den.nothing,
	reads: () => [],
	// @ts-expect-error bug B38 (control Read): an await binding a key attribute to a computed term, not an input attribute
	awaits: (input) => [den.keyed(Shelf, { at: g.plusMillis(input.at, 1n) })],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

export const awaitWrongType = den.task("FlowRead", {
	input: den.payload({ code: den.flat(Code), at: den.flat(g.timestamp) }),
	output: den.nothing,
	reads: () => [],
	// @ts-expect-error bug B38 (control Read): an await binding a key attribute to an input attribute of another type
	awaits: (input) => [den.keyed(Shelf, { code: input.at })],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

export const dueAtText = den.task("FlowRead", {
	input: den.payload({ code: den.flat(Code), at: den.flat(g.timestamp) }),
	output: den.nothing,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	// @ts-expect-error bug B38 (control Read): a task due at an input attribute that is no timestamp
	due: (input) => den.dueAt(input.code),
	...settled
})

export const clockOfText = den.task("FlowRead", {
	input: den.payload({ code: den.flat(Code), at: den.flat(g.timestamp) }),
	output: den.nothing,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	error: den.never,
	uses: [],
	retry: den.untilSettled,
	waits: den.once,
	// @ts-expect-error bug B38 (control Read): a commit binding a parameter that is no timestamp to the clock
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(stamp, (p) => [den.millis(p.code)])
=======
	commit: den.commitsThrough(stamp, (p) => [den.millis(p.code)], {})
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

const Ping = den.task("FlowPing", {
	input: den.nothing,
	output: den.payload({ verdict: den.tagged({ yes: {}, no: {} }) }),
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})
const Echo = den.task("FlowEcho", {
	input: den.payload({ verdict: den.tagged({ yes: {}, no: {} }) }),
	output: den.nothing,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})
const Echo3 = den.task("FlowEcho3", {
	input: den.payload({ verdict: den.tagged({ yes: {}, no: {}, maybe: {} }) }),
	output: den.nothing,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

/** An edge forwarding a whole tagged attribute to an attribute of its own declaration: the control of the whole cases. */
export const forward = den.edge("flowForward", Ping, Echo, (_, output) => [
	Echo.of({ verdict: output.verdict })
])

export const forwardWider = den.edge("flowForward", Ping, Echo3, (_, output) => [
	// @ts-expect-error bug B38 (control forward): a whole tagged attribute bound to an attribute of other arms
	Echo3.of({ verdict: output.verdict })
])

/** A spawn of a kind with no input: the control of the empty input case. */
export const pingAgain = den.edge("flowPingAgain", Ping, Ping, () => [Ping.of({})])

export const strayOfEmpty = den.edge("flowPingAgain", Ping, Ping, (_, output) => [
	// @ts-expect-error bug B38 (control pingAgain): a spawn of a kind with no input binding an attribute
	Ping.of({ verdict: output.verdict })
])

export const spawnsNothing = den.edge("flowPingAgain", Ping, Ping, () =>
	// @ts-expect-error bug B38 (control pingAgain): an edge that spawns nothing, which den refuses as a dead edge
	[]
)

const pool = den.resource("flowPool", 1)
const reaper = den.pauseHandle("flowReaper")
const writer = g.principal(
	"flowWriter",
	Shelves,
	[],
	[byCode, shelvesAmong],
	[stamp],
	[],
	[],
	[],
	[],
	[]
)

/** A task using a resource and a pause handle by value: the control of the use cases. */
export const Uses = den.task("FlowUses", {
	input: den.nothing,
	output: den.nothing,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	error: den.never,
	uses: [pool, reaper],
	retry: den.untilSettled,
	waits: den.once,
	commit: den.commitsNothing
})

export const usesAKind = den.task("FlowUses", {
	input: den.nothing,
	output: den.nothing,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	error: den.never,
	// @ts-expect-error bug B02 (control Uses): a task using a task kind, which is no resource or pause handle
	uses: [pool, Keep],
	retry: den.untilSettled,
	waits: den.once,
	commit: den.commitsNothing
})

const Start = den.root("FlowStart", {
	entry: den.commanded(den.given),
	input: den.nothing,
	start: () => [Uses.of({})],
	finish: { reads: [Uses], output: den.nothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

/** A flow of one root, and a second whose root waits while the first is idle: the control of the flow cases. */
export const First = den.flow("FlowFirst", Shelves, {
	writer,
	tasks: [Uses],
	groups: [],
	roots: [Start],
	edges: [],
	resources: [pool],
	pauseHandles: [reaper]
})
export const Second = den.root("FlowSecond", {
	entry: den.commanded(den.given),
	input: den.nothing,
	start: () => [Uses.of({})],
	finish: { reads: [Uses], output: den.nothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.idle(First)
})

export const idleOnARelation = den.root("FlowSecond", {
	entry: den.commanded(den.given),
	input: den.nothing,
	start: () => [Uses.of({})],
	finish: { reads: [Uses], output: den.nothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	// @ts-expect-error bug B02 (control Second): a precondition naming a relation, which is no flow
	precondition: den.idle(Shelf)
})

export const noRoot = den.flow("FlowFirst", Shelves, {
	writer,
	tasks: [Uses],
	groups: [],
	// @ts-expect-error bug B38 (control First): a flow with no root, which nothing can enter
	roots: [],
	edges: [],
	resources: [pool],
	pauseHandles: [reaper]
})

const other = g.updateProgram(
	"flowOther",
	Shelves,
	g.call,
	g
		.transition(Shelves)
		.params({ when: g.timestamp, rows: g.tuplesOf(Shelf) })
		.changes((u, p) => [u.insert(Shelf, p.rows)]),
	[],
	[],
	() => []
)
/** A commit binding its own program's timestamp parameter: the control of the foreign clock case. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
export const ownClock = den.commitsThrough(stamp, (p) => [den.millis(p.at)])

export const foreignClock = () => {
	const elsewhere: Array<den.ClockParam<"when">> = []
	den.commitsThrough(other, (p) => {
		elsewhere.push(p.when)
		return []
	})
	return den.commitsThrough(stamp, () =>
		// @ts-expect-error bug B02 (control ownClock): a commit binding another program's parameter to the clock
		Arr.map(elsewhere, (p) => den.millis(p))
=======
export const ownClock = den.commitsThrough(stamp, (p) => [den.millis(p.at)], {})

export const foreignClock = () => {
	const elsewhere: Array<den.ClockParam<"when">> = []
	den.commitsThrough(
		other,
		(p) => {
			elsewhere.push(p.when)
			return []
		},
		{}
	)
	return den.commitsThrough(
		stamp,
		() =>
			// @ts-expect-error bug B02 (control ownClock): a commit binding another program's parameter to the clock
			Arr.map(elsewhere, (p) => den.millis(p)),
		{}
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	)
}

/** A task reading a relation parameter bound to its input sequence's rows, and founded on a keyed row: the control. */
export const ReadRows = den.task("FlowReadRows", {
	input: den.payload({ code: den.flat(Code), codes: den.sequenceOf(Code) }),
	output: den.nothing,
	reads: (input) => [
		den.read("shelves", shelvesAmong, { codes: den.rowsOf(input.codes, (c) => ({ code: c })) })
	],
	awaits: () => [],
	founded: (input) => [den.keyed(Shelf, { code: input.code })],
	due: () => den.dueWhenSpawned,
	...settled
})

export const rowsMissingAttribute = den.task("FlowReadRows", {
	input: den.payload({ code: den.flat(Code), codes: den.sequenceOf(Code) }),
	output: den.nothing,
	reads: (input) => [
		// @ts-expect-error bug B38 (control ReadRows): rows missing an attribute of the parameter's heading
		den.read("shelves", shelvesAmong, { codes: den.rowsOf(input.codes, () => ({})) })
	],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

export const rowsExtraAttribute = den.task("FlowReadRows", {
	input: den.payload({ code: den.flat(Code), codes: den.sequenceOf(Code) }),
	output: den.nothing,
	reads: (input) => [
		den.read("shelves", shelvesAmong, {
			// @ts-expect-error bug B38 (control ReadRows): rows with an attribute the parameter's heading does not declare
			codes: den.rowsOf(input.codes, (c) => ({ code: c, also: c }))
		})
	],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

export const rowsWrongType = den.task("FlowReadRows", {
	input: den.payload({ code: den.flat(Code), codes: den.sequenceOf(Code) }),
	output: den.nothing,
	reads: (input) => [
		den.read("shelves", shelvesAmong, {
			// @ts-expect-error bug B38 (control ReadRows): rows whose attribute is of another type than the heading's
			codes: den.rowsOf(input.codes, (c) => ({ code: g.sha256Of(c) }))
		})
	],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

export const rowsOfFlat = den.task("FlowReadRows", {
	input: den.payload({ code: den.flat(Code), codes: den.sequenceOf(Code) }),
	output: den.nothing,
	reads: (input) => [
		// @ts-expect-error bug B38 (control ReadRows): rows of a flat attribute, no sequence
		den.read("shelves", shelvesAmong, { codes: den.rowsOf(input.code, (c) => ({ code: c })) })
	],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

/** A principal requesting a root through den's generated request program: it lists the root's request among its updates. */
export const requester = g.principal(
	"flowRequester",
	Shelves,
	[],
	[],
	[Start.request],
	[],
	[],
	[],
	[],
	[]
)

/** A root's request is the root itself. */
export const requestedRoot: typeof Start = Start.request.root

// @ts-expect-error bug B38 (control requester): den.by is deleted; a root's requesters are derived from who writes its request
export const byDeleted = den.by

/** A given root whose input holds flat attributes, a sequence of values and a sequence of tuples. */
const Requested = den.root("FlowRequested", {
	entry: den.commanded(den.given),
	input: den.payload({
		code: den.flat(Code),
		page: den.flat(g.natural),
		speed: den.flat(den.values("fast", "slow")),
		codes: den.sequenceOf(Code),
		marks: den.sequenceOfTuples({ code: Code, at: g.timestamp })
	}),
	start: () => [Uses.of({})],
	finish: { reads: [Uses], output: den.nothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

/**
 * An app's own program inserting a given root's requests and one of its sequences', each in rows of exactly its
 * request heading, and reading them back in a rule, listed by a principal: the control of the request cases.
 */
export const enqueue = g.updateProgram(
	"flowEnqueue",
	Shelves,
	g.call,
	g
		.transition(Shelves)
		.params({
			rows: g.tuplesOf(Requested.requests),
			marks: g.tuplesOf(Requested.requestsOf.marks)
		})
		.changes((u, p) => [
			u.insert(Requested.requests, p.rows),
			u.insert(Requested.requestsOf.marks, p.marks),
			u.insert(
				Requested.requests,
				g.tuples(Requested.requests, [{ key: "r", code: "c", page: 1n, speed: "fast" }])
			),
			u.insert(
				Requested.requestsOf.codes,
				g.tuples(Requested.requestsOf.codes, [{ key: "r", position: 1n, prior: 0n, value: "c" }])
			),
			u.insert(Shelf, (r) => {
				const { m } = r.vars({ m: Requested.requestsOf.marks })
				return r
					.atom(Requested.requestsOf.marks, { key: m.key, code: m.code, at: m.at })
					.project({ code: m.code, at: m.at })
			})
		]),
	[],
	[],
	() => []
)
export const enqueuer = g.principal("flowEnqueuer", Shelves, [], [], [enqueue], [], [], [], [], [])

export const requestMissingKey = g.transition(Shelves).changes((u) => [
	u.insert(
		Requested.requests,
		// @ts-expect-error bug B38 (control enqueue): request rows missing the request's key
		g.tuples(Requested.requests, [{ code: "c", page: 1n, speed: "fast" }])
	)
])

export const requestExtraAttribute = g.transition(Shelves).changes((u) => [
	u.insert(
		Requested.requests,
		g.tuples(Requested.requests, [
			// @ts-expect-error bug B38 (control enqueue): request rows with an attribute its heading does not declare
			{ key: "r", code: "c", page: 1n, speed: "fast", also: 1n }
		])
	)
])

export const requestSequenceWrongType = g.transition(Shelves).changes((u) => [
	u.insert(
		Requested.requestsOf.codes,
		g.tuples(Requested.requestsOf.codes, [
			// @ts-expect-error bug B38 (control enqueue): a sequence row whose element is of another type than the sequence's
			{ key: "r", position: 1n, prior: 0n, value: 1n }
		])
	)
])

/** A request relation is den's, no layer's: no principal reads it by name. */
export const requestsRead = g.principal(
	"flowRequestsReader",
	Shelves,
	[],
	// @ts-expect-error bug B38 (control enqueuer): a principal reading a root's request relation, which no layer declares
	[Requested.requests],
	[],
	[],
	[],
	[],
	[],
	[]
)

/** A request relation is den's, no layer's: no layer lists it. */
// @ts-expect-error bug B38 (control enqueue): a layer listing a root's request relation, which den declares
export const requestsListed = g.schema("FlowRequests", [Requested.requests], [])
