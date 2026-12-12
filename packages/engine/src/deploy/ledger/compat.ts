/**
 * What a migration folder is to the snapshots before it, derived at migrate time from its own SQL files, never declared
 * by a person and never recorded in meta.json (CONTRIBUTING.md, the settled decision on format crossings): `compatible`, where every statement of
 * every file only adds what a statement compiled at an earlier snapshot can neither name nor observe, so a Db compiled at
 * the folder's source runs every statement it holds, with the same answers and refusals, against the catalog the
 * folder leaves; `breaking` otherwise, naming the first statement that is not (FolderStep). The snapshot guard admits a
 * Db at any target of the run of compatible folders that ends at the ledger's head (deploy/ledger/ledger.ts runTable,
 * physical/ddl/ledger.ts snapshotGuardDdl), so a blue/green deploy's old tasks keep serving across an index build.
 *
 * The recogniser is closed and refuses by default: a statement is compatible only where its tokens, as PostgreSQL's
 * scanner reads them (sql/lexer.ts), are one of the shapes below, and every other statement, one the scanner cannot
 * read among them, is breaking. A statement it does not know can only shrink the run, never admit a Db wrongly. It reads
 * the statements as written, whoever wrote them: a person's CREATE INDEX CONCURRENTLY is as compatible as a draft's.
 *
 * Compatible (StatementClass):
 * - `index`: CREATE INDEX [CONCURRENTLY] [IF NOT EXISTS] <name> ON ..., not UNIQUE: an access path, which no answer
 *   depends on; plan advice pins each earlier statement's plan by the indexes it names, which it leaves;
 * - `rebuild`: DROP INDEX [CONCURRENTLY] IF EXISTS <name>, of one index the folder creates: the drafted rebuild a
 *   no-transaction file runs before each concurrent build, so a rerun after a failed build starts clean;
 * - `indexDrop`: DROP INDEX [CONCURRENTLY] [IF EXISTS] <name> of one index the folder does not create, under an
 *   installation whose plan advice is `absent`, where the catalog holds it plain or not at all (indexDropClass);
 * - `comment`: COMMENT ON ...;
 * - `extension`: CREATE EXTENSION of an extension proven to add nothing an earlier statement resolves to, at the version
 *   it states, the one PostgreSQL 19.0 installs (provenExtensions), with no CASCADE;
 * - `statistics`: CREATE STATISTICS ...: planner facts alone;
 * - `create`: CREATE TABLE, TYPE, DOMAIN or VIEW of a name, no OR REPLACE, which fails where the name stands, so the
 *   object is new; a table only where every REFERENCES it states names a table the folder creates, and neither PARTITION
 *   OF, INHERITS, a query nor WITH states it; a type not a range, whose constructor functions a call may resolve to;
 * - `created`: ALTER TABLE of a table the folder creates, every REFERENCES naming one too; CREATE [CONSTRAINT] TRIGGER on
 *   one;
 * - `grantCreated`, `revokeCreated`: GRANT or REVOKE ... ON objects the folder creates, each of them;
 * - `lock`: the transaction-scoped advisory lock every drafted Setup file takes first (lockClass).
 *
 * Breaking, each by its class: `replace`, CREATE OR REPLACE, which may redefine what an earlier statement calls;
 * `uniqueIndex`, a new constraint an earlier write may break; `function`, CREATE FUNCTION or PROCEDURE, or a range type
 * with its constructors, whose new signature may win the overload resolution of an earlier call of its name;
 * `extension`, an extension no proof reads (provenExtensions); `references`, a reference to a table the
 * folder does not create, whose new RI triggers fire on that table's deletes and updates; `existing`, an ALTER, a
 * trigger, a grant, a revocation or a drop of an object the folder does not create, a role's grant among them, an
 * index's rename, and its drop under `pinned` plan advice or of a unique index, among them, since
 * plan advice names indexes; `data`, a statement that reads or writes rows or runs a routine (INSERT, UPDATE, DELETE,
 * MERGE, TRUNCATE, COPY, SELECT, DO, CALL); `setting`, SET or RESET; `unread`, one the scanner cannot read; `other`,
 * every other.
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { PlanAdvice } from "#compiler/core/advice.ts"
import { lex, type Token } from "#compiler/sql/lexer.ts"

/** A compatible statement's class (see the header). */
export type CompatibleClass =
	| "index"
	| "rebuild"
	| "comment"
	| "extension"
	| "statistics"
	| "create"
	| "created"
	| "grantCreated"
	| "revokeCreated"
	| "lock"
	| "indexDrop"

