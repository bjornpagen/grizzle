/**
 * A level states each condition of its rows once: a membership of a restriction's rows (sql/ast.ts Among) or an
 * equality of its WHERE that a level under it states already, a query its FROM reads as a derived table or a CTE,
 * holds of every row that level delivers, so the level above restricts nothing more by stating it again. The
 * restriction walk (lower/shapes/share/keys.ts restrictionWalk) places a reader's restriction on each node its one
 * value reaches through nodes whose rows hold their input's (lower/conservative/context.ts heldThrough: a filter, a
 * step, an existence test's left side, a take within its partition, a projection's column as it stands), and the
 * lowest node each entry reaches that keeps it (LowerContext keptAt) or holds it inside (a union's arms, a region's
 * occurrences, a fold's keys) states it. Every reader above it states only what no node under it holds already
 * (context.ts heldUnder): a node kept at its values over a node that holds them, a union's arm, a region's occurrence
 * over a source that holds its binding, a fold over its input, an existence test's right side held at its left side's
 * keys (lower/conservative/semi-join/exists.ts atLeftKeys) or probed per left row (its witness), a read per driving row
 * (lower/shapes/semi-join readPerDrivingRow) and an attachment's rows (lower/shapes/attach). Where each stated it
 * again, a level held one equality twice over, and a membership of several columns, which the bound statement makes a
 * DISTINCT driving item of its level (sql/bind.ts), twice was two identical items CROSS JOINed, each row of the one read
 * against every row of the other. A level's memberships and its WHERE's conjuncts are sets besides (sql/identity.ts
 * withAmong, sql/build.ts distinctConjuncts), so a second statement of one at a level merges into the first. A region
 * read at one value of a class of its variables has each binding of the class at that value, stated or held beneath it,
 * so it equates no two of them (lower/shapes/region restrictedParts `fixed`): a level holding `x = v` and `y = v`
 * states no `x = y`, as PostgreSQL states a class holding a constant (equivclass.c
 * generate_base_implied_equalities_const).
 *
 * The box, exhausted: a negation of a union of two rules, of a join of two relations, of a scan of one, of a query
 * read twice at its keys, of a fold by its keys, of a union one of whose rules negates a scan and of a region of two
 * relations at one key read twice; a match of either union; a match of a query at the statement's value, which drives its left side; and a parent whose rows attach a
 * union's rows at a key of theirs, all of them or the latest, the rows of a join of two unions at it, or the rows of a
 * join of two relations at it, the second read at a prefix of its key that the parent's key holds at one value, once
 * for each parent with no key set, which its read states once and the region over it not again (lower/shapes/region
 * keyedApart, siteEqualities, restrictedParts).
 *
 * Oracle: specification, the rule: in the optimized lowering, the one a statement serves, no level states a membership
 * or an equality twice, none states one a level under it in its FROM states, none states an equality of two
 * operands each held at one value, by it or by the queries that compute them, read through each core and each arm of
 * a set operation (`impliedAt`), and no level and the queries of one core under it in its FROM, a region's chain and
 * its steps, state two memberships of one restriction's rows at one tuple of their key columns (`chainOf`): a region
 * equates each class's bindings, so the membership of one occurrence's tuple holds of every occurrence binding its
 * classes (lower/shapes/region amongOnce). The conservative lowering, the baseline the optimized one is checked against, which
 * no statement serves, is not held to it.
 *
 * Features: a level over a membership; a level over an equality.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import {
	type Among,
	bodyPositionNames,
	type Cte,
	ctesOfWith,
	type Expr,
	type FromSource,
	type OperandBody,
	type SelectCore,
	type SqlStatement,
	statedSourceAlias
} from "#compiler/sql/ast.ts"
import { amongColumnsMapped, col, exprText } from "#compiler/sql/build.ts"
import { amongIdentity } from "#compiler/sql/identity.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { sentQueries } from "#test/support/sent.ts"

const A = relation("A", { k1: int4, k2: int4, v: natural }, ["k1", "k2"])
const B = relation("B", { k1: int4, k2: int4, x: int4 }, ["k1", "k2", "x"])
const C = relation("C", { k1: int4, k2: int4, y: int4 }, ["k1", "k2", "y"])
const S = schema("StatedOnce", [A, B, C], [])

type Shape =
	| "a negation of a union"
	| "a match of a union"
	| "a negation of a join"
	| "a negation of a scan"
	| "a negation of a query read twice"
	| "a negation of a fold"
	| "a negation of a union with a negation"
	| "a negation of a region read twice"
	| "a match of a union with a negation"
	| "a match at the statement's value"
	| "an attachment of a union's rows"
	| "an attachment of a union's latest row"
	| "an attachment of a join of unions' rows"
	| "an attachment of a join's rows"

type Feature = "a level over a membership" | "a level over an equality"

/** The keys of B's positive rows and of C's rows below B's at the same keys: a union of two rules. */
const either = query(S)
	.rule((r) => {
		const { k1, k2, x } = v(B, "b")
		return r.match(B, { k1, k2, x }).where(Logic.gt(x, 0)).find({ k1, k2 })
	})
	.rule((r) => {
		const { k1, k2, y } = v(C, "c")
		const { x } = v(B, "b2")
		return r.match(C, { k1, k2, y }).match(B, { k1, k2, x }).where(Logic.lt(y, x)).find({ k1, k2 })
	})

