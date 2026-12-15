import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { choices } from "#oracle/choice.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import {
	canonical,
	isArray,
	itemsOf,
	type Json,
	jsonObject,
	member,
	parseJson
} from "#oracle/json.ts"
=======
import { OracleError, RunBroken } from "#oracle/errors.ts"
import { canonical, itemsOf, type Json, jsonObject, member, parseJson } from "#oracle/json.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { OracleError, RunBroken } from "#oracle/errors.ts"
import { canonical, itemsOf, type Json, jsonObject, member, parseJson } from "#oracle/json.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { OracleError, RunBroken } from "#oracle/errors.ts"
import { canonical, itemsOf, type Json, jsonObject, member, parseJson } from "#oracle/json.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { OracleError, RunBroken } from "#oracle/errors.ts"
import { canonical, itemsOf, type Json, jsonObject, member, parseJson } from "#oracle/json.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A tool of a catalogue, as the oracle calls it: its name and its input schema. */
interface CatalogueTool {
	readonly name: string
	readonly inputSchema: Json
}

/**
 * A login's MCP catalogue as the reference writes it (v1's live/catalogue.ts McpCatalogue): its login, and its tools,
 * at least one, each its name and its input schema; the whole document, which each tool's schema references resolve in.
 */
export interface Catalogue {
	readonly login: string
	readonly tools: readonly [CatalogueTool, ...ReadonlyArray<CatalogueTool>]
	readonly document: Json
}

/**
 * A catalogue decoded by its shape, or why it is none: a catalogue of no login, of no tool, or a tool of no name or no
 * input schema is refused, never read as a door of nothing to probe, so a run that would compare no tool fails.
 */
export const catalogueOf = (
	document: Json
):
	| { readonly kind: "catalogue"; readonly catalogue: Catalogue }
	| { readonly kind: "refused"; readonly why: string } => {
	const login = Option.getOrUndefined(member(document, "login"))
	if (typeof login !== "string") {
		return { kind: "refused", why: "no login" }
	}
	const tools: Array<CatalogueTool> = []
	const listed = Option.match(member(document, "tools"), {
		onNone: (): ReadonlyArray<Json> => [],
		onSome: itemsOf
	})
	for (const tool of listed) {
		const name = Option.getOrUndefined(member(tool, "name"))
		const inputSchema = member(tool, "inputSchema")
		if (typeof name !== "string" || Option.isNone(inputSchema)) {
			return { kind: "refused", why: "a tool of no name or no input schema" }
		}
		tools.push({ name, inputSchema: inputSchema.value })
	}
	const [first, ...rest] = tools
	return first === undefined
		? { kind: "refused", why: "no tool: an MCP door the oracle would call no tool of" }
		: { kind: "catalogue", catalogue: { login, tools: [first, ...rest], document } }
}

/** The MCP probes of one catalogue (`<schema>/mcp/<login>.json`): lists, an unknown method, each tool called. */
const mcpProbes = (catalogue: Catalogue, claims: Json, seed: number): ReadonlyArray<Probe> => {
	const stream = choices(seed)
	const login = catalogue.login
	return [
		mcpRequest(login, claims, "tools/list", { kind: "method" }, paramsOf([])),
		mcpRequest(login, claims, "resources/list", { kind: "method" }, paramsOf([])),
		mcpRequest(login, claims, "oracle/no-such-method", { kind: "method" }, paramsOf([])),
		...Arr.map(catalogue.tools, (tool) =>
			mcpRequest(
				login,
				claims,
				"tools/call",
				{ kind: "tool", name: tool.name },
				paramsOf([
					["name", tool.name],
					["arguments", draw(catalogue.document, tool.inputSchema, stream, 0, "valid")]
				])
			)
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
	]
}

/** Every MCP catalogue a migrations directory holds, parsed, in path order. */
const cataloguesIn = Effect.fn("cataloguesIn")(function* (migrations: string) {
	const fs = yield* FileSystem.FileSystem
	if (!(yield* fs.exists(migrations))) {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const none: ReadonlyArray<Json> = []
=======
		const none: ReadonlyArray<Catalogue> = []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		const none: ReadonlyArray<Catalogue> = []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		const none: ReadonlyArray<Catalogue> = []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		const none: ReadonlyArray<Catalogue> = []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return none
	}
	const listed = yield* fs.readDirectory(migrations, { recursive: true })
	const files = Arr.sort(
		Arr.filter(listed, (path) => Str.includes("/mcp/")(`/${path}`) && Str.endsWith(".json")(path)),
		Order.String
	)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const read = yield* Effect.forEach(files, (file) =>
		Effect.map(fs.readFileString(`${migrations}/${file}`), parseJson)
	)
	return Arr.flatMap(read, (catalogue) =>
		Option.isSome(catalogue) && !isArray(catalogue.value) ? [catalogue.value] : []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	return yield* Effect.forEach(files, (file) =>
		Effect.gen(function* () {
			const text = yield* fs.readFileString(`${migrations}/${file}`)
			const decoded = Option.match(parseJson(text), {
				onNone: () => ({ kind: "refused" as const, why: "no JSON" }),
				onSome: catalogueOf
			})
			if (decoded.kind === "refused") {
				return yield* new OracleError({
					reason: new RunBroken({ detail: `the MCP catalogue ${file} is none: ${decoded.why}` })
				})
			}
			return decoded.catalogue
		})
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
