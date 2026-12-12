/**
 * A lookup the borrow rules key at a key over a selected side reads the relation's law column from its table
 * (write/borrow/plan.ts lookupIn, LookupSource `table`): a key over a selection, `key(on(select(R, (r) => r.d), "b",
 * "c"))`, is a UNIQUE over the law column `CASE WHEN d THEN b END` and c, which an insert's check of it reads by that
 * column (write/probe.ts atObject), so its read binds the column (since 7bfb8630), and where no binding of its unit's
 * key holds, the borrow rules key it by a learned lookup of R at that UNIQUE (analysis/isolation/borrows.ts
 * determinedSite). The lock plan named every column of such a lookup through the role's read names, its whole view,
 * fields alone: the write oracle's red at seed 0x2feb7012, case 419, an insert of G1R1 projected from G1R1 at `a = $p0`
 * under `key(on(select(G1R1, d), b, c))`, refused at compile with MalformedDescription "physical: no field
 * G1R1.__b_<h>" (lane PHYS-NAMES, first bad 7bfb8630). Each column a lookup reads is the native column its text names
 * (laws/model/model.ts nativeColumnsOf), the one naming of every column a read binds, and a lookup reading a law column
 * reads the table its role's grants let it select.
 *
 * The box, exhausted: R(a, b, c, d) keyed by a, closed, in unit Writer at a, keyed by (b, c) where d holds; the role
 * writer inserts R whole; a change copies R's row at `$p0` into its own unit or the one `$p1` names, at its own d or at
 * d true. Two axes: 4 cases.
 *
 * Oracle: the specification. The copy compiles, no site goes unproved, and its borrow statement looks R up by the
 * selected key's law column on R's table, never on the role's view, which holds no law column.
 *
 * Features: each unit the copy lands in and each d it holds.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import { printStatement } from "#compiler/sql/print.ts"
import {
	compiledOf,
	type Drawn,
	drawnGen,
	type Feature
} from "#test/unit/write/selected-key-borrow.fixtures.ts"

/** A lookup of R on its table, by the selected key's law column. */
const onTable = regex('"selected_key_borrow"\\."r" AS "(r\\d+)" WHERE "\\1"\\."__b_[a-z0-9]+" = ')

/** A read of the selected key's law column off the role's whole view of R. */
const offView = regex('"__selected_key_borrow_[a-z0-9]+"\\."r" AS "(r\\d+)".*"\\1"\\."__b_', "s")

/** A copy into a relation keyed over a selected side compiles, its lock plan looking the relation up on its table by the
 * key's law column. */
export const aLookupAtAKeyOverASelectedSideReadsItsLawColumnFromTheRelationsTable =
	property.exhaust(finite(drawnGen), {
		box: "R keyed by a in unit Writer and by (b, c) where d holds; a copy of R's row at $p0 into its own unit or $p1's, at its own d or d true",
		needs: {},
		situations: [
			"its own unit, its own d",
			"its own unit, d true",
			"the named unit, its own d",
			"the named unit, d true"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				const named = `${drawn.lands}, ${drawn.selected}` as const
				c.note(named)
				const { statements, faults } = compiledOf(drawn)
				assert.deepEqual(faults, [], `no site goes unproved: ${named}`)
				const borrows = Arr.map(
					Arr.filter(statements, (s) => s.step.kind === "borrow"),
					(s) => Str.replaceAll("\n", " ")(printStatement(s.ast))
				)
				assert.ok(
					Arr.some(borrows, (text) => onTable.test(text)),
					`a borrow statement looks R up on its table by the selected key's law column: ${named}\n${Arr.join(borrows, "\n")}`
				)
				assert.ok(
					!Arr.some(borrows, (text) => offView.test(text)),
					`no borrow statement reads a law column off the role's view: ${named}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the copy compiles with every site proved, its lookup at the selected key reading R's table by the key's law column"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: '\t\tconst names = source.kind === "table" ? w.names : w.cx.names\n',
				replacement: "\t\tconst names = w.cx.names\n",
				why: "A lookup reads its relation through the role's read names whatever columns it reads, the role's whole view, which holds no law column, as the lookup that named the column through them did at main."
			},
			{
				file: "packages/engine/src/write/program/compile.ts",
				original: '\t\t\tif (!columns.every((c) => c.kind === "field")) {\n',
				replacement: "\t\t\tif (columns.length === 0) {\n",
				why: "A role looks a relation it holds whole up by its names whatever columns the lookup reads, so a lookup at the selected key reads its law column off the role's view."
			}
		]
	})
