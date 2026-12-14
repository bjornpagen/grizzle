/**
 * The GATE3 end-to-end consumer: six Analytics acceptance cases of metis 3e6661a83d, each a block below naming the metis
 * file and line it ports, every relation analytics's own (no case reads metis, so the installation imports nothing).
 *
 * 1. Retention: the held generations and whether the newest published snapshot read each, one statement
 *    (analytics-database/src/retention-login.ts:27-53, analytics-copy/src/retention.ts:24).
 * 2. The refresh's identity reads: the newest publication, the answers' count (0 on none), a snapshot's publications
 *    and the America/Chicago day of a generation's newest fact (analytics-refresh/src/reads.ts:30-80).
 * 3. Question occurrences by their issuer's id, exact decimals and unattributed occurrences counted
 *    (analytics-copy/src/rows.ts:533-570, script.ts:345; etl gold/foundations/sitting-questions.ts:56-137): EduLLM's
 *    Gold is no grizzle installation, so analytics loads the occurrences itself.
 * 4. Independent form and item SMALL_N constraints (analytics/src (its layer module) lines 295 and 322).
 * 5. Answer and review notes joined on their fact's timestamp (analytics/src/notes.ts:50-57, its seeding login module lines 47-55,
 *    staff-login.ts:2755-2830); the staff's own review, whose author is a sum value made from the session, is
 *    analytics-gate3-staff.schema.ts.
 * 6. Repeated ticket reads with their file sidecars (analytics-tickets/src, its ticket history module lines 303-317 and its layer module lines 193-199,
 *    staff-login.ts:1858-1896).
 *
 * The refresh's graph (metis analytics-database/den.grizzle.config.ts:5-17, database analytics_den) is an installation
 * of its own: nothing here is a flow or reads den, and none of these relations enters den's migration history. Cases 2
 * and 4 are the refresh's acts' reads and writes through analytics's own Flows principal.
 *
 * Every read takes `child` where the real one is per learner; nothing is optional or nullable: an absence is its own
 * relation or its own read. Timestamps a production write stamps by the database clock are written by the caller where
 * the world must set them exactly (cases 1 to 3), and stamped by g.transactionTime where the stamp is the case (5, 6).
 */
import * as g from "@bjornpagen/grizzle-schema"

export const Analytics = g.schema("Analytics")

/** analytics-warehouse vocabulary.ts:26: a generation number, an int4 from 0. */
export const GenerationNumber = Analytics.checkedRefinement("GenerationNumber", g.int4, (n) =>
	g.ge(n, g.integer(0n))
)
/** analytics/src (its key module) line 107: lowercase ASCII runs, at most 80 characters. */
export const AppKey = Analytics.refinement(
	"AppKey",
	g.str.matchingWithin(g.regex("^[a-z0-9]+(-[a-z0-9]+)*$", "u"), 80)
)
/** metis vocabulary.ts:82: a Clerk user id. */
export const ClerkUser = Analytics.refinement(
	"ClerkUser",
	g.str.matchingWithin(g.regex("^user_[0-9A-Za-z]{1,64}$", "u"), 69)
)
/**
 * analytics vocabulary.ts:155-208: a text JavaScript's trim leaves as it is, never empty, and 1 to 1,000 code points
 * (an answer's note) or 1 to 2,000 (a review's note); the trimmed set is spelled out for PostgreSQL.
 */
export const AnswerNoteText = Analytics.refinement(
	"AnswerNoteText",
	g.str.matching(
		g.regex(
			"^[^\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff](.{0,998}[^\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff])?$",
			"su"
		)
	)
)
export const ReviewNoteText = Analytics.refinement(
	"ReviewNoteText",
	g.str.matching(
		g.regex(
			"^[^\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff](.{0,1998}[^\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff])?$",
			"su"
		)
	)
)
/** analytics vocabulary.ts:162: a model's or a rubric's name, trimmed, never empty. */
export const TrimmedText = Analytics.refinement(
	"TrimmedText",
	g.str.matchingWithin(
		g.regex(
			"^[^\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff](.*[^\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff])?$",
			"su"
		),
		1024
	)
)
/** analytics vocabulary.ts:217: an agent's name, trimmed, 1 to 80 code points. */
export const AgentNameText = Analytics.refinement(
	"AgentNameText",
	g.str.matchingWithin(
		g.regex(
			"^[^\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff](.{0,78}[^\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff])?$",
			"su"
		),
		320
	)
)
/** analytics-tickets vocabulary.ts:95: a ticket's position among all tickets, an int4 in [0, 2,147,483,646]. */
export const TicketPosition = Analytics.checkedRefinement("TicketPosition", g.int4, (n) =>
	g.between(n, g.integer(0n), g.integer(2_147_483_646n))
)

export const Window = Analytics.enumeration("Window", ["recent", "year"])
export const Subject = Analytics.enumeration("Subject", [
	"math",
	"reading",
	"language",
	"writing",
	"vocabulary",
	"science"
])
export const Grade = Analytics.enumeration("Grade", ["K", "1", "2", "3", "4", "5", "6", "7", "8"])
export const FormFamily = Analytics.unorderedEnumeration("FormFamily", [
	"nwea-map",
	"staar",
	"isee",
	"cbe",
	"sat-psat",
	"fluency",
	"placement-readiness",
	"alpha-internal",
	"year-numbered",
	"powerpath",
	"other"
])
export const HiddenEntity = Analytics.unorderedEnumeration("HiddenEntity", ["form", "item"])
export const CourseAppQuestion = Analytics.unorderedEnumeration("CourseAppQuestion", [
	"aligned",
	"placement",
	"gates",
	"pacing",
	"spaced",
	"remediation",
	"readiness",
	"retry"
])
export const AnswerValue = Analytics.unorderedEnumeration("AnswerValue", ["yes", "partly", "no"])
export const ReviewVerdict = Analytics.unorderedEnumeration("ReviewVerdict", [
	"flag",
	"good",
	"note"
])
export const QuestionOutcome = Analytics.unorderedEnumeration("QuestionOutcome", [
	"correct",
	"partial",
	"incorrect",
	"unscored"
])
export const TicketSubject = Analytics.unorderedEnumeration("TicketSubject", ["scope", "student"])
export const TicketOrigin = Analytics.unorderedEnumeration("TicketOrigin", ["signal", "filed"])
export const FileMediaType = Analytics.unorderedEnumeration("FileMediaType", [
	"image/png",
	"image/jpeg",
	"image/webp",
	"application/pdf",
	"text/csv",
	"text/plain"
])
export const SystemJob = Analytics.unorderedEnumeration("SystemJob", [
	"health-job",
	"dossier-writer"
])

