import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { isMatchFlags } from "@bjornpagen/grizzle-text/regex/parse"
import { replaceMap } from "@bjornpagen/grizzle-text/text"
import { nominal } from "#compiler/core/brand.ts"
import { orThrow } from "#compiler/core/canonical.ts"
import type { BuilderFault, TermFault } from "#compiler/core/causes.ts"
import {
	bitsColumn,
	bytesColumn,
	type Column,
	codeColumn,
	hostColumn
} from "#compiler/core/decoder.ts"
import {
	CompileError,
	malformedBy,
	malformedDescription,
	prose,
	resourceBound,
	ruleRefused
} from "#compiler/core/errors.ts"
import { hostRead } from "#compiler/core/host.ts"
import type { HeldName } from "#compiler/core/identity.ts"
import { captureLoc, childLoc, SourceLoc } from "#compiler/core/loc.ts"
import { builtMark, type Made } from "#compiler/core/phantom.ts"
import { hasProperties, isList } from "#compiler/core/record.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import {
	booleanField,
	type CompareOp,
	type ComputeFn,
	connectiveExpr,
	decodeDesc,
	type ExprDesc,
	type FieldDesc,
	guardedExpr,
	type LiteralDesc,
	type NetFn,
	type Refs,
	type ScaledComputeFn,
	type Spelled
} from "#compiler/ir/desc.ts"
import type { LiteralExpr, OpenExpr } from "#compiler/ir/open.ts"
import { pastRawSpace } from "#compiler/ir/pattern-space.ts"
import type { PatternValue } from "#compiler/ir/pattern.ts"
import { decodeScalarType } from "#compiler/ir/scalar-shape.ts"
import {
	type ScalarType,
	type TextBytes,
	baseOf,
	rosterOf,
	typeLabel,
	isRangeCarrier,
	unboundedBytes,
	wildcardText
} from "#compiler/ir/scalar.ts"
import {
	isTextSearchWeight,
	type TextQueryParser,
	type TextSearchConfiguration
} from "#compiler/ir/search.ts"
import { type ClosedIdParts, closedIdField } from "#compiler/scalar/closed-id.ts"

import {
	arithmeticSql,
	divisorSql,
	type FloatSql,
	type IntegralSql,
	type NumericSql,
	type PlainHost,
	type PlainSql,
	type PowerSql,
	plainColumns,
	type QuotientSql,
	quotientSql,
	type RangeEndpointSql,
	rangeEndpointSql,
	type RangeSql,
	rangeWidthSql,
	remainderSql,
	type SignedSql
} from "#compiler/scalar/compute/tables.ts"

import { printSource } from "@bjornpagen/grizzle-text/regex/print"
import { xsdPattern } from "@bjornpagen/grizzle-text/regex/xsd"
import { irLiteral } from "#compiler/scalar/compute/literal.ts"
import type { TextSearchRead } from "#compiler/scalar/compute/registry.ts"
import { type CatalogueName, spelling } from "#compiler/scalar/compute/spelling.ts"
import {
	booleanHolds,
	type GuardTest,
	type GuardValue,
	guarded,
	guardOf,
	headOf,
	headOnlyOf,
	type PredicateValue,
	predicateExpr,
	predicateValue,
	registerGuard,
	registerTerm,
	type ScalarTerm,
	type TermCarrier,
	termHolds,
	termOf,
	typedTermOf
} from "#compiler/scalar/compute/term.ts"
import {
	adoptedType,
	type ConstantGuard,
	constantGuardNames,
	constantGuardTests,
	noClosedRelations,
	noParams,
	patternFault,
	withinGuards,
	typeOf,
	type TypingEnv,
	typePredicate
} from "#compiler/scalar/compute/typing.ts"
import { admitMintKey } from "#compiler/scalar/domain.ts"
import { literalDescFor } from "#compiler/scalar/literal.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { admitMatch, matchRefusalAt } from "#compiler/scalar/regex/admit.ts"
import {
	isPatternParam,
	Pattern,
	type PatternParam,
	patternParamOf,
	patternParamTyping
} from "#compiler/scalar/regex/pattern.ts"
import {
	carrierSql,
	type Described,
	describeField,
	isBranded,
	type SqlTag
} from "#compiler/scalar/registry.ts"
import type { TextQueryValue as TextQuery } from "#compiler/scalar/search.ts"
import { describeFault } from "#compiler/scalar/values/fault.ts"
import type { RangeValue } from "#compiler/scalar/values/range.ts"

/** A builder's call refused at `loc` as malformed, by its facts (BuilderFault). */
const malformed = (loc: SourceLoc, fault: BuilderFault): never => {
	throw malformedBy(loc, { kind: "builder", fault })
}

/** A builder's term refused at `loc` as malformed, by the facts its typing names (TermFault). */
const malformedTerm = (loc: SourceLoc, fault: TermFault): never => {
	throw malformedBy(loc, { kind: "term", fault })
}

/**
 * What a field descriptor carries for the compiler beside its public members (scalar/registry.ts): its Description and
 * its ScalarType, decoded here into owned copies, and its carrier, its column and SQL type.
 */
interface DescribedField {
	readonly desc: FieldDesc
	readonly scalar: ScalarType
	readonly carrier: TermCarrier
}

/** A descriptor's SQL type, admitted: one of carrierSql's names. */
const sqlTags: ReadonlySet<string> = new Set<string>(Object.values(carrierSql))
const isSqlTag = (value: unknown): value is SqlTag =>
	typeof value === "string" && sqlTags.has(value)

/** A column's conversion as data (core/decoder.ts CellConversion): a carrier's name, a vector's with its dimensions. */
const isConversionLike = (value: unknown): boolean =>
	hasProperties(value) &&
	typeof value["carrier"] === "string" &&
	(value["carrier"] !== "vector" || Number.isSafeInteger(value["dimensions"]))

/**
 * A column a descriptor carries (core/decoder.ts Column), admitted by its kind and its members' kinds: a conversion's,
 * a closed id's over a roster with its handles, a set's over a roster, a text's, a bytes', or a constant's values with
 * their conversion.
 */
const isColumnLike = (value: unknown): value is TermCarrier["column"] => {
	if (!hasProperties(value)) {
		return false
	}
	switch (value["kind"]) {
		case "convert":
			return isConversionLike(value["conversion"])
		case "code":
			return (
				typeof value["roster"] === "string" &&
				isList(value["handles"]) &&
				value["handles"].length > 0
			)
		case "bits":
			return typeof value["roster"] === "string"
		case "text":
		case "bytes":
			return true
		case "constant":
			return (
				isList(value["values"]) &&
				value["values"].length > 0 &&
				isConversionLike(value["conversion"])
			)
		default:
			return false
	}
}

/**
 * What describedField reads of a caller's value: a descriptor the registry resolves, the members of one read
 * structurally, or neither.
 */
type FieldReading =
	| { readonly kind: "registry" }
	| {
			readonly kind: "structural"
			readonly desc: object
			readonly scalar: object
			readonly sql: SqlTag
			readonly column: TermCarrier["column"]
	  }
	| { readonly kind: "none" }

const readField = (value: unknown): FieldReading => {
	if (
		isBranded(value) ||
		(hasProperties(value) && value["sql"] === "text" && hasProperties(value["patterns"]))
	) {
		return { kind: "registry" }
	}
	if (!hasProperties(value)) {
		return { kind: "none" }
	}
	const { desc, scalar, sql, column } = value
	if (!hasProperties(desc) || !hasProperties(scalar) || !isSqlTag(sql) || !isColumnLike(column)) {
		return { kind: "none" }
	}
	return { kind: "structural", desc, scalar, sql, column }
}

/**
 * A descriptor the field registry defined, or a str.regex text descriptor (read from its public pattern), is resolved
 * by the registry itself (describeField), so every descriptor family the public API builds is accepted here, and a
 * copy of one (a branded value no builder registered) is refused there; any other value is read structurally and
 * decoded strictly. Reading the caller's value can run its code (the brand test runs a proxy's `has` trap, a member
 * read its `get` trap or a getter), so it is read once through hostRead, and a value whose reading throws is refused,
 * never escaping as a defect.
 */
const describedField = (value: unknown, loc: SourceLoc): DescribedField => {
	const reading = orThrow(
		hostRead(
			() => malformedBy(loc, { kind: "builder", fault: { kind: "unreadableDescriptor" } }),
			() => Result.ok(readField(value))
		)
	)
	const read = reading
	switch (read.kind) {
		case "registry": {
			const described = orThrow(describeField(value, loc))
			return {
				desc: described.desc,
				scalar: described.scalar,
				carrier: { column: described.column, sql: described.sql }
			}
		}
		case "structural": {
			const desc = orThrow(decodeDesc("field", read.desc))
			const scalar = orThrow(decodeScalarType(read.scalar))
			return {
				desc: desc,
				scalar: scalar,
				carrier: { column: read.column, sql: read.sql }
			}
		}
		case "none":
			return malformed(loc, { kind: "fieldDescriptor" })
	}
}

declare const checkedBrand: unique symbol

/**
 * A checked scalar expression: what it records, and the type the overload resolution gave it. Minted only by Call's
 * constructors, one per level of what a builder returns (finish, finishCarried, finishPlain), each after the typing
 * (typing.ts typeOf) typed the call, so no builder states a type it did not check.
 */
type Checked = {
	readonly expr: OpenExpr
	readonly type: ScalarType
	readonly [checkedBrand]: true
}

const mintChecked = nominal<{ readonly expr: OpenExpr; readonly type: ScalarType }, Checked>()

/** A checked scalar expression whose value is the value of its first term, with that term's carrier. */
interface CarriedChecked extends Checked {
	readonly carrier: TermCarrier
}

/**
 * A checked scalar expression whose value is a plain value (tables.ts PlainHost), with the plain SQL type of its base's
 * carrier.
 */
interface PlainChecked extends Checked {
	readonly sql: PlainSql
}

/**
 * One builder call: its operands, recorded twice, as the real expression and as a placeholder whose leaves name the
 * operands' known types, so the call can be typed before the leaves mean anything.
 */
class Call {
	readonly loc: SourceLoc
	readonly types: Array<ScalarType> = []
	/** The field descriptors the call met, with their types; a connective's unit is typed by booleanField. */
	readonly fields = new Map<FieldDesc, ScalarType>([[booleanField, plainType("bool")]])

	constructor(label: string) {
		this.loc = captureLoc(label, [])
	}

	placeholder(type: ScalarType): ExprDesc {
		this.types.push(type)
		return { kind: "var", var: `#${this.types.length - 1}` }
	}

	/** A term, which stands first, a parameter among them: never a literal, which takes the type of the term it meets. */
	term(
		value: unknown,
		what: string
	): {
		readonly real: OpenExpr
		readonly ph: ExprDesc
		readonly type: ScalarType
		readonly carrier: TermCarrier
	} {
		const term = typedTermOf(value)
		if (term === undefined) {
			if (predicateExpr(value) !== undefined) {
				return malformed(this.loc, { kind: "termAs", what, how: { kind: "predicate" } })
			}
			const head = headOf(value)
			if (head !== undefined) {
				return malformed(this.loc, {
					kind: "termAs",
					what,
					how: { kind: "headOnly", head: headOnlyOf(head.desc) }
				})
			}
			return malformed(this.loc, { kind: "termAs", what, how: { kind: "leadingLiteral" } })
		}
		return {
			real: term.expr,
			ph: this.placeholder(term.type),
			type: term.type,
			carrier: term.carrier
		}
	}

