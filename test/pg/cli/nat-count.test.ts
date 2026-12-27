/**
 * End-to-end live PostgreSQL 19 verification of `r.count()` returning `g.natural` (`TyNatural`) by construction while
 * preserving 100% recheck & migration compatibility with existing immutable committed v5 snapshots holding legacy
 * `"count"` (`TyInt8`) unioned with `g.int8.of(0n)`:
 *
 * 1. `natCountLivePartRangeAndUnions` (root `NatCount`):
 *    - `r.count()` typed as `g.natural` directly in unkeyed queries, keyed queries, derived relations (`PartRange`
 *      computing `first: g.add(g.sub(through, size), 1n)` and `last: through` with tuple constraint `g.le(t.size, t.last)`),
 *      sum arms (`PartQuestionsInt8` `{ first: g.int8, last: g.natural }` with ZERO casts and ZERO `g.cond`; and
 *      `PartQuestionsIntegral` `{ first: g.integral, last: g.natural }` with ZERO `g.cond` and ZERO cast on `last`),
 *      and 2-rule union queries with `g.natural.of(0n)` (`feedbackQuestionOf` shape).
 *    - Verifies `grizzle generate`, `grizzle migrate new`, `grizzle migrate`, snapshot wire arm `"countNatural"`,
 *      generated `natural` wire codecs, and live PG19 execution across empty tables, populated multi-part ranges
 *      (including memberless parts), and 0-count vs non-zero union rows.
 *
 * 2. `legacyV5SnapshotWithInt8CountRechecksAndMigratesCleanly` (root `NatCountLeg`):
 *    - Drafts a genuine v5 `1_init/snapshot.json` + SQL directly through `grizzle-compile` whose `feedbackQuestionOf`
 *      query has Rule 1 projecting legacy `{"kind":"count"}` (`TyInt8`) unioned with Rule 2 projecting `g.int8.of(0n)`
 *      (exact live prod `Qti` `feedbackQuestionOf` shape) plus a derived relation `LegacyDocCount` projecting legacy
 *      `{"kind":"count"}` typed `int8`.
 *    - Applies `1_init` to live PG19 and seeds rows with both 0 and >0 live feedbacks.
 *    - Evolves the schema to generation 2 using TypeScript `r.count()` (`"countNatural"`) unioned with
 *      `g.natural.of(0n)`, plus `LegacyDocCount` at `natural`.
 *    - Runs `grizzle migrate new` (exercising `Compile.Pipeline.recheck` on the committed legacy v5 snapshot!),
 *      verifies zero `SnapshotUnreadable` or union type mismatch errors, applies generation 2 to live PG19, and
 *      verifies all seeded rows survive and decode cleanly through the generated generation-2 client.
 *
 * Oracle: Logical.Rel (`CountTy`, `CountRows`), Desc.Spec (`headCountA`, `headCountNaturalA`), Check.Program /
 * Check.Catalogue, Compile.Pipeline (`recheck`), and live PostgreSQL 19 execution.
 */

import { type Installed, requestLine } from "@bjornpagen/grizzle-engine/protocol"
import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import { exchange } from "#cli/engine.ts"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"
import { ResidentEngine, withResidentEngine } from "#test/support/engine.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the natural-count test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "nat-count",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const configText = (schemaFile: string) => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["${schemaFile}"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const scenario1Root = "NatCount"

