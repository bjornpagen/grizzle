/**
 * The renames in place a crossing carries an installation by (render/generate.ts crossingOf), after its relocation
 * (diff/relocate.ts): each level's schema, then each schema of whole views, then each role, logins and theory roles
 * alike, renamed under the name the target gives it, `ALTER SCHEMA ... RENAME TO` and `ALTER ROLE ... RENAME TO`,
 * never dropped and created again. PostgreSQL holds every table, row, constraint, index, trigger, policy and view of a
 * schema in it by the schema's OID, and a role's password, memberships, privileges, ownerships and comment by the
 * role's OID, so all of them stand across the rename; a SCRAM verifier does not read the role's name.
 *
 * Which names pair is the crossing's (InPlaceRenames, built and checked by render/generate.ts from the record and the
 * target); this module carries a pairing out and reads the record as the database stands after it, every name a
 * rename moves the new one, so the diff after the crossing drafts only what the target otherwise changes. A PL/pgSQL or
 * SQL body naming a renamed schema as text, which PostgreSQL cannot follow, keeps its recorded source digest, so the
 * diff replaces it with the target's, as any changed body.
 *
 * And the crossing's one refusal of its own (refuseRecreation): a crossing, or the folder after it, that drops a
 * schema, a table, a view or a role of the record where no declaration says so is refused, naming it.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { declaredDropIdents, manifestUnderRoles } from "#compiler/deploy/diff/declared.ts"
import type { Declarations } from "#compiler/deploy/diff/plan.ts"
import { type CompileError, type CrossingObject, crossingRecreates } from "#compiler/core/errors.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import {
	type RecordedObject,
	transformRecorded,
	type WholeStatement
} from "#compiler/deploy/snapshot/recorded.ts"
import type { InstallationState } from "#compiler/deploy/snapshot/types.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import {
	innerIdent,
	namedIdent,
	parseIdent,
	qualifiedIdent
} from "#compiler/physical/obligations/graph.ts"
import type { ManifestStatement, ObjectName, RenameObject, SqlStatement } from "#compiler/sql/ast.ts"
import { type AstHooks, identityHooks, transformStatements } from "#compiler/sql/transform.ts"

/**
 * The names a crossing renames in place, each by the name the record holds it under to the target's: the levels'
 * schemas, the schemas of whole views, and the roles, logins and theory roles alike. A name the crossing keeps is in
 * none of them. Built and checked by the crossing (render/generate.ts): no two names onto one, no name onto one another
 * object holds, every name one the record holds.
 */
export interface InPlaceRenames {
	readonly schemas: ReadonlyMap<string, string>
	readonly wholeViews: ReadonlyMap<string, string>
	readonly roles: ReadonlyMap<string, string>
}

/** The record as the database stands once the renames ran, and the renames' statements, in the order they run. */
export interface RenamedInPlace {
	readonly previous: InstallationState
	readonly statements: ReadonlyArray<RenameObject>
}

/**
 * `renames` in the order they run: each after every rename whose name it takes, so a chain renames its last link first.
 * A cycle the crossing refuses before (InPlaceRenames), so one here is a defect.
 */
const ordered = (renames: ReadonlyMap<string, string>): ReadonlyArray<readonly [string, string]> => {
	const left = new Map(renames)
	const out: Array<readonly [string, string]> = []
	while (left.size > 0) {
		const free = [...left].filter(([, to]) => !left.has(to))
		if (free.length === 0) {
			return defect(`the renames ${[...left].map(([a, b]) => `${a} -> ${b}`).join(", ")} form a cycle`)
		}
		for (const [from, to] of free) {
			out.push([from, to])
			left.delete(from)
		}
	}
	return out
}

/** The statements that name a schema bare, which no ObjectName holds: a CREATE SCHEMA, a grant or a revoke on schemas, a
 * default privilege and a comment on a schema. */
type SchemaNamed = Extract<
	WholeStatement,
	{
		readonly kind:
			| "createSchema"
			| "grant"
			| "revoke"
			| "alterDefaultPrivileges"
			| "comment"
	}
>

const isSchemaNamed = (s: { readonly kind: string }): s is SchemaNamed => {
	switch (s.kind) {
		case "createSchema":
		case "grant":
		case "revoke":
		case "alterDefaultPrivileges":
		case "comment":
			return true
	}
	return false
}

/** `s`'s bare schema names (SchemaNamed) under `schema`. */
const withSchemas = (s: SchemaNamed, schema: (name: string) => string): SchemaNamed => {
	switch (s.kind) {
		case "createSchema":
			return { ...s, name: schema(s.name) }
		case "grant":
		case "revoke":
			return s.on.kind === "SCHEMA"
				? { ...s, on: { kind: "SCHEMA", names: mapNonEmpty(s.on.names, schema) } }
				: s
		case "alterDefaultPrivileges":
			return s.inSchema === undefined ? s : { ...s, inSchema: schema(s.inSchema) }
		case "comment":
			return s.on.kind === "SCHEMA" ? { ...s, on: { kind: "SCHEMA", name: schema(s.on.name) } } : s
	}
}