/** analytics reviews.ts:35: who wrote a review, a person by Clerk id or a model and the rubric it read by. */
export const ReviewedBy = Analytics.sum("ReviewedBy", {
	person: { person: ClerkUser },
	model: { model: TrimmedText, rubric: TrimmedText }
})
/** analytics actors.ts:15: who acts on a ticket. */
export const ActorRef = Analytics.sum("ActorRef", {
	person: { person: ClerkUser },
	agent: { agent: AgentNameText },
	system: { job: SystemJob.one }
})

/** metis schema/src/session.ts:12: the signed-in person, the subject of the grant the request carries. */
export const Session = Analytics.claims("Session", { sub: ClerkUser }, g.claimsFrom.token)

/** analytics-warehouse generations.ts:61: a generation's publication. */
export const GenerationPublished = Analytics.relation(
	"GenerationPublished",
	{ generation: GenerationNumber, at: g.timestamp, standing: g.sha256 },
	["generation", "at"]
)
/** analytics-warehouse generations.ts:72: a generation whose rows were deleted. */
export const GenerationRetired = Analytics.relation(
	"GenerationRetired",
	{ generation: GenerationNumber, at: g.timestamp },
	["generation", "at"]
)
/**
 * analytics-warehouse generations.ts:54: the newest fact Silver held at a generation's reading, a row only where it
 * held one. metis holds microseconds and reads one past timestamptz's range as the epoch (reads.ts:66-73); here the
 * copy writes a timestamp, so such a value is the copy's refusal, never a read's branch.
 */
export const GenerationNewestFact = Analytics.relation(
	"GenerationNewestFact",
	{ generation: GenerationNumber, at: g.timestamp },
	["generation"]
)
/** analytics snapshots.ts:35. */
export const Snapshot = Analytics.relation(
	"Snapshot",
	{
		snapshot: g.sha256,
		generation: GenerationNumber,
		rules: g.sha256,
		answers: g.natural,
		dataThrough: g.date
	},
	["snapshot"]
)
/** analytics snapshots.ts:51. */
export const SnapshotPublished = Analytics.relation(
	"SnapshotPublished",
	{ snapshot: g.sha256, at: g.timestamp },
	["snapshot", "at"]
)
export const retiredWasPublished = Analytics.inclusion(
	"Retired generation was published",
	"disclosed",
	g.cols(GenerationRetired, "generation"),
	g.cols(GenerationPublished, "generation")
)
export const newestFactOfPublished = Analytics.inclusion(
	"Newest fact of a published generation",
	"disclosed",
	g.cols(GenerationNewestFact, "generation"),
	g.cols(GenerationPublished, "generation")
)
export const publishedSnapshot = Analytics.inclusion(
	"Published snapshot exists",
	"disclosed",
	g.cols(SnapshotPublished, "snapshot"),
	g.cols(Snapshot, "snapshot")
)

/** Each snapshot publication a strictly later one supersedes: two at one timestamp supersede neither. */
export const SupersededPublication = Analytics.derived(
	"SupersededPublication",
	{ snapshot: g.sha256, at: g.timestamp },
	["snapshot", "at"],
	(d) => {
		const p = d.atom(SnapshotPublished)
		const later = d.atom(SnapshotPublished)
		d.select(g.gt(later.at, p.at))
		return { snapshot: p.snapshot, at: p.at }
	}
)
/**
 * The generations the newest published snapshots read. metis's take(1) picks one of two snapshots published at one
 * timestamp arbitrarily; here both count, so a retirement never deletes a generation a page may read.
 */
export const NewestSnapshotRead = Analytics.derived(
	"NewestSnapshotRead",
	{ generation: GenerationNumber },
	["generation"],
	(d) => {
		const p = d.atom(SnapshotPublished)
		const s = d.atomOn(Snapshot, (f) => f.on("snapshot", p.snapshot))
		d.select(d.antijoin(SupersededPublication, (f) => f.on("snapshot", p.snapshot).on("at", p.at)))
		return { generation: s.generation }
	}
)
/**
 * Case 1, `retention`: every held published generation, newest publication first (one timestamp's by generation,
 * descending), and whether the newest published snapshot read it: what snapshot-retain keeps by, one statement.
 */
export const retention = Analytics.query("retention", (q) => {
	const p = q.atom(GenerationPublished)
	q.select(q.antijoin(GenerationRetired, (f) => f.on("generation", p.generation)))
	q.orderBy("at", "desc")
	q.orderBy("generation", "desc")
	return {
		generation: p.generation,
		at: p.at,
		read: q.semijoin(NewestSnapshotRead, (f) => f.on("generation", p.generation))
	}
})

/** analytics course-apps.ts:75: an app's answer to a question, by the signed-in person, at its call's timestamp. */
export const Answer = Analytics.relation(
	"Answer",
	{
		app: AppKey,
		question: CourseAppQuestion.one,
		at: g.transactionTime,
		value: AnswerValue.one,
		by: ClerkUser
	},
	["app", "question", "at"]
)

/**
 * Case 2, `newestGeneration`: the generation published last, the greater of two published at one timestamp. Exactly one:
 * before any publication the call is refused NotFound.
 */
