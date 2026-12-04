import { Array as Arr } from "effect"
import type { Expr, OperandSelect, SqlStatement } from "#compiler/sql/ast.ts"
import {
	identityHooks,
	inertVisitor,
	transformStatement,
	visitExpr,
	visitSelect
} from "#compiler/sql/transform.ts"

/** A sub-link: a query an expression holds, PostgreSQL's SubLink (EXISTS, a scalar sub-query, an ARRAY of one). */
type Sublink = Extract<Expr, { readonly kind: "exists" | "subquery" | "array" }>

const isSublink = (e: Expr): e is Sublink =>
	e.kind === "exists" || e.kind === "subquery" || e.kind === "array"

/**
 * What a sub-link reads of the queries around it: the qualifiers of its column references that name no FROM item of its
 * own, at any depth of it, none for an uncorrelated one.
 */
const outerOf = (e: Sublink): ReadonlySet<string> => {
	const qualifiers = new Set<string>()
	const bound = new Set<string>()
	visitExpr(e, {
		...inertVisitor,
		expr: (x) => {
			if (x.kind === "column" && x.table !== undefined) {
				qualifiers.add(x.table)
			}
		},
		fromItem: (item) => {
			if (item.kind === "joins") {
				return
			}
			bound.add(item.kind === "cte" ? (item.alias ?? item.name) : item.alias)
		}
	})
	return new Set(Arr.filter([...qualifiers], (q) => !bound.has(q)))
}

/** A query and each query it is the parenthesized body of, outermost first. */
const bodiesOf = (q: OperandSelect): ReadonlyArray<OperandSelect> =>
	q.body.kind === "select" ? [q, ...bodiesOf(q.body)] : [q]

/**
 * The queries a sub-link's query holds at any depth, itself first: each derived table's, each query CTE's, each set
 * operation's parenthesized arm and each sub-link's inside it, and the parenthesized body of each.
 */
const queriesOf = (q: OperandSelect): ReadonlyArray<OperandSelect> => {
	const held: Array<OperandSelect> = [q]
	visitSelect(q, {
		...inertVisitor,
		expr: (x) => {
			if (isSublink(x)) {
				held.push(x.query)
			}
		},
		fromItem: (item) => {
			if (item.kind === "derived") {
				held.push(item.query)
			}
		},
		with: (w) => {
			for (const c of w.ctes) {
				if (c.query.kind === "select") {
					held.push(c.query)
				}
			}
		},
		setOp: (b) => {
			for (const arm of b.arms) {
				if (arm.kind === "select") {
					held.push(arm)
				}
			}
		}
	})
	return Arr.flatMap(held, bodiesOf)
}

/** Whether a query reads, at any depth of it, a column of a FROM item `outer` names. */
const readsAround = (q: OperandSelect, outer: ReadonlySet<string>): boolean => {
	let reads = false
	visitSelect(q, {
		...inertVisitor,
		expr: (x) => {
			if (x.kind === "column" && x.table !== undefined && outer.has(x.table)) {
				reads = true
			}
		}
	})
	return reads
}

/**
 * The plan contract of a sent statement's sub-links: no correlated sub-link, one reading a column of a query around it,
 * holds a WITH in a query that reads it, its own query or any query inside it reading a column of a query around the
 * sub-link. Each one that does is a line.
 *
 * PostgreSQL pulls no EXISTS up into a join of the query around it whose query holds a WITH or whose FROM reads that
 * query (src/backend/optimizer/plan/subselect.c convert_EXISTS_sublink_to_join refuses a cteList and any outer column
 * but its WHERE's), and no scalar or ARRAY sub-link at all, so such a correlated sub-link is a SubPlan run once for
 * each row of its outer query, and the query in it holding the WITH is run again at each row it reads, each of its CTEs
 * that reads that row derived again (src/backend/executor/nodeSubplan.c ExecScanSubPlan rescans the subplan at each new
 * parameter; nodeCtescan.c ExecReScanCteScan derives a CTE again whose parameters changed): an existence test whose
 * EXISTS held the nodes its right side read twice, 21 CTEs, 12 of them reading the left row, derived them for each of a
 * page's left rows, a backend for minutes at 20,000 (qti-pie's pantry views; serving.test.ts's generated workloads). An
 * existence test whose right side holds a set holds it at its left side's keys instead, both sides CTEs of the
 * statement and the EXISTS reading the right side's alone (lower/conservative/semi-join/exists.ts atLeftKeys); one
 * whose right side holds none probes it per left row, a fenced read holding no WITH (existenceTest). A query inside a
 * sub-link that reads nothing of the queries around it is planned once where the sub-link is pulled up, whatever it
 * holds: an anti-join whose right side is a recursion reads it as a derived table holding its WITH RECURSIVE, at the
 * left row's values in the EXISTS's WHERE alone, a hash anti-join over the recursion derived once (PostgreSQL 19). An
 * uncorrelated sub-link reads nothing of its outer query, an InitPlan PostgreSQL runs once whatever it holds.
 */
export const sublinkViolations = (statement: SqlStatement): ReadonlyArray<string> => {
	const out: Array<string> = []
	transformStatement(statement, {
		...identityHooks,
		expr: (e) => {
			if (isSublink(e)) {
				const outer = outerOf(e)
				const ctes =
					outer.size === 0
						? 0
						: Arr.reduce(queriesOf(e.query), 0, (n, q) =>
								q.with !== undefined && readsAround(q, outer) ? n + q.with.ctes.length : n
							)
				if (ctes > 0) {
					out.push(
						`a correlated ${e.kind} sub-link reads ${Arr.join([...outer], ", ")} of a query around it and holds ${ctes} CTEs in queries that read it, run again for every row it is read at`
					)
				}
			}
			return e
		}
	})
	return out
}
