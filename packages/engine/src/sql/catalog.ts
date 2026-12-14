import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	lastNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { InstallationKey } from "#compiler/core/identity.ts"
import { sha256Hex } from "#compiler/core/sha256.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent, wellFormed } from "#compiler/core/text.ts"
import type {
	CatalogTypeName,
	DropRetiredTable,
	Expr,
	TerminateLogins,
	GuardBracket,
	GuardFiring,
	GuardScope,
	LockTable,
	SwapCaptures,
	TransitionEvent,
	ObjectName,
	PlDeclaration,
	PlStatement,
	Select,
	StageCopy
} from "#compiler/sql/ast.ts"
import { transitionTables } from "#compiler/sql/ast.ts"
import {
	binary as valueBinary,
	call as valueCall,
	core as valueCore,
	lit,
	not as valueNot,
	provedSelect,
	target,
	types
} from "#compiler/sql/build.ts"

/**
 * The catalog-read AST: the SQL grizzle's shell sends to read PostgreSQL's catalog (admission, drift, the ledger's
 * presence, the apply locks) and the DO blocks it runs, printed by the one printer
 * (sql/print.ts printCatalogStatement) and emitted through sql/emit.ts emitCatalog.
 *
 * A catalog read is its own language beside grizzle's value SQL (sql/ast.ts Expr): its types are catalog types (name,
 * oid, "char", the reg* types), its functions are catalog functions, and its descriptions leave a part out by NULL, a
 * CASE without ELSE or a scalar subquery of no row, which concat_ws skips. None of that is representable in a lowered
 * query or a table's DDL, and nothing here is in a snapshot. Every relation, function and type is a closed name of
 * pg_catalog's, printed qualified, so a read means one thing under every search_path.
 */

/** A pg_catalog relation a catalog read names: exactly those grizzle's reads name. */
export const catalogRelations = [
	"pg_attrdef",
	"pg_attribute",
	"pg_auth_members",
	"pg_class",
	"pg_collation",
	"pg_constraint",
	"pg_database",
	"pg_db_role_setting",
	"pg_default_acl",
	"pg_depend",
	"pg_description",
	"pg_enum",
	"pg_extension",
	"pg_index",
	"pg_language",
	"pg_locks",
	"pg_namespace",
	"pg_policy",
	"pg_proc",
	"pg_publication",
	"pg_publication_rel",
	"pg_replication_slots",
	"pg_rewrite",
	"pg_roles",
	"pg_sequence",
	"pg_settings",
	"pg_shdepend",
	"pg_stat_activity",
	"pg_statistic_ext",
	"pg_stats",
	"pg_stats_ext",
	"pg_trigger",
	"pg_type"
] as const
export type CatalogRelation = (typeof catalogRelations)[number]

/** A pg_catalog function a catalog read calls: exactly those grizzle's reads call. */
export const catalogFunctions = [
	"acldefault",
	"aclexplode",
	"array_agg",
	"bool_or",
	"concat_ws",
	"convert_to",
	"current_database",
	"current_setting",
	"encode",
	"format",
	"format_type",
	"has_column_privilege",
	"has_function_privilege",
	"has_schema_privilege",
	"has_sequence_privilege",
	"has_table_privilege",
	"has_type_privilege",
	"jsonb_extract_path_text",
	"left",
	"length",
	"pg_advisory_lock",
	"pg_advisory_unlock",
	"pg_backend_pid",
	"pg_create_logical_replication_slot",
	"pg_current_snapshot",
	"pg_current_wal_lsn",
	"pg_drop_replication_slot",
	"pg_encoding_to_char",
	"pg_get_constraintdef",
	"pg_get_expr",
	"pg_get_function_identity_arguments",
	"pg_get_functiondef",
	"pg_get_indexdef",
	"pg_get_loaded_modules",
	"pg_get_ruledef",
	"pg_get_statisticsobjdef_expressions",
	"pg_get_triggerdef",
	"pg_get_userbyid",
	"pg_get_viewdef",
	"pg_has_role",
	"pg_input_is_valid",
	"pg_logical_slot_peek_binary_changes",
	"pg_notify",
	"pg_relation_filenode",
	"pg_replication_slot_advance",
	"pg_restore_relation_stats",
	"pg_terminate_backend",
	"pg_try_advisory_lock",
	"pg_wal_lsn_diff",
	"quote_ident",
	"replace",
	"reverse",
	"right",
	"set_config",
	"sha256",
	"split_part",
	"string_agg",
	"string_to_array",
	"strpos",
	"to_regnamespace",
	"to_regprocedure",
	"to_regrole",
	"to_regtype",
	"unnest"
] as const
export type CatalogFunction = (typeof catalogFunctions)[number]

/** The type a catalog cast, parameter or literal is read as. */
export interface CatalogCast {
	readonly name: CatalogTypeName
	readonly array: boolean
}

/** A comparison of two catalog values. */
export type CatalogComparison = "=" | "<>" | "<" | "<=" | ">" | ">="

/** A function call of a catalog read. */
export interface CatalogCall {
	readonly kind: "call"
	readonly fn: CatalogFunction
	readonly args: ReadonlyArray<CatalogExpr>
}

/**
 * An expression of a catalog read. A CASE's undefined operand is none, and its undefined ELSE is NULL, which concat_ws
 * leaves out. A literal prints typed: a boolean typed boolean and a nonnegative integer typed integer bare, as
 * PostgreSQL types them itself, and every other one cast to its type.
 */
export type CatalogExpr =
	| { readonly kind: "column"; readonly from: string; readonly column: string }
	| { readonly kind: "param"; readonly number: number; readonly type: CatalogCast }
	| {
			readonly kind: "literal"
			readonly value: string | bigint | boolean
			readonly type: CatalogCast
	  }
	| { readonly kind: "cast"; readonly expr: CatalogExpr; readonly type: CatalogCast }
	| {
			/** NULL of `type`: an argument a catalog function reads as none, as a decoding function's bound. */
			readonly kind: "null"
			readonly type: CatalogCast
	  }
	| CatalogCall
	| { readonly kind: "countStar" }
	| {
			readonly kind: "joinedSet"
			readonly value: CatalogExpr
			readonly separator: CatalogExpr
	  }
	| {
			readonly kind: "compare"
			readonly op: CatalogComparison
			readonly left: CatalogExpr
			readonly right: CatalogExpr
	  }
	| { readonly kind: "distinctFrom"; readonly left: CatalogExpr; readonly right: CatalogExpr }
	| { readonly kind: "concat"; readonly parts: NonEmptyReadonlyArray<CatalogExpr> }
	| { readonly kind: "and" | "or"; readonly args: NonEmptyReadonlyArray<CatalogExpr> }
	| { readonly kind: "not"; readonly expr: CatalogExpr }
	| {
			readonly kind: "in"
			readonly expr: CatalogExpr
			readonly list: NonEmptyReadonlyArray<CatalogExpr>
			readonly not: boolean
	  }
	| { readonly kind: "any"; readonly expr: CatalogExpr; readonly array: CatalogExpr }
	| { readonly kind: "exists"; readonly query: CatalogSelect; readonly not: boolean }
	| { readonly kind: "scalar"; readonly query: CatalogSelect }
	| {
			/**
			 * A scalar read whose plan is pinned (pinnedScalar), printed `(SELECT * FROM (<arm> OFFSET 0) AS <level>)`: the
			 * fence keeps PostgreSQL from pulling the arm up, so it plans the arm apart under the level's own name, which
			 * the advice names (armAdvice), never a level PostgreSQL numbers itself (`expr_N`).
			 */
			readonly kind: "pinnedScalar"
			readonly level: string
			readonly arm: PinnedArm
	  }
	| {
			/** ARRAY(<query>): the values of a read of one column, as an array, empty for none. */
			readonly kind: "arrayRead"
			readonly query: CatalogSelect
	  }
	| {
			/** CASE WHEN <when> THEN <result> … ELSE <else> END. */
			readonly kind: "case"
			readonly whens: NonEmptyReadonlyArray<{
				readonly when: CatalogExpr
				readonly result: CatalogExpr
			}>
			readonly else: CatalogExpr
	  }
	| {
			/** CASE <operand> WHEN <when> THEN <result> … ELSE <else> END. */
			readonly kind: "simpleCase"
			readonly operand: CatalogExpr
			readonly whens: NonEmptyReadonlyArray<{
				readonly when: CatalogExpr
				readonly result: CatalogExpr
			}>
			readonly else: CatalogExpr
	  }
	| {
			/** CASE WHEN <when> THEN <result> … END: NULL where no when holds. */
			readonly kind: "caseOrNull"
			readonly whens: NonEmptyReadonlyArray<{
				readonly when: CatalogExpr
				readonly result: CatalogExpr
			}>
	  }
	| {
			/** CASE <operand> WHEN <when> THEN <result> … END: NULL where no when equals it. */
			readonly kind: "simpleCaseOrNull"
			readonly operand: CatalogExpr
			readonly whens: NonEmptyReadonlyArray<{
				readonly when: CatalogExpr
				readonly result: CatalogExpr
			}>
	  }
	| { readonly kind: "coalesce"; readonly args: NonEmptyReadonlyArray<CatalogExpr> }
	| {
			/** ARRAY[<items>] cast to the array of `type`, so an empty list is typed too. */
			readonly kind: "array"
			readonly items: ReadonlyArray<CatalogExpr>
			readonly type: CatalogCast
	  }
	| {
			/** COLLATE "pg_catalog"."C": byte order, whatever the database's collation. */
			readonly kind: "collateC"
			readonly expr: CatalogExpr
	  }
	| { readonly kind: "currentUser" }
	| {
			/** A relation as a regclass value, by its qualified name (sql/ast.ts RegclassRef). */
			readonly kind: "regclass"
			readonly relation: ObjectName
	  }
	| {
			/** Integer arithmetic of two catalog values: a length or a position offset by another. */
			readonly kind: "arithmetic"
			readonly op: "+" | "-" | "*"
			readonly left: CatalogExpr
			readonly right: CatalogExpr
	  }

/** A FROM item of a catalog read; a function's column alias list names its columns. */
export type CatalogFrom =
	| { readonly kind: "catalog"; readonly relation: CatalogRelation; readonly alias: string }
	| { readonly kind: "object"; readonly name: ObjectName; readonly alias: string }
	| { readonly kind: "cte"; readonly name: string; readonly alias: string }
	| {
			readonly kind: "function"
			readonly call: CatalogCall
			readonly alias: string
			readonly columns: NonEmptyReadonlyArray<string>
			readonly lateral: boolean
	  }
	| {
			readonly kind: "rowsFrom"
			readonly calls: NonEmptyReadonlyArray<CatalogCall>
			readonly alias: string
			readonly columns: NonEmptyReadonlyArray<string>
	  }
	| {
			readonly kind: "values"
			readonly rows: NonEmptyReadonlyArray<NonEmptyReadonlyArray<CatalogExpr>>
			readonly alias: string
			readonly columns: NonEmptyReadonlyArray<string>
	  }
	| {
			readonly kind: "join"
			readonly left: CatalogFrom
			readonly right: CatalogFrom
			readonly on: CatalogExpr
	  }
	| { readonly kind: "crossJoin"; readonly left: CatalogFrom; readonly right: CatalogFrom }

