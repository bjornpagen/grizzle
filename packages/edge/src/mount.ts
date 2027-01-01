import * as R from "@bjornpagen/grizzle-run"
import { Array as Arr, Context, Duration, Effect, Layer, ManagedRuntime, Result } from "effect"
import type { Signature } from "effect/crypto"
import { FetchHttpClient, type HttpClient } from "effect/http"
import { type Caller, callerOf, notRoleClaims, type Query } from "#edge/authorize.ts"
import {
	type ClerkApi,
	type ClerkBackendConfig,
	type ClerkBackendTag,
	type ClerkConfig,
	clerkCrypto
} from "#edge/clerk.ts"
import { type CommitHook, type CommitSink, commitSinkOf } from "#edge/commit.ts"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type { Endpoints, ToolCall } from "#edge/generated.ts"
import {
	answersOf,
	type DirectAnswer,
	handlerOf,
	providing,
	providingServices,
	respondingWith,
	webResponse
} from "#edge/host.ts"
import { kept } from "#edge/kept.ts"
import { plain, refusalAnswer } from "#edge/mcp.ts"
import { backendConfig } from "#edge/oauth/backend.ts"
import {
	type McpResources,
	type ProtectedResource,
	protectedResource,
	type ResourceDeclaration
} from "#edge/oauth/resource.ts"
import { answerProbe, deployAdmitted, probePath, probeRefused } from "#edge/probe.ts"
import type { Hyperdrive, WorkerContext } from "#edge/runtime.ts"
import {
	type ClerkSources,
	clerkSessions,
	credentialOf,
	grantPayload,
	sessionDecode,
	sessionDecodeVerified,
	type Sessions,
	VerifiedSession,
	verifiedSessions
} from "#edge/sessions.ts"

/**
 * Where a module is mounted (Hosts, by kind), each host with what its database service needs (docs/edge.md "Hosts"):
 *
 * - `workers`: a Cloudflare Worker, its pooler (WorkerPooler) and its deployment's id (the version metadata
 *   binding's `id`) read off its `env` per request; a `pg.Client` per request (R.CloudflareDb).
 * - `node`: a long-lived Node process, its `env` (process.env) and its database connection (R.NodeDb on a
 *   LongLived host).
 * - `vercel`: a Vercel Fluid function, whose instance may freeze between requests (R.NodeDb on a Freezable host),
 *   background work by `waitUntil` from `@vercel/functions`.
 *
 * Every host leases each call's session from the login's one budget and holds none past its call (the runtime's
 * lessor.ts), so no host states a share of the login's connections.
 */
export interface WorkersHost<Env> {
	readonly pooler: WorkerPooler<Env>
	readonly deployment: (env: Env) => string
}

/**
 * The transaction pooler between a Worker and PostgreSQL (the runtime's R.CloudflarePooler), each with what it alone
 * needs, read off the Worker's `env` per request:
 *
 * - `Hyperdrive`: Cloudflare Hyperdrive, its binding (a configuration created `--caching-disabled`) and the Worker's
 *   deploy token (a secret), which admits deploy.ts's cache probe (probe.ts). Each cold isolate proves the binding
 *   caches nothing before its first call, and the Worker serves the probe's route.
 * - `Pooled`: a transaction pooler that caches no read (PgBouncer, as at PlanetScale's port 6432), its connection
 *   string. It has no cache to probe: no isolate runs the probe, and the Worker serves no probe route and holds no
 *   deploy token.
 */
export type WorkerPooler<Env> =
	| {
			readonly tag: "Hyperdrive"
			readonly binding: (env: Env) => Hyperdrive
			readonly deployToken: (env: Env) => string
	  }
	| { readonly tag: "Pooled"; readonly connectionString: (env: Env) => string }

/**
 * The MCP endpoints a mount serves: `Unserved`, where no module lists one; or `Served`, with each MCP endpoint's
 * protected resource by the endpoint's name (`resources`: its URI whole, the one Clerk issues grants for, RFC 8707, at
 * whose path the endpoint is reached and beside which its metadata is answered, RFC 9728 §3.1, and the scopes every
 * grant must hold; the Clerk instance is their authorization server) and the settings its apps' content security
 * policies name, each bound to its origin for this deployment (`settings`).
 */
export type McpDoor =
	| { readonly tag: "Unserved" }
	| {
			readonly tag: "Served"
			readonly resources: { readonly [mcp: string]: ResourceDeclaration }
			readonly settings: { readonly [name: string]: string }
	  }

/** An SQL tool's psql login a host serves: the login, where its sessions go (the server itself), how it signs in. */
interface SqlToolReach {
	readonly login: R.SqlToolLogin
	readonly reach: R.Reach
	readonly credential: R.Credential
}

