import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { stemOf } from "#compiler/core/identity.ts"
import {
	type Comparator,
	combineAll,
	compareNumbers,
	compareStrings,
	mapInput
} from "#compiler/core/order.ts"
import type { FolderOrdinal } from "#compiler/deploy/ledger/ordinal.ts"
import {
	type ChangeVerb,
	changeMigrationName,
	initMigrationName,
	type MigrationName,
	updateMigrationName
} from "#compiler/deploy/render/folder.ts"
import {
	type DeploySnapshot,
	type InstallationState,
	levelSchemaOf,
	type SnapshotField
} from "#compiler/deploy/snapshot/types.ts"
import { type GraphIdent, innerIdent, parseIdent } from "#compiler/physical/obligations/graph.ts"

/** A change a migration makes: its verb, and the object's identity, as its manifest spells it and parsed once. */
interface Change {
	readonly verb: ChangeVerb
	readonly ident: string
	readonly parsed: GraphIdent
}

/** The change `verb` of the object `ident`, its identity parsed once (graph.ts parseIdent). */
const change = (verb: ChangeVerb, ident: string): Change => ({
	verb,
	ident,
	parsed: parseIdent(ident)
})

/** The verbs in naming order: add, drop, change. */
const verbRank: Readonly<Record<ChangeVerb, number>> = { add: 0, drop: 1, change: 2 }

/** The rank of each kind of identity among the changes of one verb: a table before its columns, indexes and grants. An
 * identity that names no kind, such as a validation's, comes last. */
const kindRank: Readonly<Record<GraphIdent["kind"], number>> = {
	schema: 0,
	table: 1,
	domain: 3,
	type: 3,
	column: 4,
	constraint: 5,
	index: 6,
	function: 7,
	trigger: 8,
	statistics: 9,
	role: 10,
	membership: 11,
	view: 12,
	policy: 13,
	rowSecurity: 14,
	replicaIdentity: 15,
	tableStorage: 15,
	publication: 16,
	privileges: 17,
	extension: 18,
	other: 19
}

/** The changes in naming order: by verb, then by kind, then by identity. */
const changeOrder: Comparator<Change> = combineAll([
	mapInput(compareNumbers, (c: Change) => verbRank[c.verb]),
	mapInput(compareNumbers, (c: Change) => kindRank[c.parsed.kind]),
	mapInput(compareStrings, (c: Change) => c.ident)
])

/**
 * The words of what an object identity names, as a migration's name reads them (folder.ts changeMigrationName takes
 * them): its names after its schema, which every object of a schema stands in (a table's `task`, a column's
 * `task.note` of `add_task_note`), whatever level's schema it is; a schema-less object's own name; the whole text of an
 * identity that names no kind.
 */
const wordsOf = (ident: GraphIdent): ReadonlyArray<string> => {
	switch (ident.kind) {
		case "schema":
		case "extension":
		case "role":
		case "membership":
		case "privileges":
		case "publication":
		case "domain":
		case "type":
		case "table":
		case "view":
		case "index":
		case "statistics":
		case "function":
		case "rowSecurity":
		case "replicaIdentity":
		case "tableStorage":
			return [ident.name]
		case "column":
		case "constraint":
		case "trigger":
		case "policy":
			return [ident.relation, ident.name]
		case "other":
			return [ident.text]
	}
}

/**
 * What an object identity names, as a migration's name reads it (wordsOf), each name in it a readable one's whole, which
 * spells what it is, and a hashed one's stem (core/identity.ts stemOf: `__capability_live_<digest>` reads
 * `capability_live`), so no digest and no prose reaches the name.
 */
const label = (ident: GraphIdent): string =>
	wordsOf(ident)
		.flatMap((word) => word.split("."))
		.map(stemOf)
		.join(".")

/** Whether `inner` is an object of the relation `relation` of the schema `schema`: a column, constraint, trigger or policy of it. */
const ofRelation = (inner: GraphIdent, schema: string, relation: string): boolean => {
	switch (inner.kind) {
		case "column":
		case "constraint":
		case "trigger":
		case "policy":
			return inner.schema === schema && inner.relation === relation
		case "schema":
		case "extension":
		case "role":
		case "membership":
		case "privileges":
		case "publication":
		case "domain":
		case "type":
		case "table":
		case "view":
		case "index":
		case "statistics":
		case "function":
		case "rowSecurity":
		case "replicaIdentity":
		case "tableStorage":
		case "other":
			return false
	}
}

/** Whether `inner` is an object of the schema `schema`: one that stands in it. */
const ofSchema = (inner: GraphIdent, schema: string): boolean => {
	switch (inner.kind) {
		case "domain":
		case "type":
		case "table":
		case "view":
		case "index":
		case "statistics":
		case "function":
		case "rowSecurity":
		case "replicaIdentity":
		case "tableStorage":
		case "column":
		case "constraint":
		case "trigger":
		case "policy":
			return inner.schema === schema
		case "schema":
		case "extension":
		case "role":
		case "membership":
		case "privileges":
		case "publication":
		case "other":
			return false
	}
}

