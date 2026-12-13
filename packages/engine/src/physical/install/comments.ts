import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { type Census, type CommentCatalog, censused, displayOf } from "#compiler/core/identity.ts"
import {
	type AlterTableAction,
	type ColumnDef,
	type Comment,
	type CommentTarget,
	nameKey,
	type ObjectName,
	type SqlStatement,
	storedColumnKey,
	tableConstraints
} from "#compiler/sql/ast.ts"
import { functionNameOf } from "#compiler/sql/build.ts"

/** What a COMMENT on `on` reaches its object by (core/identity.ts CommentCatalog). */
const catalogOf = (on: CommentTarget): CommentCatalog => {
	switch (on.kind) {
		case "FUNCTION":
			return { kind: "function" }
		case "TABLE":
		case "VIEW":
		case "DOMAIN":
		case "TYPE":
		case "INDEX":
		case "SCHEMA":
		case "ROLE":
			return { kind: "relation" }
		case "CONSTRAINT":
			return { kind: "bound", catalog: "constraint", owner: on.on.name }
		case "DOMAIN CONSTRAINT":
			return { kind: "bound", catalog: "constraint", owner: on.domain.name }
		case "TRIGGER":
			return { kind: "bound", catalog: "trigger", owner: on.on.name }
		case "POLICY":
			return { kind: "bound", catalog: "policy", owner: on.on.name }
		case "COLUMN":
			return { kind: "bound", catalog: "column", owner: on.relation.name }
	}
}

/** One object a statement creates, under the identifier the naming door minted it. */
interface Created {
	readonly on: CommentTarget
	readonly identifier: string
}

const column = (relation: ObjectName, c: ColumnDef): ReadonlyArray<Created> => [
	{ on: { kind: "COLUMN", relation, column: c.name }, identifier: c.name }
]

/** The objects one action of an ALTER TABLE on `table` creates: none for an action that creates none. */
const actionCreated = (table: ObjectName, a: AlterTableAction): ReadonlyArray<Created> => {
	switch (a.kind) {
		case "addColumn":
		case "addColumnPlaceholder":
		case "addColumnDefault":
		case "addColumnUnchecked":
			return column(table, a.column)
		case "addConstraint":
			return [
				{
					on: { kind: "CONSTRAINT", name: a.constraint.name, on: table },
					identifier: a.constraint.name
				}
			]
		case "addConstraintUsingIndex":
			return [{ on: { kind: "CONSTRAINT", name: a.name, on: table }, identifier: a.name }]
		case "dropColumn":
		case "dropDefault":
		case "setNotNull":
		case "alterColumnType":
		case "setCompression":
		case "setExpression":
		case "validateConstraint":
		case "alterConstraintDeferral":
		case "dropConstraint":
		case "enableRowSecurity":
		case "disableRowSecurity":
		case "replicaIdentity":
		case "storage":
			return []
	}
}

