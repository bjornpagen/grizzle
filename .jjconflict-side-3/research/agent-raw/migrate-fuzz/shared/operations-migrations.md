## Migrations

`grizzle.config.ts`, whose default export is `defineConfig({ ... })`, and which every command names as its argument:

```ts
import net from "node:net"
import * as g from "@bjornpagen/grizzle"
import { Config, Effect } from "effect"
import pgDriver from "pg"
import { caPem } from "./src/certs.ts"

export default g.defineConfig({
	installations: () => import("./src/installations.ts"),
	migrations: "migrations",
	rolePrefixBytes: 0,
	connection: Effect.sync(() => ({
		driver: pgDriver,
		transport: {
			kind: "directTls",
			host: "db.internal",
			port: 5432,
			open: () => new net.Socket(),
			ca: caPem,
			servername: "db.internal"
		},
		database: "app",
		role: "app_owner",
		password: () =>
			Config.Redacted("MIGRATION_PASSWORD").pipe(
				Effect.mapError((cause) => new g.CredentialError({ cause }))
			)
	}))
})
```

Every setting is required, and nothing else is configurable:

- **`installations`**: the import of the module that exports `schemas` and `logins`, called only by `generate`,
  `check` and `draft-key`; `migrate`, `drift`, `roles`, `uninstall` and `names` read the committed migrations directory
  alone and load no schema. Keep the config file free of static imports of the schemas.
  - **`schemas`**: the installations, at least one, each listed by its top level, which installs every level below
    it. Two listed schemas over one root, one a level of the other among them, are refused.
  - **`logins`**: every login, and through them every role and workload, each over a level of a listed schema. A login
    over a schema no listed one holds is refused; a login not listed is not installed, nor are its roles. Login and
    role names are unique across an installation.
- **`migrations`**: the directory, absolute or relative to the config file's directory.
- **`rolePrefixBytes`**: the bytes of the longest role prefix any installation of the config is under, a fact of the
  deployment: the bytes of the prefix production's roles run under (`0` where they are at their stems, `9` for a
  prefix like `r20261120`); a test harness that installs each case under a prefix of its own states the longest such
  prefix's length. Every command
  refuses a login or role whose PostgreSQL role, `<prefix>__<stem>`, would pass PostgreSQL's
  63 bytes under a prefix that long, naming the role, its bytes and the limit, before anything is written, so
  `generate` never drafts a role `migrate` would cut short; and every command that connects refuses a connection whose
  `rolePrefix` is longer.
- **`connection`**: an Effect yielding where `migrate`, `drift`, `roles` and `uninstall` connect, as the
  role that owns the schemas, run under the command line's `FileSystem` and `Path`, so it reads a CA file as any Effect
  does; a failure or defect is refused as `ConnectionFailed`. Only they run it, so `generate`, `check` and `names` read
  no cluster setting and no CA file, and run in CI where no cluster is reachable. Its password is a function of the
  role signed in as, `(role) => Effect<Redacted, CredentialError>`, called for each connection attempt; over the
  server's Unix socket (`transport: { kind: "unixSocket", directory, port }`) it takes none, and over a WebSocket
  (`transport: { kind: "webSocket", url, open }`) none either. Its `rolePrefix`, which `DbLayer.make` takes too, is the
  installation's own, optional: see "Two installations on one cluster" below.

grizzle reads no file you don't name and no environment variable for where to connect: the config reads its own
credentials.