	/**
	 * A predicate, or a boolean term, a parameter among them, which is a predicate here: what it states where it
	 * `holds`, or its negation where it `fails`, a boolean term's the Description of its equality with true or with
	 * false (term.ts booleanHolds).
	 */
	predicate(
		value: unknown,
		what: string,
		polarity: "holds" | "fails"
	): { readonly real: OpenExpr; readonly ph: ExprDesc } {
		const negated = polarity === "fails"
		const expr = predicateExpr(value)
		if (expr !== undefined) {
			const ph = this.placeholder(plainType("bool"))
			return negated
				? { real: { kind: "not", arg: expr }, ph: { kind: "not", arg: ph } }
				: { real: expr, ph }
		}
		const term = termOf(value)
		if (term?.typing.kind === "typed") {
			if (baseOf(term.typing.type).carrier !== "bool") {
				return malformed(this.loc, {
					kind: "predicateAs",
					what,
					given: { kind: "typed", type: typeLabel(term.typing.type) }
				})
			}
			return {
				real: termHolds(term.expr, !negated),
				ph: booleanHolds(this.placeholder(term.typing.type), !negated)
			}
		}
		return malformed(this.loc, { kind: "predicateAs", what, given: { kind: "untyped" } })
	}

	/**
	 * A literal operand opposite a term of `anchor`, checked here at the type the lowering gives it (adoptedType, as an
	 * operand, the more permissive role), since its placeholder, not the literal, is what the builder's lowering meets:
	 * a value no role admits is refused when the term is built. A domain's predicate and a regex stay compilation's.
	 */
	literal(value: unknown, anchor: ScalarType): LiteralDesc {
		const literal = literalDescFor(anchor, value)
		if (!literal.ok) {
			throw malformedDescription(this.loc, describeFault(literal.error))
		}
		const carried = irLiteral(literal.value, adoptedType(anchor, "operand"))
		if (!carried.ok) {
			throw malformedDescription(this.loc, carried.error)
		}
		return literal.value
	}

	/**
	 * An operand opposite a term of `anchor`: a term, a parameter among them, or, where `literals` admits one, a literal
	 * of anchor's base. A literal takes the type of the term it meets, so its placeholder is a value of `anchor`, and no
	 * operand is typed on its own: a conditional, least and greatest are their first operand's type.
	 */
	operand(
		value: unknown,
		anchor: ScalarType,
		literals: "literal" | "term"
	): {
		readonly real: OpenExpr
		readonly ph: ExprDesc
	} {
		const term = termOf(value)
		if (term?.typing.kind === "typed") {
			return { real: term.expr, ph: this.placeholder(term.typing.type) }
		}
		if (predicateExpr(value) !== undefined) {
			return malformed(this.loc, { kind: "scalarOperand" })
		}
		if (literals === "term") {
			return malformed(this.loc, { kind: "literalOperand" })
		}
		const literal: LiteralExpr = {
			kind: "literal",
			value: this.literal(value, anchor)
		}
		return { real: literal, ph: this.placeholder(anchor) }
	}

	/**
	 * A Text.matches pattern opposite a text term of `anchor`: its pattern value as a literal, which a match alone
	 * reads, so its placeholder is a text of anchor's.
	 */
	pattern(
		value: PatternValue,
		anchor: ScalarType
	): { readonly real: OpenExpr; readonly ph: ExprDesc } {
		const literal: LiteralExpr = { kind: "literal", value }
		return { real: literal, ph: this.placeholder(anchor) }
	}

	/**
	 * A Text.matches pattern a call states opposite a text term of `anchor`: the parameter's reference, typed by its flags
	 * (ir/desc.ts PatternTyping), which a match alone reads, so its placeholder is a text of anchor's, as a Pattern's is.
	 */
	patternParam(
		value: PatternParam,
		anchor: ScalarType
	): { readonly real: OpenExpr; readonly ph: ExprDesc } {
		return {
			real: { kind: "param", name: value.name, type: patternParamTyping(value) },
			ph: this.placeholder(anchor)
		}
	}

	field(value: unknown, what: string): DescribedField {
		const field = describedField(value, childLoc(this.loc, what))
		this.fields.set(field.desc, field.scalar)
		return field
	}

	/**
	 * The call's typing environment: its placeholders' types, the descriptors it met, no parameter and no closed read,
	 * and no text analysis, since a builder types its term before it knows where the term stands (typing.ts
	 * TextAnalysis).
	 */
	env(): TypingEnv<Spelled> {
		return {
			loc: this.loc,
			closed: noClosedRelations("builder"),
			functions: {
				kind: "none",
				why: "builder"
			},
			leaf: (desc) => {
				const index =
					desc.kind === "var" && desc.var.startsWith("#") ? Number(desc.var.slice(1)) : undefined
				const type = index === undefined ? undefined : this.types[index]
				if (type === undefined) {
					return Result.err(
						malformedBy(this.loc, { kind: "builder", fault: { kind: "unknownOperand" } })
					)
				}
				return Result.ok({ kind: "value", args: [], type, nonNull: "storage" })
			},
			params: noParams,
			fieldType: (desc) => {
				const type = this.fields.get(desc)
				return type === undefined
					? Result.err(
							malformedBy(this.loc, { kind: "builder", fault: { kind: "undescribedField" } })
						)
					: Result.ok(type)
			},
			held: [],
			analysis: { kind: "unanalyzed" }
		}
	}

	/** The call checked: `real` typed by the typing of its placeholder `ph`. */
	finish(real: OpenExpr, ph: ExprDesc): Checked {
		const typed = orThrow(typeOf(ph, this.env()))
		return mintChecked({ expr: real, type: typed.root.nominal })
	}

	/** finish of an expression whose value is its first term's, delivered through that term's carrier. */
	finishCarried(real: OpenExpr, ph: ExprDesc, carrier: TermCarrier): CarriedChecked {
		return { ...this.finish(real, ph), carrier }
	}

	/**
	 * finish of an expression whose value is plain: a closed id's, a set's, a range's, a vector's, a search document's,
	 * bytes' and a variant's values are no plain value.
	 */
	finishPlain(real: OpenExpr, ph: ExprDesc): PlainChecked {
		const checked = this.finish(real, ph)
		const carrier = baseOf(checked.type).carrier
		if (
			carrier === "code" ||
			carrier === "bits" ||
			isRangeCarrier(carrier) ||
			carrier === "vector" ||
			carrier === "tsvector" ||
			carrier === "bytes" ||
			carrier === "variant"
		) {
			return malformed(this.loc, { kind: "plainValue", type: typeLabel(checked.type) })
		}
		return { ...checked, sql: carrierSql[carrier] }
	}

	finishPredicate(real: OpenExpr, ph: ExprDesc): PredicateValue {
		orThrow(typePredicate(ph, this.env()))
		return predicateValue(real)
	}
}

/**
 * The refusal of a comparison any of whose literal operands is a JavaScript boolean: the term it would meet is boolean,
 * which is a predicate itself, and `Logic.not` of it its negation (term.ts booleanHolds), the one spelling of each; a
 * comparison of two boolean terms stays one. Every builder of a comparison, Logic's, a rule's and a row check's,
 * refuses by it.
 */
export const booleanLiteralRefusal = (operands: ReadonlyArray<unknown>): Refused | undefined =>
	operands.some((o) => typeof o === "boolean")
		? "a boolean term is a predicate itself: write the term where it holds and Logic.not of it where it fails, never its comparison with a literal"
		: undefined

const booleanLiteral = (loc: SourceLoc, operands: ReadonlyArray<unknown>): void => {
	const refusal = booleanLiteralRefusal(operands)
	if (refusal !== undefined) {
		throw ruleRefused(loc, refusal)
	}
}

const comparison =
	(op: CompareOp) =>
	(a: unknown, b: unknown): PredicateValue => {
		const call = new Call(spelling[op])
		const left = call.term(a, `${op}'s first operand`)
		booleanLiteral(call.loc, [b])
		const right = call.operand(b, left.type, "literal")
		return call.finishPredicate(
			{ kind: "compare", op, left: left.real, right: right.real },
			{ kind: "compare", op, left: left.ph, right: right.ph }
		)
	}

const between = (a: unknown, low: unknown, high: unknown): PredicateValue => {
	const call = new Call(spelling.between)
	const x = call.term(a, "between's operand")
	booleanLiteral(call.loc, [low, high])
	const lo = call.operand(low, x.type, "literal")
	const hi = call.operand(high, x.type, "literal")
	return call.finishPredicate(
		{ kind: "between", arg: x.real, low: lo.real, high: hi.real },
		{ kind: "between", arg: x.ph, low: lo.ph, high: hi.ph }
	)
}

const inList = (a: unknown, values: unknown): PredicateValue => {
	const call = new Call(spelling.in)
	const x = call.term(a, "in's operand")
	if (!isList(values)) {
		return malformed(call.loc, { kind: "literalList" })
	}
	booleanLiteral(call.loc, values)
	const list: ReadonlyArray<unknown> = values
	const literals: ReadonlyArray<LiteralDesc> = list.map((v) => call.literal(v, x.type))
	return call.finishPredicate(
		{ kind: "in", arg: x.real, values: literals },
		{ kind: "in", arg: x.ph, values: literals }
	)
}

/** A scalar term over `expr` whose literal operands adopt `t`, carried by `carrier`: its column delivers T and S is its SQL type. */
export const scalarTerm = <T, S extends SqlTag>(
	expr: OpenExpr,
	t: ScalarType,
	carrier: TermCarrier<T, S>
): ScalarTerm<T, S> => {
	const term: ScalarTerm<T, S> = Object.freeze({
		...builtMark,
		expr,
		column: carrier.column,
		sql: carrier.sql
	})
	return registerTerm(term, expr, t)
}

/**
 * A scalar function's call over a first term and further operands, literal or term only: what it records, its
 * placeholder form, which its builder finishes, and the first term's carrier.
 */
const computeCall = (
	fn: Exclude<ComputeFn & CatalogueName, ScaledComputeFn>,
	literals: "literal" | "term",
	args: ReadonlyArray<unknown>
): {
	readonly call: Call
	readonly real: OpenExpr
	readonly ph: ExprDesc
	readonly carrier: TermCarrier
} => {
	const call = new Call(spelling[fn])
	const [first, ...rest] = args
	const a = call.term(first, `${fn}'s first operand`)
	const others = rest.map((v) => call.operand(v, a.type, literals))
	const real: OpenExpr = { kind: "compute", fn, args: [a.real, ...others.map((o) => o.real)] }
	const ph: ExprDesc = { kind: "compute", fn, args: [a.ph, ...others.map((o) => o.ph)] }
	return { call, real, ph, carrier: a.carrier }
}

