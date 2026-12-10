import { allenMaskMax } from "#compiler/core/allen.ts"
import { orThrow } from "#compiler/core/canonical.ts"
import { type Column, constantColumn, type HeadConversion } from "#compiler/core/decoder.ts"
import { captureLoc, SourceLoc } from "#compiler/core/loc.ts"
import { builtMark, type Made } from "#compiler/core/phantom.ts"
import { isList } from "#compiler/core/record.ts"
import { type CompareOp, connectiveExpr, type LiteralDesc } from "#compiler/ir/desc.ts"
import type { OpenExpr, OpenHead } from "#compiler/ir/open.ts"
import {
	isRangeEndpointCarrier,
	type RangeCarrier,
	rangeCarrierOver,
	rangeOf,
	type ScalarType,
	typeLabel
} from "#compiler/ir/scalar.ts"
import { type AggregateName, aggregateOverload } from "#compiler/scalar/aggregate.ts"
import {
	booleanLiteralRefusal,
	computeCore,
	scalarTerm
} from "#compiler/scalar/compute/builders.ts"
import {
	type AvgSql,
	avgSql,
	type NumericSql,
	type PlainHost,
	plainColumns,
	type EndpointSql,
	type RangeSqlOver,
	rangeSqlFor,
	type SumSql,
	sumSql
} from "#compiler/scalar/compute/tables.ts"

import {
	type PredicateValue,
	predicateExpr,
	predicateValue,
	headOf,
	headOnlyOperand,
	heldPredicate,
	negatedPredicate,
	registerCarried,
	registerHead,
	registerUntyped,
	type ScalarTerm,
	type TermCarrier,
	type RecordedTerm,
	type Typing,
	termCarrier,
	termExpr,
	termOf,
	typed,
	untyped
} from "#compiler/scalar/compute/term.ts"
import { compatible, sameCarrier } from "#compiler/scalar/compute/types.ts"
import { literalDescFor } from "#compiler/scalar/literal.ts"
import { rangeColumn, rangeSql } from "#compiler/scalar/range.ts"
import { describeFieldOrThrow, rangeType, type SqlTag } from "#compiler/scalar/registry.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { describeFault } from "#compiler/scalar/values/fault.ts"
import type { RangeValue } from "#compiler/scalar/values/range.ts"
import { untypedLiteral } from "#compiler/schema/literal.ts"
import { builderRefusal, malformed } from "#compiler/schema/protocol.ts"
import type { HeadValue } from "#compiler/types/query/terms.ts"

/**
 * Head-only values: aggregates and producers. Their Description and result type live here, keyed by the value, and
 * each carries the column and SQL type of what it delivers.
 */
interface HeadDesc {
	readonly desc: OpenHead
	readonly typing: Typing
}

export const headValueOf = (value: unknown): HeadDesc | undefined => headOf(value)

/** An aggregate: its fold, N, as its author wrote it, and the carrier of its result. */
interface AggregateValue<out T, out S extends SqlTag, out N extends AggregateName = AggregateName>
	extends Made, TermCarrier<T, S> {
	readonly aggregate: N
}

/** A producer: its function F, and the carrier of the ranges it yields, its operand's. */
interface ProducerValue<
	out T,
	out S extends SqlTag,
	out F extends "intersection" | "difference" | "pack" | "range"
>
	extends Made, TermCarrier<T, S> {
	readonly produces: F
}

/** The untyped term: a rule's comparisons record it as written, its literal operands carried by host kind for the checker to type. */
export interface UntypedTerm extends Made {
	readonly expr: OpenExpr
}

export const untypedTerm = (expr: OpenExpr): UntypedTerm =>
	registerUntyped(Object.freeze({ ...builtMark, expr }), expr)

/**
 * A carried term: its carrier is known, but its type the checker reads from the term it meets. A JavaScript value in a
 * head is one, and so is a variable over a union's field whose arms disagree on its type.
 */
interface CarriedTerm<out T, out S extends SqlTag> extends UntypedTerm, TermCarrier<T, S> {}

const carriedTerm = <T, S extends SqlTag>(
	expr: OpenExpr,
	carrier: TermCarrier<T, S>
): CarriedTerm<T, S> => {
	const term: CarriedTerm<T, S> = Object.freeze({
		...builtMark,
		expr,
		column: carrier.column,
		sql: carrier.sql
	})
	return registerCarried(term, expr)
}

