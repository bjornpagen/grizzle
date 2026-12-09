/**
 * A client's reading of an answer (client/call.ts), over the answers a server's handler may give a read and the frames
 * a broken exchange may hold instead, each served in process (client/handler.ts handlerClient) to Desk's clerk's live
 * read, `items`:
 *
 * - The boundary: a 200 answer is read as an event stream only where its media type is text/event-stream, in any case,
 *   a parameter beside it or none; any other is the exchange lost, `transport`, never read as one.
 * - Each frame read once: a frame of a kind the read's shape has not, whose data is no JSON text, or that holds no
 *   member its event's payload names, is the exchange lost, `transport`, a CallError the call fails with, never a defect.
 * - Its end: an end after a value whole, with no event left unfolded, ends a watch; an end before the first value, or
 *   one leaving events unfolded, and an answer whose bytes end before its end, are the exchange lost, `transport`, so a
 *   once fails with a CallError and a watch with the same, never an end in silence or a defect.
 * - What a watch yields: each value whole at its ready with the events that made it, each of an event its value is
 *   made of (client.ts Watched, live/program.ts ValueEventOf), never its error or its end, which the type states too: the
 *   events are read by a switch over their tags with no case for either.
 *
 * Every answer opens with its reset, as a server's does. Oracle: a model of the read's answer, the events table's roles
 * (live/events.ts events): each value's count, and how the answer ends, by the frame that ends it.
 *
 * Features: an answer of another media type, a frame that does not read, an end before the first value, an end leaving
 * events unfolded, an answer cut before its end, an error ending it, and a watch ended after its values.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { array, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Cause, Effect, Exit, Option, Redacted, Result, Stream } from "effect"
import { HttpClient } from "effect/http"
import { clientOf } from "#client/client.ts"
import { handlerClient } from "#client/handler.ts"
import type { ValueEventOf } from "#compiler/live/program.ts"
import { answerFrames, answerMediaTypes } from "#test/unit/client/document.dictionary.ts"
import { clerkItems, Desk, deskDocument } from "#test/unit/client/document.fixtures.ts"

type Frame = (typeof answerFrames)[number]

type MediaType = (typeof answerMediaTypes)[number]

/** An answer to Desk's clerk's read: its media type, and its frames after its reset, in order. */
interface Answer {
	readonly mediaType: MediaType
	readonly frames: ReadonlyArray<Frame>
}

const answerGen: Gen<Answer> = (source) => ({
	mediaType: source.draw(word(answerMediaTypes)),
	frames: source.draw(array(word(answerFrames), { min: 0, max: 6 }))
})

/** The text of each frame, as the event stream carries it. */
const frameText: { readonly [F in Frame]: string } = {
	reset: 'event: reset\ndata: {"key":["id"]}\n\n',
	ready: "event: ready\ndata: {}\n\n",
	end: "event: end\ndata: {}\n\n",
	error: 'event: error\ndata: {"error":{"_tag":"failed","retry":"never","message":"refused"}}\n\n',
	unknown: "event: nothing\ndata: {}\n\n",
	unparsable: "event: ready\ndata: {\n\n",
	memberless: "event: reset\ndata: {}\n\n"
}

/** How an answer ends, as the model reads it: its end after its values, or the CallError the call fails with. */
type Ending = { readonly kind: "ended" } | { readonly kind: "failed"; readonly tag: string }

/** What a read's answer yields: each value's events' tags, and how it ends. */
interface Expected {
	readonly values: ReadonlyArray<ReadonlyArray<string>>
	readonly ending: Ending
}

const lost: Ending = { kind: "failed", tag: "transport" }

/** The model: the answer read frame by frame by the events table's roles (see the module's header). */
const expectedOf = (answer: Answer): Expected => {
	if (answer.mediaType === "text/html") {
		return { values: [], ending: lost }
	}
	const values: Array<ReadonlyArray<string>> = []
	let pending: Array<string> = ["reset"]
	for (const frame of answer.frames) {
		switch (frame) {
			case "reset":
				pending.push("reset")
				break
			case "ready":
				values.push([...pending, "ready"])
				pending = []
				break
			case "end":
				return {
					values,
					ending: values.length > 0 && pending.length === 0 ? { kind: "ended" } : lost
				}
			case "error":
				return { values, ending: { kind: "failed", tag: "failed" } }
			case "unknown":
			case "unparsable":
			case "memberless":
				return { values, ending: lost }
		}
	}
	return { values, ending: lost }
}

/** A client of Desk's document whose every call is answered by `answer`, in process. */
const answering = (answer: Answer): HttpClient.HttpClient =>
	handlerClient(() =>
		Promise.resolve(
			new Response(
				Arr.join([frameText.reset, ...Arr.map(answer.frames, (frame) => frameText[frame])], ""),
				{ status: 200, headers: { "content-type": answer.mediaType } }
			)
		)
	)

