/**
 * The exporter of the analytics end-to-end case: the slice of the metis installation that CONTRACT-1's join 1a reads,
 * written from ~/.cache/qti-service/analytics-now/HEADINGS-1A.md (sha256 662fdf67…182e46), its CONTRACT OWNER RULINGS
 * R1–R9 governing, and nothing else. Each relation names the file::symbol it stands for.
 *
 * Ledger (qti-pie packages/ledger, FIXED): MemberPlace, AttemptGraded, AttemptCredit, and the stored HeadAttempt (total
 * over the issued items, its class the closed enumeration AttemptClass: R1, R7(3)); HeadAttemptAt stays a ledger relation no
 * 1a query reads (R9), so this slice holds none. Pantry (M1,
 * members of the founded Package, written at founding): ItemSourceRevision, ObjectivesStated, ItemObjective with its arms
 * ObjectiveId and ObjectiveStandard (its CaseGuid), ObjectiveStandardCode ⊆ ObjectiveStandard (R8's split form), ItemObjectiveUnresolved.
 *
 * Exports (R3, R9 and the pantry's), released to analytics's principal Rollup alone, interface generation 1: IssuedItem,
 * HeadAttempt, CreditedAttempt, ItemProvenance, ObjectivesStated, ItemObjective, ObjectiveId, ObjectiveStandard,
 * ObjectiveStandardCode, ItemObjectiveUnresolved. The domains and enumerations analytics imports (R9): AttemptClass,
 * ObjectiveShape, CaseGuid, StandardCode, ObjectiveReason.
 * Naming, asked of QTI-service: R9 names the code's domain StandardCode, which R8 also gives the split relation; the
 * relation is ObjectiveStandardCode here, so one name means one thing. Not exported (R3): UnscoredAttempt, PendingAttempt,
 * ScorelessAttempt; AttemptCredit's stored kind (R7(2)).
 *
 * Still OPEN in HEADINGS-1A, held open here: R6/O3, the enumerations' members and text bounds come from the census and the alias
 * table; this slice states 256-byte texts and the draft reason list. R8: whether StandardCode merges into
 * ObjectiveStandard; the split form here is right either way.
 * R5: this world LOADS gradedAt and the stored head facts through `load`; production stamps gradedAt by the database
 * clock on the grading write, and qti-pie derives the head (a property test of the ledger pins both, not this one).
 *
 * NOT ON NEXT: `Metis.export(relation, { name, roles })` (C-DESC v4).
 */
import * as g from "@bjornpagen/grizzle-schema"

export const Metis = g.schema("Metis")

// Domains (HEADINGS-1A's preamble): ledger keys.ts learnerIdBytes 69; pantry limits.ts entryPathBytes 790 and
// identifierBytes 503; objective texts 256 bytes (R6, open).
export const LearnerId = Metis.refinement("LearnerId", g.str.bytes(69))
export const SittingKey = Metis.checkedRefinement("SittingKey", g.int8, (k) =>
	g.ge(k, g.integer(0n))
)
export const ItemPath = Metis.refinement("ItemPath", g.str.bytes(790))
export const QtiIdentifier = Metis.refinement("QtiIdentifier", g.str.bytes(503))
export const QtiFloat = Metis.refinement("QtiFloat", g.float8)
export const CreditKind = Metis.orderedEnumeration("CreditKind", ["none", "partial", "full"])
export const AttemptClass = Metis.unorderedEnumeration("AttemptClass", [
	"credited",
	"unscored",
	"pending",
	"scoreless",
	"notAttempted"
])
export const SourceSystem = Metis.unorderedEnumeration("SourceSystem", ["timeback-qti"])
export const ObjectiveShape = Metis.unorderedEnumeration("ObjectiveShape", [
	"learningObjectiveSet",
	"alignmentStandard"
])
export const ObjectiveReason = Metis.unorderedEnumeration("ObjectiveReason", [
	"standard-code-no-source",
	"skill-code-no-source",
	"los-no-source",
	"los-ids-not-strings",
	"los-not-array",
	"los-element-not-object",
	"alignment-no-curriculum",
	"alignment-not-object",
	"undeclared-source"
])
export const ObjectiveSource = Metis.refinement("ObjectiveSource", g.str.bytes(256))
export const ObjectiveText = Metis.refinement("ObjectiveText", g.str.bytes(256))
export const CaseGuid = Metis.refinement("CaseGuid", g.uuid)
export const StandardCode = Metis.refinement("StandardCode", g.str.bytes(256))