/**
 * The scalar vocabulary of a rule.
 *
 * Terms and predicates follow the term protocol of scalar/compute/term.ts: a term is a frozen value with an `expr`
 * member holding its expression (ir/open.ts OpenExpr), its type, when known, registered with it; a predicate has `predicate: true` and an
 * `expr`; a parameter is a term over `{ kind: "param", name, type }` of its descriptor's type. Every term and predicate made here is
 * registered by identity in that module's registry, which is what termExpr reads, so a copy of one is no term. A
 * variable or parent variable whose type the builder knows is a scalar term (the builders' scalarTerm), so the catalogue
 * arithmetic, casts and comparisons compose with it and type their literal operands by it; one whose type the builder
 * cannot know (a field of a query whose head holds a parameter, or of a query rebuilt from its Description) is an
 * untyped term with the same comparisons, recorded as written for the checker to type.
 *
 * The comparisons, `between` and `membership` delegate to Logic whenever the first operand's type is known and the other
 * operand is not an untyped term, so a JavaScript caller's mismatch that the TypeScript signatures forbid is refused at
 * construction, exactly as grizzle refuses it. A literal never stands first; a literal
 * opposite a term is a value of that term's base, checked for its host representation now and against
 * any domain or regex refinement by the checker (DomainLiteral). `r.not` is relational negation only;
 * a mask is an Allen mask over the thirteen basic relations, nonempty because the empty
 * mask can never hold. Aggregates and producers are head terms only.
 *
 * A term over a heading field: typed when the builder knows its type, carried by its carrier.
 */
export const fieldTerm = <T, S extends SqlTag>(
	expr: OpenExpr,
	typing: Typing,
	carrier: TermCarrier<T, S>
): ScalarTerm<T, S> | CarriedTerm<T, S> =>
	typing.kind === "typed" ? scalarTerm(expr, typing.type, carrier) : carriedTerm(expr, carrier)

export const isTerm = (value: unknown): boolean => termExpr(value) !== undefined

/** A head literal's SQL type, and that type's conversion of its output text, which its equality of host values follows. */
interface LiteralType {
	readonly sql: SqlTag
	readonly conversion: HeadConversion
}

/**
 * The SQL type a JavaScript value's kind gives it when it meets nothing, as the checker types it
 * (scalar/compute/literal.ts bareLiteralType): a string is text, a number an integer, a bigint a bigint, a Numeric a
 * numeric, a Money money and a boolean a boolean.
 */
const literalType = (value: HeadValue): LiteralType => {
	if (typeof value === "string") {
		return { sql: "text", conversion: { carrier: "text" } }
	}
	if (typeof value === "number") {
		return { sql: "int4", conversion: { carrier: "int4" } }
	}
	if (typeof value === "bigint") {
		return { sql: "int8", conversion: { carrier: "int8" } }
	}
	if (typeof value === "boolean") {
		return { sql: "bool", conversion: { carrier: "bool" } }
	}
	if (value instanceof Numeric) {
		return { sql: "numeric", conversion: { carrier: "numeric" } }
	}
	return { sql: "money", conversion: { carrier: "money" } }
}

/**
 * A JavaScript value in a head (schema/record.ts headRecord): a carried term over the value, a string, number, bigint,
 * boolean, Numeric or Money, whose column is the value itself, read by its SQL type's conversion and matched by that
 * type's equality (schema/record.ts), and whose type the checker reads from what it meets, as it types a parameter.
 */
export const literalTerm = <const X extends HeadValue>(
	value: X,
	label: string
): CarriedTerm<X, SqlTag> => {
	const { sql, conversion } = literalType(value)
	return carriedTerm(
		{ kind: "literal", value: untypedLiteral(value, label) },
		{ column: constantColumn(value, conversion), sql }
	)
}

/**
 * A scalar parameter, param(name, descriptor): a term over the parameter of the descriptor's type, carried by the
 * descriptor. The Description records it by name and descriptor, and it stands wherever a
 * term of that type stands, first included.
 */
export const paramTerm = <H, S extends SqlTag>(
	name: string,
	descriptor: TermCarrier<H, S>,
	label: string
): ScalarTerm<H, S> => {
	const described = describeFieldOrThrow(descriptor, SourceLoc(label, []))
	return scalarTerm({ kind: "param", name, type: described.desc }, described.scalar, {
		column: descriptor.column,
		sql: descriptor.sql
	})
}

const isUntypedTerm = (value: unknown): boolean => termOf(value)?.typing.kind === "untyped"

