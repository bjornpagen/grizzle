import { Array as Arr, Equal, HashMap, HashSet, Option, Order } from "effect"
import { type Datum, textOf } from "#datum.ts"
import {
	type Answer,
	type By,
	type Command,
	type Entry,
	type Fact,
	type Failure,
	type Holder,
	holderText,
	type Reported,
	type TaskGroupEnding,
	type SeatKey,
	seatText,
	type Taken,
	type Target,
	targetText
} from "#facts.ts"
import {
	type RootKey,
	rootOfTaskGroup,
	rootOfTask,
	rootText,
	type TaskGroupId,
	type TaskId,
	taskGroupText,
	taskText
} from "#identity.ts"
import {
	type Admission,
	type Exclusivity,
	type ChildEnding,
	type Claimed,
	type Counts,
	isOpenAt,
	type Ladder,
	type Next,
	ordinals,
	type Query,
	type Read,
	type Resource,
	type Row,
	type Runs,
	type TaskGroupChild,
	type TaskGroupWork,
	type Settled,
	type TaskChild,
	type Schedule,
	type Write
} from "#program.ts"

/** How a task ended, as its row holds it: the combined facts that ended it. */
export type Ending =
	| Readonly<{ _tag: "Done"; attempt: number; output: Datum; writes: ReadonlyArray<Write> }>
	| Readonly<{ _tag: "Failed"; attempt: number; failure: Failure }>

/** A claim in force: its number, the turn that holds it, the tick its lease ends, and the deployment that took it. */
export type Hold = Readonly<{ attempt: number; turn: string; until: number; deployment: number }>

/**
 * Where a task stands: due at a tick (`since` the tick the fact that made it due committed), held by its latest
 * claim (whose lease may have run out, which makes it due again at `until` and its next claim a reclaim), or ended.
 */
export type Phase =
	| Readonly<{ _tag: "Due"; at: number; since: number }>
	| Readonly<{ _tag: "Held"; hold: Hold }>
	| Readonly<{ _tag: "Ended"; ending: Ending }>

/** Whether a task is one of its task group's children or the task group's finish. */
export type Role = "Child" | "Finish"

/**
 * A task's row: its identity, kind, input, owning task group (fixed at spawn), its root's row (fixed at its admission) and
 * role; its work; where it stands; its claims so far, the attempts and waits it spent; and the retry its latest claim
 * committed, if one did.
 */
export type TaskRow = Readonly<{
	id: TaskId
	text: string
	kind: string
	input: Datum
	taskGroup: string
	rooted: RootRow
	role: Role
	runs: Runs
	reads: ReadonlyArray<Read>
	run: (claimed: Claimed) => Settled
	phase: Phase
	claims: number
	attempts: number
	waits: number
	retried:
		| Readonly<{ _tag: "Initial" }>
		| Readonly<{ _tag: "Retried"; attempt: number; at: number; counts: Counts }>
}>

/** A task group's child, by the kind of row it is and its key. */
export type ChildRef = Readonly<{ _tag: "Task" | "TaskGroup"; text: string }>

/**
 * A task group's row: its identity, kind, its root's row (fixed at its admission) and owner, its work, its children so far,
 * its finishes and its ending.
 */
export type TaskGroupRow = Readonly<{
	id: TaskGroupId
	text: string
	kind: string
	rooted: RootRow
	owner: Readonly<{ _tag: "Root" }> | Readonly<{ _tag: "Child"; parent: string }>
	work: TaskGroupWork
	children: ReadonlyArray<ChildRef>
	finishes: ReadonlyArray<string>
	ending: TaskGroupEnding | "Running"
}>

/**
 * A root's row: its key, its kind, its task group, its age (its admission's position among every admission), the key of the
 * exclusivity seat its run holds, and the window its tasks run in.
 */
export type RootRow = Readonly<{
	key: RootKey
	text: string
	kind: string
	taskGroup: string
	age: number
	exclusive: Exclusivity<string>
	window: Schedule
}>

/** A seat's row: the seat and its holder. A seat with no row is free. */
export type SeatRow = Readonly<{ seat: SeatKey; holder: Holder }>

/**
 * What a root whose input its request gives was requested with: its kind's input heading at its first request, and
 * its input's canonical text. A key names one input under one heading.
 */
export type Requested = Readonly<{ heading: string; input: string }>

/**
 * The model's state: a projection of the facts it holds, keyed by canonical text. The retired root keys, which never
 * recur, survive their graphs, and so do what each root was requested with and the app's own relations, which tasks'
 * writes and the app's transactions land in.
 */
export type State = Readonly<{
	roots: HashMap.HashMap<string, RootRow>
	retired: HashSet.HashSet<string>
	requested: HashMap.HashMap<string, Requested>
	taskGroups: HashMap.HashMap<string, TaskGroupRow>
	tasks: HashMap.HashMap<string, TaskRow>
	seats: HashMap.HashMap<string, SeatRow>
	paused: HashSet.HashSet<string>
	deployment: number
	admitted: number
	app: HashMap.HashMap<string, HashMap.HashMap<string, Datum>>
}>

/** The empty model, under deployment 0. */
export const emptyState: State = {
	roots: HashMap.empty(),
	retired: HashSet.empty(),
	requested: HashMap.empty(),
	taskGroups: HashMap.empty(),
	tasks: HashMap.empty(),
	seats: HashMap.empty(),
	paused: HashSet.empty(),
	deployment: 0,
	admitted: 0,
	app: HashMap.empty()
}

type FactOf<T extends Fact["_tag"]> = Extract<Fact, Readonly<{ _tag: T }>>

/** A fact that starts nothing new. */
type PlainFact = Exclude<Fact, Readonly<{ _tag: "Admitted" | "Opened" | "Spawned" }>>

/**
 * A fact as the model applies it: the facts that start something carry the rows they start, built where the call is
 * made with the work their typed code erased, which the trace leaves out.
 */
type Event =
	| Readonly<{
			_tag: "Admit"
			fact: FactOf<"Admitted">
			root: RootRow
			taskGroup: TaskGroupRow
			source: Admission["source"]
	  }>
	| Readonly<{ _tag: "Open"; fact: FactOf<"Opened">; taskGroup: TaskGroupRow }>
	| Readonly<{ _tag: "Spawn"; fact: FactOf<"Spawned">; row: TaskRow }>
	| Readonly<{ _tag: "Plain"; fact: PlainFact }>

/** A task's ending, if it ended. */
export const endingOf = (row: TaskRow): Option.Option<Ending> =>
	row.phase._tag === "Ended" ? Option.some(row.phase.ending) : Option.none()

