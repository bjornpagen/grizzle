import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { floatSpecials, isFloatSpecialName, taggedValueOf } from "#compiler/core/canonical.ts"
import type { LiteralOutsideFault, LiteralOutside } from "#compiler/core/causes.ts"
import { isSha256Text, sha256FromText, sha256Octets, sha256Text } from "#compiler/core/digest.ts"
import { isRecord } from "#compiler/core/record.ts"
import { floatLiteral, VectorText, vectorTag } from "#compiler/ir/carriers.ts"
import { type CalendarDate, dateOfDayNumber, dayNumber, toCalendarDate } from "#compiler/ir/date.ts"
import { decimalPayload, isDecimalLike } from "#compiler/ir/decimal.ts"
import type { LiteralDesc } from "#compiler/ir/desc.ts"
import { type TypedLiteral, literalProblem } from "#compiler/ir/expr.ts"
import {
	baseOf,
	type Carrier,
	isRangeCarrier,
	type NumericTypmod,
	type ScalarType,
	typeLabel,
	wildcardText
} from "#compiler/ir/scalar.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { numericOwnLimits } from "#compiler/scalar/registry.ts"
import {
	Numeric,
	integerOfDecimal,
	normalizeNumeric,
	parseNumeric,
	withinBound
} from "#compiler/scalar/values/decimal.ts"
import { parseReal, toReal } from "#compiler/scalar/values/float.ts"
import { type HostValue, hostOf } from "#compiler/scalar/values/identity.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { admitCidr, admitInet } from "#compiler/scalar/values/net.ts"
import type { RangeValue } from "#compiler/scalar/values/range.ts"
import { toUuid } from "#compiler/scalar/values/uuid.ts"
import { Vector } from "#compiler/scalar/values/vector.ts"

/** Whether a value is a JavaScript integer a number holds exactly, the host value of a smallint or an integer. */
export const isSafeInteger = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value)

/**
 * Whether a literal is the Description's spelling of -0, a JavaScript integer whose integer is 0: an untyped literal
 * wraps it (scalar/literal.ts readUntypedLiteral), since canonical JSON writes -0 as 0.
 */
const isNegativeZero = (value: LiteralDesc): boolean =>
	isRecord(value) && Object.hasOwn(value, "float") && "float" in value && value.float === "-0"

/**
 * The type of a literal that meets no term, a bare head literal's and both branches' of a Logic.cond, the one rule
 * the checker and the term typer read: a JavaScript integer is int4, -0 among them in the Description's spelling
 * (isNegativeZero, which literalOf reads at int4 as 0), a bigint int8, a Numeric numeric at its own limits, a Money
 * money, a boolean bool, and a string text with the canonical wildcard. A float, a range or a vector literal always
 * meets a term, so it has none.
 */
export const bareLiteralType = (value: LiteralDesc): ScalarType | undefined => {
	if (isSafeInteger(value) || isNegativeZero(value)) {
		return plainType("int4")
	}
	if (typeof value === "bigint") {
		return plainType("int8")
	}
	if (value instanceof Numeric || isDecimalLike(value)) {
		return numericOwnLimits
	}
	if (value instanceof Money || taggedValueOf(value)?.tag === "m") {
		return plainType("money")
	}
	if (typeof value === "boolean") {
		return plainType("bool")
	}
	if (typeof value === "string") {
		return wildcardText
	}
	return undefined
}

/** A decoded Description's set literal: its handles, each a string. */
const setHandles = (value: LiteralDesc): ReadonlyArray<string> | undefined => {
	if (!isRecord(value) || !Object.hasOwn(value, "handles") || !("handles" in value)) {
		return undefined
	}
	const handles: unknown = value.handles
	return Array.isArray(handles) && handles.every((h) => typeof h === "string") ? handles : undefined
}

/**
 * A date range endpoint's position, the day number of the date its text names, the line a date range's endpoints lie on
 * in the IR and the evaluator; undefined for anything that is no calendar date.
 */
const dayPosition = (value: unknown): bigint | undefined => {
	const date = toCalendarDate(value)
	return date.ok ? BigInt(dayNumber(date.value)) : undefined
}

const asBigint = (value: unknown): bigint | undefined => {
	if (typeof value === "bigint") {
		return value
	}
	if (isSafeInteger(value)) {
		return BigInt(value)
	}
	return undefined
}

