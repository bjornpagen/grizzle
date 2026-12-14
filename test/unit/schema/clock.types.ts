/**
 * The transaction's timestamp as a term, held by the type checker: a program's rule and a change's guard read
 * `g.transactionTimestamp` (the clock every program binds, value.ts TransactionClock), and each `@ts-expect-error`
 * states a context tsc must refuse it in, the engine's ReadsTransactionTime: a tuple constraint, a computed attribute, a
 * refinement's check and a policy, each over one tuple and no transaction (an unused directive is itself an error, so a
 * context that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Lease = g.relation("Lease", { id: g.int8, until: g.timestamp }, (l) => [l.id])
const Beat = g.relation("Beat", { id: g.int8, atMillis: g.int8 }, (b) => [b.id])
const L = g.schema("Clocked", [Lease, Beat], [])

/** The leases standing now: a rule reads the clock. */
export const standing = g.query("standing", L).rule((r) => {
	const { l } = r.vars({ l: Lease })
	return r
		.atom(Lease, { id: l.id, until: l.until })
		.select(g.gt(l.until, g.transactionTimestamp))
		.project({ id: l.id })
})

/** The clock in a projection, in milliseconds. */
export const stamped = g.query("stamped", L).rule((r) => {
	const { l } = r.vars({ l: Lease })
	return r
		.atom(Lease, { id: l.id, until: l.until })
		.project({ id: l.id, at: g.epochMillis(g.transactionTimestamp) })
})

/** A beat stamped at the call's instant, its tuples a rule's, and a guard over the clock. */
export const beat = g.updateProgram(
	"beat",
	L,
	g.call,
	g
		.transition(L)
		.params({ id: g.int8 })
		.changes((u, p) => [
			u
				.insert(Beat, (r) =>
					r.atom(Lease, { id: p.id }).project({
						id: p.id,
						atMillis: g.epochMillis(g.transactionTimestamp)
					})
				)
				.where((b) => g.ge(b.atMillis, g.epochMillis(g.transactionTimestamp)))
		]),
	[],
	[],
	() => []
)

/** A tuple constraint holds of one tuple, under no transaction. */
export const refusedInATupleConstraint = g.tupleConstraint(
	"LeaseInFuture",
	g.hidden,
	Lease,
	// @ts-expect-error a tuple constraint reads its tuple alone, never the transaction's clock
	(l) => g.gt(l.until, g.transactionTimestamp)
)

/** A computed attribute is its tuple's, under no transaction. */
export const refusedInAComputedAttribute = g.relation(
	"Stamped",
	g.withComputed({ id: g.int8 }, () => ({
		// @ts-expect-error a computed attribute reads its tuple alone, never the transaction's clock
		at: g.computed(g.timestamp, g.transactionTimestamp)
	})),
	(s) => [s.id]
)

/** A refinement's check is its value's. */
export const refusedInARefinementCheck = g.checkedRefinement(
	"Future",
	g.timestamp,
	// @ts-expect-error a refinement's check reads its value alone, never the transaction's clock
	(v) => g.gt(v, g.transactionTimestamp)
)

const Reader = g.principal("reader", L, [], [], [], [], [])

/** A policy admits tuples, under no transaction. */
export const refusedInAPolicy = g.readPolicy(
	Reader,
	Lease,
	(l) => [l.id],
	// @ts-expect-error a policy's predicate reads its tuple alone, never the transaction's clock
	g.tuplesWhere((l: g.Row<typeof Lease.heading>) => g.gt(l.until, g.transactionTimestamp))
)
