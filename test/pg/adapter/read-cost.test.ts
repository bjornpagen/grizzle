/**
 * A warm one-row keyed read's client CPU, held to a budget in units of node-postgres's own read of the same row on the
 * same kind of link, a ratio a loaded machine leaves as it is (read-cost.fixtures.ts readCostOf).
 *
 * The bound, from first principles: a one-row read's client writes one flight, a constant number of buffer writes, reads
 * one answer and decodes the row's cells once into its value. node-postgres's read of the same row does all of that but
 * the decode into the value (a Bind, an Execute, the row's texts), so the bound is about 1: node-postgres's read plus a
 * decode of the row's cells, which for a 10 kB row of one text is a constant per call and for a 1 MB row a fraction of
 * the bytes node-postgres already decodes. Work over the row's bytes past that decode, such as a run-time check of a
 * fact the read's proof holds, is a pass over every byte and fails the 1 MB case.
 *
 * The asserted ratios are a ratchet at what grizzle measures today, never the bound: they only go down, each change
 * that closes the gap lowering them. The 10 kB case's gap is the open one (grizzle 170 µs against node-postgres's 14 to
 * 20): node-postgres's five queries of the read's transaction (BEGIN, the fence, the entry, the read, COMMIT; one Sync
 * per read closes it) and grizzle's run around each flight (its Deferreds, its deadline fiber; one callback per flight
 * closes it).
 *
 * Oracle: specification, each row size's budget (`budget`), user-mode CPU per call against node-postgres's.
 *
 * Features: each row size.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { rowSizes } from "#test/pg/adapter/read-cost.dictionary.ts"
import { readCostOf, readCostTemplate, type RowSize } from "#test/pg/adapter/read-cost.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Each row size's budget, a ratchet toward the bound of about 1 (see the header): grizzle's read at most this many times
 * node-postgres's read of the same row, user-mode CPU per call.
 *
 * @limitKind measured
 * @owner lane READ-HOT, 2026-12-12
 * @unit node-postgres's user-mode CPU per call of the same read
 * @scope one warm read of a served login's keyed read of one row over TLS, once, its Db opened once
 * @constraint measured on PostgreSQL 19.0 aarch64, the machine at load 300 to 430, the median of twelve rounds' ratios:
 *   the 10 kB row 9.0 to 9.9 (grizzle 170 to 310 µs, node-postgres 14 to 20 µs), the transaction's five queries and
 *   grizzle's run around them, against a floor of about 1 (one flight, one row decoded), which the 10 kB budget holds
 *   as it stands, not yet that floor; the 1 MB row 0.96 to 1.98, its bytes decoded once by each, where a run-time
 *   check of the row's repeats, a JavaScript pass hashing every character, made it 2,621 µs against node-postgres's 72
 *   to 600 (4.4 to 36); each budget is its worst measured ratio with half of it again
 * @source this file's property, killed by its kills
 * @verified 2026-12-12
 */
const budget: { readonly [S in RowSize]: number } = { "10 kB": 14, "1 MB": 3 }

/** A warm one-row read's client CPU is within its row size's budget of node-postgres's read of the same row. */
export const aWarmOneRowReadsClientCpuIsWithinItsBudgetOfNodePostgresReadOfTheSameRow =
	property.exhaust(finite(word(rowSizes)), {
		needs: { fixture: Substrate.fresh(readCostTemplate) },
		situations: rowSizes satisfies ReadonlyArray<Reached<RowSize>>,
		check:
			({ fixture }, c: Case<RowSize>) =>
			(size) =>
				fixture.pipe(
					Effect.flatMap((taken) => readCostOf(taken, size)),
					Effect.map((cost) => {
						c.note(size)
						assert.ok(
							cost.ratio <= budget[size],
							`a ${size} row's read costs ${Formatter.format(cost)} (medians of µs of user CPU a call), ${cost.ratio.toFixed(2)} times node-postgres's, past its budget ${budget[size]}`
						)
					}),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "each row size's budget, user-mode CPU per call against node-postgres's read of the same row"
		},
		box: "a 10 kB row and a 1 MB row, each read warm by its key",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/reader/execution.ts",
				original: "\t(cells: ReadonlyArray<Cell>): Row =>\n\t\trowOf(fused, [], cells, group)\n",
				replacement:
					"\t(cells: ReadonlyArray<Cell>): Row =>\n\t\ttextsId(cells.map((cell) => String(cell))).digest === 0.5\n\t\t\t? rowOf(fused, [], cells, group)\n\t\t\t: rowOf(fused, [], cells, group)\n",
				why: "Each whole row's cells are hashed as it arrives, as the run-time repeat check did (a JavaScript pass over every character): the 1 MB row's read passes its budget."
			}
		]
	})
