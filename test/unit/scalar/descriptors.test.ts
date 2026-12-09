/**
 * The scalar descriptors (scalar/pg.ts, scalar/registry.ts describeField, schema/relation.ts closedId, domains and
 * ranges), each held to its own definition:
 *
 * - descriptor identity and distinct types: two spellings of the pg namespace are two descriptors of two types, and two
 *   descriptors one type exactly when their parts name one; a
 *   descriptor's Description decodes to itself, keys in order. Oracle: the sketches' own parts (test/support/unit/scalar/support.ts), a specification.
 * - typmods: numeric(p, s) and vector(n) admit exactly what PostgreSQL's rules admit, at every integer near their
 *   bounds and every wild argument, and refuse every other argument and arity as MalformedDescription. Oracle:
 *   PostgreSQL's published rules, restated from the published limits (vectorMaxDimensions, the integer carriers'
 *   ranges).
 * - ranges: a range's width is admitted exactly when it is positive and of its endpoint's base type, and a range's
 *   endpoint is one of the range carriers' endpoints.
 * - closed ids: closedId names the roster, keeps the closed relation and its declared handle order, one identity per
 *   roster and another per name; and every forgery of a closed relation, each named by the one rule it breaks, is
 *   refused.
 * - a roster's constructors, closedId, a variant and bit: each reads a JavaScript look-alike's handles once, at its
 *   admission, a closed id's column and a variant's tag's delivering the handles it read; each refuses a forgery by
 *   the rule it breaks, and an argument past its last, at its own label.
 *
 * Features: as each search names them: the spelling and type outcomes, every kind of sketch, admitted and refused,
 * every wild kind, each forgery; for the typmods, each bound and the integer past it (numeric's precision and scale,
 * vector's least and greatest dimensions), drawn from the bounds half the
 * time beside the wide range; for closed ids, one handle and several, two names and one.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { corruptedFeature, drawnFeature, passed, WILD_KINDS } from "@bjornpagen/testing/lsw"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Record as Rec } from "effect"
import type { Column } from "#compiler/core/decoder.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { vectorMaxDimensions } from "#compiler/ir/carriers.ts"
import { decodeDesc } from "#compiler/ir/desc.ts"
import { decodeScalarType } from "#compiler/ir/scalar-shape.ts"
import { capsOf, Roster, rosterOf, sameScalarType, rangeOf } from "#compiler/ir/scalar.ts"
import { bit, closedId, int4, variant } from "#compiler/public/fields.ts"
import { termCarrier } from "#compiler/scalar/compute/term.ts"
import { admitNumericTypmod } from "#compiler/scalar/pg.ts"
import { carrierSql, describeField } from "#compiler/scalar/registry.ts"
import { checkNumericTypmod } from "#compiler/scalar/values/decimal.ts"
import { vector } from "#compiler/scalar/vector.ts"
import { admitVectorDimensions } from "#compiler/scalar/vector.ts"
import { admittedClosedId, closedBuilder } from "#compiler/schema/relation.ts"
import { placeOf, refusalLoc, succeeded, throwsRefused } from "#test/support/assert.ts"
import { fixedRangeDescriptor, rangeDescriptor } from "#test/support/fixtures/descriptors.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import {
	descriptorGen,
	descriptorOf,
	rangeCarrierOf,
	typeKeyOf
} from "#test/support/unit/scalar/support.ts"
import {
	admits,
	boundsReached,
	type ClosedIdFeature,
	closedIdCaseGen,
	descOf,
	described,
	dimensionBounds,
	type EndpointFeature,
	type ForgeryFeature,
	forgedGen,
	forgeries,
	identityOf,
	isInteger,
	type KindFeature,
	keyOrder,
	kindFeatures,
	type NumericTypmodFeature,
	numericTypmodSpace,
	admittedNumericTypmod,
	plainPairGen,
	precisionBounds,
	type RangeWidthFeature,
	scalarOf,
	scaleBounds,
	rangeWidthSpace,
	type RosterConstructor,
	rosterCallGen,
	rosterConstructors,
	shiftingRoster,
	type TypeFeature,
	type TypmodFeature,
	typePairGen,
	type VectorFeature,
	vectorSpace
} from "#test/unit/scalar/descriptors.fixtures.ts"

/** Two spellings of the pg namespace are two descriptors of two types. */
export const twoSpellingsAreTwoDescriptorsOfTwoTypes = property.exhaust(finite(plainPairGen), {
	box: "every pair of the pg namespace's descriptors",
	needs: {},
	situations: ["two types"] satisfies ReadonlyArray<Reached<"two types">>,
	check:
		(_, c: Case<"two types">) =>
		([x, y]) =>
			Effect.sync(() => {
				const a = descriptorOf(x)
				const b = descriptorOf(y)
				const label = `${Formatter.format(x)} and ${Formatter.format(y)}`
				assert.equal(typeKeyOf(x) === typeKeyOf(y), false, `${label}: one type spelled twice`)
				assert.equal(a === b, false, label)
				assert.equal(identityOf(a) === identityOf(b), false, label)
				assert.equal(Object.isFrozen(a), true, label)
				c.note("two types")
			}),
	oracle: {
		kind: "specification",
		name: "the SQL type each spelling names, which the catalog suite holds PostgreSQL to"
	},
	kept: [],
	kills: [
		{
			file: "packages/text/src/regex/ir.ts",
			original: '\t\tif (body.kind === "never") {',
			replacement: '\t\tif (body.kind !== "never") {',
			why: "Operator mutant 2f8934ec20 at packages/text/src/regex/ir.ts:605 in <module>: `===` becomes `!==`; the property fails (the census, lane TESTPOLICY2)."
		}
	]
})

