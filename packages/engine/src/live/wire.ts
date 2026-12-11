import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { base64Bytes } from "@bjornpagen/grizzle-text/base64"
import { RegexBuilder, type RegexNode } from "@bjornpagen/grizzle-text/regex/ir"
import { literal } from "@bjornpagen/grizzle-text/regex/words"
/**
 * The JSON wire's spelling of every scalar grizzle serves, as one table over the carriers (`carrierWire`): for each, the
 * JSON Schema of its spellings, its `encode` (a host value of its type to JSON), its `parse` (the server's exact parse
 * of a caller's JSON to the declared host type), its `decode` (the client's trusting conversion of the server's own
 * JSON back to the host value) and its `given` (the client's reading of its caller's value as the host value it is,
 * which its encode then writes). The five are one row, so a spelling, its schema and its readers cannot disagree.
 *
 * A JSON number is a value, and a JSON string a spelling: an integer of the int2 and int4 carriers and a float travel as
 * numbers, read by value; every other value as a string or a structure, read by the wire's grammar of it, whose every
 * spelling names one value, but an inet's and a cidr's, which arrive as any text PostgreSQL reads as the value and
 * leave as the one text inet_out and cidr_out print. `parse` refuses exactly what has no exact value of the declared type (a malformed uuid, an
 * unknown handle, 1.005 at scale 2, a float4 no binary32 number is), and nothing the schema's laws decide: those are
 * PostgreSQL's, a range's order and width and a vector's norm among them, and the schema names each such law of a type
 * among its gaps (`schemaGaps`), so no schema admits a value silently.
 *
 * The module is runtime-free and browser-safe: it imports the value core and core leaves alone.
 */
import { isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import { isCanonicalNatural } from "#compiler/core/canonical.ts"
import {
	floatSpecialNameOf,
	floatSpecialNames,
	floatSpecials,
	isFloatSpecialName,
	type Json
} from "#compiler/core/canonical.ts"
import { sha256Octets } from "#compiler/core/digest.ts"
import { int2Max, int2Min, int4Max, int4Min, int8Max, int8Min } from "#compiler/core/integers.ts"
import { isList, isPlainRecord } from "#compiler/core/record.ts"
import { validateText } from "#compiler/core/text.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { belowPowerOfTen, uuidGroups } from "#compiler/ir/carriers.ts"
import { type CalendarDate, convertDate, dayNumber, toCalendarDate } from "#compiler/ir/date.ts"
import type { Carrier } from "#compiler/ir/scalar.ts"
import {
	admittedTexts,
	amounts,
	base64Texts,
	calendarDates,
	decimals,
	integers,
	integersBelow,
	patternOf,
	uuidSpelling
} from "#compiler/live/pattern.ts"
import { moneyFractionDigits } from "#compiler/scalar/values/decimal.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { byteaMaxLength } from "#compiler/scalar/values/fault.ts"
import { binary32Max } from "#compiler/scalar/values/float.ts"
import type { VariantValue } from "#compiler/scalar/values/identity.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import {
	admitCidr,
	admitInet,
	type Cidr,
	convertCidr,
	convertInet,
	type Inet,
	isCidrText,
	isInetText
} from "#compiler/scalar/values/net.ts"
import { isRangeOf, type RangeValue } from "#compiler/scalar/values/range.ts"
import { toUuid } from "#compiler/scalar/values/uuid.ts"
import { isVector, Vector } from "#compiler/scalar/values/vector.ts"

/** A JSON value on the wire: what JSON.parse yields of a caller's body and what the server's frames write. */
export type WireJson =
	| null
	| boolean
	| number
	| string
	| ReadonlyArray<WireJson>
	| { readonly [member: string]: WireJson }

/** A JSON Schema object, as the document writes it (core/canonical.ts Json: no null). */
export type WireSchema = { readonly [keyword: string]: Json }

/**
 * What a JSON Schema does not state, each named where a schema lists it, under `x-grizzle-gaps`, with who refuses a
 * value its schema admits:
 *
 * - the exact parse (`parse`, as the host's parseValue): a float4's or a vector component's binary32 exactness, a
 *   range's start before its end, a fixed-width range's width, a vector's norm in the cosine domain, and an inet's or a
 *   cidr's text (`network`), which texts PostgreSQL's inet_in and cidr_in read and a cidr's address clear right of its
 *   mask, which no pattern here restates, each refused as the WireFaultKind of its name before any SQL;
 * - PostgreSQL, a refusal grizzle classifies by the law it names: a domain's predicate, a text's byte bound, and a
 *   text pattern no ECMA-262 regex states;
 * - nothing, for what a refusal reports: the members of each law it names (types/changeset Law, whose union of kinds no
 *   schema here restates), and which key of its relation a witness's values are.
 */
export const schemaGaps = [
	"binary32",
	"domain",
	"lawShape",
	"network",
	"octets",
	"pattern",
	"rangeOrder",
	"rangeWidth",
	"vectorNorm",
	"witnessKey"
] as const

/** A law a JSON Schema does not state (schemaGaps). */
export type SchemaGap = (typeof schemaGaps)[number]

/** The extension keyword a schema lists its type's gaps under. */
export const gapsKeyword = "x-grizzle-gaps"

/**
 * The extension keyword a schema of a consumer's declared domain's values names its domains under, as its wire spec
 * does (WireDomain): their identities (DomainIdentity), the declared domain's first, then each of the consumer's
 * domains it is over in turn. A schema of a carrier's values holds none.
 */
export const domainsKeyword = "x-grizzle-domains"