/**
 * The renames `renames` carried out on the installation the record `previous` holds (see the module's header): the
 * levels' schemas, then the schemas of whole views, then the roles, each group in the order its chains run (`ordered`);
 * and the record under the new names, in every object's identity and statements, its levels' schemas, its logins'
 * roles, its role defaults, PUBLIC revokes and displays. None where nothing is renamed.
 */
export const renamedInPlace = (
	previous: InstallationState,
	renames: InPlaceRenames
): RenamedInPlace => {
	const schemas = new Map([...renames.schemas, ...renames.wholeViews])
	if (schemas.size === 0 && renames.roles.size === 0) {
		return { previous, statements: [] }
	}
	const held = new Set(
		previous.manifest.objects.flatMap((o) => {
			const g = parseIdent(o.ident)
			return g.kind === "schema" || g.kind === "role" ? [o.ident] : []
		})
	)
	for (const [from] of schemas) {
		if (!held.has(namedIdent("schema", from))) {
			defect(`the crossing renames the schema ${from}, which the record does not hold`)
		}
	}
	for (const [from] of renames.roles) {
		if (!held.has(namedIdent("role", from))) {
			defect(`the crossing renames the role ${from}, which the record does not hold`)
		}
	}
	const schema = (name: string): string => schemas.get(name) ?? name
	const named = (q: ObjectName): ObjectName =>
		schemas.has(q.schema) ? { ...q, schema: schema(q.schema) } : q
	const hooks: AstHooks = {
		...identityHooks,
		objectName: (q) => named(q),
		typeRef: (t) =>
			t.kind === "named" && schemas.has(t.schema)
				? { ...t, schema: installedTypes(schema(t.schema)) }
				: t,
		functionRef: (fn) => (schemas.has(fn.schema) ? { ...fn, schema: schema(fn.schema) } : fn),
		extension: (s) => (schemas.has(s.schema) ? { ...s, schema: schema(s.schema) } : s)
	}
	const ident = (id: string): string => {
		const g = parseIdent(id)
		if (!("schema" in g)) {
			return g.kind === "schema" ? namedIdent("schema", schema(g.name)) : id
		}
		return "relation" in g
			? innerIdent(g.kind, schema(g.schema), g.relation, g.name)
			: qualifiedIdent(g.kind, schema(g.schema), g.name)
	}
	const statementsUnder = (list: ReadonlyArray<ManifestStatement>): ReadonlyArray<ManifestStatement> =>
		transformStatements(list, hooks).map((s) => (isSchemaNamed(s) ? withSchemas(s, schema) : s))
	const object = (o: RecordedObject): RecordedObject => ({
		...o,
		ident: ident(o.ident),
		ddl: transformRecorded(o.ddl, hooks).map((s) => (isSchemaNamed(s) ? withSchemas(s, schema) : s)),
		unnamed: o.unnamed.map(ident).toSorted()
	})
	const manifest = manifestUnderRoles(
		{
			...previous.manifest,
			objects: previous.manifest.objects.map(object),
			roleDefaults: previous.manifest.roleDefaults.map((g) => ({
				...g,
				setup: statementsUnder(g.setup)
			})),
			publicRevokes: statementsUnder(previous.manifest.publicRevokes)
		},
		renames.roles
	)
	const statements: ReadonlyArray<RenameObject> = [
		...ordered(renames.schemas).map(
			([from, to]): RenameObject => ({ kind: "rename", object: "SCHEMA", name: from, to })
		),
		...ordered(renames.wholeViews).map(
			([from, to]): RenameObject => ({ kind: "rename", object: "SCHEMA", name: from, to })
		),
		...ordered(renames.roles).map(
			([from, to]): RenameObject => ({ kind: "rename", object: "ROLE", name: from, to })
		)
	]
	return {
		previous: {
			...previous,
			levels: previous.levels.map((l) =>
				schemas.has(l.schema) ? { ...l, schema: schema(l.schema) as typeof l.schema } : l
			),
			manifest,
			logins: Object.fromEntries(
				Object.entries(previous.logins).map(([login, role]) => [
					login,
					(renames.roles.get(role) ?? role) as typeof role
				])
			)
		},
		statements
	}
}

/** An object a statement drops: its kind, its graph identity, its printed name, and its name in its schema (`bare`). */
interface Dropped {
	readonly object: CrossingObject
	readonly ident: string
	readonly name: string
	readonly bare: string
}

