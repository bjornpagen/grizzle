/**
 * The box per-row-reads reads, at the unit tier (test/unit/lower/per-row-reads.test.ts, the plan the optimized delivery
 * states) and on PostgreSQL (test/pg/lower-shapes/per-row-reads.test.ts, the plan it runs): reads of B, keyed (g, n),
 * each a query of its own bound at a column of the rows of A, keyed k, it is read beside, which PostgreSQL reads again
 * for each row before it (LATERAL).
 */

import { Array as Arr } from "effect"
import { Logic, Num } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { type QueryValue, queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"

export const A = relation("A", { k: int4, g: int4 }, ["k"])
export const B = relation("B", { g: int4, n: int4, x: int4 }, ["g", "n"])
export const C = relation("C", { g: int4, m: int4 }, ["g", "m"])
export const D = relation("D", { g: int4, y: int4 }, ["g"])
export const E = relation("E", { e: int4, z: int4 }, ["e"])
export const F = relation("F", { f: int4, k: int4, g: int4 }, ["f", "k"])
export const S = schema("PerRow", [A, B, C, D, E, F], [])

/**
 * A read of B at its g, its parameter p: `seek`, `filter`, `join` and `take` deliver n and x, `seek` B's rows at g, (n,
 * x) a key of each, so every row it reads; `filter` tests x > 0, `join` joins C at g, `take` takes the first by n.
 * `dropped`, `unbound`, `twice`, `computed` and `greatest` deliver an x alone: `dropped` reads (n, x), x of no key;
 * `unbound` binds no n; `twice` binds n and x to one variable, a test of the two equal; `computed` binds n to x + 1, a
 * test of it; `greatest` delivers the greater of n and x, a projection of B's rows copying no column of their key.
 */
type Read =
	| "seek"
	| "filter"
	| "join"
	| "take"
	| "dropped"
	| "unbound"
	| "twice"
	| "computed"
	| "greatest"

/** Each read as a query of its own, under the view a caller driving the builder by values reads it through. */
const subs: { readonly [R in Read]: QueryValue } = {
	seek: query(S).rule((r) => {
		const { n, x } = v(B, "b")
		return r.match(B, { g: r.param("p", int4), n, x }).find({ n, x })
	}),
	filter: query(S).rule((r) => {
		const { n, x } = v(B, "b")
		return r
			.match(B, { g: r.param("p", int4), n, x })
			.where(r.gt(x, 0))
			.find({ n, x })
	}),
	join: query(S).rule((r) => {
		const { n, x } = v(B, "b")
		const { m } = v(C, "c")
		return r
			.match(B, { g: r.param("p", int4), n, x })
			.match(C, { g: r.param("p", int4), m })
			.find({ n, x: m })
	}),
	take: query(S)
		.rule((r) => {
			const { n, x } = v(B, "b")
			return r.match(B, { g: r.param("p", int4), n, x }).find({ n, x })
		})
		.orderBy(["n", "asc"])
		.take(1),
	dropped: query(S).rule((r) => {
		const { n, x } = v(B, "b")
		return r.match(B, { g: r.param("p", int4), n, x }).find({ x })
	}),
	unbound: query(S).rule((r) => {
		const { x } = v(B, "b")
		return r.match(B, { g: r.param("p", int4), x }).find({ x })
	}),
	twice: query(S).rule((r) => {
		const { x } = v(B, "b")
		return r.match(B, { g: r.param("p", int4), n: x, x }).find({ x })
	}),
	computed: query(S).rule((r) => {
		const { x } = v(B, "b")
		return r.match(B, { g: r.param("p", int4), n: Num.add(x, 1), x }).find({ x })
	}),
	greatest: query(S).rule((r) => {
		const { n, x } = v(B, "b")
		return r.match(B, { g: r.param("p", int4), n, x }).find({ x: Logic.greatest(n, x) })
	})
}

/**
 * The rows a case's read is read beside, and the column of A it is bound at: `A at g`, A's rows, which may repeat a g;
 * `A at k`, which hold each k once; `A and D at k`, each A row joined to D at g, D's key, so each k once still; `A and
 * C at k`, each A row joined to C at g, of C's key (g, m), so a k once for each m; `A at k, E after`, A's rows, and E
 * joined at the read's x, E's key, which PostgreSQL joins after the read whose row it reads; `F at f, at g` and `F at f,
 * at k`, F's rows at a parameter f, keyed (f, k), so a value fixed where the read is evaluated binds the region and it
 * is read along its chain (lower/shapes/region heldChain), its rows repeating a g as A's do, each k once.
 */
type Beside =
	| "A at g"
	| "A at k"
	| "A and D at k"
	| "A and C at k"
	| "A at k, E after"
	| "F at f, at g"
	| "F at f, at k"

export interface Shape {
	readonly read: Read
	readonly beside: Beside
}

const reads: Arr.NonEmptyReadonlyArray<Read> = [
	"seek",
	"filter",
	"join",
	"take",
	"dropped",
	"unbound",
	"twice",
	"computed",
	"greatest"
]
const besides: Arr.NonEmptyReadonlyArray<Beside> = [
	"A at g",
	"A at k",
	"A and D at k",
	"A and C at k",
	"A at k, E after",
	"F at f, at g",
	"F at f, at k"
]

/** The box: every read beside every rows. */
export const shapes: Arr.NonEmptyReadonlyArray<Shape> = Arr.flatMap(reads, (read) =>
	Arr.map(besides, (beside): Shape => ({ read, beside }))
)

/** Whether a case's read delivers every row it reads, read off the box: the seek of B at g, (n, x) its key there. */
export const deliversEvery = (read: Read): boolean => read === "seek"

/** Whether the rows before a case's read may repeat the column it is bound at, read off the box's keys. */
export const repeats = (beside: Beside): boolean =>
	beside === "A at g" || beside === "A and C at k" || beside === "F at f, at g"

/** Whether a case's read is a step of its region's chain (F's), read at a key set where its rows repeat its value. */
export const chained = (beside: Beside): boolean =>
	beside === "F at f, at g" || beside === "F at f, at k"

/** A case's query: A's rows, the rows its case joins beside them and its read bound at its column, all found. */
export const queryOf = (shape: Shape): QueryValue =>
	queryOver(S).rule((r: RuleValue) => {
		const a = varsOver(A, "a")
		const f = varsOver(F, "f")
		const read = subs[shape.read].bind({
			p:
				shape.beside === "A at g"
					? a["g"]
					: shape.beside === "F at f, at g"
						? f["g"]
						: shape.beside === "F at f, at k"
							? f["k"]
							: a["k"]
		})
		const s = varsOver(read, "s")
		const found = s["n"] === undefined ? { x: s["x"] } : { n: s["n"], x: s["x"] }
		const rows = r.match(A, { k: a["k"], g: a["g"] })
		switch (shape.beside) {
			case "F at f, at g":
			case "F at f, at k":
				return r
					.match(F, { f: r.param("q", int4), k: f["k"], g: f["g"] })
					.match(read, found)
					.find({ k: f["k"], ...found })
			case "A at g":
			case "A at k":
				return rows.match(read, found).find({ k: a["k"], ...found })
			case "A and D at k": {
				const d = varsOver(D, "d")
				return rows
					.match(D, { g: a["g"], y: d["y"] })
					.match(read, found)
					.find({ k: a["k"], ...found, y: d["y"] })
			}
			case "A and C at k": {
				const c = varsOver(C, "c")
				return rows
					.match(C, { g: a["g"], m: c["m"] })
					.match(read, found)
					.find({ k: a["k"], ...found, m: c["m"] })
			}
			case "A at k, E after": {
				const e = varsOver(E, "e")
				return rows
					.match(read, found)
					.match(E, { e: s["x"], z: e["z"] })
					.find({ k: a["k"], ...found, z: e["z"] })
			}
		}
	})