/** The objects a statement creates, each with the identifier that names it: none for a statement that creates none. */
const created = (s: SqlStatement): ReadonlyArray<Created> => {
	switch (s.kind) {
		case "createSchema":
			return [{ on: { kind: "SCHEMA", name: s.name }, identifier: s.name }]
		case "createTable":
			return [
				{ on: { kind: "TABLE", name: s.table }, identifier: s.table.name },
				...s.columns.flatMap((c) => column(s.table, c)),
				...tableConstraints(s).map((c): Created => ({
					on: { kind: "CONSTRAINT", name: c.name, on: s.table },
					identifier: c.name
				}))
			]
		case "alterTable":
			return s.actions.flatMap((a) => actionCreated(s.table, a))
		case "createDomain":
			return [
				{ on: { kind: "DOMAIN", name: s.name }, identifier: s.name.name },
				...s.constraints.map((c): Created => ({
					on: { kind: "DOMAIN CONSTRAINT", name: c.name, domain: s.name },
					identifier: c.name
				}))
			]
		case "alterDomain":
			return s.action.kind === "addConstraint"
				? [
						{
							on: { kind: "DOMAIN CONSTRAINT", name: s.action.constraint.name, domain: s.name },
							identifier: s.action.constraint.name
						}
					]
				: []
		case "createIndex":
			return [
				{
					on: { kind: "INDEX", name: { schema: s.table.schema, name: s.name } },
					identifier: s.name
				}
			]
		case "createStoredTable":
		case "storedTableShape":
			return [
				{ on: { kind: "TABLE", name: s.name }, identifier: s.name.name },
				...s.columns.map((c): Created => ({
					on: { kind: "COLUMN", relation: s.name, column: c.name },
					identifier: c.name
				}))
			]
		case "createView":
			return [
				{ on: { kind: "VIEW", name: s.name }, identifier: s.name.name },
				...s.columns.map((c): Created => ({
					on: { kind: "COLUMN", relation: s.name, column: c },
					identifier: c
				}))
			]
		case "createPolicy":
			return [{ on: { kind: "POLICY", name: s.name, on: s.table }, identifier: s.name }]
		case "createImmutableGuardTrigger":
		case "createConstraintTrigger":
		case "createTransitionTrigger":
			return [{ on: { kind: "TRIGGER", name: s.name, on: s.table }, identifier: s.name }]
		case "repointTrigger":
		case "replaceFunction":
			return []
		case "createRole":
			return [{ on: { kind: "ROLE", name: s.name }, identifier: s.name }]
		case "createFunction":
			return [{ on: { kind: "FUNCTION", name: functionNameOf(s) }, identifier: s.name.name }]
		case "createDeclaredFunction":
			return [
				{
					on: { kind: "FUNCTION", name: { ...s.name, args: s.params.map((p) => p.type) } },
					identifier: s.name.name
				}
			]
		case "createRowType":
			return [{ on: { kind: "TYPE", name: s.name }, identifier: s.name.name }]
		case "packConstant":
			return [
				{
					on: { kind: "FUNCTION", name: { ...s.function, args: [] } },
					identifier: s.function.name
				}
			]
		case "createConstant":
		case "stubConstant":
			return [
				{
					on: { kind: "FUNCTION", name: { ...s.name, args: s.params.map((p) => p.type) } },
					identifier: s.name.name
				}
			]
		case "createSecret":
		case "createJudgeMarker":
			return [{ on: { kind: "TABLE", name: s.table }, identifier: s.table.name }]
		case "createPublication":
		case "dropPublication":
		case "alterPublication":
		case "select":
		case "insert":
		case "update":
		case "delete":
		case "merge":
		case "rename":
		case "setSchema":
		case "replaceConstant":
		case "renameColumn":
		case "renameConstraint":
		case "dropIndex":
		case "dropPolicy":
		case "alterRowType":
		case "drop":
		case "dropFunction":
		case "dropTrigger":
		case "handOverFunction":
		case "revokeLoginGrants":
		case "adoptRole":
		case "endHolders":
		case "guardBracket":
		case "swapCaptures":
		case "alterRole":
		case "grantRole":
		case "revokeRole":
		case "grant":
		case "revoke":
		case "grantColumns":
		case "alterDefaultPrivileges":
		case "createExtension":
		case "lockTable":
		case "begin":
		case "commit":
		case "rollback":
		case "setConstraintsImmediate":
		case "fillStored":
		case "comment":
			return []
	}
}

/** A comment's target as one text, which tells two targets apart (its kind, then its names). */
export const targetKey = (on: CommentTarget): string => {
	switch (on.kind) {
		case "SCHEMA":
		case "ROLE":
			return `${on.kind}\u0001${on.name}`
		case "TABLE":
		case "VIEW":
		case "DOMAIN":
		case "TYPE":
		case "INDEX":
			return `${on.kind}\u0001${nameKey(on.name)}`
		case "COLUMN":
			return `${on.kind}\u0001${storedColumnKey(nameKey(on.relation), on.column)}`
		case "CONSTRAINT":
		case "TRIGGER":
		case "POLICY":
			return `${on.kind}\u0001${nameKey(on.on)}\u0000${on.name}`
		case "DOMAIN CONSTRAINT":
			return `${on.kind}\u0001${nameKey(on.domain)}\u0000${on.name}`
		case "FUNCTION":
			return `${on.kind}\u0001${nameKey(on.name)}`
	}
}

