/**
 * Text.lower and Text.trim on PostgreSQL 19, against the host and models of each.
 *
 * - The table: over every code point of U+0001 to U+10FFFF but the surrogates, in one statement, the server's lower
 *   under pg_c_utf8 is the host's table (@bjornpagen/grizzle-text/text unicodeLower) exactly, so the host lowers as the
 *   server does wherever the table says a code point lowers, and nowhere else.
 * - Lower: over batches of drawn texts of capitals of both widths, the two lowered wider (U+023A, U+023E), U+0130, a
 *   capital sigma, the Kelvin sign, a capital and a small letter beyond the BMP and a character no case maps,
 *   Text.lower lowered as a query over texts whose pattern bounds them, whose term is text within its image's bytes,
 *   and as a check over bounded and over any texts, read in one statement: PostgreSQL's text, the host evaluator's and
 *   the reference evaluator's are the model's. A query over texts no pattern bounds refuses it, since lower allocates
 *   past its operand's bytes.
 * - Trim: over the same texts, each trimmed by a drawn set of up to three characters, a repeat and the empty set among
 *   them, Text.trim lowered at the same three sites, its term within the subject's bytes, is the model's as above, and
 *   a query over any texts admits it, since btrim allocates at most its operand's bytes.
 *
 * Oracle: lower's model is each code point's JavaScript lowercase, its first code point (scripts/gen/unicode/generate.ts
 * lowerOf), never the host's table; trim's is the text's code points with the longest run of the set's at either end
 * dropped.
 */

import { unicodeLower } from "@bjornpagen/grizzle-text/text"
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Number as Num } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import {
	type CaseTrimCase,
	caseTrimBatch,
	hostText,
	type LowerFeature,
	lowerFeatures,
	lowerModel,
	lowerSql,
	lowerTableSql,
	planeBounds,
	lowerTerms,
	type Lowered,
	referenceText,
	type TrimFeature,
	trimFeatures,
	trimModel,
	trimSql,
	trimTerms,
	unboundedLower,
	unboundedTrim
} from "#test/pg/compute/case-trim.fixtures.ts"
import { textCell } from "#test/support/pg/compute/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Each case's model value, by every term's three evaluations: PostgreSQL's cell, the host's and the reference's. */
const agrees = (
	rows: ReadonlyArray<ReadonlyArray<unknown>>,
	cases: ReadonlyArray<CaseTrimCase>,
	terms: ReadonlyArray<Lowered>,
	model: (c: CaseTrimCase) => string
): void => {
	assert.equal(rows.length, cases.length, "a row per case")
	for (const [i, row] of rows.entries()) {
		const c = defined(cases[i], "the case PostgreSQL read")
		const expected = model(c)
		const where = Formatter.format(c)
		for (const [j, { label, term }] of terms.entries()) {
			assert.equal(textCell(row, j), expected, `PostgreSQL's in ${label}, ${where}`)
			assert.equal(hostText(term, c), expected, `the host's in ${label}, ${where}`)
			assert.equal(referenceText(term, c), expected, `the reference's in ${label}, ${where}`)
		}
	}
}

/** A plane of Unicode, each of its 17. */
const planes = int(0, 16)

/** Whether a plane's table lowers any code point of it. */
type PlaneFeature =
	| "a plane some code point of which lowers"
	| "a plane none of whose code points lowers"

/** The batch's JSON, each case's text and set by its place. */
const batchJson = (cases: ReadonlyArray<CaseTrimCase>): string =>
	jsonText(Arr.map(cases, (c, ord) => ({ ord, t: c.text, c: c.chars })))