/**
 * One arm of a catalog read: an empty FROM, GROUP BY or ORDER BY is none, and an undefined LIMIT is none. Its WHERE and
 * HAVING are each the list of their conjuncts, the empty list none (every row). Its own ORDER BY, ascending, and LIMIT
 * parenthesize it inside a UNION.
 */
export interface CatalogCore {
	readonly targets: NonEmptyReadonlyArray<CatalogExpr>
	readonly from: ReadonlyArray<CatalogFrom>
	readonly where: ReadonlyArray<CatalogExpr>
	readonly groupBy: ReadonlyArray<CatalogExpr>
	readonly having: ReadonlyArray<CatalogExpr>
	readonly orderBy: ReadonlyArray<CatalogExpr>
	readonly limit: number | undefined
}

/** A CTE of a catalog read: its name, the names of its columns, and its query. */
export interface CatalogCte {
	readonly name: string
	readonly columns: NonEmptyReadonlyArray<string>
	readonly query: CatalogSelect
}

/**
 * A catalog read: its CTEs, none when empty, then the UNION of its arms, a set union, so every read is a set of rows
 * whatever its arms hold: no catalog read can state the ALL form.
 */
export interface CatalogSelect {
	readonly kind: "catalogSelect"
	readonly with: ReadonlyArray<CatalogCte>
	readonly arms: NonEmptyReadonlyArray<CatalogCore>
}

/** What the drift transaction sets first: sql/ast.ts closedSearchPath, against which every description is spelled. */
export interface SetClosedSearchPath {
	readonly kind: "setClosedSearchPath"
}

/** The command a DO block's EXECUTE runs: a statement printed and quoted, or a text it computes. */
export type ExecutedCommand =
	| { readonly kind: "statement"; readonly statement: CatalogSelect }
	| { readonly kind: "formatted"; readonly text: Expr }

/**
 * A statement of a DO block grizzle sends: a catalog read into its variables, an EXECUTE, an IF over DO statements, or
 * a PL/pgSQL PERFORM or RAISE. No installed function holds a catalog read or an EXECUTE, so a function body (sql/ast.ts
 * PlStatement) never holds one.
 */
export type DoStatement =
	| {
			readonly kind: "selectInto"
			readonly query: CatalogCore
			readonly into: NonEmptyReadonlyArray<string>
	  }
	| {
			readonly kind: "execute"
			readonly command: ExecutedCommand
			readonly into: string | undefined
			readonly using: ReadonlyArray<Expr>
	  }
	| {
			readonly kind: "if"
			readonly branches: NonEmptyReadonlyArray<{
				readonly condition: Expr
				readonly body: NonEmptyReadonlyArray<DoStatement>
			}>
			readonly else: ReadonlyArray<DoStatement>
	  }
	| {
			/**
			 * BEGIN <body> EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION USING ERRCODE = SQLSTATE, MESSAGE = <doing> || ': ' ||
			 * SQLERRM; END: the body's statements, any error of which is raised again with its code and its message alone. A
			 * PL/pgSQL EXECUTE's error carries the text it ran in its CONTEXT (PostgreSQL 19 src/backend/executor/spi.c
			 * _SPI_error_callback, `SQL statement "%s"`), which the server logs and sends; an error caught is neither logged
			 * nor sent (src/backend/utils/error/elog.c: a caught error reaches no EmitErrorReport), and the one raised again
			 * carries no text of the body's. So no error report of a sign-in carries the statement that set a login's
			 * verifier (adapter/migrate/sign-in.ts).
			 */
			readonly kind: "concealing"
			readonly doing: string
			readonly body: NonEmptyReadonlyArray<DoStatement>
	  }
	| Extract<PlStatement, { readonly kind: "perform" | "raise" }>

/**
 * A DO block the shell sends, by what it does, its block built where it is printed (sql/print.ts
 * writeCatalogStatement): a decoder login's replication right (replicationRightBlock), and a database copy's grants
 * (databaseAccessCopied). The login sign-in's is a SignInStatement. No bare DoBlock is a catalog statement, so each
 * block the shell sends has its own entry in the printer's table of who else writes its rows (sql/print.ts
 * catalogScopes).
 */
export type CatalogBlock =
	| { readonly kind: "replicationRight"; readonly role: string; readonly given: ReplicationGiven }
	| { readonly kind: "databaseAccessCopied"; readonly template: string; readonly copy: string }

/** DO <block>: an anonymous PL/pgSQL block, dollar-quoted as a function body is. */
export interface DoBlock {
	readonly kind: "do"
	readonly declare: ReadonlyArray<PlDeclaration>
	readonly body: NonEmptyReadonlyArray<DoStatement>
}

/**
 * A statement of an installation's uninstall (adapter/migrate/uninstall.ts), each of one transaction, in this order:
 * DROP SCHEMA of its schemas in its database, CASCADE, with everything they hold; GRANT of its roles TO CURRENT_ROLE
 * WITH INHERIT TRUE, SET FALSE, so the migration identity, which holds ADMIN on each role it created, holds their
 * privileges, as DROP OWNED asks, and may end their logins' sessions; DROP OWNED BY them, which revokes what they hold
 * in the database and on its shared objects (the database's own TEMPORARY among them) and drops what they own, sent as
 * the database lock's command, the end of every session that holds a temporary object of one of them (sql/ast.ts
 * EndHolders, the text a migration sends before a role's DROP ROLE, its roles named here by quoted literals) and DROP
 * OWNED itself (sql/print.ts printCatalogCommands), so no wait falls between the end and the drop; DROP ROLE of them, which PostgreSQL refuses
 * (2BP01) while anything of another database depends on one. The sessions end before DROP OWNED, which would drop a
 * live session's temporary tables under it, the session's own buffers of them left to fail its next temporary work
 * ("could not open file"), and leave no object for the end to find them by. Each role is the cluster's role by the
 * name pg_roles reads (adapter/migrate/uninstall.ts), quoted, never a name the naming door derives now: the role dropped
 * is the role the cluster holds, whatever name the migration that made it gave it.
 */
export type UninstallStatement =
	| { readonly kind: "dropSchemas"; readonly schemas: NonEmptyReadonlyArray<string> }
	| { readonly kind: "adoptRoles"; readonly roles: NonEmptyReadonlyArray<string> }
	| { readonly kind: "dropOwned"; readonly roles: NonEmptyReadonlyArray<string> }
	| { readonly kind: "dropRoles"; readonly roles: NonEmptyReadonlyArray<string> }

/**
 * Where a database a deployment makes starts from: `empty`, PostgreSQL's template0, under the one locale grizzle
 * assumes, the builtin provider's C.UTF-8 in UTF-8, so its text orders and compares as every installation's reads and
 * keys assume; or `copy`, a byte copy of `template`, another database of the cluster, whatever it holds (its
 * installations' schemas, ledgers and rows), its locale its own.
 */
export type DatabaseSource =
	| { readonly kind: "empty" }
	| { readonly kind: "copy"; readonly template: string }

/**
 * A statement of a database's lifecycle (adapter/migrate/database.ts), each sent alone on a session of another
 * database of the cluster, its own implicit transaction, as PostgreSQL runs none of them in a transaction block, each
 * name printed as a quoted identifier, never spliced:
 *
 * - CREATE DATABASE `name` from `from` (DatabaseSource);
 * - ALTER DATABASE `name` SET session_preload_libraries = 'pg_plan_advice': every new session of the database loads the
 *   planner module grizzle's advice needs (physical/ddl/ledger.ts planAdviceModule), which migrate's survey and every Db
 *   transaction refuse a session without, and which CREATE DATABASE copies from no template, a per-database setting
 *   being pg_db_role_setting's, not the template's. The setting replaces the server's for the database's sessions; no
 *   role but a superuser or pg_read_all_settings' member may read the server's (GUC_SUPERUSER_ONLY), so it names
 *   pg_plan_advice alone, and a library every session needs besides is the server's shared_preload_libraries';
 * - ALTER DATABASE `name` WITH ALLOW_CONNECTIONS false: no new session connects, a superuser's neither, so the sessions
 *   a drop ends first are all it ever meets;
 * - DROP DATABASE `name`, without FORCE: PostgreSQL ends the autovacuum workers in it itself (dbcommands.c dropdb's
 *   CountOtherDBBackends, which signals each with no privilege check), where FORCE's TerminateOtherDBBackends refuses a
 *   worker of no role to an identity without pg_signal_backend's privileges (procarray.c, 42501).
 */
export type DatabaseStatement =
	| { readonly kind: "createDatabase"; readonly name: string; readonly from: DatabaseSource }
	| {
			readonly kind: "preloadAdvice"
			readonly name: string
			/** physical/ddl/ledger.ts planAdviceModule, the one library a database grizzle makes preloads. */
			readonly library: "pg_plan_advice"
	  }
	| { readonly kind: "closeDatabase"; readonly name: string }
	| { readonly kind: "dropDatabase"; readonly name: string }

/**
 * LISTEN <channel>: a session's subscription to a notification channel, the installation's live fan-out channel
 * (live/notify.ts), named by its live source's publication.
 */
export interface Listen {
	readonly kind: "listen"
	readonly channel: string
}

/**
 * The temporary table a login sign-in carries its logins' SCRAM verifiers in (adapter/migrate/sign-in.ts), made in the
 * sign-in's transaction and dropped at its end, committed or not: the verifiers reach it only as COPY data, which no
 * statement text holds, and the sign-in's DO block reads each from it (signInBlock).
 */
export const signInCarrier: ObjectName = { schema: "pg_temp", name: "__sign_in" }

/**
 * A statement of a login sign-in's transaction (adapter/migrate/sign-in.ts): the carrier's CREATE (CREATE TABLE
 * pg_temp.__sign_in (role text, verifier text) ON COMMIT DROP), the COPY that fills it from the client (COPY
 * pg_temp.__sign_in (role, verifier) FROM STDIN), and the sign-in itself, the DO block of `steps` (signInBlock), which
 * writes the database's ACL, a row every installation in the database writes, so it is sent behind the database lock
 * (sql/print.ts catalogCommandsOf).
 */
export type SignInStatement =
	| { readonly kind: "createSignInCarrier" }
	| { readonly kind: "copySignIns" }
	| {
			readonly kind: "signIn"
			readonly steps: ReadonlyArray<SignInStep>
			/** Whether the cluster has Amazon RDS's rds_iam (signInBlock). */
			readonly rdsIam: boolean
	  }