const joined = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	const { y } = v(C, "c")
	return r.match(B, { k1, k2, x }).match(C, { k1, k2, y }).find({ k1, k2 })
})

/** The keys of B's rows of a positive x and of C's of a positive y, each with its value as x. */
const xSide = query(S)
	.rule((r) => {
		const { k1, k2, x } = v(B, "b")
		return r.match(B, { k1, k2, x }).where(Logic.gt(x, 0)).find({ k1, k2, x })
	})
	.rule((r) => {
		const { k1, k2, y } = v(C, "c")
		return r.match(C, { k1, k2, y }).where(Logic.gt(y, 0)).find({ k1, k2, x: y })
	})

/** The keys of C's rows of a negative y and of B's of a negative x, each with its value as y. */
const ySide = query(S)
	.rule((r) => {
		const { k1, k2, y } = v(C, "c")
		return r.match(C, { k1, k2, y }).where(Logic.lt(y, 0)).find({ k1, k2, y })
	})
	.rule((r) => {
		const { k1, k2, x } = v(B, "b")
		return r.match(B, { k1, k2, x }).where(Logic.lt(x, 0)).find({ k1, k2, y: x })
	})

/** `xSide` and `ySide` at their shared keys: a region of two unions, both binding k1 and k2. */
const pairs = query(S).rule((r) => {
	const { k1, k2, x } = v(xSide, "p")
	const { y } = v(ySide, "q")
	return r.match(xSide, { k1, k2, x }).match(ySide, { k1, k2, y }).find({ k1, k2, x, y })
})

const scanned = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	return r.match(B, { k1, k2, x }).where(Logic.gt(x, 0)).find({ k1, k2 })
})

/** B's positive rows with their x, a query `twice` reads twice. */
const positive = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	return r.match(B, { k1, k2, x }).where(Logic.gt(x, 0)).find({ k1, k2, x })
})

/** The keys at which B holds two positive rows: `positive` read twice at the same keys. */
const twice = query(S).rule((r) => {
	const { k1, k2, x: x1 } = v(positive, "first")
	const { x: x2 } = v(positive, "second")
	return r
		.match(positive, { k1, k2, x: x1 })
		.match(positive, { k1, k2, x: x2 })
		.where(Logic.lt(x1, x2))
		.find({ k1, k2 })
})

const folded = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	return r.match(B, { k1, k2, x }).find({ k1, k2, n: r.count() })
})

/** B's positive rows' keys and C's rows' keys `scanned` holds none of: a union one of whose rules negates a scan. */
const minus = query(S)
	.rule((r) => {
		const { k1, k2, x } = v(B, "b")
		return r.match(B, { k1, k2, x }).where(Logic.gt(x, 0)).find({ k1, k2 })
	})
	.rule((r) => {
		const { k1, k2, y } = v(C, "c")
		return r.match(C, { k1, k2, y }).where(r.not(scanned, { k1, k2 })).find({ k1, k2 })
	})

/** B's rows with C's at their keys: a region of two relations, both binding k1 and k2, each delivering a column. */
const paired = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	const { y } = v(C, "c")
	return r.match(B, { k1, k2, x }).match(C, { k1, k2, y }).find({ k1, k2, x, y })
})

/**
 * The keys at which `paired` holds two rows, the one below the other in both x and y: `paired` read twice at the same
 * keys, held once, its region read among the keys of an existence test's left side.
 */
