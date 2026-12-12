import { builder, builderOfStatedArity } from "#compiler/core/builder.ts"
import { callFields, callRows, callTerm } from "#compiler/query/build/call.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { compute as C } from "#compiler/scalar/compute/builders.ts"
import { guarded } from "#compiler/scalar/compute/term.ts"
import type { RangeValue } from "#compiler/scalar/values/range.ts"
import { patternColumnDescriptor } from "#compiler/text/field.ts"
import type {
	BytesApi,
	CryptoApi,
	DistanceApi,
	FnApi,
	LogicApi,
	NetApi,
	NumApi,
	RangeApi,
	SearchApi,
	TextApi,
	TimeApi,
	TypeApi,
	XmlApi
} from "#compiler/types/compute/compute.ts"

/**
 * Public barrel: the scalar catalogue of expressions and their typing, in the namespaces whose domain each member reads
 * (types/compute/compute.ts), Bit the field barrel's, beside Bit.of. Predicate is the boolean term every area
 * threads, a term of a field's values the query barrel's TermOf<typeof F, P, O>, Meets the one relation a position
 * takes a term by, and Facts what a term's values are proved to have; LiteralOf and SqlOf are the field barrel's.
 *
 * Each namespace is the typed builders of packages/engine/src/scalar/compute bound to its public signature (TypeApi,
 * NumApi, …): every member is implemented under its signature, and returns the term its builder made, whose column the
 * builder read off its operand's or descriptor's carrier, or off the result table keyed by its operand's SQL type, so
 * the term has the column and SQL type the signature gives it by construction. A term's parameters and origin are
 * phantoms no runtime value holds. Logic.when hands its branch's function the term its guard holds, which is the
 * guard's subject with the guard's facts proved, and builds over the term the function returns.
 *
 * Type: a typed constant of a descriptor's type, a domain dropped to its base, and a checked cast, into a consumer's
 * domain under its key.
 */
export const Type: TypeApi = Object.freeze<TypeApi>({
	literal: builder<TypeApi["literal"]>("Type.literal", [2, 2], (type, value) =>
		C.literal(type, value)
	),
	base: builder<TypeApi["base"]>("Type.base", [1, 1], (x) => C.base(x)),
	cast: builderOfStatedArity<TypeApi["cast"]>(
		"Type.cast",
		[2],
		"its keys follow its target's type (MintKey), which Parameters erases",
		(x, to, ...key) => C.cast(x, to, ...key)
	)
})

/** Num: arithmetic, rounding and the numeric functions over the numeric family, and the guards over it. */
export const Num: NumApi = Object.freeze<NumApi>({
	add: builder<NumApi["add"]>("Num.add", [2, 2], (a, b) => C.add(a, b)),
	sub: builder<NumApi["sub"]>("Num.sub", [2, 2], (a, b) => C.sub(a, b)),
	mul: builder<NumApi["mul"]>("Num.mul", [2, 2], (a, b) => C.mul(a, b)),
	div: builder<NumApi["div"]>("Num.div", [2, 2], (a, b) => C.div(a, b)),
	mod: builder<NumApi["mod"]>("Num.mod", [2, 2], (a, b) => C.mod(a, b)),
	neg: builder<NumApi["neg"]>("Num.neg", [1, 1], (a) => C.neg(a)),
	quot: builder<NumApi["quot"]>("Num.quot", [2, 2], (a, b) => C.quot(a, b)),
	abs: builder<NumApi["abs"]>("Num.abs", [1, 1], (a) => C.abs(a)),
	sign: builder<NumApi["sign"]>("Num.sign", [1, 1], (a) => C.sign(a)),
	round: builder<NumApi["round"]>("Num.round", [2, 2], (a, scale) => C.round(a, scale)),
	trunc: builder<NumApi["trunc"]>("Num.trunc", [2, 2], (a, scale) => C.trunc(a, scale)),
	ceil: builder<NumApi["ceil"]>("Num.ceil", [1, 1], (a) => C.ceil(a)),
	floor: builder<NumApi["floor"]>("Num.floor", [1, 1], (a) => C.floor(a)),
	gcd: builder<NumApi["gcd"]>("Num.gcd", [2, 2], (a, b) => C.gcd(a, b)),
	lcm: builder<NumApi["lcm"]>("Num.lcm", [2, 2], (a, b) => C.lcm(a, b)),
	power: builderOfStatedArity<NumApi["power"]>(
		"Num.power",
		[2, 2],
		"Parameters of power is never: its base's precondition reads its exponent",
		(a, b) => C.power(a, b)
	),
	sqrt: builder<NumApi["sqrt"]>("Num.sqrt", [1, 1], (a) => C.sqrt(a)),
	widthBucket: builderOfStatedArity<NumApi["widthBucket"]>(
		"Num.widthBucket",
		[4, 4],
		"Parameters of widthBucket is never",
		(x, low, high, count) => C.widthBucket(x, low, high, count)
	),
	minScale: builderOfStatedArity<NumApi["minScale"]>(
		"Num.minScale",
		[1, 1],
		"Parameters of minScale is never",
		(a) => C.minScale(a)
	),
	floatBits: builder<NumApi["floatBits"]>("Num.floatBits", [1, 1], (x) => C.floatBits(x)),
	nonzero: builder<NumApi["nonzero"]>("Num.nonzero", [1, 1], (x) => C.nonzero(x)),
	nonnegative: builder<NumApi["nonnegative"]>("Num.nonnegative", [1, 1], (x) => C.nonnegative(x)),
	positive: builder<NumApi["positive"]>("Num.positive", [1, 1], (x) => C.positive(x)),
	isFinite: builder<NumApi["isFinite"]>("Num.isFinite", [1, 1], (x) => C.isFinite(x)),
	within: builder<NumApi["within"]>("Num.within", [3, 3], (x, low, high) => C.within(x, low, high))
})