/**
 * A statement of a write's COPY stage (sql/ast.ts StageCopy, write/program/stages.ts), the temporary table a call copies
 * a relation input's rows into: `createStage`, the ledger's fence (deploy/ledger/ledger.ts fenceQuery, LOCK ... IN ACCESS
 * SHARE MODE NOWAIT), which a Db transaction takes before it enters a role, so no stage is made while a migration holds
 * the ledger or after an uninstall dropped it, and an uninstall's end of every session holding an object of its logins
 * misses none (sql/print.ts writeEndHolders); then its CREATE TEMP TABLE IF NOT EXISTS in pg_temp, ON COMMIT DELETE
 * ROWS, so every transaction finds it empty; and then the GRANT of INSERT and SELECT on it to PUBLIC, so every role
 * the login enters, which every statement of a call runs as after its SET ROLE, reads and fills it: no other session
 * reaches a session's temporary tables (PostgreSQL 19 bufmgr.c refuses "cannot access temporary tables of other
 * sessions"), and a grant to PUBLIC records no dependency on a role (acl.c aclmembers skips ACL_ID_PUBLIC), so no
 * DROP ROLE of an installation waits on an idle session's stage. The login owns the table, made under the
 * TEMPORARY on the database its sign-in grants it (signInBlock), and an entered role holds USAGE on its session's
 * temporary schema (PostgreSQL 19 aclchk.c pg_namespace_aclmask: a role without TEMPORARY holds USAGE alone on it), so
 * it reads and fills the stage and creates nothing there; and `copyStage`, its COPY ... FROM STDIN (FORMAT binary), the
 * ordinal `o` and then each column `c1` to `ck` (sql/print.ts stageOrdinal, stageColumn), each of a pg_catalog kind, and
 * the WHERE that admits each row by its copy's checks (sql/ast.ts StageCheck, sql/print.ts stageWhere). Both are one
 * session's, of its own temporary schema, which no other session reaches.
 */
export type StageStatement =
	| {
			readonly kind: "createStage"
			readonly fence: LockTable
			readonly copy: StageCopy
	  }
	| { readonly kind: "copyStage"; readonly copy: StageCopy }

/** The columns of the sign-in carrier, each text: a login's role, and the SCRAM verifier it signs in by. */
export const signInColumns = ["role", "verifier"] as const

/** How one login signs in, as its sign-in's DO block sets it (signInBlock); a password's verifier is the carrier's. */
export interface SignInStep {
	readonly role: string
	readonly by: "password" | "iam" | "peer"
}

/** The variable the sign-in block reads a login's verifier into. */
const verifierVariable = "verifier"

/** The variable the sign-in block reads whether a login is a member of rds_iam into. */
const memberVariable = "member"

/**
 * The statement a login signs in by, its role quoted as an identifier by format (`%I`), a password's verifier quoted as
 * a literal (`%L`) from the variable it was read into: never text of the block's, so no statement the client sends
 * holds it.
 */
const signInStatements: { readonly [B in SignInStep["by"]]: string } = {
	password: "ALTER ROLE %I PASSWORD %L",
	iam: "ALTER ROLE %I PASSWORD NULL",
	peer: "ALTER ROLE %I PASSWORD NULL"
}

/** An EXECUTE of `statement` formatted over `args`. */
const formatted = (statement: string, args: ReadonlyArray<Expr>): DoStatement => ({
	kind: "execute",
	command: {
		kind: "formatted",
		text: valueCall("format", [lit.text(statement, types.text), ...args])
	},
	into: undefined,
	using: []
})

/** The read of whether the role `role` is a direct member of Amazon RDS's rds_iam into the block's variable. */
const rdsIamMembership = (role: string): DoStatement => {
	const m = from("pg_auth_members", "m")
	const g = from("pg_roles", "g")
	const r = from("pg_roles", "r")
	return {
		kind: "selectInto",
		query: catalogCore(
			[
				exists(
					query(
						[bool(true)],
						[
							join(
								join(m.item, g.item, eq(g.col("oid"), m.col("roleid"))),
								r.item,
								eq(r.col("oid"), m.col("member"))
							)
						],
						[
							eq(g.col("rolname"), literal("rds_iam", "name")),
							eq(r.col("rolname"), literal(role, "name"))
						]
					)
				)
			],
			[],
			[]
		),
		into: [memberVariable]
	}
}

/**
 * What a login's sign-in does to its membership in rds_iam where the cluster has it, by how it signs in: an IAM login
 * is granted it, WITH INHERIT TRUE, SET FALSE, the membership RDS signs in by IAM token alone; any other login leaves it,
 * since RDS signs every member in by IAM token alone, whatever its password.
 */
const rdsIamStatements = (step: SignInStep): NonEmptyReadonlyArray<DoStatement> => {
	const role = lit.text(step.role, types.text)
	switch (step.by) {
		case "iam":
			return [formatted("GRANT rds_iam TO %I WITH INHERIT TRUE, SET FALSE", [role])]
		case "password":
		case "peer":
			return [
				rdsIamMembership(step.role),
				{
					kind: "if",
					branches: [
						{
							condition: { kind: "plVar", name: memberVariable },
							body: [formatted("REVOKE rds_iam FROM %I", [role])]
						}
					],
					else: []
				}
			]
	}
}

/** The read of the password login `role`'s verifier from the carrier into the block's variable. */
const verifierRead = (role: string): DoStatement => {
	const carrier = fromObject(signInCarrier, "s")
	return {
		kind: "selectInto",
		query: catalogCore(
			[carrier.col(signInColumns[1])],
			[carrier.item],
			[eq(carrier.col(signInColumns[0]), text(role))]
		),
		into: [verifierVariable]
	}
}

/**
 * What every login holds on its installation's database by a grant of its own, the one roster of it: CONNECT, so it
 * reaches the database, PUBLIC's being revoked (signInBlock), and TEMPORARY, so it makes its session's COPY stages as
 * itself (StageStatement). The sign-in grants exactly these (signInOf), a dropped login's drop revokes exactly these
 * before its DROP ROLE (sql/ast.ts RevokeLoginGrants), each a pg_shdepend row DROP ROLE refuses (2BP01) while it
 * stands, and admission expects exactly these of every login (deploy/admission/roles.ts), so a grant added here is
 * granted, revoked and judged at once.
 */
export const loginDatabaseGrants = ["CONNECT", "TEMPORARY"] as const

/** The database the sign-in's session is in, as its block formats it into a statement (`%I`). */
const thisDatabase: Expr = valueCall("current_database", [])

/**
 * The sign-in of one login (SignInStep), concealed (DoStatement `concealing`): a password's verifier read from the
 * carrier and set, or an IAM or peer login's password cleared; its CONNECT and TEMPORARY on the database granted; then,
 * where the cluster has rds_iam (`rdsIam`), its membership in it as it signs in (rdsIamStatements).
 */
const signInOf = (step: SignInStep, rdsIam: boolean): DoStatement => {
	const role = lit.text(step.role, types.text)
	const membership = rdsIam ? rdsIamStatements(step) : []
	const set = formatted(
		signInStatements[step.by],
		step.by === "password" ? [role, { kind: "plVar", name: verifierVariable }] : [role]
	)
	const connect = formatted(`GRANT ${loginDatabaseGrants.join(", ")} ON DATABASE %I TO %I`, [
		thisDatabase,
		role
	])
	const body: NonEmptyReadonlyArray<DoStatement> =
		step.by === "password"
			? [verifierRead(step.role), set, connect, ...membership]
			: [set, connect, ...membership]
	return { kind: "concealing", doing: `signing in ${step.role}`, body }
}

/**
 * The DO block that closes the database to PUBLIC, then signs every login of `steps` in (signInOf), each in turn, in
 * the transaction of the carrier its passwords' verifiers were copied into; `rdsIam` whether the cluster has Amazon
 * RDS's rds_iam. PUBLIC holds neither CONNECT nor TEMPORARY on the database, which PostgreSQL gives it on every
 * database it makes, so a login reaches only the databases whose installations it is a login of, each by the CONNECT its
 * sign-in grants it there. Every login holds TEMPORARY there too, by the same grant, and no theory role does
 * (deploy/admission/roles.ts privilegeFamilies): a login makes its session's COPY stages, as itself, before a call
 * enters a role (StageStatement); whether a call stages is decided call by call from its inputs, so every login that
 * serves a write of a relation input may, and a sign-in reads no program, only its logins. TEMPORARY gives a login
 * objects of its own session's temporary schema alone, dropped as the session ends (PostgreSQL 19 namespace.c
 * InitTempTableNamespace, RemoveTempRelationsCallback): nothing another session reads, and no schema object.
 */
export const signInBlock = (steps: ReadonlyArray<SignInStep>, rdsIam: boolean): DoBlock => ({
	kind: "do",
	declare: [
		{ name: verifierVariable, type: types.text },
		{ name: memberVariable, type: types.boolean }
	],
	body: [
		formatted("REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC", [thisDatabase]),
		...steps.map((step) => signInOf(step, rdsIam))
	]
})

/**
 * What a table's rows are to VACUUM (Vacuum): `immutable`, an immutable relation's, whose rows no write updates or
 * deletes once committed, so freezing them as they are vacuumed is the one freeze they ever need; `mutable`, every
 * other table's, whose rows a later write may update or delete, left to freeze as autovacuum finds them.
 */
export type TableRows = "immutable" | "mutable"

/**
 * VACUUM (ANALYZE, SKIP_DATABASE_STATS) of one table, `table`, with FREEZE where its rows are immutable, sent alone
 * outside a transaction block (VACUUM refuses one, vacuum.c ExecVacuum), so PostgreSQL commits it and ends its SHARE
 * UPDATE EXCLUSIVE lock as it ends (adapter/migrate/statistics.ts vacuumAnalyzeTargets): one table's lock at a time,
 * which no write conflicts with. SKIP_DATABASE_STATS leaves pg_database.datfrozenxid to the run's one DatabaseStats,
 * since each VACUUM command otherwise scans the whole of pg_class again (vacuum.c vac_update_datfrozenxid).
 */
export interface Vacuum {
	readonly kind: "vacuum"
	readonly table: ObjectName
	readonly rows: TableRows
}

/**
 * VACUUM (ONLY_DATABASE_STATS): pg_database.datfrozenxid stated from every table's relfrozenxid, and pg_xact truncated
 * where it may be (vacuum.c vac_update_datfrozenxid), once after a run of Vacuums that skipped it.
 */
export interface DatabaseStats {
	readonly kind: "databaseStats"
}

/**
 * REINDEX TABLE of one table, `table`: every index of it and of its TOAST table rebuilt from its rows, each under its
 * own name and oid with its definition unchanged, a fresh B-tree's leaves packed to its fillfactor (index.c
 * reindex_relation, reindex_index). Plain, not CONCURRENTLY: it holds SHARE on the table, which refuses every write, and
 * ACCESS EXCLUSIVE on each index it rebuilt until it commits, which refuses every read that plans over the table; and it
 * rebuilds an exclusion constraint's index, which CONCURRENTLY skips with a warning (indexcmds.c
 * ReindexRelationConcurrently), leaving it as the load left it. It runs alone, so it commits and ends its locks before
 * the next table's (adapter/migrate/reindex.ts reindexTargets).
 */
export interface Reindex {
	readonly kind: "reindex"
	readonly table: ObjectName
}

/** Every statement of the catalog language: what sql/emit.ts emitCatalog emits. */
export type CatalogStatement =
	| CatalogSelect
	| SetClosedSearchPath
	| CatalogBlock
	| UninstallStatement
	| DatabaseStatement
	| SignInStatement
	| StageStatement
	| Listen
	| Vacuum
	| DatabaseStats
	| Reindex

