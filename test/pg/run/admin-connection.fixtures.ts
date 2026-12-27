/**
 * Generators, pure PostgreSQL 19 text-output oracles, event-driven child-process runners, and strict JSON report
 * readers for `test/pg/run/admin-connection.test.ts`.
 *
 * Every expected cell is derived directly from the generated JavaScript input values according to PostgreSQL 19's
 * `*_out` rules (ISO DateStyle, `TimeZone = 'UTC'`, `bytea_output = hex`, `jsonb_out` length-then-byte key order,
 * `array_out` quoting, canonical lowercase `uuid_out`, `int2out`, and shortest-decimal `float8out`), never read from
 * another database client.
 */
import { wire } from "@bjornpagen/grizzle-run"
import {
	compareCodePoints,
	isArray,
	isNumber,
	isObject,
	type Json,
	jsonArray,
	jsonNull,
	jsonNumber,
	jsonObject,
	readJson,
	safeInteger,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { array, boolean, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import type { PgMember } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	type Cause,
	Deferred,
	Effect,
	Fiber,
	Option,
	Queue,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

/** The eight nullable PostgreSQL column types probed in `nullable_items`, in column order. */
export const columnTypes = [
	"text",
	"int8",
	"numeric",
	"bool",
	"jsonb",
	"text_arr",
	"tstz",
	"bytea"
] as const

/** Row count for the large multi-DataRow query (~412 KiB over the wire, spanning many socket reads). */
export const largeResultRowCount = 400

/** Number of concurrent `adminConnection` scopes opened simultaneously in each case (matching `pg-source.ts`). */
export const concurrentConnectionCount = 4

/** DDL installed once into the template database: one NOT NULL table of 11 column types and one nullable table. */
export const schemaDdl = `CREATE TABLE items (
	id int4 PRIMARY KEY,
	c_text text NOT NULL,
	c_int8 int8 NOT NULL,
	c_numeric numeric NOT NULL,
	c_bool bool NOT NULL,
	c_jsonb jsonb NOT NULL,
	c_text_arr text[] NOT NULL,
	c_tstz timestamptz NOT NULL,
	c_bytea bytea NOT NULL,
	c_uuid uuid NOT NULL,
	c_int2 int2 NOT NULL,
	c_float8 float8 NOT NULL,
	c_divisor int4 NOT NULL
);
CREATE TABLE nullable_items (
	id int4 PRIMARY KEY,
	c_text text,
	c_int8 int8,
	c_numeric numeric,
	c_bool bool,
	c_jsonb jsonb,
	c_text_arr text[],
	c_tstz timestamptz,
	c_bytea bytea
);`

/** A UTC timestamp with microsecond resolution. */
interface UtcTimestamp {
	readonly year: number
	readonly month: number
	readonly day: number
	readonly hour: number
	readonly minute: number
	readonly second: number
	readonly micros: number
}

/** One generated row written to `items`. */
interface GeneratedRow {
	readonly id: number
	readonly text: string
	readonly int8: bigint
	readonly numeric: string
	readonly bool: boolean
	readonly jsonb: Json
	readonly textArr: ReadonlyArray<string>
	readonly tstz: UtcTimestamp
	readonly bytea: Uint8Array
	readonly uuid: string
	readonly int2: number
	readonly float8: number
	readonly divisor: number
}

/** Which server error is injected at statement `k` of the faulting pipeline segment. */
export type PipelineFault = "divisionByZero" | "castFailure" | "missingRelation"

/** Which write is attempted inside the read-only transaction to trigger SQLSTATE 25006. */
type WriteKind = "insert" | "update" | "delete"

/** How the `bytea` parameter is bound: raw `Uint8Array` (binary format) or `\\x...` text string. */
type ByteaParamMode = "binary" | "hexText"

/** One generated test case over rows, query order, parameters, pipeline fault, read-only write, and large result. */
export interface AdminCase {
	readonly rows: Arr.NonEmptyReadonlyArray<GeneratedRow>
	readonly orderDir: "ASC" | "DESC"
	readonly probeIndex: number
	readonly zeroDivisorIndex: number
	readonly arrayProbes: {
		readonly empty: ReadonlyArray<string>
		readonly single: ReadonlyArray<string>
		readonly many: ReadonlyArray<string>
	}
	readonly uuidProbes: {
		readonly empty: ReadonlyArray<string>
		readonly single: ReadonlyArray<string>
		readonly many: ReadonlyArray<string>
	}
	readonly int2Probes: {
		readonly empty: ReadonlyArray<number>
		readonly single: ReadonlyArray<number>
		readonly many: ReadonlyArray<number>
	}
	readonly byteaParamMode: ByteaParamMode
	readonly largeToken: string
	readonly pipelineCount: number
	readonly pipelineFailAt: number
	readonly pipelineFault: PipelineFault
	readonly writeKind: WriteKind
}

const utf8Encoder = new TextEncoder()

const pad = (value: number, width: number): string => Str.padStart(width, "0")(String(value))

const stripTrailingZeros = (digits: string): string => {
	let end = digits.length
	while (end > 0 && digits[end - 1] === "0") {
		end -= 1
	}
	return Str.slice(0, end)(digits)
}

/** PostgreSQL 19 `int8out`. */
export const pgInt8Out = (value: bigint): string => value.toString()

/** PostgreSQL 19 `boolout`. */
const pgBoolOut = (value: boolean): string => (value ? "t" : "f")

/** PostgreSQL 19 `byteaout` under `bytea_output = hex`, without the `\\x` prefix. */
export const pgByteaHex = (bytes: Uint8Array): string =>
	Arr.join(
		Arr.map(Array.from(bytes), (b) => Str.padStart(2, "0")(b.toString(16))),
		""
	)

/** PostgreSQL 19 `byteaout` under `bytea_output = hex`. */
const pgByteaOut = (bytes: Uint8Array): string => `\\x${pgByteaHex(bytes)}`

/** PostgreSQL 19 `timestamptz_out` under ISO DateStyle and `TimeZone = 'UTC'`. */
const pgTimestamptzOut = (ts: UtcTimestamp): string => {
	const datePart = `${pad(ts.year, 4)}-${pad(ts.month, 2)}-${pad(ts.day, 2)}`
	const timePart = `${pad(ts.hour, 2)}:${pad(ts.minute, 2)}:${pad(ts.second, 2)}`
	const fracPart = ts.micros === 0 ? "" : `.${stripTrailingZeros(pad(ts.micros, 6))}`
	return `${datePart} ${timePart}${fracPart}+00`
}

/** ISO-8601 UTC text parameter accepted by PostgreSQL `timestamptz_in`. */
const pgTimestamptzParam = (ts: UtcTimestamp): string => {
	const datePart = `${pad(ts.year, 4)}-${pad(ts.month, 2)}-${pad(ts.day, 2)}`
	const timePart = `${pad(ts.hour, 2)}:${pad(ts.minute, 2)}:${pad(ts.second, 2)}`
	const fracPart = ts.micros === 0 ? "" : `.${pad(ts.micros, 6)}`
	return `${datePart}T${timePart}${fracPart}Z`
}

/** Exact UTC microseconds since 1970-01-01T00:00:00Z via Howard Hinnant's civil-to-days formula (no clock global). */
export const utcEpochMicros = (ts: UtcTimestamp): bigint => {
	const y = ts.month <= 2 ? ts.year - 1 : ts.year
	const era = Math.floor(y / 400)
	const yoe = y - era * 400
	const doy = Math.floor((153 * (ts.month + (ts.month > 2 ? -3 : 9)) + 2) / 5) + ts.day - 1
	const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
	const days = BigInt(era * 146_097 + doe - 719_468)
	const secs =
		days * 86_400n + BigInt(ts.hour) * 3_600n + BigInt(ts.minute) * 60n + BigInt(ts.second)
	return secs * 1_000_000n + BigInt(ts.micros)
}

/** PostgreSQL 19 `jsonb_out`: length-then-unsigned-byte key ordering, `": "` and `", "` spacing. */
export const pgJsonbOut = (value: Json): string => {
	if (typeof value === "boolean") {
		return value ? "true" : "false"
	}
	if (typeof value === "string") {
		return writeJson(value)
	}
	switch (value.tag) {
		case "JsonNull":
			return "null"
		case "JsonNumber":
			return value.text
		case "JsonArray":
			return `[${Arr.join(Arr.map(value.items, pgJsonbOut), ", ")}]`
		case "JsonObject": {
			const sorted = [...value.members].sort(([a], [b]) => {
				const lenDiff = utf8Encoder.encode(a).byteLength - utf8Encoder.encode(b).byteLength
				return lenDiff !== 0 ? lenDiff : compareCodePoints(a, b)
			})
			return `{${Arr.join(
				Arr.map(sorted, ([k, v]) => `${writeJson(k)}: ${pgJsonbOut(v)}`),
				", "
			)}}`
		}
	}
}

const isPgArraySpace = (ch: string): boolean =>
	ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\v" || ch === "\f"

const needsPgArrayQuote = (elem: string): boolean => {
	if (elem === "" || Str.toUpperCase(elem) === "NULL") {
		return true
	}
	for (let i = 0; i < elem.length; i += 1) {
		const ch = elem[i] ?? ""
		if (ch === '"' || ch === "\\" || ch === "{" || ch === "}" || ch === "," || isPgArraySpace(ch)) {
			return true
		}
	}
	return false
}

const formatPgArrayElement = (elem: string): string =>
	needsPgArrayQuote(elem)
		? `"${Str.replaceAll('"', '\\"')(Str.replaceAll("\\", "\\\\")(elem))}"`
		: elem

/** PostgreSQL 19 `array_out` for a one-dimensional `text[]` with no NULL elements. */
export const pgTextArrayOut = (elements: ReadonlyArray<string>): string =>
	`{${Arr.join(Arr.map(elements, formatPgArrayElement), ",")}}`

/** Expected raw text cells returned by `adminConnection` for one row of `items`. */
export const expectedRowCells = (row: GeneratedRow): ReadonlyArray<string> => [
	String(row.id),
	row.text,
	pgInt8Out(row.int8),
	row.numeric,
	pgBoolOut(row.bool),
	pgJsonbOut(row.jsonb),
	pgTextArrayOut(row.textArr),
	pgTimestamptzOut(row.tstz),
	pgByteaOut(row.bytea),
	row.uuid,
	String(row.int2),
	String(row.float8)
]

/** Expected `COALESCE(..., '__NULL__')` rows from `nullable_items`, matching `pg-source.ts`'s SQL-side NULL handling. */
export const expectedCoalescedNullableRows = (
	testCase: AdminCase
): ReadonlyArray<ReadonlyArray<string>> => {
	const base = testCase.rows[0]
	return Arr.map(columnTypes, (col, idx) => [
		String(idx + 1),
		col === "text" ? "__NULL__" : base.text,
		col === "int8" ? "__NULL__" : pgInt8Out(base.int8),
		col === "numeric" ? "__NULL__" : base.numeric,
		col === "bool" ? "__NULL__" : base.bool ? "true" : "false",
		col === "jsonb" ? "__NULL__" : pgJsonbOut(base.jsonb),
		col === "text_arr" ? "__NULL__" : pgTextArrayOut(base.textArr),
		col === "tstz" ? "__NULL__" : pgTimestamptzOut(base.tstz),
		col === "bytea" ? "__NULL__" : pgByteaOut(base.bytea)
	])
}

/** Expected 400-row large multi-DataRow result derived directly from `largeToken`. */
export const expectedLargeRows = (largeToken: string): ReadonlyArray<ReadonlyArray<string>> => {
	const body = Str.repeat(32)(largeToken)
	return Arr.makeBy(largeResultRowCount, (i) => {
		const ord = String(i + 1)
		return [ord, `${body}:${ord}`]
	})
}

const textTokens = [
	"",
	"alpha",
	"beta",
	"NULL",
	"null",
	"a,b",
	'q"uote',
	"back\\slash",
	"{braces}",
	"with space",
	"line1\nline2",
	"tab\there",
	"café",
	"日本語",
	"🚀"
] as const

const textGen: Gen<string> = weighted([
	[3, (s) => s.draw(element(textTokens))],
	[
		2,
		(s) =>
			`${s.draw(element(textTokens))}-${String(s.draw(int(0, 999)))}-${s.draw(element(textTokens))}`
	]
])

const boundaryInt8s = [
	9_007_199_254_740_991n,
	9_007_199_254_740_992n,
	9_007_199_254_740_993n,
	9_007_199_254_740_995n,
	-9_007_199_254_740_992n,
	-9_007_199_254_740_993n,
	9_223_372_036_854_775_807n,
	-9_223_372_036_854_775_808n
] as const

const int8Gen: Gen<bigint> = weighted([
	[3, (s) => BigInt(s.draw(int(-10_000, 10_000)))],
	[4, (s) => s.draw(element(boundaryInt8s))],
	[
		3,
		(s) => {
			const sign = s.draw(boolean) ? 1n : -1n
			const high = BigInt(s.draw(int(1, 500_000))) << 36n
			const low = BigInt(s.draw(int(1, 1_023))) * 2n + 1n
			return sign * (high + low)
		}
	]
])

const digitGen: Gen<string> = (s) => String(s.draw(int(0, 9)))

const digitsOf =
	(count: number): Gen<string> =>
	(s) =>
		Arr.join(
			Array.from({ length: count }, () => s.draw(digitGen)),
			""
		)

const numericGen: Gen<string> = (s) => {
	const intPart = s.draw(
		weighted([
			[2, () => "0"],
			[3, (u) => `${String(u.draw(int(1, 9)))}${u.draw(digitsOf(u.draw(int(0, 5))))}`],
			[2, (u) => `${String(u.draw(int(1, 9)))}${u.draw(digitsOf(u.draw(int(16, 22))))}`]
		])
	)
	const fracPart = s.draw(
		weighted([
			[2, () => ""],
			[5, (u) => `${u.draw(digitsOf(u.draw(int(1, 4))))}0`],
			[3, (u) => `${u.draw(digitsOf(u.draw(int(0, 4))))}${String(u.draw(int(1, 9)))}`]
		])
	)
	const allZero =
		intPart === "0" && (fracPart === "" || Arr.every(Str.split(fracPart, ""), (ch) => ch === "0"))
	const negative = !allZero && s.draw(boolean)
	return `${negative ? "-" : ""}${intPart}${fracPart === "" ? "" : `.${fracPart}`}`
}

const jsonKeyPool = ["a", "z", "bb", "ab", "é", "nested", "count", "flag", "日本語"] as const

const jsonLeafGen: Gen<Json> = weighted<Json>([
	[2, () => jsonNull],
	[2, (s) => s.draw(boolean)],
	[3, (s) => jsonNumber(String(s.draw(int(-50_000, 50_000))))],
	[3, (s) => s.draw(element(textTokens))]
])

const jsonbGen: Gen<Json> = weighted<Json>([
	[
		5,
		(s) => {
			const count = s.draw(int(0, 4))
			const entries: Array<readonly [string, Json]> = []
			const seen = new Set<string>()
			for (let i = 0; i < count; i += 1) {
				const key = s.draw(element(jsonKeyPool))
				if (seen.has(key)) {
					continue
				}
				seen.add(key)
				const val = s.draw(
					weighted<Json>([
						[3, jsonLeafGen],
						[1, (u) => jsonArray(u.draw(array(jsonLeafGen, { min: 0, max: 3 })))]
					])
				)
				entries.push([key, val])
			}
			return jsonObject(entries)
		}
	],
	[2, (s) => jsonArray(s.draw(array(jsonLeafGen, { min: 0, max: 4 })))],
	[1, jsonLeafGen]
])

const textArrGen: Gen<ReadonlyArray<string>> = weighted([
	[3, () => []],
	[3, (s) => [s.draw(textGen)]],
	[4, (s) => s.draw(array(textGen, { min: 2, max: 4 }))]
])

const tstzGen: Gen<UtcTimestamp> = (s) => ({
	year: s.draw(int(1970, 2099)),
	month: s.draw(int(1, 12)),
	day: s.draw(int(1, 28)),
	hour: s.draw(int(0, 23)),
	minute: s.draw(int(0, 59)),
	second: s.draw(int(0, 59)),
	micros: s.draw(
		weighted([
			[3, () => 0],
			[3, (u) => u.draw(int(1, 9)) * 100_000],
			[4, (u) => u.draw(int(1, 999_999))]
		])
	)
})

const byteaGen: Gen<Uint8Array> = weighted([
	[3, () => new Uint8Array(0)],
	[7, (s) => Uint8Array.from(s.draw(array(int(0, 255), { min: 1, max: 12 })))]
])

const hexDigits = [
	"0",
	"1",
	"2",
	"3",
	"4",
	"5",
	"6",
	"7",
	"8",
	"9",
	"a",
	"b",
	"c",
	"d",
	"e",
	"f"
] as const

const hexOf =
	(count: number): Gen<string> =>
	(s) =>
		Arr.join(
			Array.from({ length: count }, () => s.draw(element(hexDigits))),
			""
		)

const uuidGen: Gen<string> = (s) =>
	`${s.draw(hexOf(8))}-${s.draw(hexOf(4))}-4${s.draw(hexOf(3))}-8${s.draw(hexOf(3))}-${s.draw(hexOf(12))}`

const int2Gen: Gen<number> = weighted([
	[2, () => -32_768],
	[2, () => 0],
	[2, () => 32_767],
	[4, (s) => s.draw(int(1, 60))],
	[2, (s) => s.draw(int(-32_768, 32_767))]
])

const float8Gen: Gen<number> = weighted([
	[2, () => 0],
	[4, (s) => s.draw(int(-4_000, 4_000)) / 8],
	[4, (s) => s.draw(int(-10_000, 10_000)) / 100]
])

const largeTokenGen: Gen<string> = (s) => {
	const a = s.draw(int(0, 999))
	const b = s.draw(int(0, 999))
	return `[${pad(a, 3)}.125,-${pad(b, 3)}.25,0.5,0.75,1.0]`
}

/** Generates a full `AdminCase` over rows, order, typed/uncast parameters, pipeline fault, read-only write, and large result. */
export const adminCaseGen: Gen<AdminCase> = (s) => {
	const rowCount = s.draw(int(3, 5))
	const zeroDivisorIndex = s.draw(int(0, rowCount - 1))
	const builtRows = Array.from({ length: rowCount }, (_, idx): GeneratedRow => ({
		id: idx + 1,
		text: s.draw(textGen),
		int8: s.draw(int8Gen),
		numeric: s.draw(numericGen),
		bool: s.draw(boolean),
		jsonb: s.draw(jsonbGen),
		textArr: s.draw(textArrGen),
		tstz: s.draw(tstzGen),
		bytea: s.draw(byteaGen),
		uuid: s.draw(uuidGen),
		int2: s.draw(int2Gen),
		float8: s.draw(float8Gen),
		divisor: idx === zeroDivisorIndex ? 0 : s.draw(int(1, 9))
	}))
	const [first, ...rest] = builtRows
	if (first === undefined) {
		return assert.fail("rowCount >= 3 guarantees a first row")
	}
	const rows: Arr.NonEmptyReadonlyArray<GeneratedRow> = [first, ...rest]
	const probeIndex = s.draw(int(0, rowCount - 1))
	const existingSingle = Arr.findFirst(rows, (r) => r.textArr.length === 1)
	const existingMany = Arr.findFirst(rows, (r) => r.textArr.length >= 2)
	const singleProbe = Option.match(existingSingle, {
		onNone: () => [s.draw(textGen)],
		onSome: (r) => r.textArr
	})
	const manyProbe = Option.match(existingMany, {
		onNone: () => s.draw(array(textGen, { min: 2, max: 4 })),
		onSome: (r) => r.textArr
	})
	const secondRow = Arr.getUnsafe(rows, 1)
	const thirdRow = Arr.getUnsafe(rows, 2)
	const pipelineCount = s.draw(int(3, 6))
	const pipelineFailAt = s.draw(int(0, pipelineCount - 1))
	return {
		rows,
		orderDir: s.draw(element(["ASC", "DESC"] as const)),
		probeIndex,
		zeroDivisorIndex,
		arrayProbes: {
			empty: [],
			single: singleProbe,
			many: manyProbe
		},
		uuidProbes: {
			empty: [],
			single: [Arr.getUnsafe(rows, probeIndex).uuid],
			many: [first.uuid, secondRow.uuid, thirdRow.uuid]
		},
		int2Probes: {
			empty: [],
			single: [Arr.getUnsafe(rows, probeIndex).int2],
			many: [first.int2, secondRow.int2, thirdRow.int2]
		},
		byteaParamMode: s.draw(element(["binary", "hexText"] as const)),
		largeToken: s.draw(largeTokenGen),
		pipelineCount,
		pipelineFailAt,
		pipelineFault: s.draw(element(["divisionByZero", "castFailure", "missingRelation"] as const)),
		writeKind: s.draw(element(["insert", "update", "delete"] as const))
	}
}

/** Opens a superuser `pg.Client` over `member.socket` in `database`, closed with its scope. */
export const superuserClient = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end())
	)