/** A literal against a term: of its type's base when the builder knows the type, by host kind alone otherwise. */
const literalAgainst = (anchor: Typing, value: unknown, label: string): LiteralDesc => {
	if (anchor.kind === "untyped") {
		return untypedLiteral(value, label)
	}
	const literal = literalDescFor(anchor.type, value)
	if (!literal.ok) {
		throw malformed(label, describeFault(literal.error))
	}
	return literal.value
}

/** The operand opposite a term: another term, a parameter among them, or a literal of the term's base. */
const operand = (value: unknown, anchor: Typing, label: string): OpenExpr => {
	const expr = termExpr(value)
	if (expr !== undefined) {
		return expr
	}
	if (predicateExpr(value) !== undefined) {
		throw malformed(label, "a scalar operand, not a predicate")
	}
	const head = headValueOf(value)
	if (head !== undefined) {
		throw malformed(label, headOnlyOperand("a scalar operand", head.desc))
	}
	return { kind: "literal", value: literalAgainst(anchor, value, label) }
}

/**
 * How a variable pairs with the field a binding binds it to: a match's of one identity (types.ts compatible), the rule
 * each later column it binds meets (check/checker.ts #compatibleBinding) and the identity a comparison's operands meet
 * by, so a match binds a domain to no field of its bare base, nor a base one to a field of the domain, exactly
 * where Logic.eq of the two is refused; a negation's of one base carrier (types.ts sameCarrier), as the checker
 * correlates it (#correlatedBinding): a negation tests the inclusion a containment states, a domain on either side
 * refining the values.
 */
export const matchPairing = compatible
export const negationPairing = sameCarrier

/**
 * A match's or negation's binding at a field typed `field`: an operand opposite it (operand). A variable the builder
 * typed binds only a field its type pairs with (`pairs`, matchPairing or negationPairing).
 */
export const fieldBinding = (
	value: unknown,
	field: Typing,
	label: string,
	pairs: (variable: ScalarType, field: ScalarType) => boolean
): OpenExpr => {
	const term = termOf(value)
	if (
		term?.expr.kind === "var" &&
		term.typing.kind === "typed" &&
		field.kind === "typed" &&
		!pairs(term.typing.type, field.type)
	) {
		throw malformed(
			label,
			`a variable bound to fields of its own type: the variable is ${typeLabel(term.typing.type)}, the field ${typeLabel(field.type)}`
		)
	}
	return operand(value, field, label)
}

/** A term that stands first, with what the builder knows of its type. */
const firstTerm = (value: unknown, label: string): RecordedTerm => {
	const term = termOf(value)
	if (term === undefined) {
		if (predicateExpr(value) !== undefined) {
			throw malformed(label, "a term first, not a predicate")
		}
		const head = headValueOf(value)
		if (head !== undefined) {
			throw malformed(label, headOnlyOperand("a term first", head.desc))
		}
		throw malformed(
			label,
			"a term first: a variable, a parent variable, a parameter or a scalar term; a literal never stands first"
		)
	}
	if (term.expr.kind === "literal" && term.expr.type === undefined) {
		throw malformed(label, "a term first: a literal takes its place opposite a term")
	}
	return term
}

/** Whether the scalar catalogue can type this call: a typed first operand and no untyped term among the others. */
const computable = (first: unknown, others: ReadonlyArray<unknown>): boolean =>
	termOf(first)?.typing.kind === "typed" &&
	!others.some((o) => isUntypedTerm(o) || headValueOf(o) !== undefined)

/** Refuses a comparison of a boolean term with a literal, as Logic's do (builders.ts booleanLiteralRefusal). */
const booleanOperands = (label: string, operands: ReadonlyArray<unknown>): void => {
	const refusal = booleanLiteralRefusal(operands)
	if (refusal !== undefined) {
		throw builderRefusal(label, refusal)
	}
}

export const compare =
	(op: CompareOp) =>
	(a: unknown, b: unknown): PredicateValue => {
		if (computable(a, [b])) {
			return computeCore[op](a, b)
		}
		booleanOperands(`Logic.${op}`, [b])
		const left = firstTerm(a, `Logic.${op}`)
		return predicateValue({
			kind: "compare",
			op,
			left: left.expr,
			right: operand(b, left.typing, `Logic.${op}`)
		})
	}

