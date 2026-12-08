/** What the properties of replace-cost.test.ts read: its spaces, models and helpers. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, atMost, each, where } from "@bjornpagen/testing/matcher"
import { Array as Arr, Effect, Option, Result } from "effect"
import {
	type PlanNode,
	planNodes,
	rowsScannedAndPaired,
	rowsScannedAndPairedSlack
} from "#bench/harness/explain.ts"
import {
	attemptLabel,
	explainedChange,
	installWrites,
	observedChange,
	openFull
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, natural, int8 } from "#compiler/public/fields.ts"
import {
	counted,
	fin,
	mutable,
	on,
	ordered,
	relation,
	schema,
	tree,
	unit
} from "#compiler/public/schema.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { programWrites } from "#test/support/worlds.ts"
import { deletesPerRelation, writeAuditViolations } from "#test/support/write-audit.ts"

const Doc = relation(
	"Doc",
	{
		doc: int8,
		note: int8,
		nodes: drawn(natural),
		lines: drawn(natural),
		tags: drawn(natural),
		places: drawn(natural)
	},
	["doc"]
)

const Node = relation(
	"Node",
	{
		doc: int8,
		parent: drawn(natural),
		at: drawn(natural),
		children: drawn(natural),
		start: drawn(natural),
		end: drawn(natural),
		label: int8
	},
	["doc", "start"]
)

const Line = relation("Line", { doc: int8, at: drawn(natural), words: int8 }, ["doc", "at"])

const Tag = relation("Tag", { doc: int8, label: int8 }, ["doc", "label"])

const Asm = relation("Asm", { a: int8, note: int8, places: drawn(natural) }, ["a"])

/** A Doc's placement of an assembly: a member of two counted families, the Doc's and the assembly's, which cross. */
const Place = relation("Place", { doc: int8, a: int8 }, ["doc", "a"])

/**
 * The box's schema: a Doc owning its tree of nodes, its lines and its tags, and its placements of assemblies, each also
 * a member of its assembly's counted family, so the two families cross (write/delete/unit.ts wholeAcross); every
 * relation mutable, since a replace deletes the unit whole: a Doc's row and its members inside one unit, Body at their
 * doc, so the replace binds it at the Doc it names, an assembly inside the unit of its own.
 */
const build = (name: string) =>
	schema(
		name,
		[Doc, Node, Line, Tag, Asm, Place],
		[
			tree(on(Node, "parent", "at"), fin(Node, "children"), { root: ["doc"] }),
			counted(on(Node, "doc"), fin(Doc, "nodes")),
			ordered(on(Line, "doc", "at"), fin(Doc, "lines")),
			counted(on(Tag, "doc"), fin(Doc, "tags")),
			counted(on(Place, "doc"), fin(Doc, "places")),
			counted(on(Place, "a"), fin(Asm, "places")),
			mutable(Doc),
			mutable(Node),
			mutable(Line),
			mutable(Tag),
			mutable(Asm),
			mutable(Place),
			unit("Body", { doc: int8 }),
			unit("Assembly", { a: int8 })
		]
	)

type Schema = ReturnType<typeof build>

/**
 * The replace's value beside the stored one: the same, or one changed at its first child, line or tag; or the same,
 * beside a new Doc placing the unit's first assembly, whose group grows, so the unit keeps none of its placements: each
 * reached across the crossing from that assembly's (write/delete/unit.ts wholeAcross).
 */
const situations = [
	"replaced unchanged",
	"its first child changed",
	"its first line changed",
	"its first tag changed",
	"replaced unchanged beside a new doc placing one of its assemblies"
] as const

type Situation = (typeof situations)[number]

/** The unit's tree: a complete tree of four children a node, deep, its nodes' siblings few; or a root with every other
 * node its child, every node a sibling of every other. */
const trees = ["a complete tree", "a root and its children"] as const

type TreeShape = (typeof trees)[number]

/** A case: its situation, its tree, and the smallest size its law measures it at, n rows of each family; 2n and 4n
 * follow. */
interface Sketch {
	readonly situation: Situation
	readonly tree: TreeShape
	readonly n: number
}

export const sketchGen: Gen<Sketch> = (source) => ({
	situation: source.draw(element(situations)),
	tree: source.draw(element(trees)),
	n: source.draw(element([100, 200]))
})

export type Feature = `${Situation} in ${TreeShape}`

export const features: Arr.NonEmptyReadonlyArray<Feature> = Arr.flatMap(trees, (t) =>
	Arr.map(situations, (s): Feature => `${s} in ${t}`)
)

/**
 * The rows of each family of the unit stored beside the one replaced, which the write leaves alone: a database holds
 * other packages beside the one a publish replaces, and a plan PostgreSQL might choose for a unit alone in its tables,
 * a scan of each table whole where every row of it is the unit's, reads them too, so the replaced unit's keyed reads
 * stay the cheaper plan at every size the law measures. The property measures the smallest size beside half as many
 * too, where a statement that reads the unit's rows alone reads what it reads beside them all.
 */
