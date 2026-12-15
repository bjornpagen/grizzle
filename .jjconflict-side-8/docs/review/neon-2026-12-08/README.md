# Neon review, 2026-12-08

Gemini 4 Neon (reasoning effort xhigh) reviewed grizzle main ba267d2a and the toolchain it vendors (e4c99f2f), one
module or concern per call, asking for cutover refactors that make bug classes unwritable, judged by the
representation-first standard. Each file below holds one call's scope and its findings verbatim; `raw/` holds each
call's full answer, its reasoning summary and its token usage. A cut-off call stopped at the model's output limit;
its findings are the ones it wrote before the cut.

Each finding carries its verdict (ACCEPTED, ADAPTED or REJECTED) under it, judged against the source at main
43b1d068, with the owner, size and priority of each kept item. A fix that lands sets its item's status to its sha.

## Calls (63 answered, 386 findings)

| Call | Section | Answer | Findings | Scope |
|---|---|---|---|---|
| [borrows.4](borrows.4.md) | isolation: the borrow checker (call 4 of 4) | complete | 6 | `packages/engine/src/analysis/isolation/borrows.ts (lines 3696 to 3888; the rest of the file is reviewed in another call)` |
| [checker.1](checker.1.md) | the checker (call 1 of 5) | complete | 8 | `packages/engine/src/check/checker.ts (lines 1 to 1210; the rest of the file is reviewed in another call)` |
| [cli.2](cli.2.md) | the CLI: generate, migrate apply and drift (call 2 of 6) | complete | 2 | `packages/grizzle/src/cli/generate.ts (lines 1395 to 1527; the rest of the file is reviewed in another call)` |
| [cli.4](cli.4.md) | the CLI: generate, migrate apply and drift (call 4 of 6) | complete | 3 | `packages/grizzle/src/adapter/migrate/apply.ts (lines 1545 to 1613; the rest of the file is reviewed in another call)` |
| [cli.5](cli.5.md) | the CLI: generate, migrate apply and drift (call 5 of 6) | cut off | 1 | `packages/grizzle/src/adapter/admission/drift.ts (lines 1 to 1625; the rest of the file is reviewed in another call)` |
| [cligen.1](cligen.1.md) | the CLI generator (call 1 of 4) | complete | 8 | `packages/cli-generator/src/emit/cli.ts (lines 1 to 1815; the rest of the file is reviewed in another call)` |
| [cligen.2](cligen.2.md) | the CLI generator (call 2 of 4) | complete | 8 | `packages/cli-generator/src/emit/cli.ts (lines 1816 to 2697; the rest of the file is reviewed in another call)` |
| [cligen.3](cligen.3.md) | the CLI generator (call 3 of 4) | cut off | 6 | `packages/cli-generator/src/normalize/bodies.ts (lines 1 to 1948; the rest of the file is reviewed in another call)` |
| [cligen.4](cligen.4.md) | the CLI generator (call 4 of 4) | cut off | 6 | `packages/cli-generator/src/normalize/bodies.ts (lines 1949 to 3081; the rest of the file is reviewed in another call)` |
| [deploy-diff.1](deploy-diff.1.md) | deploy: the schema diff (call 1 of 4) | cut off | 7 | `packages/engine/src/deploy/diff/diff.ts (lines 1 to 828; the rest of the file is reviewed in another call)` |
| [deploy-rest.1](deploy-rest.1.md) | deploy: migration plan, ledger, rendering, snapshots, with their contract (call 1 of 4) | complete | 2 | `docs/operations.md` |
| [deploy-rest.2-r2](deploy-rest.2-r2.md) | deploy: migration plan, ledger, rendering, snapshots, with their contract (call 2 of 2) | complete | 8 | `packages/engine/src/deploy/snapshot/types.ts (with line numbers)` |
| [deploy-rest.2-r3](deploy-rest.2-r3.md) | deploy: migration plan, ledger, rendering, snapshots, with their contract (call 2 of 2) | complete | 9 | `packages/engine/src/deploy/snapshot/types.ts` |
| [deploy-rest.2](deploy-rest.2.md) | deploy: migration plan, ledger, rendering, snapshots, with their contract (call 2 of 4) | complete | 8 | `packages/engine/src/deploy/diff/plan.ts` |
| [deploy-rest.3](deploy-rest.3.md) | deploy: migration plan, ledger, rendering, snapshots, with their contract (call 3 of 4) | complete | 8 | `packages/engine/src/deploy/ledger/ledger.ts` |
| [deploy-rest.4](deploy-rest.4.md) | deploy: migration plan, ledger, rendering, snapshots, with their contract (call 4 of 4) | complete | 6 | `packages/engine/src/deploy/render/folder.ts` |
| [fields.1](fields.1.md) | public fields, the schema API and texts (call 1 of 4) | complete | 5 | `packages/engine/src/public/fields.ts` |
| [laws.1](laws.1.md) | the laws model and the law IR (call 1 of 4) | cut off | 4 | `packages/engine/src/laws/model/model.ts (lines 1 to 1078; the rest of the file is reviewed in another call)` |
| [laws.2-r2](laws.2-r2.md) | the laws model and the law IR (call 2 of 2) | cut off | 5 | `packages/engine/src/laws/model/uniques.ts (with line numbers)` |
| [laws.2](laws.2.md) | the laws model and the law IR (call 2 of 4) | cut off | 1 | `packages/engine/src/laws/model/model.ts (lines 1079 to 2251; the rest of the file is reviewed in another call)` |
| [laws.3](laws.3.md) | the laws model and the law IR (call 3 of 4) | complete | 12 | `packages/engine/src/ir/law.ts` |
| [laws.4](laws.4.md) | the laws model and the law IR (call 4 of 4) | cut off | 1 | `packages/engine/src/laws/model/restate.ts`<br>`packages/engine/src/laws/model/uniques.ts` |
| [lower-exist.4](lower-exist.4.md) | lowering: existence optimization and regions (call 4 of 5) | complete | 7 | `packages/engine/src/lower/shapes/region/index.ts (lines 1194 to 1675; the rest of the file is reviewed in another call)` |
| [roles.2](roles.2.md) | physical DDL: roles and index selection (call 2 of 4) | cut off | 1 | `packages/engine/src/physical/ddl/roles.ts (lines 1562 to 2317; the rest of the file is reviewed in another call)` |
| [schema.1](schema.1.md) | the schema model: relations, representability, worlds (call 1 of 4) | complete | 4 | `docs/limits.md` |
| [schema.2-r3](schema.2-r3.md) | the schema model: relations, representability, worlds (call 2 of 2) | complete | 8 | `packages/engine/src/schema/schema.ts` |
| [seals.1](seals.1.md) | isolation: seals and the isolation facts of programs, with their contract (call 1 of 3) | complete | 5 | `docs/errors-and-concurrency.md` |
| [seals.2-r2](seals.2-r2.md) | isolation: seals and the isolation facts of programs, with their contract (call 2 of 2) | cut off | 2 | `packages/engine/src/program/isolation/input.ts (with line numbers)` |
| [served.1](served.1.md) | served reads, routes and access (call 1 of 3) | complete | 3 | `docs/access.md` |
| [sql.1](sql.1.md) | the SQL layer: build, transform, pull-up, naming (call 1 of 4) | cut off | 3 | `packages/engine/src/sql/build.ts` |
| [sql.2](sql.2.md) | the SQL layer: build, transform, pull-up, naming (call 2 of 4) | complete | 9 | `packages/engine/src/sql/transform.ts (lines 1 to 1973; the rest of the file is reviewed in another call)` |
| [tc-gate1-r3](tc-gate1-r3.md) | the toolchain's gate: preset, workspace gate, tsconfigs, typecheck | cut off | 3 | `packages/devtools/src/preset.ts`<br>`packages/devtools/src/workspace-gate.ts`<br>`packages/devtools/src/workspace/tsconfigs.ts`<br>`packages/devtools/src/tool-typecheck.ts`<br>`packages/devtools/src/workspace/core-lint.ts`<br>`packages/devtools/src/workspace/test-system.ts`<br>`packages/devtools/src/workspace/rules.ts` |
| [tc-gate1.2](tc-gate1.2.md) | the toolchain's gate: preset, workspace gate, tsconfigs, typecheck (call 2 of 3) | cut off | 1 | `packages/devtools/src/workspace-gate.ts`<br>`packages/devtools/src/workspace/tsconfigs.ts`<br>`packages/devtools/src/tool-typecheck.ts` |
| [tc-gate1.3](tc-gate1.3.md) | the toolchain's gate: preset, workspace gate, tsconfigs, typecheck (call 3 of 3) | complete | 7 | `packages/devtools/src/workspace/core-lint.ts`<br>`packages/devtools/src/workspace/test-system.ts`<br>`packages/devtools/src/workspace/rules.ts` |
| [tc-gate2.2](tc-gate2.2.md) | the toolchain's lint plugin, land script and tool wrappers (call 2 of 4) | complete | 8 | `packages/devtools/src/oxlint/rules/no-case-list.ts` |
| [tc-gate2.3](tc-gate2.3.md) | the toolchain's lint plugin, land script and tool wrappers (call 3 of 4) | complete | 13 | `packages/devtools/src/oxlint/rules/side-effect-free.ts`<br>`packages/devtools/src/workspace/catalog-agreement.ts` |
| [tc-gate2.4](tc-gate2.4.md) | the toolchain's lint plugin, land script and tool wrappers (call 4 of 4) | complete | 7 | `packages/devtools/src/workspace/quarantine.ts`<br>`packages/devtools/src/tool-oxlint.ts`<br>`packages/devtools/src/turbo.ts` |
| [tc-mut.1](tc-mut.1.md) | the toolchain's testing library: fuzz, mutation, oracles, matchers, seeds (call 1 of 2) | cut off | 5 | `packages/testing/src/fuzz.ts`<br>`packages/testing/src/mutants.ts`<br>`packages/testing/src/mutate.ts`<br>`packages/testing/src/oracle.ts` |
| [tc-prop.1](tc-prop.1.md) | the toolchain's testing library: properties, generators, shrinking, exploration (call 1 of 5) | cut off | 3 | `packages/testing/src/property.ts` |
| [tc-runner1.1](tc-runner1.1.md) | the toolchain's test runner: work, pool, schedule (call 1 of 4) | cut off | 1 | `packages/testing/src/runner/work.ts (lines 1 to 1440; the rest of the file is reviewed in another call)` |
| [tc-runner1.2](tc-runner1.2.md) | the toolchain's test runner: work, pool, schedule (call 2 of 4) | complete | 5 | `packages/testing/src/runner/work.ts (lines 1441 to 1567; the rest of the file is reviewed in another call)` |
| [tc-runner2.1](tc-runner2.1.md) | the toolchain's test runner: cases, run, search, closure, affected (call 1 of 4) | cut off | 3 | `packages/testing/src/runner/case.ts` |
| [tc-runner2.2-r3](tc-runner2.2-r3.md) | the toolchain's test runner: cases, run, search, closure, affected (call 2 of 2) | complete | 9 | `packages/testing/src/runner/affected.ts` |
| [tc-runner2.2](tc-runner2.2.md) | the toolchain's test runner: cases, run, search, closure, affected (call 2 of 4) | complete | 10 | `packages/testing/src/runner/run.ts` |
| [tc-runner2.3](tc-runner2.3.md) | the toolchain's test runner: cases, run, search, closure, affected (call 3 of 4) | cut off | 3 | `packages/testing/src/runner/search.ts` |
| [tests-oracle.1](tests-oracle.1.md) | grizzle's test suite: the oracle runner and reference evaluator (call 1 of 8) | complete | 11 | `test/support/oracle/runner.ts (lines 1 to 613; the rest of the file is reviewed in another call)` |
| [tests-oracle.2](tests-oracle.2.md) | grizzle's test suite: the oracle runner and reference evaluator (call 2 of 8) | complete | 13 | `test/support/oracle/runner.ts (lines 614 to 1177; the rest of the file is reviewed in another call)` |
| [tests-oracle.3](tests-oracle.3.md) | grizzle's test suite: the oracle runner and reference evaluator (call 3 of 8) | complete | 7 | `test/support/oracle/runner.ts (lines 1178 to 1619; the rest of the file is reviewed in another call)` |
| [tests-oracle.4](tests-oracle.4.md) | grizzle's test suite: the oracle runner and reference evaluator (call 4 of 8) | complete | 10 | `test/support/oracle/reference/evaluate.ts (lines 1 to 654; the rest of the file is reviewed in another call)` |
| [tests-oracle.5](tests-oracle.5.md) | grizzle's test suite: the oracle runner and reference evaluator (call 5 of 8) | complete | 5 | `test/support/oracle/reference/evaluate.ts (lines 655 to 979; the rest of the file is reviewed in another call)` |
| [tests-oracle.7](tests-oracle.7.md) | grizzle's test suite: the oracle runner and reference evaluator (call 7 of 8) | complete | 8 | `test/support/oracle/reference/evaluate.ts (lines 1482 to 2115; the rest of the file is reviewed in another call)` |
| [tests-oracle.8](tests-oracle.8.md) | grizzle's test suite: the oracle runner and reference evaluator (call 8 of 8) | complete | 10 | `test/support/oracle/reference/evaluate.ts (lines 2116 to 2359; the rest of the file is reviewed in another call)` |
| [tests-support.1-r2](tests-support.1-r2.md) | grizzle's test suite: judges, budgets, plans and the SQL verifier (call 1 of 2) | complete | 12 | `test.config.ts`<br>`test/support/judge.ts (with line numbers)` |
| [tests-support.1-r3](tests-support.1-r3.md) | grizzle's test suite: judges, budgets, plans and the SQL verifier (call 1 of 2) | complete | 10 | `test.config.ts`<br>`test/support/judge.ts` |
| [tests-support.1](tests-support.1.md) | grizzle's test suite: judges, budgets, plans and the SQL verifier (call 1 of 4) | complete | 7 | `test/support/oracle/verify/sql.ts (lines 1 to 328; the rest of the file is reviewed in another call)` |
| [tests-support.4](tests-support.4.md) | grizzle's test suite: judges, budgets, plans and the SQL verifier (call 4 of 4) | cut off | 5 | `test/support/oracle/verify/sql.ts (lines 3451 to 3879; the rest of the file is reviewed in another call)`<br>`test/support/budgets.ts`<br>`test/support/plans.ts`<br>`test/support/refusals.ts`<br>`test/support/assert.ts` |
| [theory-rest.1](theory-rest.1.md) | analysis: theory, families, upkeep and the schema analysis (call 1 of 6) | cut off | 8 | `packages/engine/src/analysis/theory/theory.ts` |
| [theory-rest.4](theory-rest.4.md) | analysis: theory, families, upkeep and the schema analysis (call 4 of 6) | complete | 6 | `packages/engine/src/analysis/schema.ts (lines 1 to 599; the rest of the file is reviewed in another call)` |
| [theory-rest.5](theory-rest.5.md) | analysis: theory, families, upkeep and the schema analysis (call 5 of 6) | complete | 8 | `packages/engine/src/analysis/schema.ts (lines 600 to 2030; the rest of the file is reviewed in another call)` |
| [theory-rest.6](theory-rest.6.md) | analysis: theory, families, upkeep and the schema analysis (call 6 of 6) | complete | 6 | `packages/engine/src/analysis/schema.ts (lines 2031 to 2162; the rest of the file is reviewed in another call)` |
| [write-plan.4](write-plan.4.md) | the write path: schedule plan and program compile (call 4 of 4) | cut off | 7 | `packages/engine/src/write/program/compile.ts (lines 1439 to 2416; the rest of the file is reviewed in another call)` |
| [write-runtime.1](write-runtime.1.md) | the write path: decisions and runtime binding and fill (call 1 of 4) | cut off | 2 | `packages/engine/src/write/program/decide.ts` |
| [write-runtime.4](write-runtime.4.md) | the write path: decisions and runtime binding and fill (call 4 of 4) | complete | 7 | `packages/engine/src/runtime/write/steps.ts` |

