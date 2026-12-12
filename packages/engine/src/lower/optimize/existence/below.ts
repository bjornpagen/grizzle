import { columnReads } from "#compiler/ir/expr.ts"
import type { Cell, EditRefs, KindOver } from "#compiler/ir/rel.ts"
import { DagEditor } from "#compiler/lower/optimize/demand/editor.ts"
import {
	certifyLocal,
	type Potential,
	type RewriteCx,
	type Rule,
	rewritePass
} from "#compiler/lower/optimize/demand/frame.ts"

const filterBelowRule = "R02.filterBelow"

type Test = KindOver<"SemiJoin" | "AntiJoin" | "MarkJoin", EditRefs>

/**
 * The existence test `cell` holds, read by its one reader alone (no root, no lateral reference, one input position):
 * a filter over it may change the rows it is read at and nothing else reads them. None for any other node.
 */
const exclusiveTest = (cx: RewriteCx, cell: Cell): Test | undefined => {
	const node = cell.current
	return (node.kind === "SemiJoin" || node.kind === "AntiJoin" || node.kind === "MarkJoin") &&
		cx.cells.references(cell) === 1 &&
		!cx.editor.isRoot(cell) &&
		!cx.cells.lateral(cell)
		? node
		: undefined
}

/**
 * R02.filterBelow: a filter over an existence test (a semi-, an anti- or a mark join) that reads none of the test's
 * own columns, only its left side's, stands below the test, over its left side: σp(L ⋉ R) = σp(L) ⋉ R, and alike for
 * ▷ and a mark join, whose mark it does not read, since a test keeps or marks each left row by that row's own values
 * alone. A test that reads its left side's every row as a set (cte-policy rightAtLeft `set`, semi-join/exists.ts
 * setTest) then reads only the rows the filter keeps: TimeBack's `metadata.orgId~` read every metadata string at its
 * clause's path into its test of the entry's sequence, 2.7M rows at 1.35M documents, and matched the pattern after
 * it; below, it tests the strings the pattern keeps.
 *
 * The filter's cell takes the test's place and the test's cell the filter's, so no node is added and the test's one
 * reader reads the test's cell as before.
 */
const filterBelow: Rule = {
	name: filterBelowRule,
	at: (cell, cx) => {
		const ed = cx.editor
		const filter = cell.current
		if (filter.kind !== "Filter" || cx.cells.feedback.has(cell)) {
			return false
		}
		const testCell = filter.input
		const test = exclusiveTest(cx, testCell)
		if (test === undefined || cx.cells.feedback.has(testCell)) {
			return false
		}
		const left = test.left
		const leftNames = new Set(left.current.heading.map((c) => c.name))
		const own = test.kind === "MarkJoin" ? test.mark : undefined
		const readsOwn = columnReads([filter.pred]).some(
			(r) => r.node === testCell.id && (!leftNames.has(r.name) || r.name === own)
		)
		if (readsOwn) {
			return false
		}
		certifyLocal(cx, filterBelowRule, [testCell.id, left.id], filter.heading, [
			cell.id,
			testCell.id
		])
		ed.set(testCell, {
			kind: "Filter",
			input: left,
			pred: ed.copyExpr(filter.pred, ed.retarget(testCell, left)),
			heading: left.current.heading,
			meta: DagEditor.subsetMeta(left.current.meta),
			loc: filter.loc
		})
		const copy = ed.copier(ed.retarget(left, testCell))
		ed.set(cell, {
			...test,
			left: testCell,
			on: test.on.map((e) => copy.of(e)),
			heading: filter.heading,
			meta: filter.meta
		})
		return true
	}
}

/**
 * The filter-below potential: for each filter, the existence tests below it along its chain of left inputs (each
 * filter's input, each test's left side), summed. A rewrite moves one filter below one test, which leaves that chain of
 * its own one test shorter, and every other filter's chain, which runs through both or neither, as long.
 */
const filterBelowPotential: Potential = (cx) => {
	let total = 0
	for (const cell of cx.cells.order) {
		if (cell.current.kind !== "Filter") {
			continue
		}
		for (let at = cell.current.input; ;) {
			const node = at.current
			if (node.kind === "Filter") {
				at = node.input
			} else if (node.kind === "SemiJoin" || node.kind === "AntiJoin" || node.kind === "MarkJoin") {
				total++
				at = node.left
			} else {
				break
			}
		}
	}
	return total
}

/** The filter-below pass (R02.filterBelow), after the R02 passes, which place each test below the filters it leaves. */
export const filterBelowPass = rewritePass({
	name: "filterBelow",
	rules: [filterBelow],
	potential: () => filterBelowPotential
})
