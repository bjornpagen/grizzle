/**
 * The host claims decoder (packages/grizzle/src/adapter/db/claims.ts tokenFacts, then claimsOf) decodes a verified payload exactly as
 * docs/access.md "Permissions" and "Security model" say, over the shapes a `verify` can return that JSON cannot: a claim or a
 * field on the payload's prototype chain rather than its own, a getter, a getter whose read throws, a non-object claim.
 * The worlds model's host decoder (test/support/worlds/model/session/claims.ts payloadFacts) is the specification,
 * written apart from the implementation; a payload whose reading does not throw must decode through grizzle to exactly
 * the facts the model reads, and refuse exactly when the model does, and one whose reading by the model throws, at a
 * claim field or at the claim object itself, must be refused as a ClaimRefused, never escaping as a defect.
 *
 * The attacker never holds a token's signature (the login is the boundary), so the hostile input here is the object
 * `verify` returns, not a signed claim: the suite's value over the worlds errors suite, which drives only JSON-text
 * tokens end to end, is the non-JSON object shapes and the own-versus-inherited placement the end-to-end suite never
 * draws. A context reads its fields from the payload's own top level or own claim object, so an inherited claim or
 * field is no fact; grizzle must read the same own properties the model reads, and no inherited one.
 *
 * The role is the documents base's `member`, whose relations read Session (a text subject at the top level) and Tenant
 * (a uuid organization and an int8 seat count in the claim object `t`). A refined claim (the subject's pattern) is
 * PostgreSQL's to judge after admission, so the host decoder admits it; the model marks it and the suite compares the
 * decoded facts, which are the same whether or not PostgreSQL will later refuse the pattern.
 *
 * The oracle is a second implementation, the model's host decoder. Features: every placement, value kind and verdict
 * the draw's modes reach (see `situations`).
 *
 * Beside it, the payload's top-level `exp` is the Db's expiry for every role, one that declares no token context too
 * (docs/access.md "Permissions"), over every way a payload states it: the specification restated.
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import {
	array,
	boolean,
	codePoint,
	element,
	finite,
	type Gen,
	int,
	map,
	oneOf,
	string,
	subset
} from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec, Result } from "effect"
import {
	attestedFacts,
	type Claims,
	claimsOf,
	noFacts,
	type TypedContext,
	tokenFacts
} from "#adapter/db/claims.ts"
import { ClaimRefused, ExpiryRefused, PayloadRefused } from "#adapter/errors/failures.ts"
import { docsBase } from "#test/support/worlds/model/bases/docs.ts"
import { claimsText, payloadFacts } from "#test/support/worlds/model/session/claims.ts"
import {
	drawGen,
	effective,
	type Feature,
	memberContexts,
	memberSpec,
	modeGen,
	payloadOf,
	situations
} from "#test/unit/security/claims.fixtures.ts"

/**
 * The host claims decoder decodes a verify's object to exactly the own-property facts the model reads, and refuses
 * exactly when it does.
 *
 * Budget: its suite's count before the conversion (unit/security/claims: 2000 independent cases and 0 steered, Vitest
 * at grizzle 4ca3036a).
 */
