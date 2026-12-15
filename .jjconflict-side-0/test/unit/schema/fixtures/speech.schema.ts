/**
 * metis's read-aloud voicing flow (packages/speech-flow/src/flow.ts, den's `Speech`), ported to the typed flow API:
 * a batch of said sentences, requested by its operator, voiced where no spoken text names a recording of them. The
 * app's `Spoken` layer is a stand-in of the same shape; the steps' handlers stay app code (den's runtime binds them).
 *
 * Where v1 computed a spawn in TypeScript, the port moves the decision into the preceding task's typed output, as den's
 * projection language requires (a spawn reads its context's payloads, never a predicate over them):
 * - Plan's output splits its sayable sentences into `voiced` (its plan admitted voicing them) and `heldBack` (a refused
 *   plan's), so `Each` checks both with `admitted` a literal, where v1 read `decision._tag === "Admitted"`;
 * - Check's verdict holds `Unvoiced` (missing, its batch refused) beside `Ready` (missing, admitted), so `Ready`
 *   spawns a Speak by arm alone, where v1 tested `verdict._tag === "Ready" && sentence.admitted`;
 * - a sentence's digest is `g.sha256Of(script)` in the projection, where v1's read computed `textOf(script)` in the host.
 * - Plan reads every recorded sentence of its batch through a relation parameter bound to its input's scripts
 *   (`den.rowsOf`), each by its digest (v1 `recorded.asked`).
 */

import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const SpeechName = g.str.bytes(128)
const SpokenTextUnit = g.lockGroup(
	"SpokenTextUnit",
	{ text: g.sha256 },
	g.anyFirstInsert,
	g.keyed,
	g.kept
)
const SpokenText = g.mutable(
	SpokenTextUnit,
	"SpokenText",
	{ text: g.sha256, recording: g.sha256, model: SpeechName, voice: SpeechName },
	(r) => [r.text]
)

export const Spoken = g.schema("Spoken", [SpokenText], [SpokenTextUnit])

/** A sentence's recording, where one is spoken: the read of Check and Speak. */
export const recordedAs = g
	.query("recordedAs", Spoken)
	.params({ text: g.sha256 })
	.rule((r, p) => {
		const { s } = r.vars({ s: SpokenText })
		return r
			.atom(SpokenText, { text: p.text, recording: s.recording })
			.project({ recording: s.recording })
	})

/** The recordings among a batch's sentences, each by its digest: Plan's read. */
export const recordedAmong = g
	.query("recordedAmong", Spoken)
	.params({ asked: g.relationParam({ text: g.sha256 }) })
	.rule((r, p) => {
		const { a, s } = r.vars({ a: p.asked, s: SpokenText })
		return r
			.atom(p.asked, { text: a.text })
			.atom(SpokenText, { text: a.text, recording: s.recording })
			.project({ text: a.text, recording: s.recording })
	})

/** The spoken text a Speak recorded, inserted beside its result. */
export const spokenOf = g.updateProgram(
	"spokenOf",
	Spoken,
	g.call,
	g
		.transition(Spoken)
		.params({ spoken: g.tuplesOf(SpokenText) })
		.changes((u, p) => [u.insert(SpokenText, p.spoken)]),
	[],
	[],
	() => []
)

export const SpeechVoicer = g.principal(
	"speechVoicer",
	Spoken,
	[],
	[recordedAs, recordedAmong],
	[spokenOf],
	[],
	[],
	[],
	[],
	[]
)

/** ElevenLabs's concurrency for the plan metis holds (v1's `ElevenLabsSeats`, its evidence there). */
export const ElevenLabsSeats = den.resource("ElevenLabs", 10)

/** The plan's counter as a step judged by it: unread, or read, with what it had used and when its credits reset. */
const counter = den.tagged({
	Unread: {},
	Read: { used: g.float8 },
	ReadUntil: { used: g.float8, resetAt: g.str.any }
})

/** The reasons a read-back fails (metis `#readback.ts` REASONS). */
const Reason = den.values("unreachable", "status", "bytes", "container")

const voicing = {
	error: den.never,
	awaits: () => [],
	founded: () => [],
	waits: den.untilSettled,
	due: () => den.dueWhenSpawned,
	uses: []
} as const

/** Plan: a batch's sayable sentences, split by its credit decision. */
export const Plan = den.task("Plan", {
	input: den.payload({ cause: den.flat(g.str.any), scripts: den.sequenceOf(g.str.any) }),
	output: den.payload({
		voiced: den.sequenceOf(g.str.any),
		heldBack: den.sequenceOf(g.str.any),
		unsayable: den.sequenceOf(g.str.any),
		counter,
		decision: den.tagged({ Admitted: {}, Refused: { needed: g.float8, remaining: g.float8 } })
	}),
	reads: (input) => [
		den.read("recorded", recordedAmong, {
			asked: den.rowsOf(input.scripts, (script) => ({ text: g.sha256Of(script) }))
		})
	],
	retry: den.untilSettled,
	commit: den.commitsNothing,
	...voicing
})

const sentence = den.payload({ script: den.flat(g.str.any) })