export interface NodeHost<Env> {
	readonly env: Env
	readonly reach: R.Reach
	readonly credential: R.Credential
	readonly deploymentId: string
	/** Each SQL tool's psql login the module serves (none when it serves none). */
	readonly sqlTools: ReadonlyArray<SqlToolReach>
}

export interface VercelHost<Env> {
	readonly env: Env
	readonly reach: R.Reach
	readonly credential: R.Credential
	readonly deploymentId: string
	readonly sqlTools: ReadonlyArray<SqlToolReach>
	readonly waitUntil: (promise: Promise<unknown>) => void
	readonly attachPool: R.VercelPoolAttacher
}

/**
 * A Worker's module export: its fetch handler (developers.cloudflare.com/workers/runtime-apis/handlers/fetch), and
 * `direct`, one request's direct part (Direct), for an application whose own fetch handler serves the module's login
 * beside the mount. Both are made over the mount's one isolate state per deployment, so a Worker handshakes once per
 * cold isolate however its requests reach the login. `B` records whether the mount's Clerk configuration reaches the
 * Backend API (`"Api"` or `"None"`), holding `direct.caller` to the same attestation discipline as `mount` and
 * `callerPrincipal`.
 */
export interface Worker<Env, L extends string, B extends ClerkBackendTag> {
	readonly fetch: (request: Request, env: Env, context: WorkerContext) => Promise<Response>
	readonly direct: (env: Env, context: WorkerContext) => Direct<L, B>
}

/**
 * One request's direct part of a mounted Worker, over the host's pooler and the mount's isolate:
 *
 * - `db`: login L's QueryDb, for a program the application runs itself.
 * - `verify`: verifies `request`'s `Authorization: Bearer` Clerk session token once using the mount's own Clerk keys
 *   (networkless WebCrypto RS256, zero Clerk Backend API calls) and mints an opaque, mount-bound `VerifiedSession`
 *   carrying `subject`, `expiresAtSeconds`, and the verified JWT `payload`.
 * - `caller`: decodes a `VerifiedSession` minted by this mount into a typed `Caller<L, Name, C>` (`principal` and
 *   `claims`) for one of login L's roles without verifying the JWT a second time; an attested role is admitted only on
 *   a mount reaching Clerk's Backend API (`B = "Api"`).
 * - `call`: the request answered as the Worker's `fetch` answers it (the same route, method, role's claims, input,
 *   SLA, statuses and bodies; host.ts answersOf), taking a `VerifiedSession` minted by this mount (`direct.verify`) so
 *   unverified payloads cannot compile and the JWT is never verified twice. An MCP endpoint's caller is a grant for its
 *   resource, never a session, so its path answers `unauthenticated`. The answer is data (`DirectAnswer`), carrying
 *   the matched `route` beside its status, headers, and unwritten JSON body.
 */
export interface Direct<L extends string, B extends ClerkBackendTag> {
	readonly db: Layer.Layer<R.QueryDb<L>>
	readonly verify: (request: Request) => Effect.Effect<VerifiedSession, RequestRefused>
	readonly caller: <Name extends string, C>(
		session: VerifiedSession,
		role: R.Role<L, Name, C, [B] extends ["Api"] ? boolean : false>
	) => Effect.Effect<Caller<L, Name, C>, RequestRefused>
	readonly call: (request: Request, session: VerifiedSession) => Effect.Effect<DirectAnswer>
}

/**
 * A module mounted in a long-lived process: its Web handler (a Vercel route's `GET`/`POST`, or any Web server's; a Node
 * process serves it with `listen` of the Node entry, packages/edge/src/node.ts), and `dispose`, which ends its
 * services. No host's mount imports a Node server: a Worker's bundle evaluates every module its entry imports, and
 * @effect/platform-node's server does not evaluate in one (docs/edge.md "Hosts").
 */
export interface Mounted {
	readonly fetch: (request: Request) => Promise<Response>
	readonly dispose: () => Promise<void>
}

const clerkSources = <Env>(clerk: ClerkConfig<Env>, env: Env): ClerkSources => ({
	keys: {
		issuer: clerk.issuer,
		pem: clerk.jwtKey(env),
		authorizedParties: clerk.authorizedParties,
		tokenLifetimeSeconds: clerk.tokenLifetimeSeconds
	},
	backend:
		clerk.backend.tag === "None"
			? clerk.backend
			: {
					tag: "Api",
					apiUrl: clerk.backend.apiUrl,
					secretKey: clerk.backend.secretKey(env),
					organizations: clerk.backend.organizations
				}
})

/** Every role name among `modules` whose endpoint, MCP tool or SQL tool audit reads attested memberships. */
const attestedRolesOf = <S>(
	modules: ReadonlyArray<Endpoints<string, S, boolean>>
): ReadonlyArray<string> =>
	Arr.dedupe(
		Arr.flatMap(modules, (module) => [
			...Arr.map(
				Arr.filter(module.http, (ep) => ep.readsAttestation),
				(ep) => ep.role
			),
			...Arr.flatMap(module.mcp, (mcp) => [
				...Arr.map(
					Arr.filter(mcp.tools, (t) => t.call.readsAttestation),
					(t) => t.call.role
				),
				...Arr.map(
					Arr.filter(mcp.sqlTools, (t) => t.audit.readsAttestation),
					(t) => t.audit.role
				)
			])
		])
	)

