/**
 * The admin module's types: what a generated `admin/<root>.ts` holds for the deploy verbs, every statement the
 * engine's, run by the command line over a pipelined client.
 */
import type { Statement, UtilityStatement } from "#run/program.ts"

/**
 * Compiler-printed two-transaction v1 -> v2 internals format migration statements for one installation: after all
 * pending v1-drafted folders have run on v1 internals, `grizzle migrate` runs TX 1 (expand, backfill, rename
 * `generation.ordinal`, replace functions in place), waits on the lock-free pre-cutover login-transaction drain
 * barrier, and runs TX 2 (`ddlPhase2`, dropping retired `installation.state`). `v1Install` and `v1Generation` are used
 * only while applying committed v1-drafted folders before the format upgrade.
 */
export interface AdminFormatUpgrade {
	readonly formatVersion: 2
	readonly formatDigest: string
	readonly v1Lock: UtilityStatement
	readonly installationLock: UtilityStatement
	readonly v1Install: Statement
	readonly v1Generation: Statement
	readonly v1Installation: Statement
	readonly v1Generations: Statement
	readonly ddlBeforeUpdate: ReadonlyArray<UtilityStatement>
	readonly updateRow: ReadonlyArray<UtilityStatement>
	readonly ddlAfterUpdate: ReadonlyArray<UtilityStatement>
	readonly ddlPhase2: ReadonlyArray<UtilityStatement>
	readonly functionsOff: ReadonlyArray<UtilityStatement>
	readonly functionsOn: ReadonlyArray<UtilityStatement>
	readonly invokerFunctions: ReadonlyArray<UtilityStatement>
}

