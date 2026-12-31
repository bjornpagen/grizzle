/**
 * A write admission (`g.admitsWrites`), held by the type checker: a condition over one tuple of its relation and the
 * claims, stated among its principal's policies. Each `@ts-expect-error` states an admission tsc must refuse (an unused
 * directive is itself an error, so an API that loosened would fail the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Email = g.refinement("Email", g.str.bytes(254))
const OtherId = g.refinement("OtherId", g.str.bytes(254))
const Session = g.claims("Session", { email: Email, other: OtherId }, g.fromToken)
const Member = g.relation("Member", { email: Email, active: g.bool }, (m) => [m.email])

/** The standing row of the caller. */
export const standing = g.policy(
	Member,
	g.admitsWrites((m) => g.and(g.eq(m.email, Session.claim.email), m.active))
)

export const foreignColumn = g.policy(
	Member,
	// @ts-expect-error the admission reads its relation's attributes alone
	g.admitsWrites((m) => m.absent)
)

export const noCondition = g.policy(
	Member,
	// @ts-expect-error an admission is a condition, never a value
	g.admitsWrites((m) => m.email)
)

export const otherRefinement = g.policy(
	Member,
	// @ts-expect-error a key is compared with the claim of its own refinement
	g.admitsWrites((m) => g.eq(m.email, Session.claim.other))
)