/**
 * Why a Clerk configuration's Backend API part cannot stand under a mount, read once when the mount is built: a
 * Backend API whose reads cannot be made (oauth/backend.ts backendConfig); none where the mount serves MCP
 * endpoints, whose callers are grants the Backend API alone verifies; or none where any mounted module or endpoint
 * reads attested memberships, which the Backend API alone attests.
 */
export const backendFault = <Env, S>(
	clerk: ClerkConfig<Env>,
	mcp: McpDoor,
	modules: ReadonlyArray<Endpoints<string, S, boolean>>
): Result.Result<void, string> => {
	if (clerk.backend.tag === "Api") {
		return backendConfig(clerk.backend.apiUrl, clerk.backend.organizations)
	}
	if (mcp.tag === "Served") {
		return Result.fail(
			"it states no Backend API (backend None), and the mount serves MCP endpoints, whose callers' grants the Backend API alone verifies: state backend Api, or mcp Unserved"
		)
	}
	const attestedRoles = attestedRolesOf(modules)
	if (attestedRoles.length > 0 || Arr.some(modules, (module) => module.readsAttestation)) {
		const naming = attestedRoles.length > 0 ? ` (${Arr.join(attestedRoles, ", ")})` : ""
		return Result.fail(
			`it states no Backend API (backend None), and the mounted modules read attested memberships${naming}, which the Backend API alone attests: state backend Api`
		)
	}
	return Result.void
}

/** What a request verifies its caller with: Web Crypto for session tokens, the platform's fetch
 * (FetchHttpClient) for Clerk's Backend API. */
export const clerkServices: Layer.Layer<Signature.Signature | HttpClient.HttpClient> = Layer.merge(
	clerkCrypto,
	FetchHttpClient.layer
)

/**
 * What credentials a caller of the deployment that is no endpoint admits: Clerk session tokens alone (a Next.js server
 * action, its token the `__session` cookie's), or those and Clerk OAuth grants issued for `resource` (a route an MCP
 * client reaches with the grant its door's resource holds; `resource` is the declaration `mount`'s `mcp` states).
 */
export type Admits =
	| { readonly kind: "sessions" }
	| { readonly kind: "sessionsAndGrants"; readonly resource: ResourceDeclaration }

/**
 * Who a presented bearer token names as `role`, for a caller of the deployment that is no endpoint. The token is read
 * once into its kind (sessions.ts credentialOf) and verified by that kind's one verifier, the one its endpoints use: a
 * session token as an HTTP endpoint's caller is (sessions.ts sessionDecode, attesting memberships only when `role`
 * reads `attested`), a grant as an MCP endpoint's caller is (sessions.ts grantPayload), each under the Clerk
 * configuration `mount` takes; then the role's claims decoded as a generated endpoint's `authorize` decodes them
 * (authorize.ts callerOf), answered as the principal its calls run as beside its claims typed as the role types them,
 * decoded once. Refused as an endpoint refuses: no Clerk credential, a grant where `admits` takes sessions alone, a
 * token Clerk did not issue, an expired one or another party's `unauthenticated` (401), claims not the role's
 * `forbidden` (403). A grant resource that is no canonical one is the deployment's defect, as `mount` throws on it. It
 * needs Clerk's services (clerkServices), which the application's runtime provides once, at its entry point.
 * A `clerk` that reaches no Backend API (clerk.ts ClerkBackendConfig `None`) is taken only where `admits` is session
 * tokens alone: a grant is verified by the Backend API alone, so admitting grants over it is a type error, and every
 * grant presented to it is refused `unauthenticated`.
 */
export const callerPrincipal = <
	Env,
	L extends string,
	Name extends string,
	C,
	Attested extends boolean,
	A extends Admits
