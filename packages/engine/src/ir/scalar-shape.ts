import { sameOrder } from "@bjornpagen/grizzle-text/base/array"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextBounds } from "@bjornpagen/grizzle-text/regex/dfa"
import { matchFlagsRoster, type Patterns } from "@bjornpagen/grizzle-text/regex/parse"
import { floatSpecialNames, presentationTag } from "#compiler/core/canonical.ts"
import { isSha256Text } from "#compiler/core/digest.ts"
import { type CompileError, utf8ByteaMaxBytes } from "#compiler/core/errors.ts"
import { decodedFieldName } from "#compiler/core/field-name.ts"
import { admittedFunctionDigest } from "#compiler/core/fingerprint.ts"
import { functionVolatilities } from "#compiler/core/function.ts"
import {
	type DeclaredName,
	type HeldName,
	nameFaultText,
	parseDeclaredName,
	parseDerivedName
} from "#compiler/core/identity.ts"
import { ExprId, NodeId, ParamId } from "#compiler/core/ids.ts"
import type { NfcProof } from "#compiler/core/text.ts"
import {
	MoneyText,
	type MoneyValue,
	VectorText,
	moneyTag,
	vectorTag
} from "#compiler/ir/carriers.ts"
import { vectorMaxDimensions } from "#compiler/ir/carriers.ts"
import { type CalendarDate, toCalendarDate } from "#compiler/ir/date.ts"
import { DecimalText, type DecimalValue, decimalTag } from "#compiler/ir/decimal.ts"
import {
	type CalledFunction,
	type TermFunction,
	type ColumnRef,
	definedOp,
	type ExprDeps,
	type ExprTable,
	exprPresentation,
	type TypedLiteral,
	OpId,
	partialOp,
	patternTableOf,
	predicateProblems,
	type RangeOpParts,
	rangeOp,
	rangeOpCodes,
	type TableExpr,
	type VariantOp
} from "#compiler/ir/expr.ts"
import {
	admitSpelling,
	diagnosticText,
	matchFlags,
	type PatternValue
} from "#compiler/ir/pattern.ts"
import {
	type Exact,
	type Fact,
	type FactSource,
	factNames,
	factsSorted,
	type NativeProof,
	type OperandIndex,
	type OperandPremise,
	type OperationProof,
	type Precondition,
	type PreconditionProof,
	parseForms
} from "#compiler/ir/proof.ts"
import {
	callPatternTexts,
	type Capability,
	type CapabilitySet,
	type Carrier,
	type NumericBound,
	type NumericTypmod,
	type PatternCheck,
	type ByteaRefinement,
	type PlainType,
	type RegexCheck,
	RegexKey,
	type RegexRef,
	refinedLanguage,
	regexReference,
	inRosterOrder,
	isRosterSubset,
	Roster,
	type ScalarType,
	type RangeCarrier,
	type RangeInfo,
	type TextInfo,
	type TextLanguage,
	type VariantArm,
	type VariantInfo,
	type VariantType,
	type VectorTypmod,
	capabilities,
	carriers,
	isExactValue,
	isNumericValue,
	rangeCarriers,
	rangeEndpointCarriers,
	isRangeEndpointType,
	armFieldsHash,
	capabilitiesOf,
	closedIdCapabilities,
	variantCapabilities
} from "#compiler/ir/scalar.ts"
import { textSearchConfigurations } from "#compiler/ir/search.ts"
import * as S from "#compiler/ir/shape.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import {
	byteaMaxLength,
	numericMaxFractionDigits,
	numericMaxIntegerDigits,
	numericMaxPrecision,
	numericMaxScale,
	numericMinScale,
	numericOwnBound
} from "#compiler/scalar/values/fault.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { type Cidr, type Inet, isCidrText, isInetText } from "#compiler/scalar/values/net.ts"

/**
 * The wire form the decoder reads before the carrier's rules: every meaning-changing field optional, nested
 * descriptors already decoded.
 */
interface WireDomain {
	readonly name: DeclaredName
	readonly base: ScalarType
	readonly predicate: ExprTable | undefined
	readonly facts: ReadonlyArray<Fact>
}

const factShape: S.Shape<Fact> = S.literalsShape(factNames)

/** A domain's facts: distinct, in the one order. */
const factListShape: S.Shape<ReadonlyArray<Fact>> = S.refine(
	S.uniqueArray(factShape, (f) => f, "facts"),
	factsSorted,
	"a domain's facts sorted, each once"
)

interface WireTypmod {
	readonly precision: number | undefined
	readonly scale: number | undefined
	readonly dims: number | undefined
}

interface WireRange {
	readonly endpoint: ScalarType
	readonly width: bigint | undefined
}

/**
 * A refined bytea's refinement (ByteaRefinement): a bound below the most one bytea holds, at which it is bytea's own, and
 * a UTF-8 one's within utf8ByteaMaxBytes.
 */
export const byteaRefinementShape: S.Shape<ByteaRefinement> = S.tagged<ByteaRefinement>()("kind", {
	within: S.struct({
		octets: S.refine(
			S.nonNegativeInteger,
			(n) => n < byteaMaxLength,
			`below ${byteaMaxLength} bytes`
		)
	}),
	utf8: S.struct({
		octets: S.refine(
			S.nonNegativeInteger,
			(n) => n <= utf8ByteaMaxBytes,
			`at most ${utf8ByteaMaxBytes} bytes`
		)
	})
})

