/**
 * A COPY into a stage fails in every way its flight can see while its data streams, and the session it ran on is left
 * as the protocol and the pool need it (wire/session.ts copyQueryClass, makeSession's flight writer):
 *
 * - The stream throws. A COPY's own stream that throws, at its first piece or deep in its rows after its pump waited for
 *   the socket to drain (a defect of the stream's code, outside its Result), ends the COPY with CopyFail and Sync, so
 *   the backend leaves COPY IN at a message boundary: every position of the flight is answered once, the COPY's as
 *   `failed`, the statements after it aborted and COMMIT answering ROLLBACK, the flight ends once, the session is
 *   retired, and nothing escapes into the socket's event listener, where it would end the process.
 * - The server ends it. A COPY whose backend waits mid-rows (on an advisory lock its WHERE takes at one row, held by
 *   the case) while its data still waits for the socket, ended by its statement_timeout (57014), its lock_timeout
 *   (55P03), a CancelRequest (57014) or pg_terminate_backend from another session (57P01, or the connection lost with it,
 *   since a backend that exits with data unread resets the connection): every position is answered once and the flight
 *   ends once, the session's state at that end its last ReadyForQuery's; an error leaves the session open, its
 *   transaction rolled back, and its next flight
 *   copies into the same stage and reads its own rows alone; a terminated backend leaves the session ended, and a new
 *   session holds no stage and makes it again.
 *
 * Oracle: the specification (PostgreSQL's protocol: CopyFail ends COPY IN, an error discards messages up to Sync) for
 * each answer in order and the session's state; PostgreSQL itself for the stage's rows after.
 *
 * Features: a throw at the first piece and after a drain; each way the server ends a waiting COPY.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber } from "effect"
import pgDriver from "pg"
import type { WireQuery } from "#adapter/wire/session.ts"
import { serverEnds, streamThrows } from "#test/pg/adapter/copy-faults.dictionary.ts"
import { throwingRows, waitingRows, waitKey, waits } from "#test/pg/adapter/copy-faults.fixtures.ts"
import {
	begin,
	commit,
	copied,
	counted,
	countedRows,
	flown,
	flownThenEnded,
	rowsOf,
	said,
	stageOwnerSession,
	status
} from "#test/pg/adapter/copy-stage.fixtures.ts"
import { until } from "#test/support/pg/adapter/support.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

type Throw = (typeof streamThrows)[number]

/** Rows of many frames, so a throw at piece `deepPiece` comes after the pump has waited for the socket to drain. */
const manyRows = 400_000

/** A piece far past the first frame's, which the pump reaches only once the socket has drained. */
const deepPiece = 40

/**
 * A COPY whose stream throws, at its first piece or after a drain, ends by CopyFail and Sync: every position answered
 * once, the COPY's as failed, the rest aborted, the flight ended once and the session retired.
 */
