/**
 * The relocation of what the record a draft starts from holds under another name than the target gives it: an object
 * grizzle made that PostgreSQL does not bind to a declared table, which this grizzle lays in the installation's
 * internals schema, `__grizzle_<root>` (core/identity.ts identity.internals), under a name of no lead (core/identity.ts
 * Placement), and a record crossed from before holds in its root's or its levels' schemas, or in the internals schema
 * under the lead `__` every name grizzle derived took then (core/identity.ts formerInternalName). The draft moves and
 * renames it, never drops and creates it: the first statements of its folder are the CREATE SCHEMA of the internals
 * schema where the record holds none, then, for each such object, an ALTER ... SET SCHEMA where it stands in another
 * schema and an ALTER ... RENAME TO where its name is the former one, so each keeps its OID, and every view, CHECK,
 * column type, default, policy, trigger, foreign key and index PostgreSQL holds over it by OID follows it, no row
 * moving; and the draft reads the record as the database stands after them, every name of a moved or renamed object in
 * it the new one, so the diff after it drafts what is otherwise the target's: a PL/pgSQL body that names one as text,
 * which PostgreSQL cannot follow, is the target's again (CREATE OR REPLACE), as any body that changed is. Where it
 * creates the internals schema, it grants USAGE on it to each role of the record the target grants it to under the name
 * the crossing's renames give it, and to no other (`internalsUsage`).
 *
 * The relocation is a folder of its own, the crossing (render/generate.ts), every statement of it transactional, and the
 * rest of the draft's diff the next folder's, from the record it leaves. Right after the moves, every carried table still
 * held ACCESS EXCLUSIVE by its up-front lock, it runs the guard against an old colour (guarded, physical/ddl/session.ts
 * oldColourGuard), so no session an image of a former layout sealed runs into the crossing's commit.
 *
 * An object is carried where the record holds it under a name the target holds nothing of its kind under, and the
 * target holds one of its kind in the internals schema under the same name or the one its former name leads
 * (internalNameOfFormer), or, a stored derived relation's table, under the name the target's record of the same
 * relation gives it (storedTablePairs): a table (its indexes, constraints, triggers, row security and storage with it, as PostgreSQL
 * moves them, each keeping its name, since a name bound to a table keeps its lead), a domain, a composite type or a
 * function. A record whose every such object stands where and as the target names it carries nothing.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { Refusal } from "#compiler/core/canonical.ts"
import { crossingRecreates } from "#compiler/core/errors.ts"
import {
	identifierDigest,
	identifierOf,
	identity,
	internalNameOfFormer
} from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { InPlaceRenames } from "#compiler/deploy/diff/renamed.ts"
import { installed } from "#compiler/deploy/snapshot/objects.ts"
import {
	functionHeader,
	type RecordedObject,
	recordedDdl,
	replacesInPlace,
	transformRecorded
} from "#compiler/deploy/snapshot/recorded.ts"
import type { InstallationState, SnapshotContent } from "#compiler/deploy/snapshot/types.ts"
import { oldColourGuard, sessionsTableName } from "#compiler/physical/ddl/session.ts"
import {
	innerIdent,
	namedIdent,
	parseIdent,
	type QualifiedKind,
	qualifiedIdent
} from "#compiler/physical/obligations/graph.ts"
import {
	type Grant,
	type NameKey,
	nameKey,
	type ObjectName,
	type RenameObject,
	type Select,
	type SetSchema,
	type SqlStatement,
	type CreateView,
	type RenameConstraint,
	type StoredTableColumn,
	type TerminateLogins
} from "#compiler/sql/ast.ts"
import { wholeViewAlias } from "#compiler/sql/naming.ts"
import {
	type AstHooks,
	identityHooks,
	type NameSpace,
	transformStatements
} from "#compiler/sql/transform.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { refusalFunctionName } from "#compiler/write/refusal.ts"

/**
 * The previous installation as the database stands once the relocation ran, and the relocation's statements in two
 * lists, between which the crossing runs its renames in place (deploy/diff/renamed.ts renamedInPlace): `carried`, which
 * names only what the record holds under the names it holds it by (the up-front lock, the internals schema's CREATE
 * SCHEMA, each object's SET SCHEMA and RENAME TO, the guard against an old colour); and `restated`, which names the
 * target's objects as the target names them (the tables the admitting functions read, the bodies and triggers the
 * crossing restates, the USAGE on the internals schema to each role under its target name), so it runs after the
 * renames, every schema and role it names standing under that name by then.
 */
export interface Relocated {
	readonly previous: InstallationState
	readonly carried: ReadonlyArray<SqlStatement>
	readonly restated: ReadonlyArray<SqlStatement>
}

/** The kinds of graph identity an object that moves is named by. */
type MovableKind = "table" | "function" | "domain" | "type"

/** Whether an object of the graph identity kind `kind` is one a relocation moves (MovableKind). */
const isMovable = (kind: QualifiedKind): kind is MovableKind => {
	switch (kind) {
		case "table":
		case "function":
		case "domain":
		case "type":
			return true
		case "view":
		case "index":
		case "statistics":
		case "rowSecurity":
		case "replicaIdentity":
		case "tableStorage":
			return false
	}
}