const unary =
	(fn: Exclude<ComputeFn & CatalogueName, ScaledComputeFn>) =>
	(a: unknown, extra: ReadonlyArray<unknown>): PlainChecked => {
		const call = new Call(spelling[fn])
		if (extra.length > 0) {
			return malformed(call.loc, { kind: "operands", count: "one", fn })
		}
		const x = call.term(a, `${fn}'s operand`)
		return call.finishPlain(
			{ kind: "compute", fn, args: [x.real] },
			{ kind: "compute", fn, args: [x.ph] }
		)
	}

/** One operand's operation whose value is bytes, no plain value (Bytes.fromBase64): its checked expression alone. */
const bytesUnary =
	(fn: "fromBase64") =>
	(a: unknown, extra: ReadonlyArray<unknown>): Checked => {
		const call = new Call(spelling[fn])
		if (extra.length > 0) {
			return malformed(call.loc, { kind: "operands", count: "one", fn })
		}
		const x = call.term(a, `${fn}'s operand`)
		return call.finish(
			{ kind: "compute", fn, args: [x.real] },
			{ kind: "compute", fn, args: [x.ph] }
		)
	}

const binary =
	(fn: Exclude<ComputeFn & CatalogueName, ScaledComputeFn>, literals: "literal" | "term") =>
	(a: unknown, b: unknown, ...extra: ReadonlyArray<unknown>): PlainChecked => {
		if (extra.length > 0) {
			return malformed(captureLoc(spelling[fn], []), { kind: "operands", count: "two", fn })
		}
		const { call, real, ph } = computeCall(fn, literals, [a, b])
		return call.finishPlain(real, ph)
	}

const ternary =
	(fn: Exclude<ComputeFn & CatalogueName, ScaledComputeFn>, literals: "literal" | "term") =>
	(a: unknown, b: unknown, c: unknown, ...extra: ReadonlyArray<unknown>): PlainChecked => {
		if (extra.length > 0) {
			return malformed(captureLoc(spelling[fn], []), { kind: "operands", count: "three", fn })
		}
		const { call, real, ph } = computeCall(fn, literals, [a, b, c])
		return call.finishPlain(real, ph)
	}

/** round and trunc at a scale, a JavaScript integer: the fractional digits kept, negative left of the point. */
const scaled =
	(fn: ScaledComputeFn) =>
	(a: unknown, scale: unknown, extra: ReadonlyArray<unknown>): PlainChecked => {
		const call = new Call(spelling[fn])
		const x = call.term(a, `${fn}'s operand`)
		if (extra.length > 0) {
			return malformed(call.loc, { kind: "scale", fn })
		}
		if (typeof scale !== "number" || !Number.isSafeInteger(scale)) {
			return malformed(call.loc, { kind: "integerScale", fn })
		}
		return call.finishPlain(
			{ kind: "compute", fn, args: [x.real], scale },
			{ kind: "compute", fn, args: [x.ph], scale }
		)
	}

const variadic =
	(fn: "least" | "greatest") =>
	(xs: ReadonlyArray<unknown>): CarriedChecked => {
		if (xs.length === 0) {
			return malformed(captureLoc(spelling[fn], []), { kind: "terms", fn })
		}
		const { call, real, ph, carrier } = computeCall(fn, "term", xs)
		return call.finishCarried(real, ph, carrier)
	}

/**
 * A set's union, intersection or difference with another set over its roster: the first operand's value, so its
 * carrier's. The second is a term or a parameter of the first's type, or a set value over its roster (Bit.of), a
 * literal that takes the first operand's type, as a comparison's does.
 */
const setOperation =
	(fn: "union" | "intersection" | "difference") =>
	(a: unknown, b: unknown, extra: ReadonlyArray<unknown>): CarriedChecked => {
		if (extra.length > 0) {
			return malformed(captureLoc(spelling[fn], []), { kind: "sets", fn })
		}
		const { call, real, ph, carrier } = computeCall(fn, "literal", [a, b])
		return call.finishCarried(real, ph, carrier)
	}

/** A checked scalar expression whose value is a set over a roster, with the roster's declared name. */
interface SetChecked extends Checked {
	readonly roster: HeldName
}

/**
 * Bit.singleton: the set over a closed id's roster holding exactly its handle. Its value is no operand's, so it is
 * carried by the column of a set over that roster, which its checked type names.
 */
const singleton = (id: unknown, extra: ReadonlyArray<unknown>): SetChecked => {
	const call = new Call(spelling.singleton)
	if (extra.length > 0) {
		return malformed(call.loc, { kind: "singleton" })
	}
	const x = call.term(id, "singleton's operand")
	const checked = call.finish(
		{ kind: "compute", fn: "singleton", args: [x.real] },
		{ kind: "compute", fn: "singleton", args: [x.ph] }
	)
	const roster = defined(rosterOf(checked.type), "Bit.singleton is typed a set over a roster")
	return { ...checked, roster: roster.closed }
}

/** Logic.and and Logic.or, over one list of predicates, total: of none the constant true and false, of one that
 * predicate. */
const boolean =
	(kind: "and" | "or") =>
	(ps: unknown): PredicateValue => {
		const call = new Call(spelling[kind])
		if (!isList(ps)) {
			return malformed(call.loc, { kind: "predicates", spelled: spelling[kind] })
		}
		const operands = ps.map((p, i) => call.predicate(p, `${kind}'s operand ${i + 1}`, "holds"))
		return call.finishPredicate(
			connectiveExpr(
				kind,
				operands.map((p) => p.real)
			),
			connectiveExpr(
				kind,
				operands.map((p) => p.ph)
			)
		)
	}

/**
 * A conditional: its first branch is a term, a parameter among them, never a literal; the other is a term that meets
 * it or a literal of its type. Their common type carries the first branch's carrier: two branches that meet share a
 * carrier, but for an exact value beside a plain value of its family, which the lowering refuses (lower.ts
 * exactBeside), so the conditional's column is the first branch's.
 */
const cond = (p: unknown, then: unknown, otherwise: unknown): CarriedChecked => {
	const call = new Call(spelling.cond)
	const pred = call.predicate(p, "cond's condition", "holds")
	const t = call.term(then, "cond's first branch")
	const e = call.operand(otherwise, t.type, "literal")
	return call.finishCarried(
		{ kind: "cond", pred: pred.real, onTrue: t.real, onFalse: e.real },
		{ kind: "cond", pred: pred.ph, onTrue: t.ph, onFalse: e.ph },
		t.carrier
	)
}

/**
 * A case analysis of the closed id `subject`, one arm per handle it takes in its roster's order (ir/desc.ts ExprDesc
 * `cases`), each arm's branch a term or a JavaScript value. Some branch is a term, and the first one fixes the type a
 * JavaScript value takes and the carrier the cases is delivered through, as a conditional's first branch does (cond);
 * the arms' handles are the typing's to hold to the subject's (scalar/compute/typing.ts Typing.cases).
 */
const cases = (
	label: SourceLoc,
	subject: unknown,
	arms: NonEmptyReadonlyArray<readonly [string, unknown]>
): CarriedChecked => {
	const call = new Call(label.label)
	const s = call.term(subject, "the subject of a cases")
	const first = arms.map(([, branch]) => typedTermOf(branch)).find((t) => t !== undefined)
	if (first === undefined) {
		return malformedTerm(label, { kind: "casesTerm" })
	}
	const branches = mapNonEmpty(
		arms,
		([handle, branch]) => [handle, call.operand(branch, first.type, "literal")] as const
	)
	return call.finishCarried(
		{
			kind: "cases",
			subject: s.real,
			arms: mapNonEmpty(branches, ([handle, b]) => ({ handle, branch: b.real }))
		},
		{
			kind: "cases",
			subject: s.ph,
			arms: mapNonEmpty(branches, ([handle, b]) => ({ handle, branch: b.ph }))
		},
		first.carrier
	)
}

/**
 * What a guard builder records: its test, the guard Logic.when reads, its subject term, and the subject's expression,
 * type and carrier, from which the term its branch receives is made.
 */
interface GuardParts {
	readonly expr: OpenExpr
	readonly guardTest: GuardTest
	readonly subject: object
	readonly real: OpenExpr
	readonly type: ScalarType
	readonly carrier: TermCarrier
}

/**
 * A guard over one subject term: the predicate it tests of the subject's value (`<> 0`, `>= 0`, `> 0`, `> -Infinity
 * AND < Infinity`), usable wherever a predicate is, and the guard Logic.when reads to refine the subject inside its
 * branch. The comparison reads Type.base(subject), so its constant is a value of the subject's value type, never
 * of its domain: a guard tests any value its subject's SQL type holds, and a domain need hold no zero, and a
 * numeric typmod no infinity.
 */
const factGuard =
	(kind: ConstantGuard) =>
	(subject: unknown): GuardParts => {
		const call = new Call(constantGuardNames[kind])
		const s = call.term(subject, `${constantGuardNames[kind]}'s subject`)
		if (!hasProperties(subject)) {
			return malformed(call.loc, { kind: "guardSubject" })
		}
		const tests = constantGuardTests(kind, baseOf(s.type))
		if (!tests.ok) {
			throw malformedBy(call.loc, { kind: "term", fault: tests.error })
		}
		const value: OpenExpr = { kind: "base", arg: s.real }
		const valuePh: ExprDesc = { kind: "base", arg: s.ph }
		const atoms = tests.value.map(([op, constant]): readonly [CompareOp, LiteralExpr] => [
			op,
			{ kind: "literal", value: constant }
		])
		const real: ReadonlyArray<OpenExpr> = atoms.map(([op, right]) => ({
			kind: "compare",
			op,
			left: value,
			right
		}))
		const ph: ReadonlyArray<ExprDesc> = atoms.map(([op, right]) => ({
			kind: "compare",
			op,
			left: valuePh,
			right
		}))
		const realTest = connectiveExpr("and", real)
		const phTest = connectiveExpr("and", ph)
		call.finishPredicate(realTest, phTest)
		return {
			expr: realTest,
			guardTest: { kind: "refines", guard: { kind } },
			subject,
			real: s.real,
			type: s.type,
			carrier: s.carrier
		}
	}

/** A guard that its subject lies within two literal bounds: `BETWEEN low AND high`, and so finite. */
const within = (subject: unknown, low: unknown, high: unknown): GuardParts => {
	const call = new Call(spelling.within)
	const s = call.term(subject, "Num.within's subject")
	if (!hasProperties(subject)) {
		return malformed(call.loc, { kind: "guardSubject" })
	}
	if (!withinGuards(baseOf(s.type).carrier)) {
		return malformedTerm(call.loc, {
			kind: "wanted",
			want: { kind: "within" },
			got: typeLabel(s.type)
		})
	}
	const lo = call.literal(low, s.type)
	const hi = call.literal(high, s.type)
	const lowLit: LiteralExpr = { kind: "literal", value: lo }
	const highLit: LiteralExpr = { kind: "literal", value: hi }
	const real: OpenExpr = { kind: "between", arg: s.real, low: lowLit, high: highLit }
	const ph: ExprDesc = { kind: "between", arg: s.ph, low: lowLit, high: highLit }
	call.finishPredicate(real, ph)
	return {
		expr: real,
		guardTest: { kind: "refines", guard: { kind: "within", low: lo, high: hi } },
		subject,
		real: s.real,
		type: s.type,
		carrier: s.carrier
	}
}