/**
 * The host's lowercase table is the server's over every code point, plane by plane: the code points of each plane
 * PostgreSQL 19's lower under pg_c_utf8 moves, and where it moves each, are exactly unicodeLower's there.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const theHostsLowercaseTableIsPostgreSQL19sOverEveryCodePoint = property.exhaust(
	finite(planes),
	{
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"a plane some code point of which lowers",
			"a plane none of whose code points lowers"
		] satisfies ReadonlyArray<Reached<PlaneFeature>>,
		check:
			({ tx }, k: Case<PlaneFeature>) =>
			(plane) =>
				Effect.gen(function* () {
					const [low, high] = planeBounds(plane)
					const host = Arr.filter([...unicodeLower], ([point]) =>
						Num.between(point, { minimum: low, maximum: high })
					)
					k.note(
						host.length === 0
							? "a plane none of whose code points lowers"
							: "a plane some code point of which lowers"
					)
					const { session } = yield* tx
					const rows = yield* session.values(lowerTableSql(plane), [])
					const server = new Map(Arr.map(rows, (row) => [Number(row[0]), Number(row[1])] as const))
					assert.equal(
						server.size,
						host.length,
						`as many code points of plane ${String(plane)} lowered as the table holds there`
					)
					for (const [point, lower] of server) {
						assert.equal(unicodeLower.get(point), lower, `U+${point.toString(16)}'s lowercase`)
					}
				}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's lower under pg_c_utf8 over each code point"
		},
		box: "every plane of Unicode, each code point of U+0001 to U+10FFFF but the surrogates",
		kept: [],
		kills: [
			{
				file: "packages/text/src/lower.generated.ts",
				original: '\t"1t:q:1:w,',
				replacement: '\t"1t:p:1:w,',
				why: "The table's first run loses its last capital, Z, which the server lowers to z."
			}
		]
	}
)

/**
 * Text.lower on PostgreSQL 19 lowers each code point by its simple mapping as the host and the model do, in a query
 * over bounded texts and in a check, and a query refuses it over texts no pattern bounds.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const textLowerOnPostgreSQL19LowersEachCodePointAsTheHostAndTheModelDo = property.explore(
	caseTrimBatch,
	{
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"a capital lowered wider",
			"U+0130 lowered to one code point",
			"a capital sigma",
			"a character beyond the Basic Multilingual Plane lowered",
			"no character lowered"
		] satisfies ReadonlyArray<LowerFeature>,
		check:
			({ tx }, k: Case<LowerFeature>) =>
			(cases) =>
				Effect.gen(function* () {
					assert.ok(
						!unboundedLower.ok && unboundedLower.error.reason._tag === "UnsupportedOperation",
						"a query refuses lower over texts no pattern bounds"
					)
					const { session } = yield* tx
					const rows = yield* session.values(lowerSql, [batchJson(cases)])
					agrees(rows, cases, lowerTerms, (c) => lowerModel(c.text))
					for (const c of cases) {
						for (const feature of lowerFeatures(c)) {
							k.note(feature)
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "each code point by the first code point of its JavaScript lowercase, its simple lowercase mapping"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/text.ts",
				original: "\tcodePointsText(codePoints(text).map((c) => unicodeLower.get(c) ?? c))",
				replacement: "\ttext.toLowerCase()",
				why: "The host lowers by JavaScript's full mappings, so İ is i and U+0307, two code points where the server writes one."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\t\treturn this.mapped(x, node, unicodeLower, at)\n",
				replacement: "\t\treturn node\n",
				why: "lower's term is text of no bound, so a query's head over a bounded text loses the byte bound its key or cast reads."
			}
		]
	}
)

/**
 * Text.trim on PostgreSQL 19 strips the set's characters at either end as the host and the model do, in a query and
 * in a check, over bounded and over any texts.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const textTrimOnPostgreSQL19StripsTheSetAtEitherEndAsTheHostAndTheModelDo = property.explore(
	caseTrimBatch,
	{
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"both ends trimmed",
			"one end trimmed",
			"every character trimmed",
			"an empty set",
			"a repeated character in the set"
		] satisfies ReadonlyArray<TrimFeature>,
		check:
			({ tx }, k: Case<TrimFeature>) =>
			(cases) =>
				Effect.gen(function* () {
					assert.ok(unboundedTrim.ok, "a query admits trim over any texts")
					const { session } = yield* tx
					const rows = yield* session.values(trimSql, [batchJson(cases)])
					agrees(rows, cases, trimTerms, trimModel)
					for (const c of cases) {
						for (const feature of trimFeatures(c)) {
							k.note(feature)
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "the text's code points with the longest run of the set's at either end dropped"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/text.ts",
				original: "\twhile (end > start && set.has(points[end - 1] ?? -1)) {",
				replacement: "\twhile (false) {",
				why: "The host trims only the start, so a name with a trailing space keeps it where the server strips it."
			}
		]
	}
)
