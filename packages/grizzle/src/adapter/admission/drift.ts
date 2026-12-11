import type { WellFormedText } from "@bjornpagen/grizzle-text/decode"
import { Array as Arr, Option, Order, pipe, Result, String as Str } from "effect"
import {
	attributeDifferences,
	attributeSpelling,
	attributesQuery,
	defaultGrantText,
	defaultPrivilegeDifferences,
	defaultPrivilegesParams,
	defaultPrivilegesQuery,
	type MembershipDifference,
	adoptionHeld,
	holdingHeld,
	memberDifferences,
	membershipDifferences,
	membershipsQuery,
	membersQuery,
	type PrivilegeDifference,
	policiesQuery,
	privilegesParams,
	privilegesAdvice,
	privilegesQuery,
	publicDatabaseQuery,
	type RoleAttribute,
	roleDifferences,
	type SettingDifference,
	type SettingScope,
	type StoredDefaultGrant,
	settingsQuery
} from "#adapter/admission/roles.ts"
import type { CatalogRowRefused, ServerError } from "#adapter/errors/failures.ts"
import { tableExists } from "#adapter/migrate/ledger.ts"
import { apartRow, apartRows } from "#adapter/migrate/session.ts"
import {
	type ApartAnswer,
	type BatchOutcome,
	type BatchStatement,
	oneShotStatement,
	type SecondFlight,
	type Uncommitting
} from "#adapter/wire/batch.ts"
import { type CatalogQuery, catalogRow, catalogRows, outcomeRows } from "#adapter/wire/statement.ts"
import type {
	AstHooks,
	ClusterRole,
	PrivilegeFamily,
	RoleExpectation
} from "#compiler/plan/catalog.ts"
import type {
	CreatePublication,
	EmittedText,
	NonEmptyReadonlyArray,
	ObjectName,
	ParamText,
	SqlStatement,
	TypeSchema
} from "#compiler/plan/common.ts"
import {
	levelsRoot,
	adviceSettingName,
	type PlanAdvice,
	C,
	CompileError,
	decoderLoginOf,
	defaultPrivilegesExpectations,
	differenceShown,
	emitCatalog,
	emitCommands,
	escaped,
	filledText,
	identityHooks,
	installedExpectation,
	judgedSchemas,
	lex,
	malformedArtifact,
	manifestRoles,
	manifestStatements,
	nominal,
	parseIdent,
	printObjectName,
	proofDigests,
	proofsTableName,
	quoteIdent,
	recordedSources,
	replayedOver,
	resolveVariables,
	roleExpectation,
	sha256Hex,
	SourceLoc,
	textArrayParam,
	textParam,
	transformCreateIndex,
	transformStatement,
	wellFormed
} from "#compiler/plan/migrate.ts"
import type {
	GraphIdent,
	InstallationNames,
	InstalledRoleTooLong,
	ProofStatements,
	RecordedSource,
	ReplayedObject,
	ReplayedStatement,
	VariableFault
} from "#compiler/plan/migration.ts"
import type { DeploySnapshot, LedgerState } from "#compiler/plan/serve.ts"

/**
 * The drift check: the installed schema against the target snapshot, judged by PostgreSQL, after `grizzle migrate`.
 *
 * A hand-edited migration may change how a state is reached, never the state: edits are allowed, drift is not. The
 * apply runner runs this check after every apply, also when nothing was pending, so `grizzle migrate` on an up-to-date
 * database is the drift check of a deployed one.
 *
 * What an object is, PostgreSQL alone spells. In one transaction that the runner rolls back (driftTransaction), the
 * check creates a scratch schema for the installed schema and for each schema of views, replays into them the manifest's
 * object statements with each installed schema renamed to its scratch one (no role, membership, grant, default
 * privilege, database default, extension or query runs there; a policy names its installed role), and reads each pair
 * of schemas through one description statement: every relation, column, constraint, domain constraint, type,
 * function, trigger, statistics object, row security policy and rewrite rule, each keyed by its kind and its names
 * (quote_ident, so a key is injective) and described by PostgreSQL's own deparse (pg_get_constraintdef,
 * pg_get_indexdef, pg_get_functiondef, pg_get_triggerdef, pg_get_viewdef, pg_get_statisticsobjdef, pg_get_expr and
 * format_type) with its owner and its state: an index not valid, a not-null not valid, a trigger not enabled, row security on a
 * table. The
 * schemas read are the judged ones (deploy/admission/roles.ts judgedSchemas): the installed schema and every schema the
 * manifest creates, a role's schema of views exactly where the role holds a query entry. The two descriptions are compared key by key: a key only the snapshot's has is missing, one only the installed schema's
 * has is unexpected, and a key both have with two definitions differs. Deparsed text is compared only with deparsed
 * text from the same server, so no model of PostgreSQL's deparser exists anywhere. A column and a statistics object's
 * column list are read so that the attribute order a migrated table differs from a fresh one by never enters a
 * description: columns are keyed by name, and statistics columns listed by name.
 *
 * Every function is described whole, by the form PostgreSQL stores its body in, never by what grizzle made it for. A
 * function whose body PostgreSQL parses (pg_proc.prosqlbody: an SQL constant, a literal pack, a world function) the
 * snapshot records whole, the replay creates whole, and the check describes by its whole definition
 * (pg_get_functiondef). A function whose body PostgreSQL stores as text (pg_proc.prosrc: a PL/pgSQL function, a
 * declared function, a PL/pgSQL constant) the snapshot records by its header and the digest of its source
 * (snapshot/recorded.ts), the replay creates with a stub body (replayedStatement), and the check describes by its
 * definition's header (textBodyHeader), its owner among it, its source held apart to the record's digest, the SHA-256 of
 * pg_proc.prosrc (sourcesQuery). So a hand edit of any function's body moves its definition or its source's digest. A
 * declared function's row types are relations of kind c, each described with its attributes as a table is with its
 * columns. A source that differs is reported with both digests and the committed migration statement that last defines
 * the function (definitionOf), the text to compare the installed one with.
 *
 * The scratch name is `grizzle_admission_` and 24 hex digits of the schema name's SHA-256: lower case, no keyword, so
 * PostgreSQL never quotes it, and a description of the scratch schema reads as the installed schema's once each
 * occurrence of the scratch name is replaced by the installed name as PostgreSQL prints it (quote_ident), and each
 * occurrence quoted, as grizzle's printer writes every identifier into a function body, by the quoted installed name.
 * Nothing of the scratch schema ever commits, and nothing in it refers to the installed schema, so it takes no lock on
 * an installed object: the replay's every name is absolute, a relation a regclass value names included (sql/ast.ts
 * RegclassRef), and the move renames each. The migration identity may create a schema, since its first migration
 * creates the installed one. The transaction reads under the closed search path (sql/ast.ts closedSearchPath), so a
 * deparse spells pg_catalog's names bare and every other schema's qualified, each spelling an injective function of the
 * object it names.
 *
 * Beside the objects: the database holds the defaults the snapshot sets, the owner's default privileges grant no one
 * but the owner anything beyond PostgreSQL's own defaults the snapshot's revokes leave, everywhere and in each schema
 * the installation holds (a default privilege of the owner's is a privilege on whatever a later migration creates; the
 * empty snapshot alters none and owns nothing, so it judges no one's), every login and role the snapshot creates
 * exists with its attributes (a login LOGIN NOINHERIT, a role NOLOGIN, neither SUPERUSER, CREATEDB, CREATEROLE,
 * REPLICATION or BYPASSRLS), each one's settings, privileges, memberships, members and policies are exactly the
 * snapshot's (roles.ts), every extension the snapshot creates lives in the schema it names, and the ledger's latest
 * complete target is the snapshot's with no folder partial (ledgerMismatches). A grant to a role the snapshot does not
 * create is not drift, unless it makes that role a member of a login or theory role beyond what the snapshot grants:
 * then something besides the login acts through it.
 *
 * Every read is a catalog-read AST the engine prints (sql/catalog.ts). Every value read is text and never NULL: a
 * description's parts are joined by concat_ws, which leaves out a part the object lacks and returns text in any case.
 *
 * A fact the snapshot requires and the database lacks (`missing`), one the database holds and the snapshot does not
 * (`unexpected`), or a key both hold with two values (`differs`): the snapshot's `expected` and the database's
 * `installed`, an object's two descriptions, a setting's two values or the ledger's two latest targets.
 */
export type DriftMismatch =
	| { readonly kind: "missing" | "unexpected"; readonly fact: DriftFact }
	| {
			readonly kind: "differs"
			readonly subject: DriftKey
			readonly expected: string
			readonly installed: string
	  }
	| {
			/** A function of a text body whose installed source is not the one the snapshot records: the record's digest, the
			 * installed source's, and the committed statement that last defines the function. */
			readonly kind: "source"
			readonly function: ObjectName
			readonly expected: string
			readonly installed: string
			readonly definedBy: DefinedBy
	  }

/**
 * A fact of a schema's description by its key (descriptionRead): PostgreSQL's key of it, its kind and its names each
 * as quote_ident prints it, and the manifest identities of the object it describes and of the relation it lies in
 * (Fact), by which an object of the manifest owns it (factOwner).
 */
export interface ObjectSubject {
	readonly kind: "object"
	readonly key: string
	readonly object: string
	readonly within: string
}

/** The publication `publication`'s own row (publicationQuery). */
export interface PublicationSubject {
	readonly kind: "publication"
	readonly publication: string
}

/** The table `schema`.`table` the publication `publication` publishes (publishedTablesQuery). */
export interface PublishedTableSubject {
	readonly kind: "publishedTable"
	readonly publication: string
	readonly schema: string
	readonly table: string
}

/** A fact compared by its description: an object's, a publication's or a table a publication publishes. */
export type DescribedSubject = ObjectSubject | PublicationSubject | PublishedTableSubject

/** The setting `parameter` of the role `role` in `scope` (roles.ts SettingScope). */
export interface SettingSubject {
	readonly kind: "setting"
	readonly role: string
	readonly scope: SettingScope
	readonly parameter: string
}

/**
 * What a key both sides hold with two values names: a described fact, by its two descriptions; a setting, by its two
 * values; a login's connection limit, by its two counts, -1 unbounded; or the ledger's latest complete target, by the
 * snapshot's fingerprint and the ledger's.
 */
export type DriftKey =
	| DescribedSubject
	| SettingSubject
	| { readonly kind: "connectionLimit"; readonly role: string }
	| { readonly kind: "ledgerLatest" }

/**
 * How a role's membership in another, or another's in it, is held: exactly WITH INHERIT FALSE, SET TRUE and no ADMIN
 * (`exact`), with any other options (`other`), or at all (`any`), as roles.ts membershipDifferences judges each.
 */
export type GrantOptions = "exact" | "other" | "any"

/**
 * A fact only one side holds: a described fact with its description; a setting with its value; an extension in the
 * schema the snapshot creates it in; one of the owner's default privileges; a role's existence; a role's attribute,
 * held or not (`held`); a role's privilege on an object of a family, the object as the expectation or PostgreSQL names
 * it (roles.ts PrivilegeDifference); a role's membership in `of`, or `member`'s in the role, held as `options` says; a
 * policy on `table` naming the role; the migration identity's inheritance of a role it adopts; or a folder the
 * ledger records partial.
 */
export type DriftFact =
	| (DescribedSubject & { readonly description: string })
	| (SettingSubject & { readonly value: string })
	| { readonly kind: "extension"; readonly extension: string; readonly schema: string }
	| { readonly kind: "defaultPrivilege"; readonly grant: StoredDefaultGrant }
	| { readonly kind: "role"; readonly role: string }
	| {
			readonly kind: "roleAttribute"
			readonly role: string
			readonly attribute: RoleAttribute
			readonly held: boolean
	  }
	| {
			readonly kind: "privilege"
			readonly role: string
			readonly privilege: string
			readonly family: PrivilegeFamily
			readonly object: string
	  }
	| {
			readonly kind: "membership"
			readonly role: string
			readonly of: string
			readonly options: GrantOptions
	  }
	| {
			readonly kind: "member"
			readonly role: string
			readonly member: string
			readonly options: GrantOptions
	  }
	| {
			readonly kind: "policy"
			readonly role: string
			readonly policy: string
			readonly table: string
	  }
	| { readonly kind: "adoption"; readonly role: string }
	| { readonly kind: "holding"; readonly role: string }
	| { readonly kind: "ledgerPartial"; readonly folder: string }