const scenario1Schema = (): string => `import * as g from "@bjornpagen/grizzle/schema"

export const TestPart = g.relation(
	"TestPart",
	{ pkg: g.str.bytes(32), path: g.str.bytes(64), start: g.natural },
	(p) => [p.pkg, p.path, p.start]
)

export const TestMember = g.relation(
	"TestMember",
	{ pkg: g.str.bytes(32), path: g.str.bytes(64), part: g.natural, item: g.natural },
	(m) => [m.pkg, m.path, m.part, m.item]
)

export const FeedbackQuestion = g.relation(
	"FeedbackQuestion",
	{ identifier: g.str.bytes(32), ordinal: g.natural, questionId: g.str.bytes(32) },
	(f) => [f.identifier, f.ordinal]
)

export const LiveQuestionFeedback = g.relation(
	"LiveQuestionFeedback",
	{ identifier: g.str.bytes(32), ordinal: g.natural, questionId: g.str.bytes(32) },
	(f) => [f.identifier, f.ordinal]
)

export const PartQuestionsKind = g.unorderedEnumeration("PartQuestionsKind", ["memberless", "placed"])

export const PartQuestionsInt8 = g.sum(
	"PartQuestionsInt8",
	PartQuestionsKind,
	{
		memberless: {},
		placed: { first: g.int8, last: g.natural }
	},
	{ memberless: g.noCheck, placed: g.noCheck }
)

export const PartQuestionsIntegral = g.sum(
	"PartQuestionsIntegral",
	PartQuestionsKind,
	{
		memberless: {},
		placed: { first: g.integral, last: g.natural }
	},
	{ memberless: g.noCheck, placed: g.noCheck }
)

export const Base = g.schema(
	"NatCountBase",
	[TestPart, TestMember, FeedbackQuestion, LiveQuestionFeedback],
	[]
)

export const throughCounts = g.query("throughCounts", Base).rule((r) => {
	const { tp, tm } = r.vars({ tp: TestPart, tm: TestMember })
	return r
		.atom(TestPart, { pkg: tp.pkg, path: tp.path, start: tp.start })
		.atom(TestMember, { pkg: tp.pkg, path: tp.path, part: tm.part, item: tm.item })
		.select(g.le(tm.part, tp.start))
		.project({ pkg: tp.pkg, path: tp.path, part: tp.start, through: r.count() })
})

export const partSizes = g.query("partSizes", Base).rule((r) => {
	const { tm } = r.vars({ tm: TestMember })
	return r
		.atom(TestMember, { pkg: tm.pkg, path: tm.path, part: tm.part, item: tm.item })
		.project({ pkg: tm.pkg, path: tm.path, part: tm.part, size: r.count() })
})

export const PartRange = g.derivedRelation("PartRange", (r) => {
	const { rt, rs } = r.vars({ rt: throughCounts.bind({}), rs: partSizes.bind({}) })
	return r
		.atom(throughCounts.bind({}), { pkg: rt.pkg, path: rt.path, part: rt.part, through: rt.through })
		.atom(partSizes.bind({}), { pkg: rt.pkg, path: rt.path, part: rt.part, size: rs.size })
		.project({
			first: g.add(g.sub(rt.through, rs.size), 1n),
			last: rt.through,
			pkg: rt.pkg,
			path: rt.path,
			part: rt.part,
			size: rs.size
		})
})

export const ${scenario1Root} = g.layer(
	"${scenario1Root}",
	[Base],
	[PartRange],
	[g.tupleConstraint("PartRange_size_le_last", g.hidden, PartRange, (t) => g.le(t.size, t.last))]
)

export const placementsInt8 = g
	.query("placementsInt8", ${scenario1Root})
	.params({ pkg: g.str.bytes(32), path: g.str.bytes(64) })
	.rule((r, p) => {
		const { tp, pr } = r.vars({ tp: TestPart, pr: PartRange })
		return r
			.atom(TestPart, { pkg: p.pkg, path: p.path, start: tp.start })
			.atom(PartRange, { pkg: p.pkg, path: p.path, part: tp.start, first: pr.first, last: pr.last })
			.project({
				part: tp.start,
				questions: PartQuestionsInt8.make.placed({ first: pr.first, last: pr.last })
			})
	})
	.rule((r, p) => {
		const { tp } = r.vars({ tp: TestPart })
		return r
			.atom(TestPart, { pkg: p.pkg, path: p.path, start: tp.start })
			.select(r.antijoin(PartRange, { pkg: p.pkg, path: p.path, part: tp.start }))
			.project({
				part: tp.start,
				questions: PartQuestionsInt8.make.memberless({})
			})
	})

export const placementsIntegral = g
	.query("placementsIntegral", ${scenario1Root})
	.params({ pkg: g.str.bytes(32), path: g.str.bytes(64) })
	.rule((r, p) => {
		const { tp, pr } = r.vars({ tp: TestPart, pr: PartRange })
		return r
			.atom(TestPart, { pkg: p.pkg, path: p.path, start: tp.start })
			.atom(PartRange, { pkg: p.pkg, path: p.path, part: tp.start, first: pr.first, last: pr.last })
			.project({
				part: tp.start,
				questions: PartQuestionsIntegral.make.placed({
					first: g.cast(g.integral, pr.first),
					last: pr.last
				})
			})
	})
	.rule((r, p) => {
		const { tp } = r.vars({ tp: TestPart })
		return r
			.atom(TestPart, { pkg: p.pkg, path: p.path, start: tp.start })
			.select(r.antijoin(PartRange, { pkg: p.pkg, path: p.path, part: tp.start }))
			.project({
				part: tp.start,
				questions: PartQuestionsIntegral.make.memberless({})
			})
	})

export const feedbackQuestionOf = g
	.query("feedbackQuestionOf", ${scenario1Root})
	.params({ identifier: g.str.bytes(32), ordinal: g.natural })
	.rule((r, p) => {
		const { q, l } = r.vars({ q: FeedbackQuestion, l: LiveQuestionFeedback })
		return r
			.atom(FeedbackQuestion, { identifier: p.identifier, ordinal: p.ordinal, questionId: q.questionId })
			.atom(LiveQuestionFeedback, { identifier: l.identifier, ordinal: l.ordinal, questionId: q.questionId })
			.project({ live: r.count(), questionId: q.questionId })
	})
	.rule((r, p) => {
		const { q } = r.vars({ q: FeedbackQuestion })
		return r
			.atom(FeedbackQuestion, { identifier: p.identifier, ordinal: p.ordinal, questionId: q.questionId })
			.select(r.antijoin(LiveQuestionFeedback, { questionId: q.questionId }))
			.project({ live: g.natural.of(0n), questionId: q.questionId })
	})

export const totalMembers = g
	.query("totalMembers", ${scenario1Root})
	.scans(TestMember)
	.rule((r) => {
		const { tm } = r.vars({ tm: TestMember })
		return r
			.atom(TestMember, { pkg: tm.pkg, path: tm.path, part: tm.part, item: tm.item })
			.project({ total: r.count() })
	})

export const writeFixtures = g.updateProgram(
	"writeFixtures",
	${scenario1Root},
	g.call,
	g
		.transition(${scenario1Root})
		.params({
			parts: g.tuplesOf(TestPart),
			members: g.tuplesOf(TestMember),
			questions: g.tuplesOf(FeedbackQuestion),
			feedbacks: g.tuplesOf(LiveQuestionFeedback)
		})
		.changes((u, p) => [
			u.insert(TestPart, p.parts),
			u.insert(TestMember, p.members),
			u.insert(FeedbackQuestion, p.questions),
			u.insert(LiveQuestionFeedback, p.feedbacks)
		]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	${scenario1Root},
	[],
	[placementsInt8, placementsIntegral, feedbackQuestionOf, totalMembers],
	[writeFixtures],
	[],
	[],
	[
		g.policy(TestPart, g.allTuples),
		g.policy(TestMember, g.allTuples),
		g.policy(FeedbackQuestion, g.allTuples),
		g.policy(LiveQuestionFeedback, g.allTuples)
	],
	[],
	[Base]
)

export const natcount_app = g.loginRole("natcount_app", ${scenario1Root}, [writer], 4, 10_000)
`