const withTask = (state: State, text: string, change: (row: TaskRow) => TaskRow): State =>
	state.tasks.pipe(
		HashMap.get(text),
		Option.match({
			onNone: () => state,
			onSome: (row) => ({ ...state, tasks: HashMap.set(state.tasks, text, change(row)) })
		})
	)

const withTaskGroup = (
	state: State,
	text: string,
	change: (row: TaskGroupRow) => TaskGroupRow
): State =>
	state.taskGroups.pipe(
		HashMap.get(text),
		Option.match({
			onNone: () => state,
			onSome: (row) => ({ ...state, taskGroups: HashMap.set(state.taskGroups, text, change(row)) })
		})
	)

const ended = (row: TaskRow, ending: Ending): TaskRow => ({
	...row,
	phase: { _tag: "Ended", ending }
})

const taskGroupRowOf = (
	id: TaskGroupId,
	kind: string,
	rooted: RootRow,
	owner: TaskGroupRow["owner"],
	work: TaskGroupWork
): TaskGroupRow => ({
	id,
	text: taskGroupText(id),
	kind,
	rooted,
	owner,
	work,
	children: [],
	finishes: [],
	ending: "Running"
})

/** The root a holder belongs to. */
const rootOfHolder = (holder: Holder): string => {
	switch (holder._tag) {
		case "Claim":
			return rootText(rootOfTask(holder.task))
		case "TaskGroup":
			return rootText(rootOfTaskGroup(holder.taskGroup))
	}
}

const spawnedRow = (
	fact: FactOf<"Spawned">,
	child: TaskChild,
	role: Role,
	rooted: RootRow
): TaskRow => ({
	id: fact.task,
	text: taskText(fact.task),
	kind: fact.kind,
	input: fact.input,
	taskGroup: taskGroupText(fact.taskGroup),
	rooted,
	role,
	runs: child.work.runs,
	reads: child.work.reads,
	run: child.work.run,
	phase: { _tag: "Due", at: fact.due, since: fact.at },
	claims: 0,
	attempts: 0,
	waits: 0,
	retried: { _tag: "Initial" }
})

/** The model's state after one more fact: the definition of each fact. */
const apply = (state: State, event: Event): State => {
	switch (event._tag) {
		case "Admit":
			return {
				...state,
				roots: HashMap.set(state.roots, event.root.text, event.root),
				requested:
					event.source._tag === "Given"
						? HashMap.set(state.requested, event.root.text, {
								heading: event.source.heading,
								input: textOf(event.source.admits.input)
							})
						: state.requested,
				admitted: state.admitted + 1,
				taskGroups: HashMap.set(state.taskGroups, event.taskGroup.text, event.taskGroup)
			}
		case "Open": {
			const text = event.taskGroup.text
			const opened: State = {
				...state,
				taskGroups: HashMap.set(state.taskGroups, text, event.taskGroup)
			}
			return withTaskGroup(opened, taskGroupText(event.fact.owner), (row) => ({
				...row,
				children: Arr.append(row.children, { _tag: "TaskGroup", text })
			}))
		}
		case "Spawn": {
			const row = event.row
			return withTaskGroup(
				{ ...state, tasks: HashMap.set(state.tasks, row.text, row) },
				row.taskGroup,
				(owner) =>
					row.role === "Child"
						? { ...owner, children: Arr.append(owner.children, { _tag: "Task", text: row.text }) }
						: { ...owner, finishes: Arr.append(owner.finishes, row.text) }
			)
		}
		case "Plain":
			return applyPlain(state, event.fact)
	}
}

const applyPlain = (state: State, fact: PlainFact): State => {
	switch (fact._tag) {
		case "Claimed":
			return withTask(state, taskText(fact.task), (row) => ({
				...row,
				phase: {
					_tag: "Held",
					hold: {
						attempt: fact.attempt,
						turn: fact.turn,
						until: fact.until,
						deployment: fact.deployment
					}
				},
				claims: row.claims + 1,
				attempts: row.attempts + (row.phase._tag === "Held" ? 1 : 0)
			}))
		case "Read":
			return state
		case "Seated":
			return {
				...state,
				seats: HashMap.set(state.seats, seatText(fact.seat), {
					seat: fact.seat,
					holder: fact.holder
				})
			}
		case "Unseated": {
			const text = seatText(fact.seat)
			const held = state.seats.pipe(
				HashMap.get(text),
				Option.exists((row) => holderText(row.holder) === holderText(fact.holder))
			)
			return held ? { ...state, seats: HashMap.remove(state.seats, text) } : state
		}
		case "Retried":
			return withTask(state, taskText(fact.task), (row) => ({
				...row,
				phase: { _tag: "Due", at: fact.due, since: fact.at },
				attempts: row.attempts + (fact.counts === "attempt" ? 1 : 0),
				waits: row.waits + (fact.counts === "wait" ? 1 : 0),
				retried: { _tag: "Retried", attempt: fact.attempt, at: fact.due, counts: fact.counts }
			}))
		case "Done":
			return withTask(state, taskText(fact.task), (row) =>
				ended(row, { _tag: "Done", attempt: fact.attempt, output: fact.output, writes: [] })
			)
		case "Wrote": {
			const relation = state.app.pipe(
				HashMap.get(fact.write.relation),
				Option.getOrElse(() => HashMap.empty<string, Datum>())
			)
			const app = HashMap.set(
				state.app,
				fact.write.relation,
				HashMap.set(relation, fact.write.key, fact.write.value)
			)
			switch (fact.writer._tag) {
				case "App":
					return { ...state, app }
				case "Task":
					return {
						...withTask(state, taskText(fact.writer.task), (row) =>
							row.phase._tag === "Ended" && row.phase.ending._tag === "Done"
								? ended(row, {
										...row.phase.ending,
										writes: Arr.append(row.phase.ending.writes, fact.write)
									})
								: row
						),
						app
					}
			}
		}
		case "Failed":
			return withTask(state, taskText(fact.task), (row) =>
				ended(row, { _tag: "Failed", attempt: fact.attempt, failure: fact.failure })
			)
		case "Finished":
			return withTaskGroup(state, taskGroupText(fact.taskGroup), (row) => ({
				...row,
				ending: fact.ending
			}))
		case "Paused":
			return { ...state, paused: HashSet.add(state.paused, targetText(fact.target)) }
		case "Resumed":
			return { ...state, paused: HashSet.remove(state.paused, targetText(fact.target)) }
		case "Deployed":
			return { ...state, deployment: fact.deployment }
		case "Retired": {
			const root = rootText(fact.root)
			const kept = <R extends Readonly<{ rooted: RootRow }>>(rows: HashMap.HashMap<string, R>) =>
				HashMap.filter(rows, (row) => row.rooted.text !== root)
			return {
				...state,
				roots: HashMap.remove(state.roots, root),
				retired: HashSet.add(state.retired, root),
				taskGroups: kept(state.taskGroups),
				tasks: kept(state.tasks),
				seats: HashMap.filter(state.seats, (row) => rootOfHolder(row.holder) !== root)
			}
		}
	}
}

