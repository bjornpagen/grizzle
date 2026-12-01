import type { MigrateStage } from "#adapter/migrate/errors.ts"
import type { CliStage } from "#cli/errors.ts"
import { formatRefusal, servedFileFix } from "#compiler/plan/migrate.ts"
import type { OwnCondition } from "#compiler/plan/migration.ts"

interface Refusal {
	readonly problem: string
	readonly fix: string
}

/**
 * Every refusal the command line prints, with its fix.
 *
 * `grizzle check` and `grizzle migrate` print each finding as `<where>: <problem>; <fix>`, and every refusal of a
 * command names its fix on its own line. The texts live here, in one table, because the skill file
 * (skills/grizzle/SKILL.md) documents each of them and a test checks that it does: a refusal added here without its
 * documentation fails that test. Each stage of the apply runner (packages/grizzle/src/adapter/migrate/errors.ts) and of the command line
 * (errors.ts) has its fix here too, typed by the stage, so a new stage cannot go undocumented.
 *
 * An ordered roster's handles out of their codes' order are refused, by `grizzle check` and by `grizzle generate`, with
 * one fix, as the engine's refusal states it (ir/codes.ts reorderFix): a stored code never changes meaning, so an ordered roster's order,
 * its comparison order, is its codes' order, and a new handle goes after every handle declared before it; a roster
 * whose order means nothing is closed.unordered, whose handles any order declares.
 */
const appendHandles =
	"append new handles, since an ordered roster's order is its codes' order, or declare the roster closed.unordered where its order means nothing"

