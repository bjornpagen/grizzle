/**
 * Text.parseFloat8 on PostgreSQL 19: over drawn decimal texts of doubles (test/support/lexical.ts doubleTextGen),
 * weighted at every point binary64's rounding turns on (the greatest finite double and the overflow threshold past it,
 * the least normal, subnormals, half the least subnormal, midpoints between neighbouring doubles, each exactly, cut
 * short and one digit past), digits of up to 40 places and past 700 near either threshold and far past both, signed
 * zeros, the special spellings, and every spelling the form admits, three implementations agree to the bit, -0 apart
 * from +0 and any NaN with any:
 *
 * - IEEE 754-2019's conversion from decimal character sequences written from its definition in exact rational
 *   arithmetic (test/support/oracle/evaluate/double-text.ts), apart from the engine, ECMAScript and PostgreSQL;
 * - grizzle's host evaluator (scalar/compute/evaluate.ts) over the parse as a check lowers it;
 * - the value PostgreSQL stores in an installed relation's generated field `parseFloat8(key)`, its key typed by
 *   float8Text, read by float8send: the installer's own DDL, so the parse's SQL is held IMMUTABLE and raising on no
 *   member as a generation expression, every drawn row inserted.
 *
 * The oracle is the reference conversion. Bound: up to 48 texts a case, each case one installation in a transaction
 * rolled back.
 *
 * Features: each rounding point and spelling the form admits.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	doubleTexts,
	type Feature,
	features,
	featuresOf,
	hostBits,
	parseDoubleInstallation,
	storedBits
} from "#test/pg/compute/parse-double.fixtures.ts"
import { referenceConversion, sameDouble } from "#test/support/oracle/evaluate/double-text.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Text.parseFloat8 on PostgreSQL 19 a stored parse, the host evaluator and IEEE 754's conversion agree to the bit on every double's text.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/parse-double.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept case, its floor, its steered phase and its rotating stream
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: its space is aimed (parse-double.fixtures.ts doubleTexts), a case whose turn
 *   aims at a situation a drawn batch beside the text that reaches it, so it reaches it by construction, and the
 *   runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so none is
 *   pending after as many steered cases as there are situations. Its kill's witness is its kept case, which replays
 *   before any stream, and the aims at 17 significant digits and past 400 in exponent, past the cast's bounded form
 */
export const computeParseDoubleOnPostgreSQL19AStoredParseTheHostEvaluatorAndIEEE754sConversionAgreeToTheBitOnEveryDoublesText =
	property.explore(doubleTexts, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: features satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ tx }, c: Case<Feature>) =>
			(texts) =>
				Effect.gen(function* () {
					const { bare, database, schema } = yield* tx
					return yield* Effect.scoped(
						Effect.gen(function* () {
							const schemaName = yield* schema("parse_double")
							const installation = yield* parseDoubleInstallation(schemaName)
							const stored = yield* storedBits(bare, database, installation, texts)
							assert.equal(stored.length, texts.length, "a row per text")
							for (const [i, text] of texts.entries()) {
								const reference = defined(referenceConversion(text), "a member of the form")
								const host = hostBits(text)
								const database = defined(stored[i], "its stored value")
								const label = `${Formatter.format(text)}: reference ${reference.bits.toString(16)}`
								assert.ok(sameDouble(host, reference.bits), `${label}, host ${host.toString(16)}`)
								assert.ok(
									sameDouble(database, reference.bits),
									`${label}, PostgreSQL ${database.toString(16)}`
								)
								c.noteAll(featuresOf(text, reference))
							}
						})
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "IEEE 754's decimal-to-binary64 conversion in exact rational arithmetic, against the host evaluator and a stored generated field"
		},
		budget: { floor: 1, steered: features.length },
		kept: [
			{
				token: ReplayToken(
					"test/pg/compute/parse-double.test.ts#computeParseDoubleOnPostgreSQL19AStoredParseTheHostEvaluatorAndIEEE754sConversionAgreeToTheBitOnEveryDoublesText:-:1"
				),
				reason:
					"qti-pie's xs:double map keys, each refused before by the cast's bounded form, recorded (mapKeyDoubles)",
				since: "2026-11-07"
			}
		],
		kills: [
			{
				file: "packages/engine/src/scalar/lexical.ts",
				original: 'isDoubleText(text) ? Number(text.replace("INF", "Infinity")) : undefined',
				replacement:
					'isDoubleText(text) && doubleValue(text, () => 0) !== undefined ? Number(text.replace("INF", "Infinity")) : undefined',
				why: "b0e98c456's fix reverted on the host: the parse reads a double's text only within the cast's bounded form, fifteen digits and its exponent bound, so qti-pie's keys past it have no host value where PostgreSQL's parse reads them."
			}
		]
	})