/** Seeds `items` with the generated rows and `nullable_items` with 8 rows (each holding `NULL` in one column type). */
export const seedCaseDatabase = (
	member: PgMember,
	database: string,
	testCase: AdminCase
): Effect.Effect<void> =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* superuserClient(member, database)
			for (const row of testCase.rows) {
				yield* Effect.promise(() =>
					c.query(
						"INSERT INTO items (id, c_text, c_int8, c_numeric, c_bool, c_jsonb, c_text_arr, c_tstz, c_bytea, c_uuid, c_int2, c_float8, c_divisor) VALUES ($1::int4, $2::text, $3::int8, $4::numeric, $5::bool, $6::jsonb, $7::text[], $8::timestamptz, $9::bytea, $10::uuid, $11::int2, $12::float8, $13::int4)",
						[
							row.id,
							row.text,
							pgInt8Out(row.int8),
							row.numeric,
							row.bool,
							writeJson(row.jsonb),
							wire.arrayLiteral(row.textArr),
							pgTimestamptzParam(row.tstz),
							Buffer.from(row.bytea),
							row.uuid,
							row.int2,
							row.float8,
							row.divisor
						]
					)
				)
			}
			const base = testCase.rows[0]
			for (const [idx, col] of columnTypes.entries()) {
				yield* Effect.promise(() =>
					c.query(
						"INSERT INTO nullable_items (id, c_text, c_int8, c_numeric, c_bool, c_jsonb, c_text_arr, c_tstz, c_bytea) VALUES ($1::int4, $2::text, $3::int8, $4::numeric, $5::bool, $6::jsonb, $7::text[], $8::timestamptz, $9::bytea)",
						[
							idx + 1,
							col === "text" ? null : base.text,
							col === "int8" ? null : pgInt8Out(base.int8),
							col === "numeric" ? null : base.numeric,
							col === "bool" ? null : base.bool,
							col === "jsonb" ? null : writeJson(base.jsonb),
							col === "text_arr" ? null : wire.arrayLiteral(base.textArr),
							col === "tstz" ? null : pgTimestamptzParam(base.tstz),
							col === "bytea" ? null : Buffer.from(base.bytea)
						]
					)
				)
			}
		})
	)

