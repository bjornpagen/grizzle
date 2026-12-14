/**
 * `@bjornpagen/grizzle/schema`, imported as `g` by schema modules only: the schema token (`g.schema`, `g.layer`),
 * field types, how a base attribute is written, literals, operators, and the small values the token's constructors
 * take. Every value is plain; the command line runs the schema modules and describes what they export
 * (desc-of.ts descOf) for the engine (desc.ts).
 */

import type { Regex } from "arkregex"
import * as D from "#schema/desc.ts"
import type { Readable } from "#schema/query.ts"
import type { Columns, Program, Route, Tool } from "#schema/schema.ts"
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
	type Heading,
	here,
	type Literal,
	type Literals,
	literal,
	type Refused,
	type Refusal,
	refusedWhen,
	type Row,
	rowOfHeading,
	type Ty
} from "#schema/value.ts"

const patternFlags = D.patternFlags

export { layer, schema } from "#schema/schema.ts"
/**
 * arkregex's `regex`, the one way a schema module writes a pattern (g.str.matching): a schema module imports only the
 * schema API, so the pattern constructor is part of it.
 */
export { regex } from "arkregex"
export type {
	Claims,
	Columns,
	Constraint,
	Enumeration,
	LockGroup,
	LoginRole,
	PsqlLogin,
	Principal,
	Program,
	Refinement,
	Relation,
	SchemaToken,
	Sum,
	Watch
} from "#schema/schema.ts"
export type { RelationParam } from "#schema/query.ts"
export type { Expr, FieldType, Literal, Refusal, Row } from "#schema/value.ts"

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

const isPatternFlag = (f: string): f is D.PatternFlag => patternFlags.some((p) => p === f)

/**
 * A pattern of the description from an arkregex pattern: its source and its flags, refusing a pattern without `u`
 * (without it, a pattern reads a string by its UTF-16 halves, not its code points) and any flag a domain's CHECK reads otherwise (`i`, `m`, `v`,
 * and the matcher's `d`, `g`, `y`).
 */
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

const patternOf = (
	r: Regex,
	span: SourceSpan
): { readonly pattern: D.Pattern; readonly refusals: ReadonlyArray<Refusal> } => {
	const flags = Array.from(r.flags)
	return {
		pattern: { source: writtenSource(r.source), flags: flags.filter(isPatternFlag) },
		refusals: [
			...flags.flatMap((f) =>
				refusedWhen(
					!isPatternFlag(f),
					"GZ0107",
					span,
					`a pattern's flag ${JSON.stringify(f)} has no meaning in a domain's CHECK`
				)
			),
			...refusedWhen(
				!flags.includes("u"),
				"GZ0107",
				span,
				'a pattern reads code points: state the "u" flag'
			)
		]
	}
}

