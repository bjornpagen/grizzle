import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import {
	Array as Arr,
	Clock,
	Data,
	Effect,
	Option,
	Predicate,
	Record as Rec,
	Result,
	String as Str
} from "effect"
import { faultAt } from "#adapter/connection/config.ts"
import { type ServedDbContext, transactionDbClock } from "#adapter/db/context.ts"
import { memberCalls } from "#adapter/db/handles.ts"
import { servedContext, verified } from "#adapter/db/served.ts"
import type { Token } from "#adapter/db/token.ts"
import { Deadline, isSla, type Sla } from "#adapter/deadline.ts"
import { readHost, toResult } from "#adapter/engine.ts"
import type { OpenError } from "#adapter/errors/execution.ts"
import {
	type RoleOutsideLayers,
	type SettingFault,
	settingFaultText
} from "#adapter/errors/failures.ts"
import { type HeldRole, heldRole, readServedLogin } from "#adapter/pool/served.ts"
import type { LoadedMember } from "#adapter/served/load.ts"
import { ownServices } from "#adapter/services.ts"
import type { DbLayerOf, ServedLogin } from "#adapter/types/layer.ts"
import type { CallError } from "#compiler/live/index.ts"
import type { AnyLogin } from "#compiler/plan/common.ts"
import {
	admissionProgram,
	argumentsForm,
	type CatalogueProtected,
	type CatalogueResource,
	type CompileError,
	type McpCatalogue,
	parseInput,
	readCaller,
	readMcpCatalogue,
	readResourceTool,
	type SlotEncoders,
	sha256Hex,
	slotEncoders,
	trusted,
	wellFormed,
	type WireJson
} from "#compiler/plan/runtime.ts"
import type { HttpHandler } from "#http/handler.ts"
import { authorizationCredential, bodyJson } from "#http/request.ts"

/**
 * The protocol revisions the door speaks, newest first: `initialize` answers the client's where it is one of them, else
 * the newest, and a request naming another in its MCP-Protocol-Version header is refused.
 */
const revisions = ["2025-11-25", "2025-06-18"] as const

/** mcpHandler's config: the served login its door serves, the catalogue generate wrote beside its served file, and each call's bound. */
export interface McpConfig<L extends AnyLogin> {
	readonly login: ServedLogin<L, "transaction">
	readonly catalogue: unknown
	readonly sla: Sla
}

/**
 * Why mcpHandler refused its config, when it was built: a setting no handler can use; a catalogue of another format or
 * of another served file than the login's (`paired`, what parts them); a role that reads no token, or one its server
 * attests a context of, neither of which a door's bearer alone opens; or a role whose layer the context does not hold.
 */
export type McpConfigFault =
	| { readonly kind: "setting"; readonly fault: SettingFault }
	| { readonly kind: "catalogue"; readonly error: CompileError }
	| { readonly kind: "paired"; readonly what: string }
	| { readonly kind: "tokenless" }
	| { readonly kind: "attested" }
	| { readonly kind: "outside"; readonly reason: RoleOutsideLayers }

/** mcpHandler's config, refused when the handler is built, for its `fault` (McpConfigFault). */
export class McpConfigRefused extends Data.TaggedError("McpConfigRefused")<{
	readonly fault: McpConfigFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "setting":
				return settingFaultText(fault.fault)
			case "catalogue":
				return `the catalogue is no MCP catalogue of this grizzle: ${fault.error.message}`
			case "paired":
				return `the catalogue was not written beside the login's served file: ${fault.what}; serve the catalogue grizzle generate wrote with the served file`
			case "tokenless":
				return "the door's role reads no token, where a door verifies each call's bearer token"
			case "attested":
				return "the door's role reads a context its server attests, which no door attests"
			case "outside":
				return fault.reason.message
		}
	}
}

/** The settings of a door's config. */
const settings: ReadonlyArray<string> = ["login", "catalogue", "sla"]

/** The settings read off the typed value, left unread on the copy. */
const typedSettings: ReadonlySet<string> = new Set(["login", "catalogue"])

const mcpConfig = ["McpConfig"] as const