/** A pg_catalog type, not an array. */
export const catalogType = (name: CatalogTypeName): CatalogCast => ({ name, array: false })

/** The array of a pg_catalog type. */
export const catalogArray = (name: CatalogTypeName): CatalogCast => ({ name, array: true })

/** A FROM item and the columns of the alias it introduces. */
export interface CatalogSource {
	readonly item: CatalogFrom
	readonly col: (column: string) => CatalogExpr
}

const source = (item: CatalogFrom, alias: string): CatalogSource => ({
	item,
	col: (column) => ({ kind: "column", from: alias, column })
})

/** A pg_catalog relation under `alias`. */
export const from = (relation: CatalogRelation, alias: string): CatalogSource =>
	source({ kind: "catalog", relation, alias }, alias)

/** A schema object, by its qualified name, under `alias`. */
export const fromObject = (name: ObjectName, alias: string): CatalogSource =>
	source({ kind: "object", name, alias }, alias)

/** A CTE of the read under `alias`. */
export const fromCte = (name: string, alias: string): CatalogSource =>
	source({ kind: "cte", name, alias }, alias)

/** A function's rows under `alias`, its columns named, LATERAL or not. */
export const fromFunction = (
	call: CatalogCall,
	alias: string,
	columns: NonEmptyReadonlyArray<string>,
	lateral: boolean
): CatalogSource => source({ kind: "function", call, alias, columns, lateral }, alias)

/** ROWS FROM (<calls>) under `alias`, its columns named. */
export const fromRows = (
	calls: NonEmptyReadonlyArray<CatalogCall>,
	alias: string,
	columns: NonEmptyReadonlyArray<string>
): CatalogSource => source({ kind: "rowsFrom", calls, alias, columns }, alias)

/** (VALUES <rows>) under `alias`, its columns named. */
export const fromValues = (
	rows: NonEmptyReadonlyArray<NonEmptyReadonlyArray<CatalogExpr>>,
	alias: string,
	columns: NonEmptyReadonlyArray<string>
): CatalogSource => source({ kind: "values", rows, alias, columns }, alias)

export const join = (left: CatalogFrom, right: CatalogFrom, on: CatalogExpr): CatalogFrom => ({
	kind: "join",
	left,
	right,
	on
})

/**
 * `rows` joined to the namespace `n` its catalog rows lie in, `namespace` the column naming it (relnamespace,
 * typnamespace, pronamespace, ...): the one join of a namespaced catalog row and its pg_namespace row, which every
 * catalog read that names a schema reads through.
 */
export const inNamespace = (
	rows: CatalogFrom,
	n: CatalogSource,
	namespace: CatalogExpr
): CatalogFrom => join(rows, n.item, eq(n.col("oid"), namespace))

/**
 * A catalog whose rows a namespace's dependencies reach (namespaceMemberCte): pg_class's every relation but an index, a
 * composite type's relation and a TOAST table (heap.c heap_create_with_catalog); pg_type's every type but a dependent
 * one, an implicit array or a relation's row type, a multirange among those reached (pg_type.c
 * GenerateTypeDependencies); pg_proc's every function (pg_proc.c ProcedureCreate); pg_statistic_ext's every statistics
 * object (statscmds.c CreateStatistics).
 */
export type NamespacedCatalog = "pg_class" | "pg_type" | "pg_proc" | "pg_statistic_ext"

/**
 * The oids of the namespaces `names` (a text[]) names, each name quoted and resolved by to_regnamespace, a lookup of
 * the namespace's syscache by its name, never a scan of pg_namespace, NULL for a name no namespace holds, which no
 * oid equals. A plan cannot know them before it runs (an InitPlan), so a read keyed by them is estimated by the column's
 * average: a read of one schema states its oid itself (namespaceOid), which a custom plan estimates by the schema's own
 * count.
 */
export const namespacesNamed = (names: CatalogExpr): CatalogExpr => {
	const u = fromFunction(catalogCall("unnest", [names]), "u", ["name"], false)
	return arrayRead(
		query(
			[cast(catalogCall("to_regnamespace", [catalogCall("quote_ident", [u.col("name")])]), "oid")],
			[u.item],
			[]
		)
	)
}

/**
 * The oid of the namespace `name` names, NULL for none (to_regnamespace), as a one-element array: a stable call of a
 * parameter, which a custom plan folds to the oid itself to estimate by (clauses.c estimate_expression_value), so the
 * planner reads the schema's own number of dependencies from pg_depend's statistics, never the average of every
 * namespace's, the public schema of a database's thousands of objects among them.
 */
export const namespaceOid = (name: CatalogExpr): CatalogExpr =>
	array([cast(catalogCall("to_regnamespace", [name]), "oid")], "oid")

/**
 * The CTE `namespace_member(classid, objid)`: every object that lies in the namespaces of the oids `namespaces` (an
 * oid[]: namespacesNamed, namespaceOid), by the dependency PostgreSQL records of each on its namespace, read by
 * pg_depend_reference_index keyed by those oids: no index of pg_class, pg_type or pg_proc leads with the namespace
 * (each leads with the name), so a read of a namespace's objects by `relnamespace` scans the whole catalog, every
 * schema's objects; this one reads the namespaces' own. ALTER ... SET SCHEMA moves the dependency with the object
 * (pg_depend.c changeDependencyFor), so the objects are exactly the namespaces' of the kinds NamespacedCatalog names.
 * It states no catalog of its own, so no index but the reference index serves it: a catalog's equality would let a
 * plan read the dependencies of every object of that catalog by pg_depend_depender_index, the database's whole. A read
 * of namespaceMembers states it among its CTEs.
 */
export const namespaceMemberCte = (namespaces: CatalogExpr): CatalogCte => {
	const d = from("pg_depend", "d")
	return cte(
		"namespace_member",
		["classid", "objid"],
		query(
			[d.col("classid"), d.col("objid")],
			[d.item],
			[eq(d.col("refclassid"), catalogRegclass("pg_namespace")), any(d.col("refobjid"), namespaces)]
		)
	)
}

/**
 * The advice of namespaceMemberCte's read: pg_depend by pg_depend_reference_index, keyed by the namespaces' oids,
 * whatever the statistics say of them (contrib/pg_plan_advice/README, its section "Relation Identifiers":
 * `<alias>@<level>`, a CTE's level its name).
 */
export const namespaceMemberAdvice =
	"INDEX_SCAN(d@namespace_member pg_catalog.pg_depend_reference_index)"

/** The rows of `catalog` among the read's namespace members (namespaceMemberCte) under `alias`, each by its oid. */
export const namespaceMembers = (catalog: NamespacedCatalog, alias: string): CatalogSource => {
	const m = fromCte("namespace_member", `${alias}_member`)
	const o = from(catalog, alias)
	return {
		item: join(
			m.item,
			o.item,
			and([eq(m.col("classid"), catalogRegclass(catalog)), eq(o.col("oid"), m.col("objid"))])
		),
		col: o.col
	}
}

export const crossJoin = (left: CatalogFrom, right: CatalogFrom): CatalogFrom => ({
	kind: "crossJoin",
	left,
	right
})

/** The placeholder $<number>, cast to `type`. */
export const param = (number: number, type: CatalogTypeName): CatalogExpr => ({
	kind: "param",
	number,
	type: catalogType(type)
})

/** The placeholder $<number>, cast to the array of `type`. */
export const arrayParam = (number: number, type: CatalogTypeName): CatalogExpr => ({
	kind: "param",
	number,
	type: catalogArray(type)
})

/** A literal of `type`. */
export const literal = (value: string | bigint | boolean, type: CatalogTypeName): CatalogExpr => ({
	kind: "literal",
	value,
	type: catalogType(type)
})

/** A text literal. */
export const text = (value: string): CatalogExpr => literal(value, "text")

/** NULL of `type`. */
export const nullOf = (type: CatalogTypeName): CatalogExpr => ({
	kind: "null",
	type: catalogType(type)
})

/** A "char" literal, a catalog's one-letter code. */
export const letter = (value: string): CatalogExpr => literal(value, "char")

/** Each of `values` as a "char" literal: a catalog's set of one-letter codes. */
export const letters = (
	values: NonEmptyReadonlyArray<string>
): NonEmptyReadonlyArray<CatalogExpr> => {
	const [first, ...rest] = values
	return [letter(first), ...rest.map(letter)]
}

export const bool = (value: boolean): CatalogExpr => literal(value, "boolean")

export const cast = (expr: CatalogExpr, type: CatalogTypeName): CatalogExpr => ({
	kind: "cast",
	expr,
	type: catalogType(type)
})

/** `expr::text`, the one type every value of a read arrives as. */
export const asText = (expr: CatalogExpr): CatalogExpr => cast(expr, "text")

export const catalogCall = (
	fn: CatalogFunction,
	args: ReadonlyArray<CatalogExpr>
): CatalogCall => ({
	kind: "call",
	fn,
	args
})

/**
 * The distinct texts `value` takes over the read's rows, ascending, joined by `separator`: `string_agg(DISTINCT value,
 * separator ORDER BY value)`. It aggregates a set, whatever the rows repeat, a catalog array that may hold an element
 * twice (pg_policy.polroles of `TO a, a`) included, and orders by the value itself, which DISTINCT requires.
 */
export const joinedSet = (value: CatalogExpr, separator: CatalogExpr): CatalogExpr => ({
	kind: "joinedSet",
	value,
	separator
})

export const countStar: CatalogExpr = { kind: "countStar" }

const compare =
	(op: CatalogComparison) =>
	(left: CatalogExpr, right: CatalogExpr): CatalogExpr => ({ kind: "compare", op, left, right })

export const eq = compare("=")
export const ne = compare("<>")
export const gt = compare(">")

export const distinctFrom = (left: CatalogExpr, right: CatalogExpr): CatalogExpr => ({
	kind: "distinctFrom",
	left,
	right
})

/** The parts joined by `||`. */
export const concat = (parts: NonEmptyReadonlyArray<CatalogExpr>): CatalogExpr => ({
	kind: "concat",
	parts
})

export const and = (args: NonEmptyReadonlyArray<CatalogExpr>): CatalogExpr => ({
	kind: "and",
	args
})
export const or = (args: NonEmptyReadonlyArray<CatalogExpr>): CatalogExpr => ({ kind: "or", args })
export const not = (expr: CatalogExpr): CatalogExpr => ({ kind: "not", expr })

export const inList = (
	expr: CatalogExpr,
	list: NonEmptyReadonlyArray<CatalogExpr>
): CatalogExpr => ({
	kind: "in",
	expr,
	list,
	not: false
})

export const notInList = (
	expr: CatalogExpr,
	list: NonEmptyReadonlyArray<CatalogExpr>
): CatalogExpr => ({ kind: "in", expr, list, not: true })

/** `expr = ANY (array)`. */
export const any = (expr: CatalogExpr, array: CatalogExpr): CatalogExpr => ({
	kind: "any",
	expr,
	array
})

