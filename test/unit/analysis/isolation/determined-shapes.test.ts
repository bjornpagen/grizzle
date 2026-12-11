/**
 * A read keyed through the sites its bound fields determine (analysis/isolation/borrows.ts determinedSites) is keyed
 * with work polynomial in its UNIONs and its bindings, whatever shape they take: each binding is read arm by arm and
 * member by member under a condition (heldUnder), and the conditions are a tree whose every split lies within the arm
 * of the one before, so the work is at most (S + 1) × (P × A + 1) × N bindings read and (S + 1) × (P × A + 1) keys
 * determined, S the UNIONs two places of the read share, P the places of UNIONs, A their most arms and N the nodes of
 * the read's bindings. Each shape below was exponential in m before (lane FILL-HANG, DETERMINED-SITES-SHAPES): a
 * choice of every UNION's arm, 2^m of them.
 *
 * The box: R(u, …) insert-only under U at u (test/support/determined-read.ts), read with u unbound, at m = 4, 8, 12:
 * - `class`: f bound to a class of m UNIONs' columns, each at its own rows, arms `:p<i>` and an own column; k bound to
 *   `:k`; keyed (f) then (k);
 * - `shared`: m pairs, f<i> and g<i> bound to one UNION's two columns at the pair's own rows, arms (`:a<i>`, an own
 *   column) and (an own column, `:b<i>`); keyed (f1) then (g1);
 * - `heldSome`: k bound to `:k` and m fields h<i>, each bound to a UNION at its own rows, arms `:c<i>` and an own
 *   column, so each holds a value at some choices and not others; keyed (k): 9 cases.
 *
 * Oracle: the specification. No fault; U borrowed at the sites the shape's keys give (`class` and `heldSome` at k =
 * :k; `shared` at f1 = :a1 and g1 = :b1); heldUnder and determinedKey called at most the bound above.
 *
 * Features: each shape, the largest m.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type { FieldBinding, ReadBinding } from "#compiler/analysis/isolation/facts.ts"
import {
	column,
	determinedInstallation,
	determinedRead,
	learnedSites,
	param,
	rowsOf
} from "#test/support/determined-read.ts"
import { callCounts } from "#test/support/kernel/calls.ts"

type Shape = "class" | "shared" | "heldSome"

interface Box {
	readonly shape: Shape
	readonly m: 4 | 8 | 12
}

type Feature = `the ${Shape} shape` | "m = 12"

const boxGen: Gen<Box> = (s) => ({
	shape: s.draw(element(["class", "shared", "heldSome"] as const)),
	m: s.draw(element([4, 8, 12] as const))
})

/** 1 … m. */
const upTo = (m: number): ReadonlyArray<number> => Array.from({ length: m }, (_, i) => i + 1)

/** The UNION numbered `i`, arms as given. */
const union = (i: number, arms: readonly [ReadBinding, ReadBinding]): ReadBinding => ({
	kind: "union",
	rows: rowsOf(i),
	arms
})

/** The box's read: its bound fields and R's keys. */
const readOf = (
	box: Box
): {
	readonly bound: ReadonlyArray<FieldBinding>
	readonly keys: ReadonlyArray<ReadonlyArray<string>>
} => {
	switch (box.shape) {
		case "class": {
			const members = Arr.map(upTo(box.m), (i) => ({
				kind: "union" as const,
				rows: rowsOf(i),
				arms: [param(`p${i}`), column(`o${i}`)] as const
			}))
			const [first, second, ...rest] = members
			if (first === undefined || second === undefined) {
				return assert.fail("a class of two UNIONs at least")
			}
			return {
				bound: [
					{ field: "f", by: { kind: "class", members: [first, second, ...rest] } },
					{ field: "k", by: param("k") }
				],
				keys: [["f"], ["k"]]
			}
		}
		case "shared":
			return {
				bound: Arr.flatMap(upTo(box.m), (i) => [
					{ field: `f${i}`, by: union(i, [param(`a${i}`), column(`x${i}`)]) },
					{ field: `g${i}`, by: union(i, [column(`y${i}`), param(`b${i}`)]) }
				]),
				keys: [["f1"], ["g1"]]
			}
		case "heldSome":
			return {
				bound: [
					{ field: "k", by: param("k") },
					...Arr.map(upTo(box.m), (i) => ({
						field: `h${i}`,
						by: union(i, [param(`c${i}`), column(`z${i}`)])
					}))
				],
				keys: [["k"]]
			}
	}
}

/** The nodes of a binding: itself and every binding it holds. */
const nodes = (by: ReadBinding): number => {
	switch (by.kind) {
		case "union":
			return 1 + Arr.reduce(by.arms, 0, (n, arm) => n + nodes(arm))
		case "class":
			return 1 + Arr.reduce(by.members, 0, (n, m) => n + nodes(m))
		case "computed":
			return 1 + Arr.reduce(by.inputs, 0, (n, i) => n + nodes(i.by))
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "stored":
		case "placed":
			return 1
	}
}