/** Queries `pg_stat_activity` from `"postgres"` for any client backend matching `pids` or connected to `database`. */
const remainingClientBackends = (
	member: PgMember,
	database: string,
	pids: ReadonlyArray<number>
): Effect.Effect<ReadonlyArray<string>> =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* superuserClient(member, "postgres")
			const res = yield* Effect.promise(() =>
				c.query<Array<string>>({
					text: "SELECT pid::text, coalesce(datname, ''), coalesce(application_name, '') FROM pg_catalog.pg_stat_activity WHERE backend_type = 'client backend' AND (pid = ANY($1::int4[]) OR datname = $2)",
					values: [pids, database],
					rowMode: "array"
				})
			)
			return Arr.map(res.rows, (r) => Arr.join(r, "|"))
		})
	)

/** Queries `pg_stat_activity` from `"postgres"` specifically for `pids` (used while the child process is still alive). */
const liveBackendsForPids = (
	member: PgMember,
	pids: ReadonlyArray<number>
): Effect.Effect<ReadonlyArray<string>> =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* superuserClient(member, "postgres")
			const res = yield* Effect.promise(() =>
				c.query<Array<string>>({
					text: "SELECT pid::text, coalesce(datname, ''), coalesce(application_name, '') FROM pg_catalog.pg_stat_activity WHERE backend_type = 'client backend' AND pid = ANY($1::int4[])",
					values: [pids],
					rowMode: "array"
				})
			)
			return Arr.map(res.rows, (r) => Arr.join(r, "|"))
		})
	)

const pgArrayLiteralOf = (items: ReadonlyArray<string>): string => `{${Arr.join(items, ",")}}`

