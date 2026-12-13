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
 * creates the internals schema, it grants USAGE on it to each grantee that held USAGE where a carried object stood, so
 * the crossing reaches no state where a role reached an object before it and cannot after it.
 *
 * The relocation is a folder of its own, the crossing (render/generate.ts), every statement of it transactional, and the
 * rest of the draft's diff the next folder's, from the record it leaves. Right after the moves, every carried table still
 * held ACCESS EXCLUSIVE by its up-front lock, it runs the guard against an old colour (guarded, physical/ddl/session.ts
 * oldColourGuard), so no session an image of a former layout sealed runs into the crossing's commit.
 *
 * An object is carried where the record holds it under a name the target holds nothing of its kind under, and the
 * target holds one of its kind in the internals schema under the same name or the one its former name leads
 * (internalNameOfFormer): a table (its indexes, constraints, triggers, row security and storage with it, as PostgreSQL
 * moves them, each keeping its name, since a name bound to a table keeps its lead), a domain, a composite type or a
 * function. A record whose every such object stands where and as the target names it carries nothing.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { identifierOf, identity, internalNameOfFormer } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { compareStrings } from "#compiler/core/order.ts"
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
	type SqlStatement
} from "#compiler/sql/ast.ts"
import {
	type AstHooks,
	identityHooks,
	type NameSpace,
	transformStatements
} from "#compiler/sql/transform.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { refusalFunctionName } from "#compiler/write/refusal.ts"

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
	/** Each carried object's name before it is carried, by the namespaces a statement names it in, to its name after. */
	const moved: Record<"relation" | "type" | "function", Map<NameKey, ObjectName>> = {
		relation: new Map(),
		type: new Map(),
		function: new Map()
	}
	/** The schema-qualified names of the tables carried, by their names before, to their names after. */
	const movedTables = new Map<NameKey, ObjectName>()
	const carried: Array<Carried> = []
	for (const o of previous.manifest.objects) {
		const g = parseIdent(o.ident)
		if (!("schema" in g) || "relation" in g || !isMovable(g.kind) || targetIdents.has(o.ident)) {
			continue
		}
		const kind = g.kind
		const name = [g.name, internalNameOfFormer(g.name)].find(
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
			rename: name === g.name ? [] : [renameOf(o, kind, { schema: internals, name: g.name }, name)]
		})
		switch (kind) {
			case "table":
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
	const retriggered = [...restated.values()].flatMap((c) =>
		c.replace.kind === "dropTrigger" ? [c.replace.table] : []
	)
	const relocatedObjects = previous.manifest.objects.map(
		(o) => restated.get(o.ident)?.object ?? object(o)
	)
	const creates = !relocatedObjects.some((o) => o.ident === schemaIdent)
	/**
	 * USAGE on the internals schema the relocation creates, for each grantee a GRANT of the record gives USAGE on a schema
	 * a carried object moved from, beside that GRANT in its object (`usageOn`): the crossing's own grants, so every role
	 * that reached a carried object where it stood reaches it where it stands once the crossing's one transaction commits,
	 * and the record after it holds them, the next folder's diff granting and revoking from there. None where the
	 * internals schema stood already, its grants with it.
	 */
	const fromSchemas = new Set(carried.flatMap((c) => (c.move.length > 0 ? [c.from.schema] : [])))
	const usageOn = (g: RecordedObject["ddl"][number]): ReadonlyArray<Grant> =>
		creates &&
		g.kind === "grant" &&
		g.on.kind === "SCHEMA" &&
		g.privileges.includes("USAGE") &&
		g.on.names.some((n) => fromSchemas.has(n))
			? [
					{
						kind: "grant",
						privileges: ["USAGE"],
						on: { kind: "SCHEMA", names: [internals] },
						to: g.to
					}
				]
			: []
	const objects = relocatedObjects.map((o) =>
		installed(o).kind === "privileges" ? { ...o, ddl: o.ddl.flatMap((g) => [g, ...usageOn(g)]) } : o
	)
	const grants = relocatedObjects.flatMap((o) =>
		installed(o).kind === "privileges" ? o.ddl.flatMap((g) => usageOn(g)) : []
	)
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
		statements: [
			...upFront(carried, retriggered),
			...schema.map((c) => c.create),
			...carriedInOrder(carried),
			...guarded(carried),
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
const carriedInOrder = (carried: ReadonlyArray<Carried>): ReadonlyArray<SetSchema | RenameObject> =>
	[["function"], ["table"], ["type", "domain"]].flatMap((kinds) =>
		carried.flatMap((c) => (kinds.includes(c.kind) ? [...c.move, ...c.rename] : []))
	)
