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
 * probe holds so, a WITH inside the test the plan check every lowering is held to refuses,
 * test/support/oracle/verify/correlated.ts), is held at the left side's keys (exists.ts atLeftKeys), three reads of sets,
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
 * A test held at its left side's keys holds its left side's CTE at the values the level that reads it fixes its columns
 * at, each a condition of the CTE's own WHERE (exists.ts heldAt, lower/conservative/context.ts restrictsInside): the
 * CTE is a fence no condition over the test's rows crosses, so a reader's condition over them leaves the left side read
 * whole, every unit's rows where the reader reads one unit's, a read of a unit's rows that binds no key of it (metis's
 * networks in force of an organization at 47eea4ef, BorrowRefused on unit Org). A region fixes the columns of the
 * occurrence that reads the test at its constants and at the rows of the occurrences placed before it, and places that
 * occurrence after one its fence waits for (match-region/index.ts atFixedValues, fenceWaits); a region, a fold's keys
 * and a union's arms over the test carry the values on to it (context.ts heldInside), each column once, each read of a
 * node on the way at its own values; and a test a region reads twice is held at no value one of its reads fixes, one
 * CTE both reads read, which a value of one read would hold at that read's rows alone. A test read LATERAL to a row
 * (of a relation matched before or after it, a correlation, a region over it) is held at no keys: a LATERAL derived
 * table holds no set at keys its outer row does not fix, which PostgreSQL would derive again at each of its rows
 * (lower/conservative/context.ts openCtes), so the test is probed per left row there.
 *
 * The box, exhausted: a negation of a query over one relation, over a join of two, over a query it reads twice at the
 * keys, over a query it binds at its left row over a relation read twice, over a fold by the negation's keys, over a
 * union of two relations, over a union of one relation's two reads it binds at its left row, over a fold whose count
 * the negation binds, over a fold at the statement's value, which it restricts, and over a closed relation's rows,
 * which no table holds; and a negation held at its left side's keys whose rows are read at a parameter, at the row of a
 * relation matched before it and after it, through a region, a fold and a union over it at a parameter, through a
 * region that reads it twice at a parameter and at a correlation to a relation's row, and, its right side a query read
 * twice, through a region over it read at two parameters and through a fold at a parameter over a region that reads it
 * twice.
 *
 * Oracle: specification, the rule: the scan of one relation, the fold by the negation's keys, the union of two
 * relations and the union of one relation's two reads, which hold no set at the left row (a fold or a union the row's
 * values reach, each arm or the keys below the aggregate at them, cte-policy holdsAtRow), are probed per left row, the
 * NOT EXISTS over a fenced step whose WHERE holds the join's equalities, no condition of its own and no WITH; the join
 * of two stored relations, the query read twice at the keys and the query bound at the left row over a relation read
 * twice, which hold one, are held at the left side's keys, no correlated sub-link of either lowering holding a WITH,
 * the NOT EXISTS over the right side's CTE under the join's pairs, a CTE holding its join columns among the DISTINCT
 * values of another CTE, the left side's; the fold whose count is bound stays in a bare NOT EXISTS, its equalities its
 * own condition, a column no relation it reads holds, past which the left side's values would derive the fold whole; so
 * do the fold the statement's value restricts, small, derived once where it stands and read as a set (edullm's
 * PERF-COMMIT submit at 100x: the call's previous attempts, 20 rows, which a step per left row folded again for each of
 * 1,650,480 processed attempts, 11.3 s), and the closed relation's rows, which no index reads at any values. The left
 * side's CTE of a test held at its left side's keys holds, as conditions of its own WHERE, each column its reader
 * fixes, once: a parameter the occurrence that reads it fixes, through a fold's keys or a union's arm over it; nothing
 * where a region reads it twice; and a test read LATERAL to a row is held in no CTE. The optimized run holds each read
 * of a region over the test read at two parameters at its own parameter, and, under a fold at a parameter over a
 * region that reads the test twice, no left side at a value of one read.
 *
 * Features: a right side probed per left row; a right side held at the left side's keys; a right side left in NOT
 * EXISTS; a left side held at a parameter; a test probed per left row inside the LATERAL that reads it; a left side
 * read whole; a left side held
 * at each read's own parameter; a left side read twice held at no value of one read.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, natural, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import {
	type Among,
	type Cte,
	type CteBody,
	ctesOfWith,
	type Expr,
	type OperandSelect,
	readConditions,
	sourceQualifier,
	type SqlStatement
} from "#compiler/sql/ast.ts"
import { amongRows } from "#compiler/sql/build.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { correlatedViolations } from "#test/support/oracle/verify/correlated.ts"
import { sentQueries, sentSources } from "#test/support/sent.ts"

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
	return r.match(B, { k1, k2, x }).where(Logic.gt(x, 0)).find({ k1, k2 })
})

