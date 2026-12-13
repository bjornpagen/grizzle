import { type JsonObject, writeJson } from "@bjornpagen/grizzle-text/json"
import { Context, Effect, type Layer, Result } from "effect"
import { HttpEffect, type HttpServerRequest, HttpServerResponse } from "effect/http"
import * as Http from "effect/http"
import { requestJson } from "#edge/body.ts"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type { Endpoints } from "#edge/generated.ts"
import { type Answer, answerMcp, originAdmitted, refusalAnswer } from "#edge/mcp.ts"
import { callEndpoint, type Tables, tablesOf } from "#edge/serve.ts"
import type { Sessions } from "#edge/sessions.ts"

/**
 * What one request is mounted with: where its session comes from, the origins a browser may call an MCP endpoint from, and the
 * services its calls and its session source need (`S`: the runtime's QueryDb and the call's Deadline, Clerk's
 * cryptography), provided to the request alone.
 */
interface Serving<S> {
	readonly sessions: Sessions<S>
	readonly authorizedParties: ReadonlyArray<string>
	readonly provide: <A, E>(self: Effect.Effect<A, E, S>) => Effect.Effect<A, E | CallError>
}

/** A Web request handler over an endpoints module: a request and how it is mounted, to its response. */
export type Handler<S> = (request: Request, serving: Serving<S>) => Promise<Response>

const toResponse = (answer: Answer): HttpServerResponse.HttpServerResponse =>
	answer.body.kind === "json"
		? HttpServerResponse.text(writeJson(answer.body.json), {
				status: answer.status,
				headers: answer.headers,
				contentType: "application/json"
			})
		: HttpServerResponse.empty({ status: answer.status, headers: answer.headers })

/** An answer as a Web Response, outside any HTTP server's request. */
export const webResponse = (answer: Answer): Response => {
	const headers = new Headers()
	for (const [name, value] of answer.headers) {
		headers.append(name, value)
	}
	if (answer.body.kind === "none") {
		return new Response(null, { status: answer.status, headers })
	}
	headers.set("content-type", "application/json")
	return new Response(writeJson(answer.body.json), { status: answer.status, headers })
}

const refused = (kind: RequestRefused["kind"], detail: string): Effect.Effect<Answer> =>
	new RequestRefused({ kind, detail }).pipe(refusalAnswer, Effect.succeed)

/** Where a routed request goes: an endpoint's call or an MCP endpoint's exchange, or its refusal before any service is built. */
type Routed<S> =
	| { readonly tag: "refused"; readonly answer: Effect.Effect<Answer> }
	| {
			readonly tag: "mounted"
			readonly answer: (payload: JsonObject) => Effect.Effect<Answer, RequestRefused | CallError, S>
	  }

/**
 * A request's route, in this order, each refusal before anything after it runs and before any service is built: its
 * path (an endpoint's or an MCP endpoint's, else `route`); its method (POST, else `method`); an MCP endpoint's Origin (an authorized
 * party's or none, else `origin`).
 */
const route = <S>(tables: Tables<S>, serving: Serving<S>, request: Request): Routed<S> => {
	const path = new URL(request.url).pathname
	const endpoint = tables.endpoints.get(path)
	const mcp = tables.mcpEndpoints.get(path)
	if (endpoint === undefined && mcp === undefined) {
		return { tag: "refused", answer: refused("route", `no endpoint is at ${path}`) }
	}
	if (request.method !== "POST") {
		return { tag: "refused", answer: refused("method", `${path} answers POST alone`) }
	}
	if (endpoint !== undefined) {
		return {
			tag: "mounted",
			answer: (payload) =>
				callEndpoint(endpoint, payload, requestJson(request, endpoint.endpoint.maxBodyBytes)).pipe(
					Effect.map((output): Answer => ({
						status: 200,
						headers: [],
						body: { kind: "json", json: output }
					}))
				)
		}
	}
	if (mcp !== undefined && originAdmitted(request, serving.authorizedParties)) {
		return { tag: "mounted", answer: (payload) => answerMcp(mcp, payload, request) }
	}
	return { tag: "refused", answer: refused("origin", "the Origin is no authorized party") }
}

/**
 * The Web handler serving an endpoints module: every HTTP endpoint and MCP endpoint the module lists, and nothing else
 * (docs/edge.md). The module's tables are built here, once, and a module that is no engine's output (serve.ts mounted)
 * throws, so a host over it never starts. A request is routed first (route), refused there before any service is
 * built; a routed one is mounted with its services (Serving.provide): its session verified before any byte of its body
 * is read, then its call or exchange.
 */
export const handlerOf = <S>(
	module: Endpoints<S>,
	mcpSettings: { readonly [name: string]: string }
): Handler<S> => {
	const tables = Result.getOrThrowWith(
		tablesOf(module, mcpSettings),
		(fault) => new Error(`grizzle-edge: the endpoints module is not the engine's: ${fault}`)
	)
	const appFor = (serving: Serving<S>) =>
		Effect.gen(function* () {
			const source = (yield* Http.HttpServerRequest.HttpServerRequest).source
			if (!(source instanceof Request)) {
				return yield* Effect.die("unreachable: a Web handler's request is a Request")
			}
			const routed = route(tables, serving, source)
			const answered =
				routed.tag === "refused"
					? yield* routed.answer
					: yield* serving
							.provide(Effect.flatMap(serving.sessions.verify(source), routed.answer))
							.pipe(Effect.catch((error) => error.pipe(refusalAnswer, Effect.succeed)))
			return toResponse(answered)
		})
	return (request, serving) =>
		HttpEffect.toWebHandlerWith<never, HttpServerRequest.HttpServerRequest>(Context.empty())(
			appFor(serving)
		)(request)
}

/** The layer form of a request's services, as Serving.provide: provide it, its construction's failure the call's. */
export const providing =
	<S>(layer: Layer.Layer<S, CallError>) =>
	<A, E>(self: Effect.Effect<A, E, S>): Effect.Effect<A, E | CallError> =>
		Effect.provide(self, layer)