/** A breaking statement's class (see the header). */
export type BreakingClass =
	| "replace"
	| "uniqueIndex"
	| "function"
	| "references"
	| "extension"
	| "existing"
	| "data"
	| "setting"
	| "unread"
	| "other"

/** What one statement of a folder is to the snapshots before the folder (see the header). */
export type StatementClass =
	| { readonly kind: "compatible"; readonly class: CompatibleClass }
	| { readonly kind: "breaking"; readonly class: BreakingClass }

/**
 * What a folder is to the snapshots before it: `compatible`, every statement of every file compatible; `breaking`, at
 * the first statement that is not, its file, its place in the file from 1, and its class.
 */
export type FolderStep =
	| { readonly kind: "compatible" }
	| {
			readonly kind: "breaking"
			readonly file: string
			readonly statement: number
			readonly class: BreakingClass
	  }

/** One file of a folder as the recogniser reads it: its name and its statements, as split, filled where they run. */
export interface StepFile {
	readonly name: string
	readonly statements: ReadonlyArray<string>
}

/** What each breaking class says of the statement it names, for migrate's report. */
const breakingReasons: { readonly [C in BreakingClass]: string } = {
	replace: "CREATE OR REPLACE may redefine what an earlier snapshot's statements call",
	uniqueIndex: "a unique index is a new constraint an earlier snapshot's writes may break",
	function: "a new function or procedure may win an earlier call's overload resolution",
	references: "a reference to a table the folder does not create adds triggers to that table",
	extension:
		"an extension whose script is not proven to add nothing an earlier statement resolves to (casts are global)",
	existing: "it alters, drops, renames or revokes on an object the folder does not create",
	data: "it reads or writes rows or runs a routine",
	setting: "it sets a setting",
	unread: "PostgreSQL's scanner cannot read it",
	other: "it is no statement the recogniser reads as compatible"
}

const compatible = (c: CompatibleClass): StatementClass => ({ kind: "compatible", class: c })
const breaking = (c: BreakingClass): StatementClass => ({ kind: "breaking", class: c })

/** An unquoted word as PostgreSQL folds it, ASCII letters to lower case (scan.l downcase_identifier). */
const folded = (text: string): string => {
	let out = ""
	for (const ch of text) {
		const c = ch.charCodeAt(0)
		out += c >= 0x41 && c <= 0x5a ? String.fromCharCode(c + 0x20) : ch
	}
	return out
}

/** A statement's tokens, read whole: `read`, every token, or `unread` where the scanner refused a run of it. */
type Tokens =
	| { readonly kind: "read"; readonly tokens: ReadonlyArray<Token> }
	| { readonly kind: "unread" }

const tokensOf = (statement: string): Tokens => {
	const { tokens, error } = lex(statement)
	return error === undefined ? { kind: "read", tokens } : { kind: "unread" }
}

/** Whether the token at `at` is the word `upper`. */
const isWord = (tokens: ReadonlyArray<Token>, at: number, upper: string): boolean => {
	const t = tokens[at]
	return t?.kind === "word" && t.upper === upper
}

/** Whether the token at `at` is the operator `text`. */
const isOperator = (tokens: ReadonlyArray<Token>, at: number, text: string): boolean => {
	const t = tokens[at]
	return t?.kind === "operator" && t.text === text
}

/** Whether the token at `at` is the punctuation `text`. */
const isPunct = (tokens: ReadonlyArray<Token>, at: number, text: string): boolean => {
	const t = tokens[at]
	return t?.kind === "punct" && t.text === text
}

/** The place past the words `words` read from `at` in order, or `at` itself where they do not all stand there. */
const past = (
	tokens: ReadonlyArray<Token>,
	at: number,
	words: NonEmptyReadonlyArray<string>
): number => (words.every((w, i) => isWord(tokens, at + i, w)) ? at + words.length : at)

/**
 * A name read at `at`: its parts, each an identifier as PostgreSQL folds it, joined by dots, and the place past it; no
 * parts where no identifier stands at `at`.
 */
interface ReadName {
	readonly parts: ReadonlyArray<string>
	readonly end: number
}

