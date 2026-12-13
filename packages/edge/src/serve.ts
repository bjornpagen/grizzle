import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, Result, String as Str } from "effect"
import { type CallError, DoorRefused } from "#edge/errors.ts"
import type { Endpoints, HttpEndpoint, McpDoor, McpTool, McpView } from "#edge/generated.ts"

/** An HTTP endpoint as served. */
interface ServedEndpoint<S> {
	readonly endpoint: HttpEndpoint<S>
}

/** An MCP door as served: the door, its tools by name, each with the endpoint it calls, and its views by URI. */
export interface ServedDoor<S> {
	readonly door: McpDoor
	readonly tools: ReadonlyMap<
		string,
		{ readonly tool: McpTool; readonly served: ServedEndpoint<S> }
	>
	readonly views: ReadonlyMap<string, McpView>
}

/** An endpoints module as served: its login, its endpoints by path and its doors by path (`/mcp/<name>`). */
export interface Served<S> {
	readonly login: Endpoints<S>["login"]
	readonly endpoints: ReadonlyMap<string, ServedEndpoint<S>>
	readonly doors: ReadonlyMap<string, ServedDoor<S>>
}

/** A door's path: `/mcp/<name>`. */
const doorPath = (door: McpDoor): string => `/mcp/${door.name}`

/**
 * An endpoints module's tables, or the first fact that makes it no module the engine emits, which `mount` throws when
 * the Worker's module is evaluated, so a Worker over a broken module never deploys: an endpoint whose program its
 * role may not run, two endpoints or doors at one path, a tool naming no endpoint,
 * two tools of one name, a tool its door's apps may call (a plain tool, or one whose view's visibility holds `app`)
 * whose program writes, where the door lets its apps only read, a view outside `ui://`, two views of one URI, or a tool rendering a view its door lacks.
 */
export const served = <S>(module: Endpoints<S>): Result.Result<Served<S>, string> => {
	const endpoints = new Map<string, ServedEndpoint<S>>()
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
	const doors = new Map<string, ServedDoor<S>>()
	for (const door of module.mcp) {
		const path = doorPath(door)
		if (endpoints.has(path) || doors.has(path)) {
			return Result.fail(`two endpoints or doors are at ${path}`)
		}
		const views = new Map<string, McpView>()
		for (const view of door.views) {
			if (!Str.startsWith("ui://")(view.uri)) {
				return Result.fail(`door ${door.name}'s view ${view.uri} is not a ui:// resource`)
			}
			if (views.has(view.uri)) {
				return Result.fail(`door ${door.name} holds two views at ${view.uri}`)
			}
			views.set(view.uri, view)
		}
		const tools = new Map<string, { readonly tool: McpTool; readonly served: ServedEndpoint<S> }>()
		for (const tool of door.tools) {
			const endpoint = endpoints.get(tool.endpoint)
			if (endpoint === undefined) {
				return Result.fail(
					`door ${door.name}'s tool ${tool.name} calls ${tool.endpoint}, which is no endpoint`
				)
			}
			if (tools.has(tool.name)) {
				return Result.fail(`door ${door.name} holds two tools named ${tool.name}`)
			}
			if (
				door.appAccess === "reads" &&
				endpoint.endpoint.program.tag === "Write" &&
				(tool.ui.kind === "plain" || Arr.contains(tool.ui.visibility, "app"))
			) {
				return Result.fail(
					`door ${door.name} lets its apps only read, and its tool ${tool.name} writes`
				)
			}
			if (tool.ui.kind === "view" && !views.has(tool.ui.resourceUri)) {
				return Result.fail(
					`door ${door.name}'s tool ${tool.name} renders ${tool.ui.resourceUri}, which it holds no view of`
				)
			}
			tools.set(tool.name, { tool, served: endpoint })
		}
		doors.set(path, { door, tools, views })
	}
	return Result.succeed({ login: module.login, endpoints, doors })
}

/**
 * One call of an endpoint for a verified session's payload, its JSON input read by `json`, in this order, each refusal
 * before anything after it runs: the payload authorized as the endpoint's role (its claims decoded, refused as
 * `forbidden`); the body read (`json`); the call (the endpoint's `run`: its input decoded, refused as InputRefused with
 * the member's path, the program run, its output encoded).
 */
export const callEndpoint = <S>(
	target: ServedEndpoint<S>,
	payload: JsonObject,
	json: Effect.Effect<Json, DoorRefused>
): Effect.Effect<Json, DoorRefused | CallError, S> =>
	Effect.gen(function* () {
		const call = target.endpoint.authorize(payload)
		if (call.tag === "InputRefused") {
			return yield* new DoorRefused({
				kind: "forbidden",
				detail: `the session's claims are not role ${target.endpoint.role}'s: ${Arr.join(call.fault.path, ".")} ${call.fault.fault}`
			})
		}
		const body = yield* json
		return yield* call.value.run(body)
	})