export const theHostClaimsDecoderDecodesAVerifysObjectToExactlyTheOwnPropertyFactsTheModelReadsAndRefusesExactlyWhenItDoes =
	property.explore((source) => ({ mode: source.draw(modeGen), raw: source.draw(drawGen) }), {
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Feature>>,
		check:
			(_, c: Case<Feature>) =>
			({ mode, raw }) =>
				Effect.sync(() => {
					const draw = effective(mode, raw)
					c.note(`tenant:${draw.tenantPlacement}`)
					for (const s of [...draw.session, ...draw.tenant]) {
						c.note(`field:${s.placement}`)
						c.note(`value:${s.kind}`)
					}
					const payload = payloadOf(draw)
					const grizzle: Result.Result<Claims, PayloadRefused | ClaimRefused | ExpiryRefused> =
						Result.map(tokenFacts(memberContexts, payload), ({ facts, expiry }) =>
							claimsOf(memberContexts, facts, noFacts, expiry)
						)
					const read = Option.liftThrowable(() => payloadFacts(docsBase, memberSpec, payload))()
					if (Option.isNone(read)) {
						c.note("verdict:read-throws")
						assert.ok(
							Result.isFailure(grizzle) &&
								(grizzle.failure instanceof ClaimRefused ||
									grizzle.failure instanceof PayloadRefused),
							"a payload whose read the model meets throwing is refused as a ClaimRefused, or as a PayloadRefused where its top level throws"
						)
						return
					}
					const model = read.value
					if (model.kind === "refused") {
						c.note("verdict:refused")
						assert.ok(
							Result.isFailure(grizzle),
							"the model refuses the payload, so grizzle refuses it"
						)
						return
					}
					c.note(
						Rec.keys(model.facts).length > 1 ? "verdict:both-contexts" : "verdict:session-only"
					)
					assert.ok(
						Result.isSuccess(grizzle),
						"the model decodes the payload, so grizzle decodes it"
					)
					assert.equal(
						grizzle.success.text,
						claimsText(docsBase.contexts, {}, model.facts),
						"grizzle's claims setting is the model's facts in the setting's order"
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "the worlds model's host decoder of a verified payload (model/session/claims.ts payloadFacts)"
		},
		budget: { floor: 500, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/db/claims.ts",
				original: "\tfor (const key of Rec.keys(value)) {",
				replacement: "\tfor (const key in value) {",
				why: "The decoder reads inherited enumerable members as the payload's own (adapter/db/claims.ts ownMembers walks for...in); the property fails."
			}
		]
	})

/**
 * A server's attested fact whose field its encoder refuses is refused naming that encoder's own fault (adapter/db/
 * claims.ts attestedFacts, AttestationFault `refused`): each of the member role's contexts read as an attested one, its
 * fact holding null or undefined at every field, is refused at its first field with the null ban's word, nullValue, as
 * the encoder answers it, never a refusal that drops what the encoder said (neon-r2 repr-errors#9).
 */
export const anAttestedFactItsEncoderRefusesIsRefusedNamingTheEncodersOwnFault = property.exhaust(
	finite((source) => ({
		context: source.draw(element(nonEmpty(memberContexts, "the member role's contexts"))),
		absent: source.draw(element([null, undefined] as const))
	})),
	{
		needs: {},
		box: "each of the member role's contexts, read as attested, its fact holding null or undefined at every field",
		situations: ["null", "undefined"] satisfies ReadonlyArray<Reached<"null" | "undefined">>,
		check:
			(_, c: Case<"null" | "undefined">) =>
			({ context, absent }) =>
				Effect.sync(() => {
					c.note(absent === null ? "null" : "undefined")
					const attested: TypedContext = { ...context, source: { kind: "attested" } }
					const first = nonEmpty(attested.fields, `the fields of ${attested.name}`)[0]
					const fact = Rec.fromEntries(Arr.map(attested.fields, (f) => [f.name, absent] as const))
					const refused = attestedFacts([attested], { [attested.name]: fact })
					assert.ok(Result.isFailure(refused), "a fact of no values is refused")
					assert.deepEqual(refused.failure.fault, {
						kind: "refused",
						field: first.name,
						fault: "nullValue"
					})
				}),
		oracle: {
			kind: "specification",
			name: "the null ban's fault word (codec/scalar.ts specText), as the attested fact's first field's encoder answers it"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/db/claims.ts",
				original: 'refused(name, { kind: "refused", field: field.name, fault: text.error })',
				replacement: 'refused(name, { kind: "refused", field: field.name, fault: "textType" })',
				why: "An attested fact's refused value names a fault its encoder never said, so a null reads as a value of the wrong type."
			}
		]
	}
)

/**
 * Every attested context a role declares holds the fact its server states (adapter/db/claims.ts attestedFacts,
 * AttestationFault `absent`): over each of the member role's contexts read as attested, and a second one beside it or
 * none, facts that leave one of them out are refused naming the context left out, never read as no fact of it, and
 * facts of both decode (census row 14, neon-r3 pub-db#8).
 */
