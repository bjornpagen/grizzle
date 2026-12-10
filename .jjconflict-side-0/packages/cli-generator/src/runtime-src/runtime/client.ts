import { regex } from "arkregex"
import type { Cause, Stdio } from "effect"
import {
	Array as Arr,
	Clock,
	Config,
	Context,
	Duration,
	Effect,
	Exit,
	HashSet,
	Inspectable,
	Option,
	Pipeable,
	Pull,
	Record,
	Redacted,
	Ref,
	Result,
	Schedule,
	Scope,
	Stream,
	String as Str
} from "effect"
import { Flag, GlobalFlag } from "effect/cli"
import {
	Headers,
	HttpBody,
	HttpClient,
	HttpClientError,
	HttpClientRequest,
	HttpClientResponse,
	HttpIncomingMessage,
	Url,
	UrlParams
} from "effect/http"
import { flagSubject, RedirectRefused, UsageError } from "#domain/errors.ts"
import type { TransportError } from "#domain/errors.ts"
import type { RetryCap } from "#domain/errors.ts"
import {
	credentialHeaders,
	credentialLikeResponseName,
	isLoopbackHost,
	shownRedactedValue
} from "#runtime/auth.ts"
import { Servers } from "#runtime/base-url.ts"
import { asCliError, printStderr } from "#runtime/input.ts"
import { queryWireForm, redactedPlaceholder } from "#runtime/redact.ts"
import { mapClientError } from "#runtime/response.ts"

/**
 * The base of the jittered exponential wait before a retry when the server names none (runtime/client.ts backoff,
 * design D-AD7): the first retry waits about this long, each later one about twice the one before.
 *
 * @limitKind provisional
 * @owner the generated CLI's retry policy (runtime/client.ts, backoff)
 * @unit milliseconds
 * @scope the base of the jittered exponential wait before each retry one run of a generated CLI makes under --retries,
 *   when the response names no Retry-After
 * @guards with no wait between attempts, --retries resends at once into a server that has just failed, refused or
 *   throttled the request, so a run spends its retries in milliseconds and each lands on the same outage
 * @measure against the corpus APIs' published retry guidance (Stripe's, GitHub's, OpenAI's and Cloudflare's documented
 *   backoff for 429 and 5xx) and the SDKs that follow it, take the base most of them state and cite it as published;
 *   failing a common one, time how long the 503s and 429s of a few real APIs take to clear and keep the base under
 *   which the first retry mostly succeeds
 * @origin design D-AD7 (docs/project.md), written with no evidence
 * @recorded 2026-11-16
 */
export const retryBackoffMillis = 500

/**
 * ASCII digits, one or more, and nothing else.
 */
const asciiDigits = regex("^\\d+$", "u")

/**
 * A whole number the operator typed: ASCII digits only, read as a safe integer, else
 * `NoSuchElementError`. Each caller adds its own bounds and maps a failure to its own `UsageError`,
 * which never carries the text.
 */
export const decodeWholeNumber = (text: string): Effect.Effect<number, Cause.NoSuchElementError> =>
	Effect.fromOption(
		asciiDigits.test(text)
			? Option.liftPredicate(Number(text), Number.isSafeInteger)
			: Option.none()
	)

const invalidTimeout = (): UsageError =>
	new UsageError({
		subject: flagSubject("--timeout"),
		message: "--timeout must be a whole number of seconds, 0 or more"
	})

/**
 * Whole seconds, 0 or more. The failure names `--timeout` only, never the value.
 */
const parseTimeout = (raw: string): Effect.Effect<number, UsageError> =>
	decodeWholeNumber(raw).pipe(Effect.mapError(invalidTimeout))

/**
 * `--timeout <seconds>` bounds each attempt's wait for response headers; 0 disables it (design
 * D-AD7). The flag holds only the operator's value; `effectiveTimeoutSeconds` reads the
 * environment after it, because the env name needs the prefix the root supplies.
 */
export const timeoutSetting = GlobalFlag.Setting("timeout")({
	flag: Flag.String("timeout").pipe(
		Flag.withMetavar("seconds"),
		Flag.withDescription("Seconds to wait for response headers on each attempt; 0 waits forever"),
		Flag.mapEffect((raw) => parseTimeout(raw).pipe(Effect.mapError(asCliError))),
		Flag.optional
	)
})

/**
 * The operator's `--timeout`, if the root registers the setting and the flag was given.
 */
const flagTimeout = timeoutSetting.pipe(Effect.serviceOption, Effect.map(Option.flatten))

/**
 * The effective `--timeout` in seconds: the flag, then `<envPrefix>_TIMEOUT` read by that explicit
 * name (as `base-url.ts` reads `<PREFIX>_BASE_URL`). The timeout is the operator's, a fact of their
 * network path: with neither, no author default or built-in number stands in, and the attempt is
 * untimed (0). An unprefixed `TIMEOUT` is never read. A root that registers no `timeoutSetting` has
 * no flag value.
 */
export const effectiveTimeoutSeconds = (envPrefix: string): Effect.Effect<number, UsageError> =>
	Effect.gen(function* resolveTimeout() {
		const flag = yield* flagTimeout
		if (Option.isSome(flag)) {
			return flag.value
		}

		const env = yield* Config.option(Config.String(`${envPrefix}_TIMEOUT`)).pipe(
			Effect.mapError(invalidTimeout)
		)

		return Option.isSome(env) ? yield* parseTimeout(env.value) : 0
	})

/**
 * The effective `--timeout` for a request. The prefix is the one the root supplies with the servers
 * table; without that layer there is no env name to read, so only the flag applies, and without it
 * the attempt is untimed.
 */
