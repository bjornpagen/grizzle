import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { base64Bytes } from "@bjornpagen/grizzle-text/base64"
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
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
	type AppCspField,
	type AppUiMeta,
	admissionProgram,
	appUiMeta,
	argumentsForm,
	type CatalogueApp,
	type CatalogueProgram,
	type CatalogueProtected,
	type CatalogueResource,
	type CatalogueText,
	type CompileError,
	confirmAnswered,
	confirmMessage,
	confirmSchema,
	isCspOrigin,
	type McpCatalogue,
	type McpConfirmField,
	parseInput,
	readCaller,
	readMcpCatalogue,
	readResourceTool,
	type SlotEncoders,
	settingUses,
	sha256Hex,
	slotEncoders,
	trusted,
	wellFormed,
	type WireJson
} from "#compiler/plan/runtime.ts"
import type { HttpHandler } from "#http/handler.ts"
import { authorizationCredential, bodyJson } from "#http/request.ts"

/**
 * The modern revision the door speaks, whose every request states it, in its MCP-Protocol-Version header and its
 * params' `_meta` alike, and is answered statelessly (MCP 2026-07-28, basic/versioning.md).
 */
const modernRevision = "2026-07-28"

/**
 * The legacy revisions the door speaks, newest first, which a client negotiates at `initialize`: it answers the
 * client's where it is one of them, else the newest.
 */
const legacyRevisions = ["2025-11-25", "2025-06-18"] as const

/** Every revision the door speaks, newest first, which an UnsupportedProtocolVersionError lists. */
const supportedRevisions: ReadonlyArray<string> = [modernRevision, ...legacyRevisions]

/**
 * The era a request is answered in (basic/versioning.md): `modern`, statelessly, under the revision its header and its
 * `_meta` state; or `legacy`, as an `initialize` handshake negotiated it, which a header of a legacy revision, or none,
 * as an `initialize` itself sends, states.
 */
type Era = "modern" | "legacy"

/** What a request's MCP-Protocol-Version header states: its era, or a revision the door does not speak. */
type StatedRevision =
	| { readonly kind: "spoken"; readonly era: Era }
	| { readonly kind: "unsupported"; readonly requested: string }

/** The revision a request's MCP-Protocol-Version header states (StatedRevision). */
const statedRevision = (request: Request): StatedRevision => {
	const stated = request.headers.get("mcp-protocol-version")
	if (stated === null || Arr.contains<string>(legacyRevisions, stated)) {
		return { kind: "spoken", era: "legacy" }
	}
	return stated === modernRevision
		? { kind: "spoken", era: "modern" }
		: { kind: "unsupported", requested: stated }
}

/**
 * mcpHandler's config: the served login its door serves, the catalogue generate wrote beside its served file, each
 * call's bound, and the origin each setting its apps' CSP names is bound to, by the setting's name (`{}` where they name
 * none).
 */
export interface McpConfig<L extends AnyLogin> {
	readonly login: ServedLogin<L, "transaction">
	readonly catalogue: unknown
	readonly sla: Sla
	readonly settings: { readonly [setting: string]: string }
}

/**
 * Why mcpHandler refused its config, when it was built: a setting no handler can use; a catalogue of another format or
 * of another served file than the login's (`paired`, what parts them); a role that reads no token, or one its server
 * attests a context of, neither of which a door's bearer alone opens; a role whose layer the context does not hold; a
 * setting an app's CSP list `field` names that the config binds to nothing (`unbound`), or to a value that is no origin
 * that list takes (`origin`, core/door.ts isCspOrigin); or a setting the config binds that no app names (`unnamed`).
 */
