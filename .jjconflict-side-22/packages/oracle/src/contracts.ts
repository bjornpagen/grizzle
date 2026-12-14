import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { choices } from "#oracle/choice.ts"
import {
	canonical,
	isArray,
	itemsOf,
	type Json,
	jsonObject,
	member,
	parseJson
} from "#oracle/json.ts"
import { type Hosted, httpFor } from "#oracle/serve.ts"
import { type Answer, exchange, type Request } from "#oracle/workload/call.ts"
import { draw } from "#oracle/workload/draw.ts"
import type { Route } from "#oracle/workload/routes.ts"
import { answerDiffs } from "#oracle/workload/run.ts"

/**
 * The external contracts (the oracle's tier 1 for kept endpoints, held on live hosts): what each side answers at the
 * edges of its HTTP endpoints and on its MCP endpoints, compared answer by answer. HTTP: each route called with a
 * stale wire digest, with none, with a body that is no JSON, and an unknown route; each must be answered alike (its
 * status, content type, and error event with its tag and retry flag). MCP: each endpoint a catalogue in the
 * reference's migrations directory serves, asked at revision 2026-07-28 for its tools, its resources, an unknown
 * method, and each tool called with arguments chosen valid from its input schema.
 */

/** The MCP revision the oracle speaks: the modern, stateless one both sides serve. */
const mcpRevision = "2026-07-28"

/** A probe: what it is, and the request both sides are sent. */
interface Probe {
	readonly what: string
	readonly request: (hosted: Hosted) => Request
}

/** The `grizzle-wire` header a probe sends: a digest it states, or none. */
type WireHeader =
	| { readonly kind: "stated"; readonly digest: string }
	| { readonly kind: "omitted" }

/** The probes of one route's HTTP contract. */
const httpProbes = (route: Route, claims: Json, body: Json): ReadonlyArray<Probe> => {
	const headers = (wire: WireHeader): Readonly<Record<string, string>> => ({
		"content-type": "application/json",
		accept: "text/event-stream",
		"x-oracle-claims": canonical(claims),
		...(wire.kind === "stated" ? { "grizzle-wire": wire.digest } : {})
	})
	const at = (hosted: Hosted) => httpFor(hosted, route.path)
	return [
		{
			what: `${route.operation} with a stale wire digest`,
			request: (hosted) => ({
				ends: route.ends,
				base: at(hosted),
				path: route.path,
				headers: headers({ kind: "stated", digest: Str.repeat(64)("0") }),
				body: canonical(body)
			})
		},
		{
			what: `${route.operation} with no wire digest`,
			request: (hosted) => ({
				ends: route.ends,
				base: at(hosted),
				path: route.path,
				headers: headers({ kind: "omitted" }),
				body: canonical(body)
			})
		},
		{
			what: `${route.operation} with a body that is no JSON`,
			request: (hosted) => ({
				ends: route.ends,
				base: at(hosted),
				path: route.path,
				headers: headers({ kind: "stated", digest: route.wire }),
				body: "{"
			})
		}
	]
}

/** The probe of a route no login serves. */
const unknownRoute = (claims: Json): Probe => ({
	what: "an unknown route",
	request: (hosted) => ({
		ends: "end",
		base: Arr.headNonEmpty(hosted.logins).http,
		path: "/oracle-no-login/oracle-no-role/oracle-no-program",
		headers: {
			"content-type": "application/json",
			accept: "text/event-stream",
			"x-oracle-claims": canonical(claims)
		},
		body: "{}"
	})
})

/** The base of an MCP endpoint of a login on a host: its MCP base and the login. */
const mcpFor = (hosted: Hosted, login: string): string =>
	`${Arr.findFirst(hosted.logins, (entry) => entry.login === login).pipe(
		Option.map((entry) => entry.mcp),
		Option.getOrElse(() => Arr.headNonEmpty(hosted.logins).mcp)
	)}/${login}`

/** What an MCP request names beside its method: nothing, or the tool it calls (its `Mcp-Name`). */
type McpTarget = { readonly kind: "method" } | { readonly kind: "tool"; readonly name: string }

