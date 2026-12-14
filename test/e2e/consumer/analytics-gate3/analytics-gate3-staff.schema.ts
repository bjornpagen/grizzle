import * as g from "@bjornpagen/grizzle-schema"
/**
 * Case 5's staff review (metis analytics/src/staff-login.ts:2830-2870 `review`): a person's review by the signed-in staff
 * member, its author the sum value `person` made from the session's subject, then its note at the review's timestamp.
 * Its own module and configuration (staff.config.ts), so the one call next's schema API lacks holds no other case.
 *
 * NOT ON NEXT: a sum value made from its arm's attributes, `ReviewedBy.make(arm, attributes)` (Desc's `sumMake` has no
 * schema API constructor; NEXT-API with C-DATA). Until it lands this module neither type-checks nor describes.
 */
import {
	Analytics,
	AssessmentReview,
	ReviewedBy,
	ReviewNote,
	ReviewNoteText,
	ReviewVerdict,
	Session
} from "./analytics-gate3.schema.ts"

/** staff-login.ts:2836: the review, then its note, at the call's one timestamp. */
export const staffReview = Analytics.updateProgram(
	"staffReview",
	"call",
	(u) => {
		const target = u.param("target", g.sha256)
		const verdict = u.param("verdict", ReviewVerdict.one)
		const note = u.param("note", ReviewNoteText)
		return [
			u.insert(AssessmentReview).fromQuery((q) => ({
				target,
				author: ReviewedBy.make("person", { person: q.claim(Session, "sub") }),
				verdict
			})),
			u.insert(ReviewNote).fromQuery(() => ({ target, note }))
		]
	},
	[]
)
/** The staff member reviewing, as the signed-in person. */
export const Reviewer = Analytics.principal("Reviewer", [Session], [], [staffReview], [], [])
export const reviewerInsertsReview = Analytics.insertPolicy(
	Reviewer,
	AssessmentReview,
	g.tuplesWhere((row, p) =>
		g.eq(row.author, ReviewedBy.make("person", { person: p.claim(Session, "sub") }))
	)
)
export const reviewerInsertsNote = Analytics.insertPolicy(Reviewer, ReviewNote, g.allTuples)
export const AnalyticsReviewer = Analytics.loginRole("analytics_reviewer", [Reviewer], 1, 1_000)
