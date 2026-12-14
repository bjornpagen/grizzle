# Neon review: the toolchain's test runner: cases, run, search, closure, affected (call 2 of 4)

Call `tc-runner2.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/testing/src/runner/run.ts`

## Findings (verbatim)

1. **Delete `translateToken` and the legacy-token migration path (`packages/testing/src/runner/run.ts`: `translateToken`, `Translation` import)**
   > **Status:** fixed 8285a104 — translateToken, `toolchain-test kept migrate`, search.ts translate and the translated chooser are deleted, so a token written in an older encoding is refused as stale by its replay
   - **Why it matters:** Directly violates the settled hard-cutover / migration-bankruptcy rule ("one code path, no options, aliases, transitional forms or backwards compatibility; an older format is refused, never converted") and SKILL.md ("Delete before you add, and cut over hard: ... no shim, alias or reader of the old form"). Its own docstring states that it exists solely to read and convert tokens written in an older encoding ("written before a weighted decision recorded its option, read as they were meant, kept as a case records them now"). Keeping a dual-format reader forces every future change to token encoding to maintain a second decoding path (`property.translate`, `Translation`, `migrate.*` tests/fixtures) and forces `run.ts` to keep `tokenPropertyOf` factored around two callers.
   - **Concrete change:** Delete `translateToken`, remove `import type { Translation } from "#runner/search.ts"`, and delete the backing `property.translate` / `migrate` path so older token formats are refused as stale by `replayToken`.
   - **What it deletes & prevents:** Deletes `translateToken`, the `Translation` dependency from `run.ts`, and the legacy token-conversion pipeline. Eliminates format-migration drift and silently accepting obsolete token encodings.

> **Verdict: ACCEPTED** (TOOLCHAIN, large, P4). run.ts:677-691 translateToken, with cli.ts:32,336-344 and property/search translate, exists only to convert tokens kept before the weighted-decision encoding (37b414b, 2026-11-21). The settled hard-cutover rule refuses an older format as stale rather than converting it. Delete the path so old tokens fail as stale in replayToken. At `vendor/toolchain/packages/testing/src/runner/run.ts:677`.

