# The engine's command line (formats `grizzle.engine.request`, `grizzle.engine.answer`, version 2)

Normative. This is the contract between `grizzle` (the TypeScript command line, `packages/cli`) and `grizzle-compile`
(the engine, Idris, `compiler/compile`): what the command line sends the engine, what the engine answers, and how the
command line locates the engine. Where the code and this page differ, this page is right and the code is the bug.

The split is plain: **the engine is a pure function from requests to answers; the command line does every read and
every write.** The engine reads one request at a time from its standard input and writes one answer to its standard
output; it opens no file, reads no environment variable and writes nothing else (it has no file-writing module). The
command line runs the schema modules, reads the committed snapshots, sends the request, checks the whole answer, and
only then writes what it names (each changed file by an atomic rename) or, for `grizzle check`, compares it with the
files on disk. So `generate` and `check` are one computation, one process serves one run and the editor's resident
loop alike, and no file is written by two programs. The deploy verbs (`migrate`, `verify`, `drift`, `gc`) need no
engine: they run the statements of the committed `admin/<root>.ts` (docs/admin-module.md) and the committed folders.

## 1. The exchange

```text
grizzle-compile
```

The engine takes no argument. It reads **lines** from standard input, each one request, and for each writes exactly one
answer line to standard output, in order, flushed; at the end of its input it exits 0. A line is one canonical JSON
text (docs/desc.md section 1's rules: UTF-8, members sorted, no whitespace, every member present, integers only, NFC
strings) followed by one `\n`; canonical JSON holds no raw newline, so a line is one text. A run of `grizzle generate`
sends one request and closes the input; the editor's resident loop keeps the pipe open and sends one per save.

Exit 0 at the end of input having answered each request with one line is the engine's whole protocol; any other exit,
or output that is not one answer line per request, is an engine fault: the command line reports it with the engine's
standard error (`GZ0920`) and exits 70. The command line starts the engine with no environment variable.

## 2. The request

