/** What the properties of coverage.test.ts read: its spaces, models and helpers. */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { type NativeColumn, type NativeOf, reverseColumns } from "#compiler/ir/law.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import {
	type AuthoredStatementDesc,
	contained,
	f,
	field,
	key,
	on,
	onWhere,
	relation,
	type SchemaDesc
} from "#test/support/fixtures/ir/desc.ts"
import { assertReferencesServed } from "#test/support/laws/referencing.ts"
import { owning } from "#test/support/policy.ts"
import {
	assertColumnsBeforeConstraints,
	assertWellFormed,
	columnText,
	compiledModel,
	modelOf,
	nativesOf
} from "#test/support/unit/laws/model/natives.ts"

interface Shape {
	readonly source: "every" | "selected"
	readonly target: "every" | "selected"
	readonly keyed: boolean
	/** An unselected target with a field the reference does not read, which can be replaced at its key. */
	readonly payload: boolean
}

const sides = ["every", "selected"] as const

/**
 * The box: a source selected or not, into a target selected or not, keyed or not. An unselected keyed target has a
 * payload field or none, and an unselected unkeyed one always has one, since a target of its range key alone is keyed by
 * it; a selected target holds the field its selection reads, which is its payload.
 */
export const shapeGen: Gen<Shape> = (source) => {
	const from = source.draw(element(sides))
	const target = source.draw(element(sides))
	const keyed = source.draw(boolean)
	const payload = target === "selected" ? false : keyed ? source.draw(boolean) : true
	return { source: from, target, keyed, payload }
}

export type Feature =
	| "a selected source"
	| "a selected target"
	| "an unkeyed target"
	| "a replaceable target"
	| "an irreplaceable target"

export const features: Arr.NonEmptyReadonlyArray<Feature> = [
	"a selected source",
	"a selected target",
	"an unkeyed target",
	"a replaceable target",
	"an irreplaceable target"
]

const trueOf = (name: string) => ({
	kind: "compare" as const,
	op: "eq" as const,
	left: field(name),
	right: { kind: "literal" as const, value: true }
})

const range = f.range(f.integer, undefined)

const schemaOf = (s: Shape): SchemaDesc => {
	const targetSide =
		s.target === "selected" ? onWhere("B", ["g", "t"], trueOf("live")) : on("B", ["g", "t"])
	const sourceSide =
		s.source === "selected" ? onWhere("A", ["f", "s"], trueOf("on")) : on("A", ["f", "s"])
	const keyStatements: ReadonlyArray<AuthoredStatementDesc> =
		s.keyed && s.target === "selected" ? [key(onWhere("B", ["g", "t"], trueOf("live")))] : []
	const bFields =
		s.target === "selected" || s.payload
			? { id: f.bigint, g: f.bigint, t: range, live: f.boolean }
			: { g: f.bigint, t: range }
	const bKey =
		s.keyed && s.target === "every"
			? ["g", "t"]
			: s.target === "every" && !s.payload
				? ["g", "t"]
				: ["id"]
	return {
		name: "Coverage",
		relations: [
			relation("A", { id: f.bigint, f: f.bigint, s: range, on: f.boolean }, ["id"]),
			relation("B", bFields, bKey)
		],
		statements: [...keyStatements, contained(sourceSide, targetSide)],
		bases: []
	}
}

/** A column by what it is: a field by its name, a law column by the field whose values it holds. */
const text = (
	model: LawModel,
	relation: NativeOf<"PeriodForeignKey">["relation"],
	c: NativeColumn
): string => columnText(model, relation, c)

