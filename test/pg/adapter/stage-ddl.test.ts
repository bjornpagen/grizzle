/**
 * A write's COPY stage as sql/emit.ts stageTexts prints it (sql/catalog.ts StageStatement), run by a session of a login
 * that holds CONNECT and TEMPORARY on the database, as migrate's sign-in grants every login (sql/catalog.ts
 * signInBlock), with PUBLIC's TEMPORARY revoked, over the session's wire (adapter/wire/session.ts, which makes a
 * stage once, outside any transaction, as the login, before the first flight that copies into it):
 *
 * - Made: the creation parses and runs as one simple Query, and the stage is the table the Stage states: temporary, in
 *   the session's own temporary schema, owned by the login, its columns `o` and then `c1` to `ck`, each of the pg_catalog
 *   type, typmod and collation its StageKind states, read back from the catalog against PostgreSQL's own resolution
 *   of each type's and collation's catalog name; and its grants exactly INSERT and SELECT to PUBLIC.
 * - Used: a listed role, entered by SET LOCAL ROLE, COPYs the drawn rows into it, INSERTs a row and reads them all,
 *   and COMMIT empties it (ON COMMIT DELETE ROWS): the next transaction reads none. Every other listed role, entered
 *   on the same backend after it, COPYs into and reads the same stage, still the login's.
 * - Granted to PUBLIC: any role the login enters on the backend, one more than the first's, COPYs into and reads the
 *   stage; the grant records no pg_shdepend row on a role (acl.c aclmembers skips PUBLIC), so a role the session
 *   entered is dropped while the session holds the stage, which migrate's DROP ROLE of a theory role needs (it ends no
 *   session that holds no object the role owns); no other session reaches a temporary table; and an entered role is
 *   refused a temporary table of its own (42501): TEMPORARY is the login's alone.
 * - Admitted: a COPY whose stage holds a domain's value, a variant's attributes or a set checks each row as it reads
 *   it, by its WHERE's num_nulls over the domain cast or the row built back into its composite, in calls of at most
 *   FUNC_MAX_ARGS (100) arguments, so a hundred and one checked columns are checked too, the last of them as the
 *   first; a row the check refuses refuses the COPY (23514), as a Bind of the same values cast to the domain refuses
 *   them; and, its columns of pg_catalog types alone, the stage an idle session holds leaves ALTER DOMAIN, DROP TYPE
 *   and DROP DOMAIN of the installation free.
 * - Fenced: while a migration holds the ledger (ACCESS EXCLUSIVE), the creation is refused at the ledger's fence
 *   (55P03), and once the ledger is gone it is refused there too (42P01 for its table, as here; 3F000 once an
 *   uninstall's DROP SCHEMA of its schema committed), each a refusal the session
 *   answers in the COPY's place, and no stage is made, so an uninstall's end of the sessions holding its logins'
 *   objects misses none.
 *
 * Oracle: PostgreSQL itself: its parse of every text, its catalog, and its privilege checks.
 *
 * Features: a stage of one column, of several, of no row; each column kind; a text's non-default collation; each
 * admission, and a check refused; one, two and three entered roles before the last.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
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
	type Admission,
	bindsPositive,
	boundAdmission,
	type ColumnLabel,
	copyOfCase,
	columnsRead,
	enter,
	type Listed,
	loginSession,
	mended,
	roleDependencies,
	stageGrants,
	copiedRowsOf as stageRows,
	stageCaseGen,
	stageName,
	stageRun,
	tableRead,
	textsOf
} from "#test/pg/adapter/stage-ddl.fixtures.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"
import { baseSubstrate, Substrate, underDatabaseLock } from "#test/support/substrate/substrate.ts"

/** What a case reached. */
type StageFeature =
	| "a stage of one column"
	| "a stage of several columns"
	| Admission
	| "a check refused at the COPY"
	| "no row"
	| `a ${ColumnLabel} column`
	| "a text column under a collation of its own"
	| `${Listed} listed roles`
	| "another listed role on the same backend"

/**
 * A stage's texts make, as its login, the table of pg_catalog columns its copy states, INSERT and SELECT granted to
 * PUBLIC with no dependency on any role; every role the login enters fills it and reads it, COMMIT empties it, its COPY
 * admits each row by its checks as a Bind would, an idle session's stage leaves the installation's domains and types
 * free to alter and drop, and the creation is refused at the ledger's fence while a migration holds the ledger.
 */