/**
 * Logic: the comparisons, LEAST and GREATEST, the connectives and the conditionals, over any type they order or
 * compare, the one spelling of a comparison and a connective wherever a predicate stands.
 */
export const Logic: LogicApi = Object.freeze<LogicApi>({
	cond: builder<LogicApi["cond"]>("Logic.cond", [3, 3], (p, then, otherwise) =>
		C.cond(p, then, otherwise)
	),
	when: builder<LogicApi["when"]>("Logic.when", [3, 3], (guard, then, otherwise) =>
		C.when(guard, then(guard[guarded]), otherwise)
	),
	whenHolds: builder<LogicApi["whenHolds"]>("Logic.whenHolds", [3, 3], (guard, then, otherwise) =>
		C.whenHolds(guard, then(guard[guarded]), otherwise)
	),
	not: builder<LogicApi["not"]>("Logic.not", [1, 1], (p) => logicValue.not(p)),
	and: builder<LogicApi["and"]>("Logic.and", [1, 1], (ps) => logicValue.and(ps)),
	or: builder<LogicApi["or"]>("Logic.or", [1, 1], (ps) => logicValue.or(ps)),
	eq: builder<LogicApi["eq"]>("Logic.eq", [2, 2], (a, b) => logicValue.eq(a, b)),
	ne: builder<LogicApi["ne"]>("Logic.ne", [2, 2], (a, b) => logicValue.ne(a, b)),
	lt: builder<LogicApi["lt"]>("Logic.lt", [2, 2], (a, b) => logicValue.lt(a, b)),
	le: builder<LogicApi["le"]>("Logic.le", [2, 2], (a, b) => logicValue.le(a, b)),
	gt: builder<LogicApi["gt"]>("Logic.gt", [2, 2], (a, b) => logicValue.gt(a, b)),
	ge: builder<LogicApi["ge"]>("Logic.ge", [2, 2], (a, b) => logicValue.ge(a, b)),
	between: builder<LogicApi["between"]>("Logic.between", [3, 3], (a, low, high) =>
		logicValue.between(a, low, high)
	),
	in: builder<LogicApi["in"]>("Logic.in", [2, 2], (a, values) => logicValue.in(a, values)),
	least: builderOfStatedArity<LogicApi["least"]>(
		"Logic.least",
		[1],
		"its rest parameter's type is deferred, so its length is",
		(first, ...rest) => C.least(first, rest)
	),
	greatest: builderOfStatedArity<LogicApi["greatest"]>(
		"Logic.greatest",
		[1],
		"its rest parameter's type is deferred, so its length is",
		(first, ...rest) => C.greatest(first, rest)
	)
})

/**
 * Range: a range term's endpoints, of its endpoints' type, its domain's included, and its width, the plain difference of
 * its endpoints, an exact integer of an int4range's or an int8range's and an int4 count of days of a daterange's, each
 * read off the range alone.
 */
