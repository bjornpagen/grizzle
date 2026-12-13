import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import type { RoutineAdvice } from "#compiler/core/advice.ts"
import { maxStringLength, unwrap } from "#compiler/core/canonical.ts"
import { Refusal } from "#compiler/core/canonical.ts"
import { type ClockUnit, postgresEpochMicros } from "#compiler/core/clock.ts"
import type { ConnectionLimit } from "#compiler/core/connections.ts"
import { resourceBound } from "#compiler/core/errors.ts"
import {
	BlockLines,
	CommentedLines,
	chunkedTextOf,
	inlineText,
	type Lines,
	textOf
} from "#compiler/core/lines.ts"
import type { LiteralValue, TypeRef } from "#compiler/core/literal.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { indexStorage } from "#compiler/core/opclass.ts"
import { claimSetting } from "#compiler/core/parameters.ts"
import type { PlaceholderTypes } from "#compiler/core/prepared.ts"
import { transactionTimeoutMillis } from "#compiler/core/sla.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { messageMaxBytes } from "#compiler/core/wire.ts"
import { forEachAggregateCall } from "#compiler/sql/aggregates.ts"
import {
	type AlterDomainAction,
	type AlterRoleAction,
	type AlterTableAction,
	type ArrayColumn,
	type ArraysSource,
	type ColumnArrays,
	type CarriedColumn,
	catalogSpelling,
	type CatalogTypeName,
	clauseFree,
	type ClockInstant,
	closedSearchPath,
	type ColumnCompression,
	type ColumnDef,
	type ColumnDefinition,
	type CommentTarget,
	type CompositeItem,
	type ContextClaims,
	type ContextSource,
	type ConstantDefinition,
	type StoredTableColumn,
	type PlConstant,
	type CreateConstant,
	type CreateDeclaredFunction,
	type CreateDomain,
	type CreateFunction,
	type NamedDefinition,
	type Cte,
	type CteBody,
	cteColumns,
	fenceStated,
	type WithClause,
	type Delete,
	deltaTextSettings,
	type Dml,
	type DomainConstraint,
	type DrivenColumn,
	type Expr,
	type Fence,
	type ForeignKeyColumn,
	type FrameBound,
	type FromItem,
	type FromSource,
	type FunctionCall,
	type FunctionName,
	type FunctionParam,
	type FunctionRef,
	type FunctionSettings,
	type Grantee,
	type GrantObjects,
	type HandOverFunction,
	type IndexKey,
	type Insert,
	type JoinStep,
	judgeMarkerColumn,
	type KeyColumn,
	levelConditions,
	type Merge,
	type MergeWhen,
	type ObjectName,
	type OnConflict,
	type OperandBody,
	type OperandSelect,
	type OrderItem,
	type PackConstant,
	type PackLayout,
	type PlBlock,
	type PlDeclaration,
	type PlFunction,
	type PlStatement,
	type ProbeBy,
	type ProbeColumn,
	type PublishedTable,
	type QualifiedFunctionRef,
	readConditions,
	type RoleSetting,
	type SlaSetting,
	type RoleAttributes,
	secretColumn,
	selectColumns,
	type SelectCore,
	type SqlStatement,
	type StageCopy,
	type StagedArray,
	type AddedTable,
	type CarrierTable,
	loadSavepoint,
	type StagedRead,
	type StageKind,
	type StageType,
	type InputArrays,
	type StartupSetting,
	type StoredGeneration,
	type StubConstant,
	type TableConstraint,
	tableConstraints,
	type TablePersistence,
	type Target,
	type TransactionSnapshot,
	type TriggerEvent,
	type TriggerTwin,
	type Update,
	type Using,
	type WindowSpec,
	type With,
	type StorageParameter,
	stageTypeRef,
	storageKeyName,
	storageKeyOf
} from "#compiler/sql/ast.ts"
import {
	amongCondition,
	and,
	cUtf8Collation,
	domainPredicate,
	mapTargets,
	nestedConjuncts,
	noNegativeZeroOver,
	types,
	zeroSignTerm
} from "#compiler/sql/build.ts"
import {
	type CatalogCall,
	type CatalogCast,
	type CatalogCore,
	type CatalogExpr,
	type CatalogFrom,
	type CatalogSelect,
	type CatalogStatement,
	type DatabaseSource,
	type DoBlock,
	type DoStatement,
	type StageStatement,
	type TableRows,
	databaseAccessCopied,
	databaseLock,
	captureSwapBlock,
	guardBracketBlock,
	replicationRightBlock,
	transitionEventText,
	transitionReferences,
	guardTriggerClauses,
	loginDatabaseGrants,
	signInBlock,
	signInCarrier,
	signInColumns
} from "#compiler/sql/catalog.ts"
import { lineFeedsEscaped } from "#compiler/sql/escape.ts"
import { printedBlock, printedFunction, printedOnce } from "#compiler/sql/print-once.ts"
import { assertBlockScoped } from "#compiler/sql/scope.ts"
import {
	holdsPlaceholder,
	holdsVolatile,
	identityHooks,
	probedKeyAt,
	statementParams,
	Transform
} from "#compiler/sql/transform.ts"

/**
 * The most entries one select list holds, a SELECT's target list or a RETURNING list, each refused as ResourceBound
 * (selectList) where it is printed, since PostgreSQL refuses a longer one with 54011, "target lists can have at most
 * 1664 entries" (src/backend/parser/parse_node.c free_parsestate).
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit entries
 * @scope one target list of one query level
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/access/htup_details.h#L34
 * @quote #define MaxTupleAttributeNumber 1664
 * @verified 2026-11-20
 */
export const selectMaxEntries = 1_664

/**
 * The most placeholders one statement binds: a Bind message counts its parameter values in an unsigned 16-bit field,
 * `numParams = pq_getmsgint(input_message, 2);`
 * (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/tcop/postgres.c#L1734), and the count must be the
 * statement's highest `$n` ("bind message supplies %d parameters, but prepared statement \"%s\" requires %d"), so a
 * statement of more is refused as ResourceBound (statementParams) when it is printed.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0's frontend/backend protocol
 * @unit placeholders
 * @scope one statement
 * @constraint protocol constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/limits.sgml#L115-L116
 * @quote <entry>query parameters</entry> <entry>65,535</entry>
 * @verified 2026-11-20
 */
export const statementMaxParams = 2 ** 16 - 1

/** An integer literal of PostgreSQL's integer type, which prints bare. */
const sqlUnit = "  "

/**
 * A placeholder as the printer writes it, `$n::type` before any text leaves it: its number and the printed type its
 * use casts it to, each between NULs, a mark no other printed text holds, since no identifier and no text value holds
 * NUL (core/text.ts). Every text the printer gives spells each mark `$n::type` (`spelledText`, SpelledLines), and a
 * single statement's units are cut at them (`printCut`), so no printed text is read again for its placeholders, and the
 * type each placeholder's first use casts it to, which PostgreSQL takes as the parameter's type as it parses the
 * statement (parse_param.c variable_coerce_param_hook), is recorded where it is spelled (SpelledTypes).
 */
const placeholder = (number: number, type: string): string => `\u0000${number}\u0000${type}\u0000`

/**
 * The type of each placeholder of a printed statement, by its number: the printed type its first use in the text casts
 * it to, the parameter's type as PostgreSQL parses the statement. Each mark spelled records its own, a later use of a
 * placeholder another cast (a domain's array, then the column's) keeping the first.
 */
class SpelledTypes {
	readonly #types = new Map<number, string>()

	spelled(number: number, type: string): void {
		this.#types.getOrInsert(number, type)
	}

	/** How many placeholders were spelled. */
	get count(): number {
		return this.#types.size
	}

	/** The types of placeholders 1 to `count`, in number order: every one of them spelled, as a printed statement's are. */
	inOrder(count: number): PlaceholderTypes {
		return Object.freeze(
			Array.from({ length: count }, (_, i) =>
				defined(this.#types.get(i + 1), `placeholder $${i + 1} of a printed statement is spelled`)
			)
		)
	}
}

/** `text` with each placeholder's mark spelled `$n::type`, as PostgreSQL reads a placeholder (`cutAt`), each mark's
 * type recorded in `types`. */
const spelledText = (text: string, spelled: SpelledTypes): string =>
	text.includes("\u0000")
		? cutSpelling(cutAt(text), (number, type) => {
				spelled.spelled(number, type)
				return `$${number}::${type}`
			})
		: text

/** `text` as a routine's body holds it: each placeholder spelled `$n::type` (`spelledText`), and each relation input its
 * staged fill, since a routine is sent no Bind arrays and reads each input from its stage (`stagedSpelling`). */
const routineText = (text: string, spelled: SpelledTypes): string =>
	text.includes("\u0000")
		? stagedSpelling(cutAt(text), (number, type) => {
				spelled.spelled(number, type)
				return `$${number}::${type}`
			})
		: text

/** `cut` as its Bind form spells it: each placeholder as `spell` spells its number and type, and each input hole its
 * Bind fill (CutHole `input`). */
export const boundSpelling = (
	cut: CutPrint,
	spell: (number: number, type: string) => string
): string =>
	cut.holes.reduce((out, hole) => {
		switch (hole.kind) {
			case "placeholder":
				return `${out}${spell(hole.number, hole.type)}${hole.after}`
			case "input":
				return `${out}${hole.staged}${hole.after}`
		}
	}, cut.head)

/** `cut` as a staged call or a routine's body spells it: each placeholder as `spell` spells its number and type, and
 * each input hole its staged fill (CutHole `input`), the read of the stage its rows were copied into. */
export const stagedSpelling = (
	cut: CutPrint,
	spell: (number: number, type: string) => string
): string =>
	cut.holes.reduce((out, hole) => {
		switch (hole.kind) {
			case "placeholder":
				return `${out}${spell(hole.number, hole.type)}${hole.after}`
			case "input":
				return `${out}${hole.staged}${hole.after}`
		}
	}, cut.head)

/** A Bind fill (PlaceholderCut) with each placeholder as `spell` spells it. */
const placeholderSpelling = (
	cut: PlaceholderCut,
	spell: (number: number, type: string) => string
): string =>
	cut.holes.reduce((out, hole) => `${out}${spell(hole.number, hole.type)}${hole.after}`, cut.head)

/**
 * Lines into `out`, each with its placeholders spelled (`spelledText`), their types recorded in `types`. A view of
 * lines that spell already is that view (`spelledLines`), so a text is spelled once, where its outermost view records it.
 */
class SpelledLines implements Lines {
	readonly #out: Lines
	readonly #types: SpelledTypes

	constructor(out: Lines, spelled: SpelledTypes) {
		this.#out = out
		this.#types = spelled
	}

	line(text: string): void {
		this.#out.line(spelledText(text, this.#types))
	}