export const everyAttestedContextARoleDeclaresHoldsTheFactItsServerStates = property.exhaust(
	finite((source) => ({
		context: source.draw(element(nonEmpty(memberContexts, "the member role's contexts"))),
		beside: source.draw(boolean),
		leftOut: source.draw(element(["first", "second", "none"] as const))
	})),
	{
		needs: {},
		box: "each of the member role's contexts read as attested, alone or beside a second, one of them left out or none",
		situations: ["absent refused", "every fact stated"] satisfies ReadonlyArray<
			Reached<"absent refused" | "every fact stated">
		>,
		check:
			(_, c: Case<"absent refused" | "every fact stated">) =>
			({ context, beside, leftOut }) =>
				Effect.sync(() => {
					const first: TypedContext = { ...context, source: { kind: "attested" } }
					const second: TypedContext = { ...first, name: `${first.name}Beside` }
					const declared = beside ? [first, second] : [first]
					const factOf = (ctx: TypedContext) =>
						[
							ctx.name,
							Rec.fromEntries(Arr.map(ctx.fields, (f) => [f.name, f.name] as const))
						] as const
					const omitted =
						leftOut === "first"
							? first.name
							: leftOut === "second" && beside
								? second.name
								: undefined
					const facts = Rec.fromEntries(
						Arr.map(
							Arr.filter(declared, (ctx) => ctx.name !== omitted),
							factOf
						)
					)
					const read = attestedFacts(declared, facts)
					if (omitted === undefined) {
						c.note("every fact stated")
						assert.ok(
							Result.isSuccess(read) || read.failure.fault.kind !== "absent",
							"facts of every declared attested context are no absent one"
						)
						return
					}
					c.note("absent refused")
					assert.ok(Result.isFailure(read), "a declared attested context left out is refused")
					assert.deepEqual(
						[read.failure.context, read.failure.fault],
						[omitted, { kind: "absent" }]
					)
				}),
		oracle: {
			kind: "specification",
			name: "the role's declared attested contexts, each holding the fact its server states"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/db/claims.ts",
				original:
					'\t\tif (Option.isSome(absent)) {\n\t\t\treturn yield* Result.fail(refused(absent.value[0], { kind: "absent" }))\n\t\t}',
				replacement:
					'\t\tif (Option.isSome(absent) && absent.value[0] === "") {\n\t\t\treturn yield* Result.fail(refused(absent.value[0], { kind: "absent" }))\n\t\t}',
				why: "A declared attested context the server leaves out is read as no fact of it, so a Db opens with a context its role reads empty (census row 14)."
			}
		]
	}
)

/** How a verified payload states its top-level `exp`: not at all, as seconds, as a text, as a number that is not
 * finite, through a getter that throws, or not at all, the payload being no object. */
type ExpStated = "absent" | "seconds" | "text" | "nonFinite" | "throws" | "noObject"

/** A payload stating `exp` as `stated` does. */
const expPayload = (stated: ExpStated): unknown => {
	switch (stated) {
		case "absent":
			return { sub: "a" }
		case "seconds":
			return { exp: 1_700_000_000 }
		case "text":
			return { exp: "1700000000" }
		case "nonFinite":
			return { exp: Number.POSITIVE_INFINITY }
		case "throws":
			return Object.defineProperty({}, "exp", {
				enumerable: true,
				get: () => {
					throw new Error("the payload's exp read throws on purpose")
				}
			})
		case "noObject":
			return 42
	}
}

/**
 * Every verified payload's top-level `exp` is its Db's expiry for every role, one that declares no token context too:
 * none where the payload states none, the instant of a number of seconds, ExpiryRefused for any other `exp`, and
 * PayloadRefused for a payload that is no object or whose top level's read throws.
 */
export const everyVerifiedPayloadsTopLevelExpIsItsDbsExpiryForARoleThatDeclaresNoTokenContextToo =
	property.exhaust(
		finite((source) =>
			source.draw(
				element(["absent", "seconds", "text", "nonFinite", "throws", "noObject"] as const)
			)
		),
		{
			needs: {},
			box: "each way a verified payload states its top-level exp, read for a role that declares no token context",
			situations: [
				"absent",
				"seconds",
				"text",
				"nonFinite",
				"throws",
				"noObject"
			] satisfies ReadonlyArray<Reached<ExpStated>>,
			check: (_, c: Case<ExpStated>) => (stated) =>
				Effect.sync(() => {
					c.note(stated)
					const read = tokenFacts([], expPayload(stated))
					switch (stated) {
						case "absent":
							assert.ok(Result.isSuccess(read), "a payload that states no exp opens")
							assert.deepEqual(read.success.expiry, { kind: "never" })
							return
						case "noObject":
						case "throws":
							assert.ok(Result.isFailure(read), `a payload whose exp is ${stated} is refused`)
							assert.equal(read.failure._tag, "PayloadRefused")
							return
						case "seconds":
							assert.ok(Result.isSuccess(read), "a payload of a NumericDate exp opens")
							assert.deepEqual(read.success.expiry, {
								kind: "at",
								epochMillis: 1_700_000_000_000
							})
							return
						case "text":
						case "nonFinite":
							assert.ok(Result.isFailure(read), `a payload whose exp is ${stated} is refused`)
							assert.equal(read.failure._tag, "ExpiryRefused")
							return
					}
				}),
			oracle: {
				kind: "specification",
				name: "docs/access.md \"Permissions\": every verified payload's top-level exp is the Db's expiry, for every role"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/db/claims.ts",
					original: "\t\tconst expiry = yield* expiryOf(top)\n",
					replacement: '\t\tconst expiry: Expiry = { kind: "never" }\n',
					why: "A payload's exp is read for no role, so a role that declares no token context opens whatever its exp, against the docs."
				}
			]
		}
	)