export const checkShape = (s: Shape): void => {
	const result = compiledModel(schemaOf(s))
	if (!s.keyed) {
		const reason = refused(result, "UnsupportedLawFamily").reason
		assert.deepEqual(
			reason.capability,
			{
				kind: "prose",
				sentence:
					"a coverage target needs a `WITHOUT OVERLAPS` key over its range; coalesce the ranges, or key them"
			},
			"fin.md §7's refusal of a target whose ranges may overlap within a key"
		)
		return
	}
	const model = modelOf(schemaOf(s))
	assertWellFormed(model)
	const owned = owning(schemaOf(s))
	const statements = succeeded(compileInstallation(owned, installOptions(owned))).statements
	assertColumnsBeforeConstraints(statements)
	assertReferencesServed(statements)
	const natives = nativesOf(model)
	const periods = Arr.filter(
		natives,
		(o): o is NativeOf<"PeriodForeignKey"> => o.kind === "PeriodForeignKey"
	)
	const [period, ...more] = periods
	assert.ok(period !== undefined && more.length === 0, "one PERIOD foreign key")
	const sourceScalar = s.source === "selected" ? "‹generated f›" : "f"
	const sourceRange = "s"
	const targetScalar = s.target === "selected" ? "‹generated g›" : "g"
	const targetRange = "t"
	assert.deepEqual(
		{
			columns: Arr.map(period.pairs, (p) => text(model, period.relation, p.source)),
			range: text(model, period.relation, period.range.source),
			targetColumns: Arr.map(period.pairs, (p) => text(model, period.target, p.target)),
			targetRange: text(model, period.target, period.range.target),
			deferrable: true
		},
		{
			columns: [sourceScalar],
			range: sourceRange,
			targetColumns: [targetScalar],
			targetRange,
			deferrable: true
		}
	)
	const keys = Arr.filter(
		natives,
		(o): o is NativeOf<"WithoutOverlaps"> => o.kind === "WithoutOverlaps" && o.relation.name === "B"
	)
	assert.ok(
		Arr.some(
			keys,
			(k) =>
				text(model, k.relation, k.key.range) === targetRange &&
				Arr.join(
					Arr.sort(
						Arr.map(k.key.scalars, (c) => text(model, k.relation, c)),
						Order.String
					),
					","
				) === targetScalar
		),
		"the target is keyed WITHOUT OVERLAPS over exactly the referenced columns"
	)
	assert.ok(
		Arr.some(
			natives,
			(o) =>
				o.kind === "ReverseIndex" &&
				o.relation.name === "A" &&
				Arr.join(
					Arr.sort(
						Arr.map(reverseColumns(o), (c) => text(model, o.relation, c)),
						Order.String
					),
					","
				) === Arr.join(Arr.sort([sourceScalar, sourceRange], Order.String), ",")
		),
		"the referencing columns are indexed"
	)
	assert.ok(!Arr.some(natives, (o) => o.kind === "ForeignKey"), "a coverage is no plain reference")
}

/** What closes the references A → C → B back into A: a PERIOD foreign key, a plain one, or nothing. */
export type Closer = "a PERIOD foreign key" | "a plain foreign key" | "nothing"

export const closers: Arr.NonEmptyReadonlyArray<Closer> = [
	"a PERIOD foreign key",
	"a plain foreign key",
	"nothing"
]

/**
 * A's c references C's x, C's x references B's id, and `closer` references A from B: B's g at its range t covered by
 * A's k at its range s, which A keys WITHOUT OVERLAPS, or B's g into A's id. C holds x alone, so its rows are never
 * replaced at their key and the deferral rule defers A's reference into it exactly where it lies on a cycle.
 */
const cycleOf = (closer: Closer): SchemaDesc => ({
	name: "Cycle",
	relations: [
		relation("A", { id: f.bigint, k: f.bigint, s: range, c: f.bigint }, ["id"]),
		relation("B", { id: f.bigint, g: f.bigint, t: range }, ["id"]),
		relation("C", { x: f.bigint }, ["x"])
	],
	statements: [
		key(on("A", ["k", "s"])),
		contained(on("A", ["c"]), on("C", ["x"])),
		contained(on("C", ["x"]), on("B", ["id"])),
		...(closer === "a PERIOD foreign key"
			? [contained(on("B", ["g", "t"]), on("A", ["k", "s"]))]
			: closer === "a plain foreign key"
				? [contained(on("B", ["g"]), on("A", ["id"]))]
				: [])
	],
	bases: []
})

/**
 * The cycles of the foreign keys that order a write's statements, and A's reference into C on them, as the closer
 * makes them: a plain closer makes A, B and C one cycle, A's reference deferred on it; a PERIOD one, checked at the
 * COMMIT, orders no statement, so it closes none and A's reference stays immediate, as with no closer.
 */
export const checkCloser = (closer: Closer): void => {
	const model = modelOf(cycleOf(closer))
	assertWellFormed(model)
	const owned = owning(cycleOf(closer))
	succeeded(compileInstallation(owned, installOptions(owned)))
	const natives = nativesOf(model)
	const [reference, ...more] = Arr.filter(
		natives,
		(o): o is NativeOf<"ForeignKey"> => o.kind === "ForeignKey" && o.relation.name === "A"
	)
	assert.ok(reference !== undefined && more.length === 0, "one foreign key from A")
	const cycle = closer === "a plain foreign key"
	assert.deepEqual(
		{
			periods: Arr.filter(natives, (o) => o.kind === "PeriodForeignKey").length,
			cycles: model.fkCycles,
			deferrable: reference.deferrable
		},
		{
			periods: closer === "a PERIOD foreign key" ? 1 : 0,
			cycles: cycle ? [["A", "B", "C"]] : [],
			deferrable: cycle
		}
	)
}