/** Whether a commit may land, is a re-run of what already landed, or is lost. */
export type Fence = "open" | "rerun" | "lost"

/** Only the current deployment can make a call. */
const serves = (caller: number, current: number): boolean => caller === current

/** Whether a claim whose lease ends at `until` has lapsed at `at`, so its seats are free. */
const leaseLapsed = (until: number, at: number): boolean => until <= at

/** Whether `spent` attempts end a ladder, so the task fails: a ladder of attempts ends at its count, and `Never` never. */
const exhausted = (spent: number, ladder: Ladder): boolean => {
	switch (ladder._tag) {
		case "Attempts":
			return spent >= ladder.attempts
		case "Never":
			return false
	}
}

/** Whether an ending is the one a claim's report would land: the same claim, the same output and writes, or failure. */
const isLanded = (ending: Ending, attempt: number, reported: Reported): boolean => {
	if (ending.attempt !== attempt) {
		return false
	}
	switch (ending._tag) {
		case "Done":
			return (
				reported._tag === "Output" &&
				Equal.equals(ending.output, reported.output) &&
				Equal.equals(ending.writes, reported.writes)
			)
		case "Failed":
			switch (ending.failure._tag) {
				case "Refused":
					return reported._tag === "Failure" && Equal.equals(ending.failure.error, reported.error)
				case "LadderEnded":
					return ending.failure.last === "retried" && reported._tag === "Retry"
			}
	}
}

/**
 * The fence, on the claim's key `(task, attempt)` alone: a commit lands only on the task's latest claim while it holds
 * no result, whatever its lease; the same report again is a re-run; anything else is lost. Sound because retired keys
 * never recur: a task key names one task for ever, so its claim `attempt` is one claim, one holder.
 */
const fence = (row: TaskRow, attempt: number, reported: Reported): Fence => {
	switch (row.phase._tag) {
		case "Ended":
			return isLanded(row.phase.ending, attempt, reported) ? "rerun" : "lost"
		case "Held":
			return row.phase.hold.attempt === attempt ? "open" : "lost"
		case "Due":
			return row.retried._tag === "Retried" &&
				row.retried.attempt === attempt &&
				reported._tag === "Retry" &&
				row.retried.at === reported.at &&
				row.retried.counts === reported.counts
				? "rerun"
				: "lost"
	}
}

/** Whether a task group's child has ended. */
const childEnded = (state: State, child: ChildRef): boolean => {
	switch (child._tag) {
		case "Task":
			return state.tasks.pipe(
				HashMap.get(child.text),
				Option.exists((row) => Option.isSome(endingOf(row)))
			)
		case "TaskGroup":
			return state.taskGroups.pipe(
				HashMap.get(child.text),
				Option.exists((row) => row.ending !== "Running")
			)
	}
}

/** Whether every child of a task group has ended, so its finish is due. */
const complete = (taskGroup: TaskGroupRow, state: State): boolean =>
	Arr.every(taskGroup.children, (child) => childEnded(state, child))

/** Whether a root may be retired: its task group has ended, so nothing of its graph still runs. */
const retirable = (state: State, root: RootRow): boolean =>
	state.taskGroups.pipe(
		HashMap.get(root.taskGroup),
		Option.exists((taskGroup) => taskGroup.ending !== "Running")
	)

/** The finish a complete task group spawns, keyed by its task group alone: none once it has one. */
const finishOf = (taskGroup: TaskGroupRow): Option.Option<TaskId> =>
	Arr.isReadonlyArrayEmpty(taskGroup.finishes)
		? Option.some({ _tag: "FinishTask", taskGroup: taskGroup.id })
		: Option.none()

/** One call's answer: the model after it, how it answered, and the trace entry it adds. */
export type Answered = Readonly<{ state: State; answer: Answer; entry: Entry }>

/**
 * What a won claim hands its holder: the task, the claim's number, the turn holding it, its lease's end, how it runs,
 * its work, what its body sees, and the reads it took as data, which the holder's commit stores with its result.
 */
export type Lease = Readonly<{
	task: TaskId
	text: string
	attempt: number
	turn: string
	until: number
	runs: Runs
	run: (claimed: Claimed) => Settled
	claimed: Claimed
	taken: ReadonlyArray<Taken>
}>

/** A claim's answer, with the lease it won, if it won one. */
export type ClaimAnswered = Answered &
	(Readonly<{ _tag: "Skipped" }> | Readonly<{ _tag: "Claimed"; lease: Lease }>)

/** A transaction in progress: the state as of its facts so far, and the facts, in order. */
type Tx = Readonly<{
	state: () => State
	emit: (event: Event) => void
	events: () => ReadonlyArray<Event>
}>

const begin = (state: State): Tx => {
	let current = state
	const events: Array<Event> = []
	return {
		state: () => current,
		emit: (event) => {
			current = apply(current, event)
			events.push(event)
		},
		events: () => events
	}
}

const plain = (fact: PlainFact): Event => ({ _tag: "Plain", fact })

const entryOf = (
	at: number,
	command: Command,
	answer: Answer,
	events: ReadonlyArray<Event>
): Entry => ({
	at,
	command,
	answer,
	facts: Arr.map(events, (event) => event.fact)
})

const answered = (state: State, at: number, command: Command, answer: Answer): Answered => ({
	state,
	answer,
	entry: entryOf(at, command, answer, [])
})

/** A transaction's answer: `accepted` with its facts, or `unchanged` when it added none. */
const committed = (tx: Tx, at: number, command: Command): Answered => {
	const answer: Answer = Arr.isReadonlyArrayEmpty(tx.events()) ? "unchanged" : "accepted"
	return { state: tx.state(), answer, entry: entryOf(at, command, answer, tx.events()) }
}

/** A transaction's answer when it decided the answer itself. */
const decided = (tx: Tx, at: number, command: Command, answer: Answer): Answered => ({
	state: tx.state(),
	answer,
	entry: entryOf(at, command, answer, tx.events())
})

/** What a worker's report says, without the children its edges take, which the model derives itself. */
export const reportedOf = (settled: Settled): Reported => {
	switch (settled._tag) {
		case "Output":
			return { _tag: "Output", output: settled.output, writes: settled.writes }
		case "Failure":
		case "Retry":
			return settled
	}
}

