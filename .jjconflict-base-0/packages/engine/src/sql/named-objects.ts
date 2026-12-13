/**
 * What a statement's query, a function's body or an expression names (Names), read through the AST's one traversal
 * (sql/transform.ts): what the lock demand of a migration's statements counts (deploy/locks/demand.ts), and what a
 * committed snapshot records of a function's body, whose text it keeps by its digest alone (deploy/snapshot/recorded.ts
 * FunctionReach), so a migration counts what a function of the installation before it runs as its body runs it.
 */
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import type {
	CteBody,
	Dml,
	Expr,
	ObjectName,
	OperandSelect,
	PlBlock,
	PlStatement
} from "#compiler/sql/ast.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"

/**
 * What a relation's query, body or expression names: the relations it reads, the relations it writes, the functions it
 * calls, the named types it names, whether array or not, and the operators it names of an extension's schema, each by
 * its schema and its symbol.
 */
export interface Names {
	readonly reads: Array<ObjectName>
	readonly writes: Array<ObjectName>
	readonly functions: Array<ObjectName>
	readonly types: Array<ObjectName>
	readonly arrays: Array<ObjectName>
	readonly operators: Array<ObjectName>
	readonly regclasses: Array<ObjectName>
}

const noNames = (): Names => ({
	reads: [],
	writes: [],
	functions: [],
	types: [],
	arrays: [],
	operators: [],
	regclasses: []
})

/** The writes of a WITH clause's data-modifying CTEs, a query's or a data-modifying statement's. */
const cteWrites = (body: CteBody, into: Names): void => {
	switch (body.kind) {
		case "insert":
		case "delete":
			if (typeof body.table !== "string") {
				into.writes.push(body.table)
			}
			return
		case "update":
		case "merge":
			into.writes.push(body.table)
			return
		case "select":
			return
	}
}

/** The operator of `schema` and `symbol` an expression names, none where it names pg_catalog's, which is pinned. */
const extensionOperator = (schema: string | undefined, symbol: string): ReadonlyArray<ObjectName> =>
	schema === undefined ? [] : [{ schema, name: symbol }]

/** A walk of what a node names, through the AST's one traversal (sql/transform.ts), each name recorded once met. */
const collector = (into: Names): Transform =>
	new Transform({
		...identityHooks,
		objectName: (name, space) => {
			if (space === "relation") {
				into.reads.push(name)
			} else if (space === "function") {
				into.functions.push(name)
			}
			return name
		},
		typeRef: (type) => {
			if (type.kind === "named") {
				const name = { schema: type.schema, name: type.name }
				;(type.array ? into.arrays : into.types).push(name)
				if (type.typmod.length > 0) {
					into.functions.push(name)
				}
			}
			return type
		},
		functionRef: (fn) => {
			into.functions.push({ schema: fn.schema, name: fn.name })
			return fn
		},
		expr: (e) => {
			if (e.kind === "binary") {
				appendAll(into.operators, extensionOperator(e.schema, e.op))
			} else if (e.kind === "equalsAny") {
				appendAll(into.operators, extensionOperator(e.schema, "="))
			} else if (e.kind === "among") {
				appendAll(into.operators, extensionOperator(e.among.columns[0].schema, "="))
			} else if (e.kind === "regclass") {
				into.regclasses.push(e.relation)
			}
			return e
		},
		with: (w) => {
			for (const cte of w.ctes) {
				cteWrites(cte.query, into)
			}
			return w
		}
	})

export const exprNames = (exprs: ReadonlyArray<Expr>): Names => {
	const into = noNames()
	const walk = collector(into)
	for (const e of exprs) {
		walk.expr(e)
	}
	return into
}

export const queryNames = (query: OperandSelect): Names => {
	const into = noNames()
	collector(into).select(query)
	return into
}

/** The writes of a PL/pgSQL block's statements, nested ones included. */
const plWrites = (statements: ReadonlyArray<PlStatement>, into: Names): void => {
	for (const s of statements) {
		switch (s.kind) {
			case "if":
				for (const b of s.branches) {
					plWrites(b.body, into)
				}
				plWrites(s.else, into)
				break
			case "forQuery":
			case "forRange":
				plWrites(s.body, into)
				break
			case "deleteEach":
				into.writes.push(s.table)
				break
			case "whenFound":
			case "wholeReads":
				plWrites(s.body, into)
				break
			case "guarded":
				plWrites(s.body, into)
				plWrites(s.handler, into)
				break
			case "case":
				for (const w of s.whens) {
					plWrites(w.body, into)
				}
				break
			case "modify":
			case "into":
				cteWrites(s.statement, into)
				break
			case "assign":
			case "perform":
			case "raise":
			case "return":
			case "returnQuery":
			case "createSessionTable":
			case "setConstraints":
				break
		}
	}
}

export const blockNames = (block: PlBlock): Names => {
	const into = noNames()
	collector(into).plBlock(block)
	plWrites(block.body, into)
	return into
}

/** What a data-modifying statement names: its own WITH, its source, its conditions and its RETURNING. */
export const dmlNames = (s: Dml): Names => {
	const into = noNames()
	collector(into).dml(s)
	return into
}

/**
 * What running a function reaches (Names): the relations its body reads and writes and the functions it calls, each
 * by its name as the body names it, which PostgreSQL resolves as the body runs; what a migration's statement that runs
 * the function locks of it (deploy/locks/demand.ts Locks run).
 */
export interface FunctionReach {
	readonly reads: ReadonlyArray<ObjectName>
	readonly writes: ReadonlyArray<ObjectName>
	readonly functions: ReadonlyArray<ObjectName>
}

/** The reach of a body that names `n` (FunctionReach). */
export const reachOf = (n: Names): FunctionReach => ({
	reads: n.reads,
	writes: n.writes,
	functions: n.functions
})

/** The reach of a body grizzle reads none of: a declared function's, the application's text, and a literal pack's. */
export const noReach: FunctionReach = { reads: [], writes: [], functions: [] }
