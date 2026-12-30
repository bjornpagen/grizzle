/**
 * Live PostgreSQL 19 differential & concurrency verification of `g.load` (`LoadWrite`) acceleration over:
 *   1. `memberSequences` (`g.sequence` positioned + `g.counted` unpositioned + `g.fold` count / sum / max / filtered);
 *   2. `overlapKeys` (`WITHOUT OVERLAPS` with equality columns and with zero equality columns, including within-document
 *      3-row non-transitive overlap chains, cross-document overlaps, stored overlaps, and PK-replay precedence);
 *   3. `importReferences` (cross-installation closed-publisher `BundleReference` foreign keys checked per-document
 *      through the consumer's law barrier view, under both `planAdvice: "on"` and `planAdvice: "off"`);
 *   4. Parallel concurrent `g.load` workers on disjoint `StudentUnit` lock groups (proving zero lock waits while holding
 *      open advisory locks) and overlapping reversed-order `StudentUnit` lock groups (proving clean serialization, zero
 *      deadlocks, and zero lost accumulator updates via `property.interleave` with live `pg_locks` observation).
 *
 * Oracle: the equivalent `g.call` update programs executed one document at a time in document order on a fresh database
 * (for differential properties) and exact sequential serializability over `StudentUnit` accumulators (for concurrency).
 */

