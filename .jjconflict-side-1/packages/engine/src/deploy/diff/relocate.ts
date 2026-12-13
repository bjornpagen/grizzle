/**
 * The relocation of what the record a draft starts from holds in another schema than the target places it in: an object
 * grizzle made that PostgreSQL does not bind to a declared table, which this grizzle lays in the installation's
 * internals schema, `__grizzle_<root>` (core/identity.ts identity.internals), and a record crossed from before it holds in
 * its root's or its levels' schemas (core/crossing.ts). The draft moves it, never drops and creates it: the first
 * statements of its folder are the CREATE SCHEMA of the internals schema where the record holds none, and one ALTER ...
 * SET SCHEMA of each such object, so each keeps its name and its OID, and every view, CHECK, column type, default,
 * policy, trigger, foreign key and index PostgreSQL holds over it by OID follows it, no row moving; and the draft reads
 * the record as the database stands after them, every name of a moved object in it renamed to its new schema, so the
 * diff after it drafts what is otherwise the target's: a PL/pgSQL body that names a moved object as text, which
 * PostgreSQL cannot follow, is the target's again (CREATE OR REPLACE), as any body that changed is.
 *
 * An object moves where the record holds it in a schema that is not the internals schema, the target holds no object
 * of its kind there by its name, and the target holds one of its kind by its name in the internals schema: a table (its
 * indexes, constraints, triggers, row security and storage with it, as PostgreSQL moves them), a domain, a composite
 * type or a function. A record whose every such object stands where the target places it relocates nothing.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { installed } from "#compiler/deploy/snapshot/objects.ts"
import {
	type RecordedObject,
	recordedDdl,
	transformRecorded
} from "#compiler/deploy/snapshot/recorded.ts"
import type { InstallationState, SnapshotContent } from "#compiler/deploy/snapshot/types.ts"
import {
	innerIdent,
	namedIdent,
	parseIdent,
	type QualifiedKind,
	qualifiedIdent
} from "#compiler/physical/obligations/graph.ts"
import {
	type NameKey,
	nameKey,
	type ObjectName,
	type SetSchema,
	type SqlStatement
} from "#compiler/sql/ast.ts"
import {
	type AstHooks,
	identityHooks,
	type NameSpace,
	transformStatements
} from "#compiler/sql/transform.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"

/** The previous installation as the database stands once the relocation ran, and the relocation's statements. */
export interface Relocated {
	readonly previous: InstallationState
	readonly statements: ReadonlyArray<SqlStatement>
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
	previous: InstallationState,
	target: SnapshotContent,
	internals: string
): Relocated => {
	const targetIdents = new Set(target.manifest.objects.map((o) => o.ident))
	/** Each moved object's name before the move, by the namespaces a statement names it in, to its name after. */
	const moved: Record<"relation" | "type" | "function", Map<NameKey, ObjectName>> = {
		relation: new Map(),
		type: new Map(),
		function: new Map()
	}
	/** The schema-qualified names of the tables that move, by their names before. */
	const movedTables = new Set<NameKey>()
	const moves: Array<SetSchema> = []
	for (const o of previous.manifest.objects) {
		const g = parseIdent(o.ident)
		if (
			!("schema" in g) ||
			"relation" in g ||
			!isMovable(g.kind) ||
			g.schema === internals ||
			targetIdents.has(o.ident) ||
			!targetIdents.has(qualifiedIdent(g.kind, internals, g.name))
		) {
			continue
		}
		const from: ObjectName = { schema: g.schema, name: g.name }
		const to: ObjectName = { schema: internals, name: g.name }
		moves.push(moveOf(o, g.kind, from, internals))
		switch (g.kind) {
			case "table":
				movedTables.add(nameKey(from))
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
	if (moves.length === 0) {
		return { previous, statements: [] }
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
		return to === undefined ? q : { ...q, schema: to.schema }
	}
	const hooks: AstHooks = {
		...identityHooks,
		objectName: (q, space) => at(space, q),
		typeRef: (t) =>
			t.kind === "named" && moved.type.has(nameKey(t))
				? { ...t, schema: installedTypes(internals) }
				: t,
		functionRef: (fn) => (moved.function.has(nameKey(fn)) ? { ...fn, schema: internals } : fn)
	}
	/** An identity of the record as the database names its object once the relocation ran. */
	const ident = (id: string): string => {
		const g = parseIdent(id)
		if (!("schema" in g)) {
			return id
		}
		if ("relation" in g) {
			return movedTables.has(nameKey({ schema: g.schema, name: g.relation }))
				? innerIdent(g.kind, internals, g.relation, g.name)
				: id
		}
		const name: ObjectName = { schema: g.schema, name: g.name }
		const space: NameSpace =
			g.kind === "function"
				? "function"
				: g.kind === "domain" || g.kind === "type"
					? "type"
					: "relation"
		const tableHeld =
			(g.kind === "rowSecurity" || g.kind === "replicaIdentity" || g.kind === "tableStorage") &&
			movedTables.has(nameKey(name))
		return tableHeld || moved[space].has(nameKey(name))
			? qualifiedIdent(g.kind, internals, g.name)
			: id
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
	 * Each moved PL/pgSQL constant (a row function) whose body names what moved as text, which PostgreSQL cannot follow:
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
		}
	>()
	for (const o of previous.manifest.objects) {
		const after = ident(o.ident)
		const now = targetObjects.get(after)
		if (after === o.ident || now === undefined) {
			continue
		}
		const create = now.ddl[0]
		if (create?.kind === "createConstant" && create.language === "plpgsql") {
			restated.set(o.ident, {
				object: { ...recordedObject(now), unnamed: o.unnamed.map(ident).toSorted() },
				replace: { kind: "replaceConstant", constant: create },
				create: []
			})
		}
	}
	for (const o of previous.manifest.objects) {
		const [create] = o.ddl
		const now = targetObjects.get(ident(o.ident))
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
			replace: { kind: "dropTrigger", name: create.name, table: create.table, ifExists: false },
			create: now.ddl
		})
	}
	const retriggered = [...restated.values()].flatMap((c) =>
		c.replace.kind === "dropTrigger" ? [c.replace.table] : []
	)
	const objects = previous.manifest.objects.map((o) => restated.get(o.ident)?.object ?? object(o))
	/** The internals schema, created first where the record holds none, so every move has a schema to move into. */
	const schema: ReadonlyArray<{ readonly object: RecordedObject; readonly create: SqlStatement }> =
		objects.some((o) => o.ident === schemaIdent)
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
			manifest: {
				...previous.manifest,
				objects: [...schema.map((c) => c.object), ...objects],
				roleDefaults: previous.manifest.roleDefaults.map((g) => ({
					...g,
					setup: transformStatements(g.setup, hooks)
				})),
				publicRevokes: transformStatements(previous.manifest.publicRevokes, hooks)
			}
		},
		statements: [
			...upFront(moves, retriggered),
			...schema.map((c) => c.create),
			...movesInOrder(moves),
			...[...restated.values()].flatMap((c) => [c.replace, ...c.create])
		]
	}
}

