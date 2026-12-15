/** What the properties of workloads.test.ts read: its spaces, models and helpers. */

import { boolean, type Gen, int, option, production, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Data, Option } from "effect"
import type { Datum } from "#datum.ts"
import type { Trace } from "#facts.ts"
import { rootOfTask, rootText, taskText } from "#identity.ts"
import { type Ladder, ordinals, type Schedule } from "#program.ts"
import type { FairEnd, Seen } from "#simulator.ts"
import type { Limits, World } from "#workloads/edullm.ts"
import { QTI_SYNC } from "#workloads/qti-sync.ts"
import { type Delivery, type Report, TIMEBACK_REPORTS } from "#workloads/reports.ts"

/** A workload's own invariant broken: a cursor moved over work that did not land, a present child hung up, and the like. */
class WorkloadBroken extends Data.TaggedError("WorkloadBroken")<{ message: string }> {}

/** What a workload's run notices beyond the simulator's situations. */
export type Noticed =
	| Seen
	| "w1-moved"
	| "w1-split"
	| "w1-refused"
	| "w2-moved"
	| "w2-kinds"
	| "w3-moved"
	| "w3-held"
	| "w4-swapped"
	| "w4-blocked"
	| "w4-stopped"
	| "w5-rearmed"
	| "w5-hung-up"
	| "w6-retried"
	| "w6-delivered"
	| "w7-reconciled"
	| "w8-seeded"

/** A ladder of edullm's five attempts, its rungs a tick doubling to ten; small ones a fifth of the time. */
export const ladderGen: Gen<Ladder> = (source) => ({
	_tag: "Attempts",
	attempts: source.draw(production(5, [1, 2])),
	first: 1,
	last: source.draw(production(10, [1, 2]))
})

/** A ladder that never ends, for the workloads that must not give up: W5's takedown. */
const neverGen: Gen<Ladder> = (source) => ({
	_tag: "Never",
	first: 1,
	last: source.draw(production(10, [1, 2]))
})

/** edullm's overnight window, 07:00–12:59 of a day of 24 ticks, or none. */
const windowGen: Gen<Schedule> = weighted<Schedule>([
	[1, () => ({ _tag: "Always" })],
	[2, () => ({ _tag: "Window", window: { period: 24, opens: 7, closes: 13 } })]
])

export const leaseGen: Gen<number> = production(10, [2, 3, 5])

export const limitsGen: Gen<Limits> = (source) => ({
	timeback: {
		seats: source.draw(production(8, [1, 2, 3])),
		window: source.draw(windowGen),
		lease: source.draw(leaseGen),
		ladder: source.draw(ladderGen),
		pageBytes: source.draw(production(16, [4, 8]))
	},
	alphatest: {
		window: source.draw(windowGen),
		lease: source.draw(leaseGen),
		ladder: source.draw(ladderGen)
	},
	qtiSync: {
		window: source.draw(windowGen),
		lease: source.draw(leaseGen),
		ladder: source.draw(ladderGen)
	},
	gold: { lease: source.draw(leaseGen), ladder: source.draw(ladderGen) },
	takedown: {
		idle: source.draw(production(6, [2, 3])),
		lease: source.draw(leaseGen),
		ladder: source.draw(neverGen)
	},
	reports: {
		delay: source.draw(production(3, [1])),
		lease: source.draw(leaseGen),
		first: 1,
		last: source.draw(production(5, [1, 2]))
	},
	enrollment: { lease: source.draw(leaseGen), ladder: source.draw(ladderGen) },
	seed: { lease: source.draw(leaseGen), ladder: source.draw(ladderGen) }
})

/** Up to `most` of something, none a third of the time, so a case runs a few workloads or all of them. */
export const someOf =
	<A>(most: number, each: (index: number) => Gen<A>): Gen<ReadonlyArray<A>> =>
	(source) =>
		Arr.map(
			ordinals(
				source.draw(
					weighted<number>([
						[1, () => 0],
						[2, (inner) => inner.draw(int(1, most))]
					])
				)
			),
			(index) => source.draw(each(index))
		)