export const newestGeneration = Analytics.queryOne("newestGeneration", (q) => {
	const p = q.atom(GenerationPublished)
	q.orderBy("at", "desc")
	q.orderBy("generation", "desc")
	q.take(1)
	return { generation: p.generation, at: p.at }
})
/** Case 2, `answersVersion`: how many answers there are, one row in every state, 0 before any. */
export const answersVersion = Analytics.queryOne("answersVersion", (q) => {
	q.atom(Answer)
	return { answers: q.count() }
})
/** Case 2, `snapshotPublished`: the publications of the snapshot a call names, none where it is unpublished. */
export const snapshotPublished = Analytics.query("snapshotPublished", (q) => {
	const snapshot = q.param("snapshot", g.sha256)
	const p = q.atomOn(SnapshotPublished, (f) => f.on("snapshot", snapshot))
	return { snapshot: p.snapshot, at: p.at }
})
/**
 * Case 2, `newestFactDay`: the local date in America/Chicago of a generation's newest fact, the day its windows end on
 * (learning-loop's chicagoDayOf): the fact's timestamp on Chicago's wall clock, as a date.
 */
export const newestFactDay = Analytics.query("newestFactDay", (q) => {
	const generation = q.param("generation", GenerationNumber)
	const n = q.atomOn(GenerationNewestFact, (f) => f.on("generation", generation))
	return {
		generation: n.generation,
		day: g.cast(g.date, g.compute("wall", n.at, g.text("America/Chicago")))
	}
})

/**
 * Where a question occurrence was issued. `timeback`: a question result of Timeback's OneSeeder results, as EduLLM's
 * Silver copies them, its identity the issuer's question_result_id. A native metis presentation (its attempt, its
 * item package, path and reference closure) is metis's to export; no case here reads one.
 */
export const QuestionSource = Analytics.unorderedEnumeration("QuestionSource", ["timeback"])
/** A question result's id as its issuer states it (OneSeeder's sourcedId); 256 bytes until the census bounds it. */
export const ResultId = Analytics.refinement("ResultId", g.str.bytes(256))
/**
 * How an occurrence's sitting is known, where its issuer states it (etl gold/foundations/sitting-questions.ts:62-86):
 * the result's own attempt counter agrees with the sitting's (`attemptMatch`), AlphaTest's review of the form names
 * the sitting graded (`reviewSitting`), or the question carries its reading session's id, which one article sitting
 * holds (`sessionSitting`).
 */
export const IssuerBinding = Analytics.unorderedEnumeration("IssuerBinding", [
	"attemptMatch",
	"reviewSitting",
	"sessionSitting"
])
/**
 * Why an occurrence's sitting is not known: Gold would take the latest sitting not after the answer (`clockOrder`, a
 * guess), its session has no article sitting (`sessionGroup`), or no sitting is a candidate (`noSitting`).
 */
export const UnattributedReason = Analytics.unorderedEnumeration("UnattributedReason", [
	"clockOrder",
	"sessionGroup",
	"noSitting"
])

const occurrence = {
	generation: GenerationNumber,
	source: QuestionSource.one,
	result: ResultId
} as const
const occurrenceKey = ["generation", "source", "result"] as const
/**
 * etl gold sitting-questions.ts:137 (`question_result_id`, one row a result): a question occurrence by its issuer and
 * its issuer's id. metis's copy discards the id and numbers repeats by their sorted values (analytics-copy script.ts:345,
 * rows.ts:533); two results of one question with the same values are two rows here, each its own id.
 */
export const QuestionOccurrence = Analytics.relation(
	"QuestionOccurrence",
	{
		...occurrence,
		user: g.sha256,
		question: g.sha256,
		outcome: QuestionOutcome.one,
		day: g.date
	},
	occurrenceKey
)
/** An occurrence's position in its form, where the line item states one. */
export const OccurrencePosition = Analytics.relation(
	"OccurrencePosition",
	{ ...occurrence, position: g.int4 },
	occurrenceKey
)
/** An occurrence's score, an exact decimal (rows.ts:55), where it has one. */
export const OccurrenceScore = Analytics.relation(
	"OccurrenceScore",
	{ ...occurrence, score: g.numeric },
	occurrenceKey
)
/** An occurrence's most score, a float4 (rows.ts:64), where its line item states one. */
export const OccurrenceScoreMax = Analytics.relation(
	"OccurrenceScoreMax",
	{ ...occurrence, scoreMax: g.float4 },
	occurrenceKey
)
/** The sitting an occurrence's issuer binds it to, and how. */
export const OccurrenceSitting = Analytics.relation(
	"OccurrenceSitting",
	{ ...occurrence, sitting: g.sha256, binding: IssuerBinding.one },
	occurrenceKey
)
/** An occurrence whose sitting no issuer states: counted, never guessed. */
export const OccurrenceUnattributed = Analytics.relation(
	"OccurrenceUnattributed",
	{ ...occurrence, reason: UnattributedReason.one },
	occurrenceKey
)
export const positionOfOccurrence = Analytics.inclusion(
	"Position of an occurrence",
	"disclosed",
	g.cols(OccurrencePosition, ...occurrenceKey),
	g.cols(QuestionOccurrence, ...occurrenceKey)
)
export const scoreOfOccurrence = Analytics.inclusion(
	"Score of an occurrence",
	"disclosed",
	g.cols(OccurrenceScore, ...occurrenceKey),
	g.cols(QuestionOccurrence, ...occurrenceKey)
)
export const scoreMaxOfOccurrence = Analytics.inclusion(
	"Most score of an occurrence",
	"disclosed",
	g.cols(OccurrenceScoreMax, ...occurrenceKey),
	g.cols(QuestionOccurrence, ...occurrenceKey)
)
export const sittingOfOccurrence = Analytics.inclusion(
	"Sitting of an occurrence",
	"disclosed",
	g.cols(OccurrenceSitting, ...occurrenceKey),
	g.cols(QuestionOccurrence, ...occurrenceKey)
)
export const unattributedOccurrence = Analytics.inclusion(
	"Unattributed occurrence",
	"disclosed",
	g.cols(OccurrenceUnattributed, ...occurrenceKey),
	g.cols(QuestionOccurrence, ...occurrenceKey)
)
/** An occurrence is attributed or unattributed, never both. */
export const attributedOrNot = Analytics.denial("Attributed or unattributed", "disclosed", (q) => {
	const s = q.atom(OccurrenceSitting)
	q.atomOn(OccurrenceUnattributed, (f) =>
		f.on("generation", s.generation).on("source", s.source).on("result", s.result)
	)
	return { generation: s.generation, source: s.source, result: s.result }
})
/** An occurrence is attributed or unattributed, never neither. */
export const attributedOrCounted = Analytics.denial(
	"Attributed or counted unattributed",
	"disclosed",
	(q) => {
		const o = q.atom(QuestionOccurrence)
		q.select(
			q.antijoin(OccurrenceSitting, (f) =>
				f.on("generation", o.generation).on("source", o.source).on("result", o.result)
			)
		)
		q.select(
			q.antijoin(OccurrenceUnattributed, (f) =>
				f.on("generation", o.generation).on("source", o.source).on("result", o.result)
			)
		)
		return { generation: o.generation, source: o.source, result: o.result }
	}
)

