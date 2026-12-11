/** What the property of chain-reach.test.ts reads: its drawn regions and stores, and the descents a chain makes. */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { array, element, type Gen, int, shuffled } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { conservativeMeta, type NodeOf } from "#compiler/ir/rel.ts"
import type { ChainStep } from "#compiler/lower/optimize/cte-policy/index.ts"
import { int4Type } from "#test/support/oracle/gen/domain.ts"
import { normalQuery } from "#test/support/oracle/gen/query.ts"
import { Q } from "#test/support/unit/lower/conservative/fixtures.ts"

export type Feature =
	| "two fan-outs a later step equates"
	| "a key read at the outside value"
	| "a region of two components"
	| "a chain that stops"

/** The variables a region's columns bind: `o`, the one the head row binds (outside), and four of the region's own. */
const variables = ["o", "a", "b", "c", "d"] as const
type Variable = (typeof variables)[number]

/**
 * A stored relation of the region: its columns, each binding a distinct variable, in order, its declared key the first
 * `key` of them; and its rows, each a value from 0 to 2 for each column but o's, 0, the head row's, the last of two
 * rows one key keeps.
 */
interface Relation {
	readonly binds: ReadonlyArray<Variable>
	readonly key: number
	readonly rows: ReadonlyArray<ReadonlyArray<number>>
}

/** A case: three or four relations, the first binding `o`, written in the region in `placement` order. */
interface Case {
	readonly relations: ReadonlyArray<Relation>
	readonly placement: ReadonlyArray<number>
}

const relationGen =
	(first: boolean): Gen<Relation> =>
	(s) => {
		const own = s.draw(shuffled(variables.slice(1), { min: first ? 1 : 2, max: 3 }))
		const binds = first
			? ["o" as const, ...own]
			: s.draw(element([false, true]))
				? ["o" as const, ...own]
				: own
		const key = s.draw(int(1, binds.length))
		const drawn = s.draw(
			array(array(int(0, 2), { min: binds.length, max: binds.length }), { min: 0, max: 8 })
		)
		const rows = Arr.map(drawn, (r) => Arr.map(r, (value, k) => (binds[k] === "o" ? 0 : value)))
		const kept = new Map(
			Arr.map(rows, (r) => [Arr.join(Arr.map(r.slice(0, key), String), ","), r] as const)
		)
		return { binds, key, rows: [...kept.values()] }
	}

export const caseGen: Gen<Case> = (s) => {
	const count = s.draw(int(3, 4))
	const relations = Array.from({ length: count }, (_, i) => s.draw(relationGen(i === 0)))
	const placement = s.draw(
		shuffled(
			Array.from({ length: count }, (_, i) => i),
			{ min: count, max: count }
		)
	)
	return { relations, placement }
}

/** The case's region as the normalized DAG states it, and the relation each occurrence reads, by its name. */
export const regionOf = (
	c: Case
): {
	readonly region: NodeOf<"MatchRegion">
	readonly relationOf: ReadonlyMap<string, Relation>
} => {
	const q = new Q()
	const relationOf = new Map<string, Relation>()
	const occurrences = Arr.map(c.placement, (i) => {
		const r = defined(c.relations[i], "a relation at each place")
		const columns = Arr.map(r.binds, (_, k) => `c${String(k)}`)
		const source = q.base(
			{
				name: `R${String(i)}`,
				heading: Arr.map(columns, (name) => ({ name: statedFieldName(name), type: int4Type })),
				primaryKey: columns.slice(0, r.key)
			},
			conservativeMeta
		)
		relationOf.set(`R${String(i)}`, r)
		return {
			source,
			bind: Rec.fromEntries(Arr.map(r.binds, (v, k) => [`c${String(k)}`, v] as const)),
			constants: {}
		}
	})
	const root = q.region(occurrences)
	const [region, ...more] = Arr.filter(
		topoOrder(normalQuery(q.b.build(Arr.of(root)))),
		(n): n is NodeOf<"MatchRegion"> => n.kind === "MatchRegion"
	)
	if (region === undefined || more.length > 0) {
		throw new Error("the case's DAG holds one region")
	}
	return { region, relationOf }
}

type Row = ReadonlyMap<Variable, number>

/** The head row's one binding: o = 0. */
const outsideRow: ReadonlyArray<Row> = [new Map<Variable, number>([["o", 0]])]

