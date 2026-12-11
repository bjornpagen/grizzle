/**
 * No statement reads a table after its own INSERT into it. Every part of a statement runs over one snapshot, so a read
 * after the INSERT sees none of the rows it inserted, but an index the read is reached through holds an entry of each
 * of them, which the read visits and finds dead to its snapshot. Where PostgreSQL reaches the read through an index of
 * a prefix the statement's rows share, as it may with no plan advice over a table counted empty (a test's references
 * share their document), each read walks every row the statement inserted before it, a statement quadratic in its
 * rows. A statement's reads of a table it inserts into therefore stand in the INSERT's own source or in WITH parts
 * before it (write/insert/protocol.ts `withholding`: the held requests, which the INSERT's source reads whole and
 * sorts before it inserts a row), and a read in any part after it, or in the statement's body, is an internal compiler
 * error: its builder reads what it needs of the table before the INSERT and carries it in a CTE.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	type Cte,
	type CteBody,
	ctesOfWith,
	type FromSource,
	type ObjectName,
	type Select
} from "#compiler/sql/ast.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"

/** The table a FROM source reads, none where it reads no table: a CTE, a view (bound to its own installed query), a
 * transition table, an enclosing level, a derived query (whose own sources the walk meets), a function, arrays,
 * values or a context. */
const tableOf = (source: FromSource): ObjectName | undefined => {
	switch (source.kind) {
		case "table":
		case "read":
		case "probe":
			return source.table
		case "cte":
		case "view":
		case "transition":
		case "enclosing":
		case "derived":
		case "function":
		case "arrays":
		case "values":
		case "context":
			return undefined
	}
}

/** The tables `walk`'s node reads in its FROM sources, by their printed names, through the AST's one traversal
 * (sql/transform.ts). */
const readsOf = (walk: (t: Transform) => void): ReadonlySet<string> => {
	const tables = new Set<string>()
	walk(
		new Transform({
			...identityHooks,
			fromSource: (source) => {
				const table = tableOf(source)
				if (table !== undefined) {
					tables.add(printObjectName(table))
				}
				return source
			}
		})
	)
	return tables
}

/** The table a WITH part inserts into, by its printed name, none where it inserts into none. */
const insertedTable = (body: CteBody): string | undefined =>
	body.kind === "insert" ? printObjectName(body.table) : undefined

/** Holds that `statement`, an insert statement write/insert/protocol.ts buildInsert builds, reads no table after its own
 * INSERT into it (see the header): an ICE where a part after the INSERT, or the body, does. */
export const noReadAfterInsert = (statement: Select): void => {
	const ctes: ReadonlyArray<Cte> = ctesOfWith(statement.with)
	const body: Select = { ...statement, with: { kind: "none" } }
	const parts: ReadonlyArray<{ readonly name: string; readonly tables: ReadonlySet<string> }> = [
		...ctes.map((c) => ({ name: c.name, tables: readsOf((t) => t.cteBody(c.query)) })),
		{ name: "the statement's body", tables: readsOf((t) => t.dml(body)) }
	]
	ctes.forEach((insert, at) => {
		const table = insertedTable(insert.query)
		if (table === undefined) {
			return
		}
		for (const part of parts.slice(at + 1)) {
			if (part.tables.has(table)) {
				defect(
					`a statement whose part ${part.name} reads ${table} where its INSERT ${insert.name} into it has inserted rows, each of which an index it reads it through holds an entry of: its reads of ${table} stand in the INSERT's source or a part before it that the INSERT reads`
				)
			}
		}
	})
}