/**
 * The SET SCHEMA of `o`, a recorded object of a movable kind standing at `name`, into `to`: a function by its
 * signature, as its record's header or statement states it; a table, a domain or a composite type by its name.
 */
const moveOf = (o: RecordedObject, kind: MovableKind, name: ObjectName, to: string): SetSchema => {
	switch (kind) {
		case "table":
			return { kind: "setSchema", object: "TABLE", name, to }
		case "domain":
			return { kind: "setSchema", object: "DOMAIN", name, to }
		case "type":
			return { kind: "setSchema", object: "TYPE", name, to }
		case "function":
			return { kind: "setSchema", object: "FUNCTION", name, args: functionArgs(o), to }
	}
}

/**
 * The RENAME TO `to` of `o`, a recorded object of a movable kind standing at `name`, in the internals schema: a function
 * by its signature, its argument types where they stand when it runs, before any type is moved or renamed
 * (carriedInOrder), as its record states them; a table, a domain or a composite type by its name.
 */
const renameOf = (
	o: RecordedObject,
	kind: MovableKind,
	name: ObjectName,
	to: string
): RenameObject => {
	switch (kind) {
		case "table":
			return { kind: "rename", object: "TABLE", name, to }
		case "domain":
			return { kind: "rename", object: "DOMAIN", name, to }
		case "type":
			return { kind: "rename", object: "TYPE", name, to }
		case "function":
			return { kind: "rename", object: "FUNCTION", name, args: functionArgs(o), to }
	}
}

/** What carries one object, standing at `from`: its move into the internals schema where it stands elsewhere, then its
 * rename where its name is a former one, in that order, by its kind (MovableKind). */
interface Carried {
	readonly kind: MovableKind
	readonly from: ObjectName
	/** Its name in the internals schema once carried. */
	readonly to: ObjectName
	readonly move: ReadonlyArray<SetSchema>
	readonly rename: ReadonlyArray<RenameObject>
	/** Its NOT NULL constraints renamed with it, a table's whose name the carry changes (notNullRenames). */
	readonly notNulls: ReadonlyArray<RenameConstraint>
}

/**
 * The argument types of the function the record object `o` creates, read off its first statement: a CREATE FUNCTION's or
 * a recorded header's parameters (a function, a declared function, a constant, a head's stamp, every kind alike), none
 * for a literal pack's.
 */
const functionArgs = (o: RecordedObject): ReadonlyArray<TypeRef> => {
	const [s] = o.ddl
	if (s?.kind === "createFunction" || s?.kind === "createConstant") {
		return s.params.map((p) => p.type)
	}
	if (
		s?.kind === "recordedFunction" ||
		s?.kind === "recordedDeclaredFunction" ||
		s?.kind === "recordedConstant" ||
		s?.kind === "crossedConstant"
	) {
		return s.header.params.map((p) => p.type)
	}
	return s?.kind === "recordedPack"
		? []
		: defect(`the record's function ${o.ident} leads with no function's statement`)
}

/**
 * The relocation of `previous` into the internals schema `internals` the target `target` holds its internals in (see
 * the header): none for a record whose objects stand where the target places them.
 */
