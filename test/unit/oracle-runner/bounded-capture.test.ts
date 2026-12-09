/**
 * A capture under a bound of result rows (runner.ts sentRows, install/capture.ts RowBound) reads a program only where
 * each result row is a delivered row: a bounded program whose part delivers a bytes column, one result row per chunk of
 * its longest value (codec/delivery.ts), is refused before its statement runs, since a capture cut at a count of result
 * rows could drop a delivered row's chunks or an over-delivery's rows and assemble an answer that agrees with the
 * reference's. Every other program is read, under its bound or none.
 *
 * The property exhausts a one-part program's one column (an int4's, a bytes value's) under each bound (every row, at
 * most two). The oracle is the delivery's own rule: a bytes column under a count is refused, naming its statement,
 * and its session answered no query; every other case ran its statement. Features: read, refused.
 */
import { assert, containsText } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { RawCaptureError } from "#test/support/oracle/install/capture.ts"
import { sentRows } from "#test/support/oracle/runner.ts"
import {
	boundOf,
	boundedCaptureGen,
	type CaptureSituation,
	emptySession,
	programOf
} from "#test/unit/oracle-runner/bounded-capture.fixtures.ts"

/** A bounded capture reads a program only where each result row is a delivered row, and refuses a chunked one before it runs. */
export const aBoundedCaptureReadsAProgramOnlyWhereEachResultRowIsADeliveredRowAndRefusesAChunkedOneBeforeItRuns =
	property.exhaust(finite(boundedCaptureGen), {
		needs: {},
		situations: ["read", "refused"] satisfies ReadonlyArray<Reached<CaptureSituation>>,
		check: (_, c: Case<CaptureSituation>) => (capture) =>
			Effect.gen(function* () {
				const { session, queries } = emptySession()
				const captured = sentRows(
					session,
					programOf(capture.column),
					"SELECT 1",
					[],
					boundOf(capture.bound)
				)
				if (capture.column === "bytes" && capture.bound === "atMost") {
					c.note("refused")
					const refused = yield* Effect.flip(captured)
					if (!(refused instanceof RawCaptureError)) {
						return assert.fail(
							`a bounded capture of a bytes column failed otherwise: ${String(refused)}`
						)
					}
					containsText(refused.reason, "main: a bytes column")
					assert.equal(queries(), 0, "a refused capture ran its statement")
					return
				}
				c.note("read")
				yield* captured
				assert.equal(queries(), 2, "the capture described and ran its statement")
			}),
		oracle: {
			kind: "specification",
			name: "the delivery's rule: a bounded capture counts delivered rows only where each result row is one"
		},
		box: "a one-part program of an int4 or a bytes column, under every row or a count",
		kept: [],
		kills: [
			{
				file: "test/support/oracle/runner.ts",
				original: '(labeled) => partDelivery(labeled.statement).kind === "chunked"',
				replacement: "() => false",
				why: "a bounded capture reads a chunked program, as before this property: its count of result rows is read as delivered rows."
			}
		]
	})
