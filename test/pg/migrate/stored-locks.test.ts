/**
 * A statement a migration runs over a stored table holds every object the lock model counts for it and no other:
 * PostgreSQL 19 runs a stored table's CREATE TABLE AS … WITH NO DATA through neither the rewriter, the planner nor the
 * executor (createas.c ExecCreateTableAs, create_ctas_nodata), so the query it defines the table by is parsed alone: its
 * parse opens each relation it names (parse_relation.c parserOpenTable), resolves each function it calls and locks none
 * (parse_func.c), and the table records a dependency of each column on its type (heap.c AddNewAttributeTuples) and
 * none on the query, which no catalog row stores. A query that reads the table reads its rows, as any table's; its
 * definition never runs in its place, as a view's query does (rewriteHandler.c ApplyRetrieveRule), and its drop deletes
 * no rule.
 *
 * The lock model counted a stored table as a view (deploy/locks/demand.ts LockCatalog stored): its create locked every
 * function, operator and type its query names as a view's stored query's dependencies, with pg_rewrite's TOAST relations;
 * a read of it read its definition's relations with their indexes and ran its functions; its drop deleted a rule. qti-pie
 * pantry's 02-structure.sql (hub f320b0a0) stated 3,380 locks where PostgreSQL 19 held 3,356, the 16 stated past what it
 * held each a function a stored table's definition calls, 15 of them the setup file's constants.
 *
 * The lock model counted no TOAST relation of a table a statement writes (deploy/locks/demand.ts Locks write): a fill
 * of a stored table over a row whose value it stores out of line keeps the table's TOAST table and index locked
 * RowExclusive to the transaction's end (toast_internals.c toast_save_datum closes both NoLock), two objects past the
 * count of its file; the fill was counted exactly only over a stored table of no row.
 *
 * The lock model counted a data-modifying CTE of a data-modifying statement's own WITH as a read (deploy/locks/demand.ts
 * collector, which met a WITH only at a query): a delete of S whose WITH deletes T's row, stored out of line, keeps T's
 * TOAST table and index locked RowExclusive (toast_internals.c toast_delete_datum), two objects past the count of its
 * file, which read T and its key and wrote nothing of it.
 *
 * The lock model counted, of a domain's CHECK validated, only the tables of the domain's own columns
 * (deploy/locks/demand.ts Locks domainTables), where PostgreSQL 19's validation recurses into every domain over it
 * (typecmds.c get_rels_with_domain) and locks each table a column of any of them types, with its row type and array
 * type, and each such domain's array type: the validation of D's CHECK, over which E types U's column, holds U, its row
 * type, its array type and E's array type, four objects past the count of its file.
 *
 * The lock model counted what a function of the installation runs by the body the migration's target gives it
 * (deploy/locks/demand.ts migrationCatalog's `bodies`), a snapshot recording a PL/pgSQL function by its header and its
 * source's digest alone: a function the target removes counted nothing, and one it changes its new body, though a
 * statement before the file that replaces it runs the old. A delete of T's rows, whose trigger runs G, which deletes W's rows, holds W
 * and its key, two objects past the count of its file, where the target holds no G. The record now keeps a body's
 * reach (deploy/snapshot/recorded.ts RecordedFunction), and a function a statement runs of no known body is a defect.
 *
 * Each case installs D, T, F and the stored tables its statement runs over in one transaction, T's row stored out of
 * line and S filled from T where it is installed, and commits, then runs its statement in a transaction of its own,
 * reading pg_locks of its backend after it (lock-demand.fixtures.ts probingSession): every object it holds locked is
 * one the model counts for its file, but a system catalog's own relation or index, which the probe of the held names
 * reads itself (lock-demand.fixtures.ts lockDifference), and an object the statement dropped, which no catalog row
 * names after its drop; and the statement holds as many objects as the model counts for it alone, the runner's own
 * aside (stored-locks.fixtures.ts statementTargets).
 *
 * Oracle: PostgreSQL's pg_locks of the backend that runs the statement.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import type { StagedStatement } from "#adapter/migrate/session.ts"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import {
	lockDifference,
	type ProbedTransaction,
	probingSession
} from "#test/pg/migrate/lock-demand.fixtures.ts"
import {
	fileTargets,
	installedOf,
	printed,
	rowsOf,
	statementOf,
	statementTargets,
	type StoredSituation,
	storedSituations
} from "#test/pg/migrate/stored-locks.fixtures.ts"
import { testSql } from "#test/support/sql.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { tappedSession } from "#test/support/wire-tap.ts"

/** The case's statement `sql` as the `index`-th statement of a file's transaction (MigrationStage `statement`). */
const fileStatement = (sql: string, index: number): StagedStatement => ({
	stage: { kind: "statement", index },
	statement: oneShotStatement(testSql(sql), [])
})

/** Whether a target is a system catalog's own relation or index, which the probe of the held names reads itself. */
const probed = (t: string): boolean => Str.startsWith("catalog ")(t)

/**
 * Whether a held object is one the case compares by name: any but a system catalog's own (`probed`) and an object the
 * statement dropped, which no catalog row names once it is gone (`transient`, lock-demand.fixtures.ts).
 */
const named = (held: string): boolean => !probed(held) && held !== "transient"

/**
 * The objects the statement's transaction holds locked, as the probe names them: every one but those it held before it
 * began, a system catalog's own (`probed`), and its transaction's own id, which the lock model states of every file's
 * transaction.
 */
const heldByTheStatement = (transaction: ProbedTransaction): ReadonlyArray<string> => {
	const before = new Set(transaction.before)
	return Arr.filter(
		transaction.names,
		(held) =>
			(!before.has(held) || held === "transient") && !probed(held) && held !== "transactionid"
	)
}

