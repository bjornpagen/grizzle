/**
 * The grants law: every column of a stored table that a statement served under a role reads or writes lies within the
 * role's grants (core/privilege.ts RoleGrants), column grants included, so PostgreSQL never refuses the statement
 * with 42501. A read of a column needs SELECT of it, a tuple id or any other system column the table's SELECT itself,
 * which no column grant extends to (PostgreSQL checks a system column against the table's privilege alone); an INSERT
 * needs INSERT of each column it names, an UPDATE or ON CONFLICT DO UPDATE and a MERGE's UPDATE needs UPDATE of each
 * column it sets, and a DELETE the table's DELETE. A role's views, whole or a query entry's, are read with their owner's
 * rights behind them, so no column of one is the role's to hold; a CTE, a function's rows, a VALUES list and a session's
 * own tables are no stored table of the installation.
 *
 * It runs where a served statement is emitted (sql/emit.ts Emitting `served`), over the statement as the binding made
 * it, the one PostgreSQL is sent, under generate's compile of each login's served workload, so a statement its role
 * could not run is an internal compiler error at generate, never a refusal in production: grizzle's own statements
 * choose only what the role's grants unlock (sql/bind.ts `written`, write/delete/unit.ts, write/family/keyset.ts).
 */
import { systemColumns } from "#compiler/core/identity.ts"
import {
	coversColumn,
	type RoleGrants,
	type TableHeld,
	type TablePrivilege
} from "#compiler/core/privilege.ts"
import {
	type Delete,
	type Expr,
	type FromSource,
	type Insert,
	insertName,
	type Merge,
	nameKey,
	type ObjectName,
	probedColumns,
	type SqlStatement,
	type Update
} from "#compiler/sql/ast.ts"
import type { ReadCatalog } from "#compiler/sql/bind.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"

/** A stored table a statement names under an alias, its write's columns where it writes it, by the privilege each takes. */
interface Named {
	readonly table: ObjectName
	readonly read: Set<string>
	readonly written: Map<TablePrivilege, Set<string>>
}

/** What a statement's walk (NamingWalk) records: each stored table named under an alias, each column read under an
 * alias, each write's columns, and the alias of each write's target. */
interface Naming {
	readonly at: (alias: string, table: ObjectName) => Named
	readonly read: (alias: string, column: string) => void
	readonly writes: (
		alias: string,
		table: ObjectName,
		privilege: TablePrivilege,
		columns: ReadonlyArray<string>
	) => void
	readonly targets: Array<string>
}

/**
 * The walk of a statement that records into `names` every table it names, every column it reads and every write it
 * makes (ungrantedColumns). One class, where each statement's check made a class of its own.
 */
class NamingWalk extends Transform {
	readonly #names: Naming

	constructor(names: Naming) {
		super(identityHooks)
		this.#names = names
	}

	override readonly expr = (e: Expr): Expr => {
		if (e.kind === "column" && e.table !== undefined) {
			this.#names.read(e.table, e.column)
		}
		return this.exprChildren(e)
	}

	override source(source: FromSource): FromSource {
		if (source.kind === "read") {
			this.#names.at(source.alias, source.table)
		} else if (source.kind === "probe") {
			this.#names.at(source.inner, source.table)
			for (const c of source.columns) {
				this.#names.read(source.inner, c.read)
			}
			for (const c of source.by.columns) {
				for (const column of probedColumns(c.key)) {
					this.#names.read(source.inner, column)
				}
			}
			if (source.by.kind === "group" || source.by.kind === "last") {
				for (const c of source.by.order) {
					this.#names.read(source.inner, c)
				}
			}
		}
		return super.source(source)
	}

	override insert(i: Insert): Insert {
		const alias = insertName(i)
		this.#names.targets.push(alias)
		this.#names.writes(alias, i.table, "INSERT", i.columns)
		if (i.onConflict.kind !== "none" && i.onConflict.action.kind === "doUpdate") {
			this.#names.writes(
				alias,
				i.table,
				"UPDATE",
				i.onConflict.action.set.map((a) => a.column)
			)
		}
		return super.insert(i)
	}

	override update(u: Update): Update {
		this.#names.targets.push(u.alias)
		this.#names.writes(
			u.alias,
			u.table,
			"UPDATE",
			u.set.map((a) => a.column)
		)
		return super.update(u)
	}

	override delete(d: Delete): Delete {
		this.#names.targets.push(d.alias)
		this.#names.writes(d.alias, d.table, "DELETE", [])
		return super.delete(d)
	}

	override merge(m: Merge): Merge {
		this.#names.targets.push(m.alias)
		this.#names.at(m.alias, m.table)
		for (const w of m.whens) {
			const action = w.action
			if (action.kind === "update") {
				this.#names.writes(
					m.alias,
					m.table,
					"UPDATE",
					action.set.map((a) => a.column)
				)
			} else if (action.kind === "insert") {
				this.#names.writes(
					m.alias,
					m.table,
					"INSERT",
					action.row.map((a) => a.column)
				)
			} else if (action.kind === "delete") {
				this.#names.writes(m.alias, m.table, "DELETE", [])
			}
		}
		return super.merge(m)
	}
}

