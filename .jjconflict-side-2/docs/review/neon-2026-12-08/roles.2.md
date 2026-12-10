# Neon review: physical DDL: roles and index selection (call 2 of 4)

Call `roles.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/physical/ddl/roles.ts (lines 1562 to 2317; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Broken DDL dependency graph for write filter functions, key/unique probes, and RLS policies (`packages/engine/src/physical/ddl/roles.ts`: `addRole`, `addPolicy`, `

> **Verdict: REJECTED**. The finding is cut off before its body, and its headline is wrong. Every object is created after each object its statements name (physical/obligations/graph.ts:574-578, 626-640; namedEdges at 172-250). World functions are LANGUAGE sql, so their bodies are walked (physical/ddl/roles.ts:596-608), and a policy's predicate names the filter function it calls. So addRole's [b.schemaNode] (roles.ts:1762) and addPolicy's stated edges (roles.ts:1999) need not list those objects. At `packages/engine/src/physical/ddl/roles.ts:1762`.

> **Status:** wrong — as the verdict reads it: every object is created after each object its statements name (physical/obligations/graph.ts namedEdges, which ObligationGraph #createdAfter adds to the stated edges), a world function is LANGUAGE sql so its body is walked, and a policy's predicate names the filter function it calls, so addRole's [b.schemaNode] and addPolicy's [b.table, w.roleObject] need not list them.
