import { nominal } from "#compiler/core/brand.ts"
import { type Prepared, prepared } from "#compiler/core/prepared.ts"

declare const settleTextBrand: unique symbol

/**
 * What a write's doubted COMMIT is settled by, and what every committing flight reads its transaction id with, each
 * grizzle's own text (adapter wire/settle.ts, wire/batch.ts xidStep). Minted here alone, so a text a settle sends is
 * one of these, every value of it a parameter.
 *
 * - xidRead. A committing flight's last statement before its COMMIT: the transaction's top-level xid, one row, where
 *   it has one (pg_current_xact_id_if_assigned, REL_19_0 src/backend/utils/adt/xid8funcs.c), and no row where it has
 *   none, so absence is a row that is not there, never a NULL cell. It assigns no xid: a transaction that wrote nothing
 *   still commits nothing and flushes no WAL. Every committing call of every session sends it, so it is a named
 *   prepared statement (core/prepared.ts), parsed and planned once a session like every served statement, where the
 *   unnamed statement was parsed and planned again at every call (test/pg/adapter/second-call.test.ts). The others run
 *   once a doubt, on the settle's own session, as the unnamed statement.
 * - statusSettled. The settle of an xid the flight read, `$1`: its backend, `$2`, terminated and awaited `$3`
 *   milliseconds (src/backend/storage/ipc/signalfuncs.c pg_terminate_backend, pg_wait_until_termination) only while the
 *   xid is still in progress, then the xid's status (pg_xact_status), in this order, the target list's
 *   (src/backend/executor/execExpr.c ExecBuildProjectionInfo compiles each target in turn). `in progress` only while a
 *   backend holds the xid in its ProcArray entry (TransactionIdIsInProgress, read before the clog), so the guard names
 *   the flight's own backend, alive, and no other process holds its pid. Once no backend holds it, `committed` is a
 *   commit every snapshot taken after it sees, and `aborted` is final.
 * - barrier. An empty transactional logical message under the fixed prefix `grizzle.settle`
 *   (src/backend/replication/logical/message.c LogLogicalMessage), which any logical decoding of the database sees: it
 *   assigns an xid and writes WAL, so its transaction's COMMIT waits for synchronous replication under the login's
 *   synchronous_commit (src/backend/access/transam/xact.c RecordTransactionCommit, `wrote_xlog && markXidCommitted`;
 *   an xid alone writes no WAL and never waits). Its commit record follows every commit the settle saw committed, and
 *   the standbys confirm WAL in order (src/backend/replication/syncrep.c SyncRepReleaseWaiters), so its COMMIT answered
 *   without the cancel WARNING proves the flight's commit replicated as far as its own was promised: exactly as far as
 *   any COMMIT's answer promises, since a configuration that releases waiters unconfirmed (synchronous_standby_names
 *   cleared, SyncRepUpdateSyncStandbysDefined waking every queue; a reload that moves the standbys) releases the
 *   barrier as it releases every COMMIT then.
 * - pidTerminated, pidGone. The settle of a flight whose xid never arrived: its backend, `$1`, terminated and awaited
 *   `$2` milliseconds, then, each statement its own implicit transaction, whether pg_stat_activity still lists the pid:
 *   a backend leaves it only on exit, after its transaction aborted or committed (src/backend/storage/ipc/ipc.c
 *   shmem_exit runs ShutdownPostgres, a before_shmem_exit callback, before the on_shmem_exit one that clears its status,
 *   src/backend/utils/activity/backend_status.c pgstat_beshutdown_hook), so a read after that is decisive.
 */
export type SettleText = string & { readonly [settleTextBrand]: true }

const settled = nominal<string, SettleText>()

/** The transaction's top-level xid as text, one row, or no row where none is assigned: a prepared statement. */
export const xidRead: Prepared<SettleText> = prepared({
	text: settled(
		"SELECT t.xid::pg_catalog.text FROM pg_catalog.pg_current_xact_id_if_assigned() AS t(xid) WHERE t.xid IS NOT NULL"
	),
	types: []
})

/** `$1`, an xid, settled: its backend `$2` terminated within `$3` ms while it holds it, then the xid's status. */
export const statusSettled: SettleText = settled(
	[
		"SELECT (CASE WHEN pg_catalog.pg_xact_status($1::pg_catalog.xid8) OPERATOR(pg_catalog.=) 'in progress'",
		"THEN pg_catalog.pg_terminate_backend($2::pg_catalog.int4, $3::pg_catalog.int8) ELSE false END)::pg_catalog.text,",
		"pg_catalog.pg_xact_status($1::pg_catalog.xid8)"
	].join(" ")
)

/** The settle's replication barrier: an empty transactional logical message under the prefix `grizzle.settle`. */
export const barrier: SettleText = settled(
	"SELECT pg_catalog.pg_logical_emit_message(true, 'grizzle.settle'::pg_catalog.text, ''::pg_catalog.text)::pg_catalog.text"
)

/** The backend `$1` terminated within `$2` ms. */
export const pidTerminated: SettleText = settled(
	"SELECT pg_catalog.pg_terminate_backend($1::pg_catalog.int4, $2::pg_catalog.int8)::pg_catalog.text"
)

/** Whether pg_stat_activity lists the pid `$1` no more. */
export const pidGone: SettleText = settled(
	[
		"SELECT (NOT EXISTS (SELECT FROM pg_catalog.pg_stat_activity AS a",
		"WHERE a.pid OPERATOR(pg_catalog.=) $1::pg_catalog.int4))::pg_catalog.text"
	].join(" ")
)
