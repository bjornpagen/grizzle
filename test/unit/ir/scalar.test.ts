/**
 * Scalar types and their literal and payload grammars (ir/scalar.ts, ir/scalar-shape.ts, ir/expr.ts, ir/carriers.ts,
 * ir/decimal.ts).
 *
 * - Types: every generated type decodes as itself, and a corruption of one, stale or wild, is refused within the type
 *   it breaks. Oracle: universal, decode ∘ build = id, and each rule's refusal under the type's label.
 * - Literals: each type admits exactly the literals it holds, a domain's by its base, and numeric(p, s) exactly the
 *   values it stores unchanged. Oracle: each literal domain restated as a checker.
 * - Domain predicates: any allocation of a predicate normalizes to the one table numbered from the root, and every
 *   predicate broken at one rule is refused. Oracle: the normal form and each rule a table keeps.
 * - Payloads: the IR's money, vector and decimal payload grammars agree with the carriers that write and revive them.
 *   Oracle: the carriers as second implementations.
 *
 * Features: live and every corruption; each literal kind admitted and refused, under a domain; each numeric
 * situation; an allocation normalized and each broken rule; negative and unsigned counts, payloads and non-payloads,
 * one and several components, special values.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import {
	aimed,
	array,
	codePoint,
	element,
	finite,
	type Gen,
	int,
	map,
	oneOf,
	string,
	weighted
} from "@bjornpagen/testing/gen"
import { corrupted, type CorruptedFeature, corruptedFeature } from "@bjornpagen/testing/lsw"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { bigint, float } from "@bjornpagen/testing/values"
import { Array as Arr, Effect, String as Str } from "effect"
import { canonicalTag, encode, everyProperty } from "#compiler/core/canonical.ts"
import { ExprId } from "#compiler/core/ids.ts"
import { isMoneyPayload, isVectorPayload, MoneyText, VectorText } from "#compiler/ir/carriers.ts"
import { DecimalText, isDecimalLike, isDecimalPayload } from "#compiler/ir/decimal.ts"
import { predicateProblems } from "#compiler/ir/expr.ts"
import { decodeScalarType } from "#compiler/ir/scalar-shape.ts"
import { isRefined } from "#compiler/ir/scalar.ts"
import { compareDecimal, Numeric, normalizeNumeric } from "#compiler/scalar/values/decimal.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { Vector } from "#compiler/scalar/values/vector.ts"
import { placeOf, refusalLoc, succeeded } from "#test/support/assert.ts"
import { normalizeExprTable } from "#test/support/fixtures/ir/scalar.ts"
import { fail, scalarTypes } from "#test/support/unit/ir/fixture.ts"
import { scalarTypeGen } from "#test/support/unit/ir/types.ts"
import {
	admits,
	allocated,
	at,
	broken,
	check,
	domainOver,
	decimal,
	floatMax,
	literalAims,
	literalCaseGen,
	type LiteralFeature,
	nonNegative,
	numeric,
	type PredicateCase,
	type PredicateFeature,
	scalarCorruptionAims,
	scalarCorruptions,
	type ScalarRule,
	special,
	spellings,
	texts,
	type TypmodCase,
	type TypmodFeature,
	typmodAims,
	typmodBoundary
} from "#test/unit/ir/scalar.fixtures.ts"

/** The types property's required situations: each one scalarCorruptionAims aims at. */
const scalarCorruptionSituations = Arr.map(scalarCorruptionAims, ([s]) => s)

/** The literals property's required situations: each one literalAims aims at. */
const literalSituations = Arr.map(literalAims, ([s]) => s)

/** The typmod property's required situations: each one typmodAims aims at. */
const typmodSituations = Arr.map(typmodAims, ([s]) => s)

/** A money count of each sign: below zero, and zero or above. */
const moneyAims = [
	["a negative count", bigint(-(2n ** 63n), -1n)],
	["a count of no sign", bigint(0n, 2n ** 63n - 1n)]
] as const satisfies ReadonlyArray<
	readonly [Reached<"a negative count" | "a count of no sign">, Gen<bigint>]
