import type * as R from "@bjornpagen/grizzle-run"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { type Json, jsonArray, jsonObject } from "@bjornpagen/grizzle-text/json"
import { Data } from "effect"

/** Every error a callable program's run can answer (docs/generated-module.md 5.6). */
export type CallError = R.WriteError<string>

/**
 * The status each runtime error is answered with: an input the program's encoders or a domain's CHECK refuse 400; a write its constraints
 * refuse 409; an installation that does not serve the deployed binding, or a call that reached no COMMIT, nothing
 * committed and safe to retry, 503; a COMMIT whose answer never came, which may have committed, 500. Total over the
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { type Json, jsonArray, jsonNumber, jsonObject } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Data } from "effect"

/** Every error a callable program's run can answer (docs/generated-module.md 5.6). */
export type CallError = R.WriteError<R.RefusalKeys>

/**
 * The status each runtime error is answered with: an input the program's encoders or a domain's CHECK refuse 400; a write its constraints
 * refuse 409; a call past its transaction's share of the server's lock table, which the same input meets again, 413; an
 * installation that does not serve the deployed binding, or a call that reached no COMMIT, nothing
 * committed and safe to retry, 503; a COMMIT whose answer never came, which may have committed, or the engine's own fault
 * (a statement that broke on a contract the installation serves), 500. Total over the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * runtime's tags, so a tag the runtime adds fails the edge's typecheck until it is given its status.
 */
export const callStatus: { readonly [T in CallError["_tag"]]: number } = {
	InputRefused: 400,
	DomainRefused: 400,
	Refused: 409,
	Stale: 503,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	Unavailable: 503,
	CommitUnknown: 500
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	EngineFault: 500,
	Unavailable: 503,
	CommitUnknown: 500,
	NotPermitted: 403,
	OverShare: 413
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
 * - `forbidden`: the session is Clerk's but its claims are not the endpoint's role's (403).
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
	| "forbidden"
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
	forbidden: 403,
	verifierUnavailable: 503,
	inputTooLarge: 413,
	input: 400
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
		case "InputRefused":
			return jsonObject([
				["_tag", error._tag],
				["path", jsonArray(error.fault.path)],
				["fault", error.fault.fault]
			])
		case "DomainRefused":
			return jsonObject([
				["_tag", error._tag],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
				["schema", error.schema],
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				["schema", error.schema],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				["schema", error.schema],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				["schema", error.schema],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				["domain", error.domain]
			])
		case "Stale":
			return jsonObject([
				["_tag", error._tag],
				["reason", error.reason]
			])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "EngineFault":
			return jsonObject([
				["_tag", error._tag],
				["sqlstate", error.sqlstate],
				["message", error.message]
			])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "NotPermitted":
			return jsonObject([["_tag", error._tag]])
		case "OverShare":
			return jsonObject([
				["_tag", error._tag],
				["taking", jsonNumber(String(error.taking))],
				["share", jsonNumber(String(error.share))]
			])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "Refused":
			return jsonObject([
				["_tag", error._tag],
				["constraint", error.constraint],
				[
					"violating",
					error.violating.tag === "Confirmed"
						? jsonObject([
								["tag", error.violating.tag],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
								["keys", jsonArray(error.violating.keys)]
=======
								["keys", jsonArray(Arr.map(error.violating.rows, (row) => row.json))]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
								["keys", jsonArray(Arr.map(error.violating.rows, (row) => row.json))]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
								["keys", jsonArray(Arr.map(error.violating.rows, (row) => row.json))]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
								["keys", jsonArray(Arr.map(error.violating.rows, (row) => row.json))]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							])
						: jsonObject([["tag", error.violating.tag]])
				]
			])
	}
}

/** The status of a refusal or an error. */
export const statusOf = (error: RequestRefused | CallError): number =>
	error._tag === "RequestRefused" ? refusalStatus[error.kind] : callStatus[error._tag]