const capabilityShape: S.Shape<Capability> = S.literalsShape(capabilities)

const capabilitySetShape: S.Shape<CapabilitySet> = S.refine(
	S.array(capabilityShape),
	(caps) =>
		caps.every((c, i) => {
			const prior = caps[i - 1]
			return prior === undefined || prior < c
		}),
	"a sorted capability set without repeats"
)

const numericBoundShape: S.Shape<NumericBound> = S.refine(
	S.struct({ digits: S.integer, scale: S.nonNegativeInteger }),
	(b) =>
		b.digits >= -numericMaxFractionDigits &&
		b.digits <= numericMaxIntegerDigits &&
		b.scale <= numericMaxFractionDigits,
	`a computed numeric's bound: from ${-numericMaxFractionDigits} to ${numericMaxIntegerDigits} integer digits and at most ${numericMaxFractionDigits} fraction digits`
)

const typmodShape: S.Shape<WireTypmod> = S.structStated(
	{},
	{ precision: S.integer, scale: S.integer, dims: S.positiveInteger },
	{}
)

const textBoundsShape: S.Shape<TextBounds> = S.struct({
	length: S.nonNegativeInteger,
	bytes: S.nonNegativeInteger
})

/** A finite check (ir/scalar.ts finiteCheck): its language's members, each once. */
const finiteCheckShape = S.struct({
	members: S.nonEmptyUniqueArray(S.string, (m) => m, "members"),
	bounds: textBoundsShape
})

const patternRegexShape = S.structStated(
	{ ares: S.nonEmptyArray(S.string) },
	{ bounds: textBoundsShape },
	{}
)

/** A pattern's enforcement as the text analysis chose it (ir/scalar.ts PatternCheck). */
const patternCheckShape: S.Shape<PatternCheck> = S.tagged<PatternCheck>()("kind", {
	finite: finiteCheckShape,
	regex: patternRegexShape
})

/** A refinement's enforcement (ir/scalar.ts RegexCheck): a pattern's, or a byte bound beside one or alone. */
const regexCheckShape: S.Shape<RegexCheck> = S.tagged<RegexCheck>()("kind", {
	finite: finiteCheckShape,
	regex: patternRegexShape,
	octets: S.structStated(
		{ octets: S.nonNegativeInteger, bounds: textBoundsShape },
		{ check: patternCheckShape },
		{}
	)
})

const regexKeyShape = S.branded(RegexKey, S.nonEmptyString)

const statedPatternValue = S.struct({ pattern: S.nonEmptyString, spelling: S.string })

/**
 * A pattern value (ir/pattern.ts PatternValue), admitted again from its spelling (admitSpelling) and its language's
 * key computed again, never taken as stated: a spelling the admission refuses, or a key that is not its spelling's, is
 * refused here, so every pattern value a decode yields is admitted.
 */
export const patternValueShape: S.Shape<PatternValue> = S.plain({
	expected: "a pattern value: its spelling, admitted, and its spelling's language key",
	parse: function* (value, path) {
		const stated = yield* statedPatternValue.parse(value, path)
		const admitted = admitSpelling(stated.spelling)
		if (!admitted.ok) {
			const refusal = admitted.error
			return S.refuseAtPath(
				path,
				refusal.kind === "diagnostic"
					? `a pattern value spelled in grizzle's pattern grammar: ${diagnosticText(refusal.diagnostic, stated.spelling, matchFlags)}`
					: `a pattern value inside PostgreSQL's regex compile space: /${stated.spelling}/${matchFlags} passes its ${refusal.measure.kind} limit`
			)
		}
		return admitted.value.pattern === stated.pattern
			? admitted.value
			: S.refuseAtPath(
					path,
					`a pattern value whose key is its spelling's language key, ${admitted.value.pattern}`
				)
	}
})

/** A text's patterns (ir/scalar.ts Patterns): at least one, each its source and flags. */
export const patternsShape: S.Shape<Patterns> = S.nonEmptyArray(
	S.struct({ source: S.string, flags: S.literalsShape(["u", "su"]) })
)

/** What the text analysis proved of a language's normal form (core/text.ts NfcProof). */
const nfcProofShape: S.Shape<NfcProof> = S.literalsShape(["proved", "unproved"])

const regexRefShape: S.Shape<RegexRef> = S.normalized(
	S.struct({
		patterns: patternsShape,
		key: regexKeyShape,
		check: regexCheckShape,
		nfc: nfcProofShape
	}),
	(r) => regexReference(r.patterns, refinedLanguage(r.key, r.check, r.nfc))
)

/** A text descriptor's analyzed language (ir/scalar.ts TextLanguage), as the text analysis minted it. */
export const textLanguageShape: S.Shape<TextLanguage> = S.tagged<TextLanguage>()("kind", {
	every: S.struct({}),
	refined: S.normalized(
		S.struct({ key: regexKeyShape, check: regexCheckShape, nfc: nfcProofShape }),
		(l) => refinedLanguage(l.key, l.check, l.nfc)
	)
})

