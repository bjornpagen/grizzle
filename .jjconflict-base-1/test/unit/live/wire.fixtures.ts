/** What the properties of wire.test.ts read: its spaces, models and helpers. */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	bytes,
	characterOf,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	string,
	subset,
	unicodeScalar,
	steeredAt,
	type Steered
} from "@bjornpagen/testing/gen"
import { bigint, double, uuid } from "@bjornpagen/testing/values"
import { Array as Arr, Record as Rec, String as Str } from "effect"
import { sha256Octets } from "#compiler/core/digest.ts"
import { parseDeclaredName } from "#compiler/core/identity.ts"
import { int2Max, int2Min, int4Max, int4Min, int8Max, int8Min } from "#compiler/core/integers.ts"
import { isList, isPlainRecord, isRecord } from "#compiler/core/record.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { codecOf, firstCodebook, placeWidth, variantLayout } from "#compiler/ir/codes.ts"
import { type CalendarDate, dateOfDayNumber, dayNumber } from "#compiler/ir/date.ts"
import { type Carrier, everyBytea, Roster } from "#compiler/ir/scalar.ts"
import {
	encodeScalar,
	gapsKeyword,
	type SchemaGap,
	schemaGaps,
	type WireFaultKind,
	type WireJson,
	type WireCarrierSpec,
	type WireScalar,
	type WireSpec,
	type WireWidth,
	wireFaults
} from "#compiler/live/wire.ts"
import { AdmittedBytes } from "#compiler/scalar/values/bytes.ts"
import { moneyFractionDigits, Numeric } from "#compiler/scalar/values/decimal.ts"
import { binary32Max } from "#compiler/scalar/values/float.ts"
import {
	type ArmFieldSpec,
	type CarrierSpec,
	isArmFieldSpec
} from "#compiler/scalar/values/identity.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { Vector } from "#compiler/scalar/values/vector.ts"
import { succeeded } from "#test/support/assert.ts"
import { cidrValues, inetValues } from "#test/support/net-values.ts"
import { type WrittenCarrier, writtenCarriers } from "#test/support/unit/codec/wild.fixtures.ts"
import { upTo } from "#test/support/up-to.ts"

/** The spec of the carrier a scalar is spelled by, a declared domain's its base's (live/wire.ts WireDomain). */
const spelledBy = (spec: WireScalar): WireCarrierSpec =>
	spec.carrier === "domain" ? spec.base : spec

/** An arm field's spec, which every variant the fixture draws holds of an arm carrier (scalar/values/identity.ts ArmFieldSpec). */
const armFieldSpecOf = (spec: CarrierSpec): ArmFieldSpec =>
	isArmFieldSpec(spec) ? spec : assert.fail(`an arm field of ${spec.carrier}, which no arm holds`)

export type Feature =
	| `the carrier ${Carrier}`
	| "a numeric under a typmod"
	| "a computed numeric"
	| "a negative scale"
	| "a scale past the precision"
	| "zero of a numeric below one"
	| "a float's NaN or infinity"
	| "a fixed-width range"
	| "a set of handles"
	| "a negative zero"
	| "a JSON refused by schema and parse alike"
	| "a JSON the schema admits and the parse refuses as a gap"
	| "a caller's value its spelling's handles hold not"
	| "a caller's variant of other members than its arm's"
	| "a caller's bytes over a detached buffer"
	| "a caller's value of another host type"

/** The handles a roster of a drawn spec holds, in code order: distinct names. */
const handlesGen: Gen<Arr.NonEmptyReadonlyArray<string>> = (source) => [
	"h0",
	...upTo(source.draw(int(0, 4)), (i) => `h${i + 1}`)
]

/** A range's width: free, or a fixed count of its endpoint's units. */
const widthGen: Gen<WireWidth> = oneOf<WireWidth>([
	constant({ kind: "free" }),
	(source) => ({ kind: "fixed", units: String(source.draw(int(1, 40))) })
])