/** Serializes the child request JSON for `testCase` using `@bjornpagen/grizzle-text/json`. */
const buildChildRequestJson = (testCase: AdminCase): string => {
	const probe = Arr.getUnsafe(testCase.rows, testCase.probeIndex)
	const zeroRow = Arr.getUnsafe(testCase.rows, testCase.zeroDivisorIndex)
	const rowIds = Arr.map(testCase.rows, (r) => jsonNumber(String(r.id)))
	return writeJson(
		jsonObject([
			["orderDir", testCase.orderDir],
			["rowIds", jsonArray(rowIds)],
			["zeroDivisorId", jsonNumber(String(zeroRow.id))],
			[
				"probe",
				jsonObject([
					["text", probe.text],
					["int8", pgInt8Out(probe.int8)],
					["numeric", probe.numeric],
					["bool", probe.bool ? "true" : "false"],
					["jsonb", writeJson(probe.jsonb)],
					["textArrLiteral", wire.arrayLiteral(probe.textArr)],
					["tstz", pgTimestamptzParam(probe.tstz)],
					["byteaHex", pgByteaHex(probe.bytea)],
					["byteaMode", testCase.byteaParamMode],
					["float8", String(probe.float8)]
				])
			],
			[
				"arrayProbes",
				jsonObject([
					["empty", wire.arrayLiteral(testCase.arrayProbes.empty)],
					["single", wire.arrayLiteral(testCase.arrayProbes.single)],
					["many", wire.arrayLiteral(testCase.arrayProbes.many)]
				])
			],
			[
				"uuidProbes",
				jsonObject([
					["empty", pgArrayLiteralOf(testCase.uuidProbes.empty)],
					["single", pgArrayLiteralOf(testCase.uuidProbes.single)],
					["many", pgArrayLiteralOf(testCase.uuidProbes.many)]
				])
			],
			[
				"int2Probes",
				jsonObject([
					["empty", pgArrayLiteralOf(Arr.map(testCase.int2Probes.empty, String))],
					["single", pgArrayLiteralOf(Arr.map(testCase.int2Probes.single, String))],
					["many", pgArrayLiteralOf(Arr.map(testCase.int2Probes.many, String))]
				])
			],
			["largeCount", jsonNumber(String(largeResultRowCount))],
			["largeToken", testCase.largeToken],
			["concurrentCount", jsonNumber(String(concurrentConnectionCount))],
			["pipelineCount", jsonNumber(String(testCase.pipelineCount))],
			["pipelineFailAt", jsonNumber(String(testCase.pipelineFailAt))],
			["pipelineFault", testCase.pipelineFault],
			["writeKind", testCase.writeKind]
		])
	)
}

/**
 * Plain ESM JavaScript executed by the main child Node process under a minimal `PG*` environment (`extendEnv: false`),
 * importing `@bjornpagen/grizzle/run` directly from the checkout's `cwd` so every kill mutant on disk takes effect.
 *
 * After every scope closes, the child writes ONE JSON line to stdout and pauses on `process.stdin` until the parent
 * finishes inspecting `pg_stat_activity` from the server side and closes stdin, upon which the child calls
 * `process.exit(0)` immediately so even a leaked open socket fails the parent's assertion instead of hanging.
 */
