/** What unit-deletes.test.ts reads: its drawn deletion, in a login compiled for READ COMMITTED as generate compiles it. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { login, mutable, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin } from "#test/support/change-login.ts"

/**
 * How a deletion of Item names its rows: every row, by a query over Item or by a selection naming no field; the rows at
 * a field outside the unit's key; the row at the unit's key, bound to the call's parameter; or the rows the call states.
 */
export type Deletion =
	| "every row by a query"
	| "every row by an empty selection"
	| "the rows at a field outside the unit's key"
	| "the row at the unit's key"
	| "the rows the call states"

export const DELETIONS = [
	"every row by a query",
	"every row by an empty selection",
	"the rows at a field outside the unit's key",
	"the row at the unit's key",
	"the rows the call states"
] as const satisfies ReadonlyArray<Deletion>

export const deletionGen: Gen<Deletion> = element(DELETIONS)

/** Whether a deletion binds the unit's key: it names its rows at the key, or states them whole. */
export const bindsTheKey = (deletion: Deletion): boolean =>
	deletion === "the row at the unit's key" || deletion === "the rows the call states"

const Item = relation("Item", { id: int4, n: int4 }, ["id"])

/** Item open in its unit, keyed by id. */
const Items = schema("UnitDeletes", [Item], [unit("Item", { id: int4 }), mutable(Item)])

/** The case's member over its own role, a role sitting in one login: Item deleted as `deletion` says. */
const writerOf = (deletion: Deletion) => {
	const writer = role(
		Items,
		"writer",
		{ Item },
		{ writes: { Item: "write" }, contexts: [], scope: {} }
	)
	const empty = ChangeSet.empty(writer)
	const { Item: written } = writer.relations
	const every = query(writer).rule((r) => {
		const item = v(written, "item")
		return r.match(written, item).find(item)
	})
	switch (deletion) {
		case "every row by a query":
			return { writer, clear: empty.delete(written, every) }
		case "every row by an empty selection":
			return { writer, clear: empty.deleteWhere({ Item: {} }) }
		case "the rows at a field outside the unit's key":
			return { writer, clear: empty.deleteWhere({ Item: { n: param("n", int4) } }) }
		case "the row at the unit's key":
			return { writer, clear: empty.deleteWhere({ Item: { id: param("id", int4) } }) }
		case "the rows the call states":
			return { writer, clear: empty.delete(written, []) }
	}
}

/** The login of a case, its one member the deletion, as its change members compile (test/support/change-login.ts). */
export const deletionLoginOf = (deletion: Deletion) => {
	const { writer, clear } = writerOf(deletion)
	return changeLogin(login(Items, "app", [writer], { workload: [workload(writer, { clear })] }))
}