```text
grizzle generate <config> [--name <name>] [--schema <schema>] [--rename <old>=<new>]... [--drop <old>]...
        [--writes <Relation>(<field>, ...)]... [--phases]
    draft the next migration from the schemas' changes
grizzle generate <config> --custom --name <name> [--schema <schema>] [--phases]
    an empty migration for data steps
grizzle draft-key <config> [generate's options]
    the key of the draft generate makes with these options: the SHA-256 of every input it reads
grizzle check <config> [--phases]
    generated, resolved and untampered? (offline)
grizzle migrate <config> [--schema <schema>]
    apply pending migrations, then check the database against the snapshot as drift does
grizzle drift <config> [--schema <schema>]
    does the database match the snapshot? (applies nothing; migrate ends with this check)
grizzle names <config> [--schema <schema>]
    each hashed object's PostgreSQL name and what it is
grizzle roles <config> [--schema <schema>]
    the installation's PostgreSQL roles in the cluster
grizzle uninstall <config> [--schema <schema>]
    drop one installation's schemas, with every row they hold, and its roles
```

`migrate`, `drift`, `names`, `roles` and `uninstall` take the installations the migrations directory commits, and
`--schema` alone, which chooses one of them by its declared name or its PostgreSQL schema, as `generate`'s chooses a
configured schema: it is accepted only when the directory commits several, and `uninstall`, which drops one
installation, needs it there, refusing to choose for you (`SchemaChoiceRefused`, a usage error).

`--name` is lowercase ASCII letters and digits in words joined by `_` or `-`, at most 240 characters, so that the folder `<timestamp>_<name>` fits
one file name (NAME_MAX, 255 bytes); without it, a drafted folder is named after its change. The timestamp is the
committed chain's, never a clock's: a schema's first folder is `19700101000000`, each later one the second after the
newest folder's, so two drafts on one chain (two lines of work merged) share a timestamp, which `generate`, `check` and
`migrate` refuse as a forked chain. `--schema` is accepted only when the config lists several schemas, and required
there with `--custom`, `--rename`, `--drop` or `--writes`. `--phases`, which `check` takes too, reports each phase of
the run on stderr as it starts and ends, and changes nothing else the command writes or prints. Exit codes: 0 ok, 1
refused, 2 usage error, 130 interrupted.

The loop: change the schema in code, run `grizzle generate grizzle.config.ts`, read the SQL it drafts and resolve its
markers, run `grizzle check grizzle.config.ts`, commit, and run `grizzle migrate grizzle.config.ts` from CI or the
deploy.

- **Drafted from a snapshot, never from a live database.** `generate` compares your schemas, their roles and logins,
  and every login's workloads with the committed snapshot, and writes the new snapshot and a folder
  `migrations/<root>/<timestamp>_<name>/` of numbered SQL files and a `meta.json`, `<root>` the PostgreSQL schema of
  the installation's root level. A snapshot is two files in `migrations/<root>/`, one value under the one fingerprint
  `snapshot.json` records: `snapshot.json` (the fingerprint, the levels, the constraints' laws and the rosters' codes)
  and `manifest.json`, the rest. Beside them, `served/<login>.json` holds each login's workloads compiled under the
  snapshot, and `served/<login>.ts` is the login's served module, the one file an app imports for `DbLayer.make`
  (`import Web from "./migrations/blog/served/web.ts"`): TypeScript Node runs by type stripping, typed as the
  configuration's login of its name, which imports the served file through its loader `served/<login>.json.mjs`,
  whose declaration `served/<login>.json.d.mts` TypeScript reads in its place, so no TypeScript program that holds it
  parses the file's JSON. Commit all of them.