export const relocated = (
	original: InstallationState,
	target: SnapshotContent,
	internals: string,
	renames: InPlaceRenames
): Relocated => {
	const previous = typedStoredTables(original, target)
	const roles = renames.roles
	/** A schema's name once the crossing's renames in place ran (deploy/diff/renamed.ts InPlaceRenames). */
	const schemaAfter = (name: string): string =>
		renames.schemas.get(name) ?? renames.wholeViews.get(name) ?? name
	const nameAfter = (q: ObjectName): ObjectName => ({ ...q, schema: schemaAfter(q.schema) })
	const targetIdents = new Set(target.manifest.objects.map((o) => o.ident))
	const storedPairs = storedTablePairs(previous, target, internals, targetIdents)
	/** Each carried object's name before it is carried, by the namespaces a statement names it in, to its name after. */
	const moved: Record<"relation" | "type" | "function", Map<NameKey, ObjectName>> = {
		relation: new Map(),
		type: new Map(),
		function: new Map()
	}
	/** The schema-qualified names of the tables carried, by their names before, to their names after. */
	const movedTables = new Map<NameKey, ObjectName>()
	const carried: Array<Carried> = []
	/**
	 * The alias a whole view reads each carried table under that the relocation renames (sql/naming.ts wholeViewAlias, its
	 * name upper-cased), before to after: a whole view over the table, a stored derived relation's whole view over its
	 * stored table among them, keeps its OID and its definition, which PostgreSQL holds by the table's OID and its own
	 * alias, and the target's view reads the table under the alias its new name gives; the record names the alias as
	 * the target does, so the diff after the crossing reads the view unchanged and drafts no statement of it.
	 */
	const aliases = new Map<string, string>()
	/** Each carried table the relocation renames, by its name before to its name after. */
	const tableNames = new Map<string, string>()
	for (const o of previous.manifest.objects) {
		const g = parseIdent(o.ident)
		if (!("schema" in g) || "relation" in g || !isMovable(g.kind) || targetIdents.has(o.ident)) {
			continue
		}
		const kind = g.kind
		const stored = kind === "table" ? storedPairs.get(g.name) : undefined
		const name =
			stored ??
			[g.name, internalNameOfFormer(g.name)].find(
				(n) => n !== undefined && targetIdents.has(qualifiedIdent(kind, internals, n))
			)
		if (name === undefined) {
			continue
		}
		const from: ObjectName = { schema: g.schema, name: g.name }
		const to: ObjectName = { schema: internals, name }
		carried.push({
			kind,
			from,
			to,
			move: g.schema === internals ? [] : [moveOf(o, kind, from, internals)],
			rename: name === g.name ? [] : [renameOf(o, kind, { schema: internals, name: g.name }, name)],
			notNulls:
				kind === "table" && name !== g.name
					? notNullRenames(o, g.name, { schema: internals, name })
					: []
		})
		switch (kind) {
			case "table":
				if (name !== g.name) {
					aliases.set(wholeViewAlias(from), wholeViewAlias(to))
					tableNames.set(g.name, name)
				}
				movedTables.set(nameKey(from), to)
				moved.relation.set(nameKey(from), to)
				moved.type.set(nameKey(from), to)
				break
			case "function":
				moved.function.set(nameKey(from), to)
				break
			case "domain":
			case "type":
				moved.type.set(nameKey(from), to)
		}
	}
	if (carried.length === 0) {
		return { previous, carried: [], restated: [] }
	}
	for (const o of previous.manifest.objects) {
		const g = parseIdent(o.ident)
		if (g.kind === "index" && "schema" in g) {
			const v = installed(o)
			if (
				(v.kind === "index" || v.kind === "uniqueIndex") &&
				movedTables.has(nameKey(v.create.table))
			) {
				moved.relation.set(nameKey({ schema: g.schema, name: g.name }), {
					schema: internals,
					name: g.name
				})
			}
		}
		if (
			g.kind === "constraint" &&
			"relation" in g &&
			movedTables.has(nameKey({ schema: g.schema, name: g.relation }))
		) {
			moved.relation.set(nameKey({ schema: g.schema, name: g.name }), {
				schema: internals,
				name: g.name
			})
		}
	}
	const at = (space: NameSpace, q: ObjectName): ObjectName => {
		if (space === "operatorClass") {
			return q
		}
		const to = moved[space].get(nameKey(q))
		return to === undefined ? q : { ...q, schema: to.schema, name: to.name }
	}
	const hooks: AstHooks = {
		...identityHooks,
		objectName: (q, space) => at(space, q),
		typeRef: (t) => {
			const to = t.kind === "named" ? moved.type.get(nameKey(t)) : undefined
			return t.kind === "named" && to !== undefined
				? { ...t, schema: installedTypes(internals), name: to.name }
				: t
		},
		functionRef: (fn) => {
			const to = moved.function.get(nameKey(fn))
			return to === undefined ? fn : { ...fn, schema: internals, name: to.name }
		},
		fromSource: (source) => {
			const to = source.kind === "table" ? aliases.get(source.alias) : undefined
			return source.kind === "table" && to !== undefined ? { ...source, alias: to } : source
		},
		expr: (e) => {
			const to = e.kind === "column" && e.table !== undefined ? aliases.get(e.table) : undefined
			return e.kind === "column" && to !== undefined ? { ...e, table: to } : e
		}
	}
	/** An identity of the record as the database names its object once the relocation ran. */
	const ident = (id: string): string => {
		const g = parseIdent(id)
		if (!("schema" in g)) {
			return id
		}
		if ("relation" in g) {
			const table = movedTables.get(nameKey({ schema: g.schema, name: g.relation }))
			return table === undefined ? id : innerIdent(g.kind, internals, table.name, g.name)
		}
		const name: ObjectName = { schema: g.schema, name: g.name }
		const space: NameSpace =
			g.kind === "function"
				? "function"
				: g.kind === "domain" || g.kind === "type"
					? "type"
					: "relation"
		const to =
			g.kind === "rowSecurity" || g.kind === "replicaIdentity" || g.kind === "tableStorage"
				? movedTables.get(nameKey(name))
				: moved[space].get(nameKey(name))
		return to === undefined ? id : qualifiedIdent(g.kind, internals, to.name)
	}
	/** An identity of the record as the target names its object: carried as the relocation carries it, its schema as
	 * the crossing's renames in place rename it after, so an object of a renamed level's schema is found in the target. */
	const targetIdent = (id: string): string => {
		const after = ident(id)
		const g = parseIdent(after)
		if (!("schema" in g)) {
			return g.kind === "schema" ? namedIdent("schema", schemaAfter(g.name)) : after
		}
		return "relation" in g
			? innerIdent(g.kind, schemaAfter(g.schema), g.relation, g.name)
			: qualifiedIdent(g.kind, schemaAfter(g.schema), g.name)
	}
	const object = (o: RecordedObject): RecordedObject => ({
		...o,
		ident: ident(o.ident),
		ddl: transformRecorded(o.ddl, hooks),
		unnamed: o.unnamed.map(ident).toSorted()
	})
	const schemaIdent = namedIdent("schema", internals)
	const targetObjects = new Map(target.manifest.objects.map((o) => [o.ident, o] as const))
	/**
	 * Each function a Db's session calls before the snapshot guard admits it (admitting: the seal and the guard), moved,
	 * its body the target's where CREATE OR REPLACE can make it so (recorded.ts replacesInPlace), its OID, owner and grants kept: so
	 * from the crossing's commit a Db of the draft's target is refused typed, Migrating, never by a body naming what
	 * moved by a name it no longer has; its record its first statement the target's. Every other body the diff after
	 * replaces, as it replaces any body that changed, before anything a guard admits runs. And each moved PL/pgSQL constant (a row function) whose body names
	 * what moved as text, which PostgreSQL cannot follow:
	 * replaced in place by the target's, under the name and the OID every CHECK that calls it holds (sql/ast.ts
	 * ReplaceConstant), as a declared rename that moves a type it names replaces it (deploy/diff/declared.ts
	 * pairedConstants); its record the target's own, so the diff after finds it standing. And each transition trigger
	 * whose twin moved: PostgreSQL holds the twin's name as the trigger's argument, a text it follows no move of
	 * (sql/ast.ts TriggerTwin), so the relocation drops the trigger and creates the target's in its place, under the
	 * up-front lock its table is among (upFront), in the relocation's own transaction; its record the target's own too.
	 */
	const restated = new Map<
		string,
		{
			readonly object: RecordedObject
			readonly replace: SqlStatement
			readonly create: ReadonlyArray<SqlStatement>
			/** The relations the restatement locks, by the names they stand under before the crossing, which its up-front
			 * lock takes first (upFront): a table whose trigger it drops, a view it replaces. */
			readonly held: ReadonlyArray<ObjectName>
		}
	>()
	for (const o of previous.manifest.objects) {
		const after = ident(o.ident)
		const now = targetObjects.get(targetIdent(o.ident))
		if (after === o.ident || now === undefined) {
			continue
		}
		const create = now.ddl[0]
		if (create?.kind === "createConstant" && create.language === "plpgsql") {
			restated.set(o.ident, {
				object: { ...recordedObject(now), unnamed: o.unnamed.map(ident).toSorted() },
				replace: { kind: "replaceConstant", constant: create },
				create: [],
				held: []
			})
		}
		const carriedObject = object(o)
		const [was, ...rest] = carriedObject.ddl
		const [recorded] = recordedDdl(now)
		if (
			create?.kind === "createFunction" &&
			create.language === "plpgsql" &&
			admitting.has(create.name.name) &&
			was?.kind === "recordedFunction" &&
			recorded !== undefined &&
			replacesInPlace(was.header, functionHeader(create))
		) {
			restated.set(o.ident, {
				object: { ...carriedObject, ddl: [recorded, ...rest] },
				replace: create,
				create: [],
				held: []
			})
		}
	}
	for (const o of previous.manifest.objects) {
		const [create] = o.ddl
		const now = targetObjects.get(targetIdent(o.ident))
		if (
			create?.kind !== "createTransitionTrigger" ||
			create.twin.kind !== "twin" ||
			!moved.function.has(nameKey(create.twin.function)) ||
			now === undefined
		) {
			continue
		}
		restated.set(o.ident, {
			object: { ...recordedObject(now), unnamed: o.unnamed.map(ident).toSorted() },
			replace: {
				kind: "dropTrigger",
				name: create.name,
				table: nameAfter(at("relation", create.table)),
				ifExists: false
			},
			create: now.ddl,
			held: [create.table]
		})
	}
	/**
	 * Each view over a relation the relocation carries: PostgreSQL follows the relation by its OID, but keeps the view's
	 * body as it was written, the alias it read the relation under among it (sql/naming.ts wholeViewAlias, the
	 * relation's former name), which the target writes otherwise; so the crossing states the target's body again over it,
	 * CREATE OR REPLACE VIEW (sql/ast.ts ReplaceView), which keeps the view's OID, owner, grants, comments and every
	 * object depending on it, and drops nothing; and the text PostgreSQL holds of its body is the target's, as a fresh
	 * installation's is, so the drift check holds it strictly. Its record is the target's.
	 */
	for (const o of previous.manifest.objects) {
		const [create] = o.ddl
		const now = targetObjects.get(targetIdent(o.ident))
		const [body] = now?.ddl ?? []
		if (
			create?.kind !== "createView" ||
			now === undefined ||
			body?.kind !== "createView" ||
			!readsCarried(create, movedTables)
		) {
			continue
		}
		restated.set(o.ident, {
			object: { ...recordedObject(now), unnamed: o.unnamed.map(ident).toSorted() },
			replace: { ...body, kind: "replaceView" },
			create: [],
			held: [create.name]
		})
	}
	/**
	 * Each constraint trigger on a carried table whose name the target gives otherwise: the judge's marker's, named by the
	 * judge (physical/ddl/rules.ts addRules), whose former layout led its name `__` and this grizzle's does not. A
	 * trigger's name is its table's, which SET SCHEMA and RENAME TO carry, never its own, so the relocation drops the
	 * trigger by its former name on the table where it stands once carried and creates the target's in its place, in its
	 * own transaction under the up-front lock its table is among (upFront); the table, its rows and its OID stay, and
	 * its record is the target's, so the diff after finds it standing and drops nothing.
	 */
	const carriedTables = new Set([...movedTables.values()].map(nameKey))
	for (const o of previous.manifest.objects) {
		const now = targetObjects.get(targetIdent(o.ident))
		const was = object(o).ddl.find((s) => s.kind === "createConstraintTrigger")
		const target = now?.ddl.find((s) => s.kind === "createConstraintTrigger")
		if (
			now === undefined ||
			was?.kind !== "createConstraintTrigger" ||
			target?.kind !== "createConstraintTrigger" ||
			!carriedTables.has(nameKey(was.table)) ||
			was.name === target.name
		) {
			continue
		}
		restated.set(o.ident, {
			object: { ...recordedObject(now), unnamed: o.unnamed.map(ident).toSorted() },
			replace: { kind: "dropTrigger", name: was.name, table: was.table, ifExists: false },
			create: [target],
			held: []
		})
	}
	/**
	 * Each table the admitting functions read (admittingReads) that the record holds none of, created as the target
	 * creates it, empty, before their bodies are the target's: so the guard's first statement after the crossing's commit
	 * finds every relation it names, and reads the run as empty, as a record before the run reads its ledger.
	 */
	const reads = admittingReads(internals)
	const held = new Set(previous.manifest.objects.map((o) => ident(o.ident)))
	const founded = target.manifest.objects.flatMap((now) =>
		reads.has(now.ident) && !held.has(now.ident)
			? [{ object: recordedObject(now), create: now.ddl }]
			: []
	)
	const retriggered = [...restated.values()].flatMap((c) => c.held)
	const relocatedObjects = previous.manifest.objects.map(
		(o) => restated.get(o.ident)?.object ?? object(o)
	)
	const creates = !relocatedObjects.some((o) => o.ident === schemaIdent)
	/**
	 * USAGE on the internals schema the relocation creates, to exactly the roles the target grants USAGE on it that the
	 * record holds (`usageTo`), each beside its role's own privileges in the record (`usageOn`): the crossing's own grants,
	 * so every role the target lets reach the internals reaches them once the crossing's one transaction commits, and the
	 * record after it holds them, the next folder's diff granting and revoking from there. Never read off who held USAGE
	 * where a carried object stood: a role the target retires, or one that reached only some level's schema, would hold
	 * the whole internals schema from the crossing's commit until the next folder revoked it, and for good where that
	 * folder never ran. A role the crossing renames is matched and granted by its target name (`roles`), the grant running
	 * after the renames (`restated`); one the next folder creates is granted there, so the crossing grants a subset of the
	 * target's grants, never more.
	 * None where the internals schema stood already, its grants with it.
	 */
	const usageTo: ReadonlySet<string> = creates
		? internalsUsage(previous, target, internals, roles)
		: new Set()
	const usageOn = (o: RecordedObject): ReadonlyArray<Grant> => {
		const g = parseIdent(o.ident)
		return installed(o).kind === "privileges" && g.kind === "privileges" && usageTo.has(g.name)
			? [
					{
						kind: "grant",
						privileges: ["USAGE"],
						on: { kind: "SCHEMA", names: [internals] },
						to: [{ kind: "role", name: roles.get(g.name) ?? g.name }]
					}
				]
			: []
	}
	/** The record holds each grant under the role's record name, which the renames after rename with the rest of it
	 * (renamed.ts manifestUnderRoles); the statement names its target name, as it runs after them (`restated`). */
	const recordedUsage = (o: RecordedObject): ReadonlyArray<Grant> => {
		const g = parseIdent(o.ident)
		return g.kind === "privileges"
			? usageOn(o).map((u) => ({ ...u, to: [{ kind: "role", name: g.name }] }))
			: []
	}
	const objects = relocatedObjects.map((o) => ({ ...o, ddl: [...o.ddl, ...recordedUsage(o)] }))
	const grants = relocatedObjects.flatMap(usageOn)
	/** The internals schema, created first where the record holds none, so every move has a schema to move into. */
	const schema: ReadonlyArray<{ readonly object: RecordedObject; readonly create: SqlStatement }> =
		!creates
			? []
			: [
					{
						object: recordedObject(
							defined(
								target.manifest.objects.find((o) => o.ident === schemaIdent),
								`the target's internals schema ${internals}`
							)
						),
						create: { kind: "createSchema", name: internals }
					}
				]
	return {
		previous: {
			...previous,
			theory: { ...previous.theory, relations: carriedRelations(previous, target, tableNames) },
			manifest: {
				...previous.manifest,
				objects: [...schema.map((c) => c.object), ...objects, ...founded.map((c) => c.object)],
				roleDefaults: previous.manifest.roleDefaults.map((g) => ({
					...g,
					setup: transformStatements(g.setup, hooks)
				})),
				publicRevokes: transformStatements(previous.manifest.publicRevokes, hooks)
			}
		},
		carried: [
			...upFront(carried, retriggered),
			...schema.map((c) => c.create),
			...carriedInOrder(carried),
			...guarded(carried)
		],
		restated: [
			...founded.flatMap((c) => c.create),
			...[...restated.values()].flatMap((c) => [c.replace, ...c.create]),
			...grants
		]
	}
}

