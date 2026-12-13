import { isArray, isObject, type Json, jsonArray, jsonObject } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect } from "effect"
import type { HttpClient } from "effect/http"
import type { RequestRefused } from "#edge/errors.ts"
import { backendCall, type ClerkBackend, verifierUnavailable } from "#edge/oauth/backend.ts"

/**
 * The server's attestation of a caller (Desc ClaimsSource `attested`): facts the edge reads from Clerk's Backend API
 * itself, on every call, about the Clerk user a verified credential names, never from anything the credential or its
 * client states. Roles are Clerk's: the edge states Clerk's role key as Clerk holds it (`org:admin`, `org:member` or a
 * custom role's key), and no relation of grizzle's holds one.
 *
 * Its one fact is a relation: the user's memberships of the deployment's named Organizations, each `{ organization,
 * role }`, keyed by organization, so a user who is no member of any is the empty set (no maybe: a role's claims
 * declaration over it decodes zero or one tuple per organization).
 */
interface Membership {
	readonly organization: string
	readonly role: string
}

/**
 * The role of a membership Clerk answered, where it is the membership asked for: its Organization's `id` the one asked
 * and its `public_user_data.user_id` the user asked, its role a non-empty text; none otherwise, so an answer Clerk gives
 * for a filter it read otherwise (an empty or unread `user_id`) attests no one's role to another.
 */
const membershipFor = (item: Json, organization: string, user: string): string | undefined => {
	if (!isObject(item)) {
		return undefined
	}
	const org = item.members.get("organization")
	const publicUser = item.members.get("public_user_data")
	const role = item.members.get("role")
	return org !== undefined &&
		isObject(org) &&
		org.members.get("id") === organization &&
		publicUser !== undefined &&
		isObject(publicUser) &&
		publicUser.members.get("user_id") === user &&
		typeof role === "string" &&
		role !== ""
		? role
		: undefined
}

/**
 * The user's membership of one Organization, by `GET /v1/organizations/{id}/memberships?user_id=` (Clerk holds at most
 * one membership of a user per Organization): none, or its role; any other answer is the verifier unavailable,
 * an Organization Clerk does not hold (404) included, which is the deployment's to fix, not the caller's.
 */
const membershipOf = (
	backend: ClerkBackend,
	organization: string,
	user: string
): Effect.Effect<ReadonlyArray<Membership>, RequestRefused, HttpClient.HttpClient> =>
	Effect.gen(function* () {
		const operation = `organizations/${organization}/memberships`
		const answer = yield* backendCall(backend, {
			method: "GET",
			path: `organizations/${encodeURIComponent(organization)}/memberships`,
			query: [["user_id", user]],
			body: { kind: "none" }
		})
		if (answer.kind === "unanswered") {
			return yield* verifierUnavailable(operation, answer.detail)
		}
		const data =
			answer.status === 200 && isObject(answer.body) ? answer.body.members.get("data") : undefined
		if (data === undefined || !isArray(data) || data.items.length > 1) {
			return yield* verifierUnavailable(
				operation,
				`status ${answer.status}, no list of at most one membership`
			)
		}
		return yield* Effect.forEach(data.items, (item) => {
			const role = membershipFor(item, organization, user)
			return role === undefined
				? Effect.fail(
						verifierUnavailable(
							operation,
							"a membership not of this user and Organization, or of no role"
						)
					)
				: Effect.succeed({ organization, role })
		})
	})

/**
 * The caller's attested memberships: one Backend API read per named Organization, all at once, every call. The empty
 * set where the deployment names none (no read is made).
 */
export const attestedMemberships = (
	backend: ClerkBackend,
	organizations: ReadonlyArray<string>,
	user: string
): Effect.Effect<ReadonlyArray<Membership>, RequestRefused, HttpClient.HttpClient> =>
	Effect.map(
		Effect.forEach(organizations, (organization) => membershipOf(backend, organization, user), {
			concurrency: "unbounded"
		}),
		Arr.flatten
	)

/**
 * The payload every role's claims decoder reads: one object, `token` the credential's verified claims (a Clerk session
 * token's payload, or a grant's claims, grant.ts grantClaims) and `attested` the server's attestation, its
 * `memberships`. A claims declaration whose source is the token reads `token` (or one claim of it); one whose source is
 * `attested` reads `attested`, so nothing a token states can pass for an attested fact.
 */
export const principalPayload = (token: Json, memberships: ReadonlyArray<Membership>) =>
	jsonObject([
		["token", token],
		[
			"attested",
			jsonObject([
				[
					"memberships",
					jsonArray(
						Arr.map(memberships, (m) =>
							jsonObject([
								["organization", m.organization],
								["role", m.role]
							])
						)
					)
				]
			])
		]
	])
