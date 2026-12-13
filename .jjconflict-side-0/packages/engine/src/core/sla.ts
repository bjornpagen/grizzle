/**
 * A login's SLA: the most any one call of the login may take, which every login declaration states (program/workload/
 * login.ts) and every installation installs, migrates and drift-checks as the login role's transaction_timeout and
 * idle_in_transaction_session_timeout (physical/ddl/startup.ts slaSettings), so PostgreSQL ends a transaction of the
 * login that outlives it, and its locks with it, whatever became of its client.
 */

/**
 * The most any one call of a login may take, in milliseconds, the unit of PostgreSQL's transaction timeouts: a count of
 * at least one, so no SLA states PostgreSQL's 0, which disables a timeout, and of at most mostSlaMillis. A login states
 * it, per login, never globally: a bulk loader's login states one covering its longest call. The login's role stores
 * it as two settings (sql/ast.ts SlaSetting), which PostgreSQL arms at each transaction's start and at each wait on the
 * client inside one, and which end the session past either (FATAL 25P04 or 25P03, src/backend/tcop/postgres.c
 * ProcessInterrupts), rolling its transaction back. The runtime ends each call of the login at its start plus the SLA,
 * so each interval the server measures, from a moment inside the call, outlasts the call, and the server's timeouts
 * end only a transaction whose client is gone.
 */
export type Sla = { readonly millis: number }

/**
 * The longest SLA a login may declare: PostgreSQL holds each timeout as an int of milliseconds, at most INT_MAX, and a
 * login's transaction_timeout is one millisecond past its SLA (sql/print.ts slaSettingMillis), so the SLA is at most
 * one less.
 *
 * @limitKind derived
 * @owner PostgreSQL 19 src/backend/utils/misc/guc_parameters.dat
 * @unit milliseconds
 * @scope one login's SLA, its role's transaction_timeout and idle_in_transaction_session_timeout (Sla)
 * @derivation transaction_timeout's maximum, INT_MAX, less the one millisecond it stands past the SLA: guc_parameters.dat
 *   states transaction_timeout `max => 'INT_MAX'` (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/utils/misc/guc_parameters.dat),
 *   verified 2026-12-10
 */
export const mostSlaMillis = 2_147_483_647 - 1

/**
 * The milliseconds of the transaction_timeout a login's role stores from its SLA: one millisecond past it (sql/print.ts
 * slaSettingMillis states why). The instant past a transaction's start at which the server itself ends the backend of
 * a transaction still running, the one bound a call's abandon has once its deadline passed (grizzle
 * adapter/wire/batch.ts byDeadline).
 */
export const transactionTimeoutMillis = (sla: Sla): number => sla.millis + 1
