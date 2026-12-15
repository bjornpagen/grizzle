# Grizzle compiler

One Idris 2 package, [grizzle.ipkg](grizzle.ipkg), builds the library and the
`grizzle-compile` executable. [src/Main.idr](src/Main.idr) reads one request per
line. [Grizzle.Compile.Pipeline](src/Grizzle/Compile/Pipeline.idr) produces the
answer, including generated SQL, migrations, the snapshot, JavaScript, TypeScript
declarations, OpenAPI and MCP documents.

From this directory, build with the pinned stock compiler and try a malformed request.

```sh
test/idris2.sh --build grizzle.ipkg
printf 'x\n' | build/exec/grizzle-compile
```

The answer should contain `GZ0001`. An Idris client can import `Grizzle.Edsl.Install` with
`IDRIS2_PATH="$PWD/build/ttc"`. The TypeScript API and runtime live in
[`packages/`](../packages).

## Where to work

| Area | Source |
| --- | --- |
| Data types, encodings and schema descriptions | `src/Grizzle/{Base,Encoding,Desc}/` |
| Schema checking and typed queries | `src/Grizzle/{Check,Logical,Edsl}/` |
| Analysis, optimisation and planning | `src/Grizzle/{Access,Opt,Plan}/` |
| SQL, migrations and client generation | `src/Grizzle/{Sql,Migrate,Emit}/` |
| Den flows | `src/Den/` |
| Protocol and driver | `src/Grizzle/Compile/` |

Add production modules to the appropriate layer in the manifest. Imports may point
within a layer or to an earlier one. [test/structure.sh](test/structure.sh) checks
the actual imports and accounts for every module.

Run `test/build.sh` to build the compiler, run its clients, and compare the Idris
and TypeScript schema descriptions. [test/tests.list](test/tests.list) names
each test or tool and the modules it needs under `test/<phase>/src/`. The first
module supplies the entry point. `run` executes the client, `built` leaves a tool
under `test/build/tools/`, and `proved` checks all listed modules for totality.
The reference evaluator lives under `test/oracle/`. Each group reads the same
compiler interfaces and keeps its own test modules private.