/** The tick a task is due: its due tick, or its lease's end once a claim holds it. */
export const dueAtOf = (row: TaskRow): Option.Option<number> => {
	switch (row.phase._tag) {
		case "Due":
			return Option.some(row.phase.at)
		case "Held":
			return Option.some(row.phase.hold.until)
		case "Ended":
			return Option.none()
	}
}

/**
 * The rows a declared read returns, by key: an app relation's, all of them or the one row of its key; or the tasks not
 * yet ended under roots of some kinds, a precondition's quiescence.
 */
export const rowsOf = (state: State, query: Query): ReadonlyArray<Row> => {
	switch (query._tag) {
		case "Row":
		case "Rows": {
			const relation = state.app.pipe(
				HashMap.get(query.relation),
				Option.getOrElse(() => HashMap.empty<string, Datum>())
			)
			if (query._tag === "Rows") {
				return relation.pipe(
					HashMap.toEntries,
					Arr.map(([key, value]): Row => ({ key, value })),
					Arr.sort(BY_KEY)
				)
			}
			const { key } = query
			return relation.pipe(
				HashMap.get(key),
				Option.match({
					onNone: () => [],
					onSome: (value) => [{ key, value }]
				})
			)
		}
		case "Pending":
			return Arr.sort(
				state.tasks.pipe(
					HashMap.toValues,
					Arr.flatMap((row): ReadonlyArray<Row> =>
						Option.isNone(endingOf(row)) && Arr.contains(query.roots, row.rooted.kind)
							? [{ key: row.text, value: row.kind }]
							: []
					)
				),
				BY_KEY
			)
	}
}

const BY_KEY: Order.Order<Row> = Order.mapInput(Order.String, (row: Row) => row.key)

/** Rows as the datum a `Read` fact stores. */
export const rowsDatum = (rows: ReadonlyArray<Row>): Datum =>
	Arr.map(rows, (row): Datum => ({ key: row.key, value: row.value }))

/** The seat keys of a resource, `"0" … "<seats − 1>"`. */
export const seatsOf = (resource: Resource): ReadonlyArray<SeatKey> =>
	Arr.map(ordinals(resource.seats), (seat) => ({ resource: resource.name, seat: `${seat}` }))

/**
 * Where a task stands for a claim at a tick: eligible, with the seat of each resource it would take, or refused
 * with the answer a claim gets.
 */
export type Standing =
	| Readonly<{ _tag: "Eligible"; seats: ReadonlyArray<SeatKey> }>
	| Readonly<{ _tag: "Refused"; answer: Answer }>

/** A task that could run at a tick but for the seats it needs, and when it is due: what order ranks. */
type Candidate = Readonly<{ row: TaskRow; age: number; due: number }>

/**
 * The order contended seats are given in, durable and the same for every resource: the oldest root first, then the
 * earliest due, then the task's key, so nothing starves and there are no priority or fairness keys.
 */
const BY_ORDER: Order.Order<Candidate> = Order.combine(
	Order.combine(
		Order.mapInput(Order.Number, (candidate: Candidate) => candidate.age),
		Order.mapInput(Order.Number, (candidate: Candidate) => candidate.due)
	),
	Order.mapInput(Order.String, (candidate: Candidate) => candidate.row.text)
)

/** Whether a seat is held: by a task group for its life, or by a claim still its task's latest whose lease runs on. */
const busy = (state: State, seat: SeatKey, at: number): boolean =>
	state.seats.pipe(
		HashMap.get(seatText(seat)),
		Option.exists((row) => {
			const holder = row.holder
			switch (holder._tag) {
				case "TaskGroup":
					return true
				case "Claim":
					return state.tasks.pipe(
						HashMap.get(taskText(holder.task)),
						Option.exists(
							(task) =>
								task.phase._tag === "Held" &&
								task.phase.hold.attempt === holder.attempt &&
								!leaseLapsed(task.phase.hold.until, at)
						)
					)
			}
		})
	)

/** The free seats of a resource at a tick, lowest first. */
const freeOf = (state: State, resource: Resource, at: number): ReadonlyArray<SeatKey> =>
	Arr.filter(seatsOf(resource), (seat) => !busy(state, seat, at))

/** Whether the window of a task's root, if its kind carries one, is open at a tick. */
const windowOpen = (row: TaskRow, at: number): boolean =>
	row.rooted.window._tag === "Always" || isOpenAt(row.rooted.window.window, at)

const touchesPaused = (state: State, row: TaskRow): boolean =>
	HashSet.has(state.paused, targetText({ _tag: "Root", kind: row.rooted.kind })) ||
	Arr.some(row.runs.holds, (resource) =>
		HashSet.has(state.paused, targetText({ _tag: "Resource", name: resource.name }))
	)

/** Where a task stands at a tick before seats are counted: a candidate for seats, or refused. */
const before = (state: State, row: TaskRow, at: number): Option.Option<Answer> => {
	switch (row.phase._tag) {
		case "Ended":
			return Option.some("lost")
		case "Held":
			if (row.phase.hold.until > at) {
				return Option.some("lost")
			}
			break
		case "Due":
			if (row.phase.at > at) {
				return Option.some("early")
			}
	}
	if (!windowOpen(row, at)) {
		return Option.some("closed")
	}
	return touchesPaused(state, row) ? Option.some("paused") : Option.none()
}

/** Every task that could run at a tick but for its seats, in order. */
const candidatesOf = (state: State, at: number): ReadonlyArray<Candidate> =>
	Arr.sort(
		state.tasks.pipe(
			HashMap.toValues,
			Arr.flatMap((row): ReadonlyArray<Candidate> =>
				Option.isSome(before(state, row, at))
					? []
					: [
							{
								row,
								age: row.rooted.age,
								due: Option.getOrElse(dueAtOf(row), () => at)
							}
						]
			)
		),
		BY_ORDER
	)

/**
 * Every candidate's standing at a tick, in order: a task may take a seat of a resource only while fewer
 * candidates ahead of it hold that resource than it has free seats, so older work is never overtaken.
 */
const ranked = (
	state: State,
	at: number
): ReadonlyArray<Readonly<{ row: TaskRow; standing: Standing }>> => {
	const free = new Map<string, ReadonlyArray<SeatKey>>()
	const ahead = new Map<string, number>()
	return Arr.map(candidatesOf(state, at), ({ row }) => {
		const seats = Arr.map(row.runs.holds, (resource) => {
			const known = free.get(resource.name)
			const open = known ?? freeOf(state, resource, at)
			free.set(resource.name, open)
			const rank = ahead.get(resource.name) ?? 0
			ahead.set(resource.name, rank + 1)
			return { open, rank }
		})
		const full = Arr.some(seats, (seat) => Arr.isReadonlyArrayEmpty(seat.open))
		const behind = Arr.some(seats, (seat) => seat.rank >= seat.open.length)
		const standing: Standing = full
			? { _tag: "Refused", answer: "full" }
			: behind
				? { _tag: "Refused", answer: "behind" }
				: {
						_tag: "Eligible",
						seats: Arr.flatMap(seats, (seat) => Arr.take(seat.open, 1))
					}
		return { row, standing }
	})
}

