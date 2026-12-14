/**
 * `@bjornpagen/grizzle-schema`, imported as `g` by schema modules only: layers and their members (schema.ts), reads,
 * programs and access (query.ts, program.ts), field types, how a base attribute is written, literals and operators.
 * Every value is plain; the command line runs the schema modules and describes what they export (desc-of.ts descOf) for
 * the engine (desc.ts).
 */

import { regex as arkRegex } from "arkregex"
import type * as D from "#schema/desc.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	type BaseField,
	type Bool,
	type Expr,
	expr,
	type FieldType,
	type Free,
	freeExpr,
	freeLeaf,
	here,
	type Literal,
	type Literals,
	literal,
	type Refused,
	type Refusal,
	refusedWhen,
	type Ty
} from "#schema/value.ts"

export {
	allTuples,
	appsRead,
	appsReadAndWrite,
	appView,
	call,
	deletePolicy,
	elicit,
	expected,
	GET,
	guarded,
	http,
	insertPolicy,
	interactive,
	load,
	loginRole,
	mcp,
	noView,
	POST,
	principal,
	psqlLogin,
	query,
	queryOne,
	readPolicy,
	route,
	tool,
	tuplesWhere,
	unconfirmed,
	updatePolicy,
	updateProgram,
	viewless,
	watch
} from "#schema/program.ts"
export type {
	Endpoint,
	ExpectedOutcome,
	LoginRole,
	Policy,
	Principal,
	Program,
	PsqlLogin,
	QueryProgram,
	Watch
} from "#schema/program.ts"
export { asc, desc, many, one, relationParam } from "#schema/query.ts"
export type { Param, RelationParam } from "#schema/query.ts"
export {
	anyFirstInsert,
	attested,
	bulk,
	checkedRefinement,
	claims,
	constant,
	denialConstraint,
	denseSequence,
	derivedRelation,
	derivedRelationKeyed,
	disclosed,
	enumeration,
	firstWriterWinsKey,
	fn,
	fromToken,
	fromTokenClaim,
	hidden,
	hierarchy,
	immutable,
	inclusion,
	key,
	keyed,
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
	schema,
	select,
	sequence,
	slots,
	sql,
	stable,
	sum,
	tupleConstraint,
	unorderedEnumeration,
	volatile,
	writeOnce
} from "#schema/schema.ts"
export type {
	Claims,
	Constraint,
	Enumeration,
	Layer,
	LockGroup,
	Refinement,
	Relation,
	Sum
} from "#schema/schema.ts"
export type { Expr, Field, FieldType, Literal, Refusal, Row } from "#schema/value.ts"

/** A type and its literals. */
export type Typed<T extends Ty, V> = FieldType<T> & Literals<V>

const scalarType = <K extends D.ScalarKind, V>(
	kind: K,
	of: (value: V) => Literal
): Typed<readonly ["prim", K], V> => ({
	ty: ["prim", kind],
	type: () => ({ kind }),
	refusals: [],
	of
})

/** A scalar type whose literals are PostgreSQL's input texts of it. */
const textual = <K extends D.ScalarKind>(kind: K): Typed<readonly ["prim", K], string> =>
	scalarType(kind, (value: string) =>
		literal(() => ({ kind: "typed", type: { kind }, text: value }), [])
	)

const integerType = <K extends D.ScalarKind>(kind: K): Typed<readonly ["prim", K], bigint> =>
	scalarType(kind, (value: bigint) =>
		literal(() => ({ kind: "integer", integer: value.toString() }), [])
	)

export const bool: Typed<readonly ["prim", "bool"], boolean> = scalarType(
	"bool",
	(value: boolean) => literal(() => ({ kind: "boolean", boolean: value }), [])
)
export const int2: Typed<readonly ["prim", "int2"], bigint> = integerType("int2")
export const int4: Typed<readonly ["prim", "int4"], bigint> = integerType("int4")
export const int8: Typed<readonly ["prim", "int8"], bigint> = integerType("int8")
export const natural: Typed<readonly ["prim", "natural"], bigint> = integerType("natural")
export const float4: Typed<readonly ["prim", "float4"], string> = textual("float4")
export const float8: Typed<readonly ["prim", "float8"], string> = textual("float8")
export const money: Typed<readonly ["prim", "money"], string> = textual("money")
export const date: Typed<readonly ["prim", "date"], string> = textual("date")
export const timestamp: Typed<readonly ["prim", "timestamp"], string> = textual("timestamp")
export const uuid: Typed<readonly ["prim", "uuid"], string> = textual("uuid")
export const sha256: Typed<readonly ["prim", "sha256"], string> = textual("sha256")
export const inet: Typed<readonly ["prim", "inet"], string> = textual("inet")
export const cidr: Typed<readonly ["prim", "cidr"], string> = textual("cidr")