>

/** A count's text, a money payload; a count's digits after a leading zero, no payload. */
const reviverAims = [
	["a payload", map(bigint(-(2n ** 63n), 2n ** 63n - 1n), String)],
	["no payload", map(bigint(1n, 10n ** 17n), (units) => `0${String(units)}`)]
] as const satisfies ReadonlyArray<readonly [Reached<"a payload" | "no payload">, Gen<string>]>

/** A vector of one component, and of two to eight. */
const vectorAims = [
	["one component", array(float(-floatMax, floatMax), { min: 1, max: 1 })],
	["several components", array(float(-floatMax, floatMax), { min: 2, max: 8 })]
] as const satisfies ReadonlyArray<
	readonly [Reached<"one component" | "several components">, Gen<ReadonlyArray<number>>]
>

/**
 * numeric_out's text of an integer, a payload; a special value; an integer's text with the fraction .50, whose trailing
 * fractional zero no payload holds.
 */
const decimalAims = [
	["a payload", map(bigint(-(10n ** 20n), 10n ** 20n), String)],
	["a special value", map(element(["NaN", "Infinity", "-Infinity"]), String)],
	["no payload", map(bigint(-(10n ** 19n), 10n ** 19n), (units) => `${String(units)}.50`)]
] as const satisfies ReadonlyArray<
	readonly [Reached<"a payload" | "a special value" | "no payload">, Gen<string>]
>

/**
 * ScalarType decodes every generated type as itself, and refuses each corruption of one at the type it breaks.
 *
 * Its space is aimed (scalar.fixtures.ts scalarCorruptionAims): a steered case whose turn aims at a pending situation
 * is a fixture type, live or broken at a site of the rule aimed at.
 *
 * @limitKind derived
 * @owner test/unit/ir/scalar.test.ts's types property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 125, a quarter of 500, what its suite stated before it became a property
 *   (test/unit/ir/scalar.test.ts:233 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (corruptionAims, an aim for every feature the corruptions name, each
 *   refused at load where no fixture type holds a site of it), and the runner's turns aim a window's cases at distinct
 *   pending situations (the toolchain's features.ts Turns), so no situation is pending after as many steered cases as
 *   there are situations, where 2000 was the suite's measured coverage count
 */
export const scalarTypeDecodesEveryGeneratedTypeAsItselfAndRefusesEachCorruptionOfOneAtTheTypeItBreaks =
	property.explore(
		aimed(
			(source) => source.draw(corrupted(source.draw(scalarTypeGen), scalarCorruptions)),
			scalarCorruptionAims
		),
		{
			needs: {},
			budget: { floor: 125, steered: scalarCorruptionSituations.length },
			situations: scalarCorruptionSituations satisfies ReadonlyArray<
				Reached<CorruptedFeature<ScalarRule>>
			>,
			check: (_, n: Case<CorruptedFeature<ScalarRule>>) => (c) =>
				Effect.sync(() => {
					n.note(corruptedFeature(c))
					const decoded = decodeScalarType(c.value)
					if (c.kind === "live") {
						assert.deepEqual(succeeded(decoded), c.value)
						return
					}
					const error = fail(decoded)
					assert.equal(error.reason._tag, "MalformedDescription", `${c.rule} at ${c.at}`)
					assert.equal(
						placeOf(refusalLoc(error)).label,
						c.refusal,
						`${c.rule} at ${c.at}: located within the type it breaks`
					)
				}),
			oracle: {
				kind: "universal",
				name: "decode ∘ build = id, and each rule's refusal at the type"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/scalar-shape.ts",
					original: "\tif (typmod.dims > vectorMaxDimensions) {",
					replacement: "\tif (typmod.dims > vectorMaxDimensions + 1) {",
					why: "A vector type one dimension past vectorMaxDimensions decodes; the types property fails."
				}
			]
		}
	)

