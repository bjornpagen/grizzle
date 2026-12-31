/**
 * End-to-end verification of multi-family `g.counted` and `g.sequence` membership on stock PostgreSQL 19:
 *
 * 1. `BlueprintType` in 2 `g.counted` families (`IdeaTypes` + `VersionTypes`) with `g.fold` sums and a
 *    commit-time `g.tupleConstraint` law (`VersionTotals.typeCount >= 1`) on the 2nd owner: dropping the 2nd
 *    family's advance fails immediately at COMMIT.
 * 2. `ServedTask` in 3 families: 1 `g.sequence` (`sittingTasks`) + 2 `g.counted` (`sittingIdeaTasks` +
 *    `sittingCellTasks`), each with a `g.fold` sum, exercising canonical owner lock order, sequence position
 *    refusal (`23514`) rolling back all 3 owners, and missing counted owner refusal (`23503`) rolling back all 3.
 * 3. Mutable 2-family deletes and idempotent replays — both with composite-PK groups (`BlueprintType`) and with
 *    non-PK group columns on plain `g.counted` families (`TagEntry` in `AlphaTags` + `BetaTags`), plus 2 families
 *    targeting the same owner relation on distinct columns (`Edge.fromNode` / `Edge.toNode` -> `Node`), including
 *    self-loops.
 * 4. Compile-time refusal safety across ALL families (never skipping the 2nd+ family): updating a 2nd family's
 *    group or fold column, deleting when the 2nd family is a `g.sequence`, or deleting when the 2nd family carries
 *    a non-invertible `g.Monoid.max` fold.
 * 5. Generated multi-owner batch sequences (inserts, partial/full replays, deletes) asserting EVERY owner's
 *    stored count and fold totals match a fresh SQL `COUNT(*)` / `SUM(...)` recount after every step.
 *
 * Oracle: Check.Catalogue (`sequencesOf`), Analysis.Catalogue (`appendsBefore`), Ddl.Access (`familySchemas`,
 * `familyOf`), Plan.Catalogue (`OneAppend`, `appendOf`, `removeOf`, `checkedBy`, `planAppend`), and fresh SQL
 * `COUNT(*)` / `SUM(...)` recounts over committed PostgreSQL 19 rows.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the multi-family counted/sequence test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "multi-family-counted",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["multifam.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

/**
 * Multi-family schema parameterized by unique root name so concurrent workers never collide on cluster-wide roles.
 */
