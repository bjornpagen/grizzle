/**
 * What a migration folder is to the snapshots before it, derived at migrate time from its own SQL files and what the
 * catalog holds before it (Catalogued: its internals schema's function names and the triggers that stand, read under the
 * apply lock, and by `grizzle plan` alike), never declared by a person and never recorded in meta.json (CONTRIBUTING.md, the settled decision on format crossings): `compatible`, where every statement of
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
 * - `lock`: the transaction-scoped advisory lock every drafted Setup file takes first (lockClass);
 * - `functionCreated`: CREATE FUNCTION, no OR REPLACE, in the installation's internals schema, of a name no function of
 *   that schema holds, any signature, as migrate's locked read of the catalog finds it (Catalogued) or a folder before it
 *   in the run leaves it: a versioned function (`<stem>_v<n>`, physical/ddl/names.ts), which no statement compiled at an
 *   earlier snapshot names, so no earlier call resolves to it, an overload among them;
 * - `repoint`: a trigger moved onto a function the folder creates `functionCreated`, every other part of it equal to the
 *   trigger that stands (Catalogued, compared as triggerShape reads both): CREATE OR REPLACE TRIGGER, which takes the
 *   table's SHARE ROW EXCLUSIVE lock (trigger.c CreateTriggerFiringOn); or, a constraint trigger, which PostgreSQL 19
 *   cannot replace (gram.y, trigger.c), DROP TRIGGER and, the statement right after it in the same transactional file,
 *   CREATE CONSTRAINT TRIGGER of the same name on the same table, the DROP taking the table's ACCESS EXCLUSIVE lock
 *   (trigger.c RemoveTriggerById), which also holds the table's readers for the rest of the file's transaction. Either
 *   lock waits out every transaction that wrote the table, its queued deferred events among them, and is held to the
 *   folder's commit, so under two-phase locking every writer runs wholly before the folder (every trigger it fires the
 *   old version's) or wholly after it (every one the new version's): none captures under one version and is judged under
 *   the other (test/pg/isolation/repoint.test.ts).
 *
 * Breaking, each by its class: `replace`, CREATE OR REPLACE, which may redefine what an earlier statement calls, a
 * function rebodied in place among them, which a transaction that called the old body may call again under the new;
 * `uniqueIndex`, a new constraint an earlier write may break; `function`, CREATE FUNCTION or PROCEDURE but a
 * `functionCreated`, or a range type with its constructors, whose new signature may win the overload resolution of an
 * earlier call of its name;
 * `extension`, an extension no proof reads (provenExtensions); `references`, a reference to a table the
 * folder does not create, whose new RI triggers fire on that table's deletes and updates; `existing`, an ALTER, a
 * trigger, a grant, a revocation or a drop of an object the folder does not create, a role's grant among them, an index's drop and rename among them, since
 * plan advice names indexes; `data`, a statement that reads or writes rows or runs a routine (INSERT, UPDATE, DELETE,
 * MERGE, TRUNCATE, COPY, SELECT, DO, CALL); `setting`, SET or RESET; `unread`, one the scanner cannot read; `other`,
 * every other.
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { FileMode } from "#compiler/deploy/render/folder.ts"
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
	| "functionCreated"
	| "repoint"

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

/** One file of a folder as the recogniser reads it: its name, how it runs (in one transaction or each statement alone,
 * deploy/render/folder.ts RecordedStanding), and its statements, as split, filled where they run. */