/**
 * The crossing's guard against an old colour (physical/ddl/session.ts oldColourGuard), right after the moves: over the
 * sealed sessions' table and through the refusal function where the internals schema holds them once carried, every
 * former layout holding both; the sealed sessions' rows moved with their table, which the up-front lock holds, so no
 * session is sealed between the guard and the commit.
 */
const guarded = (carried: ReadonlyArray<Carried>): ReadonlyArray<Select> => {
	const to = (kind: MovableKind, name: string): ObjectName | undefined =>
		carried.find((c) => c.kind === kind && c.to.name === name)?.to
	const sessions = to("table", sessionsTableName)
	const refuse = to("function", refusalFunctionName)
	return sessions === undefined || refuse === undefined
		? []
		: [
				oldColourGuard(sessions, {
					kind: "qualified",
					schema: refuse.schema,
					name: refuse.name,
					volatility: "VOLATILE"
				})
			]
}

/**
 * The roles the crossing grants USAGE on the internals schema `internals` it creates, by the names the record `previous`
 * holds them under: each role of the record whose name in the target, the one the crossing's renames give it
 * (`roles`, deploy/diff/renamed.ts InPlaceRenames `roles`; its own where none does), a GRANT of the target gives USAGE on
 * it, and so the same role, by its OID, which the rename keeps. PUBLIC is never among them: grizzle grants it no schema.
 */
