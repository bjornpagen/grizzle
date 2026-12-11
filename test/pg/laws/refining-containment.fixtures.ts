/** What the property of refining-containment.test.ts reads: its schema and template, its space, its model and each case's run. */

import { boolean, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Data, Effect, Formatter, Option } from "effect"
import type { TheoryLaw } from "#compiler/analysis/theory/laws.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { lawsOfConstraint } from "#compiler/ir/products.ts"
import { Logic } from "#compiler/public/compute.ts"
import { domain, natural, int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	derived,
	mutable,
	on,
	relation,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import { type Seat, seatTemplate } from "#test/support/pg/fin/installed.ts"
import { attempt } from "#test/support/substrate.ts"

const lowKey = Symbol("Low")
/** A domain over int8 of the values at most 1, a sibling of natural: neither refines the other. */
const Low = domain(lowKey, "Low", int8, (x) => Logic.le(x, 1n))

const unitKey = Symbol("Unit")
/** A domain over natural of the values at most 1: a refinement of natural, and through it of int8. */
const Unit = domain(unitKey, "Unit", natural, (x) => Logic.le(x, 1n))

/** The types the schema's fields are of, each of the base carrier int8: int8, natural, Low and Unit. */
const types = ["Big", "Natural", "Low", "Unit"] as const
type TypeName = (typeof types)[number]

/** The values a case writes, -1 to 2, as each type admits them. */
const admitted: { readonly [T in TypeName]: Arr.NonEmptyReadonlyArray<number> } = {
	Big: [-1, 0, 1, 2],
	Natural: [0, 1, 2],
	Low: [-1, 0, 1],
	Unit: [0, 1]
}

/** Whether a type refines another: its domains reach it, natural and Low int8, Unit natural and int8. */
const refines = (x: TypeName, y: TypeName): boolean =>
	(x === "Natural" && y === "Big") ||
	(x === "Low" && y === "Big") ||
	(x === "Unit" && (y === "Natural" || y === "Big"))

/**
 * What a containment states: a plain one between its two tables at its unit, one whose source a literal selects, or one
 * into a derived relation of its target's values at every unit. Each target is open, so the rule judge holds each by
 * its probes (laws/model/plan.ts targetChanges), the plain and the selected one as the derived one.
 */
type Form = "plain" | "selected" | "every unit"

/** A containment of the schema: its source's field of one type into a target's of another, of one form. */
interface Pair {
	readonly from: TypeName
	readonly into: TypeName
	readonly form: Form
	/** The source relation's name. */
	readonly source: string
}

/** Each type's target: its values at g, keyed by both. */
const BigTarget = relation("BigTarget", { g: int4, v: int8 }, ["g", "v"])
const NaturalTarget = relation("NaturalTarget", { g: int4, v: natural }, ["g", "v"])
const LowTarget = relation("LowTarget", { g: int4, v: Low }, ["g", "v"])
const UnitTarget = relation("UnitTarget", { g: int4, v: Unit }, ["g", "v"])

/**
 * Each pair of two types' sources, a row's value at g of the first type with its kind: one a foreign key holds in the
 * second type's target, and one whose rows of kind 1 the judge holds there.
 */
const NaturalInBig = relation("NaturalInBig", { g: int4, v: natural, kind: int4 }, ["g", "v"])
const LowInBig = relation("LowInBig", { g: int4, v: Low, kind: int4 }, ["g", "v"])
const UnitInBig = relation("UnitInBig", { g: int4, v: Unit, kind: int4 }, ["g", "v"])
const BigInNatural = relation("BigInNatural", { g: int4, v: int8, kind: int4 }, ["g", "v"])
const LowInNatural = relation("LowInNatural", { g: int4, v: Low, kind: int4 }, ["g", "v"])
const UnitInNatural = relation("UnitInNatural", { g: int4, v: Unit, kind: int4 }, ["g", "v"])
const BigInLow = relation("BigInLow", { g: int4, v: int8, kind: int4 }, ["g", "v"])
const NaturalInLow = relation("NaturalInLow", { g: int4, v: natural, kind: int4 }, ["g", "v"])
const UnitInLow = relation("UnitInLow", { g: int4, v: Unit, kind: int4 }, ["g", "v"])
const BigInUnit = relation("BigInUnit", { g: int4, v: int8, kind: int4 }, ["g", "v"])
const NaturalInUnit = relation("NaturalInUnit", { g: int4, v: natural, kind: int4 }, ["g", "v"])
const LowInUnit = relation("LowInUnit", { g: int4, v: Low, kind: int4 }, ["g", "v"])
const NaturalInBigJudged = relation("NaturalInBigJudged", { g: int4, v: natural, kind: int4 }, [
	"g",
	"v"
])
const LowInBigJudged = relation("LowInBigJudged", { g: int4, v: Low, kind: int4 }, ["g", "v"])
const UnitInBigJudged = relation("UnitInBigJudged", { g: int4, v: Unit, kind: int4 }, ["g", "v"])
const BigInNaturalJudged = relation("BigInNaturalJudged", { g: int4, v: int8, kind: int4 }, [
	"g",
	"v"
])
const LowInNaturalJudged = relation("LowInNaturalJudged", { g: int4, v: Low, kind: int4 }, [
	"g",
	"v"
])
const UnitInNaturalJudged = relation("UnitInNaturalJudged", { g: int4, v: Unit, kind: int4 }, [
	"g",
	"v"
])
const BigInLowJudged = relation("BigInLowJudged", { g: int4, v: int8, kind: int4 }, ["g", "v"])
const NaturalInLowJudged = relation("NaturalInLowJudged", { g: int4, v: natural, kind: int4 }, [
	"g",
	"v"
])
const UnitInLowJudged = relation("UnitInLowJudged", { g: int4, v: Unit, kind: int4 }, ["g", "v"])
const BigInUnitJudged = relation("BigInUnitJudged", { g: int4, v: int8, kind: int4 }, ["g", "v"])
const NaturalInUnitJudged = relation("NaturalInUnitJudged", { g: int4, v: natural, kind: int4 }, [
	"g",
	"v"
])
const LowInUnitJudged = relation("LowInUnitJudged", { g: int4, v: Low, kind: int4 }, ["g", "v"])

/**
 * Each pair's source whose every value a probe holds among the second type's values at any unit (`Values`), a
 * containment into a derived relation that reads across units, so no unit holds it and the judge's probes do.
 */
const NaturalInBigProbed = relation("NaturalInBigProbed", { g: int4, v: natural, kind: int4 }, [
	"g",
	"v"
])
const LowInBigProbed = relation("LowInBigProbed", { g: int4, v: Low, kind: int4 }, ["g", "v"])
const UnitInBigProbed = relation("UnitInBigProbed", { g: int4, v: Unit, kind: int4 }, ["g", "v"])
const BigInNaturalProbed = relation("BigInNaturalProbed", { g: int4, v: int8, kind: int4 }, [
	"g",
	"v"
])
const LowInNaturalProbed = relation("LowInNaturalProbed", { g: int4, v: Low, kind: int4 }, [
	"g",
	"v"
])
const UnitInNaturalProbed = relation("UnitInNaturalProbed", { g: int4, v: Unit, kind: int4 }, [
	"g",
	"v"
])
const BigInLowProbed = relation("BigInLowProbed", { g: int4, v: int8, kind: int4 }, ["g", "v"])
const NaturalInLowProbed = relation("NaturalInLowProbed", { g: int4, v: natural, kind: int4 }, [
	"g",
	"v"
])
const UnitInLowProbed = relation("UnitInLowProbed", { g: int4, v: Unit, kind: int4 }, ["g", "v"])
const BigInUnitProbed = relation("BigInUnitProbed", { g: int4, v: int8, kind: int4 }, ["g", "v"])
const NaturalInUnitProbed = relation("NaturalInUnitProbed", { g: int4, v: natural, kind: int4 }, [
	"g",
	"v"
])
const LowInUnitProbed = relation("LowInUnitProbed", { g: int4, v: Low, kind: int4 }, ["g", "v"])

/**
 * The schema the property installs: every type's target, open in the unit G, and each ordered pair of two types'
 * containments, a plain one into the target at its every field and one whose source is selected by a literal, each
 * into an open target, which the judge's probes hold (laws/model/plan.ts targetChanges). Each pairs fields of one base carrier, int8, of two types: a refinement
 * with its base either way, or two domains neither of which refines the other.
 */
const Refining = schema(
	"RefiningContainment",
	[
		BigTarget,
		NaturalTarget,
		LowTarget,
		UnitTarget,
		NaturalInBig,
		LowInBig,
		UnitInBig,
		BigInNatural,
		LowInNatural,
		UnitInNatural,
		BigInLow,
		NaturalInLow,
		UnitInLow,
		BigInUnit,
		NaturalInUnit,
		LowInUnit,
		NaturalInBigJudged,
		LowInBigJudged,
		UnitInBigJudged,
		BigInNaturalJudged,
		LowInNaturalJudged,
		UnitInNaturalJudged,
		BigInLowJudged,
		NaturalInLowJudged,
		UnitInLowJudged,
		BigInUnitJudged,
		NaturalInUnitJudged,
		LowInUnitJudged,
		NaturalInBigProbed,
		LowInBigProbed,
		UnitInBigProbed,
		BigInNaturalProbed,
		LowInNaturalProbed,
		UnitInNaturalProbed,
		BigInLowProbed,
		NaturalInLowProbed,
		UnitInLowProbed,
		BigInUnitProbed,
		NaturalInUnitProbed,
		LowInUnitProbed
	],
	[
		unit("G", { g: int4 }, "keyed"),
		mutable(BigTarget),
		mutable(NaturalTarget),
		mutable(LowTarget),
		mutable(UnitTarget),
		contained(on(NaturalInBig, "g", "v"), on(BigTarget, "g", "v")),
		contained(on(LowInBig, "g", "v"), on(BigTarget, "g", "v")),
		contained(on(UnitInBig, "g", "v"), on(BigTarget, "g", "v")),
		contained(on(BigInNatural, "g", "v"), on(NaturalTarget, "g", "v")),
		contained(on(LowInNatural, "g", "v"), on(NaturalTarget, "g", "v")),
		contained(on(UnitInNatural, "g", "v"), on(NaturalTarget, "g", "v")),
		contained(on(BigInLow, "g", "v"), on(LowTarget, "g", "v")),
		contained(on(NaturalInLow, "g", "v"), on(LowTarget, "g", "v")),
		contained(on(UnitInLow, "g", "v"), on(LowTarget, "g", "v")),
		contained(on(BigInUnit, "g", "v"), on(UnitTarget, "g", "v")),
		contained(on(NaturalInUnit, "g", "v"), on(UnitTarget, "g", "v")),
		contained(on(LowInUnit, "g", "v"), on(UnitTarget, "g", "v")),
		contained(
			on(
				select(NaturalInBigJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(BigTarget, "g", "v")
		),
		contained(
			on(
				select(LowInBigJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(BigTarget, "g", "v")
		),
		contained(
			on(
				select(UnitInBigJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(BigTarget, "g", "v")
		),
		contained(
			on(
				select(BigInNaturalJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(NaturalTarget, "g", "v")
		),
		contained(
			on(
				select(LowInNaturalJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(NaturalTarget, "g", "v")
		),
		contained(
			on(
				select(UnitInNaturalJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(NaturalTarget, "g", "v")
		),
		contained(
			on(
				select(BigInLowJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(LowTarget, "g", "v")
		),
		contained(
			on(
				select(NaturalInLowJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(LowTarget, "g", "v")
		),
		contained(
			on(
				select(UnitInLowJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(LowTarget, "g", "v")
		),
		contained(
			on(
				select(BigInUnitJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(UnitTarget, "g", "v")
		),
		contained(
			on(
				select(NaturalInUnitJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(UnitTarget, "g", "v")
		),
		contained(
			on(
				select(LowInUnitJudged, (s) => Logic.eq(s.kind, 1)),
				"g",
				"v"
			),
			on(UnitTarget, "g", "v")
		)
	]
)

/** Each type's values at every unit: its target's, projected away from their unit g. */
const BigValues = derived(
	"BigValues",
	query(Refining).rule((r) => {
		const t = v(BigTarget, "t")
		return r.match(BigTarget, { g: t.g, v: t.v }).find({ v: t.v })
	})
)
const NaturalValues = derived(
	"NaturalValues",
	query(Refining).rule((r) => {
		const t = v(NaturalTarget, "t")
		return r.match(NaturalTarget, { g: t.g, v: t.v }).find({ v: t.v })
	})
)
const LowValues = derived(
	"LowValues",
	query(Refining).rule((r) => {
		const t = v(LowTarget, "t")
		return r.match(LowTarget, { g: t.g, v: t.v }).find({ v: t.v })
	})
)
const UnitValues = derived(
	"UnitValues",
	query(Refining).rule((r) => {
		const t = v(UnitTarget, "t")
		return r.match(UnitTarget, { g: t.g, v: t.v }).find({ v: t.v })
	})
)

/**
 * The level the property installs over Refining: each type's values, and each pair's probed containment into them,
 * a rule over a query no unit holds, which the judge's probes discharge.
 */
const RefiningProbes = schema.extend(
	[Refining],
	"RefiningProbes",
	[BigValues, NaturalValues, LowValues, UnitValues],
	[
		contained(on(NaturalInBigProbed, "v"), on(BigValues, "v")),
		contained(on(LowInBigProbed, "v"), on(BigValues, "v")),
		contained(on(UnitInBigProbed, "v"), on(BigValues, "v")),
		contained(on(BigInNaturalProbed, "v"), on(NaturalValues, "v")),
		contained(on(LowInNaturalProbed, "v"), on(NaturalValues, "v")),
		contained(on(UnitInNaturalProbed, "v"), on(NaturalValues, "v")),
		contained(on(BigInLowProbed, "v"), on(LowValues, "v")),
		contained(on(NaturalInLowProbed, "v"), on(LowValues, "v")),
		contained(on(UnitInLowProbed, "v"), on(LowValues, "v")),
		contained(on(BigInUnitProbed, "v"), on(UnitValues, "v")),
		contained(on(NaturalInUnitProbed, "v"), on(UnitValues, "v")),
		contained(on(LowInUnitProbed, "v"), on(UnitValues, "v"))
	]
)

/** Each type's target relation's name. */
const targetOf = (t: TypeName): string => `${t}Target`

/** Each form's sources' suffix. */
const suffix: { readonly [F in Form]: string } = {
	plain: "",
	selected: "Judged",
	"every unit": "Probed"
}

/** Each ordered pair of two types, a source's into a target's. */
const ordered: Arr.NonEmptyReadonlyArray<readonly [TypeName, TypeName]> = [
	["Natural", "Big"],
	["Low", "Big"],
	["Unit", "Big"],
	["Big", "Natural"],
	["Low", "Natural"],
	["Unit", "Natural"],
	["Big", "Low"],
	["Natural", "Low"],
	["Unit", "Low"],
	["Big", "Unit"],
	["Natural", "Unit"],
	["Low", "Unit"]
]

/** Every containment of the schema, each ordered pair of two types once for each form. */
const pairs: Arr.NonEmptyReadonlyArray<Pair> = Arr.flatMap(
	["plain", "selected", "every unit"] as const,
	(form) =>
		Arr.map(ordered, ([from, into]) => ({
			from,
			into,
			form,
			source: `${from}In${into}${suffix[form]}`
		}))
)

/** Every relation of the schema, by name: the targets, then the sources. */
export const relations: Arr.NonEmptyReadonlyArray<string> = Arr.appendAll(
	Arr.map(types, targetOf),
	Arr.map(pairs, (p) => p.source)
)

/** Refining installed once per member (fin/installed.ts seatTemplate), a clone of which each case takes. */
export const refiningTemplate = seatTemplate(import.meta, RefiningProbes, "refining_containment")

/** A source's row: its value, of its type, and its kind, 1 where the judge holds it. */
interface SourceRow {
	readonly v: number
	readonly kind: 0 | 1
}

/** A target row a state drops: of a type's target, at the unit of an earlier state, at a value. */
interface Drop {
	readonly type: TypeName
	readonly g: number
	readonly v: number
}

/**
 * One state, a transaction at a unit of its own: each target's values and each source's rows it inserts there, by name,
 * a relation absent holding none, and the target rows of earlier units it deletes, each open in the unit G.
 */
interface State {
	readonly targets: { readonly [T in TypeName]: ReadonlyArray<number> }
	readonly sources: ReadonlyMap<string, ReadonlyArray<SourceRow>>
	readonly drops: ReadonlyArray<Drop>
}

/** A row of a relation at a unit. */
interface At<R> {
	readonly g: number
	readonly row: R
}

/** What the database holds: each type's target values and each source's rows, each at its unit. */
interface Db {
	readonly targets: { readonly [T in TypeName]: ReadonlyArray<At<number>> }
	readonly sources: ReadonlyMap<string, ReadonlyArray<At<SourceRow>>>
}

const emptyDb: Db = { targets: { Big: [], Natural: [], Low: [], Unit: [] }, sources: new Map() }

/** `db` with `state` written at the unit g: its rows inserted there, and its drops deleted. */
const written = (db: Db, state: State, g: number): Db => {
	const kept = (t: TypeName): ReadonlyArray<At<number>> =>
		Arr.filter(
			db.targets[t],
			(x) => !Arr.some(state.drops, (d) => d.type === t && d.g === x.g && d.v === x.row)
		)
	const targets = (t: TypeName): ReadonlyArray<At<number>> => [
		...kept(t),
		...Arr.map(state.targets[t], (v) => ({ g, row: v }))
	]
	return {
		targets: {
			Big: targets("Big"),
			Natural: targets("Natural"),
			Low: targets("Low"),
			Unit: targets("Unit")
		},
		sources: new Map(
			Arr.map(pairs, (p) => [
				p.source,
				[
					...(db.sources.get(p.source) ?? []),
					...Arr.map(state.sources.get(p.source) ?? [], (row) => ({ g, row }))
				]
			])
		)
	}
}

/** Whether a source row must find its value in its target: every row of a foreign key's or a probe's, a judged one's of kind 1. */
const held = (p: Pair, row: SourceRow): boolean => p.form !== "selected" || row.kind === 1

/**
 * Whether the database's target of a pair holds a source row: its target at the row's unit and value, or for a probe's,
 * its type's values at any unit, which no unit holds.
 */
const holds = (db: Db, p: Pair, at: At<SourceRow>): boolean =>
	Arr.some(
		db.targets[p.into],
		(x) => x.row === at.row.v && (p.form === "every unit" || x.g === at.g)
	)

/** The containments a database breaks, as their laws say: a held row of its source its target holds not. */
const brokenIn = (db: Db): ReadonlyArray<Pair> =>
	Arr.filter(pairs, (p) =>
		Arr.some(db.sources.get(p.source) ?? [], (at) => held(p, at.row) && !holds(db, p, at))
	)

/** A subset of some values, each kept or not. */
const subsetOf =
	<A>(values: ReadonlyArray<A>): Gen<ReadonlyArray<A>> =>
	(s) =>
		Arr.filter(values, () => s.draw(boolean))

/** Each type's target values, a subset of the values it admits. */
const targetsGen: Gen<State["targets"]> = (s) => ({
	Big: s.draw(subsetOf(admitted.Big)),
	Natural: s.draw(subsetOf(admitted.Natural)),
	Low: s.draw(subsetOf(admitted.Low)),
	Unit: s.draw(subsetOf(admitted.Unit))
})

/**
 * A pair's rows over targets: a subset of the values its source's type admits, each of a drawn kind, drawn from those
 * its target holds where `lawful`, so none it holds breaks the containment.
 */
const rowsGen =
	(p: Pair, targets: State["targets"], lawful: boolean): Gen<ReadonlyArray<SourceRow>> =>
	(s) =>
		Arr.flatMap(s.draw(subsetOf(admitted[p.from])), (v): ReadonlyArray<SourceRow> => {
			const kind = s.draw(element([0, 1] as const))
			return lawful && held(p, { v, kind }) && !targets[p.into].includes(v) ? [] : [{ v, kind }]
		})

/** Rows of `before`'s targets, each state's at its unit, the place from 1 it is written at. */
const targetRowsOf = (before: ReadonlyArray<State>): ReadonlyArray<Drop> =>
	Arr.flatMap(before, (state, i) =>
		Arr.flatMap(types, (type) => Arr.map(state.targets[type], (v) => ({ type, g: i + 1, v })))
	)

/**
 * A state after `before`: its targets, about one source in four holding rows, lawful ones mostly, so most states commit,
 * and one in three a target row an earlier state wrote dropped, which a row of a source may need.
 */
const stateGen =
	(before: ReadonlyArray<State>): Gen<State> =>
	(s) => {
		const targets = s.draw(targetsGen)
		const lawful = s.draw(int(0, 3)) > 0
		const rows = targetRowsOf(before)
		return {
			targets,
			sources: new Map(
				Arr.flatMap(pairs, (p) =>
					s.draw(int(0, 3)) === 0 ? [[p.source, s.draw(rowsGen(p, targets, lawful))] as const] : []
				)
			),
			drops:
				Arr.isReadonlyArrayNonEmpty(rows) && s.draw(int(0, 2)) === 0 ? [s.draw(element(rows))] : []
		}
	}

/** One to four states, each drawn after those before it. */
const statesGen: Gen<ReadonlyArray<State>> = (s) => {
	const states: Array<State> = []
	for (let n = s.draw(int(1, 4)); n > 0; n--) {
		states.push(s.draw(stateGen(states)))
	}
	return states
}

/** A state aimed at one containment: its target lacking a value its source's held row holds, or holding it. */
const aimedAt =
	(p: Pair, breaks: boolean): Gen<State> =>
	(s) => {
		const v = s.draw(element(admitted[p.from]))
		const fits = admitted[p.into].includes(v)
		const targets = s.draw(targetsGen)
		const holding = fits && !breaks
		return {
			targets: {
				...targets,
				[p.into]: holding
					? Arr.dedupe([...targets[p.into], v])
					: Arr.filter(targets[p.into], (t) => t !== v)
			},
			sources: new Map([[p.source, [{ v, kind: 1 }] as const]]),
			drops: []
		}
	}

/** The pairs a probe holds. */
const probed = Arr.filter(pairs, (p) => p.form === "every unit")

/**
 * States aimed at a probe's reach across units: the first holds a value both of a probed pair's types admit in its
 * target at its own unit, the second a probed row of it whose own unit's target lacks it, which the first's holds, and
 * a third, where drawn, drops the first's row, the value the probed row needs lost.
 */
const aimedAcross: Gen<ReadonlyArray<State>> = (s) => {
	const p = s.draw(element(Arr.isReadonlyArrayNonEmpty(probed) ? probed : pairs))
	const shared = Arr.filter(admitted[p.from], (x) => admitted[p.into].includes(x))
	const v = s.draw(element(Arr.isReadonlyArrayNonEmpty(shared) ? shared : admitted[p.from]))
	const first = s.draw(targetsGen)
	const second = s.draw(targetsGen)
	return [
		{
			targets: { ...first, [p.into]: Arr.dedupe([...first[p.into], v]) },
			sources: new Map(),
			drops: []
		},
		{
			targets: { ...second, [p.into]: Arr.filter(second[p.into], (t) => t !== v) },
			sources: new Map([[p.source, [{ v, kind: 1 }] as const]]),
			drops: []
		},
		...(s.draw(boolean)
			? [
					{
						targets: { Big: [], Natural: [], Low: [], Unit: [] },
						sources: new Map(),
						drops: [{ type: p.into, g: 1, v }]
					}
				]
			: [])
	]
}

/** A case: states at units of their own, written one after another, each a transaction. */
export const space: Gen<ReadonlyArray<State>> = weighted<ReadonlyArray<State>>([
	[4, statesGen],
	[1, (s) => [s.draw(aimedAt(s.draw(element(pairs)), s.draw(boolean)))]],
	[1, aimedAcross]
])

export type RefiningFeature =
	| "committed"
	| "refused at a plain containment"
	| "refused at a selected containment"
	| "refused at a containment into every unit's values"
	| "a probed value found at another unit"
	| "a refinement committed into its base"
	| "a base committed into its refinement"
	| "a domain committed into a sibling"
	| "a row its selection leaves out committed outside its target"
	| "a target row dropped"
	| "a lost target row refused"

class Disagreed extends Data.TaggedError("Disagreed")<{ readonly message: string }> {}

/** How a pair's two types stand: its source refining its target, its target refining its source, or neither. */
const standingOf = (p: Pair): RefiningFeature =>
	refines(p.from, p.into)
		? "a refinement committed into its base"
		: refines(p.into, p.from)
			? "a base committed into its refinement"
			: "a domain committed into a sibling"

/** The feature a refusal of each form reaches. */
const refusedBy: { readonly [F in Form]: RefiningFeature } = {
	plain: "refused at a plain containment",
	selected: "refused at a selected containment",
	"every unit": "refused at a containment into every unit's values"
}

/** The statements writing a state at unit g: its drops, its targets' rows, then its sources'. */
const statementsOf = (seat: Seat, state: State, g: number): ReadonlyArray<string> => {
	const insert = (name: string, columns: ReadonlyArray<string>, rows: ReadonlyArray<string>) =>
		rows.length === 0
			? []
			: [
					`INSERT INTO ${seat.table(name)} (${Arr.join(
						Arr.map(columns, (c) => seat.column(name, c)),
						", "
					)}) VALUES ${Arr.join(rows, ", ")}`
				]
	return [
		...Arr.map(
			state.drops,
			(d) =>
				`DELETE FROM ${seat.table(targetOf(d.type))} WHERE ${seat.column(targetOf(d.type), "g")} = ${d.g} AND ${seat.column(targetOf(d.type), "v")} = ${d.v}`
		),
		...Arr.flatMap(types, (t) =>
			insert(
				targetOf(t),
				["g", "v"],
				Arr.map(state.targets[t], (v) => `(${g}, ${v})`)
			)
		),
		...Arr.flatMap(pairs, (p) =>
			insert(
				p.source,
				["g", "v", "kind"],
				Arr.map(state.sources.get(p.source) ?? [], (r) => `(${g}, ${r.v}, ${r.kind})`)
			)
		)
	]
}

/**
 * One case: every foreign-key pair held by its foreign key alone, every judged pair by the judge whole alone and every
 * probed pair by the judge's probes alone, then each state written at a unit of its own, g its place from 1, in a
 * transaction of its own as the owner, its drops deleting rows of open targets at earlier units: it commits exactly
 * when the database it leaves breaks no containment, as the laws' meaning reads it (`brokenIn`), and is refused
 * otherwise with 23503 under a containment it breaks, through the installation's constraint map.
 */
export const runRefining = (seat: Seat, states: ReadonlyArray<State>, c: Case<RefiningFeature>) =>
	Effect.gen(function* () {
		const installation = seat.installed.installation
		/** The source a containment's law reads from, a relation's containment's or a rule's over a query. */
		const sourceOf = (law: TheoryLaw): string | undefined => {
			const d = law.detail
			if (d.kind === "containment") {
				return d.from.relation
			}
			if (d.kind !== "rule") {
				return undefined
			}
			const stated = d.rule.kind === "whole" ? d.rule.law : d.rule
			return stated.kind === "contained" ? stated.from.relation : undefined
		}
		const pairOf = new Map<LawId, Pair>(
			Arr.flatMap(installation.laws.theory.laws, (law) =>
				Option.match(
					Arr.findFirst(pairs, (p) => p.source === sourceOf(law)),
					{
						onNone: (): ReadonlyArray<readonly [LawId, Pair]> => [],
						onSome: (p) => [[law.id, p] as const]
					}
				)
			)
		)
		for (const [id, p] of pairOf) {
			const native = Arr.some(
				installation.laws.natives,
				(n) => n.object.kind === "ForeignKey" && Arr.some(n.object.lawIds, (l) => l === id)
			)
			const rule = Arr.findFirst(installation.laws.rules, (r) => r.law.id === id)
			const judged = Option.exists(rule, (r) => r.rule.kind === "whole")
			const probed = Option.exists(rule, (r) => r.rule.kind !== "whole")
			if (native || judged || !probed) {
				return yield* new Disagreed({
					message: `the ${p.form} containment of ${p.source} is held by ${Formatter.format({ native, judged, probed })}, where the judge's probes hold it alone, its target open`
				})
			}
		}
		/** The relation PostgreSQL names a refusal's table by. */
		const relationOf = (table: string) =>
			Arr.findFirst(relations, (r) => installation.names.relation(r).name === table)
		let db = emptyDb
		for (const [at, state] of states.entries()) {
			const where = `state ${at} of ${Formatter.format(states)}`
			const after = written(db, state, at + 1)
			const broken = brokenIn(after)
			const outcome = yield* attempt(seat.session, statementsOf(seat, state, at + 1))
			if (state.drops.length > 0) {
				c.note("a target row dropped")
			}
			if (outcome.kind === "committed") {
				if (broken.length > 0) {
					return yield* new Disagreed({
						message: `a state breaking ${Formatter.format(Arr.map(broken, (p) => p.source))} committed, ${where}`
					})
				}
				c.note("committed")
				for (const p of pairs) {
					const rows = state.sources.get(p.source) ?? []
					if (Arr.some(rows, (r) => held(p, r))) {
						c.note(standingOf(p))
					}
					if (Arr.some(rows, (r) => !held(p, r) && !state.targets[p.into].includes(r.v))) {
						c.note("a row its selection leaves out committed outside its target")
					}
					if (
						p.form === "every unit" &&
						Arr.some(rows, (r) => !state.targets[p.into].includes(r.v))
					) {
						c.note("a probed value found at another unit")
					}
				}
				db = after
				continue
			}
			if (
				state.drops.length > 0 &&
				brokenIn(written(db, { ...state, drops: [] }, at + 1)).length === 0
			) {
				c.note("a lost target row refused")
			}
			const fields = outcome.fields
			const table = Option.getOrUndefined(fields.table)
			const relation = table === undefined ? Option.none() : relationOf(table)
			const served =
				Option.isNone(relation) || fields.constraint === undefined
					? []
					: (lawsOfConstraint(
							installation.constraintToLaw,
							{ kind: "table", name: installation.names.relation(relation.value).name },
							fields.constraint
						) ?? [])
			const named = Arr.findFirst(
				Arr.flatMap(served, (law) => Option.toArray(Option.fromUndefinedOr(pairOf.get(law)))),
				(p) => broken.includes(p)
			).pipe(Option.getOrUndefined)
			if (named === undefined || fields.code !== "23503") {
				return yield* new Disagreed({
					message: `refused with ${fields.code} ${fields.constraint ?? "naming no constraint"} on ${table ?? "no table"}, where the state breaks ${Formatter.format(Arr.map(broken, (p) => p.source))}, ${where}`
				})
			}
			c.note(refusedBy[named.form])
		}
	})