const nameAt = (tokens: ReadonlyArray<Token>, at: number): ReadName => {
	const parts: Array<string> = []
	let i = at
	for (;;) {
		const t = tokens[i]
		if (t === undefined || (t.kind !== "word" && t.kind !== "quotedIdent")) {
			return { parts, end: i }
		}
		parts.push(t.kind === "word" ? folded(t.text) : t.text)
		i += 1
		if (!isPunct(tokens, i, ".")) {
			return { parts, end: i }
		}
		i += 1
	}
}

/** A name's key, its parts joined so no two names share one. */
const keyOf = (parts: ReadonlyArray<string>): string => JSON.stringify(parts)

/** The place past the parenthesised run that opens at `at`, nested runs included; `at` where none opens there. */
const pastParens = (tokens: ReadonlyArray<Token>, at: number): number => {
	if (!isPunct(tokens, at, "(")) {
		return at
	}
	let depth = 0
	for (let i = at; i < tokens.length; i += 1) {
		if (isPunct(tokens, i, "(")) {
			depth += 1
		} else if (isPunct(tokens, i, ")")) {
			depth -= 1
			if (depth === 0) {
				return i + 1
			}
		}
	}
	return tokens.length
}

/** The words that name an object's kind after CREATE (and an index's UNIQUE), in the order the grammar states them. */
const createdKinds = ["TABLE", "TYPE", "DOMAIN", "VIEW", "FUNCTION", "PROCEDURE"] as const

/**
 * The names a statement creates, each by its key (keyOf): a table's, type's, domain's, view's, function's or
 * procedure's name as it is written after its kind, a function's without its arguments; an index's as the index's
 * schema qualifies it, the schema of the table it is on, as a later DROP INDEX names it.
 */
const createdBy = (tokens: ReadonlyArray<Token>): ReadonlyArray<string> => {
	if (!isWord(tokens, 0, "CREATE")) {
		return []
	}
	const at = past(tokens, 1, ["OR", "REPLACE"])
	for (const kind of createdKinds) {
		if (isWord(tokens, at, kind)) {
			const name = nameAt(tokens, past(tokens, at + 1, ["IF", "NOT", "EXISTS"]))
			return name.parts.length === 0 ? [] : [keyOf(name.parts)]
		}
	}
	const index = past(tokens, past(tokens, at, ["UNIQUE"]), ["INDEX"])
	if (index === at || !isWord(tokens, index - 1, "INDEX")) {
		return []
	}
	const named = nameAt(
		tokens,
		past(tokens, past(tokens, index, ["CONCURRENTLY"]), ["IF", "NOT", "EXISTS"])
	)
	const on = past(tokens, named.end, ["ON"])
	if (named.parts.length !== 1 || on === named.end) {
		return []
	}
	const table = nameAt(tokens, past(tokens, on, ["ONLY"]))
	return [keyOf([...table.parts.slice(0, -1), ...named.parts])]
}

/** Whether every REFERENCES of `tokens` from `from` names a table `created` holds. */
const referencesCreated = (
	tokens: ReadonlyArray<Token>,
	from: number,
	created: ReadonlySet<string>
): boolean => {
	for (let i = from; i < tokens.length; i += 1) {
		if (isWord(tokens, i, "REFERENCES") && !created.has(keyOf(nameAt(tokens, i + 1).parts))) {
			return false
		}
	}
	return true
}

/** Whether any token of `tokens` from `from` is one of the words `words`. */
const holdsWord = (
	tokens: ReadonlyArray<Token>,
	from: number,
	words: ReadonlyArray<string>
): boolean => tokens.slice(from).some((t) => t.kind === "word" && words.includes(t.upper))