const mainSchemaText = (
	root: string,
	login: string
): string => `import * as g from "@bjornpagen/grizzle/schema"

const IdeaKey = g.lockGroup("IdeaKey", { ideaId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const VersionKey = g.lockGroup("VersionKey", { versionId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const BpKey = g.lockGroup("BpKey", { ideaId: g.int8, versionId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const AlphaKey = g.lockGroup("AlphaKey", { alphaId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const BetaKey = g.lockGroup("BetaKey", { betaId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const TagKey = g.lockGroup("TagKey", { tagId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const NodeKey = g.lockGroup("NodeKey", { nodeId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const EdgeKey = g.lockGroup("EdgeKey", { edgeId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

export const Idea = g.mutable(
	IdeaKey,
	"Idea",
	{
		ideaId: g.int8,
		typeCount: g.accumulated(g.natural, g.Monoid.count),
		weightTotal: g.accumulated(g.int4, g.Monoid.sum)
	},
	(i) => [i.ideaId]
)

export const VersionTotals = g.mutable(
	VersionKey,
	"VersionTotals",
	{
		versionId: g.int8,
		typeCount: g.accumulated(g.natural, g.Monoid.count),
		weightTotal: g.accumulated(g.int4, g.Monoid.sum)
	},
	(v) => [v.versionId]
)

export const BlueprintType = g.mutable(
	BpKey,
	"BlueprintType",
	{
		ideaId: g.int8,
		versionId: g.int8,
		blueprintTypeId: g.int8,
		weight: g.int4,
		note: g.str.bytes(40)
	},
	(b) => [b.ideaId, b.versionId, b.blueprintTypeId]
)

const IdeaTypes = g.counted(
	"IdeaTypes",
	g.hidden,
	g.on(BlueprintType, (b) => [b.ideaId]),
	g.slots(Idea, (i) => i.typeCount)
)

const IdeaWeight = g.fold(
	"IdeaWeight",
	g.hidden,
	IdeaTypes,
	g.Monoid.sum,
	(b) => g.valueStep(b.weight, g.notRunning),
	(i) => i.weightTotal
)

const VersionTypes = g.counted(
	"VersionTypes",
	g.hidden,
	g.on(BlueprintType, (b) => [b.versionId]),
	g.slots(VersionTotals, (v) => v.typeCount)
)

const VersionWeight = g.fold(
	"VersionWeight",
	g.hidden,
	VersionTypes,
	g.Monoid.sum,
	(b) => g.valueStep(b.weight, g.notRunning),
	(v) => v.weightTotal
)

const VersionHasTypes = g.tupleConstraint("VersionHasTypes", g.hidden, VersionTotals, (v) =>
	g.ge(v.typeCount, 1n)
)

export const Sitting = g.relation(
	"Sitting",
	{
		sittingId: g.int8,
		taskCount: g.accumulated(g.natural, g.Monoid.count),
		scoreTotal: g.accumulated(g.int4, g.Monoid.sum)
	},
	(s) => [s.sittingId]
)

export const SittingIdea = g.relation(
	"SittingIdea",
	{
		ideaId: g.int8,
		taskCount: g.accumulated(g.natural, g.Monoid.count),
		scoreTotal: g.accumulated(g.int4, g.Monoid.sum)
	},
	(i) => [i.ideaId]
)

export const SittingCell = g.relation(
	"SittingCell",
	{
		cellId: g.int8,
		taskCount: g.accumulated(g.natural, g.Monoid.count),
		scoreTotal: g.accumulated(g.int4, g.Monoid.sum)
	},
	(c) => [c.cellId]
)

export const ServedTask = g.relation(
	"ServedTask",
	{
		sittingId: g.int8,
		seq: g.natural,
		ideaId: g.int8,
		cellId: g.int8,
		score: g.int4
	},
	(t) => [t.sittingId, t.seq]
)

const sittingTasks = g.sequence(
	"sittingTasks",
	g.hidden,
	g.on(ServedTask, (t) => [t.sittingId, t.seq]),
	g.slots(Sitting, (s) => s.taskCount),
	() => g.callerWritten
)

const sittingScore = g.fold(
	"sittingScore",
	g.hidden,
	sittingTasks,
	g.Monoid.sum,
	(t) => g.valueStep(t.score, g.notRunning),
	(s) => s.scoreTotal
)

const sittingIdeaTasks = g.counted(
	"sittingIdeaTasks",
	g.hidden,
	g.on(ServedTask, (t) => [t.ideaId]),
	g.slots(SittingIdea, (i) => i.taskCount)
)

const sittingIdeaScore = g.fold(
	"sittingIdeaScore",
	g.hidden,
	sittingIdeaTasks,
	g.Monoid.sum,
	(t) => g.valueStep(t.score, g.notRunning),
	(i) => i.scoreTotal
)

const sittingCellTasks = g.counted(
	"sittingCellTasks",
	g.hidden,
	g.on(ServedTask, (t) => [t.cellId]),
	g.slots(SittingCell, (c) => c.taskCount)
)

const sittingCellScore = g.fold(
	"sittingCellScore",
	g.hidden,
	sittingCellTasks,
	g.Monoid.sum,
	(t) => g.valueStep(t.score, g.notRunning),
	(c) => c.scoreTotal
)

export const AlphaBucket = g.mutable(
	AlphaKey,
	"AlphaBucket",
	{
		alphaId: g.int8,
		tagCount: g.accumulated(g.natural, g.Monoid.count)
	},
	(a) => [a.alphaId]
)

export const BetaBucket = g.mutable(
	BetaKey,
	"BetaBucket",
	{
		betaId: g.int8,
		tagCount: g.accumulated(g.natural, g.Monoid.count)
	},
	(b) => [b.betaId]
)

export const TagEntry = g.mutable(
	TagKey,
	"TagEntry",
	{
		tagId: g.int8,
		alphaId: g.int8,
		betaId: g.int8
	},
	(t) => [t.tagId]
)

const AlphaTags = g.counted(
	"AlphaTags",
	g.hidden,
	g.on(TagEntry, (t) => [t.alphaId]),
	g.slots(AlphaBucket, (a) => a.tagCount)
)

const BetaTags = g.counted(
	"BetaTags",
	g.hidden,
	g.on(TagEntry, (t) => [t.betaId]),
	g.slots(BetaBucket, (b) => b.tagCount)
)

export const Node = g.mutable(
	NodeKey,
	"Node",
	{
		nodeId: g.int8,
		outCount: g.accumulated(g.natural, g.Monoid.count),
		outWeight: g.accumulated(g.int4, g.Monoid.sum),
		inCount: g.accumulated(g.natural, g.Monoid.count),
		inWeight: g.accumulated(g.int4, g.Monoid.sum)
	},
	(n) => [n.nodeId]
)

export const Edge = g.mutable(
	EdgeKey,
	"Edge",
	{
		edgeId: g.int8,
		fromNode: g.int8,
		toNode: g.int8,
		weight: g.int4,
		note: g.str.bytes(40)
	},
	(e) => [e.edgeId]
)

const OutEdges = g.counted(
	"OutEdges",
	g.hidden,
	g.on(Edge, (e) => [e.fromNode]),
	g.slots(Node, (n) => n.outCount)
)

const OutWeight = g.fold(
	"OutWeight",
	g.hidden,
	OutEdges,
	g.Monoid.sum,
	(e) => g.valueStep(e.weight, g.notRunning),
	(n) => n.outWeight
)

const InEdges = g.counted(
	"InEdges",
	g.hidden,
	g.on(Edge, (e) => [e.toNode]),
	g.slots(Node, (n) => n.inCount)
)

const InWeight = g.fold(
	"InWeight",
	g.hidden,
	InEdges,
	g.Monoid.sum,
	(e) => g.valueStep(e.weight, g.notRunning),
	(n) => n.inWeight
)

export const ${root} = g.schema(
	"${root}",
	[
		Idea,
		VersionTotals,
		BlueprintType,
		Sitting,
		SittingIdea,
		SittingCell,
		ServedTask,
		AlphaBucket,
		BetaBucket,
		TagEntry,
		Node,
		Edge
	],
	[
		IdeaKey,
		VersionKey,
		BpKey,
		AlphaKey,
		BetaKey,
		TagKey,
		NodeKey,
		EdgeKey,
		IdeaTypes,
		IdeaWeight,
		VersionTypes,
		VersionWeight,
		VersionHasTypes,
		sittingTasks,
		sittingScore,
		sittingIdeaTasks,
		sittingIdeaScore,
		sittingCellTasks,
		sittingCellScore,
		AlphaTags,
		BetaTags,
		OutEdges,
		OutWeight,
		InEdges,
		InWeight
	]
)

export const saveBlueprint = g.updateProgram(
	"saveBlueprint",
	${root},
	g.call,
	g
		.transition(${root})
		.params({
			ideas: g.tuplesOf(Idea),
			versions: g.tuplesOf(VersionTotals),
			types: g.tuplesOf(BlueprintType)
		})
		.changes((u, p) => [
			u.insert(Idea, p.ideas),
			u.insert(VersionTotals, p.versions),
			u.insert(BlueprintType, p.types)
		]),
	[],
	[],
	() => []
)

export const addBlueprintTypes = g.updateProgram(
	"addBlueprintTypes",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ types: g.tuplesOf(BlueprintType) })
		.changes((u, p) => [u.insert(BlueprintType, p.types)]),
	[],
	[],
	() => []
)

export const removeBlueprintTypes = g.updateProgram(
	"removeBlueprintTypes",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ types: g.keysOf(BlueprintType) })
		.changes((u, p) => [u.delete(BlueprintType, p.types)]),
	[],
	[],
	() => []
)

export const editBlueprintNote = g.updateProgram(
	"editBlueprintNote",
	${root},
	g.call,
	g
		.transition(${root})
		.params({
			updates: g.relationParam({
				ideaId: g.int8,
				versionId: g.int8,
				blueprintTypeId: g.int8,
				note: g.str.bytes(40)
			})
		})
		.changes((u, p) => [u.update(BlueprintType, p.updates)]),
	[],
	[],
	() => []
)

export const seedSittingOwners = g.updateProgram(
	"seedSittingOwners",
	${root},
	g.call,
	g
		.transition(${root})
		.params({
			sittings: g.tuplesOf(Sitting),
			ideas: g.tuplesOf(SittingIdea),
			cells: g.tuplesOf(SittingCell)
		})
		.changes((u, p) => [
			u.insert(Sitting, p.sittings),
			u.insert(SittingIdea, p.ideas),
			u.insert(SittingCell, p.cells)
		]),
	[],
	[],
	() => []
)

export const serveTasks = g.updateProgram(
	"serveTasks",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ tasks: g.tuplesOf(ServedTask) })
		.changes((u, p) => [u.insert(ServedTask, p.tasks)]),
	[],
	[],
	() => []
)

export const seedTagBuckets = g.updateProgram(
	"seedTagBuckets",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ alphas: g.tuplesOf(AlphaBucket), betas: g.tuplesOf(BetaBucket) })
		.changes((u, p) => [u.insert(AlphaBucket, p.alphas), u.insert(BetaBucket, p.betas)]),
	[],
	[],
	() => []
)

export const addTags = g.updateProgram(
	"addTags",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ tags: g.tuplesOf(TagEntry) })
		.changes((u, p) => [u.insert(TagEntry, p.tags)]),
	[],
	[],
	() => []
)

export const removeTags = g.updateProgram(
	"removeTags",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ tags: g.keysOf(TagEntry) })
		.changes((u, p) => [u.delete(TagEntry, p.tags)]),
	[],
	[],
	() => []
)

export const seedNodes = g.updateProgram(
	"seedNodes",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ nodes: g.tuplesOf(Node) })
		.changes((u, p) => [u.insert(Node, p.nodes)]),
	[],
	[],
	() => []
)

export const addEdges = g.updateProgram(
	"addEdges",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ edges: g.tuplesOf(Edge) })
		.changes((u, p) => [u.insert(Edge, p.edges)]),
	[],
	[],
	() => []
)

export const removeEdges = g.updateProgram(
	"removeEdges",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ edges: g.keysOf(Edge) })
		.changes((u, p) => [u.delete(Edge, p.edges)]),
	[],
	[],
	() => []
)

export const editEdgeNote = g.updateProgram(
	"editEdgeNote",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ updates: g.relationParam({ edgeId: g.int8, note: g.str.bytes(40) }) })
		.changes((u, p) => [u.update(Edge, p.updates)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	${root},
	[],
	[],
	[
		saveBlueprint,
		addBlueprintTypes,
		removeBlueprintTypes,
		editBlueprintNote,
		seedSittingOwners,
		serveTasks,
		seedTagBuckets,
		addTags,
		removeTags,
		seedNodes,
		addEdges,
		removeEdges,
		editEdgeNote
	],
	[],
	[],
	[
		g.policy(Idea, g.allTuples),
		g.policy(VersionTotals, g.allTuples),
		g.policy(BlueprintType, g.allTuples),
		g.policy(Sitting, g.allTuples),
		g.policy(SittingIdea, g.allTuples),
		g.policy(SittingCell, g.allTuples),
		g.policy(ServedTask, g.allTuples),
		g.policy(AlphaBucket, g.allTuples),
		g.policy(BetaBucket, g.allTuples),
		g.policy(TagEntry, g.allTuples),
		g.policy(Node, g.allTuples),
		g.policy(Edge, g.allTuples)
	],
	[],
	[]
)

export const ${login} = g.loginRole("${login}", ${root}, [writer], 4, 10_000)
`

