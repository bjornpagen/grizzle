/**
 * Update programs composed (g.transition, g.parallel, g.sequential, bind): each is written into its description as
 * its strata in order, each stratum its lets then its changes, the changes of one operation on one relation in one
 * stratum one change of every branch; a bound relation parameter is a let of the stratum its transition starts at, read
 * as the let's tuples, and the bound query's parameters are the program's.
 *
 * Oracle: the specification, program.ts's Transition JSDoc and desc.ts's UpdateProgram, Stratum, Let, Change and Branch.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = [
	"a sequential composition with a bind",
	"a parallel composition",
	"a let of the tuples an earlier stratum added"
] as const
type Case = (typeof cases)[number]

const Sitting = g.relation("Sitting", { id: g.int8, student: g.int8 }, (s) => [s.id])
const Entry = g.relation("Entry", { sitting: g.int8, at: g.int8 }, (e) => [e.sitting, e.at])
const Ledger = g.schema("Ledger", [Sitting, Entry], [])

const ownSittings = g
	.query("ownSittings", Ledger)
	.params({ student: g.int8 })
	.rule((r, p) => {
		const { s } = r.vars({ s: Sitting })
		return r.atom(Sitting, { id: s.id, student: p.student }).project({ sitting: s.id, at: s.id })
	})

const enter = g
	.transition(Ledger)
	.params({ sittings: g.tuplesOf(Entry) })
	.changes((u, p) => [u.insert(Entry, p.sittings)])

const start = g
	.transition(Ledger)
	.params({ rows: g.tuplesOf(Sitting) })
	.changes((u, p) => [u.insert(Sitting, p.rows)])

const extra = g
	.transition(Ledger)
	.params({ more: g.tuplesOf(Entry) })
	.changes((u, p) => [u.insert(Entry, p.more)])

const Visit = g.relation("Visit", { sitting: g.int8, at: g.int8 }, (v) => [v.sitting, v.at])
const Visits = g.layer("Visits", [Ledger], [Visit], [])

/** Each tuple entered is visited: its rows are the tuples the stratum before added to Entry. */
const visit = g
	.transition(Visits)
	.params({ entered: g.tuplesOf(Visit) })
	.changes((u, p) => [u.insert(Visit, p.entered)])

const programs: Readonly<Record<Case, () => unknown>> = {
	"a let of the tuples an earlier stratum added": () =>
		g.updateProgram(
			"enterAndVisit",
			Visits,
			g.call,
			g.sequential(enter, visit.bind({ entered: g.added(Entry) })),
			[]
		),
	"a sequential composition with a bind": () =>
		g.updateProgram(
			"startAndEnter",
			Ledger,
			g.call,
			g.sequential(start, enter.bind({ sittings: ownSittings })),
			[]
		),
	"a parallel composition": () =>
		g.updateProgram("enterBoth", Ledger, g.call, g.parallel(enter, extra), [])
}

/** A stratum with its spans dropped: its lets' names and its changes' operations, relations and branches' tuples. */
const shapeOf = (s: D.Stratum) => ({
	lets: Arr.map(s.lets, (l) =>
		l.value.kind === "added" ? `${l.name} added ${l.value.relation}` : `${l.name} rows`
	),
	changes: Arr.map(s.changes, (c) => ({
		op: c.op,
		relation: c.relation,
		tuples: Arr.map(c.branches, (b) => b.tuples)
	}))
})

/** A program as the test reads it. */
interface Shape {
	readonly params: ReadonlyArray<string>
	readonly strata: ReadonlyArray<{
		readonly lets: ReadonlyArray<string>
		readonly changes: ReadonlyArray<{
			readonly op: D.ChangeOp
			readonly relation: string
			readonly tuples: ReadonlyArray<D.Tuples>
		}>
	}>
}

const expected: Readonly<Record<Case, Shape>> = {
	"a sequential composition with a bind": {
		params: ["rows", "student"],
		strata: [
			{
				lets: [],
				changes: [{ op: "insert", relation: "Sitting", tuples: [{ kind: "param", name: "rows" }] }]
			},
			{
				lets: ["sittings__1 rows"],
				changes: [
					{ op: "insert", relation: "Entry", tuples: [{ kind: "let", name: "sittings__1" }] }
				]
			}
		]
	},
	"a let of the tuples an earlier stratum added": {
		params: ["sittings"],
		strata: [
			{
				lets: [],
				changes: [
					{ op: "insert", relation: "Entry", tuples: [{ kind: "param", name: "sittings" }] }
				]
			},
			{
				lets: ["entered__1 added Entry"],
				changes: [
					{ op: "insert", relation: "Visit", tuples: [{ kind: "let", name: "entered__1" }] }
				]
			}
		]
	},
	"a parallel composition": {
		params: ["more", "sittings"],
		strata: [
			{
				lets: [],
				changes: [
					{
						op: "insert",
						relation: "Entry",
						tuples: [
							{ kind: "param", name: "more" },
							{ kind: "param", name: "sittings" }
						]
					}
				]
			}
		]
	}
}

export const aCompositionIsDescribedByItsStrata = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(
						Rec.toEntries({ Ledger, Visits, ownSittings, program: programs[c]() }),
						([name, value]) => ({
							module: "compose.schema.ts",
							export: name,
							value
						})
					)
				)
				assert.ok(described.kind !== "refused", `${c} is described`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const program = Option.getOrElse(
					Arr.head(Arr.flatMap(input.description.schemas, (s) => s.updatePrograms)),
					() => assert.fail("the program")
				)
				assert.deepEqual<Shape>(
					{
						params: Arr.map(program.params, (p) => p.name),
						strata: Arr.map(program.strata, shapeOf)
					},
					expected[c],
					"the program's parameters and strata"
				)
			}),
		oracle: { kind: "specification", name: "program.ts's Transition and desc.ts's Stratum" },
		box: "a sequential composition binding a relation parameter, and a parallel composition of two inserts",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "const [first, ...rest] = ls.flatMap((x) => x.strata)",
				replacement: "const [first, ...rest] = ls.flatMap((x) => x.strata).toReversed()",
				why: "A sequential composition runs its transitions in the wrong order."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "branches: [...held.branches, ...c.branches]",
				replacement: "branches: held.branches",
				why: "A parallel composition drops the branches of the second change of one relation."
			},
			{
				file: "packages/schema/src/program.ts",
				original: 'return found === undefined ? l.rows(name) : { kind: "let", name: found.name }',
				replacement: "return l.rows(name)",
				why: "A bound relation parameter is read as the caller's parameter, not its let."
			},
			{
				file: "packages/schema/src/program.ts",
				original: 'lower: () => (l) => ({ kind: "added", relation: l.ref(relation) })',
				replacement: 'lower: () => (l) => ({ kind: "added", relation: l.ref(relation) + "s" })',
				why: "A let of added tuples names another relation than the one whose additions it reads."
			}
		]
	}
)