## Not answered

These calls' scopes ended at the output limit with no findings. They are not rerun: this review keeps the 63
answered calls, and these scopes stay unreviewed by Neon.

- `borrows.1`: `packages/engine/src/analysis/isolation/borrows.ts (lines 1 to 1393; the rest of the file is reviewed in another call)`
- `borrows.2`: `packages/engine/src/analysis/isolation/borrows.ts (lines 1394 to 2182; the rest of the file is reviewed in another call)`
- `borrows.3`: `packages/engine/src/analysis/isolation/borrows.ts (lines 2183 to 3695; the rest of the file is reviewed in another call)`
- `checker.2`: `packages/engine/src/check/checker.ts (lines 1211 to 2941; the rest of the file is reviewed in another call)`
- `checker.3`: `packages/engine/src/check/checker.ts (lines 2942 to 4111; the rest of the file is reviewed in another call)`
- `checker.4`: `packages/engine/src/check/checker.ts (lines 4112 to 5747; the rest of the file is reviewed in another call)`
- `checker.5`: `packages/engine/src/check/checker.ts (lines 5748 to 6342; the rest of the file is reviewed in another call)`
- `cli.1`: `packages/grizzle/src/cli/generate.ts (lines 1 to 1394; the rest of the file is reviewed in another call)`
- `cli.3`: `packages/grizzle/src/adapter/migrate/apply.ts (lines 1 to 1544; the rest of the file is reviewed in another call)`
- `cli.6`: `packages/grizzle/src/adapter/admission/drift.ts (lines 1626 to 2518; the rest of the file is reviewed in another call)`
- `deploy-diff.2`: `packages/engine/src/deploy/diff/diff.ts (lines 829 to 2352; the rest of the file is reviewed in another call)`
- `deploy-diff.3`: `packages/engine/src/deploy/diff/diff.ts (lines 2353 to 3931; the rest of the file is reviewed in another call)`
- `deploy-diff.4`: `packages/engine/src/deploy/diff/diff.ts (lines 3932 to 5158; the rest of the file is reviewed in another call)`
- `fields.2`: `packages/engine/src/schema/api.ts`, `packages/engine/src/text/refinement.ts`
- `fields.3`: `packages/engine/src/text/field.ts`, `packages/engine/src/types/fields/field.ts`
- `fields.4`: `packages/engine/src/types/fields/source.ts`
- `lower-cte.1`: `packages/engine/src/lower/optimize/cte-policy/index.ts (lines 1 to 1255; the rest of the file is reviewed in another call)`
- `lower-cte.2`: `packages/engine/src/lower/optimize/cte-policy/index.ts (lines 1256 to 2455; the rest of the file is reviewed in another call)`
- `lower-cte.3`: `packages/engine/src/lower/optimize/cte-policy/index.ts (lines 2456 to 2588; the rest of the file is reviewed in another call)`, `packages/engine/src/lower/shapes/index.ts (lines 1 to 910; the rest of the file is reviewed in another call)`
- `lower-cte.4`: `packages/engine/src/lower/shapes/index.ts (lines 911 to 1560; the rest of the file is reviewed in another call)`
- `lower-exist.1`: `packages/engine/src/lower/optimize/existence/index.ts (lines 1 to 1242; the rest of the file is reviewed in another call)`
- `lower-exist.2`: `packages/engine/src/lower/optimize/existence/index.ts (lines 1243 to 1897; the rest of the file is reviewed in another call)`
- `lower-exist.3`: `packages/engine/src/lower/shapes/region/index.ts (lines 1 to 1193; the rest of the file is reviewed in another call)`
- `lower-exist.5`: `packages/engine/src/lower/optimize/demand/editor.ts`
- `roles.1`: `packages/engine/src/physical/ddl/roles.ts (lines 1 to 1561; the rest of the file is reviewed in another call)`
- `roles.3`: `packages/engine/src/physical/indexes/engine.ts (lines 1 to 1251; the rest of the file is reviewed in another call)`
- `roles.4`: `packages/engine/src/physical/indexes/engine.ts (lines 1252 to 1445; the rest of the file is reviewed in another call)`, `packages/engine/src/physical/indexes/coverage.ts`
- `schema.2`: `packages/engine/src/schema/relation.ts`
- `schema.3`: `packages/engine/src/schema/representability.ts`
- `schema.4`: `packages/engine/src/schema/world.ts`
- `seals.2`: `packages/engine/src/analysis/isolation/seals.ts`, `packages/engine/src/program/isolation/borrows.ts`
- `seals.3`: `packages/engine/src/program/isolation/member-facts.ts`, `packages/engine/src/program/isolation/input.ts`
- `served.2`: `packages/engine/src/served/json.ts`, `packages/engine/src/served/forms.ts`
- `served.3`: `packages/engine/src/served/read.ts`, `packages/engine/src/served/difference.ts`, `packages/engine/src/served/spine.ts`, `packages/engine/src/served/matchers.ts`, `packages/engine/src/served/unserved.ts`, `packages/engine/src/logical/routes.ts`, `packages/engine/src/deploy/admission/roles.ts`
- `sql.3`: `packages/engine/src/sql/transform.ts (lines 1974 to 2910; the rest of the file is reviewed in another call)`, `packages/engine/src/sql/pull-up.ts`, `packages/engine/src/sql/naming.ts`
- `sql.4`: `packages/engine/src/sql/constants.ts`
- `tc-gate1.1`: `packages/devtools/src/preset.ts`
- `tc-gate2.1`: `packages/devtools/src/config.ts`, `packages/devtools/bin/land.sh`, `packages/devtools/src/oxlint-plugin.ts`, `packages/devtools/src/oxlint/prove.ts`
- `tc-mut.2`: `packages/testing/src/matcher.ts`, `packages/testing/src/seeds.ts`, `packages/testing/src/replay.ts`, `packages/testing/src/fact.ts`
- `tc-prop.2`: `packages/testing/src/gen.ts`
- `tc-prop.3`: `packages/testing/src/shrink.ts`
- `tc-prop.4`: `packages/testing/src/explore.ts (lines 1 to 1154; the rest of the file is reviewed in another call)`
- `tc-prop.5`: `packages/testing/src/explore.ts (lines 1155 to 1909; the rest of the file is reviewed in another call)`
- `tc-runner1.3`: `packages/testing/src/runner/pool.ts`
- `tc-runner1.4`: `packages/testing/src/runner/schedule.ts`
- `tc-runner2.4`: `packages/testing/src/runner/closure.ts`
- `tests-oracle.6`: `test/support/oracle/reference/evaluate.ts (lines 980 to 1481; the rest of the file is reviewed in another call)`
- `tests-support.2`: `test/support/oracle/verify/sql.ts (lines 329 to 2000; the rest of the file is reviewed in another call)`
- `tests-support.3`: `test/support/oracle/verify/sql.ts (lines 2001 to 3450; the rest of the file is reviewed in another call)`
- `theory-query.1`: `packages/engine/src/analysis/theory/query.ts (lines 1 to 1579; the rest of the file is reviewed in another call)`
- `theory-query.2`: `packages/engine/src/analysis/theory/query.ts (lines 1580 to 3188; the rest of the file is reviewed in another call)`
- `theory-query.3`: `packages/engine/src/analysis/theory/query.ts (lines 3189 to 4759; the rest of the file is reviewed in another call)`
- `theory-query.4`: `packages/engine/src/analysis/theory/query.ts (lines 4760 to 5378; the rest of the file is reviewed in another call)`
- `theory-rest.2`: `packages/engine/src/analysis/theory/families.ts`
- `theory-rest.3`: `packages/engine/src/analysis/theory/upkeep.ts`
- `write-plan.1`: `packages/engine/src/write/schedule/plan.ts (lines 1 to 1279; the rest of the file is reviewed in another call)`
- `write-plan.2`: `packages/engine/src/write/schedule/plan.ts (lines 1280 to 1769; the rest of the file is reviewed in another call)`
- `write-plan.3`: `packages/engine/src/write/program/compile.ts (lines 1 to 1438; the rest of the file is reviewed in another call)`
- `write-runtime.2`: `packages/engine/src/runtime/write/bind.ts`
- `write-runtime.3`: `packages/engine/src/runtime/write/fill.ts`

## Verdicts

386 findings judged against main 43b1d068: 172 accepted, 157 adapted, 57 rejected.
Every finding is then fixed or answered by its Neon fix lane (N-*), which writes a `> **Status:**` line under it;
the tables below read the last such line of each finding at main 42629e3a: 345 fixed, 41 wrong, 0 open.