/** The components of a Vector a Description carries as "~v:" (scalar/values' Vector.canonical, ir/carriers.ts VectorText). */
const taggedVector = (value: unknown): VectorText | undefined => {
	const tagged = taggedValueOf(value)
	return tagged?.tag === vectorTag ? VectorText.parse(tagged.payload) : undefined
}

/** A Money that crossed a process boundary as "~m:" without the owned reviver (ir/carriers.ts MoneyText). */
const taggedMoney = (value: unknown): Money | undefined => {
	const tagged = taggedValueOf(value)
	const money = tagged?.tag === "m" ? Money.fromCanonical(tagged.payload) : undefined
	return money?.ok === true ? money.value : undefined
}

/**
 * Literal operands of the scalar catalogue.
 *
 * LiteralOf<T>: a literal over a numeric base is a Numeric, a bigint, or a string holding an exact decimal literal,
 * checked at construction; a JavaScript number is never a numeric literal, because it has already rounded to binary64.
 * Literals over smallint and integer are JavaScript integers, over bigint and an exact integer bigints, over real and
 * double precision JavaScript numbers (NaN and the infinities included), over money and exact money a Money, each the
 * host value of its type (literalOfHost's inverse), over boolean a boolean, over uuid its
 * hyphenated text in either case, over text a storable string, over a closed reference one of its handles, over a set
 * its handles in the roster's declared order, over a range a { start, end } of its endpoint's host type, and over a
 * vector a Vector of its dimensions. A literal never
 * has a type of its own unless Type.literal gives it one: it takes the type of the term it meets.
 *
 * The builder's boundary, a host value to the LiteralDesc the Description carries, is scalar/registry.ts
 * literalDescFor. This module holds the IR's:
 * - irLiteral: a LiteralDesc to the typed IR literal and its exact carrier value at the type it adopted, refusing a
 *   value outside that type (literalProblem: a roster's handles, a vector's dimensions among it), which is how a
 *   description that TypeScript did not check is caught.
 *
 * The typed IR literal of `value` at type `t`, or why it is not a value of t (one line, no value in it). An integer
 * literal must be a JavaScript integer for smallint and integer and a bigint for bigint and an exact integer, which
 * holds it within its digits as money's exact type holds a Money (literalProblem). A decimal at numeric(p, s) is the
 * value PostgreSQL's coercion stores: rounded to scale s, refused only when it then overflows.
 */
export const irLiteral = (value: LiteralDesc, t: ScalarType): Result.Result<TypedLiteral, string> =>
	Result.mapError(literalAt.stored(value, t), (miss) => miss.what)

/** A numeric literal's exact decimal: a Numeric, a bigint or a decimal string, as the Description carries it. */
const decimalOfLiteral = (value: LiteralDesc): Result.Result<Numeric, unknown> =>
	isDecimalLike(value) ? Numeric.fromString(decimalPayload(value)) : Numeric.parse(value)

/**
 * Why a literal is no value of the type it meets (LiteralMeeting): its host kind or range is none of the type's (`host`);
 * or, compared, the type does not hold it as written (`outside`, comparedRounding).
 */
export type LiteralMiss =
	| { readonly kind: "host"; readonly what: string }
	| { readonly kind: "outside"; readonly outside: LiteralOutside }

/** A literal's host kind or range none of its type's (LiteralMiss `host`). */
type HostMiss = Extract<LiteralMiss, { readonly kind: "host" }>

const host = (what: string): HostMiss => ({ kind: "host", what })

/**
 * How a meeting reads a literal at the two types that round a value into themselves: numeric(p, s), to its scale, and
 * real, to binary32. Every other literal is read alike whatever it meets.
 */
interface Rounding<E extends LiteralMiss> {
	readonly numeric: (d: Numeric, typmod: NumericTypmod, t: ScalarType) => Result.Result<Numeric, E>
	readonly real: (x: number, t: ScalarType) => Result.Result<number, E>
}

/**
 * A stored literal's rounding, an insert's field, a default, a bound constant, a head's literal or an arithmetic
 * operand: the value an assignment coerces it to. numeric(p, s) rounds half away from zero to scale s, as the domain cast
 * does, and refuses only a rounded value that overflows the precision, an infinity, or NaN at scale 0, whose values are
 * integers (ir/carriers.ts isIntegerTypmod); real is the binary32 value PostgreSQL's float8-to-float4 cast stores.
 */
