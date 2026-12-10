import { regex } from "arkregex"
import {
	Array as Arr,
	Effect,
	Formatter,
	Option,
	Predicate,
	Record as Rec,
	Result,
	String as Str,
	Struct
} from "effect"
import type { Schema, Stream } from "effect"
import { Headers, HttpBody, HttpClientRequest, UrlParams } from "effect/http"
import { flagSubject, requestSubject, UsageError } from "#domain/errors.ts"
import {
	JsonNull,
	JsonNumber,
	isJsonNumberText,
	isJsonObject,
	jsonText as writeJson
} from "#runtime/input.ts"
import type { Chosen, FormInput, SentType } from "#runtime/input.ts"
import * as Multipart from "#runtime/multipart.ts"
import type { MediaDeclaration } from "#runtime/negotiate.ts"
import type { ReadIssue, Reader } from "#runtime/read.ts"
import { encoder as utf8, loneSurrogate } from "#runtime/redact.ts"
import { isJsonFamily, mediaEssence } from "#runtime/sequential.ts"

/**
 * A value with a text form, or none. Integers outside the safe range arrive as digit strings and
 * are sent as given; a `JsonNumber` is a number sent as its digit text, never through a JS number.
 * `JsonNull` is a JSON `null`, RFC 6570 undefined: a `null` value sends nothing and a `null` member
 * or item is refused. A parameter the caller left out is its location's left-out descriptor, never a scalar.
 */
export type Scalar = string | number | boolean | JsonNull | JsonNumber

/**
 * An optional parameter's descriptor, as a generated builder reads its `Input` key: `sent`'s over the value the record
 * holds under `key`, or `leftOut`, the parameter's left-out descriptor, where the record leaves the key out. A
 * required parameter's key is always held, so its builder passes the value itself.
 */
export const stated = <I, K extends keyof I, P>(
	input: I,
	key: K,
	sent: (value: NonNullable<I[K]>) => P,
	leftOut: P
): P => {
	const value = input[key]

	return Predicate.isNotNullish(value) ? sent(value) : leftOut
}

/**
 * A parameter value: a scalar, an array of scalars, or an object with scalar members. Deeper
 * nesting has no style: a style constructor takes any `Nested` value, such as an object-schema
 * parameter's JSON, and refuses a member that is itself an object or array.
 */
export type Value = Scalar | readonly Scalar[] | { readonly [member: string]: Scalar }

/**
 * A value at any depth: what a `deepObject` parameter or Encoding entry may receive. Only the
 * bracket convention sends one deeper than `Value`; every other path refuses it.
 */
export type Nested = Scalar | readonly Nested[] | { readonly [member: string]: Nested }

/**
 * The text form of a defined value: array items and object members in document order.
 */
export type Text =
	| { readonly kind: "primitive"; readonly text: string }
	| { readonly kind: "array"; readonly items: readonly string[] }
	| {
			readonly kind: "object"
			readonly members: readonly (readonly [key: string, text: string])[]
	  }

export interface PathOptions {
	readonly allowReserved: boolean
	readonly explode: boolean
}

/**
 * A path parameter: plain data plus its expansion, which fails with `UsageError` instead of
 * throwing.
 */
export interface PathParameter {
	readonly expand: Effect.Effect<string, UsageError>
	readonly name: string
	readonly style: "label" | "matrix" | "simple"
}

/**
 * An expanded path template: the path only, with no origin and no query.
 */
export interface Path {
	readonly expand: Effect.Effect<string, UsageError>
	readonly template: string
}

type Refusal = Effect.Effect<never, UsageError>

/**
 * Messages name the parameter and the rule, never the value.
 */
const refuse = (message: string): Refusal =>
	Effect.fail(new UsageError({ subject: requestSubject, message }))

const scalarText = (name: string, value: Scalar): Effect.Effect<string | undefined, UsageError> => {
	if (value instanceof JsonNumber) {
		return isJsonNumberText(value.text)
			? Effect.succeed(value.text)
			: refuse(`parameter ${name} holds a number with no JSON text form`)
	}

	if (Predicate.isString(value)) {
		return loneSurrogate.test(value)
			? refuse(`parameter ${name} holds an unpaired surrogate, which has no UTF-8 form`)
			: Effect.succeed(value)
	}

	if (Predicate.isNumber(value)) {
		return Number.isFinite(value)
			? Effect.succeed(Formatter.formatJson(value))
			: refuse(`parameter ${name} holds a number with no JSON text form`)
	}

	if (Predicate.isBoolean(value)) {
		return Effect.succeed(String(value))
	}

	if (value instanceof JsonNull) {
		return Effect.undefined
	}

	return refuse(`parameter ${name} holds a value nested deeper than one level`)
}

/**
 * An array item or an object member that is itself `null` has no place in a list.
 */
const itemText = (name: string, value: Scalar): Effect.Effect<string, UsageError> =>
	Effect.filterOrElse(scalarText(name, value), Predicate.isNotUndefined, () =>
		refuse(`parameter ${name} holds an item with no text form`)
	)

const memberTexts = (name: string, value: { readonly [member: string]: Scalar }) =>
	Effect.forEach(Rec.toEntries(value), ([key, member]) =>
		Effect.zip(itemText(name, key), itemText(name, member))
	)

const isList = (value: Value): value is readonly Scalar[] => Arr.isArray<Value>(value)

const isNestedList = (value: Nested): value is readonly Nested[] => Arr.isArray<Nested>(value)

const isScalar = (value: Nested): value is Scalar =>
	value instanceof JsonNumber || value instanceof JsonNull || !Predicate.isObjectOrArray(value)

/**
 * A value an RFC 6570 style can expand: a scalar, or an array or object of scalars.
 */
const isFlat = (value: Nested): value is Value =>
	isScalar(value) || Arr.every(isNestedList(value) ? value : Rec.values(value), isScalar)

/**
 * A value an RFC 6570 style expands, or the refusal of a member that is an object or array.
 */
const flatOf = (name: string, value: Nested): Effect.Effect<Value, UsageError> =>
	isFlat(value)
		? Effect.succeed(value)
		: refuse(`parameter ${name} holds a value nested deeper than one level`)

const describe = (name: string, value: Value): Effect.Effect<Text | undefined, UsageError> => {
	if (isList(value)) {
		return value.length === 0
			? Effect.undefined
			: Effect.map(
					Effect.forEach(value, (item) => itemText(name, item)),
					(items): Text => ({ items, kind: "array" })
				)
	}

	if (!isScalar(value)) {
		return Effect.map(memberTexts(name, value), (members): Text | undefined =>
			members.length === 0 ? undefined : { kind: "object", members }
		)
	}

	return Effect.map(scalarText(name, value), (text): Text | undefined =>
		text === undefined ? undefined : { kind: "primitive", text }
	)
}

/**
 * Type to text (design 6.1): numbers as shortest JSON text, booleans as `true` and `false`.
 * `null`, an empty array and an empty object are RFC 6570 undefined, which a required parameter
 * refuses. A `null` member and a `null` item are refused. A lone surrogate is refused everywhere, so no later encoding path
 * sees one.
 */
export const toText = (
	name: string,
	value: Value,
	required: boolean
): Effect.Effect<Text | undefined, UsageError> =>
	Effect.gen(function* conversion() {
		const text = yield* describe(name, value)

		if (text === undefined && required) {
			return yield* refuse(`parameter ${name} is required and has no value`)
		}

		return text
	})

const percentTriplet: Readonly<RegExp> = regex("%[0-9A-Fa-f]{2}", "u")

/**
 * The characters of RFC 3986 unreserved that `encodeURIComponent` leaves alone though RFC 3986
 * reserves them, each with its percent triplet.
 */
const subDelimiterTriplets: ReadonlyArray<readonly [string, string]> = [
	["!", "%21"],
	["'", "%27"],
	["(", "%28"],
	[")", "%29"],
	["*", "%2A"]
]

/**
 * Everything outside RFC 3986 unreserved. `encodeURIComponent` leaves `!'()*` alone.
 */
const encodeUnreserved = (text: string): string =>
	Arr.reduce(subDelimiterTriplets, encodeURIComponent(text), (encoded, [character, triplet]) =>
		Str.replaceAll(character, triplet)(encoded)
	)

/**
 * Reserved characters a path expansion may pass under `allowReserved`: `/`, `?` and `#` are always
 * encoded (3.2.1 path templating).
 */
const pathReserved = ":[]@!$&'()*+,;="

/**
 * Reserved characters a form-urlencoded value may pass under `allowReserved`: RFC 3986 reserved
 * less the form delimiters `&`, `=` and `+` and the fragment start `#`, which stay encoded.
 */
const formReserved = ":/?[]@!$'()*,;"

/**
 * Reserved characters a query value may pass under `allowReserved`: `formReserved` less `'`, which
 * `fetch` always sends as `%27` in an http(s) query (a platform limit, D-OC7). Effect's
 * `HttpClient` parses every request URL with `new URL`, so encoding it here keeps this output equal
 * to the wire, as `queryWireForm` does. A form body is not parsed as a URL, so it keeps `'`.
 */
const queryReserved = Str.replace("'", "")(formReserved)

/**
 * One token of a value an encoder reads under `allowReserved`: a percent triplet or one code point.
 */
const encoderToken = regex("%[0-9A-Fa-f]{2}|[\\S\\s]", "gu")

/**
 * The tokens of `text` in order, each through `encode`.
 */
const tokensThrough = (text: string, encode: (token: string) => string): string =>
	Arr.join(
		Arr.map(Arr.fromIterable(Str.matchAll(encoderToken)(text)), ([token]) => encode(token)),
		""
	)

const encoder =
	(allowReserved: boolean, passed: string) =>
	(text: string): string =>
		allowReserved
			? tokensThrough(text, (token) =>
					percentTriplet.test(token) || Str.includes(token)(passed)
						? token
						: encodeUnreserved(token)
				)
			: encodeUnreserved(text)

type PathStyle = PathParameter["style"]

/**
 * Delimiters the style emits unencoded: an item or member containing one cannot be told apart from
 * the delimiter after expansion (design 6.1 runtime refusals).
 */
const ambiguousDelimiters = (
	style: PathStyle,
	text: Text,
	options: PathOptions
): readonly string[] => {
	const exploded = options.explode
	const reserved = options.allowReserved

	if (style === "simple") {
		return reserved ? [",", ...(exploded && text.kind === "object" ? ["="] : [])] : []
	}

	if (style === "label") {
		return [...(exploded ? ["."] : []), ...(reserved ? [",", "="] : [])]
	}

	return reserved ? [";", ",", "="] : []
}

const parts = (text: Text): readonly string[] => {
	if (text.kind === "primitive") {
		return []
	}

	return text.kind === "array" ? text.items : Arr.flatten(text.members)
}

const checkDelimiters = (name: string, style: PathStyle, text: Text, options: PathOptions) => {
	const banned = ambiguousDelimiters(style, text, options)
	const clash = Arr.some(parts(text), (part) =>
		Arr.some(banned, (delimiter) => Str.includes(delimiter)(part))
	)

	return clash
		? refuse(`parameter ${name} holds a character its ${style} expansion would leave ambiguous`)
		: Effect.void
}

