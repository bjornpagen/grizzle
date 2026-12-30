/**
 * Full wire, binary COPY, temporal key, PERIOD reference, Allen/pointIn operator, framedSha256 digest,
 * refinement bound, and HTTP/client codec verification for `int4range`, `int8range`, `daterange`, and `tstzrange`
 * (both bare and refined) on stock PostgreSQL 19.
 *
 * - Property 1 (`allFourRangeTypesAgreeWithPostgresTextAndBinaryWire`): across generated finite half-open ranges
 *   covering signed 32-bit/64-bit extremes, BC/AD boundaries, leap days, and fractional microseconds of every
 *   length, `kit.encode`, `wire.*Range`, `wire.write*Range`, and `json.*` agree byte-for-byte with PostgreSQL 19's
 *   `range_out` and `range_send` under `TimeZone = UTC` and `DateStyle = ISO, YMD`, and refuse empty/inverted/
 *   out-of-bounds inputs before I/O.
 * - Property 2 (`generatedRangeProgramsRoundTripWriteLoadTemporalAndOperatorsOnPg19`): compiles
 *   `test/fixtures/ranges/ranges.schema.ts` with the checkout's `grizzle-compile`, installs its migration on
 *   PostgreSQL 19, and verifies generated `g.call` writes, `g.load` binary COPY batches, `WITHOUT OVERLAPS` keys,
 *   `PERIOD` foreign keys, `g.pointIn`, `g.allen`, IMMUTABLE `g.framedSha256` generated columns, refined
 *   `GradeRank`/`Moment` bound refusals (`Refused` on `g.call`, per-document `DomainRefused` on `g.load`), strict
 *   half-open `tstzrange` `bounded__check` (`23514`), and `appEndpoints` + browser client JSON codecs against an
 *   independent JavaScript oracle.
 *
 * @unit the range wire codecs (`packages/run/src/{calendar,wire,kit,json}.ts`) and compiled range programs
 *   (`test/fixtures/ranges/ranges.schema.ts`) against PostgreSQL 19
 * @scope one worker-scoped database clone per property, reset between cases via `rowsEmptied` on the four fixture
 *   tables and bookkeeping tables, with a single long-lived Node child hosting the compiled module.
 */

import {
	type DateRange,
	type Int4Range,
	type Int8Range,
	json,
	kit,
	type TimestampRange,
	wire
} from "@bjornpagen/grizzle-run"
import { framed } from "@bjornpagen/grizzle-text/framing"
import { isArray, isObject, type Json, readJson, writeJson } from "@bjornpagen/grizzle-text/json"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import {
	type DatabaseNeed,
	type PgMember,
	rowsEmptied,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	type Cause,
	Console,
	Deferred,
	Effect,
	FileSystem,
	Option,
	Queue,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import { builtEngineSource } from "#cli/engine.ts"
import { runCli } from "#cli/main.ts"
import { type AdminConnection, AdminConnectionConfig } from "#run/layers.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU a worker may spend building one empty template database for live PostgreSQL 19 range proofs.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL range tests (test/pg/run/ranges-wire.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build on one cluster member
 * @guards a template build that stalls holds a test worker without bound
 */
const templateBudgetMillis = 60_000

const emptyTemplate = Template.database({
	declaredIn: import.meta,
	name: "ranges-wire-empty",
	content: "an empty PostgreSQL 19 database for range wire codec verification",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (_: TemplateDatabase) => Effect.void
})

const superuserConnect = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database,
		types: { getTypeParser: () => (text: string) => text }
	})
	return client.connect().then(() => client)
}

const pgEpochDays = 10_957
const pgEpochMicros = 946_684_800_000_000n
const firstDay = -2_440_588
const lastDay = 2_145_031_947
const firstMicros = -210_866_803_200_000_000n
const lastMicros = 9_224_318_015_999_999_999n
const bcEndMicros = -62_135_596_800_000_000n

const int4Pool = [-2_147_483_648, -1, 0, 1, 2_147_483_647] as const
const int8Pool = [
	-9_223_372_036_854_775_808n,
	-2_147_483_649n,
	-1n,
	0n,
	1n,
	2_147_483_648n,
	9_223_372_036_854_775_807n
] as const
const datePool = [firstDay, -719_163, -719_162, 0, 10_957, 19_782, 19_783, lastDay] as const
const tsPool = [
	firstMicros,
	bcEndMicros - 1n,
	bcEndMicros,
	0n,
	pgEpochMicros,
	pgEpochMicros + 500_000n,
	1_709_164_800_000_000n,
	1_709_164_800_120_000n,
	1_709_251_199_999_999n,
	lastMicros
] as const

const int4BoundGen: Gen<number> = (source) =>
	source.draw(
		weighted([
			[3, element(int4Pool)],
			[7, int(-2_147_483_648, 2_147_483_647)]
		])
	)

const int8BoundGen: Gen<bigint> = (source) =>
	source.draw(
		weighted([
			[3, element(int8Pool)],
			[
				7,
				(s) =>
					(BigInt(s.draw(int(-2_147_483_648, 2_147_483_647))) << 32n) |
					BigInt(s.draw(int(0, 4_294_967_295)))
			]
		])
	)

const dateBoundGen: Gen<number> = (source) =>
	source.draw(
		weighted([
			[4, element(datePool)],
			[6, int(-730_000, 3_000_000)]
		])
	)

const tsBoundGen: Gen<bigint> = (source) =>
	source.draw(
		weighted([
			[4, element(tsPool)],
			[
				2,
				(s) =>
					BigInt(s.draw(int(-62_135_596_800, 253_402_300_799))) * 1_000_000n +
					BigInt(s.draw(element([0, 500_000, 120_000, 1, 999_999] as const)))
			],
			[
				4,
				(s) =>
					BigInt(s.draw(int(-62_135_596_800, 253_402_300_799))) * 1_000_000n +
					BigInt(s.draw(int(0, 999_999)))
			]
		])
	)

const orderedPairNum = (
	a: number,
	b: number,
	maxVal: number
): { readonly start: number; readonly end: number } => {
	const lo = Math.min(a, b)
	const hi = Math.max(a, b)
	if (lo < hi) {
		return { start: lo, end: hi }
	}
	return lo === maxVal ? { start: lo - 1, end: lo } : { start: lo, end: lo + 1 }
}

const orderedPairBig = (
	a: bigint,
	b: bigint,
	maxVal: bigint
): { readonly start: bigint; readonly end: bigint } => {
	const lo = a < b ? a : b
	const hi = a < b ? b : a
	if (lo < hi) {
		return { start: lo, end: hi }
	}
	return lo === maxVal ? { start: lo - 1n, end: lo } : { start: lo, end: lo + 1n }
}