/** A wire spec of `carrier`, its bounds and names drawn. */
const specOf =
	(carrier: WrittenCarrier): Gen<WireCarrierSpec> =>
	(source) => {
		switch (carrier) {
			case "int2":
			case "int4":
			case "int8":
			case "float4":
			case "float8":
			case "money":
			case "bool":
			case "uuid":
			case "date":
			case "inet":
			case "cidr":
			case "text":
			case "bytes":
			case "sha256":
				return { carrier }
			case "numeric":
				return source.draw(boolean)
					? {
							carrier,
							numeric: {
								kind: "typmod",
								precision: source.draw(int(1, 30)),
								/** Scale 0 is numeric(p, 0)'s, an integer type the wire spells as the exact integer (live/member.ts wireScalarOf). */
								scale: source.draw(oneOf([int(-4, -1), int(1, 34)]))
							}
						}
					: {
							carrier,
							numeric: {
								kind: "bound",
								digits: source.draw(int(-3, 30)),
								scale: source.draw(int(0, 30))
							}
						}
			case "exactInteger":
			case "exactMoney":
				return { carrier, digits: source.draw(int(1, 30)) }
			case "code":
			case "bits":
				return { carrier, handles: source.draw(handlesGen) }
			case "range4":
				return { carrier, width: source.draw(widthGen), endpoint: { carrier: "int4" } }
			case "range8":
				return { carrier, width: source.draw(widthGen), endpoint: { carrier: "int8" } }
			case "rangeDate":
				return { carrier, width: source.draw(widthGen), endpoint: { carrier: "date" } }
			case "vector":
				return { carrier, dimensions: source.draw(int(1, 6)) }
			case "variant":
				return {
					carrier,
					arms: upTo(source.draw(int(1, 3)), (i) => ({
						handle: `a${i}`,
						fields: upTo(source.draw(int(0, 2)), (j) => ({
							name: `f${j}`,
							spec: source.draw(specOf(source.draw(element(armCarriers))))
						}))
					}))
				}
		}
	}

/** The carriers a drawn variant's arms hold fields of: an integer, a double, a text, a boolean and a closed id. */
const armCarriers = ["int4", "float8", "text", "bool", "code"] as const

/** A decimal of `units` units of 10^-scale, as numeric_in reads its exponent spelling. */
const decimalOf = (units: bigint, scale: number): Numeric =>
	succeeded(Numeric.fromString(`${units}e${-scale}`), "a decimal's exponent spelling")

/**
 * The integer digits of a numeric spec's values, each below 10^digits in magnitude: p - s for numeric(p, s), negative
 * for a type below one.
 */
const integerDigitsOf = (numeric: WireSpec<"numeric">["numeric"]): number =>
	numeric.kind === "typmod" ? numeric.precision - numeric.scale : numeric.digits

/** The decimals below 10^integerDigits whose digits past the scale are zero: units of 10^-scale, fewer than p + s digits. */
const decimalsGen = (integerDigits: number, scale: number): Gen<Numeric> => {
	const digits = integerDigits + scale
	if (digits <= 0) {
		return constant(Numeric.zero)
	}
	const most = 10n ** BigInt(digits) - 1n
	return (source) => decimalOf(source.draw(bigint(-most, most)), scale)
}

/** A binary32 number from -binary32Max to binary32Max, or a word naming a float JSON numbers cannot hold. */
const realGen: Gen<number> = oneOf<number>([
	(source) => Math.fround(source.draw(double(-binary32Max, binary32Max))),
	element([0, -0]),
	element([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])
])

/** A vector's component: a binary32 number of a vector's scale, or either zero. */
const componentGen: Gen<number> = oneOf<number>([
	(source) => Math.fround(source.draw(double(-1000, 1000))),
	element([0, -0])
])

/** The days of the calendar a date holds, as day numbers. */
const dayRange = { first: dayNumber("0001-01-01"), last: dayNumber("9999-12-31") } as const

/** A calendar date of the date carrier's range. */
const dateGen: Gen<CalendarDate> = (source) =>
	dateOfDayNumber(BigInt(source.draw(int(dayRange.first, dayRange.last))))