/**
 * Descriptor identity makes two descriptors one type exactly when their parts name one.
 *
 * Budget: its suite's count before the conversion (unit/scalar/distinct-types: 1000 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const descriptorIdentityMakesTwoDescriptorsOneTypeExactlyWhenTheirPartsNameOne =
	property.explore(typePairGen, {
		needs: {},
		situations: ["one type", "two types of one kind", "two types"] satisfies ReadonlyArray<
			Reached<TypeFeature>
		>,
		check:
			(_, c: Case<TypeFeature>) =>
			([x, y]) =>
				Effect.sync(() => {
					const oneType = typeKeyOf(x) === typeKeyOf(y)
					c.note(oneType ? "one type" : x.kind === y.kind ? "two types of one kind" : "two types")
					assert.equal(
						identityOf(descriptorOf(x)) === identityOf(descriptorOf(y)),
						oneType,
						`${Formatter.format(x)} and ${Formatter.format(y)}`
					)
				}),
		oracle: {
			kind: "specification",
			name: "a type is its SQL type, typmod, roster, endpoint, width and domain name"
		},
		budget: { floor: 250, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/values/decimal.ts",
				original:
					"\tif (!isInteger(scale) || scale < numericMinScale || scale > numericMaxScale) {",
				replacement:
					"\tif (!isInteger(scale) || scale >= numericMinScale || scale > numericMaxScale) {",
				why: "Operator mutant (comparison) at packages/engine/src/scalar/values/decimal.ts:510 in checkNumericTypmod: `<` becomes `>=`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * Descriptor identity builds every descriptor's Description through its decoder, and a ScalarType the full decoder makes
 * exactly.
 *
 * Budget: its suite's count before the conversion (unit/scalar/descriptor-decode: 1000 independent cases and 0
 * steered, Vitest at grizzle 4ca3036a).
 */
export const descriptorIdentityBuildsEveryDescriptorsDescriptionThroughItsDecoderAndAScalarTypeTheFullDecoderMakesExactly =
	property.explore(descriptorGen(2), {
		needs: {},
		situations: kindFeatures satisfies ReadonlyArray<Reached<KindFeature>>,
		check: (_, c: Case<KindFeature>) => (sketch) =>
			Effect.sync(() => {
				c.note(sketch.kind)
				const field = descriptorOf(sketch)
				const { desc, scalar } = described(field)
				assert.deepEqual(succeeded(decodeDesc("field", desc)), desc)
				const decoded = succeeded(decodeScalarType(scalar))
				assert.deepEqual(decoded, scalar)
				assert.deepEqual(keyOrder(decoded), keyOrder(scalar))
				assert.equal(Object.isFrozen(field), true)
			}),
		oracle: { kind: "universal", name: "decode ∘ describe = describe, key order kept" },
		budget: { floor: 250, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/scalar-shape.ts",
				original:
					'\t\t\tif (t.bound !== undefined) {\n\t\t\t\treturn "numeric(p, s) carries its typmod, never a computed bound"\n',
				replacement:
					'\t\t\tif (t.bound === undefined) {\n\t\t\t\treturn "numeric(p, s) carries its typmod, never a computed bound"\n',
				why: "A numeric(p, s) descriptor is refused as carrying a computed bound, and a computed numeric is decoded beside one: the property fails (restated from lane CATCH's operator mutant on the decoder's numeric rule)."
			}
		]
	})