/**
 * Why `parse` refused a caller's JSON: no JSON of the spelling's kind; a malformed spelling; a value outside the type's
 * range; a decimal past the type's scale; a number no binary32 is; an unknown handle; a set's member twice; a vector of
 * another dimension count, or whose norm lies outside the cosine domain; a range whose start is not before its end, or
 * of another width than its type fixes; a text PostgreSQL's text cannot hold; members other than a record's own. A
 * fault a schema cannot state is named as its gap is (schemaGaps), so a schema-valid value the parse refuses names one
 * of its schema's gaps.
 */
export const wireFaults = [
	"binary32",
	"dimensions",
	"handle",
	"json",
	"members",
	"network",
	"range",
	"repeated",
	"scale",
	"rangeOrder",
	"rangeWidth",
	"spelling",
	"text",
	"vectorNorm"
] as const

/** Why `parse` refused (wireFaults). */
export type WireFaultKind = (typeof wireFaults)[number]

/**
 * A decimal type's bound as the wire reads it: numeric(p, s), whose values may also be NaN, or a computed numeric's
 * proved bound, finite.
 */
type WireNumeric =
	| { readonly kind: "typmod"; readonly precision: number; readonly scale: number }
	| { readonly kind: "bound"; readonly digits: number; readonly scale: number }

/** A range's width as the wire states it: any, or fixed, its units' decimal spelling. */
export type WireWidth =
	| { readonly kind: "free" }
	| { readonly kind: "fixed"; readonly units: string }

/**
 * What a range's spelling reads beside its carrier: its width, and its endpoint's spec, its endpoint carrier's or a
 * consumer's declared domain's over it (WireDomain), which names the endpoint's domains in its schema.
 */
type WireRange = { readonly width: WireWidth; readonly endpoint: WireScalar }

/** What each carrier's spelling reads beside its carrier, as data: the bounds and names its values are spelled by. */
interface WireExtras {
	readonly int2: unknown
	readonly int4: unknown
	readonly int8: unknown
	readonly numeric: { readonly numeric: WireNumeric }
	readonly float4: unknown
	readonly float8: unknown
	readonly money: unknown
	readonly bool: unknown
	readonly uuid: unknown
	readonly date: unknown
	readonly inet: unknown
	readonly cidr: unknown
	readonly text: unknown
	readonly bytes: unknown
	readonly sha256: unknown
	readonly code: { readonly handles: ReadonlyArray<string> }
	readonly bits: { readonly handles: ReadonlyArray<string> }
	readonly range4: WireRange
	readonly range8: WireRange
	readonly rangeDate: WireRange
	readonly vector: { readonly dimensions: number }
	readonly tsvector: unknown
	readonly exactInteger: { readonly digits: number }
	readonly exactMoney: { readonly digits: number }
	readonly variant: { readonly arms: ReadonlyArray<WireArm> }
}

/** One arm of a variant as the wire spells it: its handle and its fields, each by name with its own spelling. */
type WireArm = {
	readonly handle: string
	readonly fields: ReadonlyArray<{ readonly name: string; readonly spec: WireScalar }>
}

/**
 * One carrier's wire spec: its carrier, and what its spelling reads beside it (a roster's live handles in its order,
 * ir/scalar.ts Roster).
 */
export type WireSpec<C extends Carrier> = { readonly carrier: C } & WireExtras[C]

/** A carrier's wire spec, of any carrier: how its values are spelled, pure JSON data. */
export type WireCarrierSpec = { readonly [C in Carrier]: WireSpec<C> }[Carrier]

/**
 * A declared domain's identity on the wire: `<schema>.<name>`, the installation's root PostgreSQL schema (served/forms.ts
 * ServedFile `schema`) and the domain's declared name, which one domain alone holds in an installation (schema/own.ts
 * DuplicateIdentity), neither holding a `.` (core/identity.ts admitDeclaredName), so two domains a consumer serves
 * never share one. Read from the domain's declaration alone (live/member.ts wireScalarOf), never from its base.
 */
export type DomainIdentity = `${string}.${string}`

/** The identity of the domain declared as `name` in the installation whose root schema is `schema` (DomainIdentity). */
export const domainIdentity = (schema: string, name: string): DomainIdentity => `${schema}.${name}`

/**
 * A value of a consumer's declared domain on the wire: the identities of the domains it is declared through, the
 * declared domain's first, then each it is over in turn down to the last of the consumer's, and the spec of the
 * carrier under them, which its values are spelled, parsed and decoded by. grizzle's own natural and instant name
 * none, their values their base carrier's. Only a schema reads the identities, naming them beside its carrier's
 * (domainsKeyword).
 */
export type WireDomain = {
	readonly carrier: "domain"
	readonly domains: NonEmptyReadonlyArray<DomainIdentity>
	readonly base: WireCarrierSpec
}

/**
 * A scalar's wire spec, pure JSON data, which a document carries for its client: its carrier's, or a consumer's
 * declared domain's over it (WireDomain).
 */
export type WireScalar = WireCarrierSpec | WireDomain

/**
 * The host value of each carrier the wire spells: the value a served Db's handle takes and delivers, a bytes value as
 * its bytes.
 */
interface WireHost {
	readonly int2: number
	readonly int4: number
	readonly int8: bigint
	readonly numeric: Numeric
	readonly float4: number
	readonly float8: number
	readonly money: Money
	readonly bool: boolean
	readonly uuid: string
	readonly date: CalendarDate
	readonly inet: Inet
	readonly cidr: Cidr
	readonly text: string
	readonly bytes: Uint8Array<ArrayBuffer>
	readonly sha256: Uint8Array
	readonly code: string
	readonly bits: ReadonlySet<string>
	readonly range4: RangeValue<number>
	readonly range8: RangeValue<bigint>
	readonly rangeDate: RangeValue<CalendarDate>
	readonly vector: Vector
	readonly tsvector: string
	readonly exactInteger: bigint
	readonly exactMoney: Money
	readonly variant: VariantValue
}

