/**
 * An existence test reads its right side at its left side's values where that side reads a stored relation and its join
 * columns restrict every relation it reads (lower/optimize/cte-policy rightAtLeft), in one of two forms, each bounded
 * where the other is not. A right side that holds no set at the left row is probed per left row
 * (lower/conservative/semi-join/exists.ts existenceTest): a step correlated inside the test, the join's equalities
 * inside the step, read apart by its OFFSET 0 (lower/conservative/step fencedRead), the test's own condition empty and
 * no WITH at any depth, so PostgreSQL never pulls it up and runs it once for each left row its reader reads, stopping
 * where that reader stops: a take of the head of a queue of 10,000 rows read 38 buffers where the right side at every
 * left row's keys read about 9,000 (PostgreSQL 19). A right side that holds a set, which a probe would derive again at
 * each left row (an EXISTS whose query holds a WITH is a subplan PostgreSQL rescans per left row, each CTE of it that
 * reads the row derived again at each, src/backend/executor/nodeSubplan.c ExecScanSubPlan; a query it reads twice a
 * probe holds so, a WITH inside the test the plan contract every lowering is checked against refuses,
 * test/support/oracle/verify/sublinks.ts), is held at the left side's keys (exists.ts atLeftKeys), three reads of sets,
 * none correlated with a row: the left side held once, a MATERIALIZED CTE; the right side held once at the DISTINCT
 * values the left side's rows hold of its join columns, taken together (sql/ast.ts Among), `SELECT DISTINCT … FROM <the
 * left side's CTE>`; and the test a NOT EXISTS reading the right side's CTE alone under the join's pairs, no WITH of
 * its own, which PostgreSQL pulls up into an anti-join of two CTE scans, its parameterizations those of two scans. In a
 * bare NOT EXISTS, PostgreSQL pulls such a side up into the anti-join and plans the parameterizations of every subset
 * of its relations by the left side's: on edullm's ledger grade write (KDL-runtime, grizzle 3821324d3) an anti-join on
 * six key columns over 56 relations planned in 17 s, the statement's 32 such reads past 8.5 minutes and 43.8 GB; and an
 * estimate picks the anti-join's method, a hash join reading even a scan of one relation at whatever the left side
 * fixes of it. A right side that holds a set and reads its left row besides, a query the negation binds at a column of
 * its left row, is held at the DISTINCT tuples the left side holds of its join columns and of the columns it reads
 * (exists.ts perKey), derived once at each tuple, never inside the NOT EXISTS its left rows rescan. A right side that
 * reads one relation in two arms, two copies of one scan the statement holds once (cte-policy copyClassesOf), holds no
 * set at the row: its probe reads the statement's CTE of them and holds none again (lower/conservative/dispatch.ts
 * sharedOf).
 *
 * The box, exhausted: a negation of a query over one relation, over a join of two, over a query it reads twice at the
 * keys, over a query it binds at its left row over a relation read twice, over a fold by the negation's keys, over a
 * union of two relations, over a union of one relation's two reads it binds at its left row, over a fold whose count
 * the negation binds, over a fold at the statement's value, which it restricts, and over a closed relation's rows,
 * which no table holds.
 *
 * Oracle: specification, the rule: the scan of one relation, the fold by the negation's keys, the union of two
 * relations and the union of one relation's two reads, which hold no set at the left row (a fold or a union the row's
 * values reach, each arm or the keys below the aggregate at them, cte-policy holdsAtRow), are probed per left row, the
 * NOT EXISTS over a fenced step whose WHERE holds the join's equalities, no condition of its own and no WITH; the join
 * of two stored relations, the query read twice at the keys and the query bound at the left row over a relation read
 * twice, which hold one, are held at the left side's keys, no correlated sub-link of either lowering holding a WITH, the
 * NOT EXISTS over the right side's CTE under the join's pairs, a CTE holding its join columns among the DISTINCT values
 * of another CTE, the left side's; the fold whose count is bound stays in a bare NOT EXISTS, its equalities its own
 * condition, a column no relation it reads holds, past which the left side's values would derive the fold whole; so do
 * the fold the statement's value restricts, small, derived once where it stands and read as a set (edullm's
 * PERF-COMMIT submit at 100x: the call's previous attempts, 20 rows, which a step per left row folded again for each
 * of 1,650,480 processed attempts, 11.3 s), and the closed relation's rows, which no index reads at any values.
 *
 * Features: a right side probed per left row; a right side held at the left side's keys; a right side left in NOT
 * EXISTS.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { closedId, natural, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import type { Cte, Expr, OperandSelect, SqlStatement } from "#compiler/sql/ast.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { sublinkViolations } from "#test/support/oracle/verify/sublinks.ts"
import { sentQueries } from "#test/support/sent.ts"

const A = relation("A", { k1: int4, k2: int4, v: natural }, ["k1", "k2"])
const B = relation("B", { k1: int4, k2: int4, x: int4 }, ["k1", "k2", "x"])
const C = relation("C", { k1: int4, k2: int4, y: int4 }, ["k1", "k2", "y"])
const Mark = closed.ordered("Mark", ["low", "high"])
/** A closed relation of A's keys by their mark: its rows the schema's own, held by no table. */
const D = closed.relation(
	"D",
	{ mark: closedId(Mark), k1: int4, k2: int4 },
	["mark"],
	[
		{ mark: "low", k1: 1, k2: 1 },
		{ mark: "high", k1: 2, k2: 2 }
	]
)
const S = schema("ExistencePerRow", [A, B, C, Mark, D], [])