const pairedTwice = query(S).rule((r) => {
	const { k1, k2, x: x1, y: y1 } = v(paired, "first")
	const { x: x2, y: y2 } = v(paired, "second")
	return r
		.match(paired, { k1, k2, x: x1, y: y1 })
		.match(paired, { k1, k2, x: x2, y: y2 })
		.where(Logic.lt(x1, x2))
		.where(Logic.lt(y1, y2))
		.find({ k1, k2 })
})

/** B's keys at the asked x: a query the statement's value restricts. */
const atX = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	return r
		.match(B, { k1, k2, x })
		.where(Logic.eq(x, param("x", int4)))
		.find({ k1, k2 })
})

/** The rows of A at the keys of B's rows at the asked x: a right side the statement's value drives. */
const driven = query(S).rule((r) => {
	const { k1, k2, v: value } = v(A, "a")
	return r
		.match(A, { k1, k2, v: value })
		.match(atX.bind({ x: param("x", int4) }), { k1, k2 })
		.find({ k1, k2, value })
})

/** A's rows of a positive k2, each with `either`'s rows at its k1. */
const attached = query(S)
	.rule((r) => {
		const { k1, k2, v: value } = v(A, "a")
		return r.match(A, { k1, k2, v: value }).where(Logic.gt(k2, 0)).find({ k1, k2, value })
	})
	.attach(
		"either",
		(row) =>
			query(S).rule((r) => {
				const { k2 } = v(either, "e")
				return r.match(either, { k1: row.k1, k2 }).find({ k2 })
			}),
		"array"
	)

/** A's rows of a positive k2, each with `either`'s row of the greatest k2 at its k1, if any. */
const latest = query(S)
	.rule((r) => {
		const { k1, k2, v: value } = v(A, "a")
		return r.match(A, { k1, k2, v: value }).where(Logic.gt(k2, 0)).find({ k1, k2, value })
	})
	.attach(
		"latest",
		(row) =>
			query(S)
				.rule((r) => {
					const { k2 } = v(either, "e")
					return r.match(either, { k1: row.k1, k2 }).find({ k2 })
				})
				.orderBy(["k2", "desc"])
				.take(1),
		"array"
	)

/** A's rows of a positive k2, each with `pairs`' rows at its k1: a region of two unions, both binding k1, read at it. */
const attachedJoin = query(S)
	.rule((r) => {
		const { k1, k2, v: value } = v(A, "a")
		return r.match(A, { k1, k2, v: value }).where(Logic.gt(k2, 0)).find({ k1, k2, value })
	})
	.attach(
		"pairs",
		(row) =>
			query(S).rule((r) => {
				const { k2, x, y } = v(pairs, "p")
				return r.match(pairs, { k1: row.k1, k2, x, y }).find({ k2, x, y })
			}),
		"array"
	)

/** A's rows of a positive k2, each with `paired`'s rows at its k1: a region of two relations, both binding k1, read at it. */
const attachedPaired = query(S)
	.rule((r) => {
		const { k1, k2, v: value } = v(A, "a")
		return r.match(A, { k1, k2, v: value }).where(Logic.gt(k2, 0)).find({ k1, k2, value })
	})
	.attach(
		"paired",
		(row) =>
			query(S).rule((r) => {
				const { k2, x, y } = v(paired, "p")
				return r.match(paired, { k1: row.k1, k2, x, y }).find({ k2, x, y })
			}),
		"array"
	)

/** The rows of A the shape's right side holds, or holds none of, by A's keys. */
const tested = (
	shape: Exclude<
		Shape,
		| "a match at the statement's value"
		| "an attachment of a union's rows"
		| "an attachment of a union's latest row"
		| "an attachment of a join of unions' rows"
		| "an attachment of a join's rows"
	>
) =>
	query(S).rule((r) => {
		const { k1, k2, v: value } = v(A, "a")
		const matched = r.match(A, { k1, k2, v: value })
		switch (shape) {
			case "a negation of a union":
				return matched.where(r.not(either, { k1, k2 })).find({ k1, k2 })
			case "a match of a union":
				return matched.match(either, { k1, k2 }).find({ k1, k2 })
			case "a negation of a join":
				return matched.where(r.not(joined, { k1, k2 })).find({ k1, k2 })
			case "a negation of a scan":
				return matched.where(r.not(scanned, { k1, k2 })).find({ k1, k2 })
			case "a negation of a query read twice":
				return matched.where(r.not(twice, { k1, k2 })).find({ k1, k2 })
			case "a negation of a fold":
				return matched.where(r.not(folded, { k1, k2 })).find({ k1, k2 })
			case "a negation of a union with a negation":
				return matched.where(r.not(minus, { k1, k2 })).find({ k1, k2 })
			case "a negation of a region read twice":
				return matched.where(r.not(pairedTwice, { k1, k2 })).find({ k1, k2 })
			case "a match of a union with a negation":
				return matched.match(minus, { k1, k2 }).find({ k1, k2 })
		}
	})