const internalsUsage = (
	previous: InstallationState,
	target: SnapshotContent,
	internals: string,
	roles: ReadonlyMap<string, string>
): ReadonlySet<string> => {
	const held = new Set(
		previous.manifest.objects.flatMap((o) => {
			const g = parseIdent(o.ident)
			return g.kind === "role" ? [g.name] : []
		})
	)
	const granted = new Set(
		target.manifest.objects.flatMap((o) =>
			o.ddl.flatMap((s) =>
				s.kind === "grant" &&
				s.on.kind === "SCHEMA" &&
				s.privileges.includes("USAGE") &&
				s.on.names.includes(internals)
					? s.to.flatMap((t) => (t.kind === "role" ? [t.name] : []))
					: []
			)
		)
	)
	return new Set([...held].filter((role) => granted.has(roles.get(role) ?? role)))
}

/**
 * A stored derived relation's table whose type PostgreSQL gave it from its definition: one of `column`, the first of the
 * target's columns of a type CREATE TABLE AS never gives a column (typedStoredTables).
 */
const untypedColumn = (columns: ReadonlyArray<StoredTableColumn>): StoredTableColumn | undefined =>
	columns.find(
		(c) =>
			c.collation !== "default" ||
			c.type.kind !== "builtin" ||
			c.type.name === "numeric" ||
			c.type.name === "bit"
	)

