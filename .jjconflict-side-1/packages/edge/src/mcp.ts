<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import * as R from "@bjornpagen/grizzle-run"
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import {
	isArray,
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
	isObject,
	type Json,
	type JsonNumber,
	type JsonObject,
	jsonArray,
	jsonNull,
	jsonNumber,
	jsonObject,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { regex } from "arkregex"
import { Array as Arr, Effect } from "effect"
import { toolUi } from "#edge/apps.ts"
import { requestJson } from "#edge/body.ts"
import {
	confirmAnswered,
	confirmMessage,
	confirmSchema,
	confirmationOf,
	formElicitation
} from "#edge/confirm.ts"
import { type CallError, RequestRefused, errorJson, statusOf } from "#edge/errors.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import type { McpTool } from "#edge/generated.ts"
import { type ChallengeError, challenge, type ProtectedResource } from "#edge/oauth/resource.ts"
import { admitted, type McpRoute, prepareEndpoint, type Route } from "#edge/serve.ts"
=======
import type { McpSqlTool } from "#edge/generated.ts"
=======
import type { EndpointCall, McpSqlTool } from "#edge/generated.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import type { EndpointCall, McpSqlTool } from "#edge/generated.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import type { EndpointCall, McpSqlTool } from "#edge/generated.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { type ChallengeError, challenge, type ProtectedResource } from "#edge/oauth/resource.ts"
import {
	callEndpoint,
	type DoorPart,
	type DoorResource,
	type DoorSqlTool,
	type DoorTool,
	type McpRoute,
	prepareEndpoint
} from "#edge/serve.ts"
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

/** An answer as data: its status, its headers and its JSON body, or none (a 202). */
export interface Answer {
	readonly status: number
	readonly headers: ReadonlyArray<readonly [string, string]>
	readonly body: { readonly kind: "json"; readonly json: Json } | { readonly kind: "none" }
}

/** The modern revision an MCP endpoint speaks statelessly (MCP 2026-07-28, basic/versioning). */
const modernRevision = "2026-07-28"

/**
 * Every revision an MCP endpoint speaks: 2026-07-28 statelessly, and the 2025 revisions after `initialize`, for plain tool
 * calls alone, since some Claude connections still open with `initialize` (Claude's connector docs).
 */
type Revision = typeof modernRevision | "2025-11-25" | "2025-06-18"

/** The 2025 revisions, newest first, which `initialize` negotiates. */
const initializedRevisions = ["2025-11-25", "2025-06-18"] as const satisfies ReadonlyArray<Revision>

/** How a revision is spoken: statelessly, every request carrying its metadata, or after an `initialize` handshake. */
type Era = "stateless" | "initialized"

const eraOf = (revision: Revision): Era => {
	switch (revision) {
		case "2026-07-28":
			return "stateless"
		case "2025-11-25":
		case "2025-06-18":
			return "initialized"
	}
}

/**
 * The revision a request's MCP-Protocol-Version header states: one the MCP endpoint speaks; none stated, which a 2025 client's
 * `initialize` sends, read as the newest 2025 revision (the handshake negotiates the client's); or another, refused.
 */
const revisionOf = (header: string | null): Revision | undefined =>
	header === null
		? initializedRevisions[0]
		: header === modernRevision || header === "2025-11-25" || header === "2025-06-18"
			? header
			: undefined

/** The MCP Apps extension's identifier (ext-apps specification 2026-01-26). */
const appsExtension = "io.modelcontextprotocol/ui"

/** JSON-RPC and MCP error codes an MCP endpoint answers with (JSON-RPC 2.0; MCP 2026-07-28 schema). */
const codes = {
	invalidRequest: -32600,
	methodNotFound: -32601,
	invalidParams: -32602,
	headerMismatch: -32020,
	unsupportedVersion: -32022,
	missingCapability: -32021
} as const

/** A JSON-RPC request's id. */
type Id = string | JsonNumber

/** A JSON-RPC message the MCP endpoint was sent: a request, with its id, or a notification, which has none. */
type Message =
	| {
			readonly kind: "request"
			readonly id: Id
			readonly method: string
			readonly params: JsonObject
	  }
	| { readonly kind: "notification"; readonly method: string; readonly params: JsonObject }

/** Which request an error answers: one by its id, or none the MCP endpoint could read. */
type Answering = { readonly kind: "request"; readonly id: Id } | { readonly kind: "unread" }

const answer = (status: number, value: Json, headers: Answer["headers"]): Answer => ({
	status,
	headers,
	body: { kind: "json", json: value }
})

const code = (n: number): JsonNumber => jsonNumber(String(n))

const rpcError = (
	status: number,
	to: Answering,
	errorCode: number,
	message: string,
	data: JsonObject | null
): Answer =>
	answer(
		status,
		jsonObject([
			["jsonrpc", "2.0"],
			["id", to.kind === "request" ? to.id : jsonNull],
			[
				"error",
				jsonObject([
					["code", code(errorCode)],
					["message", message],
					...(data === null ? [] : [["data", data] as const])
				])
			]
		]),
		[]
	)

const rpcResult = (id: Id, result: JsonObject): Answer =>
	answer(
		200,
		jsonObject([
			["jsonrpc", "2.0"],
			["id", id],
			["result", result]
		]),
		[]
	)

/**
 * Who challenges a refused credential (RFC 6750 §3): an HTTP endpoint, with a plain Bearer challenge; or an MCP
 * endpoint, an OAuth 2.1 protected resource, whose every challenge names its metadata and its scopes (RFC 9728 §5.1;
 * MCP 2026-07-28 basic/authorization).
 */
export type Challenger =
	| { readonly kind: "plain" }
	| { readonly kind: "resource"; readonly resource: ProtectedResource }

/** The plain challenger, an HTTP endpoint's. */
export const plain: Challenger = { kind: "plain" }

/**
 * An HTTP refusal: its status and its error, with a Bearer challenge on a refused credential (RFC 6750 §3.1: none where
 * no token came, `invalid_token` where one was refused, `insufficient_scope` where a grant lacks a scope) and `Allow`
 * on a 405.
 */
export const refusalAnswer =
	(challenger: Challenger) =>
	(error: RequestRefused | CallError): Answer =>
		answer(statusOf(error), errorJson(error), challengeOf(challenger, error))

/** A Bearer challenge of `error`, by its challenger. */
const bearerChallenge = (challenger: Challenger, error: ChallengeError): Answer["headers"] => {
	switch (challenger.kind) {
		case "plain":
			return [["www-authenticate", error === "none" ? "Bearer" : `Bearer error="${error}"`]]
		case "resource":
			return [["www-authenticate", challenge(challenger.resource, error)]]
	}
}

const challengeOf = (
	challenger: Challenger,
	error: RequestRefused | CallError
): Answer["headers"] => {
	if (error._tag !== "RequestRefused") {
		return []
	}
	switch (error.kind) {
		case "noToken":
			return bearerChallenge(challenger, "none")
		case "unauthenticated":
		case "tokenExpired":
			return bearerChallenge(challenger, "invalid_token")
		case "insufficientScope":
			return bearerChallenge(challenger, "insufficient_scope")
		case "method":
			return [["allow", "POST"]]
		case "route":
		case "origin":
		case "forbidden":
		case "verifierUnavailable":
		case "inputTooLarge":
		case "input":
			return []
	}
}

const isId = (id: Json): id is Id =>
	typeof id === "string" || (typeof id === "object" && id.tag === "JsonNumber")

/** A body's JSON-RPC message, or none. */
const messageOf = (body: Json): Message | undefined => {
	if (!isObject(body) || body.members.get("jsonrpc") !== "2.0") {
		return undefined
	}
	const method = body.members.get("method")
	const params = body.members.get("params") ?? jsonObject([])
	const id = body.members.get("id")
	if (typeof method !== "string" || !isObject(params)) {
		return undefined
	}
	if (id === undefined) {
		return { kind: "notification", method, params }
	}
	return isId(id) ? { kind: "request", id, method, params } : undefined
}

const sentinel = regex("^=\\?base64\\?([A-Za-z0-9+/=]*)\\?=$")

const base64Alphabet = regex("^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$")

/** The bytes a Base64 text spells (RFC 4648 section 4, padded), or none where it is not one. */
const base64Bytes = (text: string): Uint8Array | undefined =>
	base64Alphabet.test(text) ? Uint8Array.fromBase64(text) : undefined

/** A header's value with MCP's Base64 sentinel decoded (`=?base64?...?=`, MCP 2026-07-28 streamable-http). */
const headerValue = (raw: string): string | undefined => {
	const encoded = sentinel.exec(raw)?.[1]
	if (encoded === undefined) {
		return raw
	}
	const bytes = base64Bytes(encoded)
	return bytes === undefined ? undefined : utf8Text(bytes)
}

/**
 * The first way a modern request's headers do not mirror its body (MCP 2026-07-28 "Server Validation"):
 * `MCP-Protocol-Version` against `_meta`'s protocol version, `Mcp-Method` against the method, and `Mcp-Name` (its
 * Base64 sentinel decoded) against the tool's name or the resource's URI where the method names one; or none.
 */
const headerMismatch = (request: Request, message: Message): string | undefined => {
	const meta = message.params.members.get("_meta") ?? jsonNull
	if (
		!isObject(meta) ||
		meta.members.get("io.modelcontextprotocol/protocolVersion") !== modernRevision
	) {
		return "MCP-Protocol-Version does not match _meta's io.modelcontextprotocol/protocolVersion"
	}
	if (request.headers.get("mcp-method") !== message.method) {
		return "Mcp-Method does not match the method"
	}
	const nameMember =
		message.method === "tools/call"
			? "name"
			: message.method === "resources/read"
				? "uri"
				: undefined
	if (nameMember === undefined) {
		return undefined
	}
	const header = request.headers.get("mcp-name")
	const named = message.params.members.get(nameMember)
	return header !== null && typeof named === "string" && headerValue(header) === named
		? undefined
		: "Mcp-Name does not match the body's name or uri"
}

const strings = (values: ReadonlyArray<string>): Json => jsonArray(values)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** An MCP endpoint's tools as `tools/list` lists them, each with its MCP Apps view where it renders one. */
const toolList = <S>(route: McpRoute<S>): Json =>
	jsonArray(
		Arr.map(Arr.fromIterable(route.tools.values()), ({ tool, route: target }) =>
			jsonObject([
				["name", tool.name],
				["description", target.endpoint.description],
				["inputSchema", target.endpoint.inputSchema],
				["outputSchema", target.endpoint.outputSchema],
				...toolUi(route.login, tool.ui)
			])
		)
	)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * An SQL tool as `tools/list` lists it: its statements (at least one text), each a statement that returns rows, run
 * read-only as its login, its answer each statement's columns, its rows that fit its budget and how many it left out.
 */
const sqlToolListing = <S>(tool: McpSqlTool<S>): Json =>
	jsonObject([
		["name", tool.name],
		[
			"description",
			`Read-only SQL as ${tool.login}: each statement one query that returns rows, over what that login may read. Answers each statement's columns, its rows as JSON arrays of their cells' texts while they fit ${String(tool.budget)} characters, and how many rows it left out. Every call is audited first.`
		],
		[
			"inputSchema",
			jsonObject([
				["type", "object"],
				[
					"properties",
					jsonObject([
						[
							"statements",
							jsonObject([
								["type", "array"],
								["items", jsonObject([["type", "string"]])],
								["minItems", jsonNumber("1")]
							])
						]
					])
				],
				["required", jsonArray(["statements"])],
				["additionalProperties", false]
			])
		]
	])

/** A caller's admitted tools as `tools/list` lists them, each with its MCP Apps view where it renders one, then its SQL tools. */
const toolList = <S>(admitted: Admitted<S>): Json =>
	jsonArray([
		...Arr.map(Arr.fromIterable(admitted.tools.values()), ({ part, tool }) =>
			jsonObject([
				["name", tool.name],
				["description", tool.title],
				["inputSchema", tool.call.inputSchema],
				["outputSchema", tool.call.outputSchema],
				...toolUi(part.login, tool.ui)
			])
		),
		...Arr.map(Arr.fromIterable(admitted.sqlTools.values()), ({ tool }) => sqlToolListing(tool))
	])

/**
 * How a request's calls run: each provided the host's services and run within `slaMillis` from its start, its login's
 * SLA (a call never runs under another login's deadline or session: its call's `authorize` fixes its principal, whose
 * login names the session the runtime leases, R.QueryDb).
 */
export type Runner<S> = <A, E>(
	self: Effect.Effect<A, E, S | R.Deadline>,
	slaMillis: number
) => Effect.Effect<A, E | CallError>

/**
 * What one caller is admitted to at an MCP endpoint, decided once per request before its body is read, and the only
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * thing tools/list, tools/call, resources/list, resources/read and a confirmation read: the tools and SQL tools of
 * each part whose role's claims the caller's payload decodes; the app resources an admitted tool renders; the text
 * resources of a part with an admitted tool. A tool outside it is answered as no tool at all.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * thing tools/list, tools/call, resources/list, resources/read and a confirmation read: of each part whose role's
 * claims the caller's payload decodes, the tools whose program, and the SQL tools whose audit, the caller's verdicts
 * admit (R.admittedAll: the gates evaluated on the database, under its clock, never on the host); the app resources an
 * admitted tool renders; the text resources of a part with an admitted tool. A tool outside it is answered as no tool at
 * all, so a confirmation is asked only of a caller its gates admit.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
export interface Admitted<S> {
	readonly tools: ReadonlyMap<string, DoorTool<S>>
	readonly sqlTools: ReadonlyMap<string, DoorSqlTool<S>>
	readonly resources: ReadonlyMap<string, DoorResource<S>>
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** Whether a part's role's claims decode from a verified payload. */
const decodes = <S>(part: DoorPart<S>, payload: JsonObject): boolean =>
	part.admission.authorize(payload).tag === "Encoded"

/**
 * What a verified payload is admitted to at an MCP endpoint (Admitted), or `forbidden` when it is admitted to nothing,
 * so a caller no principal of the endpoint admits learns not even its tools.
 */
export const admittedOf = <S>(
	door: McpRoute<S>,
	payload: JsonObject
): Effect.Effect<Admitted<S>, RequestRefused> => {
	const parts = new Set(Arr.filter(door.parts, (part) => decodes(part, payload)))
	const tools = new Map(Arr.filter(Arr.fromIterable(door.tools), ([, t]) => parts.has(t.part)))
	const sqlTools = new Map(
		Arr.filter(Arr.fromIterable(door.sqlTools), ([, t]) => parts.has(t.part))
	)
	const rendered = new Set(
		Arr.flatMap(Arr.fromIterable(tools.values()), ({ part, tool }) =>
			tool.ui.kind === "app" ? [`ui://${part.login}/${tool.ui.resource}`] : []
		)
	)
	const serving = new Set(Arr.map([...tools.values(), ...sqlTools.values()], (t) => t.part))
	const resources = new Map(
		Arr.filter(Arr.fromIterable(door.resources), ([uri, { part, resource }]) =>
			resource.kind === "app" ? rendered.has(uri) : serving.has(part)
		)
	)
	return tools.size + sqlTools.size === 0
		? Effect.fail(
				new RequestRefused({
					kind: "forbidden",
					detail: `the session's claims admit no tool of MCP endpoint ${door.name}`
				})
			)
		: Effect.succeed({ tools, sqlTools, resources })
}
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The parts whose role's claims a verified payload decodes, each with its authorized call. */
const decoded = <S>(
	door: McpRoute<S>,
	payload: JsonObject
): ReadonlyArray<readonly [DoorPart<S>, EndpointCall<S>]> =>
	Arr.flatMap(door.parts, (part) => {
		const call = part.admission.authorize(payload)
		return call.tag === "Encoded" ? [[part, call.value] as const] : []
	})

/**
 * What a verified payload is admitted to at an MCP endpoint (Admitted): each decoded part's verdicts read once, its
 * login's admission statement on its login's session within its login's SLA, every part at once; or `forbidden` when it
 * is admitted to nothing, so a caller no principal's gates admit learns not even its tools.
 */
export const admittedOf = <S>(
	door: McpRoute<S>,
	payload: JsonObject,
	run: Runner<S>
): Effect.Effect<Admitted<S>, RequestRefused | CallError> =>
	Effect.gen(function* () {
		const verdicts = new Map(
			yield* Effect.forEach(
				decoded(door, payload),
				([part, call]) => Effect.map(run(call.admitted, part.slaMillis), (v) => [part, v] as const),
				{ concurrency: "unbounded" }
			)
		)
		const admits = (part: DoorPart<S>, program: string): Effect.Effect<boolean> => {
			const of = verdicts.get(part)
			if (of === undefined) {
				return Effect.succeed(false)
			}
			const verdict = of.get(program)
			return verdict === undefined
				? Effect.die(
						`grizzle-edge: role ${part.role}'s admission states no verdict of its program ${program}`
					)
				: Effect.succeed(verdict.tag === "Admitted")
		}
		const tools = new Map(
			yield* Effect.filter(Arr.fromIterable(door.tools), ([, t]) =>
				admits(t.part, t.tool.call.program.name)
			)
		)
		const sqlTools = new Map(
			yield* Effect.filter(Arr.fromIterable(door.sqlTools), ([, t]) =>
				admits(t.part, t.tool.audit.program.name)
			)
		)
		const rendered = new Set(
			Arr.flatMap(Arr.fromIterable(tools.values()), ({ part, tool }) =>
				tool.ui.kind === "app" ? [`ui://${part.login}/${tool.ui.resource}`] : []
			)
		)
		const serving = new Set(Arr.map([...tools.values(), ...sqlTools.values()], (t) => t.part))
		const resources = new Map(
			Arr.filter(Arr.fromIterable(door.resources), ([uri, { part, resource }]) =>
				resource.kind === "app" ? rendered.has(uri) : serving.has(part)
			)
		)
		return tools.size + sqlTools.size === 0
			? yield* new RequestRefused({
					kind: "forbidden",
					detail: `the session's claims admit no tool of MCP endpoint ${door.name}`
				})
			: { tools, sqlTools, resources }
	})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

const capabilities = (): JsonObject =>
	jsonObject([
		["tools", jsonObject([])],
		["resources", jsonObject([])],
		["extensions", jsonObject([[appsExtension, jsonObject([])]])]
	])

const supported = (): Json => strings([modernRevision, ...initializedRevisions])

/**
 * One request to an MCP route, after its method (POST) and Origin are admitted and its session verified (a 401
 * otherwise, before the body is read), and its session's claims decoded as the endpoint's role (a 403 otherwise, before
 * the body is read, whatever the method, so a caller the principal refuses learns not even its tools): its body, at most the MCP endpoint's bound, read as one JSON-RPC message and answered
 * in its revision (Revision): 2026-07-28 statelessly, its headers checked against its body; a 2025 revision as
 * `initialize` negotiated it, with no session, for plain tool calls. Another revision is refused naming those spoken. A tool's call is its endpoint's call (serve.ts callEndpoint); a call's failure is the
 * tool's result, `isError` set, its structured content the error; a session's failure is the HTTP 401.
 */
export const answerMcp = <S>(
	route: McpRoute<S>,
	payload: JsonObject,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	request: Request
): Effect.Effect<Answer, never, S> =>
	Effect.gen(function* () {
		yield* admitted(route.admission, payload)
		const header = request.headers.get("mcp-protocol-version")
		const body = yield* requestJson(request, route.mcp.maxRequestBytes)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	request: Request,
	run: Runner<S | R.SqlToolDb>
): Effect.Effect<Answer> =>
	Effect.gen(function* () {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		const admitted = yield* admittedOf(route, payload)
		const header = request.headers.get("mcp-protocol-version")
		const body = yield* requestJson(request, route.maxRequestBytes)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		const admitted = yield* admittedOf(route, payload, run)
		const header = request.headers.get("mcp-protocol-version")
		const body = yield* requestJson(request, route.maxRequestBytes)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		const admitted = yield* admittedOf(route, payload, run)
		const header = request.headers.get("mcp-protocol-version")
		const body = yield* requestJson(request, route.maxRequestBytes)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		const admitted = yield* admittedOf(route, payload, run)
		const header = request.headers.get("mcp-protocol-version")
		const body = yield* requestJson(request, route.maxRequestBytes)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const message = messageOf(body)
		if (message === undefined) {
			return rpcError(
				400,
				{ kind: "unread" },
				codes.invalidRequest,
				"the body is no JSON-RPC 2.0 message",
				null
			)
		}
		const answering: Answering =
			message.kind === "request" ? { kind: "request", id: message.id } : { kind: "unread" }
		const revision = revisionOf(header)
		if (revision === undefined) {
			return rpcError(
				400,
				answering,
				codes.unsupportedVersion,
				"Unsupported protocol version",
				jsonObject([
					["supported", supported()],
					["requested", header ?? jsonNull]
				])
			)
		}
		const era = eraOf(revision)
		const mismatch = era === "stateless" ? headerMismatch(request, message) : undefined
		if (mismatch !== undefined) {
			return rpcError(400, answering, codes.headerMismatch, `Header mismatch: ${mismatch}`, null)
		}
		if (message.kind === "notification") {
			return { status: 202, headers: [], body: { kind: "none" } } satisfies Answer
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		return yield* answerRequest(route, payload, era, message)
=======
		return yield* answerRequest(route, admitted, payload, era, message, run)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	}).pipe(
		Effect.catch((refused: RequestRefused) => refused.pipe(refusalAnswer(plain), Effect.succeed))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return yield* answerRequest(route, admitted, payload, era, message, run)
	}).pipe(
		Effect.catch((refused: RequestRefused | CallError) =>
			refused.pipe(refusalAnswer(plain), Effect.succeed)
		)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	)

/** A JSON-RPC request's answer. */
const answerRequest = <S>(
	route: McpRoute<S>,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	payload: JsonObject,
	era: Era,
	message: Extract<Message, { readonly kind: "request" }>
): Effect.Effect<Answer, never, S> => {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	admitted: Admitted<S>,
	payload: JsonObject,
	era: Era,
	message: Extract<Message, { readonly kind: "request" }>,
	run: Runner<S | R.SqlToolDb>
): Effect.Effect<Answer> => {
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
	const to: Answering = { kind: "request", id: message.id }
	/** A failure the client caused: 400 when stateless, the HTTP status speaking for it; 200 after initialize. */
	const clientStatus = era === "stateless" ? 400 : 200
	const complete = (members: ReadonlyArray<readonly [string, Json]>): Answer =>
		rpcResult(
			message.id,
			jsonObject(era === "stateless" ? [["resultType", "complete"], ...members] : members)
		)
	const serverInfo = jsonObject([
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		["name", `grizzle-${route.mcp.name}`],
=======
		["name", `grizzle-${route.name}`],
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		["name", `grizzle-${route.name}`],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		["name", `grizzle-${route.name}`],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		["name", `grizzle-${route.name}`],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		["version", "2"]
	])
	switch (message.method) {
		case "server/discover":
			return Effect.succeed(
				era === "initialized"
					? rpcError(200, to, codes.methodNotFound, "server/discover is a 2026-07-28 method", null)
					: complete([
							["supportedVersions", strings([modernRevision])],
							["capabilities", capabilities()],
							["_meta", jsonObject([["io.modelcontextprotocol/serverInfo", serverInfo]])],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							["instructions", route.mcp.description]
=======
							["instructions", route.description]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
							["instructions", route.description]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							["instructions", route.description]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							["instructions", route.description]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						])
			)
		case "initialize": {
			if (era === "stateless") {
				return Effect.succeed(
					rpcError(404, to, codes.methodNotFound, "initialize is no 2026-07-28 method", null)
				)
			}
			const asked = message.params.members.get("protocolVersion")
			const negotiated: Revision = asked === "2025-06-18" ? asked : initializedRevisions[0]
			return Effect.succeed(
				complete([
					["protocolVersion", negotiated],
					["capabilities", capabilities()],
					["serverInfo", serverInfo],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					["instructions", route.mcp.description]
=======
					["instructions", route.description]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					["instructions", route.description]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					["instructions", route.description]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					["instructions", route.description]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				])
			)
		}
		case "ping":
			return Effect.succeed(complete([]))
		case "tools/list":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			return Effect.succeed(complete([["tools", toolList(route)]]))
=======
			return Effect.succeed(complete([["tools", toolList(admitted)]]))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			return Effect.succeed(complete([["tools", toolList(admitted)]]))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			return Effect.succeed(complete([["tools", toolList(admitted)]]))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			return Effect.succeed(complete([["tools", toolList(admitted)]]))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "resources/list":
			return Effect.succeed(
				complete([
					[
						"resources",
						jsonArray(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							Arr.map(Arr.fromIterable(route.resources.values()), (resource) => resource.listing)
=======
							Arr.map(Arr.fromIterable(admitted.resources.values()), (r) => r.resource.listing)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
							Arr.map(Arr.fromIterable(admitted.resources.values()), (r) => r.resource.listing)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							Arr.map(Arr.fromIterable(admitted.resources.values()), (r) => r.resource.listing)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							Arr.map(Arr.fromIterable(admitted.resources.values()), (r) => r.resource.listing)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						)
					]
				])
			)
		case "resources/read": {
			const uri = message.params.members.get("uri")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			const resource = typeof uri === "string" ? route.resources.get(uri) : undefined
=======
			const resource = typeof uri === "string" ? admitted.resources.get(uri) : undefined
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			const resource = typeof uri === "string" ? admitted.resources.get(uri) : undefined
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			const resource = typeof uri === "string" ? admitted.resources.get(uri) : undefined
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			const resource = typeof uri === "string" ? admitted.resources.get(uri) : undefined
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return Effect.succeed(
				resource === undefined
					? rpcError(
							clientStatus,
							to,
							codes.invalidParams,
							"no resource of the MCP endpoint is at that uri",
							null
						)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					: complete([["contents", resource.contents]])
=======
					: complete([["contents", resource.resource.contents]])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					: complete([["contents", resource.resource.contents]])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					: complete([["contents", resource.resource.contents]])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					: complete([["contents", resource.resource.contents]])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			)
		}
		case "tools/call": {
			const name = message.params.members.get("name")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			const tool = typeof name === "string" ? route.tools.get(name) : undefined
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const sql = typeof name === "string" ? admitted.sqlTools.get(name) : undefined
			if (sql !== undefined) {
				return callSqlTool(
					sql,
					payload,
					message.params.members.get("arguments") ?? jsonObject([]),
					complete,
					run
				)
			}
			const tool = typeof name === "string" ? admitted.tools.get(name) : undefined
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
			if (tool === undefined) {
				return Effect.succeed(
					rpcError(
						clientStatus,
						to,
						codes.invalidParams,
						"no tool of the MCP endpoint is of that name",
						null
					)
				)
			}
			const args = message.params.members.get("arguments") ?? jsonObject([])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			return callTool(tool, payload, era, message.params, args, to, message.id, complete)
=======
			return callTool(tool, payload, era, message.params, args, to, message.id, complete, run)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			return callTool(tool, payload, era, message.params, args, to, message.id, complete, run)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			return callTool(tool, payload, era, message.params, args, to, message.id, complete, run)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			return callTool(tool, payload, era, message.params, args, to, message.id, complete, run)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
		default:
			return Effect.succeed(
				rpcError(
					era === "stateless" ? 404 : 200,
					to,
					codes.methodNotFound,
					`no method ${message.method}`,
					null
				)
			)
	}
}

/** A tool's result: its output as text and as structured content. */
const toolOutput = (output: Json): ReadonlyArray<readonly [string, Json]> => [
	[
		"content",
		jsonArray([
			jsonObject([
				["type", "text"],
				["text", writeJson(output)]
			])
		])
	],
	["structuredContent", output],
	["isError", false]
]

/** A tool's error: its words, and the error as structured content. */
const toolError = (message: string, error: Json): ReadonlyArray<readonly [string, Json]> => [
	[
		"content",
		jsonArray([
			jsonObject([
				["type", "text"],
				["text", message]
			])
		])
	],
	["structuredContent", error],
	["isError", true]
]

/** A confirmation refused: never run; a decline or a bad form is final, a cancel may be asked again. */
const unconfirmed = (
	why: "decline" | "cancel" | "content"
): ReadonlyArray<readonly [string, Json]> =>
	toolError(
		`the call was not confirmed: ${why}`,
		jsonObject([
			["_tag", "Unconfirmed"],
			["retry", why === "cancel" ? "safe" : "never"],
			["why", why]
		])
	)

const formCapability = (): JsonObject =>
	jsonObject([
		["requiredCapabilities", jsonObject([["elicitation", jsonObject([["form", jsonObject([])]])]])]
	])

/**
 * A tool's call (MCP tools/call), in this order, nothing running before the last: a tool that asks a
 * confirmation (McpConfirm `elicit`) is refused unless the request is 2026-07-28's and its client declares form
 * elicitation (-32021, naming the capability); the call prepared (its input, a refusal the tool's error, never
 * asked; its claims were admitted before the request was read, answerMcp); then, for a confirmed tool, the request's answer read from `inputResponses.confirm`: none asks
 * it, an `input_required` result whose form states the tool's message and this request's exact arguments (no
 * requestState: the accept and the arguments arrive in one request, and the write runs on exactly those); an accept
 * whose content is the form's fields runs the call; a decline, a cancel or a bad form is the tool's error; a malformed
 * answer is -32602. Then the call runs, its output or error the tool's result.
 */
const callTool = <S>(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	tool: { readonly tool: McpTool; readonly route: Route<S> },
=======
	tool: DoorTool<S>,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	tool: DoorTool<S>,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	tool: DoorTool<S>,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	tool: DoorTool<S>,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	payload: JsonObject,
	era: Era,
	params: JsonObject,
	args: Json,
	to: Answering,
	id: Id,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	complete: (members: ReadonlyArray<readonly [string, Json]>) => Answer
): Effect.Effect<Answer, never, S> => {
=======
	complete: (members: ReadonlyArray<readonly [string, Json]>) => Answer,
	run: Runner<S | R.SqlToolDb>
): Effect.Effect<Answer> => {
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	complete: (members: ReadonlyArray<readonly [string, Json]>) => Answer,
	run: Runner<S | R.SqlToolDb>
): Effect.Effect<Answer> => {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	complete: (members: ReadonlyArray<readonly [string, Json]>) => Answer,
	run: Runner<S | R.SqlToolDb>
): Effect.Effect<Answer> => {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	complete: (members: ReadonlyArray<readonly [string, Json]>) => Answer,
	run: Runner<S | R.SqlToolDb>
): Effect.Effect<Answer> => {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const confirm = tool.tool.confirm
	const clientStatus = era === "stateless" ? 400 : 200
	if (confirm.kind === "elicit" && (era !== "stateless" || !formElicitation(params))) {
		return Effect.succeed(
			rpcError(
				clientStatus,
				to,
				codes.missingCapability,
				`tool ${tool.tool.name} is confirmed by a person, over MCP 2026-07-28's form elicitation`,
				formCapability()
			)
		)
	}
	const asked = (message: string, fields: Parameters<typeof confirmSchema>[0]): Answer =>
		rpcResult(
			id,
			jsonObject([
				["resultType", "input_required"],
				[
					"inputRequests",
					jsonObject([
						[
							"confirm",
							jsonObject([
								["method", "elicitation/create"],
								[
									"params",
									jsonObject([
										["mode", "form"],
										["message", confirmMessage(message, tool.tool.name, args)],
										["requestedSchema", confirmSchema(fields)]
									])
								]
							])
						]
					])
				]
			])
		)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	return prepareEndpoint(tool.route, payload, Effect.succeed(args)).pipe(
		Effect.flatMap((prepared): Effect.Effect<Answer, CallError | RequestRefused, S> => {
			const ran = Effect.map(prepared.run, (output) => complete(toolOutput(output)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	return prepareEndpoint(tool.tool.call, payload, Effect.succeed(args)).pipe(
		Effect.flatMap((prepared): Effect.Effect<Answer, CallError | RequestRefused> => {
			const ran = run(
				Effect.map(prepared.run, (output) => complete(toolOutput(output))),
				tool.part.slaMillis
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
			if (confirm.kind === "none") {
				return ran
			}
			const reply = confirmationOf(params)
			switch (reply.kind) {
				case "unasked":
					return Effect.succeed(asked(confirm.message, confirm.fields))
				case "malformed":
					return Effect.succeed(
						rpcError(
							clientStatus,
							to,
							codes.invalidParams,
							"inputResponses.confirm is no elicitation result",
							null
						)
					)
				case "accept":
					return confirmAnswered(confirm.fields, reply.content)
						? ran
						: Effect.succeed(complete(unconfirmed("content")))
				case "decline":
					return Effect.succeed(complete(unconfirmed("decline")))
				case "cancel":
					return Effect.succeed(complete(unconfirmed("cancel")))
			}
		}),
		Effect.catch((error) => Effect.succeed(complete(toolError(error.message, errorJson(error)))))
	)
}

/** Whether a browser's Origin may reach a route: none stated, or one of the authorized parties. */
export const originAdmitted = (
	request: Request,
	authorizedParties: ReadonlyArray<string>
): boolean => {
	const origin = request.headers.get("origin")
	return origin === null || Arr.contains(authorizedParties, origin)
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

/** A call's statements: `arguments.statements`, at least one, each a text; or none, when the arguments are other. */
const statementsOf = (args: Json): Arr.NonEmptyReadonlyArray<string> | undefined => {
	const statements = isObject(args) ? args.members.get("statements") : undefined
	if (statements === undefined || !isArray(statements)) {
		return undefined
	}
	const texts = Arr.flatMap(statements.items, (item) => (typeof item === "string" ? [item] : []))
	return texts.length === statements.items.length && Arr.isReadonlyArrayNonEmpty(texts)
		? texts
		: undefined
}

/**
 * An SQL tool's call, in this order, nothing of the read before the audit: its statements read from its arguments (a
 * malformed one is the tool's error, nothing run); its audit, the endpoint's own write of the statements as its role
 * under the caller's claims, run and committed (refused, it is the tool's error and nothing is read); then the read
 * (R.sqlTool) on the SQL tool's login's session, its answer each statement's columns, rows and rows left out, a
 * statement the database refused the tool's error with its SQLSTATE.
 */
const callSqlTool = <S>(
	entry: DoorSqlTool<S>,
	payload: JsonObject,
	args: Json,
	complete: (members: ReadonlyArray<readonly [string, Json]>) => Answer,
	run: Runner<S | R.SqlToolDb>
): Effect.Effect<Answer> => {
	const statements = statementsOf(args)
	if (statements === undefined) {
		return Effect.succeed(
			complete(
				toolError(
					"arguments.statements is at least one statement, each a text",
					jsonObject([["_tag", "InputRefused"]])
				)
			)
		)
	}
	const { tool, part } = entry
	const audited = jsonObject([
		[tool.auditRows, jsonArray(Arr.map(statements, (s) => jsonObject([[tool.auditStatement, s]])))]
	])
	const read = callEndpoint(tool.audit, payload, Effect.succeed(audited)).pipe(
		Effect.flatMap(() =>
			Effect.gen(function* () {
				const db = yield* R.SqlToolDb
				const session = db.sessions.get(tool.login)
				if (session === undefined) {
					return yield* Effect.die(
						`grizzle-edge: no session serves the SQL tool login ${tool.login}`
					)
				}
				const answers = yield* R.sqlTool(
					session,
					{ name: tool.name, call: tool.call, budget: tool.budget },
					statements
				).pipe(
					Effect.map((ss): Answer =>
						complete(
							toolOutput(
								jsonObject([
									[
										"statements",
										jsonArray(
											Arr.map(ss, (s) =>
												jsonObject([
													["columns", jsonArray(s.columns)],
													["rows", s.rows],
													["rowsLeftOut", jsonNumber(String(s.rowsLeftOut))]
												])
											)
										)
									]
								])
							)
						)
					),
					Effect.catchTag("StatementRefused", (refused) =>
						Effect.succeed(
							complete(
								toolError(
									refused.message,
									jsonObject([
										["_tag", "StatementRefused"],
										["code", refused.code],
										["message", refused.message]
									])
								)
							)
						)
					)
				)
				return answers
			})
		)
	)
	return run(read, part.slaMillis).pipe(
		Effect.catch((error) => Effect.succeed(complete(toolError(error.message, errorJson(error)))))
	)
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
