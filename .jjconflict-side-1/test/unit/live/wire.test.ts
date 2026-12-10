/**
 * The wire's one table (live/wire.ts carrierWire): each carrier's JSON Schema, encode, exact parse and trusting decode
 * agree, over drawn specs of every carrier and drawn values of each spec's type.
 *
 * - Codec output: every value of a spec's type encodes to JSON its schema admits, as its one form does (a float as it
 *   is, -0 spelled by its word; a vector component's one zero, -0 as 0), which the parse reads back as that one form and
 *   the decode converts back to it. Oracle: the schema, judged by the validator the CLI generator pins
 *   (test/support/openapi/validator.ts), and the value's one form, compared by live/key.ts sameValue (Object.is).
 * - Exactness: over JSON near a value's spelling (one edit of its encoding, or a JSON value of another kind), the parse
 *   reads nothing its schema refuses, and every JSON its schema admits that the parse refuses is refused as one of the
 *   gaps that schema lists (`x-grizzle-gaps`), each named as its fault is (wireFaults, schemaGaps). Oracle: the schema
 *   and its enumerated gaps, the specification of what the wire's parse takes.
 * - The host door: the wire's parse reads exactly what the host door (scalar/values/identity.ts parseValue, every
 *   caller's value's one door) reads: every value of a type the host door reads, its one form unchanged, the wire reads
 *   back from its JSON as that one form, and every JSON the wire reads, the host door reads, its one form unchanged.
 *   Oracle: a differential with parseValue.
 * - Built of its digit count: an exact integer's schema of any digit count, 131072 (numeric's integer digits) among
 *   them, is built of the count alone, spelling no bound's value (regex/words.ts naturals, which reads a bound's digits:
 *   10^131072 - 1 spelled took 30 ms a leaf, 172 s of a 514 s generate of qti-pie's ledger result composition at grizzle
 *   6c5a8bd1, lane GENPERF). Oracle: the counted calls (kernel/calls.ts callCounts).
 *
 * Features: every carrier, a numeric under a typmod and a computed numeric, a negative scale, a scale past the
 * precision, zero of a numeric below one, NaN and the infinities of a float, a fixed-width range, a set of handles, a
 * negative zero, a JSON refused by schema and parse alike, a JSON a schema admits and the parse refuses as a gap.
 *
 * Kept: the live test phase's counterexamples at 729f76a6, a vector holding a -0 component, which the oracle compared
 * by Object.is to the 0 the wire spells it as; and at 9ef5c380, zero of a computed numeric below one and "0" read as a
 * numeric(1, 2), whose parse raised 10 to a negative power.
 */
import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Exit, Formatter } from "effect"
import { sameValue } from "#compiler/live/key.ts"
import {
	decodeScalar,
	encodeGiven,
	encodeScalar,
	parseScalar,
	scalarSchema
} from "#compiler/live/wire.ts"
import { parseValue } from "#compiler/scalar/values/identity.ts"
import { succeeded } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { schemaAdmits } from "#test/support/openapi/validator.ts"
import { writtenCarriers } from "#test/support/unit/codec/wild.fixtures.ts"
import {
	carrierSpecOf,
	caseSpace,
	type Feature,
	featuresOf,
	gapsOf,
	hostForm,
	isFault,
	nearCaseGen,
	offValuesOf,
	oneForm
} from "#test/unit/live/wire.fixtures.ts"

/** The situations the codec property must reach: each carrier, and each edge of a numeric, a float, a range and a set. */
const wireSituations: Arr.NonEmptyReadonlyArray<Feature> = [
	...Arr.map(writtenCarriers, (carrier): Feature => `the carrier ${carrier}`),
	"a numeric under a typmod",
	"a computed numeric",
	"a negative scale",
	"a scale past the precision",
	"zero of a numeric below one",
	"a float's NaN or infinity",
	"a fixed-width range",
	"a set of handles",
	"a negative zero"
]

/**
 * The wire's one table encodes every value of a type to JSON its schema admits, which the parse and the decode read
 * back.
 *
 * Budget: its rotating stream runs its suite's 1500 independent cases from before the conversion
 * (unit/live/wire-codec, Vitest at grizzle 4ca3036a); its space is aimed at each of its situations (caseSpace), so its
 * steered phase is one case per situation, derived.
 */
