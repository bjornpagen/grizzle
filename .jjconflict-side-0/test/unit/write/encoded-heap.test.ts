/**
 * A write's call readied for its flight holds its statements' encoding once, and none of the rows its bind filled
 * (adapter/apply/run.ts encodedInputs): its statements are written as its flight sends them, and its write is
 * bound again only where a refusal is judged, from the call's snapshot (normalize.ts admittedSnapshot: its admitted
 * records, its bytes values in one buffer of the snapshot's own, its nested facts rebuilt of their readings), so no
 * normalized fact, identity, filled row, canonical text or cell array is held while the flight runs. Where the call's bound write was held until its
 * transaction ended (apply/run.ts hostInputs, runWrite), each in-flight insert of qti-pie pantry's admission held some
 * 15 MiB of rows for under 1 MiB of facts, and sixteen forms admitted at once ran out of a 256 MiB heap.
 *
 * The bound, from first principles: a flight sends its parameters and its stages' COPYs, and holds nothing else of its
 * facts: a binary parameter's bytes as they are, a text parameter's at most two bytes of V8's heap for each of its UTF-8
 * bytes, a COPY's rows streamed from the call's own facts as the flight is written, so the inputs hold at most twice the
 * bytes the flight sends beyond the call's own facts, which its caller holds; the snapshot, a record of each fact and
 * its bytes once, within that.
 *
 * Property, per case: the served write's call of the case's facts readied in a child, its inputs held by one object,
 * and V8's heap snapshot read for what that object retains, every node the heap's root reaches only through it
 * (encoded-heap.child.ts): within twice the bytes its flight sends, every parameter and every COPY's stream. What an object retains is a fact
 * of the heap's graph, so the verdict cannot depend on when a collection ran, what a sweeper has yet to release or what
 * an earlier case left. Oracle: specification, the bound stated above. Kill: the inputs keep a bound write of the call,
 * as the bound write was kept through the flight.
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
		box: "sixteen and thirty-two thousand facts, each body 8, 16 or 24 bytes, a text, a caller's bytes array or a node nested eight to a document",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (c) =>
			Effect.flatMap(resources.checkout, (checkout) =>
				Effect.gen(function* () {
					const ran = yield* run(
						process.execPath,
						[...hardenedNode, `${checkout}/test/unit/write/encoded-heap.child.ts`, jsonText(c)],
						{ cwd: checkout, env: {} }
					)
					assert.equal(ran.status, 0, `the child readied the call:\n${ran.stderr}`)
					const report = trustedJson<HeapReport>(ran.stdout)
					assert.ok(
						report.held <= 2 * report.encoded,
						`${c.facts} facts of a ${c.body}-byte body: the inputs retain ${report.held} bytes, past twice the ${report.encoded} its flight sends`
					)
				})
			),
		oracle: {
			kind: "specification",
			name: "the flight's parameters and COPYs once, at most twice their bytes"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/apply/run.ts",
				original: "\t\tagain: againOf(entry, params, Arr.map(admitted, admittedSnapshot)),\n",
				replacement:
					"\t\tagain: ((kept) => () => kept)(boundAgain(entry, params, Arr.map(admitted, (one) => admittedSnapshot(one)()))),\n",
				why: "The inputs keep a bound write of the call, its normalized facts and filled rows, through the flight, as the call's bound write was kept until its transaction ended."
			}
		]
	})
