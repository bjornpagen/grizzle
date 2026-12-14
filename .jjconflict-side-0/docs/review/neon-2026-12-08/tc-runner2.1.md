# Neon review: the toolchain's test runner: cases, run, search, closure, affected (call 1 of 4)

Call `tc-runner2.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/testing/src/runner/case.ts`

## Findings (verbatim)

1. **`packages/testing/src/runner/case.ts` — `needCacheOf`, `openOf`, `slotOf`, `begin` (lines 130–217): Split mutable state (`slots` + `scopes`) causes a deterministic race/leak when `release` overlaps an in-flight open, leaks scopes on failed opens, and deadlocks if `judgedGroup` fails.**
   > **Status:** fixed 12585023 — runner/case.ts needCacheOf: a need's entry holds its open, the open's fiber and its resources' scope, so a release that overtakes an open stops it and releases what it acquired before it returns, and an open that fails releases what it acquired then
   - **Why it matters:** Violates representation-first Move 1 (illegal states unrepresentable) and Move 7 (one structure instead of unsynchronized side tables), and causes three real bugs:
     1. *Deterministic `release`-during-open race & permanent scope leak:* When a property opens needs `[A, B]` and `A` fails fast, `opened` immediately fails on `A` while `B` continues opening on `begin`'s detached fiber. When the refused property retires and calls `release(["A", "B"])`, `release` deletes `"B"` from `slots` and `scopes` without interrupting `B`'s open. If `release` runs *before* `B` executes `scopes.set("B", scopeB)`, `B` finishes later and writes `scopeB` into `scopes` for an evicted slot; the next open of `"B"` overwrites `scopes.set("B", scopeB2)`, permanently leaking `scopeB` (clones, leases, subprocesses) until process exit. If `release` runs *after* `scopes.set("B", scopeB)` while `B.open` is still running, `release` closes `scopeB` out from under the still-running `B.open`.
     2. *Scope leak on failed/stalled open:* `openOf` calls `Scope.fork` and stores `scope` in `scopes`, then runs `need.open`. If `need.open` acquires partial resources and fails (or is stopped by `judged.within`), `scope` is never closed until `release` — and forever leaks if opened via `taker` or if a refused property is never released.
     3. *Deadlock & leaked judge in `begin`:* `judged.ended` is chained with `Effect.andThen` instead of `Effect.ensuring`, so an interrupted/failing group leaks the judge; if `judgedGroup(group, stall)` dies, none of the pre-created `slot` `Deferred`s ever resolve and all waiters hang forever.
     4. *Minor O(n²) dedupe:* `distinct` uses `Arr.dedupeWith` instead of a `Set<string>`.
   - **Concrete change:** Replace `scopes: Map<string, Scope.Closeable>` with a per-open lifecycle state machine created synchronously alongside `slot` in `slotOf` and captured directly by `openOf` (never writing to a shared map by `need.key`):
     ```ts
     type EntryState =
     	| Readonly<{ kind: "starting" }>
     	| Readonly<{ kind: "opening"; fiber: Fiber.Fiber<void> }>
     	| Readonly<{ kind: "open"; scope: Scope.Closeable }>
     	| Readonly<{ kind: "closed" }>

     type Entry = { state: EntryState }
     ```
     - Store `entries = new Map<string, Entry>()` alongside `slots`. `slotOf` creates `entry: Entry = { state: { kind: "starting" } }` and closes `openOf` over that `entry` instance.
     - In `openOf(need, judged, entry)`: after `Scope.fork`, if `entry.state.kind === "closed"` immediately `Scope.close(scope, Exit.void)` and interrupt; otherwise run `need.open` with `Effect.onExit((exit) => ...)` so that on `Exit.isFailure(exit)` OR `entry.state.kind === "closed"`, `entry.state` becomes `{ kind: "closed" }` and `Scope.close(scope, Exit.void)` runs immediately; only on `Exit.isSuccess(exit)` with `entry.state.kind === "opening"` does it transition to `{ kind: "open", scope }`.
     - In `begin`: wrap the group body in `Effect.ensuring(..., judged.ended)`; on failure of `judgedGroup`, fail every owed `slot` with `NeedFailed` and mark each `entry` closed; fork each need's `Deferred.into(openOf(...), slot)` onto its own child fiber stored in `entry.state = { kind: "opening", fiber }` (skipping if already `"closed"`) and await it.
     - In `release`: omit from `slots` and delete from `entries`, then dispatch exhaustively on `prev = entry.state` after setting `entry.state = { kind: "closed" }`: `"starting"` / `"closed"` -> `Effect.void`; `"opening"` -> `Fiber.interrupt(prev.fiber)` (which unwinds `openOf` and closes its scope via `onExit` only after `need.open` stops); `"open"` -> `Scope.close(prev.scope, Exit.void)`.
     - Replace `Arr.dedupeWith` in `distinct` with a single-pass `Set<string>` filter, and unify `needSlotOf` / inline `Context.Service<NeedSlot<unknown>>(slotIdOf(key))` into one `slotServiceOf`.
   - **Deletes & prevents:** Deletes `scopes`, `Option.fromUndefinedOr(scopes.get(key))`, and duplicate `Context.Service` construction. Makes cross-generation scope overwrite, closing a scope under an active `need.open`, scope leaks on failed opens, and orphaned unsettled slots on `judgedGroup` failure impossible.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P2). case.ts:224-238: release deletes a need's slot and scope without interrupting an open still running on begin's detached fiber, so its late `scopes.set` (:152) leaks the scope (clones, lease permits) until a later open overwrites it; a failed open also leaves its scope until release, and begin chains judged.ended with andThen (:193). Keep each open's scope and fiber in its slot entry, and have release interrupt the fiber and close the scope. At `vendor/toolchain/packages/testing/src/runner/case.ts:224`.

