import type * as R from "@bjornpagen/grizzle-run"
import { type Json, jsonArray, jsonObject } from "@bjornpagen/grizzle-text/json"
import { Data } from "effect"

/** Every error a callable program's run can answer (docs/generated-module.md 5.6). */
export type CallError = R.WriteError<string>

/**
 * The status each runtime error is answered with: an input the program's encoders or a domain's CHECK refuse 400; a write its constraints
 * refuse 409; an installation that does not serve the deployed binding, or a call that reached no COMMIT, nothing
 * committed and safe to retry, 503; a COMMIT whose answer never came, which may have committed, 500. Total over the
 * runtime's tags, so a tag the runtime adds fails the edge's typecheck until it is given its status.
 */
export const callStatus: { readonly [T in CallError["_tag"]]: number } = {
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
 * - `route`: no endpoint or door of the module is at the request line (404).
 * - `method`: a door's path, asked with another method than POST (405).
 * - `origin`: a browser's Origin that is none of the authorized parties, at an MCP door (403; MCP 2026-07-28
 *   transports, "Servers MUST validate the Origin header").
 * - `unauthenticated`: no `Authorization: Bearer` token, or one Clerk did not sign for this application: a bad
 *   signature, another algorithm, an authorized party not configured, a session still pending (401).
 * - `tokenExpired`: the token's `exp` has passed, or its `nbf` has not come; a fresh token may pass (401).
 * - `forbidden`: the session is Clerk's but its claims are not the endpoint's role's (403).
 * - `inputTooLarge`: the body holds more bytes than the endpoint's input may (413).
 * - `input`: the body is no UTF-8 JSON text, or not the program's input (400).
 */
export type DoorKind =
	| "route"
	| "method"
	| "origin"
	| "unauthenticated"
	| "tokenExpired"
	| "forbidden"
	| "inputTooLarge"
	| "input"

/** A refusal at the door: its kind and its words. */
export class DoorRefused extends Data.TaggedError("DoorRefused")<{
	readonly kind: DoorKind
	readonly detail: string
}> {
	override get message(): string {
		return this.detail
	}
}

/** The status each refusal at the door is answered with (DoorKind). */
export const doorStatus: { readonly [K in DoorKind]: number } = {
	route: 404,
	method: 405,
	origin: 403,
	unauthenticated: 401,
	tokenExpired: 401,
	forbidden: 403,
	inputTooLarge: 413,
	input: 400
}

/**
 * The JSON body of a refusal or an error: its tag (the runtime's, or `DoorRefused` with its kind) and its members,
 * every one present; the caller tells arms apart by `_tag`.
 */
export const errorJson = (error: DoorRefused | CallError): Json => {
	switch (error._tag) {
		case "DoorRefused":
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
				["stage", error.phase],
				["detail", error.detail]
			])
		case "CommitUnknown":
			return jsonObject([
				["_tag", error._tag],
				["retry", error.retry],
				["stage", error.phase]
			])
		case "Refused":
			return jsonObject([
				["_tag", error._tag],
				["constraint", error.constraint],
				[
					"witness",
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
export const statusOf = (error: DoorRefused | CallError): number =>
	error._tag === "DoorRefused" ? doorStatus[error.kind] : callStatus[error._tag]
