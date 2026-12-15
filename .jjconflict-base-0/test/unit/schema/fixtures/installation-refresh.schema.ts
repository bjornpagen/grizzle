/**
 * analytics-installation's analytics refresh flow (src/flows/refresh/flow.ts, den's `AnalyticsRefresh`), ported to the
 * typed flow API: every twenty minutes in the 06:00-11:00 UTC window, one run at a time, Plan decides a snapshot (build,
 * publish, or nothing); a build runs the Build group (Globals, then Apps, then each level, grade, school, trust and
 * course step), then walks the students chunk by chunk, picks the history, rolls the roots chunk by chunk, and
 * publishes; every step holds the `Analytics` pause handle. The app's relations and programs are stand-ins; the
 * handlers stay app code.
 *
 * Where v1 computed spawns in TypeScript the port moves the decision into the preceding output:
 * - every literal outcome a later edge compared (`planned`, `built`, `walked`, `picked`, `rolled`) is tagged, so the
 *   next stage is spawned by arm;
 * - Apps' output carries what its fan-out spawns (v1 crossed the constant subjects and grades in the edge): the subjects
 *   of the subject levels, the (subject, grade) pairs of the grade and course steps, and the schools, each empty when
 *   Apps was superseded; v1's one Level kind of a tagged level is two kinds, FleetLevel and SubjectLevel;
 * - a course step reads its courses itself (v1 handed each its list, a sequence inside a sequence's element, which a
 *   payload cannot hold), and Apps' output states the outlet's last day;
 * - History's picked arm carries the roll's deepest level (v1's constant DEEPEST, the handler's to state);
 * - the Build finish is tagged Walk (it wrote, and nothing failed or was superseded) or Stop, the students' walk
 *   Full (its last key) or Last or Superseded, and a chunk Next (its cursor) or Done or Superseded.
 * Not yet expressible: reads binding a relation parameter from an input sequence (den's FlowRead rows), so the steps
 * read nothing.
 */

import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const Row = g.relation("RefreshRow", { key: g.str.bytes(255) }, (r) => [r.key])
/** The newest epoch and its inputs' revision (a stand-in of the app's own). */
const Epoch = g.relation("RefreshEpoch", { epoch: g.int8, inputs: g.int8 }, (e) => [e.epoch])

export const AnalyticsSnapshots = g.schema("AnalyticsSnapshots", [Row, Epoch], [])

/** A run's input from its schedule's key: the key, the epoch and the inputs' revision. */
export const refreshKeyOf = g
	.query("refreshKeyOf", AnalyticsSnapshots)
	.params({ at: g.timestamp, member: g.str.any })
	.rule((r, p) => {
		const { e } = r.vars({ e: Epoch })
		return r
			.atom(Epoch, { epoch: e.epoch, inputs: e.inputs })
			.project({ at: p.at, member: p.member, epoch: e.epoch, inputs: e.inputs })
	})

const refreshProgram = <const N extends string>(name: N) =>
	g.updateProgram(
		name,
		AnalyticsSnapshots,
		g.call,
		g
			.transition(AnalyticsSnapshots)
			.params({ rows: g.tuplesOf(Row) })
			.changes((u, p) => [u.insert(Row, p.rows)]),
		[],
		[],
		() => []
	)

export const headerOf = refreshProgram("headerOf")
export const publishOf = refreshProgram("publishOf")
export const globalsOf = refreshProgram("globalsOf")
export const appsOf = refreshProgram("appsOf")
export const partitionOf = refreshProgram("partitionOf")
export const signalInserts = refreshProgram("signalInserts")
export const chunkInserts = refreshProgram("chunkInserts")
export const closeInserts = refreshProgram("closeInserts")

export const RefreshWriter = g.principal(
	"refreshWriter",
	AnalyticsSnapshots,
	[],
	[refreshKeyOf],
	[headerOf, publishOf, globalsOf, appsOf, partitionOf, signalInserts, chunkInserts, closeInserts],
	[],
	[],
	[],
	[],
	[]
)

export const AnalyticsPause = den.pauseHandle("Analytics")

const Subject = den.values("math", "reading", "language", "writing", "vocabulary", "science")
const Grade = den.values("K", "1", "2", "3", "4", "5", "6", "7", "8")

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

const built = den.tagged({ written: {}, superseded: {} })
const windows = den.sequenceOfTuples({
	window: den.values("recent", "prior", "year"),
	from: g.float8,
	to: g.float8
})
const bounds = den.sequenceOfTuples({ from: g.float8, to: g.float8 })
const days = den.sequenceOf(g.float8)
const schools = den.sequenceOfTuples({ org: g.str.any, titled: g.bool })
const historySteps = den.sequenceOfTuples({ back: g.float8, day: g.float8 })
const picks = den.sequenceOfTuples({ snapshot: g.str.any, back: g.float8 })

