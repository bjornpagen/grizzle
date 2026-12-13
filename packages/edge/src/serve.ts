import * as R from "@bjornpagen/grizzle-run"
import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, Record as Rec, Result } from "effect"
import { appCallable, namedSettings, type MountedResource, mountedResource } from "#edge/apps.ts"
import { confirmFieldsFault } from "#edge/confirm.ts"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type {
	EndpointCall,
	Endpoints,
	HttpEndpoint,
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
