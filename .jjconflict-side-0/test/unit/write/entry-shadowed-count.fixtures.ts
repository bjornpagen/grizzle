/** What the property of entry-shadowed-count.test.ts reads: its box and a case's login. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { drawn, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	counted,
	fin,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeSetOver } from "#compiler/write/changeset/value.ts"
import { unstated } from "#test/support/change-login.ts"
import { Id } from "#test/support/ids.ts"

/** Whether Owner is declared mutable inside a unit, or immutable, its families fixed when it is inserted. */
type Mutability = "immutable" | "mutable"

/** What the query entry names Owner's key `o`: `members`, the name of Owner's count, or `key`, a name of its own. */
type Naming = "members" | "key"

export interface ShadowCase {
	readonly mutability: Mutability
	readonly naming: Naming
}

const cases: Arr.NonEmptyReadonlyArray<ShadowCase> = Arr.flatMap(
	["immutable", "mutable"] as const,
	(mutability) =>
		Arr.map(["members", "key"] as const, (naming): ShadowCase => ({ mutability, naming }))
)

export const shadowGen: Gen<ShadowCase> = (source) => source.draw(element(cases))

/** Whether the specification refuses a case: an immutable owner's entry whose field is named as the owner's count,
 * which its insert carries beside the entry's fields. */
export const shadowRefused = (c: ShadowCase): boolean =>
	c.mutability === "immutable" && c.naming === "members"

/**
 * A case's login: Owner(o, by) owning a counted family of Member by `o` at `members`, the writer inserting Owner through
 * the query entry Named, which names `o` by the case's naming and states `by`, beside the Members of its family in one
 * stratum, built as a JavaScript caller builds it.
 */
export const loginOf = (c: ShadowCase) => {
	const Owner = relation(
		"Owner",
		{ o: Id, by: str.regex("^[a-z]{1,8}$"), members: drawn(natural) },
		["o"]
	)
	const Member = relation("Member", { id: Id, o: Id }, ["id"])
	const base = schema(
		c.mutability === "immutable" ? "ShadowFixed" : "ShadowMutable",
		[Owner, Member],
		[
			counted(on(Member, "o"), fin(Owner, "members")),
			...(c.mutability === "mutable" ? [unit("Owners", { o: Id }, "keyed"), mutable(Owner)] : [])
		]
	)
	const named = query(base).rule((r) => {
		const { o, by } = v(Owner, "named")
		return r
			.match(Owner, { o, by })
			.find(c.naming === "members" ? { members: o, by } : { key: o, by })
	})
	const writer = role(
		base,
		"writer",
		{ Owner, Member, Named: named },
		{ writes: { Named: "insert", Member: "insert" }, contexts: [], scope: {} }
	)
	const write = changeSetOver
		.empty(writer)
		.insert(writer.relations.Named, [])
		.insert(writer.relations.Member, [])
	return login(base, "shadow_app", [writer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(writer, { write: unstated(write) })]
	})
}