export const worldGen: Gen<World> = (source) => ({
	timeback: source.draw(
		someOf(3, (index) => (inner) => {
			const blocks = inner.draw(int(1, 12))
			const hotFrom = inner.draw(int(0, blocks))
			return {
				at: inner.draw(int(0, 30)),
				what: {
					night: index + 1,
					relation: {
						name: `relation${inner.draw(int(1, 2))}`,
						blocks,
						blockBytes: inner.draw(int(1, 4)),
						hotFrom,
						hotTo: inner.draw(int(hotFrom, blocks))
					}
				}
			}
		})
	),
	alphatest: source.draw(
		someOf(2, (index) => (inner) => ({
			at: inner.draw(int(0, 30)),
			what: {
				night: index + 1,
				pages: inner.draw(int(1, 3)),
				kinds: Arr.map(ordinals(inner.draw(int(0, 3))), (kind) => ({
					kind: `kind${kind}`,
					perPage: inner.draw(int(0, 4))
				})),
				batch: inner.draw(int(1, 4)),
				throttles: inner.draw(int(0, 2)),
				scans: inner.draw(int(0, 3))
			}
		}))
	),
	qtiSync: source.draw(
		someOf(2, (index) => (inner) => ({
			at: inner.draw(int(0, 30)),
			what: {
				night: index + 1,
				collections: Arr.map(ordinals(inner.draw(int(1, 3))), (collection) => {
					const pages = inner.draw(int(1, 4))
					return {
						name: `c${collection}`,
						pages,
						throttles: inner.draw(int(0, 2)),
						access: Option.match(inner.draw(option(int(0, pages + 2))), {
							onNone: () => ({ _tag: "Full" as const }),
							onSome: (page) => ({ _tag: "Refused" as const, page })
						})
					}
				})
			}
		}))
	),
	gold: source.draw(
		someOf(3, (index) => (inner) => ({
			at: inner.draw(int(0, 48)),
			what: {
				refresh: {
					key: `press${index}`,
					views: inner.draw(int(1, 4)),
					build: Option.match(inner.draw(option(int(0, 5))), {
						onNone: () => ({ _tag: "Complete" as const }),
						onSome: (view) => ({ _tag: "Fails" as const, view })
					})
				},
				by: inner.draw(boolean) ? "operator" : "schedule"
			}
		}))
	),
	attempts: source.draw(
		someOf(2, (index) => (inner) => {
			const entryTick = inner.draw(int(0, 10))
			return {
				attempt: { id: `attempt${index}`, entryTick },
				leaves: entryTick + inner.draw(int(0, 14))
			}
		})
	),
	reports: source.draw(
		someOf(3, (index) => (inner) => ({
			id: `report${index}`,
			written: inner.draw(int(0, 10)),
			stretch: inner.draw(boolean),
			heals: inner.draw(int(0, 30))
		}))
	),
	hours: source.draw(someOf(2, (index) => () => index * 12)),
	intents: source.draw(
		someOf(3, () => (inner) => ({
			at: inner.draw(int(0, 20)),
			what: { key: `learner${inner.draw(int(0, 2))}`, value: inner.draw(int(0, 2)) }
		}))
	),
	seeds: source.draw(
		someOf(1, (index) => (inner) => ({
			at: inner.draw(int(0, 10)),
			what: { key: `seed${index}`, tables: inner.draw(int(1, 3)) }
		}))
	)
})

/** Every write each root's tasks landed, by root, as `relation/key` to its value. */
export const writesByRoot = (trace: Trace): ReadonlyMap<string, ReadonlyMap<string, Datum>> => {
	const roots = new Map<string, Map<string, Datum>>()
	for (const entry of trace) {
		for (const fact of entry.facts) {
			if (fact._tag !== "Wrote" || fact.writer._tag !== "Task") {
				continue
			}
			const root = rootText(rootOfTask(fact.writer.task))
			const writes = roots.get(root) ?? new Map<string, Datum>()
			writes.set(`${fact.write.relation}/${fact.write.key}`, fact.write.value)
			roots.set(root, writes)
		}
	}
	return roots
}