/**
 * `previous` with each stored derived relation's table a format before typed stored columns recorded by its definition
 * alone (deploy/snapshot/recorded.ts CrossedStoredTable) recorded as the target records it, its typed columns
 * (StoredTableShape), where they are provably the columns CREATE TABLE AS made of its definition: each the type of a
 * builtin with no typmod, numeric(p, s) and bit(n) apart, under its default collation, which CREATE TABLE AS gives a
 * column of that type, a domain reduced to its base and a typmod or a collation dropped. So the table stands, with its
 * rows and every view over it, and the diff after the crossing reads it unchanged. A table one of whose target columns
 * is a type CREATE TABLE AS gives none (a domain, a typmod, a collation) is refused (CrossingRecreates `untyped`),
 * naming it: PostgreSQL changes no column's type under a view over it (ALTER TABLE ... ALTER COLUMN TYPE refuses "a
 * column used by a view or rule"), so the crossing could carry it only by dropping its views; it is carried once migrated
 * at a pin after e40af629, which created it of its typed columns. Each is matched to the target's by its table's name,
 * which no rename of a schema moves.
 */
const typedStoredTables = (
	previous: InstallationState,
	target: SnapshotContent
): InstallationState => {
	const crossed = previous.manifest.objects.filter((o) => o.ddl[0]?.kind === "crossedStoredTable")
	if (crossed.length === 0) {
		return previous
	}
	const targetStored = new Map(
		target.manifest.objects.flatMap((o) => {
			const [s] = o.ddl
			return s?.kind === "createStoredTable" ? [[s.name.name, o] as const] : []
		})
	)
	const typed = new Map(
		crossed.map((o) => {
			const [was, ...rest] = o.ddl
			if (was?.kind !== "crossedStoredTable") {
				return defect(`the record's stored table ${o.ident} leads with its crossed statement`)
			}
			const now = targetStored.get(was.name.name)
			const [create] = now?.ddl ?? []
			const name = `${was.name.schema}.${was.name.name}`
			if (
				now === undefined ||
				create?.kind !== "createStoredTable" ||
				untypedColumn(create.columns) !== undefined
			) {
				throw new Refusal(
					crossingRecreates(
						SourceLoc(`grizzle generate of installation ${previous.key}`, [name]),
						"table",
						name,
						"untyped"
					)
				)
			}
			const [shape] = recordedDdl(now)
			return [
				o.ident,
				{ ...o, ddl: [defined(shape, `the target's record of ${name}`), ...rest] }
			] as const
		})
	)
	return {
		...previous,
		manifest: {
			...previous.manifest,
			objects: previous.manifest.objects.map((o) => typed.get(o.ident) ?? o)
		}
	}
}