export const exists = (query: CatalogSelect): CatalogExpr => ({ kind: "exists", query, not: false })
export const notExists = (query: CatalogSelect): CatalogExpr => ({
	kind: "exists",
	query,
	not: true
})

/** A scalar subquery: its one value, or NULL for no row. */
export const scalar = (query: CatalogSelect): CatalogExpr => ({ kind: "scalar", query })

/**
 * The names of one statement's pinned scalar reads (pinnedScalar), `scalar_<n>` for the nth it mints, so no two levels
 * of the statement share a name, which PostgreSQL would make unique by a suffix of its own that no advice names
 * (planner.c choose_plan_name). A statement mints its levels from one Levels of its own.
 */
export interface Levels {
	readonly mint: () => string
}

/** A statement's Levels, none minted yet. */
export const levels = (): Levels => {
	let minted = 0
	return {
		mint: () => {
			minted += 1
			return `scalar_${String(minted)}`
		}
	}
}

/**
 * A scalar read of one arm and its plan (PinnedArm), its one value or NULL for no row, at a level of its own that
 * `names` mints: a level PostgreSQL numbers itself (`expr_N`, choose_plan_name) is numbered in the order it plans the
 * statement's sublinks, which no read states, so advice cannot name it and the planner would choose its scans by the
 * catalogs' statistics. A read whose arms are pinned reads every sublink of a catalog so (armAdvice).
 */
export const pinnedScalar = (names: Levels, core: CatalogCore, armPlan: ArmPlan): CatalogExpr => ({
	kind: "pinnedScalar",
	level: names.mint(),
	arm: pinned(core, armPlan)
})

/** ARRAY(<query>): the values `query`, a read of one column, reads, as an array. */
export const arrayRead = (query: CatalogSelect): CatalogExpr => ({ kind: "arrayRead", query })

/** CASE WHEN ... ELSE `otherwise` END. */
export const caseWhen = (
	whens: NonEmptyReadonlyArray<{ readonly when: CatalogExpr; readonly result: CatalogExpr }>,
	otherwise: CatalogExpr
): CatalogExpr => ({ kind: "case", whens, else: otherwise })

/** CASE <operand> WHEN ... ELSE `otherwise` END. */
export const caseOf = (
	operand: CatalogExpr,
	whens: NonEmptyReadonlyArray<{ readonly when: CatalogExpr; readonly result: CatalogExpr }>,
	otherwise: CatalogExpr
): CatalogExpr => ({ kind: "simpleCase", operand, whens, else: otherwise })

/** CASE WHEN ... END, NULL where no WHEN holds. */
export const caseWhenOrNull = (
	whens: NonEmptyReadonlyArray<{ readonly when: CatalogExpr; readonly result: CatalogExpr }>
): CatalogExpr => ({ kind: "caseOrNull", whens })

/** CASE <operand> WHEN ... END, NULL where no WHEN matches. */
export const caseOfOrNull = (
	operand: CatalogExpr,
	whens: NonEmptyReadonlyArray<{ readonly when: CatalogExpr; readonly result: CatalogExpr }>
): CatalogExpr => ({ kind: "simpleCaseOrNull", operand, whens })

export const coalesce = (args: NonEmptyReadonlyArray<CatalogExpr>): CatalogExpr => ({
	kind: "coalesce",
	args
})

/** ARRAY[<items>] as the array of `type`. */
export const array = (items: ReadonlyArray<CatalogExpr>, type: CatalogTypeName): CatalogExpr => ({
	kind: "array",
	items,
	type: catalogType(type)
})

export const collateC = (expr: CatalogExpr): CatalogExpr => ({ kind: "collateC", expr })

export const currentUser: CatalogExpr = { kind: "currentUser" }

/** A relation as a regclass value. */
export const regclass = (relation: ObjectName): CatalogExpr => ({ kind: "regclass", relation })

/** `left` minus `right`, `left` plus `right`, `left` times `right`: integer arithmetic of catalog values. */
export const minus = (left: CatalogExpr, right: CatalogExpr): CatalogExpr => ({
	kind: "arithmetic",
	op: "-",
	left,
	right
})
export const plus = (left: CatalogExpr, right: CatalogExpr): CatalogExpr => ({
	kind: "arithmetic",
	op: "+",
	left,
	right
})
export const times = (left: CatalogExpr, right: CatalogExpr): CatalogExpr => ({
	kind: "arithmetic",
	op: "*",
	left,
	right
})

/** A pg_catalog relation as a regclass value. */
export const catalogRegclass = (relation: CatalogRelation): CatalogExpr =>
	regclass({ schema: "pg_catalog", name: relation })

/**
 * SELECT <targets> [FROM <from>] [WHERE <where>]: no GROUP BY, HAVING, ORDER BY or LIMIT, `where` the WHERE's
 * conjuncts. A caller that needs one spreads the core and states it.
 */
export const catalogCore = (
	targets: NonEmptyReadonlyArray<CatalogExpr>,
	items: ReadonlyArray<CatalogFrom>,
	where: ReadonlyArray<CatalogExpr>
): CatalogCore => ({
	targets,
	from: items,
	where,
	groupBy: [],
	having: [],
	orderBy: [],
	limit: undefined
})

/** The UNION of `arms`, with no CTE. */
export const union = (arms: NonEmptyReadonlyArray<CatalogCore>): CatalogSelect => ({
	kind: "catalogSelect",
	with: [],
	arms
})

/** A read of one arm, with no CTE. */
export const select = (arm: CatalogCore): CatalogSelect => union([arm])

/** SELECT <targets> [FROM <from>] [WHERE <where>] as a read, `where` the WHERE's conjuncts. */
export const query = (
	targets: NonEmptyReadonlyArray<CatalogExpr>,
	items: ReadonlyArray<CatalogFrom>,
	where: ReadonlyArray<CatalogExpr>
): CatalogSelect => select(catalogCore(targets, items, where))

/** A CTE of its name, its columns and its query. */
export const cte = (
	name: string,
	columns: NonEmptyReadonlyArray<string>,
	body: CatalogSelect
): CatalogCte => ({ name, columns, query: body })

/** `body` under the CTEs `ctes`, in order. */
export const withCtes = (
	ctes: NonEmptyReadonlyArray<CatalogCte>,
	body: CatalogSelect
): CatalogSelect => ({
	...body,
	with: ctes
})

/** SELECT 1 FROM <from> WHERE <where>: the read an EXISTS tests. */
export const anyRow = (items: ReadonlyArray<CatalogFrom>, where: CatalogExpr): CatalogSelect =>
	query([literal(1n, "integer")], items, [where])

/** The current database's oid, at a level `names` mints. */
export const currentDatabaseOid = (names: Levels): CatalogExpr => {
	const b = from("pg_database", "b")
	return pinnedScalar(
		names,
		catalogCore(
			[b.col("oid")],
			[b.item],
			[eq(b.col("datname"), catalogCall("current_database", []))]
		),
		plan(["b"], [["b", "pg_database_datname_index"]])
	)
}

/** The oid of the role named by `name`, NULL when there is none. */
export const roleOid = (name: CatalogExpr): CatalogExpr => {
	const r = from("pg_roles", "r")
	return scalar(query([r.col("oid")], [r.item], [eq(r.col("rolname"), name)]))
}

/** The statement that sets the closed search path for the rest of the transaction. */
export const setClosedSearchPath: SetClosedSearchPath = { kind: "setClosedSearchPath" }

/**
 * An advisory lock grizzle takes, by what it serializes: the writes of a catalog row every installation in the database
 * may write, so concurrent installations into one database write each such row one at a time (databaseLock); the apply
 * of one installation's migrations, by its key, so two applies of the installation never interleave their files and
 * applies of two installations never wait on one another (adapter/migrate/apply.ts); or
 * the leadership
 * of an installation's live source, by its name (core/identity.ts identity.liveSource), session-level on the decoder's
 * connection, so one process at a time reads its slot (program/live.ts). Each lives in the
 * database's one bigint key space, which the application's own locks share, so its key is grizzle's by derivation from
 * its name (advisoryKey), never a chosen number, and is known on the host before any statement is sent: every statement
 * that takes or releases one prints its key as a literal.
 */
export type AdvisoryLock =
	| { readonly kind: "database" }
	| { readonly kind: "apply"; readonly key: InstallationKey }
	| { readonly kind: "live"; readonly source: string }

/**
 * The name of an advisory lock in grizzle's own namespace, whose digest is its key: one name per lock, since an apply
 * lock's name ends in `apply ` and its installation's key, a live lock's in `live ` and its source's, and the database's in
 * neither.
 */
const advisoryLockName = (lock: AdvisoryLock): string => {
	switch (lock.kind) {
		case "database":
			return "grizzle advisory lock: database"
		case "apply":
			return `grizzle advisory lock: apply ${lock.key}`
		case "live":
			return `grizzle advisory lock: live ${lock.source}`
	}
}

/**
 * The bytes of an advisory lock key, a PostgreSQL bigint, which pg_advisory_xact_lock, pg_try_advisory_lock and
 * pg_advisory_unlock take.
 *
 * @formatConstant PostgreSQL's bigint: a signed integer of 8 bytes
 */
const advisoryKeyBytes = 8

/**
 * The key of an advisory lock: the first advisoryKeyBytes bytes of the SHA-256 of its name (advisoryLockName,
 * core/sha256.ts), two hex digits each, read big-endian and wrapped to a signed integer of 8 * advisoryKeyBytes bits,
 * bigint's range. Another lock, grizzle's or the application's, meets it only by a collision of those 64 bits.
 */
export const advisoryKey = (lock: AdvisoryLock): bigint =>
	BigInt.asIntN(
		8 * advisoryKeyBytes,
		BigInt(`0x${sha256Hex(wellFormed(advisoryLockName(lock))).slice(0, 2 * advisoryKeyBytes)}`)
	)

/**
 * How the migration identity gives the installation's decoder login its replication right: the REPLICATION attribute,
 * which a superuser or a role holding it may give; or, on Amazon RDS, where no customer role holds it, a membership in
 * rds_replication, inherited and never SET, which a role holding ADMIN on rds_replication may give.
 */
export type ReplicationGrant = "attribute" | "rdsReplication"

/**
 * What the migration identity may give the decoder login, as its survey reads its own privileges: a ReplicationGrant,
 * the REPLICATION attribute where it may give that, or `neither`.
 */
export type ReplicationGiven = ReplicationGrant | "neither"

/**
 * Whether the role of the pg_roles row `role` holds the replication right (ReplicationGrant): the REPLICATION attribute,
 * or a membership in rds_replication, read through pg_auth_members `m` and the granted role's pg_roles row `g`. The one
 * reading of the right, which a role's admission (adapter/admission/roles.ts) and the migration's check that the
 * decoder login holds it (adapter/migrate/live.ts) read.
 */
export const holdsReplicationRight = (role: CatalogSource): CatalogExpr => {
	const m = from("pg_auth_members", "m")
	const g = from("pg_roles", "g")
	return or([
		role.col("rolreplication"),
		exists(
			query(
				[bool(true)],
				[join(m.item, g.item, eq(g.col("oid"), m.col("roleid")))],
				[
					eq(m.col("member"), role.col("oid")),
					eq(g.col("rolname"), literal("rds_replication", "name"))
				]
			)
		)
	])
}