/** The join of `relations` at the outside value o = 0: every assignment of their variables each relation holds a row of. */
const joinOf = (relations: ReadonlyArray<Relation>): ReadonlyArray<Row> =>
	Arr.reduce(relations, outsideRow, (rows, r) => Arr.flatMap(rows, (row) => extended(row, r)))

/** `row` extended by each row of `r` that agrees with it on every variable it binds. */
const extended = (row: Row, r: Relation): ReadonlyArray<Row> =>
	Arr.flatMap(r.rows, (values) =>
		Arr.every(r.binds, (v, k) => !row.has(v) || row.get(v) === values[k])
			? [new Map([...row, ...Arr.map(r.binds, (v, k) => [v, values[k] ?? 0] as const)])]
			: []
	)

/**
 * The index descents a chain's nested loop makes: its first step once, each later step once for each row of the join
 * of the steps before it.
 */
export const descentsOf = (steps: ReadonlyArray<Relation>): number =>
	Arr.reduce(steps, { descents: 0, rows: joinOf([]) }, (at, r, i) => ({
		descents: at.descents + (i === 0 ? 1 : at.rows.length),
		rows: Arr.flatMap(at.rows, (row) => extended(row, r))
	})).descents

/**
 * The most rows any step of a chain over `relations` may be read beside, by the region's own rows: the classes the
 * outside value fixes, and every class of a relation whose declared key those classes hold (at most one row, a
 * constant of the read), are constants; the rest relate the region's other relations into components; and the bound is
 * the product, over the components, of the rows of the largest join of relations of the component its equalities
 * connect, each with the constants' relations beside it. A chain that read one fan-out beside every row of another its
 * equalities relate only through a later step makes more: (files) × (slots) where each is at most one of them.
 */
/**
 * The structure of a region's relations at the outside value: its constants (`constant`, o and every class of a
 * relation whose declared key they hold, closed; `constants`, those relations, each at most one row) and its
 * components, the other relations each two of which `linked` relates by a class no constant holds, through others.
 */
const structureOf = (relations: ReadonlyArray<Relation>) => {
	const constant = new Set<Variable>(["o"])
	const constants = new Set<Relation>()
	for (let grown = true; grown;) {
		grown = false
		for (const r of relations) {
			if (constants.has(r) || !Arr.every(r.binds.slice(0, r.key), (v) => constant.has(v))) {
				continue
			}
			constants.add(r)
			for (const v of r.binds) {
				constant.add(v)
			}
			grown = true
		}
	}
	const linked = (a: Relation, b: Relation): boolean =>
		Arr.some(a.binds, (v) => !constant.has(v) && b.binds.includes(v))
	const components = Arr.reduce(
		Arr.filter(relations, (r) => !constants.has(r)),
		Arr.empty<ReadonlyArray<Relation>>(),
		(comps, r) => {
			const joined = Arr.filter(comps, (comp) => Arr.some(comp, (p) => linked(p, r)))
			return [
				...Arr.filter(comps, (comp) => Arr.every(joined, (j) => j !== comp)),
				[r, ...Arr.flatMap(joined, (comp) => comp)]
			]
		}
	)
	return { constants: [...constants], components, linked }
}

/** Whether `set` is one relation or more that `linked` relates, each to the others through the set. */
const connected = (
	set: ReadonlyArray<Relation>,
	linked: (a: Relation, b: Relation) => boolean
): boolean => {
	const [first] = set
	if (first === undefined) {
		return false
	}
	const seen = new Set([first])
	for (let grown = true; grown;) {
		grown = false
		for (const r of set) {
			if (!seen.has(r) && Arr.some([...seen], (p) => linked(p, r))) {
				seen.add(r)
				grown = true
			}
		}
	}
	return seen.size === set.length
}

/**
 * The most rows any step of a chain over `relations` may be read beside, by the region's own rows (structureOf): the
 * product, over its components, of the rows of the largest join of relations of the component its equalities connect,
 * each with the constants' relations beside it. A chain that read one fan-out beside every row of another its
 * equalities relate only through a later step makes more: (files) × (slots) where each is at most one of them.
 */