export const beside = 3200

/** A node of a tree as its nested fact states it: its label and its children in order. */
interface Labelled {
	readonly label: bigint
	readonly children: ReadonlyArray<Labelled>
}

/** The children a node of a tree of `rows` nodes has, node i's being fanout · i + 1 to fanout · i + fanout: four in a
 * complete tree, and in a root and its children every node but the root, the root's. */
const fanoutOf = (tree: TreeShape, rows: number): number =>
	tree === "a complete tree" ? 4 : rows - 1

/**
 * The unit's value at size `rows`: its tree of `rows` nodes in the shape `tree`, node i labelled i, its `rows` lines and
 * `rows` tags; `changed` names the one row it changes, if any: node 1, the first child of the root, line 0 or tag 0.
 */
const unitFacts = (doc: bigint, rows: number, changed: Situation, tree: TreeShape) => {
	const fanout = fanoutOf(tree, rows)
	const bump = (situation: Situation, i: number): bigint =>
		situation === changed && i === 0 ? 1_000_000n : 0n
	const node = (i: number): Labelled => ({
		label: BigInt(i) + bump("its first child changed", i - 1),
		children: Arr.filterMap(indices(fanout), (c) => {
			const child = fanout * i + c + 1
			return child < rows ? Result.succeed(node(child)) : Result.failVoid
		})
	})
	return {
		doc: {
			doc,
			note: 0n,
			lines: Arr.map(indices(rows), (i) => ({
				words: BigInt(i) + bump("its first line changed", i)
			}))
		},
		node: { doc, ...node(0) },
		tags: Arr.map(indices(rows), (i) => ({
			doc,
			label: BigInt(i) + bump("its first tag changed", i)
		})),
		places: Arr.map(indices(rows), (i) => ({ doc, a: assemblyOf(doc, i) }))
	}
}

/** The `i`th assembly a Doc places, its own: no two Docs of the box share one but the new Doc of the crossing. */
const assemblyOf = (doc: bigint, i: number): bigint => doc * 1_000_000n + BigInt(i)

/**
 * The units `units` inserted, each a doc's id, size and changed row (unitFacts); and, `placing`, a new Doc of no tree,
 * line or tag placing the first assembly of the unit of doc 1, the crossing's (`situations`).
 */
const insertOf = (
	s: Schema,
	units: ReadonlyArray<{
		readonly doc: bigint
		readonly rows: number
		readonly changed: Situation
		readonly tree: TreeShape
	}>,
	placing: boolean
) => {
	const facts = Arr.map(units, (u) => unitFacts(u.doc, u.rows, u.changed, u.tree))
	const placer = placing ? [{ doc: 3n, note: 0n, lines: [] }] : []
	const placed = placing ? [{ doc: 3n, a: assemblyOf(1n, 0) }] : []
	return ChangeSet.empty(s)
		.insert(Doc, [...Arr.map(facts, (f) => f.doc), ...placer])
		.insert(
			Node,
			Arr.map(facts, (f) => f.node)
		)
		.insert(
			Tag,
			Arr.flatMap(facts, (f) => f.tags)
		)
		.insert(Place, [...Arr.flatMap(facts, (f) => f.places), ...placed])
}

/** The assemblies `units` place, stored before them. */
const assembliesOf = (units: ReadonlyArray<{ readonly doc: bigint; readonly rows: number }>) =>
	Arr.flatMap(units, (u) =>
		Arr.map(indices(u.rows), (i) => ({ a: assemblyOf(u.doc, i), note: 0n }))
	)

/**
 * What one size's write cost: the rows its unit delete read and paired, the rows its borrow statement and guard did,
 * the rows all its statements did, and the pages they read and the temp they wrote.
 */
interface Cost {
	readonly rows: number
	/** The rows of each family of the unit stored beside the one replaced (`beside`). */
	readonly beside: number
	readonly read: number
	/** How far `read` may stand from the rows the unit delete truly read and paired (rowsScannedAndPairedSlack). */
	readonly readSlack: number
	readonly borrowed: number
	/** How far `borrowed` may stand from the rows the borrow statement and its guard truly read and paired. */
	readonly borrowedSlack: number
	readonly written: number
	/** How far `written` may stand from the rows the write's statements truly read and paired. */
	readonly writtenSlack: number
	readonly pages: number
	readonly temp: number
}

export const costText = (c: Cost): string =>
	`${c.read} ± ${c.readSlack} rows read and paired by the unit delete at ${c.rows} rows a family beside ${c.beside} (its borrow statement and guard ${c.borrowed} ± ${c.borrowedSlack}, the write's statements ${c.written} ± ${c.writtenSlack}, ${c.pages} pages read, ${c.temp} temp pages written)`

/** Whether a plan deletes: a ModifyTable node of a DELETE. */
const deletes = (plan: PlanNode): boolean =>
	Arr.some(
		[...planNodes(plan)],
		(n) => n.nodeType === "ModifyTable" && Option.contains(n.operation, "Delete")
	)