/** A program's tool as the door calls it: its member, loaded, and the encoders its answer and its errors are spelt by. */
interface DoorProgram {
	readonly member: LoadedMember
	readonly slots: SlotEncoders
}

/** A door, built: its catalogue, its role as its layer holds it, its admission read, its tools' programs, and its version. */
interface Door {
	readonly catalogue: McpCatalogue
	readonly held: HeldRole
	readonly verify: (token: Token) => ReturnType<typeof verified>
	readonly admission: DoorProgram
	readonly programs: ReadonlyMap<string, DoorProgram>
	readonly version: string
	readonly sla: Sla
}

const refused = (fault: McpConfigFault): McpConfigRefused => new McpConfigRefused({ fault })

/** The config's settings read once at the boundary, as httpHandler reads its own (core/host.ts readCaller). */
const readConfig = <L extends AnyLogin>(
	config: McpConfig<L>
): Result.Result<
	{
		readonly catalogue: McpCatalogue
		readonly sla: Sla
		readonly login: ReturnType<typeof readServedLogin>
	},
	McpConfigRefused
> => {
	const setting = (fault: SettingFault) => refused({ kind: "setting", fault })
	return readHost(setting(faultAt(mcpConfig, "login", { kind: "data" })), () => {
		const passed: unknown = config
		if (typeof passed !== "object" || passed === null) {
			return Result.fail(setting(faultAt(mcpConfig, "login", { kind: "object", settings })))
		}
		const read = readCaller(passed, typedSettings)
		if (!read.ok) {
			return Result.fail(setting(faultAt(mcpConfig, "login", { kind: "data" })))
		}
		const unknown = Arr.findFirst(read.value.keys, (key) => !settings.includes(key))
		if (Option.isSome(unknown)) {
			return Result.fail(setting(faultAt(mcpConfig, unknown.value, { kind: "known", settings })))
		}
		const sla = read.value.data["sla"]
		if (!isSla(sla)) {
			return Result.fail(setting(faultAt(mcpConfig, "sla", { kind: "sla" })))
		}
		const catalogue = readMcpCatalogue(config.catalogue)
		if (!catalogue.ok) {
			return Result.fail(refused({ kind: "catalogue", error: catalogue.error }))
		}
		return Result.succeed({
			catalogue: catalogue.value,
			sla,
			login: readServedLogin(config.login, faultAt(mcpConfig, "login", { kind: "servedLogin" }))
		})
	})
}

/**
 * The door over a held role and its catalogue, or the reason they are no pair: the catalogue's login and snapshot are
 * the served file's, its one role reads a token and attests nothing, and its members are exactly the catalogue's
 * programs and the admission read, each of the wire the catalogue pairs it with.
 */
const doorOf = (
	catalogue: McpCatalogue,
	held: HeldRole,
	sla: Sla
): Result.Result<Door, McpConfigRefused> => {
	const paired = (what: string) => Result.fail(refused({ kind: "paired", what }))
	const role = held.role
	if (held.token.kind === "tokenless") {
		return Result.fail(refused({ kind: "tokenless" }))
	}
	if (Arr.some(role.contexts, (context) => context.source.kind === "attested")) {
		return Result.fail(refused({ kind: "attested" }))
	}
	const verify = held.token.verify
	const wireOf = new Map(Arr.map(role.members, (member) => [member.name, member] as const))
	const programOf = (
		name: string,
		digest: string
	): Result.Result<DoorProgram, McpConfigRefused> => {
		const member = wireOf.get(name)
		return member === undefined || member.wire.digest !== digest
			? paired(`the served file serves no program ${name} of the catalogue's wire`)
			: Result.succeed({ member, slots: slotEncoders(member.wire.member, role.wire.witness) })
	}
	const listed = Rec.toEntries(catalogue.programs)
	if (listed.length + 1 !== role.members.length) {
		return paired("the served file serves programs the catalogue lists no tool for")
	}
	return Result.gen(function* () {
		const admission = yield* programOf(admissionProgram, catalogue.admission)
		const programs = new Map<string, DoorProgram>()
		for (const [name, digest] of listed) {
			programs.set(name, yield* programOf(name, digest))
		}
		return {
			catalogue,
			held,
			verify: (token) => verified(verify, token),
			admission,
			programs,
			version: sha256Hex(wellFormed(jsonText(trusted<WireJson>(catalogue)))),
			sla
		}
	})
}

