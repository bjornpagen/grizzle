import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import type * as Headers from "effect/http/Headers"
import * as HttpBody from "effect/http/HttpBody"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as Option from "effect/Option"
import * as Rec from "effect/Record"
import * as Redacted from "effect/Redacted"
import * as Result from "effect/Result"
import * as Stream from "effect/Stream"
import * as Str from "effect/String"
import { type SseEvent, sseEvents } from "#client/sse.ts"
import {
	type CallError,
	callError,
	defect,
	calledInput,
	encodeInput,
	type EventDescriptor,
	events,
	fold,
	foldWrite,
	isPlainRecord,
	type KeyedList,
	type KeyedRow,
	type ListValueEvent,
	type MemberWire,
	opening,
	type RoleWitness,
	type ReadState,
	type Shape,
	type ShapeFailure,
	slotDecoders,
	trusted,
	trustedJson,
	type ValueRole,
	type WireJson,
	type WireReadInput,
	type WireScalar,
	trustedMember,
	type WriteState,
	type WriteValueEvent,
	wireHeader,
	writeOpening
} from "#compiler/plan/client.ts"

/**
 * The bearer credential every call sends: a token, or the Effect that yields one, run once per call, so a refreshed
 * token is the next call's. Its failure is the caller's own, E, and fails the call before anything is sent.
 */
export type Token<E> = Redacted.Redacted | Effect.Effect<Redacted.Redacted, E>

/**
 * What a call presents: no credential, where its role reads no token's context or its client holds no token; or a
 * bearer, its token `T` (a Token<E> as the client holds it, its Redacted once the call takes it).
 */
export type Credential<T> =
	| { readonly kind: "anonymous" }
	| { readonly kind: "bearer"; readonly token: T }

/** The credential of a call that presents none. */
export const anonymous: Credential<never> = Object.freeze({ kind: "anonymous" })

/**
 * A served program as the client calls it: the URL it posts to, the digest of its wire form, the form, and its role's
 * witness, which its errors are decoded by.
 */
export interface ClientMember {
	readonly route: URL
	readonly digest: string
	readonly wire: MemberWire
	readonly witness: RoleWitness<WireScalar>
}

/**
 * What a call's watch yields: a value whole at one committed snapshot, a read's at `ready` and a write's at its
 * outcome, with the events that made it since the value before, the event that made it whole last.
 */
export interface Answered<V, Ev> {
	readonly value: V
	readonly events: Arr.NonEmptyReadonlyArray<Ev>
}

/**
 * What arrives of an answer, read from its frames by its events' roles (live/events.ts events): an event of its value,
 * an item or the one that makes the value whole; the error that ends it; its end; or the cut of its exchange, a
 * frame that does not read among them, with the words of where it broke.
 */
type Arrival<Ev> =
	| { readonly kind: "item"; readonly event: Ev }
	| { readonly kind: "whole"; readonly event: Ev }
	| { readonly kind: "failed"; readonly error: CallError }
	| { readonly kind: "ended" }
	| { readonly kind: "cut"; readonly message: string }

/** What the answer's consumer sees: a value, the error that fails the call, or the call's end. */
type Step<V, Ev> =
	| { readonly kind: "answered"; readonly answered: Answered<V, Ev> }
	| { readonly kind: "failed"; readonly error: CallError }
	| { readonly kind: "ended" }

/**
 * How a call of one shape reads its answer: its state before any event; the role of the event that makes its value
 * whole (live/events.ts events), a read's `ready` and a write's one item, its outcome; the fold of a batch of events;
 * the value of a state a batch made whole; the CallError a lost exchange is, a cut or an end out of place; and whether
 * its answer is settled by its first value, so that a loss after it ends the call.
 */
interface Reading<St, V, Ev> {
	readonly opening: St
	readonly whole: ValueRole
	readonly fold: (state: St, batch: ReadonlyArray<Ev>) => St
	readonly valueOf: (state: St, input: unknown) => V
	readonly lost: (message: string) => CallError
	readonly settled: boolean
}