/**
 * Literals admits exactly the literals each type holds, a domain's by its base.
 *
 * Its space is aimed (scalar.fixtures.ts literalAims): a steered case whose turn aims at a pending situation is a
 * literal of the kind aimed at, at a type that holds it or at one of another carrier, or any literal under a domain.
 *
 * @limitKind derived
 * @owner test/unit/ir/scalar.test.ts's literals property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 750, a quarter of 3000, what its suite stated before it became a property
 *   (test/unit/ir/scalar.test.ts:490 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (literalAims, an aim for every situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations, where 3000 was the suite's measured coverage count
 */
export const literalsAdmitsExactlyTheLiteralsEachTypeHoldsADomainsByItsBase = property.explore(
	aimed(literalCaseGen, literalAims),
	{
		needs: {},
		budget: { floor: 750, steered: literalSituations.length },
		situations: literalSituations satisfies ReadonlyArray<Reached<LiteralFeature>>,
		check:
			(_, c: Case<LiteralFeature>) =>
			([literal, type]) =>
				Effect.sync(() => {
					const want = admits(literal, type)
					c.note(`${literal.kind} ${want ? "admitted" : "refused"}`)
					if (type.domain !== undefined) {
						c.note("under a domain")
					}
					assert.equal(
						check(literal, type) === undefined,
						want,
						`${literal.kind} at ${type.carrier}`
					)
				}),
		oracle: {
			kind: "specification",
			name: "each type's literal domain as a checker, a domain's its base's"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/ir/scalar.test.ts#literalsAdmitsExactlyTheLiteralsEachTypeHoldsADomainsByItsBase:-:b.0.0.1.0.3.0.3.f"
				),
				reason: "a vector of three components at vector(3)",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/ir/scalar.test.ts#literalsAdmitsExactlyTheLiteralsEachTypeHoldsADomainsByItsBase:-:6.0.2.9"
				),
				reason: "storable text at text",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/ir/scalar.test.ts#literalsAdmitsExactlyTheLiteralsEachTypeHoldsADomainsByItsBase:-:7.0.1.8.9.a.7.f.2.3.c.4.d.4.e.5.f.8.a.9.b.0.c.1.d.2.e.3.f.4.a.5.b.0.a"
				),
				reason: "a lowercase uuid at uuid",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/ir/scalar.test.ts#literalsAdmitsExactlyTheLiteralsEachTypeHoldsADomainsByItsBase:-:a.1.2.5.d"
				),
				reason: "a range of int4 endpoints at a range over integer",
				since: "2026-10-29"
			}
		],
		kills: [
			{
				file: "packages/engine/src/ir/expr.ts",
				original: '\t\t\tif (carrier === "float8") {',
				replacement: '\t\t\tif (carrier === "float8" || carrier === "float4") {',
				why: "A float literal of a float4 type is admitted whether or not it is a float32 value; the literals property fails."
			}
		]
	}
)

/**
 * Literals numeric literals under a typmod admits exactly the values numeric(p, s) stores unchanged.
 *
 * Its space is aimed (scalar.fixtures.ts typmodAims): a steered case whose turn aims at a pending situation is a value
 * and typmod built to reach it.
 *
 * @limitKind derived
 * @owner test/unit/ir/scalar.test.ts's typmod property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 500, a quarter of 2000, what its suite stated before it became a property
 *   (test/unit/ir/scalar.test.ts:596 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (typmodAims, an aim for every situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations, where 2000 was the suite's measured coverage count
 */