/** The statement `grant` gives the decoder login by, its role quoted by format (`%I`). */
const replicationStatement: { readonly [G in ReplicationGrant]: string } = {
	attribute: "ALTER ROLE %I REPLICATION",
	rdsReplication: "GRANT rds_replication TO %I WITH INHERIT TRUE, SET FALSE"
}

/** The variable the replication right's block reads whether the decoder login holds it into. */
const heldVariable = "held"

/**
 * What the replication right's block runs where the decoder login holds no right: the statement `given` gives it by,
 * the role quoted as an identifier by format, or, where the migration identity may give neither, the refusal, 42501.
 */
const replicationGiving = (role: string, given: ReplicationGiven): DoStatement =>
	given === "neither"
		? {
				kind: "raise",
				message:
					"the decoder login holds no replication right, and the migration identity may give it neither",
				using: [{ option: "ERRCODE", value: lit.text(sqlstates.insufficientPrivilege, types.text) }]
			}
		: {
				kind: "execute",
				command: {
					kind: "formatted",
					text: valueCall("format", [
						lit.text(replicationStatement[given], types.text),
						lit.text(role, types.text)
					])
				},
				into: undefined,
				using: []
			}

/**
 * The DO block that gives the decoder login `role`, named as its installation's role space names it, its replication
 * right where it holds none (holdsReplicationRight), read as the block runs, once every file of its migration
 * committed, so a decoder login a folder of the same apply dropped and made again is read as it stands then: what
 * `given` gives (replicationGiving), nothing where the right is held.
 */
export const replicationRightBlock = (role: string, given: ReplicationGiven): DoBlock => {
	const r = from("pg_roles", "r")
	return {
		kind: "do",
		declare: [{ name: heldVariable, type: types.boolean }],
		body: [
			{
				kind: "selectInto",
				query: catalogCore(
					[
						exists(
							query(
								[bool(true)],
								[r.item],
								[eq(r.col("rolname"), literal(role, "name")), holdsReplicationRight(r)]
							)
						)
					],
					[],
					[]
				),
				into: [heldVariable]
			},
			{
				kind: "if",
				branches: [
					{
						condition: valueNot({ kind: "plVar", name: heldVariable }),
						body: [replicationGiving(role, given)]
					}
				],
				else: []
			}
		]
	}
}

/** How an immutability guard fires, by what it fires on: its timing and events, and its level. */
const guardFirings: {
	readonly [O in GuardFiring]: { readonly events: string; readonly level: "ROW" | "STATEMENT" }
} = {
	rows: { events: "BEFORE UPDATE OR DELETE", level: "ROW" },
	truncate: { events: "BEFORE TRUNCATE", level: "STATEMENT" }
}

/**
 * The CREATE TRIGGER of an immutability guard firing on `on`, its name, table and function as given, in its three
 * clauses: the one spelling of a guard, which the guard's own statement prints with its names quoted (sql/print.ts
 * createImmutableGuardTrigger) and a bracket's `reguard` formats with each read from the catalog (guardBracketBlock), so
 * a guard created again fires as the closed rule created it.
 */
export const guardTriggerClauses = (
	on: GuardFiring,
	name: string,
	table: string,
	fn: string
): readonly [string, string, string] => {
	const firing = guardFirings[on]
	return [
		`CREATE TRIGGER ${name}`,
		`${firing.events} ON ${table}`,
		`FOR EACH ${firing.level} EXECUTE FUNCTION ${fn}()`
	]
}

/**
 * The transaction's own setting a bracket's `unguard` records the guards it dropped in, and its `reguard` reads, one for
 * each kind of scope (GuardScope): a draft brackets its data steps by their tables (deploy/diff/diff.ts unguard), the
 * runner a person's data step by the installation's schemas (physical/ddl/immutable.ts dataStepBracket), and a
 * reviewer's statement the draft brackets nowhere stands inside the draft's bracket where it is written after the
 * draft's lifting. Each bracket keeps its own record, so the one inside finds the guards the one outside dropped gone,
 * records none and creates none again, and leaves the outer one's record whole for its own `reguard`.
 */
const guardsSetting: { readonly [K in GuardScope["kind"]]: string } = {
	tables: "grizzle.guards",
	schemas: "grizzle.step_guards"
}

/** A text a DO block's PL/pgSQL variable holds. */
const textVariable = (name: string): PlDeclaration => ({ name, type: types.text })

/** EXECUTE of the text the variable `name` holds. */
const executeVariable = (name: string): DoStatement => ({
	kind: "execute",
	command: { kind: "formatted", text: { kind: "plVar", name } },
	into: undefined,
	using: []
})

/**
 * The texts of `value` over a read's rows, distinct and ascending, joined by `separator`, or `none` over no row: each
 * command a bracket's side runs, as one text EXECUTE runs, `SELECT` doing nothing where it runs none.
 */
const joinedOr = (value: CatalogExpr, separator: string, none: string): CatalogExpr =>
	coalesce([joinedSet(value, text(separator)), text(none)])

/**
 * The DO block that gives the database `copy`, a copy of `template` (DatabaseSource `copy`), its template's grants on
 * the database, which CREATE DATABASE leaves at PostgreSQL's default: every privilege on `copy` revoked from PUBLIC,
 * then each grant on `template` but its owner's, PUBLIC's among them, PostgreSQL's default for a template whose ACL was
 * never changed (acldefault), granted on `copy` by one EXECUTE of the GRANTs it formats, each name an identifier
 * (`%I`), `SELECT` where it holds none. So a copy of an installed database holds the CONNECT each of its logins holds
 * and PUBLIC none, as migrate's sign-in left its template (signInBlock).
 */
export const databaseAccessCopied = (template: string, copy: string): DoBlock => {
	const d = from("pg_database", "d")
	const x = fromFunction(
		catalogCall("aclexplode", [
			coalesce([d.col("datacl"), catalogCall("acldefault", [letter("d"), d.col("datdba")])])
		]),
		"x",
		["grantor", "grantee", "privilege_type", "is_grantable"],
		true
	)
	const grantee = caseWhen(
		[{ when: eq(x.col("grantee"), literal(0n, "oid")), result: text("PUBLIC") }],
		catalogCall("quote_ident", [asText(catalogCall("pg_get_userbyid", [x.col("grantee")]))])
	)
	return {
		kind: "do",
		declare: [textVariable("granting")],
		body: [
			formatted("REVOKE ALL ON DATABASE %I FROM PUBLIC", [lit.text(copy, types.text)]),
			{
				kind: "selectInto",
				query: catalogCore(
					[
						joinedOr(
							catalogCall("format", [
								text("GRANT %s ON DATABASE %I TO %s"),
								x.col("privilege_type"),
								text(copy),
								grantee
							]),
							"; ",
							"SELECT"
						)
					],
					[crossJoin(d.item, x.item)],
					[
						eq(d.col("datname"), literal(template, "name")),
						not(eq(x.col("grantee"), d.col("datdba")))
					]
				),
				into: ["granting"]
			},
			executeVariable("granting")
		]
	}
}

/**
 * The DO block of one side of a guard bracket (sql/ast.ts GuardBracket), over the catalog alone. `unguard` reads every
 * trigger of a table in scope whose name is a guard's, its table, namespace and name, and in one SELECT both records
 * them, `<table oid>:<function oid>:<name>` each, joined by commas, in the transaction's own setting of its scope's
 * kind (guardsSetting, `set_config(..., true)`, which the transaction's end discards), and spells the DROP TRIGGER of
 * each, which it then
 * EXECUTEs. `reguard` reads the setting back, joins each record to the table and the function of its oids where both
 * still stand, and EXECUTEs the CREATE TRIGGER of each by its name's firing (guardTriggerClauses), every name formatted
 * as an identifier (`%I`). Nothing in either names an installation's object but the scope's tables or schemas, so a
 * migration's data step and a test's reset of a closed relation bracket themselves by the one block. A `reguard` with no
 * `unguard` before it in the session reads no setting, which PostgreSQL refuses (42704), and one run twice creates each
 * guard over itself, which it refuses too (42710).
 */
export const guardBracketBlock = (bracket: GuardBracket): DoBlock => {
	const c = from("pg_class", "c")
	const n = from("pg_namespace", "n")
	const names = array(
		bracket.guards.map((g) => literal(g.name, "name")),
		"name"
	)
	switch (bracket.side) {
		case "unguard": {
			const g = from("pg_trigger", "g")
			const scope =
				bracket.scope.kind === "tables"
					? any(g.col("tgrelid"), array(bracket.scope.tables.map(regclass), "regclass"))
					: any(
							n.col("nspname"),
							array(
								bracket.scope.schemas.map((schema) => literal(schema, "name")),
								"name"
							)
						)
			return {
				kind: "do",
				declare: [textVariable("recorded"), textVariable("dropping")],
				body: [
					{
						kind: "selectInto",
						query: catalogCore(
							[
								catalogCall("set_config", [
									text(guardsSetting[bracket.scope.kind]),
									joinedOr(
										catalogCall("concat_ws", [
											text(":"),
											asText(g.col("tgrelid")),
											asText(g.col("tgfoid")),
											asText(g.col("tgname"))
										]),
										",",
										""
									),
									bool(true)
								]),
								joinedOr(
									catalogCall("format", [
										text("DROP TRIGGER %I ON %I.%I"),
										g.col("tgname"),
										n.col("nspname"),
										c.col("relname")
									]),
									"; ",
									"SELECT"
								)
							],
							[
								inNamespace(
									join(g.item, c.item, eq(c.col("oid"), g.col("tgrelid"))),
									n,
									c.col("relnamespace")
								)
							],
							[any(g.col("tgname"), names), scope]
						),
						into: ["recorded", "dropping"]
					},
					executeVariable("dropping")
				]
			}
		}
		case "reguard": {
			const r = fromFunction(
				catalogCall("unnest", [
					catalogCall("string_to_array", [
						catalogCall("current_setting", [text(guardsSetting[bracket.scope.kind])]),
						text(",")
					])
				]),
				"r",
				["guard"],
				false
			)
			const p = from("pg_proc", "p")
			const pn = from("pg_namespace", "pn")
			const part = (position: bigint): CatalogExpr =>
				catalogCall("split_part", [r.col("guard"), text(":"), literal(position, "integer")])
			/** Each guard's CREATE TRIGGER, its names formatted: the last guard's the ELSE of a CASE over the others' names,
			 * since the setting records no name but the guards', so the CASE yields a command for every one it reads. */
			const command = (g: (typeof bracket.guards)[number]) =>
				text(guardTriggerClauses(g.on, "%I", "%I.%I", "%I.%I").join(" "))
			const last = lastNonEmpty(bracket.guards)
			const earlier = bracket.guards.slice(0, -1)
			const commanded = isNonEmpty(earlier)
				? caseOf(
						part(3n),
						mapNonEmpty(earlier, (g) => ({ when: text(g.name), result: command(g) })),
						command(last)
					)
				: command(last)
			return {
				kind: "do",
				declare: [textVariable("restoring")],
				body: [
					{
						kind: "selectInto",
						query: catalogCore(
							[
								joinedOr(
									catalogCall("format", [
										commanded,
										part(3n),
										n.col("nspname"),
										c.col("relname"),
										pn.col("nspname"),
										p.col("proname")
									]),
									"; ",
									"SELECT"
								)
							],
							[
								inNamespace(
									join(
										inNamespace(
											join(r.item, c.item, eq(c.col("oid"), cast(part(1n), "oid"))),
											n,
											c.col("relnamespace")
										),
										p.item,
										eq(p.col("oid"), cast(part(2n), "oid"))
									),
									pn,
									p.col("pronamespace")
								)
							],
							[]
						),
						into: ["restoring"]
					},
					executeVariable("restoring")
				]
			}
		}
	}
}