import {
	isArray,
	isObject,
	type Json,
	jsonNull,
	member as memberAt,
	parseJson
} from "@bjornpagen/grizzle-oracle/json"
import { kit } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { awaitFact } from "@bjornpagen/testing/fact"
import { aimed, array, boolean, element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Driver, Interleave } from "@bjornpagen/testing/interleave"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import {
	type DatabaseNeed,
	type PgMember,
	rowsEmptied,
	Template
} from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Data, Effect, FileSystem, Option, Result, String as Str } from "effect"
import * as Pg from "pg"
import { copyInOf } from "#run/layers.ts"
import {
	asSuperuser,
	dropRoles,
	grizzleSubprocess,
	node,
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"
import { rootForDb } from "#test/pg/cli/pg-wire-proxy.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the L09 load acceleration test (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 60_000

/**
 * Base epoch day for generated date ranges (`2026-01-01`).
 *
 * @limitKind derived
 * @owner the L09 load acceleration test (test/pg/run)
 * @unit epoch days
 * @scope generated half-open `daterange` values in overlap property searches
 * @derivation calendar day count from 1970-01-01 to 2026-01-01
 * @guards keeps generated dates compact and readable in counterexample reports
 */
const baseEpochDay = 20454

const empty = Template.database({
	declaredIn: import.meta,
	name: "load-sequences-overlaps-imports",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const configText = (
	advice: "on" | "off"
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["publisher.schema.ts", "consumer.schema.ts", "grants.schema.ts"],
	planAdvice: "${advice}",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const publisherSchemaText = (
	pubRoot: string
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Standard = g.relation(
	"Standard",
	{ stdId: g.int8, label: g.str.bytes(32) },
	(s) => [s.stdId]
)

export const standards = g.publish("standards", Standard, (s) => [s.stdId, s.label])

export const ${pubRoot} = g.schema("${pubRoot}", [Standard], [standards])

export const saveStandards = g.updateProgram(
	"saveStandards",
	${pubRoot},
	g.call,
	g
		.transition(${pubRoot})
		.params({ rows: g.tuplesOf(Standard) })
		.changes((u, p) => [u.insert(Standard, p.rows)]),
	[],
	[],
	() => []
)

export const editor = g.principal(
	"editor",
	${pubRoot},
	[],
	[],
	[saveStandards],
	[],
	[],
	[g.policy(Standard, g.allTuples)],
	[],
	[]
)

export const pub_app = g.loginRole("pub_app", ${pubRoot}, [editor], 4, 10_000)
`

const grantsSchemaText = `import * as g from "@bjornpagen/grizzle/schema"
import { loader } from "./consumer.schema.ts"
import { standards } from "./publisher.schema.ts"

export const standardsGrant = g.grant(standards, [loader])
`

const consumerSchemaText = (
	conRoot: string
): string => `import * as g from "@bjornpagen/grizzle/schema"
import { standards } from "./publisher.schema.ts"

export const ImportedStandard = g.import(
	"Standard",
	{ publication: standards, definition: g.sameBundle },
	(p) => [p.stdId, p.label],
	(s) => [s.stdId]
)

export const StudentUnit = g.lockGroup(
	"StudentUnit",
	{ studentId: g.int8 },
	g.anyFirstInsert,
	g.keyed,
	g.kept
)

export const Student = g.mutable(
	StudentUnit,
	"Student",
	{
		studentId: g.int8,
		attemptCount: g.accumulated(g.natural, g.Monoid.count),
		totalScore: g.accumulated(g.int8, g.Monoid.sum),
		bestScore: g.accumulated(g.int8, g.Monoid.max),
		bonusCount: g.accumulated(g.natural, g.Monoid.count),
		tagCount: g.accumulated(g.natural, g.Monoid.count),
		tagWeight: g.accumulated(g.int8, g.Monoid.sum)
	},
	(s) => [s.studentId]
)

export const Attempt = g.relationUnder(
	StudentUnit,
	"Attempt",
	{ studentId: g.int8, pos: g.natural, score: g.int8, bonus: g.bool },
	(a) => [a.studentId, a.pos]
)

export const Tag = g.relationUnder(
	StudentUnit,
	"Tag",
	{ studentId: g.int8, tagId: g.int8, weight: g.int8 },
	(t) => [t.studentId, t.tagId]
)

export const Booking = g.relation(
	"Booking",
	{ bookingId: g.int8, room: g.int8, stay: g.range(g.date), note: g.str.bytes(24) },
	(b) => [b.bookingId]
)

export const Season = g.relation(
	"Season",
	{ seasonId: g.int8, span: g.range(g.date), note: g.str.bytes(24) },
	(s) => [s.seasonId]
)

export const Topic = g.relation(
	"Topic",
	{ topicId: g.int8, name: g.str.bytes(24) },
	(t) => [t.topicId]
)

export const Alignment = g.relation(
	"Alignment",
	{ alignId: g.int8, topicId: g.int8, stdId: g.int8 },
	(a) => [a.alignId]
)

const studentAttempts = g.sequence(
	"studentAttempts",
	g.hidden,
	g.on(Attempt, (a) => [a.studentId, a.pos]),
	g.slots(Student, (s) => s.attemptCount),
	() => g.callerWritten
)

const studentTotal = g.fold(
	"studentTotal",
	g.hidden,
	studentAttempts,
	g.Monoid.sum,
	(a) => g.valueStep(a.score, g.notRunning),
	(s) => s.totalScore
)

const studentBest = g.fold(
	"studentBest",
	g.hidden,
	studentAttempts,
	g.Monoid.max,
	(a) => g.valueStep(a.score, g.notRunning),
	(s) => s.bestScore
)

const studentBonus = g.fold(
	"studentBonus",
	g.hidden,
	g.select(studentAttempts, (a) => g.eq(a.bonus, true)),
	g.Monoid.count,
	() => g.countStep(g.notRunning),
	(s) => s.bonusCount
)

const studentTags = g.counted(
	"studentTags",
	g.hidden,
	g.on(Tag, (t) => [t.studentId]),
	g.slots(Student, (s) => s.tagCount)
)

const studentTagWeight = g.fold(
	"studentTagWeight",
	g.hidden,
	studentTags,
	g.Monoid.sum,
	(t) => g.valueStep(t.weight, g.notRunning),
	(s) => s.tagWeight
)

const bookingWindow = g.key(
	"bookingWindow",
	g.hidden,
	g.on(Booking, (b) => [b.room, g.overlap(b.stay)])
)

const seasonSpan = g.key(
	"seasonSpan",
	g.hidden,
	g.on(Season, (s) => [g.overlap(s.span)])
)

const alignTopic = g.inclusion(
	"alignTopic",
	g.hidden,
	g.on(Alignment, (a) => [a.topicId]),
	g.on(Topic, (t) => [t.topicId])
)

const alignStandard = g.inclusion(
	"alignStandard",
	g.hidden,
	g.on(Alignment, (a) => [a.stdId]),
	g.on(ImportedStandard, (s) => [s.stdId])
)

export const ${conRoot} = g.schema(
	"${conRoot}",
	[ImportedStandard, Student, Attempt, Tag, Booking, Season, Topic, Alignment],
	[
		StudentUnit,
		studentAttempts,
		studentTotal,
		studentBest,
		studentBonus,
		studentTags,
		studentTagWeight,
		bookingWindow,
		seasonSpan,
		alignTopic,
		alignStandard
	]
)

export const callStudentWork = g.updateProgram(
	"callStudentWork",
	${conRoot},
	g.call,
	g
		.transition(${conRoot})
		.params({
			students: g.tuplesOf(Student),
			attempts: g.tuplesOf(Attempt),
			tags: g.tuplesOf(Tag)
		})
		.changes((u, p) => [
			u.insert(Student, p.students),
			u.insert(Attempt, p.attempts),
			u.insert(Tag, p.tags)
		]),
	[],
	[],
	() => []
)

export const loadStudentWork = g.updateProgram(
	"loadStudentWork",
	${conRoot},
	g.load,
	g
		.transition(${conRoot})
		.params({
			students: g.tuplesOf(Student),
			attempts: g.tuplesOf(Attempt),
			tags: g.tuplesOf(Tag)
		})
		.changes((u, p) => [
			u.insert(Student, p.students),
			u.insert(Attempt, p.attempts),
			u.insert(Tag, p.tags)
		]),
	[],
	[],
	() => []
)

export const callBookings = g.updateProgram(
	"callBookings",
	${conRoot},
	g.call,
	g
		.transition(${conRoot})
		.params({ rows: g.tuplesOf(Booking) })
		.changes((u, p) => [u.insert(Booking, p.rows)]),
	[],
	[],
	() => []
)

export const loadBookings = g.updateProgram(
	"loadBookings",
	${conRoot},
	g.load,
	g
		.transition(${conRoot})
		.params({ rows: g.tuplesOf(Booking) })
		.changes((u, p) => [u.insert(Booking, p.rows)]),
	[],
	[],
	() => []
)

export const callSeasons = g.updateProgram(
	"callSeasons",
	${conRoot},
	g.call,
	g
		.transition(${conRoot})
		.params({ rows: g.tuplesOf(Season) })
		.changes((u, p) => [u.insert(Season, p.rows)]),
	[],
	[],
	() => []
)

export const loadSeasons = g.updateProgram(
	"loadSeasons",
	${conRoot},
	g.load,
	g
		.transition(${conRoot})
		.params({ rows: g.tuplesOf(Season) })
		.changes((u, p) => [u.insert(Season, p.rows)]),
	[],
	[],
	() => []
)

export const callAlignments = g.updateProgram(
	"callAlignments",
	${conRoot},
	g.call,
	g
		.transition(${conRoot})
		.params({ topics: g.tuplesOf(Topic), alignments: g.tuplesOf(Alignment) })
		.changes((u, p) => [u.insert(Topic, p.topics), u.insert(Alignment, p.alignments)]),
	[],
	[],
	() => []
)

export const loadAlignments = g.updateProgram(
	"loadAlignments",
	${conRoot},
	g.load,
	g
		.transition(${conRoot})
		.params({ topics: g.tuplesOf(Topic), alignments: g.tuplesOf(Alignment) })
		.changes((u, p) => [u.insert(Topic, p.topics), u.insert(Alignment, p.alignments)]),
	[],
	[],
	() => []
)

export const loader = g.principal(
	"loader",
	${conRoot},
	[],
	[],
	[
		callStudentWork,
		loadStudentWork,
		callBookings,
		loadBookings,
		callSeasons,
		loadSeasons,
		callAlignments,
		loadAlignments
	],
	[],
	[],
	[
		g.policy(Student, g.allTuples),
		g.policy(Attempt, g.allTuples),
		g.policy(Tag, g.allTuples),
		g.policy(Booking, g.allTuples),
		g.policy(Season, g.allTuples),
		g.policy(Topic, g.allTuples),
		g.policy(Alignment, g.allTuples)
	],
	[],
	[]
)

export const con_app = g.loginRole("con_app", ${conRoot}, [loader], 8, 10_000)
`

const runnerSource = (
	checkoutRoot: string,
	dir: string
): string => `import { Effect, Layer } from "effect"
import pg from "pg"
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import * as Pub from "${dir}/publisher.schema.g.js"
import * as Con from "${dir}/consumer.schema.g.js"

const raw = process.argv[process.argv.length - 1]
const req = JSON.parse(raw)

const mkLayer = (login, database) =>
	Layer.merge(
		G.NodeDb.layer({
			login,
			deploymentId: "l09-test",
			reach: {
				tag: "Socket",
				directory: process.env.PGHOST,
				port: Number(process.env.PGPORT),
				database
			},
			credential: { tag: "Peer" },
			host: { tag: "LongLived" }
		}),
		Layer.succeed(G.DenQueue, { ring: () => Effect.void })
	)

const runWith = (layer, op) =>
	Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("30 seconds"), Effect.provide(layer))))

const pubWho = G.principal(Pub.pub_app.roles.editor, {})
const conWho = G.principal(Con.con_app.roles.loader, {})

const normBig = (v) => {
	if (typeof v === "bigint") return v.toString()
	if (Array.isArray(v)) return v.map(normBig)
	if (v !== null && typeof v === "object") {
		const out = {}
		for (const k of Object.keys(v).sort()) {
			out[k] = normBig(v[k])
		}
		return out
	}
	return v
}

const normRefusal = (r) => {
	if (r._tag === "Refused") {
		const keys =
			r.violating.tag === "Confirmed"
				? r.violating.rows.map((x) => normBig(x.key))
				: [r.violating.tag]
		return { kind: "Refused", constraint: r.constraint, keys }
	}
	if (r._tag === "DomainRefused") {
		return { kind: "DomainRefused", constraint: r.constraint, domain: r.domain }
	}
	return { kind: r._tag, detail: String(r.message ?? "") }
}

const toDoc = (kind, d) => {
	if (kind === "studentWork") {
		return {
			students: d.students.map((s) => ({ studentId: BigInt(s.studentId) })),
			attempts: d.attempts.map((a) => ({
				studentId: BigInt(a.studentId),
				pos: BigInt(a.pos),
				score: BigInt(a.score),
				bonus: a.bonus
			})),
			tags: d.tags.map((t) => ({
				studentId: BigInt(t.studentId),
				tagId: BigInt(t.tagId),
				weight: BigInt(t.weight)
			}))
		}
	}
	if (kind === "bookings") {
		return {
			rows: d.rows.map((b) => ({
				bookingId: BigInt(b.bookingId),
				room: BigInt(b.room),
				stay: { start: b.stay.start, end: b.stay.end },
				note: b.note
			}))
		}
	}
	if (kind === "seasons") {
		return {
			rows: d.rows.map((s) => ({
				seasonId: BigInt(s.seasonId),
				span: { start: s.span.start, end: s.span.end },
				note: s.note
			}))
		}
	}
	return {
		topics: d.topics.map((t) => ({ topicId: BigInt(t.topicId), name: t.name })),
		alignments: d.alignments.map((a) => ({
			alignId: BigInt(a.alignId),
			topicId: BigInt(a.topicId),
			stdId: BigInt(a.stdId)
		}))
	}
}

const programsOf = (kind) => {
	if (kind === "studentWork") return [Con.callStudentWork, Con.loadStudentWork]
	if (kind === "bookings") return [Con.callBookings, Con.loadBookings]
	if (kind === "seasons") return [Con.callSeasons, Con.loadSeasons]
	return [Con.callAlignments, Con.loadAlignments]
}

const [callProg, loadProg] = programsOf(req.kind)

const admin = new pg.Client({
	host: process.env.PGHOST,
	port: Number(process.env.PGPORT),
	user: process.env.PGUSER,
	database: req.db
})
await admin.connect()

const formatCell = (cell) =>
	cell === null
		? "NULL"
		: typeof cell === "string" || typeof cell === "number" || typeof cell === "boolean" || typeof cell === "bigint"
			? String(cell)
			: JSON.stringify(cell)

const snapshotTables = async () => {
	const out = []
	for (const sql of req.tableSqls) {
		const res = await admin.query({ text: sql, rowMode: "array" })
		out.push(res.rows.map((row) => row.map(formatCell).join("|")))
	}
	return out
}

const runSeed = async () => {
	if (req.standards && req.standards.length > 0) {
		const pubLayer = mkLayer(Pub.pub_app, req.db)
		const r = await runWith(
			pubLayer,
			G.write(
				Pub.saveStandards,
				{ rows: req.standards.map((s) => ({ stdId: BigInt(s.stdId), label: s.label })) },
				pubWho
			)
		)
		if (r._tag !== "Success") {
			throw new Error("seed standards failed: " + JSON.stringify(normRefusal(r.failure)))
		}
	}
	if (req.seed) {
		const conLayer = mkLayer(Con.con_app, req.db)
		const r = await runWith(conLayer, G.write(callProg, toDoc(req.kind, req.seed), conWho))
		if (r._tag !== "Success") {
			throw new Error("seed doc failed: " + JSON.stringify(normRefusal(r.failure)))
		}
	}
}

try {
	await runSeed()
	const oracleLayer = mkLayer(Con.con_app, req.db)
	const oracleVerdicts = []
	for (const doc of req.docs) {
		const r = await runWith(oracleLayer, G.write(callProg, toDoc(req.kind, doc), conWho))
		oracleVerdicts.push(r._tag === "Success" ? { kind: "Applied" } : normRefusal(r.failure))
	}
	const oracleTables = await snapshotTables()

	await admin.query(req.resetSql)
	await runSeed()
	const loadLayer = mkLayer(Con.con_app, req.db)
	const loadRes = await runWith(
		loadLayer,
		G.load(loadProg, {}, req.docs.map((d) => toDoc(req.kind, d)), conWho)
	)
	if (loadRes._tag !== "Success") {
		throw new Error("load failed: " + JSON.stringify(normRefusal(loadRes.failure)))
	}
	const loadVerdicts = loadRes.success.documents.map((d) =>
		d.tag === "Applied" ? { kind: "Applied" } : normRefusal(d.refusal)
	)
	const loadTables = await snapshotTables()
	console.log(JSON.stringify({ oracleVerdicts, loadVerdicts, oracleTables, loadTables }))
} finally {
	await admin.end().catch(() => {})
}
`

interface LoadSqlMeta {
	readonly loginName: string
	readonly prologueText: string
	readonly prologueParamCount: number
	readonly callGateUtility: string
	readonly dbRole: string
	readonly contractId: string
	readonly advice: string
	readonly applyText: string
	readonly studentsCopy: string
	readonly attemptsCopy: string
	readonly tagsCopy: string
}

interface EnvSession {
	readonly checkoutDir: string
	readonly dir: string
	readonly member: PgMember
	readonly db: string
	readonly admin: Pg.Client
	readonly resetSql: string
	readonly pubRoot: string
	readonly conRoot: string
	readonly advice: "on" | "off"
	readonly loadMeta: LoadSqlMeta
}

const metadataScript = (dir: string): string => `import * as Con from "${dir}/consumer.schema.g.js"
const p = Con.loadStudentWork
const call = p.calls.loader
const findCopy = (pred) => {
	const found = p.stagingTables.find((t) => pred(t.copy))
	if (!found) throw new Error("missing staging table in " + JSON.stringify(p.stagingTables.map((t) => t.copy)))
	return found.copy
}
console.log(JSON.stringify({
	loginName: Con.con_app.name,
	prologueText: Con.con_app.prologue.text,
	prologueParamCount: String(Con.con_app.prologue.params.length),
	callGateUtility: Con.con_app.callGate.utility,
	dbRole: Con.con_app.roles.loader.dbRole,
	contractId: Con.con_app.contractId,
	advice: call.statement.advice,
	applyText: call.statement.text,
	studentsCopy: findCopy((s) => !s.includes('"bonus"') && !s.includes('"tagId"')),
	attemptsCopy: findCopy((s) => s.includes('"bonus"')),
	tagsCopy: findCopy((s) => s.includes('"tagId"'))
}))
`

class PgQueryFailure extends Data.TaggedError("PgQueryFailure")<{
	readonly code: string
	readonly detail: string
}> {}

const readStringField = (obj: Json, key: string): string => {
	const found = memberAt(obj, key)
	if (Option.isNone(found)) {
		return assert.fail(`missing field ${key}`)
	}
	return typeof found.value === "string" ? found.value : assert.fail(`field ${key} not a string`)
}

const parseMeta = (text: string): LoadSqlMeta => {
	const parsed = parseJson(text)
	if (Option.isNone(parsed)) {
		return assert.fail(`metadata JSON unreadable: ${text}`)
	}
	if (!isObject(parsed.value)) {
		return assert.fail("metadata not an object")
	}
	return {
		loginName: readStringField(parsed.value, "loginName"),
		prologueText: readStringField(parsed.value, "prologueText"),
		prologueParamCount: Number(readStringField(parsed.value, "prologueParamCount")),
		callGateUtility: readStringField(parsed.value, "callGateUtility"),
		dbRole: readStringField(parsed.value, "dbRole"),
		contractId: readStringField(parsed.value, "contractId"),
		advice: readStringField(parsed.value, "advice"),
		applyText: readStringField(parsed.value, "applyText"),
		studentsCopy: readStringField(parsed.value, "studentsCopy"),
		attemptsCopy: readStringField(parsed.value, "attemptsCopy"),
		tagsCopy: readStringField(parsed.value, "tagsCopy")
	}
}

const resetTablesSql = (pubRoot: string, conRoot: string): string =>
	Arr.join(
		rowsEmptied([
			`"${conRoot}"."Attempt"`,
			`"${conRoot}"."Tag"`,
			`"${conRoot}"."Student"`,
			`"${conRoot}"."Booking"`,
			`"${conRoot}"."Season"`,
			`"${conRoot}"."Alignment"`,
			`"${conRoot}"."Topic"`,
			`"${pubRoot}"."Standard"`,
			`"__grizzle__${conRoot}".plan_verdict`,
			`"__grizzle__${conRoot}".binding_lease`,
			`"__grizzle__${pubRoot}".plan_verdict`,
			`"__grizzle__${pubRoot}".binding_lease`
		]),
		";\n"
	)

const connectSuperuser = (member: PgMember, database: string, needKey: string) =>
	Effect.acquireRelease(
		Effect.tryPromise({
			try: () => {
				const client = new Pg.Client({
					host: member.socket,
					port: member.port,
					user: bootstrapSuperuser(),
					database
				})
				return client.connect().then(() => client)
			},
			catch: (cause) =>
				NeedFailed.make({ need: needKey, message: `superuser connect failed: ${String(cause)}` })
		}),
		(client) => Effect.ignore(Effect.promise(() => client.end()))
	)

const makeWorkerEnv = (advice: "on" | "off"): DatabaseNeed<EnvSession> => {
	const key = `test/pg/run/load-sequences-overlaps-imports.test.ts#env-${advice} ${empty.key}`
	const failNeed = <A, E, R>(eff: Effect.Effect<A, E, R>, phase: string) =>
		eff.pipe(
			Effect.mapError((cause) =>
				NeedFailed.make({ need: key, message: `${phase}: ${String(cause)}` })
			)
		)
	return {
		key,
		template: empty,
		budget: templateBudgetMillis,
		runNeeds: [],
		open: Effect.map(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const checkoutOpen = yield* Checkout.dir.open
				const checkoutDir = yield* checkoutOpen
				const opened = yield* empty.open
				const dbClone = yield* opened.clone
				const pubRoot = rootForDb("L09P", dbClone.name)
				const conRoot = rootForDb("L09C", dbClone.name)
				const dir = yield* failNeed(
					fs.makeTempDirectoryScoped({ prefix: `grizzle-l09-${advice}-` }),
					"mktemp"
				)
				yield* failNeed(fs.symlink(`${checkoutDir}/node_modules`, `${dir}/node_modules`), "symlink")
				yield* failNeed(
					fs.writeFileString(`${dir}/grizzle.config.ts`, configText(advice)),
					"write config"
				)
				yield* failNeed(
					fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchemaText(pubRoot)),
					"write publisher"
				)
				yield* failNeed(
					fs.writeFileString(`${dir}/consumer.schema.ts`, consumerSchemaText(conRoot)),
					"write consumer"
				)
				yield* failNeed(
					fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchemaText),
					"write grants"
				)
				yield* Effect.addFinalizer(() =>
					Effect.ignore(
						Effect.gen(function* () {
							yield* dropRoles(dbClone.member, dbClone.name, conRoot)
							yield* dropRoles(dbClone.member, dbClone.name, pubRoot)
						})
					)
				)
				const drafted = yield* failNeed(
					grizzleSubprocess(
						checkoutDir,
						dir,
						["migrate", "new", "grizzle.config.ts", "init"],
						dbClone.member,
						dbClone.name,
						asSuperuser
					),
					"migrate new"
				)
				if (drafted.status !== 0) {
					return yield* NeedFailed.make({
						need: key,
						message: `migrate new failed: ${Arr.join(drafted.lines, "; ")}`
					})
				}
				const gen = yield* failNeed(
					grizzleSubprocess(
						checkoutDir,
						dir,
						["generate", "grizzle.config.ts"],
						dbClone.member,
						dbClone.name,
						asSuperuser
					),
					"generate"
				)
				if (gen.status !== 0) {
					return yield* NeedFailed.make({
						need: key,
						message: `generate failed: ${Arr.join(gen.lines, "; ")}`
					})
				}
				const migrated = yield* failNeed(
					grizzleSubprocess(
						checkoutDir,
						dir,
						["migrate", "grizzle.config.ts", "--lock-wait", "2"],
						dbClone.member,
						dbClone.name,
						asSuperuser
					),
					"migrate"
				)
				if (migrated.status !== 0) {
					return yield* NeedFailed.make({
						need: key,
						message: `migrate failed: ${Arr.join(migrated.lines, "; ")}`
					})
				}
				const metaRes = yield* failNeed(
					node(dir, metadataScript(dir), [], dbClone.member, dbClone.name, asSuperuser),
					"meta script"
				)
				if (metaRes.status !== 0) {
					return yield* NeedFailed.make({
						need: key,
						message: `meta script failed: ${Arr.join(metaRes.lines, "; ")}`
					})
				}
				const loadMeta = parseMeta(Arr.join(metaRes.lines, "\n"))
				const admin = yield* connectSuperuser(dbClone.member, dbClone.name, key)
				const resetSql = resetTablesSql(pubRoot, conRoot)
				const reset = Effect.tryPromise({
					try: () => admin.query(resetSql),
					catch: (cause) =>
						NeedFailed.make({ need: key, message: `reset failed: ${String(cause)}` })
				}).pipe(Effect.asVoid)
				return {
					session: {
						checkoutDir,
						dir,
						member: dbClone.member,
						db: dbClone.name,
						admin,
						resetSql,
						pubRoot,
						conRoot,
						advice,
						loadMeta
					},
					reset
				}
			}),
			({ session, reset }) => Effect.as(reset, session)
		)
	}
}