/** Where a setting applies, in words. */
const settingScopeText = (s: SettingSubject): string =>
	s.scope === "roleInDatabase" ? `role ${s.role} in database` : `role ${s.role}`

/** A key in words, as a report names the fact. */
const keyText = (k: DriftKey): string => {
	switch (k.kind) {
		case "object":
			return k.key
		case "publication":
			return `publication ${k.publication}`
		case "publishedTable":
			return `publication ${k.publication} table ${k.schema}.${k.table}`
		case "setting":
			return `${settingScopeText(k)} setting ${k.parameter}`
		case "connectionLimit":
			return `role ${k.role} connection limit`
		case "ledgerLatest":
			return "ledger latest"
	}
}

/** What a grant's options add to its fact's words. */
const grantOptionsText: Readonly<Record<GrantOptions, string>> = {
	exact: " with inherit false, set true",
	other: " with other options",
	any: ""
}

/** A fact in words, as a report names it. */
const factText = (f: DriftFact): string => {
	switch (f.kind) {
		case "object":
		case "publication":
		case "publishedTable":
			return `${keyText(f)} as ${f.description}`
		case "setting":
			return `${keyText(f)}=${f.value}`
		case "extension":
			return `extension ${f.extension} in schema ${f.schema}`
		case "defaultPrivilege":
			return `default privilege ${defaultGrantText(f.grant)}`
		case "role":
			return `role ${f.role} the role exists`
		case "roleAttribute":
			return `role ${f.role} ${attributeSpelling(f.attribute, f.held)}`
		case "privilege":
			return `role ${f.role} privilege ${f.privilege} on ${f.family} ${f.object}`
		case "membership":
			return `role ${f.role} membership in ${f.of}${grantOptionsText[f.options]}`
		case "member":
			return `role ${f.role} member ${f.member}${grantOptionsText[f.options]}`
		case "policy":
			return `policy ${f.policy} on ${f.table} naming role ${f.role}`
		case "adoption":
			return `role ${f.role} inherited by the migration identity`
		case "holding":
			return `role ${f.role} held by the migration identity WITH INHERIT FALSE, SET TRUE`
		case "ledgerPartial":
			return `ledger partial ${f.folder}`
	}
}

/** What a mismatch is about, in words: its fact, its key, or the function whose source it is. */
export const mismatchFact = (m: DriftMismatch): string => {
	switch (m.kind) {
		case "missing":
		case "unexpected":
			return factText(m.fact)
		case "differs":
			return keyText(m.subject)
		case "source":
			return `source of function ${printObjectName(m.function)}`
	}
}

/**
 * The committed migration statement that last defines a function: the newest folder's last file holding a statement
 * whose head is CREATE [OR REPLACE] FUNCTION of the function's name (`statement`, counted from 1 in its file, as
 * `grizzle check` counts it); or none, where no committed file holds one (`none`).
 */
export type DefinedBy =
	| {
			readonly kind: "statement"
			readonly folder: string
			readonly file: string
			readonly statement: number
	  }
	| { readonly kind: "none" }

/** A committed migration folder as the drift check reads it: its name and each file's statements, in order. */
export interface DriftFolder {
	readonly name: string
	readonly files: ReadonlyArray<{
		readonly name: string
		readonly statements: ReadonlyArray<string>
	}>
}

/**
 * Whether a statement's head is CREATE [OR REPLACE] FUNCTION of `fn`, as PostgreSQL's scanner reads it (lexer.ts): the
 * statement read up to the first spelling of the name as the printer writes it, where the head ends, never its body.
 */
const createsFunction = (statement: string, fn: ObjectName): boolean => {
	const named = printObjectName(fn)
	const at = Str.indexOf(named)(statement)
	if (Option.isNone(at)) {
		return false
	}
	const tokens = lex(Str.slice(0, at.value + named.length)(statement)).tokens
	const verbs = Arr.join(
		Arr.map(Arr.dropRight(tokens, 3), (t) => (t.kind === "word" ? t.upper : t.kind)),
		" "
	)
	const [schema, dot, name] = Arr.takeRight(tokens, 3)
	return (
		(verbs === "CREATE FUNCTION" || verbs === "CREATE OR REPLACE FUNCTION") &&
		schema?.kind === "quotedIdent" &&
		schema.text === fn.schema &&
		dot?.kind === "punct" &&
		dot.text === "." &&
		name?.kind === "quotedIdent" &&
		name.text === fn.name
	)
}

/** The committed statement that last defines `fn` among `folders`, in creation order (DefinedBy). */
const definitionOf = (folders: ReadonlyArray<DriftFolder>, fn: ObjectName): DefinedBy => {
	for (const folder of Arr.reverse(folders)) {
		for (const file of Arr.reverse(folder.files)) {
			const at = Arr.findLastIndex(file.statements, (statement) => createsFunction(statement, fn))
			if (Option.isSome(at)) {
				return { kind: "statement", folder: folder.name, file: file.name, statement: at.value + 1 }
			}
		}
	}
	return { kind: "none" }
}

/** Where a function is last defined, in words. */
const definedByText = (d: DefinedBy): string => {
	switch (d.kind) {
		case "statement":
			return `last defined by statement ${d.statement} of ${d.folder}/${d.file}`
		case "none":
			return "defined by no committed migration file"
	}
}

/**
 * A mismatch as the report prints it, one line each: its kind and its fact, every control character and line separator
 * escaped as an escape string spells it and each backslash doubled (sql/escape.ts escaped), so nothing in a fact is
 * invisible, moves the cursor or breaks the line; and a key with two values by where they first differ, at which
 * character of how many on each side, and each value around it, never two whole texts.
 */
export const mismatchLine = (m: DriftMismatch): string => {
	switch (m.kind) {
		case "missing":
		case "unexpected":
			return `${m.kind} ${escaped(mismatchFact(m))}`
		case "differs": {
			const shown = differenceShown(m.expected, m.installed)
			return `differs ${escaped(mismatchFact(m))} from character ${shown.at} (the snapshot's of ${shown.characters.first}, the database's of ${shown.characters.second}): the snapshot's ${shown.first} where the database's is ${shown.second}`
		}
		case "source":
			return `differs ${escaped(mismatchFact(m))}: the snapshot's digests to ${m.expected} where the database's digests to ${m.installed}, ${definedByText(m.definedBy)}`
	}
}

/**
 * The drift check's transaction: one snapshot for every read, REPEATABLE READ (engine sql/ast.ts TransactionSnapshot),
 * the scratch installation beside them, rolled back.
 */
export const driftTransaction: Uncommitting = {
	access: "readWrite",
	snapshot: "transaction",
	end: "ROLLBACK"
}

/**
 * The hex digits of a scratch schema's name after `grizzle_admission_`: the leading ones of the schema name's SHA-256.
 *
 * @formatConstant a scratch schema's name: grizzle_admission_ and 24 lowercase hex digits
 */
const scratchDigestHex = 24

/** The scratch schema a schema's expected objects are deparsed in: the schema of the replayed types, too. */
const scratchSchema = (schema: string): TypeSchema =>
	scratchTypes(
		`grizzle_admission_${pipe(sha256Hex(wellFormed(schema)), Str.slice(0, scratchDigestHex))}`
	)

const scratchTypes = nominal<string, TypeSchema>()

/**
 * Whether the object `oid` of the catalog `catalog` is no extension's member: its extension memberships, counted, are
 * none. A count is a scalar subquery of the object's own key, evaluated for each object by a probe of
 * pg_depend_depender_index; PostgreSQL turns a NOT EXISTS into an anti-join or a hashed subplan, either of which may
 * read every dependency of the catalog's kind, the database's whole (subselect.c convert_EXISTS_sublink_to_join,
 * convert_EXISTS_to_ANY), and an aggregate's subquery into neither (simplify_EXISTS_query).
 */
const notExtensionMember = (
	names: C.Levels,
	catalog: C.CatalogRelation,
	oid: C.CatalogExpr
): C.CatalogExpr => {
	const x = C.from("pg_depend", "x")
	return C.eq(
		C.pinnedScalar(
			names,
			C.catalogCore(
				[C.countStar],
				[x.item],
				[
					C.eq(x.col("classid"), C.catalogRegclass(catalog)),
					C.eq(x.col("objid"), oid),
					C.eq(x.col("deptype"), C.letter("e"))
				]
			),
			C.plan(["x"], [["x", "pg_depend_depender_index"]])
		),
		C.literal(0n, "bigint")
	)
}

/**
 * Whether a function's body is a string, its source `prosrc` (pg_proc.prosrc): a PL/pgSQL function's, a declared
 * function's of either language and a PL/pgSQL constant's, each its text. An SQL constant, a literal pack and a writable
 * entry's world function have an SQL body PostgreSQL parsed, `RETURN <expr>`, which it stores in prosqlbody, its prosrc
 * empty (functioncmds.c interpret_AS_clause).
 */
const stringBodied = (prosrc: C.CatalogExpr): C.CatalogExpr => C.ne(prosrc, C.text(""))

/**
 * A function's definition of a text body as PostgreSQL deparses it (pg_get_functiondef), its header alone: the definition is
 * its header, `AS `, its source between two dollar-quote tags and a line feed, the tag `$function` and an `x` for each
 * time the source holds one shorter, then `$` (ruleutils.c pg_get_functiondef), so the header is the definition but its
 * last `length(source) + 2 × tag + 1` characters, the tag's length found from the definition's end, where the reversed
 * definition holds `noitcnuf$` behind its line feed, its tag's `$` and the tag's `x`s. A stub replayed in the scratch
 * schema (snapshot/recorded.ts replayedStatement) and the installed function so describe their headers alike, and the
 * source is judged by its digest apart (sourcesQuery).
 */
const textBodyHeader = (oid: C.CatalogExpr, source: C.CatalogExpr): C.CatalogExpr => {
	const definition = (): C.CatalogExpr => C.catalogCall("pg_get_functiondef", [oid])
	const tag = C.plus(
		C.catalogCall("strpos", [C.catalogCall("reverse", [definition()]), C.text("noitcnuf$")]),
		C.literal(7n, "integer")
	)
	return C.catalogCall("left", [
		definition(),
		C.minus(
			C.minus(
				C.minus(C.catalogCall("length", [definition()]), C.catalogCall("length", [source])),
				C.times(C.literal(2n, "integer"), tag)
			),
			C.literal(1n, "integer")
		)
	])
}

/** `text` and `value`, joined: NULL where the value is, so concat_ws leaves the part out. */
const labelled = (text: string, value: C.CatalogExpr): C.CatalogExpr =>
	C.concat([C.text(text), value])

const owner = (oid: C.CatalogExpr): C.CatalogExpr =>
	labelled("owner ", C.asText(C.catalogCall("pg_get_userbyid", [oid])))

/** A name as PostgreSQL quotes it. */
const quoted = (name: C.CatalogExpr): C.CatalogExpr =>
	C.catalogCall("quote_ident", [C.asText(name)])

/** A collation as `<schema>.<name>`; no row, and so no part of the description, for none. */
const collationOf = (names: C.Levels, oid: C.CatalogExpr): C.CatalogExpr => {
	const co = C.from("pg_collation", "co")
	const cn = C.from("pg_namespace", "cn")
	const namespace = C.pinnedScalar(
		names,
		C.catalogCore(
			[quoted(cn.col("nspname"))],
			[cn.item],
			[C.eq(cn.col("oid"), co.col("collnamespace"))]
		),
		C.plan(["cn"], [["cn", "pg_namespace_oid_index"]])
	)
	return C.pinnedScalar(
		names,
		C.catalogCore(
			[C.concat([C.text("collation "), namespace, C.text("."), quoted(co.col("collname"))])],
			[co.item],
			[C.eq(co.col("oid"), oid)]
		),
		C.plan(["co"], [["co", "pg_collation_oid_index"]])
	)
}

/** The parts of a description joined by `; `; concat_ws leaves out a part that is absent. */
const parts = (items: NonEmptyReadonlyArray<C.CatalogExpr>): C.CatalogExpr =>
	C.catalogCall("concat_ws", [C.text("; "), ...items])