	nested(): Lines {
		return new SpelledLines(this.#out.nested(), this.#types)
	}
}

/** `out` spelling its placeholders: itself where it spells already, else a view that spells into it, its types kept by
 * no one. */
const spelledLines = (out: Lines): Lines =>
	out instanceof SpelledLines ? out : new SpelledLines(out, new SpelledTypes())

/**
 * A relation input's FROM item as the printer writes it (sql/ast.ts ArraysSource `input`), before any text leaves it:
 * its staged read, which holds no placeholder, between the marks of one triple of the placeholder's shape no other
 * printed text holds (`placeholder`): a number that is `<` and the stage's name, and a type that is the staged read. A
 * text spelled whole spells the staged read (`spelledText`); a cut keeps the stage's name beside it (`cutAt`), so a
 * call knows each stage the units it sends read.
 */
const inputHole = (stage: string, staged: string): string =>
	`\u0000${inputMark}${stage}\u0000${staged}\u0000`

const inputMark = "<"

/**
 * A printed text cut at its holes: `head`, then each hole in the order it is printed with the text after it, up to the
 * next: a placeholder, its number and the type it is cast to there; or a relation input's FROM item (`inputHole`), its
 * stage's name and its staged read.
 */
export interface CutPrint {
	readonly head: string
	readonly holes: ReadonlyArray<CutHole>
}

/** A placeholder of a printed text: its number, the type its use casts it to, and the text after it. */
export interface PlaceholderHole {
	readonly kind: "placeholder"
	readonly number: number
	readonly type: string
	readonly after: string
}

/** One hole of a cut text (CutPrint). */
export type CutHole =
	| PlaceholderHole
	| {
			readonly kind: "input"
			readonly stage: string
			readonly staged: string
			readonly after: string
	  }

/**
 * `text`, its placeholders and input holes marked (`placeholder`, `inputHole`), cut at each: its marks are triples of
 * number, type and the text after, whole.
 */
const cutAt = (text: string): CutPrint => {
	const [head, ...rest] = text.split("\u0000")
	if (head === undefined || rest.length % 3 !== 0) {
		return defect("a printed text's marks are whole")
	}
	const holes: Array<CutHole> = []
	for (let i = 0; i < rest.length; i += 3) {
		const mark = defined(rest[i], "a mark's number")
		const field = defined(rest[i + 1], "a mark's type")
		const after = defined(rest[i + 2], "the text after a mark")
		holes.push(
			mark.startsWith(inputMark)
				? { kind: "input", stage: mark.slice(inputMark.length), staged: field, after }
				: { kind: "placeholder", number: Number(mark), type: field, after }
		)
	}
	return { head, holes }
}

/** Where a statement's text is refused: as ResourceBound, for a bound PostgreSQL or V8 sets on it. */
const statementTextLoc = SourceLoc("SQL statement text", [])

/**
 * The deterministic SQL printer.
 *
 * One AST prints to one text, byte for byte, in every process: the printer reads nothing but its input and uses no
 * locale-sensitive formatting. It quotes every identifier, prints every parameter as `$n::type` and
 * every literal typed, wraps a table's CHECK as `CHECK ((<predicate>) IS TRUE)` and a domain's as
 * `CHECK (VALUE IS NOT DISTINCT FROM NULL OR (<predicate>) IS TRUE)`, and parenthesizes by PostgreSQL's operator precedence so the
 * printed text parses back to the tree it came from.
 *
 * Layout. The insert protocol (write/insert/protocol.ts) is the reference, and the printer reproduces its layout:
 * - a statement's own clauses go on separate lines: the outermost SELECT's FROM, WHERE, GROUP BY, HAVING, ORDER BY,
 *   LIMIT and OFFSET, and each clause of a DML statement;
 * - each CTE of the statement's WITH is a block, `name(cols) AS (` ... `)`, its body indented two spaces;
 * - a query nested anywhere else, a CTE body included, prints on one line;
 * - PL/pgSQL nests by two spaces.
 * Every block is written once into one line sink (core/lines.ts) whose views carry their indentation.
 * Every type, function and relation name is printed by its schema, quoted (printObjectName), so a text means one thing
 * under every search_path: a keyword type is the grammar's, which resolves into pg_catalog itself (sql/ast.ts
 * catalogSpelling), and a configuration name is PostgreSQL's own spelling. Operators alone print bare (sql/ast.ts Ddl).
 *
 * Every identifier is quoted, so case and reserved words never matter.
 */

/**
 * A role of the installation where a statement names it: psql's identifier variable `:"<stem>"`, the role's stem, which
 * `grizzle generate` commits, the one way a statement names an installation's role. Migrate fills it with the role the
 * installation's role space installs (deploy/render/variables.ts resolveVariables), so one drafted file installs under every
 * role space, and one never filled is a syntax error, never another role.
 */
const printRole = (stem: string): string => `:${quoteIdent(stem)}`

/**
 * A role of the installation where a statement reads its name as a value: psql's literal variable `:'<stem>'`, which
 * migrate fills with the quoted literal of the name the installation's role space installs (deploy/render/variables.ts
 * resolveVariables), as it fills printRole's identifier.
 */
const printRoleName = (stem: string): string => `:${quoteString(stem)}`

/** The name of the variable that stands for the current database, psql's own, which a data step may name (deploy/render
 * variables.ts): a name of no role stem, all of which hold `__`. */
export const databaseVariable = "DBNAME"

export const printObjectName = (name: ObjectName): string =>
	`${quoteIdent(name.schema)}.${quoteIdent(name.name)}`

/**
 * A stored relation a statement reads or writes under `alias`: `<schema>.<name> AS <alias>`, the alias left out where
 * it is the relation's own name, the name PostgreSQL reads an unaliased relation by: a cost-chosen statement's
 * relation named by its own name (sql/emit.ts Emitting `costChosen`).
 */
const aliasedTable = (table: ObjectName, alias: string): string =>
	alias === table.name
		? printObjectName(table)
		: `${printObjectName(table)} AS ${quoteIdent(alias)}`

/** Each transaction snapshot's isolation level as BEGIN ISOLATION LEVEL spells it (sql/ast.ts TransactionSnapshot). */
const isolationLevels: { readonly [S in TransactionSnapshot]: string } = {
	statement: "READ COMMITTED",
	transaction: "REPEATABLE READ"
}

/** A constraint trigger's row event as CREATE CONSTRAINT TRIGGER spells it. */

/** A transition trigger's argument: none for a trigger alone, its twin's qualified name for one a swap trades
 * (sql/ast.ts TriggerTwin), the text sql/catalog.ts captureSwapBlock reads back as a function. */
const twinArgument = (twin: TriggerTwin): string => {
	switch (twin.kind) {
		case "alone":
			return ""
		case "twin":
			return quoteString(printObjectName(twin.function))
	}
}

const triggerEventText = (event: TriggerEvent): string => {
	switch (event.kind) {
		case "insert":
			return "INSERT"
		case "delete":
			return "DELETE"
		case "update":
			return `UPDATE OF ${event.columns.map(quoteIdent).join(", ")}`
	}
}

/** A name of pg_catalog's, qualified by it. */
const inCatalog = (name: string): string => printObjectName({ schema: "pg_catalog", name })

/** A pg_catalog type as it names pg_catalog's type under every search_path (sql/ast.ts catalogSpelling). */
const printCatalogType = (name: CatalogTypeName): string => {
	switch (catalogSpelling[name]) {
		case "keyword":
			return name
		case "qualified":
			return inCatalog(name)
	}
}

/**
 * The longest wait for one session's end (writeEndHolders): pg_terminate_backend reads its timeout, an int8 of
 * milliseconds, into a C int, so this, the greatest C int, is the longest wait it holds, and a larger one wraps
 * (9223372036854775807 reads as -1, refused 22003). The end waits for a backend's exit as a migration waits for a lock,
 * with no deadline of grizzle's (adapter/migrate/session.ts): interrupting the migration cancels it, pg_terminate_backend
 * checking for interrupts every 100 ms of its wait (pg_wait_until_termination).
 *
 * @limitKind published
 * @owner PostgreSQL 19.0's pg_terminate_backend (src/backend/storage/ipc/signalfuncs.c)
 * @unit milliseconds
 * @scope the wait for one backend's exit in one statement that ends the sessions holding a dropped role's temporary
 *   objects
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/backend/storage/ipc/signalfuncs.c#L239
 * @quote int timeout; (milliseconds), then timeout = PG_GETARG_INT64(1);
 * @verified 2026-11-23
 */
export const terminationWaitMaxMillis = 2 ** 31 - 1

/**
 * The end of every session that holds a temporary object of a role among `names`, each the SQL text of a role's name
 * (sql/ast.ts EndHolders, sql/catalog.ts UninstallStatement), one statement:
 *
 *   SELECT pg_terminate_backend(pg_stat_get_backend_pid(b.proc), <terminationWaitMaxMillis>)
 *   FROM pg_database AS d, pg_stat_get_backend_idset() AS b(proc)
 *   WHERE d.datname = current_database() AND pg_stat_get_backend_dbid(b.proc) = d.oid AND EXISTS (SELECT FROM
 *   pg_shdepend AS s JOIN pg_roles AS r ON r.oid = s.refobjid CROSS JOIN LATERAL pg_identify_object(s.classid,
 *   s.objid, s.objsubid) AS o WHERE s.dbid = d.oid AND s.refclassid = 'pg_authid'::regclass AND s.deptype = 'o' AND
 *   r.rolname IN (<names>) AND o.schema = 'pg_temp_' || b.proc)
 *
 * Exactly the sessions that hold one, never every session of a login: PostgreSQL 19 names a session's temporary schema
 * pg_temp_<its proc number> (namespace.c InitTempTableNamespace), the number pg_stat_get_backend_pid and _dbid read a
 * backend by (backend_status.c pgstat_get_beentry_by_proc_number), so each backend of the database is matched to its
 * own schema; and the objects a role owns are its owner rows in pg_shdepend, the rows DROP ROLE refuses by
 * (pg_shdepend.c checkSharedDependencies), any kind of object, a table, its function or a type alike, each placed by
 * pg_identify_object, which reads the catalog as it stands, never the transaction's snapshot, so an object a session's
 * exit dropped after the snapshot is found no more. A session that holds objects only of roles that stay keeps running.
 *
 * Each end waits until the backend has exited, which it does after dropping its temporary objects (namespace.c
 * RemoveTempRelationsCallback, run before it leaves): when the statement returns, none of them stands, and DROP ROLE,
 * which reads the catalog as it stands too, finds none. A wait that ran out returns false with a warning, and DROP ROLE
 * refuses the role (2BP01): the transaction rolls back whole.
 *
 * No session of grizzle's makes a new one between this read and DROP ROLE: it makes a temporary object only behind the
 * ledger's fence (deploy/ledger/ledger.ts fenceQuery), a role's inside a Db transaction, under the role its SET LOCAL
 * ROLE takes on, and a login's COPY stage in the one simple Query that takes the fence first (sql/catalog.ts
 * StageStatement); and a migration's transaction took the ledger's ACCESS EXCLUSIVE lock first (uninstall's DROP
 * SCHEMA of the ledger takes it), which waited for every fenced transaction in flight and refuses every new one at its
 * fence. A direct client of a login's credentials, which takes no fence, may still make one there under the login's
 * TEMPORARY; DROP ROLE then refuses the login (2BP01) and the uninstall rolls back whole, to be run again. Revoking the
 * role's TEMPORARY in the same
 * transaction would not do it: another session reads the database's privileges as committed, and makes its object
 * anyway (PostgreSQL 19, 2026-11-23: a session made a temporary table under a role after the role's DROP OWNED in a
 * transaction still open, and DROP ROLE then refused it, 2BP01).
 *
 * PostgreSQL lets a role end a backend whose session user, the login, it holds the privileges of, or any backend of a
 * role not superuser where it holds pg_signal_backend's (signalfuncs.c pg_signal_backend); a role's own membership is
 * not enough, since a session's user is its login, not the role it took on. Uninstall adopts the installation's roles,
 * its logins among them, first; a migration's identity holds pg_signal_backend (docs/operations.md "A migration role that owns the database").
 */
const writeEndHolders = (out: Lines, names: NonEmptyReadonlyArray<string>): void => {
	const backend = `${inCatalog("pg_stat_get_backend_pid")}("b"."proc")`
	out.line(
		`SELECT ${inCatalog("pg_terminate_backend")}(${backend}, ${terminationWaitMaxMillis.toString()})`
	)
	out.line(
		`FROM ${inCatalog("pg_database")} AS "d", ${inCatalog("pg_stat_get_backend_idset")}() AS "b"("proc")`
	)
	out.line(
		`WHERE "d"."datname" = ${inCatalog("current_database")}() AND ${inCatalog("pg_stat_get_backend_dbid")}("b"."proc") = "d"."oid" AND EXISTS (SELECT FROM ${inCatalog("pg_shdepend")} AS "s" JOIN ${inCatalog("pg_roles")} AS "r" ON "r"."oid" = "s"."refobjid" CROSS JOIN LATERAL ${inCatalog("pg_identify_object")}("s"."classid", "s"."objid", "s"."objsubid") AS "o" WHERE "s"."dbid" = "d"."oid" AND "s"."refclassid" = ${quoteString("pg_catalog.pg_authid")}::${printCatalogType("regclass")} AND "s"."deptype" = ${quoteString("o")} AND "r"."rolname" IN (${names.join(", ")}) AND "o"."schema" = ${quoteString("pg_temp_")} || "b"."proc")`
	)
}

/** The seconds since the Unix epoch at the call's transaction's instant: numeric, exact to the microsecond. */
const transactionSeconds = (): string =>
	`${inCatalog("extract")}(${printLiteral({ kind: "text", value: "epoch" }, types.text).text}, ${inCatalog("transaction_timestamp")}())`

/**
 * The microseconds in a second, the resolution PostgreSQL's timestamps hold (SI prefix micro, 10^-6).
 *
 * @formatConstant a second in microseconds: 10^6
 */
const microsPerSecond = 1_000_000n

/**
 * The milliseconds in a second, the resolution of JavaScript's Date (SI prefix milli, 10^-3).
 *
 * @formatConstant a second in milliseconds: 10^3
 */
const millisPerSecond = 1_000n

/** The factor that counts seconds in a clock unit. */
const clockFactors: { readonly [U in ClockUnit]: bigint } = {
	micros: microsPerSecond,
	millis: millisPerSecond
}

/** The microseconds in a millisecond, the factor a microsecond count is floored by to count milliseconds. */
const microsPerMilli = microsPerSecond / millisPerSecond

/**
 * `instant` counted in `unit` since the Unix epoch, floored (sql/ast.ts Expr clock). The call's transaction's instant
 * is read through its timestamptz: its seconds times the unit's factor, which counts microseconds exactly and
 * milliseconds with a fraction `floor` drops. A moved call's instant is a count already, microseconds in PostgreSQL's
 * own coordinate (check/clock.ts clockInstant), so its reading is that count plus PostgreSQL's epoch in microseconds
 * since the Unix epoch (core/clock.ts postgresEpochMicros), numeric, so no sum leaves int8, and its milliseconds that
 * floored by a thousand: no timestamptz is made of it, whose extract('epoch') past PG_INT64_MAX microseconds since 1970,
 * the top 29 years of the clock's range, divides at numeric_div's default scale and rounds (REL_19_0
 * src/backend/utils/adt/timestamp.c timestamptz_part_common, DTK_EPOCH), so every instant of the range, which the shell
 * holds the stated instant to, reads exactly.
 */
const clockReading = (instant: ClockInstant, unit: ClockUnit): string => {
	switch (instant.kind) {
		case "transaction":
			return transactionReading(unit)
		case "moved":
			return movedReading(exprText(instant.at), unit)
	}
}

/** The call's transaction's instant counted in `unit` (clockReading). */
const transactionReading = (unit: ClockUnit): string => {
	const counted = `${transactionSeconds()} * ${printLiteral({ kind: "int", value: clockFactors[unit] }, types.numeric).text}`
	switch (unit) {
		case "micros":
			return counted
		case "millis":
			return `${inCatalog("floor")}(${counted})`
	}
}

/** A moved call's stated instant `at`, PostgreSQL's microseconds since 2000-01-01, counted in `unit` (clockReading). */
const movedReading = (at: string, unit: ClockUnit): string => {
	const micros = `(${at}::${inCatalog("numeric")} + ${printLiteral({ kind: "int", value: postgresEpochMicros }, types.numeric).text})`
	switch (unit) {
		case "micros":
			return micros
		case "millis":
			return `${inCatalog("floor")}(${micros} / ${printLiteral({ kind: "int", value: microsPerMilli }, types.numeric).text})`
	}
}

/** closedSearchPath as a SET clause spells it. */
const printedSearchPath = closedSearchPath.map(quoteIdent).join(", ")

/**
 * A login default as ALTER ROLE ... SET spells it: search_path's schemas as a list, each quoted, since PostgreSQL reads
 * one string literal as a path of one schema; a setting of an SLA as its milliseconds (slaSettingMillis), an integer,
 * the setting's own unit; a text parameter's value as one string literal.
 */
export const printRoleSetting = (setting: RoleSetting): string => {
	if (setting.parameter === "search_path") {
		return `search_path = ${printedSearchPath}`
	}
	if (
		setting.parameter === "transaction_timeout" ||
		setting.parameter === "idle_in_transaction_session_timeout"
	) {
		return `${setting.parameter} = ${slaSettingMillis(setting).toString()}`
	}
	return `${setting.parameter} = ${quoteString(setting.value)}`
}

/**
 * A login default's value as PostgreSQL stores it, the text after `<parameter>=` in pg_db_role_setting: a text
 * parameter's value as it is; a setting of an SLA as the integer ALTER ROLE ... SET stated (printRoleSetting), which
 * PostgreSQL stores as it was written (guc.c flatten_set_variable_args), unitless; search_path's schemas each as
 * quote_identifier spells it, joined by ", ", which leaves closedSearchPath's two names bare.
 */
export const storedSettingValue = (setting: RoleSetting): string => {
	if (setting.parameter === "search_path") {
		return closedSearchPath.join(", ")
	}
	if (
		setting.parameter === "transaction_timeout" ||
		setting.parameter === "idle_in_transaction_session_timeout"
	) {
		return slaSettingMillis(setting).toString()
	}
	return setting.value
}

/**
 * The milliseconds a setting of a login's SLA stores (sql/ast.ts SlaSetting): idle_in_transaction_session_timeout the
 * SLA, and transaction_timeout one millisecond, the settings' quantum, past it, which PostgreSQL requires of
 * transaction_timeout to arm idle_in_transaction_session_timeout (src/backend/tcop/postgres.c PostgresMain), the one
 * timeout that ends a backend waiting in an aborted transaction block, whose transaction_timeout AbortTransaction
 * disarmed. Never headroom: each interval starts after its call's start, so neither ends a call its client waits on.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0's timeouts (src/backend/tcop/postgres.c PostgresMain, src/backend/access/transam/xact.c
 *   AbortTransaction)
 * @unit milliseconds
 * @scope each of the two settings one login's role stores from its SLA
 * @derivation PostgresMain arms the idle-in-transaction timer, in an aborted block and in an open one alike, only when
 *   `IdleInTransactionSessionTimeout < TransactionTimeout || TransactionTimeout == 0`
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/tcop/postgres.c#L4667-L4668 and #L4681-L4682), and
 *   AbortTransaction runs `if (TransactionTimeout > 0) disable_timeout(TRANSACTION_TIMEOUT, false);`
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/access/transam/xact.c#L2880-L2881); both settings
 *   are ints of milliseconds (guc_parameters.dat, GUC_UNIT_MS), so the least transaction_timeout strictly above an
 *   idle timeout of the SLA is the SLA plus one; verified 2026-12-11
 */
const slaSettingMillis = (setting: SlaSetting): number => {
	switch (setting.parameter) {
		case "idle_in_transaction_session_timeout":
			return setting.sla.millis
		case "transaction_timeout":
			return transactionTimeoutMillis(setting.sla)
	}
}

/**
 * A text as one argument of a startup packet's options, which PostgreSQL splits at whitespace, taking the character
 * after a backslash as it is: each backslash and whitespace character escaped.
 */
const optionArgument = (text: string): string => {
	let out = ""
	for (const c of text) {
		out += c === "\\" || c.trim() === "" ? `\\${c}` : c
	}
	return out
}

/**
 * Startup settings as a startup packet's `options`, `-c <parameter>=<value>` each, in order: a login default's value as
 * PostgreSQL stores it (storedSettingValue), so each session that sends them starts under exactly the stored defaults,
 * and an owner's setting's as it is.
 */
export const printStartupOptions = (settings: NonEmptyReadonlyArray<StartupSetting>): string =>
	settings
		.map(
			(s) =>
				`-c ${optionArgument(`${s.parameter}=${s.parameter === "row_security" ? s.value : storedSettingValue(s)}`)}`
		)
		.join(" ")

/**
 * A text[] literal's text: each element double-quoted, its backslashes and double quotes escaped, so any name is one
 * element, an empty one and one holding a comma, a brace or a space included.
 */
export const textArrayLiteral = (elements: ReadonlyArray<string>): string =>
	`{${elements.map((e) => `"${e.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`).join(",")}}`

/**
 * The setting a transaction's claims stand in behind their tag, which its claims' entry sets (physical/ddl/session.ts),
 * and the constraint name a refusal of them carries (refuseClaims).
 */
export const claimsSettingName = "grizzle.claims"

/**
 * The setting the plan advice a statement is planned under is in force by (sql/advice.ts): a routine's, which its
 * CREATE FUNCTION's SET clause sets for every call of it (createFunctionBlock), and a Db transaction's, which its
 * prologue sets local to the transaction (deploy/ledger/ledger.ts enter), so every plan and replan of every statement
 * grizzle sends is made under the advice its scope carries.
 *
 * @formatConstant pg_plan_advice's setting of the advice it applies
 *   (https://github.com/postgres/postgres/blob/REL_19_0/contrib/pg_plan_advice/pg_plan_advice.c#L70)
 */
export const adviceSettingName = "pg_plan_advice.advice"

/** `::` and a pg_catalog type, as a cast appends it. */
const castTo = (name: CatalogTypeName): string => `::${printCatalogType(name)}`

/** `::` and the array of a pg_catalog type. */
const castToArray = (name: CatalogTypeName): string => `::${printCatalogType(name)}[]`

/**
 * Why a claims setting cannot be read: it holds no claims document at all, unset or empty (`absent`); its text is no
 * claims document (`malformed`); or a context's member holds other keys than its fields (`member`).
 */
type ClaimsFault =
	| { readonly kind: "absent" }
	| { readonly kind: "malformed" }
	| { readonly kind: "member"; readonly context: string }

/** A claims fault's DETAIL (write/refusal.ts): `c-`, `c[]` or `c["<Context>"]`, none carrying a claim value. */
const claimsDetail = (fault: ClaimsFault): string => {
	switch (fault.kind) {
		case "absent":
			return "c-"
		case "malformed":
			return "c[]"
		case "member":
			return `c${JSON.stringify([fault.context])}`
	}
}

/**
 * The refusal of an unreadable claims setting (`ClaimsFault`), through the installation's refusal function
 * (write/refusal.ts): SQLSTATE 22P02, the setting's name as the constraint name, and the fault's DETAIL (claimsDetail).
 * It never returns.
 */
const refuseClaims = (refusal: QualifiedFunctionRef, fault: ClaimsFault): string =>
	`${printFunctionName(refusal)}('22P02'${castTo("text")}, ${quoteString(claimsSettingName)}${castTo("text")}, ${quoteString(claimsDetail(fault))}${castTo("text")})`

/**
 * The jsonpath of a claims document's members that break the shape the Db path writes (adapter/db/claims.ts): a member
 * that is no object, or an object holding a value that is no string.
 */
const claimsMisshapen = `'strict $.* ? (@.type() != "object" || exists (@.* ? (@.type() != "string")))'${castTo("jsonpath")}`

/**
 * The transaction's claims document as a one-row query of one column, "j", read through the source's claims reader
 * (physical/ddl/session.ts), which returns what the transaction's prologue entered under its session's secret: as
 * jsonb where it is a JSON object without a repeated key at any depth that jsonb reads; refused through the source's
 * refusal function as no claims document where it is any other text, invalid JSON included; and refused as absent
 * where no seal sealed the session, the reader's NULL, where the setting holds no document the session's secret tags
 * at the transaction's start, none entered among them, the reader's `''`, or where it entered `''` (`NULL <> ''` is no
 * match, so each takes the outer ELSE). Absent claims are no empty document: a transaction that entered no claims reads no world of no facts,
 * so every Db's transaction enters its claims, `{}` where it has no fact (adapter/db/claims.ts). Its members' shape is
 * judged where it is read (contextClaims), over the jsonb it parsed once. pg_input_is_valid reads its type's name as
 * text, so the name is pg_catalog's, qualified.
 */
const claimsDocument = (source: ContextSource, claims: VerifiedClaims): string =>
	`SELECT CASE WHEN "k"."s" <> ''${castTo("text")} THEN CASE WHEN "k"."s" IS JSON OBJECT WITH UNIQUE KEYS AND ${inCatalog("pg_input_is_valid")}("k"."s", ${quoteString(inCatalog("jsonb"))}${castTo("text")}) THEN "k"."s"${castTo("jsonb")} ELSE ${inCatalog("to_jsonb")}(${refuseClaims(source.refusal, { kind: "malformed" })}) END ELSE ${inCatalog("to_jsonb")}(${refuseClaims(source.refusal, { kind: "absent" })}) END AS "j" FROM (SELECT ${printFunctionName(claims.reader)}() AS "s") AS "k"`

/** A claim of a context source in the claims document `document`: its JSON string at `field`, cast to `type`. */
const claimRead = (document: string, source: ContextSource, field: string, type: TypeRef): string =>
	`(${document} #>> ${quoteString(textArrayLiteral([source.context, field]))}${castToArray("text")})::${printType(type)}`

/**
 * The claims document as a context source reads it (sql/ast.ts ContextSource), a scalar subquery: refused through the
 * source's refusal function where the document is no claims document, a member that is no object of strings breaking
 * the shape the Db path writes; the document where it holds no member for the context, or a member holding exactly the
 * source's fields, each a value of the type it is judged by (ContextColumn `judged`: its field's own, a domain's,
 * pattern's or roster's domain included), which reads every claim once here, so a claim its type or its refinement
 * refuses raises that error (22P02, 22003, 23514) wherever the context is read, whichever columns the source's
 * readers read (a read of a string is never NULL, so num_nonnulls counts every field); and refused where the member
 * holds any other keys. It reads no column of the statement, so PostgreSQL computes it once per statement as an
 * InitPlan, calling the claims reader once: when it is first read, or, under a parallel plan, in the leader before the
 * workers start.
 */
const contextClaims = (source: ContextSource, claims: VerifiedClaims): string => {
	const context = `${quoteString(source.context)}${castTo("text")}`
	const member = `("d"."j" -> ${context})`
	const keys = `${quoteString(textArrayLiteral(source.columns.map((c) => c.field)))}${castToArray("text")}`
	const reads = source.columns
		.map((c) => claimRead(`"d"."j"`, source, c.field, c.judged))
		.join(", ")
	const readable = `${member} ?& ${keys} AND (${member} - ${keys}) = '{}'${castTo("jsonb")} AND ${inCatalog("num_nonnulls")}(${reads}) = ${source.columns.length}`
	return `(SELECT CASE WHEN ${inCatalog("jsonb_path_exists")}("d"."j", ${claimsMisshapen}) THEN ${inCatalog("to_jsonb")}(${refuseClaims(source.refusal, { kind: "malformed" })}) WHEN NOT ("d"."j" ? ${context}) OR (${readable}) THEN "d"."j" ELSE ${inCatalog("to_jsonb")}(${refuseClaims(source.refusal, { kind: "member", context: source.context })}) END FROM (${claimsDocument(source, claims)}) AS "d")`
}

/** A context source's claims where an object the installation creates reads them (sql/ast.ts ContextClaims). */
type VerifiedClaims = Extract<ContextClaims, { readonly kind: "verified" }>

/**
 * A context source (sql/ast.ts ContextSource) as a derived table, its claims read where they stand (ContextClaims),
 * each column its claim, collated as the column is, planned apart under its alias (`plannedApart`), its one row,
 * `inner`, its level's one item, whatever it estimates.
 */
const printContextSource = (source: ContextSource): string => {
	const claims = source.claims
	switch (claims.kind) {
		case "verified":
			return printVerifiedContext(source, claims)
		case "entered":
			return printEnteredContext(source)
	}
}

/**
 * A context source over the verified claims: the claims document as the source reads it, once, as the column "j" of its
 * one row, and each column its claim over the one row where the document holds the context. The document's query
 * calls the refusal function, which is VOLATILE, so PostgreSQL never pulls the row up into the source, and the
 * document stays one InitPlan however many columns are read.
 */
const printVerifiedContext = (source: ContextSource, claims: VerifiedClaims): string => {
	const row = quoteIdent(source.inner)
	const reads = source.columns.map((c) => {
		const read = claimRead(`${row}."j"`, source, c.field, c.column.type)
		return c.column.collation === "default"
			? read
			: `${read} COLLATE ${printObjectName(c.column.collation)}`
	})
	return plannedApart(
		`SELECT ${reads.join(", ")} FROM (SELECT ${contextClaims(source, claims)} AS "j") AS ${row} WHERE ${row}."j" ? ${quoteString(source.context)}${castTo("text")}`,
		source.alias,
		source.columns.map((c) => c.column.name)
	)
}

/**
 * A context source over the claims a Db's prologue entered: each field's setting (core/parameters.ts claimSetting), the
 * text of an array of 0 or 1 claims, cast to the array of the type its claim is judged by, then of its column's type,
 * so a claim its domain, pattern or roster refuses raises that error wherever the context is read, the arrays unnested
 * in lockstep in one function scan under `inner`, which PostgreSQL reads once a statement (nodeFunctionscan.c), one row
 * where the Db holds a fact of the context, none where it holds none:
 *
 *   (SELECT "r2"."c1", "r2"."c2" FROM ROWS FROM (pg_catalog.unnest(COALESCE(NULLIF(
 *     pg_catalog.current_setting('grizzle.__claim_<d1>', true), ''), <refusal>::text)::<domain>[]::text[]
 *     COLLATE pg_catalog.pg_c_utf8), pg_catalog.unnest(...)) AS "r2"("c1", "c2") OFFSET 0) AS "r1"("c1", "c2")
 *
 * A setting no prologue of the transaction entered is unset, or empty where an earlier transaction of the session set
 * it: either is refused as absent claims through the source's refusal function, as a verified read refuses a
 * transaction that entered no claims (claimsDocument), never read as no fact. The refusal is VOLATILE, so no plan
 * evaluates it, a generic plan's or EXPLAIN's outside a Db's transaction included; only a statement that reads an
 * absent setting raises it.
 */
const printEnteredContext = (source: ContextSource): string => {
	const row = quoteIdent(source.inner)
	const names = source.columns.map((c) => c.column.name)
	const absent = refuseClaims(source.refusal, { kind: "absent" })
	const calls = source.columns.map((c) => {
		const setting = `COALESCE(NULLIF(${inCatalog("current_setting")}(${quoteString(claimSetting(source.context, c.field))}${castTo("text")}, true), ''${castTo("text")}), ${absent}${castTo("text")})`
		const array = `${setting}::${arrayOf(c.judged)}::${arrayOf(c.column.type)}`
		return `${inCatalog("unnest")}(${c.column.collation === "default" ? array : `${array} COLLATE ${printObjectName(c.column.collation)}`})`
	})
	return plannedApart(
		`SELECT ${names.map((n) => `${row}.${quoteIdent(n)}`).join(", ")} FROM ROWS FROM (${calls.join(", ")}) AS ${row}(${printIdentList(names)})`,
		source.alias,
		names
	)
}

/** numeric's precision and scale, or bit(n)'s length. */
const builtinTypmod = (type: Extract<TypeRef, { readonly kind: "builtin" }>): string => {
	if (type.name === "bit") {
		return `(${type.length})`
	}
	return "precision" in type ? `(${type.precision}, ${type.scale})` : ""
}

export const printType = (type: TypeRef): string => {
	const array = type.array ? "[]" : ""
	switch (type.kind) {
		case "named":
			return `${printObjectName(type)}${namedTypmod(type)}${array}`
		case "builtin":
			return `${printCatalogType(type.name)}${builtinTypmod(type)}${array}`
	}
}

const namedTypmod = (type: Extract<TypeRef, { readonly kind: "named" }>): string =>
	type.typmod.length === 0 ? "" : `(${type.typmod.join(", ")})`

/**
 * A type as a declared function's body names it: a named type, one of the function's own schema (its row types), by
 * its name alone, which the function's pinned search_path resolves wherever the function stands, its installed schema
 * or the drift check's scratch schema, whose replay renames a header's schema and never a body's text; a builtin as it
 * prints.
 */
export const typeOnSearchPath = (type: TypeRef): string =>
	type.kind === "named"
		? `${quoteIdent(type.name)}${namedTypmod(type)}${type.array ? "[]" : ""}`
		: printType(type)

const isInt4 = (type: TypeRef): boolean =>
	type.kind === "builtin" && type.name === "integer" && !type.array

const isSpecialDecimal = (value: string): boolean =>
	value === "NaN" || value === "Infinity" || value === "-Infinity"

/**
 * The printer's precedence levels, loosest binding first, after PostgreSQL's operator table: OR, AND, NOT, IS,
 * comparisons, BETWEEN and IN, any other operator, `+ -`, `* / %`, COLLATE, unary minus, `::`, atoms. Each level binds
 * more tightly than every level before it.
 */
const levels = [
	"or",
	"and",
	"not",
	"is",
	"compare",
	"between",
	"other",
	"add",
	"mul",
	"collate",
	"negate",
	"cast",
	"atom"
] as const

type Level = (typeof levels)[number]

/** Whether level `a` binds more loosely than level `b`. */
const looser = (a: Level, b: Level): boolean => levels.indexOf(a) < levels.indexOf(b)

export interface Printed {
	readonly text: string
	readonly level: Level
}

const printedOf = (text: string, level: Level): Printed => ({ text, level })

/**
 * How the printer spells a literal before its cast: a string, quoted, that the type's input function reads, or bare, a
 * boolean or numeric constant PostgreSQL types itself, or a bit string's hex constant, `X'<digits>'`. A negative bare
 * number is parenthesized, the unary minus of its magnitude.
 */
export type LiteralSpelling =
	| { readonly kind: "quoted"; readonly text: string }
	| { readonly kind: "bare"; readonly text: string }

/**
 * NaN and the infinities are words, read by numeric's input function.
 *
 * String spells a finite double other than -0 in its shortest round-trip form.
 *
 * Quoted, so NaN, the infinities and -0 reach the float input function exactly.
 */
export const spellingOf = (value: LiteralValue): LiteralSpelling => {
	switch (value.kind) {
		case "bool":
			return { kind: "bare", text: value.value ? "true" : "false" }
		case "int":
			return {
				kind: "bare",
				text: value.value < 0n ? `(${value.value.toString()})` : value.value.toString()
			}
		case "decimal":
			return isSpecialDecimal(value.value)
				? { kind: "quoted", text: value.value }
				: { kind: "bare", text: value.value.startsWith("-") ? `(${value.value})` : value.value }
		case "float":
			return { kind: "quoted", text: String(value.value) }
		case "floatSpecial":
			return { kind: "quoted", text: value.value }
		case "text":
			return { kind: "quoted", text: value.value }
		case "bits":
			return { kind: "bare", text: hexConstant(value.hex) }
	}
}

/** A bit string's hex constant, X'<digits>': its digits are 0-9 and A-F alone, so none needs quoting. */
const hexConstant = (hex: string): string => `X'${hex}'`

/**
 * PostgreSQL's boolean constants are typed boolean; a boolean domain casts them.
 *
 * Only a nonnegative integer constant within int4 prints bare, since PostgreSQL types it integer itself (as in
 * `count(*) > 1`). A negative one prints parenthesized and typed, (-N)::integer like every other negative literal:
 * gram.y folds the minus into the constant, which make_const then types by its value (so -2147483648 is an
 * integer constant though its magnitude is not), and the cast states the type whatever the value.
 */
const printLiteral = (value: LiteralValue, type: TypeRef): Printed => {
	if (value.kind === "bool" && type.kind === "builtin" && type.name === "boolean" && !type.array) {
		return printedOf(literalText(value), "atom")
	}
	if (value.kind === "int" && isInt4(type) && value.value >= 0n) {
		return printedOf(literalText(value), "atom")
	}
	return typedLiteral(value, type)
}

const literalText = (value: LiteralValue): string => {
	const spelling = spellingOf(value)
	return spelling.kind === "quoted" ? quoteString(spelling.text) : spelling.text
}

/** A literal cast to its type, a constant of that type wherever it stands, whatever its value. */
const typedLiteral = (value: LiteralValue, type: TypeRef): Printed =>
	printedOf(`${literalText(value)}::${printType(type)}`, "cast")

/** Whether `e` is a constant as a query's clauses read one: a literal, or the unary minus of one. */
const isConstant = (e: Expr): boolean =>
	e.kind === "literal" || (e.kind === "negate" && isConstant(e.expr))

/**
 * An item of a query's GROUP BY or DISTINCT ON, or of its ORDER BY. PostgreSQL reads a bare constant there, whatever
 * parentheses hold it, as an output column's position where it is an integer and refuses any other
 * (parse_clause.c findTargetlistEntrySQL92), and gram.y folds a unary minus into a numeric constant (doNegate), so a
 * literal, under any minus, prints typed, which PostgreSQL reads as the constant itself.
 */
const clauseItem = (e: Expr): Printed =>
	e.kind === "literal"
		? typedLiteral(e.value, e.type)
		: e.kind === "negate"
			? negated(clauseItem(e.expr))
			: expr(e)

/** The unary minus of an operand: "--" would open a comment. */
const negated = (operand: Printed): Printed => {
	const text = wrap(operand, "negate")
	return printedOf(text.startsWith("-") ? `-(${text})` : `-${text}`, "negate")
}

const comparisonOperators: ReadonlySet<string> = new Set(["=", "<>", "<", "<=", ">", ">="])
const additiveOperators: ReadonlySet<string> = new Set(["+", "-"])
const multiplicativeOperators: ReadonlySet<string> = new Set(["*", "/", "%"])

/** A child's text, parenthesized unless it binds at least as tightly as `level`. */
const wrap = (child: Printed, level: Level): string =>
	looser(child.level, level) ? `(${child.text})` : child.text

/** A child's text, parenthesized unless it binds more tightly than `level`. */
const wrapTighter = (child: Printed, level: Level): string =>
	looser(level, child.level) ? child.text : `(${child.text})`

/** ASC, the default, prints bare. */
const directed = (text: string, direction: OrderItem["direction"]): string =>
	direction === "ASC" ? text : `${text} ${direction}`

/** What an ORDER BY key orders by: its expression's value, or a float's zero-sign term (sql/ast.ts OrderItem). */
const orderedExpr = (item: OrderItem): Expr =>
	item.zeroSign === "none" ? item.expr : zeroSignTerm(item.expr, item.zeroSign)

const printOrderItem = (item: OrderItem): string =>
	directed(exprText(orderedExpr(item)), item.direction)

const printOrderBy = (items: ReadonlyArray<OrderItem>): string =>
	items.map(printOrderItem).join(", ")

const printFrameBound = (bound: FrameBound): string => {
	switch (bound.kind) {
		case "unboundedPreceding":
			return "UNBOUNDED PRECEDING"
		case "currentRow":
			return "CURRENT ROW"
		case "unboundedFollowing":
			return "UNBOUNDED FOLLOWING"
		case "offset":
			return `${bound.offset.toString()} ${bound.direction}`
	}
}

const printWindow = (spec: WindowSpec): string => {
	const parts: Array<string> = []
	if (spec.partitionBy.length > 0) {
		parts.push(`PARTITION BY ${spec.partitionBy.map((e) => exprText(e)).join(", ")}`)
	}
	if (spec.orderBy.length > 0) {
		parts.push(`ORDER BY ${printOrderBy(spec.orderBy)}`)
	}
	if (spec.frame !== undefined) {
		parts.push(
			`ROWS BETWEEN ${printFrameBound(spec.frame.start)} AND ${printFrameBound(spec.frame.end)}`
		)
	}
	return `(${parts.join(" ")})`
}

/** A row of `items`: `ROW(x)` of one item, which parentheses alone would read as `x`, and `(a, b)` of more. */
const printRow = (items: NonEmptyReadonlyArray<Expr>): string => {
	const text = items.map((item) => exprText(item)).join(", ")
	return items.length === 1 ? `ROW(${text})` : `(${text})`
}

/** A composite's items as a row (printRow), an absent attribute NULL of its type (sql/ast.ts AbsentAttribute). */
const compositeRow = (items: NonEmptyReadonlyArray<CompositeItem>): string => {
	const text = items
		.map((item) => (item.kind === "absent" ? `NULL::${printType(item.type)}` : exprText(item)))
		.join(", ")
	return items.length === 1 ? `ROW(${text})` : `(${text})`
}

/** The two rows `pairs` holds place by place (Expr `rowCompare`, `imageDiffers`), each printed as a row
 * (`printRow`). */
const printRows = (
	pairs: NonEmptyReadonlyArray<readonly [Expr, Expr]>
): readonly [string, string] => [
	printRow(mapNonEmpty(pairs, ([l]) => l)),
	printRow(mapNonEmpty(pairs, ([, r]) => r))
]

const printFunctionName = (fn: FunctionRef): string => {
	switch (fn.kind) {
		case "builtin":
			return inCatalog(fn.name)
		case "arrayAgg":
			return inCatalog("array_agg")
		case "qualified":
			return printObjectName(fn)
	}
}

/** A call up to its OVER clause. */
const callHead = (call: FunctionCall): string => {
	if (call.star) {
		return call.filter === undefined
			? `${inCatalog("count")}(*)`
			: `${inCatalog("count")}(*) FILTER (WHERE ${exprText(call.filter)})`
	}
	let args = call.args.map((arg) => exprText(arg)).join(", ")
	if (call.distinct) {
		args = `DISTINCT ${args}`
	}
	if (call.orderBy.length > 0) {
		args = `${args} ORDER BY ${printOrderBy(call.orderBy)}`
	}
	const head = `${printFunctionName(call.fn)}(${args})`
	return call.withinGroup.length === 0
		? head
		: `${head} WITHIN GROUP (ORDER BY ${printOrderBy(call.withinGroup)})`
}

/** A windowed call is parenthesized when cast, as in `(SUM(count) OVER ())::bigint`. */
const printCall = (call: FunctionCall): Printed =>
	call.over === undefined
		? printedOf(callHead(call), "atom")
		: printedOf(`${callHead(call)} OVER ${printWindow(call.over)}`, "cast")

const binaryLevels = (
	op: string,
	qualified: boolean
): { readonly self: Level; readonly assoc: "left" | "none" } => {
	if (qualified) {
		return { self: "other", assoc: "left" }
	}
	if (comparisonOperators.has(op)) {
		return { self: "compare", assoc: "none" }
	}
	if (additiveOperators.has(op)) {
		return { self: "add", assoc: "left" }
	}
	if (multiplicativeOperators.has(op)) {
		return { self: "mul", assoc: "left" }
	}
	return { self: "other", assoc: "left" }
}

/** "--" would open a comment. */
const expr = (e: Expr): Printed => {
	switch (e.kind) {
		case "column":
			return printedOf(
				e.table === undefined
					? quoteIdent(e.column)
					: `${quoteIdent(e.table)}.${quoteIdent(e.column)}`,
				"atom"
			)
		case "excluded":
			return printedOf(`EXCLUDED.${quoteIdent(e.column)}`, "atom")
		case "returning":
			return printedOf(`${e.side}.${quoteIdent(e.column)}`, "atom")
		case "param":
			return printedOf(placeholder(e.slot.number, printType(e.type)), "cast")
		case "clock":
			return printedOf(`(${clockReading(e.instant, e.unit)})::${printType(e.type)}`, "cast")
		case "literal":
			return printLiteral(e.value, e.type)
		case "cast":
			return printedOf(`${wrap(expr(e.expr), "atom")}::${printType(e.type)}`, "cast")
		case "collate":
			return printedOf(
				`${wrap(expr(e.expr), "collate")} COLLATE ${printObjectName(e.collation)}`,
				"collate"
			)
		case "access":
			return expr(e.expr)
		case "binary": {
			const qualified = e.schema !== undefined
			const { self, assoc } = binaryLevels(e.op, qualified)
			const op = e.schema !== undefined ? `OPERATOR(${quoteIdent(e.schema)}.${e.op})` : e.op
			const left = assoc === "left" ? wrap(expr(e.left), self) : wrapTighter(expr(e.left), self)
			const right = wrapTighter(expr(e.right), self)
			return printedOf(`${left} ${op} ${right}`, self)
		}
		case "equalsAny": {
			const { self } = binaryLevels("=", e.schema !== undefined)
			const op = e.schema !== undefined ? `OPERATOR(${quoteIdent(e.schema)}.=)` : "="
			return printedOf(`${wrapTighter(expr(e.expr), self)} ${op} ANY (${exprText(e.array)})`, self)
		}
		case "among":
			return expr(amongCondition(e.among))
		case "negate":
			return negated(expr(e.expr))
		case "and":
			return printedOf(e.args.map((arg) => wrapTighter(expr(arg), "and")).join(" AND "), "and")
		case "or":
			return printedOf(e.args.map((arg) => wrapTighter(expr(arg), "or")).join(" OR "), "or")
		case "not":
			return printedOf(`NOT ${wrap(expr(e.expr), "not")}`, "not")
		case "isTrue":
			return printedOf(`${wrap(expr(e.expr), "atom")} IS TRUE`, "is")
		case "isNotNull":
			return printedOf(`${wrap(expr(e.expr), "atom")} IS NOT NULL`, "is")
		case "between": {
			const keyword = e.not ? "NOT BETWEEN" : "BETWEEN"
			const operand = (x: Expr): string => wrap(expr(x), "other")
			/**
			 * The lower bound is PostgreSQL's b_expr, which has no COLLATE: anything binding at COLLATE or looser is
			 * parenthesized, so no bare COLLATE can stand there (an atom, a cast and a negation hold none outside
			 * parentheses).
			 */
			const low = wrap(expr(e.low), "negate")
			return printedOf(`${operand(e.expr)} ${keyword} ${low} AND ${operand(e.high)}`, "between")
		}
		case "inList": {
			const keyword = e.not ? "NOT IN" : "IN"
			const list = e.list.map((item) => exprText(item)).join(", ")
			return printedOf(`${wrap(expr(e.expr), "other")} ${keyword} (${list})`, "between")
		}
		case "exists":
			return e.not
				? printedOf(`NOT EXISTS (${printSelectInline(e.query, "placed")})`, "not")
				: printedOf(`EXISTS (${printSelectInline(e.query, "placed")})`, "atom")
		case "subquery":
			return printedOf(`(${printSelectInline(e.query, "placed")})`, "atom")
		case "array":
			return printedOf(`ARRAY(${printSelectInline(e.query, "placed")})`, "atom")
		case "rowCompare": {
			const [left, right] = printRows(e.pairs)
			return printedOf(`${left} ${e.op} ${right}`, "compare")
		}
		case "composite":
			return printedOf(`${compositeRow(e.items)}::${printType(e.type)}`, "cast")
		case "imageDiffers":
			return printedOf(`${inCatalog("record_image_ne")}(${printRows(e.pairs).join(", ")})`, "atom")
		case "rowJson":
			return printedOf(`${inCatalog("to_jsonb")}(${printRow(e.items)})`, "atom")
		case "case":
			return printedOf(
				["CASE", ...printWhens(e.whens), `ELSE ${exprText(e.else)}`, "END"].join(" "),
				"atom"
			)
		case "simpleCase":
			return printedOf(
				[
					"CASE",
					exprText(e.operand),
					...printWhens(e.whens),
					`ELSE ${exprText(e.else)}`,
					"END"
				].join(" "),
				"atom"
			)
		case "exhaustiveCase":
			return printedOf(
				["CASE", exprText(e.operand), ...printWhens(e.whens), "END"].join(" "),
				"atom"
			)
		case "call":
			return printCall(e)
		case "greatest":
		case "least":
			return printedOf(
				`${e.kind === "greatest" ? "GREATEST" : "LEAST"}(${e.args.map((arg) => exprText(arg)).join(", ")})`,
				"atom"
			)
		case "coalesce":
			return printedOf(`COALESCE(${e.args.map((arg) => exprText(arg)).join(", ")})`, "atom")
		case "domainValue":
			return printedOf("VALUE", "atom")
		case "user":
			return printedOf(e.name, "atom")
		case "plVar":
			return printedOf(quoteIdent(e.name), "atom")
		case "plSpecial":
			return printedOf(e.name, "atom")
		case "field":
			return printedOf(`${expr(e.record).text}.${quoteIdent(e.field)}`, "atom")
		case "regclass":
			return printedOf(regclassText(e.relation), "cast")
		case "complement":
			return printedOf(`~ ${wrap(expr(e.expr), "cast")}`, "other")
		case "lowerAscii":
			return printedOf(
				`${inCatalog("lower")}(${wrap(expr(e.expr), "collate")} COLLATE ${inCatalog("C")}) COLLATE ${printObjectName(cUtf8Collation)}`,
				"collate"
			)
		case "nullif":
			return printedOf(`NULLIF(${exprText(e.expr)}, ${exprText(e.absent)})`, "atom")
		case "subscript":
			return printedOf(`(${exprText(e.array)})[${exprText(e.index)}]`, "atom")
		case "attribute":
			return printedOf(`(${exprText(e.record)}).${quoteIdent(e.attribute)}`, "atom")
	}
}

/** A relation as a regclass value: its quoted qualified name, read by regclass's input function, never by a path. */
const regclassText = (relation: ObjectName): string =>
	`${quoteString(printObjectName(relation))}${castTo("regclass")}`

/** An expression's text, its placeholders marked (`placeholder`), as every block of the printer holds it. */
const exprText = (e: Expr): string => expr(e).text

/** A CASE's whens, each `WHEN <when> THEN <result>`. */
const printWhens = (
	whens: ReadonlyArray<{ readonly when: Expr; readonly result: Expr }>
): ReadonlyArray<string> =>
	whens.map((branch) => `WHEN ${exprText(branch.when)} THEN ${exprText(branch.result)}`)

/** An expression's text, as PostgreSQL reads it. */
export const printExpr = (e: Expr): string => spelledText(exprText(e), new SpelledTypes())

/** A table's CHECK, `CHECK ((<predicate>) IS TRUE)`: a row its predicate leaves false or unknown is refused. */
const printCheck = (predicate: Expr): string => `CHECK ((${exprText(predicate)}) IS TRUE)`

/**
 * A domain's CHECK, `CHECK (VALUE IS NOT DISTINCT FROM NULL OR (<predicate>) IS TRUE)`: NULL is a value of every
 * domain, as of every type, and a column's NOT NULL refuses it, so an expression of the domain's type that reads NULL (a
 * closed read at an absent key, a law column outside its selection) is cast to the domain as NULL, and a present value
 * is admitted only where the predicate is true. The test is of the value itself being NULL, which PostgreSQL parses
 * this spelling as (a NullTest that is no row test) whatever the domain's base: over a composite, a variant's, `VALUE
 * IS NULL` is a row test, true of a present record whose every attribute is NULL, `ROW(NULL, …)`, which would pass the
 * CHECK unread and NOT NULL alike, a variant value of no arm. Over every other base the two spellings are one test, and
 * PostgreSQL deparses this one as `VALUE IS NULL` there (verified on 19.0, 2026-12-09).
 */
const printDomainCheck = (constraint: DomainConstraint): string =>
	`CONSTRAINT ${quoteIdent(constraint.name)} ${domainCheckText(domainPredicate(constraint))}`

/** A domain's CHECK of `predicate` but for its name (printDomainCheck). */
const domainCheckText = (predicate: Expr): string =>
	`CHECK (VALUE IS NOT DISTINCT FROM NULL OR (${exprText(predicate)}) IS TRUE)`

/** A domain's base type and its collation as its CREATE DOMAIN states them after its name. */
const domainBaseText = (domain: Pick<CreateDomain, "base" | "collation">): string =>
	domain.collation === "default"
		? `AS ${printType(domain.base)}`
		: `AS ${printType(domain.base)} COLLATE ${printObjectName(domain.collation)}`

const printTarget = (target: Target): string =>
	target.name.kind === "derived"
		? exprText(target.expr)
		: `${exprText(target.expr)} AS ${quoteIdent(target.name.alias)}`

/** A select list, a SELECT's or a RETURNING's: refused (ResourceBound, selectList) past PostgreSQL's selectMaxEntries. */
const printTargets = (targets: ReadonlyArray<Target>): string => {
	if (targets.length > selectMaxEntries) {
		throw new Refusal(
			resourceBound(statementTextLoc, {
				kind: "selectList",
				limit: selectMaxEntries,
				needed: targets.length
			})
		)
	}
	return targets.map(printTarget).join(", ")
}

const printIdentList = (names: ReadonlyArray<string>): string => names.map(quoteIdent).join(", ")

/** A relation alias's column list: none at all for no column, which PostgreSQL spells by absence, never `()`. */
const aliasList = (columns: ReadonlyArray<string>): string =>
	isNonEmpty(columns) ? `(${printIdentList(columns)})` : ""

/**
 * A query the binder plans as one item under `alias` (sql/bind.ts), printed in FROM fenced by OFFSET 0, its columns
 * named `columns`: a query with a LIMIT or OFFSET is no simple sub-query (prepjointree.c is_simple_subquery), so
 * PostgreSQL plans it apart under its alias, the name the statement's advice targets it by (sql/advice.ts). Pulled up,
 * its own FROM items would stand in its reader's level under names no advice states: a VALUES list's `*VALUES*`, a
 * carrier's function scan (`printSettingRows`), a context source's claims row (`printContextSource`).
 */
const plannedApart = (query: string, alias: string, columns: ReadonlyArray<string>): string =>
	`(${query} OFFSET 0) AS ${quoteIdent(alias)}(${printIdentList(columns)})`

/** Whether a type carries a typmod: numeric(p, s), bit(n), or a named type's, vector(n). */
const hasTypmod = (type: TypeRef): boolean =>
	type.kind === "builtin" ? "length" in type || "precision" in type : type.typmod.length > 0

/** The array type of a column's values: its type, made an array unless it is one. */
const arrayOf = (type: TypeRef): string => (type.array ? printType(type) : `${printType(type)}[]`)

/**
 * One column of a relation input's arrays: the unnest of its array, cast through its refinement's domain array where
 * its check is one (sql/ast.ts ArrayCheck), so PostgreSQL checks every element as it binds the parameter, then the
 * column's element type made an array and collated as the column is, so the output column carries the collation a stored column has (the result of unnest
 * takes its argument's collation, parse_collate.c). unnest keeps no typmod (parse_relation.c: a function's column has
 * its expression's typmod, -1 for a call that is no length coercion), so a column whose type has one, numeric(p, s)
 * or vector(n), is cast back to it, which a recursive CTE seeded from the input needs (parse_cte.c compares typmods,
 * 42804 otherwise).
 */
const printArrayColumn = ({ definition, array, check }: ArrayColumn): string =>
	printUnnested(
		check.kind === "domain"
			? `${placeholder(array.number, arrayOf(check.domain))}::${arrayOf(definition.type)}`
			: placeholder(array.number, arrayOf(definition.type)),
		definition
	)

/**
 * The column a carried array holds (sql/ast.ts CarriedColumn), as a relation input's (printArrayColumn): the array a
 * row in scope carries, an array of the column's base type, which array_agg made of the values a sub-query delivered
 * at that row (lower/shapes/share/keyed.ts KeyedLowering carried).
 */
const printCarriedColumn = ({ definition, array }: CarriedColumn): string =>
	printUnnested(exprText(array), definition)

/** One column of rows as arrays: the elements of `elements`, collated and typed as `definition` states. */
const printUnnested = (elements: string, definition: ColumnDefinition): string => {
	const collated =
		definition.collation === "default"
			? elements
			: `${elements} COLLATE ${printObjectName(definition.collation)}`
	const unnest = `${inCatalog("unnest")}(${collated})`
	const typed = hasTypmod(definition.type) ? `${unnest}::${printType(definition.type)}` : unnest
	return `${typed} AS ${quoteIdent(definition.name)}`
}

/**
 * Rows as arrays (sql/ast.ts ArraysSource), a relation input's or a row's carried ones, in the select-list form, every
 * function qualified:
 *
 *   (SELECT pg_catalog.unnest($1::uuid[]) AS "c1",
 *     pg_catalog.unnest($2::text[] COLLATE pg_catalog.pg_c_utf8) AS "c2",
 *     pg_catalog.unnest($3::numeric(10, 2)[])::numeric(10, 2) AS "c3") AS "r1"
 *
 * Set-returning functions of one select list run in lockstep, one row per index of arrays of one length, and a
 * ProjectSet streams their rows, where the same calls in FROM would each be read into a tuplestore first
 * (nodeFunctionscan.c). The bare multi-argument unnest(a, b) is PostgreSQL's spelling of the FROM form, and only
 * unqualified (parse_clause.c), so it is never printed. Every placeholder of an execution is a constant of its custom
 * plan (postgres.c exec_bind_message), so the planner estimates each unnest as its array's length (selfuncs.c
 * estimate_array_length), the ProjectSet as the longest (pathnode.c create_set_projection_path).
 *
 * An input of no column is one row of no column per fact, `pg_catalog.generate_series(1::bigint, $1::bigint) AS "r1"`
 * of its count, whose column no reader names; its estimate is the count too (int8.c generate_series_int8_support).
 */
const printArrays = (source: ArraysSource, alias: string): string => {
	switch (source.kind) {
		case "count":
			return `${inCatalog("generate_series")}(1${castTo("bigint")}, ${placeholder(source.count.number, printCatalogType("bigint"))}) AS ${quoteIdent(alias)}`
		case "columns":
			return printBoundArrays(source, alias)
		case "input":
			return inputHole(source.stage, printStaged(source.arrays, source.stage, source.scan, alias))
		case "carried":
			return `(SELECT ${source.columns.map(printCarriedColumn).join(", ")}) AS ${quoteIdent(alias)}`
		case "setting":
			return printSettingRows(source.columns, alias)
	}
}

/** A relation input's arrays as its Bind delivers them: each column's unnest and its ordinal's subscripts, in one select list. */
const printBoundArrays = (source: ColumnArrays, alias: string): string => {
	const columns = source.columns.map(printArrayColumn)
	const [first] = source.columns
	const ordinal =
		source.ordinal === undefined
			? []
			: [
					`${inCatalog("generate_subscripts")}(${placeholder(first.array.number, arrayOf(first.definition.type))}, 1) AS ${quoteIdent(source.ordinal)}`
				]
	return `(SELECT ${[...columns, ...ordinal].join(", ")}) AS ${quoteIdent(alias)}`
}

/** The column of a stage that holds its rows' ordinals (sql/ast.ts Stage), from 1 over every row it holds. */
export const stageOrdinal = "o"

/**
 * The column of a stage that holds each row's document's ordinal in its load (load/types.ts DocOrdinal): a call is the
 * load of one document, 0, so a stage is laid out alike whoever fills it, and a load's statements are its call's.
 */
export const stageDocument = "load_document"

/** The column of a stage that holds the input's array at `index`, from 0 (sql/ast.ts Stage). */
export const stageColumn = (index: number): string => `c${index + 1}`

/** A stage column's type as its CREATE TABLE writes it (sql/ast.ts StageType): its builtin, or the extension's vector. */
const printStageType = (type: StageType): string => printType(stageTypeRef(type))

/** A stage column's kind as its CREATE TABLE writes it (sql/ast.ts StageKind): its type, then its collation, if any. */
const printStageKind = (kind: StageKind): string =>
	`${printStageType(kind.type)}${kind.collation === "default" ? "" : ` COLLATE ${printObjectName(kind.collation)}`}`

/**
 * A stage's heading (sql/ast.ts StageCopy `columns`): each column's kind, in order, as its CREATE TABLE writes it, so a
 * stage's name, drawn from it (write/program/stages.ts), never depends on how its columns are named.
 */
export const printStageHeading = (columns: NonEmptyReadonlyArray<StageKind>): string =>
	columns.map(printStageKind).join(", ")

/**
 * A stage's columns as its CREATE TABLE lists them (sql/ast.ts StageCopy): its ordinal `o`, int4, its document's
 * `load_document`, int4, then `c1` to `ck`, each of its kind (printStageKind).
 */
const printStageColumns = (copy: StageCopy): string =>
	[
		`${quoteIdent(stageOrdinal)} ${printCatalogType("integer")}`,
		`${quoteIdent(stageDocument)} ${printCatalogType("integer")}`,
		...copy.columns.map((kind, i) => `${quoteIdent(stageColumn(i))} ${printStageKind(kind)}`)
	].join(", ")

/**
 * A write's relation input's rows as its stage holds them (sql/ast.ts StageCopy), planned apart under the input's
 * alias, each column delivered at its definition's type (StagedRead): the stage's column, its
 * pg_catalog base cast to the element type, or a variant's attributes built back into its row, a refined column's
 * domain checked as its stage's COPY received it. The ordinal is the stage's `o`, int4, from 1. No placeholder: the call
 * copies the input's rows into the stage before the statement runs.
 *
 *   (SELECT "s"."c1", "s"."c2"::schema."bits", "s"."o" FROM pg_temp."grizzle_s_..." AS "s" OFFSET 0)
 *     AS "r1"("c1", "c2", "ord")
 */
const printStaged = (
	source: InputArrays<StagedArray>,
	stage: string,
	stageAlias: string,
	alias: string
): string => {
	const scan = quoteIdent(stageAlias)
	const column = (name: string) => `${scan}.${quoteIdent(name)}`
	const targets = source.columns.map(({ read }) => stagedTarget(read, column))
	const names = source.columns.map(({ definition }) => definition.name)
	const [ordinalTargets, ordinalNames] =
		source.ordinal === undefined ? [[], []] : [[column(stageOrdinal)], [source.ordinal]]
	return plannedApart(
		`SELECT ${[...targets, ...ordinalTargets].join(", ")} FROM ${printObjectName({ schema: "pg_temp", name: stage })} AS ${scan}`,
		alias,
		[...names, ...ordinalNames]
	)
}

/** One array's values as a staged read delivers them (sql/ast.ts StagedRead), each stage column named by `column`. */
const stagedTarget = (read: StagedRead, column: (name: string) => string): string => {
	switch (read.kind) {
		case "column":
			return column(read.column)
		case "cast":
			return `${column(read.column)}::${printType(read.type)}`
		case "row":
			return `ROW(${read.columns.map(column).join(", ")})::${printType(read.type)}`
	}
}

/**
 * A write carrier's rows, or the locks a borrow statement recorded (sql/ast.ts ArraysSource `setting`), every array
 * unnested in lockstep in one function scan, each column typed as its definition states, planned apart under its alias
 * (`plannedApart`):
 *
 *   (SELECT "u"."c1"::uuid, "u"."c2"::numeric(10, 2)
 *     FROM ROWS FROM (pg_catalog.unnest(pg_catalog.current_setting('grizzle.__carrier_1_c1')::text[]),
 *       pg_catalog.unnest(pg_catalog.current_setting('grizzle.__carrier_1_c2')::text[])) AS "u"("c1", "c2")
 *     OFFSET 0) AS "r9"("c1", "c2")
 *
 * A function scan reads its calls' rows into a tuplestore once and reads a rescan from it while no parameter of its
 * calls changes (nodeFunctionscan.c), and a carrier's calls read no row's value, so no plan shape, a nested loop's
 * inner side or a SubPlan per row of another, parses a carrier's text more than once a statement, where a select
 * list's unnest under a ProjectSet is evaluated again at every rescan. Every array is read as text[] (sql/carriers.ts
 * carrierReading, write/borrow/statement.ts borrowedText), whose unnest returns no composite a function scan would
 * expand, and the select over the scan casts each element's text into its column's type, its typmod and a set's bit(n)
 * included, a text column's collation stated inside its call: the scan is never read as the column's own type, since a
 * function scan expands a composite one, a variant's row (ir/physical.ts sessionTypeRef), into its attributes. Pulled
 * up, the select would leave the scan in its reader's level as "u", where the reader's advice names the read by its
 * alias, and would match nothing there (lane R2-JUDGE, a carrier read in a CTE: NO_GATHER(r33@r29) supplied, the plan's
 * scan u@r29).
 */
const printSettingRows = (columns: NonEmptyReadonlyArray<CarriedColumn>, alias: string): string => {
	const scan = quoteIdent("u")
	const calls = columns.map(({ definition, array }) => {
		const elements =
			definition.collation === "default"
				? exprText(array)
				: `${exprText(array)} COLLATE ${printObjectName(definition.collation)}`
		return `${inCatalog("unnest")}(${elements})`
	})
	const targets = columns.map(({ definition }) => {
		const column = `${scan}.${quoteIdent(definition.name)}`
		return definition.type.kind === "builtin" && definition.type.name === "text"
			? column
			: `${column}::${printType(definition.type)}`
	})
	const names = columns.map(({ definition }) => definition.name)
	return plannedApart(
		`SELECT ${targets.join(", ")} FROM ROWS FROM (${calls.join(", ")}) AS ${scan}(${printIdentList(names)})`,
		alias,
		names
	)
}

const printFromItem = (item: FromItem): string => {
	switch (item.kind) {
		case "table":
		case "read":
			return aliasedTable(item.table, item.alias)
		case "view":
			return aliasedTable(item.view, item.alias)
		case "probe":
			return printDriven(
				item.table,
				item.inner,
				item.columns,
				item.alias,
				[...item.by.columns.map((c) => boundColumn(item.inner, c)), ...item.filter],
				probeTail(item.inner, item.by)
			)
		case "cte":
			return item.alias.kind === "own"
				? quoteIdent(item.name)
				: `${quoteIdent(item.name)} AS ${quoteIdent(item.alias.alias)}`
		case "enclosing":
			return `${quoteIdent(item.name)} AS ${quoteIdent(item.alias)}`
		case "transition":
			return `${quoteIdent(item.table)} AS ${quoteIdent(item.alias)}`
		case "derived": {
			const lateral = item.lateral !== false ? "LATERAL " : ""
			return `${lateral}(${printSelectInline(item.query, "placed")}) AS ${quoteIdent(item.alias)}${aliasList(selectColumns(item.query))}`
		}
		case "function": {
			const lateral = item.lateral ? "LATERAL " : ""
			const columns = item.columns
			if (columns.kind === "defined") {
				return `${lateral}${printCall(item.call).text} AS ${quoteIdent(item.alias)}(${columns.definitions.map(definitionText).join(", ")})`
			}
			const numbered = columns.ordinality ? " WITH ORDINALITY" : ""
			return `${lateral}${printCall(item.call).text}${numbered} AS ${quoteIdent(item.alias)}${aliasList(columns.names)}`
		}
		case "arrays":
			return printArrays(item.source, item.alias)
		case "values":
			return plannedApart(printValuesRows(item.rows), item.alias, item.columns)
		case "context":
			return printContextSource(item)
		case "joins":
			return [printFromItem(item.first), ...item.steps.map(printJoinStep)].join(" ")
	}
}

/** One step of a join chain: its join and source, and its condition where it has one. */
const printJoinStep = (step: JoinStep): string => {
	switch (step.kind) {
		case "on":
			return `JOIN ${printFromItem(step.source)} ON ${exprText(stepCondition(step.source, step.on))}`
		case "left":
			return `LEFT JOIN ${printFromItem(step.source)} ON ${exprText(stepCondition(step.source, step.on))}`
		case "cross":
			return `CROSS JOIN ${printFromItem(step.source)}`
	}
}

/** The ON of a join step whose source is `source`: a bound read's conditions, then the step's own. */
const stepCondition = (source: FromSource, on: Expr): Expr =>
	and(appendNonEmpty(readConditions(source), on))

/** `keyword` and the AND of `conjuncts`, on a line of `out`: no line for the empty list, which keeps every row. */
const filterLine = (
	out: Lines,
	keyword: "WHERE" | "HAVING",
	conjuncts: ReadonlyArray<Expr>
): void => {
	if (isNonEmpty(conjuncts)) {
		out.line(`${keyword} ${exprText(and(conjuncts))}`)
	}
}

/** The WHERE of a level over `from`: its bound reads' conditions its WHERE states (sql/ast.ts levelConditions), then
 * its own `where`. */
const levelWhere = (
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>
): ReadonlyArray<Expr> => [...levelConditions(from), ...nestedConjuncts(where)]

/**
 * The WHERE of a core: its level's (`levelWhere`), then the condition of each membership it holds (sql/build.ts
 * amongCondition), in order.
 */
const coreWhere = (core: SelectCore): ReadonlyArray<Expr> => [
	...levelWhere(core.from, core.where),
	...core.among.map(amongCondition)
]

/** A probed key bound to its driving row's value: `"<inner>"."<column>" = <value>`, or its computed key's expression
 * under `inner` (`probedKeyAt`), at its operator. */
const boundColumn = (inner: string, c: ProbeColumn): Expr => ({
	kind: "binary",
	op: "=",
	left: probedKeyAt(inner, c.key),
	right: c.value,
	schema: c.schema
})

/** What follows a probe's WHERE: a key's LIMIT 1, its bound rows' OFFSET 0, a group's ORDER BY over its order columns, a group's last row's
 * ORDER BY them descending and LIMIT 1. */
const probeTail = (inner: string, by: ProbeBy): string => {
	const order = (columns: NonEmptyReadonlyArray<string>, direction: string) =>
		`ORDER BY ${columns.map((c) => `${quoteIdent(inner)}.${quoteIdent(c)}${direction}`).join(", ")}`
	switch (by.kind) {
		case "key":
		case "arbiter":
			return "LIMIT 1"
		case "rows":
			return "OFFSET 0"
		case "group":
			return order(by.order, "")
		case "last":
			return `${order(by.order, " DESC")} LIMIT 1`
	}
}

/**
 * A stored table's rows a driving row reaches (sql/ast.ts FromSource `probe` and `met`): `LATERAL (SELECT
 * "<inner>"."<column>", ... FROM <table> AS "<inner>" WHERE <conditions> <tail>) AS "<alias>"("<column>", ...)`.
 * The conditions, its key's bindings and then its filter, are one conjunction the printer parenthesizes by precedence,
 * so a condition that binds more loosely than AND, a selection's guard `φ OR ψ` among them, narrows the key's rows
 * whole and never reaches a row at another key.
 */
const printDriven = (
	table: ObjectName,
	inner: string,
	columns: NonEmptyReadonlyArray<DrivenColumn>,
	alias: string,
	conditions: ReadonlyArray<Expr>,
	tail: string
): string => {
	const read = columns.map((c) => `${quoteIdent(inner)}.${quoteIdent(c.read)}`).join(", ")
	const where = isNonEmpty(conditions) ? `WHERE ${exprText(and(conditions))} ` : ""
	return `LATERAL (SELECT ${read} FROM ${aliasedTable(table, inner)} ${where}${tail}) AS ${quoteIdent(alias)}(${printIdentList(mapNonEmpty(columns, (c) => c.as))})`
}

const printFrom = (items: ReadonlyArray<FromItem>): string => items.map(printFromItem).join(", ")

const printValuesRows = (rows: ReadonlyArray<ReadonlyArray<Expr>>): string =>
	`VALUES ${rows.map((row) => `(${row.map((e) => exprText(e)).join(", ")})`).join(", ")}`

/**
 * Whether an expression holds a node of `kinds` anywhere in it, its nested queries' among them.
 */
const holds = (e: Expr, kinds: ReadonlySet<Expr["kind"]>): boolean => {
	let found = false
	new Transform({
		...identityHooks,
		expr: (x) => {
			found ||= kinds.has(x.kind)
			return x
		}
	}).expr(e)
	return found
}

/**
 * The expressions that call a function or read a query: a call, an aggregate's or a window's among them, or a subquery,
 * EXISTS, IN or ARRAY of one. Every other expression PostgreSQL computes from its row alone, and leaves uncomputed
 * where nothing reads it.
 */
const computing: ReadonlySet<Expr["kind"]> = new Set(["call", "subquery", "exists", "array"])

/**
 * Whether an expression's place among its core's targets is seen by the statement's reader: it holds a placeholder,
 * which PostgreSQL types where the text reads it, so a statement reads its placeholders in the order it binds them
 * (sql/transform.ts holdsPlaceholder), or a VOLATILE call, each evaluation of which follows the one before, as each
 * random() after a setseed draws the next value (holdsVolatile).
 */
const sequenced = (e: Expr): boolean => holdsPlaceholder(e) || holdsVolatile(e)

/**
 * The core a pass-through projection reads, with the columns it picks, where `core` is one; undefined where it is not.
 * A pass-through projection is a core of no WHERE, GROUP BY, HAVING or DISTINCT ON whose FROM is one derived table
 * that names its columns, every target a column of it, over a query that is one core of no DISTINCT, GROUP BY or HAVING
 * and no WITH, ORDER BY, LIMIT or OFFSET: it renames and picks the inner core's columns, which PostgreSQL pulls up
 * (prepjointree.c pull_up_simple_subquery) at the cost of a range table entry, its targets' translation and their plan
 * memory at every level. It prints as the inner core, its FROM, WHERE and targets, each target the inner target its
 * column names under the outer target's alias, and the outer's DISTINCT. The rows are the same:
 *
 * - every inner target the outer reads twice is a column or a literal, so reading it twice is reading it once;
 * - an inner target the outer leaves out is never computed: where no inner target calls a function or reads a query,
 *   PostgreSQL pulls the inner core up and leaves it uncomputed as well, and one that binds a placeholder stays, so the
 *   statement reads each of its placeholders, which types them; where one does, an aggregate, a window or a
 *   set-returning or volatile call among them, which keep PostgreSQL from pulling the core up, only a column or a
 *   literal is left out, whose computing changes nothing, and every call stays, so an aggregate's one row and a
 *   set-returning call's rows stay as they were;
 * - the outer picks the inner targets whose places are seen (`sequenced`) in the inner's order, so the statement reads
 *   its placeholders and makes its VOLATILE calls in the order it did, each draw where it was drawn.
 */
const passedThrough = (core: SelectCore, named: boolean): SelectCore | undefined => {
	const [source, ...more] = core.from
	if (
		source?.kind !== "derived" ||
		more.length > 0 ||
		core.where.length > 0 ||
		core.among.length > 0 ||
		core.groupBy.length > 0 ||
		core.having.length > 0 ||
		typeof core.distinct === "object"
	) {
		return undefined
	}
	const inner = source.query
	const body = inner.body
	if (
		!clauseFree(inner) ||
		body.kind !== "core" ||
		body.distinct !== false ||
		body.groupBy.length > 0 ||
		body.having.length > 0
	) {
		return undefined
	}
	const columns = selectColumns(inner)
	const picked = core.targets.flatMap((t) => {
		if (t.expr.kind !== "column" || t.expr.table !== source.alias) {
			return []
		}
		const at = columns.indexOf(t.expr.column)
		const read = body.targets[at]
		const kept = read?.expr.kind === "column" && read.expr.column === t.expr.column
		return read === undefined
			? []
			: [
					{
						at,
						expr: read.expr,
						name:
							t.name.kind === "derived" && named && !kept
								? { kind: "as" as const, alias: t.expr.column }
								: t.name
					}
				]
	})
	const anyComputing = body.targets.some((t) => holds(t.expr, computing))
	const admitted = body.targets.every((t, i) => {
		const reads = picked.filter((p) => p.at === i).length
		const plain = t.expr.kind === "column" || t.expr.kind === "literal"
		return reads === 1 || plain || (reads === 0 && !anyComputing && !sequenced(t.expr))
	})
	const ordered = picked.filter((p) => sequenced(p.expr)).map((p) => p.at)
	if (
		picked.length !== core.targets.length ||
		!admitted ||
		ordered.some((at, i) => i > 0 && at <= (ordered[i - 1] ?? at))
	) {
		return undefined
	}
	const targets = picked.map((p): Target => ({ expr: p.expr, name: p.name }))
	const frame = {
		kind: "core",
		from: body.from,
		where: body.where,
		among: body.among,
		groupBy: body.groupBy,
		having: body.having
	} as const
	if (!core.distinct) {
		return { ...frame, distinct: false, rows: core.rows, targets }
	}
	const [first, ...rest] = targets
	return first === undefined ? undefined : { ...frame, distinct: true, targets: [first, ...rest] }
}

/** Whether `core` is a pass-through projection (`passedThrough`), which the print folds into the core it reads. */
export const passesThrough = (core: SelectCore): boolean => passedThrough(core, false) !== undefined

/**
 * `core` with every pass-through projection it begins with folded into the core it reads (`passedThrough`), each target
 * under the name it delivered where its reader reads its rows by name (`named`): a statement's rows, a view's, a CTE's
 * or a derived table's that names no columns, a loop's record; one that names its columns, or a test of rows, reads
 * them by place.
 */
export const foldedCore = (core: SelectCore, named: boolean): SelectCore => {
	const folded = passedThrough(core, named)
	return folded === undefined ? core : foldedCore(folded, named)
}

/**
 * How a core's reader reads its rows: through its query's ORDER BY, which names the core's own FROM, so the core prints
 * as written, by its columns' names or by their places (`ordered`, `placedOrdered`); by its columns' names; or by their
 * places alone. A reader by place reads no output name: a derived table's or a CTE's names its columns in its own list,
 * which the printer derives from the targets' names (sql/ast.ts selectColumns), so its targets print bare.
 */
type CoreReader = "ordered" | "placedOrdered" | "named" | "placed"

/** Whether a core's reader reads its rows by place, its targets' names printed nowhere but a list (`CoreReader`). */
const byPlace = (reader: CoreReader): boolean => reader === "placed" || reader === "placedOrdered"

/**
 * A core's clauses, its leading keyword `keyword`, as its reader reads it (`CoreReader`): a core whose query orders it
 * prints as written, since its ORDER BY reads the core's own FROM by name, which a fold would take away; every other
 * folds (`foldedCore`). A reader by place prints each target bare.
 */
const coreClauses = (
	out: Lines,
	given: SelectCore,
	keyword: "SELECT" | "PERFORM",
	reader: CoreReader
): void => {
	const read =
		reader === "ordered" || reader === "placedOrdered"
			? given
			: foldedCore(given, reader === "named")
	const core = byPlace(reader)
		? mapTargets(read, (t): Target => ({ expr: t.expr, name: { kind: "derived" } }))
		: read
	if (core.groupBy.length === 0) {
		for (const e of [...core.targets.map((t) => t.expr), ...core.having]) {
			forEachAggregateCall(e, refuseBareRowsArray)
		}
	}
	const head =
		core.distinct === false
			? keyword
			: core.distinct === true
				? `${keyword} DISTINCT`
				: `${keyword} DISTINCT ON (${core.distinct.on.map((e) => clauseItem(e).text).join(", ")})`
	out.line(isNonEmpty(core.targets) ? `${head} ${printTargets(core.targets)}` : head)
	if (core.from.length > 0) {
		out.line(`FROM ${printFrom(core.from)}`)
	}
	filterLine(out, "WHERE", coreWhere(core))
	if (core.groupBy.length > 0) {
		out.line(`GROUP BY ${core.groupBy.map((e) => clauseItem(e).text).join(", ")}`)
	}
	filterLine(out, "HAVING", core.having)
}

/**
 * Refuses an array_agg an ungrouped core reaches bare, its answer over no row NULL: every array such a core aggregates is
 * sql/build.ts rowsArray's, its empty answer stated, and a bare one, groupArray's, stands only in a grouped core.
 */
const refuseBareRowsArray = (call: FunctionCall): void => {
	if (call.fn.kind === "arrayAgg") {
		defect(
			"an ungrouped query core aggregates array_agg with no empty answer: build its array by rowsArray"
		)
	}
}

/** The clauses that follow a query body, which a SELECT and a PERFORM both carry, and the body they order. */
type Tail = Pick<OperandSelect, "body" | "orderBy" | "limit" | "offset">

/**
 * The DISTINCT ON items a query's ORDER BY must begin with (analyze.c transformDistinctOnClause): its core's, or its
 * parenthesized body's, whose clauses PostgreSQL merges with those that follow it; a set operation has none.
 */
const distinctOnOf = (body: OperandBody): ReadonlyArray<Expr> => {
	switch (body.kind) {
		case "core":
			return typeof body.distinct === "object" ? body.distinct.on : []
		case "select":
			return distinctOnOf(body.body)
		case "setOp":
			return []
	}
}

/**
 * Whether a query's ORDER BY may carry a float's zero-sign key (sql/ast.ts OrderItem), whose term is no target:
 * not a SELECT DISTINCT's, whose ORDER BY PostgreSQL limits to its targets (parse_clause.c transformDistinctClause,
 * 42P10) and whose rows hold one zero of each value anyway, nor a set operation's, whose ORDER BY names its output
 * columns only (analyze.c transformSetOperationStatement); a parenthesized body's clauses merge with those that follow
 * it, as distinctOnOf reads them.
 */
const ordersZeroSigns = (body: OperandBody): boolean => {
	switch (body.kind) {
		case "core":
			return body.distinct !== true
		case "select":
			return ordersZeroSigns(body.body)
		case "setOp":
			return false
	}
}

/**
 * The FROM list a query's ORDER BY reads its columns in: its core's, a parenthesized body's as its clauses merge with
 * those that follow it (ordersZeroSigns); none over a set operation, whose ORDER BY names its output columns.
 */
const orderedFrom = (body: OperandBody): ReadonlyArray<FromItem> => {
	switch (body.kind) {
		case "core":
			return body.from
		case "select":
			return orderedFrom(body.body)
		case "setOp":
			return []
	}
}

/**
 * A query's ORDER BY items. A constant orders nothing, and PostgreSQL refuses even a typed one over a set operation and
 * under a SELECT DISTINCT whose targets lack it (analyze.c transformSetOperationStatement, parse_clause.c
 * transformDistinctClause), so it is left out; but one a DISTINCT ON names prints typed, as that item does, since
 * ORDER BY must begin with DISTINCT ON's items. A float's zero-sign key orders nothing where the float is no -0 in any
 * row, its canonical form read as itself or as a derived table's column (sql/build.ts noNegativeZeroOver), and is left
 * out too: a set of facts over such floats is a SELECT DISTINCT (ir/compare.ts factSet), whose ORDER BY may hold no
 * such key. Any other zero-sign key where ordersZeroSigns refuses it is a defect of the lowering that put it there; a
 * constant's zero sign orders nothing.
 */
const queryOrder = (tail: Tail): ReadonlyArray<string> => {
	const named = new Set(distinctOnOf(tail.body).map((e) => clauseItem(e).text))
	const from = orderedFrom(tail.body)
	return tail.orderBy.flatMap((item) => {
		if (item.zeroSign !== "none" && noNegativeZeroOver(item.expr, from)) {
			return []
		}
		if (item.zeroSign !== "none" && !ordersZeroSigns(tail.body)) {
			defect("a zero-sign order key over rows no SELECT DISTINCT or set operation made")
		}
		if (!isConstant(item.expr)) {
			return [printOrderItem(item)]
		}
		if (item.zeroSign !== "none") {
			return []
		}
		const text = clauseItem(item.expr).text
		return named.has(text) ? [directed(text, item.direction)] : []
	})
}

const tailClauses = (out: Lines, tail: Tail): void => {
	const order = queryOrder(tail)
	if (order.length > 0) {
		out.line(`ORDER BY ${order.join(", ")}`)
	}
	if (tail.limit.kind === "count") {
		out.line(`LIMIT ${exprText(tail.limit.count)}`)
	}
	if (tail.offset.kind === "count") {
		out.line(`OFFSET ${exprText(tail.offset.count)}`)
	}
}

/**
 * A full query used as a body always prints parenthesized, so its own WITH and tail clauses never run into the
 * enclosing query's. PostgreSQL still merges a parenthesized query's clauses with those that follow it, so the
 * lowerings build a query body with clauses at one of the two levels only, as the kernel's structural audit checks
 * (test/support/oracle/verify/sql.ts).
 */
const nestedSelect = (select: OperandSelect, reader: "named" | "placed"): string =>
	`(${printSelectInline(select, reader)})`

/**
 * A query's body on one line, its core read as `reader` says (`coreClauses`); a set operation's arms by name, since the
 * first arm's names are the operation's, which its ORDER BY reads.
 */
const bodyInline = (body: OperandBody, reader: CoreReader): string => {
	switch (body.kind) {
		case "core":
			return inlineText((row) => coreClauses(row, body, "SELECT", reader))
		case "select":
			return nestedSelect(body, byPlace(reader) ? "placed" : "named")
		case "setOp":
			return body.arms.map((arm) => bodyInline(arm, "named")).join(` ${body.op} `)
	}
}

/** A query's body as block lines, read as bodyInline's. */
const bodyBlock = (out: Lines, body: OperandBody, reader: CoreReader): void => {
	switch (body.kind) {
		case "core":
			return coreClauses(out, body, "SELECT", reader)
		case "select":
			return out.line(nestedSelect(body, byPlace(reader) ? "placed" : "named"))
		case "setOp":
			for (const [i, arm] of body.arms.entries()) {
				if (i > 0) {
					out.line(body.op)
				}
				bodyBlock(out, arm, "named")
			}
	}
}

/** The reader of a query's body core: its ORDER BY where it orders, else `rest`. */
const bodyReader = (select: Pick<OperandSelect, "orderBy">, rest: "named" | "placed"): CoreReader =>
	select.orderBy.length === 0 ? rest : rest === "placed" ? "placedOrdered" : "ordered"

const withInline = (w: WithClause): string => {
	const ctes = w.ctes
		.map((cte) => `${cteHead(cte)} (${cteBodyInline(cte.query, cteReader(cte))})`)
		.join(", ")
	return `WITH ${w.recursive ? "RECURSIVE " : ""}${ctes}`
}

const cteHead = (cte: Cte): string => {
	const materialized = cte.materialized === "planner" ? "" : ` ${cte.materialized}`
	return `${quoteIdent(cte.name)}${aliasList(cteColumns(cte))} AS${materialized}`
}

/** How a CTE's body is read: by place where its head lists its columns, by name where it has none to list. */
const cteReader = (cte: Cte): "named" | "placed" =>
	isNonEmpty(cteColumns(cte)) ? "placed" : "named"

/** A data-modifying body keeps its own WITH, which PostgreSQL accepts inside the CTE's parentheses. */
const cteBodyInline = (query: CteBody, reader: "named" | "placed"): string =>
	query.kind === "select"
		? printSelectInline(query, reader)
		: inlineText((out) => {
				if (query.with.kind === "ctes") {
					out.line(withInline(query.with))
				}
				dmlBlock(out, query)
			})

/**
 * A CTE body as block lines: a query on one line, a data-modifying statement clause by clause,
 * its own WITH first.
 */
const cteBodyBlock = (out: Lines, query: CteBody, reader: "named" | "placed"): void =>
	query.kind === "select"
		? out.line(printSelectInline(query, reader))
		: dmlStatementBlock(out, query)

/** A CTE as its WITH block writes it: `open` and its head on its first line, its body a level deeper, and its closing
 * parenthesis and `close` on its last. */
const cteBlock = (out: Lines, cte: Cte, open: string, close: string): void => {
	out.line(`${open}${cteHead(cte)} (`)
	cteBodyBlock(out.nested(), cte.query, cteReader(cte))
	out.line(`)${close}`)
}

const withBlock = (out: Lines, w: With): void => {
	if (w.kind === "none") {
		return
	}
	for (const [i, cte] of w.ctes.entries()) {
		cteBlock(
			out,
			cte,
			i === 0 ? `WITH ${w.recursive ? "RECURSIVE " : ""}` : "",
			i === w.ctes.length - 1 ? "" : ","
		)
	}
}

/**
 * A single statement's unit as the statement's top-level blocks hold it, cut at its placeholders (CutPrint): `ctes`,
 * its CTEs' text, each as the top-level WITH block holds it, between that block's `WITH ` or `,` and newline before it
 * and its `,` and newline or its last newline after it (withBlock), joined by `,` and a newline; and `arms`, each arm's
 * text as the body block holds it, between the blocks' `UNION ALL` lines (bodyBlock). So the units assemble into the
 * statement's text byte for byte (runtime/write/parted.ts assembled).
 */
export const printCut = (
	ctes: ReadonlyArray<Cte>,
	arms: ReadonlyArray<SelectCore>
): { readonly ctes: CutPrint; readonly arms: ReadonlyArray<CutPrint> } => ({
	ctes: cutAt(ctes.map((cte) => markedText((out) => cteBlock(out, cte, "", ""))).join(",\n")),
	arms: arms.map((core) => cutAt(markedText((out) => coreClauses(out, core, "SELECT", "named"))))
})

/**
 * The access method every CREATE TABLE grizzle prints states, whatever default the database, a role or a session
 * states: heap. A stored relation's deleter (physical/ddl/tid-delete.ts) deletes WHERE CURRENT OF its cursor, which
 * assumes a heap table, and no table grizzle creates is of another method. Every table grizzle creates is
 * unpartitioned: no CREATE TABLE it builds holds a partition clause (sql/ast.ts CreateTable, CreateStoredTable).
 */
const heapAccess = "USING heap"

/** The word CREATE TABLE prints a table's persistence by (sql/ast.ts TablePersistence), none for a logged table. */
const persistenceWords: { readonly [P in TablePersistence]: string } = {
	logged: "",
	unlogged: "UNLOGGED "
}

/**
 * A statement's text cut at its placeholders (CutPrint), in the order it prints them: what a flight function's body
 * spells each placeholder of as a reference to its own input (write/program/flight-function.ts), where a text sent alone
 * spells it `$n::type`.
 */
export const printStatementCut = (statement: Dml): CutPrint =>
	cutAt(markedText((out) => writeCommand(out, printedOnce(statement))))

/** The text `write` writes, its placeholders marked (`placeholder`), refused as sqlText's is. */
const markedText = (write: (out: Lines) => void): string =>
	unwrap(textOf(maxStringLength, sqlUnit, statementTextLoc, write))

/** A query on one line, its rows read by name, or by place where `reader` says so (`CoreReader`). */
const printSelectInline = (select: OperandSelect, reader: "named" | "placed"): string =>
	inlineText((out) => {
		if (select.with.kind === "ctes") {
			out.line(withInline(select.with))
		}
		fenceClause(out, select, "head")
		out.line(bodyInline(select.body, bodyReader(select, reader)))
		tailClauses(out, select)
		fenceClause(out, select, "tail")
	})

const selectBlock = (out: Lines, select: OperandSelect): void => {
	withBlock(out, select.with)
	fenceClause(out, select, "head")
	bodyBlock(out, select.body, bodyReader(select, "named"))
	tailClauses(out, select)
	fenceClause(out, select, "tail")
}

/**
 * Each fence's text (sql/ast.ts Fence), where it stands: `barrier` an OFFSET 0 after the query's tail, `apart` an unread
 * WITH before its body. A fence stands only on a query PostgreSQL would pull up otherwise, so a barrier's query states no
 * OFFSET of its own and an apart's no WITH (sql/pull-up.ts simpleCore); one that does is a defect of its fencing.
 */
const fenceTexts: {
	readonly [F in Fence]: { readonly at: "head" | "tail"; readonly text: string }
} = {
	barrier: { at: "tail", text: "OFFSET 0" },
	apart: { at: "head", text: `WITH ${quoteIdent("__apart")} AS (SELECT)` }
}

/** The query's fence (`fenceTexts`) where it stands at `at`. */
const fenceClause = (out: Lines, select: OperandSelect, at: "head" | "tail"): void => {
	if (select.fence === "none") {
		return
	}
	const fence = fenceTexts[select.fence]
	if (fence.at !== at) {
		return
	}
	if (fenceStated(select, select.fence)) {
		defect(
			`a ${select.fence} fence on a query that states its own ${at === "head" ? "WITH" : "OFFSET"}`
		)
	}
	out.line(fence.text)
}

const printAssignments = (
	set: ReadonlyArray<{ readonly column: string; readonly value: Expr }>
): string => set.map((a) => `${quoteIdent(a.column)} = ${exprText(a.value)}`).join(", ")

const returningLine = (out: Lines, returning: ReadonlyArray<Target>): void => {
	if (returning.length > 0) {
		out.line(`RETURNING ${printTargets(returning)}`)
	}
}

const conflictLines = (out: Lines, conflict: OnConflict): void => {
	if (conflict.kind === "none") {
		return
	}
	const action = conflict.action
	const head =
		conflict.kind === "constraint"
			? `ON CONFLICT ON CONSTRAINT ${quoteIdent(conflict.constraint)}`
			: `ON CONFLICT (${printIdentList(conflict.columns)})`
	switch (action.kind) {
		case "doNothing":
			return out.line(`${head} DO NOTHING`)
		case "doSelect":
			out.line(`${head} DO SELECT`)
			return filterLine(out.nested(), "WHERE", action.where)
		case "doSelectForNoKeyUpdate":
			out.line(`${head} DO SELECT FOR NO KEY UPDATE`)
			return filterLine(out.nested(), "WHERE", action.where)
		case "doUpdate":
			out.line(`${head} DO UPDATE SET ${printAssignments(action.set)}`)
			return filterLine(out.nested(), "WHERE", action.where)
	}
}

const insertBlock = (out: Lines, insert: Insert): void => {
	const target =
		insert.alias.kind === "table"
			? printObjectName(insert.table)
			: aliasedTable(insert.table, insert.alias.name)
	const columns = isNonEmpty(insert.columns) ? ` (${printIdentList(insert.columns)})` : ""
	out.line(`INSERT INTO ${target}${columns}`)
	out.line(
		insert.source.kind === "query"
			? printSelectInline(insert.source.query, "placed")
			: printValuesRows(insert.source.rows)
	)
	conflictLines(out, insert.onConflict)
	returningLine(out, insert.returning)
}

const updateBlock = (out: Lines, update: Update): void => {
	out.line(`UPDATE ${aliasedTable(update.table, update.alias)}`)
	out.line(`SET ${printAssignments(update.set)}`)
	if (update.from.length > 0) {
		out.line(`FROM ${printFrom(update.from)}`)
	}
	filterLine(out, "WHERE", levelWhere(update.from, update.where))
	returningLine(out, update.returning)
}

const deleteBlock = (out: Lines, del: Delete): void => {
	out.line(`DELETE FROM ${aliasedTable(del.table, del.alias)}`)
	if (del.using.length > 0) {
		out.line(`USING ${printFrom(del.using)}`)
	}
	filterLine(out, "WHERE", levelWhere(del.using, del.where))
	returningLine(out, del.returning)
}

const mergeActionText = (action: MergeWhen["action"]): string => {
	switch (action.kind) {
		case "update":
			return `UPDATE SET ${printAssignments(action.set)}`
		case "insert": {
			const columns = printIdentList(action.row.map((a) => a.column))
			const values = action.row.map((a) => exprText(a.value)).join(", ")
			return `INSERT (${columns}) VALUES (${values})`
		}
		case "insertDefault":
			return "INSERT DEFAULT VALUES"
		case "delete":
			return "DELETE"
		case "doNothing":
			return "DO NOTHING"
	}
}

const mergeWhenLine = (when: MergeWhen): string => {
	const condition = isNonEmpty(when.condition) ? ` AND ${exprText(and(when.condition))}` : ""
	return `WHEN ${when.match}${condition} THEN ${mergeActionText(when.action)}`
}

const mergeBlock = (out: Lines, merge: Merge): void => {
	out.line(`MERGE INTO ${aliasedTable(merge.table, merge.alias)}`)
	if (levelWhere([merge.using], []).length > 0) {
		defect(
			"a MERGE's source bound by a seek of its own: the binding pass puts a bound source in a derived table, since an ON condition of the source alone makes its row not matched rather than unread"
		)
	}
	out.line(`USING ${printFromItem(merge.using)} ON ${exprText(merge.on)}`)
	for (const when of merge.whens) {
		out.line(mergeWhenLine(when))
	}
	returningLine(out, merge.returning)
}

/** A DML statement's clauses, without its WITH. */
const dmlBlock = (out: Lines, statement: Insert | Update | Delete | Merge): void => {
	switch (statement.kind) {
		case "insert":
			return insertBlock(out, statement)
		case "update":
			return updateBlock(out, statement)
		case "delete":
			return deleteBlock(out, statement)
		case "merge":
			return mergeBlock(out, statement)
	}
}

const dmlStatementBlock = (out: Lines, statement: Insert | Update | Delete | Merge): void => {
	withBlock(out, statement.with)
	dmlBlock(out, statement)
}

/** Elements one per line under their head, each but the last ending in a comma. */
const listed = (out: Lines, items: ReadonlyArray<string>): void => {
	for (const [i, item] of items.entries()) {
		out.line(i === items.length - 1 ? item : `${item},`)
	}
}

/** A column's generation. STORED is always written: PostgreSQL's default is VIRTUAL, which no key or reference can
 * name. */
const printGeneration = (g: StoredGeneration): string =>
	`GENERATED ALWAYS AS (${printStoredGeneration(g)}) STORED`

/** A STORED generation's expression, as GENERATED ALWAYS AS and SET EXPRESSION AS write it. */
const printStoredGeneration = (g: StoredGeneration): string => {
	switch (g.kind) {
		case "stored":
			return exprText(g.expr)
		case "partial":
			return `CASE WHEN ${exprText(g.when)} THEN ${exprText(g.expr)} END`
	}
}

/** A row type's attributes as its CREATE TYPE states them after its name. */
const rowTypeText = (attributes: NonEmptyReadonlyArray<ColumnDefinition>): string =>
	`AS (${attributes.map(definitionText).join(", ")})`

/** A column's definition, a row type's attribute: its name, its type and its collation, and no constraint. */
const definitionText = (column: ColumnDefinition): string =>
	[
		quoteIdent(column.name),
		printType(column.type),
		...(column.collation === "default" ? [] : [`COLLATE ${printObjectName(column.collation)}`])
	].join(" ")

/** A column's COMPRESSION clause (ColumnCompression), which PostgreSQL reads after its type and before its COLLATE and
 * generation (gram.y columnDef): lz4's, and none for default. */
const compressionClause: { readonly [C in ColumnCompression]: ReadonlyArray<string> } = {
	lz4: ["COMPRESSION lz4"],
	default: []
}

const columnHead = (column: ColumnDef): string => {
	const parts = [
		quoteIdent(column.name),
		printType(column.type),
		...compressionClause[column.compression]
	]
	if (column.collation !== "default") {
		parts.push(`COLLATE ${printObjectName(column.collation)}`)
	}
	if (column.generated.kind !== "plain") {
		parts.push(printGeneration(column.generated))
	}
	return parts.join(" ")
}

/**
 * The text a drafted placeholder prints as: the token a reviewer replaces in a migration file, which the drafted
 * files' checks find (deploy/render/markers.ts).
 */
export const placeholderToken = "__GRIZZLE_PLACEHOLDER__"

/** A column with its nullity: NOT NULL, but a partial projection, which is NULL outside its selection. */
/** A stored table's column as its CREATE TABLE declares it (sql/ast.ts StoredTableColumn): its name, its type and its
 * collation where it states one. */
const storedColumnText = (column: StoredTableColumn): string =>
	column.collation === "default"
		? `${quoteIdent(column.name)} ${printType(column.type)}`
		: `${quoteIdent(column.name)} ${printType(column.type)} COLLATE ${printObjectName(column.collation)}`

const printColumnDef = (column: ColumnDef): string =>
	column.generated.kind === "partial" ? columnHead(column) : `${columnHead(column)} NOT NULL`

/** A storage parameter's value (sql/ast.ts StorageParameter): a fill's percent, a first vacuum's freeze age, 0. */
const storageParameterValue = (p: StorageParameter): string => {
	switch (p.kind) {
		case "fillfactor":
			return String(p.percent)
		case "freezeAtFirstVacuum":
			return "0"
	}
}

/** A change of a table's storage parameters (sql/ast.ts AlterTableAction `storage`): SET each with its value, RESET each
 * by its name. */
const storageChangeText = (
	change: Extract<AlterTableAction, { readonly kind: "storage" }>["change"]
): string => {
	switch (change.kind) {
		case "set":
			return `SET (${change.parameters.map((p) => `${storageKeyName(storageKeyOf(p))} = ${storageParameterValue(p)}`).join(", ")})`
		case "reset":
			return `RESET (${change.keys.map(storageKeyName).join(", ")})`
	}
}

/** An ALTER COLUMN ... TYPE's USING: its conversion, or the placeholder a reviewer replaces. */
const printUsing = (using: Using): string => {
	switch (using.kind) {
		case "expr":
			return exprText(using.expr)
		case "placeholder":
			return placeholderToken
	}
}
const printKeyColumns = (columns: ReadonlyArray<KeyColumn>): string =>
	columns
		.map((c) =>
			c.withoutOverlaps ? `${quoteIdent(c.column)} WITHOUT OVERLAPS` : quoteIdent(c.column)
		)
		.join(", ")

const printForeignKeyColumns = (columns: ReadonlyArray<ForeignKeyColumn>): string =>
	columns
		.map((c) => (c.period ? `PERIOD ${quoteIdent(c.column)}` : quoteIdent(c.column)))
		.join(", ")

const printConstraint = (constraint: TableConstraint): string => {
	const head = `CONSTRAINT ${quoteIdent(constraint.name)}`
	switch (constraint.kind) {
		case "primaryKey":
			return `${head} PRIMARY KEY (${printKeyColumns(constraint.columns)})`
		case "unique":
			return `${head} UNIQUE NULLS DISTINCT (${printKeyColumns(constraint.columns)})`
		case "foreignKey": {
			const deferrable =
				constraint.deferrable === "NOT DEFERRABLE" ? "" : ` DEFERRABLE ${constraint.deferrable}`
			return `${head} FOREIGN KEY (${printForeignKeyColumns(constraint.columns)}) REFERENCES ${printObjectName(constraint.references)} (${printForeignKeyColumns(constraint.referencedColumns)}) MATCH SIMPLE${deferrable}`
		}
		case "check":
			return `${head} ${printCheck(constraint.predicate)}`
		case "exclude":
			return `${head} EXCLUDE USING ${constraint.method} (${constraint.elements.map((e) => `${quoteIdent(e.column)} WITH ${e.operator}`).join(", ")})`
	}
}

/** The SET COMPRESSION subcommand that states a column's compression (ColumnCompression): lz4's, and none for default,
 * which a retyped column takes from PostgreSQL. */
const compressionSet: {
	readonly [C in ColumnCompression]: (column: string) => ReadonlyArray<string>
} = {
	lz4: (column) => [`ALTER COLUMN ${quoteIdent(column)} SET COMPRESSION lz4`],
	default: () => []
}

const printAlterTableAction = (action: AlterTableAction): string => {
	switch (action.kind) {
		case "addColumn":
			return `ADD COLUMN ${printColumnDef(action.column)}`
		case "addColumnPlaceholder":
			return `ADD COLUMN ${columnHead(action.column)} DEFAULT ${placeholderToken} NOT NULL`
		case "addColumnDefault":
			return `ADD COLUMN ${columnHead(action.column)} DEFAULT ${exprText(action.default)} NOT NULL`
		case "addColumnUnchecked":
			return `ADD COLUMN ${columnHead(action.column)}`
		case "setNotNull":
			return `ALTER COLUMN ${quoteIdent(action.column)} SET NOT NULL`
		case "dropColumn":
			return `DROP COLUMN ${quoteIdent(action.column)}`
		case "dropDefault":
			return `ALTER COLUMN ${quoteIdent(action.column)} DROP DEFAULT`
		case "alterColumnType":
			return [
				`ALTER COLUMN ${quoteIdent(action.column)} TYPE ${printType(action.type)}${action.collation === "default" ? "" : ` COLLATE ${printObjectName(action.collation)}`} USING ${printUsing(action.using)}`,
				...compressionSet[action.compression](action.column)
			].join(", ")
		case "setCompression":
			return compressionSet.lz4(action.column).join(", ")
		case "addConstraint":
			return `ADD ${printConstraint(action.constraint)}${action.notValid ? " NOT VALID" : ""}`
		case "addConstraintUsingIndex":
			return `ADD CONSTRAINT ${quoteIdent(action.name)} ${action.constraint} USING INDEX ${quoteIdent(action.index)}`
		case "validateConstraint":
			return `VALIDATE CONSTRAINT ${quoteIdent(action.name)}`
		case "alterConstraintDeferral":
			return `ALTER CONSTRAINT ${quoteIdent(action.name)} ${action.deferrable === "NOT DEFERRABLE" ? "NOT DEFERRABLE" : `DEFERRABLE ${action.deferrable}`}`
		case "dropConstraint":
			return `DROP CONSTRAINT ${quoteIdent(action.name)}`
		case "enableRowSecurity":
			return "ENABLE ROW LEVEL SECURITY"
		case "disableRowSecurity":
			return "DISABLE ROW LEVEL SECURITY"
		case "replicaIdentity":
			return action.identity === "full" ? "REPLICA IDENTITY FULL" : "REPLICA IDENTITY DEFAULT"
		case "storage":
			return storageChangeText(action.change)
		case "setExpression":
			return `ALTER COLUMN ${quoteIdent(action.column)} SET EXPRESSION AS (${printStoredGeneration(action.generation)})`
	}
}

/** A published table: its name, and its column list where it has one. */
const printPublishedTable = (published: PublishedTable): string =>
	published.columns.kind === "whole"
		? printObjectName(published.table)
		: `${printObjectName(published.table)} (${printIdentList(published.columns.columns)})`

const printAlterDomainAction = (action: AlterDomainAction): string => {
	switch (action.kind) {
		case "addConstraint":
			return `ADD ${printDomainCheck(action.constraint)}${action.notValid ? " NOT VALID" : ""}`
		case "validateConstraint":
			return `VALIDATE CONSTRAINT ${quoteIdent(action.name)}`
		case "dropConstraint":
			return `DROP CONSTRAINT ${quoteIdent(action.name)}`
	}
}

/** ASC, the default, prints bare. */
const printIndexKey = (key: IndexKey): string => {
	const parts = [
		key.key.kind === "column" ? quoteIdent(key.key.column) : `(${exprText(key.key.expr)})`
	]
	if (key.collation !== "default") {
		parts.push(`COLLATE ${printObjectName(key.collation)}`)
	}
	if (key.opclass !== "default") {
		parts.push(printObjectName(key.opclass))
	}
	if (key.direction === "DESC") {
		parts.push(key.direction)
	}
	return parts.join(" ")
}

/** A function by its name and argument types. */
export const printFunctionSignature = (fn: FunctionName): string =>
	`${printObjectName(fn)}(${fn.args.map((t) => printType(t)).join(", ")})`

const printGrantee = (grantee: Grantee): string =>
	grantee.kind === "PUBLIC" ? "PUBLIC" : printRole(grantee.name)

/** One PostgreSQL command, as it writes its lines into a sink, unterminated: what one protocol message carries. */
export type Command = (out: Lines) => void

/**
 * The commands a statement is, by who else writes the catalog rows it writes: `own`, a row of the installation's own
 * objects alone, its own command; `databaseWide`, a row another installation in the same database writes too, the
 * database lock's command (sql/catalog.ts databaseLock) and then its own, so two installations migrating into one
 * database write it one at a time. The lock is held to the end of the transaction, and a statement takes it again at no
 * cost. The two are two commands, never one text: a file holds them each terminated (writeStatement), and a driver
 * sends them one message each (printCommands).
 */
type Emitter = (command: Command) => NonEmptyReadonlyArray<Command>

const own: Emitter = (command) => [command]

const databaseWide: Emitter = (command) => [(out) => writeCommand(out, databaseLock), command]

/**
 * Who else writes the catalog rows each statement of the catalog language writes, its one table: a login sign-in
 * (sql/catalog.ts signInBlock) revokes CONNECT and TEMPORARY on the database from PUBLIC and grants each login both
 * on it, and an uninstall's DROP OWNED revokes what its roles hold on the database and its shared schemas, each a row
 * every installation in the database writes (`databaseWide`): its commands are the database lock's and then its own
 * (printCatalogCommands). A database copy's grants (sql/catalog.ts databaseAccessCopied) write the ACL of a database
 * made a statement before, which no other session reaches yet, from another database's session, whose lock would be
 * that database's; a decoder login's replication right is its own role's; every other statement writes rows of its
 * installation, its session or its own database alone (`own`). Only an `own` statement of one command prints as one
 * text (printCatalogStatement); every statement prints as its commands, so a database-wide one is never sent without
 * the lock.
 */
const catalogScopes = {
	catalogSelect: "own",
	setClosedSearchPath: "own",
	replicationRight: "own",
	databaseAccessCopied: "own",
	dropSchemas: "own",
	adoptRoles: "own",
	dropOwned: "databaseWide",
	dropRoles: "own",
	createDatabase: "own",
	preloadAdvice: "own",
	closeDatabase: "own",
	dropDatabase: "own",
	createSignInCarrier: "own",
	copySignIns: "own",
	signIn: "databaseWide",
	createStage: "own",
	copyStage: "own",
	createAdded: "own",
	createCarrier: "own",
	listen: "own",
	vacuum: "own",
	databaseStats: "own",
	reindex: "own"
} as const satisfies { readonly [K in CatalogStatement["kind"]]: "own" | "databaseWide" }

/** A catalog statement that is one command of its own (catalogScopes `own`, not of several: ManyCommands), which
 * emit.ts emitCatalog prints whole. */
export type OwnCatalogStatement = Exclude<
	Extract<
		CatalogStatement,
		{
			readonly kind: {
				readonly [K in keyof typeof catalogScopes]: (typeof catalogScopes)[K] extends "own"
					? K
					: never
			}[keyof typeof catalogScopes]
		}
	>,
	ManyCommands
>

/**
 * The catalog statements of several commands (ownCommands): DROP OWNED, which ends its roles' holders first, and a
 * stage's creation, the ledger's fence, its table and then its grant (sql/catalog.ts StageStatement).
 */
type ManyCommands = Extract<
	CatalogStatement,
	{ readonly kind: "dropOwned" | "createStage" | "createAdded" | "createCarrier" }
>

/** A catalog statement that is one command (writeCatalogStatement): every one but those of several (ManyCommands). */
type OneCommandCatalogStatement = Exclude<CatalogStatement, ManyCommands>

/**
 * A catalog statement's own commands, without the lock: an uninstall's DROP OWNED is two, the end of every session
 * that holds a temporary object of one of its roles and then the drop, which would drop a live session's temporary
 * tables under it; a stage's creation three, the ledger's fence, its table and its grant (sql/catalog.ts
 * StageStatement); every other statement is one.
 */
const ownCommands = (statement: CatalogStatement): NonEmptyReadonlyArray<Command> =>
	statement.kind === "dropOwned"
		? [
				(out) => writeEndHolders(out, mapNonEmpty(statement.roles, quoteString)),
				(out) => out.line(`DROP OWNED BY ${statement.roles.map(quoteIdent).join(", ")}`)
			]
		: statement.kind === "createStage"
			? [
					(out) => writeCommand(out, statement.fence),
					(out) =>
						out.line(
							`CREATE TEMP TABLE IF NOT EXISTS ${stageTable(statement.copy)} (${printStageColumns(statement.copy)}) ${heapAccess} ON COMMIT DELETE ROWS`
						),
					(out) => out.line(`GRANT INSERT, SELECT ON ${stageTable(statement.copy)} TO PUBLIC`)
				]
			: statement.kind === "createAdded"
				? [
						(out) =>
							out.line(
								`CREATE TEMP TABLE IF NOT EXISTS ${addedTable(statement.added)} (${printAddedColumns(statement.added)}) ${heapAccess} ON COMMIT DELETE ROWS`
							),
						(out) => out.line(`GRANT INSERT, SELECT ON ${addedTable(statement.added)} TO PUBLIC`)
					]
				: statement.kind === "createCarrier"
					? [
							(out) =>
								out.line(
									`CREATE TEMP TABLE IF NOT EXISTS ${carrierTable(statement.carrier)} (${printCarrierColumns(statement.carrier)}) ${heapAccess} ON COMMIT DELETE ROWS`
								),
							(out) =>
								out.line(`GRANT INSERT, SELECT ON ${carrierTable(statement.carrier)} TO PUBLIC`)
						]
					: [(out) => writeCatalogStatement(out, statement)]

/** A load's added table, in the session's own temporary schema (sql/ast.ts AddedTable). */
const addedTable = (added: AddedTable): string =>
	printObjectName({ schema: "pg_temp", name: added.name })

/**
 * An added table's columns (sql/ast.ts AddedTable): its document's ordinal, `load_document`, int4, then each key column
 * of its kind, and no key or index (AddedTable).
 */
const printAddedColumns = (added: AddedTable): string =>
	[
		`${quoteIdent(added.document)} ${printCatalogType("integer")} NOT NULL`,
		...added.columns.map((c) => `${quoteIdent(c.name)} ${printStageKind(c.kind)}`)
	].join(", ")

/** A load's carrier table, in the session's own temporary schema (sql/ast.ts CarrierTable). */
const carrierTable = (carrier: CarrierTable): string =>
	printObjectName({ schema: "pg_temp", name: carrier.name })

/** A carrier table's columns (sql/ast.ts CarrierTable): each carrier column of its kind, none for a carrier of none. */
const printCarrierColumns = (carrier: CarrierTable): string =>
	carrier.columns.map((c) => `${quoteIdent(c.name)} ${printStageKind(c.kind)}`).join(", ")

/** A stage's table, in the session's own temporary schema (sql/catalog.ts StageStatement). */
const stageTable = (copy: StageCopy): string =>
	printObjectName({ schema: "pg_temp", name: copy.stage })

/** The columns a stage's COPY fills, its ordinal, its document's and then each column in order (printStageColumns). */
const stageColumnNames = (copy: StageCopy): ReadonlyArray<string> => [
	stageOrdinal,
	stageDocument,
	...copy.columns.map((_, i) => stageColumn(i))
]

/**
 * What a stage's COPY admits each row by (sql/ast.ts StageCheck):
 * `WHERE pg_catalog.num_nulls(...) >= 0` over every check's cast, a call per funcMaxArgs of them joined by AND, a column to its domain or a variant's columns built
 * back into its row, true of every row whose casts succeed, so a value a cast refuses refuses the COPY with the
 * cast's own error; none where it checks nothing.
 */
const stageWhere = (copy: StageCopy): string => {
	const column = (index: number) =>
		quoteIdent(
			stageColumn(
				index < copy.columns.length ? index : defect("a stage check reads a column of its copy")
			)
		)
	const casts = copy.checks.map((check) => {
		switch (check.kind) {
			case "domain":
				return `${column(check.column)}::${printType(check.domain)}`
			case "row":
				return `ROW(${check.columns.map(column).join(", ")})::${printType(check.type)}`
		}
	})
	const terms: Array<string> = []
	for (let at = 0; at < casts.length; at += funcMaxArgs) {
		terms.push(`${inCatalog("num_nulls")}(${casts.slice(at, at + funcMaxArgs).join(", ")}) >= 0`)
	}
	return terms.length === 0 ? "" : ` WHERE ${terms.join(" AND ")}`
}

/**
 * The most arguments one call of a function takes, num_nulls's among them, which a stage's checks are cut into calls
 * of (stageWhere): each call true of every row whose casts succeed, so AND skips none.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit arguments
 * @scope one function call
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/pg_config_manual.h#L53
 * @quote #define FUNC_MAX_ARGS		100
 * @verified 2026-12-12
 */
const funcMaxArgs = 100

/** Each scope's commands of a statement's own (catalogScopes): its own alone, or the database lock's first. */
const scoped: {
	readonly [S in (typeof catalogScopes)[keyof typeof catalogScopes]]: (
		commands: NonEmptyReadonlyArray<Command>
	) => NonEmptyReadonlyArray<Command>
} = {
	own: (commands) => commands,
	databaseWide: (commands) => [(out) => writeCommand(out, databaseLock), ...commands]
}

/**
 * How a GRANT or REVOKE on each kind of object is emitted (Emitter): a schema's ACL is a row of pg_namespace, and an
 * installation grants on the vector extension's schema (physical/ddl/roles.ts), which every installation of the
 * database shares, by the same arm it grants on its own schemas, so a grant on any schema is database-wide. A table's,
 * a domain's and a function's are the installation's own.
 */
const grantEmitter: { readonly [K in GrantObjects["kind"]]: Emitter } = {
	TABLE: own,
	DOMAIN: own,
	TYPE: own,
	FUNCTION: own,
	SCHEMA: databaseWide
}

/**
 * A declared function's hand-over as its three commands: CREATE on its schema granted to the owner, the ALTER FUNCTION
 * that `command` writes, and CREATE revoked, each its own command, on the installation's own schema, so no lock.
 */
const handedOver = (
	statement: HandOverFunction,
	command: Command
): NonEmptyReadonlyArray<Command> => {
	const schema = quoteIdent(statement.name.schema)
	const owner = printRole(statement.owner)
	return [
		(out) => out.line(`GRANT CREATE ON SCHEMA ${schema} TO ${owner}`),
		command,
		(out) => out.line(`REVOKE CREATE ON SCHEMA ${schema} FROM ${owner}`)
	]
}

/** What a GRANT or REVOKE names: its objects. */
const printGrantOn = (on: GrantObjects): string => {
	switch (on.kind) {
		case "SCHEMA":
			return `SCHEMA ${printIdentList(on.names)}`
		case "FUNCTION":
			return `FUNCTION ${on.names.map(printFunctionSignature).join(", ")}`
		case "TABLE":
		case "DOMAIN":
		case "TYPE":
			return `${on.kind} ${on.names.map(printObjectName).join(", ")}`
	}
}

/** A connection limit as CREATE ROLE and ALTER ROLE spell it, and pg_authid.rolconnlimit holds it: unbounded is -1. */
export const connectionLimitValue = (limit: ConnectionLimit): number => {
	switch (limit.kind) {
		case "sessions":
			return limit.count
		case "unbounded":
			return -1
	}
}

/** What CREATE ROLE makes a role, as it spells it after the role's name. */
const printRoleAttributes = (attributes: RoleAttributes): string => {
	switch (attributes.kind) {
		case "login":
			return `LOGIN NOINHERIT CONNECTION LIMIT ${connectionLimitValue(attributes.connections)}`
		case "nologin":
			return "NOLOGIN"
	}
}

const printAlterRoleAction = (action: AlterRoleAction): string => {
	switch (action.kind) {
		case "set":
			return `SET ${printRoleSetting(action.setting)}`
		case "reset":
			return `RESET ${action.parameter}`
		case "connectionLimit":
			return `CONNECTION LIMIT ${connectionLimitValue(action.connections)}`
	}
}

/** `PERFORM` in place of the core's leading SELECT keyword, through the same core clauses, on one line. */
const performLine = (out: Lines, query: SelectCore): void =>
	out.line(`${inlineText((row) => coreClauses(row, query, "PERFORM", "placed"))};`)

/**
 * The query a PL/pgSQL statement hands the planner, as the statement prints it (sql/bind.ts plannedOf): a FOR's and a
 * RETURN QUERY's query; a PERFORM's, the SELECT its keyword replaces (pl_exec.c exec_stmt_perform); a probe's,
 * `SELECT 1 FROM (<query>) AS "found"`; and an expression's, `SELECT <expr>` (exec_eval_expr).
 */
export const printPlannedQuery = (query: PlannedQuery): string =>
	spelledText(plannedQuery(query), new SpelledTypes())

/** A planned query (printPlannedQuery), its placeholders marked. */
type PlannedQuery = Parameters<typeof plannedQuery>[0]

const plannedQuery = (
	query:
		| { readonly kind: "query"; readonly query: OperandSelect }
		| { readonly kind: "perform"; readonly query: SelectCore }
		| { readonly kind: "found"; readonly query: OperandSelect; readonly alias: string }
		| { readonly kind: "expr"; readonly expr: Expr }
): string => {
	switch (query.kind) {
		case "query":
			return printSelectInline(query.query, "named")
		case "perform": {
			const performed = query.query
			return inlineText((row) => coreClauses(row, performed, "SELECT", "placed"))
		}
		case "found":
			return `SELECT 1 FROM ${nestedSelect(query.query, "placed")} AS ${quoteIdent(query.alias)}`
		case "expr":
			return `SELECT ${exprText(query.expr)}`
	}
}

/** A RAISE EXCEPTION and its USING options, on the one line a block's statement takes (proceduralBlock). */
const raiseText = (statement: Extract<PlStatement, { readonly kind: "raise" }>): string => {
	const head = `RAISE EXCEPTION ${quoteString(statement.message)}`
	return statement.using.length === 0
		? `${head};`
		: `${head} USING ${statement.using.map((o) => `${o.option} = ${exprText(o.value)}`).join(", ")};`
}

const plStatement = (out: Lines, statement: PlStatement): void => {
	switch (statement.kind) {
		case "if": {
			for (const [i, branch] of statement.branches.entries()) {
				out.line(`${i === 0 ? "IF" : "ELSIF"} ${exprText(branch.condition)} THEN`)
				plStatements(out.nested(), branch.body)
			}
			if (statement.else.length > 0) {
				out.line("ELSE")
				plStatements(out.nested(), statement.else)
			}
			return out.line("END IF;")
		}
		case "assign":
			return out.line(`${quoteIdent(statement.target)} := ${exprText(statement.value)};`)
		case "deleteEach":
			out.line(
				`FOR ${quoteIdent(deleteEachRow(statement))} IN ${quoteIdent(statement.cursor)} LOOP`
			)
			out
				.nested()
				.line(
					`DELETE FROM ${printObjectName(statement.table)} WHERE CURRENT OF ${quoteIdent(statement.cursor)};`
				)
			return out.line("END LOOP;")
		case "forQuery":
			out.line(
				`FOR ${statement.variables.map(quoteIdent).join(", ")} IN ${printSelectInline(statement.query, "named")} LOOP`
			)
			plStatements(out.nested(), statement.body)
			return out.line("END LOOP;")
		case "forRange":
			out.line(
				`FOR ${quoteIdent(statement.variable)} IN ${exprText(statement.from)} .. ${exprText(statement.to)} LOOP`
			)
			plStatements(out.nested(), statement.body)
			return out.line("END LOOP;")
		case "perform":
			return performLine(out, statement.query)
		case "modify":
			dmlStatementBlock(out, statement.statement)
			return out.line(";")
		case "returnQuery":
			out.line("RETURN QUERY")
			selectBlock(out, statement.query)
			return out.line(";")
		case "createSessionTable": {
			const t = statement.table
			switch (t.kind) {
				case "added":
					return out.line(
						`CREATE TEMP TABLE ${addedTable(t.added)} (${printAddedColumns(t.added)}) ${heapAccess} ON COMMIT DELETE ROWS;`
					)
				case "carrier":
					return out.line(
						`CREATE TEMP TABLE ${carrierTable(t.carrier)} (${printCarrierColumns(t.carrier)}) ${heapAccess} ON COMMIT DELETE ROWS;`
					)
				case "stage":
					out.line(
						`CREATE TEMP TABLE ${stageTable(t.copy)} (${printStageColumns(t.copy)}) ${heapAccess} ON COMMIT DELETE ROWS;`
					)
					return out.line(
						`GRANT INSERT ON ${stageTable(t.copy)} TO ${statement.inserters.map(printRole).join(", ")};`
					)
			}
		}
		case "setConstraints":
			return out.line(
				`SET CONSTRAINTS ${statement.constraints === "all" ? "ALL" : statement.constraints.map(printObjectName).join(", ")} ${statement.timing === "deferred" ? "DEFERRED" : "IMMEDIATE"};`
			)
		case "into":
			if (statement.statement.kind === "select") {
				selectBlock(out, statement.statement)
			} else {
				dmlStatementBlock(out, statement.statement)
			}
			return out.line(`INTO ${statement.into.map(quoteIdent).join(", ")};`)
		case "whenFound":
			out.line(
				`PERFORM 1 FROM ${nestedSelect(statement.query, "placed")} AS ${quoteIdent(statement.alias)};`
			)
			out.line("IF FOUND THEN")
			plStatements(out.nested(), statement.body)
			return out.line("END IF;")
		case "wholeReads":
			return plStatements(out, statement.body)
		case "guarded":
			out.line("BEGIN")
			levelStatements(out.nested(), statement.body)
			out.line(`EXCEPTION WHEN SQLSTATE ${quoteString(statement.sqlstate)} THEN`)
			levelStatements(out.nested(), statement.handler)
			return out.line("END;")
		case "case": {
			out.line(`CASE ${exprText(statement.operand)}`)
			const arms = out.nested()
			for (const branch of statement.whens) {
				arms.line(`WHEN ${branch.values.map((v) => exprText(v)).join(", ")} THEN`)
				plStatements(arms.nested(), branch.body)
			}
			return out.line("END CASE;")
		}
		case "raise":
			return out.line(raiseText(statement))
		case "return":
			return out.line(`RETURN ${exprText(statement.value)};`)
	}
}

/** The statements of a block's level (sql/ast.ts PlStatement `guarded`), whose deleteEach cursors the block declares. */
const levelStatements = (out: Lines, statements: ReadonlyArray<PlStatement>): void => {
	for (const statement of statements) {
		plStatement(out, statement)
	}
}

/** The deleteEach statements of a block's level: its top level and each `guarded` there, body and handler. */
const levelCursors = (
	statements: ReadonlyArray<PlStatement>
): ReadonlyArray<Extract<PlStatement, { readonly kind: "deleteEach" }>> =>
	statements.flatMap((s) =>
		s.kind === "deleteEach"
			? [s]
			: s.kind === "guarded"
				? [...levelCursors(s.body), ...levelCursors(s.handler)]
				: []
	)

/** The statements of a nested body, none a deleteEach, whose cursor only a block's level declares. */
const plStatements = (out: Lines, statements: ReadonlyArray<PlStatement>): void => {
	for (const statement of statements) {
		if (levelCursors([statement]).length > 0) {
			defect("a deleteEach nested in a PL/pgSQL statement's body, where its block declares no cursor of it")
		}
		plStatement(out, statement)
	}
}

/**
 * A PL/pgSQL block, a function's body or a DO statement's: its declarations, each on a line, and each statement of its
 * body on one line, whatever it holds, so the block compiles in time linear in its length. PL/pgSQL resolves a
 * statement's location to its line number as it reduces the statement, an IF, an ELSIF, a CASE WHEN or a loop only after
 * the statements of its body, and plpgsql_location_to_lineno rescans the source from its first byte whenever a location
 * lies before the start of the line it last resolved (PostgreSQL 19.0, src/pl/plpgsql/src/pl_scanner.c, "be correct,
 * but not fast, if input location goes backwards"), as it does at every compound statement whose body begins a later
 * line: a block of N such statements compiled in O(N x length), at CREATE FUNCTION and at the first call in every
 * backend, 17 s for one CASE of 40,000 arms. A statement on one line holds every location its reduction resolves, so no
 * location goes back but the block's own BEGIN, resolved last, whose rescan reads the declarations alone. A string
 * constant whose value holds a line feed is spelled as its escape string (sql/escape.ts lineFeedsEscaped), so the line
 * ends at the statement's end, never inside the constant.
 */
const proceduralBlock = <S>(
	out: Lines,
	declare: ReadonlyArray<PlDeclaration>,
	body: ReadonlyArray<S>,
	statement: (out: Lines, s: S) => void,
	cursors: ReadonlyArray<string>
): void => {
	if (declare.length > 0) {
		out.line("DECLARE")
	}
	const declarations = out.nested()
	for (const d of declare) {
		declarations.line(`${quoteIdent(d.name)} ${printType(d.type)};`)
	}
	for (const c of cursors) {
		declarations.line(c)
	}
	out.line("BEGIN")
	const statements = out.nested()
	for (const s of body) {
		statements.line(lineFeedsEscaped(inlineText((row) => statement(row, s))))
	}
	out.line("END")
}

/** The record a deleteEach's loop reads each row of its cursor into (sql/ast.ts PlStatement `deleteEach`). */
const deleteEachRow = (statement: Extract<PlStatement, { readonly kind: "deleteEach" }>): string =>
	`${statement.cursor}_row`

/**
 * A PL/pgSQL block: its declarations, each deleteEach of its level's cursor and row among them (sql/ast.ts
 * PlStatement `deleteEach`), then its statements. A name declared twice is an internal error.
 */
const plBlock = (out: Lines, block: PlBlock): void => {
	const cursors = levelCursors(block.body)
	const names = [
		...block.declare.map((d) => d.name),
		...cursors.flatMap((c) => [c.cursor, deleteEachRow(c)])
	]
	if (new Set(names).size !== names.length) {
		defect(`a PL/pgSQL block declaring a name twice: ${names.join(", ")}`)
	}
	if (cursors.length > 0 && block.declare.length === 0) {
		out.line("DECLARE")
	}
	proceduralBlock(
		out,
		block.declare,
		block.body,
		plStatement,
		cursors.flatMap((c) => [
			`${quoteIdent(c.cursor)} CURSOR FOR ${printSelectInline(c.query, "named")} FOR UPDATE OF ${quoteIdent(c.lockOf)};`,
			`${quoteIdent(deleteEachRow(c))} record;`
		])
	)
}

/**
 * The dollar-quote tag for a body's lines: `$$` unless a line holds it, then `$gz$`, `$gz1$`, …. No tag holds a
 * newline, so an occurrence in the joined body lies inside one line.
 */
const dollarQuoteTag = (body: ReadonlyArray<string>): string =>
	firstFreeTag((tag) => !body.some((line) => line.includes(tag)))

/** The first dollar-quote tag `free` admits, in the one order every body is tried in: `$$`, `$gz$`, `$gz1$`, …. */
const firstFreeTag = (free: (tag: string) => boolean): string => {
	if (free("$$")) {
		return "$$"
	}
	if (free("$gz$")) {
		return "$gz$"
	}
	for (let n = 1; ; n++) {
		const tag = `$gz${n}$`
		if (free(tag)) {
			return tag
		}
	}
}

/** A PL/pgSQL block's lines as its dollar-quoted body holds them, from its DECLARE or BEGIN to its END. */
const blockLines = (block: PlBlock): ReadonlyArray<string> => {
	const body: Array<string> = []
	plBlock(new BlockLines(body, sqlUnit, ""), block)
	return body
}

/** Each printed PL/pgSQL function's source lines (sourceLines), by its printed form. */
const sourceLinesOf = new WeakMap<PlFunction, ReadonlyArray<string>>()

/**
 * A PL/pgSQL function's body as its CREATE FUNCTION holds it, line by line: the lines of its printed form's body
 * (sql/print-once.ts printedFunction), made once per function. Its CREATE FUNCTION writes them between its dollar quotes
 * (createFunctionBlock) and its record digests them (functionSource): one print, so no record digests a text its file
 * does not hold.
 */
const sourceLines = (fn: PlFunction): ReadonlyArray<string> => {
	const form = printedFunction(fn)
	const known = sourceLinesOf.get(form)
	if (known !== undefined) {
		return known
	}
	const lines = blockLines(form.body).map((line) => routineText(line, new SpelledTypes()))
	sourceLinesOf.set(form, lines)
	return lines
}

/**
 * The source PostgreSQL stores of a PL/pgSQL function this printer writes, its pg_proc.prosrc: the value of the
 * dollar-quoted string between `AS <tag>` and `<tag>`, each on a line of its own (quotedLines), so a line feed begins
 * and ends it around its body's lines, the very lines its CREATE FUNCTION writes (sourceLines). A drafted file that
 * spells the body as an escape string (deploy/render/filed.ts) spells this value too.
 */
export const functionSource = (fn: PlFunction): string => `\n${sourceLines(fn).join("\n")}\n`

/** `<opener> <tag>`, the block's lines, and the tag: a function's `AS` body or a DO statement. */
const dollarQuoted = (out: Lines, opener: "AS" | "DO", block: PlBlock): void =>
	quotedLines(out, opener, blockLines(block))

/** `<opener> <tag>`, `body`'s lines, and the tag, a dollar-quote tag no line holds (dollarQuoteTag): a function's `AS`
 * body, a stub constant's (sql/ast.ts StubConstant) among them, or a DO statement. */
const quotedLines = (out: Lines, opener: "AS" | "DO", body: ReadonlyArray<string>): void => {
	for (const line of quoted(opener, body)) {
		out.line(line)
	}
}

/** The lines quotedLines writes: `<opener> <tag>`, `body`'s lines, and the tag. */
const quoted = (
	opener: "AS" | "DO",
	body: ReadonlyArray<string>
): NonEmptyReadonlyArray<string> => {
	const tag = dollarQuoteTag(body)
	return [`${opener} ${tag}`, ...body, tag]
}

/** What a stub constant returns (sql/ast.ts StubConstant): NULL of its result type. */
const stubValue = (returns: TypeRef): string => `NULL::${printType(returns)}`

/**
 * A constant's CREATE FUNCTION (sql/ast.ts CreateConstant): its head, its language's clauses and its body. A function of
 * its own, as the stub's is, so each language arm returns from it and no value of its language another arm's statement
 * falls into.
 */
const writeConstant = (
	out: Lines,
	statement: CreateConstant,
	head: "CREATE FUNCTION" | "CREATE OR REPLACE FUNCTION"
): void => {
	const [signature, ...rest] = constantLines(statement)
	out.line(`${head} ${printObjectName(statement.name)}${signature}`)
	for (const line of rest) {
		out.line(line)
	}
}

/**
 * A constant's CREATE FUNCTION after its name, line by line: its signature, its language's clauses and its body, the
 * lines writeConstant writes after `CREATE FUNCTION <name>` and the text printDefinition names the constant by.
 */
const constantLines = (definition: ConstantDefinition): NonEmptyReadonlyArray<string> => {
	const signature = constantSignature(definition.params, definition.returns)
	switch (definition.language) {
		case "sql":
			return [
				signature,
				sqlConstantClauses("strict" in definition && definition.strict),
				`RETURN ${exprText(definition.body)}`
			]
		case "plpgsql":
			return [signature, plannedConstantClauses, ...quoted("AS", constantBlockLines(definition))]
	}
}

/** A PL/pgSQL constant's body, line by line: one block of one RETURN of its value. */
const constantBlockLines = (definition: Pick<PlConstant, "body">): ReadonlyArray<string> =>
	blockLines({ declare: [], body: [{ kind: "return", value: definition.body }] })

/**
 * The source PostgreSQL stores of a PL/pgSQL constant this printer writes, its pg_proc.prosrc: as a PL/pgSQL function's
 * (functionSource), a line feed, its body's lines as its CREATE FUNCTION writes them between its dollar quotes
 * (constantLines), each placeholder spelled, and a line feed.
 */
export const constantSource = (c: PlConstant): string =>
	`\n${constantBlockLines(c)
		.map((line) => spelledText(line, new SpelledTypes()))
		.join("\n")}\n`

/**
 * The definition of an object grizzle names by it (sql/ast.ts NamedDefinition), as its CREATE prints it after every name the
 * statement creates, the text PostgreSQL receives but for those names: a constant's lines after `CREATE FUNCTION <name>`
 * (constantLines), a row type's after `CREATE TYPE <name>`, and a domain's base, collation and CHECK, each CHECK as its
 * CREATE DOMAIN states it after `CONSTRAINT <name>`. Its lines are joined by line feeds, each placeholder spelled.
 */
export const printDefinition = (definition: NamedDefinition): string => {
	switch (definition.kind) {
		case "constant":
			return constantLines(definition.constant)
				.map((line) => spelledText(line, new SpelledTypes()))
				.join("\n")
		case "domain": {
			const { domain } = definition
			const base = domainBaseText(domain)
			return spelledText(
				domain.check === undefined ? base : `${base} ${domainCheckText(domain.check)}`,
				new SpelledTypes()
			)
		}
		case "rowType":
			return spelledText(rowTypeText(definition.attributes), new SpelledTypes())
	}
}

/** A stub constant's CREATE FUNCTION (sql/ast.ts StubConstant): its head, a PL/pgSQL constant's clauses and its NULL. */
const writeStubConstant = (out: Lines, statement: StubConstant): void => {
	out.line(constantHead("CREATE FUNCTION", statement.name, statement.params, statement.returns))
	out.line(plannedConstantClauses)
	quotedLines(out, "AS", ["BEGIN", `  RETURN ${stubValue(statement.returns)};`, "END"])
}

/** What a function returns, as its RETURNS clause spells it: a catalog type, or a set of one type's values. */
const printReturns = (returns: CreateFunction["returns"]): string =>
	typeof returns === "string"
		? printCatalogType(returns)
		: "table" in returns
			? `TABLE(${returns.table.map((c) => `${quoteIdent(c.name)} ${printType(c.type)}`).join(", ")})`
			: `SETOF ${printType(returns.setOf)}`

/** A function's estimate of its rows as its clause, after its volatility: ROWS where it declares one, else none. */
const rowsClause = (
	returns: CreateFunction["returns"] | CreateDeclaredFunction["returns"]
): string => {
	if (typeof returns === "string" || !("setOf" in returns)) {
		return ""
	}
	switch (returns.rows.kind) {
		case "planner":
			return ""
		case "declared":
			return ` ROWS ${returns.rows.rows}`
	}
}

/** A function's parallel safety as its clause, after its volatility: none for UNSAFE, PostgreSQL's own default. */
const parallelClause = (parallel: CreateFunction["parallel"]): string => {
	switch (parallel) {
		case "SAFE":
			return " PARALLEL SAFE"
		case "RESTRICTED":
			return " PARALLEL RESTRICTED"
		case "UNSAFE":
			return ""
	}
}

/**
 * A routine's advice as its SET clause, after its search_path's (sql/ast.ts CreateFunction `advice`, the text of a
 * routine's Advice, or the empty advice of a declared function), and none for a routine installed under no advice
 * (core/advice.ts Unadvised, an installation whose PlanAdvice is `absent`): PostgreSQL sets it on every call and restores the
 * caller's on return, so each plan and replan of the routine's statements, PL/pgSQL's cached ones included, is made under
 * its own advice and never its caller's, the empty advice included. It reads the advice's text alone, so the printer,
 * which the authoring entry loads (test/unit/entry/dsl.test.ts), loads none of the planner's modules (sql/advice.ts and
 * the plan it prints, sql/plan.ts).
 */
const adviceClause = (advice: RoutineAdvice): string =>
	typeof advice === "string" ? ` SET ${adviceSettingName} = ${quoteString(advice)}` : ""

/**
 * The SET clauses a PL/pgSQL function's FunctionSettings add after its search_path's: none for `closedPath`; each of
 * deltaTextSettings for `deltaText`, each name quoted as PostgreSQL folds none, each value a string.
 */
const settingsClause = (settings: FunctionSettings): string => {
	switch (settings) {
		case "closedPath":
			return ""
		case "deltaText":
			return deltaTextSettings
				.map((s) => ` SET ${quoteIdent(s.parameter)} = ${quoteString(s.value)}`)
				.join("")
	}
}

const createFunctionBlock = (out: Lines, fn: CreateFunction): void => {
	out.line(
		`CREATE OR REPLACE FUNCTION ${printObjectName(fn.name)}(${fn.params.map((p) => `${quoteIdent(p.name)} ${printType(p.type)}`).join(", ")}) RETURNS ${printReturns(fn.returns)}`
	)
	if (fn.security === "INVOKER") {
		out.line(
			`LANGUAGE ${fn.language} ${fn.volatility}${parallelClause(fn.parallel)} SECURITY INVOKER`
		)
		return out.line(`RETURN ${exprText(fn.body)}`)
	}
	out.line(
		`LANGUAGE ${fn.language} ${fn.volatility}${parallelClause(fn.parallel)}${rowsClause(fn.returns)} SECURITY ${fn.security} SET search_path = ${printedSearchPath}${fn.language === "plpgsql" ? settingsClause(fn.runsUnder) : ""}${adviceClause(fn.advice)}`
	)
	switch (fn.language) {
		case "plpgsql":
			return quotedLines(out, "AS", sourceLines(fn))
		case "sql":
			return out.line(`RETURN ${exprText(fn.body)}`)
	}
}

/**
 * The dollar-quote tag for a declared function's body: `$$` unless the body holds it, then `$gz$`, `$gz1$`, …, the first
 * whose one occurrence in the body followed by it is its own, so no `$` the body ends in joins the tag and PostgreSQL's
 * scanner ends the body exactly where it ends.
 */
const declaredBodyTag = (body: string): string =>
	firstFreeTag((tag) => `${body}${tag}`.indexOf(tag) === body.length)

/**
 * A declared function's search_path, as its SET clause spells it: pg_catalog, its own schema, then the schema of each
 * type its body names alone that its own is not (sql/ast.ts CreateDeclaredFunction `namedAlone`), each once, in the
 * order the body first names it, then pg_temp.
 */
export const declaredSearchPath = (
	fn: Pick<CreateDeclaredFunction, "name" | "namedAlone">
): ReadonlyArray<string> => {
	const path = [fn.name.schema]
	for (const t of fn.namedAlone) {
		if (t.kind === "named" && !path.includes(t.schema)) {
			path.push(t.schema)
		}
	}
	return [closedSearchPath[0], ...path, closedSearchPath[1]]
}

/**
 * A declared function's CREATE OR REPLACE FUNCTION (sql/ast.ts CreateDeclaredFunction): its head and clauses on two lines,
 * then `AS`, its tag, the body exactly as declared and the tag again, so the value between the tags, which PostgreSQL
 * stores as its pg_proc.prosrc, is the body itself, byte for byte.
 */

const createDeclaredFunction = (out: Lines, fn: CreateDeclaredFunction): void => {
	out.line(
		`CREATE OR REPLACE FUNCTION ${printObjectName(fn.name)}(${fn.params.map((p) => `${quoteIdent(p.name)} ${printType(p.type)}`).join(", ")}) RETURNS ${"setOf" in fn.returns ? `SETOF ${printType(fn.returns.setOf)}` : printType(fn.returns)}`
	)
	out.line(
		`LANGUAGE ${fn.language} ${fn.volatility}${fn.nullInput === "CALLED ON NULL INPUT" ? "" : ` ${fn.nullInput}`}${rowsClause(fn.returns)} SECURITY DEFINER SET search_path = ${declaredSearchPath(fn).map(quoteIdent).join(", ")}${adviceClause(fn.advice)}`
	)
	const tag = declaredBodyTag(fn.body)
	out.line(`AS ${tag}${fn.body}${tag}`)
}

/** A constant's head, CREATE FUNCTION <name>(<params>) RETURNS <type>. */
const constantHead = (
	head: "CREATE FUNCTION" | "CREATE OR REPLACE FUNCTION",
	name: ObjectName,
	params: ReadonlyArray<FunctionParam>,
	returns: TypeRef
): string => `${head} ${printObjectName(name)}${constantSignature(params, returns)}`

/** A function's parameters and result as its CREATE FUNCTION states them after its name. */
const constantSignature = (params: ReadonlyArray<FunctionParam>, returns: TypeRef): string =>
	`(${params.map((p) => `${quoteIdent(p.name)} ${printType(p.type)}`).join(", ")}) RETURNS ${printType(returns)}`

/**
 * What every SQL constant is: a function PostgreSQL evaluates once and may run in parallel, STRICT where it is
 * (sql/ast.ts LibraryConstant).
 */
const sqlConstantClauses = (strict: boolean): string =>
	`LANGUAGE sql IMMUTABLE ${strict ? "STRICT " : ""}PARALLEL SAFE`

/** A constant's clauses that states no NULL behaviour of its own, a literal pack's among them. */
const constantClauses = sqlConstantClauses(false)

/** A PL/pgSQL constant's clauses (sql/ast.ts ConstantLanguage): planned once per backend, under the closed path. */
const plannedConstantClauses = `LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SET search_path = ${printedSearchPath}`

/** What every literal pack's comment begins with (writePack), which `grizzle check` finds it by. */
const literalPackLead = "-- closed "

/** The line a literal pack's comment begins with, by its layout (writePack). */
const literalPackComment = {
	cells: `${literalPackLead}cells: `,
	payloads: `${literalPackLead}payloads: `
} as const

/** What separates a literal pack's function from its body: the head every constant has after its name. */
const literalPackBody = `() RETURNS ${printType(types.codes)} ${constantClauses} RETURN `

/** The cast that ends a literal pack's body. */
const literalPackEnd = `'::${printType(types.codes)}`

/** A literal pack's comment past its lead, by its layout: what it holds and over what. */
const layoutText = (layout: PackLayout, rows: number | bigint): string =>
	layout.kind === "cells"
		? `${rows} rows in ${layout.cells} cells`
		: `${rows} rows of ${layout.points} payload codes`

/**
 * One array of a closed relation's constant (sql/ast.ts PackConstant), one statement whose body is the array itself as
 * one literal:
 *
 *   -- closed cells: <rows> rows in <cells> cells, content <digest>
 *   -- closed payloads: <rows> rows of <points> payload codes, content <digest>
 *   CREATE FUNCTION <function>() RETURNS bigint[] LANGUAGE sql IMMUTABLE PARALLEL SAFE RETURN '{…}'::bigint[]
 *
 * the statement on one line. The comment states what `grizzle check` holds the literal to (readLiteralPack): its rows,
 * its layout, and its content's digest, which the function's name digests in turn. The literal holds digits, a minus
 * sign, commas and braces alone (ir/cells.ts cellsLiteralOf, payloadsLiteralOf), so it is quoted as it stands.
 */
const writePack = (out: Lines, pack: PackConstant): void => {
	out.line(
		`${literalPackComment[pack.layout.kind]}${layoutText(pack.layout, pack.rows)}, content ${pack.digest}`
	)
	out.line(
		`CREATE FUNCTION ${printObjectName(pack.function)}${literalPackBody}'${pack.text}${literalPackEnd}`
	)
}

/** A literal pack as its printed statement states it (readLiteralPack): its function's printed name and its literal. */
export interface LiteralPackText {
	readonly function: string
	readonly rows: bigint
	/** The layout the comment states, a payloads' of one payload code at least: a comment stating none is no pack's. */
	readonly layout: PackLayout
	readonly digest: string
	readonly text: string
}

/** A text of decimal digits as the whole number it spells, none for any other text. */
const wholeNumber = (text: string): bigint | undefined =>
	text !== "" && isAsciiDigits(text, 0, text.length) ? BigInt(text) : undefined

/** A text of decimal digits as the whole number it spells where it is at least 1, none for any other text. */
const positiveNumber = (text: string): bigint | undefined => {
	const n = wholeNumber(text)
	return n === undefined || n === 0n ? undefined : n
}

/** The text between `before` at the start of `text` and the first `after` past it, and what follows, or none. */
const between = (
	text: string,
	before: string,
	after: string
): { readonly inner: string; readonly rest: string } | undefined => {
	if (!text.startsWith(before)) {
		return undefined
	}
	const end = text.indexOf(after, before.length)
	return end < 0
		? undefined
		: { inner: text.slice(before.length, end), rest: text.slice(end + after.length) }
}

/** A literal pack's body, its one quoted array literal to the end of the statement; none for any other text. */
const packedLiteral = (body: string): string | undefined => {
	const literal = between(body, "'", literalPackEnd)
	return literal?.rest === "" ? literal.inner : undefined
}

/** A literal pack's comment past its layout's lead, read as its rows and layout: none for any other text. */
const readLayout = (
	kind: PackLayout["kind"],
	text: string
): { readonly rows: bigint; readonly layout: PackLayout; readonly rest: string } | undefined => {
	const rows = between(text, "", kind === "cells" ? " rows in " : " rows of ")
	const size =
		rows === undefined
			? undefined
			: between(rows.rest, "", kind === "cells" ? " cells, content " : " payload codes, content ")
	const count = rows === undefined ? undefined : wholeNumber(rows.inner)
	if (size === undefined || count === undefined) {
		return undefined
	}
	const measure = kind === "cells" ? wholeNumber(size.inner) : positiveNumber(size.inner)
	return measure === undefined
		? undefined
		: {
				rows: count,
				layout: kind === "cells" ? { kind, cells: measure } : { kind, points: measure },
				rest: size.rest
			}
}

/**
 * A statement of a migration file read as a literal pack, writePack's printed form, its leading comment
 * included and its terminator not; none for any statement that does not begin with a literal pack's comment. A
 * statement that begins with one but departs from the form anywhere is none too, so a pack whose text was edited out of
 * its form is no pack a reader trusts, which `grizzle check` refuses as it refuses a changed one (cli/check.ts).
 */
export const readLiteralPack = (statement: string): LiteralPackText | undefined => {
	const trimmed = statement.trimStart()
	const kind: PackLayout["kind"] | undefined = trimmed.startsWith(literalPackComment.cells)
		? "cells"
		: trimmed.startsWith(literalPackComment.payloads)
			? "payloads"
			: undefined
	const comment = kind === undefined ? undefined : between(trimmed, literalPackComment[kind], "\n")
	const read =
		kind === undefined || comment === undefined ? undefined : readLayout(kind, comment.inner)
	const head =
		comment === undefined
			? undefined
			: between(comment.rest.trim(), "CREATE FUNCTION ", literalPackBody)
	const text = head === undefined ? undefined : packedLiteral(head.rest)
	return read === undefined || head === undefined || text === undefined
		? undefined
		: { function: head.inner, rows: read.rows, layout: read.layout, digest: read.rest, text }
}

/** Whether a statement of a migration file begins as a literal pack does: what `grizzle check` holds to the form. */
export const looksLikeLiteralPack = (statement: string): boolean =>
	statement.trimStart().startsWith(literalPackLead)

/** What a COMMENT names, as it prints after COMMENT ON, and as `grizzle names` lists it. */
export const printCommentTarget = (on: CommentTarget): string => {
	switch (on.kind) {
		case "SCHEMA":
			return `SCHEMA ${quoteIdent(on.name)}`
		case "ROLE":
			return `ROLE ${printRole(on.name)}`
		case "TABLE":
		case "VIEW":
		case "DOMAIN":
		case "TYPE":
		case "INDEX":
			return `${on.kind} ${printObjectName(on.name)}`
		case "COLUMN":
			return `COLUMN ${printObjectName(on.relation)}.${quoteIdent(on.column)}`
		case "CONSTRAINT":
		case "TRIGGER":
		case "POLICY":
			return `${on.kind} ${quoteIdent(on.name)} ON ${printObjectName(on.on)}`
		case "DOMAIN CONSTRAINT":
			return `CONSTRAINT ${quoteIdent(on.name)} ON DOMAIN ${printObjectName(on.domain)}`
		case "FUNCTION":
			return `FUNCTION ${printFunctionSignature(on.name)}`
	}
}

/**
 * A statement's own command, written into `out`, with no database lock before it (commandsOf decides that).
 *
 * An installed table lists one element per line.
 *
 * One clause per line, each after the first indented once.
 *
 * Every role of the installation prints as its variable (printRole); the owner a FOR ROLE names is no role of it and
 * prints as its name.
 */
const writeCommand = (out: Lines, statement: SqlStatement): void => {
	switch (statement.kind) {
		case "select":
			return selectBlock(out, statement)
		case "insert":
		case "update":
		case "delete":
		case "merge":
			return dmlStatementBlock(out, statement)
		case "createSchema":
			return out.line(`CREATE SCHEMA ${quoteIdent(statement.name)}`)
		case "createTable":
			out.line(
				`CREATE ${persistenceWords[statement.persistence]}TABLE ${printObjectName(statement.table)} (`
			)
			listed(out.nested(), [
				...statement.columns.map(printColumnDef),
				...tableConstraints(statement).map(printConstraint)
			])
			return out.line(`) ${heapAccess}`)
		case "alterTable": {
			const head = `ALTER TABLE ${printObjectName(statement.table)}`
			if (statement.actions.length === 1) {
				return out.line(`${head} ${printAlterTableAction(statement.actions[0])}`)
			}
			out.line(head)
			return listed(out.nested(), statement.actions.map(printAlterTableAction))
		}
		case "rename":
			switch (statement.object) {
				case "ROLE":
					return out.line(
						`ALTER ROLE ${printRole(statement.name)} RENAME TO ${printRole(statement.to)}`
					)
				case "SCHEMA":
					return out.line(
						`ALTER SCHEMA ${quoteIdent(statement.name)} RENAME TO ${quoteIdent(statement.to)}`
					)
				case "FUNCTION":
					return out.line(
						`ALTER FUNCTION ${printObjectName(statement.name)}(${statement.args.map(printType).join(", ")}) RENAME TO ${quoteIdent(statement.to)}`
					)
				case "TABLE":
				case "INDEX":
				case "DOMAIN":
					return out.line(
						`ALTER ${statement.object} ${printObjectName(statement.name)} RENAME TO ${quoteIdent(statement.to)}`
					)
			}
		case "setSchema":
			switch (statement.object) {
				case "FUNCTION":
					return out.line(
						`ALTER FUNCTION ${printObjectName(statement.name)}(${statement.args.map(printType).join(", ")}) SET SCHEMA ${quoteIdent(statement.to)}`
					)
				case "TABLE":
				case "TYPE":
				case "DOMAIN":
					return out.line(
						`ALTER ${statement.object} ${printObjectName(statement.name)} SET SCHEMA ${quoteIdent(statement.to)}`
					)
			}
		case "replaceConstant":
			return writeConstant(out, statement.constant, "CREATE OR REPLACE FUNCTION")
		case "renameColumn":
			return out.line(
				`ALTER TABLE ${printObjectName(statement.table)} RENAME COLUMN ${quoteIdent(statement.from)} TO ${quoteIdent(statement.to)}`
			)
		case "renameConstraint":
			return out.line(
				`ALTER TABLE ${printObjectName(statement.table)} RENAME CONSTRAINT ${quoteIdent(statement.from)} TO ${quoteIdent(statement.to)}`
			)
		case "createDomain":
			return out.line(
				[
					`CREATE DOMAIN ${printObjectName(statement.name)} ${domainBaseText(statement)}`,
					...statement.constraints.map(printDomainCheck)
				].join(" ")
			)
		case "alterDomain":
			return out.line(
				`ALTER DOMAIN ${printObjectName(statement.name)} ${printAlterDomainAction(statement.action)}`
			)
		case "createIndex": {
			const include =
				statement.include.length > 0 ? ` INCLUDE (${printIdentList(statement.include)})` : ""
			const where = isNonEmpty(statement.where) ? ` WHERE ${exprText(and(statement.where))}` : ""
			const storage = [...new Set(statement.keys.flatMap((k) => indexStorage(k.opclass)))]
			const withText = isNonEmpty(storage) ? ` WITH (${storage.join(", ")})` : ""
			return out.line(
				`CREATE ${statement.unique ? "UNIQUE " : ""}INDEX ${statement.concurrently ? "CONCURRENTLY " : ""}${quoteIdent(statement.name)} ON ${printObjectName(statement.table)} USING ${statement.method} (${statement.keys.map(printIndexKey).join(", ")})${include}${withText}${where}`
			)
		}
		case "dropIndex":
			return out.line(
				`DROP INDEX ${statement.concurrently ? "CONCURRENTLY " : ""}${statement.ifExists ? "IF EXISTS " : ""}${printObjectName(statement.name)}`
			)
		case "createStoredTable":
		case "storedTableShape":
			out.line(`CREATE TABLE ${printObjectName(statement.name)} (`)
			listed(out.nested(), statement.columns.map(storedColumnText))
			return out.line(`) ${heapAccess}`)
		case "createView":
			out.line(
				`CREATE VIEW ${printObjectName(statement.name)} (${printIdentList(statement.columns)})${statement.barrier ? " WITH (security_barrier)" : ""} AS`
			)
			return selectBlock(out, statement.query)
		case "createPolicy": {
			const head = `CREATE POLICY ${quoteIdent(statement.name)} ON ${printObjectName(statement.table)} AS PERMISSIVE`
			const admits = statement.admits
			switch (admits.kind) {
				case "writes": {
					out.line(`${head} FOR ALL TO ${printRole(statement.role)}`)
					const clauses = out.nested()
					clauses.line(`USING (${exprText(admits.filter)})`)
					return clauses.line(`WITH CHECK (${exprText(admits.filter)})`)
				}
				case "reads":
					out.line(`${head} FOR SELECT TO ${printRole(statement.role)}`)
					return out.nested().line("USING (true)")
			}
		}
		case "dropPolicy":
			return out.line(
				`DROP POLICY ${quoteIdent(statement.name)} ON ${printObjectName(statement.table)}`
			)
		case "drop":
			return out.line(
				`DROP ${statement.object} ${statement.ifExists ? "IF EXISTS " : ""}${statement.object === "ROLE" ? printRole(statement.name) : statement.object === "SCHEMA" ? quoteIdent(statement.name) : printObjectName(statement.name)}`
			)
		case "dropFunction":
			return out.line(
				`DROP FUNCTION ${statement.ifExists ? "IF EXISTS " : ""}${printFunctionSignature(statement.name)} RESTRICT`
			)
		case "dropTrigger":
			return out.line(
				`DROP TRIGGER ${statement.ifExists ? "IF EXISTS " : ""}${quoteIdent(statement.name)} ON ${printObjectName(statement.table)}`
			)
		case "createFunction":
			return createFunctionBlock(out, statement)
		case "createDeclaredFunction":
			return createDeclaredFunction(out, statement)
		case "handOverFunction":
			return out.line(
				`ALTER FUNCTION ${printFunctionSignature(statement.name)} OWNER TO ${printRole(statement.owner)}`
			)
		case "createRowType":
			return out.line(
				`CREATE TYPE ${printObjectName(statement.name)} ${rowTypeText(statement.attributes)}`
			)
		case "alterRowType":
			return out.line(
				`ALTER TYPE ${printObjectName(statement.name)} ADD ATTRIBUTE ${definitionText(statement.add)}`
			)
		case "adoptRole":
			return out.line(
				`GRANT ${printRole(statement.role)} TO CURRENT_USER WITH INHERIT TRUE, SET TRUE`
			)
		case "databaseGrants":
			return out.line(
				statement.action === "grant"
					? `GRANT ${statement.privileges.join(", ")} ON DATABASE :${quoteIdent(databaseVariable)} TO ${printRole(statement.role)}`
					: `REVOKE ${statement.privileges.join(", ")} ON DATABASE :${quoteIdent(databaseVariable)} FROM ${printRole(statement.role)}`
			)
		case "endHolders":
			return writeEndHolders(out, mapNonEmpty(statement.roles, printRoleName))
		case "packConstant":
			return writePack(out, statement)
		case "createConstant":
			return writeConstant(out, statement, "CREATE FUNCTION")
		case "stubConstant":
			return writeStubConstant(out, statement)
		case "createImmutableGuardTrigger": {
			const [head, firing, execute] = guardTriggerClauses(
				statement.on,
				quoteIdent(statement.name),
				printObjectName(statement.table),
				printObjectName(statement.function)
			)
			out.line(head)
			const clauses = out.nested()
			clauses.line(firing)
			return clauses.line(execute)
		}
		case "createConstraintTrigger": {
			out.line(`CREATE CONSTRAINT TRIGGER ${quoteIdent(statement.name)}`)
			const clauses = out.nested()
			clauses.line(
				`AFTER ${statement.events.map(triggerEventText).join(" OR ")} ON ${printObjectName(statement.table)}`
			)
			clauses.line("DEFERRABLE INITIALLY DEFERRED")
			clauses.line(
				isNonEmpty(statement.when)
					? `FOR EACH ROW WHEN (${exprText(and(statement.when))})`
					: "FOR EACH ROW"
			)
			return clauses.line(`EXECUTE FUNCTION ${printObjectName(statement.function)}()`)
		}
		case "createJudgeMarker":
			return out.line(
				`CREATE UNLOGGED TABLE ${printObjectName(statement.table)} (${quoteIdent(judgeMarkerColumn)} pg_catalog.uuid NOT NULL) ${heapAccess} WITH (vacuum_truncate = false)`
			)
		case "createTransitionTrigger": {
			out.line(`CREATE TRIGGER ${quoteIdent(statement.name)}`)
			const clauses = out.nested()
			clauses.line(
				`AFTER ${transitionEventText[statement.event]} ON ${printObjectName(statement.table)}`
			)
			clauses.line(`REFERENCING ${transitionReferences[statement.event]}`)
			return clauses.line(
				`FOR EACH STATEMENT EXECUTE FUNCTION ${printObjectName(statement.function)}(${twinArgument(statement.twin)})`
			)
		}
		case "createPublication": {
			out.line(`CREATE PUBLICATION ${quoteIdent(statement.name)}`)
			const clauses = out.nested()
			const [first, ...rest] = statement.tables
			if (first !== undefined) {
				clauses.line(`FOR TABLE ${[first, ...rest].map(printPublishedTable).join(", ")}`)
			}
			return clauses.line("WITH (publish_generated_columns = stored)")
		}
		case "dropPublication":
			return out.line(`DROP PUBLICATION ${quoteIdent(statement.name)}`)
		case "alterPublication":
			return out.line(
				`ALTER PUBLICATION ${quoteIdent(statement.name)} ${
					statement.action.kind === "dropTable"
						? `DROP TABLE ${printObjectName(statement.action.table)}`
						: `ADD TABLE ${printPublishedTable(statement.action.table)}`
				}`
			)
		case "createSecret": {
			const draw = `${inCatalog("uuid_send")}(${inCatalog("gen_random_uuid")}())`
			return out.line(
				`CREATE TABLE ${printObjectName(statement.table)} (${quoteIdent(secretColumn)}) ${heapAccess} AS SELECT ${inCatalog("sha256")}(${draw} || ${draw})`
			)
		}
		case "guardBracket":
			return writeDo(out, guardBracketBlock(statement))
		case "swapCaptures":
			return writeDo(out, captureSwapBlock(statement))
		case "createRole":
			return out.line(
				`CREATE ROLE ${printRole(statement.name)} ${printRoleAttributes(statement.attributes)}`
			)
		case "grantRole":
			return out.line(
				`GRANT ${printRole(statement.role)} TO ${printRole(statement.to)} WITH INHERIT FALSE, SET TRUE`
			)
		case "revokeRole":
			return out.line(`REVOKE ${printRole(statement.role)} FROM ${printRole(statement.from)}`)
		case "alterRole":
			return out.line(
				`ALTER ROLE ${printRole(statement.name)} ${printAlterRoleAction(statement.action)}`
			)
		case "grant":
			return out.line(
				`GRANT ${statement.privileges.join(", ")} ON ${printGrantOn(statement.on)} TO ${statement.to.map(printGrantee).join(", ")}`
			)
		case "revoke":
			return out.line(
				`REVOKE ${statement.privileges.join(", ")} ON ${printGrantOn(statement.on)} FROM ${statement.from.map(printGrantee).join(", ")}`
			)
		case "grantColumns":
			return out.line(
				`GRANT ${statement.privilege} (${printIdentList(statement.columns)}) ON TABLE ${printObjectName(statement.table)} TO ${printRole(statement.to)}`
			)
		case "alterDefaultPrivileges":
			return out.line(
				`ALTER DEFAULT PRIVILEGES${statement.inSchema === undefined ? "" : ` IN SCHEMA ${quoteIdent(statement.inSchema)}`} REVOKE ${statement.privileges.join(", ")} ON ${statement.on} FROM ${statement.from.map(printGrantee).join(", ")}`
			)
		case "createExtension":
			return out.line(
				`CREATE EXTENSION IF NOT EXISTS ${quoteIdent(statement.name)} SCHEMA ${quoteIdent(statement.schema)}${statement.version.kind === "pinned" ? ` VERSION ${quoteIdent(statement.version.version)}` : ""}`
			)
		case "comment":
			return out.line(
				`COMMENT ON ${printCommentTarget(statement.on)} IS ${quoteString(statement.text)}`
			)
		case "lockTable":
			return out.line(
				`LOCK TABLE ${statement.tables.map(printObjectName).join(", ")} IN ${statement.mode} MODE${statement.wait === "nowait" ? " NOWAIT" : ""}`
			)
		case "begin":
			return out.line(
				`BEGIN ISOLATION LEVEL ${isolationLevels[statement.snapshot]}${statement.access === "readOnly" ? " READ ONLY" : ""}`
			)
		case "commit":
			return out.line("COMMIT")
		case "rollback":
			return out.line("ROLLBACK")
		case "savepoint":
			return out.line(`SAVEPOINT ${quoteIdent(loadSavepoint)}`)
		case "rollbackToSavepoint":
			return out.line(`ROLLBACK TO SAVEPOINT ${quoteIdent(loadSavepoint)}`)
		case "setConstraintsImmediate":
			return out.line(
				`SET CONSTRAINTS ${statement.constraints === "all" ? "ALL" : statement.constraints.map(printObjectName).join(", ")} IMMEDIATE`
			)
		case "fillStored":
			out.line(
				`INSERT INTO ${printObjectName(statement.table)} (${printIdentList(statement.columns)})`
			)
			return selectBlock(out, statement.query)
	}
}

/**
 * The commands `statement` is (Emitter): a statement that writes a catalog row another installation in the same
 * database writes too is the database lock's command and its own (databaseWide): every ALTER DEFAULT PRIVILEGES, every
 * CREATE EXTENSION, a GRANT or REVOKE on a schema (grantEmitter), and a REVOKE of a dropped login's CONNECT on the
 * database (revokeLoginGrants), whose ACL is one pg_database row every installation in the database writes.
 * Every other statement is its own command alone. A statement is printed as print once prints it (sql/print-once.ts
 * printedOnce): each CTE PostgreSQL would inline printed in place. The one source of a statement's commands: a drafted file writes
 * them (writeStatement, deploy/render/sql.ts), meta.json records them (deploy/render/sql.ts recordFile), and a driver
 * sends them (printCommands), so none of the three can split a statement another way.
 */
export const commandsOf = (given: SqlStatement): NonEmptyReadonlyArray<Command> => {
	const statement = printedOnce(given)
	const command: Command = (out) => writeCommand(spelledLines(out), statement)
	switch (statement.kind) {
		case "alterDefaultPrivileges":
		case "createExtension":
		case "databaseGrants":
			return databaseWide(command)
		case "grant":
		case "revoke":
			return grantEmitter[statement.on.kind](command)
		case "handOverFunction":
			return handedOver(statement, command)
		case "select":
		case "insert":
		case "update":
		case "delete":
		case "merge":
		case "createSchema":
		case "createTable":
		case "alterTable":
		case "rename":
		case "setSchema":
		case "replaceConstant":
		case "renameColumn":
		case "renameConstraint":
		case "createDomain":
		case "alterDomain":
		case "createIndex":
		case "dropIndex":
		case "createStoredTable":
		case "storedTableShape":
		case "createView":
		case "createPolicy":
		case "dropPolicy":
		case "drop":
		case "dropFunction":
		case "dropTrigger":
		case "createFunction":
		case "createDeclaredFunction":
		case "createRowType":
		case "alterRowType":
		case "adoptRole":
		case "endHolders":
		case "packConstant":
		case "createConstant":
		case "stubConstant":
		case "guardBracket":
		case "swapCaptures":
		case "createImmutableGuardTrigger":
		case "createConstraintTrigger":
		case "createJudgeMarker":
		case "createTransitionTrigger":
		case "createPublication":
		case "dropPublication":
		case "alterPublication":
		case "createSecret":
		case "createRole":
		case "grantRole":
		case "revokeRole":
		case "alterRole":
		case "grantColumns":
		case "comment":
		case "lockTable":
		case "begin":
		case "commit":
		case "rollback":
		case "savepoint":
		case "rollbackToSavepoint":
		case "setConstraintsImmediate":
		case "fillStored":
			return own(command)
	}
}

/**
 * A statement's lines, written into `out` as a file holds them: its commands (commandsOf), each but the last terminated,
 * so the file's reader splits them where PostgreSQL's scanner ends each (deploy/render/markers.ts splitStatements) and
 * sends each alone. A drafted file writes statements into its own sink.
 */
export const writeStatement = (out: Lines, statement: SqlStatement): void => {
	const [first, ...rest] = commandsOf(statement)
	let pending = first
	for (const next of rest) {
		terminated(out, pending)
		pending = next
	}
	pending(out)
}

/** A catalog read's type, an array's with `[]`. */
const printCatalogCast = (type: CatalogCast): string =>
	`${printCatalogType(type.name)}${type.array ? "[]" : ""}`

/**
 * A catalog literal: a boolean typed boolean and a nonnegative integer typed integer bare, as PostgreSQL types them
 * itself; every other one cast to its type, a negative integer parenthesized, the unary minus of its magnitude.
 */
const catalogLiteral = (value: string | bigint | boolean, type: CatalogCast): Printed => {
	if (typeof value === "boolean") {
		const spelled = value ? "true" : "false"
		return !type.array && type.name === "boolean"
			? printedOf(spelled, "atom")
			: printedOf(`${spelled}::${printCatalogCast(type)}`, "cast")
	}
	if (typeof value === "bigint") {
		if (!type.array && type.name === "integer" && value >= 0n) {
			return printedOf(value.toString(), "atom")
		}
		const spelled = value < 0n ? `(${value.toString()})` : value.toString()
		return printedOf(`${spelled}::${printCatalogCast(type)}`, "cast")
	}
	return printedOf(`${quoteString(value)}::${printCatalogCast(type)}`, "cast")
}

const catalogCall = (call: CatalogCall): string =>
	`${inCatalog(call.fn)}(${call.args.map((arg) => catalogExpr(arg).text).join(", ")})`

const catalogExprs = (list: ReadonlyArray<CatalogExpr>): string =>
	list.map((e) => catalogExpr(e).text).join(", ")

/** A catalog CASE's whens, each `WHEN <when> THEN <result>`. */
const catalogWhens = (
	whens: ReadonlyArray<{ readonly when: CatalogExpr; readonly result: CatalogExpr }>
): ReadonlyArray<string> =>
	whens.map(
		(branch) => `WHEN ${catalogExpr(branch.when).text} THEN ${catalogExpr(branch.result).text}`
	)

/** A catalog expression, parenthesized by the precedence levels grizzle's value SQL prints by. */
export const catalogExpr = (e: CatalogExpr): Printed => {
	switch (e.kind) {
		case "column":
			return printedOf(`${quoteIdent(e.from)}.${quoteIdent(e.column)}`, "atom")
		case "param":
			return printedOf(placeholder(e.number, printCatalogCast(e.type)), "cast")
		case "literal":
			return catalogLiteral(e.value, e.type)
		case "cast":
			return printedOf(`${wrap(catalogExpr(e.expr), "atom")}::${printCatalogCast(e.type)}`, "cast")
		case "call":
			return printedOf(catalogCall(e), "atom")
		case "countStar":
			return printedOf(`${inCatalog("count")}(*)`, "atom")
		case "null":
			return printedOf(`NULL::${printCatalogCast(e.type)}`, "cast")
		case "joinedSet": {
			const value = catalogExpr(e.value).text
			return printedOf(
				`${inCatalog("string_agg")}(DISTINCT ${value}, ${catalogExpr(e.separator).text} ORDER BY ${value})`,
				"atom"
			)
		}
		case "compare":
			return printedOf(
				`${wrapTighter(catalogExpr(e.left), "compare")} ${e.op} ${wrapTighter(catalogExpr(e.right), "compare")}`,
				"compare"
			)
		case "distinctFrom":
			return printedOf(
				`${wrap(catalogExpr(e.left), "other")} IS DISTINCT FROM ${wrap(catalogExpr(e.right), "other")}`,
				"is"
			)
		case "concat":
			return printedOf(
				e.parts.map((part) => wrapTighter(catalogExpr(part), "other")).join(" || "),
				"other"
			)
		case "and":
			return printedOf(
				e.args.map((arg) => wrapTighter(catalogExpr(arg), "and")).join(" AND "),
				"and"
			)
		case "or":
			return printedOf(e.args.map((arg) => wrapTighter(catalogExpr(arg), "or")).join(" OR "), "or")
		case "not":
			return printedOf(`NOT ${wrap(catalogExpr(e.expr), "not")}`, "not")
		case "in":
			return printedOf(
				`${wrap(catalogExpr(e.expr), "other")} ${e.not ? "NOT IN" : "IN"} (${catalogExprs(e.list)})`,
				"between"
			)
		case "any":
			return printedOf(
				`${wrap(catalogExpr(e.expr), "other")} = ANY (${catalogExpr(e.array).text})`,
				"compare"
			)
		case "exists":
			return e.not
				? printedOf(`NOT EXISTS (${catalogSelectText(e.query)})`, "not")
				: printedOf(`EXISTS (${catalogSelectText(e.query)})`, "atom")
		case "scalar":
			return printedOf(`(${catalogSelectText(e.query)})`, "atom")
		case "pinnedScalar":
			return printedOf(
				`(SELECT * FROM (${catalogCoreText(e.arm.core, [])} OFFSET 0) AS ${quoteIdent(e.level)})`,
				"atom"
			)
		case "arrayRead":
			return printedOf(`ARRAY(${catalogSelectText(e.query)})`, "atom")
		case "case":
			return printedOf(
				["CASE", ...catalogWhens(e.whens), `ELSE ${catalogExpr(e.else).text}`, "END"].join(" "),
				"atom"
			)
		case "simpleCase":
			return printedOf(
				[
					"CASE",
					catalogExpr(e.operand).text,
					...catalogWhens(e.whens),
					`ELSE ${catalogExpr(e.else).text}`,
					"END"
				].join(" "),
				"atom"
			)
		case "caseOrNull":
			return printedOf(["CASE", ...catalogWhens(e.whens), "END"].join(" "), "atom")
		case "simpleCaseOrNull":
			return printedOf(
				["CASE", catalogExpr(e.operand).text, ...catalogWhens(e.whens), "END"].join(" "),
				"atom"
			)
		case "coalesce":
			return printedOf(`COALESCE(${catalogExprs(e.args)})`, "atom")
		case "array":
			return printedOf(
				`ARRAY[${catalogExprs(e.items)}]::${printCatalogCast({ ...e.type, array: true })}`,
				"cast"
			)
		case "collateC":
			return printedOf(
				`${wrap(catalogExpr(e.expr), "collate")} COLLATE ${inCatalog("C")}`,
				"collate"
			)
		case "currentUser":
			return printedOf("CURRENT_USER", "atom")
		case "regclass":
			return printedOf(regclassText(e.relation), "cast")
		case "arithmetic":
			return printedOf(`(${catalogExpr(e.left).text} ${e.op} ${catalogExpr(e.right).text})`, "atom")
	}
}

const catalogFrom = (item: CatalogFrom): string => {
	switch (item.kind) {
		case "catalog":
			return `${inCatalog(item.relation)} AS ${quoteIdent(item.alias)}`
		case "object":
			return `${printObjectName(item.name)} AS ${quoteIdent(item.alias)}`
		case "cte":
			return `${quoteIdent(item.name)} AS ${quoteIdent(item.alias)}`
		case "function":
			return `${item.lateral ? "LATERAL " : ""}${catalogCall(item.call)} AS ${quoteIdent(item.alias)}(${printIdentList(item.columns)})`
		case "rowsFrom":
			return `ROWS FROM (${item.calls.map(catalogCall).join(", ")}) AS ${quoteIdent(item.alias)}(${printIdentList(item.columns)})`
		case "values":
			return `(VALUES ${item.rows.map((row) => `(${catalogExprs(row)})`).join(", ")}) AS ${quoteIdent(item.alias)}(${printIdentList(item.columns)})`
		case "join": {
			const right =
				item.right.kind === "join" || item.right.kind === "crossJoin"
					? `(${catalogFrom(item.right)})`
					: catalogFrom(item.right)
			return `${catalogFrom(item.left)} JOIN ${right} ON ${catalogExpr(item.on).text}`
		}
		case "crossJoin": {
			const right =
				item.right.kind === "join" || item.right.kind === "crossJoin"
					? `(${catalogFrom(item.right)})`
					: catalogFrom(item.right)
			return `${catalogFrom(item.left)} CROSS JOIN ${right}`
		}
	}
}

/** A catalog WHERE's or HAVING's conjuncts as its text: the one alone, or each joined by AND. */
const catalogConjunction = (conjuncts: NonEmptyReadonlyArray<CatalogExpr>): string =>
	conjuncts.length === 1
		? catalogExpr(conjuncts[0]).text
		: catalogExpr({ kind: "and", args: conjuncts }).text

/** One arm of a catalog read, its INTO variables after its targets, as PL/pgSQL's SELECT INTO writes them. */
const catalogCoreText = (core: CatalogCore, into: ReadonlyArray<string>): string => {
	const clauses = [
		`SELECT ${catalogExprs(core.targets)}${into.length === 0 ? "" : ` INTO ${printIdentList(into)}`}`
	]
	if (core.from.length > 0) {
		clauses.push(`FROM ${core.from.map(catalogFrom).join(", ")}`)
	}
	if (isNonEmpty(core.where)) {
		clauses.push(`WHERE ${catalogConjunction(core.where)}`)
	}
	if (core.groupBy.length > 0) {
		clauses.push(`GROUP BY ${catalogExprs(core.groupBy)}`)
	}
	if (isNonEmpty(core.having)) {
		clauses.push(`HAVING ${catalogConjunction(core.having)}`)
	}
	if (core.orderBy.length > 0) {
		clauses.push(`ORDER BY ${catalogExprs(core.orderBy)}`)
	}
	if (core.limit !== undefined) {
		clauses.push(`LIMIT ${core.limit.toString()}`)
	}
	return clauses.join(" ")
}

/** A catalog read on one line: its CTEs, then the UNION of its arms, each with its own ORDER BY or LIMIT parenthesized. */
const catalogSelectText = (select: CatalogSelect): string => {
	const ctes =
		select.with.length === 0
			? ""
			: `WITH ${select.with.map((c) => `${quoteIdent(c.name)}(${printIdentList(c.columns)}) AS (${catalogSelectText(c.query)})`).join(", ")} `
	const several = select.arms.length > 1
	const arms = select.arms.map((arm) => {
		const text = catalogCoreText(arm, [])
		return several && (arm.orderBy.length > 0 || arm.limit !== undefined) ? `(${text})` : text
	})
	return `${ctes}${arms.join(" UNION ")}`
}

/** What an EXECUTE runs: a statement printed and quoted, or the text an expression computes. */
const executedText = (
	command: Extract<DoStatement, { readonly kind: "execute" }>["command"]
): string => {
	switch (command.kind) {
		case "statement":
			return quoteString(catalogSelectText(command.statement))
		case "formatted":
			return exprText(command.text)
	}
}

const doStatement = (out: Lines, statement: DoStatement): void => {
	switch (statement.kind) {
		case "selectInto":
			return out.line(`${catalogCoreText(statement.query, statement.into)};`)
		case "execute": {
			const into = statement.into === undefined ? "" : ` INTO ${quoteIdent(statement.into)}`
			const using =
				statement.using.length === 0
					? ""
					: ` USING ${statement.using.map((e) => exprText(e)).join(", ")}`
			return out.line(`EXECUTE ${executedText(statement.command)}${into}${using};`)
		}
		case "if": {
			for (const [i, branch] of statement.branches.entries()) {
				out.line(`${i === 0 ? "IF" : "ELSIF"} ${exprText(branch.condition)} THEN`)
				doStatements(out.nested(), branch.body)
			}
			if (statement.else.length > 0) {
				out.line("ELSE")
				doStatements(out.nested(), statement.else)
			}
			return out.line("END IF;")
		}
		case "concealing":
			out.line("BEGIN")
			doStatements(out.nested(), statement.body)
			out.line("EXCEPTION WHEN OTHERS THEN")
			out
				.nested()
				.line(
					`RAISE EXCEPTION USING ERRCODE = SQLSTATE, MESSAGE = ${quoteString(`${statement.doing}: `)} || SQLERRM;`
				)
			return out.line("END;")
		case "perform":
			return performLine(out, statement.query)
		case "raise":
			return out.line(raiseText(statement))
	}
}

const doStatements = (out: Lines, statements: ReadonlyArray<DoStatement>): void => {
	for (const statement of statements) {
		doStatement(out, statement)
	}
}

/** DO and a catalog-language block, dollar-quoted under a tag its body does not hold. */
const writeDo = (out: Lines, block: DoBlock): void => {
	const body: Array<string> = []
	proceduralBlock(new BlockLines(body, sqlUnit, ""), block.declare, block.body, doStatement, [])
	quotedLines(out, "DO", body)
}

/** What CREATE DATABASE makes a database from (sql/catalog.ts DatabaseSource): its TEMPLATE, and template0's locale. */
const databaseSourceText = (from: DatabaseSource): string => {
	switch (from.kind) {
		case "empty":
			return `TEMPLATE "template0" ENCODING 'UTF8' LOCALE_PROVIDER builtin LOCALE 'C.UTF-8'`
		case "copy":
			return `TEMPLATE ${quoteIdent(from.template)}`
	}
}

/** A statement of the catalog language (sql/catalog.ts), written into `out`: a read on one line, a DO block nested. */
const writeCatalogStatement = (out: Lines, statement: OneCommandCatalogStatement): void => {
	switch (statement.kind) {
		case "catalogSelect":
			return out.line(catalogSelectText(statement))
		case "setClosedSearchPath":
			return out.line(`SET LOCAL search_path TO ${printedSearchPath}`)
		case "replicationRight":
			return writeDo(out, replicationRightBlock(statement.role, statement.given))
		case "databaseAccessCopied":
			return writeDo(out, databaseAccessCopied(statement.template, statement.copy))
		case "dropSchemas":
			return out.line(`DROP SCHEMA ${printIdentList(statement.schemas)} CASCADE`)
		case "adoptRoles":
			return out.line(
				`GRANT ${statement.roles.map(quoteIdent).join(", ")} TO CURRENT_ROLE WITH INHERIT TRUE, SET FALSE`
			)
		case "dropRoles":
			return out.line(`DROP ROLE ${statement.roles.map(quoteIdent).join(", ")}`)
		case "createDatabase":
			return out.line(
				`CREATE DATABASE ${quoteIdent(statement.name)} ${databaseSourceText(statement.from)}`
			)
		case "preloadAdvice":
			return out.line(
				`ALTER DATABASE ${quoteIdent(statement.name)} SET "session_preload_libraries" = ${quoteString(statement.library)}`
			)
		case "closeDatabase":
			return out.line(`ALTER DATABASE ${quoteIdent(statement.name)} WITH ALLOW_CONNECTIONS false`)
		case "dropDatabase":
			return out.line(`DROP DATABASE ${quoteIdent(statement.name)}`)
		case "createSignInCarrier":
			return out.line(
				`CREATE TABLE ${printObjectName(signInCarrier)} (${signInColumns.map((c) => `${quoteIdent(c)} "pg_catalog"."text"`).join(", ")}) ${heapAccess} ON COMMIT DROP`
			)
		case "copySignIns":
			return out.line(
				`COPY ${printObjectName(signInCarrier)} (${printIdentList(signInColumns)}) FROM STDIN`
			)
		case "signIn":
			return writeDo(out, signInBlock(statement.steps, statement.rdsIam))
		case "copyStage":
			return out.line(
				`COPY ${stageTable(statement.copy)} (${printIdentList(stageColumnNames(statement.copy))}) FROM STDIN (FORMAT binary)${stageWhere(statement.copy)}`
			)
		case "listen":
			return out.line(`LISTEN ${quoteIdent(statement.channel)}`)
		case "vacuum":
			return out.line(
				`VACUUM (${vacuumOptions[statement.rows]}) ${printObjectName(statement.table)}`
			)
		case "databaseStats":
			return out.line("VACUUM (ONLY_DATABASE_STATS)")
		case "reindex":
			return out.line(`REINDEX TABLE ${printObjectName(statement.table)}`)
	}
}

/** A table's VACUUM options by what its rows are (sql/catalog.ts Vacuum): an immutable table's frozen as it is vacuumed. */
const vacuumOptions: { readonly [R in TableRows]: string } = {
	immutable: "FREEZE, ANALYZE, SKIP_DATABASE_STATS",
	mutable: "ANALYZE, SKIP_DATABASE_STATS"
}

const catalogTextLoc = SourceLoc("catalog statement text", [])

/**
 * One catalog statement's text, without a terminator: what a driver sends (statementText). Its placeholders are the
 * catalog language's few, each written where its read is (sql/catalog.ts), so none is counted.
 */
export const printCatalogStatement = (statement: OwnCatalogStatement): PrintedStatement =>
	typedStatementText(
		catalogTextLoc,
		(out) => writeCatalogStatement(out, statement),
		(spelled) => spelled.inOrder(spelled.count)
	)

/**
 * The texts of a catalog statement's commands, each one message's (catalogScopes, ownCommands): a database-wide
 * statement's the database lock's and then its own, an own statement's its own alone. A transaction sends them in turn, so the lock is
 * held from before the statement to the transaction's end.
 */
export const printCatalogCommands = (statement: CatalogStatement): NonEmptyReadonlyArray<string> =>
	mapNonEmpty(scoped[catalogScopes[statement.kind]](ownCommands(statement)), (command) =>
		statementText(catalogTextLoc, command)
	)

/**
 * A stage's creation (sql/catalog.ts StageStatement `createStage`) as one simple Query's text: its commands in turn,
 * each but the last terminated, which PostgreSQL runs as one implicit transaction (postgres.c exec_simple_query), so a
 * session holds the stage granted or not at all.
 */
export const printStageCreate = (
	statement: Extract<
		StageStatement,
		{ readonly kind: "createStage" | "createAdded" | "createCarrier" }
	>
): string => printCatalogCommands(statement).join(";\n")

/**
 * A PL/pgSQL block as a DO statement, dollar-quoted as a function body is, printed as every block is (sql/print-once.ts
 * printedBlock): a migration's violation and zone checks are held, as the lowering
 * built them, to the scope every name they read is bound in (sql/scope.ts assertBlockScoped), of no argument, and,
 * printed, to print once and print pulled up as a function's body is: a migration writes its law's violation check and
 * its zone check as DO blocks past commandsOf (deploy/render/sql.ts spellAction).
 */
export const writeDoBlock = (out: Lines, block: PlBlock): void => {
	assertBlockScoped([], block)
	dollarQuoted(spelledLines(out), "DO", printedBlock(block))
}

/** Lines commented out at the printer's indentation unit, written into `out`. */
export const commented = (out: Lines): Lines => new CommentedLines(spelledLines(out), sqlUnit, "")

/** The lines `write` writes, the last ending in `;`: each command of a statement of several but its last (writeStatement). */
const terminated = (out: Lines, write: (out: Lines) => void): void => {
	const lines: Array<string> = []
	write(new BlockLines(lines, sqlUnit, ""))
	for (const [i, line] of lines.entries()) {
		out.line(i === lines.length - 1 ? `${line};` : line)
	}
}

/** The SQL text `write` writes, refused (ResourceBound, stringLength) past V8's longest string. */
export const sqlText = (at: SourceLoc, write: (out: Lines) => void): string =>
	typedSqlText(at, write, new SpelledTypes())

/** The SQL text `write` writes (sqlText), its placeholders' types recorded in `types`. */
const typedSqlText = (at: SourceLoc, write: (out: Lines) => void, spelled: SpelledTypes): string =>
	unwrap(textOf(maxStringLength, sqlUnit, at, (out) => write(new SpelledLines(out, spelled))))

/**
 * The SQL text `write` writes, a file's, as its chunks (core/lines.ts chunkedTextOf), never joined into one string, so
 * no length bounds it: a drafted migration file (deploy/render/sql.ts renderFile), written a chunk at a time.
 */
export const sqlChunks = (write: (out: Lines) => void): TextChunks =>
	chunkedTextOf(sqlUnit, (out) => write(spelledLines(out)))

/**
 * The text of one statement a driver sends, `write`'s (sqlText): refused (ResourceBound, statementBytes) when its UTF-8
 * bytes are more than PostgreSQL's longest message, messageMaxBytes, which no message holding it could fit.
 */
export const statementText = (at: SourceLoc, write: (out: Lines) => void): string =>
	typedStatementText(at, write, () => []).text

/**
 * A statement's text and the type of each of its placeholders in number order, as PostgreSQL parses the statement
 * (SpelledTypes): what a driver sends, and what an explain binds its values as (runtime/explain.ts).
 */
export interface PrintedStatement {
	readonly text: string
	readonly types: PlaceholderTypes
}

/** The text of one statement a driver sends (statementText), and its placeholders' types as `typesOf` reads them. */
const typedStatementText = (
	at: SourceLoc,
	write: (out: Lines) => void,
	typesOf: (spelled: SpelledTypes) => PlaceholderTypes
): PrintedStatement => {
	const spelled = new SpelledTypes()
	const text = typedSqlText(at, write, spelled)
	const bytes = utf8Length(text)
	if (bytes > messageMaxBytes) {
		throw new Refusal(
			resourceBound(at, { kind: "statementBytes", limit: messageMaxBytes, needed: bytes })
		)
	}
	return { text, types: typesOf(spelled) }
}

/** A statement's parameters, refused (ResourceBound, statementParams) past those a Bind message counts. */
const boundParams = (statement: SqlStatement): number => {
	const params = statementParams(statement)
	if (params > statementMaxParams) {
		throw new Refusal(
			resourceBound(statementTextLoc, {
				kind: "statementParams",
				limit: statementMaxParams,
				needed: params
			})
		)
	}
	return params
}

/**
 * One statement's text, without a terminator, as a file holds it (writeStatement): its commands, each but the last
 * terminated (statementText), refused when it binds more parameters than a Bind message counts (boundParams). A
 * statement of one command is what a driver sends; a driver sends any statement as printCommands.
 */
export const printStatement = (statement: SqlStatement): string => printedStatement(statement).text

/** A statement's text (printStatement) and the type of each of its placeholders (PrintedStatement). */
export const printedStatement = (statement: SqlStatement): PrintedStatement => {
	const params = boundParams(statement)
	return typedStatementText(
		statementTextLoc,
		(out) => writeStatement(out, statement),
		(spelled) => spelled.inOrder(params)
	)
}

/**
 * A statement's commands (commandsOf), each one's text without a terminator: what a driver sends, one protocol message
 * each, since an extended-protocol message carries one command (42601, cannot insert multiple commands into a prepared
 * statement). Refused as printStatement is.
 */
export const printCommands = (statement: SqlStatement): NonEmptyReadonlyArray<string> => {
	boundParams(statement)
	return mapNonEmpty(commandsOf(statement), (command) => statementText(statementTextLoc, command))
}