const envOn = makeWorkerEnv("on")
const envOff = makeWorkerEnv("off")

const formatCell = (cell: unknown): string =>
	cell === null
		? "NULL"
		: typeof cell === "string" ||
			  typeof cell === "number" ||
			  typeof cell === "boolean" ||
			  typeof cell === "bigint"
			? String(cell)
			: JSON.stringify(cell)

const queryRows = (client: Pg.Client, sql: string): Effect.Effect<ReadonlyArray<string>> =>
	Effect.promise(() =>
		client
			.query({ text: sql, rowMode: "array" })
			.then((res) =>
				Arr.map(res.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, formatCell), "|"))
			)
	)

const runDiff = (
	env: EnvSession,
	payload: Readonly<Record<string, unknown>>,
	tableSqls: ReadonlyArray<string>
) =>
	Effect.gen(function* () {
		const res = yield* Effect.orDie(
			node(
				env.dir,
				runnerSource(env.checkoutDir, env.dir),
				[JSON.stringify({ ...payload, db: env.db, resetSql: env.resetSql, tableSqls })],
				env.member,
				env.db,
				asSuperuser
			)
		)
		assert.equal(res.status, 0, `runner exited ${String(res.status)}: ${Arr.join(res.lines, "; ")}`)
		const printed = printedJson(res)
		if (!isObject(printed)) {
			return assert.fail("runner output is not an object")
		}
		const ov = memberAt(printed, "oracleVerdicts").pipe(
			Option.filter(isArray),
			Option.map((a) => a.items)
		)
		const lv = memberAt(printed, "loadVerdicts").pipe(
			Option.filter(isArray),
			Option.map((a) => a.items)
		)
		const ot = memberAt(printed, "oracleTables").pipe(
			Option.filter(isArray),
			Option.map((a) => a.items)
		)
		const lt = memberAt(printed, "loadTables").pipe(
			Option.filter(isArray),
			Option.map((a) => a.items)
		)
		if (Option.isNone(ov) || Option.isNone(lv) || Option.isNone(ot) || Option.isNone(lt)) {
			return assert.fail("runner output missing verdicts or tables")
		}
		return {
			oracleVerdicts: ov.value,
			loadVerdicts: lv.value,
			oracleTables: ot.value,
			loadTables: lt.value
		}
	})