export const Range: RangeApi = Object.freeze<RangeApi>({
	lower: builder<RangeApi["lower"]>("Range.lower", [1, 1], (s) => C.lower(s)),
	upper: builder<RangeApi["upper"]>("Range.upper", [1, 1], (s) => C.upper(s)),
	width: builder<RangeApi["width"]>("Range.width", [1, 1], (s) => C.width(s))
})

/** A range's host value, its start and its end, as a read delivers one and a write takes it, half-open: [start, end). */
export type Range<E> = RangeValue<E>

/**
 * Text: text's lengths, concatenation, prefixes, suffixes and containment, patterns in grizzle's grammar and their
 * matches, transforms, references, cuts at the first of a set of characters and lexical parses.
 */
export const Text: TextApi = Object.freeze<TextApi>({
	charLength: builder<TextApi["charLength"]>("Text.charLength", [1, 1], (s) => C.charLength(s)),
	octetLength: builder<TextApi["octetLength"]>("Text.octetLength", [1, 1], (s) => C.octetLength(s)),
	utf16Length: builder<TextApi["utf16Length"]>("Text.utf16Length", [1, 1], (s) => C.utf16Length(s)),
	concat: builder<TextApi["concat"]>("Text.concat", [2, 2], (a, b) => C.concat(a, b)),
	startsWith: builder<TextApi["startsWith"]>("Text.startsWith", [2, 2], (a, b) =>
		C.startsWith(a, b)
	),
	endsWith: builder<TextApi["endsWith"]>("Text.endsWith", [2, 2], (a, b) => C.endsWith(a, b)),
	contains: builder<TextApi["contains"]>("Text.contains", [2, 2], (haystack, needle) =>
		C.contains(haystack, needle)
	),
	pattern: builder<TextApi["pattern"]>("Text.pattern", [1, 1], (source) => C.pattern(source)),
	patternParam: builder<TextApi["patternParam"]>("Text.patternParam", [2, 2], (name, flags) =>
		C.patternParam(name, flags)
	),
	patternColumn: builder<TextApi["patternColumn"]>("Text.patternColumn", [1, 1], (flags) =>
		patternColumnDescriptor(flags)
	),
	matches: builder<TextApi["matches"]>("Text.matches", [2, 2], (subject, pattern) =>
		C.matches(subject, pattern)
	),
	translate: builder<TextApi["translate"]>("Text.translate", [3, 3], (x, from, to) =>
		C.translate(x, from, to)
	),
	lowerAscii: builder<TextApi["lowerAscii"]>("Text.lowerAscii", [1, 1], (x) => C.lowerAscii(x)),
	lower: builder<TextApi["lower"]>("Text.lower", [1, 1], (x) => C.lowercase(x)),
	replaceWhitespace: builder<TextApi["replaceWhitespace"]>("Text.replaceWhitespace", [1, 1], (x) =>
		C.replaceWhitespace(x)
	),
	collapse: builder<TextApi["collapse"]>("Text.collapse", [1, 1], (x) => C.collapse(x)),
	resolveReference: builder<TextApi["resolveReference"]>(
		"Text.resolveReference",
		[2, 2],
		(base, reference) => C.resolveReference(base, reference)
	),
	cutBefore: builder<TextApi["cutBefore"]>("Text.cutBefore", [2, 2], (x, chars) =>
		C.cutBefore(x, chars)
	),
	cutFrom: builder<TextApi["cutFrom"]>("Text.cutFrom", [2, 2], (x, chars) => C.cutFrom(x, chars)),
	trim: builder<TextApi["trim"]>("Text.trim", [2, 2], (x, chars) => C.trim(x, chars)),
	replace: builder<TextApi["replace"]>("Text.replace", [3, 3], (x, from, to) =>
		C.replace(x, from, to)
	),
	parseFloat8: builder<TextApi["parseFloat8"]>("Text.parseFloat8", [1, 1], (x) => C.parseFloat8(x)),
	parseNumeric: builder<TextApi["parseNumeric"]>("Text.parseNumeric", [1, 1], (x) =>
		C.parseNumeric(x)
	)
})

/** Xml: XML Schema 1.0's pattern dialect, a pattern facet written in it and the test that a text is one. */
export const Xml: XmlApi = Object.freeze<XmlApi>({
	pattern: builder<XmlApi["pattern"]>("Xml.pattern", [1, 1], (source) => C.xsdPattern(source)),
	isPattern: builder<XmlApi["isPattern"]>("Xml.isPattern", [1, 1], (x) => C.isXsdPattern(x))
})

