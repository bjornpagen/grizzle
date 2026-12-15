/**
 * analytics-installation's Timeback text capture flow (src/flows/text/flow.ts, den's `TimebackTextCapture`), ported to
 * the typed flow API: the app requests a capture of an epoch's pinned pages and pruned keys; each page is applied by its
 * route's step (names, orgs, courses, components, documents, items, activities), each route's pruned keys pruned by its
 * step, and the text an applied page names is suppressed where it names a student. Every step and the finish hold the
 * `Analytics` pause handle; captures run in the 06:00-11:00 UTC window, one an epoch. The app's relations and programs
 * are stand-ins; the handlers stay app code.
 *
 * Where v1 computed spawns in TypeScript the port moves the decision into the request, which the app's own program
 * writes: v1's start routed each pinned page by its stream (`routeOf`) and grouped pruned keys by stream; the port's
 * request carries the pages already routed (one sequence a route) and each route's pruned keys, so the start spawns by
 * projection alone. Two v1 decisions have no projection: a route's prune and an applied page's suppression were spawned
 * only when their keys were present; the port spawns them always and an empty one does nothing. Not yet expressible: a
 * suppression's read binds a relation parameter from its input's sequence (v1 `named.learners`), which a read's scalar
 * binding cannot (den's FlowRead `rows`, queued with den's lane); the port's suppressions read nothing.
 */

import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const TextRow = g.relation("TimebackTextRow", { key: g.str.bytes(255) }, (r) => [r.key])

export const AnalyticsText = g.schema("AnalyticsText", [TextRow], [])

/** A stand-in for each of the app's text programs (studentNames, orgText, ..., suppress): rows by a relation parameter. */
const textProgram = <const N extends string>(name: N) =>
	g.updateProgram(
		name,
		AnalyticsText,
		g.call,
		g
			.transition(AnalyticsText)
			.params({ rows: g.tuplesOf(TextRow) })
			.changes((u, p) => [u.insert(TextRow, p.rows)]),
		[],
		[],
		() => []
	)

export const studentNames = textProgram("studentNames")
export const orgText = textProgram("orgText")
export const courseText = textProgram("courseText")
export const componentText = textProgram("componentText")
export const cfText = textProgram("cfText")
export const activityNames = textProgram("activityNames")
export const suppress = textProgram("suppress")

export const TextWriter = g.principal(
	"textWriter",
	AnalyticsText,
	[],
	[],
	[studentNames, orgText, courseText, componentText, cfText, activityNames, suppress],
	[],
	[],
	[],
	[],
	[]
)

/** The `Analytics` pause handle every analytics step holds. */
export const AnalyticsPause = den.pauseHandle("Analytics")

/** A pinned page: its stream, its epoch, its run and page, and its body. */
const pinnedPage = {
	stream: g.str.any,
	epoch: g.int8,
	run: g.float8,
	page: g.float8,
	body: g.str.any
} as const
const pinned = den.payload({
	stream: den.flat(g.str.any),
	epoch: den.flat(g.int8),
	run: den.flat(g.float8),
	page: den.flat(g.float8),
	body: den.flat(g.str.any)
})
const pages = den.sequenceOfTuples(pinnedPage)
const keys = den.sequenceOf(g.str.any)
const pruned = den.payload({ epoch: den.flat(g.int8), keys })
const learners = den.sequenceOf(g.str.any)
const components = den.sequenceOfTuples({ course: g.str.any, component: g.str.any })
const pairs = den.sequenceOfTuples({ learner: g.str.any, course: g.str.any })

const text = {
	error: den.never,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	uses: [AnalyticsPause],
	retry: den.untilSettled,
	waits: den.untilSettled,
	due: () => den.dueWhenSpawned
} as const