const verdictConstraint = (v: Json): Option.Option<string> =>
	memberAt(v, "constraint").pipe(Option.filter((x): x is string => typeof x === "string"))

const verdictKind = (v: Json): string =>
	memberAt(v, "kind").pipe(
		Option.filter((x): x is string => typeof x === "string"),
		Option.getOrElse(() => "")
	)

const verdictKeyCount = (v: Json): number =>
	memberAt(v, "keys").pipe(
		Option.filter(isArray),
		Option.map((a) => a.items.length),
		Option.getOrElse(() => 0)
	)

/** Deduplicates items by a canonical string key while preserving first-seen order. */
const dedupeByKey = <A>(items: ReadonlyArray<A>, keyOf: (a: A) => string): ReadonlyArray<A> => {
	const seen = new Set<string>()
	const out: Array<A> = []
	for (const item of items) {
		const k = keyOf(item)
		if (!seen.has(k)) {
			seen.add(k)
			out.push(item)
		}
	}
	return out
}

interface StudentRow {
	readonly studentId: number
}

interface AttemptRow {
	readonly studentId: number
	readonly pos: number
	readonly score: number
	readonly bonus: boolean
}

interface TagRow {
	readonly studentId: number
	readonly tagId: number
	readonly weight: number
}

interface StudentDoc {
	readonly students: ReadonlyArray<StudentRow>
	readonly attempts: ReadonlyArray<AttemptRow>
	readonly tags: ReadonlyArray<TagRow>
}

interface StudentBatch {
	readonly seed: StudentDoc
	readonly docs: ReadonlyArray<StudentDoc>
}

const studentDocGen: Gen<StudentDoc> = (source) => {
	const students = dedupeByKey(
		source.draw(array((s) => ({ studentId: s.draw(int(1, 3)) }), { min: 0, max: 2 })),
		(r) => String(r.studentId)
	)
	const attempts = dedupeByKey(
		source.draw(
			array(
				(s) => ({
					studentId: s.draw(int(1, 3)),
					pos: s.draw(int(0, 4)),
					score: s.draw(int(-15, 40)),
					bonus: s.draw(boolean)
				}),
				{ min: 0, max: 4 }
			)
		),
		(r) => `${String(r.studentId)}|${String(r.pos)}|${String(r.score)}|${String(r.bonus)}`
	)
	const tags = dedupeByKey(
		source.draw(
			array(
				(s) => ({
					studentId: s.draw(int(1, 3)),
					tagId: s.draw(int(1, 4)),
					weight: s.draw(int(-10, 25))
				}),
				{ min: 0, max: 3 }
			)
		),
		(r) => `${String(r.studentId)}|${String(r.tagId)}|${String(r.weight)}`
	)
	return { students, attempts, tags }
}

const studentSeedGen: Gen<StudentDoc> = (source) => {
	const nOwners = source.draw(int(0, 2))
	const students: Array<StudentRow> = []
	const attempts: Array<AttemptRow> = []
	const tags: Array<TagRow> = []
	for (let id = 1; id <= nOwners; id += 1) {
		students.push({ studentId: id })
		const cnt = source.draw(int(0, 2))
		for (let pos = 0; pos < cnt; pos += 1) {
			attempts.push({
				studentId: id,
				pos,
				score: source.draw(int(-10, 30)),
				bonus: source.draw(boolean)
			})
		}
		if (source.draw(boolean)) {
			tags.push({ studentId: id, tagId: 1, weight: source.draw(int(-5, 15)) })
		}
	}
	return { students, attempts, tags }
}

const studentBatchPlain: Gen<StudentBatch> = (source) => ({
	seed: source.draw(studentSeedGen),
	docs: source.draw(array(studentDocGen, { min: 1, max: 5 }))
})

const studentSituations = [
	"clean multi-doc sequence chain",
	"sequence gap refused",
	"sequence missing owner refused",
	"counted missing owner refused",
	"identical replay across docs",
	"differing replay refused",
	"dependent doc unlocked after earlier refusal"
] as const

type StudentSituation = (typeof studentSituations)[number]

const studentBatchSpace = aimed<StudentBatch, StudentSituation>(studentBatchPlain, {
	"clean multi-doc sequence chain": (s) => {
		const id = s.draw(int(1, 3))
		const s0 = s.draw(int(1, 20))
		const s1 = s.draw(int(1, 20))
		const s2 = s.draw(int(1, 20))
		return {
			seed: { students: [], attempts: [], tags: [] },
			docs: [
				{
					students: [{ studentId: id }],
					attempts: [{ studentId: id, pos: 0, score: s0, bonus: true }],
					tags: [{ studentId: id, tagId: 1, weight: 5 }]
				},
				{
					students: [],
					attempts: [
						{ studentId: id, pos: 1, score: s1, bonus: false },
						{ studentId: id, pos: 2, score: s2, bonus: true }
					],
					tags: [{ studentId: id, tagId: 2, weight: 7 }]
				}
			]
		}
	},
	"sequence gap refused": (s) => {
		const id = s.draw(int(1, 3))
		return {
			seed: { students: [{ studentId: id }], attempts: [], tags: [] },
			docs: [
				{
					students: [],
					attempts: [
						{ studentId: id, pos: 0, score: 10, bonus: false },
						{ studentId: id, pos: 2, score: 20, bonus: true }
					],
					tags: []
				}
			]
		}
	},
	"sequence missing owner refused": (s) => {
		const id = s.draw(int(1, 3))
		return {
			seed: { students: [], attempts: [], tags: [] },
			docs: [
				{
					students: [],
					attempts: [{ studentId: id, pos: 0, score: 12, bonus: true }],
					tags: []
				}
			]
		}
	},
	"counted missing owner refused": (s) => {
		const id = s.draw(int(1, 3))
		return {
			seed: { students: [], attempts: [], tags: [] },
			docs: [
				{
					students: [],
					attempts: [],
					tags: [{ studentId: id, tagId: 1, weight: 4 }]
				}
			]
		}
	},
	"identical replay across docs": (s) => {
		const id = s.draw(int(1, 3))
		const sc = s.draw(int(1, 30))
		return {
			seed: { students: [{ studentId: id }], attempts: [], tags: [] },
			docs: [
				{
					students: [],
					attempts: [{ studentId: id, pos: 0, score: sc, bonus: true }],
					tags: [{ studentId: id, tagId: 1, weight: 3 }]
				},
				{
					students: [],
					attempts: [
						{ studentId: id, pos: 0, score: sc, bonus: true },
						{ studentId: id, pos: 1, score: sc + 5, bonus: false }
					],
					tags: [
						{ studentId: id, tagId: 1, weight: 3 },
						{ studentId: id, tagId: 2, weight: 9 }
					]
				}
			]
		}
	},
	"differing replay refused": (s) => {
		const id = s.draw(int(1, 3))
		const sc = s.draw(int(1, 20))
		return {
			seed: {
				students: [{ studentId: id }],
				attempts: [{ studentId: id, pos: 0, score: sc, bonus: false }],
				tags: []
			},
			docs: [
				{
					students: [],
					attempts: [{ studentId: id, pos: 0, score: sc + 1, bonus: true }],
					tags: []
				}
			]
		}
	},
	"dependent doc unlocked after earlier refusal": (s) => {
		const id = s.draw(int(1, 3))
		const sc = s.draw(int(1, 25))
		return {
			seed: { students: [{ studentId: id }], attempts: [], tags: [] },
			docs: [
				{
					students: [],
					attempts: [
						{ studentId: id, pos: 0, score: sc, bonus: true },
						{ studentId: id, pos: 3, score: sc, bonus: false }
					],
					tags: []
				},
				{
					students: [],
					attempts: [{ studentId: id, pos: 0, score: sc + 2, bonus: true }],
					tags: []
				}
			]
		}
	}
})

