/**
 * `@bjornpagen/grizzle-schema`, imported as `g` by schema modules only: layers and their members (schema.ts), reads,
 * programs and access (query.ts, program.ts), field types, how a base attribute is written, literals and operators.
 * Every value is plain; the command line runs the schema modules and describes what they export (desc-of.ts descOf) for
 * the engine (desc.ts).
 */

import { Decimal, type DecimalFault, type DecimalRead } from "@bjornpagen/grizzle-text/decimal"
import { Sha256, type Sha256Fault, type Sha256Read } from "@bjornpagen/grizzle-text/digest"
import { regex as arkRegex } from "arkregex"
import { recordAs, resultAs, readingAs } from "#schema/claim.ts"
import type * as D from "#schema/desc.ts"
import { patternFaultMessage, readSource } from "#schema/pattern-source.ts"
import type { Accumulated, Claims, Constant, NoExtra, Plane, ReadOf } from "#schema/schema.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	type BaseField,
	type Bool,
	type Expr,
	expr,
	type FieldType,
	type Heading,
	type Field,
	type Free,
	here,
	givenTerm,
	leaf,
	type Literals,
	type Lower,
	type Order,
	type PatternTy,
	type Refusal,
	refusedWhen,
	foreignOrigins,
	foreignFields,
	isBaseField,
	type Row,
	rowOfHeading,
	type TransactionClock,
	type Ty,
	type UpTo,
	type WriteKind,
	type Valued,
	valued,
	type Within
} from "#schema/value.ts"

export {
	actionBudget,
	admitsWrites,
	allTuples,
	appsRead,
	appsReadAndWrite,
	appResource,
	appView,
	bodyValidator,
	borderless,
	cacheImmutable,
	cacheNoCache,
	cacheNoStore,
	cachePrivateMaxAge,
	choiceField,
	call,
	cspSetting,
	DELETE,
	elicit,
	forApp,
	forModel,
	forModelAndApp,
	forPrincipal,
	forProgram,
	expected,
	expectedRefusal,
	GET,
	guarded,
	keysOf,
	http,
	interactive,
	load,
	LockScope,
	loginRole,
	MaxGrowth,
	mcp,
	noForeignRoot,
	noView,
	outcomeArm,
	refuseUnless,
	refuseWhen,
	unchangedUnless,
	unchangedWhen,
	parallel,
	PATCH,
	POST,
	prefersBorder,
	principal,
	psqlLogin,
	PUT,
	query,
	queryDefault,
	queryDefaultAs,
	queryNonEmpty,
	queryOne,
	queryParam,
	queryParamAs,
	policy,
	scope,
	scopeThrough,
	snapshot,
	route,
	rowValidator,
	sequential,
	sqlTool,
	textField,
	textResource,
	tool,
	transition,
	tuples,
	tuplesOf,
	tuplesOfEach,
	tuplesWhere,
	unconfirmed,
	updateProgram,
	viewless,
	yesNoField,
	watch
} from "#schema/program.ts"
export type {
	ActionBudget,
	ActionBudgetLimits,
	AppResource,
	ConfirmField,
	CspEntry,
	CspSetting,
	CspSources,
	Endpoint,
	ExpectedOutcome,
	ExpectedRefusalStatus,
	ExpectedStatus,
	ForeignRootTarget,
	Gate,
	NoForeignRoot,
	TextResource,
	View,
	Visibility,
	LoginRole,
	Policy,
	Principal,
	Scope,
	AnyProgram,
	AnyTransition,
	AnyQueryProgram,
	Bindable,
	BindArgs,
	BuiltRoute,
	CacheNoStore,
	HeaderParamCheck,
	Method,
	NoParams,
	ParamSpecs,
	PathParam,
	PathParams,
	Program,
	PsqlLogin,
	QueryBody,
	QueryOver,
	OverParams,
	Route,
	RouteBase,
	RouteMethods,
	RouteQueryParam,
	Segment,
	SqlTool,
	StaticRouteCache,
	SuccessStatusCode,
	ValidatorSpec,
	QueryProgram,
	AnySnapshotProgram,
	BodyCardinality,
	BodyRead,
	BodyTags,
	SnapshotBodies,
	SnapshotBody,
	SnapshotProgram,
	SnapshotReads,
	SnapshotStart,
	Transition,
	Update,
	GuardedChange,
	CallerRow,
	CallerRows,
	TuplesOfEach,
	SumValueOf,
	LiteralTuple,
	LiteralTuples,
	OutcomeArm,
	Watch
} from "#schema/program.ts"
export {
	asc,
	bidirectional,
	desc,
	keyset,
	many,
	nonEmpty,
	one,
	positioned,
	relationParam
} from "#schema/query.ts"
export type {
	AnyServed,
	GuardBody,
	RuleArms,
	InductiveBody,
	OverBody,
	OverRead,
	PageForm,
	Param,
	ReadOver,
	RecursiveArms,
	RuleBody,
	RelationParam,
	Served,
	ServedRows
} from "#schema/query.ts"
export {
	added,
	anyFirstInsert,
	attested,
	bulk,
	checkedRefinement,
	arms,
	claims,
	constant,
	denialConstraint,
	denseSequence,
	derivedRelation,
	derivedRelationKeyed,
	disclosed,
	emptySet,
	enumeration,
	erasable,
	erasableLink,
	eraseGuard,
	firstWriterWinsKey,
	fn,
	fromToken,
	fromTokenClaim,
	hidden,
	hierarchy,
	by,
	callerWritten,
	positionWritten,
	unordered,
	immutable,
	inclusion,
	key,
	keyed,
	kept,
	layer,
	lockGroup,
	mutable,
	on,
	overlap,
	plpgsql,
	pred,
	refinement,
	relation,
	relationFn,
	relationUnder,
	running,
	schema,
	select,
	sequence,
	slots,
	counted,
	countStep,
	fold,
	Monoid,
	notRunning,
	sql,
	stable,
	sum,
	armCheck,
	noCheck,
	tupleConstraint,
	unorderedEnumeration,
	valueStep,
	volatile,
	writeOnce
} from "#schema/schema.ts"
export type {
	Arms,
	ArmTerms,
	Claims,
	ArmNames,
	ClaimsHeading,
	ReadOf,
	Constant,
	Constraint,
	DefinedLayer,
	Enumeration,
	HoldsRelations,
	Layer,
	RelationsByName,
	RelationsOf,
	LockGroup,
	Family,
	AccumulatedKeys,
	Plane,
	Running,
	StepOf,
	CountStep,
	ValueStep,
	Mode,
	Refinement,
	Relation,
	Sum
} from "#schema/schema.ts"
export {
	externalPrincipal,
	externalPublication,
	grant,
	importRelation as import,
	pinnedDigest,
	publish,
	sameBundle
} from "#schema/publish.ts"
export type {
	ExternalPrincipal,
	ExternalPublication,
	FieldsOf,
	Grant,
	GrantTarget,
	ImportSource,
	PinnedDefinition,
	Publication
} from "#schema/publish.ts"
export type {
	Expr,
	Field,
	FieldType,
	Heading,
	Member,
	Order,
	Refusal,
	Row,
	TransactionClock,
	Ty,
	Valued,
	Within
} from "#schema/value.ts"
export type { GuardRule, Var, Vars } from "#schema/rule.ts"

/** A primitive type's tag. */
export type Prim<K extends string> = readonly ["prim", K]

/** A type and its literals, each of the type's own tag. */
export type Typed<T extends Ty, V> = FieldType<T> & Literals<T, V>

const scalarType = <K extends D.ScalarKind, V>(
	kind: K,
	valueOf: (value: V) => D.Value
): Typed<Prim<K>, V> => {
	const ty: Prim<K> = ["prim", kind]
	return {
		ty,
		type: () => ({ kind }),
		refusals: [],
		of: (value) => valued({ ty, type: () => ({ kind }) }, () => valueOf(value), [])
	}
}

/** A scalar type whose literals are PostgreSQL's input texts of it. */
const textual = <K extends D.ScalarKind>(kind: K): Typed<Prim<K>, string> =>
	scalarType(kind, (value: string) => ({ kind: "typed", type: { kind }, text: value }))

const integerType = <K extends D.ScalarKind>(kind: K): Typed<Prim<K>, bigint> =>
	scalarType(kind, (value: bigint) => ({ kind: "integer", integer: value.toString() }))

export const bool: Typed<Prim<"bool">, boolean> = scalarType("bool", (value: boolean) => ({
	kind: "boolean",
	boolean: value
}))
export const int2: Typed<Prim<"int2">, bigint> = integerType("int2")
export const int4: Typed<Prim<"int4">, bigint> = integerType("int4")
export const int8: Typed<Prim<"int8">, bigint> = integerType("int8")
export const natural: Typed<Prim<"natural">, bigint> = integerType("natural")
export const float4: Typed<Prim<"float4">, string> = textual("float4")
export const float8: Typed<Prim<"float8">, string> = textual("float8")
export const money: Typed<Prim<"money">, string> = textual("money")
export const date: Typed<Prim<"date">, string> = textual("date")
export const timestamp: Typed<Prim<"timestamp">, string> = textual("timestamp")
export const uuid: Typed<Prim<"uuid">, string> = textual("uuid")
/** A digest literal from its host value: bytea's input text of its 32 bytes, `\\x` and their hex. */
export const sha256: Typed<Prim<"sha256">, Sha256> = scalarType("sha256", (value: Sha256) => ({
	kind: "typed",
	type: { kind: "sha256" },
	text: `\\x${Sha256.toHex(value)}`
}))
export const inet: Typed<Prim<"inet">, string> = textual("inet")
export const cidr: Typed<Prim<"cidr">, string> = textual("cidr")

export type Text = Prim<"text">
export type Numeric = Prim<"numeric">
export type Bytea = Prim<"bytea">

/**
 * The host values of the schema's types a read returns and a call takes, as the codecs carry them: a `numeric` is a
 * Decimal (its finite decimal text as numeric_out prints it, branded), a `sha256` a Sha256 (its 32 bytes, branded).
 */