2. **`packages/testing/src/runner/case.ts` — `runsOf` (lines 952–996): Premature closure of `batchScope` causes use-after-close of shared batch resources when `checkAll` or a verdict hangs past `HUNG_CLEANUP_GRACE`.**
   > **Status:** fixed 41791b35 — runner/case.ts batchScoped: a batch's scope closes once every case of it has ended, a hung case's cleanup past the grace among them (closedAfter); witness case.test.ts aBatchHoldsItsResourcesThroughAHungCleanup
   - **Why it matters:** Real concurrency / use-after-close bug, contradicting `Stopped`'s contract (`"so no stopped case's cleanup runs beside a later case or outlives the evaluation that stopped it"`). Unlike `evaluateCase` (where `Effect.scoped` lives *inside* `guarded`), `runsOf` wraps `checkAll` and every verdict in one outer `Effect.scoped`. When `checkAll` or a verdict hangs and outruns `HUNG_CLEANUP_GRACE`, `guarded` registers the still-running fiber in `Stopped` and returns `{ kind: "hung" }`; `runsOf` then immediately exits `Effect.scoped`, closing the batch scope and tearing down or returning shared resources (connections, leases, temp dirs) while the hung fiber is still actively using them and before `Stopped.drained` has run.
   - **Concrete change:** Manage the batch scope explicitly with `Scope.make()` and intercept fibers kept by `guarded` during this batch:
     ```ts
     const batchScope = yield* Scope.make()
     const outerStopped = yield* Stopped
     const batchHung: Array<Fiber.Fiber<unknown, unknown>> = []
     const batchStopped: Context.Service.Shape<typeof Stopped> = {
     	keep: (fiber) => {
     		batchHung.push(fiber)
     	},
     	drained: outerStopped.drained
     }
     ```
     Provide `batchStopped` to the body of `runsOf` (which takes resources in `batchScope`), and finalize in `Effect.ensuring`:
     - If `batchHung.length === 0`: `Scope.close(batchScope, Exit.void)` immediately.
     - If `batchHung.length > 0`: fork detached a cleanup fiber running `Effect.ensuring(Effect.forEach(batchHung, Fiber.await, { concurrency: "unbounded", discard: true }), Scope.close(batchScope, Exit.void))` and pass that single cleanup fiber to `outerStopped.keep(...)`.
   - **Deletes & prevents:** Deletes the outer `Effect.scoped` wrapper in `runsOf`. Preserves non-blocking return after `HUNG_CLEANUP_GRACE`, guarantees `batchScope` never closes while any fiber using its resources is still executing, and ensures `Stopped.drained` awaits both the hung fibers and `batchScope` finalization.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P2). case.ts:1055-1104 wraps checkAll and the verdicts in one Effect.scoped, while guarded (:630) forkDetaches the case and may keep a hung fiber running in Stopped, so the batch scope closes its shared resources under that fiber; evaluateCase (:946) has its scope inside guarded and is safe. Close the batch scope only after every held fiber ends, or move it inside guarded as evaluateCase does. At `vendor/toolchain/packages/testing/src/runner/case.ts:1055`.

3. **`packages/testing/src/runner/case.ts` — `once` & `resourcesOf` (lines 286–308): Scope-escape bug contradicting contract, plus fiber-interruption poisoning in `once`.**
   > **Status:** fixed 6b04c8d1 — runner/case.ts resourcesOf: a case takes each need's resource in its own scope (a batched property's: its batch's) on a fiber that scope holds, whatever scope its check yields it in, so an inner Effect.scoped releases nothing and interrupting one taker fails no other
   - **Why it matters:** Two real bugs caused by leaving `Scope.Scope` unbound in `once` and running initialization on the first caller's fiber:
     1. *Scope-escape / use-after-close (doc contradiction):* `resourcesOf` promises each resource is taken `"in the case's scope the first time the check yields it, and gives the same resource every later time"`. Because `once` accepts an ambient `Scope.Scope` from the yield site, any check that first yields `resources.foo` inside an inner `Effect.scoped(...)` acquires the resource into that inner scope, immediately releases it when the inner scope exits, and returns the already-closed handle on every later yield in the case.
     2. *Interruption poisoning:* `once` executes `Deferred.into(effect, settled)` directly on Fiber 1. If a check takes the same resource concurrently on two fibers (or wraps one take in `Effect.timeout` / `Effect.race`) and Fiber 1 is interrupted, `Deferred.into` resolves `settled` with Fiber 1's interrupt cause — killing the un-interrupted Fiber 2 and permanently poisoning that resource for the remainder of the case.
   - **Concrete change:** Bind the case's (or batch's) `Scope.Scope` at construction time in `resourcesOf`, and fork the one-time acquisition into that scope:
     ```ts
     const onceIn = <A, E>(
     	effect: Effect.Effect<A, E, Scope.Scope>,
     	scope: Scope.Scope
     ): Effect.Effect<A, E> => {
     	const settled = Deferred.makeUnsafe<A, E>()
     	let started = false
     	return Effect.uninterruptibleMask((restore) => {
     		if (!started) {
     			started = true
     			return Effect.andThen(
     				Effect.forkScoped(Deferred.into(effect, settled)).pipe(
     					Effect.provideService

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). case.ts:320-330: once takes the resource in whatever Scope encloses its first yield, so an inner Effect.scoped closes it and later yields get a closed handle, and Deferred.into runs on the first caller's fiber, so interrupting that caller poisons the deferred for every other. Bind the case scope in resourcesOf and fork the take into it. At `vendor/toolchain/packages/testing/src/runner/case.ts:320`.