/** A response of `status` holding `body` as JSON. */
const jsonResponse = (status: number, body: WireJson): Response =>
	new Response(jsonText(body), {
		status,
		headers: { "content-type": "application/json" }
	})

/** A response of `status` and no body. */
const emptyResponse = (status: number, headers: Readonly<Record<string, string>>): Response =>
	new Response(null, { status, headers })

/**
 * Why the door refuses a request before its body is read: a bearer challenge (RFC 6750 §3), with no error where no token
 * was given or another scheme was (§3.1), `invalid_request` (400) where a bearer token is unreadable, `invalid_token` where the token is refused, or `insufficient_scope` where it lacks a scope the resource
 * requires; a plain refusal (403): an Origin header, or a person the token names whom the admission read does not admit;
 * or the verifier, or the database the admission reads, unavailable (503).
 */
type DoorRefusal =
	| {
			readonly kind: "challenge"
			readonly error: "none" | "invalid_request" | "invalid_token" | "insufficient_scope"
	  }
	| { readonly kind: "forbidden" }
	| { readonly kind: "unavailable" }

/** The status of each bearer challenge (RFC 6750 §3.1). */
const challengeStatus = {
	none: 401,
	invalid_request: 400,
	invalid_token: 401,
	insufficient_scope: 403
} as const

/** The response of a door's refusal, every challenge naming the resource's metadata and its scopes. */
const refusalResponse = (resource: CatalogueProtected, refusal: DoorRefusal): Response => {
	switch (refusal.kind) {
		case "challenge": {
			const scope = Arr.join(resource.scopes, " ")
			const error = refusal.error === "none" ? "" : `, error="${refusal.error}"`
			return emptyResponse(challengeStatus[refusal.error], {
				"www-authenticate": `Bearer resource_metadata="${resource.metadataUrl}", scope="${scope}"${error}`
			})
		}
		case "forbidden":
			return emptyResponse(403, {})
		case "unavailable":
			return emptyResponse(503, {})
	}
}

/** A number of seconds since the epoch a registered claim states, none where it states no finite number. */
const secondsOf = (value: unknown): Option.Option<number> =>
	typeof value === "number" && Number.isFinite(value) ? Option.some(value) : Option.none()

/**
 * The registered claims of a verified payload held to the door's protected resource (RFC 9068 §2.2, RFC 7519 §4.1), at
 * `now` seconds since the epoch: `iss` one of the resource's authorization servers; `aud` the resource, or a list of
 * texts holding it; `exp` a number past now; `nbf`, where the payload states one, a number not past now; and `scope`,
 * where it states one, a text of space-separated scopes, holding every scope the resource requires. A claim missing or
 * broken refuses the token; a scope missing refuses it as insufficient.
 */
const registeredClaims = (
	payload: unknown,
	resource: CatalogueProtected,
	now: number
): Result.Result<void, DoorRefusal> => {
	const invalid = Result.fail<DoorRefusal>({ kind: "challenge", error: "invalid_token" })
	if (!Predicate.isObject(payload) || Arr.isArray(payload)) {
		return invalid
	}
	const claims: Readonly<Record<string, unknown>> = payload
	const issuer = claims["iss"]
	const audience = claims["aud"]
	const audiences: ReadonlyArray<unknown> = Arr.isArray(audience) ? audience : [audience]
	const scope = "scope" in claims ? claims["scope"] : ""
	const expiry = secondsOf(claims["exp"])
	const notBefore = "nbf" in claims ? secondsOf(claims["nbf"]) : Option.some(now)
	if (
		typeof issuer !== "string" ||
		!Arr.contains(resource.authorizationServers, issuer) ||
		!Arr.every(audiences, Predicate.isString) ||
		typeof scope !== "string" ||
		!Arr.contains(audiences, resource.uri) ||
		Option.isNone(expiry) ||
		expiry.value <= now ||
		Option.isNone(notBefore) ||
		notBefore.value > now
	) {
		return invalid
	}
	const held = Arr.filter(Str.split(scope, " "), (s) => s !== "")
	return Arr.every(resource.scopes, (required) => Arr.contains(held, required))
		? Result.void
		: Result.fail({ kind: "challenge", error: "insufficient_scope" })
}

