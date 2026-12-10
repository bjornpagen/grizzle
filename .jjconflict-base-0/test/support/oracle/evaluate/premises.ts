import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Formatter } from "effect"
import { dayNumber, toCalendarDate } from "#compiler/ir/date.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import type { Exact, Fact, OperandPremise } from "#compiler/ir/proof.ts"
import { baseOf, type RegexRef, type ScalarType } from "#compiler/ir/scalar.ts"
import {
	compareExact,
	exactOf,
	exactOfDecimal,
	exactOfDouble
} from "#compiler/scalar/compute/bounds.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import type { ModelValue } from "#test/support/oracle/evaluate/catalog.ts"

/**
 * A proof's premises judged on the values its operands take where the reference evaluates the node: the ground truth
 * the static kernel (oracle/proof.ts) cannot read off a premise sourced from a guard or stated of an operand that is no
 * literal. Every evaluation of a node that carries a proof, over the case's rows and its parameters' values, holds each
 * of its premises against the value of the operand the premise names, by the oracle's own reading of that value, never
 * the engine's bound analysis: a fact by the value's sign and finiteness, an interval by the value's place between its
 * ends (NaN only where it admits NaN), a byte bound by the text's UTF-8 length, a scale by the value's fraction digits,
 * and a language by the text's membership in each of its patterns. A premise false of a value its operand takes there
 * is a defect of the lowering that stamped it (premiseFault); a checked premise is a value check the write, the bind or
 * the compile makes, which the kernel grounds in the operand it names.
 */

/** A value in the bound domain: exact, a special, or no number at all (a text, a set, a range). */
type BoundNumber = Exact | "nan" | "infinity" | "-infinity" | undefined

/** A value of `type` in the bound domain, as the bound domain reads its carrier: a date by its day number, money by its
 * minor units at scale 2. */
const numberOf = (value: ModelValue, type: ScalarType): BoundNumber => {
	if (baseOf(type).carrier === "date") {
		const date = toCalendarDate(value)
		if (!date.ok) {
			throw new Error(`a date operand's value ${Formatter.format(value)} is no calendar date`)
		}
		return exactOf(BigInt(dayNumber(date.value)), 0)
	}
	if (typeof value === "bigint") {
		return exactOf(value, 0)
	}
	if (typeof value === "number") {
		return Number.isNaN(value)
			? "nan"
			: value === Number.POSITIVE_INFINITY
				? "infinity"
				: value === Number.NEGATIVE_INFINITY
					? "-infinity"
					: exactOfDouble(value)
	}
	if (value instanceof Numeric) {
		const p = value.parts
		return p.kind === "finite" ? exactOfDecimal(value) : p.kind
	}
	if (value instanceof Money) {
		return exactOf(value.minorUnits, 2)
	}
	return undefined
}

/** Whether a number has `fact`: NaN and the infinities are never zero, never finite, and +Infinity and NaN not negative. */
const numberHas = (n: BoundNumber, fact: Fact): boolean => {
	if (n === undefined) {
		return false
	}
	if (typeof n === "string") {
		return fact === "nonzero" || (fact === "nonnegative" && n !== "-infinity")
	}
	switch (fact) {
		case "finite":
			return true
		case "nonzero":
			return n.units !== 0n
		case "nonnegative":
			return n.units >= 0n
	}
}

/** The fraction digits an exact value has, its trailing zeros dropped. */
const fractionDigits = (n: Exact): number => {
	let { units, scale } = n
	while (scale > 0 && units % 10n === 0n) {
		units /= 10n
		scale -= 1
	}
	return Math.max(scale, 0)
}

/**
 * How a language premise's membership is read: by the caller's NFA (the row environment's), or not at all, in a constant
 * expression's evaluation, which reads no regex (catalog.ts constantEnv): a constant's language is its literal's, which
 * the static kernel reads off the literal itself.
 */
type Languages =
	| {
			readonly kind: "member"
			readonly member: (regex: Pick<RegexRef, "patterns">, text: string) => boolean
	  }
	| { readonly kind: "constant" }

/** Whether a premise is true of `value`, its operand's value of `type` where the node is evaluated. */
const premiseHolds = (
	premise: OperandPremise,
	value: ModelValue,
	type: ScalarType,
	languages: Languages
): boolean => {
	switch (premise.kind) {
		case "fact":
			return numberHas(numberOf(value, type), premise.fact)
		case "interval": {
			const n = numberOf(value, type)
			return n === "nan"
				? premise.nan
				: n !== undefined &&
						typeof n !== "string" &&
						compareExact(premise.low, n) <= 0 &&
						compareExact(n, premise.high) <= 0
		}
		case "octets":
			return typeof value === "string" && utf8Length(value) <= premise.bytes
		case "scale": {
			const n = numberOf(value, type)
			return n !== undefined && typeof n !== "string" && fractionDigits(n) <= premise.scale
		}
		case "language":
			return (
				typeof value === "string" &&
				(premise.bytes === undefined || utf8Length(value) <= premise.bytes) &&
				(languages.kind === "constant" || languages.member({ patterns: premise.patterns }, value))
			)
		case "checked":
			return true
	}
}

/** The premises a node's proofs rest on: its operation proof's, every precondition's, or its native proof's. */
const premisesOf = (expr: ScalarExpr): ReadonlyArray<OperandPremise> =>
	"proof" in expr
		? Arr.flatMap(expr.proof, (p) => p.premises)
		: "native" in expr
			? expr.native.premises
			: []

/**
 * The first premise of `expr`'s proofs false of the values its operands take here (`values`, in operand order, `args`
 * their expressions), as a defect's text; none where every premise holds.
 */
export const premiseFault = (
	expr: ScalarExpr,
	args: ReadonlyArray<ScalarExpr>,
	values: ReadonlyArray<ModelValue>,
	languages: Languages
): string | undefined => {
	for (const premise of premisesOf(expr)) {
		const value = values[premise.operand]
		const arg = args[premise.operand]
		if (value === undefined || arg === undefined) {
			return `a ${premise.kind} premise names operand ${premise.operand}, which the node has not`
		}
		if (!premiseHolds(premise, value, arg.type, languages)) {
			return `a ${premise.kind} premise${premise.kind === "fact" ? ` (${premise.fact}, from its ${premise.source.kind})` : ""} is false of operand ${premise.operand}'s value ${Formatter.format(value)}`
		}
	}
	return undefined
}
