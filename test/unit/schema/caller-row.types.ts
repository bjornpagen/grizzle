/**
 * A host's rows of a relation's caller, held by the type checker: `g.CallerRow<typeof R>` is a host value of each
 * attribute R's caller writes, none the database writes, the same row `g.tuples` takes as host literals; and
 * `g.CallerRows<typeof L>` is that row of each relation a layer and its bases hold that its caller writes, by name.
 * Each `@ts-expect-error` states a row tsc must refuse (an unused directive is itself an error, so a form that loosens
 * fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Level = g.enumeration("Level", ["a", "b"])
const Grade = g.relation(
	"Grade",
	{ level: Level.one, points: g.int8, at: g.transactionTime(g.timestamp) },
	(r) => [r.level]
)
const Note = g.relation("Note", { id: g.int8, text: g.str.bytes(80) }, (r) => [r.id])
const Base = g.schema("RowsBase", [Grade], [])
const L = g.layer("Rows", [Base], [Note], [])

export const grade: g.CallerRow<typeof Grade> = { level: "a", points: 4n }
export const rows: g.CallerRows<typeof L> = {
	Grade: { level: "b", points: 3n },
	Note: { id: 1n, text: "kept" }
}

/** The program's literal rows and the host's rows are one row type. */
export const literal = g.tuples(Grade, [grade])

// @ts-expect-error the database writes `at`, never its caller
export const stamped: g.CallerRow<typeof Grade> = { level: "a", points: 4n, at: "now" }
// @ts-expect-error a row lacks no attribute its caller writes
export const lacking: g.CallerRow<typeof Grade> = { level: "a" }
// @ts-expect-error a value of no value of its type
export const outside: g.CallerRow<typeof Grade> = { level: "c", points: 4n }
// @ts-expect-error a relation the layer does not hold
export const stray: g.CallerRows<typeof L>["Other"] = { id: 1n }