const joined = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	const { y } = v(C, "c")
	return r.match(B, { k1, k2, x }).match(C, { k1, k2, y }).find({ k1, k2 })
})

/** B's positive rows with their x, a query `twice` reads twice. */
const positive = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	return r.match(B, { k1, k2, x }).where(Logic.gt(x, 0)).find({ k1, k2, x })
})

/** The keys at which B holds two positive rows: `positive` read twice at the same keys, a node read twice. */
const twice = query(S).rule((r) => {
	const { k1, k2, x: x1 } = v(positive, "first")
	const { x: x2 } = v(positive, "second")
	return r
		.match(positive, { k1, k2, x: x1 })
		.match(positive, { k1, k2, x: x2 })
		.where(Logic.lt(x1, x2))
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
		.where(Logic.lt(x, xc), Logic.lt(xc, param("x", int4)))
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
			.match(B, { k1: param("k", int4), k2, x })
			.where(Logic.gt(x, 0))
			.find({ k2 })
	})
	.rule((r) => {
		const { k2, x } = v(B, "b")
		return r
			.match(B, { k1: param("k", int4), k2, x })
			.where(Logic.lt(x, 0))
			.find({ k2 })
	})

/** The fold by the keys at the asked k1, a fold the statement's value restricts: its rows few, derived once. */
const foldedAt = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	return r
		.match(B, { k1, k2, x })
		.where(Logic.eq(k1, param("k", int4)))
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
					.where(r.not(foldedAt.bind({ k: param("k", int4) }), { k1, k2 }))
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
			Arr.map(ctesOfWith(q.with), (c) => [c.name, c] as const)
		)
	)

/** Whether `q` is fenced, read apart by its fence (sql/ast.ts Fence). */
const fencedQuery = (q: OperandSelect): boolean => q.fence !== "none"

/** Every membership `q` holds, at any depth: each level's (sql/ast.ts Among). */
const membershipsIn = (q: OperandSelect): ReadonlyArray<Among> => {
	const found: Array<Among> = []
	new Transform({
		...identityHooks,
		core: (c) => {
			for (const m of c.among) {
				found.push(m)
			}
			return c
		}
	}).select(q)
	return found
}

/**
 * Whether `cte` holds its join columns among the DISTINCT values of another CTE than itself: a query inside its own, a
 * DISTINCT core reading that other CTE, its rows the membership's (sql/ast.ts Among): the query a membership of one of
 * its levels states its rows by (sql/build.ts amongRows), or the one the binding states it by, a membership of one
 * column as an `= ANY` of that query's ARRAY, one of several as its level's item, the query a derived table whose
 * columns the level's equal (sql/bind.ts amongEntries).
 */