/** A text type's refinement (ir/scalar.ts TextInfo): the wildcard, or its regex reference. */
const textInfoShape: S.Shape<TextInfo> = S.unionShape(
	S.literalsShape(["wildcard", "pattern", ...callPatternTexts]),
	regexRefShape
)

/**
 * A declared name, parsed where it is decoded: what a roster names its closed relation by and what names a domain. A
 * declared name is the decoded string itself, so a string that parses is its own decoded form.
 */
const declaredNameShape: S.Shape<DeclaredName> = S.plain({
	expected: "a declared name",
	parse: function* (value, path) {
		const parsed = parseDeclaredName(yield* S.nonEmptyString.parse(value, path))
		return parsed.ok
			? parsed.value
			: S.refuseAtPath(path, `a declared name: ${nameFaultText(parsed.error)}`)
	}
})

/** The scalar type shape, read at each decode (S.ref): a domain's base, a range's endpoint and an arm's fields. */
const typeShape: S.Shape<ScalarType> = S.ref("a scalar type", () => scalarTypeShape)

/**
 * A name a roster holds its closed relation by (ir/scalar.ts Roster `closed`, a HeldName): a declared name, or a name
 * a library derives, of any length (core/identity.ts parseDerivedName, the rule both keep).
 */
const heldNameShape: S.Shape<HeldName> = S.plain({
	expected: "a closed relation's name",
	parse: function* (value, path) {
		const parsed = parseDerivedName(yield* S.nonEmptyString.parse(value, path))
		return parsed.ok
			? parsed.value
			: S.refuseAtPath(path, `a closed relation's name: ${nameFaultText(parsed.error)}`)
	}
})

const rosterParts = S.struct({
	closed: heldNameShape,
	handles: S.nonEmptyUniqueStrings("roster handles")
})

/**
 * A roster as its constructor built it (ir/scalar.ts Roster), whose parts are a declared name and distinct handles,
 * answered as it is: its canonical form is its name and the digest its constructor takes of its handles, so no plain
 * object stands for one.
 */
const rosterShape: S.Shape<Roster> = S.plain({
	expected: "a roster, a closed relation's name and its handles",
	parse: function* (value, path) {
		if (!(value instanceof Roster)) {
			return S.refuseAtPath(path, "a roster, a closed relation's name and its handles")
		}
		yield* rosterParts.parse({ closed: value.closed, handles: value.handles }, path)
		return value
	}
})

const domainShape: S.Shape<WireDomain> = S.structStated(
	{ name: declaredNameShape, base: typeShape, facts: factListShape },
	{ predicate: S.ref("an expression table", () => exprTableShape) },
	{}
)

const rangeShape: S.Shape<WireRange> = S.structStated(
	{ endpoint: typeShape },
	{ width: S.bigint },
	{}
)

/** One arm of a variant: its handle and its fields, each a name and a declared type (ir/scalar.ts VariantArm). */
const variantArmShape: S.Shape<VariantArm> = S.structStated(
	{
		handle: S.nonEmptyString,
		fields: S.array(S.struct({ name: S.nonEmptyString, type: typeShape }))
	},
	{ check: S.ref("an expression table", () => exprTableShape) },
	{}
)

/**
 * A variant (ir/scalar.ts VariantInfo): its declared name, its roster, and its arms, at least one, each of a live handle
 * of the roster, each once, in its handle order (inRosterOrder), each field named apart from the arm's others and from
 * `tag`.
 */
const variantShape: S.Shape<VariantInfo> = S.refine(
	S.struct({
		name: declaredNameShape,
		roster: rosterShape,
		arms: S.nonEmptyArray(variantArmShape)
	}),
	(v) =>
		inRosterOrder(
			v.roster,
			v.arms.map((arm) => arm.handle)
		) &&
		v.arms.every(
			(arm) =>
				new Set(arm.fields.map((f) => f.name)).size === arm.fields.length &&
				arm.fields.every((f) => f.name !== "tag")
		),
	"a variant's arms, each of a handle of its roster, each once in its order, each field named once and never tag"
)

const narrowRange = (carrier: RangeCarrier, range: WireRange): RangeInfo | string => {
	const { endpoint, width } = range
	const want = rangeEndpointCarriers[carrier]
	if (endpoint.carrier !== want || !isRangeEndpointType(endpoint)) {
		return `a ${carrier} range has a ${want} endpoint`
	}
	if (width === undefined) {
		return Object.freeze({ endpoint, width })
	}
	return width > 0n ? Object.freeze({ endpoint, width }) : "a range width is positive"
}

const narrowNumericTypmod = (typmod: WireTypmod): NumericTypmod | string => {
	const { precision, scale } = typmod
	if (typmod.dims !== undefined) {
		return "numeric has no dimensions"
	}
	if (precision === undefined) {
		return scale === undefined
			? "a numeric typmod has a precision"
			: "a numeric scale needs a precision"
	}
	if (scale === undefined) {
		return "a numeric typmod has its scale: numeric(p) is numeric(p, 0)"
	}
	if (precision < 1 || precision > numericMaxPrecision) {
		return `numeric precision lies in 1..${numericMaxPrecision}`
	}
	if (scale < numericMinScale || scale > numericMaxScale) {
		return `numeric scale lies in ${numericMinScale}..${numericMaxScale}`
	}
	return Object.freeze({ precision, scale })
}