/** Case 3: each occurrence of the child's in a generation that its issuer binds to a sitting. */
export const sittingQuestions = Analytics.query("sittingQuestions", (q) => {
	const child = q.param("child", g.sha256)
	const generation = q.param("generation", GenerationNumber)
	const o = q.atomOn(QuestionOccurrence, (f) => f.on("generation", generation).on("user", child))
	const s = q.atomOn(OccurrenceSitting, (f) =>
		f.on("generation", o.generation).on("source", o.source).on("result", o.result)
	)
	return {
		user: o.user,
		sitting: s.sitting,
		binding: s.binding,
		question: o.question,
		source: o.source,
		result: o.result,
		outcome: o.outcome,
		day: o.day
	}
})
/** Case 3: each occurrence of the child's whose sitting no issuer states, and why. */
export const unattributedQuestions = Analytics.query("unattributedQuestions", (q) => {
	const child = q.param("child", g.sha256)
	const generation = q.param("generation", GenerationNumber)
	const o = q.atomOn(QuestionOccurrence, (f) => f.on("generation", generation).on("user", child))
	const u = q.atomOn(OccurrenceUnattributed, (f) =>
		f.on("generation", o.generation).on("source", o.source).on("result", o.result)
	)
	return {
		user: o.user,
		question: o.question,
		source: o.source,
		result: o.result,
		reason: u.reason
	}
})
/** Case 3: how many of the child's occurrences are unattributed, one row, 0 where none is. */
export const unattributedCount = Analytics.queryOne("unattributedCount", (q) => {
	const child = q.param("child", g.sha256)
	const generation = q.param("generation", GenerationNumber)
	const o = q.atomOn(QuestionOccurrence, (f) => f.on("generation", generation).on("user", child))
	q.atomOn(OccurrenceUnattributed, (f) =>
		f.on("generation", o.generation).on("source", o.source).on("result", o.result)
	)
	return { unattributed: q.count() }
})
/** Case 3: each scored occurrence of the child's and its exact score. */
export const scoredQuestions = Analytics.query("scoredQuestions", (q) => {
	const child = q.param("child", g.sha256)
	const generation = q.param("generation", GenerationNumber)
	const o = q.atomOn(QuestionOccurrence, (f) => f.on("generation", generation).on("user", child))
	const s = q.atomOn(OccurrenceScore, (f) =>
		f.on("generation", o.generation).on("source", o.source).on("result", o.result)
	)
	return { user: o.user, question: o.question, source: o.source, result: o.result, score: s.score }
})
/** Case 3: each occurrence of the child's Gold scored none of, its own read. */
export const unscoredQuestions = Analytics.query("unscoredQuestions", (q) => {
	const child = q.param("child", g.sha256)
	const generation = q.param("generation", GenerationNumber)
	const o = q.atomOn(QuestionOccurrence, (f) => f.on("generation", generation).on("user", child))
	q.select(
		q.antijoin(OccurrenceScore, (f) =>
			f.on("generation", o.generation).on("source", o.source).on("result", o.result)
		)
	)
	return { user: o.user, question: o.question, source: o.source, result: o.result }
})
/** Case 3: each occurrence's most score. */
export const questionScoreMaxes = Analytics.query("questionScoreMaxes", (q) => {
	const child = q.param("child", g.sha256)
	const generation = q.param("generation", GenerationNumber)
	const o = q.atomOn(QuestionOccurrence, (f) => f.on("generation", generation).on("user", child))
	const m = q.atomOn(OccurrenceScoreMax, (f) =>
		f.on("generation", o.generation).on("source", o.source).on("result", o.result)
	)
	return {
		user: o.user,
		question: o.question,
		source: o.source,
		result: o.result,
		scoreMax: m.scoreMax
	}
})
/** Case 3: each sitting's exact score total over its attributed scored occurrences, and how many those are. */
export const sittingScoreTotals = Analytics.query("sittingScoreTotals", (q) => {
	const child = q.param("child", g.sha256)
	const generation = q.param("generation", GenerationNumber)
	const o = q.atomOn(QuestionOccurrence, (f) => f.on("generation", generation).on("user", child))
	const s = q.atomOn(OccurrenceSitting, (f) =>
		f.on("generation", o.generation).on("source", o.source).on("result", o.result)
	)
	const sc = q.atomOn(OccurrenceScore, (f) =>
		f.on("generation", o.generation).on("source", o.source).on("result", o.result)
	)
	return { user: o.user, sitting: s.sitting, total: q.sum(sc.score), occurrences: q.count() }
})

