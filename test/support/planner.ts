/**
 * The function every plan law plans a statement through (test/support/advice.ts): EXPLAIN (GENERIC_PLAN, COSTS OFF,
 * PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON) of the statement's text, run as dynamic SQL with the caller's rights,
 * so its typed placeholders are the generic plan's own parameters and it plans as the role that calls it. Sent over the
 * extended protocol, the one every test session speaks, a text with `$n` in it asks the call for those values, and
 * EXPLAIN (GENERIC_PLAN) plans at them.
 *
 * It answers the plan twice: as EXPLAIN prints it, its cell, and as PostgreSQL planned it, its PlannedStmt, which
 * debug_print_plan sends the client as a LOG notice (PostgreSQL 19 postgres.c pg_plan_query, elog_node_display) the
 * moment the planner returns it: the tree EXPLAIN prints from, every operator and type by its OID, which no text EXPLAIN
 * prints holds (plan-tree.ts reads it). The function's SET clauses hold the client's messages at LOG, the dump on one
 * line a field (debug_pretty_print off), the plan printed nowhere but where it turns it on, and the server's log at
 * FATAL alone, so the dump reaches the client and no log; each is restored as the call returns (PostgreSQL restores a
 * function's SET clauses at its exit, and a SET LOCAL inside it with them). The EXECUTE turns the print on in the
 * same string as the EXPLAIN (SPI runs a string's statements in turn), after PL/pgSQL planned every expression the
 * string is made of, so the plan it prints last is the EXPLAIN's; then a LOG of `plannedMark`, which PL/pgSQL raises
 * by no plan, so the plan of a statement is the last before its mark (plan-tree.ts plannedStmtsOf). A capture's
 * trigger plans its queries the same way (advice.ts capturedPlans, `explainedInto`).
 *
 * It stands in `plannerSchema`, a schema of the substrate's owner in every database the harness plans in, made by one
 * door, `plannerIn`: as the base template every template and every case's clone descends from is built
 * (substrate/templates.ts baseTemplate), its making part of that template's content, and as a substrate is built in a
 * database of its own (substrate.ts build), PUBLIC given USAGE on the schema and EXECUTE on the function, so any session plans
 * through it, a world's among them. Never in a session's pg_temp: migrate leaves PUBLIC no TEMPORARY on the database,
 * and no role or login of an installation holds it. log_min_messages is a superuser's setting: the cluster grants PUBLIC
 * its SET first, as its bootstrap superuser (`logHeld`), so a function any role calls may set it.
 */
import { Effect } from "effect"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { pgCluster } from "#test/support/env.ts"
import type { SqlError } from "#test/support/pg.ts"
import type { BudgetedCluster } from "#test/support/substrate/budget.ts"
import { connect, ownerCredentials } from "#test/support/substrate/session.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"

/** The schema the planner function stands in, in every substrate database. */
const plannerSchema = quoteIdent("gz_planner")

/** The EXPLAIN every law plans a statement by, before the statement's text. */
const explainOptions = "EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON) "

/** The message of the LOG a planner raises after each plan it prints (plan-tree.ts plannedStmtsOf). */
export const plannedMark = "gz_laws_planned"

/**
 * The SET clauses of every function that plans a law's statements: the client's messages at LOG, the dump unpretty, the
 * print off until the EXPLAIN's string turns it on, and the server's log at FATAL.
 */
export const plannerClauses =
	"SET client_min_messages = log SET debug_pretty_print = off SET debug_print_plan = off SET log_min_messages = fatal"

/**
 * PL/pgSQL that plans the statement `statement` (a PL/pgSQL expression of its text) into the json variable `into`: the
 * EXPLAIN, the print turned on in its own string, then the mark.
 */
export const explainedInto = (statement: string, into: string): string =>
	`EXECUTE ${quoteString(`SET LOCAL debug_print_plan = on; ${explainOptions}`)} || ${statement} INTO ${into}; RAISE LOG ${quoteString(plannedMark)};`

/**
 * The planner's making, one transaction, under an advisory lock of its own (two substrates built over one database at
 * once write the same catalog rows, which would fail one with XX000), idempotent: what a template made, its copies
 * hold, and making it again changes nothing.
 */
export const plannerMade: ReadonlyArray<string> = [
	"BEGIN",
	"SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('gz_planner')::int8)",
	`CREATE SCHEMA IF NOT EXISTS ${plannerSchema}`,
	`CREATE OR REPLACE FUNCTION ${plannerSchema}.gz_laws_plan(statement text) RETURNS json LANGUAGE plpgsql ${plannerClauses} AS $$ ` +
		`DECLARE plan json; BEGIN ${explainedInto("statement", "plan")} RETURN plan; END $$`,
	`GRANT USAGE ON SCHEMA ${plannerSchema} TO PUBLIC`,
	`GRANT EXECUTE ON FUNCTION ${plannerSchema}.gz_laws_plan(text) TO PUBLIC`,
	"COMMIT"
]

/**
 * PUBLIC's SET of log_min_messages on the cluster, as its bootstrap superuser, from the owner's database, under an
 * advisory lock of its own (pg_parameter_acl is the cluster's, and two grants at once would fail one with XX000):
 * what a planner's SET clause sets (`plannerClauses`), and nothing else may.
 */
const logHeld: ReadonlyArray<string> = [
	"BEGIN",
	"SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('gz_planner log')::int8)",
	"GRANT SET ON PARAMETER log_min_messages TO PUBLIC",
	"COMMIT"
]

/**
 * The planner made in `database` (plannerMade), as the cluster's owner, once the cluster lets PUBLIC set what its SET
 * clauses set (`logHeld`): the one door every database gets it by.
 */
export const plannerIn = (
	cluster: BudgetedCluster,
	database: string
): Effect.Effect<void, SqlError> =>
	Effect.andThen(
		superuserClient(cluster, pgCluster.owner, "planner").pipe(
			Effect.flatMap((superuser) =>
				Effect.forEach(logHeld, (sql) => superuser.query(sql, []), { discard: true })
			),
			Effect.scoped
		),
		connect(cluster, { database, credentials: ownerCredentials(cluster), label: "planner" }).pipe(
			Effect.flatMap((made) =>
				Effect.forEach(plannerMade, (sql) => made.query(sql, []), { discard: true })
			),
			Effect.scoped
		)
	)

/** The query that plans the statement its one parameter's text holds, through the planner: one cell, the plan. */
export const lawPlanOf = `SELECT ${plannerSchema}.gz_laws_plan($1::text)::text`
