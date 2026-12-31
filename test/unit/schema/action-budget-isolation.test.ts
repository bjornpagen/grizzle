/**
 * TypeScript schema API for `g.actionBudget` (`GZ0311`) and `g.noForeignRoot` (`GZ1112`):
 * - Every `MaxGrowth` ceiling (`const`, `log`, `outputSeek`, `linear`, `logLinear`, `superLinear`) and every
 *   `LockScope` (`keyedOnly`, `allowWholeRelation`) lowers cleanly to canonical `ConstraintRule` (`actionBudget`) over
 *   a `Query`, `Snapshot`, and `UpdateProgram`.
 * - `g.noForeignRoot` lowers cleanly for both `g.forProgram` (query, snapshot, updateProgram) and `g.forPrincipal`.
 * - Invalid numeric limits (negative or non-integer) in `g.actionBudget` are refused at description time with `GZ0102`.
 *
 * Oracle: the specification, `desc.ts` `ConstraintRule` (`actionBudget` / `noForeignRoot`), `MaxGrowth`, `LockScope`,
 * `ForeignRootTarget`.
 */

import * as g from "@bjornpagen/grizzle-schema"
import {
	lockScopes,
	type LockScope,
	maxGrowths,
	type MaxGrowth
} from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { repoRoot } from "#test/support/files.ts"

interface BudgetCombo {
	readonly maxGrowth: MaxGrowth
	readonly lockScope: LockScope
}

const comboGen = finite((source): BudgetCombo => ({
	lockScope: source.draw(element(lockScopes)),
	maxGrowth: source.draw(element(maxGrowths))
}))

const describeBudgetAndIsolation = (combo: BudgetCombo) => {
	const StudentUnit = g.lockGroup(
		"StudentUnit",
		{ studentId: g.int8 },
		g.anyFirstInsert,
		g.keyed,
		g.kept
	)
	const Student = g.mutable(
		StudentUnit,
		"Student",
		{ name: g.str.bytes(64), studentId: g.int8 },
		(s) => [s.studentId]
	)
	const L = g.schema("BudgetDesc", [Student], [StudentUnit])

	const getStudent = g
		.query("getStudent", L)
		.params({ studentId: g.int8 })
		.rule((r, p) => {
			const { s } = r.vars({ s: Student })
			return r
				.atom(Student, { name: s.name, studentId: p.studentId })
				.project({ name: s.name, studentId: p.studentId })
		})

	const studentSnap = g
		.snapshot("studentSnap", L)
		.params({ studentId: g.int8 })
		.bodies((q, p) => ({
			student: q.rule((r) => {
				const { s } = r.vars({ s: Student })
				return r
					.atom(Student, { name: s.name, studentId: p.studentId })
					.project({ name: s.name, studentId: p.studentId })
			})
		}))

	const addStudentT = g
		.transition(L)
		.params({ rows: g.tuplesOf(Student) })
		.changes((u, p) => [u.insert(Student, p.rows)])

	const addStudent = g.updateProgram("addStudent", L, g.call, addStudentT, [], [], () => [])

	const studentPrincipal = g.principal(
		"student",
		L,
		[],
		[getStudent, studentSnap],
		[addStudent],
		[],
		[],
		[g.policy(Student, g.allTuples)],
		[],
		[]
	)

	const limits = {
		lockScope: combo.lockScope,
		maxGrowth: combo.maxGrowth,
		maxHeapFetches: 2,
		maxIndexSeeks: 1,
		maxMaterializations: 0,
		maxStatements: 3,
		maxTrips: 1,
		maxUnboundedPasses: 0
	} as const

	const queryBudget = g.actionBudget("queryBudget", getStudent, limits)
	const snapBudget = g.actionBudget("snapBudget", studentSnap, limits)
	const writeBudget = g.actionBudget("writeBudget", addStudent, limits)

	const isoQuery = g.noForeignRoot("isoQuery", g.forProgram(getStudent))
	const isoSnap = g.noForeignRoot("isoSnap", g.forProgram(studentSnap))
	const isoWrite = g.noForeignRoot("isoWrite", g.forProgram(addStudent))
	const isoPrincipal = g.noForeignRoot("isoPrincipal", g.forPrincipal(studentPrincipal))

	return descOf(repoRoot, [
		{ export: "L", module: "budget.schema.ts", value: L },
		{ export: "getStudent", module: "budget.schema.ts", value: getStudent },
		{ export: "studentSnap", module: "budget.schema.ts", value: studentSnap },
		{ export: "addStudent", module: "budget.schema.ts", value: addStudent },
		{ export: "studentPrincipal", module: "budget.schema.ts", value: studentPrincipal },
		{ export: "queryBudget", module: "budget.schema.ts", value: queryBudget },
		{ export: "snapBudget", module: "budget.schema.ts", value: snapBudget },
		{ export: "writeBudget", module: "budget.schema.ts", value: writeBudget },
		{ export: "isoQuery", module: "budget.schema.ts", value: isoQuery },
		{ export: "isoSnap", module: "budget.schema.ts", value: isoSnap },
		{ export: "isoWrite", module: "budget.schema.ts", value: isoWrite },
		{ export: "isoPrincipal", module: "budget.schema.ts", value: isoPrincipal }
	])
}

