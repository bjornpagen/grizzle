/**
 * Text.parseNumeric on PostgreSQL 19: over drawn pairs of decimal texts (test/support/lexical.ts decimalTextGen),
 * each part's count of digits at an edge the parse turns on (256 integer and 255 fraction digits, the widest
 * numeric(p, s) form's, and the form's own 16,384 bytes, numeric's 16,383 fraction digits among them), leading and
 * trailing zeros, signs, bare fractions, trailing points and zeros, the second of a pair the first's value spelled
 * again, one unit either side in its last place, negated, moved a place, or drawn apart, three implementations agree
 * exactly:
 *
 * - XML Schema 1.1's decimal lexical and canonical mappings written from their definition in BigInt
 *   (test/support/oracle/evaluate/decimal-text.ts), apart from the engine and PostgreSQL;
 * - grizzle's host evaluator (scalar/compute/evaluate.ts) over the parse as a check lowers it;
 * - PostgreSQL: the parse's SQL as a check lowers it, over every text, read by numeric_out; and an installed relation of
 *   the downstream's range shape, its two texts typed str.bytes(16384, str.regex(numericText)), whose generated fields
 *   store whether the first's value is below the second's and whether they are one value, and the first's value itself
 *   where a guard bounds its text within 500 bytes, cast into numeric(1000, 499), which that bound proves it fits.
 *
 * The oracle is the reference mapping. Bound: up to 24 pairs a case, each case one installation in a transaction rolled
 * back.
 *
 * Features: each digit-count edge and each relation of a pair's second text to its first.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import {
	decimalPairs,
	type Feature,
	features,
	hostValue,
	parseDecimalInstallation,
	parseSql,
	printed,
	sameDecimalValue,
	storedBytes,
	storedRows,
	textFeatures,
	valueOf
} from "#test/pg/compute/parse-decimal.fixtures.ts"
import { canonicalDecimal, decimalOrder } from "#test/support/oracle/evaluate/decimal-text.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Text.parseNumeric on PostgreSQL 19 the parse's SQL, a stored range, the host evaluator and XML Schema's decimal mapping agree exactly on every decimal text.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/parse-decimal.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept case, its floor, its steered phase and its rotating stream
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: its space is aimed (parse-decimal.fixtures.ts decimalPairs), a case whose
 *   turn aims at a situation a drawn batch beside the pair that reaches it, so it reaches it by construction, and the
 *   runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so none is
 *   pending after as many steered cases as there are situations. Its kill's witness is its kept case, which replays
 *   before any stream, and the aims past 256 integer and 255 fraction digits, past numeric(511, 255)'s form
 */
export const computeParseDecimalOnPostgreSQL19TheParsesSQLAStoredRangeTheHostEvaluatorAndXMLSchemasDecimalMappingAgreeExactlyOnEveryDecimalText =
	property.explore(decimalPairs, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: features satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ tx }, c: Case<Feature>) =>
			(pairs) =>
				Effect.gen(function* () {
					const { connection, database, schema, session: db } = yield* tx
					return yield* Effect.scoped(
						Effect.gen(function* () {
							const texts = Arr.flatMap(pairs, (pair) => [pair.low, pair.high])
							const computed = yield* db.values(
								`SELECT (${parseSql})::text FROM jsonb_to_recordset($1::text::jsonb) AS r0(ord int4, v text) ORDER BY r0.ord`,
								[jsonText(Arr.map(texts, (text, ord) => ({ ord, v: text })))]
							)
							assert.equal(computed.length, texts.length, "a value per text")
							for (const [i, text] of texts.entries()) {
								const reference = valueOf(text)
								const label = `${Formatter.format(text)}: reference ${canonicalDecimal(reference)}`
								const host = hostValue(text)
								const database = printed(defined(computed[i], "its row")[0])
								assert.ok(
									sameDecimalValue(host, reference),
									`${label}, host ${canonicalDecimal(host)}`
								)
								assert.ok(
									sameDecimalValue(database, reference),
									`${label}, PostgreSQL ${canonicalDecimal(database)}`
								)
								c.noteAll(textFeatures(text))
							}
							const schemaName = yield* schema("parse_decimal")
							const installation = yield* parseDecimalInstallation(schemaName)
							const rows = yield* storedRows(connection, database, installation, pairs)
							assert.equal(rows.length, pairs.length, "a row per pair")
							for (const [i, pair] of pairs.entries()) {
								const row = defined(rows[i], "its stored row")
								const order = decimalOrder(valueOf(pair.low), valueOf(pair.high))
								const label = `${Formatter.format(pair)}: order ${order}`
								assert.equal(row.below, order < 0 ? "true" : "false", `${label}, below`)
								assert.equal(row.same, order === 0 ? "true" : "false", `${label}, same`)
								if (pair.low.length <= storedBytes) {
									assert.ok(
										sameDecimalValue(printed(row.stored), valueOf(pair.low)),
										`${label}, stored ${row.stored}`
									)
									c.note("a value stored")
								}
								if (order === 0 && pair.low !== pair.high) {
									c.note("one value spelled twice")
								}
								if (order > 0) {
									c.note("a pair out of order")
								}
							}
						})
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "XML Schema 1.1's decimal lexical mapping in BigInt, against the host evaluator, the parse's SQL and a stored range's generated fields"
		},
		budget: { floor: 1, steered: features.length },
		kept: [
			{
				token: ReplayToken(
					"test/pg/compute/parse-decimal.test.ts#computeParseDecimalOnPostgreSQL19TheParsesSQLAStoredRangeTheHostEvaluatorAndXMLSchemasDecimalMappingAgreeExactlyOnEveryDecimalText:-:1"
				),
				reason:
					"the downstream's ARIA value range past numeric(511, 255)'s form, whose texts read as an infinity of their sign and passed the range rule, recorded (ariaRanges)",
				since: "2026-11-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/scalar/lexical.ts",
				original:
					"\tif (n === undefined || text.length > numericTextMaxBytes) {\n\t\treturn undefined\n\t}\n\tconst { units, scale } = unitsOf(n)\n",
				replacement:
					"\tif (n === undefined || text.length > numericTextMaxBytes) {\n\t\treturn undefined\n\t}\n\treturn decimalValue(text, { precision: 511, scale: 255 })\n\tconst { units, scale } = unitsOf(n)\n",
				why: "91f8347df's fix reverted on the host: the parse reads a decimal text only within numeric(511, 255)'s form, the widest a pattern counted before it, so the downstream's range past 256 integer or 255 fraction digits has no host value where PostgreSQL's numeric reads it exactly."
			}
		]
	})
