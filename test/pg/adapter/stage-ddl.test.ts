/**
 * A write's COPY stage as sql/emit.ts stageTexts prints it (sql/catalog.ts StageStatement), run by a session of a login
 * that holds CONNECT and TEMPORARY on the database, as migrate's sign-in grants every login (sql/catalog.ts
 * signInBlock), with PUBLIC's TEMPORARY revoked, over the session's wire (adapter/wire/session.ts, which makes a
 * stage once, outside any transaction, as the login, before the first flight that copies into it):
 *
 * - Made: the creation parses and runs as one simple Query, and the stage is the table the Stage states: temporary, in
 *   the session's own temporary schema, owned by the login, its columns `o` and then `c1` to `ck`, each of the type,
 *   typmod and collation its StageColumn states, read back from the catalog against PostgreSQL's own resolution of
 *   each type's and collation's catalog name; and its grants exactly INSERT and SELECT to each listed role.
 * - Used: a listed role, entered by SET LOCAL ROLE, COPYs the drawn rows into it, INSERTs a row and reads them all,
 *   and COMMIT empties it (ON COMMIT DELETE ROWS): the next transaction reads none. Every other listed role, entered
 *   on the same backend after it, COPYs into and reads the same stage, still the login's.
 * - Refused: a role the grant leaves out, entered so too, is refused a read, an insert and a COPY (42501), and a listed
 *   role is refused a temporary table of its own (42501): TEMPORARY is the login's alone.
 * - Fenced: while a migration holds the ledger (ACCESS EXCLUSIVE), the creation is refused at the ledger's fence
 *   (55P03), and once the ledger is gone it is refused there too (42P01 for its table, as here; 3F000 once an
 *   uninstall's DROP SCHEMA of its schema committed), each a refusal the session
 *   answers in the COPY's place, and no stage is made, so an uninstall's end of the sessions holding its logins'
 *   objects misses none.
 *
 * Oracle: PostgreSQL itself: its parse of every text, its catalog, and its privilege checks.
 *
 * Features: a stage of no column, of several, of no row; each column kind; a text's non-default collation; one, two
 * and three listed roles.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { quoteString } from "#compiler/core/text.ts"
import {
	begin,
	commit,
	copied,
	flown,
	rowsOf,
	said,
	status
} from "#test/pg/adapter/copy-stage.fixtures.ts"
import {
	type ColumnLabel,
	columnsRead,
	enter,
	grantsOf,
	type Listed,
	loginSession,
	copiedRowsOf as stageRows,
	stageCaseGen,
	stageName,
	stageOfCase,
	stageRun,
	tableRead,
	textsOf
} from "#test/pg/adapter/stage-ddl.fixtures.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** What a case reached. */
type StageFeature =
	| "a stage of no column"
	| "a stage of several columns"
	| "no row"
	| `a ${ColumnLabel} column`
	| "a text column under a collation of its own"
	| `${Listed} listed roles`
	| "another listed role on the same backend"

/**
 * A stage's texts make, as its login, the table its Stage states, granted to its listed roles alone; a listed role
 * fills it by COPY and INSERT and reads it, COMMIT empties it, an unlisted role is refused it, a listed role is refused
 * a temporary table of its own, and the creation is refused at the ledger's fence while a migration holds the ledger.
 */