/**
 * What a read's calls answer: a read's and a paged read's keyed list, or a key member's KeyedRow, the row held at the
 * key it was called at, or that key unheld, its values as the call's params state them (live/program.ts KeyedRow).
 */
export type ClientReadValue = KeyedList<object> | KeyedRow<object, Readonly<Record<string, unknown>>>

/** The rows of a read's ready state, which its batch made whole. */
const readyRows = (state: ReadState<object, ShapeFailure<"list">>): KeyedList<object> => {
	if (state._tag !== "ready") {
		defect("a read's batch ended at ready with no ready value")
	}
	return state.value
}

/**
 * A key member's value of its rows, called with `input`, which its wire encoded (a plain record of its params, its
 * key's values): the one row held, or the key unheld where none is. A key binds a key of its relation whole, so two
 * rows are a defect of the server's answer.
 */
const keyedRowOf = (rows: KeyedList<object>, input: unknown): ClientReadValue => {
	const ends = rows.ends
	switch (ends.kind) {
		case "empty": {
			const params = isPlainRecord(input) ? input["params"] : undefined
			return isPlainRecord(params)
				? { kind: "unheld", key: params }
				: defect("a key member's encoded input holds its params")
		}
		case "rows":
			return rows.size === 1
				? { kind: "held", row: ends.first.row }
				: defect("a key member's answer holds more than one row: its key is no key")
	}
}

/**
 * A read's reading: whole at `ready`, folded by the live fold, its value its rows as `valueOf` reads them: a key
 * member's KeyedRow (keyedRowOf), any other read's keyed list. A lost exchange ends a read with `transport`, whatever
 * value it held: a read changed nothing, and the same call may succeed; a live read is never settled.
 */
const readReading = (
	valueOf: (rows: KeyedList<object>, input: unknown) => ClientReadValue
): Reading<ReadState<object, ShapeFailure<"list">>, ClientReadValue, ListValueEvent<object>> => ({
	opening: opening(),
	whole: "ready",
	fold,
	valueOf: (state, input) => valueOf(readyRows(state), input),
	lost: (message) => callError("transport", { message }),
	settled: false
})

/** A read's value of its rows, by its wire input: a key member's KeyedRow, any other read's keyed list. */
const readValues: {
	readonly [K in WireReadInput<WireScalar>["kind"]]: (
		rows: KeyedList<object>,
		input: unknown
	) => ClientReadValue
} = {
	read: (rows) => rows,
	window: (rows) => rows,
	key: keyedRowOf
}

/**
 * A write's reading: whole at its one item, its outcome, folded by the write fold. A lost exchange before the outcome
 * is `commitUnknown`, since the client cannot see whether COMMIT was sent; one after it ends the call, whose outcome
 * came.
 */
const writeReading: Reading<WriteState<unknown>, unknown, WriteValueEvent<unknown>> = {
	opening: writeOpening(),
	whole: "item",
	fold: foldWrite,
	valueOf: (state) => {
		if (state._tag !== "ready") {
			defect("a write's batch ended at its outcome with no outcome")
		}
		return state.value
	},
	lost: (message) => callError("commitUnknown", { message }),
	settled: true
}

/** The descriptor of the event `kind` of an answer of shape `shape`: none for a kind the shape has not. */
const descriptorOf = (shape: Shape, kind: string): Option.Option<EventDescriptor> => {
	const table: { readonly [name: string]: EventDescriptor } = events[shape]
	return Option.map(
		Arr.findFirst(Rec.toEntries(table), ([name]) => name === kind),
		([, descriptor]) => descriptor
	)
}

/** The media type of an answer's body, the event stream's (WHATWG HTML, server-sent events). */
const eventStream = "text/event-stream"