>(
	clerk: ClerkConfig<Env> &
		([A] extends [{ readonly kind: "sessions" }]
			? [Attested] extends [false]
				? unknown
				: ClerkApi<Env>
			: ClerkApi<Env>),
	env: Env,
	role: R.Role<L, Name, C, Attested>,
	admits: A,
	token: string
): Effect.Effect<Caller<L, Name, C>, RequestRefused, Signature.Signature | HttpClient.HttpClient> =>
	Effect.gen(function* () {
		if (clerk.backend.tag === "None" && role.readsAttestation) {
			return yield* Effect.die(
				new Error(
					`grizzle-edge: the Clerk configuration: it states no Backend API (backend None), and role ${role.name} reads attested memberships, which the Backend API alone attests: state backend Api`
				)
			)
		}
		const sources = clerkSources(clerk, env)
		const credential = yield* Effect.fromResult(credentialOf(token))
		const caller = yield* credential.kind === "session"
			? sessionDecode(sources, credential.token, (payload) => callerOf(role, payload))
			: admits.kind === "sessions"
				? Effect.fail(
						new RequestRefused({
							kind: "unauthenticated",
							detail: "a Clerk OAuth grant where this caller admits session tokens alone"
						})
					)
				: Effect.flatMap(grantResource(admits.resource, clerk.issuer), (resource) =>
						Effect.map(grantPayload(sources, resource, credential.token), (payload) =>
							callerOf(role, payload)
						)
					)
		return caller.tag === "InputRefused"
			? yield* notRoleClaims(role.name, caller.fault)
			: caller.value
	})

/** The protected resource a grant must be issued for, or the deployment's defect where its declaration names none. */
const grantResource = (
	declared: ResourceDeclaration,
	issuer: string
): Effect.Effect<ProtectedResource> =>
	Result.match(protectedResource(declared, issuer), {
		onSuccess: Effect.succeed,
		onFailure: (fault) => Effect.die(new Error(`grizzle-edge: a grant's resource: ${fault}`))
	})

/** How a host runs each step of a request: its services provided, within `slaMillis` from its start (R.Deadline). */
const runnerOf =
	<S>(provide: <A, E>(self: Effect.Effect<A, E, S>) => Effect.Effect<A, E | CallError>) =>
	<A, E>(self: Effect.Effect<A, E, S | R.Deadline>, slaMillis: number) =>
		provide(self.pipe(R.Deadline.within(Duration.millis(slaMillis))))

/**
 * Whether a mount supplies a `DenQueue` for writes that wake den flows:
 * - `None`: no mounted endpoint's write wakes a flow (`modules` need `Query<L>` alone; mounting a module that requires
 *   `R.DenQueue` is a compile-time type error, and a module holding any write with non-empty `wakes` throws at mount).
 * - `Queue`: supplies the deployment's `DenQueue` layer from `env`, required whenever any mounted endpoint's write
 *   wakes a den flow; committed writes ring their flows off-path via the host's background runner (`ctx.waitUntil` on
 *   Workers/Vercel, detached fiber on Node).
 */
export type DenWake<Env> =
	| { readonly tag: "None" }
	| { readonly tag: "Queue"; readonly layer: (env: Env) => Layer.Layer<R.DenQueue> }

/** Whether one module's calls require `R.DenQueue` in their Effect environment. */
type ModuleNeedsDenQueue<M> =
	M extends Endpoints<string, infer S, boolean>
		? R.DenQueue extends S
			? "NeedsQueue"
			: "Quiet"
		: "Quiet"

/**
 * The `DenWake` type admitted for `Ms`: when any module in `Ms` requires `R.DenQueue`, `denWake` must be the `Queue`
 * arm (failing closed on `{ tag: "None" }` and on unnarrowed `DenWake<Env>` unions); otherwise either arm is admitted.
 */
type DenWakeFor<Env, Ms extends ReadonlyArray<unknown>> =
	"NeedsQueue" extends ModuleNeedsDenQueue<Ms[number]>
		? Extract<DenWake<Env>, { readonly tag: "Queue" }>
		: DenWake<Env>

/**
 * The modules a mount serves, one per login: each a generated module's `<login>Endpoints`, typed by its own login, so
 * each module's calls need its own login's sessions (R.QueryDb<L>) and no other's, plus `Extra` (`R.DenQueue` where a
 * served write wakes a den flow, `never` otherwise).
 */
export type Modules<Ls extends ReadonlyArray<string>, Extra> = {
	readonly [I in keyof Ls]: Endpoints<Ls[I], Query<Ls[I]> | Extra, boolean>
}

/** What a bound module's calls still need: the call's deadline, the SQL tools' sessions, and the host's `X`. */
type Bound<X> = R.Deadline | R.SqlToolDb | X

/**
 * Login L's sessions, provided to a call: its QueryDb (keyed by L's name, the only sessions a principal of L is served
 * by), needing the host's `X` (a Worker's request) and carrying `Extra` (`R.DenQueue` where served).
 */
type SessionsOf<L extends string, Extra, X> = <A, E>(
	self: Effect.Effect<A, E, Query<L> | Extra>
) => Effect.Effect<A, E, Bound<X | Extra>>