/** The read of a shape. */
const readOf = (shape: Shape): unknown => {
	switch (shape) {
		case "a match at the statement's value":
			return driven
		case "an attachment of a union's rows":
			return attached
		case "an attachment of a union's latest row":
			return latest
		case "an attachment of a join of unions' rows":
			return attachedJoin
		case "an attachment of a join's rows":
			return attachedPaired
		case "a negation of a union":
		case "a match of a union":
		case "a negation of a join":
		case "a negation of a scan":
		case "a negation of a query read twice":
		case "a negation of a fold":
		case "a negation of a union with a negation":
		case "a negation of a region read twice":
		case "a match of a union with a negation":
			return tested(shape)
	}
}

/** What a statement's levels read by name: its CTEs, and each FROM source of any level under its alias. */
interface Reads {
	readonly ctes: ReadonlyMap<string, Cte>
	readonly byAlias: ReadonlyMap<string, ReadonlyArray<FromSource>>
}

/** Every level of `statement`, at any depth: each core of each query, CTE, derived table and sub-link. */
const levelsOf = (statement: SqlStatement): ReadonlyArray<SelectCore> => {
	const found: Array<SelectCore> = []
	new Transform({
		...identityHooks,
		core: (c) => {
			found.push(c)
			return c
		}
	}).statement(statement)
	return found
}

/** The sources a level's FROM reads, each source of a join chain among them. */
const sourcesOf = (level: SelectCore): ReadonlyArray<FromSource> =>
	Arr.flatMap(level.from, (item) =>
		item.kind === "joins"
			? Arr.prepend(
					Arr.map(item.steps, (s) => s.source),
					item.first
				)
			: [item]
	)

/** The alias a source is read under, if any. */
const aliasOf = (source: FromSource): string | undefined => statedSourceAlias(source)

/** What `statement`'s levels read by name. */
const readsOf = (statement: SqlStatement): Reads => {
	const byAlias = new Map<string, Array<FromSource>>()
	for (const source of Arr.flatMap(levelsOf(statement), sourcesOf)) {
		const alias = aliasOf(source)
		if (alias !== undefined) {
			byAlias.set(alias, Arr.append(byAlias.get(alias) ?? [], source))
		}
	}
	return {
		ctes: new Map(
			Arr.flatMap(sentQueries(statement), (q) =>
				Arr.map(ctesOfWith(q.with), (c) => [c.name, c] as const)
			)
		),
		byAlias
	}
}

/** The query body a source reads, a derived table's or a query CTE's; none for any other source. */
const bodyOf = (reads: Reads, source: FromSource): OperandBody | undefined => {
	if (source.kind === "derived") {
		return source.query.body
	}
	if (source.kind === "cte") {
		const cte = reads.ctes.get(source.name)?.query
		return cte?.kind === "select" ? cte.body : undefined
	}
	return undefined
}

/** The levels of a body itself: a core, a query's body's, or each arm's of a set operation. */
const levelsIn = (body: OperandBody): ReadonlyArray<SelectCore> =>
	body.kind === "core"
		? [body]
		: body.kind === "select"
			? levelsIn(body.body)
			: Arr.flatMap(body.arms, levelsIn)

/** The one core a body is, through the queries that hold it; none for a set operation. */
const coreOf = (body: OperandBody): SelectCore | undefined =>
	body.kind === "core" ? body : body.kind === "select" ? coreOf(body.body) : undefined

/**
 * The source a column of `level` under the alias `table` reads: the one of the level's FROM under it, or, where its FROM
 * holds none, the one source of the statement under that alias where there is one (a correlation of a sub-link or a
 * step reads its enclosing level's row); none otherwise.
 */
const sourceNamed = (reads: Reads, level: SelectCore, table: string): FromSource | undefined => {
	const own = Arr.filter(sourcesOf(level), (s) => aliasOf(s) === table)
	const anywhere = reads.byAlias.get(table) ?? []
	const [source] = own.length > 0 ? own : anywhere.length === 1 ? anywhere : []
	return source
}