const member = { child: LearnerId, stage: SittingKey, package: g.sha256, path: ItemPath }
const memberKey = ["child", "stage", "package", "path"] as const
const attemptKey = ["child", "stage", "package", "path", "at"] as const
const itemKey = { package: g.sha256, path: ItemPath, place: g.natural }

// ------------------------------------------------------------------------------------------------ ledger (FIXED)
/** ledger/src/sittings.ts::MemberPlace: each issued item of a sitting, at its 1-based place. */
export const MemberPlace = Metis.relation("MemberPlace", { ...member, place: g.natural }, memberKey)
/** ledger/src/ledger.ts::AttemptGraded: (attempt) -> gradedAt, gradedAt >= at. */
export const AttemptGraded = Metis.relation(
	"AttemptGraded",
	{ ...member, at: g.timestamp, gradedAt: g.timestamp },
	attemptKey
)
/** ledger/src/ledger.ts::AttemptCredit: a graded attempt's credit (its stored kind is not exported). */
export const AttemptCredit = Metis.relation(
	"AttemptCredit",
	{ ...member, at: g.timestamp, earned: QtiFloat, kind: CreditKind.one, maximum: QtiFloat },
	attemptKey
)
/** The ledger's stored HeadAttempt: each issued item's latest attempt's class (R1), total over MemberPlace. */
export const HeadAttempt = Metis.relation(
	"HeadAttempt",
	{ ...member, class: AttemptClass.one },
	memberKey
)

export const creditOfGrade = Metis.inclusion(
	"Credit of a grade",
	"disclosed",
	g.cols(AttemptCredit, ...attemptKey),
	g.cols(AttemptGraded, ...attemptKey)
)
export const headOfMember = Metis.inclusion(
	"Head of an issued item",
	"disclosed",
	g.cols(HeadAttempt, ...memberKey),
	g.cols(MemberPlace, ...memberKey)
)
export const memberHasHead = Metis.inclusion(
	"Issued item has its head",
	"disclosed",
	g.cols(MemberPlace, ...memberKey),
	g.cols(HeadAttempt, ...memberKey)
)

// ----------------------------------------------------------------------------------------- pantry (M1-BUILDING)
/** A founded package, immutable once founded; its name is the SHA-256 of its canonical bytes, each sourced item's entry included. */
export const Package = Metis.relation("Package", { package: g.sha256, digest: g.sha256 }, [
	"package"
])
export const ItemSourceRevision = Metis.relation(
	"ItemSourceRevision",
	{
		package: g.sha256,
		path: ItemPath,
		system: SourceSystem.one,
		identifier: QtiIdentifier,
		version: g.natural,
		revision: g.natural
	},
	["package", "path"]
)
/** Counts: `objectives` = ItemObjective rows, `unresolved` = ItemObjectiveUnresolved rows; 0/0 = the source states none. */
export const ObjectivesStated = Metis.relation(
	"ObjectivesStated",
	{ package: g.sha256, path: ItemPath, objectives: g.natural, unresolved: g.natural },
	["package", "path"]
)
/** Each objective's header, place 0-based and gapless in metadata order; one arm per shape below. */
export const ItemObjective = Metis.relation(
	"ItemObjective",
	{ ...itemKey, shape: ObjectiveShape.one, source: ObjectiveSource },
	["package", "path", "place"]
)
/** The learningObjectiveSet arm: one learningObjectiveIds string as stated. */
export const ObjectiveId = Metis.relation("ObjectiveId", { ...itemKey, id: ObjectiveText }, [
	"package",
	"path",
	"place"
])
/** The alignmentStandard arm: the standard's CASE GUID, its identity. */
export const ObjectiveStandard = Metis.relation(
	"ObjectiveStandard",
	{ ...itemKey, guid: CaseGuid },
	["package", "path", "place"]
)
/** The standard's stated code (R8's split form): a standard of no code has no row, never a null. */
export const ObjectiveStandardCode = Metis.relation(
	"ObjectiveStandardCode",
	{ ...itemKey, code: StandardCode },
	["package", "path", "place"]
)
export const ItemObjectiveUnresolved = Metis.relation(
	"ItemObjectiveUnresolved",
	{ ...itemKey, reason: ObjectiveReason.one },
	["package", "path", "place"]
)

