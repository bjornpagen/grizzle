/**
 * Where a deployment's sessions go and how each signs in, typed so every connection states each choice: the server's
 * Unix-domain socket, or the network under grizzle's one TLS policy; on the network, how the startup packet names the
 * role (Routing: the role itself, or `<role>.<branch>` for a router that picks a branch by it, as PlanetScale's
 * PostgreSQL does); and the credential the role signs in with. No setting is optional and none weakens the policy: a
 * reach is one of its arms, each holding exactly its own fields. The role is always the login's own name, so no
 * caller names a user.
 */
import { createSecureContext } from "node:tls"
import { Array as Arr, Data, Effect, Redacted, Result } from "effect"
import type * as Pg from "pg"

/**
 * The one TLS policy of every network connection: TLS 1.3 alone, the key exchange X25519MLKEM768 alone (the hybrid of
 * X25519 and ML-KEM-768, OpenSSL 3.5's), the ciphersuites TLS_AES_256_GCM_SHA384 and TLS_CHACHA20_POLY1305_SHA256
 * alone, and verify-full: the server's certificate chained to the reach's CA and naming its servername. Node reads the
 * version, group and cipher options only when it makes the secure context itself, so the context is made under them and
 * the connection's options restate them.
 */
export const tlsPolicy = {
	minVersion: "TLSv1.3",
	maxVersion: "TLSv1.3",
	ecdhCurve: "X25519MLKEM768",
	ciphers: "TLS_AES_256_GCM_SHA384:TLS_CHACHA20_POLY1305_SHA256"
} as const

/** A router's branch id: lowercase ASCII letters and digits, at least one (PlanetScale's alphabet). */
export interface BranchId {
	readonly tag: "BranchId"
	readonly id: string
}

/** The branch id `text` names, or why it names none. */
export const branchIdOf = (text: string): Result.Result<BranchId, "notLowercaseAlphanumeric"> =>
	/^[a-z0-9]+$/u.test(text)
		? Result.succeed({ tag: "BranchId", id: text })
		: Result.fail("notLowercaseAlphanumeric")

/**
 * How a network connection names its role in the startup packet's `user`: `Direct`, the role's own name; `Branch`,
 * `<role>.<branch>`, which the router strips before the server reads it. The server signs the session in as the role
 * itself either way, so every name grizzle compares with the server's is the role's.
 */
export type Routing =
	| { readonly tag: "Direct" }
	| { readonly tag: "Branch"; readonly branch: BranchId }

/** The startup packet's `user` that `routing` names `role` by. */
export const startupUser = (routing: Routing, role: string): string =>
	routing.tag === "Direct" ? role : Arr.join([role, routing.branch.id], ".")

/**
 * A login role's password could not be had now: the secret's source (a password command, a secret manager) failed for
 * `role`. The session did not open; a retry is safe.
 */
export class SecretUnavailable extends Data.TaggedError("SecretUnavailable")<{
	readonly role: string
	readonly detail: string
}> {}

/**
 * How a session signs in: `Peer`, by the operating-system account the server's socket names (pg_hba.conf's `local`
 * peer or trust line), so it sends no secret; `Password`, by whatever password method the server asks for, the
 * password `secret` gives for the role at each sign-in, so a rotated or per-role password needs no restart. A
 * password the same for every role ignores its argument: `() => Effect.succeed(Redacted.make(password))`.
 */
export type Credential =
	| { readonly tag: "Peer" }
	| {
			readonly tag: "Password"
			readonly secret: (role: string) => Effect.Effect<Redacted.Redacted<string>, SecretUnavailable>
	  }

/**
 * Where sessions go: `Socket`, the server's Unix-domain socket `<directory>/.s.PGSQL.<port>` on its own machine (no
 * network, so no TLS); `Network`, a host and port under the TLS policy, verified against `ca` (PEM texts, at least one)
 * naming `servername`, its role named by `routing`.
 */
export type Reach =
	| {
			readonly tag: "Socket"
			readonly directory: string
			readonly port: number
			readonly database: string
	  }
	| {
			readonly tag: "Network"
			readonly host: string
			readonly port: number
			readonly database: string
			readonly servername: string
			readonly ca: Arr.NonEmptyReadonlyArray<string>
			readonly routing: Routing
	  }

/** node-postgres's settings for a session of `role` over `reach`, signed in by `credential`. */
export const clientConfigOf = (
	reach: Reach,
	credential: Credential,
	role: string
): Pg.ClientConfig => {
	const password =
		credential.tag === "Password"
			? {
					password: () =>
						Effect.runPromise(credential.secret(role).pipe(Effect.map(Redacted.value)))
				}
			: {}
	switch (reach.tag) {
		case "Socket":
			return {
				host: reach.directory,
				port: reach.port,
				database: reach.database,
				user: role,
				...password
			}
		case "Network":
			return {
				host: reach.host,
				port: reach.port,
				database: reach.database,
				user: startupUser(reach.routing, role),
				...password,
				ssl: {
					...tlsPolicy,
					secureContext: createSecureContext({ ...tlsPolicy, ca: [...reach.ca] }),
					servername: reach.servername,
					rejectUnauthorized: true
				}
			}
	}
}

/**
 * A deployment's instances can have no share of one of a login's pools: a count of instances that is no positive
 * integer, or more instances than the login's declared `declared` connections of a pool it declares any of.
 */
export class PoolRefused extends Data.TaggedError("PoolRefused")<{
	readonly pool: "queries" | "loads"
	readonly declared: number
	readonly instances: number
	readonly reason: "instancesNotPositive" | "moreInstancesThanConnections"
}> {}

/**
 * One instance's share of `declared` connections of `pool` when `instances` run at once, or why it has none: a pool the
 * login declares none of (a login with no load) is none of each instance's.
 */
const shareOf = (
	pool: "queries" | "loads",
	declared: number,
	instances: number
): Result.Result<number, PoolRefused> =>
	!Number.isSafeInteger(instances) || instances < 1
		? Result.fail(new PoolRefused({ pool, declared, instances, reason: "instancesNotPositive" }))
		: declared > 0 && instances > declared
			? Result.fail(
					new PoolRefused({ pool, declared, instances, reason: "moreInstancesThanConnections" })
				)
			: Result.succeed(Math.floor(declared / instances))

/**
 * One instance's share of a login's connections, made only by {@link PoolShare.of}: a long-lived deployment of
 * `instances` instances running at once, each opening at most `queries` query connections and `loads` load
 * connections, so no deployment's instances together pass the login's declared bounds.
 */
export class PoolShare {
	readonly instances: number
	readonly queries: number
	readonly loads: number

	private constructor(instances: number, queries: number, loads: number) {
		this.instances = instances
		this.queries = queries
		this.loads = loads
	}

	/** Each instance's share of `login`'s connections when `instances` instances run at once, or why there is none. */
	static of(
		login: { readonly connections: number; readonly loadConnections: number },
		instances: number
	): Result.Result<PoolShare, PoolRefused> {
		return Result.flatMap(shareOf("queries", login.connections, instances), (queries) =>
			Result.map(
				shareOf("loads", login.loadConnections, instances),
				(loads) => new PoolShare(instances, queries, loads)
			)
		)
	}
}
