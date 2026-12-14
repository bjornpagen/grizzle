/**
 * The consumer of the analytics end-to-end case: the analytics installation's join 1a, written from
 * ~/.cache/qti-service/analytics-now/HEADINGS-1A.md (sha256 662fdf67…182e46), CONTRACT OWNER RULINGS R1–R9.
 *
 * Every read takes `child` (the real consumer is the per-learner LearnerRollup) and reads metis's exports, each one
 * plain SELECT as analytics_rollup:
 *   issuedItems, headClasses        R3's completeness: every issued item has exactly one head class (issued = Σ classes)
 *   credited                        the credited attempts, which R4's outcomes partition exactly:
 *   objectivesStated                  a recorded revision stating objectives: one row per learningObjectiveSet objective,
 *   standardsStated                   one per alignment standard (its guid), each with the revision's unresolved count
 *   statedNone                        objectives 0, unresolved 0: the source states none
 *   statedUnresolved                  objectives 0, unresolved > 0: stated but unresolved, never "none"
 *   provenanceMissing                 no recorded revision (a package founded before M1): counted, never dropped
 *   standardCodes                   a stated standard's code, where it states one (R8's split form)
 * "Unreadable" is never a row: a principal the exports are not released to is refused at compile, and at run time the
 * database refuses it (42501), which the runtime answers as Unreadable.
 *
 * NOT ON NEXT: `Analytics.import(installation, export, { name, heading })` (C-DESC v4) and reading an import through
 * q.atom / q.atomOn / q.antijoin. A heading restates metis's recorded interface; the checker holds it equal
 * (HeadingMismatch) and types the import from the recorded interface alone. Its types are metis's own domains.
 */
import * as g from "@bjornpagen/grizzle-schema"
import type * as M from "e2e-metis/metis.schema.ts"

export const Analytics = g.schema("Analytics")

declare const T: {
	LearnerId: typeof M.LearnerId
	SittingKey: typeof M.SittingKey
	ItemPath: typeof M.ItemPath
	QtiIdentifier: typeof M.QtiIdentifier
	QtiFloat: typeof M.QtiFloat
	AttemptClass: typeof M.AttemptClass
	SourceSystem: typeof M.SourceSystem
	ObjectiveShape: typeof M.ObjectiveShape
	ObjectiveSource: typeof M.ObjectiveSource
	ObjectiveText: typeof M.ObjectiveText
	CaseGuid: typeof M.CaseGuid
	StandardCode: typeof M.StandardCode
}

const member = { child: T.LearnerId, stage: T.SittingKey, package: g.sha256, path: T.ItemPath }
const itemKey = { package: g.sha256, path: T.ItemPath, place: g.natural }

export const Issued = Analytics.import("metis", "IssuedItem", {
	name: "Issued",
	heading: { ...member, place: g.natural }
})
export const Head = Analytics.import("metis", "HeadAttempt", {
	name: "Head",
	heading: { ...member, class: T.AttemptClass.one }
})
export const Credited = Analytics.import("metis", "CreditedAttempt", {
	name: "Credited",
	heading: {
		...member,
		at: g.timestamp,
		earned: T.QtiFloat,
		maximum: T.QtiFloat,
		gradedAt: g.timestamp
	}
})
export const Provenance = Analytics.import("metis", "ItemProvenance", {
	name: "Provenance",
	heading: {
		package: g.sha256,
		path: T.ItemPath,
		system: T.SourceSystem.one,
		identifier: T.QtiIdentifier,
		version: g.natural,
		revision: g.natural
	}
})
export const Stated = Analytics.import("metis", "ObjectivesStated", {
	name: "Stated",
	heading: { package: g.sha256, path: T.ItemPath, objectives: g.natural, unresolved: g.natural }
})
export const Objective = Analytics.import("metis", "ItemObjective", {
	name: "Objective",
	heading: { ...itemKey, shape: T.ObjectiveShape.one, source: T.ObjectiveSource }
})
export const Id = Analytics.import("metis", "ObjectiveId", {
	name: "Id",
	heading: { ...itemKey, id: T.ObjectiveText }
})
export const Standard = Analytics.import("metis", "ObjectiveStandard", {
	name: "Standard",
	heading: { ...itemKey, guid: T.CaseGuid }
})
export const Code = Analytics.import("metis", "ObjectiveStandardCode", {
	name: "Code",
	heading: { ...itemKey, code: T.StandardCode }
})
/** Each issued item of the child's sittings. */
export const issuedItems = Analytics.query("issuedItems", (q) => {
	const child = q.param("child", T.LearnerId)
	const i = q.atomOn(Issued, (f) => f.on("child", child))
	return { child: i.child, stage: i.stage, package: i.package, path: i.path, place: i.place }
})

