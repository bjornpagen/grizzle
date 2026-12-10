import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Option } from "effect"
import { regexTextMaxBytes } from "#compiler/core/errors.ts"
import type { OpId, ScalarExpr, TableExpr } from "#compiler/ir/expr.ts"
import type {
	Exact,
	Fact,
	FactSource,
	NativeProof,
	OperandPremise,
	OperationProof,
	Precondition,
	PreconditionProof
} from "#compiler/ir/proof.ts"
import {
	type ScalarType,
	baseOf,
	bytesOctets,
	integerTypmodOf,
	octetsOf,
	textOf
} from "#compiler/ir/scalar.ts"
import {
	compareExact,
	insideRange,
	type IntervalPremise,
	ofDigits,
	premiseHas,
	refine
} from "#compiler/scalar/compute/bounds.ts"
import { parseBy } from "#compiler/scalar/compute/cast.ts"
import {
	bucketInRange,
	domainHolds,
	fitRange,
	powerInRange,
	withinClock
} from "#compiler/scalar/compute/lower.ts"
import { nativeHolds } from "#compiler/scalar/compute/native.ts"
import { binaryCoercion, nativeOp } from "#compiler/scalar/compute/registry.ts"
import { domainLevels, tableNumber } from "#compiler/scalar/compute/typing.ts"
import {
	formBytes,
	formSource,
	type LexicalTarget,
	parseTargetOf
} from "#compiler/scalar/lexical.ts"
import { languageIncludes } from "#compiler/scalar/regex/inclusion.ts"
import { numericMaxFractionDigits, numericMaxIntegerDigits } from "#compiler/scalar/values/fault.ts"
import { AnalyzedPatterns } from "#compiler/text/refinement.ts"

/**
 * An operand of a node whose proof the kernel judges, as its premises are grounded in it: its type and what it is, a literal with its value in the bound domain and its text, a parameter, a stored column, or a
 * value computed by an expression.
 */
interface ProofOperand {
	readonly type: ScalarType
	readonly is:
		| {
				readonly kind: "literal"
				readonly number: Exact | "nan" | "infinity" | "-infinity" | undefined
				readonly text: string | undefined
		  }
		| { readonly kind: "param" | "column" | "computed" }
}

/** An expression the kernel reads as an operand: a DAG table's entry, or a live expression. */
type OperandExpr = TableExpr | ScalarExpr

/**
 * Whether a cast keeps its operand's value: the binary coercion, which drops a refinement only, and a cast the registry
 * defines everywhere, a widening (registry.ts Totality `total`).
 */
const keepsValue = (cast: OpId): boolean =>
	cast === binaryCoercion || nativeOp(cast)?.totality.kind === "total"

/**
 * The operand an expression is, as the kernel grounds premises in it (ProofOperand), at its own type: a literal, a
 * parameter, a stored column, read through every cast that keeps its value (keepsValue), the operand `castOperand`
 * names, or a computed value.
 */
const proofOperand = <E extends OperandExpr>(
	e: E,
	castOperand: (cast: E) => E | undefined
): ProofOperand => {
	switch (e.kind) {
		case "literal":
			return {
				type: e.type,
				is: {
					kind: "literal",
					number: tableNumber(e),
					text: e.value.kind === "text" ? e.value.value : undefined
				}
			}
		case "param":
		case "column":
			return { type: e.type, is: { kind: e.kind } }
		case "cast": {
			const inner = keepsValue(e.cast) ? castOperand(e) : undefined
			return inner === undefined
				? { type: e.type, is: { kind: "computed" } }
				: { type: e.type, is: proofOperand(inner, castOperand).is }
		}
		case "value":
		case "op":
		case "domainCast":
		case "cond":
		case "cases":
		case "variant":
		case "closedAt":
		case "closedRow":
		case "closedHas":
		case "call":
			return { type: e.type, is: { kind: "computed" } }
	}
}

/** A node whose proof the kernel judges: its type and its operands in order. */
export interface ProofSite {
	readonly type: ScalarType
	readonly operands: ReadonlyArray<ProofOperand>
}

