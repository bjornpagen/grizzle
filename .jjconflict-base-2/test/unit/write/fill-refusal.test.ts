/**
 * A value a fill draws past its column's carrier refuses its write before any statement as integerRange, the encoding
 * failure PostgreSQL's 22003 would be, whatever reads that value and wherever it stands among the rows beside it
 * (runtime/write/fill.ts filledEach): a generated field reading the value reads its refusal, never a field it finds
 * absent, and a fill of many rows refuses at its first refused row, never one it skips.
 *
 * The box: the value a count over smallint one past 32767, drawn by a nested insert's walk, which evaluates the owner's
 * generated field over it as it fills the first member that copies the field; or a counted family's sum past bigint,
 * drawn by its fresh owner's fill, the owner's generated field over the sum among the columns that fill draws; each
 * alone, or beside an owner whose every field fills, before it or after it in key order.
 *
 * The oracle, the specification: every case's bind is refused as integerRange.
 *
 * Features: each place, an owner whose every field fills before the refusal and after it.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	bindOutcome,
	caseGen,
	type RefusalSituation
} from "#test/unit/write/fill-refusal.fixtures.ts"

/** A value a fill draws past its column's carrier refuses its write as integerRange, whatever reads it and wherever it stands among the rows beside it. */
export const aValueAFillDrawsPastItsCarrierRefusesItsWriteAsIntegerRangeWhateverReadsItAndWhereverItStandsAmongTheRowsBesideIt =
	property.exhaust(finite(caseGen), {
		needs: {},
		situations: [
			"a count past its carrier, read by a generated field",
			"a fold's end past its carrier, read by a generated field",
			"an owner whose every field fills before it",
			"an owner whose every field fills after it"
		] satisfies ReadonlyArray<Reached<RefusalSituation>>,
		check: (_, k: Case<RefusalSituation>) => (c) =>
			Effect.gen(function* () {
				const outcome = yield* bindOutcome(c)
				assert.deepEqual(
					outcome,
					{ kind: "encoding", reason: "integerRange" },
					"the bind's refusal"
				)
				k.note(
					c.place === "count"
						? "a count past its carrier, read by a generated field"
						: "a fold's end past its carrier, read by a generated field"
				)
				switch (c.neighbour) {
					case "none":
						return
					case "before":
						k.note("an owner whose every field fills before it")
						return
					case "after":
						k.note("an owner whose every field fills after it")
						return
				}
			}),
		oracle: { kind: "specification", name: "every case's bind is refused as integerRange" },
		box: "a count over smallint one past its carrier or a counted family's sum past bigint, each alone or beside an owner whose every field fills, before or after it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/fill.ts",
				original: "\t\t\treturn one\n",
				replacement: "\t\t\tcontinue\n",
				why: "A fill of many rows that skips a refused row binds the write without it, so a value past its carrier is never its refusal (runtime/write/fill.ts filledEach)."
			},
			{
				file: "packages/engine/src/runtime/write/fill.ts",
				original:
					"\t\t\tconst read = readFields(rule.reads, (field) => fieldOf(row, field, evaluate))",
				replacement:
					"\t\t\tconst read = Result.ok(new Map(rule.reads.map((field) => { const v = fieldOf(row, field, evaluate); return [field, v.ok ? v.value : undefined] as const })))",
				why: "A generated field reads a field whose fill is refused as absent, so the write is refused as factShape at the generated field, never as the field's own refusal (runtime/write/fill.ts ruleValue)."
			}
		]
	})