/** A call bound to its login's sessions: every run of it provided them, and nothing else. */
const boundCall = <L extends string, Extra, X, C extends ToolCall<Query<L> | Extra>>(
	call: C,
	sessions: SessionsOf<L, Extra, X>
): Omit<C, "authorize"> & ToolCall<Bound<X | Extra>> => ({
	...call,
	authorize: (payload) => {
		const authorized = call.authorize(payload)
		return authorized.tag === "InputRefused"
			? authorized
			: {
					tag: "Encoded",
					value: {
						viewerHash: authorized.value.viewerHash,
						admitted: sessions(authorized.value.admitted),
						input: (json) => {
							const prepared = authorized.value.input(json)
							return prepared.tag === "InputRefused"
								? prepared
								: { tag: "Encoded", value: { run: sessions(prepared.value.run) } }
						}
					}
				}
	}
})

/**
 * A module bound to its own login's sessions (metis's G1): every call of it, an HTTP endpoint's, a tool's or an SQL
 * tool's audit, runs with login L's sessions provided at the call and no other login's, so a mount over several logins
 * cannot run a call on another login's session: the bound calls need no QueryDb at all.
 */
const bound = <L extends string, Extra, X, Attested extends boolean>(
	module: Endpoints<L, Query<L> | Extra, Attested>,
	sessions: SessionsOf<L, Extra, X>
): Endpoints<L, Bound<X | Extra>, Attested> => ({
	login: module.login,
	readsAttestation: module.readsAttestation,
	http: Arr.map(module.http, (endpoint) => boundCall(endpoint, sessions)),
	mcp: Arr.map(module.mcp, (mcp) => ({
		...mcp,
		tools: Arr.map(mcp.tools, (tool) => ({ ...tool, call: boundCall(tool.call, sessions) })),
		sqlTools: Arr.map(mcp.sqlTools, (tool) => ({ ...tool, audit: boundCall(tool.audit, sessions) }))
	}))
})

/** Every den flow name any mounted HTTP endpoint, MCP tool, or MCP SQL tool audit wakes, deduplicated. */
const wokenFlowsOf = <S>(
	modules: ReadonlyArray<Endpoints<string, S, boolean>>
): ReadonlyArray<string> => {
	const flows: Array<string> = []
	const collect = (call: ToolCall<S>): void => {
		if (call.program.tag === "Write") {
			for (const flow of call.program.wakes) {
				flows.push(flow)
			}
		}
	}
	for (const module of modules) {
		for (const endpoint of module.http) {
			collect(endpoint)
		}
		for (const mcp of module.mcp) {
			for (const tool of mcp.tools) {
				collect(tool.call)
			}
			for (const sqlTool of mcp.sqlTools) {
				collect(sqlTool.audit)
			}
		}
	}
	return Arr.dedupe(flows)
}

/**
 * Defense-in-depth `DenQueue` for a `None` mount: unreachable for valid modules because `mount` throws at evaluation
 * when any mounted write has non-empty `wakes`, and fails closed if bypassed dynamically.
 */
const noDenQueue: Layer.Layer<R.DenQueue> = Layer.succeed(R.DenQueue, {
	ring: (wakes) =>
		Effect.die(
			new Error(
				`grizzle-edge: a mounted write rang ${Arr.join(
					Arr.map(wakes, (w) => w.wake.flow),
					", "
				)}, and the mount's denWake is None`
			)
		)
})

/** A Worker's request, which its login's session through the Worker's pooler is made of (R.CloudflareDb). */
class WorkerRequest extends Context.Service<
	WorkerRequest,
	R.CloudflareRequest & { readonly deploymentId: string }
>()("@bjornpagen/grizzle-edge/mount/WorkerRequest") {}

/** The connection string a request reaches the Worker's pooler with. */
const poolerConnection = <Env>(pooler: WorkerPooler<Env>, env: Env): string => {
	switch (pooler.tag) {
		case "Hyperdrive":
			return pooler.binding(env).connectionString
		case "Pooled":
			return pooler.connectionString(env)
	}
}

/**
 * A Worker over one login's module: its pooler reaches that login alone (and serves no SQL tool's psql login), so a
 * Worker mounts one module; more throws, as an SQL tool does.
 */