export const rowsAtMost = (relations: ReadonlyArray<Relation>): number => {
	const { constants, components, linked } = structureOf(relations)
	return Arr.reduce(components, 1, (product, comp) => {
		const subsets = Array.from({ length: 2 ** comp.length - 1 }, (_, m) =>
			Arr.filter(comp, (_, i) => (((m + 1) >> i) & 1) === 1)
		)
		const largest = Arr.reduce(
			Arr.filter(subsets, (set) => connected(set, linked)),
			1,
			(most, set) => Math.max(most, joinOf([...constants, ...set]).length)
		)
		return product * largest
	})
}

/** The features a case reaches (Feature), its chain of `steps` steps. */
export const featuresOf = (c: Case, steps: number): ReadonlyArray<Feature> => {
	const { constants, components, linked } = structureOf(c.relations)
	const equated = Arr.some(components, (comp) =>
		Arr.some(comp, (a) => Arr.some(comp, (b) => a !== b && !linked(a, b)))
	)
	return [
		...(equated ? ["two fan-outs a later step equates" as const] : []),
		...(constants.length > 0 ? ["a key read at the outside value" as const] : []),
		...(components.length > 1 ? ["a region of two components" as const] : []),
		...(steps < c.relations.length ? ["a chain that stops" as const] : [])
	]
}

/** The relations of `steps`, in order. */
export const stepRelations = (
	steps: ReadonlyArray<ChainStep>,
	relationOf: ReadonlyMap<string, Relation>
): ReadonlyArray<Relation> =>
	Arr.map(steps, (s) =>
		defined(
			s.occurrence.source.kind === "Base"
				? relationOf.get(s.occurrence.source.relation)
				: undefined,
			"each step's relation"
		)
	)

/**
 * Whether some order reads every relation of the case as a chain may (a specification, by enumeration): each step bound
 * on a leading column of its declared key by o or a variable a step before it binds, or, once a step is placed, a
 * relation sharing no variable with any other (read whole beside the rest); and, after the first step that may read
 * more than one row (a fan-out, any step but a key), each step a key, or one sharing a variable no constant holds with a
 * fan-out before it, or the first of another component, which no relation left relates to a fan-out placed. A key
 * reaching no fan-out is a constant: its variables join o's.
 */
export const wholeOrderExists = (relations: ReadonlyArray<Relation>): boolean => {
	const shares = (a: Relation, b: Relation, fixed: ReadonlySet<Variable>): boolean =>
		Arr.some(a.binds, (v) => !fixed.has(v) && b.binds.includes(v))
	const related = (
		r: Relation,
		fanned: ReadonlyArray<Relation>,
		fixed: ReadonlySet<Variable>
	): boolean => {
		const seen = new Set([r])
		for (let grown = true; grown;) {
			grown = false
			for (const q of relations) {
				if (!seen.has(q) && Arr.some([...seen], (p) => shares(p, q, fixed))) {
					seen.add(q)
					grown = true
				}
			}
		}
		return Arr.some(fanned, (f) => seen.has(f))
	}
	const orders = (
		left: ReadonlyArray<Relation>,
		bound: ReadonlySet<Variable>,
		fixed: ReadonlySet<Variable>,
		fanned: ReadonlyArray<Relation>,
		placed: number
	): boolean =>
		left.length === 0 ||
		Arr.some(left, (r) => {
			const rest = Arr.filter(left, (q) => q !== r)
			const whole = Arr.every(r.binds.slice(0, r.key), (v) => bound.has(v))
			const prefix = r.binds[0] !== undefined && bound.has(r.binds[0])
			const alone =
				placed > 0 &&
				Arr.every(r.binds, (v) => !bound.has(v)) &&
				Arr.every(relations, (q) => q === r || !shares(r, q, new Set()))
			const reaches = Arr.some(fanned, (f) => shares(r, f, fixed))
			const admitted =
				fanned.length === 0 ||
				whole ||
				reaches ||
				Arr.every(rest, (q) => !related(q, fanned, fixed))
			const constant = whole && !reaches
			return (
				(prefix || alone) &&
				admitted &&
				orders(
					rest,
					new Set([...bound, ...r.binds]),
					constant ? new Set([...fixed, ...r.binds]) : fixed,
					constant ? fanned : [...fanned, r],
					placed + 1
				)
			)
		})
	return orders(relations, new Set(["o"]), new Set(["o"]), [], 0)
}