- **A draft is a function of its inputs, and `grizzle draft-key` prints their key.** `grizzle generate <config>
  [flags]` leaves the migrations directory byte for byte the same, folder names included, wherever and whenever it
  runs, given the same inputs, which grizzle names in one roster (`packages/grizzle/src/cli/draft-inputs.ts`) and reads
  and digests by one code:
  1. the command line's flags: `--name`, `--custom`, `--schema`, and each `--rename`, `--drop` and `--writes` in order,
     as generate reads them, never the configuration file's path or `--phases`, which writes to stderr alone;
  2. the configuration: the configuration file's bytes, and every module its import loads but grizzle's and a
     package's, each by its path from the configuration file's directory and its bytes;
  3. the lockfile: the `pnpm-lock.yaml` nearest above the configuration file, by its bytes, which names every package
     a module loads through `node_modules`, grizzle's dependencies among them;
  4. the committed migrations directory: every visible entry of the directory the configuration's `migrations` names,
     by its path there and a file's bytes; an entry whose name starts with `.`, an editor's or the scratch a write
     passes through, is none;
  5. grizzle: each of its packages' `package.json` and every file under its `src/` (text, engine, openapi and
     grizzle), by its path in the checkout and its bytes, which a commit of grizzle names;
  6. Node: the version of the Node that runs it; the variables its own code reads (`NODE_COMPILE_CACHE`,
     `NODE_COMPILE_CACHE_PORTABLE`, `NODE_COMPILE_CACHE_READONLY`, `NODE_V8_COVERAGE`, `WATCH_REPORT_DEPENDENCIES`)
     configure the runtime, never what a draft holds.

  `grizzle draft-key <config> [generate's flags]` prints the SHA-256 of exactly these, in hex on one line, each input
  by what names it in its member, never by an absolute path: a cache of generate's output keys by it and keeps no list
  of its own, so a change of the roster reaches every cache in grizzle's own commit. Nothing else reaches a draft: no
  clock, no time zone, locale or other environment variable but the ones Node reads of its own, no directory it runs
  in, no host, CPU count or randomness, and no order a file system lists a directory in (every listing is sorted). A
  configuration module that reads a file, a variable or a clock as it loads makes an input no key sees: keep the
  configuration a function of its modules. `test/unit/cli/draft-determinism.test.ts` holds the draft to its inputs:
  one source drafted from nothing and then on its committed chain by two real processes at two absolute paths, from
  three directories, in two time zones and two locales, one after the other, writes one tree byte for byte.
  `test/unit/cli/draft-key.test.ts` holds the key to them: twin projects give one key, a change of any one input moves
  it while a change of nothing the roster names leaves it, and a real `generate` under a read trace loads, reads and
  consults nothing outside the roster, and no clock.
- **`manifest.json` is the record of what is installed**, which a draft reads of the installation it migrates from,
  where only the record can say what is installed, and the drift check judges a database by: each installed
  statement compact on a line of its own, but a PL/pgSQL function and a constant, each recorded by its header alone, a
  function with the SHA-256 of its source as PostgreSQL stores it (`pg_proc.prosrc`), a constant by its name, which
  digests its content. Their whole text is in the migration file that installed them, never twice in a file of its
  size. Each object lists what it is created after, `after`, one identity a line, so a dependency is stated once,
  under the object that has it. It records no object's reasons, state or phase, which only the compile reads, and
  carries its own seal, the digest of both files, so a file edited, corrupted or merged, or one of another snapshot,
  is refused; `check` holds the record to the one the schemas compile to.
- **No generated file is larger than 50 MiB**, the size GitHub warns at (it refuses a file past 100 MiB). `manifest.json`
  and each file of a migration folder (`meta.json`, `NN-<phase>.sql`) that would be larger are written as parts,
  `manifest.1.json`, `manifest.2.json`, … or `04-validate.1.sql`, `04-validate.2.sql`, …, each at most 50 MiB and each
  ending, where it can, at a blank line between statements, else at the end of a line; every command reads the parts
  back as the one file before it reads anything of it, so a seal, a ledger digest or a statement is the whole file's.
  Commit them all, and never rename one: parts that lay out no file (one missing between two, one alone, or parts
  beside the whole file) are refused by name. `snapshot.json` and each `served/` and `openapi/` file, which an
  application imports whole by its path, are never split: `generate` refuses one larger than 50 MiB, `FileTooLarge`,
  before writing anything.