/**
 * Text.pattern(source): a Text.matches pattern, `source` in grizzle's pattern grammar under the flags "u",
 * admitted here, once (scalar/regex/admit.ts admitMatch), so a source outside the grammar or PostgreSQL's regex compile
 * space is refused where it is written, and every match over the pattern reads its admission; a source no text matches
 * is the empty language, whose match holds of no text.
 */
/**
 * Text.patternParam(name, flags): a Text.matches pattern the call states (scalar/regex/pattern.ts PatternParam), its
 * name a parameter's and its flags one of a match's, "u", "su", "iu" or "isu", else refused where it is written.
 */
const patternParam = (name: unknown, flags: unknown): PatternParam =>
	typeof name === "string" && name.length > 0 && isMatchFlags(flags)
		? patternParamOf(name, flags)
		: malformed(captureLoc(spelling.patternParam, []), { kind: "patternParam" })

const admittedPattern = <S extends string>(source: S): Pattern<S> => {
	refuseNonString(source)
	const admission = admitMatch(source)
	if (admission.kind === "refused") {
		throw matchRefusalAt(admission, captureLoc(spelling.pattern, []))
	}
	return Pattern.admitted(admission)
}

/**
 * Xml.pattern(source): a Text.matches pattern written in XML Schema 1.0's dialect, a pattern facet (Part 2,
 * Appendix F), read by that dialect's one front end (scalar/regex/xsd.ts) anchored at both ends, as XML Schema reads
 * every facet, of any repetition count, printed in grizzle's grammar (scalar/regex/print.ts printSource), which reads
 * every count as it stands and the Pattern's source holds, and admitted as Text.pattern admits one: a
 * facet outside Appendix F's grammar is refused at its offset in the facet, and one past PostgreSQL's regex compile
 * space where it is written; a facet no text matches is the empty language, as Text.pattern's is. Its raw size is judged before it is printed (ir/pattern-space.ts
 * pastRawSpace), so a count no compile space holds is refused without a piece of it printed.
 */
const xsdAdmittedPattern = (source: unknown): Pattern => {
	const loc = captureLoc(spelling.xsdPattern, [])
	if (typeof source !== "string") {
		return malformed(loc, { kind: "xsdPatternSource" })
	}
	const read = xsdPattern(source)
	if (!read.ok) {
		const { reason, offset, construct, message } = read.error
		throw CompileError.make(
			prose(
				reason,
				childLoc(childLoc(loc, "pattern"), offset),
				`${construct} at offset ${offset} of the XML Schema pattern ${source}: ${message}`
			)
		)
	}
	const past = pastRawSpace(read.value)
	if (past !== undefined) {
		throw resourceBound(childLoc(loc, "pattern"), {
			kind: "regexCompileSpace",
			pattern: `the XML Schema pattern ${source}`,
			measure: past
		})
	}
	const admission = admitMatch(printSource(read.value, (set) => set))
	if (admission.kind === "refused") {
		throw matchRefusalAt(admission, loc)
	}
	return Pattern.admitted(admission)
}

/** A JavaScript caller's Text.pattern source the types forbid: a malformed argument, thrown synchronously. */
const refuseNonString = (source: unknown): void => {
	if (typeof source !== "string") {
		malformed(captureLoc(spelling.pattern, []), { kind: "patternSource" })
	}
}

/**
 * A match `match` of `subject` against a pattern of the byte bound `bytes` (scalar/regex/pattern.ts Pattern bytes):
 * the match alone where the pattern bounds no bytes, else the match and `Num.within(Text.octetLength(subject), 0, N)`,
 * so a match of a lexical form holds of exactly its members, its language within its bytes.
 */
const withinBytes = <L, R extends Refs>(
	match: ExprDesc<L, R>,
	subject: ExprDesc<L, R>,
	bytes: TextBytes
): ExprDesc<L, R> => {
	switch (bytes.kind) {
		case "unbounded":
			return match
		case "within":
			return {
				kind: "and",
				args: [
					match,
					{
						kind: "between",
						arg: { kind: "compute", fn: "octetLength", args: [subject] },
						low: { kind: "literal", value: 0 },
						high: { kind: "literal", value: bytes.octets }
					}
				]
			}
	}
}

/**
 * Text.matches(subject, pattern): whether the text subject holds a match of the pattern, a predicate and a guard.
 * The pattern is a Pattern, admitted where it was made (scalar/regex/pattern.ts), whose source the description holds as
 * a literal, so inside Logic.when's branch its subject is text of the pattern's language, of no domain, its branch's
 * parameter typed as the subject's base where the branch is built, as compilation types it (typing.ts whenScope); or a text term, whose every
 * value is admitted where the term is compiled (compute/lower.ts readAdmissions), and whose values hold no one
 * language, so its branch knows nothing more of the subject. A string is no pattern: Text.pattern(source) makes one;
 * nor is a constant (Type.literal), any text, refused here, where the match is built (typing.ts patternFault), so its
 * refusal comes in the order a caller's faults are met.
 */
const matches = (subject: unknown, pattern: unknown): GuardParts => {
	const call = new Call(spelling.matches)
	const s = call.term(subject, "matches's subject")
	if (!hasProperties(subject)) {
		return malformed(call.loc, { kind: "matchesSubject" })
	}
	if (typeof pattern === "string") {
		return malformed(call.loc, { kind: "patternOperand" })
	}
	const read: {
		readonly operand: { readonly real: OpenExpr; readonly ph: ExprDesc }
		readonly guardTest: GuardTest
	} = Pattern.is(pattern)
		? {
				operand: call.pattern(pattern.value, s.type),
				guardTest: {
					kind: "refines",
					guard: { kind: "matches", pattern: pattern.value, bytes: pattern.bytes }
				}
			}
		: isPatternParam(pattern)
			? { operand: call.patternParam(pattern, s.type), guardTest: { kind: "tests" } }
			: { operand: call.operand(pattern, s.type, "term"), guardTest: { kind: "tests" } }
	/** The pattern's fault where the subject has none of its own: a subject of no text is the first fault, typing's. */
	const fault =
		baseOf(s.type).carrier === "text" ? patternFault(read.operand.real, call.loc) : undefined
	if (fault !== undefined) {
		throw fault
	}
	const bytes = Pattern.is(pattern) ? pattern.bytes : unboundedBytes
	const real = withinBytes(
		{ kind: "compute", fn: "matches", args: [s.real, read.operand.real] },
		s.real,
		bytes
	)
	call.finishPredicate(
		real,
		withinBytes({ kind: "compute", fn: "matches", args: [s.ph, read.operand.ph] }, s.ph, bytes)
	)
	return {
		expr: real,
		guardTest: read.guardTest,
		subject,
		real: s.real,
		type: read.guardTest.kind === "refines" ? baseOf(s.type) : s.type,
		carrier: s.carrier
	}
}

/**
 * A translation of the text term `x` by the map from and to state: both stand in the description as literals, so the
 * builder's own typing of the term (compute/typing.ts translate) sees the map and refuses one it does not admit
 * (scalar/regex/translate.ts charMapOf) where the call is written, as compilation does again.
 */
const translation = (
	call: Call,
	what: string,
	x: unknown,
	from: string,
	to: string
): PlainChecked => {
	const s = call.term(x, what)
	const f: LiteralExpr = { kind: "literal", value: from }
	const t: LiteralExpr = { kind: "literal", value: to }
	return call.finishPlain(
		{ kind: "compute", fn: "translate", args: [s.real, f, t] },
		{ kind: "compute", fn: "translate", args: [s.ph, f, t] }
	)
}

/**
 * Text.translate(x, from, to): a text term with each character of from replaced by the character of to at its
 * position, from and to strings of one length, from holding each character once.
 */
const translate = (
	x: unknown,
	from: unknown,
	to: unknown,
	extra: ReadonlyArray<unknown>
): PlainChecked => {
	const call = new Call(spelling.translate)
	if (extra.length > 0) {
		return malformed(call.loc, { kind: "translateOperands" })
	}
	if (typeof from !== "string" || typeof to !== "string") {
		return malformed(call.loc, { kind: "translateStrings" })
	}
	return translation(call, "translate's subject", x, from, to)
}

/**
 * The texts of the queries Search.websearch and plainQuery made, by the query (types/search TextQuery): a query is
 * no term, so no position but a match's or a rank's reads one, which parse its text under the document they read. A
 * registry, holding nothing alive.
 */
const textQueries = new WeakMap<object, { readonly query: TextQuery; readonly text: unknown }>()

/** Search.websearch(text) and plainQuery(text): a query of `parser` over `text`, registered as one this module made. */
const textQueryOf =
	(parser: TextQueryParser) =>
	(text: unknown, extra: ReadonlyArray<unknown>): TextQuery & Made => {
		if (extra.length > 0) {
			return malformed(captureLoc(spelling[`${parser}Query`], []), { kind: "queryOperand", parser })
		}
		const query = Object.freeze({ ...builtMark, parser })
		textQueries.set(query, { query, text })
		return query
	}

/** The scalar functions of a match or a rank of a document, by the query's parser and what is read of it. */
const textSearchFns = {
	websearch: { match: "websearchMatches", rank: "websearchRank", rankCd: "websearchRankCd" },
	plain: { match: "plainMatches", rank: "plainRank", rankCd: "plainRankCd" }
} as const satisfies {
	readonly [P in TextQueryParser]: { readonly [R in TextSearchRead]: ComputeFn }
}

/**
 * What `read` reads of a search document, its first operand, and a query Search.websearch or plainQuery made,
 * its text an operand opposite text, a string a text literal (registry.ts textSearchOf): the call, and the node's real
 * and placeholder forms, which a match finishes as a predicate and a rank as a plain term.
 */
const textSearchCall = (
	read: TextSearchRead,
	name: "textMatches" | "textRank" | "textRankCd",
	document: unknown,
	query: unknown,
	extra: ReadonlyArray<unknown>
): { readonly call: Call; readonly real: OpenExpr; readonly ph: ExprDesc } => {
	const call = new Call(spelling[name])
	if (extra.length > 0) {
		return malformed(call.loc, { kind: "searchOperands", fn: name })
	}
	const made = typeof query === "object" && query !== null ? textQueries.get(query) : undefined
	if (made === undefined) {
		return malformed(call.loc, { kind: "searchQuery", fn: name })
	}
	const fn = textSearchFns[made.query.parser][read]
	const d = call.term(document, `${name}'s document`)
	const q = call.operand(made.text, wildcardText, "literal")
	return {
		call,
		real: { kind: "compute", fn, args: [d.real, q.real] },
		ph: { kind: "compute", fn, args: [d.ph, q.ph] }
	}
}

/** Search.matches(document, query): whether the document matches the query, a predicate. */
const textMatches = (
	document: unknown,
	query: unknown,
	extra: ReadonlyArray<unknown>
): PredicateValue => {
	const { call, real, ph } = textSearchCall("match", "textMatches", document, query, extra)
	return call.finishPredicate(real, ph)
}

/**
 * Net.within, Net.strictlyWithin, Net.contains, Net.strictlyContains and Net.overlaps: a network containment test over
 * an inet or a cidr term and an inet or a cidr operand, a term or a literal, which takes the first operand's type
 * (typing.ts netContainment): a predicate.
 */