/**
 * The extensions whose CREATE EXTENSION is proven compatible, each at the one version PostgreSQL 19.0 installs, read
 * from its install script and every upgrade script to that version and its module's load: they create objects of their
 * own and alter only those, no CAST (pg_cast is global, so a cast an extension adds changes an earlier statement's
 * coercion wherever its schema lies), no OR REPLACE and no row of another object, and the module installs no hook.
 *
 * pg_trgm 1.6 (contrib/pg_trgm/pg_trgm.control default_version, REL_19_0), installed by pg_trgm--1.3.sql then
 * pg_trgm--1.3--1.4.sql, --1.4--1.5.sql and --1.5--1.6.sql: functions of its own names and signatures; the operators
 * %, <%, %>, <<%, %>>, <->, <<->, <->>, <<<-> and <->>> on (text, text), which no catalog defines before it, so no
 * earlier statement can have resolved to them; its type gtrgm; its operator classes gist_trgm_ops and gin_trgm_ops,
 * whose families it alone alters, adding pg_catalog's ~~, ~~*, ~, ~* and = on text as indexable by them, which changes
 * no answer; ALTER OPERATOR of its own (text, text) operators' estimators (1.4--1.5). trgm_op.c _PG_init defines three
 * PGC_USERSET settings under its reserved prefix, pg_trgm.*, and no hook.
 *
 * The proof rests on grizzle's assumption of stock PostgreSQL 19.0, which it states and does not check: a vendor's
 * patched build of the same version would break it.
 *
 * @formatConstant pg_trgm's version PostgreSQL 19.0 installs, and its scripts
 *   (https://github.com/postgres/postgres/tree/REL_19_0/contrib/pg_trgm)
 */
const provenExtensions: ReadonlyMap<string, string> = new Map([["pg_trgm", "1.6"]])

/**
 * A CREATE EXTENSION's class: compatible where it creates a proven extension at its proven version, stated
 * (provenExtensions), [IF NOT EXISTS] <name> [WITH] [SCHEMA <schema>] VERSION '<its proven version>', with no CASCADE,
 * which would create extensions no proof reads; breaking otherwise, one that states no VERSION among them, which
 * installs whatever default the server's control file names, a version no proof read.
 */
const extensionClass = (tokens: ReadonlyArray<Token>): StatementClass => {
	const at = past(tokens, 2, ["IF", "NOT", "EXISTS"])
	const name = nameAt(tokens, at)
	const [extension] = name.parts
	const proven =
		name.parts.length === 1 && extension !== undefined ? provenExtensions.get(extension) : undefined
	if (proven === undefined) {
		return breaking("extension")
	}
	/** Its SCHEMA and VERSION clauses, in either order, each once at most, from `from`: the version it states, none
	 * where it states none, or where a token past them is no such clause. */
	const stated = (from: number, schema: boolean, version: string): string => {
		if (from === tokens.length) {
			return version
		}
		if (schema && isWord(tokens, from, "SCHEMA")) {
			return stated(nameAt(tokens, from + 1).end, false, version)
		}
		const v = tokens[from + 1]
		return version === "" &&
			isWord(tokens, from, "VERSION") &&
			(v?.kind === "string" || v?.kind === "quotedIdent" || v?.kind === "word")
			? stated(from + 2, schema, v.text)
			: ""
	}
	return stated(past(tokens, name.end, ["WITH"]), true, "") === proven
		? compatible("extension")
		: breaking("extension")
}

/** A CREATE statement's class (see the header). */
const createClass = (
	tokens: ReadonlyArray<Token>,
	created: ReadonlySet<string>
): StatementClass => {
	if (isWord(tokens, 1, "OR")) {
		return breaking("replace")
	}
	if (isWord(tokens, 1, "UNIQUE")) {
		return breaking("uniqueIndex")
	}
	if (isWord(tokens, 1, "INDEX")) {
		return compatible("index")
	}
	if (isWord(tokens, 1, "EXTENSION")) {
		return extensionClass(tokens)
	}
	if (isWord(tokens, 1, "STATISTICS")) {
		return compatible("statistics")
	}
	if (isWord(tokens, 1, "FUNCTION") || isWord(tokens, 1, "PROCEDURE")) {
		return breaking("function")
	}
	if (isWord(tokens, 1, "TYPE") && holdsWord(tokens, 2, ["RANGE"])) {
		return breaking("function")
	}
	if (isWord(tokens, 1, "TYPE") || isWord(tokens, 1, "DOMAIN") || isWord(tokens, 1, "VIEW")) {
		return compatible("create")
	}
	if (isWord(tokens, 1, "TABLE")) {
		if (
			holdsWord(tokens, 2, [
				"PARTITION",
				"INHERITS",
				"SELECT",
				"VALUES",
				"EXECUTE",
				"TABLE",
				"WITH"
			])
		) {
			return breaking("other")
		}
		return referencesCreated(tokens, 2, created) ? compatible("create") : breaking("references")
	}
	const trigger = past(tokens, past(tokens, 1, ["CONSTRAINT"]), ["TRIGGER"])
	if (isWord(tokens, trigger - 1, "TRIGGER") && trigger > 1) {
		for (let i = trigger; i < tokens.length; i += 1) {
			if (isWord(tokens, i, "ON")) {
				return created.has(keyOf(nameAt(tokens, i + 1).parts))
					? compatible("created")
					: breaking("existing")
			}
		}
		return breaking("other")
	}
	return breaking("other")
}

