# Neon review: the toolchain's test runner: work, pool, schedule (call 2 of 4)

Call `tc-runner1.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/testing/src/runner/work.ts (lines 1441 to 1567; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Tree-summed `Reading.stir.queued` and unbounded endpoint subtraction in `standingOf` make deadlocked multi-process trees immune to stall detection and overshoot `readAgainAt`** (`packages/testing/src/runner/work.ts`: `queuedBetween`, `standingOf`, `overrunText`, `Reading.stir.queued`)
   > **Status:** fixed f7f2a02142d7b8e99a5477efde4538cb6cde2b2c — Moving holds each process's ran and queued, so queuedBetween takes the longest-waiting process's waits as busiestBetween takes the busiest's run; StallWindow splits each step's wall time into declared waits, waits to run and `over`, each at least none.
   - **Why it matters:** Real correctness bugs (two distinct failure modes from one broken coordinate choice; violates SKILL.md Move 7):
     1. *Reproduces the 34-idle-worker bug `busiestBetween` was written to eliminate:* `busiestBetween` switched CPU from tree-sum to per-process max because 34–40 deadlocked workers waking on timers summed past `progress`. Yet `queuedBetween` (`after.stir.queued - before.stir.queued`) still sums runqueue wait across every process in the tree. Under load, 34 deadlocked workers each waiting 30 ms/s on the runqueue sum to `1,020 ms/s > 1,000 ms/s` wall time, so `over = now.wall - window.wall - waited - queued` decreases toward `−∞`, `whole` (`over >= bound.stall`) is never true, and the deadlocked tree is never judged stalled.
     2. *Negative `over` credit and `readAgainAt` overshoot (even with 1–2 processes):* `waited` and `queued` are subtracted independently from the same `now.wall - window.wall`. Any runqueue wait occurring during a declared wait (overlap), or any burst where $k \ge 2$ runnable processes accumulate `queued > Δwall`, drives `over < 0`. Because `window` is not advanced until `over >= bound.stall`, negative `over` persists as unbounded stall credit (delaying detection of a later deadlock by `|over|` ms) and feeds directly into `readAgainAt = now.wall + Math.min(bound.stall - over, ...)`, scheduling the next check `|over|` ms past `bound.stall`.
   - **Concrete change:** Move `queued` off the tree-summed scalar `stir.queued` onto each counted process (taking the max across processes per step, matching `busiestBetween`), and replace the bare `window: Reading` in `standingOf` and `Standing["working"]` with an incremental `StallWindow` that partitions each step's wall time non-negatively:
     ```ts
     export type StallWindow = Readonly<{
     	baseline: Reading
     	prev: Reading
     	over: number
     	waited: number
     	queued: number
     }>

     export const freshWindow = (reading: Reading): StallWindow => ({
     	baseline: reading,
     	prev: reading,
     	over: 0,
     	waited: 0,
     	queued: 0
     })

     // Inside standingOf, after progress checks (see #2 and #4):
     const stepWall = Math.max(0, now.wall - window.prev.wall)
     const stepWaited = Math.min(stepWall, Math.max(0, now.waited - window.prev.waited))
     const stepQueued = Math.min(stepWall - stepWaited, stepMaxQueued)
     const over = window.over + (stepWall - stepWaited - stepQueued)
     const waited = window.waited + stepWaited
     const queued = window.queued + stepQueued
     ```
     Update `overrunText`'s `"stalled"` text from `"its processes waited to run"` to `"its most-queued process waited to run"` so the report matches the per-process coordinate.
   - **What it deletes / makes impossible:** Deletes `Reading.stir.queued` and `queuedBetween`. Because `0 <= stepOver`, `over >= 0` and `over + waited + queued === now.wall - window.baseline.wall` hold by construction: multi-process runqueue sums defeating stall detection, negative stall debt, and `bound.stall - over > bound.stall` overshooting `readAgainAt` become unrepresentable.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P2). work.ts:1471 queuedBetween sums runqueue wait over every process of the tree while busiestBetween takes the max, so under load a large tree's summed queued time can exceed the wall time and `over` (:1550) never reaches the stall bound: a deadlocked tree is never judged stalled. A negative `over` also pushes readAgainAt past bound.stall. Take the per-process max (as busiest does) and clamp each step's accounting at zero. At `vendor/toolchain/packages/testing/src/runner/work.ts:1471`.

2. **`standingOf` only replaces `window` when `whole` is true, erasing mid-window `membersChanged` (false stalls) and delaying deadlock detection up to `2 * bound.stall`** (`packages/testing/src/runner/work.ts`: `standingOf`)
   > **Status:** fixed f7f2a02142d7b8e99a5477efde4538cb6cde2b2c — standingOf begins a fresh window at any reading that shows progress, whole or not, and is read again at bound.stall - over.
   - **Why it matters:** Real correctness and latency bugs. Whenever `standingOf` runs mid-window (`!whole`, which occurs routinely when `readAgainAt` is bounded by `bound.cpu - spent` or `bound.waited - waitedAll`):
     1. *False stall on transient process churn:* If a backend, carrier, helper, or short-lived child joins `members` and is observed at an intermediate reading `t1` (`membersChanged(window, t1) === true`), and leaves before `whole` is reached at `t2` (restoring `window.members`), keeping `window` at `t0` throws away the `t1` observation. At `t2`, `membersChanged(t0, t2)` is `false` and `standingOf` falsely judges the work stalled.
     2. *Delayed stall detection + wasted poll:* If progress (`moved >= progress`, `wroteBetween`, or `membersChanged`) is observed at `t1` (`!whole`) and the work immediately deadlocks, keeping `window = t0` schedules a guaranteed wasted read at `t0 + bound.stall` (where progress from `t0..t1` already passes), only resets `window` then, and does not judge stalled until `t0 + 2 * bound.stall` instead of `t1 + bound.stall`.
   - **Concrete change:** Reset `window` to `freshWindow(now)` whenever any progress signal fires, regardless of `whole`:
     ```ts
     const reset = (): Standing => ({
     	kind: "working",
     	window: freshWindow(now),
     	readAgainAt: now.wall + Math.min(bound.stall, bound.cpu - spent, bound.waited - waitedAll)
     })
     if (wroteBetween(window.baseline, now)) {
     	return reset()
     }
     const motion = windowMotion(window.baseline.processes, window.prev.processes, now.processes)
     if (Option.isNone(motion)) {
     	return reset()
     }
     if (motion.value.moved >= progressOver(bound.stall)) {
     	return reset()
     }
     // Only here compute stepOver / over / waited / queued and check `over >= bound.stall`
     ```
   - **What it deletes / makes impossible:** Deletes the `whole ? now : window` and `whole ? bound.stall : bound.stall - over` branches. Makes forgotten mid-window process churn (false stalls) impossible, eliminates wasted end-of-window polls after early progress, and establishes the inductive invariant that `window.baseline`, `window.prev`, and `now` always share the exact same process set whenever deltas are computed.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). work.ts:1557 replaces the window only when it is whole, so a progress sign seen mid-window (a member that joined and left between readings) is discarded, which can judge a moving tree stalled, and a true stall is detected up to twice bound.stall late. Restart the window on any progress sign. At `vendor/toolchain/packages/testing/src/runner/work.ts:1557`.

3. **Unit mismatch (`user` minus `user + kernel`) and leaky `Reading.runtime` / `JUDGED` sentinel across `standingOf` and `movedOf`** (`packages/testing/src/runner/work.ts`: `Reading.cpu`, `Reading.runtime`, `Reading.moving`, `JUDGED`, `standingOf`, `movedOf`)
   > **Status:** fixed f7f2a02142d7b8e99a5477efde4538cb6cde2b2c — effortOf takes the runtime threads' user time off the tree's user time and their ran off its ran, each leg in its own unit (usageOfThreads); the budget never goes below none.
   - **Why it matters:** Real bug plus violation of SKILL.md Move 2 ("Parse at the boundary") and Move 7 ("Choose coordinates that delete special cases"):
     1. *Budget inflation and negative `spent`:* `Reading.cpu` counts only user-mode CPU of the tree, whereas `Reading.runtime` counts user + kernel CPU of the judged process's runtime threads (as `standingOf`'s own doc admits). Under heavy load (the exact load ~600 regime that excluded kernel time from `cpu`), runtime threads' kernel time (futexes, page faults, mmap locks) is subtracted from `spent` despite never having been in `cpu`, inflating the effective CPU budget and driving `spent < 0`. When `spent < 0`, `bound.cpu - spent > bound.cpu` pushes `readAgainAt` past the CPU budget (notably for small budgets such as the 150 ms budget cited in `standingOf`'s comment).
     2. *Duplicated adjustment and magic sentinel:* Keeping raw `cpu`, raw `moving[JUDGED]`, separate `runtime`, and the string sentinel `JUDGED` inside `moving` forces both `standingOf` and `movedOf` to remember to subtract `runtime`, and forces `movedOf` to branch on `key === JUDGED`. If `JUDGED` is ever absent from `before.moving` and present in `after.moving`, `cpu - 0 - (after.runtime - before.runtime)` corrupts the delta by adding `before.runtime`.
     3. *Over-wide `began` input:* `standingOf` only reads `began.cpu` and `began.waited` (after removing `runtime`), yet demands a full `Reading` for `began`, pinning `began`'s maps/sets/arrays for the work's lifetime.
   - **Concrete change:** Subtract runtime CPU once when constructing `Reading` using matching units — `Reading.cpu` net of runtime threads' **user-mode** CPU (or summed directly over non-runtime threads so non-negativity holds by construction), and the judged process's per-process CPU entry net of runtime threads' **total** (user + kernel) CPU. Narrow `standingOf`'s `began` parameter to `Readonly<{ cpu: number; waited: number }>`:
     ```ts
     export type Origin = Readonly<{ cpu: number; waited: number }>
     // In standingOf:
     const spent = Math.max(0, now.cpu - began.cpu)
     ```
   - **What it deletes / makes impossible:** Deletes `Reading.runtime`, the `JUDGED` special-case branch in `movedOf`, the `(began.cpu - began.runtime)` subtraction in `standingOf`, and dead-field coupling on `began`. Makes mixing raw vs runtime-adjusted CPU, subtracting kernel time from a user-only budget, and corrupting `JUDGED` deltas impossible.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). work.ts:1543 computes spent as the tree's user CPU minus the runtime threads' user+kernel time (schedstat, threadRanMillis), mixing units; the doc at :1515-1517 admits it loosens the budget, and the difference can go negative. Subtract the runtime threads' user time from their task stat (utime) instead. At `vendor/toolchain/packages/testing/src/runner/work.ts:1543`.

4. **Split process collections (`Reading.members` + `Reading.moving`), dead/buggy `?? 0` fallback in `movedOf`, and O(n) array copies + redundant double pass in `membersChanged` and `busiestBetween`** (`packages/testing/src/runner/work.ts`: `Reading.members`, `Reading.moving`, `movedOf`, `busiestBetween`, `membersChanged`, `standingOf`)
   > **Status:** wrong — a key in before.members with no before.moving entry is the first window's (firstWindowOf adds the processes its refresh counted, each counted from zero there by keptServed), so ?? 0 credits only what it did since the refresh, never its lifetime; any other key new to moving is new to members too, which membersChanged reads as a sign; effortOfTree keys members and moving from one read of each process and keptServed's members are keys it counts; the allocations are negligible next to the /proc reads.
   - **Why it matters:** Violates SKILL.md Move 1 (make illegal states unrepresentable), Move 3 (no fallbacks), and is a hot-path performance defect:
     1. *Illegal states and bogus `?? 0` fallback:* Splitting counted processes across `members: ReadonlySet<string>` and `moving: ReadonlyMap<string, number>` allows a key to appear in one without the other and forces `before.moving.get(key) ?? 0` in `movedOf`. For a newly counted process (`key ∉ before.members`), `membersChanged` is already `true` so `?? 0` is dead code; for a process that was in `before.members` without a `before.moving` entry (e.g., unreadable on one reading, readable on the next), `cpu - 0` silently credits its entire lifetime cumulative CPU as progress in one stall window.
     2. *Unnecessary allocations and double set scan:* `membersChanged` allocates two arrays via `Arr.fromIterable` and scans both directions without first checking `before.members.size !== after.members.size` (for equal-sized finite sets, checking one direction is necessary and sufficient). `busiestBetween` allocates a third `[key, cpu][]` array on every `standingOf` call, and `standingOf` evaluates all of them unconditionally before checking O(1) `wroteBetween` or `whole`.
   - **Concrete change:** Collapse `Reading.members`, `Reading.moving`, and `Reading.stir.queued` into one map `processes: ReadonlyMap<ProcessKey, ProcessSample>` (with branded `ProcessKey`) and replace `membersChanged`, `busiestBetween`, `movedOf`, and `queuedBetween` with one zero-allocation single-pass function using Effect `Option`:
     ```ts
     export type ProcessSample =
     	| Readonly<{ kind: "measured"; cpu: number; queued: number }>
     	| Readonly<{ kind: "unmeasured" }>

     const windowMotion = (
     	baseline: ReadonlyMap<ProcessKey, ProcessSample>,
     	prev: ReadonlyMap<ProcessKey, ProcessSample>,
     	now: ReadonlyMap<ProcessKey, ProcessSample>
     ): Option.Option<Readonly<{ moved: number; stepQueued: number }>> => {
     	if (baseline.size !== now.size) {
     		return Option.none()
     	}
     	let moved = 0
     	let stepQueued = 0
     	for (const [key, sample] of now) {
     		const base = baseline.get(key)
     		const prior = prev.get(key)
     		if (
     			base === undefined ||
     			prior === undefined ||
     			base.kind !== sample.kind ||
     			prior.kind !== sample.kind
     		) {
     			return Option.none()
     		}
     		if (sample.kind === "measured" && base.kind === "measured" && prior.kind === "measured") {
     			moved = Math.max(moved, sample.cpu - base.cpu)
     			stepQueued = Math.max(stepQueued, sample.queued - prior.queued)
     		}
     	}
     	return Option.some({ moved, stepQueued })
     }
     ```
   - **What it deletes / makes impossible:** Deletes `Reading.members`, `Reading.moving`, `membersChanged`, `busiestBetween`, `movedOf`, the `?? 0` fallback, and three `Arr.fromIterable` allocations per reading. Makes drift between `members` and `moving` unrepresentable, eliminates attributing a pre-existing process's lifetime CPU to a single stall window, and short-circuits membership changes in O(1) on size mismatch.

> **Verdict: REJECTED**. moving is a superset of members by design: keptServed (work.ts:546-551) keeps a served process's count in moving after it leaves members, so `?? 0` in movedOf (:1498) correctly credits a process counted and gone within one window. keptEffort builds both from one read, and the per-reading allocations are negligible next to the /proc reads. At `vendor/toolchain/packages/testing/src/runner/work.ts:1498`.

5. **Denormalized derived `progress` field on `Overrun["stalled"]` and factually false `"each wait answered and the next begun"` claim in `overrunText`** (`packages/testing/src/runner/work.ts`: `Overrun`, `standingOf`, `overrunText`)
   > **Status:** fixed f7f2a02142d7b8e99a5477efde4538cb6cde2b2c — Overrun stalled carries no progress (progressOver(window) computes it); the waited arm states the wall time its declared waits held the work.
   - **Why it matters:** Violates SKILL.md Move 1 (illegal state representable) and produces a self-contradictory diagnostic:
     1. `Overrun["stalled"]` carries both `window` and `progress`, even though `progress` is strictly the pure function `progressOver(window)` with no other inputs — making inconsistent `Overrun` values (`progress !== progressOver(window)`) representable.
     2. `standingOf` emits `{ kind: "waited", waited: waitedAll, bound: bound.waited, on: now.holding }` whenever `waitedAll >= bound.waited`, which also fires when a single wait on an actively-working backend holds the work for the entire `bound.waited` and is still open. `overrunText` unconditionally states `"each wait answered and the next begun"`, producing both a false claim on a single wait and a direct self-contradiction whenever `overrun.on` is non-empty (`"each wait answered and the next begun, waiting on <X>"`).
   - **Concrete change:** Delete `progress` from `Overrun["stalled"]` (and its construction in `standingOf`), compute `progressOver(overrun.window)` in `overrunText`, and remove the unproven clause from `overrunText`'s `"waited"` arm:
     ```ts
     case "waited":
     	return `its declared waits on work held it ${seconds(overrun.waited)} of wall time in all, its bound ${seconds(overrun.bound)}${Arr.match(overrun.on, { onEmpty: () => "", onNonEmpty: (on) => `, waiting on ${Arr.join(on, "; ")}` })}`
     case "stalled":
     	return `the busiest process of its tree moved ${overrun.moved.toFixed(0)} ms of CPU over ${seconds(overrun.over)} it could have run (its wall time outside declared waits on work, ${seconds(overrun.waited)} in them besides, less ${overrun.queued.toFixed(1)} ms its most-queued process waited to run), under the ${progressOver(overrun.window).toFixed(0)} ms that shows progress over its stall window of ${seconds(overrun.window)}, no process of its tree started or ended, and none wrote to storage`
     ```
   - **What it deletes / makes impossible:** Deletes the `progress` field on `Overrun["stalled"]` and the hardcoded false clause in `overrunText`. Makes a `stalled` `Overrun` whose threshold disagrees with `progressOver(window)` unrepresentable, and prevents `"waited"` diagnostics from asserting that an unanswered wait was answered.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). work.ts:1445: the 'waited' arm says each wait was answered and the next begun, but standingOf fires waited (:1548) for a single still-open wait too (its `on` non-empty). Reword the text to what the arm proves; the progress field on Overrun.stalled is derivable from window and can go. At `vendor/toolchain/packages/testing/src/runner/work.ts:1445`.