/** Crypto: a value's SHA-256 digest. */
export const Crypto: CryptoApi = Object.freeze<CryptoApi>({
	sha256: builder<CryptoApi["sha256"]>("Crypto.sha256", [1, 1], (x) => C.sha256(x))
})

/** Bytes: the text of UTF-8 bytes, and the bytes of a base64 text. */
export const Bytes: BytesApi = Object.freeze<BytesApi>({
	utf8Text: builder<BytesApi["utf8Text"]>("Bytes.utf8Text", [1, 1], (x) => C.utf8Text(x)),
	fromBase64: builder<BytesApi["fromBase64"]>("Bytes.fromBase64", [1, 1], (x) => C.fromBase64(x))
})

/** Distance: the distance between two vectors. */
export const Distance: DistanceApi = Object.freeze<DistanceApi>({
	cosine: builder<DistanceApi["cosine"]>("Distance.cosine", [2, 2], (a, b) =>
		C.cosineDistance(a, b)
	)
})

/** Search: a text search query made under a document's configuration, a document's match of one and its ranks. */
export const Search: SearchApi = Object.freeze<SearchApi>({
	websearch: builder<SearchApi["websearch"]>("Search.websearch", [1, 1], (text) =>
		C.websearchQuery(text)
	),
	plain: builder<SearchApi["plain"]>("Search.plain", [1, 1], (text) => C.plainQuery(text)),
	matches: builder<SearchApi["matches"]>("Search.matches", [2, 2], (document, query) =>
		C.textMatches(document, query)
	),
	rank: builder<SearchApi["rank"]>("Search.rank", [2, 2], (document, query) =>
		C.textRank(document, query)
	),
	rankCd: builder<SearchApi["rankCd"]>("Search.rankCd", [2, 2], (document, query) =>
		C.textRankCd(document, query)
	)
})

/** Net: the containment of the network address types, inet and cidr. */
export const Net: NetApi = Object.freeze<NetApi>({
	within: builder<NetApi["within"]>("Net.within", [2, 2], (a, b) => C.netWithin(a, b)),
	strictlyWithin: builder<NetApi["strictlyWithin"]>("Net.strictlyWithin", [2, 2], (a, b) =>
		C.netStrictlyWithin(a, b)
	),
	contains: builder<NetApi["contains"]>("Net.contains", [2, 2], (a, b) => C.netContains(a, b)),
	strictlyContains: builder<NetApi["strictlyContains"]>("Net.strictlyContains", [2, 2], (a, b) =>
		C.netStrictlyContains(a, b)
	),
	overlaps: builder<NetApi["overlaps"]>("Net.overlaps", [2, 2], (a, b) => C.netOverlaps(a, b))
})

/** Time: a zone's wall clock at an instant, by PostgreSQL's tzdata, and a date's epoch day and the date of one. */
export const Time: TimeApi = Object.freeze<TimeApi>({
	wall: builder<TimeApi["wall"]>("Time.wall", [2, 2], (instant, zone) => C.wall(instant, zone)),
	epochDay: builder<TimeApi["epochDay"]>("Time.epochDay", [1, 1], (date) => C.epochDay(date)),
	dateOfEpochDay: builder<TimeApi["dateOfEpochDay"]>("Time.dateOfEpochDay", [1, 1], (days) =>
		C.dateOfEpochDay(days)
	)
})

/** Fn: a declared function called at its arguments, for its value, its rows or its one row. */
export const Fn: FnApi = Object.freeze<FnApi>({
	call: builder<FnApi["call"]>("Fn.call", [2, 2], (f, args) => callTerm(f, args)),
	rows: builder<FnApi["rows"]>("Fn.rows", [2, 2], (f, args) => callRows(f, args)),
	row: builder<FnApi["row"]>("Fn.row", [2, 2], (f, args) => callFields(f, args))
})

export { floatBits } from "#compiler/scalar/compute/float.ts"

export type { AvgSql, PlainHost, QuotientSql, SumSql } from "#compiler/scalar/compute/tables.ts"
export type { BaseOf, Facts, Meets, Predicate } from "#compiler/types/core/phantom.ts"
export type { Scalar } from "#compiler/types/compute/scalar.ts"
