/**
 * metis's LoadStandards flow (packages/standards/src/flow.ts), carved as den's fixture
 * compiler/den/test/fixtures/release-carved.desc, in the TypeScript API: the Release root, given its release, starts
 * Load, whose output is the tagged `loaded` (Loaded | Refused) and the sequence `skipped` of (label, count), committed
 * through releaseRowsOf. The app's relation, program and principal are stand-ins of the same names and shapes.
 */

import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const ReleaseLoaded = g.relation(
	"ReleaseLoaded",
	{ graph: g.str.bytes(64), release: g.str.bytes(64) },
	(r) => [r.graph, r.release]
)

export const Jobs = g.schema("Jobs", [ReleaseLoaded], [])

export const releaseRowsOf = g.updateProgram(
	"releaseRowsOf",
	Jobs,
	g.call,
	g
		.transition(Jobs)
		.params({ releaseLoadedRows: g.tuplesOf(ReleaseLoaded) })
		.changes((u, p) => [u.insert(ReleaseLoaded, p.releaseLoadedRows)]),
	[],
	[],
	() => []
)

export const StandardsLoader = g.principal("standardsLoader", Jobs, [], [], [releaseRowsOf], [], [])
export const loaderPolicies = [
	g.readPolicy(StandardsLoader, ReleaseLoaded, (r) => [r.graph, r.release], g.allTuples),
	g.insertPolicy(StandardsLoader, ReleaseLoaded, g.allTuples)
] as const
export const Worker = g.loginRole("worker", Jobs, [StandardsLoader], 10, 1000)

const release = den.payload({ release: den.flat(g.str.any) })

export const Load = den.task("Load", {
	input: release,
	output: den.payload({
		loaded: den.tagged({
			Loaded: { frameworks: g.float8, standards: g.float8, edges: g.float8, outlineRows: g.float8 },
			Refused: { refusal: g.str.any }
		}),
		skipped: den.sequenceOfTuples({ label: g.str.any, count: g.float8 })
	}),
	error: den.never,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	uses: [],
	retry: den.untilSettled,
	waits: den.untilSettled,
	due: () => den.dueWhenSpawned,
	commit: den.commitsThrough(releaseRowsOf, () => [])
})

export const Release = den.root("Release", {
	entry: den.commanded(den.by(StandardsLoader), den.given),
	input: release,
	start: (input) => [Load.of({ release: input.release })],
	finish: {
		reads: [],
		output: den.nothing,
		error: den.never,
		uses: [],
		retry: den.untilSettled,
		waits: den.untilSettled,
		commit: den.commitsNothing
	},
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

export const LoadStandards = den.flow("LoadStandards", Jobs, {
	writer: StandardsLoader,
	tasks: [Load],
	groups: [],
	roots: [Release],
	edges: [],
	resources: [],
	pauseHandles: []
})