type BadSchemaKind =
	| "update-second-family-group"
	| "update-second-family-max-fold"
	| "delete-with-second-sequence"
	| "delete-with-second-max-fold"

const badSchemaText = (kind: BadSchemaKind): string => {
	switch (kind) {
		case "update-second-family-group":
			return `import * as g from "@bjornpagen/grizzle/schema"
const K1 = g.lockGroup("K1", { aId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const K2 = g.lockGroup("K2", { bId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const KM = g.lockGroup("KM", { mId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
export const OwnerA = g.mutable(K1, "OwnerA", { aId: g.int8, n: g.accumulated(g.natural, g.Monoid.count) }, (r) => [r.aId])
export const OwnerB = g.mutable(K2, "OwnerB", { bId: g.int8, n: g.accumulated(g.natural, g.Monoid.count) }, (r) => [r.bId])
export const Member = g.mutable(KM, "Member", { mId: g.int8, aId: g.int8, bId: g.int8 }, (r) => [r.mId])
const famA = g.counted("famA", g.hidden, g.on(Member, (m) => [m.aId]), g.slots(OwnerA, (o) => o.n))
const famB = g.counted("famB", g.hidden, g.on(Member, (m) => [m.bId]), g.slots(OwnerB, (o) => o.n))
export const MultiFamBad = g.schema("MultiFamBad", [OwnerA, OwnerB, Member], [K1, K2, KM, famA, famB])
export const seed = g.updateProgram("seed", MultiFamBad, g.call, g.transition(MultiFamBad).params({ a: g.tuplesOf(OwnerA), b: g.tuplesOf(OwnerB), m: g.tuplesOf(Member) }).changes((u, p) => [u.insert(OwnerA, p.a), u.insert(OwnerB, p.b), u.insert(Member, p.m)]), [], [], () => [])
export const badUpdate = g.updateProgram("badUpdate", MultiFamBad, g.call, g.transition(MultiFamBad).params({ rows: g.relationParam({ mId: g.int8, bId: g.int8 }) }).changes((u, p) => [u.update(Member, p.rows)]), [], [], () => [])
export const writer = g.principal("writer", MultiFamBad, [], [], [seed, badUpdate], [], [], [g.policy(OwnerA, g.allTuples), g.policy(OwnerB, g.allTuples), g.policy(Member, g.allTuples)], [], [])
export const app = g.loginRole("app", MultiFamBad, [writer], 4, 10_000)
`
		case "update-second-family-max-fold":
			return `import * as g from "@bjornpagen/grizzle/schema"
const K1 = g.lockGroup("K1", { aId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const K2 = g.lockGroup("K2", { bId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const KM = g.lockGroup("KM", { mId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
export const OwnerA = g.mutable(K1, "OwnerA", { aId: g.int8, n: g.accumulated(g.natural, g.Monoid.count) }, (r) => [r.aId])
export const OwnerB = g.mutable(K2, "OwnerB", { bId: g.int8, n: g.accumulated(g.natural, g.Monoid.count), hi: g.accumulated(g.int4, g.Monoid.max) }, (r) => [r.bId])
export const Member = g.mutable(KM, "Member", { mId: g.int8, aId: g.int8, bId: g.int8, val: g.int4 }, (r) => [r.mId])
const famA = g.counted("famA", g.hidden, g.on(Member, (m) => [m.aId]), g.slots(OwnerA, (o) => o.n))
const famB = g.counted("famB", g.hidden, g.on(Member, (m) => [m.bId]), g.slots(OwnerB, (o) => o.n))
const maxB = g.fold("maxB", g.hidden, famB, g.Monoid.max, (m) => g.valueStep(m.val, g.notRunning), (o) => o.hi)
export const MultiFamBad = g.schema("MultiFamBad", [OwnerA, OwnerB, Member], [K1, K2, KM, famA, famB, maxB])
export const seed = g.updateProgram("seed", MultiFamBad, g.call, g.transition(MultiFamBad).params({ a: g.tuplesOf(OwnerA), b: g.tuplesOf(OwnerB), m: g.tuplesOf(Member) }).changes((u, p) => [u.insert(OwnerA, p.a), u.insert(OwnerB, p.b), u.insert(Member, p.m)]), [], [], () => [])
export const badUpdate = g.updateProgram("badUpdate", MultiFamBad, g.call, g.transition(MultiFamBad).params({ rows: g.relationParam({ mId: g.int8, val: g.int4 }) }).changes((u, p) => [u.update(Member, p.rows)]), [], [], () => [])
export const writer = g.principal("writer", MultiFamBad, [], [], [seed, badUpdate], [], [], [g.policy(OwnerA, g.allTuples), g.policy(OwnerB, g.allTuples), g.policy(Member, g.allTuples)], [], [])
export const app = g.loginRole("app", MultiFamBad, [writer], 4, 10_000)
`
		case "delete-with-second-sequence":
			return `import * as g from "@bjornpagen/grizzle/schema"
const K1 = g.lockGroup("K1", { aId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const K2 = g.lockGroup("K2", { bId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const KM = g.lockGroup("KM", { mId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
export const OwnerA = g.mutable(K1, "OwnerA", { aId: g.int8, n: g.accumulated(g.natural, g.Monoid.count) }, (r) => [r.aId])
export const OwnerB = g.mutable(K2, "OwnerB", { bId: g.int8, n: g.accumulated(g.natural, g.Monoid.count) }, (r) => [r.bId])
export const Member = g.mutable(KM, "Member", { mId: g.int8, aId: g.int8, bId: g.int8, pos: g.natural }, (r) => [r.mId])
const famA = g.counted("famA", g.hidden, g.on(Member, (m) => [m.aId]), g.slots(OwnerA, (o) => o.n))
const famB = g.sequence("famB", g.hidden, g.on(Member, (m) => [m.bId, m.pos]), g.slots(OwnerB, (o) => o.n), () => g.callerWritten)
export const MultiFamBad = g.schema("MultiFamBad", [OwnerA, OwnerB, Member], [K1, K2, KM, famA, famB])
export const seed = g.updateProgram("seed", MultiFamBad, g.call, g.transition(MultiFamBad).params({ a: g.tuplesOf(OwnerA), b: g.tuplesOf(OwnerB), m: g.tuplesOf(Member) }).changes((u, p) => [u.insert(OwnerA, p.a), u.insert(OwnerB, p.b), u.insert(Member, p.m)]), [], [], () => [])
export const badDelete = g.updateProgram("badDelete", MultiFamBad, g.call, g.transition(MultiFamBad).params({ rows: g.keysOf(Member) }).changes((u, p) => [u.delete(Member, p.rows)]), [], [], () => [])
export const writer = g.principal("writer", MultiFamBad, [], [], [seed, badDelete], [], [], [g.policy(OwnerA, g.allTuples), g.policy(OwnerB, g.allTuples), g.policy(Member, g.allTuples)], [], [])
export const app = g.loginRole("app", MultiFamBad, [writer], 4, 10_000)
`
		case "delete-with-second-max-fold":
			return `import * as g from "@bjornpagen/grizzle/schema"
const K1 = g.lockGroup("K1", { aId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const K2 = g.lockGroup("K2", { bId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const KM = g.lockGroup("KM", { mId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
export const OwnerA = g.mutable(K1, "OwnerA", { aId: g.int8, n: g.accumulated(g.natural, g.Monoid.count) }, (r) => [r.aId])
export const OwnerB = g.mutable(K2, "OwnerB", { bId: g.int8, n: g.accumulated(g.natural, g.Monoid.count), hi: g.accumulated(g.int4, g.Monoid.max) }, (r) => [r.bId])
export const Member = g.mutable(KM, "Member", { mId: g.int8, aId: g.int8, bId: g.int8, val: g.int4 }, (r) => [r.mId])
const famA = g.counted("famA", g.hidden, g.on(Member, (m) => [m.aId]), g.slots(OwnerA, (o) => o.n))
const famB = g.counted("famB", g.hidden, g.on(Member, (m) => [m.bId]), g.slots(OwnerB, (o) => o.n))
const maxB = g.fold("maxB", g.hidden, famB, g.Monoid.max, (m) => g.valueStep(m.val, g.notRunning), (o) => o.hi)
export const MultiFamBad = g.schema("MultiFamBad", [OwnerA, OwnerB, Member], [K1, K2, KM, famA, famB, maxB])
export const seed = g.updateProgram("seed", MultiFamBad, g.call, g.transition(MultiFamBad).params({ a: g.tuplesOf(OwnerA), b: g.tuplesOf(OwnerB), m: g.tuplesOf(Member) }).changes((u, p) => [u.insert(OwnerA, p.a), u.insert(OwnerB, p.b), u.insert(Member, p.m)]), [], [], () => [])
export const badDelete = g.updateProgram("badDelete", MultiFamBad, g.call, g.transition(MultiFamBad).params({ rows: g.keysOf(Member) }).changes((u, p) => [u.delete(Member, p.rows)]), [], [], () => [])
export const writer = g.principal("writer", MultiFamBad, [], [], [seed, badDelete], [], [], [g.policy(OwnerA, g.allTuples), g.policy(OwnerB, g.allTuples), g.policy(Member, g.allTuples)], [], [])
export const app = g.loginRole("app", MultiFamBad, [writer], 4, 10_000)
`
	}
}