/** Where one task stands at a tick. */
const standingOf = (state: State, row: TaskRow, at: number): Standing =>
	Option.match(before(state, row, at), {
		onSome: (answer): Standing => ({ _tag: "Refused", answer }),
		onNone: () =>
			Option.match(
				Arr.findFirst(ranked(state, at), (ranking) => ranking.row.text === row.text),
				{
					onNone: (): Standing => ({ _tag: "Refused", answer: "lost" }),
					onSome: (ranking) => ranking.standing
				}
			)
	})

/** The tasks eligible at a tick, in order: what the relay and the census ring. */
const eligibleAt = (state: State, at: number): ReadonlyArray<TaskRow> =>
	Arr.flatMap(ranked(state, at), (ranking) =>
		ranking.standing._tag === "Eligible" ? [ranking.row] : []
	)

/**
 * The model's reads of where tasks stand: whether a seat is free, and where a task stands at a tick, by the proposal's eligibility (its parent ended, its due tick passed, every
 * window open, nothing it touches paused, a seat of every resource it holds free) and order.
 */
const standings = { busy, standingOf, eligibleAt } as const

/** The ending each child of a task group reads as, for its finish: done with its output, or failed. */
const endingsOf = (state: State, taskGroup: TaskGroupRow): ReadonlyArray<ChildEnding> =>
	Arr.flatMap(taskGroup.children, (child): ReadonlyArray<ChildEnding> =>
		Option.toArray(endingOfChild(state, child))
	)

const endingOfChild = (state: State, child: ChildRef): Option.Option<ChildEnding> => {
	switch (child._tag) {
		case "Task":
			return state.tasks.pipe(
				HashMap.get(child.text),
				Option.flatMap((row) => Option.map(endingOf(row), (ending) => taskEnding(row.kind, ending)))
			)
		case "TaskGroup":
			return state.taskGroups.pipe(
				HashMap.get(child.text),
				Option.flatMap((row) =>
					row.ending === "Running"
						? Option.none()
						: Option.some(taskGroupEnding(state, row, row.ending))
				)
			)
	}
}

const taskEnding = (kind: string, ending: Ending): ChildEnding => {
	switch (ending._tag) {
		case "Done":
			return { _tag: "Done", kind, output: ending.output }
		case "Failed":
			return { _tag: "Failed", kind }
	}
}

const taskGroupEnding = (
	state: State,
	taskGroup: TaskGroupRow,
	ending: TaskGroupEnding
): ChildEnding => {
	switch (ending) {
		case "Done":
			return Arr.head(taskGroup.finishes).pipe(
				Option.flatMap((finish) => HashMap.get(state.tasks, finish)),
				Option.flatMap(endingOf),
				Option.match({
					onNone: (): ChildEnding => ({ _tag: "Failed", kind: taskGroup.kind }),
					onSome: (finished) => taskEnding(taskGroup.kind, finished)
				})
			)
		case "Failed":
		case "Held":
			return { _tag: "Failed", kind: taskGroup.kind }
	}
}

/** A finish's input as data: its children's endings, in order. */
const endingsDatum = (endings: ReadonlyArray<ChildEnding>): Datum =>
	Arr.map(endings, (ending): Datum => {
		switch (ending._tag) {
			case "Done":
				return { ending: "Done", kind: ending.kind, output: ending.output }
			case "Failed":
				return { ending: "Failed", kind: ending.kind }
		}
	})

/** The seat a root's exclusivity takes, keyed by its kind and the value its input names, if its kind is exclusive. */
const exclusiveSeat = (kind: string, exclusive: Exclusivity<string>): Option.Option<SeatKey> =>
	exclusive._tag === "Shared" ? Option.none() : Option.some({ resource: kind, seat: exclusive.key })

const BY_SEAT: Order.Order<SeatRow> = Order.mapInput(Order.String, (row: SeatRow) =>
	seatText(row.seat)
)

const spawnTask = (
	tx: Tx,
	id: TaskId,
	taskGroup: TaskGroupRow,
	child: TaskChild,
	role: Role,
	at: number
): void => {
	if (HashMap.has(tx.state().tasks, taskText(id))) {
		return
	}
	const fact: FactOf<"Spawned"> = {
		_tag: "Spawned",
		task: id,
		kind: child.kind,
		input: child.input,
		taskGroup: taskGroup.id,
		due: child.due._tag === "At" ? child.due.at : at,
		holds: Arr.map(child.work.runs.holds, (resource) => resource.name),
		at
	}
	tx.emit({ _tag: "Spawn", fact, row: spawnedRow(fact, child, role, taskGroup.rooted) })
}

const startChildren = (tx: Tx, taskGroup: TaskGroupRow, at: number): void => {
	Arr.forEach(taskGroup.work.children, (child, ordinal) => {
		switch (child._tag) {
			case "TaskChild":
				spawnTask(
					tx,
					{ _tag: "StartTask", taskGroup: taskGroup.id, ordinal },
					taskGroup,
					child,
					"Child",
					at
				)
				return
			case "TaskGroupChild":
				openTaskGroup(
					tx,
					{ _tag: "StartTaskGroup", taskGroup: taskGroup.id, ordinal },
					taskGroup,
					child,
					at
				)
		}
	})
	settle(tx, taskGroup.text, at)
}

/** Opens a child task group under its derived identity, and starts its children. */
const openTaskGroup = (
	tx: Tx,
	id: TaskGroupId,
	owner: TaskGroupRow,
	child: TaskGroupChild,
	at: number
): void => {
	const text = taskGroupText(id)
	if (HashMap.has(tx.state().taskGroups, text)) {
		return
	}
	const opened = taskGroupRowOf(
		id,
		child.kind,
		owner.rooted,
		{ _tag: "Child", parent: owner.text },
		child.taskGroup
	)
	tx.emit({
		_tag: "Open",
		fact: {
			_tag: "Opened",
			taskGroup: id,
			kind: child.kind,
			input: child.input,
			owner: owner.id,
			at
		},
		taskGroup: opened
	})
	startChildren(tx, opened, at)
}