| Call | Lane | Findings | Accepted | Adapted | Rejected | Fixed | Wrong | Open |
|---|---|---|---|---|---|---|---|---|
| [borrows.4](borrows.4.md) | N-BORROWS | 6 | 1 | 3 | 2 | 4 | 2 | 0 |
| [checker.1](checker.1.md) | N-CHECKER | 8 | 4 | 2 | 2 | 7 | 1 | 0 |
| [cli.2](cli.2.md) | N-CLI-GENERATE | 2 | 2 | 0 | 0 | 2 | 0 | 0 |
| [cli.4](cli.4.md) | N-MIGRATE | 3 | 2 | 1 | 0 | 3 | 0 | 0 |
| [cli.5](cli.5.md) | N-MIGRATE | 1 | 0 | 1 | 0 | 1 | 0 | 0 |
| [cligen.1](cligen.1.md) | N-CLIGEN-EMIT | 8 | 4 | 4 | 0 | 8 | 0 | 0 |
| [cligen.2](cligen.2.md) | N-CLIGEN-EMIT | 8 | 4 | 3 | 1 | 8 | 0 | 0 |
| [cligen.3](cligen.3.md) | N-CLIGEN-NORM | 6 | 4 | 2 | 0 | 6 | 0 | 0 |
| [cligen.4](cligen.4.md) | N-CLIGEN-NORM | 6 | 2 | 4 | 0 | 6 | 0 | 0 |
| [deploy-diff.1](deploy-diff.1.md) | N-DIFF | 7 | 2 | 5 | 0 | 7 | 0 | 0 |
| [deploy-rest.1](deploy-rest.1.md) | N-SNAPSHOT | 2 | 0 | 1 | 1 | 1 | 1 | 0 |
| [deploy-rest.2-r2](deploy-rest.2-r2.md) | N-SNAPSHOT | 8 | 3 | 3 | 2 | 8 | 0 | 0 |
| [deploy-rest.2-r3](deploy-rest.2-r3.md) | N-SNAPSHOT | 9 | 1 | 5 | 3 | 9 | 0 | 0 |
| [deploy-rest.2](deploy-rest.2.md) | N-DIFF | 8 | 2 | 4 | 2 | 6 | 2 | 0 |
| [deploy-rest.3](deploy-rest.3.md) | N-LEDGER | 8 | 3 | 3 | 2 | 7 | 1 | 0 |
| [deploy-rest.4](deploy-rest.4.md) | N-LEDGER | 6 | 2 | 4 | 0 | 6 | 0 | 0 |
| [fields.1](fields.1.md) | N-FIELDS | 5 | 1 | 1 | 3 | 4 | 1 | 0 |
| [laws.1](laws.1.md) | N-LAWS-MODEL | 4 | 1 | 2 | 1 | 3 | 1 | 0 |
| [laws.2-r2](laws.2-r2.md) | N-LAWS-MODEL | 5 | 2 | 2 | 1 | 4 | 1 | 0 |
| [laws.2](laws.2.md) | N-LAWS-MODEL | 1 | 0 | 0 | 1 | 1 | 0 | 0 |
| [laws.3](laws.3.md) | N-LAWS-REPR | 12 | 11 | 1 | 0 | 12 | 0 | 0 |
| [laws.4](laws.4.md) | N-LAWS-MODEL | 1 | 1 | 0 | 0 | 1 | 0 | 0 |
| [lower-exist.4](lower-exist.4.md) | N-LOWER-EXIST | 7 | 1 | 6 | 0 | 7 | 0 | 0 |
| [roles.2](roles.2.md) | N-SCHEMA | 1 | 0 | 0 | 1 | 0 | 1 | 0 |
| [schema.1](schema.1.md) | N-SCHEMA | 4 | 0 | 0 | 4 | 0 | 4 | 0 |
| [schema.2-r3](schema.2-r3.md) | N-SCHEMA | 8 | 6 | 1 | 1 | 7 | 1 | 0 |
| [seals.1](seals.1.md) | N-DOCS | 5 | 3 | 1 | 1 | 4 | 1 | 0 |
| [seals.2-r2](seals.2-r2.md) | N-BORROWS | 2 | 0 | 2 | 0 | 2 | 0 | 0 |
| [served.1](served.1.md) | N-DOCS | 3 | 2 | 1 | 0 | 3 | 0 | 0 |
| [sql.1](sql.1.md) | N-SQL | 3 | 1 | 2 | 0 | 3 | 0 | 0 |
| [sql.2](sql.2.md) | N-SQL | 9 | 5 | 2 | 2 | 9 | 0 | 0 |
| [tc-gate1-r3](tc-gate1-r3.md) | N-TC-WORKSPACE | 3 | 1 | 2 | 0 | 3 | 0 | 0 |
| [tc-gate1.2](tc-gate1.2.md) | N-TC-WORKSPACE | 1 | 1 | 0 | 0 | 1 | 0 | 0 |
| [tc-gate1.3](tc-gate1.3.md) | N-TC-WORKSPACE | 7 | 3 | 4 | 0 | 7 | 0 | 0 |
| [tc-gate2.2](tc-gate2.2.md) | N-TC-OXLINT | 8 | 7 | 1 | 0 | 8 | 0 | 0 |
| [tc-gate2.3](tc-gate2.3.md) | N-TC-OXLINT | 13 | 11 | 2 | 0 | 13 | 0 | 0 |
| [tc-gate2.4](tc-gate2.4.md) | N-TC-WORKSPACE | 7 | 1 | 5 | 1 | 7 | 0 | 0 |
| [tc-mut.1](tc-mut.1.md) | N-TC-TESTING | 5 | 5 | 0 | 0 | 5 | 0 | 0 |
| [tc-prop.1](tc-prop.1.md) | N-TC-TESTING | 3 | 0 | 1 | 2 | 1 | 2 | 0 |
| [tc-runner1.1](tc-runner1.1.md) | N-TC-TESTING | 1 | 1 | 0 | 0 | 1 | 0 | 0 |
| [tc-runner1.2](tc-runner1.2.md) | N-TC-TESTING | 5 | 4 | 0 | 1 | 4 | 1 | 0 |
| [tc-runner2.1](tc-runner2.1.md) | N-TC-RUNNER | 3 | 3 | 0 | 0 | 3 | 0 | 0 |
| [tc-runner2.2-r3](tc-runner2.2-r3.md) | N-TC-RUNNER | 9 | 5 | 4 | 0 | 9 | 0 | 0 |
| [tc-runner2.2](tc-runner2.2.md) | N-TC-RUNNER | 10 | 7 | 1 | 2 | 8 | 2 | 0 |
| [tc-runner2.3](tc-runner2.3.md) | N-TC-RUNNER | 3 | 2 | 1 | 0 | 3 | 0 | 0 |
| [tests-oracle.1](tests-oracle.1.md) | N-ORACLE-RUNNER | 11 | 2 | 6 | 3 | 8 | 3 | 0 |
| [tests-oracle.2](tests-oracle.2.md) | N-ORACLE-RUNNER | 13 | 5 | 5 | 3 | 12 | 1 | 0 |
| [tests-oracle.3](tests-oracle.3.md) | N-ORACLE-RUNNER | 7 | 4 | 3 | 0 | 7 | 0 | 0 |
| [tests-oracle.4](tests-oracle.4.md) | N-ORACLE-REF | 10 | 4 | 5 | 1 | 9 | 1 | 0 |
| [tests-oracle.5](tests-oracle.5.md) | N-ORACLE-REF | 5 | 0 | 4 | 1 | 4 | 1 | 0 |
| [tests-oracle.7](tests-oracle.7.md) | N-ORACLE-REF | 8 | 2 | 3 | 3 | 5 | 3 | 0 |
| [tests-oracle.8](tests-oracle.8.md) | N-ORACLE-REF | 10 | 3 | 1 | 6 | 4 | 6 | 0 |
| [tests-support.1-r2](tests-support.1-r2.md) | N-TEST-SUPPORT | 12 | 6 | 6 | 0 | 12 | 0 | 0 |
| [tests-support.1-r3](tests-support.1-r3.md) | N-TEST-SUPPORT | 10 | 3 | 7 | 0 | 10 | 0 | 0 |
| [tests-support.1](tests-support.1.md) | N-TEST-SUPPORT | 7 | 6 | 1 | 0 | 7 | 0 | 0 |
| [tests-support.4](tests-support.4.md) | N-TEST-SUPPORT | 5 | 4 | 1 | 0 | 5 | 0 | 0 |
| [theory-rest.1](theory-rest.1.md) | N-THEORY | 8 | 1 | 6 | 1 | 7 | 1 | 0 |
| [theory-rest.4](theory-rest.4.md) | N-CHECKED-SCHEMA | 6 | 3 | 3 | 0 | 6 | 0 | 0 |
| [theory-rest.5](theory-rest.5.md) | N-CHECKED-SCHEMA | 8 | 1 | 7 | 0 | 8 | 0 | 0 |
| [theory-rest.6](theory-rest.6.md) | N-CHECKED-SCHEMA | 6 | 1 | 3 | 2 | 5 | 1 | 0 |
| [write-plan.4](write-plan.4.md) | N-WRITE-PLAN | 7 | 2 | 5 | 0 | 7 | 0 | 0 |
| [write-runtime.1](write-runtime.1.md) | N-WRITE-RUNTIME | 2 | 0 | 2 | 0 | 1 | 1 | 0 |
| [write-runtime.4](write-runtime.4.md) | N-WRITE-RUNTIME | 7 | 4 | 2 | 1 | 6 | 1 | 0 |

## Lanes

| Lane | Calls | Findings | Fixed | Wrong | Open |
|---|---|---|---|---|---|
| N-BORROWS | borrows.4, seals.2-r2 | 8 | 6 | 2 | 0 |
| N-CHECKED-SCHEMA | theory-rest.4, theory-rest.5, theory-rest.6 | 20 | 19 | 1 | 0 |
| N-CHECKER | checker.1 | 8 | 7 | 1 | 0 |
| N-CLI-GENERATE | cli.2 | 2 | 2 | 0 | 0 |
| N-CLIGEN-EMIT | cligen.1, cligen.2 | 16 | 16 | 0 | 0 |
| N-CLIGEN-NORM | cligen.3, cligen.4 | 12 | 12 | 0 | 0 |
| N-DIFF | deploy-diff.1, deploy-rest.2 | 15 | 13 | 2 | 0 |
| N-DOCS | seals.1, served.1 | 8 | 7 | 1 | 0 |
| N-FIELDS | fields.1 | 5 | 4 | 1 | 0 |
| N-LAWS-MODEL | laws.1, laws.2-r2, laws.2, laws.4 | 11 | 9 | 2 | 0 |
| N-LAWS-REPR | laws.3 | 12 | 12 | 0 | 0 |
| N-LEDGER | deploy-rest.3, deploy-rest.4 | 14 | 13 | 1 | 0 |
| N-LOWER-EXIST | lower-exist.4 | 7 | 7 | 0 | 0 |
| N-MIGRATE | cli.4, cli.5 | 4 | 4 | 0 | 0 |
| N-ORACLE-REF | tests-oracle.4, tests-oracle.5, tests-oracle.7, tests-oracle.8 | 33 | 22 | 11 | 0 |
| N-ORACLE-RUNNER | tests-oracle.1, tests-oracle.2, tests-oracle.3 | 31 | 27 | 4 | 0 |
| N-SCHEMA | roles.2, schema.1, schema.2-r3 | 13 | 7 | 6 | 0 |
| N-SNAPSHOT | deploy-rest.1, deploy-rest.2-r2, deploy-rest.2-r3 | 19 | 18 | 1 | 0 |
| N-SQL | sql.1, sql.2 | 12 | 12 | 0 | 0 |
| N-TC-OXLINT | tc-gate2.2, tc-gate2.3 | 21 | 21 | 0 | 0 |
| N-TC-RUNNER | tc-runner2.1, tc-runner2.2-r3, tc-runner2.2, tc-runner2.3 | 25 | 23 | 2 | 0 |
| N-TC-TESTING | tc-mut.1, tc-prop.1, tc-runner1.1, tc-runner1.2 | 14 | 11 | 3 | 0 |
| N-TC-WORKSPACE | tc-gate1-r3, tc-gate1.2, tc-gate1.3, tc-gate2.4 | 18 | 18 | 0 | 0 |
| N-TEST-SUPPORT | tests-support.1-r2, tests-support.1-r3, tests-support.1, tests-support.4 | 34 | 34 | 0 | 0 |
| N-THEORY | theory-rest.1 | 8 | 7 | 1 | 0 |
| N-WRITE-PLAN | write-plan.4 | 7 | 7 | 0 | 0 |
| N-WRITE-RUNTIME | write-runtime.1, write-runtime.4 | 9 | 7 | 2 | 0 |

## What we land (ACCEPTED and ADAPTED, in priority order)

Priority 1 is a wrong answer, a security hole or a lost guarantee; 4 is a modest cleanup. Status is the lane's:
`open` until its status line lands, then `fixed <sha>`, `fixed with <finding>` or `wrong`.

