import type * as R from "@bjornpagen/grizzle-run"
import { isObject, jsonObject, writeJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Context, Effect, type Layer, Order, Record as Rec, Result } from "effect"
import { HttpEffect, type HttpServerRequest, HttpServerResponse } from "effect/http"
import * as Http from "effect/http"
import { notRoleClaims } from "#edge/authorize.ts"
import { requestJson, requestJsonOrEmpty } from "#edge/body.ts"
import { type CommitSink, writeCommitted } from "#edge/commit.ts"
import {
	type CallError,
	type EndpointError,
	errorJson,
	refusalStatus,
	RequestRefused
} from "#edge/errors.ts"
import type { Endpoints, HttpMethod } from "#edge/generated.ts"
import {
	type Answer,
	answerMcp,
	type Challenger,
	originAdmitted,
	plain,
	refusalAnswer,
	type Runner
} from "#edge/mcp.ts"
import {
	metadataDocument,
	type ProtectedResource,
	protectedResource,
	type McpResources
} from "#edge/oauth/resource.ts"
import {
	cacheControlHeader,
	etagPrefixOf,
	formatWeakEtag,
	inputJson,
	type McpRoute,
	parseIfNoneMatchStamp,
	pathParts,
	readValidatorResult,
	routesAt,
	runAuthorized,
	type Tables,
	tablesOf
} from "#edge/serve.ts"
import type { Sessions } from "#edge/sessions.ts"

/**
 * What one request is mounted with: where its session comes from, the origins a browser may call an MCP endpoint from,
 * how each step of it runs (Runner): provided the services it needs (`S`: the runtime's QueryDb of each mounted login,
 * Clerk's cryptography), within the SLA of the login it runs as, a deadline from its own start, and its post-commit
 * write hook (`onCommit`).
 */
interface Serving<S> {
	readonly sessions: Sessions<S>
	readonly authorizedParties: ReadonlyArray<string>
	readonly provide: Runner<S>
	readonly onCommit: CommitSink
}

/**
 * Which HTTP endpoint a direct call reached: `Matched`, naming the endpoint's method, declared path template, role and
 * program (so an application rewriting one read's output dispatches on the matched endpoint without re-matching the
 * URL), or `Unmatched`, when the request reached no HTTP endpoint (404, 405, protected resource metadata, or an MCP
 * endpoint's path).
 */
export type DirectRoute =
	| {
			readonly tag: "Matched"
			readonly method: HttpMethod
			readonly path: string
			readonly role: string
			readonly program: string
	  }
	| { readonly tag: "Unmatched" }

/** A direct call's answer: its HTTP answer (which `webResponse` writes) beside the route it matched. */
export interface DirectAnswer extends Answer {
	readonly route: DirectRoute
}

/** An endpoints module's answers: a request and how it is mounted, to its answer as data beside its matched route. */
type Answers<S> = (request: Request, serving: Serving<S>) => Effect.Effect<DirectAnswer>

/** A Web request handler over an endpoints module: a request and how it is mounted, to its response. */
type Handler<S> = (request: Request, serving: Serving<S>) => Promise<Response>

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
	new RequestRefused({ kind, detail }).pipe(refusalAnswer(plain), Effect.succeed)

const methodRefused = (
	path: string,
	allowed: Arr.NonEmptyReadonlyArray<string>
): Effect.Effect<Answer> => {
	const methods = Arr.join(Arr.sort(Arr.dedupe(allowed), Order.String), ", ")
	return Effect.succeed({
		status: refusalStatus.method,
		headers: [["allow", methods]],
		body: {
			kind: "json",
			json: errorJson(
				new RequestRefused({ kind: "method", detail: `${path} answers ${methods} alone` })
			)
		}
	})
}

/**
 * Where a routed request goes, before any service is built: an answer of its own (a refusal, or a protected resource's
 * metadata, which no credential opens); or a mounted call or exchange, its caller verified as its endpoint's credential
 * admits and every refusal challenged as its endpoint challenges (`challenger`).
 */
type Routed<S> =
	| {
			readonly tag: "answered"
			readonly route: DirectRoute
			readonly answer: Effect.Effect<Answer>
	  }
	| {
			readonly tag: "mounted"
			readonly route: DirectRoute
			readonly challenger: Challenger
			readonly serve: (
				sessions: Sessions<S>,
				run: Runner<S>
			) => Effect.Effect<Answer, RequestRefused | EndpointError>
	  }

