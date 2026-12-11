/**
 * A Db write's relation inputs past PostgreSQL's hard limits travel by COPY into per-session temporary stages, in the
 * call's transaction and pipelined flight, before the statements that read them (wire/session.ts copyQueryClass, the
 * flight's writer; wire/batch.ts CopyStatement), over an owner's session of the cluster's:
 *
 * - Rows: a flight of BEGIN, a statement, a COPY of drawn rows into a stage (every carrier the codec sends, no row,
 *   thousands across frames, a text longer than a frame), the stage read back, the same values bound as Bind arrays
 *   and unnested, and COMMIT answers every query in order, the stage's rows as the Bind form's, cell for cell, each its
 *   output text, ordinal first; and COMMIT empties the stage (ON COMMIT DELETE ROWS), so the next flight reads none.
 * - Outcomes: a COPY into a stage that does not exist, a COPY the server refuses while its data still streams (int4
 *   rows into an int2 column, 22P03 at the first, many frames of them), and a COPY whose host stream refuses a bytes value its
 *   caller changed since admission, deep in its rows, each in a flight that copied into another stage before it: every
 *   answer comes, in order (the refused COPY's, the encoding failure's in its place, the statements after it aborted,
 *   COMMIT answering ROLLBACK), and the session's next flight finds every stage it filled empty on disk
 *   (pg_relation_size 0): the session emptied them with a zero-row COPY in autocommit before that flight's BEGIN.
 * - Ended while streaming: a COPY whose data still waits for the socket when its connection is destroyed or its session
 *   retired ends its flight: every position answered once and the flight ended once; a retired session's COPY is ended
 *   by its CopyFail (57014), the statement after it aborted and COMMIT answering ROLLBACK.
 * - Sessions: a session makes each stage once, outside any transaction (N warm staged flights write its CREATE once),
 *   and a stage never crosses sessions: a replaced connection's backend holds none, and its session makes it again.
 *
 * Oracle: PostgreSQL itself, its receive and output functions read over both transports; the specification for each
 * outcome's answers and the stages' sizes; the wire's one door (a driver recording every query's text) for the
 * session's CREATEs.
 *
 * Features: each carrier staged, no row, rows past one frame, a row longer than a frame; each outcome; a session's
 * warm flights and its replacement.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import pgDriver from "pg"
import type { Stage } from "#compiler/runtime/write/flight.ts"
import { copyInterruptions, copyOutcomes } from "#test/pg/adapter/copy-stage.dictionary.ts"
import {
	begin,
	boundRead,
	changedBytesRows,
	commit,
	copied,
	counted,
	countedRows,
	drawnRows,
	drawnStage,
	flown,
	flownThenEnded,
	framesOf,
	stageOwnerSession,
	recordingDriver,
	rowsOf,
	said,
	stageDomains,
	stageGen,
	stageOf,
	stageRead,
	stageSchemas,
	status
} from "#test/pg/adapter/copy-stage.fixtures.ts"
import { binaryCases, type BinaryLabel } from "#test/pg/codec/binary.fixtures.ts"
import { testSql } from "#test/support/sql.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** What a rows case reached. */
type RowsFeature =
	| `${BinaryLabel} staged`
	| "no row"
	| "rows past one frame"
	| "a row longer than a frame"

/**
 * A stage's rows, COPY'd mid-flight, read back as the same values bound as Bind arrays and unnested read, cell for
 * cell, and COMMIT empties the stage.
 */
