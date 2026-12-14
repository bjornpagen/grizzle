import * as R from "@bjornpagen/grizzle-run"
import { Array as Arr, Duration, Effect, Layer, Result, type Scope } from "effect"
import type { Signature } from "effect/crypto"
import { FetchHttpClient, type HttpClient } from "effect/http"
import { type Caller, callerOf, notRoleClaims, type Query } from "#edge/authorize.ts"
import { type ClerkConfig, clerkCrypto } from "#edge/clerk.ts"
import { RequestRefused } from "#edge/errors.ts"
import type { Endpoints } from "#edge/generated.ts"
import { type Handler, handlerOf, providing, webResponse } from "#edge/host.ts"
import { kept } from "#edge/kept.ts"
import { plain, refusalAnswer } from "#edge/mcp.ts"
import { listen } from "#edge/node.ts"
import { backendConfig } from "#edge/oauth/backend.ts"
import {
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

/**
 * Where a module is mounted (Hosts, by kind), each host with what its database service needs (docs/edge.md "Hosts"):
 *
 * - `workers`: a Cloudflare Worker, its Hyperdrive binding (a configuration created `--caching-disabled`) and its
 *   deployment's id (the version metadata binding's `id`) read off its `env` per request; a `pg.Client` per request
 *   (R.CloudflareDb); its deploy token (a Worker secret) admits deploy.ts's cache probe (probe.ts).
 * - `node`: a long-lived Node process, its `env` (process.env) and its database connection (R.NodeDb on a
 *   LongLived host).
 * - `vercel`: a Vercel Fluid function, whose instance may freeze between requests (R.NodeDb on a Freezable host),
 *   background work by `waitUntil` from `@vercel/functions`.
 *
 * Every host leases each call's session from the login's one budget and holds none past its call (the runtime's
 * lessor.ts), so no host states a share of the login's connections.
 */
export interface WorkersHost<Env> {
	readonly hyperdrive: (env: Env) => Hyperdrive
	readonly deployment: (env: Env) => string
	readonly deployToken: (env: Env) => string
}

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
}

export interface VercelHost<Env> {
	readonly env: Env
	readonly reach: R.Reach
	readonly credential: R.Credential
	readonly deploymentId: string
	readonly sqlTools: ReadonlyArray<SqlToolReach>
	readonly waitUntil: (promise: Promise<unknown>) => void
}

/** A Worker's module export: its fetch handler (developers.cloudflare.com/workers/runtime-apis/handlers/fetch). */
export interface Worker<Env> {
	readonly fetch: (request: Request, env: Env, context: WorkerContext) => Promise<Response>
}

