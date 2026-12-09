/**
 * A column of nested rows is sent in the encoding its type chooses, never its cells or their count (core/wire.ts
 * Param, runtime/write/arrays.ts typedColumnArray): a bytes column's array is binary bytea[] and a text column's binary
 * text[], whatever rows it holds, none among them, and any other column's a text array literal.
 *
 * The box: a column of bytea, of text and of bigint, each over no row, one and two.
 *
 * The oracle, the specification: a bytes or text column's array is binary, any other's text.
 *
 * Features: each type, a column of no row.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { succeeded } from "#test/support/assert.ts"
import {
	type ArraySituation,
	caseGen,
	columnOf,
	sentBinary,
	situationOf
} from "#test/unit/write/column-arrays.fixtures.ts"

/** A column of nested rows is sent in the encoding its type chooses, whatever rows it holds. */
export const aColumnOfNestedRowsIsSentInTheEncodingItsTypeChoosesWhateverRowsItHolds =
	property.exhaust(finite(caseGen), {
		needs: {},
		situations: [
			"a bytea column",
			"a text column",
			"a bigint column",
			"a column of no row"
		] satisfies ReadonlyArray<Reached<ArraySituation>>,
		check: (_, k: Case<ArraySituation>) => (c) =>
			Effect.sync(() => {
				const param = succeeded(columnOf(c))
				assert.equal(
					param instanceof Uint8Array,
					sentBinary(c.type),
					"the column's array is binary"
				)
				k.note(situationOf(c.type))
				if (c.rows === 0) {
					k.note("a column of no row")
				}
			}),
		oracle: {
			kind: "specification",
			name: "a bytes or text column's array is binary, any other's text"
		},
		box: "a column of bytea, of text and of bigint, each over no row, one and two",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/arrays.ts",
				original: '\tif (type.carrier === "bytes") {',
				replacement: '\tif (type.carrier === "bytes" && cells.length > 0) {',
				why: "A bytes column of no row is sent as a text array literal, its encoding chosen by its count, not its type."
			}
		]
	})