/** The findings of `grizzle check`, which `grizzle migrate` runs first. */
export const refusalText = {
	strayInstallation: {
		problem: "the migrations directory holds a directory that is no configured installation's",
		fix: "delete the directory: removing an installation is deleting its migrations directory (and running grizzle uninstall against each database that holds it), and a schema renamed in code leaves its old directory, whose rows' loss its new name's first draft decided"
	},
	ungenerated: {
		problem: "the schemas or their logins differ from snapshot.json (an ungenerated change)",
		fix: "run grizzle generate"
	},
	workloadAccess: {
		problem: "a workload program's access differs from snapshot.json (an ungenerated change)",
		fix: "run grizzle generate"
	},
	derivedFacts: {
		problem:
			"the derived facts snapshot.json records differ from the ones the schemas compile to, or are missing (an ungenerated change)",
		fix: "run grizzle generate, which writes snapshot.json again and drafts no migration"
	},
	manifestRecord: {
		problem:
			"manifest.json's record of the snapshot differs from the one the schemas compile to (an ungenerated change)",
		fix: "run grizzle generate, which writes manifest.json again and drafts no migration"
	},
	servedStale: {
		problem:
			"the login's served file differs from what its workload compiles to under snapshot.json (an ungenerated change)",
		fix: servedFileFix
	},
	servedMissing: {
		problem: "the login has no served file beside snapshot.json (an ungenerated change)",
		fix: "run grizzle generate, which writes the served file"
	},
	servedExtra: {
		problem: "the served file is of a login the configuration does not list over the schema",
		fix: "run grizzle generate, which removes the served file"
	},
	moduleStale: {
		problem:
			"the login's served module differs from the one generate writes beside its served file (an edited or ungenerated module)",
		fix: "run grizzle generate, which writes the served module again; never edit it by hand"
	},
	moduleMissing: {
		problem: "the login has no served module beside its served file (an ungenerated change)",
		fix: "run grizzle generate, which writes the served module"
	},
	moduleExtra: {
		problem: "the served module is of a login the configuration does not list over the schema",
		fix: "run grizzle generate, which removes the served module"
	},
	documentStale: {
		problem:
			"the login's OpenAPI document differs from the one its served file gives (an ungenerated change)",
		fix: "run grizzle generate, which writes the OpenAPI document again"
	},
	documentMissing: {
		problem: "the login has no OpenAPI document beside snapshot.json (an ungenerated change)",
		fix: "run grizzle generate, which writes the OpenAPI document"
	},
	documentExtra: {
		problem: "the OpenAPI document is of a login the configuration does not list over the schema",
		fix: "run grizzle generate, which removes the OpenAPI document"
	},
	compile: {
		problem: "the schema or a login's workload does not compile",
		fix: "fix the schema or workload it names, then run grizzle generate"
	},
	undeclaredDrop: {
		problem:
			"the schema no longer holds a name snapshot.json holds, and no --drop or --rename declares what became of it",
		fix: "run grizzle generate <config> --drop <name>, or --rename <old>=<new> where it was renamed"
	},
	rosterReordered: {
		problem:
			"an ordered roster declares a handle before one that holds a lower code in snapshot.json",
		fix: appendHandles
	},
	placeholder: {
		problem: "unresolved placeholder",
		fix: "write the value or the UPDATE, then delete the marker line"
	},
	confirm: {
		problem: "unconfirmed group",
		fix: "keep every statement below the marker as drafted, then delete the two marker lines"
	},
	literalPack: {
		problem:
			"a closed constant's literal pack was edited after it was drafted: its literal, its comment and its function's name no longer agree",
		fix: "restore the file from git, or regenerate; never hand-edit a literal pack"
	},
	unresolvedLoss: {
		problem:
			"unresolved data loss: a schema's first migration starts it empty beside a schema the configuration no longer lists, and the statement that loses that schema's rows is still commented",
		fix: "to start the new schema empty, uncomment the statement below its -- grizzle: data loss line; to keep the rows, keep the old schema's name and delete the folder"
	},
	unreadableSnapshot: {
		problem:
			"snapshot.json and manifest.json do not decode as a snapshot, or are the snapshot of another schema",
		fix: "restore them from git"
	},
	snapshotFormat: formatRefusal.snapshot,
	unreadableMeta: {
		problem: "meta.json does not decode as a migration's meta.json, or names another schema",
		fix: "restore it from git"
	},
	brokenChain: {
		problem: "broken chain: this migration does not start where the previous one ends",
		fix: "regenerate; never hand-edit meta.json"
	},
	chainEnd: {
		problem: "broken chain: the newest migration does not reach snapshot.json",
		fix: "regenerate; never hand-edit meta.json"
	},
	folderName: {
		problem: "a migration folder is named <YYYYMMDDHHMMSS>_<name>",
		fix: "fix the file: rename the folder, or move it out of the migrations directory"
	},
	forkedChain: {
		problem: "forked chain: two migrations share a timestamp, so both were drafted on one chain",
		fix: "keep one of the two and the snapshot.json its line reached, delete the other, and run grizzle generate again for its change (--custom --name for a custom migration's)"
	},
	fileName: {
		problem: "a migration file is named NN-<words>.sql, one per NN",
		fix: "fix the file: rename it to NN-<words>.sql with an NN of its own"
	},
	transactionControl: {
		problem:
			"a migration file runs as one transaction, or each statement alone with -- grizzle: no-transaction, and never controls the transaction itself",
		fix: "fix the file: delete the transaction control; SAVEPOINT and ROLLBACK TO are allowed"
	},
	misplacedNoTransaction: {
		problem: "-- grizzle: no-transaction counts only as a file's first line",
		fix: "fix the file: move the marker to the first line, or delete it"
	},
	strayEntry: {
		problem: "the migrations directory holds what grizzle generate never writes",
		fix: "fix the file: remove it, or move it out of the migrations directory"
	}
} as const satisfies Readonly<Record<string, Refusal>>

