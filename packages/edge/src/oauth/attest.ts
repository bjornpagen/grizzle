import {
	isArray,
	isObject,
	type Json,
	type JsonObject,
	jsonArray,
	jsonObject,
	safeInteger
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect } from "effect"
import type { HttpClient } from "effect/http"
import { type AttestedOrganization, textClaim } from "#edge/clerk.ts"
import type { RequestRefused } from "#edge/errors.ts"
import {
	type BackendAnswer,
	backendCall,
	type ClerkBackend,
	verifierUnavailable
} from "#edge/oauth/backend.ts"

/**
 * The server's attestation of a caller (Desc ClaimsSource `attested`): facts the edge reads from Clerk's Backend API
 * itself, on every call, about the Clerk user a verified credential names, never from anything the credential or its
 * client states. Roles are Clerk's: the edge states Clerk's role key as Clerk holds it (`org:admin`, `org:member` or a
 * custom role's key), or `org:member` alone where the Organization attests no other (clerk.ts AttestedOrganization), and
 * no relation of grizzle's holds one.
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
 * The most memberships Clerk's Backend API lists in one answer, which every attestation asks for, so one request reads
 * a user's memberships whole.
 *
 * @limitKind published
 * @owner Clerk's Backend API
 * @unit memberships of one user
 * @scope each `GET /v1/users/{user_id}/organization_memberships`
 * @constraint hard maximum
 * @source https://github.com/clerk/openapi-specs/blob/main/bapi/2026-11-18.yml, parameter LimitParameter: minimum 1,
 *   maximum 500, default 10
 * @verified 2026-12-28
 */
const membershipsListed = 500

/** Clerk's default role key of an Organization's member, what a membership attests where its Organization attests `member`. */
const memberRole = "org:member"

/** A membership as Clerk's answer states it: its Organization's id, and the item, whose role is read where it is attested. */
interface Listed {
	readonly organization: string
	readonly item: JsonObject
}

/** The user an item of Clerk's answer names, where it names one: its `public_user_data.user_id`. */
const namedUser = (item: JsonObject): Json | undefined => {
	const publicUser = item.members.get("public_user_data")
	return publicUser !== undefined && isObject(publicUser)
		? publicUser.members.get("user_id")
		: undefined
}

/**
 * One item of Clerk's answer as `user`'s membership, with its Organization's `id`; none where it names an Organization
 * by no id, or another user. The request's path names the one user it reads, so an item that names no user is that
 * user's: Clerk's Backend API description (bapi 2026-11-18, schema OrganizationMembership) lists `public_user_data`
 * among an item's properties and leaves it out of those it requires. An item that names a user other than the one asked
 * is no answer to this request, and attests no one's role to the caller.
 */
const listedOf = (item: Json, user: string): Listed | undefined => {
	if (!isObject(item)) {
		return undefined
	}
	const organization = item.members.get("organization")
	const id =
		organization !== undefined && isObject(organization) ? textClaim(organization, "id") : undefined
	const named = namedUser(item)
	return id !== undefined && (named === undefined || named === user)
		? { organization: id, item }
		: undefined
}

/** Whether a body is Clerk's error of a resource it does not hold (its `errors`, one of `code` `resource_not_found`). */
const notFound = (body: Json): boolean => {
	const errors = isObject(body) ? body.members.get("errors") : undefined
	return (
		errors !== undefined &&
		isArray(errors) &&
		Arr.some(
			errors.items,
			(error) => isObject(error) && textClaim(error, "code") === "resource_not_found"
		)
	)
}

/** The attestation's refusal: Clerk gave no answer that states the user's memberships. */
const unattested = (detail: string): RequestRefused =>
	verifierUnavailable("the user's Organization memberships", detail)

/**
 * The user's memberships in every Organization of the instance, as one answer lists them: a 200 whose `data` holds no
 * fewer items than its `total_count` states, none of them another user's; or none, where Clerk answers 404 that it holds no
 * such user. A caller is attested only once its credential is verified (sessions.ts), so a user Clerk does not hold is
 * one deleted since the credential was issued, a member of nothing. Any other answer is the verifier unavailable: a
 * 404 that is not Clerk's own among them (an API URL that is not the Backend API's), and a list cut short (a user of
 * more than {@link membershipsListed} Organizations), since the memberships it leaves out could be the ones a role reads.
 */
const listedMemberships = (answer: BackendAnswer, user: string) =>
	Effect.gen(function* () {
		if (answer.kind === "unanswered") {
			return yield* unattested(answer.detail)
		}
		if (answer.status === 404 && notFound(answer.body)) {
			return []
		}
		const body = answer.status === 200 && isObject(answer.body) ? answer.body.members : undefined
		const data = body?.get("data")
		const count = body?.get("total_count")
		const total = count === undefined ? undefined : safeInteger(count)
		if (data === undefined || !isArray(data) || total === undefined) {
			return yield* unattested(`status ${answer.status}, no counted list of memberships`)
		}
		if (data.items.length < total) {
			return yield* unattested(`${data.items.length} of the user's ${total} memberships listed`)
		}
		return yield* Effect.forEach(data.items, (item) => {
			const listed = listedOf(item, user)
			return listed === undefined
				? Effect.fail(unattested("a membership not of this user, or of no Organization"))
				: Effect.succeed(listed)
		})
	})

/**
 * What `organization` attests of a user's listed memberships: none where the user is no member of it (or Clerk holds no
 * such Organization, which so attests no one and refuses no one else), or the one membership, its role by the
 * Organization's `role` (clerk.ts AttestedOrganization).
 */
const attestedBy = (
	organization: AttestedOrganization,
	listed: ReadonlyArray<Listed>
): Effect.Effect<ReadonlyArray<Membership>, RequestRefused> => {
	const [membership, ...others] = Arr.filter(listed, (m) => m.organization === organization.id)
	if (membership === undefined) {
		return Effect.succeed([])
	}
	const role = textClaim(membership.item, "role")
	if (others.length > 0 || role === undefined || role === "") {
		return Effect.fail(unattested("two memberships of one Organization, or one of no role"))
	}
	return Effect.succeed([
		{
			organization: organization.id,
			role: organization.role === "held" ? role : memberRole
		}
	])
}

/**
 * The caller's attested memberships, in the order the deployment states its Organizations: one Backend API request
 * every call, however many Organizations it states, for all the memberships Clerk holds of the user (`GET
 * /v1/users/{user_id}/organization_memberships`), of which each stated Organization attests its own. The empty set where
 * the deployment states none (no request is made).
 */
export const attestedMemberships = (
	backend: ClerkBackend,
	organizations: ReadonlyArray<AttestedOrganization>,
	user: string
): Effect.Effect<ReadonlyArray<Membership>, RequestRefused, HttpClient.HttpClient> =>
	Effect.gen(function* () {
		if (organizations.length === 0) {
			return []
		}
		const answer = yield* backendCall(backend, {
			method: "GET",
			path: `users/${encodeURIComponent(user)}/organization_memberships`,
			query: [["limit", String(membershipsListed)]],
			body: { kind: "none" }
		})
		const listed = yield* listedMemberships(answer, user)
		return Arr.flatten(
			yield* Effect.forEach(organizations, (organization) => attestedBy(organization, listed))
		)
	})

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
