/**
 * Update programs composed, held by the type checker: a transition's parallel and sequential compositions and its
 * `bind`, served as an update program, type; each `@ts-expect-error` states a composition tsc must refuse (an unused
 * directive is itself an error, so a check that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Sitting = g.relation("Sitting", { id: g.int8, student: g.int8 }, (s) => [s.id])
const Entry = g.relation("Entry", { sitting: g.int8, at: g.int8 }, (e) => [e.sitting, e.at])
const Ledger = g.schema("Ledger", [Sitting, Entry], [])
const Other = g.relation("Other", { id: g.int8 }, (o) => [o.id])
const Elsewhere = g.schema("Elsewhere", [Other], [])

/** The sittings of one student. */
const ownSittings = g
	.query("ownSittings", Ledger)
	.params({ student: g.int8 })
	.rule((r, p) => {
		const { s } = r.vars({ s: Sitting })
		return r.atom(Sitting, { id: s.id, student: p.student }).project({ sitting: s.id, at: s.id })
	})

const enter = g
	.transition(Ledger)
	.params({ sittings: g.tuplesOf(Entry) })
	.changes((u, p) => [u.insert(Entry, p.sittings)])

const start = g
	.transition(Ledger)
	.params({ rows: g.tuplesOf(Sitting) })
	.changes((u, p) => [u.insert(Sitting, p.rows)])

/** A start, then the entries of the student's own sittings. */
export const startAndEnter = g.updateProgram(
	"startAndEnter",
	Ledger,
	g.call,
	g.sequential(start, enter.bind({ sittings: ownSittings })),
	[],
	[],
	() => []
)

/** Its parameters: the start's rows and the bound query's student, the bound relation parameter closed. */
export const startAndEnterParams: { readonly rows: unknown; readonly student: unknown } =
	startAndEnter.params

export const both = g.parallel(start, enter)

/** A scalar parameter is bound by name, never by `bind`. */
export const refusedScalarBind = g
	.transition(Ledger)
	.params({ student: g.int8, rows: g.tuplesOf(Sitting) })
	.changes((u, p) => [u.insert(Sitting, p.rows)])
	// @ts-expect-error bind closes relation parameters alone
	.bind({ student: ownSittings })

/** One parameter name of two types in the transitions composed. */
export const refusedConflict = g.parallel(
	// @ts-expect-error rows is Sitting's tuples in one and Entry's in the other
	start,
	g
		.transition(Ledger)
		.params({ rows: g.tuplesOf(Entry) })
		.changes((u, p) => [u.insert(Entry, p.rows)])
)

/** A program over a layer that reaches none of its transition's relations. */
export const refusedLayer = g.updateProgram(
	"refusedLayer",
	Elsewhere,
	g.call,
	// @ts-expect-error Sitting is no relation of Elsewhere
	start,
	[],
	[],
	() => []
)

/** A second stratum entering each sitting the first started: it reads the tuples the first added to Sitting. */
export const startedThenEntered = g.sequential(
	start,
	g.transition(Ledger).changes((u) => [
		u.insert(Entry, (r) => {
			const { s } = r.vars({ s: g.added(Sitting) })
			return r.atom(g.added(Sitting), { id: s.id }).project({ sitting: s.id, at: s.id })
		})
	])
)

/** The added tuples of a relation are of its own heading. */
export const refusedAddedAttribute = g.transition(Ledger).changes((u) => [
	u.insert(Entry, (r) => {
		const { s } = r.vars({ s: g.added(Sitting) })
		// @ts-expect-error Sitting has no attribute sitting
		return r.atom(g.added(Sitting), { sitting: s.id }).project({ sitting: s.id, at: s.id })
	})
])