/** A transition trigger's event as CREATE TRIGGER spells it. */
export const transitionEventText: Readonly<Record<TransitionEvent, string>> = {
	insert: "INSERT",
	update: "UPDATE",
	delete: "DELETE"
}

/** A transition trigger's REFERENCING clause: the transition tables its event holds, each by its name. */
export const transitionReferences: Readonly<Record<TransitionEvent, string>> = {
	insert: `NEW TABLE AS ${quoteIdent(transitionTables.news)}`,
	update: `OLD TABLE AS ${quoteIdent(transitionTables.olds)} NEW TABLE AS ${quoteIdent(transitionTables.news)}`,
	delete: `OLD TABLE AS ${quoteIdent(transitionTables.olds)}`
}

/** The test of a trigger's table against a bracket's scope (GuardScope): its table among the scope's, or its
 * namespace among the scope's schemas. */
const inScope = (scope: GuardScope, table: CatalogExpr, namespace: CatalogExpr): CatalogExpr =>
	scope.kind === "tables"
		? any(table, array(scope.tables.map(regclass), "regclass"))
		: any(
				namespace,
				array(
					scope.schemas.map((schema) => literal(schema, "name")),
					"name"
				)
			)

/** `name` and `schema` as one qualified name, each part quoted as the printer quotes it (sql/print.ts
 * printObjectName), so a name a swap writes reads as the one the installation wrote. */
const quotedName = (schema: CatalogExpr, name: CatalogExpr): CatalogExpr => {
	const quoted = (part: CatalogExpr) => catalogCall("replace", [part, text('"'), text('""')])
	return catalogCall("concat_ws", [
		text(""),
		text('"'),
		quoted(schema),
		text('"."'),
		quoted(name),
		text('"')
	])
}

/**
 * The DO block of a retired table's drop (sql/ast.ts DropRetiredTable): its rows counted into `held`, as text; where
 * the count is not 0, RAISE EXCEPTION with SQLSTATE 55Z07 (sqlstates.grizzleRetiredRows), its CONSTRAINT the table's
 * name and its DETAIL the count, before anything is dropped; else its DROP TABLE, EXECUTEd. The block names no
 * installation's object but the table.
 */
export const retiredDropBlock = (d: DropRetiredTable): DoBlock => {
	const r = fromObject(d.table, "r")
	const held = "held"
	const name = `${d.table.schema}.${d.table.name}`
	return {
		kind: "do",
		declare: [textVariable(held)],
		body: [
			{
				kind: "selectInto",
				query: catalogCore([cast(countStar, "text")], [r.item], []),
				into: [held]
			},
			{
				kind: "if",
				branches: [
					{
						condition: valueBinary("<>", { kind: "plVar", name: held }, lit.text("0", types.text)),
						body: [
							{
								kind: "raise",
								message: `grizzle refused the drop of the retired table ${name}: it holds rows`,
								using: [
									{ option: "ERRCODE", value: lit.text(sqlstates.grizzleRetiredRows, types.text) },
									{ option: "CONSTRAINT", value: lit.text(name, types.text) },
									{ option: "DETAIL", value: { kind: "plVar", name: held } }
								]
							}
						]
					}
				],
				else: []
			},
			{
				kind: "execute",
				command: {
					kind: "formatted",
					text: lit.text(`DROP TABLE ${quoteIdent(d.table.schema)}.${quoteIdent(d.table.name)}`, types.text)
				},
				into: undefined,
				using: []
			}
		]
	}
}

/**
 * The DO block of the crossing's end of the installation's other sessions (sql/ast.ts TerminateLogins): `doomed`, the
 * backends of this database but its own whose role may take the fence of `ledger` (SELECT on it, a login, no superuser,
 * not its owner), counted into `matched`; each terminated, waited for up to the session's lock_timeout
 * (pg_terminate_backend(pid, timeout), true once it exited), those that exited counted into `ended`, the termination
 * inside a CASE so no other backend is ever signalled; `ended` set session-wide as `grizzle.terminated`; and where any
 * still runs, RAISE 55Z08 (sqlstates.grizzleSurvivors), DETAIL the count, before the COMMIT.
 */
export const terminateLoginsBlock = (t: TerminateLogins): DoBlock => {
	const a = from("pg_stat_activity", "a")
	const r = from("pg_roles", "r")
	const c = from("pg_class", "c")
	const n = from("pg_namespace", "n")
	const st = from("pg_settings", "s")
	const db = from("pg_database", "d")
	const roles = scalar(
		query(
			[r.col("oid")],
			[r.item, c.item, n.item],
			[
				eq(c.col("relnamespace"), n.col("oid")),
				eq(n.col("nspname"), text(t.ledger.schema)),
				eq(c.col("relname"), text(t.ledger.name)),
				eq(r.col("rolcanlogin"), bool(true)),
				eq(r.col("rolsuper"), bool(false)),
				ne(r.col("oid"), c.col("relowner")),
				eq(catalogCall("has_table_privilege", [r.col("oid"), c.col("oid"), text("SELECT")]), bool(true))
			]
		)
	)
	const here = scalar(
		query([db.col("oid")], [db.item], [eq(db.col("datname"), catalogCall("current_database", []))])
	)
	const doomed = and([
		any(a.col("usesysid"), roles),
		eq(a.col("datid"), here),
		ne(a.col("pid"), catalogCall("pg_backend_pid", []))
	])
	const timeout = cast(
		scalar(query([st.col("setting")], [st.item], [eq(st.col("name"), text("lock_timeout"))])),
		"bigint"
	)
	const ended = caseOf(
		doomed,
		[{ when: bool(true), result: catalogCall("pg_terminate_backend", [a.col("pid"), timeout]) }],
		bool(false)
	)
	const matched = "matched"
	const gone = "ended"
	return {
		kind: "do",
		declare: [textVariable(matched), textVariable(gone)],
		body: [
			{ kind: "selectInto", query: catalogCore([cast(countStar, "text")], [a.item], [doomed]), into: [matched] },
			{ kind: "selectInto", query: catalogCore([cast(countStar, "text")], [a.item], [ended]), into: [gone] },
			{
				kind: "perform",
				query: valueCore(
					[
						target(
							valueCall("set_config", [
								lit.text("grizzle.terminated", types.text),
								{ kind: "plVar", name: gone },
								lit.bool(false)
							])
						)
					],
					[],
					[]
				)
			},
			{
				kind: "if",
				branches: [
					{
						condition: valueBinary("<>", { kind: "plVar", name: matched }, { kind: "plVar", name: gone }),
						body: [
							{
								kind: "raise",
								message: "grizzle refused the crossing: a session of the installation's logins outlived its end",
								using: [
									{ option: "ERRCODE", value: lit.text(sqlstates.grizzleSurvivors, types.text) },
									{ option: "DETAIL", value: { kind: "plVar", name: matched } }
								]
							}
						]
					}
				],
				else: []
			}
		]
	}
}

/**
 * The DO block of a capture swap (sql/ast.ts SwapCaptures), over the catalog alone. It reads every trigger of a table in
 * scope whose name is one of `captures` and which holds one argument, its twin's name (sql/ast.ts TriggerTwin), and
 * spells, for each, its DROP TRIGGER, then its CREATE TRIGGER again under its name, firing on its event as every rule
 * capture fires (sql/print.ts createTransitionTrigger), over the function its argument names, its argument the function
 * it ran, quoted as the printer quotes it; it EXECUTEs them in one text. The same block run twice restores every trigger
 * it swapped, its function and its argument as the installation created them. Nothing in it names an installation's
 * object but the scope's tables or schemas.
 */
export const captureSwapBlock = (swap: SwapCaptures): DoBlock => {
	const g = from("pg_trigger", "g")
	const c = from("pg_class", "c")
	const n = from("pg_namespace", "n")
	const p = from("pg_proc", "p")
	const pn = from("pg_namespace", "pn")
	const names = array(
		swap.captures.map((x) => literal(x.name, "name")),
		"name"
	)
	/** Each capture's DROP TRIGGER and CREATE TRIGGER, its names formatted: the last capture's the ELSE of a CASE over
	 * the others' names, so the CASE yields a command for every trigger the read finds. */
	const command = (x: SwapCaptures["captures"][number]) =>
		text(
			`DROP TRIGGER %I ON %I.%I; CREATE TRIGGER %I AFTER ${transitionEventText[x.event]} ON %I.%I REFERENCING ${transitionReferences[x.event]} FOR EACH STATEMENT EXECUTE FUNCTION %s(%L)`
		)
	const last = lastNonEmpty(swap.captures)
	const earlier = swap.captures.slice(0, -1)
	const commanded = isNonEmpty(earlier)
		? caseOf(
				g.col("tgname"),
				mapNonEmpty(earlier, (x) => ({ when: literal(x.name, "name"), result: command(x) })),
				command(last)
			)
		: command(last)
	/** The trigger's one argument, its twin's name: the text before its terminating zero byte. */
	const twin = catalogCall("split_part", [
		catalogCall("encode", [g.col("tgargs"), text("escape")]),
		text("\\000"),
		literal(1n, "integer")
	])
	return {
		kind: "do",
		declare: [textVariable("swapping")],
		body: [
			{
				kind: "selectInto",
				query: catalogCore(
					[
						joinedOr(
							catalogCall("format", [
								commanded,
								g.col("tgname"),
								n.col("nspname"),
								c.col("relname"),
								g.col("tgname"),
								n.col("nspname"),
								c.col("relname"),
								twin,
								quotedName(pn.col("nspname"), p.col("proname"))
							]),
							"; ",
							"SELECT"
						)
					],
					[
						inNamespace(
							join(
								inNamespace(
									join(g.item, c.item, eq(c.col("oid"), g.col("tgrelid"))),
									n,
									c.col("relnamespace")
								),
								p.item,
								eq(p.col("oid"), g.col("tgfoid"))
							),
							pn,
							p.col("pronamespace")
						)
					],
					[
						any(g.col("tgname"), names),
						eq(g.col("tgnargs"), literal(1n, "integer")),
						inScope(swap.scope, g.col("tgrelid"), n.col("nspname"))
					]
				),
				into: ["swapping"]
			},
			executeVariable("swapping")
		]
	}
}

