/**
 * One slot of an append-only numbering an installation's history holds, whose position is its number: the live name it
 * gives, or the hole a removed name left, which no name takes again. A roster's codes are its handles' (ir/cells.ts
 * RosterCodes), and an installation's lock classes its lock kinds' (core/certificate.ts LockClasses).
 */
export type CodeSlot =
	| { readonly kind: "live"; readonly handle: string }
	| { readonly kind: "hole" }
