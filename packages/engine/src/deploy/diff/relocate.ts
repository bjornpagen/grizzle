/**
 * The relocation of what the record a draft starts from holds under another name than the target gives it: each object
 * the record holds paired with the target's object of its identity (`pairsOf`), standing in another schema, under
 * another name, or both. The draft moves and renames it, never drops and creates it, as the first statements of its
 * folder: one LOCK TABLE ... IN ACCESS EXCLUSIVE MODE NOWAIT of every table it moves or renames anything on, in name
 * order, so the folder holds none of them while it waits on another (the runner retries the folder on 55P03); the
 * CREATE SCHEMA of the internals schema where the record holds none; then, in an order that names each
 * object as it stands when its statement runs, each renamed schema and role, each moved or renamed type, domain, table,
 * view and function (ALTER ... SET SCHEMA, then ALTER ... RENAME TO), each renamed index, and each renamed constraint,
 * trigger, policy and column on its table under the table's new name. Each keeps its OID, so every view, CHECK, column
 * type, default, policy, trigger, foreign key and index PostgreSQL holds over it by OID follows it, and no row moves.
 * The draft then reads the record as the database stands after them: every object under the name the target gives it,
 * in its identity and every definition that names it as PostgreSQL carries the rename, so the diff after it drafts what
 * is otherwise the target's. A PL/pgSQL body names its objects as text, which PostgreSQL cannot follow, and its record
 * holds its source's digest alone, so the diff replaces every body (CREATE OR REPLACE), as any body that changed is.
 *
 * Each name an object moves into is free when its statement runs: an identity's name in the target is one the
 * installation's name ledger never gave another identity, and every name the record holds is a live or retired name of
 * that ledger, so no object stands under it; an object moved into a name the record holds is an internal compiler
 * error (`vacant`). A record whose every object stands under its target's name relocates nothing: the record of this
 * grizzle's format, whose every identity holds its live name, whose relocation is `unrelocated`.
 *
 * No sequence moves with a table, since grizzle makes none: the DDL IR states no identity column, serial or CREATE
 * SEQUENCE (sql/ast.ts ColumnGeneration), so a table's rename leaves no object named after it behind.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { compareStrings } from "#compiler/core/order.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { manifestUnderRoles, withColumns } from "#compiler/deploy/diff/declared.ts"
import { installed } from "#compiler/deploy/snapshot/objects.ts"
import {
	type RecordedObject,
	type RecordedStatement,
	recordedDdl,
	renamedUnnamed,
	transformRecorded
} from "#compiler/deploy/snapshot/recorded.ts"
import type { InstallationState, SnapshotContent } from "#compiler/deploy/snapshot/types.ts"
import {
	type GraphIdent,
	innerIdent,
	namedIdent,
	parseIdent,
	type QualifiedKind,
	qualifiedIdent
} from "#compiler/physical/obligations/graph.ts"
import { type NameKey, nameKey, type ObjectName, type SqlStatement } from "#compiler/sql/ast.ts"
import { functionNameOf } from "#compiler/sql/build.ts"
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

/** A recorded object and where the target places the object of its identity, its graph identity before and after. */
interface Pair {
	readonly object: RecordedObject
	readonly was: GraphIdent
	readonly now: GraphIdent
}

/** A graph identity of a schema object: a qualified one's. */
interface Qualified {
	readonly kind: QualifiedKind
	readonly schema: string
	readonly name: string
}

/** A graph identity of an object within a relation: its column, constraint, trigger or policy. */
type Inner = Extract<GraphIdent, { readonly relation: string }>

/** The kinds of a cluster's or a database's object a relocation renames, each by its bare name. */
type NamedKind = "schema" | "role" | "publication"

/** The namespaces a statement names a moved schema object in. */
type MovedSpace = Exclude<NameSpace, "operatorClass">

/**
 * Each object of a record a draft relocates, by its graph identity, to the target's object of its identity, by its
 * graph identity, where the two differ: the pairing of a crossed record's objects (core/crossing.ts pairedByOldNames),
 * the one draft whose record holds objects under other names than its ledger's. Every other draft's is `unrelocated`.
 */
export type Relocation = ReadonlyMap<string, string>

/** The relocation of a record whose every object stands under its target's name: none. */
export const unrelocated: Relocation = new Map()

