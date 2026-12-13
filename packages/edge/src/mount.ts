import * as R from "@bjornpagen/grizzle-run"
import { Duration, Layer } from "effect"
import type { Signature } from "effect/crypto"
import { type ClerkConfig, clerkCrypto } from "#edge/clerk.ts"
import type { Endpoints } from "#edge/generated.ts"
import { handlerOf, providing } from "#edge/host.ts"
import type { Hyperdrive, WorkerContext } from "#edge/runtime.ts"
import { clerkSessions } from "#edge/sessions.ts"

/**
 * How a Worker mounts an endpoints module, each read off the Worker's `env` per request: its Clerk instance (clerk.ts
 * ClerkConfig, the only session source a mount takes), its Hyperdrive binding, a configuration created
 * `--caching-disabled` (docs/edge.md), and its deployment's id (the version metadata binding's `id`), which the
 * runtime's lease records.
 */
export interface MountOptions<Env> {
	readonly clerk: ClerkConfig<Env>
	readonly hyperdrive: (env: Env) => Hyperdrive
	readonly deployment: (env: Env) => string
}

/** A Worker's module export: its fetch handler (developers.cloudflare.com/workers/runtime-apis/handlers/fetch). */
export interface Worker<Env> {
	readonly fetch: (request: Request, env: Env, context: WorkerContext) => Promise<Response>
}

/** What a mounted module's calls need: the runtime's QueryDb and the call's Deadline. */
export type Query = R.QueryDb | R.Deadline

/**
 * The Worker serving an endpoints module (host.ts handlerOf): each request's session a verified Clerk session token;
 * its calls run by grizzle's runtime over the Worker's Hyperdrive (R.CloudflareDb: the isolate's part made on its
 * first request, the request's part for the request alone), each within the login's SLA (R.Deadline).
 */
export const mount = <Env>(module: Endpoints<Query>, options: MountOptions<Env>): Worker<Env> => {
	const handler = handlerOf<Query | Signature.Signature>(module)
	const sla = Duration.millis(module.login.slaMillis)
	const isolates = new Map<string, R.CloudflareIsolate>()
	return {
		fetch: (request, env, context) => {
			const deployment = options.deployment(env)
			const isolate = isolates.getOrInsertComputed(deployment, () =>
				R.CloudflareDb.isolate(module.login, deployment)
			)
			const services = Layer.merge(
				clerkCrypto,
				R.CloudflareDb.layer(isolate, {
					connectionString: options.hyperdrive(env).connectionString,
					waitUntil: (promise) => context.waitUntil(promise)
				})
			)
			return handler(request, {
				sessions: clerkSessions({
					issuer: options.clerk.issuer,
					pem: options.clerk.jwtKey(env),
					authorizedParties: options.clerk.authorizedParties,
					tokenLifetimeSeconds: options.clerk.tokenLifetimeSeconds
				}),
				authorizedParties: options.clerk.authorizedParties,
				provide: (self) => providing(services)(self.pipe(R.Deadline.within(sla)))
			})
		}
	}
}