const mainChildProgram = Arr.join(
	[
		`import { adminConnection, meteredAdminConnection, sqlStateText } from "@bjornpagen/grizzle/run"`,
		`import { Effect } from "effect"`,
		`const req = JSON.parse(process.argv[1])`,
		`const encodeOutcome = (o) => {`,
		`	if (o.tag === "Answered") return { tag: "Answered", command: o.answer.command, rows: o.answer.rows }`,
		`	if (o.failure.tag === "Server") return { tag: "Failed", failureTag: "Server", sqlstate: sqlStateText(o.failure.code), codeTag: o.failure.code.tag, message: o.failure.message }`,
		`	if (o.failure.tag === "Ended") return { tag: "Failed", failureTag: "Ended", sqlstate: sqlStateText(o.failure.code), message: o.failure.message }`,
		`	return { tag: "Failed", failureTag: "Lost", message: o.failure.message }`,
		`}`,
		`const selectAllItems = "SELECT id, c_text, c_int8, c_numeric, c_bool, c_jsonb, c_text_arr, c_tstz, c_bytea, c_uuid, c_int2, c_float8 FROM items ORDER BY id "`,
		`const program = Effect.gen(function* () {`,
		`	const scope1 = yield* Effect.scoped(Effect.gen(function* () {`,
		`		const metered = yield* meteredAdminConnection`,
		`		const conn = metered.connection`,
		`		const key = conn.key.tag === "Backend" ? { tag: "Backend", pid: conn.key.key.pid, secret: conn.key.key.secret } : { tag: "Pooled" }`,
		`		const byteaParam = req.probe.byteaMode === "binary" ? Uint8Array.fromHex(req.probe.byteaHex) : "\\\\x" + req.probe.byteaHex`,
		`		const tripsBeforeTx1 = metered.roundTrips()`,
		`		const tx1Begin = conn.utility("BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED READ ONLY")`,
		`		const tx1SetLocal = conn.utility("SET LOCAL enable_seqscan = off")`,
		`		const tx1CheckSetLocal = conn.statement("", "SELECT current_setting('enable_seqscan')", [])`,
		`		const tx1Pid = conn.statement("", "SELECT pg_catalog.pg_backend_pid()::text", [])`,
		`		const tx1Rows = conn.statement("", selectAllItems + req.orderDir, [])`,
		`		const tx1Empty = conn.statement("", "SELECT id, c_text FROM items WHERE id = $1::int4", ["-999999"])`,
		`		const tx1ParamText = conn.statement("", "SELECT id FROM items WHERE c_text = $1::text ORDER BY id", [req.probe.text])`,
		`		const tx1ParamInt8 = conn.statement("", "SELECT id FROM items WHERE c_int8 = $1::int8 ORDER BY id", [req.probe.int8])`,
		`		const tx1ParamNumeric = conn.statement("", "SELECT id FROM items WHERE c_numeric = $1::numeric ORDER BY id", [req.probe.numeric])`,
		`		const tx1ParamBool = conn.statement("", "SELECT id FROM items WHERE c_bool = $1::bool ORDER BY id", [req.probe.bool])`,
		`		const tx1ParamJsonb = conn.statement("", "SELECT id FROM items WHERE c_jsonb = $1::jsonb ORDER BY id", [req.probe.jsonb])`,
		`		const tx1ParamTextArr = conn.statement("", "SELECT id FROM items WHERE c_text_arr = $1::text[] ORDER BY id", [req.probe.textArrLiteral])`,
		`		const tx1ParamTstz = conn.statement("", "SELECT id FROM items WHERE c_tstz = $1::timestamptz ORDER BY id", [req.probe.tstz])`,
		`		const tx1ParamBytea = conn.statement("", "SELECT id FROM items WHERE c_bytea = $1::bytea ORDER BY id", [byteaParam])`,
		`		const tx1ArrEmpty = conn.statement("", "SELECT id FROM items WHERE c_text_arr = $1::text[] ORDER BY id", [req.arrayProbes.empty])`,
		`		const tx1ArrSingle = conn.statement("", "SELECT id FROM items WHERE c_text_arr = $1::text[] ORDER BY id", [req.arrayProbes.single])`,
		`		const tx1ArrMany = conn.statement("", "SELECT id FROM items WHERE c_text_arr = $1::text[] ORDER BY id", [req.arrayProbes.many])`,
		`		const tx1UncastText = conn.statement("", "SELECT id FROM items WHERE c_text = $1 ORDER BY id", [req.probe.text])`,
		`		const tx1UncastDecodeHex = conn.statement("", "SELECT id FROM items WHERE c_bytea = decode($1, 'hex') ORDER BY id", [req.probe.byteaHex])`,
		`		const tx1UuidEmpty = conn.statement("", "SELECT id FROM items WHERE c_uuid = ANY($1::uuid[]) ORDER BY id", [req.uuidProbes.empty])`,
		`		const tx1UuidSingle = conn.statement("", "SELECT id FROM items WHERE c_uuid = ANY($1::uuid[]) ORDER BY id", [req.uuidProbes.single])`,
		`		const tx1UuidMany = conn.statement("", "SELECT id FROM items WHERE c_uuid = ANY($1::uuid[]) ORDER BY id", [req.uuidProbes.many])`,
		`		const tx1Int2Empty = conn.statement("", "SELECT id FROM items WHERE c_int2 = ANY($1::int2[]) ORDER BY id", [req.int2Probes.empty])`,
		`		const tx1Int2Single = conn.statement("", "SELECT id FROM items WHERE c_int2 = ANY($1::int2[]) ORDER BY id", [req.int2Probes.single])`,
		`		const tx1Int2Many = conn.statement("", "SELECT id FROM items WHERE c_int2 = ANY($1::int2[]) ORDER BY id", [req.int2Probes.many])`,
		`		const tx1Float8 = conn.statement("", "SELECT id FROM items WHERE c_float8 <= $1::float8 ORDER BY id", [req.probe.float8])`,
		`		const tx1CoalescedNulls = conn.statement("", "SELECT id, COALESCE(c_text, '__NULL__'), COALESCE(c_int8::text, '__NULL__'), COALESCE(c_numeric::text, '__NULL__'), COALESCE(c_bool::text, '__NULL__'), COALESCE(c_jsonb::text, '__NULL__'), COALESCE(c_text_arr::text, '__NULL__'), COALESCE(c_tstz::text, '__NULL__'), COALESCE(c_bytea::text, '__NULL__') FROM nullable_items ORDER BY id", [])`,
		`		const tx1Large = conn.statement("", "SELECT g::text AS g_text, repeat($2, 32) || ':' || g::text FROM pg_catalog.generate_series(1, $1::int4) AS g ORDER BY g", [String(req.largeCount), req.largeToken])`,
		`		const tx1Commit = conn.utility("COMMIT")`,
		`		const tx1Settled = yield* Effect.promise(() => Promise.all([tx1Begin, tx1SetLocal, tx1CheckSetLocal, tx1Pid, tx1Rows, tx1Empty, tx1ParamText, tx1ParamInt8, tx1ParamNumeric, tx1ParamBool, tx1ParamJsonb, tx1ParamTextArr, tx1ParamTstz, tx1ParamBytea, tx1ArrEmpty, tx1ArrSingle, tx1ArrMany, tx1UncastText, tx1UncastDecodeHex, tx1UuidEmpty, tx1UuidSingle, tx1UuidMany, tx1Int2Empty, tx1Int2Single, tx1Int2Many, tx1Float8, tx1CoalescedNulls, tx1Large, tx1Commit]))`,
		`		const tx1RoundTrips = metered.roundTrips() - tripsBeforeTx1`,
		`		const tripsBeforeNullObs = metered.roundTrips()`,
		`		const nullBegin = conn.utility("BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED READ ONLY")`,
		`		const setLocalReset = conn.statement("", "SELECT current_setting('enable_seqscan')", [])`,
		`		const nullProbes = []`,
		`		for (let i = 1; i <= 8; i += 1) {`,
		`			nullProbes.push(conn.statement("", "SELECT id, c_text, c_int8, c_numeric, c_bool, c_jsonb, c_text_arr, c_tstz, c_bytea FROM nullable_items WHERE id = $1::int4", [String(i)]))`,
		`		}`,
		`		const nullCount = conn.statement("", "SELECT count(*)::text FROM nullable_items WHERE c_text IS NULL OR c_int8 IS NULL OR c_numeric IS NULL OR c_bool IS NULL OR c_jsonb IS NULL OR c_text_arr IS NULL OR c_tstz IS NULL OR c_bytea IS NULL", [])`,
		`		const nullCommit = conn.utility("COMMIT")`,
		`		const nullSettled = yield* Effect.promise(() => Promise.all([nullBegin, setLocalReset, ...nullProbes, nullCount, nullCommit]))`,
		`		const nullRoundTrips = metered.roundTrips() - tripsBeforeNullObs`,
		`		const tripsBeforeTx2 = metered.roundTrips()`,
		`		const tx2Begin = conn.utility("BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED READ ONLY")`,
		`		const tx2Stmts = []`,
		`		for (let i = 0; i < req.pipelineCount; i += 1) {`,
		`			const rid = String(req.rowIds[i % req.rowIds.length])`,
		`			if (i < req.pipelineFailAt) {`,
		`				tx2Stmts.push(conn.statement("", "SELECT $1::text, c_int8 FROM items WHERE id = $2::int4", ["step-" + i, rid]))`,
		`			} else if (i === req.pipelineFailAt) {`,
		`				if (req.pipelineFault === "divisionByZero") {`,
		`					tx2Stmts.push(conn.statement("", "SELECT id, (100 / c_divisor)::text FROM items WHERE id = $1::int4", [String(req.zeroDivisorId)]))`,
		`				} else if (req.pipelineFault === "castFailure") {`,
		`					tx2Stmts.push(conn.statement("", "SELECT $1::int8", ["not_an_int8"]))`,
		`				} else {`,
		`					tx2Stmts.push(conn.statement("", "SELECT id FROM missing_relation_probe WHERE id = $1::int4", [rid]))`,
		`				}`,
		`			} else {`,
		`				tx2Stmts.push(conn.statement("", "SELECT $1::text, c_text FROM items WHERE id = $2::int4", ["after-" + i, rid]))`,
		`			}`,
		`		}`,
		`		const tx2Settled = yield* Effect.promise(() => Promise.all([tx2Begin, ...tx2Stmts]))`,
		`		const tx2RoundTrips = metered.roundTrips() - tripsBeforeTx2`,
		`		const tx2Rollback = yield* Effect.promise(() => conn.utility("ROLLBACK"))`,
		`		const tripsBeforeReuse = metered.roundTrips()`,
		`		const reuseBegin = conn.utility("BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED READ ONLY")`,
		`		const reuseRead = conn.statement("", "SELECT pg_catalog.pg_backend_pid()::text, count(*)::text FROM items", [])`,
		`		const reuseCommit = conn.utility("COMMIT")`,
		`		const reuseSettled = yield* Effect.promise(() => Promise.all([reuseBegin, reuseRead, reuseCommit]))`,
		`		const reuseRoundTrips = metered.roundTrips() - tripsBeforeReuse`,
		`		const tripsBeforeTx3 = metered.roundTrips()`,
		`		const tx3Begin = conn.utility("BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED READ ONLY")`,
		`		const tx3Write = req.writeKind === "insert"`,
		`			? conn.statement("", "INSERT INTO items (id, c_text, c_int8, c_numeric, c_bool, c_jsonb, c_text_arr, c_tstz, c_bytea, c_uuid, c_int2, c_float8, c_divisor) VALUES (9999, $1::text, 1, 1.0, true, '{}'::jsonb, '{}'::text[], '2026-01-01T00:00:00Z'::timestamptz, '\\\\x01'::bytea, '00000000-0000-4000-8000-000000000000'::uuid, 1, 0.5, 1)", ["ro"])`,
		`			: req.writeKind === "update"`,
		`				? conn.statement("", "UPDATE items SET c_text = $1::text WHERE id = $2::int4", ["mutated", String(req.rowIds[0])])`,
		`				: conn.statement("", "DELETE FROM items WHERE id = $1::int4", [String(req.rowIds[0])])`,
		`		const tx3Trailing = conn.statement("", "SELECT count(*)::text FROM items", [])`,
		`		const tx3Settled = yield* Effect.promise(() => Promise.all([tx3Begin, tx3Write, tx3Trailing]))`,
		`		const tx3RoundTrips = metered.roundTrips() - tripsBeforeTx3`,
		`		const tx3Rollback = yield* Effect.promise(() => conn.utility("ROLLBACK"))`,
		`		const afterRoBegin = conn.utility("BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED READ ONLY")`,
		`		const afterRoRows = conn.statement("", selectAllItems + "ASC", [])`,
		`		const afterRoCommit = conn.utility("COMMIT")`,
		`		const afterRoSettled = yield* Effect.promise(() => Promise.all([afterRoBegin, afterRoRows, afterRoCommit]))`,
		`		return {`,
		`			key,`,
		`			tx1: {`,
		`				roundTrips: tx1RoundTrips,`,
		`				begin: encodeOutcome(tx1Settled[0]),`,
		`				setLocal: encodeOutcome(tx1Settled[1]),`,
		`				checkSetLocal: encodeOutcome(tx1Settled[2]),`,
		`				pid: encodeOutcome(tx1Settled[3]),`,
		`				rows: encodeOutcome(tx1Settled[4]),`,
		`				empty: encodeOutcome(tx1Settled[5]),`,
		`				params: tx1Settled.slice(6, 14).map(encodeOutcome),`,
		`				arrayProbes: tx1Settled.slice(14, 17).map(encodeOutcome),`,
		`				uncast: tx1Settled.slice(17, 19).map(encodeOutcome),`,
		`				uuidProbes: tx1Settled.slice(19, 22).map(encodeOutcome),`,
		`				int2Probes: tx1Settled.slice(22, 25).map(encodeOutcome),`,
		`				float8: encodeOutcome(tx1Settled[25]),`,
		`				coalescedNulls: encodeOutcome(tx1Settled[26]),`,
		`				large: encodeOutcome(tx1Settled[27]),`,
		`				commit: encodeOutcome(tx1Settled[28])`,
		`			},`,
		`			nullObs: {`,
		`				roundTrips: nullRoundTrips,`,
		`				begin: encodeOutcome(nullSettled[0]),`,
		`				setLocalReset: encodeOutcome(nullSettled[1]),`,
		`				probes: nullSettled.slice(2, 10).map(encodeOutcome),`,
		`				nullCount: encodeOutcome(nullSettled[10]),`,
		`				commit: encodeOutcome(nullSettled[11])`,
		`			},`,
		`			tx2: {`,
		`				roundTrips: tx2RoundTrips,`,
		`				begin: encodeOutcome(tx2Settled[0]),`,
		`				stmts: tx2Settled.slice(1).map(encodeOutcome),`,
		`				rollback: encodeOutcome(tx2Rollback),`,
		`				reuseRoundTrips,`,
		`				reuse: reuseSettled.map(encodeOutcome)`,
		`			},`,
		`			tx3: {`,
		`				roundTrips: tx3RoundTrips,`,
		`				begin: encodeOutcome(tx3Settled[0]),`,
		`				write: encodeOutcome(tx3Settled[1]),`,
		`				trailing: encodeOutcome(tx3Settled[2]),`,
		`				rollback: encodeOutcome(tx3Rollback),`,
		`				afterRo: afterRoSettled.map(encodeOutcome)`,
		`			}`,
		`		}`,
		`	}))`,
		`	const concurrent = yield* Effect.scoped(Effect.gen(function* () {`,
		`		const conns = yield* Effect.all(Array.from({ length: req.concurrentCount }, () => adminConnection), { concurrency: "unbounded" })`,
		`		const pids = conns.map((c) => c.key.tag === "Backend" ? c.key.key.pid : -1)`,
		`		const pidLiteral = "{" + pids.join(",") + "}"`,
		`		const settled = yield* Effect.promise(() => Promise.all(conns.map((c, idx) => Promise.all([`,
		`			c.utility("BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED READ ONLY"),`,
		`			c.utility("SET LOCAL application_name = 'oc_admin_worker_" + idx + "'"),`,
		`			c.statement("", "SELECT pg_catalog.pg_backend_pid()::text, current_setting('application_name'), count(*)::text FROM pg_catalog.pg_stat_activity WHERE pid = ANY($1::int4[])", [pidLiteral]),`,
		`			c.utility("COMMIT")`,
		`		]))))`,
		`		return { pids, workers: settled.map((arr) => arr.map(encodeOutcome)) }`,
		`	}))`,
		`	return { envKeys: Object.keys(process.env).sort(), scope1, concurrent }`,
		`})`,
		`const report = await Effect.runPromise(program)`,
		`process.stdout.write(JSON.stringify(report) + "\\n")`,
		`process.stdin.resume()`,
		`process.stdin.once("data", () => process.exit(0))`,
		`process.stdin.once("end", () => process.exit(0))`
	],
	"\n"
)

