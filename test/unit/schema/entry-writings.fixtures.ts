/** The box of test/unit/schema/entry-writings.test.ts: who writes T's field x, and what a query entry does with it. */

/** How x is written: by its caller, generated over k, by the database's clock, or as a place. */
export type Writer = "caller" | "generated" | "instant" | "place"

/** What the entry does with x: names it in its head, leaves it out, or binds it to a literal. */
export type Use = "head" | "omitted" | "literal"

export interface Cell {
	readonly writer: Writer
	readonly use: Use
}

export type Feature = `${Writer} ${Use}`

export const writers: readonly [Writer, ...ReadonlyArray<Writer>] = [
	"caller",
	"generated",
	"instant",
	"place"
]

export const uses: readonly [Use, ...ReadonlyArray<Use>] = ["head", "omitted", "literal"]

/** The uses of an instant: it has no literal, a value the database alone writes. */
export const instantUses: readonly [Use, ...ReadonlyArray<Use>] = ["head", "omitted"]