/** A key's parts: its kind, then the schema the keys spell ($2) and each name, quoted as PostgreSQL quotes it. */
const keyParts = (
	kind: string,
	names: NonEmptyReadonlyArray<C.CatalogExpr>
): NonEmptyReadonlyArray<C.CatalogExpr> => [
	C.text(`${kind} `),
	C.catalogCall("quote_ident", [C.param(2, "text")]),
	...Arr.flatMap(names, (n) => [C.text("."), quoted(n)])
]

const keyOf = (kind: string, names: NonEmptyReadonlyArray<C.CatalogExpr>): C.CatalogExpr =>
	C.concat(keyParts(kind, names))

/** A CASE of WHENs alone: NULL, and so no part of the description, where none holds. */
const when = (condition: C.CatalogExpr, then: C.CatalogExpr): C.CatalogExpr =>
	C.caseWhenOrNull([{ when: condition, result: then }])

/** The schema read is $1. */
const inSchema = (n: C.CatalogSource): C.CatalogExpr => C.eq(n.col("nspname"), C.param(1, "text"))

/**
 * The schema read, $1, as the namespace sql/catalog.ts namespaceMemberCte reads the objects of: its oid, which the
 * description's custom plan estimates its arms by (namespaceOid).
 */
const schemaRead: C.CatalogExpr = C.namespaceOid(C.param(1, "text"))

/**
 * A manifest identity as physical/obligations/graph.ts spells it: `<kind>:`, the schema the keys spell ($2), then each
 * name as the catalog holds it, a dot before each.
 */
const identOf = (kind: string, names: NonEmptyReadonlyArray<C.CatalogExpr>): C.CatalogExpr =>
	C.concat([
		C.text(`${kind}:`),
		C.param(2, "text"),
		...Arr.flatMap(names, (n) => [C.text("."), C.asText(n)])
	])

/**
 * The identity of the relation `r` as a column, a constraint, a trigger, a policy, a rule, an index or a statistics
 * object lies in it: a table's (a partitioned or foreign one's alike, a stored derived relation's among them), a view's
 * (a materialized view's alike, which no installation holds), or a row type's (a relation of kind c); none for any other
 * kind, in which nothing lies.
 */
const containerIdent = (r: C.CatalogSource): C.CatalogExpr => {
	const named = (kind: string) => identOf(kind, [r.col("relname")])
	return C.caseOfOrNull(r.col("relkind"), [
		{ when: C.letter("r"), result: named("table") },
		{ when: C.letter("p"), result: named("table") },
		{ when: C.letter("f"), result: named("table") },
		{ when: C.letter("v"), result: named("view") },
		{ when: C.letter("m"), result: named("view") },
		{ when: C.letter("c"), result: named("type") }
	])
}

/** The identity of the relation of oid `oid` as something lies in it (containerIdent), by a scalar read. */
const containerOf = (names: C.Levels, oid: C.CatalogExpr): C.CatalogExpr => {
	const r = C.from("pg_class", "r")
	return C.pinnedScalar(
		names,
		C.catalogCore([containerIdent(r)], [r.item], [C.eq(r.col("oid"), oid)]),
		C.plan(["r"], [["r", "pg_class_oid_index"]])
	)
}

/**
 * The identity a relation row `c` describes: a relation something lies in by its own (containerIdent); an index by
 * the key or exclusion constraint it backs, which the manifest installs as the constraint (`constraint:<s>.<t>.<k>`),
 * else by its own name (`index:`); a sequence by its own name, `sequence:`, which no manifest identity spells. The
 * constraint an index backs lies in the table the index indexes, so it is read by that table's constraints
 * (pg_constraint_conrelid_contypid_conname_index), never by conindid, which no index of pg_constraint holds.
 */
const relationIdent = (names: C.Levels, c: C.CatalogSource): C.CatalogExpr => {
	const backed = (): C.CatalogExpr => {
		const i = C.from("pg_index", "i")
		const k = C.from("pg_constraint", "k")
		const t = C.from("pg_class", "t")
		return C.pinnedScalar(
			names,
			C.catalogCore(
				[identOf("constraint", [t.col("relname"), k.col("conname")])],
				[
					C.join(
						C.join(i.item, k.item, C.eq(k.col("conrelid"), i.col("indrelid"))),
						t.item,
						C.eq(t.col("oid"), k.col("conrelid"))
					)
				],
				[
					C.eq(i.col("indexrelid"), c.col("oid")),
					C.eq(k.col("conindid"), c.col("oid")),
					C.inList(k.col("contype"), C.letters(["p", "u", "x"]))
				]
			),
			C.plan(
				["i", "k", "t"],
				[
					["i", "pg_index_indexrelid_index"],
					["k", "pg_constraint_conrelid_contypid_conname_index"],
					["t", "pg_class_oid_index"]
				]
			)
		)
	}
	const index = (): C.CatalogExpr => C.coalesce([backed(), identOf("index", [c.col("relname")])])
	return C.coalesce([
		containerIdent(c),
		C.caseOfOrNull(c.col("relkind"), [
			{ when: C.letter("i"), result: index() },
			{ when: C.letter("I"), result: index() },
			{ when: C.letter("S"), result: identOf("sequence", [c.col("relname")]) }
		])
	])
}

/**
 * The identity of the relation a relation row `c` lies in: an index's, the relation it indexes; a sequence's, the table
 * of the column that owns it, its own where none does; every other relation's, its own (relationIdent).
 */
const relationWithin = (names: C.Levels, c: C.CatalogSource): C.CatalogExpr => {
	const indexed = (): C.CatalogExpr => {
		const i = C.from("pg_index", "i")
		return C.pinnedScalar(
			names,
			C.catalogCore(
				[containerOf(names, i.col("indrelid"))],
				[i.item],
				[C.eq(i.col("indexrelid"), c.col("oid"))]
			),
			C.plan(["i"], [["i", "pg_index_indexrelid_index"]])
		)
	}
	const owning = (): C.CatalogExpr => {
		const d = C.from("pg_depend", "d")
		return C.pinnedScalar(
			names,
			{
				...C.catalogCore(
					[containerOf(names, d.col("refobjid"))],
					[d.item],
					[
						C.eq(d.col("classid"), C.catalogRegclass("pg_class")),
						C.eq(d.col("objid"), c.col("oid")),
						C.eq(d.col("refclassid"), C.catalogRegclass("pg_class")),
						C.inList(d.col("deptype"), C.letters(["a", "i"]))
					]
				),
				orderBy: [d.col("refobjid")],
				limit: 1
			},
			C.plan(["d"], [["d", "pg_depend_depender_index"]])
		)
	}
	return C.caseOf(
		c.col("relkind"),
		[
			{ when: C.letter("i"), result: indexed() },
			{ when: C.letter("I"), result: indexed() },
			{ when: C.letter("S"), result: C.coalesce([owning(), relationIdent(names, c)]) }
		],
		relationIdent(names, c)
	)
}

/** The columns of a pg_class row the description reads, which the CTE `relation` carries (relationsOf). */
const relationColumns = [
	"oid",
	"relname",
	"relkind",
	"relowner",
	"relpersistence",
	"reloptions",
	"relreplident",
	"relrowsecurity",
	"relforcerowsecurity"
] as const

/**
 * The CTE `relation`: every relation of the schema $1, `own`, whether it is no extension's member, and its pg_class
 * row's columns the description reads (relationColumns), each read once: a relation the namespace's dependencies
 * reach (sql/catalog.ts namespaceMemberCte), a composite type's by its type, which they reach, and an index by the
 * relation it indexes, which lies in its schema (index.c index_create; ALTER TABLE ... SET SCHEMA moves its indexes,
 * and no command moves an index alone). So a description reads its schema's relations by index probes, each
 * relation's row and membership once, never a scan of pg_class.
 */
const relationArmsOf = (names: C.Levels): NonEmptyReadonlyArray<C.PinnedArm> => {
	const m = C.namespaceMembers("pg_class", "m")
	const t = C.namespaceMembers("pg_type", "t")
	const i = C.from("pg_index", "i")
	const c = C.from("pg_class", "c")
	const row = (of: C.CatalogSource): NonEmptyReadonlyArray<C.CatalogExpr> => [
		notExtensionMember(names, "pg_class", of.col("oid")),
		...Arr.map(relationColumns, (column) => of.col(column))
	]
	return [
		C.pinned(
			C.catalogCore(row(m), [m.item], []),
			C.plan(["m_member", "m"], [["m", "pg_class_oid_index"]])
		),
		C.pinned(
			C.catalogCore(
				row(c),
				[C.join(t.item, c.item, C.eq(c.col("oid"), t.col("typrelid")))],
				[C.eq(t.col("typtype"), C.letter("c"))]
			),
			C.plan(
				["t_member", "t", "c"],
				[
					["t", "pg_type_oid_index"],
					["c", "pg_class_oid_index"]
				]
			)
		),
		C.pinned(
			C.catalogCore(
				row(c),
				[
					C.join(
						C.join(m.item, i.item, C.eq(i.col("indrelid"), m.col("oid"))),
						c.item,
						C.eq(c.col("oid"), i.col("indexrelid"))
					)
				],
				[]
			),
			C.plan(
				["m_member", "m", "i", "c"],
				[
					["m", "pg_class_oid_index"],
					["i", "pg_index_indrelid_index"],
					["c", "pg_class_oid_index"]
				]
			)
		)
	]
}

const relationsOf = (relationArms: NonEmptyReadonlyArray<C.PinnedArm>): C.CatalogCte =>
	C.cte("relation", ["own", ...relationColumns], C.union(Arr.map(relationArms, (arm) => arm.core)))

/**
 * Each fact of a schema's description, four text columns: its key, the identity of the object it describes and of the
 * relation it lies in (the object's own for an object that lies in none), and its description; $1 the schema read, $2
 * the schema the keys and the identities spell. The two identities are the manifest's spellings
 * (physical/obligations/graph.ts), by which an object of the manifest owns the fact (factOwner).
 *
 * A view's or materialized view's own _RETURN rule is its definition, described with the view.
 *
 * A NOT NULL constraint is its column's `not null`, whatever its name, which a renamed table keeps from before.
 *
 * A statistics object's columns by name: PostgreSQL keeps them in column order (stxkeys), which differs between a
 * migrated table, whose retyped column was added last, and a fresh one.
 *
 * A relation's replica identity, its row security and a table's storage options are facts of their own, `replica
 * identity <s>.<t>` of a table's or materialized view's, `row security <s>.<t>` and `storage <s>.<t>` of a table's,
 * never parts of the relation's: an object of the manifest sets each (`replicaIdentity:`, `rowSecurity:`,
 * `tableStorage:`, the storage parameters physical/ddl/fill.ts derives), the table's other facts are its own, and so
 * every fact is one object's.
 *
 * Every object is read by index probes keyed by the schema's oid and the objects' own (relationsOf,
 * sql/catalog.ts namespaceMemberCte), so a description reads blocks in proportion to its schema's objects, never to the
 * database's catalogs. A type is one the namespace's dependencies reach, which is never a dependent type: an implicit
 * array and a relation's row type are not described, by construction, a composite type's own among those described.
 */