const unmatched: DirectRoute = { tag: "Unmatched" }

/** An MCP endpoint mounted as an OAuth 2.1 protected resource: its route and its resource. */
interface ProtectedMcp<S> {
	readonly route: McpRoute<S>
	readonly resource: ProtectedResource
}

/**
 * A module's routes: its tables, its MCP endpoints by their resource's path (each is reached at the path of the
 * resource it declares, never at a path of grizzle's own shape), and their resources by their metadata path.
 */
interface Routes<S> {
	readonly tables: Tables<S>
	readonly mcp: ReadonlyMap<string, ProtectedMcp<S>>
	readonly metadata: ReadonlyMap<string, ProtectedResource>
}

/** Whether a path reaches one of a module's endpoints. */
const reachesEndpoint = <S>(tables: Tables<S>, path: string): boolean => {
	const parts = pathParts(path)
	return Result.isSuccess(parts) && routesAt(tables.endpoints, parts.success).length > 0
}

/**
 * A module's routes, each MCP endpoint at the protected resource `resources` declares for it by name, or the first
 * fault: an MCP endpoint declaring no resource, a declaration naming no MCP endpoint, a resource that is no canonical
 * one (protectedResource), or a path two routes would answer (a resource's or its metadata's, another resource's or an
 * endpoint's).
 */
const routesOf = <S>(
	tables: Tables<S>,
	resources: McpResources
): Result.Result<Routes<S>, string> =>
	Result.gen(function* () {
		const mcp = new Map<string, ProtectedMcp<S>>()
		const metadata = new Map<string, ProtectedResource>()
		const taken = (path: string): boolean =>
			reachesEndpoint(tables, path) || mcp.has(path) || metadata.has(path)
		for (const route of tables.mcpEndpoints.values()) {
			const name = route.name
			const declared = Rec.get(resources.endpoints, name)
			if (declared._tag === "None") {
				return yield* Result.fail(`MCP endpoint ${name} declares no protected resource`)
			}
			const resource = yield* protectedResource(declared.value, resources.authorizationServer)
			if (taken(resource.path) || taken(resource.metadataPath)) {
				return yield* Result.fail(
					`MCP endpoint ${name}'s resource ${resource.uri} is at a path another route answers`
				)
			}
			mcp.set(resource.path, { route, resource })
			metadata.set(resource.metadataPath, resource)
		}
		const named = new Set(Arr.map(Arr.fromIterable(tables.mcpEndpoints.values()), (r) => r.name))
		const unnamed = Arr.filter(Rec.keys(resources.endpoints), (name) => !named.has(name))
		if (unnamed.length > 0) {
			return yield* Result.fail(
				`the mount declares resources of no MCP endpoint: ${Arr.join(unnamed, ", ")}`
			)
		}
		return { tables, mcp, metadata }
	})

/**
 * A protected resource's metadata document (RFC 9728 §3.1, §3.2): a GET answers it, 200 and `application/json`, to
 * anyone, before any credential; another method, 405 naming GET.
 */
const metadataAnswer = (request: Request, resource: ProtectedResource): Answer =>
	request.method === "GET"
		? { status: 200, headers: [], body: { kind: "json", json: metadataDocument(resource) } }
		: { status: 405, headers: [["allow", "GET"]], body: { kind: "none" } }

/**
 * A request's route, in this order, each refusal before anything after it runs and before any service is built: a
 * protected resource's metadata path (its document); its path (one an endpoint's segments reach, or an MCP
 * endpoint's, else `route`); its method (the reached endpoint's, POST for an MCP endpoint, else `method`); an MCP
 * endpoint's Origin (an authorized party's or none, else `origin`). An HTTP endpoint's caller is a Clerk session; an
 * MCP endpoint's, at its resource's path, a grant for its resource. An endpoint's input is the members its path binds
 * and, for a POST, its body (serve.ts inputJson).
 */
/** What a module's calls need beyond its endpoints' own: an SQL tool's read on its login's session. */
type Served<S> = S | R.SqlToolDb

