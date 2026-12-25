import { Array as Arr, Data, HashMap, HashSet, Option, Order } from "effect"
import { type Datum, textOf } from "#datum.ts"
import {
	type Entry,
	type Fact,
	type Holder,
	holderText,
	type SeatKey,
	seatText,
	type Trace
} from "#facts.ts"
import {
	rootOfTaskGroup,
	rootOfTask,
	rootText,
	type TaskGroupId,
	type TaskId,
	taskGroupText,
	taskText
} from "#identity.ts"
import { ordinals, type Program, type Query, windowsOf } from "#program.ts"
import type { FairEnd, Rerun, Sent } from "#simulator.ts"

/**
 * den's invariants, in the order a run is checked, each over what a run leaves:
 * - `no-stall`: under fair scheduling every pending task moves within its program's patience, none passes its ladder,
 *   and the run ends with every root finished and retired;
 * - `one-result`: a task has at most one result, ever, since its key never recurs; an app write lands only with its
 *   task's result; and a commit lands only for the turn that holds the task's latest claim;
 * - `task-group-once`: a task group finishes once, after every child it owns ended;
 * - `seats`: a seat never has two holders: it is taken only when free, taken from a claim only once its lease ran out,
 *   within its resource's seats, and a claim takes a seat of every resource its task holds, so no bound is exceeded;
 * - `exclusive`: never two live runs of one exclusive root kind under one key;
 * - `precondition`: a root kind's precondition was empty when each of its roots was admitted;
 * - `reads`: every read a commit or an admission recorded is the rows its query held where it was taken, at the claim
 *   or the admission, so every input a task saw is a fact of the graph;
 * - `rerun`: an accepted call made again at once adds nothing;
 * - `stale-drains`: a call from a deployment older than the current one is answered `stale`, and an old deployment's
 *   messages and workers drain away;
 * - `owned`: no fire-and-forget: every task and task group is opened inside a task group that has not finished, and no root
 *   retires with work pending inside it;
 * - `window-tick`: every span a declared window is open for, wholly inside the fair phase, holds a census tick;
 * - `rewake`: a wake re-rung by a later cause is always delivered: the transport drops a send as a duplicate only when
 *   an earlier send of its key had the same cause, so no task waits on a key an earlier ring spent.
 */
export const INVARIANTS = [
	"no-stall",
	"one-result",
	"task-group-once",
	"seats",
	"exclusive",
	"precondition",
	"reads",
	"rerun",
	"stale-drains",
	"owned",
	"window-tick",
	"rewake"
] as const

/** An invariant of den's, by name. */
export type Invariant = (typeof INVARIANTS)[number]

/** The failure names the invariant and describes the counterexample. */
export class InvariantBroken extends Data.TaggedError("InvariantBroken")<{
	invariant: Invariant
	message: string
}> {}

/**
 * What an invariant is checked over: a trace (the model's, or one the real engine's harness wrote), the program it ran, and,
 * for the invariants the platform decides, the re-runs, every send the transport was asked for and its fate, the tick the
 * fair phase began and how it ended.
 */
export type Observations = Readonly<{
	trace: Trace
	program: Program
	reruns: ReadonlyArray<Rerun>
	sends: ReadonlyArray<Sent>
	fairFrom: number
	end: FairEnd
}>

const broken = (invariant: Invariant, message: string) =>
	Option.some(new InvariantBroken({ invariant, message }))

const whereOf = (entry: Entry) => `at ${entry.at}, ${entry.command._tag}`

type Progress<S> =
	| Readonly<{ _tag: "Continue"; state: S }>
	| Readonly<{ _tag: "Broken"; failure: InvariantBroken }>

/** Visits a trace's facts in commit order, each with its entry, stopping at the first break a visit finds. */
const firstBreak = <S>(
	trace: Trace,
	initial: S,
	visit: (state: S, fact: Fact, entry: Entry) => Progress<S>
): Option.Option<InvariantBroken> => {
	let state = initial
	for (const entry of trace) {
		for (const fact of entry.facts) {
			const next = visit(state, fact, entry)
			if (next._tag === "Broken") {
				return Option.some(next.failure)
			}
			state = next.state
		}
	}
	return Option.none()
}