/** Each pair of `relocation` with the recorded object it moves: a pair of an object the record does not hold is a
 * defect of the pairing. */
const pairsOf = (previous: InstallationState, relocation: Relocation): ReadonlyArray<Pair> => {
	const byIdent = new Map(previous.manifest.objects.map((o) => [o.ident, o] as const))
	return [...relocation].map(([was, now]) => ({
		object: defined(byIdent.get(was), `the record's object ${was} a relocation moves`),
		was: parseIdent(was),
		now: parseIdent(now)
	}))
}

/** The argument types of the function object `o` creates, read from its record (snapshot/objects.ts installed). */
const functionArgs = (o: RecordedObject): ReadonlyArray<TypeRef> => {
	const v = installed(o)
	switch (v.kind) {
		case "refusalFunction":
		case "borrowFunction":
		case "clockMoved":
		case "snapshotGuard":
		case "sessionFunction":
		case "ruleJudge":
		case "lawFunction":
		case "immutableGuard":
		case "worldFunction":
		case "clockNow":
		case "lockProtocol":
		case "declaredFunction":
		case "constant":
			return functionNameOf(v.create).args
		default:
			return defect(
				`the record's function ${o.ident} is of a kind that creates no function: ${v.kind}`
			)
	}
}

/** Whether the recorded trigger `o` is a constraint trigger, whose pg_constraint row a RENAME CONSTRAINT names. */
const isConstraintTrigger = (o: RecordedObject): boolean =>
	o.ddl.some((s) => s.kind === "createConstraintTrigger")

/** The namespaces a statement names a moved schema object of each kind in (sql/transform.ts NameSpace). */
const spacesOf = (kind: Qualified["kind"]): ReadonlyArray<MovedSpace> => {
	switch (kind) {
		case "table":
		case "view":
			return ["relation", "type"]
		case "index":
			return ["relation"]
		case "domain":
		case "type":
			return ["type"]
		case "function":
			return ["function"]
		case "statistics":
		case "rowSecurity":
		case "replicaIdentity":
		case "tableStorage":
			return []
	}
}

/** The kinds a pair's graph identity moves by a statement of its own, in the order the relocation runs them: each
 * names the objects of the kinds before it as they stand after their moves. */
const moveOrder = ["type", "domain", "table", "view", "function", "index"] as const

/** The relocation's catalog statement word of each moved schema object's kind. */
const objectWord = {
	type: "TYPE",
	domain: "DOMAIN",
	table: "TABLE",
	view: "VIEW"
} as const

/**
 * The name a graph identity holds in the catalog PostgreSQL keeps it unique in: a table's, a view's, an index's, a
 * composite type's and a domain's in its schema's pg_class and pg_type at once, a function's in its schema's pg_proc,
 * an object within a table in its table's catalog of its kind, a schema, a role and a publication in their own; none
 * for what names no catalog object of its own (a table's row security, storage or replica identity, a membership, a
 * privilege, a statistics object no installation creates, an extension).
 */
const heldName = (g: GraphIdent): string | undefined => {
	switch (g.kind) {
		case "table":
		case "view":
		case "index":
		case "type":
		case "domain":
			return `relation ${g.schema}.${g.name}`
		case "function":
			return `function ${g.schema}.${g.name}`
		case "column":
		case "constraint":
		case "trigger":
		case "policy":
			return `${g.kind} ${g.schema}.${g.relation}.${g.name}`
		case "schema":
		case "role":
		case "publication":
			return `${g.kind} ${g.name}`
		case "statistics":
		case "rowSecurity":
		case "replicaIdentity":
		case "tableStorage":
		case "membership":
		case "privileges":
		case "extension":
		case "other":
			return undefined
	}
}

/**
 * The internal compiler error of a pair moving its object into a name the record holds (see the header): the name
 * ledger allocates no name the record holds, live or retired, so each object moves into a vacant name and no order of
 * the moves meets another object.
 */
const vacant = (previous: InstallationState, pairs: ReadonlyArray<Pair>): void => {
	const held = new Set(previous.manifest.objects.flatMap((o) => heldName(parseIdent(o.ident)) ?? []))
	for (const p of pairs) {
		const to = heldName(p.now)
		if (to !== undefined && to !== heldName(p.was) && held.has(to)) {
			defect(
				`the relocation moves ${p.object.ident} to ${identOf(p.now)}, a name the record holds: the name ledger allocates none`
			)
		}
	}
}