export const aStagesRowsCopiedMidFlightReadBackAsTheSameValuesBoundAsBindArraysAndCommitEmptiesTheStage =
	property.explore(stageGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			...Arr.map(binaryCases, (c): RowsFeature => `${c.label} staged`),
			"no row",
			"rows past one frame",
			"a row longer than a frame"
		] satisfies ReadonlyArray<Reached<RowsFeature>>,
		check:
			({ substrate }, c: Case<RowsFeature>) =>
			(drawn) =>
				Effect.gen(function* () {
					const schemas = yield* stageSchemas
					yield* stageDomains(drawn, schemas)
					const session = yield* stageOwnerSession(pgDriver)
					const stage = drawnStage("grizzle_s_drawn", drawn, schemas)
					const rows = drawnRows(drawn)
					const answers = yield* flown(session, [
						begin,
						said("SELECT 41::pg_catalog.text"),
						copied(stage, rows),
						stageRead("grizzle_s_drawn", drawn),
						boundRead(drawn, schemas),
						commit
					])
					assert.deepEqual(
						Arr.map(answers, status),
						["BEGIN", "SELECT", "COPY", "SELECT", "SELECT", "COMMIT"],
						"every query answers, in order"
					)
					assert.deepEqual(
						rowsOf(answers[1]),
						[["41"]],
						"the statement before the COPY answers its own"
					)
					assert.deepEqual(rowsOf(answers[2]), [], "the COPY answers no row")
					assert.deepEqual(
						rowsOf(answers[3]),
						rowsOf(answers[4]),
						"the stage's rows are the Bind form's, cell for cell"
					)
					const after = yield* flown(session, [
						begin,
						said(`SELECT count(*)::pg_catalog.text FROM pg_temp."grizzle_s_drawn"`),
						commit
					])
					assert.deepEqual(rowsOf(after[1]), [["0"]], "COMMIT emptied the stage")
					for (const column of drawn.columns) {
						c.note(
							column.label === "a text longer than a frame"
								? "a row longer than a frame"
								: `${column.label} staged`
						)
					}
					if (drawn.rows === 0) {
						c.note("no row")
					}
					if (framesOf(rows) > 1) {
						c.note("rows past one frame")
					}
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "the receive and output functions of each base type, read over COPY's binary rows and over Bind's arrays"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/codec/binary.ts",
				original: "\t\tout.int32(place + 1)",
				replacement: "\t\tout.int32(place)",
				why: "A stage's ordinals start at 0 where the Bind form's start at 1, so every row is read at the wrong ordinal."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\tview.setInt32(1, copyMessage.head - 1 + bytes)",
				replacement: "\tview.setInt32(1, copyMessage.head + bytes)",
				why: "Every CopyData declares one byte more than it carries, so the server reads the next message's type byte as data."
			}
		]
	})

/** How a staged flight fails. */
const outcomes = copyOutcomes

type Outcome = (typeof outcomes)[number]

/**
 * The stage a flight's failing COPY copies into: one whose make makes nothing, so it does not exist; one whose column
 * (int2) leaves bytes of the int4 rows streamed into it unread, which COPY refuses (22P03); or a bytea stage.
 */
const failingStage = (outcome: Outcome): Stage => {
	switch (outcome) {
		case "a missing stage":
			return {
				create: testSql("SELECT 1"),
				copy: stageOf("grizzle_s_missing", ["pg_catalog.int4"]).copy
			}
		case "a server error mid-copy":
			return stageOf("grizzle_s_narrow", ["pg_catalog.int2"])
		case "a host encoding failure mid-copy":
			return stageOf("grizzle_s_bytes", ["pg_catalog.bytea"])
	}
}

/** Rows enough that the server refuses the COPY while its data still streams: many frames. */
const midCopyRows = 200_000

/**
 * A staged flight that fails at a COPY, by a missing stage, the server's refusal while its data streams, or the host's
 * refusal of a value deep in its rows, answers every query in order, and the session empties every stage it filled
 * before its next flight.
 */