/** analytics-protocol thresholds.ts:181, decision D6: the fewest students a shown share stands on. */
export const SMALL_N = 30n

/** analytics assessments.ts:19: a form a snapshot shows, of at least SMALL_N students. */
export const Form = Analytics.relation(
	"Form",
	{
		snapshot: g.sha256,
		form: g.sha256,
		window: Window.one,
		subject: Subject.one,
		grade: Grade.one,
		family: FormFamily.one,
		sittings: g.int4,
		passedSittings: g.int4,
		students: g.int4,
		passedTestCoverage: g.float8
	},
	["snapshot", "form", "window"]
)
/** assessments.ts:88: an item a snapshot shows, of at least SMALL_N students, held to no Form row (its layer module line 321). */
export const Item = Analytics.relation(
	"Item",
	{
		snapshot: g.sha256,
		form: g.sha256,
		question: g.sha256,
		window: Window.one,
		position: g.int2,
		scored: g.int4,
		students: g.int4,
		pValue: g.float8
	},
	["snapshot", "form", "question", "window"]
)
/** assessments.ts:117: how many forms or items of a window were withheld; no row means none were. */
export const Hidden = Analytics.relation(
	"Hidden",
	{ snapshot: g.sha256, entity: HiddenEntity.one, window: Window.one, count: g.int4 },
	["snapshot", "entity", "window"]
)
export const formOfSnapshot = Analytics.inclusion(
	"Form of a snapshot",
	"disclosed",
	g.cols(Form, "snapshot"),
	g.cols(Snapshot, "snapshot")
)
export const itemOfSnapshot = Analytics.inclusion(
	"Item of a snapshot",
	"disclosed",
	g.cols(Item, "snapshot"),
	g.cols(Snapshot, "snapshot")
)
export const hiddenOfSnapshot = Analytics.inclusion(
	"Hidden of a snapshot",
	"disclosed",
	g.cols(Hidden, "snapshot"),
	g.cols(Snapshot, "snapshot")
)
/** The layer module, line 295. */
export const formStudentsCounted = Analytics.tupleConstraint(
	"FormStudentsCounted",
	"disclosed",
	Form,
	(f) => g.ge(f.students, g.integer(SMALL_N))
)
/** The layer module, line 322. */
export const itemStudentsCounted = Analytics.tupleConstraint(
	"ItemStudentsCounted",
	"disclosed",
	Item,
	(i) => g.ge(i.students, g.integer(SMALL_N))
)
/** The layer module, line 326. */
export const hiddenCountsSome = Analytics.tupleConstraint(
	"HiddenCountsSome",
	"disclosed",
	Hidden,
	(h) => g.ge(h.count, g.integer(1n))
)
/** Case 4: a snapshot's forms. */
export const forms = Analytics.query("forms", (q) => {
	const snapshot = q.param("snapshot", g.sha256)
	const f = q.atomOn(Form, (b) => b.on("snapshot", snapshot))
	return { form: f.form, window: f.window, students: f.students }
})
/** Case 4: a snapshot's items. */
export const items = Analytics.query("items", (q) => {
	const snapshot = q.param("snapshot", g.sha256)
	const i = q.atomOn(Item, (b) => b.on("snapshot", snapshot))
	return { form: i.form, question: i.question, window: i.window, students: i.students }
})
/** Case 4: a snapshot's withheld counts. */
export const hidden = Analytics.query("hidden", (q) => {
	const snapshot = q.param("snapshot", g.sha256)
	const h = q.atomOn(Hidden, (b) => b.on("snapshot", snapshot))
	return { entity: h.entity, window: h.window, count: h.count }
})

/**
 * metis notes.ts:20: an answer's note, keyed by its answer's timestamp itself (metis keys it by a generated int8 of
 * microseconds, notes.ts:7-9); both are stamped by the one call that writes them, so they join on the timestamp.
 */
export const AnswerNote = Analytics.relation(
	"AnswerNote",
	{ app: AppKey, question: CourseAppQuestion.one, at: g.transactionTime, note: AnswerNoteText },
	["app", "question", "at"]
)
/** analytics reviews.ts:44 (what it reads, ReviewedTarget, is not this case's). */
export const AssessmentReview = Analytics.relation(
	"AssessmentReview",
	{ target: g.sha256, at: g.transactionTime, author: ReviewedBy, verdict: ReviewVerdict.one },
	["target", "at"]
)
/** notes.ts:38: what a review says beside its verdict, exactly one a review. */
export const ReviewNote = Analytics.relation(
	"ReviewNote",
	{ target: g.sha256, at: g.transactionTime, note: ReviewNoteText },
	["target", "at"]
)
export const noteOfAnswer = Analytics.inclusion(
	"Note of an answer",
	"disclosed",
	g.cols(AnswerNote, "app", "question", "at"),
	g.cols(Answer, "app", "question", "at")
)
export const noteOfReview = Analytics.inclusion(
	"Note of a review",
	"disclosed",
	g.cols(ReviewNote, "target", "at"),
	g.cols(AssessmentReview, "target", "at")
)
/** metis leaves every review's having its note to the review's writers (notes.ts:33-36); this states it. */
export const reviewHasNote = Analytics.inclusion(
	"Review has its note",
	"disclosed",
	g.cols(AssessmentReview, "target", "at"),
	g.cols(ReviewNote, "target", "at")
)
/** Case 5: each answer of an app that has a note, joined to it on (app, question, at). */
export const answersNoted = Analytics.query("answersNoted", (q) => {
	const app = q.param("app", AppKey)
	const a = q.atomOn(Answer, (f) => f.on("app", app))
	const n = q.atomOn(AnswerNote, (f) =>
		f.on("app", a.app).on("question", a.question).on("at", a.at)
	)
	return { app: a.app, question: a.question, at: a.at, value: a.value, by: a.by, note: n.note }
})
/** Case 5: each answer of an app with no note, its own read. */
export const answersUnnoted = Analytics.query("answersUnnoted", (q) => {
	const app = q.param("app", AppKey)
	const a = q.atomOn(Answer, (f) => f.on("app", app))
	q.select(
		q.antijoin(AnswerNote, (f) => f.on("app", a.app).on("question", a.question).on("at", a.at))
	)
	return { app: a.app, question: a.question, at: a.at, value: a.value, by: a.by }
})
/** Case 5, the seeding login module line 47: each review of a target with its note, joined on (target, at). */
export const reviewsWithNotes = Analytics.query("reviewsWithNotes", (q) => {
	const target = q.param("target", g.sha256)
	const r = q.atomOn(AssessmentReview, (f) => f.on("target", target))
	const n = q.atomOn(ReviewNote, (f) => f.on("target", r.target).on("at", r.at))
	return { target: r.target, at: r.at, author: r.author, verdict: r.verdict, note: n.note }
})

