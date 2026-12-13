# compiler

grizzle v2's compiler, in Idris 2 (stock Idris 2 on Chez, pinned to idris-llvm's Idris 2 pin): it reads a `Desc` and
writes an installation's migrations, snapshot, generated `<m>.schema.g.js` and `<m>.schema.g.d.ts` modules, OpenAPI
and MCP documents. Idris writes the compiler and nothing else; the API, the runtime and the edge are TypeScript
(`packages/`).

One directory per Idris package, each with its `.ipkg` and a `src/` tree, modules under the `Grizzle.` namespace (den's
under `Den.`):

| Directory | Package | Depends on |
|---|---|---|
| `core/` | `grizzle-core`: base, encodings (SHA-256, base32, UTF-8, NFC), PostgreSQL axioms, names, types, `Desc` | none |
| `edsl/` | `grizzle-edsl`: the Idris API, the one package using elaboration reflection | `grizzle-core` |
| `analyze/` | `grizzle-analyze`: the `Desc` readers, scalar registry, regex, NFC, checker, logical IR, analyses, optimizer, indexes, writes | `grizzle-core` |
| `plan/` | `grizzle-plan`: the physical DAG and plans | `grizzle-core`, `grizzle-analyze` |
| `emit/` | `grizzle-emit`: SQL, generated modules, documents | the above |
| `den/` | `grizzle-den`: den's flows | the above |
| `compile/` | `grizzle-compile`: the executable `grizzle generate` runs | every package above |

The packages and their modules land from lane IDRIS-NEON-FILES; `compile/grizzle-compile.ipkg` is the executable's
placeholder until then.
