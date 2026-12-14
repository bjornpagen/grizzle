import * as R from "@bjornpagen/grizzle-run"
import {
	isObject,
	type Json,
	type JsonObject,
	jsonNumber,
	jsonObject
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, Record as Rec, Result, String as Str } from "effect"
import { appCallable, namedSettings, type MountedResource, mountedResource } from "#edge/apps.ts"
import { confirmFieldsFault } from "#edge/confirm.ts"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type {
	EndpointCall,
	Endpoints,
	HttpEndpoint,
	PreparedCall,
	McpEndpoint,
	McpSqlTool,
	McpTool,
	PathSegment
} from "#edge/generated.ts"

/** An HTTP endpoint as mounted. */
export interface Route<S> {
	readonly endpoint: HttpEndpoint<S>
}

/**
 * An MCP endpoint as mounted: the endpoint, its admission (the endpoint of its first tool: every tool of one MCP
 * endpoint runs as its one role, so that endpoint's claims decoder is the endpoint's), its tools by name, each with the
 * endpoint it calls, and its resources by URI.
 */
export interface McpRoute<S> {
	readonly login: string
	readonly mcp: McpEndpoint
	readonly admission: Route<S>
	readonly tools: ReadonlyMap<string, { readonly tool: McpTool; readonly route: Route<S> }>
	/** Its read-only SQL tools by name, each with the endpoint of its audit, which writes as the endpoint's role. */
	readonly sqlTools: ReadonlyMap<string, { readonly tool: McpSqlTool; readonly audit: Route<S> }>
	readonly resources: ReadonlyMap<string, MountedResource>
}

/**
 * An endpoints module as mounted: its login, its endpoints (each reached by its method and its path's segments), its
 * POST endpoints by their path (what an MCP tool names) and its MCP endpoints by path (`/mcp/<name>`).
 */
export interface Tables<S> {
	readonly login: Endpoints<S>["login"]
	readonly endpoints: ReadonlyArray<Route<S>>
	readonly posted: ReadonlyMap<string, Route<S>>
	readonly mcpEndpoints: ReadonlyMap<string, McpRoute<S>>
}

/** A request path's segments: its text after the leading `/`, split at each `/`, each percent-decoded. */
export const pathParts = (path: string): Result.Result<ReadonlyArray<string>, string> =>
	Result.try({
		try: () => Arr.map(Str.split("/")(Str.slice(1)(path)), decodeURIComponent),
		catch: () => `the path ${path} holds a percent-encoding that decodes to no text`
	})

/** Whether a path's segments reach an endpoint: as many, each literal the same text. */
const reaches = <S>(route: Route<S>, parts: ReadonlyArray<string>): boolean =>
	parts.length === route.endpoint.segments.length &&
	Arr.every(
		Arr.zip(route.endpoint.segments, parts),
		([segment, text]) => segment.kind === "member" || segment.text === text
	)

/** Every endpoint a path's segments reach (one a method, by the mount's check). */
export const routesAt = <S>(
	endpoints: ReadonlyArray<Route<S>>,
	parts: ReadonlyArray<string>
): ReadonlyArray<Route<S>> => Arr.filter(endpoints, (route) => reaches(route, parts))

/** Whether two endpoints' paths reach one path: as many segments, at each two literals of one text or a member. */
const overlap = <S>(a: Route<S>, b: Route<S>): boolean =>
	a.endpoint.segments.length === b.endpoint.segments.length &&
	Arr.every(
		Arr.zip(a.endpoint.segments, b.endpoint.segments),
		([segment, other]) =>
			segment.kind === "member" || other.kind === "member" || segment.text === other.text
	)

/** RFC 8259's number grammar: what a number member's path text must be. */
const numberText = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/

/** A member's path text as its JSON (PathSegment's `json`), or the refusal naming it. */
const memberJson = (segment: PathSegment, text: string): Result.Result<Json, RequestRefused> => {
	if (segment.kind === "literal") {
		return Result.succeed(text)
	}
	switch (segment.json) {
		case "string":
			return Result.succeed(text)
		case "number":
			return numberText.test(text)
				? Result.succeed(jsonNumber(text))
				: Result.fail(
						new RequestRefused({ kind: "input", detail: `${segment.name} is no number: ${text}` })
					)
		case "boolean":
			return text === "true" || text === "false"
				? Result.succeed(text === "true")
				: Result.fail(
						new RequestRefused({ kind: "input", detail: `${segment.name} is no boolean: ${text}` })
					)
	}
}

/** The members a path binds of an endpoint it reaches, each as its JSON. */
const pathMembers = <S>(
	route: Route<S>,
	parts: ReadonlyArray<string>
): Result.Result<ReadonlyArray<readonly [string, Json]>, RequestRefused> =>
	Result.all(
		Arr.flatMap(Arr.zip(route.endpoint.segments, parts), ([segment, text]) =>
			segment.kind === "member"
				? [Result.map(memberJson(segment, text), (json) => [segment.name, json] as const)]
				: []
		)
	)

