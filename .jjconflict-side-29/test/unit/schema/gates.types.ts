/**
 * A program's gates, held by the type checker: a gate (program.ts Gate) is a condition over the caller's claims,
 * literals and the transaction's clock, stated on a query after its scans and before its parameters
 * (`g.query(n, L).gated(holdsAdmin)`) and on an update program as its required positional `gates` (`[]` for none). Each
 * `@ts-expect-error` states a gate tsc must refuse: one reading a rule's row variable or a program's parameter (an
 * unused directive is itself an error, so an API that loosened would fail the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Role = g.str.bytes(16)
const Staff = g.claims("Staff", { role: Role }, g.fromToken)
const Item = g.relation("Item", { id: g.int8, title: g.str.bytes(200) }, (i) => [i.id])
const L = g.schema("Gated", [Item], [Staff])

const holdsAdmin = g.eq(Staff.claim.role, Role.of("admin"))

/** A gated read: its gates stand after its scans, before its rules. */
export const adminItems = g
	.query("adminItems", L)
	.scans(Item)
	.gated(holdsAdmin)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id }).project({ id: i.id })
	})

/** A gated read with parameters: its gates, then its parameters. */
export const adminItem = g
	.query("adminItem", L)
	.gated(holdsAdmin, g.lt(g.epochMillis(g.transactionTimestamp), g.int8.of(4102444800000n)))
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: p.id, title: i.title }).project({ title: i.title })
	})

/** A gated write: its gates the positional list before its outcome. */
export const addItem = g.updateProgram(
	"addItem",
	L,
	g.call,
	g
		.transition(L)
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[holdsAdmin],
	() => []
)

/** A gate reads no row: a rule's variable is the rule's. */
export const rowGated = g
	.query("rowGated", L)
	.scans(Item)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		// @ts-expect-error a gate reads claims, literals and the clock, never a rule's row variable
		g.query("inner", L).gated(g.eq(i.title, Staff.claim.role))
		return r.atom(Item, { id: i.id }).project({ id: i.id })
	})

/** A gate is stated once, before the parameters: a query past its parameters takes none. */
// @ts-expect-error gates stand before the parameters
export const lateGate = g.query("lateGate", L).params({ id: g.int8 }).gated(holdsAdmin)