const itemCols = ["package", "path"] as const
const placeCols = ["package", "path", "place"] as const
export const revisionOfPackage = Metis.inclusion(
	"Revision of a founded package",
	"disclosed",
	g.cols(ItemSourceRevision, "package"),
	g.cols(Package, "package")
)
export const statedOfRevision = Metis.inclusion(
	"Stated of a recorded revision",
	"disclosed",
	g.cols(ObjectivesStated, ...itemCols),
	g.cols(ItemSourceRevision, ...itemCols)
)
export const revisionStates = Metis.inclusion(
	"Recorded revision states its counts",
	"disclosed",
	g.cols(ItemSourceRevision, ...itemCols),
	g.cols(ObjectivesStated, ...itemCols)
)
export const objectiveOfStated = Metis.inclusion(
	"Objective of a stated count",
	"disclosed",
	g.cols(ItemObjective, ...itemCols),
	g.cols(ObjectivesStated, ...itemCols)
)
export const unresolvedOfStated = Metis.inclusion(
	"Unresolved of a stated count",
	"disclosed",
	g.cols(ItemObjectiveUnresolved, ...itemCols),
	g.cols(ObjectivesStated, ...itemCols)
)
export const idOfHeader = Metis.inclusion(
	"Objective id of a header",
	"disclosed",
	g.cols(ObjectiveId, ...placeCols),
	g.cols(ItemObjective, ...placeCols)
)
export const standardOfHeader = Metis.inclusion(
	"Standard of a header",
	"disclosed",
	g.cols(ObjectiveStandard, ...placeCols),
	g.cols(ItemObjective, ...placeCols)
)
export const codeOfStandard = Metis.inclusion(
	"Code of a standard",
	"disclosed",
	g.cols(ObjectiveStandardCode, ...placeCols),
	g.cols(ObjectiveStandard, ...placeCols)
)

// --------------------------------------------------------------------------------- the owner queries (exports)
/** Each item a sitting issued, at its place. The issued revision is (package, path): recorded, never inferred. */
export const IssuedItem = Metis.derived(
	"IssuedItem",
	{ ...member, place: g.natural },
	memberKey,
	(d) => {
		const m = d.atom(MemberPlace)
		return { child: m.child, stage: m.stage, package: m.package, path: m.path, place: m.place }
	}
)
/** AttemptCredit joined with AttemptGraded on the attempt key: (attempt) -> earned, maximum, gradedAt (R7(2)). */
export const CreditedAttempt = Metis.derived(
	"CreditedAttempt",
	{ ...member, at: g.timestamp, earned: QtiFloat, maximum: QtiFloat, gradedAt: g.timestamp },
	attemptKey,
	(d) => {
		const c = d.atom(AttemptCredit)
		const gr = d.atomOn(AttemptGraded, (f) =>
			f
				.on("child", c.child)
				.on("stage", c.stage)
				.on("package", c.package)
				.on("path", c.path)
				.on("at", c.at)
		)
		return {
			child: c.child,
			stage: c.stage,
			package: c.package,
			path: c.path,
			at: c.at,
			earned: c.earned,
			maximum: c.maximum,
			gradedAt: gr.gradedAt
		}
	}
)
/** A sourced item's recorded source revision. */
export const ItemProvenance = Metis.derived(
	"ItemProvenance",
	{
		package: g.sha256,
		path: ItemPath,
		system: SourceSystem.one,
		identifier: QtiIdentifier,
		version: g.natural,
		revision: g.natural
	},
	itemCols,
	(d) => {
		const r = d.atom(ItemSourceRevision)
		return {
			package: r.package,
			path: r.path,
			system: r.system,
			identifier: r.identifier,
			version: r.version,
			revision: r.revision
		}
	}
)