/** The tag of an event a watch's value is made of: every such event's, and no other, the switch exhaustive. */
const tagOf = (event: ValueEventOf<typeof clerkItems>): string => {
	switch (event._tag) {
		case "reset":
		case "upsert":
		case "remove":
		case "ready":
			return event._tag
	}
}

type Read =
	| "an answer of another media type"
	| "a frame that does not read"
	| "an end before the first value"
	| "an end leaving events unfolded"
	| "an answer cut before its end"
	| "an error ending it"
	| "a watch ended after its values"

/** The situation an answer reaches, by the frame that ends it as the model reads it. */
const situationOf = (answer: Answer, expected: Expected): Read => {
	if (answer.mediaType === "text/html") {
		return "an answer of another media type"
	}
	const last = Arr.findFirst(
		answer.frames,
		(frame): frame is Exclude<Frame, "reset" | "ready"> => frame !== "reset" && frame !== "ready"
	)
	if (Option.isNone(last)) {
		return "an answer cut before its end"
	}
	switch (last.value) {
		case "unknown":
		case "unparsable":
		case "memberless":
			return "a frame that does not read"
		case "end":
			return expected.ending.kind === "ended"
				? "a watch ended after its values"
				: expected.values.length === 0
					? "an end before the first value"
					: "an end leaving events unfolded"
		case "error":
			return "an error ending it"
	}
}

/** The CallError's tag a call's exit failed with, or its end. */
const endingOf = <A>(exit: Exit.Exit<A, { readonly _tag: string }>): Ending => {
	if (Exit.isSuccess(exit)) {
		return { kind: "ended" }
	}
	const failure = Cause.findErrorOption(exit.cause)
	return Option.isSome(failure)
		? { kind: "failed", tag: failure.value._tag }
		: { kind: "failed", tag: "a defect" }
}

/**
 * A client reads a read's answer at its boundary: an answer of another media type, a frame that does not read, and an
 * end or a cut out of place each fail the call with `transport`; a watch yields each value with its value's events
 * alone and ends after them only where its answer ended there.
 */
export const aClientReadsAnAnswerAtItsBoundaryAndEveryLossIsACallErrorNeverADefectOrASilentEnd =
	property.explore(answerGen, {
		needs: {},
		situations: [
			"an answer of another media type",
			"a frame that does not read",
			"an end before the first value",
			"an end leaving events unfolded",
			"an answer cut before its end",
			"an error ending it",
			"a watch ended after its values"
		] satisfies ReadonlyArray<Reached<Read>>,
		check: (_, k: Case<Read>) => (answer) =>
			Effect.gen(function* () {
				const expected = expectedOf(answer)
				k.note(situationOf(answer, expected))
				const opened = clientOf<typeof Desk>(deskDocument, Desk.name, {
					url: new URL("https://grizzle.invalid/"),
					token: Redacted.make("token")
				})
				if (Result.isFailure(opened)) {
					return assert.fail(`Desk's document opens: ${opened.failure.message}`)
				}
				const items = opened.success.clerk.items
				const client = answering(answer)
				const input = { params: {}, facts: {} }
				const watched: Array<ReadonlyArray<string>> = []
				const watch = yield* items.watch(input).pipe(
					Stream.runForEach((value) =>
						Effect.sync(() => {
							watched.push(Arr.map(value.events, tagOf))
						})
					),
					Effect.provideService(HttpClient.HttpClient, client),
					Effect.exit
				)
				const seen: Expected = { values: watched, ending: endingOf(watch) }
				assert.deepEqual(
					seen,
					expected,
					"a watch yields each value with the events that made it, and ends as its answer does"
				)
				const once = yield* items
					.once(input)
					.pipe(Effect.provideService(HttpClient.HttpClient, client), Effect.exit)
				assert.deepEqual(
					endingOf(once),
					expected.values.length > 0 ? { kind: "ended" } : expected.ending,
					"a once answers the first value, or fails as its answer does before it"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a model of a read's answer by the events table's roles: each value's events, and how it ends"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/client/call.ts",
				original:
					'\t\t\tresponse.status === 200 && isEventStream(response.headers["content-type"])',
				replacement: "\t\t\tresponse.status === 200",
				why: "Any 200 is read as an event stream, a proxy's page of another media type among them."
			},
			{
				file: "packages/grizzle/src/client/call.ts",
				original: "\t\tconst parsed = Result.try(() => trustedJson<WireJson>(frame.data))",
				replacement: "\t\tconst parsed = Result.succeed(trustedJson<WireJson>(frame.data))",
				why: "A frame whose data is no JSON text throws as it is read, a defect where the call should fail with transport."
			},
			{
				file: "packages/grizzle/src/client/call.ts",
				original: "\t\t\t\t\t\tbatch.answered && batch.pending.length === 0",
				replacement: "\t\t\t\t\t\ttrue",
				why: "An end before the first value, or one leaving events unfolded, ends the answer in silence: a watch ends with no value and no error."
			}
		]
	})