/** The kinds of object a GRANT or REVOKE ... ON may name before its objects. */
const privilegeKinds = [
	"TABLE",
	"FUNCTION",
	"PROCEDURE",
	"ROUTINE",
	"TYPE",
	"DOMAIN",
	"SEQUENCE"
] as const

/** A GRANT's or a REVOKE's class: compatible where it is ON objects of a kind, each named, that the folder creates;
 * a grant on an object that stood before may flip what an earlier statement may do, and a role's grant which row
 * security policies apply to it. */
const privilegeClass = (
	tokens: ReadonlyArray<Token>,
	created: ReadonlySet<string>,
	fits: CompatibleClass
): StatementClass => {
	const on = tokens.findIndex((t) => t.kind === "word" && t.upper === "ON")
	const kind = on === -1 ? undefined : privilegeKinds.find((k) => isWord(tokens, on + 1, k))
	if (kind === undefined) {
		return breaking("existing")
	}
	let i = on + 2
	for (;;) {
		const name = nameAt(tokens, i)
		if (name.parts.length === 0 || !created.has(keyOf(name.parts))) {
			return breaking("existing")
		}
		i = pastParens(tokens, name.end)
		if (isWord(tokens, i, "FROM") || isWord(tokens, i, "TO")) {
			return compatible(fits)
		}
		if (!isPunct(tokens, i, ",")) {
			return breaking("existing")
		}
		i += 1
	}
}

/** A DROP's class: compatible only where it drops, if it exists, one index the folder creates, its rebuild. */
const dropClass = (
	tokens: ReadonlyArray<Token>,
	created: ReadonlySet<string>,
	source: SourceCatalog
): StatementClass => {
	if (!isWord(tokens, 1, "INDEX")) {
		return breaking("existing")
	}
	const named = past(tokens, past(tokens, 2, ["CONCURRENTLY"]), ["IF", "EXISTS"])
	const ifExists = isWord(tokens, named - 1, "EXISTS")
	const name = nameAt(tokens, named)
	const key = keyOf(name.parts)
	if (name.parts.length === 0 || name.end !== tokens.length) {
		return breaking("existing")
	}
	if (created.has(key)) {
		return ifExists ? compatible("rebuild") : breaking("existing")
	}
	return indexDropClass(source, source.indexes.get(key) ?? "none")
}

/**
 * A drop of an index the folder does not create, by the installation's plan advice and what the index is in the
 * catalog the folder runs over (SourceCatalog): under `absent`, no statement or advice names an index, so dropping a
 * plain index changes no answer and no refusal (an `indexDrop`), as dropping one the catalog does not hold, a no-op;
 * a unique one is a constraint an earlier write may be refused by, breaking. Under `pinned` an earlier snapshot's
 * advice may name it, which nothing the migration reads records (its served file is that release's), so it is breaking.
 */
const indexDropClass = (source: SourceCatalog, index: IndexKind | "none"): StatementClass => {
	switch (source.advice) {
		case "pinned":
			return breaking("existing")
		case "absent":
			return index === "unique" ? breaking("uniqueIndex") : compatible("indexDrop")
	}
}

/** An ALTER's class: compatible only where it alters a table the folder creates, referencing only tables it creates. */
const alterClass = (tokens: ReadonlyArray<Token>, created: ReadonlySet<string>): StatementClass => {
	if (!isWord(tokens, 1, "TABLE")) {
		return breaking("existing")
	}
	const name = nameAt(tokens, past(tokens, past(tokens, 2, ["IF", "EXISTS"]), ["ONLY"]))
	if (!created.has(keyOf(name.parts))) {
		return breaking("existing")
	}
	return referencesCreated(tokens, name.end, created)
		? compatible("created")
		: breaking("references")
}

/** The advisory lock's function, by its key (keyOf). */
const advisoryLock = keyOf(["pg_catalog", "pg_advisory_xact_lock"])

