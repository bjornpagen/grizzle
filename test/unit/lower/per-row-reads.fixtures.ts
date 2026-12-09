/**
 * What per-row-reads.test.ts reads: its box of reads of B, keyed (g, n), each a query of its own bound at a column of
 * the rows of A, keyed k, it is read beside, which PostgreSQL reads again for each row before it (LATERAL); how each
 * join of the optimized delivery's plan joins its member to the members before it (sql/plan.ts JoinMethod); and the
 * judges of a rule over a join of stored relations, each reading one through a step at the rows of a write.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { Logic, Num } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { type QueryValue, queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import type { JoinMember, JoinMethod } from "#compiler/sql/plan.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { owning } from "#test/support/policy.ts"

const A = relation("A", { k: int4, g: int4 }, ["k"])
const B = relation("B", { g: int4, n: int4, x: int4 }, ["g", "n"])
const C = relation("C", { g: int4, m: int4 }, ["g", "m"])
const D = relation("D", { g: int4, y: int4 }, ["g"])
const E = relation("E", { e: int4, z: int4 }, ["e"])
const S = schema("PerRow", [A, B, C, D, E], [])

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
 * joined at the read's x, E's key, which PostgreSQL joins after the read whose row it reads.
 */
type Beside = "A at g" | "A at k" | "A and D at k" | "A and C at k" | "A at k, E after"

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
	"A at k, E after"
]

/** The box: every read beside every rows. */
export const shapeGen: Gen<Shape> = element(
	Arr.flatMap(reads, (read) => Arr.map(besides, (beside): Shape => ({ read, beside })))
)

/** Whether a case's read delivers every row it reads, read off the box: the seek of B at g, (n, x) its key there. */
export const deliversEvery = (read: Read): boolean => read === "seek"

/** Whether the rows before a case's read may repeat the column it is bound at, read off the box's keys. */
export const repeats = (beside: Beside): boolean => beside === "A at g" || beside === "A and C at k"

/** A case's query: A's rows, the rows its case joins beside them and its read bound at its column, all found. */
const queryOf = (shape: Shape): QueryValue =>
	queryOver(S).rule((r: RuleValue) => {
		const a = varsOver(A, "a")
		const read = subs[shape.read].bind({ p: shape.beside === "A at g" ? a["g"] : a["k"] })
		const s = varsOver(read, "s")
		const found = s["n"] === undefined ? { x: s["x"] } : { n: s["n"], x: s["x"] }
		const rows = r.match(A, { k: a["k"], g: a["g"] })
		switch (shape.beside) {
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

/** The methods of every join of a member of a case's optimized delivery's plan, every level's, in join order. */
export const joinMethodsOf = (shape: Shape): ReadonlyArray<JoinMethod> => {
	const compiled = succeeded(
		compileTemplate(queryOf(shape), undefined, testCompile),
		"the case compiles"
	)
	const methods = (member: JoinMember<unknown>): ReadonlyArray<JoinMethod> =>
		member.kind === "tree"
			? [
					...methods(member.tree.first),
					...Arr.flatMap(member.tree.joined, (j) => [j.join, ...methods(j.member)])
				]
			: []
	return Arr.flatMap(compiled.runs.optimized.statement.spec.plan.levels, (level) =>
		level.kind === "joins" ? methods(level.problem) : []
	)
}

/** A write one of the judges reads (`judgeOf`): an addition to T, an addition to U or a removal from V. */
type Written = "T" | "U" | "V"

/** The box: each write. */
export const writtenGen: Gen<Written> = element<Written>(["T", "U", "V"])

/**
 * The judges' schema: T, keyed k, holding a u; U, keyed u, holding a w; V, keyed (k, w); each mutable in the unit of
 * the key it leads with; and J, T's rows joined to U at their u, held in V at (k, w), a rule whose judges read the rows
 * of each write that may break it (physical/ddl/rules.ts). Each judge reads a stored relation through a step (ir/rel.ts
 * Step) at the rows of a write, which may repeat the value it reads it at: an addition to T reads U at the u of each
 * (k, u) it adds, an addition to U reads T at the u of each (u, w) it adds, and a removal from V reads T at the k of
 * each (k, w) it removes, then U at the (u, w) of each.
 */
const judgedSchema = () => {
	const T = relation("T", { k: int4, u: int4 }, ["k"])
	const U = relation("U", { u: int4, w: int4 }, ["u"])
	const V = relation("V", { k: int4, w: int4 }, ["k", "w"])
	const Base = schema(
		"per_row_judges",
		[T, U, V],
		[unit("Ks", { k: int4 }), unit("Us", { u: int4 }), mutable(T), mutable(U), mutable(V)]
	)
	const J = derived(
		"J",
		query(Base).rule((r) => {
			const { k, u } = v(T, "t")
			const { w } = v(U, "u")
			return r.match(T, { k, u }).match(U, { u, w }).find({ k, w })
		})
	)
	return schema.extend([Base], "per_row_judged", [J], [contained(on(J, "k", "w"), on(V, "k", "w"))])
}

/** The judge of a write of the judges' schema: its routine's printed SQL and its advice (sql/advice.ts). */
export const judgeOf = (written: Written): { readonly text: string; readonly advice: string } => {
	const owned = owning(judgedSchema())
	const installation = succeeded(
		compileInstallation(owned, installOptions(owned)),
		"the judges' installation compiles"
	)
	const judges = Arr.flatMap(installation.statements, (s) => {
		if (s.kind !== "createFunction" || !Str.startsWith("__judge_j_in_v_")(s.name.name)) {
			return []
		}
		const text = printStatement(s)
		return Str.includes(`TABLE = '${Str.toLowerCase(written)}'`)(text)
			? [{ text, advice: s.advice }]
			: []
	})
	assert.equal(judges.length, 1, `a write of ${written} has one judge of J's containment in V`)
	return defined(judges[0], "a write's judge")
}