| Node | Members |
|---|---|
| `Request` | `format: "grizzle.engine.request"`, `version: 2`, `request: Generate \| MigrateNew \| Plan` |
| `Generate` | `kind: "generate"`, `inputs: CompileInput[]+` **seq** ascending by `description.root`, each root once (docs/desc.md section 1) |
| `MigrateNew` | `kind: "migrateNew"`, `installations: Drafted[]+` **seq** ascending by `input.description.root`, each root once; `authorization: Authorization` |
| `Drafted` | `input: CompileInput`, `history: History`, `folder` (the folder the draft is written as: `<n>_<name>`, `n` one more than the highest ordinal committed under `migrations/<root>/`, 1 for a fresh history, `name` the one `grizzle migrate new` is given) |
| `Plan` | `kind: "plan"`, `installations: Installed[]+` **seq** ascending by `input.description.root`, each root once; `authorization: Authorization` |
| `Installed` | `input: CompileInput`, `history: History` |
| `History` | `{kind:"fresh"}` (no folder `migrations/<root>/` yet) \| `{kind:"installed", snapshot}` (`snapshot` the JSON value of `migrations/<root>/snapshot.json`, the engine's own format) |
| `Authorization` | `renames: {from, to}[]` **set**, `drops: string[]` **set**, `fills: {column, value}[]` **set** |

- **Generate** describes the project as it is written: every installation the schema modules declare, in one request,
  so the engine sees every module any of them emits. Generated names are content-addressed, so it reads no history,
  and its Turbo key holds no migration.
- **MigrateNew** drafts each installation's next folder from its history to its input; **Plan** says whether applying
  the drafts would keep every object a running binding still uses. Both read the history the command line reads from
  `migrations/<root>/snapshot.json` (the `migrations` directory beside the configuration, fixed); the command line
  refuses, before any request, a folder `migrations/<root>/` holding no `snapshot.json` or a snapshot that is no
  canonical JSON text (`GZ0906`).
- **Imports**: an installation that reads another installation's exports names it in `grizzle.config.ts`
  (`imports: [{ package, key }]`, an empty list when none); the command line reads the exporter's committed
  `<package directory>/migrations/<key>/interface.json`, the package resolved from the project's own dependencies (so
  the exporter's record is in the Turbo key by the dependency), and carries each record verbatim in every
  `CompileInput.interfaces` (docs/desc.md). `grizzle migrate` refuses unless the exporter's applied record in the
  database holds every generation and definition digest the import was compiled against (docs/admin-module.md,
  `imports` and `importCheck`).
- **Authorization** is what the author declares that no schema can state: a rename (`--rename <from>=<to>`), a drop
  (`--drop <name>`), a value for a column added to a table that holds rows (`--fill <column>=<literal>`). Names are the
  schema's own identifiers joined by `.`: `<schema>.<table>` or `<schema>.<table>.<column>`; a rename keeps its class;
  `value` is a Desc `Value` (docs/desc.md section 2.5). An entry no change uses is refused.

## 3. The answer

| Node | Members |
|---|---|
| `AnswerLine` | `format: "grizzle.engine.answer"`, `version: 2`, `answer: Answer` |
| `Answer` | `Generated` \| `Migrations` \| `Plans` \| `Refused` \| `Unreadable` \| `Ice` |
| `Generated` | `kind: "generated"`, `modules: ModuleOutput[]` **seq** ascending by `module`; `documents: Document[]` **seq** ascending by `(kind, root, name)`; `admin: Admin[]` **seq** ascending by `root`; `reports: Report[]` **seq** ascending by `(root, name)`; each once |
| `ModuleOutput` | `module` (a schema module some input's `EmitMap` names, `<m>.ts`), `js` (the text of `<m>.g.js`), `dts` (the text of `<m>.g.d.ts`) |
| `Document` | `kind: "openapi" \| "mcp"`, `root`, `name` (a login), `text`: the file `<kind>/<root>/<name>.json` |
| `Admin` | `root`, `text`: the file `admin/<root>.ts`, the deploy verbs' statements (docs/admin-module.md) |
| `Report` | `root`, `name` (with its extension), `text`: the file `reports/<root>/<name>` |
| `Migrations` | `kind: "migrations"`, `migrations: {root, change: Change}[]` **seq** ascending by `root`, one per installation of the request |
| `Change` | `{kind:"unchanged"}` \| `{kind:"folder", files: {path, text}[]` **seq** ascending by `path`, `snapshot`, `interface: Published}`: the folder's files (`path` one segment), written as `migrations/<root>/<folder>/<path>`; the snapshot after it, written as `migrations/<root>/snapshot.json` in its canonical text; and the installation's interface record after it |
| `Published` | `{kind:"exports", record}` (`record` the value of `migrations/<root>/interface.json`, format `grizzle.interface`, written in its canonical text) \| `{kind:"none"}` (the installation exports nothing: no `interface.json`, and a committed one is deleted) |
| `Plans` | `kind: "plans"`, `plans: {root, verdict}[]` **seq** ascending by `root`; `verdict` is `{kind:"compatible"}` \| `{kind:"breaking", objects: string[]+}` |
| `Refused` | `kind: "refused"`, `refusals: Refusal[]+` **seq** |
| `Refusal` | `code` (`GZ` and four digits), `at: At`, `message` |
| `At` | `{kind:"node", root, node}` (a node of that installation's `description`, by preorder index) \| `{kind:"snapshot", root, path}` (the JSON path of a node of that installation's history snapshot) \| `{kind:"authorization", path}` (the JSON path of an entry of the request's authorization, `$.renames[0]`, which belongs to the whole request) |
| `Unreadable` | `kind: "unreadable"`, `code: "GZ0001" \| "GZ0002"`, `path` (the JSON path of the first offending node of the request), `message` |
| `Ice` | `kind: "ice"`, `message` |

A request is answered by its own kind or by `Refused`, `Unreadable` or `Ice`: `Generate` by `Generated`, `MigrateNew`
by `Migrations`, `Plan` by `Plans`.

- **Generated**: every output of the run. A module's pair is one member, so half a pair cannot be answered; every
  other path is built from its root, so two installations cannot answer one file. Texts are UTF-8, NFC, lines ended by
  `\n`. The command line refuses, as an engine fault, a member naming a module no input emits, a root not in the
  request, a name that is no plain path segment, or a list out of order.
- **Migrations** and **Plans**: one member per installation of the request, in its order. The engine is the one
  author of `interface.json`: the command line writes the record a folder answer carries, never one of its own.
- **Refused**: the author's mistakes. A node is located through its input's SpanTable (its own span, or its nearest
  spanned ancestor and the path from there) and printed `<file>:<line>:<column> <code> <message>`, or, for a node with
  no spanned ancestor, `grizzle.config.ts <code> <message> (at <root>: <path>)`; an authorization entry is printed at
  the argument it came from, `grizzle <argument> <code> <message>`; a snapshot node at
  `migrations/<root>/snapshot.json <path> <code> <message>`. The command line exits 1 and writes nothing.
- **Unreadable**: the request was not one canonical request of this version: the command line's bug (or a schema
  writer's), never the author's; exit 70.
- **Ice**: an internal compiler error (a missed index, an unproved obligation the checker should have refused): the
  engine's bug, never the author's; exit 70.

The answer is a function of the request alone: the same request, in one process or in a resident one, answers the same
bytes.

## 4. What the command line owns on disk

The project root is the directory of `grizzle.config.ts`. `grizzle generate` owns `<m>.schema.g.js` and
`<m>.schema.g.d.ts` anywhere under the root, and every regular file under `openapi/`, `mcp/`, `admin/` and `reports/`,
leaving out `node_modules/`, `migrations/`, directories whose names start with `.`, and every directory holding another
`grizzle.config.ts` (another project). A generated file the answer does not name is stale: `grizzle generate` deletes it
and `grizzle check` refuses it. Every schema module lies inside the root, outside `migrations/`, `node_modules/` and
hidden directories (`GZ0905`). `grizzle migrate new` alone writes under `migrations/`: a new folder and the snapshot,
never an existing folder.

`grizzle generate` is a Turbo task whose key holds every input of its request: the package's files but those it writes
(the schema modules, what they import, `grizzle.config.ts`), the packages it depends on (`^source`: the TypeScript API,
the command line), and the engine (below). A cache hit restores the generated files and deletes none; a file left stale
by a restore is refused by `grizzle check`, whose key holds every generated file.

## 5. Where the engine comes from

The engine ships prebuilt, one artifact per target, inside the npm package `@bjornpagen/grizzle-engine`
(`packages/engine`), a dependency of `@bjornpagen/grizzle` at the same version, both build-time dependencies of a
project (nothing the runtime or the edge imports reaches them):

| Target | Who runs it |
|---|---|
| `linux-arm64` | the development machine |
| `darwin-arm64` | macOS on Apple silicon |
| `linux-x64` | CI and Vercel builds |

One package holds every target, so a lockfile written on one platform installs the engine for every other, with no
optional dependency, and the lockfile's integrity of the package is in every Turbo key of a consumer. In grizzle's own
repository the key holds the engine's sources, `compiler/**`.

`targets/<target>/` holds the artifact and its manifest, `engine.json`, one canonical JSON text:
`{digest, entry, format: "grizzle.engine.manifest", target, version: 1}`. `entry` is the executable, a `/`-separated
path inside the directory. `digest` is the lowercase hexadecimal SHA-256 of `grizzle.engine.manifest.v1`, a 0x00 byte,
`target`, a 0x00 byte, `entry`, a 0x00 byte, then, for every regular file of the directory but `engine.json`, ascending
by the UTF-8 bytes of its `/`-separated path: the path, 0x00, `x` if executable else `-`, 0x00, its length in bytes in
decimal, 0x00, its bytes. The directory holds no symbolic link. The command line picks the target from the platform and
architecture Node reports (any other pair is refused by name), reads the manifest, and runs `entry` only after its
digest holds; a missing artifact, a malformed manifest or a digest that does not hold is `GZ0920`.

The artifact runs on a stock system of its target with nothing installed: `entry` is a native executable (never a
script) that locates its boot files and libraries beside itself through any symbolic links pnpm puts before it, linked
against no shared library but the platform's C library; on macOS it is signed (ad hoc at least); every executable keeps
mode 0755 in the published package.

## 6. The command line's own codes

| Code | Meaning | Exit |
|---|---|---|
| `GZ0901` | the configuration file is missing or does not load | 2 |
| `GZ0902` | the configuration's default export is malformed (named by setting) | 2 |
| `GZ0903` | the command line's arguments are malformed | 2 |
| `GZ0904` | a schema module failed to run (it threw) | 1 |
| `GZ0905` | a schema module lies outside the project root, or in `migrations/`, `node_modules/` or a hidden directory; an installation's root is no plain path segment | 1 |
| `GZ0906` | a committed `migrations/<root>/` holds no snapshot, or one that is no canonical JSON text | 1 |
| `GZ0910` | `check`: a file the engine answers is not on disk | 1 |
| `GZ0911` | `check`: a file on disk differs from the engine's answer | 1 |
| `GZ0912` | `check`: a generated file on disk the engine no longer answers | 1 |
| `GZ0920` | the engine faulted: no engine for this target, a digest that does not hold, a crash, an unreadable request, an internal compiler error, an answer not of this format | 70 |
| `GZ0921` | a file the command line reads or writes failed at the file system | 70 |