const assignment = (key: string, text: string) => (text === "" ? `;${key}` : `;${key}=${text}`)

const encodeText = (text: Text, encode: (text: string) => string): Text => {
	if (text.kind === "primitive") {
		return { kind: "primitive", text: encode(text.text) }
	}

	if (text.kind === "array") {
		return { items: Arr.map(text.items, (item) => encode(item)), kind: "array" }
	}

	return {
		kind: "object",
		members: Arr.map(text.members, ([key, member]) => [encode(key), encode(member)] as const)
	}
}

/**
 * The `separator`-joined form of every non-exploded expansion.
 */
const flat = (text: Text, separator: string) => {
	if (text.kind === "primitive") {
		return text.text
	}

	return Arr.join(text.kind === "array" ? text.items : Arr.flatten(text.members), separator)
}

const expandMatrix = (name: string, text: Text, explode: boolean) => {
	if (explode && text.kind === "array") {
		return Arr.join(
			Arr.map(text.items, (item) => assignment(name, item)),
			""
		)
	}

	if (explode && text.kind === "object") {
		return Arr.join(
			Arr.map(text.members, ([key, member]) => assignment(key, member)),
			""
		)
	}

	return assignment(name, flat(text, ","))
}

const expandLabel = (text: Text, explode: boolean) => {
	if (explode && text.kind === "array") {
		return `.${Arr.join(text.items, ".")}`
	}

	if (explode && text.kind === "object") {
		return `.${Arr.join(
			Arr.map(text.members, ([key, member]) => `${key}=${member}`),
			"."
		)}`
	}

	return `.${flat(text, ",")}`
}

const compose = (
	style: PathStyle,
	name: string,
	raw: Text,
	explode: boolean,
	encode: (text: string) => string
) => {
	const text = encodeText(raw, encode)

	if (style === "label") {
		return expandLabel(text, explode)
	}

	if (style === "matrix") {
		return expandMatrix(encodeUnreserved(name), text, explode)
	}

	return explode && text.kind === "object"
		? Arr.join(
				Arr.map(text.members, ([key, member]) => `${key}=${member}`),
				","
			)
		: flat(text, ",")
}

/**
 * A path style's constructor. Only a matrix expansion emits the name, so only its name is refused
 * for a lone surrogate.
 */
const styled =
	(style: PathStyle) =>
	(name: string, value: Nested, options: PathOptions): PathParameter => ({
		expand: Effect.gen(function* styleExpansion() {
			if (style === "matrix" && loneSurrogate.test(name)) {
				return yield* refuse("a matrix parameter has a name with no UTF-8 form")
			}

			const flatValue = yield* flatOf(name, value)
			const text = yield* toText(name, flatValue, true)

			if (text === undefined) {
				return yield* refuse(`parameter ${name} is required and has no value`)
			}

			yield* checkDelimiters(name, style, text, options)

			return compose(
				style,
				name,
				text,
				options.explode,
				encoder(options.allowReserved, pathReserved)
			)
		}),
		name,
		style
	})

/**
 * RFC 6570 `{name}`.
 */
export const simple = styled("simple")

/**
 * RFC 6570 `{.name}`.
 */
export const label = styled("label")

/**
 * RFC 6570 `{;name}`.
 */
export const matrix = styled("matrix")

const placeholder = regex("\\{([^{}]*)\\}", "u")

const encodedDot: Readonly<RegExp> = regex("%2e", "giu")

const dotSegment = (segment: string) => {
	const decoded = Str.replaceAll(encodedDot, ".")(segment)

	return decoded === "." || decoded === ".."
}

/**
 * A path template with its parameters. Expansion fails with `UsageError` for a placeholder with no
 * parameter, a parameter with no placeholder, a repeated parameter name, any parameter refusal, a
 * parameter that expands to nothing (an empty simple expansion would collapse its segment; matrix
 * and label never expand to ""), and a `.` or `..` segment in the result (percent-encoded forms included, since servers and the
 * WHATWG parser normalize them away).
 */
export const path = (template: string, parameters: readonly PathParameter[]): Path => ({
	expand: Effect.gen(function* pathExpansion() {
		const names = Arr.map(parameters, (parameter) => parameter.name)

		if (new Set(names).size !== names.length) {
			return yield* refuse(`path ${template} has two parameters with one name`)
		}

		const expansions = new Map<string, string>()

		for (const parameter of parameters) {
			const expansion = yield* parameter.expand

			if (expansion === "") {
				return yield* refuse(`path parameter ${parameter.name} expands to nothing`)
			}

			expansions.set(parameter.name, expansion)
		}

		const used = new Set<string>()
		const pieces = Str.split(placeholder)(template)
		let expanded = ""

		for (const [index, piece] of pieces.entries()) {
			if (index % 2 === 0) {
				expanded += piece
			} else {
				const value = expansions.get(piece)

				if (value === undefined) {
					return yield* refuse(`path ${template} has a placeholder with no parameter`)
				}

				used.add(piece)
				expanded += value
			}
		}

		if (used.size !== names.length) {
			return yield* refuse(`path ${template} has a parameter with no placeholder`)
		}

		if (Arr.some(Str.split("/")(expanded), dotSegment)) {
			return yield* refuse(`path ${template} expands to a dot segment`)
		}

		return expanded
	}),
	template
})

type QueryStyle = "deepObject" | "form" | "pipeDelimited" | "spaceDelimited"

export interface QueryOptions {
	readonly allowReserved: boolean
	/**
	 * `deepObject` only: send nested values in the bracket convention (design 6.1, D-OQ1 (b)). True
	 * only by the author config's `nonStandard.deepObjectBrackets`; false is strict.
	 */
	readonly brackets: boolean
	readonly explode: boolean
	readonly required: boolean
	/**
	 * `deepObject` only: send a scalar value as one `name=value` pair by the type-to-text rule
	 * (design 6.1 Scalar switch). True only by the author config's `nonStandard.deepObjectScalars`;
	 * false is strict, and a scalar is refused.
	 */
	readonly scalars: boolean
}

/**
 * What a parameter's expansion sends: nothing (`Unsent`), or its text (`Sent`), a query parameter's pairs, a header's
 * value or a cookie's pairs.
 */
export type Expansion =
	| { readonly _tag: "Unsent" }
	| { readonly _tag: "Sent"; readonly text: string }

/** An expansion that sends nothing. */
export const unsent: Expansion = { _tag: "Unsent" }

/** An expansion that sends `text`. */
export const sentText = (text: string): Expansion => ({ _tag: "Sent", text })

/** The texts of the expansions that send one, in order. */
const sentTexts = (expansions: readonly Expansion[]): readonly string[] =>
	Arr.flatMap(expansions, (expansion) => (expansion._tag === "Sent" ? [expansion.text] : []))

/**
 * A query parameter: plain data plus its expansion, which fails with `UsageError` instead of
 * throwing. The expansion is the encoded pairs joined by `&`, or nothing.
 */
export interface QueryParameter {
	readonly expand: Effect.Effect<Expansion, UsageError>
	readonly name: string
	readonly style: QueryStyle | "content" | "querystring"
}

/**
 * Delimiters the style emits as `%20` or `%7C` or leaves unencoded: an item containing one cannot
 * be told apart from the delimiter after expansion. Exploded values repeat the name, so they have
 * none.
 */
const queryDelimiter = (
	style: QueryStyle,
	text: Text,
	options: Pick<QueryOptions, "allowReserved" | "explode">
): string | undefined => {
	if (options.explode || text.kind === "primitive") {
		return undefined
	}

	if (style === "spaceDelimited") {
		return " "
	}

	if (style === "pipeDelimited") {
		return "|"
	}

	return style === "form" && options.allowReserved ? "," : undefined
}

/**
 * Under `allowReserved` a percent triplet passes unchanged, so one that spells the joiner is
 * byte-identical to it.
 */
const encodedDelimiters: Readonly<Partial<Record<QueryStyle, string>>> = {
	pipeDelimited: "%7C",
	spaceDelimited: "%20"
}

const bracketInKey: Readonly<RegExp> = regex("[[\\]]", "u")

/**
 * A deepObject member key holding `[` or `]` writes a name whose encoded bracket equals the
 * encoded delimiter, so a single decoding pass cannot tell the key from the path.
 */
const refuseBracketKey = (name: string) =>
	refuse(`parameter ${name} has a member name with [ or ], which deepObject would leave ambiguous`)

const checkQueryDelimiter = (
	name: string,
	style: QueryStyle,
	text: Text,
	options: Pick<QueryOptions, "allowReserved" | "explode">
) => {
	if (style === "deepObject" && text.kind === "object") {
		return Arr.some(text.members, ([member]) => bracketInKey.test(member))
			? refuseBracketKey(name)
			: Effect.void
	}

	const banned = queryDelimiter(style, text, options)
	const encoded = options.allowReserved ? encodedDelimiters[style] : undefined
	const clash =
		banned !== undefined &&
		Arr.some(
			parts(text),
			(part) =>
				Str.includes(banned)(part) ||
				(encoded !== undefined && Str.includes(encoded)(Str.toUpperCase(part)))
		)

	return clash
		? refuse(`parameter ${name} holds a character its ${style} expansion would leave ambiguous`)
		: Effect.void
}

/**
 * How a query string or a form body writes pairs: names, values, and the joiner of each style's
 * non-exploded value. Names are always strictly encoded; `allowReserved` is for values only.
 */
interface PairCodec {
	readonly joiners: Readonly<Record<QueryStyle, string>>
	readonly name: (text: string) => string
	readonly value: (text: string) => string
}

const queryCodec = (allowReserved: boolean): PairCodec => ({
	joiners: { deepObject: ",", form: ",", pipeDelimited: "%7C", spaceDelimited: "%20" },
	name: encodeUnreserved,
	value: encoder(allowReserved, queryReserved)
})

const composePairs = (
	style: QueryStyle,
	name: string,
	raw: Text,
	explode: boolean,
	codec: PairCodec
): readonly string[] => {
	const key = codec.name(name)
	const text = encodeText(raw, codec.value)

	if (raw.kind === "object" && style === "deepObject") {
		return Arr.map(
			raw.members,
			([member, memberText]) => `${codec.name(`${name}[${member}]`)}=${codec.value(memberText)}`
		)
	}

	if (explode && text.kind === "array") {
		return Arr.map(text.items, (item) => `${key}=${item}`)
	}

	if (explode && raw.kind === "object") {
		return Arr.map(
			raw.members,
			([member, memberText]) => `${codec.name(member)}=${codec.value(memberText)}`
		)
	}

	return [`${key}=${flat(text, codec.joiners[style])}`]
}

type Leaf = readonly [keys: readonly string[], text: string]

/**
 * Every leaf below `value` with its path of member names and indexes, in document order. A `null`
 * member, a `null` item and a lone surrogate are refused. The walk is an Effect, whose fiber keeps its own stack, so a value as deep as
 * the operator gives it is walked.
 */