/**
 * A call's input JSON: a GET's, the members its path binds; a POST's, its body, an object, with the members its path
 * binds (a body holding one of them is refused).
 */
export const inputJson = <S>(
	route: Route<S>,
	parts: ReadonlyArray<string>,
	body: Effect.Effect<Json, RequestRefused>
): Effect.Effect<Json, RequestRefused> =>
	Effect.fromResult(pathMembers(route, parts)).pipe(
		Effect.flatMap((members) => {
			if (route.endpoint.method === "GET") {
				return Effect.succeed(jsonObject(members))
			}
			if (members.length === 0) {
				return body
			}
			return body.pipe(
				Effect.flatMap((json) => {
					if (!isObject(json)) {
						return Effect.fail(
							new RequestRefused({ kind: "input", detail: "the body is no object" })
						)
					}
					const named = Arr.findFirst(members, ([name]) => json.members.has(name))
					return named._tag === "Some"
						? Effect.fail(
								new RequestRefused({
									kind: "input",
									detail: `the body holds ${named.value[0]}, which the path binds`
								})
							)
						: Effect.succeed(jsonObject([...json.members, ...members]))
				})
			)
		})
	)

/** An MCP endpoint's path: `/mcp/<name>`. */
const mcpPath = (mcp: McpEndpoint): string => `/mcp/${mcp.name}`

/**
 * An endpoints module's tables, or the first fact that makes it no module the engine emits, which `mount` throws when
 * the Worker's module is evaluated, so a Worker over a broken module never deploys: an endpoint whose program its
 * role may not run, two endpoints or MCP endpoints at one path, a tool naming no endpoint,
 * two tools of one name, an MCP endpoint of no tool or of tools of two roles, a tool its MCP endpoint's apps may call (a plain tool, or one whose view's visibility holds `app`)
 * whose program writes, where the MCP endpoint lets its apps only read, a view outside `ui://`, two views of one URI, or a tool rendering a view its MCP endpoint lacks.
 */
