/**
 * What hidden-unit-claims.test.ts reads: a coach's role whose claims bind the Learner unit at the children a grant gives
 * the session's user, over a stored relation of each learner's links, read whole or at a place.
 *
 * Link sits in the unit of its child, keyed by (child, at) and by at alone too, so a link's place determines its child.
 * Linked is each link of a target at least 0 (a selection, so no copy of Link): by its child, place and target, its head
 * delivering its unit; or by its place and target alone, its head hiding its unit, which Link's key on at determines, so
 * its table holds the child beside its head (analysis/theory/unit.ts HiddenUnit), the shape of metis's DashboardEntry.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	context,
	derived,
	key,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"

/** Whether Linked's head delivers its unit, the child, or hides it. */
export type Head = "delivers its unit" | "hides its unit"
/** How the coach reads Linked: every row it holds, or the row at one place. */
export type Read = "whole" | "at a place"

/** A case: the head and the read. */
interface HiddenCase {
	readonly head: Head
	readonly read: Read
}

/** A case of the property. */
export const hiddenCaseGen: Gen<HiddenCase> = (s) => ({
	head: s.draw(element<Head>(["delivers its unit", "hides its unit"])),
	read: s.draw(element<Read>(["whole", "at a place"]))
})

/** The stored relation's name. */
export const linkedName = "Linked"

const Name = str.regex("^[a-z]{1,8}$")
const CoachOf = relation("CoachOf", { coach: Name, child: Name }, ["coach", "child"])
const Link = relation("Link", { child: Name, at: int4, to: int4 }, ["child", "at"])
const base = schema(
	"HiddenUnitClaims",
	[CoachOf, Link],
	[unit("Learner", { child: Name }, "keyed"), key(on(Link, "at"))]
)
const Session = context.claims("Session", { sub: Name })

/** Linked, its head delivering or hiding the child. */
const linkedOf = (head: Head) => {
	switch (head) {
		case "delivers its unit":
			return derived(
				linkedName,
				query(base).rule((r) => {
					const { child, at, to } = v(Link, "l")
					return r.match(Link, { child, at, to }).where(Logic.ge(to, 0)).find({ child, at, to })
				})
			)
		case "hides its unit":
			return derived(
				linkedName,
				query(base).rule((r) => {
					const { child, at, to } = v(Link, "l")
					return r.match(Link, { child, at, to }).where(Logic.ge(to, 0)).find({ at, to })
				})
			)
	}
}

/** The case's coach, its schema Linked above the base, and its read of Linked's places and targets. */
export const hiddenCaseOf = (c: HiddenCase) => {
	const Linked = linkedOf(c.head)
	const top = schema.extend([base], "HiddenUnitClaimsTop", [Linked], [])
	const coached = query(top).rule((r) => {
		const { sub } = v(Session, "s")
		const { child } = v(CoachOf, "grant")
		return r.match(Session, { sub }).match(CoachOf, { coach: sub, child }).find({ child })
	})
	const coach = role(top, "coach", wholeEntriesOf(top), {
		writes: {},
		contexts: [Session],
		scope: { Learner: coached }
	})
	const read =
		c.read === "whole"
			? query(top).rule((r) => {
					const { at, to } = v(Linked, "l")
					return r.match(Linked, { at, to }).find({ at, to })
				})
			: query(top).rule((r) => {
					const { to } = v(Linked, "l")
					return r.match(Linked, { at: param("at", int4), to }).find({ to })
				})
	return { coach, read }
}