/** A range's endpoints over `lo..hi` units, start before end, `width` apart where fixed. */
const rangeUnits =
	(lo: bigint, hi: bigint, width: WireWidth): Gen<readonly [bigint, bigint]> =>
	(source) => {
		const length = width.kind === "fixed" ? BigInt(width.units) : source.draw(bigint(1n, 1000n))
		const start = source.draw(bigint(lo, hi - length))
		return [start, start + length]
	}

/** A text PostgreSQL's text holds as grizzle stores it: scalars of every plane, NUL drawn as a letter, in NFC. */
const textGen: Gen<string> = map(
	string(
		(source) => {
			const c = source.draw(unicodeScalar)
			return c === "\u0000" ? "a" : c
		},
		{ min: 0, max: 12 }
	),
	Str.normalize("NFC")
)

/** A value of `spec`'s type, as the server holds one. */
const valueOf =
	(spec: WireCarrierSpec): Gen<unknown> =>
	(source) => {
		switch (spec.carrier) {
			case "int2":
				return source.draw(int(int2Min, int2Max))
			case "int4":
				return source.draw(int(int4Min, int4Max))
			case "int8":
				return source.draw(bigint(int8Min, int8Max))
			case "numeric": {
				const numeric = spec.numeric
				if (numeric.kind === "typmod" && source.draw(int(0, 9)) === 0) {
					return Numeric.nan
				}
				return source.draw(decimalsGen(integerDigitsOf(numeric), numeric.scale))
			}
			case "float4":
				return source.draw(realGen)
			case "float8":
				return source.draw(
					oneOf<number>([
						double(-Number.MAX_VALUE, Number.MAX_VALUE),
						element([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -0])
					])
				)
			case "money":
				return Money.of(source.draw(bigint(int8Min, int8Max)))
			case "exactInteger": {
				const most = 10n ** BigInt(spec.digits) - 1n
				return source.draw(bigint(-most, most))
			}
			case "exactMoney": {
				const most = 10n ** BigInt(spec.digits + moneyFractionDigits) - 1n
				return Money.exact(source.draw(bigint(-most, most)))
			}
			case "bool":
				return source.draw(boolean)
			case "uuid":
				return source.draw(uuid(4))
			case "date":
				return source.draw(dateGen)
			case "inet":
				return source.draw(inetValues)
			case "cidr":
				return source.draw(cidrValues)
			case "text":
				return source.draw(textGen)
			case "tsvector":
				throw new Error("a search document's value, which no caller writes")
			case "bytes":
				return new Uint8Array(source.draw(bytes({ min: 0, max: 12 })))
			case "sha256":
				return new Uint8Array(source.draw(bytes({ min: sha256Octets, max: sha256Octets })))
			case "code":
				return source.draw(element(nonEmpty(spec.handles, "a drawn closed id's roster's handles")))
			case "bits": {
				const chosen = source.draw(subset(spec.handles, { min: 0, max: spec.handles.length }))
				return new Set(Arr.filter(spec.handles, (handle) => chosen.includes(handle)))
			}
			case "range4": {
				const [start, end] = source.draw(rangeUnits(BigInt(int4Min), BigInt(int4Max), spec.width))
				return Object.freeze({ start: Number(start), end: Number(end) })
			}
			case "range8": {
				const [start, end] = source.draw(rangeUnits(int8Min, int8Max, spec.width))
				return Object.freeze({ start, end })
			}
			case "rangeDate": {
				const [start, end] = source.draw(
					rangeUnits(BigInt(dayRange.first), BigInt(dayRange.last), spec.width)
				)
				return Object.freeze({ start: dateOfDayNumber(start), end: dateOfDayNumber(end) })
			}
			case "vector": {
				const components = source.draw(
					array(componentGen, {
						min: spec.dimensions,
						max: spec.dimensions
					})
				)
				const buffer = Float32Array.from(components)
				if (!Vector.inCosineDomain(buffer)) {
					buffer[0] = 1
				}
				return Vector.branded(buffer)
			}
			case "variant": {
				const arm = source.draw(element(nonEmpty(spec.arms, "a drawn variant's arms")))
				const value: Record<string, unknown> = { tag: arm.handle }
				for (const field of arm.fields) {
					value[field.name] = source.draw(valueOf(spelledBy(field.spec)))
				}
				return Object.freeze({ ...value, tag: arm.handle })
			}
		}
	}