/**
 * `e`, an expression of `level`, each column it reads through a derived table or a CTE whose query is one core
 * replaced by the expression that core's target of that name computes, read so in turn (`seen` the cores read
 * through already): so a condition reads alike at every level that states it, over the columns of the relations the
 * lowest level reads, each column's source the one its alias names (`sourceNamed`).
 */
const resolvedIn = (
	reads: Reads,
	level: SelectCore,
	e: Expr,
	seen: ReadonlySet<SelectCore>
): Expr =>
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind !== "column" || x.table === undefined) {
				return x
			}
			const source = sourceNamed(reads, level, x.table)
			const body = source === undefined ? undefined : bodyOf(reads, source)
			const inner = body === undefined ? undefined : coreOf(body)
			if (inner === undefined || seen.has(inner)) {
				return x
			}
			const target = inner.targets[bodyPositionNames(inner).indexOf(x.column)]
			return target === undefined
				? x
				: resolvedIn(reads, inner, target.expr, new Set(Arr.append([...seen], inner)))
		}
	}).expr(e)

/** The conjuncts of a condition, an AND's each. */
const conjunctsOf = (filter: ReadonlyArray<Expr>): ReadonlyArray<Expr> =>
	Arr.flatMap(filter, (e) => (e.kind === "and" ? conjunctsOf(e.args) : [e]))

/** Each equality of `level`'s WHERE, its two operands as it states them. */
const equalitiesOf = (level: SelectCore): ReadonlyArray<readonly [Expr, Expr]> =>
	Arr.flatMap(conjunctsOf(level.where), (e) =>
		e.kind === "binary" && e.op === "=" ? [[e.left, e.right] as const] : []
	)

/** Each equality of `level`'s WHERE, its two operands read through what computes them (`resolvedIn`), in order. */
const equalitiesAt = (
	reads: Reads,
	level: SelectCore
): ReadonlyArray<readonly [string, string]> => {
	const at = (e: Expr): string => exprText(resolvedIn(reads, level, e, new Set([level])))
	return Arr.map(equalitiesOf(level), ([left, right]) => {
		const [a, b] = [at(left), at(right)]
		return Str.Order(a, b) <= 0 ? ([a, b] as const) : ([b, a] as const)
	})
}

/**
 * The values `e`, an expression of `level`, is held at on every row `level` delivers, each read through what computes
 * it (`resolvedIn`): each operand an equality of its WHERE equates to it, and for a column of a derived table or a CTE,
 * the source its alias names (`sourceNamed`, its own FROM's or a correlation's), those that query holds the column at
 * (`heldIn`). `seen` the cores read through already.
 */
const heldOf = (
	reads: Reads,
	level: SelectCore,
	e: Expr,
	seen: ReadonlySet<SelectCore>
): ReadonlyArray<string> => {
	const at = (x: Expr): string => exprText(resolvedIn(reads, level, x, new Set([level])))
	const self = at(e)
	const stated = Arr.flatMap(equalitiesOf(level), ([a, b]) =>
		at(a) === self ? [at(b)] : at(b) === self ? [at(a)] : []
	)
	if (e.kind !== "column" || e.table === undefined) {
		return stated
	}
	const source = sourceNamed(reads, level, e.table)
	const body = source === undefined ? undefined : bodyOf(reads, source)
	return body === undefined
		? stated
		: Arr.appendAll(stated, heldIn(reads, body, bodyPositionNames(body).indexOf(e.column), seen))
}

/**
 * The values a body holds its output at `position` at: its core's target's (`heldOf`), or those every arm of its set
 * operation holds there, a row of a set operation being a row of one arm or of each.
 */
const heldIn = (
	reads: Reads,
	body: OperandBody,
	position: number,
	seen: ReadonlySet<SelectCore>
): ReadonlyArray<string> => {
	switch (body.kind) {
		case "core": {
			const target = body.targets[position]
			return target === undefined || seen.has(body)
				? []
				: heldOf(reads, body, target.expr, new Set(Arr.append([...seen], body)))
		}
		case "select":
			return heldIn(reads, body.body, position, seen)
		case "setOp": {
			const [first, ...rest] = Arr.map(body.arms, (arm) => heldIn(reads, arm, position, seen))
			return Arr.filter(first, (w) => Arr.every(rest, (r) => Arr.contains(r, w)))
		}
	}
}

/**
 * Each equality `level` states of two operands held at one value (`heldOf`), `x = y` where `x` and `y` are each held
 * at a third `w` by it or by the queries that compute them, read through every core and every arm of a set operation.
 */
