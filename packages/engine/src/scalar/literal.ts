import * as Result from "@bjornpagen/grizzle-text/base/result"
import { sha256Text, toSha256 } from "#compiler/core/digest.ts"
import type { ValueFault } from "#compiler/core/errors.ts"
import { hostRead } from "#compiler/core/host.ts"
import { hasProperties, isList } from "#compiler/core/record.ts"
import { validateText } from "#compiler/core/text.ts"
import { type CalendarDate, toCalendarDate } from "#compiler/ir/date.ts"
import type { LiteralDesc } from "#compiler/ir/desc.ts"
import {
	baseOf,
	type PlainType,
	type RangeCarrier,
	type Roster,
	type ScalarType
} from "#compiler/ir/scalar.ts"
import { irLiteral, isSafeInteger } from "#compiler/scalar/compute/literal.ts"
import { statedRoster } from "#compiler/scalar/values/bits.ts"
import { Numeric, normalizeNumeric, withinBound } from "#compiler/scalar/values/decimal.ts"
import { describeFault } from "#compiler/scalar/values/fault.ts"
import { toReal } from "#compiler/scalar/values/float.ts"
import { unreadableOf } from "#compiler/scalar/values/identity.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { admitCidr, admitInet } from "#compiler/scalar/values/net.ts"
import { toUuid } from "#compiler/scalar/values/uuid.ts"
import { isVector, Vector } from "#compiler/scalar/values/vector.ts"

/** Whether a value is a range literal's endpoint, by its range's carrier: an int4's integer, an int8's bigint, a date. */
const rangeLiteralEndpoints: {
	readonly [C in RangeCarrier]: (x: unknown) => x is number | bigint | CalendarDate
} = {
	range4: isSafeInteger,
	range8: (x): x is bigint => typeof x === "bigint",
	rangeDate: (x): x is CalendarDate => toCalendarDate(x).ok
}

/**
 * A literal operand for a term of type `t`, as the Description boundary carries it (ir/desc.ts LiteralDesc): the
 * host value of t's base, since a literal compared with or written into a domain term adopts the domain.
 * The host representation is checked here, at construction: a JavaScript number is never a
 * numeric literal, an exact decimal string is parsed into its Numeric, a uuid takes its canonical lowercase spelling,
 * text must be storable, a handle must be in the roster, a vector must have the type's dimensions, and the
 * float specials travel wrapped. Ranges, typmods and refinements are the checker's: a value that is the right kind
 * but does not fit is DomainLiteral or MalformedDescription at compilation. The value is read once through hostRead:
 * reading it can run the caller's code (a proxy's traps, a getter), and a value whose reading throws is refused by its
 * carrier's host-type fault, as admission refuses it (values/identity.ts).
 */
export const literalDescFor = (
	t: ScalarType,
	value: unknown
): Result.Result<LiteralDesc, ValueFault> => {
	const base = baseOf(t)
	return hostRead(unreadableOf[base.carrier], () => hostLiteral(base, value))
}

/**
 * The value PostgreSQL's assignment of a literal into a column of base type `base` stores: a numeric rounded half away
 * from zero to its typmod's scale and refused past its precision or infinite (decimal.ts normalizeNumeric), or of no
 * typmod refused past its bound (decimal.ts withinBound), as the column CHECK of a computed numeric's refuses it, a real
 * rounded to binary32 and refused where it overflows or underflows (float.ts toReal), every other literal itself. A
 * closed id's is storedAdmission's own.
 */
const assigned = (base: PlainType, literal: LiteralDesc): Result.Result<LiteralDesc, ValueFault> =>
	base.carrier === "numeric" && literal instanceof Numeric
		? base.typmod === undefined
			? withinBound(literal, base.bound)
			: normalizeNumeric(literal, base.typmod)
		: base.carrier === "float4" && typeof literal === "number"
			? toReal(literal)
			: Result.ok(literal)

/** A caller's value written into a field as a literal, or why it is none (storedAdmission). */
export type StoredAdmission = (value: unknown) => Result.Result<LiteralDesc, string>