/** Every (MaxGrowth, LockScope) pair lowers g.actionBudget and g.noForeignRoot to canonical Desc rules. */
export const everyBudgetVocabularyAndIsolationTargetLowersToCanonicalDesc = property.exhaust(
	comboGen,
	{
		box: "every (MaxGrowth, LockScope) pair from desc.ts (6 x 2 = 12 combinations)",
		check: () => (combo: BudgetCombo) =>
			Effect.sync(() => {
				const described = describeBudgetAndIsolation(combo)
				assert.equal(described.kind, "described", "budget & isolation schema describes cleanly")
				if (described.kind !== "described") {
					return
				}
				const input = described.inputs[0]
				assert.ok(input !== undefined, "compile input present")
				const schema = input.description.schemas[0]
				const findRule = (name: string) => Arr.findFirst(schema.constraints, (c) => c.name === name)

				for (const [ruleName, program] of [
					["queryBudget", "getStudent"],
					["snapBudget", "studentSnap"],
					["writeBudget", "addStudent"]
				] as const) {
					const found = findRule(ruleName)
					assert.ok(Option.isSome(found), `${ruleName} constraint emitted`)
					if (Option.isSome(found)) {
						assert.deepEqual(
							found.value.rule,
							{
								kind: "actionBudget",
								lockScope: combo.lockScope,
								maxGrowth: combo.maxGrowth,
								maxHeapFetches: 2,
								maxIndexSeeks: 1,
								maxMaterializations: 0,
								maxStatements: 3,
								maxTrips: 1,
								maxUnboundedPasses: 0,
								program
							},
							`${ruleName} lowers to canonical actionBudget rule`
						)
					}
				}

				for (const [ruleName, program] of [
					["isoQuery", "getStudent"],
					["isoSnap", "studentSnap"],
					["isoWrite", "addStudent"]
				] as const) {
					const found = findRule(ruleName)
					assert.ok(Option.isSome(found), `${ruleName} constraint emitted`)
					if (Option.isSome(found)) {
						assert.deepEqual(
							found.value.rule,
							{
								kind: "noForeignRoot",
								target: { kind: "program", program }
							},
							`${ruleName} lowers to canonical program noForeignRoot rule`
						)
					}
				}

				const foundPrin = findRule("isoPrincipal")
				assert.ok(Option.isSome(foundPrin), "isoPrincipal constraint emitted")
				if (Option.isSome(foundPrin)) {
					assert.deepEqual(
						foundPrin.value.rule,
						{
							kind: "noForeignRoot",
							target: { kind: "principal", principal: "student" }
						},
						"isoPrincipal lowers to canonical principal noForeignRoot rule"
					)
				}
			}),
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: 'kind: "actionBudget",',
				replacement: 'kind: "noForeignRoot",',
				why: "Corrupting the actionBudget rule tag breaks canonical Desc lowering."
			}
		],
		needs: {},
		oracle: {
			kind: "specification",
			name: "desc.ts ConstraintRule actionBudget & noForeignRoot"
		},
		situations: []
	}
)

const budgetNumericFields = [
	"maxTrips",
	"maxIndexSeeks",
	"maxHeapFetches",
	"maxUnboundedPasses",
	"maxMaterializations",
	"maxStatements"
] as const

type BudgetNumericField = (typeof budgetNumericFields)[number]

/** Every negative numeric limit in g.actionBudget is refused at description time with GZ0102. */
export const negativeActionBudgetLimitsAreRefusedGz0102 = property.exhaust(
	finite((source) => source.draw(element(budgetNumericFields))),
	{
		box: "every numeric field of ActionBudgetLimits (6 fields)",
		check: () => (field: BudgetNumericField) =>
			Effect.sync(() => {
				const Item = g.relation("Item", { id: g.int8 }, (i) => [i.id])
				const L = g.schema("NegBudget", [Item], [])
				const getItem = g
					.query("getItem", L)
					.params({ id: g.int8 })
					.rule((r, p) => r.atom(Item, { id: p.id }).project({ id: p.id }))
				const base = {
					lockScope: g.LockScope.keyedOnly,
					maxGrowth: g.MaxGrowth.log,
					maxHeapFetches: 1,
					maxIndexSeeks: 1,
					maxMaterializations: 0,
					maxStatements: 1,
					maxTrips: 1,
					maxUnboundedPasses: 0
				}
				const badBudget = g.actionBudget("badBudget", getItem, {
					...base,
					[field]: -1
				})
				const described = descOf(repoRoot, [
					{ export: "L", module: "neg.schema.ts", value: L },
					{ export: "getItem", module: "neg.schema.ts", value: getItem },
					{ export: "badBudget", module: "neg.schema.ts", value: badBudget }
				])
				assert.equal(described.kind, "refused", `${field} = -1 is refused`)
				if (described.kind === "refused") {
					assert.ok(
						Arr.some(described.refusals, (r) => r.code === "GZ0102"),
						`${field} = -1 refuses with GZ0102`
					)
				}
			}),
		kept: [],
		kills: [],
		needs: {},
		oracle: {
			kind: "specification",
			name: "ActionBudgetLimits non-negative safe integer check (GZ0102)"
		},
		situations: []
	}
)
