/**
 * A claims sum's arms, held by the type checker: `g.claims(name, g.arms({...}), source)` reads every attribute any arm
 * carries as `claim.<attribute>`, at its one type, and no other: an attribute of no arm is refused (an unused
 * `@ts-expect-error` is itself an error, so an API that loosened would fail the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const UserId = g.refinement("UserId", g.str.bytes(64))
const Email = g.refinement("Email", g.str.bytes(254))

/** A session: verified, its email beside its subject, or unverified, its subject alone (Verified decoded first). */
export const Session = g.claims(
	"Session",
	g.arms({ Verified: { sub: UserId, email: Email }, Unverified: { sub: UserId } }),
	g.fromToken
)

export const sub = Session.claim.sub
export const email = Session.claim.email

// @ts-expect-error an attribute no arm carries
export const phone = Session.claim.phone
