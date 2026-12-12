import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	isMatchFlags,
	isRegexFlags,
	type MatchFlags,
	type PatternSource,
	type Patterns,
	type RegexFlags
} from "@bjornpagen/grizzle-text/regex/parse"
import { builder } from "#compiler/core/builder.ts"
import { orThrow } from "#compiler/core/canonical.ts"
import { textColumn } from "#compiler/core/decoder.ts"
import { malformedDescription } from "#compiler/core/errors.ts"
import { int4Max } from "#compiler/core/integers.ts"
import { captureLoc, SourceLoc } from "#compiler/core/loc.ts"
import { builtMark, fieldMark } from "#compiler/core/phantom.ts"
import type { TextRefinement } from "#compiler/ir/pattern.ts"
import {
	type TextBytes,
	unboundedBytes,
	wildcardPattern,
	withinOctets
} from "#compiler/ir/scalar.ts"
import { Pattern } from "#compiler/scalar/regex/pattern.ts"
import {
	bareEnv,
	carrierSql,
	defineField,
	registeredText,
	registerTextDescriptor
} from "#compiler/scalar/registry.ts"
import { analyzeText, conjoined, withinBytes } from "#compiler/text/refinement.ts"
import type { PatternColumnField, PatternField, TextField } from "#compiler/types/fields/field.ts"
import type {
	Refused,
	RegexFlagsValidate,
	RegexInfer,
	RegexValidate
} from "#compiler/types/fields/regex.ts"

/**
 * str.regex, str.matches, str.and and str.bytes: the text field constructors.
 *
 * ArkRegex appears here only as a type: `regex.validate` checks the literal source at the type level and `regex.infer`
 * computes the host type, so `str.regex("^(yes|no)$")` is a field whose host type is "yes" | "no". The
 * import is `import type`, so no ArkRegex code, no RegExp and no matcher reaches the runtime. Each builder analyzes
 * its patterns where it is called (refinement.ts), once, and refuses one outside the admitted grammar, past
 * PostgreSQL's limits or matching no admitted text, at its call site, as every builder refuses a malformed argument;
 * the descriptor carries the proved analysis, which schema compilation and str.and read and never make again, and
 * PostgreSQL alone validates values.
 *
 * Inference is an overapproximation of membership: a narrow host type is not proof that a runtime string
 * matches, and a pattern ArkRegex cannot infer precisely widens, at worst to string. ArkRegex accepts constructs the
 * admitted grammar rejects (backreferences, lookarounds, property escapes); the grammar check, not the inference,
 * decides admission. `regex.as` assertions and RegExp objects are not accepted.
 *
 * A text field descriptor: its host type, its PostgreSQL base type, and its literal patterns, a non-empty conjunction
 * whose language is every text each pattern matches, a TextField (types/fields/field.ts) whose column is a
 * pattern-refined text column (core/decoder.ts textColumn): a cell's text is its value, a member of the patterns'
 * language, which PostgreSQL's CHECK enforces and the host type overapproximates. The host type is the field's
 * language, which a JavaScript value at it is one of; its domain is text, which a term of any patterns meets. Schema
 * compilation reads the field's Description from the descriptor registry (scalar/registry.ts registerTextDescriptor),
 * which carries its language as the text analysis proved it once, its patterns and its byte bound together, when the
 * descriptor was made.
 */
export interface RegexText<out Host extends string> extends TextField<Host> {
	readonly sql: "text"
}

/** The flags arguments of a call: none, or one flags value. */
type RegexFlagsArguments = readonly [] | readonly [flags: RegexFlags]

/** A flags argument typed as a union is refused (RegexFlagsValidate), with the message in the diagnostic. */
type RegexFlagsRefusal<A extends RegexFlagsArguments> = A extends readonly [
	infer F extends RegexFlags
]
	? [F] extends [RegexFlagsValidate<F>]
		? unknown
		: Refused<RegexFlagsValidate<F>>
	: unknown

