import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { exactParts, nanParts } from "#compiler/core/decimal.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { int8ExactDigits } from "#compiler/ir/carriers.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import { baseOf, type ScalarType, sameScalarType } from "#compiler/ir/scalar.ts"
import type { ExactCarrier } from "#compiler/scalar/aggregate.ts"
import { binary64MinExponent } from "#compiler/scalar/compute/cast.ts"
import { type FloatCarrier, nativeRange } from "#compiler/scalar/compute/native.ts"
import {
	type IeeeOp,
	inMembers,
	type NativeOp,
	nativeOp
} from "#compiler/scalar/compute/registry.ts"
import { binary64MaxExponent, binary64Precision } from "#compiler/scalar/lexical.ts"
import {
	binary32MaxExponent,
	binary32MinExponent,
	binary32Precision
} from "#compiler/scalar/values/float.ts"
import type { Expr, FromItem, OperandSelect } from "#compiler/sql/ast.ts"
import {
	and,
	between,
	binary,
	call,
	cast,
	col,
	derived,
	eq,
	exactNumericOfDouble,
	ge,
	gt,
	le,
	lit,
	lt,
	isIn,
	ne,
	not,
	operandSelect,
	or,
	provedCore,
	select,
	target,
	types
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { holdsVolatile } from "#compiler/sql/transform.ts"

/**
 * The SQL rendering of the two Totalities whose computation is not the native overload's (scalar/compute/registry.ts):
 * exact integer and money arithmetic (T1) and IEEE 754 float arithmetic (T2). Every rendering is a function of the
 * IR alone, so a CHECK, an expression index and a query render one expression alike.
 */

/**
 * The SQL space an exact value is computed in: bigint where its digit bound fits int8ExactDigits, numeric otherwise.
 */
type Space = "int8" | "numeric"

const spaceOf = (t: ScalarType): Space | undefined => {
	const b = baseOf(t)
	switch (b.carrier) {
		case "exactInteger":
			return b.digits <= int8ExactDigits ? "int8" : "numeric"
		case "exactMoney":
			return "numeric"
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
		case "bytes":
		case "sha256":
		case "code":
		case "bits":
		case "range4":
		case "range8":
		case "rangeDate":
		case "vector":
		case "tsvector":
		case "variant":
			return undefined
	}
}

const spaceType: { readonly [S in Space]: TypeRef } = { int8: types.bigint, numeric: types.numeric }

/** The SQL a cast node rendered as `CAST(inner AS type)` holds: its inner expression. */
const castInner = (e: Expr): Expr => (e.kind === "cast" ? e.expr : e)

/** Whether `t` is an integer's type: a plain integer's, or an exact integer's, through any domain. */
const isIntegerType = (t: ScalarType): boolean => {
	const c = baseOf(t).carrier
	return c === "int2" || c === "int4" || c === "int8" || c === "exactInteger"
}

/**
 * The SQL type an integer of `t` is: a plain integer's own, an exact integer's its space's (`spaceOf`, bigint within
 * int8ExactDigits, numeric past it); none for a domain, whose SQL type is the domain, or any other carrier.
 */
const integerSql = (t: ScalarType): "int2" | "int4" | "int8" | "numeric" | undefined => {
	const b = baseOf(t)
	if (!sameScalarType(t, b)) {
		return undefined
	}
	if (b.carrier === "exactInteger") {
		return b.digits <= int8ExactDigits ? "int8" : "numeric"
	}
	return b.carrier === "int2" || b.carrier === "int4" || b.carrier === "int8"
		? b.carrier
		: undefined
}

/** Whether `e` is the integer literal `digit`. */
const isInteger = (e: ScalarExpr, digit: 0n | 1n): boolean =>
	e.kind === "literal" && e.value.kind === "int" && e.value.value === digit && isIntegerType(e.type)

/**
 * The term of the integer expression `expr` whose value `expr` has, through every identity of integer arithmetic and
 * every cast between integer types, or `expr` itself. Each is exact over the integers: `x + 0`, `x - 0` and `x * 1`
 * are `x` (a literal never stands first, public/compute.ts), and a cast between integer types keeps the value it is defined at (a widening at every
 * value, a narrowing where its proof holds), as no integer cast rounds. No float folds, whose `x + 0` is its canonical
 * form, -0 written +0 (ops.ts canonicalForm), nor a numeric, whose `x * 1.0` raises its display scale.
 */
const valueOf = (expr: ScalarExpr): ScalarExpr => {
	if (!isIntegerType(expr.type)) {
		return expr
	}
	if (expr.kind === "cast") {
		const [arg] = expr.args
		return isIntegerType(arg.type) ? valueOf(arg) : expr
	}
	if (expr.kind !== "op" || expr.args.length !== 2) {
		return expr
	}
	const fn = nativeOp(expr.op)?.fn
	const identity = fn === "add" || fn === "sub" ? 0n : fn === "mul" ? 1n : undefined
	const [x, y] = expr.args
	if (identity === undefined || x === undefined || y === undefined) {
		return expr
	}
	return isInteger(y, identity) && isIntegerType(x.type) ? valueOf(x) : expr
}

/**
 * An integer expression whose SQL is its value's (`valueOf`) rather than its own node's (index.ts lowerScalar): the
 * term whose value it has, and whether that term's SQL is cast into the expression's own SQL type, where the two differ;
 * none where the value is the expression's own node. So `Type.cast(Num.add(k, 0), int4)` over an integer `k` is `k`,
 * and an exact operation's `k + 0` is `k::bigint`, in every statement and every persistent expression alike: no index
 * of a column, which serves the column and no expression over it, is asked to serve an identity of it, and the binder
 * (sql/bind.ts) reads a comparison of it as one of the column.
 */
export const integerValue = (
	expr: ScalarExpr
): { readonly term: ScalarExpr; readonly cast: boolean } | undefined => {
	const term = valueOf(expr)
	if (term === expr) {
		return undefined
	}
	const own = integerSql(expr.type)
	return { term, cast: own === undefined || integerSql(term.type) !== own }
}

/**
 * Whether a comparison computed in bigint reads the operand `e` bare: its value (`integerValue`) is a plain integer
 * (through any domain) cast into bigint, whose cast PostgreSQL's cross-type integer operators read through.
 */
const readBare = (e: ScalarExpr): boolean => {
	const value = integerValue(e)
	return value !== undefined && value.cast && baseOf(value.term.type).carrier !== "exactInteger"
}

/**
 * An exact operation's SQL (T1): its operands brought into one space, bigint where its digit bounds fit
 * int8ExactDigits and numeric otherwise, and the space's own operator, so no step overflows; a result whose own type
 * lies in the other space is cast into it, so its SQL type is its physical type (a bigint for an exact integer of at
 * most int8ExactDigits digits). An overload whose Totality is exact computes over plain integers or money (int4pl is an exact sum of two integers,
 * cash_pl of two amounts); every other overload over an exact operand is the exact carriers' own. A comparison computed
 * in bigint reads a widened plain integer bare, so PostgreSQL's cross-type integer operators keep the integer column's
 * index serving it.
 */
export const exactForm = (
	expr: ScalarExpr & { readonly kind: "op" },
	native: NativeOp,
	args: ReadonlyArray<Expr>
): Expr | undefined => {
	const spaces = [expr.type, ...expr.args.map((a) => a.type)].map(spaceOf)
	const space: Space = spaces.includes("numeric") ? "numeric" : "int8"
	const comparison =
		native.fn === "eq" ||
		native.fn === "ne" ||
		native.fn === "lt" ||
		native.fn === "le" ||
		native.fn === "gt" ||
		native.fn === "ge" ||
		native.fn === "between" ||
		native.fn === "in" ||
		native.fn === "least" ||
		native.fn === "greatest"
	const operands = args.map((sql, i) => {
		const ir = expr.args[i]
		if (ir === undefined) {
			return sql
		}
		if (comparison && space === "int8" && readBare(ir)) {
			return castInner(sql)
		}
		return spaceOf(ir.type) === space ? sql : cast(sql, spaceType[space])
	})
	const computed = exactIn(native, space, operands)
	const own = spaceOf(expr.type)
	return computed === undefined || own === undefined || own === space
		? computed
		: cast(computed, spaceType[own])
}

/** An exact operation computed in `space` over its operands brought into it. */
const exactIn = (
	native: NativeOp,
	space: Space,
	operands: ReadonlyArray<Expr>
): Expr | undefined => {
	const [x, y, z] = operands
	if (x === undefined) {
		return undefined
	}
	switch (native.fn) {
		case "add":
			return y === undefined ? undefined : binary("+", x, y)
		case "sub":
			return y === undefined ? undefined : binary("-", x, y)
		case "mul":
			return y === undefined ? undefined : binary("*", x, y)
		case "neg":
			return { kind: "negate", expr: x }
		case "abs":
			return call("abs", [x])
		case "gcd":
		case "lcm":
			return y === undefined ? undefined : call(native.fn, [x, y])
		case "div":
			return y === undefined
				? undefined
				: space === "int8"
					? binary("/", x, y)
					: call("div", [x, y])
		case "mod":
			return y === undefined
				? undefined
				: space === "int8"
					? binary("%", x, y)
					: call("mod", [x, y])
		case "sign":
			return space === "int8"
				? cast(call("sign", [cast(x, types.numeric)]), types.bigint)
				: call("sign", [x])
		case "eq":
			return y === undefined ? undefined : eq(x, y)
		case "ne":
			return y === undefined ? undefined : ne(x, y)
		case "lt":
			return y === undefined ? undefined : lt(x, y)
		case "le":
			return y === undefined ? undefined : le(x, y)
		case "gt":
			return y === undefined ? undefined : gt(x, y)
		case "ge":
			return y === undefined ? undefined : ge(x, y)
		case "between":
			return y === undefined || z === undefined ? undefined : between(x, y, z, holdsVolatile)
		case "in": {
			const members = inMembers(operands)
			return members === false ? lit.bool(false) : isIn(x, members)
		}
		case "least":
		case "greatest":
			return { kind: native.fn, args: [x, ...operands.slice(1)] }
		case "and":
		case "or":
		case "not":
		case "cast":
		case "ceil":
		case "floor":
		case "round":
		case "trunc":
		case "minScale":
		case "power":
		case "sqrt":
		case "quot":
		case "widthBucket":
		case "charLength":
		case "octetLength":
		case "utf16Length":
		case "wall":
		case "epochDay":
		case "dateOfEpochDay":
		case "datePlus":
		case "regexpCount":
		case "concat":
		case "startsWith":
		case "endsWith":
		case "right":
		case "contains":
		case "strpos":
		case "matches":
		case "translate":
		case "lowerAscii":
		case "lowercase":
		case "collapse":
		case "resolveReference":
		case "cutBefore":
		case "cutFrom":
		case "trim":
		case "isXsdPattern":
		case "replace":
		case "btrim":
		case "parseFloat8":
		case "parseNumeric":
		case "sha256":
		case "floatBits":
		case "lower":
		case "upper":
		case "cosineDistance":
		case "searchPart":
		case "searchConcat":
		case "websearchMatches":
		case "plainMatches":
		case "websearchRank":
		case "plainRank":
		case "websearchRankCd":
		case "plainRankCd":
		case "union":
		case "intersection":
		case "difference":
		case "complement":
		case "cardinality":
		case "subset":
		case "disjoint":
		case "adjoin":
		case "netWithin":
		case "netStrictlyWithin":
		case "netContains":
		case "netStrictlyContains":
		case "netOverlaps":
		case "canonical":
			return undefined
	}
}

/** An integer as a numeric literal. */
const numericInteger = (n: bigint): Expr => lit.decimal(exactParts(n, 0), types.numeric)

/**
 * What one binary format's rounding reads, from its precision p, greatest exponent emax and least normal exponent emin
 * (ir/carriers.ts): `over`, 2^(emax + 1) - 2^(emax - p), the midpoint between the greatest finite value and
 * 2^(emax + 1), at or past which a value rounds to an infinity; `under`, 2^(p - emin), the inverse of half the least
 * subnormal, 2^(emin - p), at or below which a value rounds to zero; and the scale of an exact quotient
 * (exactQuotient), 10^(p - emin), with its half unit, 5 · 10^-(p - emin + 1). Every point at which the format's
 * rounding changes, a midpoint between two neighbours, `over` and half the least subnormal, is a multiple of
 * 2^(emin - p), and so of 10^(emin - p): a quotient on one is exact at that scale, and one strictly between two
 * multiples of it rounds as every value between them does.
 */
const formatOf = (
	p: number,
	emax: number,
	emin: number,
	type: TypeRef
): {
	readonly over: Expr
	readonly under: Expr
	readonly quotientScale: Expr
	readonly halfUnit: Expr
	readonly type: TypeRef
} => {
	const cell = p - emin
	return {
		over: numericInteger(2n ** BigInt(emax + 1) - 2n ** BigInt(emax - p)),
		under: numericInteger(2n ** BigInt(cell)),
		quotientScale: numericInteger(10n ** BigInt(cell)),
		halfUnit: lit.decimal(exactParts(5n, cell + 1), types.numeric),
		type
	}
}

/** The binary64 and binary32 roundings (formatOf). */
const thresholds = {
	float8: formatOf(binary64Precision, binary64MaxExponent, binary64MinExponent, types.double),
	float4: formatOf(binary32Precision, binary32MaxExponent, binary32MinExponent, types.real)
} as const

const floatLit = (value: number, carrier: "float4" | "float8"): Expr =>
	lit.float(value, thresholds[carrier].type)

const caseOf = (whens: NonEmptyReadonlyArray<readonly [Expr, Expr]>, otherwise: Expr): Expr => ({
	kind: "case",
	whens: mapNonEmpty(whens, ([when, result]) => ({ when, result })),
	else: otherwise
})

/**
 * The alias of the derived row that binds an operation's operands, in the reserved __ namespace no lowering mints: the
 * one FROM item of its own scalar subquery, so a nested binding shadows an enclosing one and reads only its own row.
 */
export const operandsAlias = "__operands"

/**
 * Whether an operand's SQL repeats inline at no cost: a column, a parameter, a literal, VALUE, or a cast of one. The
 * SQL decides, never the IR: a column reference renders as whatever SQL its scope binds the column to, which can be any
 * expression (a correlated variable's value, a parent's key).
 */
const isAtom = (e: Expr): boolean =>
	e.kind === "cast"
		? isAtom(e.expr)
		: e.kind === "column" || e.kind === "param" || e.kind === "literal" || e.kind === "domainValue"

/**
 * The one row of an operation's operands, SELECT a, b FROM <from>, fenced (sql/ast.ts Fence), read as the derived
 * table __operands(c1, c2, ...), its columns the generated c<n> names every stage's columns take (operand). `from` is
 * none for a binding's own operands, and the stage before it for a stage that computes from it (exactQuotient). The
 * fence keeps PostgreSQL's planner from pulling the row up into the subquery that reads it, which would put a copy of
 * each operand at each of its references and plan the copies' own bindings again, so nesting would cost exponential
 * planning time.
 */
const operandStage = (
	operands: NonEmptyReadonlyArray<Expr>,
	from: ReadonlyArray<FromItem>
): FromItem =>
	derived(
		namedQuery(
			{
				...select(provedCore("oneRow", mapNonEmpty(operands, target), from, [])),
				fence: "barrier"
			},
			mapNonEmpty(operands, (_, i) => operandName(i))
		),
		operandsAlias,
		false
	)

/** The name of a stage's `i`th operand (operandStage): its row's generated column c<i + 1>. */
const operandName = (i: number): string => `c${i + 1}`

/** The `i`th operand of the stage a core reads (operandStage). */
const operand = (i: number): Expr => col(operandsAlias, operandName(i))

/**
 * `form` over the operands of the stage `operands` makes from `from` (operandStage), as a one-row scalar subquery, a
 * binding (isOperandBinding); undefined where `form` is.
 */
const boundOver = <F extends Expr | undefined>(
	operands: NonEmptyReadonlyArray<Expr>,
	from: ReadonlyArray<FromItem>,
	form: (operands: NonEmptyReadonlyArray<Expr>) => F
): F | Expr => {
	const body = form(mapNonEmpty(operands, (_, i) => operand(i)))
	return body === undefined
		? body
		: {
				kind: "subquery",
				query: operandSelect(
					provedCore("oneRow", [target(body)], [operandStage(operands, from)], [])
				)
			}
}

/**
 * A rendering that names its operands several times, over operands rendered once: inline where every operand is an
 * atom, and otherwise as a scalar subquery that binds them once, (SELECT <form> FROM (SELECT a, b OFFSET 0) AS
 * __operands(c1, c2)), one row, its columns the generated c<n> names every stage's columns take. Each compound
 * operand's text appears once, so nesting costs linear size and linear planning, never exponential (operandRow).
 * Nothing in it reads a row of its own: it is its operands' function, so where a statement evaluates it for every row,
 * the statement reads it as a LATERAL item of that row instead (lateral.ts bindLaterally). A window call is never an
 * operand: bound, it would compute over the binding's one row.
 */
const bindOperands = <F extends Expr | undefined>(
	sqlArgs: NonEmptyReadonlyArray<Expr>,
	form: (operands: NonEmptyReadonlyArray<Expr>) => F
): F | Expr => (sqlArgs.every(isAtom) ? form(sqlArgs) : boundOver(sqlArgs, [], form))

/** Whether a query is an operation's operand binding (bindOperands): a core whose first FROM item is its operand row. */
export const isOperandBinding = (query: OperandSelect): boolean => {
	const body = query.body
	if (body.kind !== "core") {
		return false
	}
	const [row] = body.from
	return row?.kind === "derived" && row.alias === operandsAlias
}

/**
 * A numeric value rounded once to the float carrier as IEEE 754 rounds, half to even: NaN is NaN; at or past the
 * rounding threshold (the midpoint between the greatest finite value and 2^128 or 2^1024) an infinity of its sign; at
 * or below half the least subnormal `zero`, the zero its caller states: the zero of the value's sign, as IEEE 754
 * rounds a nonzero value to zero (signedZeroOf), +0 for a value never below zero (parse-double.ts's magnitude), or an
 * exact float sum's or mean's of its rows' signs (lower/conservative/group aggregateExpr); any other value through
 * float8in or float4in, which round correctly and admit subnormals. PostgreSQL's own numeric-to-float cast raises past
 * the range, so it is never reached there.
 */
export const roundToFloat = (n: Expr, carrier: "float4" | "float8", zero: Expr): Expr => {
	const { over, under, type } = thresholds[carrier]
	return caseOf(
		[
			[eq(n, lit.decimal(nanParts, types.numeric)), floatLit(Number.NaN, carrier)],
			[
				ge(call("abs", [n]), over),
				caseOf(
					[[gt(n, numericInteger(0n)), floatLit(Number.POSITIVE_INFINITY, carrier)]],
					floatLit(Number.NEGATIVE_INFINITY, carrier)
				)
			],
			[le(binary("*", call("abs", [n]), under), numericInteger(1n)), zero]
		],
		cast(n, type)
	)
}

/**
 * The zero a numeric value rounds to where it rounds to zero, as IEEE 754 rounds it: -0 below zero and `atOrAbove`
 * otherwise, the zero of an exact zero, +0 for every value but a float sum's or mean's of zeros.
 */
export const signedZeroOf = (n: Expr, carrier: "float4" | "float8", atOrAbove: Expr): Expr =>
	caseOf([[lt(n, numericInteger(0n)), floatLit(-0, carrier)]], atOrAbove)

/** Whether a float operand is NaN or an infinity: not strictly between the infinities. */
const special = (x: Expr, carrier: "float4" | "float8"): Expr =>
	not(
		and([
			gt(x, floatLit(Number.NEGATIVE_INFINITY, carrier)),
			lt(x, floatLit(Number.POSITIVE_INFINITY, carrier))
		])
	)

/** Whether a float operand's magnitude lies in [2^-k, 2^k]. */
const moderate = (x: Expr, k: number, carrier: "float4" | "float8"): Expr =>
	between(call("abs", [x]), floatLit(2 ** -k, carrier), floatLit(2 ** k, carrier), holdsVolatile)

/**
 * The exact numeric value of a float or money expression: a double's bits (sql/build.ts exactNumericOfDouble), which
 * name the double many times, so a compound one is bound once (bindOperands), a real widened to double precision
 * exactly first, money as money::numeric (cash_numeric, exact).
 */
export const exactNumeric = (e: Expr, carrier: ExactCarrier): Expr => {
	switch (carrier) {
		case "money":
			return cast(e, types.numeric)
		case "float4":
			return bindOperands([e], ([x]) => exactNumericOfDouble(cast(x, types.double)))
		case "float8":
			return bindOperands([e], ([x]) => exactNumericOfDouble(x))
	}
}

/**
 * roundToFloat over a value bound once (bindOperands): the rounding of an exact path, whose value is a compound
 * expression of bound operands. roundToFloat itself names its value inline, as an aggregate's rounded total, a window
 * call among them, must.
 */
const roundedOnce = (n: Expr, carrier: "float4" | "float8"): Expr =>
	bindOperands([n], rounded(carrier))

/** roundToFloat of a bound value (bindOperands, boundOver), its zero the zero of its sign. */
const rounded =
	(carrier: "float4" | "float8") =>
	([v]: NonEmptyReadonlyArray<Expr>): Expr =>
		roundToFloat(v, carrier, signedZeroOf(v, carrier, floatLit(0, carrier)))

/**
 * The correctly rounded quotient of two finite floats, the divisor nonzero, from their exact values: the quotient
 * scaled by the carrier's quotient scale 10^(p - emin) (formatOf) and truncated (div, exact), doubled, and one more
 * toward its sign where it was inexact (a sticky half unit), then scaled back exactly and rounded once. Every point at
 * which the carrier's rounding changes, a tie among them, is a multiple of 10^(emin - p), so a quotient on one is
 * exact at that scale, and an inexact one and its sticky half unit lie strictly between the same two multiples, where
 * no rounding changes, and round alike. It is computed in stages, each a fenced row the next reads (operandStage): the
 * operands' exact values, each a double's bits read apart once (sql/build.ts exactNumericOfDouble), which the
 * division, the remainder and the signs read; the value to round; and its rounding. No stage holds a binding of its
 * own, so a statement that names the quotient twice, a set of facts grouping by it, prints both alike.
 */
const exactQuotient = (x: Expr, y: Expr, carrier: "float4" | "float8"): Expr => {
	const { quotientScale, halfUnit } = thresholds[carrier]
	const dividend = operand(0)
	const divisor = operand(1)
	const scaled = binary("*", dividend, quotientScale)
	const truncated = call("div", [scaled, divisor])
	const sticky = caseOf(
		[[eq(call("mod", [scaled, divisor]), numericInteger(0n)), numericInteger(0n)]],
		binary("*", call("sign", [dividend]), call("sign", [divisor]))
	)
	const doubled = binary("+", binary("*", truncated, numericInteger(2n)), sticky)
	return boundOver(
		[binary("*", doubled, halfUnit)],
		[operandStage([exactNumeric(x, carrier), exactNumeric(y, carrier)], [])],
		rounded(carrier)
	)
}

/**
 * An IEEE 754 operation's guarded form over its operands' SQL (T2): CASE WHEN <fast> THEN <native> ELSE <exact path>
 * END. The fast test admits operands PostgreSQL's native operation meets with no overflow, underflow or zero divisor
 * (it computes IEEE there): NaN and the infinities (which it propagates), zeros of a product, and magnitudes inside
 * the range native.ts nativeRange states. The exact path computes the exact value of the finite operands and rounds it
 * once (roundToFloat); a zero divisor gives the infinity of the dividend's sign, or NaN over a zero or NaN dividend,
 * whichever zero divides, so equal operands give equal quotients, as every scalar operation gives equal results of
 * equal operands (scalar/compute/evaluate.ts quotient), and NULL over a NULL dividend, as every strict operation is
 * NULL over a NULL operand, which a closed read at an absent key reads; the square root of a negative is NaN.
 */
const guardedForm = (
	op: Exclude<IeeeOp, "round">,
	carrier: FloatCarrier,
	operands: ReadonlyArray<Expr>
): Expr | undefined => {
	const [x, y] = operands
	if (x === undefined) {
		return undefined
	}
	const zero = floatLit(0, carrier)
	const nan = floatLit(Number.NaN, carrier)
	const { sum, product } = nativeRange[carrier]
	switch (op) {
		case "sqrt":
			return caseOf([[lt(x, zero), nan]], call("sqrt", [x]))
		case "add":
		case "sub": {
			if (y === undefined) {
				return undefined
			}
			const native = binary(op === "add" ? "+" : "-", x, y)
			const fast = or([
				special(x, carrier),
				special(y, carrier),
				and([
					lt(call("abs", [x]), floatLit(2 ** sum, carrier)),
					lt(call("abs", [y]), floatLit(2 ** sum, carrier))
				])
			])
			const exact = roundedOnce(
				binary(op === "add" ? "+" : "-", exactNumeric(x, carrier), exactNumeric(y, carrier)),
				carrier
			)
			return caseOf([[fast, native]], exact)
		}
		case "mul": {
			if (y === undefined) {
				return undefined
			}
			const fast = or([
				special(x, carrier),
				special(y, carrier),
				eq(x, zero),
				eq(y, zero),
				and([moderate(x, product, carrier), moderate(y, product, carrier)])
			])
			const exact = roundedOnce(
				binary("*", exactNumeric(x, carrier), exactNumeric(y, carrier)),
				carrier
			)
			return caseOf([[fast, binary("*", x, y)]], exact)
		}
		case "div": {
			if (y === undefined) {
				return undefined
			}
			const fast = and([
				ne(y, zero),
				or([
					special(x, carrier),
					special(y, carrier),
					eq(x, zero),
					and([moderate(x, product, carrier), moderate(y, product, carrier)])
				])
			])
			const byZero = caseOf(
				[
					[or([eq(x, zero), eq(x, nan)]), nan],
					[gt(x, zero), floatLit(Number.POSITIVE_INFINITY, carrier)],
					[lt(x, zero), floatLit(Number.NEGATIVE_INFINITY, carrier)]
				],
				x
			)
			return caseOf(
				[
					[fast, binary("/", x, y)],
					[eq(y, zero), byZero]
				],
				exactQuotient(x, y, carrier)
			)
		}
	}
}

/**
 * A conversion into a float carrier rounded as IEEE 754 rounds (a registered cast whose Totality is ieee round): from
 * numeric or an exact integer by roundToFloat, from double precision to real natively where PostgreSQL's cast meets no
 * overflow or underflow (NaN, the infinities, zero and the normal range) and by the exact value rounded once otherwise;
 * a bigint exact integer converts natively, as a bigint never leaves either range.
 */
const ieeeCastForm = (arg: Expr, from: ScalarType, to: "float4" | "float8"): Expr => {
	const source = baseOf(from)
	const space = spaceOf(source)
	if (space === "int8") {
		return cast(arg, thresholds[to].type)
	}
	if (source.carrier === "float8") {
		const fast = or([
			special(arg, "float8"),
			eq(arg, floatLit(0, "float8")),
			moderate(arg, nativeRange.float4.rounding, "float8")
		])
		return caseOf(
			[[fast, cast(arg, types.real)]],
			roundedOnce(exactNumeric(arg, "float8"), "float4")
		)
	}
	return roundedOnce(space === "numeric" ? cast(arg, types.numeric) : arg, to)
}

/**
 * How an IEEE 754 node renders, an operation or a cast whose overload's Totality is ieee (T2): as PostgreSQL's own
 * overload where the node carries the proof that it computes the IEEE 754 value there (ir/proof.ts NativeProof), with
 * no guard and no binding; otherwise as its guarded form over its operands bound once (bindOperands), an operation's
 * fast and exact paths (guardedForm) or a rounding's (ieeeCastForm). Undefined for a node of any other overload. The
 * one choice every renderer of an IEEE 754 node makes: the conservative lowering's operations (ops.ts) and casts
 * (index.ts), and the compute suites' renderer.
 */
export const ieeeForm = (
	expr: ScalarExpr & { readonly kind: "op" | "cast" },
	args: ReadonlyArray<Expr>
):
	| { readonly kind: "native" }
	| { readonly kind: "guarded"; readonly sql: Expr | undefined }
	| undefined => {
	const totality = nativeOp(expr.kind === "op" ? expr.op : expr.cast)?.totality
	const carrier = baseOf(expr.type).carrier
	const [first, ...rest] = args
	const [source] = expr.args
	if (
		totality?.kind !== "ieee" ||
		(carrier !== "float4" && carrier !== "float8") ||
		first === undefined
	) {
		return undefined
	}
	if (expr.form === "native") {
		return { kind: "native" }
	}
	const op = totality.op
	return {
		kind: "guarded",
		sql: bindOperands([first, ...rest], (operands) =>
			op === "round"
				? ieeeCastForm(operands[0], source.type, carrier)
				: guardedForm(op, carrier, operands)
		)
	}
}
