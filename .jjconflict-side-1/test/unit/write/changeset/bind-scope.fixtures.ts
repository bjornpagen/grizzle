/** What the property of bind-scope.test.ts reads: its schema, the ChangeSet it binds, and its box. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Logic } from "#compiler/public/compute.ts"
import { int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"

const T = relation("T", { k: int8, x: int8 }, ["k"])
const Scoped = schema("Scoped", [T], [])

/** The facts of T at each key its relation parameter r holds, x the scalar parameter x. */
export const base = ChangeSet.empty(Scoped).insert(
	T,
	query(Scoped).rule((r) => {
		const rows = r.relation("r", { k: int8 })
		const { k } = v(rows, "row")
		return r.match(rows, { k }).find({ k, x: param("x", int8) })
	})
)

/** T's keys equal to the scalar parameter `name`, a query r is bound to. */
export const keysAt = (name: "x" | "r") =>
	query(Scoped).rule((r) => {
		const { k } = v(T, "t")
		return r
			.match(T, { k })
			.where(Logic.eq(k, param(name, int8)))
			.find({ k })
	})

/** Where the parameter a query bound to r reads meets the bindings: a name no bind closed, one an earlier bind closed,
 * one the same bind closes, or r itself. */
type Meeting =
	| "a free name"
	| "a name an earlier bind closed"
	| "a name the same bind closes"
	| "its own name"

export const meetingGen: Gen<Meeting> = element([
	"a free name",
	"a name an earlier bind closed",
	"a name the same bind closes",
	"its own name"
] as const)