/** Check: one sentence's recording as its read found it. */
export const Check = den.task("Check", {
	input: den.payload({ script: den.flat(g.str.any), admitted: den.flat(g.bool) }),
	output: den.payload({
		verdict: den.tagged({
			Present: { recording: g.str.any },
			Unsayable: {},
			Ready: {},
			Unvoiced: {}
		})
	}),
	reads: (input) => [den.read("recorded", recordedAs, { text: g.sha256Of(input.script) })],
	retry: den.untilSettled,
	commit: den.commitsNothing,
	...voicing
})

/** Speak: one sentence spoken on a seat of ElevenLabs, its spoken text committed with its result, never tried twice. */
export const Speak = den.task("Speak", {
	input: sentence,
	output: den.payload({
		outcome: den.tagged({
			Found: { recording: g.str.any },
			Refused: { needed: g.float8, remaining: g.float8 },
			Written: { requestId: g.str.any, characters: g.float8, recording: g.str.any },
			Untaken: { requestId: g.str.any, characters: g.float8 },
			Interrupted: { detail: g.str.any, requestId: g.str.any, characters: g.float8 }
		}),
		counter
	}),
	error: den.never,
	reads: (input) => [den.read("recorded", recordedAs, { text: g.sha256Of(input.script) })],
	awaits: () => [],
	founded: () => [],
	uses: [ElevenLabsSeats],
	retry: den.once,
	waits: den.untilSettled,
	due: () => den.dueWhenSpawned,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(spokenOf, () => [])
=======
	commit: den.commitsThrough(spokenOf, () => [], {})
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

/** ReadBack: one recorded sentence read back inside the deployment as a student plays it. */
export const ReadBack = den.task("ReadBack", {
	input: den.payload({ script: den.flat(g.str.any), recording: den.flat(g.str.any) }),
	output: den.payload({ verified: den.flat(g.bool), reasons: den.sequenceOf(Reason) }),
	reads: () => [],
	retry: den.untilSettled,
	commit: den.commitsNothing,
	...voicing
})

/** A plan checks each sayable sentence once, carrying whether it admitted voicing it. */
export const Each = den.edge("Each", Plan, Check, (_, output) => [
	den.each(output.voiced, (script) => Check.of({ script, admitted: g.bool.of(true) })),
	den.each(output.heldBack, (script) => Check.of({ script, admitted: g.bool.of(false) }))
])

/** A sentence found missing where its plan admitted voicing is spoken. */
export const Ready = den.edge("Ready", Check, Speak, (input, output) => [
	den.byArm(output.verdict, {
		Ready: () => [Speak.of({ script: input.script })],
		Present: () => [],
		Unsayable: () => [],
		Unvoiced: () => []
	})
])

/** A sentence its Check found recorded already is read back, at that recording. */
export const Found = den.edge("Found", Check, ReadBack, (input, output) => [
	den.byArm(output.verdict, {
		Present: (arm) => [ReadBack.of({ script: input.script, recording: arm.recording })],
		Ready: () => [],
		Unsayable: () => [],
		Unvoiced: () => []
	})
])

/** A sentence its Speak recorded, or found recorded, is read back at that recording. */
export const Spoken_ = den.edge("Spoken", Speak, ReadBack, (input, output) => [
	den.byArm(output.outcome, {
		Written: (arm) => [ReadBack.of({ script: input.script, recording: arm.recording })],
		Found: (arm) => [ReadBack.of({ script: input.script, recording: arm.recording })],
		Refused: () => [],
		Untaken: () => [],
		Interrupted: () => []
	})
])

/** A batch, requested by its operator: one at a time, every other batch waiting in den's seat queue. */
export const Batch = den.root("Batch", {
	entry: den.commanded(den.given),
	input: den.payload({ cause: den.flat(g.str.any), scripts: den.sequenceOf(g.str.any) }),
	start: (input) => [Plan.of({ cause: input.cause, scripts: input.scripts })],
	finish: {
		reads: [Plan, Check, Speak, ReadBack],
		output: den.payload({
			declined: den.flat(g.bool),
			billed: den.flat(g.float8),
			unsayable: den.flat(g.float8),
			present: den.flat(g.float8),
			refused: den.flat(g.float8),
			written: den.flat(g.float8),
			untaken: den.flat(g.float8),
			interrupted: den.flat(g.float8),
			failed: den.flat(g.float8),
			verified: den.flat(g.float8),
			unverified: den.flat(g.float8),
			unvoiced: den.flat(g.float8)
		}),
		error: den.never,
		uses: [],
		retry: den.untilSettled,
		waits: den.untilSettled,
		commit: den.commitsNothing
	},
	exclusive: () => den.exclusiveBy(g.str.any.of("Speech"), den.wait),
	window: den.always,
	precondition: den.noPrecondition
})

/** Read-aloud's voicing: batches of said sentences, each missing one spoken once. */
export const Speech = den.flow("Speech", Spoken, {
	writer: SpeechVoicer,
	tasks: [Plan, Check, Speak, ReadBack],
	groups: [],
	roots: [Batch],
	edges: [Each, Ready, Found, Spoken_],
	resources: [ElevenLabsSeats],
	pauseHandles: []
})
