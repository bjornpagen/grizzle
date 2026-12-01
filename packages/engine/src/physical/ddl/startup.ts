import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { RoleSetting } from "#compiler/sql/ast.ts"
import { printStartupOptions } from "#compiler/sql/print.ts"

/**
 * Generic plans, always: plan_cache_mode at force_generic_plan, under which a session plans each statement it prepares
 * once, as PostgreSQL plans a statement it has no values for, and keeps that plan for the session, never planning a
 * call with its values (plancache.c choose_custom_plan). Under the default auto mode a session plans a statement's first
 * five calls with their values and then keeps planning each call whose generic plan its estimate puts above their
 * average: a cold backend paid five plans of a statement and a generic build before it reused one (PERF-COMMIT's metis
 * split at f87b2aaab: the submit's 9.5 MB statement planned in 131 s and 19.9 GB a call, five times, then 72 s for its
 * generic plan; the 880 KB heartbeat five times 0.5 to 1.1 s, then 0.7 s). Every session grizzle opens starts under it,
 * whoever it is: a login's, which stores it beside its other defaults (roleDefaultSettings), and an owner's
 * (ownerStartupOptions). Bjorn approved it in the read-committed cutover (2026-11-23), the one planner setting grizzle
 * pins.
 */
export const genericPlans = {
	parameter: "plan_cache_mode",
	value: "force_generic_plan"
} as const satisfies RoleSetting

/**
 * The fixed login defaults, every login's, each one a grizzle guarantee rests on (sql/ast.ts textParameters): one list,
 * which the installation stores as ALTER ROLE ... SET, admission reads back from the manifest that holds those
 * statements (deploy/admission/roles.ts roleExpectation), and every session of a login's pool sets again at its
 * startup (loginStartupOptions). Every other setting, jit and lc_messages among them, is the database owner's.
 */
export const roleDefaultSettings = [
	{ parameter: "search_path" },
	{ parameter: "extra_float_digits", value: "1" },
	{ parameter: "DateStyle", value: "ISO, YMD" },
	{ parameter: "bytea_output", value: "hex" },
	{ parameter: "lc_monetary", value: "C.UTF-8" },
	{ parameter: "lc_numeric", value: "C.UTF-8" },
	{ parameter: "lc_time", value: "C.UTF-8" },
	genericPlans
] as const satisfies NonEmptyReadonlyArray<RoleSetting>

/**
 * The startup packet's `options` of every session of a login's pool (wire/session.ts): each fixed default at its
 * stored value. The client's own options outrank every default a session starts under, a database's and a role's
 * included, and pg sends them in place of the environment's PGOPTIONS, which it reads only when a client names none.
 */
export const loginStartupOptions: string = printStartupOptions(roleDefaultSettings)

/**
 * READ COMMITTED as an owner's session's default level: every BEGIN grizzle sends names its level (sql/ast.ts
 * TransactionSnapshot), and a statement an owner's session sends outside one, the migration identity's (a survey or
 * catalog read, a catalog's DDL, a `-- grizzle: no-transaction` file's statements), runs at this one whatever default
 * the database or the cluster states, so no transaction grizzle runs is SERIALIZABLE.
 */
const readCommittedDefault = {
	parameter: "default_transaction_isolation",
	value: "read committed"
} as const satisfies RoleSetting

/**
 * The startup packet's `options` of every owner's session (wire/session.ts): the migration identity's, every command
 * line's, the drift check's, the live leader's and a listener's. An owner stores none of a login's defaults and states
 * none of them; it starts under generic plans (genericPlans), the one setting every session grizzle opens starts under,
 * and READ COMMITTED as its default level (readCommittedDefault).
 */
export const ownerStartupOptions: string = printStartupOptions([genericPlans, readCommittedDefault])