const scenario1Client = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./natcount.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.natcount_app, deploymentId: "natcount-live", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const p = G.principal(T.natcount_app.roles.writer, {})`,
		`const run = (eff) => Effect.runPromise(eff.pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))`,
		`const emptyTotal = await run(G.read(T.totalMembers, {}, p))`,
		`await run(G.write(T.writeFixtures, {`,
		`	parts: [`,
		`		{ pkg: "pkg1", path: "test.xml", start: 0n },`,
		`		{ pkg: "pkg1", path: "test.xml", start: 1n },`,
		`		{ pkg: "pkg1", path: "test.xml", start: 2n }`,
		`	],`,
		`	members: [`,
		`		{ pkg: "pkg1", path: "test.xml", part: 0n, item: 1n },`,
		`		{ pkg: "pkg1", path: "test.xml", part: 0n, item: 2n },`,
		`		{ pkg: "pkg1", path: "test.xml", part: 0n, item: 3n },`,
		`		{ pkg: "pkg1", path: "test.xml", part: 2n, item: 1n },`,
		`		{ pkg: "pkg1", path: "test.xml", part: 2n, item: 2n }`,
		`	],`,
		`	questions: [`,
		`		{ identifier: "f1", ordinal: 0n, questionId: "q1" },`,
		`		{ identifier: "f2", ordinal: 0n, questionId: "q2" }`,
		`	],`,
		`	feedbacks: [`,
		`		{ identifier: "f1", ordinal: 0n, questionId: "q1" },`,
		`		{ identifier: "f1", ordinal: 1n, questionId: "q1" }`,
		`	]`,
		`}, p))`,
		`const fullTotal = await run(G.read(T.totalMembers, {}, p))`,
		`const placedInt8 = await run(G.read(T.placementsInt8, { pkg: "pkg1", path: "test.xml" }, p))`,
		`const placedIntegral = await run(G.read(T.placementsIntegral, { pkg: "pkg1", path: "test.xml" }, p))`,
		`const fb1 = await run(G.read(T.feedbackQuestionOf, { identifier: "f1", ordinal: 0n }, p))`,
		`const fb2 = await run(G.read(T.feedbackQuestionOf, { identifier: "f2", ordinal: 0n }, p))`,
		`const ser = (v) => JSON.stringify(v, (_k, x) => typeof x === "bigint" ? x.toString() + "n" : x)`,
		`console.log(ser({ emptyTotal, fullTotal, placedInt8, placedIntegral, fb1, fb2 }))`
	],
	"\n"
)

const runScenario1 = (checkoutRoot: string, pg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-natcount-1-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const schemaFile = "natcount.schema.ts"

			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(grizzle(checkoutRoot, dir, argv, pg, database, asSuperuser), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})

			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(schemaFile))
			yield* fs.writeFileString(`${dir}/${schemaFile}`, scenario1Schema())
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const generatedJs = yield* fs.readFileString(`${dir}/natcount.schema.g.js`)
			assert.ok(
				Str.includes("R.wire.natural")(generatedJs),
				"generated JS decodes natural count columns via R.wire.natural"
			)

			const snapText = yield* fs.readFileString(
				`${dir}/migrations/${scenario1Root}/1_init/snapshot.json`
			)
			assert.ok(
				Str.includes('"head":{"kind":"countNatural"}')(snapText),
				"v5 snapshot records r.count() with wire arm countNatural"
			)
			assert.ok(
				!Str.includes('"head":{"kind":"count"}')(snapText),
				"fresh schema emits no legacy int8 count arm"
			)

			const ran = yield* node(dir, scenario1Client, [], pg, database, asSuperuser)
			assert.equal(ran.status, 0, `natcount client: ${Arr.join(ran.lines, "; ")}`)
			const lastLine = Option.getOrElse(Arr.last(ran.lines), () =>
				assert.fail("natcount client printed no output")
			)
			assert.equal(
				lastLine,
				'{"emptyTotal":[{"total":"0n"}],"fullTotal":[{"total":"5n"}],"placedInt8":[{"part":"0n","questions":{"tag":"placed","first":"1n","last":"3n"}},{"part":"1n","questions":{"tag":"memberless"}},{"part":"2n","questions":{"tag":"placed","first":"4n","last":"5n"}}],"placedIntegral":[{"part":"0n","questions":{"tag":"placed","first":"1n","last":"3n"}},{"part":"1n","questions":{"tag":"memberless"}},{"part":"2n","questions":{"tag":"placed","first":"4n","last":"5n"}}],"fb1":[{"live":"2n","questionId":"q1"}],"fb2":[{"live":"0n","questionId":"q2"}]}',
				"all natural counts, PartRange placements (zero-cast int8 and integral arms), and unioned zero arm match PG19 results"
			)
		})
	)

const scenario2Root = "NatCountLeg"

/** Rewrite a freshly described `SemanticDesc` so `r.count()` becomes legacy `"count"` (`TyInt8`) + `g.int8.of(0n)`. */
const toLegacyInt8CountDesc = (desc: D.SemanticDesc): D.SemanticDesc => {
	const rewriteRule = (rule: D.Rule): D.Rule => ({
		...rule,
		projection: [
			rewriteProjected(rule.projection[0]),
			...Arr.map(rule.projection.slice(1), rewriteProjected)
		]
	})

	const rewriteProjected = (p: D.Projected): D.Projected => {
		if (p.head.kind === "countNatural") {
			return { ...p, head: { kind: "count" } }
		}
		if (
			p.head.kind === "term" &&
			p.head.value.kind === "literal" &&
			p.head.value.value.kind === "typed" &&
			p.head.value.value.type.kind === "natural"
		) {
			return {
				...p,
				head: {
					kind: "term",
					value: {
						kind: "literal",
						value: { kind: "typed", text: p.head.value.value.text, type: { kind: "int8" } }
					}
				}
			}
		}
		return p
	}

	const rewriteRelExpr = (body: D.RelationExpr): D.RelationExpr =>
		body.kind === "rules"
			? {
					kind: "rules",
					arms: [rewriteRule(body.arms[0]), ...Arr.map(body.arms.slice(1), rewriteRule)]
				}
			: body

	const rewriteAttr = (a: D.Attribute): D.Attribute =>
		a.name === "rows" ? { name: "rows", type: { kind: "int8" } } : a

	const rewriteSchema = (schema: D.Schema): D.Schema => ({
		...schema,
		queries: Arr.map(schema.queries, (q) => ({ ...q, body: rewriteRelExpr(q.body) })),
		relations: Arr.map(schema.relations, (rel) =>
			rel.definition.kind === "derived"
				? {
						...rel,
						definition: {
							...rel.definition,
							heading: [
								rewriteAttr(rel.definition.heading[0]),
								...Arr.map(rel.definition.heading.slice(1), rewriteAttr)
							],
							body: rewriteRelExpr(rel.definition.body)
						}
					}
				: rel
		)
	})

	return {
		...desc,
		schemas: [rewriteSchema(desc.schemas[0]), ...Arr.map(desc.schemas.slice(1), rewriteSchema)]
	}
}

/** Build the v1 description in-process so we can rewrite it to authentic legacy `"count"` + `g.int8.of(0n)` JSON. */
const buildLegacyV1CompileInput = (checkoutRoot: string): string => {
	const FeedbackQuestion = g.relation(
		"FeedbackQuestion",
		{ identifier: g.str.bytes(32), ordinal: g.natural, questionId: g.str.bytes(32) },
		(f) => [f.identifier, f.ordinal]
	)
	const LiveQuestionFeedback = g.relation(
		"LiveQuestionFeedback",
		{ identifier: g.str.bytes(32), ordinal: g.natural, questionId: g.str.bytes(32) },
		(f) => [f.identifier, f.ordinal]
	)
	const LegacyDocCount = g.derivedRelation("LegacyDocCount", (r) => {
		const { l } = r.vars({ l: LiveQuestionFeedback })
		return r
			.atom(LiveQuestionFeedback, {
				identifier: l.identifier,
				ordinal: l.ordinal,
				questionId: l.questionId
			})
			.project({ questionId: l.questionId, rows: r.count() })
	})
	const RootSchema = g.schema(
		scenario2Root,
		[FeedbackQuestion, LiveQuestionFeedback, LegacyDocCount],
		[]
	)
	const feedbackQuestionOf = g
		.query("feedbackQuestionOf", RootSchema)
		.params({ identifier: g.str.bytes(32), ordinal: g.natural })
		.rule((r, p) => {
			const { q, l } = r.vars({ q: FeedbackQuestion, l: LiveQuestionFeedback })
			return r
				.atom(FeedbackQuestion, {
					identifier: p.identifier,
					ordinal: p.ordinal,
					questionId: q.questionId
				})
				.atom(LiveQuestionFeedback, {
					identifier: l.identifier,
					ordinal: l.ordinal,
					questionId: q.questionId
				})
				.project({ live: r.count(), questionId: q.questionId })
		})
		.rule((r, p) => {
			const { q } = r.vars({ q: FeedbackQuestion })
			return r
				.atom(FeedbackQuestion, {
					identifier: p.identifier,
					ordinal: p.ordinal,
					questionId: q.questionId
				})
				.select(r.antijoin(LiveQuestionFeedback, { questionId: q.questionId }))
				.project({ live: g.natural.of(0n), questionId: q.questionId })
		})
	const docCountOf = g
		.query("docCountOf", RootSchema)
		.params({ questionId: g.str.bytes(32) })
		.rule((r, p) => {
			const { c } = r.vars({ c: LegacyDocCount })
			return r
				.atom(LegacyDocCount, { questionId: p.questionId, rows: c.rows })
				.project({ rows: c.rows })
		})
	const writeFeedback = g.updateProgram(
		"writeFeedback",
		RootSchema,
		g.call,
		g
			.transition(RootSchema)
			.params({
				questions: g.tuplesOf(FeedbackQuestion),
				feedbacks: g.tuplesOf(LiveQuestionFeedback)
			})
			.changes((u, p) => [
				u.insert(FeedbackQuestion, p.questions),
				u.insert(LiveQuestionFeedback, p.feedbacks)
			]),
		[],
		[],
		() => []
	)
	const writer = g.principal(
		"writer",
		RootSchema,
		[],
		[feedbackQuestionOf, docCountOf],
		[writeFeedback],
		[],
		[],
		[g.policy(FeedbackQuestion, g.allTuples), g.policy(LiveQuestionFeedback, g.allTuples)],
		[],
		[]
	)
	const natcountleg_app = g.loginRole("natcountleg_app", RootSchema, [writer], 4, 10_000)

	const described = descOf(checkoutRoot, [
		{ module: "natcountleg.schema.ts", export: "FeedbackQuestion", value: FeedbackQuestion },
		{
			module: "natcountleg.schema.ts",
			export: "LiveQuestionFeedback",
			value: LiveQuestionFeedback
		},
		{ module: "natcountleg.schema.ts", export: "LegacyDocCount", value: LegacyDocCount },
		{ module: "natcountleg.schema.ts", export: scenario2Root, value: RootSchema },
		{ module: "natcountleg.schema.ts", export: "feedbackQuestionOf", value: feedbackQuestionOf },
		{ module: "natcountleg.schema.ts", export: "docCountOf", value: docCountOf },
		{ module: "natcountleg.schema.ts", export: "writeFeedback", value: writeFeedback },
		{ module: "natcountleg.schema.ts", export: "writer", value: writer },
		{ module: "natcountleg.schema.ts", export: "natcountleg_app", value: natcountleg_app }
	])
	assert.ok(described.kind !== "refused", "v1 schema describes cleanly")
	const input = Option.getOrElse(Arr.head(described.inputs), () =>
		assert.fail("one described installation")
	)
	const legacyInput: D.CompileInput = {
		...input,
		description: toLegacyInt8CountDesc(input.description),
		spans: { files: [], spans: [] }
	}
	const encoded = encodeInput(legacyInput)
	assert.ok(encoded.kind === "text", "legacy v1 compile input encodes canonically")
	return encoded.text
}

const scenario2V2Schema = (): string => `import * as g from "@bjornpagen/grizzle/schema"