const amongAnother = (cte: Cte): boolean =>
	cte.query.kind === "select" &&
	Arr.some(
		[...sentQueries(cte.query), ...Arr.map(membershipsIn(cte.query), amongRows)],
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
	const own = test.where.length > 0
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
	const held = Arr.some(sentQueries(only.query), (q) => q.with.kind === "ctes")
	return !own && !held && inner.kind === "core" && inner.where.length > 0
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
							correlatedViolations(run.statement.sql.bound),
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
					why: "A right side that holds a set is probed per left row too: the query read twice is held as a WITH inside the NOT EXISTS at the left row, a test PostgreSQL rescans at each left row deriving it again for each, which the plan check every lowering is held to refuses (test/support/oracle/verify/correlated.ts); the join of two stored relations is probed per left row, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
					original: '\treturn { at: holdsAtRow(node.right) ? "keys" : "row", pairs: on }\n',
					replacement:
						'\treturn { at: outerOf(node.right).some((c) => c.node === node.left.id) || !holdsAtRow(node.right) ? "row" : "keys", pairs: on }\n',
					why: "A right side that reads its left row is probed per left row though it holds a set, as RED-D2 first had it: the query bound at the left row's k2 over B read twice holds its shared read of B as a WITH inside the NOT EXISTS, which PostgreSQL rescans at each left row deriving it again for each (public-programs.test.ts at rotating seed 0x1a38779f, case 211), the plan check refuses it, and the property fails."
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
					original: "\t\trows.map,\n\t\trestriction.filter((e) => !placed.held.includes(e))\n",
					replacement: "\t\trows.map,\n\t\t[]\n",
					why: "The right side is held at no keys: its CTE derives every row of it, the left side's keys restricting nothing it reads, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
					original: "[r.item], [...condition(inside, r.map, noPair), ...own])\n",
					replacement: "[r.item], [])\n",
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
					original:
						"\t\tif (node !== all[0] || counted === undefined || all.some((c) => readOutside(c))) {\n",
					replacement: "\t\tif (node !== all[0] || counted === undefined) {\n",
					why: "A frame holds again a class of copies a frame around it holds: the probe of the union reading B in each arm at the left row's k1 holds B's one CTE as a WITH inside the NOT EXISTS, which PostgreSQL rescans at each left row (public-programs.test.ts at rotating seed 0x6580172d, case 65; public.test.ts at floor seed 0x39a851bd, case 30), the plan check refuses it, and the property fails."
				}
			]
		}
	)

/** A's rows the join of B and C holds no row of: a test held at its left side's keys, its left side reading A. */
const unjoined = query(S).rule((r) => {
	const { k1, k2, v: value } = v(A, "a")
	return r.match(A, { k1, k2, v: value }).where(r.not(joined, { k1, k2 })).find({ k1, k2 })
})

/** `unjoined` at C's rows: a region over the test. */
const unjoinedInC = query(S).rule((r) => {
	const { k1, k2 } = v(unjoined, "u")
	const { y } = v(C, "c")
	return r.match(unjoined, { k1, k2 }).match(C, { k1, k2, y }).find({ k1, k2 })
})

/** `unjoined`'s rows counted by k1: a fold over the test. */
const unjoinedCounted = query(S).rule((r) => {
	const { k1, k2 } = v(unjoined, "u")
	return r.match(unjoined, { k1, k2 }).find({ k1, n: r.count() })
})

/** `unjoined`'s keys and C's: a union over the test, one arm reading it. */
const unjoinedOrC = query(S)
	.rule((r) => {
		const { k1, k2 } = v(unjoined, "u")
		return r.match(unjoined, { k1, k2 }).find({ k1, k2 })
	})
	.rule((r) => {
		const { k1, k2, y } = v(C, "c")
		return r.match(C, { k1, k2, y }).find({ k1, k2 })
	})

/** The pairs of `unjoined`'s rows at one k2: the test read twice, a node one region reads twice. */
const unjoinedTwice = query(S).rule((r) => {
	const { k1, k2 } = v(unjoined, "u")
	const { k1: k1b } = v(unjoined, "w")
	return r.match(unjoined, { k1, k2 }).match(unjoined, { k1: k1b, k2 }).find({ k1, k1b, k2 })
})

/** `unjoined` at the asked k1: a constant of the occurrence that reads the test, a query a correlation binds. */
const unjoinedAt = query(S).rule((r) => {
	const { k2 } = v(unjoined, "u")
	return r.match(unjoined, { k1: param("k", int4), k2 }).find({ k2 })
})

