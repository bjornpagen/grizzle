/**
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
	/**
	 * Every lease row: its contract and the folder whose snapshot holds that contract's generation, by contract. Read under
	 * the lock inside the folder's transaction; the engine admits the next folder against these live generations. A
	 * lease is live while its row exists (no window): only an explicit fence and drain deletes it.
	 */
	readonly live: Statement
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
}