export const aStagedFlightFailingAtACopyAnswersEveryQueryInOrderAndTheSessionEmptiesEveryStageItFilledBeforeItsNextFlight =
	property.exhaust(finite(word(outcomes)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: outcomes satisfies ReadonlyArray<Reached<Outcome>>,
		check:
			({ substrate }, c: Case<Outcome>) =>
			(outcome) =>
				Effect.gen(function* () {
					c.note(outcome)
					const session = yield* stageOwnerSession(pgDriver)
					const stage = failingStage(outcome)
					const rows =
						outcome === "a host encoding failure mid-copy"
							? changedBytesRows(midCopyRows, midCopyRows - 3)
							: countedRows(outcome === "a missing stage" ? 10 : midCopyRows)
					const answers = yield* flown(session, [
						begin,
						copied(counted, countedRows(10)),
						said("SELECT 41::pg_catalog.text"),
						copied(stage, rows),
						said(`SELECT count(*)::pg_catalog.text FROM pg_temp."grizzle_s_counted"`),
						commit
					])
					const refusal =
						outcome === "a missing stage"
							? "refused 42P01"
							: outcome === "a host encoding failure mid-copy"
								? "encoding byteaChanged"
								: "refused 22P03"
					assert.deepEqual(
						Arr.map(answers, status),
						["BEGIN", "COPY", "SELECT", refusal, "refused 25P02", "ROLLBACK"],
						"every query answers, in order"
					)
					assert.deepEqual(
						rowsOf(answers[2]),
						[["41"]],
						"the statement between the COPYs answers its own"
					)
					const sizes = yield* flown(session, [
						begin,
						said(
							`SELECT pg_catalog.pg_relation_size('pg_temp."grizzle_s_counted"')::pg_catalog.text, coalesce(pg_catalog.pg_relation_size(pg_catalog.to_regclass('pg_temp."grizzle_s_narrow"')), 0)::pg_catalog.text, coalesce(pg_catalog.pg_relation_size(pg_catalog.to_regclass('pg_temp."grizzle_s_bytes"')), 0)::pg_catalog.text`
						),
						commit
					])
					assert.deepEqual(
						rowsOf(sizes[1]),
						[["0", "0", "0"]],
						"every stage the failed flight filled is empty on disk before the next flight"
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "the wire's answers in order and the stages' sizes on disk"
		},
		box: "a staged flight's COPY into a stage that does not exist, refused by the server while its data streams, or refused by the host's stream deep in its rows, after a COPY into another stage",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: '\t\t\t\tsteps.push({ _tag: "empty", stage })',
				replacement: "\t\t\t\tvoid stage",
				why: "A failed staged flight's stages keep their rows' pages, which the next flight scans until a commit truncates them."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original:
					'\t\t\t\tanswer(refusal === undefined ? heard : { _tag: "encoding", failure: refusal })',
				replacement: "\t\t\t\tanswer(heard)",
				why: "A COPY the host's stream refused answers the server's refusal of its CopyFail, so the call reports the server's error, not the encoding failure."
			}
		]
	})

/** What a session case reached. */
type SessionFeature = "warm staged flights" | "a replaced connection"

/**
 * A session makes each stage once, outside any transaction, so N warm staged flights write its CREATE once; and a stage
 * never crosses sessions: a replaced connection's backend holds none, and its session makes it again on its first
 * staged flight.
 */