const ok = <S>(state: S) => ({ _tag: "Continue" as const, state })

/** Whether a fact ends a task, and which. */
const endedTask = (fact: Fact): Option.Option<TaskId> =>
	fact._tag === "Done" || fact._tag === "Failed" ? Option.some(fact.task) : Option.none()

const claimText = (task: TaskId, attempt: number) => `${taskText(task)}@${attempt}`

/**
 * One result per task, ever, and every write inside the entry that landed its task's `Done`, after it; every accepted
 * commit by the turn that took the task's latest claim.
 */
export const oneResult = (observations: Observations): Option.Option<InvariantBroken> => {
	const ended = new Set<string>()
	const turns = new Map<string, string>()
	const latest = new Map<string, number>()
	for (const entry of observations.trace) {
		const command = entry.command
		if (command._tag === "Commit" && entry.answer === "accepted") {
			const task = taskText(command.task)
			const turn = Option.fromNullishOr(turns.get(claimText(command.task, command.attempt)))
			if (!Option.contains(turn, command.turn)) {
				return broken(
					"one-result",
					`${task} took the report of ${command.turn} for claim ${command.attempt}, which ${Option.match(turn, { onNone: () => "nobody took", onSome: (holder) => `${holder} took` })}, ${whereOf(entry)}`
				)
			}
			if (latest.get(task) !== command.attempt) {
				return broken(
					"one-result",
					`${task} took a report of claim ${command.attempt} after a newer claim, ${whereOf(entry)}`
				)
			}
		}
		for (const [at, fact] of entry.facts.entries()) {
			if (fact._tag === "Claimed") {
				turns.set(claimText(fact.task, fact.attempt), fact.turn)
				latest.set(taskText(fact.task), fact.attempt)
			}
			if (fact._tag === "Wrote" && fact.writer._tag === "Task") {
				const writer = fact.writer.task
				const landed = Arr.some(
					Arr.take(entry.facts, at),
					(earlier) => earlier._tag === "Done" && taskText(earlier.task) === taskText(writer)
				)
				if (!landed) {
					return broken(
						"one-result",
						`${fact.write.relation}/${fact.write.key} was written for ${taskText(writer)} without its result, ${whereOf(entry)}`
					)
				}
			}
			const ending = endedTask(fact)
			if (Option.isSome(ending)) {
				const task = taskText(ending.value)
				if (ended.has(task)) {
					return broken(
						"one-result",
						`${task} got a second result (${fact._tag}) ${whereOf(entry)}`
					)
				}
				ended.add(task)
			}
		}
	}
	return Option.none()
}

/** What the task group invariants keep of a task group: its root, its children so far and whether it finished. */
type TaskGroupSeen = Readonly<{ root: string; children: ReadonlyArray<string>; finished: boolean }>

type Graph = Readonly<{
	taskGroups: HashMap.HashMap<string, TaskGroupSeen>
	tasks: HashMap.HashMap<string, Readonly<{ root: string; ended: boolean }>>
	retired: HashSet.HashSet<string>
}>

const emptyGraph: Graph = {
	taskGroups: HashMap.empty(),
	tasks: HashMap.empty(),
	retired: HashSet.empty()
}

const opened = (graph: Graph, taskGroup: string, root: string): Graph => ({
	...graph,
	taskGroups: HashMap.set(graph.taskGroups, taskGroup, { root, children: [], finished: false })
})

const adopt = (graph: Graph, owner: string, child: string): Graph => ({
	...graph,
	taskGroups: HashMap.modify(graph.taskGroups, owner, (row) => ({
		...row,
		children: Arr.append(row.children, child)
	}))
})

const childEnded = (graph: Graph, child: string): boolean =>
	graph.tasks.pipe(
		HashMap.get(child),
		Option.exists((row) => row.ended)
	) ||
	graph.taskGroups.pipe(
		HashMap.get(child),
		Option.exists((row) => row.finished)
	)

const taskRoot = (task: TaskId) => rootText(rootOfTask(task))
const taskGroupRoot = (taskGroup: TaskGroupId) => rootText(rootOfTaskGroup(taskGroup))

