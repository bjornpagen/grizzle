import * as R from "@bjornpagen/grizzle-run"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, Record as Rec, Result } from "effect"
import { appCallable, namedSettings, type MountedResource, mountedResource } from "#edge/apps.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	isObject,
	type Json,
	type JsonObject,
	jsonNumber,
	jsonObject
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, Order, Record as Rec, Result, String as Str } from "effect"
import { appCallable, namedSettings, type MountedResource, mountedResource } from "#edge/apps.ts"
import { notRoleClaims } from "#edge/authorize.ts"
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
import { confirmFieldsFault } from "#edge/confirm.ts"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type {
	EndpointCall,
	Endpoints,
	HttpEndpoint,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	PreparedCall,
	McpEndpoint,
	McpTool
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
	readonly resources: ReadonlyMap<string, MountedResource>
}

/** An endpoints module as mounted: its login, its endpoints by path and its MCP endpoints by path (`/mcp/<name>`). */
export interface Tables<S> {
	readonly login: Endpoints<S>["login"]
	readonly endpoints: ReadonlyMap<string, Route<S>>
	readonly mcpEndpoints: ReadonlyMap<string, McpRoute<S>>
}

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
	const endpoints = new Map<string, Route<S>>()
	for (const endpoint of module.http) {
		if (!Arr.contains(endpoint.program.roles, endpoint.role)) {
			return Result.fail(
				`endpoint ${endpoint.path} calls ${endpoint.program.name}, which role ${endpoint.role} may not run`
			)
		}
		if (endpoints.has(endpoint.path)) {
			return Result.fail(`two endpoints are at ${endpoint.path}`)
		}
		endpoints.set(endpoint.path, { endpoint })
	}
	const mcpEndpoints = new Map<string, McpRoute<S>>()
	for (const mcp of module.mcp) {
		const path = mcpPath(mcp)
		if (endpoints.has(path) || mcpEndpoints.has(path)) {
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
			const endpoint = endpoints.get(tool.endpoint)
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
		mcpEndpoints.set(path, {
			login: module.login.name,
			mcp,
			admission: first.route,
			tools,
			resources
		})
	}
	const named = namedSettings(Arr.flatMap(module.mcp, (mcp) => mcp.resources))
	const unnamed = Arr.filter(Rec.keys(settings), (name) => !named.has(name))
	if (unnamed.length > 0) {
		return Result.fail(`the mount binds settings no app names: ${Arr.join(unnamed, ", ")}`)
	}
	return Result.succeed({ login: module.login, endpoints, mcpEndpoints })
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	McpEndpoint,
	McpSqlTool,
	McpTool,
	PathSegment,
	PreparedCall,
	ToolCall
} from "#edge/generated.ts"

/** An HTTP endpoint as mounted: the endpoint, and its login's SLA, which bounds each of its calls. */
export interface Route<S> {
	readonly endpoint: HttpEndpoint<S>
	readonly slaMillis: number
}

/**
 * One principal's part of a mounted MCP endpoint: one MCP endpoint value of a login's module, its login and the one role
 * every call of it runs as, its login's SLA, what its apps may call, and its admission (the call of its first tool,
 * whose `authorize` decodes the role's claims, as every call of the part's does).
 */
export interface DoorPart<S> {
	readonly login: string
	readonly role: string
	readonly slaMillis: number
	readonly admission: ToolCall<S>
}

/** A tool of a mounted MCP endpoint, with the part (principal) whose role its call runs as. */
export interface DoorTool<S> {
	readonly part: DoorPart<S>
	readonly tool: McpTool<S>
}

/** A read-only SQL tool of a mounted MCP endpoint, with the part whose role its audit runs as. */
export interface DoorSqlTool<S> {
	readonly part: DoorPart<S>
	readonly tool: McpSqlTool<S>
}

/** A resource of a mounted MCP endpoint, with the part that serves it. */
export interface DoorResource<S> {
	readonly part: DoorPart<S>
	readonly resource: MountedResource
}

/**
 * An MCP endpoint as mounted: the MCP endpoints of one name of every mounted login's module, served as one (metis's one
 * staff door over several logins). Each is one principal's part; its tools, SQL tools and resources by name or URI,
 * each with its part, so a tool's call runs as its own part's role on its own login's session and nothing else; the
 * description every part states; the most bytes one request may hold, its parts' largest bound.
 */