const netContainment =
	(fn: NetFn) =>
	(a: unknown, b: unknown, extra: ReadonlyArray<unknown>): PredicateValue => {
		if (extra.length > 0) {
			return malformed(captureLoc(spelling[fn], []), {
				kind: "operands",
				count: "two",
				fn: spelling[fn]
			})
		}
		const { call, real, ph } = computeCall(fn, "literal", [a, b])
		return call.finishPredicate(real, ph)
	}

/**
 * Time.wall(t, zone): an instant's term and a zone's closed id term, each a term of its own type, so neither adopts the
 * other's as a literal operand would.
 */
const wall = (t: unknown, zone: unknown, extra: ReadonlyArray<unknown>): PlainChecked => {
	const call = new Call(spelling.wall)
	if (extra.length > 0) {
		return malformed(call.loc, { kind: "wallOperands" })
	}
	const x = call.term(t, "Time.wall's instant")
	const z = call.term(zone, "Time.wall's zone")
	return call.finishPlain(
		{ kind: "compute", fn: "wall", args: [x.real, z.real] },
		{ kind: "compute", fn: "wall", args: [x.ph, z.ph] }
	)
}

/** Search.rank(document, query) and textRankCd: the document's rank for the query, a real. */
const textRank =
	(read: "rank" | "rankCd", name: "textRank" | "textRankCd") =>
	(document: unknown, query: unknown, extra: ReadonlyArray<unknown>): PlainChecked => {
		const { call, real, ph } = textSearchCall(read, name, document, query, extra)
		return call.finishPlain(real, ph)
	}

/**
 * The term of a search document under `configuration`, its parts' texts each labelled by its weight and concatenated in
 * their order (typing.ts textDocument), carried by `descriptor`'s column, which delivers the document's printed text:
 * the generation of a field searchDocument makes (public/fields.ts). Each part is a weight label and a text term of the
 * row the generation reads.
 */
export const searchDocumentTerm = <T>(
	descriptor: TermCarrier<T, "tsvector"> & { readonly configuration: TextSearchConfiguration },
	parts: ReadonlyArray<unknown>
): ScalarTerm<T, "tsvector"> => {
	const call = new Call("searchDocument")
	if (parts.length === 0) {
		return malformed(call.loc, { kind: "emptySearchDocument" })
	}
	const configuration: LiteralExpr = { kind: "literal", value: descriptor.configuration }
	const real: Array<OpenExpr> = [configuration]
	const ph: Array<ExprDesc> = [configuration]
	for (const part of parts) {
		if (!isList(part) || part.length !== 2) {
			return malformed(call.loc, { kind: "searchPart" })
		}
		const [weight, text] = part
		if (!isTextSearchWeight(weight)) {
			return malformed(call.loc, { kind: "searchWeight" })
		}
		const label: LiteralExpr = { kind: "literal", value: weight }
		const t = call.term(text, "a search document's part's text")
		real.push(label, t.real)
		ph.push(label, t.ph)
	}
	const checked = call.finish(
		{ kind: "compute", fn: "textDocument", args: real },
		{ kind: "compute", fn: "textDocument", args: ph }
	)
	return scalarTerm(checked.expr, checked.type, { column: descriptor.column, sql: "tsvector" })
}

/**
 * Text.replaceWhitespace(x): XML Schema's whiteSpace replace, translate of tab, LF and CR each to a space
 * (@bjornpagen/grizzle-text text.ts replaceMap).
 */
const replaceWhitespace = (x: unknown, extra: ReadonlyArray<unknown>): PlainChecked => {
	const call = new Call(spelling.replaceWhitespace)
	if (extra.length > 0) {
		return malformed(call.loc, { kind: "replaceWhitespaceOperand" })
	}
	return translation(call, "replaceWhitespace's subject", x, replaceMap.from, replaceMap.to)
}

/**
 * A guard's predicate value, registered with its guard, its subject term and its branch's parameter, which it holds
 * under `guarded`: the term its Logic.when branch receives, carried by `carrier`. A guard that refines its subject
 * hands the branch the subject as a guarded node of its guard (ir/desc.ts guardedExpr), the one term the guard refines
 * inside the branch; a test that refines nothing hands it the subject itself.
 */
const guardValue = <T, S extends SqlTag>(
	parts: GuardParts,
	carrier: TermCarrier<T, S>
): GuardValue<ScalarTerm<T, S>> => {
	const parameter = scalarTerm(
		parts.guardTest.kind === "refines"
			? guardedExpr(parts.guardTest.guard, parts.real)
			: parts.real,
		parts.type,
		carrier
	)
	return registerGuard(
		Object.freeze({ ...builtMark, predicate: true, expr: parts.expr, [guarded]: parameter }),
		parts.expr,
		parts.guardTest,
		parts.subject,
		parameter
	)
}

/**
 * Logic.when: the one guard of a partial operation, over the branch its function built from the guard's parameter,
 * the one term the guard refines; CASE WHEN <guard> THEN <branch> ELSE <otherwise> END, so the branch is computed only
 * where the guard holds, and the other branch is the caller's value for the rest.
 */
const when = (guard: unknown, branch: unknown, otherwise: unknown): CarriedChecked => {
	const call = new Call(spelling.when)
	const g = guardOf(guard)
	if (g === undefined) {
		return malformed(call.loc, { kind: "guard" })
	}
	if (g.guardTest.kind === "tests") {
		return cond(guard, branch, otherwise)
	}
	const s = call.term(g.subject, "when's subject")
	const t = call.term(branch, "when's branch, which types the conditional")
	const e = call.operand(otherwise, t.type, "literal")
	return call.finishCarried(
		{ kind: "when", guard: g.guardTest.guard, subject: s.real, proved: t.real, otherwise: e.real },
		{ kind: "when", guard: g.guardTest.guard, subject: s.ph, proved: t.ph, otherwise: e.ph },
		t.carrier
	)
}

/**
 * Logic.whenHolds: Logic.when over predicates, CASE WHEN <guard> THEN <branch> ELSE <otherwise> END, a predicate whose
 * branch its function built from the guard's parameter and whose otherwise is a predicate or a boolean. PostgreSQL
 * computes the branch only where the guard holds.
 */
const whenHolds = (guard: unknown, branch: unknown, otherwise: unknown): PredicateValue => {
	const call = new Call(spelling.whenHolds)
	const g = guardOf(guard)
	if (g === undefined) {
		return malformed(call.loc, { kind: "guard" })
	}
	const s = call.term(g.subject, "whenHolds's subject")
	const t = call.predicate(branch, "whenHolds's branch", "holds")
	const e: { readonly real: OpenExpr; readonly ph: ExprDesc } =
		typeof otherwise === "boolean"
			? { real: { kind: "literal", value: otherwise }, ph: { kind: "literal", value: otherwise } }
			: call.predicate(otherwise, "whenHolds's otherwise", "holds")
	if (g.guardTest.kind === "tests") {
		const pred = call.predicate(guard, "whenHolds's guard", "holds")
		return call.finishPredicate(
			{ kind: "cond", pred: pred.real, onTrue: t.real, onFalse: e.real },
			{ kind: "cond", pred: pred.ph, onTrue: t.ph, onFalse: e.ph }
		)
	}
	return call.finishPredicate(
		{ kind: "when", guard: g.guardTest.guard, subject: s.real, proved: t.real, otherwise: e.real },
		{ kind: "when", guard: g.guardTest.guard, subject: s.ph, proved: t.ph, otherwise: e.ph }
	)
}

/** A literal of a descriptor's type, built by `call`: the value is checked as a value of that type. */
const typedLiteral = (call: Call, field: DescribedField, value: unknown): Checked => {
	const t = field.scalar
	const desc: LiteralExpr = { kind: "literal", value: call.literal(value, t), type: field.desc }
	return call.finish(desc, desc)
}

/**
 * Type.literal(F, x): x at F's type. A roster's descriptor is refused, MalformedDescription: a member of roster X is
 * X.handle(member), the one typed constant of a member, whose column delivers the member.
 */
const literal = (type: unknown, value: unknown): Checked => {
	const call = new Call(spelling.literal)
	const field = call.field(type, "the literal's type")
	if (field.desc.kind === "closedId") {
		return malformed(call.loc, { kind: "rosterMember", roster: field.desc.roster })
	}
	return typedLiteral(call, field, value)
}

/**
 * X.handle(member): the member's literal at X's closed id, whose parts X's build admitted, its column that one handle.
 * A member off the roster, or anything but a string from a JavaScript caller, is refused, MalformedDescription.
 */
export const handleTerm = <M extends string>(
	closed: unknown,
	parts: ClosedIdParts,
	member: M
): ScalarTerm<M, "code"> => {
	const { roster } = parts
	const call = new Call(`${roster.closed}.handle`)
	const checked = typedLiteral(
		call,
		call.field(closedIdField(closed, parts), "the literal's type"),
		member
	)
	return scalarTerm(checked.expr, checked.type, {
		column: codeColumn<M>(roster.closed, [member]),
		sql: "code"
	})
}

const base = (x: unknown): PlainChecked => {
	const call = new Call(spelling.base)
	const a = call.term(x, "base's operand")
	return call.finishPlain({ kind: "base", arg: a.real }, { kind: "base", arg: a.ph })
}

/**
 * A cast of `x` into `to`, a consumer's domain under its key, the one value `key` holds (scalar/domain.ts
 * admitMintKey), since the cast makes the domain's values in the database; into any other type under none.
 */
const cast = (x: unknown, to: unknown, key: ReadonlyArray<unknown>): Checked => {
	const call = new Call(spelling.cast)
	const a = call.term(x, "cast's operand")
	const field = call.field(to, "the cast's target")
	admitMintKey(field.desc, key, call.loc, "Type.cast(x, to): two arguments", "Type.cast(x, C, key)")
	return call.finish(
		{ kind: "cast", to: field.desc, arg: a.real },
		{ kind: "cast", to: field.desc, arg: a.ph }
	)
}

/** A negation: of a predicate its NOT, of a boolean term its equality with false (Call.predicate). */
const not = (p: unknown): PredicateValue => {
	const call = new Call(spelling.not)
	const x = call.predicate(p, "not's operand", "fails")
	return call.finishPredicate(x.real, x.ph)
}

const widthBucket = (x: unknown, low: unknown, high: unknown, count: unknown): PlainChecked => {
	const call = new Call(spelling.widthBucket)
	const a = call.term(x, "width_bucket's operand")
	const l = call.term(low, "width_bucket's low bound")
	const h = call.term(high, "width_bucket's high bound")
	const c = call.operand(count, plainType("int4"), "literal")
	return call.finishPlain(
		{ kind: "compute", fn: "widthBucket", args: [a.real, l.real, h.real, c.real] },
		{ kind: "compute", fn: "widthBucket", args: [a.ph, l.ph, h.ph, c.ph] }
	)
}

/**
 * A range's endpoints and its width, read off the range term alone: its type is over its endpoint's, a domain's
 * included (ir/scalar.ts rangeOf), which the typing reads (typing.ts lower, upper, width).
 */