type HeldShape =
	| "at a parameter"
	| "at the row of a relation matched before it"
	| "at the row of a relation matched after it"
	| "through a region over it at a parameter"
	| "through a fold over it at a parameter"
	| "through a union over it at a parameter"
	| "through a region that reads it twice at a parameter"
	| "at a correlation to a relation's row"

type HeldFeature =
	| "a left side held at a parameter"
	| "a test probed per left row inside the LATERAL that reads it"
	| "a left side read whole"

/** A query that reads the test (`unjoined`) as the shape reads it. */
const heldReader = (shape: HeldShape) => {
	switch (shape) {
		case "at a parameter":
			return unjoinedAt
		case "at the row of a relation matched before it":
			return query(S).rule((r) => {
				const { k1, k2 } = v(B, "b")
				return r
					.match(B, { k1, k2, x: param("x", int4) })
					.match(unjoined, { k1, k2 })
					.find({ k1, k2 })
			})
		case "at the row of a relation matched after it":
			return query(S).rule((r) => {
				const { k1, k2 } = v(B, "b")
				return r
					.match(unjoined, { k1, k2 })
					.match(B, { k1, k2, x: param("x", int4) })
					.find({ k1, k2 })
			})
		case "through a region over it at a parameter":
			return query(S).rule((r) => {
				const { k2 } = v(unjoinedInC, "m")
				return r.match(unjoinedInC, { k1: param("k", int4), k2 }).find({ k2 })
			})
		case "through a fold over it at a parameter":
			return query(S).rule((r) => {
				const { n } = v(unjoinedCounted, "f")
				return r.match(unjoinedCounted, { k1: param("k", int4), n }).find({ n })
			})
		case "through a union over it at a parameter":
			return query(S).rule((r) => {
				const { k2 } = v(unjoinedOrC, "e")
				return r.match(unjoinedOrC, { k1: param("k", int4), k2 }).find({ k2 })
			})
		case "through a region that reads it twice at a parameter":
			return query(S).rule((r) => {
				const { k1b, k2 } = v(unjoinedTwice, "t")
				return r.match(unjoinedTwice, { k1: param("k", int4), k1b, k2 }).find({ k1b, k2 })
			})
		case "at a correlation to a relation's row":
			return query(S).rule((r) => {
				const { k1, k2: kb } = v(B, "b")
				const { k2 } = v(unjoinedAt, "u")
				return r
					.match(B, { k1, k2: kb, x: param("x", int4) })
					.match(unjoinedAt.bind({ k: k1 }), { k2 })
					.find({ k1, k2 })
			})
	}
}

/** How a condition of a left side's CTE holds its rows: at a parameter, at an outer row's column, or otherwise. */
type HeldAt = "a parameter" | "an outer row" | "another condition"

/** The conjuncts of `e`, each conjunction's arguments in its place. */
const conjunctsOf = (e: Expr): ReadonlyArray<Expr> =>
	e.kind === "and" ? Arr.flatMap(e.args, conjunctsOf) : [e]

/** `e` under its casts. */
const uncast = (e: Expr): Expr => (e.kind === "cast" ? uncast(e.expr) : e)

/** Whether `body` reads A's table, at any depth: whole, at a level's access, or probed per driving row. */
const readsA = (body: CteBody): boolean =>
	Arr.some(
		sentSources(body),
		(s) => (s.kind === "table" || s.kind === "read" || s.kind === "probe") && s.table.name === "a"
	)

/**
 * How the left side's CTE of each test the statement holds at its left side's keys holds its rows, a condition of it
 * each time it holds one: each CTE that reads A and defines no CTE that reads A in a WITH of its own at any depth, the
 * test's left side (semi-join/exists.ts atLeftKeys), by each conjunct of its query's WHERE and of the conditions a read
 * of a table in its FROM states at its level's access (sql/ast.ts readConditions): an equality of a column of its own
 * with a parameter, `a parameter`; with a column of a source its query does not read, the CTE read LATERAL to that row,
 * `an outer row`; anything else, `another condition`. A left side read whole holds none.
 */
