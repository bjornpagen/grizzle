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
import { element, finite } from "@bjornpagen/testing/gen"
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
import { ClaimRefused, type ExpiryRefused } from "#adapter/errors/failures.ts"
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
					const grizzle: Result.Result<Claims, ClaimRefused | ExpiryRefused> = Result.map(
						tokenFacts(memberContexts, payload),
						({ facts, expiry }) => claimsOf(facts, noFacts, expiry)
					)
					const read = Option.liftThrowable(() => payloadFacts(docsBase, memberSpec, payload))()
					if (Option.isNone(read)) {
						c.note("verdict:read-throws")
						assert.ok(
							Result.isFailure(grizzle) && grizzle.failure instanceof ClaimRefused,
							"a payload whose read the model meets throwing is refused as a ClaimRefused"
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
					const refused = attestedFacts([attested], Option.some({ [attested.name]: fact }))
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

/** Every verified payload's top-level `exp` is its Db's expiry for every role, one that declares no token context too: none where the payload states none or is no object, the instant of a number of seconds, and ExpiryRefused for any other `exp` or a top level whose read throws. */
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
						case "noObject":
							assert.ok(Result.isSuccess(read), `a payload whose exp is ${stated} opens`)
							assert.deepEqual(read.success.expiry, { kind: "never" })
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
						case "throws":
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