const narrowVectorTypmod = (typmod: WireTypmod | undefined): VectorTypmod | string => {
	if (typmod?.dims === undefined) {
		return "a vector type has dimensions"
	}
	if (typmod.dims > vectorMaxDimensions) {
		return `a vector has at most ${vectorMaxDimensions} dimensions`
	}
	if (typmod.precision !== undefined || typmod.scale !== undefined) {
		return "a vector has no precision or scale"
	}
	return Object.freeze({ dims: typmod.dims })
}

/**
 * A descriptor decoded by `shape`, then held to its carrier's rule `rule`: the descriptor, or the first rule it breaks,
 * named in the refusal.
 */
const ruled = <A, B>(shape: S.Shape<A>, rule: (decoded: A) => B | string): S.Shape<B> =>
	S.plain({
		expected: shape.expected,
		parse: function* (value, path) {
			const out = rule(yield* shape.parse(value, path))
			return typeof out === "string"
				? S.refuseAtPath(path, `a consistent scalar type: ${out}`)
				: out
		}
	})

/**
 * A plain type's capabilities as its input states them, which must be the ones its carrier, its roster's order or its
 * arms derive (ir/scalar.ts capabilitiesOf, closedIdCapabilities, variantCapabilities), the one derivation every
 * constructor reads: a stored derived fact, never a claim the input makes.
 */
const derivedCaps = (stated: CapabilitySet, derived: CapabilitySet): CapabilitySet | string =>
	sameOrder(stated, derived)
		? derived
		: `a type's capabilities are the ones its carrier derives, ${derived.join(", ")}; it states ${stated.length === 0 ? "none" : stated.join(", ")}`

/** A plain carrier's descriptor of no field but its capabilities, which its carrier derives. */
const bareCase = (carrier: Carrier) =>
	ruled(S.structStated({ caps: capabilitySetShape }, { domain: S.nothing }, {}), (t) => {
		const caps = derivedCaps(t.caps, capabilitiesOf(carrier))
		return typeof caps === "string" ? caps : { caps, domain: undefined }
	})

/** A range carrier's descriptor: its capabilities and its endpoint and width (narrowRange). */
const rangeCase = (carrier: RangeCarrier) =>
	ruled(
		S.structStated({ caps: capabilitySetShape, range: rangeShape }, { domain: S.nothing }, {}),
		(t) => {
			const caps = derivedCaps(t.caps, capabilitiesOf(carrier))
			const range = narrowRange(carrier, t.range)
			return typeof caps === "string"
				? caps
				: typeof range === "string"
					? range
					: { caps, domain: undefined, range }
		}
	)

/**
 * A plain descriptor, by its carrier, each case holding exactly its carrier's fields (ir/scalar.ts PlainType): any
 * other field is refused as no field of its kind, and its capabilities are its derivation's.
 */