export type McpConfigFault =
	| { readonly kind: "setting"; readonly fault: SettingFault }
	| {
			readonly kind: "unbound"
			readonly setting: string
			readonly app: string
			readonly field: AppCspField
	  }
	| {
			readonly kind: "origin"
			readonly setting: string
			readonly app: string
			readonly field: AppCspField
			readonly value: string
	  }
	| { readonly kind: "unnamed"; readonly setting: string }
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
			case "unbound":
				return `the app ${fault.app}'s CSP list ${fault.field} names the setting ${fault.setting}, which the config's settings bind to no origin; bind it in settings`
			case "origin":
				return `the setting ${fault.setting}, which the app ${fault.app}'s CSP list ${fault.field} names, is bound to ${fault.value}, no origin that list takes: https:// (or wss:// for a connection) and a host of lower-case labels, its first * for its subdomains, a port where stated, no path`
			case "unnamed":
				return `the config's settings bind ${fault.setting}, which no app's CSP names; bind only the settings the catalogue's apps name`
		}
	}
}

/** The settings of a door's config. */
const settings: ReadonlyArray<string> = ["login", "catalogue", "sla", "settings"]

/** The settings read off the typed value, left unread on the copy. */
const typedSettings: ReadonlySet<string> = new Set(["login", "catalogue"])

const mcpConfig = ["McpConfig"] as const

/**
 * Whether a call of a program's tool commits only once its person confirms it: none; or elicit, the form the door asks
 * the person (its message, the tool's title, its fields and their `requestedSchema`, built once with the door).
 */
type DoorConfirm =
	| { readonly kind: "none" }
	| {
			readonly kind: "elicit"
			readonly message: string
			readonly title: string
			readonly fields: ReadonlyArray<McpConfirmField>
			readonly schema: WireJson
	  }

/**
 * A program's tool as the door calls it: its member, loaded, the encoders its answer and its errors are spelt by, and
 * its confirmation.
 */
interface DoorProgram {
	readonly member: LoadedMember
	readonly slots: SlotEncoders
	readonly confirm: DoorConfirm
}

/**
 * A door, built: its catalogue, its role as its layer holds it, its admission read, its tools' programs, its version,
 * and the answers it gives every call of a method whose answer is its catalogue's alone, each frozen once per era.
 */
interface Door {
	readonly catalogue: McpCatalogue
	readonly resources: ReadonlyArray<ServedResource>
	readonly held: HeldRole
	readonly verify: (token: Token) => ReturnType<typeof verified>
	readonly admission: DoorProgram
	readonly programs: ReadonlyMap<string, DoorProgram>
	readonly version: string
	readonly sla: Sla
	readonly frozen: { readonly [E in Era]: FrozenAnswers }
}

/** A resource a door serves: a text, the catalogue's; or an app, the catalogue's and its `_meta.ui`, each setting bound. */
type ServedResource =
	| { readonly kind: "text"; readonly resource: CatalogueText }
	| { readonly kind: "app"; readonly resource: CatalogueApp; readonly ui: AppUiMeta }

/** The answers of the methods a door answers from its catalogue alone, in one era (Door `frozen`). */
interface FrozenAnswers {
	readonly toolsList: Answered
	readonly resourcesList: Answered
}

const refused = (fault: McpConfigFault): McpConfigRefused => new McpConfigRefused({ fault })

/** The config's settings read once at the boundary, as httpHandler reads its own (core/host.ts readCaller). */
const readConfig = <L extends AnyLogin>(
	config: McpConfig<L>
): Result.Result<
	{
		readonly catalogue: McpCatalogue
		readonly sla: Sla
		readonly settings: ReadonlyMap<string, string>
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
		const bound = recordOf(read.value.data["settings"])
		if (Option.isNone(bound)) {
			return Result.fail(
				setting(faultAt(mcpConfig, "settings", { kind: "object", settings: ["<setting>"] }))
			)
		}
		const named = new Map<string, string>()
		for (const [name, value] of Rec.toEntries(bound.value)) {
			if (typeof value !== "string") {
				return Result.fail(
					setting(faultAt([...mcpConfig, "settings"], name, { kind: "nonemptyText" }))
				)
			}
			named.set(name, value)
		}
		const catalogue = readMcpCatalogue(config.catalogue)
		if (!catalogue.ok) {
			return Result.fail(refused({ kind: "catalogue", error: catalogue.error }))
		}
		return Result.succeed({
			catalogue: catalogue.value,
			sla,
			settings: named,
			login: readServedLogin(config.login, faultAt(mcpConfig, "login", { kind: "servedLogin" }))
		})
	})
}