/** Whether a request's Authorization header names the bearer scheme (RFC 6750 §2.1), whatever its token. */
const bearerScheme = (request: Request): boolean =>
	Str.startsWith("bearer ")(Str.toLowerCase(request.headers.get("authorization") ?? ""))

/** The door's reading of a failure to open a Db over a verified payload: its claims malformed, or a claim of ours missing. */
const openRefusal = (error: OpenError): DoorRefusal => {
	switch (error.reason._tag) {
		case "ClaimRefused":
			return { kind: "forbidden" }
		case "PayloadRefused":
		case "ExpiryRefused":
		case "TokenMalformed":
		case "TokenUnmatched":
		case "TokenRefused":
			return { kind: "challenge", error: "invalid_token" }
		case "VerifierUnavailable":
		case "AttestationRefused":
		case "CompileError":
		case "ConnectionEnvironmentRefused":
		case "DbConfigRefused":
		case "LiveSourceMissing":
		case "RoleOutsideLayers":
		case "ServedLoginRefused":
			return { kind: "unavailable" }
	}
}

/** The call input of a tool's arguments, by its program's input's form (live/shape.ts argumentsForm). */
const wireInputOf = (member: LoadedMember, args: unknown): unknown => {
	switch (argumentsForm(member.wire.member.input)) {
		case "params":
			return { params: args, facts: {} }
		case "input":
			return args
	}
}

/** What a request's method answers: its result, or a JSON-RPC error. */
type Answered = Result.Result<
	unknown,
	{ readonly code: number; readonly message: string; readonly data: unknown }
>

const rpcError = (code: number, message: string, data: unknown): Answered =>
	Result.fail({ code, message, data })

/**
 * A tool's CallError as its result states it to the agent (isError): its kind, whether it may be repeated, and its
 * payload but its message, which is the server's report and never the agent's; null for a kind that is the server's own
 * fault, which answers a JSON-RPC internal error naming its kind alone.
 */
const toolErrorOf = (error: CallError, slots: SlotEncoders): Answered => {
	switch (error._tag) {
		case "input":
		case "paramRejected":
		case "refused":
		case "outsideWorld":
		case "transient":
		case "unavailable":
		case "transport":
		case "commitUnknown": {
			const encoded = slots.error(error)
			const projected: WireJson =
				Predicate.isObject(encoded) && !Arr.isArray(encoded)
					? Rec.remove(trusted<Readonly<Record<string, WireJson>>>(encoded), "message")
					: encoded
			return Result.succeed({
				isError: true,
				content: [{ type: "text", text: jsonText(projected) }]
			})
		}
		case "credentialRefused":
		case "failed":
		case "route":
		case "stale":
		case "tokenExpired":
		case "tokenRefused":
			return rpcError(-32603, "the server failed the call", { kind: error._tag })
	}
}

/** A successful tool result: its answer as structured content and as its JSON text. */
const toolResult = (answer: WireJson): Answered =>
	Result.succeed({
		content: [{ type: "text", text: jsonText(answer) }],
		structuredContent: answer
	})

/** A resource of the catalogue by its name. */
const resourceNamed = (catalogue: McpCatalogue, name: unknown): Option.Option<CatalogueResource> =>
	catalogue.resources.kind === "none"
		? Option.none()
		: Arr.findFirst(catalogue.resources.items, (r) => r.name === name)

/** A JSON value as a record, none for any other value. */
const recordOf = (value: unknown): Option.Option<Readonly<Record<string, unknown>>> =>
	Predicate.isObject(value) && !Arr.isArray(value) ? Option.some(value) : Option.none()

/** A request's params as a record: `{}` where its message states none, none where they are no record. */
const paramsOf = (
	message: Readonly<Record<string, unknown>>
): Option.Option<Readonly<Record<string, unknown>>> =>
	"params" in message ? recordOf(message["params"]) : Option.some({})

