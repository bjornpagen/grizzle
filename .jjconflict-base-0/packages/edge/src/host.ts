<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { type JsonObject, writeJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Context, Effect, type Layer, Record as Rec, Result } from "effect"
=======
import type * as R from "@bjornpagen/grizzle-run"
import { type JsonObject, writeJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Context, Effect, type Layer, Order, Record as Rec, Result } from "effect"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import type * as R from "@bjornpagen/grizzle-run"
import { type JsonObject, writeJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Context, Effect, type Layer, Order, Record as Rec, Result } from "effect"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import type * as R from "@bjornpagen/grizzle-run"
import { type JsonObject, writeJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Context, Effect, type Layer, Order, Record as Rec, Result } from "effect"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import type * as R from "@bjornpagen/grizzle-run"
import { type JsonObject, writeJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Context, Effect, type Layer, Order, Record as Rec, Result } from "effect"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { HttpEffect, type HttpServerRequest, HttpServerResponse } from "effect/http"
import * as Http from "effect/http"
import { requestJson } from "#edge/body.ts"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type { Endpoints } from "#edge/generated.ts"
import {
	type Answer,
	answerMcp,
	type Challenger,
	originAdmitted,
	plain,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	refusalAnswer
=======
	refusalAnswer,
	type Runner
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	refusalAnswer,
	type Runner
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	refusalAnswer,
	type Runner
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	refusalAnswer,
	type Runner
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
} from "#edge/mcp.ts"
import {
	metadataDocument,
	type ProtectedResource,
	protectedResource,
	type McpResources
} from "#edge/oauth/resource.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { callEndpoint, type McpRoute, type Tables, tablesOf } from "#edge/serve.ts"
import type { Sessions } from "#edge/sessions.ts"

/**
 * What one request is mounted with: where its session comes from, the origins a browser may call an MCP endpoint from, and the
 * services its calls and its session source need (`S`: the runtime's QueryDb and the call's Deadline, Clerk's
 * cryptography), provided to the request alone.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	callEndpoint,
	inputJson,
	type McpRoute,
	pathParts,
	routesAt,
	type Tables,
	tablesOf
} from "#edge/serve.ts"
import type { Sessions } from "#edge/sessions.ts"

/**
 * What one request is mounted with: where its session comes from, the origins a browser may call an MCP endpoint from, and
 * how each step of it runs (Runner): provided the services it needs (`S`: the runtime's QueryDb of each mounted login,
 * Clerk's cryptography), within the SLA of the login it runs as, a deadline from its own start.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
interface Serving<S> {
	readonly sessions: Sessions<S>
	readonly authorizedParties: ReadonlyArray<string>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly provide: <A, E>(self: Effect.Effect<A, E, S>) => Effect.Effect<A, E | CallError>
=======
	readonly provide: Runner<S>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	readonly provide: Runner<S>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	readonly provide: Runner<S>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	readonly provide: Runner<S>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
	new RequestRefused({ kind, detail }).pipe(refusalAnswer(plain), Effect.succeed)

/**
 * Where a routed request goes, before any service is built: an answer of its own (a refusal, or a protected resource's
 * metadata, which no credential opens); or a mounted call or exchange, its caller verified as its endpoint's credential
 * admits (`verify`), every refusal challenged as its endpoint challenges (`challenger`).
 */
