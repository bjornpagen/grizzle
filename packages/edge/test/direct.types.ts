/**
 * A mounted Worker's direct part (`direct.verify`, `direct.caller`, `direct.call`), held by the type checker:
 * `VerifiedSession` is nominal and minted only by `direct.verify`, so neither a raw `JsonObject` nor a structurally
 * shaped object literal compiles where a `VerifiedSession` is required. On a `backend: None` Worker, `direct.caller`
 * admits only token-only roles of the Worker's login (`readsAttestation: false`), refusing attested roles, wide roles,
 * and roles of another login; on a `backend: Api` Worker, `direct.caller` admits both token-only and attested roles.
 * Each `@ts-expect-error` states a form tsc must refuse.
 */

import type * as R from "@bjornpagen/grizzle-run"
import type { JsonObject } from "@bjornpagen/grizzle-text/json"
import { Effect } from "effect"
import type { Query } from "#edge/authorize.ts"
import type { ClerkConfig } from "#edge/clerk.ts"
import type { Endpoints } from "#edge/generated.ts"
import { type DirectAnswer, type DirectRoute, webResponse } from "#edge/host.ts"
import { type Hosts, mount } from "#edge/mount.ts"
import type { WorkerContext } from "#edge/runtime.ts"
import type { VerifiedSession } from "#edge/sessions.ts"

interface Env {
	readonly CLERK_JWT_KEY: string
	readonly CLERK_SECRET_KEY: string
}

interface Claims {
	readonly sub: string
}

declare const env: Env
declare const ctx: WorkerContext
declare const request: Request
declare const rawJson: JsonObject
declare const tokenOnlyRoleA: R.Role<"a", "member", Claims, false>
declare const attestedRoleA: R.Role<"a", "staff", Claims, true>
declare const wideRoleA: R.Role<"a", "any", Claims, boolean>
declare const tokenOnlyRoleB: R.Role<"b", "member", Claims, false>
declare const tokenOnlyModuleA: Endpoints<"a", Query<"a">, false>
declare const host: Hosts<Env>["workers"]

const noneClerk = {
	issuer: "https://clerk.app.example",
	jwtKey: (e: Env) => e.CLERK_JWT_KEY,
	authorizedParties: ["https://app.example"],
	tokenLifetimeSeconds: 60,
	backend: { tag: "None" }
} as const satisfies ClerkConfig<Env>

const apiClerk = {
	issuer: "https://clerk.app.example",
	jwtKey: (e: Env) => e.CLERK_JWT_KEY,
	authorizedParties: ["https://app.example"],
	tokenLifetimeSeconds: 60,
	backend: {
		tag: "Api",
		apiUrl: "https://api.clerk.com",
		secretKey: (e: Env) => e.CLERK_SECRET_KEY,
		organizations: [{ id: "org_staff", role: "held" }]
	}
} as const satisfies ClerkConfig<Env>

const noneWorker = mount({
	modules: [tokenOnlyModuleA],
	clerk: noneClerk,
	mcp: { tag: "Unserved" },
	onCommit: { tag: "None" },
	denWake: { tag: "None" },
	kind: "workers",
	host
})

const apiWorker = mount({
	modules: [tokenOnlyModuleA],
	clerk: apiClerk,
	mcp: { tag: "Unserved" },
	onCommit: { tag: "None" },
	denWake: { tag: "None" },
	kind: "workers",
	host
})

const noneDirect = noneWorker.direct(env, ctx)
const apiDirect = apiWorker.direct(env, ctx)

/** Passing an unbranded JsonObject to direct.call must fail compilation. */
export const rawJsonCall = noneDirect.call(
	request,
	// @ts-expect-error direct.call requires a gEdge-minted VerifiedSession, never a raw JsonObject
	rawJson
)

/** Passing a structurally shaped literal matching VerifiedSession's public fields must fail compilation (nominal brand). */
export const forgedStructuralCall = noneDirect.call(
	request,
	// @ts-expect-error VerifiedSession is nominal and cannot be forged by an object literal
	{ subject: "user_1", expiresAtSeconds: 1_700_000_000, payload: rawJson }
)

/** Passing a structurally shaped literal to direct.caller must fail compilation. */
export const forgedStructuralCaller = noneDirect.caller(
	// @ts-expect-error VerifiedSession is nominal and cannot be forged by an object literal
	{ subject: "user_1", expiresAtSeconds: 1_700_000_000, payload: rawJson },
	tokenOnlyRoleA
)

/** Positive flow: direct.verify mints VerifiedSession, direct.caller decodes role, direct.call returns DirectAnswer. */
export const verifiedFlow = Effect.gen(function* () {
	const session: VerifiedSession = yield* noneDirect.verify(request)
	const subject: string = session.subject
	const exp: number = session.expiresAtSeconds
	const payload: JsonObject = session.payload
	const caller = yield* noneDirect.caller(session, tokenOnlyRoleA)
	const answer: DirectAnswer = yield* noneDirect.call(request, session)
	const route: DirectRoute = answer.route
	const response: Response = webResponse(answer)
	return { subject, exp, payload, caller, route, response }
})

/** On a backend: None Worker, direct.caller refuses attested roles, wide roles, and roles of another login. */
export const noneCallerRefusals = (session: VerifiedSession) => [
	noneDirect.caller(
		session,
		// @ts-expect-error an attested role requires backend: Api on the mounted Worker
		attestedRoleA
	),
	noneDirect.caller(
		session,
		// @ts-expect-error a role whose attestation requirement is wide boolean requires backend: Api
		wideRoleA
	),
	noneDirect.caller(
		session,
		// @ts-expect-error a role of login b cannot be decoded on login a's Worker
		tokenOnlyRoleB
	)
]

/** On a backend: Api Worker, direct.caller admits token-only, attested, and wide roles of login a. */
export const apiCallerAdmitted = (session: VerifiedSession) => [
	apiDirect.caller(session, tokenOnlyRoleA),
	apiDirect.caller(session, attestedRoleA),
	apiDirect.caller(session, wideRoleA)
]
