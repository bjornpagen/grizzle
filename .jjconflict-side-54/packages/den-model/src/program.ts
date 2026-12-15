import { Array as Arr, Option } from "effect"
import type { Datum } from "#datum.ts"

/**
 * A resource: a named bottleneck whose capacity is its seats, keyed `0 … seats − 1` (W1's replica holds 8). A task
 * holds one seat of each resource it declares while it runs; no two holders share a seat key, so the bound is exact.
 * A task group's exclusivity is a seat too, keyed by its kind and the value its input names, held for the task group's life.
 */
export type Resource = Readonly<{ name: string; seats: number }>

/**
 * A root kind's window: the tasks of its roots may run only inside a span of every period, `[opens, closes)` ticks past
 * each multiple of `period` (edullm's 07:00–12:59Z, at the model's scale). A window must hold a census tick, so its
 * open span is never shorter than the census's period: only the census rings what a window's opening made eligible.
 * Windows and exclusivity belong to root kinds only, as every one of edullm's is per run, so no task is under two.
 */
export type Window = Readonly<{ period: number; opens: number; closes: number }>

/** Whether a window is open at a tick. */
export const isOpenAt = (window: Window, at: number): boolean => {
	const phase = at % window.period
	return phase >= window.opens && phase < window.closes
}

/** The most ticks a window keeps a due task waiting: its closed span. */
export const closedSpanOf = (window: Window): number =>
	window.period - (window.closes - window.opens)

/**
 * A task's retry ladder, written out either way: it ends after `attempts` counted attempts (W1 to W4), or never (W6's
 * reports). A rung waits `first` ticks, doubling, never more than `last`, which is also the furthest a body may set
 * its own retry.
 */
export type Ladder =
	| Readonly<{ _tag: "Attempts"; attempts: number; first: number; last: number }>
	| Readonly<{ _tag: "Never"; first: number; last: number }>

/** The delay of a ladder's rung after `count` earlier rungs. */
export const rungOf = (ladder: Ladder, count: number): number =>
	Math.min(ladder.first * 2 ** count, ladder.last)

/**
 * How a task runs: the ticks its claim's lease lasts (the holder's deadline is one tick before its end), the resources
 * it holds a seat of while it runs, and its retry ladder. Every task kind and every task group's finish states one.
 */
export type Runs = Readonly<{ lease: number; holds: ReadonlyArray<Resource>; ladder: Ladder }>

/** The schedule that admits work. */
export type Schedule = Readonly<{ _tag: "Always" }> | Readonly<{ _tag: "Window"; window: Window }>

/** Which roots contend for the same run. */
export type Exclusivity<A> = Readonly<{ _tag: "Shared" }> | Readonly<{ _tag: "Exclusive"; key: A }>

/** Admission runs freely or only when a read finds no rows. */
export type Precondition =
	| Readonly<{ _tag: "Unconditional" }>
	| Readonly<{ _tag: "Idle"; query: Query }>

/** One write into the app's own relations, by a task's result or by the app's own transaction. */
export type Write = Readonly<{ relation: string; key: string; value: Datum }>

/** One row a read returns: its key and its value. */
export type Row = Readonly<{ key: string; value: Datum }>

/**
 * A declared read, as data: the rows of an app relation (all of them, or the one row of a key), or the tasks pending
 * under roots of some kinds, keyed by their identity's text and valued by their kind.
 */
export type Query =
	| Readonly<{ _tag: "Rows"; relation: string }>
	| Readonly<{ _tag: "Row"; relation: string; key: string }>
	| Readonly<{ _tag: "Pending"; roots: ReadonlyArray<string> }>

/**
 * A read a task kind declares, by name: taken by the claim before the body runs and recorded as part of the task's
 * input (W1's fingerprint, W5's presence, W7's intents). A read that depends on what a body computed is its own task.
 */
export type Read = Readonly<{ name: string; query: Query }>

