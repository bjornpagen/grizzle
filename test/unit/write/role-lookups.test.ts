/**
 * A write's borrow statement looks a relation up only where its role reads every row of it (write/borrow/plan.ts
 * lookupIn, write/program/compile.ts keyBindings `lookup`): the borrow rules prove the keys a lookup learns over every
 * row of its relation (core/certificate.ts KeySite), so a lookup must find the row a key names wherever it is. A role
 * reads every row of a relation it holds whole, through its whole view, and, where the lookup reads a law column, which
 * no view holds, of one it writes whole, through its table, whose grant and TRUE policy hold every row
 * (physical/ddl/roles.ts entryGrants). A role that holds the relation through a query entry, whose view and column
 * grants hold the rows its filter admits, or not at all, cannot make the lookup, and its write is refused
 * (core/errors.ts OutsideRole, RoleAccess `lookup`) where it was an internal compiler error (MalformedDescription,
 * physical: no view of the relation in the role) or a lookup of the rows the entry admits, which locks no key of a row
 * it hides (lane RED-C, census RED-C (1)).
 *
 * The box, exhausted: a tenant's documents and its clerks' notes on them, Note under unit Docs by its document; the
 * member role holds Note whole beside the query entry MyNote of its clerk's notes it writes, MyNote alone, or the
 * query entry itself named Note, and inserts, puts or deletes at a key a note through the entry, a put or a delete
 * looking the note up at its key to learn the document it is on, whose Docs it locks, as a put may move the note off
 * it; and a role holding and writing whole Item, under unit Holder by its id with a key over a selection, whose insert
 * looks an item up at the selection key's law column.
 *
 * Property, per case: the write compiles, its borrow statements naming each relation they read by the names the
 * specification gives: none for an insert of a note, which looks nothing up; the role's whole view of Note
 * (`__notes.note`) for a put or a delete under the whole holding; Item's table (`items.item`) for the insert of Item;
 * or the put or delete is refused under the narrowed and named holdings, OutsideRole of role member, a lookup of Note
 * at (no).
 * Oracle: specification, a lookup reads every row of its relation or is refused. Kills: a query entry's names read as
 * a whole one's, the refusal dropped, a column grant read as the table's, and a law column read by the role's view.
 *
 * Features: each holding and write; a lookup by the whole view, by the table, refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { ObjectName } from "#compiler/sql/ast.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"
import type { ArtifactStatement } from "#compiler/write/program/artifact.ts"
import { changeLogin, membersOrRefused } from "#test/support/change-login.ts"
import { type LookupCase, lookupGen, loginOf } from "#test/unit/write/role-lookups.fixtures.ts"

type Feature =
	| `holds Note ${Extract<LookupCase, { readonly world: "notes" }>["holding"]}`
	| `a note's ${Extract<LookupCase, { readonly world: "notes" }>["write"]}`
	| "an insert of Item"
	| "a lookup by the whole view"
	| "a lookup by the table"
	| "a lookup refused"

/** What a case's compile gives: the relations its member's borrow statements name, or its refusal beyond its role. */
type Outcome =
	| { readonly kind: "compiled"; readonly named: ReadonlyArray<ObjectName> }
	| {
			readonly kind: "refused"
			readonly role: string
			readonly access: unknown
	  }
	| { readonly kind: "other"; readonly message: string }

/** The stored relations a statement names, read or written, anywhere in it. */
const relationsNamed = (statement: ArtifactStatement): ReadonlyArray<ObjectName> => {
	const named: Array<ObjectName> = []
	transformStatement(statement.ast, {
		...identityHooks,
		objectName: (name, namespace) => {
			if (namespace === "relation") {
				named.push(name)
			}
			return name
		}
	})
	return named
}

const outcomeOf = (c: LookupCase): Outcome => {
	const compiled = membersOrRefused(changeLogin(loginOf(c)))
	if (!compiled.ok) {
		const reason = compiled.error.error.reason
		return reason._tag === "OutsideRole"
			? { kind: "refused", role: reason.role, access: reason.access }
			: { kind: "other", message: compiled.error.error.message }
	}
	const members = Arr.filter(compiled.value, (m) => m.role === "member")
	const statements = Arr.flatMap(members, (m) => m.entry.compiled.artifact.statements)
	const borrows = Arr.filter(statements, (s) => s.step.kind === "borrow")
	return { kind: "compiled", named: Arr.flatMap(borrows, relationsNamed) }
}