const descriptionRead = (): { readonly select: C.CatalogSelect; readonly advice: string } => {
	const names = C.levels()
	const relationArms = relationArmsOf(names)
	const n = C.from("pg_namespace", "n")
	const c = C.fromCte("relation", "c")
	const a = C.from("pg_attribute", "a")
	const k = C.from("pg_constraint", "k")
	const t = C.from("pg_type", "t")
	const p = C.from("pg_proc", "p")
	const g = C.from("pg_trigger", "g")
	const x = C.from("pg_statistic_ext", "x")
	const policy = C.from("pg_policy", "p")
	const rule = C.from("pg_rewrite", "r")
	/**
	 * The not-null constraint `on` selects, as PostgreSQL deparses it (pg_get_constraintdef): NOT NULL, a column's name,
	 * and its state, NO INHERIT or NOT VALID. A column's attnotnull and a domain's typnotnull hold for a not-null
	 * constraint valid or not (pg_attribute.h, tablecmds.c set_attnotnull, typecmds.c AlterDomainAddConstraint), so only
	 * the constraint tells a column or a domain that holds no NULL from one whose rows no one checked. It describes what
	 * it constrains, by no name of its own, so the constraint arms leave every not-null out (contype n).
	 */
	const notNull = (
		on: (nn: C.CatalogSource) => C.CatalogExpr,
		index: C.CatalogIndex
	): C.CatalogExpr => {
		const nn = C.from("pg_constraint", "nn")
		return C.pinnedScalar(
			names,
			C.catalogCore(
				[C.catalogCall("pg_get_constraintdef", [nn.col("oid")])],
				[nn.item],
				[C.eq(nn.col("contype"), C.letter("n")), on(nn)]
			),
			C.plan(["nn"], [["nn", index]])
		)
	}
	const notValid = (): C.CatalogExpr => {
		const i = C.from("pg_index", "i")
		return C.pinnedScalar(
			names,
			C.catalogCore(
				[C.text("not valid")],
				[i.item],
				[
					C.eq(i.col("indexrelid"), c.col("oid")),
					C.not(C.and([i.col("indisvalid"), i.col("indisready"), i.col("indislive")]))
				]
			),
			C.plan(["i"], [["i", "pg_index_indexrelid_index"]])
		)
	}
	const sequence = (): C.CatalogExpr => {
		const q = C.from("pg_sequence", "q")
		return C.pinnedScalar(
			names,
			C.catalogCore(
				[
					C.concat([
						C.text("as "),
						C.catalogCall("format_type", [q.col("seqtypid"), C.literal(-1n, "integer")]),
						C.text(" increment "),
						C.asText(q.col("seqincrement")),
						C.text(" minimum "),
						C.asText(q.col("seqmin")),
						C.text(" maximum "),
						C.asText(q.col("seqmax")),
						C.text(" cache "),
						C.asText(q.col("seqcache")),
						C.caseWhen([{ when: q.col("seqcycle"), result: C.text(" cycle") }], C.text(""))
					])
				],
				[q.item],
				[C.eq(q.col("seqrelid"), c.col("oid"))]
			),
			C.plan(["q"], [["q", "pg_sequence_seqrelid_index"]])
		)
	}
	const ownedBy = (): C.CatalogExpr => {
		const d = C.from("pg_depend", "d")
		const o = C.from("pg_class", "o")
		const oa = C.from("pg_attribute", "a")
		return C.pinnedScalar(
			names,
			{
				...C.catalogCore(
					[
						C.concat([
							C.text("owned by "),
							quoted(o.col("relname")),
							C.text("."),
							quoted(oa.col("attname"))
						])
					],
					[
						C.join(
							C.join(d.item, o.item, C.eq(o.col("oid"), d.col("refobjid"))),
							oa.item,
							C.and([
								C.eq(oa.col("attrelid"), d.col("refobjid")),
								C.eq(oa.col("attnum"), d.col("refobjsubid"))
							])
						)
					],
					[
						C.eq(c.col("relkind"), C.letter("S")),
						C.eq(d.col("classid"), C.catalogRegclass("pg_class")),
						C.eq(d.col("objid"), c.col("oid")),
						C.eq(d.col("refclassid"), C.catalogRegclass("pg_class")),
						C.inList(d.col("deptype"), C.letters(["a", "i"]))
					]
				),
				orderBy: [o.col("relname"), oa.col("attname")],
				limit: 1
			},
			C.plan(
				["d", "o", "a"],
				[
					["d", "pg_depend_depender_index"],
					["o", "pg_class_oid_index"],
					["a", "pg_attribute_relid_attnum_index"]
				]
			)
		)
	}
	const columnDefault = (): C.CatalogExpr => {
		const d = C.from("pg_attrdef", "d")
		return C.pinnedScalar(
			names,
			C.catalogCore(
				[
					C.concat([
						C.caseOf(
							a.col("attgenerated"),
							[
								{ when: C.letter("s"), result: C.text("generated stored as ") },
								{ when: C.letter("v"), result: C.text("generated virtual as ") }
							],
							C.text("default ")
						),
						C.catalogCall("pg_get_expr", [d.col("adbin"), d.col("adrelid")])
					])
				],
				[d.item],
				[C.eq(d.col("adrelid"), a.col("attrelid")), C.eq(d.col("adnum"), a.col("attnum"))]
			),
			C.plan(["d"], [["d", "pg_attrdef_adrelid_adnum_index"]])
		)
	}
	const statisticsColumns = (): C.CatalogExpr => {
		const u = C.fromFunction(C.catalogCall("unnest", [x.col("stxkeys")]), "u", ["n"], false)
		const sa = C.from("pg_attribute", "a")
		return C.pinnedScalar(
			names,
			C.catalogCore(
				[labelled("on ", C.joinedSet(C.collateC(quoted(sa.col("attname"))), C.text(", ")))],
				[
					C.join(
						u.item,
						sa.item,
						C.and([C.eq(sa.col("attrelid"), x.col("stxrelid")), C.eq(sa.col("attnum"), u.col("n"))])
					)
				],
				[]
			),
			C.plan(["u", "a"], [["a", "pg_attribute_relid_attnum_index"]])
		)
	}
	const statisticsTable = (): C.CatalogExpr => {
		const r = C.from("pg_class", "r")
		return C.pinnedScalar(
			names,
			C.catalogCore(
				[labelled("from ", quoted(r.col("relname")))],
				[r.item],
				[C.eq(r.col("oid"), x.col("stxrelid"))]
			),
			C.plan(["r"], [["r", "pg_class_oid_index"]])
		)
	}
	const policyRoles = (): C.CatalogExpr => {
		const o = C.fromFunction(
			C.catalogCall("unnest", [policy.col("polroles")]),
			"o",
			["role"],
			false
		)
		const roleName = C.asText(C.catalogCall("pg_get_userbyid", [o.col("role")]))
		return C.pinnedScalar(
			names,
			C.catalogCore(
				[
					labelled(
						"to ",
						C.joinedSet(C.collateC(C.catalogCall("quote_ident", [roleName])), C.text(", "))
					)
				],
				[o.item],
				[]
			),
			C.plan(["o"], [])
		)
	}
	/** A domain's identity, `domain:`, and any other type's, `type:`. */
	const typeIdent = (of: C.CatalogSource): C.CatalogExpr =>
		C.caseOf(
			of.col("typtype"),
			[{ when: C.letter("d"), result: identOf("domain", [of.col("typname")]) }],
			identOf("type", [of.col("typname")])
		)
	const relations = c.item
	const types = C.namespaceMembers("pg_type", "t")
	const arms = C.pinnedUnion(relationArms.length, [
		C.pinned(
			C.catalogCore(
				[
					C.concat([C.text("schema "), C.catalogCall("quote_ident", [C.param(2, "text")])]),
					C.concat([C.text("schema:"), C.param(2, "text")]),
					C.concat([C.text("schema:"), C.param(2, "text")]),
					parts([owner(n.col("nspowner"))])
				],
				[n.item],
				[inSchema(n)]
			),
			C.plan(["n"], [["n", "pg_namespace_nspname_index"]])
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("relation", [c.col("relname")]),
					relationIdent(names, c),
					relationWithin(names, c),
					parts([
						labelled("kind ", C.asText(c.col("relkind"))),
						owner(c.col("relowner")),
						C.caseOfOrNull(c.col("relpersistence"), [
							{ when: C.letter("u"), result: C.text("unlogged") },
							{ when: C.letter("t"), result: C.text("temporary") }
						]),
						C.caseWhenOrNull([
							{
								when: C.not(C.inList(c.col("relkind"), C.letters(["r", "p"]))),
								result: labelled("options ", C.asText(c.col("reloptions")))
							}
						]),
						C.caseWhenOrNull([
							{
								when: C.inList(c.col("relkind"), C.letters(["m", "v"])),
								result: labelled(
									"as ",
									C.catalogCall("pg_get_viewdef", [c.col("oid"), C.bool(false)])
								)
							},
							{
								when: C.inList(c.col("relkind"), C.letters(["i", "I"])),
								result: C.catalogCall("pg_get_indexdef", [c.col("oid")])
							}
						]),
						notValid(),
						sequence(),
						ownedBy()
					])
				],
				[relations],
				[c.col("own")]
			),
			C.plan(["c"], [])
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("replica identity", [c.col("relname")]),
					identOf("replicaIdentity", [c.col("relname")]),
					containerIdent(c),
					C.asText(c.col("relreplident"))
				],
				[relations],
				[C.inList(c.col("relkind"), C.letters(["r", "p", "m"])), c.col("own")]
			),
			C.plan(["c"], [])
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("storage", [c.col("relname")]),
					identOf("tableStorage", [c.col("relname")]),
					containerIdent(c),
					labelled("options ", C.coalesce([C.asText(c.col("reloptions")), C.text("none")]))
				],
				[relations],
				[C.inList(c.col("relkind"), C.letters(["r", "p"])), c.col("own")]
			),
			C.plan(["c"], [])
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("row security", [c.col("relname")]),
					identOf("rowSecurity", [c.col("relname")]),
					containerIdent(c),
					parts([
						C.caseWhen(
							[{ when: c.col("relrowsecurity"), result: C.text("enabled") }],
							C.text("disabled")
						),
						when(c.col("relforcerowsecurity"), C.text("forced"))
					])
				],
				[relations],
				[C.inList(c.col("relkind"), C.letters(["r", "p"])), c.col("own")]
			),
			C.plan(["c"], [])
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("column", [c.col("relname"), a.col("attname")]),
					identOf("column", [c.col("relname"), a.col("attname")]),
					containerIdent(c),
					parts([
						C.catalogCall("format_type", [a.col("atttypid"), a.col("atttypmod")]),
						C.caseOfOrNull(a.col("attcompression"), [
							{ when: C.letter("l"), result: C.text("compression lz4") },
							{ when: C.letter("p"), result: C.text("compression pglz") }
						]),
						collationOf(names, a.col("attcollation")),
						notNull(
							(nn) =>
								C.and([
									C.eq(nn.col("conrelid"), c.col("oid")),
									C.any(a.col("attnum"), nn.col("conkey"))
								]),
							"pg_constraint_conrelid_contypid_conname_index"
						),
						C.caseOfOrNull(a.col("attidentity"), [
							{ when: C.letter("a"), result: C.text("generated always as identity") },
							{ when: C.letter("d"), result: C.text("generated by default as identity") }
						]),
						columnDefault()
					])
				],
				[C.join(relations, a.item, C.eq(a.col("attrelid"), c.col("oid")))],
				[
					C.inList(c.col("relkind"), C.letters(["r", "p", "f", "c"])),
					C.gt(a.col("attnum"), C.literal(0n, "smallint")),
					C.not(a.col("attisdropped")),
					c.col("own")
				]
			),
			C.plan(["c", "a"], [["a", "pg_attribute_relid_attnum_index"]])
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("constraint", [c.col("relname"), k.col("conname")]),
					identOf("constraint", [c.col("relname"), k.col("conname")]),
					containerIdent(c),
					C.catalogCall("pg_get_constraintdef", [k.col("oid")])
				],
				[C.join(relations, k.item, C.eq(k.col("conrelid"), c.col("oid")))],
				[C.notInList(k.col("contype"), C.letters(["n", "t"])), c.col("own")]
			),
			C.plan(["c", "k"], [["k", "pg_constraint_conrelid_contypid_conname_index"]])
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("domain constraint", [t.col("typname"), k.col("conname")]),
					identOf("domain", [t.col("typname")]),
					identOf("domain", [t.col("typname")]),
					C.catalogCall("pg_get_constraintdef", [k.col("oid")])
				],
				[C.join(types.item, k.item, C.eq(k.col("contypid"), t.col("oid")))],
				[C.ne(k.col("contype"), C.letter("n")), notExtensionMember(names, "pg_type", t.col("oid"))]
			),
			C.plan(
				["t_member", "t", "k"],
				[
					["t", "pg_type_oid_index"],
					["k", "pg_constraint_contypid_index"]
				]
			)
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("type", [t.col("typname")]),
					typeIdent(t),
					typeIdent(t),
					parts([
						labelled("kind ", C.asText(t.col("typtype"))),
						owner(t.col("typowner")),
						when(
							C.eq(t.col("typtype"), C.letter("d")),
							labelled(
								"over ",
								C.catalogCall("format_type", [t.col("typbasetype"), t.col("typtypmod")])
							)
						),
						collationOf(names, t.col("typcollation")),
						notNull((nn) => C.eq(nn.col("contypid"), t.col("oid")), "pg_constraint_contypid_index"),
						labelled(
							"default ",
							C.catalogCall("pg_get_expr", [t.col("typdefaultbin"), C.literal(0n, "oid")])
						)
					])
				],
				[types.item],
				[notExtensionMember(names, "pg_type", t.col("oid"))]
			),
			C.plan(["t_member", "t"], [["t", "pg_type_oid_index"]])
		),
		C.pinned(
			C.catalogCore(
				[
					C.concat([
						...keyParts("function", [p.col("proname")]),
						C.text("("),
						C.catalogCall("pg_get_function_identity_arguments", [p.col("oid")]),
						C.text(")")
					]),
					identOf("function", [p.col("proname")]),
					identOf("function", [p.col("proname")]),
					parts([
						owner(p.col("proowner")),
						C.caseWhen(
							[
								{
									when: C.and([
										C.eq(p.col("prokind"), C.letter("f")),
										stringBodied(p.col("prosrc"))
									]),
									result: textBodyHeader(p.col("oid"), p.col("prosrc"))
								},
								{
									when: C.inList(p.col("prokind"), C.letters(["f", "p", "w"])),
									result: C.catalogCall("pg_get_functiondef", [p.col("oid")])
								}
							],
							labelled("kind ", C.asText(p.col("prokind")))
						)
					])
				],
				[C.namespaceMembers("pg_proc", "p").item],
				[notExtensionMember(names, "pg_proc", p.col("oid"))]
			),
			C.plan(["p_member", "p"], [["p", "pg_proc_oid_index"]])
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("trigger", [c.col("relname"), g.col("tgname")]),
					identOf("trigger", [c.col("relname"), g.col("tgname")]),
					containerIdent(c),
					parts([
						C.catalogCall("pg_get_triggerdef", [g.col("oid"), C.bool(false)]),
						when(
							C.ne(g.col("tgenabled"), C.letter("O")),
							labelled("enabled ", C.asText(g.col("tgenabled")))
						)
					])
				],
				[C.join(relations, g.item, C.eq(g.col("tgrelid"), c.col("oid")))],
				[C.not(g.col("tgisinternal"))]
			),
			C.plan(["c", "g"], [["g", "pg_trigger_tgrelid_tgname_index"]])
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("statistics", [x.col("stxname")]),
					identOf("statistics", [x.col("stxname")]),
					containerOf(names, x.col("stxrelid")),
					parts([
						owner(x.col("stxowner")),
						labelled("kinds ", C.asText(x.col("stxkind"))),
						statisticsColumns(),
						labelled(
							"expressions ",
							C.asText(C.catalogCall("pg_get_statisticsobjdef_expressions", [x.col("oid")]))
						),
						statisticsTable(),
						labelled("statistics target ", C.asText(x.col("stxstattarget")))
					])
				],
				[C.namespaceMembers("pg_statistic_ext", "x").item],
				[]
			),
			C.plan(["x_member", "x"], [["x", "pg_statistic_ext_oid_index"]])
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("policy", [c.col("relname"), policy.col("polname")]),
					identOf("policy", [c.col("relname"), policy.col("polname")]),
					containerIdent(c),
					parts([
						labelled("command ", C.asText(policy.col("polcmd"))),
						C.caseWhen(
							[{ when: policy.col("polpermissive"), result: C.text("permissive") }],
							C.text("restrictive")
						),
						labelled(
							"using ",
							C.catalogCall("pg_get_expr", [policy.col("polqual"), policy.col("polrelid")])
						),
						labelled(
							"check ",
							C.catalogCall("pg_get_expr", [policy.col("polwithcheck"), policy.col("polrelid")])
						),
						policyRoles()
					])
				],
				[C.join(relations, policy.item, C.eq(policy.col("polrelid"), c.col("oid")))],
				[]
			),
			C.plan(["c", "p"], [["p", "pg_policy_polrelid_polname_index"]])
		),
		C.pinned(
			C.catalogCore(
				[
					keyOf("rule", [c.col("relname"), rule.col("rulename")]),
					identOf("rule", [c.col("relname"), rule.col("rulename")]),
					containerIdent(c),
					C.catalogCall("pg_get_ruledef", [rule.col("oid"), C.bool(false)])
				],
				[C.join(relations, rule.item, C.eq(rule.col("ev_class"), c.col("oid")))],
				[C.ne(rule.col("rulename"), C.literal("_RETURN", "name")), c.col("own")]
			),
			C.plan(["c", "r"], [["r", "pg_rewrite_rel_rulename_index"]])
		)
	])
	return {
		select: C.withCtes([C.namespaceMemberCte(schemaRead), relationsOf(relationArms)], arms.select),
		advice: Arr.join(
			[
				C.namespaceMemberAdvice,
				...Arr.flatMap(relationArms, (arm, ordinal) => C.armAdvice(arm, C.setopLevel(ordinal + 1))),
				...arms.advice
			],
			" "
		)
	}
}

