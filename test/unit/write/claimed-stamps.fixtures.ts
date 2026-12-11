/** What the property of claimed-stamps.test.ts reads: its schema, its box, and a case's change as generate compiles it. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { instant, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	contained,
	context,
	login,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLoginOrRefused, membersOrRefused } from "#test/support/change-login.ts"

/** The writer's scope: its claims bind User to the session's user, so each insert of SignIn is prechecked first, or none. */
type Scope = "claimed" | "unclaimed"

/** What the change inserts: SignIn from host rows or from a query, each leaving its clock out, or SignIn and, beside it,
 * Session, whose at SignIn's clock stamps: two insert statements stamping one clock. */
type Inserted = "SignIn's host rows" | "SignIn from a query" | "SignIn and Session beside it"

export type Feature = `${Scope}, ${Inserted}`

export interface Drawn {
	readonly scope: Scope
	readonly inserted: Inserted
}

export const drawnGen: Gen<Drawn> = element<Drawn>(
	Arr.flatMap(["claimed", "unclaimed"] as const, (scope) =>
		Arr.map(
			["SignIn's host rows", "SignIn from a query", "SignIn and Session beside it"] as const,
			(inserted) => ({ scope, inserted })
		)
	)
)

/** A user's sign-in, its at the clock of child user. */
const SignIn = relation("SignIn", { user: int4, at: instant, method: int4 }, ["user", "at"])
/** A session, its at a reference SignIn's clock stamps at its user. */
const Session = relation("Session", { token: int4, user: int4, at: instant }, ["token"])
const Claims = context.claims("Claims", { user: int4 })
const Base = schema(
	"claimed_stamps",
	[SignIn, Session],
	[
		contained(on(Session, "user", "at"), on(SignIn, "user", "at")),
		unit("User", { user: int4 }, "keyed"),
		unit("Token", { token: int4 }, "keyed")
	]
)
/** The session's user, the User its claims bind. */
const mine = query(Base).rule((r) => {
	const { user } = v(Claims, "claims")
	return r.match(Claims, { user }).find({ user })
})

/** What compiling a case's change gives: its change members, or the refusal of its role's program, its reason. */
export type Compiled =
	| { readonly kind: "compiled" }
	| { readonly kind: "refused"; readonly reason: unknown }

/** The case's change compiled as generate compiles it, its login's role `writer` inserting SignIn and Session. */
export const compiledOf = (drawn: Drawn): Compiled => {
	const writer = role(Base, "writer", wholeEntriesOf(Base), {
		writes: { SignIn: "insert", Session: "insert" },
		contexts: [Claims],
		scope: drawn.scope === "claimed" ? { User: mine } : {}
	})
	const empty = ChangeSet.empty(writer)
	const fresh = query(writer).rule((r) =>
		r.find({ user: param("user", int4), method: param("method", int4) })
	)
	const change =
		drawn.inserted === "SignIn's host rows"
			? empty.insert(SignIn, [])
			: drawn.inserted === "SignIn from a query"
				? empty.insert(SignIn, fresh)
				: empty.insert(SignIn, fresh).insert(
						Session,
						query(writer).rule((r) =>
							r.find({ token: param("token", int4), user: param("user", int4) })
						)
					)
	const planned = changeLoginOrRefused(
		login(Base, "app", [writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(writer, { go: change })]
		})
	)
	if (!planned.ok) {
		return { kind: "refused", reason: planned.error }
	}
	const members = membersOrRefused(planned.value)
	return members.ok ? { kind: "compiled" } : { kind: "refused", reason: members.error.error.reason }
}
