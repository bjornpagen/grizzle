import type * as R from "@bjornpagen/grizzle-run"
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
 * runtime's tags, so a tag the runtime adds fails the edge's typecheck until it is given its status.
 */
export const callStatus: { readonly [T in CallError["_tag"]]: number } = {
	InputRefused: 400,
	DomainRefused: 400,
	Refused: 409,
	Stale: 503,
	EngineFault: 500,
	Unavailable: 503,
	CommitUnknown: 500,
	NotPermitted: 403,
	OverShare: 413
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
				["law", lawJson(error.law)]
			])
		case "Stale":
			return jsonObject([
				["_tag", error._tag],
				["reason", error.reason]
			])
		case "EngineFault":
			return jsonObject([
				["_tag", error._tag],
				["sqlstate", error.sqlstate],
				["message", error.message]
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
		case "NotPermitted":
			return jsonObject([["_tag", error._tag]])
		case "OverShare":
			return jsonObject([
				["_tag", error._tag],
				["taking", jsonNumber(String(error.taking))],
				["share", jsonNumber(String(error.share))]
			])
		case "Refused":
			return jsonObject([
				["_tag", error._tag],
				["constraint", error.constraint],
				["law", lawJson(error.law)],
				["breach", error.breach],
				[
					"witness",
					error.witness.tag === "Confirmed"
						? jsonObject([
								["tag", error.witness.tag],
								["keys", jsonArray(Arr.map(error.witness.rows, (row) => row.json))]
							])
						: jsonObject([["tag", error.witness.tag]])
				]
			])
	}
}

const qualJson = (q: R.QualName): Json =>
	jsonObject([
		["schema", q.schema],
		["name", q.name]
	])

/** A law as the edge answers it: its tag, its names, and its declaration's span. */
const lawJson = (law: R.Law): Json => {
	const span = jsonObject([
		["file", law.span.file],
		["line", jsonNumber(String(law.span.line))],
		["column", jsonNumber(String(law.span.column))]
	])
	switch (law.tag) {
		case "Key":
			return jsonObject([["tag", law.tag], ["relation", qualJson(law.relation)], ["span", span]])
		case "Constraint":
			return jsonObject([["tag", law.tag], ["constraint", qualJson(law.constraint)], ["rule", law.rule], ["span", span]])
		case "Guard":
			return jsonObject([["tag", law.tag], ["write", qualJson(law.write)], ["span", span]])
		case "Computed":
			return jsonObject([["tag", law.tag], ["relation", qualJson(law.relation)], ["attribute", law.attribute], ["span", span]])
		case "Founded":
			return jsonObject([["tag", law.tag], ["group", qualJson(law.group)], ["span", span]])
		case "Domain":
			return jsonObject([["tag", law.tag], ["domain", qualJson(law.domain)], ["check", law.check], ["span", span]])
		case "Column":
			return jsonObject([
				["tag", law.tag],
				["relation", qualJson(law.relation)],
				["attribute", law.attribute],
				["check", law.check],
				["span", span]
			])
	}
}

/** The status of a refusal or an error. */
export const statusOf = (error: RequestRefused | CallError): number =>
	error._tag === "RequestRefused" ? refusalStatus[error.kind] : callStatus[error._tag]