/**
 * The reader of an answer's frames, at the client's boundary, each read once by the event its type names among its
 * shape's (live/events.ts events), into an arrival by the event's role: an item, the event that makes the value whole
 * (`whole`), an `error` its CallError, an `end` the end. A frame of a kind the shape has not, whose data is no JSON text
 * or no JSON object, or that holds no member its event's payload names, is the cut of the exchange, never a defect: the
 * server never writes one, so a frame that does not read is a broken exchange (a proxy's, a truncation). Each member's
 * value is the server's own, written by the member's codecs under the wire its digest names, and decoded by them
 * (live/codec.ts slotDecoders); its event is the program's, Ev, as the member's wire form says and the server wrote it:
 * the one site of that trust.
 */
const framesOf = <Ev>(
	wire: MemberWire,
	witness: RoleWitness<WireScalar>,
	whole: ValueRole
): ((frame: SseEvent) => Arrival<Ev>) => {
	const decoders = slotDecoders(wire, witness)
	const cut = (message: string): Arrival<Ev> => ({ kind: "cut", message })
	return (frame) => {
		const descriptor = descriptorOf(wire.shape, frame.type)
		if (Option.isNone(descriptor)) {
			return cut(`an answer's frame of a kind its shape has not, ${frame.type}`)
		}
		const parsed = Result.try(() => trustedJson<WireJson>(frame.data))
		const data = Result.isSuccess(parsed) ? parsed.success : undefined
		if (!isPlainRecord(data)) {
			return cut(`an answer's ${frame.type} frame whose data is no JSON object`)
		}
		const payload = Rec.toEntries(descriptor.value.payload)
		const absent = Arr.findFirst(payload, ([member]) => !Rec.has(data, member))
		if (Option.isSome(absent)) {
			return cut(`an answer's ${frame.type} frame holding no ${absent.value[0]}`)
		}
		const members = trusted<{ readonly [member: string]: WireJson }>(data)
		const role = descriptor.value.role
		switch (role) {
			case "error":
				return { kind: "failed", error: decoders.error(trustedMember(members, "error")) }
			case "end":
				return { kind: "ended" }
			case "item":
			case "ready": {
				const event: Record<string, unknown> = { _tag: frame.type }
				for (const [member, slot] of payload) {
					event[member] = decoders[slot](trustedMember(members, member))
				}
				return { kind: role === whole ? "whole" : "item", event: trusted<Ev>(event) }
			}
		}
	}
}

/**
 * The batch being read: open, with the state after the batches before it, whether a value has been whole, and its
 * events so far, held by this read of the answer alone until its value is whole and the batch is handed on; or over,
 * once the answer has ended, failed or been cut.
 */
type Batch<St, Ev> =
	| {
			readonly kind: "open"
			readonly state: St
			readonly answered: boolean
			readonly pending: Array<Ev>
	  }
	| { readonly kind: "over" }

/**
 * What a lost exchange is to an answer read by `reading` (Reading lost): its end where its first value settled it,
 * else its CallError.
 */
const lostAt = <St, V, Ev>(
	reading: Reading<St, V, Ev>,
	answered: boolean,
	message: string
): Step<V, Ev> =>
	answered && reading.settled ? { kind: "ended" } : { kind: "failed", error: reading.lost(message) }

/** The batch over: nothing more of the answer is read. */
const over = { kind: "over" } as const

/**
 * The next arrival read into the batch: an event joins it, and the event that makes the value whole folds the batch
 * into one value, once per batch, so a read of n rows copies its value once; an error ends the answer with it; an end
 * ends it where a value was whole and no event is left unfolded, and is the exchange lost otherwise, as a cut is, an
 * end before the first value among them, so every answer ends with a value, a CallError or the end after a value.
 */
