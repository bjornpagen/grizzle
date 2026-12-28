import * as R from "@bjornpagen/grizzle-run"
import { type Json, readJson, writeJson } from "@bjornpagen/grizzle-text/json"
import { regex } from "arkregex"
import { Array as Arr, Clock, Duration, Effect, Option, Result } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"
import type { AttestedOrganization } from "#edge/clerk.ts"
import { RequestRefused } from "#edge/errors.ts"
import { canonicalOrigin } from "#edge/oauth/resource.ts"

/**
 * Clerk's Backend API as the edge reaches it: its base URL (`https://api.clerk.com`, Clerk's `CLERK_API_URL`) and the
 * instance's secret key (`CLERK_SECRET_KEY`, a Worker secret), which every call bears. The edge asks it two things, each
 * on every call, so a grant revoked or a membership removed in Clerk stops at its next call: an OAuth access token's
 * verification (grant.ts) and a user's memberships (attest.ts).
 */
export interface ClerkBackend {
	readonly apiUrl: string
	readonly secretKey: string
}

/**
 * A Clerk Organization's id as the Backend API names it: `org_` and letters and digits, so a deployment that states a
 * slug, a name or a list in one text fails when it mounts, never by attesting no one.
 */
const organizationId = regex("^org_[A-Za-z0-9]+$")

/**
 * Why a Clerk configuration's Backend API reads cannot be made, read once when a mount is built: an API URL that is no
 * canonical https origin (a path, `/v1` among them, would double the version; http would send the secret key in the
 * clear), or an Organization stated twice or that is no Organization id. Its success is the configuration as read.
 */
export const backendConfig = (
	apiUrl: string,
	organizations: ReadonlyArray<AttestedOrganization>
): Result.Result<void, string> =>
	Result.gen(function* () {
		yield* canonicalOrigin(apiUrl)
		const ids = Arr.map(organizations, (organization) => organization.id)
		const malformed = Arr.filter(ids, (id) => !organizationId.test(id))
		if (malformed.length > 0) {
			return yield* Result.fail(`${Arr.join(malformed, ", ")} is no Clerk Organization id`)
		}
		if (Arr.dedupe(ids).length !== ids.length) {
			return yield* Result.fail(`an Organization of ${Arr.join(ids, ", ")} is stated twice`)
		}
	})

/** What one Backend API call answered: a status and its JSON body, or no answer the edge can read. */
export type BackendAnswer =
	| { readonly kind: "answered"; readonly status: number; readonly body: Json }
	| { readonly kind: "unanswered"; readonly detail: string }

/**
 * The refusal of a call whose verifier did not answer: Clerk unreachable, a status that says nothing of the credential
 * (401/403 refusing the secret key, 429, 5xx), or a body that is not Clerk's. Never answered as a refusal of the
 * credential: the caller may call again (503).
 */
export const verifierUnavailable = (operation: string, detail: string): RequestRefused =>
	new RequestRefused({
		kind: "verifierUnavailable",
		detail: `Clerk's Backend API did not answer ${operation}: ${detail}`
	})

/** A Backend API request: its method, its path under `/v1/`, its query and its JSON body, or none. */
interface BackendRequest {
	readonly method: "GET" | "POST"
	readonly path: string
	readonly query: ReadonlyArray<readonly [string, string]>
	readonly body: { readonly kind: "json"; readonly json: Json } | { readonly kind: "none" }
}

/**
 * One Backend API call, by the host's HttpClient (the platform's fetch: FetchHttpClient): `request` with the secret key
 * its bearer; its status and its JSON body read strictly (UTF-8, one JSON text, no key twice), or `unanswered` where
 * the request failed (named by its error's tag alone: an HttpClientError's message holds the request's URL, whose
 * Organization and user a refusal's body must not carry to the caller) or the body is no JSON. Its time is the call's:
 * every request runs within its login's deadline (R.Deadline), which bounds a Clerk that never answers.
 */
export const backendCall = (
	backend: ClerkBackend,
	request: BackendRequest
): Effect.Effect<BackendAnswer, never, HttpClient.HttpClient> =>
	Effect.gen(function* () {
		const client = yield* HttpClient.HttpClient
		const base = HttpClientRequest.make(request.method)(
			`${backend.apiUrl}/v1/${request.path}`
		).pipe(
			HttpClientRequest.setUrlParams(request.query),
			HttpClientRequest.bearerToken(backend.secretKey),
			HttpClientRequest.acceptJson
		)
		const sent =
			request.body.kind === "json"
				? HttpClientRequest.bodyText(base, writeJson(request.body.json), "application/json")
				: base
		const call = client.execute(sent).pipe(
			Effect.flatMap((response) =>
				Effect.map(response.text, (text): BackendAnswer => {
					const read = readJson(text)
					return read.tag === "Read"
						? { kind: "answered", status: response.status, body: read.value }
						: { kind: "unanswered", detail: `a ${response.status} whose body is no JSON text` }
				})
			),
			Effect.catch((error) =>
				Effect.succeed<BackendAnswer>({ kind: "unanswered", detail: error._tag })
			)
		)
		const deadline = yield* Effect.serviceOption(R.Deadline)
		if (Option.isNone(deadline)) {
			return yield* call
		}
		const now = yield* Clock.monotonicTimeNanos
		const left = deadline.value.at - now
		if (left <= 0n) {
			return { kind: "unanswered", detail: "deadline exceeded" }
		}
		const answered = yield* call.pipe(Effect.timeoutOption(Duration.nanos(left)))
		return Option.getOrElse(answered, (): BackendAnswer => ({
			kind: "unanswered",
			detail: "deadline exceeded"
		}))
	})