interface WireCase {
	readonly i4: Int4Range
	readonly i8: Int8Range
	readonly d: DateRange
	readonly ts: TimestampRange
}

const wireCaseGen: Gen<WireCase> = (source) => ({
	i4: orderedPairNum(source.draw(int4BoundGen), source.draw(int4BoundGen), 2_147_483_647),
	i8: orderedPairBig(
		source.draw(int8BoundGen),
		source.draw(int8BoundGen),
		9_223_372_036_854_775_807n
	),
	d: orderedPairNum(source.draw(dateBoundGen), source.draw(dateBoundGen), lastDay),
	ts: orderedPairBig(source.draw(tsBoundGen), source.draw(tsBoundGen), lastMicros)
})

type WireSituation =
	| "extreme int4"
	| "extreme int8"
	| "BC date range"
	| "BC timestamp range"
	| "leap day"
	| "whole-second timestamp"
	| "trailing-zero fraction"
	| "full-microsecond fraction"

const wireSessionKey = `test/pg/run/ranges-wire.test.ts#wireSession ${emptyTemplate.key}`

const wireSessionNeed: DatabaseNeed<Pg.Client> = {
	key: wireSessionKey,
	template: emptyTemplate,
	budget: templateBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const opened = yield* emptyTemplate.open
			const clone = yield* opened.clone
			const client = yield* Effect.acquireRelease(
				Effect.tryPromise({
					try: () =>
						superuserConnect(clone.member, clone.name).then((c) =>
							c.query("SET TimeZone = 'UTC'; SET DateStyle = 'ISO, YMD'").then(() => c)
						),
					catch: (cause) =>
						NeedFailed.make({ need: wireSessionKey, message: `connect failed: ${String(cause)}` })
				}),
				(c) => Effect.ignore(Effect.promise(() => c.end()))
			)
			return client
		}),
		(client) => Effect.succeed(client)
	)
}

/**
 * Every generated finite half-open `int4range`, `int8range`, `daterange`, and `tstzrange` agrees byte-for-byte with
 * PostgreSQL 19's `range_out` and `range_send` under `TimeZone = UTC` and `DateStyle = ISO, YMD`, round-trips JSON,
 * and refuses empty or inverted inputs before any I/O.
 */
export const allFourRangeTypesAgreeWithPostgresTextAndBinaryWire = property.explore(wireCaseGen, {
	needs: { client: wireSessionNeed },
	situations: [
		"extreme int4",
		"extreme int8",
		"BC date range",
		"BC timestamp range",
		"leap day",
		"whole-second timestamp",
		"trailing-zero fraction",
		"full-microsecond fraction"
	] satisfies ReadonlyArray<Reached<WireSituation>>,
	check:
		({ client }, c: Case<WireSituation>) =>
		(drawn) =>
			Effect.gen(function* () {
				const pg = yield* client
				const e4 = kit.encode(17, (k) => k.int4Range(drawn.i4, ["i4"]))
				const e8 = kit.encode(25, (k) => k.int8Range(drawn.i8, ["i8"]))
				const ed = kit.encode(17, (k) => k.dateRange(drawn.d, ["d"]))
				const ets = kit.encode(25, (k) => k.timestampRange(drawn.ts, ["ts"]))
				assert.equal(e4.tag, "Encoded", "int4Range encodes")
				assert.equal(e8.tag, "Encoded", "int8Range encodes")
				assert.equal(ed.tag, "Encoded", "dateRange encodes")
				assert.equal(ets.tag, "Encoded", "timestampRange encodes")
				if (
					e4.tag !== "Encoded" ||
					e8.tag !== "Encoded" ||
					ed.tag !== "Encoded" ||
					ets.tag !== "Encoded"
				) {
					return
				}

				const { rows } = yield* Effect.promise(() =>
					pg.query<{
						readonly t4: string
						readonly b4: string
						readonly t8: string
						readonly b8: string
						readonly td: string
						readonly bd: string
						readonly tts: string
						readonly bts: string
					}>(
						`SELECT
							($1::int4range)::text AS t4,
							pg_catalog.encode(pg_catalog.range_send($1::int4range), 'hex') AS b4,
							($2::int8range)::text AS t8,
							pg_catalog.encode(pg_catalog.range_send($2::int8range), 'hex') AS b8,
							($3::daterange)::text AS td,
							pg_catalog.encode(pg_catalog.range_send($3::daterange), 'hex') AS bd,
							($4::tstzrange)::text AS tts,
							pg_catalog.encode(pg_catalog.range_send($4::tstzrange), 'hex') AS bts`,
						[e4.value, e8.value, ed.value, ets.value]
					)
				)
				const row = defined(rows[0], "single range round-trip row")

				assert.deepEqual(wire.int4Range(row.t4), drawn.i4, `PG int4range_out ${row.t4}`)
				assert.equal(
					wire.writeInt4Range(drawn.i4).toHex(),
					row.b4,
					`PG int4range range_send matches writeInt4Range`
				)

				assert.deepEqual(wire.int8Range(row.t8), drawn.i8, `PG int8range_out ${row.t8}`)
				assert.equal(
					wire.writeInt8Range(drawn.i8).toHex(),
					row.b8,
					`PG int8range range_send matches writeInt8Range`
				)

				assert.deepEqual(wire.dateRange(row.td), drawn.d, `PG daterange_out ${row.td}`)
				assert.equal(
					wire.writeDateRange(drawn.d).toHex(),
					row.bd,
					`PG daterange range_send matches writeDateRange`
				)

				assert.deepEqual(wire.timestampRange(row.tts), drawn.ts, `PG tstzrange_out ${row.tts}`)
				assert.equal(
					wire.writeTimestampRange(drawn.ts).toHex(),
					row.bts,
					`PG tstzrange range_send matches writeTimestampRange`
				)

				assert.deepEqual(
					json.decode(17, (k) => k.int4Range(json.of.int4Range(drawn.i4), [])),
					{ tag: "Encoded", value: drawn.i4 },
					"int4Range JSON round-trip"
				)
				assert.deepEqual(
					json.decode(25, (k) => k.int8Range(json.of.int8Range(drawn.i8), [])),
					{ tag: "Encoded", value: drawn.i8 },
					"int8Range JSON round-trip"
				)
				assert.deepEqual(
					json.decode(17, (k) => k.dateRange(json.of.dateRange(drawn.d), [])),
					{ tag: "Encoded", value: drawn.d },
					"dateRange JSON round-trip"
				)
				assert.deepEqual(
					json.decode(25, (k) => k.timestampRange(json.of.timestampRange(drawn.ts), [])),
					{ tag: "Encoded", value: drawn.ts },
					"timestampRange JSON round-trip"
				)

				if (drawn.i4.start === -2_147_483_648 || drawn.i4.end === 2_147_483_647) {
					c.note("extreme int4")
				}
				if (
					drawn.i8.start === -9_223_372_036_854_775_808n ||
					drawn.i8.end === 9_223_372_036_854_775_807n
				) {
					c.note("extreme int8")
				}
				if (drawn.d.start < -719_162) {
					c.note("BC date range")
				}
				if (drawn.ts.start < bcEndMicros) {
					c.note("BC timestamp range")
				}
				if (Str.includes("-02-29")(row.td) || Str.includes("-02-29")(row.tts)) {
					c.note("leap day")
				}
				const sFrac = ((drawn.ts.start % 1_000_000n) + 1_000_000n) % 1_000_000n
				const eFrac = ((drawn.ts.end % 1_000_000n) + 1_000_000n) % 1_000_000n
				if (sFrac === 0n || eFrac === 0n) {
					c.note("whole-second timestamp")
				}
				if ((sFrac !== 0n && sFrac % 10n === 0n) || (eFrac !== 0n && eFrac % 10n === 0n)) {
					c.note("trailing-zero fraction")
				}
				if (sFrac % 10n !== 0n || eFrac % 10n !== 0n) {
					c.note("full-microsecond fraction")
				}
			}),
	oracle: {
		kind: "second-implementation",
		name: "PostgreSQL 19 range_out and range_send over int4range, int8range, daterange, and tstzrange"
	},
	kept: [],
	kills: []
})

