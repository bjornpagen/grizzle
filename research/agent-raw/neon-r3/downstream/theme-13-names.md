### 14. Roles, logins and program names: a role shared across logins, namespaced programs, scoped reads adopted `[mJ]`

About 12 sites. Severity SEC (check and act are two calls on two logins; edullm's child scoping lives in app code; den's role reads a whole level) and ERG.

**Fix.**
- A role servable by several logins.
- Workload programs namespaced by workload or role.
- Role entries over derived and query relations.
- `schema.empty` (DENSCOPE).

edullm should adopt `role({contexts, scope})` with a Clerk-verified context. That is an adoption gap, not a grizzle gap.

Members:
- metis:
  - `speech-flow/src/logins.ts:19-25`, `ops/src/level.ts:16-20,36-42` (SEC);
  - `database/src/content.ts:76-81` (the `MediaAliasesLogin`);
  - STANDARDS.md:143; COMPILER.md:689;
  - `essay-grading/src/roles.ts:7`, `proctoring/src/analysis/roles.ts:9`, `gradebook-writeback/src/roles.ts:7`, `gap-analysis-flow/src/roles.ts:9` (insert-only den records: "no role gives update/delete").
- den:
  - TODO.md:23-26, `integration/slice/reads.ts:24` (DENSCOPE, an over-broad read, SEC);
  - `docs/build/repin.md:19,29` (no role holds a closed relation; a fragment declares no derived relation, so `SeatLevel` is an extra level).
- edullm:
  - `qti-database/src/app.ts:221-445`, `content.ts:73,341` (child from `r.param` with an unscoped role, SEC);
  - `app.ts:96`, `content.ts:42` (`Readonly<typeof Ledger.relations>` widening: no role entry holds a derived relation).

