/**
 * A statement as PostgreSQL receives it, read by its structure: the bound AST whose print is the text it is sent as
 * (sql/ast.ts EmittedSql `bound`, a template's statement's; write/program/artifact.ts FormText `bound`, a write
 * statement's). What a test asks of the SQL grizzle sends, the reads, fences, set operations and conditions of each
 * level, it asks of this AST, never of the text's spelling.
 */

import { Array as Arr } from "effect"
import type {
	Expr,
	FromSource,
	JoinChain,
	OperandSelect,
	SetOperand,
	SqlStatement
} from "#compiler/sql/ast.ts"
import { type AstHooks, identityHooks, Transform } from "#compiler/sql/transform.ts"

/** A sent statement, or a part of one a test reads apart: a query, or an arm of a set operation. */
type Sent = SqlStatement | SetOperand

/** `node` walked whole under `hooks`, every node of it reached (sql/transform.ts Transform). */
const walk = (node: Sent, hooks: AstHooks): void => {
	const t = new Transform(hooks)
	if (node.kind === "core") {
		t.operand(node)
	} else if (node.kind === "select") {
		t.select(node)
	} else {
		t.statement(node)
	}
}

/** Every query of `node`, at any depth, its own among them: each CTE's, derived table's and sub-link's. */
export const sentQueries = (node: Sent): ReadonlyArray<OperandSelect> => {
	const found: Array<OperandSelect> = []
	walk(node, {
		...identityHooks,
		select: (q) => {
			found.push(q)
			return q
		}
	})
	return found
}

/** Every FROM source of `node`, at any depth: each item of a level's FROM and each source of its join chains. */
export const sentSources = (node: Sent): ReadonlyArray<FromSource> => {
	const found: Array<FromSource> = []
	walk(node, {
		...identityHooks,
		fromSource: (s) => {
			found.push(s)
			return s
		}
	})
	return found
}

/** Every join chain of `node`, at any depth: each level's sources joined left to right, with how each step joins. */
export const sentJoins = (node: Sent): ReadonlyArray<JoinChain> => {
	const found: Array<JoinChain> = []
	walk(node, {
		...identityHooks,
		joins: (chain) => {
			found.push(chain)
			return chain
		}
	})
	return found
}

/** Every expression of `node`, at any depth, a bound read's conditions among them (sql/ast.ts readConditions). */
export const sentExprs = (node: Sent): ReadonlyArray<Expr> => {
	const found: Array<Expr> = []
	walk(node, {
		...identityHooks,
		expr: (e) => {
			found.push(e)
			return e
		}
	})
	return found
}

/**
 * How many times `node` reads the stored table `table`: each bound read of it in a level's FROM, each probe of it per
 * driving row and each read of an arbitration's met row (sql/ast.ts FromSource `read`, `probe`, `met`).
 */
export const storedReads = (node: Sent, table: string): number =>
	Arr.filter(
		sentSources(node),
		(s) => (s.kind === "read" || s.kind === "probe" || s.kind === "met") && s.table.name === table
	).length
