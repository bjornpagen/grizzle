/** What copy-faults.test.ts reads: a COPY stream that throws, a stage whose COPY waits on a lock mid-rows, its rows. */

import { Data } from "effect"
import type { CopyRows } from "#compiler/codec/binary.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { StageTexts } from "#compiler/sql/ast.ts"
import { countedRows, stageOf } from "#test/pg/adapter/copy-stage.fixtures.ts"
import { testSql } from "#test/support/sql.ts"

/** What a stream's injected throw throws: no grizzle error, so nothing reads it as one of its own. */
class InjectedDefect extends Data.TaggedError("InjectedDefect")<{
	readonly piece: number
}> {}

/**
 * `rows`, whose stream throws InjectedDefect at its `at`-th piece (from 0), as a defect in the stream's own code would:
 * a throw, never a refusal its Result carries.
 */
export const throwingRows = (rows: CopyRows, at: number): CopyRows => ({
	count: rows.count,
	open: () => {
		const stream = rows.open()
		let pieces = 0
		return {
			next: (frame) => {
				if (pieces === at) {
					throw new InjectedDefect({ piece: at })
				}
				pieces += 1
				return stream.next(frame)
			}
		}
	}
})

/** The advisory lock key a waiting COPY waits on, held by the case's admin. */
export const waitKey = 4242

/** The row of a waiting stage's COPY at which its backend waits for waitKey. */
const waitRow = 1_000

/**
 * The int4 stage `grizzle_s_waits`, whose COPY waits for waitKey's advisory lock at its row of ordinal waitRow, so a
 * case holding the lock holds the backend mid-COPY, its data still streaming: COPY's WHERE is evaluated row by row as
 * the rows are read (copyfrom.c CopyFrom), and the lock's wait is one PostgreSQL's statement_timeout, lock_timeout,
 * cancel and terminate each end.
 */
export const waits: StageTexts = (() => {
	const stage = stageOf("grizzle_s_waits", ["pg_catalog.int4"])
	return {
		create: stage.create,
		copy: testSql(
			`COPY pg_temp.${quoteIdent("grizzle_s_waits")} (o, load_document, c1) FROM STDIN (FORMAT binary) WHERE (o <> ${waitRow} OR pg_catalog.pg_advisory_xact_lock_shared(${waitKey}::int8)::pg_catalog.text IS NULL)`
		)
	}
})()

/** Rows enough that the COPY's data still waits for the socket when its backend stops reading at waitRow. */
export const waitingRows = (): CopyRows => countedRows(400_000)
