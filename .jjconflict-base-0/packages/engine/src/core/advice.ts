/**
 * Advice: the plan a bound statement carries, printed as PostgreSQL 19's pg_plan_advice reads it, items separated by
 * one space, each one atom (sql/advice.ts, which alone mints one: printAdvice and transactionAdvice from a plan, and
 * noAdvice). Its brand stands here, below every zone that holds or ships one, a flight's served record, a routine's SET
 * clause and the runtime's facade (plan/runtime.ts), so none of them loads the planner to name it.
 */
declare const adviceBrand: unique symbol

/** A pg_plan_advice string (see the header). */
export type Advice = string & { readonly [adviceBrand]: true }
