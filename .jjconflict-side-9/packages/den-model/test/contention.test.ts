import type { Reached } from "@bjornpagen/testing/features"
import { boolean, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Driver, interleave } from "@bjornpagen/testing/interleave"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { emptyState, type Lease, commands, type State } from "#commands.ts"
import type { Answer, Entry } from "#facts.ts"
import type { TaskId } from "#identity.ts"
import {
	admissionOf,
	ordinals,
	type Program,
	type Resource,
	type RootKind,
	rootedOf,
	type TaskKind,
	taskOf
} from "#program.ts"
import type { Invariant } from "#properties.ts"
import { holds } from "#search.ts"

/**
 * A session's moves: a worker claims its task and commits; a clock lets one tick pass; an operator pauses and resumes
 * the resource.
 */
type Move = "claim" | "commit" | "tick" | "pause" | "resume"

/** The concurrent sessions: two workers, and a third that is a clock, an operator or a third worker. */
type Session = "first" | "second" | "third"

/**
 * A case of contention: the resource's seats, the tasks due, each task's lease, whether bodies retry once, the task each worker
 * claims, and the third session.
 */
type Contention = Readonly<{
	seats: number
	tasks: number
	lease: number
	retries: boolean
	targets: Readonly<Record<Session, number>>
	third: "clock" | "operator" | "worker"
}>

/** Who saw what, in the order the contention's moves ran. */
type Seen = "won" | "lost" | "late" | "full" | "behind" | "paused" | "reclaimed" | "taken-over"

/** The model under contention: one root whose start holds `tasks` tasks, each holding a seat of one resource. */
const contentionOf = (contention: Contention) => {
	const resource: Resource = { name: "seat", seats: contention.seats }
	const ladder = { _tag: "Attempts", attempts: 3, first: 1, last: 1 } as const
	const Work: TaskKind<number, number, never> = {
		name: "Work",
		runs: { lease: contention.lease, holds: [resource], ladder },
		input: (n) => n,
		output: (n) => n,
		error: () => 0,
		reads: () => [],
		body: (n, claimed) =>
			contention.retries && claimed.attempts === 0
				? { _tag: "Retry", at: claimed.at, counts: "attempt" }
				: {
						_tag: "Output",
						output: n,
						writes: [{ relation: "contention", key: `${n}`, value: claimed.at }]
					},
		edges: () => []
	}
	const Root: RootKind<number, number, never> = {
		name: "Contention",
		trigger: { _tag: "App" },
		from: { _tag: "Given", heading: "ContentionInput" },
		precondition: { _tag: "Unconditional" },
		window: { _tag: "Always" },
		exclusive: { _tag: "Shared" },
		taskGroup: {
			name: "Contention",
			input: (n) => n,
			start: (n) => Arr.map(ordinals(n), (index) => taskOf(Work, index + 1)),
			finish: {
				runs: { lease: contention.lease, holds: [], ladder },
				output: (n) => n,
				error: () => 0,
				body: (_n, children) => ({ _tag: "Output", output: children.length, writes: [] })
			}
		}
	}
	const program: Program = {
		name: "contention",
		resources: [resource],
		roots: [rootedOf(Root)]
	}
	return { resource, program, admission: admissionOf(Root, "contention", contention.tasks) }
}

/** A driver over one model shared by the sessions, every move one atomic call, none of them ever waiting. */
const driverOf = (contention: Contention) => {
	const { resource, program, admission } = contentionOf(contention)
	const taskGroup = {
		_tag: "RootTaskGroup",
		root: { kind: "Contention", key: "contention" }
	} as const
	const target = (session: Session): TaskId => ({
		_tag: "StartTask",
		taskGroup,
		ordinal: contention.targets[session] % contention.tasks
	})
	let state: State = emptyState
	let now = 0
	let trace: Array<Entry> = []
	const leases = new Map<Session, Lease>()
	const record = (answered: Readonly<{ state: State; answer: Answer; entry: Entry }>): Answer => {
		state = answered.state
		trace.push(answered.entry)
		return answered.answer
	}
	const run = (session: Session, move: Move): Answer => {
		switch (move) {
			case "claim": {
				const answered = commands.claim(state, target(session), session, 0, now)
				if (answered._tag === "Claimed") {
					leases.set(session, answered.lease)
				}
				return record(answered)
			}
			case "commit":
				return Option.match(Option.fromNullishOr(leases.get(session)), {
					onNone: (): Answer => "gone",
					onSome: (lease) =>
						record(
							commands.commit(
								state,
								{
									task: lease.task,
									attempt: lease.attempt,
									turn: lease.turn,
									settled: lease.run(lease.claimed),
									reads: lease.taken,
									deployment: 0
								},
								now
							)
						)
				})
			case "tick":
				now += 1
				return "accepted"
			case "pause":
				return record(commands.pause(state, { _tag: "Resource", name: resource.name }, now))
			case "resume":
				return record(commands.resume(state, { _tag: "Resource", name: resource.name }, now))
		}
	}
	const driver: Driver<
		Session,
		Move,
		Answer,
		"trace",
		ReadonlyArray<Entry>,
		never,
		never,
		never
	> = {
		reset: Effect.sync(() => {
			now = 0
			trace = []
			leases.clear()
			state = emptyState
			record(commands.admit(state, admission, "app", now))
		}),
		run: (session, move) => Effect.sync(() => run(session, move)),
		waitOf: () => Effect.never,
		quiesce: () => Effect.void,
		outcome: (_move, ended) => ({
			key: ended.kind === "ended" ? ended.outcome : "cancelled",
			session: "continues"
		}),
		release: () => Effect.void,
		commute: () => false,
		onWait: () => "wait",
		read: () => Effect.sync(() => trace)
	}
	return { driver, program }
}

