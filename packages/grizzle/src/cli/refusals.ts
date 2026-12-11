import type { MigrateFix } from "#adapter/migrate/errors.ts"
import type { ChainBreak, TreeRefused } from "#cli/errors.ts"
import { formatRefusal, servedFileFix } from "#compiler/plan/migrate.ts"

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
 * documentation fails that test. Each fix a refusal of the apply runner (packages/grizzle/src/adapter/migrate/errors.ts
 * MigrateFix) or of the command line (cliFix, CliError fix) names is here too, typed by the fix, so a new one cannot go
 * undocumented.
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
		fix: "run grizzle uninstall <config> --schema <the directory's name> against each database that holds it (no --schema where the directory commits it alone), then delete the directory: removing an installation is uninstalling it and deleting its migrations directory, and a schema renamed in code leaves its old directory, whose rows' loss its new name's first draft decided"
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
			"the derived facts snapshot.json records or the report manifest.json records differ from the ones the schemas compile to, or are missing (an ungenerated change)",
		fix: "run grizzle generate, which writes snapshot.json and manifest.json again and drafts no migration"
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
	flightsStale: {
		problem:
			"the schema's flight file differs from what its logins' workloads compile to under snapshot.json, so flights/manifest.json's generation is not the one every served file calls (an ungenerated change)",
		fix: "run grizzle generate, which writes the schema's flights and every served file again, then grizzle migrate"
	},
	flightsExtra: {
		problem:
			"the schema holds flights, though no login of the configuration is over it (an ungenerated change)",
		fix: "run grizzle generate, which removes the flights directory"
	},
	flightsMissing: {
		problem:
			"the schema has no flights directory beside snapshot.json, the generation its served files call (an ungenerated change)",
		fix: "run grizzle generate, which writes the schema's flights, then grizzle migrate"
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
	metaFormat: formatRefusal.meta,
	unreadableMeta: {
		problem: "meta.json does not decode as a migration's meta.json, or names another schema",
		fix: "restore it from git"
	},
	brokenChain: {
		problem: "broken chain: this migration does not start where the previous one ends",
		fix: "restore the folder's meta.json and the folders before it from git; never hand-edit meta.json"
	},
	chainEnd: {
		problem: "broken chain: the newest migration does not reach snapshot.json",
		fix: "restore snapshot.json, manifest.json and the migration folders from git, the ones generate wrote together"
	},
	folderName: {
		problem: "a migration folder is named <ordinal>_<name>",
		fix: "rename the folder, or move it out of the migrations directory"
	},
	forkedChain: {
		problem: "forked chain: two migrations share an ordinal, so both were drafted on one chain",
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
	variable: {
		problem:
			'a migration statement names a psql variable no installation fills: each is :"DBNAME" or a role\'s name as grizzle generate writes it',
		fix: "fix the file: restore the variable as grizzle generate wrote it, or write a slice with a space after its colon"
	},
	slotRewritten: {
		problem:
			"a statement grizzle drafted in the place of a migration's data steps was deleted, rewritten or moved",
		fix: "restore the drafted statements from git and write your own beside them, after SET CONSTRAINTS ALL IMMEDIATE, or write a custom migration (grizzle generate --custom)"
	},
	modeChanged: {
		problem:
			"a drafted file's first line says it runs in another mode than its draft does: one transaction, or each statement alone with -- grizzle: no-transaction",
		fix: "restore the file's first line as grizzle generate wrote it, or write statements that run in another mode in a custom migration (grizzle generate --custom)"
	},
	misplacedNoTransaction: {
		problem: "-- grizzle: no-transaction counts only as a file's first line",
		fix: "fix the file: move the marker to the first line, or delete it"
	},
	snapshotFiles: {
		problem:
			"the schema's directory holds one of snapshot.json and manifest.json without the other, or migration folders without either",
		fix: "restore snapshot.json and manifest.json from git"
	},
	noMeta: {
		problem: "a migration folder holds no meta.json, or a meta.json that is no file",
		fix: "restore the folder's meta.json from git"
	},
	brokenParts: {
		problem:
			"a file's parts lay out no file grizzle generate writes: a file in parts is its parts numbered from 1 with none missing, at least two, and no whole file beside them",
		fix: "restore the file's parts from git"
	},
	notUtf8: {
		problem: "a file of the migrations directory is not UTF-8 text",
		fix: "restore the file from git"
	},
	strayEntry: {
		problem: "the migrations directory holds what grizzle generate never writes",
		fix: "fix the file: remove it, or move it out of the migrations directory"
	}
} as const satisfies Readonly<Record<string, Refusal>>

/** Each fix a refusal of `grizzle migrate` names (packages/grizzle/src/adapter/migrate/errors.ts MigrateFix). */
export const migrateFix: Readonly<Record<MigrateFix, string>> = {
	connect:
		"check the configuration's connection: its host, port, database, role, password and CA, its Unix socket's directory and port and the server's pg_hba.conf local line, or its WebSocket's URL",
	stack: "have a superuser raise the server's max_stack_depth to at least 2MB, its default",
	blocks:
		"run grizzle migrate against a server built with PostgreSQL's default block_size, 8192 bytes: a server's block size is fixed when it is built",
	advice:
		"have a superuser load pg_plan_advice for the database (ALTER DATABASE <database> SET session_preload_libraries = 'pg_plan_advice') or the server (shared_preload_libraries = 'pg_plan_advice', a restart), with no role setting its own session_preload_libraries, then run grizzle migrate again",
	wal: "have a superuser set the server's wal_level to replica, its default, or logical, and restart it",
	owner: "connect as the role that owns the schema",
	input: "run grizzle check and fix what it reports",
	busy: "wait for the other grizzle migrate or uninstall to finish, then run it again",
	ledger: "the ledger was changed by hand; restore it from a backup",
	compile:
		"grizzle could not compile its own ledger statements for the schema, as the refusal says: fix what it names, then run the command again",
	edited: "restore the applied files from git; put new steps in a new migration",
	order: "restore the migrations directory from git, then run grizzle check",
	marker: "resolve the markers, delete the marker lines, then run grizzle check",
	decision: "decide each data loss as its -- grizzle: data loss line says, then run grizzle check",
	locks:
		"have the server's operator raise max_locks_per_transaction (a restart) or max_connections to what the refusal names, then run grizzle migrate again",
	read: "the server refused a read the command makes before any folder runs, as its SQLSTATE says: fix what it names, such as a privilege the connecting role lacks, then run the command again",
	statement:
		"fix the failing file (an applied file stays as it is), then run grizzle migrate again",
	drifted:
		"run grizzle drift to see what changed outside any migration, undo it, then run grizzle migrate again",
	sessionHeld:
		"end the session that holds the temporary object the DETAIL names, or let it end, then run grizzle migrate again",
	rows: "change or delete those rows in a data step first, preferably a custom migration (grizzle generate --custom) drafted before this one, or, now that this folder resumes where it stopped, outside any migration: delete an immutable relation's rows and insert them again, never UPDATE them",
	inUse:
		"grizzle ends no leader: stop the leaders of the deployment before this one (a one-time outage), then run the command again",
	record: "run grizzle migrate again: the failed file rolled back with its ledger row",
	noLedger:
		"apply the schema's migrations from its first, which creates its ledger: restore the migrations directory from git, then run grizzle migrate again",
	commit: "run grizzle migrate again: the ledger tells whether the file committed",
	connection:
		"the connection was lost or the server ended the session, as the refusal says: once the server answers again, run the command again; the ledger tells what committed",
	answer:
		"grizzle could not read what the server or its driver answered: run the command again, and report it with this output if it is refused the same way",
	credentials:
		"fix the connection's signIn for the login it names: a password of printable ASCII from a secret it can read, iam on Amazon RDS, or peer; then run grizzle migrate again",
	unalterable:
		"have a superuser undo the hand change to the login it names, which no installation makes: revoke its SUPERUSER (ALTER ROLE <login> NOSUPERUSER), or give the migration identity its ADMIN OPTION back (GRANT <login> TO <migration identity> WITH ADMIN OPTION); then run grizzle migrate again",
	tracked:
		"have a superuser set pg_stat_statements.track to top or none, or pg_stat_statements.track_utility off, so no server record keeps a login's verifier, then run grizzle migrate again",
	signIn:
		"every file committed; the server refused the logins' sign-in, as its message says (a login it names dropped by hand, which a migration creates again only from its own folder): fix it, then run grizzle migrate again, which signs every login in again",
	replication:
		"have a superuser give the decoder login the REPLICATION attribute, or on Amazon RDS a membership in rds_replication, then run grizzle migrate again",
	drift:
		"undo the change made outside a migration, or reach the snapshot with a new migration (grizzle generate <config> --custom --name <name>)",
	unchecked:
		"the check changed nothing: run grizzle drift again, and report it with this output if it is refused the same way",
	proofs:
		"every folder applied and the catalog is the snapshot's: run grizzle migrate again, which checks it again and records its proofs",
	sizes:
		"every folder applied and the catalog is the snapshot's: run grizzle migrate again, which states the sizes of the relations counted empty unknown",
	vacuumAnalyze:
		"each table vacuumed before it, if any, stays vacuumed and analyzed: fix what the server's refusal names (a role that may not vacuum the table, 42501), then run grizzle vacuum-analyze again",
	reindex:
		"the indexes of each table rebuilt before it, if any, stay rebuilt: fix what the server's refusal names (a role that may not maintain the table, 42501; a session holding a lock on it), then run grizzle reindex again",
	retireFirst:
		"nothing ran: an older build still calls the generation it names; roll every build out onto the newest generation, run grizzle retire --keep <the generations still called>, then run grizzle migrate again",
	flights:
		"every folder applied; the flights' install or retire rolled back whole: fix what the server's refusal names, then run the command again",
	retire:
		"nothing was dropped: name in --keep every generation a running build still calls, at least one of each schema, each as flights/manifest.json or __generations records it",
	uninstall:
		"nothing was dropped: revoke or drop what the DETAIL names in the database it names, a grant to a role of the installation made outside it, then run grizzle uninstall again",
	uninstallRefused:
		"nothing was dropped: fix what the server's refusal names, then run grizzle uninstall again",
	database:
		"nothing was made or dropped: fix what the server's refusal names (a database of that name standing, a template another session is connected to, a leader streaming from a slot of the database, or the migration identity without CREATEDB), then run it again",
	unfit:
		"the database stands under another locale than the builtin provider's C.UTF-8 in UTF-8, which every installation assumes: drop it, or deploy to another database, which ensureDatabase makes under that locale",
	orphans:
		"the database is dropped and its installations' roles stand: fix what the server's refusal names, then drop the database again, which drops the roles nothing depends on",
	adopt:
		"nothing ran: the installation's roles stand with nothing depending on them, left by a database dropped beneath it; fix what the server's refusal names (a role the migration identity holds no ADMIN OPTION on, or one only a superuser may drop), then run grizzle migrate again"
}

/**
 * Each fix a refusal of the command line itself names that no finding of `grizzle check` names too (errors.ts CliError
 * fix): a reason's fix is a function of its whole variant, drawn from this table or, where `grizzle check` reports the
 * same fault, from the finding's own (refusalText, treeFinding, chainFinding), so check and generate tell one fault one
 * fix. A reason's message states what it found, never what to do.
 */
export const cliFix = {
	usage: "run grizzle --help for the commands",
	configFile:
		"name the configuration file as the command's argument, absolute or relative to the directory grizzle runs in",
	configLoad:
		"fix what the configuration's import threw, at the call site the refusal names, then run the command again",
	export:
		'export the configuration as default, built by defineConfig from @bjornpagen/grizzle with settings that read as data: export default defineConfig({ installations: () => import("..."), migrations: "...", rolePrefixBytes: 0, planAdvice: "pinned", connection })',
	configReads:
		"import none of the files grizzle generate writes from any module the configuration reaches, and import a login's served file from the running application's entry alone",
	setting: "fix the setting it names in the configuration file, then run the command again",
	installations: "fix the entry of the installations module it names, then run the command again",
	connection:
		"fix the configuration's connection as the refusal names it, then run grizzle migrate or grizzle drift again",
	environment:
		"unset the variable it names in the environment grizzle runs in, then run the command again",
	filesystem: "fix the migrations directory, then run grizzle check",
	placing:
		"restore each committed file the refusal lists as put in place from git, and delete each it lists that git does not hold, then run grizzle generate again",
	claimed:
		"delete the directory of the installation no database holds, or restore the migrations directory from git",
	findings: "fix each finding above as its own fix says, then run grizzle migrate again",
	codes: appendHandles,
	generate: "fix the schema or workload it names, then run grizzle generate again",
	customFirst:
		"draft the schema's first migration with grizzle generate, then the custom migration after it",
	uninstalledRole:
		"list the login with the role in the configuration's logins, then run grizzle generate",
	unsourcedLogin: "run grizzle generate and grizzle migrate with the login's workload",
	unrecordedWrite: "list the ChangeSet in the login's workload, then run grizzle generate",
	fileSize:
		"make what the file is generated from smaller (the schema for snapshot.json, the login's workload for its served file and OpenAPI document), splitting it where it holds more than one file can, then run grizzle generate again",
	draftInput:
		"make the input it names readable (the configuration and the modules it imports, the lockfile, the migrations directory, grizzle's own files), or, where no pnpm-lock.yaml stands at or above the configuration file, install the project's packages with pnpm, which writes it; then run grizzle draft-key again"
} as const satisfies Readonly<Record<string, string>>

/** The finding of `grizzle check` each fault of a schema's directory is, whose fix a refusal of it tells too. */
export const treeFinding = {
	notDirectory: "strayEntry",
	strayEntry: "strayEntry",
	strayServed: "strayEntry",
	strayDocument: "strayEntry",
	notAFile: "strayEntry",
	strayFlights: "strayEntry",
	halfFlights: "strayEntry",
	halfSnapshot: "snapshotFiles",
	unsnapshotted: "snapshotFiles",
	noMeta: "noMeta",
	brokenParts: "brokenParts",
	notUtf8: "notUtf8"
} as const satisfies { readonly [K in TreeRefused["fault"]["kind"]]: keyof typeof refusalText }

/** The finding of `grizzle check` each break of a committed chain is, whose fix generate's refusal of it tells too. */
export const chainFinding = {
	misnamed: "folderName",
	forked: "forkedChain",
	unreadableMeta: "unreadableMeta",
	foreignMeta: "unreadableMeta",
	brokenChain: "brokenChain",
	unreached: "chainEnd",
	diverged: "chainEnd"
} as const satisfies { readonly [K in ChainBreak["kind"]]: keyof typeof refusalText }
