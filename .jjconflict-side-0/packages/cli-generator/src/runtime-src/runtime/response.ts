import { regex } from "arkregex"
import { Array as Arr, Effect, Option, Predicate, Record as Rec, String as Str } from "effect"
import type { HttpClientError, HttpClientResponse } from "effect/http"
import { Headers, UrlParams } from "effect/http"
import { ApiResponseError, TransportError, uncapped } from "#domain/errors.ts"
import type { RequestId, ResponseMediaType, RetryCap } from "#domain/errors.ts"
import type { ScrubEntry } from "#runtime/redact.ts"
import { scrubAround } from "#runtime/redact.ts"
import { mediaEssence } from "#runtime/sequential.ts"

/**
 * The request-id header chosen at generation: the one the operation declares, or none it declares.
 */
export type RequestIdHeader =
	| { readonly _tag: "Undeclared" }
	| { readonly _tag: "Declared"; readonly name: string }

/**
 * What the matcher needs of one operation: its display name, its declared response keys (an
 * explicit code, a range such as `2XX`, or `default`, each with its media types) and the
 * request-id header chosen at generation.
 */
export interface ResponseTable {
	readonly operation: string
	readonly requestIdHeader: RequestIdHeader
	readonly responses: Readonly<Record<string, readonly string[]>>
}

const declares = (responses: ResponseTable["responses"], key: string): boolean =>
	Rec.has(responses, key)

/**
 * Explicit code, then range, then `default`, else `"undeclared"` (design 7.3).
 */
export const matchResponse = (responses: ResponseTable["responses"], status: number): string => {
	const code = String(status)
	const range = `${Math.floor(status / 100)}XX`

	if (declares(responses, code)) {
		return code
	}

	if (declares(responses, range)) {
		return range
	}

	return declares(responses, "default") ? "default" : "undeclared"
}

/**
 * A response that by definition carries no body (RFC 9110 9.3.2, 15.2, 15.3.5, 15.4.5): the answer
 * to a HEAD, any 1xx, a 204 or a 304. Its `Content-Length` describes another representation and is
 * not enforced; nothing is read.
 */
export const isBodiless = (response: HttpClientResponse.HttpClientResponse): boolean =>
	response.request.method === "HEAD" ||
	(response.status >= 100 && response.status < 200) ||
	response.status === 204 ||
	response.status === 304

const isSuccess = (status: number): boolean => status >= 200 && status < 300

const mediaTypeOf = (response: HttpClientResponse.HttpClientResponse): ResponseMediaType =>
	Option.match(Headers.get(response.headers, "content-type"), {
		onNone: (): ResponseMediaType => ({ _tag: "Unstated" }),
		onSome: (header) => ({ _tag: "Stated", essence: mediaEssence(header) })
	})

/**
 * The characters a request id loses: every control character (so LF and TAB too, which `sanitize`
 * in `output.ts` keeps), format characters, U+2028, U+2029 and lone surrogates. Its bytes are
 * pinned by `request-id.test.ts`; it is not `sanitize`'s class.
 */
const requestIdUnsafeText: Readonly<RegExp> = regex("[\\p{Cc}\\p{Cf}\\p{Cs}\\u2028\\u2029]", "gu")

/**
 * The declared request-id header, whole, the run's recorded values scrubbed, sanitized and scrubbed again (design 7.1,
 * audit S2). `scrubbed` is the full recorded list, credentials and secret-file values alike (design 9 I4; audit F2).
 */
const requestIdOf = (
	table: ResponseTable,
	response: HttpClientResponse.HttpClientResponse,
	scrubbed: readonly ScrubEntry[]
): RequestId => {
	const header =
		table.requestIdHeader._tag === "Declared"
			? Headers.get(response.headers, table.requestIdHeader.name)
			: Option.none()

	return Option.match(header, {
		onNone: (): RequestId => ({ _tag: "Unidentified" }),
		onSome: (value) => ({
			_tag: "Identified",
			id: scrubAround(value, scrubbed, Str.replaceAll(requestIdUnsafeText, ""))
		})
	})
}

const locationNote = (response: HttpClientResponse.HttpClientResponse): string => {
	const location = Option.getOrUndefined(Headers.get(response.headers, "location"))

	return location === undefined ? "" : `Location: ${UrlParams.redactUrl(location)}`
}

/**
 * Build the error for a final non-2xx response. `Location` is redacted with the redacted-name list
 * of the running fiber (`UrlParams.CurrentRedactedNames`, which the runtime extends with every spec
 * `apiKey` name); outside a fiber only Effect's defaults apply. The body is read and scrubbed
 * elsewhere (RT-6), so the caller passes it in. A 3xx with no body carries its redacted
 * `Location` there instead. `scrubbed`, the run's full recorded list, is scrubbed from the request
 * id; it is required so a caller cannot silently skip the scrub.
 * `cap` is the server's `Retry-After` delay when retrying stopped at the cap (design D-AD7, 7.1; m3
 * P14), which is `ApiResponseError.retryCap`.
 */
export const toApiResponseError = (
	table: ResponseTable,
	response: HttpClientResponse.HttpClientResponse,
	body: string,
	scrubbed: readonly ScrubEntry[],
	cap: RetryCap
): ApiResponseError => {
	const redirect = response.status >= 300 && response.status < 400 ? locationNote(response) : ""

	return new ApiResponseError({
		body: body === "" ? redirect : body,
		matched: matchResponse(table.responses, response.status),
		mediaType: mediaTypeOf(response),
		operation: table.operation,
		requestId: requestIdOf(table, response, scrubbed),
		retryCap: cap,
		status: response.status
	})
}