const plainTypeShape: S.Shape<PlainType> = S.tagged<PlainType>()("carrier", {
	int2: bareCase("int2"),
	int4: bareCase("int4"),
	int8: bareCase("int8"),
	numeric: ruled(
		S.structStated(
			{ caps: capabilitySetShape },
			{ typmod: typmodShape, domain: S.nothing, bound: numericBoundShape },
			{}
		),
		(t) => {
			const caps = derivedCaps(t.caps, capabilitiesOf("numeric"))
			if (typeof caps === "string") {
				return caps
			}
			if (t.typmod === undefined) {
				return t.bound === undefined
					? "a numeric type declares its typmod, or a computed one carries its bound"
					: {
							caps,
							typmod: undefined,
							domain: undefined,
							bound: Object.freeze({ digits: t.bound.digits, scale: t.bound.scale })
						}
			}
			if (t.bound !== undefined) {
				return "numeric(p, s) carries its typmod, never a computed bound"
			}
			const typmod = narrowNumericTypmod(t.typmod)
			return typeof typmod === "string" ? typmod : { caps, typmod, domain: undefined }
		}
	),
	float4: bareCase("float4"),
	float8: bareCase("float8"),
	money: bareCase("money"),
	bool: bareCase("bool"),
	uuid: bareCase("uuid"),
	date: bareCase("date"),
	inet: bareCase("inet"),
	cidr: bareCase("cidr"),
	text: ruled(
		S.structStated({ caps: capabilitySetShape, text: textInfoShape }, { domain: S.nothing }, {}),
		(t) => {
			const caps = derivedCaps(t.caps, capabilitiesOf("text"))
			return typeof caps === "string" ? caps : { caps, domain: undefined, text: t.text }
		}
	),
	code: ruled(
		S.structStated(
			{ caps: capabilitySetShape, roster: rosterShape },
			{ domain: S.nothing, only: S.nonEmptyUniqueStrings("handles") },
			{}
		),
		(t) => {
			const caps = derivedCaps(t.caps, closedIdCapabilities(t.roster))
			const { roster, only } = t
			return typeof caps === "string"
				? caps
				: only !== undefined && !isRosterSubset(roster, only)
					? "a closed id's subset holds handles of its roster, each once in its order, short of every handle"
					: { caps, domain: undefined, roster, only }
		}
	),
	bits: ruled(
		S.structStated({ caps: capabilitySetShape, roster: rosterShape }, { domain: S.nothing }, {}),
		(t) => {
			const caps = derivedCaps(t.caps, capabilitiesOf("bits"))
			return typeof caps === "string" ? caps : { caps, domain: undefined, roster: t.roster }
		}
	),
	bytes: ruled(
		S.structStated(
			{ caps: capabilitySetShape },
			{ domain: S.nothing, refinement: byteaRefinementShape },
			{}
		),
		(t) => {
			const caps = derivedCaps(t.caps, capabilitiesOf("bytes"))
			return typeof caps === "string"
				? caps
				: t.refinement === undefined
					? { caps, domain: undefined }
					: { caps, domain: undefined, refinement: t.refinement }
		}
	),
	sha256: bareCase("sha256"),
	range4: rangeCase("range4"),
	range8: rangeCase("range8"),
	rangeDate: rangeCase("rangeDate"),
	vector: ruled(
		S.structStated({ caps: capabilitySetShape, typmod: typmodShape }, { domain: S.nothing }, {}),
		(t) => {
			const caps = derivedCaps(t.caps, capabilitiesOf("vector"))
			const typmod = narrowVectorTypmod(t.typmod)
			return typeof caps === "string"
				? caps
				: typeof typmod === "string"
					? typmod
					: { caps, typmod, domain: undefined }
		}
	),
	tsvector: ruled(
		S.structStated(
			{ caps: capabilitySetShape, configuration: S.literalsShape(textSearchConfigurations) },
			{ domain: S.nothing },
			{}
		),
		(t) => {
			const caps = derivedCaps(t.caps, capabilitiesOf("tsvector"))
			return typeof caps === "string"
				? caps
				: { caps, domain: undefined, configuration: t.configuration }
		}
	),
	exactInteger: ruled(
		S.structStated(
			{ caps: capabilitySetShape, digits: S.nonNegativeInteger },
			{ domain: S.nothing },
			{}
		),
		(t) => {
			const caps = derivedCaps(t.caps, capabilitiesOf("exactInteger"))
			return typeof caps === "string" ? caps : { caps, domain: undefined, digits: t.digits }
		}
	),
	exactMoney: ruled(
		S.structStated(
			{ caps: capabilitySetShape, digits: S.nonNegativeInteger },
			{ domain: S.nothing },
			{}
		),
		(t) => {
			const caps = derivedCaps(t.caps, capabilitiesOf("exactMoney"))
			return typeof caps === "string" ? caps : { caps, domain: undefined, digits: t.digits }
		}
	),
	variant: ruled(
		S.structStated({ caps: capabilitySetShape, variant: variantShape }, { domain: S.nothing }, {}),
		(t) => {
			const caps = derivedCaps(t.caps, variantCapabilities(armFieldsHash(t.variant.arms)))
			if (typeof caps === "string") {
				return caps
			}
			const type: VariantType = Object.freeze({
				carrier: "variant",
				caps,
				domain: undefined,
				variant: t.variant
			})
			const problem = t.variant.arms.flatMap((arm) =>
				arm.check === undefined
					? []
					: predicateProblems(arm.check, type).map((p) => `arm ${arm.handle}'s check: ${p}`)
			)[0]
			return problem ?? { caps, domain: undefined, variant: t.variant }
		}
	)
})

/**
 * A domain's descriptor (ir/scalar.ts DomainType): its carrier and the domain alone, its base holding every other
 * field, so any other field is refused; its base has its carrier and is a value domain a field declares (ir/scalar.ts
 * DomainBase), no computed numeric's narrower bound or exact value, set or bytes; and the predicate's expression rules
 * hold against the base (expr.ts predicateProblems).
 */
const domainTypeShape: S.Shape<ScalarType> = ruled(
	S.struct({ carrier: S.literalsShape(carriers), domain: domainShape }),
	({ carrier, domain }): ScalarType | string => {
		const { base } = domain
		if (base.carrier !== carrier) {
			return "a domain has its base's carrier"
		}
		if (
			isNumericValue(base) &&
			(base.bound.digits !== numericOwnBound.digits || base.bound.scale !== numericOwnBound.scale)
		) {
			return "a domain is over numeric(p, s) or numeric of no typmod at numeric's own limits, never a computed numeric's narrower bound"
		}
		if (isExactValue(base)) {
			return `${base.carrier} is an arithmetic result, never a domain's base`
		}
		if (base.carrier === "bits") {
			return "a set over a roster is never a domain's base"
		}
		if (base.carrier === "bytes") {
			return "bytea is never a domain's base"
		}
		if (base.carrier === "sha256") {
			return "a digest is never a domain's base"
		}
		if (base.carrier === "tsvector") {
			return "a search document is never a domain's base"
		}
		if (base.carrier === "variant") {
			return "a variant is never a domain's base"
		}
		const { name, predicate } = domain
		if (predicate !== undefined) {
			const [problem] = predicateProblems(predicate, base)
			if (problem !== undefined) {
				return `domain ${name}: ${problem}`
			}
		}
		return Object.freeze({
			carrier: base.carrier,
			domain: Object.freeze({ name, base, predicate, facts: domain.facts })
		})
	}
)

/**
 * A scalar type: a domain's descriptor where its input states a domain, a plain one by its carrier otherwise
 * (ir/scalar.ts ScalarType, PlainType | DomainTypes), each holding exactly its own fields; the first broken rule named
 * in the refusal. Decoding is idempotent: each descriptor is rebuilt with its keys in one order (carrier, caps, typmod,
 * domain, text, roster, only, range, digits, bound, configuration, variant), each a constructor's.
 */
