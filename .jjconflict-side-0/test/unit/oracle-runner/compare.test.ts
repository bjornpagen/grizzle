/**
 * Canonical cell keyed-set comparison (test/support/oracle/compare.ts), against models that read no spelling.
 *
 * - Row multisets: compareMultisets(left, right) names as missing exactly the rows left holds more often than right,
 *   each with how many more times, and as extra exactly those right holds more often, against a count-by-row model
 *   (a TupleMap of each row's count), compared as sets of rows with counts. The right side is the left one changed by
 *   a named kind, weighted explicitly: reordered, a row repeated, a row dropped, a cell changed, or drawn apart.
 * - Runs: two runs whose cells spell values in any of their output spellings (1.0 and 1.00, -0 and 0) agree exactly
 *   when each holds every value once and they hold one set of values, against a count of the value classes the cells
 *   spell, which reads no spelling; a run that repeats a value agrees with nothing, a run repeating it alike included.
 *   The right run is the left one respelled and reordered, with one value changed or one row repeated.
 *
 * Oracles: second implementations, the count-by-row model and the count of value classes. Features: each change kind,
 * and each verdict (equal, missing rows, extra rows, both; agreement across spellings, a value, a count or a repeat
 * told apart).
 */

import { TupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { ValueIdentity } from "#test/support/kernel/identity.ts"
import { compareMultisets, compareRuns } from "#test/support/oracle/compare.ts"
import {
	type CanonicalFeature,
	countsOf,
	excessOf,
	type MultisetFeature,
	everyColumnUnstatedSomewhere,
	type KeyWidthFeature,
	keyWidthOf,
	keyWidthPairGen,
	multisetPairGen,
	pairable,
	partialPairGen,
	type PartialFeature,
	partialRunOf,
	type Row,
	runOf,
	runPairGen,
	sameExcess,
	valueKey
} from "#test/unit/oracle-runner/compare.fixtures.ts"

/**
 * Row multisets name exactly the rows each side holds more often, against a count-by-row model.
 *
 * Budget: its suite's count before the conversion (unit/oracle-runner/compare-multisets: 400 independent cases and 0
 * steered, Vitest at grizzle 4ca3036a).
 */
export const rowMultisetsNameExactlyTheRowsEachSideHoldsMoreOftenAgainstACountByRowModel =
	property.explore(multisetPairGen, {
		needs: {},
		situations: [
			"reordered",
			"a row repeated",
			"a row dropped",
			"a cell changed",
			"drawn apart",
			"equal",
			"missing only",
			"extra only",
			"missing and extra"
		] satisfies ReadonlyArray<Reached<MultisetFeature>>,
		check:
			(_, c: Case<MultisetFeature>) =>
			({ change, left, right }) =>
				Effect.sync(() => {
					const l = countsOf(left)
					const r = countsOf(right)
					const missing = excessOf(l, r)
					const extra = excessOf(r, l)
					const compared = compareMultisets(left, right)
					sameExcess(compared.missing, missing, "the missing rows")
					sameExcess(compared.extra, extra, "the extra rows")
					c.note(change)
					c.note(
						missing.size === 0
							? extra.size === 0
								? "equal"
								: "extra only"
							: extra.size === 0
								? "missing only"
								: "missing and extra"
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "a count of each row, compared as multisets"
		},
		budget: { floor: 100, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/text/src/base/tuple-map.ts",
				original: "\t\t\t\tchild.value = value",
				replacement: "\t\t\t\t{}",
				why: "Operator mutant (statement) at packages/engine/src/core/tuple-map.ts:114 in <module>: `child.value = value` becomes `{}`, so a key held in a slot and set again keeps its old value; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * Canonical cell keyed sets agree exactly when each run's cells spell a set of values and the two sets are one,
 * whatever the spellings.
 *
 * Budget: its suite's count before the conversion (unit/oracle-runner/compare-canonical: 400 independent cases and 0
 * steered, Vitest at grizzle 4ca3036a).
 */
export const canonicalCellKeyedSetsAgreeExactlyWhenEachRunsCellsSpellASetOfValuesAndTheTwoSetsAreOneWhateverTheSpellings =
	property.explore(runPairGen, {
		needs: {},
		situations: [
			"agree across spellings",
			"a value told apart",
			"a count told apart",
			"a repeat told apart"
		] satisfies ReadonlyArray<Reached<CanonicalFeature>>,
		check:
			(_, c: Case<CanonicalFeature>) =>
			({ left, right }) =>
				Effect.sync(() => {
					const count = (rows: ReadonlyArray<Row>) =>
						Arr.reduce(rows, new TupleMap<ValueIdentity, number>(), (m, row) =>
							m.set(valueKey(row), (m.get(valueKey(row)) ?? 0) + 1)
						)
					const a = count(left)
					const b = count(right)
					const sameCounts = a.size === b.size && Arr.every([...a], ([k, n]) => b.get(k) === n)
					const sets = a.size === left.length && b.size === right.length
					const compared = compareRuns(runOf("left", left), runOf("right", right))
					assert.equal(compared.equal, sameCounts && sets)
					assert.equal(compared.repeated.length > 0, !sets)
					if (sameCounts && sets) {
						c.note("agree across spellings")
					} else if (sameCounts) {
						c.note("a repeat told apart")
					} else if (left.length === right.length) {
						c.note("a value told apart")
					} else {
						c.note("a count told apart")
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "a count of the value classes each run's cells spell"
		},
		budget: { floor: 100, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/values/float.ts",
				original:
					'export const floatText = (x: number): string => (Object.is(x, -0) ? "-0" : String(x))',
				replacement: "export const floatText = (x: number): string => String(x)",
				why: "A float's -0 is written as 0 again, as before c067533e8, so a run's -0 and 0 are one canonical cell: two rows that differ only by the zero's sign read as one repeated; this property fails."
			},
			{
				file: "packages/text/src/base/tuple-map.ts",
				original: "\t\t\t\tchild.value = value",
				replacement: "\t\t\t\t{}",
				why: "Operator mutant (statement) at packages/engine/src/core/tuple-map.ts:114 in <module>: `child.value = value` becomes `{}`, so a key held in a slot and set again keeps its old value; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * A database run and a reference run that leaves cells unstated agree exactly when some one-to-one pairing of their
 * rows agrees on every cell the reference states, whichever other rows leave a column unstated: every stated cell of a
 * partial row is compared (neon-r2 h-oracle-core#2), against a model that tries every pairing.
 */
export const aRunAgreesWithAReferenceLeavingCellsUnstatedExactlyWhenSomePairingOfTheirRowsAgreesOnEveryStatedCell =
	property.explore(partialPairGen, {
		needs: {},
		situations: [
			"agree with cells unstated",
			"told apart",
			"told apart with every column unstated in some row"
		] satisfies ReadonlyArray<Reached<PartialFeature>>,
		check:
			(_, c: Case<PartialFeature>) =>
			({ left, right }) =>
				Effect.sync(() => {
					const expected = pairable(left, right)
					const compared = compareRuns(runOf("database", left), partialRunOf("reference", right))
					assert.equal(compared.equal, expected)
					if (expected) {
						c.note("agree with cells unstated")
					} else if (everyColumnUnstatedSomewhere(right) && left.length === right.length) {
						c.note("told apart with every column unstated in some row")
					} else {
						c.note("told apart")
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "every pairing of the database's rows with the reference's, tried in turn"
		},
		budget: { floor: 200, steered: 0 },
		kept: [],
		kills: [
			{
				file: "test/support/oracle/compare.ts",
				original:
					'\tArr.every(partial, (cell, i) => typeof cell !== "string" || cell === cellAt(row, i))',
				replacement: '\tArr.every(partial, (cell) => typeof cell !== "string" || cell === cell)',
				why: "A partial row pairs with any row of the database's, its stated cells compared with none, as the comparison projected onto the columns every row states before neon-r2 h-oracle-core#2: a reference leaving each column unstated in some row agrees with any run of its count; this property fails."
			}
		]
	})

/**
 * Two runs whose statements stitch their rows by parent keys of other widths differ in structure, whatever their
 * column names, types and rows (neon-r2 h-oracle-core#6): the parent key is part of the heading two statements are
 * aligned by, against the widths themselves.
 */
export const twoRunsStitchingByParentKeysOfOtherWidthsDifferInStructure = property.explore(
	keyWidthPairGen,
	{
		needs: {},
		situations: ["one parent key", "parent keys of other widths"] satisfies ReadonlyArray<
			Reached<KeyWidthFeature>
		>,
		check:
			(_, c: Case<KeyWidthFeature>) =>
			({ left, right }) =>
				Effect.sync(() => {
					const same = keyWidthOf(left) === keyWidthOf(right)
					const compared = compareRuns(left, right)
					assert.equal(
						Arr.some(compared.structural, (d) => d.kind === "heading"),
						!same,
						"a heading difference exactly where the parent keys differ"
					)
					if (same) {
						assert.equal(compared.equal, compared.repeated.length === 0)
					}
					c.note(same ? "one parent key" : "parent keys of other widths")
				}),
		oracle: { kind: "second-implementation", name: "the two statements' parent key widths" },
		budget: { floor: 100, steered: 0 },
		kept: [],
		kills: [
			{
				file: "test/support/oracle/compare.ts",
				original:
					"\tparentKey: s.columns.slice(0, s.parentKeyWidth),\n\tcolumns: s.columns.slice(s.parentKeyWidth)",
				replacement: "\tparentKey: [],\n\tcolumns: s.columns",
				why: "The heading two statements are aligned by is their column names alone again, as before neon-r2 h-oracle-core#6, so two runs stitching one rows by parent keys of other widths compare equal; this property fails."
			}
		]
	}
)