const workers = <Env, L extends string, B extends ClerkBackendTag>(
	module: Endpoints<L, Query<L> | R.DenQueue, boolean>,
	more: number,
	clerk: ClerkConfig<Env>,
	resources: McpResources,
	mcpSettings: { readonly [name: string]: string },
	onCommit: CommitHook<Env>,
	denWake: DenWake<Env>,
	host: WorkersHost<Env>
): Worker<Env, L, B> => {
	if (more > 0) {
		throw new Error("grizzle-edge: a Worker mounts one login's module (its pooler's)")
	}
	if (Arr.some(module.mcp, (mcp) => mcp.sqlTools.length > 0)) {
		throw new Error(
			"grizzle-edge: a Worker serves no SQL tool (its pooler reaches the module's one login)"
		)
	}
	const mountIdentity = {}
	const sla = Duration.millis(module.login.slaMillis)
	const isolates = new Map<string, R.CloudflareIsolate<L>>()
	const isolateOf = (deployment: string) =>
		isolates.getOrInsertComputed(deployment, () => R.CloudflareDb.isolate(module.login, deployment))
	const answers = answersOf<
		Bound<WorkerRequest | R.DenQueue> | Signature.Signature | HttpClient.HttpClient
	>(
		[
			bound<L, R.DenQueue, WorkerRequest, boolean>(module, (self) =>
				Effect.gen(function* () {
					const request = yield* WorkerRequest
					return yield* self.pipe(
						Effect.provideService(
							R.QueryDb.of(module.login.name),
							R.CloudflareDb.session(isolateOf(request.deploymentId), request)
						)
					)
				})
			)
		],
		mcpSettings,
		resources
	)
	const handler = respondingWith(answers)
	const requestOf = (env: Env, context: WorkerContext) => ({
		connectionString: poolerConnection(host.pooler, env),
		pooler: host.pooler.tag,
		waitUntil: (promise: Promise<unknown>) => context.waitUntil(promise),
		deploymentId: host.deployment(env)
	})
	const denQueueOf = (env: Env): Layer.Layer<R.DenQueue> =>
		denWake.tag === "Queue" ? denWake.layer(env) : noDenQueue
	const servingOf = (
		workerRequest: ReturnType<typeof requestOf>,
		denQueue: Layer.Layer<R.DenQueue>,
		sessions: Sessions<Signature.Signature | HttpClient.HttpClient>,
		sink: CommitSink
	) => ({
		sessions,
		authorizedParties: clerk.authorizedParties,
		provide: runnerOf(
			providing(
				Layer.mergeAll(
					clerkServices,
					R.noSqlTools,
					Layer.succeed(WorkerRequest, workerRequest),
					denQueue
				)
			)
		),
		onCommit: sink
	})
	return {
		fetch: (request, env, context) => {
			const workerRequest = requestOf(env, context)
			const pooler = host.pooler
			if (pooler.tag === "Hyperdrive" && new URL(request.url).pathname === probePath) {
				if (!deployAdmitted(request, pooler.deployToken(env))) {
					return Promise.resolve(webResponse(probeRefused))
				}
				const probed = answerProbe(request, module.login.name).pipe(
					R.Deadline.within(sla),
					providing(R.CloudflareDb.layer(isolateOf(workerRequest.deploymentId), workerRequest))
				)
				return Effect.runPromise(
					probed.pipe(
						Effect.catch((unavailable) => unavailable.pipe(refusalAnswer(plain), Effect.succeed)),
						Effect.map(webResponse)
					)
				)
			}
			return handler(
				request,
				servingOf(
					workerRequest,
					denQueueOf(env),
					clerkSessions(clerkSources(clerk, env)),
					commitSinkOf(onCommit, env, context)
				)
			)
		},
		direct: (env, context) => {
			const workerRequest = requestOf(env, context)
			const sources = clerkSources(clerk, env)
			const sink = commitSinkOf(onCommit, env, context)
			const denQueue = denQueueOf(env)
			return {
				db: R.CloudflareDb.layer(isolateOf(workerRequest.deploymentId), workerRequest),
				verify: (request) =>
					VerifiedSession.verify(mountIdentity, sources, request).pipe(
						providingServices(clerkCrypto)
					),
				caller: (session, role) => {
					if (sources.backend.tag === "None" && role.readsAttestation) {
						return Effect.die(
							new Error(
								`grizzle-edge: the Clerk configuration: it states no Backend API (backend None), and role ${role.name} reads attested memberships, which the Backend API alone attests: state backend Api`
							)
						)
					}
					return Effect.flatMap(
						sessionDecodeVerified(mountIdentity, sources, session, (payload) =>
							callerOf(role, payload)
						),
						(decoded) =>
							decoded.tag === "InputRefused"
								? notRoleClaims(role.name, decoded.fault)
								: Effect.succeed(decoded.value)
					).pipe(providingServices(clerkServices))
				},
				call: (request, session) =>
					answers(
						request,
						servingOf(
							workerRequest,
							denQueue,
							verifiedSessions(mountIdentity, sources, session),
							sink
						)
					)
			}
		}
	}
}

/**
 * A long-lived host's modules, each bound to its own login's sessions (R.NodeDb, built once per login and kept, keyed by
 * the login's name), and their disposal. The one way a long-lived host's modules meet their sessions.
 */