/** The first of a list of counterexamples, as a workload's broken invariant. */
export const firstOf = (counterexamples: ReadonlyArray<string>): Option.Option<WorkloadBroken> =>
	Option.map(Arr.head(counterexamples), (message) => new WorkloadBroken({ message }))

/**
 * Each workload's own invariant over one run: a cursor, frontier or generation moves only over work that all landed (W1 to
 * W4); a takedown hangs up only an attempt away for its idle time at its claim, and every attempt is hung up (W5);
 * every report is delivered and none fails (W6); the last reconciliation leaves the roster as the intents it read
 * (W7); every seed run with no failed task seeds every table (W8). What must happen is checked only when the run
 * ended quiescent.
 */
export const ownInvariants = (
	trace: Trace,
	limits: Limits,
	world: World,
	end: FairEnd,
	note: (noticed: Noticed) => void
): Option.Option<WorkloadBroken> => {
	const writes = writesByRoot(trace)
	const of = (kind: string, key: string) =>
		Option.getOrElse(
			Option.fromNullishOr(writes.get(rootText({ kind, key }))),
			() => new Map<string, Datum>()
		)
	const quiet = end._tag === "Quiescent"
	const facts = Arr.flatMap(trace, (entry) => Arr.map(entry.facts, (fact) => ({ fact })))
	Arr.forEach(facts, ({ fact }) => {
		if (fact._tag === "Spawned" && fact.task._tag === "EdgeTask" && fact.task.edge === "split") {
			note("w1-split")
		}
		if (
			fact._tag === "Failed" &&
			fact.failure._tag === "Refused" &&
			rootOfTask(fact.task).kind === "TimebackDaily"
		) {
			note("w1-refused")
		}
		if (
			fact._tag === "Opened" &&
			fact.kind === "AlphaTestChain" &&
			fact.taskGroup._tag === "EdgeTaskGroup"
		) {
			note("w2-kinds")
		}
		if (
			fact._tag === "Finished" &&
			fact.ending === "Held" &&
			fact.taskGroup._tag === "RootTaskGroup" &&
			fact.taskGroup.root.kind === QTI_SYNC
		) {
			note("w3-held")
		}
		if (fact._tag === "Spawned" && fact.kind === "Takedown" && fact.task._tag === "EdgeTask") {
			note("w5-rearmed")
		}
		if (fact._tag === "Retried" && rootOfTask(fact.task).kind === TIMEBACK_REPORTS.root) {
			note("w6-retried")
		}
		if (
			fact._tag === "Failed" &&
			fact.task._tag === "EdgeTask" &&
			rootOfTask(fact.task).kind === "GoldRefresh"
		) {
			note("w4-stopped")
		}
	})
	Arr.forEach(trace, (entry) => {
		if (
			entry.command._tag === "Admit" &&
			entry.command.root.kind === "GoldRefresh" &&
			entry.answer === "blocked"
		) {
			note("w4-blocked")
		}
	})
	const timeback = Arr.flatMap(world.timeback, ({ what: daily }) => {
		const landed = of("TimebackDaily", `${daily.relation.name}:${daily.night}`)
		if (!landed.has(`timeback_cursor/${daily.relation.name}`)) {
			return []
		}
		note("w1-moved")
		const every = Arr.every(ordinals(daily.relation.blocks), (block) =>
			landed.has(`silver/${daily.relation.name}:${block}`)
		)
		return every && landed.get(`pruned/${daily.relation.name}`) === daily.night
			? []
			: [
					`W1: ${daily.relation.name}'s cursor moved for night ${daily.night} with blocks missing or no prune of its print`
				]
	})
	const alphatest = Arr.flatMap(world.alphatest, ({ what: night }) => {
		const landed = of("AlphaTestNightly", `${night.night}`)
		if (!landed.has("alphatest_cursor/frontier")) {
			return []
		}
		note("w2-moved")
		const answered = (kind: string, links: number) =>
			Arr.every(ordinals(links), (seq) =>
				landed.has(`alphatest_answer/${night.night}:${kind}:${seq}`)
			)
		const every =
			answered("listing", Math.max(1, night.pages)) &&
			Arr.every(night.kinds, (kind) =>
				answered(kind.kind, Math.ceil((kind.perPage * night.pages) / night.batch))
			) &&
			Arr.every(ordinals(night.scans), (range) =>
				landed.has(`alphatest_scan/${night.night}:${range}`)
			)
		return every
			? []
			: [`W2: the frontier moved for night ${night.night} with answers or scans missing`]
	})
	const qtiSync = Arr.flatMap(world.qtiSync, ({ what: night }) =>
		Arr.flatMap(night.collections, (collection) => {
			const landed = of(QTI_SYNC, `${collection.name}:${night.night}`)
			if (!landed.has(`qti_sync_cursor/${collection.name}`)) {
				return []
			}
			note("w3-moved")
			return Arr.every(ordinals(collection.pages), (seq) =>
				landed.has(`qti_sync_document/${collection.name}:${seq}`)
			)
				? []
				: [`W3: ${collection.name}'s frontier moved for night ${night.night} with pages missing`]
		})
	)
	const gold = Arr.flatMap(world.gold, ({ what: { refresh } }) => {
		const landed = of("GoldRefresh", refresh.key)
		if (!landed.has("gold/generation")) {
			return []
		}
		note("w4-swapped")
		return Arr.every(ordinals(refresh.views), (view) =>
			landed.has(`gold_next/${refresh.key}:${view}`)
		)
			? []
			: [`W4: ${refresh.key} swapped the generation with views missing`]
	})
	return firstOf([
		...timeback,
		...alphatest,
		...qtiSync,
		...gold,
		...takedowns(trace, limits, world, quiet, note),
		...deliveredAll(TIMEBACK_REPORTS, trace, world.reports, quiet, () => note("w6-delivered")),
		...reconciled(trace, quiet, note),
		...Arr.flatMap(world.seeds, ({ what: seeding }) => {
			const landed = of("SilverSeedRun", seeding.key)
			const every = Arr.every(ordinals(seeding.tables), (table) =>
				landed.has(`silver_seed/${seeding.key}:${table}`)
			)
			if (every) {
				note("w8-seeded")
			}
			const failed = Arr.some(
				facts,
				({ fact }) =>
					fact._tag === "Failed" &&
					rootText(rootOfTask(fact.task)) === rootText({ kind: "SilverSeedRun", key: seeding.key })
			)
			return quiet && !failed && !every
				? [`W8: ${seeding.key} ended with tables unseeded and no seed failed`]
				: []
		})
	])
}

