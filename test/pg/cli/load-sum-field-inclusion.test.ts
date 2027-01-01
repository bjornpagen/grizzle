/**
 * End-to-end PostgreSQL 19 verification of Grizzle `g.load` improvements:
 *   (a) `g.load` with `Sum.field` in `g.inclusion` (fixing `42883` `col = ROW(...)::"SumType"` and missing
 *       implicit child arm-tag guard):
 *       1. Explicit child `g.select` + single `Sum.field` + parent `g.select` (`ItemGradeByPartsRequiresJudgmentFk` shape);
 *       2. Explicit child `g.select` + two `Sum.field`s on the same sum column with refinements
 *          (`ItemGradeCriterionAppliedCapDeclaredFk` shape);
 *       3. Implicit child arm-tag guard with NO explicit child `g.select` (`DeletedSummaryNamesItsInvalidation` /
 *          `RegradeSummaryNamesItsCorrection` shape: matching arm, non-matching arm, fieldless arm);
 *       4. Sum-field-only inclusion (0 plain columns, proving 1-CTE materialized probe + `INDEX_SCAN`, zero `Seq Scan`);
 *       5. Staged child + staged parent in the same `g.load` (multi-pass cross-doc dependency + later-doc refusal);
 *       6. Parent-side `Sum.field` (mixed plain + sum) and `g.pred` (`AsPredecessor`) inclusion in `g.load`.
 *   (b) Keyed per-student `g.load` locks (zero whole-relation constant locks on student-scoped tables with
 *       cross-group secondary uniques, localized stored derived tables, and unrelated-column sibling `UpdateOp`s).
 *   (c) W7 `GZ0090 PlanChildrenProbe` for `Sum.field`-only child inclusions on parent delete (`DeleteOp`) and
 *       parent update (`UpdateOp`) via `SumFieldSeek` / `SumFieldIndexKind` partial expression indexes.
 *
 * Oracle: the equivalent `g.call` write program executed one document at a time in document order on a fresh PG 19 DB,
 * plus live `EXPLAIN (PLAN_ADVICE)` proving 100% matched advice and zero `Seq Scan`.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	node,
	rows,
	rowsAdvised
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the g.load Sum.field inclusion & keyed lock test (test/pg/cli/load-sum-field-inclusion.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "load-sum-field-inclusion",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "LoadSumInc"

const configText = (
	advice: "on" | "off"
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["load-sum-inc.schema.ts"],
	planAdvice: "${advice}",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = (): string => `import * as g from "@bjornpagen/grizzle/schema"

const ShortId = g.str.bytes(64)
const Int32NonNeg = g.refinement("Int32NonNeg", g.int4, (v) => g.ge(v, 0))
const Int32Pos = g.refinement("Int32Pos", g.int4, (v) => g.gt(v, 0))

const StudentLock = g.lockGroup("StudentLock", { studentId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const RubricLock = g.lockGroup("RubricLock", { family: ShortId }, g.anyFirstInsert, g.keyed, g.kept)
const RefLock = g.lockGroup("RefLock", { code: ShortId }, g.anyFirstInsert, g.keyed, g.kept)
const PolicyOrgLock = g.lockGroup("PolicyOrgLock", { orgId: ShortId }, g.anyFirstInsert, g.keyed, g.kept)
const PolicyOriginLock = g.lockGroup("PolicyOriginLock", { originKey: ShortId }, g.anyFirstInsert, g.keyed, g.kept)
const PolicyRuleLock = g.lockGroup("PolicyRuleLock", { ruleId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

// 1. Explicit child select + single Sum.field + parent select (ItemGradeByPartsRequiresJudgmentFk shape)
const JudgmentKind = g.enumeration("JudgmentKind", ["judged", "failed"])
const JudgmentOutcome = g.sum(
	"JudgmentOutcome",
	JudgmentKind,
	{ judged: { note: ShortId }, failed: { detail: ShortId } },
	{ judged: g.noCheck, failed: g.noCheck }
)

const GradeKind = g.enumeration("GradeKind", ["plain", "by_parts", "pending"])
const GradeState = g.sum(
	"GradeState",
	GradeKind,
	{
		plain: { score: Int32NonNeg },
		by_parts: { attemptSeq: Int32NonNeg, score: Int32NonNeg },
		pending: {}
	},
	{ plain: g.noCheck, by_parts: g.noCheck, pending: g.noCheck }
)

export const Judgment = g.relationUnder(
	StudentLock,
	"Judgment",
	{
		studentId: g.int8,
		pos: Int32NonNeg,
		attemptSeq: Int32NonNeg,
		outcome: JudgmentOutcome
	},
	(r) => [r.studentId, r.pos, r.attemptSeq]
)

export const ItemGrade = g.relationUnder(
	StudentLock,
	"ItemGrade",
	{
		studentId: g.int8,
		pos: Int32NonNeg,
		state: GradeState
	},
	(r) => [r.studentId, r.pos]
)

// 2. Two Sum.fields on the same sum column with refinements (ItemGradeCriterionAppliedCapDeclaredFk shape)
const CapKind = g.enumeration("CapKind", ["none", "capped"])
const AppliedCap = g.sum(
	"AppliedCap",
	CapKind,
	{ none: {}, capped: { capKey: ShortId, ceilingLevel: Int32NonNeg } },
	{ none: g.noCheck, capped: g.noCheck }
)

export const DeclaredCap = g.relationUnder(
	RubricLock,
	"DeclaredCap",
	{
		family: ShortId,
		capKey: ShortId,
		targetPart: ShortId,
		ceilingLevel: Int32NonNeg
	},
	(r) => [r.family, r.capKey, r.targetPart, r.ceilingLevel]
)

export const Criterion = g.relationUnder(
	StudentLock,
	"Criterion",
	{
		studentId: g.int8,
		pos: Int32NonNeg,
		family: ShortId,
		part: ShortId,
		capApplied: AppliedCap
	},
	(r) => [r.studentId, r.pos, r.part]
)

// 3. Implicit child arm-tag guard (NO explicit child g.select) + cross-group secondary unique + localized stored derived table
const StandingKind = g.enumeration("StandingKind", ["invalidate", "reinstate"])
export const SittingStanding = g.relationUnder(
	StudentLock,
	"SittingStanding",
	{
		studentId: g.int8,
		sittingId: g.int8,
		standingSeq: Int32Pos,
		standingKind: StandingKind.one
	},
	(r) => [r.studentId, r.sittingId, r.standingSeq]
)

export const ResultAdj = g.relationUnder(
	StudentLock,
	"ResultAdj",
	{
		studentId: g.int8,
		sittingId: g.int8,
		adjustmentSeq: Int32NonNeg,
		score: Int32NonNeg
	},
	(r) => [r.studentId, r.sittingId, r.adjustmentSeq]
)

const ExportKind = g.enumeration("ExportKind", ["final_put", "regrade_put", "delete_put", "restore_put", "ping"])
const ExportPayload = g.sum(
	"ExportPayload",
	ExportKind,
	{
		final_put: { resultId: ShortId },
		regrade_put: { adjustmentSeq: Int32NonNeg, regradeId: ShortId },
		delete_put: { standingSeq: Int32Pos },
		restore_put: { standingSeq: Int32Pos },
		ping: {}
	},
	{
		final_put: g.noCheck,
		regrade_put: g.noCheck,
		delete_put: g.noCheck,
		restore_put: g.noCheck,
		ping: g.noCheck
	}
)

export const ExportLedger = g.relationUnder(
	StudentLock,
	"ExportLedger",
	{
		studentId: g.int8,
		eventId: g.int8,
		sittingId: g.int8,
		payload: ExportPayload
	},
	(r) => [r.studentId, r.eventId]
)

export const ExportSettlement = g.relationUnder(
	StudentLock,
	"ExportSettlement",
	{
		studentId: g.int8,
		eventId: g.int8
	},
	(r) => [r.studentId, r.eventId]
)

// Localized stored derived table over StudentLock (tests Gap #1 bindingForRelAtom!)
export const UnsettledExport = g.derivedRelationKeyed(
	"UnsettledExport",
	(r) => {
		const { studentId, eventId, sittingId } = r.vars({ e: ExportLedger }).e
		return r
			.atom(ExportLedger, { studentId, eventId, sittingId })
			.select(r.antijoin(ExportSettlement, { studentId, eventId }))
			.project({ studentId, eventId, sittingId })
	},
	(u) => [u.studentId, u.eventId]
)

// Cross-group secondary unique table (tests Tier-2 keyed UniqueKey locks in g.load!)
export const Sitting = g.mutable(
	StudentLock,
	"Sitting",
	{
		studentId: g.int8,
		sittingId: g.int8,
		publicId: g.int8,
		note: ShortId
	},
	(r) => [r.studentId, r.sittingId]
)

// 4. Sum-field-only inclusion (0 plain columns) + parent-side Sum.field inclusion + g.pred inclusion
const CodeKind = g.enumeration("CodeKind", ["mirror", "internal"])
const CodeSpec = g.sum(
	"CodeSpec",
	CodeKind,
	{ mirror: { code: ShortId }, internal: {} },
	{ mirror: g.noCheck, internal: g.noCheck }
)

export const ExternalRef = g.relationUnder(
	RefLock,
	"ExternalRef",
	{ code: ShortId },
	(r) => [r.code]
)

export const MirrorItem = g.relationUnder(
	StudentLock,
	"MirrorItem",
	{
		studentId: g.int8,
		itemId: g.int8,
		codeSpec: CodeSpec
	},
	(r) => [r.studentId, r.itemId]
)

// Parent-side Sum.field (mixed plain studentId + parent Sum.field)
export const ParentTagged = g.relationUnder(
	StudentLock,
	"ParentTagged",
	{
		studentId: g.int8,
		slotId: g.int8,
		codeSpec: CodeSpec
	},
	(r) => [r.studentId, r.slotId]
)

export const ChildOfParentSum = g.relationUnder(
	StudentLock,
	"ChildOfParentSum",
	{
		studentId: g.int8,
		childId: g.int8,
		refCode: ShortId
	},
	(r) => [r.studentId, r.childId]
)

// g.pred (AsPredecessor) inclusion in g.load
export const StepLog = g.relationUnder(
	StudentLock,
	"StepLog",
	{
		studentId: g.int8,
		stepNo: g.natural
	},
	(r) => [r.studentId, r.stepNo]
)

// 7. W7 GZ0090 PlanChildrenProbe: parent delete & put when child is included ONLY by Sum.field (D6 PolicyScope shape)
const PolicyScopeKind = g.enumeration("PolicyScopeKind", ["global", "org", "origin"])
const PolicyScope = g.sum(
	"PolicyScope",
	PolicyScopeKind,
	{
		global: {},
		org: { orgId: ShortId },
		origin: { originKey: ShortId }
	},
	{ global: g.noCheck, org: g.noCheck, origin: g.noCheck }
)

export const OrgParent = g.mutable(
	PolicyOrgLock,
	"OrgParent",
	{ orgId: ShortId, label: ShortId, active: g.bool },
	(r) => [r.orgId]
)

export const OriginParent = g.mutable(
	PolicyOriginLock,
	"OriginParent",
	{ originKey: ShortId, label: ShortId },
	(r) => [r.originKey]
)

export const ScopedRule = g.mutable(
	PolicyRuleLock,
	"ScopedRule",
	{ ruleId: g.int8, scope: PolicyScope },
	(r) => [r.ruleId]
)

export const ${root} = g.schema(
	"${root}",
	[
		Judgment,
		ItemGrade,
		DeclaredCap,
		Criterion,
		SittingStanding,
		ResultAdj,
		ExportLedger,
		ExportSettlement,
		UnsettledExport,
		Sitting,
		ExternalRef,
		MirrorItem,
		ParentTagged,
		ChildOfParentSum,
		StepLog,
		OrgParent,
		OriginParent,
		ScopedRule
	],
	[
		StudentLock,
		RubricLock,
		RefLock,
		PolicyOrgLock,
		PolicyOriginLock,
		PolicyRuleLock,
		g.key(
			"SittingPublicIdKey",
			g.disclosed,
			g.on(Sitting, (r) => [r.publicId])
		),
		// 1. Explicit child select + single Sum.field + parent select
		g.inclusion(
			"GradeByPartsRequiresJudgment",
			g.disclosed,
			g.on(
				g.select(ItemGrade, (ig) => g.eq(g.sumTag(ig.state), GradeKind.value.by_parts)),
				(ig) => [ig.studentId, ig.pos, GradeState.field(ig.state, "by_parts", "attemptSeq")]
			),
			g.on(
				g.select(Judgment, (j) => g.eq(g.sumTag(j.outcome), JudgmentKind.value.judged)),
				(j) => [j.studentId, j.pos, j.attemptSeq]
			)
		),
		// 2. Explicit child select + two Sum.fields on same sum column
		g.inclusion(
			"CriterionAppliedCapDeclared",
			g.disclosed,
			g.on(
				g.select(Criterion, (c) => g.eq(g.sumTag(c.capApplied), CapKind.value.capped)),
				(c) => [
					c.family,
					AppliedCap.field(c.capApplied, "capped", "capKey"),
					c.part,
					AppliedCap.field(c.capApplied, "capped", "ceilingLevel")
				]
			),
			g.on(DeclaredCap, (d) => [d.family, d.capKey, d.targetPart, d.ceilingLevel])
		),
		// 3a/b/c. Implicit child arm-tag guard (NO explicit child g.select!)
		g.inclusion(
			"RegradeExportNamesAdj",
			g.disclosed,
			g.on(ExportLedger, (e) => [
				e.studentId,
				e.sittingId,
				ExportPayload.field(e.payload, "regrade_put", "adjustmentSeq")
			]),
			g.on(ResultAdj, (a) => [a.studentId, a.sittingId, a.adjustmentSeq])
		),
		g.inclusion(
			"DeleteExportNamesInvalidation",
			g.disclosed,
			g.on(ExportLedger, (e) => [
				e.studentId,
				e.sittingId,
				ExportPayload.field(e.payload, "delete_put", "standingSeq")
			]),
			g.on(
				g.select(SittingStanding, (st) => g.eq(st.standingKind, StandingKind.value.invalidate)),
				(st) => [st.studentId, st.sittingId, st.standingSeq]
			)
		),
		g.inclusion(
			"RestoreExportNamesReinstatement",
			g.disclosed,
			g.on(ExportLedger, (e) => [
				e.studentId,
				e.sittingId,
				ExportPayload.field(e.payload, "restore_put", "standingSeq")
			]),
			g.on(
				g.select(SittingStanding, (st) => g.eq(st.standingKind, StandingKind.value.reinstate)),
				(st) => [st.studentId, st.sittingId, st.standingSeq]
			)
		),
		g.inclusion(
			"SettlementNamesLedger",
			g.disclosed,
			g.on(ExportSettlement, (s) => [s.studentId, s.eventId]),
			g.on(ExportLedger, (e) => [e.studentId, e.eventId])
		),
		// 4. Sum-field-only inclusion (0 plain columns)
		g.inclusion(
			"MirrorRefExists",
			g.disclosed,
			g.on(MirrorItem, (m) => [CodeSpec.field(m.codeSpec, "mirror", "code")]),
			g.on(ExternalRef, (r) => [r.code])
		),
		// 5. Parent-side Sum.field (mixed plain + sum)
		g.inclusion(
			"ChildMatchesParentSumCode",
			g.disclosed,
			g.on(ChildOfParentSum, (c) => [c.studentId, c.refCode]),
			g.on(ParentTagged, (p) => [p.studentId, CodeSpec.field(p.codeSpec, "mirror", "code")])
		),
		// 6. g.pred (AsPredecessor) inclusion
		g.inclusion(
			"StepHasPredecessor",
			g.disclosed,
			g.on(StepLog, (s) => [s.studentId, g.pred(s.stepNo)]),
			g.on(StepLog, (p) => [p.studentId, p.stepNo])
		),
		// 7. W7 GZ0090 PlanChildrenProbe: Sum.field-only child inclusions on mutable parents
		g.inclusion(
			"ScopedRuleOrgFk",
			g.disclosed,
			g.on(ScopedRule, (r) => [PolicyScope.field(r.scope, "org", "orgId")]),
			g.on(
				g.select(OrgParent, (o) => g.eq(o.active, true)),
				(o) => [o.orgId]
			)
		),
		g.inclusion(
			"ScopedRuleOriginFk",
			g.disclosed,
			g.on(ScopedRule, (r) => [PolicyScope.field(r.scope, "origin", "originKey")]),
			g.on(OriginParent, (o) => [o.originKey])
		)
	]
)

// Seed writers
export const seedParents = g.updateProgram(
	"seedParents",
	${root},
	g.call,
	g
		.transition(${root})
		.params({
			judgments: g.tuplesOf(Judgment),
			caps: g.tuplesOf(DeclaredCap),
			standings: g.tuplesOf(SittingStanding),
			adjs: g.tuplesOf(ResultAdj),
			refs: g.tuplesOf(ExternalRef),
			parentTagged: g.tuplesOf(ParentTagged)
		})
		.changes((u, p) => [
			u.insert(Judgment, p.judgments),
			u.insert(DeclaredCap, p.caps),
			u.insert(SittingStanding, p.standings),
			u.insert(ResultAdj, p.adjs),
			u.insert(ExternalRef, p.refs),
			u.insert(ParentTagged, p.parentTagged)
		]),
	[],
	[],
	() => []
)

// A reader/writer reading UnsettledExport by studentId (forces UnsettledExport stored & exercises Gap #1)
export const settleUnsettled = g.updateProgram(
	"settleUnsettled",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ studentId: g.int8 })
		.changes((u, p) => [
			u.insert(ExportSettlement, (r) => {
				const { eventId } = r.vars({ u: UnsettledExport }).u
				return r
					.atom(UnsettledExport, { studentId: p.studentId, eventId })
					.project({ studentId: p.studentId, eventId })
			})
		]),
	[],
	[],
	() => []
)

// (1) Table-only parent: ItemGrade referencing Judgment
export const callGrades = g.updateProgram(
	"callGrades",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ grades: g.tuplesOf(ItemGrade) })
		.changes((u, p) => [u.insert(ItemGrade, p.grades)]),
	[],
	[],
	() => []
)
export const loadGrades = g.updateProgram(
	"loadGrades",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ grades: g.tuplesOf(ItemGrade) })
		.changes((u, p) => [u.insert(ItemGrade, p.grades)]),
	[],
	[],
	() => []
)

// (1b) Staged child + staged parent in same g.load: Judgment + ItemGrade
export const callJudgmentsAndGrades = g.updateProgram(
	"callJudgmentsAndGrades",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ judgments: g.tuplesOf(Judgment), grades: g.tuplesOf(ItemGrade) })
		.changes((u, p) => [u.insert(Judgment, p.judgments), u.insert(ItemGrade, p.grades)]),
	[],
	[],
	() => []
)
export const loadJudgmentsAndGrades = g.updateProgram(
	"loadJudgmentsAndGrades",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ judgments: g.tuplesOf(Judgment), grades: g.tuplesOf(ItemGrade) })
		.changes((u, p) => [u.insert(Judgment, p.judgments), u.insert(ItemGrade, p.grades)]),
	[],
	[],
	() => []
)

// (2) Two Sum.fields on same sum column: Criterion referencing DeclaredCap
export const callCriteria = g.updateProgram(
	"callCriteria",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ criteria: g.tuplesOf(Criterion) })
		.changes((u, p) => [u.insert(Criterion, p.criteria)]),
	[],
	[],
	() => []
)
export const loadCriteria = g.updateProgram(
	"loadCriteria",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ criteria: g.tuplesOf(Criterion) })
		.changes((u, p) => [u.insert(Criterion, p.criteria)]),
	[],
	[],
	() => []
)

// (3) Implicit arm-tag guard + stored UnsettledExport: ExportLedger + ExportSettlement
export const callExports = g.updateProgram(
	"callExports",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ events: g.tuplesOf(ExportLedger), settlements: g.tuplesOf(ExportSettlement) })
		.changes((u, p) => [
			u.insert(ExportLedger, p.events),
			u.insert(ExportSettlement, p.settlements)
		]),
	[],
	[],
	() => []
)
export const loadExports = g.updateProgram(
	"loadExports",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ events: g.tuplesOf(ExportLedger), settlements: g.tuplesOf(ExportSettlement) })
		.changes((u, p) => [
			u.insert(ExportLedger, p.events),
			u.insert(ExportSettlement, p.settlements)
		]),
	[],
	[],
	() => []
)

// (4) Sum-field-only inclusion: MirrorItem referencing ExternalRef
export const callMirrorItems = g.updateProgram(
	"callMirrorItems",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ items: g.tuplesOf(MirrorItem) })
		.changes((u, p) => [u.insert(MirrorItem, p.items)]),
	[],
	[],
	() => []
)
export const loadMirrorItems = g.updateProgram(
	"loadMirrorItems",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ items: g.tuplesOf(MirrorItem) })
		.changes((u, p) => [u.insert(MirrorItem, p.items)]),
	[],
	[],
	() => []
)

// (5) Parent-side Sum.field + staged parent/child + g.pred
export const callParentSumAndPred = g.updateProgram(
	"callParentSumAndPred",
	${root},
	g.call,
	g
		.transition(${root})
		.params({
			parents: g.tuplesOf(ParentTagged),
			children: g.tuplesOf(ChildOfParentSum),
			steps: g.tuplesOf(StepLog)
		})
		.changes((u, p) => [
			u.insert(ParentTagged, p.parents),
			u.insert(ChildOfParentSum, p.children),
			u.insert(StepLog, p.steps)
		]),
	[],
	[],
	() => []
)
export const loadParentSumAndPred = g.updateProgram(
	"loadParentSumAndPred",
	${root},
	g.load,
	g
		.transition(${root})
		.params({
			parents: g.tuplesOf(ParentTagged),
			children: g.tuplesOf(ChildOfParentSum),
			steps: g.tuplesOf(StepLog)
		})
		.changes((u, p) => [
			u.insert(ParentTagged, p.parents),
			u.insert(ChildOfParentSum, p.children),
			u.insert(StepLog, p.steps)
		]),
	[],
	[],
	() => []
)

// (6) Keyed student load with cross-group secondary unique (SittingPublicIdKey)
export const callSittings = g.updateProgram(
	"callSittings",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ sittings: g.tuplesOf(Sitting) })
		.changes((u, p) => [u.insert(Sitting, p.sittings)]),
	[],
	[],
	() => []
)
export const loadSittings = g.updateProgram(
	"loadSittings",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ sittings: g.tuplesOf(Sitting) })
		.changes((u, p) => [u.insert(Sitting, p.sittings)]),
	[],
	[],
	() => []
)

// (7) W7 GZ0090 PlanChildrenProbe: parent delete & put with Sum.field-only child inclusions
export const insertOrgParent = g.updateProgram(
	"insertOrgParent",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ orgId: ShortId, label: ShortId, active: g.bool })
		.changes((u, p) => [
			u.insert(OrgParent, (r) => r.project({ orgId: p.orgId, label: p.label, active: p.active }))
		]),
	[],
	[],
	() => []
)
export const updateOrgParent = g.updateProgram(
	"updateOrgParent",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ orgId: ShortId, label: ShortId, active: g.bool })
		.changes((u, p) => [
			u.update(OrgParent, (r) => r.project({ orgId: p.orgId, label: p.label, active: p.active }))
		]),
	[],
	[],
	() => []
)
export const deleteOrgParent = g.updateProgram(
	"deleteOrgParent",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ orgId: ShortId })
		.changes((u, p) => [u.delete(OrgParent, (r) => r.project({ orgId: p.orgId }))]),
	[],
	[],
	() => []
)
export const upsertOriginParent = g.updateProgram(
	"upsertOriginParent",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ originKey: ShortId, label: ShortId })
		.changes((u, p) => [u.put(OriginParent, (r) => r.project({ originKey: p.originKey, label: p.label }))]),
	[],
	[],
	() => []
)
export const deleteOriginParent = g.updateProgram(
	"deleteOriginParent",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ originKey: ShortId })
		.changes((u, p) => [u.delete(OriginParent, (r) => r.project({ originKey: p.originKey }))]),
	[],
	[],
	() => []
)
export const insertScopedRule = g.updateProgram(
	"insertScopedRule",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ rules: g.tuplesOf(ScopedRule) })
		.changes((u, p) => [u.insert(ScopedRule, p.rules)]),
	[],
	[],
	() => []
)

export const loader = g.principal(
	"loader",
	${root},
	[],
	[],
	[
		seedParents,
		settleUnsettled,
		callGrades,
		loadGrades,
		callJudgmentsAndGrades,
		loadJudgmentsAndGrades,
		callCriteria,
		loadCriteria,
		callExports,
		loadExports,
		callMirrorItems,
		loadMirrorItems,
		callParentSumAndPred,
		loadParentSumAndPred,
		callSittings,
		loadSittings,
		insertOrgParent,
		updateOrgParent,
		deleteOrgParent,
		upsertOriginParent,
		deleteOriginParent,
		insertScopedRule
	],
	[],
	[],
	[
		g.policy(Judgment, g.allTuples),
		g.policy(ItemGrade, g.allTuples),
		g.policy(DeclaredCap, g.allTuples),
		g.policy(Criterion, g.allTuples),
		g.policy(SittingStanding, g.allTuples),
		g.policy(ResultAdj, g.allTuples),
		g.policy(ExportLedger, g.allTuples),
		g.policy(ExportSettlement, g.allTuples),
		g.policy(Sitting, g.allTuples),
		g.policy(ExternalRef, g.allTuples),
		g.policy(MirrorItem, g.allTuples),
		g.policy(ParentTagged, g.allTuples),
		g.policy(ChildOfParentSum, g.allTuples),
		g.policy(StepLog, g.allTuples),
		g.policy(OrgParent, g.allTuples),
		g.policy(OriginParent, g.allTuples),
		g.policy(ScopedRule, g.allTuples)
	],
	[],
	[]
)

export const load_sum_inc_app = g.loginRole("load_sum_inc_app", ${root}, [loader], 4, 10_000)
`

const runnerScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/load-sum-inc.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const req = JSON.parse(rawInput)
const who = G.principal(T.load_sum_inc_app.roles.loader, {})
const layer = G.NodeDb.layer({
	login: T.load_sum_inc_app,
	deploymentId: "load-sum-inc",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const mapJudgment = (j) => ({
	studentId: BigInt(j.studentId),
	pos: j.pos,
	attemptSeq: j.attemptSeq,
	outcome: j.failed ? { tag: "failed", detail: j.detail ?? "err" } : { tag: "judged", note: j.note ?? "ok" }
})
const mapGrade = (g) => ({
	studentId: BigInt(g.studentId),
	pos: g.pos,
	state:
		g.kind === "by_parts"
			? { tag: "by_parts", attemptSeq: g.attemptSeq, score: g.score ?? 80 }
			: g.kind === "pending"
				? { tag: "pending" }
				: { tag: "plain", score: g.score ?? 100 }
})
const mapCriterion = (c) => ({
	studentId: BigInt(c.studentId),
	pos: c.pos,
	family: c.family,
	part: c.part,
	capApplied:
		c.capKey !== undefined
			? { tag: "capped", capKey: c.capKey, ceilingLevel: c.ceilingLevel }
			: { tag: "none" }
})
const mapExport = (e) => ({
	studentId: BigInt(e.studentId),
	eventId: BigInt(e.eventId),
	sittingId: BigInt(e.sittingId),
	payload:
		e.kind === "regrade_put"
			? { tag: "regrade_put", adjustmentSeq: e.adjustmentSeq, regradeId: e.regradeId ?? "r1" }
			: e.kind === "delete_put"
				? { tag: "delete_put", standingSeq: e.standingSeq }
				: e.kind === "restore_put"
					? { tag: "restore_put", standingSeq: e.standingSeq }
					: e.kind === "ping"
						? { tag: "ping" }
						: { tag: "final_put", resultId: e.resultId ?? "res1" }
})
const mapMirror = (m) => ({
	studentId: BigInt(m.studentId),
	itemId: BigInt(m.itemId),
	codeSpec: m.code !== undefined ? { tag: "mirror", code: m.code } : { tag: "internal" }
})
const mapParentTagged = (p) => ({
	studentId: BigInt(p.studentId),
	slotId: BigInt(p.slotId),
	codeSpec: p.code !== undefined ? { tag: "mirror", code: p.code } : { tag: "internal" }
})

const mapDoc = (op, d) => {
	if (op === "grades") return { grades: (d.grades ?? []).map(mapGrade) }
	if (op === "judgmentsAndGrades")
		return { judgments: (d.judgments ?? []).map(mapJudgment), grades: (d.grades ?? []).map(mapGrade) }
	if (op === "criteria") return { criteria: (d.criteria ?? []).map(mapCriterion) }
	if (op === "exports")
		return {
			events: (d.events ?? []).map(mapExport),
			settlements: (d.settlements ?? []).map((s) => ({ studentId: BigInt(s.studentId), eventId: BigInt(s.eventId) }))
		}
	if (op === "mirrorItems") return { items: (d.items ?? []).map(mapMirror) }
	if (op === "parentSumAndPred")
		return {
			parents: (d.parents ?? []).map(mapParentTagged),
			children: (d.children ?? []).map((c) => ({ studentId: BigInt(c.studentId), childId: BigInt(c.childId), refCode: c.refCode })),
			steps: (d.steps ?? []).map((s) => ({ studentId: BigInt(s.studentId), stepNo: BigInt(s.stepNo) }))
		}
	if (op === "sittings")
		return {
			sittings: (d.sittings ?? []).map((s) => ({
				studentId: BigInt(s.studentId),
				sittingId: BigInt(s.sittingId),
				publicId: BigInt(s.publicId),
				note: s.note ?? "n"
			}))
		}
	throw new Error("unknown op " + op)
}

const normalizeKey = (k) =>
	Object.fromEntries(
		Object.entries(k)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([name, val]) => [name, typeof val === "bigint" ? Number(val) : val])
	)

const normalizeRefusal = (e) => {
	const keys =
		e.violating?.tag === "Confirmed"
			? e.violating.rows
					.map((row) => normalizeKey(row.key))
					.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
			: []
	return { kind: "Refused", tag: e._tag, constraint: e.constraint ?? null, keys }
}

const runBatch = Effect.gen(function* () {
	if (req.mode === "policyDelete") {
		yield* G.write(T.insertOrgParent, { orgId: "org-used", label: "v1", active: true }, who)
		yield* G.write(T.insertOrgParent, { orgId: "org-free", label: "v1", active: true }, who)
		yield* G.write(T.upsertOriginParent, { originKey: "origin-used", label: "v1" }, who)
		yield* G.write(T.upsertOriginParent, { originKey: "origin-free", label: "v1" }, who)
		yield* G.write(
			T.insertScopedRule,
			{
				rules: [
					{ ruleId: 1n, scope: { tag: "global" } },
					{ ruleId: 2n, scope: { tag: "org", orgId: "org-used" } },
					{ ruleId: 3n, scope: { tag: "origin", originKey: "origin-used" } }
				]
			},
			who
		)
		const putUsedOrigin = yield* Effect.result(G.write(T.upsertOriginParent, { originKey: "origin-used", label: "v2" }, who))
		const updDisableUsedOrg = yield* Effect.result(G.write(T.updateOrgParent, { orgId: "org-used", label: "v2", active: false }, who))
		const updKeepUsedOrg = yield* Effect.result(G.write(T.updateOrgParent, { orgId: "org-used", label: "v3", active: true }, who))
		const delUsedOrg = yield* Effect.result(G.write(T.deleteOrgParent, { orgId: "org-used" }, who))
		const delFreeOrg = yield* Effect.result(G.write(T.deleteOrgParent, { orgId: "org-free" }, who))
		const delUsedOrigin = yield* Effect.result(G.write(T.deleteOriginParent, { originKey: "origin-used" }, who))
		const delFreeOrigin = yield* Effect.result(G.write(T.deleteOriginParent, { originKey: "origin-free" }, who))
		return {
			ok: true,
			putUsedOrigin: putUsedOrigin._tag,
			updDisableUsedOrg: updDisableUsedOrg._tag === "Success" ? { kind: "Applied" } : normalizeRefusal(updDisableUsedOrg.failure),
			updKeepUsedOrg: updKeepUsedOrg._tag,
			delUsedOrg: delUsedOrg._tag === "Success" ? { kind: "Applied" } : normalizeRefusal(delUsedOrg.failure),
			delFreeOrg: delFreeOrg._tag,
			delUsedOrigin: delUsedOrigin._tag === "Success" ? { kind: "Applied" } : normalizeRefusal(delUsedOrigin.failure),
			delFreeOrigin: delFreeOrigin._tag
		}
	}

	if (req.seed) {
		yield* G.write(
			T.seedParents,
			{
				judgments: (req.seed.judgments ?? []).map(mapJudgment),
				caps: (req.seed.caps ?? []).map((c) => ({
					family: c.family,
					capKey: c.capKey,
					targetPart: c.targetPart,
					ceilingLevel: c.ceilingLevel
				})),
				standings: (req.seed.standings ?? []).map((s) => ({
					studentId: BigInt(s.studentId),
					sittingId: BigInt(s.sittingId),
					standingSeq: s.standingSeq,
					standingKind: s.standingKind
				})),
				adjs: (req.seed.adjs ?? []).map((a) => ({
					studentId: BigInt(a.studentId),
					sittingId: BigInt(a.sittingId),
					adjustmentSeq: a.adjustmentSeq,
					score: a.score ?? 90
				})),
				refs: (req.seed.refs ?? []).map((r) => ({ code: r.code })),
				parentTagged: (req.seed.parentTagged ?? []).map(mapParentTagged)
			},
			who
		)
	}

	const callProg = {
		grades: T.callGrades,
		judgmentsAndGrades: T.callJudgmentsAndGrades,
		criteria: T.callCriteria,
		exports: T.callExports,
		mirrorItems: T.callMirrorItems,
		parentSumAndPred: T.callParentSumAndPred,
		sittings: T.callSittings
	}[req.op]
	const loadProg = {
		grades: T.loadGrades,
		judgmentsAndGrades: T.loadJudgmentsAndGrades,
		criteria: T.loadCriteria,
		exports: T.loadExports,
		mirrorItems: T.loadMirrorItems,
		parentSumAndPred: T.loadParentSumAndPred,
		sittings: T.loadSittings
	}[req.op]

	if (req.mode === "call") {
		const verdicts = []
		for (const doc of req.docs) {
			const r = yield* Effect.result(G.write(callProg, mapDoc(req.op, doc), who))
			if (r._tag === "Success") verdicts.push({ kind: "Applied" })
			else verdicts.push(normalizeRefusal(r.failure))
		}
		return { ok: true, verdicts }
	}

	const out = yield* G.load(loadProg, {}, req.docs.map((d) => mapDoc(req.op, d)), who)
	if (out.tag !== "committed") throw new Error("unexpected load outcome tag " + out.tag)
	const verdicts = out.documents.map((d) =>
		d.tag === "Applied" ? { kind: "Applied" } : normalizeRefusal(d.refusal)
	)
	return { ok: true, verdicts }
})

const r = await Effect.runPromise(
	Effect.result(runBatch).pipe(G.Deadline.within("25 seconds"), Effect.provide(layer))
)
if (r._tag === "Success") console.log(JSON.stringify(r.success))
else console.log(JSON.stringify({ ok: false, error: String(r.failure), detail: r.failure }))
`

const runCli = Effect.fn("runCli")(function* (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) {
	const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
	assert.equal(ran.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "\n")}`)
	return ran
})

const dumpTables = Effect.fn("dumpTables")(function* (member: PgMember, database: string) {
	const queries = [
		`SELECT "studentId", pos, "attemptSeq", outcome::text FROM "${root}"."Judgment" ORDER BY "studentId", pos, "attemptSeq"`,
		`SELECT "studentId", pos, state::text FROM "${root}"."ItemGrade" ORDER BY "studentId", pos`,
		`SELECT "studentId", pos, family, part, "capApplied"::text FROM "${root}"."Criterion" ORDER BY "studentId", pos, part`,
		`SELECT "studentId", "eventId", "sittingId", payload::text FROM "${root}"."ExportLedger" ORDER BY "studentId", "eventId"`,
		`SELECT "studentId", "eventId" FROM "${root}"."ExportSettlement" ORDER BY "studentId", "eventId"`,
		`SELECT "studentId", "itemId", "codeSpec"::text FROM "${root}"."MirrorItem" ORDER BY "studentId", "itemId"`,
		`SELECT "studentId", "slotId", "codeSpec"::text FROM "${root}"."ParentTagged" ORDER BY "studentId", "slotId"`,
		`SELECT "studentId", "childId", "refCode" FROM "${root}"."ChildOfParentSum" ORDER BY "studentId", "childId"`,
		`SELECT "studentId", "stepNo" FROM "${root}"."StepLog" ORDER BY "studentId", "stepNo"`,
		`SELECT "studentId", "sittingId", "publicId", note FROM "${root}"."Sitting" ORDER BY "studentId", "sittingId"`
	] as const
	return yield* Effect.forEach(queries, (sql) => rows(member, database, sql))
})

const truncateTables = Effect.fn("truncateTables")(function* (member: PgMember, database: string) {
	yield* rows(
		member,
		database,
		`TRUNCATE "${root}"."Judgment", "${root}"."ItemGrade", "${root}"."DeclaredCap", "${root}"."Criterion", "${root}"."SittingStanding", "${root}"."ResultAdj", "${root}"."ExportLedger", "${root}"."ExportSettlement", "${root}"."Sitting", "${root}"."ExternalRef", "${root}"."MirrorItem", "${root}"."ParentTagged", "${root}"."ChildOfParentSum", "${root}"."StepLog", "${root}"."OrgParent", "${root}"."OriginParent", "${root}"."ScopedRule"`
	)
})

const verifyApplyPlanAdvice = Effect.fn("verifyApplyPlanAdvice")(function* (
	member: PgMember,
	database: string
) {
	const sources = yield* rows(
		member,
		database,
		`SELECT p.prosrc FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'a__%' ORDER BY p.proname`
	)
	const probePairs = Arr.flatMap(sources, (src) => {
		const chunks = Arr.drop(Str.split(src, "SET LOCAL pg_plan_advice.advice = E'"), 1)
		return Arr.flatMap(chunks, (chunk) => {
			const endAdv = Str.indexOf("';\n\t\t")(chunk)
			if (endAdv._tag === "None") {
				return []
			}
			const advRaw = Str.slice(0, endAdv.value)(chunk)
			if (advRaw === "") {
				return []
			}
			const afterAdv = Str.slice(endAdv.value + 5)(chunk)
			const intoIdx = Str.indexOf(" INTO STRICT ")(afterAdv)
			if (intoIdx._tag === "None") {
				return []
			}
			const beforeInto = Str.slice(0, intoIdx.value)(afterAdv)
			const selectAggIdx = Str.indexOf("SELECT l__85 || coalesce(array_agg(")(beforeInto)
			if (selectAggIdx._tag === "None") {
				return []
			}
			const ctePrefix = Str.slice(0, selectAggIdx.value)(beforeInto)
			const afterSelectAgg = Str.slice(selectAggIdx.value)(beforeInto)
			const fromIdx = Str.indexOf(" FROM ")(afterSelectAgg)
			if (fromIdx._tag === "None") {
				return []
			}
			const fromTail = Str.slice(fromIdx.value + 1)(afterSelectAgg)
			return [
				{
					advice: Str.replaceAll("''", "'")(advRaw),
					explainSql: `EXPLAIN (PLAN_ADVICE) ${ctePrefix}SELECT 1 ${fromTail}`
				}
			]
		})
	})
	assert.ok(probePairs.length > 0, "expected at least one advised load law probe")
	for (const pair of probePairs) {
		const planLines = yield* rowsAdvised(member, database, pair.advice, pair.explainSql)
		const planText = Arr.join(planLines, "\n")
		assert.ok(
			!Str.includes("not matched")(planText) &&
				!Str.includes("failed")(planText) &&
				!Str.includes("Seq Scan")(planText),
			`plan advice must match 100% with zero Seq Scan:\nADVICE: ${pair.advice}\nSQL: ${pair.explainSql}\nPLAN:\n${planText}`
		)
	}
})

const TRAILING_SEMI_RE = regex(";$")
const WHOLE_RELATION_LOCK_RE = regex("SELECT -?\\d+::int8")

const verifyParentDeleteSumFieldAdvice = Effect.fn("verifyParentDeleteSumFieldAdvice")(function* (
	member: PgMember,
	database: string
) {
	const sources = yield* rows(
		member,
		database,
		`SELECT p.proname || '|' || coalesce((SELECT string_agg(pg_catalog.format_type(u.arg_oid, NULL), ',') FROM LATERAL pg_catalog.unnest(p.proargtypes::oid[]) WITH ORDINALITY AS u(arg_oid, ord)), '') || '|' || p.prosrc FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND starts_with(p.proname, 'j__') AND p.prosrc LIKE '%ScopedRule%' ORDER BY p.proname`
	)
	const literalFor = (pgType: string): string => {
		if (pgType === "boolean" || pgType === "bool") {
			return "true"
		}
		if (pgType.includes("[]")) {
			return `'{}'::${pgType}`
		}
		return `'a'::${pgType}`
	}
	const probePairs = Arr.flatMap(sources, (row) => {
		const p1 = Str.indexOf("|")(row)
		if (p1._tag === "None") {
			return []
		}
		const rest1 = Str.slice(p1.value + 1)(row)
		const p2 = Str.indexOf("|")(rest1)
		if (p2._tag === "None") {
			return []
		}
		const typesStr = Str.slice(0, p2.value)(rest1)
		const argTypes = typesStr === "" ? [] : Str.split(typesStr, ",")
		const src = Str.slice(p2.value + 1)(rest1)
		const chunks = Arr.drop(Str.split(src, "SET LOCAL pg_plan_advice.advice = E'"), 1)
		return Arr.flatMap(chunks, (chunk) => {
			const endAdv = Str.indexOf("';")(chunk)
			if (endAdv._tag === "None") {
				return []
			}
			const advRaw = Str.slice(0, endAdv.value)(chunk)
			if (advRaw === "" || !Str.includes("INDEX_SCAN(")(advRaw)) {
				return []
			}
			const afterAdv = Str.slice(endAdv.value + 2)(chunk)
			const lines = Str.split(afterAdv, "\n")
			const selLine = Arr.findFirst(
				lines,
				(l) => Str.includes(" INTO ")(l) && Str.includes(`"${root}"."ScopedRule"`)(l)
			)
			if (selLine._tag === "None") {
				return []
			}
			const sql = Str.replace(" INTO __keys ", " ")(Str.replace(" INTO STRICT __keys ", " ")(Str.trim(selLine.value)))
			const boundSql = Arr.reduce(
				Arr.map(argTypes, (t, idx) => [idx + 1, t] as const),
				sql,
				(acc, [i, t]) => Str.replaceAll(`$${String(i)}`, literalFor(t))(acc)
			)
			return [
				{
					advice: Str.replaceAll("''", "'")(advRaw),
					explainSql: `EXPLAIN (PLAN_ADVICE) ${Str.replace(TRAILING_SEMI_RE, "")(boundSql)}`
				}
			]
		})
	})
	assert.ok(
		probePairs.length >= 3,
		`expected at least 3 advised ScopedRule locking probes (deleteOrg, updateOrg, deleteOrigin), got ${String(probePairs.length)}`
	)
	for (const pair of probePairs) {
		const planLines = yield* rowsAdvised(member, database, pair.advice, pair.explainSql)
		const planText = Arr.join(planLines, "\n")
		assert.ok(
			Str.includes("/* matched */")(planText) &&
				!Str.includes("/* not matched */")(planText) &&
				!Str.includes("/* failed */")(planText) &&
				!Str.includes("/* conflicting */")(planText) &&
				!Str.includes("Seq Scan")(planText),
			`ScopedRule delete/update/put probe plan advice must match 100% with zero Seq Scan:\nADVICE: ${pair.advice}\nSQL: ${pair.explainSql}\nPLAN:\n${planText}`
		)
	}
})