/**
 * What a body sees of its claim: the tick the model's clock gave it, the claim's number, the attempts and waits its
 * task spent so far, and the rows each of its declared reads returned. A body is a pure function of its input and
 * this, so a re-run of one claim computes the same outcome.
 */
export type Claimed = Readonly<{
	at: number
	attempt: number
	attempts: number
	waits: number
	read: (name: string) => ReadonlyArray<Row>
}>

/** Whether a retry spends an attempt on the task's ladder, or is a wait, which spends nothing. */
export type Counts = "attempt" | "wait"

/**
 * A body's outcome: an output with the app writes that land with it; a typed failure, which ends the task `failed`; or
 * a retry at a tick no later than `at + ladder.last`.
 */
export type Outcome<O, E> =
	| Readonly<{ _tag: "Output"; output: O; writes: ReadonlyArray<Write> }>
	| Readonly<{ _tag: "Failure"; error: E }>
	| Readonly<{ _tag: "Retry"; at: number; counts: Counts }>

/** How a task group's child ended, as its task group's finish reads it: done with its output, or failed. */
export type ChildEnding =
	| Readonly<{ _tag: "Done"; kind: string; output: Datum }>
	| Readonly<{ _tag: "Failed"; kind: string }>

/** When a spawned task is due: at once, or at a tick its edge names (W5's timer, W6's delay). */
export type Due = Readonly<{ _tag: "Now" }> | Readonly<{ _tag: "At"; at: number }>

/**
 * A task's outcome once it leaves its typed code: the output and error as data, and, for an output, every child its
 * declared edges take from it, each with the edge's name and its ordinal there. A failed task spawns nothing.
 */
export type Settled =
	| Readonly<{
			_tag: "Output"
			output: Datum
			writes: ReadonlyArray<Write>
			next: ReadonlyArray<Next>
	  }>
	| Readonly<{ _tag: "Failure"; error: Datum }>
	| Readonly<{ _tag: "Retry"; at: number; counts: Counts }>

/** A child an output starts under one of its task's declared edges, at its ordinal there. */
export type Next = Readonly<{ edge: string; ordinal: number; child: Child }>

/** A task's work, its types erased into the closure that holds its typed input: how it runs, its reads, its body. */
export type TaskWork = Readonly<{
	runs: Runs
	reads: ReadonlyArray<Read>
	run: (claimed: Claimed) => Settled
}>

/**
 * A task group's work, its types erased: the children its start opens, and its finish, which runs once every child ended,
 * reads their endings, and starts the edges that follow it in the task group that owns this one.
 */
export type TaskGroupWork = Readonly<{
	children: ReadonlyArray<Child>
	finish: Readonly<{
		runs: Runs
		run: (children: ReadonlyArray<ChildEnding>, claimed: Claimed) => Settled
	}>
}>

/** A task an edge or a start opens, due at once or at a tick. */
export type TaskChild = Readonly<{
	_tag: "TaskChild"
	kind: string
	input: Datum
	due: Due
	work: TaskWork
}>

/** A task group an edge or a start opens, with the edges that follow its finish already in its work. */
export type TaskGroupChild = Readonly<{
	_tag: "TaskGroupChild"
	kind: string
	input: Datum
	taskGroup: TaskGroupWork
}>

/** A child an edge or a start opens: a task, or a task group. */
export type Child = TaskChild | TaskGroupChild

/**
 * A task kind: its name, how it runs, how its values show as data, the reads it declares for an input, its pure body
 * and its declared edges.
 */
export type TaskKind<I, O, E> = Readonly<{
	name: string
	runs: Runs
	input: (input: I) => Datum
	output: (output: O) => Datum
	error: (error: E) => Datum
	reads: (input: I) => ReadonlyArray<Read>
	body: (input: I, claimed: Claimed) => Outcome<O, E>
	edges: () => ReadonlyArray<Edge<I, O>>
}>

/** A task group's finish: how it runs, how its values show, and its body over the task group's input and its children's endings. */
export type FinishKind<I, O, E> = Readonly<{
	runs: Runs
	output: (output: O) => Datum
	error: (error: E) => Datum
	body: (input: I, children: ReadonlyArray<ChildEnding>, claimed: Claimed) => Outcome<O, E>
}>