const requestTimeoutSeconds: Effect.Effect<number, UsageError> = Effect.serviceOption(Servers).pipe(
	Effect.flatMap(
		Option.match({
			onNone: () => flagTimeout.pipe(Effect.map(Option.getOrElse(() => 0))),
			onSome: ({ envPrefix }) => effectiveTimeoutSeconds(envPrefix)
		})
	)
)

/**
 * The per-hop attach step: `Auth.attach` with the run's table and attachment. It strips every
 * managed credential and re-attaches only for a bound origin.
 */
export type Attach = (
	request: HttpClientRequest.HttpClientRequest
) => Effect.Effect<HttpClientRequest.HttpClientRequest, UsageError>

/**
 * The clients a hop is sent through, by the way it travels: `environment` routes it from the
 * platform's proxy variables, and `direct` sends it straight to the host, which every loopback hop
 * takes (design 6.5 Loopback hosts). `bin.ts` builds each over its own platform connection pool.
 */
export type PathClients = Readonly<{
	direct: HttpClient.HttpClient
	environment: HttpClient.HttpClient
}>

/**
 * Every client this run's hops are sent through: `plain` presents no client certificate, and, for a package with a
 * `mutualTLS` scheme whose files this run configured (`Certified`), `certified` presents its certificate (design 6.5
 * `mutualTLS` row). No client presents a certificate to every host (I3): a hop takes `certified` only when its
 * decision says so.
 */
export type Clients =
	| Readonly<{ _tag: "Plain"; plain: PathClients }>
	| Readonly<{ _tag: "Certified"; certified: PathClients; plain: PathClients }>

/** A run's clients that present no certificate. */
export const plainClients = (plain: PathClients): Clients => ({ _tag: "Plain", plain })

/** A run's clients, `certified` presenting its configured client certificate. */
export const certifiedClients = (certified: PathClients, plain: PathClients): Clients => ({
	_tag: "Certified",
	certified,
	plain
})

/** The clients of this run, built by `bin.ts`. */
export class Transport extends Context.Service<Transport, Clients>()(
	"@bjornpagen/grizzle-cli-generator/runtime-src/runtime/client/Transport"
) {}

/**
 * The per-hop client-certificate decision (design 6.5 `mutualTLS` row and Origin binding): whether
 * the hop to `url` presents the certificate. `send` binds it to the operation's bound origins.
 */
export type CertificateDecision = (url: string) => boolean

/**
 * The client one hop is sent through. Both decisions read the hop's own URL and are made on every
 * hop, never cached: a loopback hop goes direct, and a hop the certificate decision binds goes
 * through the certified clients when this run has them. A URL that does not parse goes through
 * the plain environment client, which refuses it.
 */
const clientFor =
	(transport: Transport["Service"], certificate: CertificateDecision) =>
	(request: HttpClientRequest.HttpClientRequest): HttpClient.HttpClient => {
		const url = Url.make(request.url, request.urlParams, Option.getOrUndefined(request.hash))
		if (Result.isFailure(url)) {
			return transport.plain.environment
		}

		const clients =
			transport._tag === "Certified" && certificate(url.success.href)
				? transport.certified
				: transport.plain

		return isLoopbackHost(url.success.hostname) ? clients.direct : clients.environment
	}

/**
 * The statuses the loop follows. Any other 3xx, and a 3xx without a usable `Location`, is the
 * final response.
 */
const redirectStatuses: ReadonlySet<number> = new Set([301, 302, 303, 307, 308])

/**
 * A body the next hop cannot send again: a chunked stream with no known length. Stdin is one
 * (and so is a streamed multipart body); `HttpBody.file` carries its length and re-opens the file,
 * and in-memory bodies re-send their bytes.
 */
const isOneShot = (body: HttpBody.HttpBody): boolean =>
	body._tag === "Stream" && body.contentLength === undefined

/**
 * A 301 or 302 `POST` and a 303 of anything but `GET` or `HEAD` continue as a body-less `GET`.
 */
const becomesGet = (status: number, method: string): boolean =>
	((status === 301 || status === 302) && method === "POST") ||
	(status === 303 && method !== "GET" && method !== "HEAD")

const asGet = (request: HttpClientRequest.HttpClientRequest): HttpClientRequest.HttpClientRequest =>
	request.pipe(
		HttpClientRequest.setMethod("GET"),
		HttpClientRequest.setBody(HttpBody.empty),
		HttpClientRequest.removeHeader("content-encoding"),
		HttpClientRequest.removeHeader("content-language"),
		HttpClientRequest.removeHeader("content-location")
	)

/**
 * A request the redirect loop has sent, as the chain named it before the attach step: its method
 * and its URL without the fragment, which is never sent.
 */
type Sent = Readonly<{ method: string; url: string }>

/**
 * A followed redirect: the next hop's request, and every request the chain has sent before it.
 */
type Followed = Readonly<{
	request: HttpClientRequest.HttpClientRequest
	earlier: HashSet.HashSet<Sent>
}>

/**
 * The next hop, or `None` when the response is final. `request` is the hop as it was before the
 * attach step, so the next hop starts from the caller's headers and never inherits an attached
 * credential; `earlier` is every request the chain sent before it. Every refusal is decided here,
 * before the next hop is sent. An origin change drops every `Auth.credentialHeaders` name;
 * `Auth.attach` re-adds managed credentials for bound origins only. A next hop with the method and
 * URL of a request the chain already sent is a loop: the same request again, refused with `loop`.
 * A revisit under another method or at another origin is a different request and is followed; a
 * chain of ever-new URLs ends only at the attempt's `--timeout`.
 */