/**
 * The catalogue's resources, each app's `_meta.ui` with each setting its CSP names bound by `bindings`, or the reason
 * they are not: a setting bound to nothing, or to no origin its list takes, or a setting bound that no app names.
 */
const servedResources = (
	catalogue: McpCatalogue,
	bindings: ReadonlyMap<string, string>
): Result.Result<ReadonlyArray<ServedResource>, McpConfigRefused> => {
	const uses = settingUses(catalogue)
	for (const { app, field, setting } of uses) {
		const value = bindings.get(setting)
		if (value === undefined) {
			return Result.fail(refused({ kind: "unbound", setting, app, field }))
		}
		if (!isCspOrigin(value, field)) {
			return Result.fail(refused({ kind: "origin", setting, app, field, value }))
		}
	}
	const unnamed = Arr.findFirst(bindings.keys(), (name) =>
		Arr.every(uses, (use) => use.setting !== name)
	)
	if (Option.isSome(unnamed)) {
		return Result.fail(refused({ kind: "unnamed", setting: unnamed.value }))
	}
	const bound = (setting: string): string =>
		bindings.get(setting) ?? defect(`the setting ${setting}, bound before its app is served`)
	return Result.succeed(
		catalogue.resources.kind === "none"
			? []
			: Arr.map(catalogue.resources.items, (resource): ServedResource =>
					resource.kind === "app"
						? { kind: "app", resource, ui: appUiMeta(resource, bound) }
						: { kind: "text", resource }
				)
	)
}

/**
 * The door over a held role and its catalogue, or the reason they are no pair: the catalogue's login and snapshot are
 * the served file's, its one role reads a token and attests nothing, and its members are exactly the catalogue's
 * programs and the admission read, each of the wire the catalogue pairs it with; its apps' settings bound by
 * `bindings` (servedResources).
 */