/** The graph a trace's facts open, finish and end, with the first break a check finds as it goes. */
const walkGraph = (
	trace: Trace,
	check: (graph: Graph, fact: Fact, entry: Entry) => Option.Option<InvariantBroken>
): Option.Option<InvariantBroken> =>
	firstBreak<Graph>(trace, emptyGraph, (graph, fact, entry) => {
		const broke = check(graph, fact, entry)
		if (Option.isSome(broke)) {
			return { _tag: "Broken", failure: broke.value }
		}
		switch (fact._tag) {
			case "Admitted":
				return ok(
					opened(
						graph,
						taskGroupText({ _tag: "RootTaskGroup", root: fact.root }),
						rootText(fact.root)
					)
				)
			case "Opened":
				return ok(
					adopt(
						opened(graph, taskGroupText(fact.taskGroup), taskGroupRoot(fact.taskGroup)),
						taskGroupText(fact.owner),
						taskGroupText(fact.taskGroup)
					)
				)
			case "Spawned": {
				const spawned: Graph = {
					...graph,
					tasks: HashMap.set(graph.tasks, taskText(fact.task), {
						root: taskRoot(fact.task),
						ended: false
					})
				}
				return ok(
					fact.task._tag === "FinishTask"
						? spawned
						: adopt(spawned, taskGroupText(fact.taskGroup), taskText(fact.task))
				)
			}
			case "Finished":
				return ok({
					...graph,
					taskGroups: HashMap.modify(graph.taskGroups, taskGroupText(fact.taskGroup), (row) => ({
						...row,
						finished: true
					}))
				})
			case "Retired":
				return ok({ ...graph, retired: HashSet.add(graph.retired, rootText(fact.root)) })
			case "Done":
			case "Failed":
				return ok({
					...graph,
					tasks: HashMap.modify(graph.tasks, taskText(fact.task), (row) => ({
						...row,
						ended: true
					}))
				})
			case "Claimed":
			case "Read":
			case "Seated":
			case "Unseated":
			case "Retried":
			case "Wrote":
			case "Paused":
			case "Resumed":
			case "Deployed":
				return ok(graph)
		}
	})

/** Each task group finishes once, and only after every child it owns ended. */
export const taskGroupOnce = (observations: Observations): Option.Option<InvariantBroken> =>
	walkGraph(observations.trace, (graph, fact, entry) => {
		if (fact._tag !== "Finished") {
			return Option.none()
		}
		const taskGroup = taskGroupText(fact.taskGroup)
		return graph.taskGroups.pipe(
			HashMap.get(taskGroup),
			Option.match({
				onNone: () =>
					broken(
						"task-group-once",
						`${taskGroup} finished without being opened, ${whereOf(entry)}`
					),
				onSome: (row) => {
					if (row.finished) {
						return broken("task-group-once", `${taskGroup} finished twice, ${whereOf(entry)}`)
					}
					return Option.match(
						Arr.findFirst(row.children, (child) => !childEnded(graph, child)),
						{
							onNone: () => Option.none(),
							onSome: (child) =>
								broken(
									"task-group-once",
									`${taskGroup} finished before its child ${child} ended, ${whereOf(entry)}`
								)
						}
					)
				}
			})
		)
	})

/**
 * No fire-and-forget: every task and task group is opened inside a task group that exists, is not retired and has not finished,
 * and a root retires only once everything inside it ended, so no work runs that its task group will not wait for.
 */
