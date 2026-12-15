import {
	array,
	boolean,
	type Gen,
	int,
	production,
	type Weighted,
	weighted
} from "@bjornpagen/testing/gen"
import { type Swarm, swarm, weightOf } from "@bjornpagen/testing/swarm"
import { Array as Arr, Duration, Option, Record } from "effect"
import type { By } from "#facts.ts"
import { type Counts, type Ladder, ordinals, type Schedule } from "#program.ts"
import { type Fault, FAULTS, type Nature, type Platform } from "#simulator.ts"
import type { Behaviour, Running, Shape, Sub, Timer } from "#workloads/synthetic.ts"

/**
 * How long a message lives when its send names no retention, as every den send does: its idempotency key
 * deduplicates for its whole retention, and no delay may reach past it.
 *
 * @limitKind published
 * @owner Vercel Queues, a message's retention
 * @unit seconds
 * @scope one message, from its send until the queue deletes it whatever its state
 * @constraint configurable default
 * @source https://vercel.com/docs/queues/pricing
 * @quote Message retention (TTL) | 60 seconds | 7 days | 24 hours
 * @verified 2026-11-16
 */
const retentionSeconds = 86_400

/**
 * The most decisions a case draws for its run's nature (natureOf): past them every decision is at its simplest, no fault
 * and the first option, so a run that outlasts them still runs, deterministically, its tail calm.
 *
 * @limitKind measured
 * @owner den-model's scenarios (packages/den-model/src/scenarios.ts)
 * @unit decisions of a run's nature: a choice among options, a fault's strike, a magnitude
 * @scope one simulated run of one case, its chaotic phase and its fair one
 * @evidence ~/.cache/den/DENREPIN-evidence/decisions-20261202T1454Z.log, by decisions-measure.ts beside it: each
 *   space's cases drawn at random and simulated with every decision drawn from the case's own tape, as natureOf drew
 *   them before toolchain c2115c4 took `draw` from a property's case
 * @observed 2026-12-02 14:54 to 14:58 UTC
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores and 247 GiB, shared (load average 39 to 50), Node
 *   26, toolchain c2115c4cad86, grizzle ba3253b32728
 * @workload 20,000 random cases of each of the spaces of invariants.test.ts, workloads.test.ts and metis.test.ts
 * @result largest 924 (workloads.test.ts's space), 889 (invariants.test.ts's), 917 (metis.test.ts's); p99 680 to 708
 * @decision twice the largest
 * @revalidate a simulator, a workload or a space whose runs decide more, a toolchain repin
 */
const runDecisions = 1_848

/**
 * The decisions a case draws in its space for its run's nature (natureOf), each a word taken into its decision's range
 * as the run makes it: fewer as the case shrinks, and smaller, so a shrunk run strikes fewer faults.
 */
export const decisionsGen: Gen<ReadonlyArray<number>> = array(int(0, 2 ** 31 - 1), {
	min: 0,
	max: runDecisions
})

/**
 * The simulator's nature made from the decisions a case drew in its space (decisionsGen), so a run replays from its
 * token and shrinks with its case: each choice the next decision taken into its range. A fault strikes, where it may,
 * at most three times in eight, by its swarm weight, and never when its swarm leaves it off; every decision shrinks
 * toward no fault and the first option, and every one past the case's decisions is at its simplest.
 */
export const natureOf = (decisions: ReadonlyArray<number>, faults: Swarm<Fault>): Nature => {
	let at = 0
	const decide = (range: number): number => {
		const decision = Option.getOrElse(Arr.get(decisions, at), () => 0)
		at += 1
		return decision % range
	}
	return {
		pick: (options) => (options <= 1 ? 0 : decide(options)),
		bool: (fault) => {
			const weight = weightOf(faults, fault)
			return weight > 0 && decide(8) >= 8 - weight
		},
		upTo: (most) => (most <= 0 ? 0 : decide(most + 1))
	}
}

/**
 * How long the transport deduplicates a key, in the model's ticks of a minute: Vercel Queues drops a later send of a key
 * it has seen for the original message's whole retention, processed or not, and den's sends name no retention, so a key
 * is spent for Vercel's default retention, longer than any run.
 */
const VERCEL_DEDUP_TICKS = Duration.toMinutes(Duration.seconds(retentionSeconds))

/** The platform's settings, drawn small, so a case's whole run fits in a few hundred events, its dedup window Vercel's. */
export const platformGen: Gen<Platform> = (source) => ({
	census: source.draw(int(1, 4)),
	lifetime: source.draw(int(4, 12)),
	turns: source.draw(int(1, 4)),
	deliveries: source.draw(int(1, 4)),
	dedup: source.draw(production(VERCEL_DEDUP_TICKS, [0, 1, 4])),
	events: source.draw(int(8, 120)),
	stall: source.draw(int(1, 8))
})

/** The faults a case turns on, by swarm, with `forced` always on at full weight. */
export const faultsGen =
	(forced: ReadonlyArray<Fault>): Gen<Swarm<Fault>> =>
	(source) => ({
		...source.draw(swarm(FAULTS)),
		...Record.fromEntries(Arr.map(forced, (fault) => [fault, 3 as const]))
	})

const countsGen: Gen<Counts> = (source) => (source.draw(boolean) ? "wait" : "attempt")

/**
 * A generated task's behaviour, mostly an output, shrinking toward one: never a retry for ever on a ladder that never
 * ends, which only an outage that heals may stand in for.
 */