/**
 * Runner script executing an array of operations sequentially over one pooled connection to `T.<login>`,
 * printing one JSON array of `{ ok, tag, constraint, keys }` results so multi-step runs pay Node startup once.
 */
const runnerScript = (checkoutRoot: string, dir: string, login: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/multifam.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const ops = JSON.parse(rawInput)
const appLogin = T.${login}
const who = G.principal(appLogin.roles.writer, {})
const layer = G.NodeDb.layer({
	login: appLogin,
	deploymentId: "multi-family-counted",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const mapBp = (b) => ({
	ideaId: BigInt(b.ideaId),
	versionId: BigInt(b.versionId),
	blueprintTypeId: BigInt(b.blueprintTypeId),
	weight: b.weight,
	note: b.note
})

const mapTask = (t) => ({
	sittingId: BigInt(t.sittingId),
	seq: BigInt(t.seq),
	ideaId: BigInt(t.ideaId),
	cellId: BigInt(t.cellId),
	score: t.score
})

const mapEdge = (e) => ({
	edgeId: BigInt(e.edgeId),
	fromNode: BigInt(e.fromNode),
	toNode: BigInt(e.toNode),
	weight: e.weight,
	note: e.note
})

const runOne = (req) => {
	switch (req.op) {
		case "saveBlueprint":
			return G.write(
				T.saveBlueprint,
				{
					ideas: req.ideas.map((i) => ({ ideaId: BigInt(i.ideaId) })),
					versions: req.versions.map((v) => ({ versionId: BigInt(v.versionId) })),
					types: req.types.map(mapBp)
				},
				who
			)
		case "addBlueprintTypes":
			return G.write(T.addBlueprintTypes, { types: req.types.map(mapBp) }, who)
		case "removeBlueprintTypes":
			return G.write(
				T.removeBlueprintTypes,
				{
					types: req.types.map((t) => ({
						ideaId: BigInt(t.ideaId),
						versionId: BigInt(t.versionId),
						blueprintTypeId: BigInt(t.blueprintTypeId)
					}))
				},
				who
			)
		case "editBlueprintNote":
			return G.write(
				T.editBlueprintNote,
				{
					updates: req.updates.map((u) => ({
						ideaId: BigInt(u.ideaId),
						versionId: BigInt(u.versionId),
						blueprintTypeId: BigInt(u.blueprintTypeId),
						note: u.note
					}))
				},
				who
			)
		case "seedSittingOwners":
			return G.write(
				T.seedSittingOwners,
				{
					sittings: req.sittings.map((s) => ({ sittingId: BigInt(s.sittingId) })),
					ideas: req.ideas.map((i) => ({ ideaId: BigInt(i.ideaId) })),
					cells: req.cells.map((c) => ({ cellId: BigInt(c.cellId) }))
				},
				who
			)
		case "serveTasks":
			return G.write(T.serveTasks, { tasks: req.tasks.map(mapTask) }, who)
		case "seedTagBuckets":
			return G.write(
				T.seedTagBuckets,
				{
					alphas: req.alphas.map((a) => ({ alphaId: BigInt(a.alphaId) })),
					betas: req.betas.map((b) => ({ betaId: BigInt(b.betaId) }))
				},
				who
			)
		case "addTags":
			return G.write(
				T.addTags,
				{
					tags: req.tags.map((t) => ({
						tagId: BigInt(t.tagId),
						alphaId: BigInt(t.alphaId),
						betaId: BigInt(t.betaId)
					}))
				},
				who
			)
		case "removeTags":
			return G.write(
				T.removeTags,
				{ tags: req.tags.map((t) => ({ tagId: BigInt(t.tagId) })) },
				who
			)
		case "seedNodes":
			return G.write(
				T.seedNodes,
				{ nodes: req.nodes.map((n) => ({ nodeId: BigInt(n.nodeId) })) },
				who
			)
		case "addEdges":
			return G.write(T.addEdges, { edges: req.edges.map(mapEdge) }, who)
		case "removeEdges":
			return G.write(
				T.removeEdges,
				{ edges: req.edges.map((e) => ({ edgeId: BigInt(e.edgeId) })) },
				who
			)
		case "editEdgeNote":
			return G.write(
				T.editEdgeNote,
				{ updates: req.updates.map((u) => ({ edgeId: BigInt(u.edgeId), note: u.note })) },
				who
			)
		default:
			throw new Error("unknown op " + req.op)
	}
}

const normalizeKey = (k) =>
	Object.fromEntries(
		Object.entries(k).map(([name, val]) => [name, typeof val === "bigint" ? Number(val) : val])
	)

const results = await Effect.runPromise(
	Effect.forEach(ops, (req) =>
		Effect.result(runOne(req)).pipe(
			G.Deadline.within("20 seconds"),
			Effect.map((r) => {
				if (r._tag === "Success") return { ok: true }
				const e = r.failure
				const keys =
					e.violating?.tag === "Confirmed"
						? e.violating.rows.map((row) => normalizeKey(row.key))
						: []
				return { ok: false, tag: e._tag, constraint: e.constraint ?? null, keys }
			})
		)
	).pipe(Effect.provide(layer))
)
console.log(JSON.stringify(results))
`

const runCli = Effect.fn("runCli")(function* (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) {
	const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
	assert.equal(ran.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "\n")}`)
	return ran
})