/** analytics-tickets, the ticket history module line 48. */
export const Ticket = Analytics.relation(
	"Ticket",
	{ ticket: TicketPosition, subject: TicketSubject.one, origin: TicketOrigin.one },
	["ticket"]
)
/** The ticket history module line 198: a file attached to a ticket, at the position of the event that added it. */
export const TicketFile = Analytics.relation(
	"TicketFile",
	{
		ticket: TicketPosition,
		position: g.natural,
		digest: g.sha256,
		mediaType: FileMediaType.one,
		bytes: g.int4
	},
	["ticket", "position"]
)
/** staff-login.ts:1866 actingAny: the actor a signed-in person acts on tickets as. */
export const Acting = Analytics.relation("Acting", { sub: ClerkUser, actor: ActorRef }, ["sub"])
/** The ticket history module line 303: one release of a ticket's data to an actor, at its call's timestamp; every read its own. */
export const TicketRead = Analytics.relation(
	"TicketRead",
	{ ticket: TicketPosition, actor: ActorRef, at: g.transactionTime },
	["ticket", "actor", "at"]
)
/** The ticket history module line 312: the attached file a read released. */
export const TicketReadFile = Analytics.relation(
	"TicketReadFile",
	{ ticket: TicketPosition, actor: ActorRef, at: g.transactionTime, file: g.natural },
	["ticket", "actor", "at"]
)
export const fileOfTicket = Analytics.inclusion(
	"File of a ticket",
	"disclosed",
	g.cols(TicketFile, "ticket"),
	g.cols(Ticket, "ticket")
)
export const readOfTicket = Analytics.inclusion(
	"Read of a ticket",
	"disclosed",
	g.cols(TicketRead, "ticket"),
	g.cols(Ticket, "ticket")
)
export const fileReadIsARead = Analytics.inclusion(
	"File read is a read",
	"disclosed",
	g.cols(TicketReadFile, "ticket", "actor", "at"),
	g.cols(TicketRead, "ticket", "actor", "at")
)
export const fileReadIsTheTicketsFile = Analytics.inclusion(
	"File read is the ticket's file",
	"disclosed",
	g.cols(TicketReadFile, "ticket", "file"),
	g.cols(TicketFile, "ticket", "position")
)
/** Case 6: every read of a ticket, the second of one file included. */
export const ticketReads = Analytics.query("ticketReads", (q) => {
	const ticket = q.param("ticket", TicketPosition)
	const r = q.atomOn(TicketRead, (f) => f.on("ticket", ticket))
	return { ticket: r.ticket, actor: r.actor, at: r.at }
})
/** Case 6: every file read of a ticket, joined to its read on (ticket, actor, at) and to the file it released. */
export const ticketFileReads = Analytics.query("ticketFileReads", (q) => {
	const ticket = q.param("ticket", TicketPosition)
	const rf = q.atomOn(TicketReadFile, (f) => f.on("ticket", ticket))
	const r = q.atomOn(TicketRead, (f) =>
		f.on("ticket", rf.ticket).on("actor", rf.actor).on("at", rf.at)
	)
	const e = q.atomOn(TicketFile, (f) => f.on("ticket", rf.ticket).on("position", rf.file))
	return {
		ticket: r.ticket,
		actor: r.actor,
		at: r.at,
		file: rf.file,
		digest: e.digest,
		mediaType: e.mediaType,
		bytes: e.bytes
	}
})