export const literalsNumericLiteralsUnderATypmodAdmitsExactlyTheValuesNumericPSStoresUnchanged =
	property.explore(
		aimed(
			weighted<TypmodCase>([
				[
					5,
					(source) =>
						[
							source.draw(
								weighted([
									[9, decimal],
									[1, special]
								])
							),
							source.draw(int(1, 14)),
							source.draw(int(-4, 16))
						] as const
				],
				[1, typmodBoundary]
			]),
			typmodAims
		),
		{
			needs: {},
			budget: { floor: 500, steered: typmodSituations.length },
			situations: typmodSituations satisfies ReadonlyArray<Reached<TypmodFeature>>,
			check:
				(_, c: Case<TypmodFeature>) =>
				([text, precision, scale]) =>
					Effect.sync(() => {
						const d = Numeric.of(text)
						const stored = normalizeNumeric(d, { precision, scale })
						const unchanged = stored.ok && compareDecimal(stored.value, d) === 0
						if (scale < 0) {
							c.note("a negative scale")
						}
						if (scale > precision) {
							c.note("a scale above the precision")
						}
						if (text === "NaN" && unchanged) {
							c.note("NaN admitted")
						}
						if (Str.endsWith("Infinity")(text) && !unchanged) {
							c.note("an infinity refused")
						}
						if (unchanged) {
							c.note("a value admitted")
						} else if (!stored.ok) {
							c.note("an overflow refused")
						} else if (!Str.endsWith("Infinity")(text)) {
							c.note("a rounding refused")
						}
						assert.equal(
							at(text, numeric(precision, scale)) === undefined,
							unchanged,
							`${text} as numeric(${precision},${scale})`
						)
					}),
			oracle: {
				kind: "specification",
				name: "numeric(p, s) stores a value unchanged exactly when it needs no rounding at s and fits p digits"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/expr.ts",
					original: "\t\t\treturn units >= 10n ** BigInt(precision)",
					replacement: "\t\t\treturn units > 10n ** BigInt(precision)",
					why: "A numeric literal of exactly 10^p units at numeric(p, s) is admitted; the literals property fails."
				}
			]
		}
	)

/** Domain predicates normalizes any allocation to the one table numbered from the root, and refuses every predicate that breaks a rule. */
export const domainPredicatesNormalizesAnyAllocationToTheOneTableNumberedFromTheRootAndRefusesEveryPredicateThatBreaksARule =
	property.exhaust(
		finite(
			oneOf<PredicateCase>([
				map(spellings, (ids): PredicateCase => ({ kind: "allocated", ids })),
				map(element(broken), ([rule, table]): PredicateCase => ({
					kind: "broken",
					rule,
					table
				}))
			])
		),
		{
			needs: {},
			situations: [
				"an allocation normalized",
				...Arr.map(broken, ([rule]): PredicateFeature => `broken: ${rule}`)
			] satisfies ReadonlyArray<Reached<PredicateFeature>>,
			check: (_, n: Case<PredicateFeature>) => (c) =>
				Effect.sync(() => {
					if (c.kind === "allocated") {
						n.note("an allocation normalized")
						const normal = succeeded(normalizeExprTable(allocated(c.ids)))
						assert.equal(
							succeeded(encode(normal, everyProperty)),
							succeeded(encode(nonNegative, everyProperty))
						)
						assert.deepEqual(predicateProblems(normal, scalarTypes.int8), [])
						const decoded = succeeded(decodeScalarType(domainOver(normal)))
						assert.equal(decoded.domain?.predicate?.root, ExprId("e#0"))
						assert.equal(isRefined(decoded), true)
						return
					}
					n.note(`broken: ${c.rule}`)
					assert.notDeepEqual(predicateProblems(c.table, scalarTypes.int8), [], c.rule)
					assert.equal(
						fail(decodeScalarType(domainOver(c.table))).reason._tag,
						"MalformedDescription",
						c.rule
					)
				}),
			oracle: {
				kind: "specification",
				name: "the normal form numbered from the root, and each rule a predicate table keeps"
			},
			box: "every spelling of the predicate's three entries by distinct identifiers of the pool, and every predicate broken at one rule",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/expr.ts",
					original: `\tfor (const id of dangling) {\n\t\tif (id !== table.root) {\n\t\t\tproblems.push(\`an argument named \${id} in the predicate table\`)\n\t\t}\n\t}\n`,
					replacement: "",
					why: "A domain predicate naming an argument its table lacks is admitted; the domain predicates property fails."
				}
			]
		}
	)