/**
 * A field's stored admission: a caller's value written into a field of type `t` as a literal, a closed relation's fact
 * or an accumulated field's start, `t` read once for every value written into the field, a closed relation's every
 * row. A value is the literal literalDescFor reads, as PostgreSQL's assignment of it into the column stores it
 * (`assigned`), then held to `t` as every literal of its type is (scalar/compute/literal.ts irLiteral): an integer's
 * range, a range's order and endpoints and a vector's dimensions. A closed id's is its handle, one of the handles the
 * column holds: the subset of its roster's its type states (codeSubset, the column's subset CHECK), its roster's
 * (ir/scalar.ts Roster `has`) where it states none, the judgments irLiteral makes of a handle (ir/expr.ts
 * literalProblem) made as one, so a closed-id cell the column holds is one lookup, and one it refuses one more, of its
 * roster's index, which tells a handle off the subset (codeSubset) from no handle of the roster (codeHandle). A literal
 * compared with a term is read as written instead (literalDescFor), since PostgreSQL resolves an untyped literal
 * opposite a numeric column as numeric of no typmod, rounded to no scale.
 */
export const storedAdmission = (t: ScalarType): StoredAdmission => {
	const base = baseOf(t)
	if (base.carrier !== "code") {
		return (value) =>
			Result.flatMap(
				Result.mapError(
					Result.flatMap(literalDescFor(t, value), (literal) => assigned(base, literal)),
					describeFault
				),
				(literal) => Result.map(irLiteral(literal, t), () => literal)
			)
	}
	const { roster, only } = base
	/** The handles the column holds: the subset its type states, or its roster's. */
	const held: { readonly has: (handle: string) => boolean } =
		only === undefined ? roster : new Set(only)
	return (value) =>
		typeof value === "string" && held.has(value)
			? Result.ok(value)
			: Result.err(describeFault(roster.has(value) ? "codeSubset" : "codeHandle"))
}

/**
 * The literal of a base type `base` for the caller's `value`, which literalDescFor reads through hostRead.
 *
 * The Description holds the frozen canonical payload of the buffer's components now (Vector.canonical).
 *
 * A JavaScript integer: a fraction or an unsafe integer is the wrong host kind, as in the scalar catalogue.
 */
const hostLiteral = (base: PlainType, value: unknown): Result.Result<LiteralDesc, ValueFault> => {
	switch (base.carrier) {
		case "int2":
		case "int4":
			return isSafeInteger(value) ? Result.ok(value === 0 ? 0 : value) : Result.err("integerType")
		case "int8":
			return typeof value === "bigint" ? Result.ok(value) : Result.err("integerType")
		case "numeric":
			if (typeof value === "number") {
				return Result.err("decimalNumber")
			}
			return Numeric.parse(value)
		case "float4":
		case "float8":
			return typeof value === "number" ? Result.ok(numberLiteral(value)) : Result.err("floatType")
		case "money":
			return value instanceof Money ? Result.ok(value) : Result.err("moneyType")
		case "bool":
			return typeof value === "boolean" ? Result.ok(value) : Result.err("boolType")
		case "uuid":
			return toUuid(value)
		case "date":
			return toCalendarDate(value)
		case "inet":
			return admitInet(value)
		case "cidr":
			return admitCidr(value)
		case "text":
			return validateText(value)
		case "bytes":
			return Result.err("byteaLiteral")
		case "sha256":
			return digestLiteral(value)
		case "enUsAl2Key":
			return Result.err("sortKeyLiteral")
		case "tsvector":
			return Result.err("searchLiteral")
		case "variant":
			return Result.err("variantType")
		case "code":
			return base.roster.has(value) ? Result.ok(value) : Result.err("codeHandle")
		case "bits":
			return bitsLiteral(value, base.roster)
		case "range4":
		case "range8":
		case "rangeDate":
			return rangeLiteral(value, rangeLiteralEndpoints[base.carrier])
		case "vector":
			return Result.flatMap(Vector.admit(value, base.typmod.dims), Vector.canonical)
		case "exactInteger":
			return typeof value === "bigint" ? Result.ok(value) : Result.err("integerType")
		case "exactMoney":
			return value instanceof Money ? Result.ok(value) : Result.err("moneyType")
	}
}

/**
 * A number's literal: NaN, the infinities and -0 wrapped, since canonical JSON writes none of them as itself ("-0
 * writes as 0"), every other number itself.
 */
