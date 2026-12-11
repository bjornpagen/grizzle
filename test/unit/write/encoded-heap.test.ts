/**
 * A write's call readied for its flight holds its statements' encoding once, and none of the rows its bind filled
 * (adapter/apply/run.ts encodedInputs): its statements are written as its first attempt sends them, and its write is
 * bound again from its call only where a refusal is judged or a refused cut flight is sent uncut, so no normalized fact,
 * filled row, canonical text or cell array is held while the flight runs. Where the call's bound write was held until its
 * transaction ended (apply/run.ts hostInputs, runWrite), each in-flight insert of qti-pie pantry's admission held some
 * 15 MiB of rows for under 1 MiB of facts, and sixteen forms admitted at once ran out of a 256 MiB heap.
 *
 * The bound, from first principles: a flight sends its parameters, and holds nothing else of its facts: a binary
 * parameter's bytes as they are, a text parameter's at most two bytes of V8's heap for each of its UTF-8 bytes, so the
 * inputs hold at most twice their parameters' bytes beyond the call's own facts, which its caller holds.
 *
 * Property, per case: the served write's call of the case's facts readied in a child under --expose-gc and
 * --single-threaded-gc, so each collection has swept every store it freed, an ArrayBuffer's among them, before the
 * memory is read (V8 sweeps them concurrently otherwise, and a store the first readying freed could still count), after
 * a first readying in the same process has run every function it calls (encoded-heap.child.ts), the memory live with
 * the call's facts made and again with its inputs held, every garbage collected each time: what the inputs hold is
 * within twice the bytes of every parameter its flight sends. Oracle: specification, the bound stated above. Kill: the
 * inputs keep a bound write of the call, as the bound write was kept through the flight.
 *
 * Features: none required.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import { hardenedNode, run } from "#test/support/process.ts"
import { type HeapReport, heapCaseGen } from "#test/unit/write/encoded-heap.fixtures.ts"

/** A call readied for its flight holds its parameters' encoding once and none of its bind's rows. */
export const aCallReadiedForItsFlightHoldsItsParametersEncodingOnceAndNoneOfItsBindsRows =
	property.exhaust(finite(heapCaseGen), {
		box: "sixteen and thirty-two thousand facts of Wide, each body 8, 16 or 24 bytes",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (c) =>
			Effect.flatMap(resources.checkout, (checkout) =>
				Effect.gen(function* () {
					const ran = yield* run(
						process.execPath,
						[
							...hardenedNode,
							"--expose-gc",
							"--single-threaded-gc",
							`${checkout}/test/unit/write/encoded-heap.child.ts`,
							jsonText(c)
						],
						{ cwd: checkout, env: {} }
					)
					assert.equal(ran.status, 0, `the child readied the call:\n${ran.stderr}`)
					const report = trustedJson<HeapReport>(ran.stdout)
					const held = report.ready - report.before
					assert.ok(
						held <= 2 * report.encoded,
						`${c.facts} facts of a ${c.body}-byte body: the inputs hold ${held} bytes, past twice their parameters' ${report.encoded}`
					)
				})
			),
		oracle: {
			kind: "specification",
			name: "the flight's parameters once, at most twice their bytes"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/apply/run.ts",
				original: "\t\tconst bind = binder(entry, call.members, host)\n",
				replacement:
					"\t\tconst kept = binder(entry, call.members, host)()\n\t\tconst bind = () => kept\n",
				why: "The inputs keep a bound write of the call, its normalized facts and filled rows, through the flight, as the call's bound write was kept until its transaction ended."
			}
		]
	})