export const FeedbackQuestion = g.relation(
	"FeedbackQuestion",
	{ identifier: g.str.bytes(32), ordinal: g.natural, questionId: g.str.bytes(32) },
	(f) => [f.identifier, f.ordinal]
)

export const LiveQuestionFeedback = g.relation(
	"LiveQuestionFeedback",
	{ identifier: g.str.bytes(32), ordinal: g.natural, questionId: g.str.bytes(32) },
	(f) => [f.identifier, f.ordinal]
)

export const LegacyDocCount = g.derivedRelation("LegacyDocCount", (r) => {
	const { l } = r.vars({ l: LiveQuestionFeedback })
	return r
		.atom(LiveQuestionFeedback, {
			identifier: l.identifier,
			ordinal: l.ordinal,
			questionId: l.questionId
		})
		.project({ questionId: l.questionId, rows: r.count() })
})

export const ${scenario2Root} = g.schema(
	"${scenario2Root}",
	[FeedbackQuestion, LiveQuestionFeedback, LegacyDocCount],
	[]
)

export const feedbackQuestionOf = g
	.query("feedbackQuestionOf", ${scenario2Root})
	.params({ identifier: g.str.bytes(32), ordinal: g.natural })
	.rule((r, p) => {
		const { q, l } = r.vars({ q: FeedbackQuestion, l: LiveQuestionFeedback })
		return r
			.atom(FeedbackQuestion, {
				identifier: p.identifier,
				ordinal: p.ordinal,
				questionId: q.questionId
			})
			.atom(LiveQuestionFeedback, {
				identifier: l.identifier,
				ordinal: l.ordinal,
				questionId: q.questionId
			})
			.project({ live: r.count(), questionId: q.questionId })
	})
	.rule((r, p) => {
		const { q } = r.vars({ q: FeedbackQuestion })
		return r
			.atom(FeedbackQuestion, {
				identifier: p.identifier,
				ordinal: p.ordinal,
				questionId: q.questionId
			})
			.select(r.antijoin(LiveQuestionFeedback, { questionId: q.questionId }))
			.project({ live: g.natural.of(0n), questionId: q.questionId })
	})