| Id | Summary | Verdict | Owner | Lane | Size | Priority | Status |
|---|---|---|---|---|---|---|---|
| [borrows.4#1](borrows.4.md) | writtenRow ignores the guard fields of a generated law column | ACCEPTED | S-ISO | N-BORROWS | small | 1 | fixed e2d0df8e |
| [laws.1#1](laws.1.md) | immediateOf marks containments immediate when any native is a check | ACCEPTED | S-ISO | N-LAWS-MODEL | small | 1 | fixed 0ec56cac |
| [schema.2-r3#1](schema.2-r3.md) | FragmentRefused bypass: extension statements never checked against lower levels' fragments | ACCEPTED | S-MODEL | N-SCHEMA | small | 1 | fixed e9e20730 |
| [tc-runner2.2-r3#1](tc-runner2.2-r3.md) | verified push gate skips traceStands, passing stale PostgreSQL and runtime-read verdicts | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 1 | fixed 89651a23 |
| [theory-rest.1#1](theory-rest.1.md) | Stored-derived assembly misses alias names; suspected stale upkeep holders | ADAPTED | S-ISO | N-THEORY | small | 1 | fixed d8ee05e7 |
| [borrows.4#3](borrows.4.md) | Key fields partly FK-carried and partly guard-pinned are refused | ADAPTED | S-ISO | N-BORROWS | small | 2 | fixed 854e3595 |
| [cli.5#1](cli.5.md) | NOT VALID NOT NULL constraint passes drift as a valid one | ADAPTED | S-PLAN | N-MIGRATE | small | 2 | fixed 7c11ddd6 |
| [cligen.1#5](cligen.1.md) | Schemaless JSON/form body fails the whole emitCli package | ADAPTED | S-MODEL | N-CLIGEN-EMIT | small | 2 | fixed 0d6e8bfc |
| [laws.4#1](laws.4.md) | Variant restatement skips field-op handles and misrewrites nested arm handles | ACCEPTED | S-PLAN | N-LAWS-MODEL | small | 2 | fixed d69d161a |
| [lower-exist.4#1](lower-exist.4.md) | Fence plain check misses aggregate, window, SRF and volatile targets | ADAPTED | S-LOWER | N-LOWER-EXIST | small | 2 | fixed bb935056 |
| [lower-exist.4#2](lower-exist.4.md) | Partly held among tuple is stated only as per-column marginals | ADAPTED | S-LOWER | N-LOWER-EXIST | small | 2 | fixed c7b8a6f5 |
| [tc-gate1-r3#1](tc-gate1-r3.md) | Alias-spelled rejected rules silently disable standard, testing and Tailwind rules | ACCEPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 2 | fixed 25189b5 |
| [tc-gate2.3#1](tc-gate2.3.md) | TSTypeAssertion and unlisted TS nodes skipped, disabling checks inside them | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 2 | fixed 73bb6a2 |
| [tc-gate2.3#2](tc-gate2.3.md) | Calling a proven constant inside a marked function goes unchecked | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 2 | fixed 73bb6a2 |
| [tc-gate2.3#4](tc-gate2.3.md) | Reassignable function declarations and parameters trusted as immutable | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 2 | fixed 73bb6a2 |
| [tc-gate2.3#5](tc-gate2.3.md) | callbackAt bypassed by string/computed keys and setters; wrong absent-property failure | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 2 | fixed 73bb6a2 |
| [tc-gate2.3#6](tc-gate2.3.md) | TS-wrapped member writes, for-await and using bypass prove | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 2 | fixed 73bb6a2 |
| [tc-gate2.3#7](tc-gate2.3.md) | isProvenInitializer accepts getters inside frozen object literals | ADAPTED | TOOLCHAIN | N-TC-OXLINT | small | 2 | fixed 73bb6a2 |
| [tc-mut.1#2](tc-mut.1.md) | Mutant holders miss curried Effect.fn(name)(body, ...pipeables), methods, property assignments | ACCEPTED | TOOLCHAIN | N-TC-TESTING | small | 2 | fixed 09aea971 |
| [tc-runner1.2#1](tc-runner1.2.md) | Tree-summed runqueue wait lets a loaded deadlocked tree escape stall detection | ACCEPTED | TOOLCHAIN | N-TC-TESTING | small | 2 | fixed f7f2a021 |
| [tc-runner2.1#1](tc-runner2.1.md) | Need-cache release leaks the scope of an open still in flight | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 2 | fixed 12585023 |
| [tc-runner2.1#2](tc-runner2.1.md) | runsOf closes the batch scope under a still-running guarded fiber | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 2 | fixed 41791b35 |
| [tests-oracle.4#1](tests-oracle.4.md) | Evaluator and DAG structural defects are reported as reference declines | ACCEPTED | S-TEST | N-ORACLE-REF | small | 2 | fixed 278f88e9 |
| [tests-oracle.4#2](tests-oracle.4.md) | Declined-term identity drops the variant operation, colliding distinct terms | ACCEPTED | S-TEST | N-ORACLE-REF | small | 2 | fixed 278f88e9 |
| [tests-oracle.4#4](tests-oracle.4.md) | Reference evaluator imports the compiler's onlyPairsOf | ADAPTED | S-TEST | N-ORACLE-REF | small | 2 | fixed 278f88e9 |
| [tests-support.4#1](tests-support.4.md) | fixtureNeedBudget sized by one 38 s outlier, summed into template groups | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 2 | fixed 35e65566 |
| [tests-support.4#2](tests-support.4.md) | TextAuditor refuses SET EXPRESSION partial generations, admits simple CASE; guardedTermsOf non-exhaustive | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 2 | fixed 47758804 |
| [theory-rest.5#1](theory-rest.5.md) | Discarded admitted() Result leaves dangling import digests, then a level-read ICE | ACCEPTED | S-MODEL | N-CHECKED-SCHEMA | small | 2 | fixed bddd0860 |
| [write-runtime.1#1](write-runtime.1.md) | Share draw misorders cross-family references among grouped slots | ADAPTED | S-WRITE | N-WRITE-RUNTIME | small | 2 | fixed b8043b8d |
| [cligen.1#1](cligen.1.md) | fieldSchema duplicates flatten walker and misses allOf int64 | ACCEPTED | S-MODEL | N-CLIGEN-EMIT | large | 2 | fixed 92a99849 |
| [sql.1#2](sql.1.md) | readsSet treats CTE, function, array and VALUES sources as sets | ACCEPTED | S-LOWER | N-SQL | large | 2 | fixed e52340bb |
| [tests-support.1-r2#1](tests-support.1-r2.md) | judgedStatementsIn flattens probe guards: guards unmeasured, guarded probes always measured | ADAPTED | S-TEST | N-TEST-SUPPORT | large | 2 | fixed 1ae9e2d0 |
| [tests-support.1-r3#1](tests-support.1-r3.md) | Probe-guard queries discarded and unmeasured; guarded probes measured unconditionally | ADAPTED | S-TEST | N-TEST-SUPPORT | large | 2 | fixed 1ae9e2d0 |
| [checker.1#3](checker.1.md) | importedKey delimiter joins can collide two different bind maps | ACCEPTED | S-LOWER | N-CHECKER | small | 3 | fixed 8a611af3 |
| [cli.4#1](cli.4.md) | checkDriftOf connects before checking it has targets | ACCEPTED | S-PLAN | N-MIGRATE | small | 3 | fixed e3c995eb |
| [cligen.1#2](cligen.1.md) | foreignFlags emits Option.isSome on an array part-header flag | ACCEPTED | S-MODEL | N-CLIGEN-EMIT | small | 3 | fixed 47ac1683 |
| [cligen.2#6](cligen.2.md) | matchesSuccess treats default as 2xx beside a 2XX range | ACCEPTED | S-MODEL | N-CLIGEN-EMIT | small | 3 | fixed 42ce73d7 |
| [cligen.2#8](cligen.2.md) | Config keys can collide: follow missing from fixed roster | ADAPTED | S-MODEL | N-CLIGEN-EMIT | small | 3 | fixed 0f1f28bf |
| [cligen.3#4](cligen.3.md) | Empty encoding object disables default nested rules | ADAPTED | S-MODEL | N-CLIGEN-NORM | small | 3 | fixed a37d2e6b |
| [cligen.4#4](cligen.4.md) | Discriminator mapping URIs resolved against entry document only | ADAPTED | S-MODEL | N-CLIGEN-NORM | small | 3 | fixed 7be785c3 |
| [deploy-diff.1#1](deploy-diff.1.md) | asideSubcommand non-exhaustive filter and fillSteps optional structure fallback | ADAPTED | S-PLAN | N-DIFF | small | 3 | fixed 6d962b4e |
| [deploy-rest.2#3](deploy-rest.2.md) | draftedStatements omits the placeholder columns' DROP DEFAULT | ADAPTED | S-PLAN | N-DIFF | small | 3 | fixed 823e7e2d |
| [laws.1#2](laws.1.md) | undischargedLaws counts LawColumn and ReverseIndex natives as discharging | ADAPTED | S-ISO | N-LAWS-MODEL | small | 3 | fixed 5dde96d2 |
| [laws.2-r2#3](laws.2-r2.md) | projected downgrades an unguarded law-column UNIQUE to a plain key | ADAPTED | S-ISO | N-LAWS-MODEL | small | 3 | fixed 6fffa117 |
| [laws.2-r2#5](laws.2-r2.md) | subsumes never drops a range unique, leaving redundant GiST probes | ACCEPTED | S-ISO | N-LAWS-MODEL | small | 3 | fixed 9dad24d2 |
| [lower-exist.4#3](lower-exist.4.md) | Non-derived chain items carry no columns; a later keyset step loses them | ADAPTED | S-LOWER | N-LOWER-EXIST | small | 3 | fixed 1802469d |
| [lower-exist.4#4](lower-exist.4.md) | KeySet kept in a parallel map beside StepRead instead of a variant | ADAPTED | S-LOWER | N-LOWER-EXIST | small | 3 | fixed 1802469d |
| [seals.1#2](seals.1.md) | Doc table admits update or delete outside a unit when its key is bound | ACCEPTED | S-ISO | N-DOCS | small | 3 | fixed 9a22d871 |
| [seals.1#4](seals.1.md) | unavailable list omits verifierUnavailable; preamble misstates the sources | ACCEPTED | S-MODEL | N-DOCS | small | 3 | fixed 9a22d871 |
| [seals.1#5](seals.1.md) | lawsOf order and kind table omit variant and sealed laws | ACCEPTED | S-MODEL | N-DOCS | small | 3 | fixed 9a22d871 |
| [served.1#1](served.1.md) | access.md privilege matrix treats insert role-wide, contradicting per-entry grants | ACCEPTED | S-PLAN | N-DOCS | small | 3 | fixed 9a22d871 |
| [sql.2#1](sql.2.md) | Transform never rewrites the domain of an arrays/columns check | ACCEPTED | S-LOWER | N-SQL | small | 3 | fixed b4b1f328 |
| [sql.2#5](sql.2.md) | Visit order rides object key order; insert rebuild reorders keys | ACCEPTED | S-LOWER | N-SQL | small | 3 | fixed e4299b88 |
| [tc-gate1-r3#2](tc-gate1-r3.md) | core-lint silent-rule check collapses scopes, mishandles extends, crashes on JSONC | ADAPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 3 | fixed b04a94b |
| [tc-gate1-r3#3](tc-gate1-r3.md) | Secondary tsconfig.*.json files escape the tsconfig gate entirely | ADAPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 3 | fixed ceee135 |
| [tc-gate1.2#1](tc-gate1.2.md) | Lossy diagnostic-name matching passes misspelled Effect diagnostics; impossible suggestion | ACCEPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 3 | fixed ceee135 |
| [tc-gate1.3#1](tc-gate1.3.md) | Silent-rule detection collapses scopes, ignores extends precedence, treats allow as on | ADAPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 3 | fixed b04a94b |
| [tc-gate1.3#2](tc-gate1.3.md) | core-lint crashes on .oxlintrc.jsonc; Node subprocess spent on JSON configs | ADAPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 3 | fixed b04a94b |
| [tc-gate1.3#4](tc-gate1.3.md) | Worker-flag check bypassed by kebab-case flags, delimiters, and CRLF | ACCEPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 3 | fixed d325748 |
| [tc-gate2.2#1](tc-gate2.2.md) | Shared seen set poisons sibling union arms; specOf has no cycle guard | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 3 | fixed c457e776 |
| [tc-gate2.2#3](tc-gate2.2.md) | Constant and import resolution fractured across partial helpers | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 3 | fixed c457e776 |
| [tc-gate2.2#4](tc-gate2.2.md) | caseModuleOf ignores options.cases; '.' and '..' specifiers unresolved | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 3 | fixed c457e776 |
| [tc-gate2.2#5](tc-gate2.2.md) | originOf misses method calls and spreads; non-literal weights; dead guards | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 3 | fixed c457e776 |
| [tc-gate2.3#3](tc-gate2.3.md) | Caller check of callback-invoking functions misses aliases, namespaces and non-null | ADAPTED | TOOLCHAIN | N-TC-OXLINT | small | 3 | fixed 73bb6a2 |
| [tc-gate2.3#8](tc-gate2.3.md) | Module verification checks local names, not exports; marked let reassignable | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 3 | fixed 73bb6a2 |
| [tc-gate2.3#9](tc-gate2.3.md) | returnsFunctions approves block bodies that fall off the end | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 3 | fixed 73bb6a2 |
| [tc-gate2.3#10](tc-gate2.3.md) | Synthetic default catalog shadows catalogs.default; scoped catalog overrides never resolve | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 3 | fixed 90e89c9b |
| [tc-gate2.4#1](tc-gate2.4.md) | Quarantine include list read by a substring scanner instead of a parser | ADAPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 3 | fixed d325748 |
| [tc-gate2.4#2](tc-gate2.4.md) | allowedOf and a root quarantine bypass the 'list only falls' ratchet | ADAPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 3 | fixed d325748 |
| [tc-gate2.4#3](tc-gate2.4.md) | Split Snapshot files and partial textOf force silent fallbacks | ADAPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 3 | fixed d325748 |
| [tc-gate2.4#4](tc-gate2.4.md) | One-way shape-exemption check contradicts the exact-equality contract | ADAPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 3 | fixed d325748 |
| [tc-mut.1#1](tc-mut.1.md) | Oracle set hash and formatter decoupled from the equality they key | ACCEPTED | TOOLCHAIN | N-TC-TESTING | small | 3 | fixed 6650d787 |
| [tc-mut.1#3](tc-mut.1.md) | agree accepts a single side, a check that cannot fail | ACCEPTED | TOOLCHAIN | N-TC-TESTING | small | 3 | fixed 6650d787 |
| [tc-mut.1#5](tc-mut.1.md) | Mutant dedup keys on operator, emitting identical mutants twice | ACCEPTED | TOOLCHAIN | N-TC-TESTING | small | 3 | fixed 09aea971 |
| [tc-runner1.2#2](tc-runner1.2.md) | Stall window replaced only when whole, discarding mid-window progress | ACCEPTED | TOOLCHAIN | N-TC-TESTING | small | 3 | fixed f7f2a021 |
| [tc-runner1.2#3](tc-runner1.2.md) | Stall budget subtracts runtime threads' user+kernel time from user-only CPU | ACCEPTED | TOOLCHAIN | N-TC-TESTING | small | 3 | fixed f7f2a021 |
| [tc-runner2.1#3](tc-runner2.1.md) | once() takes its resource in the first caller's ambient scope | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 3 | fixed 6b04c8d1 |
| [tc-runner2.3#1](tc-runner2.3.md) | Lost batch isolates only its first case, leaving the crash unnamed | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 3 | fixed 92775a21 |
| [tests-oracle.2#2](tests-oracle.2.md) | Effect.scoped releases the oracle schema name before the case uses it | ACCEPTED | S-TEST | N-ORACLE-RUNNER | small | 3 | fixed 19d4970e |
| [tests-oracle.2#3](tests-oracle.2.md) | Second reading runs even after the first comparison disagreed | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 3 | fixed 19d4970e |
| [tests-oracle.2#8](tests-oracle.2.md) | referenceStatements catches unknown and retries on any ReferenceUnsupported | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 3 | fixed 19d4970e |
| [tests-oracle.3#1](tests-oracle.3.md) | killSearched smuggles verdicts through a mutable Ref, mismatching the shrunk case | ACCEPTED | TOOLCHAIN | N-ORACLE-RUNNER | small | 3 | fixed with d7fe5107, in grizzle rather than the toolchain |
| [tests-oracle.3#2](tests-oracle.3.md) | underPerturbation catchCause rewraps defects and erases error tags | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 3 | fixed d7fe5107 |
| [tests-oracle.4#5](tests-oracle.4.md) | layoutOf last-wins vs columnIndex first-wins; projectAll skips checks when empty | ADAPTED | S-TEST | N-ORACLE-REF | small | 3 | fixed 278f88e9 |
| [tests-oracle.4#6](tests-oracle.4.md) | splitRows never checks heading names and hardcodes argument strings | ADAPTED | S-TEST | N-ORACLE-REF | small | 3 | fixed 02f8ee3e |
| [tests-support.1-r2#7](tests-support.1-r2.md) | measuredWork ignores CTE Scan re-reads; scannedTableOf suffix heuristic; duplicate row metric | ADAPTED | S-TEST | N-TEST-SUPPORT | small | 3 | fixed 1b5d730b |
| [tests-support.1-r3#8](tests-support.1-r3.md) | Judge work metric blind to CTE Scan loops; scannedTableOf suffix heuristic | ADAPTED | S-TEST | N-TEST-SUPPORT | small | 3 | fixed 1b5d730b |
| [theory-rest.1#2](theory-rest.1.md) | Installation-held stored relations counted as mutable upkeep holders; partial region members | ADAPTED | S-ISO | N-THEORY | small | 3 | fixed d8ee05e7 |
| [theory-rest.4#6](theory-rest.4.md) | ClosedTable rebuilt per write compile; nested LawField scans | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 3 | fixed 298c320b |
| [theory-rest.5#3](theory-rest.5.md) | Constructor closures retain reality build locals; per-world dummy fields | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 3 | fixed ef145f5b |
| [theory-rest.6#2](theory-rest.6.md) | queryFieldType prototype lookup and duplicated domain-collision logic | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 3 | fixed 298c320b |
| [write-plan.4#1](write-plan.4.md) | Single-statement name counters floored at ownStatement, not the running start | ADAPTED | S-WRITE | N-WRITE-PLAN | small | 3 | fixed d03d5e66 |
| [write-plan.4#2](write-plan.4.md) | builtEnd re-implements singleStatement's write-part naming | ACCEPTED | S-WRITE | N-WRITE-PLAN | small | 3 | fixed d03d5e66 |
| [write-runtime.1#2](write-runtime.1.md) | witnessEvaluation omits key generation expressions | ADAPTED | S-WRITE | N-WRITE-RUNTIME | small | 3 | wrong |
| [write-runtime.4#4](write-runtime.4.md) | writeRows rescans every row per part on the write hot path | ACCEPTED | S-WRITE | N-WRITE-RUNTIME | small | 3 | fixed ce4a2f5c |
| [checker.1#4](checker.1.md) | QueryRead duplicates RootRole and splits the closed-import cache by read | ACCEPTED | S-LOWER | N-CHECKER | large | 3 | fixed 6ded7d6b |
| [cligen.3#1](cligen.3.md) | Finding bag; buildRule keeps going after headersOf refuses | ACCEPTED | S-MODEL | N-CLIGEN-NORM | large | 3 | fixed a37d2e6b |
| [cligen.3#2](cligen.3.md) | $ref siblings ignored by flatten and requirementOf | ADAPTED | S-MODEL | N-CLIGEN-NORM | large | 3 | fixed a2301e34 |
| [deploy-rest.1#2](deploy-rest.1.md) | operations.md contradicts itself on GRANT TEMPORARY ON DATABASE and DBNAME | ADAPTED | S-PLAN | N-SNAPSHOT | large | 3 | fixed 6c55b766 |
| [tc-runner1.1#1](tc-runner1.1.md) | Proc stat parsed repeatedly; startedMillis 0 sentinel keeps raced helpers live | ACCEPTED | TOOLCHAIN | N-TC-TESTING | large | 3 | fixed f7f2a021 |
| [tc-runner2.2-r3#2](tc-runner2.2-r3.md) | One weigher computes every kill edit on run and verified, rehashing per runner | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | large | 3 | fixed 765df733 |
| [tests-oracle.1#5](tests-oracle.1.md) | LoweringInput hands facts and parameter values to lowerings under test | ADAPTED | S-TEST | N-ORACLE-RUNNER | large | 3 | fixed be6dfb85 |
| [tests-support.1-r2#4](tests-support.1-r2.md) | judgeRun re-walks log per parameter per statement; advice leak; if-filter | ADAPTED | S-TEST | N-TEST-SUPPORT | large | 3 | fixed 1ae9e2d0 |
| [tests-support.1-r3#3](tests-support.1-r3.md) | Per-parameter re-walk and re-netting overflows subxid cache; block arguments drift | ADAPTED | S-TEST | N-TEST-SUPPORT | large | 3 | fixed 1ae9e2d0 |
| [borrows.4#4](borrows.4.md) | Synthetic read located by indexOf with a defect fallback | ADAPTED | S-ISO | N-BORROWS | small | 4 | fixed ec2c37ad |
| [borrows.4#5](borrows.4.md) | Duplicate stored bindings and illegal (op, makes) pairs in writtenRow | ADAPTED | S-ISO | N-BORROWS | small | 4 | fixed ec2c37ad |
| [checker.1#1](checker.1.md) | ClosedImport SourceLoc leakage, shared mutable maps, ParamUse dedup, NodeFacts duplication | ADAPTED | S-LOWER | N-CHECKER | small | 4 | fixed 78bb5834 |
| [checker.1#5](checker.1.md) | producedColumn one-shot prefix diverges from aggregateColumns fresh-name loop | ADAPTED | S-LOWER | N-CHECKER | small | 4 | fixed b64a72ba |
| [checker.1#7](checker.1.md) | deltaKeysOf is a module-global WeakMap cache of a derived fact | ACCEPTED | S-MODEL | N-CHECKER | small | 4 | fixed b3f0d86c |
| [checker.1#8](checker.1.md) | Duplicate LiteralTyping/Typing, groupColumnType/agreedType helpers, vestigial Binding wrapper | ACCEPTED | S-LOWER | N-CHECKER | small | 4 | fixed 8c003f0b |
| [cli.2#1](cli.2.md) | commitSchemaDraft if-cascade falls through to drafted | ACCEPTED | S-MODEL | N-CLI-GENERATE | small | 4 | fixed f63e5008 |
| [cli.2#2](cli.2.md) | abandonedSchemas rescanned once per first-draft schema | ACCEPTED | S-MODEL | N-CLI-GENERATE | small | 4 | fixed 7c48f96b |
| [cli.4#2](cli.4.md) | lockTableHolds runs in the caller after surveyAll | ACCEPTED | S-PLAN | N-MIGRATE | small | 4 | fixed e3c995eb |
| [cli.4#3](cli.4.md) | Planned duplicates Checked fields; checkDrift takes five positional args | ADAPTED | S-PLAN | N-MIGRATE | small | 4 | fixed e3c995eb |
| [cligen.1#6](cligen.1.md) | FormPart Leaf/Nested union instead of optional key | ADAPTED | S-MODEL | N-CLIGEN-EMIT | small | 4 | fixed 23c78334 |
| [cligen.1#7](cligen.1.md) | Split CliEmitError into package reasons and operation refusals | ACCEPTED | S-MODEL | N-CLIGEN-EMIT | small | 4 | fixed 3e504f03 |
| [cligen.1#8](cligen.1.md) | SafeIdentifier names re-validated; reservedSegments duplicated | ACCEPTED | S-MODEL | N-CLIGEN-EMIT | small | 4 | fixed fcec8d45 |
| [cligen.2#2](cligen.2.md) | Group tree built by fixed-point loop over flat parent strings | ADAPTED | S-MODEL | N-CLIGEN-EMIT | small | 4 | fixed fcec8d45 |
| [cligen.2#4](cligen.2.md) | Mixed error channel and duplicate per-alias refusals | ADAPTED | S-MODEL | N-CLIGEN-EMIT | small | 4 | fixed 3e504f03 |
| [cligen.2#7](cligen.2.md) | commandsModule re-validated; refusedDefaultCode is a string literal | ACCEPTED | S-MODEL | N-CLIGEN-EMIT | small | 4 | fixed fcec8d45 |
| [cligen.3#3](cligen.3.md) | writerOwnedCode filter drops ENC-39 Content-Disposition notice | ACCEPTED | S-MODEL | N-CLIGEN-NORM | small | 4 | fixed 28878faf |
| [cligen.3#5](cligen.3.md) | memberSchema linear scans and flat index slicing | ACCEPTED | S-MODEL | N-CLIGEN-NORM | small | 4 | fixed 7fdb52a3 |
| [cligen.3#6](cligen.3.md) | TransferResult three optionals instead of a Transfer union | ACCEPTED | S-MODEL | N-CLIGEN-NORM | small | 4 | fixed a37d2e6b |
| [cligen.4#1](cligen.4.md) | formParts fails fast while partStyles collects every outcome | ADAPTED | S-MODEL | N-CLIGEN-NORM | small | 4 | fixed 7fdb52a3 |
| [cligen.4#2](cligen.4.md) | PartInputs flat array sliced by offsets | ADAPTED | S-MODEL | N-CLIGEN-NORM | small | 4 | fixed 7fdb52a3 |
| [cligen.4#3](cligen.4.md) | normalizeAlternative runs partsOf before the dynamic-keyword stop | ACCEPTED | S-MODEL | N-CLIGEN-NORM | small | 4 | fixed 951de0bc |
| [cligen.4#5](cligen.4.md) | Finding flat optional bag instead of discriminated union | ADAPTED | S-MODEL | N-CLIGEN-NORM | small | 4 | fixed a37d2e6b |
| [cligen.4#6](cligen.4.md) | isObjectBody flattens twice; multipartParts reparses base with booleans | ACCEPTED | S-MODEL | N-CLIGEN-NORM | small | 4 | fixed 7fdb52a3 |
| [deploy-diff.1#3](deploy-diff.1.md) | ColumnFate boilerplate wrappers and reexpressed side set beside the fates | ADAPTED | S-PLAN | N-DIFF | small | 4 | fixed 38c149ee |
| [deploy-diff.1#4](deploy-diff.1.md) | constant and functionOwner tie in dropOrder; Dropped doc contradicts ranks | ADAPTED | S-PLAN | N-DIFF | small | 4 | fixed fc908f51 |
| [deploy-diff.1#5](deploy-diff.1.md) | Fate unbound.by is an unbranded string back-reference | ADAPTED | S-PLAN | N-DIFF | small | 4 | fixed 4ace8594 |
| [deploy-diff.1#7](deploy-diff.1.md) | readsAdded re-walks generation ASTs for every pair in dependencyOrder | ACCEPTED | S-PLAN | N-DIFF | small | 4 | fixed 882b99b3 |
| [deploy-rest.2#2](deploy-rest.2.md) | Duplicated slot-to-file mapping leaves contiguity and comment invariants unchecked | ADAPTED | S-PLAN | N-DIFF | small | 4 | fixed d8d04e46 |
| [deploy-rest.2#4](deploy-rest.2.md) | Rename type permits cross-kind renames | ACCEPTED | S-PLAN | N-DIFF | small | 4 | fixed 2edfd306 |
| [deploy-rest.2#5](deploy-rest.2.md) | alterationPass non-exhaustive fallback; four unreachable alter-table passes | ADAPTED | S-PLAN | N-DIFF | small | 4 | fixed 823e7e2d |
| [deploy-rest.2#7](deploy-rest.2.md) | Swap decomposes ObjectName into bare strings | ADAPTED | S-PLAN | N-DIFF | small | 4 | fixed 45030692 |
| [deploy-rest.2#8](deploy-rest.2.md) | Loss is a vestigial single-variant union inside LossDecision | ACCEPTED | S-PLAN | N-DIFF | small | 4 | fixed 823e7e2d |
| [deploy-rest.2-r2#2](deploy-rest.2-r2.md) | Reviewer-only derived reports ship in snapshot.json and ServedSnapshot | ADAPTED | S-PLAN | N-SNAPSHOT | small | 4 | fixed f7467cd2 |
| [deploy-rest.2-r2#3](deploy-rest.2-r2.md) | ServedSnapshot splits the level stack into three parallel arrays | ACCEPTED | S-PLAN | N-SNAPSHOT | small | 4 | fixed 58ca3a77 |
| [deploy-rest.2-r2#4](deploy-rest.2-r2.md) | mutable on closed/derived arms and level with two meanings | ACCEPTED | S-PLAN | N-SNAPSHOT | small | 4 | fixed ef01f7ef |
| [deploy-rest.2-r2#5](deploy-rest.2-r2.md) | IndexKeyColumn direction none per column instead of index orderability | ADAPTED | S-PLAN | N-SNAPSHOT | small | 4 | fixed 1377738e |
| [deploy-rest.2-r2#6](deploy-rest.2-r2.md) | Installed schema/role identifiers unbranded; SnapshotLogin a one-field wrapper | ACCEPTED | S-PLAN | N-SNAPSHOT | small | 4 | fixed f1354045 |
| [deploy-rest.2-r3#3](deploy-rest.2-r3.md) | ServedSnapshot splits levels into three uncoordinated arrays | ACCEPTED | S-PLAN | N-SNAPSHOT | small | 4 | fixed 58ca3a77 |
| [deploy-rest.2-r3#4](deploy-rest.2-r3.md) | mutable leaks onto closed/derived arms; level index has two meanings | ADAPTED | S-PLAN | N-SNAPSHOT | small | 4 | fixed ef01f7ef |
| [deploy-rest.2-r3#5](deploy-rest.2-r3.md) | Human-only audit reports ship in the runtime snapshot.json | ADAPTED | S-PLAN | N-SNAPSHOT | small | 4 | fixed f7467cd2 |
| [deploy-rest.2-r3#6](deploy-rest.2-r3.md) | direction none sentinel admits mixed ordered/unordered index columns | ADAPTED | S-PLAN | N-SNAPSHOT | small | 4 | fixed 1377738e |
| [deploy-rest.2-r3#9](deploy-rest.2-r3.md) | Installed identifiers and SHA-256 digests are unbranded strings | ADAPTED | S-PLAN | N-SNAPSHOT | small | 4 | fixed f1354045 |
| [deploy-rest.3#1](deploy-rest.3.md) | fileNameDomainObject ident uses schema instead of installedTypes(schema) | ADAPTED | S-PLAN | N-LEDGER | small | 4 | fixed bedad985 |
| [deploy-rest.3#2](deploy-rest.3.md) | ledgerState misclassifies damaged ledgers; complete and partial share one type | ADAPTED | S-PLAN | N-LEDGER | small | 4 | fixed 9532bee5 |
| [deploy-rest.3#4](deploy-rest.3.md) | Positional value tuples and three column-kind representations in bookkeeping tables | ACCEPTED | S-PLAN | N-LEDGER | small | 4 | fixed 9532bee5 |
| [deploy-rest.3#6](deploy-rest.3.md) | runnerStatements duplicates ledgerStatements; fence names two lock modes | ACCEPTED | S-PLAN | N-LEDGER | small | 4 | fixed bedad985 |
| [deploy-rest.3#7](deploy-rest.3.md) | Comment-only $n parameter contracts; digests and names unbranded | ADAPTED | S-PLAN | N-LEDGER | small | 4 | fixed 2e773fb0 |
| [deploy-rest.4#1](deploy-rest.4.md) | indistinct checks subsumption, not unifiability; Site uses boolean and prose | ADAPTED | S-PLAN | N-LEDGER | small | 4 | fixed 72239ad9 |
| [deploy-rest.4#2](deploy-rest.4.md) | provedRecord discards its proof; decisionRecord mints it; infallible readDecodedMeta | ACCEPTED | S-PLAN | N-LEDGER | small | 4 | fixed c26d8171 |
| [deploy-rest.4#3](deploy-rest.4.md) | RecordedStanding admits illegal states; empty-advice sentinel; repeated parsing | ADAPTED | S-PLAN | N-LEDGER | small | 4 | fixed a8e1e9bb |
| [deploy-rest.4#4](deploy-rest.4.md) | folderParts bypasses maxMigrationNameLength; timestamps unvalidated and unbranded | ADAPTED | S-PLAN | N-LEDGER | small | 4 | fixed b465902e |
| [deploy-rest.4#5](deploy-rest.4.md) | lossDecisions tokenizes every file before checking for loss steps | ACCEPTED | S-PLAN | N-LEDGER | small | 4 | fixed 72239ad9 |
| [deploy-rest.4#6](deploy-rest.4.md) | fileOrdinal accepts unsafe or Infinity ordinals; quadratic duplicate scan | ADAPTED | S-PLAN | N-LEDGER | small | 4 | fixed b465902e |
| [fields.1#3](fields.1.md) | variant: mutable self box, per-call arm lookup, defined() on caller handle | ADAPTED | S-MODEL | N-FIELDS | small | 4 | fixed 12fc53be |
| [fields.1#5](fields.1.md) | bit and variant ignore extra arguments; closedIdOf refusal misattributed | ACCEPTED | S-MODEL | N-FIELDS | small | 4 | fixed 12fc53be |
| [laws.1#4](laws.1.md) | partsKey keys generated CHECKs by law and FK deferrability by identity | ADAPTED | S-ISO | N-LAWS-MODEL | small | 4 | fixed 88d92d78 |
| [laws.2-r2#1](laws.2-r2.md) | rangeObject packs and unpacks the range; its defect check is dead | ADAPTED | S-ISO | N-LAWS-MODEL | small | 4 | fixed 6fffa117 |
| [laws.2-r2#4](laws.2-r2.md) | Range unique admits empty equality with guards; late refusal; duplicate type | ACCEPTED | S-ISO | N-LAWS-MODEL | small | 4 | fixed 6fffa117 |
| [laws.3#2](laws.3.md) | Range key natives loosely typed; gist reverse index representable without range | ACCEPTED | S-ISO | N-LAWS-REPR | small | 4 | fixed eda37a90 |
| [laws.3#3](laws.3.md) | textDigestsOf recomputed on every digestsOf call, first match only | ADAPTED | S-MODEL | N-LAWS-REPR | small | 4 | fixed c4297e85 |
| [laws.3#8](laws.3.md) | FieldWriting lacks resolved reads; keyHeads relies on defined() | ACCEPTED | S-MODEL | N-LAWS-REPR | small | 4 | fixed c86f24c8 |
| [laws.3#9](laws.3.md) | columnKeyOf is an exported minter; KeyColumnSet columns widen to string | ACCEPTED | S-ISO | N-LAWS-REPR | small | 4 | fixed 030d9a14 |
| [laws.3#10](laws.3.md) | LawColumnValue empty-guard sentinel; DomainCheck term order unenforced by type | ACCEPTED | S-ISO | N-LAWS-REPR | small | 4 | fixed 99dde8b1 |
| [laws.3#11](laws.3.md) | Doc contradictions: LawField.position, Domain native name, plainFields on empty | ACCEPTED | S-ISO | N-LAWS-REPR | small | 4 | fixed 06fc0d06 |
| [lower-exist.4#5](lower-exist.4.md) | Renames keyed by joined table.column strings and rebuilt via a dummy SELECT | ADAPTED | S-LOWER | N-LOWER-EXIST | small | 4 | fixed 1802469d |
| [lower-exist.4#6](lower-exist.4.md) | Terms and memberships rescanned per step; stepOf computed twice | ACCEPTED | S-LOWER | N-LOWER-EXIST | small | 4 | fixed bb935056 |
| [lower-exist.4#7](lower-exist.4.md) | chainSelect re-validates read targets with defined() per step | ADAPTED | S-LOWER | N-LOWER-EXIST | small | 4 | fixed 40e99859 |
| [schema.2-r3#2](schema.2-r3.md) | Fragments listed twice are not deduplicated; listedStatements rescans the raw list | ACCEPTED | S-MODEL | N-SCHEMA | small | 4 | fixed 933bb5e3 |
| [schema.2-r3#3](schema.2-r3.md) | Derived level check skipped after a same-content duplicate; misattached doc | ADAPTED | S-MODEL | N-SCHEMA | small | 4 | fixed 933bb5e3 |
| [schema.2-r3#5](schema.2-r3.md) | extend re-parses base relation values and statement relations already admitted | ACCEPTED | S-MODEL | N-SCHEMA | small | 4 | fixed dcb6d168 |
| [schema.2-r3#6](schema.2-r3.md) | Three copy-pasted admission pipelines without a parsed list-item union | ACCEPTED | S-MODEL | N-SCHEMA | small | 4 | fixed dcb6d168 |
| [schema.2-r3#7](schema.2-r3.md) | levelFunctions doc and set contradict declaresFunction; unused boolean return | ACCEPTED | S-MODEL | N-SCHEMA | small | 4 | fixed 933bb5e3 |
| [schema.2-r3#8](schema.2-r3.md) | Built Schema values leave their bases arrays unfrozen | ACCEPTED | S-MODEL | N-SCHEMA | small | 4 | fixed 933bb5e3 |
| [seals.1#3](seals.1.md) | Series lock not explained in the write and read sections | ADAPTED | S-ISO | N-DOCS | small | 4 | fixed 9a22d871 |
| [seals.2-r2#1](seals.2-r2.md) | derivedKeys keeps superkeys and keys a map by JSON text | ADAPTED | S-ISO | N-BORROWS | small | 4 | fixed f0505aa9 |
| [seals.2-r2#2](seals.2-r2.md) | isolationInput role sources and input types loosely typed | ADAPTED | S-ISO | N-BORROWS | small | 4 | fixed 308f0e4d |
| [served.1#2](served.1.md) | access.md omits insert from writable lists and writeUnwritable rules | ACCEPTED | S-MODEL | N-DOCS | small | 4 | fixed 9a22d871 |
| [served.1#3](served.1.md) | access.md claims a scoped role holds every table whole | ADAPTED | S-MODEL | N-DOCS | small | 4 | fixed 9a22d871 |
| [sql.1#1](sql.1.md) | Structural keys built by JSON.stringify reflection and duck-typed alias check | ADAPTED | S-LOWER | N-SQL | small | 4 | fixed 5246fc3f |
| [sql.1#3](sql.1.md) | amongCondition re-validates the Among rows shape with defects | ADAPTED | S-LOWER | N-SQL | small | 4 | fixed a3b01562 |
| [sql.2#2](sql.2.md) | onConflict ignores a constraint-named conflict target | ADAPTED | S-LOWER | N-SQL | small | 4 | fixed b4b1f328 |
| [sql.2#6](sql.2.md) | constraint computes constraintName twice; replaceConstant has an unreachable check | ACCEPTED | S-LOWER | N-SQL | small | 4 | fixed b4b1f328 |
| [sql.2#7](sql.2.md) | Non-exhaustive if chains in placeholderHooks, mergeWhen and probeBy | ACCEPTED | S-LOWER | N-SQL | small | 4 | fixed 470f4999 |
| [sql.2#8](sql.2.md) | Transform allocates closures and rescans per node | ADAPTED | S-LOWER | N-SQL | small | 4 | fixed 39c830bb |
| [sql.2#9](sql.2.md) | statement relists every DDL kind only to forward it to ddl | ACCEPTED | S-LOWER | N-SQL | small | 4 | fixed ffd6efdc |
| [tc-gate1.3#3](tc-gate1.3.md) | test-system scans the quarantine as commands, silently skips malformed manifests | ADAPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 4 | fixed d325748 |
| [tc-gate1.3#5](tc-gate1.3.md) | PLUGIN_MODULE resolution failure swallowed; package-name jsPlugins falsely refused | ACCEPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 4 | fixed b04a94b |
| [tc-gate1.3#6](tc-gate1.3.md) | Private WORKSPACE_RULES forces bare rule-id strings; path invariants untyped | ADAPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 4 | fixed bd9e715 |
| [tc-gate1.3#7](tc-gate1.3.md) | isVitestBlock heuristics miss real test blocks and false-positive elsewhere | ACCEPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 4 | fixed d325748 |
| [tc-gate2.2#2](tc-gate2.2.md) | heldBy ignores declarator.id, so destructured consts resolve to whole initializer | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 4 | fixed c457e776 |
| [tc-gate2.2#6](tc-gate2.2.md) | lengthOriginOf and isDegenerate ignore const bindings, compare raw source text | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 4 | fixed c457e776 |
| [tc-gate2.2#7](tc-gate2.2.md) | Untagged Holds union and no import bailout make every call pay | ADAPTED | TOOLCHAIN | N-TC-OXLINT | small | 4 | fixed c457e776 |
| [tc-gate2.2#8](tc-gate2.2.md) | Multi-arm unions of constants collapse to head, report false 'one value' | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 4 | fixed c457e776 |
| [tc-gate2.3#11](tc-gate2.3.md) | Vendored workspace's excluded versions judged against entries other workspaces share | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 4 | fixed 90e89c9b |
| [tc-gate2.3#12](tc-gate2.3.md) | Split proven-function representation; named FunctionExpression self-recursion falsely rejected | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 4 | fixed 73bb6a2 |
| [tc-gate2.3#13](tc-gate2.3.md) | Exclusions unparsed, dead lookup fallbacks, version findings point at first catalog | ACCEPTED | TOOLCHAIN | N-TC-OXLINT | small | 4 | fixed 90e89c9b |
| [tc-gate2.4#5](tc-gate2.4.md) | toolchain-turbo takes the compile cache from cwd, not the repository root | ACCEPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 4 | fixed efabb68 |
| [tc-gate2.4#6](tc-gate2.4.md) | Forwarded --concurrency and TURBO_CONCURRENCY give run width two channels | ADAPTED | TOOLCHAIN | N-TC-WORKSPACE | small | 4 | fixed efabb68 |
| [tc-mut.1#4](tc-mut.1.md) | FuzzTime validated then re-parsed by budgetOf with a catch-all fallback | ACCEPTED | TOOLCHAIN | N-TC-TESTING | small | 4 | fixed 2e1ab0ec |
| [tc-prop.1#2](tc-prop.1.md) | Exhaustion specs admit sampled-only budget and window fields | ADAPTED | TOOLCHAIN | N-TC-TESTING | small | 4 | fixed 24c8dc0a |
| [tc-runner1.2#5](tc-runner1.2.md) | overrunText 'waited' claims every wait answered while one is still open | ACCEPTED | TOOLCHAIN | N-TC-TESTING | small | 4 | fixed f7f2a021 |
| [tc-runner2.2#2](tc-runner2.2.md) | collectorOf catchCause, and collectedBy's template list used only as non-empty | ADAPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed f0727fdd |
| [tc-runner2.2#3](tc-runner2.2.md) | tokenPropertyOf forks a worker pool before checking the property exists | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed 2fd0f639 |
| [tc-runner2.2#4](tc-runner2.2.md) | SeedText accepts seeds beyond 32 bits | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed 59042a9c |
| [tc-runner2.2#6](tc-runner2.2.md) | runPackage string-keyed pools, impossible PoolFailed, repeated conductOf, sequential forks | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed 286d47e5 |
| [tc-runner2.2#7](tc-runner2.2.md) | Per-property pool.usage snapshot makes runPackage quadratic | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed 14be2447 |
| [tc-runner2.2#9](tc-runner2.2.md) | searchedPassed tests !== 'failed' instead of matching Verdict exhaustively | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed fcd079d3 |
| [tc-runner2.2#10](tc-runner2.2.md) | RunOutcome parallel per-worker arrays and derived PropertyRun.label | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed c7aafaaf |
| [tc-runner2.2-r3#3](tc-runner2.2-r3.md) | recorded records a passing run whose trace changed mid-run as a failure | ADAPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed 760a56b9 |
| [tc-runner2.2-r3#4](tc-runner2.2-r3.md) | killEdit matches kills by reference; withKills copies twelve Property fields | ADAPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed 83a39fd8 |
| [tc-runner2.2-r3#5](tc-runner2.2-r3.md) | Conduct notes kept as three directories admit multi-note states and triple I/O | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed ef2ae4f0 |
| [tc-runner2.2-r3#6](tc-runner2.2-r3.md) | runBegan dies on cache errors, falls back to epoch 0, leaks its mark | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed ab6e6c08 |
| [tc-runner2.2-r3#7](tc-runner2.2-r3.md) | RunKeying partial callbacks; verdictsAt silently drops weighing failures | ADAPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed 477211e0 |
| [tc-runner2.2-r3#8](tc-runner2.2-r3.md) | Silent drops on runner roots and closures; duplicated repository prefix parsing | ADAPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed 20e3a97c |
| [tc-runner2.2-r3#9](tc-runner2.2-r3.md) | Trimmed -z git output, sentinel runner and seed keys, untouched properties read | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed 0a5fde1b |
| [tc-runner2.3#2](tc-runner2.3.md) | Shrink windows stop on candidates that judgedOf counts as holding | ADAPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed 8a7989f0 |
| [tc-runner2.3#3](tc-runner2.3.md) | isolated runs cases serially, passes over unopened and misuse, keeps unused tapes | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | small | 4 | fixed b6b2a89d |
| [tests-oracle.1#3](tests-oracle.1.md) | factSet's ?? [] fallback contradicts factsOf's refusal | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 19d4970e |
| [tests-oracle.1#4](tests-oracle.1.md) | Untagged RunnerSide union told apart by a 'reference' in side predicate | ACCEPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed fc144986 |
| [tests-oracle.1#6](tests-oracle.1.md) | Flat OracleFailure forces a dummy side on setup stages | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 19d4970e |
| [tests-oracle.1#7](tests-oracle.1.md) | Placement choice split across Placement and RunOptions with an unparsed name | ACCEPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 19d4970e |
| [tests-oracle.1#8](tests-oracle.1.md) | Staged widens stage tags to string, defeating exhaustive mapping | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 19d4970e |
| [tests-oracle.1#9](tests-oracle.1.md) | SentProgram duplicates PartedStatement and drops the audit proof | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 20f12a63 |
| [tests-oracle.1#10](tests-oracle.1.md) | CaseName home-rolls Option and LabelledCase mixes metadata into cases | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 19d4970e |
| [tests-oracle.2#4](tests-oracle.2.md) | secondPlan keeps the multiplier after the scaled reference gave up | ACCEPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 19d4970e |
| [tests-oracle.2#5](tests-oracle.2.md) | Rollback failure on the reused owner session is silently ignored | ACCEPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 19d4970e |
| [tests-oracle.2#7](tests-oracle.2.md) | Right side torn into undefined locals and ?? [] fallbacks | ACCEPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 19d4970e |
| [tests-oracle.2#9](tests-oracle.2.md) | pattern TypedLiteral arm forces a runtime throw in inputText | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed with f9efa5a2 |
| [tests-oracle.2#10](tests-oracle.2.md) | OracleFailure misuses side for setup; fused parts checked after execution | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 20f12a63 |
| [tests-oracle.2#11](tests-oracle.2.md) | slotValue collapses its failure modes into undefined | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 20f12a63 |
| [tests-oracle.2#13](tests-oracle.2.md) | runOracle doc describes per-statement runs, not one multiplexed statement | ACCEPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 19d4970e |
| [tests-oracle.3#3](tests-oracle.3.md) | Duplicated oracle property builders with inconsistent Scope handling | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed d7fe5107 |
| [tests-oracle.3#4](tests-oracle.3.md) | ComparisonFailed eager report, unexported, duplicated by KillVerdict | ACCEPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed d7fe5107 |
| [tests-oracle.3#5](tests-oracle.3.md) | conditionedSpace duck-types spaces with in checks | ADAPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed d7fe5107 |
| [tests-oracle.3#6](tests-oracle.3.md) | Wildcard verdict.kind !== failed guard in killSearched | ACCEPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed d7fe5107 |
| [tests-oracle.3#7](tests-oracle.3.md) | printOutcome omits the left side's SQL | ACCEPTED | S-TEST | N-ORACLE-RUNNER | small | 4 | fixed 19d4970e |
| [tests-oracle.4#7](tests-oracle.4.md) | Row width re-checked per row; width fields threaded through plans | ADAPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed 278f88e9 |
| [tests-oracle.4#8](tests-oracle.4.md) | RangeOpCode split across a non-exhaustive Set and a string constant | ACCEPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed 02f8ee3e |
| [tests-oracle.4#9](tests-oracle.4.md) | doubleOf diverges from numeric_float8 on overflow and underflow | ADAPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed 02f8ee3e |
| [tests-oracle.4#10](tests-oracle.4.md) | srcsetOf uses a nullable descriptorEnd sentinel and a rewind hack | ACCEPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed 02f8ee3e |
| [tests-oracle.5#2](tests-oracle.5.md) | readingOrder's bySource clobbers occurrences sharing one source | ADAPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed 3f3d4894 |
| [tests-oracle.5#3](tests-oracle.5.md) | Occurrence and existence plans fall back on invalid IR; keys not short-circuited | ADAPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed d724f567 |
| [tests-oracle.5#4](tests-oracle.5.md) | reachOf double-enqueues shared inputs; isClosed walks the subtree twice | ADAPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed d724f567 |
| [tests-oracle.5#5](tests-oracle.5.md) | sortRows doc is wrong and column types are re-read per comparison | ADAPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed 278f88e9 |
| [tests-oracle.7#2](tests-oracle.7.md) | regionPlans ignores correlated variables; matchByDefinition duplicates the driver | ADAPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed d724f567 |
| [tests-oracle.7#3](tests-oracle.7.md) | window ignores node.heading, skips coerce, and breaks peer ties arbitrarily | ADAPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed d724f567 |
| [tests-oracle.7#6](tests-oracle.7.md) | Parallel-array decidedKeys forces raw throws and duplicated grouping loops | ACCEPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed d724f567 |
| [tests-oracle.7#7](tests-oracle.7.md) | orderedSetAggregate per-group resolution and mode's choice within a run | ADAPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed d724f567 |
| [tests-oracle.7#8](tests-oracle.7.md) | Inner-loop row-width checks in matchByPlan and existence | ACCEPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed with tests-oracle.4#7 |
| [tests-oracle.8#2](tests-oracle.8.md) | Negative bigint take bound passed straight to slice | ACCEPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed 02f8ee3e |
| [tests-oracle.8#5](tests-oracle.8.md) | recursive's unread seen indices and quadratic dedupeWith | ACCEPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed d724f567 |
| [tests-oracle.8#6](tests-oracle.8.md) | decidedKeys' detached array forces index arithmetic in group and recursive | ACCEPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed d724f567 |
| [tests-oracle.8#9](tests-oracle.8.md) | recursive leaks #state on exceptions; cast skips checks when empty | ADAPTED | S-TEST | N-ORACLE-REF | small | 4 | fixed d724f567 |
| [tests-support.1#1](tests-support.1.md) | ExprContext is a flat 5-field product admitting contradictory states | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 3b3d7477 |
| [tests-support.1#2](tests-support.1.md) | AuditRule union and disciplineRules set split; unlisted rule misclassified | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 3b3d7477 |
| [tests-support.1#3](tests-support.1.md) | upperIdentifier accepts underscore/digit-only names, breaking its disjointness claim | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 3b3d7477 |
| [tests-support.1#4](tests-support.1.md) | integerBounds plain Record prototype lookup; untyped duplicated integer roster | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 3b3d7477 |
| [tests-support.1#5](tests-support.1.md) | bodyWidth and bodyAliases duplicate OperandBody descent; crash on empty arms | ADAPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 3b3d7477 |
| [tests-support.1#6](tests-support.1.md) | Hand-rolled isDecimalText and isGeneratedRelationName; Option allocation per character | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 3b3d7477 |
| [tests-support.1#7](tests-support.1.md) | builtinCallRule is a vestigial wrapper returning AuditRule / undefined | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 3b3d7477 |
| [tests-support.1-r2#2](tests-support.1-r2.md) | undoneRead NULL/'' corruption, unknown leaks, two-slot channel, dollar-quote breakout | ADAPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r2#3](tests-support.1-r2.md) | Three PlStatement walkers disagree on containers; judgeLogColumns excluded by hand | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r2#6](tests-support.1-r2.md) | Planned is a print closure; readVariables prints to discard; boundOver allocates per plVar | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r2#8](tests-support.1-r2.md) | judgeStatementName formats an Option, printing some(...) into reports | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r2#9](tests-support.1-r2.md) | arrayReadOf and tablesReadBy duplicate delta-unnest detection; tablesReadBy lacks row-type check | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r2#10](tests-support.1-r2.md) | Hand-spelled judge variable names, negative isUpkeepPart, raw SQL foundQueryOf, non-exhaustive upkeepReadsOf | ADAPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r2#11](tests-support.1-r2.md) | committedJudged rolls back per query only, leaving gaps for interruption and commit | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r2#12](tests-support.1-r2.md) | smallStackModules hand-lists rewrite files; JSDoc contradicts itself on running twice | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 35e65566 |
| [tests-support.1-r3#2](tests-support.1-r3.md) | undoneRead NULL collapse, stale GUC on RETURN, unknown with '{}' fallback | ADAPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r3#5](tests-support.1-r3.md) | Duplicate statement/plan types; judgedPlans recovers routine by reference equality | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r3#6](tests-support.1-r3.md) | Three PlStatement walkers disagree on container variants | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r3#7](tests-support.1-r3.md) | Negative isUpkeepPart, hard-coded judgeLogColumns filter, ctes[0], silent Option.toArray drops | ADAPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r3#9](tests-support.1-r3.md) | Manual small-stack allowlist misses new suites; docblocks contradict on running twice | ADAPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 35e65566 |
| [tests-support.1-r3#10](tests-support.1-r3.md) | committedJudged leaks an open transaction on interruption | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 1ae9e2d0 |
| [tests-support.4#3](tests-support.4.md) | refused/throwsRefused/refusedAt validate then return unnarrowed types; helper re-checks | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 84a6e1a9 |
| [tests-support.4#4](tests-support.4.md) | throwsDefect matches a copied message prefix instead of a typed defect | ADAPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 84a6e1a9 |
| [tests-support.4#5](tests-support.4.md) | TextAuditor threads an impossible (shape, pl) pair | ACCEPTED | S-TEST | N-TEST-SUPPORT | small | 4 | fixed 47758804 |
| [theory-rest.1#3](theory-rest.1.md) | storedViewKey emits range-key UNIQUE evidence without its documented check | ADAPTED | S-ISO | N-THEORY | small | 4 | fixed 73e852fd |
| [theory-rest.1#4](theory-rest.1.md) | readsStable misses volatile and uses a non-exhaustive Call exclusion | ADAPTED | S-ISO | N-THEORY | small | 4 | fixed 73e852fd |
| [theory-rest.1#5](theory-rest.1.md) | theoryEvidence non-exhaustive dispatch, dead constant fields, hardcoded coverage false | ADAPTED | S-ISO | N-THEORY | small | 4 | fixed 73e852fd |
| [theory-rest.1#6](theory-rest.1.md) | ruleStatement duplicates lawStatement's check arm and side spelling | ACCEPTED | S-ISO | N-THEORY | small | 4 | fixed 2e0a01a4 |
| [theory-rest.1#7](theory-rest.1.md) | #capabilities misses vector domains and returns untyped strings | ADAPTED | S-ISO | N-THEORY | small | 4 | fixed 73e852fd |
| [theory-rest.4#1](theory-rest.4.md) | claimedRows positional zip may silently truncate the scope prefix | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed ef145f5b |
| [theory-rest.4#2](theory-rest.4.md) | Split CheckedSchema into RealitySchema and RoleSchema classes | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed ef145f5b |
| [theory-rest.4#3](theory-rest.4.md) | ordinaryOf turns trusted ownership invariants into user MalformedDescription refusals | ACCEPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed bddd0860 |
| [theory-rest.4#4](theory-rest.4.md) | FilteredEntry intersection hack and entryRows per-call object copy | ACCEPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed bddd0860 |
| [theory-rest.4#5](theory-rest.4.md) | unwrittenRead relies on pass order; GenerationRow conflates undefined meanings | ACCEPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed 298c320b |
| [theory-rest.5#2](theory-rest.5.md) | Role mishandles anonymous canonical relations; split served-table predicates | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed ef145f5b |
| [theory-rest.5#4](theory-rest.5.md) | Parallel canonicalNamed, holdings and definitions maps; eager forms in committedRows | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed ef145f5b |
| [theory-rest.5#5](theory-rest.5.md) | formedLevel = 0 sentinel and per-level rescans of namedDerived | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed dc640690 |
| [theory-rest.5#6](theory-rest.5.md) | #slot misattributes owner-key diagnostics and re-parses owner rows | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed bddd0860 |
| [theory-rest.5#7](theory-rest.5.md) | Generated leaves re-typed; within rebuilds closedReads from scratch | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed 298c320b |
| [theory-rest.5#8](theory-rest.5.md) | #declaredPredicates types predicate-less domain bases and re-lowers nested predicates | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed bddd0860 |
| [theory-rest.6#1](theory-rest.6.md) | checkedRoleOver module-global role cache; unchecked base and role mismatch | ACCEPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed 298c320b |
| [theory-rest.6#3](theory-rest.6.md) | Redundant DerivedAnalysis wrapper with dual relations and order | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed 737bd930 |
| [theory-rest.6#6](theory-rest.6.md) | Stateless admits boolean wrapper discards the admitted literal | ADAPTED | S-MODEL | N-CHECKED-SCHEMA | small | 4 | fixed bddd0860 |
| [write-plan.4#3](write-plan.4.md) | StatementSharing mixes lifetimes; held shares split from fills | ADAPTED | S-WRITE | N-WRITE-PLAN | small | 4 | fixed da2c0783 |
| [write-plan.4#4](write-plan.4.md) | compileAt fills the bound map after planning; its doc misstates why | ADAPTED | S-WRITE | N-WRITE-PLAN | small | 4 | fixed ec38d5cf |
| [write-plan.4#5](write-plan.4.md) | ridingSingle re-finds writes by relation string and parallel arrays | ADAPTED | S-WRITE | N-WRITE-PLAN | small | 4 | fixed d03d5e66 |
| [write-plan.4#6](write-plan.4.md) | Restated and checked WriteFrontend share one type | ACCEPTED | S-WRITE | N-WRITE-PLAN | small | 4 | fixed 7665ced0 |
| [write-plan.4#7](write-plan.4.md) | actionEntryCheckOf defects on world kind and recomputes catalogs per check | ADAPTED | S-WRITE | N-WRITE-PLAN | small | 4 | fixed 7665ced0 |
| [write-runtime.4#1](write-runtime.4.md) | sentWhere answers always for a single step | ADAPTED | S-WRITE | N-WRITE-RUNTIME | small | 4 | fixed 54c30d18 |
| [write-runtime.4#2](write-runtime.4.md) | Carrier step states its stratum twice, with undefined for none | ACCEPTED | S-WRITE | N-WRITE-RUNTIME | small | 4 | fixed 7f068bce |
| [write-runtime.4#3](write-runtime.4.md) | Single step parts may be empty and repeat the stratum | ACCEPTED | S-WRITE | N-WRITE-RUNTIME | small | 4 | fixed 7f068bce |
| [write-runtime.4#6](write-runtime.4.md) | removedTag uses a ternary over the delete mode | ACCEPTED | S-WRITE | N-WRITE-RUNTIME | small | 4 | fixed ce4a2f5c |
| [write-runtime.4#7](write-runtime.4.md) | Action index, carrier names and read-back name left unbranded | ADAPTED | S-WRITE | N-WRITE-RUNTIME | small | 4 | fixed 7f068bce |
| [cligen.1#3](cligen.1.md) | Parameter classifiers recomputed in emit instead of on plan | ADAPTED | S-MODEL | N-CLIGEN-EMIT | large | 4 | fixed 47ac1683 |
| [cligen.1#4](cligen.1.md) | PlannedFlag.source stringly; parameterOf rescans instead of references | ADAPTED | S-MODEL | N-CLIGEN-EMIT | large | 4 | fixed 47ac1683 |
| [cligen.2#3](cligen.2.md) | emitCli re-derives emitApi's binding contract | ACCEPTED | S-MODEL | N-CLIGEN-EMIT | large | 4 | fixed 3e504f03 |
| [cligen.2#5](cligen.2.md) | Constants re-derived twice with O(P^2) parameter joins | ACCEPTED | S-MODEL | N-CLIGEN-EMIT | large | 4 | fixed 92a99849 |
| [deploy-diff.1#2](deploy-diff.1.md) | roleSettings drops trailing statements and duplicates preludes from a flat list | ADAPTED | S-PLAN | N-DIFF | large | 4 | fixed 77c06ba3 |
| [deploy-diff.1#6](deploy-diff.1.md) | Two parallel representations of ALTER TABLE on Action | ACCEPTED | S-PLAN | N-DIFF | large | 4 | fixed e370b3b9 |
| [deploy-rest.2-r2#1](deploy-rest.2-r2.md) | Pre-init empty snapshot conflated with installed ones; root identity duplicated | ADAPTED | S-PLAN | N-SNAPSHOT | large | 4 | fixed cfc3a119 |
| [deploy-rest.2-r3#2](deploy-rest.2-r3.md) | Empty pre-init snapshot and installed snapshots share one flat shape | ADAPTED | S-PLAN | N-SNAPSHOT | large | 4 | fixed cfc3a119 |
| [deploy-rest.3#3](deploy-rest.3.md) | Split the sentinel-overloaded ledger into folders and files tables | ACCEPTED | S-PLAN | N-LEDGER | large | 4 | fixed 9532bee5 |
| [laws.3#1](laws.3.md) | Five parallel key representations on law relations; loose KeyName | ACCEPTED | S-MODEL | N-LAWS-REPR | large | 4 | fixed cd0bf415 |
| [laws.3#4](laws.3.md) | FK columns and targetColumns are parallel arrays; ClosedCheck pairs split | ACCEPTED | S-ISO | N-LAWS-REPR | large | 4 | fixed 7b3b3f6e |
| [laws.3#5](laws.3.md) | mutable flag beside inPlace on stored relations; TableRelation fields duplicated | ACCEPTED | S-MODEL | N-LAWS-REPR | large | 4 | fixed 4a85de99 |
| [laws.3#6](laws.3.md) | RosterDomain and Domain share NativeBody with enforcing natives | ACCEPTED | S-ISO | N-LAWS-REPR | large | 4 | fixed cc64c258 |
| [laws.3#7](laws.3.md) | LawIndexRequest: loose block counts, string relation, SuffixColumn over non-text | ACCEPTED | S-PLAN | N-LAWS-REPR | large | 4 | fixed 1317b198 |
| [laws.3#12](laws.3.md) | FamilyId duplicates FamilyName; familyKey NUL-joined string; TableCheckOrigin string name | ACCEPTED | S-ISO | N-LAWS-REPR | large | 4 | fixed 5e053754 |
| [tc-runner2.2#1](tc-runner2.2.md) | Delete translateToken and the legacy token migration path | ACCEPTED | TOOLCHAIN | N-TC-RUNNER | large | 4 | fixed 8285a104 |
| [tests-support.1-r2#5](tests-support.1-r2.md) | Installation never parsed once; JudgeFunction drops PlFunction; judgedPlans pointer reverse-lookup | ADAPTED | S-TEST | N-TEST-SUPPORT | large | 4 | fixed 1ae9e2d0 |
| [tests-support.1-r3#4](tests-support.1-r3.md) | Unparsed Installation: rescans, prefix role guessing, hand-spelled names, nested Transforms | ADAPTED | S-TEST | N-TEST-SUPPORT | large | 4 | fixed 1ae9e2d0 |

## Rejected in triage

The lanes judge these too; status as above.

| Id | Summary | Lane | Status |
|---|---|---|---|
| [borrows.4#2](borrows.4.md) | Unit and key places matched by position, not by field | N-BORROWS | wrong |
| [borrows.4#6](borrows.4.md) | Derived unit series may hold duplicate units or relations | N-BORROWS | wrong |
| [checker.1#2](checker.1.md) | rangeFromEnds misses isInstantType on the second endpoint | N-CHECKER | wrong |
| [checker.1#6](checker.1.md) | boundConstant skips a stated refinement at wider use types | N-CHECKER | fixed 34b1ae6c |
| [cligen.2#1](cligen.2.md) | heads/apiBindings shadowing and false name-clash refusals | N-CLIGEN-EMIT | fixed 21bf3416 |
| [deploy-rest.1#1](deploy-rest.1.md) | Call lacked source attachments; only operations.md reviewed | N-SNAPSHOT | wrong |
| [deploy-rest.2-r2#7](deploy-rest.2-r2.md) | writingFacts encodes a 4-way partition as three booleans | N-SNAPSHOT | fixed 2d5cb5d0 |
| [deploy-rest.2-r2#8](deploy-rest.2-r2.md) | ProvedRelation.sides is an array for a two-element subset | N-SNAPSHOT | fixed f7467cd2 |
| [deploy-rest.2-r3#1](deploy-rest.2-r3.md) | SnapshotFile.derived sits outside manifest.json's seal | N-SNAPSHOT | fixed f7467cd2 |
| [deploy-rest.2-r3#7](deploy-rest.2-r3.md) | writingFacts encodes a 4-way classification as three booleans | N-SNAPSHOT | fixed 2d5cb5d0 |
| [deploy-rest.2-r3#8](deploy-rest.2-r3.md) | ProvedRelation.sides uses an unbounded array for a powerset | N-SNAPSHOT | fixed f7467cd2 |
| [deploy-rest.2#1](deploy-rest.2.md) | Step makes illegal slot/action pairings and coalescing bypasses representable | N-DIFF | wrong |
| [deploy-rest.2#6](deploy-rest.2.md) | Declarations.writes and keptViews arrays where uniqueness is required | N-DIFF | wrong |
| [deploy-rest.3#5](deploy-rest.3.md) | ledgerPublished patches CREATE PUBLICATION after the fact | N-LEDGER | fixed d687858c |
| [deploy-rest.3#8](deploy-rest.3.md) | fileNameDomainDdl lacks a nonempty lower bound | N-LEDGER | wrong |
| [fields.1#1](fields.1.md) | range() hardcodes range4 carrier SQL, bare env and raw width | N-FIELDS | wrong |
| [fields.1#2](fields.1.md) | domain<typeof key>() brand can be forged through OwnKeyOf | N-FIELDS | fixed 13066664 |
| [fields.1#4](fields.1.md) | closedId/variant subset column duplication and holdsEvery predicate | N-FIELDS | fixed 12fc53be |
| [laws.1#3](laws.1.md) | lawPatterns skips law columns and domain predicates | N-LAWS-MODEL | wrong |
| [laws.2-r2#2](laws.2-r2.md) | compared/readsOf mishandle multi-field terms and guards over law columns | N-LAWS-MODEL | wrong |
| [laws.2#1](laws.2.md) | FK merge loses laws or splits immediate and deferred copies | N-LAWS-MODEL | fixed 88d92d78 |
| [roles.2#1](roles.2.md) | Broken DDL dependency graph for filter functions, probes and policies (truncated) | N-SCHEMA | wrong |
| [schema.1#1](schema.1.md) | Not a finding: attachment AGENTS.md listed as received | N-SCHEMA | wrong |
| [schema.1#2](schema.1.md) | Not a finding: attachment SKILL.md listed as received | N-SCHEMA | wrong |
| [schema.1#3](schema.1.md) | Not a finding: schema directory manifest listed as received | N-SCHEMA | wrong |
| [schema.1#4](schema.1.md) | Not a finding: docs/limits.md listed as received | N-SCHEMA | wrong |
| [schema.2-r3#4](schema.2-r3.md) | heldToRosters order dependence, cross-level roster gap and reflective guards | N-SCHEMA | wrong |
| [seals.1#1](seals.1.md) | Reviewer notes missing attachments | N-DOCS | wrong |
| [sql.2#3](sql.2.md) | Rename hooks do not rewrite the target name of a rename | N-SQL | fixed b4b1f328 |
| [sql.2#4](sql.2.md) | statementParams can exceed the parameter limit through function args | N-SQL | fixed b4b1f328 |
| [tc-gate2.4#7](tc-gate2.4.md) | toolchain-oxlint silently falls back from tsrs-lint to tsgolint | N-TC-WORKSPACE | fixed efabb68 |
| [tc-prop.1#1](tc-prop.1.md) | Worker coverage split across guide, call-counting need and Property.coverage | N-TC-TESTING | wrong |
| [tc-prop.1#3](tc-prop.1.md) | Truncated finding with no content | N-TC-TESTING | wrong |
| [tc-runner1.2#4](tc-runner1.2.md) | Split members/moving collections and the ?? 0 fallback in movedOf | N-TC-TESTING | wrong |
| [tc-runner2.2#5](tc-runner2.2.md) | reaches matches a raw path prefix instead of segment boundaries | N-TC-RUNNER | wrong |
| [tc-runner2.2#8](tc-runner2.2.md) | process.cpuUsage() missing its baseline in runPackage | N-TC-RUNNER | wrong |
| [tests-oracle.1#1](tests-oracle.1.md) | DDL failure in installations poisons a shared lasting connection | N-ORACLE-RUNNER | wrong |
| [tests-oracle.1#2](tests-oracle.1.md) | paramTypesKey delimiter collision and incomplete domain identity | N-ORACLE-RUNNER | wrong |
| [tests-oracle.1#11](tests-oracle.1.md) | rosterCodecOf takes any ScalarType and throws a raw Error | N-ORACLE-RUNNER | wrong |
| [tests-oracle.2#1](tests-oracle.2.md) | Row-bound truncation lets an over-delivering side pass | N-ORACLE-RUNNER | fixed 726afca1 |
| [tests-oracle.2#6](tests-oracle.2.md) | ANALYZE runs twice and overwrites declared schema statistics | N-ORACLE-RUNNER | fixed ed9e75ba |
| [tests-oracle.2#12](tests-oracle.2.md) | Two Result vocabularies, home-rolled CaseName, runLabelledOracle contract | N-ORACLE-RUNNER | wrong |
| [tests-oracle.4#3](tests-oracle.4.md) | referencePatterns injects the oracle's regex matcher into lowerings | N-ORACLE-REF | wrong |
| [tests-oracle.5#1](tests-oracle.5.md) | Rewrite MatchRegion equalities into union-find slots and dense environments | N-ORACLE-REF | wrong |
| [tests-oracle.7#1](tests-oracle.7.md) | existence re-evaluates closed right sides per left row | N-ORACLE-REF | wrong |
| [tests-oracle.7#4](tests-oracle.7.md) | window's quadratic per-partition loops and untyped args dispatch | N-ORACLE-REF | wrong |
| [tests-oracle.7#5](tests-oracle.7.md) | Intersect and Difference ignore node.heading and project per row | N-ORACLE-REF | wrong |
| [tests-oracle.8#1](tests-oracle.8.md) | group expands factorized repeats into flat arrays | N-ORACLE-REF | wrong |
| [tests-oracle.8#3](tests-oracle.8.md) | group drops extra aggregate arguments and fabricates true for count(*) | N-ORACLE-REF | wrong |
| [tests-oracle.8#4](tests-oracle.8.md) | ScaledReference counts only completed rows and subclasses on a numeric sentinel | N-ORACLE-REF | wrong |
| [tests-oracle.8#7](tests-oracle.8.md) | take resolves correlation columns and outer expressions per row | N-ORACLE-REF | wrong |
| [tests-oracle.8#8](tests-oracle.8.md) | group re-resolves columns, tuples and repeats per group and member | N-ORACLE-REF | wrong |
| [tests-oracle.8#10](tests-oracle.8.md) | Existence fallback rebuilds right tuples for every left row | N-ORACLE-REF | wrong |
| [theory-rest.1#8](theory-rest.1.md) | Widened PrimaryKeyLaw.law, #written thunk coupling, re-derived primary-key check | N-THEORY | wrong |
| [theory-rest.6#4](theory-rest.6.md) | formsOf accepts canonical relations without encoding the stored precondition | N-CHECKED-SCHEMA | wrong |
| [theory-rest.6#5](theory-rest.6.md) | unwrap(descText(d)) panics on unvalidated query input | N-CHECKED-SCHEMA | fixed with 298c320b |
| [write-runtime.4#5](write-runtime.4.md) | byStratum rescans statements once per stratum | N-WRITE-RUNTIME | wrong |
