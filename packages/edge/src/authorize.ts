import * as R from "@bjornpagen/grizzle-run"
import { Sha256 } from "@bjornpagen/grizzle-text/digest"
import {
	type Json,
	type JsonObject,
	isArray,
	isObject,
	jsonObject
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect } from "effect"
import {
	type EndpointError,
	ExpectedRefusal,
	OutcomeRefusal,
	RequestRefused
} from "#edge/errors.ts"
import type { EndpointCall } from "#edge/generated.ts"

const utf8 = new TextEncoder()

/** Deterministic SHA-256 identity hash of the verified caller's role and canonical claims, scoping conditional ETags. */
const viewerHashOf = (who: R.Principal<string, string>): string =>
	Sha256.toHex(Sha256.ofBytes(utf8.encode(`${who.role}\n${who.claims}`)))

/** What login L's generated endpoints' calls need: its QueryDb, the call's Deadline, and its SQL tools' sessions. */
export type Query<L extends string> = R.QueryDb<L> | R.Deadline | R.SqlToolDb

/** What login L's generated endpoints' calls need when at least one served write wakes a den flow. */
export type WakingQuery<L extends string> = Query<L> | R.DenQueue

/** An endpoint's authorization: a verified session's payload to its call, or the role's refusal of its claims. */
export type Authorize<S> = (payload: JsonObject) => R.Encoded<EndpointCall<S>>

/**
 * A verified caller of `role`: the principal its calls run as, and its claims as the role types them, decoded once here,
 * so no reader of the caller decodes the principal's claims JSON again.
 */
export interface Caller<L extends string, Name extends string, C> {
	readonly principal: R.Principal<L, Name>
	readonly claims: C
}

const tokenOnlyPayloads = new WeakSet<JsonObject>()

/**
 * The outcome of decoding a role or endpoint authorization against a verified session's token claims alone
 * (`{ token }`, omitting `"attested"`):
 * - `done`: the decoder finished (`Encoded` or `InputRefused`) without reading `"attested"`, so no Clerk Backend API
 *   attestation is needed;
 * - `needsAttestation`: the decoder read `"attested"` (whether it refused or fell through to a later arm of a claims
 *   sum), so the caller must attest memberships from Clerk's Backend API and decode against `principalPayload`.
 */
type TokenOnly<A> =
	| { readonly kind: "done"; readonly encoded: R.Encoded<A> }
	| { readonly kind: "needsAttestation" }

/**
 * Runs `decode` against a token-only principal payload (`{ token }`, omitting `"attested"`), observing whether `decode`
 * inspects `"attested"`. Neither a forged `"attested"` claim inside `token` nor any token-only arm reaches `"attested"`
 * through `"token"`, while any role — a claims sum with an attested arm before a token-only arm included — marks
 * attestation needed as soon as it reads `"attested"`.
 */
export const tryTokenOnly = <A>(
	token: JsonObject,
	decode: (payload: JsonObject) => R.Encoded<A>
): TokenOnly<A> => {
	const state = { readAttested: false }
	const base = new Map<string, Json>([["token", token]])
	const observe = (): void => {
		state.readAttested = true
	}
	const members: ReadonlyMap<string, Json> = {
		size: base.size,
		get: (key) => {
			if (key === "attested") {
				observe()
				return undefined
			}
			return base.get(key)
		},
		has: (key) => {
			if (key === "attested") {
				observe()
				return false
			}
			return base.has(key)
		},
		forEach: (callbackfn) => {
			observe()
			base.forEach(callbackfn)
		},
		entries: () => {
			observe()
			return base.entries()
		},
		keys: () => {
			observe()
			return base.keys()
		},
		values: () => {
			observe()
			return base.values()
		},
		[Symbol.iterator]: () => {
			observe()
			return base[Symbol.iterator]()
		}
	}
	const payload: JsonObject = { tag: "JsonObject", members }
	tokenOnlyPayloads.add(payload)
	const encoded = decode(payload)
	if (state.readAttested) {
		return { kind: "needsAttestation" }
	}
	return { kind: "done", encoded }
}