/** The object of a kind a crossing carries by name that `s` creates, by its kind and its name in its schema. */
const createdBy = (s: SqlStatement): { readonly object: CrossingObject; readonly bare: string } | undefined => {
	switch (s.kind) {
		case "createSchema":
			return { object: "schema", bare: s.name }
		case "createRole":
			return { object: "role", bare: s.name }
		case "createTable":
			return { object: "table", bare: s.table.name }
		case "createView":
			return { object: "view", bare: s.name.name }
		default:
			return undefined
	}
}

/** The object `s` drops, where it drops a schema, a table, a view or a role (CrossingObject): its kind, its graph
 * identity (physical/obligations/graph.ts) and its printed name. */
const droppedBy = (
	s: SqlStatement
): Dropped | undefined => {
	if (s.kind === "dropRetiredTable") {
		return {
			object: "table",
			ident: qualifiedIdent("table", s.table.schema, s.table.name),
			name: `${s.table.schema}.${s.table.name}`,
			bare: s.table.name
		}
	}
	if (s.kind !== "drop") {
		return undefined
	}
	switch (s.object) {
		case "SCHEMA":
			return { object: "schema", ident: namedIdent("schema", s.name), name: s.name, bare: s.name }
		case "ROLE":
			return { object: "role", ident: namedIdent("role", s.name), name: s.name, bare: s.name }
		case "TABLE":
			return {
				object: "table",
				ident: qualifiedIdent("table", s.name.schema, s.name.name),
				name: `${s.name.schema}.${s.name.name}`,
				bare: s.name.name
			}
		case "VIEW":
			return {
				object: "view",
				ident: qualifiedIdent("view", s.name.schema, s.name.name),
				name: `${s.name.schema}.${s.name.name}`,
				bare: s.name.name
			}
		case "DOMAIN":
		case "TYPE":
			return undefined
	}
}

/**
 * The graph identities of what `record` holds that holds state no migration draws again, which a crossing carries in
 * place and never drops undeclared: each schema (a level's, a schema of whole views or of a role's views, whose OID
 * every object in it and every grant on it is held by), each role (a login's password and memberships, a theory role's
 * grants), and each table but a stored derived relation's: a stored relation's rows, and every table grizzle makes,
 * whose rows (a judge's log, the ledger's history, a head, a founding) no migration draws again. A table grizzle no
 * longer installs is so refused, never dropped unseen: its state is removed by hand. A view is its definition over
 * tables, and a stored derived table is drawn from its relations again, so the diff may drop and create either.
 */
const stateHolders = (record: InstallationState): ReadonlySet<string> =>
	new Set(
		record.manifest.objects.flatMap((o) => {
			const g = parseIdent(o.ident)
			return g.kind === "schema" || g.kind === "role" || (g.kind === "table" && o.kind !== "storedTable")
				? [o.ident]
				: []
		})
	)

/**
 * A crossing and the folder after it refused where either drops what the record holds that holds state no migration
 * draws again (stateHolders: a schema, a role, a table but a stored derived relation's) but where a declaration says so
 * (CrossingRecreates, naming the first): a drop loses what PostgreSQL held by the object's OID (rows, constraints,
 * every view over it, a role's password and memberships), which the crossing keeps by renaming in place. The crossing,
 * `crossing`, drops none the record it starts from, `original`, holds; the folder after it, `next`, drops one the record
 * the crossing leaves, `crossed`, holds only where the draft's declarations end it (deploy/diff/declared.ts
 * declaredDropIdents), so a level whose schema the draft would leave and build again under another name (its tables
 * dropped there and created in the new one) is refused unless its rename is declared, which the crossing carries in
 * place.
 */
export const refuseRecreation = (
	at: SourceLoc,
	crossing: ReadonlyArray<SqlStatement>,
	next: ReadonlyArray<SqlStatement>,
	original: InstallationState,
	crossed: InstallationState,
	declarations: Declarations
): Result.Result<void, CompileError> => {
	const first = (
		statements: ReadonlyArray<SqlStatement>,
		after: ReadonlyArray<SqlStatement>,
		record: InstallationState,
		allowed: ReadonlySet<string>
	): Result.Result<void, CompileError> => {
		const held = stateHolders(record)
		for (const [i, s] of statements.entries()) {
			const d = droppedBy(s)
			if (d !== undefined && held.has(d.ident) && !allowed.has(d.ident)) {
				/** Recreated where a statement after the drop creates an object of its kind and name, in any schema (a
				 * level's table moved as a drop and a create); retired where none does, the target holding nothing to
				 * carry it to. */
				const again = [...statements.slice(i + 1), ...after].some((later) => {
					const c = createdBy(later)
					return c !== undefined && c.object === d.object && c.bare === d.bare
				})
				return Result.err(crossingRecreates(at, d.object, d.name, again ? "recreated" : "retired"))
			}
		}
		return Result.ok(undefined)
	}
	return Result.flatMap(first(crossing, next, original, new Set()), () =>
		first(next, [], crossed, declaredDropIdents(crossed, declarations))
	)
}
