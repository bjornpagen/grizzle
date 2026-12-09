# Neon review, 2026-12-08

Gemini 4 Neon (reasoning effort xhigh) reviewed grizzle main ba267d2a and the toolchain it vendors (e4c99f2f), one
module or concern per call, asking for cutover refactors that make bug classes unwritable, judged by the
representation-first standard. Each file below holds one call's scope and its findings verbatim; `raw/` holds each
call's full answer, its reasoning summary and its token usage. A cut-off call stopped at the model's output limit;
its findings are the ones it wrote before the cut.

Verdicts (ACCEPTED, ADAPTED, REJECTED) are added under each finding after triage against the source, and the
table of accepted items is added here then. A fix that lands sets its item's status to its sha.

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

## Not yet answered

These calls' scopes ended at the output limit with no findings; they are rerun split smaller.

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