const route = <S>(
	routes: Routes<S>,
	serving: Serving<Served<S>>,
	request: Request
): Routed<Served<S>> => {
	const url = new URL(request.url)
	const path = url.pathname
	const described = routes.metadata.get(path)
	if (described !== undefined) {
		return {
			tag: "answered",
			route: unmatched,
			answer: Effect.succeed(metadataAnswer(request, described))
		}
	}
	const parts = pathParts(path)
	const reached = Result.isSuccess(parts) ? routesAt(routes.tables.endpoints, parts.success) : []
	const mcp = routes.mcp.get(path)
	if (reached.length === 0 && mcp === undefined) {
		return {
			tag: "answered",
			route: unmatched,
			answer: refused("route", `no endpoint is at ${path}`)
		}
	}
	if (Result.isSuccess(parts) && Arr.isReadonlyArrayNonEmpty(reached)) {
		const endpoint = Arr.findFirst(reached, (r) => r.endpoint.method === request.method)
		if (endpoint._tag === "None") {
			return {
				tag: "answered",
				route: unmatched,
				answer: methodRefused(
					path,
					Arr.map(reached, (r) => r.endpoint.method)
				)
			}
		}
		const target = endpoint.value
		return {
			tag: "mounted",
			route: {
				tag: "Matched",
				method: target.endpoint.method,
				path: target.endpoint.path,
				role: target.endpoint.role,
				program: target.endpoint.program.name
			},
			challenger: plain,
			serve: (sessions, run) =>
				Effect.gen(function* () {
					const decoded = yield* run(
						sessions.endpoint(request, (payload) => {
							const auth = target.endpoint.authorize(payload)
							return auth.tag === "InputRefused"
								? auth
								: { tag: "Encoded", value: { call: auth.value, principal: payload } }
						}),
						target.slaMillis
					)
					if (decoded.tag === "InputRefused") {
						return yield* notRoleClaims(target.endpoint.role, decoded.fault)
					}
					const etagPrefix = etagPrefixOf(target.contractId, decoded.value.call.viewerHash)
					const parsedIfNoneMatch =
						target.endpoint.cache.kind === "validator"
							? parseIfNoneMatchStamp(request.headers.get("if-none-match"), etagPrefix)
							: ""
					const bodyEffect =
						target.endpoint.body === "emptyOrJson"
							? requestJsonOrEmpty(request, target.endpoint.maxBodyBytes)
							: requestJson(request, target.endpoint.maxBodyBytes)
					const { input, output } = yield* run(
						runAuthorized(
							decoded.value.call,
							inputJson(
								target,
								parts.success,
								url.searchParams,
								request,
								etagPrefix,
								parsedIfNoneMatch,
								bodyEffect
							)
						),
						target.slaMillis
					)
					if (
						serving.onCommit.tag === "Notify" &&
						writeCommitted(target.endpoint.program, output)
					) {
						serving.onCommit.notify({
							login: target.login,
							role: target.endpoint.role,
							program: target.endpoint.program.name,
							method: target.endpoint.method,
							path: target.endpoint.path,
							input: isObject(input) ? input : jsonObject([]),
							output,
							principal: jsonObject(decoded.value.principal.members)
						})
					}
					const baseHeaders: ReadonlyArray<readonly [string, string]> = [
						["cache-control", cacheControlHeader(target.endpoint.cache)],
						...(target.endpoint.method === "GET" ? ([["vary", "authorization"]] as const) : [])
					]
					if (target.endpoint.cache.kind === "validator") {
						const validated = readValidatorResult(output, target.endpoint.cache)
						if (validated !== undefined) {
							const headers: ReadonlyArray<readonly [string, string]> = [
								...baseHeaders,
								["etag", formatWeakEtag(etagPrefix, validated.stamp)]
							]
							if (
								parsedIfNoneMatch !== "" &&
								(validated.matched || validated.stamp === parsedIfNoneMatch)
							) {
								return { status: 304, headers, body: { kind: "none" } } satisfies Answer
							}
							return {
								status: target.endpoint.status,
								headers,
								body: { kind: "json", json: output }
							} satisfies Answer
						}
					}
					return target.endpoint.status === 204
						? ({
								status: 204,
								headers: baseHeaders,
								body: { kind: "none" }
							} satisfies Answer)
						: ({
								status: target.endpoint.status,
								headers: baseHeaders,
								body: { kind: "json", json: output }
							} satisfies Answer)
				})
		}
	}
	if (request.method !== "POST") {
		return { tag: "answered", route: unmatched, answer: methodRefused(path, ["POST"]) }
	}
	if (mcp !== undefined && originAdmitted(request, serving.authorizedParties)) {
		const slaMillis = Arr.max(
			Arr.map(mcp.route.parts, (part) => part.slaMillis),
			Order.Number
		)
		return {
			tag: "mounted",
			route: unmatched,
			challenger: { kind: "resource", resource: mcp.resource },
			serve: (sessions, run) =>
				run(sessions.mcp(request, mcp.resource), slaMillis).pipe(
					Effect.flatMap((payload) => answerMcp(mcp.route, payload, request, run))
				)
		}
	}
	return {
		tag: "answered",
		route: unmatched,
		answer: refused("origin", "the Origin is no authorized party")
	}
}