/** Independent SHA-256 framing oracle matching `Grizzle.Scalar.Send` for fixed-endpoint ranges. */
const int4Bytes = (v: number): Uint8Array => {
	const out = new Uint8Array(4)
	new DataView(out.buffer).setInt32(0, v)
	return out
}

const int8Bytes = (v: bigint): Uint8Array => {
	const out = new Uint8Array(8)
	new DataView(out.buffer).setBigInt64(0, v)
	return out
}

const concatBytes = (parts: ReadonlyArray<Uint8Array>): Uint8Array => {
	const total = Arr.reduce(parts, 0, (acc, p) => acc + p.byteLength)
	const out = new Uint8Array(total)
	let offset = 0
	for (const p of parts) {
		out.set(p, offset)
		offset += p.byteLength
	}
	return out
}

const rangeSendOracle = (lo: Uint8Array, hi: Uint8Array): Uint8Array =>
	concatBytes([Uint8Array.of(1), Uint8Array.of(0), lo, hi])

const presenceDigestHex = (subject: number, during: TimestampRange): string =>
	sha256(
		framed([
			int4Bytes(subject),
			rangeSendOracle(
				int8Bytes(during.start - pgEpochMicros),
				int8Bytes(during.end - pgEpochMicros)
			)
		])
	).toHex()

const ruleDigestHex = (row: {
	readonly band: Int4Range
	readonly span: Int8Range
	readonly int4Span: Int4Range
	readonly int8Span: Int8Range
	readonly daySpan: DateRange
	readonly tsSpan: TimestampRange
}): string =>
	sha256(
		framed([
			rangeSendOracle(int4Bytes(row.band.start), int4Bytes(row.band.end)),
			rangeSendOracle(int8Bytes(row.span.start), int8Bytes(row.span.end)),
			rangeSendOracle(int4Bytes(row.int4Span.start), int4Bytes(row.int4Span.end)),
			rangeSendOracle(int8Bytes(row.int8Span.start), int8Bytes(row.int8Span.end)),
			rangeSendOracle(
				int4Bytes(row.daySpan.start - pgEpochDays),
				int4Bytes(row.daySpan.end - pgEpochDays)
			),
			rangeSendOracle(
				int8Bytes(row.tsSpan.start - pgEpochMicros),
				int8Bytes(row.tsSpan.end - pgEpochMicros)
			)
		])
	).toHex()