export const scalarTypeShape: S.Shape<ScalarType> = S.plain({
	expected: "a consistent scalar type",
	parse: function* (value, path) {
		const statesDomain =
			typeof value === "object" && value !== null && Reflect.get(value, "domain") !== undefined
		return yield* (statesDomain ? domainTypeShape : plainTypeShape).parse(value, path)
	}
})

/** Decodes and checks a descriptor from unknown input (an owned, frozen copy). */
export const decodeScalarType = (value: unknown): Result.Result<ScalarType, CompileError> =>
	S.decodeWith(scalarTypeShape, value, "scalar type")

/**
 * An inet's and a cidr's text, its one form (scalar/values/net.ts), decoded by the admission every value of it is: a
 * text inet_in or cidr_in reads, printed as inet_out or cidr_out prints it, so a text of another spelling of a value is
 * no form of it.
 */
const inetShape: S.Shape<Inet> = S.plain({
	expected: "an inet as inet_out prints it",
	parse: function* (value, path) {
		const text = yield* S.string.parse(value, path)
		return isInetText(text) ? text : S.refuseAtPath(path, "an inet as inet_out prints it")
	}
})

const cidrShape: S.Shape<Cidr> = S.plain({
	expected: "a cidr as cidr_out prints it",
	parse: function* (value, path) {
		const text = yield* S.string.parse(value, path)
		return isCidrText(text) ? text : S.refuseAtPath(path, "a cidr as cidr_out prints it")
	}
})

/** A calendar date's text, its one form (ir/date.ts), decoded by the admission every date is. */
export const calendarDateShape: S.Shape<CalendarDate> = S.plain({
	expected: "a calendar date written YYYY-MM-DD, from 0001-01-01 to 9999-12-31",
	parse: function* (value, path) {
		const date = toCalendarDate(yield* S.string.parse(value, path))
		return date.ok
			? date.value
			: S.refuseAtPath(path, "a calendar date written YYYY-MM-DD, from 0001-01-01 to 9999-12-31")
	}
})

/** A SHA-256 digest's one text (core/sha256.ts sha256Text): a literal's and a Description's. */
export const sha256TextShape: S.Shape<string> = S.refine(
	S.string,
	isSha256Text,
	"a SHA-256 digest's one text, \\x and 64 hex digits"
)

/**
 * An exact decimal, a Description's and the IR's: a Numeric or a DecimalText as itself, and any other value carrying the
 * decimal tag parsed from its payload, which must be exactly a decimal's one text, into a DecimalText. A payload is
 * never trimmed: "1.50" is no decimal's payload and is refused, never read as 1.5, so a decoded decimal spells exactly
 * the payload written, its scale included.
 */
export const decimalValueShape: S.Shape<DecimalValue> = S.canonicalParsed<DecimalValue>(
	{
		tag: decimalTag,
		owns: (value): value is DecimalValue =>
			value instanceof Numeric || value instanceof DecimalText,
		parse: (payload) => DecimalText.parse(payload)
	},
	"an exact decimal (canonical tag d)"
)

/**
 * A money amount, a Description's and the IR's: a Money or a MoneyText as itself, and any other value carrying the money
 * tag parsed from its payload into a MoneyText.
 */
export const moneyValueShape: S.Shape<MoneyValue> = S.canonicalParsed<MoneyValue>(
	{
		tag: moneyTag,
		owns: (value): value is MoneyValue => value instanceof Money || value instanceof MoneyText,
		parse: (payload) => MoneyText.parse(payload)
	},
	"a money amount in minor units (canonical tag m)"
)

/**
 * A vector, a Description's and the IR's: a VectorText as itself, and any other value carrying the vector tag parsed
 * from its payload into a VectorText.
 */
export const vectorValueShape: S.Shape<VectorText> = S.canonicalParsed<VectorText>(
	{
		tag: vectorTag,
		owns: (value): value is VectorText => value instanceof VectorText,
		parse: (payload) => VectorText.parse(payload)
	},
	"a vector of binary32 components (canonical tag v)"
)

export const literalShape: S.Shape<TypedLiteral> = S.tagged<TypedLiteral>()("kind", {
	int: S.struct({ value: S.bigint }),
	numeric: S.struct({
		value: decimalValueShape
	}),
	float: S.struct({ value: S.canonicalFloat }),
	floatSpecial: S.struct({ value: S.literalsShape(floatSpecialNames) }),
	money: S.struct({
		value: moneyValueShape
	}),
	bool: S.struct({ value: S.boolean }),
	text: S.struct({ value: S.string }),
	uuid: S.struct({ value: S.string }),
	sha256: S.struct({ value: sha256TextShape }),
	date: S.struct({ value: calendarDateShape }),
	inet: S.struct({ value: inetShape }),
	cidr: S.struct({ value: cidrShape }),
	handle: S.struct({ handle: S.nonEmptyString }),
	handles: S.struct({ handles: S.array(S.nonEmptyString) }),
	range: S.struct({ start: S.bigint, end: S.bigint }),
	vector: S.struct({
		value: vectorValueShape
	}),
	pattern: S.struct({ value: patternValueShape })
})