/** Each issued item's head class (R1): exactly one per issued item. */
export const headClasses = Analytics.query("headClasses", (q) => {
	const child = q.param("child", T.LearnerId)
	const h = q.atomOn(Head, (f) => f.on("child", child))
	return { child: h.child, stage: h.stage, package: h.package, path: h.path, class: h.class }
})

/** Each credited attempt of the child's issued items. */
export const credited = Analytics.query("credited", (q) => {
	const child = q.param("child", T.LearnerId)
	const c = q.atomOn(Credited, (f) => f.on("child", child))
	return { child: c.child, stage: c.stage, package: c.package, path: c.path, at: c.at }
})

/** Each learningObjectiveSet objective of a credited attempt's recorded revision, with its unresolved count. */
export const objectivesStated = Analytics.query("objectivesStated", (q) => {
	const child = q.param("child", T.LearnerId)
	const c = q.atomOn(Credited, (f) => f.on("child", child))
	const i = q.atomOn(Issued, (f) =>
		f.on("child", c.child).on("stage", c.stage).on("package", c.package).on("path", c.path)
	)
	const p = q.atomOn(Provenance, (f) => f.on("package", c.package).on("path", c.path))
	const s = q.atomOn(Stated, (f) => f.on("package", c.package).on("path", c.path))
	const o = q.atomOn(Objective, (f) => f.on("package", c.package).on("path", c.path))
	const d = q.atomOn(Id, (f) => f.on("package", o.package).on("path", o.path).on("place", o.place))
	return {
		child: c.child,
		stage: c.stage,
		place: i.place,
		package: c.package,
		path: c.path,
		at: c.at,
		gradedAt: c.gradedAt,
		earned: c.earned,
		maximum: c.maximum,
		identifier: p.identifier,
		version: p.version,
		revision: p.revision,
		unresolved: s.unresolved,
		objectivePlace: o.place,
		source: o.source,
		id: d.id
	}
})

/** Each alignment standard of a credited attempt's recorded revision, by its guid, with the unresolved count. */
export const standardsStated = Analytics.query("standardsStated", (q) => {
	const child = q.param("child", T.LearnerId)
	const c = q.atomOn(Credited, (f) => f.on("child", child))
	const i = q.atomOn(Issued, (f) =>
		f.on("child", c.child).on("stage", c.stage).on("package", c.package).on("path", c.path)
	)
	const p = q.atomOn(Provenance, (f) => f.on("package", c.package).on("path", c.path))
	const s = q.atomOn(Stated, (f) => f.on("package", c.package).on("path", c.path))
	const o = q.atomOn(Objective, (f) => f.on("package", c.package).on("path", c.path))
	const st = q.atomOn(Standard, (f) =>
		f.on("package", o.package).on("path", o.path).on("place", o.place)
	)
	return {
		child: c.child,
		stage: c.stage,
		place: i.place,
		package: c.package,
		path: c.path,
		at: c.at,
		gradedAt: c.gradedAt,
		earned: c.earned,
		maximum: c.maximum,
		identifier: p.identifier,
		version: p.version,
		revision: p.revision,
		unresolved: s.unresolved,
		objectivePlace: o.place,
		source: o.source,
		guid: st.guid
	}
})

