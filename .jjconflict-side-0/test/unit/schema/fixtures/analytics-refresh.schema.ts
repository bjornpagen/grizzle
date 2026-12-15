/**
 * metis's analytics refresh flow (packages/analytics-refresh/src/flow.ts, den's `AnalyticsRefresh`), ported to the typed
 * flow API: every twenty minutes in its UTC window (Refresh) or at an operator's command (RefreshNow), one run at a time
 * (a tick that meets a run is skipped), Key judges the newest generation; a fresh one is staged in three passes of
 * learner ranges, combined, its spine written in a fourth pass, and published. The handlers stay app code.
 *
 * Where v1 computed a spawn in TypeScript the port moves the decision into the preceding output, as den's projection
 * language requires:
 * - Key's output carries the generation's learner `ranges` (index, from, to; v1's `rangesOf` over `learners`), so a
 *   pass's start spawns one range per element, where v1 computed them in the start;
 * - each pass's end and Combine's outcome are tagged, so the next stage is spawned by arm, where v1 compared literals
 *   (`pass.ended === "staged"`); a run's key and ranges travel with it, each pass's input forwarding them whole.
 */

import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const Note = g.relation("AnalyticsRefreshNote", { generation: g.int8 }, (n) => [n.generation])

export const Analytics = g.schema("Analytics", [Note], [])

/** A run's key: its tick itself (`at`, `member`). */
export const refreshKeyOf = g
	.query("refreshKeyOf", Analytics)
	.params({ at: g.timestamp, member: g.str.any })
	.rule((r, p) => r.project({ at: p.at, member: p.member }))

export const DenWriter = g.principal(
	"analyticsDen",
	Analytics,
	[],
	[refreshKeyOf],
	[],
	[],
	[],
	[],
	[],
	[]
)

/** Why a refresh stops (metis `REFRESH_STOPS`). */
const Stop = den.values("gold-regenerating", "silver-loading", "gold-building")

/** A generation's learner ranges, each `RANGE_LEARNERS` learners. */
const ranges = den.sequenceOfTuples({ index: g.float8, from: g.float8, to: g.float8 })

const tick = den.payload({ at: den.flat(g.timestamp), member: den.flat(g.str.any) })

/** A due run: its key (generation, rules, answers), its learners and their ranges. */
const due = den.payload({
	generation: den.flat(g.float8),
	rules: den.flat(g.str.any),
	answers: den.flat(g.int8),
	learners: den.flat(g.float8),
	ranges
})

/** One range of a due run. */
const ranged = den.payload({
	generation: den.flat(g.float8),
	rules: den.flat(g.str.any),
	answers: den.flat(g.int8),
	index: den.flat(g.float8),
	from: den.flat(g.float8),
	to: den.flat(g.float8)
})

const step = {
	error: den.never,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	uses: [],
	retry: den.untilSettled,
	waits: den.untilSettled,
	due: () => den.dueWhenSpawned,
	commit: den.commitsNothing
} as const

const finishing = {
	error: den.never,
	uses: [],
	retry: den.untilSettled,
	waits: den.untilSettled,
	commit: den.commitsNothing
} as const

/** Key: the newest generation's standing, and its learner ranges where it is fresh. */
export const Key = den.task("Key", {
	input: tick,
	output: den.payload({
		standing: den.tagged({
			Fresh: { generation: g.float8, rules: g.str.any, answers: g.int8, learners: g.float8 },
			Stopped: { reason: Stop },
			Published: { generation: g.float8, rules: g.str.any, answers: g.int8 },
			Ungenerated: {}
		}),
		ranges
	}),
	...step
})

/** A range's part of a pass: staged, unread, or superseded. */
const part = den.payload({ part: den.flat(den.values("staged", "unread", "superseded")) })

export const FirstRange = den.task("FirstRange", { input: ranged, output: part, ...step })
export const SecondRange = den.task("SecondRange", { input: ranged, output: part, ...step })
export const ThirdRange = den.task("ThirdRange", { input: ranged, output: part, ...step })

/** How a pass ended, by its ranges' parts. */
const passEnded = den.payload({
	ended: den.tagged({ staged: {}, unread: {}, superseded: {}, failed: {} })
})

const passOf = <const N extends string, R extends string, O extends den.Specs>(
	name: N,
	range: den.Kind<R, typeof ranged.attributes, O>
) =>
	den.group(name, {
		input: due,
		start: (input) => [
			den.each(input.ranges, (r) =>
				range.of({
					generation: input.generation,
					rules: input.rules,
					answers: input.answers,
					index: r.index,
					from: r.from,
					to: r.to
				})
			)
		],
		finish: { reads: [range], output: passEnded, ...finishing }
	})

export const FirstPass = passOf("FirstPass", FirstRange)
export const SecondPass = passOf("SecondPass", SecondRange)
export const ThirdPass = passOf("ThirdPass", ThirdRange)

/** Combine: the three passes' parts combined into the snapshot's facts. */
export const Combine = den.task("Combine", {
	input: due,
	output: den.payload({
		combined: den.tagged({
			Written: {
				learners: g.float8,
				scopes: g.float8,
				readings: g.float8,
				forms: g.float8,
				items: g.float8
			},
			Stopped: { reason: Stop },
			Superseded: {}
		})
	}),
	...step
})