export const theWiresOneTableEncodesEveryValueOfATypeToJSONItsSchemaAdmitsWhichTheParseAndTheDecodeReadBack =
	property.explore(caseSpace, {
		needs: {},
		situations: wireSituations satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: Case<Feature>) => (c) =>
			Effect.gen(function* () {
				notes.noteAll(featuresOf(c))
				const json = encodeScalar(c.spec, c.value)
				const schema = scalarSchema(c.spec)
				const admitted = yield* schemaAdmits(schema, json, 0)
				assert.ok(
					admitted,
					`the schema ${Formatter.format(schema)} admits ${Formatter.format(json)}`
				)
				const parsed = succeeded(
					parseScalar(c.spec, json),
					`the parse reads ${Formatter.format(json)}`
				)
				assert.ok(
					sameValue(json, encodeScalar(c.spec, oneForm(c.value))),
					"the value encodes as its one form does, -0 as 0"
				)
				assert.ok(sameValue(parsed, oneForm(c.value)), "the parse reads back the value's one form")
				assert.ok(
					sameValue(decodeScalar(c.spec, json), oneForm(c.value)),
					"the decode converts back the value's one form"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the carrier's JSON Schema, judged by the pinned validator, and the value itself by its one form"
		},
		budget: { floor: 375, steered: wireSituations.length },
		kept: [
			{
				token: ReplayToken(
					"test/unit/live/wire.test.ts#theWiresOneTableEncodesEveryValueOfATypeToJSONItsSchemaAdmitsWhichTheParseAndTheDecodeReadBack:-:j.5.1.0.1.1.1.0.1.0.1.0.1.0"
				),
				reason:
					"a vector holding a -0 component, spelled and read back as 0 (wire-codec, live test phase 729f76a6)",
				since: "2026-11-11"
			},
			{
				token: ReplayToken(
					"test/unit/live/wire.test.ts#theWiresOneTableEncodesEveryValueOfATypeToJSONItsSchemaAdmitsWhichTheParseAndTheDecodeReadBack:-:3.0.2.0"
				),
				reason:
					"zero of a computed numeric below one, whose parse raised 10 to a negative power (wire-codec, live test phase 9ef5c380)",
				since: "2026-11-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/live/wire.ts",
				original: "\t\tschema: () => spelled(integers(int8Min, int8Max)),",
				replacement:
					'\t\tschema: () => ({ type: "integer", minimum: Number(int8Min), maximum: Number(int8Max) }),',
				why: "int8's schema is a JSON integer, its values still strings."
			},
			{
				file: "packages/engine/src/live/wire.ts",
				original: "\t\tencode: (value) => Array.from(value, (x) => (x === 0 ? 0 : x)),",
				replacement: "\t\tencode: (value) => Array.from(value, (x) => x),",
				why: "A vector's -0 component is spelled as -0."
			}
		]
	})

/**
 * A caller's value is read by its carrier's `given` and encoded as the server's encode writes it, and a value off the
 * type's host values is refused as its fault, never thrown: a handle no spelling holds, a variant of other members,
 * bytes over a detached buffer and a value of another host type.
 *
 * Budget: the codec property's, over its space (caseSpace), whose steered phase is one case per situation it aims at,
 * and its floor.
 */
export const aCallersValueIsReadByItsCarriersGivenAndEncodedAsTheServersEncodeWritesItAndAValueOffTheTypeIsRefusedAsItsFaultNeverThrown =
	property.explore(caseSpace, {
		needs: {},
		situations: [
			...Arr.map(writtenCarriers, (carrier): Feature => `the carrier ${carrier}`),
			"a caller's value its spelling's handles hold not",
			"a caller's variant of other members than its arm's",
			"a caller's bytes over a detached buffer",
			"a caller's value of another host type"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: Case<Feature>) => (c) =>
			Effect.gen(function* () {
				notes.note(`the carrier ${c.spec.carrier}`)
				assert.deepEqual(
					encodeGiven(c.spec, c.value),
					{ ok: true, value: encodeScalar(c.spec, c.value) },
					`a caller's ${Formatter.format(c.value)} encodes as the server's encode writes it`
				)
				for (const off of offValuesOf(c.spec, c.value)) {
					notes.note(off.feature)
					const given = yield* Effect.exit(Effect.sync(() => encodeGiven(c.spec, off.value)))
					assert.ok(
						Exit.isSuccess(given),
						`a caller's ${Formatter.format(off.value)} is refused, never thrown: ${Formatter.format(given)}`
					)
					assert.deepEqual(
						Exit.isSuccess(given) ? given.value : undefined,
						{ ok: false, error: off.fault },
						`a caller's ${Formatter.format(off.value)} is refused as ${off.fault}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the server's encode of the value, and the fault each value off the type's host values is"
		},
		budget: { floor: 375, steered: wireSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/live/wire.ts",
				original: "\t\t\t\t? handlesOf(Array.from<unknown>(value), spec.handles)\n",
				replacement: "\t\t\t\t? Result.ok(new Set(Array.from(value).map(String)))\n",
				why: "A set's given reads any texts as its handles, as its is check did: a handle outside its roster passes and its encode drops it, unheard."
			},
			{
				file: "packages/engine/src/live/wire.ts",
				original: "\tgiven: (value, spec) => variantOf(value, spec.arms, givenScalar)",
				replacement:
					'\tgiven: (value) => (isPlainRecord(value) && typeof value["tag"] === "string" ? Result.ok(value) : Result.err("json"))',
				why: "A variant's given reads any tagged record, as its is check did: its encode meets a tag no arm holds and throws a defect."
			},
			{
				file: "packages/engine/src/live/wire.ts",
				original:
					"\tvalue instanceof Uint8Array && value.buffer instanceof ArrayBuffer && !value.buffer.detached",
				replacement: "\tvalue instanceof Uint8Array && value.buffer instanceof ArrayBuffer",
				why: "Bytes over a detached buffer pass, as they did, and their encode's toBase64 throws."
			}
		]
	})

/**
 * The wire's one table parses nothing its schema refuses, and refuses what its schema admits only as one of the
 * schema's gaps.
 *
 * Budget: its suite's count before the conversion (unit/live/wire-exact: 3000 independent cases and 0 steered, Vitest
 * at grizzle 4ca3036a).
 */
export const theWiresOneTableParsesNothingItsSchemaRefusesAndRefusesWhatItsSchemaAdmitsOnlyAsOneOfTheSchemasGaps =
	property.explore(nearCaseGen, {
		needs: {},
		situations: [
			...Arr.map(writtenCarriers, (carrier): Feature => `the carrier ${carrier}`),
			"a JSON refused by schema and parse alike",
			"a JSON the schema admits and the parse refuses as a gap"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: Case<Feature>) => (c) =>
			Effect.gen(function* () {
				notes.note(`the carrier ${c.spec.carrier}`)
				const schema = scalarSchema(c.spec)
				const admitted = yield* schemaAdmits(schema, c.near, 0)
				const parsed = parseScalar(c.spec, c.near)
				if (parsed.ok) {
					assert.ok(
						admitted,
						`the parse reads ${Formatter.format(c.near)}, which ${Formatter.format(schema)} refuses`
					)
					return
				}
				assert.ok(isFault(parsed.error), `the parse's refusal ${parsed.error} is a WireFaultKind`)
				if (!admitted) {
					notes.note("a JSON refused by schema and parse alike")
					return
				}
				const gaps = gapsOf(schema)
				assert.ok(
					Arr.some([...gaps], (gap) => gap === parsed.error),
					`the schema admits ${Formatter.format(c.near)}, which the parse refuses as ${parsed.error}, no gap of ${Arr.join([...gaps], ", ")}`
				)
				notes.note("a JSON the schema admits and the parse refuses as a gap")
			}),
		oracle: {
			kind: "specification",
			name: "the carrier's JSON Schema and the gaps it lists, the language the wire's parse takes"
		},
		budget: { floor: 750, steered: 0 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/live/wire.test.ts#theWiresOneTableParsesNothingItsSchemaRefusesAndRefusesWhatItsSchemaAdmitsOnlyAsOneOfTheSchemasGaps:-:3.1.i.1.j.1.2.0.0.0.7.0"
				),
				reason:
					'"0" read as a numeric(19, 20), whose parse raised 10 to a negative power (wire-exact, live test phase 9ef5c380)',
				since: "2026-11-11"
			}
		],
		kills: [
			{
				file: "packages/text/src/regex/print.ts",
				original: "\tintervals: (set) => set,",
				replacement: "\tintervals: printableIntervals,",
				why: "The ECMA dialect closes the surrogate gap as the ARE does: the text schema admits a lone surrogate, which the parse refuses as text and no gap names."
			},
			{
				file: "packages/engine/src/live/pattern.ts",
				original: '\tdigits >= 1 ? b.alt([literal("0"), leading(b, digits - 1)]) : literal("0")',
				replacement: '\tdigits >= 1 ? b.alt([literal("0"), leading(b, digits)]) : literal("0")',
				why: "A decimal's schema admits one integer digit more than its type holds, which the parse refuses as range and no gap names."
			},
			{
				file: "packages/engine/src/ir/date.ts",
				original: "\tif (days === undefined || day < 1 || day > days) {",
				replacement: "\tif (days === undefined || day < 1 || day <= days) {",
				why: "Operator mutant (comparison) at packages/engine/src/ir/date.ts:102 in toCalendarDate: `>` becomes `<=`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * The wire's one table parses to exactly what the host door parses: every value it reads the host door reads
 * unchanged, and every value of a type reads back from its JSON.
 *
 * Budget: its suite's count before the conversion (unit/live/wire-host-door: 2000 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const theWiresOneTableParsesToExactlyWhatTheHostDoorParsesEveryValueItReadsTheHostDoorReadsUnchangedAndEveryValueOfATypeReadsBackFromItsJSON =
	property.explore(nearCaseGen, {
		needs: {},
		situations: Arr.map(
			writtenCarriers,
			(carrier): Feature => `the carrier ${carrier}`
		) satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: Case<Feature>) => (c) =>
			Effect.sync(() => {
				notes.note(`the carrier ${c.spec.carrier}`)
				const door = carrierSpecOf(c.spec)
				const own = succeeded(parseValue(door, c.value), "the host door reads a value of the type")
				assert.ok(
					sameValue(oneForm(hostForm(own)), oneForm(c.value)),
					"the host door reads the value, its one form unchanged"
				)
				const back = succeeded(
					parseScalar(c.spec, encodeScalar(c.spec, c.value)),
					"the wire reads its JSON"
				)
				assert.ok(
					sameValue(back, oneForm(hostForm(own))),
					"the wire reads back the one form of the value the host door reads"
				)
				const parsed = parseScalar(c.spec, c.near)
				if (!parsed.ok) {
					return
				}
				const host = succeeded(
					parseValue(door, parsed.value),
					`the host door reads what the wire read of ${Formatter.format(c.near)}`
				)
				assert.ok(
					sameValue(oneForm(hostForm(host)), parsed.value),
					"the host door reads it, its one form unchanged"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "scalar/values/identity.ts parseValue, the one door for every caller's host value"
		},
		budget: { floor: 500, steered: 0 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/live/wire.test.ts#theWiresOneTableParsesToExactlyWhatTheHostDoorParsesEveryValueItReadsTheHostDoorReadsUnchangedAndEveryValueOfATypeReadsBackFromItsJSON:-:j.2.1.0.1.1.1.0.0.0"
				),
				reason:
					"a vector holding a -0 component, which the wire reads back as 0 (wire-host-door, live test phase 729f76a6)",
				since: "2026-11-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/live/wire.ts",
				original:
					"\tconst units = parts.coefficient * 10n ** BigInt(moneyFractionDigits - parts.minScale)",
				replacement:
					"\tconst units = parts.coefficient * 10n ** BigInt(parts.minScale - moneyFractionDigits)",
				why: "Operator mutant (operand-swap) at packages/engine/src/live/wire.ts:450 in minorUnitsOf: `moneyFractionDigits.value - parts.minScale` becomes `parts.minScale - moneyFractionDigits.value`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/** The digit counts of an exact integer's type: none, one, int8's, a long one, and numeric's 131072 integer digits. */
const digitCounts: Gen<number> = (source) => source.draw(element([0, 1, 19, 1000, 131072]))

/** The one function that spells a bound's value as digits (regex/words.ts naturals). */
const boundSites = Object.freeze({
	naturals: { file: "packages/text/src/regex/words.ts", name: "naturals" }
})

/**
 * An exact integer's schema is built of its digit count alone: no call spells its bound, 10^digits - 1, as digits.
 *
 * Budget: every digit count of digitCounts, each counted once.
 */
export const anExactIntegersSchemaIsBuiltOfItsDigitCountAloneSpellingNoBound = property.exhaust(
	finite(digitCounts),
	{
		needs: { calls: callCounting },
		situations: [],
		check: () => (digits) =>
			Effect.gen(function* () {
				const [, counted] = yield* callCounts(
					Effect.sync(() => scalarSchema({ carrier: "exactInteger", digits })),
					boundSites
				)
				assert.equal(counted.naturals, 0, `the schema of ${digits} digits spells no bound's value`)
			}),
		oracle: { kind: "specification", name: "the counted calls of the schema's build" },
		box: "exact integers of 0, 1, 19, 1000 and 131072 digits",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/live/pattern.ts",
				original: "\treturn seq([signed(b), naturalsBelow(b, count)])",
				replacement: "\treturn seq([signed(b), naturals(0n, 10n ** BigInt(count) - 1n)])",
				why: "An exact integer's pattern spells 10^digits - 1 as digits, numeric's 131072 of them for each leaf: 30 ms a leaf, 172 s of a generate."
			}
		]
	}
)