type Shape =
	| "a scan of one source"
	| "a join of two sources"
	| "a query read twice at the keys"
	| "a query bound at the left row over a source read twice"
	| "a fold by the negation's keys"
	| "a union of two sources"
	| "a union of one source's two reads bound at the left row"
	| "a fold whose count is bound"
	| "a fold at the statement's value"
	| "a closed relation's rows"

type Feature =
	| "a right side probed per left row"
	| "a right side held at the left side's keys"
	| "a right side left in NOT EXISTS"

const scanned = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	return r.match(B, { k1, k2, x }).where(r.gt(x, 0)).find({ k1, k2 })
})

const joined = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	const { y } = v(C, "c")
	return r.match(B, { k1, k2, x }).match(C, { k1, k2, y }).find({ k1, k2 })
})

/** B's positive rows with their x, a query `twice` reads twice. */
const positive = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	return r.match(B, { k1, k2, x }).where(r.gt(x, 0)).find({ k1, k2, x })
})

/** The keys at which B holds two positive rows: `positive` read twice at the same keys, a node read twice. */
const twice = query(S).rule((r) => {
	const { k1, k2, x: x1 } = v(positive, "first")
	const { x: x2 } = v(positive, "second")
	return r
		.match(positive, { k1, k2, x: x1 })
		.match(positive, { k1, k2, x: x2 })
		.where(r.lt(x1, x2))
		.find({ k1, k2 })
})

/**
 * The k1 at which B holds a row whose x lies below another's, that one below the asked x: B read twice, a source the
 * region reads more than once, its bound the parameter a negation binds to its left row's k2.
 */
const pairedBelow = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	const { k2: k2c, x: xc } = v(B, "c")
	return r
		.match(B, { k1, k2, x })
		.match(B, { k1, k2: k2c, x: xc })
		.where(r.lt(x, xc), r.lt(xc, r.param("x", int4)))
		.find({ k1 })
})

const folded = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	return r.match(B, { k1, k2, x }).find({ k1, k2, n: r.count() })
})

/** B's keys and C's, one union of two rules, each arm a scan of one relation. */
const either = query(S)
	.rule((r) => {
		const { k1, k2, x } = v(B, "b")
		return r.match(B, { k1, k2, x }).find({ k1, k2 })
	})
	.rule((r) => {
		const { k1, k2, y } = v(C, "c")
		return r.match(C, { k1, k2, y }).find({ k1, k2 })
	})

/**
 * B's k2 at the asked k1 where its x is positive or negative, one union of two rules each reading B, two copies of one
 * scan (cte-policy copyClassesOf) the statement holds once, its parameter the one a negation binds to its left row's k1.
 */
const signedAt = query(S)
	.rule((r) => {
		const { k2, x } = v(B, "b")
		return r
			.match(B, { k1: r.param("k", int4), k2, x })
			.where(r.gt(x, 0))
			.find({ k2 })
	})
	.rule((r) => {
		const { k2, x } = v(B, "b")
		return r
			.match(B, { k1: r.param("k", int4), k2, x })
			.where(r.lt(x, 0))
			.find({ k2 })
	})

/** The fold by the keys at the asked k1, a fold the statement's value restricts: its rows few, derived once. */
const foldedAt = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	return r
		.match(B, { k1, k2, x })
		.where(r.eq(k1, r.param("k", int4)))
		.find({ k1, k2, n: r.count() })
})

/** The closed relation's keys of one mark: a scan of no table. */
const marked = query(S).rule((r) => {
	const { k1, k2 } = v(D, "d")
	return r.match(D, { k1, k2, mark: "high" }).find({ k1, k2 })
})