/**
 * Property 1: `g.load` matches `g.call` document-for-document and accumulator-for-accumulator over
 * positioned `g.sequence`, unpositioned `g.counted`, and count/sum/max/filtered `g.fold` under `planAdvice: "on"`.
 */
export const loadMatchesCallOnSequencesCountedFolds = property.explore(studentBatchSpace, {
	needs: { env: envOn },
	check:
		({ env: envNeed }, c: Case<StudentSituation>) =>
		(batch: StudentBatch) =>
			Effect.gen(function* () {
				const env = yield* envNeed
				const stSql = `SELECT "studentId", "attemptCount", "totalScore", "bestScore", "bonusCount", "tagCount", "tagWeight" FROM "${env.conRoot}"."Student" ORDER BY "studentId"`
				const atSql = `SELECT "studentId", "pos", "score", "bonus" FROM "${env.conRoot}"."Attempt" ORDER BY "studentId", "pos"`
				const tgSql = `SELECT "studentId", "tagId", "weight" FROM "${env.conRoot}"."Tag" ORDER BY "studentId", "tagId"`
				const { oracleVerdicts, loadVerdicts, oracleTables, loadTables } = yield* runDiff(
					env,
					{
						kind: "studentWork",
						standards: [],
						seed: batch.seed,
						docs: batch.docs
					},
					[stSql, atSql, tgSql]
				)
				assert.deepEqual(
					loadVerdicts,
					oracleVerdicts,
					"loadStudentWork document verdicts match callStudentWork"
				)
				assert.deepEqual(
					loadTables,
					oracleTables,
					"Student accumulators, Attempt, and Tag rows match row-for-row"
				)
				const appliedCount = Arr.filter(oracleVerdicts, (v) => verdictKind(v) === "Applied").length
				if (
					appliedCount >= 2 &&
					batch.docs.length >= 2 &&
					Arr.some(batch.docs, (d) => d.attempts.length > 0 && d.students.length === 0)
				) {
					c.note("clean multi-doc sequence chain")
				}
				for (let i = 0; i < oracleVerdicts.length; i += 1) {
					const v = oracleVerdicts[i]
					const doc = batch.docs[i]
					if (v === undefined || doc === undefined) {
						continue
					}
					const con = verdictConstraint(v)
					if (Option.isSome(con)) {
						if (Str.includes("studentAttempts")(con.value)) {
							const hasOwner =
								Arr.some(batch.seed.students, (s) =>
									Arr.some(doc.attempts, (a) => a.studentId === s.studentId)
								) ||
								Arr.some(doc.students, (s) =>
									Arr.some(doc.attempts, (a) => a.studentId === s.studentId)
								)
							c.note(hasOwner ? "sequence gap refused" : "sequence missing owner refused")
						}
						if (Str.includes("studentTags")(con.value)) {
							c.note("counted missing owner refused")
						}
						if (Str.includes("Attempt")(con.value) && !Str.includes("studentAttempts")(con.value)) {
							c.note("differing replay refused")
						}
					}
				}
				if (
					batch.docs.length >= 2 &&
					verdictKind(oracleVerdicts[0] ?? jsonNull) === "Applied" &&
					verdictKind(oracleVerdicts[1] ?? jsonNull) === "Applied" &&
					Arr.some(batch.docs[0]?.attempts ?? [], (a0) =>
						Arr.some(
							batch.docs[1]?.attempts ?? [],
							(a1) => a0.studentId === a1.studentId && a0.pos === a1.pos && a0.score === a1.score
						)
					)
				) {
					c.note("identical replay across docs")
				}
				if (
					batch.docs.length >= 2 &&
					verdictKind(oracleVerdicts[0] ?? jsonNull) === "Refused" &&
					verdictKind(oracleVerdicts[1] ?? jsonNull) === "Applied" &&
					(batch.docs[1]?.attempts.length ?? 0) > 0
				) {
					c.note("dependent doc unlocked after earlier refusal")
				}
			}),
	oracle: {
		kind: "second-implementation",
		name: "callStudentWork (g.call) applied document-by-document in document order on PG 19"
	},
	kept: [],
	kills: []
})

interface DateSpan {
	readonly start: number
	readonly end: number
}

interface BookingRow {
	readonly bookingId: number
	readonly room: number
	readonly stay: DateSpan
	readonly note: string
}

interface SeasonRow {
	readonly seasonId: number
	readonly span: DateSpan
	readonly note: string
}

interface OverlapBatch {
	readonly table: "bookings" | "seasons"
	readonly seedBookings: ReadonlyArray<BookingRow>
	readonly bookingDocs: ReadonlyArray<Readonly<{ rows: ReadonlyArray<BookingRow> }>>
	readonly seedSeasons: ReadonlyArray<SeasonRow>
	readonly seasonDocs: ReadonlyArray<Readonly<{ rows: ReadonlyArray<SeasonRow> }>>
}

const spanGen: Gen<DateSpan> = (source) => {
	const off = source.draw(int(0, 8))
	const len = source.draw(int(1, 4))
	return { start: baseEpochDay + off, end: baseEpochDay + off + len }
}

const notes = ["a", "b", "c"] as const

const bookingDocGen: Gen<Readonly<{ rows: ReadonlyArray<BookingRow> }>> = (source) => ({
	rows: dedupeByKey(
		source.draw(
			array(
				(s) => ({
					bookingId: s.draw(int(1, 7)),
					room: s.draw(int(1, 2)),
					stay: s.draw(spanGen),
					note: s.draw(element(notes))
				}),
				{ min: 0, max: 4 }
			)
		),
		(b) =>
			`${String(b.bookingId)}|${String(b.room)}|${String(b.stay.start)}|${String(b.stay.end)}|${b.note}`
	)
})

const seasonDocGen: Gen<Readonly<{ rows: ReadonlyArray<SeasonRow> }>> = (source) => ({
	rows: dedupeByKey(
		source.draw(
			array(
				(s) => ({
					seasonId: s.draw(int(1, 6)),
					span: s.draw(spanGen),
					note: s.draw(element(notes))
				}),
				{ min: 0, max: 4 }
			)
		),
		(s) => `${String(s.seasonId)}|${String(s.span.start)}|${String(s.span.end)}|${s.note}`
	)
})

const overlapPlainGen: Gen<OverlapBatch> = (source) => {
	const isBookings = source.draw(boolean)
	if (isBookings) {
		const hasSeed = source.draw(boolean)
		const seedBookings: ReadonlyArray<BookingRow> = hasSeed
			? [
					{
						bookingId: 100,
						room: 1,
						stay: { start: baseEpochDay + 1, end: baseEpochDay + 4 },
						note: "a"
					}
				]
			: []
		return {
			table: "bookings",
			seedBookings,
			bookingDocs: source.draw(array(bookingDocGen, { min: 1, max: 5 })),
			seedSeasons: [],
			seasonDocs: []
		}
	}
	const hasSeed = source.draw(boolean)
	const seedSeasons: ReadonlyArray<SeasonRow> = hasSeed
		? [{ seasonId: 100, span: { start: baseEpochDay + 1, end: baseEpochDay + 4 }, note: "a" }]
		: []
	return {
		table: "seasons",
		seedBookings: [],
		bookingDocs: [],
		seedSeasons,
		seasonDocs: source.draw(array(seasonDocGen, { min: 1, max: 5 }))
	}
}

const overlapSituations = [
	"adjacent touching ranges applied",
	"stored overlap refused",
	"cross-doc overlap refused",
	"within-doc 3-row chain exact detail",
	"zero-equal overlap refused",
	"same-pk replay vs overlap precedence",
	"later doc succeeds after earlier overlapping doc refused"
] as const

type OverlapSituation = (typeof overlapSituations)[number]

