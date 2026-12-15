/**
 * `g.holdsArm(claims, arm)`, held by the type checker: `arm` is one of a claims sum's arm names, and a product, of no
 * arm, takes none (an unused `@ts-expect-error` is itself an error, so an API that loosened would fail the typecheck).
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

/** A product's claims: one tuple, no arm. */
export const Org = g.claims("Org", { id: UserId }, g.fromToken)

export const verified: g.Expr<g.Prim<"bool">, never> = g.holdsArm(Session, "Verified")
export const unverified: g.Expr<g.Prim<"bool">, never> = g.holdsArm(Session, "Unverified")

// @ts-expect-error an arm the sum does not declare
export const misspelt = g.holdsArm(Session, "Verifed")

// @ts-expect-error a product holds no arm
export const productArm = g.holdsArm(Org, "Verified")
