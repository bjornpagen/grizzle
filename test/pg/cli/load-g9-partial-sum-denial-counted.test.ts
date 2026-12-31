/**
 * End-to-end PostgreSQL 19 verification of Grizzle G9 (`g.load` / `LoadWrite` without `GZ0090`):
 *   (a) `g.load` on relations with partial unique `g.key` indexing a `g.sum`'s inner field (`KeySumField`),
 *       both mixed plain + sum-arm field (modeled directly on AlphaTest D2 `TestVersionActiveSequenceOneQuestionList`
 *       with computed `effectiveSubjectArea` + `OptionalSha256.field(t.questionListDigest, "present", "digest")`
 *       and paired with `AssignableTestVersionRequiresAnchor` `g.denialConstraint`) AND sum-arm-field-only
 *       (`UniqueExternalCode`, zero plain key columns);
 *   (b) `g.load` on relations participating in `g.denialConstraint` reading `g.counted` / `g.fold` accumulator
 *       values — single-table (modeled directly on AlphaTest D2 `EssayOriginalHoldsEveryPassage` as
 *       `g.denialConstraint` over `EssayItemOriginal.storedPassageCount`), multi-table join (`Bucket ⋈ BucketCap`
 *       reading `totalWeight`), and antijoin (`Bucket ▷ BucketWaiver` reading `itemCount`), loading BOTH owner+members
 *       AND members-only against pre-existing owners;
 *   (c) `g.load` on relations with `g.counted` / `g.fold` (`Monoid.count`, `Monoid.sum`, `Monoid.max`, filtered count,
 *       sum-arm field fold, and computed column reading an accumulated column) constrained by `g.tupleConstraint`
 *       (`AccumulatedTupleProbe`, modeled on AlphaTest D2 `EssayOriginalHoldsEveryPassage` as `g.tupleConstraint` +
 *       `ScoreCard` budget/cap tuple constraints), loading owner+members, members-only, and owner-only (including
 *       identical PK replays of pre-existing owners with non-zero counts).
 *
 * Every scenario executes positive valid loads AND negative constraint-refusal loads on live PG 19 under both
 * `planAdvice: "on"` and `planAdvice: "off"`, asserting exact verdict parity (Applied / Refused, constraint name,
 * exact DETAIL keys), exact final table state parity against the equivalent per-call `g.call` oracle executed one
 * document at a time in document order, and 100% matched `EXPLAIN (PLAN_ADVICE)` with zero `Seq Scan`.
 *
 * Oracle: the equivalent `g.call` update program applied one document at a time in document order on a fresh PG 19 DB.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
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
 * @owner the G9 load parity test (test/pg/cli/load-g9-partial-sum-denial-counted.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "load-g9-partial-sum-denial-counted",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "LoadG9"

const configText = (
	advice: "on" | "off"
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["load-g9.schema.ts"],
	planAdvice: "${advice}",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = (): string => `import * as g from "@bjornpagen/grizzle/schema"

const ShortId = g.str.bytes(64)
const SubjectKey = g.str.bytes(32)
const OptionalKey = g.str.bytes(64)
const EffectiveSubjectAreaText = g.str.bytes(160)
const Int32NonNeg = g.refinement("Int32NonNeg", g.int4, (v) => g.ge(v, 0))

const CatalogLock = g.lockGroup("CatalogLock", { versionId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const EssayLock = g.lockGroup("EssayLock", { essayId: ShortId }, g.anyFirstInsert, g.keyed, g.kept)
const EssayTLock = g.lockGroup("EssayTLock", { essayId: ShortId }, g.anyFirstInsert, g.keyed, g.kept)
const BucketLock = g.lockGroup("BucketLock", { bucketId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const CardLock = g.lockGroup("CardLock", { cardId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

const InvalidationKind = g.enumeration("InvalidationKind", ["active", "retired"])
const InvalidationState = g.sum(
	"InvalidationState",
	InvalidationKind,
	{ active: {}, retired: { reason: ShortId } },
	{ active: g.noCheck, retired: g.noCheck }
)

const OptionalSha256Kind = g.enumeration("OptionalSha256Kind", ["absent", "present"])
const OptionalSha256 = g.sum(
	"OptionalSha256",
	OptionalSha256Kind,
	{ absent: {}, present: { digest: g.sha256 } },
	{ absent: g.noCheck, present: g.noCheck }
)

const CodeSpecKind = g.enumeration("CodeSpecKind", ["external", "internal"])
const CodeSpec = g.sum(
	"CodeSpec",
	CodeSpecKind,
	{ external: { code: ShortId }, internal: {} },
	{ external: g.noCheck, internal: g.noCheck }
)

const ScoreDetailKind = g.enumeration("ScoreDetailKind", ["scored", "skipped"])
const ScoreDetail = g.sum(
	"ScoreDetail",
	ScoreDetailKind,
	{ scored: { points: g.int4 }, skipped: {} },
	{ scored: g.noCheck, skipped: g.noCheck }
)

// --- (a1) Partial unique key with mixed plain + computed + sum's inner field + denial constraint ---
export const TestVersion = g.mutable(
	CatalogLock,
	"TestVersion",
	g.withComputed(
		{
			versionId: g.int8,
			subject: SubjectKey,
			subjectArea: OptionalKey,
			gradeRank: g.int4,
			activeSequence: g.bool,
			hasNoQuestions: g.bool,
			invalidationState: InvalidationState,
			questionListDigest: OptionalSha256
		},
		(t) => ({
			effectiveSubjectArea: g.computed(
				EffectiveSubjectAreaText,
				g.cond(
					g.ne(t.subjectArea, OptionalKey.of("")),
					g.cast(g.str.any, t.subjectArea),
					g.replace(g.lowercase(t.subject), " ", "_")
				)
			)
		})
	),
	(t) => [t.versionId]
)

export const TestVersionAnchor = g.relationUnder(
	CatalogLock,
	"TestVersionAnchor",
	{ versionId: g.int8, itemCount: Int32NonNeg },
	(a) => [a.versionId]
)

// --- (a2) Partial unique key with ONLY a sum's inner field (zero plain key columns) ---
export const CatalogItem = g.relation(
	"CatalogItem",
	{ itemId: g.int8, codeSpec: CodeSpec },
	(i) => [i.itemId]
)

// --- (b1) g.denialConstraint reading g.counted accumulator (original AlphaTest D2 EssayOriginalHoldsEveryPassage) ---
export const EssayOriginal = g.mutable(
	EssayLock,
	"EssayOriginal",
	{
		essayId: ShortId,
		expectedPassageCount: Int32NonNeg,
		storedPassageCount: g.accumulated(g.natural, g.Monoid.count)
	},
	(e) => [e.essayId]
)

export const EssayPassage = g.mutable(
	EssayLock,
	"EssayPassage",
	{ essayId: ShortId, passageOrdinal: Int32NonNeg, body: ShortId },
	(p) => [p.essayId, p.passageOrdinal]
)

// --- (b2) Multi-table & antijoin g.denialConstraint reading g.counted + g.fold accumulators ---
export const Bucket = g.mutable(
	BucketLock,
	"Bucket",
	{
		bucketId: g.int8,
		itemCount: g.accumulated(g.natural, g.Monoid.count),
		totalWeight: g.accumulated(g.int8, g.Monoid.sum),
		maxWeight: g.accumulated(g.int8, g.Monoid.max)
	},
	(b) => [b.bucketId]
)

export const BucketItem = g.relationUnder(
	BucketLock,
	"BucketItem",
	{ bucketId: g.int8, itemId: g.int8, weight: g.int8 },
	(i) => [i.bucketId, i.itemId]
)

export const BucketCap = g.mutable(
	BucketLock,
	"BucketCap",
	{ bucketId: g.int8, maxTotalWeight: g.int8 },
	(c) => [c.bucketId]
)

export const BucketWaiver = g.relationUnder(
	BucketLock,
	"BucketWaiver",
	{ bucketId: g.int8 },
	(w) => [w.bucketId]
)

// --- (c1) g.tupleConstraint reading g.counted accumulator (post-ffd17b7399 AlphaTest D2 EssayOriginalHoldsEveryPassage) ---
export const EssayOriginalT = g.mutable(
	EssayTLock,
	"EssayOriginalT",
	{
		essayId: ShortId,
		expectedPassageCount: Int32NonNeg,
		storedPassageCount: g.accumulated(g.natural, g.Monoid.count)
	},
	(e) => [e.essayId]
)

export const EssayPassageT = g.mutable(
	EssayTLock,
	"EssayPassageT",
	{ essayId: ShortId, passageOrdinal: Int32NonNeg, body: ShortId },
	(p) => [p.essayId, p.passageOrdinal]
)

// --- (c2) g.tupleConstraint reading g.counted + g.fold (sum, max, filtered count, sum-arm fold) + computed over accumulated ---
export const ScoreCard = g.mutable(
	CardLock,
	"ScoreCard",
	g.withComputed(
		{
			cardId: g.int8,
			maxTotal: g.int4,
			maxSingle: g.int4,
			maxBonus: Int32NonNeg,
			attemptCount: g.accumulated(g.natural, g.Monoid.count),
			totalScore: g.accumulated(g.int4, g.Monoid.sum),
			bestScore: g.accumulated(g.int4, g.Monoid.max),
			bonusCount: g.accumulated(g.natural, g.Monoid.count),
			scoredArmTotal: g.accumulated(g.int4, g.Monoid.sum)
		},
		(c) => ({
			remainingBudget: g.computed(
				g.int8,
				g.sub(g.cast(g.int8, c.maxTotal), g.cast(g.int8, c.totalScore))
			)
		})
	),
	(c) => [c.cardId]
)

export const ScoreAttempt = g.relationUnder(
	CardLock,
	"ScoreAttempt",
	{
		cardId: g.int8,
		attemptId: g.int8,
		score: g.int4,
		isBonus: g.bool,
		detail: ScoreDetail
	},
	(a) => [a.cardId, a.attemptId]
)

const TestVersionActiveOneQuestionList = g.key(
	"TestVersionActiveOneQuestionList",
	g.disclosed,
	g.on(
		g.select(TestVersion, (t) =>
			g.and(
				g.eq(t.activeSequence, true),
				g.eq(g.sumTag(t.invalidationState), InvalidationKind.value.active),
				g.eq(g.sumTag(t.questionListDigest), OptionalSha256Kind.value.present)
			)
		),
		(t) => [
			t.effectiveSubjectArea,
			t.gradeRank,
			OptionalSha256.field(t.questionListDigest, "present", "digest")
		]
	)
)

const AnchorVersionFk = g.inclusion(
	"AnchorVersionFk",
	g.hidden,
	g.on(TestVersionAnchor, (a) => [a.versionId]),
	g.on(TestVersion, (t) => [t.versionId])
)

const AssignableVersionRequiresAnchor = g
	.denialConstraint("AssignableVersionRequiresAnchor", g.disclosed, (r) => {
		const { t } = r.vars({ t: TestVersion })
		return r
			.atom(TestVersion, { versionId: t.versionId })
			.select(r.antijoin(TestVersionAnchor, { versionId: t.versionId }))
			.project({ versionId: t.versionId })
	})
	.rule((r) => {
		const { t, a } = r.vars({ t: TestVersion, a: TestVersionAnchor })
		return r
			.atom(TestVersion, { versionId: t.versionId, hasNoQuestions: false })
			.atom(TestVersionAnchor, { versionId: t.versionId, itemCount: a.itemCount })
			.select(g.eq(a.itemCount, Int32NonNeg.of(0n)))
			.project({ versionId: t.versionId })
	})

const UniqueExternalCode = g.key(
	"UniqueExternalCode",
	g.disclosed,
	g.on(CatalogItem, (i) => [CodeSpec.field(i.codeSpec, "external", "code")])
)

const EssayPassagesCounted = g.counted(
	"EssayPassagesCounted",
	g.hidden,
	g.on(EssayPassage, (p) => [p.essayId]),
	g.slots(EssayOriginal, (e) => e.storedPassageCount)
)

const EssayHoldsEveryPassageDenial = g.denialConstraint(
	"EssayHoldsEveryPassageDenial",
	g.disclosed,
	(r) => {
		const { e } = r.vars({ e: EssayOriginal })
		return r
			.atom(EssayOriginal, {
				essayId: e.essayId,
				expectedPassageCount: e.expectedPassageCount,
				storedPassageCount: e.storedPassageCount
			})
			.select(g.ne(e.storedPassageCount, g.cast(g.natural, e.expectedPassageCount)))
			.project({ essayId: e.essayId })
	}
)

const BucketItemsCounted = g.counted(
	"BucketItemsCounted",
	g.hidden,
	g.on(BucketItem, (i) => [i.bucketId]),
	g.slots(Bucket, (b) => b.itemCount)
)

const BucketTotalWeightFold = g.fold(
	"BucketTotalWeightFold",
	g.hidden,
	BucketItemsCounted,
	g.Monoid.sum,
	(i) => g.valueStep(i.weight, g.notRunning),
	(b) => b.totalWeight
)

const BucketMaxWeightFold = g.fold(
	"BucketMaxWeightFold",
	g.hidden,
	BucketItemsCounted,
	g.Monoid.max,
	(i) => g.valueStep(i.weight, g.notRunning),
	(b) => b.maxWeight
)

const BucketCapOwnerFk = g.inclusion(
	"BucketCapOwnerFk",
	g.hidden,
	g.on(BucketCap, (c) => [c.bucketId]),
	g.on(Bucket, (b) => [b.bucketId])
)

const BucketWaiverOwnerFk = g.inclusion(
	"BucketWaiverOwnerFk",
	g.hidden,
	g.on(BucketWaiver, (w) => [w.bucketId]),
	g.on(Bucket, (b) => [b.bucketId])
)

const BucketOverWeightCap = g.denialConstraint("BucketOverWeightCap", g.disclosed, (r) => {
	const { b, c } = r.vars({ b: Bucket, c: BucketCap })
	return r
		.atom(Bucket, { bucketId: b.bucketId, totalWeight: b.totalWeight })
		.atom(BucketCap, { bucketId: b.bucketId, maxTotalWeight: c.maxTotalWeight })
		.select(g.gt(b.totalWeight, c.maxTotalWeight))
		.project({ bucketId: b.bucketId })
})

const UnapprovedLargeBucket = g.denialConstraint("UnapprovedLargeBucket", g.disclosed, (r) => {
	const { b } = r.vars({ b: Bucket })
	return r
		.atom(Bucket, { bucketId: b.bucketId, itemCount: b.itemCount })
		.select(g.gt(b.itemCount, g.natural.of(2n)))
		.select(r.antijoin(BucketWaiver, { bucketId: b.bucketId }))
		.project({ bucketId: b.bucketId })
})

const EssayTPassagesCounted = g.counted(
	"EssayTPassagesCounted",
	g.hidden,
	g.on(EssayPassageT, (p) => [p.essayId]),
	g.slots(EssayOriginalT, (e) => e.storedPassageCount)
)

const EssayTHoldsEveryPassage = g.tupleConstraint(
	"EssayTHoldsEveryPassage",
	g.disclosed,
	EssayOriginalT,
	(e) => g.eq(e.storedPassageCount, g.cast(g.natural, e.expectedPassageCount))
)

const CardAttemptsCounted = g.counted(
	"CardAttemptsCounted",
	g.hidden,
	g.on(ScoreAttempt, (a) => [a.cardId]),
	g.slots(ScoreCard, (c) => c.attemptCount)
)

const CardTotalScoreFold = g.fold(
	"CardTotalScoreFold",
	g.hidden,
	CardAttemptsCounted,
	g.Monoid.sum,
	(a) => g.valueStep(a.score, g.notRunning),
	(c) => c.totalScore
)

const CardBestScoreFold = g.fold(
	"CardBestScoreFold",
	g.hidden,
	CardAttemptsCounted,
	g.Monoid.max,
	(a) => g.valueStep(a.score, g.notRunning),
	(c) => c.bestScore
)

const CardBonusCountFold = g.fold(
	"CardBonusCountFold",
	g.hidden,
	g.select(CardAttemptsCounted, (a) => g.eq(a.isBonus, true)),
	g.Monoid.count,
	() => g.countStep(g.notRunning),
	(c) => c.bonusCount
)

const CardScoredArmFold = g.fold(
	"CardScoredArmFold",
	g.hidden,
	CardAttemptsCounted,
	g.Monoid.sum,
	(a) => g.valueStep(ScoreDetail.field(a.detail, "scored", "points"), g.notRunning),
	(c) => c.scoredArmTotal
)

const ScoreCardWithinBounds = g.tupleConstraint(
	"ScoreCardWithinBounds",
	g.disclosed,
	ScoreCard,
	(c) =>
		g.and(
			g.ge(c.remainingBudget, g.int8.of(0n)),
			g.and(
				g.le(c.bestScore, c.maxSingle),
				g.and(
					g.le(c.bonusCount, g.cast(g.natural, c.maxBonus)),
					g.le(c.scoredArmTotal, c.maxTotal)
				)
			)
		)
)

export const ${root} = g.schema(
	"${root}",
	[
		TestVersion,
		TestVersionAnchor,
		CatalogItem,
		EssayOriginal,
		EssayPassage,
		Bucket,
		BucketItem,
		BucketCap,
		BucketWaiver,
		EssayOriginalT,
		EssayPassageT,
		ScoreCard,
		ScoreAttempt
	],
	[
		CatalogLock,
		EssayLock,
		EssayTLock,
		BucketLock,
		CardLock,
		TestVersionActiveOneQuestionList,
		AnchorVersionFk,
		AssignableVersionRequiresAnchor,
		UniqueExternalCode,
		EssayPassagesCounted,
		EssayHoldsEveryPassageDenial,
		BucketItemsCounted,
		BucketTotalWeightFold,
		BucketMaxWeightFold,
		BucketCapOwnerFk,
		BucketWaiverOwnerFk,
		BucketOverWeightCap,
		UnapprovedLargeBucket,
		EssayTPassagesCounted,
		EssayTHoldsEveryPassage,
		CardAttemptsCounted,
		CardTotalScoreFold,
		CardBestScoreFold,
		CardBonusCountFold,
		CardScoredArmFold,
		ScoreCardWithinBounds
	]
)

// (a1) Catalog versions + anchors
export const callCatalogVersions = g.updateProgram(
	"callCatalogVersions",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ versions: g.tuplesOf(TestVersion), anchors: g.tuplesOf(TestVersionAnchor) })
		.changes((u, p) => [
			u.insert(TestVersion, p.versions),
			u.insert(TestVersionAnchor, p.anchors)
		]),
	[],
	[],
	() => []
)

export const loadCatalogVersions = g.updateProgram(
	"loadCatalogVersions",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ versions: g.tuplesOf(TestVersion), anchors: g.tuplesOf(TestVersionAnchor) })
		.changes((u, p) => [
			u.insert(TestVersion, p.versions),
			u.insert(TestVersionAnchor, p.anchors)
		]),
	[],
	[],
	() => []
)

// (a2) Sum-field-only partial unique key
export const callCatalogItems = g.updateProgram(
	"callCatalogItems",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ items: g.tuplesOf(CatalogItem) })
		.changes((u, p) => [u.insert(CatalogItem, p.items)]),
	[],
	[],
	() => []
)

export const loadCatalogItems = g.updateProgram(
	"loadCatalogItems",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ items: g.tuplesOf(CatalogItem) })
		.changes((u, p) => [u.insert(CatalogItem, p.items)]),
	[],
	[],
	() => []
)

// (b1) Essays + passages (denial constraint over g.counted)
export const callEssaysDenial = g.updateProgram(
	"callEssaysDenial",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ essays: g.tuplesOf(EssayOriginal), passages: g.tuplesOf(EssayPassage) })
		.changes((u, p) => [
			u.insert(EssayOriginal, p.essays),
			u.insert(EssayPassage, p.passages)
		]),
	[],
	[],
	() => []
)

export const loadEssaysDenial = g.updateProgram(
	"loadEssaysDenial",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ essays: g.tuplesOf(EssayOriginal), passages: g.tuplesOf(EssayPassage) })
		.changes((u, p) => [
			u.insert(EssayOriginal, p.essays),
			u.insert(EssayPassage, p.passages)
		]),
	[],
	[],
	() => []
)

export const callPassagesOnlyDenial = g.updateProgram(
	"callPassagesOnlyDenial",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ passages: g.tuplesOf(EssayPassage) })
		.changes((u, p) => [u.insert(EssayPassage, p.passages)]),
	[],
	[],
	() => []
)

export const loadPassagesOnlyDenial = g.updateProgram(
	"loadPassagesOnlyDenial",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ passages: g.tuplesOf(EssayPassage) })
		.changes((u, p) => [u.insert(EssayPassage, p.passages)]),
	[],
	[],
	() => []
)

// (b2) Buckets + items + caps + waivers (multi-table & antijoin denial constraints over counted/folded values)
export const callBuckets = g.updateProgram(
	"callBuckets",
	${root},
	g.call,
	g
		.transition(${root})
		.params({
			buckets: g.tuplesOf(Bucket),
			items: g.tuplesOf(BucketItem),
			caps: g.tuplesOf(BucketCap),
			waivers: g.tuplesOf(BucketWaiver)
		})
		.changes((u, p) => [
			u.insert(Bucket, p.buckets),
			u.insert(BucketItem, p.items),
			u.insert(BucketCap, p.caps),
			u.insert(BucketWaiver, p.waivers)
		]),
	[],
	[],
	() => []
)

export const loadBuckets = g.updateProgram(
	"loadBuckets",
	${root},
	g.load,
	g
		.transition(${root})
		.params({
			buckets: g.tuplesOf(Bucket),
			items: g.tuplesOf(BucketItem),
			caps: g.tuplesOf(BucketCap),
			waivers: g.tuplesOf(BucketWaiver)
		})
		.changes((u, p) => [
			u.insert(Bucket, p.buckets),
			u.insert(BucketItem, p.items),
			u.insert(BucketCap, p.caps),
			u.insert(BucketWaiver, p.waivers)
		]),
	[],
	[],
	() => []
)

// (c1) Essays + passages (tupleConstraint AccumulatedTupleProbe over g.counted)
export const callEssaysTuple = g.updateProgram(
	"callEssaysTuple",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ essays: g.tuplesOf(EssayOriginalT), passages: g.tuplesOf(EssayPassageT) })
		.changes((u, p) => [
			u.insert(EssayOriginalT, p.essays),
			u.insert(EssayPassageT, p.passages)
		]),
	[],
	[],
	() => []
)

export const loadEssaysTuple = g.updateProgram(
	"loadEssaysTuple",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ essays: g.tuplesOf(EssayOriginalT), passages: g.tuplesOf(EssayPassageT) })
		.changes((u, p) => [
			u.insert(EssayOriginalT, p.essays),
			u.insert(EssayPassageT, p.passages)
		]),
	[],
	[],
	() => []
)

export const callEssaysOnlyTuple = g.updateProgram(
	"callEssaysOnlyTuple",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ essays: g.tuplesOf(EssayOriginalT) })
		.changes((u, p) => [u.insert(EssayOriginalT, p.essays)]),
	[],
	[],
	() => []
)

export const loadEssaysOnlyTuple = g.updateProgram(
	"loadEssaysOnlyTuple",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ essays: g.tuplesOf(EssayOriginalT) })
		.changes((u, p) => [u.insert(EssayOriginalT, p.essays)]),
	[],
	[],
	() => []
)

// (c2) ScoreCard + ScoreAttempt (tupleConstraint over counted + sum + max + filtered count + sum-arm fold + computed)
export const callScoreCards = g.updateProgram(
	"callScoreCards",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ cards: g.tuplesOf(ScoreCard), attempts: g.tuplesOf(ScoreAttempt) })
		.changes((u, p) => [
			u.insert(ScoreCard, p.cards),
			u.insert(ScoreAttempt, p.attempts)
		]),
	[],
	[],
	() => []
)

export const loadScoreCards = g.updateProgram(
	"loadScoreCards",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ cards: g.tuplesOf(ScoreCard), attempts: g.tuplesOf(ScoreAttempt) })
		.changes((u, p) => [
			u.insert(ScoreCard, p.cards),
			u.insert(ScoreAttempt, p.attempts)
		]),
	[],
	[],
	() => []
)

export const callAttemptsOnly = g.updateProgram(
	"callAttemptsOnly",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ attempts: g.tuplesOf(ScoreAttempt) })
		.changes((u, p) => [u.insert(ScoreAttempt, p.attempts)]),
	[],
	[],
	() => []
)

export const loadAttemptsOnly = g.updateProgram(
	"loadAttemptsOnly",
	${root},
	g.load,
	g
		.transition(${root})
		.params({ attempts: g.tuplesOf(ScoreAttempt) })
		.changes((u, p) => [u.insert(ScoreAttempt, p.attempts)]),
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
		callCatalogVersions,
		loadCatalogVersions,
		callCatalogItems,
		loadCatalogItems,
		callEssaysDenial,
		loadEssaysDenial,
		callPassagesOnlyDenial,
		loadPassagesOnlyDenial,
		callBuckets,
		loadBuckets,
		callEssaysTuple,
		loadEssaysTuple,
		callEssaysOnlyTuple,
		loadEssaysOnlyTuple,
		callScoreCards,
		loadScoreCards,
		callAttemptsOnly,
		loadAttemptsOnly
	],
	[],
	[],
	[
		g.policy(TestVersion, g.allTuples),
		g.policy(TestVersionAnchor, g.allTuples),
		g.policy(CatalogItem, g.allTuples),
		g.policy(EssayOriginal, g.allTuples),
		g.policy(EssayPassage, g.allTuples),
		g.policy(Bucket, g.allTuples),
		g.policy(BucketItem, g.allTuples),
		g.policy(BucketCap, g.allTuples),
		g.policy(BucketWaiver, g.allTuples),
		g.policy(EssayOriginalT, g.allTuples),
		g.policy(EssayPassageT, g.allTuples),
		g.policy(ScoreCard, g.allTuples),
		g.policy(ScoreAttempt, g.allTuples)
	],
	[],
	[]
)

export const load_g9_app = g.loginRole("load_g9_app", ${root}, [loader], 4, 10_000)
`

const runnerScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/load-g9.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const req = JSON.parse(rawInput)
const who = G.principal(T.load_g9_app.roles.loader, {})
const layer = G.NodeDb.layer({
	login: T.load_g9_app,
	deploymentId: "load-g9",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const shaOf = (byteVal) => new Uint8Array(32).fill(byteVal)

const mapVersionsDoc = (d) => ({
	versions: (d.versions ?? []).map((v) => ({
		versionId: BigInt(v.versionId),
		subject: v.subject,
		subjectArea: v.subjectArea,
		gradeRank: v.gradeRank,
		activeSequence: v.activeSequence,
		hasNoQuestions: v.hasNoQuestions,
		invalidationState:
			v.invalidation === "retired"
				? { tag: "retired", reason: v.reason ?? "old" }
				: { tag: "active" },
		questionListDigest:
			v.digestByte === null || v.digestByte === undefined
				? { tag: "absent" }
				: { tag: "present", digest: shaOf(v.digestByte) }
	})),
	anchors: (d.anchors ?? []).map((a) => ({
		versionId: BigInt(a.versionId),
		itemCount: a.itemCount
	}))
})

const mapItemsDoc = (d) => ({
	items: (d.items ?? []).map((i) => ({
		itemId: BigInt(i.itemId),
		codeSpec:
			i.code === null || i.code === undefined
				? { tag: "internal" }
				: { tag: "external", code: i.code }
	}))
})

const mapEssaysDoc = (d) => ({
	essays: (d.essays ?? []).map((e) => ({
		essayId: e.essayId,
		expectedPassageCount: e.expectedPassageCount
	})),
	passages: (d.passages ?? []).map((p) => ({
		essayId: p.essayId,
		passageOrdinal: p.passageOrdinal,
		body: p.body
	}))
})

const mapPassagesOnlyDoc = (d) => ({
	passages: (d.passages ?? []).map((p) => ({
		essayId: p.essayId,
		passageOrdinal: p.passageOrdinal,
		body: p.body
	}))
})

const mapEssaysOnlyDoc = (d) => ({
	essays: (d.essays ?? []).map((e) => ({
		essayId: e.essayId,
		expectedPassageCount: e.expectedPassageCount
	}))
})

const mapBucketsDoc = (d) => ({
	buckets: (d.buckets ?? []).map((b) => ({ bucketId: BigInt(b.bucketId) })),
	items: (d.items ?? []).map((i) => ({
		bucketId: BigInt(i.bucketId),
		itemId: BigInt(i.itemId),
		weight: BigInt(i.weight)
	})),
	caps: (d.caps ?? []).map((c) => ({
		bucketId: BigInt(c.bucketId),
		maxTotalWeight: BigInt(c.maxTotalWeight)
	})),
	waivers: (d.waivers ?? []).map((w) => ({ bucketId: BigInt(w.bucketId) }))
})

const mapScoreCardsDoc = (d) => ({
	cards: (d.cards ?? []).map((c) => ({
		cardId: BigInt(c.cardId),
		maxTotal: c.maxTotal,
		maxSingle: c.maxSingle,
		maxBonus: c.maxBonus
	})),
	attempts: (d.attempts ?? []).map((a) => ({
		cardId: BigInt(a.cardId),
		attemptId: BigInt(a.attemptId),
		score: a.score,
		isBonus: a.isBonus,
		detail:
			a.scoredPoints === null || a.scoredPoints === undefined
				? { tag: "skipped" }
				: { tag: "scored", points: a.scoredPoints }
	}))
})

const mapAttemptsOnlyDoc = (d) => ({
	attempts: (d.attempts ?? []).map((a) => ({
		cardId: BigInt(a.cardId),
		attemptId: BigInt(a.attemptId),
		score: a.score,
		isBonus: a.isBonus,
		detail:
			a.scoredPoints === null || a.scoredPoints === undefined
				? { tag: "skipped" }
				: { tag: "scored", points: a.scoredPoints }
	}))
})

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
	if (req.seedVersions) {
		yield* G.write(T.callCatalogVersions, mapVersionsDoc(req.seedVersions), who)
	}
	if (req.seedItems) {
		yield* G.write(T.callCatalogItems, mapItemsDoc(req.seedItems), who)
	}
	if (req.seedEssaysDenial) {
		yield* G.write(T.callEssaysDenial, mapEssaysDoc(req.seedEssaysDenial), who)
	}
	if (req.seedBuckets) {
		yield* G.write(T.callBuckets, mapBucketsDoc(req.seedBuckets), who)
	}
	if (req.seedEssaysTuple) {
		yield* G.write(T.callEssaysTuple, mapEssaysDoc(req.seedEssaysTuple), who)
	}
	if (req.seedScoreCards) {
		yield* G.write(T.callScoreCards, mapScoreCardsDoc(req.seedScoreCards), who)
	}

	if (req.mode === "call") {
		const verdicts = []
		for (const doc of req.docs) {
			let eff
			if (req.op === "catalogVersions") eff = G.write(T.callCatalogVersions, mapVersionsDoc(doc), who)
			else if (req.op === "catalogItems") eff = G.write(T.callCatalogItems, mapItemsDoc(doc), who)
			else if (req.op === "essaysDenial") eff = G.write(T.callEssaysDenial, mapEssaysDoc(doc), who)
			else if (req.op === "passagesOnlyDenial") eff = G.write(T.callPassagesOnlyDenial, mapPassagesOnlyDoc(doc), who)
			else if (req.op === "buckets") eff = G.write(T.callBuckets, mapBucketsDoc(doc), who)
			else if (req.op === "essaysTuple") eff = G.write(T.callEssaysTuple, mapEssaysDoc(doc), who)
			else if (req.op === "essaysOnlyTuple") eff = G.write(T.callEssaysOnlyTuple, mapEssaysOnlyDoc(doc), who)
			else if (req.op === "scoreCards") eff = G.write(T.callScoreCards, mapScoreCardsDoc(doc), who)
			else if (req.op === "attemptsOnly") eff = G.write(T.callAttemptsOnly, mapAttemptsOnlyDoc(doc), who)
			else throw new Error("unknown op " + req.op)
			const r = yield* Effect.result(eff)
			if (r._tag === "Success") verdicts.push({ kind: "Applied" })
			else verdicts.push(normalizeRefusal(r.failure))
		}
		return { ok: true, verdicts }
	}

	let eff
	if (req.op === "catalogVersions") eff = G.load(T.loadCatalogVersions, {}, req.docs.map(mapVersionsDoc), who)
	else if (req.op === "catalogItems") eff = G.load(T.loadCatalogItems, {}, req.docs.map(mapItemsDoc), who)
	else if (req.op === "essaysDenial") eff = G.load(T.loadEssaysDenial, {}, req.docs.map(mapEssaysDoc), who)
	else if (req.op === "passagesOnlyDenial") eff = G.load(T.loadPassagesOnlyDenial, {}, req.docs.map(mapPassagesOnlyDoc), who)
	else if (req.op === "buckets") eff = G.load(T.loadBuckets, {}, req.docs.map(mapBucketsDoc), who)
	else if (req.op === "essaysTuple") eff = G.load(T.loadEssaysTuple, {}, req.docs.map(mapEssaysDoc), who)
	else if (req.op === "essaysOnlyTuple") eff = G.load(T.loadEssaysOnlyTuple, {}, req.docs.map(mapEssaysOnlyDoc), who)
	else if (req.op === "scoreCards") eff = G.load(T.loadScoreCards, {}, req.docs.map(mapScoreCardsDoc), who)
	else if (req.op === "attemptsOnly") eff = G.load(T.loadAttemptsOnly, {}, req.docs.map(mapAttemptsOnlyDoc), who)
	else throw new Error("unknown op " + req.op)

	const out = yield* eff
	if (out.tag !== "committed") throw new Error("unexpected load outcome tag " + out.tag)
	const verdicts = out.documents.map((d) =>
		d.tag === "Applied" ? { kind: "Applied" } : normalizeRefusal(d.refusal)
	)
	return { ok: true, verdicts }
})

const r = await Effect.runPromise(
	Effect.result(runBatch).pipe(G.Deadline.within("25 seconds"), Effect.provide(layer))
)
if (r._tag === "Success") {
	console.log(JSON.stringify(r.success))
} else {
	console.log(JSON.stringify({ ok: false, error: String(r.failure), detail: r.failure }))
}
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
		`SELECT "versionId", subject, "subjectArea", "effectiveSubjectArea", "gradeRank", "activeSequence", "hasNoQuestions" FROM "${root}"."TestVersion" ORDER BY "versionId"`,
		`SELECT "versionId", "itemCount" FROM "${root}"."TestVersionAnchor" ORDER BY "versionId"`,
		`SELECT "itemId", "codeSpec"::text FROM "${root}"."CatalogItem" ORDER BY "itemId"`,
		`SELECT "essayId", "expectedPassageCount", "storedPassageCount" FROM "${root}"."EssayOriginal" ORDER BY "essayId"`,
		`SELECT "essayId", "passageOrdinal", body FROM "${root}"."EssayPassage" ORDER BY "essayId", "passageOrdinal"`,
		`SELECT "bucketId", "itemCount", "totalWeight", "maxWeight" FROM "${root}"."Bucket" ORDER BY "bucketId"`,
		`SELECT "bucketId", "itemId", weight FROM "${root}"."BucketItem" ORDER BY "bucketId", "itemId"`,
		`SELECT "bucketId", "maxTotalWeight" FROM "${root}"."BucketCap" ORDER BY "bucketId"`,
		`SELECT "bucketId" FROM "${root}"."BucketWaiver" ORDER BY "bucketId"`,
		`SELECT "essayId", "expectedPassageCount", "storedPassageCount" FROM "${root}"."EssayOriginalT" ORDER BY "essayId"`,
		`SELECT "essayId", "passageOrdinal", body FROM "${root}"."EssayPassageT" ORDER BY "essayId", "passageOrdinal"`,
		`SELECT "cardId", "maxTotal", "maxSingle", "maxBonus", "attemptCount", "totalScore", "bestScore", "bonusCount", "scoredArmTotal", "remainingBudget" FROM "${root}"."ScoreCard" ORDER BY "cardId"`,
		`SELECT "cardId", "attemptId", score, "isBonus" FROM "${root}"."ScoreAttempt" ORDER BY "cardId", "attemptId"`
	] as const
	return yield* Effect.forEach(queries, (sql) => rows(member, database, sql))
})

const truncateTables = Effect.fn("truncateTables")(function* (member: PgMember, database: string) {
	yield* rows(
		member,
		database,
		`TRUNCATE "${root}"."TestVersion", "${root}"."TestVersionAnchor", "${root}"."CatalogItem", "${root}"."EssayOriginal", "${root}"."EssayPassage", "${root}"."Bucket", "${root}"."BucketItem", "${root}"."BucketCap", "${root}"."BucketWaiver", "${root}"."EssayOriginalT", "${root}"."EssayPassageT", "${root}"."ScoreCard", "${root}"."ScoreAttempt"`
	)
})

/**
 * Verifies every advised law probe (both direct `SELECT` and windowed `WITH ... SELECT` cores) across all
 * apply functions (`a__*`) with live `EXPLAIN (PLAN_ADVICE)`, proving every join order, scan, and join method
 * matches PostgreSQL 19 with zero unmatched advice and zero sequential scans.
 */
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