/**
 * One carrier's row of the table: its schema; its encode, of a host value of its type; its exact parse; its trusting
 * decode; and `given`, the client's reading of a value its caller gives, whose type nothing proved: the host value it
 * is, or the fault it is refused as, never a throw, a value of another host type `json`, a handle no spelling holds
 * `handle` and a variant's members other than its arm's `members`, so its encode reads a host value of its type alone.
 */
interface CarrierWire<C extends Carrier> {
	readonly schema: (spec: WireSpec<C>) => WireSchema
	readonly encode: (value: WireHost[C], spec: WireSpec<C>) => WireJson
	readonly parse: (json: unknown, spec: WireSpec<C>) => Result.Result<WireHost[C], WireFaultKind>
	readonly decode: (json: WireJson, spec: WireSpec<C>) => WireHost[C]
	readonly given: (value: unknown, spec: WireSpec<C>) => Result.Result<WireHost[C], WireFaultKind>
}

/** The table's type: one row per carrier, each over its own spec and host type. */
type CarrierWires = { readonly [C in Carrier]: CarrierWire<C> }

/** The gaps a schema lists (gapsKeyword), which withGaps alone writes: a set, in schemaGaps' order. */
const listedGaps = (schema: WireSchema): ReadonlyArray<SchemaGap> =>
	trusted<ReadonlyArray<SchemaGap>>(schema[gapsKeyword] ?? [])

/**
 * A schema with its type's gaps (schemaGaps): the union of those it lists already (listedGaps) and `gaps`, each once,
 * in schemaGaps' order; none where the schema states the whole type, and the schema itself where `gaps` adds none.
 * Gaps combine, never replace: a schema built over another's, a domain's over its carrier's or a refined text's, keeps
 * the gaps of the schema it is over and adds its own.
 */
export const withGaps = (schema: WireSchema, gaps: ReadonlyArray<SchemaGap>): WireSchema => {
	const listed = listedGaps(schema)
	return gaps.every((gap) => listed.includes(gap))
		? schema
		: {
				...schema,
				[gapsKeyword]: schemaGaps.filter((gap) => listed.includes(gap) || gaps.includes(gap))
			}
}

/** A string of the spellings `language` holds whole. */
const spelled = (language: RegexNode): WireSchema => ({
	type: "string",
	pattern: patternOf(language)
})

/**
 * The schema of bytes on the wire, their base64 text (RFC 4648 §4), of at most `most` bytes: a bytes value's, of any
 * length a bytea holds, and, at least as long as its 32 bytes' text, a digest's.
 */
const bytesSchema = (most: number): WireSchema => ({
	...spelled(base64Texts(most)),
	contentEncoding: "base64"
})

/**
 * The bytes a caller's JSON spells on the wire, its base64 text, of `least` to `most` bytes: a JSON string (json),
 * of base64 (spelling), of so many bytes (range).
 */
const bytesOf = (
	json: unknown,
	least: number,
	most: number
): Result.Result<Uint8Array<ArrayBuffer>, WireFaultKind> => {
	if (typeof json !== "string") {
		return Result.err("json")
	}
	const bytes = base64Bytes(json)
	if (bytes === undefined) {
		return Result.err("spelling")
	}
	return bytes.length < least || bytes.length > most ? Result.err("range") : Result.ok(bytes)
}

/** The greatest magnitude of a binary32 number: a float4's, and a vector component's, JSON number. */
const binary32Greatest = binary32Max

/** A float's schema: a JSON number from `-most` to `most`, or a word naming a float no JSON number holds. */
const floatSchema = (most: number, gaps: ReadonlyArray<SchemaGap>): WireSchema =>
	withGaps(
		{
			anyOf: [
				{ type: "number", minimum: -most, maximum: most },
				{ type: "string", enum: [...floatSpecialNames] }
			]
		},
		gaps
	)

/** A float's JSON: a number JSON holds as itself, NaN, the infinities and -0 by their words (core/canonical.ts). */
const floatJson = (x: number): WireJson => floatSpecialNameOf(x) ?? x

/**
 * A float a caller's JSON spells: a number, which a JSON literal past binary64 parsed to an infinity is not (no float
 * value is that literal's), its zero's sign its own, or a word naming NaN, an infinity or -0.
 */
const floatOf = (json: unknown): Result.Result<number, WireFaultKind> => {
	if (typeof json === "number") {
		return Number.isFinite(json) ? Result.ok(json) : Result.err("range")
	}
	return isFloatSpecialName(json) ? Result.ok(floatSpecials[json]) : Result.err("json")
}

/** A real a caller's JSON spells: a float (floatOf) that is a binary32 number exactly, its own Math.fround. */
const realOf = (json: unknown): Result.Result<number, WireFaultKind> =>
	Result.flatMap(floatOf(json), (x) =>
		Number.isNaN(x) || Math.fround(x) === x ? Result.ok(x) : Result.err("binary32")
	)

/** The trusted JSON of the server's own frames: a string where its spelling is one, a defect elsewhere. */
export const trustedString = (json: WireJson): string => {
	if (typeof json !== "string") {
		defect("a wire value spelled as a JSON string")
	}
	return json
}

/** The trusted JSON of the server's own frames: a number where its spelling is one, a defect elsewhere. */
const trustedNumber = (json: WireJson): number => {
	if (typeof json !== "number") {
		defect("a wire value spelled as a JSON number")
	}
	return json
}

/** The trusted JSON of the server's own frames: an array where its spelling is one, a defect elsewhere. */
export const trustedArray = (json: WireJson): ReadonlyArray<WireJson> => {
	if (!isList(json)) {
		defect("a wire value spelled as a JSON array")
	}
	return json
}

/** A float the server's own JSON spells: a number, or a word naming a float. */
const trustedFloat = (json: WireJson): number =>
	isFloatSpecialName(json) ? floatSpecials[json] : trustedNumber(json)

