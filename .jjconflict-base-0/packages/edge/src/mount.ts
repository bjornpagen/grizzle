import * as R from "@bjornpagen/grizzle-run"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { Duration, Effect, Layer, Result, type Scope } from "effect"
import type { Signature } from "effect/crypto"
import { FetchHttpClient, type HttpClient } from "effect/http"
import type * as Pg from "pg"
import type { Query } from "#edge/authorize.ts"
import { type ClerkConfig, clerkCrypto } from "#edge/clerk.ts"
import type { Endpoints } from "#edge/generated.ts"
import { type Handler, handlerOf, providing, webResponse } from "#edge/host.ts"
=======
import type { Json } from "@bjornpagen/grizzle-text/json"
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	Array as Arr,
	Context,
	Duration,
	Effect,
	Layer,
	ManagedRuntime,
	Result,
	type Scope
} from "effect"
import type { Signature } from "effect/crypto"
import { FetchHttpClient, type HttpClient } from "effect/http"
import { type Caller, callerOf, notRoleClaims, type Query } from "#edge/authorize.ts"
import { type ClerkConfig, clerkCrypto } from "#edge/clerk.ts"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type { Endpoints, ToolCall } from "#edge/generated.ts"
import { handlerOf, providing, webResponse } from "#edge/host.ts"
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
import { kept } from "#edge/kept.ts"
import { plain, refusalAnswer } from "#edge/mcp.ts"
import { listen } from "#edge/node.ts"
import { backendConfig } from "#edge/oauth/backend.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import type { ResourceDeclaration } from "#edge/oauth/resource.ts"
import { answerProbe, deployAdmitted, probePath, probeRefused } from "#edge/probe.ts"
import type { Hyperdrive, WorkerContext } from "#edge/runtime.ts"
import { type ClerkSources, clerkSessions } from "#edge/sessions.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
	sessionPayload
} from "#edge/sessions.ts"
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

/**
 * Where a module is mounted (Hosts, by kind), each host with what its database service needs (docs/edge.md "Hosts"):
 *
 * - `workers`: a Cloudflare Worker, its Hyperdrive binding (a configuration created `--caching-disabled`) and its
 *   deployment's id (the version metadata binding's `id`) read off its `env` per request; a `pg.Client` per request
 *   (R.CloudflareDb); its deploy token (a Worker secret) admits deploy.ts's cache probe (probe.ts).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * - `node`: a long-lived Node process, its `env` (process.env) and its database connection; `pg.Pool`s for the
 *   process (R.NodeDb).
 * - `vercel`: a Vercel Fluid function, the same pools, each handed to `attachDatabasePool` as it is made, background
 *   work by `waitUntil` (R.VercelDb), both from `@vercel/functions`.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * - `node`: a long-lived Node process, its `env` (process.env) and its database connection (R.NodeDb on a
 *   LongLived host).
 * - `vercel`: a Vercel Fluid function, whose instance may freeze between requests (R.NodeDb on a Freezable host),
 *   background work by `waitUntil` from `@vercel/functions`.
 *
 * Every host leases each call's session from the login's one budget and holds none past its call (the runtime's
 * lessor.ts), so no host states a share of the login's connections.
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
 */