export const aCopyWhoseStreamThrowsEndsByCopyFailAnswersEveryPositionOnceAndRetiresItsSession =
	property.exhaust(finite(word(streamThrows)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: streamThrows satisfies ReadonlyArray<Reached<Throw>>,
		check:
			({ substrate }, c: Case<Throw>) =>
			(where) =>
				Effect.gen(function* () {
					c.note(where)
					const session = yield* stageOwnerSession(pgDriver)
					const rows =
						where === "a throw at the first piece"
							? throwingRows(countedRows(10), 0)
							: throwingRows(countedRows(manyRows), deepPiece)
					const ended = yield* flownThenEnded(
						session,
						[begin, copied(counted, rows), said("SELECT 41::pg_catalog.text"), commit],
						() => undefined
					)
					assert.deepEqual(
						Arr.map(ended.answers, (each) => each.length),
						[1, 1, 1, 1],
						"every position is answered once"
					)
					yield* Effect.yieldNow
					assert.equal(ended.ends(), 1, "the flight ends once")
					assert.deepEqual(
						Arr.map(ended.answers, (each) => status(each[0] ?? { _tag: "failed" })),
						["BEGIN", "failed", "refused 25P02", "ROLLBACK"],
						"the COPY fails, the statement after it is aborted, and COMMIT rolls back"
					)
					assert.equal(session.state(), "retired", "the session is never reused")
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's protocol: CopyFail ends COPY IN, and the flight's answers in order"
		},
		box: "a flight's COPY whose stream throws at its first piece, or at its fortieth, after a drain",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\tconst read = Result.try(() => stream.next(frame))",
				replacement: "\tconst read = Result.succeed(stream.next(frame))",
				why: "A throw of the stream leaves the pump: at the first piece it escapes the flight's write with the backend in COPY IN, after a drain it is thrown inside the socket's listener and ends the process."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: '\t\t\t\t\tif (why._tag === "threw") {\n\t\t\t\t\t\tmove("retire")\n\t\t\t\t\t}',
				replacement: "\t\t\t\t\tvoid why",
				why: "A session whose own stream threw stays open, so its pool leases it again to the next call."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: '\t\tcase "threw":\n\t\t\treturn { _tag: "failed" }',
				replacement:
					'\t\tcase "threw":\n\t\t\treturn { _tag: "result", outcome: { command: "COPY", rows: [] } }',
				why: "A COPY the host stopped by CopyFail answers as one that copied every row, so the flight reads its write as whole."
			}
		]
	})

type ServerEnd = (typeof serverEnds)[number]

/** The settings a case's flight states before its COPY, in its transaction. */
const settingsOf = (end: ServerEnd): ReadonlyArray<WireQuery> => {
	switch (end) {
		case "statement_timeout":
			return [said("SET LOCAL statement_timeout = '300ms'")]
		case "lock_timeout":
			return [said("SET LOCAL lock_timeout = '100ms'")]
		case "the backend terminated":
		case "a cancel":
			return []
	}
}

/** What the COPY answers when the server ends it with an error, its session standing. */
const copyEnd = (end: Exclude<ServerEnd, "the backend terminated">): string => {
	switch (end) {
		case "statement_timeout":
		case "a cancel":
			return "refused 57014"
		case "lock_timeout":
			return "refused 55P03"
	}
}

/**
 * Whether backend `pid` waits for an advisory lock: the session's COPY reached waitKey's row, its data still streaming,
 * the fact a case waits for (support.ts until) before it ends the COPY from outside.
 */
const waitsMidCopy = (pid: number) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const rows = yield* s.admin.queryValues(
			`SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_locks WHERE pid = $1::int4 AND locktype = 'advisory' AND NOT granted)::text`,
			[pid]
		)
		return rows[0]?.[0] === "true"
	})

/**
 * A COPY whose backend waits mid-rows while its data streams, ended by the server, answers every position once and ends
 * its flight once; an error leaves the session open and its next flight reads its own rows alone, a terminated backend
 * leaves it ended.
 */
