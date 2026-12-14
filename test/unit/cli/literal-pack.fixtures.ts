/** What the properties of literal-pack.test.ts read: its spaces, models and helpers. */

import { defined } from "@bjornpagen/testing/assert"
import { type Aimed, aimed, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Option } from "effect"
import type { CheckFinding } from "#cli/files-check.ts"
import { cellsOfLiteral } from "#compiler/ir/cells.ts"
import type { PackFault } from "#compiler/physical/ddl/literal.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { closedId } from "#compiler/public/fields.ts"
import { closed, schema } from "#compiler/public/schema.ts"
import type { PackConstant, PackLayout } from "#compiler/sql/ast.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"
import {
	type Edit,
	editsOf,
	firstCellApart,
	firstPlaceApart,
	oracleRead
} from "#test/support/unit/physical/literal.fixtures.ts"

const Row = closed.ordered("Row", ["r0", "r1", "r2"])

const Col = closed.ordered("Col", ["c0", "c1"])

const Mark = closed.ordered("Mark", ["low", "high", "top"])

const rowAt = (code: number): "r0" | "r1" | "r2" => defined((["r0", "r1", "r2"] as const)[code])

const colAt = (code: number): "c0" | "c1" => defined((["c0", "c1"] as const)[code])

const markAt = (code: number): "low" | "high" | "top" =>
	defined((["low", "high", "top"] as const)[code])

/** Which of the grid's two arrays an edit is made to. */
type GridArray = "cells" | "payloads"

export type Feature = (typeof gridSituations)[number]

/** A drawn grid's array as the installation packs it, the edit made to it, and the fault the oracle reads in that edit. */
interface Edited {
	readonly pack: PackConstant
	readonly edit: Edit
	readonly fault: PackFault
}

/**
 * A drawn grid, each of its six cells holding no row or a mark's code, and each of its two arrays as the installation
 * packs it, edited: the edit picked among the literal's edits (literal.fixtures.ts editsOf) by the fault the oracle
 * reads in it (faultOf), so a case's situations are fixed before it runs.
 */
export interface Drawn {
	readonly marks: ReadonlyArray<number | undefined>
	readonly arrays: Readonly<Record<GridArray, Edited>>
}

/** The kind of fault an aimed draw's edits make: one of the literal's spelling, order or range, or one of its content. */
type FaultKind = "layout" | "content"

/** The grid's literals as its installation packs them, and the cells its cells literal holds. */
const packsOf = (
	marks: ReadonlyArray<number | undefined>
): Readonly<{ packs: Readonly<Record<GridArray, PackConstant>>; cells: ReadonlyArray<bigint> }> => {
	const owned = owning(gridSchemaOf(marks))
	const installation = succeeded(
		fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
	)
	const grid = installation.names.closed("Grid")
	const packOf = (name: string): PackConstant =>
		defined(
			Arr.flatMap(installation.statements, (s) =>
				s.kind === "packConstant" && s.function.name === name ? [s] : []
			)[0],
			`the pack of ${name}`
		)
	if (grid.constant.payloads.kind !== "codes") {
		throw new Error("a grid of three marks installs its payloads")
	}
	const cells = packOf(grid.constant.cells.name)
	return {
		packs: { cells, payloads: packOf(grid.constant.payloads.function.name) },
		cells: succeeded(cellsOfLiteral(cells.text, 6n))
	}
}

/**
 * Six cells, each holding no row or a mark's code; under an aim, the first holds one, so each literal has an element
 * whose spelling an edit breaks, and under the aim at another constant the last holds none, so the cells' literal has
 * an index an edit may move into it (a grid holding every cell has no other content of its cells to edit into).
 */
const marksOf =
	(aim: Option.Option<FaultKind>): Gen<ReadonlyArray<number | undefined>> =>
	(s) =>
		Array.from({ length: 6 }, (_, cell) => {
			if (Option.isNone(aim)) {
				return s.draw(element([undefined, 0, 1, 2]))
			}
			if (cell === 0) {
				return s.draw(element([0, 1, 2]))
			}
			return cell === 5 && aim.value === "content"
				? undefined
				: s.draw(element([undefined, 0, 1, 2]))
		})

/**
 * Grids drawn with an edit of each array: any of its edits, or under `aim` one of those whose fault is of that kind.
 * An aimed grid holds its first cell, so either literal has an element written with a leading 0, a spelling fault; a
 * grid aimed at another constant leaves its last cell empty, so its last held index one up or the payloads' first code
 * one off is another constant.
 */