const overlapBatchSpace = aimed<OverlapBatch, OverlapSituation>(overlapPlainGen, {
	"adjacent touching ranges applied": (s) => {
		const d = baseEpochDay + s.draw(int(0, 4))
		return {
			table: "bookings",
			seedBookings: [],
			bookingDocs: [
				{
					rows: [
						{ bookingId: 1, room: 1, stay: { start: d, end: d + 2 }, note: "a" },
						{ bookingId: 2, room: 1, stay: { start: d + 2, end: d + 5 }, note: "b" }
					]
				},
				{
					rows: [{ bookingId: 3, room: 1, stay: { start: d + 5, end: d + 7 }, note: "c" }]
				}
			],
			seedSeasons: [],
			seasonDocs: []
		}
	},
	"stored overlap refused": (s) => {
		const d = baseEpochDay + s.draw(int(0, 3))
		return {
			table: "bookings",
			seedBookings: [{ bookingId: 10, room: 1, stay: { start: d, end: d + 4 }, note: "a" }],
			bookingDocs: [
				{ rows: [{ bookingId: 11, room: 1, stay: { start: d + 2, end: d + 6 }, note: "b" }] }
			],
			seedSeasons: [],
			seasonDocs: []
		}
	},
	"cross-doc overlap refused": (s) => {
		const d = baseEpochDay + s.draw(int(0, 3))
		return {
			table: "bookings",
			seedBookings: [],
			bookingDocs: [
				{ rows: [{ bookingId: 1, room: 1, stay: { start: d, end: d + 4 }, note: "a" }] },
				{ rows: [{ bookingId: 2, room: 1, stay: { start: d + 2, end: d + 6 }, note: "b" }] }
			],
			seedSeasons: [],
			seasonDocs: []
		}
	},
	"within-doc 3-row chain exact detail": (s) => {
		const d = baseEpochDay + s.draw(int(0, 3))
		return {
			table: "bookings",
			seedBookings: [],
			bookingDocs: [
				{
					rows: [
						{ bookingId: 1, room: 1, stay: { start: d, end: d + 4 }, note: "a" },
						{ bookingId: 2, room: 1, stay: { start: d + 2, end: d + 8 }, note: "b" },
						{ bookingId: 3, room: 1, stay: { start: d + 6, end: d + 10 }, note: "c" }
					]
				}
			],
			seedSeasons: [],
			seasonDocs: []
		}
	},
	"zero-equal overlap refused": (s) => {
		const d = baseEpochDay + s.draw(int(0, 3))
		return {
			table: "seasons",
			seedBookings: [],
			bookingDocs: [],
			seedSeasons: [{ seasonId: 10, span: { start: d, end: d + 4 }, note: "a" }],
			seasonDocs: [{ rows: [{ seasonId: 11, span: { start: d + 1, end: d + 3 }, note: "b" }] }]
		}
	},
	"same-pk replay vs overlap precedence": (s) => {
		const d = baseEpochDay + s.draw(int(0, 3))
		return {
			table: "bookings",
			seedBookings: [
				{ bookingId: 1, room: 1, stay: { start: d, end: d + 4 }, note: "a" },
				{ bookingId: 2, room: 1, stay: { start: d + 4, end: d + 8 }, note: "b" }
			],
			bookingDocs: [
				{ rows: [{ bookingId: 1, room: 1, stay: { start: d, end: d + 4 }, note: "a" }] },
				{ rows: [{ bookingId: 1, room: 1, stay: { start: d + 3, end: d + 6 }, note: "c" }] }
			],
			seedSeasons: [],
			seasonDocs: []
		}
	},
	"later doc succeeds after earlier overlapping doc refused": (s) => {
		const d = baseEpochDay + s.draw(int(0, 3))
		return {
			table: "bookings",
			seedBookings: [{ bookingId: 10, room: 1, stay: { start: d, end: d + 3 }, note: "a" }],
			bookingDocs: [
				{
					rows: [
						{ bookingId: 1, room: 1, stay: { start: d + 1, end: d + 5 }, note: "b" },
						{ bookingId: 2, room: 1, stay: { start: d + 6, end: d + 9 }, note: "c" }
					]
				},
				{ rows: [{ bookingId: 3, room: 1, stay: { start: d + 7, end: d + 10 }, note: "a" }] }
			],
			seedSeasons: [],
			seasonDocs: []
		}
	}
})

/**
 * Property 2: `g.load` matches `g.call` document-for-document (including exact violating PKs on 3-row within-document
 * chains and `23505` vs `23P01` precedence) over `WITHOUT OVERLAPS` keys with and without equality columns.
 */
export const loadMatchesCallOnOverlapKeys = property.explore(overlapBatchSpace, {
	needs: { env: envOn },
	check:
		({ env: envNeed }, c: Case<OverlapSituation>) =>
		(batch: OverlapBatch) =>
			Effect.gen(function* () {
				const env = yield* envNeed
				const isBookings = batch.table === "bookings"
				const sql = isBookings
					? `SELECT "bookingId", "room", "stay"::text, "note" FROM "${env.conRoot}"."Booking" ORDER BY "bookingId"`
					: `SELECT "seasonId", "span"::text, "note" FROM "${env.conRoot}"."Season" ORDER BY "seasonId"`
				const { oracleVerdicts, loadVerdicts, oracleTables, loadTables } = yield* runDiff(
					env,
					{
						kind: batch.table,
						standards: [],
						seed: isBookings ? { rows: batch.seedBookings } : { rows: batch.seedSeasons },
						docs: isBookings ? batch.bookingDocs : batch.seasonDocs
					},
					[sql]
				)
				assert.deepEqual(
					loadVerdicts,
					oracleVerdicts,
					`load ${batch.table} document verdicts match g.call`
				)
				assert.deepEqual(
					loadTables,
					oracleTables,
					`${batch.table} final table contents match row-for-row`
				)
				if (isBookings) {
					const allApplied = Arr.every(oracleVerdicts, (v) => verdictKind(v) === "Applied")
					if (allApplied && batch.bookingDocs.length >= 2) {
						c.note("adjacent touching ranges applied")
					}
					for (let i = 0; i < oracleVerdicts.length; i += 1) {
						const v = oracleVerdicts[i]
						const doc = batch.bookingDocs[i]
						if (v === undefined || doc === undefined) {
							continue
						}
						const con = verdictConstraint(v)
						if (Option.isSome(con) && Str.includes("bookingWindow")(con.value)) {
							if (batch.seedBookings.length > 0 && i === 0) {
								c.note("stored overlap refused")
							}
							if (i > 0 && verdictKind(oracleVerdicts[0] ?? jsonNull) === "Applied") {
								c.note("cross-doc overlap refused")
							}
							if (doc.rows.length >= 3 && verdictKeyCount(v) === 1) {
								c.note("within-doc 3-row chain exact detail")
							}
						}
						if (
							Option.isSome(con) &&
							Str.includes("Booking")(con.value) &&
							!Str.includes("bookingWindow")(con.value)
						) {
							c.note("same-pk replay vs overlap precedence")
						}
					}
					if (
						batch.bookingDocs.length >= 2 &&
						verdictKind(oracleVerdicts[0] ?? jsonNull) === "Refused" &&
						verdictKind(oracleVerdicts[1] ?? jsonNull) === "Applied" &&
						(batch.bookingDocs[1]?.rows.length ?? 0) > 0
					) {
						c.note("later doc succeeds after earlier overlapping doc refused")
					}
				} else if (
					Arr.some(oracleVerdicts, (v) =>
						Option.exists(verdictConstraint(v), (con) => Str.includes("seasonSpan")(con))
					)
				) {
					c.note("zero-equal overlap refused")
				}
			}),
	oracle: {
		kind: "second-implementation",
		name: "callBookings / callSeasons (g.call) applied document-by-document in document order on PG 19"
	},
	kept: [],
	kills: []
})

interface StandardSeed {
	readonly stdId: number
	readonly label: string
}

interface TopicRow {
	readonly topicId: number
	readonly name: string
}

interface AlignmentRow {
	readonly alignId: number
	readonly topicId: number
	readonly stdId: number
}

interface AlignmentDoc {
	readonly topics: ReadonlyArray<TopicRow>
	readonly alignments: ReadonlyArray<AlignmentRow>
}

interface ImportBatch {
	readonly advice: "on" | "off"
	readonly standards: ReadonlyArray<StandardSeed>
	readonly seed: AlignmentDoc
	readonly docs: ReadonlyArray<AlignmentDoc>
}

const alignmentDocGen: Gen<AlignmentDoc> = (source) => ({
	topics: dedupeByKey(
		source.draw(
			array((s) => ({ topicId: s.draw(int(1, 3)), name: s.draw(element(notes)) }), {
				min: 0,
				max: 2
			})
		),
		(t) => `${String(t.topicId)}|${t.name}`
	),
	alignments: dedupeByKey(
		source.draw(
			array(
				(s) => ({
					alignId: s.draw(int(1, 6)),
					topicId: s.draw(int(1, 4)),
					stdId: s.draw(int(1, 5))
				}),
				{ min: 0, max: 4 }
			)
		),
		(a) => `${String(a.alignId)}|${String(a.topicId)}|${String(a.stdId)}`
	)
})

const importPlainGen: Gen<ImportBatch> = (source) => {
	const advice: "on" | "off" = source.draw(boolean) ? "on" : "off"
	const stdCount = source.draw(int(1, 3))
	const standards: Array<StandardSeed> = []
	for (let id = 1; id <= stdCount; id += 1) {
		standards.push({ stdId: id, label: `std_${String(id)}` })
	}
	return {
		advice,
		standards,
		seed: { topics: [{ topicId: 1, name: "a" }], alignments: [] },
		docs: source.draw(array(alignmentDocGen, { min: 1, max: 5 }))
	}
}

const importSituations = [
	"advice on",
	"advice off",
	"import fk applied",
	"import fk missing publisher row refused",
	"local fk missing topic refused"
] as const

type ImportSituation = (typeof importSituations)[number]

const importBatchSpace = aimed<ImportBatch, ImportSituation>(importPlainGen, {
	"advice on": (s) => ({ ...s.draw(importPlainGen), advice: "on" }),
	"advice off": (s) => ({ ...s.draw(importPlainGen), advice: "off" }),
	"import fk applied": (s) => ({
		advice: s.draw(boolean) ? "on" : "off",
		standards: [{ stdId: 1, label: "std_1" }],
		seed: { topics: [{ topicId: 1, name: "a" }], alignments: [] },
		docs: [{ topics: [], alignments: [{ alignId: 1, topicId: 1, stdId: 1 }] }]
	}),
	"import fk missing publisher row refused": (s) => ({
		advice: s.draw(boolean) ? "on" : "off",
		standards: [{ stdId: 1, label: "std_1" }],
		seed: { topics: [{ topicId: 1, name: "a" }], alignments: [] },
		docs: [
			{ topics: [], alignments: [{ alignId: 1, topicId: 1, stdId: 1 }] },
			{ topics: [], alignments: [{ alignId: 2, topicId: 1, stdId: 99 }] }
		]
	}),
	"local fk missing topic refused": (s) => ({
		advice: s.draw(boolean) ? "on" : "off",
		standards: [{ stdId: 1, label: "std_1" }],
		seed: { topics: [], alignments: [] },
		docs: [{ topics: [], alignments: [{ alignId: 1, topicId: 99, stdId: 1 }] }]
	})
})