const verifyKeyedLoadLocks = Effect.fn("verifyKeyedLoadLocks")(function* (
	member: PgMember,
	database: string
) {
	const sources = yield* rows(
		member,
		database,
		`SELECT p.proname || E'\\n' || p.prosrc FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND starts_with(p.proname, 'a__') ORDER BY p.proname`
	)
	assert.equal(sources.length, 7, `expected 7 g.load apply functions, got ${String(sources.length)}`)
	for (const src of sources) {
		assert.ok(!Str.includes("LOCK TABLE")(src), `g.load apply must never emit LOCK TABLE:\n${src}`)
		const loopStart = Str.indexOf("FOR __lock IN ")(src)
		const loopEnd = Str.indexOf(" LOOP\n")(src)
		if (loopStart._tag === "Some" && loopEnd._tag === "Some") {
			const loopSql = Str.slice(loopStart.value, loopEnd.value)(src)
			assert.ok(
				!Str.includes("::int8 AS __id")(loopSql) && !WHOLE_RELATION_LOCK_RE.test(loopSql),
				`g.load must take keyed locks per student/key, never whole-relation constant int8 locks:\n${loopSql}`
			)
		}
	}
})

const adviceModes = ["on", "off"] as const
type AdviceMode = (typeof adviceModes)[number]
const adviceBox = finite<AdviceMode>((source) => source.draw(element(adviceModes)))

