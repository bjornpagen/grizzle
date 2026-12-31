/**
 * TypeScript type checks for `g.actionBudget` (`GZ0311`) and `g.noForeignRoot` (`GZ1112`):
 * - `g.actionBudget` accepts `QueryProgram`, `SnapshotProgram`, and `UpdateProgram` (`Program`), requiring all 8
 *   limits with closed `MaxGrowth` and `LockScope` vocabularies (no omitted/optional fields).
 * - `g.noForeignRoot` accepts `g.forProgram(...)` (query, snapshot, updateProgram) and `g.forPrincipal(...)`.
 * - Unknown growth ceilings, unknown lock scopes, omitted limits, and non-program / non-principal targets are
 *   refused by the TypeScript type checker.
 */

import * as g from "@bjornpagen/grizzle-schema"

const Unit = g.lockGroup("Unit", { id: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Row = g.mutable(Unit, "Row", { id: g.int8, label: g.str.bytes(64) }, (r) => [r.id])
const L = g.schema("BudgetTypes", [Row], [Unit])

const getRow = g
	.query("getRow", L)
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { x } = r.vars({ x: Row })
		return r.atom(Row, { id: p.id, label: x.label }).project({ id: p.id, label: x.label })
	})

const rowSnap = g
	.snapshot("rowSnap", L)
	.params({ id: g.int8 })
	.bodies((q, p) => ({
		row: q.rule((r) => {
			const { x } = r.vars({ x: Row })
			return r.atom(Row, { id: p.id, label: x.label }).project({ id: p.id, label: x.label })
		})
	}))

const addRowT = g
	.transition(L)
	.params({ rows: g.tuplesOf(Row) })
	.changes((u, p) => [u.insert(Row, p.rows)])

const addRow = g.updateProgram("addRow", L, g.call, addRowT, [], [], () => [])

const reader = g.principal(
	"reader",
	L,
	[],
	[getRow, rowSnap],
	[addRow],
	[],
	[],
	[g.policy(Row, g.allTuples)],
	[],
	[]
)

const budgetQuery = g.actionBudget("budgetQuery", getRow, {
	lockScope: g.LockScope.keyedOnly,
	maxGrowth: g.MaxGrowth.log,
	maxHeapFetches: 1,
	maxIndexSeeks: 1,
	maxMaterializations: 0,
	maxStatements: 1,
	maxTrips: 1,
	maxUnboundedPasses: 0
})

const budgetOutputSeek = g.actionBudget("budgetOutputSeek", rowSnap, {
	lockScope: "allowWholeRelation",
	maxGrowth: "outputSeek",
	maxHeapFetches: 2,
	maxIndexSeeks: 2,
	maxMaterializations: 0,
	maxStatements: 2,
	maxTrips: 1,
	maxUnboundedPasses: 0
})

const budgetWrite = g.actionBudget("budgetWrite", addRow, {
	lockScope: "keyedOnly",
	maxGrowth: "log",
	maxHeapFetches: 2,
	maxIndexSeeks: 2,
	maxMaterializations: 0,
	maxStatements: 2,
	maxTrips: 1,
	maxUnboundedPasses: 0
})

const isoQuery = g.noForeignRoot("isoQuery", g.forProgram(getRow))
const isoSnap = g.noForeignRoot("isoSnap", g.forProgram(rowSnap))
const isoWrite = g.noForeignRoot("isoWrite", g.forProgram(addRow))
const isoReader = g.noForeignRoot("isoReader", g.forPrincipal(reader))

export const accepted = {
	budgetOutputSeek,
	budgetQuery,
	budgetWrite,
	isoQuery,
	isoReader,
	isoSnap,
	isoWrite
}

const invalidGrowth = () =>
	g.actionBudget("badGrowth", getRow, {
		lockScope: "keyedOnly",
		// @ts-expect-error "quadratic" is not a declared MaxGrowth ceiling
		maxGrowth: "quadratic",
		maxHeapFetches: 1,
		maxIndexSeeks: 1,
		maxMaterializations: 0,
		maxStatements: 1,
		maxTrips: 1,
		maxUnboundedPasses: 0
	})

const invalidLockScope = () =>
	g.actionBudget("badLockScope", getRow, {
		// @ts-expect-error "sharedOnly" is not a declared LockScope
		lockScope: "sharedOnly",
		maxGrowth: "log",
		maxHeapFetches: 1,
		maxIndexSeeks: 1,
		maxMaterializations: 0,
		maxStatements: 1,
		maxTrips: 1,
		maxUnboundedPasses: 0
	})

const missingLimit = () =>
	// @ts-expect-error all eight ActionBudgetLimits fields are required (no optional members)
	g.actionBudget("missingLimit", getRow, {
		lockScope: "keyedOnly",
		maxGrowth: "log",
		maxHeapFetches: 1,
		maxIndexSeeks: 1,
		maxMaterializations: 0,
		maxTrips: 1,
		maxUnboundedPasses: 0
	})

const nonProgramBudget = () =>
	// @ts-expect-error g.actionBudget targets a program, never a relation
	g.actionBudget("badTarget", Row, {
		lockScope: "keyedOnly",
		maxGrowth: "log",
		maxHeapFetches: 1,
		maxIndexSeeks: 1,
		maxMaterializations: 0,
		maxStatements: 1,
		maxTrips: 1,
		maxUnboundedPasses: 0
	})

const principalInForProgram = () =>
	// @ts-expect-error g.forProgram takes a program, never a principal
	g.forProgram(reader)

const relationInForPrincipal = () =>
	// @ts-expect-error g.forPrincipal takes a principal, never a relation
	g.forPrincipal(Row)

export const refused = {
	invalidGrowth,
	invalidLockScope,
	missingLimit,
	nonProgramBudget,
	principalInForProgram,
	relationInForPrincipal
}
