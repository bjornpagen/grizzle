/**
 * A fitted call's refusal witness binds the rows its flight sent (adapter/apply/run.ts writtenInputs `again`, engine
 * runtime/write/normalize.ts admittedSnapshot), whatever its caller does to its facts after the fit: the snapshot is the
 * call's admitted records, each bytes value in a buffer of the snapshot's own, and of a nested member the records its
 * readings rebuild, so the bind again reads nothing the caller holds.
 *
 * - **Property:** a call of encoded-heap.fixtures.ts's writer, of text, bytes or nested facts, is readied for its flight
 *   (encodedInputs) and its flight sent; its caller then changes a fact's body, writes zeros into a bytes value, or adds
 *   a fact to its array; the write bound again (`again`) sends exactly the statements the flight sent, parameter by
 *   parameter and COPY by COPY.
 * - **Oracle:** the flight's own written statements, the rows the database was sent.
 * - **Features:** text facts, bytes facts, nested facts; a body changed, bytes overwritten, a fact added.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result } from "effect"
import { encodedInputs, writeStatements } from "#adapter/apply/run.ts"
import { type FramedStatement, parsedText } from "#adapter/wire/batch.ts"
import { succeeded } from "#test/support/assert.ts"
import { factsOf, type HeapKind, heapChangeOf } from "#test/unit/write/encoded-heap.fixtures.ts"

/** What a case's caller does to its facts after the fit. */
type Mutation = "a body changed" | "bytes overwritten" | "a fact added"

type SnapshotFeature = `${HeapKind} facts` | Mutation

const situations = [
	"text facts",
	"bytes facts",
	"nested facts",
	"a body changed",
	"bytes overwritten",
	"a fact added"
] as const satisfies ReadonlyArray<Reached<SnapshotFeature>>

/** A case: its facts' kind and what its caller does to them after the fit. */
interface SnapshotCase {
	readonly kind: HeapKind
	readonly mutation: Mutation
}

const cases: Gen<SnapshotCase> = (s) => {
	const kind = s.draw(element(["text", "bytes", "nested"] as const))
	return {
		kind,
		mutation: s.draw(
			element(
				kind === "bytes"
					? (["bytes overwritten", "a fact added"] as const)
					: (["a body changed", "a fact added"] as const)
			)
		)
	}
}

/** The caller's change of its facts after the fit (`Mutation`), each case's caller writing its own objects. */
const mutate = (facts: ReturnType<typeof factsOf>, mutation: Mutation): void => {
	const { insert } = facts
	if ("Wide" in insert) {
		const [first] = insert.Wide
		if (first !== undefined) {
			if (mutation === "a fact added") {
				insert.Wide.push({ ...first })
			} else {
				first.body = "changed after the fit"
			}
		}
		return
	}
	if ("WideBytes" in insert) {
		const [first] = insert.WideBytes
		if (first !== undefined) {
			if (mutation === "a fact added") {
				insert.WideBytes.push({ ...first })
			} else {
				for (const fact of insert.WideBytes) {
					fact.body.fill(0)
				}
			}
		}
		return
	}
	const [first] = insert.Doc
	const [node] = first?.nodes ?? []
	if (first !== undefined && node !== undefined) {
		if (mutation === "a fact added") {
			first.nodes.push({ ...node })
		} else {
			node.body = "changed after the fit"
		}
	}
}

/** The bytes of a sent parameter, a text's as its UTF-8. */
const bytesOf = (param: string | Uint8Array): ReadonlyArray<number> => [
	...(typeof param === "string" ? new TextEncoder().encode(param) : param)
]

/**
 * What a flight sends of `statement`, by value: a served statement's name and each parameter's bytes, or a COPY's text
 * and its rows' stream, read whole.
 */
const sentOf = (statement: FramedStatement) => {
	if (statement._tag !== "copy") {
		return [parsedText(statement), Arr.map(statement.params, bytesOf)] as const
	}
	const stream = statement.step.rows.open()
	const pieces: Array<ReadonlyArray<number>> = []
	for (;;) {
		const piece = succeeded(stream.next(copyFrame))
		pieces.push(bytesOf(piece.bytes))
		if (piece.last) {
			return [statement.step.stage.copy, pieces] as const
		}
	}
}

/** A frame the test reads a COPY's stream in: any positive size reads the same bytes (codec/binary.ts copyRows). */
const copyFrame = 4096

/** A fitted call's witness binds the rows its flight sent, whatever its caller does to its facts after the fit. */
export const aFittedCallsWitnessBindsTheRowsItsFlightSentWhateverItsCallerDoesToItsFactsAfterTheFit =
	property.exhaust(finite(cases), {
		box: "64 facts of text, bytes or nested bodies; a body changed, bytes overwritten or a fact added after the fit",
		needs: {},
		situations,
		check: (_, notes: Case<SnapshotFeature>) => (c) =>
			Effect.sync(() => {
				notes.note(`${c.kind} facts`)
				notes.note(c.mutation)
				const { entry, call } = heapChangeOf(c.kind)
				const facts = factsOf({ facts: 64, body: 8, kind: c.kind })
				const host = Result.getOrThrow(call.call(facts, {}))
				const inputs = Effect.runSync(encodedInputs(entry, host))
				assert.ok(inputs.kind === "encoded", "the call is readied for its flight")
				/** What the flight sends, read as it is sent, before the caller's change: its COPYs stream the call's
				 * values as they are sent (codec/binary.ts copyRows). */
				const sent = Arr.map(inputs.written.statements, sentOf)
				mutate(facts, c.mutation)
				const again = Result.getOrThrow(writeStatements(inputs.again()))
				assert.deepEqual(
					Arr.map(again.statements, sentOf),
					sent,
					`${c.kind} facts, ${c.mutation}: the witness's bind sends what the flight sent`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the statements the flight sent, parameter by parameter"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/normalize.ts",
				original: "\t\tbuffer.set(value, at)\n",
				replacement: "",
				why: "A snapshot's bytes buffer holds no copy of its values, so the witness binds bytes the flight never sent."
			},
			{
				file: "packages/engine/src/runtime/write/normalize.ts",
				original:
					"\tconst singles = admission.singles.flatMap((members) => members.map(singleSnapshot))\n",
				replacement:
					"\tconst singles = admission.singles.flatMap((members) => members.map((one) => singleSnapshot({ ...one, read: [] })))\n",
				why: "A single member's snapshot holds none of its records, so the witness binds no row of it."
			},
			{
				file: "packages/engine/src/runtime/write/normalize.ts",
				original:
					'\t\t\t\tgroup.members.map((m) => defined(built.get(m), "a member built before its owner"))\n',
				replacement: "\t\t\t\t[]\n",
				why: "A nested fact's snapshot holds none of its members, so the witness binds its owner alone."
			}
		]
	})