const advance =
	<St, V, Ev>(reading: Reading<St, V, Ev>, input: unknown) =>
	(
		batch: Batch<St, Ev>,
		arrival: Arrival<Ev>
	): readonly [Batch<St, Ev>, ReadonlyArray<Step<V, Ev>>] => {
		if (batch.kind === "over") {
			return [batch, []]
		}
		switch (arrival.kind) {
			case "item":
				batch.pending.push(arrival.event)
				return [batch, []]
			case "whole": {
				const made = Arr.append(batch.pending, arrival.event)
				const state = reading.fold(batch.state, made)
				const answered = { value: reading.valueOf(state, input), events: made }
				return [
					{ kind: "open", state, answered: true, pending: [] },
					[{ kind: "answered", answered }]
				]
			}
			case "failed":
				return [over, [{ kind: "failed", error: arrival.error }]]
			case "ended":
				return [
					over,
					[
						batch.answered && batch.pending.length === 0
							? { kind: "ended" }
							: lostAt(reading, false, "the answer ended before its value was whole")
					]
				]
			case "cut":
				return [over, [lostAt(reading, batch.answered, arrival.message)]]
		}
	}

/**
 * Why an exchange gave no answer: the request refused, a status other than the event stream's 200, or a body of
 * another media type than the event stream's.
 */
interface Unanswered {
	readonly message: string
}

/**
 * Whether a response's Content-Type header, among its `headers`, names the event stream's media type (RFC 9110 section
 * 8.3.1): its type and subtype before any parameter, in any case; a response with none names no media type.
 */
const isEventStream = (headers: Headers.Headers): boolean => {
	const header = headers["content-type"]
	return (
		header !== undefined &&
		Str.toLowerCase(Str.trim(Arr.headNonEmpty(Str.split(header, ";")))) === eventStream
	)
}

/**
 * The frames of the member's answer to one call, its request sent with `credential` and `body`, the input's JSON, admitted
 * at the boundary only as the event stream's: a 200 whose body is text/event-stream.
 */
const exchange = (
	member: ClientMember,
	credential: Credential<Redacted.Redacted>,
	body: WireJson
): Stream.Stream<SseEvent, Unanswered, HttpClient.HttpClient> => {
	const authorization: Readonly<Record<string, string>> =
		credential.kind === "bearer"
			? { authorization: `Bearer ${Redacted.value(credential.token)}` }
			: {}
	const request = HttpClientRequest.post(member.route, {
		accept: eventStream,
		headers: { [wireHeader]: member.digest, ...authorization },
		body: HttpBody.text(jsonText(body), "application/json")
	})
	return request.pipe(
		HttpClient.execute,
		Effect.map((response) =>
			response.status === 200 && isEventStream(response.headers)
				? sseEvents(response.stream)
				: Stream.fail({
						message: `the server answered ${response.status} with a body of ${response.headers["content-type"] ?? "no media type"}, no event stream`
					})
		),
		Stream.unwrap
	)
}

/**
 * One call's answer read by its shape's reading: each value whole at a committed snapshot with the events that made
 * it, failing with the server's CallError or with the cut of its exchange as the shape reads it, and ending at `end`.
 * An input the member's wire does not encode (live/codec.ts encodeInput) is the call's `input` CallError, before any
 * request, as the server's door refuses a body its wire does not parse.
 */
const answer = <St, V, Ev>(
	member: ClientMember,
	reading: Reading<St, V, Ev>,
	credential: Credential<Redacted.Redacted>,
	input: unknown
): Stream.Stream<Answered<V, Ev>, CallError, HttpClient.HttpClient> => {
	const encoded = encodeInput(member.wire.input, input)
	if (!encoded.ok) {
		const { kind, at } = encoded.error
		return Stream.fail(
			callError("input", {
				reason: { _tag: "unparsed", kind, at },
				message: `the input does not encode as the program's input: ${kind} at ${Arr.join(
					Arr.map(at, (step) => `${step}`),
					"."
				)}`
			})
		)
	}
	const halted = (batch: Batch<St, Ev>): ReadonlyArray<Step<V, Ev>> =>
		batch.kind === "over"
			? []
			: [lostAt(reading, batch.answered, "the answer ended before its terminal event")]
	return exchange(member, credential, encoded.value).pipe(
		Stream.map(framesOf<Ev>(member.wire, member.witness, reading.whole)),
		Stream.orElseSucceed((broken): Arrival<Ev> => ({ kind: "cut", message: broken.message })),
		Stream.mapAccum(
			(): Batch<St, Ev> => ({ kind: "open", state: reading.opening, answered: false, pending: [] }),
			advance(reading, input),
			{ onHalt: halted }
		),
		Stream.takeUntil((step) => step.kind !== "answered"),
		Stream.mapEffect((step) =>
			step.kind === "failed" ? Effect.fail(step.error) : Effect.succeed(step)
		),
		Stream.filterMap((step) =>
			step.kind === "answered" ? Result.succeed(step.answered) : Result.fail(step)
		)
	)
}