export const tablesOf = <S>(
	module: Endpoints<S>,
	settings: { readonly [name: string]: string }
): Result.Result<Tables<S>, string> => {
	const endpoints: Array<Route<S>> = []
	const posted = new Map<string, Route<S>>()
	for (const endpoint of module.http) {
		if (!Arr.contains(endpoint.program.roles, endpoint.role)) {
			return Result.fail(
				`endpoint ${endpoint.path} calls ${endpoint.program.name}, which role ${endpoint.role} may not run`
			)
		}
		const route: Route<S> = { endpoint }
		const clash = Arr.findFirst(
			endpoints,
			(other) => other.endpoint.method === endpoint.method && overlap(other, route)
		)
		if (clash._tag === "Some") {
			return Result.fail(
				`endpoints ${clash.value.endpoint.method} ${clash.value.endpoint.path} and ${endpoint.method} ${endpoint.path} answer one path`
			)
		}
		endpoints.push(route)
		if (endpoint.method === "POST") {
			posted.set(endpoint.path, route)
		}
	}
	const answered = (path: string): boolean => {
		const parts = pathParts(path)
		return Result.isSuccess(parts) && routesAt(endpoints, parts.success).length > 0
	}
	const mcpEndpoints = new Map<string, McpRoute<S>>()
	for (const mcp of module.mcp) {
		const path = mcpPath(mcp)
		if (answered(path) || mcpEndpoints.has(path)) {
			return Result.fail(`two endpoints or MCP endpoints are at ${path}`)
		}
		const resources = new Map<string, MountedResource>()
		const names = new Set<string>()
		for (const resource of mcp.resources) {
			if (names.has(resource.name)) {
				return Result.fail(`MCP endpoint ${mcp.name} holds two resources named ${resource.name}`)
			}
			names.add(resource.name)
			const mounted = mountedResource(module.login.name, resource, settings)
			if (Result.isFailure(mounted)) {
				return Result.fail(`MCP endpoint ${mcp.name}: ${mounted.failure}`)
			}
			resources.set(mounted.success.uri, mounted.success)
		}
		const tools = new Map<string, { readonly tool: McpTool; readonly route: Route<S> }>()
		for (const tool of mcp.tools) {
			const endpoint = posted.get(tool.endpoint)
			if (endpoint === undefined) {
				return Result.fail(
					`MCP endpoint ${mcp.name}'s tool ${tool.name} calls ${tool.endpoint}, which is no endpoint`
				)
			}
			if (tools.has(tool.name)) {
				return Result.fail(`MCP endpoint ${mcp.name} holds two tools named ${tool.name}`)
			}
			if (
				mcp.appAccess === "reads" &&
				endpoint.endpoint.program.tag === "Write" &&
				appCallable(tool.ui)
			) {
				return Result.fail(
					`MCP endpoint ${mcp.name} lets its apps only read, and its tool ${tool.name} writes`
				)
			}
			const fieldsFault =
				tool.confirm.kind === "elicit" ? confirmFieldsFault(tool.confirm.fields) : undefined
			if (fieldsFault !== undefined) {
				return Result.fail(`MCP endpoint ${mcp.name}'s tool ${tool.name}: ${fieldsFault}`)
			}
			if (tool.confirm.kind === "elicit" && endpoint.endpoint.program.tag !== "Write") {
				return Result.fail(
					`MCP endpoint ${mcp.name}'s tool ${tool.name} asks a confirmation of a read`
				)
			}
			if (
				tool.ui.kind === "app" &&
				resources.get(`ui://${module.login.name}/${tool.ui.resource}`)?.kind !== "app"
			) {
				return Result.fail(
					`MCP endpoint ${mcp.name}'s tool ${tool.name} renders ${tool.ui.resource}, which is none of its apps`
				)
			}
			tools.set(tool.name, { tool, route: endpoint })
		}
		const [first, ...rest] = Arr.fromIterable(tools.values())
		if (first === undefined) {
			return Result.fail(`MCP endpoint ${mcp.name} holds no tool`)
		}
		const other = Arr.findFirst(
			rest,
			({ route }) => route.endpoint.role !== first.route.endpoint.role
		)
		if (other._tag === "Some") {
			return Result.fail(
				`MCP endpoint ${mcp.name} serves role ${first.route.endpoint.role} and role ${other.value.route.endpoint.role}: an MCP endpoint is one principal's`
			)
		}
		const sqlTools = new Map<string, { readonly tool: McpSqlTool; readonly audit: Route<S> }>()
		for (const tool of mcp.sqlTools) {
			const audit = posted.get(tool.audit)
			if (audit === undefined) {
				return Result.fail(
					`MCP endpoint ${mcp.name}'s SQL tool ${tool.name} is audited by ${tool.audit}, which is no endpoint`
				)
			}
			if (tools.has(tool.name) || sqlTools.has(tool.name)) {
				return Result.fail(`MCP endpoint ${mcp.name} holds two tools named ${tool.name}`)
			}
			if (audit.endpoint.program.tag !== "Write" || audit.endpoint.role !== first.route.endpoint.role) {
				return Result.fail(
					`MCP endpoint ${mcp.name}'s SQL tool ${tool.name} is audited by ${tool.audit}, which is no write of role ${first.route.endpoint.role}`
				)
			}
			sqlTools.set(tool.name, { tool, audit })
		}
		mcpEndpoints.set(path, {
			login: module.login.name,
			mcp,
			admission: first.route,
			tools,
			sqlTools,
			resources
		})
	}
	const named = namedSettings(Arr.flatMap(module.mcp, (mcp) => mcp.resources))
	const unnamed = Arr.filter(Rec.keys(settings), (name) => !named.has(name))
	if (unnamed.length > 0) {
		return Result.fail(`the mount binds settings no app names: ${Arr.join(unnamed, ", ")}`)
	}
	return Result.succeed({ login: module.login, endpoints, posted, mcpEndpoints })
}

/**
 * A verified session's payload authorized as an endpoint's role: its claims decoded, or `forbidden` naming the role and
 * the claim that failed. The one admission of a call and of an MCP endpoint (mcp.ts answerMcp), read before any body.
 */
export const admitted = <S>(
	target: Route<S>,
	payload: JsonObject
): Effect.Effect<EndpointCall<S>, RequestRefused> => {
	const call = target.endpoint.authorize(payload)
	return call.tag === "InputRefused"
		? Effect.fail(
				new RequestRefused({
					kind: "forbidden",
					detail: `the session's claims are not role ${target.endpoint.role}'s: ${Arr.join(call.fault.path, ".")} ${call.fault.fault}`
				})
			)
		: Effect.succeed(call.value)
}

/**
 * A call of an endpoint prepared for a verified session's payload, its JSON input read by `json`, in this order, each
 * refusal before anything after it runs: the payload authorized as the endpoint's role (its claims decoded, refused as
 * `forbidden`); the body read (`json`); the input decoded (refused as InputRefused with the member's path). Nothing has
 * run: the prepared call's `run` runs the program.
 */
export const prepareEndpoint = <S>(
	target: Route<S>,
	payload: JsonObject,
	json: Effect.Effect<Json, RequestRefused>
): Effect.Effect<PreparedCall<S>, RequestRefused | CallError> =>
	Effect.gen(function* () {
		const call = yield* admitted(target, payload)
		const body = yield* json
		const prepared = call.input(body)
		return prepared.tag === "InputRefused"
			? yield* new R.InputRefused({ fault: prepared.fault })
			: prepared.value
	})

/** One call of an endpoint: prepared (prepareEndpoint), then run. */
export const callEndpoint = <S>(
	target: Route<S>,
	payload: JsonObject,
	json: Effect.Effect<Json, RequestRefused>
): Effect.Effect<Json, RequestRefused | CallError, S> =>
	Effect.flatMap(prepareEndpoint(target, payload, json), (prepared) => prepared.run)