export { Decimal, type DecimalFault, type DecimalRead, Sha256, type Sha256Fault, type Sha256Read }

const numericTy: Numeric = ["prim", "numeric"]

/** A numeric type at `precision`, its literals written from their host values: a Decimal's text, a bigint's digits. */
const numericType = <V extends Decimal | bigint>(
	precision: D.NumericPrecision
): Typed<Numeric, V> => ({
	ty: numericTy,
	type: () => ({ kind: "numeric", precision }),
	refusals: [],
	of: (value) =>
		valued(
			{ ty: numericTy, type: () => ({ kind: "numeric", precision }) },
			() => ({ kind: "typed", type: { kind: "numeric", precision }, text: value.toString() }),
			[]
		)
})

/** numeric with no typmod, which holds every numeric value. */
export const numeric: Typed<Numeric, Decimal> = numericType({ kind: "any" })

/** numeric with no typmod holding only integers, of any size: its literals are bigints, so tsc refuses a fraction. */
export const integral: Typed<Numeric, bigint> = numericType({ kind: "integral" })

/**
 * numeric(precision, scale). A literal that does not fit its typmod is refused by the engine (GZ0205), never rounded.
 */
export const numericOf = (precision: number, scale: number): Typed<Numeric, Decimal> =>
	numericType({ kind: "fixed", precision, scale })

/** Each line terminator and the escape a pattern source writes for it. */
const lineTerminatorEscapes: ReadonlyMap<string, string> = new Map([
	["\n", "\\n"],
	["\r", "\\r"],
	["\u2028", "\\u2028"],
	["\u2029", "\\u2029"]
])

/**
 * A pattern's source as the description holds it, one text however its author spelled it: an escaped `/` (a regular
 * expression literal's delimiter, `\/`) is the `/` itself, which PostgreSQL's ARE reads alike; a line terminator is its
 * escape (`\n`, `\r`, `\u2028`, `\u2029`), never the character; and the empty source is `(?:)`. Read by grizzle's
 * pattern grammar where it is written (pattern-source.ts, the description reader's own): one outside it is refused
 * GZ0208 at that call, so no description holds a source its reader refuses.
 */
const writtenSource = (written: string): string => {
	const source = written === "" ? "(?:)" : written
	let out = ""
	for (let i = 0; i < source.length; i += 1) {
		const c = source[i] ?? ""
		const next = source[i + 1] ?? ""
		if (c === "\\" && next === "/") {
			out += "/"
			i += 1
		} else if (c === "\\") {
			out += c + next
			i += 1
		} else {
			out += lineTerminatorEscapes.get(c) ?? c
		}
	}
	return out
}

const textTy: Text = ["prim", "text"]

/** A text literal: the description's text value, refused at descOf when not NFC (never normalized). */
const textLiteral = (value: string): Valued<Text> =>
	valued(
		{ ty: textTy, type: () => ({ kind: "text", patterns: [], bytes: { kind: "unbounded" } }) },
		() => ({ kind: "text", text: value }),
		[]
	)

/**
 * A pattern of the description: its source and its mode, Unicode always (a pattern reads code points, never UTF-16
 * halves), and `.` matching a line break only under `g.regexDotAll`. `P` is arkregex's inference of the texts it
 * matches, a text type's literal type.
 */
export interface Pattern<P extends string> {
	readonly pattern: D.Pattern
	/** A source outside grizzle's pattern grammar, refused GZ0208 at the call that wrote it. */
	readonly refusals: ReadonlyArray<Refusal>
	/** The literal of a text the pattern matches, `P` its inferred type, so tsc refuses one it does not match. */
	readonly of: (value: P) => Valued<Text>
}

const patternOf = <P extends string>(
	src: string,
	flags: D.NonEmpty<D.PatternFlag>,
	span: SourceSpan
): Pattern<P> => {
	const source = writtenSource(src)
	const read = readSource(source)
	return {
		pattern: { source, flags },
		refusals:
			read.kind === "refused"
				? [{ code: "GZ0208", span, message: patternFaultMessage(source, read.fault) }]
				: [],
		of: (value) => textLiteral(value)
	}
}

/** `g.regex("^i_[0-9a-z]{1,32}$")`: a pattern in Unicode mode, tsc refusing a source arkregex cannot parse. */
export const regex = <const S extends string>(
	src: arkRegex.validate<S, "u">
): Pattern<arkRegex.infer<S, "u">> => patternOf(src, ["u"], here())

/** A pattern in Unicode mode whose `.` also matches a line break. */
export const regexDotAll = <const S extends string>(
	src: arkRegex.validate<S, "su">
): Pattern<arkRegex.infer<S, "su">> => patternOf(src, ["s", "u"], here())

/**
 * `g.regexOf(source)`: a pattern in Unicode mode from a source a program computes (a class over Unicode data, too long
 * for tsc to read as a literal), the same pattern `g.regex` makes of that text: tsc checks nothing of it, and
 * grizzle's pattern grammar reads it here, refusing one outside it GZ0208 at this call, never the engine or PostgreSQL.
 */
export const regexOf = (source: string): Pattern<string> => patternOf(source, ["u"], here())

/** `g.regexDotAllOf(source)`: `g.regexOf` whose `.` also matches a line break, the same pattern `g.regexDotAll` makes. */
export const regexDotAllOf = (source: string): Pattern<string> =>
	patternOf(source, ["s", "u"], here())

/**
 * `g.base64`: RFC 4648's canonical base64 (sections 4 and 3.5), the standard alphabet, padded: whole quanta of four
 * characters, the last of two or three characters and `=` padding, whose final character's unused bits are zero, so
 * one byte string has one text (a key over it holds no two encodings of one value). A named pattern, read as any other (`g.str.matching(g.base64)`).
 */
export const base64: Pattern<string> = regex(
	"^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=)?$"
)

const patternTy: PatternTy = ["pattern"]

/**
 * A pattern source that restates its flags: an ARE director (`***`) or embedded options (`(?`), which the flags its
 * type states would no longer decide. Refused here, and at a call (the generated function's check) alike.
 */
const restatesFlags = (source: string): boolean =>
	source.startsWith("***") || source.startsWith("(?")

/**
 * `g.pattern()`, `g.pattern("i")`, `g.pattern("i", "s")`: the type of a regular expression a caller states, a
 * parameter's or a relation parameter's attribute's, matched by `g.matches` under its flags (desc.ts MatchFlag: `i`
 * case-insensitive, `s` a `.` matching a line break), code points always. It is never stored, compared or projected.
 * PostgreSQL's ARE admits a source: a call stating one it refuses is refused naming the parameter. A literal
 * (`.of(source)`) is a constant pattern. A flag twice, or a source beginning `***` or `(?`, is refused (GZ0102).
 */
export const pattern = (...flags: ReadonlyArray<D.MatchFlag>): Typed<PatternTy, string> => {
	const span = here()
	const type: D.Type = { kind: "pattern", flags }
	const refusals = refusedWhen(
		new Set(flags).size !== flags.length,
		"GZ0102",
		span,
		"a pattern's flags are a set: i and s each at most once"
	)
	return {
		ty: patternTy,
		type: () => type,
		refusals,
		of: (source) =>
			valued({ ty: patternTy, type: () => type }, () => ({ kind: "typed", type, text: source }), [
				...refusals,
				...refusedWhen(
					restatesFlags(source),
					"GZ0102",
					here(),
					`the pattern ${JSON.stringify(source)} restates its flags (a source begins neither *** nor (?)`
				)
			])
	}
}

const textType = <V extends string>(
	patterns: ReadonlyArray<PatternOf>,
	bytes: Bound,
	of: (value: V) => Valued<Text>
): Typed<Text, V> => ({
	ty: textTy,
	type: (l) => ({ kind: "text", patterns: patterns.map((p) => p.pattern), bytes: bytes.bound(l) }),
	refusals: [...bytes.refusals, ...patterns.flatMap((p) => p.refusals)],
	of
})

/**
 * A text type within `bytes`: its description's bound and its type's Within read the one value, so the bound a
 * consumer's type requires is the bound the engine sizes keys by.
 */
const boundedText = <V extends string, const B extends TextBytes>(
	patterns: ReadonlyArray<PatternOf>,
	bytes: B,
	span: SourceSpan,
	of: (value: V) => Valued<Text>
): Typed<Text, V> & Within<B> => ({
	...textType(patterns, textBound(bytes, span), of),
	within: bytes
})

/**
 * `g.TextWithin<803>`: a type whose stated byte bound is at most 803 bytes (`g.str.bytes(n)`,
 * `g.str.matchingWithin(p, n)` or a refinement over one, n from 1 to 803), so a consumer requires a text that fits a key
 * of its own: a bound the author did not state as a count (`g.keyTextBytes`, a number tsc does not know) is none.
 */
export type TextWithin<Max extends number> = Within<UpTo<Max>>

/**
 * `g.keyTextBytes([ReleaseId, KgId])`: the most UTF-8 bytes a text holds as itself beside `fields` in one B-tree
 * entry, whatever their order (PostgreSQL's entry limit less the entry's header and each field at its widest), so a
 * key of the text beside them fits by construction. The engine sizes it from the fields' stored widths when it
 * compiles; a field of no byte bound, or fields that leave no byte, are refused there. A text type takes it wherever
 * it takes a byte count (`str.bytes`, `str.matchingWithin`, `str.matchingAllWithin`).
 */
export interface KeyTextBytes {
	readonly keyTextBytes: D.NonEmpty<FieldType<Ty>>
}

export const keyTextBytes = (fields: D.NonEmpty<FieldType<Ty>>): KeyTextBytes => ({
	keyTextBytes: fields
})

/** A text's byte bound as its author states it: a count of bytes, or the bytes beside a key's other fields. */
export type TextBytes = number | KeyTextBytes

/** A byte bound, lowered where its type is (a bound beside fields names their types), and its refusals. */
interface Bound {
	readonly bound: (l: Lower) => D.ByteBound
	readonly refusals: ReadonlyArray<Refusal>
}

