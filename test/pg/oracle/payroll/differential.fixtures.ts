import { array, constant, type Gen, steeredAt } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import { compileInstallation } from "#compiler/program/install.ts"
import {
	type PayrollProgram,
	type PayrollProgramName,
	payrollProgramNames,
	payrollPrograms
} from "#test/pg/oracle/payroll/support.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { templateNeedBudget } from "#test/support/budgets.ts"
import * as P from "#test/support/fixtures/api/payroll.ts"
import {
	appliedHistory,
	draftedHistory,
	type HistoryOptions,
	type Installed,
	noPlaceholders,
	templateInstalled
} from "#test/support/install-migrate.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import {
	type ParamSketch,
	type PayrollSketch,
	paramSketchGen,
	payrollSketchGen
} from "#test/support/oracle/gen/payroll.ts"
import { installTemplate } from "#test/support/substrate/substrate.ts"

/**
 * A state and one parameter sketch per program, reused cyclically: eight sketches vary the bindings of every program.
 */
export interface CaseSketch {
	readonly facts: PayrollSketch
	readonly params: ReadonlyArray<ParamSketch>
}

/** A spell of employment: a salaried one split at its middle, with salary and leave inside it. */
const spell = (salaried: boolean) => ({
	gap: 0,
	length: 9,
	salaried,
	split: 4,
	costCenter: 1,
	salary: 1,
	leave: 1
})

/** An employee of `employer` named `name`, managed by `manager`, a spell and three shifts, two approved. */
const employee = (employer: number, name: number, manager: number) => ({
	employer,
	name,
	manager,
	filing: name % 3,
	extra: 1,
	spells: [spell(true), spell(false)],
	shifts: [
		{ day: 1, hours: 4, approved: true },
		{ day: 2, hours: 3, approved: true },
		{ day: 3, hours: 2, approved: false }
	],
	slack: 1
})

/** A line of a run for `employee`: a gross and a net of the grids, deposits, a remainder, levies and postings. */
const line = (employee: number, offCycle: boolean) => ({
	employee,
	gross: 2,
	net: 1,
	offCycle,
	reason: 1,
	deposits: 2,
	remainder: 1,
	levies: 3,
	withheld: 1,
	postings: 5,
	side: 3
})

/** A run of `employer` at `stage`, approved where `approval`, reissuing `reissue`, two lines, one off cycle. */
const run = (employer: number, start: number, stage: number, reissue: number) => ({
	employer,
	start,
	length: 4,
	stage,
	approval: true,
	approver: 0,
	memo: 1,
	reissue,
	lines: [line(0, false), line(1, true)]
})

/**
 * A state every program delivers rows of: two employers, five employees under managers, each employed in a salaried
 * spell and another, with salary, leave and approved shifts; approvers; a run at every stage, one reissued; and two
 * requests. Its parameters pick each program's first id, every one the state holds.
 */
const richState: PayrollSketch = {
	employers: 2,
	employees: [
		employee(0, 0, 0),
		employee(0, 1, 0),
		employee(1, 2, 1),
		employee(0, 3, 1),
		employee(1, 4, 2)
	],
	approvers: [0, 1],
	runs: [run(0, 0, 0, 0), run(0, 2, 1, 0), run(1, 4, 2, 0), run(0, 6, 3, 0), run(0, 8, 2, 1)],
	requests: [
		{ digest: 1, memo: 1 },
		{ digest: 2, memo: 2 }
	]
}

const drawnCase: Gen<CaseSketch> = (source) => ({
	facts: source.draw(payrollSketchGen),
	params: source.draw(array(paramSketchGen, { min: 1, max: 8 }))
})

/**
 * Each program's parameter sketch, by its place among the programs (payrollProgramNames), where the first id of each
 * parameter finds none it reads: a pick names the PayRun, Employee or name bound at that place, each parameter after
 * the first three places on (support.ts bindings). employeesByPrefix's employer is the second, its hi "a" and its lo
 * "A", so the names lie between; payPaymentMember's and payPutMember's run the approved one; reverseDeleteMember's,
 * reversePutMember's and reverseVoidingMember's the paid one; splitSegments' the run of [6, 10), which the salary of
 * [0, 9) overlaps.
 */
const picks: ReadonlyMap<number, number> = new Map([
	[3, 3],
	[7, 3],
	[8, 1],
	[11, 2],
	[12, 2],
	[13, 4],
	[17, 3]
])

/** The rich state with each program's parameter sketch (picks), the case every program delivers rows of. */
const deliveringCase: CaseSketch = {
	facts: richState,
	params: Arr.map(payrollProgramNames, (_, i) => ({ pick: picks.get(i) ?? 0, absent: false }))
}

/** A program's situation, delivered rows. */
export type DeliveredFeature = `delivered ${PayrollProgramName}`

/** A case: a payroll state's sketch and its parameter sketches, aimed at each program's delivery (deliveringCase). */
export const caseGen = steeredAt<CaseSketch, DeliveredFeature>(drawnCase, {
	"delivered Org": constant(deliveringCase),
	"delivered approveShiftsMember": constant(deliveringCase),
	"delivered employeeCard": constant(deliveringCase),
	"delivered employeesByPrefix": constant(deliveringCase),
	"delivered ledger": constant(deliveringCase),
	"delivered ledgerBalance": constant(deliveringCase),
	"delivered orgOf": constant(deliveringCase),
	"delivered payPaymentMember": constant(deliveringCase),
	"delivered payPutMember": constant(deliveringCase),
	"delivered payslip": constant(deliveringCase),
	"delivered postingMember": constant(deliveringCase),
	"delivered reverseDeleteMember": constant(deliveringCase),
	"delivered reversePutMember": constant(deliveringCase),
	"delivered reverseVoidingMember": constant(deliveringCase),
	"delivered runStages": constant(deliveringCase),
	"delivered runTotalOf": constant(deliveringCase),
	"delivered runTotals": constant(deliveringCase),
	"delivered splitSegments": constant(deliveringCase),
	"delivered withholdingFor": constant(deliveringCase),
	"delivered withinTwo": constant(deliveringCase)
})

/** How Reporting is installed: through its first migration, as an ordinary session, with no extension or login. */
const options: HistoryOptions = {
	label: "real",
	extensions: [],
	compile: compileInstallation,
	ambient: ordinarySession,
	review: noPlaceholders
}

/** What a case over the payroll template reads: Reporting installed in its clone, and every payroll program compiled for it. */
interface PayrollInstalled {
	readonly installed: Installed
	readonly programs: ReadonlyArray<PayrollProgram>
}

/**
 * Reporting installed through its first migration, as the search installed it once before its cases, and every payroll
 * program compiled for its installed name: the template every case clones, built once per member and planned (the
 * programs compiled) once per worker, so no case installs or compiles again.
 */
export const payrollTemplate = installTemplate({
	budget: templateNeedBudget,
	declaredIn: import.meta,
	name: "payroll",
	content: { schema: "Reporting", logins: [], ambient: "ordinary", label: "real" },
	plan: (names) =>
		Effect.map(
			draftedHistory(
				[{ schema: P.Reporting, declarations: noDeclarations }],
				options,
				names.schema
			),
			(history) => ({ names, history, programs: payrollPrograms(names.schema) })
		),
	install: ({ names, history }) =>
		Effect.asVoid(appliedHistory(history, names.schema, options, new Map())),
	bind: ({ names, history, programs }, binding): PayrollInstalled => ({
		installed: templateInstalled(names, history, options.ambient, new Map(), binding),
		programs
	})
})