export type Text = readonly ["prim", "text"]
export type Numeric = readonly ["prim", "numeric"]

const numericType = (precision: D.NumericPrecision): Typed<Numeric, string> => ({
	ty: ["prim", "numeric"],
	type: () => ({ kind: "numeric", precision }),
	refusals: [],
	of: (value) =>
		literal(() => ({ kind: "typed", type: { kind: "numeric", precision }, text: value }), [])
})

/** numeric with no typmod, which holds every numeric value. */
export const numeric: Typed<Numeric, string> = numericType({ kind: "any" })

/** numeric with no typmod holding only integers, of any size: its literals are bigints, so tsc refuses a fraction. */
export const integral: Typed<Numeric, bigint> = {
	ty: ["prim", "numeric"],
	type: () => ({ kind: "numeric", precision: { kind: "integral" } }),
	refusals: [],
	of: (value) =>
		literal(
			() => ({
				kind: "typed",
				type: { kind: "numeric", precision: { kind: "integral" } },
				text: value.toString()
			}),
			[]
		)
}

/** numeric(precision, scale). */
export const numericOf = (precision: number, scale: number): Typed<Numeric, string> =>
	numericType({ kind: "fixed", precision, scale })

/**
 * A pattern's source as its author wrote it: RegExp's `source` writes each `/` as `\/` (a regular expression literal's
 * delimiter), which PostgreSQL's ARE reads as the same `/`; the description holds the `/` itself, so a pattern written
 * with a `/` is one description however its RegExp spells it.
 */
const writtenSource = (source: string): string => {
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
			out += c
		}
	}
	return out
}

/**
 * A pattern of the description: its source and its mode, Unicode always (a pattern reads code points, never UTF-16
 * halves), and `.` matching a line break only under `g.regexDotAll`. `P` is arkregex's inference of the texts it
 * matches, a text type's literal type.
 */
export interface Pattern<P extends string> {
	readonly pattern: D.Pattern
	/** The literal of a text the pattern matches, `P` its inferred type, so tsc refuses one it does not match. */
	readonly of: (value: P) => Literal
}

const textLiteral = (value: string): Literal => literal(() => ({ kind: "text", text: value }), [])

const patternOf = <P extends string>(src: string, flags: D.NonEmpty<D.PatternFlag>): Pattern<P> => ({
	pattern: { source: writtenSource(new RegExp(src, flags.join("")).source), flags },
	of: (value) => textLiteral(value)
})

/** `g.regex("^i_[0-9a-z]{1,32}$")`: a pattern in Unicode mode, tsc refusing a source arkregex cannot parse. */
export const regex = <const S extends string>(
	src: arkRegex.validate<S, "u">
): Pattern<arkRegex.infer<S, "u">> => patternOf(src, ["u"])

/** A pattern in Unicode mode whose `.` also matches a line break. */
export const regexDotAll = <const S extends string>(
	src: arkRegex.validate<S, "su">
): Pattern<arkRegex.infer<S, "su">> => patternOf(src, ["s", "u"])

const textType = <V extends string>(
	patterns: ReadonlyArray<D.Pattern>,
	bytes: D.ByteBound,
	refusals: ReadonlyArray<Refusal>,
	of: (value: V) => Literal
): Typed<Text, V> => ({
	ty: ["prim", "text"],
	type: () => ({ kind: "text", patterns, bytes }),
	refusals,
	of
})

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

export type Bytea = readonly ["prim", "bytea"]