const numberLiteral = (value: number): LiteralDesc =>
	Number.isNaN(value)
		? { float: "NaN" }
		: value === Number.POSITIVE_INFINITY
			? { float: "Infinity" }
			: value === Number.NEGATIVE_INFINITY
				? { float: "-Infinity" }
				: Object.is(value, -0)
					? { float: "-0" }
					: value

/** A SHA-256 digest's literal, its lowercase hex. */
const digestLiteral = (value: unknown): Result.Result<LiteralDesc, ValueFault> =>
	Result.map(toSha256(value), (digest) => ({ sha256: sha256Text(digest) }))

/**
 * A range's literal: an object with exactly the fields start and end, each an endpoint `endpoint` holds; any other
 * object is rangeType and an endpoint it does not hold rangeEndpoint. Its order is the checker's (rangeOrder).
 */
const rangeLiteral = (
	value: unknown,
	endpoint: (x: unknown) => x is number | bigint | CalendarDate
): Result.Result<LiteralDesc, ValueFault> => {
	if (!hasProperties(value) || isList(value)) {
		return Result.err("rangeType")
	}
	const keys = Object.keys(value)
	if (keys.length !== 2 || !Object.hasOwn(value, "start") || !Object.hasOwn(value, "end")) {
		return Result.err("rangeType")
	}
	const { start, end } = value
	if (!endpoint(start) || !endpoint(end)) {
		return Result.err("rangeEndpoint")
	}
	return Result.ok({ range: { start, end } })
}

/** An untyped range's endpoint: an integer number, a bigint or a calendar date, the endpoint of some range type. */
const untypedEndpoint = (x: unknown): x is number | bigint | CalendarDate =>
	isSafeInteger(x) || typeof x === "bigint" || rangeLiteralEndpoints.rangeDate(x)

/**
 * A literal with no type to adopt (ir/desc.ts LiteralDesc), an operand of a term whose type its builder does not know:
 * its host kind alone decides, read by the readers literalDescFor's typed literals take (a number's, a text's, a
 * digest's, a range's), and the checker types it against the term it meets. A Set is none: a set's literal is its
 * handles in its roster's order, which an untyped literal has no roster to state. The value is read once through
 * hostRead, as literalDescFor reads one, a value whose reading throws refused as untypedLiteral.
 */
export const readUntypedLiteral = (value: unknown): Result.Result<LiteralDesc, ValueFault> =>
	hostRead(
		() => "untypedLiteral",
		(): Result.Result<LiteralDesc, ValueFault> => {
			switch (typeof value) {
				case "bigint":
				case "boolean":
					return Result.ok(value)
				case "number":
					return Result.ok(numberLiteral(value))
				case "string":
					return validateText(value)
				case "function":
				case "object":
				case "symbol":
				case "undefined":
					break
			}
			if (value instanceof Numeric || value instanceof Money) {
				return Result.ok(value)
			}
			if (isVector(value)) {
				return Vector.canonical(value)
			}
			if (value instanceof Uint8Array) {
				return digestLiteral(value)
			}
			if (hasProperties(value) && !isList(value) && Object.hasOwn(value, "start")) {
				return rangeLiteral(value, untypedEndpoint)
			}
			return Result.err("untypedLiteral")
		}
	)

/**
 * A set's literal: a Set whose members are each a handle of the roster, as its handles in the roster's declared order,
 * so one set has one literal. A value that is no Set, or holds a member that is no string, is bitType; a string the
 * roster does not hold, or a set Bit.of made over another roster, whose handles are that roster's whatever their
 * names, is bitMember.
 */
const bitsLiteral = (value: unknown, roster: Roster): Result.Result<LiteralDesc, ValueFault> => {
	if (!(value instanceof Set)) {
		return Result.err("bitType")
	}
	const stated = statedRoster(value)
	if (stated !== undefined && stated !== roster.closed) {
		return Result.err("bitMember")
	}
	const members: ReadonlyArray<unknown> = Array.from(value)
	if (!members.every((member) => typeof member === "string")) {
		return Result.err("bitType")
	}
	if (!members.every((member) => roster.has(member))) {
		return Result.err("bitMember")
	}
	return Result.ok({
		handles: Object.freeze(roster.handles.filter((handle) => value.has(handle)))
	})
}
