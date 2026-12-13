import { regex } from "arkregex"
import { Array as Arr, Effect, Option, Stream, String as Str } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"
import {
	canonical,
	isArray,
	isObject,
	type Json,
	jsonArray,
	jsonObject,
	parseJson
} from "#oracle/json.ts"
import { type Hosted, httpFor } from "#oracle/serve.ts"
import type { Route, StreamEnd } from "#oracle/workload/routes.ts"

/**
 * One call of a workload, the same request for both sides: the route, the claims it carries (each test host reads them
 * from `x-oracle-claims`, the reference's agent presenting them to v1 as the call's bearer token), and its body.
 */
export interface Call {
	readonly route: Route
	readonly claims: Json
	readonly body: Json
}

/** One event of an answer's event stream: its name and its data's text. */
interface Event {
	readonly event: string
	readonly data: string
}

/**
 * An answer as the oracle compares it: its status, its content type, and its events in order, each event's data
 * canonical where it is JSON and every timestamp in it written `<timestamp>`, heartbeats (comments) dropped.
 */
export interface Answer {
	readonly status: number
	readonly contentType: string
	readonly events: ReadonlyArray<string>
	/** Every timestamp the answer held, in order, which a side's answers must hold in nondecreasing order. */
	readonly timestamps: ReadonlyArray<string>
}

/** Events of an SSE text (the WHATWG event stream format): each block's `event:` and joined `data:` lines. */
export const eventsOf = (text: string): ReadonlyArray<Event> => {
	const out: Array<Event> = []
	for (const block of Str.split(Str.replaceAll("\r\n", "\n")(text), "\n\n")) {
		let event = "message"
		const data: Array<string> = []
		for (const line of Str.split(block, "\n")) {
			if (Str.startsWith("event:")(line)) {
				event = Str.trim(Str.slice(6)(line))
			} else if (Str.startsWith("data:")(line)) {
				const value = Str.slice(5)(line)
				data.push(Str.startsWith(" ")(value) ? Str.slice(1)(value) : value)
			}
		}
		if (data.length > 0) {
			out.push({ event, data: Arr.join(data, "\n") })
		}
	}
	return out
}

/** An RFC 3339 timestamp, as both sides' JSON encodings write a database-stamped time. */
const timestampPattern = regex(
	"^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?(Z|[+-]\\d{2}:\\d{2})$"
)

/** A JSON value with every timestamp written `<timestamp>`, and the timestamps it held, in order. */
const stamped = (value: Json, timestamps: Array<string>): Json => {
	if (typeof value === "string") {
		if (timestampPattern.test(value)) {
			timestamps.push(value)
			return "<timestamp>"
		}
		return value
	}
	if (isArray(value)) {
		return jsonArray(Arr.map(value.items, (item) => stamped(item, timestamps)))
	}
	if (isObject(value)) {
		return jsonObject(
			Arr.map([...value.members], ([key, item]) => [key, stamped(item, timestamps)] as const)
		)
	}
	return value
}

/**
 * One HTTP request a check sends both sides alike, at a base it names: its path, its headers and its body's text.
 */
export interface Request {
	/** The event after which the oracle stops reading an event stream, beside `end` and `error`, which always end it. */
	readonly ends: StreamEnd
	readonly base: string
	readonly path: string
	readonly headers: Readonly<Record<string, string>>
	readonly body: string
}

/**
 * Sends one request and reads its answer: its status, its content type, and, for an event stream, its events line by
 * line to its end (the blank line that closes an `end` or `error` event, or the stream's close, so a host that keeps
 * the stream open after its last event is read whole and an event split across chunks is read whole); any other body
 * is one event, `body`, its JSON canonical. Every timestamp in a JSON value is written `<timestamp>` and counted.
 */
export const exchange = Effect.fn("exchange")(function* (sent: Request) {
	const client = yield* HttpClient.HttpClient
	const request = HttpClientRequest.post(`${sent.base}${sent.path}`).pipe(
		HttpClientRequest.setHeaders(sent.headers),
		HttpClientRequest.bodyText(sent.body, "application/json")
	)
	const response = yield* client.execute(request)
	const contentType = Option.getOrElse(
		Option.fromNullishOr(response.headers["content-type"]),
		() => "-"
	)
	const timestamps: Array<string> = []
	const canonicalOf = (text: string): string => {
		const parsed = parseJson(text)
		return Option.isSome(parsed) ? canonical(stamped(parsed.value, timestamps)) : text
	}
	if (!Str.startsWith("text/event-stream")(contentType)) {
		const body = yield* response.text
		const answer: Answer = {
			status: response.status,
			contentType,
			events: [`body ${canonicalOf(body)}`],
			timestamps
		}
		return answer
	}
	let terminal = false
	const lines = yield* response.stream.pipe(
		Stream.decodeText,
		Stream.splitLines,
		Stream.takeUntil((line) => {
			if (Str.startsWith("event:")(line)) {
				const name = Str.trim(Str.slice(6)(line))
				terminal = name === "end" || name === "error" || name === sent.ends
			}
			return line === "" && terminal
		}),
		Stream.runCollect
	)
	const text = `${Arr.join(lines, "\n")}\n`
	const events = Arr.map(eventsOf(text), (event) => `${event.event} ${canonicalOf(event.data)}`)
	const answer: Answer = { status: response.status, contentType, events, timestamps }
	return answer
})

/** Makes one call of a workload on a side's test host, at the base serving its route's login. */
export const send = (hosted: Hosted, call: Call) =>
	exchange({
		ends: call.route.ends,
		base: httpFor(hosted, call.route.path),
		path: call.route.path,
		headers: {
			"content-type": "application/json",
			accept: "text/event-stream",
			"grizzle-wire": call.route.wire,
			"x-oracle-claims": canonical(call.claims)
		},
		body: canonical(call.body)
	})
