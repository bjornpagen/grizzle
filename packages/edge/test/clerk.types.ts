/**
 * A Clerk configuration's Backend API part (clerk.ts ClerkBackendConfig), held by the type checker: a deployment whose
 * callers are session tokens alone states no Backend API, so no secret key and no Organization, and mounts and reads
 * its callers; one that serves MCP endpoints, or admits grants, states its Backend API, since a grant is verified by
 * the Backend API alone. Each `@ts-expect-error` states a form tsc must refuse (an unused directive is itself an error,
 * so a form that loosens fails the typecheck).
 */

import type * as R from "@bjornpagen/grizzle-run"
import type { Query } from "#edge/authorize.ts"
import type { ClerkConfig } from "#edge/clerk.ts"
import type { Endpoints } from "#edge/generated.ts"
import {
	type Admits,
	callerPrincipal,
	type Hosts,
	type McpDoor,
	type Modules,
	mount
} from "#edge/mount.ts"
import type { ResourceDeclaration } from "#edge/oauth/resource.ts"

interface Env {
	readonly CLERK_JWT_KEY: string
	readonly CLERK_SECRET_KEY: string
}

interface Claims {
	readonly sub: string
}

declare const env: Env
declare const token: string
declare const role: R.Role<"a", "builder", Claims, false>
declare const attestedRole: R.Role<"a", "staff", Claims, true>
declare const wideRole: R.Role<"a", "any", Claims, boolean>
declare const tokenOnlyModA: Endpoints<"a", Query<"a">, false>
declare const attestedModB: Endpoints<"b", Query<"b">, true>
declare const modules: readonly [Endpoints<"a", Query<"a">, false>]
declare const attestedModules: readonly [Endpoints<"a", Query<"a">, true>]
declare const wideModules: Modules<readonly ["a"], never>
declare const host: Hosts<Env>["workers"]
declare const nodeHost: Hosts<Env>["node"]
declare const resource: ResourceDeclaration
declare const door: McpDoor
declare const admits: Admits

/** A deployment whose callers are session tokens alone: no Backend API, so no secret key and no Organization. */
const sessionOnly: ClerkConfig<Env> = {
	issuer: "https://clerk.app.example",
	jwtKey: (e) => e.CLERK_JWT_KEY,
	authorizedParties: ["https://app.example"],
	tokenLifetimeSeconds: 60,
	backend: { tag: "None" }
}

/** A deployment that reaches its instance's Backend API. */
const reaching = {
	issuer: "https://clerk.app.example",
	jwtKey: (e: Env) => e.CLERK_JWT_KEY,
	authorizedParties: ["https://app.example"],
	tokenLifetimeSeconds: 60,
	backend: {
		tag: "Api",
		apiUrl: "https://api.clerk.com",
		secretKey: (e: Env) => e.CLERK_SECRET_KEY,
		organizations: []
	}
} as const satisfies ClerkConfig<Env>

/** A configuration with the Backend API's fields beside no `backend` (ClerkConfig before its Backend API was a part). */
export const flat: ClerkConfig<Env> = {
	issuer: "https://clerk.app.example",
	jwtKey: (e) => e.CLERK_JWT_KEY,
	authorizedParties: ["https://app.example"],
	tokenLifetimeSeconds: 60,
	// @ts-expect-error the Backend API is stated as `backend`, one of None and Api, never as fields of the configuration
	apiUrl: "https://api.clerk.com",
	secretKey: (e: Env) => e.CLERK_SECRET_KEY,
	organizations: []
}

/** A session-only deployment's mount: it serves no MCP endpoint. */
export const sessionOnlyMount = mount({
	modules,
	clerk: sessionOnly,
	mcp: { tag: "Unserved" },
	onCommit: { tag: "None" },
	denWake: { tag: "None" },
	kind: "workers",
	host
})

/** A session-only deployment's caller that is no endpoint: a session token alone. */
export const sessionOnlyCaller = callerPrincipal(
	sessionOnly,
	env,
	role,
	{ kind: "sessions" },
	token
)

/** A mount serving MCP endpoints over a configuration that reaches no Backend API: no grant would be verified. */
export const servedOverNone = mount({
	modules,
	// @ts-expect-error a mount serving MCP endpoints needs the Backend API, which verifies their grants
	clerk: sessionOnly,
	mcp: { tag: "Served", resources: { qti: resource }, settings: {} },
	onCommit: { tag: "None" },
	denWake: { tag: "None" },
	kind: "workers",
	host
})

/** A mount whose door is not known to be unserved, over a configuration that reaches no Backend API. */
export const anyDoorOverNone = mount({
	modules,
	// @ts-expect-error a door that may be Served needs the Backend API
	clerk: sessionOnly,
	mcp: door,
	kind: "workers",
	host
})

