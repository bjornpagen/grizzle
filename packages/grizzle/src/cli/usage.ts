import { fileNameMaxBytes } from "#compiler/plan/usage.ts"

/**
 * The command line's usage, which the bin answers without loading the command line (bin.ts): what `--help` prints and
 * when a command line asks for it, and where its arguments begin in process.argv. It loads no module but the layout of
 * a migration folder's name, whose bound the usage states, so `grizzle --help` loads none of the engine.
 */

/**
 * Where the command line's own arguments begin in process.argv, after Node's executable and the program's entry point
 * (https://nodejs.org/docs/v26.13.0/api/process.html#processargv: "The first element will be process.execPath. [...] If
 * a program entry point was provided, the second element will be the absolute path to it. The remaining elements are
 * additional command-line arguments.").
 *
 * @formatConstant Node's process.argv: its executable, the program's entry point, then the arguments
 */
export const argumentsStart = 2

/** What `--help` prints: the usage of every command and option. */
export const helpText = `Usage:
  grizzle generate <config> [--name <name>] [--installation <key>] [--rename <old>=<new>]... [--drop <old>]...
                   [--writes <Relation>(<field>, ...)]... [--phases]
      draft the next migration from the schemas' changes
  grizzle generate <config> --custom --name <name> [--installation <key>] [--phases]
      an empty migration for data steps
  grizzle draft-key <config> [generate's options]
      the key of the draft generate makes with these options: the SHA-256 of every input it reads
  grizzle check <config> [--phases]
      generated, resolved and untampered? (offline)
  grizzle plan <config> [--installation <key>] [--former-role-prefix <prefix>]
      what migrate would apply, one line a schema ending COMPATIBLE or BREAKING (applies nothing; exit 3 on BREAKING),
      binding a crossing's former roles as migrate with the same --former-role-prefix would
  grizzle migrate <config> --lock-wait <seconds> [--installation <key>] [--former-role-prefix <prefix>]
                  [--ready line|file:<path>]
      apply pending migrations, waiting at most <seconds> for a folder's locks taken at once, then check the
      database against the snapshot as drift does; --former-role-prefix names the role prefix the roles a
      crossing renames stand under, where it is not the connection's; --ready holds the run, once its offline
      work is done, until a line on its standard input (line) or until the file <path> exists (file:<path>),
      where without it the run goes at once
  grizzle drift <config> [--installation <key>]
      does the database match the snapshot? (applies nothing; migrate ends with this check)
  grizzle vacuum-analyze <config> [--installation <key>]
      VACUUM and ANALYZE every table of the installation, freezing its immutable relations' rows, once a load's
      rows have committed
  grizzle reindex <config> [--installation <key>]
      rebuild every index of the installation's tables, packing them, once a bulk load's last phase has
      committed and before vacuum-analyze, with no other session connected
  grizzle names <config> [--installation <key>]
      each hashed object's PostgreSQL name and what it is
  grizzle roles <config> [--installation <key>]
      the installation's PostgreSQL roles in the cluster
  grizzle uninstall <config> [--installation <key>]
      drop one installation's schemas, with every row they hold, and its roles

<config> is the configuration file, whose default export is defineConfig({ ... }): an absolute path, or
one relative to the directory grizzle runs in. migrate, drift, vacuum-analyze, reindex, roles and uninstall connect
with the configuration's connection only. migrate, drift, vacuum-analyze, reindex, names, roles and uninstall read the
installations the migrations directory commits, and take --installation alone: one committed installation (its
key), accepted only when the directory commits several, and required there
by uninstall.

Options of generate and draft-key, as --flag value or --flag=value, anywhere after the command:
  --custom          an empty folder for data steps, named by --name
  --name <name>     the folder's name: lowercase words joined by _ or -, the folder's whole name
                    <ordinal>_<name> at most ${fileNameMaxBytes} bytes; without it a drafted folder is
                    named after its change
  --installation <key>   only this configured installation, by its key;
                    accepted only when the configuration declares several installations, and required
                    there with --custom, --rename, --drop or --writes
  --rename <old>=<new>
                    a rename the draft makes, once per name: Relation=Relation,
                    Relation.field=Relation.field, Roster#handle=Roster#handle, @login=@login or
                    %Level=%Level; a handle keeps its code, a login its role, with its password and
                    grants, and a level its schema, with everything in it
  --drop <old>      a drop the draft makes, once per name: Relation, Relation.field, Roster#handle,
                    @login, %Level or !<schema>.<table>, a table this grizzle installs no more, dropped
                    only where it holds no row; every drop of a name the schema no longer holds is
                    declared, by --rename or --drop
  --writes <Relation>(<field>, ...)
                    the fields of a relation the data steps written in the draft's Structure
                    rewrite in place, once per relation: the draft drops each foreign key whose
                    referenced columns they are before those steps, and adds it again after them
  --phases         report each phase on stderr as it starts and ends, a line each:
                    grizzle phase <phase> <start|end> t=<s> cpu=<s> heapUsed=<MB> heapTotal=<MB>
                    rss=<MB> external=<MB>, then grizzle phase done ... peakHeapUsed=<MB>;
                    check takes it too`

/** Whether an argument asks for the usage: `--help` or `-h`. */
const isHelp = (arg: string): boolean => arg === "--help" || arg === "-h"

/**
 * Whether a command line asks for the usage alone: no argument, or `--help` or `-h` anywhere in it, before or after the
 * command, which the bin answers before it loads the command line, and the command line's parse alike (args.ts
 * parseArgs).
 */
export const helpAsked = (argv: ReadonlyArray<string>): boolean => {
	if (argv.length === 0) {
		return true
	}
	for (const arg of argv) {
		if (isHelp(arg)) {
			return true
		}
	}
	return false
}
