import * as R from "@bjornpagen/grizzle-run"
import {
	isObject,
	type Json,
	type JsonObject,
	jsonNumber,
	jsonObject
} from "@bjornpagen/grizzle-text/json"
import { regex } from "arkregex"
import { Array as Arr, Effect, Order, Record as Rec, Result, String as Str } from "effect"
import { appCallable, namedSettings, type MountedResource, mountedResource } from "#edge/apps.ts"
import { notRoleClaims } from "#edge/authorize.ts"
import { confirmFieldsFault } from "#edge/confirm.ts"
import { type CallError, type EndpointError, RequestRefused } from "#edge/errors.ts"
import type {
	EndpointCall,
	Endpoints,
	HttpEndpoint,
	HttpQueryParam,
	McpEndpoint,
	McpSqlTool,
	McpTool,
	PathSegment,
	PreparedCall,
	ToolCall
} from "#edge/generated.ts"

/** An HTTP endpoint as mounted: its login name, the endpoint, and its login's SLA, which bounds each of its calls. */
interface Route<S> {
	readonly login: string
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
const numberText = regex("^-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$")

/** A scalar wire text read as its JSON (`string`, `number` or `boolean`), or the refusal naming it. */
const scalarJson = (
	name: string,
	kind: "string" | "number" | "boolean",
	text: string
): Result.Result<Json, RequestRefused> => {
	switch (kind) {
		case "string":
			return Result.succeed(text)
		case "number":
			return numberText.test(text)
				? Result.succeed(jsonNumber(text))
				: Result.fail(
						new RequestRefused({ kind: "input", detail: `${name} is no number: ${text}` })
					)
		case "boolean":
			return text === "true" || text === "false"
				? Result.succeed(text === "true")
				: Result.fail(
						new RequestRefused({ kind: "input", detail: `${name} is no boolean: ${text}` })
					)
	}
}

/** A member's path text as its JSON (PathSegment's `json`), or the refusal naming it. */
const memberJson = (segment: PathSegment, text: string): Result.Result<Json, RequestRefused> =>
	segment.kind === "literal" ? Result.succeed(text) : scalarJson(segment.name, segment.json, text)

/** The members a path binds of an endpoint it reaches, each as its JSON. */
const pathMembers = <S>(
	route: Route<S>,
	parts: ReadonlyArray<string>
): Result.Result<ReadonlyArray<readonly [string, Json]>, RequestRefused> => {
	const members = Arr.flatMap(
		Arr.zip(route.endpoint.segments, parts),
		([segment, text]: readonly [PathSegment, string]) =>
			segment.kind === "member"
				? [Result.map(memberJson(segment, text), (json) => [segment.name, json] as const)]
				: []
	)
	return Result.all(members)
}

/** The members a URL query string binds of an endpoint it reaches, each as its JSON. */
const queryMembers = <S>(
	route: Route<S>,
	searchParams: URLSearchParams
): Result.Result<ReadonlyArray<readonly [string, Json]>, RequestRefused> => {
	const decodeOne = (
		param: HttpQueryParam
	): Result.Result<readonly [string, Json], RequestRefused> => {
		const values = searchParams.getAll(param.name)
		if (values.length > 1) {
			return Result.fail(
				new RequestRefused({
					kind: "input",
					detail: `query parameter ${param.name} appears twice`
				})
			)
		}
		const raw = values[0]
		if (raw !== undefined) {
			return Result.map(
				scalarJson(param.name, param.json, raw),
				(json) => [param.param, json] as const
			)
		}
		if (param.presence.kind === "required") {
			return Result.fail(
				new RequestRefused({
					kind: "input",
					detail: `query parameter ${param.name} is missing`
				})
			)
		}
		return Result.map(
			scalarJson(param.name, param.json, param.presence.value),
			(json) => [param.param, json] as const
		)
	}
	return Result.all(Arr.map(route.endpoint.query, decodeOne))
}

/**
 * A call's input JSON: a GET's (`body === "none"`), the members its path and query bind; a write's, its body, an
 * object, merged with the members its path and query bind (a body holding any of them is refused).
 */
export const inputJson = <S>(
	route: Route<S>,
	parts: ReadonlyArray<string>,
	searchParams: URLSearchParams,
	body: Effect.Effect<Json, RequestRefused>
): Effect.Effect<Json, RequestRefused> =>
	pathMembers(route, parts).pipe(
		Result.flatMap((fromPath) =>
			Result.map(queryMembers(route, searchParams), (fromQuery) => [...fromPath, ...fromQuery])
		),
		Effect.fromResult,
		Effect.flatMap((members) => {
			if (route.endpoint.body === "none") {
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
									detail: `the body holds ${named.value[0]}, which the path or query binds`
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
	const [firstTool, ...restTools] = mcp.tools
	const [firstSql] = mcp.sqlTools
	const admission =
		firstTool !== undefined ? firstTool.call : firstSql !== undefined ? firstSql.audit : undefined
	if (admission === undefined) {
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
	const other = Arr.findFirst(restTools, (tool) => tool.call.role !== admission.role)
	if (other._tag === "Some") {
		return Result.fail(
			`${where} serves role ${admission.role} and role ${other.value.call.role}: an MCP endpoint is one principal's`
		)
	}
	for (const tool of mcp.sqlTools) {
		if (tool.audit.program.tag !== "Write" || tool.audit.role !== admission.role) {
			return Result.fail(
				`${where}'s SQL tool ${tool.name} is audited by ${tool.audit.program.name}, which is no write of role ${admission.role}`
			)
		}
		if (!mayRun(tool.audit)) {
			return Result.fail(`${where}'s SQL tool ${tool.name}'s audit: ${roleFault(tool.audit)}`)
		}
	}
	return Result.succeed({
		part: {
			login: login.name,
			role: admission.role,
			slaMillis: login.slaMillis,
			admission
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
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, S, boolean>>,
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
			const anyAttested =
				Arr.some(module.http, (ep) => ep.readsAttestation) ||
				Arr.some(
					module.mcp,
					(mcp) =>
						Arr.some(mcp.tools, (t) => t.call.readsAttestation) ||
						Arr.some(mcp.sqlTools, (t) => t.audit.readsAttestation)
				)
			if (module.readsAttestation !== anyAttested) {
				return yield* Result.fail(
					`login ${module.login.name}'s module states readsAttestation ${String(module.readsAttestation)}, which disagrees with its endpoints`
				)
			}
			for (const endpoint of module.http) {
				if (!mayRun(endpoint)) {
					return yield* Result.fail(`endpoint ${endpoint.path}: ${roleFault(endpoint)}`)
				}
				const route: Route<S> = {
					login: module.login.name,
					endpoint,
					slaMillis: module.login.slaMillis
				}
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
const authorized = <S>(
	target: ToolCall<S>,
	payload: JsonObject
): Effect.Effect<EndpointCall<S>, RequestRefused> => {
	const call = target.authorize(payload)
	return call.tag === "InputRefused"
		? Effect.fail(notRoleClaims(target.role, call.fault))
		: Effect.succeed(call.value)
}

/**
 * An already-authorized call prepared with its JSON input read by `json`: the body read (`json`), then the input
 * decoded (refused as InputRefused with the member's path). Nothing has run: the prepared call's `run` runs the
 * program.
 */
const prepareAuthorized = <S>(
	call: EndpointCall<S>,
	json: Effect.Effect<Json, RequestRefused>
): Effect.Effect<PreparedCall<S>, RequestRefused | CallError> =>
	Effect.gen(function* () {
		const body = yield* json
		const prepared = call.input(body)
		return prepared.tag === "InputRefused"
			? yield* new R.InputRefused({ fault: prepared.fault })
			: prepared.value
	})

/**
 * A call prepared for a verified session's payload, its JSON input read by `json`, in this order, each refusal before
 * anything after it runs: the payload authorized as the call's role (its claims decoded, refused as `forbidden`); the
 * body read (`json`); the input decoded (refused as InputRefused with the member's path). Nothing has run: the
 * prepared call's `run` runs the program.
 */
export const prepareEndpoint = <S>(
	target: ToolCall<S>,
	payload: JsonObject,
	json: Effect.Effect<Json, RequestRefused>
): Effect.Effect<PreparedCall<S>, RequestRefused | CallError> =>
	Effect.flatMap(authorized(target, payload), (call) => prepareAuthorized(call, json))

/** One already-authorized call: its input read and prepared, then run, returning both input JSON and output JSON. */
export const runAuthorized = <S>(
	call: EndpointCall<S>,
	json: Effect.Effect<Json, RequestRefused>
): Effect.Effect<
	{ readonly input: Json; readonly output: Json },
	RequestRefused | EndpointError,
	S
> =>
	Effect.gen(function* () {
		const input = yield* json
		const prepared = call.input(input)
		if (prepared.tag === "InputRefused") {
			return yield* new R.InputRefused({ fault: prepared.fault })
		}
		const output = yield* prepared.value.run
		return { input, output }
	})

/** One call: prepared (prepareEndpoint), then run. */
export const callEndpoint = <S>(
	target: ToolCall<S>,
	payload: JsonObject,
	json: Effect.Effect<Json, RequestRefused>
): Effect.Effect<Json, RequestRefused | EndpointError, S> =>
	Effect.flatMap(prepareEndpoint(target, payload, json), (prepared) => prepared.run)