/** A JSON-RPC request of the modern MCP revision, its headers stating what its body does. */
const mcpRequest = (
	login: string,
	claims: Json,
	method: string,
	target: McpTarget,
	params: Json
): Probe => ({
	what: `MCP ${login} ${method}${target.kind === "tool" ? ` ${target.name}` : ""}`,
	request: (hosted) => ({
		ends: "end",
		base: mcpFor(hosted, login),
		path: "",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
			"mcp-protocol-version": mcpRevision,
			"mcp-method": method,
			"x-oracle-claims": canonical(claims),
			...(target.kind === "tool" ? { "mcp-name": target.name } : {})
		},
		body: canonical(
			jsonObject([
				["jsonrpc", "2.0"],
				["id", "oracle"],
				["method", method],
				["params", params]
			])
		)
	})
})

/** The `params` of a modern MCP request: its own, beside the revision its `_meta` states. */
const paramsOf = (members: ReadonlyArray<readonly [string, Json]>): Json =>
	jsonObject([
		...members,
		["_meta", jsonObject([["io.modelcontextprotocol/protocolVersion", mcpRevision]])]
	])

/** The MCP probes of one catalogue (`<schema>/mcp/<login>.json`): lists, an unknown method, each tool called. */
const mcpProbes = (catalogue: Json, claims: Json, seed: number): ReadonlyArray<Probe> => {
	const login = Option.flatMap(member(catalogue, "login"), (l) =>
		typeof l === "string" ? Option.some(l) : Option.none()
	)
	if (Option.isNone(login)) {
		return []
	}
	const stream = choices(seed)
	const listed = member(catalogue, "tools").pipe(
		Option.map(itemsOf),
		Option.getOrElse((): ReadonlyArray<Json> => [])
	)
	const tools = Arr.flatMap(listed, (tool) => {
		const name = member(tool, "name")
		const schema = member(tool, "inputSchema")
		return Option.isSome(name) && typeof name.value === "string" && Option.isSome(schema)
			? [
					mcpRequest(
						login.value,
						claims,
						"tools/call",
						{ kind: "tool", name: name.value },
						paramsOf([
							["name", name.value],
							["arguments", draw(catalogue, schema.value, stream, 0, "valid")]
						])
					)
				]
			: []
	})
	return [
		mcpRequest(login.value, claims, "tools/list", { kind: "method" }, paramsOf([])),
		mcpRequest(login.value, claims, "resources/list", { kind: "method" }, paramsOf([])),
		mcpRequest(login.value, claims, "oracle/no-such-method", { kind: "method" }, paramsOf([])),
		...tools
	]
}

/** Every MCP catalogue a migrations directory holds, parsed, in path order. */
const cataloguesIn = Effect.fn("cataloguesIn")(function* (migrations: string) {
	const fs = yield* FileSystem.FileSystem
	if (!(yield* fs.exists(migrations))) {
		const none: ReadonlyArray<Json> = []
		return none
	}
	const listed = yield* fs.readDirectory(migrations, { recursive: true })
	const files = Arr.sort(
		Arr.filter(listed, (path) => Str.includes("/mcp/")(`/${path}`) && Str.endsWith(".json")(path)),
		Order.String
	)
	const read = yield* Effect.forEach(files, (file) =>
		Effect.map(fs.readFileString(`${migrations}/${file}`), parseJson)
	)
	return Arr.flatMap(read, (catalogue) =>
		Option.isSome(catalogue) && !isArray(catalogue.value) ? [catalogue.value] : []
	)
})

/** Both sides' answers to every probe, compared; a line each difference. */
export const contracts = Effect.fn("contracts")(function* (
	routes: ReadonlyArray<Route>,
	migrations: string,
	claims: readonly [Json, ...ReadonlyArray<Json>],
	seed: number,
	reference: Hosted,
	candidate: Hosted
) {
	const stream = choices(seed)
	const http = Arr.flatMap(routes, (route) =>
		httpProbes(route, stream.pick(claims), draw(route.document, route.body, stream, 0, "valid"))
	)
	const catalogues = yield* cataloguesIn(migrations)
	const mcp = Arr.flatMap(catalogues, (catalogue) =>
		mcpProbes(catalogue, stream.pick(claims), seed)
	)
	const lines: Array<string> = []
	for (const [index, probe] of [...http, unknownRoute(claims[0]), ...mcp].entries()) {
		const r: Answer = yield* exchange(probe.request(reference))
		const c: Answer = yield* exchange(probe.request(candidate))
		for (const line of answerDiffs(index, probe.what, r, c)) {
			lines.push(`contract: ${line}`)
		}
	}
	return lines
})
