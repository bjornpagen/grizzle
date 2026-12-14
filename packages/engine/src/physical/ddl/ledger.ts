/**
 * What every installation knows of the migrations ledger: its tables' names, its folders' and its files', its head's,
 * which the snapshot guard reads, and its columns, and the guard itself. The ledger's own statements and its state are
 * the deploy layer's (deploy/ledger/ledger.ts), which reads these.
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { orThrow } from "#compiler/core/canonical.ts"
import { sha256Octets } from "#compiler/core/digest.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { type Sqlstate, sqlstates } from "#compiler/core/sqlstate.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import type { KeyedTable } from "#compiler/physical/ddl/context.ts"
import { revokedFromPublic } from "#compiler/physical/ddl/definer.ts"
import { bareEnv, scalarTypeOf } from "#compiler/scalar/registry.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type {
	CreateDomain,
	CreateTable,
	Expr,
	FunctionName,
	PlFunction,
	PlStatement,
	Revoke
} from "#compiler/sql/ast.ts"

import {
	and,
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
	subquery,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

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
 * The ledger's run's table, beside the ledger, named by the door (identity.ledgerRun): the earlier targets the head's
 * folder is compatible with (deploy/ledger/compat.ts FolderStep), one row each, keyed by its target, which the snapshot
 * guard admits beside the head's own target (snapshotGuardDdl). The apply runner writes it in every transaction that
 * records a row of the ledger, before the head (deploy/ledger/ledger.ts RunnerStatements `extendRun`, `resetRun`).
 */
export const ledgerRunTableName: string = identifierOf(identity.ledgerRun())

/** The ledger's run's primary key, its target. */
export const ledgerRunKeyName: Identifier<"ledgerRunKey"> = identifierOf(identity.ledgerRunKey())

/** The ledger's run's one column, its key: a target the head's folder is compatible with. */
export const ledgerRunColumn: Identifier<"ledgerRunTarget"> = identifierOf(
	identity.ledgerRunTarget()
)

/** The ledger's run's column's descriptor: a SHA-256 digest, of the installation's digest domain (digestDomainDdl). */
const runDesc: FieldDesc = { kind: "sha256" }

/**
 * The ledger's run of `schema` as a read of it is bound and planned (physical/ddl/context.ts KeyedTable), as the sealed
 * sessions' is: its one column, a digest, and its primary key over it, so the snapshot guard's probe of a Db's target
 * binds the key, which index planning lands on the table's primary key, the guard's advice naming it.
 */
export const runKeyed = (schema: string): KeyedTable => ({
	relation: ledgerRunTableName,
	table: { schema, name: ledgerRunTableName },
	fields: [
		[
			ledgerRunColumn,
			{
				desc: runDesc,
				type: orThrow(
					scalarTypeOf(runDesc, bareEnv, SourceLoc("the ledger's run", [ledgerRunColumn]))
				)
			}
		]
	],
	key: [ledgerRunColumn]
})

/**
 * The ledger's run `<schema>.<ledger run>` (identity.ledgerRun), beside the ledger: the earlier targets the head's
 * folder is compatible with (deploy/ledger/compat.ts FolderStep), the contiguous run of compatible folders that ends
 * at the head, before it, one row each, keyed by its target, its column NOT NULL, PUBLIC's privileges revoked at once:
 *
 *   CREATE TABLE "<schema>"."<ledger run>" (
 *     "__target" "<schema>"."__sha256" NOT NULL,             -- a snapshot the head's folder is compatible with
 *     CONSTRAINT "<run key>" PRIMARY KEY ("__target")
 *   )
 *
 * The snapshot guard admits a Db at any of its targets, and at the head's own once the head's folder is complete
 * (snapshotGuardDdl): a Db compiled at an earlier snapshot of the run runs statements the folders after it can neither
 * break nor change the meaning of, so a blue/green deploy's old tasks keep serving across them, and across a compatible
 * folder still running (a concurrent index build) at its source. The apply runner writes it in every transaction that
 * records a row of the ledger, before the head (deploy/ledger/ledger.ts RunnerStatements `extendRun`, `resetRun`): a
 * compatible folder adds its source, the head it finds complete, in its first transaction and in no later one, the head
 * then naming the folder itself, unfinished; a breaking folder empties it. So it only shrinks while a folder runs, and
 * no redraft of a partial folder admits what an earlier draft of it may have broken. Empty, it admits exactly the
 * head's target, so the migration that creates it, beside the guard that reads it, holds no row to carry. No Db reads it
 * but through the guard, as its owner, so no login holds a privilege on it. The installation creates it in Setup, after
 * the digest domain its column is of, a keyed table the guard's probe is planned on (runKeyed).
 */