/**
 * Each stored derived relation's table, by the name the record `previous` installed it under to the name the target
 * gives it in the internals schema `internals`, paired by the relation both records hold it for (snapshot/types.ts
 * SnapshotRelation `derived`, keyed by the relation's declared name, its `ident` its table's installed name), never by
 * a name: a stored table's hashed name leads its digest with a stem the target may spell otherwise (`__stored_<d>`
 * then, `stored_<stem>_<d>` now), so no name the record holds says which of the target's tables is its own, and the
 * two records' pairing does. Each pair is checked against the target's own manifest, which holds the table, and the
 * digest both names end with (core/identity.ts identifierDigest), the identity's own, which a stem does not change: one
 * that disagrees is a record of another relation's table, a defect, never a table carried under another's name.
 */
const storedTablePairs = (
	previous: InstallationState,
	target: SnapshotContent,
	internals: string,
	targetIdents: ReadonlySet<string>
): ReadonlyMap<string, string> =>
	new Map(
		Object.entries(previous.theory.relations).flatMap(([name, r]) => {
			const now = target.theory.relations[name]
			if (r.kind !== "derived" || now?.kind !== "derived" || r.ident === now.ident) {
				return []
			}
			if (!targetIdents.has(qualifiedIdent("table", internals, now.ident))) {
				return defect(
					`the target's stored derived relation ${name}, its table ${now.ident} not its manifest's`
				)
			}
			const before = identifierDigest(r.ident)
			const after = identifierDigest(now.ident)
			return before.kind === "hashed" && after.kind === "hashed" && before.digest === after.digest
				? [[r.ident, now.ident] as const]
				: defect(
						`the stored derived relation ${name}, its table ${r.ident} before and ${now.ident} after of two digests`
					)
		})
	)

/**
 * The record's relations, each stored derived relation whose table the relocation renames (`renamed`, by the table's
 * name before to its name after) under the target's identity of it, its table's name after: a stored derived relation is
 * identified by its table's name (snapshot/types.ts SnapshotRelation `derived`), which the diff reads its meaning by
 * (diff.ts viewMeanings), so the relation the relocation carries is the one the target holds, never one whose table
 * is gone and another's built in its place, which would drop its table and every view over it.
 */
const carriedRelations = (
	previous: InstallationState,
	target: SnapshotContent,
	renamed: ReadonlyMap<string, string>
): InstallationState["theory"]["relations"] => {
	const byName = renamed
	return Object.fromEntries(
		Object.entries(previous.theory.relations).map(([name, r]) => {
			const to = r.kind === "derived" ? byName.get(r.ident) : undefined
			if (r.kind !== "derived" || to === undefined) {
				return [name, r] as const
			}
			const now = target.theory.relations[name]
			return now?.kind === "derived" && now.ident === to
				? ([name, { ...r, ident: now.ident }] as const)
				: defect(`the target's derived relation ${name}, stored in the carried table ${to}`)
		})
	)
}

/**
 * Every crossing's last statement, whatever else it holds, a relocation, renames in place or none (render/generate.ts
 * composes it after them, in the crossing's one transaction, after the ledger's ACCESS EXCLUSIVE and before its COMMIT):
 * the end of every other session of the installation's logins (sql/ast.ts TerminateLogins), over the ledger of the
 * internals schema `internals`, which sets `grizzle.terminated` for the crossing's receipt. So no crossing ends without
 * it, and no session an image opened before a crossing runs after it.
 */
export const crossingEnd = (internals: string): TerminateLogins => ({
	kind: "terminateLogins",
	ledger: { schema: internals, name: identifierOf(identity.ledger()) }
})

/** Whether the view `view` reads a relation the relocation carries (`moved`, by its name before). */
const readsCarried = (view: CreateView, moved: ReadonlyMap<NameKey, ObjectName>): boolean => {
	let reads = false
	transformStatements([view], {
		...identityHooks,
		objectName: (q) => {
			reads ||= moved.has(nameKey(q))
			return q
		}
	})
	return reads
}

/** PostgreSQL's NAMEDATALEN less its terminator: the most bytes a name holds (pg_config_manual.h). */
const nameBytes = 63

/** `text` cut to at most `bytes` bytes of UTF-8, never inside a character (mbutils.c pg_mbcliplen). */
const clipped = (text: string, bytes: number): string => {
	let out = ""
	for (const ch of text) {
		if (new TextEncoder().encode(out + ch).length > bytes) {
			break
		}
		out += ch
	}
	return out
}

/**
 * The name PostgreSQL 19 chooses for a constraint of `name1` and `name2` under `label` (indexcmds.c makeObjectName):
 * `<name1>_<name2>_<label>`, the longer of the two names cut a byte at a time until the whole fits a name's 63 bytes,
 * each cut at a character's boundary.
 */
const objectName = (name1: string, name2: string, label: string): string => {
	const length = (t: string): number => new TextEncoder().encode(t).length
	const available = nameBytes - (length(label) + 1) - 1
	let chars1 = length(name1)
	let chars2 = length(name2)
	while (chars1 + chars2 > available) {
		if (chars1 > chars2) {
			chars1--
		} else {
			chars2--
		}
	}
	return `${clipped(name1, chars1)}_${clipped(name2, chars2)}_${label}`
}

/**
 * The names PostgreSQL 19 gives the NOT NULL constraints of table `table`, its NOT NULL columns `columns` in the order
 * it makes them (pg_constraint.c ChooseConstraintName under `not_null`, tablecmds.c AddRelationNotNullConstraints):
 * each objectName(table, column, `not_null`), and where that name is taken already by one before it, the label numbered
 * from 1 (`not_null1`, …) until it is free.
 */