/** The fix of each stage at which `grizzle migrate` stops (packages/grizzle/src/adapter/migrate/errors.ts). */
export const migrateStageFix: Readonly<Record<MigrateStage, string>> = {
	connect:
		"check the configuration's connection: its host, port, database, role, password and CA, or its Unix socket's directory and port and the server's pg_hba.conf local line",
	stack: "have a superuser raise the server's max_stack_depth to at least 2MB, its default",
	blocks:
		"run grizzle migrate against a server built with PostgreSQL's default block_size, 8192 bytes: a server's block size is fixed when it is built",
	advice:
		"have a superuser load pg_plan_advice for the database (ALTER DATABASE <database> SET session_preload_libraries = 'pg_plan_advice') or the server (shared_preload_libraries = 'pg_plan_advice', a restart), with no role setting its own session_preload_libraries, then run grizzle migrate again",
	wal: "have a superuser set the server's wal_level to replica, its default, or logical, and restart it",
	owner: "connect as the role that owns the schema",
	input: "run grizzle check and fix what it reports",
	busy: "wait for the other grizzle migrate to finish, then run it again",
	ledger: "the ledger was changed by hand; restore it from a backup",
	edited: "restore the applied files from git; put new steps in a new migration",
	order: "restore the migrations directory from git, then run grizzle check",
	marker: "resolve the markers, delete the marker lines, then run grizzle check",
	decision: "decide each data loss as its -- grizzle: data loss line says, then run grizzle check",
	locks:
		"have the server's operator raise max_locks_per_transaction (a restart) or max_connections to what the refusal names, then run grizzle migrate again",
	statement:
		"fix the failing file (an applied file stays as it is), then run grizzle migrate again",
	record: "run grizzle migrate again: the failed file rolled back with its ledger row",
	commit: "run grizzle migrate again: the ledger tells whether the file committed",
	replication:
		"have a superuser give the decoder login the REPLICATION attribute, or on Amazon RDS a membership in rds_replication, then run grizzle migrate again",
	drift:
		"undo the change made outside a migration, or reach the snapshot with a new migration (grizzle generate <config> --custom --name <name>)",
	unchecked:
		"the check changed nothing: run grizzle drift again, and report it with this output if it is refused the same way",
	uninstall:
		"nothing was dropped: revoke or drop what the DETAIL names in the database it names, a grant to a role of the installation made outside it, then run grizzle uninstall again"
}

/**
 * The fix of each condition a role fails by itself, as generate prints it under a SERIALIZABLE role, one per own reason
 * (packages/engine/src/analysis/isolation/certify.ts, its conditions' doc): what the role's schema or workload must
 * become for the condition to hold. A condition another role that runs SERIALIZABLE fails it by has no fix of its own:
 * generate prints "fix login L, role R first" for that role (GivenCondition).
 */
export const isolationFix: Readonly<Record<OwnCondition, string>> = {
	form: "move each ChangeSet that inserts into a relation whose primary key holds a range to a role of its own, which runs SERIALIZABLE: such a write has no READ COMMITTED form",
	facts:
		"name no table or function in the role's ChangeSets that is no relation of the installation; where grizzle named it (a function of its own, named __), report the line to grizzle",
	members:
		"write through a ChangeSet in the login's workload, or state neither write nor insert on the role: a role that writes by direct SQL alone is judged to write all its grants permit",
	privileges:
		"state insert, not write, on the relation, and let no role update or delete a relation the role writes: record each change as an inserted fact",
	laws: "make each law over the relation native, a key or a foreign key PostgreSQL checks, or one the write can break only by the row it inserts, as one row of a match",
	absence:
		"read no absence (NOT EXISTS, a negation) and no count of a relation the role writes, in any role's ChangeSet: state the fact as a row and read it by its key",
	snapshot:
		"read every row other calls write in one statement, by a whole declared key of an insert-only relation, a family's counted members or a relation no role writes, beside no foreign key check of rows other calls write",
	pivot:
		"in a ChangeSet that reads other calls' rows and writes, read them only positively, each by a whole declared key of an insert-only relation, a family's counted members or a relation no role writes, join every row it writes with each of them, and check foreign keys only of rows no role updates"
}

/**
 * A stage whose every refusal states its own fix, so the command line prints no fix of the stage beneath it: `config`,
 * whose refusals each name the file, the setting or the export to fix, or the compiler's refusal of a schema or login,
 * whose own fix (an unrepresentable key's bound, say) a line for the whole stage would only contradict.
 */
type OwnFixStage = Extract<CliStage, "config">

/** The fix of each stage at which the command line itself refuses (errors.ts), but a stage whose refusals state their
 * own (OwnFixStage). */
export const cliStageFix: Readonly<Record<Exclude<CliStage, OwnFixStage>, string>> = {
	usage: "run grizzle --help for the commands",
	environment:
		"unset the variable it names in the environment grizzle runs in, then run the command again",
	filesystem: "fix the migrations directory, then run grizzle check",
	snapshot: "restore snapshot.json, manifest.json and the migration folders from git",
	format: formatRefusal.snapshot.fix,
	codes: appendHandles,
	generate: "fix the schema or workload it names, then run grizzle generate again"
}