/**
 * Whether `inner`'s object lies inside `outer`'s, by their kinds, never by their texts: an object of a relation (a
 * column, a constraint, a trigger, a policy) inside its own table or view, and an object of a schema inside its schema.
 * Nothing lies inside any other object: a role's schema of views is a schema of its own, never the role.
 */
const inside = (inner: GraphIdent, outer: GraphIdent): boolean => {
	switch (outer.kind) {
		case "table":
		case "view":
			return ofRelation(inner, outer.schema, outer.name)
		case "schema":
			return ofSchema(inner, outer.name)
		case "extension":
		case "role":
		case "membership":
		case "privileges":
		case "publication":
		case "domain":
		case "type":
		case "index":
		case "statistics":
		case "function":
		case "rowSecurity":
		case "replicaIdentity":
		case "tableStorage":
		case "column":
		case "constraint":
		case "trigger":
		case "policy":
		case "other":
			return false
	}
}

/** The name `grizzle generate` gives a drafted migration when no `--name` is given.
 *
 * Drizzle draws a random name; grizzle names a folder after what it does, read off the two snapshots, so the history
 * says what each migration changed, each object named by its readable name or a hashed one's stem: `add_task_note`,
 * `add_capability_live`, `change_shop_writer` (the privileges of the role `shop__writer`). A
 * migration that does several things is named after the first, `<first change>_and_more`. The changes are the
 * manifest objects the target adds, drops or changes (another DDL under the same identity), and the fields the schema's
 * theory adds, drops or retypes (a table's DDL changes with its columns). A change of an object is left out when an
 * object inside it changes as well (a table whose column is added is named by the column), and the first change is the
 * first by verb (add, drop, change), then by kind (a table before its columns, indexes and grants), then by name.
 *
 * A schema's first migration, from the empty snapshot, is `init`, and a migration whose change names no object is
 * `update`. The name is a MigrationName, as any `--name` is, cut to the room its folder's ordinal, `ordinal`, leaves it
 * (folder.ts changeMigrationName). */
export const derivedMigrationName = (
	previous: InstallationState,
	next: DeploySnapshot,
	ordinal: FolderOrdinal
): MigrationName => {
	if (previous.manifest.objects.length === 0) {
		return initMigrationName
	}
	const before = new Map(
		previous.manifest.objects.map((o) => [o.ident, canonicalTextOf(o.ddl)] as const)
	)
	const after = new Map(
		next.manifest.objects.map((o) => [o.ident, canonicalTextOf(o.ddl)] as const)
	)
	const changes: Array<Change> = []
	for (const [ident, ddl] of after) {
		const was = before.get(ident)
		if (was === undefined) {
			changes.push(change("add", ident))
		} else if (was !== ddl) {
			changes.push(change("change", ident))
		}
	}
	for (const ident of before.keys()) {
		if (!after.has(ident)) {
			changes.push(change("drop", ident))
		}
	}
	for (const [name, now] of Object.entries(next.theory.relations)) {
		const was = previous.theory.relations[name]
		if (was === undefined || was.ident !== now.ident || now.kind !== "relation") {
			continue
		}
		/** A column of the relation, in its own level's schema (levelSchemaOf), where its table stands. */
		const column = (c: string) => innerIdent("column", levelSchemaOf(next, now), now.ident, c)
		/** A derived relation and a roster store no field of their own: a stored relation that took the name adds every
		 * field. */
		const wasFields: ReadonlyArray<SnapshotField> = was.kind === "relation" ? was.fields : []
		appendAll(changes, [
			...now.fields.flatMap((f): ReadonlyArray<Change> => {
				const old = wasFields.find((w) => w.name === f.name)
				if (old === undefined) {
					return [change("add", column(f.column))]
				}
				return old.typeDigest === f.typeDigest ? [] : [change("change", column(f.column))]
			}),
			...wasFields.flatMap((w): ReadonlyArray<Change> =>
				now.fields.some((f) => f.name === w.name) ? [] : [change("drop", column(w.column))]
			)
		])
	}
	/** Each change once, at its first occurrence. */
	const distinct = changes.filter(
		(c, i) => changes.findIndex((d) => d.verb === c.verb && d.ident === c.ident) === i
	)
	const named = distinct
		.filter((c) => c.verb !== "change" || !changes.some((d) => inside(d.parsed, c.parsed)))
		.toSorted(changeOrder)
	if (!isNonEmpty(named)) {
		return updateMigrationName
	}
	const [first] = named
	return changeMigrationName(first.verb, label(first.parsed), named.length > 1, ordinal)
}