/** An integer a caller's JSON spells as a number from `min` to `max`, -0 as 0. */
const smallIntegerOf = (
	json: unknown,
	min: number,
	max: number
): Result.Result<number, WireFaultKind> => {
	if (typeof json !== "number") {
		return Result.err("json")
	}
	if (!Number.isInteger(json)) {
		return Result.err("spelling")
	}
	return json < min || json > max ? Result.err("range") : Result.ok(json === 0 ? 0 : json)
}

/** Whether a text is an integer in the wire's grammar: an optional minus sign and digits as JSON writes an integer. */
const isIntegerSpelling = (text: string): boolean =>
	isCanonicalNatural(text, text.startsWith("-") ? 1 : 0)

/** An integer a caller's JSON spells as a string in the wire's integer grammar, from `min` to `max` where bounded. */
const bigIntegerOf = (
	json: unknown,
	inRange: (value: bigint) => boolean
): Result.Result<bigint, WireFaultKind> => {
	if (typeof json !== "string") {
		return Result.err("json")
	}
	if (!isIntegerSpelling(json)) {
		return Result.err("spelling")
	}
	const value = BigInt(json)
	return inRange(value) ? Result.ok(value) : Result.err("range")
}

/**
 * Whether a text is a decimal in the wire's decimal grammar: an optional minus sign, an integer part as JSON writes one,
 * and an optional fraction of at least one digit; no exponent, no plus sign.
 */
const isDecimalSpelling = (text: string): boolean => {
	const point = text.indexOf(".")
	if (point < 0) {
		return isIntegerSpelling(text)
	}
	return (
		isIntegerSpelling(text.slice(0, point)) &&
		point + 1 < text.length &&
		isAsciiDigits(text, point + 1, text.length)
	)
}

/** A finite decimal a caller's JSON spells in the wire's decimal grammar. */
const finiteDecimalOf = (json: unknown): Result.Result<Numeric, WireFaultKind> => {
	if (typeof json !== "string") {
		return Result.err("json")
	}
	if (!isDecimalSpelling(json)) {
		return Result.err("spelling")
	}
	const parsed = Numeric.fromString(json)
	return parsed.ok ? Result.ok(parsed.value) : Result.err("range")
}

/**
 * Whether a finite decimal is one of the decimals below 10^`integerDigits` whose digits past the `scale`th fraction
 * digit are zero: its least scale within `scale` (for a negative scale, a multiple of 10^-scale), and its coefficient
 * below 10^(integerDigits + its least scale). The integer digits are negative for a type below one, numeric(p, s) with s
 * above p or a computed bound below one (ir/scalar.ts NumericBound), and the scale negative for numeric(p, s) with s
 * below 0, both of which PostgreSQL 15 and later declare.
 */
const decimalFits = (
	value: Numeric,
	integerDigits: number,
	scale: number
): Result.Result<Numeric, WireFaultKind> => {
	const parts = value.parts
	if (parts.kind !== "finite") {
		return Result.err("range")
	}
	const exact =
		scale >= 0
			? parts.minScale <= scale
			: parts.minScale === 0 && parts.coefficient % 10n ** BigInt(-scale) === 0n
	if (!exact) {
		return Result.err("scale")
	}
	return belowPowerOfTen(parts.coefficient, integerDigits + parts.minScale)
		? Result.ok(value)
		: Result.err("range")
}

/** The integer digits and scale of a decimal type's values (WireNumeric). */
const numericBounds = (
	numeric: WireNumeric
): { readonly integerDigits: number; readonly scale: number } =>
	numeric.kind === "typmod"
		? { integerDigits: numeric.precision - numeric.scale, scale: numeric.scale }
		: { integerDigits: numeric.digits, scale: numeric.scale }

/** A decimal of a decimal type a caller's JSON spells: NaN where numeric(p, s) holds it, else a finite value it holds. */
const numericOf = (json: unknown, numeric: WireNumeric): Result.Result<Numeric, WireFaultKind> => {
	if (json === "NaN" && numeric.kind === "typmod") {
		return Result.ok(Numeric.nan)
	}
	const { integerDigits, scale } = numericBounds(numeric)
	return Result.flatMap(finiteDecimalOf(json), (value) => decimalFits(value, integerDigits, scale))
}

/**
 * Which amounts of money a field holds: a money field's, within its signed 64-bit count of minor units, or an exact
 * amount's, below 10^`integerDigits`.
 */
type AmountBound =
	| { readonly kind: "money" }
	| { readonly kind: "exact"; readonly integerDigits: number }

/**
 * An amount of money a caller's JSON spells, at most moneyFractionDigits fraction digits, within `bound`: a money
 * field's by Money.fromDecimal, which rounds nothing at that scale, an exact amount's by its integer digits.
 */
const moneyOf = (json: unknown, bound: AmountBound): Result.Result<Money, WireFaultKind> =>
	Result.flatMap(finiteDecimalOf(json), (value) => {
		const parts = value.parts
		if (parts.kind !== "finite") {
			return Result.err("range")
		}
		if (parts.minScale > moneyFractionDigits) {
			return Result.err("scale")
		}
		switch (bound.kind) {
			case "exact":
				return Result.map(decimalFits(value, bound.integerDigits, moneyFractionDigits), (exact) =>
					Money.exact(minorUnitsOf(exact))
				)
			case "money": {
				const made = Money.fromDecimal(value)
				return made.ok ? Result.ok(made.value) : Result.err("range")
			}
		}
	})

/** The minor units of a finite decimal of at most moneyFractionDigits fraction digits. */
const minorUnitsOf = (value: Numeric): bigint => {
	const parts = value.parts
	if (parts.kind !== "finite") {
		defect("a finite amount of money")
	}
	const units = parts.coefficient * 10n ** BigInt(moneyFractionDigits - parts.minScale)
	return parts.negative ? -units : units
}