/**
 * The flags a call resolves to, read through the type of its first flags argument: "u" when there is none.
 * The runtime resolves them through the same table, so the descriptor's flags have this type by
 * construction, and a call cannot claim "su" flags it did not pass.
 */
const flagsOf = Object.freeze({ u: "u", su: "su", undefined: "u" } as const)
type RegexFlagsOf<A extends RegexFlagsArguments> = (typeof flagsOf)[`${A[0]}`]

/** A JavaScript caller can pass what the types forbid; that is a malformed argument, thrown synchronously. */
const refuse = (capability: string): never => {
	throw malformedDescription(captureLoc("str.regex", []), capability)
}

/**
 * The admission core: refuses a source or a flags argument the types forbid. str.regex runs it on its arguments; a
 * test of what a JavaScript caller passes calls it directly.
 */
export const admitRegex = (source: unknown, flags: unknown): void => {
	if (typeof source !== "string") {
		refuse("a regex source string; a RegExp object or regex.as assertion is not accepted")
	}
	if (flags !== undefined && !isRegexFlags(flags)) {
		refuse('regex flags "u" or "su"')
	}
}

/** The first flags argument, undefined when there is none. */
const firstFlags = <A extends RegexFlagsArguments>(flags: A): A[0] => flags[0]

/**
 * The descriptor of a text its builder analyzed at `loc`, its call site: its declared patterns, none for every text, the
 * descriptor's patterns every text's pattern where it declares none; their refinement; and its byte bound, the language
 * the two prove together (text/refinement.ts withinBytes), a text no admitted value is within it refused at `loc`.
 */
const textField = <Host extends string>(
	declared: ReadonlyArray<PatternSource>,
	refinement: TextRefinement,
	bytes: TextBytes,
	loc: SourceLoc
): RegexText<Host> => {
	const patterns: Patterns = isNonEmpty(declared) ? declared : [wildcardPattern]
	return registerTextDescriptor(
		Object.freeze({
			...builtMark,
			...fieldMark,
			sql: "text",
			patterns: Object.freeze(patterns),
			column: textColumn<Host>()
		}),
		{
			declared,
			refinement,
			bytes,
			language: orThrow(withinBytes(refinement, patterns, bytes, loc))
		},
		loc
	)
}

/**
 * The descriptor of an admitted source and flags arguments, its one pattern analyzed where it is called and refused
 * there. Its host type is the one the caller names, its column's claim. str.regex is this over literal arguments, naming
 * the pattern's inferred language; a caller driving the runtime path over sources known only at run time calls it
 * directly.
 */
export const regexField = <Host extends string>(
	source: string,
	flags: RegexFlagsArguments
): RegexText<Host> => {
	const loc = captureLoc("str.regex", [])
	const first = firstFlags(flags)
	admitRegex(source, first)
	const resolved: RegexFlags = flagsOf[`${first}` as const]
	const patterns: Patterns = [Object.freeze({ source, flags: resolved })]
	return textField<Host>(patterns, orThrow(analyzeText(patterns, loc)), unboundedBytes, loc)
}

/** A JavaScript caller's str.bytes argument the types forbid: a malformed argument, thrown synchronously. */
const refuseBytes = (capability: string): never => {
	throw malformedDescription(captureLoc("str.bytes", []), capability)
}

/** A text descriptor a builder made, str.regex's, str.and's or str.bytes's, which a conjunction reads. */
const textDescriptor =
	"a text descriptor a builder made: str.regex(...), str.and(...) or str.bytes(...)"

/**
 * Every text's refinement, the analysis of the pattern of every text (ir/scalar.ts wildcardPattern), a tautology:
 * what str.bytes's text of no pattern is analyzed by, once, with the module.
 */
const everyText: TextRefinement = orThrow(
	analyzeText([wildcardPattern], SourceLoc("str.bytes", []))
)