const storedRounding: Rounding<HostMiss> = {
	numeric: (d, typmod) => {
		const { precision, scale } = typmod
		return Result.mapError(normalizeNumeric(d, typmod), (fault) =>
			host(
				fault === "numericInfinity"
					? `a finite value: numeric(${precision},${scale}) cannot hold an infinite value`
					: fault === "numericNaN"
						? `an integer: numeric(${precision},${scale}) holds integers alone, never NaN`
						: `a value that fits numeric(${precision},${scale}) once rounded to its scale`
			)
		)
	},
	real: (x) => Result.mapError(toReal(x), () => host("a number within real's binary32 range"))
}

/**
 * A compared literal's reading, a bare literal opposite a term in a comparison, a match's binding, a negated match's, a
 * side's selector or a predicate's operand: the term's type as written. It is refused where it has more digits than that
 * type holds (README, Arithmetic), never rounded into it, since the comparison reads it exactly: PostgreSQL resolves
 * `x = '1.25'` at numeric of no typmod and compares it exactly, coercing to a typmod only on assignment, so 1.25 rounded
 * to a numeric(5, 1) x's 1.3 would select rows the comparison never does, and a binding of x to it states a value x
 * cannot hold. numeric(p, s) reads it unrounded (scalar/values/decimal.ts parseNumeric), refusing a value of more
 * fraction digits than s or of 10^(p - s) or more as `digits`, and an infinity, or NaN at scale 0, as `outside`; real
 * reads it as the binary32 value it is (scalar/values/float.ts parseReal), refusing one past binary32's range as
 * `outside` and any other it does not hold as `digits`.
 */
const comparedRounding: Rounding<LiteralMiss> = {
	numeric: (d, typmod, t) =>
		Result.mapError(parseNumeric(d, typmod), (fault) =>
			outside(
				d.toString(),
				t,
				fault === "numericScale" || fault === "numericOverflow" ? "digits" : "outside"
			)
		),
	real: (x, t) =>
		Result.mapError(parseReal(x), () => outside(String(x), t, toReal(x).ok ? "digits" : "outside"))
}

/** A compared literal `literal` that `t` does not hold as written (LiteralOutside). */
const outside = (literal: string, t: ScalarType, fault: LiteralOutsideFault): LiteralMiss => ({
	kind: "outside",
	outside: { literal, type: typeLabel(t), fault }
})

/**
 * How a literal meets the type it is typed at: `compared`, a bare literal opposite a term, read as written
 * (comparedRounding); `stored`, every other, a value it states at the type, which an assignment coerces to its typmod
 * (storedRounding). Each reader states which it reads.
 */
export type LiteralMeeting = "stored" | "compared"

/**
 * The typed IR literal of a literal at a type, as it meets the type (LiteralMeeting), held to the type's base
 * (literalProblem), or why it is no value of it.
 */
export const literalAt: {
	readonly stored: (value: LiteralDesc, t: ScalarType) => Result.Result<TypedLiteral, HostMiss>
	readonly compared: (value: LiteralDesc, t: ScalarType) => Result.Result<TypedLiteral, LiteralMiss>
} = {
	stored: (value, t) => heldToBase(literalOf(value, t, storedRounding), t),
	compared: (value, t) => heldToBase(literalOf(value, t, comparedRounding), t)
}

/** A literal held to `t`'s base (ir/expr.ts literalProblem), its problem a host miss. */
const heldToBase = <E extends LiteralMiss>(
	read: Result.Result<TypedLiteral, E | HostMiss>,
	t: ScalarType
): Result.Result<TypedLiteral, E | HostMiss> =>
	Result.flatMap(read, (literal) => {
		const problem = literalProblem(literal, t)
		return problem === undefined ? Result.ok(literal) : Result.err(host(problem))
	})

/**
 * The typed IR literal of an admitted closed relation's cell at its field's type (ir/desc.ts AdmittedClosedRelation):
 * its admission proved it a value of the type's base, of the host kind the type reads, so it is converted, as a stored
 * value, and never checked again. A cell no admission proved is no AdmittedClosedRelation's, so a refusal here is a
 * defect.
 */
