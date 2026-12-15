/**
 * analytics-installation's rollup flows (src/flows/rollup/flow.ts, den's `LearnerRollup` and `DayRollup`), ported to
 * the typed flow API. LearnerRollup: an epoch's change marks fan out to the learners they dirty, page by page, then the
 * dirty learners are rolled up in batches, page by page, and the finish marks the school days they touched. DayRollup:
 * alignments are resolved, the dirty school days rolled up page by page in a stage, and a stage that failed no day marks
 * the epoch rolled up. Each runs one at a time, in the 06:00-11:00 UTC window, every step holding the `Analytics` pause
 * handle. The app's relations and programs are stand-ins; the handlers stay app code.
 *
 * Where v1 computed spawns in TypeScript the port moves the decision into the preceding output:
 * - a keyset page's output carries its keys and `more`, tagged Full (with the page's last key) or Last, so the next page
 *   is spawned by arm, where v1 compared the page's length with its size and took its last key;
 * - the day stage's finish is tagged Clean or Failed, so RolledUp is spawned by arm, where v1 tested `failed === 0`;
 * - a page's batch of learners and its days are spawned whatever the page holds (v1 skipped an empty one; an empty
 *   batch does nothing).
 * Not yet expressible: every read here binds a relation parameter from an input sequence (v1 `learners`, `marks`), which
 * a read's scalar binding cannot (den's FlowRead rows, queued with den's lane); the port's steps read nothing.
 */

import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const Rolled = g.relation("RollupRow", { key: g.str.bytes(255) }, (r) => [r.key])

export const AnalyticsRollup = g.schema("AnalyticsRollup", [Rolled], [])

/** A stand-in for each of the app's rollup programs: rows by a relation parameter. */
const rollupProgram = <const N extends string>(name: N) =>
	g.updateProgram(
		name,
		AnalyticsRollup,
		g.call,
		g
			.transition(AnalyticsRollup)
			.params({ rows: g.tuplesOf(Rolled) })
			.changes((u, p) => [u.insert(Rolled, p.rows)]),
		[],
		[],
		() => []
	)

export const learnerReplaceOf = rollupProgram("learnerReplaceOf")
export const learnerMarksOf = rollupProgram("learnerMarksOf")
export const coveredOf = rollupProgram("coveredOf")
export const dayMarksOf = rollupProgram("dayMarksOf")
export const dayReplaceOf = rollupProgram("dayReplaceOf")
export const resolvedOf = rollupProgram("resolvedOf")
export const rolledUpOf = rollupProgram("rolledUpOf")

export const LearnerRollupWriter = g.principal(
	"learnerRollupWriter",
	AnalyticsRollup,
	[],
	[],
	[learnerReplaceOf, learnerMarksOf, coveredOf, dayMarksOf],
	[],
	[],
	[],
	[],
	[]
)
export const DayRollupWriter = g.principal(
	"dayRollupWriter",
	AnalyticsRollup,
	[],
	[],
	[dayReplaceOf, resolvedOf, rolledUpOf],
	[],
	[],
	[],
	[],
	[]
)

export const AnalyticsPause = den.pauseHandle("Analytics")

const epoch = den.payload({ epoch: den.flat(g.int8) })
const after = den.payload({ epoch: den.flat(g.int8), after: den.flat(g.str.any) })

/** A keyset page: its keys, and whether it was full (its last key, where the next page starts) or the last. */
const page = den.payload({
	keys: den.sequenceOf(g.str.any),
	more: den.tagged({ Full: { last: g.str.any }, Last: {} })
})

const step = {
	error: den.never,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	uses: [AnalyticsPause],
	retry: den.untilSettled,
	waits: den.untilSettled,
	due: () => den.dueWhenSpawned
} as const

const finishing = {
	error: den.never,
	uses: [AnalyticsPause],
	retry: den.untilSettled,
	waits: den.untilSettled
} as const

const courses = den.sequenceOfTuples({ course: g.str.any, micros: g.int8 })
const lineItems = den.sequenceOfTuples({ lineItem: g.str.any, micros: g.int8 })
const classes = den.sequenceOfTuples({ class: g.str.any, micros: g.int8 })

const marked = den.payload({ epoch: den.flat(g.int8), courses, lineItems, classes })
const markedAfter = den.payload({
	epoch: den.flat(g.int8),
	after: den.flat(g.str.any),
	courses,
	lineItems,
	classes
})

