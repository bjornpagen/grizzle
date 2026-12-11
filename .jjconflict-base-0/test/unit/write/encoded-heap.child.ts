/**
 * The child encoded-heap.test.ts starts, given a case (encoded-heap.fixtures.ts HeapCase): the served write's call of
 * the case's facts readied for its flight (adapter/apply/run.ts encodedInputs) and held alone by one object (`Readied`),
 * then V8's heap snapshot (node:v8 getHeapSnapshot) read for what that object retains: every node reachable from the
 * snapshot's root only through it, by strong edges, and their bytes (self sizes), an ArrayBuffer's store among them;
 * and the bytes of every parameter of every statement its flight sends, a text's UTF-8 and a binary array's own. It
 * prints one JSON line (HeapReport).
 *
 * What a node retains is a fact of the heap's graph, never of when a collection ran or what an earlier readying left
 * unswept: a snapshot holds the graph as it stands, so the census reads the same bytes in every run of the same case.
 */
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Effect, Number as Num, Option, Result } from "effect"
import { type EncodedInputs, encodedInputs } from "#adapter/apply/run.ts"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import { retainedBy, snapshot } from "#test/support/heap-retained.ts"
import {
	factsOf,
	type HeapCase,
	type HeapKind,
	type HeapReport,
	loadedWriter,
	memberOf
} from "#test/unit/write/encoded-heap.fixtures.ts"

/** The one object holding the readied inputs, found in the snapshot by its constructor's name. */
class Readied {
	readonly inputs: EncodedInputs
	constructor(inputs: EncodedInputs) {
		this.inputs = inputs
	}
}

/** The change that writes facts of `kind` (encoded-heap.fixtures.ts memberOf), and how its call reads them. */
const changeOf = (kind: HeapKind) => {
	const member = Option.getOrThrow(
		Arr.findFirst(loadedWriter.members, (m) => m.name === memberOf(kind))
	)
	if (member.kind !== "change" || member.variants.kind !== "change") {
		throw new Error(`${memberOf(kind)} is a change of one variant`)
	}
	const change = member.variants.change
	if (change.call.kind !== "facts") {
		throw new Error(`${memberOf(kind)} takes facts`)
	}
	return { entry: change.entry, call: change.call }
}

/**
 * The case's call, held as its caller holds it, beside the one object holding its readied inputs, made in a frame of
 * its own that has returned before the snapshot is read: nothing else, a stack slot among them, holds the inputs, so
 * what the object retains is theirs.
 */
const readiedCall = (c: HeapCase) => {
	const { entry, call } = changeOf(c.kind)
	const host = Result.getOrThrow(call.call(factsOf(c), {}))
	const inputs = Effect.runSync(encodedInputs(entry, host))
	if (inputs.kind !== "encoded") {
		throw new Error("the call is readied for its flight")
	}
	return { host, readied: new Readied(inputs) }
}

const live = readiedCall(trustedJson<HeapCase>(process.argv[2] ?? ""))
const heap = await Effect.runPromise(snapshot)
const report: HeapReport = {
	held: retainedBy(heap, Readied.name).bytes,
	encoded: Num.sumAll(
		Arr.flatMap(live.readied.inputs.written.statements, (statement) =>
			Arr.map(statement.params, (param) =>
				typeof param === "string" ? utf8Length(param) : param.byteLength
			)
		)
	)
}
process.stdout.write(`${jsonText(report)}\n`)