const leftSidesHeldAt = (statement: SqlStatement): ReadonlyArray<HeldAt> => {
	const reading = Arr.filter([...ctesIn(statement).values()], (c) => readsA(c.query))
	const left = Arr.filter(
		reading,
		(c) =>
			!Arr.some(
				Arr.flatMap(sentQueries(c.query), (q) => ctesOfWith(q.with)),
				(d) => readsA(d.query)
			)
	)
	return Arr.flatMap(left, (c): ReadonlyArray<HeldAt> => {
		if (c.query.kind !== "select" || c.query.body.kind !== "core") {
			return ["another condition"]
		}
		const own = new Set(Arr.map(sentSources(c.query), (s) => sourceQualifier(s)))
		const body = c.query.body
		const conditions = [
			...Arr.flatMap(body.where, conjunctsOf),
			...Arr.flatMap(body.from, (f) =>
				f.kind === "joins" ? [] : Arr.flatMap(readConditions(f), conjunctsOf)
			)
		]
		return Arr.map(conditions, (e): HeldAt => {
			if (e.kind !== "binary" || e.op !== "=") {
				return "another condition"
			}
			const [column, value] = [uncast(e.left), uncast(e.right)]
			if (column.kind !== "column" || column.table === undefined || !own.has(column.table)) {
				return "another condition"
			}
			return value.kind === "param"
				? "a parameter"
				: value.kind === "column" && value.table !== undefined && !own.has(value.table)
					? "an outer row"
					: "another condition"
		})
	})
}

/**
 * How the rule holds the shape's left side: at each value its reader fixes, each column once; whole read twice; and in
 * no CTE where the reader reads the test LATERAL to a row (a relation matched before or after it, a correlation, a
 * region over it), whose scope holds no set at keys the row does not fix (lower/conservative/context.ts openCtes): the
 * test is probed per left row there.
 */
const heldOf = (shape: HeldShape): ReadonlyArray<HeldAt> => {
	switch (shape) {
		case "at a parameter":
		case "through a fold over it at a parameter":
		case "through a union over it at a parameter":
			return ["a parameter"]
		case "at the row of a relation matched before it":
		case "at the row of a relation matched after it":
		case "through a region over it at a parameter":
		case "at a correlation to a relation's row":
		case "through a region that reads it twice at a parameter":
			return []
	}
}

/** The feature the shape exercises. */
const heldFeatureOf = (shape: HeldShape): HeldFeature => {
	switch (shape) {
		case "at a parameter":
		case "through a fold over it at a parameter":
		case "through a union over it at a parameter":
			return "a left side held at a parameter"
		case "at the row of a relation matched before it":
		case "at the row of a relation matched after it":
		case "through a region over it at a parameter":
		case "at a correlation to a relation's row":
			return "a test probed per left row inside the LATERAL that reads it"
		case "through a region that reads it twice at a parameter":
			return "a left side read whole"
	}
}

/**
 * A test held at its left side's keys holds its left side's CTE at the values the level that reads it fixes its columns
 * at, each a condition of the CTE's own WHERE, a fence no condition over the test's rows crosses: a constant of the
 * occurrence that reads it, carried through a fold's keys and a union's arms over it, each column once; and reads it
 * whole where a region reads it twice. Read LATERAL to a row (a relation matched before or after it, a correlation, a
 * region over it), it is probed per left row there, held in no CTE.
 */