const rangePart =
	(fn: "lower" | "upper" | "width") =>
	(s: unknown, extra: ReadonlyArray<unknown>): PlainChecked => {
		const call = new Call(spelling[fn])
		if (extra.length > 0) {
			return malformed(call.loc, { kind: "rangeOperand", fn })
		}
		const x = call.term(s, `${fn}'s range`)
		return call.finishPlain(
			{ kind: "compute", fn, args: [x.real] },
			{ kind: "compute", fn, args: [x.ph] }
		)
	}

/** Each member checked once: what it records and the type it has, or a predicate. */
const checks = Object.freeze({
	literal,
	base,
	cast,
	add: binary("add", "literal"),
	sub: binary("sub", "literal"),
	mul: binary("mul", "literal"),
	div: binary("div", "literal"),
	mod: binary("mod", "literal"),
	neg: unary("neg"),
	quot: binary("quot", "literal"),
	abs: unary("abs"),
	sign: unary("sign"),
	round: scaled("round"),
	trunc: scaled("trunc"),
	ceil: unary("ceil"),
	floor: unary("floor"),
	gcd: binary("gcd", "term"),
	lcm: binary("lcm", "term"),
	power: binary("power", "literal"),
	sqrt: unary("sqrt"),
	least: variadic("least"),
	greatest: variadic("greatest"),
	widthBucket,
	minScale: unary("minScale"),
	cond,
	when,
	whenHolds,
	nonzero: factGuard("nonzero"),
	nonnegative: factGuard("nonnegative"),
	positive: factGuard("positive"),
	isFinite: factGuard("finite"),
	within,
	lower: rangePart("lower"),
	upper: rangePart("upper"),
	width: rangePart("width"),
	charLength: unary("charLength"),
	octetLength: unary("octetLength"),
	utf16Length: unary("utf16Length"),
	concat: binary("concat", "literal"),
	startsWith: binary("startsWith", "literal"),
	endsWith: binary("endsWith", "literal"),
	contains: binary("contains", "literal"),
	matches,
	translate,
	lowerAscii: unary("lowerAscii"),
	lowercase: unary("lowercase"),
	replaceWhitespace,
	collapse: unary("collapse"),
	resolveReference: binary("resolveReference", "literal"),
	cutBefore: binary("cutBefore", "literal"),
	cutFrom: binary("cutFrom", "literal"),
	trim: binary("trim", "literal"),
	replace: ternary("replace", "literal"),
	isXsdPattern: unary("isXsdPattern"),
	parseFloat8: unary("parseFloat8"),
	parseNumeric: unary("parseNumeric"),
	sha256: unary("sha256"),
	utf8Text: unary("utf8Text"),
	fromBase64: bytesUnary("fromBase64"),
	floatBits: unary("floatBits"),
	cosineDistance: binary("cosineDistance", "literal"),
	websearchQuery: textQueryOf("websearch"),
	plainQuery: textQueryOf("plain"),
	textMatches,
	textRank: textRank("rank", "textRank"),
	textRankCd: textRank("rankCd", "textRankCd"),
	union: setOperation("union"),
	intersection: setOperation("intersection"),
	difference: setOperation("difference"),
	cardinality: unary("cardinality"),
	subset: binary("subset", "literal"),
	disjoint: binary("disjoint", "literal"),
	singleton,
	netWithin: netContainment("netWithin"),
	netStrictlyWithin: netContainment("netStrictlyWithin"),
	netContains: netContainment("netContains"),
	netStrictlyContains: netContainment("netStrictlyContains"),
	netOverlaps: netContainment("netOverlaps"),
	wall,
	epochDay: unary("epochDay"),
	dateOfEpochDay: unary("dateOfEpochDay")
})

/**
 * A variant's tag (ir/desc.ts VariantOpDesc `tag`): a closed id of the variant's roster, carried by the column of a
 * closed id of every handle of it, as closedId(roster) reads one.
 */
export const variantTag = <H>(subject: unknown, column: Column<H>): ScalarTerm<H, "code"> => {
	const call = new Call("tag")
	const x = call.term(subject, "tag's subject")
	const checked = call.finish(
		{ kind: "variant", op: { kind: "tag" }, args: [x.real] },
		{ kind: "variant", op: { kind: "tag" }, args: [x.ph] }
	)
	return scalarTerm(checked.expr, checked.type, { column, sql: carrierSql.code })
}

/**
 * A variant's identity image (ir/desc.ts VariantOpDesc `digest`, scalar/variant-digest.ts): a SHA-256 digest, carried
 * as Crypto.sha256's result is, so `generated(sha256, V.digest(row.value))` is a field a key may be declared over.
 */
export const variantDigest = (subject: unknown): ScalarTerm<PlainHost["sha256"], "sha256"> => {
	const call = new Call("digest")
	const x = call.term(subject, "digest's subject")
	const checked = call.finish(
		{ kind: "variant", op: { kind: "digest" }, args: [x.real] },
		{ kind: "variant", op: { kind: "digest" }, args: [x.ph] }
	)
	return plain(checked, "sha256")
}

/**
 * One field of an arm of a variant's value (ir/desc.ts VariantOpDesc `field`), carried by the field's own descriptor,
 * `field`, as the variant's admission read it (schema/variant.ts readArms): what a cases branch of that arm reads of its
 * subject, which only the branch's arm's tag guards.
 */
export const armFieldTerm = (
	subject: unknown,
	handle: string,
	name: string,
	field: Described
): ScalarTerm => {
	const call = new Call(`${handle}.${name}`)
	const x = call.term(subject, "a field's subject")
	const op = { kind: "field", handle, field: name } as const
	const checked = call.finish(
		{ kind: "variant", op, args: [x.real] },
		{ kind: "variant", op, args: [x.ph] }
	)
	return scalarTerm(checked.expr, checked.type, { column: field.column, sql: field.sql })
}

/**
 * A value of the arm `handle` of the variant `variant`, its descriptor's forms as its definition read them
 * (schema/variant.ts variantField), made of `fields` (ir/desc.ts VariantOpDesc `make`): each of the arm's fields by
 * name, a term of the field's type or a literal of it, in the arm's declared order, carried by the variant's own column.
 * A field the arm lacks, or one it holds that `fields` does not state, is refused.
 */
export const variantMake = <V>(
	variant: Described<"variant"> & TermCarrier<V, "variant">,
	handle: unknown,
	fields: unknown
): ScalarTerm<V, "variant"> => {
	const call = new Call("make")
	call.fields.set(variant.desc, variant.scalar)
	const carried = baseOf(variant.scalar)
	if (carried.carrier !== "variant") {
		return malformed(call.loc, { kind: "makeVariant" })
	}
	const arm = carried.variant.arms.find((a) => a.handle === handle)
	if (typeof handle !== "string" || arm === undefined) {
		return malformed(call.loc, {
			kind: "makeArm",
			variant: carried.variant.name,
			handles: carried.variant.arms.map((a) => a.handle)
		})
	}
	const stated = orThrow(
		hostRead(
			() => malformedBy(call.loc, { kind: "builder", fault: { kind: "makeFields" } }),
			(): Result.Result<Readonly<Record<string, unknown>>, CompileError> =>
				hasProperties(fields) &&
				!isList(fields) &&
				Object.keys(fields).length === arm.fields.length &&
				arm.fields.every((f) => Object.hasOwn(fields, f.name))
					? Result.ok(fields)
					: Result.err(
							malformedBy(call.loc, {
								kind: "builder",
								fault: { kind: "makeFieldNames", handle, fields: arm.fields.map((f) => f.name) }
							})
						)
		)
	)
	const operands = arm.fields.map((f) => call.operand(stated[f.name], f.type, "literal"))
	const op = { kind: "make", variant: variant.desc, handle } as const
	const checked = call.finish(
		{ kind: "variant", op, args: operands.map((o) => o.real) },
		{ kind: "variant", op, args: operands.map((o) => o.ph) }
	)
	return scalarTerm(checked.expr, checked.type, { column: variant.column, sql: variant.sql })
}

/** The predicates, the same for a typed and a JavaScript caller, and's and or's operands as one list. */
const predicates = Object.freeze({
	not,
	and: boolean("and"),
	or: boolean("or"),
	eq: comparison("eq"),
	ne: comparison("ne"),
	lt: comparison("lt"),
	le: comparison("le"),
	gt: comparison("gt"),
	ge: comparison("ge"),
	between,
	in: inList
})

/** A plain result: the plain column of its SQL type. */
const plain = <S extends PlainSql>(checked: Checked, sql: S): ScalarTerm<PlainHost[S], S> =>
	scalarTerm(checked.expr, checked.type, { column: plainColumns[sql], sql })

/** A bytes result: bytea's column, a Uint8Array of its own (Bytes.fromBase64). */
const bytesResult = (checked: Checked): ScalarTerm<Uint8Array<ArrayBuffer>, "bytea"> =>
	scalarTerm(checked.expr, checked.type, { column: bytesColumn, sql: "bytea" })

/**
 * A range's endpoint, read with its endpoint's column, the one its range's carrier's endpoint converts by (ir/scalar.ts
 * rangeEndpointCarriers), as its endpoints' host type E, and of its SQL type (tables.ts rangeEndpointSql).
 */
const endpointTerm = <E, S extends RangeSql>(
	checked: Checked,
	range: TermCarrier<RangeValue<E>, S>
): ScalarTerm<E, RangeEndpointSql[S]> => {
	const sql = rangeEndpointSql[range.sql]
	return scalarTerm(checked.expr, checked.type, {
		column: hostColumn<unknown, E>(plainColumns[sql]),
		sql
	})
}

/** A result carried by the operand or descriptor whose value it is. */
const carried = <T, S extends SqlTag>(
	checked: Checked,
	carrier: TermCarrier<T, S>
): ScalarTerm<T, S> =>
	scalarTerm(checked.expr, checked.type, { column: carrier.column, sql: carrier.sql })

/** What a typed builder reads of an operand: its SQL type. */
interface OfSql<S extends SqlTag> {
	readonly sql: S
}

/**
 * The scalar catalogue's builders.
 *
 * Every catalogue member is a pure, synchronous builder that records an expression and returns a term or a predicate
 * (callbacks build descriptions, they never run per row). A builder types the term it builds with the same
 * overload resolution the checker uses (typing.ts typeOf, its text unanalyzed): it needs the result type to type the literal
 * operands the term meets later, and a builder diagnoses a malformed declaration synchronously. A
 * mistake the TypeScript signatures already forbid, such as a domain meeting its bare base or a JavaScript number as
 * a numeric literal, throws CompileError MalformedDescription from a JavaScript caller; an operation PostgreSQL does
 * not define over the operand types, such as % over double precision, throws UnsupportedOperation with the missing
 * capability. The DomainLiteral check, and the refusal of charLength, octetLength and utf16Length in a query, are compilation's.
 *
 * Literal operands are recorded as the host value of the base of the term they meet (scalar/registry.ts literalDescFor), so a
 * JavaScript number is refused where a numeric literal is required and an exact decimal string is parsed
 * at construction. A parameter is a term of its descriptor's type, recorded by name and descriptor, so it stands
 * wherever a term of that type stands, first included.
 *
 * Each member is checked once (`checks`), and its term is carried by a column: the column of the operand or descriptor
 * whose value it returns (LEAST, GREATEST, a conditional, a cast, a literal, a range's endpoints), or the plain column of
 * its result's SQL type (tables.ts). The typed builders (`compute`), which public/compute.ts binds to the public
 * signature, read that SQL type off their operand's `sql`, so the column's host type is the result's by construction; the
 * untyped cores (`computeCore`), which take what a JavaScript caller may pass, read it off the checked result's carrier.
 *
 * The typed builders, one per catalogue member, which public/compute.ts and public/fields.ts bind to their namespaces'
 * public signatures (types/compute/compute.ts TypeApi, NumApi, ...), under the names spelling.ts gives them: each
 * types its result by the carrier of the operand or descriptor whose value it returns, or by the result table keyed by
 * its operand's SQL type (tables.ts), so its column delivers the result's host type by construction.
 */