const bracketLeaves = (
	name: string,
	value: Nested,
	keys: readonly string[]
): Effect.Effect<readonly Leaf[], UsageError> =>
	Effect.gen(function* bracketWalk() {
		if (isScalar(value)) {
			const text = yield* itemText(name, value)

			return [[keys, text]]
		}

		const children: readonly (readonly [string, Nested])[] = isNestedList(value)
			? Arr.map(value, (item, index) => [String(index), item] as const)
			: Rec.toEntries(value)
		const leaves: Leaf[] = []

		for (const [key, child] of children) {
			if (bracketInKey.test(key) && !isNestedList(value)) {
				return yield* refuseBracketKey(name)
			}

			const keyText = yield* itemText(name, key)
			const below = yield* bracketLeaves(name, child, [...keys, keyText])
			for (const leaf of below) {
				leaves.push(leaf)
			}
		}

		return leaves
	})

/**
 * The bracket convention (design 6.1, D-OQ1 (b)): each leaf at path `k1 … kn` becomes
 * `name[k1]…[kn]=v`, the whole name encoded as the one-level form encodes it. `undefined` when the
 * value sends no pair. Two leaves whose names encode alike are refused: a server cannot tell them
 * apart.
 */
const bracketPairs = (
	name: string,
	value: Nested,
	codec: PairCodec
): Effect.Effect<readonly string[] | undefined, UsageError> =>
	Effect.gen(function* bracketExpansion() {
		if (isScalar(value)) {
			return value instanceof JsonNull
				? undefined
				: yield* refuse(`parameter ${name} is not an object or array, which brackets require`)
		}

		const leaves = yield* bracketLeaves(name, value, [])
		const named = Arr.map(leaves, ([keys, text]) => ({
			name: codec.name(
				`${name}${Arr.join(
					Arr.map(keys, (key) => `[${key}]`),
					""
				)}`
			),
			text
		}))

		if (new Set(Arr.map(named, (leaf) => leaf.name)).size !== named.length) {
			return yield* refuse(`parameter ${name} sends two leaves with one bracketed name`)
		}

		return named.length === 0
			? undefined
			: Arr.map(named, (leaf) => `${leaf.name}=${codec.value(leaf.text)}`)
	})

/**
 * Whether `deepObject` takes this value through the bracket convention: an object or array under
 * `brackets`, but not a scalar the scalar switch sends as one pair.
 */
const bracketed = (style: QueryStyle, value: Nested, brackets: boolean, scalars: boolean) =>
	style === "deepObject" && brackets && !(scalars && isScalar(value))

/**
 * `deepObject` sends an object, or a scalar when the scalar switch is set.
 */
const deepObjectTakes = (text: Text, scalars: boolean) =>
	text.kind === "object" || (scalars && text.kind === "primitive")

/**
 * A query parameter whose value is RFC 6570 undefined (`null`, an empty list or object): an optional one sends nothing
 * and a required one is refused.
 */
const undefinedValue = (
	name: string,
	options: { readonly required: boolean }
): Effect.Effect<Expansion, UsageError> =>
	options.required
		? refuse(`parameter ${name} is required and has no value`)
		: Effect.succeed(unsent)

/** A query or query content parameter's name check: one with no UTF-8 form is refused. */
const queryName = (name: string): Effect.Effect<void, UsageError> =>
	loneSurrogate.test(name) ? refuse(`parameter ${name} has a name with no UTF-8 form`) : Effect.void

const queryStyled =
	(style: QueryStyle) =>
	(name: string, value: Nested, options: QueryOptions): QueryParameter => ({
		expand: Effect.gen(function* queryExpansion() {
			yield* queryName(name)

			if (bracketed(style, value, options.brackets, options.scalars)) {
				const pairs = yield* bracketPairs(name, value, queryCodec(options.allowReserved))

				return pairs === undefined
					? yield* undefinedValue(name, options)
					: sentText(Arr.join(pairs, "&"))
			}

			if (!isFlat(value)) {
				return yield* refuse(`parameter ${name} holds a value nested deeper than one level`)
			}

			const text = yield* toText(name, value, false)

			if (text === undefined) {
				return yield* undefinedValue(name, options)
			}

			if (style === "deepObject" && !deepObjectTakes(text, options.scalars)) {
				return yield* refuse(`parameter ${name} is not an object, which deepObject requires`)
			}

			yield* checkQueryDelimiter(name, style, text, options)

			return sentText(
				Arr.join(
					composePairs(style, name, text, options.explode, queryCodec(options.allowReserved)),
					"&"
				)
			)
		}),
		name,
		style
	})

type QueryExpansion = (name: string, value: Nested, options: QueryOptions) => QueryParameter

/**
 * An optional query or query content parameter the caller left out: its name checked as its constructor checks it,
 * then nothing sent.
 */
export const queryLeftOut = (name: string, style: QueryStyle | "content"): QueryParameter => ({
	expand: Effect.as(queryName(name), unsent),
	name,
	style
})

/**
 * Query `form`: RFC 6570 `{?name}` and `{?name*}`.
 */
export const form: QueryExpansion = queryStyled("form")

/**
 * Query `spaceDelimited`: a non-exploded list joined by an encoded space.
 */
export const spaceDelimited: QueryExpansion = queryStyled("spaceDelimited")

/**
 * Query `pipeDelimited`: a non-exploded list joined by an encoded pipe.
 */
export const pipeDelimited: QueryExpansion = queryStyled("pipeDelimited")

/**
 * Query `deepObject`: an object with scalar members as `name[key]=value`, brackets encoded.
 * `explode` has no effect. A deeper value is refused unless `brackets` is set; then any object or
 * array is sent in the bracket convention. A scalar is refused unless `scalars` is set; then it is
 * one `name=value` pair.
 */
export const deepObject = queryStyled("deepObject")

export interface HeaderOptions {
	readonly explode: boolean
	readonly required: boolean
}

/**
 * A header parameter: plain data plus its expansion, which fails with `UsageError` instead of
 * throwing. The expansion is the value text, or nothing.
 */
export interface HeaderParameter {
	readonly expand: Effect.Effect<Expansion, UsageError>
	readonly name: string
	readonly style: "content" | "simple"
}

/**
 * RFC 9110 `token`.
 */
const headerToken: Readonly<RegExp> = regex("^[\\w!#$%&'*+.^`|~-]+$", "u")

const headerLineBreak: Readonly<RegExp> = regex("[\n\r]", "u")

const edgeSpace: Readonly<RegExp> = regex("^[\t ]|[\t ]$", "u")

/**
 * Any code point above U+00FF: a header field carries one byte per character, so it has no form.
 */
const wideCodePoint: Readonly<RegExp> = regex("[\\u{100}-\\u{10FFFF}]", "u")

/**
 * The part of the header-value rule that credentials and parameters share: CR, LF, NUL and a code
 * point above U+00FF. They differ on edge whitespace, so each caller adds its own edge rule
 * (`edgeSpace` here, `trim` for a credential).
 */
export const headerValueBreaks = (text: string): boolean =>
	headerLineBreak.test(text) || Str.includes("\u0000")(text) || wideCodePoint.test(text)

/**
 * A header value, or a media type that becomes one, that no header can carry unchanged (RFC 9110
 * 5.5): CR, LF, NUL, leading or trailing tab or space and a code point above U+00FF.
 */
const unsafeHeaderText = (text: string) => headerValueBreaks(text) || edgeSpace.test(text)

const headerTexts = (text: Text): readonly string[] =>
	text.kind === "primitive" ? [text.text] : parts(text)

/**
 * `,` inside an item or member cannot be told from the separator, and `=` inside an exploded
 * object key cannot be told from the pair delimiter, because header text is never percent-encoded.
 */
const headerAmbiguity = (text: Text, explode: boolean): readonly string[] => {
	if (text.kind === "primitive") {
		return []
	}

	const keys = explode && text.kind === "object" ? Arr.map(text.members, ([key]) => key) : []

	return [...Arr.filter(parts(text), Str.includes(",")), ...Arr.filter(keys, Str.includes("="))]
}

/** A header parameter's name check: one that is not an RFC 9110 token is refused. */
const headerName = (name: string): Effect.Effect<void, UsageError> =>
	headerToken.test(name)
		? Effect.void
		: refuse("a header parameter has a name that is not an RFC 9110 token")

/**
 * An optional header or header content parameter the caller left out, or a part header the operator did not set: its
 * name checked as its constructor checks it, then no header line.
 */
export const headerLeftOut = (name: string, style: HeaderParameter["style"]): HeaderParameter => ({
	expand: Effect.as(headerName(name), unsent),
	name,
	style
})

/**
 * Header `simple` (RFC 6570 `{name}`, `{name*}`) with no percent-encoding in any line.
 */
export const header = (name: string, value: Nested, options: HeaderOptions): HeaderParameter => ({
	expand: Effect.gen(function* headerExpansion() {
		yield* headerName(name)

		const flatValue = yield* flatOf(name, value)
		const text = yield* toText(name, flatValue, options.required)

		if (text === undefined) {
			return unsent
		}

		if (Arr.some(headerTexts(text), unsafeHeaderText)) {
			return yield* refuse(`header ${name} holds a value no header line can carry unchanged`)
		}

		if (headerAmbiguity(text, options.explode).length > 0) {
			return yield* refuse(`header ${name} holds a character its simple expansion leaves ambiguous`)
		}

		return sentText(compose("simple", name, text, options.explode, (raw) => raw))
	}),
	name,
	style: "simple"
})

export interface CookieOptions {
	readonly allowReserved: boolean
	readonly explode: boolean
	/**
	 * The OpenAPI line the parameter comes from.
	 */
	readonly line: "3.0" | "3.1" | "3.2"
	readonly required: boolean
	readonly style: "cookie" | "form"
}

/**
 * A cookie parameter: plain data plus its expansion, which fails with `UsageError` instead of
 * throwing. The expansion is the pairs for one `Cookie` header joined by `; `, or nothing.
 */
export interface CookieParameter {
	readonly expand: Effect.Effect<Expansion, UsageError>
	readonly name: string
	readonly style: "content" | "cookie" | "form"
}

/**
 * RFC 6265 `cookie-octet`: `%x21 / %x23-2B / %x2D-3A / %x3C-5B / %x5D-7E`.
 */
export const cookieOctets: Readonly<RegExp> = regex(
	"^[\\u0021\\u0023-\\u002B\\u002D-\\u003A\\u003C-\\u005B\\u005D-\\u007E]*$",
	"u"
)

/**
 * Reserved characters a 3.2 `form` cookie value may pass under `allowReserved`: RFC 3986 reserved
 * less `,` and `;`, the two reserved characters outside `cookie-octet` (Appendix D.1).
 */
const cookieReserved = ":/?#[]@!$&'()*+="

const cookieAssignment = (key: string, text: string) => `${key}=${text}`