- **Every file grizzle reads back records its format**: `snapshot.json`, each `meta.json` and each served file as
  their `format` member, grizzle's format number and the digest of the file's shape, `<number>:<digest>`;
  `manifest.json`'s seal digests both snapshot files under it, and a `meta.json`'s seal its meta. The shape is the structure of the file's type, a snapshot's record and the
  facts derived beside it alike, so a grizzle that changes what a file can hold reads and writes a new format. A pair whose `snapshot.json` records another
  format, or none, is read no further: `check` reports it with the format it records and the one this grizzle reads
  and writes, and `generate`, `migrate`, `drift` and `names` refuse it at stage `format`, writing nothing; so is a
  `meta.json` of another format, or none, which `check` reports with the format it records, and every reader of
  `meta.json` refuses, `generate` at stage `format`. No grizzle
  reads, converts or carries forward another format's records, and no installation crosses a format: purge and
  regenerate. Drop the installation (`grizzle uninstall`), empty its migrations directory, run `grizzle generate`,
  which drafts the schema afresh as one init migration in this format, and `grizzle migrate`. A served file is written
  again by `grizzle generate`, and an application refuses one, or a `snapshot.json`, of another format where it loads
  it, `ArtifactFormat`.
- **Plain SQL you may edit**, as long as the database ends where the snapshot says, and the drift check after the apply
  judges every edit by the catalog it reaches. Any text tool may read and write a drafted file back: every constant
  whose value holds a control character or a line or paragraph separator is written as an escape string (`E'\r'`, a
  function body as one continued line by line), which PostgreSQL reads as the same value, so no line ending a tool
  rewrites sits inside a value. What the schema drops is
  dropped in the same migration, as declared. A declared rename happens in place, as does a type change of a field its
  caller writes by a cast; any other type change sets the field aside, filled by the value you write at a
  `-- grizzle: placeholder` marker in its table's fill, which may join other tables, once every new column holds its
  value. A placeholder also asks for the values of a new field its caller writes, on a table that may hold rows. Roles' views, policies and functions hold no data: one that
  changes, or reads anything the migration changes, is dropped and created again in one transaction. Privileges change
  one at a time, each privilege of one role on one object: the migration grants what the target holds and the
  previous installation did not, revokes what that held and the target does not, and touches no other grant, so a
  migration that changes one relation or one role leaves every other role's grants as they are. An object the
  migration drops takes its grants with it, and one it creates again, a view, is granted
  again what the target states on it, to every role the target grants it to.
- **No guessing.** grizzle never guesses a rename and drops nothing you didn't declare. Declare each with
  `--rename <old>=<new>` or `--drop <old>`, once per name, each side a relation (`Task`), a field (`Task.title`), a
  roster's handle (`Status#done`) or a login (`@web`); swaps and chains work. A renamed relation keeps its rows, a
  field its values, a handle its code, and a login its PostgreSQL role (`ALTER ROLE ... RENAME TO`), with its password
  and grants. A family's hidden columns (its copy of the count, a counted index, a fold's hidden accumulators, each
  `pred` term) are named by the laws they hold the values of, so renaming the owner, the member, the
  count, or a roster or handle a fold's selection reads renames them too, in place (`ALTER TABLE ... RENAME COLUMN`),
  and every key, index, CHECK and foreign key the renamed names reach is renamed to its new name by its definition,
  never built or validated again: a pure rename keeps every drawn value, with no backfill, no table rewrite and no
  index build. A name the schema dropped that no declaration names is refused, naming it: a stored relation, a field
  its caller writes, a handle, or a login, whose password and outside grants no migration can give back.
- **A schema renamed in code is a new PostgreSQL schema.** Its first migration, drafted while the migrations directory
  holds schemas the config doesn't list, carries its creating statement commented out under
  `-- grizzle: data loss`: uncomment it to start empty and leave the old rows behind, never migrated again, or keep
  the old name and delete the folder. `check` and `migrate` refuse the folder until you decide. Once it is decided,
  delete the old schema's directory: the migrations directory holds a directory for exactly the configured
  installations, which `check` holds it to, and `migrate` and `drift` refuse a directory another installation's chain
  records as abandoned. The old schema's objects stay in each database it was installed in until it is uninstalled:
  `grizzle uninstall <config> --schema <old>` there, which reads an abandoned installation, then delete its directory.
  Removing an installation is the same: `grizzle uninstall <config> --schema <it>` where it is installed (no
  `--schema` where the directory commits it alone), then delete its directory.
