import {
	type Answer as Answered,
	type CommandName,
	program,
	type Real,
	refused,
	runProgram,
	type StepFeature,
	took
} from "@bjornpagen/testing/commands"
import type { Reached } from "@bjornpagen/testing/features"
import { type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import type { Source } from "@bjornpagen/testing/source"
import { swarm } from "@bjornpagen/testing/swarm"
import { Array as Arr, Effect, Option, Order } from "effect"
import {
	type Flat,
	flatMachine,
	type Model,
	type Parameters,
	type Refusal,
	type Report
} from "#machine.ts"
import { ordinals } from "#program.ts"

/** One task of the specification: whether it is the finish, and what the invariants say it holds. */
type Spec = {
	index: number
	key: string
	due: number
	hold: Option.Option<Readonly<{ attempt: number; until: number }>>
	claims: number
	retried: Option.Option<Readonly<{ attempt: number; at: number }>>
	attempts: number
	result: Option.Option<Readonly<{ attempt: number; report: Option.Option<Report> }>>
	finish: boolean
}

/** The order seats are given in within one root: the earliest due, then the task's key. */
const BY_DUE = Order.combine(
	Order.mapInput(Order.Number, (task: Spec) =>
		Option.match(task.hold, { onNone: () => task.due, onSome: (hold) => hold.until })
	),
	Order.mapInput(Order.String, (task: Spec) => task.key)
)

/**
 * This independent specification of the flat program checks commands.ts. A claim names a task and
 * takes it once its due tick passed and no live claim holds it, a seat free and owed to no task due before it; a
 * reclaim spends an attempt and one at the end of the ladder fails the task instead; a commit lands only on the task's
 * latest claim while it holds no result, and the same report again changes nothing; the finish, which holds no seat,
 * starts once every child has a result; a root retires only once it finished, and its key never recurs.
 */
const specOf = (flat: Flat): Real<Model, Parameters, Refusal, never, never> => {
	let now = 0
	let admitted = false
	let retired = false
	let finished = false
	let tasks: Array<Spec> = []
	const leases: Array<Readonly<{ index: number; attempt: number }>> = []
	const keyOf = (index: number) =>
		index === 0 ? `Flat("flat")/finish` : `Flat("flat")/start#${index - 1}`
	const fresh = (index: number): Spec => ({
		index,
		key: keyOf(index),
		due: now,
		hold: Option.none(),
		claims: 0,
		retried: Option.none(),
		attempts: 0,
		result: Option.none(),
		finish: index === 0
	})
	const settle = () => {
		const children = Arr.filter(tasks, (task) => !task.finish)
		const finishes = Arr.filter(tasks, (task) => task.finish)
		if (
			Arr.isReadonlyArrayEmpty(finishes) &&
			Arr.every(children, (task) => Option.isSome(task.result))
		) {
			tasks.push(fresh(0))
		}
		if (Arr.some(finishes, (task) => Option.isSome(task.result))) {
			finished = true
		}
	}
	const end = (task: Spec, attempt: number, report: Option.Option<Report>) => {
		task.result = Option.some({ attempt, report })
		task.hold = Option.none()
		settle()
	}
	const live = (task: Spec) =>
		Option.isNone(task.result) && Option.exists(task.hold, (hold) => hold.until > now)
	const due = (task: Spec) =>
		Option.isNone(task.result) &&
		Option.match(task.hold, {
			onNone: () => task.due <= now,
			onSome: (hold) => hold.until <= now
		})
	const answer = (result: Answered<Refusal>) => Effect.succeed(result)
	return {
		admit: () => {
			if (admitted) {
				return answer(refused("unchanged"))
			}
			if (retired) {
				return answer(refused("retired"))
			}
			admitted = true
			tasks = Arr.map(ordinals(flat.tasks), (ordinal) => fresh(ordinal + 1))
			settle()
			return answer(took)
		},
		claim: (index) =>
			Option.match(
				Arr.findFirst(tasks, (task) => task.index === index),
				{
					onNone: () => answer(refused("gone")),
					onSome: (task) => {
						if (Option.isSome(task.result) || live(task)) {
							return answer(refused("lost"))
						}
						if (!due(task)) {
							return answer(refused("early"))
						}
						if (!task.finish) {
							const free =
								flat.seats - Arr.filter(tasks, (other) => !other.finish && live(other)).length
							if (free <= 0) {
								return answer(refused("full"))
							}
							const ahead = Arr.filter(
								Arr.sort(
									Arr.filter(tasks, (other) => !other.finish && due(other)),
									BY_DUE
								),
								(other) => BY_DUE(other, task) < 0
							).length
							if (ahead >= free) {
								return answer(refused("behind"))
							}
						}
						const lapsed = Option.isSome(task.hold)
						if (lapsed && task.attempts + 1 >= flat.attempts) {
							end(
								task,
								Option.match(task.hold, { onNone: () => 0, onSome: (hold) => hold.attempt }),
								Option.none()
							)
							return answer(took)
						}
						task.attempts += lapsed ? 1 : 0
						task.hold = Option.some({ attempt: task.claims, until: now + flat.lease })
						leases.push({ index: task.index, attempt: task.claims })
						task.claims += 1
						return answer(took)
					}
				}
			),
		commit: ({ lease, report }) =>
			Option.match(Arr.get(leases, lease), {
				onNone: () => answer(refused("gone")),
				onSome: (held) =>
					Option.match(
						Arr.findFirst(tasks, (task) => task.index === held.index),
						{
							onNone: () => answer(refused("gone")),
							onSome: (task) => {
								if (Option.isSome(task.result)) {
									const landed = task.result.value
									return answer(
										refused(
											landed.attempt === held.attempt && Option.contains(landed.report, report)
												? "unchanged"
												: "lost"
										)
									)
								}
								if (Option.exists(task.hold, (hold) => hold.attempt === held.attempt)) {
									if (report === "output" || task.attempts + 1 >= flat.attempts) {
										end(task, held.attempt, Option.some(report))
										return answer(took)
									}
									task.attempts += 1
									task.hold = Option.none()
									task.retried = Option.some({ attempt: held.attempt, at: now })
									task.due = now
									return answer(took)
								}
								const again =
									Option.isNone(task.hold) &&
									Option.exists(
										task.retried,
										(retry) =>
											retry.attempt === held.attempt && retry.at === now && report === "retry"
									)
								return answer(refused(again ? "unchanged" : "lost"))
							}
						}
					)
			}),
		tick: (ticks) => {
			now += ticks
			return answer(took)
		},
		retire: () => {
			if (!admitted) {
				return answer(refused(retired ? "unchanged" : "gone"))
			}
			if (!finished) {
				return answer(refused("live"))
			}
			admitted = false
			retired = true
			tasks = []
			return answer(took)
		}
	}
}

const COMMANDS: Arr.NonEmptyReadonlyArray<CommandName<Parameters>> = [
	"admit",
	"claim",
	"commit",
	"tick",
	"retire"
]

const flatGen: Gen<Flat> = (source) => ({
	seats: source.draw(int(1, 2)),
	tasks: source.draw(int(0, 3)),
	lease: source.draw(int(1, 3)),
	attempts: source.draw(int(1, 3))
})

/** A flat program and a generated sequence of commands to run against it. */
const programs = (source: Source) => {
	const flat = source.draw(flatGen)
	const mix = source.draw(swarm(COMMANDS))
	return { flat, commands: source.draw(program(flatMachine(flat), { min: 1, max: 40 }, mix)) }
}

/**
 * The model against the invariants' own statement: every claim, seat, commit, retirement and admission a worker, the clock
 * and an operator make is answered as the specification of a flat program says. Its kill forgets the keys the model
 * retired, which the specification catches admitting a retired key again.
 */
export const flatProgramCommandsAgreeWithTheSpecification = property.explore(programs, {
	needs: {},
	situations: [
		"admit accepted",
		"admit refused unchanged",
		"admit refused retired",
		"claim accepted",
		"claim refused full",
		"claim refused behind",
		"claim refused lost",
		"claim refused gone",
		"commit accepted",
		"commit refused lost",
		"commit refused unchanged",
		"commit refused gone",
		"retire accepted",
		"retire refused live"
	] satisfies ReadonlyArray<Reached<StepFeature<Parameters, Refusal>>>,
	check: (_, c: Case<StepFeature<Parameters, Refusal>>) => (sketch) =>
		Effect.map(runProgram(flatMachine(sketch.flat), specOf(sketch.flat), sketch.commands), (ran) =>
			c.noteAll(ran.verdicts)
		),
	oracle: {
		kind: "second-implementation",
		name: "an independent specification for each command in a flat program"
	},
	budget: { floor: 150, steered: 400 },
	kept: [],
	kills: [
		{
			file: "packages/den-model/src/commands.ts",
			original: "\tif (HashSet.has(state.retired, text)) {\n",
			replacement: "\tif (false) {\n",
			why: "Retired keys recur: the model admits a root again under a key it retired, where the specification refuses it (one-result's premise, grizzle's RETIRE)."
		}
	]
})
