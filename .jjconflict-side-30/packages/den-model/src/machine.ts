import { accepted, type Machine, refused, type Verdict } from "@bjornpagen/testing/commands"
import { boolean, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Option } from "effect"
import { type Answered, emptyState, type Lease, commands, type State } from "#commands.ts"
import type { Answer } from "#facts.ts"
import type { TaskId } from "#identity.ts"
import {
	type Admission,
	admissionOf,
	type Resource,
	type RootKind,
	type Runs,
	type Settled,
	type TaskKind,
	taskOf,
	ordinals
} from "#program.ts"

/**
 * A flat program, the smallest that holds every contention of the claim, the seat and the commit: one root whose start holds
 * `tasks` tasks, each holding a seat of one resource of `seats` seats while it runs, leased for `lease` ticks on a
 * ladder of `attempts` attempts, outputting at once, then the root's finish, which holds no seat.
 */
export type Flat = Readonly<{ seats: number; tasks: number; lease: number; attempts: number }>

/** The flat program's root's key, its admission, and the tasks a claim may name, its finish first. */
export const flatOf = (
	flat: Flat
): Readonly<{
	kind: string
	key: string
	admission: Admission
	tasks: Arr.NonEmptyReadonlyArray<TaskId>
}> => {
	const resource: Resource = { name: "seat", seats: flat.seats }
	const ladder = { _tag: "Attempts", attempts: flat.attempts, first: 1, last: 1 } as const
	const runs: Runs = { lease: flat.lease, holds: [resource], ladder }
	const Work: TaskKind<number, number, never> = {
		name: "Work",
		runs,
		input: (n) => n,
		output: (n) => n,
		error: () => 0,
		reads: () => [],
		body: (n) => ({
			_tag: "Output",
			output: n,
			writes: [{ relation: "flat", key: `${n}`, value: n }]
		}),
		edges: () => []
	}
	const Root: RootKind<number, number, never> = {
		name: "Flat",
		trigger: { _tag: "Operator" },
		from: { _tag: "Given", heading: "FlatInput" },
		precondition: { _tag: "Unconditional" },
		window: { _tag: "Always" },
		exclusive: { _tag: "Shared" },
		taskGroup: {
			name: "Flat",
			input: (n) => n,
			start: (n) => Arr.map(ordinals(n), (index) => taskOf(Work, index + 1)),
			finish: {
				runs: { lease: flat.lease, holds: [], ladder },
				output: (n) => n,
				error: () => 0,
				body: (_n, children) => ({ _tag: "Output", output: children.length, writes: [] })
			}
		}
	}
	const taskGroup = { _tag: "RootTaskGroup", root: { kind: "Flat", key: "flat" } } as const
	return {
		kind: "Flat",
		key: "flat",
		admission: admissionOf(Root, "flat", flat.tasks),
		tasks: [
			{ _tag: "FinishTask", taskGroup },
			...Arr.map(ordinals(flat.tasks), (ordinal): TaskId => ({
				_tag: "StartTask",
				taskGroup,
				ordinal
			}))
		]
	}
}

/** What a worker reports of a lease in the machine: its body's output, or a failed call's retry, an attempt. */
export type Report = "output" | "retry"

/** The machine keeps the model state, its clock and claimed leases in order. */
export type Model = Readonly<{ state: State; now: number; leases: ReadonlyArray<Lease> }>

/**
 * Each command's parameters: a claim names a task by its position among the flat program's tasks, the finish first; a
 * commit names a lease by its position in `leases` and how it ran.
 */
export type Parameters = Readonly<{
	admit: readonly []
	claim: number
	commit: Readonly<{ lease: number; report: Report }>
	tick: number
	retire: readonly []
}>

/** What the model refuses a call with: every answer that commits nothing, which the machine's type states. */
export type Refusal = Exclude<Answer, "accepted" | "exhausted">

/** A model answer as a verdict: committed facts are accepted with the state after them, anything else is refused. */
const verdictOf = (
	model: Model,
	answered: Answered,
	leases: ReadonlyArray<Lease>
): Verdict<Model, Refusal> => {
	switch (answered.answer) {
		case "accepted":
		case "exhausted":
			return accepted({ ...model, state: answered.state, leases })
		case "unchanged":
		case "lost":
		case "gone":
		case "stale":
		case "early":
		case "closed":
		case "paused":
		case "full":
		case "behind":
		case "live":
		case "held":
		case "retired":
		case "blocked":
		case "differs":
		case "underived":
			return refused(answered.answer)
	}
}

/** The report a lease carries for a commit: its body's settled outcome, or a retry due at once. */
export const settledOf = (lease: Lease, report: Report, now: number): Settled =>
	report === "output" ? lease.run(lease.claimed) : { _tag: "Retry", at: now, counts: "attempt" }

const noArguments: Gen<readonly []> = () => []

/**
 * The command machine runs a flat program and compares each answer with an independent specification
 * through `runProgram` from `@bjornpagen/testing/commands`. The commands an operator, a worker
 * and the clock make (admit, claim a task, commit a lease won earlier, let time pass, retire the root) are drawn as
 * readily where the model refuses them as where it accepts them.
 */
export const flatMachine = (flat: Flat): Machine<Model, Parameters, Refusal> => {
	const { admission, kind, key, tasks } = flatOf(flat)
	return {
		initial: { state: emptyState, now: 0, leases: [] },
		commands: {
			admit: {
				weight: 1,
				applies: () => true,
				parameters: () => noArguments,
				judge: (model) =>
					verdictOf(
						model,
						commands.admit(model.state, admission, "operator", model.now),
						model.leases
					)
			},
			claim: {
				weight: 4,
				applies: () => true,
				parameters: () => int(0, tasks.length - 1),
				judge: (model, index) =>
					Option.match(Arr.get(tasks, index), {
						onNone: () => refused("gone"),
						onSome: (task) => {
							const answered = commands.claim(
								model.state,
								task,
								`t${model.leases.length}`,
								0,
								model.now
							)
							return verdictOf(
								model,
								answered,
								answered._tag === "Claimed"
									? Arr.append(model.leases, answered.lease)
									: model.leases
							)
						}
					})
			},
			commit: {
				weight: 4,
				applies: (model) => Arr.isReadonlyArrayNonEmpty(model.leases),
				parameters: (model) => (source) => ({
					lease: source.draw(int(0, model.leases.length - 1)),
					report: source.draw(boolean) ? "retry" : "output"
				}),
				judge: (model, { lease, report }) =>
					Option.match(Arr.get(model.leases, lease), {
						onNone: () => refused("gone"),
						onSome: (held) =>
							verdictOf(
								model,
								commands.commit(
									model.state,
									{
										task: held.task,
										attempt: held.attempt,
										turn: held.turn,
										settled: settledOf(held, report, model.now),
										reads: held.taken,
										deployment: 0
									},
									model.now
								),
								model.leases
							)
					})
			},
			tick: {
				weight: 2,
				applies: () => true,
				parameters: () => int(1, flat.lease + 1),
				judge: (model, ticks) => accepted({ ...model, now: model.now + ticks })
			},
			retire: {
				weight: 1,
				applies: () => true,
				parameters: () => noArguments,
				judge: (model) =>
					verdictOf(model, commands.retire(model.state, { kind, key }, model.now), model.leases)
			}
		}
	}
}
