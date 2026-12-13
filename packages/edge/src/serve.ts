import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, Result, String as Str } from "effect"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type { Endpoints, HttpEndpoint, McpEndpoint, McpTool, McpView } from "#edge/generated.ts"

/** An HTTP endpoint as mounted. */
interface Route<S> {
	readonly endpoint: HttpEndpoint<S>
}

/** An MCP endpoint as mounted: the mcp, its tools by name, each with the endpoint it calls, and its views by URI. */
export interface McpRoute<S> {
	readonly mcp: McpEndpoint
	readonly tools: ReadonlyMap<string, { readonly tool: McpTool; readonly route: Route<S> }>
	readonly views: ReadonlyMap<string, McpView>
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
 * two tools of one name, a tool its MCP endpoint's apps may call (a plain tool, or one whose view's visibility holds `app`)
 * whose program writes, where the MCP endpoint lets its apps only read, a view outside `ui://`, two views of one URI, or a tool rendering a view its MCP endpoint lacks.
 */
export const tablesOf = <S>(module: Endpoints<S>): Result.Result<Tables<S>, string> => {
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
		const views = new Map<string, McpView>()
		for (const view of mcp.views) {
			if (!Str.startsWith("ui://")(view.uri)) {
				return Result.fail(`MCP endpoint ${mcp.name}'s view ${view.uri} is not a ui:// resource`)
			}
			if (views.has(view.uri)) {
				return Result.fail(`MCP endpoint ${mcp.name} holds two views at ${view.uri}`)
			}
			views.set(view.uri, view)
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
				(tool.ui.kind === "plain" || Arr.contains(tool.ui.visibility, "app"))
			) {
				return Result.fail(
					`MCP endpoint ${mcp.name} lets its apps only read, and its tool ${tool.name} writes`
				)
			}
			if (tool.ui.kind === "view" && !views.has(tool.ui.resourceUri)) {
				return Result.fail(
					`MCP endpoint ${mcp.name}'s tool ${tool.name} renders ${tool.ui.resourceUri}, which it holds no view of`
				)
			}
			tools.set(tool.name, { tool, route: endpoint })
		}
		mcpEndpoints.set(path, { mcp: mcp, tools, views })
	}
	return Result.succeed({ login: module.login, endpoints, mcpEndpoints })
}

/**
 * One call of an endpoint for a verified session's payload, its JSON input read by `json`, in this order, each refusal
 * before anything after it runs: the payload authorized as the endpoint's role (its claims decoded, refused as
 * `forbidden`); the body read (`json`); the call (the endpoint's `run`: its input decoded, refused as InputRefused with
 * the member's path, the program run, its output encoded).
 */
export const callEndpoint = <S>(
	target: Route<S>,
	payload: JsonObject,
	json: Effect.Effect<Json, RequestRefused>
): Effect.Effect<Json, RequestRefused | CallError, S> =>
	Effect.gen(function* () {
		const call = target.endpoint.authorize(payload)
		if (call.tag === "InputRefused") {
			return yield* new RequestRefused({
				kind: "forbidden",
				detail: `the session's claims are not role ${target.endpoint.role}'s: ${Arr.join(call.fault.path, ".")} ${call.fault.fault}`
			})
		}
		const body = yield* json
		return yield* call.value.run(body)
	})