export const aTestHeldAtItsLeftSidesKeysHoldsItsLeftSideAtTheValuesItsReaderFixes =
	property.exhaust(
		finite((source) =>
			source.draw(
				element<HeldShape>([
					"at a parameter",
					"at the row of a relation matched before it",
					"at the row of a relation matched after it",
					"through a region over it at a parameter",
					"through a fold over it at a parameter",
					"through a union over it at a parameter",
					"through a region that reads it twice at a parameter",
					"at a correlation to a relation's row"
				])
			)
		),
		{
			needs: {},
			situations: [
				"a left side held at a parameter",
				"a test probed per left row inside the LATERAL that reads it",
				"a left side read whole"
			],
			check: (_, k: Case<HeldFeature>) => (shape) =>
				Effect.sync(() => {
					const template = succeeded(compileTemplate(heldReader(shape), undefined, testCompile))
					for (const run of [template.runs.optimized, template.runs.conservative]) {
						assert.deepEqual(
							correlatedViolations(run.statement.sql.bound),
							[],
							`${shape}: no correlated sub-link holds a WITH where it reads the left row\n${run.statement.spec.sql}`
						)
					}
					const statement = template.runs.conservative.statement
					const held = heldOf(shape)
					assertThat(
						leftSidesHeldAt(statement.sql.bound),
						multisetOf(held),
						`${shape}: the left side's CTE holds ${Arr.join(held, ", ") || "nothing"}\n${statement.spec.sql}`
					)
					k.note(heldFeatureOf(shape))
				}),
			oracle: {
				kind: "specification",
				name: "the left side's CTE of a test held at its left side's keys holds, as conditions of its own WHERE, each column its reader fixes, once: a parameter the occurrence that reads it fixes, through a fold's keys or a union's arm; nothing where a region reads it twice; and a test read LATERAL to a row, of a relation matched before or after it, a correlation or a region over it, is held in no CTE"
			},
			box: "a negation's rows read at a parameter, at the row of a relation matched before it and after it, through a region over it, a fold over it and a union over it at a parameter, through a region that reads it twice at a parameter, and at a correlation to a relation's row",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/conservative/match-region/index.ts",
					original:
						"\t\t\treturn at === undefined ? [] : [{ column: k.column, value: { at, row: undefined } }]\n",
					replacement: "\t\t\treturn []\n",
					why: "A region holds a test inside the occurrence that reads it at none of the occurrence's own constants: the left side read at the asked k1, through a region, a fold or a union over it, is read whole, every row of A, where the region reads one k1's, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/match-region/index.ts",
					original: "\t\t\t\t\tconst e = classOf(w) === classOf(v) ? value.get(w) : undefined\n",
					replacement: "\t\t\t\t\tconst e = undefined\n",
					why: "A region holds a test at no row an occurrence placed before it binds: the left side read beside B's rows at the asked x, or at a correlation to them, is read whole, every row of A, where the region reads it at B's rows, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/match-region/index.ts",
					original:
						'\t\trows.kind === "placement" && atValues(o) && fenceWaits(node, o, unplaced, placedValue)\n',
					replacement: "\t\tfalse\n",
					why: "A region places the occurrence that reads a test in declared order though its fence waits for an occurrence matched after it: the left side matched before B's rows at the asked x, or before C's, is read whole at the columns B or C bind, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/context.ts",
					original:
						"\t\t\t\t\t\t\t\tclassOf(b.var) === classOf(v) ? [{ input: o.source, column: b.column }] : []\n",
					replacement: "\t\t\t\t\t\t\t\t[]\n",
					why: "A restriction of a region's rows reaches none of its sources: the left side of the test a region over it reads at C's rows holds C's k2 alone, not the asked k1 the region's reader fixes, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/context.ts",
					original:
						"\t\t\tarm.heading.some((c) => c.name === column) ? [{ input: arm, column }] : []\n",
					replacement: "\t\t\t[]\n",
					why: "A restriction of a union's rows reaches none of its arms: the left side of the test one arm reads is read whole where the union's reader fixes its k1, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/context.ts",
					original:
						"\t\treturn node.keys.includes(column) ? [{ input: node.input, column }] : []\n",
					replacement: "\t\treturn []\n",
					why: "A restriction of a fold's rows at its keys reaches no group: the left side of the test it counts by k1 is read whole where the fold's reader fixes its k1, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/match-region/index.ts",
					original: "\t\t\theld: held.filter((e) => !before.some((h) => h.column === e.column))\n",
					replacement: "\t\t\theld\n",
					why: "A region restates at a column the value its reader already holds a test at: the left side the reader fixes at the asked k1 is held at C's k1 too, a second condition at one column, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/match-region/index.ts",
					original:
						"\t\t\t\t\t\t\t[...a.before, ...a.held.map((e) => ({ column: e.column, value: e.value.at() }))]\n",
					replacement:
						"\t\t\t\t\t\t\t[...a.held.map((e) => ({ column: e.column, value: e.value.at() }))]\n",
					why: "A region drops the values its reader holds a test at where it holds its own: the left side the reader fixes at the asked k1 is held at C's k2 alone, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
					original: "\t\t? heldAt(cx, env, node.left, placed, place, [])\n",
					replacement: "\t\t? wholeRead(cx, env, node.left, [])\n",
					why: "A test held at its left side's keys reads its left side whole at every restriction a reader places on it: every row of A, whatever the reader fixes, and the property fails."
				}
			]
		}
	)