- **Codes are history.** The snapshot records each roster's codes: a new handle takes the next code, a renamed one
  keeps its own, and a removed one leaves a hole no handle takes again, whether the roster is ordered or not. The migration validates the roster's domain
  against its new names constant once every relation and field it drops is gone, refusing, by table and column, every
  row that holds a removed code. Change or delete those rows in a data step first: preferably a custom migration
  (`generate --custom`) drafted before the removal, so the removal applies after it in the same `migrate`. After a
  refused attempt the removal's folder is partially applied and resumes where it stopped, so no folder can go before
  it: change the rows outside any migration, a closed relation's by deleting each row and inserting it again,
  never by UPDATE, which its guard refuses. A set over a grown roster converts in place to its wider
  domain, the new handles absent. An ordered roster declared out of its codes' order is refused before anything is
  drafted: append new handles, or declare the roster `closed.unordered` where its order means nothing. An unordered
  roster has no order to keep, so its handles may be declared in any order, and a declaration that only reorders them
  is no change at all; its new handles take the next codes in the UTF-16 order of their names. Declaring an existing
  roster `closed.unordered` moves no code and installs no constant: the migration it drafts holds no SQL, only the
  snapshot that records the roster's kind. Declaring one `closed.ordered` again holds its codes too, and is refused
  unless its handles are declared in their codes' order.
- **A roster continues one roster at most.** It continues the roster a `--rename` names, or else the roster of its own
  name or an alike spelling of it (`Status`, `status`), unless a rename of another roster takes that name, whatever
  either one's kind: a roster declared `closed.unordered` continues the ordered roster of its name with its codes, so
  it needs no `--rename` and no placeholder. Every other roster is new, its codes from 0. A closed id or a set keeps its stored codes only on the roster its own continues.
  Anywhere else its codes would name other handles, so its conversion is a `-- grizzle: placeholder`: moved to
  another roster, to or from an integer, renamed without `--rename` (that is a `--drop` and a new roster), or left on a
  name another roster takes (`--rename Draft=Status --drop Status`). The marker says why, and it offers no cast:
  compute each row's new value from what its old value means.
- **A closed relation's change is a new constant.** Constants are named by their contents, so a change installs new
  ones, replaces and validates every CHECK that reads them, gives every generated field that reads them its new
  expression (`SET EXPRESSION`), and drops the old ones `RESTRICT`, so PostgreSQL refuses a migration that missed a
  reader. `SET EXPRESSION` checks every constraint over its field against the new values in its own statement, so a
  CHECK, key or unique index over the field that the target defines otherwise, or that reads a field the backfill draws
  again, is dropped before it and added again after it. A rule over closed relations alone, new or with changed closed
  rows, runs as its violation query in the migration's first file, once the schema and the constants it reads stand,
  refusing the migration in that file's transaction, so nothing it changed stands. A key holding slots reads its owners'
  counts, never its slot roster's size: a changed count replaces its counts' and rows' constants and its owners' bases
  where they move, and a grown or renamed slot roster replaces none.
- **A family added to stored rows is backfilled** by SQL over those rows, in the migration that adds it: each member's
  index in its member key's order, each count, each fold's running values in index order, and a tree's intervals. So
  is every value whose filler changes: a fold that steps over another field, a copy that reads another field, a family
  whose group or order changes; and every value drawn from one of those, through any chain of copies and folds, such as
  a copy of a copy whose target moved. The snapshot records what fills each drawn or accumulated field, its family's,
  fold's or copy's law, so a changed filler draws the field again, and one only renamed keeps it. A copy is its pair's:
  the field it copies along its family's axis, whatever else the containment that carries it states. A copy added to
  or taken from that containment, or a field added to the relation, keeps every other copy, its column and its values;
  only the axis's foreign key and the UNIQUE it references, which read every copy the axis carries, are built again.