const impliedAt = (reads: Reads, level: SelectCore): ReadonlyArray<string> => {
	const at = (x: Expr): string => exprText(resolvedIn(reads, level, x, new Set([level])))
	const held = (x: Expr): ReadonlyArray<string> => heldOf(reads, level, x, new Set([level]))
	return Arr.flatMap(equalitiesOf(level), ([left, right]) => {
		const [x, y] = [at(left), at(right)]
		const other = held(right)
		return Arr.some(held(left), (w) => w !== x && w !== y && Arr.contains(other, w))
			? [`${x} = ${y}`]
			: []
	})
}

/**
 * What `level` states of its rows, each by its identity, read through what computes it (`resolvedIn`): each
 * membership (sql/identity.ts amongIdentity) and each equality of its WHERE, its two sides in either order.
 */
const statedAt = (reads: Reads, level: SelectCore): ReadonlyArray<string> => {
	const at = (e: Expr): Expr => resolvedIn(reads, level, e, new Set([level]))
	return Arr.appendAll(
		Arr.map(level.among, (m) => `among ${amongIdentity(amongColumnsMapped(m, at))}`),
		Arr.map(equalitiesAt(reads, level), ([a, b]) => `= ${a} ${b}`)
	)
}

/** The levels under `level` in its FROM, at any depth: each core of each derived table's and CTE's query it reads. */
const levelsUnder = (
	reads: Reads,
	level: SelectCore,
	seen: ReadonlySet<SelectCore>
): ReadonlyArray<SelectCore> =>
	Arr.flatMap(sourcesOf(level), (source) => {
		const body = bodyOf(reads, source)
		return body === undefined
			? []
			: Arr.flatMap(levelsIn(body), (x) =>
					seen.has(x)
						? []
						: Arr.prepend(levelsUnder(reads, x, new Set(Arr.append([...seen], x))), x)
				)
	})

/**
 * The levels of `level`'s chain: it and each query of one core its FROM reads, a derived table's or a CTE's, at any
 * depth (a region's chain and its fenced steps), never an arm of a set operation, a row of which is a row of one arm.
 */
const chainOf = (
	reads: Reads,
	level: SelectCore,
	seen: ReadonlySet<SelectCore>
): ReadonlyArray<SelectCore> =>
	Arr.prepend(
		Arr.flatMap(sourcesOf(level), (source) => {
			const body = bodyOf(reads, source)
			const inner = body === undefined ? undefined : coreOf(body)
			return inner === undefined || seen.has(inner)
				? []
				: chainOf(reads, inner, new Set(Arr.append([...seen], inner)))
		}),
		level
	)

/** A column every membership's columns are read as (`rowsOf`). */
const member = col("member", "column")

/**
 * The rows a membership is among, by its identity (sql/identity.ts amongIdentity) with each of its columns read as
 * one, so two memberships of one restriction's rows at one tuple of their key columns are one.
 */
const rowsOf = (m: Among): string => amongIdentity(amongColumnsMapped(m, () => member))

/**
 * A level's statements: what it states twice, what it states that a level under it states, each equality it states
 * of two operands held at one value (`impliedAt`), each restriction's rows its chain states two memberships of
 * (`chainOf`, `rowsOf`), and what the levels under it state.
 */
interface Statements {
	readonly twice: ReadonlyArray<string>
	readonly restated: ReadonlyArray<string>
	readonly implied: ReadonlyArray<string>
	readonly repeated: ReadonlyArray<string>
	readonly under: ReadonlyArray<string>
}

/** Each level's statements in `statement`. */
const statementsOf = (statement: SqlStatement): ReadonlyArray<Statements> => {
	const reads = readsOf(statement)
	return Arr.map(levelsOf(statement), (level) => {
		const stated = statedAt(reads, level)
		const levels = levelsUnder(reads, level, new Set([level]))
		const under = Arr.flatMap(levels, (x) => statedAt(reads, x))
		const below = new Set(under)
		const rows = Arr.map(
			Arr.flatMap(chainOf(reads, level, new Set([level])), (x) => x.among),
			rowsOf
		)
		return {
			twice: Arr.filter(stated, (s, i) => stated.indexOf(s) !== i),
			restated: Arr.filter(stated, (s) => below.has(s)),
			implied: impliedAt(reads, level),
			repeated: Arr.filter(rows, (s, i) => rows.indexOf(s) !== i),
			under
		}
	})
}

