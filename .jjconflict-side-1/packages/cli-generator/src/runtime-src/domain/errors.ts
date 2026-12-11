import { Array as Arr, Data, Runtime } from "effect"
import { CliError } from "effect/cli"

/**
 * What a usage error refuses: the value one flag or setting gives (`Flag`, its name as the message names it), or the
 * request the inputs build together, an argument or the body read whole (`Request`).
 */
export type UsageSubject =
	| { readonly _tag: "Flag"; readonly flag: string }
	| { readonly _tag: "Request" }

/** A usage error refusing the value `flag` gives. */
export const flagSubject = (flag: string): UsageSubject => ({ _tag: "Flag", flag })

/** A usage error refusing the request the inputs build together. */
export const requestSubject: UsageSubject = { _tag: "Request" }

/**
 * Flag or `--body` validation, mutually exclusive inputs, a refused header or cookie value,
 * binary output to a terminal.
 */
export class UsageError extends Data.TaggedError("UsageError")<{
	readonly message: string
	readonly subject: UsageSubject
}> {
	override readonly [Runtime.errorExitCode] = 2

	override get [CliError.userMessage](): string {
		return this.message
	}
}

/**
 * No security alternative of the operation is satisfiable.
 */
export class CredentialMissing extends Data.TaggedError("CredentialMissing")<{
	readonly alternatives: ReadonlyArray<string>
	readonly operation: string
}> {
	override readonly [Runtime.errorExitCode] = 3

	override get [CliError.userMessage](): string {
		return `${this.operation} needs a credential: ${Arr.join(this.alternatives, " or ")}`
	}
}

/**
 * The media type a response states: its `Content-Type` essence, or none it sends.
 */
export type ResponseMediaType =
	| { readonly _tag: "Unstated" }
	| { readonly _tag: "Stated"; readonly essence: string }

/**
 * A response's request id: the value of the declared request-id header, or none, where the operation declares no such
 * header or the response does not send it.
 */
export type RequestId =
	| { readonly _tag: "Unidentified" }
	| { readonly _tag: "Identified"; readonly id: string }

/**
 * What the run recorded of a `Retry-After` cap (design D-AD7): retrying never stopped at it, or stopped at the
 * server's delay, in whole seconds rounded up.
 */
export type RetryCap =
	| Readonly<{ _tag: "Uncapped" }>
	| Readonly<{ _tag: "Capped"; seconds: number }>

/** No retry stopped at the cap. */
export const uncapped: RetryCap = { _tag: "Uncapped" }

/**
 * The final status was not 2xx. Exits 3 for 401 and 403, otherwise 1. `matched` is the OpenAPI response key the status
 * matched (a status code 100-599, a range 1XX-5XX, or `default`), or `undeclared`; `body` is the response body, read
 * whole and scrubbed of the run's recorded values; `requestId` is the declared request-id header's value, scrubbed and
 * sanitized; `retryCap` is the server's `Retry-After` delay where retrying stopped at the cap.
 */
export class ApiResponseError extends Data.TaggedError("ApiResponseError")<{
	readonly body: string
	readonly matched: string
	readonly mediaType: ResponseMediaType
	readonly operation: string
	readonly requestId: RequestId
	readonly retryCap: RetryCap
	readonly status: number
}> {
	override get [Runtime.errorExitCode](): number {
		return this.status === 401 || this.status === 403 ? 3 : 1
	}

	override get [CliError.userMessage](): string {
		return `${this.operation} returned ${this.status} (matched ${this.matched})`
	}
}

/**
 * What a failure event's data is as JSON: text its contract reads as text, or that is no JSON text, or one compact
 * JSON text, which `--error-format json` prints as a JSON value.
 */
export type EventJson =
	| { readonly _tag: "NotJson" }
	| { readonly _tag: "Json"; readonly text: string }

/** Event data that is no JSON value to print. */
export const notJson: EventJson = { _tag: "NotJson" }

/** Event data as one compact JSON text. */
export const eventJson = (text: string): EventJson => ({ _tag: "Json", text })

/**
 * A 2xx event stream ended at an event its contract names a failure, after printing it: exit 1, the API-error exit.
 * `data` is the event's data, scrubbed and sanitized as an error body is; `dataJson` is the same data as one compact JSON
 * text, scrubbed, when the event's contract says its data is JSON and it still is one; `retrySafe` is the event's own
 * word that the request took no effect, so running the command again is safe.
 */
export class StreamEventError extends Data.TaggedError("StreamEventError")<{
	readonly data: string
	readonly dataJson: EventJson
	readonly event: string
	readonly itemIndex: number
	readonly operation: string
	readonly retrySafe: boolean
}> {
	override readonly [Runtime.errorExitCode] = 1

	override get [CliError.userMessage](): string {
		return `${this.operation} sent the failure event ${this.event} at item ${this.itemIndex}`
	}
}

/**
 * A connect, DNS, TLS, timeout or abort failure. The URL arrives already redacted.
 */
export class TransportError extends Data.TaggedError("TransportError")<{
	readonly reason: "connect" | "dns" | "tls" | "timeout" | "aborted"
	readonly url: string
}> {
	override readonly [Runtime.errorExitCode] = 4

	override get [CliError.userMessage](): string {
		return `request to ${this.url} failed: ${this.reason}`
	}
}

/**
 * The runtime redirect loop refused a hop. Origins only, never a full `Location`.
 */
export class RedirectRefused extends Data.TaggedError("RedirectRefused")<{
	readonly from: string
	readonly reason:
		| "crossOriginBody"
		| "downgrade"
		| "loop"
		| "scheme"
		| "userinfo"
		| "unreplayableBody"
	readonly to: string
}> {
	override readonly [Runtime.errorExitCode] = 4

	override get [CliError.userMessage](): string {
		return `redirect from ${this.from} to ${this.to} refused: ${this.reason}`
	}
}

/**
 * Where a response stream failed: at the item of the zero-based `index` its decoder was reading, or in the stream
 * itself, its bytes read whole or its body gone idle, at no item.
 */
export type StreamItem =
	| { readonly _tag: "AtItem"; readonly index: number }
	| { readonly _tag: "WholeStream" }

/** A failure at the item of the zero-based `index`. */
export const atItem = (index: number): StreamItem => ({ _tag: "AtItem", index })

/** A failure of the stream itself, at no item. */
export const wholeStream: StreamItem = { _tag: "WholeStream" }

/**
 * Sequential decoding failed, a response body stream went idle, a record's or an event field's bytes are no UTF-8
 * (`invalidText`), or an event stream sent an event its contract does not admit (`unexpectedEvent`) or data its event's
 * schema refuses (`invalidData`).
 */
export class ResponseStreamError extends Data.TaggedError("ResponseStreamError")<{
	readonly item: StreamItem
	readonly reason:
		| "truncated"
		| "recordTooLarge"
		| "invalidFraming"
		| "idleTimeout"
		| "invalidText"
		| "unexpectedEvent"
		| "invalidData"
}> {
	override readonly [Runtime.errorExitCode] = 5

	override get [CliError.userMessage](): string {
		return this.item._tag === "WholeStream"
			? `response stream failed: ${this.reason}`
			: `response stream failed at item ${this.item.index}: ${this.reason}`
	}
}

/**
 * `--output` found an existing path or could not write.
 */
export class OutputError extends Data.TaggedError("OutputError")<{
	readonly path: string
	readonly reason: "exists" | "write"
}> {
	override readonly [Runtime.errorExitCode] = 5

	override get [CliError.userMessage](): string {
		return `cannot write ${this.path}: ${this.reason}`
	}
}