/**
 * A fact of a schema's description (descriptionRead): its key, the identity of the object it describes, the identity
 * of the relation it lies in, and its description.
 */
interface Fact {
	readonly key: string
	readonly object: string
	readonly within: string
	readonly description: string
}

/** The description's statement and the advice it is planned under (descriptionRead). */
const describing = descriptionRead()

/** The advice every description is planned under (descriptionRead), so no statistics state plans a catalog's scan. */
export const descriptionAdvice: string = describing.advice

/** The plan advice set to `advice`, local to the drift transaction (advised). */
const adviseCatalogReads = (advice: string): EmittedText =>
	emitCatalog(
		C.query(
			[C.catalogCall("set_config", [C.text(adviceSettingName), C.text(advice), C.bool(true)])],
			[],
			[]
		)
	)

export const descriptions: CatalogQuery<Fact> = {
	sql: emitCatalog(describing.select),
	what: "a fact's key, its object's and its relation's identities, and its description",
	row: ([key, object, within, description]) =>
		key === undefined || object === undefined || within === undefined || description === undefined
			? undefined
			: { key, object, within, description }
}

/**
 * Every function of a text body (stringBodied) of the schemas $1 names, as three text columns: its schema, its name, and its source's digest,
 * the SHA-256 of pg_proc.prosrc's UTF-8, in lowercase hex, which the snapshot records of each (snapshot/recorded.ts
 * SourceDigest).
 */
const sourcesQuery: CatalogQuery<readonly [string, string, string]> = (() => {
	const names = C.levels()
	const n = C.from("pg_namespace", "n")
	const p = C.from("pg_proc", "p")
	return {
		sql: emitCatalog(
			C.withCtes(
				[C.namespaceMemberCte(C.namespacesNamed(C.arrayParam(1, "text")))],
				C.query(
					[
						C.asText(n.col("nspname")),
						C.asText(p.col("proname")),
						C.catalogCall("encode", [
							C.catalogCall("sha256", [
								C.catalogCall("convert_to", [p.col("prosrc"), C.literal("UTF8", "name")])
							]),
							C.text("hex")
						])
					],
					[C.inNamespace(C.namespaceMembers("pg_proc", "p").item, n, p.col("pronamespace"))],
					[
						C.eq(p.col("prokind"), C.letter("f")),
						stringBodied(p.col("prosrc")),
						notExtensionMember(names, "pg_proc", p.col("oid"))
					]
				)
			)
		),
		what: "a function's schema, its name and its source's digest",
		row: ([schema, name, source]) =>
			schema === undefined || name === undefined || source === undefined
				? undefined
				: [schema, name, source]
	}
})()

/**
 * Each recorded source that the installed function of its name does not hold: where the installed schema holds exactly
 * one function of a text body of the name, its source's digest is the record's. One it lacks, or holds twice over, is a
 * missing or unexpected function the descriptions find by its key.
 */
const sourceMismatches = (
	recorded: ReadonlyArray<RecordedSource>,
	installed: ReadonlyArray<readonly [string, string, string]>,
	folders: ReadonlyArray<DriftFolder>
): ReadonlyArray<DriftMismatch> => {
	const byName = Arr.groupBy(installed, ([schema, name]) => `${schema}.${name}`)
	return Arr.flatMap(recorded, (r): ReadonlyArray<DriftMismatch> => {
		const held = byName[`${r.function.schema}.${r.function.name}`] ?? []
		const [only, second] = held
		return only === undefined || second !== undefined || only[2] === r.source
			? []
			: [
					{
						kind: "source",
						function: r.function,
						expected: r.source,
						installed: only[2],
						definedBy: definitionOf(folders, r.function)
					}
				]
	})
}

/** A name as PostgreSQL prints it. */
const quotedIdent: CatalogQuery<string> = {
	sql: emitCatalog(C.query([C.catalogCall("quote_ident", [C.param(1, "text")])], [], [])),
	what: "a quoted name",
	row: ([printed]) => printed
}

const extensions = C.from("pg_extension", "e")
const extensionNamespaces = C.from("pg_namespace", "n")

/** The schema an extension lives in: one row, none when it is not installed. */
const extensionSchema: CatalogQuery<string> = {
	sql: emitCatalog(
		C.query(
			[C.asText(extensionNamespaces.col("nspname"))],
			[C.inNamespace(extensions.item, extensionNamespaces, extensions.col("extnamespace"))],
			[C.eq(extensions.col("extname"), C.param(1, "text"))]
		)
	),
	what: "a schema name",
	row: ([schema]) => schema
}

const publications = C.from("pg_publication", "p")
const published = C.from("pg_publication_rel", "r")
const publishedTables = C.from("pg_class", "c")
const publishedSchemas = C.from("pg_namespace", "n")
const publishedColumns = C.from("pg_attribute", "a")

/**
 * The description of the publication $1, the installation's live source's, which no scratch schema can hold, since a
 * publication is the database's: its own row, described by the changes it publishes, whether it publishes stored
 * generated columns, and whether it publishes every table or a partition through its root. None where no such
 * publication stands.
 */
const publicationQuery: CatalogQuery<string> = {
	sql: emitCatalog(
		C.query(
			[
				C.catalogCall("concat_ws", [
					C.text(" "),
					C.catalogCall("concat_ws", [
						C.text(","),
						C.caseWhenOrNull([{ when: publications.col("pubinsert"), result: C.text("insert") }]),
						C.caseWhenOrNull([{ when: publications.col("pubupdate"), result: C.text("update") }]),
						C.caseWhenOrNull([{ when: publications.col("pubdelete"), result: C.text("delete") }]),
						C.caseWhenOrNull([
							{ when: publications.col("pubtruncate"), result: C.text("truncate") }
						])
					]),
					C.concat([C.text("generated "), C.asText(publications.col("pubgencols"))]),
					C.concat([C.text("all "), C.asText(publications.col("puballtables"))]),
					C.concat([C.text("root "), C.asText(publications.col("pubviaroot"))])
				])
			],
			[publications.item],
			[C.eq(publications.col("pubname"), C.param(1, "name"))]
		)
	),
	what: "a publication's description",
	row: ([description]) => description
}

/**
 * Each table the publication $1 publishes, by its schema and its name, described by its column list's columns in byte
 * order, or `whole` for a table published with none.
 */
const publishedTablesQuery: CatalogQuery<readonly [string, string, string]> = {
	sql: emitCatalog(
		C.query(
			[
				C.asText(publishedSchemas.col("nspname")),
				C.asText(publishedTables.col("relname")),
				C.coalesce([
					C.scalar(
						C.query(
							[C.joinedSet(C.collateC(C.asText(publishedColumns.col("attname"))), C.text(", "))],
							[publishedColumns.item],
							[
								C.eq(publishedColumns.col("attrelid"), publishedTables.col("oid")),
								C.any(publishedColumns.col("attnum"), published.col("prattrs"))
							]
						)
					),
					C.text("whole")
				])
			],
			[
				C.inNamespace(
					C.join(
						C.join(
							published.item,
							publications.item,
							C.eq(publications.col("oid"), published.col("prpubid"))
						),
						publishedTables.item,
						C.eq(publishedTables.col("oid"), published.col("prrelid"))
					),
					publishedSchemas,
					publishedTables.col("relnamespace")
				)
			],
			[C.eq(publications.col("pubname"), C.param(1, "name"))]
		)
	),
	what: "a published table's schema, its name and its description",
	row: ([schema, table, description]) =>
		schema === undefined || table === undefined || description === undefined
			? undefined
			: [schema, table, description]
}

