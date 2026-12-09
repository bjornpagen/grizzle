# Neon review: physical DDL: roles and index selection (call 2 of 4)

Call `roles.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/physical/ddl/roles.ts (lines 1562 to 2317; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Broken DDL dependency graph for write filter functions, key/unique probes, and RLS policies (`packages/engine/src/physical/ddl/roles.ts`: `addRole`, `addPolicy`, `