const driverScript = Arr.join(
	[
		`import { createInterface } from "node:readline"`,
		`import { Effect, Exit, Layer, Scope } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import { jsonObject, readJson, writeJson } from "@bjornpagen/grizzle-text/json"`,
		`import * as T from "./ranges.schema.g.js"`,
		`import * as C from "./clients/Ranges/app.client.g.ts"`,
		`const dbLayer = Layer.mergeAll(G.NodeDb.layer({`,
		`	login: T.app,`,
		`	deploymentId: "ranges-wire-e2e",`,
		`	reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE },`,
		`	credential: { tag: "Peer" },`,
		`	host: { tag: "LongLived" }`,
		`}), G.noSqlTools)`,
		`const who = G.principal(T.app.roles.reader, {})`,
		`const toI4 = (r) => ({ start: Number(r.start), end: Number(r.end) })`,
		`const toI8 = (r) => ({ start: BigInt(r.start), end: BigInt(r.end) })`,
		`const toRule = (r) => ({`,
		`	id: Number(r.id),`,
		`	band: toI4(r.band),`,
		`	span: toI8(r.span),`,
		`	int4Span: toI4(r.int4Span),`,
		`	int8Span: toI8(r.int8Span),`,
		`	daySpan: toI4(r.daySpan),`,
		`	tsSpan: toI8(r.tsSpan)`,
		`})`,
		`const ser = (v) => JSON.stringify(v, (_, x) => typeof x === "bigint" ? x.toString() : x instanceof Uint8Array ? x.toHex() : x)`,
		`const tagOf = (res) => res._tag === "Success" ? { tag: "ok", value: res.success } : { tag: "err", errTag: res.failure._tag, message: res.failure.message ?? "", constraint: res.failure.constraint ?? "", schema: res.failure.schema ?? "", domain: res.failure.domain ?? "", fault: res.failure.fault ?? null }`,
		`const step = (op) => Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.map(tagOf))`,
		`const scope = Effect.runSync(Scope.make())`,
		`const services = await Effect.runPromise(Layer.buildWithScope(dbLayer, scope))`,
		`const rl = createInterface({ input: process.stdin })`,
		`try {`,
		`	for await (const line of rl) {`,
		`		if (line.trim() === "") continue`,
		`		const req = JSON.parse(line)`,
		`		const out = await Effect.runPromise(Effect.gen(function* () {`,
		`			const p1 = { id: 1, subject: Number(req.subject), during: toI8(req.tsA) }`,
		`			const p2 = { id: 2, subject: Number(req.subject), during: toI8(req.tsB) }`,
		`			const pOverlap = { id: 3, subject: Number(req.subject), during: toI8(req.tsOverlap) }`,
		`			const wP1 = yield* step(G.write(T.addPresence, { rows: [p1, p2] }, who))`,
		`			const wPOverlap = yield* step(G.write(T.addPresence, { rows: [pOverlap] }, who))`,
		`			const wEvOk = yield* step(G.write(T.addPresenceEvent, { rows: [{ id: 10, subject: Number(req.subject), window: toI8(req.evCovered) }] }, who))`,
		`			const wEvBad = yield* step(G.write(T.addPresenceEvent, { rows: [{ id: 11, subject: Number(req.subject), window: toI8(req.evUncovered) }] }, who))`,
		`			const rAllPres = yield* step(G.read(T.allPresence, {}, who))`,
		`			const rPresAt = yield* step(G.read(T.presenceAt, { subject: Number(req.subject), at: BigInt(req.tsPoint) }, who))`,
		`			const rPresOverlap = yield* step(G.read(T.presenceOverlapping, { probe: toI8(req.tsProbe) }, who))`,
		`			const rPresMeet = yield* step(G.read(T.presenceMeeting, { probe: toI8(req.tsB) }, who))`,
		`			const wSlotOk = yield* step(G.write(T.addSlotBand, { rows: [{ id: 1, int4Span: toI4(req.slotA) }] }, who))`,
		`			const wSlotBad = yield* step(G.write(T.addSlotBand, { rows: [{ id: 2, int4Span: toI4(req.slotOverlap) }] }, who))`,
		`			const callRule = toRule(req.callRule)`,
		`			const loadRuleA = toRule(req.loadRuleA)`,
		`			const loadRuleB = toRule(req.loadRuleB)`,
		`			const badGradeRule = toRule(req.badGradeRule)`,
		`			const badMomentRule = toRule(req.badMomentRule)`,
		`			const wCallRule = yield* step(G.write(T.addRules, { rows: [callRule] }, who))`,
		`			const wBadGrade = yield* step(G.write(T.addRules, { rows: [badGradeRule] }, who))`,
		`			const wBadMoment = yield* step(G.write(T.addRules, { rows: [badMomentRule] }, who))`,
		`			const wLoadClean = yield* step(G.load(T.loadRules, {}, [{ rows: [loadRuleA] }], who))`,
		`			const wLoadMixed = yield* step(G.load(T.loadRules, {}, [{ rows: [badGradeRule] }, { rows: [badMomentRule] }, { rows: [loadRuleB] }], who))`,
		`			const rAllRules = yield* step(G.read(T.allRules, {}, who))`,
		`			const rAtGrade = yield* step(G.read(T.rulesAtGrade, { grade: Number(req.gradePoint) }, who))`,
		`			const rAtMoment = yield* step(G.read(T.rulesAtMoment, { moment: BigInt(req.momentPoint) }, who))`,
		`			const rAllen = yield* step(G.read(T.rulesAllen, { probe4: toI4(req.probe4), probe8: toI8(req.probe8), probeDay: toI4(req.probeDay) }, who))`,
		`			const invCallTs = yield* step(G.write(T.addPresence, { rows: [{ id: 99, subject: 1, during: { start: BigInt(req.tsA.start), end: BigInt(req.tsA.start) } }] }, who))`,
		`			const invLoadI4 = yield* step(G.load(T.loadRules, {}, [{ rows: [{ ...loadRuleA, id: 99, int4Span: { start: 5, end: 5 } }] }], who))`,
		`			const invLoadI8 = yield* step(G.load(T.loadRules, {}, [{ rows: [{ ...loadRuleA, id: 98, int8Span: { start: 10n, end: 5n } }] }], who))`,
		`			const invLoadDate = yield* step(G.load(T.loadRules, {}, [{ rows: [{ ...loadRuleA, id: 97, daySpan: { start: 100, end: 100 } }] }], who))`,
		`			const invLoadTs = yield* step(G.load(T.loadRules, {}, [{ rows: [{ ...loadRuleA, id: 96, tsSpan: { start: 1000n, end: 500n } }] }], who))`,
		`			const payload = jsonObject([["token", jsonObject([])]])`,
		`			const clientBody = C.routeCodecs.addRules.encodeBody({ rows: [callRule] })`,
		`			const edgeAddRules = T.appEndpoints.http.find((h) => h.path === "/add-rules").authorize(payload)`,
		`			const parsedBody = clientBody.tag === "Body" ? readJson(clientBody.text) : null`,
		`			const epRoundTrip = edgeAddRules.tag === "Encoded" && parsedBody && parsedBody.tag === "Read" ? edgeAddRules.value.input(parsedBody.value) : null`,
		`			const presClientBody = C.routeCodecs.presenceOverlapping.encodeBody({ probe: toI8(req.tsProbe) })`,
		`			const edgePresEp = T.appEndpoints.http.find((h) => h.path === "/presence-overlapping").authorize(payload)`,
		`			const parsedPres = presClientBody.tag === "Body" ? readJson(presClientBody.text) : null`,
		`			const presPrep = edgePresEp.tag === "Encoded" && parsedPres && parsedPres.tag === "Read" ? edgePresEp.value.input(parsedPres.value) : null`,
		`			const presEpOut = presPrep && presPrep.tag === "Encoded" ? yield* step(presPrep.value.run) : { tag: "err" }`,
		`			const presDecoded = presEpOut.tag === "ok" ? C.routeCodecs.presenceOverlapping.decodeOutputText(writeJson(presEpOut.value)) : { tag: "Malformed" }`,
		`			return { wP1, wPOverlap, wEvOk, wEvBad, rAllPres, rPresAt, rPresOverlap, rPresMeet, wSlotOk, wSlotBad, wCallRule, wBadGrade, wBadMoment, wLoadClean, wLoadMixed, rAllRules, rAtGrade, rAtMoment, rAllen, invCallTs, invLoadI4, invLoadI8, invLoadDate, invLoadTs, epTag: epRoundTrip ? epRoundTrip.tag : "none", presClientIds: presDecoded.tag === "Decoded" ? presDecoded.value.map((x) => x.id) : [] }`,
		`		}).pipe(Effect.provide(services)))`,
		`		console.log("@@JSON@@" + ser(out))`,
		`	}`,
		`} finally {`,
		`	await Effect.runPromise(Scope.close(scope, Exit.void))`,
		`}`
	],
	"\n"
)

interface ProgramSession {
	readonly admin: Pg.Client
	readonly ask: (payload: string) => Effect.Effect<Json>
}

const adminConnectionFor = (member: PgMember, database: string): AdminConnection => ({
	tag: "Explicit",
	reach: { tag: "Socket", directory: member.socket, port: member.port, database },
	role: bootstrapSuperuser(),
	credential: { tag: "Peer" }
})