/**
 * A SELECT's class: compatible where it is the transaction-scoped advisory lock every drafted Setup file takes first,
 * `SELECT "pg_catalog"."pg_advisory_xact_lock"(<integer>[::bigint])`, which holds a lock to its transaction's end and
 * reads or writes nothing; a data step otherwise.
 */
const lockClass = (tokens: ReadonlyArray<Token>): StatementClass => {
	const fn = nameAt(tokens, 1)
	const open = fn.end
	const sign = isOperator(tokens, open + 1, "-") ? 1 : 0
	const key = open + 1 + sign
	const cast = isPunct(tokens, key + 1, "::") && isWord(tokens, key + 2, "BIGINT") ? 2 : 0
	const close = key + 1 + cast
	return keyOf(fn.parts) === advisoryLock &&
		isPunct(tokens, open, "(") &&
		tokens[key]?.kind === "number" &&
		isPunct(tokens, close, ")") &&
		close + 1 === tokens.length
		? compatible("lock")
		: breaking("data")
}

/** What an index of the catalog a folder runs over is: a unique index, a constraint an earlier write may be refused by,
 * or a plain one. */
export type IndexKind = "unique" | "plain"

/**
 * What a folder's step reads beside its files, of the installation it runs over: its plan advice (core/advice.ts
 * PlanAdvice), as its committed snapshot records it, and each index of its schemas as the catalog holds it before the
 * folder runs, by its schema and name (keyOf), read where the migration plans.
 */
export interface SourceCatalog {
	readonly advice: PlanAdvice
	readonly indexes: ReadonlyMap<string, IndexKind>
}

/** An index's key in SourceCatalog `indexes`: its schema and its name, as a statement's qualified name reads (keyOf). */
export const indexKey = (schema: string, name: string): string => keyOf([schema, name])

/** The first words of statements that read or write rows or run a routine. */
const dataWords: ReadonlyArray<string> = [
	"INSERT",
	"UPDATE",
	"DELETE",
	"MERGE",
	"TRUNCATE",
	"COPY",
	"SELECT",
	"WITH",
	"VALUES",
	"TABLE",
	"DO",
	"CALL",
	"EXECUTE",
	"PERFORM"
]

/** One statement's class (see the header), under the names the whole folder creates. */
const statementClass = (
	statement: string,
	created: ReadonlySet<string>,
	source: SourceCatalog
): StatementClass => {
	const read = tokensOf(statement)
	if (read.kind === "unread") {
		return breaking("unread")
	}
	const { tokens } = read
	const first = tokens[0]
	if (first?.kind !== "word") {
		return breaking("other")
	}
	switch (first.upper) {
		case "CREATE":
			return createClass(tokens, created)
		case "COMMENT":
			return compatible("comment")
		case "GRANT":
			return privilegeClass(tokens, created, "grantCreated")
		case "REVOKE":
			return privilegeClass(tokens, created, "revokeCreated")
		case "DROP":
			return dropClass(tokens, created, source)
		case "ALTER":
			return alterClass(tokens, created)
		case "SELECT":
			return lockClass(tokens)
		case "SET":
		case "RESET":
			return breaking("setting")
		default:
			return dataWords.includes(first.upper) ? breaking("data") : breaking("other")
	}
}

/** The names every statement of `files` creates (createdBy), by key. */
const createdIn = (files: ReadonlyArray<StepFile>): ReadonlySet<string> => {
	const created = new Set<string>()
	for (const file of files) {
		for (const statement of file.statements) {
			const read = tokensOf(statement)
			if (read.kind === "read") {
				for (const key of createdBy(read.tokens)) {
					created.add(key)
				}
			}
		}
	}
	return created
}

/** Whether a statement of `files` creates the table `name` of the schema `schema`, as it names it (createdBy). */
export const createsTable = (
	files: ReadonlyArray<StepFile>,
	schema: string,
	name: string
): boolean => createdIn(files).has(keyOf([schema, name]))

/**
 * The catalog `source` as the folder of `files` leaves it, for the folder after it: each index its CREATE INDEX makes,
 * unique or plain as its statement says, and none its DROP INDEX drops. So the folders of one apply are classed each
 * over the catalog the ones before it leave, read once before the first, as `grizzle plan` classes them before any runs.
 */