/**
 * Property 3: `g.load` matches `g.call` document-for-document over cross-installation closed-publisher
 * `BundleReference` foreign keys (`importReferences`) under both `planAdvice: "on"` and `planAdvice: "off"`.
 */
export const loadMatchesCallOnImportReferences = property.explore(importBatchSpace, {
	needs: { on: envOn, off: envOff },
	check:
		({ on, off }, c: Case<ImportSituation>) =>
		(batch: ImportBatch) =>
			Effect.gen(function* () {
				const env = batch.advice === "on" ? yield* on : yield* off
				c.note(batch.advice === "on" ? "advice on" : "advice off")
				const tSql = `SELECT "topicId", "name" FROM "${env.conRoot}"."Topic" ORDER BY "topicId"`
				const aSql = `SELECT "alignId", "topicId", "stdId" FROM "${env.conRoot}"."Alignment" ORDER BY "alignId"`
				const { oracleVerdicts, loadVerdicts, oracleTables, loadTables } = yield* runDiff(
					env,
					{
						kind: "alignments",
						standards: batch.standards,
						seed: batch.seed,
						docs: batch.docs
					},
					[tSql, aSql]
				)
				assert.deepEqual(
					loadVerdicts,
					oracleVerdicts,
					`loadAlignments (${batch.advice}) verdicts match callAlignments`
				)
				assert.deepEqual(loadTables, oracleTables, "Topic and Alignment rows match row-for-row")
				for (let i = 0; i < oracleVerdicts.length; i += 1) {
					const v = oracleVerdicts[i]
					const doc = batch.docs[i]
					if (v === undefined || doc === undefined) {
						continue
					}
					if (verdictKind(v) === "Applied" && doc.alignments.length > 0) {
						c.note("import fk applied")
					}
					const con = verdictConstraint(v)
					if (Option.isSome(con)) {
						if (Str.includes("alignStandard")(con.value)) {
							c.note("import fk missing publisher row refused")
						}
						if (Str.includes("alignTopic")(con.value)) {
							c.note("local fk missing topic refused")
						}
					}
				}
			}),
	oracle: {
		kind: "second-implementation",
		name: "callAlignments (g.call) applied document-by-document in document order on PG 19"
	},
	kept: [],
	kills: []
})

type WorkerSession = "a" | "b"

type ConcurrencyMode = "disjoint" | "overlapping-reversed"

interface ConcurrentLoadCase {
	readonly mode: ConcurrencyMode
	readonly aScore: number
	readonly bScore: number
	readonly aWeight1: number
	readonly aWeight2: number
	readonly bWeight1: number
	readonly bWeight2: number
}

const concurrentSituations = [
	"disjoint student units ran without waiting",
	"overlapping reversed student units serialized cleanly",
	"a move waited"
] as const

type ConcurrentSituation = (typeof concurrentSituations)[number]

const concurrentPlainGen: Gen<ConcurrentLoadCase> = (source) => ({
	mode: source.draw(boolean) ? "disjoint" : "overlapping-reversed",
	aScore: source.draw(int(1, 30)),
	bScore: source.draw(int(1, 30)),
	aWeight1: source.draw(int(1, 20)),
	aWeight2: source.draw(int(1, 20)),
	bWeight1: source.draw(int(1, 20)),
	bWeight2: source.draw(int(1, 20))
})

const concurrentSpace = aimed<ConcurrentLoadCase, ConcurrentSituation>(concurrentPlainGen, {
	"disjoint student units ran without waiting": (s) => ({
		...s.draw(concurrentPlainGen),
		mode: "disjoint"
	}),
	"overlapping reversed student units serialized cleanly": (s) => ({
		...s.draw(concurrentPlainGen),
		mode: "overlapping-reversed"
	}),
	"a move waited": (s) => ({
		...s.draw(concurrentPlainGen),
		mode: "overlapping-reversed"
	})
})

type LoadMove = "copy" | "apply" | "commit"

interface LoadMoveOutcome {
	readonly status: "ok" | "deadlock" | "error"
	readonly refusedCount: number
	readonly detail: string
}

const docsForSession = (c: ConcurrentLoadCase, who: WorkerSession): ReadonlyArray<StudentDoc> => {
	if (c.mode === "disjoint") {
		const sid = who === "a" ? 1 : 2
		const score = who === "a" ? c.aScore : c.bScore
		const weight = who === "a" ? c.aWeight1 : c.bWeight1
		return [
			{
				students: [],
				attempts: [
					{ studentId: sid, pos: 0, score, bonus: true },
					{ studentId: sid, pos: 1, score: score + 5, bonus: false }
				],
				tags: [{ studentId: sid, tagId: 1, weight }]
			}
		]
	}
	if (who === "a") {
		return [
			{
				students: [],
				attempts: [],
				tags: [
					{ studentId: 1, tagId: 10, weight: c.aWeight1 },
					{ studentId: 2, tagId: 10, weight: c.aWeight2 }
				]
			}
		]
	}
	return [
		{
			students: [],
			attempts: [],
			tags: [
				{ studentId: 2, tagId: 20, weight: c.bWeight2 },
				{ studentId: 1, tagId: 20, weight: c.bWeight1 }
			]
		}
	]
}

const pgErrorCode = (err: unknown): string => {
	if (err !== null && typeof err === "object" && "code" in err) {
		const code = err.code
		if (typeof code === "string") {
			return code
		}
	}
	return ""
}

const copyStreamsFor = (docs: ReadonlyArray<StudentDoc>) => {
	const students = kit.copy(
		docs,
		(d) => d.students,
		["students"],
		65_536,
		(row, c, p) => [c.int8(BigInt(row.studentId), Arr.append(p, "studentId"))]
	)
	const attempts = kit.copy(
		docs,
		(d) => d.attempts,
		["attempts"],
		65_536,
		(row, c, p) => [
			c.bool(row.bonus, Arr.append(p, "bonus")),
			c.natural(BigInt(row.pos), Arr.append(p, "pos")),
			c.int8(BigInt(row.score), Arr.append(p, "score")),
			c.int8(BigInt(row.studentId), Arr.append(p, "studentId"))
		]
	)
	const tags = kit.copy(
		docs,
		(d) => d.tags,
		["tags"],
		65_536,
		(row, c, p) => [
			c.int8(BigInt(row.studentId), Arr.append(p, "studentId")),
			c.int8(BigInt(row.tagId), Arr.append(p, "tagId")),
			c.int8(BigInt(row.weight), Arr.append(p, "weight"))
		]
	)
	if (students.tag !== "Encoded" || attempts.tag !== "Encoded" || tags.tag !== "Encoded") {
		return assert.fail("failed to encode COPY streams")
	}
	return { students: students.value, attempts: attempts.value, tags: tags.value }
}

const openWorkerClient = (member: PgMember, database: string, user: string) =>
	Effect.acquireRelease(
		Effect.gen(function* () {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user,
				database
			})
			yield* Effect.promise(() => client.connect())
			const pidRow = yield* Effect.promise(() =>
				client.query<{ readonly pid: number }>("SELECT pg_catalog.pg_backend_pid() AS pid")
			)
			const pid = pidRow.rows[0]?.pid ?? 0
			return { client, pid }
		}),
		({ client }) =>
			Effect.ignore(
				Effect.promise(() =>
					client
						.query("ROLLBACK")
						.catch(() => undefined)
						.then(() => client.end())
				)
			)
	)

const waitPattern = regex("^([0-9]+)\\|(.*)$")

const pgQuery = (
	client: Pg.Client,
	sql: string,
	params: ReadonlyArray<unknown>
): Effect.Effect<Pg.QueryResult, PgQueryFailure> =>
	Effect.tryPromise({
		try: () => (params.length === 0 ? client.query(sql) : client.query(sql, [...params])),
		catch: (err) => new PgQueryFailure({ code: pgErrorCode(err), detail: String(err) })
	})

