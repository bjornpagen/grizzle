import * as R from "@bjornpagen/grizzle-run"
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import {
	isArray,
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
import { Array as Arr, Effect, Result, String as Str } from "effect"
import { toolUi } from "#edge/apps.ts"
import { requestJson } from "#edge/body.ts"
import {
	confirmAnswered,
	confirmMergedArgs,
	confirmMessage,
	confirmPrefillArgs,
	confirmSchema,
	confirmationOf,
	formElicitation
} from "#edge/confirm.ts"
import {
	type CallError,
	type EndpointError,
	RequestRefused,
	errorJson,
	statusOf
} from "#edge/errors.ts"
import type { EndpointCall, McpSqlTool } from "#edge/generated.ts"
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
	(error: RequestRefused | EndpointError): Answer =>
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
	error: RequestRefused | EndpointError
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
		case "preconditionRequired":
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
 * thing tools/list, tools/call, resources/list, resources/read and a confirmation read: of each part whose role's
 * claims the caller's payload decodes, the tools whose program, and the SQL tools whose audit, the caller's verdicts
 * admit (R.admittedAll: the gates evaluated on the database, under its clock, never on the host); the app resources an
 * admitted tool renders; the text resources of a part with an admitted tool. A tool outside it is answered as no tool at
 * all, so a confirmation is asked only of a caller its gates admit.
 */
interface Admitted<S> {
	readonly tools: ReadonlyMap<string, DoorTool<S>>
	readonly sqlTools: ReadonlyMap<string, DoorSqlTool<S>>
	readonly resources: ReadonlyMap<string, DoorResource<S>>
}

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
const admittedOf = <S>(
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
	request: Request,
	run: Runner<S | R.SqlToolDb>
): Effect.Effect<Answer> =>
	Effect.gen(function* () {
		const admitted = yield* admittedOf(route, payload, run)
		const header = request.headers.get("mcp-protocol-version")
		const body = yield* requestJson(request, route.maxRequestBytes)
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
		return yield* answerRequest(route, admitted, payload, era, message, run)
	}).pipe(
		Effect.catch((refused: RequestRefused | CallError) =>
			refused.pipe(refusalAnswer(plain), Effect.succeed)
		)
	)

/** A JSON-RPC request's answer. */
const answerRequest = <S>(
	route: McpRoute<S>,
	admitted: Admitted<S>,
	payload: JsonObject,
	era: Era,
	message: Extract<Message, { readonly kind: "request" }>,
	run: Runner<S | R.SqlToolDb>
): Effect.Effect<Answer> => {
	const to: Answering = { kind: "request", id: message.id }
	/** A failure the client caused: 400 when stateless, the HTTP status speaking for it; 200 after initialize. */
	const clientStatus = era === "stateless" ? 400 : 200
	const complete = (members: ReadonlyArray<readonly [string, Json]>): Answer =>
		rpcResult(
			message.id,
			jsonObject(era === "stateless" ? [["resultType", "complete"], ...members] : members)
		)
	const privateNoCache: ReadonlyArray<readonly [string, Json]> =
		era === "stateless"
			? [
					["ttlMs", jsonNumber("0")],
					["cacheScope", "private"]
				]
			: []
	const serverInfo = jsonObject([
		["name", `grizzle-${route.name}`],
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
							["instructions", route.description],
							...privateNoCache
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
					["instructions", route.description]
				])
			)
		}
		case "ping":
			return Effect.succeed(complete([]))
		case "tools/list":
			return Effect.succeed(complete([["tools", toolList(admitted)], ...privateNoCache]))
		case "resources/list":
			return Effect.succeed(
				complete([
					[
						"resources",
						jsonArray(
							Arr.map(Arr.fromIterable(admitted.resources.values()), (r) => r.resource.listing)
						)
					],
					...privateNoCache
				])
			)
		case "resources/read": {
			const uri = message.params.members.get("uri")
			const resource = typeof uri === "string" ? admitted.resources.get(uri) : undefined
			return Effect.succeed(
				resource === undefined
					? rpcError(
							clientStatus,
							to,
							codes.invalidParams,
							"no resource of the MCP endpoint is at that uri",
							null
						)
					: complete([["contents", resource.resource.contents], ...privateNoCache])
			)
		}
		case "tools/call": {
			const name = message.params.members.get("name")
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
			return callTool(tool, payload, era, message.params, args, to, message.id, complete, run)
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

/** A tool's error: its non-empty words, and the error as structured content. */
const toolError = (message: string, error: Json): ReadonlyArray<readonly [string, Json]> => [
	[
		"content",
		jsonArray([
			jsonObject([
				["type", "text"],
				["text", message !== "" ? message : writeJson(error)]
			])
		])
	],
	["structuredContent", error],
	["isError", true]
]

/** Recursively refuses any string value or object key containing U+0000. */
const checkNoNul = (
	value: Json,
	path: ReadonlyArray<string>
): Result.Result<void, R.InputFault> => {
	if (typeof value === "string") {
		return Str.includes("\u0000")(value)
			? Result.fail({ path, fault: "text with no NUL" })
			: Result.void
	}
	if (isArray(value)) {
		for (const [i, item] of value.items.entries()) {
			const checked = checkNoNul(item, Arr.append(path, String(i)))
			if (Result.isFailure(checked)) {
				return checked
			}
		}
		return Result.void
	}
	if (isObject(value)) {
		for (const [key, member] of value.members) {
			const next = Arr.append(path, key)
			if (Str.includes("\u0000")(key)) {
				return Result.fail({ path: next, fault: "text with no NUL" })
			}
			const checked = checkNoNul(member, next)
			if (Result.isFailure(checked)) {
				return checked
			}
		}
	}
	return Result.void
}

/** Finds the `oneOf` variant whose `properties.tag.const` equals `tag`, or none. */
const taggedVariant = (variants: ReadonlyArray<Json>, tag: string): Json | undefined => {
	for (const variant of variants) {
		if (!isObject(variant)) {
			continue
		}
		const props = variant.members.get("properties")
		const tagSchema = props !== undefined && isObject(props) ? props.members.get("tag") : undefined
		if (tagSchema !== undefined && isObject(tagSchema) && tagSchema.members.get("const") === tag) {
			return variant
		}
	}
	return undefined
}

/**
 * Validates MCP tool arguments against the tool's declared JSON Schema before decoding: refuses U+0000 anywhere in
 * string values or keys (`text with no NUL`) and enforces `additionalProperties: false` recursively across objects,
 * arrays, `oneOf` tagged variants and `allOf` refinements, naming the exact offending path.
 */
const checkToolInput = (
	schema: Json,
	value: Json,
	path: ReadonlyArray<string>,
	extraTopKeys: ReadonlyArray<string>
): Result.Result<void, R.InputFault> => {
	if (typeof value === "string") {
		return Str.includes("\u0000")(value)
			? Result.fail({ path, fault: "text with no NUL" })
			: Result.void
	}
	if (!isObject(schema)) {
		return checkNoNul(value, path)
	}
	const allOf = schema.members.get("allOf")
	if (allOf !== undefined && isArray(allOf)) {
		for (const branch of allOf.items) {
			const checked = checkToolInput(branch, value, path, extraTopKeys)
			if (Result.isFailure(checked)) {
				return checked
			}
		}
		return Result.void
	}
	const oneOf = schema.members.get("oneOf")
	if (oneOf !== undefined && isArray(oneOf)) {
		if (isObject(value)) {
			const tag = value.members.get("tag")
			const variant = typeof tag === "string" ? taggedVariant(oneOf.items, tag) : undefined
			if (variant !== undefined) {
				return checkToolInput(variant, value, path, [])
			}
		}
		return checkNoNul(value, path)
	}
	if (schema.members.get("type") === "object" && isObject(value)) {
		const properties = schema.members.get("properties")
		const closed = schema.members.get("additionalProperties") === false
		for (const [key, member] of value.members) {
			const next = Arr.append(path, key)
			if (Str.includes("\u0000")(key)) {
				return Result.fail({ path: next, fault: "text with no NUL" })
			}
			const declared =
				properties !== undefined && isObject(properties) ? properties.members.get(key) : undefined
			const allowedExtra = path.length === 0 && Arr.contains(extraTopKeys, key)
			if (closed && declared === undefined && !allowedExtra) {
				return Result.fail({ path: next, fault: "unknown property" })
			}
			const checked = checkToolInput(declared ?? jsonNull, member, next, [])
			if (Result.isFailure(checked)) {
				return checked
			}
		}
		return Result.void
	}
	if (schema.members.get("type") === "array" && isArray(value)) {
		const itemSchema = schema.members.get("items") ?? jsonNull
		for (const [i, item] of value.items.entries()) {
			const checked = checkToolInput(itemSchema, item, Arr.append(path, String(i)), [])
			if (Result.isFailure(checked)) {
				return checked
			}
		}
		return Result.void
	}
	return checkNoNul(value, path)
}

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
 * elicitation (-32021, naming the capability and advising a client upgrade); for an unconfirmed tool the call is
 * prepared and run directly. For a confirmed tool, the request's answer is read from `inputResponses.confirm`: none
 * validates the non-elicited arguments (with placeholders for any omitted elicited fields, so bad input is refused
 * before asking) and answers `input_required` whose form states the tool's message and this request's exact arguments
 * (no requestState: the accept and the arguments arrive in one request); an accept whose content answers the form's
 * fields merges those declared fields over `args` (unconditionally overwriting any caller-supplied values for those
 * fields), prepares the call on the merged arguments, and runs it; a decline, a cancel or a bad form is the tool's
 * error; a malformed answer is -32602. Its claims were admitted before the request was read (answerMcp).
 */
const callTool = <S>(
	tool: DoorTool<S>,
	payload: JsonObject,
	era: Era,
	params: JsonObject,
	args: Json,
	to: Answering,
	id: Id,
	complete: (members: ReadonlyArray<readonly [string, Json]>) => Answer,
	run: Runner<S | R.SqlToolDb>
): Effect.Effect<Answer> => {
	const confirm = tool.tool.confirm
	const clientStatus = era === "stateless" ? 400 : 200
	if (confirm.kind === "elicit" && (era !== "stateless" || !formElicitation(params))) {
		return Effect.succeed(
			rpcError(
				clientStatus,
				to,
				codes.missingCapability,
				`tool ${tool.tool.name} is confirmed by a person, over MCP 2026-07-28's form elicitation; upgrade your MCP client (Claude Code or Claude UI) to the latest version with form elicitation support`,
				formCapability()
			)
		)
	}
	const extraConfirmKeys: ReadonlyArray<string> =
		confirm.kind === "elicit" ? Arr.map(confirm.fields, (field) => field.name) : []
	const runPrepared = (input: Json): Effect.Effect<Answer> =>
		Effect.gen(function* () {
			const checked = checkToolInput(tool.tool.call.inputSchema, input, [], extraConfirmKeys)
			if (Result.isFailure(checked)) {
				return yield* new R.InputRefused({ fault: checked.failure })
			}
			const prepared = yield* prepareEndpoint(tool.tool.call, payload, Effect.succeed(input))
			return yield* run(
				Effect.map(prepared.run, (output) => complete(toolOutput(output))),
				tool.part.slaMillis
			)
		}).pipe(
			Effect.catch((error) => Effect.succeed(complete(toolError(error.message, errorJson(error)))))
		)
	if (confirm.kind === "none") {
		return runPrepared(args)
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
	const reply = confirmationOf(params)
	switch (reply.kind) {
		case "unasked": {
			const checked = checkToolInput(tool.tool.call.inputSchema, args, [], extraConfirmKeys)
			if (Result.isFailure(checked)) {
				const refused = new R.InputRefused({ fault: checked.failure })
				return Effect.succeed(complete(toolError(refused.message, errorJson(refused))))
			}
			return prepareEndpoint(
				tool.tool.call,
				payload,
				Effect.succeed(confirmPrefillArgs(args, confirm.fields))
			).pipe(
				Effect.map(() => asked(confirm.message, confirm.fields)),
				Effect.catch((error) =>
					Effect.succeed(complete(toolError(error.message, errorJson(error))))
				)
			)
		}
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
				? runPrepared(confirmMergedArgs(args, confirm.fields, reply.content))
				: Effect.succeed(complete(unconfirmed("content")))
		case "decline":
			return Effect.succeed(complete(unconfirmed("decline")))
		case "cancel":
			return Effect.succeed(complete(unconfirmed("cancel")))
	}
}

/** Whether a browser's Origin may reach a route: none stated, or one of the authorized parties. */
export const originAdmitted = (
	request: Request,
	authorizedParties: ReadonlyArray<string>
): boolean => {
	const origin = request.headers.get("origin")
	return origin === null || Arr.contains(authorizedParties, origin)
}

/**
 * A call's statements: `arguments` must be a closed object holding only `statements` (at least one text, none
 * containing U+0000); otherwise returns the exact InputFault naming the offending path.
 */
const statementsOf = (
	args: Json
): Result.Result<Arr.NonEmptyReadonlyArray<string>, R.InputFault> => {
	if (!isObject(args)) {
		return Result.fail({ path: [], fault: "an object" })
	}
	for (const key of args.members.keys()) {
		if (Str.includes("\u0000")(key)) {
			return Result.fail({ path: [key], fault: "text with no NUL" })
		}
		if (key !== "statements") {
			return Result.fail({ path: [key], fault: "unknown property" })
		}
	}
	const statements = args.members.get("statements")
	if (statements === undefined) {
		return Result.fail({ path: ["statements"], fault: "a member" })
	}
	if (!isArray(statements)) {
		return Result.fail({ path: ["statements"], fault: "an array" })
	}
	const texts: Array<string> = []
	for (const [i, item] of statements.items.entries()) {
		if (typeof item !== "string") {
			return Result.fail({ path: ["statements", String(i)], fault: "a string" })
		}
		if (Str.includes("\u0000")(item)) {
			return Result.fail({ path: ["statements", String(i)], fault: "text with no NUL" })
		}
		texts.push(item)
	}
	return Arr.isReadonlyArrayNonEmpty(texts)
		? Result.succeed(texts)
		: Result.fail({ path: ["statements"], fault: "at least one statement" })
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
	const checked = statementsOf(args)
	if (Result.isFailure(checked)) {
		const refused = new R.InputRefused({ fault: checked.failure })
		return Effect.succeed(complete(toolError(refused.message, errorJson(refused))))
	}
	const statements = checked.success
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
