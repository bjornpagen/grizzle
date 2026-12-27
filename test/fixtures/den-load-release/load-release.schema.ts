/**
 * metis's `loadRelease` (G3) as a project the den flow test (test/pg/run/den-flow.test.ts) generates and runs: one update
 * program of two strata, stratum 1 asking for the release's load in the app's `LoadRequested`, stratum 2 requesting the
 * load flow's `Release` root in the same transaction through the root's own request relation (`Release.requests`). A
 * release asked again with the same rows is an identical replay, writing nothing. Its `Load` task ends by its output's
 * `loaded` arm, Loaded or Refused (one commit program each), the release's rows committed through `rowsOf`, a load: each
 * commit is a load of one document, its rows staged by COPY.
 */
import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const ReleaseName = g.str.bytes(64)
const LoadRequested = g.relation("LoadRequested", { release: ReleaseName }, (r) => [r.release])
const ReleaseRows = g.relation(
	"ReleaseRows",
	{ release: ReleaseName, standard: g.str.bytes(64) },
	(r) => [r.release, r.standard]
)

export const Standards = g.schema("DenFlowStandards", [LoadRequested, ReleaseRows], [])

const settled = {
	error: den.never,
	awaits: () => [],
	founded: () => [],
	waits: den.untilSettled,
	retry: den.untilSettled,
	uses: []
} as const

/** The release's rows, loaded by COPY (as metis's commitRelease is): each Load commits through it. */
export const rowsOf = g.updateProgram(
	"rowsOf",
	Standards,
	g.load,
	g
		.transition(Standards)
		.params({ rows: g.tuplesOf(ReleaseRows) })
		.changes((u, p) => [u.insert(ReleaseRows, p.rows)]),
	[],
	[],
	() => []
)

/** A release's load: its standards counted where it loaded, or why it was refused (metis's carved Load, its `loaded`). */
export const Load = den.task("Load", {
	input: den.payload({ release: den.flat(ReleaseName) }),
	output: den.payload({
		loaded: den.tagged({ Loaded: { standards: g.float8 }, Refused: { refusal: g.str.any } })
	}),
	reads: () => [],
	due: () => den.dueWhenSpawned,
	commit: den.commitsThrough(rowsOf, () => [], {}),
	...settled
})

export const Release = den.root("Release", {
	entry: den.commanded(den.given),
	input: den.payload({ release: den.flat(ReleaseName) }),
	start: (input) => [Load.of({ release: input.release })],
	finish: { reads: [Load], output: den.nothing, commit: den.commitsNothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

const params = { rows: g.tuplesOf(Release.requests) } as const

/** Stratum 1: each requested release's load asked for. */
const asked = g
	.transition(Standards)
	.params(params)
	.changes((u) => [
		u.insert(LoadRequested, (r, p) => {
			const { q } = r.vars({ q: p.rows })
			return r.atom(p.rows, { key: q.key, release: q.release }).project({ release: q.release })
		})
	])

/** Stratum 2: the load flow's root requested for each release, in the same transaction. */
const requested = g
	.transition(Standards)
	.params(params)
	.changes((u, p) => [u.insert(Release.requests, p.rows)])

export const loadRelease = g.updateProgram(
	"loadRelease",
	Standards,
	g.call,
	g.sequential(asked, requested),
	[],
	[],
	() => []
)

export const StandardsLoader = g.principal(
	"standardsLoader",
	Standards,
	[],
	[],
	[rowsOf],
	[],
	[],
	[g.policy(ReleaseRows, g.allTuples)],
	[],
	[]
)
export const ReleaseAdmin = g.principal(
	"releaseAdmin",
	Standards,
	[],
	[],
	[loadRelease],
	[],
	[],
	[g.policy(LoadRequested, g.allTuples)],
	[],
	[]
)

export const LoadStandards = den.flow("LoadStandards", Standards, {
	writer: StandardsLoader,
	tasks: [Load],
	groups: [],
	roots: [Release],
	edges: [],
	resources: [],
	pauseHandles: []
})

/** The flow's one login: its writer, the loader, and the admin who asks for a release's load. */
export const loaders = g.loginRole("loaders", Standards, [StandardsLoader, ReleaseAdmin], 8, 10_000)