const thirdMoves = (third: Contention["third"]): Arr.NonEmptyReadonlyArray<Move> => {
	switch (third) {
		case "clock":
			return ["tick", "tick"]
		case "operator":
			return ["pause", "resume"]
		case "worker":
			return ["claim", "commit"]
	}
}

/** The invariants concurrent single calls can break: no fair phase runs, and no call is made again. */
const CONTENTION_INVARIANTS: ReadonlyArray<Invariant> = [
	"one-result",
	"task-group-once",
	"seats",
	"exclusive",
	"owned"
]

/** Observes contention and checks the invariants against the resulting trace. */
const checkTrace = (
	invariants: ReadonlyArray<Invariant>,
	trace: ReadonlyArray<Entry>,
	program: Program,
	c: Case<Seen>
) =>
	Effect.gen(function* () {
		Arr.forEach(trace, (entry) => {
			if (entry.command._tag === "Commit") {
				c.note(entry.answer === "accepted" ? "won" : "lost")
			}
			if (entry.answer === "full" || entry.answer === "behind" || entry.answer === "paused") {
				c.note(entry.answer)
			}
			Arr.forEach(entry.facts, (fact) => {
				if (fact._tag === "Claimed" && fact.attempt > 0) {
					c.note("reclaimed")
				}
				if (fact._tag === "Done" && entry.at > 0) {
					c.note("late")
				}
				if (
					fact._tag === "Unseated" &&
					fact.holder._tag === "Claim" &&
					entry.command._tag === "Claim" &&
					fact.holder.task._tag === "StartTask" &&
					entry.command.task._tag === "StartTask" &&
					fact.holder.task.ordinal !== entry.command.task.ordinal
				) {
					c.note("taken-over")
				}
			})
		})
		yield* holds(invariants, {
			trace,
			program,
			reruns: [],
			sends: [],
			fairFrom: 0,
			end: { _tag: "Quiescent", at: 0 }
		})
	})

/** A small case of contention: one or two seats, up to three tasks, short leases, the workers' targets and the third. */
const contentionGen: Gen<Contention> = (source) => ({
	seats: source.draw(int(1, 2)),
	tasks: source.draw(int(1, 3)),
	lease: source.draw(int(1, 3)),
	retries: source.draw(boolean),
	targets: {
		first: source.draw(int(0, 2)),
		second: source.draw(int(0, 2)),
		third: source.draw(int(0, 2))
	},
	third: source.draw(
		weighted<Contention["third"]>([
			[1, () => "clock"],
			[1, () => "operator"],
			[1, () => "worker"]
		])
	)
})

/** Every interleaving of the sessions' moves on one model, checked against the contention's invariants. */
const contentionSearch = (contention: Contention, c: Case<Seen>) => {
	const { driver, program } = driverOf(contention)
	return interleave(
		driver,
		{
			sessions: {
				first: { moves: ["claim", "commit"], after: Option.none() },
				second: { moves: ["claim", "commit"], after: Option.none() },
				third: { moves: thirdMoves(contention.third), after: Option.none() }
			},
			exclusive: [],
			state: Option.some("trace")
		},
		{ kind: "every", reduction: "none" },
		(ran) =>
			Option.match(ran.state, {
				onNone: () => Effect.void,
				onSome: (trace) => checkTrace(CONTENTION_INVARIANTS, trace, program, c)
			})
	)
}

/**
 * The claim, seat and commit contention, every interleaving: workers competing for tasks and seats, a lease running out and a
 * pause never give a task two results or a seat two holders. Its kill counts a lease run out a tick early, which some
 * interleaving of a reclaim catches taking a seat from a live holder.
 */
export const concurrentClaimsSeatsAndCommitsPreserveInvariants = property.explore(contentionGen, {
	needs: {},
	situations: [
		"won",
		"lost",
		"late",
		"full",
		"behind",
		"paused",
		"reclaimed",
		"taken-over"
	] satisfies ReadonlyArray<Reached<Seen>>,
	check: (_, c: Case<Seen>) => (contention) => contentionSearch(contention, c),
	oracle: {
		kind: "specification",
		name: "den's invariants (properties.ts) over the trace of every interleaving the sessions can run"
	},
	budget: { floor: 15, steered: 120 },
	kept: [],
	kills: [
		{
			file: "packages/den-model/src/commands.ts",
			original: "const leaseLapsed = (until: number, at: number): boolean => until <= at\n",
			replacement: "const leaseLapsed = (until: number, at: number): boolean => until <= at + 1\n",
			why: "A claim's lease counts as run out one tick before its end, so a reclaim takes a seat from a holder that may still run up to its deadline (seats)."
		}
	]
})
