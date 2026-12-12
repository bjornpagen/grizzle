import { isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Predicate from "effect/Predicate"
import * as Rec from "effect/Record"
import * as Result from "effect/Result"
import * as Str from "effect/String"
import { readHost } from "#adapter/engine.ts"
import {
	AttestationRefused,
	ClaimRefused,
	ExpiryRefused,
	PayloadRefused
} from "#adapter/errors/failures.ts"
import type { EnteredClaims } from "#adapter/wire/batch.ts"
import type {
	ClaimLocation,
	Codebook,
	ContextDesc,
	ContextFactSource,
	FieldDesc,
	ScalarType
} from "#compiler/plan/common.ts"
import type { ScalarCodec } from "#compiler/plan/read.ts"
import {
	claimSetting,
	defect,
	defined,
	jsonText,
	scalarCodec,
	textArrayParam
} from "#compiler/plan/runtime.ts"

/**
 * A Db's claims: the facts of the contexts its role declares, decoded once per Db.open, each from its context's source
 * (ContextFactSource): a token's context from the payload the layer's verify returned, an attested context from the
 * facts its server attests (attestedFacts), never one from the other's; and the text of the `grizzle.claims` setting
 * each of the Db's transactions sets (wire/batch.ts Prologue), which holds both kinds of fact alike.
 *
 * The setting is a JSON object with one member per context that has a fact, `{ "<Context>": { "<field>": "<text>" } }`,
 * never the token and nothing else of the payload. Each value is the field's text form (codec/scalar.ts), a JSON string
 * the context source reads by the field's type, so a bigint claim keeps every digit and every value reaches its type's
 * input function exactly. Keys are in code-unit order (Order.String), so one payload gives one text. Each member holds
 * exactly its context's fields and no key repeats, the one shape PostgreSQL's context source admits (sql/print.ts
 * contextClaims), so a Db's setting is never refused there.
 *
 * A verified payload is a JWT's claims set, a JSON object: one that is no object, a list among them, or whose top
 * level's reading throws, is PayloadRefused, whatever contexts the role reads, so no payload a verify returns stands
 * for a Db with no facts and no expiry. A context reads its fields from the payload's own top level, or from the nested
 * claim object its `claim` names. An absent claim object is no fact, and its context has no member. A claim object that
 * is present but no object, a field missing from it, or a value its field's encoder refuses is refused as
 * ClaimRefused, which quotes no claim value. Reading the payload runs the verifier's value, and each object of it is
 * read once (PayloadRead): its top level before any context decodes, and each claim object when the first context
 * naming it reads it, every context that names it then reading the same members; a claim object's read that throws
 * refuses the context that made it the same way. A Db
 * opened without a token, its role reading no token's context, has no facts of its token's contexts, and a role that
 * declares no attested context none of them: a Db with neither has the setting `{}`.
 *
 * Claims are JSON, which has no bigint, and an instant is a bigint domain (a token's `exp` and `iat` among them), so
 * an integer claim is read as JSON states integers. An int8 claim, and a numeric(p, 0) one, whose host value is a
 * bigint, is a JSON number that is a safe integer, or a string of decimal digits with an optional leading minus, read
 * as a bigint; an int2 or int4 claim is a safe-integer number.
 * The field's encoder then bounds it to its type's range. A number past the safe integers lost its digits in the JSON
 * parse, so it is handed to the encoder as the number it is, which an int8 encoder refuses (integerType), never rounded,
 * as an int2 or int4 encoder refuses a fraction and a number spelled as a string. A
 * closed id's claim is its handle, a JSON string, which the field's codec writes as the handle's code under the
 * installation's codes, so a claim of a handle the roster does not hold live is refused like any value its encoder
 * refuses.
 *
 * A field whose type is refined, by a pattern or a domain's predicate, is judged by PostgreSQL, never on the host:
 * every statement that reads the context casts each claim to the type it is judged by, its domain included (sql/print.ts
 * contextClaims), so a value its refinement refuses fails that statement with the domain's error.
 *
 * One decoded claim: its context and field, the field's type, and its text form, the setting's value of it.
 */
export interface ClaimValue {
	readonly context: string
	readonly field: string
	readonly type: ScalarType
	readonly text: string
}

/**
 * When a Db's token stops authorizing it, which ends each of its live reads (live/subscriptions.ts): `never`, for a Db
 * opened without a token or whose verified payload states no `exp`; or `at` the instant its `exp` states, a NumericDate
 * (seconds since the epoch, RFC 7519), in milliseconds since the epoch, always a finite number. The payload's `exp` is
 * read once, with its top level, and an `exp` whose milliseconds are no finite number (one that is no number, or a
 * number of seconds past what milliseconds hold) is ExpiryRefused: no timer of grizzle's own ends a live read.
 */
export type Expiry =
	| { readonly kind: "never" }
	| { readonly kind: "at"; readonly epochMillis: number }

/** The expiry of a Db whose token states none, or that has no token. */
const neverExpires: Expiry = Object.freeze({ kind: "never" })

/**
 * A Db's claims: the setting's text, the contexts that hold a fact, by name, every claim of those facts, in the
 * setting's order, the claims its transactions enter for its own statements (EnteredClaims), and the token's expiry.
 */
export interface Claims {
	readonly text: string
	readonly present: ReadonlySet<string>
	readonly values: ReadonlyArray<ClaimValue>
	readonly entered: EnteredClaims
	readonly expiry: Expiry
}

/**
 * One context: its name, its source (a token's, with the claim object its facts are read from, none for the payload's
 * top level, or attested), and its fields in code-unit order, each typed, with its codec under the installation's
 * codes: what its facts are decoded through.
 */
export interface TypedContext {
	readonly name: string
	readonly source: ContextFactSource
	readonly fields: ReadonlyArray<{
		readonly name: string
		readonly type: ScalarType
		readonly codec: ScalarCodec
	}>
}

/** Whether `text` is decimal digits with an optional leading minus: what BigInt reads as exactly that integer. */
const isDecimalInteger = (text: string): boolean => {
	const digits = Str.startsWith("-")(text) ? Str.slice(1)(text) : text
	return digits.length > 0 && isAsciiDigits(digits, 0, digits.length)
}

/**
 * A claim's host value for its field's codec (see the header), by the carrier of its host values, the codec spec's: an
 * integer JSON states exactly, a safe-integer number or a decimal string, as a bigint for an int8 or numeric(p, 0)
 * field; any other value as given, for the encoder to admit or refuse with its fault, a number past the safe integers
 * among them, which an int8 encoder refuses as no bigint.
 */
const claimHost = (codec: ScalarCodec, value: unknown): unknown => {
	switch (codec.spec.carrier) {
		case "int8":
		case "exactInteger":
			return (typeof value === "number" && Number.isSafeInteger(value)) ||
				(typeof value === "string" && isDecimalInteger(value))
				? BigInt(value)
				: value
		case "int2":
		case "int4":
		case "numeric":
		case "float4":
		case "float8":
		case "money":
		case "bool":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "text":
		case "code":
		case "range4":
		case "range8":
		case "rangeDate":
		case "vector":
		case "exactMoney":
			return value
		case "bits":
		case "bytes":
		case "sha256":
		case "enUsAl2Key":
		case "tsvector":
		case "variant":
			defect(
				`a context's field is no ${codec.spec.carrier} field: a context admits none (ir/desc.ts contextFieldAdmits)`
			)
	}
}

/** An object's own enumerable members, each read once: a data property's value, or what its getter returns called once. */
const ownMembers = (value: Readonly<Record<string, unknown>>): ReadonlyMap<string, unknown> => {
	const own = new Map<string, unknown>()
	for (const key of Rec.keys(value)) {
		own.set(key, value[key])
	}
	return own
}

/** The refusal of a context whose claim object is no object, or whose reading throws. */
const notAnObject = (context: string): ClaimRefused =>
	new ClaimRefused({ context, fault: { kind: "notAnObject" } })

/** The refusal of a payload that is no object, or whose top level's reading throws. */
const payloadRefused = new PayloadRefused()

/**
 * The payload's top level, read once (ownMembers): its own enumerable members, so a key named like a prototype member
 * (`constructor`, `__proto__`) is a member like any other, or absent, never the prototype's; PayloadRefused for a
 * payload that is no object or a list, or whose reading throws.
 */
const topLevel = (payload: unknown): Result.Result<ReadonlyMap<string, unknown>, PayloadRefused> =>
	readHost(payloadRefused, () =>
		Predicate.isObject(payload) ? Result.succeed(ownMembers(payload)) : Result.fail(payloadRefused)
	)

/**
 * The payload as its contexts read it, each object of it read once: its top level (topLevel), and each claim object a
 * context names, read when the first context in order reads it and then shared by every context that names it.
 */
interface PayloadRead {
	readonly top: ReadonlyMap<string, unknown>
	readonly claims: Map<string, ClaimObject>
}

/** A claim object as the payload holds it: present, its own enumerable members, or absent, which is no fact. */
type ClaimObject =
	| { readonly kind: "present"; readonly members: ReadonlyMap<string, unknown> }
	| { readonly kind: "absent" }

const absentClaim: ClaimObject = { kind: "absent" }

/** A token context as its facts are read: its name, where its fields are read (ClaimLocation), and its fields. */
interface TokenContext {
	readonly name: string
	readonly at: ClaimLocation
	readonly fields: TypedContext["fields"]
}

/**
 * The members a context reads, from the payload as read (PayloadRead), where its location says (ClaimLocation): its
 * top level, or the claim object it names (nestedClaim).
 */
const claimObject = (
	context: TokenContext,
	payload: PayloadRead
): Result.Result<ClaimObject, ClaimRefused> => {
	switch (context.at.kind) {
		case "topLevel":
			return Result.succeed({ kind: "present", members: payload.top })
		case "claimObject":
			return nestedClaim(context.name, context.at.claim, payload)
	}
}

/**
 * The claim object `claim` names, for the context `context`, read once into its own enumerable members and shared by
 * every context that names it, or absent where the payload holds none. A claim object that is no object, a list among
 * them, or whose inspection or reading throws, refuses the context.
 */
const nestedClaim = (
	context: string,
	claim: string,
	payload: PayloadRead
): Result.Result<ClaimObject, ClaimRefused> => {
	const known = payload.claims.get(claim)
	if (known !== undefined) {
		return Result.succeed(known)
	}
	const found = payload.top.get(claim)
	if (found === undefined) {
		payload.claims.set(claim, absentClaim)
		return Result.succeed(absentClaim)
	}
	return Result.map(
		readHost(notAnObject(context), () =>
			Predicate.isObject(found)
				? Result.succeed(ownMembers(found))
				: Result.fail(notAnObject(context))
		),
		(members) => {
			const read: ClaimObject = { kind: "present", members }
			payload.claims.set(claim, read)
			return read
		}
	)
}

/**
 * One context's fact as the setting's member: each field with its type and its text form, in the context's field
 * order; undefined for no fact.
 */
type Fact = ReadonlyArray<{
	readonly field: string
	readonly type: ScalarType
	readonly text: string
}>

const contextFact = (
	context: TokenContext,
	payload: PayloadRead
): Result.Result<Fact | undefined, ClaimRefused> =>
	Result.flatMap(claimObject(context, payload), (read) => {
		if (read.kind === "absent") {
			return Result.succeed(undefined)
		}
		const object = read.members
		const fact: Array<{
			readonly field: string
			readonly type: ScalarType
			readonly text: string
		}> = []
		for (const field of context.fields) {
			if (!object.has(field.name)) {
				return Result.fail(
					new ClaimRefused({
						context: context.name,
						fault: { kind: "missing", field: field.name }
					})
				)
			}
			const text = field.codec.encode(claimHost(field.codec, object.get(field.name)))
			if (!text.ok) {
				return Result.fail(
					new ClaimRefused({
						context: context.name,
						fault: { kind: "refused", field: field.name, fault: text.error }
					})
				)
			}
			fact.push({ field: field.name, type: field.type, text: text.value })
		}
		return Result.succeed(fact)
	})

/** A JSON object of string members, in the order given. */
const objectText = (members: ReadonlyArray<readonly [string, string]>): string =>
	`{${Arr.join(
		Arr.map(members, ([key, json]) => `${jsonText(key)}:${json}`),
		","
	)}}`

/**
 * The expiry the payload's top level states (Expiry): none for a payload that holds no `exp`, the instant of an `exp`
 * that is a number whose milliseconds are finite, and ExpiryRefused for any other `exp`.
 */
const expiryOf = (top: ReadonlyMap<string, unknown>): Result.Result<Expiry, ExpiryRefused> => {
	const exp = top.get("exp")
	if (exp === undefined) {
		return Result.succeed(neverExpires)
	}
	if (typeof exp !== "number") {
		return Result.fail(new ExpiryRefused())
	}
	const epochMillis = exp * 1000
	return Number.isFinite(epochMillis)
		? Result.succeed({ kind: "at", epochMillis })
		: Result.fail(new ExpiryRefused())
}

/** The facts a source gives a Db, each context's member of the setting in its fact's order of fields, and each claim. */
export interface SourceFacts {
	readonly members: ReadonlyArray<readonly [string, ReadonlyArray<ClaimValue>]>
}

/** No facts: a Db opened without a token, or whose server attests none. */
export const noFacts: SourceFacts = Object.freeze({ members: [] })

/** The token contexts among a role's, each with where its facts are read (TokenContext). */
const tokenContexts = (contexts: ReadonlyArray<TypedContext>): ReadonlyArray<TokenContext> =>
	Arr.flatMap(contexts, (context): ReadonlyArray<TokenContext> => {
		switch (context.source.kind) {
			case "token":
				return [{ name: context.name, at: context.source.at, fields: context.fields }]
			case "attested":
				return []
		}
	})

/**
 * The facts `payload` holds of the token contexts among `contexts`, and its expiry (see the header). Its top level is
 * read once, before any context decodes (topLevel). An attested context reads nothing of the payload.
 */
export const tokenFacts = (
	contexts: ReadonlyArray<TypedContext>,
	payload: unknown
): Result.Result<
	{ readonly facts: SourceFacts; readonly expiry: Expiry },
	PayloadRefused | ClaimRefused | ExpiryRefused
> => {
	const sorted = Arr.sort(
		tokenContexts(contexts),
		Order.mapInput(Order.String, (c: TokenContext) => c.name)
	)
	return Result.gen(function* () {
		const top = yield* topLevel(payload)
		const read: PayloadRead = { top, claims: new Map() }
		const members: Array<readonly [string, ReadonlyArray<ClaimValue>]> = []
		for (const context of sorted) {
			const fact = yield* contextFact(context, read)
			if (fact !== undefined) {
				members.push([
					context.name,
					Arr.map(fact, ({ field, type, text }) => ({ context: context.name, field, type, text }))
				])
			}
		}
		const expiry = yield* expiryOf(top)
		return { facts: { members }, expiry }
	})
}

/**
 * The facts a server attests for a Db (Db.open's `attested`, an HTTP handler's `attest`), decoded through the attested
 * contexts among `contexts`: `attested` is a record holding one member for each of them, a fact of exactly its
 * context's fields, each a host value its field's codec admits, and no other. A context it leaves out (`absent`), a
 * member naming any other context, a token's among them, or a fact of other fields, is AttestationRefused: a token's
 * context is read from the token alone, so no attested value stands for one, and every attested context a role
 * declares holds the fact its server states.
 */
export const attestedFacts = (
	contexts: ReadonlyArray<TypedContext>,
	attested: Readonly<Record<string, unknown>>
): Result.Result<SourceFacts, AttestationRefused> => {
	const byName = new Map(
		Arr.flatMap(contexts, (c) => (c.source.kind === "attested" ? [[c.name, c] as const] : []))
	)
	const refused = (context: string, fault: AttestationRefused["fault"]): AttestationRefused =>
		new AttestationRefused({ context, fault })
	return Result.gen(function* () {
		const members: Array<readonly [string, ReadonlyArray<ClaimValue>]> = []
		const undeclared = Arr.findFirst(Rec.keys(attested), (name) => !byName.has(name))
		if (Option.isSome(undeclared)) {
			return yield* Result.fail(refused(undeclared.value, { kind: "undeclared" }))
		}
		const declared = Arr.sort(
			Arr.fromIterable(byName),
			Order.mapInput(Order.String, ([n]: readonly [string, TypedContext]) => n)
		)
		const absent = Arr.findFirst(declared, ([name]) => !Rec.has(attested, name))
		if (Option.isSome(absent)) {
			return yield* Result.fail(refused(absent.value[0], { kind: "absent" }))
		}
		for (const [name, context] of declared) {
			const fact = attested[name]
			if (!Predicate.isObject(fact)) {
				return yield* Result.fail(refused(name, { kind: "notAnObject" }))
			}
			const own = ownMembers(fact)
			const unknownField = Arr.findFirst(
				Arr.fromIterable(own.keys()),
				(key) => !Arr.some(context.fields, (f) => f.name === key)
			)
			if (Option.isSome(unknownField)) {
				return yield* Result.fail(
					refused(name, { kind: "unknownField", field: unknownField.value })
				)
			}
			const values: Array<ClaimValue> = []
			for (const field of context.fields) {
				if (!own.has(field.name)) {
					return yield* Result.fail(refused(name, { kind: "missing", field: field.name }))
				}
				const text = field.codec.encode(own.get(field.name))
				if (!text.ok) {
					return yield* Result.fail(
						refused(name, { kind: "refused", field: field.name, fault: text.error })
					)
				}
				values.push({ context: name, field: field.name, type: field.type, text: text.value })
			}
			members.push([name, values])
		}
		return { members }
	})
}

/**
 * A Db's claims from its token's facts and its server's attested facts, which name no context twice, since each
 * context is of one source: the setting's members in code-unit order of their contexts' names, so one set of facts
 * gives one text, and the token's expiry.
 */
export const claimsOf = (
	contexts: ReadonlyArray<TypedContext>,
	token: SourceFacts,
	attested: SourceFacts,
	expiry: Expiry
): Claims => {
	const members = Arr.sort(
		[...token.members, ...attested.members],
		Order.mapInput(Order.String, ([name]: readonly [string, unknown]) => name)
	)
	const facts = new Map(
		Arr.map(
			members,
			([name, values]) =>
				[name, new Map(Arr.map(values, ({ field, text }) => [field, text] as const))] as const
		)
	)
	const fields = Arr.flatMap(contexts, (context) =>
		Arr.map(context.fields, (field) => ({
			setting: claimSetting(context.name, field.name),
			claims: Option.match(Option.fromUndefinedOr(facts.get(context.name)), {
				onNone: () => [],
				onSome: (fact) => [defined(fact.get(field.name), "a fact holds every field of its context")]
			})
		}))
	)
	return {
		text: objectText(
			Arr.map(
				members,
				([name, values]) =>
					[
						name,
						objectText(Arr.map(values, ({ field, text }) => [field, jsonText(text)] as const))
					] as const
			)
		),
		present: new Set(Arr.map(members, ([name]) => name)),
		values: Arr.flatMap(members, ([, values]) => values),
		entered: {
			settings: textArrayParam(Arr.map(fields, (f) => f.setting)),
			arrays: textArrayParam(Arr.map(fields, (f) => textArrayParam(f.claims)))
		},
		expiry
	}
}

/** The expiry of a Db whose token states none, or that has no token. */
export const noExpiry: Expiry = neverExpires

/** The typed fields of a context, by `typeOf`, in code-unit order, each with its codec under the codes `codes`. */
export const typedContext = (
	desc: ContextDesc,
	typeOf: (field: FieldDesc) => ScalarType,
	codes: Codebook
): TypedContext =>
	contextOver(
		desc,
		Arr.map(Rec.toEntries(desc.fields), ([name, field]) => ({ name, type: typeOf(field) })),
		codes
	)

/**
 * A context over its typed fields `fields`, put in code-unit order, each with its codec under the codes `codes`: what
 * the compile types against the base, and a served file holds typed.
 */
export const contextOver = (
	context: Pick<TypedContext, "name" | "source">,
	fields: ReadonlyArray<{ readonly name: string; readonly type: ScalarType }>,
	codes: Codebook
): TypedContext => ({
	name: context.name,
	source: context.source,
	fields: Arr.map(
		Arr.sort(
			fields,
			Order.mapInput(Order.String, (field: { readonly name: string }) => field.name)
		),
		({ name, type }) => ({ name, type, codec: scalarCodec(type, codes) })
	)
})
