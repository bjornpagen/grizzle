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
	levelsRoot,
	type SnapshotField
} from "#compiler/deploy/snapshot/types.ts"
import { type GraphIdent, innerIdent, parseIdent } from "#compiler/physical/obligations/graph.ts"

interface Change {
	readonly verb: ChangeVerb
	readonly ident: string
}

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
	publication: 16,
	privileges: 17,
	extension: 18,
	other: 19
}

const rank = (ident: string): number => kindRank[parseIdent(ident).kind]

/** The changes in naming order: by verb, then by kind, then by identity. */
const changeOrder: Comparator<Change> = combineAll([
	mapInput(compareNumbers, (c: Change) => verbRank[c.verb]),
	mapInput(compareNumbers, (c: Change) => rank(c.ident)),
	mapInput(compareStrings, (c: Change) => c.ident)
])

/** What an identity names after its kind: `<name>`, `<schema>.<name>` or `<schema>.<relation>.<name>`; the whole text
 * of an identity that names no kind. */
const nameOf = (ident: GraphIdent): string => {
	switch (ident.kind) {
		case "schema":
		case "extension":
		case "role":
		case "membership":
		case "privileges":
		case "publication":
			return ident.name
		case "domain":
		case "type":
		case "table":
		case "view":
		case "index":
		case "statistics":
		case "function":
		case "rowSecurity":
		case "replicaIdentity":
			return `${ident.schema}.${ident.name}`
		case "column":
		case "constraint":
		case "trigger":
		case "policy":
			return `${ident.schema}.${ident.relation}.${ident.name}`
		case "other":
			return ident.text
	}
}

/** What an object identity names, as a migration's name reads it (folder.ts changeMigrationName takes its words): its
 * name without its schema, each name in it a readable one's whole, which spells what it is (`task.note` of
 * `add_task_note`), and a hashed one's stem (core/identity.ts stemOf: `__capability_live_<digest>` reads
 * `capability_live`), so no digest and no prose reaches the name; the whole text of an identity that names no kind. */
const label = (ident: string, schema: string): string => {
	const rest = nameOf(parseIdent(ident))
	const local = rest.startsWith(`${schema}.`) ? rest.slice(schema.length + 1) : rest
	return local.split(".").map(stemOf).join(".")
}

/** Whether `inner`'s identity lies inside `outer`'s: `column:s.t.c` inside `table:s.t`. */
const inside = (inner: string, outer: string): boolean =>
	nameOf(parseIdent(inner)).startsWith(`${nameOf(parseIdent(outer))}.`)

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
 * `update`. The name is a MigrationName, as any `--name` is (folder.ts changeMigrationName). */
export const derivedMigrationName = (
	previous: InstallationState,
	next: DeploySnapshot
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
			changes.push({ verb: "add", ident })
		} else if (was !== ddl) {
			changes.push({ verb: "change", ident })
		}
	}
	for (const ident of before.keys()) {
		if (!after.has(ident)) {
			changes.push({ verb: "drop", ident })
		}
	}
	for (const [name, now] of Object.entries(next.theory.relations)) {
		const was = previous.theory.relations[name]
		if (was === undefined || was.ident !== now.ident || now.kind !== "relation") {
			continue
		}
		const column = (c: string) => innerIdent("column", levelsRoot(next.levels).schema, now.ident, c)
		/** A derived relation and a roster store no field of their own: a stored relation that took the name adds every
		 * field. */
		const wasFields: ReadonlyArray<SnapshotField> = was.kind === "relation" ? was.fields : []
		appendAll(changes, [
			...now.fields.flatMap((f): ReadonlyArray<Change> => {
				const old = wasFields.find((w) => w.name === f.name)
				if (old === undefined) {
					return [{ verb: "add", ident: column(f.column) }]
				}
				return old.typeDigest === f.typeDigest ? [] : [{ verb: "change", ident: column(f.column) }]
			}),
			...wasFields.flatMap((w): ReadonlyArray<Change> =>
				now.fields.some((f) => f.name === w.name) ? [] : [{ verb: "drop", ident: column(w.column) }]
			)
		])
	}
	/** Each change once, at its first occurrence. */
	const distinct = changes.filter(
		(c, i) => changes.findIndex((d) => d.verb === c.verb && d.ident === c.ident) === i
	)
	const named = distinct
		.filter((c) => c.verb !== "change" || !changes.some((d) => inside(d.ident, c.ident)))
		.toSorted(changeOrder)
	if (!isNonEmpty(named)) {
		return updateMigrationName
	}
	const [first] = named
	return changeMigrationName(
		first.verb,
		label(first.ident, levelsRoot(next.levels).schema),
		named.length > 1
	)
}