const boundModulesWith = <Ls extends readonly [string, ...Array<string>], Extra>(
	modules: Modules<Ls, Extra>,
	host: {
		readonly reach: R.Reach
		readonly credential: R.Credential
		readonly deploymentId: string
	},
	kind: R.Host
): {
	readonly modules: Arr.NonEmptyReadonlyArray<Endpoints<string, Bound<Extra>, boolean>>
	readonly dispose: () => Promise<void>
} => {
	const each = <L extends string>(module: Endpoints<L, Query<L> | Extra, boolean>) => {
		const runtime = ManagedRuntime.make(
			R.NodeDb.layer({
				login: module.login,
				reach: host.reach,
				credential: host.credential,
				host: kind,
				deploymentId: host.deploymentId
			})
		)
		return {
			module: bound<L, Extra, never, boolean>(module, (self) =>
				Effect.flatMap(runtime.contextEffect, (context) => Effect.provideContext(self, context))
			),
			dispose: () => runtime.dispose()
		}
	}
	const [head, ...tail] = modules
	const first = each(head)
	const rest: Array<ReturnType<typeof each>> = []
	for (const module of tail) {
		rest.push(each(module))
	}
	return {
		modules: [first.module, ...Arr.map(rest, (r) => r.module)],
		dispose: () => Promise.all(Arr.map([first, ...rest], (r) => r.dispose())).then(() => undefined)
	}
}

export const boundModules = <Ls extends readonly [string, ...Array<string>]>(
	modules: Modules<Ls, never>,
	host: {
		readonly reach: R.Reach
		readonly credential: R.Credential
		readonly deploymentId: string
	},
	kind: R.Host
): {
	readonly modules: Arr.NonEmptyReadonlyArray<Endpoints<string, Bound<never>, boolean>>
	readonly dispose: () => Promise<void>
} => boundModulesWith(modules, host, kind)

/** A long-lived host's mount: its bound modules' handler, its SQL tools, DenQueue, and Clerk's services kept, every call within its login's SLA. */
const longLived = <Env, Ls extends readonly [string, ...Array<string>]>(
	modules: Modules<Ls, R.DenQueue>,
	clerk: ClerkConfig<Env>,
	resources: McpResources,
	mcpSettings: { readonly [name: string]: string },
	onCommit: CommitHook<Env>,
	denWake: DenWake<Env>,
	host: {
		readonly env: Env
		readonly reach: R.Reach
		readonly credential: R.Credential
		readonly deploymentId: string
		readonly sqlTools: ReadonlyArray<SqlToolReach>
	},
	kind: R.Host
): Mounted => {
	const sessions = boundModulesWith(modules, host, kind)
	const handler = handlerOf<Bound<R.DenQueue> | Signature.Signature | HttpClient.HttpClient>(
		sessions.modules,
		mcpSettings,
		resources
	)
	const services = kept(
		Layer.mergeAll(
			R.NodeDb.sqlTools(sqlToolsServed(sessions.modules, host.sqlTools, kind, host.deploymentId)),
			clerkServices,
			denWake.tag === "Queue" ? denWake.layer(host.env) : noDenQueue
		)
	)
	const verified = clerkSessions(clerkSources(clerk, host.env))
	const context: WorkerContext =
		kind.tag === "Freezable" || kind.tag === "Vercel"
			? { waitUntil: kind.waitUntil }
			: {
					waitUntil: (promise) => {
						void promise
					}
				}
	const sink = commitSinkOf(onCommit, host.env, context)
	return {
		fetch: (request) =>
			handler(request, {
				sessions: verified,
				authorizedParties: clerk.authorizedParties,
				provide: runnerOf(services.provide),
				onCommit: sink
			}),
		dispose: () => Promise.all([services.dispose(), sessions.dispose()]).then(() => undefined)
	}
}

/**
 * A mount's MCP endpoints as the handler takes them: their protected resources and their apps' settings, none of
 * either where the mount serves no MCP endpoint. A mount whose statement its modules contradict throws: `Unserved`
 * over a module that lists an MCP endpoint, or `Served` over modules that list none.
 */
const doorOf = <S>(
	door: McpDoor,
	modules: ReadonlyArray<Endpoints<string, S, boolean>>,
	authorizationServer: string
): { readonly resources: McpResources; readonly settings: { readonly [name: string]: string } } => {
	const listed = Arr.dedupe(
		Arr.map(
			Arr.flatMap(modules, (module) => module.mcp),
			(mcp) => mcp.name
		)
	)
	switch (door.tag) {
		case "Unserved": {
			if (listed.length > 0) {
				throw new Error(
					`grizzle-edge: the mount serves no MCP endpoint, and its modules list ${Arr.join(listed, ", ")}`
				)
			}
			return { resources: { authorizationServer, endpoints: {} }, settings: {} }
		}
		case "Served": {
			if (listed.length === 0) {
				throw new Error("grizzle-edge: the mount serves MCP endpoints, and its modules list none")
			}
			return {
				resources: { authorizationServer, endpoints: door.resources },
				settings: door.settings
			}
		}
	}
}

/** Each host by its kind. */
export interface Hosts<Env> {
	readonly workers: WorkersHost<Env>
	readonly node: NodeHost<Env>
	readonly vercel: VercelHost<Env>
}

/** What each host's mount answers: a Worker, or a long-lived process's handler. */
interface MountedBy<
	Env,
	Ls extends readonly [string, ...Array<string>],
	B extends ClerkBackendTag