/** The copy's load of a generation's publication, retirement and newest fact (analytics-copy's publish and retire). */
export const loadGenerations = Analytics.updateProgram(
	"loadGenerations",
	"load",
	(u) => [
		u.insert(GenerationPublished).fromInput("published"),
		u.insert(GenerationRetired).fromInput("retired"),
		u.insert(GenerationNewestFact).fromInput("newestFacts")
	],
	[]
)
/** The copy's load of a chunk of question occurrences, each with its sidecars and its attribution. */
export const loadSittingQuestions = Analytics.updateProgram(
	"loadSittingQuestions",
	"load",
	(u) => [
		u.insert(QuestionOccurrence).fromInput("occurrences"),
		u.insert(OccurrencePosition).fromInput("positions"),
		u.insert(OccurrenceScore).fromInput("scores"),
		u.insert(OccurrenceScoreMax).fromInput("scoreMaxes"),
		u.insert(OccurrenceSitting).fromInput("sittings"),
		u.insert(OccurrenceUnattributed).fromInput("unattributed")
	],
	[]
)
/** The refresh's snapshots, written before their publication. */
export const writeSnapshots = Analytics.updateProgram(
	"writeSnapshots",
	"call",
	(u) => [u.insert(Snapshot).fromInput("snapshots")],
	[]
)
/** The refresh's publication of snapshots once every family has written. */
export const publishSnapshots = Analytics.updateProgram(
	"publishSnapshots",
	"call",
	(u) => [u.insert(SnapshotPublished).fromInput("published")],
	[]
)
/** The refresh's family acts' writes, one relation a call, so each constraint is enforced on its own. */
export const writeForms = Analytics.updateProgram(
	"writeForms",
	"call",
	(u) => [u.insert(Form).fromInput("forms")],
	[]
)
export const writeItems = Analytics.updateProgram(
	"writeItems",
	"call",
	(u) => [u.insert(Item).fromInput("items")],
	[]
)
export const writeHidden = Analytics.updateProgram(
	"writeHidden",
	"call",
	(u) => [u.insert(Hidden).fromInput("hidden")],
	[]
)
/** staff-login.ts:2755 `answer`: an answer by the signed-in person, with no note. */
export const answer = Analytics.updateProgram(
	"answer",
	"call",
	(u) => {
		const app = u.param("app", AppKey)
		const question = u.param("question", CourseAppQuestion.one)
		const value = u.param("value", AnswerValue.one)
		return [
			u.insert(Answer).fromQuery((q) => ({
				app,
				question,
				value,
				by: q.claim(Session, "sub")
			}))
		]
	},
	[]
)
/** staff-login.ts:2806 `answerNoted`: an answer by the signed-in person and its note, at the call's one timestamp. */
export const answerNoted = Analytics.updateProgram(
	"answerNoted",
	"call",
	(u) => {
		const app = u.param("app", AppKey)
		const question = u.param("question", CourseAppQuestion.one)
		const value = u.param("value", AnswerValue.one)
		const note = u.param("note", AnswerNoteText)
		return [
			u.insert(Answer).fromQuery((q) => ({
				app,
				question,
				value,
				by: q.claim(Session, "sub")
			})),
			u.insert(AnswerNote).fromQuery(() => ({ app, question, note }))
		]
	},
	[]
)
/** The seeding login module line 101, `seedReview`: a review of any author with its note, as the seeder's import writes it. */
export const seedReview = Analytics.updateProgram(
	"seedReview",
	"call",
	(u) => [u.insert(AssessmentReview).fromInput("review"), u.insert(ReviewNote).fromInput("note")],
	[]
)
/** The seeder's tickets, their attached files and who each signed-in person acts as. */
export const seedTickets = Analytics.updateProgram(
	"seedTickets",
	"call",
	(u) => [
		u.insert(Ticket).fromInput("tickets"),
		u.insert(TicketFile).fromInput("files"),
		u.insert(Acting).fromInput("acting")
	],
	[]
)
/**
 * staff-login.ts:1858 `readFile`: the read record and its file sidecar of one file of a ticket, by the actor the
 * signed-in person acts as, both at the call's one timestamp, written before any byte leaves. A position that is no file
 * of the ticket writes nothing.
 */
export const readFile = Analytics.updateProgram(
	"readFile",
	"call",
	(u) => {
		const ticket = u.param("ticket", TicketPosition)
		const file = u.param("file", g.natural)
		return [
			u.insert(TicketRead).fromQuery((q) => {
				const a = q.atomOn(Acting, (f) => f.on("sub", q.claim(Session, "sub")))
				q.atomOn(TicketFile, (f) => f.on("ticket", ticket).on("position", file))
				return { ticket, actor: a.actor }
			}),
			u.insert(TicketReadFile).fromQuery((q) => {
				const a = q.atomOn(Acting, (f) => f.on("sub", q.claim(Session, "sub")))
				q.atomOn(TicketFile, (f) => f.on("ticket", ticket).on("position", file))
				return { ticket, actor: a.actor, file }
			})
		]
	},
	[]
)

/** The copy: it loads the warehouse's generations and sitting questions, and reads them back per learner. */
export const Copy = Analytics.principal(
	"Copy",
	[],
	[
		sittingQuestions,
		unattributedQuestions,
		unattributedCount,
		scoredQuestions,
		unscoredQuestions,
		questionScoreMaxes,
		sittingScoreTotals
	],
	[loadGenerations, loadSittingQuestions],
	[],
	[]
)
/** The operator's retention (metis's keeper). */
export const Keeper = Analytics.principal("Keeper", [], [retention], [], [], [])
/** The refresh's acts. */
export const Flows = Analytics.principal(
	"Flows",
	[],
	[newestGeneration, answersVersion, snapshotPublished, newestFactDay, forms, items, hidden],
	[writeSnapshots, publishSnapshots, writeForms, writeItems, writeHidden],
	[],
	[]
)
/** The staff, as the signed-in person. */
export const Staff = Analytics.principal(
	"Staff",
	[Session],
	[answersNoted, answersUnnoted, reviewsWithNotes, ticketReads, ticketFileReads],
	[answer, answerNoted, readFile],
	[],
	[]
)
/** The seeder's import and seeding. */
export const Seeder = Analytics.principal("Seeder", [], [], [seedReview, seedTickets], [], [])