/**
 * A module mounted in a long-lived process: its Web handler (a Vercel route's `GET`/`POST`, or any Web server's), a
 * Node HTTP server on 127.0.0.1 at a port until its scope closes (node only), and `dispose`, which ends its services.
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
export const clerkServices: Layer.Layer<Signature.Signature | HttpClient.HttpClient> = Layer.merge(
	clerkCrypto,
	FetchHttpClient.layer
)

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

const workers = <Env, L extends string>(
	module: Endpoints<L, Query<L>>,
	handler: Handler<Query<L> | Signature.Signature | HttpClient.HttpClient>,
	clerk: ClerkConfig<Env>,
	host: WorkersHost<Env>
): Worker<Env> => {
	if (Arr.some(module.mcp, (mcp) => mcp.sqlTools.length > 0)) {
		throw new Error(
			"grizzle-edge: a Worker serves no SQL tool (Hyperdrive reaches the module's one login)"
		)
	}
	const sla = Duration.millis(module.login.slaMillis)
	const isolates = new Map<string, R.CloudflareIsolate<L>>()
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
				}).pipe(Layer.merge(R.noSqlTools))
			)
			if (new URL(request.url).pathname === probePath) {
				if (!deployAdmitted(request, host.deployToken(env))) {
					return Promise.resolve(webResponse(probeRefused))
				}
				const probed = answerProbe(request, module.login.name).pipe(
					R.Deadline.within(sla),
					providing(services)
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
				provide: (self) => providing(services)(self.pipe(R.Deadline.within(sla)))
			})
		}
	}
}

/** A Node process's mount over its sessions' layers (built once, kept), every call within the login's SLA. */
const mountedOver = <Env, L extends string>(
	module: Endpoints<L, Query<L>>,
	handler: Handler<Query<L> | Signature.Signature | HttpClient.HttpClient>,
	clerk: ClerkConfig<Env>,
	env: Env,
	layers: Layer.Layer<R.QueryDb<L> | R.CopyDb<L> | R.SqlToolDb>
): Mounted => {
	const sla = Duration.millis(module.login.slaMillis)
	const services = kept(layers.pipe(Layer.merge(clerkServices)))
	const sessions = clerkSessions(clerkSources(clerk, env))
	return {
		fetch: (request) =>
			handler(request, {
				sessions,
				authorizedParties: clerk.authorizedParties,
				provide: (self) => services.provide(self.pipe(R.Deadline.within(sla)))
			}),
		dispose: services.dispose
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

/**
 * The SQL tools' logins a long-lived host serves, each SQL tool of the module among them; a module whose SQL tool's login
 * the host does not reach throws, so a host that would answer it with no session never starts.
 */
const sqlToolsServed = <L extends string>(
	module: Endpoints<L, Query<L>>,
	logins: ReadonlyArray<SqlToolReach>,
	host: R.Host,
	deploymentId: string
): ReadonlyArray<R.SqlToolOptions> => {
	for (const mcp of module.mcp) {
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

/** Each host's mount, by its kind. */
const mounters = <Env, L extends string>(
	module: Endpoints<L, Query<L>>,
	handler: Handler<Query<L> | Signature.Signature | HttpClient.HttpClient>,
	clerk: ClerkConfig<Env>
): { readonly [K in keyof Hosts<Env>]: (host: Hosts<Env>[K]) => MountedBy<Env>[K] } => ({
	workers: (host) => workers(module, handler, clerk, host),
	node: (host) => {
		const longLived: R.Host = { tag: "LongLived" }
		const mounted = mountedOver(
			module,
			handler,
			clerk,
			host.env,
			R.NodeDb.layer({
				login: module.login,
				reach: host.reach,
				credential: host.credential,
				host: longLived,
				deploymentId: host.deploymentId
			}).pipe(
				Layer.merge(
					R.NodeDb.sqlTools(sqlToolsServed(module, host.sqlTools, longLived, host.deploymentId))
				)
			)
		)
		return { ...mounted, listen: (port) => listen(mounted.fetch, port) }
	},
	vercel: (host) => {
		const freezable: R.Host = { tag: "Freezable", waitUntil: host.waitUntil }
		return mountedOver(
			module,
			handler,
			clerk,
			host.env,
			R.NodeDb.layer({
				login: module.login,
				reach: host.reach,
				credential: host.credential,
				host: freezable,
				deploymentId: host.deploymentId
			}).pipe(
				Layer.merge(
					R.NodeDb.sqlTools(sqlToolsServed(module, host.sqlTools, freezable, host.deploymentId))
				)
			)
		)
	}
})

/**
 * Mounts an endpoints module on its host (Host), every HTTP endpoint's caller a verified Clerk session token, every MCP
 * endpoint an OAuth 2.1 protected resource whose caller is a Clerk OAuth grant issued for it (sessions.ts), every call
 * run by grizzle's runtime within the login's SLA (R.Deadline), the module's tables built once (host.ts handlerOf).
 * `mcpResources` declares, by MCP endpoint name, each one's protected resource: its URI whole, the one Clerk issues
 * grants for (RFC 8707), at whose path the endpoint is reached and beside which its metadata is answered
 * (`/.well-known/oauth-protected-resource` and the path, RFC 9728 §3.1), and the scopes every grant must hold; the
 * Clerk instance is their authorization server. Every MCP endpoint declares one, and a declaration naming none throws.
 */
export const mount = <Env, L extends string, K extends keyof Hosts<Env>>(
	module: Endpoints<L, Query<L>>,
	options: {
		readonly clerk: ClerkConfig<Env>
		readonly mcpResources: { readonly [mcp: string]: ResourceDeclaration }
		readonly mcpSettings: { readonly [name: string]: string }
		readonly kind: K
		readonly host: Hosts<Env>[K]
	}
): MountedBy<Env>[K] => {
	Result.getOrThrowWith(
		backendConfig(options.clerk.apiUrl, options.clerk.organizations),
		(fault) => new Error(`grizzle-edge: the Clerk configuration: ${fault}`)
	)
	return mounters(
		module,
		handlerOf<Query<L> | Signature.Signature | HttpClient.HttpClient>(module, options.mcpSettings, {
			authorizationServer: options.clerk.issuer,
			endpoints: options.mcpResources
		}),
		options.clerk
	)[options.kind](options.host)
}