/** A spec of a drawn carrier and a value of its type. */
interface WireCase {
	readonly spec: WireCarrierSpec
	readonly value: unknown
}

const caseGen: Gen<WireCase> = (source) => {
	const spec = source.draw(specOf(source.draw(element(writtenCarriers))))
	return { spec, value: source.draw(valueOf(spec)) }
}

/** The features a case exercises. */
export const featuresOf = (c: WireCase): ReadonlyArray<Feature> => {
	const spec = c.spec
	const own: Array<Feature> = [`the carrier ${spec.carrier}`]
	if (spec.carrier === "numeric") {
		const numeric = spec.numeric
		own.push(numeric.kind === "typmod" ? "a numeric under a typmod" : "a computed numeric")
		if (numeric.scale < 0) {
			own.push("a negative scale")
		}
		if (numeric.kind === "typmod" && numeric.scale > numeric.precision) {
			own.push("a scale past the precision")
		}
		if (
			integerDigitsOf(numeric) < 0 &&
			c.value instanceof Numeric &&
			c.value.parts.kind === "finite" &&
			c.value.parts.coefficient === 0n
		) {
			own.push("zero of a numeric below one")
		}
	}
	if (typeof c.value === "number" && !Number.isFinite(c.value)) {
		own.push("a float's NaN or infinity")
	}
	if (
		(spec.carrier === "range4" || spec.carrier === "range8" || spec.carrier === "rangeDate") &&
		spec.width.kind === "fixed"
	) {
		own.push("a fixed-width range")
	}
	if (spec.carrier === "bits") {
		own.push("a set of handles")
	}
	if (holdsNegativeZero(c.value)) {
		own.push("a negative zero")
	}
	return own
}

/** Whether a value is a float's -0 or a vector holding one. */
const holdsNegativeZero = (value: unknown): boolean =>
	Object.is(value, -0) || (value instanceof Float32Array && value.some((x) => Object.is(x, -0)))

/**
 * A value in its one form: a float as it is, either zero its own value, which the wire spells -0 by its word
 * (core/canonical.ts floatSpecialNames); a vector with each component's one zero, -0 as 0, the value pgvector's
 * components hold and the wire spells as the one number 0.
 */
export const oneForm = (value: unknown): unknown =>
	value instanceof Float32Array
		? Vector.branded(Float32Array.from(value, (x) => (x === 0 ? 0 : x)))
		: value

/** Whether a value is a gap schemaGaps enumerates. */
const isSchemaGap = (value: unknown): value is SchemaGap =>
	Arr.some(schemaGaps, (gap) => gap === value)

/** Every gap a schema lists at any depth (`x-grizzle-gaps`), each one of schemaGaps. */
export const gapsOf = (schema: unknown): ReadonlySet<SchemaGap> => {
	const out = new Set<SchemaGap>()
	const pending: Array<unknown> = [schema]
	for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
		if (Arr.isArray(next)) {
			for (const item of next) {
				pending.push(item)
			}
		} else if (isRecord(next)) {
			for (const [key, member] of Rec.toEntries(next)) {
				if (key === gapsKeyword && Arr.isArray(member)) {
					for (const gap of member) {
						assert.ok(isSchemaGap(gap), `the gap ${String(gap)} is one of schemaGaps`)
						if (isSchemaGap(gap)) {
							out.add(gap)
						}
					}
				} else {
					pending.push(member)
				}
			}
		}
	}
	return out
}

/** One edit of a spelling: a character inserted, dropped or replaced from the spellings' own alphabet. */
const editGen =
	(text: string): Gen<string> =>
	(source) => {
		const at = source.draw(int(0, text.length))
		const c = source.draw(
			characterOf(["0", "1", "9", "-", "+", ".", "e", "E", " ", "a", "A", "=", "/", "N"])
		)
		switch (source.draw(int(0, 2))) {
			case 0:
				return `${Str.slice(0, at)(text)}${c}${Str.slice(at)(text)}`
			case 1:
				return `${Str.slice(0, at)(text)}${Str.slice(at + 1)(text)}`
			default:
				return `${Str.slice(0, at)(text)}${c}${Str.slice(at + 1)(text)}`
		}
	}

