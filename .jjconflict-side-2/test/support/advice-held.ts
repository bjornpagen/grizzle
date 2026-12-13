/**
 * The advice a routine carries, put in force outside a call of it (sql/print.ts adviceClause, its SET clause): what the
 * plan laws' harness (advice.ts) and the judge's explanations (judge.ts heldPlan) plan a routine's statements under. A
 * module of its own, which neither of them is, so neither imports the other for it.
 */
import { quoteString } from "#compiler/core/text.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"

/**
 * The statement that puts the advice routine `fn`'s SET clause holds (pg_proc.proconfig) in force for the rest of the
 * transaction it runs in, and answers it, none where the routine holds no clause: a routine's vehicle read from the
 * catalog, as PostgreSQL applies it at each call, for whatever plans a routine's statements outside a call of it.
 */
export const routineAdviceHeld = (fn: ObjectName): string =>
	"SELECT pg_catalog.set_config('pg_plan_advice.advice', COALESCE((SELECT pg_catalog.substr(c, " +
	"pg_catalog.length('pg_plan_advice.advice=') + 1) FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n " +
	"ON n.oid = p.pronamespace CROSS JOIN LATERAL pg_catalog.unnest(p.proconfig) AS c " +
	`WHERE n.nspname = ${quoteString(fn.schema)} AND p.proname = ${quoteString(fn.name)} ` +
	"AND pg_catalog.starts_with(c, 'pg_plan_advice.advice=')), ''), true)"