2. **Fix `Effect.catchCause` swallowing fiber interruption and defects in `collectorOf` / `collectedBy`, and remove `Option` from `collectedBy` (`packages/testing/src/runner/run.ts`: `collectorOf`, `collectedBy`, `collectedAround`)**
   > **Status:** fixed f0727fdd — runner/run.ts collectedAround takes whether the run declares a template (resources/collect.ts declaresTemplate, in place of the template list built and read only for emptiness), collectedBy the cluster it collects, the Option matched once, and its doc says what collect drops: the templates no existing checkout claims
   - **Why it matters:**
     - **Real cancellation bug:** `Effect.catchCause` intercepts *all* causes — `Fail`, `Die`, and `Interrupt`. If a run is interrupted (SIGINT, timeout, fiber cancellation) while `Resources.layer` is building in `collectorOf` or while pre-run collection runs in `collectedBy(cluster, "before")`, `catchCause` logs a warning to stderr, returns `Option.none()` / `Effect.void`, and proceeds to execute `effect` (opening run needs and forking the worker pools). Catching `Die` also hides programming defects in `Resources.layer` / `collect` as warnings.
     - **Leaked representation & scope lifetime:** `collectedBy` takes `Option.Option<PgClusterShape>` and branches on `Option.match` twice (before and after `effect`), registers a no-op `Effect.ensuring` finalizer when `cluster` is `None`, and keeps `collectorOf`'s `scope` (and any non-`PgCluster` services built by `Resources.layer`) open for the entire run even when no `PgCluster` is present.
     - **Unused payload / doc contradiction:** `collectedAround` accepts `templates: ReadonlyArray<DatabaseTemplate>` and discards the elements after checking `Arr.isReadonlyArrayNonEmpty(templates)`, never passing `templates` to `collect`, while `collectedBy`'s docstring claims "every template none of the run's properties declares is dropped".
   - **Concrete change:** Catch only typed failures with `Effect.catch` (never `Interrupt` or `Die`), narrow `collectedBy` to `PgClusterShape`, match `Option` once in `collectedAround`, and close the collector scope immediately on `None`:
     ```ts
     const collectorOf = (
     	config: RunnerConfig,
     	root: string
     ): Effect.Effect<Option.Option<PgClusterShape>, never, NodeServices | Scope.Scope> =>
     	Effect.catch(
     		Effect.map(
     			Layer.build(Resources.layer({ config, root, worker: { index: 0, workers: 1 } })),
     			(built) => Context.getOption(built, PgCluster)
     		),
     		(error) =>
     			Effect.as(
     				Console.error(
     					`toolchain-test: the cluster's services did not build, so it is collected neither before the run nor after it (its stale clones and templates stay): ${failureText(Cause.fail(error))}`
     				),
     				Option.none()
     			)
     	)

     const collectedBy = (
     	cluster: PgClusterShape,
     	when: "before" | "after"
     ): Effect.Effect<void, never, NodeServices> =>
     	Effect.catch(Effect.asVoid(Effect.provideService(collect, PgCluster, cluster)), (error) =>
     		Console.error(
     			`toolchain-test: the cluster was not collected ${when} the run (its stale clones and templates stay): ${failureText(Cause.fail(error))}`
     		)
     	)

     export const collectedAround =
     	(config: RunnerConfig, root: string, hasTemplates: boolean) =>
     	<A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R | NodeServices> =>
     		hasTemplates
     			? Effect.scopedWith((scope) =>
     					Effect.flatMap(Scope.provide(collectorOf(config, root), scope), (cluster) =>
     						Option.match(cluster, {
     							onNone: () => Effect.andThen(Scope.close(scope, Exit.void), effect),
     							onSome: (shape) =>
     								Effect.andThen(
     									collectedBy(shape, "before"),
     									Effect.ensuring(effect, collectedBy(shape, "after"))
     								)
     						})
     					)
     				)
     			: effect
     ```
     (Or, if `collect` is actually intended to drop templates not in `templates`, pass `templates` into `collect` instead of discarding it.)
   - **What it deletes & prevents:** Deletes `Option.match` from `collectedBy`, the no-op finalizer when no cluster exists, and the dead `DatabaseTemplate` list parameter (or fixes the missing plumbing). Makes swallowed cancellation starting a test run after interrupt, and silent masking of defects in collection, impossible.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P4). The catchCause at run.ts:331 and :360 is deliberate best-effort collection (doc :349-352), and an outside interrupt fires again at the next step, so nothing that matters is swallowed. The real defect is collectedAround's templates (:375-387), used only as a non-empty test, and collectedBy's doc ('every template none of the run's properties declares') contradicting resources/collect.ts:228-243, which collects templates no existing checkout claims. Pass whether the run needs the cluster as a boolean and fix the doc. At `vendor/toolchain/packages/testing/src/runner/run.ts:375`.

3. **Fix `tokenPropertyOf` / `replayToken`: forks a live worker pool for missing properties, leaks `Scope.Scope`, parses token labels as CLI module prefixes, and duplicates `PoolSpec` (`packages/testing/src/runner/run.ts`: `tokenPropertyOf`, `replayToken`, `moduleOfArgument`, `servingOf` import)**
   > **Status:** fixed 2fd0f639 — runner/run.ts replayToken parses its label with pointedOf and answers stale before opening anything (a label that is no property identity loads no module), and closes its pool of one worker before it answers, requiring no Scope, its spec poolSpecOf's as runPackage's pools are; witness run.test.ts aReplayHoldsNothingPastItsAnswer
   - **Why it matters:**
     - **Resource-waste & spurious-failure bug:** `tokenPropertyOf` keeps `found` as a 0-or-1 array (`Arr.filter`), then unconditionally calls `openedRuns(...)` and forks a full Node worker child process via `poolOf(...)` *before* checking `Arr.head(found)`. Replaying a stale token for a removed property spawns a worker process (and can fail with `PoolFailed` instead of returning the stale verdict), then discards the pool.
     - **Leaked `Scope.Scope` lifetime:** `replayToken` returns pure data (`{ id, oracle, verdict }`) holding no reference to the pool, yet requires `Scope.Scope` in `R`. Every call inside a wider scope leaves an unreachable worker process, its run needs, and its DB sessions open until the caller's scope ends (contradicting `runPackage`'s own invariant that pools close before returning).
     - **Wrong parser:** Uses `moduleOfArgument(named.id)` (a CLI selection parser that falls back to treating non-identities as module paths) instead of `pointedOf(named.id)`. A malformed label without `#export` imports an arbitrary path and spawns a worker before returning stale.
     - **Duplicate concept:** Repeats the 11-field `PoolSpec` object literal from `runPackage`'s `specOf`, and imports `servingOf` solely because `found` was typed as an array instead of a single `Discovered`.
   - **Concrete change:** Extract one `poolSpecOf` helper shared by `runPackage` and `replayToken`, delete `tokenPropertyOf`, `moduleOfArgument`, and the `servingOf` import, remove `Scope.Scope` from `replayToken`, and narrow via `pointedOf` + `Arr.findFirst` *before* opening resources or forking a pool:
     ```ts
     const poolSpecOf = (
     	root: string,
     	config: RunnerConfig,
     	stack: Stack,
     	coverage: CoverageMode,
     	runs: ReadonlyArray<unknown> // same type as openedRuns's return
     ): Omit<PoolSpec, "places"> => ({
     	entry: WORKER_ENTRY,
     	root,
     	cwd: root,
     	env: workerEnvironmentOf(config.environment, process.env),
     	compile: sharedStore,
     	execArgv: flagsOf(stack),
     	served: Option.none(),
     	coverage,
     	runs,
     	stall: needStallMillis,
     	bounding: "summed"
     })

     const staleReplay = (id: string, why: string, token: string) => ({
     	id,
     	oracle: { kind: "unstated" } as const,
     	verdict: {
     		kind: "failed",
     		finding: { kind: "stale", phase: "replayed", where: "the token", why, token }
     	} as const
     })

     export const replayToken = (
     	root: string,
     	id: string,
     	token: string
     ): Effect.Effect<
     	Readonly<{ id: string; oracle: Oracle; verdict: Verdict }>,
     	LoadFailed | PoolFailed,
     	NodeServices
     > =>
     	Effect.gen(function* () {
     		const named = runOfLabel(id)
     		const pointed = pointedOf(named.id)
     		if (Option.isNone(pointed)) {
     			return staleReplay(id, `${id} is not a property identity`, token)
     		}
     		const config = yield* configOf(root)
     		const loaded = yield* discover(root, [pointed.value.module])
     		const match = Arr.findFirst(loaded, (discovered) => discovered.id === named.id)
     		if (Option.isNone(match)) {
     			return staleReplay(id, `${id} names no property of ${pointed.value.module}`, token)
     		}
     		const { property } = match.value
     		const verdict = yield* Effect.scoped(
     			Effect.gen(function* () {
     				const values = yield* openedRuns(
     					runNeedsOf([property.needs]),
     					root,
     					needStallMillis
     				)
     				const pool = yield* poolOf({
     					...poolSpecOf(root, config, named.stack, property.coverage, values),
     					places: placesOf(widthOf(1))
     				})
     				return yield* property.replay(
     					{
     						id,
     						seed: 0,
     						limits: runnerLimits,
     						evaluator: pool.evaluator,
     						reach: "full",
     						bestSoFar: (best: string) => Console.log(bestSoFarLineOf(id, best))
     					},
     					token
     				)
     			})
     		)
     		return { id, oracle: property.oracle, verdict }
     	})
     ```
   - **What it deletes & prevents:** Deletes `tokenPropertyOf`, `moduleOfArgument`, the `servingOf` import, `Scope.Scope` from `replayToken`, the redundant `PoolSpec` literal, and the `{ module, found: Option<...> }` product type. Makes spawning an unused worker on missing/malformed properties, leaking replay workers past `replayToken`, and drift between run and replay `PoolSpec`s impossible.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). run.ts:585-635 opens the run needs and forks a worker pool before testing `found`, so a stale token spawns a worker only to report that nothing matches; it resolves the label through moduleOfArgument (:270), duplicates specOf's PoolSpec (:461-473), and replayToken keeps Scope in R. Check for the property first and share one pool-spec helper. At `vendor/toolchain/packages/testing/src/runner/run.ts:585`.