const composeCookie = (name: string, text: Text, explode: boolean): string => {
	if (explode && text.kind === "array") {
		return Arr.join(
			Arr.map(text.items, (item) => cookieAssignment(name, item)),
			"; "
		)
	}

	if (explode && text.kind === "object") {
		return Arr.join(
			Arr.map(text.members, ([key, member]) => cookieAssignment(key, member)),
			"; "
		)
	}

	return cookieAssignment(name, flat(text, ","))
}

/** A cookie or cookie content parameter's name check: one that is not an RFC 6265 token is refused. */
const cookieName = (name: string): Effect.Effect<void, UsageError> =>
	headerToken.test(name)
		? Effect.void
		: refuse("a cookie parameter has a name that is not an RFC 6265 token")

/**
 * A styled cookie parameter's checks before its value: its name, then its style and `explode` against its line.
 */
const cookieStyle = (name: string, options: CookieOptions): Effect.Effect<void, UsageError> =>
	Effect.gen(function* cookieStyleCheck() {
		yield* cookieName(name)

		if (options.style === "cookie" && options.line !== "3.2") {
			return yield* refuse(`parameter ${name} uses style cookie, which only 3.2 has`)
		}

		if (options.line === "3.2" && !options.explode) {
			return yield* refuse(`parameter ${name} sets explode false, which 3.2 forbids for a cookie`)
		}
	})

/**
 * An optional styled cookie parameter the caller left out: its name, style and `explode` checked as `cookie` checks
 * them, then no pair.
 */
export const cookieLeftOut = (name: string, options: CookieOptions): CookieParameter => ({
	expand: Effect.as(cookieStyle(name, options), unsent),
	name,
	style: options.style
})

/**
 * A cookie parameter. 3.0 and 3.1 `form` and 3.2 `form` encode as RFC 6570 does (only 3.2 honors
 * `allowReserved`), and any array or object is refused, exploded or not (PRM-34, "always
 * incorrect"). 3.2 `cookie` sends the text as given and refuses a value outside `cookie-octet`. 3.2
 * refuses `explode: false`, and `cookie` exists only on 3.2.
 */
export const cookie = (name: string, value: Nested, options: CookieOptions): CookieParameter => ({
	expand: Effect.gen(function* cookieExpansion() {
		yield* cookieStyle(name, options)

		const flatValue = yield* flatOf(name, value)
		const text = yield* toText(name, flatValue, options.required)

		if (text === undefined) {
			return unsent
		}

		if (options.style === "cookie") {
			const keys = text.kind === "object" ? Arr.map(text.members, ([key]) => key) : []

			if (Arr.some(keys, (key) => !headerToken.test(key))) {
				return yield* refuse(`parameter ${name} holds a member name that is not an RFC 6265 token`)
			}

			if (Arr.some(headerTexts(text), (part) => !cookieOctets.test(part))) {
				return yield* refuse(`parameter ${name} holds a character outside RFC 6265 cookie-octet`)
			}

			return sentText(composeCookie(name, text, options.explode))
		}

		if (text.kind !== "primitive") {
			return yield* refuse(
				`parameter ${name} is an array or object, which a form cookie cannot carry (OAS Appendix D)`
			)
		}

		return sentText(
			composeCookie(
				name,
				encodeText(text, encoder(options.line === "3.2" && options.allowReserved, cookieReserved)),
				options.explode
			)
		)
	}),
	name,
	style: options.style
})

/**
 * A JSON value the runtime reads and writes: a scalar, a `JsonNumber` (a number kept as its digit text, which every
 * encoder writes unchanged), `JsonNull`, or an array or object of them. What a parse revives, a field flag holds and a
 * serializer writes are each one (input.ts), and a generated package's JSON-typed fields are typed by it.
 */
export type Json =
	| string
	| number
	| boolean
	| JsonNull
	| JsonNumber
	| readonly Json[]
	| { readonly [member: string]: Json }

/** A JSON object of the runtime's values. */
export type JsonObject = Readonly<Record<string, Json>>

const isJsonScalar = (value: Json): value is Exclude<Json, object> | JsonNumber | JsonNull =>
	value instanceof JsonNumber ||
	value instanceof JsonNull ||
	(!Predicate.isObject(value) && !Arr.isArray<Json>(value))

/**
 * A request body: a JSON or text value, or a binary stream that is already an `HttpBody` (a
 * `FileBody` file or stdin).
 */
export type Body = Json | HttpBody.HttpBody

/**
 * A request body and its media type: plain data plus its evaluation, which fails with `UsageError`
 * instead of throwing. A `Declared` body is sent under `mediaType`; an `Owned` one under its own
 * `Content-Type`: a multipart body's carries the boundary its writer chose.
 */
export interface RequestBody {
	readonly _tag: "Declared" | "Owned"
	readonly expand: Effect.Effect<HttpBody.HttpBody, UsageError>
	readonly mediaType: string
}

/** The body of a request that sends none: an operation that declares no request body. */
export interface NoBody {
	readonly _tag: "NoBody"
}

/** No request body. */
export const noBody: NoBody = { _tag: "NoBody" }

/**
 * Whether `mediaType` is JSON media: `application/json` or a `+json` suffix, parameters and case
 * ignored. A body or `content` value under it is written as JSON text.
 */
export const isJsonMedia: (mediaType: string) => boolean = isJsonFamily

/**
 * Whether `value` holds a number `JSON.stringify` cannot write as given: a non-finite number, which
 * it turns into `null`, or a `JsonNumber` whose text is not a JSON number.
 */
const hasUnwritableNumber = (value: Json): boolean => {
	if (value instanceof JsonNumber) {
		return !isJsonNumberText(value.text)
	}

	if (Predicate.isNumber(value)) {
		return !Number.isFinite(value)
	}

	if (Arr.isArray<Json>(value)) {
		return Arr.some(value, hasUnwritableNumber)
	}

	return isJsonObject(value) && Arr.some(Rec.values(value), hasUnwritableNumber)
}

/**
 * Compact JSON text, with a `JsonNumber` written as its digit text (`Input.jsonText`). `subject`
 * names the body, parameter or property in a refusal. The walk refuses every number JSON cannot
 * carry first, so the text is written whole.
 */
const jsonText = (subject: string, value: Json): Effect.Effect<string, UsageError> =>
	hasUnwritableNumber(value)
		? refuse(`${subject} holds a number with no JSON text form`)
		: Effect.succeed(writeJson(value))

const bodyOf = (mediaType: string, value: Body) =>
	Effect.gen(function* bodyEvaluation() {
		if (mediaType === "" || unsafeHeaderText(mediaType)) {
			return yield* refuse("the request media type is not a valid header value")
		}

		if (HttpBody.isHttpBody(value)) {
			return value
		}

		if (isJsonMedia(mediaType)) {
			const text = yield* jsonText("the body", value)

			return HttpBody.text(text, mediaType)
		}

		if (!Predicate.isString(value)) {
			return yield* refuse("a body for a non-JSON media type must be text or a binary stream")
		}

		if (loneSurrogate.test(value)) {
			return yield* refuse("the body holds an unpaired surrogate, which has no UTF-8 form")
		}

		return HttpBody.text(value, mediaType)
	})

/**
 * The body for `mediaType`. `Content-Type` is set from `mediaType` by `request` and nowhere else.
 */
export const body = (mediaType: string, value: Body): RequestBody => ({
	_tag: "Declared",
	expand: bodyOf(mediaType, value),
	mediaType
})

export type { Chosen, FormInput, SentType } from "#runtime/input.ts"

export { base64, identity, itemRule, noItem } from "#runtime/multipart.ts"

/**
 * The encoders of a body with several media alternatives, one per declared key: each takes the
 * key's body value and the `Content-Type` it sends, and returns that key's `RequestBody` (`body`,
 * `urlEncoded` or `formData`).
 */
export type Alternatives<V> = {
	readonly [P in keyof V & string]: (body: V[P], contentType: SentType<P>) => RequestBody
}

/**
 * The `RequestBody` of the alternative `Input.selectBody` already chose: the table's encoder for
 * `chosen.key`. It selects nothing and has no default of its own. A multipart entry keeps
 * `formData`'s `Owned` tag, so `request` sends the writer's boundary.
 */
export const alternatives = <V>(chosen: Chosen<V>, table: Alternatives<V>): RequestBody =>
	table[chosen.key](chosen.body, chosen.contentType)

/**
 * A file part's bytes and the filename its `Content-Disposition` carries.
 */
export interface FormFile {
	readonly filename: string
	readonly stream: Stream.Stream<Uint8Array, unknown>
}

/**
 * An object part's value (ENC-22): one decoded JSON value, written as compact JSON under the
 * part's `contentType`.
 */
export interface FormJson {
	readonly json: Json
}

/**
 * A JSON flag's value as an object part's value.
 */
export const jsonPart = (json: Json): FormJson => ({ json })

/**
 * A by-name nested part's value (design 6.3, HT:B16): its nested parts' values by nested part name.
 */
export interface FormNested {
	readonly nested: FormFields
}

/**
 * One `multipart/form-data` part value: a scalar sent as its text (an `int64` field as its digit
 * text), a JSON value, a file, or a by-name nested part's values.
 */
export type FormValue =
	| string
	| number
	| boolean
	| { readonly text: string }
	| FormJson
	| FormFile
	| FormNested

/**
 * A part value the writer sends as one leaf part.
 */
type LeafValue = Exclude<FormValue, FormNested>

/**
 * The part values of a `multipart/form-data` body by part name, each name sent once per value.
 */
export type FormFields = Readonly<Record<string, readonly FormValue[]>>

/**
 * The values filed under an own field name; none when the name is absent or holds `undefined`.
 */
const fieldValues = (fields: FormFields, name: string): readonly FormValue[] =>
	Rec.get(fields, name).pipe(
		Option.flatMap(Option.fromNullishOr),
		Option.getOrElse((): readonly FormValue[] => [])
	)

/**
 * A part that travels whole beside the form's fields (design 6.3, ENC-10, ENC-03): `Unsent`, the
 * operator gave it no value, or `Sent`, its `Content-Type` (the one type its Encoding `contentType`
 * lists or the operator's choice among several), its values, at least one, and its declared
 * headers (HDR-01), each a header parameter, in order. Every value of the part carries the same
 * header lines; a header whose expansion sends nothing is not written.
 */
export type ChosenPart<T extends string = string> =
	| { readonly _tag: "Unsent" }
	| {
			readonly _tag: "Sent"
			readonly contentType: T
			readonly headers: readonly HeaderParameter[]
			readonly values: Arr.NonEmptyReadonlyArray<FormValue>
	  }

/** A part the operator gave no value. */
export const unsentPart: ChosenPart<never> = { _tag: "Unsent" }

/** A part sent as `contentType`, each of its `values` with the lines of `headers`. */
export const sentPart = <T extends string>(
	contentType: T,
	values: Arr.NonEmptyReadonlyArray<FormValue>,
	headers: readonly HeaderParameter[]
): ChosenPart<T> => ({ _tag: "Sent", contentType, headers, values })

/**
 * The one nested level of a part by name (design 6.3, HT:B16, ENC-07): the nested body's kind,
 * from the part's Encoding `contentType`, and each nested part's name and `Content-Type` in nested
 * property order. Under `mixed` the nested names are not written.
 */
