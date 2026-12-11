/**
 * A read keyed through the sites its bound fields determine (analysis/isolation/borrows.ts determinedSites) locks every
 * row it finds: at each choice of an arm of every UNION its fields' bindings hold, some site it takes is a key whose
 * fields all hold a value in that row and whose values are among the values they hold there; and a refusal that says
 * no key is determined (KeyMissing `unbound`) is one some row bears out. determinedSites reads bindings arm by arm and
 * member by member and keys by a condition tree rather than by every choice, which exact keying would need and which is
 * NP-hard (its doc), so it may take sites no row needs, or refuse a read only two UNIONs chosen together key
 * (`correlated`): never a row left unlocked, never an `unbound` refusal of a keyed read.
 *
 * The box: R(u, f1 … fn) insert-only under U at u (test/support/determined-read.ts), n = 2 or 3, read with u unbound,
 * each field bound to a drawn binding: a parameter, an own column, a UNION at rows 1 or 2 of two drawn arms, or a class
 * of two such UNIONs, two levels deep at most, so fields share UNIONs and classes hold correlated members; R keyed by
 * one or two drawn keys of one or two fields.
 *
 * Oracle: a second implementation, the exact choice: every assignment of an arm to rows 1 and 2, each field holding the
 * parameters its binding reaches at it (a UNION its chosen arm's, a class each member's), a key held where all its
 * fields hold one.
 *
 * Features: keyed with no shared UNION, keyed where fields share a UNION, refused.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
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

interface Drawn {
	readonly bound: ReadonlyArray<FieldBinding>
	readonly keys: ReadonlyArray<ReadonlyArray<string>>
}

type Feature = "keyed with no shared UNION" | "keyed where fields share a UNION" | "refused"

/** A binding of field `field`, `depth` levels of UNION deep at most, its parameters named after the field. */
const bindingGen =
	(field: string, depth: number, names: { next: number }): Gen<ReadBinding> =>
	(s) => {
		const leaf = (): ReadBinding => {
			names.next += 1
			return s.draw(boolean) ? param(`${field}_${names.next}`) : column(`${field}_${names.next}`)
		}
		if (depth === 0) {
			return leaf()
		}
		const union = (): ReadBinding & { readonly kind: "union" } => ({
			kind: "union",
			rows: rowsOf(s.draw(element([1, 2] as const))),
			arms: [bindingGen(field, depth - 1, names)(s), bindingGen(field, depth - 1, names)(s)]
		})
		switch (s.draw(element(["leaf", "union", "class"] as const))) {
			case "leaf":
				return leaf()
			case "union":
				return union()
			case "class":
				return { kind: "class", members: [union(), union()] }
		}
	}

const drawnGen: Gen<Drawn> = (s) => {
	const fields = s.draw(
		element([
			["f1", "f2"],
			["f1", "f2", "f3"]
		] as const)
	)
	const names = { next: 0 }
	const keyGen = (): ReadonlyArray<string> => {
		const one = s.draw(element(fields))
		const other = s.draw(element(fields))
		return one === other ? [one] : [one, other]
	}
	return {
		bound: Arr.map(fields, (field) => ({ field, by: bindingGen(field, 2, names)(s) })),
		keys: s.draw(boolean) ? [keyGen()] : [keyGen(), keyGen()]
	}
}

/** Every assignment of an arm to rows 1 and 2. */
const choices: ReadonlyArray<ReadonlyMap<number, number>> = [
	new Map([
		[1, 0],
		[2, 0]
	]),
	new Map([
		[1, 0],
		[2, 1]
	]),
	new Map([
		[1, 1],
		[2, 0]
	]),
	new Map([
		[1, 1],
		[2, 1]
	])
]

/** The parameters a binding holds at `choice`: a UNION its chosen arm's, a class every member's. */
const heldAt = (by: ReadBinding, choice: ReadonlyMap<number, number>): ReadonlyArray<string> => {
	switch (by.kind) {
		case "param":
			return [by.name]
		case "union":
			return heldAt(
				defined(by.arms[choice.get(by.rows.union) ?? 0], "an arm of a drawn UNION"),
				choice
			)
		case "class":
			return Arr.flatMap(by.members, (m) => heldAt(m, choice))
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "stored":
		case "placed":
		case "computed":
			return []
	}
}

/** The rows of the UNIONs a binding holds, each place once. */
const unionRows = (by: ReadBinding): ReadonlyArray<number> => {
	switch (by.kind) {
		case "union":
			return [by.rows.union, ...Arr.flatMap(by.arms, unionRows)]
		case "class":
			return Arr.flatMap(by.members, unionRows)
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "stored":
		case "placed":
		case "computed":
			return []
	}
}

export const aReadKeyedThroughDeterminedSitesLocksEveryRowItFindsAndRefusesAsUnboundOnlyAReadSomeRowLeavesUnkeyed =
	property.explore(drawnGen, {
		needs: {},
		situations: [
			"keyed with no shared UNION",
			"keyed where fields share a UNION",
			"refused"
		] satisfies ReadonlyArray<Feature>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				const label = Formatter.format(drawn)
				const proof = memberBorrows(determinedRead(drawn.bound), determinedInstallation(drawn.keys))
				const rows = Arr.map(choices, (choice) =>
					Arr.map(drawn.bound, (b) => ({ field: b.field, values: heldAt(b.by, choice) }))
				)
				const keyedAt = (row: (typeof rows)[number]) =>
					Arr.some(drawn.keys, (key) =>
						Arr.every(key, (f) => Arr.some(row, (h) => h.field === f && h.values.length > 0))
					)
				const [fault, ...more] = proof.faults
				if (fault !== undefined) {
					c.note("refused")
					assert.deepEqual(more, [], `${label}: one fault`)
					assert.equal(fault.kind, "key", `${label}: a key fault`)
					if (fault.kind === "key" && fault.why.kind === "unbound") {
						assert.ok(
							Arr.some(rows, (row) => !keyedAt(row)),
							`${label}: refused as unbound, though every row holds a key`
						)
					}
					return
				}
				const all = Arr.flatMap(drawn.bound, (b) => unionRows(b.by))
				c.note(
					Arr.some(all, (r, i) => all.indexOf(r) !== i)
						? "keyed where fields share a UNION"
						: "keyed with no shared UNION"
				)
				const sites = Arr.map(learnedSites(proof.borrows), (site) =>
					Arr.map(Str.split(site, ","), (pair) => {
						const [field, value] = Str.split(pair, "=:")
						return {
							field: defined(field, "a site's field"),
							value: defined(value, "a site's value")
						}
					})
				)
				for (const [i, row] of rows.entries()) {
					assert.ok(
						Arr.some(sites, (site) =>
							Arr.every(site, (f) =>
								Arr.some(row, (h) => h.field === f.field && Arr.contains(h.values, f.value))
							)
						),
						`${label}: the rows at choice ${i} lie at none of ${Formatter.format(learnedSites(proof.borrows))}`
					)
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "every assignment of an arm to rows 1 and 2, each field holding the parameters its binding reaches there"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\tmembers.every((h) => h.absent),\n",
				replacement: "\t\t\t\tmembers.some((h) => h.absent),\n",
				why: "A class called absent where any one member may hold no value, though every member equals it and one always holds a value: a read keyed only by such a class is refused as unbound while every row holds its key."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\tarms.some((h) => h.absent),\n",
				replacement: "\t\t\t\tarms.every((h) => h.absent),\n",
				why: "A UNION called held at every choice where one arm holds a value: a field whose other arm holds none is counted held, the key it determines is taken, and the rows at that arm lie at no site."
			}
		]
	})