export const docCountOf = g
	.query("docCountOf", ${scenario2Root})
	.params({ questionId: g.str.bytes(32) })
	.rule((r, p) => {
		const { c } = r.vars({ c: LegacyDocCount })
		return r
			.atom(LegacyDocCount, { questionId: p.questionId, rows: c.rows })
			.project({ rows: c.rows })
	})

export const writeFeedback = g.updateProgram(
	"writeFeedback",
	${scenario2Root},
	g.call,
	g
		.transition(${scenario2Root})
		.params({
			questions: g.tuplesOf(FeedbackQuestion),
			feedbacks: g.tuplesOf(LiveQuestionFeedback)
		})
		.changes((u, p) => [
			u.insert(FeedbackQuestion, p.questions),
			u.insert(LiveQuestionFeedback, p.feedbacks)
		]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	${scenario2Root},
	[],
	[feedbackQuestionOf, docCountOf],
	[writeFeedback],
	[],
	[],
	[g.policy(FeedbackQuestion, g.allTuples), g.policy(LiveQuestionFeedback, g.allTuples)],
	[],
	[]
)

export const natcountleg_app = g.loginRole("natcountleg_app", ${scenario2Root}, [writer], 4, 10_000)
`

const scenario2V2Client = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./natcountleg.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.natcountleg_app, deploymentId: "natcountleg-v2", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const p = G.principal(T.natcountleg_app.roles.writer, {})`,
		`const run = (eff) => Effect.runPromise(eff.pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))`,
		`const fb1 = await run(G.read(T.feedbackQuestionOf, { identifier: "f1", ordinal: 0n }, p))`,
		`const fb2 = await run(G.read(T.feedbackQuestionOf, { identifier: "f2", ordinal: 0n }, p))`,
		`const dc1 = await run(G.read(T.docCountOf, { questionId: "q1" }, p))`,
		`const ser = (v) => JSON.stringify(v, (_k, x) => typeof x === "bigint" ? x.toString() + "n" : x)`,
		`console.log(ser({ fb1, fb2, dc1 }))`
	],
	"\n"
)