/** A string of `handles`, as a closed id's spelling: one of its roster's live handles. */
const handleOf = (
	json: unknown,
	handles: ReadonlyArray<string>
): Result.Result<string, WireFaultKind> => {
	if (typeof json !== "string") {
		return Result.err("json")
	}
	return handles.includes(json) ? Result.ok(json) : Result.err("handle")
}

/** A set of handles a caller's JSON spells: an array of its roster's live handles, each once. */
const handlesOf = (
	json: unknown,
	handles: ReadonlyArray<string>
): Result.Result<ReadonlySet<string>, WireFaultKind> => {
	if (!isList(json)) {
		return Result.err("json")
	}
	const members = new Set<string>()
	for (const item of json) {
		const handle = handleOf(item, handles)
		if (!handle.ok) {
			return handle
		}
		if (members.has(handle.value)) {
			return Result.err("repeated")
		}
		members.add(handle.value)
	}
	return Result.ok(members)
}

/**
 * A range a caller's JSON spells: a record of exactly `start` and `end`, each read by `endpoint`, its start before its
 * end, and, for a fixed width, its end that many units past its start, each endpoint's units read by `units`: every
 * value a range type holds, nonempty and bounded (ir/scalar.ts RangeInfo).
 */
const rangeOf = <E>(
	json: unknown,
	endpoint: (json: unknown) => Result.Result<E, WireFaultKind>,
	units: (value: E) => bigint,
	width: WireWidth
): Result.Result<RangeValue<E>, WireFaultKind> => {
	if (!isPlainRecord(json)) {
		return Result.err("json")
	}
	const keys = Object.keys(json)
	if (keys.length !== 2 || !Object.hasOwn(json, "start") || !Object.hasOwn(json, "end")) {
		return Result.err("members")
	}
	return Result.flatMap(endpoint(json["start"]), (start) =>
		Result.flatMap(endpoint(json["end"]), (end): Result.Result<RangeValue<E>, WireFaultKind> => {
			const length = units(end) - units(start)
			if (length <= 0n) {
				return Result.err("rangeOrder")
			}
			return width.kind === "fixed" && length !== BigInt(width.units)
				? Result.err("rangeWidth")
				: Result.ok(Object.freeze({ start, end }))
		})
	)
}

/** A range's schema: a record of exactly `start` and `end`, each `endpoint`, with the range's laws as gaps. */
const rangeSchema = (endpoint: WireSchema, width: WireWidth): WireSchema =>
	withGaps(
		{
			type: "object",
			properties: { start: endpoint, end: endpoint },
			required: ["start", "end"],
			additionalProperties: false
		},
		width.kind === "fixed" ? ["rangeOrder", "rangeWidth"] : ["rangeOrder"]
	)

/** A range's JSON: its two endpoints, each `endpoint`'s. */
const rangeJson = <E>(range: RangeValue<E>, endpoint: (value: E) => WireJson): WireJson => ({
	start: endpoint(range.start),
	end: endpoint(range.end)
})

/** The trusted JSON of the server's own frames: a record where its spelling is one, a defect elsewhere. */
export const trustedRecord = (json: WireJson): { readonly [member: string]: WireJson } => {
	if (typeof json !== "object" || json === null || isList(json)) {
		defect("a wire value spelled as a JSON record")
	}
	return json
}

/** A member of the server's own JSON record, which its spelling holds. */
export const trustedMember = (
	record: { readonly [member: string]: WireJson },
	member: string
): WireJson => {
	const value = record[member]
	if (value === undefined) {
		defect(`a wire record holding its member ${member}`)
	}
	return value
}

/** A range the server's own JSON spells: its two endpoints, each read by `endpoint`. */
const trustedRange = <E>(json: WireJson, endpoint: (json: WireJson) => E): RangeValue<E> => {
	const record = trustedRecord(json)
	return Object.freeze({
		start: endpoint(trustedMember(record, "start")),
		end: endpoint(trustedMember(record, "end"))
	})
}

/** A caller's value of the host type `is` reads, refused `json` where it is of another. */
const hostOf =
	<H>(is: (value: unknown) => value is H) =>
	(value: unknown): Result.Result<H, WireFaultKind> =>
		is(value) ? Result.ok(value) : Result.err("json")

/**
 * Whether a value is bytes as a caller holds them: a Uint8Array over an ArrayBuffer that is not detached, since a
 * detached one reads as no bytes at all (scalar/values/bytes.ts checkBytes).
 */
const isHeldBytes = (value: unknown): value is Uint8Array<ArrayBuffer> =>
	value instanceof Uint8Array && value.buffer instanceof ArrayBuffer && !value.buffer.detached

const isNumber = (value: unknown): value is number => typeof value === "number"
const isBigint = (value: unknown): value is bigint => typeof value === "bigint"
const isString = (value: unknown): value is string => typeof value === "string"
const isCalendarDate = (value: unknown): value is CalendarDate => toCalendarDate(value).ok
const isDecimal = (value: unknown): value is Numeric => value instanceof Numeric
const isMoney = (value: unknown): value is Money => value instanceof Money

/** A calendar date a caller's JSON spells: `YYYY-MM-DD`, a day from 0001-01-01 to 9999-12-31. */
const dateOf = (json: unknown): Result.Result<CalendarDate, WireFaultKind> => {
	if (typeof json !== "string") {
		return Result.err("json")
	}
	const date = toCalendarDate(json)
	return date.ok && date.value === json ? Result.ok(date.value) : Result.err("spelling")
}

const int4Wire: CarrierWire<"int4"> = {
	schema: () => ({ type: "integer", minimum: int4Min, maximum: int4Max }),
	encode: (value) => value,
	parse: (json) => smallIntegerOf(json, int4Min, int4Max),
	decode: (json) => trustedNumber(json),
	given: hostOf(isNumber)
}