const unbounded: Bound = { bound: () => ({ kind: "unbounded" }), refusals: [] }

const textBound = (bytes: TextBytes, span: SourceSpan): Bound => {
	if (typeof bytes === "number") {
		const b = atMost(bytes, span)
		return { bound: () => b.bound, refusals: b.refusals }
	}
	const [first, ...rest] = bytes.keyTextBytes
	return {
		bound: (l) => ({ kind: "beside", fields: [first.type(l), ...rest.map((f) => f.type(l))] }),
		refusals: bytes.keyTextBytes.flatMap((f) => f.refusals)
	}
}

const atMost = (
	bytes: number,
	span: SourceSpan
): { readonly bound: D.ByteBound; readonly refusals: ReadonlyArray<Refusal> } => ({
	bound: { kind: "atMost", bytes },
	refusals: refusedWhen(
		!Number.isSafeInteger(bytes) || bytes < 1,
		"GZ0102",
		span,
		"a byte bound is at least one byte"
	)
})

const byteaTy: Bytea = ["prim", "bytea"]

const byteaType = (
	bytes: D.ByteBound,
	content: D.ByteContent,
	refusals: ReadonlyArray<Refusal>
): Typed<Bytea, string> => ({
	ty: byteaTy,
	type: () => ({ kind: "bytea", bytes, content }),
	refusals,
	of: (value) =>
		valued(
			{ ty: byteaTy, type: () => ({ kind: "bytea", bytes, content }) },
			() => ({ kind: "typed", type: { kind: "bytea", bytes, content }, text: value }),
			refusals
		)
})

/**
 * Byte strings: any bytes, any bytes within a byte bound, or a valid UTF-8 encoding within one, stored exactly as given
 * (never normalized); PostgreSQL's CHECKs refuse a value past the bound or not UTF-8. Literals are PostgreSQL's input
 * texts of bytea.
 */
export const bytea: {
	readonly any: Typed<Bytea, string>
	readonly bytes: (bytes: number) => Typed<Bytea, string>
	readonly utf8: (bytes: number) => Typed<Bytea, string>
} = {
	any: byteaType({ kind: "unbounded" }, { kind: "opaque" }, []),
	bytes: (bytes) => {
		const b = atMost(bytes, here())
		return byteaType(b.bound, { kind: "opaque" }, b.refusals)
	},
	utf8: (bytes) => {
		const b = atMost(bytes, here())
		return byteaType(b.bound, { kind: "utf8" }, b.refusals)
	}
}

/**
 * Text types: any text, by byte bound, matching an arkregex pattern, or both. Every text is NFC. A text matching a
 * pattern takes its literals at the pattern's inferred type, so tsc refuses a literal the pattern does not match; at
 * run time PostgreSQL's domain CHECK alone checks values.
 */
export const str: {
	readonly any: Typed<Text, string>
	readonly bytes: <const B extends TextBytes>(bytes: B) => Typed<Text, string> & Within<B>
	readonly matching: <P extends string>(pattern: Pattern<P>) => Typed<Text, P>
	readonly matchingWithin: <P extends string, const B extends TextBytes>(
		pattern: Pattern<P>,
		bytes: B
	) => Typed<Text, P> & Within<B>
	/** A text every one of `patterns` (two or more) matches, its literals of every pattern's type. */
	readonly matchingAll: <const Ps extends Patterns>(patterns: Ps) => Typed<Text, LiteralOfAll<Ps>>
	/** A text every one of `patterns` matches, within `bytes` bytes. */
	readonly matchingAllWithin: <const Ps extends Patterns, const B extends TextBytes>(
		patterns: Ps,
		bytes: B
	) => Typed<Text, LiteralOfAll<Ps>> & Within<B>
} = {
	any: textType([], unbounded, textLiteral),
	bytes: (bytes) => boundedText([], bytes, here(), textLiteral),
	matching: (matcher) => textType([matcher], unbounded, matcher.of),
	matchingWithin: (matcher, bytes) => boundedText([matcher], bytes, here(), matcher.of),
	matchingAll: (patterns) => textType(patterns, unbounded, textLiteral),
	matchingAllWithin: (patterns, bytes) => boundedText(patterns, bytes, here(), textLiteral)
}

/** Two or more patterns a text type conjoins. */
type Patterns = readonly [PatternOf, PatternOf, ...ReadonlyArray<PatternOf>]

/** A pattern whatever its literals' type (Pattern is invariant in them). */
type PatternOf = { readonly pattern: D.Pattern; readonly refusals: ReadonlyArray<Refusal> }

/** The literals every one of `Ps` matches: the intersection of their inferred types. */
type LiteralOfAll<Ps extends Patterns> = (
	Ps[number] extends infer Q ? (Q extends Pattern<infer P> ? (p: P) => void : never) : never
) extends (p: infer I) => void
	? I & string
	: never

/**
 * The endpoint types PostgreSQL 19 has built-in range types of (int4range, int8range, numrange, daterange, tstzrange),
 * and a refinement over one (Scalar.Registry RangeEndpoint); a range over anything else is refused (GZ0233).
 */
export type RangeEnd = Prim<"int4" | "int8" | "numeric" | "date" | "timestamp">
export type RangeEndpoint = RangeEnd | readonly ["refinement", string, RangeEnd]

export const range = <E extends RangeEndpoint>(
	endpoint: FieldType<E>
): FieldType<readonly ["range", E]> => ({
	ty: ["range", endpoint.ty],
	type: (l) => ({ kind: "range", endpoint: endpoint.type(l) }),
	refusals: endpoint.refusals
})

/** A pgvector vector of `dimensions` dimensions, its count in its tag, so cosineDistance takes two of one count. */
export const vector = <const N extends number>(
	dimensions: N
): Typed<readonly ["vector", N], string> => {
	const ty: readonly ["vector", N] = ["vector", dimensions]
	const type = (): D.Type => ({ kind: "vector", dimensions })
	return {
		ty,
		type,
		refusals: [],
		of: (value) => valued({ ty, type }, () => ({ kind: "typed", type: type(), text: value }), [])
	}
}

export type Search<C extends D.SearchConfiguration = D.SearchConfiguration> = readonly ["search", C]

/** A text search document (`tsvector`) built under `configuration`, its configuration in its tag. */
export const search = <const C extends D.SearchConfiguration>(
	configuration: C
): FieldType<Search<C>> => ({
	ty: ["search", configuration],
	type: () => ({ kind: "search", configuration }),
	refusals: []
})

const written = <T extends Ty, W extends WriteKind>(
	type: FieldType<T>,
	writeKind: W,
	writing: BaseField<T, W>["writing"],
	refusals: ReadonlyArray<Refusal>
): BaseField<T, W> => ({
	ty: type.ty,
	type: type.type,
	writeKind,
	writing,
	refusals: [...type.refusals, ...refusals]
})

/** The types a transaction time is written at: a timestamp, or epoch microseconds in an int8 or a refinement over one. */
export type ClockType = Prim<"timestamp"> | Prim<"int8"> | Refined<Prim<"int8">>

/**
 * `g.transactionTime(g.timestamp)`, `g.transactionTime(DocumentInstant)`: an attribute the database writes with the
 * writing transaction's instant (PostgreSQL's transaction_timestamp(), one value per call) at its declared type: a
 * timestamp as itself, an int8 type as epoch microseconds, PostgreSQL's own resolution.
 */
export const transactionTime = <T extends ClockType>(
	type: FieldType<T>
): BaseField<T, "transactionTime"> =>
	written(type, "transactionTime", () => ({ kind: "transactionTime" }), [])

/** The types a clock stamp is written at: microseconds in an int8, or a refinement over int8 (Check.Schema.Stamp's StampDomain). */
export type StampType = Prim<"int8"> | Refined<Prim<"int8">>

/**
 * `g.stamp(g.int8)`, `g.stamp(Moment)`: an attribute its clock stamps, never its caller: the call's reading of the
 * database's clock in microseconds (the transaction time `g.transactionTime(g.int8)` reads, one clock reading) or one
 * past the last stamp its clock gave at the row's clock key, whichever is later, so its clock's stamps strictly increase
 * in the order its calls commit (Check.Schema.Stamp). Its clock is its relation's lock group (the group's key leads
 * the primary key: `g.relationUnder(child, ...)` stamps per child), or for a relation no group holds, its own key's
 * columns before it; it stands in its relation's primary key after at least one column.
 */
export const stamp = <T extends StampType>(type: FieldType<T>): BaseField<T, "stamp"> =>
	written(type, "stamp", () => ({ kind: "stamp" }), [])

/**
 * The transaction's timestamp as a term: the database's clock at the instant the call's transaction began
 * (PostgreSQL's transaction_timestamp()), one value in every statement and row of the call, never a host's clock. A
 * program reads it where it would read a parameter bound to the clock: `g.epochMillis(g.transactionTimestamp)` is the
 * call's instant in milliseconds. It reads the variable every program's rule and guard binds (value.ts
 * TransactionClock), so a tuple constraint, a computed attribute, a refinement's check or a policy reading it does not
 * type-check.
 */
export const transactionTimestamp: Expr<Prim<"timestamp">, TransactionClock> = leaf(timestamp.ty, {
	kind: "transactionTime"
})

/**
 * A position: one past its group's greatest, stamped by the insert that adds the tuple. The dense sequence, sequence
 * or hierarchy that owns it (`g.positionWritten(order)`) states its group and how a migration numbers the tuples it finds.
 */
export const position: BaseField<Prim<"natural">, "position"> = written(
	natural,
	"position",
	() => ({ kind: "position" }),
	[]
)

/** Each integer type's least value: a max fold's identity. */
const leastOf: { readonly [K in Plane[1]]: bigint } = {
	int2: -32768n,
	int4: -2147483648n,
	int8: -9223372036854775808n,
	natural: 0n
}

/**
 * `g.accumulated(g.int4, g.Monoid.sum)`: an accumulator of the one sequence, counted family or fold that names it, by
 * `monoid` (a family's count is a count's), written by the program writing the family's members, never by its caller,
 * from its monoid's identity on its type (0 for count and sum, the type's least value for max), which it states: no
 * author writes a start that could miss it. A fold reads only accumulators of its own monoid (schema.ts Accumulated).
 */