/** The rows of A no fact of the right side matches, by the shape's bindings. */
const negated = (shape: Shape) =>
	query(S).rule((r) => {
		const { k1, k2, v: value } = v(A, "a")
		const matched = r.match(A, { k1, k2, v: value })
		switch (shape) {
			case "a scan of one source":
				return matched.where(r.not(scanned, { k1, k2 })).find({ k1, k2 })
			case "a join of two sources":
				return matched.where(r.not(joined, { k1, k2 })).find({ k1, k2 })
			case "a query read twice at the keys":
				return matched.where(r.not(twice, { k1, k2 })).find({ k1, k2 })
			case "a query bound at the left row over a source read twice":
				return matched.where(r.not(pairedBelow.bind({ x: k2 }), { k1 })).find({ k1, k2 })
			case "a fold by the negation's keys":
				return matched.where(r.not(folded, { k1, k2 })).find({ k1, k2 })
			case "a union of two sources":
				return matched.where(r.not(either, { k1, k2 })).find({ k1, k2 })
			case "a union of one source's two reads bound at the left row":
				return matched.where(r.not(signedAt.bind({ k: k1 }), { k2 })).find({ k1, k2 })
			case "a fold whose count is bound":
				return matched.where(r.not(folded, { k1, n: value })).find({ k1, k2 })
			case "a fold at the statement's value":
				return matched
					.where(r.not(foldedAt.bind({ k: r.param("k", int4) }), { k1, k2 }))
					.find({ k1, k2 })
			case "a closed relation's rows":
				return matched.where(r.not(marked, { k1, k2 })).find({ k1, k2 })
		}
	})

/** How a test reads its right side: a probe per left row, held at the left side's keys, a bare test, or neither. */
type TestForm = "a probe per left row" | "held at the left side's keys" | "a bare test" | "neither"

/** Every NOT EXISTS the statement tests, at any depth. */
const notExistsIn = (
	statement: SqlStatement
): ReadonlyArray<Extract<Expr, { readonly kind: "exists" }>> => {
	const found: Array<Extract<Expr, { readonly kind: "exists" }>> = []
	new Transform({
		...identityHooks,
		expr: (e) => {
			if (e.kind === "exists" && e.not) {
				found.push(e)
			}
			return e
		}
	}).statement(statement)
	return found
}

/** Every CTE the statement defines, at any depth, by its name. */
const ctesIn = (statement: SqlStatement): ReadonlyMap<string, Cte> =>
	new Map(
		Arr.flatMap(sentQueries(statement), (q) =>
			Arr.map(q.with?.ctes ?? [], (c) => [c.name, c] as const)
		)
	)

/** Whether `q` is fenced, read apart by its OFFSET 0. */
const fencedQuery = (q: OperandSelect): boolean =>
	q.offset?.kind === "literal" && q.offset.value.kind === "int" && q.offset.value.value === 0n

/**
 * Whether `cte` holds its join columns among the DISTINCT values of another CTE than itself: a query inside its own, a
 * DISTINCT core reading that other CTE, its rows the membership's (sql/ast.ts Among). The binding states a membership
 * of one column as an `= ANY` of that query's ARRAY, one of several as its level's item, the query a derived table
 * whose columns the level's equal (sql/bind.ts amongEntries).
 */
const amongAnother = (cte: Cte): boolean =>
	cte.query.kind === "select" &&
	Arr.some(
		sentQueries(cte.query),
		(q) =>
			q !== cte.query &&
			q.body.kind === "core" &&
			q.body.distinct === true &&
			Arr.some(q.body.from, (s) => s.kind === "cte" && s.name !== cte.name)
	)

/**
 * The form of the statement's one NOT EXISTS: a test with no condition of its own and no WITH at any depth reading one
 * derived table, an inner query fenced by OFFSET 0 whose own WHERE holds the join's equalities, a probe per left row; a
 * test reading one CTE under its own WHERE, the join's pairs, the CTE holding a join column among the DISTINCT values
 * of another (amongAnother), held at the left side's keys; a test whose own WHERE holds the equalities over one
 * unfenced derived table, a bare test; anything else, neither.
 */
const testOf = (statement: SqlStatement): TestForm => {
	const [only, ...more] = notExistsIn(statement)
	const test = only?.query.body
	if (only === undefined || test?.kind !== "core" || more.length > 0) {
		return "neither"
	}
	const [read, ...others] = test.from
	if (read === undefined || others.length > 0) {
		return "neither"
	}
	const own = test.where !== undefined
	if (read.kind === "cte") {
		const held = ctesIn(statement).get(read.name)
		return own && held !== undefined && amongAnother(held)
			? "held at the left side's keys"
			: "neither"
	}
	if (read.kind !== "derived") {
		return "neither"
	}
	if (!fencedQuery(read.query)) {
		return own ? "a bare test" : "neither"
	}
	const inner = read.query.body
	const held = Arr.some(sentQueries(only.query), (q) => q.with !== undefined)
	return !own && !held && inner.kind === "core" && inner.where !== undefined
		? "a probe per left row"
		: "neither"
}