/** JSON near `json`, a value's spelling: one edit of it, a neighbour of a number, or a JSON value of another kind. */
const nearGen =
	(json: WireJson): Gen<WireJson> =>
	(source) => {
		const other = source.draw(
			element<WireJson>([
				null,
				true,
				0,
				-0.5,
				1.5,
				2 ** 53,
				"",
				"0",
				"-0",
				"NaN",
				"Infinity",
				[],
				{}
			])
		)
		if (source.draw(int(0, 4)) === 0) {
			return other
		}
		if (typeof json === "string") {
			return source.draw(editGen(json))
		}
		if (typeof json === "number") {
			return json + source.draw(element([1, -1, 0.5, 2 ** 31, -(2 ** 31), 2 ** 15]))
		}
		if (isList(json)) {
			const items: ReadonlyArray<WireJson> = json
			const dropped = items.slice(1)
			const doubled = [...items, ...items.slice(0, 1)]
			const edited = Arr.map(items, (item, i) =>
				i === 0 && typeof item === "number"
					? item + 0.5
					: i === 0 && typeof item === "string"
						? `${item}x`
						: item
			)
			return source.draw(element<WireJson>([dropped, doubled, edited, [...items, 0]]))
		}
		if (typeof json === "object" && json !== null) {
			const record = trusted<{ readonly [member: string]: WireJson }>(json)
			return source.draw(
				element<WireJson>([
					{ start: record["end"] ?? null, end: record["start"] ?? null },
					{ ...record, extra: 0 },
					{ start: record["start"] ?? null }
				])
			)
		}
		return other
	}

/** The host door's spec of a wire spec (scalar/values/identity.ts CarrierSpec), a roster's codes its first codebook's. */
export const carrierSpecOf = (spec: WireCarrierSpec): CarrierSpec => {
	switch (spec.carrier) {
		case "int2":
		case "int4":
		case "int8":
		case "float4":
		case "float8":
		case "money":
		case "bool":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "text":
		case "sha256":
		case "tsvector":
		case "exactMoney":
			return { carrier: spec.carrier }
		case "exactInteger":
			return { carrier: "exactInteger", typmod: undefined }
		case "bytes":
			return { carrier: "bytes", refinement: everyBytea }
		case "numeric":
			return spec.numeric.kind === "typmod"
				? {
						carrier: "numeric",
						typmod: { precision: spec.numeric.precision, scale: spec.numeric.scale }
					}
				: {
						carrier: "numeric",
						typmod: undefined,
						bound: { digits: spec.numeric.digits, scale: spec.numeric.scale }
					}
		case "code": {
			const roster = Roster.of(succeeded(parseDeclaredName("Roster")), "ordered", spec.handles)
			return { carrier: "code", roster: codecOf(firstCodebook([roster]), roster), only: undefined }
		}
		case "bits": {
			const roster = Roster.of(succeeded(parseDeclaredName("Roster")), "ordered", spec.handles)
			return { carrier: "bits", roster: codecOf(firstCodebook([roster]), roster) }
		}
		case "range4":
		case "range8":
		case "rangeDate":
			return {
				carrier: spec.carrier,
				width: spec.width.kind === "fixed" ? BigInt(spec.width.units) : undefined
			}
		case "vector":
			return { carrier: "vector", dimensions: spec.dimensions }
		case "variant": {
			const roster = Roster.of(
				succeeded(parseDeclaredName("Roster")),
				"ordered",
				Arr.map(spec.arms, (arm) => arm.handle)
			)
			const codec = codecOf(firstCodebook([roster]), roster)
			const layout = variantLayout(
				spec.arms,
				codec.names,
				(f) => f.spec.carrier === "float4" || f.spec.carrier === "float8"
			)
			return {
				carrier: "variant",
				roster: codec,
				arms: new Map(
					Arr.map(layout, (arm) => [
						arm.handle,
						{
							fields: Arr.map(arm.fields, ({ field, ...place }) => ({
								...place,
								name: field.name,
								spec: armFieldSpecOf(carrierSpecOf(spelledBy(field.spec)))
							}))
						}
					])
				),
				attributes:
					1 +
					Arr.reduce(layout, 0, (n, arm) =>
						Arr.reduce(arm.fields, n, (k, f) => k + placeWidth[f.kind])
					)
			}
		}
	}
}