const textType = <V extends string>(
	patterns: ReadonlyArray<D.Pattern>,
	bytes: D.ByteBound,
	refusals: ReadonlyArray<Refusal>
): Typed<Text, V> => ({
	ty: ["prim", "text"],
	type: () => ({ kind: "text", patterns, bytes }),
	refusals,
	of: (value) => literal(() => ({ kind: "text", text: value }), [])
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
	readonly matching: <P extends string>(pattern: Regex<P>) => Typed<Text, P>
	readonly matchingWithin: <P extends string>(pattern: Regex<P>, bytes: number) => Typed<Text, P>
} = {
	any: textType([], { kind: "unbounded" }, []),
	bytes: (bytes) => {
		const b = atMost(bytes, here())
		return textType([], b.bound, b.refusals)
	},
	matching: (pattern) => {
		const p = patternOf(pattern, here())
		return textType([p.pattern], { kind: "unbounded" }, p.refusals)
	},
	matchingWithin: (pattern, bytes) => {
		const span = here()
		const p = patternOf(pattern, span)
		const b = atMost(bytes, span)
		return textType([p.pattern], b.bound, [...p.refusals, ...b.refusals])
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
	value: (row: ComputedRow) => Expr<NoInfer<T>> | Expr<Free>
): BaseField<T> => {
	const e = value(computedRow)
	return written(type, (l) => ({ kind: "computed", expr: e.expr(l) }), [e])
}

/** A tuple's attributes by name inside a computed attribute's expression. */
export interface ComputedRow {
	readonly field: (name: string) => Expr<Free>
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

const compare =
	(op: D.CompareOp) =>
	<T extends Ty>(left: Expr<T>, right: Expr<NoInfer<T>> | Expr<Free>): Expr<Bool> =>
		expr(
			bool_,
			(l) => ({ kind: "compare", op, left: left.expr(l), right: right.expr(l) }),
			[left, right],
			[]
		)

type Comparison = <T extends Ty>(left: Expr<T>, right: Expr<NoInfer<T>> | Expr<Free>) => Expr<Bool>

export const eq: Comparison = compare("eq")
export const ne: Comparison = compare("ne")
export const lt: Comparison = compare("lt")
export const le: Comparison = compare("le")
export const gt: Comparison = compare("gt")
export const ge: Comparison = compare("ge")

type Connective = (first: Expr<Bool>, ...rest: ReadonlyArray<Expr<Bool>>) => Expr<Bool>

const connective =
	(kind: "and" | "or"): Connective =>
	(first, ...rest) =>
		expr(
			bool_,
			(l) => ({ kind, args: [first.expr(l), ...rest.map((a) => a.expr(l))] }),
			[first, ...rest],
			[]
		)

export const and: Connective = connective("and")
export const or: Connective = connective("or")
export const not = (arg: Expr<Bool>): Expr<Bool> =>
	expr(bool_, (l) => ({ kind: "not", arg: arg.expr(l) }), [arg], [])

export const cond = <T extends Ty>(
	pred: Expr<Bool>,
	whenTrue: Expr<T>,
	whenFalse: Expr<NoInfer<T>> | Expr<Free>
): Expr<T> =>
	expr(
		whenTrue.ty,
		(l) => ({
			kind: "cond",
			pred: pred.expr(l),
			whenTrue: whenTrue.expr(l),
			whenFalse: whenFalse.expr(l)
		}),
		[pred, whenTrue, whenFalse],
		[]
	)

export const between = <T extends Ty>(
	arg: Expr<T>,
	low: Expr<NoInfer<T>> | Expr<Free>,
	high: Expr<NoInfer<T>> | Expr<Free>
): Expr<Bool> =>
	expr(
		bool_,
		(l) => ({ kind: "between", arg: arg.expr(l), low: low.expr(l), high: high.expr(l) }),
		[arg, low, high],
		[]
	)

export const isIn = (arg: Expr<Ty>, first: Literal, ...rest: ReadonlyArray<Literal>): Expr<Bool> =>
	expr(
		bool_,
		(l) => ({
			kind: "in",
			arg: arg.expr(l),
			values: [first.value(l), ...rest.map((v) => v.value(l))]
		}),
		[arg, first, ...rest],
		[]
	)

export const cast = <T extends Ty>(to: FieldType<T>, arg: Expr<Ty>): Expr<T> =>
	expr(to.ty, (l) => ({ kind: "cast", to: to.type(l), arg: arg.expr(l) }), [to, arg], [])

/** A sum-typed value's tag: the name of its arm, typed by the engine against the value's sum. */
export const sumTag = <S extends string, N extends string>(
	arg: Expr<readonly ["sum", S, N]> | Expr<Free>
): Expr<Free> => freeExpr((l) => ({ kind: "sumTag", arg: arg.expr(l) }), [arg], [])

/** A function of the scalar catalogue (desc.ts computeFns), its arguments in order; typed by the engine. */
export const compute = (fn: D.ComputeFn, ...args: ReadonlyArray<Expr<Ty>>): Expr<Free> =>
	freeExpr((l) => ({ kind: "compute", fn, args: args.map((a) => a.expr(l)) }), args, [])

/**
 * A key's or inclusion dependency's side: a relation and its attributes, in order, over every tuple of the relation,
 * or (`where`) over the tuples meeting a predicate of the relation's own row, so an attribute of another relation is a
 * type error, and the predicate's own refusals are the side's.
 */
export interface SideColumns<S extends string, H extends Heading> extends Columns<S> {
	readonly where: (predicate: (row: Row<H>) => Expr<Bool>) => Columns<S>
}

export const cols = <S extends string, H extends Heading>(
	relation: Readable<S, H>,
	first: keyof H & string,
	...rest: ReadonlyArray<keyof H & string>
): SideColumns<S, H> => {
	const span = here()
	const refusals = [first, ...rest].flatMap((a) =>
		refusedWhen(
			!Object.hasOwn(relation.heading, a),
			"GZ0103",
			span,
			`${relation.name} has no attribute ${JSON.stringify(a)}`
		)
	)
	const attributes = [first, ...rest]
	return {
		relation,
		attributes,
		selection: [],
		refusals,
		where: (predicate) => {
			const selected = predicate(
				rowOfHeading(relation.heading, (attribute) => ({ kind: "field", attribute }))
			)
			return {
				relation,
				attributes,
				selection: [selected],
				refusals: [...refusals, ...selected.refusals]
			}
		}
	}
}

/** Where a claims record's facts come from. */
export const claimsFrom: {
	readonly token: D.ClaimsSource
	readonly tokenClaim: (claim: string) => D.ClaimsSource
	readonly attested: D.ClaimsSource
} = {
	token: { kind: "token", at: { kind: "payload" } },
	tokenClaim: (claim) => ({ kind: "token", at: { kind: "claim", claim } }),
	attested: { kind: "attested" }
}

/** A policy's tuples: every tuple, or those meeting a predicate over the tuple and the principal's claims. */
export const allTuples: { readonly kind: "all" } = { kind: "all" }
export const tuplesWhere = <P>(
	predicate: P
): { readonly kind: "where"; readonly predicate: P } => ({
	kind: "where",
	predicate
})

/** An MCP tool: a program and the view it shows. */
export const tool = <S extends string>(
	program: Program<S>,
	title: string,
	confirm: D.Confirm,
	ui: D.Tool["ui"]
): Tool<S> => ({
	program,
	title,
	confirm,
	ui
})

/** A tool whose calls run unconfirmed. */
export const unconfirmed: D.Confirm = { kind: "none" }

/** A write tool whose every call a person confirms first, over MCP's form elicitation: its message and its fields, in order. */
export const elicit = (message: string, fields: ReadonlyArray<D.ConfirmField>): D.Confirm => ({
	kind: "elicit",
	message,
	fields
})
export const noView: D.Tool["ui"] = { kind: "none" }
export const appView = (resource: string, visibility: D.Visibility): D.Tool["ui"] => ({
	kind: "app",
	resource,
	visibility
})
export const viewless = (visibility: D.Visibility): D.Tool["ui"] => ({
	kind: "viewless",
	visibility
})

/** An HTTP route. */
export const route = <S extends string>(
	method: "GET" | "POST",
	path: string,
	program: Program<S>
): Route<S> => ({
	method,
	path,
	program
})
