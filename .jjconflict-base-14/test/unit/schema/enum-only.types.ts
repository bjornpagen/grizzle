/**
 * An enumerated type narrowed to some of its values (`E.only([...])`), held by the type checker: an attribute of it
 * binds a literal among them; each `@ts-expect-error` states what tsc must refuse (an unused directive is an error).
 */

import * as g from "@bjornpagen/grizzle-schema"

const StaffRole = g.enumeration("StaffRole", ["admin", "editor"])
const Admin = g.relation("Admin", { id: g.int8, role: StaffRole.only(["admin"]) }, (a) => [a.id])
const L = g.schema("Staff", [Admin], [])

export const admins = g.query("admins", L).rule((r) => {
	const { a } = r.vars({ a: Admin })
	return r.atom(Admin, { id: a.id, role: "admin" }).project({ id: a.id })
})

/** A value the narrowed type does not hold. */
export const refusedOutside = g.query("editors", L).rule((r) => {
	const { a } = r.vars({ a: Admin })
	// @ts-expect-error Admin's role is admin alone
	return r.atom(Admin, { id: a.id, role: "editor" }).project({ id: a.id })
})

// @ts-expect-error owner is no value of StaffRole
export const refusedNoSuchValue = StaffRole.only(["owner"])