4. **Fix `SeedText` / `givenSeed` accepting out-of-range (>32-bit) decimal seeds and parse into a branded `Seed` (`packages/testing/src/runner/run.ts`: `SeedText`, `givenSeed`, `drawnSeed`, `RunRequest.seedOf`)**
   > **Status:** fixed 59042a9c — runner/run.ts: TEST_SEED decodes through SeedText into Seed, a branded 32-bit Int (0..0xffff_ffff), so a decimal past 32 bits is refused as a text outside the grammar is; RunRequest and RunKeying hand out Seeds; witness run.test.ts aSeedTextNamesAThirtyTwoBitSeed
   - **Why it matters:**
     - **Real parsing bug:** `SeedText` checks `^(0x[0-9a-fA-F]{1,8}|[0-9]{1,10})$`, which accepts every decimal from `4_294_967_296` through `9_999_999_999` — more than twice `0xffff_ffff`, violating the stated "32-bit run seed" contract.
     - **Violates Parse, Don't Validate & Brand What Is Distinct (SKILL #2, #4):** `givenSeed` validates a string by regex, discards the proof, converts via bare `Number`, and hands out unbranded `number`s (`RunRequest.seedOf: (id: PropertyId) => number`), allowing negative numbers, floats, `NaN`, or >32-bit values anywhere a seed is expected.
   - **Concrete change:** Define a branded uint32 `Seed` schema and parse `TEST_SEED` directly from text into `Seed` (checking both syntax and `[0, 0xffff_ffff]` in one boundary schema):
     ```ts
     export const Seed = Schema.Finite.check(
     	Schema.isInt(),
     	Schema.isBetween({ minimum: 0, maximum: 0xffff_ffff })
     ).pipe(Schema.brand("Seed"))
     export type Seed = typeof Seed.Type

     const SeedText = Schema.String.check(Schema.isPattern(regex("^(0x[0-9a-fA-F]{1,8}|[0-9]{1,10})$")))

     const decodeSeedText = (text: string): Effect.Effect<Seed, Schema.SchemaError> =>
     	Effect.flatMap(Schema.decodeEffect(SeedText)(text), (valid) =>
     		Schema.decodeEffect(Seed)(Number(valid))
     	)

     export const givenSeed: Effect.Effect<
     	Option.Option<Seed>,
     	Config.ConfigError | Schema.SchemaError
     > = Effect.flatMap(Config.option(Config.String("TEST_SEED")), (given) =>
     	Effect.transposeOption(Option.map(given, decodeSeedText))
     )

     export const drawnSeed: Effect.Effect<Seed> = Effect.map(
     	Random.nextIntBetween(0, 0xffff_ffff),
     	Seed.makeUnsafe
     )
     ```
     Update `RunRequest.seedOf` to `(id: PropertyId) => Seed` (and `SearchRun.seed` to `Seed`).
   - **What it deletes & prevents:** Deletes the unverified `Number` coercion returning an unbranded `number`. Makes `TEST_SEED=5000000000` (and negative, float, or `NaN` seeds) impossible to pass downstream.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). run.ts:389 SeedText admits decimals up to 9,999,999,999, past 0xffffffff, the seed space the streams take. Parse TEST_SEED into a branded uint32 seed at the boundary and refuse the rest. At `vendor/toolchain/packages/testing/src/runner/run.ts:389`.