/** A's rows at whose keys B holds no two positive rows: a test held at its left side's keys, its right side `twice`. */
const unpaired = query(S).rule((r) => {
	const { k1, k2, v: value } = v(A, "a")
	return r.match(A, { k1, k2, v: value }).where(r.not(twice, { k1, k2 })).find({ k1, k2 })
})

/** `unpaired` at C's rows: a region over the test. */
const unpairedInC = query(S).rule((r) => {
	const { k1, k2 } = v(unpaired, "u")
	const { y } = v(C, "c")
	return r.match(unpaired, { k1, k2 }).match(C, { k1, k2, y }).find({ k1, k2 })
})

/** The pairs of `unpaired`'s rows at one k2: the test read twice, a node one region reads twice. */
const unpairedTwice = query(S).rule((r) => {
	const { k1, k2 } = v(unpaired, "u")
	const { k1: k1b } = v(unpaired, "w")
	return r.match(unpaired, { k1, k2 }).match(unpaired, { k1: k1b, k2 }).find({ k1, k1b, k2 })
})

/** `unpairedTwice`'s pairs counted by k1: a fold over the region that reads the test twice. */
const unpairedTwiceCounted = query(S).rule((r) => {
	const { k1, k1b, k2 } = v(unpairedTwice, "t")
	return r.match(unpairedTwice, { k1, k1b, k2 }).find({ k1, n: r.count() })
})

type CarriedShape =
	| "through a region read at two parameters"
	| "through a fold over a region that reads it twice at a parameter"

type CarriedFeature =
	| "a left side held at each read's own parameter"
	| "a left side read twice held at no value of one read"

/** A query that reads the test (`unpaired`) as the shape reads it. */
const carriedReader = (shape: CarriedShape) => {
	switch (shape) {
		case "through a region read at two parameters":
			return query(S).rule((r) => {
				const { k2 } = v(unpairedInC, "m")
				const { k2: k2b } = v(unpairedInC, "n")
				return r
					.match(unpairedInC, { k1: param("k", int4), k2 })
					.match(unpairedInC, { k1: param("j", int4), k2: k2b })
					.find({ k2, k2b })
			})
		case "through a fold over a region that reads it twice at a parameter":
			return query(S).rule((r) => {
				const { n } = v(unpairedTwiceCounted, "f")
				return r.match(unpairedTwiceCounted, { k1: param("k", int4), n }).find({ n })
			})
	}
}

/**
 * How each run holds the shape's left sides by the rule. The region over the test read at two parameters: the
 * conservative run holds the region once, the statement's CTE, its test's left side at C's row it waits for, each
 * column once; the optimized run reads the region at each parameter, each read's test's left side at its own. The fold
 * at a parameter over the region that reads the test twice: the conservative run holds the region once, its one test's
 * left side whole; the optimized run reads the test's first read whole and its second at the first's row alone, no
 * read at the parameter, which would hold the second read's k1b at it too.
 */