export interface NestedForm {
	readonly kind: "form-data" | "mixed"
	readonly parts: readonly (readonly [name: string, contentType: string])[]
}

/**
 * The type of a part nested by position's files past its positions: none, so no file may follow them, or the one
 * `Content-Type` every later file takes.
 */
export type NestedItem =
	| { readonly _tag: "NoItem" }
	| { readonly _tag: "Item"; readonly contentType: string }

/** A part nested by position with no type past its positions. */
export const noNestedItem: NestedItem = { _tag: "NoItem" }

/** A part nested by position whose later files take `contentType`. */
export const nestedItem = (contentType: string): NestedItem => ({ _tag: "Item", contentType })

/**
 * The one nested level of a part by position (design 6.3, HT:B16, ENC-08, ENC-09): one
 * `multipart/mixed` nested part from the part's files, in order, file `i` under `positions[i]`
 * and every later file under `item`. With no item a file beyond the positions has no rule, which
 * `assertFormData` refuses before any request, naming the part's flag; the builder names no flag.
 */
export interface PositionalForm {
	readonly item: NestedItem
	readonly kind: "mixed"
	readonly positions: readonly string[]
}

/**
 * One declared part by its name (design 6.3). `Declared`: the one type its Encoding `contentType` lists, the part's
 * values the fields under its name. `Keyed`: a `ChosenPart` that brings its own type, values and headers, or is
 * unsent; the fields do not hold its name. Each sends its values under its transfer encoding (design
 * 6.3 Multipart transfer encoding): base64 makes the writer encode the part's bytes and write the one
 * `Content-Transfer-Encoding` header. `Nested`: one nested part from the `FormNested` values under its name.
 * `Positional`: one nested part from the files under its name.
 */
export type FormPartEntry =
	| {
			readonly _tag: "Declared"
			readonly contentEncoding: Multipart.ContentEncoding
			readonly contentType: string
			readonly name: string
	  }
	| {
			readonly _tag: "Keyed"
			readonly contentEncoding: Multipart.ContentEncoding
			readonly name: string
			readonly part: ChosenPart
	  }
	| { readonly _tag: "Nested"; readonly name: string; readonly nesting: NestedForm }
	| { readonly _tag: "Positional"; readonly name: string; readonly nesting: PositionalForm }

/** A declared part's entry: its values the fields under `name`, sent as `contentType` under `contentEncoding`. */
export const declaredEntry = (
	name: string,
	contentType: string,
	contentEncoding: Multipart.ContentEncoding
): FormPartEntry => ({ _tag: "Declared", contentEncoding, contentType, name })

/** A keyed part's entry: the chosen part the form holds under its key, sent under `contentEncoding`. */
export const keyedEntry = (
	name: string,
	part: ChosenPart,
	contentEncoding: Multipart.ContentEncoding
): FormPartEntry => ({ _tag: "Keyed", contentEncoding, name, part })

/** A part nested by name's entry. */
export const nestedEntry = (name: string, nesting: NestedForm): FormPartEntry => ({
	_tag: "Nested",
	name,
	nesting
})

/** A part nested by position's entry. */
export const positionalEntry = (name: string, nesting: PositionalForm): FormPartEntry => ({
	_tag: "Positional",
	name,
	nesting
})

/**
 * A by-name nested part's values as its part's values: one `FormNested`, or none when no nested
 * part has a value, so the part is not sent.
 */
export const nestedValues = (fields: FormFields): readonly FormValue[] =>
	Arr.some(Rec.values(fields), Arr.isReadonlyArrayNonEmpty) ? [{ nested: fields }] : []

/**
 * The declared parts in wire order.
 */
export interface FormDataOptions {
	readonly parts: readonly FormPartEntry[]
	readonly required: boolean
}

const isFormFile = (value: FormValue): value is FormFile =>
	Predicate.isObject(value) && "stream" in value

const isFormJson = (value: FormValue): value is FormJson =>
	Predicate.isObject(value) && "json" in value

const isFormNested = (value: FormValue): value is FormNested =>
	Predicate.isObject(value) && "nested" in value

const formText = (value: Exclude<LeafValue, FormFile>) => {
	if (isFormJson(value)) {
		return jsonText("a multipart part", value.json)
	}

	if (Predicate.isObject(value)) {
		return Effect.succeed(value.text)
	}

	if (Predicate.isNumber(value) && !Number.isFinite(value)) {
		return refuse("a multipart part holds a number with no text form")
	}

	if (Predicate.isString(value) && loneSurrogate.test(value)) {
		return refuse("a multipart part holds an unpaired surrogate, which has no UTF-8 form")
	}

	return Effect.succeed(String(value))
}

/**
 * What one leaf entry sends: a declared type with the fields' values under the part's name, unsent
 * when they hold none, or a chosen part as given.
 */
const entryPart = (
	fields: FormFields,
	entry: Extract<FormPartEntry, { readonly _tag: "Declared" | "Keyed" }>
): ChosenPart => {
	if (entry._tag === "Keyed") {
		return entry.part
	}

	const values = fieldValues(fields, entry.name)
	return Arr.isReadonlyArrayNonEmpty(values) ? sentPart(entry.contentType, values, []) : unsentPart
}

/**
 * The header lines of a sent part: each header parameter's expansion, in order, left out when it
 * sends nothing.
 */
const headerLines = (headers: readonly HeaderParameter[]) =>
	Effect.gen(function* lines() {
		const written: [name: string, value: string][] = []
		for (const parameter of headers) {
			const expansion = yield* parameter.expand
			if (expansion._tag === "Sent") {
				written.push([parameter.name, expansion.text])
			}
		}

		return written
	})

/**
 * One value's part under `name`: its encoding (the part entry's transfer encoding, which the writer applies to the
 * bytes, its type and its header lines) and its value's bytes, a file's under its filename.
 */
const formPart = (name: string, encoding: Multipart.PartEncoding, value: LeafValue) =>
	isFormFile(value)
		? Effect.succeed<Multipart.LeafPart>({
				...encoding,
				body: value.stream,
				disposition: Multipart.fileNamed(name, value.filename)
			})
		: Effect.map(formText(value), (text): Multipart.LeafPart => ({
				...encoding,
				body: utf8.encode(text),
				disposition: Multipart.named(name)
			}))

/**
 * A by-name nested part (design 6.3, HT:B16): each nested part's values in nested property order,
 * each under its own rule. The writer's one nesting level holds leaf parts only.
 */
const nestedPart = (name: string, nesting: NestedForm, fields: FormFields) =>
	Effect.gen(function* nested() {
		const declared = new Set(Arr.map(nesting.parts, ([member]) => member))
		if (Arr.some(Rec.keys(fields), (member) => !declared.has(member))) {
			return yield* Effect.die(new Error("formData: a nested field has no declared part"))
		}

		const leaves: Multipart.LeafPart[] = []
		for (const [member, contentType] of nesting.parts) {
			for (const value of fieldValues(fields, member)) {
				if (isFormNested(value)) {
					return yield* Effect.die(new Error("formData: a nested part nests again"))
				}

				const leaf = yield* formPart(
					member,
					{ contentEncoding: Multipart.identity, contentType, headers: [] },
					value
				)
				leaves.push(leaf)
			}
		}

		return {
			disposition: Multipart.named(name),
			headers: [],
			kind: nesting.kind,
			parts: leaves
		} satisfies Multipart.NestedPart
	})

/**
 * A part nested by position (design 6.3, HT:B16): the part's files in order, file `i` under
 * `positions[i]` and later files under `item`, as one `multipart/mixed` nested part with no
 * nested names, or nothing when no file is given. A file with no rule (beyond the positions, no
 * item rule) is a defect: the handler's `assertFormData` refused it, naming the part's flag.
 */
const positionalParts = (fields: FormFields, name: string, nesting: PositionalForm) =>
	Effect.gen(function* positional() {
		const values = fieldValues(fields, name)
		if (values.length === 0) {
			return []
		}

		const leaves: Multipart.LeafPart[] = []
		for (const [index, value] of values.entries()) {
			const contentType = Arr.get(nesting.positions, index).pipe(
				Option.orElse(() =>
					nesting.item._tag === "Item" ? Option.some(nesting.item.contentType) : Option.none()
				)
			)
			if (!isFormFile(value) || Option.isNone(contentType)) {
				return yield* Effect.die(
					new Error("formData: a positional nested part holds a non-file or a file with no rule")
				)
			}

			leaves.push({
				body: value.stream,
				contentEncoding: Multipart.identity,
				contentType: contentType.value,
				disposition: Multipart.unnamed,
				headers: []
			})
		}

		return [
			{
				disposition: Multipart.named(name),
				headers: [],
				kind: nesting.kind,
				parts: leaves
			} satisfies Multipart.NestedPart
		]
	})

const formDataOf = (fields: FormFields, options: FormDataOptions) =>
	Effect.gen(function* formDataEvaluation() {
		const declared = new Set(Arr.map(options.parts, ({ name }) => name))
		if (Arr.some(Rec.keys(fields), (name) => !declared.has(name))) {
			return yield* Effect.die(new Error("formData: a field has no declared part"))
		}

		const sent: Multipart.Part[] = []
		for (const entry of options.parts) {
			const { name } = entry
			if (entry._tag === "Positional") {
				const positional = yield* positionalParts(fields, name, entry.nesting)
				for (const part of positional) {
					sent.push(part)
				}

				continue
			}

			if (entry._tag === "Nested") {
				const values = fieldValues(fields, name)
				for (const value of values) {
					if (!isFormNested(value)) {
						return yield* Effect.die(new Error("formData: a nested part has a plain value"))
					}

					const nested = yield* nestedPart(name, entry.nesting, value.nested)
					if (nested.parts.length > 0) {
						sent.push(nested)
					}
				}

				continue
			}

			if (entry._tag === "Keyed" && Rec.has(fields, name)) {
				return yield* Effect.die(new Error("formData: a chosen part is also a field"))
			}

			const part = entryPart(fields, entry)
			if (part._tag === "Unsent") {
				continue
			}

			const headers = yield* headerLines(part.headers)
			for (const value of part.values) {
				if (isFormNested(value)) {
					return yield* Effect.die(new Error("formData: a nested value under a plain part"))
				}

				const leaf = yield* formPart(
					name,
					{ contentEncoding: entry.contentEncoding, contentType: part.contentType, headers },
					value
				)
				sent.push(leaf)
			}
		}

		if (sent.length === 0 && !options.required) {
			return HttpBody.empty
		}

		return yield* Multipart.formData(sent)
	})

/**
 * Each declared part's flag by part name, and the parts that repeat (an array property, one value
 * per item).
 */
export interface FormPartFlags {
	readonly flags: Readonly<Record<string, string>>
	readonly repeated: readonly string[]
}

/**
 * What `assertFormData` reads beside the part values: the parts' flags, each by-name nested part's
 * own part flags (design 6.3, HT:B16), whose entry in `flags` is its first nested flag, none where
 * the body nests no part by name, whether the body is required, and the reader of its schema, which
 * the domain module writes and which refuses each member a closed object does not declare.
 */