/** A task group kind: its name, how its input shows, the children its start opens, and its finish. */
export type TaskGroupKind<I, O, E> = Readonly<{
	name: string
	input: (input: I) => Datum
	start: (input: I) => ReadonlyArray<Child>
	finish: FinishKind<I, O, E>
}>

/** What starts a root: a schedule every `every` ticks, an operator, or the app's own write inside its transaction. */
export type Trigger =
	| Readonly<{ _tag: "Schedule"; every: number }>
	| Readonly<{ _tag: "Operator" }>
	| Readonly<{ _tag: "App" }>

/**
 * Where a root's input comes from (den's `from`): given by its request, which names its kind's input heading as its
 * deployment declares it, the fingerprint its root stores beside the input it was requested with, so a deploy that
 * changes the heading changes it; or derived from its key, a read of the app's facts at the request's commit (a
 * schedule's from its key alone), so its root stores nothing.
 */
export type From = Readonly<{ _tag: "Given"; heading: string }> | Readonly<{ _tag: "Derived" }>

/**
 * A root's trigger and its input's source together, as den holds them: a schedule's input derives from its key; an
 * operator's or the app's is given or derived.
 */
export type Started =
	| Readonly<{
			trigger: Extract<Trigger, Readonly<{ _tag: "Schedule" }>>
			from: Extract<From, Readonly<{ _tag: "Derived" }>>
	  }>
	| Readonly<{ trigger: Exclude<Trigger, Readonly<{ _tag: "Schedule" }>>; from: From }>

/**
 * A root kind: a task group a trigger starts, the only way a graph begins, behind its precondition (a read that must be
 * empty for it to be admitted, W4's quiescence) and its exclusivity (the key of the seat its run holds for its life,
 * one live run per key: per relation, per collection, one Gold build), named by what its request names, `S`: its
 * input, or a derived root's key, as den names it before any read; its window bounds when its tasks may run. Nothing
 * follows a root's finish.
 */
export type RootKind<I, O, E, S = I> = Started &
	Readonly<{
		name: string
		precondition: Precondition
		exclusive: Exclusivity<(named: S) => string>
		window: Schedule
		taskGroup: TaskGroupKind<I, O, E>
	}>

/**
 * A declared spawn edge from a task of input `I` and output `O`: a pure function to the children it starts, tasks or
 * task groups of one declared kind, ordinal by position. It runs only on an output: a task that fails spawns nothing.
 */
export type Edge<I, O> = Readonly<{
	name: string
	children: (input: I, output: O) => ReadonlyArray<Child>
}>

/** An erased outcome of a typed one: its values shown as data and, for an output, the children its edges take. */
const settledOf = <O, E>(
	outcome: Outcome<O, E>,
	shows: Readonly<{ output: (output: O) => Datum; error: (error: E) => Datum }>,
	next: (output: O) => ReadonlyArray<Next>
): Settled => {
	switch (outcome._tag) {
		case "Output":
			return {
				_tag: "Output",
				output: shows.output(outcome.output),
				writes: outcome.writes,
				next: next(outcome.output)
			}
		case "Failure":
			return { _tag: "Failure", error: shows.error(outcome.error) }
		case "Retry":
			return outcome
	}
}

/** What a task's declared edges take from its output: each edge's children under their ordinals. */
export const nextOf = <I, O>(
	edges: ReadonlyArray<Edge<I, O>>,
	input: I,
	output: O
): ReadonlyArray<Next> =>
	Arr.flatMap(edges, (edge) =>
		Arr.map(edge.children(input, output), (child, ordinal): Next => ({
			edge: edge.name,
			ordinal,
			child
		}))
	)

const childOf = <I, O, E>(kind: TaskKind<I, O, E>, input: I, due: Due): TaskChild => ({
	_tag: "TaskChild",
	kind: kind.name,
	input: kind.input(input),
	due,
	work: {
		runs: kind.runs,
		reads: kind.reads(input),
		run: (claimed) =>
			settledOf(kind.body(input, claimed), kind, (output) => nextOf(kind.edges(), input, output))
	}
})