const carriedOf = (
	shape: CarriedShape
): { readonly conservative: ReadonlyArray<HeldAt>; readonly optimized: ReadonlyArray<HeldAt> } => {
	switch (shape) {
		case "through a region read at two parameters":
			return {
				conservative: ["another condition", "another condition"],
				optimized: ["a parameter", "a parameter"]
			}
		case "through a fold over a region that reads it twice at a parameter":
			return { conservative: [], optimized: [] }
	}
}

/** The feature the shape exercises. */
const carriedFeatureOf = (shape: CarriedShape): CarriedFeature => {
	switch (shape) {
		case "through a region read at two parameters":
			return "a left side held at each read's own parameter"
		case "through a fold over a region that reads it twice at a parameter":
			return "a left side read twice held at no value of one read"
	}
}

/**
 * A restriction carried to a test held at its left side's keys holds each read of a node on its way at that read's own
 * values, and a test a region reads twice at no value one of its reads fixes: the optimized run reads a region over the
 * test read at two parameters at each, each read's test's left side at its own, and a fold at a parameter over a region
 * that reads the test twice holds no left side at a value of one read; the conservative run holds each region once,
 * the statement's CTE, as it stands, its test probed per left row inside the LATERAL that reads it.
 */
export const aRestrictionCarriedToATestHoldsEachReadAtItsOwnValuesAndATestReadTwiceAtNoValueOfOneRead =
	property.exhaust(
		finite((source) =>
			source.draw(
				element<CarriedShape>([
					"through a region read at two parameters",
					"through a fold over a region that reads it twice at a parameter"
				])
			)
		),
		{
			needs: {},
			situations: [
				"a left side held at each read's own parameter",
				"a left side read twice held at no value of one read"
			],
			check: (_, k: Case<CarriedFeature>) => (shape) =>
				Effect.sync(() => {
					const template = succeeded(compileTemplate(carriedReader(shape), undefined, testCompile))
					const held = carriedOf(shape)
					for (const [name, run] of [
						["conservative", template.runs.conservative],
						["optimized", template.runs.optimized]
					] as const) {
						const sql = run.statement.spec.sql
						assert.deepEqual(
							correlatedViolations(run.statement.sql.bound),
							[],
							`${shape}, ${name}: no correlated sub-link holds a WITH where it reads the left row\n${sql}`
						)
						assertThat(
							leftSidesHeldAt(run.statement.sql.bound),
							multisetOf(held[name]),
							`${shape}, ${name}: the left sides' CTEs hold ${Arr.join(held[name], ", ") || "nothing"}\n${sql}`
						)
					}
					k.note(carriedFeatureOf(shape))
				}),
			oracle: {
				kind: "specification",
				name: "the optimized run holds the left side of each read of a region over a test read at two parameters at that read's own parameter, and the left side of a test a region reads twice, under a fold at a parameter, at no value one read fixes, holding none at a value of one read; the conservative run holds each region once, its test probed per left row inside the LATERAL that reads it, or its left side whole"
			},
			box: "a negation whose right side reads a query twice, read through a region over it at two parameters and through a fold at a parameter over a region that reads it twice",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/conservative/context.ts",
					original: "\t\tif (at !== node && reads.get(at) !== 1) {\n",
					replacement: "\t\tif (false) {\n",
					why: "A restriction is carried into a test a region reads twice: the fold at the asked k1 over the region that reads the test twice holds the left side both reads read at the asked k1, the second read's k1b forced to it, its pairs at every other k1 lost, and the property fails."
				},
				{
					file: "packages/engine/src/lower/conservative/context.ts",
					original: "\t\t\tplaced.set(at, placed.get(at) ?? [])\n",
					replacement: "",
					why: "A node on a restriction's way to a test is read where it is not restricted: the region over the test read at two parameters is lowered as it stands elsewhere, each read's test's left side read whole, every row of A, where each read holds its own parameter's, and the property fails."
				}
			]
		}
	)
