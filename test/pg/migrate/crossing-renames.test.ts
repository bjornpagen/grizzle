/**
 * A retired table's declared drop (core/errors.ts Named `retired`, deploy/diff/declared.ts) loses no row: the block the
 * draft drops it by (sql/ast.ts DropRetiredTable, sql/catalog.ts retiredDropBlock) raises SQLSTATE 55Z07
 * (sqlstates.grizzleRetiredRows), its constraint the table's name and its DETAIL the table's row count, where the table
 * holds a row, so nothing is dropped and the table stands with every row; and drops it where it holds none.
 *
 * Property, on PostgreSQL 19: a table `judge_log_old` of 0 or 3 rows, dropped by the block as the folder prints it.
 * Oracle: PostgreSQL's own ErrorResponse and pg_class. Features: empty, rows.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Option, Result } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { baseSubstrate, ownerSession, Substrate } from "#test/support/substrate/substrate.ts"


/** Whether the retired table holds rows when its declared drop runs. */
type Holding = "empty" | "rows"

/** The rows the table holds in the `rows` case. */
const heldRows = 3

/** A retired table's declared drop runs only over an empty table: one holding rows is refused 55Z07 with its count. */
export const aRetiredTablesDeclaredDropRunsOnlyOverAnEmptyTable = property.exhaust(
	finite((source): Holding => source.draw(element(["empty", "rows"] as const))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["empty", "rows"],
		box: "a table judge_log_old of 0 or 3 rows, dropped by the retired table's drop block",
		check:
			({ substrate }, c: Case<Holding>) =>
			(holding: Holding) =>
				Effect.gen(function* () {
					c.note(holding)
					const s = yield* Substrate
					const schema = yield* s.schema({ create: true, label: "retired" })
					const retired: ObjectName = { schema, name: "judge_log_old" }
					const qualified = `${quoteIdent(schema)}.${quoteIdent(retired.name)}`
					yield* s.admin.query(`CREATE TABLE ${qualified} (id integer PRIMARY KEY)`, [])
					if (holding === "rows") {
						yield* s.admin.query(
							`INSERT INTO ${qualified} SELECT g FROM pg_catalog.generate_series(1, ${heldRows}) AS g`,
							[]
						)
					}
					const dropped = printStatement({ kind: "dropRetiredTable", table: retired })
					const guarded = yield* Effect.result(s.admin.query(dropped, []))
					const [stands] = yield* s.admin.queryValues(
						"SELECT pg_catalog.to_regclass($1) IS NOT NULL",
						[qualified]
					)
					if (holding === "empty") {
						assert.ok(Result.isSuccess(guarded), "the guard passes over an empty table")
						assert.deepEqual(stands, [false], "the empty retired table is dropped")
						return
					}
					assert.ok(Result.isFailure(guarded), "the guard refuses a table holding rows")
					if (Result.isFailure(guarded)) {
						const reason = guarded.failure.reason
						assert.deepEqual(
							reason._tag === "ServerError"
								? [
										reason.fields.code,
										reason.fields.constraint,
										Option.getOrUndefined(reason.fields.detail)
									]
								: [reason._tag],
							[sqlstates.grizzleRetiredRows, `${schema}.${retired.name}`, String(heldRows)],
							"refused 55Z07, naming the table, its DETAIL the row count, nothing dropped"
						)
					}
					assert.deepEqual(stands, [true], "the retired table holding rows stands")
					const [count] = yield* s.admin.queryValues(
						`SELECT pg_catalog.count(*)::int FROM ${qualified}`,
						[]
					)
					assert.deepEqual(count, [heldRows], "every row stands")
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's ErrorResponse of the guard and pg_class after its transaction"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/catalog.ts",
				original:
					'\t\t\t\t\t\tcondition: valueBinary("<>", { kind: "plVar", name: held }, lit.text("0", types.text)),\n',
				replacement: "\t\t\t\t\t\tcondition: lit.bool(false),\n",
				why: "The block never refuses: a retired table holding rows is dropped, its history lost."
			}
		]
	}
)