export interface StepFile {
	readonly name: string
	readonly standing: { readonly mode: FileMode }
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

/** A trigger as migrate's locked pre-check reads it from the catalog (CataloguedRead): its table's schema and name, its
 * name, and its definition as pg_get_triggerdef states it. */
export interface CataloguedTrigger {
	readonly schema: string
	readonly table: string
	readonly name: string
	readonly definition: string
}

/**
 * What migrate's locked pre-check reads of the catalog under the apply lock before a run's first folder, and `grizzle
 * plan` reads alike, so both class a run by one reading: the installation's internals schema; the name of every
 * function and procedure that schema holds, any signature; and every trigger of the database no system made
 * (pg_trigger NOT tgisinternal).
 */
export interface CataloguedRead {
	readonly internals: string
	readonly functions: ReadonlyArray<string>
	readonly triggers: ReadonlyArray<CataloguedTrigger>
}

/**
 * A trigger's definition as the recogniser compares two of them (triggerShape): whether it is a constraint trigger; the
 * key of its table and name (keyOf), and of its function; and its shape, every other part, its events as a set (UPDATE
 * OF its columns as a set), each token as the scanner reads it, an identifier as PostgreSQL folds it, whether quoted or
 * not. Two triggers of one shape on one table under one name fire alike but for their functions. pg_get_triggerdef
 * deparses a WHEN clause in its own spelling, so a trigger with one may compare unequal to its own statement: it then
 * classes breaking, never compatible wrongly.
 */
interface TriggerShape {
	readonly constraint: boolean
	readonly key: string
	readonly function: string
	readonly shape: string
}

/** A trigger statement read (triggerShape): its shape, whether it says OR REPLACE; or `unread`, no trigger the
 * recogniser reads. */
type ReadTrigger =
	| { readonly kind: "trigger"; readonly replace: boolean; readonly trigger: TriggerShape }
	| { readonly kind: "unread" }

/** What the catalog holds as the recogniser reads it (CataloguedRead): the internals schema, its functions' names, and
 * each trigger's shape by its key. */
export interface Catalogued {
	readonly internals: string
	readonly functions: ReadonlySet<string>
	readonly triggers: ReadonlyMap<string, TriggerShape>
}

/** A token as two spellings of one definition both read it: an identifier as PostgreSQL folds it, quoted or not. */
const tokenImage = (t: Token): string => {
	switch (t.kind) {
		case "word":
			return `i:${folded(t.text)}`
		case "quotedIdent":
			return `i:${t.text}`
		case "string":
			return `s:${t.prefix ?? ""}:${t.text}`
		case "dollar":
			return `d:${t.body}`
		case "param":
			return `$${t.index}`
		case "number":
			return `n:${t.text}`
		case "operator":
			return `o:${t.text}`
		case "punct":
			return `p:${t.text}`
	}
}

const unreadTrigger: ReadTrigger = { kind: "unread" }

/** The events of a trigger from `at` to its ON: each INSERT, DELETE, TRUNCATE or UPDATE [OF <columns>], joined by OR,
 * each an image (UPDATE OF its columns sorted), sorted; and the place of its ON; none where another token stands. */
const triggerEvents = (
	tokens: ReadonlyArray<Token>,
	from: number
): { readonly events: ReadonlyArray<string>; readonly on: number } | "unread" => {
	const events: Array<string> = []
	let i = from
	for (;;) {
		const t = tokens[i]
		if (t?.kind !== "word" || !["INSERT", "DELETE", "TRUNCATE", "UPDATE"].includes(t.upper)) {
			return "unread"
		}
		i += 1
		if (t.upper === "UPDATE" && isWord(tokens, i, "OF")) {
			const columns: Array<string> = []
			i += 1
			for (;;) {
				const c = tokens[i]
				if (c === undefined || (c.kind !== "word" && c.kind !== "quotedIdent")) {
					return "unread"
				}
				columns.push(tokenImage(c))
				i += 1
				if (!isPunct(tokens, i, ",")) {
					break
				}
				i += 1
			}
			events.push(`UPDATE OF ${JSON.stringify(columns.toSorted())}`)
		} else {
			events.push(t.upper)
		}
		if (isWord(tokens, i, "ON")) {
			return { events: events.toSorted(), on: i }
		}
		if (!isWord(tokens, i, "OR")) {
			return "unread"
		}
		i += 1
	}
}

/**
 * A CREATE [OR REPLACE] [CONSTRAINT] TRIGGER read whole (ReadTrigger): <name> BEFORE | AFTER | INSTEAD OF <events> ON
 * <table> <clauses> EXECUTE FUNCTION | PROCEDURE <function>(<arguments>), as a folder's statement and pg_get_triggerdef
 * both spell one. `table` is its table's name where the caller knows it better than the text (the catalog's, which
 * pg_get_triggerdef leaves unqualified where the search path finds it).
 */
const triggerShape = (
	tokens: ReadonlyArray<Token>,
	table: (written: ReadonlyArray<string>) => ReadonlyArray<string>
): ReadTrigger => {
	if (!isWord(tokens, 0, "CREATE")) {
		return unreadTrigger
	}
	const afterReplace = past(tokens, 1, ["OR", "REPLACE"])
	const afterConstraint = past(tokens, afterReplace, ["CONSTRAINT"])
	if (!isWord(tokens, afterConstraint, "TRIGGER")) {
		return unreadTrigger
	}
	const name = nameAt(tokens, afterConstraint + 1)
	const [trigger] = name.parts
	if (name.parts.length !== 1 || trigger === undefined) {
		return unreadTrigger
	}
	const timing = isWord(tokens, name.end, "INSTEAD")
		? past(tokens, name.end, ["INSTEAD", "OF"])
		: isWord(tokens, name.end, "BEFORE") || isWord(tokens, name.end, "AFTER")
			? name.end + 1
			: name.end
	if (timing === name.end) {
		return unreadTrigger
	}
	const events = triggerEvents(tokens, timing)
	if (events === "unread") {
		return unreadTrigger
	}
	const on = nameAt(tokens, events.on + 1)
	if (on.parts.length === 0) {
		return unreadTrigger
	}
	const execute = tokens.findIndex(
		(t, i) =>
			i >= on.end &&
			t.kind === "word" &&
			t.upper === "EXECUTE" &&
			(isWord(tokens, i + 1, "FUNCTION") || isWord(tokens, i + 1, "PROCEDURE"))
	)
	if (execute === -1) {
		return unreadTrigger
	}
	const fn = nameAt(tokens, execute + 2)
	const args = pastParens(tokens, fn.end)
	if (fn.parts.length === 0 || args === fn.end || args !== tokens.length) {
		return unreadTrigger
	}
	const constraint = afterConstraint !== afterReplace
	return {
		kind: "trigger",
		replace: afterReplace !== 1,
		trigger: {
			constraint,
			key: keyOf([...table(on.parts), trigger]),
			function: keyOf(fn.parts),
			shape: JSON.stringify([
				constraint,
				tokens.slice(name.end, timing).map(tokenImage),
				events.events,
				tokens.slice(on.end, execute).map(tokenImage),
				tokens.slice(fn.end, args).map(tokenImage)
			])
		}
	}
}

/** A statement's trigger as the folder writes it (triggerShape), its table as written. */
const writtenTrigger = (tokens: ReadonlyArray<Token>): ReadTrigger =>
	triggerShape(tokens, (written) => written)

/** What a database holds before an installation's first folder: no function of its internals schema `internals` and no
 * trigger. */
export const nothingCatalogued = (internals: string): Catalogued => ({
	internals,
	functions: new Set(),
	triggers: new Map()
})

/** What `read` says the catalog holds (Catalogued): a trigger whose definition the recogniser cannot read stands for
 * nothing a repoint may replace. */
export const cataloguedOf = (read: CataloguedRead): Catalogued => {
	const triggers = new Map<string, TriggerShape>()
	for (const row of read.triggers) {
		const shape = tokensOf(row.definition)
		if (shape.kind === "read") {
			const t = triggerShape(shape.tokens, () => [row.schema, row.table])
			if (t.kind === "trigger") {
				triggers.set(t.trigger.key, t.trigger)
			}
		}
	}
	return { internals: read.internals, functions: new Set(read.functions), triggers }
}

/** A name a statement names, or none. */
type Named = { readonly kind: "named"; readonly name: string } | { readonly kind: "none" }

const none: Named = { kind: "none" }

/** The function a CREATE FUNCTION (no OR REPLACE) of the internals schema `internals` creates, by its name. */
const plainFunction = (tokens: ReadonlyArray<Token>, internals: string): Named => {
	if (!isWord(tokens, 0, "CREATE") || !isWord(tokens, 1, "FUNCTION")) {
		return none
	}
	const name = nameAt(tokens, 2)
	const [schema, fn] = name.parts
	return name.parts.length === 2 && schema === internals && fn !== undefined
		? { kind: "named", name: fn }
		: none
}

/** The trigger a DROP TRIGGER [IF EXISTS] <name> ON <table> drops, by its key (keyOf). */
const droppedTrigger = (tokens: ReadonlyArray<Token>): Named => {
	if (!isWord(tokens, 0, "DROP") || !isWord(tokens, 1, "TRIGGER")) {
		return none
	}
	const name = nameAt(tokens, past(tokens, 2, ["IF", "EXISTS"]))
	const on = past(tokens, name.end, ["ON"])
	const table = nameAt(tokens, on)
	const [trigger] = name.parts
	return name.parts.length === 1 &&
		trigger !== undefined &&
		on !== name.end &&
		table.end === tokens.length
		? { kind: "named", name: keyOf([...table.parts, trigger]) }
		: none
}

/** What a folder's classes read beside its statements: the names it creates, the functions it creates
 * `functionCreated` by key (keyOf), what stands before it, and its files' statements read. */
interface FolderContext {
	readonly created: ReadonlySet<string>
	readonly fresh: ReadonlySet<string>
	readonly standing: Catalogued
}

/** Whether `trigger` moves the trigger that stands under its key onto a function the folder creates `functionCreated`,
 * every other part of it as that one's. */
const repoints = (trigger: TriggerShape, context: FolderContext): boolean => {
	const stands = context.standing.triggers.get(trigger.key)
	return (
		stands !== undefined &&
		stands.constraint === trigger.constraint &&
		stands.shape === trigger.shape &&
		context.fresh.has(trigger.function)
	)
}

/** Whether the statement at `at` of a file whose statements read `read`, run as `mode`, is half of a constraint
 * trigger's repoint (see the header): the DROP TRIGGER right before a CREATE CONSTRAINT TRIGGER of its key that
 * repoints, or that CREATE. */
const constraintRepoint = (
	read: ReadonlyArray<Tokens>,
	at: number,
	mode: FileMode,
	context: FolderContext
): boolean => {
	if (mode !== "transaction") {
		return false
	}
	const pair = (drop: number): boolean => {
		const d = read[drop]
		const c = read[drop + 1]
		if (d?.kind !== "read" || c?.kind !== "read") {
			return false
		}
		const dropped = droppedTrigger(d.tokens)
		const made = writtenTrigger(c.tokens)
		return (
			dropped.kind === "named" &&
			made.kind === "trigger" &&
			!made.replace &&
			made.trigger.constraint &&
			made.trigger.key === dropped.name &&
			repoints(made.trigger, context)
		)
	}
	return pair(at) || pair(at - 1)
}

/** The functions the files `files` create `functionCreated` (see the header), by key (keyOf): each CREATE FUNCTION of
 * the internals schema, no OR REPLACE, of a name `standing` does not hold. */
const freshIn = (files: ReadonlyArray<StepFile>, standing: Catalogued): ReadonlySet<string> => {
	const fresh = new Set<string>()
	for (const file of files) {
		for (const statement of file.statements) {
			const read = tokensOf(statement)
			if (read.kind === "read") {
				const fn = plainFunction(read.tokens, standing.internals)
				if (fn.kind === "named" && !standing.functions.has(fn.name)) {
					fresh.add(keyOf([standing.internals, fn.name]))
				}
			}
		}
	}
	return fresh
}

/** What stands once the files `files` ran over `standing`: every function they create in the internals schema, and
 * each trigger as they leave it, dropped or created. */
const standingAfter = (files: ReadonlyArray<StepFile>, standing: Catalogued): Catalogued => {
	const functions = new Set(standing.functions)
	const triggers = new Map(standing.triggers)
	for (const file of files) {
		for (const statement of file.statements) {
			const read = tokensOf(statement)
			if (read.kind === "read") {
				const name = isWord(read.tokens, 0, "CREATE")
					? nameAt(read.tokens, past(read.tokens, 1, ["OR", "REPLACE"]) + 1)
					: { parts: [] }
				const [schema, fn] = name.parts
				if (
					isWord(read.tokens, past(read.tokens, 1, ["OR", "REPLACE"]), "FUNCTION") &&
					name.parts.length === 2 &&
					schema === standing.internals &&
					fn !== undefined
				) {
					functions.add(fn)
				}
				const dropped = droppedTrigger(read.tokens)
				if (dropped.kind === "named") {
					triggers.delete(dropped.name)
				}
				const made = writtenTrigger(read.tokens)
				if (made.kind === "trigger") {
					triggers.set(made.trigger.key, made.trigger)
				}
			}
		}
	}
	return { internals: standing.internals, functions, triggers }
}

/** A CREATE statement's class (see the header). */
const createClass = (tokens: ReadonlyArray<Token>, context: FolderContext): StatementClass => {
	const { created } = context
	if (isWord(tokens, 1, "OR")) {
		const replaced = writtenTrigger(tokens)
		return replaced.kind === "trigger" &&
			!replaced.trigger.constraint &&
			repoints(replaced.trigger, context)
			? compatible("repoint")
			: breaking("replace")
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
	if (isWord(tokens, 1, "FUNCTION")) {
		const fn = plainFunction(tokens, context.standing.internals)
		return fn.kind === "named" && context.fresh.has(keyOf([context.standing.internals, fn.name]))
			? compatible("functionCreated")
			: breaking("function")
	}
	if (isWord(tokens, 1, "PROCEDURE")) {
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

/** A DROP's class: compatible only where it drops, if it exists, one index the folder creates, its rebuild. (A DROP
 * TRIGGER that is half of a repoint is classed before, statementClass.) */
const dropClass = (tokens: ReadonlyArray<Token>, created: ReadonlySet<string>): StatementClass => {
	if (!isWord(tokens, 1, "INDEX")) {
		return breaking("existing")
	}
	const ifExists = past(tokens, past(tokens, 2, ["CONCURRENTLY"]), ["IF", "EXISTS"])
	if (!isWord(tokens, ifExists - 1, "EXISTS")) {
		return breaking("existing")
	}
	const name = nameAt(tokens, ifExists)
	return name.end === tokens.length && created.has(keyOf(name.parts))
		? compatible("rebuild")
		: breaking("existing")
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

/** The class of the statement at `at` of a file whose statements read `read`, run as `mode` (see the header), under
 * what the whole folder creates and what stands before it. */
const statementClass = (
	read: ReadonlyArray<Tokens>,
	at: number,
	mode: FileMode,
	context: FolderContext
): StatementClass => {
	const statement = read[at]
	if (statement === undefined || statement.kind === "unread") {
		return breaking("unread")
	}
	const { created } = context
	const { tokens } = statement
	const first = tokens[0]
	if (first?.kind !== "word") {
		return breaking("other")
	}
	if (constraintRepoint(read, at, mode, context)) {
		return compatible("repoint")
	}
	switch (first.upper) {
		case "CREATE":
			return createClass(tokens, context)
		case "COMMENT":
			return compatible("comment")
		case "GRANT":
			return privilegeClass(tokens, created, "grantCreated")
		case "REVOKE":
			return privilegeClass(tokens, created, "revokeCreated")
		case "DROP":
			return dropClass(tokens, created)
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

/** A folder's step (FolderStep): compatible where every statement of its files is, else breaking at the first that is
 * not, read under the names the whole folder creates and what stands before it, `standing`. */
const folderStepOver = (files: ReadonlyArray<StepFile>, standing: Catalogued): FolderStep => {
	const context: FolderContext = {
		created: createdIn(files),
		fresh: freshIn(files, standing),
		standing
	}
	for (const file of files) {
		const read = file.statements.map(tokensOf)
		for (const index of read.keys()) {
			const c = statementClass(read, index, file.standing.mode, context)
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

/** A folder of a run as the verdict reads it: its name, its files (StepFile), and how many of them, from its first, a
 * failed apply completed before the run resumes it (0 for a folder no apply started). */
export interface RunFolder {
	readonly name: string
	readonly files: ReadonlyArray<StepFile>
	readonly completed: number
}

/**
 * Each folder's step (FolderStep) of a run of `folders` in order, over what the catalog held when the run's pre-check
 * read it, `standing`: each folder read over what stands before it, what the folders before it in the run leave; and a
 * resumed folder over what stood before its first file, the functions its completed files created not standing then,
 * since each was created where none of its name stood (functionCreated), so it classes as it did when it started.
 */
export const folderSteps = (
	folders: ReadonlyArray<RunFolder>,
	standing: Catalogued
): ReadonlyArray<FolderStep> => {
	const steps: Array<FolderStep> = []
	let before = standing
	for (const folder of folders) {
		const own = new Set<string>()
		for (const file of folder.files.slice(0, folder.completed)) {
			for (const statement of file.statements) {
				const read = tokensOf(statement)
				const fn = read.kind === "read" ? plainFunction(read.tokens, before.internals) : none
				if (fn.kind === "named") {
					own.add(fn.name)
				}
			}
		}
		const atStart: Catalogued = {
			...before,
			functions: new Set([...before.functions].filter((f) => !own.has(f)))
		}
		steps.push(folderStepOver(folder.files, atStart))
		before = standingAfter(folder.files, atStart)
	}
	return steps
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

/** One folder's step (FolderStep) over what the catalog holds before it, `catalogued`, no file of it completed. */
export const folderStep = (files: ReadonlyArray<StepFile>, catalogued: Catalogued): FolderStep =>
	folderStepOver(files, catalogued)

/** The step of the folders `folders` run in order over `standing` (RunStep, folderSteps): breaking at the first
 * breaking one's first breaking statement, else compatible. */
export const runStep = (folders: ReadonlyArray<RunFolder>, standing: Catalogued): RunStep => {
	const steps = folderSteps(folders, standing)
	for (const [i, folder] of folders.entries()) {
		const step = steps[i]
		if (step?.kind === "breaking") {
			return { ...step, folder: folder.name }
		}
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