const int8Range = (value: bigint): boolean => value >= int8Min && value <= int8Max

const dateWire: CarrierWire<"date"> = {
	schema: () => ({ ...spelled(calendarDates), format: "date" }),
	encode: (value) => value,
	parse: dateOf,
	decode: (json) => convertDate(trustedString(json)),
	given: hostOf(isCalendarDate)
}

/** The arm of a variant's wire spec its handle tags, none for a handle no arm holds. */
const wireArm = (arms: ReadonlyArray<WireArm>, tag: unknown): WireArm | undefined =>
	typeof tag === "string" ? arms.find((arm) => arm.handle === tag) : undefined

/**
 * A variant's arm and its fields as a record spells them, one JSON object's or one caller's value's: the arm its `tag`
 * names (`handle` where none does), its members exactly the tag and the arm's fields (`members`), each field read by
 * `field`, which refuses it with its own fault; the value frozen, tagged by its arm's handle.
 */
const variantOf = (
	record: unknown,
	arms: ReadonlyArray<WireArm>,
	field: (spec: WireScalar, value: unknown) => Result.Result<unknown, WireFaultKind>
): Result.Result<VariantValue, WireFaultKind> => {
	if (!isPlainRecord(record)) {
		return Result.err("json")
	}
	const arm = wireArm(arms, record["tag"])
	if (arm === undefined) {
		return Result.err("handle")
	}
	if (Object.keys(record).length !== arm.fields.length + 1) {
		return Result.err("members")
	}
	const value: Record<string, unknown> = { tag: arm.handle }
	for (const f of arm.fields) {
		if (!Object.hasOwn(record, f.name)) {
			return Result.err("members")
		}
		const read = field(f.spec, record[f.name])
		if (!read.ok) {
			return read
		}
		value[f.name] = read.value
	}
	return Result.ok(Object.freeze({ ...value, tag: arm.handle }))
}

/** The arm a variant value's own tag names: a value the server holds or decodes names an arm of its spec. */
const heldArm = (arms: ReadonlyArray<WireArm>, tag: string): WireArm => {
	const arm = wireArm(arms, tag)
	if (arm === undefined) {
		defect(`a variant value of an arm its spec holds, not ${tag}`)
	}
	return arm
}

/**
 * A variant as the wire spells it: a JSON object of its arm's handle under `tag` and each of that arm's fields under
 * its name, in its own spelling; its schema one object schema per arm, its tag a constant. Its parse refuses JSON of no
 * object (`json`), a tag no arm holds (`handle`) and members other than the arm's own (`members`), and each field as
 * its own spelling refuses it; a caller's value is refused alike, each field as its own carrier's `given` refuses it
 * (variantOf).
 */
const variantWire: CarrierWire<"variant"> = {
	schema: (spec) => ({
		oneOf: spec.arms.map((arm) => ({
			type: "object",
			properties: {
				tag: { const: arm.handle },
				...Object.fromEntries(arm.fields.map((f) => [f.name, scalarSchema(f.spec)]))
			},
			required: ["tag", ...arm.fields.map((f) => f.name)],
			additionalProperties: false
		}))
	}),
	encode: (value, spec) => {
		const arm = heldArm(spec.arms, value.tag)
		return {
			tag: value.tag,
			...Object.fromEntries(arm.fields.map((f) => [f.name, encodeScalar(f.spec, value[f.name])]))
		}
	},
	parse: (json, spec) => variantOf(json, spec.arms, parseScalar),
	decode: (json, spec) => {
		const record = trustedRecord(json)
		const tag = trustedString(record["tag"] ?? null)
		const arm = heldArm(spec.arms, tag)
		const value: Record<string, unknown> = { tag }
		for (const f of arm.fields) {
			value[f.name] = decodeScalar(f.spec, record[f.name] ?? null)
		}
		return Object.freeze({ ...value, tag })
	},
	given: (value, spec) => variantOf(value, spec.arms, givenScalar)
}

/**
 * The wire's table: each carrier's schema, encode, exact parse, trusting decode and host check (see the module's
 * header).
 */
