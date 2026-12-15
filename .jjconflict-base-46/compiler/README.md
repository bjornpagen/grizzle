# compiler

grizzle v2's compiler, in Idris 2 (stock Idris 2 on Chez, pinned to idris-llvm's Idris 2 pin): it reads a `Desc` and
writes an installation's migrations, snapshot, generated `<m>.schema.g.js` and `<m>.schema.g.d.ts` modules, OpenAPI
and MCP documents. Idris writes the compiler and nothing else; the API, the runtime and the edge are TypeScript
(`packages/`).

One directory per Idris package, each with its `.ipkg` and a `src/` tree, modules under the `Grizzle.` namespace (den's
under `Den.`):

| Directory | Package | Depends on |
|---|---|---|
| `core/` | `grizzle-core`: base, encodings (SHA-256, base32, UTF-8, NFC), PostgreSQL axioms, types, refusals, JSON, `Desc` and its reader and writer | none |
| `ir/` | `grizzle-ir`: scalar registry, SQL AST and printer, names, regex, NFC, the checkers, the logical IR, programs, DDL objects, the snapshot, the generated-module contract | `grizzle-core` |
| `edsl/` | `grizzle-edsl`: the Idris API, the one package using elaboration reflection | `grizzle-core`, `grizzle-ir` |
| `analysis/` | `grizzle-analysis`: closure, bounds, cover, indexes, entailment, the delta calculus and storage, robustness, access proofs | `grizzle-core`, `grizzle-ir` |
| `plan/` | `grizzle-plan`: the optimizer, plan nodes, enumeration, selection, the physical DAG and its projection to SQL and plan advice | the above |
| `ddl/` | `grizzle-ddl`: DDL printing, functions, objects, access, the DDL plan, migrations | the above |
| `lower/` | `grizzle-lower`: reads, locks, maintenance, writes, live, and the emitters | the above |
| `den/` | `grizzle-den`: den's flows | `grizzle-core`, `grizzle-ir`, `grizzle-lower` |
| `oracle/` | `grizzle-oracle`: denotation, reference evaluator, normalizer (test builds only) | `grizzle-core`, `grizzle-ir`, `grizzle-plan` |
| `compile/` | `grizzle-compile`: the executable `grizzle-compile` (docs/engine.md), its request and answer codec and the pipeline | every package above but `edsl` and `oracle` |

The module map is architecture v6's section 12.3 (research ARCH-DOC/v6-layout.md section 3), with docs/names.md's names
where they differ.