/** The shape's right side's form by the rule: a probe where it holds no set, held at the keys where it holds one. */
const formOf = (shape: Shape): TestForm => {
	switch (shape) {
		case "a scan of one source":
		case "a fold by the negation's keys":
		case "a union of two sources":
		case "a union of one source's two reads bound at the left row":
			return "a probe per left row"
		case "a join of two sources":
		case "a query read twice at the keys":
		case "a query bound at the left row over a source read twice":
			return "held at the left side's keys"
		case "a fold whose count is bound":
		case "a fold at the statement's value":
		case "a closed relation's rows":
			return "a bare test"
	}
}

/** The feature a form exercises. */
const featureOf = (form: TestForm): Feature =>
	form === "a probe per left row"
		? "a right side probed per left row"
		: form === "held at the left side's keys"
			? "a right side held at the left side's keys"
			: "a right side left in NOT EXISTS"

/**
 * An existence test probes a right side that holds no set once per left row, a fenced step with no WITH, a scan, a fold
 * by its keys, a union, or a union of one relation's two reads it binds at its left row, and holds one that holds a
 * set, a join of several sources, a query read twice or one bound at its left row over a relation read twice, at its
 * left side's keys: both sides held once as sets, the test a NOT EXISTS between them.
 */
export const anExistenceTestProbesARightSideThatHoldsNoSetPerLeftRowAndHoldsOneThatHoldsASetAtItsLeftSidesKeys =
	property.exhaust(
		finite((source) =>
			source.draw(
				element<Shape>([
					"a scan of one source",
					"a join of two sources",
					"a query read twice at the keys",
					"a query bound at the left row over a source read twice",
					"a fold by the negation's keys",
					"a union of two sources",
					"a union of one source's two reads bound at the left row",
					"a fold whose count is bound",
					"a fold at the statement's value",
					"a closed relation's rows"
				])
			)
		),
		{
			needs: {},
			situations: [
				"a right side probed per left row",
				"a right side held at the left side's keys",
				"a right side left in NOT EXISTS"
			],
			check: (_, k: Case<Feature>) => (shape) =>
				Effect.sync(() => {
					const template = succeeded(compileTemplate(negated(shape), undefined, testCompile))
					for (const run of [template.runs.optimized, template.runs.conservative]) {
						assert.deepEqual(
							sublinkViolations(run.statement.sql.bound),
							[],
							`${shape}: no correlated sub-link holds a WITH where it reads the left row\n${run.statement.spec.sql}`
						)
					}
					const statement = template.runs.conservative.statement
					const sql = statement.spec.sql
					const form = formOf(shape)
					assert.equal(
						testOf(statement.sql.bound),
						form,
						`${shape}: the right side ${form}\n${sql}`
					)
					k.note(featureOf(form))
				}),
			oracle: {
				kind: "specification",
				name: "a right side of one stored relation, a fold by the keys, a union of two relations or a union of one relation's two reads bound at the left row, which holds no set at the left row, is probed per left row, a fenced step with no WITH; one of several sources, a query read twice at the keys or a query bound at the left row over a relation read twice, which holds one, is held at the left side's keys, its NOT EXISTS reading that CTE alone, no correlated sub-link holding a WITH; a fold whose count is bound, a fold the statement's value restricts and a closed relation's rows stay in a bare NOT EXISTS"
			},
			box: "a negation of a query over one relation, a join of two, a query read twice at the keys, a query bound at its left row over a relation read twice, a fold by its keys, a union of two relations, a union of one relation's two reads bound at its left row, a fold whose count it binds, a fold at the statement's value, and a closed relation's rows",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
					original: "\t\t!readsStored(node.right) ||\n",
					replacement: "\t\ttrue ||\n",
					why: "Every right side stays in a bare NOT EXISTS: the scan, the join and the fold by the keys are tested there, which PostgreSQL pulls up, plans every parameterization of and joins by the method an estimate picks, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
					original: '\tpostorder([node], (n) => inputsOf(n)).some((n) => n.kind === "Base")',
					replacement: "\tpostorder([node], (n) => inputsOf(n)).length > 0",
					why: "A right side that reads no stored relation is read at the left side's values too: the closed relation's rows, which no index reads, are probed at every row of A for nothing, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
					original: '\treturn { at: holdsAtRow(node.right) ? "keys" : "row", pairs: on }\n',
					replacement: '\treturn { at: "keys", pairs: on }\n',
					why: "A right side that holds no set is held at the left side's keys too: the scan of one relation is derived once at the keys of every left row, where a probe per left row stops where its reader stops, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
					original: '\treturn { at: holdsAtRow(node.right) ? "keys" : "row", pairs: on }\n',
					replacement: '\treturn { at: "row", pairs: on }\n',
					why: "A right side that holds a set is probed per left row too: the query read twice is held as a WITH inside the NOT EXISTS at the left row, a test PostgreSQL rescans at each left row deriving it again for each, which the plan contract every lowering is checked against refuses (test/support/oracle/verify/sublinks.ts); the join of two stored relations is probed per left row, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
					original: '\treturn { at: holdsAtRow(node.right) ? "keys" : "row", pairs: on }\n',
					replacement:
						'\treturn { at: outerOf(node.right).some((c) => c.node === node.left.id) || !holdsAtRow(node.right) ? "row" : "keys", pairs: on }\n',
					why: "A right side that reads its left row is probed per left row though it holds a set, as RED-D2 first had it: the query bound at the left row's k2 over B read twice holds its shared read of B as a WITH inside the NOT EXISTS, which PostgreSQL rescans at each left row deriving it again for each (public-programs.test.ts at rotating seed 0x1a38779f, case 211), the plan contract refuses it, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
					original: '\t\t\tn.kind === "Recursive" ||\n',
					replacement: "\t\t\tcomputedApart(n) ||\n",
					why: "A right side counts as holding a set wherever it reads a computation apart, as RED-D2 first had it: the fold by the keys and the union of two relations, which the left row's values reach, each arm or the keys below the aggregate at them, no WITH, are held at the left side's keys, the left side's CTE read again in each arm (take-partition's union under one occurrence read 416.88 rows so where at its row it read 232.92), and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
					original:
						'\t\t\t\t\tn.occurrences.filter((o) => o.source.kind === "Base").length > 1))\n',
					replacement: "\t\t\t\t\tfalse))\n",
					why: "A region of two stored relations counts as holding no set at the left row: the join of two sources, which the rule holds at the left side's keys (a region's chain may read a stored step at the key set of a prefix of the step before it, cte-policy chainPrefix, a CTE of the region's query), is probed per left row, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
					original: "\t\t\t\trestriction.filter((e) => !placed.held.includes(e))\n",
					replacement: "\t\t\t\t[]\n",
					why: "The right side is held at no keys: its CTE derives every row of it, the left side's keys restricting nothing it reads, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
					original: "\t\t\tconjunction([...condition(cx.inSublink(), r.map, noPair), ...own])\n",
					replacement: "\t\t\tundefined\n",
					why: "The test meets the right side's CTE under no pair: it asks whether the right side holds any row at the left side's keys at all, not at the row's, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
					original: "\t\t!restrictedByKeys(\n",
					replacement: "\t\t!(() => true)(\n",
					why: "A right side is read at the left side's values though a join column stops at its fold's count: the fold whose count is bound is held at the left side's keys, its count among the left side's values, a column no relation it reads holds, so the fold is derived whole, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
					original: "\t\t(restrictedWithin(node.right, node) && !leftLeads(node)) ||\n",
					replacement: "",
					why: "A right side the statement's value restricts is read at the left side's values too, as 2bdab1f6f's was read per left row: the fold at the asked k1, a few rows derived once where it stands, is restricted again by every key of A, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
					original: "\t\t\t\t\tvalueEqualities(node).length > 0 ||\n",
					replacement: "\t\t\t\t\tfalse ||\n",
					why: "A filter at the statement's value restricts nothing, as before: the fold at the asked k1, whose filter the checked DAG keeps above the fold's region, counts as unrestricted and is held at the left side's keys."
				},
				{
					file: "packages/engine/src/lower/conservative/dispatch.ts",
					original: "\t\t\t\t\tframeSharing(outer, c) === undefined\n",
					replacement: "\t\t\t\t\ttrue\n",
					why: "A frame holds again a class of copies a frame around it holds: the probe of the union reading B in each arm at the left row's k1 holds B's one CTE as a WITH inside the NOT EXISTS, which PostgreSQL rescans at each left row (public-programs.test.ts at rotating seed 0x6580172d, case 65; public.test.ts at floor seed 0x39a851bd, case 30), the plan contract refuses it, and the property fails."
				}
			]
		}
	)