export const owned = (observations: Observations): Option.Option<InvariantBroken> =>
	walkGraph(observations.trace, (graph, fact, entry) => {
		const inside = (owner: TaskGroupId, what: string) =>
			graph.taskGroups.pipe(
				HashMap.get(taskGroupText(owner)),
				Option.match({
					onNone: () =>
						broken(
							"owned",
							`${what} was opened in ${taskGroupText(owner)}, which is not open, ${whereOf(entry)}`
						),
					onSome: (row) =>
						row.finished || HashSet.has(graph.retired, row.root)
							? broken(
									"owned",
									`${what} was opened in ${taskGroupText(owner)} after it ended, so nothing joins it, ${whereOf(entry)}`
								)
							: Option.none()
				})
			)
		switch (fact._tag) {
			case "Spawned":
				return inside(fact.taskGroup, taskText(fact.task))
			case "Opened":
				return inside(fact.owner, taskGroupText(fact.taskGroup))
			case "Retired": {
				const root = rootText(fact.root)
				return graph.tasks.pipe(
					HashMap.toEntries,
					Arr.findFirst(([, row]) => row.root === root && !row.ended),
					Option.match({
						onNone: () => Option.none(),
						onSome: ([task]) =>
							broken(
								"owned",
								`${root} retired with ${task} still pending, so nothing joins it, ${whereOf(entry)}`
							)
					})
				)
			}
			case "Admitted":
			case "Claimed":
			case "Read":
			case "Seated":
			case "Unseated":
			case "Retried":
			case "Done":
			case "Wrote":
			case "Failed":
			case "Finished":
			case "Paused":
			case "Resumed":
			case "Deployed":
				return Option.none()
		}
	})

/** The task whose own call an entry is: a claim's or a commit's, which may give back that task's own seats. */
const callerOf = (entry: Entry): Option.Option<string> => {
	switch (entry.command._tag) {
		case "Claim":
		case "Commit":
			return Option.some(taskText(entry.command.task))
		case "Admit":
		case "Write":
		case "Census":
		case "Retire":
		case "Pause":
		case "Resume":
		case "Deploy":
			return Option.none()
	}
}

/**
 * A seat never has two holders: a seat is taken only when no one holds it; a claim's seat is given back only by its
 * own task's call or, once its lease ran out, by whoever takes it; a counted resource's seat is one of its declared
 * seats; and a claim takes one seat of each resource its task holds, so the resource's bound is exact.
 */
export const seats = (observations: Observations): Option.Option<InvariantBroken> => {
	const counted = new Map(
		Arr.map(observations.program.resources, (resource) => [resource.name, resource.seats] as const)
	)
	const within = (seat: SeatKey): boolean =>
		Option.match(Option.fromNullishOr(counted.get(seat.resource)), {
			onNone: () => true,
			onSome: (count) => Arr.contains(Arr.map(ordinals(count), String), seat.seat)
		})
	const holders = new Map<string, Holder>()
	const until = new Map<string, number>()
	const holds = new Map<string, ReadonlyArray<string>>()
	for (const entry of observations.trace) {
		const where = whereOf(entry)
		for (const fact of entry.facts) {
			if (fact._tag === "Spawned") {
				holds.set(taskText(fact.task), fact.holds)
			}
			if (fact._tag === "Claimed") {
				until.set(claimText(fact.task, fact.attempt), fact.until)
				const holder = holderText({ _tag: "Claim", task: fact.task, attempt: fact.attempt })
				const taken = Arr.flatMap(entry.facts, (other) =>
					other._tag === "Seated" && holderText(other.holder) === holder
						? [other.seat.resource]
						: []
				)
				const needed = holds.get(taskText(fact.task)) ?? []
				if (!Arr.every(needed, (resource) => Arr.contains(taken, resource))) {
					return broken(
						"seats",
						`${holder} was claimed without a seat of each of ${Arr.join(needed, ", ")}, ${where}`
					)
				}
			}
			if (fact._tag === "Seated") {
				const seat = seatText(fact.seat)
				if (!within(fact.seat)) {
					return broken("seats", `${seat} is not one of its resource's seats, ${where}`)
				}
				const current = holders.get(seat)
				if (current !== undefined) {
					return broken(
						"seats",
						`${seat} was taken by ${holderText(fact.holder)} while ${holderText(current)} held it, ${where}`
					)
				}
				holders.set(seat, fact.holder)
			}
			if (fact._tag === "Unseated") {
				const holder = fact.holder
				if (holder._tag === "Claim") {
					const own = Option.contains(callerOf(entry), taskText(holder.task))
					const end = until.get(claimText(holder.task, holder.attempt)) ?? fact.at
					if (!own && end > fact.at) {
						return broken(
							"seats",
							`${seatText(fact.seat)} was taken from ${holderText(holder)}, whose lease runs to ${end}, ${where}`
						)
					}
				}
				holders.delete(seatText(fact.seat))
			}
			if (fact._tag === "Retired") {
				const root = rootText(fact.root)
				for (const [seat, holder] of holders) {
					if (rootOfHolder(holder) === root) {
						holders.delete(seat)
					}
				}
			}
		}
	}
	return Option.none()
}