/**
 * W5's invariant: a takedown hangs up an attempt only when the attempt's last beacon, as the app wrote it before the claim,
 * is at least its idle time old at the claim; and once the run is quiescent every attempt was hung up, once.
 */
const takedowns = (
	trace: Trace,
	limits: Limits,
	world: World,
	quiet: boolean,
	note: (noticed: Noticed) => void
): ReadonlyArray<string> => {
	const beacons = new Map<string, number>()
	const claims = new Map<string, Readonly<{ at: number; last: number }>>()
	const hungUp = new Map<string, number>()
	const counterexamples: Array<string> = []
	for (const entry of trace) {
		for (const fact of entry.facts) {
			if (fact._tag === "Wrote" && fact.writer._tag === "App" && fact.write.relation === "beacon") {
				beacons.set(fact.write.key, typeof fact.write.value === "number" ? fact.write.value : 0)
			}
			if (fact._tag === "Claimed" && rootOfTask(fact.task).kind === "TutorAttempt") {
				const id = rootOfTask(fact.task).key
				const entryTick = Option.match(
					Arr.findFirst(world.attempts, (attempt) => attempt.attempt.id === id),
					{ onNone: () => 0, onSome: (attempt) => attempt.attempt.entryTick }
				)
				claims.set(`${taskText(fact.task)}@${fact.attempt}`, {
					at: fact.at,
					last: Math.max(entryTick, beacons.get(id) ?? entryTick)
				})
			}
			if (
				fact._tag === "Wrote" &&
				fact.writer._tag === "Task" &&
				fact.write.relation === "hangup"
			) {
				note("w5-hung-up")
				hungUp.set(fact.write.key, (hungUp.get(fact.write.key) ?? 0) + 1)
				const done = Arr.findFirst(
					entry.facts,
					(other) =>
						other._tag === "Done" &&
						fact.writer._tag === "Task" &&
						taskText(other.task) === taskText(fact.writer.task)
				)
				Option.match(done, {
					onNone: () => undefined,
					onSome: (other) => {
						const claim =
							other._tag === "Done"
								? claims.get(`${taskText(other.task)}@${other.attempt}`)
								: undefined
						if (claim !== undefined && claim.at < claim.last + limits.takedown.idle) {
							counterexamples.push(
								`W5: ${fact.write.key} was hung up by a claim at ${claim.at}, its last beacon at ${claim.last}`
							)
						}
					}
				})
			}
		}
	}
	return [
		...counterexamples,
		...Arr.flatMap(world.attempts, ({ attempt }) =>
			quiet && hungUp.get(attempt.id) !== 1
				? [`W5: ${attempt.id} was hung up ${hungUp.get(attempt.id) ?? 0} times`]
				: []
		)
	]
}