export const between = (a: unknown, low: unknown, high: unknown): PredicateValue => {
	if (computable(a, [low, high])) {
		return computeCore.between(a, low, high)
	}
	booleanOperands("Logic.between", [low, high])
	const x = firstTerm(a, "Logic.between")
	return predicateValue({
		kind: "between",
		arg: x.expr,
		low: operand(low, x.typing, "Logic.between low"),
		high: operand(high, x.typing, "Logic.between high")
	})
}

export const membership = (a: unknown, values: unknown): PredicateValue => {
	if (termOf(a)?.typing.kind === "typed") {
		return computeCore.in(a, values)
	}
	const x = firstTerm(a, "Logic.in")
	if (!isList(values)) {
		throw malformed("Logic.in", "a finite list of literals")
	}
	booleanOperands("Logic.in", values)
	const literals = values.map((v) => literalAgainst(x.typing, v, "Logic.in"))
	return predicateValue({ kind: "in", arg: x.expr, values: literals })
}

/**
 * A predicate, or a boolean term, which holds where its value is true (scalar/compute/term.ts heldPredicate, which
 * refuses a term its builder typed as no boolean); an untyped one the checker types as a predicate.
 */
export const predicateOperand = (value: unknown, label: string): OpenExpr => {
	const expr = heldPredicate(value)
	if (expr !== undefined) {
		return expr
	}
	throw malformed(
		label,
		"a predicate built from Logic's comparisons and connectives or r.not, or a boolean term"
	)
}

/** Logic.and and Logic.or, over one list of predicates, total: of none the constant true and false, of one that
 * predicate (connectiveExpr). */
const connective =
	(kind: "and" | "or") =>
	(ps: unknown): PredicateValue => {
		if (!isList(ps)) {
			throw malformed(`Logic.${kind}`, `one list of predicates: Logic.${kind}([p, q])`)
		}
		return predicateValue(
			connectiveExpr(
				kind,
				ps.map((p) => predicateOperand(p, `Logic.${kind}`))
			)
		)
	}

export const and = connective("and")
export const or = connective("or")

/**
 * Logic.not: what a predicate or a boolean term states negated (scalar/compute/term.ts negatedPredicate), a predicate's
 * NOT or a boolean's equality with false, over a term the builder typed or one it could not, for the checker to type.
 */
export const negation = (p: unknown): PredicateValue => {
	const expr = negatedPredicate(p)
	if (expr === undefined) {
		throw malformed(
			"Logic.not",
			"a predicate built from Logic's comparisons and connectives, or a boolean term"
		)
	}
	return predicateValue(expr)
}

const rangeTerm = (value: unknown, label: string): RecordedTerm => {
	const t = firstTerm(value, label)
	if (t.typing.kind === "typed" && rangeOf(t.typing.type) === undefined) {
		throw malformed(
			label,
			"a range term: range(int4), range(int8) or a range over a domain on them"
		)
	}
	return t
}

/** The range opposite a range term: a range term of the same range type, a range parameter among them. */
const rangeOperand = (value: unknown, anchor: Typing, label: string): OpenExpr => {
	const other = termOf(value)
	if (other === undefined) {
		throw malformed(label, "a range term or a range parameter, param(name, range(...))")
	}
	if (other.typing.kind === "typed") {
		if (rangeOf(other.typing.type) === undefined) {
			throw malformed(label, "a range term")
		}
		if (anchor.kind === "typed" && !compatible(other.typing.type, anchor.type)) {
			throw malformed(
				label,
				"two ranges over one endpoint type: a day range and a cents range never meet"
			)
		}
	}
	return other.expr
}

export const allen = (left: unknown, mask: unknown, right: unknown): PredicateValue => {
	const l = rangeTerm(left, "r.allen")
	if (typeof mask !== "number" || !Number.isInteger(mask) || mask < 1 || mask > allenMaskMax) {
		throw malformed(
			"r.allen",
			`an Allen mask: a nonempty union of ALLEN's thirteen basic relations, an integer in 1..${allenMaskMax}; the empty mask never holds`
		)
	}
	return predicateValue({
		kind: "allen",
		left: l.expr,
		mask,
		right: rangeOperand(right, l.typing, "r.allen")
	})
}