export const accumulated = <T extends Plane, const M extends D.Monoid>(
	type: FieldType<T>,
	monoid: M
): BaseField<T, "accumulated"> & Accumulated<M> => ({
	...written(
		type,
		"accumulated",
		() => ({
			kind: "accumulated",
			start: { kind: "integer", integer: (monoid === "max" ? leastOf[type.ty[1]] : 0n).toString() }
		}),
		[]
	),
	monoid
})

/**
 * A computed attribute (a generated column): its type and its expression over the tuple's stored attributes, the row
 * `g.withComputed` hands its second stage. It is no field type: it stands in a heading only through `g.withComputed`.
 */
export interface ComputedAttribute<T extends Ty> {
	readonly computed: Expr<T, never>
	readonly type: FieldType<T>
}

/** `g.computed(g.sha256, g.framedSha256(r.id, r.buyer))`. */
export const computed = <T extends Ty>(
	type: FieldType<T>,
	value: Expr<NoInfer<T>, never>
): ComputedAttribute<T> => ({ computed: value, type })

/** At least one computed attribute. */
type NonEmptyRecord<C> = [keyof C] extends [never]
	? { readonly "g.withComputed states at least one computed attribute": never }
	: unknown

/** No attribute named twice across the two stages. */
type NoOverlap<A, B> = { readonly [K in keyof A & keyof B]: never }

/** The computed attributes as base fields of the merged heading. */
export type ComputedHeading<C> = {
	readonly [K in keyof C]: C[K] extends ComputedAttribute<infer T>
		? BaseField<T, "computed">
		: never
}

/**
 * `g.relation("Receipt", g.withComputed({ id: g.int8, buyer: BuyerId }, (r) => ({ digest: g.computed(g.sha256,
 * g.framedSha256(r.id, r.buyer)) })), (r) => [r.id])`: a heading of stored attributes, then its computed attributes,
 * each over the stored row. An attribute of both stages is a type error; a computed attribute reading another relation's
 * field is refused (GZ0103).
 */
export const withComputed = <
	const Stored extends Heading,
	const C extends Readonly<Record<string, ComputedAttribute<Ty>>>
>(
	stored: Stored,
	extra: (row: Row<Stored>) => C & NoOverlap<Stored, NoInfer<C>> & NonEmptyRecord<NoInfer<C>>
): Stored & ComputedHeading<C> => {
	const span = here()
	const row = rowOfHeading(stored, (attribute) => ({ kind: "field", attribute }))
	const made = Object.entries(extra(row))
	const computedFields = Object.fromEntries(
		made.map(([name, c]): readonly [string, BaseField<Ty, "computed">] => [
			name,
			written(c.type, "computed", (l) => ({ kind: "computed", expr: c.computed.expr(l) }), [
				...c.computed.refusals,
				...foreignFields(c.computed, row, span, `computed attribute ${name}`),
				...foreignOrigins([c.computed], [], span, `computed attribute ${name}`),
				...refusedWhen(
					Object.hasOwn(stored, name),
					"GZ0104",
					span,
					`attribute ${name} is both stored and computed`
				)
			])
		])
	)
	/** A stored attribute that is itself computed (a nested g.withComputed) would be read by a computed attribute. */
	const storedFields = Object.fromEntries(
		Object.entries(stored).map(([name, spec]) => [
			name,
			isBaseField(spec) && spec.writeKind === "computed"
				? {
						...spec,
						refusals: [
							...spec.refusals,
							...refusedWhen(
								true,
								"GZ0102",
								span,
								`computed attribute ${name} is read by another computed attribute`
							)
						]
					}
				: spec
		])
	)
	return recordAs({ ...storedFields, ...computedFields })
}

/** A value of a stated type, in PostgreSQL's input text. */
export const typed = <T extends Ty>(type: FieldType<T>, value: string): Valued<T> =>
	valued(type, (l) => ({ kind: "typed", type: type.type(l), text: value }), type.refusals)

/**
 * Every tag but `free`: a term some declaration types. The operators and the scalar catalogue below are typed
 * functions mirroring the engine's Scalar.Registry (its signatures, arithSig/textSig/rangeSig/..., and where PostgreSQL
 * defines each, fnDefined), so a term tsc accepts is one the engine types. A refinement stands where its base does
 * (the engine's FnAtBase) and the function answers at the base; only a range's bounds keep the refinement.
 */
export type Scalar = Exclude<Ty, Free>

type IntK = "int2" | "int4" | "int8"
type OrderedK =
	| "bool"
	| IntK
	| "natural"
	| "float4"
	| "float8"
	| "money"
	| "date"
	| "timestamp"
	| "uuid"
	| "bytea"
	| "sha256"
	| "inet"
	| "cidr"
	| "numeric"
	| "text"

/** The built-in and enumerated types a query may order: not a range, vector, search document, sum, set or unordered enumeration. */
type OrderedBase = Prim<OrderedK> | readonly ["enum", string, "ordered"]

/**
 * The types a query may order (Scalar.Registry isOrderedTy): an ordered built-in or enumerated type, and a refinement
 * of an ordered type, ordered as its base is (the roster's refinementOrder).
 */
export type Ordered = OrderedBase | readonly ["refinement", string, Ordered]

/**
 * The types whose `=` is value identity (the engine's eqIdentity): not a float (-0 = 0), range, vector, search
 * document or sum. A refinement's is its base's, as its catalogue entry states.
 */
export type Equatable =
	| Prim<Exclude<OrderedK, "float4" | "float8">>
	| readonly ["enum", string, Order]
	| readonly ["set", string]
	| readonly ["refinement", string, Ty]

/** A refinement over `B` (the engine applies a function at a refinement's base, once: FnAtBase). */
export type Refined<B extends Ty> = readonly ["refinement", string, B]

/** A tag's base: a refinement's base, any other tag itself. */
export type AtBase<T extends Ty> = T extends readonly ["refinement", string, infer B extends Ty]
	? B
	: T

/** A host value of a tag, which a comparison or a catalogue function takes beside a term of that tag. */
export type HostOf<T> =
	T extends Prim<"bool">
		? boolean
		: T extends Prim<IntK | "natural" | "numeric">
			? bigint
			: T extends Prim<"text">
				? string
				: never

/** A term of type `B`, or of a refinement over `B`, reading `V`. */
export type Term<B extends Ty, V extends string> = Expr<B | Refined<B>, V>

/** A term of `B` (or a refinement over it), or a host value of `B`. */
export type Arg<B extends Ty, V extends string> = Term<B, V> | HostOf<B>

/** An operand of tag T: a term of T, or a host value of T. */
export type Operand<T extends Ty, V extends string> = Expr<T, V> | HostOf<NoInfer<T>>

/**
 * An operand an ordering compares with a term of tag T (the engine's Logical.Typing.compared): a term of T, of T's base
 * where T is a refinement, or of a refinement over T, each read at the base; or a host value of T. A refinement orders
 * against itself and its base alone, so a term of another refinement over the same base is no operand.
 */
export type OrderOperand<T extends Ty, V extends string> =
	| Expr<T, V>
	| Expr<AtBase<NoInfer<T>>, V>
	| Expr<Refined<NoInfer<T>>, V>
	| HostOf<NoInfer<T>>

type Host = bigint | string | boolean

const boolTy: Bool = ["prim", "bool"]
const int4Ty: Prim<"int4"> = ["prim", "int4"]
const int8Ty: Prim<"int8"> = ["prim", "int8"]
const float4Ty: Prim<"float4"> = ["prim", "float4"]
const float8Ty: Prim<"float8"> = ["prim", "float8"]
const dateTy: Prim<"date"> = ["prim", "date"]
const timestampTy: Prim<"timestamp"> = ["prim", "timestamp"]
const sha256Ty: Prim<"sha256"> = ["prim", "sha256"]

/** A tag's base at run time, as AtBase. */
const baseOf = (ty: Ty): Ty => (ty[0] === "refinement" ? ty[2] : ty)

const isPrim = (ty: Ty, kind: string): boolean => ty[0] === "prim" && ty[1] === kind

/**
 * A host value's term. A text, a boolean, and an integer at a slot whose type the engine takes from a sibling
 * argument (`poly`), are the description's untyped literals; an integer at a slot of a fixed type is a literal of that
 * type, which the engine would otherwise type at its sibling's (round's scale beside a numeric).
 */
const hostTerm = (value: Host, ty: Ty, slot: Slot): Expr<Ty, never> =>
	typeof value === "string"
		? textLiteral(value)
		: typeof value === "boolean"
			? leaf(ty, { kind: "literal", value: { kind: "boolean", boolean: value } })
			: slot === "int4" || slot === "int8"
				? leaf(ty, {
						kind: "literal",
						value: { kind: "typed", type: { kind: slot }, text: value.toString() }
					})
				: leaf(ty, { kind: "literal", value: { kind: "integer", integer: value.toString() } })

/** An argument slot: of the type the call resolves at (its first argument's), or of a fixed scalar type. */
type Slot = "poly" | "int4" | "int8" | "text"

const slotTy = (slot: Slot, poly: Ty): Ty =>
	slot === "poly" ? poly : slot === "int4" ? int4Ty : slot === "int8" ? int8Ty : textTy

/** The term of an argument at its slot. */
const termAt = <V extends string>(arg: Expr<Ty, V> | Host, slot: Slot, poly: Ty): Expr<Ty, V> => {
	const given: unknown = arg
	return typeof given === "string" || typeof given === "bigint" || typeof given === "boolean"
		? hostTerm(given, slotTy(slot, poly), slot)
		: givenTerm<V>(given, here(), "an operand")
}

/**
 * The catalogue function `fn` applied to `args`, each at its slot, of the tag `ty` (the registry's result type, which
 * the function's TypeScript signature states as `T`). `poly` is the tag the call resolves at, its first argument's.
 */