/** Gives back a root task group's exclusivity seat, if it still holds it. */
const unseatTaskGroup = (tx: Tx, taskGroup: TaskGroupRow, at: number): void => {
	const root = taskGroup.rooted
	Option.match(
		root.taskGroup === taskGroup.text ? exclusiveSeat(root.kind, root.exclusive) : Option.none(),
		{
			onNone: () => undefined,
			onSome: (seat) => {
				const holder: Holder = { _tag: "TaskGroup", taskGroup: taskGroup.id }
				if (
					tx.state().seats.pipe(
						HashMap.get(seatText(seat)),
						Option.exists((row) => holderText(row.holder) === holderText(holder))
					)
				) {
					tx.emit(plain({ _tag: "Unseated", seat, holder, at }))
				}
			}
		}
	)
}

/** Gives back every seat a claim still holds, in seat order. */
const giveBack = (tx: Tx, task: TaskId, attempt: number, at: number): void => {
	const holder: Holder = { _tag: "Claim", task, attempt }
	const text = holderText(holder)
	tx.state().seats.pipe(
		HashMap.toValues,
		Arr.filter((row) => holderText(row.holder) === text),
		Arr.sort(BY_SEAT),
		Arr.forEach((row) => tx.emit(plain({ _tag: "Unseated", seat: row.seat, holder, at })))
	)
}

/** Spawns a task group's finish once every child ended, under the identity the rules give it. */
const settle = (tx: Tx, text: string, at: number): void => {
	tx.state().taskGroups.pipe(
		HashMap.get(text),
		Option.match({
			onNone: () => undefined,
			onSome: (taskGroup) => {
				if (taskGroup.ending !== "Running" || !complete(taskGroup, tx.state())) {
					return
				}
				Option.match(finishOf(taskGroup), {
					onNone: () => undefined,
					onSome: (id) => {
						const endings = endingsOf(tx.state(), taskGroup)
						spawnTask(
							tx,
							id,
							taskGroup,
							{
								_tag: "TaskChild",
								kind: taskGroup.kind,
								input: endingsDatum(endings),
								due: { _tag: "Now" },
								work: {
									runs: taskGroup.work.finish.runs,
									reads: [],
									run: (claimed) => taskGroup.work.finish.run(endings, claimed)
								}
							},
							"Finish",
							at
						)
					}
				})
			}
		})
	)
}

/** What follows a task's end: its task group's finish if it was the last child; its task group's end if it was the finish. */
const endTask = (tx: Tx, text: string, at: number): void => {
	tx.state().tasks.pipe(
		HashMap.get(text),
		Option.match({
			onNone: () => undefined,
			onSome: (row) => {
				settle(tx, row.taskGroup, at)
				if (row.role !== "Finish") {
					return
				}
				tx.state().taskGroups.pipe(
					HashMap.get(row.taskGroup),
					Option.match({
						onNone: () => undefined,
						onSome: (taskGroup) => {
							tx.emit(
								plain({
									_tag: "Finished",
									taskGroup: taskGroup.id,
									ending: Option.exists(endingOf(row), (ending) => ending._tag === "Failed")
										? "Failed"
										: "Done",
									at
								})
							)
							unseatTaskGroup(tx, taskGroup, at)
							if (taskGroup.owner._tag === "Child") {
								settle(tx, taskGroup.owner.parent, at)
							}
						}
					})
				)
			}
		})
	)
}

/** The task group a task's edges start children in: its own, or, for a finish, the task group that owns its task group. */
const targetOf = (state: State, row: TaskRow): Option.Option<TaskGroupRow> => {
	const taskGroup = HashMap.get(state.taskGroups, row.taskGroup)
	return row.role === "Child"
		? taskGroup
		: Option.flatMap(taskGroup, (own) =>
				own.owner._tag === "Root" ? Option.none() : HashMap.get(state.taskGroups, own.owner.parent)
			)
}

const landNext = (tx: Tx, row: TaskRow, next: ReadonlyArray<Next>, at: number): void => {
	Option.match(targetOf(tx.state(), row), {
		onNone: () => undefined,
		onSome: (taskGroup) =>
			Arr.forEach(next, (item) => {
				const ordinal = item.ordinal
				switch (item.child._tag) {
					case "TaskChild":
						spawnTask(
							tx,
							{ _tag: "EdgeTask", by: row.id, edge: item.edge, ordinal },
							taskGroup,
							item.child,
							"Child",
							at
						)
						return
					case "TaskGroupChild":
						openTaskGroup(
							tx,
							{ _tag: "EdgeTaskGroup", by: row.id, edge: item.edge, ordinal },
							taskGroup,
							item.child,
							at
						)
				}
			})
	})
}

/** Stores a claim's reads with its result, in the commit that lands it. */
const recordReads = (
	tx: Tx,
	row: TaskRow,
	attempt: number,
	reads: ReadonlyArray<Taken>,
	at: number
): void =>
	Arr.forEach(reads, (read) =>
		tx.emit(
			plain({
				_tag: "Read",
				reader: { _tag: "Claim", task: row.id, attempt },
				name: read.name,
				query: read.query,
				value: read.value,
				at
			})
		)
	)

const land = (
	tx: Tx,
	row: TaskRow,
	attempt: number,
	settled: Settled,
	reads: ReadonlyArray<Taken>,
	at: number
): void => {
	switch (settled._tag) {
		case "Output":
			tx.emit(plain({ _tag: "Done", task: row.id, attempt, output: settled.output, at }))
			recordReads(tx, row, attempt, reads, at)
			giveBack(tx, row.id, attempt, at)
			Arr.forEach(settled.writes, (write) =>
				tx.emit(plain({ _tag: "Wrote", writer: { _tag: "Task", task: row.id }, write, at }))
			)
			landNext(tx, row, settled.next, at)
			endTask(tx, row.text, at)
			return
		case "Failure":
			tx.emit(
				plain({
					_tag: "Failed",
					task: row.id,
					attempt,
					failure: { _tag: "Refused", error: settled.error },
					at
				})
			)
			recordReads(tx, row, attempt, reads, at)
			giveBack(tx, row.id, attempt, at)
			endTask(tx, row.text, at)
			return
		case "Retry":
			if (settled.counts === "attempt" && exhausted(row.attempts + 1, row.runs.ladder)) {
				tx.emit(
					plain({
						_tag: "Failed",
						task: row.id,
						attempt,
						failure: { _tag: "LadderEnded", last: "retried" },
						at
					})
				)
				recordReads(tx, row, attempt, reads, at)
				giveBack(tx, row.id, attempt, at)
				endTask(tx, row.text, at)
				return
			}
			tx.emit(
				plain({
					_tag: "Retried",
					task: row.id,
					attempt,
					due: settled.at,
					counts: settled.counts,
					at
				})
			)
			giveBack(tx, row.id, attempt, at)
	}
}