/** Plain ESM JavaScript executed by the isolation/ambient-USER child process. */
const isolationChildProgram = Arr.join(
	[
		`import { adminConnection } from "@bjornpagen/grizzle/run"`,
		`import { Effect } from "effect"`,
		`const outcome = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {`,
		`	const conn = yield* adminConnection`,
		`	const who = yield* Effect.promise(() => conn.statement("", "SELECT current_user::text, current_database()::text", []))`,
		`	return { keyTag: conn.key.tag, who }`,
		`})).pipe(Effect.result))`,
		`const envKeys = Object.keys(process.env).sort()`,
		`if (outcome._tag === "Failure") {`,
		`	const err = outcome.failure`,
		`	console.log(JSON.stringify({ envKeys, tag: "Failure", errorTag: err._tag, retry: err.retry, phase: err.phase, detail: err.detail }))`,
		`} else {`,
		`	const rows = outcome.success.who.tag === "Answered" ? outcome.success.who.answer.rows : []`,
		`	console.log(JSON.stringify({ envKeys, tag: "Success", keyTag: outcome.success.keyTag, rows }))`,
		`}`
	],
	"\n"
)

/** What one non-interactive child process execution produced: exit code, stdout, and stderr. */
interface ChildRun {
	readonly status: number
	readonly stdout: string
	readonly stderr: string
}

/** Result of the event-driven main child run, including server-side `pg_stat_activity` observed while child was still alive. */
interface MainChildExecution {
	readonly run: ChildRun
	readonly liveAfterScopeClose: ReadonlyArray<string>
	readonly liveAfterExit: ReadonlyArray<string>
	readonly childPids: ReadonlyArray<number>
}

const spawnSimpleChild = (
	checkoutRoot: string,
	program: string,
	argv: ReadonlyArray<string>,
	env: Readonly<Record<string, string>>
): Effect.Effect<ChildRun, never, ChildProcessSpawner.ChildProcessSpawner> =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* Effect.orDie(
				spawner.spawn(
					ChildProcess.make(
						process.execPath,
						[
							"--disable-proto=delete",
							"--disable-sigusr1",
							"--input-type=module",
							"-e",
							program,
							"--",
							...argv
						],
						{
							cwd: checkoutRoot,
							extendEnv: false,
							env,
							stdin: "ignore"
						}
					)
				)
			)
			const [stdout, stderr, status] = yield* Effect.orDie(
				Effect.all(
					[
						handle.stdout.pipe(Stream.decodeText, Stream.mkString),
						handle.stderr.pipe(Stream.decodeText, Stream.mkString),
						handle.exitCode
					],
					{ concurrency: "unbounded" }
				)
			)
			return { status: Number(status), stdout, stderr }
		})
	)

const extractPidsFromLine = (line: string): ReadonlyArray<number> => {
	const parsed = readJson(line)
	if (parsed.tag !== "Read" || !isObject(parsed.value)) {
		return []
	}
	const out: Array<number> = []
	const scope1 = parsed.value.members.get("scope1")
	if (scope1 !== undefined && isObject(scope1)) {
		const key = scope1.members.get("key")
		if (key !== undefined && isObject(key)) {
			const pid = key.members.get("pid")
			if (pid !== undefined) {
				const n = safeInteger(pid)
				if (n !== undefined && n > 0) {
					out.push(n)
				}
			}
		}
	}
	const concurrent = parsed.value.members.get("concurrent")
	if (concurrent !== undefined && isObject(concurrent)) {
		const pids = concurrent.members.get("pids")
		if (pids !== undefined && isArray(pids)) {
			for (const item of pids.items) {
				const n = safeInteger(item)
				if (n !== undefined && n > 0) {
					out.push(n)
				}
			}
		}
	}
	return out
}

/**
 * Runs the main `adminConnection` child process with ONLY `{ PGHOST, PGPORT, PGDATABASE, PGUSER }` in its environment.
 * Waits on the child's stdout line (emitted after every scope closes, while the child stays alive waiting on stdin),
 * immediately queries `pg_stat_activity` from `"postgres"` for the child's backend PIDs, then releases the child to
 * exit immediately (`process.exit(0)`) and verifies `pg_stat_activity` again after exit.
 */