/**
 * A node as the kernel judges its proof: its type, and its arguments as the operands its premises name, each read
 * through the casts that keep its value, a cast's operand the one `castOperand` names.
 */
export const proofSite = <E extends OperandExpr>(
	type: ScalarType,
	args: ReadonlyArray<E>,
	castOperand: (cast: E) => E | undefined
): ProofSite => ({ type, operands: Arr.map(args, (a) => proofOperand(a, castOperand)) })

/** Whether a literal's value in the bound domain has `fact`: NaN and the infinities are never zero, nor finite. */
const literalHas = (n: Exact | "nan" | "infinity" | "-infinity", fact: Fact): boolean => {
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
 * Whether a fact's source gives `fact` of `operand` (FactSource): a literal's value, a domain level of the operand's type
 * that declares it, or the operand's carrier. A guard's fact is grounded where the operand has values, not here: the
 * reference holds it against every value its operand takes where it evaluates the node (evaluate/premises.ts).
 */
const factGrounded = (operand: ProofOperand, fact: Fact, source: FactSource): boolean => {
	switch (source.kind) {
		case "literal":
			return (
				operand.is.kind === "literal" &&
				operand.is.number !== undefined &&
				literalHas(operand.is.number, fact)
			)
		case "domain":
			return Arr.some(
				domainLevels(operand.type),
				(level) => level.name === source.name && level.facts.includes(fact)
			)
		case "type": {
			const carrier = baseOf(operand.type).carrier
			return (
				fact === "finite" &&
				(carrier === "int2" ||
					carrier === "int4" ||
					carrier === "int8" ||
					carrier === "money" ||
					carrier === "exactInteger" ||
					carrier === "exactMoney" ||
					integerTypmodOf(operand.type) !== undefined)
			)
		}
		case "guard":
			return true
	}
}

/**
 * Whether a premise is true of the operand it names where the node stands, so far as the operand shows it: a checked
 * premise of the operand its `by` names (a literal, a parameter, a written column); a fact by its source (factGrounded);
 * and an interval, a byte bound or a scale of a literal by its own value. A guard's fact, and an interval, a byte bound,
 * a scale or a language of any operand but a literal, are grounded in the values the operand takes: the reference holds
 * each against every value it evaluates the operand to, over the case's rows and parameters (evaluate/premises.ts), the
 * oracle's own reading of the value, never the bound domain's. A premise naming no operand of the node grounds nothing.
 */
const premiseGrounded = (premise: OperandPremise, site: ProofSite): boolean => {
	const operand = site.operands[premise.operand]
	if (operand === undefined) {
		return false
	}
	const { is } = operand
	switch (premise.kind) {
		case "checked":
			switch (premise.by) {
				case "literal":
					return is.kind === "literal"
				case "parameter":
					return is.kind === "param"
				case "write":
					return is.kind === "column"
			}
		case "fact":
			return factGrounded(operand, premise.fact, premise.source)
		case "interval":
			return (
				is.kind !== "literal" ||
				(is.number === "nan"
					? premise.nan
					: is.number !== undefined &&
						typeof is.number !== "string" &&
						compareExact(premise.low, is.number) <= 0 &&
						compareExact(is.number, premise.high) <= 0)
			)
		case "octets":
			return (
				is.kind !== "literal" || (is.text !== undefined && utf8Length(is.text) <= premise.bytes)
			)
		case "scale":
			return (
				is.kind !== "literal" ||
				(is.number !== undefined &&
					typeof is.number !== "string" &&
					fractionDigits(is.number) <= premise.scale)
			)
		case "language":
			return true
	}
}

/** Whether every premise of a proof is true of the operand it names where the node stands (premiseGrounded). */
const grounded = (premises: ReadonlyArray<OperandPremise>, site: ProofSite): boolean =>
	Arr.every(premises, (p) => premiseGrounded(p, site))

/**
 * Whether a proof's premises establish its precondition: the proof kernel, which re-checks the kept proofs a lowering
 * builds (ir/proof.ts PreconditionProof). A fact precondition holds by a premise of that fact on its operand, or by an
 * interval premise on it whose every value has the fact (bounds.ts premiseHas); powerDomain by fact premises of power's
 * sign; integral by a scale premise on its operand at a scale of 0 or below, which the caller's `judge` reads; fits,
 * domain, powerRange, bucketDomain and clock by interval premises the caller's `judge` reads, with the
 * arithmetic scalar/compute/lower.ts writes once for each, fits over the values but NaN and the others over intervals
 * that hold no NaN; lexical by a language premise whose language the judge finds inside the parse's form again, within
 * the form's byte bound where it has one, or a literal it parses; a domain into a regex-refined text with no domain by a language premise whose language it
 * finds inside the target's again; bounded by an octets premise on the operand within regexTextMaxBytes. A proof no
 * premise of the needed kind supports is no proof.
 */
const checkProof = (
	proof: PreconditionProof,
	judge: (precondition: Precondition, premises: PreconditionProof["premises"]) => boolean
): boolean => {
	const p = proof.precondition
	switch (p.kind) {
		case "nonzero":
		case "nonnegative":
		case "finite":
			return Arr.some(
				proof.premises,
				(m) =>
					m.operand === p.operand &&
					((m.kind === "fact" && m.fact === p.kind) ||
						(m.kind === "interval" && premiseHas(m, p.kind)))
			)
		case "integral":
		case "fits":
		case "domain":
		case "language":
		case "powerDomain":
		case "powerRange":
		case "bucketDomain":
		case "lexical":
		case "bounded":
		case "clock":
			return judge(p, proof.premises)
	}
}

/**
 * Whether a node's proof re-derives its precondition from its premises: the proof kernel (checkProof) with each
 * magnitude precondition's arithmetic, the one place it is written (scalar/compute/lower.ts), over the node's type and
 * its first operand's. A domain proof's premises are judged again against the node's own domain when its value's
 * interval is all it has.
 */
const proofHolds = (proof: PreconditionProof, site: ProofSite): boolean =>
	grounded(proof.premises, site) &&
	checkProof(proof, (precondition, premises) => {
		const node = { type: site.type, operand: site.operands[0]?.type }
		/** Whether the literal operand's text parses by `form`, what a parse checked by its literal rests on. */
		const literalParses = (form: LexicalTarget): boolean => {
			const is = site.operands[0]?.is
			return is?.kind === "literal" && is.text !== undefined && parseBy(form, is.text).ok
		}
		const interval = (operand: number) =>
			Option.getOrUndefined(
				Arr.findFirst(
					premises,
					(p): p is IntervalPremise => p.kind === "interval" && p.operand === operand
				)
			)
		const finite = (operand: number) => {
			const p = interval(operand)
			return p === undefined || p.nan ? undefined : p
		}
		switch (precondition.kind) {
			case "integral":
				return Arr.some(
					premises,
					(m) => m.kind === "scale" && m.operand === precondition.operand && m.scale <= 0
				)
			case "fits": {
				const p = interval(0)
				const range = fitRange(node.type)
				return (
					p !== undefined && range !== undefined && insideRange(p.low, p.high, range[0], range[1])
				)
			}
			case "language": {
				const refinement = textOf(node.type)
				if (
					node.type.domain !== undefined ||
					refinement === undefined ||
					typeof refinement === "string"
				) {
					return false
				}
				return Arr.some(
					premises,
					(m: OperandPremise) =>
						(m.kind === "checked" && m.operand === 0) ||
						(m.kind === "language" &&
							m.operand === 0 &&
							languageIncludes(
								{ patterns: m.patterns, octets: m.bytes },
								{ patterns: refinement.patterns, octets: octetsOf(refinement.check) },
								new AnalyzedPatterns()
							) === "included")
				)
			}
			case "domain": {
				if (Arr.some(premises, (p) => p.kind === "checked" && p.operand === 0)) {
					return true
				}
				const p = finite(0)
				return (
					p !== undefined &&
					node.operand !== undefined &&
					domainHolds(
						node.type,
						node.operand,
						refine(
							ofDigits(numericMaxIntegerDigits, numericMaxFractionDigits, {
								infinite: false,
								nan: false
							}),
							{ kind: "within", low: p.low, high: p.high }
						)
					)
				)
			}
			case "powerDomain": {
				const facts = Arr.filter(
					premises,
					(p): p is Extract<OperandPremise, { readonly kind: "fact" }> => p.kind === "fact"
				)
				return (
					Arr.some(facts, (p) => p.fact === "nonnegative" && p.operand === 0) &&
					Arr.some(
						facts,
						(p) =>
							(p.fact === "nonzero" && p.operand === 0) ||
							(p.fact === "nonnegative" && p.operand === 1)
					)
				)
			}
			case "powerRange": {
				const b = finite(0)
				const e = finite(1)
				return (
					b !== undefined &&
					e !== undefined &&
					powerInRange(b.low, b.high, e.low, e.high, node.type)
				)
			}
			case "bucketDomain": {
				const lo = finite(1)
				const hi = finite(2)
				const c = finite(3)
				return (
					lo !== undefined &&
					hi !== undefined &&
					c !== undefined &&
					bucketInRange(lo.low, lo.high, hi.low, hi.high, c.low, c.high)
				)
			}
			case "lexical": {
				const form = parseTargetOf(precondition.form, node.type)
				const octets = form === undefined ? undefined : bytesOctets(formBytes(form))
				return (
					form !== undefined &&
					Arr.some(
						premises,
						(p) =>
							p.operand === 0 &&
							((p.kind === "checked" && p.by === "literal" && literalParses(form)) ||
								(p.kind === "language" &&
									languageIncludes(
										{ patterns: p.patterns, octets: p.bytes },
										{ patterns: [{ source: formSource(form), flags: "u" }], octets },
										new AnalyzedPatterns()
									) === "included"))
					)
				)
			}
			case "bounded":
				return Arr.some(
					premises,
					(p) => p.kind === "octets" && p.operand === 0 && p.bytes <= regexTextMaxBytes
				)
			case "clock": {
				const p = interval(0)
				return p !== undefined && withinClock(p)
			}
			case "nonzero":
			case "nonnegative":
			case "finite":
				return false
		}
	})

/**
 * Whether two preconditions are one: one kind, on one operand where the kind names one, and of one form where it is a
 * parse's.
 */
const samePrecondition = (a: Precondition, b: Precondition): boolean =>
	a.kind === b.kind &&
	("operand" in a && "operand" in b ? a.operand === b.operand : true) &&
	("form" in a && "form" in b ? a.form === b.form : true)

/**
 * Whether an operation's kept proof has one entry for each precondition its overload requires (`required`, the
 * registry's Totality, or a domain cast's domain), in its order, none missing and none besides.
 */
export const proofCovers = (
	proof: OperationProof,
	required: NonEmptyReadonlyArray<Precondition>
): boolean =>
	proof.length === required.length &&
	Arr.every(proof, (p, i) => {
		const precondition = required[i]
		return precondition !== undefined && samePrecondition(p.precondition, precondition)
	})

/**
 * Whether an operation's kept proof proves every precondition its overload requires: it covers them (proofCovers), and
 * each entry is re-derived from its own premises (proofHolds). No precondition stands on another's premises.
 */
export const operationProofHolds = (
	proof: OperationProof,
	required: NonEmptyReadonlyArray<Precondition>,
	site: ProofSite
): boolean => proofCovers(proof, required) && Arr.every(proof, (p) => proofHolds(p, site))

/**
 * Whether a node's native proof re-derives that PostgreSQL's own overload computes its IEEE 754 operation where it
 * stands (ir/proof.ts NativeProof): the node's overload is an IEEE 754 one into a float carrier, and the proof's
 * premises establish it with the arithmetic scalar/compute/native.ts writes once, over the node's type and its first
 * operand's. A native proof on any other overload is no proof.
 */
export const nativeProofHolds = (proof: NativeProof, op: OpId, site: ProofSite): boolean => {
	const totality = nativeOp(op)?.totality
	const carrier = baseOf(site.type).carrier
	const operand = site.operands[0]?.type
	return (
		totality?.kind === "ieee" &&
		(carrier === "float4" || carrier === "float8") &&
		operand !== undefined &&
		grounded(proof.premises, site) &&
		nativeHolds(totality.op, carrier, operand, proof.premises)
	)
}