const nextHop = (
	request: HttpClientRequest.HttpClientRequest,
	response: HttpClientResponse.HttpClientResponse,
	earlier: HashSet.HashSet<Sent>
): Effect.Effect<Option.Option<Followed>, RedirectRefused> => {
	const location = Headers.get(response.headers, "location")
	const current = Url.make(request.url, request.urlParams, Option.getOrUndefined(request.hash))
	if (
		!redirectStatuses.has(response.status) ||
		Option.isNone(location) ||
		Result.isFailure(current)
	) {
		return Effect.succeedNone
	}

	const resolved = Url.fromString(location.value, current.success.href)
	if (Result.isFailure(resolved)) {
		return Effect.succeedNone
	}

	const from = current.success
	const target = resolved.success
	const refuse = (reason: RedirectRefused["reason"]) =>
		Effect.fail(new RedirectRefused({ from: from.origin, reason, to: target.origin }))
	if (target.protocol !== "http:" && target.protocol !== "https:") {
		return refuse("scheme")
	}

	if (target.username !== "" || target.password !== "") {
		return refuse("userinfo")
	}

	if (from.protocol === "https:" && target.protocol === "http:") {
		return refuse("downgrade")
	}

	const next = becomesGet(response.status, request.method) ? asGet(request) : request
	if (next.body._tag !== "Empty" && target.origin !== from.origin) {
		return refuse("crossOriginBody")
	}

	if (isOneShot(next.body)) {
		return refuse("unreplayableBody")
	}

	const url = Url.setHash(target, "").href
	const sent = HashSet.add(earlier, { method: request.method, url: Url.setHash(from, "").href })
	if (HashSet.has(sent, { method: next.method, url })) {
		return refuse("loop")
	}

	const hash = target.hash === "" ? Option.none() : Option.some(Str.slice(1)(target.hash))

	return Effect.succeedSome({
		request: HttpClientRequest.makeWith(
			next.method,
			url,
			UrlParams.empty,
			hash,
			target.origin === from.origin
				? next.headers
				: Headers.removeMany(next.headers, credentialHeaders),
			next.body
		),
		earlier: sent
	})
}

/**
 * The final hop's response. `release` closes its scope, and runs when the body ends, fails or is
 * cancelled; the scope is a child of the caller's, so a response dropped unread is aborted when
 * the caller's scope closes. `upgrade` hands the connection over, so it leaves the scope to the
 * caller's.
 */
class OwnedResponse extends Pipeable.Class implements HttpClientResponse.HttpClientResponse {
	readonly [HttpClientResponse.TypeId] = HttpClientResponse.TypeId
	readonly [HttpIncomingMessage.TypeId] = HttpIncomingMessage.TypeId
	readonly #original: HttpClientResponse.HttpClientResponse
	readonly #release: Effect.Effect<void>

	constructor(original: HttpClientResponse.HttpClientResponse, release: Effect.Effect<void>) {
		super()
		this.#original = original
		this.#release = release
	}

	get request() {
		return this.#original.request
	}

	get url() {
		return this.#original.url
	}

	get status() {
		return this.#original.status
	}

	get headers() {
		return this.#original.headers
	}

	get cookies() {
		return this.#original.cookies
	}

	get remoteAddress() {
		return this.#original.remoteAddress
	}