5. **Fix `reaches` path-prefix bug, fail fast before `discover` in `namedIn`, preserve non-emptiness, and attach `stack` directly on `Loaded` properties (`packages/testing/src/runner/run.ts`: `Argument`, `argumentOf`, `reaches`, `names`, `unnamedOf`, `namedIn`, `Loaded`, `loadPackage`)**
   > **Status:** wrong — reaches matches by raw prefix as documented (RunRequest's doc: a module argument is a module path or a directory of them, a prefix of a module's path); a loose prefix only selects more modules
   - **Why it matters:**
     - **Real matching bug:** `reaches` implements "a module path or a directory of them" as raw `Str.startsWith(argument.text)(module)`. Consequently: (a) `""` matches *every* included module instead of being refused; (b) `src/runner/load` matches `src/runner/loads.test.ts` and `src/runner/run` matches `src/runner/runs.test.ts` (both sibling pairs exist in this directory); (c) directory `src/run` matches `src/runner/...`. Contrast with `names` five lines below, which already enforces the `/` segment boundary for families.
     - **Wasted module imports on invalid arguments:** `namedIn` runs `discover(...)` (importing every module reached by valid arguments) *before* checking whether another argument matches nothing in `included`, and `loadPackage` runs `matchedBy(root, config.smallStack)` before rejecting bad arguments.
     - **Discarded proof & unreachable branch:** `namedIn` proves every argument in `named: NonEmptyReadonlyArray<Argument>` matches at least one discovered property, yet widens its return to `ReadonlyArray<Discovered>`, forcing `loadPackage` to re-check `!Arr.isReadonlyArrayNonEmpty(discovered)` with an error message (`"the runner config's include holds no property..."`) that makes no sense for `namedIn`.
     - **Non-exhaustive conditionals & closure side-table (SKILL #1, #6):** `reaches`, `names`, and `unnamedOf` branch on `argument.kind === "modules" ? ... : ...` instead of exhaustive `switch`, `"identity"` duplicates `text: string` beside `pointed: Pointed`, and `Loaded` returns a closure `stackOf: (found: Discovered) => Stack` over a `Set` instead of placing `stack: Stack` directly on each discovered property.
   - **Concrete change:** Parse `Argument` with segment-boundary semantics, dispatch with exhaustive `switch`, reject unincluded arguments before `discover`, return `NonEmptyReadonlyArray<Discovered>` from `namedIn`, and store `stack` directly on each loaded entry:
     ```ts
     type Argument =
     	| Readonly<{ kind: "directory"; text: string; prefix: string }>
     	| Readonly<{ kind: "path"; text: string }>
     	| Readonly<{ kind: "identity"; text: string; pointed: Pointed }>

     const argumentOf = (text: string): Argument =>
     	Option.match(pointedOf(text), {
     		onSome: (pointed): Argument => ({ kind: "identity", text, pointed }),
     		onNone: (): Argument =>
     			Str.endsWith("/")(text)
     				? { kind: "directory", text, prefix: text }
     				: { kind: "path", text }
     	})

     const reaches = (argument: Argument, module: string): boolean => {
     	switch (argument.kind) {
     		case "directory":
     			return argument.prefix !== "/" && Str.startsWith(argument.prefix)(module)
     		case "path":
     			return argument.text !== "" && (module === argument.text || Str.startsWith(`${argument.text}/`)(module))
     		case "identity":
     			return module === argument.pointed.module
     	}
     }
     ```
     In `namedIn`:
     1. Reject any `argument` with `!Arr.some(included, (m) => reaches(argument, m))` *before* calling `discover`.
     2. Run `discover` only on reached modules, check missing exports with exhaustive `switch (argument.kind)`, and narrow the filtered properties to `Arr.NonEmptyReadonlyArray<Discovered>` (returning it directly, moving the empty-include `LoadFailed` exclusively into the unselected `discover(root, modules)` branch).
     In `Loaded` / `loadPackage`:
     ```ts
     type LoadedProperty = Readonly<{ found: Discovered; stack: Stack }>
     type Loaded = Readonly<{
     	config: RunnerConfig
     	properties: Arr.NonEmptyReadonlyArray<LoadedProperty>
     }>
     ```
     Run `matchedBy(root, config.smallStack)` concurrently with `discover` (after unincluded arguments are validated) and map `stack` directly onto each entry.
   - **What it deletes & prevents:** Deletes `Loaded.stackOf`, the immediate `Arr.map(discovered, ...)` remapping in `runPackage`, the redundant empty check on the `namedIn` path, and raw prefix matching. Makes accidental cross-module prefix runs (`run` matching `runs.test.ts`, `""` running everything) and wasted full-package imports on typoed CLI args impossible.

> **Verdict: REJECTED**. run.ts:197 reaches matches by raw prefix as documented: RunRequest's doc (run.ts:136) defines a module argument as a module path or 'a directory of them (a prefix of a module's path)', and the effect of a loose prefix is only selecting more properties, never fewer. The other parts (failing before discover in namedIn, keeping non-emptiness, stack on Loaded) are cleanups of an error path with no wrong answer. At `vendor/toolchain/packages/testing/src/runner/run.ts:197`.

6. **Eliminate the string-keyed `pools` Map, impossible `PoolFailed` check, dead `: []` branch, $O(K \cdot N)$ counting, triple `conductOf` calls, and sequential pool forking in `runPackage` (`packages/testing/src/runner/run.ts`: `runPackage`, `Workers`, `labelOfWorkers`, `placesShared`)**
   > **Status:** fixed 286d47e5 — runner/run.ts runPackage asks each conduct once, groups runs by Workers in one pass keeping non-emptiness (kindsOf), forks the kinds' pools concurrently and gives each run its pool and spec; the pools Map, its "no pool was forked" PoolFailed arm, the `: []` arm and the K·N count are gone; no red (poolOf boots no worker before a unit is queued), calls.test.ts and 5 more green, a new kill at the attachment
   - **Why it matters:**
     - **Impossible state made representable (SKILL #1, #2, #3):** Forked pools are stored in `pools = new Map<string, Pool>()` keyed by serialized string `labelOfWorkers(kind)`, forcing `pools.get(...)` → `Option.fromUndefinedOr` → `Effect.fromOption` → `PoolFailed.make({ message: "no pool was forked for ${label}" })`.
     - **Lost non-empty proof & dead branch:** Passing `discovered: NonEmptyReadonlyArray<Discovered>` through `new Map` + `Arr.fromIterable` throws away non-emptiness and forces an unreachable `: []` branch on `Arr.isReadonlyArrayNonEmpty(weighed)`.
     - **Repeated side-effect / non-determinism hazard & quadratic loop:** `request.conductOf(found.id)` is called *three times* per property (in `kinds`, in `weighed`, and inside `Effect.forEach`); if `conductOf` ever changes between calls, the third lookup fails with `"no pool was forked"`. `weighed` also scans all `runs` per kind ($O(K \cdot N)$).
     - **Performance bug (serialized pool startup):** `for (const [...] of Arr.zip(weighed, shared)) { const pool = yield* poolOf(...) }` forks distinct `(stack, coverage, conduct)` pools **sequentially**, multiplying cold Node worker spawn + handshake latency by the number of worker kinds $K$.
   - **Concrete change:** Compute each property's `kind` once, group in a single $O(N)$ pass preserving `NonEmptyReadonlyArray`, pair items directly inside `placesShared` (`<A>(total: Width, items: NonEmptyReadonlyArray<A>, weight: (a: A) => number) => NonEmptyReadonlyArray<readonly [A, Places]>`), fork pools concurrently, and attach `pool` and `spec` directly to each run:
     ```ts
     type PlannedRun = Readonly<{
     	index: number
     	found: Discovered
     	stack: Stack
     	label: string
     	kind: Workers
     }>

     type WorkerGroup = Readonly<{
     	kind: Workers
     	runs: Arr.NonEmptyReadonlyArray<PlannedRun>
     }>

     const groupByWorkers = (
     	planned: Arr.NonEmptyReadonlyArray<PlannedRun>
     ): Arr.NonEmptyReadonlyArray<WorkerGroup> => {
     	const [first, ...rest] = planned
     	const head: { kind: Workers; runs: [PlannedRun, ...PlannedRun[]] } = {
     		kind: first.kind,
     		runs: [first]
     	}
     	const groups: [typeof head, ...Array<typeof head>] = [head]
     	const byKey = new Map<string, typeof head>([[labelOfWorkers(first.kind), head]])
     	for (const run of rest) {
     		const key = labelOfWorkers(run.kind)
     		const existing = byKey.get(key)
     		if (existing !== undefined) {
     			existing.runs.push(run)
     		} else {
     			const group: typeof head = { kind: run.kind, runs: [run] }
     			byKey.set(key, group)
     			groups.push(group)
     		}
     	}
     	return groups
     }
     ```
     Then in `runPackage`:
     ```ts
     const planned = Arr.map(loaded, ({ found, stack }, index): PlannedRun => ({
     	index,
     	found,
     	stack,
     	label: labelOf(found.id, stack),
     	kind: workersOf(stack, found, request.conductOf(found.id))
     }))
     const groups = groupByWorkers(planned)
     const paired = placesShared(runWorkers(planned.length), groups, (group) => group.runs.length)
     const forked = yield* Effect.forEach(
     	paired,
     	([group, places]) => {
     		const [stack, coverage] = group.kind
     		const spec = poolSpecOf(request.root, config, stack, coverage, values)
     		return Effect.map(poolOf({ ...spec, places }), (pool) => ({ ...group, spec, pool }))
     	},
     	{ concurrency: "unbounded" }
     )
     const assigned = Arr.sortWith(
     	Arr.flatMap(forked, ({ spec, pool, runs }) =>
     		Arr.map(runs, (run) => ({ ...run, spec, pool }))
     	),
     	(run) => run.index,
     	Order.Number
     )
     ```
   - **What it deletes & prevents:** Deletes `kinds`, `weighed`, `pools`, the `: []` fallback, `Arr.zip`, the 2nd and 3rd calls to `request.conductOf`, the $O(K \cdot N)$ filter, and the impossible `PoolFailed.make({ message: "no pool was forked for ${label}" })` check. Cuts multi-pool startup latency from $O(K)$ to $O(1)$ and makes a missing pool or `zip` length mismatch unrepresentable at compile time.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). run.ts:439-489 keys pools by label string with an impossible 'no pool was forked' PoolFailed arm, calls workersOf/conductOf three times per property, counts with an O(K*N) scan and forks pools one after another. Compute each property's worker kind once, group by it, fork the pools concurrently, and attach each run its pool directly. At `vendor/toolchain/packages/testing/src/runner/run.ts:439`.

7. **Fix $O(N^2)$ per-property `pool.usage` snapshot and scan inside `runPackage` (`packages/testing/src/runner/run.ts`: `runPackage`)**
   > **Status:** fixed 14be2447 — runner/pool.ts Pool.timeline(label), a keyed lookup of the pool's by-label usage, replaces runPackage's per-property usage snapshot, filter and reduce (quadratic in a pool's properties); witness 8eca0a0e run.test.ts aRunLooksEachTimelineUpOnce counts calls in the run's process at 1 and 4 properties on one pool (n lookups, one read of the whole usage), red with the snapshot back
   - **Why it matters:**
     - **Performance bug (Settled rule: "a cost above its first-principles bound (a performance bug is a bug)"):** Inside `Effect.forEach(runs, ...)`, every property completion calls `yield* pool.usage` (materializing the entire pool's usage across all workers and all $N$ properties) and scans all of `usage.properties` with `Arr.filter(..., (one) => one.label === label)` + `Arr.reduce`. Across $N$ properties in a pool, this does $\Omega(N^2)$ work (and $\Omega(N^2 \cdot W)$ with per-worker property entries), plus fetches `pool.usage` a final time per pool after the loop.
     - **Leaked internal representation:** `Pool` already exposes keyed per-label methods (`pool.retire(label)`, `pool.observed(label)`), yet forces `run.ts` to know how to sum multiple raw `usage.properties` records per label via `unused`, `summed`, and `timelineOf`.
   - **Concrete change:** Add a keyed `pool.timeline(label): Effect.Effect<Timeline>` to `Pool` (indexed by `label` inside the pool, parallel to `pool.observed(label)`), and replace lines 389–395 with:
     ```ts
     const timeline = yield* pool.timeline(label)
     const observed = yield* pool.observed(label)
     ```
   - **What it deletes & prevents:** Deletes the per-property `pool.usage` call, `Arr.filter`, `Arr.reduce`, and the `unused`, `summed`, and `timelineOf` imports from `run.ts`. Lowers per-run timeline collection from $\Omega(N^2)$ to $O(N)$ and keeps usage aggregation owned by one module.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). run.ts:502 calls pool.usage once per property, which materializes every property's usage (pool.ts:1557), then filters and reduces it, so N properties cost O(N^2). Add a keyed pool.timeline(label) lookup or take one snapshot after the run. At `vendor/toolchain/packages/testing/src/runner/run.ts:502`.

8. **Fix `process.cpuUsage()` missing its baseline in `runPackage` (`packages/testing/src/runner/run.ts`: `runPackage`)**
   > **Status:** wrong — runPackage's opening process.cpuUsage() reading is the baseline `opened` is measured against, and `parent` is the parent process's cumulative CPU by design (runner/usage.ts: loading and discovery included)
   - **Why it matters:** **Real accounting bug.** Line 430 calls `process.cpuUsage()` with *no baseline argument*, unlike `opening`/`opened`, `pooling`/`pooled`, and `runTimed`/`ran` in the same function. That returns cumulative Node CPU time since process startup rather than this run's parent CPU cost. Whenever `runPackage` runs after prior work in the same process (closure/cache hashing before a cached run, or multiple `runPackage` calls inside an in-process test suite such as `budget.test.ts`), `RunOutcome.usage.parent` is contaminated by all earlier CPU and grows monotonically across runs, breaking both the `RunOutcome` contract and hot-path CPU budget checks.
   - **Concrete change:** Capture the baseline at entry to `runPackage` right beside `stopwatch`:
     ```ts
     const runTimed = yield* stopwatch
     const started = yield* Effect.sync(() => process.cpuUsage())
     ...
     const parent = yield* Effect.sync(() => process.cpuUsage(started))
     ```
   - **What it deletes & prevents:** Eliminates cross-run and pre-run CPU leakage into `RunOutcome.usage.parent`.

> **Verdict: REJECTED**. run.ts:430 takes process.cpuUsage() as the baseline that `opened` (:436) is measured against, so it has one. `parent` (:558) is the parent process's cumulative CPU by design (usage.ts:15 and :191: loading and discovery are included). At `vendor/toolchain/packages/testing/src/runner/run.ts:430`.

9. **Make `searchedPassed` exhaustive on `Verdict` and match the single-stack invariant (`packages/testing/src/runner/run.ts`: `searchedPassed`)**
   > **Status:** fixed fcd079d3 — runner/protocol.ts verdictPassed reads passingVerdicts, a Readonly<Record<Verdict kind, boolean>>, so a kind added to Verdict does not compile until it says whether it passes; run.ts passedRunOf finds a property's one run and keeps it only if its search passed (searchedPassed, its list filter and `!== "failed"` gone); witness reuse.test.ts aRunAnswersFromItsKeyAlone, change "nothing, a property that fails"
   - **Why it matters:**
     - **Missed-variant bug class (SKILL #6):** `ran.verdict.kind !== "failed"` is a negative discriminant check. Adding any non-`"failed"` `Verdict` variant (e.g., `"timedOut"`, `"inconclusive"`, `"aborted"`, `"skipped"`) silently evaluates to `true` (passed) without a compile error.
     - **Doc-code contradiction & wasted allocation:** Its docstring says "(on every stack it ran on)" and the body allocates a filtered array `runs` + checks `isReadonlyArrayNonEmpty` + `Arr.every`, contradicting `Loaded` ("and the one stack each runs on") and `runPackage` (which maps each discovered `PropertyId` 1-to-1 to a single `Stack`).
   - **Concrete change:** Own an exhaustive `verdictPassed(verdict: Verdict): boolean` (a `switch (verdict.kind)` covering every arm with no `default`, ending in `never`) beside `Verdict` in `#runner/protocol.ts`, and replace `searchedPassed`:
     ```ts
     /** Whether the property ran and passed its search. */
     export const searchedPassed = (outcome: RunOutcome, id: PropertyId): boolean =>
     	Option.match(
     		Arr.findFirst(outcome.properties, (ran) => ran.id === id),
     		{
     			onNone: () => false,
     			onSome: (ran) => verdictPassed(ran.verdict)
     		}
     	)
     ```
   - **What it deletes & prevents:** Deletes the intermediate `Arr.filter` allocation, the stale multi-stack assumption, and the negative `!== "failed"` check. Makes silently passing a newly added non-passing `Verdict` variant a compile error.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). run.ts:115-120 counts any verdict but 'failed' as passed over Verdict's explored, exhausted, replayed and failed (protocol.ts:795), and it gates caching through answersForItsKey (affected.ts:912-918). A new verdict kind would be cached as a pass silently; switch on the kind exhaustively. At `vendor/toolchain/packages/testing/src/runner/run.ts:115`.

10. **Collapse `RunOutcome`'s three parallel worker arrays into one per-worker record, brand `RunLabel`, and remove redundant `PropertyRun.label` (`packages/testing/src/runner/run.ts`: `RunOutcome`, `PropertyRun`, `replayToken`)**
    > **Status:** fixed c7aafaaf — runner/pool.ts WorkerRun { cases, held } per worker place makes RunOutcome.workers one record array (RunOutcome.held and PropertyRun.label gone; cli.ts and usage.ts derive labelOf(id, stack)); runner/stack.ts RunLabel, a brand only labelOf makes, types replayToken and Replayed.label; usage.workers stays apart, being per process (replacements included), not per place, so it was never parallel; tsc refuses a bare string label
    - **Why it matters:**
      - **Parallel arrays admit misaligned states (SKILL #1, #7):** `RunOutcome` splits per-worker statistics across `workers: ReadonlyArray<number>` (cases), `held: ReadonlyArray<number>` (modules held), and `usage.workers` (CPU), gathered via three separate `Effect.forEach` traversals over `pools.values()` and flattened independently. Nothing in the types enforces equal lengths or matching worker indices across the three arrays.
      - **Redundant derived field + unbranded id/label conflation (SKILL #1, #4):** `PropertyRun` stores `id: PropertyId`, `stack: Stack`, and `label: string` (`labelOf(id, stack)`), allowing `label !== labelOf(id, stack)`. Worse, `replayToken(root, id: string, token)` accepts a *label* (`<id>` or `<id>@small-stack`) under the parameter name `id: string`, so passing a bare `PropertyId` for a small-stack property compiles silently and replays on the default stack.
    - **Concrete change:**
      - Replace `RunOutcome.workers`, `RunOutcome.held`, and `RunUsage.workers` with one per-worker record `WorkerOutcome = Readonly<{ cases: number; held: number; usage: WorkerUsage }>` returned by a single `pool.workers` query per pool (collapsing the three sequential `Effect.forEach` loops at the end of `runPackage` into one).
      - Mint a nominal brand `RunLabel` exclusively in `labelOf(id: PropertyId, stack: Stack): RunLabel` (in `#runner/stack.ts`), remove the redundant `label` field from `PropertyRun` (callers derive it via `labelOf(run.id, run.stack)`), and rename/type `replayToken`'s parameter as `label: RunLabel` (parsed at the CLI boundary via `runOfLabel`).
    - **What it deletes & prevents:** Deletes two parallel arrays from `RunOutcome`, two pool-collection loops in `runPackage`, and the redundant `PropertyRun.label` field. Makes mismatched worker stat arrays, `label` drifting from `(id, stack)`, and silently replaying a small-stack property on the default stack due to a `PropertyId`/`RunLabel` mixup unrepresentable.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). run.ts:97-104 keeps per-worker facts in parallel arrays indexed alike, and PropertyRun.label (:80-90) is derivable from its stack and workers. Fold each worker's facts into one record and derive the label; a cleanup with no wrong answer today. At `vendor/toolchain/packages/testing/src/runner/run.ts:97`.