/** The answer of one JSON-RPC request of an admitted session, `ctx` its Db's context. */
const answerOf = (
	door: Door,
	ctx: ServedDbContext,
	method: string,
	params: Readonly<Record<string, unknown>>
): Effect.Effect<Answered> => {
	const catalogue = door.catalogue
	switch (method) {
		case "initialize": {
			const asked = params["protocolVersion"]
			const revision = Arr.findFirst(revisions, (r) => r === asked).pipe(
				Option.getOrElse(() => revisions[0])
			)
			return Effect.succeed(
				Result.succeed({
					protocolVersion: revision,
					capabilities: {
						tools: { listChanged: false },
						...(catalogue.resources.kind === "listed" ? { resources: { listChanged: false } } : {})
					},
					serverInfo: {
						name: catalogue.login,
						title: catalogue.server.title,
						version: door.version
					},
					instructions: catalogue.server.instructions
				})
			)
		}
		case "ping":
			return Effect.succeed(Result.succeed({}))
		case "tools/list":
			return Effect.succeed(Result.succeed({ tools: catalogue.tools }))
		case "resources/list":
			return Effect.succeed(
				catalogue.resources.kind === "none"
					? rpcError(-32601, `no method ${method}`, null)
					: Result.succeed({
							resources: Arr.map(catalogue.resources.items, ({ text: _, ...listed }) => listed)
						})
			)
		case "resources/read": {
			const uri = params["uri"]
			const found =
				catalogue.resources.kind === "none"
					? Option.none()
					: Arr.findFirst(catalogue.resources.items, (r) => r.uri === uri)
			return Effect.succeed(
				found.pipe(
					Option.match({
						onNone: () =>
							rpcError(-32002, "no resource of that uri", {
								uri: typeof uri === "string" ? uri : null
							}),
						onSome: (r) =>
							Result.succeed({ contents: [{ uri: r.uri, mimeType: r.mimeType, text: r.text }] })
					})
				)
			)
		}
		case "tools/call":
			return toolCall(door, ctx, params)
		default:
			return Effect.succeed(rpcError(-32601, `no method ${method}`, null))
	}
}

/** A `tools/call` of an admitted session: read_resource, or a program's call by its member's `once`. */
const toolCall = (
	door: Door,
	ctx: ServedDbContext,
	params: Readonly<Record<string, unknown>>
): Effect.Effect<Answered> => {
	const name = params["name"]
	const args: unknown = "arguments" in params ? params["arguments"] : {}
	if (name === readResourceTool) {
		const named = Option.flatMap(recordOf(args), (record) =>
			resourceNamed(door.catalogue, record["name"])
		)
		return Effect.succeed(
			named.pipe(
				Option.match({
					onNone: () => rpcError(-32602, "read_resource names no resource this server lists", null),
					onSome: (r) => toolResult({ name: r.name, mimeType: r.mimeType, text: r.text })
				})
			)
		)
	}
	const program = typeof name === "string" ? door.programs.get(name) : undefined
	if (program === undefined) {
		return Effect.succeed(rpcError(-32602, "no tool of that name", null))
	}
	const { member, slots } = program
	const input = toResult(parseInput(member.wire.member.input, wireInputOf(member, args)))
	if (Result.isFailure(input)) {
		const fault: WireJson = {
			kind: input.failure.kind,
			at: Arr.map(input.failure.at, (step) => step)
		}
		return Effect.succeed(
			Result.succeed({
				isError: true,
				content: [{ type: "text", text: jsonText({ _tag: "input", retry: "never", fault }) }]
			})
		)
	}
	const calls = memberCalls(ctx, member)
	const answer: Effect.Effect<WireJson, CallError> = (() => {
		switch (calls.shape) {
			case "list":
			case "answeredList":
				return calls.once(input.success).pipe(
					Effect.map((rows) => ({ rows: Arr.map(Arr.fromIterable(rows), slots.row) })),
					Deadline.provide(door.sla)
				)
			case "write":
				return calls.once(input.success).pipe(
					Effect.map((outcome) => ({ outcome: slots.outcome(outcome) })),
					Deadline.provide(door.sla)
				)
		}
	})()
	return answer.pipe(
		Effect.match({ onFailure: (error) => toolErrorOf(error, slots), onSuccess: toolResult })
	)
}