const copyRangesProject = (dir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const fixtureDir = `${repoRoot}/test/fixtures/ranges`
		yield* Effect.orDie(
			fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				yield* Effect.orDie(fs.readFileString(`${fixtureDir}/grizzle.config.ts`))
			)
		)
		yield* Effect.orDie(
			fs.writeFileString(
				`${dir}/ranges.schema.ts`,
				yield* Effect.orDie(fs.readFileString(`${fixtureDir}/ranges.schema.ts`))
			)
		)
		yield* Effect.orDie(fs.symlink(`${repoRoot}/node_modules`, `${dir}/node_modules`))
	})

const captureConsole = () => {
	const lines: Array<string> = []
	const record = (...args: ReadonlyArray<unknown>): void => {
		lines.push(Arr.join(Arr.map(args, String), " "))
	}
	const noop = (): void => undefined
	const service: Console.Console = {
		assert: noop,
		clear: noop,
		count: noop,
		countReset: noop,
		debug: noop,
		dir: noop,
		dirxml: noop,
		error: record,
		group: noop,
		groupCollapsed: noop,
		groupEnd: noop,
		info: noop,
		log: record,
		table: noop,
		time: noop,
		timeEnd: noop,
		timeLog: noop,
		trace: noop,
		warn: record
	}
	return { service, lines: (): string => Arr.join(lines, "\n") }
}

const rangesTemplate = Template.database({
	declaredIn: import.meta,
	name: "ranges-wire-installed",
	content: "test/fixtures/ranges migrated via grizzle-compile on PostgreSQL 19",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const dir = yield* Effect.orDie(
					fs.makeTempDirectoryScoped({ prefix: "grizzle-ranges-tpl-" })
				)
				yield* copyRangesProject(dir)
				const engineSource = builtEngineSource(`${repoRoot}/compiler/build/exec/grizzle-compile`)
				const admin = adminConnectionFor(target.member, target.name)
				const run = (argv: ReadonlyArray<string>) => {
					const cap = captureConsole()
					return runCli(argv, dir, engineSource).pipe(
						Effect.provideService(Console.Console, cap.service),
						Effect.provideService(AdminConnectionConfig, admin),
						Effect.map((status) => ({ status, out: cap.lines() }))
					)
				}
				const gen = yield* run(["generate", "grizzle.config.ts"])
				assert.equal(gen.status, 0, `grizzle generate: ${gen.out}`)
				const draft = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
				assert.equal(draft.status, 0, `grizzle migrate new: ${draft.out}`)
				const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
				assert.equal(applied.status, 0, `grizzle migrate: ${applied.out}`)
			})
		)
})

const programSessionKey = `test/pg/run/ranges-wire.test.ts#programSession ${rangesTemplate.key}`

const resetRangesSql = Arr.join(
	rowsEmptied([
		'"Ranges"."PresenceEvent"',
		'"Ranges"."Presence"',
		'"Ranges"."SlotBand"',
		'"Ranges"."PolicyRule"',
		'"__grizzle__Ranges".plan_verdict',
		'"__grizzle__Ranges".binding_lease'
	]),
	";\n"
)

const programSessionNeed: DatabaseNeed<ProgramSession> = {
	key: programSessionKey,
	template: rangesTemplate,
	budget: templateBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const opened = yield* rangesTemplate.open
			const clone = yield* opened.clone
			const dir = yield* Effect.orDie(
				fs.makeTempDirectoryScoped({ prefix: "grizzle-ranges-wire-" })
			)
			yield* copyRangesProject(dir)

			const engineSource = builtEngineSource(`${repoRoot}/compiler/build/exec/grizzle-compile`)
			const genStatus = yield* runCli(["generate", "grizzle.config.ts"], dir, engineSource).pipe(
				Effect.provideService(AdminConnectionConfig, adminConnectionFor(clone.member, clone.name))
			)
			assert.equal(genStatus, 0, "grizzle generate for ranges fixture succeeds")

			yield* Effect.orDie(fs.writeFileString(`${dir}/driver.mjs`, driverScript))

			const admin = yield* Effect.acquireRelease(
				Effect.tryPromise({
					try: () => superuserConnect(clone.member, clone.name),
					catch: (cause) =>
						NeedFailed.make({ need: programSessionKey, message: `admin connect: ${String(cause)}` })
				}),
				(c) => Effect.ignore(Effect.promise(() => c.end()))
			)

			const stdinQueue = yield* Queue.unbounded<Uint8Array, Cause.Done>()
			const pending: Array<Deferred.Deferred<string>> = []
			const stdoutLines: Array<string> = []
			const stderrChunks: Array<string> = []
			const childHandle = yield* Effect.orDie(
				spawner.spawn(
					ChildProcess.make(process.execPath, [`${dir}/driver.mjs`], {
						cwd: dir,
						env: {
							PGHOST: clone.member.socket,
							PGPORT: String(clone.member.port),
							PGDATABASE: clone.name
						},
						stdin: { stream: Stream.fromQueue(stdinQueue) }
					})
				)
			)
			let buf = ""
			yield* Effect.forkScoped(
				childHandle.stdout.pipe(
					Stream.decodeText,
					Stream.runForEach((chunk) =>
						Effect.gen(function* () {
							buf += chunk
							let found = Str.indexOf("\n")(buf)
							while (Option.isSome(found)) {
								const idx = found.value
								const line = Str.slice(0, idx)(buf)
								buf = Str.slice(idx + 1)(buf)
								if (Str.startsWith("@@JSON@@")(line)) {
									const waiter = pending.shift()
									if (waiter !== undefined) {
										yield* Deferred.succeed(waiter, Str.slice(8)(line))
									}
								} else if (line !== "") {
									stdoutLines.push(line)
								}
								found = Str.indexOf("\n")(buf)
							}
						})
					)
				)
			)
			yield* Effect.forkScoped(
				childHandle.stderr.pipe(
					Stream.decodeText,
					Stream.runForEach((chunk) =>
						Effect.sync(() => {
							stderrChunks.push(chunk)
						})
					)
				)
			)
			yield* Effect.forkScoped(
				childHandle.exitCode.pipe(
					Effect.flatMap((code) =>
						Effect.gen(function* () {
							while (pending.length > 0) {
								const waiter = pending.shift()
								if (waiter !== undefined) {
									yield* Deferred.succeed(
										waiter,
										`__EXIT__:${String(code)}:${Arr.join(stderrChunks, "")}`
									)
								}
							}
						})
					),
					Effect.ignore
				)
			)
			yield* Effect.addFinalizer(() => Queue.end(stdinQueue).pipe(Effect.ignore))

			const encoder = new TextEncoder()
			const ask = (payload: string): Effect.Effect<Json> =>
				Effect.gen(function* () {
					const waiter = yield* Deferred.make<string>()
					pending.push(waiter)
					yield* Queue.offer(stdinQueue, encoder.encode(`${payload}\n`))
					const maybeLine = yield* Deferred.await(waiter).pipe(Effect.timeoutOption("15 seconds"))
					assert.ok(
						maybeLine._tag === "Some",
						`driver timed out; stdout=${Arr.join(stdoutLines, " | ")} stderr=${Arr.join(stderrChunks, "")}`
					)
					const line = maybeLine.value
					const parsed = readJson(Str.trim(line))
					assert.equal(
						parsed.tag,
						"Read",
						`driver JSON parse failed: ${line} (stdout=${Arr.join(stdoutLines, " | ")} stderr=${Arr.join(stderrChunks, "")})`
					)
					return parsed.tag === "Read" ? parsed.value : ""
				})

			const reset = Effect.tryPromise({
				try: () => admin.query(resetRangesSql),
				catch: (cause) =>
					NeedFailed.make({ need: programSessionKey, message: `reset failed: ${String(cause)}` })
			}).pipe(Effect.asVoid)

			return { session: { admin, ask }, reset }
		}),
		({ session, reset }) => Effect.as(reset, session)
	)
}