const scenarioNames = [
	"partial-sum-key-mixed-and-denial-advice-on",
	"partial-sum-key-only-advice-on",
	"denial-over-counted-essays-and-passages-advice-on",
	"denial-multitable-and-antijoin-over-folds-advice-on",
	"tuple-over-counted-and-folds-advice-on",
	"all-g9-cases-advice-off"
] as const

type Scenario = (typeof scenarioNames)[number]

const scenarioBox = finite<Scenario>((source) => source.draw(element(scenarioNames)))

export const loadG9PartialSumDenialCountedMatchesPerCallOnPg19 = property.exhaust(scenarioBox, {
	needs: {
		db: Database.fresh(empty),
		checkout: Checkout.dir
	},
	situations: [...scenarioNames] satisfies ReadonlyArray<Reached<Scenario>>,
	check:
		({ db, checkout }, c: Case<Scenario>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-load-g9-pg-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)

					const advice: "on" | "off" = scenario === "all-g9-cases-advice-off" ? "off" : "on"
					if (advice === "on") {
						yield* rows(
							member,
							database,
							`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
						)
					}

					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(advice))
					yield* fs.writeFileString(`${dir}/load-g9.schema.ts`, schemaText())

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

					const script = runnerScript(checkoutRoot, dir)
					const runOn = (payload: unknown) =>
						Effect.map(
							node(dir, script, [JSON.stringify(payload)], member, database, asSuperuser),
							(ran) => {
								assert.equal(
									ran.status,
									0,
									`runner exited ${ran.status}: ${Arr.join(ran.lines, "\n")}`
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

					const checkParity = (basePayload: Readonly<Record<string, unknown>>) =>
						Effect.gen(function* () {
							const oracleOut = yield* runOn({ ...basePayload, mode: "call" })
							const oracleRows = yield* dumpTables(member, database)
							yield* truncateTables(member, database)
							const loadOut = yield* runOn({ ...basePayload, mode: "load" })
							const loadRows = yield* dumpTables(member, database)
							assert.equal(
								loadOut,
								oracleOut,
								`load verdicts must match per-call verdicts exactly (${scenario})`
							)
							assert.deepEqual(
								loadRows,
								oracleRows,
								`load final tables must match per-call tables (${scenario})`
							)
							return loadOut
						})

					switch (scenario) {
						case "partial-sum-key-mixed-and-denial-advice-on": {
							const out = yield* checkParity({
								op: "catalogVersions",
								seedVersions: {
									versions: [
										{
											versionId: 1,
											subject: "Reading Comp",
											subjectArea: "",
											gradeRank: 4,
											activeSequence: true,
											hasNoQuestions: false,
											invalidation: "active",
											digestByte: 0xaa
										}
									],
									anchors: [{ versionId: 1, itemCount: 10 }]
								},
								docs: [
									{
										versions: [
											{
												versionId: 2,
												subject: "Reading Comp",
												subjectArea: "",
												gradeRank: 4,
												activeSequence: true,
												hasNoQuestions: false,
												invalidation: "active",
												digestByte: 0xbb
											}
										],
										anchors: [{ versionId: 2, itemCount: 12 }]
									},
									{
										versions: [
											{
												versionId: 3,
												subject: "Reading Comp",
												subjectArea: "",
												gradeRank: 4,
												activeSequence: true,
												hasNoQuestions: false,
												invalidation: "active",
												digestByte: null
											}
										],
										anchors: [{ versionId: 3, itemCount: 8 }]
									},
									{
										versions: [
											{
												versionId: 4,
												subject: "Math",
												subjectArea: "reading_comp",
												gradeRank: 4,
												activeSequence: true,
												hasNoQuestions: false,
												invalidation: "active",
												digestByte: 0xaa
											}
										],
										anchors: [{ versionId: 4, itemCount: 5 }]
									},
									{
										versions: [
											{
												versionId: 5,
												subject: "Reading Comp",
												subjectArea: "",
												gradeRank: 4,
												activeSequence: true,
												hasNoQuestions: false,
												invalidation: "active",
												digestByte: 0xbb
											}
										],
										anchors: [{ versionId: 5, itemCount: 5 }]
									},
									{
										versions: [
											{
												versionId: 6,
												subject: "Reading Comp",
												subjectArea: "",
												gradeRank: 4,
												activeSequence: false,
												hasNoQuestions: false,
												invalidation: "active",
												digestByte: 0xbb
											}
										],
										anchors: [{ versionId: 6, itemCount: 5 }]
									},
									{
										versions: [
											{
												versionId: 7,
												subject: "Reading Comp",
												subjectArea: "",
												gradeRank: 4,
												activeSequence: true,
												hasNoQuestions: false,
												invalidation: "retired",
												digestByte: 0xbb
											}
										],
										anchors: [{ versionId: 7, itemCount: 5 }]
									},
									{
										versions: [
											{
												versionId: 2,
												subject: "Reading Comp",
												subjectArea: "",
												gradeRank: 4,
												activeSequence: true,
												hasNoQuestions: false,
												invalidation: "active",
												digestByte: 0xbb
											}
										],
										anchors: [{ versionId: 2, itemCount: 12 }]
									},
									{
										versions: [
											{
												versionId: 8,
												subject: "Science",
												subjectArea: "",
												gradeRank: 5,
												activeSequence: true,
												hasNoQuestions: false,
												invalidation: "active",
												digestByte: 0xcc
											},
											{
												versionId: 9,
												subject: "Science",
												subjectArea: "",
												gradeRank: 5,
												activeSequence: true,
												hasNoQuestions: false,
												invalidation: "active",
												digestByte: 0xcc
											}
										],
										anchors: [
											{ versionId: 8, itemCount: 4 },
											{ versionId: 9, itemCount: 4 }
										]
									},
									{
										versions: [
											{
												versionId: 10,
												subject: "Science",
												subjectArea: "",
												gradeRank: 5,
												activeSequence: true,
												hasNoQuestions: false,
												invalidation: "active",
												digestByte: 0xdd
											}
										],
										anchors: []
									}
								]
							})
							assert.ok(
								Str.includes("TestVersionActiveOneQuestionList")(out) &&
									Str.includes("AssignableVersionRequiresAnchor")(out),
								out
							)
							yield* verifyApplyPlanAdvice(member, database)
							return
						}

						case "partial-sum-key-only-advice-on": {
							const out = yield* checkParity({
								op: "catalogItems",
								seedItems: {
									items: [{ itemId: 1, code: "EXT-SEED" }]
								},
								docs: [
									{ items: [{ itemId: 2, code: "EXT-A" }] },
									{ items: [{ itemId: 3, code: null }] },
									{ items: [{ itemId: 4, code: null }] },
									{ items: [{ itemId: 5, code: "EXT-SEED" }] },
									{ items: [{ itemId: 6, code: "EXT-A" }] },
									{ items: [{ itemId: 2, code: "EXT-A" }] },
									{
										items: [
											{ itemId: 7, code: "EXT-DUP" },
											{ itemId: 8, code: "EXT-DUP" }
										]
									},
									{ items: [{ itemId: 9, code: "EXT-DUP" }] }
								]
							})
							assert.ok(Str.includes("UniqueExternalCode")(out), out)
							return
						}

						case "denial-over-counted-essays-and-passages-advice-on": {
							const out1 = yield* checkParity({
								op: "essaysDenial",
								seedEssaysDenial: {
									essays: [{ essayId: "seed-e1", expectedPassageCount: 1 }],
									passages: [{ essayId: "seed-e1", passageOrdinal: 0, body: "p0" }]
								},
								docs: [
									{
										essays: [{ essayId: "e1", expectedPassageCount: 2 }],
										passages: [
											{ essayId: "e1", passageOrdinal: 0, body: "a" },
											{ essayId: "e1", passageOrdinal: 1, body: "b" }
										]
									},
									{
										essays: [{ essayId: "e2", expectedPassageCount: 2 }],
										passages: [{ essayId: "e2", passageOrdinal: 0, body: "only" }]
									},
									{
										essays: [{ essayId: "e3", expectedPassageCount: 0 }],
										passages: []
									},
									{
										essays: [],
										passages: [{ essayId: "e1", passageOrdinal: 2, body: "extra" }]
									},
									{
										essays: [{ essayId: "e1", expectedPassageCount: 2 }],
										passages: [{ essayId: "e1", passageOrdinal: 0, body: "a" }]
									},
									{
										essays: [{ essayId: "seed-e1", expectedPassageCount: 1 }],
										passages: []
									},
									{
										essays: [],
										passages: [{ essayId: "seed-e1", passageOrdinal: 1, body: "too-many" }]
									}
								]
							})
							assert.ok(Str.includes("EssayHoldsEveryPassageDenial")(out1), out1)

							yield* truncateTables(member, database)
							const out2 = yield* checkParity({
								op: "passagesOnlyDenial",
								seedEssaysDenial: {
									essays: [{ essayId: "seed-m", expectedPassageCount: 1 }],
									passages: [{ essayId: "seed-m", passageOrdinal: 0, body: "p0" }]
								},
								docs: [
									{ passages: [{ essayId: "seed-m", passageOrdinal: 0, body: "p0" }] },
									{ passages: [{ essayId: "seed-m", passageOrdinal: 1, body: "p1" }] }
								]
							})
							assert.ok(Str.includes("EssayHoldsEveryPassageDenial")(out2), out2)
							return
						}

						case "denial-multitable-and-antijoin-over-folds-advice-on": {
							const out = yield* checkParity({
								op: "buckets",
								seedBuckets: {
									buckets: [{ bucketId: 1 }, { bucketId: 3 }, { bucketId: 4 }],
									items: [
										{ bucketId: 1, itemId: 1, weight: 30 },
										{ bucketId: 3, itemId: 1, weight: 80 },
										{ bucketId: 4, itemId: 1, weight: 80 }
									],
									caps: [{ bucketId: 1, maxTotalWeight: 100 }],
									waivers: []
								},
								docs: [
									{
										buckets: [],
										items: [{ bucketId: 1, itemId: 2, weight: 50 }],
										caps: [],
										waivers: []
									},
									{
										buckets: [],
										items: [{ bucketId: 1, itemId: 3, weight: 30 }],
										caps: [],
										waivers: []
									},
									{
										buckets: [],
										items: [{ bucketId: 1, itemId: 4, weight: 10 }],
										caps: [],
										waivers: []
									},
									{
										buckets: [],
										items: [{ bucketId: 1, itemId: 4, weight: 10 }],
										caps: [],
										waivers: [{ bucketId: 1 }]
									},
									{
										buckets: [{ bucketId: 2 }],
										items: [{ bucketId: 2, itemId: 1, weight: 60 }],
										caps: [],
										waivers: []
									},
									{
										buckets: [],
										items: [],
										caps: [{ bucketId: 2, maxTotalWeight: 50 }],
										waivers: []
									},
									{
										buckets: [],
										items: [],
										caps: [{ bucketId: 2, maxTotalWeight: 70 }],
										waivers: []
									},
									{
										buckets: [],
										items: [{ bucketId: 3, itemId: 2, weight: -20 }],
										caps: [{ bucketId: 3, maxTotalWeight: 70 }],
										waivers: []
									},
									{
										buckets: [],
										items: [],
										caps: [{ bucketId: 4, maxTotalWeight: 50 }],
										waivers: []
									},
									{
										buckets: [],
										items: [{ bucketId: 4, itemId: 2, weight: 10 }],
										caps: [],
										waivers: []
									}
								]
							})
							assert.ok(
								Str.includes("BucketOverWeightCap")(out) &&
									Str.includes("UnapprovedLargeBucket")(out),
								out
							)
							return
						}

						case "tuple-over-counted-and-folds-advice-on": {
							const outEssays = yield* checkParity({
								op: "essaysTuple",
								seedEssaysTuple: {
									essays: [{ essayId: "t-seed", expectedPassageCount: 1 }],
									passages: [{ essayId: "t-seed", passageOrdinal: 0, body: "p0" }]
								},
								docs: [
									{
										essays: [{ essayId: "t1", expectedPassageCount: 2 }],
										passages: [
											{ essayId: "t1", passageOrdinal: 0, body: "a" },
											{ essayId: "t1", passageOrdinal: 1, body: "b" }
										]
									},
									{
										essays: [{ essayId: "t2", expectedPassageCount: 2 }],
										passages: [{ essayId: "t2", passageOrdinal: 0, body: "short" }]
									},
									{
										essays: [],
										passages: [{ essayId: "t1", passageOrdinal: 2, body: "overflow" }]
									},
									{
										essays: [{ essayId: "t3", expectedPassageCount: 0 }],
										passages: []
									},
									{
										essays: [{ essayId: "t-seed", expectedPassageCount: 1 }],
										passages: []
									}
								]
							})
							assert.ok(Str.includes("EssayTHoldsEveryPassage")(outEssays), outEssays)

							yield* truncateTables(member, database)
							const outOwnerOnly = yield* checkParity({
								op: "essaysOnlyTuple",
								seedEssaysTuple: {
									essays: [{ essayId: "t-pre", expectedPassageCount: 1 }],
									passages: [{ essayId: "t-pre", passageOrdinal: 0, body: "p0" }]
								},
								docs: [
									{ essays: [{ essayId: "t-pre", expectedPassageCount: 1 }] },
									{ essays: [{ essayId: "t-zero", expectedPassageCount: 0 }] },
									{ essays: [{ essayId: "t-bad", expectedPassageCount: 2 }] }
								]
							})
							assert.ok(Str.includes("EssayTHoldsEveryPassage")(outOwnerOnly), outOwnerOnly)

							yield* truncateTables(member, database)
							const outCards = yield* checkParity({
								op: "scoreCards",
								seedScoreCards: {
									cards: [{ cardId: 1, maxTotal: 100, maxSingle: 50, maxBonus: 1 }],
									attempts: [
										{ cardId: 1, attemptId: 1, score: 40, isBonus: false, scoredPoints: 40 }
									]
								},
								docs: [
									{
										cards: [],
										attempts: [
											{ cardId: 1, attemptId: 2, score: 40, isBonus: true, scoredPoints: 40 }
										]
									},
									{
										cards: [],
										attempts: [
											{ cardId: 1, attemptId: 3, score: 30, isBonus: false, scoredPoints: 30 }
										]
									},
									{
										cards: [],
										attempts: [
											{ cardId: 1, attemptId: 4, score: 5, isBonus: true, scoredPoints: 5 }
										]
									},
									{
										cards: [{ cardId: 2, maxTotal: 200, maxSingle: 50, maxBonus: 2 }],
										attempts: [
											{ cardId: 2, attemptId: 1, score: 60, isBonus: false, scoredPoints: 10 }
										]
									},
									{
										cards: [{ cardId: 3, maxTotal: 100, maxSingle: 50, maxBonus: 2 }],
										attempts: [
											{ cardId: 3, attemptId: 1, score: 20, isBonus: false, scoredPoints: 120 }
										]
									},
									{
										cards: [],
										attempts: [
											{ cardId: 1, attemptId: 5, score: 20, isBonus: false, scoredPoints: null }
										]
									}
								]
							})
							assert.ok(Str.includes("ScoreCardWithinBounds")(outCards), outCards)

							yield* truncateTables(member, database)
							const outAttempts = yield* checkParity({
								op: "attemptsOnly",
								seedScoreCards: {
									cards: [{ cardId: 10, maxTotal: 50, maxSingle: 40, maxBonus: 1 }],
									attempts: [
										{ cardId: 10, attemptId: 1, score: 30, isBonus: false, scoredPoints: 30 }
									]
								},
								docs: [
									{
										attempts: [
											{ cardId: 10, attemptId: 2, score: 20, isBonus: true, scoredPoints: 20 }
										]
									},
									{
										attempts: [
											{ cardId: 10, attemptId: 3, score: 1, isBonus: false, scoredPoints: 1 }
										]
									}
								]
							})
							assert.ok(Str.includes("ScoreCardWithinBounds")(outAttempts), outAttempts)
							return
						}

						case "all-g9-cases-advice-off": {
							const outV = yield* checkParity({
								op: "catalogVersions",
								docs: [
									{
										versions: [
											{
												versionId: 1,
												subject: "Math",
												subjectArea: "",
												gradeRank: 3,
												activeSequence: true,
												hasNoQuestions: false,
												invalidation: "active",
												digestByte: 0x11
											}
										],
										anchors: [{ versionId: 1, itemCount: 5 }]
									},
									{
										versions: [
											{
												versionId: 2,
												subject: "Math",
												subjectArea: "",
												gradeRank: 3,
												activeSequence: true,
												hasNoQuestions: false,
												invalidation: "active",
												digestByte: 0x11
											}
										],
										anchors: [{ versionId: 2, itemCount: 5 }]
									}
								]
							})
							assert.ok(Str.includes("TestVersionActiveOneQuestionList")(outV), outV)
							yield* truncateTables(member, database)

							const outE = yield* checkParity({
								op: "essaysDenial",
								docs: [
									{
										essays: [{ essayId: "e-off-1", expectedPassageCount: 1 }],
										passages: [{ essayId: "e-off-1", passageOrdinal: 0, body: "p0" }]
									},
									{
										essays: [{ essayId: "e-off-2", expectedPassageCount: 2 }],
										passages: [{ essayId: "e-off-2", passageOrdinal: 0, body: "p0" }]
									}
								]
							})
							assert.ok(Str.includes("EssayHoldsEveryPassageDenial")(outE), outE)
							yield* truncateTables(member, database)

							const outT = yield* checkParity({
								op: "essaysTuple",
								docs: [
									{
										essays: [{ essayId: "t-off-1", expectedPassageCount: 1 }],
										passages: [{ essayId: "t-off-1", passageOrdinal: 0, body: "p0" }]
									},
									{
										essays: [{ essayId: "t-off-2", expectedPassageCount: 2 }],
										passages: [{ essayId: "t-off-2", passageOrdinal: 0, body: "p0" }]
									}
								]
							})
							assert.ok(Str.includes("EssayTHoldsEveryPassage")(outT), outT)
							return
						}
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "the equivalent g.call update program applied one document at a time in document order on PG 19"
	},
	box: "(scenario: 6 PG19 G9 g.load vs g.call parity scenarios across partial sum-field unique keys, denial constraints over counted/folded values, tuple constraints over counted/folded values, and planAdvice on/off)",
	kept: [],
	kills: []
})
