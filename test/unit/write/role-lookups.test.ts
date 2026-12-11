/**
 * A write's borrow statement looks a relation up only where its role reads every row of it (write/borrow/plan.ts
 * lookupIn, write/program/compile.ts keyBindings `lookup`): the borrow rules prove the keys a lookup learns over every
 * row of its relation (core/certificate.ts KeySite), so a lookup must find the row a key names wherever it is. A role
 * reads every row of a relation it holds whole, from its table. A role that holds the relation through a
 * query entry, whose view and column grants hold the rows its filter admits, or not at all, cannot make the lookup,
 * and its write is refused (core/errors.ts OutsideRole, RoleAccess `lookup`) where it was an internal compiler error
 * (MalformedDescription, physical: no view of the relation in the role) or a lookup of the rows the entry admits,
 * which locks no key of a row it hides (lane RED-C, census RED-C (1)). The refusal names its remedy: hold the relation
 * whole beside the entry. No lookup reads a law column, which no view holds: a probe alone binds one, and no path to
 * the keys of the rows a write writes looks the written relation up at what its probe binds
 * (analysis/isolation/borrows.ts memberBorrows looksUpWritten), where a role writing Item whole looked an item up by
 * its table at the law column its insert's probe binds (lane G-BORROWS, census RACES-INSERTER-WAIT).
 *
 * The box, exhausted: a tenant's documents and its clerks' notes on them, Note under unit Docs by its document; the
 * member role holds Note whole beside the query entry MyNote of its clerk's notes it writes, MyNote alone, or the
 * query entry itself named Note, and inserts, puts or deletes at a key a note through the entry: a delete looking the
 * note up at its key to learn the document its row policy reads Doc at, whose Docs it locks; an insert, a plain INSERT
 * under unit Nos (write/insert/statement.ts Arbitration `plain`) withholding each request a visible note holds the key
 * of, the NOT EXISTS over the note at its key read under the row policy, which reads Doc at that note's document, so
 * the insert looks the note up at its key too (lanes F-REPEAT f494bdee, F-PUT-2 f93b55a0; the cost and the owner-run
 * gate that would remove it are docs/open-work.md GATE-POLICY-LOOKUP); a put, one INSERT ... ON CONFLICT DO UPDATE
 * whose arbitration meets the note at its key, looks nothing up, the policy over that row a refusal;
 * notes seen at visits, Visit an insert-only fact in no unit, the member holding Note whole beside the query entry
 * Visited of the notes whose visit is present or Visited alone, and putting a note through it, an INSERT ... ON
 * CONFLICT DO UPDATE whose policy over the occupant it meets, reading the visit its payload field `seen` names,
 * refuses it and looks nothing up (lane G-PUT, main's ruling (2); write/put/statement.ts); a role holding and writing whole Item, under unit Holder by its id with a key over a
 * selection, whose insert's probe binds the selection key's law column and looks nothing up; items under unit Holder
 * by their holder, each on a crew contained in Team, the member inserting an item through the query entry MyItem of
 * every item where its crew holds fewer than two, holding Item whole beside it or MyItem alone: a plain INSERT under
 * unit Holder, whose withheld rows read each field the probe equates off the request (f93b55a0), so the count borrows
 * Team at the crew of the row it makes alone and looks nothing up, under either holding; and documents
 * under Docs by their id, the member holding Doc through the query entry MyDocs alone of the documents no share names
 * at their `org`, Share under Docs a relation no role writes, and putting or deleting a document at a key through it,
 * whose read of Share binds Share's unit key to a field of the document the write finds, which the role cannot look
 * up: the read is sealed whatever lock the call holds (analysis/isolation/seals.ts ReadSeal `unwritten`), so it takes
 * no borrow and nothing is looked up to key it (analysis/isolation/borrows.ts proven), where its unit was borrowed at
 * a key a lookup of Doc learned and the write refused beyond its role (lane G-BORROWS, the inductive world model's
 * OutsideRole).
 *
 * Property, per case: the write compiles, its borrow statements naming each relation they read by the names the
 * specification gives: none for a put of a note, under every holding, an insert of Item or a crew's insert, under
 * either holding, which look nothing up, nor for a document's put or delete, its sealed read of Share borrowing nothing
 * and its own exclusive borrow of Docs at the key it binds naming no relation; the table of Note (`note` in Notes's
 * schema, as the naming door mints it), which a role holding it whole reads, for an insert or a delete of a note under the whole
 * holding; or the write is refused under the narrowed and named holdings, OutsideRole of role member, a lookup of Note
 * at (no), its message naming the remedy, the relation held whole in role member.
 * Oracle: specification, a lookup reads every row of its relation or is refused, a written relation is never looked up
 * at its probe's key, a read sealed whatever lock the call holds is looked up for no borrow, and the policy over the row
 * an ON CONFLICT meets keys nothing. Kills: a whole holding read through its whole view, a query entry's names read as a whole one's, the refusal dropped, the
 * remedy dropped from the refusal, a written relation looked up at its probe's key, a proven read borrowed, and a
 * proven read's unit key asked for.
 *
 * Features: each holding and write; a put of a note seen at a visit; a crew's insert past its probe; a document's put
 * and delete past a sealed read; a lookup by the table, refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import type { RoleAccess } from "#compiler/core/errors.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"
import type { ArtifactStatement } from "#compiler/write/program/artifact.ts"
import { changeLogin, membersOrRefused } from "#test/support/change-login.ts"
import { parsedName, parsedSchemaName } from "#test/support/kernel/naming.ts"
import { type LookupCase, lookupGen, loginOf } from "#test/unit/write/role-lookups.fixtures.ts"

type Feature =
	| `holds Note ${Extract<LookupCase, { readonly world: "notes" }>["holding"]}`
	| `a note's ${Extract<LookupCase, { readonly world: "notes" }>["write"]}`
	| "an insert of Item"
	| `holds Item ${Extract<LookupCase, { readonly world: "crews" }>["holding"]}`
	| "a crew's insert past its probe"
	| "a put of a note seen at a visit"
	| `a document's ${Extract<LookupCase, { readonly world: "shares" }>["write"]} past a sealed read`
	| "a lookup by the table"
	| "a lookup refused"

/**
 * What a case's compile gives: the relations its member's borrow statements name, or its refusal beyond its role and
 * whether its message names the remedy (`remedied`).
 */