/**
 * Verifies every owner table's stored count & fold accumulators equal a fresh SQL `COUNT(*)` / `SUM(...)`
 * recount over the committed member rows on PostgreSQL 19.
 */
const assertAllOwnersMatchFreshSqlRecount = Effect.fn("assertAllOwnersMatchFreshSqlRecount")(
	function* (member: PgMember, database: string, root: string, label: string) {
		const checks: ReadonlyArray<readonly [string, string]> = [
			[
				"Idea",
				`SELECT i."ideaId", i."typeCount", i."weightTotal", COUNT(b."blueprintTypeId"), COALESCE(SUM(b."weight"), 0)
FROM "${root}"."Idea" i
LEFT JOIN "${root}"."BlueprintType" b ON b."ideaId" = i."ideaId"
GROUP BY i."ideaId", i."typeCount", i."weightTotal"
HAVING i."typeCount" <> COUNT(b."blueprintTypeId") OR i."weightTotal" <> COALESCE(SUM(b."weight"), 0)`
			],
			[
				"VersionTotals",
				`SELECT v."versionId", v."typeCount", v."weightTotal", COUNT(b."blueprintTypeId"), COALESCE(SUM(b."weight"), 0)
FROM "${root}"."VersionTotals" v
LEFT JOIN "${root}"."BlueprintType" b ON b."versionId" = v."versionId"
GROUP BY v."versionId", v."typeCount", v."weightTotal"
HAVING v."typeCount" <> COUNT(b."blueprintTypeId") OR v."weightTotal" <> COALESCE(SUM(b."weight"), 0)`
			],
			[
				"Sitting",
				`SELECT s."sittingId", s."taskCount", s."scoreTotal", COUNT(t."seq"), COALESCE(SUM(t."score"), 0)
FROM "${root}"."Sitting" s
LEFT JOIN "${root}"."ServedTask" t ON t."sittingId" = s."sittingId"
GROUP BY s."sittingId", s."taskCount", s."scoreTotal"
HAVING s."taskCount" <> COUNT(t."seq") OR s."scoreTotal" <> COALESCE(SUM(t."score"), 0)`
			],
			[
				"SittingIdea",
				`SELECT i."ideaId", i."taskCount", i."scoreTotal", COUNT(t."seq"), COALESCE(SUM(t."score"), 0)
FROM "${root}"."SittingIdea" i
LEFT JOIN "${root}"."ServedTask" t ON t."ideaId" = i."ideaId"
GROUP BY i."ideaId", i."taskCount", i."scoreTotal"
HAVING i."taskCount" <> COUNT(t."seq") OR i."scoreTotal" <> COALESCE(SUM(t."score"), 0)`
			],
			[
				"SittingCell",
				`SELECT c."cellId", c."taskCount", c."scoreTotal", COUNT(t."seq"), COALESCE(SUM(t."score"), 0)
FROM "${root}"."SittingCell" c
LEFT JOIN "${root}"."ServedTask" t ON t."cellId" = c."cellId"
GROUP BY c."cellId", c."taskCount", c."scoreTotal"
HAVING c."taskCount" <> COUNT(t."seq") OR c."scoreTotal" <> COALESCE(SUM(t."score"), 0)`
			],
			[
				"AlphaBucket",
				`SELECT a."alphaId", a."tagCount", COUNT(t."tagId")
FROM "${root}"."AlphaBucket" a
LEFT JOIN "${root}"."TagEntry" t ON t."alphaId" = a."alphaId"
GROUP BY a."alphaId", a."tagCount"
HAVING a."tagCount" <> COUNT(t."tagId")`
			],
			[
				"BetaBucket",
				`SELECT b."betaId", b."tagCount", COUNT(t."tagId")
FROM "${root}"."BetaBucket" b
LEFT JOIN "${root}"."TagEntry" t ON t."betaId" = b."betaId"
GROUP BY b."betaId", b."tagCount"
HAVING b."tagCount" <> COUNT(t."tagId")`
			],
			[
				"Node.out",
				`SELECT n."nodeId", n."outCount", n."outWeight", COUNT(e."edgeId"), COALESCE(SUM(e."weight"), 0)
FROM "${root}"."Node" n
LEFT JOIN "${root}"."Edge" e ON e."fromNode" = n."nodeId"
GROUP BY n."nodeId", n."outCount", n."outWeight"
HAVING n."outCount" <> COUNT(e."edgeId") OR n."outWeight" <> COALESCE(SUM(e."weight"), 0)`
			],
			[
				"Node.in",
				`SELECT n."nodeId", n."inCount", n."inWeight", COUNT(e."edgeId"), COALESCE(SUM(e."weight"), 0)
FROM "${root}"."Node" n
LEFT JOIN "${root}"."Edge" e ON e."toNode" = n."nodeId"
GROUP BY n."nodeId", n."inCount", n."inWeight"
HAVING n."inCount" <> COUNT(e."edgeId") OR n."inWeight" <> COALESCE(SUM(e."weight"), 0)`
			]
		]
		for (const [ownerName, sql] of checks) {
			const mismatches = yield* rows(member, database, sql)
			assert.deepEqual(
				mismatches,
				[],
				`${label}: ${ownerName} accumulators diverged from fresh SQL recount: ${Arr.join(mismatches, "; ")}`
			)
		}
	}
)

const installMainSchema = Effect.fn("installMainSchema")(function* (
	checkoutRoot: string,
	member: PgMember,
	database: string,
	root: string,
	login: string
) {
	const fs = yield* FileSystem.FileSystem
	const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-multifam-" })
	yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
	yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
	yield* fs.writeFileString(`${dir}/multifam.schema.ts`, mainSchemaText(root, login))
	yield* runCli(
		checkoutRoot,
		dir,
		["migrate", "new", "grizzle.config.ts", "init"],
		member,
		database
	)
	yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
	yield* runCli(
		checkoutRoot,
		dir,
		["migrate", "grizzle.config.ts", "--lock-wait", "5"],
		member,
		database
	)
	const script = runnerScript(checkoutRoot, dir, login)
	const runOps = (ops: ReadonlyArray<unknown>) =>
		Effect.map(node(dir, script, [JSON.stringify(ops)], member, database, asSuperuser), (ran) => {
			assert.equal(ran.status, 0, `runner exited ${ran.status}: ${Arr.join(ran.lines, "\n")}`)
			return Arr.join(ran.lines, "\n")
		})
	return { dir, runOps }
})

const scenarioNames = [
	"two-counted-with-folds-and-commit-law",
	"three-families-sequence-plus-two-counted",
	"two-counted-delete-and-replay-with-non-pk-groups",
	"same-owner-two-counted-families-and-self-loop",
	"compile-time-refusals-on-second-family"
] as const

type MultiFamScenario = (typeof scenarioNames)[number]

const scenarioBox = finite<MultiFamScenario>((source) => source.draw(element(scenarioNames)))

const rootForScenario = (scenario: MultiFamScenario): readonly [string, string] => {
	switch (scenario) {
		case "two-counted-with-folds-and-commit-law":
			return ["MultiFamTwo", "multifam_two_app"]
		case "three-families-sequence-plus-two-counted":
			return ["MultiFamThree", "multifam_three_app"]
		case "two-counted-delete-and-replay-with-non-pk-groups":
			return ["MultiFamDel", "multifam_del_app"]
		case "same-owner-two-counted-families-and-self-loop":
			return ["MultiFamSame", "multifam_same_app"]
		case "compile-time-refusals-on-second-family":
			return ["MultiFamBad", "multifam_bad_app"]
	}
}