export interface FormSchemaOptions extends FormPartFlags {
	readonly nested: Readonly<Record<string, FormPartFlags>>
	/**
	 * Each part nested by position with no item rule, by part name: its flag and the files its positions take; none
	 * where the body has no such part.
	 */
	readonly positional: Readonly<Record<string, PositionalBound>>
	readonly required: boolean
	readonly schema: Reader<unknown>
}

/** A part nested by position with no item rule: its flag, and how many files its positions take. */
export interface PositionalBound {
	readonly files: number
	readonly flag: string
}

/** The first part nested by position given more files than its positions take, as a UsageError naming its flag. */
const positionalOverflow = (
	fields: FormFields,
	bounds: Readonly<Record<string, PositionalBound>>
): Option.Option<UsageError> =>
	Arr.findFirst(Rec.toEntries(bounds), ([name, { files, flag }]) =>
		fieldValues(fields, name).length > files
			? Option.some(
					new UsageError({
						subject: flagSubject(flag),
						message: `--${flag}: this part takes at most ${String(files)} file${files === 1 ? "" : "s"}`
					})
				)
			: Option.none()
	)

/**
 * A JSON value as `JSON.parse` reads its text back: a `JsonNumber` as its number.
 */
const parsedJson = (value: Json): Schema.Json => {
	if (value instanceof JsonNumber) {
		return Number(value.text)
	}

	if (value instanceof JsonNull) {
		return null
	}

	if (Predicate.isString(value) || Predicate.isNumber(value) || Predicate.isBoolean(value)) {
		return value
	}

	if (Arr.isArray<Json>(value)) {
		return Arr.map(value, parsedJson)
	}

	return Rec.fromEntries(
		Arr.map(Rec.toEntries(value), ([key, member]) => [key, parsedJson(member)] as const)
	)
}

/**
 * A part value as the body schema reads it: a scalar as itself, an `int64` digit text as its
 * number and a JSON part as its parsed value, as a merged JSON body is asserted. A file is a
 * stand-in whose issues are never reported.
 */
const assertedValue = (value: LeafValue): Schema.Json => {
	if (isFormFile(value)) {
		return ""
	}

	if (isFormJson(value)) {
		return parsedJson(value.json)
	}

	return Predicate.isObject(value) ? Number(value.text) : value
}

/**
 * A part's path: its name, and a nested part's nested name after it, as one key.
 */
const partPath = (names: readonly string[]): string => Formatter.formatJson(names)

/** The part flags of the part `name` nests by name: none for a part that nests nothing. */
const nestedFlags = (nested: FormSchemaOptions["nested"], name: string): FormPartFlags =>
	Rec.get(nested, name).pipe(Option.getOrElse((): FormPartFlags => ({ flags: {}, repeated: [] })))

interface Asserted {
	readonly files: Set<string>
	readonly sent: Set<string>
}

/**
 * The values of one form level as the body schema reads them: each part's first value, every
 * value of a repeated part, and a by-name nested part's values as its object, its own part flags
 * under its name in `nested`, which a nested level, nesting nothing, gives none. The paths of the
 * parts given and of the file parts are gathered into `seen`.
 */
const assertedObject = (
	fields: FormFields,
	options: FormPartFlags,
	nested: FormSchemaOptions["nested"],
	seen: Asserted,
	at: readonly string[]
): { readonly [name: string]: Schema.Json } => {
	const repeated = new Set(options.repeated)
	const entries: (readonly [string, Schema.Json])[] = []
	for (const [name, values] of Rec.toEntries(fields)) {
		const [first] = values
		if (first === undefined) {
			continue
		}

		const slot = partPath([...at, name])
		seen.sent.add(slot)
		if (isFormNested(first)) {
			const members = nestedFlags(nested, name)
			entries.push([name, assertedObject(first.nested, members, {}, seen, [...at, name])])
			continue
		}

		const leaves = Arr.filter(values, (value): value is LeafValue => !isFormNested(value))
		if (Arr.some(leaves, isFormFile)) {
			seen.files.add(slot)
		}

		entries.push([name, repeated.has(name) ? Arr.map(leaves, assertedValue) : assertedValue(first)])
	}

	return Rec.fromEntries(entries)
}

/**
 * The path of the part an issue is under: its first segment, if that is a part name, and for a
 * by-name nested part the nested name after it; none for an issue under no part.
 */
const issuePath = (issue: ReadIssue, nested: ReadonlySet<string>): Option.Option<string> => {
	const [name, member] = issue.path
	if (!Predicate.isString(name)) {
		return Option.none()
	}

	return Option.some(
		nested.has(name) && Predicate.isString(member) ? partPath([name, member]) : partPath([name])
	)
}

/**
 * The first failing part's flag and path in declared order, a nested part's nested flags before
 * its own.
 */
const failingFlag = (options: FormSchemaOptions, failing: ReadonlySet<string>) =>
	Arr.findFirst(
		Arr.flatMap(Rec.toEntries(options.flags), ([name, flag]) => [
			...Arr.map(
				Rec.toEntries(nestedFlags(options.nested, name).flags),
				([member, memberFlag]) => ({
					flag: memberFlag,
					slot: partPath([name, member])
				})
			),
			{ flag, slot: partPath([name]) }
		]),
		({ slot }) => failing.has(slot)
	)

/**
 * The part values asserted against the body's schema before any request (design 4.5, C2): text
 * parts as their typed values, each supplied file part for presence only, never its content (the
 * files of a part nested by position among them), and a by-name nested part as its object (HT:B16).
 * A failure is a `UsageError` naming the first failing part's flag in declared order, a nested
 * part's dotted flag for its nested parts, never a value. A part nested by position given more
 * files than its positions take is refused first, naming its flag. An optional body with no value
 * is not asserted; a required one is asserted as `{}`, so a missing required part fails. The values
 * pass through unchanged.
 */
export const assertFormData =
	(options: FormSchemaOptions) =>
	(fields: FormFields): Effect.Effect<FormFields, UsageError> =>
		Effect.gen(function* assertion() {
			const overflow = positionalOverflow(fields, options.positional)
			if (Option.isSome(overflow)) {
				return yield* overflow.value
			}

			const seen: Asserted = { files: new Set(), sent: new Set() }
			const value = assertedObject(fields, options, options.nested, seen, [])
			if (seen.sent.size === 0 && !options.required) {
				return fields
			}

			const checked = options.schema(value)
			if (Result.isSuccess(checked)) {
				return fields
			}

			const nested = new Set(Rec.keys(options.nested))
			const paths = Arr.map(checked.failure, (issue) => issuePath(issue, nested))
			const failing = new Set(Arr.filter(Arr.getSomes(paths), (slot) => !seen.files.has(slot)))
			if (failing.size === 0 && Arr.every(paths, Option.isSome)) {
				return fields
			}

			const named = failingFlag(options, failing)
			if (Option.isNone(named)) {
				return yield* refuse("the multipart parts do not match the request body schema")
			}

			const { flag, slot } = named.value

			return yield* new UsageError({
				subject: flagSubject(flag),
				message: seen.sent.has(slot)
					? `--${flag}: does not match the request body schema`
					: `--${flag}: this request needs it`
			})
		})

/**
 * One keyed part's choice (ENC-10, ENC-03): `Typed`, its part's name, its `Content-Type` (the one
 * type it lists, or the operator's choice among several) and its header parameters; or `Untyped`,
 * its part's name where the part lists several types and the operator chose none, so the part is
 * not sent (`Input.partOptions` refused a sent part with no type).
 */
export type PartChoice<T extends string = string> =
	| {
			readonly _tag: "Typed"
			readonly contentType: T
			readonly headers: readonly HeaderParameter[]
			readonly part: string
	  }
	| { readonly _tag: "Untyped"; readonly part: string }

/** The choice of the part `part`, sent as `contentType` with `headers`. */
export const typedChoice = <const T extends string>(
	part: string,
	contentType: T,
	headers: readonly HeaderParameter[]
): PartChoice<T> => ({ _tag: "Typed", contentType, headers, part })

/** The choice of the part `part`, which lists several types, where the operator chose none. */
export const untypedChoice = (part: string): PartChoice<never> => ({ _tag: "Untyped", part })

/** The keyed parts of a form, by their key in the `api/` builder's form. */
export type PartChoices = Readonly<Record<string, PartChoice>>

/** The type a choice sends its part as: none for an untyped choice. */
type ChoiceType<X> = X extends {
	readonly _tag: "Typed"
	readonly contentType: infer T extends string
}
	? T
	: never

/**
 * A form as the `api/` builder takes it: the declared parts' values under `fields`, and each keyed
 * part under its key, sent or unsent.
 */
export type ChosenForm<C extends PartChoices> = { readonly fields: FormFields } & {
	readonly [K in keyof C]: ChosenPart<ChoiceType<C[K]>>
}

/**
 * The keyed part of one choice entry, unsent when the part has no value: the type of
 * `chooseParts`'s per-entry step, so each key keeps its entry's type.
 */
interface KeyedOf extends Struct.Lambda {
	(choice: PartChoice): ChosenPart
	readonly "~lambda.out": ChosenPart<ChoiceType<this["~lambda.in"]>>
}

/**
 * Splits asserted part values for the `api/` builder (ENC-10, ENC-03): each keyed part's values
 * leave the fields and travel with its type and header parameters, and a part with no value is
 * unsent, its headers left out. `Input.partOptions` has already refused a sent part with no type
 * and a header flag without its part, so an untyped choice whose part holds values is a defect.
 */
export const chooseParts =
	<const C extends PartChoices>(choices: C) =>
	(fields: FormFields): Effect.Effect<ChosenForm<C>> => {
		const untypedSent = Arr.some(
			Rec.values(choices),
			(choice) => choice._tag === "Untyped" && fieldValues(fields, choice.part).length > 0
		)
		if (untypedSent) {
			return Effect.die(new Error("chooseParts: a sent part has no content type"))
		}

		const keyedOf = Struct.lambda<KeyedOf>((choice) => {
			switch (choice._tag) {
				case "Typed": {
					const values = fieldValues(fields, choice.part)
					return Arr.isReadonlyArrayNonEmpty(values)
						? sentPart(choice.contentType, values, choice.headers)
						: unsentPart
				}
				case "Untyped": {
					return unsentPart
				}
			}
		})
		const named = new Set(Arr.map(Rec.values(choices), ({ part }) => part))

		return Effect.succeed({
			...Struct.map(choices, keyedOf),
			fields: Rec.fromEntries(Arr.filter(Rec.toEntries(fields), ([name]) => !named.has(name)))
		})
	}

/**
 * A `multipart/form-data` body streamed through the multipart writer (design 6.3): one part per
 * value, in the declared part order, each with its declared or chosen `Content-Type` and a keyed
 * part's header lines, and a part entry's `contentEncoding` base64-encodes each of its values. With
 * no value a required body is the close delimiter alone and an optional one is empty. `request`
 * sends the writer's `Content-Type`, which carries its boundary.
 */