export const behaviourGen = (ladder: Ladder): Gen<Behaviour> => {
	const forever: ReadonlyArray<Weighted<Behaviour>> =
		ladder._tag === "Attempts" ? [[1, () => ({ _tag: "Forever" })]] : []
	return weighted<Behaviour>([
		[6, () => ({ _tag: "Ok" })],
		[1, () => ({ _tag: "Fails" })],
		[
			3,
			(source) => ({
				_tag: "Retries",
				times: source.draw(int(1, 3)),
				counts: source.draw(countsGen)
			})
		],
		[
			1,
			(source) => ({
				_tag: "Outage",
				until: source.draw(int(1, 40)),
				counts: source.draw(countsGen)
			})
		],
		...forever
	])
}

/** How far a window's open span runs past one tick short of the census's period: mostly a tick or more. */
const spareGen: Gen<number> = weighted<number>([
	[1, () => 0],
	[4, (source) => 1 + source.draw(int(0, 3))]
])

/**
 * A root kind's window: mostly none, sometimes one open for part of a short period. Its open span is drawn from one tick
 * shorter than the census's period up, so a flow's declaration check sees spans it must refuse: a wake that finds the
 * window closed is consumed, and only the census rings again.
 */
export const windowGen = (census: number): Gen<Schedule> =>
	weighted<Schedule>([
		[4, () => ({ _tag: "Always" })],
		[
			1,
			(source) => {
				const span = Math.max(1, census - 1 + source.draw(spareGen))
				const period = span + source.draw(int(1, 4))
				const opens = source.draw(int(0, period - span))
				return { _tag: "Window", window: { period, opens, closes: opens + span } }
			}
		]
	])

/** A ladder: mostly one that ends after a few attempts, sometimes one that never ends. */
export const ladderGen: Gen<Ladder> = (source) => {
	const first = source.draw(int(1, 3))
	const last = first + source.draw(int(0, 6))
	return source.draw(
		weighted<Ladder>([
			[4, (inner) => ({ _tag: "Attempts", attempts: inner.draw(int(1, 5)), first, last })],
			[1, () => ({ _tag: "Never", first, last })]
		])
	)
}

/** How a generated task runs: a short lease and a short ladder. */
export const runningGen: Gen<Running> = (source) => ({
	lease: source.draw(int(2, 6)),
	ladder: source.draw(ladderGen)
})

const byGen: Gen<By> = weighted<By>([
	[2, () => "schedule"],
	[1, () => "operator"],
	[1, () => "app"]
])

const subGen: Gen<Sub> = weighted<Sub>([
	[2, () => ({ _tag: "None" })],
	[1, () => ({ _tag: "Sub" })]
])

const timerGen: Gen<Timer> = weighted<Timer>([
	[2, () => ({ _tag: "None" })],
	[
		1,
		(source) => ({ _tag: "Timer", after: source.draw(int(1, 6)), rearms: source.draw(int(0, 3)) })
	]
])

/** A generated program's shape, every part drawn small, its window drawn against a census of this period. */
export const shapeGen =
	(census: number): Gen<Shape> =>
	(source) => {
		const running = source.draw(runningGen)
		const behaviour = behaviourGen(running.ladder)
		const roots = source.draw(int(1, 3))
		const rootOf = () => ({ at: source.draw(int(0, 12)), by: source.draw(byGen) })
		return {
			seats: source.draw(int(1, 3)),
			running,
			chain: {
				length: source.draw(int(0, 4)),
				behaviour: source.draw(behaviour),
				holds: source.draw(boolean)
			},
			fan: {
				leaves: source.draw(int(0, 4)),
				behaviour: source.draw(behaviour),
				leaf: source.draw(behaviour),
				holds: source.draw(boolean)
			},
			sub: source.draw(subGen),
			timer: source.draw(timerGen),
			window: source.draw(windowGen(census)),
			exclusive: source.draw(
				weighted<boolean>([
					[3, () => false],
					[1, () => true]
				])
			),
			finish: source.draw(
				weighted<Behaviour>([
					[4, () => ({ _tag: "Ok" })],
					[1, (inner) => inner.draw(behaviour)]
				])
			),
			roots: [rootOf(), ...Array.from({ length: roots - 1 }, rootOf)],
			gates: Arr.map(ordinals(source.draw(int(0, 2))), () => source.draw(int(0, 24))),
			outside: Arr.map(ordinals(source.draw(int(0, 2))), () => ({
				at: source.draw(int(0, 16)),
				root: source.draw(int(0, roots - 1))
			}))
		}
	}

/** A case of a generated program: its shape, the platform, the faults on and the decisions its run's nature makes. */
export type Scenario = Readonly<{
	shape: Shape
	platform: Platform
	faults: Swarm<Fault>
	decisions: ReadonlyArray<number>
}>

/** A generated program's scenario, its shape adjusted for its platform and `forced` faults always on. */
export const scenarioGen =
	(
		adjust: (shape: Shape, platform: Platform) => Shape,
		forced: ReadonlyArray<Fault>
	): Gen<Scenario> =>
	(source) => {
		const platform = source.draw(platformGen)
		return {
			shape: adjust(source.draw(shapeGen(platform.census)), platform),
			platform,
			faults: source.draw(faultsGen(forced)),
			decisions: source.draw(decisionsGen)
		}
	}