export const admittedLiteral = (value: LiteralDesc, t: ScalarType): TypedLiteral => {
	const literal = literalOf(value, t, storedRounding)
	if (!literal.ok) {
		defect(`an admitted cell is a value of its field's type: ${literal.error.what}`)
	}
	return literal.value
}

/**
 * The typed IR literal of `value` at `t`, as `value`'s host kind gives it and its meeting reads a type that rounds it
 * (Rounding), or why its host kind is none `t` reads: the conversion, before it is held to `t`'s base (literalProblem).
 */
const literalOf = <E extends LiteralMiss>(
	value: LiteralDesc,
	t: ScalarType,
	rounding: Rounding<E>
): Result.Result<TypedLiteral, E | HostMiss> => {
	const base = baseOf(t)
	switch (base.carrier) {
		case "int2":
		case "int4": {
			if (isNegativeZero(value)) {
				return Result.ok({ kind: "int", value: 0n })
			}
			if (!isSafeInteger(value)) {
				return Result.err(host(`a JavaScript integer for ${base.carrier}`))
			}
			return Result.ok({ kind: "int", value: BigInt(value) })
		}
		case "int8":
		case "exactInteger":
			if (typeof value !== "bigint") {
				return Result.err(
					host(
						`a bigint for ${base.carrier === "int8" ? "bigint" : "an exact integer"}; a JavaScript number is not a bigint`
					)
				)
			}
			return Result.ok({ kind: "int", value })
		case "numeric": {
			if (typeof value === "number") {
				return Result.err(
					host(
						"an exact decimal: a Numeric, a bigint or a decimal string, never a JavaScript number"
					)
				)
			}
			const parsed = decimalOfLiteral(value)
			if (!parsed.ok) {
				return Result.err(host("an exact decimal literal"))
			}
			/** A literal at numeric(p, s), a domain over one included, is read as its meeting reads it (Rounding). */
			const { typmod } = base
			if (typmod === undefined) {
				return withinBound(parsed.value, base.bound).ok
					? Result.ok({ kind: "numeric", value: parsed.value })
					: Result.err(
							host(
								`a value within its computed bound: NaN, an infinity, or a value below 10^${base.bound.digits} in magnitude of at most ${base.bound.scale} fraction digits`
							)
						)
			}
			return Result.map(rounding.numeric(parsed.value, typmod, t), (rounded): TypedLiteral => ({
				kind: "numeric",
				value: rounded
			}))
		}
		case "float4":
		case "float8": {
			const special =
				isRecord(value) && Object.hasOwn(value, "float") && "float" in value
					? value.float
					: undefined
			if (isFloatSpecialName(special)) {
				return Result.ok({ kind: "floatSpecial", value: special })
			}
			if (typeof value !== "number" || !Number.isFinite(value)) {
				return Result.err(host(`a number for ${base.carrier}`))
			}
			if (base.carrier === "float8") {
				return Result.ok(floatLiteral(value))
			}
			return Result.map(rounding.real(value, t), floatLiteral)
		}
		case "money":
		case "exactMoney": {
			if (value instanceof Money) {
				return Result.ok({ kind: "money", value })
			}
			const revived = taggedMoney(value)
			return revived === undefined
				? Result.err(host("a Money"))
				: Result.ok({ kind: "money", value: revived })
		}
		case "bool":
			return typeof value === "boolean"
				? Result.ok({ kind: "bool", value })
				: Result.err(host("a boolean"))
		case "uuid": {
			const uuid = toUuid(value)
			return uuid.ok
				? Result.ok({ kind: "uuid", value: uuid.value })
				: Result.err(host("a uuid in the hyphenated 8-4-4-4-12 form"))
		}
		case "date": {
			const date = toCalendarDate(value)
			return date.ok
				? Result.ok({ kind: "date", value: date.value })
				: Result.err(host("a calendar date written YYYY-MM-DD, from 0001-01-01 to 9999-12-31"))
		}
		case "inet": {
			const inet = admitInet(value)
			return inet.ok
				? Result.ok({ kind: "inet", value: inet.value })
				: Result.err(host("an inet: a text inet_in reads"))
		}
		case "cidr": {
			const cidr = admitCidr(value)
			return cidr.ok
				? Result.ok({ kind: "cidr", value: cidr.value })
				: Result.err(host("a cidr: a text cidr_in reads, no bit set right of its mask"))
		}
		case "text":
			return typeof value === "string"
				? Result.ok({ kind: "text", value })
				: Result.err(host("a string"))
		case "bytes":
			return Result.err(host("no literal: a bytea value is written and read back whole"))
		case "sha256": {
			const text =
				isRecord(value) && Object.hasOwn(value, "sha256") && "sha256" in value
					? value.sha256
					: undefined
			return typeof text === "string" && isSha256Text(text)
				? Result.ok({ kind: "sha256", value: text })
				: Result.err(host(`a SHA-256 digest: a Uint8Array of exactly ${sha256Octets} bytes`))
		}
		case "tsvector":
			return Result.err(
				host("no literal: a search document is PostgreSQL's parse of its row's texts")
			)
		case "enUsAl2Key":
			return Result.err(host("no literal: a sort key is its text's, Text.enUsAl2Key of a text"))
		case "code":
			return typeof value === "string"
				? Result.ok({ kind: "handle", handle: value })
				: Result.err(host("a handle"))
		case "bits": {
			const handles = setHandles(value)
			return handles === undefined
				? Result.err(host("a set's handles"))
				: Result.ok({ kind: "handles", handles: Object.freeze([...handles]) })
		}
		case "range4":
		case "range8":
		case "rangeDate": {
			if (!isRecord(value) || !Object.hasOwn(value, "range") || !("range" in value)) {
				return Result.err(host("a range { start, end }"))
			}
			const range: unknown = value.range
			if (!isRecord(range)) {
				return Result.err(host("a range's endpoints"))
			}
			const position = base.carrier === "rangeDate" ? dayPosition : asBigint
			const start = position(range["start"])
			const end = position(range["end"])
			if (start === undefined || end === undefined) {
				return Result.err(
					host(base.carrier === "rangeDate" ? "date range endpoints" : "integer range endpoints")
				)
			}
			return Result.ok({ kind: "range", start, end })
		}
		case "vector": {
			const vector = taggedVector(value)
			return vector === undefined
				? Result.err(host("a Vector of the field's dimensions"))
				: Result.ok({ kind: "vector", value: vector })
		}
		case "variant":
			return Result.err(
				host(
					"a variant's value made of its arm's fields, V.make(tag, { …fields }), its one spelling, never a literal"
				)
			)
	}
}