export const aStagesTextsMakeThePgCatalogTableItsCopyStatesGrantedToPublicAdmittingEachRowAtTheCopyAndEmptiedAtCommit =
	property.explore(stageCaseGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a stage of one column",
			"a stage of several columns",
			"unchecked",
			"a domain",
			"a variant's row",
			"a set",
			"a hundred and one domains",
			"a check refused at the COPY",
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
			(case_) =>
				Effect.gen(function* () {
					const s = yield* Substrate
					const run = yield* stageRun(case_.listed)
					const name = "grizzle_s_drawn"
					const texts = textsOf(copyOfCase(name, case_, run.schema), run)
					const drawn = mended(case_)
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
					if (case_.breaks !== "none") {
						const refused = yield* flown(session, [
							begin,
							said(enter(listed)),
							copied(texts, stageRows(case_)),
							commit
						])
						assert.deepEqual(
							Arr.map(refused, status),
							["BEGIN", "SET", "refused 23514", "ROLLBACK"],
							"the COPY refuses the row its check refuses, as it reads it"
						)
						c.note("a check refused at the COPY")
					}
					if (bindsPositive(case_)) {
						const bound = yield* flown(session, [begin, boundAdmission(case_, run.schema), commit])
						assert.deepEqual(
							Arr.map(bound, status),
							case_.breaks === "none"
								? ["BEGIN", "SELECT", "COMMIT"]
								: ["BEGIN", "refused 23514", "ROLLBACK"],
							"a Bind of the same values cast to the domain admits or refuses them as the COPY did"
						)
					}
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
						[["t", "true", "true", stageGrants]],
						"the stage is temporary, in the session's own schema, the login's, its INSERT and SELECT granted to PUBLIC"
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
							[["t", "true", "true", stageGrants]],
							"the stage is still the login's, granted to PUBLIC"
						)
						c.note("another listed role on the same backend")
					}

					const unlisted = yield* flown(session, [
						begin,
						said(enter(run.unlisted)),
						copied(texts, stageRows(drawn)),
						said(`SELECT count(*)::pg_catalog.text FROM ${table}`),
						said(roleDependencies(name)),
						commit
					])
					assert.deepEqual(
						Arr.map(unlisted, status),
						["BEGIN", "SET", "COPY", "SELECT", "SELECT", "COMMIT"],
						"any role the login enters on the backend copies into the stage and reads it, the grant being PUBLIC's"
					)
					assert.deepEqual(
						rowsOf(unlisted[4]),
						[["0"]],
						"the stage depends on no role but its owner: a grant to PUBLIC records no pg_shdepend row"
					)
					yield* s.admin.query(
						`REVOKE USAGE ON SCHEMA ${quoteIdent(run.schema)} FROM ${quoteIdent(run.unlisted)}`,
						[]
					)
					yield* s.admin.query(
						underDatabaseLock(
							`REVOKE CONNECT ON DATABASE ${quoteIdent(s.database)} FROM ${quoteIdent(run.unlisted)}`
						),
						[]
					)
					yield* s.admin.query(`DROP ROLE ${quoteIdent(run.unlisted)}`, [])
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

					yield* s.admin.query(
						`ALTER DOMAIN ${quoteIdent(run.schema)}."positive" ADD CONSTRAINT "positive_bounded" CHECK (VALUE < 2147483647)`,
						[]
					)
					yield* s.admin.query(`DROP TYPE ${quoteIdent(run.schema)}."pair"`, [])
					yield* s.admin.query(`DROP DOMAIN ${quoteIdent(run.schema)}."positive"`, [])
					const standing = yield* flown(session, [
						begin,
						said(enter(listed)),
						said(`SELECT count(*)::pg_catalog.text FROM ${table}`),
						commit
					])
					assert.deepEqual(
						rowsOf(standing[2]),
						[["0"]],
						"the installation's domain and composite were altered and dropped while a session held its stage, which stands"
					)
					c.note(case_.admission)

					c.note(
						drawn.columns.length === 1 ? "a stage of one column" : "a stage of several columns"
					)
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
				original: `(\${printStageColumns(statement.copy)}) \${heapAccess} ON COMMIT DELETE ROWS\``,
				replacement: `(\${printStageColumns(statement.copy)}) \${heapAccess}\``,
				why: "A stage keeps its rows past COMMIT, so the next call's statements read the last call's rows beside its own."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\`GRANT INSERT, SELECT ON \${stageTable(statement.copy)} TO PUBLIC\``,
				replacement: `\`GRANT SELECT ON \${stageTable(statement.copy)} TO PUBLIC\``,
				why: "An entered role may read the stage but not fill it, so every staged call's COPY is refused (42501)."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original:
					'statement.kind === "createStage"\n\t\t\t? [\n\t\t\t\t\t(out) => writeCommand(out, statement.fence),\n',
				replacement: 'statement.kind === "createStage"\n\t\t\t? [\n',
				why: "A session makes a stage while a migration holds the ledger, or after an uninstall dropped it, which the uninstall's end of its logins' sessions misses, so DROP ROLE refuses the login (2BP01)."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original:
					"\tstageOrdinal,\n\tstageDocument,\n\t...copy.columns.map((_, i) => stageColumn(i))",
				replacement: "\t...copy.columns.map((_, i) => stageColumn(i))",
				why: "The COPY names no ordinal columns, so the server reads each row's ordinals as its first columns (22P03 or a wrong row)."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\treturn terms.length === 0 ? "" : \` WHERE \${terms.join(" AND ")}\``,
				replacement: `\treturn ""`,
				why: "A COPY admits every row unchecked: a value its domain or its variant's composite refuses lands in the stage, which a Bind of it refuses, and a read that never casts it lets it through."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\t\t\t\treturn \`ROW(\${check.columns.map(column).join(", ")})::\${printType(check.type)}\``,
				replacement: `\t\t\t\treturn \`\${column(check.columns[0])}\``,
				why: "A variant's attributes are never built back into its composite, so an attribute its composite's domain refuses is admitted."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\tfor (let at = 0; at < casts.length; at += funcMaxArgs) {\n\t\tterms.push(\`\${inCatalog("num_nulls")}(\${casts.slice(at, at + funcMaxArgs).join(", ")}) >= 0\`)`,
				replacement: `\tfor (let at = 0; at < casts.length; at += casts.length) {\n\t\tterms.push(\`\${inCatalog("num_nulls")}(\${casts.slice(at).join(", ")}) >= 0\`)`,
				why: "A COPY of more checked columns than one call takes prints one num_nulls of them all, which PostgreSQL refuses (54023), so the call's every staged COPY fails."
			}
		]
	})