export const runMainChildAndObserveScope = (
	checkoutRoot: string,
	member: PgMember,
	database: string,
	testCase: AdminCase
): Effect.Effect<MainChildExecution, never, ChildProcessSpawner.ChildProcessSpawner> =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* Effect.orDie(
				spawner.spawn(
					ChildProcess.make(
						process.execPath,
						[
							"--disable-proto=delete",
							"--disable-sigusr1",
							"--input-type=module",
							"-e",
							mainChildProgram,
							"--",
							buildChildRequestJson(testCase)
						],
						{
							cwd: checkoutRoot,
							extendEnv: false,
							env: {
								PGHOST: member.socket,
								PGPORT: String(member.port),
								PGDATABASE: database,
								PGUSER: bootstrapSuperuser()
							},
							stdin: "pipe"
						}
					)
				)
			)
			const stdinQueue = yield* Queue.unbounded<string, Cause.Done>()
			yield* Stream.fromQueue(stdinQueue).pipe(
				Stream.encodeText,
				Stream.run(handle.stdin),
				Effect.ignore,
				Effect.forkScoped
			)
			const stderrFiber = yield* handle.stderr.pipe(
				Stream.decodeText,
				Stream.mkString,
				Effect.orDie,
				Effect.forkScoped
			)
			const firstLine = yield* Deferred.make<Option.Option<string>>()
			const collectedLines: Array<string> = []
			const stdoutFiber = yield* handle.stdout.pipe(
				Stream.decodeText,
				Stream.splitLines,
				Stream.runForEach((line) =>
					Effect.gen(function* () {
						if (Str.isNonEmpty(line)) {
							collectedLines.push(line)
							yield* Deferred.succeed(firstLine, Option.some(line))
						}
					})
				),
				Effect.orDie,
				Effect.ensuring(Deferred.succeed(firstLine, Option.none())),
				Effect.forkScoped
			)

			const releaseChild = Queue.offer(stdinQueue, "bye\n").pipe(
				Effect.andThen(Queue.end(stdinQueue)),
				Effect.ignore
			)

			const observed = yield* Deferred.await(firstLine).pipe(
				Effect.flatMap((lineOpt) =>
					Option.match(lineOpt, {
						onNone: () =>
							Effect.succeed<{
								readonly pids: ReadonlyArray<number>
								readonly live: ReadonlyArray<string>
							}>({ pids: [], live: [] }),
						onSome: (line) => {
							const pids = extractPidsFromLine(line)
							return pids.length === 0
								? Effect.succeed({ pids, live: [] })
								: Effect.map(liveBackendsForPids(member, pids), (live) => ({ pids, live }))
						}
					})
				),
				Effect.ensuring(releaseChild)
			)

			const [status, stderr] = yield* Effect.all(
				[Effect.orDie(handle.exitCode), Fiber.join(stderrFiber), Fiber.join(stdoutFiber)],
				{ concurrency: "unbounded" }
			)
			const liveAfterExit = yield* remainingClientBackends(member, database, observed.pids)
			return {
				run: {
					status: Number(status),
					stdout: Arr.join(collectedLines, "\n"),
					stderr
				},
				liveAfterScopeClose: observed.live,
				liveAfterExit,
				childPids: observed.pids
			}
		})
	)

/** Runs the isolation / ambient-USER child process under the exact `env` map provided (with `extendEnv: false`). */
export const runIsolationChild = (
	checkoutRoot: string,
	env: Readonly<Record<string, string>>
): Effect.Effect<ChildRun, never, ChildProcessSpawner.ChildProcessSpawner> =>
	spawnSimpleChild(checkoutRoot, isolationChildProgram, [], env)

/** Decoded statement outcome from the child's one-line JSON report. */
export type ReportedOutcome =
	| {
			readonly tag: "Answered"
			readonly command: string
			readonly rows: ReadonlyArray<ReadonlyArray<string>>
	  }
	| {
			readonly tag: "Failed"
			readonly failureTag: "Server"
			readonly sqlstate: string
			readonly codeTag: string
			readonly message: string
	  }
	| {
			readonly tag: "Failed"
			readonly failureTag: "Ended"
			readonly sqlstate: string
			readonly message: string
	  }
	| {
			readonly tag: "Failed"
			readonly failureTag: "Lost"
			readonly message: string
	  }

/** Decoded report printed by `runMainChildAndObserveScope`. */
interface MainChildReport {
	readonly envKeys: ReadonlyArray<string>
	readonly key:
		| { readonly tag: "Backend"; readonly pid: number; readonly secret: number }
		| { readonly tag: "Pooled" }
	readonly tx1: {
		readonly roundTrips: number
		readonly begin: ReportedOutcome
		readonly setLocal: ReportedOutcome
		readonly checkSetLocal: ReportedOutcome
		readonly pid: ReportedOutcome
		readonly rows: ReportedOutcome
		readonly empty: ReportedOutcome
		readonly params: ReadonlyArray<ReportedOutcome>
		readonly arrayProbes: ReadonlyArray<ReportedOutcome>
		readonly uncast: ReadonlyArray<ReportedOutcome>
		readonly uuidProbes: ReadonlyArray<ReportedOutcome>
		readonly int2Probes: ReadonlyArray<ReportedOutcome>
		readonly float8: ReportedOutcome
		readonly coalescedNulls: ReportedOutcome
		readonly large: ReportedOutcome
		readonly commit: ReportedOutcome
	}
	readonly nullObs: {
		readonly roundTrips: number
		readonly begin: ReportedOutcome
		readonly setLocalReset: ReportedOutcome
		readonly probes: ReadonlyArray<ReportedOutcome>
		readonly nullCount: ReportedOutcome
		readonly commit: ReportedOutcome
	}
	readonly tx2: {
		readonly roundTrips: number
		readonly begin: ReportedOutcome
		readonly stmts: ReadonlyArray<ReportedOutcome>
		readonly rollback: ReportedOutcome
		readonly reuseRoundTrips: number
		readonly reuse: ReadonlyArray<ReportedOutcome>
	}
	readonly tx3: {
		readonly roundTrips: number
		readonly begin: ReportedOutcome
		readonly write: ReportedOutcome
		readonly trailing: ReportedOutcome
		readonly rollback: ReportedOutcome
		readonly afterRo: ReadonlyArray<ReportedOutcome>
	}
	readonly concurrent: {
		readonly pids: ReadonlyArray<number>
		readonly workers: ReadonlyArray<ReadonlyArray<ReportedOutcome>>
	}
}

/** Decoded report printed by `runIsolationChild`. */
type IsolationChildReport =
	| {
			readonly envKeys: ReadonlyArray<string>
			readonly tag: "Failure"
			readonly errorTag: string
			readonly retry: string
			readonly phase: string
			readonly detail: string
	  }
	| {
			readonly envKeys: ReadonlyArray<string>
			readonly tag: "Success"
			readonly keyTag: string
			readonly rows: ReadonlyArray<ReadonlyArray<string>>
	  }

/**
 * Parses the single JSON line from `run.stdout` after asserting `run.status === 0`.
 * Deliberately does NOT assert `run.stderr === ""` here so callers assert wire round-trip counts first (ensuring a
 * `pipeline: false` mutant dies on the round-trip count assertion rather than on pg's stderr deprecation notice).
 */
const parseSingleJsonLine = (run: ChildRun, label: string): Json => {
	assert.equal(
		run.status,
		0,
		`${label}: child exited ${String(run.status)} (stderr: ${run.stderr}, stdout: ${run.stdout})`
	)
	const lines = Arr.filter(Str.split(run.stdout, "\n"), Str.isNonEmpty)
	assert.equal(lines.length, 1, `${label}: expected exactly one JSON line, got ${lines.length}`)
	const parsed = readJson(Arr.getUnsafe(lines, 0))
	if (parsed.tag !== "Read") {
		return assert.fail(`${label}: invalid JSON at ${parsed.fault.at}: ${parsed.fault.fault}`)
	}
	return parsed.value
}

const fieldOf = (value: Json, key: string, where: string): Json => {
	if (!isObject(value)) {
		return assert.fail(`${where}: expected JSON object`)
	}
	const found = value.members.get(key)
	return found ?? assert.fail(`${where}: missing member ${key}`)
}

const stringOf = (value: Json, where: string): string =>
	typeof value === "string" ? value : assert.fail(`${where}: expected string`)

const intOf = (value: Json, where: string): number => {
	if (!isNumber(value)) {
		return assert.fail(`${where}: expected number`)
	}
	const n = safeInteger(value)
	return n ?? assert.fail(`${where}: expected safe integer`)
}

const arrayOf = (value: Json, where: string): ReadonlyArray<Json> =>
	isArray(value) ? value.items : assert.fail(`${where}: expected array`)

const stringArrayOf = (value: Json, where: string): ReadonlyArray<string> =>
	Arr.map(arrayOf(value, where), (item, i) => stringOf(item, `${where}[${i}]`))

const intArrayOf = (value: Json, where: string): ReadonlyArray<number> =>
	Arr.map(arrayOf(value, where), (item, i) => intOf(item, `${where}[${i}]`))

const rowsOf = (value: Json, where: string): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.map(arrayOf(value, where), (row, i) => stringArrayOf(row, `${where}[${i}]`))