const exprIdShape = S.branded(ExprId, S.nonEmptyString)
const nodeIdShape = S.branded(NodeId, S.nonEmptyString)
const paramIdShape = S.branded(ParamId, S.nonEmptyString)

const columnRefShape: S.Shape<ColumnRef> = S.struct({
	node: nodeIdShape,
	name: S.branded(decodedFieldName, S.nonEmptyString)
})

const depsShape: S.Shape<ExprDeps> = S.struct({
	params: S.uniqueIds("parameter ids", S.branded(ParamId, S.nonEmptyString)),
	nodes: S.uniqueIds("node ids", S.branded(NodeId, S.nonEmptyString))
})

/**
 * scalar.ts and this module import each other (a domain predicate is an ExprTable), so the scalar shape is read
 * at each decode (S.ref), never while the modules are evaluated.
 */
const scalarTypeRef = S.ref("a scalar type", () => scalarTypeShape)

/** A range overload decodes to its interned instance. */
const opIdShape: S.Shape<OpId> = S.unionShape(
	S.branded(OpId, S.nonEmptyString),
	S.interned(
		S.struct({
			code: S.literalsShape(rangeOpCodes),
			carrier: S.literalsShape(rangeCarriers)
		}),
		(parts: RangeOpParts) => rangeOp(parts.code, parts.carrier)
	)
)

const exactShape: S.Shape<Exact> = S.struct({ units: S.bigint, scale: S.nonNegativeInteger })

const operandIndexShape: S.Shape<OperandIndex> = S.literalsShape([0, 1, 2, 3])

const preconditionShape: S.Shape<Precondition> = S.tagged<Precondition>()("kind", {
	nonzero: S.struct({ operand: operandIndexShape }),
	nonnegative: S.struct({ operand: operandIndexShape }),
	finite: S.struct({ operand: operandIndexShape }),
	integral: S.struct({ operand: operandIndexShape }),
	fits: S.struct({}),
	domain: S.struct({}),
	language: S.struct({}),
	powerDomain: S.struct({}),
	powerRange: S.struct({}),
	bucketDomain: S.struct({}),
	lexical: S.struct({ form: S.literalsShape(parseForms) }),
	bounded: S.struct({}),
	clock: S.struct({})
})

const factSourceShape: S.Shape<FactSource> = S.tagged<FactSource>()("kind", {
	literal: S.struct({}),
	domain: S.struct({ name: S.nonEmptyString }),
	guard: S.struct({}),
	type: S.struct({})
})

const premiseShape: S.Shape<OperandPremise> = S.tagged<OperandPremise>()("kind", {
	fact: S.struct({ operand: operandIndexShape, fact: factShape, source: factSourceShape }),
	interval: S.struct({
		operand: operandIndexShape,
		low: exactShape,
		high: exactShape,
		nan: S.boolean
	}),
	checked: S.struct({
		operand: operandIndexShape,
		by: S.literalsShape(["literal", "parameter", "write"])
	}),
	language: S.structStated(
		{ operand: operandIndexShape, patterns: patternsShape },
		{ bytes: S.nonNegativeInteger },
		{}
	),
	octets: S.struct({ operand: operandIndexShape, bytes: S.nonNegativeInteger }),
	scale: S.struct({ operand: operandIndexShape, scale: S.integer })
})

const preconditionProofShape: S.Shape<PreconditionProof> = S.struct({
	precondition: preconditionShape,
	premises: S.nonEmptyArray(premiseShape)
})

const proofShape: S.Shape<OperationProof> = S.nonEmptyArray(preconditionProofShape)

const nativeShape: S.Shape<NativeProof> = S.struct({ premises: S.nonEmptyArray(premiseShape) })

/**
 * Every expression has the common fields, its kind's inputs and non-null proof among them in that order, then its
 * kind's own fields, then the common optional ones.
 */
/** A declared function as a call names it (ir/expr.ts CalledFunction): its name, its volatility and its digest. */
/** A called function's fields (CalledFunction), each by its shape: what a call of it carries, beside its own. */
export const calledFunctionFields = {
	name: S.nonEmptyString,
	volatility: S.literalsShape(functionVolatilities),
	definition: S.branded(admittedFunctionDigest, S.nonEmptyString)
} as const satisfies S.ShapesOf<CalledFunction>

/** A function a term calls (ir/expr.ts TermFunction): an immutable or a stable one, never a volatile one. */
const termFunctionShape: S.Shape<TermFunction> = S.struct({
	...calledFunctionFields,
	volatility: S.literalsShape(["immutable", "stable"])
})

const common = <A, N>(args: S.Shape<A>, nonNull: S.Shape<N>) =>
	({
		id: exprIdShape,
		args,
		type: scalarTypeRef,
		nonNull,
		volatility: S.literalsShape(["immutable", "stable"]),
		deps: depsShape
	}) as const
const leaf = S.empty(exprIdShape)
const operand = S.single(exprIdShape)
const strict = S.literalsShape(["strict"])

/** A case of a tagged union as its case decodes it: each variant without the discriminator, which the union adds. */
type CaseFields<E> = E extends unknown ? Omit<E, "kind"> : never