export interface WorkersHost<Env> {
	readonly hyperdrive: (env: Env) => Hyperdrive
	readonly deployment: (env: Env) => string
	readonly deployToken: (env: Env) => string
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export interface NodeHost<Env> {
	readonly env: Env
	readonly connection: Pg.ClientConfig
	readonly deploymentId: string
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** An SQL tool's psql login a host serves: the login, where its sessions go (the server itself), how it signs in. */
export interface SqlToolReach {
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
}

export interface VercelHost<Env> {
	readonly env: Env
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly connection: Pg.ClientConfig
	readonly deploymentId: string
	readonly attachDatabasePool: (pool: Pg.Pool) => void
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly reach: R.Reach
	readonly credential: R.Credential
	readonly deploymentId: string
	readonly sqlTools: ReadonlyArray<SqlToolReach>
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
	readonly waitUntil: (promise: Promise<unknown>) => void
}

/** A Worker's module export: its fetch handler (developers.cloudflare.com/workers/runtime-apis/handlers/fetch). */
export interface Worker<Env> {
	readonly fetch: (request: Request, env: Env, context: WorkerContext) => Promise<Response>
}

/**
 * A module mounted in a long-lived process: its Web handler (a Vercel route's `GET`/`POST`, or any Web server's), a
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * Node HTTP server on 127.0.0.1 at a port until its scope closes (node only), and `dispose`, which ends its pools.
=======
 * Node HTTP server on 127.0.0.1 at a port until its scope closes (node only), and `dispose`, which ends its services.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * Node HTTP server on 127.0.0.1 at a port until its scope closes (node only), and `dispose`, which ends its services.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * Node HTTP server on 127.0.0.1 at a port until its scope closes (node only), and `dispose`, which ends its services.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * Node HTTP server on 127.0.0.1 at a port until its scope closes (node only), and `dispose`, which ends its services.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
export interface Mounted {
	readonly fetch: (request: Request) => Promise<Response>
	readonly dispose: () => Promise<void>
}

/** A Node process's mount: its Web handler, and a server listening at `port`, answering the origin it listens at. */
export interface NodeMounted extends Mounted {
	readonly listen: (port: number) => Effect.Effect<string, never, Scope.Scope>
}

const clerkSources = <Env>(clerk: ClerkConfig<Env>, env: Env): ClerkSources => ({
	keys: {
		issuer: clerk.issuer,
		pem: clerk.jwtKey(env),
		authorizedParties: clerk.authorizedParties,
		tokenLifetimeSeconds: clerk.tokenLifetimeSeconds
	},
	backend: { apiUrl: clerk.apiUrl, secretKey: clerk.secretKey(env) },
	organizations: clerk.organizations
})

/** What a request verifies its caller with: Web Crypto for session tokens, the platform's fetch
 * (FetchHttpClient) for Clerk's Backend API. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const clerkServices: Layer.Layer<Signature.Signature | HttpClient.HttpClient> = Layer.merge(
=======
export const clerkServices: Layer.Layer<Signature.Signature | HttpClient.HttpClient> = Layer.merge(
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
export const clerkServices: Layer.Layer<Signature.Signature | HttpClient.HttpClient> = Layer.merge(
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export const clerkServices: Layer.Layer<Signature.Signature | HttpClient.HttpClient> = Layer.merge(
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export const clerkServices: Layer.Layer<Signature.Signature | HttpClient.HttpClient> = Layer.merge(
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	clerkCrypto,
	FetchHttpClient.layer
)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const workers = <Env>(
	module: Endpoints<Query>,
	handler: Handler<Query | Signature.Signature | HttpClient.HttpClient>,
	clerk: ClerkConfig<Env>,
	host: WorkersHost<Env>
): Worker<Env> => {
	const sla = Duration.millis(module.login.slaMillis)
	const isolates = new Map<string, R.CloudflareIsolate>()
	return {
		fetch: (request, env, context) => {
			const deployment = host.deployment(env)
			const isolate = isolates.getOrInsertComputed(deployment, () =>
				R.CloudflareDb.isolate(module.login, deployment)
			)
			const services = Layer.merge(
				clerkServices,
				R.CloudflareDb.layer(isolate, {
					connectionString: host.hyperdrive(env).connectionString,
					waitUntil: (promise) => context.waitUntil(promise)
				})
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * What credentials a caller of the deployment that is no endpoint admits: Clerk session tokens alone (a Next.js server
 * action, its token the `__session` cookie's), or those and Clerk OAuth grants issued for `resource` (a route an MCP
 * client reaches with the grant its door's resource holds; `resource` is the declaration `mount`'s mcpResources states).
 */
export type Admits =
	| { readonly kind: "sessions" }
	| { readonly kind: "sessionsAndGrants"; readonly resource: ResourceDeclaration }

/**
 * Who a presented bearer token names as `role`, for a caller of the deployment that is no endpoint. The token is read
 * once into its kind (sessions.ts credentialOf) and verified by that kind's one verifier, the one its endpoints use: a
 * session token as an HTTP endpoint's caller is (sessions.ts sessionPayload), a grant as an MCP endpoint's caller is
 * (sessions.ts grantPayload), each under the Clerk configuration `mount` takes; then the role's claims decoded as a
 * generated endpoint's `authorize` decodes them (authorize.ts callerOf), answered as the principal its calls run as
 * beside its claims typed as the role types them, decoded once. Refused as an endpoint refuses: no Clerk credential, a
 * grant where `admits` takes sessions alone, a token Clerk did not issue, an expired one or another party's
 * `unauthenticated` (401), claims not the role's `forbidden` (403). A grant resource that is no canonical one is the
 * deployment's defect, as `mount` throws on it. It needs Clerk's services (clerkServices), which the application's
 * runtime provides once, at its entry point.
 */
export const callerPrincipal = <Env, L extends string, Name extends string, C>(
	clerk: ClerkConfig<Env>,
	env: Env,
	role: R.Role<L, Name, C>,
	admits: Admits,
	token: string
): Effect.Effect<Caller<L, Name, C>, RequestRefused, Signature.Signature | HttpClient.HttpClient> =>
	Effect.gen(function* () {
		const sources = clerkSources(clerk, env)
		const credential = yield* Effect.fromResult(credentialOf(token))
		const payload = yield* credential.kind === "session"
			? sessionPayload(sources, credential.token)
			: admits.kind === "sessions"
				? Effect.fail(
						new RequestRefused({
							kind: "unauthenticated",
							detail: "a Clerk OAuth grant where this caller admits session tokens alone"
						})
					)
				: Effect.flatMap(grantResource(admits.resource, clerk.issuer), (resource) =>
						grantPayload(sources, resource, credential.token)
					)
		const caller = callerOf(role, payload)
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
 * The modules a mount serves, one per login: each a generated module's `<login>Endpoints`, typed by its own login, so
 * each module's calls need its own login's sessions (R.QueryDb<L>) and no other's.
 */
export type Modules<Ls extends ReadonlyArray<string>> = {
	readonly [I in keyof Ls]: Endpoints<Ls[I], Query<Ls[I]>>
}

/** What a bound module's calls still need: the call's deadline, the SQL tools' sessions, and the host's `X`. */
type Bound<X> = R.Deadline | R.SqlToolDb | X

/**
 * Login L's sessions, provided to a call: its QueryDb and CopyDb (keyed by L's name, the only sessions a principal of
 * L is served by), needing the host's `X` (a Worker's request).
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
type SessionsOf<L extends string, X> = (
	self: Effect.Effect<Json, CallError, Query<L>>
) => Effect.Effect<Json, CallError, Bound<X>>
=======
type SessionsOf<L extends string, X> = <A>(
	self: Effect.Effect<A, CallError, Query<L>>
) => Effect.Effect<A, CallError, Bound<X>>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
type SessionsOf<L extends string, X> = <A>(
	self: Effect.Effect<A, CallError, Query<L>>
) => Effect.Effect<A, CallError, Bound<X>>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
type SessionsOf<L extends string, X> = <A>(
	self: Effect.Effect<A, CallError, Query<L>>
) => Effect.Effect<A, CallError, Bound<X>>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** A call bound to its login's sessions: every run of it provided them, and nothing else. */
const boundCall = <L extends string, X, C extends ToolCall<Query<L>>>(
	call: C,
	sessions: SessionsOf<L, X>
): Omit<C, "authorize"> & ToolCall<Bound<X>> => ({
	...call,
	authorize: (payload) => {
		const authorized = call.authorize(payload)
		return authorized.tag === "InputRefused"
			? authorized
			: {
					tag: "Encoded",
					value: {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
						admitted: sessions(authorized.value.admitted),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						admitted: sessions(authorized.value.admitted),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						admitted: sessions(authorized.value.admitted),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
const bound = <L extends string, X>(
	module: Endpoints<L, Query<L>>,
	sessions: SessionsOf<L, X>
): Endpoints<L, Bound<X>> => ({
	login: module.login,
	http: Arr.map(module.http, (endpoint) => boundCall(endpoint, sessions)),
	mcp: Arr.map(module.mcp, (mcp) => ({
		...mcp,
		tools: Arr.map(mcp.tools, (tool) => ({ ...tool, call: boundCall(tool.call, sessions) })),
		sqlTools: Arr.map(mcp.sqlTools, (tool) => ({ ...tool, audit: boundCall(tool.audit, sessions) }))
	}))
})

/** A Worker's request, which its login's Hyperdrive session is made of (R.CloudflareDb). */
class WorkerRequest extends Context.Service<
	WorkerRequest,
	R.CloudflareRequest & { readonly deploymentId: string }
>()("@bjornpagen/grizzle-edge/mount/WorkerRequest") {}

/**
 * A Worker over one login's module: its Hyperdrive binding reaches that login alone (and serves no SQL tool's psql
 * login), so a Worker mounts one module; more throws, as an SQL tool does.
 */
const workers = <Env, L extends string>(
	module: Endpoints<L, Query<L>>,
	more: number,
	clerk: ClerkConfig<Env>,
	resources: McpResources,
	mcpSettings: { readonly [name: string]: string },
	host: WorkersHost<Env>
): Worker<Env> => {
	if (more > 0) {
		throw new Error("grizzle-edge: a Worker mounts one login's module (its Hyperdrive binding's)")
	}
	if (Arr.some(module.mcp, (mcp) => mcp.sqlTools.length > 0)) {
		throw new Error(
			"grizzle-edge: a Worker serves no SQL tool (Hyperdrive reaches the module's one login)"
		)
	}
	const sla = Duration.millis(module.login.slaMillis)
	const isolates = new Map<string, R.CloudflareIsolate<L>>()
	const isolateOf = (deployment: string) =>
		isolates.getOrInsertComputed(deployment, () => R.CloudflareDb.isolate(module.login, deployment))
	const handler = handlerOf<Bound<WorkerRequest> | Signature.Signature | HttpClient.HttpClient>(
		[
			bound(module, (self) =>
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
	return {
		fetch: (request, env, context) => {
			const deployment = host.deployment(env)
			const workerRequest = {
				connectionString: host.hyperdrive(env).connectionString,
				waitUntil: (promise: Promise<unknown>) => context.waitUntil(promise),
				deploymentId: deployment
			}
			const services = Layer.mergeAll(
				clerkServices,
				R.noSqlTools,
				Layer.succeed(WorkerRequest, workerRequest)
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
			if (new URL(request.url).pathname === probePath) {
				if (!deployAdmitted(request, host.deployToken(env))) {
					return Promise.resolve(webResponse(probeRefused))
				}
				const probed = answerProbe(request, module.login.name).pipe(
					R.Deadline.within(sla),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					providing(services)
=======
					providing(R.CloudflareDb.layer(isolateOf(deployment), workerRequest))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					providing(R.CloudflareDb.layer(isolateOf(deployment), workerRequest))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					providing(R.CloudflareDb.layer(isolateOf(deployment), workerRequest))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					providing(R.CloudflareDb.layer(isolateOf(deployment), workerRequest))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				)
				return Effect.runPromise(
					probed.pipe(
						Effect.catch((unavailable) => unavailable.pipe(refusalAnswer(plain), Effect.succeed)),
						Effect.map(webResponse)
					)
				)
			}
			return handler(request, {
				sessions: clerkSessions(clerkSources(clerk, env)),
				authorizedParties: clerk.authorizedParties,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				provide: (self) => providing(services)(self.pipe(R.Deadline.within(sla)))
=======
				provide: runnerOf(providing(services))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				provide: runnerOf(providing(services))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				provide: runnerOf(providing(services))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				provide: runnerOf(providing(services))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			})
		}
	}
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A long-lived process's mount over its pools (built once, kept), every call within the login's SLA. */
const pooled = <Env>(
	module: Endpoints<Query>,
	handler: Handler<Query | Signature.Signature | HttpClient.HttpClient>,
	clerk: ClerkConfig<Env>,
	env: Env,
	pools: Layer.Layer<R.QueryDb | R.CopyDb>
): Mounted => {
	const sla = Duration.millis(module.login.slaMillis)
	const services = kept(pools.pipe(Layer.merge(clerkServices)))
	const sessions = clerkSessions(clerkSources(clerk, env))
	return {
		fetch: (request) =>
			handler(request, {
				sessions,
				authorizedParties: clerk.authorizedParties,
				provide: (self) => services.provide(self.pipe(R.Deadline.within(sla)))
			}),
		dispose: services.dispose
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A long-lived host's modules, each bound to its own login's sessions (R.NodeDb, built once per login and kept, keyed by
 * the login's name), and their disposal. The one way a long-lived host's modules meet their sessions.
 */
export const boundModules = <Ls extends readonly [string, ...Array<string>]>(
	modules: Modules<Ls>,
	host: {
		readonly reach: R.Reach
		readonly credential: R.Credential
		readonly deploymentId: string
	},
	kind: R.Host
): {
	readonly modules: Arr.NonEmptyReadonlyArray<Endpoints<string, Bound<never>>>
	readonly dispose: () => Promise<void>
} => {
	const each = <L extends string>(module: Endpoints<L, Query<L>>) => {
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
			module: bound(module, (self) =>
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

/** A long-lived host's mount: its bound modules' handler, its SQL tools and Clerk's services kept, every call within its login's SLA. */
const longLived = <Env, Ls extends readonly [string, ...Array<string>]>(
	modules: Modules<Ls>,
	clerk: ClerkConfig<Env>,
	resources: McpResources,
	mcpSettings: { readonly [name: string]: string },
	host: {
		readonly env: Env
		readonly reach: R.Reach
		readonly credential: R.Credential
		readonly deploymentId: string
		readonly sqlTools: ReadonlyArray<SqlToolReach>
	},
	kind: R.Host
): Mounted => {
	const sessions = boundModules(modules, host, kind)
	const handler = handlerOf<Bound<never> | Signature.Signature | HttpClient.HttpClient>(
		sessions.modules,
		mcpSettings,
		resources
	)
	const services = kept(
		R.NodeDb.sqlTools(
			sqlToolsServed(sessions.modules, host.sqlTools, kind, host.deploymentId)
		).pipe(Layer.merge(clerkServices))
	)
	const verified = clerkSessions(clerkSources(clerk, host.env))
	return {
		fetch: (request) =>
			handler(request, {
				sessions: verified,
				authorizedParties: clerk.authorizedParties,
				provide: runnerOf(services.provide)
			}),
		dispose: () => Promise.all([services.dispose(), sessions.dispose()]).then(() => undefined)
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
	}
}

/** Each host by its kind. */
export interface Hosts<Env> {
	readonly workers: WorkersHost<Env>
	readonly node: NodeHost<Env>
	readonly vercel: VercelHost<Env>
}

/** What each host's mount answers: a Worker, or a long-lived process's handler. */
interface MountedBy<Env> {
	readonly workers: Worker<Env>
	readonly node: NodeMounted
	readonly vercel: Mounted
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** Each host's mount, by its kind. */
const mounters = <Env>(
	module: Endpoints<Query>,
	handler: Handler<Query | Signature.Signature | HttpClient.HttpClient>,
	clerk: ClerkConfig<Env>
): { readonly [K in keyof Hosts<Env>]: (host: Hosts<Env>[K]) => MountedBy<Env>[K] } => ({
	workers: (host) => workers(module, handler, clerk, host),
	node: (host) => {
		const mounted = pooled(
			module,
			handler,
			clerk,
			host.env,
			R.NodeDb.layer({
				login: module.login,
				connection: host.connection,
				deploymentId: host.deploymentId
			})
		)
		return { ...mounted, listen: (port) => listen(mounted.fetch, port) }
	},
	vercel: (host) =>
		pooled(
			module,
			handler,
			clerk,
			host.env,
			R.VercelDb.layer({
				login: module.login,
				connection: host.connection,
				deploymentId: host.deploymentId,
				attachDatabasePool: host.attachDatabasePool,
				waitUntil: host.waitUntil
			})
		)
})

/**
 * Mounts an endpoints module on its host (Host), every HTTP endpoint's caller a verified Clerk session token, every MCP
 * endpoint an OAuth 2.1 protected resource whose caller is a Clerk OAuth grant issued for it (sessions.ts), every call
 * run by grizzle's runtime within the login's SLA (R.Deadline), the module's tables built once (host.ts handlerOf).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * The SQL tools' logins a long-lived host serves, each SQL tool of the modules among them; a module whose SQL tool's
 * login the host does not reach throws, so a host that would answer it with no session never starts.
 */
const sqlToolsServed = <S>(
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, S>>,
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
 * `mcpResources` declares, by MCP endpoint name, each one's protected resource: its URI whole, the one Clerk issues
 * grants for (RFC 8707), at whose path the endpoint is reached and beside which its metadata is answered
 * (`/.well-known/oauth-protected-resource` and the path, RFC 9728 §3.1), and the scopes every grant must hold; the
 * Clerk instance is their authorization server. Every MCP endpoint declares one, and a declaration naming none throws.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const mount = <Env, K extends keyof Hosts<Env>>(
	module: Endpoints<Query>,
	options: {
		readonly clerk: ClerkConfig<Env>
		readonly mcpResources: { readonly [mcp: string]: ResourceDeclaration }
		readonly mcpSettings: { readonly [name: string]: string }
		readonly kind: K
		readonly host: Hosts<Env>[K]
	}
): MountedBy<Env>[K] => {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const mount = <
	Env,
	const Ls extends readonly [string, ...Array<string>],
	K extends keyof Hosts<Env>
>(options: {
	readonly modules: Modules<Ls>
	readonly clerk: ClerkConfig<Env>
	readonly mcpResources: { readonly [mcp: string]: ResourceDeclaration }
	readonly mcpSettings: { readonly [name: string]: string }
	readonly kind: K
	readonly host: Hosts<Env>[K]
}): MountedBy<Env>[K] => {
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
	Result.getOrThrowWith(
		backendConfig(options.clerk.apiUrl, options.clerk.organizations),
		(fault) => new Error(`grizzle-edge: the Clerk configuration: ${fault}`)
	)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	return mounters(
		module,
		handlerOf<Query | Signature.Signature | HttpClient.HttpClient>(module, options.mcpSettings, {
			authorizationServer: options.clerk.issuer,
			endpoints: options.mcpResources
		}),
		options.clerk
	)[options.kind](options.host)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const resources: McpResources = {
		authorizationServer: options.clerk.issuer,
		endpoints: options.mcpResources
	}
	const { clerk, mcpSettings } = options
	const [first, ...rest] = options.modules
	const mounters: { readonly [H in keyof Hosts<Env>]: (host: Hosts<Env>[H]) => MountedBy<Env>[H] } =
		{
			workers: (host) => workers(first, rest.length, clerk, resources, mcpSettings, host),
			node: (host) => {
				const mounted = longLived(options.modules, clerk, resources, mcpSettings, host, {
					tag: "LongLived"
				})
				return { ...mounted, listen: (port) => listen(mounted.fetch, port) }
			},
			vercel: (host) =>
				longLived(options.modules, clerk, resources, mcpSettings, host, {
					tag: "Freezable",
					waitUntil: host.waitUntil
				})
		}
	return mounters[options.kind](options.host)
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
}