/** A task of a kind, with its input, due at once: the child an edge or a start opens. */
export const taskOf = <I, O, E>(kind: TaskKind<I, O, E>, input: I): TaskChild =>
	childOf(kind, input, { _tag: "Now" })

/** A task of a kind, with its input, due at a tick: a timer. */
export const taskAt = <I, O, E>(kind: TaskKind<I, O, E>, input: I, at: number): TaskChild =>
	childOf(kind, input, { _tag: "At", at })

/** A task group's work for an input, with the edges that follow its finish in the task group that owns it. */
const taskGroupWorkOf = <I, O, E>(
	kind: TaskGroupKind<I, O, E>,
	input: I,
	then: () => ReadonlyArray<Edge<I, O>>
): TaskGroupWork => ({
	children: kind.start(input),
	finish: {
		runs: kind.finish.runs,
		run: (children, claimed) =>
			settledOf(kind.finish.body(input, children, claimed), kind.finish, (output) =>
				nextOf(then(), input, output)
			)
	}
})

/** A child task group of a kind, with its input and the edges that follow its finish in the task group that opens it. */
export const taskGroupOf = <I, O, E>(
	kind: TaskGroupKind<I, O, E>,
	input: I,
	then: () => ReadonlyArray<Edge<I, O>>
): TaskGroupChild => ({
	_tag: "TaskGroupChild",
	kind: kind.name,
	input: kind.input(input),
	taskGroup: taskGroupWorkOf(kind, input, then)
})

/** A spawn edge to a task kind: one task per input `inputs` returns, each due at once. */
export const spawn = <I, O, J, P, Q>(
	name: string,
	target: TaskKind<J, P, Q>,
	inputs: (input: I, output: O) => ReadonlyArray<J>
): Edge<I, O> => ({
	name,
	children: (input, output) => Arr.map(inputs(input, output), (child) => taskOf(target, child))
})

/** A spawn edge to a task kind whose children are timers: one task per input, each due at the tick it names. */
export const spawnAt = <I, O, J, P, Q>(
	name: string,
	target: TaskKind<J, P, Q>,
	timed: (input: I, output: O) => ReadonlyArray<Readonly<{ input: J; at: number }>>
): Edge<I, O> => ({
	name,
	children: (input, output) =>
		Arr.map(timed(input, output), (child) => taskAt(target, child.input, child.at))
})

/** A spawn edge to a task group kind: one child task group per input, each followed by `then` in the task group that opens it. */
export const open = <I, O, J, P, Q>(
	name: string,
	target: TaskGroupKind<J, P, Q>,
	inputs: (input: I, output: O) => ReadonlyArray<J>,
	then: () => ReadonlyArray<Edge<J, P>>
): Edge<I, O> => ({
	name,
	children: (input, output) =>
		Arr.map(inputs(input, output), (child) => taskGroupOf(target, child, then))
})

/** What a root admits, its types erased: its input as data, its exclusivity seat's key, and its task group's work. */
export type Admits = Readonly<{
	input: Datum
	exclusive: Exclusivity<string>
	taskGroup: TaskGroupWork
}>

/**
 * Where an admission's root's input comes from: given by its request, beside the fingerprint it stores with it (its
 * kind's input heading); or derived, at the request's commit, from the rows `read` finds of the app's facts (none, for
 * an input derived from its key's values alone), none where it derives nothing, and recorded nowhere.
 */
export type Source =
	| Readonly<{ _tag: "Given"; heading: string; admits: Admits }>
	| Readonly<{ _tag: "ByKey"; admits: Admits }>
	| Readonly<{
			_tag: "Derived"
			read: Query
			derive: (rows: ReadonlyArray<Row>) => Option.Option<Admits>
	  }>

