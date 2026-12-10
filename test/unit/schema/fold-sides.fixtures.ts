/** What the property of fold-sides.test.ts reads: its space, each case's family and fold, and the sides it restates. */

import { boolean, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import type { MonoidName } from "#compiler/core/writings.ts"
import type { SideDesc } from "#compiler/ir/desc.ts"
import { int8, natural } from "#compiler/public/fields.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { accumulatedField, drawnField, relationBuilder } from "#compiler/schema/relation.ts"
import {
	countedBuilder,
	finBuilder,
	foldBuilder,
	monoids,
	onBuilder,
	orderedBuilder,
	selectBuilder,
	sideDescOf,
	statementDescOf,
	treeBuilder
} from "#compiler/schema/statements.ts"

/**
 * A fold over one family: its kind, the width of its group (a tree's root fields', its group the root then `parent`),
 * its monoid, whether every member steps or those a predicate chooses, and, over a sequence, whether it names its
 * running pairs or hides them.
 */
interface FoldSidesCase {
	readonly kind: "ordered" | "counted" | "tree"
	readonly width: 1 | 2
	readonly monoid: MonoidName
	readonly selected: boolean
	readonly named: boolean
}

export const foldSidesGen: Gen<FoldSidesCase> = (source) => {
	const kind = source.draw(element(["ordered", "counted", "tree"] as const))
	return {
		kind,
		width: source.draw(int(1, 2)) === 1 ? 1 : 2,
		monoid: source.draw(element(["count", "sum", "or", "twos", "max", "concat"] as const)),
		selected: source.draw(boolean),
		named: kind !== "counted" && source.draw(boolean)
	}
}

export const caseText = (c: FoldSidesCase): string =>
	`a ${c.monoid} fold over a${c.kind === "ordered" ? "n" : ""} ${c.kind} family of width ${c.width}, ${c.selected ? "selected" : "every member"}, ${c.named ? "named" : "hidden"} running values`

const planesOf = (m: MonoidName): number => (m === "twos" ? 2 : 1)

/** Names `stem0`, `stem1`, … of n fields. */
const names = (stem: string, n: number): ReadonlyArray<string> =>
	Array.from({ length: n }, (_, i) => `${stem}${i}`)

/** Fields of int8 under each name. */
const int8s = (fields: ReadonlyArray<string>) =>
	Rec.fromEntries(Arr.map(fields, (f) => [f, int8] as const))

/** Accumulated int8 fields under each name. */
const accumulated = (fields: ReadonlyArray<string>) =>
	Rec.fromEntries(Arr.map(fields, (f) => [f, accumulatedField(int8, 0n, [])] as const))

/** Drawn naturals under each name. */
const drawn = (fields: ReadonlyArray<string>) =>
	Rec.fromEntries(Arr.map(fields, (f) => [f, drawnField(natural, [])] as const))

/**
 * A case's fold as the builder derives its sides, and the sides the fold's family and parts state, spelled out by
 * on(...) over the member (or its selection) and the owner: the step the family's group, then the value (none for
 * count), then each plane's (before, after) pair where named; the end the owner's key, then one end per plane.
 */
export const foldSides = (
	c: FoldSidesCase
): {
	readonly built: readonly [SideDesc, SideDesc]
	readonly stated: readonly [SideDesc, SideDesc]
} => {
	const planes = planesOf(c.monoid)
	const ends = names("e", planes)
	const pairs = Arr.flatMap(names("p", planes), (p) => [`${p}before`, `${p}after`])
	const value = c.monoid === "count" ? [] : ["x"]
	const carried = [...ends, ...pairs]
	const built = ((): {
		readonly family: unknown
		readonly member: unknown
		readonly owner: unknown
		readonly group: ReadonlyArray<string>
		readonly key: ReadonlyArray<string>
	} => {
		if (c.kind === "tree") {
			const root = names("r", c.width)
			const tree = relationBuilder(
				"T",
				{
					...int8s([...root, "x"]),
					...drawn(["parent", "at", "children", "start", "end"]),
					...accumulated(carried)
				},
				[...root, "start"],
				[]
			)
			return {
				family: treeBuilder(tree, "parent", "at", "children", []),
				member: tree,
				owner: tree,
				group: [...root, "parent"],
				key: [...root, "start"]
			}
		}
		const group = names("g", c.width)
		const key = names("k", c.width)
		const owner = relationBuilder(
			"O",
			{ ...int8s(key), ...drawn(["n"]), ...accumulated(ends) },
			key,
			[]
		)
		const slots = finBuilder(owner, "n", [])
		if (c.kind === "ordered") {
			const member = relationBuilder(
				"M",
				{ ...int8s([...group, "x"]), ...drawn(["at"]), ...accumulated(pairs) },
				[...group, "at"],
				[]
			)
			return {
				family: orderedBuilder(onBuilder(member, [...group, "at"]), slots, []),
				member,
				owner,
				group,
				key
			}
		}
		const member = relationBuilder("M", int8s([...group, "id", "x"]), [...group, "id"], [])
		return {
			family: countedBuilder(onBuilder(member, group), slots, []),
			member,
			owner,
			group,
			key
		}
	})()
	const predicate = (r: Readonly<Record<string, unknown>>) => logicValue.gt(r["x"], 0n)
	const running =
		c.kind === "counted"
			? {}
			: {
					running: c.named
						? Arr.map(names("p", planes), (p) => ({ before: `${p}before`, after: `${p}after` }))
						: "hidden"
				}
	const fold = foldBuilder(
		built.family,
		monoids[c.monoid],
		c.selected ? predicate : "every",
		{ ...(value.length === 0 ? {} : { value: "x" }), ...running, ends },
		[]
	)
	const desc = statementDescOf(fold)
	if (desc?.kind !== "fold") {
		throw new Error(`${caseText(c)} built no fold`)
	}
	const side = (source: unknown, terms: ReadonlyArray<string>): SideDesc => {
		const d = sideDescOf(onBuilder(source, terms))
		if (d === undefined) {
			throw new Error(`${caseText(c)}: on(...) built no side`)
		}
		return d
	}
	return {
		built: [desc.step, desc.end],
		stated: [
			side(c.selected ? selectBuilder(built.member, predicate, []) : built.member, [
				...built.group,
				...value,
				...(c.named ? pairs : [])
			]),
			side(built.owner, [...built.key, ...ends])
		]
	}
}