export const multiFamilyCountedAndSequenceOnPg19 = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioNames] satisfies ReadonlyArray<Reached<MultiFamScenario>>,
	check:
		({ db, checkout }, c: Case<MultiFamScenario>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db

					if (scenario === "compile-time-refusals-on-second-family") {
						const fs = yield* FileSystem.FileSystem
						const badCases: ReadonlyArray<readonly [BadSchemaKind, string]> = [
							[
								"update-second-family-group",
								"a removal or an update of a member whose value a fold reads"
							],
							[
								"update-second-family-max-fold",
								"a removal or an update of a member whose value a fold reads"
							],
							["delete-with-second-sequence", "a removal of a sequence's member"],
							[
								"delete-with-second-max-fold",
								"a removal or an update of a member whose value a fold reads"
							]
						]
						for (const [kind, expectedNeedle] of badCases) {
							const dirBad = yield* fs.makeTempDirectoryScoped({
								prefix: `grizzle-multifam-${kind}-`
							})
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dirBad}/node_modules`)
							yield* fs.writeFileString(`${dirBad}/grizzle.config.ts`, configText)
							yield* fs.writeFileString(`${dirBad}/multifam.schema.ts`, badSchemaText(kind))
							const refused = yield* grizzle(
								checkoutRoot,
								dirBad,
								["check", "grizzle.config.ts"],
								member,
								database,
								asSuperuser
							)
							const output = Arr.join(refused.lines, "\n")
							assert.ok(
								refused.status !== 0,
								`${kind} must be refused at compile time, got exit 0: ${output}`
							)
							assert.ok(
								Str.includes("GZ0090")(output) && Str.includes(expectedNeedle)(output),
								`${kind} expected GZ0090 containing "${expectedNeedle}": ${output}`
							)
						}
						const nonPkRoot = "MultiFamSumUpd"
						const dirGood = yield* fs.makeTempDirectoryScoped({
							prefix: "grizzle-multifam-sum-upd-"
						})
						yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, nonPkRoot)))
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dirGood}/node_modules`)
						yield* fs.writeFileString(`${dirGood}/grizzle.config.ts`, configText)
						yield* fs.writeFileString(
							`${dirGood}/multifam.schema.ts`,
							`import * as g from "@bjornpagen/grizzle/schema"
const K1 = g.lockGroup("K1", { aId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const K2 = g.lockGroup("K2", { bId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const KM = g.lockGroup("KM", { mId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
export const OwnerA = g.mutable(K1, "OwnerA", { aId: g.int8, n: g.accumulated(g.natural, g.Monoid.count) }, (r) => [r.aId])
export const OwnerB = g.mutable(K2, "OwnerB", { bId: g.int8, n: g.accumulated(g.natural, g.Monoid.count), s: g.accumulated(g.int4, g.Monoid.sum) }, (r) => [r.bId])
export const Member = g.mutable(KM, "Member", { mId: g.int8, aId: g.int8, bId: g.int8, val: g.int4 }, (r) => [r.mId])
const famA = g.counted("famA", g.hidden, g.on(Member, (m) => [m.aId]), g.slots(OwnerA, (o) => o.n))
const famB = g.counted("famB", g.hidden, g.on(Member, (m) => [m.bId]), g.slots(OwnerB, (o) => o.n))
const foldB = g.fold("foldB", g.hidden, famB, g.Monoid.sum, (m) => g.valueStep(m.val, g.notRunning), (o) => o.s)
const capB = g.tupleConstraint("CapB", g.hidden, OwnerB, (o) => g.le(o.s, g.int4.of(100n)))
export const ${nonPkRoot} = g.schema("${nonPkRoot}", [OwnerA, OwnerB, Member], [K1, K2, KM, famA, famB, foldB, capB])
export const seed = g.updateProgram("seed", ${nonPkRoot}, g.call, g.transition(${nonPkRoot}).params({ a: g.tuplesOf(OwnerA), b: g.tuplesOf(OwnerB), m: g.tuplesOf(Member) }).changes((u, p) => [u.insert(OwnerA, p.a), u.insert(OwnerB, p.b), u.insert(Member, p.m)]), [], [], () => [])
export const bumpVal = g.updateProgram("bumpVal", ${nonPkRoot}, g.call, g.transition(${nonPkRoot}).params({ rows: g.relationParam({ mId: g.int8, val: g.int4 }) }).changes((u, p) => [u.update(Member, p.rows)]), [], [], () => [])
export const writer = g.principal("writer", ${nonPkRoot}, [], [], [seed, bumpVal], [], [], [g.policy(OwnerA, g.allTuples), g.policy(OwnerB, g.allTuples), g.policy(Member, g.allTuples)], [], [])
export const app = g.loginRole("app", ${nonPkRoot}, [writer], 4, 10_000)
`
						)
						for (const argv of [
							["migrate", "new", "grizzle.config.ts", "init"],
							["generate", "grizzle.config.ts"],
							["migrate", "grizzle.config.ts", "--lock-wait", "5"]
						]) {
							const ran = yield* grizzle(checkoutRoot, dirGood, argv, member, database, asSuperuser)
							assert.equal(ran.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "\n")}`)
						}
						const nonPkScript = `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dirGood}/multifam.schema.g.js"