type Outcome =
	| { readonly kind: "compiled"; readonly named: ReadonlyArray<ObjectName> }
	| {
			readonly kind: "refused"
			readonly role: string
			readonly access: RoleAccess
			readonly remedied: boolean
	  }
	| { readonly kind: "other"; readonly message: string }

/** Whether a refusal's message names its remedy: for a lookup, the role holding the relation it looks up whole. */
const remedied = (message: string, role: string, access: RoleAccess): boolean =>
	access.kind === "lookup" &&
	Str.includes(
		`does not hold ${access.relation} whole: hold ${access.relation} whole in role ${role}, beside any query entry over it`
	)(message)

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
		const message = compiled.error.error.message
		return reason._tag === "OutsideRole"
			? {
					kind: "refused",
					role: reason.role,
					access: reason.access,
					remedied: remedied(message, reason.role, reason.access)
				}
			: { kind: "other", message }
	}
	const members = Arr.filter(compiled.value, (m) => m.role === "member")
	const statements = Arr.flatMap(members, (m) => m.entry.compiled.artifact.statements)
	const borrows = Arr.filter(statements, (s) => s.step.kind === "borrow")
	return { kind: "compiled", named: Arr.flatMap(borrows, relationsNamed) }
}

/** The table of the relation `relation` in the level `schema` installs as, as the naming door mints both
 * (core/identity.ts identity.schema, identity.table), never spelled: a role reads a relation it holds whole from its
 * table (physical/ddl/names.ts worldNames). */
const tableOf = (schema: string, relation: string): ObjectName => ({
	schema: identifierOf(identity.schema(parsedSchemaName(schema))),
	name: identifierOf(identity.table(parsedName(relation)))
})

