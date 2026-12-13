import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { Sla } from "#compiler/core/sla.ts"
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isOwnerSetting,
	type OwnerSetting,
	type RoleSetting,
	type SlaSetting,
	type StartupSetting
} from "#compiler/sql/ast.ts"
import { printStartupOptions, storedSettingValue } from "#compiler/sql/print.ts"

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
 * The login defaults its own declaration states beside the fixed ones (roleDefaultSettings): its SLA, as its role's
 * transaction_timeout and idle_in_transaction_session_timeout (sql/ast.ts SlaSetting), which the installation stores
 * as ALTER ROLE ... SET, a migration sets again where the declaration changed it, and admission reads back from the
 * manifest like every other default. They are no startup option (sql/ast.ts StartupSetting): the role's stored
 * settings alone state them, so a session of the login meets the bound its installation holds, whichever client
 * opened it.
 */
export const slaSettings = (sla: Sla): NonEmptyReadonlyArray<SlaSetting> => [
	{ parameter: "transaction_timeout", sla },
	{ parameter: "idle_in_transaction_session_timeout", sla }
]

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
 * Row security off in an owner's session, as pg_dump runs: a statement a table's policies would narrow fails (42501,
 * "query would be affected by row-level security policy for table") where it would read or write only the rows they
 * leave it. No policy applies to a table's owner, and an owner owns every table it touches, but a table changed by hand
 * to FORCE ROW LEVEL SECURITY applies its policies to its owner too: a migration file's statement over it, a law's
 * check or a fill among them, would see only the rows they leave the migration identity, so a law could hold over rows
 * that break it. A superuser or a BYPASSRLS role meets no policy, row security off or on.
 */
const rowSecurityOff = { parameter: "row_security", value: "off" } as const satisfies OwnerSetting

/**
 * Heap as the access method of every table an owner's session creates, whatever default the database or the cluster
 * states: a stored relation's deleter (physical/ddl/tid-delete.ts) deletes each row WHERE CURRENT OF its cursor, which
 * assumes a heap table, as the stored table's CREATE TABLE states no access method of its own (sql/print.ts). A stored
 * table is unpartitioned by construction: its statement (sql/ast.ts CreateStoredTable) has no partition clause.
 */
const heapTables = {
	parameter: "default_table_access_method",
	value: "heap"
} as const satisfies OwnerSetting

/**
 * The startup packet's `options` of every owner's session (wire/session.ts): the migration identity's, every command
 * line's, the drift check's, the live leader's and a listener's. An owner stores none of a login's defaults and states
 * none of them; it starts under generic plans (genericPlans), the one setting every session grizzle opens starts under,
 * READ COMMITTED as its default level (readCommittedDefault), row security off (rowSecurityOff), and heap tables
 * (heapTables).
 */
const ownerStartupSettings = [
	genericPlans,
	readCommittedDefault,
	rowSecurityOff,
	heapTables
] as const satisfies NonEmptyReadonlyArray<StartupSetting>

export const ownerStartupOptions: string = printStartupOptions(ownerStartupSettings)

/** A parameter an owner's session starts under that a login's startup leaves unstated (ownerStartupSettings). */
type OwnerOnly = Exclude<
	(typeof ownerStartupSettings)[number]["parameter"],
	(typeof roleDefaultSettings)[number]["parameter"]
>

/**
 * The value a login's session holds each parameter its startup leaves to the server and an owner's states
 * (`OwnerOnly`), which no login role stores: row security PostgreSQL's own, on, so a login's statement meets each
 * policy and a check's refusal as itself; READ COMMITTED, the level every BEGIN a login's session sends names
 * (sql/ast.ts TransactionSnapshot); and heap, PostgreSQL's own default, a login creating no table. A setting added to an owner's startup alone is a type error here until it states
 * the login's value.
 */
const loginHolds: { readonly [P in OwnerOnly]: string } = {
	default_transaction_isolation: "read committed",
	row_security: "on",
	default_table_access_method: "heap"
}

/** A parameter at a value, as `set_config` takes them. */
export interface SettingValue {
	readonly parameter: string
	readonly value: string
}

/**
 * Every setting a login's session starts under at another value than an owner's does, at the login's value: each fixed
 * login default (roleDefaultSettings) but those an owner's startup states alike, then each parameter an owner's startup
 * alone states (`loginHolds`). An owner's session that sets each local to its transaction runs its statements as a
 * login's session would (load/project.ts, a load's replay of a refused document as one call), derived from the two
 * startup lists, so no option either gains can drift between them.
 */
export const loginStartupDifference: NonEmptyReadonlyArray<SettingValue> = (() => {
	const owner = new Map<string, string>(
		ownerStartupSettings.map((s) => [
			s.parameter,
			isOwnerSetting(s) ? s.value : storedSettingValue(s)
		])
	)
	const login = roleDefaultSettings
		.map((s): SettingValue => ({ parameter: s.parameter, value: storedSettingValue(s) }))
		.filter((s) => owner.get(s.parameter) !== s.value)
	const ownerOnly = Object.entries(loginHolds).map(
		([parameter, value]): SettingValue => ({ parameter, value })
	)
	const [first, ...rest] = [...login, ...ownerOnly]
	return first === undefined ? defect("a login's startup differs from an owner's") : [first, ...rest]
})()