export const aCopyTheServerEndsMidRowsLeavesItsSessionCleanOrEnded = property.exhaust(
	finite(word(serverEnds)),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: serverEnds satisfies ReadonlyArray<Reached<ServerEnd>>,
		check:
			({ substrate }, c: Case<ServerEnd>) =>
			(end) =>
				Effect.gen(function* () {
					c.note(end)
					const s = yield* Substrate
					const session = yield* stageOwnerSession(pgDriver)
					const [pid] = rowsOf(
						(yield* flown(session, [said("SELECT pg_catalog.pg_backend_pid()::text")]))[0]
					)
					const backend = Number(pid?.[0])
					yield* Effect.acquireRelease(
						s.admin.queryValues(`SELECT pg_catalog.pg_advisory_lock(${waitKey}::int8)::text`, []),
						() =>
							Effect.orDie(
								s.admin.queryValues("SELECT pg_catalog.pg_advisory_unlock_all()::text", [])
							)
					)
					const settings = settingsOf(end)
					const flight = yield* Effect.forkChild(
						flownThenEnded(
							session,
							[
								begin,
								...settings,
								copied(waits, waitingRows()),
								said("SELECT 41::pg_catalog.text"),
								commit
							],
							() => undefined
						)
					)
					if (end === "the backend terminated" || end === "a cancel") {
						yield* until(waitsMidCopy(backend))
						if (end === "a cancel") {
							const cancelled = yield* session.cancel
							assert.equal(cancelled, "sent", "the CancelRequest reaches the server")
						} else {
							yield* s.admin.queryValues("SELECT pg_catalog.pg_terminate_backend($1::int4)::text", [
								backend
							])
						}
					}
					const ended = yield* Fiber.join(flight)
					yield* s.admin.queryValues("SELECT pg_catalog.pg_advisory_unlock_all()::text", [])
					const positions = 4 + settings.length
					assert.deepEqual(
						Arr.map(ended.answers, (each) => each.length),
						Array.from({ length: positions }, () => 1),
						"every position is answered once"
					)
					yield* Effect.yieldNow
					assert.equal(ended.ends(), 1, "the flight ends once")
					const statuses = Arr.map(ended.answers, (each) => status(each[0] ?? { _tag: "failed" }))
					if (end === "the backend terminated") {
						assert.ok(
							["terminated 57P01", "failed"].includes(statuses[1] ?? ""),
							`the COPY answers the FATAL or the connection's reset, a backend that exits with data unread resetting it (RFC 9293 3.6.1), not ${statuses[1]}`
						)
						assert.equal(session.state(), "ended", "a terminated backend ends its session")
						const fresh = yield* stageOwnerSession(pgDriver)
						const before = yield* flown(fresh, [
							said(
								`SELECT (pg_catalog.to_regclass('pg_temp."grizzle_s_waits"') IS NULL)::pg_catalog.text`
							)
						])
						assert.deepEqual(rowsOf(before[0]), [["true"]], "a new backend holds no stage")
						const again = yield* flown(fresh, [
							begin,
							copied(waits, countedRows(3)),
							said(`SELECT count(*)::pg_catalog.text FROM pg_temp."grizzle_s_waits"`),
							commit
						])
						assert.deepEqual(
							rowsOf(again[2]),
							[["3"]],
							"its session makes it again and reads its own rows"
						)
						return
					}
					assert.equal(
						statuses[1 + settings.length],
						copyEnd(end),
						"the COPY answers the server's end"
					)
					assert.deepEqual(
						statuses,
						["BEGIN", ...Arr.map(settings, () => "SET"), copyEnd(end), "refused 25P02", "ROLLBACK"],
						"the statement after the COPY is aborted, and COMMIT rolls back"
					)
					assert.equal(session.state(), "open", "the session stands idle, out of COPY IN")
					const next = yield* flown(session, [
						begin,
						copied(waits, countedRows(3)),
						said(`SELECT count(*)::pg_catalog.text FROM pg_temp."grizzle_s_waits"`),
						commit
					])
					assert.deepEqual(
						Arr.map(next, status),
						["BEGIN", "COPY", "SELECT", "COMMIT"],
						"the session's next flight runs whole"
					)
					assert.deepEqual(rowsOf(next[2]), [["3"]], "and reads its own rows alone")
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's protocol and its answers to each end, and the stage's rows read back"
		},
		box: "a flight's COPY of 400,000 rows whose backend waits on an advisory lock at row 1,000, ended by each of the server's four ends",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\t\t\t\t\tif (writing.waited) {\n\t\t\t\t\t\tresume()\n\t\t\t\t\t}",
				replacement: "\t\t\t\t\tvoid writing",
				why: "A flight whose COPY waited for the socket writes nothing after it once the server ends the COPY, so the statements after it and COMMIT never leave the host and the flight never ends."
			}
		]
	}
)