/** What every partition step reads of its run. */
const shared = {
	snapshot: den.flat(g.str.any),
	rules: den.flat(g.str.any),
	windows,
	bounds,
	recentDays: days,
	fleetDays: days,
	dataThrough: den.flat(g.float8)
} as const
const sharedPayload = den.payload(shared)

const building = den.payload({
	snapshot: den.flat(g.str.any),
	rules: den.flat(g.str.any),
	epoch: den.flat(g.int8)
})
const due = den.payload({ snapshot: den.flat(g.str.any) })

const tick = den.payload({
	at: den.flat(g.timestamp),
	member: den.flat(g.str.any),
	epoch: den.flat(g.int8),
	inputs: den.flat(g.int8)
})

export const Plan = den.task("Plan", {
	input: tick,
	output: den.payload({
		snapshot: den.flat(g.str.any),
		planned: den.tagged({ build: {}, publish: {}, retired: {}, abandoned: {}, superseded: {} })
	}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(headerOf, () => []),
=======
	commit: den.commitsThrough(headerOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})
export const Publish = den.task("Publish", {
	input: due,
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(publishOf, () => []),
=======
	commit: den.commitsThrough(publishOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})

export const Globals = den.task("Globals", {
	input: building,
	output: den.payload({
		built,
		windows,
		bounds,
		recentDays: days,
		fleetDays: days,
		dataThrough: den.flat(g.float8),
		schools,
		silentDays: days,
		historySteps
	}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(globalsOf, () => []),
=======
	commit: den.commitsThrough(globalsOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})
export const Apps = den.task("Apps", {
	input: den.payload({ ...shared, schools, silentDays: days }),
	output: den.payload({
		built,
		silent: den.sequenceOf(g.str.any),
		subjects: den.sequenceOf(Subject),
		grades: den.sequenceOfTuples({ subject: Subject, grade: Grade }),
		schools,
		toDay: den.flat(g.float8)
	}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(appsOf, () => []),
=======
	commit: den.commitsThrough(appsOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})

const partitionStep = {
	output: den.payload({ built }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(partitionOf, () => []),
=======
	commit: den.commitsThrough(partitionOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
} as const

export const FleetLevel = den.task("FleetLevel", { input: sharedPayload, ...partitionStep })
export const SubjectLevel = den.task("SubjectLevel", {
	input: den.payload({ ...shared, subject: den.flat(Subject) }),
	...partitionStep
})
export const GradeStep = den.task("Grade", {
	input: den.payload({
		...shared,
		subject: den.flat(Subject),
		grade: den.flat(Grade),
		silent: den.sequenceOf(g.str.any)
	}),
	...partitionStep
})
export const School = den.task("School", {
	input: den.payload({ ...shared, org: den.flat(g.str.any), titled: den.flat(g.bool) }),
	...partitionStep
})
export const Trust = den.task("Trust", { input: sharedPayload, ...partitionStep })
export const Course = den.task("Course", {
	input: den.payload({
		...shared,
		subject: den.flat(Subject),
		grade: den.flat(Grade),
		toDay: den.flat(g.float8)
	}),
	...partitionStep
})

type AppsInput = den.Handles<(typeof Apps)["input"]["attributes"], "input">

const sharedOf = (input: AppsInput) => ({
	snapshot: input.snapshot,
	rules: input.rules,
	windows: input.windows,
	bounds: input.bounds,
	recentDays: input.recentDays,
	fleetDays: input.fleetDays,
	dataThrough: input.dataThrough
})

/** A written Globals starts Apps over its run's spans. */
export const ToApps = den.edge("ToApps", Globals, Apps, (input, output) => [
	den.byArm(output.built, {
		written: () => [
			Apps.of({
				snapshot: input.snapshot,
				rules: input.rules,
				windows: output.windows,
				bounds: output.bounds,
				recentDays: output.recentDays,
				fleetDays: output.fleetDays,
				dataThrough: output.dataThrough,
				schools: output.schools,
				silentDays: output.silentDays
			})
		],
		superseded: () => []
	})
])
export const ToFleetLevel = den.edge("ToFleetLevel", Apps, FleetLevel, (input, output) => [
	den.byArm(output.built, { written: () => [FleetLevel.of(sharedOf(input))], superseded: () => [] })
])
export const ToSubjectLevels = den.edge("ToSubjectLevels", Apps, SubjectLevel, (input, output) => [
	den.each(output.subjects, (subject) => SubjectLevel.of({ ...sharedOf(input), subject }))
])
export const ToGrades = den.edge("ToGrades", Apps, GradeStep, (input, output) => [
	den.each(output.grades, (pair) =>
		GradeStep.of({
			...sharedOf(input),
			subject: pair.subject,
			grade: pair.grade,
			silent: output.silent
		})
	)
])
export const ToSchools = den.edge("ToSchools", Apps, School, (input, output) => [
	den.each(output.schools, (school) =>
		School.of({ ...sharedOf(input), org: school.org, titled: school.titled })
	)
])
export const ToTrust = den.edge("ToTrust", Apps, Trust, (input, output) => [
	den.byArm(output.built, { written: () => [Trust.of(sharedOf(input))], superseded: () => [] })
])
export const ToCourses = den.edge("ToCourses", Apps, Course, (input, output) => [
	den.each(output.grades, (pair) =>
		Course.of({ ...sharedOf(input), subject: pair.subject, grade: pair.grade, toDay: output.toDay })
	)
])

/** A build: Globals, then the partitions; a walk follows where it wrote and nothing failed or was superseded. */
export const Build = den.group("Build", {
	input: building,
	start: (input) => [
		Globals.of({ snapshot: input.snapshot, rules: input.rules, epoch: input.epoch })
	],
	finish: {
		reads: [Globals, Apps, FleetLevel, SubjectLevel, GradeStep, School, Trust, Course],
		output: den.payload({
			walk: den.tagged({
				Walk: { yearFrom: g.float8, end: g.float8, dataThrough: g.float8 },
				Stop: { written: g.float8, failed: g.float8, superseded: g.float8 }
			}),
			historySteps,
			recentDays: days
		}),
		commit: den.commitsNothing,
		...finishing
	}
})

const students = den.payload({
	snapshot: den.flat(g.str.any),
	rules: den.flat(g.str.any),
	steps: historySteps,
	yearFrom: den.flat(g.float8),
	end: den.flat(g.float8),
	dataThrough: den.flat(g.float8),
	recentDays: days,
	from: den.flat(g.str.any)
})

export const Students = den.task("Students", {
	input: students,
	output: den.payload({
		walked: den.tagged({ Full: { last: g.str.any }, Last: {}, Superseded: {} })
	}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(signalInserts, () => []),
=======
	commit: den.commitsThrough(signalInserts, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})
export const History = den.task("History", {
	input: den.payload({
		snapshot: den.flat(g.str.any),
		rules: den.flat(g.str.any),
		steps: historySteps
	}),
	output: den.payload({
		picked: den.tagged({ picked: { depth: g.float8 }, superseded: {} }),
		picks
	}),
	commit: den.commitsNothing,
	...step
})
const cursor = {
	snapshot: den.flat(g.str.any),
	rules: den.flat(g.str.any),
	picks,
	depth: den.flat(g.float8)
} as const
export const Roots = den.task("Roots", {
	input: den.payload({ ...cursor, from: den.flat(g.str.any) }),
	output: den.payload({ rolled: built, roots: den.sequenceOf(g.str.any) }),
	commit: den.commitsNothing,
	...step
})
export const Chunk = den.task("Chunk", {
	input: den.payload({ ...cursor, roots: den.sequenceOf(g.str.any) }),
	output: den.payload({
		chunked: den.tagged({ Next: { depth: g.float8, from: g.str.any }, Done: {}, Superseded: {} })
	}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(chunkInserts, () => []),
=======
	commit: den.commitsThrough(chunkInserts, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...step
})

/** A plan to build starts a build of its snapshot; a plan to publish publishes it. */
export const Builds = den.edge("Builds", Plan, Build, (input, output) => [
	den.byArm(output.planned, {
		build: () => [Build.of({ snapshot: output.snapshot, rules: input.member, epoch: input.epoch })],
		publish: () => [],
		retired: () => [],
		abandoned: () => [],
		superseded: () => []
	})
])
export const Publishes = den.edge("Publishes", Plan, Publish, (_, output) => [
	den.byArm(output.planned, {
		publish: () => [Publish.of({ snapshot: output.snapshot })],
		build: () => [],
		retired: () => [],
		abandoned: () => [],
		superseded: () => []
	})
])

/** A build that wrote, failing and superseding nothing, walks its students from the least key. */
export const StudentWalks = den.edge("StudentWalks", Build, Students, (input, output) => [
	den.byArm(output.walk, {
		Walk: (arm) => [
			Students.of({
				snapshot: input.snapshot,
				rules: input.rules,
				steps: output.historySteps,
				yearFrom: arm.yearFrom,
				end: arm.end,
				dataThrough: arm.dataThrough,
				recentDays: output.recentDays,
				from: g.str.any.of("")
			})
		],
		Stop: () => []
	})
])
/** A full chunk of students goes on after its last key; the last one picks the history. */
export const NextStudents = den.edge("NextStudents", Students, Students, (input, output) => [
	den.byArm(output.walked, {
		Full: (arm) => [
			Students.of({
				snapshot: input.snapshot,
				rules: input.rules,
				steps: input.steps,
				yearFrom: input.yearFrom,
				end: input.end,
				dataThrough: input.dataThrough,
				recentDays: input.recentDays,
				from: arm.last
			})
		],
		Last: () => [],
		Superseded: () => []
	})
])
export const Histories = den.edge("Histories", Students, History, (input, output) => [
	den.byArm(output.walked, {
		Last: () => [History.of({ snapshot: input.snapshot, rules: input.rules, steps: input.steps })],
		Full: () => [],
		Superseded: () => []
	})
])
/** Picked history rolls its roots from the deepest level and the least key. */
export const Rolls = den.edge("Rolls", History, Roots, (input, output) => [
	den.byArm(output.picked, {
		picked: (arm) => [
			Roots.of({
				snapshot: input.snapshot,
				rules: input.rules,
				picks: output.picks,
				depth: arm.depth,
				from: g.str.any.of("0000000000000000000000000000000000000000000000000000000000000000")
			})
		],
		superseded: () => []
	})
])
export const Chunks = den.edge("Chunks", Roots, Chunk, (input, output) => [
	den.byArm(output.rolled, {
		written: () => [
			Chunk.of({
				snapshot: input.snapshot,
				rules: input.rules,
				picks: input.picks,
				depth: input.depth,
				roots: output.roots
			})
		],
		superseded: () => []
	})
])
/** A chunk with more roots after it rolls on at its cursor; the last one publishes the snapshot. */
export const NextRoots = den.edge("NextRoots", Chunk, Roots, (input, output) => [
	den.byArm(output.chunked, {
		Next: (arm) => [
			Roots.of({
				snapshot: input.snapshot,
				rules: input.rules,
				picks: input.picks,
				depth: arm.depth,
				from: arm.from
			})
		],
		Done: () => [],
		Superseded: () => []
	})
])
export const Built = den.edge("Built", Chunk, Publish, (input, output) => [
	den.byArm(output.chunked, {
		Done: () => [Publish.of({ snapshot: input.snapshot })],
		Next: () => [],
		Superseded: () => []
	})
])

/** Every twenty minutes of the analytics window, one run at a time, keyed by the rules' digest. */
export const AnalyticsRefreshRoot = den.root("AnalyticsRefresh", {
	entry: den.scheduled(
		{
			minute: den.at(0, 20, 40),
			hour: den.every,
			dayOfMonth: den.every,
			month: den.every,
			dayOfWeek: den.every
		},
		["rules"],
		refreshKeyOf
	),
	input: tick,
	start: (input) => [
		Plan.of({ at: input.at, member: input.member, epoch: input.epoch, inputs: input.inputs })
	],
	finish: {
		reads: [Plan],
		output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
		commit: den.commitsThrough(closeInserts, () => []),
=======
		commit: den.commitsThrough(closeInserts, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		...finishing
	},
	exclusive: () => den.exclusiveBy(g.str.any.of("AnalyticsRefresh"), den.wait),
	window: den.utcHours(6, 11),
	precondition: den.noPrecondition
})

export const AnalyticsRefresh = den.flow("AnalyticsRefresh", AnalyticsSnapshots, {
	writer: RefreshWriter,
	tasks: [
		Plan,
		Globals,
		Apps,
		FleetLevel,
		SubjectLevel,
		GradeStep,
		School,
		Trust,
		Course,
		Students,
		History,
		Roots,
		Chunk,
		Publish
	],
	groups: [Build],
	roots: [AnalyticsRefreshRoot],
	edges: [
		Publishes,
		Builds,
		ToApps,
		ToFleetLevel,
		ToSubjectLevels,
		ToGrades,
		ToSchools,
		ToTrust,
		ToCourses,
		StudentWalks,
		NextStudents,
		Histories,
		Rolls,
		Chunks,
		NextRoots,
		Built
	],
	resources: [],
	pauseHandles: [AnalyticsPause]
})