/**
 * The crossing ends every other session of the installation's logins before its COMMIT (sql/ast.ts TerminateLogins,
 * sql/catalog.ts terminateLoginsBlock), in its transaction, once it holds the ledger: an idle session a login opened
 * before the crossing is gone after it, its next statement failing at the connection; the count of sessions ended is
 * set session-wide, `grizzle.terminated`, which the crossing's receipt reads after the COMMIT; a session the login opens
 * after it serves. The migration identity's own other sessions are none of them (it owns the ledger), nor a superuser's.
 *
 * Oracle: PostgreSQL 19's pg_terminate_backend and pg_stat_activity. Features: one box.
 */
export const theCrossingEndsEveryOtherSessionOfTheInstallationsLoginsBeforeItsCommit = property.exhaust(
	finite((source) => source.draw(element(["an idle session of a login"] as const))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["an idle session of a login"],
		box: "a ledger table the owner owns, a login holding SELECT on it with an idle session, an owner's second session; the crossing's terminate block in a transaction holding the ledger ACCESS EXCLUSIVE",
		check:
			({ substrate }, c: Case<"an idle session of a login">) =>
			(box) =>
				Effect.gen(function* () {
					c.note(box)
					const s = yield* Substrate
					const schema = yield* s.schema({ create: true, label: "ended" })
					const ledger: ObjectName = { schema, name: "ledger" }
					const qualified = `${quoteIdent(schema)}.${quoteIdent("ledger")}`
					yield* s.admin.query(`CREATE TABLE ${qualified} (id integer PRIMARY KEY)`, [])
					const login = yield* s.role(schema, "reader_app")
					yield* s.admin.query(`GRANT USAGE ON SCHEMA ${quoteIdent(schema)} TO ${quoteIdent(login.role)}`, [])
					yield* s.admin.query(`GRANT SELECT ON ${qualified} TO ${quoteIdent(login.role)}`, [])
					const [owner] = yield* s.admin.queryValues("SELECT current_user::text", [])
					yield* s.superuser(`GRANT pg_signal_backend TO ${quoteIdent(String(owner?.[0]))}`)
					const before = yield* s.session({ as: { _tag: "Login", credentials: login }, role: Option.none(), label: "before" })
					yield* Effect.orDie(before.query(`SELECT id FROM ${qualified}`, []))
					const sibling = yield* s.session({ ...ownerSession(), label: "the migration identity's other session" })
					const crossing = yield* s.session({ ...ownerSession(), label: "crossing" })
					yield* Effect.orDie(crossing.begin)
					yield* Effect.orDie(crossing.query("SELECT pg_catalog.set_config('lock_timeout', '5000ms', true)", []))
					yield* Effect.orDie(crossing.query(`LOCK TABLE ${qualified} IN ACCESS EXCLUSIVE MODE NOWAIT`, []))
					yield* Effect.orDie(crossing.query(printStatement({ kind: "terminateLogins", ledger }), []))
					yield* Effect.orDie(crossing.commit)
					const [ended] = yield* Effect.orDie(
						crossing.values("SELECT pg_catalog.current_setting('grizzle.terminated')", [])
					)
					assert.deepEqual(ended, ["1"], "one session ended, its count set session-wide past the COMMIT")
					const gone = yield* Effect.result(before.query("SELECT 1", []))
					assert.ok(Result.isFailure(gone), "the login's session opened before the crossing is gone")
					if (Result.isFailure(gone)) {
						const reason = gone.failure.reason
						assert.ok(
							reason._tag === "ConnectionError" || (reason._tag === "ServerError" && reason.fields.code === "57P01"),
							`its next statement fails at the connection: ${reason._tag === "ServerError" ? reason.fields.code : reason._tag}`
						)
					}
					yield* Effect.orDie(sibling.query("SELECT 1", []))
					const after = yield* s.session({ as: { _tag: "Login", credentials: login }, role: Option.none(), label: "after" })
					yield* Effect.orDie(after.query(`SELECT id FROM ${qualified}`, []))
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's pg_terminate_backend, which ends a backend and waits for its exit up to its timeout"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/catalog.ts",
				original: "\t\t\t\t\t\t\t\tlit.bool(false)\n\t\t\t\t\t\t\t])\n",
				replacement: "\t\t\t\t\t\t\t\tlit.bool(true)\n\t\t\t\t\t\t\t])\n",
				why: "The count is set local to the crossing's transaction: its COMMIT discards it, and the receipt reads none."
			}
		]
	}
)