export const advanceSource = (source: SourceCatalog, files: ReadonlyArray<StepFile>): SourceCatalog => {
	const indexes = new Map(source.indexes)
	for (const file of files) {
		for (const statement of file.statements) {
			const read = tokensOf(statement)
			if (read.kind === "unread") {
				continue
			}
			const { tokens } = read
			if (isWord(tokens, 0, "DROP") && isWord(tokens, 1, "INDEX")) {
				const named = past(tokens, past(tokens, 2, ["CONCURRENTLY"]), ["IF", "EXISTS"])
				indexes.delete(keyOf(nameAt(tokens, named).parts))
			}
			const unique = isWord(tokens, 1, "UNIQUE")
			for (const key of isWord(tokens, unique ? 2 : 1, "INDEX") ? createdBy(tokens) : []) {
				indexes.set(key, unique ? "unique" : "plain")
			}
		}
	}
	return { advice: source.advice, indexes }
}

/** A folder's step (FolderStep): compatible where every statement of its files is, else breaking at the first that is
 * not, read under the names the whole folder creates. */
export const folderStep = (files: ReadonlyArray<StepFile>, source: SourceCatalog): FolderStep => {
	const created = createdIn(files)
	for (const file of files) {
		for (const [index, statement] of file.statements.entries()) {
			const c = statementClass(statement, created, source)
			if (c.kind === "breaking") {
				return { kind: "breaking", file: file.name, statement: index + 1, class: c.class }
			}
		}
	}
	return { kind: "compatible" }
}

/** A folder's step as migrate's report states it: COMPATIBLE, or BREAKING at its first breaking statement and why. */
export const folderStepText = (step: FolderStep): string => {
	switch (step.kind) {
		case "compatible":
			return "COMPATIBLE"
		case "breaking":
			return `BREAKING at ${step.file} statement ${step.statement} (${step.class}: ${breakingReasons[step.class]})`
	}
}

/** A folder of a run as the verdict reads it: its name and its files (StepFile). */
export interface RunFolder {
	readonly name: string
	readonly files: ReadonlyArray<StepFile>
}

/** What the folders an apply runs are to the snapshot the database is at: compatible, every folder compatible
 * (FolderStep); or breaking at the first folder that is not, its file, its statement and its class. */
export type RunStep =
	| { readonly kind: "compatible" }
	| {
			readonly kind: "breaking"
			readonly folder: string
			readonly file: string
			readonly statement: number
			readonly class: BreakingClass
	  }

/**
 * What one schema's apply is, decided before any statement runs: `none`, the database at the committed snapshot
 * already, by the ledger's own check that its latest complete target is the snapshot's fingerprint, so nothing runs and
 * nothing a Db reads moves, a records-only crossing's generate among them; or `folders`, the pending folders from the
 * database's target to the snapshot's, and their step (RunStep).
 */
export type RunVerdict =
	| { readonly kind: "none"; readonly at: string }
	| {
			readonly kind: "folders"
			readonly count: number
			readonly from: string
			readonly to: string
			readonly step: RunStep
	  }

/** The step of the folders `folders` run in order (RunStep): breaking at the first breaking one's first breaking
 * statement, else compatible. */
export const runStep = (folders: ReadonlyArray<RunFolder>, source: SourceCatalog): RunStep => {
	let over = source
	for (const folder of folders) {
		const step = folderStep(folder.files, over)
		if (step.kind === "breaking") {
			return { ...step, folder: folder.name }
		}
		over = advanceSource(over, folder.files)
	}
	return { kind: "compatible" }
}

/** A schema's apply's one verdict line (RunVerdict), ending in COMPATIBLE or in BREAKING and where, whatever its
 * shape. */
export const runVerdictText = (schemaName: string, verdict: RunVerdict): string => {
	switch (verdict.kind) {
		case "none":
			return `${schemaName}: nothing to apply, at ${verdict.at}: COMPATIBLE`
		case "folders": {
			const head = `${schemaName}: ${verdict.count} folder${verdict.count === 1 ? "" : "s"} ${verdict.from}→${verdict.to}`
			const step = verdict.step
			switch (step.kind) {
				case "compatible":
					return `${head}: COMPATIBLE`
				case "breaking":
					return `${head}: BREAKING at ${step.folder}/${step.file} statement ${step.statement} (${step.class}: ${breakingReasons[step.class]})`
			}
		}
	}
}