/** A point in a range term or a range parameter of the point's endpoint type. */
export const pointIn = (point: unknown, range: unknown): PredicateValue => {
	const p = firstTerm(point, "r.pointIn")
	const s = termOf(range)
	if (s === undefined) {
		throw malformed("r.pointIn", "a range term or a range parameter, param(name, range(...))")
	}
	if (s.typing.kind === "typed") {
		const info = rangeOf(s.typing.type)
		if (info === undefined) {
			throw malformed("r.pointIn", "a range term")
		}
		if (p.typing.kind === "typed" && !compatible(p.typing.type, info.range.endpoint)) {
			throw malformed("r.pointIn", "a point of the range's endpoint type")
		}
	}
	return predicateValue({ kind: "pointIn", point: p.expr, range: s.expr })
}

/**
 * A term operand that carries its column: a field of a query rebuilt from its Description alone carries none, so no
 * aggregate or producer, which deliver their operand's or its result's column, takes one.
 */
const carried = (value: unknown, label: string): TermCarrier => {
	const carrier = termCarrier(value)
	if (carrier === undefined) {
		throw malformed(
			label,
			"a term whose column the builder knows: a field of a query rebuilt from its Description alone has none"
		)
	}
	return carrier
}

/** Producers: head terms yielding zero or more ranges per binding, of their left operand's range type. */
const producer = <T, S extends SqlTag, F extends "intersection" | "difference">(
	fn: F,
	left: TermCarrier<T, S>,
	right: unknown
): ProducerValue<T, S, F> => {
	const l = rangeTerm(left, `r.${fn}`)
	carried(left, `r.${fn}`)
	const r = rangeOperand(right, l.typing, `r.${fn}`)
	return registerHead(
		Object.freeze({ ...builtMark, produces: fn, column: left.column, sql: left.sql }),
		{ kind: "producer", fn, args: [l.expr, r] },
		l.typing
	)
}

export const intersection = <T, S extends SqlTag>(
	left: TermCarrier<T, S>,
	right: unknown
): ProducerValue<T, S, "intersection"> => producer("intersection", left, right)

export const difference = <T, S extends SqlTag>(
	left: TermCarrier<T, S>,
	right: unknown
): ProducerValue<T, S, "difference"> => producer("difference", left, right)

export const pack = <T, S extends SqlTag>(
	ranges: TermCarrier<T, S>
): ProducerValue<T, S, "pack"> => {
	const s = rangeTerm(ranges, "r.pack")
	carried(ranges, "r.pack")
	return registerHead(
		Object.freeze({ ...builtMark, produces: "pack", column: ranges.column, sql: ranges.sql }),
		{ kind: "producer", fn: "pack", args: [s.expr] },
		s.typing
	)
}

/**
 * The range a start term's type is the endpoint of, admitted by the one door of range endpoints (scalar/registry.ts
 * rangeType), and its carrier; a start the builder carries untyped is typed by the checker, its range's carrier the one
 * over its column's endpoint carrier (ir/scalar.ts rangeCarrierOver).
 */
const rangeTyping = <A>(
	start: RecordedTerm,
	column: Column<A>
): { readonly typing: Typing; readonly carrier: RangeCarrier } => {
	if (start.typing.kind === "typed") {
		const ranged = orThrow(rangeType(start.typing.type, undefined, captureLoc("r.range", [])))
		return { typing: typed(ranged), carrier: ranged.carrier }
	}
	if (column.kind !== "convert" || !isRangeEndpointCarrier(column.conversion.carrier)) {
		throw malformed(
			"r.range",
			"a start of a range endpoint's type, int4, int8, date or a domain over one"
		)
	}
	return { typing: untyped, carrier: rangeCarrierOver[column.conversion.carrier] }
}

/**
 * r.range(start, end): the range from a start to an end, zero or one fact per binding (lower/conservative/producers/ends.ts),
 * its ranges over the start's type, delivered by the start's column read as a range's endpoints (scalar/range.ts
 * rangeColumn). The start is a term of a range endpoint's type, integer, bigint, date or a domain over one, an instant
 * never; the end a term of its type, a typed constant among them (Type.literal), which the checker meets with it.
 */
export const rangeFromEnds = <T, S extends EndpointSql>(
	start: TermCarrier<T, S>,
	end: unknown
): ProducerValue<RangeValue<T>, RangeSqlOver[S], "range"> => {
	const s = firstTerm(start, "r.range")
	carried(start, "r.range")
	const e = termExpr(end)
	if (e === undefined) {
		throw malformed(
			"r.range",
			"an end term of the start's type: a variable, a parameter, a scalar term or a typed constant, Type.literal(E, x)"
		)
	}
	const { typing, carrier } = rangeTyping(s, start.column)
	return registerHead(
		Object.freeze({
			...builtMark,
			produces: "range",
			column: rangeColumn<T>(carrier),
			sql: rangeSql(carrier, () => rangeSqlFor(start.sql))
		}),
		{ kind: "producer", fn: "range", args: [s.expr, e] },
		typing
	)
}

