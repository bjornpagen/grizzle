/**
 * What the property of entry-fill-names.test.ts reads: a query entry's schema and role over a context field of a drawn
 * name, its head field named apart from it or after it, and the statements an insert through it compiles to.
 */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import {
	type AnySchema,
	context,
	login,
	mutable,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { printStatement } from "#compiler/sql/print.ts"
import type { EntryValue } from "#compiler/types/schema/world.ts"
import { changeSetOver } from "#compiler/write/changeset/value.ts"
import { changeLogin, compiledMembers, unstated } from "#test/support/change-login.ts"

/** The name of the session's field the entry fixes T's doc to: a plain one, or one an object's prototype holds. */
export type ContextFieldName = "doc" | "constructor"

export const contextFieldGen: Gen<ContextFieldName> = element<ContextFieldName>([
	"doc",
	"constructor"
])

/** What the entry's head field writing T's x is named: apart from every context field, or as the session's field is
 * spelt after its context, `Session_<field>`. */
type HeadName = "apart" | "after the context's field"

/** T(doc, x), open in unit Doc; the entry writes x and fixes doc to the session's field. */
const T = relation("T", { doc: int4, x: int4 }, ["doc", "x"])

/**
 * The statements an insert through the entry compiles to, each printed: the entry's facts state x under `head`, T's doc
 * fixed to the session's `field`, in one login of one role writing the entry.
 */
export const statementsOf = (field: ContextFieldName, head: HeadName): ReadonlyArray<string> => {
	const Session = context.claims("Session", { [field]: int4 })
	const base: AnySchema = schema(
		`EntryFillNames_${field}`,
		[T],
		[unit("Doc", { doc: int4 }, "keyed"), mutable(T)]
	)
	const headField = head === "apart" ? "y" : `Session_${field}`
	const entry = queryOver(base).rule((r: RuleValue) => {
		const s = varsOver(Session, "session")
		const t = varsOver(T, "t")
		return r
			.match(Session, { [field]: s[field] })
			.match(T, { doc: s[field], x: t["x"] })
			.find({ [headField]: t["x"] })
	})
	const entries: Readonly<Record<string, EntryValue>> = { Ts: entry }
	const writer = role(base, "writer", entries, {
		writes: { Ts: "write" },
		contexts: [Session],
		scope: {}
	})
	const target = defined(writer.relations["Ts"], "the writer's Ts")
	const change = changeSetOver.empty(writer).insert(target, [])
	const members = compiledMembers(
		changeLogin(
			login(base, "app", [writer], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(writer, { change: unstated(change) })]
			})
		)
	)
	return Arr.flatMap(members, (m) =>
		Arr.map(m.entry.compiled.artifact.statements, (s) => printStatement(s.ast))
	)
}