export const ApplyNames = den.task("ApplyNames", {
	input: pinned,
	output: den.payload({ epoch: den.flat(g.int8), learners }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(studentNames, () => []),
=======
	commit: den.commitsThrough(studentNames, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const ApplyOrgs = den.task("ApplyOrgs", {
	input: pinned,
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(orgText, () => []),
=======
	commit: den.commitsThrough(orgText, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const ApplyCourses = den.task("ApplyCourses", {
	input: pinned,
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(courseText, () => []),
=======
	commit: den.commitsThrough(courseText, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const ApplyComponents = den.task("ApplyComponents", {
	input: pinned,
	output: den.payload({ epoch: den.flat(g.int8), components }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(componentText, () => []),
=======
	commit: den.commitsThrough(componentText, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const ApplyDocuments = den.task("ApplyDocuments", {
	input: pinned,
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(cfText, () => []),
=======
	commit: den.commitsThrough(cfText, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const ApplyItems = den.task("ApplyItems", {
	input: pinned,
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(cfText, () => []),
=======
	commit: den.commitsThrough(cfText, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const ApplyActivities = den.task("ApplyActivities", {
	input: pinned,
	output: den.payload({ epoch: den.flat(g.int8), pairs }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(activityNames, () => []),
=======
	commit: den.commitsThrough(activityNames, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const PruneNames = den.task("PruneNames", {
	input: pruned,
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(studentNames, () => []),
=======
	commit: den.commitsThrough(studentNames, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const PruneOrgs = den.task("PruneOrgs", {
	input: pruned,
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(orgText, () => []),
=======
	commit: den.commitsThrough(orgText, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const PruneCourses = den.task("PruneCourses", {
	input: pruned,
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(courseText, () => []),
=======
	commit: den.commitsThrough(courseText, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const PruneDocuments = den.task("PruneDocuments", {
	input: pruned,
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(cfText, () => []),
=======
	commit: den.commitsThrough(cfText, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const SuppressLearners = den.task("SuppressLearners", {
	input: den.payload({ epoch: den.flat(g.int8), learners }),
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(suppress, () => []),
=======
	commit: den.commitsThrough(suppress, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const SuppressComponents = den.task("SuppressComponents", {
	input: den.payload({ epoch: den.flat(g.int8), components }),
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(suppress, () => []),
=======
	commit: den.commitsThrough(suppress, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})
export const SuppressCourses = den.task("SuppressCourses", {
	input: den.payload({ epoch: den.flat(g.int8), pairs }),
	output: den.nothing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(suppress, () => []),
=======
	commit: den.commitsThrough(suppress, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...text
})

/** An applied names page's learners are suppressed where a text names them. */
export const NamesToSuppress = den.edge(
	"NamesToSuppress",
	ApplyNames,
	SuppressLearners,
	(_, output) => [SuppressLearners.of({ epoch: output.epoch, learners: output.learners })]
)
export const ComponentsToSuppress = den.edge(
	"ComponentsToSuppress",
	ApplyComponents,
	SuppressComponents,
	(_, output) => [SuppressComponents.of({ epoch: output.epoch, components: output.components })]
)
export const ActivitiesToSuppress = den.edge(
	"ActivitiesToSuppress",
	ApplyActivities,
	SuppressCourses,
	(_, output) => [SuppressCourses.of({ epoch: output.epoch, pairs: output.pairs })]
)

/** A capture of an epoch: its pages routed (one sequence a route), and each route's pruned keys. */
const requested = den.payload({
	epoch: den.flat(g.int8),
	names: pages,
	orgs: pages,
	courses: pages,
	components: pages,
	documents: pages,
	items: pages,
	activities: pages,
	prunedNames: keys,
	prunedOrgs: keys,
	prunedCourses: keys,
	prunedDocuments: keys
})

type Pages = den.ElementOf<typeof pages>

const page = (p: Pages) => ({
	stream: p.stream,
	epoch: p.epoch,
	run: p.run,
	page: p.page,
	body: p.body
})

export const TimebackTextCapture = den.root("TimebackTextCapture", {
	entry: den.commanded(den.given),
	input: requested,
	start: (input) => [
		den.each(input.names, (p) => ApplyNames.of(page(p))),
		den.each(input.orgs, (p) => ApplyOrgs.of(page(p))),
		den.each(input.courses, (p) => ApplyCourses.of(page(p))),
		den.each(input.components, (p) => ApplyComponents.of(page(p))),
		den.each(input.documents, (p) => ApplyDocuments.of(page(p))),
		den.each(input.items, (p) => ApplyItems.of(page(p))),
		den.each(input.activities, (p) => ApplyActivities.of(page(p))),
		PruneNames.of({ epoch: input.epoch, keys: input.prunedNames }),
		PruneOrgs.of({ epoch: input.epoch, keys: input.prunedOrgs }),
		PruneCourses.of({ epoch: input.epoch, keys: input.prunedCourses }),
		PruneDocuments.of({ epoch: input.epoch, keys: input.prunedDocuments })
	],
	finish: {
		reads: [],
		output: den.nothing,
		error: den.never,
		uses: [AnalyticsPause],
		retry: den.untilSettled,
		waits: den.untilSettled,
		commit: den.commitsNothing
	},
	exclusive: (key) => den.exclusiveBy(key.epoch, den.wait),
	window: den.utcHours(6, 11),
	precondition: den.noPrecondition
})

export const TimebackText = den.flow("TimebackTextCapture", AnalyticsText, {
	writer: TextWriter,
	tasks: [
		ApplyNames,
		ApplyOrgs,
		ApplyCourses,
		ApplyComponents,
		ApplyDocuments,
		ApplyItems,
		ApplyActivities,
		PruneNames,
		PruneOrgs,
		PruneCourses,
		PruneDocuments,
		SuppressLearners,
		SuppressComponents,
		SuppressCourses
	],
	groups: [],
	roots: [TimebackTextCapture],
	edges: [NamesToSuppress, ComponentsToSuppress, ActivitiesToSuppress],
	resources: [],
	pauseHandles: [AnalyticsPause]
})
