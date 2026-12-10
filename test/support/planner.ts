/**
 * The function every plan law plans a statement through (test/support/advice.ts): EXPLAIN (GENERIC_PLAN, COSTS OFF,
 * PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON) of the statement's text, run as dynamic SQL with the caller's rights,
 * so its typed placeholders are the generic plan's own parameters and it plans as the role that calls it. Sent over the
 * extended protocol, the one every test session speaks, a text with `$n` in it asks the call for those values, and
 * EXPLAIN (GENERIC_PLAN) plans at them.
 *
 * It stands in `plannerSchema`, a schema of the substrate's owner in every database the harness plans in, made by one
 * door, `plannerIn`: as the base template every template and every case's clone descends from is built
 * (substrate/templates.ts baseTemplate), its making part of that template's content, and as a substrate is built in a
 * database of its own (substrate.ts build), PUBLIC given USAGE on the schema and EXECUTE on the function, so any session plans
 * through it, a world's among them. Never in a session's pg_temp: migrate leaves PUBLIC no TEMPORARY on the database,
 * and no role or login of an installation holds it.
 */
import { Effect } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import type { SqlError } from "#test/support/pg.ts"
import type { BudgetedCluster } from "#test/support/substrate/budget.ts"
import { connect, ownerCredentials } from "#test/support/substrate/session.ts"

/** The schema the planner function stands in, in every substrate database. */
const plannerSchema = quoteIdent("gz_planner")

/**
 * The planner's making, one transaction, under an advisory lock of its own (two substrates built over one database at
 * once write the same catalog rows, which would fail one with XX000), idempotent: what a template made, its copies
 * hold, and making it again changes nothing.
 */
export const plannerMade: ReadonlyArray<string> = [
	"BEGIN",
	"SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('gz_planner')::int8)",
	`CREATE SCHEMA IF NOT EXISTS ${plannerSchema}`,
	`CREATE OR REPLACE FUNCTION ${plannerSchema}.gz_laws_plan(statement text) RETURNS json LANGUAGE plpgsql AS $$ ` +
		"DECLARE plan json; BEGIN EXECUTE 'EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON) ' || statement INTO plan; RETURN plan; END $$",
	`GRANT USAGE ON SCHEMA ${plannerSchema} TO PUBLIC`,
	`GRANT EXECUTE ON FUNCTION ${plannerSchema}.gz_laws_plan(text) TO PUBLIC`,
	"COMMIT"
]

/** The planner made in `database` (plannerMade), as the cluster's owner: the one door every database gets it by. */
export const plannerIn = (
	cluster: BudgetedCluster,
	database: string
): Effect.Effect<void, SqlError> =>
	connect(cluster, { database, credentials: ownerCredentials(cluster), label: "planner" }).pipe(
		Effect.flatMap((made) =>
			Effect.forEach(plannerMade, (sql) => made.query(sql, []), { discard: true })
		),
		Effect.scoped
	)

/** The query that plans the statement its one parameter's text holds, through the planner: one cell, the plan. */
export const lawPlanOf = `SELECT ${plannerSchema}.gz_laws_plan($1::text)::text`