/**
 * A range literal's endpoints, positions on its carrier's line (a date range's day numbers), as its host value's. A range
 * literal is a value of a range type only (ir/expr.ts literalProblem), so another carrier is a defect.
 */
const rangeHost = (
	carrier: Carrier,
	literal: Extract<TypedLiteral, { readonly kind: "range" }>
): RangeValue<number> | RangeValue<bigint> | RangeValue<CalendarDate> => {
	if (!isRangeCarrier(carrier)) {
		defect(`a range literal is a value of a range type, not of ${carrier}`)
	}
	switch (carrier) {
		case "range4":
			return Object.freeze({ start: Number(literal.start), end: Number(literal.end) })
		case "range8":
			return Object.freeze({ start: literal.start, end: literal.end })
		case "rangeDate":
			return Object.freeze({
				start: dateOfDayNumber(literal.start),
				end: dateOfDayNumber(literal.end)
			})
	}
}

/**
 * An integer's host value at a carrier: a JavaScript integer for smallint and integer, a bigint for every other, as a
 * column of the carrier reads it and a literal opposite a term of it is written.
 */
export const integerHostOf = (carrier: Carrier, value: bigint): number | bigint =>
	carrier === "int2" || carrier === "int4" ? Number(value) : value

/**
 * The host value of a typed literal at its type's carrier `carrier`, the codec's own (scalar/values/identity.ts
 * CarrierHost): what the evaluator holds a literal as, a fill writes a literal start as and a closed relation's cell is
 * read as. A literal over smallint or integer is a JavaScript integer and over bigint a bigint, a numeric a Numeric,
 * money a Money, a float a number, a set the fresh Set of its handles, an int4 range's endpoints JavaScript integers and
 * a date range's the dates its day numbers are, a vector a fresh Vector of its components. A numeric literal at the
 * exact integer's carrier is an integer numeric field's (values/identity.ts CarrierSpec), its bigint. The one conversion
 * of a literal to a host value, whose inverse is literalOfHost.
 */
/** A literal of an integer numeric, numeric(p, 0), as its field holds it, a bigint: its stored literal refused a fraction
 * and NaN (scalar/literal.ts storedAdmission), so any other is a defect. */