/**
 * The relocation of `previous` by `relocation` to the names the target `target` gives the objects it holds, the
 * internals schema `internals` among them (see the header): none for a record whose every object stands under its
 * target's name.
 */
export const relocated = (
	previous: InstallationState,
	target: SnapshotContent,
	relocation: Relocation,
	internals: string
): Relocated => {
	const pairs = pairsOf(previous, relocation)
	if (pairs.length === 0) {
		return { previous, statements: [] }
	}
	/** Each renamed schema, role and publication, by its name before. */
	const named: Record<NamedKind, Map<string, string>> = {
		schema: new Map(),
		role: new Map(),
		publication: new Map()
	}
	/** Each moved schema object by its name before, in each namespace a statement names it in. */
	const moved: Record<MovedSpace, Map<NameKey, ObjectName>> = {
		relation: new Map(),
		type: new Map(),
		function: new Map()
	}
	/** Each moved table, by its name before, to its name after. */
	const tables = new Map<NameKey, ObjectName>()
	/** Each renamed object within a table, by the table's name before, by its kind, its name before to its name after. */
	const inner = new Map<NameKey, Record<Inner["kind"], Map<string, string>>>()
	const innerOf = (table: ObjectName) =>
		inner.getOrInsertComputed(nameKey(table), () => ({
			column: new Map(),
			constraint: new Map(),
			trigger: new Map(),
			policy: new Map()
		}))
	const qualified: Array<Pair & { readonly was: Qualified; readonly now: Qualified }> = []
	const within: Array<Pair & { readonly was: Inner; readonly now: Inner }> = []
	for (const p of pairs) {
		const { was, now } = p
		if (was.kind !== now.kind || was.kind === "other" || now.kind === "other") {
			defect(
				`the record's ${p.object.ident} is paired with the target's ${identOf(now)}, of another kind`
			)
		}
		if ("relation" in was) {
			if (!("relation" in now)) {
				return defect(
					`the record's ${p.object.ident} is paired with ${identOf(now)}, within no relation`
				)
			}
			within.push({ ...p, was, now })
			innerOf({ schema: was.schema, name: was.relation })[was.kind].set(was.name, now.name)
		} else if ("schema" in was) {
			if ("relation" in now || !("schema" in now)) {
				return defect(
					`the record's ${p.object.ident} is paired with ${identOf(now)}, no schema object`
				)
			}
			qualified.push({ ...p, was, now })
			const from = { schema: was.schema, name: was.name }
			const to = { schema: now.schema, name: now.name }
			for (const space of spacesOf(was.kind)) {
				moved[space].set(nameKey(from), to)
			}
			if (was.kind === "table" || was.kind === "view") {
				tables.set(nameKey(from), to)
			}
		} else if (
			(was.kind === "schema" || was.kind === "role" || was.kind === "publication") &&
			was.kind === now.kind &&
			"name" in now
		) {
			named[was.kind].set(was.name, now.name)
		} else {
			defect(
				`the record's ${p.object.ident} is paired with ${identOf(now)}, which relocation does not move`
			)
		}
	}
	/** A schema object's name once every renamed schema ran, before any object of it moved. */
	const inSchema = (q: ObjectName): ObjectName => {
		const schema = named.schema.get(q.schema)
		return schema === undefined ? q : { ...q, schema }
	}
	/** A schema object's name once the whole relocation ran. */
	const at = (space: NameSpace, q: ObjectName): ObjectName =>
		space === "operatorClass" ? q : (moved[space].get(nameKey(q)) ?? inSchema(q))
	const hooks: AstHooks = {
		...identityHooks,
		objectName: (q, space) => at(space, q),
		constraintName: (table, name) => inner.get(nameKey(table))?.constraint.get(name) ?? name,
		typeRef: (t) => {
			if (t.kind !== "named") {
				return t
			}
			const to = at("type", t)
			return to === t ? t : { ...t, schema: installedTypes(to.schema), name: to.name }
		},
		functionRef: (fn) => {
			const to = at("function", fn)
			return to === fn ? fn : { ...fn, schema: to.schema, name: to.name }
		}
	}
	vacant(previous, pairs)
	const statements: Array<SqlStatement> = []
	/** Every table the relocation moves or renames anything on, under its name before, in name order: locked first,
	 * all at once and without waiting (NOWAIT), so the folder holds none of them while it waits for another. */
	const locked = [
		...new Map(
			[
				...qualified.flatMap((q) =>
					q.was.kind === "table" ? [{ schema: q.was.schema, name: q.was.name }] : []
				),
				...within.map((w) => ({ schema: w.was.schema, name: w.was.relation }))
			].map((t) => [nameKey(t), t] as const)
		)
	]
		.toSorted(([a], [b]) => compareStrings(a, b))
		.map(([, t]) => t)
	if (isNonEmpty(locked)) {
		statements.push({ kind: "lockTable", tables: locked, mode: "ACCESS EXCLUSIVE", wait: "nowait" })
	}
	const schemaIdent = namedIdent("schema", internals)
	if (!previous.manifest.objects.some((o) => o.ident === schemaIdent)) {
		statements.push({ kind: "createSchema", name: internals })
	}
	for (const [from, to] of named.schema) {
		statements.push({ kind: "rename", object: "SCHEMA", name: from, to })
	}
	for (const [from, to] of named.role) {
		statements.push({ kind: "rename", object: "ROLE", name: from, to })
	}
	for (const [from, to] of named.publication) {
		statements.push({ kind: "rename", object: "PUBLICATION", name: from, to })
	}
	/** Each moved object's name as the statements so far leave it, by its kind's namespaces. */
	const done: Record<MovedSpace, Map<NameKey, ObjectName>> = {
		relation: new Map(),
		type: new Map(),
		function: new Map()
	}
	const typeNow = (t: TypeRef): TypeRef => {
		if (t.kind !== "named") {
			return t
		}
		const to = done.type.get(nameKey(t)) ?? inSchema(t)
		return to.schema === t.schema && to.name === t.name
			? t
			: { ...t, schema: installedTypes(to.schema), name: to.name }
	}
	for (const kind of moveOrder) {
		for (const { object, was, now } of qualified.filter((q) => q.was.kind === kind)) {
			const from = inSchema({ schema: was.schema, name: was.name })
			const to = { schema: now.schema, name: now.name }
			switch (kind) {
				case "index":
					if (from.name !== to.name) {
						statements.push({
							kind: "rename",
							object: "INDEX",
							name: { schema: to.schema, name: from.name },
							to: to.name
						})
					}
					break
				case "function": {
					const args = functionArgs(object).map(typeNow)
					if (from.schema !== to.schema) {
						statements.push({
							kind: "setSchema",
							object: "FUNCTION",
							name: from,
							args,
							to: to.schema
						})
					}
					if (from.name !== to.name) {
						statements.push({
							kind: "rename",
							object: "FUNCTION",
							name: { schema: to.schema, name: from.name },
							args,
							to: to.name
						})
					}
					break
				}
				case "type":
				case "domain":
				case "table":
				case "view":
					if (from.schema !== to.schema) {
						statements.push({
							kind: "setSchema",
							object: objectWord[kind],
							name: from,
							to: to.schema
						})
					}
					if (from.name !== to.name) {
						statements.push({
							kind: "rename",
							object: objectWord[kind],
							name: { schema: to.schema, name: from.name },
							to: to.name
						})
					}
			}
			for (const space of spacesOf(kind)) {
				done[space].set(nameKey({ schema: was.schema, name: was.name }), to)
			}
		}
	}
	for (const { object, was, now } of within) {
		const table = { schema: now.schema, name: now.relation }
		switch (was.kind) {
			case "column":
				statements.push({ kind: "renameColumn", table, from: was.name, to: now.name })
				break
			case "constraint":
				statements.push({ kind: "renameConstraint", table, from: was.name, to: now.name })
				break
			case "trigger":
				statements.push({
					kind: "renameOnTable",
					object: "TRIGGER",
					table,
					from: was.name,
					to: now.name
				})
				if (isConstraintTrigger(object)) {
					statements.push({ kind: "renameConstraint", table, from: was.name, to: now.name })
				}
				break
			case "policy":
				statements.push({
					kind: "renameOnTable",
					object: "POLICY",
					table,
					from: was.name,
					to: now.name
				})
		}
	}
	/** Each object's identity as the database names it once the relocation ran: a paired one's its target's. */
	const pairedIdents = new Map(pairs.map((p) => [p.object.ident, identOf(p.now)] as const))
	const ident = (id: string): string => {
		const paired = pairedIdents.get(id)
		if (paired !== undefined) {
			return paired
		}
		const g = parseIdent(id)
		switch (g.kind) {
			case "schema":
			case "role":
			case "publication":
				return namedIdent(g.kind, named[g.kind].get(g.name) ?? g.name)
			case "extension":
			case "membership":
			case "privileges":
			case "other":
				return id
			case "column":
			case "constraint":
			case "trigger":
			case "policy": {
				const table = { schema: g.schema, name: g.relation }
				const to = tables.get(nameKey(table)) ?? inSchema(table)
				return innerIdent(
					g.kind,
					to.schema,
					to.name,
					inner.get(nameKey(table))?.[g.kind].get(g.name) ?? g.name
				)
			}
			case "rowSecurity":
			case "replicaIdentity":
			case "tableStorage": {
				const to = tables.get(nameKey(g)) ?? inSchema(g)
				return qualifiedIdent(g.kind, to.schema, to.name)
			}
			case "index":
			case "statistics":
			case "table":
			case "view":
			case "domain":
			case "type":
			case "function": {
				const to = inSchema(g)
				return qualifiedIdent(g.kind, to.schema, to.name)
			}
		}
	}
	/** Each column a table's renamed columns rename, by the table's name after the relocation. */
	const columns = new Map(
		[...inner].map(([key, of]) => {
			const table = defined(
				within.find((w) => nameKey({ schema: w.was.schema, name: w.was.relation }) === key),
				"a table of a renamed part"
			).now
			return [nameKey({ schema: table.schema, name: table.relation }), of.column] as const
		})
	)
	/** An object's own statement under its name after the relocation: a trigger's and a policy's, which no hook names. */
	const ownNamed = (o: RecordedObject, s: RecordedStatement): RecordedStatement => {
		const g = parseIdent(o.ident)
		if (
			(g.kind !== "trigger" && g.kind !== "policy") ||
			!("name" in s) ||
			s.name !== g.name ||
			(s.kind !== "createPolicy" &&
				s.kind !== "createConstraintTrigger" &&
				s.kind !== "createTransitionTrigger" &&
				s.kind !== "createImmutableGuardTrigger")
		) {
			return s
		}
		const to = inner.get(nameKey({ schema: g.schema, name: g.relation }))?.[g.kind].get(g.name)
		return to === undefined ? s : { ...s, name: to }
	}
	const object = (o: RecordedObject): RecordedObject => ({
		...o,
		ident: ident(o.ident),
		ddl: transformRecorded(
			o.ddl.map((s) => ownNamed(o, s)),
			hooks
		).map((s) => withColumns(s, (table) => columns.get(nameKey(table)))),
		unnamed: renamedUnnamed(o, ident)
	})
	const schema: ReadonlyArray<RecordedObject> = statements.some((s) => s.kind === "createSchema")
		? [
				recordedObject(
					defined(
						target.manifest.objects.find((o) => o.ident === schemaIdent),
						`the target's internals schema ${internals}`
					)
				)
			]
		: []
	const relocatedManifest = {
		...previous.manifest,
		objects: [...schema, ...previous.manifest.objects.map(object)],
		roleDefaults: previous.manifest.roleDefaults.map((g) => ({
			...g,
			setup: transformStatements(g.setup, hooks)
		})),
		publicRevokes: transformStatements(previous.manifest.publicRevokes, hooks)
	}
	return {
		previous: {
			...previous,
			manifest:
				named.role.size === 0
					? relocatedManifest
					: manifestUnderRoles(relocatedManifest, named.role)
		},
		statements
	}
}

/** A graph identity's text (physical/obligations/graph.ts). */
const identOf = (g: GraphIdent): string => {
	if (g.kind === "other") {
		return g.text
	}
	if ("relation" in g) {
		return innerIdent(g.kind, g.schema, g.relation, g.name)
	}
	if ("schema" in g) {
		return qualifiedIdent(g.kind, g.schema, g.name)
	}
	return namedIdent(g.kind, g.name)
}

/** A schema object of the target as the record holds it: its statement recorded, created after nothing. */
const recordedObject = (o: SnapshotContent["manifest"]["objects"][number]): RecordedObject => ({
	kind: o.kind,
	ident: o.ident,
	ddl: recordedDdl(o),
	unnamed: []
})