const apply = <T extends Ty, V extends string>(
	fn: D.ComputeFn,
	ty: Ty,
	poly: Ty,
	args: ReadonlyArray<readonly [Expr<Ty, string> | Host, Slot]>
): Expr<T, V> => {
	const terms = args.map(([a, slot]) => termAt(a, slot, poly))
	return resultAs<T, V>(
		expr(ty, (l) => ({ kind: "compute", fn, args: terms.map((t) => t.expr(l)) }), terms, [], [])
	)
}

/** A function of fixed signature: each argument at its fixed slot. */
const fixed = <T extends Ty, V extends string>(
	fn: D.ComputeFn,
	ty: T,
	args: ReadonlyArray<readonly [Expr<Ty, string> | Host, Slot]>
): Expr<T, V> => apply(fn, ty, ty, args)

const termOf = <V extends string>(
	v: Expr<Ty, V> | Host,
	sibling: Expr<Ty, string> | Host
): Expr<Ty, V> => termAt(v, "poly", typeof sibling === "object" ? sibling.ty : textTy)

/** An equality: two operands of one tag. */
type Equality = <T extends Equatable, V1 extends string = never, V2 extends string = never>(
	left: Operand<T, V1>,
	right: Operand<T, V2>
) => Expr<Bool, NoInfer<V1 | V2>>

/** An ordering: two operands of one ordered tag, or of a refinement and its base (OrderOperand). */
type Ordering = <T extends Ordered, V1 extends string = never, V2 extends string = never>(
	left: OrderOperand<T, V1>,
	right: OrderOperand<T, V2>
) => Expr<Bool, NoInfer<V1 | V2>>

const compare =
	(op: D.CompareOp) =>
	<V1 extends string, V2 extends string>(
		left: Expr<Ty, V1> | Host,
		right: Expr<Ty, V2> | Host
	): Expr<Bool, V1 | V2> => {
		const a: Expr<Ty, V1 | V2> = termOf(left, right)
		const b: Expr<Ty, V1 | V2> = termOf(right, left)
		return expr(
			boolTy,
			(l) => ({ kind: "compare", op, left: a.expr(l), right: b.expr(l) }),
			[a, b],
			[],
			[]
		)
	}

/** Equality, at a type whose `=` is value identity. */
export const eq: Equality = compare("eq")
export const ne: Equality = compare("ne")
/** Orderings, at an ordered type: a refinement against itself or its base. */
export const lt: Ordering = compare("lt")
export const le: Ordering = compare("le")
export const gt: Ordering = compare("gt")
export const ge: Ordering = compare("ge")

/**
 * `g.holdsArm(Session, "Verified")`: the caller's claims sum decoded that arm. A sum holds the name of its decoded arm
 * as its claim `arm`, which the edge writes per call, so this is `Session.arm = 'Verified'`, read wherever a claim is;
 * `arm` is one of the sum's arms by its type, and a product, of no arm, takes none.
 */
export const holdsArm = <C extends Heading, A extends string>(
	claims: Claims<C, A>,
	arm: NoInfer<A>
): Expr<Bool, never> =>
	expr(
		boolTy,
		(l) => ({
			kind: "compare",
			op: "eq",
			left: { kind: "claim", claims: l.ref(claims), attribute: "arm" },
			right: { kind: "literal", value: { kind: "text", text: arm } }
		}),
		[],
		[],
		[]
	)

type Connective = <V extends string>(
	first: Expr<Bool, V>,
	...rest: ReadonlyArray<Expr<Bool, V>>
) => Expr<Bool, NoInfer<V>>

const connective =
	(kind: "and" | "or"): Connective =>
	(first, ...rest) =>
		expr(
			boolTy,
			(l) => ({ kind, args: [first.expr(l), ...rest.map((a) => a.expr(l))] }),
			[first, ...rest],
			[],
			[]
		)

export const and: Connective = connective("and")
export const or: Connective = connective("or")

/** Boolean negation; a relation's antijoin is the rule's `r.antijoin`. */
export const not = <V extends string>(arg: Expr<Bool, V>): Expr<Bool, NoInfer<V>> =>
	expr(boolTy, (l) => ({ kind: "not", arg: arg.expr(l) }), [arg], [], [])

/**
 * `whenTrue` where `pred` holds, `whenFalse` elsewhere: two branches of one type, at least one a term, the other a
 * term or a host literal (`g.cond(p, last, 0n)`), which takes its sibling's type as a comparison's operand does.
 */
export type Cond = <
	T extends Scalar,
	V1 extends string = never,
	V2 extends string = never,
	V3 extends string = never
>(
	pred: Expr<Bool, V1>,
	...branches:
		| [whenTrue: Expr<T, V2>, whenFalse: Operand<T, V3>]
		| [whenTrue: HostOf<NoInfer<T>>, whenFalse: Expr<T, V3>]
) => Expr<T, NoInfer<V1 | V2 | V3>>

export const cond: Cond = <T extends Scalar, A extends string, B extends string, C extends string>(
	pred: Expr<Bool, A>,
	whenTrue: Expr<T, B> | Host,
	whenFalse: Expr<T, C> | Host
): Expr<T, A | B | C> => {
	const t: Expr<Ty, A | B | C> = termOf<A | B | C>(whenTrue, whenFalse)
	const f: Expr<Ty, A | B | C> = termOf<A | B | C>(whenFalse, whenTrue)
	return resultAs<T, A | B | C>(
		expr(
			t.ty,
			(l) => ({ kind: "cond", pred: pred.expr(l), whenTrue: t.expr(l), whenFalse: f.expr(l) }),
			[pred, t, f],
			[],
			[]
		)
	)
}

/** `low <= arg <= high`, at an ordered type: each bound an operand of an ordering with `arg` (OrderOperand). */
export const between = <
	T extends Ordered,
	V1 extends string = never,
	V2 extends string = never,
	V3 extends string = never
>(
	arg: Expr<T, V1>,
	low: OrderOperand<T, V2>,
	high: OrderOperand<T, V3>
): Expr<Bool, NoInfer<V1 | V2 | V3>> => {
	const x: Expr<Ty, V1 | V2 | V3> = arg
	const lo: Expr<Ty, V1 | V2 | V3> = termOf(low, arg)
	const hi: Expr<Ty, V1 | V2 | V3> = termOf(high, arg)
	return expr(
		boolTy,
		(l) => ({ kind: "between", arg: x.expr(l), low: lo.expr(l), high: hi.expr(l) }),
		[x, lo, hi],
		[],
		[]
	)
}

/** The types with values past every finite one: float4 and float8 (±Infinity, NaN) and numeric (NaN, and ±Infinity without a typmod). */
export type Inexact = Prim<"float4" | "float8" | "numeric">

/**
 * Whether a value is finite: above -Infinity and below Infinity, which PostgreSQL orders below and above every finite
 * value and NaN above Infinity, so neither infinity nor NaN holds. A numeric(p, s) holds NaN though no infinity, so it
 * holds there too. Its bounds are typed literals of its type.
 */
export const isFinite = <B extends Inexact, V extends string = never>(
	arg: Expr<B, V>
): Expr<Bool, NoInfer<V>> => {
	const base: Ty = arg.ty
	const bound = (text: string): Expr<Ty, never> =>
		leaf(base, {
			kind: "literal",
			value: {
				kind: "typed",
				type: isPrim(base, "float4")
					? { kind: "float4" }
					: isPrim(base, "float8")
						? { kind: "float8" }
						: { kind: "numeric", precision: { kind: "any" } },
				text
			}
		})
	const below = bound("-Infinity")
	const above = bound("Infinity")
	return expr(
		boolTy,
		(l) => ({
			kind: "and",
			args: [
				{ kind: "compare", op: "gt", left: arg.expr(l), right: below.expr(l) },
				{ kind: "compare", op: "lt", left: arg.expr(l), right: above.expr(l) }
			]
		}),
		[arg, below, above],
		[],
		[]
	)
}

/** A listed value of the tested term's type, or a host value of it. */
export type Listed<T extends Ty> = Valued<T> | HostOf<T>

const valueOf = (m: Valued<Ty> | Host): ((l: Lower) => D.Value) =>
	typeof m === "object"
		? m.value
		: typeof m === "bigint"
			? () => ({ kind: "integer", integer: m.toString() })
			: typeof m === "string"
				? () => ({ kind: "text", text: m })
				: () => ({ kind: "boolean", boolean: m })

/**
 * Whether `arg` is one of `values` (at least one), at a type whose `=` is value identity: `g.isIn(kind, [Kind.value.test,
 * Kind.value.retake])`, or a list the caller holds as it is.
 */
export const isIn = <T extends Equatable, V extends string>(
	arg: Expr<T, V>,
	values: readonly [Listed<NoInfer<T>>, ...ReadonlyArray<Listed<NoInfer<T>>>]
): Expr<Bool, NoInfer<V>> => {
	const [first, ...rest] = values
	const head = valueOf(first)
	const tail = rest.map(valueOf)
	const refusals = values.flatMap((m) => (typeof m === "object" ? [m] : []))
	return expr(
		boolTy,
		(l) => ({ kind: "in", arg: arg.expr(l), values: [head(l), ...tail.map((f) => f(l))] }),
		[arg],
		refusals,
		[]
	)
}

/** A value of `arg` as the type `to` (PostgreSQL's cast; at a refinement, its CHECK holds the value). */
export const cast = <T extends Scalar, V extends string>(
	to: FieldType<T>,
	arg: Expr<Scalar, V>
): Expr<T, NoInfer<V>> =>
	expr(to.ty, (l) => ({ kind: "cast", to: to.type(l), arg: arg.expr(l) }), [arg], [to], [])

/**
 * A sum-typed value's arm tag, a value of its sum's tags enumeration (ESumTag), compared with the sum's tags
 * (`g.eq(g.sumTag(shape), Shape.tag.circle)`).
 */
export const sumTag = <
	N extends string,
	G extends readonly ["enum", string, Order],
	V extends string
>(
	arg: Expr<readonly ["sum", N, G], V>
): Expr<G, NoInfer<V>> => {
	const ty: G = arg.ty[2]
	return expr(ty, (l) => ({ kind: "sumTag", arg: arg.expr(l) }), [arg], [], [])
}

