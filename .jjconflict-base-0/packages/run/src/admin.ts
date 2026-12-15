/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * The admin module's types (docs/admin-module.md, lane C-MAIN): what a generated `admin/<root>.ts` holds for the
 * deploy verbs, every statement the engine's, run by the command line over a non-pipelined client.
 */
import type { Statement, VerifyCase } from "#run/program.ts"

/** `grizzle migrate`'s statements over the migration history table. */
export interface AdminHistory {
	/** Takes the history table's lock NOWAIT (55P03 when held). */
	readonly lock: Statement
	/** After a refused lock: per table, a waiting SHARE UPDATE EXCLUSIVE request; a row names each table still held. */
	readonly autovacuumProbe: Statement
	/** Every applied file: its folder, file and digest, in application order. */
	readonly applied: Statement
	/** Stores a file (folder, file, digest) as applied, in the transaction that applied it. */
	readonly record: Statement
	/** Sets the installation migrating, in a transaction of its own before a breaking migration's first change. */
	readonly fence: Statement
	/** Serves the given contracts (`text[]`) under the detected advice mode (`text`), the migration's last statement. */
	readonly serve: Statement
}

/** `grizzle verify`: the server's plan-advice mode and every statement's plan case. */
export interface AdminVerify {
	readonly adviceMode: Statement
	readonly cases: ReadonlyArray<VerifyCase>
}

/** `grizzle gc`: the objects no live binding references, and their drop. */
export interface AdminGc {
	readonly mark: Statement
	readonly sweep: Statement
}

/** A generated admin module's one export. */
export interface Admin {
	readonly format: "grizzle.admin"
	readonly version: 1
	readonly root: string
	readonly internals: string
	/** The digest of the schema description this module was generated from. */
	readonly description: string
	readonly serverChecks: Statement
	readonly history: AdminHistory
	readonly drift: Statement
	readonly verify: AdminVerify
	readonly gc: AdminGc
	readonly uninstall: Statement
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * The admin module's types: what a generated `admin/<root>.ts` holds for the deploy verbs, every statement the
 * engine's, run by the command line over a non-pipelined client.
 */
import type { Statement, UtilityStatement } from "#run/program.ts"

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
	 * The schemas outside the installation's own, and outside those of the installations its publications and imports
	 * connect it to (which the same transaction migrates), that the migrating role owns, or holds an object it owns in,
	 * itself or through a role it is a member of (`text`, each once): run first in the migration's transaction, before
	 * the lock; any row refuses it, naming the other installation, so no shared owner bridges two installations the
	 * migration does not install together.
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
	/** The first folder's installation row, ready, under the detected advice mode (`text`, Off or On); a second, 23505. */
	readonly install: Statement
	/**
	 * Ready to Migrating, in a transaction of its own before a breaking folder's first change: `transition`, which raises
	 * GZ002 (`grizzle__transition`) from any other state, so its transaction commits nothing.
	 */
	readonly fence: Statement
	/** Migrating to Ready with nothing applied, a failed folder given up; GZ002 from Ready. */
	readonly rollback: Statement
	/** A later folder's state move, from Ready, staying Ready; GZ002 from Migrating, its whole folder undone. */
	readonly serveFromReady: Statement
	/** A fenced folder's (or its retry's) state move, Migrating to Ready; GZ002 from Ready. */
	readonly serveRetry: Statement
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
	 * Writes the folder's generation (ordinal `int8`, folder `text`, contract `bytea`) in the transaction that applies it:
	 * one row per folder, a folder of no file included. The ordinal is its key and the folder unique; a contract may
	 * stand in several generations.
	 */
	readonly generation: Statement
	/**
	 * Every lease row, deployment (`text`), login (`text`) and member (`bytea`), in key order, as it stands: no join, no
	 * window. A lease is live while its row exists.
	 */
	readonly live: Statement
	/** Ends every lease of a deployment (`text`): the one explicit drain, when the deployment is gone. */
	readonly drain: Statement
	/**
	 * Whether the installer may grant CONNECT on the database (one `bool`): read before a folder that installs or retires
	 * a login, whose CONNECT it grants or revokes; false refuses the migration, naming the database.
	 */
	readonly connectGrantable: Statement
	/**
	 * The installation's one row: its state (`text`, ready or migrating) and advice mode (`text`). A Migrating left
	 * committed by a failed folder reads as itself.
	 */
	readonly installation: Statement
	/** Every accepted installation contract's id (`bytea`), in order: a rollback-eligible one with no lease included. */
	readonly accepted: Statement
	/**
	 * Every generation, contract (`bytea`), folder (`text`) and ordinal (`int8`), in ordinal order: the latest is the one
	 * the committed snapshot holds.
	 */
	readonly generations: Statement
	/**
	 * Every member of every installation contract the internals hold, contract (`bytea`), login (`text`) and member
	 * (`bytea`), in key order: read under the lock to confirm a folder installed exactly its snapshot's members.
	 */
	readonly members: Statement
}

/**
 * A generated admin module's one export (`admin/<root>.ts`): the installation's root and internals schema, its position
 * in the bundle's one apply order (the engine's: `grizzle migrate` applies the installations' folders in it, publishers
 * before readers, in its one transaction), and the statements of every deploy verb the engine implements, all the engine's. A verb the engine
 * does not implement yet has no member, never a placeholder.
 */
export interface Admin {
	readonly format: "grizzle.admin"
	readonly version: 3
	readonly root: string
	readonly internals: string
	readonly position: number
	readonly history: AdminHistory
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}
