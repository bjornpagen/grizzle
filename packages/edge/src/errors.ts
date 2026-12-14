import type * as R from "@bjornpagen/grizzle-run"
import { type Json, jsonArray, jsonObject } from "@bjornpagen/grizzle-text/json"
import { Data } from "effect"

/** Every error a callable program's run can answer (docs/generated-module.md 5.6). */
export type CallError = R.WriteError<string>

/**
 * The status each runtime error is answered with: a principal its role or the database refuses 403; an input the
 * program's encoders or a domain's CHECK refuse 400; a write its constraints
 * refuse 409; an installation that does not serve the deployed binding, or a call that reached no COMMIT, nothing
 * committed and safe to retry, 503; a COMMIT whose answer never came, which may have committed, 500. Total over the
 * runtime's tags, so a tag the runtime adds fails the edge's typecheck until it is given its status.
 */
export const callStatus: { readonly [T in CallError["_tag"]]: number } = {
	AccessRefused: 403,
	InputRefused: 400,
	DomainRefused: 400,
	Refused: 409,
	Stale: 503,
	Unavailable: 503,
	CommitUnknown: 500
}

/**
 * Why the edge refused a request before any program ran:
 *
 * - `route`: no endpoint or MCP endpoint of the module is at the request line (404).
 * - `method`: an MCP endpoint's path, asked with another method than POST (405).
 * - `origin`: a browser's Origin that is none of the authorized parties, at an MCP endpoint (403; MCP 2026-07-28
 *   transports, "Servers MUST validate the Origin header").
 * - `noToken`: no `Authorization: Bearer` token (401, a challenge with no error code: RFC 6750 §3.1).
 * - `unauthenticated`: a token Clerk did not issue for this application or this resource: a bad signature, another
 *   algorithm, an authorized party not configured, a session still pending; at an MCP endpoint, no Clerk OAuth grant,
 *   one Clerk holds none by, revoked, delegated, or issued for another resource (401 `invalid_token`).
 * - `tokenExpired`: the token's `exp` has passed, or its `nbf` has not come; a fresh token may pass (401
 *   `invalid_token`).
 * - `insufficientScope`: a grant for the MCP endpoint's resource lacking a scope it requires (403
 *   `insufficient_scope`, RFC 6750 §3.1; MCP 2026-07-28 "Runtime Insufficient Scope Errors").
 * - `verifierUnavailable`: Clerk's Backend API did not answer a grant's verify or a caller's attestation; nothing ran,
 *   safe to call again (503).
 * - `inputTooLarge`: the body holds more bytes than the endpoint's input may (413).
 * - `input`: the body is no UTF-8 JSON text, or not the program's input (400).
 */
export type RefusalKind =
	| "route"
	| "method"
	| "origin"
	| "noToken"
	| "unauthenticated"
	| "tokenExpired"
	| "insufficientScope"
	| "verifierUnavailable"
	| "inputTooLarge"
	| "input"

/** A refusal at the MCP endpoint: its kind and its words. */
export class RequestRefused extends Data.TaggedError("RequestRefused")<{
	readonly kind: RefusalKind
	readonly detail: string
}> {
	override get message(): string {
		return this.detail
	}
}

/** The status each refusal at the MCP endpoint is answered with (RefusalKind). */
export const refusalStatus: { readonly [K in RefusalKind]: number } = {
	route: 404,
	method: 405,
	origin: 403,
	noToken: 401,
	unauthenticated: 401,
	tokenExpired: 401,
	insufficientScope: 403,
	verifierUnavailable: 503,
	inputTooLarge: 413,
	input: 400
}

/**
 * An access refusal's cause as JSON: the claim's path and fault, or where PostgreSQL refused the role (its message, which
 * names the server's objects, stays in the server's log).
 */
const causeJson = (cause: R.AccessCause): Json => {
	switch (cause.tag) {
		case "Claim":
			return jsonObject([
				["tag", cause.tag],
				["path", jsonArray(cause.path)],
				["fault", cause.fault]
			])
		case "Privilege":
			return jsonObject([
				["tag", cause.tag],
				["at", cause.at]
			])
	}
}

/**
 * The JSON body of a refusal or an error: its tag (the runtime's, or `RequestRefused` with its kind) and its members,
 * every one present; the caller tells arms apart by `_tag`.
 */
export const errorJson = (error: RequestRefused | CallError): Json => {
	switch (error._tag) {
		case "RequestRefused":
			return jsonObject([
				["_tag", error._tag],
				["kind", error.kind],
				["message", error.detail]
			])
		case "AccessRefused":
			return jsonObject([
				["_tag", error._tag],
				["role", error.role],
				["cause", causeJson(error.cause)]
			])
		case "InputRefused":
			return jsonObject([
				["_tag", error._tag],
				["path", jsonArray(error.fault.path)],
				["fault", error.fault.fault]
			])
		case "DomainRefused":
			return jsonObject([
				["_tag", error._tag],
				["domain", error.domain]
			])
		case "Stale":
			return jsonObject([
				["_tag", error._tag],
				["reason", error.reason]
			])
		case "Unavailable":
			return jsonObject([
				["_tag", error._tag],
				["retry", error.retry],
				["phase", error.phase],
				["detail", error.detail]
			])
		case "CommitUnknown":
			return jsonObject([
				["_tag", error._tag],
				["retry", error.retry],
				["phase", error.phase]
			])
		case "Refused":
			return jsonObject([
				["_tag", error._tag],
				["constraint", error.constraint],
				[
					"violating",
					error.violating.tag === "Confirmed"
						? jsonObject([
								["tag", error.violating.tag],
								["keys", jsonArray(error.violating.keys)]
							])
						: jsonObject([["tag", error.violating.tag]])
				]
			])
	}
}

/** The status of a refusal or an error. */
export const statusOf = (error: RequestRefused | CallError): number =>
	error._tag === "RequestRefused" ? refusalStatus[error.kind] : callStatus[error._tag]