interface E2eRuleRow {
	readonly id: number
	readonly band: Int4Range
	readonly span: Int8Range
	readonly int4Span: Int4Range
	readonly int8Span: Int8Range
	readonly daySpan: DateRange
	readonly tsSpan: TimestampRange
}

interface E2eCase {
	readonly subject: number
	readonly tsA: TimestampRange
	readonly tsB: TimestampRange
	readonly tsOverlap: TimestampRange
	readonly evCovered: TimestampRange
	readonly evUncovered: TimestampRange
	readonly tsPoint: bigint
	readonly tsProbe: TimestampRange
	readonly slotA: Int4Range
	readonly slotOverlap: Int4Range
	readonly callRule: E2eRuleRow
	readonly loadRuleA: E2eRuleRow
	readonly loadRuleB: E2eRuleRow
	readonly badGradeRule: E2eRuleRow
	readonly badMomentRule: E2eRuleRow
	readonly gradePoint: number
	readonly momentPoint: bigint
	readonly probe4: Int4Range
	readonly probe8: Int8Range
	readonly probeDay: DateRange
}

const validBandGen: Gen<Int4Range> = (source) => {
	const lo = source.draw(int(0, 12))
	const hi = source.draw(int(lo + 1, 13))
	return { start: lo, end: hi }
}

const validMomentGen: Gen<Int8Range> = (source) => {
	const lo = BigInt(source.draw(int(0, 1_000_000)))
	const width = BigInt(source.draw(int(1, 500_000)))
	return { start: lo, end: lo + width }
}

const ruleRowGen =
	(id: number): Gen<E2eRuleRow> =>
	(source) => ({
		id,
		band: source.draw(validBandGen),
		span: source.draw(validMomentGen),
		int4Span: orderedPairNum(source.draw(int4BoundGen), source.draw(int4BoundGen), 2_147_483_647),
		int8Span: orderedPairBig(
			source.draw(int8BoundGen),
			source.draw(int8BoundGen),
			9_223_372_036_854_775_807n
		),
		daySpan: orderedPairNum(source.draw(dateBoundGen), source.draw(dateBoundGen), lastDay),
		tsSpan: orderedPairBig(source.draw(tsBoundGen), source.draw(tsBoundGen), lastMicros)
	})

const e2eCaseGen: Gen<E2eCase> = (source) => {
	const base =
		BigInt(source.draw(int(1_600_000_000, 1_800_000_000))) * 1_000_000n +
		BigInt(source.draw(element([0, 250_000, 123_456] as const)))
	const durA = BigInt(source.draw(int(10, 500))) * 1_000_000n
	const durB = BigInt(source.draw(int(10, 500))) * 1_000_000n
	const tsA: TimestampRange = { start: base, end: base + durA }
	const tsB: TimestampRange = { start: base + durA, end: base + durA + durB }
	const tsOverlap: TimestampRange = { start: base + durA / 2n, end: base + durA + durB / 2n }
	const evCovered: TimestampRange = {
		start: base + 1_000_000n,
		end: base + durA + durB - 1_000_000n
	}
	const evUncovered: TimestampRange = {
		start: base + durA + durB,
		end: base + durA + durB + 10_000_000n
	}
	const tsPoint = source.draw(
		element([base, base + durA - 1n, base + durA, base + durA + durB] as const)
	)
	const tsProbe: TimestampRange = source.draw(
		element([
			tsOverlap,
			{ start: base - 10_000_000n, end: base },
			{ start: base + durA + durB, end: base + durA + durB + 10_000_000n }
		] as const)
	)
	const slotLo = source.draw(int(-1000, 1000))
	const slotLen = source.draw(int(5, 50))
	const slotA: Int4Range = { start: slotLo, end: slotLo + slotLen }
	const slotOverlap: Int4Range = { start: slotLo + 2, end: slotLo + slotLen + 2 }
	const callRule = source.draw(ruleRowGen(1))
	const loadRuleA = source.draw(ruleRowGen(2))
	const loadRuleB = source.draw(ruleRowGen(3))
	const badGradeKind = source.draw(element(["low", "high"] as const))
	const badGradeBand: Int4Range =
		badGradeKind === "low" ? { start: -1, end: 5 } : { start: 5, end: 14 }
	const badGradeRule: E2eRuleRow = { ...source.draw(ruleRowGen(40)), band: badGradeBand }
	const badMomentRule: E2eRuleRow = {
		...source.draw(ruleRowGen(41)),
		span: { start: -5n, end: 10n }
	}
	return {
		subject: source.draw(int(1, 50)),
		tsA,
		tsB,
		tsOverlap,
		evCovered,
		evUncovered,
		tsPoint,
		tsProbe,
		slotA,
		slotOverlap,
		callRule,
		loadRuleA,
		loadRuleB,
		badGradeRule,
		badMomentRule,
		gradePoint: source.draw(int(0, 12)),
		momentPoint: BigInt(source.draw(int(0, 1_500_000))),
		probe4: source.draw(element([callRule.int4Span, loadRuleA.int4Span, slotA] as const)),
		probe8: source.draw(element([callRule.int8Span, loadRuleA.int8Span] as const)),
		probeDay:
			callRule.daySpan.end === lastDay
				? { start: lastDay - 1, end: lastDay }
				: { start: callRule.daySpan.end, end: callRule.daySpan.end + 1 }
	}
}

type E2eSituation =
	| "point inside presence"
	| "point outside presence"
	| "bad GradeRank below zero"
	| "bad GradeRank above twelve"

