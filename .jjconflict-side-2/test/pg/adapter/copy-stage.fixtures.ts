/** What copy-stage.test.ts reads: its draws, its stages' texts, its flights over a session's wire, and its sessions. */

import { array, element, type Gen, int, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, String as Str } from "effect"
import pgDriver from "pg"
import type { PgDriver, PgQueryConfig } from "#adapter/types/driver.ts"
import { copyStatement, controlTexts } from "#adapter/wire/batch.ts"
import { type Answer, connectSession, type Session, type WireQuery } from "#adapter/wire/session.ts"
import { type CopyRows, columnSend, copyRows, measuredArray } from "#compiler/codec/binary.ts"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { StagedColumn } from "#compiler/core/wire.ts"
import { baseOf, type ScalarType, wildcardText } from "#compiler/ir/scalar.ts"
import { servedSession } from "#compiler/plan/common.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { AdmittedBytes } from "#compiler/scalar/values/bytes.ts"
import { parseValue } from "#compiler/scalar/values/identity.ts"
import type { StageTexts } from "#compiler/sql/ast.ts"
import { printType } from "#compiler/sql/print.ts"
import {
	baseDomains,
	baseTypeOf,
	type BinaryLabel,
	binaryCases,
	columnArray
} from "#test/pg/codec/binary.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { clusterConnection, parsedConnection } from "#test/support/pg.ts"
import { kindRosterCodes } from "#test/support/pg/codec/scalar.fixtures.ts"
import { textOut } from "#test/support/pg/codec/support.ts"
import { testSql } from "#test/support/sql.ts"
import { freshSchema, Substrate } from "#test/support/substrate/substrate.ts"
import { codecTypes } from "#test/support/unit/codec/support.ts"

/** One column of a drawn stage: its carrier's label, its type and its values, one per row. */
interface DrawnColumn {
	readonly label: BinaryLabel | "a text longer than a frame"
	readonly type: ScalarType
	readonly values: ReadonlyArray<unknown>
}

/** A drawn stage: its columns, each of the same rows. */
interface DrawnStage {
	readonly rows: number
	readonly columns: Arr.NonEmptyReadonlyArray<DrawnColumn>
}

/** The bytes a session's socket buffers before a write waits, Node's default high-water mark: the COPY's frame. */
const frameBytes = 65_536

/**
 * A stage of one to three carriers' columns (at most one set, whose domain the case names once), of no row, of a few,
 * or of thousands, past one frame; sometimes with a text column one of whose values is longer than a frame.
 */
export const stageGen: Gen<DrawnStage> = (source) => {
	const rows = source.draw(oneOf([int(0, 0), int(1, 40), int(4_000, 9_000)]))
	const drawn = source.draw(array(element(binaryCases), { min: 1, max: 3 }))
	const kept = Arr.filter(
		drawn,
		(c, i) =>
			baseOf(c.type).carrier !== "bits" ||
			!Arr.some(drawn.slice(0, i), (d) => baseOf(d.type).carrier === "bits")
	)
	const columns: Array<DrawnColumn> = Arr.map(kept, (c) => ({
		label: c.label,
		type: c.type,
		values: source.draw(array(c.values, { min: rows, max: rows }))
	}))
	if (rows > 0 && source.draw(element([false, true]))) {
		const at = source.draw(int(0, rows - 1))
		columns.push({
			label: "a text longer than a frame",
			type: wildcardText,
			values: Array.from({ length: rows }, (_, i) =>
				i === at ? Str.repeat(frameBytes * 2 + 7)("x") : `t${i}`
			)
		})
	}
	if (!Arr.isArrayNonEmpty(columns)) {
		throw new Error("a drawn stage of no column")
	}
	return { rows, columns }
}

/** The names a case's stage reads: its own schema, for a set's domain, and pgvector's. */
interface StageSchemas {
	readonly own: string
	readonly vector: string
}

/** A fresh schema of the case's, and pgvector's. */
export const stageSchemas = Effect.gen(function* () {
	const s = yield* Substrate
	const own = yield* s.schema(freshSchema)
	const rows = yield* s.admin.queryValues(
		"SELECT n.nspname::text FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'vector'",
		[]
	)
	return { own, vector: String(rows[0]?.[0]) } satisfies StageSchemas
})

/** The domains the stage's columns need, made by the owner. */
export const stageDomains = (stage: DrawnStage, schemas: StageSchemas) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		for (const column of stage.columns) {
			for (const statement of baseDomains(column.type, schemas)) {
				yield* s.admin.query(statement, [])
			}
		}
	})

