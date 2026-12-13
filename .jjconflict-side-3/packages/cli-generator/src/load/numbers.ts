import { regex } from "arkregex"
import { String as Str } from "effect"

/**
 * Where a value stands, as the loaders' unsafe-number rule (DOC-14/unsafe-integer) reads it: `data` under a
 * `const`, `default` or `enum` keyword, whose literals are values the generated CLI sends or compares; `opaque` under
 * `example` or `examples`, whose literals are never read; `nameMap` as the value of a keyword whose members are names
 * (`properties`, `responses`, `webhooks`, ...), so a member named `default` is a name, never the keyword; `schema`
 * everywhere else. `data` and `opaque` hold for everything beneath them. The JSON and the YAML loader both read a
 * value's mode through {@link memberMode} and {@link itemMode}, so a document and its YAML twin are judged alike.
 */
export type ValueMode = "data" | "nameMap" | "opaque" | "schema"

/** The mode of a document's root value. */
export const rootMode: ValueMode = "schema"

/** The keywords whose value has a mode of its own, by that mode; every other keyword's value is `schema`. */
const keywordModes: ReadonlyMap<string, Exclude<ValueMode, "schema">> = new Map([
	["$defs", "nameMap"],
	["additionalOperations", "nameMap"],
	["callbacks", "nameMap"],
	["const", "data"],
	["default", "data"],
	["definitions", "nameMap"],
	["dependentSchemas", "nameMap"],
	["encoding", "nameMap"],
	["enum", "data"],
	["example", "opaque"],
	["examples", "opaque"],
	["headers", "nameMap"],
	["links", "nameMap"],
	["mediaTypes", "nameMap"],
	["parameters", "nameMap"],
	["paths", "nameMap"],
	["pathItems", "nameMap"],
	["patternProperties", "nameMap"],
	["properties", "nameMap"],
	["requestBodies", "nameMap"],
	["responses", "nameMap"],
	["schemas", "nameMap"],
	["securitySchemes", "nameMap"],
	["variables", "nameMap"],
	["webhooks", "nameMap"]
])

/** The mode of an object member's value, from its object's mode and its key. */
export const memberMode = (object: ValueMode, key: string): ValueMode => {
	switch (object) {
		case "data":
		case "opaque":
			return object
		case "nameMap":
			return "schema"
		case "schema":
			return keywordModes.get(key) ?? "schema"
	}
}

/** The mode of an array item, from its array's mode: a name map's items are schemas, as its members are. */
export const itemMode = (array: ValueMode): ValueMode => (array === "nameMap" ? "schema" : array)

const largestSafeValue = 2 ** 53

const numberToken = regex(
	"^-?(?<int>[0-9]+)(?:\\.(?<frac>[0-9]+))?(?:[eE](?<exp>[+-]?[0-9]+))?$",
	"u"
)

const leadingZeros = regex("^0+", "u")

const trailingZeros = regex("0+$", "u")

interface Numeric {
	readonly digits: string
	readonly exponent: number
}

/**
 * The value as `digits * 10^exponent` with no leading or trailing zeros in `digits`; sign ignored.
 */
const decimalOf = (token: string): Numeric | undefined => {
	const groups = numberToken.exec(token)?.groups

	if (groups === undefined) {
		return undefined
	}

	const fraction = groups.frac ?? ""
	const all = Str.replace(leadingZeros, "")(`${groups.int}${fraction}`)
	const digits = Str.replace(trailingZeros, "")(all)
	const exponent = Number(groups.exp ?? "0") - fraction.length + (all.length - digits.length)

	return Str.isEmpty(digits) ? { digits: "", exponent: 0 } : { digits, exponent }
}

const sameDecimal = (left: Numeric, right: Numeric): boolean =>
	left.digits === right.digits && left.exponent === right.exponent

/**
 * A JSON number literal that does not survive parsing: not finite, an integer beyond 2^53, or a decimal whose digits
 * differ from the shortest decimal of the double it parses to. A text no JSON number literal spells is none.
 */
export const isUnsafeNumber = (token: string): boolean => {
	const written = decimalOf(token)

	if (written === undefined) {
		return false
	}

	const value = Math.abs(Number(token))
	const parsed = decimalOf(String(value))

	return (
		!Number.isFinite(value) ||
		value > largestSafeValue ||
		parsed === undefined ||
		!sameDecimal(written, parsed)
	)
}