const integerOfLiteral = (d: Numeric): bigint => {
	const x = integerOfDecimal(d)
	if (x === undefined) {
		defect("a literal of numeric(p, 0) is an integer")
	}
	return x
}

export const hostOfLiteral = (carrier: Carrier, literal: TypedLiteral): HostValue => {
	switch (literal.kind) {
		case "int":
			return integerHostOf(carrier, literal.value)
		case "numeric": {
			const d = Numeric.fromValue(literal.value)
			return carrier === "exactInteger" ? integerOfLiteral(d) : d
		}
		case "float":
			return literal.value
		case "floatSpecial":
			return floatSpecials[literal.value]
		case "money":
			return Money.fromValue(literal.value)
		case "bool":
			return literal.value
		case "text":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
			return literal.value
		case "sha256":
		case "sortKey":
			return sha256FromText(literal.value)
		case "handle":
			return literal.handle
		case "handles":
			return new Set(literal.handles)
		case "range":
			return rangeHost(carrier, literal)
		case "vector":
			return Vector.fromValue(literal.value)
		case "pattern":
			return literal.value.spelling
	}
}

/** A range's endpoints as its literal's positions: an integer itself, a date its day number. */
const rangeLiteral = <E>(
	range: RangeValue<E>,
	position: (endpoint: E) => bigint
): TypedLiteral => ({
	kind: "range",
	start: position(range.start),
	end: position(range.end)
})

/**
 * The typed literal of a host value of `type`, the inverse of hostOfLiteral: what a constant subterm the host evaluated
 * is printed as (physical/ddl/expr.ts). A set's handles come in its roster's declared order. The evaluator's value of an
 * expression is a value of the expression's type (hostOf), and a bytes value has no literal, so either is a defect.
 */
export const literalOfHost = (value: HostValue, type: ScalarType): TypedLiteral => {
	const base = baseOf(type)
	switch (base.carrier) {
		case "int2":
		case "int4":
			return { kind: "int", value: BigInt(hostOf(base.carrier, value)) }
		case "int8":
		case "exactInteger":
			return { kind: "int", value: hostOf(base.carrier, value) }
		case "numeric":
			return { kind: "numeric", value: hostOf("numeric", value) }
		case "float4":
		case "float8":
			return floatLiteral(hostOf(base.carrier, value))
		case "money":
		case "exactMoney":
			return { kind: "money", value: hostOf(base.carrier, value) }
		case "bool":
			return { kind: "bool", value: hostOf("bool", value) }
		case "text":
			return { kind: "text", value: hostOf("text", value) }
		case "uuid":
			return { kind: "uuid", value: hostOf("uuid", value) }
		case "sha256":
			return { kind: "sha256", value: sha256Text(hostOf("sha256", value)) }
		case "enUsAl2Key":
			return { kind: "sortKey", value: sha256Text(hostOf("enUsAl2Key", value)) }
		case "date":
			return { kind: "date", value: hostOf("date", value) }
		case "inet":
			return { kind: "inet", value: hostOf("inet", value) }
		case "cidr":
			return { kind: "cidr", value: hostOf("cidr", value) }
		case "code":
			return { kind: "handle", handle: hostOf("code", value) }
		case "bits": {
			const set = hostOf("bits", value)
			return { kind: "handles", handles: base.roster.handles.filter((h) => set.has(h)) }
		}
		case "range4":
			return rangeLiteral(hostOf("range4", value), BigInt)
		case "range8":
			return rangeLiteral(hostOf("range8", value), (endpoint) => endpoint)
		case "rangeDate":
			return rangeLiteral(hostOf("rangeDate", value), (endpoint) => BigInt(dayNumber(endpoint)))
		case "vector": {
			const text = Vector.canonical(hostOf("vector", value))
			if (!text.ok) {
				defect(`a constant of ${typeLabel(type)} is a vector of finite components`)
			}
			return { kind: "vector", value: text.value }
		}
		case "bytes":
			defect(`a constant of ${typeLabel(type)}: a bytea value has no literal`)
		case "tsvector":
			defect(`a constant of ${typeLabel(type)}: a search document has no literal`)
		case "variant":
			defect(`a constant of ${typeLabel(type)}: a variant has no literal, only its make`)
	}
}