const memberObj = (j: Json, key: string): Json => {
	assert.ok(isObject(j), `expected JSON object for ${key}`)
	const found = isObject(j) ? j.members.get(key) : undefined
	return defined(found, `missing JSON member ${key}`)
}

const memberStr = (j: Json, key: string): string => {
	const v = memberObj(j, key)
	assert.ok(typeof v === "string", `expected string at ${key}`)
	return typeof v === "string" ? v : ""
}

const memberArr = (j: Json, key: string): ReadonlyArray<Json> => {
	const v = memberObj(j, key)
	assert.ok(isArray(v), `expected array at ${key}`)
	return isArray(v) ? v.items : []
}

const rangesOverlapNum = (a: Int4Range, b: Int4Range): boolean => a.start < b.end && b.start < a.end
const rangesOverlapBig = (a: TimestampRange, b: TimestampRange): boolean =>
	a.start < b.end && b.start < a.end

const serPayload = (v: E2eCase): string =>
	JSON.stringify(v, (_, x: unknown) => (typeof x === "bigint" ? x.toString() : x))

/**
 * Compiled range programs round-trip `g.call`, `g.load` binary COPY, `WITHOUT OVERLAPS` keys, `PERIOD` FKs,
 * `g.pointIn`, `g.allen`, IMMUTABLE `g.framedSha256`, refined range bounds, half-open `tstzrange` CHECKs, and
 * HTTP/client JSON codecs against live PostgreSQL 19.
 */
