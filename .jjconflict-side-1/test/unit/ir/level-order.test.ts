/**
 * The levels of an installation are one order and one relation over them (ir/desc.ts levelOrder, levelsBelow): Kahn's
 * topological order of the levels the top's bases reach, the least by name first wherever several may come next, and
 * each level's places below it. Every reader of a level's place reads the relation (levelWithin, levelUnder), never a
 * comparison of places, so a level over several bases is placed as a level over one is.
 *
 * The box: every level DAG of up to four levels named by any order of a, b, c, d, each level after the first over a
 * non-empty list of the levels drawn before it, in any order, under one top over every level no other is over.
 *
 * Oracle (specification): the order holds each level once, each after every level it is over; the places below a
 * level are exactly the levels its bases reach (a walk of the bases); the order of a level's own levels is the order
 * of the top's restricted to them, so a level compiled alone orders its levels as the installation does; the order
 * is the same whatever order each level lists its bases in; and a tower's order is its chain.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen, shuffled } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { levelOrder, levelsBelow, levelUnder, levelWithin } from "#compiler/ir/desc.ts"

/** A drawn level: its name and the levels it is over, by name, in its list's order. */
interface Level {
	readonly name: string
	readonly bases: ReadonlyArray<Level>
}

type Feature = "a tower" | "a level over several bases" | "a level two others share" | "siblings"

const NAMES = [
	["a", "b", "c", "d"],
	["d", "c", "b", "a"],
	["b", "d", "a", "c"],
	["c", "a", "d", "b"]
] as const

/** The drawn levels in the order they were drawn, each over a non-empty list of the ones before it. */
interface Drawn {
	readonly names: ReadonlyArray<string>
	readonly bases: ReadonlyArray<ReadonlyArray<number>>
}

const drawnGen: Gen<Drawn> = (source) => {
	const names = source.draw(element(NAMES))
	const count = source.draw(element([1, 2, 3, 4] as const))
	const bases: Array<ReadonlyArray<number>> = [[]]
	for (let i = 1; i < count; i += 1) {
		bases.push(
			source.draw(
				shuffled(
					Array.from({ length: i }, (_, k) => k),
					{ min: 1, max: i }
				)
			)
		)
	}
	return { names: names.slice(0, count), bases }
}

/** The drawn levels as descriptions, each level's bases in its list's order or reversed, under one top. */
const levelsOf = (d: Drawn, reversed: boolean): ReadonlyArray<Level> => {
	const built: Array<Level> = []
	for (const [i, name] of d.names.entries()) {
		const own = Arr.map(defined(d.bases[i], "a level's bases"), (b) =>
			defined(built[b], "a base drawn before its level")
		)
		built.push({ name, bases: reversed ? Arr.reverse(own) : own })
	}
	const over = new Set(d.bases.flat())
	const tops = Arr.filter(built, (_, i) => !over.has(i))
	return [...built, { name: "top", bases: tops }]
}

/** The names every level's bases reach, by a walk of them: the oracle of the places below a level. */
const reachOf = (level: Level): ReadonlySet<string> => {
	const out = new Set<string>()
	const walk = (l: Level): void => {
		for (const b of l.bases) {
			if (!out.has(b.name)) {
				out.add(b.name)
				walk(b)
			}
		}
	}
	walk(level)
	return out
}

/** A level's order is the installation's, every level placed after the levels it is over, by one relation. */
export const theLevelsOfAnInstallationAreOneOrderAndOneRelationOverThem = property.exhaust(
	finite(drawnGen),
	{
		box: "every level DAG of up to four levels, named in four orders, each level over a non-empty list of earlier levels in any order, under one top",
		needs: {},
		situations: [
			"a tower",
			"a level over several bases",
			"a level two others share",
			"siblings"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: Case<Feature>) => (d: Drawn) =>
			Effect.sync(() => {
				const levels = levelsOf(d, false)
				const top = defined(levels.at(-1), "the top")
				const order = levelOrder(top)
				const names: ReadonlyArray<string> = Arr.map(order, (l) => l.name)
				const where = Arr.join(
					Arr.map(
						levels,
						(l) =>
							`${l.name} over [${Arr.join(
								Arr.map(l.bases, (b) => b.name),
								","
							)}]`
					),
					"; "
				)
				assertThat(names, multisetOf(Arr.map(levels, (l) => l.name)), `${where}: each level once`)
				const at = new Map(Arr.map(names, (n, i) => [n, i] as const))
				const place = (l: Level): number => defined(at.get(l.name), `${l.name}'s place`)
				const places = levelsBelow(order)
				for (const l of order) {
					for (const b of l.bases) {
						assert.ok(place(b) < place(l), `${where}: ${b.name} before ${l.name}, a level over it`)
					}
					const reach = reachOf(l)
					assertThat(
						Arr.map([...defined(places[place(l)], "a place").below], (i) =>
							defined(names[i], "a placed name")
						),
						setOf([...reach]),
						`${where}: the levels below ${l.name} are the levels its bases reach`
					)
					for (const m of order) {
						assert.equal(
							levelWithin(places, place(m), place(l)),
							m === l || reach.has(m.name),
							`${where}: ${m.name} within ${l.name}`
						)
						assert.equal(
							levelUnder(places, place(m), place(l)),
							reach.has(m.name),
							`${where}: ${m.name} under ${l.name}`
						)
					}
					assert.deepEqual<ReadonlyArray<string>>(
						Arr.map(levelOrder(l), (x) => x.name),
						Arr.filter(names, (n) => n === l.name || reach.has(n)),
						`${where}: ${l.name}'s own order is the installation's restricted to its levels`
					)
				}
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.map(levelOrder(defined(levelsOf(d, true).at(-1), "the top")), (l) => l.name),
					names,
					`${where}: the order is the same whatever order each level lists its bases in`
				)
				const tower = Arr.every(d.bases, (b, i) => i === 0 || (b.length === 1 && b[0] === i - 1))
				if (tower) {
					k.note("a tower")
					assert.deepEqual(names, [...d.names, "top"], `${where}: a tower's order is its chain`)
				}
				if (Arr.some(levels, (l) => l.bases.length > 1)) {
					k.note("a level over several bases")
				}
				if (Arr.some(levels, (l) => Arr.filter(levels, (m) => m.bases.includes(l)).length > 1)) {
					k.note("a level two others share")
				}
				if (
					Arr.some(order, (l) =>
						Arr.some(order, (m) => l !== m && !reachOf(l).has(m.name) && !reachOf(m).has(l.name))
					)
				) {
					k.note("siblings")
				}
			}),
		oracle: {
			kind: "specification",
			name: "a topological order, each level's places below it its bases' reach, a level's own order the installation's restricted, independent of base order, a tower's its chain"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original:
					"\tconst byName = [...levels.reached].toSorted((x, y) => compareStrings(x.name, y.name))\n",
				replacement: "\tconst byName = [...levels.reached]\n",
				why: "Ties broken by the order the walk reached the levels in, its bases' list order: a level listing its bases the other way orders them otherwise, and a level compiled alone orders its levels unlike the installation."
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original:
					'\t\t\tfor (const under of defined(below[b], "a base\'s levels below, placed before it").below) {\n\t\t\t\town.add(under)\n\t\t\t}\n',
				replacement: "",
				why: "A level's places below it its bases alone: a level two bases down reads as no level of it, so a statement over a root's relation from two levels up is refused as over a sibling."
			}
		]
	}
)
