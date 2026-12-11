/**
 * The child encoded-heap.test.ts starts under `--expose-gc` and `--single-threaded-gc`, given a case
 * (encoded-heap.fixtures.ts HeapCase): the served write's call of the case's facts readied for its flight
 * (adapter/apply/run.ts encodedInputs) twice, the first so that every function the second calls has run, the second
 * measured: the memory live once every garbage is
 * collected, V8's heap (node:v8 getHeapStatistics, used_heap_size) and the ArrayBuffers' stores (process.memoryUsage
 * arrayBuffers), with the call's facts made, and again with its inputs held; and the bytes of every parameter of every
 * statement its flight sends, a text's UTF-8 and a binary array's own. It prints one JSON line (HeapReport).
 */
import { getHeapStatistics } from "node:v8"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Number as Num, Option, Result } from "effect"
import { encodedInputs } from "#adapter/apply/run.ts"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import {
	factsOf,
	type HeapCase,
	type HeapReport,
	loadedWriter
} from "#test/unit/write/encoded-heap.fixtures.ts"

/** V8's full collection, which `--expose-gc` gives the process. */
const collect = defined(globalThis.gc, "the child runs under --expose-gc")

/** The memory live once every garbage is collected: V8's heap and the ArrayBuffers' stores beside it, which a binary
 * parameter's bytes are held in. */
const live = (): number => {
	collect()
	return getHeapStatistics().used_heap_size + process.memoryUsage().arrayBuffers
}

const member = Option.getOrThrow(Arr.findFirst(loadedWriter.members, (m) => m.name === "put"))
if (member.kind !== "change" || member.variants.kind !== "change") {
	throw new Error("put is a change of one variant")
}
const change = member.variants.change
if (change.call.kind !== "facts") {
	throw new Error("put takes facts")
}
const call = change.call

/** The case's call readied for its flight, its inputs and the UTF-8 bytes of every parameter it sends. */
const ready = (c: HeapCase) => {
	const host = Result.getOrThrow(call.call(factsOf(c), {}))
	const inputs = Effect.runSync(encodedInputs(change.entry, host, change.reads.runs))
	assert.equal(inputs.kind, "encoded", "the call is readied for its flight")
	return { host, inputs }
}

const c = trustedJson<HeapCase>(process.argv[2] ?? "")
ready(c)
const host = Result.getOrThrow(call.call(factsOf(c), {}))
const before = live()
const inputs = Effect.runSync(encodedInputs(change.entry, host, change.reads.runs))
const held = live()
if (inputs.kind !== "encoded") {
	throw new Error("the call is readied for its flight")
}
const encoded = Num.sumAll(
	Arr.flatMap(inputs.written.statements, (statement) =>
		Arr.map(statement.params, (param) =>
			typeof param === "string" ? utf8Length(param) : param.byteLength
		)
	)
)
const report: HeapReport = { before, ready: held, encoded }
process.stdout.write(`${jsonText(report)}\n`)
