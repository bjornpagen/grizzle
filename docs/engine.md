# The engine's command line (formats `grizzle.engine.request`, `grizzle.engine.answer`, version 1)

Normative. This is the contract between `grizzle` (the TypeScript command line, `packages/cli`) and `grizzle-compile`
(the engine, Idris, `compiler/compile`): what the command line sends the engine, what the engine answers, and how the
command line locates the engine. Where the code and this page differ, this page is right and the code is the bug.

The split is plain: **the engine is a pure function from requests to answers; the command line does every read and
every write.** The engine reads one request at a time from its standard input and writes one answer to its standard
output; it opens no file, reads no environment variable and writes nothing else (it has no file-writing module). The
command line runs the schema modules, reads the committed snapshots, sends the request, checks the whole answer, and
only then writes what it names (each changed file by an atomic rename) or, for `grizzle check`, compares it with the
files on disk. So `generate` and `check` are one computation, one process serves one run and the editor's resident
loop alike, and no file is written by two programs.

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
| `Request` | `format: "grizzle.engine.request"`, `version: 1`, `request: Generate` |
| `Generate` | `kind: "generate"`, `installations: Installation[]+` **seq**, ascending by `input.description.root`, each root once |
| `Installation` | `input: CompileInput` (docs/desc.md section 1), `history: History` |
| `History` | `{kind:"fresh"}` (no folder `migrations/<root>/` yet) \| `{kind:"installed", snapshot}` (`snapshot` the JSON value of `migrations/<root>/snapshot.json`, the engine's own format) |

Every installation the project's schema modules declare is in one request, so the engine sees every module any of them
emits. The command line reads `migrations/<root>/snapshot.json` (the `migrations` directory beside the configuration,
fixed) and refuses, before any request, a folder `migrations/<root>/` holding no `snapshot.json`, a snapshot that is
not one canonical JSON text (`GZ0906`), and a root that is no single path segment. `grizzle migrate new` (a later kind
of request) is the only writer of the folders and the snapshot.

## 3. The answer

| Node | Members |
|---|---|
| `AnswerLine` | `format: "grizzle.engine.answer"`, `version: 1`, `answer: Answer` |
| `Answer` | `Generated` \| `Refused` \| `Unreadable` \| `Ice` |
| `Generated` | `kind: "generated"`, `modules: ModuleOutput[]` **seq** ascending by `module`, each once; `documents: Document[]` **seq** ascending by `(kind, root, name)`, each once |
| `ModuleOutput` | `module` (a schema module some input's `EmitMap` names, `<m>.ts`), `js` (the text of `<m>.g.js`), `dts` (the text of `<m>.g.d.ts`) |
| `Document` | `kind: "openapi" \| "mcp"`, `root` (an installation of the request), `name` (a login, one path segment), `text`: the file `<kind>/<root>/<name>.json` |
| `Refused` | `kind: "refused"`, `refusals: Refusal[]+` **seq** |
| `Refusal` | `code` (`GZ` and four digits), `root` (an installation of the request), `node` (a node of its `description`, by preorder index), `message` |
| `Unreadable` | `kind: "unreadable"`, `code: "GZ0001" \| "GZ0002"`, `path` (the JSON path of the first offending node of the request), `message` |
| `Ice` | `kind: "ice"`, `message` |

- **Generated**: every output of the run. A module's pair is one member, so half a pair cannot be answered; a
  document's path is built from its root, so two installations cannot answer one file. Texts are UTF-8, NFC, lines
  ended by `\n`. The command line refuses, as an engine fault, any member naming a module no input emits, a root not in
  the request, a name that is no single segment, or a list out of order.
- **Refused**: the author's mistakes. The command line locates each node through its input's SpanTable (its own span,
  or its nearest spanned ancestor and the path from there) and prints `<file>:<line>:<column> <code> <message>`, or,
  for a node with no spanned ancestor, `grizzle.config.ts <code> <message> (at <root>: <path>)`; then exits 1. Nothing
  is written.
- **Unreadable**: the request was not one canonical request of this version: the command line's bug (or a schema
  writer's), never the author's; exit 70.
- **Ice**: an internal compiler error (a missed index, an unproved obligation the checker should have refused): the
  engine's bug, never the author's; exit 70.

The answer is a function of the request alone: the same request, in one process or in a resident one, answers the same
bytes.

## 4. What the command line owns on disk

The project root is the directory of `grizzle.config.ts`. Generated files are `<m>.schema.g.js` and
`<m>.schema.g.d.ts` anywhere under the root, and every file under `openapi/` and `mcp/`, leaving out `node_modules/`,
directories whose names start with `.`, and every directory holding another `grizzle.config.ts` (another project). A
generated file the answer does not name is stale: `grizzle generate` deletes it and `grizzle check` refuses it. Every
schema module lies inside the root (a module whose path leaves it is refused, `GZ0905`).

`grizzle generate` is a Turbo task whose key holds every input of the request: the package's files but those it writes
(the schema modules, what they import, `grizzle.config.ts`, and `migrations/*/snapshot.json`), the packages it depends
on (`^source`: the TypeScript API, the command line), and the engine (below). A cache hit restores the generated files
and deletes none; a file left stale by a restore is refused by `grizzle check`, whose key holds every generated file.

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
| `GZ0905` | a schema module lies outside the project root | 1 |
| `GZ0906` | a committed `migrations/<root>/` holds no snapshot, or one that is no canonical JSON text | 1 |
| `GZ0910` | `check`: a file the engine answers is not on disk | 1 |
| `GZ0911` | `check`: a file on disk differs from the engine's answer | 1 |
| `GZ0912` | `check`: a generated file on disk the engine no longer answers | 1 |
| `GZ0920` | the engine faulted: no engine for this target, a digest that does not hold, a crash, an unreadable request, an internal compiler error, an answer not of this format | 70 |
| `GZ0921` | a file the command line reads or writes failed at the file system | 70 |