/**
 * Whether a plan writes no row: no ModifyTable node. Of a replace's statements, its borrow statement and the guard
 * beside it (write/borrow/statement.ts), each of which reads the unit's rows at the keys the write names.
 */
const writesNothing = (plan: PlanNode): boolean =>
	!Arr.some([...planNodes(plan)], (n) => n.nodeType === "ModifyTable")

/**
 * The cost of replacing a unit of `rows` rows a family, stored first through the Db beside a unit of `besideRows` rows
 * a family the write leaves alone, on a fresh installation whose tables autovacuum leaves alone, with the times
 * PostgreSQL had analyzed its tables when the write began, which a never-analyzed installation holds at none.
 */
export const costOf = (situation: Situation, tree: TreeShape, rows: number, besideRows: number) =>
	Effect.scoped(
		Effect.gen(function* () {
			const declared: Schema = build("ReplaceCost")
			const fx = yield* installWrites(declared, "replacecost", {
				programs: {},
				writes: programWrites(declared, {
					write: insertOf(declared, [{ doc: 1n, rows, changed: situation, tree }], false)
						.delete(Doc, [{ doc: 1n, note: 0n }])
						.delete(Asm, [])
				}),
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const substrate = yield* Substrate
			yield* Effect.forEach(
				fx.tables,
				(table) =>
					substrate.admin.query(`ALTER TABLE ${table} SET (autovacuum_enabled = false)`, []),
				{ discard: true }
			)
			const db = yield* openFull(fx, S)
			const units = [
				{ doc: 1n, rows, changed: "replaced unchanged", tree },
				{ doc: 2n, rows: besideRows, changed: "replaced unchanged", tree: "a complete tree" }
			] as const
			const assemblies = yield* observedChange(
				db,
				ChangeSet.empty(S).insert(Asm, assembliesOf(units)),
				attemptLabel,
				{ kind: "none" }
			)
			const assembled = yield* assemblies.apply({})
			assert.equal(assembled.value.kind, "accepted", "the assemblies are stored")
			const stored = yield* observedChange(db, insertOf(S, units, false), attemptLabel, {
				kind: "none"
			})
			const applied = yield* stored.apply({})
			assert.equal(applied.value.kind, "accepted", `the unit of ${rows} rows a family is stored`)
			const write = insertOf(
				S,
				[{ doc: 1n, rows, changed: situation, tree }],
				situation === "replaced unchanged beside a new doc placing one of its assemblies"
			)
				.delete(Doc, [{ doc: 1n, note: 0n }])
				.delete(Asm, assembliesOf([{ doc: 1n, rows }]))
				.insert(Asm, assembliesOf([{ doc: 1n, rows }]))
			const analyzed = yield* substrate.admin.queryValues(
				`SELECT coalesce(sum(analyze_count + autoanalyze_count), 0)::text FROM pg_catalog.pg_stat_user_tables WHERE relid IN (${Arr.join(
					Arr.map(fx.tables, (table) => `'${table}'::pg_catalog.regclass`),
					", "
				)})`,
				[]
			)
			const plans = yield* explainedChange(db, write, {})
			const unit = nonEmpty(
				Arr.filter(plans, (p) => deletes(p.plan)),
				`the replace of ${rows} rows a family runs a statement that deletes`
			)
			const borrows = nonEmpty(
				Arr.filter(plans, (p) => writesNothing(p.plan)),
				`the replace of ${rows} rows a family runs a borrow statement`
			)
			assertThat(
				deletesPerRelation(plans),
				each(where("its DELETEs", ([, deletes]) => deletes, atMost(1))),
				`the replace of ${rows} rows a family deletes each relation's rows by one statement`
			)
			const violations = yield* writeAuditViolations(db, write)
			assert.deepEqual(violations, [], "every statement of the write passes the structural audit")
			return {
				analyzed: Number(analyzed[0]?.[0]),
				cost: {
					rows,
					beside: besideRows,
					read: Arr.reduce(unit, 0, (sum, p) => sum + rowsScannedAndPaired(p.plan)),
					readSlack: Arr.reduce(unit, 0, (sum, p) => sum + rowsScannedAndPairedSlack(p.plan)),
					borrowed: Arr.reduce(borrows, 0, (sum, p) => sum + rowsScannedAndPaired(p.plan)),
					borrowedSlack: Arr.reduce(
						borrows,
						0,
						(sum, p) => sum + rowsScannedAndPairedSlack(p.plan)
					),
					written: Arr.reduce(plans, 0, (sum, p) => sum + rowsScannedAndPaired(p.plan)),
					writtenSlack: Arr.reduce(plans, 0, (sum, p) => sum + rowsScannedAndPairedSlack(p.plan)),
					pages: Arr.reduce(
						plans,
						0,
						(sum, p) => sum + p.plan.buffers.sharedHit + p.plan.buffers.sharedRead
					),
					temp: Arr.reduce(plans, 0, (sum, p) => sum + p.plan.buffers.tempWritten)
				} satisfies Cost
			}
		})
	)
