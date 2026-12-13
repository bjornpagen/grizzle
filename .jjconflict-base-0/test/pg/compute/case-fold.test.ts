/**
 * grizzle-text's case-folding classes (regex/casefold.ts foldClasses, from fold.generated.ts) on PostgreSQL 19.
 *
 * - The classes: over every code point of U+0001 to U+10FFFF but the surrogates, plane by plane, two code points the
 *   server's casefold under pg_c_utf8 (simple case folding, as the builtin C.UTF-8 provider folds) folds alike are in one
 *   host class, and two code points of one host class the server folds alike: the host's partition of the code space is
 *   the server's, so a pattern under `i`, whose every atom reads its set's closure under the classes, matches as
 *   simple case folding says, and the generator's reading of the running Node's /iu (scripts/gen/unicode/generate.ts
 *   foldOfRunningNode) is PostgreSQL's Unicode.
 *
 * Oracle: PostgreSQL 19's casefold under pg_c_utf8 over each code point, a second reading of CaseFolding.txt's C and S
 * mappings, from PostgreSQL's own table (src/include/common/unicode_case_table.h).
 */

import { foldClasses } from "@bjornpagen/grizzle-text/regex/casefold"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num } from "effect"
import { planeBounds } from "#test/pg/compute/case-trim.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A plane of Unicode, each of its 17. */
const planes = int(0, 16)

/** Whether a plane holds a member of a class of two or more. */
type PlaneFeature =
	| "a plane some code point of which folds"
	| "a plane no code point of which folds"

/** Each code point of a class of two or more, by its class's least member. */
const hostLeast: ReadonlyMap<number, number> = new Map(
	Arr.flatMap(foldClasses, (fold) => {
		const least = Arr.reduce(fold.points, Number.MAX_SAFE_INTEGER, (a, b) => Math.min(a, b))
		return Arr.map(fold.points, (point) => [point, least] as const)
	})
)

/** A code point's host class, by its least member: itself where no class of two holds it. */
const leastOf = (point: number): number => hostLeast.get(point) ?? point

/**
 * Every code point of Unicode's plane `plane` the server folds to another, and its fold, in code point order: casefold
 * over each code point of the plane but the surrogates and U+0000, in one statement.
 */
const foldTableSql = (plane: number): string => {
	const [low, high] = planeBounds(plane)
	return `SELECT cp, ascii(casefold(chr(cp) COLLATE pg_catalog.pg_c_utf8)), char_length(casefold(chr(cp) COLLATE pg_catalog.pg_c_utf8)) FROM generate_series(${String(low)}, ${String(high)}) AS cp WHERE cp NOT BETWEEN 55296 AND 57343 AND casefold(chr(cp) COLLATE pg_catalog.pg_c_utf8) <> chr(cp) ORDER BY cp`
}

/**
 * The host's case-folding classes are the server's over every code point, plane by plane: each code point PostgreSQL
 * 19's casefold under pg_c_utf8 moves is in its fold's host class, and the members of a host class in the plane fold
 * alike on the server.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const theHostsCaseFoldingClassesArePostgreSQL19sOverEveryCodePoint = property.exhaust(
	finite(planes),
	{
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"a plane some code point of which folds",
			"a plane no code point of which folds"
		] satisfies ReadonlyArray<Reached<PlaneFeature>>,
		check:
			({ tx }, k: Case<PlaneFeature>) =>
			(plane) =>
				Effect.gen(function* () {
					const [low, high] = planeBounds(plane)
					const { session } = yield* tx
					const rows = yield* session.values(foldTableSql(plane), [])
					const server = new Map(
						Arr.map(rows, (row) => {
							assert.equal(Number(row[2]), 1, `U+${String(row[0])} folds to one code point`)
							return [Number(row[0]), Number(row[1])] as const
						})
					)
					const serverFold = (point: number): number => server.get(point) ?? point
					k.note(
						server.size === 0
							? "a plane no code point of which folds"
							: "a plane some code point of which folds"
					)
					for (const [point, fold] of server) {
						assert.equal(
							leastOf(point),
							leastOf(fold),
							`U+${point.toString(16)} is in the host class of its fold U+${fold.toString(16)}`
						)
					}
					for (const [point, least] of hostLeast) {
						if (Num.between(point, { minimum: low, maximum: high })) {
							assert.equal(
								serverFold(point),
								serverFold(least),
								`U+${point.toString(16)} folds on the server as its class's least member U+${least.toString(16)} does`
							)
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's casefold under pg_c_utf8 over each code point"
		},
		box: "every plane of Unicode, each code point of U+0001 to U+10FFFF but the surrogates",
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/fold.generated.ts",
				original: '\t"',
				replacement: '\t"1t:1:1:1,',
				why: "The table folds A into B's class, which the server folds apart."
			}
		]
	}
)