/** A publication's facts by their keys (keyText): its own and each table's it publishes. */
const publicationFacts = (
	publication: string,
	own: ReadonlyArray<string>,
	tables: ReadonlyArray<readonly [string, string, string]>
): ReadonlyMap<string, Described> => {
	const described = (subject: DescribedSubject, description: string) =>
		[keyText(subject), { subject, description }] as const
	return new Map([
		...Arr.map(own, (description) => described({ kind: "publication", publication }, description)),
		...Arr.map(tables, ([schema, table, description]) =>
			described({ kind: "publishedTable", publication, schema, table }, description)
		)
	])
}

/** The description a CREATE PUBLICATION of the snapshot's states, as publicationQuery and publishedTablesQuery read one
 * back. */
const expectedPublication = (s: CreatePublication): ReadonlyMap<string, Described> =>
	publicationFacts(
		s.name,
		["insert,update,delete,truncate generated s all false root false"],
		Arr.map(
			s.tables,
			(p) =>
				[
					p.table.schema,
					p.table.name,
					p.columns.kind === "whole"
						? "whole"
						: Arr.join(Arr.sort(p.columns.columns, Order.String), ", ")
				] as const
		)
	)

/**
 * The hooks that move every name qualified by an installed schema to its scratch schema (sql/transform.ts): an object
 * name, a relation a regclass value names, a named type, a qualified function, an extension operator and an
 * extension's schema. A collation is pg_catalog's, which is never a grizzle schema (PostgreSQL reserves the pg_ prefix).
 */
const scratchHooks = (scratchOf: ReadonlyMap<string, TypeSchema>): AstHooks => {
	const moved = (schema: string): string => scratchOf.get(schema) ?? schema
	const movedTypes = (schema: TypeSchema): TypeSchema => scratchOf.get(schema) ?? schema
	return {
		...identityHooks,
		objectName: (n) => ({ ...n, schema: moved(n.schema) }),
		typeRef: (t) => (t.kind === "named" ? { ...t, schema: movedTypes(t.schema) } : t),
		functionRef: (f) => ({ ...f, schema: moved(f.schema) }),
		expr: (e) =>
			e.kind === "binary" && e.schema !== undefined ? { ...e, schema: moved(e.schema) } : e,
		extension: (x) => ({ ...x, schema: moved(x.schema) })
	}
}

/**
 * What a manifest statement runs in the scratch schemas: an object of an installed schema, built in its scratch one,
 * each installed schema created as its scratch one and an index built in the transaction, never concurrently, and a
 * declared function handed over to the function owner in its scratch schema, as in its installed one; nothing for a
 * role, a membership, a grant, a default privilege, a database default, an extension, a comment or a query.
 */
const inScratch = (
	s: ReplayedStatement,
	scratchOf: ReadonlyMap<string, TypeSchema>
): ReadonlyArray<SqlStatement> => {
	const hooks = scratchHooks(scratchOf)
	switch (s.kind) {
		case "createSchema":
			return [{ ...s, name: scratchOf.get(s.name) ?? s.name }]
		case "createIndex":
			return [{ ...transformCreateIndex(s, hooks), concurrently: false }]
		case "createTable":
		case "alterTable":
		case "createDomain":
		case "createConstant":
		case "stubConstant":
		case "packConstant":
		case "storedTableShape":
		case "createView":
		case "createPolicy":
		case "createFunction":
		case "createDeclaredFunction":
		case "handOverFunction":
		case "createRowType":
		case "createImmutableGuardTrigger":
		case "createConstraintTrigger":
		case "createJudgeMarker":
		case "createTransitionTrigger":
		case "createSecret":
			return [transformStatement(s, hooks)]
		case "createPublication":
		case "createRole":
		case "alterRole":
		case "grantRole":
		case "revokeConnect":
		case "holdRole":
		case "adoptRole":
		case "grant":
		case "grantColumns":
		case "revoke":
		case "alterDefaultPrivileges":
		case "createExtension":
		case "comment":
		case "select":
			return []
	}
}

/** The role of `of` `stem` past PostgreSQL's longest identifier under the installation's role prefix, as the
 * snapshot's refusal, IdentifierTooLong. */
export const roleTooLong = (
	of: "login" | "role",
	stem: string,
	fault: InstalledRoleTooLong
): CompileError =>
	CompileError.make({
		_tag: "IdentifierTooLong",
		at: SourceLoc("rolePrefix", []),
		declaration: `${of} ${stem}`,
		identifier: fault.role,
		bytes: fault.bytes,
		limit: fault.limit
	})

/** A replayed statement's variable no installation fills, as the snapshot's refusal: a manifest that names a role by
 * no stem, or a role the installation's role prefix makes too long. */
const unfilled = (fault: VariableFault): CompileError =>
	fault.kind === "roleTooLong"
		? roleTooLong("role", fault.name, fault)
		: malformedArtifact("manifest", [], `a role named by its stem, not ${fault.name}`)

/** A statement of the replay: its text and the object of the manifest it builds. */
interface ReplayText {
	readonly object: string
	readonly text: EmittedText
}

/**
 * The texts that build `objects` in the scratch schemas, in the manifest's order, one text a command, as a driver sends
 * a statement of several, each policy's role and each function's owner filled as the installation names it.
 */
const scratchStatements = (
	objects: ReadonlyArray<ReplayedObject>,
	scratchOf: ReadonlyMap<string, TypeSchema>,
	installation: InstallationNames
): Result.Result<ReadonlyArray<ReplayText>, CompileError> => {
	const texts: Array<ReplayText> = []
	for (const o of objects) {
		for (const d of Arr.flatMap(o.statements, (s) => inScratch(s, scratchOf))) {
			const commands = emitCommands(d)
			if (!commands.ok) {
				return Result.fail(commands.error)
			}
			for (const command of commands.value) {
				const filled = filledText(command, (text) => resolveVariables(text, installation))
				if (!filled.ok) {
					return Result.fail(unfilled(filled.error))
				}
				texts.push({ object: o.ident, text: filled.value })
			}
		}
	}
	return Result.succeed(texts)
}

/**
 * A text deparsed in the scratch schemas as it reads in the installed ones: each scratch name quoted, as grizzle's
 * printer writes it into a function body, becomes the quoted installed name, and each scratch name bare, as PostgreSQL
 * prints it, becomes the installed name as PostgreSQL prints it (`printed`, from quote_ident). A scratch name is
 * `grizzle_admission_` and a digest, so no scratch name holds another.
 */
const fromScratch =
	(
		names: ReadonlyArray<{
			readonly scratch: string
			readonly schema: string
			readonly printed: string
		}>
	) =>
	(text: string): string =>
		Arr.reduce(names, text, (t, n) =>
			pipe(
				t,
				Str.replaceAll(quoteIdent(n.scratch), quoteIdent(n.schema)),
				Str.replaceAll(n.scratch, n.printed)
			)
		)

/** A described fact as compareDescriptions reads it: what it is about, and its description. */
interface Described {
	readonly subject: DescribedSubject
	readonly description: string
}

/**
 * The installed descriptions against the snapshot's, each by its key: each key only one side has, missing or
 * unexpected, and each key whose descriptions differ, by its two descriptions, named as the database's.
 */
const compareDescriptions = (
	expected: ReadonlyMap<string, Described>,
	installed: ReadonlyMap<string, Described>
): ReadonlyArray<DriftMismatch> => {
	const out: Array<DriftMismatch> = []
	const fact = (d: Described): DriftFact => ({ ...d.subject, description: d.description })
	for (const [key, want] of expected) {
		const have = installed.get(key)
		if (have === undefined) {
			out.push({ kind: "missing", fact: fact(want) })
		} else if (have.description !== want.description) {
			out.push({
				kind: "differs",
				subject: have.subject,
				expected: want.description,
				installed: have.description
			})
		}
	}
	for (const [key, have] of installed) {
		if (!expected.has(key)) {
			out.push({ kind: "unexpected", fact: fact(have) })
		}
	}
	return out
}

/** A setting difference of the role `role` as facts. */
const settingFacts = (d: SettingDifference, role: string): ReadonlyArray<DriftMismatch> => {
	const subject: SettingSubject = { kind: "setting", role, scope: d.scope, parameter: d.parameter }
	switch (d.kind) {
		case "missing":
		case "unexpected":
			return [{ kind: d.kind, fact: { ...subject, value: d.value } }]
		case "differs":
			return [{ kind: "differs", subject, expected: d.expected, installed: d.observed }]
	}
}

const privilegeFact = (d: PrivilegeDifference, role: string): DriftMismatch => ({
	kind: d.kind,
	fact: {
		kind: "privilege",
		role,
		privilege: d.privilege,
		family: d.family,
		object: d.object
	}
})

/**
 * A membership's or a member's facts, `fact` naming the pair with its options: one the snapshot grants is held exactly
 * WITH INHERIT FALSE, SET TRUE and no ADMIN; one beyond it is reported for what it opens (roles.ts
 * membershipDifferences, memberDifferences).
 */
const membershipFacts = (
	d: MembershipDifference,
	fact: (options: GrantOptions) => DriftFact
): ReadonlyArray<DriftMismatch> => {
	switch (d.kind) {
		case "missing":
			return [{ kind: "missing", fact: fact("exact") }]
		case "options":
			return [
				{ kind: "missing", fact: fact("exact") },
				{ kind: "unexpected", fact: fact("other") }
			]
		case "unexpected":
			return [{ kind: "unexpected", fact: fact("any") }]
	}
}

const command = (sql: EmittedText): BatchStatement => oneShotStatement(sql, [])

/** A catalog statement's place in a flight: its rows read back from the flight's outcomes, at the position it was sent
 * at, captured when it was sent (Sending), so no reader counts positions. */
interface Slot<Row> {
	readonly rows: (
		outcomes: ReadonlyArray<BatchOutcome>
	) => Result.Result<ReadonlyArray<Row>, CatalogRowRefused>
	readonly row: (outcomes: ReadonlyArray<BatchOutcome>) => Result.Result<Row, CatalogRowRefused>
}

/** Where in its flight the replay sits: its first statement's position, and the object each of its statements builds,
 * in order. */
export interface ReplayRange {
	readonly from: number
	readonly objects: ReadonlyArray<string>
}

/**
 * A statement of a drift check's flight, and what it is: a command, whose outcome nothing reads, a statement of the
 * replay among them, or a read of the catalog query `query`, read through the slot it is sent into. A reader of the
 * flight reads which it is from here, never from its text.
 */
export type FlightStatement =
	| { readonly kind: "command"; readonly statement: BatchStatement }
	| {
			readonly kind: "read"
			readonly query: CatalogQuery<unknown>
			readonly statement: BatchStatement
	  }

/** A flight's statements as they are sent, in order (FlightStatement): a command, the replay, whose place the flight's
 * failure is located by, or a catalog query. */
interface Sending {
	readonly sent: ReadonlyArray<FlightStatement>
	readonly command: (sql: EmittedText) => void
	readonly replay: (texts: ReadonlyArray<ReplayText>) => ReplayRange
	readonly query: <Row>(query: CatalogQuery<Row>, params: ReadonlyArray<ParamText>) => Slot<Row>
}

/** `read`'s statements sent into `flight` under `advice` (advisedUnder). */
type Advised = <A>(flight: Sending, advice: string, read: () => A) => A

/**
 * `read`'s statements sent into `flight` under `advice`, under each PlanAdvice of the database: under `pinned`, the
 * plans a pinned read states (sql/catalog.ts PinnedArm), then the advice set to none, so no other read of the flight is
 * planned under it; under `absent`, as they are, the database having no pg_plan_advice whose setting it would be.
 */
const advisedUnder: { readonly [M in PlanAdvice]: Advised } = {
	pinned: (flight, advice, read) => {
		flight.command(adviseCatalogReads(advice))
		const out = read()
		flight.command(adviseCatalogReads(""))
		return out
	},
	absent: (_flight, _advice, read) => read()
}