export const SpineRange = den.task("SpineRange", {
	input: ranged,
	output: den.payload({ spine: den.flat(den.values("written", "superseded")) }),
	...step
})

export const SpinePass = den.group("SpinePass", {
	input: due,
	start: (input) => [
		den.each(input.ranges, (r) =>
			SpineRange.of({
				generation: input.generation,
				rules: input.rules,
				answers: input.answers,
				index: r.index,
				from: r.from,
				to: r.to
			})
		)
	],
	finish: {
		reads: [SpineRange],
		output: den.payload({ ended: den.tagged({ written: {}, superseded: {}, failed: {} }) }),
		...finishing
	}
})

/** Publish: the snapshot published, every older spine deleted. */
export const Publish = den.task("Publish", { input: due, output: den.nothing, ...step })

/** A fresh generation's run starts its first pass. */
export const DueEdge = den.edge("Due", Key, FirstPass, (_, output) => [
	den.byArm(output.standing, {
		Fresh: (arm) => [
			FirstPass.of({
				generation: arm.generation,
				rules: arm.rules,
				answers: arm.answers,
				learners: arm.learners,
				ranges: output.ranges
			})
		],
		Stopped: () => [],
		Published: () => [],
		Ungenerated: () => []
	})
])

/** A due run's own input, forwarded whole. */
const forward = (input: den.Handles<typeof due.attributes, "input">) => ({
	generation: input.generation,
	rules: input.rules,
	answers: input.answers,
	learners: input.learners,
	ranges: input.ranges
})

/** A pass that staged every range starts the next. */
export const Seconds = den.edge("Seconds", FirstPass, SecondPass, (input, output) => [
	den.byArm(output.ended, {
		staged: () => [SecondPass.of(forward(input))],
		unread: () => [],
		superseded: () => [],
		failed: () => []
	})
])

export const Thirds = den.edge("Thirds", SecondPass, ThirdPass, (input, output) => [
	den.byArm(output.ended, {
		staged: () => [ThirdPass.of(forward(input))],
		unread: () => [],
		superseded: () => [],
		failed: () => []
	})
])

export const Combines = den.edge("Combines", ThirdPass, Combine, (input, output) => [
	den.byArm(output.ended, {
		staged: () => [Combine.of(forward(input))],
		unread: () => [],
		superseded: () => [],
		failed: () => []
	})
])

/** A written combination's spine is written. */
export const Spines = den.edge("Spines", Combine, SpinePass, (input, output) => [
	den.byArm(output.combined, {
		Written: () => [SpinePass.of(forward(input))],
		Stopped: () => [],
		Superseded: () => []
	})
])

/** A written spine is published. */
export const Publishes = den.edge("Publishes", SpinePass, Publish, (input, output) => [
	den.byArm(output.ended, {
		written: () => [Publish.of(forward(input))],
		superseded: () => [],
		failed: () => []
	})
])

/** A run's outcome, as its finish states it. */
const run = {
	reads: [Key, FirstPass, SecondPass, ThirdPass, Combine, SpinePass, Publish],
	output: den.payload({
		outcome: den.flat(
			den.values("ungenerated", "published", "stopped", "written", "unread", "superseded", "failed")
		)
	}),
	...finishing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
}
=======
} as const
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
} as const
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
} as const
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** Every twenty minutes of its window (00:00 to 12:00 UTC), one run at a time: a tick that meets a run is skipped. */
export const Refresh = den.root("Refresh", {
	entry: den.scheduled(
		{
			minute: den.at(0, 20, 40),
			hour: den.every,
			dayOfMonth: den.every,
			month: den.every,
			dayOfWeek: den.every
		},
		["refresh"],
		refreshKeyOf
	),
	input: tick,
	start: (input) => [Key.of({ at: input.at, member: input.member })],
	finish: run,
	exclusive: () => den.exclusiveBy(g.str.any.of("refresh"), den.skip),
	window: den.utcHours(0, 12),
	precondition: den.noPrecondition
})

/** An operator's run now, under the same seat. */
export const RefreshNow = den.root("RefreshNow", {
	entry: den.commanded(den.derivedFrom({ at: g.timestamp, member: g.str.any }, refreshKeyOf)),
	input: tick,
	start: (input) => [Key.of({ at: input.at, member: input.member })],
	finish: run,
	exclusive: () => den.exclusiveBy(g.str.any.of("refresh"), den.skip),
	window: den.always,
	precondition: den.noPrecondition
})

export const AnalyticsRefresh = den.flow("AnalyticsRefresh", Analytics, {
	writer: DenWriter,
	tasks: [Key, FirstRange, SecondRange, ThirdRange, Combine, SpineRange, Publish],
	groups: [FirstPass, SecondPass, ThirdPass, SpinePass],
	roots: [Refresh, RefreshNow],
	edges: [DueEdge, Seconds, Thirds, Combines, Spines, Publishes],
	resources: [],
	pauseHandles: []
})