export const aStagesTextsMakeTheTableItsStageStatesGrantedToItsListedRolesAloneAndEmptiedAtCommit =
	property.explore(stageCaseGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a stage of no column",
			"a stage of several columns",
			"no row",
			"a int4 column",
			"a int8 column",
			"a numeric(7,2) column",
			"a bool column",
			"a text column",
			"a text column under a collation of its own",
			"1 listed roles",
			"2 listed roles",
			"3 listed roles",
			"another listed role on the same backend"
		] satisfies ReadonlyArray<Reached<StageFeature>>,
		check:
			({ substrate }, c: Case<StageFeature>) =>
			(drawn) =>
				Effect.gen(function* () {
					const s = yield* Substrate
					const run = yield* stageRun(drawn.listed)
					const name = "grizzle_s_drawn"
					const stage = stageOfCase(name, drawn)
					const texts = textsOf(stage, run)
					const [listed] = run.listed
					const table = stageName(name)

					const fenced = yield* loginSession(run.login)
					const holder = yield* superuserClient(s.cluster, s.database, "ledger holder")
					yield* holder.query("BEGIN", [])
					yield* holder.query(`LOCK TABLE ${run.ledger} IN ACCESS EXCLUSIVE MODE`, [])
					const held = yield* flown(fenced, [begin, copied(texts, stageRows(drawn)), commit])
					yield* holder.query("COMMIT", [])
					assert.deepEqual(
						Arr.map(held, status),
						["BEGIN", "refused 55P03", "ROLLBACK"],
						"the creation is refused at the ledger's fence while a migration holds the ledger"
					)
					const none = yield* flown(fenced, [
						begin,
						said(`SELECT (pg_catalog.to_regclass(${quoteString(table)}) IS NULL)::pg_catalog.text`),
						commit
					])
					assert.deepEqual(rowsOf(none[1]), [["true"]], "the refused creation made no stage")

					const session = yield* loginSession(run.login)
					const used = yield* flown(session, [
						begin,
						said(enter(listed)),
						copied(texts, stageRows(drawn)),
						said(`INSERT INTO ${table} (o) VALUES (0)`),
						said(`SELECT count(*)::pg_catalog.text FROM ${table}`),
						said(columnsRead(name, drawn)),
						said(tableRead(name)),
						commit
					])
					assert.deepEqual(
						Arr.map(used, status),
						["BEGIN", "SET", "COPY", "INSERT", "SELECT", "SELECT", "SELECT", "COMMIT"],
						"a listed role copies into the stage, inserts into it and reads it"
					)
					assert.deepEqual(
						rowsOf(used[4]),
						[[String(drawn.rows + 1)]],
						"the stage holds the copied rows and the inserted one"
					)
					const [columns] = rowsOf(used[5])
					assert.equal(
						columns?.[0],
						columns?.[1],
						"the stage's columns are the ones its Stage states"
					)
					assert.deepEqual(
						rowsOf(used[6]),
						[["t", "true", "true", grantsOf(run.listed)]],
						"the stage is temporary, in the session's own schema, the login's, granted to its listed roles alone"
					)
					const after = yield* flown(session, [
						begin,
						said(enter(listed)),
						said(`SELECT count(*)::pg_catalog.text FROM ${table}`),
						commit
					])
					assert.deepEqual(rowsOf(after[2]), [["0"]], "COMMIT emptied the stage")

					for (const [i, other] of run.listed.slice(1).entries()) {
						const switched = yield* flown(session, [
							begin,
							said(enter(other)),
							copied(texts, stageRows(drawn)),
							said(`SELECT count(*)::pg_catalog.text FROM ${table}`),
							said(tableRead(name)),
							commit
						])
						assert.deepEqual(
							Arr.map(switched, status),
							["BEGIN", "SET", "COPY", "SELECT", "SELECT", "COMMIT"],
							`listed role ${String(i + 2)}, entered on the backend the first made the stage on, copies into it and reads it`
						)
						assert.deepEqual(
							rowsOf(switched[3]),
							[[String(drawn.rows)]],
							"it reads its own rows alone, the first role's emptied at their commit"
						)
						assert.deepEqual(
							rowsOf(switched[4]),
							[["t", "true", "true", grantsOf(run.listed)]],
							"the stage is still the login's, granted to the listed roles alone"
						)
						c.note("another listed role on the same backend")
					}

					for (const refused of [
						said(`SELECT count(*)::pg_catalog.text FROM ${table}`),
						said(`INSERT INTO ${table} (o) VALUES (0)`),
						copied(texts, stageRows(drawn))
					]) {
						const answers = yield* flown(session, [
							begin,
							said(enter(run.unlisted)),
							refused,
							commit
						])
						assert.deepEqual(
							Arr.map(answers, status),
							["BEGIN", "SET", "refused 42501", "ROLLBACK"],
							"a role the grant leaves out is refused the stage"
						)
					}
					const own = yield* flown(session, [
						begin,
						said(enter(listed)),
						said("CREATE TEMP TABLE grizzle_s_own (a pg_catalog.int4) ON COMMIT DROP"),
						commit
					])
					assert.deepEqual(
						Arr.map(own, status),
						["BEGIN", "SET", "refused 42501", "ROLLBACK"],
						"an entered role makes no temporary table of its own"
					)

					yield* s.admin.query(`DROP TABLE ${run.ledger}`, [])
					const dropped = yield* loginSession(run.login)
					const gone = yield* flown(dropped, [
						begin,
						copied(texts, stageRows(drawn)),
						commit,
						said(`SELECT (pg_catalog.to_regclass(${quoteString(table)}) IS NULL)::pg_catalog.text`)
					])
					assert.deepEqual(
						Arr.map(gone, status),
						["BEGIN", "refused 42P01", "ROLLBACK", "SELECT"],
						"the creation is refused at the ledger's fence once an uninstall dropped the ledger"
					)
					assert.deepEqual(rowsOf(gone[3]), [["true"]], "the refused creation made no stage")

					c.note(drawn.columns.length === 0 ? "a stage of no column" : "a stage of several columns")
					if (drawn.rows === 0) {
						c.note("no row")
					}
					for (const column of drawn.columns) {
						c.note(`a ${column.kind.label} column`)
						if (column.collation !== "default") {
							c.note("a text column under a collation of its own")
						}
					}
					c.note(`${drawn.listed} listed roles`)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's parse of the stage's texts, its catalog of the stage, and its privilege checks"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: ") ON COMMIT DELETE ROWS`",
				replacement: ")`",
				why: "A stage keeps its rows past COMMIT, so the next call's statements read the last call's rows beside its own."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\`GRANT INSERT, SELECT ON \${stageTable(statement.stage)}`,
				replacement: `\`GRANT SELECT ON \${stageTable(statement.stage)}`,
				why: "An entered role may read the stage but not fill it, so every staged call's COPY is refused (42501)."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: `TO \${statement.roles.map(quoteIdent).join(", ")}\``,
				replacement: `TO \${quoteIdent(statement.roles[0])}\``,
				why: "Only the login's first entered role may use the stage, so a call entering any other is refused (42501)."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: "\t\t\t\t(out) => writeCommand(out, statement.fence),\n",
				replacement: "",
				why: "A session makes a stage while a migration holds the ledger, or after an uninstall dropped it, which the uninstall's end of its logins' sessions misses, so DROP ROLE refuses the login (2BP01)."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: "\tstageOrdinal,\n\t...stage.columns.map((_, i) => stageColumn(i))",
				replacement: "\t...stage.columns.map((_, i) => stageColumn(i))",
				why: "The COPY names no ordinal column, so the server reads each row's ordinal as its first column (22P03 or a wrong row)."
			}
		]
	})