/** The places of UNIONs in a binding, each by its rows' number. */
const places = (by: ReadBinding): ReadonlyArray<number> => {
	switch (by.kind) {
		case "union":
			return [by.rows.union, ...Arr.flatMap(by.arms, places)]
		case "class":
			return Arr.flatMap(by.members, places)
		case "computed":
			return Arr.flatMap(by.inputs, (i) => places(i.by))
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "stored":
		case "placed":
			return []
	}
}

/** The bound: (S + 1) × (P × A + 1) conditions, each reading N binding nodes, A = 2 arms. */
const boundOf = (
	bound: ReadonlyArray<FieldBinding>
): { readonly conditions: number; readonly reads: number } => {
	const all = Arr.flatMap(bound, (b) => places(b.by))
	const shared = new Set(Arr.filter(all, (u) => Arr.filter(all, (v) => v === u).length > 1)).size
	const n = Arr.reduce(bound, 0, (sum, b) => sum + nodes(b.by))
	const conditions = (shared + 1) * (all.length * 2 + 1)
	return { conditions, reads: conditions * n }
}

const work = {
	heldUnder: { file: "packages/engine/src/analysis/isolation/borrows.ts", name: "heldUnder" },
	determinedKey: {
		file: "packages/engine/src/analysis/isolation/borrows.ts",
		name: "determinedKey"
	}
} as const

const expected: Readonly<Record<Shape, ReadonlyArray<string>>> = {
	class: ["k=:k"],
	shared: ["f1=:a1", "g1=:b1"],
	heldSome: ["k=:k"]
}

export const aReadKeyedThroughDeterminedSitesIsKeyedWithWorkPolynomialInItsUnionsWhateverTheirShape =
	property.exhaust(finite(boxGen), {
		box: "R(u, …) under U at u, insert-only, read with u unbound: a class of m UNIONs' columns beside k (keyed (f) then (k)), m UNIONs each shared by two fields (keyed (f1) then (g1)), or k beside m fields each held at some choices (keyed (k)); m = 4, 8, 12",
		needs: { calls: callCounting },
		situations: [
			"the class shape",
			"the shared shape",
			"the heldSome shape",
			"m = 12"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (box: Box) =>
			Effect.gen(function* () {
				c.note(`the ${box.shape} shape`)
				if (box.m === 12) {
					c.note("m = 12")
				}
				const read = readOf(box)
				const [proof, counts] = yield* callCounts(
					Effect.sync(() =>
						memberBorrows(determinedRead(read.bound), determinedInstallation(read.keys))
					),
					work
				)
				const label = `${box.shape} at m = ${box.m}`
				assert.deepEqual(proof.faults, [], `${label}: no fault`)
				assertThat(learnedSites(proof.borrows), setOf(expected[box.shape]), `${label}: U's sites`)
				const bound = boundOf(read.bound)
				assert.ok(
					counts.heldUnder <= bound.reads,
					`${label}: ${counts.heldUnder} bindings read, at most ${bound.reads}`
				)
				assert.ok(
					counts.determinedKey <= bound.conditions,
					`${label}: ${counts.determinedKey} keys determined, at most ${bound.conditions}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the shape's sites, with heldUnder and determinedKey called at most the polynomial bound"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\tconst members = by.members.map(at)\n",
				replacement:
					'\t\t\tconst members = by.members.map(at)\n\t\t\tconst every = (i: number): number => {\n\t\t\t\tconst m = by.members[i]\n\t\t\t\treturn m === undefined ? 1 : m.kind === "union" ? m.arms.reduce((n, arm) => n + (at(arm).absent ? 1 : 0) + every(i + 1), 0) : every(i + 1)\n\t\t\t}\n\t\t\tevery(0)\n',
				why: "A class read at every choice of its members' UNIONs together, as fieldValues chose them: 2^m readings of the class shape's members, past the bound at m = 8 and 12."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\tconst keyedHere = leaf(under)\n\t\t\tif (keyedHere !== undefined) {\n\t\t\t\tappendAll(each, keyedHere)\n\t\t\t\tcontinue\n\t\t\t}\n\t\t\tconst next = within(under, rows)\n",
				replacement:
					"\t\t\tconst keyedHere = [...shared.keys()].every((r) => under.has(r)) ? leaf(under) : undefined\n\t\t\tif (keyedHere !== undefined) {\n\t\t\t\tappendAll(each, keyedHere)\n\t\t\t\tcontinue\n\t\t\t}\n\t\t\tconst next = [...shared.values()].find((u) => !under.has(rowsText(u.rows)))\n",
				why: "Every shared UNION chosen together before any key is determined, as pickings over the shared rows chose them: 2^m conditions of the shared shape, each reading every binding, past the bound at m = 12."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tconst held = heldFieldsAt(picked)\n",
				replacement:
					"\t\tconst held = heldFieldsAt(picked)\n\t\tfor (let i = 0; i < 2 ** (site.read.bound.length - held.length); i++) {\n\t\t\tdeterminedKey(at, site.read.relation, held.map((f) => f.field), place, from)\n\t\t}\n",
				why: "A key determined at every set of the fields held at some choices and not others, as heldPatterns doubled on each: 2^m keys of the heldSome shape, past the bound at m = 4, 8 and 12."
			}
		]
	})