/** A host value as its one form compares it: an admitted bytes value by its bytes. */
export const hostForm = (value: unknown): unknown =>
	value instanceof AdmittedBytes ? value.bytes : value

/** The fault kinds a parse refusal names, each a WireFaultKind (wireFaults). */
export const isFault = (kind: string): boolean => Arr.some(wireFaults, (f) => f === kind)

/** A case, and JSON near its value's spelling (nearGen). */
export const nearCaseGen: Gen<WireCase & Readonly<{ near: WireJson }>> = (source) => {
	const c = source.draw(caseGen)
	return { ...c, near: source.draw(nearGen(encodeScalar(c.spec, c.value))) }
}

/** A numeric spec of a drawn typmod or bound, and a value of its type. */
/** A case of `carrier`: its spec and a value of it, as caseGen draws them. */
const carrierCaseGen =
	(carrier: WrittenCarrier): Gen<WireCase> =>
	(source) => {
		const spec = source.draw(specOf(carrier))
		return { spec, value: source.draw(valueOf(spec)) }
	}

/** A float of either width holding one of `values`. */
const floatCaseGen =
	(values: Arr.NonEmptyReadonlyArray<number>): Gen<WireCase> =>
	(source) => ({
		spec: { carrier: source.draw(element(["float4", "float8"] as const)) },
		value: source.draw(element(values))
	})

const numericCaseGen =
	(numeric: Gen<WireSpec<"numeric">["numeric"]>): Gen<WireCase> =>
	(source) => {
		const spec: WireCarrierSpec = { carrier: "numeric", numeric: source.draw(numeric) }
		return { spec, value: source.draw(valueOf(spec)) }
	}

/**
 * Every carrier's specs and values, aimed at each situation: each carrier's case; a numeric under a typmod of a scale
 * from 1 to its precision and a computed one; a float of NaN or an infinity, and of -0; a range of a fixed width; a
 * set of handles; a numeric of a negative scale, one whose scale passes its precision, and zero of a numeric below one:
 * a computed numeric whose integer digits and scale sum to none, whose every value is zero.
 */