/** The root a seat's holder belongs to. */
const rootOfHolder = (holder: Holder): string => {
	switch (holder._tag) {
		case "Claim":
			return taskRoot(holder.task)
		case "TaskGroup":
			return taskGroupRoot(holder.taskGroup)
	}
}

/**
 * Never two live runs of one exclusive root kind under one key: a root admitted while another run of its key is live
 * ends `Held` in the same entry, opening nothing.
 */
export const exclusive = (observations: Observations): Option.Option<InvariantBroken> => {
	const live = new Map<string, string>()
	const keys = new Map<string, string>()
	for (const entry of observations.trace) {
		const contested = new Set<string>()
		for (const fact of entry.facts) {
			if (fact._tag === "Admitted" && fact.exclusive._tag === "Exclusive") {
				const taskGroup = taskGroupText({ _tag: "RootTaskGroup", root: fact.root })
				const key = `${fact.root.kind}[${fact.exclusive.key}]`
				if (live.has(key)) {
					contested.add(taskGroup)
				} else {
					live.set(key, taskGroup)
					keys.set(taskGroup, key)
				}
			}
			if (fact._tag === "Finished") {
				const taskGroup = taskGroupText(fact.taskGroup)
				const key = keys.get(taskGroup)
				if (fact.ending === "Held") {
					contested.delete(taskGroup)
				} else if (key !== undefined && live.get(key) === taskGroup) {
					live.delete(key)
				}
			}
		}
		const twice = Arr.head(Arr.fromIterable(contested))
		if (Option.isSome(twice)) {
			return broken(
				"exclusive",
				`${twice.value} was admitted while another run of its key was live, and ran, ${whereOf(entry)}`
			)
		}
	}
	return Option.none()
}

/**
 * What a trace says the model held for its reads at a point: the tasks not yet ended, each with its kind and its
 * root's kind, and the app's rows by relation and key, as every write before it left them.
 */
type Held = Readonly<{
	pending: HashMap.HashMap<string, Readonly<{ kind: string; root: string }>>
	app: HashMap.HashMap<string, HashMap.HashMap<string, Datum>>
}>

const emptyHeld: Held = { pending: HashMap.empty(), app: HashMap.empty() }

/** What the model holds for reads after one more fact. */
const heldAfter = (held: Held, fact: Fact): Held => {
	if (fact._tag === "Spawned") {
		return {
			...held,
			pending: HashMap.set(held.pending, taskText(fact.task), {
				kind: fact.kind,
				root: rootOfTask(fact.task).kind
			})
		}
	}
	if (fact._tag === "Done" || fact._tag === "Failed") {
		return { ...held, pending: HashMap.remove(held.pending, taskText(fact.task)) }
	}
	if (fact._tag === "Wrote") {
		const relation = held.app.pipe(
			HashMap.get(fact.write.relation),
			Option.getOrElse(() => HashMap.empty<string, Datum>())
		)
		return {
			...held,
			app: HashMap.set(
				held.app,
				fact.write.relation,
				HashMap.set(relation, fact.write.key, fact.write.value)
			)
		}
	}
	return held
}

const BY_KEY = Order.mapInput(Order.String, (row: Readonly<{ key: string }>) => row.key)

/** The rows a query returns from what the model holds, by key, evaluated here from the trace alone. */
const rowsAt = (
	held: Held,
	query: Query
): ReadonlyArray<Readonly<{ key: string; value: Datum }>> => {
	switch (query._tag) {
		case "Pending":
			return Arr.sort(
				held.pending.pipe(
					HashMap.toEntries,
					Arr.flatMap(([key, task]) =>
						Arr.contains(query.roots, task.root) ? [{ key, value: task.kind }] : []
					)
				),
				BY_KEY
			)
		case "Row":
		case "Rows": {
			const rows = held.app.pipe(
				HashMap.get(query.relation),
				Option.getOrElse(() => HashMap.empty<string, Datum>()),
				HashMap.toEntries,
				Arr.map(([key, value]) => ({ key, value })),
				Arr.sort(BY_KEY)
			)
			return query._tag === "Rows" ? rows : Arr.filter(rows, (row) => row.key === query.key)
		}
	}
}