/** The SQL type of a column of `type` in a stage. */
const columnTypeSql = (type: ScalarType, schemas: StageSchemas): string =>
	printType(baseTypeOf(type, schemas))

/** A stage `name` of `types`' columns c1..ck after its int4 ordinals `o` and `load_document`, as the engine prints one. */
export const stageOf = (name: string, types: ReadonlyArray<string>): StageTexts => {
	const table = `pg_temp.${quoteIdent(name)}`
	const columns = Arr.join(
		Arr.map(types, (t, i) => `c${i + 1} ${t}`),
		", "
	)
	return {
		create: testSql(
			`CREATE TEMP TABLE IF NOT EXISTS ${table} (o pg_catalog.int4, load_document pg_catalog.int4, ${columns}) ON COMMIT DELETE ROWS`
		),
		copy: testSql(
			`COPY ${table} (o, load_document, ${Arr.join(
				Arr.map(types, (_, i) => `c${i + 1}`),
				", "
			)}) FROM STDIN (FORMAT binary)`
		)
	}
}

/** The drawn stage's Stage on `schemas`. */
export const drawnStage = (name: string, stage: DrawnStage, schemas: StageSchemas): StageTexts =>
	stageOf(
		name,
		Arr.map(stage.columns, (c) => columnTypeSql(c.type, schemas))
	)

/** Each column's values as admitted, in its element's binary format. */
const copyColumns = (stage: DrawnStage): ReadonlyArray<StagedColumn> =>
	Arr.flatMap(stage.columns, (c) => {
		const spec = carrierSpecOf(c.type, kindRosterCodes)
		return measuredArray(
			columnSend(c.type, kindRosterCodes),
			"Case",
			Arr.map(c.values, (v) => succeeded(parseValue(spec, v)))
		).staged
	})

/** The drawn stage's rows as its COPY streams them. */
export const drawnRows = (stage: DrawnStage): CopyRows =>
	succeeded(copyRows("Case", [{ document: 0, count: stage.rows, columns: copyColumns(stage) }]))

/** How many frames the rows' stream takes at the session's frame. */
export const framesOf = (rows: CopyRows): number => {
	const stream = rows.open()
	let frames = 0
	for (;;) {
		const piece = succeeded(stream.next(frameBytes))
		frames += 1
		if (piece.last) {
			return frames
		}
	}
}

/** Each column of `stage` read off `alias` as its output text. */
const cellsOf = (stage: DrawnStage, alias: string): string =>
	Arr.join(
		Arr.map(stage.columns, (c, i) => textOut(c.type, `${alias}.c${i + 1}`)),
		", "
	)

/** The stage's rows read back, each cell its output text, in ordinal order. */
export const stageRead = (name: string, stage: DrawnStage): WireQuery => ({
	_tag: "oneShot",
	sql: testSql(
		`SELECT s.o::pg_catalog.text, ${cellsOf(stage, "s")} FROM pg_temp.${quoteIdent(name)} AS s ORDER BY s.o`
	),
	params: []
})

/** The same values bound as Bind arrays and unnested, each cell its output text, in ordinal order. */
export const boundRead = (stage: DrawnStage, schemas: StageSchemas): WireQuery => ({
	_tag: "oneShot",
	sql: testSql(
		`SELECT u.o::pg_catalog.text, ${cellsOf(stage, "u")} FROM ROWS FROM (${Arr.join(
			Arr.map(
				stage.columns,
				(c, i) => `pg_catalog.unnest($${i + 1}::${columnTypeSql(c.type, schemas)}[])`
			),
			", "
		)}) WITH ORDINALITY AS u(${Arr.join(
			Arr.map(stage.columns, (_, i) => `c${i + 1}`),
			", "
		)}, o) ORDER BY u.o`
	),
	params: Arr.map(stage.columns, (c) => columnArray(c.type, c.values))
})

/** A query of the flight's own text, no parameter. */
export const said = (sql: string): WireQuery => ({ _tag: "oneShot", sql: testSql(sql), params: [] })

export const begin: WireQuery = {
	_tag: "control",
	control: { kind: "begin", access: "readWrite", snapshot: "statement", tables: [] }
}

export const commit: WireQuery = { _tag: "control", control: { kind: "end", end: "COMMIT" } }

/** The COPY of `rows` into `stage`. */
export const copied = (stage: StageTexts, rows: CopyRows): WireQuery =>
	copyStatement({ stage, rows })