/** What the specification gives a case (the module's property). */
const expectedOf = (c: LookupCase): Outcome => {
	if (c.world === "items" || c.world === "shares" || c.world === "seen" || c.world === "crews") {
		return { kind: "compiled", named: [] }
	}
	if (c.write === "put") {
		return { kind: "compiled", named: [] }
	}
	return c.holding === "whole"
		? {
				kind: "compiled",
				named: [tableOf("Notes", "Note"), tableOf("Notes", "Note")]
			}
		: {
				kind: "refused",
				role: "member",
				access: { kind: "lookup", relation: "Note", key: ["no"] },
				remedied: true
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
			"holds Item whole",
			"holds Item narrowed",
			"a crew's insert past its probe",
			"a put of a note seen at a visit",
			"a document's put past a sealed read",
			"a document's delete past a sealed read",
			"a lookup by the table",
			"a lookup refused"
		] satisfies ReadonlyArray<Feature>,
		check: (_, k: Case<Feature>) => (c) =>
			Effect.sync(() => {
				switch (c.world) {
					case "notes":
						k.note(`holds Note ${c.holding}`)
						k.note(`a note's ${c.write}`)
						break
					case "seen":
						k.note(`holds Note ${c.holding}`)
						k.note("a put of a note seen at a visit")
						break
					case "items":
						k.note("an insert of Item")
						break
					case "crews":
						k.note(`holds Item ${c.holding}`)
						k.note("a crew's insert past its probe")
						break
					case "shares":
						k.note(`a document's ${c.write} past a sealed read`)
				}
				const expected = expectedOf(c)
				assert.deepEqual(outcomeOf(c), expected, "the case's compile is the specification's")
				if (expected.kind === "refused") {
					k.note("a lookup refused")
				} else if (expected.kind === "compiled" && Arr.isReadonlyArrayNonEmpty(expected.named)) {
					k.note("a lookup by the table")
				}
			}),
		box: "notes on a tenant's documents under Docs, the member holding Note whole, narrowed away or named by its query entry, inserting, putting or deleting a note, the put's arbitration under the entry's row policy; a put of a note through a query entry of the notes whose visit, named by a payload field, is present, Note held whole beside it or narrowed away; an insert of Item, held and written whole, whose probe binds a selection key's law column; an insert of a crew's item through a query entry of every item, counting the crew's items, Item held whole beside it or narrowed away; and a put or a delete of a document through a query entry of the documents no share names, Share a relation no role writes under Docs, Doc held through the entry alone",
		oracle: {
			kind: "specification",
			name: "a borrow's lookup reads every row of its relation, from the table of a relation its role holds whole, or the write is refused beyond its role (core/certificate.ts KeySite, core/errors.ts RoleAccess lookup); a written relation is never looked up at its probe's key (analysis/isolation/borrows.ts memberBorrows looksUpWritten); a read sealed whatever lock the call holds takes no borrow and is looked up for none (analysis/isolation/seals.ts ReadSeal); the role's row policy over the row an ON CONFLICT meets refuses it and keys nothing (program/isolation/extract.ts memberFacts)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/names.ts",
				original: '\t\t\tif (view?.kind === "query") {\n',
				replacement: "\t\t\tif (view !== undefined) {\n",
				why: "A relation the role holds whole read through its whole view: the insert's and the delete's lookups of Note under the whole holding name Note's view in Notes's schema of whole views, not its table, where a role reads a relation it holds whole from its table."
			},
			{
				file: "packages/engine/src/write/program/compile.ts",
				original:
					'\t\t\t\t(Object.hasOwn(role.relations, relation) && role.relations[relation]?.kind === "whole") ||\n',
				replacement: "\t\t\t\tObject.hasOwn(role.relations, relation) ||\n",
				why: "A query entry's names read as a whole holding's: the delete under the named holding looks Note up in the entry's view, which holds the clerk's own notes alone, where it is refused."
			},
			{
				file: "packages/engine/src/write/program/compile.ts",
				original: '\t\t\treturn whole ? { kind: "member" } : outside\n',
				replacement: '\t\t\treturn { kind: "member" }\n',
				why: "The refusal dropped: a lookup the role cannot make reads the relation by the member's names, the query entry's view under the named holding and none under the narrowed ones, an internal compiler error, where the inserts and the deletes of a note are refused."
			},
			{
				file: "packages/engine/src/core/errors.ts",
				original: `\t\t\treturn \`a lookup of every row a borrow statement of role \${role} can make: of a relation it holds whole; the write's borrow statement looks up \${access.relation} at (\${access.key.join(", ")}) to find the keys it locks, and \${role} does not hold \${access.relation} whole: hold \${access.relation} whole in role \${role}, beside any query entry over it\`\n`,
				replacement: `\t\t\treturn \`a lookup of every row a borrow statement of role \${role} can make: of a relation it holds whole; the write's borrow statement looks up \${access.relation} at (\${access.key.join(", ")}) to find the keys it locks, and \${role} does not hold \${access.relation} whole\`\n`,
				why: "The remedy dropped: the refusal says the member does not hold the relation whole, not that holding it whole beside its query entry lets the borrow statement look it up, where every refusal names it."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\tconst looksUpWritten = (p: PlacedRead): boolean => p.mode !== "probe"\n',
				replacement: "\tconst looksUpWritten = (_p: PlacedRead): boolean => true\n",
				why: "A written relation looked up at its probe's key: the insert of Item and the crew's insert look Item up at the selection key their probe binds, its law column among the lookup's columns, which no name the role reads Item by holds, an internal compiler error under each whole holding and a refusal at that key, law column and all, under the narrowed one, where the insert of Item and the crew's look nothing up."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tif (proven(p.seal)) {\n",
				replacement: "\t\tif (false) {\n",
				why: "A proven read borrowed: the document's put and delete borrow Share's unit Docs shared at the key its read binds, a field of the document the write finds, which a lookup of Doc at its key must learn and the role, holding Doc through MyDocs alone, cannot make, so both are refused beyond their role, where the read is sealed as unwritten and both compile naming no relation."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\treturn proven(seal) ||\n",
				replacement: "\t\treturn false ||\n",
				why: "A proven read's unit key asked for: the read of Share, at a key site of Docs a lookup of Doc learns, seals as held, not unwritten, and is borrowed there, so the document's put and delete are refused beyond their role, where both compile naming no relation."
			}
		]
	}
)