const runScenario2 = (checkoutRoot: string, pg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-natcount-2-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const schemaFile = "natcountleg.schema.ts"

			const legacyInput = buildLegacyV1CompileInput(checkoutRoot)
			assert.ok(
				Str.includes('"head":{"kind":"count"}')(legacyInput),
				"legacy v1 input uses wire arm count"
			)
			const engine = {
				executable: `${checkoutRoot}/compiler/build/exec/grizzle-compile`,
				args: []
			}
			const installedV1: Installed = {
				input: legacyInput,
				planAdvice: "off",
				installer: "bootstrapSuperuser",
				history: { kind: "fresh" }
			}
			const answer = yield* Effect.orDie(
				exchange(
					engine,
					requestLine({
						kind: "migrateNew",
						installations: [
							{
								installed: installedV1,
								folder: "1_init",
								retirePredecessor: { kind: "none" },
								steps: []
							}
						],
						authorization: { contract: false, renames: [], drops: [], fills: [], reshapes: [] }
					})
				)
			)
			assert.ok(answer.kind === "migrations", `legacy v1 migrateNew succeeded: ${answer.kind}`)
			const firstMig = Option.getOrElse(Arr.head(answer.migrations), () =>
				assert.fail("one migration")
			)
			assert.ok(firstMig.change.kind === "folder", "legacy v1 drafted folder 1_init")
			const folder1 = `${dir}/migrations/${scenario2Root}/1_init`
			yield* fs.makeDirectory(folder1, { recursive: true })
			for (const f of firstMig.change.files) {
				yield* fs.writeFileString(`${folder1}/${f.path}`, f.text)
			}
			yield* fs.writeFileString(`${folder1}/snapshot.json`, firstMig.change.snapshot)

			assert.ok(
				Str.includes('"head":{"kind":"count"}')(firstMig.change.snapshot),
				"committed legacy v5 snapshot holds legacy count arm"
			)
			assert.ok(
				Str.includes('"type":{"kind":"int8"}')(firstMig.change.snapshot),
				"committed legacy v5 snapshot holds int8 sibling arm / derived column"
			)

			const genV1 = yield* Effect.orDie(
				exchange(
					engine,
					requestLine({
						kind: "generate",
						installations: [installedV1]
					})
				)
			)
			assert.ok(genV1.kind === "generated", `legacy v1 generate succeeded: ${genV1.kind}`)
			yield* fs.makeDirectory(`${dir}/admin`, { recursive: true })
			for (const a of genV1.admin) {
				yield* fs.writeFileString(`${dir}/admin/${a.root}.ts`, a.text)
			}
			for (const m of genV1.modules) {
				const stem = Str.endsWith(".ts")(m.module) ? Str.slice(0, -3)(m.module) : m.module
				yield* fs.writeFileString(`${dir}/${stem}.g.js`, m.js)
				yield* fs.writeFileString(`${dir}/${stem}.g.d.ts`, m.dts)
			}

			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(grizzle(checkoutRoot, dir, argv, pg, database, asSuperuser), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})

			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(schemaFile))
			yield* fs.writeFileString(`${dir}/${schemaFile}`, scenario2V2Schema())
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			yield* rows(
				pg,
				database,
				`INSERT INTO "${scenario2Root}"."FeedbackQuestion" ("identifier", "ordinal", "questionId") VALUES ('f1', 0, 'q1'), ('f2', 0, 'q2')`
			)
			yield* rows(
				pg,
				database,
				`INSERT INTO "${scenario2Root}"."LiveQuestionFeedback" ("identifier", "ordinal", "questionId") VALUES ('f1', 0, 'q1'), ('f1', 1, 'q1')`
			)

			const ranV1 = yield* node(dir, scenario2V2Client, [], pg, database, asSuperuser)
			assert.equal(ranV1.status, 0, `natcountleg v1 client: ${Arr.join(ranV1.lines, "; ")}`)
			const v1Line = Option.getOrElse(Arr.last(ranV1.lines), () =>
				assert.fail("natcountleg v1 client printed no output")
			)
			assert.equal(
				v1Line,
				'{"fb1":[{"live":"2n","questionId":"q1"}],"fb2":[{"live":"0n","questionId":"q2"}],"dc1":[{"rows":"2n"}]}',
				"legacy v1 client with int8 count + g.int8.of(0n) executes cleanly on live PG19"
			)

			yield* ok(["migrate", "new", "grizzle.config.ts", "nat_count"])
			const snap2Text = yield* fs.readFileString(
				`${dir}/migrations/${scenario2Root}/2_nat_count/snapshot.json`
			)
			assert.ok(
				Str.includes('"head":{"kind":"countNatural"}')(snap2Text),
				"generation 2 snapshot transitions to countNatural"
			)

			yield* fs.remove(`${dir}/admin`, { recursive: true })
			yield* fs.remove(`${dir}/natcountleg.schema.g.js`)
			yield* fs.remove(`${dir}/natcountleg.schema.g.d.ts`)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			const ran = yield* node(dir, scenario2V2Client, [], pg, database, asSuperuser)
			assert.equal(ran.status, 0, `natcountleg v2 client: ${Arr.join(ran.lines, "; ")}`)
			const lastLine = Option.getOrElse(Arr.last(ran.lines), () =>
				assert.fail("natcountleg v2 client printed no output")
			)
			assert.equal(
				lastLine,
				'{"fb1":[{"live":"2n","questionId":"q1"}],"fb2":[{"live":"0n","questionId":"q2"}],"dc1":[{"rows":"2n"}]}',
				"seeded rows survive legacy v5 int8-count -> v2 natural-count migration cleanly"
			)
		})
	)

