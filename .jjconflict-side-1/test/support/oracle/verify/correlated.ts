import { Array as Arr } from "effect"
import {
	type Expr,
	type FromSource,
	type OperandBody,
	type OperandSelect,
	sourceQualifier,
	type SqlStatement
} from "#compiler/sql/ast.ts"
import {
	identityHooks,
	inertVisitor,
	transformStatement,
	visitSelect
} from "#compiler/sql/transform.ts"

/** A sub-link: a query an expression holds, PostgreSQL's SubLink (EXISTS, a scalar sub-query, an ARRAY of one). */
type Sublink = Extract<Expr, { readonly kind: "exists" | "subquery" | "array" }>

const isSublink = (e: Expr): e is Sublink =>
	e.kind === "exists" || e.kind === "subquery" || e.kind === "array"

/**
 * What a query reads of the queries around it: the qualifiers of its column references that name no FROM item of its
 * own, at any depth of it (a probe's driven row among its items, under its inner alias), none for an uncorrelated one.
 */
const outerOf = (q: OperandSelect): ReadonlySet<string> => {
	const qualifiers = new Set<string>()
	const bound = new Set<string>()
	visitSelect(q, {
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
			bound.add(sourceQualifier(item))
			if (item.kind === "probe") {
				bound.add(item.inner)
			}
		}
	})
	return new Set(Arr.filter([...qualifiers], (q) => !bound.has(q)))
}

/** A query and each query it is the parenthesized body of, outermost first. */
const bodiesOf = (q: OperandSelect): ReadonlyArray<OperandSelect> =>
	q.body.kind === "select" ? [q, ...bodiesOf(q.body)] : [q]

/**
 * The queries a correlated scope's query holds at any depth, itself first: each derived table's, each query CTE's, each set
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
 * The CTEs of the WITHs at `q`'s level that are no recursion's: its own, each CTE body's, each set arm's and each
 * derived table's that is not LATERAL, at any depth; never one inside a LATERAL derived table or a sub-link of it, each
 * a correlated scope of its own, audited apart.
 */
const levelCtes = (q: OperandSelect): number => {
	const body = (b: OperandBody): number => {
		switch (b.kind) {
			case "core":
				return Arr.reduce(b.from, 0, (n, item) =>
					Arr.reduce(
						item.kind === "joins"
							? [item.first, ...Arr.map(item.steps, (st): FromSource => st.source)]
							: [item],
						n,
						(m, source) =>
							source.kind === "derived" && source.lateral === false
								? m + levelCtes(source.query)
								: m
					)
				)
			case "select":
				return levelCtes(b)
			case "setOp":
				return Arr.reduce(
					b.arms,
					0,
					(n, arm) => n + (arm.kind === "core" ? body(arm) : levelCtes(arm))
				)
		}
	}
	const own =
		q.with.kind === "ctes"
			? Arr.reduce(q.with.ctes, q.with.recursive ? 0 : q.with.ctes.length, (n, c) =>
					c.query.kind === "select" ? n + levelCtes(c.query) : n
				)
			: 0
	return own + body(q.body)
}

/** The CTEs the queries `q` holds at any depth hold in a query reading a column `outer` names. */
const ctesReading = (q: OperandSelect, outer: ReadonlySet<string>): number =>
	outer.size === 0
		? 0
		: Arr.reduce(queriesOf(q), 0, (n, held) =>
				held.with.kind === "ctes" && readsAround(held, outer) ? n + held.with.ctes.length : n
			)

/**
 * The plan check of a sent statement's correlated scopes, each a query read again for every row of a query around it
 * whose column it reads: a correlated sub-link (EXISTS, a scalar sub-query, an ARRAY) and a correlated LATERAL derived
 * table. None holds a WITH in a query that reads such a column, its own query or any query inside it. Each one that
 * does is a line.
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
 * uncorrelated sub-link reads nothing of its outer query, an InitPlan PostgreSQL runs once whatever it holds. A
 * correlated ARRAY or scalar sub-link, which PostgreSQL never pulls up, holds no WITH at its level that is no
 * recursion's at all: a CTE of it that reads no outer row is derived once, but read whole again at every outer row its
 * SubPlan is rescanned at, the outer row's restriction a filter over its every row (a fused attachment's child lowered
 * outside its ARRAY read its relations whole so).
 *
 * A LATERAL derived table reading a column of an item before it is the same: PostgreSQL never pulls up a subquery
 * holding a WITH (src/backend/optimizer/prep/prepjointree.c is_simple_subquery refuses a cteList), so it is a
 * SubqueryScan on a nested loop's inner side, rescanned at each outer row with that row's values as its parameters
 * (src/backend/executor/nodeSubqueryscan.c ExecReScanSubqueryScan), each CTE reading them derived again
 * (ExecReScanCteScan): a pipelined attachment's child at each parent key (lower/shapes/attach/index.ts
 * pipelinedAttachment `perKey`), an existence test of it holding its right side at its left side's keys, derived for
 * each parent key. The one WITH a LATERAL derived table holds is the lowering's holding of nodes restricted to the outer
 * row, which it records on the table (sql/ast.ts DerivedSource `holds` `outerRow`, LowerContext holds, which refuses
 * any other CTE there as an internal compiler error): each such node is derived once for each outer row, as one read of
 * it there would be, and read by every read of it. A LATERAL derived table that records `nothing` holds no CTE that
 * reads the outer row.
 */
export const correlatedViolations = (statement: SqlStatement): ReadonlyArray<string> => {
	const out: Array<string> = []
	transformStatement(statement, {
		...identityHooks,
		expr: (e) => {
			if (isSublink(e)) {
				const outer = outerOf(e.query)
				const ctes =
					e.kind === "exists" || outer.size === 0 ? ctesReading(e.query, outer) : levelCtes(e.query)
				if (ctes > 0) {
					out.push(
						`a correlated ${e.kind} sub-link reads ${Arr.join([...outer], ", ")} of a query around it and holds ${ctes} CTEs in queries that read it, run again for every row it is read at`
					)
				}
			}
			return e
		},
		fromSource: (source) => {
			if (source.kind === "derived" && source.lateral !== false && source.holds !== "outerRow") {
				const outer = outerOf(source.query)
				const ctes = ctesReading(source.query, outer)
				if (ctes > 0) {
					out.push(
						`a correlated LATERAL derived table ${source.alias} reads ${Arr.join([...outer], ", ")} of the items before it and holds ${ctes} CTEs in queries that read them, run again for every row it is read at`
					)
				}
			}
			return source
		}
	})
	return out
}