export const formData = (fields: FormFields, options: FormDataOptions): RequestBody => ({
	_tag: "Owned",
	expand: formDataOf(fields, options),
	mediaType: "multipart/form-data"
})

/**
 * The part bodies of a 3.2 positional `multipart/mixed` body, in the order the operator gave them.
 */
export type MixedParts = readonly Multipart.LeafPart["body"][]

/**
 * The most parts a positional body's schema admits: no limit, or `maxItems` parts.
 */
export type PartLimit =
	| { readonly _tag: "NoLimit" }
	| { readonly _tag: "AtMost"; readonly parts: number }

/** A positional body whose schema states no `maxItems`. */
export const noPartLimit: PartLimit = { _tag: "NoLimit" }

/** A positional body of at most `count` parts. */
export const partsAtMost = (count: number): PartLimit => ({ _tag: "AtMost", parts: count })

/**
 * The rules of a positional body (design 6.3, HT:B15): part `i` takes `prefixEncoding[i]` and every
 * later part the item rule. `maxParts` is the schema's limit on the part count, `minParts` its `minItems` (0 where
 * it states none, which every count meets).
 */
export interface MixedOptions {
	readonly item: Multipart.ItemEncoding
	readonly maxParts: PartLimit
	readonly minParts: number
	readonly prefixEncoding: readonly Multipart.PartEncoding[]
	readonly required: boolean
}

/**
 * The one flag a positional body's parts come from (the names plan never renames it).
 */
const partFlag = "part"

const partCount = (count: number) => `${count} part${count === 1 ? "" : "s"}`

const partCountError = (bound: string) =>
	new UsageError({
		subject: flagSubject(partFlag),
		message: `--${partFlag}: this body takes ${bound}`
	})

/**
 * The positional body's evaluation. With no item rule a part beyond the position rules has no rule
 * to be sent under.
 */
const mixedOf = (bodies: MixedParts, options: MixedOptions) =>
	Effect.gen(function* mixedEvaluation() {
		if (bodies.length === 0 && !options.required) {
			return HttpBody.empty
		}

		const ruled =
			options.item._tag === "NoItem" ? options.prefixEncoding.length : Number.POSITIVE_INFINITY
		const most = Math.min(
			ruled,
			options.maxParts._tag === "AtMost" ? options.maxParts.parts : Number.POSITIVE_INFINITY
		)
		if (bodies.length > most) {
			return yield* partCountError(`at most ${partCount(most)}`)
		}

		if (bodies.length < options.minParts) {
			return yield* partCountError(`at least ${partCount(options.minParts)}`)
		}

		const written = yield* Multipart.positionalParts(bodies, options)

		return yield* Multipart.mixed(written)
	})

/**
 * A 3.2 positional `multipart/mixed` body streamed through the multipart writer (design 6.3,
 * HT:B15): each part's raw bytes in the given order, part `i` under `prefixEncoding[i]` and later
 * parts under `itemEncoding`, with no `Content-Disposition`; `prefixEncoding` entries beyond the
 * parts are unused (MED-15). More parts than rules, or a count outside `minParts` and `maxParts`,
 * is a `UsageError` naming `--part` before any request. With no part a required body is the close
 * delimiter alone and an optional one is empty. `request` sends the writer's `Content-Type`.
 */
export const mixed = (bodies: MixedParts, options: MixedOptions): RequestBody => ({
	_tag: "Owned",
	expand: mixedOf(bodies, options),
	mediaType: "multipart/mixed"
})

/**
 * How one form-urlencoded property is encoded (design 6.3): by its default `contentType`, where its Encoding Object
 * sets none of `style`, `explode` and `allowReserved` (`ByContentType`), else by RFC 6570 under those fields, the query
 * defaults filled in by the generator (`Styled`).
 */
export type FormEncoding = { readonly _tag: "ByContentType" } | StyledEncoding

/**
 * A property's RFC 6570 fields: its style, explode and allowReserved, and, with `style: deepObject` only, the bracket
 * convention and the scalar switch, as `QueryOptions.brackets` and `QueryOptions.scalars`.
 */
export interface StyledEncoding {
	readonly _tag: "Styled"
	readonly allowReserved: boolean
	readonly brackets: boolean
	readonly explode: boolean
	readonly scalars: boolean
	readonly style: QueryStyle
}

/** A property encoded by its default `contentType`. */
export const byContentType: FormEncoding = { _tag: "ByContentType" }

/**
 * The declared properties of a form-urlencoded body in document order, each with its Encoding
 * Object fields.
 */
export interface UrlEncodedOptions {
	readonly properties: readonly (readonly [name: string, encoding: FormEncoding])[]
}

/**
 * Whether a string, member name or item anywhere in `value` holds a lone surrogate.
 */
const hasLoneSurrogate = (value: Json): boolean => {
	if (Predicate.isString(value)) {
		return loneSurrogate.test(value)
	}

	if (Arr.isArray<Json>(value)) {
		return Arr.some(value, hasLoneSurrogate)
	}

	return (
		isJsonObject(value) &&
		Arr.some(
			Rec.toEntries(value),
			([member, text]) => loneSurrogate.test(member) || hasLoneSurrogate(text)
		)
	)
}

const formSafe: Readonly<RegExp> = regex("^[\\w*.-]$", "u")

/**
 * The WHATWG `application/x-www-form-urlencoded` serializer for one name or value: ASCII
 * alphanumerics and `*-._` pass, a space becomes `+`, every other UTF-8 byte is percent-encoded.
 * Under `allowReserved` the form's reserved set and percent triplets also pass, so `&`, `=`, `+`
 * and `#` stay encoded.
 */
const formEncoder =
	(allowReserved: boolean) =>
	(text: string): string =>
		tokensThrough(text, (token) => {
			if (token === " ") {
				return "+"
			}

			if (formSafe.test(token)) {
				return token
			}

			if (allowReserved && (percentTriplet.test(token) || Str.includes(token)(formReserved))) {
				return token
			}

			return token === "~" ? "%7E" : encodeUnreserved(token)
		})

const formCodec = (allowReserved: boolean): PairCodec => ({
	joiners: { deepObject: ",", form: ",", pipeDelimited: "%7C", spaceDelimited: "+" },
	name: formEncoder(false),
	value: formEncoder(allowReserved)
})

/**
 * The pairs one property sends. `members` marks pairs named by the value's members (an exploded
 * object or `deepObject`) rather than by the property itself.
 */
interface PropertyPairs {
	readonly members: boolean
	readonly pairs: readonly string[]
}

const noPairs: PropertyPairs = { members: false, pairs: [] }

/**
 * RFC 6570 expansion with percent-encoding disabled decides delimiters, explode and value text; the
 * form encoder then encodes each name and value once.
 */
const styledPairs = (
	name: string,
	value: Json,
	encoding: StyledEncoding
): Effect.Effect<PropertyPairs, UsageError> =>
	Effect.gen(function* styledExpansion() {
		const { style } = encoding
		const options = { allowReserved: encoding.allowReserved, explode: encoding.explode }

		if (bracketed(style, value, encoding.brackets, encoding.scalars)) {
			const pairs = yield* bracketPairs(name, value, formCodec(options.allowReserved))

			return pairs === undefined ? noPairs : { members: true, pairs }
		}

		if (!isFlat(value)) {
			return yield* refuse(`property ${name} holds a value nested deeper than one level`)
		}

		const text = yield* toText(name, value, false)

		if (text === undefined) {
			return noPairs
		}

		if (style === "deepObject" && !deepObjectTakes(text, encoding.scalars)) {
			return yield* refuse(`property ${name} is not an object, which deepObject requires`)
		}

		yield* checkQueryDelimiter(name, style, text, options)

		return {
			members: text.kind === "object" && (style === "deepObject" || options.explode),
			pairs: composePairs(style, name, text, options.explode, formCodec(options.allowReserved))
		}
	})

/**
 * The default `contentType` table: an object or an array item that is an array as compact JSON, a
 * scalar as its text. An array repeats the name, one pair per item; `null` is omitted. A lone
 * surrogate anywhere in the value is refused, not sent as a JSON escape.
 */
const contentPairs = (name: string, value: Json): Effect.Effect<PropertyPairs, UsageError> =>
	Effect.gen(function* contentExpansion() {
		if (value instanceof JsonNull) {
			return noPairs
		}

		if (hasLoneSurrogate(value)) {
			return yield* refuse(`property ${name} holds an unpaired surrogate, which has no UTF-8 form`)
		}

		const items: readonly Json[] = Arr.isArray<Json>(value) ? value : [value]
		const encode = formEncoder(false)
		const pairs: string[] = []

		for (const item of items) {
			const text = isJsonScalar(item)
				? yield* itemText(name, item)
				: yield* jsonText(`property ${name}`, item)

			pairs.push(`${encode(name)}=${encode(text)}`)
		}

		return { members: false, pairs }
	})

/**
 * A form pair's encoded name: an encoded name holds no `=`, so the first one ends it.
 */
const pairNameOf = (pair: string): string => Arr.headNonEmpty(Str.split("=")(pair))

/**
 * The `application/x-www-form-urlencoded` text of an object (design 6.3): the pairs of each
 * declared property in document order, joined by `&`. A property with Encoding `style`, `explode`
 * or `allowReserved` is expanded as a query parameter is; one with none of them by its default
 * `contentType`. Binary reaches a form only as text already encoded by its `contentEncoding`. A
 * key the form does not declare follows the declared ones in input order, by the default
 * `contentType` rules (design 4.5).
 *
 * A server cannot tell two sources of one pair name apart, so a pair name sent by two properties,
 * or a member-named pair (an exploded object or `deepObject`) named like any declared property, is
 * refused, naming the property that sent it last (design 4.5, SM-9). One property repeating its own
 * name, as an array does, is sent.
 */
export const urlEncode = (
	value: JsonObject,
	options: UrlEncodedOptions
): Effect.Effect<string, UsageError> =>
	Effect.gen(function* formExpansion() {
		const declared = new Set(Arr.map(options.properties, ([name]) => name))
		const undeclared = Arr.map(
			Arr.filter(Rec.keys(value), (name) => !declared.has(name)),
			(name) => [name, byContentType] as const
		)
		const encodeName = formEncoder(false)
		const declaredNames = new Set(Arr.map([...declared], encodeName))
		const senders = new Map<string, string>()
		const pairs: string[] = []

		for (const [name, encoding] of [...options.properties, ...undeclared]) {
			const property = Rec.get(value, name)

			if (Option.isNone(property)) {
				continue
			}

			if (loneSurrogate.test(name)) {
				return yield* refuse("a form property has a name with no UTF-8 form")
			}

			const sent =
				encoding._tag === "Styled"
					? yield* styledPairs(name, property.value, encoding)
					: yield* contentPairs(name, property.value)

			for (const pair of sent.pairs) {
				const pairName = pairNameOf(pair)
				const sender = senders.get(pairName)

				if (
					(sender !== undefined && sender !== name) ||
					(sent.members && declaredNames.has(pairName))
				) {
					return yield* refuse(
						`property ${name} sends a pair named like another property's, which a server cannot tell apart`
					)
				}

				senders.set(pairName, name)
				pairs.push(pair)
			}
		}

		return Arr.join(pairs, "&")
	})

