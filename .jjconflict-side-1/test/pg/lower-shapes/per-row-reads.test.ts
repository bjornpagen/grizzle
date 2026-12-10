/**
 * A rule's read of a source at the values of the rows before it, run on PostgreSQL: where it may read a row it does not
 * deliver it is evaluated at most once for each distinct value it is bound at, however many rows before it carry the
 * value (read once a value where they may repeat it, again for each row only where they hold each once); where it
 * delivers every row it reads it is evaluated at most once a row; and where the rows before it hold each value once no
 * Memoize stands in its plan. The lowering's verdict on the rows before a read (lower/conservative/match-region
 * regionParts `rowsBefore`, LowerContext #lateralOf) is so held to the rows PostgreSQL ran: a read judged at rows holding
 * each value once whose drawn rows repeat one runs its scans past the count of its values, and fails.
 *
 * The box of test/support/fixtures/per-row-reads.ts (9 reads of B, keyed (g, n), bound at a column of A, keyed k:
 * a seek, a filter, a join, a take, a projection of x alone, an unbound key, a key bound twice, a computed binding, a
 * projection copying no key column; beside A at g, A at k, A and D at k, A and C at k, A at k with E after, and F at a
 * parameter f at g, a region its chain reads), each read at drawn rows of A, B, C, D and E (F's A's at f 1), A's g of one to three values over one to ten rows, so its rows repeat a g.
 *
 * Oracle: universal, read off the plan PostgreSQL ran (EXPLAIN ANALYZE): each scan of B runs at most as many times as
 * the rows before the read (or A's) where the read delivers every row it reads, else at most as many as the distinct
 * values of A's column it is bound at; no Memoize where the rows before it hold each value once, nor at a chain's step,
 * which its chain reads at the key set of the rows before it (lower/shapes/region heldChain `atRowsBefore`).
 *
 * Features: a read that delivers every row it reads at rows that repeat its value; a read that may read a row it does
 * not deliver at rows that repeat its value, and at rows that hold it once; rows held to one row a value through a key
 * a row before them fixes; rows before a relation joined at the read's row; a chain's step that may read a row it does
 * not deliver at rows that repeat its key.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type PerRowFeature,
	perRowGen,
	perRowTemplate,
	runPerRow
} from "#test/pg/lower-shapes/per-row-reads.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

export const aReadIsEvaluatedOnceAValueWhereItMayReadARowItDoesNotDeliverAndOnceARowAtMostWhereItDelivers =
	property.explore(perRowGen, {
		needs: { stored: Substrate.rolledBack(perRowTemplate) },
		situations: [
			"a read that delivers every row it reads at rows that repeat its value",
			"a read that may read a row it does not deliver at rows that repeat its value",
			"a read that may read a row it does not deliver at rows that hold its value once",
			"rows held to one row a value through a key a row before them fixes",
			"rows before a relation joined at the read's row",
			"a chain's step that may read a row it does not deliver at rows that repeat its key"
		] satisfies ReadonlyArray<Reached<PerRowFeature>>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runPerRow(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "each scan of B runs at most once a row before the read where it delivers every row it reads, else at most once a distinct value of A's column it is bound at; no Memoize where the rows before it hold each value once, nor at a chain's step, read at its key set"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/region/index.ts",
				original: "\t\t\t? atKeySet(s, before, keys, read)\n",
				replacement: "\t\t\t? read\n",
				why: "No chain's step is read at its key set: the filter's read beside F at f, at g, a step of F's chain at rows repeating a g, is read under a Memoize."
			},
			{
				file: "packages/engine/src/lower/conservative/match-region/index.ts",
				original: '\t\t\t? "distinct"\n\t\t\t: "repeating"\n',
				replacement: '\t\t\t? "distinct"\n\t\t\t: "distinct"\n',
				why: "Every read is judged at rows holding each value once: the filter's read beside A at g, whose rows repeat a g, is read again for each row, its scans of B run past the count of A's g."
			},
			{
				file: "packages/engine/src/lower/conservative/context.ts",
				original: '\t\treturn before === "repeating" &&\n',
				replacement: "\t\treturn false &&\n",
				why: "No read is read once a value: the filter's read beside A at g, whose rows repeat a g, is read again for each row, its scans of B run past the count of A's g."
			}
		]
	})
