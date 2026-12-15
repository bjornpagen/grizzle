/**
 * A claims sum's role decodes the tagged union of its arms (compiler/test/lower/fixtures/claims-arms.desc: Session is
 * Verified { sub, email } or Unverified { sub }), decided once by its generated decoder: a claim one arm alone carries
 * is read only once the arm is narrowed, and no member of the claims is maybe. The bug it holds: a sum role's claims
 * typed as one flat record, `email` required, false for every Unverified caller.
 */

import type { staff$member$Claims } from "#lower-golden/claims-arms/web.schema.g.ts"

declare const claims: staff$member$Claims

/** A claim every arm carries reads as itself. */
export const sub: string = claims.Session__sub

/** A claim of one arm reads once its arm is narrowed. */
export const narrowed: string = claims.tag === "Verified" ? claims.Session__email : "unverified"

/** The email a claims value that carries one reads: only the Verified arm does. */
const emailOf = (verified: { readonly Session__email: string }): string => verified.Session__email

/** The bug: an Unverified caller holds no email, so reading it unnarrowed does not type-check. */
// @ts-expect-error -- `Session__email` is carried by the Verified arm alone
export const unnarrowed: string = emailOf(claims)