const byteaType = (
	bytes: D.ByteBound,
	content: D.ByteContent,
	refusals: ReadonlyArray<Refusal>
): Typed<Bytea, string> => ({
	ty: ["prim", "bytea"],
	type: () => ({ kind: "bytea", bytes, content }),
	refusals,
	of: (value) =>
		literal(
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
	readonly bytes: (bytes: number) => Typed<Text, string>
	readonly matching: <P extends string>(pattern: Pattern<P>) => Typed<Text, P>
	readonly matchingWithin: <P extends string>(pattern: Pattern<P>, bytes: number) => Typed<Text, P>
} = {
	any: textType([], { kind: "unbounded" }, [], textLiteral),
	bytes: (bytes) => {
		const b = atMost(bytes, here())
		return textType([], b.bound, b.refusals, textLiteral)
	},
	matching: (pattern) => {
		return textType([pattern.pattern], { kind: "unbounded" }, [], pattern.of)
	},
	matchingWithin: (pattern, bytes) => {
		const span = here()
		const b = atMost(bytes, span)
		return textType([pattern.pattern], b.bound, b.refusals, pattern.of)
	}
}

export const range = <T extends Ty>(endpoint: FieldType<T>): FieldType<readonly ["range", T]> => ({
	ty: ["range", endpoint.ty],
	type: (l) => ({ kind: "range", endpoint: endpoint.type(l) }),
	refusals: endpoint.refusals
})

export const vector = (dimensions: number): FieldType<readonly ["prim", "vector"]> => ({
	ty: ["prim", "vector"],
	type: () => ({ kind: "vector", dimensions }),
	refusals: []
})

export const search = (
	configuration: D.SearchConfiguration
): FieldType<readonly ["prim", "search"]> => ({
	ty: ["prim", "search"],
	type: () => ({ kind: "search", configuration }),
	refusals: []
})

const written = <T extends Ty>(
	type: FieldType<T>,
	writing: BaseField<T>["writing"],
	refusals: ReadonlyArray<Refused>
): BaseField<T> => ({
	ty: type.ty,
	type: type.type,
	writing,
	refusals: [...type.refusals, ...refusals.flatMap((r) => r.refusals)]
})

/** The transaction-time timestamp: the database's commit time of the update program that writes the tuple. */
export const transactionTime: BaseField<readonly ["prim", "timestamp"]> = written(
	timestamp,
	() => ({ kind: "transactionTime" }),
	[]
)

/**
 * An attribute computed from the tuple's own attributes (`field` leaves: `row.field(name)`). Its expression is of the
 * attribute's type, or one only the engine types (a `field` leaf, a `compute` call), which the engine types against
 * the attribute's, as every other context of an engine-typed term.
 */
export const computed = <T extends Ty>(
	type: FieldType<T>,
	value: (row: ComputedRow) => Expr<NoInfer<T>, never> | Expr<Free, never>
): BaseField<T> => {
	const e = value(computedRow)
	return written(type, (l) => ({ kind: "computed", expr: e.expr(l) }), [e])
}

/** A tuple's attributes by name inside a computed attribute's expression. */
export interface ComputedRow {
	readonly field: (name: string) => Expr<Free, never>
}
const computedRow: ComputedRow = { field: (name) => freeLeaf({ kind: "field", attribute: name }) }

/** A position: one past its group's greatest, stamped by the insert that adds the tuple. */
export const position = (order: D.PositionOrder): BaseField<readonly ["prim", "natural"]> =>
	written(natural, () => ({ kind: "position", order }), [])

export const text = (value: string): Literal => literal(() => ({ kind: "text", text: value }), [])
export const integer = (value: bigint): Literal =>
	literal(() => ({ kind: "integer", integer: value.toString() }), [])

const isDigits = (t: string): boolean =>
	t.length > 0 &&
	Array.from({ length: t.length }, (_, i) => t.charCodeAt(i)).every((c) => c >= 0x30 && c <= 0x39)

/** Whether `t` is a decimal of the description's spelling: `-`?, digits with no leading zero but `0`, `.`, digits. */
const isDecimal = (t: string): boolean => {
	const unsigned = t.startsWith("-") ? t.slice(1) : t
	const [whole = "", fraction = "", ...more] = unsigned.split(".")
	return (
		more.length === 0 &&
		isDigits(whole) &&
		isDigits(fraction) &&
		(whole === "0" || !whole.startsWith("0"))
	)
}

export const decimal = (value: string): Literal =>
	literal(
		() => ({ kind: "decimal", decimal: value }),
		refusedWhen(!isDecimal(value), "GZ0102", here(), `${JSON.stringify(value)} is no decimal`)
	)
export const boolean = (value: boolean): Literal =>
	literal(() => ({ kind: "boolean", boolean: value }), [])

/** A value of a stated type, in PostgreSQL's input text. */
export const typed = (type: FieldType<Ty>, value: string): Literal =>
	literal((l) => ({ kind: "typed", type: type.type(l), text: value }), type.refusals)


const bool_: Bool = ["prim", "bool"]

/** A host value of a primitive tag: what a comparison takes beside a term of that tag. */
export type HostOf<T> = T extends readonly ["prim", "bool"]
	? boolean
	: T extends readonly ["prim", "int2" | "int4" | "int8" | "natural"]
		? bigint
		: T extends readonly ["prim", "text"]
			? string
			: never

/** An operand of tag T: a term, or a host value of T. */
export type Operand<T extends Ty, V extends string> = Expr<T, V> | Expr<Free, V> | HostOf<NoInfer<T>>

const termOf = <V extends string>(
	v: Expr<Ty, V> | bigint | string | boolean
): Expr<Ty, V> =>
	typeof v === "bigint"
		? integer(v)
		: typeof v === "string"
			? text(v)
			: typeof v === "boolean"
				? boolean(v)
				: v

type Comparison = <T extends Ty, V1 extends string = never, V2 extends string = never>(
	left: Operand<T, V1>,
	right: Operand<T, V2>
) => Expr<Bool, V1 | V2>

const compare =
	(op: D.CompareOp): Comparison =>
	<T extends Ty, V1 extends string = never, V2 extends string = never>(
		left: Operand<T, V1>,
		right: Operand<T, V2>
	): Expr<Bool, V1 | V2> => {
		const a: Expr<Ty, V1 | V2> = termOf(left)
		const b: Expr<Ty, V1 | V2> = termOf(right)
		return expr(
			bool_,
			(l) => ({ kind: "compare", op, left: a.expr(l), right: b.expr(l) }),
			[a, b],
			[],
			[]
		)
	}

export const eq: Comparison = compare("eq")
export const ne: Comparison = compare("ne")
export const lt: Comparison = compare("lt")
export const le: Comparison = compare("le")
export const gt: Comparison = compare("gt")
export const ge: Comparison = compare("ge")

type Connective = <V extends string>(
	first: Expr<Bool, V>,
	...rest: ReadonlyArray<Expr<Bool, V>>
) => Expr<Bool, V>

const connective =
	(kind: "and" | "or"): Connective =>
	(first, ...rest) =>
		expr(
			bool_,
			(l) => ({ kind, args: [first.expr(l), ...rest.map((a) => a.expr(l))] }),
			[first, ...rest],
			[],
			[]
		)

export const and: Connective = connective("and")
export const or: Connective = connective("or")

/** Boolean negation; a relation's antijoin is the rule's `r.antijoin`. */
export const not = <V extends string>(arg: Expr<Bool, V>): Expr<Bool, V> =>
	expr(bool_, (l) => ({ kind: "not", arg: arg.expr(l) }), [arg], [], [])

export const cond = <T extends Ty, V extends string>(
	pred: Expr<Bool, V>,
	whenTrue: Expr<T, V>,
	whenFalse: Expr<NoInfer<T>, V> | Expr<Free, V>
): Expr<T, V> =>
	expr(
		whenTrue.ty,
		(l) => ({
			kind: "cond",
			pred: pred.expr(l),
			whenTrue: whenTrue.expr(l),
			whenFalse: whenFalse.expr(l)
		}),
		[pred, whenTrue, whenFalse],
		[],
		[]
	)

export const between = <T extends Ty, V extends string>(
	arg: Expr<T, V>,
	low: Operand<T, V>,
	high: Operand<T, V>
): Expr<Bool, V> => {
	const lo = termOf(low)
	const hi = termOf(high)
	return expr(
		bool_,
		(l) => ({ kind: "between", arg: arg.expr(l), low: lo.expr(l), high: hi.expr(l) }),
		[arg, lo, hi],
		[],
		[]
	)
}

export const isIn = <V extends string>(
	arg: Expr<Ty, V>,
	first: Literal,
	...rest: ReadonlyArray<Literal>
): Expr<Bool, V> =>
	expr(
		bool_,
		(l) => ({
			kind: "in",
			arg: arg.expr(l),
			values: [first.value(l), ...rest.map((v) => v.value(l))]
		}),
		[arg, first, ...rest],
		[],
		[]
	)

export const cast = <T extends Ty, V extends string>(to: FieldType<T>, arg: Expr<Ty, V>): Expr<T, V> =>
	expr(to.ty, (l) => ({ kind: "cast", to: to.type(l), arg: arg.expr(l) }), [arg], [to], [])

/** A sum-typed value's tag: the name of its arm, typed by the engine against the value's sum. */
export const sumTag = <N extends string, V extends string>(
	arg: Expr<readonly ["sum", N], V> | Expr<Free, V>
): Expr<Free, V> => freeExpr((l) => ({ kind: "sumTag", arg: arg.expr(l) }), [arg], [])

/** A function of the scalar catalogue (desc.ts computeFns), its arguments in order; typed by the engine. */
export const compute = <V extends string>(
	fn: D.ComputeFn,
	...args: ReadonlyArray<Expr<Ty, V>>
): Expr<Free, V> =>
	freeExpr((l) => ({ kind: "compute", fn, args: args.map((a) => a.expr(l)) }), args, [])