export const loadSumFieldInclusionAndKeyedLocksOnPg19 = property.exhaust(adviceBox, {
	needs: {
		db: Database.fresh(empty),
		checkout: Checkout.dir
	},
	situations: [...adviceModes] satisfies ReadonlyArray<Reached<AdviceMode>>,
	check:
		({ db, checkout }, c: Case<AdviceMode>) =>
		(advice) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(advice)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-load-sum-inc-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)

					if (advice === "on") {
						yield* rows(
							member,
							database,
							`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
						)
					}

					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(advice))
					yield* fs.writeFileString(`${dir}/load-sum-inc.schema.ts`, schemaText())

					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "new", "grizzle.config.ts", "init"],
						member,
						database
					)
					yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "grizzle.config.ts", "--lock-wait", "5"],
						member,
						database
					)

					if (advice === "on") {
						yield* verifyApplyPlanAdvice(member, database)
						yield* verifyParentDeleteSumFieldAdvice(member, database)
					}
					yield* verifyKeyedLoadLocks(member, database)

					const script = runnerScript(checkoutRoot, dir)
					const runOn = (payload: Readonly<Record<string, unknown>>) =>
						Effect.map(
							node(dir, script, [JSON.stringify(payload)], member, database, asSuperuser),
							(ran) => {
								assert.equal(
									ran.status,
									0,
									`runner exited ${String(ran.status)}: ${Arr.join(ran.lines, "\n")}`
								)
								const jsonLine = Arr.findLast(ran.lines, (l) => Str.startsWith('{"ok":')(l)).pipe(
									(o) => (o._tag === "Some" ? o.value : Arr.join(ran.lines, "\n"))
								)
								assert.ok(
									Str.includes('"ok":true')(jsonLine),
									`runner returned failure: ${Arr.join(ran.lines, "\n")}`
								)
								return jsonLine
							}
						)

					const checkParity = (label: string, payload: Readonly<Record<string, unknown>>) =>
						Effect.gen(function* () {
							yield* truncateTables(member, database)
							const callOut = yield* runOn({ ...payload, mode: "call" })
							const callTables = yield* dumpTables(member, database)

							yield* truncateTables(member, database)
							const loadOut = yield* runOn({ ...payload, mode: "load" })
							const loadTables = yield* dumpTables(member, database)

							assert.equal(loadOut, callOut, `${label} verdicts parity (${advice})`)
							assert.deepEqual(loadTables, callTables, `${label} final tables parity (${advice})`)
						})

					yield* checkParity("grades-table-parent", {
						op: "grades",
						seed: {
							judgments: [
								{ studentId: 1, pos: 0, attemptSeq: 1, failed: false },
								{ studentId: 1, pos: 1, attemptSeq: 1, failed: true }
							]
						},
						docs: [
							{ grades: [{ studentId: 1, pos: 0, kind: "by_parts", attemptSeq: 1 }] },
							{ grades: [{ studentId: 1, pos: 1, kind: "by_parts", attemptSeq: 1 }] },
							{ grades: [{ studentId: 1, pos: 2, kind: "by_parts", attemptSeq: 9 }] },
							{ grades: [{ studentId: 1, pos: 3, kind: "plain" }] },
							{ grades: [{ studentId: 1, pos: 4, kind: "pending" }] }
						]
					})

					yield* checkParity("judgments-and-grades-staged", {
						op: "judgmentsAndGrades",
						docs: [
							{
								judgments: [{ studentId: 2, pos: 0, attemptSeq: 0, failed: false }],
								grades: [{ studentId: 2, pos: 0, kind: "by_parts", attemptSeq: 0 }]
							},
							{
								judgments: [{ studentId: 2, pos: 1, attemptSeq: 0, failed: false }]
							},
							{
								grades: [{ studentId: 2, pos: 1, kind: "by_parts", attemptSeq: 0 }]
							},
							{
								judgments: [{ studentId: 2, pos: 2, attemptSeq: 0, failed: true }],
								grades: [{ studentId: 2, pos: 2, kind: "by_parts", attemptSeq: 0 }]
							}
						]
					})

					yield* checkParity("criteria-two-sum-fields", {
						op: "criteria",
						seed: {
							caps: [{ family: "essay-g4", capKey: "off_topic", targetPart: "ideas", ceilingLevel: 1 }]
						},
						docs: [
							{ criteria: [{ studentId: 3, pos: 0, family: "essay-g4", part: "ideas", capKey: "off_topic", ceilingLevel: 1 }] },
							{ criteria: [{ studentId: 3, pos: 1, family: "essay-g4", part: "ideas", capKey: "off_topic", ceilingLevel: 2 }] },
							{ criteria: [{ studentId: 3, pos: 2, family: "essay-g4", part: "ideas" }] }
						]
					})

					yield* checkParity("exports-implicit-arm-guards", {
						op: "exports",
						seed: {
							standings: [
								{ studentId: 4, sittingId: 100, standingSeq: 1, standingKind: "invalidate" },
								{ studentId: 4, sittingId: 100, standingSeq: 2, standingKind: "reinstate" }
							],
							adjs: [{ studentId: 4, sittingId: 100, adjustmentSeq: 0 }]
						},
						docs: [
							{ events: [{ studentId: 4, eventId: 1, sittingId: 100, kind: "final_put" }] },
							{ events: [{ studentId: 4, eventId: 2, sittingId: 100, kind: "ping" }] },
							{ events: [{ studentId: 4, eventId: 3, sittingId: 100, kind: "regrade_put", adjustmentSeq: 0 }] },
							{ events: [{ studentId: 4, eventId: 4, sittingId: 100, kind: "regrade_put", adjustmentSeq: 1 }] },
							{ events: [{ studentId: 4, eventId: 5, sittingId: 100, kind: "delete_put", standingSeq: 1 }] },
							{ events: [{ studentId: 4, eventId: 6, sittingId: 100, kind: "delete_put", standingSeq: 2 }] },
							{ events: [{ studentId: 4, eventId: 7, sittingId: 100, kind: "restore_put", standingSeq: 2 }] },
							{ events: [{ studentId: 4, eventId: 8, sittingId: 100, kind: "restore_put", standingSeq: 1 }] }
						]
					})

					yield* checkParity("mirror-sum-only-inclusion", {
						op: "mirrorItems",
						seed: { refs: [{ code: "ext-1" }] },
						docs: [
							{ items: [{ studentId: 5, itemId: 1, code: "ext-1" }] },
							{ items: [{ studentId: 5, itemId: 2, code: "missing" }] },
							{ items: [{ studentId: 5, itemId: 3 }] }
						]
					})

					yield* checkParity("parent-sum-and-pred", {
						op: "parentSumAndPred",
						seed: {
							parentTagged: [{ studentId: 6, slotId: 1, code: "p-code" }]
						},
						docs: [
							{
								children: [{ studentId: 6, childId: 1, refCode: "p-code" }],
								steps: [{ studentId: 6, stepNo: 0 }, { studentId: 6, stepNo: 1 }]
							},
							{
								parents: [{ studentId: 6, slotId: 2, code: "staged-code" }],
								children: [{ studentId: 6, childId: 2, refCode: "staged-code" }],
								steps: [{ studentId: 6, stepNo: 2 }]
							},
							{
								children: [{ studentId: 6, childId: 3, refCode: "no-such-code" }]
							},
							{
								steps: [{ studentId: 6, stepNo: 5 }]
							}
						]
					})

					yield* checkParity("sittings-keyed-secondary-unique", {
						op: "sittings",
						docs: [
							{ sittings: [{ studentId: 10, sittingId: 1, publicId: 9001 }] },
							{ sittings: [{ studentId: 11, sittingId: 1, publicId: 9002 }] },
							{ sittings: [{ studentId: 12, sittingId: 1, publicId: 9001 }] }
						]
					})

					yield* truncateTables(member, database)
					const scopedIndexes = yield* rows(
						member,
						database,
						`SELECT indexdef FROM pg_catalog.pg_indexes WHERE schemaname = '${root}' AND tablename = 'ScopedRule' AND indexdef LIKE '%WHERE%' ORDER BY indexname`
					)
					assert.equal(
						scopedIndexes.length,
						2,
						`expected 2 partial Sum.field expression indexes on ScopedRule, got:\n${Arr.join(scopedIndexes, "\n")}`
					)
					const policyOut = yield* runOn({ mode: "policyDelete" })
					assert.ok(
						Str.includes('"putUsedOrigin":"Success"')(policyOut) &&
							Str.includes('"updKeepUsedOrg":"Success"')(policyOut) &&
							Str.includes(`"updDisableUsedOrg":{"kind":"Refused","tag":"Refused","constraint":"constraint ${root}.ScopedRuleOrgFk","keys":[{"ruleId":2}]}`)(policyOut) &&
							Str.includes(`"delUsedOrg":{"kind":"Refused","tag":"Refused","constraint":"constraint ${root}.ScopedRuleOrgFk","keys":[{"ruleId":2}]}`)(policyOut) &&
							Str.includes('"delFreeOrg":"Success"')(policyOut) &&
							Str.includes(`"delUsedOrigin":{"kind":"Refused","tag":"Refused","constraint":"constraint ${root}.ScopedRuleOriginFk","keys":[{"ruleId":3}]}`)(policyOut) &&
							Str.includes('"delFreeOrigin":"Success"')(policyOut),
						`unexpected policyDelete result (${advice}): ${policyOut}`
					)
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "the equivalent g.call update program applied one document at a time in document order on PG 19"
	},
	box: "(advice: on/off PG19 g.load Sum.field inclusion parity and keyed per-student locks)",
	kept: [],
	kills: []
})