/** A stated standard's code, where it states one. */
export const standardCodes = Analytics.query("standardCodes", (q) => {
	const child = q.param("child", T.LearnerId)
	const c = q.atomOn(Credited, (f) => f.on("child", child))
	const k = q.atomOn(Code, (f) => f.on("package", c.package).on("path", c.path))
	return {
		child: c.child,
		stage: c.stage,
		package: c.package,
		path: c.path,
		at: c.at,
		objectivePlace: k.place,
		code: k.code
	}
})

/** Credited attempts whose recorded revision states no objective and nothing unresolvable (0/0). */
export const statedNone = Analytics.query("statedNone", (q) => {
	const child = q.param("child", T.LearnerId)
	const c = q.atomOn(Credited, (f) => f.on("child", child))
	const i = q.atomOn(Issued, (f) =>
		f.on("child", c.child).on("stage", c.stage).on("package", c.package).on("path", c.path)
	)
	const p = q.atomOn(Provenance, (f) => f.on("package", c.package).on("path", c.path))
	const s = q.atomOn(Stated, (f) => f.on("package", c.package).on("path", c.path))
	q.select(g.and(g.eq(s.objectives, g.integer(0n)), g.eq(s.unresolved, g.integer(0n))))
	return {
		child: c.child,
		stage: c.stage,
		place: i.place,
		package: c.package,
		path: c.path,
		at: c.at,
		identifier: p.identifier,
		version: p.version,
		revision: p.revision
	}
})

/** Credited attempts whose recorded revision states only unresolvable objectives (0, > 0). */
export const statedUnresolved = Analytics.query("statedUnresolved", (q) => {
	const child = q.param("child", T.LearnerId)
	const c = q.atomOn(Credited, (f) => f.on("child", child))
	const i = q.atomOn(Issued, (f) =>
		f.on("child", c.child).on("stage", c.stage).on("package", c.package).on("path", c.path)
	)
	const p = q.atomOn(Provenance, (f) => f.on("package", c.package).on("path", c.path))
	const s = q.atomOn(Stated, (f) => f.on("package", c.package).on("path", c.path))
	q.select(g.and(g.eq(s.objectives, g.integer(0n)), g.gt(s.unresolved, g.integer(0n))))
	return {
		child: c.child,
		stage: c.stage,
		place: i.place,
		package: c.package,
		path: c.path,
		at: c.at,
		identifier: p.identifier,
		version: p.version,
		revision: p.revision,
		unresolved: s.unresolved
	}
})

/** Credited attempts with no recorded source revision: provenance missing, counted. */
export const provenanceMissing = Analytics.query("provenanceMissing", (q) => {
	const child = q.param("child", T.LearnerId)
	const c = q.atomOn(Credited, (f) => f.on("child", child))
	const i = q.atomOn(Issued, (f) =>
		f.on("child", c.child).on("stage", c.stage).on("package", c.package).on("path", c.path)
	)
	q.select(q.antijoin(Provenance, (f) => f.on("package", c.package).on("path", c.path)))
	return {
		child: c.child,
		stage: c.stage,
		place: i.place,
		package: c.package,
		path: c.path,
		at: c.at
	}
})

/** The only principal the exports are released to, and its login. */
export const Rollup = Analytics.principal(
	"Rollup",
	[],
	[
		issuedItems,
		headClasses,
		credited,
		objectivesStated,
		standardsStated,
		standardCodes,
		statedNone,
		statedUnresolved,
		provenanceMissing
	],
	[],
	[],
	[]
)
export const AnalyticsRollup = Analytics.loginRole("analytics_rollup", [Rollup], 1, 1_000)

/** A principal of analytics that reads nothing: R1's run-time 42501 check runs a raw SELECT as its role. */
export const Titles = Analytics.principal("Titles", [], [], [], [], [])
export const TitlesLogin = Analytics.loginRole("titles", [Titles], 1, 1_000)
// Refused cases live in their own modules: analytics-denied, analytics-wrongowner, analytics-write.