/**
 * No level of a statement's optimized lowering states a membership or an equality twice, nor one a level under it in
 * its FROM states already, nor an equality of two operands each held at one value.
 */
export const noLevelStatesAMembershipOrAnEqualityTwiceNorOneALevelUnderItInItsFromStatesAlready =
	property.exhaust(
		finite((source) =>
			source.draw(
				element<Shape>([
					"a negation of a union",
					"a match of a union",
					"a negation of a join",
					"a negation of a scan",
					"a negation of a query read twice",
					"a negation of a fold",
					"a negation of a union with a negation",
					"a negation of a region read twice",
					"a match of a union with a negation",
					"a match at the statement's value",
					"an attachment of a union's rows",
					"an attachment of a union's latest row",
					"an attachment of a join of unions' rows",
					"an attachment of a join's rows"
				])
			)
		),
		{
			needs: {},
			situations: ["a level over a membership", "a level over an equality"],
			check: (_, k: Case<Feature>) => (shape) =>
				Effect.sync(() => {
					const statement = succeeded(compileTemplate(readOf(shape), undefined, testCompile)).runs
						.optimized.statement
					const levels = statementsOf(statement.sql.source)
					const sql = statement.spec.sql
					assert.deepEqual(
						Arr.flatMap(levels, (l) => l.twice),
						[],
						`${shape}: no level states a membership or an equality twice\n${sql}`
					)
					assert.deepEqual(
						Arr.flatMap(levels, (l) => l.restated),
						[],
						`${shape}: no level states a membership or an equality a level under it states\n${sql}`
					)
					assert.deepEqual(
						Arr.flatMap(levels, (l) => l.implied),
						[],
						`${shape}: no level states an equality of two operands each held at one value\n${sql}`
					)
					assert.deepEqual(
						Arr.flatMap(levels, (l) => l.repeated),
						[],
						`${shape}: no level's chain states two memberships of one restriction's rows at one tuple of key columns\n${sql}`
					)
					const under = Arr.flatMap(levels, (l) => l.under)
					if (Arr.some(under, Str.startsWith("among "))) {
						k.note("a level over a membership")
					}
					if (Arr.some(under, Str.startsWith("= "))) {
						k.note("a level over an equality")
					}
				}),
			oracle: {
				kind: "specification",
				name: "in the optimized lowering no level states a membership or an equality twice, nor one a level under it in its FROM states already, nor an equality of two operands each held at one value by it or by the derived tables, CTEs and set operations that compute them, and no level and the queries of one core under it in its FROM state two memberships of one restriction's rows at one tuple of their key columns"
			},
			box: "a negation of a union of two rules, a join, a scan, a query read twice at its keys, a fold by its keys, a union with a negation and a region of two relations read twice; a match of either union; a match at the statement's value; an attachment of a union's rows, all of them or the latest; and an attachment of a join of unions' rows",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/conservative/context.ts",
					original: "\t\tconst restriction = placed.filter((e) => !held.includes(e))\n",
					replacement: "\t\tconst restriction = placed\n",
					why: "A node kept at its values states them again over a node under it that holds them: the take of the latest row, read apart at the parent's k1, restates it over the union whose every arm is read at it, and the property fails."
				},
				{
					file: "packages/engine/src/lower/shapes/union/index.ts",
					original: "\t\trestriction.filter((e) => !held.includes(e))\n",
					replacement: "\t\trestriction\n",
					why: "A union's arm states its restriction again over its region, which holds it at the occurrence its chain leads with: each rule of either union restates the keys it is read at, and the property fails."
				},
				{
					file: "packages/engine/src/lower/shapes/region/index.ts",
					original: "\t\theldUnder(env, p.occurrence.source, [entry]).length > 0 ||\n",
					replacement: "\t\tfalse ||\n",
					why: "A region states its restriction at an occurrence whose source holds it already: the occurrence of a query it reads, restricted at the keys itself, is equated to them again in the region's WHERE, and the property fails."
				},
				{
					file: "packages/engine/src/lower/shapes/region/index.ts",
					original: "\t\t(lowered.sites.get(p.occurrence)?.held ?? noRestriction).some(\n",
					replacement: "\t\tnoRestriction.some(\n",
					why: "A region states its restriction at an occurrence whose row site's read states it already: C, read at its key set at the parent's k1, is equated to the parent's k1 again in the region's WHERE over the site's rows, and the property fails."
				},
				{
					file: "packages/engine/src/lower/shapes/region/index.ts",
					original: "\treturn keys.filter((k) => !fixed.has(k))\n",
					replacement: "\treturn keys\n",
					why: "A key set keys a column the restriction holds at one value, and a row site reads it at the rows before it as well: C, read at a key set of the parent's k1 where it is read once, states its k1 equal to the parent's and to the key set's, a DISTINCT of B's k1 held at the parent's, two operands held at one value, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/context.ts",
					original:
						'\tif (\n\t\tnode.kind === "AntiJoin" ||\n\t\t(node.kind === "MarkJoin" && column !== node.mark) ||\n\t\t(node.kind === "SemiJoin" && semiJoinDriven(node) === undefined)\n\t) {\n',
					replacement: "\tif (false) {\n",
					why: "What an existence test's left side holds counts for nothing above the test: a reader of the test restates the values its left side is read at, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/context.ts",
					original:
						'\tif (\n\t\tnode.kind === "AntiJoin" ||\n\t\t(node.kind === "MarkJoin" && column !== node.mark) ||\n\t\t(node.kind === "SemiJoin" && semiJoinDriven(node) === undefined)\n\t) {\n',
					replacement:
						'\tif (\n\t\t(node.kind === "MarkJoin" && column !== node.mark) ||\n\t\t(node.kind === "SemiJoin" && semiJoinDriven(node) === undefined)\n\t) {\n',
					why: "What an anti-join's left side holds counts for nothing above it: the rule of the union that negates a scan, its left side C read at the union's keys, has them restated by its arm, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
					original:
						"e.pair.left === p.left && e.pair.right === p.right && placed.held.includes(e.entry)",
					replacement: "false",
					why: "An existence test's witness restates each pair its right side is read at already: the right side, seeking the left row's values itself, is equated to them again in the witness's condition, and the property fails."
				},
				{
					file: "packages/engine/src/lower/shapes/semi-join/index.ts",
					original: "\t\trestriction.filter((e) => !placed.held.includes(e))\n",
					replacement: "\t\trestriction\n",
					why: "A read per driving row restates the values its node holds already: A, read once for each of B's rows at the asked x at their keys, which its region seeks, states them again in the read's WHERE, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
					original: "\t\trows.map,\n\t\trestriction.filter((e) => !placed.held.includes(e))\n",
					replacement: "\t\trows.map,\n\t\trestriction\n",
					why: "The right side held at the left side's keys restates their membership over a node that holds it: its CTE states the membership again over the union, the query read twice or the fold, each of which holds it inside, and the property fails."
				},
				{
					file: "packages/engine/src/lower/shapes/aggregate/index.ts",
					original: "\t\trestriction.filter((e) => !held.includes(e))\n",
					replacement: "\t\trestriction\n",
					why: "A fold restates its restriction over its input, which holds it: the fold by the keys, its region read among the left side's keys, states the membership again beside its GROUP BY, and the property fails."
				},
				{
					file: "packages/engine/src/lower/shapes/attach/index.ts",
					original: "correlated.flatMap((c) => (held.includes(c.entry) ? [] : [c.equality]))",
					replacement: "correlated.map((c) => c.equality)",
					why: "An attachment's rows restate the parent's values its child holds: the latest row's take, read at the parent's k1, is equated to it again in the attachment's query, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/match-region/index.ts",
					original: "\t\t\t\t} else if (!fixed.has(b.v)) {\n",
					replacement: "\t\t\t\t} else {\n",
					why: "A region read at one value of a class equates its bindings again: the join of two unions, each arm read at the parent's k1, equates the one union's k1 to the other's though every arm of both holds it at the parent's, and the property fails."
				},
				{
					file: "packages/engine/src/lower/shapes/region/index.ts",
					original: "\tconst fixedClasses = new Set(equal.map(({ v }) => classOf(v)))\n",
					replacement: "\tconst fixedClasses = new Set<VarId>()\n",
					why: "No class counts as held at one value: the join of two unions, each arm read at the parent's k1, equates the one union's k1 to the other's though every arm of both holds it at the parent's, and the property fails."
				},
				{
					file: "packages/engine/src/lower/shapes/region/index.ts",
					original: "p.own.size > 0 && bound.every((q, j) => j === i || !covers(p, i, q, j))",
					replacement: "p.own.size > 0",
					why: "A region states a restriction's membership at each occurrence binding its classes: the region of B and C read among the left side's keys, held once, holds B's (k1, k2) among them at its lead and C's at its fenced step, though C is equal to B at both, and the property fails."
				}
			]
		}
	)