/**
 * str.bytes(N): any text of at most N UTF-8 bytes, N from 0 to int4's greatest, which octet_length's integer result is
 * compared with. The bound is a refinement as a pattern is, not a type: the field's host type is string and its domain
 * text, so it meets any text, and its domain checks `octet_length(VALUE) <= N`; a key reads N as its bytes exactly. A
 * text of a pattern within N bytes is their conjunction, `str.and(str.bytes(N), str.regex(...))`, analyzed together:
 * its members of at most N bytes, one language and one domain however the two are written, a bound every member
 * already meets the pattern's own text, and a bound no member is within refused.
 */
const bytesConstructor = (bytes: number): RegexText<string> => {
	const loc = captureLoc("str.bytes", [])
	if (typeof bytes !== "number" || !Number.isSafeInteger(bytes) || bytes < 0 || bytes > int4Max) {
		return refuseBytes(
			`a byte bound: an integer from 0 to ${int4Max}, which octet_length's integer result is compared with`
		)
	}
	return textField<string>([], everyText, withinOctets(bytes), loc)
}

/** A JavaScript caller's str.and arguments the types forbid: a malformed argument, thrown synchronously. */
const refuseAnd = (at: number, capability: string): never => {
	throw malformedDescription(captureLoc("str.and", [at]), capability)
}

/** One text str.and joins, as its builder registered it. */
const admitMember = (member: unknown, at: number) =>
	registeredText(member) ?? refuseAnd(at, `${textDescriptor}, whose language the conjunction joins`)

/**
 * The host type of the texts str.and joins: each one's host type, intersected, since every value of the conjunction is
 * a value of each.
 */
export type JoinedHost<M extends ReadonlyArray<RegexText<string>>> = M extends readonly [
	RegexText<infer H>,
	...infer Rest extends ReadonlyArray<RegexText<string>>
]
	? H & JoinedHost<Rest>
	: string

/** The tighter of two byte bounds: none where neither has one. */
const tighterBytes = (a: TextBytes, b: TextBytes): TextBytes =>
	a.kind === "unbounded"
		? b
		: b.kind === "unbounded"
			? a
			: withinOctets(Math.min(a.octets, b.octets))

/**
 * str.and(a, b, ...): text of every language its texts hold at once, their intersection, within the tightest of their
 * byte bounds. Its patterns are each text's in order, each held to PostgreSQL's limits alone, and its domain checks
 * `VALUE ~ p AND VALUE ~ q ...`, one test for each pattern that tests anything, in the order of their languages' keys, a
 * pattern whose test the others make dropped where the text analysis proves it (text/refinement.ts testingOf), beside
 * the byte bound's test where some member passes it; its host type is the texts' host types intersected. Each text is
 * read as its builder analyzed it, so no pattern is analyzed again. So a conjunction of its texts in any order, or
 * beside a text another holds, has one key and one domain, and a conjunction no text matches, or none within its
 * bound, is refused where it is written.
 */
const andConstructor = <
	const M extends readonly [RegexText<string>, ...ReadonlyArray<RegexText<string>>]
>(
	...members: M
): RegexText<JoinedHost<M>> => {
	const loc = captureLoc("str.and", [])
	const given: ReadonlyArray<unknown> = members
	if (!isNonEmpty(given)) {
		return refuseAnd(0, "at least one text to join")
	}
	const texts = mapNonEmpty(given, admitMember)
	const declared = texts.flatMap((t) => t.declared)
	const [first, ...rest] = texts
	return textField<JoinedHost<M>>(
		declared,
		orThrow(
			conjoined(
				mapNonEmpty(texts, (t) => t.refinement),
				isNonEmpty(declared) ? declared : [wildcardPattern],
				loc
			)
		),
		rest.reduce((tightest, t) => tighterBytes(tightest, t.bytes), first.bytes),
		loc
	)
}

/**
 * The text of a Pattern's language within its byte bound (scalar/regex/pattern.ts Pattern bytes), its source read under
 * the flags "u" a Pattern is admitted under: str.matches(lexicalForm(T)) a lexical field, which casts into T total, and
 * str.matches(numericText) a decimal text Text.parseNumeric reads total.
 */