export const natCountLivePartRangeAndUnions = property.exhaust(
	finite(() => "nat-count-live-part-range-and-unions"),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir, engine: ResidentEngine },
		situations: [],
		check:
			({ db, checkout, engine }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const resident = yield* engine
						const drop = dropRoles(clone.member, clone.name, scenario1Root)
						yield* runScenario1(checkoutRoot, clone.member, clone.name).pipe(
							withResidentEngine(resident),
							Effect.ensuring(drop)
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "r.count() typed as g.natural across queries, PartRange derived relation, PartQuestions sum arms, and unions with g.natural.of(0n) on PG19"
		},
		box: "live PG19 natural-count PartRange, PartQuestions (int8 and integral first arms), and unioned zero-count query",
		kept: [],
		kills: []
	}
)

export const legacyV5SnapshotWithInt8CountRechecksAndMigratesCleanly = property.exhaust(
	finite(() => "legacy-v5-snapshot-int8-count-migration"),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir, engine: ResidentEngine },
		situations: [],
		check:
			({ db, checkout, engine }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const resident = yield* engine
						const drop = dropRoles(clone.member, clone.name, scenario2Root)
						yield* runScenario2(checkoutRoot, clone.member, clone.name).pipe(
							withResidentEngine(resident),
							Effect.ensuring(drop)
						)
					})
				),
		oracle: {
			kind: "specification",
			name: 'Compile.Pipeline.recheck admits legacy v5 snapshots holding {"kind":"count"} unioned with g.int8.of(0n) and migrates cleanly to r.count() (countNatural) on PG19'
		},
		box: "committed legacy v5 snapshot with int8 count + g.int8.of(0n) union migrating to generation 2 countNatural + g.natural.of(0n) on PG19",
		kept: [],
		kills: []
	}
)