### A stored index is data

An ordered family's or a tree's index holds the order its caller wrote, so a migration
that re-points the family's group (its owner re-keyed, the group's fields dropped and added, a tree's parent field
replaced) keeps every stored index, as it keeps one only renamed: the field stays the index of the same owner's
count, of the same kind. Its count, copies and folds are drawn again over the kept order, each fold's running values
in that order, after your data step fills the new group. Validate then proves the kept order a sequence of each new
group: a data step that moves members between owners so that an owner's indices are no longer 0 … n − 1 is refused
by the family's own key, bound or foreign keys, naming its law, and nothing is renumbered silently. To regroup and
give up the stored order, declare it: `--drop Line.at` while the schema still declares `Line.at` drops the stored
index, and the migration draws the target's anew in member-key order. Only an index new to the migration, or one
whose family changes owner, count or kind, is drawn anew undeclared. A tree's interval is kept as its index is, so a
tree re-keyed by its root (a root field added, renamed or replaced) keeps every row's `at`, `start` and `end`, and its `parent`, drawn anew, is drawn from them: each
row's parent is the row of its own root value whose interval holds its own most tightly. Your data step fills the
new root fields before the backfill; Validate proves the kept intervals each new root's one tree, so a data step that
maps two stored trees onto one root value, or splits one across two, is refused by the tree's key or its laws. A
tree added to rows that held none, whose intervals no installed tree drew, is refused, naming it. The constraints are
added
after the backfill, `NOT VALID`, and validated, so a value drawn wrongly refuses the migration. A fold added to a
tree that holds rows, or changed on one, is drawn in the tree's stored sibling order, which is its caller's. A family
the stored rows alone don't determine is refused, naming it: copies that read each other, or a fold over a copy. A
chain is drawn by recursion: along a family's slots by the family's scan, and down a tree from its roots. The
backfill's window functions and its recursive steps are migration SQL you review; queries at run time use neither.