/** Replays the reads of a trace, checking each fact against it before it applies. */
const replayReads = (
	trace: Trace,
	check: (held: Held, fact: Fact, entry: Entry) => Option.Option<InvariantBroken>
): Option.Option<InvariantBroken> =>
	firstBreak<Held>(trace, emptyHeld, (held, fact, entry) => {
		const broke = check(held, fact, entry)
		return Option.isSome(broke)
			? { _tag: "Broken", failure: broke.value }
			: ok(heldAfter(held, fact))
	})

/**
 * Each root of a kind with a precondition was admitted while its read was empty, the read evaluated here from the
 * trace alone: the tasks pending under roots of the kinds it names, or the rows of the app relation it names.
 */
export const precondition = (observations: Observations): Option.Option<InvariantBroken> => {
	const preconditions = new Map(
		Arr.flatMap(observations.program.roots, (root) =>
			root.precondition._tag === "Idle" ? [[root.kind, root.precondition.query] as const] : []
		)
	)
	return replayReads(observations.trace, (held, fact, entry) => {
		if (fact._tag !== "Admitted") {
			return Option.none()
		}
		return Option.flatMap(Option.fromNullishOr(preconditions.get(fact.root.kind)), (query) => {
			const rows = rowsAt(held, query)
			return Arr.isReadonlyArrayNonEmpty(rows)
				? broken(
						"precondition",
						`${rootText(fact.root)} was admitted while its precondition read ${Arr.join(
							Arr.map(Arr.take(rows, 3), (row) => row.key),
							", "
						)}, ${whereOf(entry)}`
					)
				: Option.none()
		})
	})
}

/**
 * Every recorded read is the rows its query held where it was taken, the query evaluated here from the trace alone (the
 * app's rows as every write before it left them, or the tasks not yet ended under roots of the kinds it names): a
 * claim's reads, recorded with its result, as the model stood at the claim; a precondition, at its admission.
 */
export const reads = (observations: Observations): Option.Option<InvariantBroken> => {
	const atClaim = new Map<string, Held>()
	return replayReads(observations.trace, (held, fact, entry) => {
		if (fact._tag === "Claimed") {
			atClaim.set(claimText(fact.task, fact.attempt), held)
		}
		if (fact._tag !== "Read") {
			return Option.none()
		}
		const reader = fact.reader
		const taken =
			reader._tag === "Claim"
				? Option.fromNullishOr(atClaim.get(claimText(reader.task, reader.attempt)))
				: Option.some(held)
		return Option.match(taken, {
			onNone: () =>
				broken("reads", `${fact.name} was recorded for a claim nobody took, ${whereOf(entry)}`),
			onSome: (then) => {
				const expected = textOf(Arr.map(rowsAt(then, fact.query), (row): Datum => row))
				return expected === textOf(fact.value)
					? Option.none()
					: broken(
							"reads",
							`${fact.name} recorded ${textOf(fact.value)} where its query held ${expected}, ${whereOf(entry)}`
						)
			}
		})
	})
}

/** Every accepted call made again at once added nothing. */
export const rerun = (observations: Observations): Option.Option<InvariantBroken> =>
	Option.flatMap(
		Arr.findFirst(observations.reruns, (made) => Arr.isReadonlyArrayNonEmpty(made.again.facts)),
		(made) =>
			broken(
				"rerun",
				`${made.entry.command._tag} ${whereOf(made.entry)} made again added ${Arr.join(
					Arr.map(made.again.facts, (fact) => fact._tag),
					", "
				)}`
			)
	)

/**
 * A claim or commit from a deployment older than the current one is answered `stale`, and the fair phase drained every
 * old deployment's messages and workers.
 */