export const runDdl = (schema: string): readonly [CreateTable, Revoke] => {
	const name = { schema, name: ledgerRunTableName }
	return [
		{
			kind: "createTable",
			persistence: "logged",
			table: name,
			columns: [
				{
					name: ledgerRunColumn,
					type: digestType(schema),
					collation: "default",
					compression: "default",
					generated: { kind: "plain" }
				}
			],
			primaryKey: {
				kind: "primaryKey",
				name: ledgerRunKeyName,
				columns: [{ column: ledgerRunColumn, withoutOverlaps: false }]
			},
			secondary: []
		},
		revokedFromPublic(["ALL"], { kind: "TABLE", names: [name] })
	]
}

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

const raiseAs = (message: string, state: Sqlstate): PlStatement => ({
	kind: "raise",
	message,
	using: [{ option: "ERRCODE", value: lit.text(state, types.text) }]
})

/**
 * What the ledger says of a Db at a snapshot (snapshotGuardDdl): `admitted`, the latest folder complete and its target
 * the Db's, or the Db's target in the ledger's run; `migrating`, a folder unfinished; `behind`, another latest target
 * and no folder recorded at the Db's, so a migration not yet run reaches it, the ledger empty among them; `migrated`, a
 * folder recorded at the Db's target and the head past it.
 */
const verdicts = {
	admitted: "admitted",
	migrating: "migrating",
	behind: "behind",
	migrated: "migrated"
} as const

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
export const headAdmits = (schema: string, fingerprint: Expr): Expr => {
	const head = "r1"
	return firstNonNull([
		subquery(writtenSublink, () =>
			simpleSelect(
				[target(and([col(head, "complete"), eq(col(head, "target"), digestOfHex(fingerprint))]))],
				[table(schema, ledgerHeadTableName, head)],
				[]
			)
		),
		lit.bool(false)
	])
}

/**
 * The refusal of a Db at `fingerprint` the head does not admit (headAdmits): the guard's call, from a scalar sub-query
 * that answers no row it returns, since the guard refuses wherever the rule fails, and says why:
 *
 *   (SELECT false FROM "<schema>".__require_snapshot(<fingerprint>) AS r3(c1))
 */