/**
 * What `statement`, a statement that `catalog` binds, needs of each stored table it names, by the table's relation, in
 * the form a role's grants hold them (core/privilege.ts RoleGrants): SELECT of each column it reads, and the table's
 * SELECT where it reads a system column (core/identity.ts systemColumns), which no column grant extends to; INSERT and
 * UPDATE of each column it writes; and the table's DELETE. A view's columns and a table no catalog entry binds (a CTE,
 * a function's rows, a session's own table) are none of its needs. The one reading of what a statement needs: the
 * grants law compares a served statement's with its role's grants (`ungrantedColumns`), and a load's apply role is
 * granted exactly its bodies' (physical/ddl/load-apply.ts applyGrants).
 */
export const statementNeeds = (statement: SqlStatement, catalog: ReadCatalog): StatementNeeds => {
	const named = new Map<string, Named>()
	const at = (alias: string, table: ObjectName): Named =>
		named.getOrInsertComputed(alias, () => ({ table, read: new Set(), written: new Map() }))
	const reads = new Map<string, Set<string>>()
	const read = (alias: string, column: string): void => {
		reads.getOrInsertComputed(alias, () => new Set()).add(column)
	}
	const writes = (
		alias: string,
		table: ObjectName,
		privilege: TablePrivilege,
		columns: ReadonlyArray<string>
	) => {
		const n = at(alias, table)
		const set = n.written.getOrInsertComputed(privilege, () => new Set())
		for (const c of columns) {
			set.add(c)
		}
	}
	/** The aliases each write's target is read by in its conditions and RETURNING, its own; a RETURNING's `old` and `new`
	 * read the row of the one write whose RETURNING they stand in. */
	const targets: Array<string> = []
	new NamingWalk({ at, read, writes, targets }).statement(statement)
	for (const [alias, columns] of reads) {
		const n = named.get(alias)
		if (n !== undefined) {
			for (const c of columns) {
				n.read.add(c)
			}
		}
	}
	for (const qualifier of ["old", "new"]) {
		const columns = reads.get(qualifier)
		const [target] = targets
		const n = target === undefined ? undefined : named.get(target)
		if (columns !== undefined && n !== undefined && targets.length === 1) {
			for (const c of columns) {
				n.read.add(c)
			}
		}
	}
	const out = new Map<string, { readonly table: ObjectName; readonly held: Map<TablePrivilege, TableHeld> }>()
	/** What `relation`, installed as `table`, needs so far. */
	const heldOf = (relation: string, table: ObjectName): Map<TablePrivilege, TableHeld> =>
		out.getOrInsertComputed(relation, () => ({ table, held: new Map() })).held
	/** The table's `privilege` needed of `relation` (TableHeld `table`). */
	const needTable = (relation: string, table: ObjectName, privilege: TablePrivilege): void => {
		heldOf(relation, table).set(privilege, { kind: "table" })
	}
	/** `privilege` of `column` of `relation` needed: the table's where it is a system column, which no column grant
	 * extends to. */
	const need = (relation: string, table: ObjectName, privilege: TablePrivilege, column: string): void => {
		const held = heldOf(relation, table)
		const now = held.get(privilege)
		if (systemColumns.has(column)) {
			needTable(relation, table, privilege)
		} else if (now === undefined) {
			held.set(privilege, { kind: "columns", columns: new Set([column]) })
		} else if (now.kind === "columns") {
			held.set(privilege, { kind: "columns", columns: new Set([...now.columns, column]) })
		}
	}
	for (const n of named.values()) {
		const key = nameKey(n.table)
		const table = catalog.table(key)
		if (table === undefined || catalog.view(key) !== undefined) {
			continue
		}
		switch (table.kind) {
			case "session":
				// A session's table is its maker's (sql/bind.ts SessionTable): a served stage the login made and granted
				// PUBLIC, a load's the apply role's open made and owns. No role is granted one.
				continue
			case "stored":
				for (const c of n.read) {
					need(table.relation, n.table, "SELECT", c)
				}
				for (const [privilege, columns] of n.written) {
					if (privilege === "DELETE") {
						needTable(table.relation, n.table, "DELETE")
						continue
					}
					for (const c of columns) {
						need(table.relation, n.table, privilege, c)
					}
				}
		}
	}
	return out
}

/**
 * What a statement needs of each stored table it names (`statementNeeds`), by the table's relation: the table as the
 * statement names it, and each privilege it needs of it, its table's or its columns'. A session's table is none of
 * them: no grant of one exists, its maker owning it.
 */
export type StatementNeeds = ReadonlyMap<
	string,
	{ readonly table: ObjectName; readonly held: ReadonlyMap<TablePrivilege, TableHeld> }
>

/**
 * The columns of `statement`, a statement served under a role that `catalog` binds, that `grants` do not cover, each as
 * `<relation>.<column> (<privilege>)`, a DELETE and a system column's read as `<relation> (<privilege>)`; none where
 * every one lies within them (`statementNeeds`).
 */
export const ungrantedColumns = (
	statement: SqlStatement,
	catalog: ReadCatalog,
	grants: RoleGrants
): ReadonlyArray<string> => {
	const out: Array<string> = []
	for (const [relation, needed] of statementNeeds(statement, catalog)) {
		for (const [privilege, held] of needed.held) {
			const granted = grants.get(relation)?.get(privilege)
			if (held.kind === "table") {
				if (granted?.kind !== "table") {
					out.push(`${relation} (${privilege})`)
				}
				continue
			}
			for (const c of held.columns) {
				if (granted === undefined || !coversColumn(granted, c)) {
					out.push(`${relation}.${c} (${privilege})`)
				}
			}
		}
	}
	return out.toSorted()
}