/** `grizzle migrate`'s statements over the installation's internals tables. */
export interface AdminHistory {
	/**
	 * The lock-table entries a first install of the installation takes in the migration's one transaction, every lock
	 * tag counted as an entry (the compiler's Migrate.Demand): what `grizzle migrate` holds against the server's lock table
	 * before BEGIN (lockCapacity), and what a cluster sizes its lock table by, never a typed number.
	 */
	readonly migrationLocks: number
	/**
	 * The server's lock table's capacity (`int8`), every transaction's together: max_locks_per_transaction x (max_connections
	 * + autovacuum_worker_slots + max_worker_processes + max_wal_senders + 2 + max_prepared_transactions), PostgreSQL 19's
	 * NLOCKENTS. Read before BEGIN.
	 */
	readonly lockCapacity: Statement
	/**
	 * The superuser-only extensions the installation's types live in that the database's extensions schema lacks, each
	 * its name and that schema (`text`, `text`): read before any folder's transaction; any row refuses the migration,
	 * since only a superuser creates such an extension.
	 */
	readonly extensionsAbsent: Statement
	/**
	 * The running role's standing (`bool` superuser, `bool` may create roles, `bool` may create in the database, `text` the
	 * plan-advice mode the server gives it, Off or On, `text` the database): read before any folder and checked against the
	 * installer and the plan-advice switch the configuration states.
	 */
	readonly installer: Statement
	/**
	 * The role `$1` (`text`, one of the committed snapshot's) if it stands and the running role holds no ADMIN OPTION on it
	 * (`text`, no row otherwise): a managed administrator acts for each owner role, which needs that option.
	 */
	readonly unadministered: Statement
	/** Every stored large object (`int8` id, `text` owner), in id order: grizzle writes none. */
	readonly largeObjects: Statement
	/**
	 * The schemas outside those of every installation of the project (which one transaction migrates as one role,
	 * connected or not) that the migrating role owns, or holds an object it owns in, itself or through a role it is a
	 * member of (`text`, each once): run first in the migration's transaction, before the lock; any row refuses it,
	 * naming those schemas, so the migrating role owns nothing that belongs to no installation it migrates.
	 */
	readonly ownerForeign: Statement
	/**
	 * Locks every internals table a folder reads or writes, SHARE ROW EXCLUSIVE NOWAIT (55P03 when held): a lease
	 * registered meanwhile waits for the folder's COMMIT, so `live` read under it is every lease there is.
	 */
	readonly lock: UtilityStatement
	/**
	 * The retirement barrier: `LOCK TABLE` the accepted contracts and the leases `IN ACCESS EXCLUSIVE MODE NOWAIT`, run first
	 * in a folder's transaction when the folder retires a contract; 55P03 while any call holds the call gate.
	 */
	readonly retirement: { readonly lock: UtilityStatement }
	/** Every applied file: its folder (`text`), file (`text`) and digest (`bytea`), in application order. */
	readonly applied: Statement
	/**
	 * Stores one file's receipt, ordinal (`int8`), folder (`text`), file (`text`) and digest (`bytea`), in the transaction
	 * that applies it, after its folder's generation.
	 */
	readonly receipt: Statement
	/** The first folder's installation row (`ready`, `internals_version = 2`), cache probe row and format_history row; a second, 23505. */
	readonly install: Statement
	/**
	 * Ready to MigratingCrossing, in a transaction of its own before a parallel crossing: `transition`, which raises
	 * GZ002 (`grizzle__transition`) from any other state, so its transaction commits nothing.
	 */
	readonly fence: Statement
	/** MigratingCrossing to Ready with nothing applied; GZ002 from any other state. */
	readonly rollback: Statement
	/** A later folder's state move, from Ready, staying Ready; GZ002 from any other state. */
	readonly serveFromReady: Statement
	/** A successor folder's state move, MigratingCrossing to Ready; GZ002 from any other state. */
	readonly serveRetry: Statement
	/** CAS helper advancing Stage 2 (`staging_arm`) with explicit `pending_no_tx` claim/effect/clear-and-append; GZ002 on mismatch. */
	readonly advanceStaging: Statement
	/** CAS helper entering `applying_serving` or `applying_fenced` from `ready`, `staging` or `migrating_crossing`; GZ002 on mismatch. */
	readonly enterApplying: Statement
	/** CAS helper advancing `applying_arm` (`commit_tx`, `claim_no_tx`, `complete_no_tx`); GZ002 on mismatch. */
	readonly advanceApplying: Statement
	/** CAS helper finishing a staged or applying folder back to `ready` once `pending_no_tx` is empty; GZ002 on mismatch. */
	readonly finishApplying: Statement
	/** Sets the installation's advice mode (`text`, Off or On) in the folder's transaction. */
	readonly adviceMode: Statement
	/** Withdraws every accepted contract, in the folder's transaction, before `accept` states the new set. */
	readonly withdraw: Statement
	/** Accepts one installation contract (its id, `bytea`), one the internals hold (23503 otherwise); again, nothing. */
	readonly accept: Statement
	/** Holds one installation contract (its id, `bytea`); holding it again changes nothing. */
	readonly contract: Statement
	/** Holds one member of a contract: its id (`bytea`), the login (`text`), its member (`bytea`); again, nothing. */
	readonly member: Statement
	/**
	 * Writes the folder's generation (`generation_ordinal` `int8`, `folder` `text`, `contract` `bytea`) in the transaction
	 * that applies it: one row per folder, a folder of no file included.
	 */
	readonly generation: Statement
	/**
	 * Every lease row, deployment (`text`), login (`text`) and member (`bytea`), in key order, as it stands: no join, no
	 * window. A lease is live while its row exists.
	 */
	readonly live: Statement
	/**
	 * Ends every lease of a deployment (`text`): the one explicit drain, when the deployment is gone, which
	 * `grizzle drain` runs.
	 */
	readonly drain: Statement
	/**
	 * Whether the installer may grant CONNECT on the database (one `bool`): read before a folder that installs or retires
	 * a login, whose CONNECT it grants or revokes; false refuses the migration, naming the database.
	 */
	readonly connectGrantable: Statement
	/**
	 * The installation's one row: its lifecycle tag (`text`), advice mode (`text`), internals version (`int4`), and active
	 * folder (`text`, empty outside `staging`/`applying_*`).
	 */
	readonly installation: Statement
	/** Every accepted installation contract's id (`bytea`), in order: a rollback-eligible one with no lease included. */
	readonly accepted: Statement
	/**
	 * Every generation, contract (`bytea`), folder (`text`) and generation_ordinal (`int8`), in ordinal order: the latest
	 * is the one the committed snapshot holds.
	 */
	readonly generations: Statement
	/**
	 * Every member of every installation contract the internals hold, contract (`bytea`), login (`text`) and member
	 * (`bytea`), in key order: read under the lock to confirm a folder installed exactly its snapshot's members.
	 */
	readonly members: Statement
	/** Compiler-printed v1 -> v2 internals format migration statements for this installation. */
	readonly formatUpgrade: AdminFormatUpgrade
}

/**
 * A generated admin module's one export (`admin/<root>.ts`): the installation's root and internals schema, its position
 * in the bundle's one apply order (the engine's: `grizzle migrate` applies the installations' folders in it, publishers
 * before readers, in its one transaction), and the statements of every deploy verb the engine implements, all the engine's. A verb the engine
 * does not implement yet has no member, never a placeholder.
 */
export interface Admin {
	readonly format: "grizzle.admin"
	readonly version: 4
	readonly root: string
	readonly internals: string
	readonly position: number
	readonly history: AdminHistory
}