/** A schema object of the target as the record holds it: its statement recorded, created after nothing. */
const recordedObject = (o: SnapshotContent["manifest"]["objects"][number]): RecordedObject => ({
	kind: o.kind,
	ident: o.ident,
	ddl: recordedDdl(o),
	unnamed: []
})

/**
 * The relocation's first statement: every table it moves, and every table whose transition trigger it creates again
 * over a moved twin, locked ACCESS EXCLUSIVE at once, in name order, NOWAIT. The
 * folder never waits while it holds a lock, so it forms no cycle with a writer holding one of them and reaching for
 * another: where any is held, the statement is refused (55P03) holding nothing, and the apply runner rolls the file back
 * and tries again until its lock wait ends (adapter/migrate/apply.ts). None where no table moves.
 */
const upFront = (
	moves: ReadonlyArray<SetSchema>,
	retriggered: ReadonlyArray<ObjectName>
): ReadonlyArray<SqlStatement> => {
	const named = new Map(
		[...moves.flatMap((m) => (m.object === "TABLE" ? [m.name] : [])), ...retriggered].map(
			(t) => [nameKey(t), t] as const
		)
	)
	const tables = [...named.values()].toSorted((a, b) => compareStrings(nameKey(a), nameKey(b)))
	return isNonEmpty(tables)
		? [{ kind: "lockTable", tables, mode: "ACCESS EXCLUSIVE", wait: "nowait" }]
		: []
}

/**
 * The moves in the order PostgreSQL resolves each by the names standing before it: every function first, by the
 * signature it names its argument types by where they still stand, then the tables, then the types and domains, whose
 * moves each function's and table's dependence follows by OID.
 */
const movesInOrder = (moves: ReadonlyArray<SetSchema>): ReadonlyArray<SetSchema> => [
	...moves.filter((m) => m.object === "FUNCTION"),
	...moves.filter((m) => m.object === "TABLE"),
	...moves.filter((m) => m.object === "TYPE" || m.object === "DOMAIN")
]