const sending = (): Sending => {
	const flight: Array<FlightStatement> = []
	const sent = (statement: FlightStatement): number => flight.push(statement) - 1
	return {
		sent: flight,
		command: (sql) => {
			sent({ kind: "command", statement: command(sql) })
		},
		replay: (texts) => {
			const from = flight.length
			for (const t of texts) {
				sent({ kind: "command", statement: command(t.text) })
			}
			return { from, objects: Arr.map(texts, (t) => t.object) }
		},
		query: (query, params) => {
			const at = sent({ kind: "read", query, statement: oneShotStatement(query.sql, params) })
			return {
				rows: (outcomes) => catalogRows(query, outcomeRows(outcomes, at)),
				row: (outcomes) => catalogRow(query, outcomeRows(outcomes, at))
			}
		}
	}
}

/**
 * The mismatches of a flight by fact. Each is found once: a description by its key, the database's settings once, and
 * every other fact by its role or extension.
 */
const sorted = (mismatches: ReadonlyArray<DriftMismatch>): ReadonlyArray<DriftMismatch> =>
	Arr.map(
		Arr.sort(
			Arr.map(mismatches, (m) => ({ fact: mismatchFact(m), kind: m.kind, mismatch: m })),
			Order.Struct({ fact: Order.String, kind: Order.String })
		),
		(m) => m.mismatch
	)

/**
 * A row of the drift check's proofs (deploy/ledger/ledger.ts proofsTable): an object's manifest identity, its proof
 * digest (deploy/admission/proof.ts) and the digest of PostgreSQL's description of it (descriptionDigest).
 */
export interface ProofRow {
	readonly object: string
	readonly ddl: string
	readonly description: string
}

/** The proofs' rows statement of `statements` (proofStatements), each row its three texts as a migrate wrote them. */
const proofRowsQuery = (statements: ProofStatements): CatalogQuery<ProofRow> => ({
	sql: statements.rows.text,
	what: "a proof's object, its proof digest and its description's digest",
	row: ([object, ddl, description]) =>
		object === undefined || ddl === undefined || description === undefined
			? undefined
			: { object, ddl, description }
})

/**
 * The catalog read of whether a schema's proofs' table exists (migrate/ledger.ts tableExists): it does not before the
 * migration that creates it, and then no statement names it, so no refusal of a missing relation is ever read as none.
 */
export const proofsExistRead = (schema: string): BatchStatement =>
	oneShotStatement(tableExists.sql, [textParam(schema), textParam(proofsTableName)])

/** Whether a schema's proofs' table exists, from its catalog read's answer (proofsExistRead). */
export const proofsPresence = (
	exists: ApartAnswer
): Result.Result<"absent" | "present", ServerError | CatalogRowRefused> =>
	Result.map(apartRow(tableExists, exists), (present) => (present ? "present" : "absent"))

/** The read of a schema's proofs' rows, sent only where their catalog read found the table. */
export const proofRowsRead = (statements: ProofStatements): BatchStatement =>
	oneShotStatement(statements.rows.text, [])

/**
 * The proofs by object, from their rows read's answer (proofRowsRead). A row is a fact about the server
 * (deploy/ledger/ledger.ts proofsTable), so reading them apart from the drift check's snapshot loses nothing.
 */
export const heldProofs = (
	statements: ProofStatements,
	rows: ApartAnswer
): Result.Result<ReadonlyMap<string, ProofRow>, ServerError | CatalogRowRefused> =>
	Result.map(
		apartRows(proofRowsQuery(statements), rows),
		(held) => new Map(Arr.map(held, (row) => [row.object, row] as const))
	)

/**
 * What the server says of itself that a description is a function of beside the statements replayed: its version, as a
 * number and as its build names it (a packager's 19.0, "19.0 (Ubuntu 19.0-1.pgdg26.04+1)", is 190000 as 19.0 is), the
 * role the check runs as, which owns every object a replay creates and every installed one, and each extension with its
 * version, by name, whose types, operators and classes a deparse may spell.
 */
export interface ServerEnvironment {
	readonly versionNumber: string
	readonly version: string
	readonly user: string
	readonly extensions: string
}

const environmentQuery: CatalogQuery<ServerEnvironment> = (() => {
	const x = C.from("pg_extension", "x")
	return {
		sql: emitCatalog(
			C.query(
				[
					C.catalogCall("current_setting", [C.text("server_version_num")]),
					C.catalogCall("current_setting", [C.text("server_version")]),
					C.asText(C.currentUser),
					C.coalesce([
						C.scalar(
							C.query(
								[
									C.joinedSet(
										C.collateC(
											C.concat([
												C.asText(x.col("extname")),
												C.text(" "),
												C.asText(x.col("extversion"))
											])
										),
										C.text(", ")
									)
								],
								[x.item],
								[]
							)
						),
						C.text("")
					])
				],
				[],
				[]
			)
		),
		what: "the server's version, its role and its extensions",
		row: ([versionNumber, version, user, extended]) =>
			versionNumber === undefined ||
			version === undefined ||
			user === undefined ||
			extended === undefined
				? undefined
				: { versionNumber, version, user, extensions: extended }
	}
})()

/** The read of what the server says of itself that every proof digest digests (ServerEnvironment), sent apart. */
export const environmentRead: BatchStatement = oneShotStatement(environmentQuery.sql, [])

/** The server's environment, from its read's answer (environmentRead). */
export const serverEnvironment = (
	answer: ApartAnswer
): Result.Result<ServerEnvironment, ServerError | CatalogRowRefused> =>
	apartRow(environmentQuery, answer)

/**
 * The objects the drift check of `snapshot` replays at most, by their identities, before the files that reach it run:
 * every described object no proof of `proofs` proves by its digest under the server's environment `server` (a new
 * object, or one whose statements, whose dependencies' or whose environment moved), and every object one of them is
 * created after (deploy/admission/proof.ts replayedOver), as driftCheck replays them. An object whose installed
 * description is no longer its proof's is replayed too, but that is drift, which the check refuses; and a file that
 * changes the environment itself, an extension's version, moves every digest. So it bounds the replay of an apply that
 * changes neither, which a schema holding no proof replays whole.
 */
export const replayBound = (
	snapshot: DeploySnapshot,
	installation: InstallationNames,
	server: ServerEnvironment,
	proofs: ReadonlyMap<string, ProofRow>
): ReadonlySet<string> => {
	const { objects } = manifestStatements(snapshot)
	const unproven = new Set(
		Arr.flatMap(
			proofDigests(objects, proofEnvironment(server, installation)),
			({ object, digest }) =>
				isDescribed(object.ident) && proofs.get(object.ident)?.ddl !== digest ? [object.ident] : []
		)
	)
	return new Set(Arr.map(replayedOver(objects, unproven), (o) => o.ident))
}

/** Texts as one, each framed by its length, so one text frames exactly one list: texts PostgreSQL and grizzle hold,
 * well-formed (`wellFormed`). */
const framed = (texts: ReadonlyArray<string>): WellFormedText =>
	wellFormed(
		Arr.join(
			Arr.map(texts, (t) => `${t.length}:${t}`),
			""
		)
	)

/**
 * The environment every proof digest digests (deploy/admission/proof.ts): the server's (ServerEnvironment), the text of
 * the statement that describes a schema, and the installation's names, which fill a replayed policy's roles.
 */
const proofEnvironment = (server: ServerEnvironment, installation: InstallationNames): string =>
	sha256Hex(
		framed([
			server.versionNumber,
			server.version,
			server.user,
			server.extensions,
			descriptions.sql,
			installation.database,
			installation.roles.kind === "stems" ? "stems" : `prefixed ${installation.roles.prefix}`
		])
	)

/**
 * Whether PostgreSQL describes an object of each kind of manifest identity, every kind decided here, so a new kind is a
 * type error until it is: the objects a fact names (descriptionRead), which the drift check owns its facts by, proves
 * and replays, a declared function's row type (`type:`, a composite, its relation and its columns) among them; and the
 * kinds with no description (a role, a membership, a grant, the publication, an extension, and a validation's
 * identity, `other`), which the reads beside the descriptions judge.
 */
const describedKind: { readonly [K in GraphIdent["kind"]]: boolean } = {
	schema: true,
	extension: false,
	role: false,
	membership: false,
	privileges: false,
	publication: false,
	domain: true,
	type: true,
	table: true,
	view: true,
	index: true,
	statistics: true,
	function: true,
	rowSecurity: true,
	replicaIdentity: true,
	tableStorage: true,
	column: true,
	constraint: true,
	trigger: true,
	policy: true,
	other: false
}

const isDescribed = (ident: string): boolean => describedKind[parseIdent(ident).kind]

/**
 * The object of the installation a fact is a fact of, among the objects it describes (`described`): the object it
 * describes, where the manifest holds it, else the relation it lies in, where the manifest holds that, as a column its
 * table's CREATE TABLE declares is the table's; none for a fact of nothing the installation creates.
 */
const factOwner = (described: ReadonlySet<string>, f: Fact): string | undefined =>
	described.has(f.object) ? f.object : described.has(f.within) ? f.within : undefined

const byKey: Order.Order<Fact> = Order.Struct({ key: Order.String })

/**
 * The digest of an object's description, its facts in key order, each key and description framed by its length: what
 * the proofs record of what PostgreSQL describes of the object. An object with no fact has the digest of none.
 */
const descriptionDigest = (facts: ReadonlyArray<Fact>): string =>
	sha256Hex(
		framed(
			Arr.flatMap(Arr.sort(facts, byKey), (f: Fact): ReadonlyArray<string> => [
				f.key,
				f.description
			])
		)
	)

/** Facts as compareDescriptions reads them: each key with what it is about and its description. */
const keyed = (facts: ReadonlyArray<Fact>): ReadonlyMap<string, Described> =>
	new Map(
		Arr.map(
			facts,
			(f) =>
				[
					f.key,
					{
						subject: { kind: "object", key: f.key, object: f.object, within: f.within },
						description: f.description
					}
				] as const
		)
	)

/**
 * What a migrate records of a drift check that found no drift: nothing, where the proofs hold the check's rows already
 * (`held`); else every row the check found (`record`), each object of the installation PostgreSQL describes by its
 * proof digest and its installed description's digest, in identity order, in place of the ones it read.
 */
export type ProofRecord =
	| { readonly kind: "held" }
	| { readonly kind: "record"; readonly rows: ReadonlyArray<ProofRow> }

/**
 * What a drift check found: every mismatch, by fact; the manifest identity of every object it replayed, in install
 * order (driftCheck); and what a migrate records of its proofs (ProofRecord).
 */
export interface DriftVerdict {
	readonly mismatches: ReadonlyArray<DriftMismatch>
	readonly replayed: ReadonlyArray<string>
	readonly proofs: ProofRecord
}

/**
 * What the drift check's second flight carries: the replay, where it sits among the flight's statements, and how the
 * flight's outcomes read.
 */
export interface DriftReplay {
	readonly replay: ReplayRange
	readonly read: (
		second: ReadonlyArray<BatchOutcome>
	) => Result.Result<DriftVerdict, CatalogRowRefused>
}

/**
 * The drift check of a snapshot as its two flights (session.ts alongside): `first`, the reads of the installed
 * database, each statement with what it is (FlightStatement), and `after`, the second flight made of the first's outcomes and of the proofs a read beside it found
 * (proofRowsQuery), by object.
 */
export interface DriftCheck {
	readonly first: ReadonlyArray<FlightStatement>
	readonly after: (
		proofs: ReadonlyMap<string, ProofRow>,
		first: ReadonlyArray<BatchOutcome>
	) => Result.Result<SecondFlight<DriftReplay>, CatalogRowRefused | CompileError>
}