/**
 * Admits a root into a transaction under its key, behind what its key was requested with, its key contention, its retired
 * key, its input's derivation and its precondition's read; a root whose exclusivity seat another live run holds is
 * recorded and ends `Held` at once, so its night is skipped under its key, and answers how it went. A key requested
 * with another input under the same heading `differs`; under another heading, after a deploy that changed the kind's
 * input, it is the same keyed act, answered as its root stands. A root whose input derives from its key stores
 * nothing: a key requested again is the same act whatever its read finds now, and a first request whose read derives
 * nothing at its commit, the app's writes before it in the transaction among what it reads, is `underived`.
 */
const admitInto = (tx: Tx, admission: Admission, by: By, at: number): Answer => {
	const root: RootKey = { kind: admission.kind, key: admission.key }
	const text = rootText(root)
	const state = tx.state()
	const source = admission.source
	if (
		source._tag === "Given" &&
		state.requested.pipe(
			HashMap.get(text),
			Option.exists(
				(held) => held.heading === source.heading && held.input !== textOf(source.admits.input)
			)
		)
	) {
		return "differs"
	}
	if (HashMap.has(state.roots, text)) {
		return "unchanged"
	}
	if (HashSet.has(state.retired, text)) {
		return "retired"
	}
	const derived =
		source._tag === "Derived"
			? source.derive(rowsOf(state, source.read))
			: Option.some(source.admits)
	if (Option.isNone(derived)) {
		return "underived"
	}
	const admitted = derived.value
	const gate = admission.precondition
	const observed = gate._tag === "Idle" ? rowsOf(state, gate.query) : []
	if (Arr.isReadonlyArrayNonEmpty(observed)) {
		return "blocked"
	}
	const seat = exclusiveSeat(admission.kind, admitted.exclusive)
	const held = Option.exists(seat, (key) => standings.busy(state, key, at))
	const taskGroup: TaskGroupId = { _tag: "RootTaskGroup", root }
	const rooted: RootRow = {
		key: root,
		text,
		kind: root.kind,
		taskGroup: taskGroupText(taskGroup),
		age: state.admitted,
		exclusive: admitted.exclusive,
		window: admission.window
	}
	const rootGroup = taskGroupRowOf(
		taskGroup,
		root.kind,
		rooted,
		{ _tag: "Root" },
		admitted.taskGroup
	)
	tx.emit({
		_tag: "Admit",
		fact: {
			_tag: "Admitted",
			root,
			input: admitted.input,
			exclusive: admitted.exclusive,
			by,
			at
		},
		root: rooted,
		taskGroup: rootGroup,
		source
	})
	if (gate._tag === "Idle") {
		tx.emit(
			plain({
				_tag: "Read",
				reader: { _tag: "Admission", root },
				name: "precondition",
				query: gate.query,
				value: rowsDatum(observed),
				at
			})
		)
	}
	if (held) {
		tx.emit(plain({ _tag: "Finished", taskGroup, ending: "Held", at }))
		return "held"
	}
	Option.match(seat, {
		onNone: () => undefined,
		onSome: (key) =>
			tx.emit(plain({ _tag: "Seated", seat: key, holder: { _tag: "TaskGroup", taskGroup }, at }))
	})
	startChildren(tx, rootGroup, at)
	return "accepted"
}

/**
 * A claim won: the reclaim that ends its ladder, or the claim and its seats, its declared reads taken in the same
 * transaction for its body and handed to its holder, who reports them with the claim's result.
 */
const won = (
	state: State,
	row: TaskRow,
	seats: ReadonlyArray<SeatKey>,
	command: Command,
	turn: string,
	deployment: number,
	at: number
): ClaimAnswered => {
	const tx = begin(state)
	const lapsed = row.phase._tag === "Held" ? Option.some(row.phase.hold) : Option.none()
	const attempts = row.attempts + (Option.isSome(lapsed) ? 1 : 0)
	if (Option.isSome(lapsed) && exhausted(attempts, row.runs.ladder)) {
		tx.emit(
			plain({
				_tag: "Failed",
				task: row.id,
				attempt: lapsed.value.attempt,
				failure: { _tag: "LadderEnded", last: "lapsed" },
				at
			})
		)
		giveBack(tx, row.id, lapsed.value.attempt, at)
		endTask(tx, row.text, at)
		return { ...decided(tx, at, command, "exhausted"), _tag: "Skipped" }
	}
	const attempt = row.claims
	const until = at + row.runs.lease
	tx.emit(plain({ _tag: "Claimed", task: row.id, attempt, turn, until, deployment, at }))
	Option.match(lapsed, {
		onNone: () => undefined,
		onSome: (hold) => giveBack(tx, row.id, hold.attempt, at)
	})
	const holder: Holder = { _tag: "Claim", task: row.id, attempt }
	Arr.forEach(seats, (seat) => {
		tx.state().seats.pipe(
			HashMap.get(seatText(seat)),
			Option.match({
				onNone: () => undefined,
				onSome: (old) => tx.emit(plain({ _tag: "Unseated", seat, holder: old.holder, at }))
			})
		)
		tx.emit(plain({ _tag: "Seated", seat, holder, at }))
	})
	const taken = Arr.map(row.reads, (read) => ({
		name: read.name,
		query: read.query,
		rows: rowsOf(tx.state(), read.query)
	}))
	const claimed: Claimed = {
		at,
		attempt,
		attempts,
		waits: row.waits,
		read: (name) =>
			Option.match(
				Arr.findFirst(taken, (read) => read.name === name),
				{ onNone: () => [], onSome: (read) => read.rows }
			)
	}
	return {
		...decided(tx, at, command, "accepted"),
		_tag: "Claimed",
		lease: {
			task: row.id,
			text: row.text,
			attempt,
			turn,
			until,
			runs: row.runs,
			run: row.run,
			claimed,
			taken: Arr.map(taken, (read) => ({
				name: read.name,
				query: read.query,
				value: rowsDatum(read.rows)
			}))
		}
	}
}

/**
 * The model's commands. Each is a pure function of the state, the call and the model's
 * clock, and returns the state after, its answer and its trace entry. Every fact it adds is keyed by derived identity,
 * and a fact whose key is already held is no change, so a call made twice changes nothing the second time.
 */