const who = G.principal(T.app.roles.writer, {})
const layer = G.NodeDb.layer({
	login: T.app,
	deploymentId: "multi-family-nonpk-upd",
	reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE },
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})
const runOne = (eff) => Effect.runPromise(Effect.result(eff).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))
const r1 = await runOne(G.write(T.seed, { a: [{ aId: 1n }], b: [{ bId: 10n }, { bId: 20n }], m: [{ mId: 100n, aId: 1n, bId: 10n, val: 30 }, { mId: 101n, aId: 1n, bId: 10n, val: 25 }, { mId: 102n, aId: 1n, bId: 20n, val: 40 }] }, who))
const r2 = await runOne(G.write(T.bumpVal, { rows: [{ mId: 100n, val: 50 }, { mId: 102n, val: 15 }] }, who))
const r3 = await runOne(G.write(T.bumpVal, { rows: [{ mId: 101n, val: 60 }] }, who))
console.log(JSON.stringify([
	r1._tag === "Success" ? { ok: true } : { ok: false, c: r1.failure.constraint ?? null },
	r2._tag === "Success" ? { ok: true } : { ok: false, c: r2.failure.constraint ?? null },
	r3._tag === "Success" ? { ok: true } : { ok: false, c: r3.failure.constraint ?? null }
]))
`
						const ranNonPk = yield* node(dirGood, nonPkScript, [], member, database, asSuperuser)
						assert.equal(ranNonPk.status, 0, Arr.join(ranNonPk.lines, "\n"))
						const nonPkOut = Arr.join(ranNonPk.lines, "\n")
						assert.ok(
							Str.includes(
								'[{"ok":true},{"ok":true},{"ok":false,"c":"constraint MultiFamSumUpd.CapB"}]'
							)(nonPkOut),
							`non-PK group fold update + CapB refusal: ${nonPkOut}`
						)
						assert.deepEqual(
							yield* rows(
								member,
								database,
								`SELECT "aId", n FROM "${nonPkRoot}"."OwnerA" ORDER BY "aId"`
							),
							["1|3"]
						)
						assert.deepEqual(
							yield* rows(
								member,
								database,
								`SELECT "bId", n, s FROM "${nonPkRoot}"."OwnerB" ORDER BY "bId"`
							),
							["10|2|75", "20|1|15"]
						)
						return
					}

					const [root, login] = rootForScenario(scenario)
					const { runOps } = yield* installMainSchema(checkoutRoot, member, database, root, login)

					switch (scenario) {
						case "two-counted-with-folds-and-commit-law": {
							const out = yield* runOps([
								{
									op: "saveBlueprint",
									ideas: [{ ideaId: 1 }, { ideaId: 2 }],
									versions: [{ versionId: 10 }, { versionId: 20 }],
									types: [
										{ ideaId: 1, versionId: 10, blueprintTypeId: 1, weight: 40, note: "a" },
										{ ideaId: 2, versionId: 10, blueprintTypeId: 2, weight: 60, note: "b" },
										{ ideaId: 1, versionId: 20, blueprintTypeId: 3, weight: 100, note: "c" }
									]
								},
								{
									op: "saveBlueprint",
									ideas: [],
									versions: [{ versionId: 30 }],
									types: []
								},
								{
									op: "addBlueprintTypes",
									types: [
										{ ideaId: 1, versionId: 10, blueprintTypeId: 1, weight: 40, note: "a" },
										{ ideaId: 2, versionId: 20, blueprintTypeId: 4, weight: 25, note: "d" }
									]
								},
								{
									op: "editBlueprintNote",
									updates: [{ ideaId: 1, versionId: 10, blueprintTypeId: 1, note: "a2" }]
								}
							])
							assert.ok(
								Str.includes('"ok":true')(out) &&
									Str.includes(`constraint ${root}.VersionHasTypes`)(out),
								`expected commit law pass + refusal: ${out}`
							)
							const ideaRows = yield* rows(
								member,
								database,
								`SELECT "ideaId", "typeCount", "weightTotal" FROM "${root}"."Idea" ORDER BY "ideaId"`
							)
							assert.deepEqual(ideaRows, ["1|2|140", "2|2|85"])
							const versionRows = yield* rows(
								member,
								database,
								`SELECT "versionId", "typeCount", "weightTotal" FROM "${root}"."VersionTotals" ORDER BY "versionId"`
							)
							assert.deepEqual(versionRows, ["10|2|100", "20|2|125"])
							yield* assertAllOwnersMatchFreshSqlRecount(member, database, root, scenario)
							return
						}

						case "three-families-sequence-plus-two-counted": {
							const out = yield* runOps([
								{
									op: "seedSittingOwners",
									sittings: [{ sittingId: 1 }, { sittingId: 2 }],
									ideas: [{ ideaId: 100 }, { ideaId: 200 }],
									cells: [{ cellId: 1000 }, { cellId: 2000 }]
								},
								{
									op: "serveTasks",
									tasks: [
										{ sittingId: 1, seq: 0, ideaId: 100, cellId: 1000, score: 10 },
										{ sittingId: 1, seq: 1, ideaId: 200, cellId: 1000, score: 15 },
										{ sittingId: 2, seq: 0, ideaId: 100, cellId: 2000, score: 30 }
									]
								},
								{
									op: "serveTasks",
									tasks: [
										{ sittingId: 1, seq: 0, ideaId: 100, cellId: 1000, score: 10 },
										{ sittingId: 1, seq: 2, ideaId: 100, cellId: 2000, score: 25 },
										{ sittingId: 2, seq: 1, ideaId: 200, cellId: 1000, score: 5 }
									]
								},
								{
									op: "serveTasks",
									tasks: [{ sittingId: 1, seq: 5, ideaId: 200, cellId: 2000, score: 99 }]
								},
								{
									op: "serveTasks",
									tasks: [{ sittingId: 1, seq: 3, ideaId: 200, cellId: 9999, score: 99 }]
								}
							])
							assert.ok(
								Str.includes(`constraint ${root}.sittingTasks`)(out) &&
									Str.includes(`constraint ${root}.sittingCellTasks`)(out),
								`expected sequence + counted FK refusals: ${out}`
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "sittingId", "taskCount", "scoreTotal" FROM "${root}"."Sitting" ORDER BY "sittingId"`
								),
								["1|3|50", "2|2|35"]
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "ideaId", "taskCount", "scoreTotal" FROM "${root}"."SittingIdea" ORDER BY "ideaId"`
								),
								["100|3|65", "200|2|20"]
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "cellId", "taskCount", "scoreTotal" FROM "${root}"."SittingCell" ORDER BY "cellId"`
								),
								["1000|3|30", "2000|2|55"]
							)
							yield* assertAllOwnersMatchFreshSqlRecount(member, database, root, scenario)
							return
						}

						case "two-counted-delete-and-replay-with-non-pk-groups": {
							const out = yield* runOps([
								{
									op: "saveBlueprint",
									ideas: [{ ideaId: 1 }, { ideaId: 2 }],
									versions: [{ versionId: 10 }, { versionId: 20 }],
									types: [
										{ ideaId: 1, versionId: 10, blueprintTypeId: 1, weight: 10, note: "a" },
										{ ideaId: 2, versionId: 10, blueprintTypeId: 2, weight: 20, note: "b" },
										{ ideaId: 1, versionId: 20, blueprintTypeId: 3, weight: 35, note: "c" }
									]
								},
								{
									op: "removeBlueprintTypes",
									types: [{ ideaId: 2, versionId: 10, blueprintTypeId: 2 }]
								},
								{
									op: "removeBlueprintTypes",
									types: [{ ideaId: 1, versionId: 20, blueprintTypeId: 3 }]
								},
								{
									op: "seedTagBuckets",
									alphas: [{ alphaId: 1 }, { alphaId: 2 }],
									betas: [{ betaId: 10 }, { betaId: 20 }]
								},
								{
									op: "addTags",
									tags: [
										{ tagId: 1, alphaId: 1, betaId: 10 },
										{ tagId: 2, alphaId: 1, betaId: 20 },
										{ tagId: 3, alphaId: 2, betaId: 10 },
										{ tagId: 4, alphaId: 2, betaId: 20 }
									]
								},
								{
									op: "addTags",
									tags: [
										{ tagId: 2, alphaId: 1, betaId: 20 },
										{ tagId: 5, alphaId: 1, betaId: 10 }
									]
								},
								{
									op: "removeTags",
									tags: [{ tagId: 1 }, { tagId: 4 }]
								}
							])
							assert.ok(
								Str.includes(`constraint ${root}.VersionHasTypes`)(out),
								`expected commit law refusal on deleting last type of Version 20: ${out}`
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "ideaId", "typeCount", "weightTotal" FROM "${root}"."Idea" ORDER BY "ideaId"`
								),
								["1|2|45", "2|0|0"]
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "versionId", "typeCount", "weightTotal" FROM "${root}"."VersionTotals" ORDER BY "versionId"`
								),
								["10|1|10", "20|1|35"]
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "alphaId", "tagCount" FROM "${root}"."AlphaBucket" ORDER BY "alphaId"`
								),
								["1|2", "2|1"]
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "betaId", "tagCount" FROM "${root}"."BetaBucket" ORDER BY "betaId"`
								),
								["10|2", "20|1"]
							)
							yield* assertAllOwnersMatchFreshSqlRecount(member, database, root, scenario)
							return
						}

						case "same-owner-two-counted-families-and-self-loop": {
							const out = yield* runOps([
								{
									op: "seedNodes",
									nodes: [{ nodeId: 1 }, { nodeId: 2 }, { nodeId: 3 }]
								},
								{
									op: "addEdges",
									edges: [
										{ edgeId: 1, fromNode: 1, toNode: 2, weight: 10, note: "e1" },
										{ edgeId: 2, fromNode: 2, toNode: 1, weight: 7, note: "e2" },
										{ edgeId: 3, fromNode: 1, toNode: 1, weight: 5, note: "self" },
										{ edgeId: 4, fromNode: 2, toNode: 3, weight: 13, note: "e4" }
									]
								},
								{
									op: "addEdges",
									edges: [
										{ edgeId: 3, fromNode: 1, toNode: 1, weight: 5, note: "self" },
										{ edgeId: 5, fromNode: 3, toNode: 1, weight: 4, note: "e5" }
									]
								},
								{
									op: "editEdgeNote",
									updates: [{ edgeId: 3, note: "self-updated" }]
								},
								{
									op: "removeEdges",
									edges: [{ edgeId: 2 }, { edgeId: 3 }]
								}
							])
							assert.ok(
								!Str.includes('"ok":false')(out),
								`all same-owner multi-family ops must commit: ${out}`
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "nodeId", "outCount", "outWeight", "inCount", "inWeight" FROM "${root}"."Node" ORDER BY "nodeId"`
								),
								["1|1|10|1|4", "2|1|13|1|10", "3|1|4|1|13"]
							)
							yield* assertAllOwnersMatchFreshSqlRecount(member, database, root, scenario)
							return
						}
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "Multi-family counted & sequence membership advances/reverses ALL F owners, enforces commit-time laws and sequence/FK rollbacks across all owners, and refuses unsafe updates/deletes on any family on PostgreSQL 19"
	},
	box: "(scenario: 5 PG19 multi-family counted & sequence scenarios)",
	kept: [],
	kills: []
})

const batchTopologies = ["two-counted", "three-seq-counted", "same-owner-edges"] as const
type BatchTopology = (typeof batchTopologies)[number]

interface BatchProfile {
	readonly topology: BatchTopology
	readonly variant: number
}

const batchProfileBox = finite<BatchProfile>((source) => ({
	topology: source.draw(element(batchTopologies)),
	variant: source.draw(int(0, 1))
}))

/**
 * Deterministic multi-owner batch sequence derived from `(topology, variant)` so each case executes a multi-step
 * workload of inserts, overlapping replays, and deletions across 3 owners per family and checks fresh SQL recounts.
 */
const buildOpsForProfile = (profile: BatchProfile): ReadonlyArray<unknown> => {
	const shift = profile.variant
	switch (profile.topology) {
		case "two-counted": {
			const batchA = Array.from({ length: 6 }, (_, i) => ({
				tagId: i + 1,
				alphaId: ((i + shift) % 3) + 1,
				betaId: ((i * 2 + shift) % 3) + 1
			}))
			const batchB = Array.from({ length: 4 }, (_, i) => ({
				tagId: i + 7,
				alphaId: ((i * 2 + 1 + shift) % 3) + 1,
				betaId: ((i + 2 + shift) % 3) + 1
			}))
			const replaySubset = Arr.filter(batchA, (t) => t.tagId % 2 === shift)
			const deleteKeys = Arr.map(
				Arr.filter([...batchA, ...batchB], (t) => t.tagId % 3 === shift),
				(t) => ({ tagId: t.tagId })
			)
			return [
				{
					op: "seedTagBuckets",
					alphas: [{ alphaId: 1 }, { alphaId: 2 }, { alphaId: 3 }],
					betas: [{ betaId: 1 }, { betaId: 2 }, { betaId: 3 }]
				},
				{ op: "addTags", tags: batchA },
				{ op: "addTags", tags: [...replaySubset, ...batchB] },
				{ op: "removeTags", tags: deleteKeys }
			]
		}
		case "three-seq-counted": {
			const rawTasks = Array.from({ length: 9 }, (_, i) => ({
				sittingId: ((i + shift) % 3) + 1,
				ideaId: ((i * 2 + shift) % 3) + 1,
				cellId: ((i + 1 + shift) % 3) + 1,
				score: ((i * 7 + 3 + shift * 5) % 19) + 1
			}))
			const nextSeq = new Map<number, number>()
			const positioned = Arr.map(rawTasks, (t) => {
				const seq = nextSeq.get(t.sittingId) ?? 0
				nextSeq.set(t.sittingId, seq + 1)
				return {
					sittingId: t.sittingId,
					seq,
					ideaId: t.ideaId,
					cellId: t.cellId,
					score: t.score
				}
			})
			const first = Arr.take(positioned, 4)
			const second = Arr.drop(positioned, 4)
			const replay = Arr.take(first, 2)
			return [
				{
					op: "seedSittingOwners",
					sittings: [{ sittingId: 1 }, { sittingId: 2 }, { sittingId: 3 }],
					ideas: [{ ideaId: 1 }, { ideaId: 2 }, { ideaId: 3 }],
					cells: [{ cellId: 1 }, { cellId: 2 }, { cellId: 3 }]
				},
				{ op: "serveTasks", tasks: first },
				{ op: "serveTasks", tasks: [...replay, ...second] }
			]
		}
		case "same-owner-edges": {
			const batchA = Array.from({ length: 6 }, (_, i) => ({
				edgeId: i + 1,
				fromNode: ((i + shift) % 3) + 1,
				toNode: ((i * 2 + shift) % 3) + 1,
				weight: ((i * 5 + 4 + shift * 3) % 17) + 1,
				note: `e-${i + 1}`
			}))
			const batchB = Array.from({ length: 3 }, (_, i) => ({
				edgeId: i + 7,
				fromNode: ((i + 1) % 3) + 1,
				toNode: ((i + 1) % 3) + 1,
				weight: 6 + i * 2 + shift,
				note: `self-${i + 7}`
			}))
			const replay = Arr.take(batchA, 3)
			const deletes = Arr.map(
				Arr.filter([...batchA, ...batchB], (e) => e.edgeId % 2 === shift),
				(e) => ({ edgeId: e.edgeId })
			)
			return [
				{ op: "seedNodes", nodes: [{ nodeId: 1 }, { nodeId: 2 }, { nodeId: 3 }] },
				{ op: "addEdges", edges: batchA },
				{ op: "addEdges", edges: [...replay, ...batchB] },
				{ op: "removeEdges", edges: deletes }
			]
		}
	}
}

export const multiFamilyGeneratedBatchesMatchFreshSqlRecount = property.exhaust(batchProfileBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...batchTopologies] satisfies ReadonlyArray<Reached<BatchTopology>>,
	check:
		({ db, checkout }, c: Case<BatchTopology>) =>
		(profile) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(profile.topology)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const rootTag =
						profile.topology === "two-counted"
							? `MultiFamB2V${profile.variant}`
							: profile.topology === "three-seq-counted"
								? `MultiFamB3V${profile.variant}`
								: `MultiFamBEV${profile.variant}`
					const login = Str.toLowerCase(rootTag)
					const { runOps } = yield* installMainSchema(
						checkoutRoot,
						member,
						database,
						rootTag,
						login
					)
					const ops = buildOpsForProfile(profile)
					const out = yield* runOps(ops)
					assert.ok(
						!Str.includes('"ok":false')(out),
						`multi-owner batch (${profile.topology}, v${profile.variant}) failed: ${out}`
					)
					yield* assertAllOwnersMatchFreshSqlRecount(
						member,
						database,
						rootTag,
						`${profile.topology}/v${profile.variant}`
					)
				})
			),
	oracle: {
		kind: "specification",
		name: "Every owner's stored count and fold accumulators equal a fresh SQL COUNT(*)/SUM(...) recount across multi-owner inserts, replays, and deletes on PostgreSQL 19"
	},
	box: "(topology: 3 multi-family shapes) x (variant: 0..1)",
	kept: [],
	kills: []
})