const attestedViewsOf = (payload: JsonObject): Arr.NonEmptyReadonlyArray<JsonObject> => {
	if (tokenOnlyPayloads.has(payload)) {
		return [payload]
	}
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
	role: R.Role<L, Name, C, boolean>,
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

/** The endpoint refusal error for a 4xx expected arm: `OutcomeRefusal` for a pre-state arm (`GZ006`), `ExpectedRefusal` for a constraint arm. */
const refusalOfArm = <O>(
	arm: R.ExpectedArm<O>,
	status: R.ExpectedRefusalStatus
): ExpectedRefusal | OutcomeRefusal =>
	arm.sqlstate === R.SqlStateCode.OutcomeArmRefused
		? new OutcomeRefusal({ status, code: arm.arm })
		: new ExpectedRefusal({
				status,
				code: arm.arm,
				constraint: arm.constraint
			})

/**
 * The one typed path every generated endpoint's `authorize` takes, so a generated module prints data and these calls,
 * no Effect of its own: the role's claims decoded from the payload (R.principal fixing who calls), then the body's JSON
 * decoded by the endpoint's `input` codec, then `run` on the runtime, its output encoded by `output`.
 */
const encodeWriteOutput = <O>(
	expected: ReadonlyArray<R.ExpectedArm<O>>,
	out: O,
	encode: (output: O) => Json
): Effect.Effect<Json, ExpectedRefusal | OutcomeRefusal> => {
	if (expected.length === 0) {
		return Effect.succeed(encode(out))
	}
	const byRef = Arr.findFirst(expected, (arm) => arm.answer === out)
	if (byRef._tag === "Some") {
		const arm = byRef.value
		return arm.status === 200
			? Effect.succeed(encode(out))
			: Effect.fail(refusalOfArm(arm, arm.status))
	}
	const json = encode(out)
	const tag = isObject(json) ? json.members.get("tag") : undefined
	if (typeof tag === "string") {
		const byTag = Arr.findFirst(expected, (arm) => arm.arm === tag)
		if (byTag._tag === "Some" && byTag.value.status !== 200) {
			return Effect.fail(refusalOfArm(byTag.value, byTag.value.status))
		}
	}
	return Effect.succeed(json)
}

const authorizeWith =
	<C, L extends string, Name extends string, I, Extra>(
		role: R.Role<L, Name, C, boolean>,
		input: (json: Json) => R.Encoded<I>,
		run: (
			input: I,
			who: R.Principal<L, Name>
		) => Effect.Effect<Json, EndpointError, Query<L> | Extra>
	): Authorize<Query<L> | Extra> =>
	(payload) => {
		const caller = callerOf(role, payload)
		if (caller.tag === "InputRefused") {
			return caller
		}
		const who = caller.value.principal
		return {
			tag: "Encoded",
			value: {
				viewerHash: viewerHashOf(who),
				admitted: R.admittedAll(who),
				input: (json) => {
					const decoded = input(json)
					return decoded.tag === "InputRefused"
						? decoded
						: { tag: "Encoded", value: { run: run(decoded.value, who) } }
				}
			}
		}
	}

/**
 * The `authorize` of a generated endpoint, by its program's case (Grizzle.Emit.Http prints these calls): a read
 * or a read of an import (R.read), a page (R.page, its input a PageRequest) or a write (R.write), each with the role it runs as and its JSON
 * codecs. A program several logins serve is authorized as one login's role, and the call needs that login's sessions
 * alone (`Query<P>`, plus `R.DenQueue` when a write wakes den flows), as the runtime's calls take a principal of one of the program's logins.
 */
export const authorize = Object.freeze({
	read: <I, O, L extends string, Names extends string, P extends L, Name extends Names, C>(
		program: R.Read<I, O, L, Names> | R.RoleRead<I, O, L, Names>,
		role: R.Role<P, Name, C, boolean>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json
	): Authorize<Query<P>> =>
		authorizeWith<C, P, Name, I, never>(role, input, (decoded, who) =>
			Effect.map(R.read(program, decoded, who), output)
		),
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
		role: R.Role<P, Name, C, boolean>,
		input: (json: Json) => R.Encoded<R.PageRequest<I, F>>,
		output: (output: R.PageOf<Row>) => Json
	): Authorize<Query<P>> =>
		authorizeWith<C, P, Name, R.PageRequest<I, F>, never>(role, input, (decoded, who) =>
			Effect.map(R.page(program, decoded, who), output)
		),
	write: <
		I,
		O,
		Ks extends R.RefusalKeys,
		L extends string,
		Names extends string,
		W extends ReadonlyArray<string>,
		P extends L,
		Name extends Names,
		C
	>(
		program: R.Write<I, O, Ks, L, Names, W>,
		role: R.Role<P, Name, C, boolean>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json
	): Authorize<Query<P> | R.WakeService<W>> =>
		authorizeWith<C, P, Name, I, R.WakeService<W>>(role, input, (decoded, who) =>
			Effect.flatMap(R.write(program, decoded, who), (out) =>
				encodeWriteOutput(program.expected, out, output)
			)
		),
	snapshot: <I, O, L extends string, Names extends string, P extends L, Name extends Names, C>(
		program: R.Snapshot<I, O, L, Names> | R.RoleSnapshot<I, O, L, Names>,
		role: R.Role<P, Name, C, boolean>,
		input: (json: Json) => R.Encoded<I>,
		output: (output: O) => Json
	): Authorize<Query<P>> =>
		authorizeWith<C, P, Name, I, never>(role, input, (decoded, who) =>
			Effect.map(R.snapshot(program, decoded, who), output)
		)
})
