import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	type Census,
	type Censused,
	censused,
	displayOf,
	generatedKey,
	generatedKinds,
	type Identity,
	identifierDigest,
	type InstallationKey,
	type Provenance
} from "#compiler/core/identity.ts"
import type { IdentityKind } from "#compiler/core/ids.ts"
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

/**
 * What an identifier a statement names is in the installation's census. The one site of the fact that the naming door
 * minted every identifier the installation's statements spell, so its census holds it: the identifier is text read back
 * from a statement, which no type ties to the census, so a miss is a defect.
 */
const mintedName = (census: Census, identifier: string): Censused => {
	const named = censused(census, identifier)
	if (named === undefined) {
		defect(`the naming door minted the identifier ${identifier}`)
	}
	return named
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
		case "replaceView":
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
		case "dropRetiredTable":
		case "dropFunction":
		case "dropTrigger":
		case "handOverFunction":
		case "revokeLoginGrants":
		case "adoptRole":
		case "endHolders":
		case "guardBracket":
		case "swapCaptures":
		case "terminateLogins":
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
 * The key a record holds a COMMENT's display under (displaysOf): a hashed identifier, which names one object in the
 * whole installation, itself; a generated readable one, which another schema's object may share (a whole view its
 * table's name), its target whole (targetKey).
 */
const displayKey = (on: CommentTarget): string => {
	const name = targetName(on)
	return identifierDigest(name).kind === "hashed" ? name : targetKey(on)
}

/**
 * Each object `comments` name, by its display key (displayKey), with the display its COMMENT holds (commentsOf): what a
 * record keeps of an installation's comments, whose targets its statements create (deploy/snapshot/recorded.ts
 * recordedComments).
 */
export const displaysOf = (comments: ReadonlyArray<Comment>): ReadonlyMap<string, string> =>
	new Map(comments.map((c) => [displayKey(c.on), c.text] as const))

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
			case "TYPE":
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

/** What a generated object's COMMENT states first, by its provenance (core/identity.ts Provenance), in the
 * installation of key `key`: nothing past its display where its display states it. */
const provenanceLead: { readonly [P in Provenance]: (key: InstallationKey) => string } = {
	ledger: (key) => `migration ledger of installation ${key}: `,
	state: (key) => `runtime state of installation ${key}: `,
	runtime: (key) => `generated runtime of installation ${key}: `,
	displayed: () => ""
}

/** Where the objects of one installation stand that a generated readable name may name (commentsOf): its internals
 * schema, every schema of its whole views and every role's schema of query entry views. */
export interface GeneratedPlaces {
	readonly key: InstallationKey
	readonly internals: string
}

/**
 * The generated readable identity `c` is created under, where one is: a word grizzle fixes, for an object of the
 * internals schema; a whole view, for a view in a schema of whole views; a role's query entry view, for a view in a
 * role's schema; and that schema itself, for a role's schema. A declaration's own name is none of them.
 */
const generatedOf = (
	census: Census,
	places: GeneratedPlaces,
	c: Created
): ReadonlyArray<Identity<IdentityKind>> => {
	const find = (kind: IdentityKind): ReadonlyArray<Identity<IdentityKind>> => {
		const found = census.generated.get(generatedKey(kind, c.identifier))
		return found === undefined ? [] : [found]
	}
	switch (c.on.kind) {
		case "TABLE":
		case "DOMAIN":
		case "TYPE":
		case "FUNCTION":
			return c.on.name.schema === places.internals
				? [...generatedKinds]
						.filter(([, p]) => p !== "displayed")
						.flatMap(([kind]) => find(kind))
						.slice(0, 1)
				: []
		case "VIEW": {
			const schema = census.hashed.get(c.on.name.schema)
			if (schema?.kind === "wholeSchema") {
				return find("wholeView")
			}
			return census.generated.has(generatedKey("roleSchema", c.on.name.schema))
				? find("roleView")
				: []
		}
		case "SCHEMA":
			return find("roleSchema")
		case "ROLE":
		case "INDEX":
		case "COLUMN":
		case "CONSTRAINT":
		case "TRIGGER":
		case "POLICY":
		case "DOMAIN CONSTRAINT":
			return []
	}
}

/** The COMMENT of an object generated under the readable identity `named` in the installation of key `key`: its
 * provenance (Provenance), then its display. */
export const generatedComment = (
	on: CommentTarget,
	named: Identity<IdentityKind>,
	key: InstallationKey
): Comment => ({
	kind: "comment",
	on,
	text: `${provenanceLead[defined(generatedKinds.get(named.kind), `the provenance of ${named.display}`)](key)}${displayOf(named)}`
})

/**
 * The COMMENT of every object `statements` create that grizzle generates, naming the declaration it comes from, so a
 * direct SQL reader reads each object's provenance from the catalog: under a hashed name (core/identity.ts), its
 * identity's display, the identity spelled out; under a readable name grizzle generates (Census `generated`), its
 * provenance (Provenance) then its display. A declaration's own name spells its identity itself and takes no comment.
 * `census` holds every identifier the installation minted: every object a statement creates is named by one of them.
 * In statement order, each object once.
 */
export const commentsOf = (
	statements: ReadonlyArray<SqlStatement>,
	census: Census,
	places: GeneratedPlaces
): ReadonlyArray<Comment> =>
	commentsBy(statements, (c) => {
		const named = mintedName(census, c.identifier)
		if (named.form === "hashed") {
			return [{ kind: "comment", on: c.on, text: displayOf(named.identity) }]
		}
		return generatedOf(census, places, c).map((g) => generatedComment(c.on, g, places.key))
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
		const text = displays.get(displayKey(c.on))
		return text === undefined ? [] : [{ kind: "comment", on: c.on, text }]
	})
