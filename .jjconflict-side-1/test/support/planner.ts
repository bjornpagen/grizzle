/**
 * The function every plan law plans a statement through (test/support/advice.ts): EXPLAIN (GENERIC_PLAN, COSTS OFF,
 * PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON) of the statement's text, run as dynamic SQL with the caller's rights,
 * so its typed placeholders are the generic plan's own parameters and it plans as the role that calls it. Sent over the
 * extended protocol, the one every test session speaks, a text with `$n` in it asks the call for those values, and
 * EXPLAIN (GENERIC_PLAN) plans at them.
 *
 * It stands in `plannerSchema`, a schema of the substrate's owner in each substrate database, made as the substrate is
 * built (substrate.ts build), PUBLIC given USAGE on the schema and EXECUTE on the function, so any session plans
 * through it, a world's among them. Never in a session's pg_temp: migrate leaves PUBLIC no TEMPORARY on the database,
 * and no role or login of an installation holds it.
 */
import { quoteIdent } from "#compiler/core/text.ts"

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

/** The query that plans the statement its one parameter's text holds, through the planner: one cell, the plan. */
export const lawPlanOf = `SELECT ${plannerSchema}.gz_laws_plan($1::text)::text`