- **A data step that rewrites a referenced column is declared.** `--writes <Relation>(<field>, ...)`, once per
  relation, names the fields the data steps you write in the draft's Structure rewrite in place, each as the schema
  declares it: the draft drops each foreign key whose referenced columns they are before Structure's data steps, and
  adds it again after them, validated over every row once, in Structure's one transaction, whose drop holds both of its
  tables for itself until it commits, so no other writer meets either without it. PostgreSQL then runs its check of
  each referenced row an UPDATE changes, a query its RI code plans itself, for none of the step's rows: undeclared,
  each such check reads the rows that reference the updated one by whatever index the planner picks, which on a tree
  is the whole tree (pantry's ancestry placement, 13 s, 56 s and 217 s at 12.9k, 25.8k and 51.6k nodes). A step that
  rewrites a referenced column it does not declare meets the foreign key as it stands, which holds the law at that
  cost; a declared write proves nothing else of what the step writes, so Structure's re-check reads as after any step
  a reviewer writes. A relation or field the schema does not declare is refused, and a `--custom` folder takes none.
- **Data steps** go in a custom migration, `generate --custom`: a folder holding only `meta.json`, from the committed
  snapshot to itself.
  Add `01-<words>.sql`, `02-<words>.sql` and so on, each one transaction unless its first line is
  `-- grizzle: no-transaction`, which runs each statement alone, each ending at a semicolon where psql would end it:
  outside quotes, dollar quotes, comments, parentheses and the `BEGIN ATOMIC … END` body of a function or procedure.
  None controls its own transaction. Every file runs at READ COMMITTED, and the database must still end at the
  snapshot. grizzle binds none of your statements and proves no plan of them, so PostgreSQL plans each by its own
  costs: a custom file's transaction runs under no plan advice (`pg_plan_advice.advice` set empty first), where a
  drafted file's runs under the advice its `meta.json` records of its data steps, each bound to read whole and join by
  a hash, a read at a constant through an index that stands where the step runs. A drafted file keeps that advice while
  its recorded statements still stand in it, in their order and as recorded: a statement you write between them, a
  data step at a draft's slot, runs under none, the advice set off just before it and set again after it in the same
  flight, so grizzle's statements keep their proven plans and none of yours meets them. A drafted file whose recorded
  statements no longer all stand, one deleted, rewritten or moved, runs under no advice at all, as a custom file does.
- **`check` reads no database.** It reports, each with its fix, a schema change you haven't generated, a drop no
  declaration names, a workload program whose index needs differ from the snapshot's (naming it), a served file that
  is not what its login's workload compiles to (naming the login and the first program where they part), one missing
  or one of a login the configuration does not list, a served module edited, missing or of no listed login, an
  unresolved marker or data loss, and an edited
  `snapshot.json`, `manifest.json` or `meta.json`.
- **`migrate`** connects as the role that owns the schema and the database, applies the pending files, records each in
  the schema's ledger, and refuses an applied file edited, removed or added since. Then it refuses drift, a database
  that is not exactly the snapshot's, so on a database changed by hand it applies its files, then refuses, one line a
  fact: a missing or unexpected one, or a changed one by where its two definitions first differ, at which character,
  and each around it, every control character escaped. A PL/pgSQL function is judged by its definition's header and
  by its source's SHA-256 apart: one whose source differs is reported with both digests and the committed statement
  that last defines it (`statement <n> of <folder>/<file>`), the text to compare the installed source with.
  It runs that check in the session that applied, also when nothing was pending, so no `drift` need follow it.
  Its sessions run with row security off, as pg_dump's do: the role owns every table, so no policy applies to it,
  and on a table changed by hand to `FORCE ROW LEVEL SECURITY` a file whose statement reads or writes it stops
  (42501) rather than reading only the rows a policy leaves it.
  `drift` runs the same check alone, for a database not just migrated: from CI or a schedule. Both judge the database
  as it stands: a grant already held, or a revoke of a privilege never held, changes nothing. Both refuse a process
  environment that sets `PGOPTIONS` or `PGREPLICATION`, at stage `environment`.

### Names come from your code

A declared name is ASCII letters, digits and underscores, starting with a letter.
`TaskNote` becomes `task_note` for the schema, tables, derived tables, domains, rosters' domains, columns, row
checks, a table's whole view and a role's query entries' views; a domain's CHECK is `check`; a schema's schema of
whole views is hashed over its own, `__` and its own, `_` and a digest. A login's or role's PostgreSQL role joins its schema's conversion and its own, its
stem, under the installation's role prefix: take it from `roleNameOf(login or role, roleSpace(connection.rolePrefix))`, a schema's or a
role's schema from `schemaNameOf(schema or role)`, and a schema's schema of whole views from `wholeSchemaNameOf`,
never spell one. A relation or roster whose name a library derives is the exception, records' own among them: its
table or domain and its whole view are hashed over its name (Records of a query, `derivedName`), whatever its
length.
Refused: two names that convert to one, a conversion over 63 bytes (a login's or role's with its schema's,
and with the role prefix, which `migrate`, `DbLayer.make` and `roleNameOf` refuse before they connect), and a schema
name or a role prefix starting with `pg_`. A relation's, roster's, derived relation's or schema's name over 63 bytes
is refused by its builder, `IdentifierTooLong` naming it and its conversion's bytes, and a field's or a check's by
its schema's compilation. A program that writes declared names judges each by the same rule,
`parseDeclaredName(name)`: the name, or its `NameFault`, its characters or its conversion and that conversion's
bytes, which `nameFaultText` states. Everything else (keys, foreign keys, indexes, functions, triggers) is
named `__<readable part>_<digest>`, with a COMMENT saying what it is, and listed by `grizzle names`. grizzle's SQL
qualifies every name: a table as `"shop"."task"`, a type as `"pg_catalog"."text"` or its keyword (`integer`), a
function as `"pg_catalog"."count"`. So a relation may be called `Text` or `Uuid`, and no search_path, the
database's, a role's or a session's, changes what a migration or a query means.

- **Two installations on one cluster.** PostgreSQL roles are the cluster's, every database's, while an installation is
  one database's: two installations of one schema on one cluster need roles of their own. Give each connection its
  `rolePrefix`, used verbatim (a lowercase PostgreSQL identifier segment, `[a-z_][a-z0-9_]*`, with no `__`, not
  starting with `pg_`, and at most 43 bytes, so the installation's decoder login, `__live_<digest>`, its function owner,
  `__owner_<digest>`, and a login's role set aside while logins are renamed, `__aside_<digest>`, fit under it in
  PostgreSQL's 63; anything else is refused at
  stage `config`), beside its `database`, in `grizzle.config.ts` and in
  `DbLayer.make` alike, and state the longest in the config's `rolePrefixBytes`. Every login's and role's PostgreSQL
  role is then `<rolePrefix>__<stem>`: `a__keys__dashboard`
  in one installation, `b__keys__dashboard` in the other, `keys__dashboard` in one without a prefix, the names never
  meeting. One committed `generate` output installs into all of them: the drafted SQL names each role by its variable,
  `:"keys__dashboard"`, as psql writes it, and `migrate` fills each with its installation's before it connects,
  refusing a variable it cannot fill; a statement never filled is a syntax error, never another role. Write a role in a
  data step the same way, and the current database as `:"DBNAME"`, which `migrate` fills with its connection's; no
  drafted statement names the database. The ledger
  records each file as written, so one folder's digest is the same in every installation. The snapshot and the served
  files hold the stems, and `check` reads no prefix.
- **`roles` and `uninstall`.** `grizzle roles` lists the installation's roles in the cluster, one per line: every role
  its migrations create under its role prefix (or at their stems without one) for a level of a committed installation,
  whatever snapshot the database is at, and no other: each login's and role's, `<rolePrefix>__<level>__<name>`, and the
  decoder login and the function owner each level's schema names, `<rolePrefix>____live_<digest>` and
  `<rolePrefix>____owner_<digest>`. `grizzle uninstall` destroys the installation and every row it
  holds: under its apply lock, the lock `grizzle migrate` holds for its whole apply, so either
  command is refused at stage `busy` while the other runs, and in one transaction, it drops its schemas in the connection's database (each level's, each level's schema of
  whole views and each role's schema of views) with everything in them, ends every session holding a temporary object of
  one of its roles, as a migration that drops a role does ([Deploying](#deploying)), revokes what its roles still hold there and on the database (DROP OWNED, under
  the database privilege's lock), drops the roles, and last drops its live source's replication slots, the one drop
  no rollback undoes, which PostgreSQL refuses while a leader streams from one (SQLSTATE 55006). The extension's
  schema and every other role stay. PostgreSQL refuses to drop a role that anything of another database still depends
  on (SQLSTATE 2BP01, its DETAIL naming that database): the transaction rolls back whole, nothing is dropped, and the
  report carries PostgreSQL's message and detail. The sessions it ended stay ended: DROP OWNED and DROP ROLE need them
  ended first, and no rollback undoes the end of a session. After it, `grizzle roles` prints nothing, and `grizzle migrate` installs afresh.
- **Indexes follow the code.** Every index comes from a rule, from a workload program's queries through the roles they
  read, or from a role's write filter. Every workload program edit, addition, rename or removal is refused by `check`
  until you run `generate`, which commits the login's served file again, with the indexes the edit needs.

The [agent guide](packages/grizzle/skills/grizzle/SKILL.md) is the full workflow: markers, renames, legal edits,
refusals and deploys.

