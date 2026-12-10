/**
 * A capture that admits at most so many delivered rows (runner.ts sentRows, Admission atMost) counts delivered rows,
 * never result rows: a part delivering a bytes column sends one result row per chunk of its longest value, in any
 * order (codec/delivery.ts Delivery chunked), so a capture cut at a count of result rows could hold a delivered row's
 * chunks without its chunk 0, or fewer delivered rows than an over-delivery sent, and assemble an answer that agrees
 * with the reference's. The capture reads a prefix, and longer ones, until it holds the whole answer or more delivered
 * rows than admitted.
 *
 * The property explores answers of up to four delivered rows, an int4's or a bytes value's in up to three chunks, the
 * result rows sent in a drawn order, under up to four admitted rows. The oracle is the answer itself: a capture of an
 * answer of no more delivered rows than admitted holds the whole of it, each delivered row once with its value; one
 * past them is past, holding more delivered rows than admitted, each one of the answer's with its value, and as a run
 * it agrees with no run, itself included, its comparison listing it past (compare.ts Comparison past), so no
 * comparison passes a run that delivered more than the reference; a whole one is listed past by none. Features: whole,
 * past, each with a value in chunks.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { assertThat, each, oneOf, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { compareRuns } from "#test/support/oracle/compare.ts"
import { sentRows } from "#test/support/oracle/runner.ts"
import {
	answeringSession,
	boundedCaptureGen,
	type CaptureSituation,
	deliveredText,
	programOf,
	runOfSent
} from "#test/unit/oracle-runner/bounded-capture.fixtures.ts"

/** A bounded capture counts delivered rows, so it reads an answer whole or past its admitted rows, a chunked one too. */
export const aBoundedCaptureCountsDeliveredRowsSoItReadsAnAnswerWholeOrPastItsAdmittedRowsAChunkedOneToo =
	property.explore(boundedCaptureGen, {
		needs: {},
		situations: [
			"whole",
			"past",
			"chunked read whole",
			"chunked past the admitted count"
		] satisfies ReadonlyArray<Reached<CaptureSituation>>,
		check: (_, c: Case<CaptureSituation>) => (capture) =>
			Effect.gen(function* () {
				const session = answeringSession(capture)
				const sent = yield* sentRows(session, programOf(capture.column), "SELECT 1", [], {
					kind: "atMost",
					rows: capture.admitted
				})
				const rows = Arr.flatMap(sent.parts, (part) => part.rows)
				const texts = Arr.map(rows, (row) => Arr.join(row, ","))
				const answer = Arr.map(capture.chunks, (_, ord) => deliveredText(capture.column, ord))
				const chunked = Arr.some(capture.chunks, (k) => k > 1)
				const run = runOfSent("side", capture.column, sent)
				const comparison = compareRuns(run, run)
				switch (sent.extent.kind) {
					case "whole":
						c.note(chunked ? "chunked read whole" : "whole")
						assert.equal(
							capture.chunks.length <= capture.admitted,
							true,
							"an over-delivery read whole"
						)
						assertThat(texts, setOf(answer))
						assert.deepEqual(comparison.past, [])
						return
					case "past":
						c.note(chunked ? "chunked past the admitted count" : "past")
						assert.equal(
							capture.chunks.length > capture.admitted,
							true,
							"an admitted answer read past"
						)
						assert.equal(sent.extent.admitted, capture.admitted)
						assert.equal(
							rows.length > capture.admitted,
							true,
							`${rows.length} rows past ${capture.admitted}`
						)
						assertThat(texts, each(oneOf(answer)))
						assert.equal(
							comparison.equal,
							false,
							"a run read past its admitted rows agrees with itself"
						)
						assert.deepEqual(comparison.past, [
							{ side: "side", admitted: capture.admitted },
							{ side: "side", admitted: capture.admitted }
						])
						return
				}
			}),
		oracle: {
			kind: "specification",
			name: "the answer sent: whole when no more delivered rows than admitted, past them otherwise"
		},
		kept: [],
		kills: [
			{
				file: "test/support/oracle/runner.ts",
				original:
					": prefixRead(session, program, text, params, admitted, read + admitted + 1 - delivered)",
				replacement: ": Effect.succeed({ extent: wholeRun, parts })",
				why: "a prefix cut at one result row past the admitted count read as the whole answer, the count of result rows taken for delivered rows."
			},
			{
				file: "test/support/oracle/runner.ts",
				original: "assembled(delivery, begunRows(delivery, outputRows(run)))",
				replacement: "assembled(delivery, outputRows(run))",
				why: "a prefix's chunks assembled whole, a delivered row's chunk read without its chunk 0 among them."
			},
			{
				file: "test/support/oracle/compare.ts",
				original: "past.length === 0 && structural.length === 0 && diffs.length === 0",
				replacement: "structural.length === 0 && diffs.length === 0",
				why: "a comparison equal though a run was read past its admitted rows, the over-delivery passed as agreement."
			}
		]
	})