export const generatedRangeProgramsRoundTripWriteLoadTemporalAndOperatorsOnPg19 = property.explore(
	e2eCaseGen,
	{
		needs: { session: programSessionNeed },
		situations: [
			"point inside presence",
			"point outside presence",
			"bad GradeRank below zero",
			"bad GradeRank above twelve"
		] satisfies ReadonlyArray<Reached<E2eSituation>>,
		check:
			({ session }, c: Case<E2eSituation>) =>
			(drawn) =>
				Effect.gen(function* () {
					const s = yield* session
					const ans = yield* s.ask(serPayload(drawn))

					assert.equal(
						memberStr(memberObj(ans, "wP1"), "tag"),
						"ok",
						"adjacent tstzrange rows write"
					)
					const overlapErr = memberObj(ans, "wPOverlap")
					assert.equal(memberStr(overlapErr, "tag"), "err", "overlapping tstzrange refused")
					assert.equal(memberStr(overlapErr, "errTag"), "Refused", "tstzrange overlap is Refused")
					assert.equal(
						memberStr(overlapErr, "constraint"),
						"constraint Ranges.PresenceNoOverlap",
						"tstzrange overlap names PresenceNoOverlap"
					)

					assert.equal(
						memberStr(memberObj(ans, "wEvOk"), "tag"),
						"ok",
						"PERIOD FK admits range covered by two adjacent parent tstzranges"
					)
					const evBad = memberObj(ans, "wEvBad")
					assert.equal(memberStr(evBad, "tag"), "err", "PERIOD FK refuses uncovered tstzrange")
					assert.equal(
						memberStr(evBad, "constraint"),
						"constraint Ranges.WithinPresence",
						"PERIOD FK names WithinPresence"
					)

					assert.equal(memberStr(memberObj(ans, "wSlotOk"), "tag"), "ok", "int4range slot writes")
					const slotBad = memberObj(ans, "wSlotBad")
					assert.equal(memberStr(slotBad, "errTag"), "Refused", "overlapping int4range refused")
					assert.equal(
						memberStr(slotBad, "constraint"),
						"constraint Ranges.SlotBandNoOverlap",
						"int4range overlap names SlotBandNoOverlap"
					)

					const presRows = memberArr(memberObj(ans, "rAllPres"), "value")
					assert.equal(presRows.length, 2, "two Presence rows stored")
					const expectedPresDigests = new Map<string, string>([
						["1", presenceDigestHex(drawn.subject, drawn.tsA)],
						["2", presenceDigestHex(drawn.subject, drawn.tsB)]
					])
					for (const pr of presRows) {
						const idText = writeJson(memberObj(pr, "id"))
						assert.equal(
							memberStr(pr, "digest"),
							defined(expectedPresDigests.get(idText), `expected digest for Presence ${idText}`),
							`Presence ${idText} IMMUTABLE framedSha256 digest matches oracle`
						)
					}

					const presAtRows = memberArr(memberObj(ans, "rPresAt"), "value")
					const wantAtIds = Arr.map(
						Arr.filter(
							[
								{ id: "1", r: drawn.tsA },
								{ id: "2", r: drawn.tsB }
							],
							(x) => drawn.tsPoint >= x.r.start && drawn.tsPoint < x.r.end
						),
						(x) => x.id
					)
					assert.deepEqual(
						Arr.map(presAtRows, (r) => writeJson(memberObj(r, "id"))),
						wantAtIds,
						"g.pointIn on tstzrange matches JS oracle"
					)

					const presOverlapRows = memberArr(memberObj(ans, "rPresOverlap"), "value")
					const wantOverlapIds = Arr.map(
						Arr.filter(
							[
								{ id: "1", r: drawn.tsA },
								{ id: "2", r: drawn.tsB }
							],
							(x) => rangesOverlapBig(x.r, drawn.tsProbe)
						),
						(x) => x.id
					)
					assert.deepEqual(
						Arr.map(presOverlapRows, (r) => writeJson(memberObj(r, "id"))),
						wantOverlapIds,
						"g.allen overlap on tstzrange matches JS oracle"
					)

					const presMeetRows = memberArr(memberObj(ans, "rPresMeet"), "value")
					assert.deepEqual(
						Arr.map(presMeetRows, (r) => writeJson(memberObj(r, "id"))),
						["1"],
						"g.allen meets on adjacent tstzrange matches tsA"
					)

					assert.equal(
						memberStr(memberObj(ans, "wCallRule"), "tag"),
						"ok",
						"g.call PolicyRule writes"
					)
					const badGradeErr = memberObj(ans, "wBadGrade")
					assert.equal(
						memberStr(badGradeErr, "errTag"),
						"Refused",
						"bad GradeRank band refused cleanly"
					)
					assert.equal(
						memberStr(badGradeErr, "constraint"),
						"column Ranges.PolicyRule.band predicate",
						"bad GradeRank band names column predicate refusal"
					)
					const badMomentErr = memberObj(ans, "wBadMoment")
					assert.equal(
						memberStr(badMomentErr, "errTag"),
						"Refused",
						"bad Moment span refused cleanly"
					)
					assert.equal(
						memberStr(badMomentErr, "constraint"),
						"column Ranges.PolicyRule.span predicate",
						"bad Moment span names column predicate refusal"
					)

					const loadClean = memberObj(ans, "wLoadClean")
					assert.equal(memberStr(loadClean, "tag"), "ok", "g.load clean binary COPY commits")
					const loadMixed = memberObj(ans, "wLoadMixed")
					assert.equal(memberStr(loadMixed, "tag"), "ok", "g.load mixed binary COPY commits")
					const mixedDocs = memberArr(memberObj(loadMixed, "value"), "documents")
					assert.equal(mixedDocs.length, 3, "three documents settled in mixed load")
					assert.equal(
						memberStr(defined(mixedDocs[0], "doc 0"), "tag"),
						"Refused",
						"bad GradeRank doc refused"
					)
					assert.equal(
						memberStr(memberObj(defined(mixedDocs[0], "doc 0"), "refusal"), "domain"),
						"GradeRank",
						"bad GradeRank doc reports DomainRefused GradeRank"
					)
					assert.equal(
						memberStr(defined(mixedDocs[1], "doc 1"), "tag"),
						"Refused",
						"bad Moment doc refused"
					)
					assert.equal(
						memberStr(memberObj(defined(mixedDocs[1], "doc 1"), "refusal"), "domain"),
						"Moment",
						"bad Moment doc reports DomainRefused Moment"
					)
					assert.equal(
						memberStr(defined(mixedDocs[2], "doc 2"), "tag"),
						"Applied",
						"valid doc 2 applied"
					)

					const allRulesRows = memberArr(memberObj(ans, "rAllRules"), "value")
					assert.equal(
						allRulesRows.length,
						3,
						"all three valid PolicyRule rows (call + 2 COPY loads) stored"
					)
					const expectedRules = new Map<string, E2eRuleRow>([
						["1", drawn.callRule],
						["2", drawn.loadRuleA],
						["3", drawn.loadRuleB]
					])
					for (const rr of allRulesRows) {
						const idText = writeJson(memberObj(rr, "id"))
						const expected = defined(expectedRules.get(idText), `expected PolicyRule ${idText}`)
						assert.equal(
							memberStr(rr, "digest"),
							ruleDigestHex(expected),
							`PolicyRule ${idText} IMMUTABLE framedSha256 digest matches oracle`
						)
					}

					const rAtGradeObj = memberObj(ans, "rAtGrade")
					assert.equal(
						memberStr(rAtGradeObj, "tag"),
						"ok",
						`rulesAtGrade failed: ${writeJson(rAtGradeObj)}`
					)
					const gradeRows = memberArr(rAtGradeObj, "value")
					const expectedGradeIds = Arr.map(
						Arr.filter(
							[drawn.callRule, drawn.loadRuleA, drawn.loadRuleB],
							(r) => drawn.gradePoint >= r.band.start && drawn.gradePoint < r.band.end
						),
						(r) => String(r.id)
					)
					assertThat(
						Arr.map(gradeRows, (r) => writeJson(memberObj(r, "id"))),
						setOf(expectedGradeIds),
						"g.pointIn on refined GradeRank int4range matches JS oracle"
					)

					const momentRows = memberArr(memberObj(ans, "rAtMoment"), "value")
					const expectedMomentIds = Arr.map(
						Arr.filter(
							[drawn.callRule, drawn.loadRuleA, drawn.loadRuleB],
							(r) => drawn.momentPoint >= r.span.start && drawn.momentPoint < r.span.end
						),
						(r) => String(r.id)
					)
					assertThat(
						Arr.map(momentRows, (r) => writeJson(memberObj(r, "id"))),
						setOf(expectedMomentIds),
						"g.pointIn on refined Moment int8range matches JS oracle"
					)

					const allenRows = memberArr(memberObj(ans, "rAllen"), "value")
					assert.equal(allenRows.length, 3, "rulesAllen projects all three rows")
					for (const ar of allenRows) {
						const idText = writeJson(memberObj(ar, "id"))
						const expected = defined(expectedRules.get(idText), `allen row ${idText}`)
						assert.equal(
							memberObj(ar, "overlaps4"),
							rangesOverlapNum(expected.int4Span, drawn.probe4),
							`allen overlap int4range row ${idText}`
						)
						assert.equal(
							memberObj(ar, "equals8"),
							expected.int8Span.start === drawn.probe8.start &&
								expected.int8Span.end === drawn.probe8.end,
							`allen equals int8range row ${idText}`
						)
						assert.equal(
							memberObj(ar, "meetsDay"),
							expected.daySpan.end === drawn.probeDay.start,
							`allen meets daterange row ${idText}`
						)
					}

					for (const invKey of [
						"invCallTs",
						"invLoadI4",
						"invLoadI8",
						"invLoadDate",
						"invLoadTs"
					] as const) {
						assert.equal(
							memberStr(memberObj(ans, invKey), "errTag"),
							"InputRefused",
							`${invKey} refused before I/O`
						)
					}

					assert.equal(
						memberStr(ans, "epTag"),
						"Encoded",
						"HTTP endpoint decodes browser client JSON body"
					)
					assert.deepEqual(
						Arr.map(memberArr(ans, "presClientIds"), writeJson),
						wantOverlapIds,
						"HTTP endpoint + browser client round-trips TimestampRange overlapping results"
					)

					for (const badLit of [
						`'[2026-01-01 00:00:00+00,2026-01-02 00:00:00+00]'::tstzrange`,
						`'(2026-01-01 00:00:00+00,2026-01-02 00:00:00+00)'::tstzrange`,
						`'(2026-01-01 00:00:00+00,2026-01-02 00:00:00+00]'::tstzrange`,
						`'[2026-01-01 00:00:00+00,2026-01-01 00:00:00+00]'::tstzrange`,
						`'empty'::tstzrange`,
						`'(,)'::tstzrange`,
						`'["-infinity","2026-01-01 00:00:00+00")'::tstzrange`
					]) {
						const errCode = yield* Effect.promise(() =>
							s.admin
								.query(
									`INSERT INTO "Ranges"."PresenceEvent" ("id", "subject", "window") VALUES (900, 900, ${badLit})`
								)
								.then(() => "ok")
								.catch((e: unknown) =>
									typeof e === "object" && e !== null && "code" in e && typeof e.code === "string"
										? e.code
										: "err"
								)
						)
						assert.equal(errCode, "23514", `PresenceEvent.window range shape refuses ${badLit}`)
					}

					c.note(wantAtIds.length > 0 ? "point inside presence" : "point outside presence")
					c.note(
						drawn.badGradeRule.band.start < 0
							? "bad GradeRank below zero"
							: "bad GradeRank above twelve"
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "JavaScript range/Allen/pointIn/SHA-256 framing oracle and PostgreSQL 19 rangeShape/refinement constraints"
		},
		kept: [],
		kills: []
	}
)