/**
 * Typmod validation agrees with the carrier's numeric typmod rule on every integer pair, and refuses every other
 * argument and arity.
 *
 * Budget: its suite's count before the conversion (unit/scalar/descriptors-7239021: 2000 independent cases and 0
 * steered, Vitest at grizzle 4ca3036a).
 */
export const typmodValidationAgreesWithTheCarriersNumericTypmodRuleOnEveryIntegerPairAndRefusesEveryOtherArgumentAndArity =
	property.explore(numericTypmodSpace, {
		needs: {},
		situations: [
			"admitted",
			"refused",
			"arity",
			...Arr.map(WILD_KINDS, (kind): TypmodFeature => `wild ${kind}`),
			...Arr.map(precisionBounds, (bound) => bound.feature),
			...Arr.map(scaleBounds, (bound) => bound.feature)
		] satisfies ReadonlyArray<Reached<NumericTypmodFeature>>,
		check:
			(_, c: Case<NumericTypmodFeature>) =>
			([dp, ds, arity]) =>
				Effect.sync(() => {
					c.note(drawnFeature(dp))
					c.note(drawnFeature(ds))
					const p = passed(dp)
					const s = passed(ds)
					if (arity === 0 || arity === 3) {
						c.note("arity")
					}
					if (arity === 2) {
						for (const feature of [
							...boundsReached(precisionBounds, dp),
							...boundsReached(scaleBounds, ds)
						]) {
							c.note(feature)
						}
					}
					const [precision, scale, extra] =
						arity === 0
							? [undefined, undefined, []]
							: arity === 1
								? [p, undefined, []]
								: arity === 2
									? [p, s, []]
									: [p, s, [1]]
					const expected = arity === 2 ? admittedNumericTypmod(p, s) : undefined
					if (expected === undefined) {
						c.note("refused")
						throwsRefused(() => admitNumericTypmod(precision, scale, extra), "MalformedDescription")
					} else {
						c.note("admitted")
						assert.deepEqual(admitNumericTypmod(precision, scale, extra), expected)
					}
					if (arity === 2 && dp.kind === "live" && ds.kind === "live") {
						assert.equal(checkNumericTypmod(p, s).ok, expected !== undefined)
					}
				}),
		oracle: {
			kind: "specification",
			name: "the numeric typmod rule restated (numericTypmodOf)"
		},
		budget: { floor: 500, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/values/decimal.ts",
				original: '\ttypeof value === "number" && Number.isInteger(value)',
				replacement: '\ttypeof value !== "number" && Number.isInteger(value)',
				why: "Operator mutant (comparison) at packages/engine/src/scalar/values/decimal.ts:496 in isInteger: `===` becomes `!==`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * Typmod validation admits vector dimensions 1-16000 alone, and refuses the rest.
 *
 * Budget: its suite's count before the conversion (unit/scalar/vector-dims: 1000 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const typmodValidationAdmitsVectorDimensions116000AloneAndRefusesTheRest = property.explore(
	vectorSpace,
	{
		needs: {},
		situations: [
			"admitted",
			"refused",
			...Arr.map(WILD_KINDS, (kind): TypmodFeature => `wild ${kind}`),
			...Arr.map(dimensionBounds, (bound) => bound.feature)
		] satisfies ReadonlyArray<Reached<VectorFeature>>,
		check:
			(_, c: Case<VectorFeature>) =>
			([d, extras]) =>
				Effect.sync(() => {
					c.note(drawnFeature(d))
					for (const feature of boundsReached(dimensionBounds, d)) {
						c.note(feature)
					}
					const dimensions = passed(d)
					const extra = Option.match(extras, {
						onNone: (): ReadonlyArray<unknown> => [],
						onSome: (values) =>
							Arr.map(values, (value) => passed<never, never>({ kind: "wild", wild: value }))
					})
					if (
						extra.length === 0 &&
						isInteger(dimensions) &&
						dimensions >= 1 &&
						dimensions <= vectorMaxDimensions
					) {
						c.note("admitted")
						admitVectorDimensions(dimensions, [])
						assert.equal(vector(dimensions).dimensions, dimensions)
					} else {
						c.note("refused")
						throwsRefused(() => admitVectorDimensions(dimensions, extra), "MalformedDescription")
					}
				}),
		oracle: {
			kind: "specification",
			name: "pgvector's dimensions, an integer from 1 to vectorMaxDimensions"
		},
		budget: { floor: 250, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/vector.ts",
				original: "\t\tdimensions > vectorMaxDimensions",
				replacement: "\t\tdimensions > vectorMaxDimensions + 1",
				why: "vector admits one dimension past pgvector's greatest; the typmods property fails."
			}
		]
	}
)

/**
 * Typmod validation admits a positive range width of the endpoint's base type, and refuses the rest.
 *
 * Budget: its suite's count before the conversion (unit/scalar/range-width: 1000 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const typmodValidationAdmitsAPositiveRangeWidthOfTheEndpointsBaseTypeAndRefusesTheRest =
	property.explore(rangeWidthSpace, {
		needs: {},
		situations: [
			"admitted",
			"refused",
			...Arr.map(WILD_KINDS, (kind): TypmodFeature => `wild ${kind}`),
			"endpoint range4",
			"endpoint range8"
		] satisfies ReadonlyArray<Reached<RangeWidthFeature>>,
		check:
			(_, c: Case<RangeWidthFeature>) =>
			([sketch, d, arity]) =>
				Effect.sync(() => {
					const carrier = defined(rangeCarrierOf(sketch), "an endpoint's range carrier")
					const endpoint = descriptorOf(sketch)
					c.note(`endpoint ${carrier}`)
					c.note(drawnFeature(d))
					const width = passed(d)
					if (arity === 3) {
						c.note("refused")
						throwsRefused(() => fixedRangeDescriptor(endpoint, width, 0), "MalformedDescription")
						return
					}
					if (arity === 1) {
						c.note("admitted")
						assert.equal(rangeOf(scalarOf(rangeDescriptor(endpoint)))?.range.width, undefined)
					} else if (
						(typeof width === "number" || typeof width === "bigint") &&
						admits[carrier](width)
					) {
						c.note("admitted")
						assert.equal(
							rangeOf(scalarOf(fixedRangeDescriptor(endpoint, width)))?.range.width,
							BigInt(width)
						)
					} else {
						c.note("refused")
						throwsRefused(() => fixedRangeDescriptor(endpoint, width), "MalformedDescription")
					}
				}),
		oracle: {
			kind: "specification",
			name: "the README's widths: a positive integer within the endpoint's base type"
		},
		budget: { floor: 250, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/subset.ts",
				original:
					'subset.kind === "done" ||\n\t\t\tthis.#configs\n\t\t\t\t.closure(subset.configs, { atStart: subset.initial, atEnd: true })\n\t\t\t\t.some((c) => this.#configs.state(c) === this.nfa.accept)',
				replacement: 'subset.kind === "done"',
				why: "Census mutant 5e0a3b3402 (packages/text/src/regex/subset.ts, SearchSubsets acceptsAtEnd), restated on the counting automaton's configurations: a text accepts only once a match was found before its end, never at its end; the property fails (the census, lane TESTPOLICY2; restated by lane TEXTSPEC)."
			}
		]
	})

/**
 * Range endpoint eligibility admits integer, bigint and domains over them, as int4range and int8range, and refuses
 * every other endpoint.
 *
 * Budget: its suite's count before the conversion (unit/scalar/range-endpoints: 1000 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const rangeEndpointEligibilityAdmitsIntegerBigintAndDomainsOverThemAsInt4rangeAndInt8rangeAndRefusesEveryOtherEndpoint =
	property.explore(descriptorGen(2), {
		needs: {},
		situations: ["range4", "range8", "refused"] satisfies ReadonlyArray<Reached<EndpointFeature>>,
		check: (_, c: Case<EndpointFeature>) => (sketch) =>
			Effect.sync(() => {
				const endpoint = descriptorOf(sketch)
				const expected = rangeCarrierOf(sketch)
				if (expected === undefined) {
					c.note("refused")
					throwsRefused(() => rangeDescriptor(endpoint), "UnsupportedOperation")
					return
				}
				c.note(expected)
				const s = rangeDescriptor(endpoint)
				assert.equal(scalarOf(s).carrier, expected)
				assert.equal(s.sql, carrierSql[expected], "the range's SQL name is its carrier's")
				assert.ok(s.endpoint === endpoint, "the range keeps its endpoint descriptor")
				assert.deepEqual(descOf(s), {
					kind: "range",
					endpoint: descOf(endpoint),
					width: undefined
				})
				assert.ok(capsOf(scalarOf(endpoint)).includes("rangeEndpoint"), "an endpoint")
				const domainTyped = defined(rangeOf(scalarOf(s)), "the range").range.endpoint.domain
				assert.equal(domainTyped?.name, scalarOf(endpoint).domain?.name)
			}),
		oracle: {
			kind: "specification",
			name: "the README's range endpoints: integer or bigint, or a domain over one"
		},
		budget: { floor: 250, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/ir.ts",
				original: "!table.has(node)",
				replacement: "table.has(node)",
				why: "Operator mutant a7c2d982a7 at packages/text/src/regex/ir.ts:304 in folded: `!table.has(node)` becomes `table.has(node)`; the property fails (the census, lane TESTPOLICY2)."
			}
		]
	})

/**
 * ClosedId names the roster, keeps the closed relation, and keeps declared handle order.
 *
 * Budget: its suite's count before the conversion (unit/scalar/closed-id: 100 independent cases and 0 steered, Vitest
 * at grizzle 4ca3036a).
 */
export const closedIdNamesTheRosterKeepsTheClosedRelationAndKeepsDeclaredHandleOrder =
	property.explore(closedIdCaseGen, {
		needs: {},
		situations: [
			"one handle",
			"several handles",
			"two names",
			"one name twice"
		] satisfies ReadonlyArray<Reached<ClosedIdFeature>>,
		check:
			(_, c: Case<ClosedIdFeature>) =>
			({ name, other, handles }) =>
				Effect.sync(() => {
					c.note(handles.length === 1 ? "one handle" : "several handles")
					c.note(other === name ? "one name twice" : "two names")
					const [first, ...rest] = handles
					const listed: Arr.NonEmptyReadonlyArray<string> = [defined(first, "a handle"), ...rest]
					const roster = closedBuilder(name, listed, "ordered", [])
					const field = admittedClosedId(roster)
					assert.equal(field.roster, roster)
					assert.equal(field.sql, carrierSql.code)
					assert.deepEqual(
						descOf(field),
						succeeded(describeField(admittedClosedId(roster), SourceLoc("again", []))).desc
					)
					assert.deepEqual(
						rosterOf(scalarOf(field)),
						Roster.of(parsedName(name), "ordered", listed)
					)
					assert.equal(identityOf(admittedClosedId(roster)), identityOf(field))
					if (other !== name) {
						assert.equal(
							sameScalarType(
								scalarOf(admittedClosedId(closedBuilder(other, listed, "ordered", []))),
								scalarOf(field)
							),
							false
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "the roster of the drawn name and handles, in declared order (Roster.of)"
		},
		budget: { floor: 25, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/scalar.ts",
				original:
					"\ta === b ||\n\t(a.domain === undefined || b.domain === undefined\n\t\t? a.domain === undefined && b.domain === undefined && samePlain(a, b)\n\t\t: a.carrier === b.carrier &&\n\t\t\ta.domain.name === b.domain.name &&\n\t\t\tsameScalarType(a.domain.base, b.domain.base))",
				replacement: "\ttrue",
				why: "Operator mutant (boolean-return) at packages/engine/src/ir/scalar.ts:876 in sameScalarType: `a === b ||\n\t(a.carrier === b.carrier &&\n\t\tsameOrder(a.caps, b.caps) &&\n\t\tsameCon` becomes `true`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * ClosedId refuses anything that is not a closed relation.
 *
 * Budget: its suite's count before the conversion (unit/scalar/closed-id-forgeries: 500 independent cases and 0
 * steered, Vitest at grizzle 4ca3036a).
 */
export const closedIdRefusesAnythingThatIsNotAClosedRelation = property.explore(forgedGen, {
	needs: {},
	situations: [
		"live",
		...Arr.map(forgeries, (f): ForgeryFeature => `wild ${f.rule}`)
	] satisfies ReadonlyArray<Reached<ForgeryFeature>>,
	check: (_, c: Case<ForgeryFeature>) => (forged) =>
		Effect.sync(() => {
			c.note(corruptedFeature(forged))
			if (forged.kind !== "live") {
				throwsRefused(() => admittedClosedId(forged.value), forged.refusal)
				return
			}
			const field = admittedClosedId(forged.value)
			assert.equal(field.roster, forged.value)
			assert.deepEqual(
				rosterOf(scalarOf(field)),
				Roster.of(parsedName(forged.value.name), forged.value.order, forged.value.handles)
			)
		}),
	oracle: {
		kind: "specification",
		name: "the one rule of a closed relation each forgery breaks"
	},
	budget: { floor: 125, steered: 0 },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/core/identity.ts",
			original:
				'\treturn bytes > handleMaxBytes ? Result.err({ kind: "tooLong", bytes }) : Result.ok(handleOf(text))',
			replacement:
				'\treturn bytes <= handleMaxBytes ? Result.err({ kind: "tooLong", bytes }) : Result.ok(handleOf(text))',
			why: "The handle rule's bound inverted (core/identity.ts parseHandle, which a roster's admission reads each handle by): a handle that fits is refused and one past the bound admitted."
		},
		{
			file: "packages/engine/src/scalar/closed-id.ts",
			original: "\tconst stated = rosterOrders.find((o) => o === order)\n",
			replacement: '\tconst stated = rosterOrders.find((o) => o === order) ?? "ordered"\n',
			why: "closedId reads a look-alike of no roster order as an ordered roster's; the forgery of no roster order is admitted."
		}
	]
})

/** The handles a column delivers: a closed id's, none for any other column. */
const deliveredBy = <A>(column: Column<A> | undefined): ReadonlyArray<A> | undefined =>
	column?.kind === "code" ? column.handles : undefined

/**
 * closedId, a variant and bit each read their roster once, at its admission: over a JavaScript look-alike of a closed
 * relation whose handles read otherwise after their first read, each reads them once, and a closed id's column and a
 * variant's tag's deliver the handles admitted, every one in the roster's order or the subset's.
 */
export const aRostersConstructorsReadItsHandlesOnceAndDeliverTheHandlesItsAdmissionRead =
	property.explore(rosterCallGen, {
		needs: {},
		situations: rosterConstructors satisfies ReadonlyArray<Reached<RosterConstructor>>,
		check: (_, c: Case<RosterConstructor>) => (call) =>
			Effect.sync(() => {
				c.note(call.constructor)
				const { roster, reads } = shiftingRoster(call.live)
				const every = Roster.of(
					parsedName(call.live.name),
					call.live.order,
					call.live.handles
				).handles
				const first = defined(every[0], "a roster's first handle")
				/** The handles a variant over the look-alike whose arms name `held` delivers at its tag. */
				const tagOf = (held: ReadonlyArray<string>) => {
					const V = variant(
						"Shifty",
						roster,
						trusted<Readonly<Record<string, { readonly value: typeof int4 }>>>(
							Rec.fromEntries(Arr.map(held, (handle) => [handle, { value: int4 }] as const))
						)
					)
					return deliveredBy(termCarrier(V.tag(V.make(first, { value: 1 })))?.column)
				}
				switch (call.constructor) {
					case "closedId":
						assert.deepEqual(
							deliveredBy(closedId(roster).column),
							every,
							"a closed id's column delivers every handle its admission read, in the roster's order"
						)
						break
					case "closedId of a subset":
						assert.deepEqual(
							deliveredBy(closedId(roster, { only: [first] }).column),
							[first],
							"a closed id of a subset's column delivers the subset's handles"
						)
						break
					case "variant":
						assert.deepEqual(
							tagOf(every),
							every,
							"a variant's tag of every handle delivers every handle its admission read"
						)
						break
					case "variant of a subset":
						assert.deepEqual(
							tagOf([first]),
							[first],
							"a variant's tag delivers the handles its arms name"
						)
						break
					case "bit":
						assert.equal(bit(roster).roster, roster, "a set holds the roster it was given")
						break
				}
				assert.equal(
					reads(),
					1,
					"the constructor reads the roster's handles once, at its admission"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the roster of the look-alike's first handles, in its order (Roster.of), the subset's, and one read"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/closed-id.ts",
				original: "parts.only ?? parts.roster.handles",
				replacement: 'parts.only ?? Reflect.get(Object(closed), "handles")',
				why: "A closed id's column reads the caller's roster's handles again after its admission: a look-alike's later handles, which no admission read."
			},
			{
				file: "packages/engine/src/schema/variant.ts",
				original:
					"\t\tparts.arms.length === handles.length ? handles : parts.arms.map((arm) => arm.handle)\n",
				replacement:
					'\t\tReflect.get(Object(roster), "handles").filter((handle: string) => parts.arms.some((arm) => arm.handle === handle))\n',
				why: "A variant's tag column reads the caller's roster's handles again after its admission and keeps those its arms name: a look-alike's later handles, which no admission read."
			}
		]
	})

/** A constructor as a JavaScript caller calls it: each argument as passed, of whatever type. */
const asCalled = (
	constructor: (...args: never) => unknown,
	...args: ReadonlyArray<unknown>
): unknown => Reflect.apply(constructor, undefined, args)

/**
 * bit and a variant admit their roster as closedId does, each refusal at its own label, and refuse an argument past
 * their last: a forgery of a closed relation is refused by the one rule it breaks at `closedId`, `bit` and
 * `variant(Forged)`; a closed relation is admitted, each descriptor's Description naming it, and with an argument past
 * the last refused as malformed at the same label.
 */
export const everyRostersConstructorAdmitsItsRosterAtItsOwnLabelAndNoArgumentPastItsLast =
	property.explore(forgedGen, {
		needs: {},
		situations: [
			"live",
			...Arr.map(forgeries, (f): ForgeryFeature => `wild ${f.rule}`)
		] satisfies ReadonlyArray<Reached<ForgeryFeature>>,
		check: (_, c: Case<ForgeryFeature>) => (forged) =>
			Effect.sync(() => {
				c.note(corruptedFeature(forged))
				const arms =
					forged.kind === "live"
						? { [defined(forged.value.handles[0], "a roster's handle")]: { value: int4 } }
						: {}
				const past = "past the last"
				const calls: ReadonlyArray<{
					readonly label: string
					readonly call: () => unknown
					readonly past: () => unknown
				}> = [
					{
						label: "closedId",
						call: () => asCalled(closedId, forged.value, undefined),
						past: () => asCalled(closedId, forged.value, undefined, past)
					},
					{
						label: "bit",
						call: () => asCalled(bit, forged.value),
						past: () => asCalled(bit, forged.value, past)
					},
					{
						label: "variant(Forged)",
						call: () => asCalled(variant, "Forged", forged.value, arms, undefined),
						past: () => asCalled(variant, "Forged", forged.value, arms, undefined, past)
					}
				]
				for (const call of calls) {
					if (forged.kind !== "live") {
						assert.deepEqual(
							placeOf(refusalLoc(throwsRefused(call.call, forged.refusal))),
							{ label: call.label, path: [] },
							`${call.label} refuses a forgery by the rule it breaks, at its own label`
						)
						continue
					}
					const desc = descOf(call.call())
					assert.ok(
						(desc.kind === "closedId" || desc.kind === "bit" || desc.kind === "variant") &&
							desc.roster === forged.value.name,
						`${call.label} admits a closed relation, its Description naming it`
					)
					assert.deepEqual(
						placeOf(refusalLoc(throwsRefused(call.past, "MalformedDescription"))),
						{ label: call.label, path: [] },
						`${call.label} refuses an argument past its last as malformed, at its own label`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the one rule of a closed relation each forgery breaks, refused at the constructor's own label"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/relation.ts",
				original:
					'\tif (extra.length > 0) {\n\t\tthrow malformed("bit", "bit(roster): one argument")\n',
				replacement: '\tif (false) {\n\t\tthrow malformed("bit", "bit(roster): one argument")\n',
				why: "bit admits an argument past its roster, which a JavaScript caller alone writes, and drops it."
			},
			{
				file: "packages/engine/src/schema/relation.ts",
				original: '\tconst admitted = closedRosterOf(roster, "bit")\n',
				replacement: '\tconst admitted = closedRosterOf(roster, "closedId")\n',
				why: "bit refuses a forged roster under closedId's label, not its own."
			},
			{
				file: "packages/engine/src/schema/variant.ts",
				original: "\tif (extra.length > 0) {\n",
				replacement: "\tif (false) {\n",
				why: "A variant admits an argument past its checks, which a JavaScript caller alone writes, and drops it."
			},
			{
				file: "packages/engine/src/schema/variant.ts",
				original: "\tconst admitted = closedRosterOf(roster, loc.label)\n",
				replacement: '\tconst admitted = closedRosterOf(roster, "closedId")\n',
				why: "A variant refuses a forged roster under closedId's label, not its own."
			}
		]
	})