export const commands = {
	/** Where tasks stand. */
	standings,

	/** Admits a root under its key, by its trigger. */
	admit: (state: State, admission: Admission, by: By, at: number): Answered => {
		const command: Command = {
			_tag: "Admit",
			root: { kind: admission.kind, key: admission.key },
			named: admission.named,
			by
		}
		const tx = begin(state)
		return decided(tx, at, command, admitInto(tx, admission, by, at))
	},

	/**
	 * Commits the app's own transaction: its writes, and the roots it admits in the same commit, each behind its own
	 * key contention. The writes land whatever the admissions answer, but for an admission whose key was requested with
	 * another input (`differs`), which refuses the whole transaction, its writes among it.
	 */
	write: (
		state: State,
		writes: ReadonlyArray<Write>,
		admits: ReadonlyArray<Admission>,
		at: number
	): Answered => {
		const command: Command = {
			_tag: "Write",
			writes,
			admits: Arr.map(admits, (admission) => ({
				root: { kind: admission.kind, key: admission.key },
				named: admission.named
			}))
		}
		const tx = begin(state)
		Arr.forEach(writes, (write) =>
			tx.emit(plain({ _tag: "Wrote", writer: { _tag: "App" }, write, at }))
		)
		const answers = Arr.map(admits, (admission) => admitInto(tx, admission, "app", at))
		return Arr.contains(answers, "differs")
			? answered(state, at, command, "differs")
			: committed(tx, at, command)
	},

	/**
	 * Claims the task a message names, as one turn of a deployment: refused for a stale deployment, a task not in the
	 * model, one ended or held, one not due, one under a closed window, one touching a paused resource or root kind,
	 * and one whose resources have no seat for it. A claim of a task whose lease ran out is a reclaim, and spends an
	 * attempt; one at the end of its ladder ends the task failed instead. A won claim takes the lowest free seat of
	 * each resource its task holds, giving back any whose holder's lease ran out, and takes its declared reads.
	 */
	claim: (
		state: State,
		task: TaskId,
		turn: string,
		deployment: number,
		at: number
	): ClaimAnswered => {
		const command: Command = { _tag: "Claim", task, turn, deployment }
		const refuse = (answer: Answer): ClaimAnswered => ({
			...answered(state, at, command, answer),
			_tag: "Skipped"
		})
		if (!serves(deployment, state.deployment)) {
			return refuse("stale")
		}
		return state.tasks.pipe(
			HashMap.get(taskText(task)),
			Option.match({
				onNone: () => refuse("gone"),
				onSome: (row): ClaimAnswered => {
					const standing = standings.standingOf(state, row, at)
					switch (standing._tag) {
						case "Refused":
							return refuse(standing.answer)
						case "Eligible":
							return won(state, row, standing.seats, command, turn, deployment, at)
					}
				}
			})
		)
	},

	/**
	 * Commits a claim's report: the output, its writes and the children its edges take land together, or a failure,
	 * or a retry on the task's ladder; the claim's seats go back with it. A report that already landed is a re-run
	 * and changes nothing; a report whose claim is no longer the task's latest, or whose task already has another
	 * result, is lost.
	 */
	commit: (
		state: State,
		report: Readonly<{
			task: TaskId
			attempt: number
			turn: string
			settled: Settled
			reads: ReadonlyArray<Taken>
			deployment: number
		}>,
		at: number
	): Answered => {
		const reported = reportedOf(report.settled)
		const command: Command = {
			_tag: "Commit",
			task: report.task,
			attempt: report.attempt,
			turn: report.turn,
			reported,
			reads: report.reads,
			deployment: report.deployment
		}
		if (!serves(report.deployment, state.deployment)) {
			return answered(state, at, command, "stale")
		}
		return state.tasks.pipe(
			HashMap.get(taskText(report.task)),
			Option.match({
				onNone: () => answered(state, at, command, "gone"),
				onSome: (row): Answered => {
					const tx = begin(state)
					switch (fence(row, report.attempt, reported)) {
						case "lost":
							return decided(tx, at, command, "lost")
						case "rerun":
							if (report.settled._tag === "Output") {
								landNext(tx, row, report.settled.next, at)
							}
							return committed(tx, at, command)
						case "open":
							land(tx, row, report.attempt, report.settled, report.reads, at)
							return committed(tx, at, command)
					}
				}
			})
		)
	},

	/** The census's read at a tick: it commits nothing, and is recorded so the invariants see when ticks fell. */
	census: (state: State, at: number): Answered =>
		answered(state, at, { _tag: "Census" }, "unchanged"),

	/** Pauses a resource or a root kind: what touches it is not claimed until it is resumed, and nothing is lost. */
	pause: (state: State, target: Target, at: number): Answered => {
		const tx = begin(state)
		if (!HashSet.has(state.paused, targetText(target))) {
			tx.emit(plain({ _tag: "Paused", target, at }))
		}
		return committed(tx, at, { _tag: "Pause", target })
	},

	/** Resumes a paused resource or root kind. */
	resume: (state: State, target: Target, at: number): Answered => {
		const tx = begin(state)
		if (HashSet.has(state.paused, targetText(target))) {
			tx.emit(plain({ _tag: "Resumed", target, at }))
		}
		return committed(tx, at, { _tag: "Resume", target })
	},

	/** Retires a finished root's graph whole, its key never to recur; a root still running is refused `live`. */
	retire: (state: State, root: RootKey, at: number): Answered => {
		const command: Command = { _tag: "Retire", root }
		const text = rootText(root)
		return state.roots.pipe(
			HashMap.get(text),
			Option.match({
				onNone: () =>
					answered(state, at, command, HashSet.has(state.retired, text) ? "unchanged" : "gone"),
				onSome: (row): Answered => {
					if (!retirable(state, row)) {
						return answered(state, at, command, "live")
					}
					const tx = begin(state)
					tx.emit(plain({ _tag: "Retired", root, at }))
					return committed(tx, at, command)
				}
			})
		)
	},

	/** The roots the census may retire: those whose task group ended. */
	retirable: (state: State): ReadonlyArray<RootKey> =>
		state.roots.pipe(
			HashMap.toValues,
			Arr.flatMap((root) => (retirable(state, root) ? [root.key] : []))
		),

	/** Makes a new deployment the current one. */
	deploy: (state: State, at: number): Answered => {
		const tx = begin(state)
		tx.emit(plain({ _tag: "Deployed", deployment: state.deployment + 1, at }))
		return committed(tx, at, { _tag: "Deploy" })
	}
} as const

/** The model's commands. */
export type Commands = typeof commands

/** Every pending task and unfinished task group of the model, by key: what a stall leaves behind. */
export const pendingOf = (state: State): ReadonlyArray<string> => [
	...state.tasks.pipe(
		HashMap.toValues,
		Arr.flatMap((row) => (Option.isNone(endingOf(row)) ? [row.text] : []))
	),
	...state.taskGroups.pipe(
		HashMap.toValues,
		Arr.flatMap((row) => (row.ending === "Running" ? [row.text] : []))
	)
]
