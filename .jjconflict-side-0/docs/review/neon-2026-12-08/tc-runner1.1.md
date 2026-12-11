# Neon review: the toolchain's test runner: work, pool, schedule (call 1 of 4)

Call `tc-runner1.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/testing/src/runner/work.ts (lines 1 to 1440; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Replace `(field: number) => number` closures and `startedMillis`'s `0` sentinel with parsed `ProcStat`, `LiveProc`, and `ProcessCounters` (`packages/testing/src/runner/work.ts`: `fieldsOf`, `statOf`, `startedMillis`, `effortOfFields`, `effortOfProcess`, `descendantsOf`, `lineageOf`, `helpersSince`, `helpersLive`, `keptEffort`, `keptServed`, `keptBackends`, `keptHelpers`, `Helper`, `Served`)**
   > **Status:** fixed f7f2a02142d7b8e99a5477efde4538cb6cde2b2c — a stat is read once into ProcStat, its start a BootMillis on the boot clock, carried as a Proc through each walk; a gone process is none, never started 0; keptServed counts Procs (Counters, countersMax).
   - **Why it matters:** This violates *parse at the boundary*, *no sentinels*, *brand what is distinct*, and first-principles I/O cost, causing three real bugs and a 3x–4x `/proc` read multiplier:
     - *Unit-mismatch key bug:* `fieldsOf` (raw clock ticks) and `statOf` (milliseconds, 10x larger) share the identical type `Option.Option<(field: number) => number>`. `keptEffort` calls `keyOf(pid, field(PROC.started))` with `fieldsOf` (raw ticks), while `keptServed` (via `keptBackends`/`keptHelpers`) calls `keyOf(member.pid, member.started)` with `startedMillis` (milliseconds), giving the same process two different keys (`pid@1234` vs `pid@12340`). `statOf(pid)(PROC.parent)` also compiles and multiplies a PID by `10`.
     - *Dead-helper live-forever bug:* `startedMillis` returns `0` when `/proc/<pid>/stat` is gone. `helpersSince` calls `startedMillis` without filtering, recording `{ pid, started: 0 }` whenever a child exits between `descendantsOf` and `startedMillis`. `helpersLive` then tests `startedMillis(helper.pid) === helper.started`: for a dead process, `0 === 0` is `true`, so the dead helper is treated as live forever and polled on every tick.
     - *Dead `${pid}@0` entries in `counted`/`moving`:* `keptBackends` (for `backends`, unlike `carriers`) and `keptHelpers` pass `started: 0` into `keptServed`, which inserts `${pid}@0` into `counted` and `moving` before defensively filtering `member.started > 0` out of `members`.
     - *3x–4x redundant `/proc` reads and dummy allocations:* `descendantsOf`/`lineageOf` read `/proc/<pid>/stat` and discard it, returning bare `string` PIDs; callers then re-read `/proc/<pid>/stat` in `startedMillis`, again in `fieldsOf`/`effortOfProcess`, and a third/fourth time in `ranMillis` (`statOf`). `effortOfFields` also reads `/proc/<pid>/schedstat` via `queuedOf` while `ranMillis` reads `/proc/<pid>/task/<pid>/schedstat` again, and `effortOfFields` allocates dummy `carried: 0`, `moving: new Map()`, `members: new Set()` that no caller reads.
   - **Concrete change:** Parse `/proc/<pid>/stat` once at the boundary into a typed struct with branded boot time and pass `LiveProc` through every walk; split single-process counters from aggregate `Effort`:
     ```ts
     export type BootMillis = number & Brand.Brand<"BootMillis">
     export type Helper = Readonly<{ pid: string; started: BootMillis }>

     type ProcStat = Readonly<{

> **Verdict: ACCEPTED** (TOOLCHAIN, large, P3). work.ts: fieldsOf (:76, clock ticks) and statOf (:85, ms) share one untyped field-reader shape, and startedMillis (:629) returns 0 when the stat is gone, so helpersSince (:274) can record a raced exit as started 0, which helpersLive (:300) then treats as live forever (0 === 0), and keptBackends/keptHelpers pass started 0 into keptServed (:500). Each process's stat is re-read 3-4 times per reading (descendantsOf :215, startedMillis, effortOfProcess :391, ranMillis :136). Parse stat once into a typed record carried through the walk, with a gone process as its own arm. At `vendor/toolchain/packages/testing/src/runner/work.ts:629`.