export const compute = Object.freeze({
	...predicates,
	literal: <T, S extends SqlTag>(type: TermCarrier<T, S>, value: unknown): ScalarTerm<T, S> =>
		carried(checks.literal(type, value), type),
	base: <S extends PlainSql>(x: OfSql<S>): ScalarTerm<PlainHost[S], S> =>
		plain(checks.base(x), x.sql),
	cast: <T, S extends SqlTag>(
		x: unknown,
		to: TermCarrier<T, S>,
		...key: ReadonlyArray<unknown>
	): ScalarTerm<T, S> => carried(checks.cast(x, to, key), to),
	add: <S extends NumericSql>(a: OfSql<S>, b: unknown) =>
		plain(checks.add(a, b), arithmeticSql[a.sql]),
	sub: <S extends NumericSql>(a: OfSql<S>, b: unknown) =>
		plain(checks.sub(a, b), arithmeticSql[a.sql]),
	mul: <S extends SignedSql>(a: OfSql<S>, b: unknown) =>
		plain(checks.mul(a, b), arithmeticSql[a.sql]),
	div: <S extends keyof QuotientSql>(a: OfSql<S>, b: unknown) =>
		plain(checks.div(a, b), quotientSql[a.sql]),
	mod: <S extends IntegralSql>(a: OfSql<S>, b: unknown) =>
		plain(checks.mod(a, b), remainderSql[a.sql]),
	neg: <S extends SignedSql>(a: OfSql<S>) => plain(checks.neg(a, []), arithmeticSql[a.sql]),
	quot: (a: unknown, b: unknown) => plain(checks.quot(a, b), "numeric"),
	abs: <S extends SignedSql>(a: OfSql<S>) => plain(checks.abs(a, []), arithmeticSql[a.sql]),
	sign: <S extends SignedSql>(a: OfSql<S>) => plain(checks.sign(a, []), a.sql),
	round: (a: unknown, scale: unknown) => plain(checks.round(a, scale, []), "numeric"),
	trunc: (a: unknown, scale: unknown) => plain(checks.trunc(a, scale, []), "numeric"),
	ceil: (a: unknown) => plain(checks.ceil(a, []), "numeric"),
	floor: (a: unknown) => plain(checks.floor(a, []), "numeric"),
	gcd: <S extends IntegralSql>(a: OfSql<S>, b: unknown) =>
		plain(checks.gcd(a, b), divisorSql[a.sql]),
	lcm: <S extends IntegralSql>(a: OfSql<S>, b: unknown) =>
		plain(checks.lcm(a, b), divisorSql[a.sql]),
	power: <S extends PowerSql>(a: OfSql<S>, b: unknown) => plain(checks.power(a, b), a.sql),
	sqrt: <S extends PowerSql>(a: OfSql<S>) => plain(checks.sqrt(a, []), a.sql),
	least: <T, S extends SqlTag>(
		first: TermCarrier<T, S>,
		rest: ReadonlyArray<unknown>
	): ScalarTerm<T, S> => carried(checks.least([first, ...rest]), first),
	greatest: <T, S extends SqlTag>(
		first: TermCarrier<T, S>,
		rest: ReadonlyArray<unknown>
	): ScalarTerm<T, S> => carried(checks.greatest([first, ...rest]), first),
	widthBucket: (x: unknown, low: unknown, high: unknown, count: unknown) =>
		plain(checks.widthBucket(x, low, high, count), "int4"),
	minScale: (a: unknown) => plain(checks.minScale(a, []), "int4"),
	cond: <T, S extends SqlTag>(
		p: unknown,
		then: TermCarrier<T, S>,
		otherwise: unknown
	): ScalarTerm<T, S> => carried(checks.cond(p, then, otherwise), then),
	/** The branch is the term the caller's function built from the guard's parameter (public/compute.ts). */
	when: <T, S extends SqlTag>(
		guard: unknown,
		branch: TermCarrier<T, S>,
		otherwise: unknown
	): ScalarTerm<T, S> => carried(checks.when(guard, branch, otherwise), branch),
	/** The branch is the predicate the caller's function built from the guard's parameter (public/compute.ts). */
	whenHolds: (guard: unknown, branch: unknown, otherwise: unknown): PredicateValue =>
		checks.whenHolds(guard, branch, otherwise),
	nonzero: <T, S extends SqlTag>(x: TermCarrier<T, S>) => guardValue(checks.nonzero(x), x),
	nonnegative: <T, S extends SqlTag>(x: TermCarrier<T, S>) => guardValue(checks.nonnegative(x), x),
	positive: <T, S extends SqlTag>(x: TermCarrier<T, S>) => guardValue(checks.positive(x), x),
	isFinite: <T, S extends SqlTag>(x: TermCarrier<T, S>) => guardValue(checks.isFinite(x), x),
	within: <T, S extends SqlTag>(x: TermCarrier<T, S>, low: unknown, high: unknown) =>
		guardValue(checks.within(x, low, high), x),
	lower: <E, S extends RangeSql>(s: TermCarrier<RangeValue<E>, S>) =>
		endpointTerm(checks.lower(s, []), s),
	upper: <E, S extends RangeSql>(s: TermCarrier<RangeValue<E>, S>) =>
		endpointTerm(checks.upper(s, []), s),
	width: <S extends RangeSql>(s: TermCarrier<unknown, S>) =>
		plain(checks.width(s, []), rangeWidthSql[rangeEndpointSql[s.sql]]),
	charLength: (s: unknown) => plain(checks.charLength(s, []), "int4"),
	octetLength: (s: unknown) => plain(checks.octetLength(s, []), "int4"),
	utf16Length: (s: unknown) => plain(checks.utf16Length(s, []), "int4"),
	concat: (a: unknown, b: unknown) => plain(checks.concat(a, b), "text"),
	startsWith: (a: unknown, b: unknown) => plain(checks.startsWith(a, b), "bool"),
	endsWith: (a: unknown, b: unknown) => plain(checks.endsWith(a, b), "bool"),
	contains: (a: unknown, b: unknown) => plain(checks.contains(a, b), "bool"),
	translate: (x: unknown, from: unknown, to: unknown) =>
		plain(checks.translate(x, from, to, []), "text"),
	lowerAscii: (x: unknown) => plain(checks.lowerAscii(x, []), "text"),
	lowercase: (x: unknown) => plain(checks.lowercase(x, []), "text"),
	replaceWhitespace: (x: unknown) => plain(checks.replaceWhitespace(x, []), "text"),
	collapse: (x: unknown) => plain(checks.collapse(x, []), "text"),
	resolveReference: (a: unknown, b: unknown) => plain(checks.resolveReference(a, b), "text"),
	cutBefore: (a: unknown, b: unknown) => plain(checks.cutBefore(a, b), "text"),
	cutFrom: (a: unknown, b: unknown) => plain(checks.cutFrom(a, b), "text"),
	trim: (a: unknown, b: unknown) => plain(checks.trim(a, b), "text"),
	replace: (x: unknown, from: unknown, to: unknown) => plain(checks.replace(x, from, to), "text"),
	isXsdPattern: (x: unknown) => plain(checks.isXsdPattern(x, []), "bool"),
	parseFloat8: (x: unknown) => plain(checks.parseFloat8(x, []), "float8"),
	parseNumeric: (x: unknown) => plain(checks.parseNumeric(x, []), "numeric"),
	sha256: (x: unknown) => plain(checks.sha256(x, []), "sha256"),
	utf8Text: (x: unknown) => plain(checks.utf8Text(x, []), "text"),
	fromBase64: (x: unknown) => bytesResult(checks.fromBase64(x, [])),
	floatBits: <S extends FloatSql>(x: OfSql<S>) => plain(checks.floatBits(x, []), "int8"),
	pattern: admittedPattern,
	patternParam,
	xsdPattern: xsdAdmittedPattern,
	matches: <T, S extends SqlTag>(subject: TermCarrier<T, S>, pattern: unknown) =>
		guardValue(checks.matches(subject, pattern), subject),
	cosineDistance: (a: unknown, b: unknown) => plain(checks.cosineDistance(a, b), "float8"),
	websearchQuery: (text: unknown): TextQuery & Made => checks.websearchQuery(text, []),
	plainQuery: (text: unknown): TextQuery & Made => checks.plainQuery(text, []),
	textMatches: (document: unknown, query: unknown): PredicateValue =>
		checks.textMatches(document, query, []),
	textRank: (document: unknown, query: unknown) =>
		plain(checks.textRank(document, query, []), "float4"),
	textRankCd: (document: unknown, query: unknown) =>
		plain(checks.textRankCd(document, query, []), "float4"),
	union: <T, S extends SqlTag>(a: TermCarrier<T, S>, b: unknown): ScalarTerm<T, S> =>
		carried(checks.union(a, b, []), a),
	intersection: <T, S extends SqlTag>(a: TermCarrier<T, S>, b: unknown): ScalarTerm<T, S> =>
		carried(checks.intersection(a, b, []), a),
	difference: <T, S extends SqlTag>(a: TermCarrier<T, S>, b: unknown): ScalarTerm<T, S> =>
		carried(checks.difference(a, b, []), a),
	cardinality: (a: unknown) => plain(checks.cardinality(a, []), "int8"),
	subset: (a: unknown, b: unknown) => plain(checks.subset(a, b), "bool"),
	disjoint: (a: unknown, b: unknown) => plain(checks.disjoint(a, b), "bool"),
	netWithin: (a: unknown, b: unknown): PredicateValue => checks.netWithin(a, b, []),
	netStrictlyWithin: (a: unknown, b: unknown): PredicateValue => checks.netStrictlyWithin(a, b, []),
	netContains: (a: unknown, b: unknown): PredicateValue => checks.netContains(a, b, []),
	netStrictlyContains: (a: unknown, b: unknown): PredicateValue =>
		checks.netStrictlyContains(a, b, []),
	netOverlaps: (a: unknown, b: unknown): PredicateValue => checks.netOverlaps(a, b, []),
	wall: (t: unknown, zone: unknown) => plain(checks.wall(t, zone, []), "int8"),
	epochDay: (x: unknown) => plain(checks.epochDay(x, []), "int4"),
	dateOfEpochDay: (n: unknown) => plain(checks.dateOfEpochDay(n, []), "date"),
	/** The set's host type T is the public signature's, which its column, a set's over the roster, delivers. */
	singleton: <T>(id: unknown): ScalarTerm<T, "bit"> => {
		const checked = checks.singleton(id, [])
		return scalarTerm(checked.expr, checked.type, {
			column: bitsColumn<T>(checked.roster),
			sql: "bit"
		})
	}
})