/**
 * The drift check of `snapshot`'s schema, installed as `installation` names its roles (deploy/admission/roles.ts
 * installedExpectation), as the statements of driftTransaction's two flights, each read through the slot it is sent
 * into (Sending).
 *
 * The first flight reads the installed database, the snapshot it reads them in being the transaction's: the closed
 * search path first (sql/ast.ts closedSearchPath), against which every description is spelled, since PostgreSQL's
 * deparsers spell a name bare exactly when the path finds it first; the server's environment (ServerEnvironment); each
 * installed schema's name as PostgreSQL prints it, the installed schema's first and then each role's; each schema's
 * installed description; then each PL/pgSQL function's source, each extension's schema, the publications, the
 * owner's default privileges (none for the empty snapshot, which alters no default), and each login's and role's
 * login, settings, privileges, memberships and policies.
 *
 * Between the flights, on the host: each installed fact is its object's (factOwner), and every object the manifest
 * holds of a kind PostgreSQL describes is proven, or not. A proven one has a row of the proofs that holds its proof
 * digest (deploy/admission/proof.ts), under this server's environment, and the digest of its installed description:
 * the description that digest replayed to once, the object installed as it was then. Every other object is unproven:
 * one with no row (the first check, or a new object), one whose proof digest moved (its statements changed, or an
 * object it is created after, or the environment, which every digest digests), and one whose installed description is
 * no longer its row's, an edit by hand among them.
 *
 * The second flight replays every unproven object and every object one is created after (deploy/admission/proof.ts
 * replayedOver) into the scratch schemas, then reads each scratch schema's description. The facts of the unproven
 * objects, and every fact no object of the manifest owns, are compared fact by fact, the scratch ones renamed to the
 * installed schemas (fromScratch): one only the replay has is missing, one only the database has unexpected, one both
 * have with two descriptions differs. A proven object needs no replay, and one replayed only for an unproven one
 * created after it is held to its proof alone: its installed description is the one its proof says it has. So the
 * replay is bounded by the unproven objects and what they are created after, the whole manifest when no row proves
 * anything, and none when every object is proven.
 */
export const driftCheck = (
	snapshot: DeploySnapshot,
	installation: InstallationNames,
	folders: ReadonlyArray<DriftFolder>
): Result.Result<DriftCheck, CompileError> =>
	Result.gen(function* () {
		const advised = advisedUnder[snapshot.planAdvice]
		const schema = levelsRoot(snapshot.levels).schema
		const { objects, statements } = manifestStatements(snapshot)
		const sources = recordedSources(snapshot)
		const schemas = judgedSchemas(statements, schema)
		const scratchOf = new Map(Arr.map(schemas, (s) => [s, scratchSchema(s)] as const))
		const createdExtensions = Arr.flatMap(statements, (s) =>
			s.kind === "createExtension" ? [s] : []
		)
		const roles: Array<RoleExpectation<ClusterRole>> = []
		const decoder = decoderLoginOf(snapshot.manifest.objects)
		for (const created of manifestRoles(statements)) {
			const expected = roleExpectation(statements, schema, created, decoder)
			const installed = installedExpectation(expected, installation.roles)
			if (!installed.ok) {
				return yield* Result.fail(
					roleTooLong(expected.kind === "login" ? "login" : "role", created.name, installed.error)
				)
			}
			roles.push(installed.value)
		}
		const described = new Set(Arr.flatMap(objects, (o) => (isDescribed(o.ident) ? [o.ident] : [])))
		const flight = sending()
		flight.command(emitCatalog(C.setClosedSearchPath))
		const environment = flight.query(environmentQuery, [])
		const printed = Arr.map(schemas, (s) => ({
			schema: s,
			slot: flight.query(quotedIdent, [textParam(s)])
		}))
		const installedFacts = advised(flight, descriptionAdvice, () =>
			Arr.map(schemas, (s) => flight.query(descriptions, [textParam(s), textParam(s)]))
		)
		const installedSources = flight.query(sourcesQuery, [
			textArrayParam(Arr.dedupe(Arr.map(sources, (r) => r.function.schema)))
		])
		const extensionSchemas = Arr.map(createdExtensions, (x) => ({
			extension: x,
			slot: flight.query(extensionSchema, [textParam(x.name)])
		}))
		const publicationReads = Arr.map(
			Arr.flatMap(statements, (s) => (s.kind === "createPublication" ? [s] : [])),
			(s) => ({
				publication: s.name,
				expected: expectedPublication(s),
				own: flight.query(publicationQuery, [textParam(s.name)]),
				tables: flight.query(publishedTablesQuery, [textParam(s.name)])
			})
		)
		const defaults = Arr.map(defaultPrivilegesExpectations(statements, schema), (expectation) => ({
			expectation,
			slot: flight.query(defaultPrivilegesQuery(), defaultPrivilegesParams(expectation))
		}))
		const publicDatabase = flight.query(publicDatabaseQuery, [])
		const roleReads = Arr.map(roles, (r) => ({
			expectation: r,
			attributes: flight.query(attributesQuery, [textParam(r.role)]),
			settings: flight.query(settingsQuery, [textParam(r.role)]),
			/**
			 * Its privileges judged against the snapshot's, or, for the writer (RoleExpectation `flights`), left to its
			 * generations: its grants are its active flight generations' besides its standing ones, which migrate grants
			 * and retire revokes, so no snapshot holds them all.
			 */
			privileges:
				r.kind === "flights"
					? ({ kind: "generations" } as const)
					: ({
							kind: "judged",
							slot: advised(flight, privilegesAdvice, () =>
								flight.query(privilegesQuery, privilegesParams(r))
							)
						} as const),
			memberships: flight.query(membershipsQuery, [textParam(r.role)]),
			members: flight.query(membersQuery, [textParam(r.role), textParam(schema)]),
			policies: flight.query(policiesQuery, [
				textParam(r.role),
				textArrayParam(Arr.map(snapshot.levels, (l) => l.schema))
			])
		}))
		/** Every fact beside the descriptions that differs, from the first flight's outcomes. */
		const beside = (first: ReadonlyArray<BatchOutcome>) =>
			Result.gen(function* () {
				const out: Array<DriftMismatch> = [
					...sourceMismatches(sources, yield* installedSources.rows(first), folders)
				]
				for (const { extension: x, slot } of extensionSchemas) {
					const at = yield* slot.rows(first)
					if (!at.includes(x.schema)) {
						out.push({
							kind: "missing",
							fact: { kind: "extension", extension: x.name, schema: x.schema }
						})
					}
				}
				for (const { publication, expected, own, tables } of publicationReads) {
					const held = publicationFacts(
						publication,
						yield* own.rows(first),
						yield* tables.rows(first)
					)
					for (const mismatch of compareDescriptions(expected, held)) {
						out.push(mismatch)
					}
				}
				for (const { expectation, slot } of defaults) {
					const owned = yield* slot.rows(first)
					for (const d of defaultPrivilegeDifferences(owned, expectation)) {
						out.push({ kind: d.kind, fact: { kind: "defaultPrivilege", grant: d.grant } })
					}
				}
				for (const d of yield* publicDatabase.rows(first)) {
					out.push(privilegeFact(d, "PUBLIC"))
				}
				for (const read of roleReads) {
					const r = read.expectation
					for (const d of attributeDifferences(yield* read.attributes.rows(first), r)) {
						switch (d.kind) {
							case "existence":
								out.push({ kind: "missing", fact: { kind: "role", role: r.role } })
								break
							case "attribute": {
								const held = (h: boolean): DriftFact => ({
									kind: "roleAttribute",
									role: r.role,
									attribute: d.attribute,
									held: h
								})
								out.push({ kind: "missing", fact: held(d.expected) })
								out.push({ kind: "unexpected", fact: held(!d.expected) })
								break
							}
							case "connections":
								out.push({
									kind: "differs",
									subject: { kind: "connectionLimit", role: r.role },
									expected: d.expected,
									installed: d.installed
								})
								break
						}
					}
					for (const d of roleDifferences(yield* read.settings.rows(first), r)) {
						for (const fact of settingFacts(d, r.role)) {
							out.push(fact)
						}
					}
					if (read.privileges.kind === "judged") {
						for (const d of yield* read.privileges.slot.rows(first)) {
							out.push(privilegeFact(d, r.role))
						}
					}
					for (const d of membershipDifferences(yield* read.memberships.rows(first), r)) {
						for (const fact of membershipFacts(d, (options) => ({
							kind: "membership",
							role: r.role,
							of: d.role,
							options
						}))) {
							out.push(fact)
						}
					}
					const members = yield* read.members.rows(first)
					if (r.kind === "flights") {
						if (!holdingHeld(members)) {
							out.push({ kind: "missing", fact: { kind: "holding", role: r.role } })
						}
					} else if (!adoptionHeld(members)) {
						out.push({ kind: "missing", fact: { kind: "adoption", role: r.role } })
					}
					for (const d of memberDifferences(members, r)) {
						for (const fact of membershipFacts(d, (options) => ({
							kind: "member",
							role: r.role,
							member: d.role,
							options
						}))) {
							out.push(fact)
						}
					}
					for (const policy of yield* read.policies.rows(first)) {
						out.push({
							kind: "unexpected",
							fact: { kind: "policy", role: r.role, policy: policy.name, table: policy.table }
						})
					}
				}
				return out
			})
		return {
			first: flight.sent,
			after: (proofs, first) =>
				Result.gen(function* () {
					const names: Array<{ scratch: string; schema: string; printed: string }> = []
					for (const p of printed) {
						names.push({
							scratch: scratchSchema(p.schema),
							schema: p.schema,
							printed: yield* p.slot.row(first)
						})
					}
					const rename = fromScratch(names)
					const installed: Array<Fact> = []
					for (const slot of installedFacts) {
						for (const f of yield* slot.rows(first)) {
							installed.push(f)
						}
					}
					const owned = Arr.groupBy(
						Arr.flatMap(installed, (f) => {
							const by = factOwner(described, f)
							return by === undefined ? [] : [{ by, fact: f }]
						}),
						(o) => o.by
					)
					const proved = proofDigests(
						objects,
						proofEnvironment(yield* environment.row(first), installation)
					)
					const rows = Arr.sort(
						Arr.flatMap(proved, ({ object, digest }): ReadonlyArray<ProofRow> =>
							described.has(object.ident)
								? [
										{
											object: object.ident,
											ddl: digest,
											description: descriptionDigest(
												Arr.map(owned[object.ident] ?? [], (o) => o.fact)
											)
										}
									]
								: []
						),
						Order.Struct({ object: Order.String })
					)
					const proves = (row: ProofRow): boolean => {
						const held = proofs.get(row.object)
						return (
							held !== undefined && held.ddl === row.ddl && held.description === row.description
						)
					}
					const unproven = new Set(Arr.flatMap(rows, (row) => (proves(row) ? [] : [row.object])))
					const record: ProofRecord =
						unproven.size === 0 && proofs.size === rows.length
							? { kind: "held" }
							: { kind: "record", rows }
					const replayed = replayedOver(objects, unproven)
					/**
					 * A fact compared fact by fact: an unproven object's, or one no object owns. An object replayed only for one
					 * created after it stands proven, its installed description its proof's.
					 */
					const isCompared = (f: Fact): boolean => {
						const by = factOwner(described, f)
						return by === undefined || unproven.has(by)
					}
					const texts = yield* scratchStatements(replayed, scratchOf, installation)
					const second = sending()
					const replay = second.replay(texts)
					const scratchFacts = advised(second, descriptionAdvice, () =>
						Arr.map(schemas, (s) =>
							second.query(descriptions, [textParam(scratchSchema(s)), textParam(s)])
						)
					)
					const besides = yield* beside(first)
					const read = (outcomes: ReadonlyArray<BatchOutcome>) =>
						Result.gen(function* () {
							const expected: Array<Fact> = []
							for (const slot of scratchFacts) {
								for (const f of yield* slot.rows(outcomes)) {
									const renamed = { ...f, key: rename(f.key), description: rename(f.description) }
									if (isCompared(renamed)) {
										expected.push(renamed)
									}
								}
							}
							const compared = Arr.filter(installed, isCompared)
							const verdict: DriftVerdict = {
								mismatches: sorted([
									...compareDescriptions(keyed(expected), keyed(compared)),
									...besides
								]),
								replayed: Arr.map(replayed, (o) => o.ident),
								proofs: record
							}
							return verdict
						})
					return {
						statements: Arr.map(second.sent, (st) => st.statement),
						value: { replay, read }
					}
				})
		}
	})

/** The ledger's facts: its latest complete target is the snapshot's, and no folder is partial. */
export const ledgerMismatches = (
	snapshot: DeploySnapshot,
	state: LedgerState
): ReadonlyArray<DriftMismatch> => {
	const out: Array<DriftMismatch> = []
	if (state.latest !== snapshot.fingerprint) {
		out.push({
			kind: "differs",
			subject: { kind: "ledgerLatest" },
			expected: snapshot.fingerprint,
			installed: state.latest
		})
	}
	if (state.kind === "partial") {
		out.push({ kind: "unexpected", fact: { kind: "ledgerPartial", folder: state.partial.folder } })
	}
	return out
}