/**
 * A 2xx response passes through whichever key matched. Any other final status fails with
 * an `ApiResponseError`, its request id scrubbed of `scrubbed`, the run's full recorded list.
 * `filterStatusOk` is never used: it would discard declared error bodies.
 */
export const classify = (
	table: ResponseTable,
	response: HttpClientResponse.HttpClientResponse,
	scrubbed: readonly ScrubEntry[]
): Effect.Effect<HttpClientResponse.HttpClientResponse, ApiResponseError> =>
	Effect.suspend(() =>
		isSuccess(response.status)
			? Effect.succeed(response)
			: Effect.fail(toApiResponseError(table, response, "", scrubbed, uncapped))
	)

/**
 * The texts of a failure cause that identify a transport failure, each empty where the cause states
 * none. A system error's `code` is a string, a `DOMException`'s a legacy number, read as its digits.
 */
interface CauseLink {
	readonly cause: unknown
	readonly code: string
	readonly message: string
	readonly name: string
}

const isText = (field: unknown): field is string | undefined =>
	Predicate.isUndefined(field) || Predicate.isString(field)

const isCode = (field: unknown): field is string | number | undefined =>
	isText(field) || (Predicate.isNumber(field) && Number.isFinite(field))

/**
 * A failure cause read as a link: an object, not an array, whose `code` is text or a finite number
 * and whose `message` and `name` are text, each where it has one. A field may be its own or
 * inherited, as an `Error`'s `name` is. None for any other value.
 */
const causeLinkOf = (value: unknown): Option.Option<CauseLink> => {
	if (!Predicate.isObject(value)) {
		return Option.none()
	}

	const { cause, code, message, name } = value

	return isCode(code) && isText(message) && isText(name)
		? Option.some({ cause, code: String(code ?? ""), message: message ?? "", name: name ?? "" })
		: Option.none()
}

/**
 * The cause, its own `cause`, and so on, each value once. Each link is read on its own, and a value met again ends
 * the chain, so a cyclic chain terminates without recursion.
 */
const causeChain = (cause: unknown): readonly CauseLink[] => {
	const chain: CauseLink[] = []
	const seen = new Set<unknown>()
	let current = cause

	while (current !== undefined && !seen.has(current)) {
		seen.add(current)
		const link = Option.getOrUndefined(causeLinkOf(current))

		if (link === undefined) {
			break
		}

		chain.push(link)
		current = link.cause
	}

	return chain
}

const dnsCodes: ReadonlySet<string> = new Set(["EAI_AGAIN", "EAI_NODATA", "ENOTFOUND"])

const tlsCodes: ReadonlySet<string> = new Set([
	"CERT_HAS_EXPIRED",
	"DEPTH_ZERO_SELF_SIGNED_CERT",
	"SELF_SIGNED_CERT_IN_CHAIN",
	"UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
	"UNABLE_TO_VERIFY_LEAF_SIGNATURE"
])

const tlsMessage: Readonly<RegExp> = regex.as("certificate|\\bssl\\b|\\btls\\b", "iu")

const tlsCode: Readonly<RegExp> = regex("^ERR_(?:SSL|TLS)", "u")

const dnsMessage: Readonly<RegExp> = regex.as("getaddrinfo|\\bdns\\b", "iu")

const isTimeout = (link: CauseLink): boolean => link.name === "TimeoutError"

const isAbort = (link: CauseLink): boolean => link.name === "AbortError"

const isTls = (link: CauseLink): boolean =>
	tlsCodes.has(link.code) || tlsCode.test(link.code) || tlsMessage.test(link.message)

const isDns = (link: CauseLink): boolean => dnsCodes.has(link.code) || dnsMessage.test(link.message)

type TransportReason = TransportError["reason"]

const classified: readonly (readonly [TransportReason, (link: CauseLink) => boolean])[] = [
	["timeout", isTimeout],
	["aborted", isAbort],
	["tls", isTls],
	["dns", isDns]
]

/**
 * Effect's `TransportError` carries only an opaque cause, so the reason is read from the
 * cause chain, strongest signal first. Anything unrecognized is a connect failure.
 */
const transportReason = (cause: unknown): TransportReason => {
	const chain = causeChain(cause)

	return Option.match(
		Arr.findFirst(classified, ([, matches]) => Arr.some(chain, matches)),
		{ onNone: (): TransportReason => "connect", onSome: ([reason]) => reason }
	)
}

/**
 * `HttpClientError` with a transport reason becomes `TransportError` (exit 4) with the URL
 * redacted by the current redacted-name lists. Every other reason cannot arise on the raw
 * output path (`InvalidUrlError` is validated earlier, no status filter, no decoding), so it
 * is a defect (exit 70).
 */
export const mapClientError = (
	error: HttpClientError.HttpClientError
): Effect.Effect<never, TransportError> => {
	const { reason } = error

	return Effect.suspend(() =>
		reason._tag === "TransportError"
			? Effect.fail(
					new TransportError({
						reason: transportReason(reason.cause ?? reason.description),
						url: UrlParams.redactUrl(reason.request.url)
					})
				)
			: Effect.die(error)
	)
}
