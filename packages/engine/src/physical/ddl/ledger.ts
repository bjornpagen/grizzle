/**
 * What every installation knows of the migrations ledger: its tables' names, its folders' and its files', its head's,
 * which the snapshot guard reads, and its columns, and the guard itself. The ledger's own statements and its state are
 * the deploy layer's (deploy/ledger/ledger.ts), which reads these.
 */
import { concatNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { PlanAdvice } from "#compiler/core/advice.ts"
import { sha256Octets } from "#compiler/core/digest.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { type Sqlstate, sqlstates } from "#compiler/core/sqlstate.ts"
import { revokedFromPublic } from "#compiler/physical/ddl/definer.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type {
	CreateDomain,
	Expr,
	FunctionName,
	PlFunction,
	PlStatement,
	Revoke
} from "#compiler/sql/ast.ts"

import {
	and,
	call,
	col,
	digestOfHex,
	eq,
	exists,
	firstNonNull,
	lit,
	namedType,
	ne,
	not,
	qualifiedCall,
	simpleSelect,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"

/** The migrations ledger's table of its folders, which the naming door names (identity.ledger). */
export const ledgerTableName: string = identifierOf(identity.ledger())

/**
 * The migrations ledger's table of its files, beside its folders, which the naming door names (identity.ledgerFiles):
 * no Db reads it, so no fence or guard names it (deploy/ledger/ledger.ts filesTable).
 */
export const ledgerFilesTableName: string = identifierOf(identity.ledgerFiles())

/**
 * The migrations ledger's tables the live source publishes, its folders' and its files', in the installed schema: a
 * change of either is a migration applied (deploy/ledger/ledger.ts ledgerPublished, served/forms.ts ServedLive).
 */
export const ledgerPublishedTables: NonEmptyReadonlyArray<string> = [
	ledgerTableName,
	ledgerFilesTableName
]

/**
 * The drift check's proofs' table, beside the ledger in the installed schema, which the naming door names
 * (identity.proofs): no Db reads it, so no fence or guard names it (deploy/ledger/ledger.ts proofsTable).
 */
export const proofsTableName: string = identifierOf(identity.proofs())

/**
 * The installation's digest domain in `schema` (core/identity.ts digestDomain): every SHA-256 digest column's type, a
 * bytea whose CHECK holds its length, 32 bytes. An installation's Setup creates it among its domains
 * (physical/ddl/context.ts), before the ledger and the proofs, whose digest columns it types; a fence of the ledger
 * alone creates it so too (test/support/flight/model.ts fenceSql).
 */
export const digestDomainDdl = (schema: string): CreateDomain => {
	const named = identity.digestDomain()
	return {
		kind: "createDomain",
		name: { schema, name: identifierOf(named) },
		base: types.bytea,
		collation: "default",
		constraints: [
			{
				kind: "octets",
				name: identifierOf(identity.domainCheck(named)),
				extent: "exactly",
				bytes: sha256Octets
			}
		]
	}
}

/**
 * The installation's digest domain of `schema` as a column's type (`digestDomainDdl`), in the schema of the
 * installation's types: every digest column of its bookkeeping is of it (deploy/ledger/ledger.ts ColumnKind `digest`).
 */
export const digestType = (schema: string): TypeRef =>
	namedType(installedTypes(schema), identifierOf(identity.digestDomain()), [])

/**
 * The ledger's file name domain of `schema` as a column's type (deploy/ledger/ledger.ts fileNameDomainDdl), a text, in
 * the schema of the installation's types: every folder's and file's name the ledger and its head record is of it
 * (deploy/ledger/ledger.ts ColumnKind `name`).
 */
export const fileNameType = (schema: string): TypeRef =>
	namedType(installedTypes(schema), identifierOf(identity.ledgerFileName()), [])

/**
 * The ledger's head's table, beside the ledger, named by the door (identity.ledgerHead): the derived fact the snapshot
 * guard reads, one row, which the apply runner writes in every transaction that records a row of the ledger
 * (deploy/ledger/ledger.ts headTable, recordHead).
 */
export const ledgerHeadTableName: string = identifierOf(identity.ledgerHead())

/**
 * The ledger's head's columns past its key, in table order: the latest folder the ledger records; that folder's
 * target; and whether the ledger records every file of it. A transaction recording a row replaces each of them.
 */
export const ledgerHeadValueColumns = ["folder", "target", "complete"] as const

/** The ledger's head's columns in table order: its key, `true` alone, which holds it to one row, then its values. */
export const ledgerHeadColumns = ["head", ...ledgerHeadValueColumns] as const

/** A column of the ledger's head (`ledgerHeadColumns`). */
export type LedgerHeadColumn = (typeof ledgerHeadColumns)[number]

/**
 * A column of the ledger's head of `schema` by the type its CREATE TABLE declares it by (deploy/ledger/ledger.ts
 * headTable), `own`, and that type's base, as a catalog over the installation binds the snapshot guard's read of it
 * (physical/access/catalog.ts ledgerHead): its key and whether its folder is complete, booleans; the folder's name, of
 * the ledger's file name domain over text (`fileNameType`); its target, of the digest domain over bytea
 * (`digestDomainDdl`).
 */
export const ledgerHeadType = (
	schema: string,
	c: LedgerHeadColumn
): { readonly own: TypeRef; readonly base: TypeRef } => {
	switch (c) {
		case "head":
		case "complete":
			return { own: types.boolean, base: types.boolean }
		case "folder":
			return { own: fileNameType(schema), base: types.text }
		case "target":
			return { own: digestType(schema), base: digestDomainDdl(schema).base }
	}
}

/** The snapshot guard's name, a function of the installed schema beside the ledger it reads, named by the door. */
export const snapshotGuardName: string = identifierOf(identity.snapshotGuard())

/** The guard of `schema`, by its signature: one text, the fingerprint of the snapshot a Db was admitted at. */
export const snapshotGuardFunction = (schema: string): FunctionName => ({
	schema,
	name: snapshotGuardName,
	args: [types.text]
})

const one = target(lit.int(1n, types.integer))

/**
 * The library PostgreSQL 19 plans every statement grizzle sends by: contrib's planner module, which enforces the advice
 * in force where a statement is planned or replanned (pg_plan_advice.advice), by the name its module magic gives it.
 * Every session grizzle serves loads it (docs/operations.md "Plan advice"), by shared_preload_libraries or by the database's
 * session_preload_libraries; without it PostgreSQL plans every statement by its own costs.
 *
 * @formatConstant pg_plan_advice's module name, PG_MODULE_MAGIC_EXT(.name = "pg_plan_advice")
 *   (https://github.com/postgres/postgres/blob/REL_19_0/contrib/pg_plan_advice/pg_plan_advice.c#L31)
 */
export const planAdviceModule = "pg_plan_advice"

/**
 * The columns of pg_get_loaded_modules' rows, as pg_proc names its OUT parameters: each loaded file's module name, its
 * version and its file's name.
 *
 * @formatConstant pg_get_loaded_modules' proargnames, {module_name,version,file_name}
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/include/catalog/pg_proc.dat#L6885)
 */
export const loadedModuleColumns = ["module_name", "version", "file_name"] as const

/**
 * Whether the session's backend loaded pg_plan_advice, by the modules it loaded, under `alias`, its columns the
 * generated names of loadedModuleColumns', c1 the module's name:
 *
 *   EXISTS (SELECT 1 FROM pg_catalog.pg_get_loaded_modules() AS <alias>(c1, c2, c3) WHERE <alias>.c1 = 'pg_plan_advice')
 *
 * pg_get_loaded_modules reads the backend's own list of the files it loaded, those shared_preload_libraries and
 * session_preload_libraries name among them, and every role may call it. No setting proves the library loaded: without
 * it PostgreSQL keeps a pg_plan_advice setting as a placeholder, so a database or role that sets one reads it back
 * whatever its sessions loaded and plans by none of it.
 */
const adviceLoaded = (alias: string): Expr =>
	exists(
		simpleSelect(
			[one],
			[
				{
					kind: "function",
					call: call("pg_get_loaded_modules", []),
					alias,
					columns: {
						kind: "named",
						names: loadedModuleColumns.map((_, at) => `c${at + 1}`),
						ordinality: false
					},
					lateral: false,
					rows: "operand"
				}
			],
			[eq(col(alias, "c1"), lit.text(planAdviceModule, types.text))]
		)
	)

/** What the snapshot guard's first refusal says (adviceLoaded): the library and the two ways a database loads it. */
const adviceUnloadedMessage =
	"pg_plan_advice is not loaded in this session: a superuser loads it for the database (ALTER DATABASE ... SET session_preload_libraries = 'pg_plan_advice') or for the server (shared_preload_libraries = 'pg_plan_advice')"

const raiseAs = (message: string, state: Sqlstate): PlStatement => ({
	kind: "raise",
	message,
	using: [{ option: "ERRCODE", value: lit.text(state, types.text) }]
})

/** IF <condition> THEN <raise> END IF. */
const refuseWhen = (condition: Expr, raise: PlStatement): PlStatement => ({
	kind: "if",
	branches: [{ condition, body: [raise] }],
	else: []
})

/**
 * The snapshot guard's refusals of a session by the library it loaded, first in its body, under each PlanAdvice: under
 * `pinned`, a session that did not load pg_plan_advice (adviceLoaded), whose every statement PostgreSQL would plan by
 * its own costs; under `absent`, none, the database having no such library to load.
 */
const libraryRefusals: { readonly [M in PlanAdvice]: ReadonlyArray<PlStatement> } = {
	pinned: [
		refuseWhen(
			not(adviceLoaded("r2")),
			raiseAs(adviceUnloadedMessage, sqlstates.grizzleAdviceUnloaded)
		)
	],
	absent: []
}

/**
 * What the ledger's head says of a Db at a snapshot (snapshotGuardDdl): `admitted`, the latest folder complete and its
 * target the Db's; `migrating`, a folder unfinished; `migrated`, another latest target, or no folder recorded at all.
 */
const verdicts = { admitted: "admitted", migrating: "migrating", migrated: "migrated" } as const

/** A verdict as a text the guard compares (`verdicts`). */
const verdictText = (verdict: keyof typeof verdicts): Expr =>
	lit.text(verdicts[verdict], types.text)

/** The guard's variable its one read of the ledger's head sets, the verdict on the Db (`verdicts`). */
const verdictName = "verdict"

/**
 * The head's say of a Db at the fingerprint `fingerprint`, read whole as the reader of the statement holding it: whether
 * the latest folder the ledger records is complete and its target is `fingerprint`'s digest, false where the ledger
 * records no folder.
 *
 *   coalesce((SELECT h.complete AND h.target = decode(<fingerprint>, 'hex') FROM <ledger head> AS h), false)
 */
const headAdmits = (schema: string, fingerprint: Expr): Expr => {
	const head = "r1"
	return firstNonNull([
		{
			kind: "subquery",
			query: simpleSelect(
				[target(and([col(head, "complete"), eq(col(head, "target"), digestOfHex(fingerprint))]))],
				[table(schema, ledgerHeadTableName, head)],
				[]
			)
		},
		lit.bool(false)
	])
}

/**
 * Whether a Db at `fingerprint` is admitted where an installation under `planAdvice` stands, as a Db transaction's entry
 * reads it (deploy/ledger/ledger.ts enterQuery), the snapshot guard's rule (snapshotGuardDdl) as one plain expression:
 * under `pinned`, the session's backend loaded pg_plan_advice (adviceLoaded) and the head admits it (headAdmits); under
 * `absent`, the head admits it. Where it holds, nothing else of the guard runs; where it does not, the entry calls the
 * guard, which says why.
 */
const admittedBy: { readonly [M in PlanAdvice]: (schema: string, fingerprint: Expr) => Expr } = {
	pinned: (schema, fingerprint) => and([adviceLoaded("r2"), headAdmits(schema, fingerprint)]),
	absent: headAdmits
}

/**
 * A Db transaction's admission at `fingerprint` (deploy/ledger/ledger.ts enterQuery), its entry's first target, under
 * an installation whose advice is `planAdvice`: true where the guard's rule holds (admittedBy), read as the login in the
 * entry's own statement, else the guard's refusal, the guard called from a scalar sub-query that answers no row it
 * returns, since the guard refuses wherever the rule fails:
 *
 *   CASE WHEN <admitted> THEN true ELSE (SELECT false FROM "<schema>".__require_snapshot(<fingerprint>) AS r3(c1)) END
 *
 * A CASE evaluates its ELSE only where no WHEN held (PostgreSQL 19 documentation, "Expression Evaluation Rules"), the
 * sub-query is an InitPlan PostgreSQL runs only where its value is read, and the guard is VOLATILE, so no plan folds
 * its call: a Db's every admitted transaction reads the backend's modules and the head's one row in its entry and calls
 * no routine, and only a refused one enters the guard, as its owner, which says why. The guard keeps its definition,
 * so an installation's migration replaces nothing of it.
 */
export const snapshotAdmission = (
	schema: string,
	planAdvice: PlanAdvice,
	fingerprint: Expr
): Expr => {
	const guard = "r3"
	return {
		kind: "case",
		whens: [{ when: admittedBy[planAdvice](schema, fingerprint), result: lit.bool(true) }],
		else: {
			kind: "subquery",
			query: simpleSelect(
				[target(lit.bool(false))],
				[
					{
						kind: "function",
						call: qualifiedCall(
							{ kind: "qualified", schema, name: snapshotGuardName, volatility: "VOLATILE" },
							[fingerprint]
						),
						alias: guard,
						columns: { kind: "named", names: ["c1"], ordinality: false },
						lateral: false,
						rows: "operand"
					}
				],
				[]
			)
		}
	}
}

/**
 * The snapshot guard's DDL: its CREATE FUNCTION, then the REVOKE EXECUTE ... FROM PUBLIC that follows it at once, as the
 * refusal function's. Every login holds EXECUTE on it (physical/ddl/roles.ts), and no role does.
 *
 * The fence. A Db never runs against a catalog but its snapshot's, mid-migration and at a migration's completion
 * included, in its call's one round trip and with no wait of the application's:
 *
 * - every transaction of a Db, right after BEGIN and before anything takes its snapshot, takes the ledger's ACCESS SHARE
 *   lock NOWAIT, as the login (`fence`): LOCK takes no snapshot, so it runs first, and it is refused at once (55P03)
 *   while a migration holds the ledger's ACCESS EXCLUSIVE lock or waits for it;
 * - its next statement (`enter`), the first that takes the transaction's snapshot, reads the guard's rule as the login
 *   (snapshotAdmission), calling this guard only where the rule fails, then enters the role and sets the claims;
 * - each transaction of a migration takes the ledger's ACCESS EXCLUSIVE lock before any statement of its file
 *   (`exclusive`), which waits for the Db transactions in flight: the operator's command waits, never the application.
 *   A no-transaction file's folder is recorded unfinished, under that lock, before its first statement runs.
 *
 * The guard, `"<schema>".__require_snapshot(fingerprint text) RETURNS void`, reads the session's libraries and the
 * ledger's head as its owner and refuses:
 *
 *   IF NOT EXISTS (pg_plan_advice among the backend's loaded modules) THEN   -- under `pinned` alone
 *     RAISE EXCEPTION ... USING ERRCODE = '55Z04';   -- the session plans by no advice (adviceLoaded)
 *   END IF;
 *   verdict := coalesce((SELECT CASE WHEN NOT h.complete THEN 'migrating'
 *                                     WHEN h.target = decode(fingerprint, 'hex') THEN 'admitted'
 *                                     ELSE 'migrated' END FROM <ledger head> AS h), 'migrated');
 *   IF verdict = 'migrating' THEN
 *     RAISE EXCEPTION ... USING ERRCODE = '55Z02';   -- a migration running or stopped part-way
 *   ELSIF verdict <> 'admitted' THEN
 *     RAISE EXCEPTION ... USING ERRCODE = '55Z01';   -- the latest complete target is another, or none
 *   END IF;
 *
 * It is the rule of `ledgerState`, the apply runner's and the drift check's, no folder partial and the latest folder's
 * target the Db's fingerprint, read off the one row the ledger's head is (ledgerHeadTableName): only the latest folder
 * can be partial, since the runner records folders in name order and each whole before the next, and the runner writes
 * the head in the transaction of every row of the ledger it records, so the head is the rule of the rows each
 * transaction commits. Its two conditions are two expressions apart, `=` and `<>`, so PostgreSQL plans each once a
 * session, where one form twice is one statement planned twice (test/pg/adapter/warm-pool). The read is one page
 * whatever the ledger holds, a whole read of a table of one row, bound and
 * advised as every routine's statement is (sql/bind.ts bindRoutine), where the rule read every folder row and counted
 * each one's files in every Db transaction. Every Db transaction (`enter`) reads the rule
 * behind the one fence as one expression (snapshotAdmission), the guard's own rule, and calls the guard only where it
 * fails, so the two cannot disagree: an admitted transaction runs no routine for it, and every refusal is the guard's. The library comes first, under an installation whose advice is
 * `pinned` (core/advice.ts PlanAdvice): a transaction of a session that did not load it runs nothing, and its every
 * statement would be planned, and replanned, by PostgreSQL's costs alone. Under `absent` the guard reads no library
 * (libraryRefusals), the database having none.
 */
export const snapshotGuardDdl = (
	schema: string,
	planAdvice: PlanAdvice
): readonly [PlFunction, Revoke] => {
	const fn = snapshotGuardFunction(schema)
	const fingerprint: Expr = { kind: "plVar", name: "fingerprint" }
	const verdict: Expr = { kind: "plVar", name: verdictName }
	const head = "r1"
	const read: Expr = firstNonNull([
		{
			kind: "subquery",
			query: simpleSelect(
				[
					target({
						kind: "case",
						whens: [
							{ when: not(col(head, "complete")), result: verdictText("migrating") },
							{
								when: eq(col(head, "target"), digestOfHex(fingerprint)),
								result: verdictText("admitted")
							}
						],
						else: verdictText("migrated")
					})
				],
				[table(schema, ledgerHeadTableName, head)],
				[]
			)
		},
		verdictText("migrated")
	])
	return [
		{
			kind: "createFunction",
			advice: noAdvice,
			language: "plpgsql",
			name: { schema, name: snapshotGuardName },
			params: [{ name: "fingerprint", type: types.text }],
			returns: "void",
			volatility: "VOLATILE",
			parallel: "UNSAFE",
			security: "DEFINER",
			body: {
				declare: [{ name: verdictName, type: types.text }],
				body: concatNonEmpty(libraryRefusals[planAdvice], [
					{ kind: "assign", target: verdictName, value: read },
					{
						kind: "if",
						branches: [
							{
								condition: eq(verdict, verdictText("migrating")),
								body: [
									raiseAs(
										"a grizzle migration of this schema is running or stopped part-way",
										sqlstates.grizzleMigrating
									)
								]
							},
							{
								condition: ne(verdict, verdictText("admitted")),
								body: [
									raiseAs(
										"the latest grizzle migration of this schema is not the snapshot of this Db",
										sqlstates.grizzleMigrated
									)
								]
							}
						],
						else: []
					}
				])
			}
		},
		revokedFromPublic(["EXECUTE"], { kind: "FUNCTION", names: [fn] })
	]
}