export const notNullNames = (
	table: string,
	columns: ReadonlyArray<string>
): ReadonlyArray<string> => {
	const taken = new Set<string>()
	return columns.map((column) => {
		let pass = 0
		let name = objectName(table, column, "not_null")
		while (taken.has(name)) {
			pass++
			name = objectName(table, column, `not_null${pass}`)
		}
		taken.add(name)
		return name
	})
}

/**
 * The NOT NULL columns of the table the record object `o` creates, in the order PostgreSQL makes their constraints: its
 * CREATE TABLE's columns but a partial projection's (sql/ast.ts ColumnDef), then each column a SET NOT NULL or a primary
 * key of its statements makes NOT NULL after, each once.
 */
const notNullColumns = (o: RecordedObject): ReadonlyArray<string> => {
	const out: Array<string> = []
	const add = (column: string): void => {
		if (!out.includes(column)) {
			out.push(column)
		}
	}
	for (const st of o.ddl) {
		if (st.kind === "createTable") {
			for (const c of st.columns) {
				if (c.generated.kind !== "partial") {
					add(c.name)
				}
			}
			for (const c of st.primaryKey.columns) {
				add(c.column)
			}
		}
		if (st.kind === "alterTable") {
			for (const a of st.actions) {
				if (a.kind === "setNotNull") {
					add(a.column)
				}
				if (a.kind === "addConstraint" && a.constraint.kind === "primaryKey") {
					for (const c of a.constraint.columns) {
						add(c.column)
					}
				}
			}
		}
	}
	return out
}

/**
 * The renames of the NOT NULL constraints of the table the record object `o` creates, named `former` before the carry
 * and standing at `to` after it: PostgreSQL named each after the table as it was (notNullNames), and a fresh
 * installation names it after the table as the target names it; a carry renames the table, never its constraints, so
 * it renames each whose name the two differ in, ALTER TABLE ... RENAME CONSTRAINT, after the table's own rename, so the
 * catalog the crossing leaves is a fresh installation's to the constraint's name.
 */
const notNullRenames = (
	o: RecordedObject,
	former: string,
	to: ObjectName
): ReadonlyArray<RenameConstraint> => {
	const columns = notNullColumns(o)
	const before = notNullNames(former, columns)
	const after = notNullNames(to.name, columns)
	return before.flatMap((from, i) => {
		const now = defined(after[i], "a NOT NULL constraint's name after the carry")
		return from === now ? [] : [{ kind: "renameConstraint", table: to, from, to: now }]
	})
}

/** The functions a Db's session calls before the snapshot guard admits it: the seal of its session, then the guard. */
const admitting: ReadonlySet<string> = new Set([
	identifierOf(identity.sessionSeal()),
	identifierOf(identity.snapshotGuard())
])

/** The tables the admitting functions read beside what a former layout's record holds: the ledger's run, which the
 * guard reads where the head does not admit a Db (physical/ddl/ledger.ts snapshotGuardDdl). */
const admittingReads = (internals: string): ReadonlySet<string> =>
	new Set([qualifiedIdent("table", internals, identifierOf(identity.ledgerRun()))])

/** A schema object of the target as the record holds it: its statement recorded, created after nothing. */
const recordedObject = (o: SnapshotContent["manifest"]["objects"][number]): RecordedObject => ({
	kind: o.kind,
	ident: o.ident,
	ddl: recordedDdl(o),
	unnamed: []
})

/**
 * The relocation's first statement: every table it carries, and every table whose transition trigger it creates again
 * over a carried twin, locked ACCESS EXCLUSIVE at once, by the names they stand under before it, in name order, NOWAIT.
 * The folder never waits while it holds a lock, so it forms no cycle with a writer holding one of them and reaching for
 * another: where any is held, the statement is refused (55P03) holding nothing, and the apply runner rolls the file back
 * and tries again until its lock wait ends (adapter/migrate/apply.ts). None where no table is carried.
 */
const upFront = (
	carried: ReadonlyArray<Carried>,
	retriggered: ReadonlyArray<ObjectName>
): ReadonlyArray<SqlStatement> => {
	const tables = carried.flatMap((c) => (c.kind === "table" ? [c.from] : []))
	const named = new Map([...tables, ...retriggered].map((t) => [nameKey(t), t] as const))
	const locked = [...named.values()].toSorted((a, b) => compareStrings(nameKey(a), nameKey(b)))
	return isNonEmpty(locked)
		? [{ kind: "lockTable", tables: locked, mode: "ACCESS EXCLUSIVE", wait: "nowait" }]
		: []
}

/**
 * The carrying statements in the order PostgreSQL resolves each by the names standing before it: every function first,
 * each moved and then renamed by the signature it names its argument types by where they still stand, then the tables,
 * then the types and domains, whose moves and renames each function's and table's dependence follows by OID.
 */
const carriedInOrder = (
	carried: ReadonlyArray<Carried>
): ReadonlyArray<SetSchema | RenameObject | RenameConstraint> =>
	[["function"], ["table"], ["type", "domain"]].flatMap((kinds) =>
		carried.flatMap((c) => (kinds.includes(c.kind) ? [...c.move, ...c.rename, ...c.notNulls] : []))
	)