export const snapshotRefusal = (schema: string, fingerprint: Expr): Expr => {
	const guard = "r3"
	return subquery(writtenSublink, () =>
		simpleSelect(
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
	)
}

/**
 * A Db transaction's admission at `fingerprint` (deploy/ledger/ledger.ts enterQuery), its entry's first target: true
 * where the head admits it (headAdmits), read as the login in the entry's own statement, else its refusal
 * (snapshotRefusal):
 *
 *   CASE WHEN <admitted> THEN true ELSE (SELECT false FROM "<schema>".__require_snapshot(<fingerprint>) AS r3(c1)) END
 *
 * A CASE evaluates its ELSE only where no WHEN held (PostgreSQL 19 documentation, "Expression Evaluation Rules"), the
 * sub-query is an InitPlan PostgreSQL runs only where its value is read, and the guard is VOLATILE, so no plan folds
 * its call: a Db's every admitted transaction reads the head's one row in its entry and calls no routine, and only a
 * refused one enters the guard, as its owner, which says why; the planned bound counts the guard's queries of a refused
 * call alone (deploy/ledger/ledger.ts plannedEntry). The backend's libraries are the seal's to check, once a session
 * (physical/ddl/session.ts libraryRefusals).
 */
export const snapshotAdmission = (schema: string, fingerprint: Expr): Expr => ({
	kind: "case",
	whens: [{ when: headAdmits(schema, fingerprint), result: lit.bool(true) }],
	else: snapshotRefusal(schema, fingerprint)
})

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
 *   IF verdict = 'admitted' THEN
 *   ELSE
 *     IF EXISTS (SELECT true FROM <ledger run> AS r2 WHERE r2.__target = decode(fingerprint, 'hex')) THEN
 *       verdict := 'admitted';                         -- a target of the run of compatible folders
 *     END IF;
 *   END IF;
 *   IF verdict = 'migrating' THEN
 *     RAISE EXCEPTION ... USING ERRCODE = '55Z02';   -- a migration running or stopped part-way
 *   ELSIF verdict <> 'admitted' THEN
 *     RAISE EXCEPTION ... USING ERRCODE = '55Z01';   -- the latest complete target is another, or none
 *   END IF;
 *
 * A Db is admitted at the latest folder's target once it is complete, and at every target of the ledger's run (runDdl),
 * the contiguous run of compatible folders before it (deploy/ledger/compat.ts FolderStep), whether the latest folder is
 * complete or running: a compatible folder changes nothing a statement of an earlier snapshot of the run names or
 * observes, so a blue/green deploy's old tasks keep serving across it, and a breaking one empties the run. The head's
 * part is the rule of `ledgerState`, the apply runner's and the drift check's, no folder partial and the latest folder's
 * target the Db's fingerprint, read off the one row the ledger's head is (ledgerHeadTableName): only the latest folder
 * can be partial, since the runner records folders in name order and each whole before the next, and the runner writes
 * the head in the transaction of every row of the ledger it records, so the head is the rule of the rows each
 * transaction commits. Its two conditions are two expressions apart, `=` and `<>`, so PostgreSQL plans each once a
 * session, where one form twice is one statement planned twice (test/pg/adapter/warm-pool). The read is one page
 * whatever the ledger holds, a whole read of a table of one row, and the run's one probe of its key, read only where the
 * head does not admit the Db, each bound and advised as every routine's statement is (sql/bind.ts bindRoutine), where
 * the rule read every folder row and counted each one's files in every Db transaction. Every Db transaction (`enter`)
 * reads the head's part behind the one fence as one expression (snapshotAdmission), and calls the guard only where it
 * fails: what the head admits the guard admits, so an admitted transaction at the latest target runs no routine for
 * it, a Db at an earlier target of the run is admitted by the guard's call, which returns, and every refusal is the
 * guard's. A Db compiled before the run existed reads the head alike, so the guard admits its target in the run too. The library comes first, under an installation whose advice is
 * `pinned` (core/advice.ts PlanAdvice): a transaction of a session that did not load it runs nothing, and its every
 * statement would be planned, and replanned, by PostgreSQL's costs alone. Under `absent` the guard reads no library
 * (libraryRefusals), the database having none.
 */
export const snapshotGuardDdl = (schema: string): readonly [PlFunction, Revoke] => {
	const fn = snapshotGuardFunction(schema)
	const fingerprint: Expr = { kind: "plVar", name: "fingerprint" }
	const verdict: Expr = { kind: "plVar", name: verdictName }
	const head = "r1"
	const run = "r2"
	const folder = "r4"
	/** Whether the ledger's run holds the Db's target (runDdl), probed at its key: a statement of its own, which the
	 * guard plans and runs only where the head does not admit the Db, so a call at the latest target plans no read of the
	 * run. */
	const inRun: Expr = exists(writtenSublink, () =>
		simpleSelect(
			[target(lit.bool(true))],
			[table(schema, ledgerRunTableName, run)],
			[eq(col(run, ledgerRunColumn), digestOfHex(fingerprint))]
		)
	)
	/** Whether a folder the ledger records has the Db's target: a statement of its own, which the guard plans and runs
	 * only where neither the head nor the run admits the Db and no folder is unfinished, a stale Db's refusal alone, so
	 * it tells a database behind the Db (a migration not yet run reaches it) from one past it. The ledger holds a row a
	 * folder and no index of its targets, so the read is whole (PlStatement `wholeReads`): one scan of the folders, on a
	 * refusal only, never in an admitted transaction. */
	const recorded: Expr = exists(writtenSublink, () =>
		simpleSelect(
			[target(lit.bool(true))],
			[table(schema, ledgerTableName, folder)],
			[eq(col(folder, "target"), digestOfHex(fingerprint))]
		)
	)
	const read: Expr = firstNonNull([
		subquery(writtenSublink, () =>
			simpleSelect(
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
		),
		verdictText("migrated")
	])
	return [
		{
			kind: "createFunction",
			advice: noAdvice,
			language: "plpgsql",
			runsUnder: "closedPath",
			name: { schema, name: snapshotGuardName },
			params: [{ name: "fingerprint", type: types.text }],
			returns: "void",
			volatility: "VOLATILE",
			parallel: "UNSAFE",
			security: "DEFINER",
			body: {
				declare: [{ name: verdictName, type: types.text }],
				body: [
					{ kind: "assign", target: verdictName, value: read },
					{
						kind: "if",
						branches: [{ condition: eq(verdict, verdictText("admitted")), body: [] }],
						else: [
							{
								kind: "if",
								branches: [
									{
										condition: inRun,
										body: [{ kind: "assign", target: verdictName, value: verdictText("admitted") }]
									}
								],
								else: []
							}
						]
					},
					{
						kind: "if",
						branches: [
							{
								condition: eq(verdict, verdictText("migrated")),
								body: [
									{
										kind: "wholeReads",
										body: [
											{
												kind: "if",
												branches: [
													{
														condition: not(recorded),
														body: [
															{ kind: "assign", target: verdictName, value: verdictText("behind") }
														]
													}
												],
												else: []
											}
										]
									}
								]
							}
						],
						else: []
					},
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
								condition: eq(verdict, verdictText("behind")),
								body: [
									raiseAs(
										"no grizzle migration of this schema has reached the snapshot of this Db yet",
										sqlstates.grizzleBehind
									)
								]
							},
							{
								condition: ne(verdict, verdictText("admitted")),
								body: [
									raiseAs(
										"the latest grizzle migration of this schema is past the snapshot of this Db",
										sqlstates.grizzleMigrated
									)
								]
							}
						],
						else: []
					}
				]
			}
		},
		revokedFromPublic(["EXECUTE"], { kind: "FUNCTION", names: [fn] })
	]
}