type Routed<S> =
	| { readonly tag: "answered"; readonly answer: Effect.Effect<Answer> }
	| {
			readonly tag: "mounted"
			readonly verify: (sessions: Sessions<S>) => Effect.Effect<JsonObject, RequestRefused, S>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			readonly challenger: Challenger
			readonly answer: (payload: JsonObject) => Effect.Effect<Answer, RequestRefused | CallError, S>
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			readonly slaMillis: number
			readonly challenger: Challenger
			readonly answer: (
				payload: JsonObject,
				run: Runner<S>
			) => Effect.Effect<Answer, RequestRefused | CallError>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	  }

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Whether a path reaches one of a module's endpoints. */
const reachesEndpoint = <S>(tables: Tables<S>, path: string): boolean => {
	const parts = pathParts(path)
	return Result.isSuccess(parts) && routesAt(tables.endpoints, parts.success).length > 0
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			tables.endpoints.has(path) || mcp.has(path) || metadata.has(path)
		for (const route of tables.mcpEndpoints.values()) {
			const name = route.mcp.name
=======
			reachesEndpoint(tables, path) || mcp.has(path) || metadata.has(path)
		for (const route of tables.mcpEndpoints.values()) {
			const name = route.name
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			reachesEndpoint(tables, path) || mcp.has(path) || metadata.has(path)
		for (const route of tables.mcpEndpoints.values()) {
			const name = route.name
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			reachesEndpoint(tables, path) || mcp.has(path) || metadata.has(path)
		for (const route of tables.mcpEndpoints.values()) {
			const name = route.name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			reachesEndpoint(tables, path) || mcp.has(path) || metadata.has(path)
		for (const route of tables.mcpEndpoints.values()) {
			const name = route.name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const named = new Set(
			Arr.map(Arr.fromIterable(tables.mcpEndpoints.values()), (r) => r.mcp.name)
		)
=======
		const named = new Set(Arr.map(Arr.fromIterable(tables.mcpEndpoints.values()), (r) => r.name))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		const named = new Set(Arr.map(Arr.fromIterable(tables.mcpEndpoints.values()), (r) => r.name))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		const named = new Set(Arr.map(Arr.fromIterable(tables.mcpEndpoints.values()), (r) => r.name))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		const named = new Set(Arr.map(Arr.fromIterable(tables.mcpEndpoints.values()), (r) => r.name))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * protected resource's metadata path (its document); its path (an endpoint's or an MCP endpoint's, else `route`); its
 * method (POST, else `method`); an MCP endpoint's Origin (an authorized party's or none, else `origin`). An HTTP
 * endpoint's caller is a Clerk session; an MCP endpoint's, at its resource's path, a grant for its resource.
 */
const route = <S>(routes: Routes<S>, serving: Serving<S>, request: Request): Routed<S> => {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * protected resource's metadata path (its document); its path (one an endpoint's segments reach, or an MCP
 * endpoint's, else `route`); its method (the reached endpoint's, POST for an MCP endpoint, else `method`); an MCP
 * endpoint's Origin (an authorized party's or none, else `origin`). An HTTP endpoint's caller is a Clerk session; an
 * MCP endpoint's, at its resource's path, a grant for its resource. An endpoint's input is the members its path binds
 * and, for a POST, its body (serve.ts inputJson).
 */
/** What a module's calls need beyond its endpoints' own: an SQL tool's read on its login's session. */
export type Served<S> = S | R.SqlToolDb

const route = <S>(
	routes: Routes<S>,
	serving: Serving<Served<S>>,
	request: Request
): Routed<Served<S>> => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const path = new URL(request.url).pathname
	const described = routes.metadata.get(path)
	if (described !== undefined) {
		return { tag: "answered", answer: Effect.succeed(metadataAnswer(request, described)) }
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const endpoint = routes.tables.endpoints.get(path)
	const mcp = routes.mcp.get(path)
	if (endpoint === undefined && mcp === undefined) {
		return { tag: "answered", answer: refused("route", `no endpoint is at ${path}`) }
	}
	if (request.method !== "POST") {
		return { tag: "answered", answer: refused("method", `${path} answers POST alone`) }
	}
	if (endpoint !== undefined) {
		return {
			tag: "mounted",
			verify: (sessions) => sessions.endpoint(request),
			challenger: plain,
			answer: (payload) =>
				callEndpoint(endpoint, payload, requestJson(request, endpoint.endpoint.maxBodyBytes)).pipe(
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const parts = pathParts(path)
	const reached = Result.isSuccess(parts) ? routesAt(routes.tables.endpoints, parts.success) : []
	const mcp = routes.mcp.get(path)
	if (reached.length === 0 && mcp === undefined) {
		return { tag: "answered", answer: refused("route", `no endpoint is at ${path}`) }
	}
	if (Result.isSuccess(parts) && reached.length > 0) {
		const endpoint = Arr.findFirst(reached, (r) => r.endpoint.method === request.method)
		if (endpoint._tag === "None") {
			return {
				tag: "answered",
				answer: refused(
					"method",
					`${path} answers ${Arr.join(
						Arr.map(reached, (r) => r.endpoint.method),
						", "
					)} alone`
				)
			}
		}
		const target = endpoint.value
		return {
			tag: "mounted",
			verify: (sessions) => sessions.endpoint(request),
			slaMillis: target.slaMillis,
			challenger: plain,
			answer: (payload, run) =>
				run(
					callEndpoint(
						target.endpoint,
						payload,
						inputJson(target, parts.success, requestJson(request, target.endpoint.maxBodyBytes))
					),
					target.slaMillis
				).pipe(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					Effect.map((output): Answer => ({
						status: 200,
						headers: [],
						body: { kind: "json", json: output }
					}))
				)
		}
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	if (request.method !== "POST") {
		return { tag: "answered", answer: refused("method", `${path} answers POST alone`) }
	}
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	if (request.method !== "POST") {
		return { tag: "answered", answer: refused("method", `${path} answers POST alone`) }
	}
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	if (request.method !== "POST") {
		return { tag: "answered", answer: refused("method", `${path} answers POST alone`) }
	}
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	if (request.method !== "POST") {
		return { tag: "answered", answer: refused("method", `${path} answers POST alone`) }
	}
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if (mcp !== undefined && originAdmitted(request, serving.authorizedParties)) {
		return {
			tag: "mounted",
			verify: (sessions) => sessions.mcp(request, mcp.resource),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			challenger: { kind: "resource", resource: mcp.resource },
			answer: (payload) => answerMcp(mcp.route, payload, request)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			slaMillis: Arr.max(
				Arr.map(mcp.route.parts, (part) => part.slaMillis),
				Order.Number
			),
			challenger: { kind: "resource", resource: mcp.resource },
			answer: (payload, run) => answerMcp(mcp.route, payload, request, run)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	}
	return { tag: "answered", answer: refused("origin", "the Origin is no authorized party") }
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * The Web handler serving an endpoints module: every HTTP endpoint and MCP endpoint the module lists, each MCP
 * endpoint's protected resource metadata (RFC 9728), and nothing else (docs/edge.md). The module's tables and its MCP
 * endpoints' resources (each the one `resources` declares for it, reached at its path) are built here, once, and a module that is no engine's
 * output (serve.ts tablesOf), or a resource configuration that names no canonical resource, throws, so a host over it
 * never starts. A request is routed first (route), answered there before any service is built; a routed one is mounted
 * with its services (Serving.provide): its caller verified as its endpoint admits before any byte of its body is read,
 * then its call or exchange.
 */
export const handlerOf = <S>(
	module: Endpoints<S>,
	mcpSettings: { readonly [name: string]: string },
	resources: McpResources
): Handler<S> => {
	const tables = Result.getOrThrowWith(
		tablesOf(module, mcpSettings),
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * The Web handler serving endpoints modules, one per login: every HTTP endpoint and MCP endpoint the modules list (the
 * MCP endpoints of one name, of every login, as one), each MCP endpoint's protected resource metadata (RFC 9728), and
 * nothing else. The modules' tables and their MCP endpoints' resources (each the one `resources` declares for it,
 * reached at its path) are built here, once, and a module that is no engine's output (serve.ts tablesOf), or a resource
 * configuration that names no canonical resource, throws, so a host over it never starts. A request is routed first
 * (route), answered there before any service is built; a routed one is mounted with its services (Serving.provide): its
 * caller verified as its endpoint admits before any byte of its body is read, then its call or exchange, each call within
 * its own login's SLA on its own login's session.
 */
export const handlerOf = <S>(
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, S>>,
	mcpSettings: { readonly [name: string]: string },
	resources: McpResources
): Handler<Served<S>> => {
	const tables = Result.getOrThrowWith(
		tablesOf(modules, mcpSettings),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		(fault) => new Error(`grizzle-edge: the endpoints module is not the engine's: ${fault}`)
	)
	const routes = Result.getOrThrowWith(
		routesOf(tables, resources),
		(fault) => new Error(`grizzle-edge: the MCP endpoints' protected resource: ${fault}`)
	)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const appFor = (serving: Serving<S>) =>
=======
	const appFor = (serving: Serving<Served<S>>) =>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	const appFor = (serving: Serving<Served<S>>) =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	const appFor = (serving: Serving<Served<S>>) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	const appFor = (serving: Serving<Served<S>>) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		Effect.gen(function* () {
			const source = (yield* Http.HttpServerRequest.HttpServerRequest).source
			if (!(source instanceof Request)) {
				return yield* Effect.die("unreachable: a Web handler's request is a Request")
			}
			const routed = route(routes, serving, source)
			const answered =
				routed.tag === "answered"
					? yield* routed.answer
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					: yield* serving
							.provide(Effect.flatMap(routed.verify(serving.sessions), routed.answer))
							.pipe(
								Effect.catch((error) =>
									error.pipe(refusalAnswer(routed.challenger), Effect.succeed)
								)
							)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					: yield* serving.provide(routed.verify(serving.sessions), routed.slaMillis).pipe(
							Effect.flatMap((payload) => routed.answer(payload, serving.provide)),
							Effect.catch((error) => error.pipe(refusalAnswer(routed.challenger), Effect.succeed))
						)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