/** A caller admitted by grants over a configuration that reaches no Backend API. */
export const grantsOverNone = callerPrincipal(
	// @ts-expect-error admitting grants needs the Backend API, which verifies them
	sessionOnly,
	env,
	role,
	{ kind: "sessionsAndGrants", resource },
	token
)

/** A caller whose admitted credentials are not known to be sessions alone, over a configuration that reaches no Backend API. */
export const anyAdmitsOverNone = callerPrincipal(
	// @ts-expect-error credentials that may be grants need the Backend API
	sessionOnly,
	env,
	role,
	admits,
	token
)

/** A mount serving an attested module over a configuration that reaches no Backend API: attested memberships cannot be read. */
export const attestedModuleOverNone = mount({
	modules: attestedModules,
	// @ts-expect-error an attested module needs the Backend API, which attests its memberships
	clerk: sessionOnly,
	mcp: { tag: "Unserved" },
	onCommit: { tag: "None" },
	denWake: { tag: "None" },
	kind: "workers",
	host
})

/** A mount mixing a token-only module and an attested module over a configuration that reaches no Backend API. */
export const mixedAttestedOverNone = mount({
	modules: [tokenOnlyModA, attestedModB],
	// @ts-expect-error any attested module in the mount needs the Backend API
	clerk: sessionOnly,
	mcp: { tag: "Unserved" },
	onCommit: { tag: "None" },
	denWake: { tag: "None" },
	kind: "node",
	host: nodeHost
})

/** A mount whose modules' attestation requirement is not known to be false, over a configuration that reaches no Backend API. */
export const wideAttestedOverNone = mount({
	modules: wideModules,
	// @ts-expect-error modules that may read attested memberships need the Backend API
	clerk: sessionOnly,
	mcp: { tag: "Unserved" },
	onCommit: { tag: "None" },
	denWake: { tag: "None" },
	kind: "workers",
	host
})

/** A caller reading an attested role over a configuration that reaches no Backend API. */
export const attestedRoleOverNone = callerPrincipal(
	// @ts-expect-error an attested role needs the Backend API, which attests its memberships
	sessionOnly,
	env,
	attestedRole,
	{ kind: "sessions" },
	token
)

/** A caller whose role's attestation requirement is not known to be false, over a configuration that reaches no Backend API. */
export const wideRoleOverNone = callerPrincipal(
	// @ts-expect-error a role that may read attested memberships needs the Backend API
	sessionOnly,
	env,
	wideRole,
	{ kind: "sessions" },
	token
)

/** A deployment reaching the Backend API mounts under every door and attestation shape and reads every role and credential. */
export const reachingMounts = [
	mount({
		modules,
		clerk: reaching,
		mcp: { tag: "Unserved" },
		onCommit: { tag: "None" },
		denWake: { tag: "None" },
		kind: "workers",
		host
	}),
	mount({
		modules: attestedModules,
		clerk: reaching,
		mcp: { tag: "Unserved" },
		onCommit: { tag: "None" },
		denWake: { tag: "None" },
		kind: "workers",
		host
	}),
	mount({
		modules: wideModules,
		clerk: reaching,
		mcp: { tag: "Unserved" },
		onCommit: { tag: "None" },
		denWake: { tag: "None" },
		kind: "workers",
		host
	}),
	mount({
		modules: [tokenOnlyModA, attestedModB],
		clerk: reaching,
		mcp: { tag: "Unserved" },
		onCommit: { tag: "None" },
		denWake: { tag: "None" },
		kind: "node",
		host: nodeHost
	}),
	mount({
		modules,
		clerk: reaching,
		mcp: { tag: "Served", resources: { qti: resource }, settings: {} },
		onCommit: { tag: "None" },
		denWake: { tag: "None" },
		kind: "workers",
		host
	}),
	mount({
		modules,
		clerk: reaching,
		mcp: door,
		onCommit: { tag: "None" },
		denWake: { tag: "None" },
		kind: "workers",
		host
	})
]
export const reachingCallers = [
	callerPrincipal(reaching, env, role, { kind: "sessions" }, token),
	callerPrincipal(reaching, env, attestedRole, { kind: "sessions" }, token),
	callerPrincipal(reaching, env, wideRole, { kind: "sessions" }, token),
	callerPrincipal(reaching, env, role, { kind: "sessionsAndGrants", resource }, token),
	callerPrincipal(reaching, env, attestedRole, { kind: "sessionsAndGrants", resource }, token),
	callerPrincipal(reaching, env, role, admits, token)
]