/** A JavaScript caller's plain result: the plain column of the checked result's SQL type. */
const plainBy = (checked: PlainChecked): ScalarTerm => {
	const carrier: TermCarrier = { column: plainColumns[checked.sql], sql: checked.sql }
	return scalarTerm(checked.expr, checked.type, carrier)
}

/** A JavaScript caller's descriptor's carrier, which the checks admitted as a descriptor. */
/** A JavaScript caller's guard: its branch's term carried by the subject's own carrier. */
const guardBy = (parts: GuardParts): GuardValue<ScalarTerm> => guardValue(parts, parts.carrier)

const fieldCarrier = (value: unknown): TermCarrier =>
	describedField(value, SourceLoc("a checked descriptor", [])).carrier

/**
 * The admission cores, one per catalogue member: each takes what a JavaScript caller may pass, refuses a malformed operand
 * with CompileError, and returns the term or predicate it records. A test of what a JavaScript caller passes calls a
 * core directly.
 */
export const computeCore = Object.freeze({
	...predicates,
	literal: (type: unknown, value: unknown): ScalarTerm => {
		const checked = checks.literal(type, value)
		return scalarTerm(checked.expr, checked.type, fieldCarrier(type))
	},
	base: (x: unknown) => plainBy(checks.base(x)),
	cast: (x: unknown, to: unknown, ...key: ReadonlyArray<unknown>): ScalarTerm => {
		const checked = checks.cast(x, to, key)
		return scalarTerm(checked.expr, checked.type, fieldCarrier(to))
	},
	add: (a: unknown, b: unknown) => plainBy(checks.add(a, b)),
	sub: (a: unknown, b: unknown) => plainBy(checks.sub(a, b)),
	mul: (a: unknown, b: unknown) => plainBy(checks.mul(a, b)),
	div: (a: unknown, b: unknown) => plainBy(checks.div(a, b)),
	mod: (a: unknown, b: unknown) => plainBy(checks.mod(a, b)),
	neg: (a: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.neg(a, extra)),
	quot: (a: unknown, b: unknown) => plainBy(checks.quot(a, b)),
	abs: (a: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.abs(a, extra)),
	sign: (a: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.sign(a, extra)),
	round: (a: unknown, scale: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.round(a, scale, extra)),
	trunc: (a: unknown, scale: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.trunc(a, scale, extra)),
	ceil: (a: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.ceil(a, extra)),
	floor: (a: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.floor(a, extra)),
	gcd: (a: unknown, b: unknown) => plainBy(checks.gcd(a, b)),
	lcm: (a: unknown, b: unknown) => plainBy(checks.lcm(a, b)),
	power: (a: unknown, b: unknown) => plainBy(checks.power(a, b)),
	sqrt: (a: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.sqrt(a, extra)),
	least: (...xs: ReadonlyArray<unknown>): ScalarTerm => {
		const checked = checks.least(xs)
		return scalarTerm(checked.expr, checked.type, checked.carrier)
	},
	greatest: (...xs: ReadonlyArray<unknown>): ScalarTerm => {
		const checked = checks.greatest(xs)
		return scalarTerm(checked.expr, checked.type, checked.carrier)
	},
	widthBucket: (x: unknown, low: unknown, high: unknown, count: unknown) =>
		plainBy(checks.widthBucket(x, low, high, count)),
	minScale: (a: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.minScale(a, extra)),
	cond: (p: unknown, then: unknown, otherwise: unknown): ScalarTerm => {
		const checked = checks.cond(p, then, otherwise)
		return scalarTerm(checked.expr, checked.type, checked.carrier)
	},
	cases: (
		label: SourceLoc,
		subject: unknown,
		arms: NonEmptyReadonlyArray<readonly [string, unknown]>
	): ScalarTerm => {
		const checked = cases(label, subject, arms)
		return scalarTerm(checked.expr, checked.type, checked.carrier)
	},
	/** A JavaScript caller's branch: its function, applied to the guard's parameter. */
	when: (guard: unknown, then: unknown, otherwise: unknown): ScalarTerm => {
		const parameter = guardOf(guard)?.parameter
		if (parameter === undefined) {
			return malformed(captureLoc(spelling.when, []), { kind: "guard" })
		}
		if (typeof then !== "function") {
			return malformed(captureLoc(spelling.when, []), { kind: "whenBranch", fn: "when" })
		}
		const branch: unknown = Reflect.apply(then, undefined, [parameter])
		const checked = checks.when(guard, branch, otherwise)
		return scalarTerm(checked.expr, checked.type, checked.carrier)
	},
	/** A JavaScript caller's guarded predicate: its function, applied to the guard's parameter. */
	whenHolds: (guard: unknown, then: unknown, otherwise: unknown): PredicateValue => {
		const parameter = guardOf(guard)?.parameter
		if (parameter === undefined) {
			return malformed(captureLoc(spelling.whenHolds, []), { kind: "guard" })
		}
		if (typeof then !== "function") {
			return malformed(captureLoc(spelling.whenHolds, []), { kind: "whenBranch", fn: "whenHolds" })
		}
		return checks.whenHolds(guard, Reflect.apply(then, undefined, [parameter]), otherwise)
	},
	nonzero: (x: unknown) => guardBy(checks.nonzero(x)),
	nonnegative: (x: unknown) => guardBy(checks.nonnegative(x)),
	positive: (x: unknown) => guardBy(checks.positive(x)),
	isFinite: (x: unknown) => guardBy(checks.isFinite(x)),
	within: (x: unknown, low: unknown, high: unknown) => guardBy(checks.within(x, low, high)),
	lower: (s: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.lower(s, extra)),
	upper: (s: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.upper(s, extra)),
	width: (s: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.width(s, extra)),
	charLength: (s: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.charLength(s, extra)),
	octetLength: (s: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.octetLength(s, extra)),
	utf16Length: (s: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.utf16Length(s, extra)),
	concat: (a: unknown, b: unknown) => plainBy(checks.concat(a, b)),
	startsWith: (a: unknown, b: unknown) => plainBy(checks.startsWith(a, b)),
	endsWith: (a: unknown, b: unknown) => plainBy(checks.endsWith(a, b)),
	contains: (a: unknown, b: unknown) => plainBy(checks.contains(a, b)),
	translate: (x: unknown, from: unknown, to: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.translate(x, from, to, extra)),
	lowerAscii: (x: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.lowerAscii(x, extra)),
	lowercase: (x: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.lowercase(x, extra)),
	replaceWhitespace: (x: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.replaceWhitespace(x, extra)),
	collapse: (x: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.collapse(x, extra)),
	resolveReference: (a: unknown, b: unknown) => plainBy(checks.resolveReference(a, b)),
	cutBefore: (a: unknown, b: unknown) => plainBy(checks.cutBefore(a, b)),
	cutFrom: (a: unknown, b: unknown) => plainBy(checks.cutFrom(a, b)),
	trim: (a: unknown, b: unknown) => plainBy(checks.trim(a, b)),
	replace: (x: unknown, from: unknown, to: unknown) => plainBy(checks.replace(x, from, to)),
	isXsdPattern: (x: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.isXsdPattern(x, extra)),
	parseFloat8: (x: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.parseFloat8(x, extra)),
	parseNumeric: (x: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.parseNumeric(x, extra)),
	sha256: (x: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.sha256(x, extra)),
	utf8Text: (x: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.utf8Text(x, extra)),
	fromBase64: (x: unknown, ...extra: ReadonlyArray<unknown>) =>
		bytesResult(checks.fromBase64(x, extra)),
	floatBits: (x: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.floatBits(x, extra)),
	pattern: (source: unknown): Pattern =>
		typeof source === "string"
			? admittedPattern(source)
			: malformed(captureLoc(spelling.pattern, []), { kind: "patternSource" }),
	patternParam,
	xsdPattern: xsdAdmittedPattern,
	matches: (subject: unknown, pattern: unknown) => guardBy(checks.matches(subject, pattern)),
	cosineDistance: (a: unknown, b: unknown) => plainBy(checks.cosineDistance(a, b)),
	websearchQuery: (text: unknown, ...extra: ReadonlyArray<unknown>): TextQuery & Made =>
		checks.websearchQuery(text, extra),
	plainQuery: (text: unknown, ...extra: ReadonlyArray<unknown>): TextQuery & Made =>
		checks.plainQuery(text, extra),
	textMatches: (
		document: unknown,
		query: unknown,
		...extra: ReadonlyArray<unknown>
	): PredicateValue => checks.textMatches(document, query, extra),
	textRank: (document: unknown, query: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.textRank(document, query, extra)),
	textRankCd: (document: unknown, query: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.textRankCd(document, query, extra)),
	union: (a: unknown, b: unknown, ...extra: ReadonlyArray<unknown>): ScalarTerm => {
		const checked = checks.union(a, b, extra)
		return scalarTerm(checked.expr, checked.type, checked.carrier)
	},
	intersection: (a: unknown, b: unknown, ...extra: ReadonlyArray<unknown>): ScalarTerm => {
		const checked = checks.intersection(a, b, extra)
		return scalarTerm(checked.expr, checked.type, checked.carrier)
	},
	difference: (a: unknown, b: unknown, ...extra: ReadonlyArray<unknown>): ScalarTerm => {
		const checked = checks.difference(a, b, extra)
		return scalarTerm(checked.expr, checked.type, checked.carrier)
	},
	cardinality: (a: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.cardinality(a, extra)),
	subset: (a: unknown, b: unknown) => plainBy(checks.subset(a, b)),
	disjoint: (a: unknown, b: unknown) => plainBy(checks.disjoint(a, b)),
	netWithin: (a: unknown, b: unknown, ...extra: ReadonlyArray<unknown>): PredicateValue =>
		checks.netWithin(a, b, extra),
	netStrictlyWithin: (a: unknown, b: unknown, ...extra: ReadonlyArray<unknown>): PredicateValue =>
		checks.netStrictlyWithin(a, b, extra),
	netContains: (a: unknown, b: unknown, ...extra: ReadonlyArray<unknown>): PredicateValue =>
		checks.netContains(a, b, extra),
	netStrictlyContains: (a: unknown, b: unknown, ...extra: ReadonlyArray<unknown>): PredicateValue =>
		checks.netStrictlyContains(a, b, extra),
	netOverlaps: (a: unknown, b: unknown, ...extra: ReadonlyArray<unknown>): PredicateValue =>
		checks.netOverlaps(a, b, extra),
	wall: (t: unknown, zone: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.wall(t, zone, extra)),
	epochDay: (x: unknown, ...extra: ReadonlyArray<unknown>) => plainBy(checks.epochDay(x, extra)),
	dateOfEpochDay: (n: unknown, ...extra: ReadonlyArray<unknown>) =>
		plainBy(checks.dateOfEpochDay(n, extra)),
	singleton: (id: unknown, ...extra: ReadonlyArray<unknown>): ScalarTerm => {
		const checked = checks.singleton(id, extra)
		return scalarTerm(checked.expr, checked.type, {
			column: bitsColumn(checked.roster),
			sql: "bit"
		})
	}
})