/** The identifier that names a comment's target: the object's own name, never its relation's, domain's or schema's. */
const targetName = (on: CommentTarget): string => {
	switch (on.kind) {
		case "SCHEMA":
		case "ROLE":
		case "CONSTRAINT":
		case "TRIGGER":
		case "POLICY":
		case "DOMAIN CONSTRAINT":
			return on.name
		case "TABLE":
		case "VIEW":
		case "DOMAIN":
		case "TYPE":
		case "INDEX":
		case "FUNCTION":
			return on.name.name
		case "COLUMN":
			return on.column
	}
}

/**
 * Each hashed identifier `comments` name, with the display its COMMENT holds (commentsOf): what a record keeps of an
 * installation's comments, whose targets its statements create (deploy/snapshot/recorded.ts recordedComments).
 */
export const displaysOf = (comments: ReadonlyArray<Comment>): ReadonlyMap<string, string> =>
	new Map(comments.map((c) => [targetName(c.on), c.text] as const))

/** What a RENAME, a column's or a constraint's names under its new name: none for a statement that renames nothing. */
const renamedTo = (s: SqlStatement): ReadonlyArray<CommentTarget> => {
	if (s.kind === "rename") {
		switch (s.object) {
			case "ROLE":
			case "SCHEMA":
				return [{ kind: s.object, name: s.to }]
			case "FUNCTION":
				return [{ kind: "FUNCTION", name: { schema: s.name.schema, name: s.to, args: s.args } }]
			case "TABLE":
			case "INDEX":
			case "DOMAIN":
				return [{ kind: s.object, name: { schema: s.name.schema, name: s.to } }]
		}
	}
	if (s.kind === "renameColumn") {
		return [{ kind: "COLUMN", relation: s.table, column: s.to }]
	}
	return s.kind === "renameConstraint" ? [{ kind: "CONSTRAINT", name: s.to, on: s.table }] : []
}

/**
 * The targets, by key (targetKey), of every object `statements` create or rename: a migration states each of their
 * comments again in the file of its last creation or rename (deploy/diff/plan.ts SlotsFile `comments`), whether or not
 * the previous snapshot held one of that text, since a name a migration frees and takes again (a swap, a chain) carries
 * the comment of the object it held before.
 */
export const touchedTargets = (statements: Iterable<SqlStatement>): ReadonlySet<string> => {
	const out = new Set<string>()
	for (const s of statements) {
		for (const c of created(s)) {
			out.add(targetKey(c.on))
		}
		for (const on of renamedTo(s)) {
			out.add(targetKey(on))
		}
	}
	return out
}

/** The comment of every object `statements` create, in statement order, each object once, as `comment` says of it: one
 * comment, or none. */
const commentsBy = (
	statements: ReadonlyArray<SqlStatement>,
	comment: (c: Created) => ReadonlyArray<Comment>
): ReadonlyArray<Comment> => {
	const seen = new Set<string>()
	const out: Array<Comment> = []
	for (const c of statements.flatMap(created)) {
		const key = targetKey(c.on)
		if (!seen.has(key)) {
			seen.add(key)
			appendAll(out, comment(c))
		}
	}
	return out
}

/**
 * The COMMENT of every object `statements` create under a hashed name (core/identity.ts): what its comment holds is its
 * identity's display, the identity spelled out, so a direct SQL writer reads the mapping from the catalog. A readable
 * name spells its identity itself and takes no comment. `census` holds every identifier the installation minted: every
 * object a statement creates is named by one of them. In statement order, each object once.
 */
export const commentsOf = (
	statements: ReadonlyArray<SqlStatement>,
	census: Census
): ReadonlyArray<Comment> =>
	commentsBy(statements, (c) => {
		const named = censused(census, catalogOf(c.on), c.identifier)
		return named.form === "ledgered"
			? [{ kind: "comment", on: c.on, text: displayOf(named.identity) }]
			: []
	})

/**
 * The COMMENT of every object a record's `statements` create under an identifier `displays` holds, its display that
 * identifier's: commentsOf over a record, whose census is the displays it kept (displaysOf). In statement order, each
 * object once.
 */
export const commentsFrom = (
	statements: ReadonlyArray<SqlStatement>,
	displays: ReadonlyMap<string, string>
): ReadonlyArray<Comment> =>
	commentsBy(statements, (c) => {
		const text = displays.get(c.identifier)
		return text === undefined ? [] : [{ kind: "comment", on: c.on, text }]
	})