// Owner approval: released to analytics's Rollup principal only, interface generation 1 (Settled). NOT ON NEXT.
const roles = [{ installation: "analytics", principal: "Rollup" }] as const
export const issuedItemExport = Metis.export(IssuedItem, { name: "IssuedItem", roles })
export const headAttemptExport = Metis.export(HeadAttempt, { name: "HeadAttempt", roles })
export const creditedAttemptExport = Metis.export(CreditedAttempt, {
	name: "CreditedAttempt",
	roles
})
export const itemProvenanceExport = Metis.export(ItemProvenance, { name: "ItemProvenance", roles })
export const objectivesStatedExport = Metis.export(ObjectivesStated, {
	name: "ObjectivesStated",
	roles
})
export const itemObjectiveExport = Metis.export(ItemObjective, { name: "ItemObjective", roles })
export const objectiveIdExport = Metis.export(ObjectiveId, { name: "ObjectiveId", roles })
export const objectiveStandardExport = Metis.export(ObjectiveStandard, {
	name: "ObjectiveStandard",
	roles
})
export const objectiveStandardCodeExport = Metis.export(ObjectiveStandardCode, {
	name: "ObjectiveStandardCode",
	roles
})
export const itemObjectiveUnresolvedExport = Metis.export(ItemObjectiveUnresolved, {
	name: "ItemObjectiveUnresolved",
	roles
})

// --------------------------------------------------------------------------- writers ("only grizzle writes")
export const packageFoundedOnce = Metis.key(
	"Package founded once",
	"disclosed",
	g.cols(Package, "package")
)

/** Founds one package with its sourced items' revisions, counts, objectives and unresolved rows, in one call. */
export const publish = Metis.updateProgram(
	"publish",
	"call",
	(u) => [
		u.insert(Package).fromInput("package"),
		u.insert(ItemSourceRevision).fromInput("revisions"),
		u.insert(ObjectivesStated).fromInput("stated"),
		u.insert(ItemObjective).fromInput("objectives"),
		u.insert(ObjectiveId).fromInput("ids"),
		u.insert(ObjectiveStandard).fromInput("standards"),
		u.insert(ObjectiveStandardCode).fromInput("codes"),
		u.insert(ItemObjectiveUnresolved).fromInput("unresolved")
	],
	[{ constraint: packageFoundedOnce, arm: "alreadyFounded" }]
)
/** Founds a package of no recorded provenance: the pre-M1 path, the world's Old. */
export const publishUnrecorded = Metis.updateProgram(
	"publishUnrecorded",
	"call",
	(u) => [u.insert(Package).fromInput("package")],
	[{ constraint: packageFoundedOnce, arm: "alreadyFounded" }]
)
export const Publisher = Metis.principal("publisher", [], [], [publish, publishUnrecorded], [], [])
export const publisherInsertsPackage = Metis.insertPolicy(Publisher, Package, g.allTuples)
export const publisherInsertsRevision = Metis.insertPolicy(
	Publisher,
	ItemSourceRevision,
	g.allTuples
)
export const publisherInsertsStated = Metis.insertPolicy(Publisher, ObjectivesStated, g.allTuples)
export const publisherInsertsObjective = Metis.insertPolicy(Publisher, ItemObjective, g.allTuples)
export const publisherInsertsId = Metis.insertPolicy(Publisher, ObjectiveId, g.allTuples)
export const publisherInsertsStandard = Metis.insertPolicy(
	Publisher,
	ObjectiveStandard,
	g.allTuples
)
export const publisherInsertsCode = Metis.insertPolicy(
	Publisher,
	ObjectiveStandardCode,
	g.allTuples
)
export const publisherInsertsUnresolved = Metis.insertPolicy(
	Publisher,
	ItemObjectiveUnresolved,
	g.allTuples
)
export const PublisherApp = Metis.loginRole("publisher_app", [Publisher], 1, 60_000)

/** Loads a world's sitting facts, insert-only, in the order their inclusions need. */
export const loadSittings = Metis.updateProgram(
	"loadSittings",
	"load",
	(u) => [
		u.insert(MemberPlace).fromInput("members"),
		u.insert(AttemptGraded).fromInput("graded"),
		u.insert(AttemptCredit).fromInput("credits"),
		u.insert(HeadAttempt).fromInput("heads")
	],
	[]
)
export const Loader = Metis.principal("loader", [], [], [loadSittings], [], [])
export const loaderInsertsMemberPlace = Metis.insertPolicy(Loader, MemberPlace, g.allTuples)
export const loaderInsertsAttemptGraded = Metis.insertPolicy(Loader, AttemptGraded, g.allTuples)
export const loaderInsertsAttemptCredit = Metis.insertPolicy(Loader, AttemptCredit, g.allTuples)
export const loaderInsertsHeadAttempt = Metis.insertPolicy(Loader, HeadAttempt, g.allTuples)
export const Load = Metis.loginRole("load", [Loader], 1, 60_000)