export const copyReadsOccurrence = Analytics.readPolicy(
	Copy,
	QuestionOccurrence,
	["generation", "source", "result", "user", "question", "outcome", "day"],
	g.allTuples
)
export const copyReadsScore = Analytics.readPolicy(
	Copy,
	OccurrenceScore,
	["generation", "source", "result", "score"],
	g.allTuples
)
export const copyReadsScoreMax = Analytics.readPolicy(
	Copy,
	OccurrenceScoreMax,
	["generation", "source", "result", "scoreMax"],
	g.allTuples
)
export const copyReadsSitting = Analytics.readPolicy(
	Copy,
	OccurrenceSitting,
	["generation", "source", "result", "sitting", "binding"],
	g.allTuples
)
export const copyReadsUnattributed = Analytics.readPolicy(
	Copy,
	OccurrenceUnattributed,
	["generation", "source", "result", "reason"],
	g.allTuples
)
export const copyInsertsPublished = Analytics.insertPolicy(Copy, GenerationPublished, g.allTuples)
export const copyInsertsRetired = Analytics.insertPolicy(Copy, GenerationRetired, g.allTuples)
export const copyInsertsNewestFact = Analytics.insertPolicy(Copy, GenerationNewestFact, g.allTuples)
export const copyInsertsOccurrence = Analytics.insertPolicy(Copy, QuestionOccurrence, g.allTuples)
export const copyInsertsPosition = Analytics.insertPolicy(Copy, OccurrencePosition, g.allTuples)
export const copyInsertsScore = Analytics.insertPolicy(Copy, OccurrenceScore, g.allTuples)
export const copyInsertsScoreMax = Analytics.insertPolicy(Copy, OccurrenceScoreMax, g.allTuples)
export const copyInsertsSitting = Analytics.insertPolicy(Copy, OccurrenceSitting, g.allTuples)
export const copyInsertsUnattributed = Analytics.insertPolicy(
	Copy,
	OccurrenceUnattributed,
	g.allTuples
)
export const keeperReadsPublished = Analytics.readPolicy(
	Keeper,
	GenerationPublished,
	["generation", "at", "standing"],
	g.allTuples
)
export const keeperReadsRetired = Analytics.readPolicy(
	Keeper,
	GenerationRetired,
	["generation", "at"],
	g.allTuples
)
export const keeperReadsNewest = Analytics.readPolicy(
	Keeper,
	NewestSnapshotRead,
	["generation"],
	g.allTuples
)
export const flowsReadsPublished = Analytics.readPolicy(
	Flows,
	GenerationPublished,
	["generation", "at", "standing"],
	g.allTuples
)
export const flowsReadsNewestFact = Analytics.readPolicy(
	Flows,
	GenerationNewestFact,
	["generation", "at"],
	g.allTuples
)
export const flowsReadsAnswer = Analytics.readPolicy(
	Flows,
	Answer,
	["app", "question", "at", "value", "by"],
	g.allTuples
)
export const flowsReadsSnapshotPublished = Analytics.readPolicy(
	Flows,
	SnapshotPublished,
	["snapshot", "at"],
	g.allTuples
)
export const flowsReadsForm = Analytics.readPolicy(
	Flows,
	Form,
	["snapshot", "form", "window", "students"],
	g.allTuples
)
export const flowsReadsItem = Analytics.readPolicy(
	Flows,
	Item,
	["snapshot", "form", "question", "window", "students"],
	g.allTuples
)
export const flowsReadsHidden = Analytics.readPolicy(
	Flows,
	Hidden,
	["snapshot", "entity", "window", "count"],
	g.allTuples
)
export const flowsInsertsSnapshot = Analytics.insertPolicy(Flows, Snapshot, g.allTuples)
export const flowsInsertsSnapshotPublished = Analytics.insertPolicy(
	Flows,
	SnapshotPublished,
	g.allTuples
)
export const flowsInsertsForm = Analytics.insertPolicy(Flows, Form, g.allTuples)
export const flowsInsertsItem = Analytics.insertPolicy(Flows, Item, g.allTuples)
export const flowsInsertsHidden = Analytics.insertPolicy(Flows, Hidden, g.allTuples)
export const staffReadsAnswer = Analytics.readPolicy(
	Staff,
	Answer,
	["app", "question", "at", "value", "by"],
	g.allTuples
)
export const staffReadsAnswerNote = Analytics.readPolicy(
	Staff,
	AnswerNote,
	["app", "question", "at", "note"],
	g.allTuples
)
export const staffReadsReview = Analytics.readPolicy(
	Staff,
	AssessmentReview,
	["target", "at", "author", "verdict"],
	g.allTuples
)
export const staffReadsReviewNote = Analytics.readPolicy(
	Staff,
	ReviewNote,
	["target", "at", "note"],
	g.allTuples
)
export const staffReadsActing = Analytics.readPolicy(
	Staff,
	Acting,
	["sub", "actor"],
	g.tuplesWhere((row, p) => g.eq(row.sub, p.claim(Session, "sub")))
)
export const staffReadsFile = Analytics.readPolicy(
	Staff,
	TicketFile,
	["ticket", "position", "digest", "mediaType", "bytes"],
	g.allTuples
)
export const staffReadsTicketRead = Analytics.readPolicy(
	Staff,
	TicketRead,
	["ticket", "actor", "at"],
	g.allTuples
)
export const staffReadsTicketReadFile = Analytics.readPolicy(
	Staff,
	TicketReadFile,
	["ticket", "actor", "at", "file"],
	g.allTuples
)
export const staffInsertsAnswer = Analytics.insertPolicy(
	Staff,
	Answer,
	g.tuplesWhere((row, p) => g.eq(row.by, p.claim(Session, "sub")))
)
export const staffInsertsAnswerNote = Analytics.insertPolicy(Staff, AnswerNote, g.allTuples)
export const staffInsertsTicketRead = Analytics.insertPolicy(Staff, TicketRead, g.allTuples)
export const staffInsertsTicketReadFile = Analytics.insertPolicy(Staff, TicketReadFile, g.allTuples)
export const seederInsertsReview = Analytics.insertPolicy(Seeder, AssessmentReview, g.allTuples)
export const seederInsertsReviewNote = Analytics.insertPolicy(Seeder, ReviewNote, g.allTuples)
export const seederInsertsTicket = Analytics.insertPolicy(Seeder, Ticket, g.allTuples)
export const seederInsertsFile = Analytics.insertPolicy(Seeder, TicketFile, g.allTuples)
export const seederInsertsActing = Analytics.insertPolicy(Seeder, Acting, g.allTuples)

export const AnalyticsCopy = Analytics.loginRole("analytics_copy", [Copy], 1, 60_000)
export const AnalyticsRetention = Analytics.loginRole("analytics_retention", [Keeper], 1, 1_000)
export const AnalyticsFlows = Analytics.loginRole("analytics_flows", [Flows], 1, 1_000)
export const AnalyticsStaff = Analytics.loginRole("analytics_staff", [Staff], 1, 1_000)
export const AnalyticsSeeder = Analytics.loginRole("analytics_seeder", [Seeder], 1, 1_000)