export interface McpRoute<S> {
	readonly name: string
	readonly description: string
	readonly maxRequestBytes: number
	readonly parts: Arr.NonEmptyReadonlyArray<DoorPart<S>>
	readonly tools: ReadonlyMap<string, DoorTool<S>>
	readonly sqlTools: ReadonlyMap<string, DoorSqlTool<S>>
	readonly resources: ReadonlyMap<string, DoorResource<S>>
}

/**
 * Mounted endpoints modules: their HTTP endpoints (each reached by its method and its path's segments) and their MCP
 * endpoints by name (each reached at the protected resource its mount declares, host.ts).
 */
export interface Tables<S> {
	readonly endpoints: ReadonlyArray<Route<S>>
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

/** One MCP endpoint value of a login's module: the part it is of its name's mounted MCP endpoint. */
interface McpValue<S> {
	readonly login: R.Login<string, unknown>
	readonly mcp: McpEndpoint<S>
}

/** Whether a call's role may run its program. */
const mayRun = <S>(call: ToolCall<S>): boolean => Arr.contains(call.program.roles, call.role)

/** A call whose program its role may not run, as a fault. */
const roleFault = <S>(call: ToolCall<S>): string =>
	`it calls ${call.program.name}, which role ${call.role} may not run`

/**
 * One MCP endpoint value as a part of its mounted MCP endpoint, its tools, SQL tools and resources each with it, or the
 * first fact that makes it no engine's: a resource of a name it holds twice or that cannot be mounted (apps.ts
 * mountedResource), a tool whose program its role may not run, a tool its apps may call (a plain tool, or one whose
 * view's visibility holds `app`) whose program writes where its apps only read, a confirmation of bad fields or of a
 * read, a tool rendering a view it lacks, no tool, tools of two roles, an SQL tool audited by no write of its role.
 */
const partOf = <S>(
	value: McpValue<S>,
	settings: { readonly [name: string]: string }
): Result.Result<
	{
		readonly part: DoorPart<S>
		readonly tools: ReadonlyArray<McpTool<S>>
		readonly resources: ReadonlyArray<MountedResource>
	},
	string
> => {
	const { login, mcp } = value
	const where = `MCP endpoint ${mcp.name} of login ${login.name}`
	const resources = new Map<string, MountedResource>()
	const names = new Set<string>()
	for (const resource of mcp.resources) {
		if (names.has(resource.name)) {
			return Result.fail(`${where} holds two resources named ${resource.name}`)
		}
		names.add(resource.name)
		const mounted = mountedResource(login.name, resource, settings)
		if (Result.isFailure(mounted)) {
			return Result.fail(`${where}: ${mounted.failure}`)
		}
		resources.set(mounted.success.uri, mounted.success)
	}
	const [first, ...rest] = mcp.tools
	if (first === undefined) {
		return Result.fail(`${where} holds no tool`)
	}
	for (const tool of mcp.tools) {
		if (!mayRun(tool.call)) {
			return Result.fail(`${where}'s tool ${tool.name}: ${roleFault(tool.call)}`)
		}
		if (mcp.appAccess === "reads" && tool.call.program.tag === "Write" && appCallable(tool.ui)) {
			return Result.fail(`${where} lets its apps only read, and its tool ${tool.name} writes`)
		}
		const fieldsFault =
			tool.confirm.kind === "elicit" ? confirmFieldsFault(tool.confirm.fields) : undefined
		if (fieldsFault !== undefined) {
			return Result.fail(`${where}'s tool ${tool.name}: ${fieldsFault}`)
		}
		if (tool.confirm.kind === "elicit" && tool.call.program.tag !== "Write") {
			return Result.fail(`${where}'s tool ${tool.name} asks a confirmation of a read`)
		}
		if (
			tool.ui.kind === "app" &&
			resources.get(`ui://${login.name}/${tool.ui.resource}`)?.kind !== "app"
		) {
			return Result.fail(
				`${where}'s tool ${tool.name} renders ${tool.ui.resource}, which is none of its apps`
			)
		}
	}
	const other = Arr.findFirst(rest, (tool) => tool.call.role !== first.call.role)
	if (other._tag === "Some") {
		return Result.fail(
			`${where} serves role ${first.call.role} and role ${other.value.call.role}: an MCP endpoint is one principal's`
		)
	}
	for (const tool of mcp.sqlTools) {
		if (tool.audit.program.tag !== "Write" || tool.audit.role !== first.call.role) {
			return Result.fail(
				`${where}'s SQL tool ${tool.name} is audited by ${tool.audit.program.name}, which is no write of role ${first.call.role}`
			)
		}
		if (!mayRun(tool.audit)) {
			return Result.fail(`${where}'s SQL tool ${tool.name}'s audit: ${roleFault(tool.audit)}`)
		}
	}
	return Result.succeed({
		part: {
			login: login.name,
			role: first.call.role,
			slaMillis: login.slaMillis,
			admission: first.call
		},
		tools: mcp.tools,
		resources: Arr.fromIterable(resources.values())
	})
}

/**
 * The MCP endpoints of one name, one per principal, mounted as one, or the first fault: a part that is no engine's
 * (partOf), two parts of one login and role, parts stating two descriptions, two tools (or SQL tools) of one name
 * (each name is one tool of one principal: a caller's call names one binding), two resources of one URI.
 */
const doorOf = <S>(
	name: string,
	values: Arr.NonEmptyReadonlyArray<McpValue<S>>,
	settings: { readonly [name: string]: string }
): Result.Result<McpRoute<S>, string> =>
	Result.gen(function* () {
		const parts: Array<DoorPart<S>> = []
		const tools = new Map<string, DoorTool<S>>()
		const sqlTools = new Map<string, DoorSqlTool<S>>()
		const resources = new Map<string, DoorResource<S>>()
		const description = Arr.headNonEmpty(values).mcp.description
		for (const value of values) {
			const mounted = yield* partOf(value, settings)
			const { part } = mounted
			if (Arr.some(parts, (p) => p.login === part.login && p.role === part.role)) {
				return yield* Result.fail(
					`MCP endpoint ${name} holds two parts of login ${part.login}'s role ${part.role}`
				)
			}
			if (value.mcp.description !== description) {
				return yield* Result.fail(`MCP endpoint ${name}'s parts state two descriptions`)
			}
			parts.push(part)
			for (const tool of mounted.tools) {
				if (tools.has(tool.name)) {
					return yield* Result.fail(`MCP endpoint ${name} holds two tools named ${tool.name}`)
				}
				tools.set(tool.name, { part, tool })
			}
			for (const tool of value.mcp.sqlTools) {
				if (tools.has(tool.name) || sqlTools.has(tool.name)) {
					return yield* Result.fail(`MCP endpoint ${name} holds two tools named ${tool.name}`)
				}
				sqlTools.set(tool.name, { part, tool })
			}
			for (const resource of mounted.resources) {
				if (resources.has(resource.uri)) {
					return yield* Result.fail(`MCP endpoint ${name} holds two resources at ${resource.uri}`)
				}
				resources.set(resource.uri, { part, resource })
			}
		}
		const [first, ...more] = parts
		if (first === undefined) {
			return yield* Result.fail(`MCP endpoint ${name} holds no part`)
		}
		return {
			name,
			description,
			maxRequestBytes: Arr.max(
				Arr.map(values, (v) => v.mcp.maxRequestBytes),
				Order.Number
			),
			parts: [first, ...more],
			tools,
			sqlTools,
			resources
		}
	})

/**
 * Endpoints modules' tables, or the first fact that makes them no modules the engine emits, which `mount` throws when
 * it is evaluated, so a host over a broken module never deploys: two modules of one login, an endpoint whose program
 * its role may not run, two endpoints at one path, an MCP endpoint that is no engine's (doorOf), or a setting no app
 * names. The MCP endpoints of one name, of every module, are one mounted MCP endpoint.
 */
export const tablesOf = <S>(
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, S>>,
	settings: { readonly [name: string]: string }
): Result.Result<Tables<S>, string> =>
	Result.gen(function* () {
		const logins = new Set<string>()
		const endpoints: Array<Route<S>> = []
		for (const module of modules) {
			if (logins.has(module.login.name)) {
				return yield* Result.fail(`two modules are login ${module.login.name}'s`)
			}
			logins.add(module.login.name)
			for (const endpoint of module.http) {
				if (!mayRun(endpoint)) {
					return yield* Result.fail(`endpoint ${endpoint.path}: ${roleFault(endpoint)}`)
				}
				const route: Route<S> = { endpoint, slaMillis: module.login.slaMillis }
				const clash = Arr.findFirst(
					endpoints,
					(other) => other.endpoint.method === endpoint.method && overlap(other, route)
				)
				if (clash._tag === "Some") {
					return yield* Result.fail(
						`endpoints ${clash.value.endpoint.method} ${clash.value.endpoint.path} and ${endpoint.method} ${endpoint.path} answer one path`
					)
				}
				endpoints.push(route)
			}
		}
		const values = Arr.flatMap(modules, (module) =>
			Arr.map(module.mcp, (mcp): McpValue<S> => ({ login: module.login, mcp }))
		)
		const mcpEndpoints = new Map<string, McpRoute<S>>()
		for (const [name, named] of Rec.toEntries(Arr.groupBy(values, (v) => v.mcp.name))) {
			mcpEndpoints.set(name, yield* doorOf(name, named, settings))
		}
		const named = namedSettings(Arr.flatMap(values, (v) => v.mcp.resources))
		const unnamed = Arr.filter(Rec.keys(settings), (name) => !named.has(name))
		if (unnamed.length > 0) {
			return yield* Result.fail(`the mount binds settings no app names: ${Arr.join(unnamed, ", ")}`)
		}
		return { endpoints, mcpEndpoints }
	})

/**
 * A verified session's payload authorized as a call's role: its claims decoded, or `forbidden` naming the role and
 * the claim that failed. The one admission of an HTTP call, read before any body (an MCP endpoint's is its parts'
 * admissions, mcp.ts admittedOf).
 */
export const authorized = <S>(
	target: ToolCall<S>,
	payload: JsonObject
): Effect.Effect<EndpointCall<S>, RequestRefused> => {
	const call = target.authorize(payload)
	return call.tag === "InputRefused"
		? Effect.fail(notRoleClaims(target.role, call.fault))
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
		: Effect.succeed(call.value)
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * A call of an endpoint prepared for a verified session's payload, its JSON input read by `json`, in this order, each
 * refusal before anything after it runs: the payload authorized as the endpoint's role (its claims decoded, refused as
 * `forbidden`); the body read (`json`); the input decoded (refused as InputRefused with the member's path). Nothing has
 * run: the prepared call's `run` runs the program.
 */
export const prepareEndpoint = <S>(
	target: Route<S>,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * A call prepared for a verified session's payload, its JSON input read by `json`, in this order, each refusal before
 * anything after it runs: the payload authorized as the call's role (its claims decoded, refused as `forbidden`); the
 * body read (`json`); the input decoded (refused as InputRefused with the member's path). Nothing has run: the
 * prepared call's `run` runs the program.
 */
export const prepareEndpoint = <S>(
	target: ToolCall<S>,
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
	payload: JsonObject,
	json: Effect.Effect<Json, RequestRefused>
): Effect.Effect<PreparedCall<S>, RequestRefused | CallError> =>
	Effect.gen(function* () {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const call = yield* admitted(target, payload)
=======
		const call = yield* authorized(target, payload)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		const call = yield* authorized(target, payload)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		const call = yield* authorized(target, payload)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		const call = yield* authorized(target, payload)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const body = yield* json
		const prepared = call.input(body)
		return prepared.tag === "InputRefused"
			? yield* new R.InputRefused({ fault: prepared.fault })
			: prepared.value
	})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** One call of an endpoint: prepared (prepareEndpoint), then run. */
export const callEndpoint = <S>(
	target: Route<S>,
=======
/** One call: prepared (prepareEndpoint), then run. */
export const callEndpoint = <S>(
	target: ToolCall<S>,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
/** One call: prepared (prepareEndpoint), then run. */
export const callEndpoint = <S>(
	target: ToolCall<S>,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
/** One call: prepared (prepareEndpoint), then run. */
export const callEndpoint = <S>(
	target: ToolCall<S>,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
/** One call: prepared (prepareEndpoint), then run. */
export const callEndpoint = <S>(
	target: ToolCall<S>,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	payload: JsonObject,
	json: Effect.Effect<Json, RequestRefused>
): Effect.Effect<Json, RequestRefused | CallError, S> =>
	Effect.flatMap(prepareEndpoint(target, payload, json), (prepared) => prepared.run)