/**
 * A delivery program's invariant (W6, AlphaTest's time-spent events): no delivery fails, and once the run is quiescent every
 * row was delivered; `delivered` is noted once any was.
 */
export const deliveredAll = (
	names: Delivery,
	trace: Trace,
	rows: ReadonlyArray<Report>,
	quiet: boolean,
	delivered: () => void
): ReadonlyArray<string> => {
	const facts = Arr.flatMap(trace, (entry) => entry.facts)
	const failed = Arr.flatMap(facts, (fact) =>
		fact._tag === "Failed" && rootOfTask(fact.task).kind === names.root
			? [`${names.root}: ${taskText(fact.task)} failed, on a ladder that never ends`]
			: []
	)
	const sent = new Set(
		Arr.flatMap(facts, (fact) =>
			fact._tag === "Wrote" && fact.write.relation === names.delivered ? [fact.write.key] : []
		)
	)
	if (sent.size > 0) {
		delivered()
	}
	return [
		...failed,
		...Arr.flatMap(rows, (row) =>
			quiet && !sent.has(row.id) ? [`${names.root}: ${row.id} was never delivered`] : []
		)
	]
}

/**
 * W7's invariant: once the run is quiescent, the roster holds every intent as the app had written it when the last
 * reconciliation that landed took its reads.
 */
const reconciled = (
	trace: Trace,
	quiet: boolean,
	note: (noticed: Noticed) => void
): ReadonlyArray<string> => {
	const intents = new Map<string, Datum>()
	const roster = new Map<string, Datum>()
	const seen = new Map<string, ReadonlyMap<string, Datum>>()
	const passes = new Set<string>()
	let last: ReadonlyMap<string, Datum> = new Map()
	for (const entry of trace) {
		for (const fact of entry.facts) {
			if (fact._tag === "Spawned" && fact.kind === "Reconcile") {
				passes.add(taskText(fact.task))
			}
			if (fact._tag === "Wrote" && fact.write.relation === "enrollment_intent") {
				intents.set(fact.write.key, fact.write.value)
			}
			if (fact._tag === "Claimed" && passes.has(taskText(fact.task))) {
				seen.set(`${taskText(fact.task)}@${fact.attempt}`, new Map(intents))
			}
			if (fact._tag === "Done" && passes.has(taskText(fact.task))) {
				note("w7-reconciled")
				last = seen.get(`${taskText(fact.task)}@${fact.attempt}`) ?? new Map()
			}
			if (fact._tag === "Wrote" && fact.write.relation === "enrollment") {
				roster.set(fact.write.key, fact.write.value)
			}
		}
	}
	return quiet
		? Arr.flatMap(Arr.fromIterable(last), ([key, value]) =>
				roster.get(key) === value ? [] : [`W7: ${key} is not enrolled as its intent read`]
			)
		: []
}