/**
 * Money and vector values agree with the owned Money carrier.
 *
 * Its space is aimed: a steered case aimed at a sign is a count of it.
 *
 * @limitKind derived
 * @owner test/unit/ir/scalar.test.ts's money property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 125, a quarter of 500, what its suite stated before it became a property
 *   (test/unit/ir/scalar.test.ts:902 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (moneyAims, an aim for every situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations, where 100 was the suite's measured coverage count
 */
export const moneyAndVectorValuesAgreeWithTheOwnedMoneyCarrier = property.explore(
	aimed(bigint(-(2n ** 63n), 2n ** 63n - 1n), moneyAims),
	{
		needs: {},
		budget: { floor: 125, steered: moneyAims.length },
		situations: Arr.map(moneyAims, ([s]) => s),
		check: (_, c: Case<"a negative count" | "a count of no sign">) => (units) =>
			Effect.sync(() => {
				c.note(units < 0n ? "a negative count" : "a count of no sign")
				const payload = Money.of(units)[canonicalTag]().payload
				assert.equal(isMoneyPayload(payload), true)
				assert.equal(defined(MoneyText.parse(payload))[canonicalTag]().payload, payload)
				assert.equal<string>(
					succeeded(encode({ m: defined(MoneyText.parse(String(units))) }, everyProperty)),
					`{"m":"~m:${payload}"}`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the IR's money payload grammar beside the Money carrier that wrote it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original: `if (typeof part === "string") {\n\t\treturn \`\${part.length}:\${part}\`\n\t}`,
				replacement: "{}",
				why: `Operator mutant 796b83318f at packages/engine/src/core/identity.ts:173 in encodePart: \`if (typeof part === "string") {   return \`\${part.length}:\${part}\`  }\` becomes \`{}\`; the property fails (the census, lane TESTPOLICY2).`
			}
		]
	}
)

/**
 * Money and vector values agree with the owned Money carrier's reviver.
 *
 * Its space is aimed: a steered case aimed at a payload is a count's text, and at no payload one with a leading zero.
 *
 * @limitKind derived
 * @owner test/unit/ir/scalar.test.ts's reviver property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 250, a quarter of 1000, what its suite stated before it became a property
 *   (test/unit/ir/scalar.test.ts:902 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (reviverAims, an aim for every situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations, where 200 was the suite's measured coverage count
 */
export const moneyAndVectorValuesAgreeWithTheOwnedMoneyCarriersReviver = property.explore(
	aimed(
		oneOf([
			element([
				"0",
				"-1",
				"9223372036854775807",
				"-9223372036854775808",
				"",
				"-",
				"-0",
				"007",
				"1.5",
				"+1",
				" 1",
				"9223372036854775808",
				"1e3"
			]),
			map(bigint(-(10n ** 17n), 10n ** 17n), (units) =>
				units < 0n ? `-0${String(-units)}` : `0${String(units)}`
			),
			string(codePoint(0x20, 0x7e), { min: 0, max: 22 })
		]),
		reviverAims
	),
	{
		needs: {},
		budget: { floor: 250, steered: reviverAims.length },
		situations: Arr.map(reviverAims, ([s]) => s),
		check: (_, c: Case<"a payload" | "no payload">) => (text) =>
			Effect.sync(() => {
				const payload = isMoneyPayload(text)
				c.note(payload ? "a payload" : "no payload")
				assert.equal(payload, Money.fromCanonical(text).ok, text)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the IR's money payload grammar (isMoneyPayload) beside the reviver (Money.fromCanonical)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/carriers.ts",
				original:
					'\tif (digits.length > 1 && digits.startsWith("0")) {\n\t\treturn undefined\n\t}\n',
				replacement: "",
				why: "A money payload with a leading zero is admitted; the payloads property fails."
			}
		]
	}
)

/**
 * Money and vector values agree with the Vector carrier.
 *
 * Its space is aimed: a steered case aimed at a count of components is a vector of that many.
 *
 * @limitKind derived
 * @owner test/unit/ir/scalar.test.ts's vector property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 125, a quarter of 500, what its suite stated before it became a property
 *   (test/unit/ir/scalar.test.ts:989 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (vectorAims, an aim for every situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations, where 100 was the suite's measured coverage count
 */
export const moneyAndVectorValuesAgreeWithTheVectorCarrier = property.explore(
	aimed(array(float(-floatMax, floatMax), { min: 1, max: 8 }), vectorAims),
	{
		needs: {},
		budget: { floor: 125, steered: vectorAims.length },
		situations: Arr.map(vectorAims, ([s]) => s),
		check: (_, c: Case<"one component" | "several components">) => (components) =>
			Effect.sync(() => {
				c.note(components.length === 1 ? "one component" : "several components")
				const vector = Vector.make(Float32Array.from(components), components.length)
				const payload = succeeded(Vector.canonical(vector))[canonicalTag]().payload
				assert.equal(isVectorPayload(payload), true, payload)
				assert.equal(payload, Vector.componentText(vector))
				assert.equal(defined(VectorText.parse(payload))[canonicalTag]().payload, payload)
				assert.equal(succeeded(VectorText.of(vector))[canonicalTag]().payload, payload)
				assert.equal<string>(
					succeeded(encode({ v: succeeded(VectorText.of(vector)) }, everyProperty)),
					`{"v":"~v:${payload}"}`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the IR's vector text (VectorText) beside the Vector carrier's canonical form and component text"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/carriers.ts",
				original: `\t\treturn \`[\${this.components.map(String).join(",")}]\``,
				replacement: `\t\treturn \`[\${this.components.map(String).join(", ")}]\``,
				why: "A vector's text is written with a space after each comma; the payloads property fails."
			}
		]
	}
)

/**
 * Decimals admit only the canonical numeric_out text and the special values, and keep and carry it byte for byte.
 *
 * Its space is aimed: a steered case aimed at a payload is numeric_out's text of a value, at a special value one of
 * them, and at no payload that text with a trailing fractional zero.
 *
 * @limitKind derived
 * @owner test/unit/ir/scalar.test.ts's decimals property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 500, a quarter of 2000, what its suite stated before it became a property
 *   (test/unit/ir/scalar.test.ts:1031 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (decimalAims, an aim for every situation), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations, where 2000 was the suite's measured coverage count
 */
export const decimalsAdmitOnlyTheCanonicalNumericOutTextAndTheSpecialValuesAndKeepAndCarryItByteForByte =
	property.explore(aimed(texts, decimalAims), {
		needs: {},
		budget: { floor: 500, steered: decimalAims.length },
		situations: Arr.map(decimalAims, ([s]) => s),
		check: (_, c: Case<"a payload" | "a special value" | "no payload">) => (text) =>
			Effect.sync(() => {
				assert.equal(isDecimalPayload(text), Numeric.fromCanonical(text).ok, text)
				const d = DecimalText.parse(text)
				if (d === undefined) {
					c.note("no payload")
					return
				}
				c.note(text === "NaN" || Str.endsWith("Infinity")(text) ? "a special value" : "a payload")
				assert.equal(d[canonicalTag]().payload, text)
				assert.equal(isDecimalLike(d), true)
				assert.equal<string>(succeeded(encode({ d }, everyProperty)), `{"d":"~d:${text}"}`)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the IR's decimal payload grammar (isDecimalPayload) beside the reviver (Numeric.fromCanonical)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/decimal.ts",
				original: '\t\t\tif (i === fracStart || text[i - 1] === "0") {',
				replacement: "\t\t\tif (i === fracStart) {",
				why: "A decimal payload with a trailing fractional zero is admitted; the payloads property fails."
			}
		]
	})