/**
 * A root's admission, its types erased: the root's key (its kind and idempotency key), what its request names as data
 * (its input, or a derived root's key; a scheduled root's admitted by `admissionOf` names the input its key derives),
 * where its input comes from, its precondition and its window.
 */
export type Admission = Readonly<{
	kind: string
	key: string
	named: Datum
	source: Source
	precondition: Precondition
	window: Schedule
}>

/** What a root of `kind` admits with `input`, at the seat `exclusive` its request named. */
const admitsOf = <I, O, E, S>(kind: RootKind<I, O, E, S>, input: I, named: S): Admits => ({
	input: kind.taskGroup.input(input),
	exclusive:
		kind.exclusive._tag === "Shared"
			? kind.exclusive
			: { _tag: "Exclusive", key: kind.exclusive.key(named) },
	taskGroup: taskGroupWorkOf(kind.taskGroup, input, () => [])
})

/**
 * The admission of a root kind under an idempotency key, with its input: given by its request, or, for a kind whose
 * input derives from its key alone (a schedule's), the input its key derives, which also names its seat; a kind whose
 * input a read derives is admitted by `derivedAdmissionOf`. Nothing follows a root's finish.
 */
export const admissionOf = <I, O, E>(kind: RootKind<I, O, E>, key: string, input: I): Admission => {
	const admits = admitsOf(kind, input, input)
	return {
		kind: kind.name,
		key,
		named: kind.taskGroup.input(input),
		source:
			kind.from._tag === "Given"
				? { _tag: "Given", heading: kind.from.heading, admits }
				: { _tag: "ByKey", admits },
		precondition: kind.precondition,
		window: kind.window
	}
}

/**
 * The admission of a root kind whose input derives from its key `named` by a read of the app's facts: the rows `read`
 * finds at the request's commit, which `derive` makes its input of, or none, where the root is not admitted; its seat
 * is named by the key, before any read, as den's binding names it.
 */
export const derivedAdmissionOf = <I, O, E, S extends Datum>(
	kind: RootKind<I, O, E, S>,
	key: string,
	named: S,
	read: Query,
	derive: (rows: ReadonlyArray<Row>) => Option.Option<I>
): Admission => ({
	kind: kind.name,
	key,
	named,
	source: {
		_tag: "Derived",
		read,
		derive: (rows) => Option.map(derive(rows), (input) => admitsOf(kind, input, named))
	},
	precondition: kind.precondition,
	window: kind.window
})

/**
 * The ordinals `0 … count − 1`, none for a count of 0: Effect's `Array.range` makes one element of an empty range, so a
 * program that spawns `count` children counts them here.
 */
export const ordinals = (count: number): ReadonlyArray<number> =>
	Array.from({ length: count }, (_, at) => at)

/** A root kind as its program declares it to the invariants: its name, its precondition and its window. */
export type Rooted = Readonly<{
	kind: string
	precondition: Precondition
	window: Schedule
}>

/**
 * A den program as the simulator and the invariants read it: its resources and its root kinds. Tasks and task groups are not
 * listed: their kinds arrive with each admission's work.
 */
export type Program = Readonly<{
	name: string
	resources: ReadonlyArray<Resource>
	roots: Arr.NonEmptyReadonlyArray<Rooted>
}>

/** A root kind's declaration for its program. */
export const rootedOf = <I, O, E>(kind: RootKind<I, O, E>): Rooted => ({
	kind: kind.name,
	precondition: kind.precondition,
	window: kind.window
})

/** The windows a program's root kinds carry. */
export const windowsOf = (program: Program): ReadonlyArray<Window> =>
	Arr.flatMap(program.roots, (root) => (root.window._tag === "Window" ? [root.window.window] : []))

/** Programs side by side, as one app runs them: their resources and roots together. */
export const together = (name: string, programs: Arr.NonEmptyReadonlyArray<Program>): Program => ({
	name,
	resources: Arr.dedupeWith(
		Arr.flatMap(programs, (program) => program.resources),
		(a, b) => a.name === b.name
	),
	roots: Arr.flatMap(programs, (program) => program.roots)
})
