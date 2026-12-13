/**
 * The child forming-heap.test.ts starts, given a case (forming-heap.fixtures.ts FormingCase): the served write's call of
 * the case's facts formed on the host as a call's fit forms it (adapter/apply/run.ts fitWrite): its parameters read
 * (callParams), its facts admitted (admittedFacts) and its write bound and measured (measuredWrite), the admission and
 * the measured write held together, as the fit holds them before it writes them, by one object (`Formed`); then V8's
 * heap snapshot read for what that object retains (support/heap-retained.ts retainedBy), and the bytes of every
 * parameter of every statement the measured write sends, a text's UTF-8 and a binary array's as its Bind carries it;
 * and, before it, the case's admission alone and its half's, each held by one object (`Admitted`) and read off a
 * snapshot of its own. It prints one JSON line (FormingReport).
 */
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Effect, Number as Num, Option, Result } from "effect"
import { admittedFacts, callParams, type MeasuredWrite, measuredWrite } from "#adapter/apply/run.ts"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import type { AdmittedFacts } from "#compiler/plan/change.ts"
import { arrayBytes } from "#compiler/plan/runtime.ts"
import { copyStreamBytes } from "#test/support/arrays.ts"
import { retainedBy, snapshot } from "#test/support/heap-retained.ts"
import {
	callOf,
	type FormingCase,
	type FormingReport,
	loadedWriter
} from "#test/unit/write/forming-heap.fixtures.ts"

/** The one object holding a call's admission alone. */
class Admitted {
	readonly admitted: AdmittedFacts
	constructor(admitted: AdmittedFacts) {
		this.admitted = admitted
	}
}

/** The one object holding a call's forming at its widest: its admission and its measured write. */
class Formed {
	readonly admitted: AdmittedFacts
	readonly measured: MeasuredWrite
	constructor(admitted: AdmittedFacts, measured: MeasuredWrite) {
		this.admitted = admitted
		this.measured = measured
	}
}

/** The write member `edit`: its entry, and how its call reads a call's input. */
const change = (() => {
	const member = Option.getOrThrow(Arr.findFirst(loadedWriter.members, (m) => m.name === "edit"))
	if (member.kind !== "change" || member.variants.kind !== "change") {
		throw new Error("edit is a change of one variant")
	}
	const own = member.variants.change
	if (own.call.kind !== "facts") {
		throw new Error("edit takes facts")
	}
	return { entry: own.entry, call: own.call }
})()

/**
 * The case's call, held as its caller holds it, beside the one object holding its forming, made in a frame of its own
 * that has returned before the snapshot is read: nothing else, a stack slot among them, holds the forming, so what the
 * object retains is its own.
 */
const formedCall = (c: FormingCase) => {
	const input = callOf(c)
	const host = Result.getOrThrow(change.call.call(input.facts, input.params))
	const params = Effect.runSync(callParams(change.entry, host))
	const admitted = Result.getOrThrow(admittedFacts(change.entry, host.members))
	const measured = Result.getOrThrow(measuredWrite(change.entry, params, [admitted]))
	if (measured.kind !== "measured") {
		throw new Error("the call's facts pass every law the host checks")
	}
	return { input, host, params, formed: new Formed(admitted, measured) }
}

/** The case's call, held as its caller holds it, beside the one object holding its admission alone (`formedCall`). */
const admittedCall = (c: FormingCase) => {
	const input = callOf(c)
	const host = Result.getOrThrow(change.call.call(input.facts, input.params))
	const admitted = Result.getOrThrow(admittedFacts(change.entry, host.members))
	return { input, host, admitted: new Admitted(admitted) }
}

/** The bytes a call of `c`'s admission alone holds, formed and read off a snapshot of its own, then released. */
const admittedBytes = (c: FormingCase): Effect.Effect<number> =>
	Effect.gen(function* () {
		const calls = [admittedCall(c)]
		const heap = yield* snapshot
		const held = retainedBy(heap, Admitted.name).bytes
		calls.pop()
		return held
	})

const own = trustedJson<FormingCase>(process.argv[2] ?? "")
const admitted = await Effect.runPromise(
	Effect.all({ whole: admittedBytes(own), half: admittedBytes({ ...own, keys: own.keys / 2 }) })
)
const live = formedCall(own)
const heap = await Effect.runPromise(snapshot)
const held = retainedBy(heap, Formed.name)
const report: FormingReport = {
	held: held.bytes,
	objects: held.nodes,
	encoded: Num.sumAll(
		Arr.flatMap(live.formed.measured.statements, (statement) => [
			...Arr.map(statement.execution.params, (param) =>
				typeof param === "string" ? utf8Length(param) : arrayBytes(param.measure)
			),
			...Arr.map(statement.stages, (step) => copyStreamBytes(step.rows))
		])
	),
	admitted
}
process.stdout.write(`${jsonText(report)}\n`)