	get arrayBuffer() {
		return Effect.ensuring(this.#original.arrayBuffer, this.#release)
	}

	get formData() {
		return Effect.ensuring(this.#original.formData, this.#release)
	}

	get json() {
		return Effect.ensuring(this.#original.json, this.#release)
	}

	get text() {
		return Effect.ensuring(this.#original.text, this.#release)
	}

	get urlParamsBody() {
		return Effect.ensuring(this.#original.urlParamsBody, this.#release)
	}

	get stream() {
		return Stream.ensuring(this.#original.stream, this.#release)
	}

	get upgrade() {
		return this.#original.upgrade
	}

	toJSON() {
		return this.#original.toJSON()
	}

	override toString() {
		return this.#original.toString()
	}

	[Inspectable.NodeInspectSymbol]() {
		return this.#original[Inspectable.NodeInspectSymbol]()
	}
}

export const querySeparator = (url: string): string => {
	if (Str.endsWith("?")(url) || Str.endsWith("&")(url)) {
		return ""
	}

	return Str.includes("?")(url) ? "&" : "?"
}

/**
 * Fold `urlParams` into the request target. Effect builds the final URL with
 * `URLSearchParams.append`, which re-serializes the whole query and rewrites the serialized
 * `%20` as `+`. The target keeps its query bytes exactly as `Serialize` produced them; a param
 * added after serialization (an `apiKey` query credential) is appended in its `queryWireForm`,
 * the bytes redaction scrubs.
 */
const foldUrlParams = (
	request: HttpClientRequest.HttpClientRequest
): HttpClientRequest.HttpClientRequest => {
	const pairs = Arr.map(
		request.urlParams.params,
		([name, value]) =>
			`${queryWireForm(name)}=${queryWireForm(Redacted.isRedacted(value) ? Redacted.value(value) : value)}`
	)
	const url = Arr.match(pairs, {
		onEmpty: () => request.url,
		onNonEmpty: (sent) => `${request.url}${querySeparator(request.url)}${Arr.join(sent, "&")}`
	})

	return HttpClientRequest.makeWith(
		request.method,
		url,
		UrlParams.empty,
		request.hash,
		request.headers,
		request.body
	)
}

/**
 * The runtime-owned redirect loop (design 6.5 Redirect loop; settled: spike S2), an
 * `HttpClient.transform` over the provided client. Each hop runs the attach step, then is sent
 * through the transport client its own URL selects (`clientFor`: direct for a loopback host, design
 * 6.5 Loopback hosts; certified when `certificate` binds the hop, design 6.5 `mutualTLS` row),
 * wrapped by `around`, in its own scope, a child of the caller's `Scope`; a followed or refused 3xx
 * closes that scope, which aborts the response instead of reading its body. The final response owns
 * its scope (see `OwnedResponse`), so it stays readable and is aborted when its body ends or when
 * the caller's scope closes, whichever comes first. The send and the decision are one
 * uninterruptible step around the interruptible attach and send, so a discarded 3xx cannot escape
 * its scope. The platform client never follows a redirect itself.
 *
 * One run of the loop is one attempt, and `HttpClient.timeout` bounds it by the effective
 * `--timeout` (design D-AD7): the bound ends when the final hop's headers arrive, so the body is
 * the idle timeout's. `HttpClient.timeout` fixes its duration when the client is built, and the
 * setting is read per request, so the timed client is built per request; 0 leaves it untimed. An
 * invalid `<PREFIX>_TIMEOUT` fails the request with a `UsageError` before anything is sent.
 * Expiry is an `HttpClientError` with a `TimeoutError` cause, which `mapClientError` reports as
 * `TransportError` `timeout`.
 */
export const redirectLoop = <R>(
	attach: Attach,
	transport: Transport["Service"],
	certificate: CertificateDecision,
	around: (
		client: HttpClient.HttpClient
	) => HttpClient.HttpClient.With<HttpClientError.HttpClientError, R>
): HttpClient.HttpClient.With<
	HttpClientError.HttpClientError | RedirectRefused | UsageError,
	R | Scope.Scope
> => {
	const route = clientFor(transport, certificate)
	const hop = (request: HttpClientRequest.HttpClientRequest, earlier: HashSet.HashSet<Sent>) =>
		Effect.uninterruptibleMask((restore) =>
			Effect.gen(function* sendHop() {
				const attached = yield* Effect.map(restore(attach(request)), foldUrlParams)
				const scoped = HttpClient.withScope(around(route(attached)))
				const caller = yield* Scope.Scope
				const scope = yield* Scope.fork(caller)
				const response = yield* restore(scoped.postprocess(Effect.succeed(attached))).pipe(
					Scope.provide(scope),
					Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause)))
				)
				const next = yield* nextHop(request, response, earlier).pipe(
					Effect.onError(() => Scope.close(scope, Exit.void))
				)
				if (Option.isNone(next)) {
					return { next, response: new OwnedResponse(response, Scope.close(scope, Exit.void)) }
				}

				yield* Scope.close(scope, Exit.void)

				return { next, response }
			})
		)
	const loop = (
		request: HttpClientRequest.HttpClientRequest,
		earlier: HashSet.HashSet<Sent>
	): Effect.Effect<
		HttpClientResponse.HttpClientResponse,
		HttpClientError.HttpClientError | RedirectRefused | UsageError,
		R | Scope.Scope
	> =>
		Effect.flatMap(hop(request, earlier), ({ next, response }) =>
			Option.isNone(next) ? Effect.succeed(response) : loop(next.value.request, next.value.earlier)
		)

	const shell = transport.plain.environment
	const attempt = HttpClient.transform(shell, (_unsent, request) => loop(request, HashSet.empty()))

	const timed = (seconds: number) =>
		seconds === 0 ? attempt : HttpClient.timeout(attempt, Duration.seconds(seconds))

	return HttpClient.transform(shell, (_unsent, request) =>
		requestTimeoutSeconds.pipe(
			Effect.flatMap((value) => timed(value).postprocess(Effect.succeed(request)))
		)
	)
}

/**
 * Sets `User-Agent: <binName>/<version>` (design 6.2) on one request, replacing a caller-set
 * value. `withUserAgent` and the `--dry-run` preview both use it, so they print the same value.
 */
export const setUserAgent = (
	binName: string,
	version: string
): ((request: HttpClientRequest.HttpClientRequest) => HttpClientRequest.HttpClientRequest) =>
	HttpClientRequest.setHeader("user-agent", `${binName}/${version}`)

/**
 * Sets `User-Agent` (`setUserAgent`) in place of the platform client's own. Apply it outermost:
 * every redirect hop starts from the caller's headers, so the value reaches each hop.
 */
export const withUserAgent =
	(binName: string, version: string) =>
	<E, R>(client: HttpClient.HttpClient.With<E, R>): HttpClient.HttpClient.With<E, R> =>
		HttpClient.mapRequestInput(client, setUserAgent(binName, version))

/**
 * The methods retried without `--retry-unsafe` (design D-AD7): RFC 9110 9.2.2's idempotent
 * methods and `QUERY`.
 */
const idempotentMethods: ReadonlySet<string> = new Set([
	"DELETE",
	"GET",
	"HEAD",
	"OPTIONS",
	"PUT",
	"QUERY",
	"TRACE"
])

/**
 * The final statuses retried (design D-AD7). The status is the redirect loop's final response.
 */
const retriedStatuses: ReadonlySet<number> = new Set([408, 429, 500, 502, 503, 504])

/**
 * The `TransportError` reasons retried (design D-AD7, m3 P13). `tls` repeats and `aborted` is
 * an interrupt or a closed pipe, so neither is retried.
 */
const retriedReasons: ReadonlySet<TransportError["reason"]> = new Set(["connect", "dns", "timeout"])

/**
 * Whether a method is retried without `--retry-unsafe`: an idempotent method, or any method when
 * the request carries an `Idempotency-Key` header (design D-AD7). The table the retry hints of
 * design 7.4 read.
 */
export const wouldRetry = (method: string, idempotencyKeyPresent: boolean): boolean =>
	idempotencyKeyPresent || idempotentMethods.has(method)

const invalidRetries = (): UsageError =>
	new UsageError({ subject: flagSubject("--retries"), message: "--retries must be a whole number" })

/**
 * `--retries <n>`: how many times one run may retry, a whole number the caller gives. Retrying is
 * the caller's decision alone, so no environment value, author default or built-in count stands in
 * for the flag: absent, the run never retries.
 */
export const retriesSetting = GlobalFlag.Setting("retries")({
	flag: Flag.String("retries").pipe(
		Flag.withMetavar("n"),
		Flag.withDescription(
			"Times to retry a transient failure or a stream error that says retrying is safe; none when absent"
		),
		Flag.mapEffect((raw) =>
			decodeWholeNumber(raw).pipe(Effect.mapError(invalidRetries), Effect.mapError(asCliError))
		),
		Flag.optional
	)
})

/**
 * `--retry-unsafe` retries any method, `POST` and `PATCH` included (design D-AD7). A one-shot
 * body is still never retried.
 */
export const retryUnsafeSetting = GlobalFlag.Setting("retry-unsafe")({
	flag: Flag.Boolean("retry-unsafe").pipe(
		Flag.withDescription("Retry methods that are not idempotent, such as POST and PATCH"),
		Flag.withDefault(false)
	)
})

/**
 * Exponential from `retryBackoffMillis`, jittered (design D-AD7): the wait before a retry when
 * the server names none.
 */
const backoff = Duration.millis(retryBackoffMillis).pipe(Schedule.exponential, Schedule.jittered)

/**
 * One run's retries, shared by every retry the command makes, whatever failed: how many of
 * `--retries` are left, the attempts the run may make in all, and the backoff that spaces them.
 */
export interface RetryBudget {
	readonly backoff: (cause: string) => Effect.Effect<Duration.Duration>
	readonly left: Ref.Ref<number>
	readonly total: number
}

/**
 * The run's retry budget, from `--retries`: none when the flag is absent or the root registers no
 * such flag.
 */
export const retryBudget: Effect.Effect<RetryBudget> = Effect.gen(function* makeRetryBudget() {
	const setting = yield* Effect.serviceOption(retriesSetting)
	const retries = setting.pipe(
		Option.flatten,
		Option.getOrElse(() => 0)
	)
	const step = yield* Schedule.toStep(backoff)
	const left = yield* Ref.make(retries)

	return {
		backoff: (cause) =>
			Effect.flatMap(Clock.currentTimeMillis, (now) =>
				step(now, cause).pipe(
					Effect.map(([, next]) => next),
					Pull.catchDone((leftover) => Effect.succeed(leftover))
				)
			),
		left,
		total: retries + 1
	}
})

/**
 * The run's record of a `Retry-After` cap (design D-AD7): when retrying stops because the server
 * asked for a longer wait than the effective `--timeout`, `retryTransform` writes the server's
 * delay here, in whole seconds rounded up, and `send` passes it to
 * `ApiResponseError.retryAfterSeconds` (m3 P14). `send` creates the `Ref` and provides it around
 * the request. `retryTransform` reads it with `Effect.serviceOption`, so it has no requirement
 * and a caller that provides none simply records nothing.
 */
export class RetryAfterCap extends Context.Service<RetryAfterCap, Ref.Ref<RetryCap>>()(
	"@bjornpagen/grizzle-cli-generator/runtime-src/runtime/client/RetryAfterCap"
) {}

/**
 * The wait the server named before a retry: none, so the run's backoff decides, or its delay, a `Retry-After` or a
 * stream's reconnection time.
 */
export type ServerWait =
	| Readonly<{ _tag: "Backoff" }>
	| Readonly<{ _tag: "Delay"; delay: Duration.Duration }>

/** The server named no wait. */
export const byBackoff: ServerWait = { _tag: "Backoff" }

/** The server's own delay. */
export const serverDelay = (delay: Duration.Duration): ServerWait => ({ _tag: "Delay", delay })

/**
 * The response's `Retry-After` as a delay from `nowMillis`: whole seconds, or an HTTP date (a past
 * date is no delay). `byBackoff` when it is absent or does not parse, which RFC 9110 10.2.3 treats as
 * absent.
 */
const retryAfterDelay = (
	response: HttpClientResponse.HttpClientResponse,
	nowMillis: number
): ServerWait =>
	Option.match(Headers.get(response.headers, "retry-after"), {
		onNone: () => byBackoff,
		onSome: (value) => {
			const parsed = Headers.parseRetryAfter(value)

			return Result.isSuccess(parsed)
				? serverDelay(Headers.retryAfterDelay(parsed.success, nowMillis))
				: byBackoff
		}
	})

/**
 * Whether a server delay exceeds the cap: the effective `--timeout` in seconds, where 0 removes
 * the cap with the timeout (design 13.1 R6). A delay equal to the cap is waited.
 */
const exceedsCap = (delay: Duration.Duration, timeoutSeconds: number): boolean =>
	timeoutSeconds !== 0 && Duration.isGreaterThan(delay, Duration.seconds(timeoutSeconds))

/**
 * What one failure does with the run's retry budget: send the request again after `delay`; stop
 * because the server's delay passes the `--timeout` cap, named here in whole seconds rounded up;
 * or stop, the budget spent or the body read once.
 */
export type RetryDecision =
	| Readonly<{ _tag: "Again"; delay: Duration.Duration }>
	| Readonly<{ _tag: "Capped"; seconds: number }>
	| Readonly<{ _tag: "Stop" }>

/**
 * The decision not to retry.
 */
export const stopRetrying: RetryDecision = { _tag: "Stop" }

/**
 * A request as the retry notices name it: its method and its URL redacted, then scrubbed.
 */
export const retryLabel = (
	request: HttpClientRequest.HttpClientRequest,
	scrub: (text: string) => string
): string => `${request.method} ${scrub(UrlParams.redactUrl(request.url))}`

/**
 * Spend one retry of the run's budget on `cause`, a failure of `request`, which the notices call
 * `label` (design D-AD7). Nothing is spent when the budget is spent; a body read once (stdin,
 * `isOneShot`) is never sent again, which one stderr line names `unreplayableBody`; a server delay
 * longer than the effective `--timeout` is not waited (design 13.1 R6). Otherwise one retry is
 * spent and one stderr line names the request, the cause, the attempt and the wait: the server's
 * delay when it names one, else the backoff.
 */
export const decideRetry = Effect.fnUntraced(function* decideRetry(
	budget: RetryBudget,
	request: HttpClientRequest.HttpClientRequest,
	label: string,
	cause: string,
	server: ServerWait
): Effect.fn.Return<RetryDecision, UsageError, Stdio.Stdio> {
	const left = yield* Ref.get(budget.left)
	if (left === 0) {
		return stopRetrying
	}

	if (isOneShot(request.body)) {
		yield* printStderr(
			`Notice: not retrying ${label} after ${cause}: unreplayableBody, ` +
				"the request body was read once and cannot be sent again"
		)

		return stopRetrying
	}

	const timeout = yield* requestTimeoutSeconds
	if (server._tag === "Delay" && exceedsCap(server.delay, timeout)) {
		return { _tag: "Capped", seconds: Math.ceil(Duration.toSeconds(server.delay)) }
	}

	yield* Ref.set(budget.left, left - 1)
	const delay = server._tag === "Delay" ? server.delay : yield* budget.backoff(cause)
	yield* printStderr(
		`Notice: retrying ${label} after ${cause} ` +
			`(attempt ${budget.total - left + 1} of ${budget.total}) in ${Math.round(Duration.toMillis(delay))} ms`
	)

	return { _tag: "Again", delay }
})

/**
 * Why an attempt's outcome is retried: the final status, or the `TransportError` reason as
 * `mapClientError` classifies it. `None` for every other outcome, interrupts and defects included.
 */
const retryCause = <E>(
	exit: Exit.Exit<HttpClientResponse.HttpClientResponse, E>
): Effect.Effect<Option.Option<string>> => {
	if (Exit.isSuccess(exit)) {
		const { status } = exit.value

		return Effect.succeed(retriedStatuses.has(status) ? Option.some(String(status)) : Option.none())
	}

	const error = Exit.findErrorOption(exit)
	if (
		Exit.hasInterrupts(exit) ||
		Option.isNone(error) ||
		!HttpClientError.isHttpClientError(error.value) ||
		error.value.reason._tag !== "TransportError"
	) {
		return Effect.succeedNone
	}

	return error.value.pipe(
		mapClientError,
		Effect.flip,
		Effect.map(({ reason }) => (retriedReasons.has(reason) ? Option.some(reason) : Option.none()))
	)
}

/**
 * The retry policy (design D-AD7, 5 Retries row), an `HttpClient.transform` applied outside the
 * redirect loop, so one attempt is one run of the loop with its hops, and the loop's replay rule
 * is the retry's. An attempt is retried when its method is retried (`wouldRetry`, any method with
 * `--retry-unsafe`, or any call of an operation that `reads` state, sse.ts `readsState`, which a
 * second call reads anew), its outcome is a retried status or `TransportError` reason, and the run's
 * budget, which `send` shares with the retries of its stream, has one left (`decideRetry`). File
 * and in-memory bodies re-run from the start.
 *
 * Each attempt runs in its own scope, a child of the caller's, so a discarded response is aborted
 * by closing that scope, not drained; the final response's scope closes with the caller's. A retry
 * waits the response's `Retry-After` (seconds or an HTTP date) when it carries one that parses,
 * else the backoff. A `Retry-After` longer than the effective `--timeout` is not waited (design
 * D-AD7): retrying stops, the last response is returned unchanged and the server's delay is
 * recorded in `RetryAfterCap`. Every other last outcome is returned or failed unchanged. An invalid
 * `<PREFIX>_TIMEOUT` fails with a `UsageError` before anything is sent.
 */
export const retryTransform =
	(scrub: (text: string) => string, budget: RetryBudget, reads: boolean) =>
	<E, R>(
		client: HttpClient.HttpClient.With<E, R>
	): HttpClient.HttpClient.With<E | UsageError, R | Scope.Scope | Stdio.Stdio> =>
		HttpClient.transform(client, (attempt, request) =>
			Effect.gen(function* retrying() {
				const unsafe = yield* retryUnsafeSetting.pipe(
					Effect.serviceOption,
					Effect.map(Option.getOrElse(() => false))
				)
				const retried =
					unsafe ||
					reads ||
					wouldRetry(request.method, Headers.has(request.headers, "idempotency-key"))
				const label = retryLabel(request, scrub)
				const caller = yield* Scope.Scope

				for (;;) {
					const scope = yield* Scope.fork(caller)
					const exit = yield* Effect.exit(attempt.pipe(Scope.provide(scope)))
					const cause = yield* retryCause(exit)
					const now = yield* Clock.currentTimeMillis
					const decision =
						retried && Option.isSome(cause)
							? yield* decideRetry(
									budget,
									request,
									label,
									cause.value,
									Exit.isSuccess(exit) ? retryAfterDelay(exit.value, now) : byBackoff
								)
							: stopRetrying
					if (decision._tag === "Again") {
						yield* Scope.close(scope, Exit.void)
						yield* Effect.sleep(decision.delay)
						continue
					}

					if (decision._tag === "Capped") {
						const record = yield* Effect.serviceOption(RetryAfterCap)
						if (Option.isSome(record)) {
							yield* Ref.set(record.value, decision)
						}
					}

					if (Exit.isFailure(exit)) {
						yield* Scope.close(scope, exit)
					}

					return yield* exit
				}
			})
		)

/**
 * `--verbose` prints each attempt's and each redirect hop's request and response summary to
 * stderr, redacted (design 4.6, DM3-8). `verboseTransform` reads it per request.
 */
export const verboseSetting = GlobalFlag.Setting("verbose")({
	flag: Flag.Boolean("verbose").pipe(
		Flag.withDescription("Print each request's and response's status line and headers to stderr"),
		Flag.withDefault(false)
	)
})

/**
 * A name-redacted value, from `Headers.CurrentRedactedNames` or `UrlParams.CurrentRedactedNames`.
 */
const redactedValue = redactedPlaceholder()

/**
 * A query name as a server decodes it. `URLSearchParams` decodes leniently and never throws.
 */
export const decodedQueryName = (raw: string): string =>
	new URLSearchParams(`${raw}=`).keys().next().value ?? raw

/**
 * A URI reference that has a query, in its three parts: everything through the query's `?`, the
 * query, and the fragment with its `#`. A reference whose first `#` comes before any `?` has none.
 */
const queryOfUri = regex("^(?<head>[^#?]*\\?)(?<query>[^#]*)(?<fragment>.*)$", "su")

/**
 * One `name=value` part of a query, its value `<redacted>` when its decoded name is one `names`
 * lists. A part with no `=` stays as given.
 */
const redactQueryPart = (part: string, names: readonly (string | RegExp)[]): string =>
	Str.indexOf("=")(part).pipe(
		Option.map((equals) => Str.slice(0, equals)(part)),
		Option.filter((name) => UrlParams.isRedactedName(decodedQueryName(name), names)),
		Option.match({ onNone: () => part, onSome: (name) => `${name}=${redactedValue}` })
	)

/**
 * A URI reference, absolute or relative, with userinfo redacted (`UrlParams.redactUrl`) and each
 * query value whose decoded name `names` lists replaced by `<redacted>`. Every other byte, the
 * fragment included, stays as given.
 */
const redactUriText = (text: string, names: readonly (string | RegExp)[]): string => {
	const reference = UrlParams.redactUrl(text, [])

	return Option.match(Option.fromNullOr(queryOfUri.exec(reference)), {
		onNone: () => reference,
		onSome: ({ groups: { head, query, fragment } }) =>
			`${head}${Arr.join(
				Arr.map(Str.split("&")(query), (part) => redactQueryPart(part, names)),
				"&"
			)}${fragment}`
	})
}

/**
 * The URL a hop is sent to, without its fragment, redacted as `redactUriText` redacts.
 */
const verboseUrl = (
	request: HttpClientRequest.HttpClientRequest,
	names: readonly (string | RegExp)[]
): string => {
	const url = Url.make(request.url, request.urlParams, Option.getOrUndefined(request.hash))

	return redactUriText(
		Result.isSuccess(url) ? Url.setHash(url.success, "").href : request.url,
		names
	)
}

/**
 * Each `<URI-reference>` of a `Link` value (RFC 8288). A value split by it alternates the text
 * around the references, at even places, with each reference's URI, its one capture, at odd places.
 */
const linkTarget = regex("<([^>]*)>", "u")

/**
 * A `Link` value with each `<URI>` it carries redacted by `redactUriText`.
 */
const redactLinkTargets = (value: string, names: readonly (string | RegExp)[]): string =>
	Arr.join(
		Arr.map(Str.split(linkTarget)(value), (part, place) =>
			place % 2 === 0 ? part : `<${redactUriText(part, names)}>`
		),
		""
	)

/**
 * The `url=` part of a `Refresh` value, unquoted or in matching quotes.
 */
const refreshTarget = regex(
	"^(?<lead>.*?\\burl\\s*=\\s*)(?<quote>[\"']?)(?<uri>.*?)\\k<quote>$",
	"isu"
)

/**
 * A `Refresh` value with the URL of its `url=` part redacted by `redactUriText`. A value with no
 * `url=` part stays as given.
 */
const redactRefreshTarget = (value: string, names: readonly (string | RegExp)[]): string =>
	Option.match(Option.fromNullOr(refreshTarget.exec(value)), {
		onNone: () => value,
		onSome: ({ groups: { lead, quote, uri } }) =>
			`${lead}${quote}${redactUriText(uri, names)}${quote}`
	})

/**
 * The headers whose values carry URLs, by lower-case name, each with the way its URLs are found:
 * the whole value of `Location` and `Content-Location`, each `<URI>` of `Link`, and the `url=`
 * part of `Refresh`.
 */
const urlHeaders: Record.ReadonlyRecord<
	string,
	(value: string, names: readonly (string | RegExp)[]) => string
> = {
	"content-location": redactUriText,
	link: redactLinkTargets,
	location: redactUriText,
	refresh: redactRefreshTarget
}

/**
 * A header value with each URL it carries redacted by `redactUriText`, as `urlHeaders` finds them.
 * Any other header's value is returned as given.
 */
const redactHeaderUrls = (
	name: string,
	value: string,
	names: readonly (string | RegExp)[]
): string =>
	Option.match(Record.get(urlHeaders, Str.toLowerCase(name)), {
		onNone: () => value,
		onSome: (redact) => redact(value, names)
	})

/**
 * The framing headers undici writes from the body it sends, after every other header line.
 */
const framingHeaders: ReadonlySet<string> = new Set(["content-length", "transfer-encoding"])

/**
 * A request's headers in send order (design 4.6): the order undici writes them in, which is its
 * record's order (the attach step's credentials last), the framing headers after the rest.
 * `--verbose` and `--dry-run` both print this order.
 */
export const sendOrder = (
	headers: Record.ReadonlyRecord<string, string>
): readonly (readonly [string, string])[] => {
	const entries = Record.toEntries(headers)

	return [
		...Arr.filter(entries, ([name]) => !framingHeaders.has(name)),
		...Arr.filter(entries, ([name]) => framingHeaders.has(name))
	]
}

/**
 * A request header's value as `--dry-run` and `--verbose` both print it (design 4.6, 7.5), from
 * the value with every credential the run holds already its placeholder: under a name `names`
 * lists, `shownRedactedValue` against the placeholders the run writes (`written`); under any
 * other, the value with each URL it carries redacted by `redactHeaderUrls` with `queryNames`.
 */
export const requestHeaderValue = (
	name: string,
	value: string,
	names: readonly (string | RegExp)[],
	queryNames: readonly (string | RegExp)[],
	written: ReadonlySet<string>
): string =>
	Headers.isRedactedName(name, names)
		? shownRedactedValue(name, value, written)
		: redactHeaderUrls(name, value, queryNames)

/**
 * A response block's header lines, in the order the record lists them. A value whose name `names`
 * lists is `<redacted>`; a URL a header carries is redacted by `redactHeaderUrls` with
 * `queryNames`; the caller scrubs each whole line.
 */
const responseHeaderLines = (
	headers: Record.ReadonlyRecord<string, string>,
	names: readonly (string | RegExp)[],
	queryNames: readonly (string | RegExp)[]
): readonly string[] =>
	Record.collect(
		headers,
		(name, value) =>
			`< ${name}: ${
				Headers.isRedactedName(name, names)
					? redactedValue
					: redactHeaderUrls(name, value, queryNames)
			}`
	)

/**
 * One block on stderr, each whole line through the RT-6 value scrubber.
 */
const printBlock = (scrub: (text: string) => string, lines: readonly string[]) =>
	printStderr(Arr.join(Arr.map(lines, scrub), "\n"))

/**
 * The `--verbose` transform (design 4.6, DM3-8; 7.5). With `verboseSetting` on, each request it
 * sends writes a `> ` block (`> METHOD <URL> HTTP/1.1`, then the headers in `sendOrder`) before
 * the send, and each response a `< ` block (`< <status>`, then the headers) when its headers
 * arrive; no bodies. A send that fails writes only its request block. A request header's value is
 * first scrubbed by the RT-6 value scrubber `send` passes as `scrub`, which writes each credential
 * as `<redacted:<scheme>>`, then printed as `requestHeaderValue` prints it with `written`, the
 * placeholders of the run's credentials, so the block is the request lines `--dry-run` prints.
 * Header and query values pass through `Headers.CurrentRedactedNames` and
 * `UrlParams.CurrentRedactedNames`, a request header also through `sensitive`
 * (`Auth.sensitiveHeaderNames`) and a response header through `Auth.credentialLikeResponseName`.
 * A URL a header carries (`Location`, `Content-Location`, `Link`, `Refresh`) is redacted as the
 * request URL is. The scrubber runs over each whole line.
 *
 * It wraps the inner client `redirectLoop` receives, inside the loop and inside `retryTransform`,
 * because only there does it see each hop as sent, after the attach step, of every attempt.
 */
export const verboseTransform =
	(
		scrub: (text: string) => string,
		sensitive: readonly (string | RegExp)[],
		written: ReadonlySet<string>
	) =>
	<E, R>(
		client: HttpClient.HttpClient.With<E, R>
	): HttpClient.HttpClient.With<E, R | Stdio.Stdio> =>
		HttpClient.transform(client, (send, request) =>
			Effect.gen(function* verbose() {
				const on = yield* verboseSetting.pipe(
					Effect.serviceOption,
					Effect.map(Option.getOrElse(() => false))
				)
				if (!on) {
					return yield* send
				}

				const headerNames = yield* Effect.service(Headers.CurrentRedactedNames)
				const queryNames = yield* Effect.service(UrlParams.CurrentRedactedNames)
				const requestNames = [...headerNames, ...sensitive]
				yield* printBlock(scrub, [
					`> ${request.method} ${verboseUrl(request, queryNames)} HTTP/1.1`,
					...Arr.map(
						sendOrder(request.headers),
						([name, value]) =>
							`> ${name}: ${requestHeaderValue(name, scrub(value), requestNames, queryNames, written)}`
					)
				])

				const response = yield* send
				yield* printBlock(scrub, [
					`< ${response.status}`,
					...responseHeaderLines(
						response.headers,
						[...headerNames, credentialLikeResponseName],
						queryNames
					)
				])

				return response
			})
		)