/**
 * The answers of endpoints modules, one per login: every HTTP endpoint and MCP endpoint the modules list (the MCP
 * endpoints of one name, of every login, as one), each MCP endpoint's protected resource metadata (RFC 9728), and
 * nothing else. The modules' tables and their MCP endpoints' resources (each the one `resources` declares for it,
 * reached at its path) are built here, once, and a module that is no engine's output (serve.ts tablesOf), or a resource
 * configuration that names no canonical resource, throws, so a host over it never starts. A request is routed first
 * (route), answered there before any service is built; a routed one is mounted with its services (Serving.provide): its
 * caller read from its sessions' source as its endpoint admits before any byte of its body is read, then its call or
 * exchange, each call within its own login's SLA on its own login's session, firing `serving.onCommit` only when an
 * HTTP Write commits.
 */
export const answersOf = <S>(
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, S, boolean>>,
	mcpSettings: { readonly [name: string]: string },
	resources: McpResources
): Answers<Served<S>> => {
	const tables = Result.getOrThrowWith(
		tablesOf(modules, mcpSettings),
		(fault) => new Error(`grizzle-edge: the endpoints module is not the engine's: ${fault}`)
	)
	const routes = Result.getOrThrowWith(
		routesOf(tables, resources),
		(fault) => new Error(`grizzle-edge: the MCP endpoints' protected resource: ${fault}`)
	)
	return (request, serving) =>
		Effect.suspend(() => {
			const routed = route(routes, serving, request)
			const base =
				routed.tag === "answered"
					? routed.answer
					: routed
							.serve(serving.sessions, serving.provide)
							.pipe(
								Effect.catch((error) =>
									error.pipe(refusalAnswer(routed.challenger), Effect.succeed)
								)
							)
			return Effect.map(base, (answer): DirectAnswer => ({ ...answer, route: routed.route }))
		})
}

/** The Web handler of a module's answers: each request's answer written as its response. */
export const respondingWith =
	<S>(answers: Answers<S>): Handler<S> =>
	(request, serving) =>
		HttpEffect.toWebHandlerWith<never, HttpServerRequest.HttpServerRequest>(Context.empty())(
			Effect.gen(function* () {
				const source = (yield* Http.HttpServerRequest.HttpServerRequest).source
				if (!(source instanceof Request)) {
					return yield* Effect.die("unreachable: a Web handler's request is a Request")
				}
				return toResponse(yield* answers(source, serving))
			})
		)(request)

/** The Web handler serving endpoints modules, one per login: their answers (answersOf), each written as a response. */
export const handlerOf = <S>(
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, S, boolean>>,
	mcpSettings: { readonly [name: string]: string },
	resources: McpResources
): Handler<Served<S>> => respondingWith(answersOf(modules, mcpSettings, resources))

/** The layer form of a request's services, as Serving.provide: provide it, its construction's failure the call's. */
export const providing =
	<S>(layer: Layer.Layer<S, CallError>) =>
	<A, E>(self: Effect.Effect<A, E, S>): Effect.Effect<A, E | CallError> =>
		Effect.provide(self, layer)

/** Provides an infallible service layer (such as Clerk's cryptography or HTTP client) without widening the error channel. */
export const providingServices =
	<S>(layer: Layer.Layer<S>) =>
	<A, E>(self: Effect.Effect<A, E, S>): Effect.Effect<A, E> =>
		Effect.provide(self, layer)