/**
 * The database lock, `SELECT pg_advisory_xact_lock(<key>)`, held to the end of the transaction: the statement the
 * printer emits ahead of every statement that writes a catalog row another installation in the same database writes
 * too (sql/print.ts databaseWide), and what uninstall's DROP OWNED takes before it. Two transactions that write such a
 * row at once fail: an update with XX000 (tuple concurrently updated), as two ALTER DEFAULT PRIVILEGES of one owner, two
 * GRANTs on one schema or two on the database do; an insert with 23505, as two CREATE EXTENSION IF NOT EXISTS of one
 * extension do on pg_extension_name_index. Behind the lock a second installation waits for the first to commit, then
 * reads the row the first wrote, because each such statement refreshes its catalog caches after the wait before it
 * reads the row (PostgreSQL 19): ALTER DEFAULT PRIVILEGES opens pg_default_acl, a lock its own close released
 * (src/backend/catalog/aclchk.c 1150, 1384; src/backend/access/common/relation.c 215-216), so the open takes it anew and
 * accepts the pending invalidations (src/backend/storage/lmgr/lmgr.c 134-138) before its syscache read (aclchk.c 1223);
 * a GRANT or REVOKE on a schema or the database reads its row by SearchSysCacheLocked1 (aclchk.c 2140), which accepts
 * them after locking the row's tuple (src/backend/utils/cache/syscache.c 362); CREATE EXTENSION reads pg_extension
 * through its syscache (src/backend/commands/extension.c 235, 2300), whose miss opens the catalog anew
 * (src/backend/utils/cache/catcache.c 1577, 1621); ALTER DATABASE SET locks the database first
 * (src/backend/commands/dbcommands.c 2664, src/backend/catalog/pg_shdepend.c 1215), which accepts them
 * (src/backend/storage/lmgr/lmgr.c 1102).
 */
export const databaseLock: Select = provedSelect(
	"oneRow",
	[
		target(
			valueCall("pg_advisory_xact_lock", [lit.int(advisoryKey({ kind: "database" }), types.bigint)])
		)
	],
	[],
	[]
)

/** A catalog index a pinned read probes (ArmPlan). */
export type CatalogIndex =
	| "pg_attrdef_adrelid_adnum_index"
	| "pg_attribute_relid_attnum_index"
	| "pg_class_oid_index"
	| "pg_class_relname_nsp_index"
	| "pg_collation_oid_index"
	| "pg_constraint_conrelid_contypid_conname_index"
	| "pg_constraint_contypid_index"
	| "pg_database_datname_index"
	| "pg_depend_depender_index"
	| "pg_index_indexrelid_index"
	| "pg_index_indrelid_index"
	| "pg_namespace_nspname_index"
	| "pg_namespace_oid_index"
	| "pg_policy_polrelid_polname_index"
	| "pg_proc_oid_index"
	| "pg_rewrite_rel_rulename_index"
	| "pg_sequence_seqrelid_index"
	| "pg_statistic_ext_oid_index"
	| "pg_trigger_tgrelid_tgname_index"
	| "pg_type_oid_index"

/**
 * The plan of one level of a catalog read, which its advice pins (armAdvice): its items in join order by alias, the
 * first driving and each after it on the inner side of a plain nested loop, and each catalog it reads by the index
 * that probes it, keyed by the row before it. A CTE's scan and a function's rows are items no index serves.
 */
export interface ArmPlan {
	readonly order: NonEmptyReadonlyArray<string>
	readonly probes: ReadonlyArray<readonly [string, CatalogIndex]>
}

export const plan = (
	order: NonEmptyReadonlyArray<string>,
	probes: ReadonlyArray<readonly [string, CatalogIndex]>
): ArmPlan => ({ order, probes })

/** A level of a catalog read and its plan, stated together, so no level is planned by statistics alone. */
export interface PinnedArm {
	readonly core: CatalogCore
	readonly plan: ArmPlan
}

export const pinned = (core: CatalogCore, armPlan: ArmPlan): PinnedArm => ({ core, plan: armPlan })

/**
 * The level of the `n`th arm of the UNIONs a statement plans, from 1: PostgreSQL plans each arm of a UNION apart and
 * names it `setop_<n>` in planning order, a CTE's arms before the query's (planner.c choose_plan_name).
 */
export const setopLevel = (n: number): string => `setop_${String(n)}`

/** A pinned scalar read (pinnedScalar). */
type PinnedScalar = Extract<CatalogExpr, { readonly kind: "pinnedScalar" }>

/** Whether a FROM item reads a relation of the catalogs, which only a pinned level's probe may read. */
const fromReadsCatalog = (item: CatalogFrom): boolean => {
	switch (item.kind) {
		case "catalog":
			return true
		case "object":
		case "cte":
		case "function":
		case "rowsFrom":
		case "values":
			return false
		case "join":
		case "crossJoin":
			return fromReadsCatalog(item.left) || fromReadsCatalog(item.right)
	}
}

/**
 * The pinned scalar reads of a sublink no plan pins, a level PostgreSQL numbers itself (`expr_N`) and no advice names:
 * it reads no relation of the catalogs (a CTE's rows, a function's), or it is an internal compiler error, its scans
 * chosen by the catalogs' statistics, a scan of every schema's rows among them; read it by pinnedScalar.
 */
const unpinnedSublinks = (kind: string, read: CatalogSelect): ReadonlyArray<PinnedScalar> => [
	...read.with.flatMap((c) => unpinnedSublinks(kind, c.query)),
	...read.arms.flatMap((arm) =>
		arm.from.some(fromReadsCatalog)
			? defect(
					`a pinned catalog read holds a ${kind} sublink reading a catalog no advice pins: read it by pinnedScalar`
				)
			: coreSublinks(arm)
	)
]

/** The pinned scalar reads a CASE's whens hold (sublinksOf), each when's before its result's. */
const whensSublinks = (
	whens: ReadonlyArray<{ readonly when: CatalogExpr; readonly result: CatalogExpr }>
): ReadonlyArray<PinnedScalar> =>
	whens.flatMap((w) => [...sublinksOf(w.when), ...sublinksOf(w.result)])

/**
 * The pinned scalar reads an expression holds (pinnedScalar), outermost first, each read apart at its own level, and
 * those of each sublink no plan pins (unpinnedSublinks).
 */
const sublinksOf = (e: CatalogExpr): ReadonlyArray<PinnedScalar> => {
	switch (e.kind) {
		case "pinnedScalar":
			return [e]
		case "scalar":
		case "exists":
		case "arrayRead":
			return unpinnedSublinks(e.kind, e.query)
		case "column":
		case "param":
		case "literal":
		case "null":
		case "countStar":
		case "currentUser":
		case "regclass":
			return []
		case "cast":
		case "not":
		case "collateC":
			return sublinksOf(e.expr)
		case "call":
			return e.args.flatMap(sublinksOf)
		case "joinedSet":
			return [...sublinksOf(e.value), ...sublinksOf(e.separator)]
		case "compare":
		case "distinctFrom":
		case "arithmetic":
			return [...sublinksOf(e.left), ...sublinksOf(e.right)]
		case "concat":
			return e.parts.flatMap(sublinksOf)
		case "and":
		case "or":
		case "coalesce":
			return e.args.flatMap(sublinksOf)
		case "in":
			return [...sublinksOf(e.expr), ...e.list.flatMap(sublinksOf)]
		case "any":
			return [...sublinksOf(e.expr), ...sublinksOf(e.array)]
		case "case":
			return [...whensSublinks(e.whens), ...sublinksOf(e.else)]
		case "simpleCase":
			return [...sublinksOf(e.operand), ...whensSublinks(e.whens), ...sublinksOf(e.else)]
		case "caseOrNull":
			return whensSublinks(e.whens)
		case "simpleCaseOrNull":
			return [...sublinksOf(e.operand), ...whensSublinks(e.whens)]
		case "array":
			return e.items.flatMap(sublinksOf)
	}
}

/** The pinned scalar reads of a FROM item of a pinned arm (sublinksOf): its join conditions' and its calls' arguments'. */
const fromSublinks = (item: CatalogFrom): ReadonlyArray<PinnedScalar> => {
	switch (item.kind) {
		case "catalog":
		case "object":
		case "cte":
			return []
		case "function":
			return item.call.args.flatMap(sublinksOf)
		case "rowsFrom":
			return item.calls.flatMap((c) => c.args.flatMap(sublinksOf))
		case "values":
			return item.rows.flatMap((row) => row.flatMap(sublinksOf))
		case "join":
			return [...fromSublinks(item.left), ...fromSublinks(item.right), ...sublinksOf(item.on)]
		case "crossJoin":
			return [...fromSublinks(item.left), ...fromSublinks(item.right)]
	}
}

/** The pinned scalar reads of an arm's core: its targets', FROM items', WHERE's, GROUP BY's, HAVING's and ORDER BY's. */
const coreSublinks = (core: CatalogCore): ReadonlyArray<PinnedScalar> => [
	...core.targets.flatMap(sublinksOf),
	...core.from.flatMap(fromSublinks),
	...core.where.flatMap(sublinksOf),
	...core.groupBy.flatMap(sublinksOf),
	...core.having.flatMap(sublinksOf),
	...core.orderBy.flatMap(sublinksOf)
]

/**
 * The advice atoms of `arm` at its level `level` (contrib/pg_plan_advice/README, its section "Relation Identifiers",
 * `<alias>@<level>`): its join order, a plain nested loop for each item after the first, and each probe's index scan;
 * then each pinned scalar read's it holds, at its own level, and theirs in turn (pinnedScalar), so every level of the
 * arm is planned as its plan states, none by the catalogs' statistics.
 */
export const armAdvice = (arm: PinnedArm, level: string): ReadonlyArray<string> => {
	const at = (alias: string): string => `${alias}@${level}`
	const [first, ...inner] = arm.plan.order
	return [
		...(inner.length === 0 ? [] : [`JOIN_ORDER(${[first, ...inner].map(at).join(" ")})`]),
		...inner.map((alias) => `NESTED_LOOP_PLAIN(${at(alias)})`),
		...arm.plan.probes.map(([alias, index]) => `INDEX_SCAN(${at(alias)} pg_catalog.${index})`),
		...sublinkAdvice(arm.core)
	]
}

/**
 * The advice of the pinned scalar reads `core` holds (coreSublinks), each at its own level (armAdvice), whatever level
 * `core` itself is planned at: a level no plan pins reads no catalog but through them.
 */
export const sublinkAdvice = (core: CatalogCore): ReadonlyArray<string> =>
	coreSublinks(core).flatMap((sub) => armAdvice(sub.arm, sub.level))

/**
 * The UNION of `arms`, planned after the `before` arms of UNIONs the statement plans first (its CTEs'), and their
 * advice (armAdvice), each arm at its level (setopLevel).
 */
export const pinnedUnion = (
	before: number,
	arms: NonEmptyReadonlyArray<PinnedArm>
): { readonly select: CatalogSelect; readonly advice: ReadonlyArray<string> } => ({
	select: union(mapNonEmpty(arms, (arm) => arm.core)),
	advice: arms.flatMap((arm, i) => armAdvice(arm, setopLevel(before + i + 1)))
})