/** What a payload's refusal draws: a payload that is no object under some of the member role's token contexts, or an exp. */
type Refusal =
	| {
			readonly kind: "payload"
			readonly contexts: ReadonlyArray<(typeof memberContexts)[number]>
			readonly payload: unknown
	  }
	| { readonly kind: "exp"; readonly exp: number }

/** A value a verify may return that is no object: a number, a text, a list, a boolean, null or undefined. */
const notAnObjectGen: Gen<unknown> = oneOf<unknown>([
	int(-1000, 1000),
	string(codePoint(0x61, 0x7a), { min: 0, max: 3 }),
	array(int(0, 9), { min: 0, max: 2 }),
	boolean,
	map(boolean, (isNull) => (isNull ? null : undefined))
])

const refusalGen: Gen<Refusal> = oneOf<Refusal>([
	(source) => ({
		kind: "payload",
		contexts: source.draw(subset(memberContexts, { min: 0, max: memberContexts.length })),
		payload: source.draw(notAnObjectGen)
	}),
	map(int(1, 999), (k): Refusal => ({ kind: "exp", exp: Number.MAX_VALUE / k }))
])

type RefusalFeature =
	| "payload:under no token context"
	| "payload:under nested claim contexts only"
	| "payload:under a top-level context"
	| "exp:past what milliseconds hold"

/**
 * A verified payload that is no object is refused as PayloadRefused, whatever token contexts the role reads, a role
 * reading none or only nested claim objects among them; and an `exp` that is a finite number of seconds whose
 * milliseconds are no finite number is ExpiryRefused, never an expiry at an infinite instant.
 *
 * Oracle: RFC 7519's claims set, a JSON object whose NumericDate `exp` the Db ends at (adapter/db/claims.ts Expiry),
 * restated as the verdict each draw must meet.
 */
export const aPayloadThatIsNoObjectAndAnExpPastMillisecondsAreRefusedWhateverContextsTheRoleReads =
	property.explore(refusalGen, {
		needs: {},
		situations: [
			"payload:under no token context",
			"payload:under nested claim contexts only",
			"payload:under a top-level context",
			"exp:past what milliseconds hold"
		] satisfies ReadonlyArray<Reached<RefusalFeature>>,
		check: (_, c: Case<RefusalFeature>) => (refusal) =>
			Effect.sync(() => {
				switch (refusal.kind) {
					case "payload": {
						const topLevel = Arr.some(
							refusal.contexts,
							(context) => context.source.kind === "token" && context.source.at.kind === "topLevel"
						)
						c.note(
							refusal.contexts.length === 0
								? "payload:under no token context"
								: topLevel
									? "payload:under a top-level context"
									: "payload:under nested claim contexts only"
						)
						const read = tokenFacts(refusal.contexts, refusal.payload)
						assert.ok(
							Result.isFailure(read) && read.failure instanceof PayloadRefused,
							"a payload that is no object is refused as PayloadRefused"
						)
						return
					}
					case "exp": {
						c.note("exp:past what milliseconds hold")
						const read = tokenFacts([], { exp: refusal.exp })
						assert.ok(
							Result.isFailure(read) && read.failure instanceof ExpiryRefused,
							"an exp whose milliseconds are no finite number is refused as ExpiryRefused"
						)
						return
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "RFC 7519's claims set, a JSON object, and a NumericDate exp a Db's expiry holds in finite milliseconds"
		},
		budget: { floor: 200, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/db/claims.ts",
				original:
					"\t\tPredicate.isObject(payload) ? Result.succeed(ownMembers(payload)) : Result.fail(payloadRefused)",
				replacement:
					"\t\tPredicate.isObject(payload) ? Result.succeed(ownMembers(payload)) : Result.succeed(new Map())",
				why: "A payload that is no object reads as one with no members, so a role reading no top-level context opens with no facts and no expiry."
			},
			{
				file: "packages/grizzle/src/adapter/db/claims.ts",
				original: "\treturn Number.isFinite(epochMillis)",
				replacement: "\treturn Number.isFinite(exp)",
				why: "An exp past what milliseconds hold is admitted as an expiry at an infinite instant."
			}
		]
	})
