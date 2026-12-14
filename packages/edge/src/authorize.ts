import * as R from "@bjornpagen/grizzle-run"
import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect } from "effect"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type { EndpointCall } from "#edge/generated.ts"

/** What a generated endpoint's calls need: the runtime's QueryDb, the call's Deadline, and its SQL tools' sessions. */
export type Query = R.QueryDb | R.Deadline | R.SqlToolDb

/** An endpoint's authorization: a verified session's payload to its call, or the role's refusal of its claims. */
export type Authorize = (payload: JsonObject) => R.Encoded<EndpointCall<Query>>

/**
 * A verified caller of `role`: the principal its calls run as, and its claims as the role types them, decoded once here,
 * so no reader of the caller decodes the principal's claims JSON again.
 */
export interface Caller<Name extends string, C> {
	readonly principal: R.Principal<Name>
	readonly claims: C
}

/**
 * Who a verified Clerk payload names as `role`: its claims decoded by the role (R.Role claims), then R.principal fixing
 * who calls; refused with the claim's path where the payload holds no claims of the role. Every caller of a role
 * passes here: a generated endpoint's `authorize` and a host's own session reader (mount.ts sessionPrincipal).
 */
export const callerOf = <Name extends string, C>(
	role: R.Role<Name, C>,
	payload: JsonObject
): R.Encoded<Caller<Name, C>> => {
	const claims = role.claims(payload)
	return claims.tag === "InputRefused"
		? claims
		: {
				tag: "Encoded",
				value: { principal: R.principal(role, claims.value), claims: claims.value }
			}
}

/**
 * The refusal of a verified session whose claims are not `role`'s (403 `forbidden`), naming the claim refused.
 */
export const notRoleClaims = (role: string, fault: R.InputFault): RequestRefused =>
	new RequestRefused({
		kind: "forbidden",
		detail: `the session's claims are not role ${role}'s: ${Arr.join(fault.path, ".")} ${fault.fault}`
	})

/**
 * The one typed path every generated endpoint's `authorize` takes, so a generated module prints data and these calls,
 * no Effect of its own: the role's claims decoded from the payload (R.principal fixing who calls), then the body's JSON
 * decoded by the endpoint's `input` codec, then `run` on the runtime, its output encoded by `output`.
 */
const authorizeWith =
	<C, Name extends string, I, O>(
		role: R.Role<Name, C>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json,
		run: (input: I, who: R.Principal<Name>) => Effect.Effect<O, CallError, Query>
	): Authorize =>
	(payload) => {
		const caller = callerOf(role, payload)
		if (caller.tag === "InputRefused") {
			return caller
		}
		const who = caller.value.principal
		return {
			tag: "Encoded",
			value: {
				input: (json) => {
					const decoded = input(json)
					return decoded.tag === "InputRefused"
						? decoded
						: { tag: "Encoded", value: { run: Effect.map(run(decoded.value, who), output) } }
				}
			}
		}
	}

/**
 * The `authorize` of a generated endpoint, by its program's case (Grizzle.Emit.Http prints these calls): a read
 * or a read of an import (R.read), a page (R.page, its input a PageRequest) or a write (R.write), each with the role it runs as and its JSON
 * codecs.
 */
export const authorize = Object.freeze({
	read: <I, O, Name extends string, C>(
		program: R.Read<I, O, Name> | R.RoleRead<I, O, Name>,
		role: R.Role<Name, C>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json
	): Authorize =>
		authorizeWith(role, input, output, (decoded, who) => R.read(program, decoded, who)),
	page: <I, Row, F extends R.PageFormTag, Name extends string, C>(
		program: R.Page<I, Row, F, Name>,
		role: R.Role<Name, C>,
		input: (json: Json) => R.Encoded<R.PageRequest<I, F>>,
		output: (output: R.PageOf<Row>) => Json
	): Authorize =>
		authorizeWith(role, input, output, (decoded, who) => R.page(program, decoded, who)),
	write: <I, O, Ks extends R.RefusalKeys, Name extends string, C>(
		program: R.Write<I, O, Ks, Name>,
		role: R.Role<Name, C>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json
	): Authorize =>
		authorizeWith(role, input, output, (decoded, who) => R.write(program, decoded, who))
})