/**
 * A sum-typed value's identity image, a sha256 (the engine's FnSumDigest): the SHA-256 of its arm's handle's SHA-256,
 * then each of its arm's fields' images in declared order, so two values have one digest exactly where they are of
 * one arm and each field is one value (two floats where their bits are, every NaN one). An explicit digest the schema
 * states, a key a multiple's members are held by; a sum holding a field of a type with no image (a timestamp, bytes,
 * money, a range, a vector, another sum) has none, refused at the call.
 */
export const sumDigest = <
	N extends string,
	G extends readonly ["enum", string, Order],
	V extends string
>(
	arg: Expr<readonly ["sum", N, G], V>
): Expr<Prim<"sha256">, NoInfer<V>> => fixed("sumDigest", sha256Ty, [[arg, "poly"]])

/** A constant relation's key, each of its attributes a term of its type. */
export type KeyTerms<H extends Heading, K extends keyof H & string, V extends string> = {
	readonly [A in K]: Expr<H[A]["ty"], V>
}

const keyTermsOf = <H extends Heading, K extends keyof H & string>(
	constant: Constant<string, H, K>,
	key: KeyTerms<H, K, string>
): D.NonEmpty<Expr<Ty, string>> => {
	const [first, ...rest] = constant.lookupKey
	return [key[first], ...rest.map((a) => key[a])]
}

/** Whether a constant relation holds a tuple of this key: `g.constantHas(Featured, { standard: f.standard })`. */
export const constantHas = <
	H extends Heading,
	K extends keyof H & string,
	const M extends KeyTerms<H, K, string>
>(
	constant: Constant<string, H, K>,
	key: M & NoExtra<M, KeyTerms<H, K, string>>
): Expr<Bool, ReadOf<M>> => {
	const [first, ...rest] = keyTermsOf(constant, key)
	return readingAs(
		expr(
			boolTy,
			(l) => ({
				kind: "constantHas",
				relation: l.ref(constant),
				key: [first.expr(l), ...rest.map((t) => t.expr(l))]
			}),
			[first, ...rest],
			[],
			[]
		)
	)
}

/**
 * An attribute of the constant relation's tuple of this key: `g.constantAt(Rates, { code: o.currency }, (r) => r.rate)`,
 * the attribute a field of the constant's own row.
 */
export const constantAt = <
	H extends Heading,
	K extends keyof H & string,
	A extends keyof H & string,
	const M extends KeyTerms<H, K, string>
>(
	constant: Constant<string, H, K>,
	key: M & NoExtra<M, KeyTerms<H, K, string>>,
	attribute: (row: Row<H>) => Field<H[A]["ty"], A>
): Expr<H[A]["ty"], ReadOf<M>> => {
	const field = attribute(constant.row)
	const [first, ...rest] = keyTermsOf(constant, key)
	return readingAs(
		expr(
			field.ty,
			(l) => ({
				kind: "constantAt",
				relation: l.ref(constant),
				attribute: field.attribute,
				key: [first.expr(l), ...rest.map((t) => t.expr(l))]
			}),
			[first, ...rest],
			[],
			refusedWhen(
				!Object.values(constant.row).includes(field),
				"GZ0105",
				here(),
				`constantAt reads ${field.attribute}, a field of another relation than ${constant.name}`
			)
		)
	)
}

/** int2, int4, int8, numeric, float4, float8, natural, money: add and sub. */
export type Additive = Prim<IntK | "numeric" | "float4" | "float8" | "natural" | "money">
/** int2, int4, int8, numeric, float4, float8, natural: mul, neg, abs. */
export type Multiplicative = Prim<IntK | "numeric" | "float4" | "float8" | "natural">
/** Multiplicative and money: div. */
export type Divisible = Multiplicative | Prim<"money">
/** int2, int4, int8, numeric, natural: mod, quot. */
export type Integral = Prim<IntK | "numeric" | "natural">
/** numeric, int4, int8, natural: gcd, lcm. */
export type GcdDomain = Prim<"numeric" | "int4" | "int8" | "natural">
/** numeric, float8: sign, ceil, floor, sqrt, power, widthBucket. */
export type Real = Prim<"numeric" | "float8">

/**
 * The aggregates a rule's head takes (rule.ts `r.sum`, `r.mean`, `r.min`, `r.max`; `r.count` is natural whatever it
 * counts), at the argument types PostgreSQL 19 defines them for (pg_aggregate's sum, avg, min and max of one argument)
 * and at its result types, as the engine's Logical.Rel AggTyping states them: a sum is over Additive (int2 and int4 sum
 * to int8; int8, natural and integral numeric sum to an integral numeric (`bigint` on the wire), and fractional numeric
 * sums to numeric (`Decimal`); float4, float8 and money to themselves), a mean over Multiplicative
 * (a float to float8, any other to numeric). A sum or a mean of a refinement's values is of its base's (the engine's
 * atBase); a min or a max is one of its values, so it keeps its argument's type, a refinement's included.
 */
export type SumOf<B extends Additive> =
	B extends Prim<"int2" | "int4">
		? Prim<"int8">
		: B extends Prim<"int8" | "natural" | "numeric">
			? Numeric
			: B
export type MeanOf<B extends Multiplicative> =
	B extends Prim<"float4" | "float8"> ? Prim<"float8"> : Numeric
/** The types with a min and a max (Logical.Rel hasExtremes): no bool, uuid, cidr, range, vector, sum or unordered enumeration. */
export type Extremal =
	| Prim<
			| IntK
			| "natural"
			| "float4"
			| "float8"
			| "numeric"
			| "money"
			| "date"
			| "timestamp"
			| "text"
			| "inet"
			| "bytea"
			| "sha256"
	  >
	| readonly ["enum", string, "ordered"]

type ArithFn =
	| "add"
	| "sub"
	| "mul"
	| "div"
	| "mod"
	| "neg"
	| "quot"
	| "abs"
	| "sign"
	| "round"
	| "trunc"
	| "ceil"
	| "floor"
	| "gcd"
	| "lcm"
	| "power"
	| "sqrt"
	| "widthBucket"
	| "minScale"

/**
 * The type PostgreSQL answers (arithResult): quot is int8, widthBucket and minScale int4, a natural's difference and
 * negation int8, money over money float8, any other the argument's type.
 */
export type ArithResult<F extends ArithFn, B extends Ty> = F extends "quot"
	? Prim<"int8">
	: F extends "widthBucket" | "minScale"
		? Prim<"int4">
		: B extends Prim<"natural">
			? F extends "sub" | "neg"
				? Prim<"int8">
				: B
			: B extends Prim<"money">
				? F extends "div"
					? Prim<"float8">
					: B
				: B

const arithResult = (fn: ArithFn, base: Ty): Ty =>
	fn === "quot"
		? int8Ty
		: fn === "widthBucket" || fn === "minScale"
			? int4Ty
			: isPrim(base, "natural") && (fn === "sub" || fn === "neg")
				? int8Ty
				: isPrim(base, "money") && fn === "div"
					? float8Ty
					: base

type Unary<C extends Ty, F extends ArithFn> = <B extends C, V extends string = never>(
	arg: Term<B, V>
) => Expr<ArithResult<F, B>, NoInfer<V>>

type Binary<C extends Ty, F extends ArithFn> = <
	B extends C,
	V1 extends string = never,
	V2 extends string = never
>(
	left: Term<B, V1>,
	right: Arg<NoInfer<B>, V2>
) => Expr<ArithResult<F, B>, NoInfer<V1 | V2>>

const unary =
	<C extends Ty, F extends ArithFn>(fn: F): Unary<C, F> =>
	(arg) => {
		const base = baseOf(arg.ty)
		return apply(fn, arithResult(fn, base), base, [[arg, "poly"]])
	}

const binary =
	<C extends Ty, F extends ArithFn>(fn: F): Binary<C, F> =>
	(left, right) => {
		const base = baseOf(left.ty)
		return apply(fn, arithResult(fn, base), base, [
			[left, "poly"],
			[right, "poly"]
		])
	}

export const add: Binary<Additive, "add"> = binary("add")
export const sub: Binary<Additive, "sub"> = binary("sub")
export const mul: Binary<Multiplicative, "mul"> = binary("mul")
export const div: Binary<Divisible, "div"> = binary("div")
export const mod: Binary<Integral, "mod"> = binary("mod")
/** Truncating division, an int8. */
export const quot: Binary<Integral, "quot"> = binary("quot")
export const gcd: Binary<GcdDomain, "gcd"> = binary("gcd")
export const lcm: Binary<GcdDomain, "lcm"> = binary("lcm")
export const power: Binary<Real, "power"> = binary("power")
export const neg: Unary<Multiplicative, "neg"> = unary("neg")
export const abs: Unary<Multiplicative, "abs"> = unary("abs")
export const sign: Unary<Real, "sign"> = unary("sign")
export const ceil: Unary<Real, "ceil"> = unary("ceil")
export const floor: Unary<Real, "floor"> = unary("floor")
export const sqrt: Unary<Real, "sqrt"> = unary("sqrt")
/** The least scale that represents a numeric exactly, an int4. */
export const minScale: Unary<Prim<"numeric">, "minScale"> = unary("minScale")

/** A numeric rounded (`round`) or truncated (`trunc`) to `scale` digits, a literal (the engine's IntLiteralArg). */
type Scaled = <V extends string = never>(
	arg: Term<Numeric, V>,
	scale: bigint
) => Expr<Numeric, NoInfer<V>>

const scaled =
	(fn: "round" | "trunc"): Scaled =>
	(arg, scale) =>
		apply(fn, numericTy, numericTy, [
			[arg, "poly"],
			[scale, "int4"]
		])

export const round: Scaled = scaled("round")
export const trunc: Scaled = scaled("trunc")

/** The bucket, an int4 in 0 .. count + 1, `arg` falls in among `count` equal buckets from `low` to `high`. */
export const widthBucket = <
	B extends Real,
	V1 extends string = never,
	V2 extends string = never,
	V3 extends string = never,
	V4 extends string = never