export const caseSpace: Steered<WireCase, Feature> = steeredAt(caseGen, {
	"the carrier int2": carrierCaseGen("int2"),
	"the carrier int4": carrierCaseGen("int4"),
	"the carrier int8": carrierCaseGen("int8"),
	"the carrier numeric": carrierCaseGen("numeric"),
	"the carrier float4": carrierCaseGen("float4"),
	"the carrier float8": carrierCaseGen("float8"),
	"the carrier money": carrierCaseGen("money"),
	"the carrier bool": carrierCaseGen("bool"),
	"the carrier uuid": carrierCaseGen("uuid"),
	"the carrier date": carrierCaseGen("date"),
	"the carrier inet": carrierCaseGen("inet"),
	"the carrier cidr": carrierCaseGen("cidr"),
	"the carrier text": carrierCaseGen("text"),
	"the carrier bytes": carrierCaseGen("bytes"),
	"the carrier code": carrierCaseGen("code"),
	"the carrier bits": carrierCaseGen("bits"),
	"the carrier range4": carrierCaseGen("range4"),
	"the carrier range8": carrierCaseGen("range8"),
	"the carrier rangeDate": carrierCaseGen("rangeDate"),
	"the carrier vector": carrierCaseGen("vector"),
	"the carrier exactInteger": carrierCaseGen("exactInteger"),
	"the carrier exactMoney": carrierCaseGen("exactMoney"),
	"the carrier sha256": carrierCaseGen("sha256"),
	"the carrier variant": carrierCaseGen("variant"),
	"a numeric under a typmod": numericCaseGen((source) => {
		const precision = source.draw(int(1, 30))
		return { kind: "typmod", precision, scale: source.draw(int(1, precision)) }
	}),
	"a computed numeric": numericCaseGen((source) => {
		const digits = source.draw(int(0, 20))
		return { kind: "bound", digits, scale: source.draw(int(0, 10)) }
	}),
	"a float's NaN or infinity": floatCaseGen([
		Number.NaN,
		Number.POSITIVE_INFINITY,
		Number.NEGATIVE_INFINITY
	]),
	"a fixed-width range": (source): WireCase => {
		const endpoints = { range4: "int4", range8: "int8", rangeDate: "date" } as const
		const carrier = source.draw(element(["range4", "range8", "rangeDate"] as const))
		const spec: WireCarrierSpec = {
			carrier,
			width: { kind: "fixed", units: String(source.draw(int(1, 40))) },
			endpoint: { carrier: endpoints[carrier] }
		}
		return { spec, value: source.draw(valueOf(spec)) }
	},
	"a set of handles": carrierCaseGen("bits"),
	"a negative zero": floatCaseGen([-0]),
	"a negative scale": numericCaseGen((source) => ({
		kind: "typmod",
		precision: source.draw(int(1, 30)),
		scale: source.draw(int(-4, -1))
	})),
	"a scale past the precision": numericCaseGen((source) => {
		const precision = source.draw(int(1, 30))
		return { kind: "typmod", precision, scale: source.draw(int(precision + 1, 34)) }
	}),
	"zero of a numeric below one": numericCaseGen((source) => {
		const digits = source.draw(int(-3, -1))
		return { kind: "bound", digits, scale: source.draw(int(0, -digits)) }
	})
})

/** A handle no drawn roster holds (handlesGen's are h0 to h5). */
const foreignHandle = "unheld"

/** A caller's value off a spec's host values, with the fault the wire's `given` refuses it as and its feature. */
interface OffValue {
	readonly value: unknown
	readonly fault: WireFaultKind
	readonly feature: Feature
}

/**
 * The caller's values off `spec`'s host values that `value`, one of them, is a step from: a closed id's handle, a set
 * holding, or a variant tagged by, a handle no roster holds; a variant holding a member its arm has not; bytes over a
 * buffer made detached; and, of every carrier, a symbol, which is no host value of any.
 */
export const offValuesOf = (spec: WireCarrierSpec, value: unknown): ReadonlyArray<OffValue> => {
	const other: OffValue = {
		value: Symbol("off"),
		fault: "json",
		feature: "a caller's value of another host type"
	}
	switch (spec.carrier) {
		case "code":
			return [
				{
					value: foreignHandle,
					fault: "handle",
					feature: "a caller's value its spelling's handles hold not"
				},
				other
			]
		case "bits":
			return [
				{
					value: new Set([...(value instanceof Set ? value : []), foreignHandle]),
					fault: "handle",
					feature: "a caller's value its spelling's handles hold not"
				},
				other
			]
		case "variant":
			return [
				{
					value: { tag: foreignHandle },
					fault: "handle",
					feature: "a caller's value its spelling's handles hold not"
				},
				{
					value: { ...(isPlainRecord(value) ? value : {}), [foreignHandle]: 0 },
					fault: "members",
					feature: "a caller's variant of other members than its arm's"
				},
				other
			]
		case "bytes":
		case "sha256": {
			const detached = new Uint8Array(
				new ArrayBuffer(value instanceof Uint8Array ? value.length : 0)
			)
			detached.buffer.transfer()
			return [
				{ value: detached, fault: "json", feature: "a caller's bytes over a detached buffer" },
				other
			]
		}
		case "int2":
		case "int4":
		case "int8":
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
		case "range4":
		case "range8":
		case "rangeDate":
		case "vector":
		case "tsvector":
		case "exactInteger":
		case "exactMoney":
			return [other]
	}
}