const carrierWire: CarrierWires = {
	int2: {
		schema: () => ({ type: "integer", minimum: int2Min, maximum: int2Max }),
		encode: (value) => value,
		parse: (json) => smallIntegerOf(json, int2Min, int2Max),
		decode: (json) => trustedNumber(json),
		given: hostOf(isNumber)
	},
	int4: int4Wire,
	int8: {
		schema: () => spelled(integers(int8Min, int8Max)),
		encode: (value) => value.toString(),
		parse: (json) => bigIntegerOf(json, int8Range),
		decode: (json) => BigInt(trustedString(json)),
		given: hostOf(isBigint)
	},
	numeric: {
		schema: (spec) => {
			const { integerDigits, scale } = numericBounds(spec.numeric)
			const finite = decimals(integerDigits, scale)
			return spelled(
				spec.numeric.kind === "typmod" ? new RegexBuilder().alt([literal("NaN"), finite]) : finite
			)
		},
		encode: (value) => value.toString(),
		parse: (json, spec) => numericOf(json, spec.numeric),
		decode: (json) => Numeric.fromOutput(trustedString(json)),
		given: hostOf(isDecimal)
	},
	float4: {
		schema: () => floatSchema(binary32Greatest, ["binary32"]),
		encode: floatJson,
		parse: realOf,
		decode: trustedFloat,
		given: hostOf(isNumber)
	},
	float8: {
		schema: () => floatSchema(Number.MAX_VALUE, []),
		encode: floatJson,
		parse: floatOf,
		decode: trustedFloat,
		given: hostOf(isNumber)
	},
	money: {
		schema: () => spelled(amounts(int8Min, int8Max, moneyFractionDigits)),
		encode: (value) => value.toString(),
		parse: (json) => moneyOf(json, { kind: "money" }),
		decode: (json) => Money.fromOutput(trustedString(json)),
		given: hostOf(isMoney)
	},
	bool: {
		schema: () => ({ type: "boolean" }),
		encode: (value) => value,
		parse: (json) => (typeof json === "boolean" ? Result.ok(json) : Result.err("json")),
		decode: (json) => {
			if (typeof json !== "boolean") {
				defect("a boolean spelled as a JSON boolean")
			}
			return json
		},
		given: hostOf((value): value is boolean => typeof value === "boolean")
	},
	uuid: {
		schema: () => ({ ...spelled(uuidSpelling(uuidGroups)), format: "uuid" }),
		encode: (value) => value,
		parse: (json) => {
			if (typeof json !== "string") {
				return Result.err("json")
			}
			const uuid = toUuid(json)
			return uuid.ok ? uuid : Result.err("spelling")
		},
		decode: trustedString,
		given: hostOf(isString)
	},
	date: dateWire,
	inet: {
		schema: () => withGaps({ type: "string" }, ["network"]),
		encode: (value) => value,
		parse: (json) => {
			if (typeof json !== "string") {
				return Result.err("json")
			}
			const inet = admitInet(json)
			return inet.ok ? inet : Result.err("network")
		},
		decode: (json) => convertInet(trustedString(json)),
		given: hostOf((value): value is Inet => typeof value === "string" && isInetText(value))
	},
	cidr: {
		schema: () => withGaps({ type: "string" }, ["network"]),
		encode: (value) => value,
		parse: (json) => {
			if (typeof json !== "string") {
				return Result.err("json")
			}
			const cidr = admitCidr(json)
			return cidr.ok ? cidr : Result.err("network")
		},
		decode: (json) => convertCidr(trustedString(json)),
		given: hostOf((value): value is Cidr => typeof value === "string" && isCidrText(value))
	},
	text: {
		schema: () => spelled(admittedTexts),
		encode: (value) => value,
		parse: (json) => {
			if (typeof json !== "string") {
				return Result.err("json")
			}
			return validateText(json).ok ? Result.ok(json) : Result.err("text")
		},
		decode: trustedString,
		given: hostOf(isString)
	},
	bytes: {
		schema: () => bytesSchema(byteaMaxLength),
		encode: (value) => value.toBase64(),
		parse: (json) => bytesOf(json, 0, byteaMaxLength),
		decode: (json) => Uint8Array.fromBase64(trustedString(json)),
		given: hostOf(isHeldBytes)
	},
	sha256: {
		schema: () => ({
			...bytesSchema(sha256Octets),
			minLength: new Uint8Array(sha256Octets).toBase64().length
		}),
		encode: (value) => value.toBase64(),
		parse: (json) => bytesOf(json, sha256Octets, sha256Octets),
		decode: (json) => Uint8Array.fromBase64(trustedString(json)),
		given: hostOf(
			(value): value is Uint8Array => isHeldBytes(value) && value.length === sha256Octets
		)
	},
	code: {
		schema: (spec) => ({ type: "string", enum: [...spec.handles] }),
		encode: (value) => value,
		parse: (json, spec) => handleOf(json, spec.handles),
		decode: trustedString,
		given: (value, spec) => handleOf(value, spec.handles)
	},
	bits: {
		schema: (spec) => ({
			type: "array",
			items: { type: "string", enum: [...spec.handles] },
			uniqueItems: true
		}),
		encode: (value, spec) => spec.handles.filter((handle) => value.has(handle)),
		parse: (json, spec) => handlesOf(json, spec.handles),
		decode: (json) => new Set(trustedArray(json).map(trustedString)),
		given: (value, spec) =>
			value instanceof Set
				? handlesOf(Array.from<unknown>(value), spec.handles)
				: Result.err("json")
	},
	range4: {
		schema: (spec) => rangeSchema(scalarSchema(spec.endpoint), spec.width),
		encode: (value) => rangeJson(value, (endpoint) => endpoint),
		parse: (json, spec) =>
			rangeOf(json, (endpoint) => smallIntegerOf(endpoint, int4Min, int4Max), BigInt, spec.width),
		decode: (json) => trustedRange(json, trustedNumber),
		given: hostOf(isRangeOf(isNumber))
	},
	range8: {
		schema: (spec) => rangeSchema(scalarSchema(spec.endpoint), spec.width),
		encode: (value) => rangeJson(value, (endpoint) => endpoint.toString()),
		parse: (json, spec) =>
			rangeOf(
				json,
				(endpoint) => bigIntegerOf(endpoint, int8Range),
				(value) => value,
				spec.width
			),
		decode: (json) => trustedRange(json, (endpoint) => BigInt(trustedString(endpoint))),
		given: hostOf(isRangeOf(isBigint))
	},
	rangeDate: {
		schema: (spec) => rangeSchema(scalarSchema(spec.endpoint), spec.width),
		encode: (value) => rangeJson(value, (endpoint): WireJson => endpoint),
		parse: (json, spec) => rangeOf(json, dateOf, (value) => BigInt(dayNumber(value)), spec.width),
		decode: (json) => trustedRange(json, (endpoint) => convertDate(trustedString(endpoint))),
		given: hostOf(isRangeOf(isCalendarDate))
	},
	vector: {
		schema: (spec) =>
			withGaps(
				{
					type: "array",
					items: {
						type: "number",
						minimum: -binary32Greatest,
						maximum: binary32Greatest
					},
					minItems: spec.dimensions,
					maxItems: spec.dimensions
				},
				["binary32", "vectorNorm"]
			),
		encode: (value) => Array.from(value, (x) => (x === 0 ? 0 : x)),
		parse: (json, spec) => {
			if (!isList(json)) {
				return Result.err("json")
			}
			if (json.length !== spec.dimensions) {
				return Result.err("dimensions")
			}
			const components = new Float32Array(json.length)
			for (const [i, item] of json.entries()) {
				if (typeof item !== "number") {
					return Result.err("json")
				}
				const real = realOf(item)
				if (!real.ok) {
					return real
				}
				if (!Number.isFinite(real.value)) {
					return Result.err("range")
				}
				components[i] = real.value
			}
			return Vector.inCosineDomain(components)
				? Result.ok(Vector.branded(components))
				: Result.err("vectorNorm")
		},
		decode: (json) => Vector.branded(Float32Array.from(trustedArray(json), trustedNumber)),
		given: hostOf(isVector)
	},
	/**
	 * A search document's text as PostgreSQL prints it, delivered as it is. No caller states one: a document is a
	 * generated field's, which PostgreSQL parses where it writes its row (scalar/search.ts), and no parameter, fact or
	 * relation parameter is of its type, so no value of it is parsed or given.
	 */
	tsvector: {
		schema: () => spelled(admittedTexts),
		encode: (value) => value,
		parse: () =>
			defect("a search document a caller states, where only a generated field holds one"),
		decode: trustedString,
		given: () => defect("a search document a caller gives, where only a generated field holds one")
	},
	exactInteger: {
		schema: (spec) => spelled(integersBelow(spec.digits)),
		encode: (value) => value.toString(),
		parse: (json, spec) =>
			bigIntegerOf(json, (value) => belowPowerOfTen(value < 0n ? -value : value, spec.digits)),
		decode: (json) => BigInt(trustedString(json)),
		given: hostOf(isBigint)
	},
	exactMoney: {
		schema: (spec) => spelled(decimals(spec.digits, moneyFractionDigits)),
		encode: (value) => value.toString(),
		parse: (json, spec) => moneyOf(json, { kind: "exact", integerDigits: spec.digits }),
		decode: (json) => Money.fromOutput(trustedString(json)),
		given: hostOf(isMoney)
	},
	variant: variantWire
}

