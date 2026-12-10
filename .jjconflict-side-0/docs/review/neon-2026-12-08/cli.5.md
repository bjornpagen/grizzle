# Neon review: the CLI: generate, migrate apply and drift (call 5 of 6)

Call `cli.5`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/grizzle/src/adapter/admission/drift.ts (lines 1 to 1625; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **`NOT VALID` `NOT NULL` constraints silently pass drift on PostgreSQL 19.0**
   > **Status:** fixed 7c11ddd6 — the drift check describes a column's and a domain's not-null by its pg_constraint row as PostgreSQL deparses it (pg_get_constraintdef, with NOT VALID and NO INHERIT), and no longer reads attnotnull or typnotnull, so a not-null made NOT VALID by hand is drift. Witness: drift.test.ts's operator "a not-null made NOT VALID".
   - **Defect:** `packages/grizzle/src/adapter/admission/drift.ts` — `descriptionRead` (`constraint`, `domain constraint`, and `column` arms).
   - **Why it matters:** On PostgreSQL 18+ / 19.0, `ALTER TABLE ... ADD CONSTRAINT ... NOT NULL col NOT VALID` sets `pg_attribute.attnotnull = true` immediately while recording `pg_constraint.contype = 'n'` with `convalidated = false`, allowing pre-existing `NULL` rows to remain in the table. `descriptionRead`'s `column` arm only checks `a.attnotnull`, and its `constraint` arm unconditionally excludes `contype IN ('n', 't')` regardless of `convalidated`. A hand-edited migration that adds `NOT NULL ... NOT VALID` and omits `VALIDATE CONSTRAINT` therefore passes `grizzle migrate` drift checking with `NULL` values present, violating grizzle's settled "no nullable columns" invariant. In the same vein, `domain constraint` does not filter validated `contype = 'n'` rows even though `type` already checks `pg_type.typnotnull`, causing false drift if a domain with a cataloged `NOT NULL` constraint is renamed.
   - **Concrete change:** Extract one shared predicate for described constraints and use it in both the `constraint` and `domain constraint` arms:
     ```ts
     /** Exclude constraint triggers (

> **Verdict: ADAPTED** (S-PLAN, small, P2). This is real. PG19 sets attnotnull even for a not-valid not-null constraint (pg_attribute.h:123), and the column arm reads only attnotnull (packages/grizzle/src/adapter/admission/drift.ts:1138), while the constraint arm excludes contype 'n' whatever convalidated says (packages/grizzle/src/adapter/admission/drift.ts:1169). The fix belongs in the constraint arm: exclude 'n' only when convalidated is true (or have the column arm mark it not valid), so an unvalidated NOT NULL from a custom migration shows as drift. The domain-arm duplication the finding names does no harm, because pg_get_constraintdef prints NOT VALID. At `packages/grizzle/src/adapter/admission/drift.ts:1169`.
