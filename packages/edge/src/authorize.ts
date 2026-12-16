import * as R from "@bjornpagen/grizzle-run"
import {
	type Json,
	type JsonObject,
	isArray,
	isObject,
	jsonObject
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect } from "effect"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type { EndpointCall } from "#edge/generated.ts"

/** What login L's generated endpoints' calls need: its QueryDb, the call's Deadline, and its SQL tools' sessions. */
export type Query<L extends string> = R.QueryDb<L> | R.Deadline | R.SqlToolDb

/** An endpoint's authorization: a verified session's payload to its call, or the role's refusal of its claims. */
export type Authorize<L extends string> = (payload: JsonObject) => R.Encoded<EndpointCall<Query<L>>>

/**
 * A verified caller of `role`: the principal its calls run as, and its claims as the role types them, decoded once here,
 * so no reader of the caller decodes the principal's claims JSON again.
 */
export interface Caller<L extends string, Name extends string, C> {
	readonly principal: R.Principal<L, Name>
	readonly claims: C
}

const attestedViewsOf = (payload: JsonObject): Arr.NonEmptyReadonlyArray<JsonObject> => {
	const attested = payload.members.get("attested")
	if (attested === undefined || !isObject(attested)) {
		return [payload]
	}
	const memberships = attested.members.get("memberships")
	if (memberships === undefined || !isArray(memberships) || memberships.items.length === 0) {
		return [payload]
	}
	const views: Array<JsonObject> = []
	for (const entry of memberships.items) {
		if (!isObject(entry)) {
			continue
		}
		const merged = new Map<string, Json>(attested.members)
		for (const [k, v] of entry.members) {
			merged.set(k, v)
		}
		const top = new Map<string, Json>(payload.members)
		top.set("attested", jsonObject(merged))
		views.push(jsonObject(top))
	}
	return Arr.isReadonlyArrayNonEmpty(views) ? views : [payload]
}

/**
 * Who a verified Clerk payload names as `role`: its claims decoded by the role (R.Role claims), then R.principal fixing
 * who calls; refused with the claim's path where the payload holds no claims of the role. When `attested.memberships`
 * holds attested Organization memberships (oauth/attest.ts principalPayload), each membership is projected atomically
 * onto `attested` in order so generated `g.attested` claim decoders (`c.at(p, ["attested", ...])`) match the caller's
 * attested membership while refusing empty memberships and never mixing attributes across memberships. Every caller of
 * a role passes here: a generated endpoint's `authorize` and a host's own session reader (mount.ts callerPrincipal).
 */
export const callerOf = <L extends string, Name extends string, C>(
	role: R.Role<L, Name, C>,
	payload: JsonObject
): R.Encoded<Caller<L, Name, C>> => {
	const [first, ...rest] = attestedViewsOf(payload)
	let refusal = role.claims(first)
	if (refusal.tag === "Encoded") {
		return {
			tag: "Encoded",
			value: { principal: R.principal(role, refusal.value), claims: refusal.value }
		}
	}
	for (const view of rest) {
		const claims = role.claims(view)
		if (claims.tag === "Encoded") {
			return {
				tag: "Encoded",
				value: { principal: R.principal(role, claims.value), claims: claims.value }
			}
		}
		refusal = claims
	}
	return refusal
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
	<C, L extends string, Name extends string, I, O>(
		role: R.Role<L, Name, C>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json,
		run: (input: I, who: R.Principal<L, Name>) => Effect.Effect<O, CallError, Query<L>>
	): Authorize<L> =>
	(payload) => {
		const caller = callerOf(role, payload)
		if (caller.tag === "InputRefused") {
			return caller
		}
		const who = caller.value.principal
		return {
			tag: "Encoded",
			value: {
				admitted: R.admittedAll(who),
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
 * codecs. A program several logins serve is authorized as one login's role, and the call needs that login's sessions
 * alone (Authorize<P>), as the runtime's calls take a principal of one of the program's logins.
 */
export const authorize = Object.freeze({
	read: <I, O, L extends string, Names extends string, P extends L, Name extends Names, C>(
		program: R.Read<I, O, L, Names> | R.RoleRead<I, O, L, Names>,
		role: R.Role<P, Name, C>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json
	): Authorize<P> =>
		authorizeWith(role, input, output, (decoded, who) => R.read(program, decoded, who)),
	page: <
		I,
		Row,
		F extends R.PageFormTag,
		L extends string,
		Names extends string,
		P extends L,
		Name extends Names,
		C
	>(
		program: R.Page<I, Row, F, L, Names>,
		role: R.Role<P, Name, C>,
		input: (json: Json) => R.Encoded<R.PageRequest<I, F>>,
		output: (output: R.PageOf<Row>) => Json
	): Authorize<P> =>
		authorizeWith(role, input, output, (decoded, who) => R.page(program, decoded, who)),
	write: <
		I,
		O,
		Ks extends R.RefusalKeys,
		L extends string,
		Names extends string,
		P extends L,
		Name extends Names,
		C
	>(
		program: R.Write<I, O, Ks, L, Names>,
		role: R.Role<P, Name, C>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json
	): Authorize<P> =>
		authorizeWith(role, input, output, (decoded, who) => R.write(program, decoded, who))
})