/**
 * The door's verdict on a POST before its body: no Origin, a bearer token, verified once, its registered claims held to
 * the resource, the Db opened over its payload, and the admission read answering a row; the Db's context, or why not.
 */
const admitted = (door: Door, request: Request): Effect.Effect<ServedDbContext, DoorRefusal> =>
	Effect.gen(function* () {
		if (request.headers.has("origin")) {
			return yield* Effect.fail<DoorRefusal>({ kind: "forbidden" })
		}
		const credential = yield* Effect.fromResult(authorizationCredential(request)).pipe(
			Effect.mapError((): DoorRefusal => ({
				kind: "challenge",
				error: bearerScheme(request) ? "invalid_request" : "none"
			}))
		)
		if (credential.kind === "anonymous") {
			return yield* Effect.fail<DoorRefusal>({ kind: "challenge", error: "none" })
		}
		const payload = yield* door
			.verify(credential.token)
			.pipe(
				Effect.mapError((error): DoorRefusal =>
					error._tag === "VerifierUnavailable"
						? { kind: "unavailable" }
						: { kind: "challenge", error: "invalid_token" }
				)
			)
		const now = (yield* Clock.currentTimeMillis) / 1000
		yield* Effect.fromResult(registeredClaims(payload, door.catalogue.resource, now))
		const ctx = yield* servedContext(
			door.held,
			{ token: { kind: "verified", payload }, attested: {} },
			transactionDbClock
		).pipe(Effect.mapError(openRefusal))
		const admission = memberCalls(ctx, door.admission.member)
		const input = toResult(
			parseInput(door.admission.member.wire.member.input, { params: {}, facts: {} })
		)
		if (Result.isFailure(input) || admission.shape === "write") {
			return yield* Effect.fail<DoorRefusal>({ kind: "unavailable" })
		}
		const rows = yield* admission.once(input.success).pipe(
			Deadline.provide(door.sla),
			Effect.mapError((): DoorRefusal => ({ kind: "unavailable" }))
		)
		return Arr.fromIterable(rows).length > 0
			? ctx
			: yield* Effect.fail<DoorRefusal>({ kind: "forbidden" })
	})

/** The JSON-RPC response of a request's id and its answer, every member of which is JSON data the door made or read. */
const rpcResponse = (id: unknown, answered: Answered): Response =>
	jsonResponse(
		200,
		trusted<WireJson>(
			answered.pipe(
				Result.match({
					onSuccess: (result) => ({ jsonrpc: "2.0", id, result }),
					onFailure: (error) => ({ jsonrpc: "2.0", id, error })
				})
			)
		)
	)

/** An admitted session's message, its body read: a request answered, a notification or response accepted, or refused. */
const messageResponse = (
	door: Door,
	ctx: ServedDbContext,
	json: unknown
): Effect.Effect<Response> => {
	if (!Predicate.isObject(json) || Arr.isArray(json) || json["jsonrpc"] !== "2.0") {
		return Effect.succeed(rpcResponse(null, rpcError(-32600, "no JSON-RPC 2.0 message", null)))
	}
	const message: Readonly<Record<string, unknown>> = json
	const method = message["method"]
	const id = message["id"]
	if (typeof method !== "string") {
		return Effect.succeed(emptyResponse(202, {}))
	}
	if (id === undefined) {
		return Effect.succeed(emptyResponse(202, {}))
	}
	if (typeof id !== "string" && typeof id !== "number") {
		return Effect.succeed(rpcResponse(null, rpcError(-32600, "an id is a text or a number", null)))
	}
	return Option.match(paramsOf(message), {
		onNone: () => Effect.succeed(rpcResponse(id, rpcError(-32602, "params is an object", null))),
		onSome: (params) =>
			Effect.map(answerOf(door, ctx, method, params), (answered) => rpcResponse(id, answered))
	})
}