const editedGrids =
	(aim: Option.Option<FaultKind>): Gen<Drawn> =>
	(s) => {
		const marks = s.draw(marksOf(aim))
		const { packs, cells } = packsOf(marks)
		const editedOf = (array: GridArray): Edited => {
			const pack = packs[array]
			const faulted = Arr.map(editsOf(pack.text, pack.layout), (edit) => ({
				pack,
				edit,
				fault: faultOf(printObjectName(pack.function), pack.layout, pack.text, edit.text, cells)
			}))
			const offered = Option.match(aim, {
				onNone: () => faulted,
				onSome: (kind) => Arr.filter(faulted, (e) => e.fault.kind === kind)
			})
			return defined(
				offered[s.draw(int(0, offered.length - 1))],
				`the ${array}' literal ${pack.text} has an edit of that fault`
			)
		}
		return { marks, arrays: { cells: editedOf("cells"), payloads: editedOf("payloads") } }
	}

/** The situation a case reaches by each kind of fault its edits make. */
export const situationOf = (fault: PackFault): Feature =>
	fault.kind === "layout" ? "an edit out of order or range" : "an edit of another constant"

/** The situations a case must reach: an edit of either array, and an edit of each kind of fault. */
const gridSituations = [
	"the cells' literal edited",
	"the payloads' literal edited",
	"an edit out of order or range",
	"an edit of another constant"
] as const

/** The space that reaches a situation on every draw: any grid edits both arrays; an aimed one picks its edits' fault. */
const gridsAt = (situation: Feature): Gen<Drawn> => {
	switch (situation) {
		case "the cells' literal edited":
		case "the payloads' literal edited":
			return editedGrids(Option.none())
		case "an edit out of order or range":
			return editedGrids(Option.some("layout"))
		case "an edit of another constant":
			return editedGrids(Option.some("content"))
	}
}

/** Grids, every case editing both arrays, aimed at each kind of fault by edits picked for it. */
export const grids: Aimed<Drawn, Feature> = aimed(editedGrids(Option.none()), {
	"the cells' literal edited": gridsAt("the cells' literal edited"),
	"the payloads' literal edited": gridsAt("the payloads' literal edited"),
	"an edit out of order or range": gridsAt("an edit out of order or range"),
	"an edit of another constant": gridsAt("an edit of another constant")
})

/** The schema of a drawn grid's marks. */
export const gridSchemaOf = (marks: ReadonlyArray<number | undefined>) =>
	schema(
		"LitGrid",
		[
			Row,
			Col,
			Mark,
			closed.relation(
				"Grid",
				{ row: closedId(Row), col: closedId(Col), mark: closedId(Mark) },
				["row", "col"],
				Arr.flatMap(marks, (mark, cell) =>
					mark === undefined
						? []
						: [{ row: rowAt(Math.floor(cell / 2)), col: colAt(cell % 2), mark: markAt(mark) }]
				)
			)
		],
		[]
	)

/** A finding as this file reads it: where it lies and what it is, a literal pack's statement and fault included. */
type Found =
	| { readonly kind: CheckFinding["kind"]; readonly where: string }
	| {
			readonly kind: "literalPack"
			readonly where: string
			readonly statement: number
			readonly fault: PackFault
	  }

export const foundOf = (f: CheckFinding): Found =>
	f.kind === "literalPack"
		? { kind: f.kind, where: f.where, statement: f.statement, fault: f.fault }
		: { kind: f.kind, where: f.where }

/**
 * The fault of the grid's array of `fn` over `layout` edited from `before` to `after`, read by the oracle: the layout
 * fault it makes, or the first cell whose entry it changes, with that cell's key, a payloads literal's cell the one the
 * grid's cells `cells` hold at the place it changes, and none where that place lies past every cell, a payload the edit
 * added after the last, which pairs with no cell (the last entry written twice, or an element past every other added).
 */
const faultOf = (
	fn: string,
	layout: PackLayout,
	before: string,
	after: string,
	cells: ReadonlyArray<bigint>
): PackFault => {
	const was = oracleRead(before, layout)
	const now = oracleRead(after, layout)
	if (now.kind === "fault") {
		return { kind: "layout", function: fn, fault: now.fault }
	}
	if (was.kind === "fault") {
		throw new Error(`the drafted literal ${before} is one the oracle reads`)
	}
	const cell =
		layout.kind === "cells"
			? defined(firstCellApart(was.elements, now.elements), "an edit changes a cell")
			: cells[defined(firstPlaceApart(was.elements, now.elements), "an edit changes a payload")]
	return {
		kind: "content",
		function: fn,
		readers: [
			{
				kind: "relation",
				relation: "Grid",
				parts:
					cell === undefined
						? { kind: "past" }
						: {
								kind: "cell",
								cell,
								key: {
									kind: "handles",
									handles: [rowAt(Math.floor(Number(cell) / 2)), colAt(Number(cell) % 2)]
								}
							}
			}
		]
	}
}