const outcomeOf = (value: Json, where: string): ReportedOutcome => {
	const tag = stringOf(fieldOf(value, "tag", where), `${where}.tag`)
	if (tag === "Answered") {
		const command = stringOf(fieldOf(value, "command", where), `${where}.command`)
		const rows = rowsOf(fieldOf(value, "rows", where), `${where}.rows`)
		return { tag: "Answered", command, rows }
	}
	if (tag === "Failed") {
		const failureTag = stringOf(fieldOf(value, "failureTag", where), `${where}.failureTag`)
		const message = stringOf(fieldOf(value, "message", where), `${where}.message`)
		if (failureTag === "Server") {
			return {
				tag: "Failed",
				failureTag: "Server",
				sqlstate: stringOf(fieldOf(value, "sqlstate", where), `${where}.sqlstate`),
				codeTag: stringOf(fieldOf(value, "codeTag", where), `${where}.codeTag`),
				message
			}
		}
		if (failureTag === "Ended") {
			return {
				tag: "Failed",
				failureTag: "Ended",
				sqlstate: stringOf(fieldOf(value, "sqlstate", where), `${where}.sqlstate`),
				message
			}
		}
		if (failureTag === "Lost") {
			return { tag: "Failed", failureTag: "Lost", message }
		}
		return assert.fail(`${where}: unexpected failureTag ${failureTag}`)
	}
	return assert.fail(`${where}: unexpected outcome tag ${tag}`)
}

const outcomesOf = (value: Json, where: string): ReadonlyArray<ReportedOutcome> =>
	Arr.map(arrayOf(value, where), (item, i) => outcomeOf(item, `${where}[${i}]`))

/** Reads and validates the one-line JSON report from `runMainChildAndObserveScope`. */
export const readMainReport = (run: ChildRun): MainChildReport => {
	const root = parseSingleJsonLine(run, "main adminConnection child")
	const envKeys = stringArrayOf(fieldOf(root, "envKeys", "root"), "root.envKeys")
	const scope1 = fieldOf(root, "scope1", "root")
	const keyRaw = fieldOf(scope1, "key", "scope1")
	const keyTag = stringOf(fieldOf(keyRaw, "tag", "scope1.key"), "scope1.key.tag")
	const key: MainChildReport["key"] =
		keyTag === "Backend"
			? {
					tag: "Backend",
					pid: intOf(fieldOf(keyRaw, "pid", "scope1.key"), "scope1.key.pid"),
					secret: intOf(fieldOf(keyRaw, "secret", "scope1.key"), "scope1.key.secret")
				}
			: keyTag === "Pooled"
				? { tag: "Pooled" }
				: assert.fail(`scope1.key.tag: unexpected ${keyTag}`)
	const tx1Raw = fieldOf(scope1, "tx1", "scope1")
	const nullObsRaw = fieldOf(scope1, "nullObs", "scope1")
	const tx2Raw = fieldOf(scope1, "tx2", "scope1")
	const tx3Raw = fieldOf(scope1, "tx3", "scope1")
	const concurrentRaw = fieldOf(root, "concurrent", "root")
	return {
		envKeys,
		key,
		tx1: {
			roundTrips: intOf(fieldOf(tx1Raw, "roundTrips", "tx1"), "tx1.roundTrips"),
			begin: outcomeOf(fieldOf(tx1Raw, "begin", "tx1"), "tx1.begin"),
			setLocal: outcomeOf(fieldOf(tx1Raw, "setLocal", "tx1"), "tx1.setLocal"),
			checkSetLocal: outcomeOf(fieldOf(tx1Raw, "checkSetLocal", "tx1"), "tx1.checkSetLocal"),
			pid: outcomeOf(fieldOf(tx1Raw, "pid", "tx1"), "tx1.pid"),
			rows: outcomeOf(fieldOf(tx1Raw, "rows", "tx1"), "tx1.rows"),
			empty: outcomeOf(fieldOf(tx1Raw, "empty", "tx1"), "tx1.empty"),
			params: outcomesOf(fieldOf(tx1Raw, "params", "tx1"), "tx1.params"),
			arrayProbes: outcomesOf(fieldOf(tx1Raw, "arrayProbes", "tx1"), "tx1.arrayProbes"),
			uncast: outcomesOf(fieldOf(tx1Raw, "uncast", "tx1"), "tx1.uncast"),
			uuidProbes: outcomesOf(fieldOf(tx1Raw, "uuidProbes", "tx1"), "tx1.uuidProbes"),
			int2Probes: outcomesOf(fieldOf(tx1Raw, "int2Probes", "tx1"), "tx1.int2Probes"),
			float8: outcomeOf(fieldOf(tx1Raw, "float8", "tx1"), "tx1.float8"),
			coalescedNulls: outcomeOf(fieldOf(tx1Raw, "coalescedNulls", "tx1"), "tx1.coalescedNulls"),
			large: outcomeOf(fieldOf(tx1Raw, "large", "tx1"), "tx1.large"),
			commit: outcomeOf(fieldOf(tx1Raw, "commit", "tx1"), "tx1.commit")
		},
		nullObs: {
			roundTrips: intOf(fieldOf(nullObsRaw, "roundTrips", "nullObs"), "nullObs.roundTrips"),
			begin: outcomeOf(fieldOf(nullObsRaw, "begin", "nullObs"), "nullObs.begin"),
			setLocalReset: outcomeOf(
				fieldOf(nullObsRaw, "setLocalReset", "nullObs"),
				"nullObs.setLocalReset"
			),
			probes: outcomesOf(fieldOf(nullObsRaw, "probes", "nullObs"), "nullObs.probes"),
			nullCount: outcomeOf(fieldOf(nullObsRaw, "nullCount", "nullObs"), "nullObs.nullCount"),
			commit: outcomeOf(fieldOf(nullObsRaw, "commit", "nullObs"), "nullObs.commit")
		},
		tx2: {
			roundTrips: intOf(fieldOf(tx2Raw, "roundTrips", "tx2"), "tx2.roundTrips"),
			begin: outcomeOf(fieldOf(tx2Raw, "begin", "tx2"), "tx2.begin"),
			stmts: outcomesOf(fieldOf(tx2Raw, "stmts", "tx2"), "tx2.stmts"),
			rollback: outcomeOf(fieldOf(tx2Raw, "rollback", "tx2"), "tx2.rollback"),
			reuseRoundTrips: intOf(fieldOf(tx2Raw, "reuseRoundTrips", "tx2"), "tx2.reuseRoundTrips"),
			reuse: outcomesOf(fieldOf(tx2Raw, "reuse", "tx2"), "tx2.reuse")
		},
		tx3: {
			roundTrips: intOf(fieldOf(tx3Raw, "roundTrips", "tx3"), "tx3.roundTrips"),
			begin: outcomeOf(fieldOf(tx3Raw, "begin", "tx3"), "tx3.begin"),
			write: outcomeOf(fieldOf(tx3Raw, "write", "tx3"), "tx3.write"),
			trailing: outcomeOf(fieldOf(tx3Raw, "trailing", "tx3"), "tx3.trailing"),
			rollback: outcomeOf(fieldOf(tx3Raw, "rollback", "tx3"), "tx3.rollback"),
			afterRo: outcomesOf(fieldOf(tx3Raw, "afterRo", "tx3"), "tx3.afterRo")
		},
		concurrent: {
			pids: intArrayOf(fieldOf(concurrentRaw, "pids", "concurrent"), "concurrent.pids"),
			workers: Arr.map(
				arrayOf(fieldOf(concurrentRaw, "workers", "concurrent"), "concurrent.workers"),
				(entry, i) => outcomesOf(entry, `concurrent.workers[${i}]`)
			)
		}
	}
}

/** Reads and validates the one-line JSON report from `runIsolationChild`. */
export const readIsolationReport = (run: ChildRun, label: string): IsolationChildReport => {
	const root = parseSingleJsonLine(run, label)
	const envKeys = stringArrayOf(fieldOf(root, "envKeys", label), `${label}.envKeys`)
	const tag = stringOf(fieldOf(root, "tag", label), `${label}.tag`)
	if (tag === "Failure") {
		return {
			envKeys,
			tag: "Failure",
			errorTag: stringOf(fieldOf(root, "errorTag", label), `${label}.errorTag`),
			retry: stringOf(fieldOf(root, "retry", label), `${label}.retry`),
			phase: stringOf(fieldOf(root, "phase", label), `${label}.phase`),
			detail: stringOf(fieldOf(root, "detail", label), `${label}.detail`)
		}
	}
	if (tag === "Success") {
		return {
			envKeys,
			tag: "Success",
			keyTag: stringOf(fieldOf(root, "keyTag", label), `${label}.keyTag`),
			rows: rowsOf(fieldOf(root, "rows", label), `${label}.rows`)
		}
	}
	return assert.fail(`${label}.tag: unexpected ${tag}`)
}
