/**
 * Property-based verification on live PostgreSQL 19 for outcome-arm cardinality delegation through `Let`
 * (`antijoin`/`semijoin` guards) and partial-key closure (`UniqueOverSelected` over `g.isIn`, equality,
 * and 1-arm / 2-arm partial-keyed derived relations).
 *
 * Oracle: pure transition specification over `(ipAllowed, closeKind, windowOpen, hasFinalTag)`.
 */

import { isObject, type Json, jsonArray, jsonNumber, readJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the outcome-arms-polish PG19 test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "outcome-arms-polish",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "SittingArmsPg"

const closeKinds = ["none", "submit", "abandon"] as const
type CloseKind = (typeof closeKinds)[number]

interface SittingCase {
	readonly ipAllowed: boolean
	readonly closeKind: CloseKind
	readonly windowOpen: boolean
	readonly hasFinalTag: boolean
}

const schemaSource = `import * as g from "@bjornpagen/grizzle/schema"

const Id = g.refinement("Id", g.str.bytes(64))
const Tag = g.refinement("Tag", g.str.bytes(32))
const EventKind = g.enumeration("EventKind", ["start", "answer", "submit", "abandon"])

const SittingGroup = g.lockGroup("SittingGroup", { sittingId: Id }, g.anyFirstInsert, g.keyed, g.kept)
const ExamGroup = g.lockGroup("ExamGroup", { examId: Id }, g.anyFirstInsert, g.keyed, g.kept)

const Sitting = g.mutable(SittingGroup, "Sitting", { sittingId: Id, examId: Id }, (s) => [s.sittingId])
const AllowedIp = g.mutable(SittingGroup, "AllowedIp", { sittingId: Id, ip: Id }, (a) => [a.sittingId, a.ip])
const TestingWindow = g.mutable(ExamGroup, "TestingWindow", { examId: Id, label: Id }, (w) => [w.examId])
const SittingEvent = g.relationUnder(
	SittingGroup,
	"SittingEvent",
	{ sittingId: Id, seq: g.int4, kind: EventKind.one, tag: Tag },
	(e) => [e.sittingId, e.seq]
)
const AnswerLog = g.relationUnder(
	SittingGroup,
	"AnswerLog",
	{ sittingId: Id, attemptSeq: g.int4 },
	(a) => [a.sittingId, a.attemptSeq]
)
const ProbeLog = g.relationUnder(
	SittingGroup,
	"ProbeLog",
	{ sittingId: Id, probeSeq: g.int4 },
	(a) => [a.sittingId, a.probeSeq]
)

const ClosedSitting = g.derivedRelationKeyed(
	"ClosedSitting",
	(r) => {
		const { e } = r.vars({ e: SittingEvent })
		return r
			.atom(SittingEvent, { sittingId: e.sittingId, seq: e.seq, kind: e.kind, tag: e.tag })
			.select(g.isIn(e.kind, [EventKind.value.submit, EventKind.value.abandon]))
			.project({ sittingId: e.sittingId, seq: e.seq, kind: e.kind })
	},
	(c) => [c.sittingId]
)

const ClosedSittingUnion = g.derivedRelationKeyed(
	"ClosedSittingUnion",
	(r) => {
		const { e } = r.vars({ e: SittingEvent })
		return r
			.atom(SittingEvent, { sittingId: e.sittingId, seq: e.seq, kind: e.kind, tag: e.tag })
			.select(g.eq(e.kind, EventKind.value.submit))
			.project({ sittingId: e.sittingId, seq: e.seq, kind: e.kind })
	},
	(c) => [c.sittingId]
).rule((r) => {
	const { e } = r.vars({ e: SittingEvent })
	return r
		.atom(SittingEvent, { sittingId: e.sittingId, seq: e.seq, kind: e.kind, tag: e.tag })
		.select(g.eq(e.kind, EventKind.value.abandon))
		.project({ sittingId: e.sittingId, seq: e.seq, kind: e.kind })
})

export const ${root} = g.schema(
	"${root}",
	[Sitting, AllowedIp, TestingWindow, SittingEvent, AnswerLog, ProbeLog, ClosedSitting, ClosedSittingUnion],
	[
		SittingGroup,
		ExamGroup,
		g.key(
			"oneClose",
			g.hidden,
			g.on(
				g.select(SittingEvent, (e) => g.isIn(e.kind, [EventKind.value.submit, EventKind.value.abandon])),
				(e) => [e.sittingId]
			)
		),
		g.key(
			"oneFinalTag",
			g.hidden,
			g.on(
				g.select(SittingEvent, (e) => g.eq(e.tag, Tag.of("final"))),
				(e) => [e.sittingId]
			)
		)
	]
)

export const seedState = g.updateProgram(
	"seedState",
	${root},
	g.call,
	g
		.transition(${root})
		.params({
			sittings: g.tuplesOf(Sitting),
			allowedIps: g.tuplesOf(AllowedIp),
			windows: g.tuplesOf(TestingWindow),
			events: g.tuplesOf(SittingEvent)
		})
		.changes((u, p) => [
			u.insert(Sitting, p.sittings),
			u.insert(AllowedIp, p.allowedIps),
			u.insert(TestingWindow, p.windows),
			u.insert(SittingEvent, p.events)
		]),
	[],
	[],
	() => []
)

export const recordAnswer = g.updateProgram(
	"recordAnswer",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ sittingId: Id, attemptSeq: g.int4, clientIp: Id })
		.changes((u, p) => [
			u.insert(AnswerLog, (r) => r.project({ sittingId: p.sittingId, attemptSeq: p.attemptSeq }))
		]),
	[],
	[],
	(q) => [
		g.refuseWhen(
			"ipNotAllowed",
			403,
			q.rule((r, p) =>
				r
					.select(r.antijoin(AllowedIp, { sittingId: p.sittingId, ip: p.clientIp }))
					.project({ ok: g.bool.of(true) })
			)
		),
		g.outcomeArm(
			"alreadyClosed",
			q.rule((r, p) => {
				const { c } = r.vars({ c: ClosedSitting })
				return r
					.atom(ClosedSitting, { sittingId: p.sittingId, seq: c.seq, kind: c.kind })
					.project({ closeKind: c.kind, closeSeq: c.seq })
			})
		),
		g.outcomeArm(
			"outsideTestingWindow",
			q.rule((r, p) => {
				const { s } = r.vars({ s: Sitting })
				return r
					.atom(Sitting, { sittingId: p.sittingId, examId: s.examId })
					.select(r.antijoin(TestingWindow, { examId: s.examId }))
					.project({ examId: s.examId })
			})
		),
		g.outcomeArm(
			"finalTagged",
			q.rule((r, p) => {
				const { e } = r.vars({ e: SittingEvent })
				return r
					.atom(SittingEvent, { sittingId: p.sittingId, seq: e.seq, kind: e.kind, tag: e.tag })
					.select(g.eq(e.tag, Tag.of("final")))
					.project({ finalSeq: e.seq })
			})
		),
		g.outcomeArm(
			"recorded",
			q.rule((r) => r.project({ accepted: g.bool.of(true) }))
		)
	]
)

export const probeZeroAtomAndUnion = g.updateProgram(
	"probeZeroAtomAndUnion",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ sittingId: Id, probeSeq: g.int4, clientIp: Id })
		.changes((u, p) => [
			u.insert(ProbeLog, (r) => r.project({ sittingId: p.sittingId, probeSeq: p.probeSeq }))
		]),
	[],
	[],
	(q) => [
		g.outcomeArm(
			"ipNotAllowedCommit",
			q.rule((r, p) =>
				r
					.select(r.antijoin(AllowedIp, { sittingId: p.sittingId, ip: p.clientIp }))
					.project({ deniedIp: p.clientIp })
			)
		),
		g.outcomeArm(
			"closedUnion",
			q.rule((r, p) => {
				const { c } = r.vars({ c: ClosedSittingUnion })
				return r
					.atom(ClosedSittingUnion, { sittingId: p.sittingId, seq: c.seq, kind: c.kind })
					.project({ unionKind: c.kind, unionSeq: c.seq })
			})
		),
		g.outcomeArm(
			"inWindow",
			q.rule((r, p) => {
				const { s } = r.vars({ s: Sitting })
				return r
					.atom(Sitting, { sittingId: p.sittingId, examId: s.examId })
					.select(r.semijoin(TestingWindow, { examId: s.examId }))
					.project({ openExamId: s.examId })
			})
		),
		g.outcomeArm(
			"openOutsideWindow",
			q.rule((r) => r.project({ open: g.bool.of(true) }))
		)
	]
)

const policies = [
	g.policy(Sitting, g.allTuples),
	g.policy(AllowedIp, g.allTuples),
	g.policy(TestingWindow, g.allTuples),
	g.policy(SittingEvent, g.allTuples),
	g.policy(AnswerLog, g.allTuples),
	g.policy(ProbeLog, g.allTuples)
] as const

export const member = g.principal(
	"member",
	${root},
	[],
	[Sitting, AllowedIp, TestingWindow, SittingEvent, AnswerLog, ProbeLog, ClosedSitting, ClosedSittingUnion],
	[seedState, recordAnswer, probeZeroAtomAndUnion],
	[],
	[],
	policies,
	[],
	[]
)

export const app = g.loginRole("app", ${root}, [member], 4, 5_000)
`

const at = (value: Json, ...keys: ReadonlyArray<string>): Option.Option<Json> =>
	Arr.reduce(keys, Option.some(value), (acc, key) =>
		Option.flatMap(acc, (v) =>
			isObject(v) ? Option.fromNullishOr(v.members.get(key)) : Option.none()
		)
	)

interface ExpectedAnswer {
	readonly tag: string
	readonly answerRows: number
}

const oracleRecordAnswer = (c: SittingCase): ExpectedAnswer => {
	if (!c.ipAllowed) {
		return { tag: "ipNotAllowed", answerRows: 0 }
	}
	if (c.closeKind !== "none") {
		return { tag: "alreadyClosed", answerRows: 1 }
	}
	if (!c.windowOpen) {
		return { tag: "outsideTestingWindow", answerRows: 1 }
	}
	if (c.hasFinalTag) {
		return { tag: "finalTagged", answerRows: 1 }
	}
	return { tag: "recorded", answerRows: 1 }
}

const oracleProbe = (c: SittingCase): string => {
	if (!c.ipAllowed) {
		return "ipNotAllowedCommit"
	}
	if (c.closeKind !== "none") {
		return "closedUnion"
	}
	if (c.windowOpen) {
		return "inWindow"
	}
	return "openOutsideWindow"
}

const agentProgram = (checkoutRoot: string, c: SittingCase): string => {
	const events: Array<{
		readonly sittingId: string
		readonly seq: number
		readonly kind: string
		readonly tag: string
	}> = [{ sittingId: "sit1", seq: 0, kind: "start", tag: "init" }]
	if (c.closeKind !== "none") {
		events.push({ sittingId: "sit1", seq: 1, kind: c.closeKind, tag: "close" })
	}
	if (c.hasFinalTag) {
		events.push({ sittingId: "sit1", seq: 2, kind: "answer", tag: "final" })
	}
	const allowedIps = c.ipAllowed ? [{ sittingId: "sit1", ip: "10.0.0.1" }] : []
	const windows = c.windowOpen ? [{ examId: "exam1", label: "spring" }] : []

	return Arr.join(
		[
			`import { Duration, Effect, Layer } from "effect"`,
			`import * as M from "./sitting.schema.g.js"`,
			`import { kept } from "${checkoutRoot}/packages/edge/src/kept.ts"`,
			`import * as R from "${checkoutRoot}/packages/run/src/index.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const bgTasks = []`,
			`const wakeLayer = Layer.succeed(R.DenQueue, { ring: () => Effect.void })`,
			`const pools = kept(Layer.merge(R.NodeDb.layer({ login: M.app, reach, credential: { tag: "Peer" }, host: { tag: "Freezable", waitUntil: (task) => { bgTasks.push(task) } }, deploymentId: "polish" }), wakeLayer))`,
			`const who = R.principal(M.app.roles.member, {})`,
			`await Effect.runPromise(pools.provide(R.write(M.seedState, { sittings: [{ sittingId: "sit1", examId: "exam1" }], allowedIps: ${JSON.stringify(allowedIps)}, windows: ${JSON.stringify(windows)}, events: ${JSON.stringify(events)} }, who).pipe(R.Deadline.within(Duration.millis(5000)))))`,
			`const recRes = await Effect.runPromise(pools.provide(R.write(M.recordAnswer, { sittingId: "sit1", attemptSeq: 1, clientIp: "10.0.0.1" }, who).pipe(R.Deadline.within(Duration.millis(5000)))))`,
			`const probeRes = await Effect.runPromise(pools.provide(R.write(M.probeZeroAtomAndUnion, { sittingId: "sit1", probeSeq: 1, clientIp: "10.0.0.1" }, who).pipe(R.Deadline.within(Duration.millis(5000)))))`,
			`await Promise.all(bgTasks.splice(0))`,
			`await pools.dispose()`,
			`console.log(JSON.stringify({ recordCommitTags: M.recordAnswer.commitTags, probeCommitTags: M.probeZeroAtomAndUnion.commitTags, recRes, probeRes }))`
		],
		"\n"
	)
}

const runCase = (checkoutRoot: string, member: PgMember, database: string, c: SittingCase) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-arms-polish-" })
			yield* fs.writeFileString(`${dir}/sitting.schema.ts`, schemaSource)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				`import type * as gConfig from "@bjornpagen/grizzle"\nexport default { modules: ["sitting.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config\n`
			)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)

			const answered = yield* node(
				dir,
				agentProgram(checkoutRoot, c),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `agent: ${Arr.join(answered.lines, "; ")}`)
			const raw = Arr.last(answered.lines).pipe(Option.getOrElse(() => ""))
			const parsed = readJson(raw)
			if (parsed.tag !== "Read") {
				assert.fail(`unreadable agent json: ${raw}`)
			}
			assert.deepEqual(
				at(parsed.value, "recordCommitTags"),
				Option.some(
					jsonArray(["alreadyClosed", "outsideTestingWindow", "finalTagged", "recorded"])
				),
				"recordAnswer exposes all committed arm tags"
			)
			assert.deepEqual(
				at(parsed.value, "probeCommitTags"),
				Option.some(
					jsonArray(["ipNotAllowedCommit", "closedUnion", "inWindow", "openOutsideWindow"])
				),
				"probeZeroAtomAndUnion exposes all committed arm tags"
			)

			const expectedRec = oracleRecordAnswer(c)
			assert.deepEqual(
				at(parsed.value, "recRes", "tag"),
				Option.some(expectedRec.tag),
				"recordAnswer winning arm matches oracle"
			)
			if (expectedRec.tag === "alreadyClosed") {
				assert.deepEqual(
					at(parsed.value, "recRes", "closeKind"),
					Option.some(c.closeKind),
					"alreadyClosed arm carries closeKind from ClosedSitting"
				)
				assert.deepEqual(
					at(parsed.value, "recRes", "closeSeq"),
					Option.some(jsonNumber("1")),
					"alreadyClosed arm carries closeSeq from ClosedSitting"
				)
			} else if (expectedRec.tag === "outsideTestingWindow") {
				assert.deepEqual(
					at(parsed.value, "recRes", "examId"),
					Option.some("exam1"),
					"outsideTestingWindow arm carries examId through antijoin Let"
				)
			} else if (expectedRec.tag === "finalTagged") {
				assert.deepEqual(
					at(parsed.value, "recRes", "finalSeq"),
					Option.some(jsonNumber("2")),
					"finalTagged arm carries finalSeq via equality partial key"
				)
			} else if (expectedRec.tag === "recorded") {
				assert.deepEqual(
					at(parsed.value, "recRes", "accepted"),
					Option.some(true),
					"recorded fallback carries accepted: true"
				)
			}

			const actualAnswerRows = yield* rows(
				member,
				database,
				`SELECT count(*) FROM "${root}"."AnswerLog"`
			)
			assert.deepEqual(
				actualAnswerRows,
				[String(expectedRec.answerRows)],
				"AnswerLog row count matches oracle"
			)

			const expectedProbeTag = oracleProbe(c)
			assert.deepEqual(
				at(parsed.value, "probeRes", "tag"),
				Option.some(expectedProbeTag),
				"probeZeroAtomAndUnion winning arm matches oracle"
			)
			if (expectedProbeTag === "ipNotAllowedCommit") {
				assert.deepEqual(
					at(parsed.value, "probeRes", "deniedIp"),
					Option.some("10.0.0.1"),
					"0-atom antijoin committed arm carries deniedIp"
				)
			} else if (expectedProbeTag === "closedUnion") {
				assert.deepEqual(
					at(parsed.value, "probeRes", "unionKind"),
					Option.some(c.closeKind),
					"2-arm union ClosedSittingUnion arm carries unionKind"
				)
				assert.deepEqual(
					at(parsed.value, "probeRes", "unionSeq"),
					Option.some(jsonNumber("1")),
					"2-arm union ClosedSittingUnion arm carries unionSeq"
				)
			} else if (expectedProbeTag === "inWindow") {
				assert.deepEqual(
					at(parsed.value, "probeRes", "openExamId"),
					Option.some("exam1"),
					"semijoin committed arm carries openExamId"
				)
			} else {
				assert.deepEqual(
					at(parsed.value, "probeRes", "open"),
					Option.some(true),
					"openOutsideWindow fallback carries open: true"
				)
			}
		})
	)

/**
 * Exhaustive PostgreSQL 19 verification across all 24 combinations of `(ipAllowed, closeKind, windowOpen,
 * hasFinalTag)` exercising antijoin/semijoin outcome arms (0-atom and keyed-atom) and partial-keyed derived
 * relations (`ClosedSitting`, `ClosedSittingUnion`, and equality partial key `oneFinalTag`).
 */
export const outcomeArmsLetGuardsAndPartialKeysMatchOracleOnPg19 = property.exhaust(
	finite((source) => {
		const ipAllowed = source.draw(boolean)
		const closeKind = source.draw(element(closeKinds))
		const windowOpen = source.draw(boolean)
		const hasFinalTag = source.draw(boolean)
		return { ipAllowed, closeKind, windowOpen, hasFinalTag }
	}),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(c) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* runCase(checkoutRoot, clone.member, clone.name, c).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Pure transition specification over (ipAllowed, closeKind, windowOpen, hasFinalTag) for antijoin/semijoin and partial-keyed outcome arms"
		},
		box: "2 ipAllowed x 3 closeKind x 2 windowOpen x 2 hasFinalTag (24 cases)",
		kept: [],
		kills: []
	}
)