/**
 * Aggregates: PostgreSQL's own result type over a typed argument, refused where PostgreSQL defines no such aggregate,
 * as the scalar builders refuse an undefined operation. Its Description, and its result type when the argument's is
 * known.
 */
const aggregateHead = (fn: AggregateName, arg: unknown): HeadDesc => {
	const label = `r.${fn}`
	if (fn === "count") {
		const overload = orThrow(aggregateOverload({ name: "count" }, captureLoc(label, [])))
		return { desc: { kind: "aggregate", fn: "count" }, typing: typed(overload.result) }
	}
	const x = firstTerm(arg, label)
	carried(arg, label)
	if (x.typing.kind === "untyped") {
		return { desc: { kind: "aggregate", fn, arg: x.expr }, typing: untyped }
	}
	const overload = orThrow(
		aggregateOverload({ name: fn, arg: x.typing.type }, captureLoc(label, []))
	)
	return { desc: { kind: "aggregate", fn, arg: x.expr }, typing: typed(overload.result) }
}

const aggregateValue = <T, S extends SqlTag, N extends AggregateName>(
	fn: N,
	head: HeadDesc,
	carrier: TermCarrier<T, S>
): AggregateValue<T, S, N> =>
	registerHead(
		Object.freeze({ ...builtMark, aggregate: fn, column: carrier.column, sql: carrier.sql }),
		head.desc,
		head.typing
	)

/**
 * count is bigint; sum and mean take their result type's plain column off the SUM and AVG tables keyed by their
 * argument's SQL type (scalar/compute/tables.ts); min and max deliver their argument's column, domain included.
 */
export const count = (extra: ReadonlyArray<unknown>): AggregateValue<bigint, "int8", "count"> => {
	if (extra.length > 0) {
		throw malformed(
			"r.count",
			"r.count() takes no argument: it counts the facts the rule matches, each by its key"
		)
	}
	return aggregateValue("count", aggregateHead("count", undefined), {
		column: plainColumns.int8,
		sql: "int8"
	})
}

export const sum = <S extends NumericSql>(
	term: OfSql<S>
): AggregateValue<PlainHost[SumSql[S]], SumSql[S], "sum"> => {
	const head = aggregateHead("sum", term)
	const sql = sumSql[term.sql]
	return aggregateValue("sum", head, { column: plainColumns[sql], sql })
}

export const mean = <S extends keyof AvgSql>(
	term: OfSql<S>
): AggregateValue<PlainHost[AvgSql[S]], AvgSql[S], "mean"> => {
	const head = aggregateHead("mean", term)
	const sql = avgSql[term.sql]
	return aggregateValue("mean", head, { column: plainColumns[sql], sql })
}

export const min = <T, S extends SqlTag>(term: TermCarrier<T, S>): AggregateValue<T, S, "min"> =>
	aggregateValue("min", aggregateHead("min", term), term)

export const max = <T, S extends SqlTag>(term: TermCarrier<T, S>): AggregateValue<T, S, "max"> =>
	aggregateValue("max", aggregateHead("max", term), term)

/** What an aggregate reads of a typed argument: its SQL type. */
interface OfSql<S extends SqlTag> {
	readonly sql: S
}

/**
 * A head term, as find holds its head (schema/record.ts headRecord): a term (a parameter, a typed constant, or the
 * head literal of a JavaScript value, typically a discriminant, among them), an aggregate or a producer. A predicate
 * is not a head term: Logic.cond(p, flag, false) states a computed boolean.
 */
export const headTerm = (value: unknown, label: string): HeadDesc => {
	const head = headValueOf(value)
	if (head !== undefined) {
		return head
	}
	const term = termOf(value)
	if (term !== undefined) {
		return { desc: term.expr, typing: term.typing }
	}
	if (predicateExpr(value) !== undefined) {
		throw malformed(
			label,
			"a head term, not a predicate: Logic.cond(p, flag, false) is a computed boolean"
		)
	}
	throw malformed(
		label,
		"a head term: a term, an aggregate, a producer or a JavaScript value; a roster's member is X.handle(m), any other typed constant Type.literal(F, x)"
	)
}