export const staleDrains = (observations: Observations): Option.Option<InvariantBroken> => {
	let current = 0
	for (const entry of observations.trace) {
		const command = entry.command
		if (
			(command._tag === "Claim" || command._tag === "Commit") &&
			command.deployment < current &&
			entry.answer !== "stale"
		) {
			return broken(
				"stale-drains",
				`deployment ${command.deployment} was answered ${entry.answer} after deployment ${current}, ${whereOf(entry)}`
			)
		}
		for (const fact of entry.facts) {
			if (fact._tag === "Deployed") {
				current = fact.deployment
			}
		}
	}
	return observations.end._tag === "Undrained"
		? broken(
				"stale-drains",
				`deployments ${Arr.join(Arr.map(observations.end.deployments, String), ", ")} still had messages or workers at ${observations.end.at}`
			)
		: Option.none()
}

/** The fair phase ended with every root finished and retired, no task left waiting past its patience. */
export const noStall = (observations: Observations): Option.Option<InvariantBroken> => {
	const end = observations.end
	switch (end._tag) {
		case "Quiescent":
		case "Undrained":
			return Option.none()
		case "Stalled":
			return broken(
				"no-stall",
				`nothing moved from ${end.since} to ${end.at}, past the patience of ${end.patience}, with ${Arr.join(Arr.take(end.pending, 4), ", ")} pending`
			)
		case "Spent":
			return broken(
				"no-stall",
				`the fair phase spent its budget at ${end.at} with ${Arr.join(Arr.take(end.pending, 4), ", ")} pending`
			)
	}
}

/**
 * Every span a declared window is open for, from the fair phase's start to its end, holds a census tick: a window that
 * misses every tick is never rung, since only the census rings what a window's opening made eligible.
 */
export const windowTick = (observations: Observations): Option.Option<InvariantBroken> => {
	const ticks = Arr.flatMap(observations.trace, (entry) =>
		entry.command._tag === "Census" && entry.at >= observations.fairFrom ? [entry.at] : []
	)
	const until = observations.end.at
	for (const window of windowsOf(observations.program)) {
		const first = Math.ceil((observations.fairFrom - window.opens) / window.period)
		for (
			let period = Math.max(0, first);
			period * window.period + window.closes <= until;
			period += 1
		) {
			const opens = period * window.period + window.opens
			const closes = period * window.period + window.closes
			if (!Arr.some(ticks, (tick) => tick >= opens && tick < closes)) {
				return broken(
					"window-tick",
					`the window open over [${opens}, ${closes}) held no census tick`
				)
			}
		}
	}
	return Option.none()
}

/**
 * A wake re-rung by a later cause is always delivered: every send the transport dropped as a duplicate repeats the
 * cause of the send that first took its key (a retry, a relay's replay of one position), never a later one.
 */
export const rewake = (observations: Observations): Option.Option<InvariantBroken> => {
	const first = new Map<string, string>()
	for (const sent of observations.sends) {
		switch (sent.fate) {
			case "queued":
				first.set(sent.key, sent.cause)
				break
			case "deduplicated": {
				const cause = first.get(sent.key) ?? sent.cause
				if (cause !== sent.cause) {
					return broken(
						"rewake",
						`${sent.task} was rung by ${sent.cause} at ${sent.at} and dropped as a duplicate of ${cause}'s key ${sent.key}`
					)
				}
				break
			}
			case "dropped":
		}
	}
	return Option.none()
}

/** Each invariant's check. */
export const CHECKS: Readonly<
	Record<Invariant, (observations: Observations) => Option.Option<InvariantBroken>>
> = {
	"no-stall": noStall,
	"one-result": oneResult,
	"task-group-once": taskGroupOnce,
	seats,
	exclusive,
	precondition,
	reads,
	rerun,
	"stale-drains": staleDrains,
	owned,
	"window-tick": windowTick,
	rewake
}

/** The first of `invariants` the observations break, if any. */
export const firstBroken = (
	invariants: ReadonlyArray<Invariant>,
	observations: Observations
): Option.Option<InvariantBroken> =>
	Arr.reduce(invariants, Option.none<InvariantBroken>(), (found, invariant) =>
		Option.orElse(found, () => CHECKS[invariant](observations))
	)