/** What the specification gives a case (the module's property). */
const expectedOf = (c: LookupCase): Outcome => {
	if (c.world === "items") {
		return { kind: "compiled", named: [{ schema: "items", name: "item" }] }
	}
	if (c.write === "insert") {
		return { kind: "compiled", named: [] }
	}
	return c.holding === "whole"
		? {
				kind: "compiled",
				named: [
					{ schema: "__notes", name: "note" },
					{ schema: "__notes", name: "note" }
				]
			}
		: {
				kind: "refused",
				role: "member",
				access: { kind: "lookup", relation: "Note", key: ["no"] }
			}
}

/** A write's borrow statement looks a relation up only where its role reads every row of it, else is refused. */
export const aBorrowLooksUpOnlyARelationItsRoleReadsEveryRowOf = property.exhaust(
	finite(lookupGen),
	{
		needs: {},
		situations: [
			"holds Note whole",
			"holds Note narrowed",
			"holds Note named",
			"a note's insert",
			"a note's put",
			"a note's delete",
			"an insert of Item",
			"a lookup by the whole view",
			"a lookup by the table",
			"a lookup refused"
		] satisfies ReadonlyArray<Feature>,
		check: (_, k: Case<Feature>) => (c) =>
			Effect.sync(() => {
				if (c.world === "notes") {
					k.note(`holds Note ${c.holding}`)
					k.note(`a note's ${c.write}`)
				} else {
					k.note("an insert of Item")
				}
				const expected = expectedOf(c)
				assert.deepEqual(outcomeOf(c), expected, "the case's compile is the specification's")
				if (expected.kind === "refused") {
					k.note("a lookup refused")
				} else if (expected.kind === "compiled") {
					if (Arr.some(expected.named, (n) => n.schema === "__notes")) {
						k.note("a lookup by the whole view")
					} else if (Arr.some(expected.named, (n) => n.schema === "items")) {
						k.note("a lookup by the table")
					}
				}
			}),
		box: "notes on a tenant's documents under Docs, the member holding Note whole, narrowed away or named by its query entry, inserting, putting or deleting a note; and an insert of Item, held and written whole, at a selection key's law column",
		oracle: {
			kind: "specification",
			name: "a borrow's lookup reads every row of its relation, by the role's whole view or its table, or the write is refused beyond its role (core/certificate.ts KeySite, core/errors.ts RoleAccess lookup)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/program/compile.ts",
				original: "\t\t\tif (whole && law.size === 0) {\n",
				replacement: "\t\t\tif (law.size === 0) {\n",
				why: "A query entry's names read as a whole holding's: the put and the delete under the named holding look Note up in the entry's view, which holds the clerk's own notes alone, and under the narrowed holding in a view the role has none of, an internal compiler error, where all four are refused."
			},
			{
				file: "packages/engine/src/write/program/compile.ts",
				original: '\t\t\t\t: { kind: "outside", role: role.name, at: role.loc }\n',
				replacement: '\t\t\t\t: { kind: "member" }\n',
				why: "The refusal dropped: a lookup the role cannot make reads the relation by the member's names, the query entry's view under the named holding and none under the narrowed one, where the puts and deletes are refused."
			},
			{
				file: "packages/engine/src/write/program/compile.ts",
				original:
					'\t\t\treturn world.kind === "role" && world.grants.get(relation)?.get("SELECT")?.kind === "table"\n',
				replacement:
					'\t\t\treturn world.kind === "role" && world.grants.get(relation)?.get("SELECT") !== undefined\n',
				why: "A column grant read as the table's: the query entry's write grants SELECT of Note's columns, under a policy that admits the clerk's own notes, so the put and the delete under the narrowed and named holdings look Note up in its table and find those alone, where all four are refused."
			},
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: '\t\tconst names = source.kind === "table" ? w.names : w.cx.names\n',
				replacement: "\t\tconst names = w.cx.names\n",
				why: "A law column read by the role's view: the insert of Item looks an item up at the selection key's law column in the role's whole view of Item, which holds no law column, where it reads Item's table."
			}
		]
	}
)