/**
 * A form body's options: its declared properties, whether it is required, and the operation's
 * refused fields keyed by request media type, the `refused` list of its `MediaDeclaration`.
 */
export interface UrlEncodedBodyOptions extends UrlEncodedOptions {
	readonly refused: MediaDeclaration["refused"]
	readonly required: boolean
}

/**
 * The properties refused at `field` scope under `mediaType`, from the operation's `refused` list.
 */
const refusedNamesOf = (
	mediaType: string,
	refused: MediaDeclaration["refused"]
): readonly string[] =>
	Rec.get(refused, mediaType).pipe(Option.getOrElse((): readonly string[] => []))

/**
 * Whether a sent pair name carries `field`: the name itself, or a bracketed or dotted name under
 * it, as a server reading brackets or dots would nest it.
 */
const carries = (field: string, pairName: string): boolean =>
	pairName === field ||
	Str.startsWith(`${field}[`)(pairName) ||
	Str.startsWith(`${field}.`)(pairName)

/**
 * The refusal of a refused field. It has no flag, so only the whole body can carry it; the name is
 * the field's, never its value.
 */
const refuseField = (field: string, mediaType: string): Refusal =>
	Effect.fail(
		new UsageError({
			subject: flagSubject("--body"),
			message: `property ${field} is refused for ${mediaType} and cannot be set through --body or --body-file`
		})
	)

/**
 * The form text of `value`, refusing a refused field however it would be sent (design 4.5
 * Refused body fields, 8.5): an own key of the merged body named like one, even one that sends no
 * pair, and any pair the text carries, decoded as a server decodes it, whose name carries one. A
 * pair named exactly like a declared property that is not refused is that property's own.
 */
const guardedText = (value: JsonObject, mediaType: string, options: UrlEncodedBodyOptions) =>
	Effect.gen(function* refusedFieldGuard() {
		const names = refusedNamesOf(mediaType, options.refused)
		const ownKey = Arr.findFirst(Rec.keys(value), (key) => Arr.contains(names, key))
		if (Option.isSome(ownKey)) {
			return yield* refuseField(ownKey.value, mediaType)
		}

		const text = yield* urlEncode(value, options)
		if (names.length === 0) {
			return text
		}

		const own = new Set(
			Arr.filter(
				Arr.map(options.properties, ([name]) => name),
				(name) => !Arr.contains(names, name)
			)
		)
		for (const pairName of new URLSearchParams(text).keys()) {
			const field = own.has(pairName)
				? Option.none()
				: Arr.findFirst(names, (name) => carries(name, pairName))
			if (Option.isSome(field)) {
				return yield* refuseField(field.value, mediaType)
			}
		}

		return text
	})

const urlEncodedOf = (mediaType: string, input: FormInput, options: UrlEncodedBodyOptions) =>
	Effect.gen(function* urlEncodedEvaluation() {
		if (mediaType === "" || unsafeHeaderText(mediaType)) {
			return yield* refuse("the request media type is not a valid header value")
		}

		if (input._tag === "NoInput") {
			return options.required ? HttpBody.text("", mediaType) : HttpBody.empty
		}

		if (!isJsonObject(input.value)) {
			return yield* refuse("a form-urlencoded body must be an object")
		}

		const text = yield* guardedText(input.value, mediaType, options)

		return HttpBody.text(text, mediaType)
	})

/**
 * A form-urlencoded body for `mediaType`, encoded by `urlEncode` (design 4.5 body presence).
 * `input` is `NoInput` when the caller gave no body source and no field: then a required body is
 * empty text under `mediaType` and an optional one is no body. Merged input is always sent under
 * `mediaType`, even when it yields no pair (`--body '{}'` sends empty text, as the JSON path sends
 * `{}`). An emitter (m2-em7) passes no input as `NoInput`, never `{}`.
 */
export const urlEncoded = (
	mediaType: string,
	input: FormInput,
	options: UrlEncodedBodyOptions
): RequestBody => ({
	_tag: "Declared",
	expand: urlEncodedOf(mediaType, input, options),
	mediaType
})

const isFormMedia = (mediaType: string) =>
	mediaEssence(mediaType) === "application/x-www-form-urlencoded"

/**
 * The text a content-based parameter's value has before any location encoding: its codec's text,
 * JSON compact and text as is. The one codec for `querystring` and every `content` parameter.
 */
const contentText = (name: string, mediaType: string, value: Json) =>
	Effect.gen(function* contentCodec() {
		if (isJsonMedia(mediaType)) {
			return yield* jsonText(`parameter ${name}`, value)
		}

		if (!Predicate.isString(value)) {
			return yield* refuse(`parameter ${name} must be text under a non-JSON media type`)
		}

		return loneSurrogate.test(value)
			? yield* refuse(`parameter ${name} holds an unpaired surrogate, which has no UTF-8 form`)
			: value
	})

/**
 * A `querystring` parameter (3.2): its value is the whole query string after `?`, so `request`
 * appends it as the only query part. `application/x-www-form-urlencoded` content goes through
 * `urlEncode` and is not encoded again; any other media type is serialized by its codec and then
 * percent-encoded once. Input that yields no text adds no `?`.
 */
export const querystring = (
	name: string,
	mediaType: string,
	value: Json,
	options: UrlEncodedOptions
): QueryParameter => ({
	expand: Effect.gen(function* querystringExpansion() {
		if (isFormMedia(mediaType)) {
			if (!isJsonObject(value)) {
				return yield* refuse(`parameter ${name} must be an object under form-urlencoded content`)
			}

			const pairs = yield* urlEncode(value, options)

			return sentText(pairs)
		}

		const text = yield* contentText(name, mediaType, value)

		return sentText(encodeUnreserved(text))
	}),
	name,
	style: "querystring"
})

/** An optional `querystring` parameter the caller left out: no query string. */
export const querystringLeftOut = (name: string): QueryParameter => ({
	expand: Effect.succeed(unsent),
	name,
	style: "querystring"
})

/**
 * Query `content` (PRM-23): `name=` and the codec's text, both percent-encoded outside unreserved.
 */
export const queryContent = (name: string, mediaType: string, value: Json): QueryParameter => ({
	expand: Effect.gen(function* queryContentExpansion() {
		yield* queryName(name)

		const text = yield* contentText(name, mediaType, value)

		return sentText(`${encodeUnreserved(name)}=${encodeUnreserved(text)}`)
	}),
	name,
	style: "content"
})

/**
 * Header `content` (PRM-24): the codec's text sent as is, one opaque value, so it has no delimiter
 * to check; text no header line can carry unchanged is refused.
 */
export const headerContent = (name: string, mediaType: string, value: Json): HeaderParameter => ({
	expand: Effect.gen(function* headerContentExpansion() {
		yield* headerName(name)

		const text = yield* contentText(name, mediaType, value)

		return unsafeHeaderText(text)
			? yield* refuse(`header ${name} holds a value no header line can carry unchanged`)
			: sentText(text)
	}),
	name,
	style: "content"
})

/**
 * Cookie `content` (PRM-24): `name=` and the codec's text sent as is. Text outside RFC 6265
 * `cookie-octet` is refused, so JSON content, with its quotes and commas, is refused: quoting and
 * escaping are the caller's (OAS Appendix D).
 */
export const cookieContent = (name: string, mediaType: string, value: Json): CookieParameter => ({
	expand: Effect.gen(function* cookieContentExpansion() {
		yield* cookieName(name)

		const text = yield* contentText(name, mediaType, value)

		return cookieOctets.test(text)
			? sentText(cookieAssignment(name, text))
			: yield* refuse(`parameter ${name} holds a character outside RFC 6265 cookie-octet`)
	}),
	name,
	style: "content"
})

/** An optional cookie content parameter the caller left out: its name checked as `cookieContent` checks it, no pair. */
export const cookieContentLeftOut = (name: string): CookieParameter => ({
	expand: Effect.as(cookieName(name), unsent),
	name,
	style: "content"
})

/**
 * A request built from descriptors: it fails with `UsageError` on any refusal, before a connection.
 */
export type Request = Effect.Effect<HttpClientRequest.HttpClientRequest, UsageError>

export interface RequestParts {
	readonly body: RequestBody | NoBody
	/**
	 * The cookie parameters, in document order, none for an operation with no cookie parameter. `request` joins their
	 * pairs into one `Cookie` header.
	 */
	readonly cookies: readonly CookieParameter[]
	readonly headers: readonly HeaderParameter[]
	readonly path: Path
	readonly query: readonly QueryParameter[]
}

/**
 * Evaluate the descriptors into a request whose URL is the expanded path plus the query pairs
 * joined by `&`, with no origin (the caller prefixes the base) and no `urlParams`. The cookie
 * pairs, in the order given, form one `Cookie` header joined by `; `, sent only when some pair
 * exists; a header parameter named `Cookie` beside cookie parameters is refused.
 */
export const request = (method: string, descriptors: RequestParts): Request =>
	Effect.gen(function* requestEvaluation() {
		const expandedPath = yield* descriptors.path.expand
		const pairs = yield* Effect.forEach(descriptors.query, (parameter) => parameter.expand)
		const query = Arr.join(sentTexts(pairs), "&")
		const names = Arr.map(descriptors.headers, (parameter) => Str.toLowerCase(parameter.name))

		if (new Set(names).size !== names.length) {
			return yield* refuse("two header parameters have one name")
		}

		const { body: part, cookies } = descriptors

		if (cookies.length > 0 && Arr.contains(names, "cookie")) {
			return yield* refuse("a header parameter named Cookie sits beside cookie parameters")
		}

		const values = yield* Effect.forEach(descriptors.headers, (parameter) =>
			Effect.map(parameter.expand, (text) => [parameter.name, text] as const)
		)
		const cookiePairs = yield* Effect.forEach(cookies, (parameter) => parameter.expand)
		const cookieHeader = Arr.join(sentTexts(cookiePairs), "; ")
		const url = query === "" ? expandedPath : `${expandedPath}?${query}`
		let built = HttpClientRequest.setUrl(
			HttpClientRequest.makeWith(
				method,
				"",
				UrlParams.empty,
				Option.none(),
				Headers.empty,
				HttpBody.empty
			),
			url
		)

		for (const [name, expansion] of values) {
			if (expansion._tag === "Sent") {
				built = HttpClientRequest.setHeader(built, name, expansion.text)
			}
		}

		if (cookieHeader !== "") {
			built = HttpClientRequest.setHeader(built, "Cookie", cookieHeader)
		}

		if (part._tag === "NoBody") {
			return built
		}

		const requestBody = yield* part.expand

		const withBody = HttpClientRequest.setBody(built, requestBody)

		if (requestBody._tag === "Empty") {
			return withBody
		}

		const contentType =
			part._tag === "Owned" ? (requestBody.contentType ?? part.mediaType) : part.mediaType

		return HttpClientRequest.setHeader(withBody, "Content-Type", contentType)
	})