const doorOf = (
	catalogue: McpCatalogue,
	held: HeldRole,
	sla: Sla,
	bindings: ReadonlyMap<string, string>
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
		digest: string,
		confirm: DoorConfirm
	): Result.Result<DoorProgram, McpConfigRefused> => {
		const member = wireOf.get(name)
		return member === undefined || member.wire.digest !== digest
			? paired(`the served file serves no program ${name} of the catalogue's wire`)
			: Result.succeed({
					member,
					slots: slotEncoders(member.wire.member, role.wire.witness),
					confirm
				})
	}
	const confirmOf = (name: string, program: CatalogueProgram): DoorConfirm => {
		const confirm = program.confirm
		switch (confirm.kind) {
			case "none":
				return { kind: "none" }
			case "elicit": {
				const tool = Arr.findFirst(catalogue.tools, (t) => t.name === name)
				return {
					kind: "elicit",
					message: confirm.message,
					title: Option.isSome(tool)
						? tool.value.title
						: defect(`the catalogue's tool of its program ${name}`),
					fields: confirm.fields,
					schema: trusted<WireJson>(confirmSchema(confirm.fields))
				}
			}
		}
	}
	const listed = Rec.toEntries(catalogue.programs)
	if (listed.length + 1 !== role.members.length) {
		return paired("the served file serves programs the catalogue lists no tool for")
	}
	return Result.gen(function* () {
		const resources = yield* servedResources(catalogue, bindings)
		const admission = yield* programOf(admissionProgram, catalogue.admission, { kind: "none" })
		const programs = new Map<string, DoorProgram>()
		for (const [name, program] of listed) {
			programs.set(name, yield* programOf(name, program.wire, confirmOf(name, program)))
		}
		const version = sha256Hex(wellFormed(jsonText(trusted<WireJson>(catalogue))))
		const frozenIn = (era: Era): FrozenAnswers => ({
			toolsList: Result.succeed(
				finished(era, catalogue, version, "cacheable", { tools: catalogue.tools })
			),
			resourcesList:
				catalogue.resources.kind === "none"
					? noMethod("resources/list")
					: Result.succeed(
							finished(era, catalogue, version, "cacheable", {
								resources: Arr.map(resources, listing)
							})
						)
		})
		return {
			catalogue,
			resources,
			held,
			verify: (token) => verified(verify, token),
			admission,
			programs,
			version,
			sla,
			frozen: { modern: frozenIn("modern"), legacy: frozenIn("legacy") }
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

/** A JSON-RPC error the door answers: its code, its message and its data. */
interface RpcError {
	readonly code: number
	readonly message: string
	readonly data: unknown
}

/** What a request's method answers: its result, or a JSON-RPC error. */
type Answered = Result.Result<unknown, RpcError>

const rpcError = (code: number, message: string, data: unknown): Answered =>
	Result.fail({ code, message, data })

/** The error of a method the door does not answer (-32601). */
const noMethod = (method: string): Answered => rpcError(-32601, `no method ${method}`, null)

/**
 * The HTTP status of a JSON-RPC error answered in `era` (streamable-http.md): 400 for a header the body does not match
 * (-32020) or a revision the door does not speak (-32022), and, in the modern era, for a client capability its call
 * requires and its request does not declare (-32021); 404 for a method it does not answer in the modern era (-32601),
 * which a legacy server's 404 is told from by its body; 200 for any other.
 */
const errorStatus = (era: Era, code: number): number =>
	code === -32020 || code === -32022
		? 400
		: era === "modern" && code === -32021
			? 400
			: code === -32601 && era === "modern"
				? 404
				: 200

/**
 * The result of a method as `era` states it: a legacy result as it is; a modern one complete (`resultType`), naming the
 * server in its `_meta`, and, where its method's result is cacheable (server/utilities/caching.md), stating no
 * freshness (`ttlMs` 0: the catalogue changes with its deployment, which the door cannot foresee) and a private scope
 * (every answer is behind the door's admission, which no shared cache holds).
 */
const finished = (
	era: Era,
	catalogue: McpCatalogue,
	version: string,
	cache: "cacheable" | "uncached",
	result: Readonly<Record<string, unknown>>
): Readonly<Record<string, unknown>> => {
	switch (era) {
		case "legacy":
			return result
		case "modern":
			return {
				...result,
				resultType: "complete",
				...(cache === "cacheable" ? { ttlMs: 0, cacheScope: "private" } : {}),
				_meta: {
					"io.modelcontextprotocol/serverInfo": {
						name: catalogue.login,
						title: catalogue.server.title,
						version
					}
				}
			}
	}
}

/**
 * A tool's CallError as its result states it to the agent (isError): its kind, whether it may be repeated, and its
 * payload but its message, which is the server's report and never the agent's; null for a kind that is the server's own
 * fault, which answers a JSON-RPC internal error naming its kind alone.
 */
const toolErrorOf = (error: CallError, slots: SlotEncoders): ToolAnswered => {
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
			return toolError(projected)
		}
		case "credentialRefused":
		case "failed":
		case "route":
		case "stale":
		case "tokenExpired":
		case "tokenRefused":
			return Result.fail({
				code: -32603,
				message: "the server failed the call",
				data: { kind: error._tag }
			})
	}
}

/**
 * What a `tools/call` answers before its era finishes it: its result, complete; the input it needs of its client
 * before it can complete (MCP InputRequiredResult `inputRequests`, by their keys); or a JSON-RPC error.
 */
type ToolAnswered = Result.Result<
	| { readonly kind: "complete"; readonly result: Readonly<Record<string, unknown>> }
	| { readonly kind: "inputRequired"; readonly inputRequests: Readonly<Record<string, unknown>> },
	RpcError
>

/** A successful tool result: its answer as structured content and as its JSON text. */
const toolResult = (answer: WireJson): ToolAnswered =>
	Result.succeed({
		kind: "complete",
		result: { content: [{ type: "text", text: jsonText(answer) }], structuredContent: answer }
	})

/** A tool's error result, which the agent reads (isError): its error as its JSON text. */
const toolError = (error: WireJson): ToolAnswered =>
	Result.succeed({
		kind: "complete",
		result: { isError: true, content: [{ type: "text", text: jsonText(error) }] }
	})

/**
 * What a resource states beside its URI, name and text: an app's `_meta`, its `ui` (MCP Apps reads its view's CSP,
 * permissions and border there), which its listing and its read state alike; a text resource states none.
 */
const metaOf = (served: ServedResource): Readonly<Record<string, unknown>> => {
	switch (served.kind) {
		case "text":
			return {}
		case "app":
			return { _meta: { ui: served.ui } }
	}
}

/** A resource as `resources/list` answers it: its URI, name, prose and media type, and its `_meta` (metaOf). */
const listing = (served: ServedResource): Readonly<Record<string, unknown>> => {
	const r = served.resource
	return {
		uri: r.uri,
		name: r.name,
		title: r.title,
		description: r.description,
		mimeType: r.mimeType,
		...metaOf(served)
	}
}

/** A resource as `resources/read` answers it, its one content: its URI, media type, text, and `_meta` (metaOf). */
const content = (served: ServedResource): Readonly<Record<string, unknown>> => ({
	uri: served.resource.uri,
	mimeType: served.resource.mimeType,
	text: served.resource.text,
	...metaOf(served)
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

/** The answer of one JSON-RPC request of an admitted session in `era`, `ctx` its Db's context. */
const answerOf = (
	door: Door,
	era: Era,
	ctx: ServedDbContext,
	method: string,
	params: Readonly<Record<string, unknown>>
): Effect.Effect<Answered> => {
	const catalogue = door.catalogue
	const done = (cache: "cacheable" | "uncached", result: Readonly<Record<string, unknown>>) =>
		Result.succeed(finished(era, catalogue, door.version, cache, result))
	const capabilities = {
		tools: { listChanged: false },
		...(catalogue.resources.kind === "listed" ? { resources: { listChanged: false } } : {})
	}
	const shared = (): Effect.Effect<Answered> => {
		switch (method) {
			case "tools/list":
				return Effect.succeed(door.frozen[era].toolsList)
			case "resources/list":
				return Effect.succeed(door.frozen[era].resourcesList)
			case "resources/read": {
				const uri = params["uri"]
				const found = Arr.findFirst(door.resources, (served) => served.resource.uri === uri)
				return Effect.succeed(
					found.pipe(
						Option.match({
							onNone: () =>
								rpcError(era === "modern" ? -32602 : -32002, "no resource of that uri", {
									uri: typeof uri === "string" ? uri : null
								}),
							onSome: (r) =>
								done("cacheable", {
									contents: [content(r)]
								})
						})
					)
				)
			}
			case "tools/call":
				return toolCall(door, ctx, asked(era, params), params).pipe(
					Effect.map(
						Result.map((answered) =>
							answered.kind === "complete"
								? finished(era, catalogue, door.version, "uncached", answered.result)
								: inputRequired(catalogue, door.version, answered.inputRequests)
						)
					)
				)
			default:
				return Effect.succeed(noMethod(method))
		}
	}
	switch (era) {
		case "legacy":
			switch (method) {
				case "initialize": {
					const asked = params["protocolVersion"]
					const revision = Arr.findFirst(legacyRevisions, (r) => r === asked).pipe(
						Option.getOrElse(() => legacyRevisions[0])
					)
					return Effect.succeed(
						Result.succeed({
							protocolVersion: revision,
							capabilities,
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
				default:
					return shared()
			}
		case "modern":
			switch (method) {
				case "server/discover":
					return Effect.succeed(
						done("cacheable", {
							supportedVersions: supportedRevisions,
							capabilities,
							instructions: catalogue.server.instructions
						})
					)
				default:
					return shared()
			}
	}
}

/**
 * What a request's client may be asked before its call completes (MCP clientCapabilities): its person, through an
 * elicitation form, where the request is modern and its `_meta` declares elicitation's form mode (an empty
 * `elicitation` declares it alone, client/elicitation.md; one stating other modes and no `form` does not); nothing, else, a legacy request among them, whose capabilities its
 * `initialize` stated and no request after it restates.
 */
type Asked = "elicitation" | "nothing"

/** What a request's client may be asked (Asked), read off its `_meta`. */
const asked = (era: Era, params: Readonly<Record<string, unknown>>): Asked => {
	switch (era) {
		case "legacy":
			return "nothing"
		case "modern": {
			const elicitation = Option.flatMap(recordOf(params["_meta"]), (meta) =>
				Option.flatMap(
					recordOf(meta["io.modelcontextprotocol/clientCapabilities"]),
					(capabilities) => recordOf(capabilities["elicitation"])
				)
			)
			return Option.exists(elicitation, (modes) =>
				Rec.has(modes, "form") ? Option.isSome(recordOf(modes["form"])) : Rec.isEmptyRecord(modes)
			)
				? "elicitation"
				: "nothing"
		}
	}
}

/**
 * A modern result that needs its client's input before it completes (MCP InputRequiredResult): its input requests,
 * no request state (the call the client repeats carries every fact the door reads, its arguments and its answers),
 * and the server named in its `_meta`.
 */
const inputRequired = (
	catalogue: McpCatalogue,
	version: string,
	inputRequests: Readonly<Record<string, unknown>>
): Readonly<Record<string, unknown>> => ({
	resultType: "input_required",
	inputRequests,
	_meta: {
		"io.modelcontextprotocol/serverInfo": {
			name: catalogue.login,
			title: catalogue.server.title,
			version
		}
	}
})

/** The key of a confirmation's form among a call's input requests, and of its person's answer among its responses. */
const confirmKey = "confirm"

/**
 * How a call of a tool whose person confirms it stands, read off its request: confirmed, its person's accept answering
 * its form; refused, a JSON-RPC error (a client that cannot ask its person, or an answer of no elicitation result's
 * shape) or an error result the agent reads (the person declined or cancelled, or accepted content its form does not
 * take); or asking, its form not yet answered in this request.
 */
type Confirmation =
	| { readonly kind: "confirmed" }
	| { readonly kind: "refused"; readonly answered: ToolAnswered }
	| { readonly kind: "asking" }

/**
 * The confirmation of a call of a tool of `confirm` (Confirmation): its person's answer is read off this very request's
 * `inputResponses`, beside the arguments it commits, so an accept confirms exactly the write it arrives with.
 */
const confirmationOf = (
	confirm: Extract<DoorConfirm, { readonly kind: "elicit" }>,
	client: Asked,
	params: Readonly<Record<string, unknown>>
): Confirmation => {
	switch (client) {
		case "nothing":
			return {
				kind: "refused",
				answered: Result.fail({
					code: -32021,
					message:
						"the tool commits only once its person confirms the call, through an elicitation form this request's client does not declare",
					data: { requiredCapabilities: { elicitation: { form: {} } } }
				})
			}
		case "elicitation":
			break
	}
	if (!("inputResponses" in params)) {
		return { kind: "asking" }
	}
	const invalid = (message: string): Confirmation => ({
		kind: "refused",
		answered: Result.fail({ code: -32602, message, data: null })
	})
	const responses = recordOf(params["inputResponses"])
	if (Option.isNone(responses)) {
		return invalid("inputResponses is an object")
	}
	if (!Rec.has(responses.value, confirmKey)) {
		return { kind: "asking" }
	}
	const answer = recordOf(responses.value[confirmKey])
	if (Option.isNone(answer)) {
		return invalid("the confirmation's answer is an elicitation result")
	}
	const unconfirmed = (why: "decline" | "cancel" | "content"): Confirmation => ({
		kind: "refused",
		answered: toolError({ _tag: "unconfirmed", retry: why === "cancel" ? "safe" : "never", why })
	})
	switch (answer.value["action"]) {
		case "accept":
			return confirmAnswered(
				confirm.fields,
				Rec.has(answer.value, "content") ? answer.value["content"] : {}
			)
				? { kind: "confirmed" }
				: unconfirmed("content")
		case "decline":
			return unconfirmed("decline")
		case "cancel":
			return unconfirmed("cancel")
		default:
			return invalid("the confirmation's answer is an elicitation result")
	}
}

/**
 * A `tools/call` of an admitted session: read_resource, or a program's call by its member's `once`; a call of a tool
 * whose person confirms it runs only once confirmed (confirmationOf), and, while its form is unanswered, asks its
 * person through its client, the form's message stating the call's arguments as the call states them.
 */
const toolCall = (
	door: Door,
	ctx: ServedDbContext,
	client: Asked,
	params: Readonly<Record<string, unknown>>
): Effect.Effect<ToolAnswered> => {
	const name = params["name"]
	const args: unknown = "arguments" in params ? params["arguments"] : {}
	if (name === readResourceTool) {
		const named = Option.flatMap(recordOf(args), (record) =>
			resourceNamed(door.catalogue, record["name"])
		)
		return Effect.succeed(
			named.pipe(
				Option.match({
					onNone: (): ToolAnswered =>
						Result.fail({
							code: -32602,
							message: "read_resource names no resource this server lists",
							data: null
						}),
					onSome: (r) => toolResult({ name: r.name, mimeType: r.mimeType, text: r.text })
				})
			)
		)
	}
	const program = typeof name === "string" ? door.programs.get(name) : undefined
	if (program === undefined) {
		return Effect.succeed(
			Result.fail({ code: -32602, message: "no tool of that name", data: null })
		)
	}
	const { member, slots } = program
	const input = toResult(parseInput(member.wire.member.input, wireInputOf(member, args)))
	if (Result.isFailure(input)) {
		const fault: WireJson = {
			kind: input.failure.kind,
			at: Arr.map(input.failure.at, (step) => step)
		}
		return Effect.succeed(toolError({ _tag: "input", retry: "never", fault }))
	}
	const confirm = program.confirm
	if (confirm.kind === "elicit") {
		const confirmation = confirmationOf(confirm, client, params)
		switch (confirmation.kind) {
			case "refused":
				return Effect.succeed(confirmation.answered)
			case "asking":
				return Effect.succeed(
					Result.succeed({
						kind: "inputRequired",
						inputRequests: {
							[confirmKey]: {
								method: "elicitation/create",
								params: {
									mode: "form",
									message: confirmMessage(
										confirm.message,
										confirm.title,
										jsonText(trusted<WireJson>(args))
									),
									requestedSchema: confirm.schema
								}
							}
						}
					})
				)
			case "confirmed":
				break
		}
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

/**
 * The JSON-RPC response of a request's id and its answer in `era`, every member of which is JSON data the door made or
 * read, its status its error's (errorStatus), 200 for a result.
 */
const rpcResponse = (era: Era, id: unknown, answered: Answered): Response =>
	jsonResponse(
		Result.isFailure(answered) ? errorStatus(era, answered.failure.code) : 200,
		trusted<WireJson>(
			answered.pipe(
				Result.match({
					onSuccess: (result) => ({ jsonrpc: "2.0", id, result }),
					onFailure: (error) => ({ jsonrpc: "2.0", id, error })
				})
			)
		)
	)

/** A header's value as its sender wrote it (streamable-http.md Value Encoding): its Base64 sentinel decoded, none where it decodes to no UTF-8. */
const headerValue = (value: string): Option.Option<string> => {
	const open = "=?base64?"
	const close = "?="
	if (!Str.startsWith(open)(value) || !Str.endsWith(close)(value)) {
		return Option.some(value)
	}
	const bytes = base64Bytes(Str.slice(open.length, value.length - close.length)(value))
	return bytes === undefined ? Option.none() : Option.fromUndefinedOr(utf8Text(bytes))
}

/** The methods whose request names its target in an Mcp-Name header (streamable-http.md Standard Request Headers): by its params' member. */
const namedBy: Readonly<Record<string, string>> = {
	"tools/call": "name",
	"resources/read": "uri",
	"prompts/get": "name"
}

/**
 * Whether a modern request's headers state what its body does (streamable-http.md Server Validation): its `_meta`'s
 * revision the modern one its MCP-Protocol-Version header states, its Mcp-Method its method, and its Mcp-Name, where its
 * method names a target, the target its params name, after its encoding is read.
 */
const headersMatch = (
	request: Request,
	method: string,
	params: Readonly<Record<string, unknown>>
): boolean => {
	const target = namedBy[method]
	const name = request.headers.get("mcp-name")
	return (
		Option.exists(
			recordOf(params["_meta"]),
			(meta) => meta["io.modelcontextprotocol/protocolVersion"] === modernRevision
		) &&
		request.headers.get("mcp-method") === method &&
		(target === undefined ||
			(name !== null && Option.exists(headerValue(name), (stated) => stated === params[target])))
	)
}

/**
 * An admitted session's message, its body read: refused where its header states a revision the door does not speak
 * (400, -32022, naming the revisions it does); a request answered in its era, a modern one refused where its headers do
 * not state what its body does (400, -32020); a notification or a response accepted (202).
 */
const messageResponse = (
	door: Door,
	ctx: ServedDbContext,
	request: Request,
	json: unknown
): Effect.Effect<Response> => {
	if (!Predicate.isObject(json) || Arr.isArray(json) || json["jsonrpc"] !== "2.0") {
		return Effect.succeed(
			rpcResponse("legacy", null, rpcError(-32600, "no JSON-RPC 2.0 message", null))
		)
	}
	const message: Readonly<Record<string, unknown>> = json
	const method = message["method"]
	const id = message["id"]
	const stated = statedRevision(request)
	if (stated.kind === "unsupported") {
		return Effect.succeed(
			rpcResponse(
				"modern",
				typeof id === "string" || typeof id === "number" ? id : null,
				rpcError(-32022, "Unsupported protocol version", {
					supported: supportedRevisions,
					requested: stated.requested
				})
			)
		)
	}
	const era = stated.era
	if (typeof method !== "string" || id === undefined) {
		return Effect.succeed(emptyResponse(202, {}))
	}
	if (typeof id !== "string" && typeof id !== "number") {
		return Effect.succeed(
			rpcResponse(era, null, rpcError(-32600, "an id is a text or a number", null))
		)
	}
	return Option.match(paramsOf(message), {
		onNone: () =>
			Effect.succeed(rpcResponse(era, id, rpcError(-32602, "params is an object", null))),
		onSome: (params) =>
			era === "modern" && !headersMatch(request, method, params)
				? Effect.succeed(
						rpcResponse(
							era,
							id,
							rpcError(-32020, "the request's headers do not state what its body does", null)
						)
					)
				: Effect.map(answerOf(door, era, ctx, method, params), (answered) =>
						rpcResponse(era, id, answered)
					)
	})
}

/** The door's answer to a POST at its resource's path. */
const postResponse = (door: Door, request: Request): Effect.Effect<Response> =>
	Effect.gen(function* () {
		const ctx = yield* admitted(door, request)
		const body = yield* bodyJson(ctx, request).pipe(
			Effect.mapError((): DoorRefusal | "unread" => "unread")
		)
		return yield* messageResponse(door, body.ctx, request, body.json)
	}).pipe(
		Effect.catch((refusal) =>
			Effect.succeed(
				refusal === "unread"
					? rpcResponse("legacy", null, rpcError(-32700, "the body is no JSON text", null))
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
 * is its body read, a JSON-RPC message, answered in the era its MCP-Protocol-Version header states (basic/versioning.md;
 * a revision it does not speak 400, -32022, naming those it does). A modern request (2026-07-28) is answered
 * statelessly once its headers state what its body does (its `_meta`'s revision, Mcp-Method, Mcp-Name; else 400,
 * -32020): `server/discover`, `tools/list` (the catalogue's tools as generate wrote them, a tool's view in its
 * `_meta.ui`), `tools/call`, `resources/list` and `resources/read` (an app's `_meta.ui` in its listing and its content), each result complete and naming the server, a cacheable one private and of no freshness, a
 * method it does not answer 404. A legacy request (2025-11-25, 2025-06-18, or no header, as `initialize` sends) is
 * answered as before them: `initialize` (the client's revision where the door speaks it, else its newest legacy one),
 * `ping`, and the same methods. `tools/call` is read_resource, or a program's call by its member's `once` under the
 * config's sla. A notification or a response is accepted (202). No session is kept, and a session id is ignored.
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
		const door = yield* Effect.fromResult(doorOf(catalogue, held, read.sla, read.settings))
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