const patternText = <Host extends string>(pattern: Pattern): RegexText<Host> => {
	const loc = captureLoc("str.regex", [])
	const flags: RegexFlags = "u"
	const patterns: Patterns = [Object.freeze({ source: pattern.source, flags })]
	return textField<Host>(patterns, orThrow(analyzeText(patterns, loc)), pattern.bytes, loc)
}

/** The regex is mandatory and the flags default to "u". Both are literals. */
const regexConstructor = <
	const S extends string,
	const A extends RegexFlagsArguments = readonly []
>(
	source: RegexValidate<S, RegexFlagsOf<A>>,
	...flags: A & RegexFlagsRefusal<A>
): RegexText<RegexInfer<S, RegexFlagsOf<A>>> =>
	regexField<RegexInfer<S, RegexFlagsOf<A>>>(source, flags)

/**
 * str.matches(pattern): the text of a Pattern's language within its byte bound (patternText), what Text.matches over
 * the pattern guards: str.matches(lexicalForm(T)) a lexical field, str.matches(numericText) a decimal text within its
 * bytes. A JavaScript caller's argument of no Pattern is a malformed argument, thrown synchronously.
 */
const matchesConstructor = <S extends string>(pattern: Pattern<S>): RegexText<RegexInfer<S, "u">> =>
	Pattern.is(pattern) ? patternText(pattern) : refuseMatches()

/** A JavaScript caller's str.matches argument of no Pattern: a malformed argument, thrown synchronously. */
const refuseMatches = (): never => {
	throw malformedDescription(
		captureLoc("str.matches", []),
		"a Pattern: Text.pattern(source), Xml.pattern(source), lexicalForm(T), float8Text or numericText"
	)
}

/**
 * str.pattern: a closed relation's text of Text.matches patterns, each value a pattern of grizzle's grammar under the
 * flags "u", which `Text.matches(x, R.at(field, k...))` reads by key. Each value is admitted once, where the relation
 * is read (check/closed.ts), and the relation's constants carry each one's ARE beside it (physical/ddl/constants.ts),
 * so a match reads the ARE by the key its value is read by and translates nothing as it runs. A field of any other
 * relation refuses it, since only a closed relation's values are known where the schema compiles.
 */
const patternDescriptor: PatternField = defineField(
	{},
	carrierSql.text,
	{ kind: "pattern" },
	{ column: textColumn<string>() },
	SourceLoc("str.pattern", []),
	bareEnv
)

/**
 * Text.patternColumn(flags): a relation parameter's column of Text.matches patterns a call states, each a source in
 * grizzle's grammar read under `flags` (ir/scalar.ts callPatternType), admitted row by row where the call's parameters
 * are read and sent as the ARE of each one's IR. A field of a stored relation refuses it, and so does every operator but
 * a match's pattern (scalar/compute/typing.ts callPatternRefused).
 */
export const patternColumnDescriptor = <const F extends MatchFlags>(
	flags: F
): PatternColumnField<F> => {
	if (!isMatchFlags(flags)) {
		refuse('pattern column flags "u", "su", "iu" or "isu"')
	}
	return defineField(
		{ flags },
		carrierSql.text,
		{ kind: "callPattern", flags },
		{ column: textColumn<string>() },
		SourceLoc("Text.patternColumn", []),
		bareEnv
	)
}

interface Str {
	readonly regex: typeof regexConstructor
	readonly matches: typeof matchesConstructor
	readonly and: typeof andConstructor
	readonly bytes: typeof bytesConstructor
	readonly pattern: PatternField
}

/** Bare `str` is not a field descriptor: it has no host or SQL type, only the constructors and str.pattern. */
export const str: Str = Object.freeze({
	regex: builder("str.regex", [1, 2], regexConstructor),
	matches: builder("str.matches", [1, 1], matchesConstructor),
	and: builder("str.and", [1], andConstructor),
	bytes: builder("str.bytes", [1, 1], bytesConstructor),
	pattern: patternDescriptor
})