/** The credential a call sends: none, the token, or what the token's Effect yields for this call. */
const taken = <E>(
	credential: Credential<Token<E>>
): Effect.Effect<Credential<Redacted.Redacted>, E> => {
	if (credential.kind === "anonymous") {
		return Effect.succeed(anonymous)
	}
	const given = credential.token
	return Effect.map(
		Redacted.isRedacted(given) ? Effect.succeed(given) : given,
		(token): Credential<Redacted.Redacted> => ({ kind: "bearer", token })
	)
}

/**
 * A served program's two operations, untyped by its program: its stream of values, and its first value, each called
 * with the arguments its input stands for (live/codec.ts calledInput): none for a program that takes no input, else its
 * one input.
 */
export interface ProgramCalls<V, Ev, E> {
	readonly watch: (
		...input: ReadonlyArray<unknown>
	) => Stream.Stream<Answered<V, Ev>, CallError | E, HttpClient.HttpClient>
	readonly once: (
		...input: ReadonlyArray<unknown>
	) => Effect.Effect<V, CallError | E, HttpClient.HttpClient>
}

/** The operations of a member read by `reading`, each call's credential taken first. */
const callsOf = <St, V, Ev, E>(
	member: ClientMember,
	reading: Reading<St, V, Ev>,
	credential: Credential<Token<E>>
): ProgramCalls<V, Ev, E> => {
	const watch = (
		input: unknown
	): Stream.Stream<Answered<V, Ev>, CallError | E, HttpClient.HttpClient> =>
		taken(credential).pipe(
			Effect.map((sent) => answer(member, reading, sent, input)),
			Stream.unwrap
		)
	return {
		watch: (...given) => watch(calledInput(member.wire.input, given)),
		once: (...given) =>
			watch(calledInput(member.wire.input, given)).pipe(
				Stream.runHead,
				Effect.flatMap((first) =>
					Option.match(first, {
						onNone: () => Effect.fail(reading.lost("the answer ended before its first value")),
						onSome: (answered) => Effect.succeed(answered.value)
					})
				)
			)
	}
}

/**
 * A member's operations with the shape its wire form reads them by: a read's, whose value is a keyed list, live or
 * answered at its call's instant alone, an answered(...) or a clocked member's, whose once alone it serves, since its
 * answer ends at its value; and a write's, whose value is its outcome.
 */
export type ShapedCalls<E> =
	| {
			readonly shape: "list"
			readonly calls: ProgramCalls<ClientReadValue, ListValueEvent<object>, E>
	  }
	| {
			readonly shape: "answeredList"
			readonly calls: Pick<ProgramCalls<ClientReadValue, ListValueEvent<object>, E>, "once">
	  }
	| { readonly shape: "write"; readonly calls: ProgramCalls<unknown, WriteValueEvent<unknown>, E> }

/**
 * A member's operations by its wire form's shape: a read's through the live fold, an answered one's once alone through
 * the same fold, a write's through the write fold, each chosen once, here, where the member's shape is read.
 */
export const memberCalls = <E>(
	member: ClientMember,
	credential: Credential<Token<E>>
): ShapedCalls<E> => {
	const wire = member.wire
	switch (wire.shape) {
		case "list":
			return {
				shape: "list",
				calls: callsOf(member, readReading(readValues[wire.input.kind]), credential)
			}
		case "answeredList":
			return {
				shape: "answeredList",
				calls: { once: callsOf(member, readReading(readValues[wire.input.kind]), credential).once }
			}
		case "write":
			return { shape: "write", calls: callsOf(member, writeReading, credential) }
	}
}