const buildConcurrencyDriver = (env: EnvSession, c: ConcurrentLoadCase) =>
	Effect.gen(function* () {
		const aConn = yield* openWorkerClient(env.member, env.db, env.loadMeta.loginName)
		const bConn = yield* openWorkerClient(env.member, env.db, env.loadMeta.loginName)
		const aObs = yield* openWorkerClient(env.member, env.db, bootstrapSuperuser())
		const bObs = yield* openWorkerClient(env.member, env.db, bootstrapSuperuser())
		const pidToSession = (pid: number): Option.Option<WorkerSession> =>
			pid === aConn.pid ? Option.some("a") : pid === bConn.pid ? Option.some("b") : Option.none()
		const connOf = (s: WorkerSession) => (s === "a" ? aConn : bConn)
		const obsOf = (s: WorkerSession) => (s === "a" ? aObs : bObs)
		const resetSql = resetTablesSql(env.pubRoot, env.conRoot)
		const seedStudentsSql = `INSERT INTO "${env.conRoot}"."Student" ("studentId", "attemptCount", "totalScore", "bestScore", "bonusCount", "tagCount", "tagWeight") VALUES (1, 0, 0, -9223372036854775808, 0, 0, 0), (2, 0, 0, -9223372036854775808, 0, 0, 0)`

		const runMove = (session: WorkerSession, move: LoadMove): Effect.Effect<LoadMoveOutcome> =>
			Effect.gen(function* () {
				const { client, pid } = connOf(session)
				const meta = env.loadMeta
				const docs = docsForSession(c, session)
				if (move === "copy") {
					const streams = copyStreamsFor(docs)
					const copyIn = copyInOf(client)
					const memberBytes = Uint8Array.fromHex(meta.contractId)
					const prologueArgs: ReadonlyArray<unknown> =
						meta.prologueParamCount === 4
							? [meta.dbRole, "15000", "{}", memberBytes]
							: [meta.dbRole, "15000", "{}", meta.advice, memberBytes]
					const res = yield* pgQuery(client, "BEGIN ISOLATION LEVEL READ COMMITTED", []).pipe(
						Effect.andThen(pgQuery(client, meta.callGateUtility, [])),
						Effect.andThen(pgQuery(client, meta.prologueText, prologueArgs)),
						Effect.andThen(
							copyIn(meta.studentsCopy, streams.students).pipe(
								Effect.mapError((err) => new PgQueryFailure({ code: "", detail: String(err) }))
							)
						),
						Effect.andThen(
							copyIn(meta.attemptsCopy, streams.attempts).pipe(
								Effect.mapError((err) => new PgQueryFailure({ code: "", detail: String(err) }))
							)
						),
						Effect.andThen(
							copyIn(meta.tagsCopy, streams.tags).pipe(
								Effect.mapError((err) => new PgQueryFailure({ code: "", detail: String(err) }))
							)
						),
						Effect.result
					)
					if (Result.isSuccess(res)) {
						return { status: "ok", refusedCount: 0, detail: "" }
					}
					return {
						status: res.failure.code === "40P01" ? "deadlock" : "error",
						refusedCount: 0,
						detail: res.failure.detail
					}
				}
				if (move === "apply") {
					const res = yield* pgQuery(client, meta.applyText, []).pipe(
						Effect.onInterrupt(() =>
							Effect.scoped(
								Effect.gen(function* () {
									const { client: cancelClient } = yield* openWorkerClient(
										env.member,
										env.db,
										bootstrapSuperuser()
									)
									yield* Effect.promise(() =>
										cancelClient.query("SELECT pg_catalog.pg_cancel_backend($1)", [pid])
									)
								})
							).pipe(Effect.ignore)
						),
						Effect.result
					)
					if (Result.isSuccess(res)) {
						return { status: "ok", refusedCount: res.success.rows.length, detail: "" }
					}
					return {
						status: res.failure.code === "40P01" ? "deadlock" : "error",
						refusedCount: 0,
						detail: `${res.failure.code} ${res.failure.detail}`
					}
				}
				const res = yield* pgQuery(client, "COMMIT", []).pipe(Effect.result)
				if (Result.isSuccess(res)) {
					return { status: "ok", refusedCount: 0, detail: "" }
				}
				return {
					status: res.failure.code === "40P01" ? "deadlock" : "error",
					refusedCount: 0,
					detail: `${res.failure.code} ${res.failure.detail}`
				}
			})

		const observeWait = (session: WorkerSession) => {
			const { pid } = connOf(session)
			const obs = obsOf(session).client
			return awaitFact(
				Effect.promise(() =>
					obs
						.query<{ readonly info: string }>(
							`SELECT (holder.pid::text || '|' || waiter.locktype || ':' || waiter.mode) AS info
							 FROM pg_catalog.pg_locks AS waiter
							 JOIN pg_catalog.pg_locks AS holder
							   ON holder.granted
							  AND holder.pid <> waiter.pid
							  AND holder.locktype = waiter.locktype
							  AND holder.database IS NOT DISTINCT FROM waiter.database
							  AND holder.relation IS NOT DISTINCT FROM waiter.relation
							  AND holder.classid IS NOT DISTINCT FROM waiter.classid
							  AND holder.objid IS NOT DISTINCT FROM waiter.objid
							  AND holder.objsubid IS NOT DISTINCT FROM waiter.objsubid
							  AND holder.transactionid IS NOT DISTINCT FROM waiter.transactionid
							 WHERE waiter.pid = $1 AND NOT waiter.granted
							 LIMIT 1`,
							[pid]
						)
						.then((res) => {
							const line = res.rows[0]?.info
							if (line === undefined) {
								return Option.none()
							}
							const m = waitPattern.exec(line)
							if (m === null) {
								return Option.none()
							}
							const holderSession = pidToSession(Number(m[1]))
							return Option.map(holderSession, (h) => ({
								on: [h] as const,
								detail: m[2]
							}))
						})
				)
			)
		}

		const driver: Driver<
			WorkerSession,
			LoadMove,
			LoadMoveOutcome,
			"snapshot",
			ReadonlyArray<string>,
			string,
			never,
			never
		> = {
			reset: Effect.gen(function* () {
				yield* Effect.promise(() => aConn.client.query("ROLLBACK").catch(() => undefined))
				yield* Effect.promise(() => bConn.client.query("ROLLBACK").catch(() => undefined))
				yield* Effect.promise(() => env.admin.query(resetSql))
				yield* Effect.promise(() => env.admin.query(seedStudentsSql))
			}),
			run: runMove,
			waitOf: (session, move) => (move === "apply" ? observeWait(session) : Effect.never),
			quiesce: () => Effect.void,
			outcome: (_move, ended) => {
				if (ended.kind === "cancelled") {
					return { key: "cancelled", session: "ends" }
				}
				if (ended.outcome.status === "ok") {
					return {
						key: `ok:${String(ended.outcome.refusedCount)}`,
						session: "continues"
					}
				}
				return { key: ended.outcome.status, session: "ends" }
			},
			release: (session) =>
				Effect.promise(() =>
					connOf(session)
						.client.query("ROLLBACK")
						.catch(() => undefined)
				).pipe(Effect.asVoid),
			commute: (first, second) => first === "copy" && second === "copy",
			onWait: () => "wait",
			read: () =>
				queryRows(
					env.admin,
					`SELECT "studentId", "attemptCount", "totalScore", "bestScore", "bonusCount", "tagCount", "tagWeight" FROM "${env.conRoot}"."Student" ORDER BY "studentId"`
				)
		}
		return driver
	})

const concurrentInterleaving = (): Interleave<WorkerSession, LoadMove, "snapshot"> => ({
	sessions: {
		a: { moves: ["copy", "apply", "commit"], after: Option.none() },
		b: { moves: ["copy", "apply", "commit"], after: Option.none() }
	},
	exclusive: [],
	state: Option.some("snapshot")
})

/**
 * Property 4: Parallel concurrent `g.load` workers on disjoint `StudentUnit` lock groups run without blocking each
 * other (zero lock waits even while the other transaction holds its open advisory locks), and overlapping workers
 * touching `[1, 2]` vs `[2, 1]` serialize cleanly in canonical lock order with zero deadlocks and zero lost updates.
 */
export const parallelLoadsOnStudentUnitInterleaveSafely = property.interleave(concurrentSpace, {
	needs: { env: envOn },
	sessions: () => concurrentInterleaving(),
	driver:
		({ env: envNeed }) =>
		(c) =>
			Effect.flatMap(envNeed, (env) => buildConcurrencyDriver(env, c)),
	strategy: () => ({ kind: "every", reduction: "sleep-sets" }),
	judge: (_resources, c: Case<ConcurrentSituation>) => (drawn) => (run) =>
		Effect.sync(() => {
			assert.equal(run.deadlocks.length, 0, "parallel g.load calls never deadlock")
			for (const move of run.order) {
				const key = move.result.pipe(
					Option.map((r) => r.key),
					Option.getOrElse(() => "")
				)
				const detail = Option.match(move.result, {
					onNone: () => "no-result",
					onSome: (r) => (r.ended.kind === "ended" ? `${r.key} (${r.ended.outcome.detail})` : r.key)
				})
				assert.equal(
					key,
					"ok:0",
					`session ${move.session} move ${move.move} succeeded with 0 refusals: ${detail}`
				)
			}
			const state = Option.getOrElse(run.state, () => [])
			if (drawn.mode === "disjoint") {
				const anyWaited = Arr.some(run.order, (m) => Option.isSome(m.waited))
				assert.equal(
					anyWaited,
					false,
					"disjoint StudentUnit g.load workers must never wait on each other's advisory locks"
				)
				const expected = [
					`1|2|${String(2 * drawn.aScore + 5)}|${String(drawn.aScore + 5)}|1|1|${String(drawn.aWeight1)}`,
					`2|2|${String(2 * drawn.bScore + 5)}|${String(drawn.bScore + 5)}|1|1|${String(drawn.bWeight1)}`
				]
				assert.deepEqual(state, expected, "disjoint StudentUnit accumulators exact")
				c.note("disjoint student units ran without waiting")
			} else {
				const expected = [
					`1|0|0|-9223372036854775808|0|2|${String(drawn.aWeight1 + drawn.bWeight1)}`,
					`2|0|0|-9223372036854775808|0|2|${String(drawn.aWeight2 + drawn.bWeight2)}`
				]
				assert.deepEqual(
					state,
					expected,
					"overlapping reversed StudentUnit accumulators exact (zero lost updates)"
				)
				c.note("overlapping reversed student units serialized cleanly")
			}
		}),
	oracle: {
		kind: "specification",
		name: "serializable execution of concurrent g.load calls over keyed StudentUnit lock groups without deadlocks or lost updates"
	},
	kept: [],
	kills: []
})
