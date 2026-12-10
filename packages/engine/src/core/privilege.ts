/**
 * A table privilege a role's grant plan holds on a base relation's table, a column privilege counting as its table's:
 * what the borrow rules read of each role (program/isolation/borrows.ts installationWrites).
 */
export type TablePrivilege = "SELECT" | "INSERT" | "UPDATE" | "DELETE"

/**
 * A privilege a role holds on a relation's table (RoleGrants): on the table, every column and every system column, a
 * tuple id among them (a GRANT ... ON TABLE); or on the columns named alone (a column grant), which PostgreSQL never
 * extends to a system column, whose reference it checks against the table's privilege alone.
 */
export type TableHeld =
	| { readonly kind: "table" }
	| { readonly kind: "columns"; readonly columns: ReadonlySet<string> }

/**
 * The privileges a role holds on each relation's table, by the relation's name and the privilege, as its installation
 * grants them, one ordered list of table grants folded into this record (physical/ddl/roles.ts `roleGrants`): on each
 * relation it writes, its entry's, a whole entry's on the table and a query entry's on its columns (`entryGrants`);
 * UPDATE of a member's successors it sets and, on each owner of a family whose member it writes and which it does not
 * write whole, SELECT of the columns it reads beside its key and UPDATE of its count and ends where it recounts it
 * (`familyGrants`, over `seamHolds` and `ownerHolds`); a relation held two ways holds both, a table grant covering
 * every column. Beside them, SELECT and DELETE on the head table of each place of a relation it deletes from, by the
 * head's spelling, which its deletes delete the removed groups' heads of (`releasedHeads`, write/insert/stamp.ts
 * placeReleases). No other table: the role reads through its views. The one derivation of what the role may read and
 * write of a table: the borrow rules' facts (`grantedPrivileges`, its base's relations alone), its UPDATEs
 * (`roleUpdates`), each statement it is served (sql/emit.ts Emitting `served`) and the tid reads its writes may make
 * (write/delete/unit.ts, write/family/keyset.ts) read it.
 */
export type RoleGrants = ReadonlyMap<string, ReadonlyMap<TablePrivilege, TableHeld>>

/** Whether `held` covers the column `column` of its table (TableHeld): a table grant every column, a column grant its own. */
export const coversColumn = (held: TableHeld, column: string): boolean =>
	held.kind === "table" || held.columns.has(column)

/** Whether `grants` hold `privilege` on the column `column` of `relation` (coversColumn). */
export const holdsColumn = (
	grants: RoleGrants,
	relation: string,
	privilege: TablePrivilege,
	column: string
): boolean => {
	const held = grants.get(relation)?.get(privilege)
	return held !== undefined && coversColumn(held, column)
}

/** Whether `grants` hold UPDATE on a column of a relation (physical/ddl/roles.ts `roleUpdates`). */
export const updatesOf =
	(grants: RoleGrants) =>
	(relation: string, column: string): boolean =>
		holdsColumn(grants, relation, "UPDATE", column)