/** An operator defined everywhere and carrying no proof, of a fixed result or of its operands' common type. */
const definedOpShape = S.normalized(
	S.struct({ ...common(S.array(exprIdShape), strict), op: opIdShape }),
	(e) => ({ ...e, op: definedOp(e.op) })
)

/** An outside form as its text holds it: every member but what presents it, which the decoder states (Presented). */
type StatedExpr = TableExpr extends infer E
	? E extends unknown
		? Omit<E, typeof presentationTag>
		: never
	: never

/** An arm of StatedExpr, of kind K. */
type StatedExprOf<K extends TableExpr["kind"]> = Extract<StatedExpr, { readonly kind: K }>

/** The shape of an outside form's text (StatedExpr). */
const statedExprShape: S.Shape<StatedExpr> = S.tagged<StatedExpr>()("kind", {
	column: S.struct({
		...common(leaf, S.literalsShape(["storage", "codec"])),
		column: columnRefShape
	}),
	value: S.struct(common(leaf, S.literalsShape(["storage"]))),
	param: S.struct({
		...common(leaf, S.literalsShape(["codec"])),
		param: paramIdShape,
		role: S.literalsShape(["compare", "write", "emit", "held"])
	}),
	literal: S.struct({ ...common(leaf, S.literalsShape(["literal"])), value: literalShape }),
	op: S.tagged<CaseFields<StatedExprOf<"op">>>()("form", {
		fixed: definedOpShape,
		common: definedOpShape,
		native: S.normalized(
			S.struct({ ...common(S.array(exprIdShape), strict), op: opIdShape, native: nativeShape }),
			(e) => ({ ...e, op: definedOp(e.op) })
		),
		proved: S.normalized(
			S.struct({ ...common(S.array(exprIdShape), strict), op: opIdShape, proof: proofShape }),
			(e) => ({ ...e, op: partialOp(e.op) })
		),
		match: S.normalized(
			S.struct({
				...common(S.array(exprIdShape), strict),
				op: opIdShape,
				patterns: S.nonEmptyArray(patternValueShape)
			}),
			(e) => ({ ...e, op: definedOp(e.op), patterns: patternTableOf(e.patterns) })
		),
		callMatch: S.normalized(
			S.struct({
				...common(S.array(exprIdShape), strict),
				op: opIdShape,
				flags: S.literalsShape(matchFlagsRoster)
			}),
			(e) => ({ ...e, op: definedOp(e.op) })
		)
	}),
	cast: S.tagged<CaseFields<StatedExprOf<"cast">>>()("form", {
		defined: S.normalized(S.struct({ ...common(operand, strict), cast: opIdShape }), (e) => ({
			...e,
			cast: definedOp(e.cast)
		})),
		native: S.normalized(
			S.struct({ ...common(operand, strict), cast: opIdShape, native: nativeShape }),
			(e) => ({ ...e, cast: definedOp(e.cast) })
		),
		proved: S.normalized(
			S.struct({ ...common(operand, strict), cast: opIdShape, proof: proofShape }),
			(e) => ({ ...e, cast: partialOp(e.cast) })
		)
	}),
	domainCast: S.struct({ ...common(operand, strict), proof: proofShape }),
	cond: S.struct(common(S.tripleShape(exprIdShape), S.literalsShape(["cond"]))),
	cases: S.struct({
		...common(S.headAndNonEmpty(exprIdShape), S.literalsShape(["cases"])),
		handles: S.nonEmptyArray(S.nonEmptyString)
	}),
	closedAt: S.struct({
		...common(S.nonEmptyArray(exprIdShape), S.literalsShape(["strict"])),
		relation: S.nonEmptyString,
		field: S.nonEmptyString
	}),
	closedRow: S.struct({
		...common(S.array(exprIdShape), strict),
		relation: S.nonEmptyString
	}),
	closedHas: S.struct({
		...common(S.nonEmptyArray(exprIdShape), strict),
		relation: S.nonEmptyString
	}),
	call: S.refine(
		S.struct({
			...common(S.array(exprIdShape), S.literalsShape(["returned"])),
			function: termFunctionShape,
			params: S.array(scalarTypeShape)
		}),
		(call) => call.params.length === call.args.length,
		"a call passing each argument at its parameter's type, one parameter for each argument"
	),
	variant: S.taggedBy(
		"op",
		S.tagged<VariantOp>()("kind", {
			tag: S.struct({}),
			digest: S.struct({}),
			field: S.struct({ handle: S.nonEmptyString, field: S.nonEmptyString }),
			make: S.struct({ handle: S.nonEmptyString })
		}),
		{
			tag: S.struct(common(operand, strict)),
			digest: S.struct(common(operand, strict)),
			field: S.struct(common(operand, S.literalsShape(["arm"]))),
			make: S.struct(common(S.array(exprIdShape), strict))
		}
	)
})

/**
 * The shape of an expression's outside form, its arguments by identifier: a table entry (ExprTable, dag.ts toTable),
 * its form presenting it (ir/expr.ts Presented).
 */
export const tableExprShape: S.Shape<TableExpr> = S.normalized(statedExprShape, (e): TableExpr =>
	Object.freeze({ ...e, [presentationTag]: exprPresentation })
)

const exprTableShape: S.Shape<ExprTable> = S.struct({
	root: exprIdShape,
	exprs: S.recordShape(tableExprShape, S.nonEmptyString)
})