>(
	arg: Term<B, V1>,
	low: Arg<NoInfer<B>, V2>,
	high: Arg<NoInfer<B>, V3>,
	count: Arg<Prim<"int4">, V4>
): Expr<Prim<"int4">, NoInfer<V1 | V2 | V3 | V4>> =>
	apply<Prim<"int4">, V1 | V2 | V3 | V4>("widthBucket", int4Ty, baseOf(arg.ty), [
		[arg, "poly"],
		[low, "poly"],
		[high, "poly"],
		[count, "int4"]
	])

type Extremum = <
	B extends OrderedBase,
	V1 extends string = never,
	V2 extends string = never,
	V3 extends string = never
>(
	first: Term<B, V1>,
	second: Arg<NoInfer<B>, V2>,
	...rest: ReadonlyArray<Arg<NoInfer<B>, V3>>
) => Expr<B, NoInfer<V1 | V2 | V3>>

/**
 * The engine's least or greatest is of two values (FnLeast, FnGreatest); of more, the left fold of it, so the extremum of
 * `a, b, c` is the extremum of the extremum of `a, b` and `c`.
 */
const extremum =
	(fn: "least" | "greatest"): Extremum =>
	<B extends OrderedBase, V1 extends string, V2 extends string, V3 extends string>(
		first: Term<B, V1>,
		second: Arg<NoInfer<B>, V2>,
		...rest: ReadonlyArray<Arg<NoInfer<B>, V3>>
	): Expr<B, NoInfer<V1 | V2 | V3>> => {
		const base = baseOf(first.ty)
		const pair = (a: Expr<Ty, string> | Host, b: Expr<Ty, string> | Host): Expr<B, V1 | V2 | V3> =>
			apply(fn, base, base, [
				[a, "poly"],
				[b, "poly"]
			])
		return rest.reduce<Expr<B, V1 | V2 | V3>>((acc, next) => pair(acc, next), pair(first, second))
	}

/** The least of two or more values of an ordered type, at their base. */
export const least: Extremum = extremum("least")
/** The greatest of two or more values of an ordered type, at their base. */
export const greatest: Extremum = extremum("greatest")

type TextArg<V extends string> = Arg<Text, V>

type TextFn1<R extends Ty> = <V extends string = never>(arg: TextArg<V>) => Expr<R, NoInfer<V>>
type TextFn2<R extends Ty> = <V1 extends string = never, V2 extends string = never>(
	a: TextArg<V1>,
	b: TextArg<V2>
) => Expr<R, NoInfer<V1 | V2>>
type TextFn3<R extends Ty> = <
	V1 extends string = never,
	V2 extends string = never,
	V3 extends string = never
>(
	a: TextArg<V1>,
	b: TextArg<V2>,
	c: TextArg<V3>
) => Expr<R, NoInfer<V1 | V2 | V3>>

const text1 =
	<R extends Ty>(fn: D.ComputeFn, ty: R): TextFn1<R> =>
	(arg) =>
		fixed(fn, ty, [[arg, "text"]])
const text2 =
	<R extends Ty>(fn: D.ComputeFn, ty: R): TextFn2<R> =>
	(a, b) =>
		fixed(fn, ty, [
			[a, "text"],
			[b, "text"]
		])
const text3 =
	<R extends Ty>(fn: D.ComputeFn, ty: R): TextFn3<R> =>
	(a, b, c) =>
		fixed(fn, ty, [
			[a, "text"],
			[b, "text"],
			[c, "text"]
		])

/** Code points. */
export const charLength: TextFn1<Prim<"int4">> = text1("charLength", int4Ty)
/** UTF-8 bytes. */
export const octetLength: TextFn1<Prim<"int4">> = text1("octetLength", int4Ty)
/** Its length in UTF-16, a code point past U+FFFF counting two (JavaScript's String length). */
export const utf16Length: TextFn1<Prim<"int4">> = text1("utf16Length", int4Ty)
export const concat: TextFn2<Text> = text2("concat", textTy)
export const startsWith: TextFn2<Bool> = text2("startsWith", boolTy)
export const endsWith: TextFn2<Bool> = text2("endsWith", boolTy)
export const contains: TextFn2<Bool> = text2("contains", boolTy)
/** Whether the text matches the pattern (`g.pattern`'s, PostgreSQL's ARE under its flags). */
export const matches = <V1 extends string = never, V2 extends string = never>(
	subject: TextArg<V1>,
	p: Expr<PatternTy, V2>
): Expr<Bool, NoInfer<V1 | V2>> =>
	fixed("matches", boolTy, [
		[subject, "text"],
		[p, "poly"]
	])
export const translate: TextFn3<Text> = text3("translate", textTy)
export const lowerAscii: TextFn1<Text> = text1("lowerAscii", textTy)
export const lowercase: TextFn1<Text> = text1("lowercase", textTy)
export const collapse: TextFn1<Text> = text1("collapse", textTy)
export const resolveReference: TextFn2<Text> = text2("resolveReference", textTy)
export const cutBefore: TextFn2<Text> = text2("cutBefore", textTy)
export const cutFrom: TextFn2<Text> = text2("cutFrom", textTy)
export const trim: TextFn1<Text> = text1("trim", textTy)
export const replace: TextFn3<Text> = text3("replace", textTy)
export const isXsdPattern: TextFn1<Bool> = text1("isXsdPattern", boolTy)
/** The float8 a text spells, a finite one. */
export const parseFloat8: TextFn1<Prim<"float8">> = text1("parseFloat8", float8Ty)
/** The numeric a text spells, a finite one. */
export const parseNumeric: TextFn1<Numeric> = text1("parseNumeric", numericTy)
/** The bytes a base64 text spells. */
export const fromBase64: TextFn1<Bytea> = text1("fromBase64", byteaTy)

/** The text of UTF-8 bytes, NFC and with no NUL. */
export const utf8Text = <V extends string = never>(arg: Term<Bytea, V>): Expr<Text, NoInfer<V>> =>
	fixed("utf8Text", textTy, [[arg, "poly"]])

/**
 * RFC 2104's HMAC-SHA256 of `message` under `key`, 32 bytes, each a text (its UTF-8 bytes, as stored: NFC), bytes or a
 * sha256: Node's `createHmac("sha256", key).update(message).digest()`, computed by PostgreSQL's own sha256 (no
 * extension), so a generated column of it is the digest the host computes.
 */
export const hmacSha256 = <V1 extends string = never, V2 extends string = never>(
	key: Arg<Text, V1> | Term<Bytea, V1> | Term<Prim<"sha256">, V1>,
	message: Arg<Text, V2> | Term<Bytea, V2> | Term<Prim<"sha256">, V2>
): Expr<Bytea, NoInfer<V1 | V2>> =>
	fixed("hmacSha256", byteaTy, [
		[key, typeof key === "string" ? "text" : "poly"],
		[message, typeof message === "string" ? "text" : "poly"]
	])

/** The SHA-256 of a text's UTF-8 bytes or of bytes. */
export const sha256Of = <V extends string = never>(
	arg: Arg<Text, V> | Term<Bytea, V>
): Expr<Prim<"sha256">, NoInfer<V>> =>
	fixed("sha256", sha256Ty, [[arg, typeof arg === "string" ? "text" : "poly"]])

/**
 * The lowercase hexadecimal text of bytes or a sha256 (`pg_catalog.encode(bytes, 'hex')`): two `[0-9a-f]` digits per
 * byte, independent of the session's `bytea_output`.
 */
export const hex = <V extends string = never>(
	arg: Term<Bytea | Prim<"sha256">, V>
): Expr<Text, NoInfer<V>> => fixed("hex", textTy, [[arg, "poly"]])

/**
 * A text search document (`pg_catalog.to_tsvector`) built from `text` under `configuration` (`"simple"` or
 * `"english"`), carrying `configuration` in its type tag so `g.computed(g.search(cfg), g.textDocument(cfg, ...))`
 * agrees at compile time.
 */
export const textDocument = <const C extends D.SearchConfiguration, V extends string = never>(
	configuration: C,
	text: TextArg<V>
): Expr<Search<C>, NoInfer<V>> => {
	const ty: Search<C> = ["search", configuration]
	return fixed("textDocument", ty, [
		[configuration, "text"],
		[text, "text"]
	])
}

type SearchFn<R extends Ty> = <V1 extends string = never, V2 extends string = never>(
	document: Term<Search, V1>,
	query: TextArg<V2>
) => Expr<R, NoInfer<V1 | V2>>

const searchFn =
	<R extends Ty>(fn: D.ComputeFn, ty: R): SearchFn<R> =>
	(document, query) =>
		fixed(fn, ty, [
			[document, "poly"],
			[query, "text"]
		])

export const websearchMatches: SearchFn<Bool> = searchFn("websearchMatches", boolTy)
export const plainMatches: SearchFn<Bool> = searchFn("plainMatches", boolTy)
export const websearchRank: SearchFn<Prim<"float4">> = searchFn("websearchRank", float4Ty)
export const plainRank: SearchFn<Prim<"float4">> = searchFn("plainRank", float4Ty)
export const websearchRankCd: SearchFn<Prim<"float4">> = searchFn("websearchRankCd", float4Ty)
export const plainRankCd: SearchFn<Prim<"float4">> = searchFn("plainRankCd", float4Ty)

type SetTy<N extends string> = readonly ["set", N]

type SetFn<R extends "set" | "bool"> = <
	N extends string,
	V1 extends string = never,
	V2 extends string = never
>(
	a: Term<SetTy<N>, V1>,
	b: Term<SetTy<NoInfer<N>>, V2>
) => Expr<R extends "set" ? SetTy<N> : Bool, NoInfer<V1 | V2>>

const setFn =
	<R extends "set" | "bool">(fn: D.ComputeFn, result: R): SetFn<R> =>
	(a, b) => {
		const base = baseOf(a.ty)
		return apply(fn, result === "set" ? base : boolTy, base, [
			[a, "poly"],
			[b, "poly"]
		])
	}