/** The door's answer to a POST at its resource's path. */
const postResponse = (door: Door, request: Request): Effect.Effect<Response> =>
	Effect.gen(function* () {
		const revision = request.headers.get("mcp-protocol-version")
		if (
			request.headers.has("mcp-session-id") ||
			(revision !== null && !Arr.contains<string>(revisions, revision))
		) {
			return emptyResponse(400, {})
		}
		const ctx = yield* admitted(door, request)
		const body = yield* bodyJson(ctx, request).pipe(
			Effect.mapError((): DoorRefusal | "unread" => "unread")
		)
		return yield* messageResponse(door, body.ctx, body.json)
	}).pipe(
		Effect.catch((refusal) =>
			Effect.succeed(
				refusal === "unread"
					? rpcResponse(null, rpcError(-32700, "the body is no JSON text", null))
					: refusalResponse(door.catalogue.resource, refusal)
			)
		)
	)

/** The door's protected resource metadata (RFC 9728 §2), public. */
const metadataResponse = (resource: CatalogueProtected): Response =>
	jsonResponse(200, {
		resource: resource.uri,
		authorization_servers: resource.authorizationServers,
		scopes_supported: resource.scopes,
		bearer_methods_supported: ["header"]
	})

/**
 * mcpHandler(config): a fetch-style handler serving the login's MCP door, stateless Streamable HTTP, routed by the
 * request's path alone: `GET` of the resource's metadata path answers its protected resource metadata (RFC 9728); a
 * `POST` to the resource's path is an MCP message, any other method there 405; a query string or any other path 404.
 *
 * A POST is judged before its body is read: an Origin header refuses it (403); no bearer token is challenged (401,
 * naming the metadata and the scopes); the token is verified once, by the layer's verify, and its registered claims held
 * to the resource (iss, aud, exp, nbf, scope: 401 invalid_token, or 403 insufficient_scope); the Db is opened over the
 * payload verified, and the admission read run (no row: 403; the verifier or the database unavailable: 503). Only then
 * is its body read, a JSON-RPC message: `initialize` (the client's revision where the door speaks it, else its newest),
 * `ping`, `tools/list` (the catalogue's tools as generate wrote them), `tools/call` (read_resource, or a program's call
 * by its member's `once` under the config's sla), `resources/list` and `resources/read`; a notification or a response is
 * accepted (202). No session is kept: a request naming one, or a revision the door does not speak, is refused (400).
 *
 * The config is read once, when the handler is built: the catalogue must be the one generate wrote beside the login's
 * served file (McpConfigRefused `paired`), as the version the door states is its digest.
 */
export const mcpHandler = <L extends AnyLogin>(
	config: McpConfig<L>
): Effect.Effect<HttpHandler, McpConfigRefused, DbLayerOf<L, "transaction">> =>
	Effect.gen(function* () {
		const read = yield* Effect.fromResult(readConfig(config))
		const login = yield* Effect.fromResult(read.login).pipe(
			Effect.mapError((fault) => refused({ kind: "setting", fault }))
		)
		const catalogue = read.catalogue
		const file = login.file
		const [role, ...others] = file.roles
		if (
			catalogue.login !== file.login ||
			catalogue.fingerprint !== file.fingerprint ||
			others.length > 0
		) {
			return yield* refused({
				kind: "paired",
				what: "its login or its snapshot is not the served file's"
			})
		}
		const context = yield* ownServices<DbLayerOf<L, "transaction">>()
		const held = yield* Effect.fromResult(
			heldRole(context.lookup, {
				base: login.base,
				login: login.name,
				role: role.name,
				clock: login.clock
			})
		).pipe(Effect.mapError((reason) => refused({ kind: "outside", reason })))
		const door = yield* Effect.fromResult(doorOf(catalogue, held, read.sla))
		const resource = catalogue.resource
		return (request: Request): Promise<Response> => {
			const url = new URL(request.url)
			if (url.search !== "") {
				return Promise.resolve(emptyResponse(404, {}))
			}
			if (url.pathname === resource.metadataPath) {
				return Promise.resolve(
					request.method === "GET"
						? metadataResponse(resource)
						: emptyResponse(405, { allow: "GET" })
				)
			}
			if (url.pathname !== resource.path) {
				return Promise.resolve(emptyResponse(404, {}))
			}
			if (request.method !== "POST") {
				return Promise.resolve(emptyResponse(405, { allow: "POST" }))
			}
			return context.runPromise(postResponse(door, request))
		}
	})