/** Writes `pipeline` on `session` (Session `send`) and answers every query's answer, in order, once it has drained. */
export const flown = (
	session: Session,
	pipeline: ReadonlyArray<WireQuery>
): Effect.Effect<ReadonlyArray<Answer>> =>
	Effect.callback<ReadonlyArray<Answer>>((resume) => {
		const answers: Array<Answer> = Arr.map(pipeline, (): Answer => ({ _tag: "failed" }))
		session.send(
			pipeline,
			(index, answer) => {
				answers[index] = answer
			},
			() => {
				resume(Effect.succeed(answers))
			},
			() => undefined,
			() => undefined
		)
	})

/**
 * Writes `pipeline` on `session` and, once `send` returned with its COPY's data still waiting for the socket, runs
 * `end` on the session; answers how many times each position was answered and how many times the flight ended, once it
 * ended.
 */
export const flownThenEnded = (
	session: Session,
	pipeline: ReadonlyArray<WireQuery>,
	end: () => void
): Effect.Effect<{
	readonly answers: ReadonlyArray<ReadonlyArray<Answer>>
	readonly ends: () => number
}> =>
	Effect.callback((resume) => {
		const answers: Array<Array<Answer>> = Array.from({ length: pipeline.length }, () => [])
		let ends = 0
		session.send(
			pipeline,
			(index, answer) => {
				answers[index]?.push(answer)
			},
			() => {
				ends += 1
				resume(Effect.succeed({ answers, ends: () => ends }))
			},
			() => undefined,
			() => undefined
		)
		end()
	})

/** An answer's standing as the test reads it: a result's command, a refusal's SQLSTATE, an encoding failure's fault. */
export const status = (answer: Answer): string => {
	switch (answer._tag) {
		case "result":
			return answer.outcome.command
		case "refused":
		case "terminated":
			return `${answer._tag} ${answer.error.sqlstate}`
		case "encoding":
			return `encoding ${answer.failure.reason._tag}`
		case "unreadable":
		case "failed":
			return answer._tag
	}
}

/** A result's rows, none for any other answer. */
export const rowsOf = (answer: Answer | undefined): ReadonlyArray<ReadonlyArray<string>> =>
	answer?._tag === "result" ? answer.outcome.rows : []

/**
 * A driver that is pg's but for its Query, which records the text of every query a session submits through it, a
 * simple Query's, a statement's or a COPY's: what the session wrote, read off the wire's one door.
 */
export const recordingDriver = (texts: Array<string>): PgDriver => {
	class RecordedQuery extends pgDriver.Query {
		constructor(config: PgQueryConfig) {
			super(config)
			texts.push(config.text)
		}
	}
	return { ...pgDriver, Query: RecordedQuery }
}

/** An owner's session over `driver`, closed with the scope. */
export const stageOwnerSession = (driver: PgDriver) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		return yield* Effect.orDie(
			connectSession({
				...parsedConnection(
					{ ...clusterConnection(s.cluster, s.database, s.owner.password), driver },
					s.owner.role
				),
				controls: controlTexts(servedSession)
			})
		)
	})

/** The int4 stage a session test copies into, and its rows. */
export const counted = stageOf("grizzle_s_counted", ["pg_catalog.int4"])

/** `n` int4 rows, 1 to n, as a stage of counted's shape streams them. */
export const countedRows = (n: number): CopyRows =>
	succeeded(
		copyRows("Case", [
			{
				document: 0,
				count: n,
				columns: measuredArray(
					columnSend(plainType("int4"), kindRosterCodes),
					"Case",
					Array.from({ length: n }, (_, i) =>
						succeeded(parseValue(carrierSpecOf(plainType("int4"), kindRosterCodes), i + 1))
					)
				).staged
			}
		])
	)

/** `n` bytea rows, each admitted, the one at `changed` changed by its caller after admission (bytesSend). */
export const changedBytesRows = (n: number, changed: number): CopyRows => {
	const arrays = Array.from({ length: n }, (_, i) => Uint8Array.of(i & 0xff, (i >> 8) & 0xff, 7))
	const admitted = Arr.map(arrays, (a) => new AdmittedBytes(a))
	const target = arrays[changed]
	if (target !== undefined) {
		target[0] = (target[0] ?? 0) ^ 0xff
	}
	return succeeded(
		copyRows("Case", [
			{
				document: 0,
				count: n,
				columns: measuredArray(columnSend(codecTypes.bytes, kindRosterCodes), "Case", admitted)
					.staged
			}
		])
	)
}