export const union: SetFn<"set"> = setFn("union", "set")
export const intersection: SetFn<"set"> = setFn("intersection", "set")
export const difference: SetFn<"set"> = setFn("difference", "set")
export const subset: SetFn<"bool"> = setFn("subset", "bool")
export const disjoint: SetFn<"bool"> = setFn("disjoint", "bool")

/** The number of values in a set, an int4. */
export const cardinality = <N extends string, V extends string = never>(
	arg: Term<SetTy<N>, V>
): Expr<Prim<"int4">, NoInfer<V>> => fixed("cardinality", int4Ty, [[arg, "poly"]])

/** The set holding one value of an enumeration. */
export const singleton = <N extends string, V extends string = never>(
	arg: Expr<readonly ["enum", N, Order], V>
): Expr<SetTy<N>, NoInfer<V>> => {
	const ty: SetTy<N> = ["set", arg.ty[1]]
	return fixed("singleton", ty, [[arg, "poly"]])
}

type Net = Prim<"inet" | "cidr">

type NetFn = <A extends Net, B extends Net, V1 extends string = never, V2 extends string = never>(
	a: Term<A, V1>,
	b: Term<B, V2>
) => Expr<Bool, NoInfer<V1 | V2>>

const netFn =
	(fn: D.ComputeFn): NetFn =>
	(a, b) =>
		fixed(fn, boolTy, [
			[a, "poly"],
			[b, "poly"]
		])

export const netWithin: NetFn = netFn("netWithin")
export const netStrictlyWithin: NetFn = netFn("netStrictlyWithin")
export const netContains: NetFn = netFn("netContains")
export const netStrictlyContains: NetFn = netFn("netStrictlyContains")
export const netOverlaps: NetFn = netFn("netOverlaps")

type RangeTy<E extends RangeEndpoint> = readonly ["range", E]

/** A range's lower bound, of its endpoint's type; the range not empty and bounded below. */
export const lower = <E extends RangeEndpoint, V extends string = never>(
	arg: Expr<RangeTy<E>, V>
): Expr<E, NoInfer<V>> => fixed("lower", arg.ty[1], [[arg, "poly"]])

/** A range's upper bound, of its endpoint's type; the range not empty and bounded above. */
export const upper = <E extends RangeEndpoint, V extends string = never>(
	arg: Expr<RangeTy<E>, V>
): Expr<E, NoInfer<V>> => fixed("upper", arg.ty[1], [[arg, "poly"]])

/** The endpoints a range's width is defined at: a tstzrange has none. */
type WidthEnd = Prim<"int4" | "int8" | "numeric" | "date">

/** A range's width, in its endpoint's difference type (date - date is int4). */
export type WidthOf<E extends Ty> = AtBase<E> extends Prim<"date"> ? Prim<"int4"> : AtBase<E>

/** A range's width (upper - lower), both bounds finite and the range not empty. */
export const width = <
	E extends WidthEnd | readonly ["refinement", string, WidthEnd],
	V extends string = never
>(
	arg: Expr<RangeTy<E>, V>
): Expr<WidthOf<E>, NoInfer<V>> => {
	const base = baseOf(arg.ty[1])
	return apply<WidthOf<E>, V>("width", isPrim(base, "date") ? int4Ty : base, base, [[arg, "poly"]])
}

/** Whether `point` lies in `range`, the point of the range's endpoint type. */
export const pointIn = <
	E extends RangeEndpoint,
	V1 extends string = never,
	V2 extends string = never
>(
	point: Operand<NoInfer<E>, V1>,
	within: Expr<RangeTy<E>, V2>
): Expr<Bool, NoInfer<V1 | V2>> =>
	apply("pointIn", boolTy, within.ty[1], [
		[point, "poly"],
		[within, "poly"]
	])

/**
 * Whether two ranges of one endpoint type stand in one of the Allen relations `mask` names, a literal mask of the 13
 * (the engine's IntLiteralArg).
 */
export const allen = <
	E extends RangeEndpoint,
	V1 extends string = never,
	V2 extends string = never
>(
	a: Expr<RangeTy<E>, V1>,
	mask: bigint,
	b: Expr<RangeTy<NoInfer<E>>, V2>
): Expr<Bool, NoInfer<V1 | V2>> =>
	apply("allen", boolTy, a.ty, [
		[a, "poly"],
		[mask, "int4"],
		[b, "poly"]
	])

/**
 * The range [lo, hi) of two endpoints of one type (a refinement's, `g.range(Moment)`, or a base's), never empty: lo is
 * proved below hi where the term stands, by a conjunct `g.lt(lo, hi)` (or `g.gt(hi, lo)`) of its rule's selection or
 * of the condition a `g.cond` arm is taken under, each side seen through casts that keep its value
 * (`g.lt(g.cast(g.int8, lo), g.cast(g.int8, hi))`), or by hi being `g.add(lo, k)` of an integer literal k of at least
 * 1. Anywhere else the engine refuses it.
 */
export const rangeOf = <
	E extends RangeEndpoint,
	V1 extends string = never,
	V2 extends string = never
>(
	lo: Expr<E, V1>,
	hi: Operand<NoInfer<E>, V2>
): Expr<RangeTy<E>, NoInfer<V1 | V2>> =>
	apply<RangeTy<E>, V1 | V2>("rangeOf", ["range", lo.ty], lo.ty, [
		[lo, "poly"],
		[hi, "poly"]
	])

type TimestampArg<V extends string> = Term<Prim<"timestamp">, V>

/** A timestamp's wall-clock reading in UTC. */
export const wall = <V extends string = never>(
	arg: TimestampArg<V>
): Expr<Prim<"timestamp">, NoInfer<V>> => fixed("wall", timestampTy, [[arg, "poly"]])

/** A timestamp's whole microseconds since the Unix epoch (floored), an int8. */
export const epochMicros = <V extends string = never>(
	arg: TimestampArg<V>
): Expr<Prim<"int8">, NoInfer<V>> => fixed("epochMicros", int8Ty, [[arg, "poly"]])

/** A timestamp's whole milliseconds since the Unix epoch (floored), an int8. */
export const epochMillis = <V extends string = never>(
	arg: TimestampArg<V>
): Expr<Prim<"int8">, NoInfer<V>> => fixed("epochMillis", int8Ty, [[arg, "poly"]])

/** A date's days since 1970-01-01, an int4. */
export const epochDay = <V extends string = never>(
	arg: Term<Prim<"date">, V>
): Expr<Prim<"int4">, NoInfer<V>> => fixed("epochDay", int4Ty, [[arg, "poly"]])

/** The date `days` days after 1970-01-01. */
export const dateOfEpochDay = <V extends string = never>(
	days: Arg<Prim<"int4">, V>
): Expr<Prim<"date">, NoInfer<V>> => fixed("dateOfEpochDay", dateTy, [[days, "int4"]])

/** The timestamp `millis` milliseconds after `at`. */
export const plusMillis = <V1 extends string = never, V2 extends string = never>(
	at: TimestampArg<V1>,
	millis: Arg<Prim<"int8">, V2>
): Expr<Prim<"timestamp">, NoInfer<V1 | V2>> =>
	fixed("plusMillis", timestampTy, [
		[at, "poly"],
		[millis, "int8"]
	])

/** A timestamp's UTC hour, an int4. */
export const utcHour = <V extends string = never>(
	arg: TimestampArg<V>
): Expr<Prim<"int4">, NoInfer<V>> => fixed("utcHour", int4Ty, [[arg, "poly"]])

/** A float8's IEEE 754 bits (float8send), 8 bytes. */
export const floatBits = <V extends string = never>(
	arg: Term<Prim<"float8">, V>
): Expr<Bytea, NoInfer<V>> => fixed("floatBits", byteaTy, [[arg, "poly"]])

/** pgvector's cosine distance of two vectors of one dimension count, a float8; neither the zero vector. */
export const cosineDistance = <
	N extends number,
	V1 extends string = never,
	V2 extends string = never
>(
	a: Term<readonly ["vector", N], V1>,
	b: Term<readonly ["vector", NoInfer<N>], V2>
): Expr<Prim<"float8">, NoInfer<V1 | V2>> =>
	fixed("cosineDistance", float8Ty, [
		[a, "poly"],
		[b, "poly"]
	])

/**
 * The SHA-256 of the arguments' frames in order (each its canonical text's UTF-8 byte length, 8 bytes big-endian,
 * then that text): an explicit digest the schema states, never one the engine derives. Each argument a term, so its
 * type, which its canonical text depends on, is stated.
 */
export const framedSha256 = <V extends string = never>(
	first: Expr<Scalar, V>,
	...rest: ReadonlyArray<Expr<Scalar, V>>
): Expr<Prim<"sha256">, NoInfer<V>> =>
	fixed(
		"framedSha256",
		sha256Ty,
		[first, ...rest].map((a) => [a, "poly"] as const)
	)

/** shard's count: an int4 of at least 1 (the engine's FnShard, its count part of the function). */
const shardCountMax = 2147483647n

/**
 * The shard, an int4 in [0, count), of the arguments: the first eight bytes of their framedSha256, big-endian and
 * unsigned, modulo `count`, a literal of 1 ... 2147483647.
 */
export const shard = <V extends string = never>(
	count: bigint,
	first: Expr<Scalar, V>,
	...rest: ReadonlyArray<Expr<Scalar, V>>
): Expr<Prim<"int4">, NoInfer<V>> => {
	const counted = leaf(int4Ty, {
		kind: "literal",
		value: { kind: "integer", integer: count.toString() }
	})
	const terms = [first, ...rest]
	return resultAs<Prim<"int4">, V>(
		expr(
			int4Ty,
			(l) => ({
				kind: "compute",
				fn: "shard",
				args: [counted.expr(l), ...terms.map((t) => t.expr(l))]
			}),
			terms,
			[],
			refusedWhen(
				count < 1n || count > shardCountMax,
				"GZ0102",
				here(),
				`a shard count is 1 ... ${shardCountMax}, not ${count}`
			)
		)
	)
}
