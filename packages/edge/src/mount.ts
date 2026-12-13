import * as R from "@bjornpagen/grizzle-run"
import { Duration, Effect, Layer, type Scope } from "effect"
import type { Signature } from "effect/crypto"
import type * as Pg from "pg"
import type { Query } from "#edge/authorize.ts"
import { type ClerkConfig, type ClerkKeys, clerkCrypto } from "#edge/clerk.ts"
import type { Endpoints } from "#edge/generated.ts"
import { type Handler, handlerOf, providing, webResponse } from "#edge/host.ts"
import { kept } from "#edge/kept.ts"
import { refusalAnswer } from "#edge/mcp.ts"
import { listen } from "#edge/node.ts"
import { answerProbe, deployAdmitted, probePath, probeRefused } from "#edge/probe.ts"
import type { Hyperdrive, WorkerContext } from "#edge/runtime.ts"
import { clerkSessions } from "#edge/sessions.ts"

/**
 * Where a module is mounted (Hosts, by kind), each host with what its database service needs (docs/edge.md "Hosts"):
 *
 * - `workers`: a Cloudflare Worker, its Hyperdrive binding (a configuration created `--caching-disabled`) and its
 *   deployment's id (the version metadata binding's `id`) read off its `env` per request; a `pg.Client` per request
 *   (R.CloudflareDb); its deploy token (a Worker secret) admits deploy.ts's cache probe (probe.ts).
 * - `node`: a long-lived Node process, its `env` (process.env) and its database connection; `pg.Pool`s for the
 *   process (R.NodeDb).
 * - `vercel`: a Vercel Fluid function, the same pools, each handed to `attachDatabasePool` as it is made, background
 *   work by `waitUntil` (R.VercelDb), both from `@vercel/functions`.
 */
export interface WorkersHost<Env> {
	readonly hyperdrive: (env: Env) => Hyperdrive
	readonly deployment: (env: Env) => string
	readonly deployToken: (env: Env) => string
}

export interface NodeHost<Env> {
	readonly env: Env
	readonly connection: Pg.ClientConfig
	readonly deploymentId: string
}

export interface VercelHost<Env> {
	readonly env: Env
	readonly connection: Pg.ClientConfig
	readonly deploymentId: string
	readonly attachDatabasePool: (pool: Pg.Pool) => void
	readonly waitUntil: (promise: Promise<unknown>) => void
}

/** A Worker's module export: its fetch handler (developers.cloudflare.com/workers/runtime-apis/handlers/fetch). */
export interface Worker<Env> {
	readonly fetch: (request: Request, env: Env, context: WorkerContext) => Promise<Response>
}

/**
 * A module mounted in a long-lived process: its Web handler (a Vercel route's `GET`/`POST`, or any Web server's), a
 * Node HTTP server on 127.0.0.1 at a port until its scope closes (node only), and `dispose`, which ends its pools.
 */
export interface Mounted {
	readonly fetch: (request: Request) => Promise<Response>
	readonly dispose: () => Promise<void>
}

/** A Node process's mount: its Web handler, and a server listening at `port`, answering the origin it listens at. */
export interface NodeMounted extends Mounted {
	readonly listen: (port: number) => Effect.Effect<string, never, Scope.Scope>
}

const clerkKeys = <Env>(clerk: ClerkConfig<Env>, env: Env): ClerkKeys => ({
	issuer: clerk.issuer,
	pem: clerk.jwtKey(env),
	authorizedParties: clerk.authorizedParties,
	tokenLifetimeSeconds: clerk.tokenLifetimeSeconds
})

const workers = <Env>(
	module: Endpoints<Query>,
	handler: Handler<Query | Signature.Signature>,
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
				clerkCrypto,
				R.CloudflareDb.layer(isolate, {
					connectionString: host.hyperdrive(env).connectionString,
					waitUntil: (promise) => context.waitUntil(promise)
				})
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
						Effect.catch((unavailable) => unavailable.pipe(refusalAnswer, Effect.succeed)),
						Effect.map(webResponse)
					)
				)
			}
			return handler(request, {
				sessions: clerkSessions(clerkKeys(clerk, env)),
				authorizedParties: clerk.authorizedParties,
				provide: (self) => providing(services)(self.pipe(R.Deadline.within(sla)))
			})
		}
	}
}

/** A long-lived process's mount over its pools (built once, kept), every call within the login's SLA. */
const pooled = <Env>(
	module: Endpoints<Query>,
	handler: Handler<Query | Signature.Signature>,
	clerk: ClerkConfig<Env>,
	env: Env,
	pools: Layer.Layer<R.QueryDb | R.CopyDb>
): Mounted => {
	const sla = Duration.millis(module.login.slaMillis)
	const services = kept(pools.pipe(Layer.merge(clerkCrypto)))
	const sessions = clerkSessions(clerkKeys(clerk, env))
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

/** Each host's mount, by its kind. */
const mounters = <Env>(
	module: Endpoints<Query>,
	handler: Handler<Query | Signature.Signature>,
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
 * Mounts an endpoints module on its host (Host), every request's session a verified Clerk session token, every call
 * run by grizzle's runtime within the login's SLA (R.Deadline), the module's tables built once (host.ts handlerOf).
 * `mcpSettings` binds, at deploy, each CSP setting the module's apps name (an origin per deployment, such as a
 * signed media host); a setting left unbound, bound to no origin, or bound where no app names it throws here.
 * The host's kind decides what it answers: a Worker (`workers`), a Node process's handler and server (`node`), a
 * Vercel function's handler (`vercel`).
 */
export const mount = <Env, K extends keyof Hosts<Env>>(
	module: Endpoints<Query>,
	options: {
		readonly clerk: ClerkConfig<Env>
		readonly mcpSettings: { readonly [name: string]: string }
		readonly kind: K
		readonly host: Hosts<Env>[K]
	}
): MountedBy<Env>[K] =>
	mounters(
		module,
		handlerOf<Query | Signature.Signature>(module, options.mcpSettings),
		options.clerk
	)[options.kind](options.host)