/** The spec of the carrier a scalar's values are spelled by, under the domains it is declared through. */
const carrierOf = (spec: WireScalar): WireCarrierSpec =>
	spec.carrier === "domain" ? spec.base : spec

/** The row of `spec`'s carrier, typed by it. */
const rowOf = <C extends Carrier>(spec: WireSpec<C>): CarrierWire<C> => {
	const own: WireSpec<C> = spec
	const row: CarrierWire<C> = carrierWire[own.carrier]
	return row
}

/** The JSON Schema of a carrier's spellings. */
const schemaAt = <C extends Carrier>(spec: WireSpec<C>): WireSchema => rowOf(spec).schema(spec)

/**
 * A host value's JSON under its carrier's spelling: a value the server holds, decoded by grizzle from its own rows, so
 * of its carrier's host type, trusted (core/trusted.ts).
 */
const encodeAt = <C extends Carrier>(spec: WireSpec<C>, value: unknown): WireJson =>
	rowOf(spec).encode(trusted<WireHost[C]>(value), spec)

/** A caller's value read as its carrier's host value (`given`), or the fault it is refused as. */
const givenAt = <C extends Carrier>(
	spec: WireSpec<C>,
	value: unknown
): Result.Result<WireHost[C], WireFaultKind> => rowOf(spec).given(value, spec)

/** A caller's value read as its scalar's host value (`given`), or the fault it is refused as. */
const givenScalar = (spec: WireScalar, value: unknown): Result.Result<unknown, WireFaultKind> =>
	givenAt(carrierOf(spec), value)

/** A caller's JSON parsed to its carrier's host value. */
const parseAt = <C extends Carrier>(
	spec: WireSpec<C>,
	json: unknown
): Result.Result<unknown, WireFaultKind> => rowOf(spec).parse(json, spec)

/** The server's own JSON of a carrier's value converted back to it. */
const decodeAt = <C extends Carrier>(spec: WireSpec<C>, json: WireJson): unknown =>
	rowOf(spec).decode(json, spec)

/**
 * The JSON Schema of a scalar's spellings: its carrier's, naming the domains it is declared through, where it is a
 * domain's (domainsKeyword).
 */
export const scalarSchema = (spec: WireScalar): WireSchema =>
	spec.carrier === "domain"
		? { ...schemaAt(spec.base), [domainsKeyword]: spec.domains }
		: schemaAt(spec)

/**
 * A host value's JSON under its scalar's spelling: a value the server holds, decoded by grizzle from its own rows, of
 * its carrier's host type, which nothing here checks again.
 */
export const encodeScalar = (spec: WireScalar, value: unknown): WireJson =>
	encodeAt(carrierOf(spec), value)

/**
 * A caller's host value's JSON under its scalar's spelling: a value the client's caller gives (live/codec.ts
 * encodeInput), whose type nothing proved, read once by its carrier's `given` (a value of another carrier's host type
 * refused `json`, as parseScalar refuses JSON of another kind; a handle its spelling holds not `handle`; a variant's
 * members other than its arm's `members`), then encoded as encodeScalar encodes it. What the type's range or scale
 * refuses beyond that is the server's exact parse's to refuse.
 */
export const encodeGiven = (
	spec: WireScalar,
	value: unknown
): Result.Result<WireJson, WireFaultKind> => {
	const carrier = carrierOf(spec)
	return Result.map(givenAt(carrier, value), (host) => encodeAt(carrier, host))
}

/** A caller's JSON parsed to its scalar's host value, exactly (see the module's header). */
export const parseScalar = (
	spec: WireScalar,
	json: unknown
): Result.Result<unknown, WireFaultKind> => parseAt(carrierOf(spec), json)

/** The server's own JSON of a scalar converted back to its host value, trusted. */
export const decodeScalar = (spec: WireScalar, json: WireJson): unknown =>
	decodeAt(carrierOf(spec), json)