export const aSessionMakesEachStageOnceAndAStageNeverCrossesSessions = property.exhaust(
	finite(int(2, 5)),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["warm staged flights", "a replaced connection"] satisfies ReadonlyArray<
			Reached<SessionFeature>
		>,
		check:
			({ substrate }, c: Case<SessionFeature>) =>
			(n) =>
				Effect.gen(function* () {
					const texts: Array<string> = []
					const driver = recordingDriver(texts)
					const staged = (
						session: Effect.Success<ReturnType<typeof stageOwnerSession>>,
						rows: number
					) =>
						flown(session, [
							begin,
							copied(counted, countedRows(rows)),
							said(`SELECT count(*)::pg_catalog.text FROM pg_temp."grizzle_s_counted"`),
							commit
						])
					yield* Effect.scoped(
						Effect.gen(function* () {
							const session = yield* stageOwnerSession(driver)
							for (const flight of Array.from({ length: n }, (_, i) => i + 1)) {
								const answers = yield* staged(session, flight)
								assert.deepEqual(
									Arr.map(answers, status),
									["BEGIN", "COPY", "SELECT", "COMMIT"],
									`warm flight ${flight} answers every query`
								)
								assert.deepEqual(
									rowsOf(answers[2]),
									[[`${flight}`]],
									`warm flight ${flight} reads its own rows alone`
								)
							}
							c.note("warm staged flights")
						})
					)
					assert.equal(
						Arr.filter(texts, (t) => t === counted.create).length,
						1,
						"N warm staged flights write the stage's CREATE once"
					)
					yield* Effect.scoped(
						Effect.gen(function* () {
							const session = yield* stageOwnerSession(driver)
							const before = yield* flown(session, [
								said(
									`SELECT (pg_catalog.to_regclass('pg_temp."grizzle_s_counted"') IS NULL)::pg_catalog.text`
								)
							])
							assert.deepEqual(rowsOf(before[0]), [["true"]], "a new backend holds no stage")
							const answers = yield* staged(session, 3)
							assert.deepEqual(
								Arr.map(answers, status),
								["BEGIN", "COPY", "SELECT", "COMMIT"],
								"a replaced connection's session makes the stage again"
							)
							assert.deepEqual(rowsOf(answers[2]), [["3"]], "and reads its own rows")
							c.note("a replaced connection")
						})
					)
					assert.equal(
						Arr.filter(texts, (t) => t === counted.create).length,
						2,
						"the replaced connection's session writes the CREATE once more"
					)
				}).pipe(
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "the texts the wire's one door recorded, and each backend's pg_temp"
		},
		box: "two to five warm staged flights on one session, then one on a replaced connection",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\t\t\tif (made.has(create) || making.has(create)) {",
				replacement: "\t\t\tif (making.has(create)) {",
				why: "Every staged flight writes the stage's CREATE again: a catalog read and a lock per call where a warm call should make nothing."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\tconst made = new Set<EmittedText>()",
				replacement:
					"\tconst made = ((globalThis as { grizzleMade?: Set<EmittedText> }).grizzleMade ??= new Set<EmittedText>())",
				why: "A session takes the stages another session made as its own, so a replaced connection's first staged flight copies into a stage its backend never made."
			}
		]
	}
)

type Interruption = (typeof copyInterruptions)[number]

/**
 * A COPY ended from the host while its data streams, its connection destroyed or its session retired, answers every
 * query of its flight once and ends the flight once; a retired session ends the COPY by CopyFail.
 */
export const aCopyEndedWhileItsDataStreamsAnswersEveryQueryOnceAndEndsItsFlightOnce =
	property.exhaust(finite(word(copyInterruptions)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: copyInterruptions satisfies ReadonlyArray<Reached<Interruption>>,
		check:
			({ substrate }, c: Case<Interruption>) =>
			(interruption) =>
				Effect.gen(function* () {
					c.note(interruption)
					const session = yield* stageOwnerSession(pgDriver)
					const ended = yield* flownThenEnded(
						session,
						[
							begin,
							copied(counted, countedRows(midCopyRows)),
							said("SELECT 41::pg_catalog.text"),
							commit
						],
						interruption === "the connection destroyed" ? session.destroy : session.retire
					)
					assert.deepEqual(
						Arr.map(ended.answers, (each) => each.length),
						[1, 1, 1, 1],
						"every position is answered once"
					)
					yield* Effect.yieldNow
					assert.equal(ended.ends(), 1, "the flight ends once")
					if (interruption === "the session retired") {
						assert.deepEqual(
							Arr.map(ended.answers, (each) => status(each[0] ?? { _tag: "failed" })),
							["BEGIN", "refused 57014", "refused 25P02", "ROLLBACK"],
							"the retired session's COPY ends by its CopyFail, and its transaction rolls back"
						)
					}
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "the wire's answers, one per position, and the flight's one end"
		},
		box: "a flight's COPY of many frames, its data still waiting for the socket, its connection destroyed or its session retired",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\t\t\tpumping?.stopCopy()\n",
				replacement: "",
				why: "A retired session's COPY streams on to its end: a backend reading COPY data ignores a CancelRequest, so an abandoned call's COPY runs whole before the session is let go."
			}
		]
	})