export const FanOutMarks = den.task("FanOutMarks", {
	input: epoch,
	output: den.payload({ courses, lineItems, classes }),
	commit: den.commitsNothing,
	...step
})
export const FanOutFirst = den.task("FanOutFirst", {
	input: marked,
	output: page,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(learnerMarksOf, () => []),
=======
	commit: den.commitsThrough(learnerMarksOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})
export const FanOutAfter = den.task("FanOutAfter", {
	input: markedAfter,
	output: page,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(learnerMarksOf, () => []),
=======
	commit: den.commitsThrough(learnerMarksOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})
export const FanOutDone = den.task("FanOutDone", {
	input: marked,
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(coveredOf, () => []),
=======
	commit: den.commitsThrough(coveredOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})
export const DirtyFirst = den.task("DirtyFirst", {
	input: epoch,
	output: page,
	commit: den.commitsNothing,
	...step
})
export const DirtyAfter = den.task("DirtyAfter", {
	input: after,
	output: page,
	commit: den.commitsNothing,
	...step
})
export const Learner = den.task("Learner", {
	input: den.payload({ epoch: den.flat(g.int8), learners: den.sequenceOf(g.str.any) }),
	output: den.payload({ days: den.sequenceOf(g.str.any) }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(learnerReplaceOf, () => []),
=======
	commit: den.commitsThrough(learnerReplaceOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})

export const MarksToFirst = den.edge("MarksToFirst", FanOutMarks, FanOutFirst, (input, output) => [
	FanOutFirst.of({
		epoch: input.epoch,
		courses: output.courses,
		lineItems: output.lineItems,
		classes: output.classes
	})
])

/** A full fan-out page goes on after its last key; the last one marks its changes covered. */
const fanOutNext = (
	input: den.Handles<typeof marked.attributes, "input">,
	output: den.Handles<typeof page.attributes, "output">
): den.Spawn<"FanOutAfter", "byArm"> =>
	den.byArm(output.more, {
		Full: (arm) => [
			FanOutAfter.of({
				epoch: input.epoch,
				after: arm.last,
				courses: input.courses,
				lineItems: input.lineItems,
				classes: input.classes
			})
		],
		Last: () => []
	})

const fanOutDone = (
	input: den.Handles<typeof marked.attributes, "input">,
	output: den.Handles<typeof page.attributes, "output">
): den.Spawn<"FanOutDone", "byArm"> =>
	den.byArm(output.more, {
		Full: () => [],
		Last: () => [
			FanOutDone.of({
				epoch: input.epoch,
				courses: input.courses,
				lineItems: input.lineItems,
				classes: input.classes
			})
		]
	})

export const FirstToAfter = den.edge("FirstToAfter", FanOutFirst, FanOutAfter, (input, output) => [
	fanOutNext(input, output)
])
export const AfterToAfter = den.edge("AfterToAfter", FanOutAfter, FanOutAfter, (input, output) => [
	fanOutNext(input, output)
])
export const FirstToDone = den.edge("FirstToDone", FanOutFirst, FanOutDone, (input, output) => [
	fanOutDone(input, output)
])
export const AfterToDone = den.edge("AfterToDone", FanOutAfter, FanOutDone, (input, output) => [
	fanOutDone(input, output)
])
export const DoneToDirty = den.edge("DoneToDirty", FanOutDone, DirtyFirst, (input) => [
	DirtyFirst.of({ epoch: input.epoch })
])

/** A page of dirty learners is rolled up as one batch. */
export const FirstLearners = den.edge("FirstLearners", DirtyFirst, Learner, (input, output) => [
	Learner.of({ epoch: input.epoch, learners: output.keys })
])
export const NextLearners = den.edge("NextLearners", DirtyAfter, Learner, (input, output) => [
	Learner.of({ epoch: input.epoch, learners: output.keys })
])
/** A full page of dirty learners goes on after its last key. */
export const SecondPage = den.edge("SecondPage", DirtyFirst, DirtyAfter, (input, output) => [
	den.byArm(output.more, {
		Full: (arm) => [DirtyAfter.of({ epoch: input.epoch, after: arm.last })],
		Last: () => []
	})
])
export const LaterPage = den.edge("LaterPage", DirtyAfter, DirtyAfter, (input, output) => [
	den.byArm(output.more, {
		Full: (arm) => [DirtyAfter.of({ epoch: input.epoch, after: arm.last })],
		Last: () => []
	})
])

/** An epoch's learner rollup, requested by the app, one at a time: its finish marks the school days it touched. */
export const LearnerRollupRoot = den.root("LearnerRollup", {
	entry: den.commanded(den.given),
	input: epoch,
	start: (input) => [FanOutMarks.of({ epoch: input.epoch })],
	finish: {
		reads: [Learner],
		output: den.payload({
			learners: den.flat(g.float8),
			failed: den.flat(g.float8),
			days: den.flat(g.float8)
		}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
		commit: den.commitsThrough(dayMarksOf, () => []),
=======
		commit: den.commitsThrough(dayMarksOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		...finishing
	},
	exclusive: () => den.exclusiveBy(g.str.any.of("LearnerRollup"), den.wait),
	window: den.utcHours(6, 11),
	precondition: den.noPrecondition
})

export const LearnerRollup = den.flow("LearnerRollup", AnalyticsRollup, {
	writer: LearnerRollupWriter,
	tasks: [FanOutMarks, FanOutFirst, FanOutAfter, FanOutDone, DirtyFirst, DirtyAfter, Learner],
	groups: [],
	roots: [LearnerRollupRoot],
	edges: [
		MarksToFirst,
		FirstToAfter,
		AfterToAfter,
		FirstToDone,
		AfterToDone,
		DoneToDirty,
		FirstLearners,
		NextLearners,
		SecondPage,
		LaterPage
	],
	resources: [],
	pauseHandles: [AnalyticsPause]
})

export const ResolveAlignments = den.task("ResolveAlignments", {
	input: epoch,
	output: den.payload({ addresses: den.flat(g.float8), days: den.flat(g.float8) }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(resolvedOf, () => []),
=======
	commit: den.commitsThrough(resolvedOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})
export const DaysFirst = den.task("DaysFirst", {
	input: epoch,
	output: page,
	commit: den.commitsNothing,
	...step
})
export const DaysAfter = den.task("DaysAfter", {
	input: after,
	output: page,
	commit: den.commitsNothing,
	...step
})
export const Day = den.task("Day", {
	input: den.payload({ schoolDay: den.flat(g.str.any) }),
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(dayReplaceOf, () => []),
=======
	commit: den.commitsThrough(dayReplaceOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})

export const ResolvedToDays = den.edge("ResolvedToDays", ResolveAlignments, DaysFirst, (input) => [
	DaysFirst.of({ epoch: input.epoch })
])
export const FirstDays = den.edge("FirstDays", DaysFirst, Day, (_, output) => [
	den.each(output.keys, (schoolDay) => Day.of({ schoolDay }))
])
export const NextDays = den.edge("NextDays", DaysAfter, Day, (_, output) => [
	den.each(output.keys, (schoolDay) => Day.of({ schoolDay }))
])
export const SecondDayPage = den.edge("SecondDayPage", DaysFirst, DaysAfter, (input, output) => [
	den.byArm(output.more, {
		Full: (arm) => [DaysAfter.of({ epoch: input.epoch, after: arm.last })],
		Last: () => []
	})
])
export const LaterDayPage = den.edge("LaterDayPage", DaysAfter, DaysAfter, (input, output) => [
	den.byArm(output.more, {
		Full: (arm) => [DaysAfter.of({ epoch: input.epoch, after: arm.last })],
		Last: () => []
	})
])

/** An epoch's day stage: its alignments resolved, then every dirty day rolled up; clean where no day failed. */
export const DayStage = den.group("DayStage", {
	input: epoch,
	start: (input) => [ResolveAlignments.of({ epoch: input.epoch })],
	finish: {
		reads: [Day],
		output: den.payload({
			ended: den.tagged({ Clean: { days: g.float8 }, Failed: { days: g.float8, failed: g.float8 } })
		}),
		commit: den.commitsNothing,
		...finishing
	}
})

export const RolledUp = den.task("RolledUp", {
	input: epoch,
	output: den.payload({ rolled: den.flat(g.bool) }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(rolledUpOf, () => []),
=======
	commit: den.commitsThrough(rolledUpOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})

/** A clean stage marks the epoch rolled up. */
export const StageRolledUp = den.edge("StageRolledUp", DayStage, RolledUp, (input, output) => [
	den.byArm(output.ended, {
		Clean: () => [RolledUp.of({ epoch: input.epoch })],
		Failed: () => []
	})
])

/** An epoch's day rollup, requested by the app, one at a time. */
export const DayRollupRoot = den.root("DayRollup", {
	entry: den.commanded(den.given),
	input: epoch,
	start: (input) => [DayStage.of({ epoch: input.epoch })],
	finish: {
		reads: [DayStage, RolledUp],
		output: den.payload({
			days: den.flat(g.float8),
			failed: den.flat(g.float8),
			rolled: den.flat(g.bool)
		}),
		commit: den.commitsNothing,
		...finishing
	},
	exclusive: () => den.exclusiveBy(g.str.any.of("DayRollup"), den.wait),
	window: den.utcHours(6, 11),
	precondition: den.noPrecondition
})

export const DayRollup = den.flow("DayRollup", AnalyticsRollup, {
	writer: DayRollupWriter,
	tasks: [ResolveAlignments, DaysFirst, DaysAfter, Day, RolledUp],
	groups: [DayStage],
	roots: [DayRollupRoot],
	edges: [ResolvedToDays, FirstDays, NextDays, SecondDayPage, LaterDayPage, StageRolledUp],
	resources: [],
	pauseHandles: [AnalyticsPause]
})