/** A stored table's every statement holds what the lock model counts of it, and as many objects as it counts. */
export const aStoredTablesStatementHoldsWhatTheLockModelCountsOfItAndNoMore = property.exhaust(
	finite((source): StoredSituation => source.draw(element(storedSituations))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: storedSituations satisfies ReadonlyArray<Reached<StoredSituation>>,
		check:
			({ substrate }, c: Case<StoredSituation>) =>
			(situation) =>
				Effect.provideServiceEffect(
					Effect.scoped(
						Effect.gen(function* () {
							c.note(situation)
							const sub = yield* Substrate
							const schema = yield* sub.schema({ create: true, label: "stored_locks" })
							const tapped = yield* tappedSession({
								cluster: sub.cluster,
								database: sub.database,
								role: sub.owner.role,
								password: sub.owner.password
							})
							const ran: Array<ProbedTransaction> = []
							const m = probingSession(
								tapped.session,
								{ database: sub.database, roles: { kind: "stems" } },
								ran
							)
							yield* m.transaction(
								Arr.map(
									printed([...installedOf(situation, schema), ...rowsOf(situation, schema)]),
									fileStatement
								)
							)
							yield* m.transaction(
								Arr.map(printed([statementOf(situation, schema)]), fileStatement)
							)
							const [, transaction] = ran
							assert.ok(transaction !== undefined, "the statement's transaction is probed")
							const held = heldByTheStatement(transaction)
							const diff = lockDifference(
								transaction.names,
								transaction.before,
								fileTargets(situation, schema)
							)
							assert.deepEqual(
								Arr.filter(diff.missed, named),
								[],
								`the ${situation}'s statement holds what the lock model counts of it: it held ${Arr.join(held, ", ")}`
							)
							const counted = Arr.filter(statementTargets(situation, schema), (t) => !probed(t))
							assert.equal(
								held.length,
								counted.length,
								`the ${situation}'s statement holds as many objects as the lock model counts for it: it held ${Arr.join(held, ", ")}; the model counts ${Arr.join(counted, ", ")}`
							)
						})
					),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's pg_locks of the backend that runs the statement"
		},
		box: "each statement a migration runs over a stored table: its create over a table and over a stored table, its fill over a row stored out of line, its drop, and a delete of it whose WITH deletes T's row; and the validation of D's CHECK, over which E types U's column; and a delete of T's rows whose trigger runs G, which deletes W's",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: '\t\tthis.names(read, "parsed")\n',
				replacement: '\t\tthis.names(read, "stored")\n',
				why: "A stored table's create locks each function its query calls as a view's stored query's dependency, which no catalog row of the table records: the create holds F nowhere it counts it."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: "\t\t\tcatalogOf.stored.set(key, queryNames(s.query))\n",
				replacement: "\t\t\tcatalogOf.views.set(key, queryNames(s.query))\n",
				why: "A stored table is learned as a view: the fill's read of S reads T and its key and runs F, which no query of S runs, and the drop of S deletes a rule it never held, each counted past what the statement holds."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'\t\t\tcase "parsed":\n\t\t\t\tfor (const r of [...n.reads, ...n.writes]) {\n\t\t\t\t\tthis.add([relation(r)])\n\t\t\t\t}\n',
				replacement: '\t\t\tcase "parsed":\n',
				why: "A stored table's create opens none of the relations its query names: the create holds T, which its parse opens, and the model counts it nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					"\t\t\tconst definition = this.#catalog.views.get(key) ?? this.#catalog.stored.get(key)\n",
				replacement: "\t\t\tconst definition = this.#catalog.views.get(key)\n",
				why: "A stored table's column types are not followed through its definition: S2's create over S records its column's dependency on D, which it holds, and the model counts it nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: "\t\tconst key = named(name)\n\t\tthis.add(this.#toastWritten(key))\n",
				replacement: "\t\tconst key = named(name)\n",
				why: "A write counts no TOAST relation of its table: the fill of S2 stores T's row out of line, which keeps S2's TOAST table and index locked to the transaction's end, and the model counts neither."
			},
			{
				file: "packages/engine/src/sql/named-objects.ts",
				original:
					"\t\twith: (w) => {\n\t\t\tfor (const cte of w.ctes) {\n\t\t\t\tcteWrites(cte.query, into)\n\t\t\t}\n\t\t\treturn w\n\t\t}\n",
				replacement:
					"\t\tselect: (s) => {\n\t\t\tfor (const cte of s.with?.ctes ?? []) {\n\t\t\t\tcteWrites(cte.query, into)\n\t\t\t}\n\t\t\treturn s\n\t\t}\n",
				why: "A data-modifying CTE is a write only in a query's WITH: the delete of S whose own WITH deletes T's row out of line keeps T's TOAST table and index locked, and the model counts T a read."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					"\t\t\t\tfor (const sub of this.#catalog.subdomains.get(key) ?? []) {\n\t\t\t\t\tover(sub)\n\t\t\t\t}\n",
				replacement: "",
				why: "A domain's validation reaches no domain over it: the validation of D's CHECK holds U, its row type and array type and E's array type, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'\t\tcase "recordedFunction":\n\t\t\tcatalogOf.bodies.set(named(s.header.name), s.reach)\n',
				replacement:
					'\t\tcase "recordedFunction":\n\t\t\tcatalogOf.bodies.set(named(s.header.name), noReach)\n',
				why: "A recorded function's body reaches nothing: the delete of T's rows runs G, which deletes W's, and the model counts neither W nor its key."
			}
		]
	}
)
