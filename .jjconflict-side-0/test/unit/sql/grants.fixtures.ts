/** What grants.test.ts reads: its box of a role's grants and a served statement's shapes, and the model of the law. */
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { RoleGrants, TableHeld, TablePrivilege } from "#compiler/core/privilege.ts"
import type {
	Delete,
	FromSource,
	Insert,
	ObjectName,
	Select,
	SqlStatement,
	Update
} from "#compiler/sql/ast.ts"
import type { BindTable, ReadCatalog } from "#compiler/sql/bind.ts"
import { col, lit, provedSelect, target, types } from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { wholeViewAlias } from "#compiler/sql/naming.ts"

/** T's table, its relation T of the fields a and b, and V, a view of the role's over it. */
const table: ObjectName = { schema: "s", name: "t" }
const view: ObjectName = { schema: "s", name: "v" }
const bound: BindTable = {
	relation: "T",
	columns: new Map(),
	keys: [["a"]],
	hashRow: { kind: "none" },
	digests: new Map(),
	computed: new Map(),
	namedFamilies: new Map()
}

/** The catalog a served statement is bound over: T a table, V a view (ReadCatalog). */
export const catalog: ReadCatalog = {
	table: (key) => (key === "s\u0000t" || key === "s\u0000v" ? bound : undefined),
	view: (key) =>
		key === "s\u0000v"
			? { kind: "whole", table: bound, alias: wholeViewAlias(table), columns: new Map() }
			: undefined,
	fired: () => undefined,
	domainContains: () => false,
	installed: new Set(["s"]),
	namedBase: () => undefined
}

/** What a role holds of one privilege on T: nothing, the column it names, or the table. */
type Holding = "none" | "column" | "table"

/** The column each privilege's column grant names: SELECT and INSERT a, UPDATE b. */
const grantedColumn: { readonly [P in TablePrivilege]: string } = {
	SELECT: "a",
	INSERT: "a",
	UPDATE: "b",
	DELETE: "a"
}

/**
 * A statement a role is served, one read or write of T or V: a read of a column or of the tuple id, an UPDATE setting a
 * column, a DELETE, an INSERT naming a column, or a read of V's column.
 */
type Shape =
	| { readonly kind: "read"; readonly column: "a" | "b" | "ctid" }
	| { readonly kind: "update"; readonly column: "a" | "b" }
	| { readonly kind: "delete" }
	| { readonly kind: "insert"; readonly column: "a" | "b" }
	| { readonly kind: "view"; readonly column: "a" | "ctid" }

/** A case: the role's holding of each privilege on T and the statement it is served. */
export interface GrantsCase {
	readonly held: { readonly [P in TablePrivilege]: Holding }
	readonly shape: Shape
}

const holdingGen: Gen<Holding> = element(["none", "column", "table"] as const)

const shapeGen: Gen<Shape> = element<Shape>([
	{ kind: "read", column: "a" },
	{ kind: "read", column: "b" },
	{ kind: "read", column: "ctid" },
	{ kind: "update", column: "a" },
	{ kind: "update", column: "b" },
	{ kind: "delete" },
	{ kind: "insert", column: "a" },
	{ kind: "insert", column: "b" },
	{ kind: "view", column: "a" },
	{ kind: "view", column: "ctid" }
])

export const grantsCaseGen: Gen<GrantsCase> = (source) => ({
	held: {
		SELECT: source.draw(holdingGen),
		INSERT: source.draw(holdingGen),
		UPDATE: source.draw(holdingGen),
		DELETE: source.draw(holdingGen)
	},
	shape: source.draw(shapeGen)
})

/** The role's grants of a case (RoleGrants): each privilege it holds on T, a DELETE's held on the table alone. */
export const grantsOf = (c: GrantsCase): RoleGrants => {
	const held = new Map<TablePrivilege, TableHeld>()
	for (const p of ["SELECT", "INSERT", "UPDATE", "DELETE"] as const) {
		const h = c.held[p]
		if (h === "table" || (h === "column" && p === "DELETE")) {
			held.set(p, { kind: "table" })
		} else if (h === "column") {
			held.set(p, { kind: "columns", columns: new Set([grantedColumn[p]]) })
		}
	}
	return new Map([["T", held]])
}

const readOf = (of: ObjectName): FromSource => ({
	kind: "read",
	table: of,
	alias: "r",
	access: { kind: "whole" }
})

/** The statement of a shape, as the binding leaves one: T or V read under `r`, a write's target under `r`. */
export const statementOf = (shape: Shape): SqlStatement => {
	switch (shape.kind) {
		case "read":
		case "view": {
			const read: Select = provedSelect(
				"keyed",
				[target(col("r", shape.column))],
				[readOf(shape.kind === "read" ? table : view)],
				[]
			)
			return read
		}
		case "update": {
			const update: Update = {
				kind: "update",
				with: { kind: "none" },
				table,
				alias: "r",
				set: assignments(ungenerated, "r", [
					{ column: shape.column, value: lit.int(1, types.integer) }
				]),
				from: [],
				where: [],
				returning: [],
				region: { kind: "rows", of: "the drawn update's rows" }
			}
			return update
		}
		case "delete": {
			const deletion: Delete = {
				kind: "delete",
				with: { kind: "none" },
				table,
				alias: "r",
				using: [],
				where: [],
				returning: []
			}
			return deletion
		}
		case "insert": {
			const insert: Insert = {
				kind: "insert",
				with: { kind: "none" },
				table,
				alias: { kind: "as", name: "r" },
				onConflict: { kind: "none" },
				returning: [],
				columns: [shape.column],
				source: { kind: "values", rows: [[lit.int(1, types.integer)]] }
			}
			return insert
		}
	}
}

/**
 * What the law refuses of a case, the model (sql/grants.ts ungrantedColumns): a read of a column of T where SELECT holds
 * neither the table nor the column, its tuple id where SELECT holds not the table; an UPDATE's or an INSERT's column
 * where its privilege holds neither; a DELETE where DELETE holds not the table; nothing of V, read with its owner's
 * rights.
 */
export const refusedOf = (c: GrantsCase): ReadonlyArray<string> => {
	const covers = (p: TablePrivilege, column: string): boolean =>
		c.held[p] === "table" ||
		(c.held[p] === "column" && grantedColumn[p] === column && column !== "ctid")
	const shape = c.shape
	switch (shape.kind) {
		case "read":
			return covers("SELECT", shape.column) ? [] : [`T.${shape.column} (SELECT)`]
		case "update":
			return covers("UPDATE", shape.column) ? [] : [`T.${shape.column} (UPDATE)`]
		case "insert":
			return covers("INSERT", shape.column) ? [] : [`T.${shape.column} (INSERT)`]
		case "delete":
			return c.held.DELETE === "none" ? ["T (DELETE)"] : []
		case "view":
			return []
	}
}