> {
	readonly workers: Worker<Env, Ls[0], B>
	readonly node: Mounted
	readonly vercel: Mounted
}

/**
 * The SQL tools' logins a long-lived host serves, each SQL tool of the modules among them; a module whose SQL tool's
 * login the host does not reach throws, so a host that would answer it with no session never starts.
 */
const sqlToolsServed = <S>(
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, S, boolean>>,
	logins: ReadonlyArray<SqlToolReach>,
	host: R.Host,
	deploymentId: string
): ReadonlyArray<R.SqlToolOptions> => {
	for (const mcp of Arr.flatMap(modules, (module) => module.mcp)) {
		for (const tool of mcp.sqlTools) {
			if (!Arr.some(logins, (l) => l.login.name === tool.login)) {
				throw new Error(
					`grizzle-edge: the host reaches no session for the SQL tool ${tool.name}'s login ${tool.login}`
				)
			}
		}
	}
	return Arr.map(logins, (l) => ({ ...l, host, deploymentId }))
}

/**
 * Mounts endpoints modules, one per login (a generated module's `<login>Endpoints` exports), on their host (Host), every
 * HTTP endpoint's caller a verified Clerk session token, every MCP endpoint an OAuth 2.1 protected resource whose caller
 * is a Clerk OAuth grant issued for it (sessions.ts), every call run by grizzle's runtime on its own login's session
 * (each module bound to its login's sessions alone) within that login's SLA (R.Deadline), the modules' tables built once
 * (host.ts handlerOf). The MCP endpoints of one name, of every module, are served as one MCP endpoint at one protected
 * resource (metis's one staff door): each tool runs as its own principal on its own login's session, and a caller is
 * answered only what its claims admit (mcp.ts).
 * `mcp` states the mount's MCP endpoints (McpDoor): `Unserved` where no module lists one, and a module that lists one
 * throws; `Served` with every MCP endpoint's protected resource and its apps' settings, and modules that list none, an
 * MCP endpoint that declares no resource, a declaration naming none or a setting no app names throws.
 * A `clerk` that reaches no Backend API (clerk.ts ClerkBackendConfig `None`) is taken only where `mcp` is `Unserved`
 * and every mounted module states `readsAttestation: false`: an MCP endpoint's caller is a grant and an attested role's
 * memberships come from the Backend API alone, so either over `None` is a type error, and the mount throws
 * (backendFault).
 */
export const mount = <
	Env,
	const Ls extends readonly [string, ...Array<string>],
	const Ms extends Modules<Ls, R.DenQueue>,
	K extends keyof Hosts<Env>,
	M extends McpDoor,
	const B extends ClerkBackendTag
>(options: {
	readonly modules: Ms & Modules<Ls, R.DenQueue>
	readonly clerk: ClerkConfig<Env> & {
		readonly backend: Extract<ClerkBackendConfig<Env>, { readonly tag: B }>
	} & ([M] extends [{ readonly tag: "Unserved" }]
			? [Ms[number]["readsAttestation"]] extends [false]
				? unknown
				: ClerkApi<Env>
			: ClerkApi<Env>)
	readonly mcp: M
	readonly onCommit: CommitHook<Env>
	readonly denWake: DenWakeFor<Env, Ms>
	readonly kind: K
	readonly host: Hosts<Env>[K]
}): MountedBy<Env, Ls, B>[K] => {
	Result.getOrThrowWith(
		backendFault(options.clerk, options.mcp, options.modules),
		(fault) => new Error(`grizzle-edge: the Clerk configuration: ${fault}`)
	)
	const { clerk, onCommit } = options
	const denWake: DenWake<Env> = options.denWake
	const woken = wokenFlowsOf(options.modules)
	if (denWake.tag === "None" && woken.length > 0) {
		throw new Error(
			`grizzle-edge: mounted endpoints wake den flows (${Arr.join(woken, ", ")}), and denWake is None: state denWake Queue`
		)
	}
	const { resources, settings: mcpSettings } = doorOf(options.mcp, options.modules, clerk.issuer)
	const [first, ...rest] = options.modules
	const mounters: {
		readonly [H in keyof Hosts<Env>]: (host: Hosts<Env>[H]) => MountedBy<Env, Ls, B>[H]
	} = {
		workers: (host) =>
			workers(first, rest.length, clerk, resources, mcpSettings, onCommit, denWake, host),
		node: (host) =>
			longLived(options.modules, clerk, resources, mcpSettings, onCommit, denWake, host, {
				tag: "LongLived"
			}),
		vercel: (host) =>
			longLived(options.modules, clerk, resources, mcpSettings, onCommit, denWake, host, {
				tag: "Vercel",
				waitUntil: host.waitUntil,
				attachPool: host.attachPool
			})
	}
	return mounters[options.kind](options.host)
}
