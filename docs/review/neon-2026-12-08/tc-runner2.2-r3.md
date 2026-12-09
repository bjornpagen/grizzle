# Neon review: the toolchain's test runner: cases, run, search, closure, affected (call 2 of 2)

Call `tc-runner2.2-r3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/testing/src/runner/affected.ts`

## Findings (verbatim)

1. **`packages/testing/src/runner/affected.ts` (`verified`, `runKeyingAt`, `recorded`, `Weighing`, module docstring, `derivedSeedOf` docstring): `verified` skips `traceStands`, letting stale database and runtime-reading verdicts pass the gate; docs contradict the code on PostgreSQL**
   - **Why it matters:** Per `CONTRIBUTING.md`, PostgreSQL's installation and `postgres@.service` digest is *not* in `VerdictKey` — it lives solely in a pass's trace, alongside every runtime file/directory/child-process read, and must be checked whenever a key is read. `runKeyingAt` calls `traceStands(lookup, placed.file)`, but `verified` only calls `weighing.cache.passed(one.key)` and never reads traces at all. Because database properties are `verified`'s primary consumer, a PostgreSQL upgrade, changed fixture/prelude/catalog, or missing/corrupt trace file silently passes `verified` even though `toolchain-test run` rejects the cached pass. The root cause is representational: `Weighing` leaks raw `cache: VerdictCache`, `verdicts: string`, and `digest` separately, forcing callers to stitch `verdictFileOf` and `traces.ts` onto `VerdictCache` by hand. Separately, `affected.ts`'s module doc and `derivedSeedOf`'s doc still claim PostgreSQL is in `grounds.ts` and moves the derived seed, contradicting both `searchKeyOf` (`VerdictKey` has no PostgreSQL field) and `CONTRIBUTING.md`.
   - **Concrete change:** Encapsulate search verdict reads and writes (verdict record + trace together, with one shared `TraceLookup`) in one `SearchVerdicts` value created inside `affected.ts`, and route both `runKeyingAt` and `verified` through it:
     ```ts
     type SearchVerdicts = Readonly<{
     	stands: (
     		id: PropertyId,
     		key: VerdictKey
     	) => Effect.Effect<boolean, VerdictCacheUnusable, FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner>
     	record: (
     		due: ReadonlyArray<SearchWeighed>,
     		outcome: RunOutcome,
     		began: number
     	) => Effect.Effect<void, VerdictCacheUnusable, FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner>
     }>
     ```
     Inside `stands`, run `cache.passed(key)`, and when `true` verify `traceStands(lookup, placed.file)`, handling `VerdictCorrupt` in one place. In `verified`, construct one `SearchVerdicts` (one shared `TraceLookup`) for the repository across root and nested runners instead of calling `weighing.cache.passed` directly. Update the module docstring and `derivedSeedOf` docstring to state that PostgreSQL is checked via traces, not `VerdictKey`.
   - **What it deletes and prevents:** Deletes `verdicts: string` and `digest` from `Weighing`, deletes the duplicated `cache.passed` + `VerdictCorrupt` handling in `runKeyingAt` and `verified`, and makes checking a search verdict without verifying its trace impossible to write.

2. **`packages/testing/src/runner/affected.ts` (`Weighing`, `Weighed`, `weighingOf`, `modulesWeighedOf`, `editOfKill`, `editVerdictsOf`, `killVerdictsOf`, `verdictsAt`, `verified`): one kitchen-sink weigher wastes 1,000+ file reads and 2,000+ AST parses on every `run` and `verified`, re-hashes the whole toolchain per nested runner in `verified`, and does O(P) scans + redundant `jointClosureOf` hashes per kill/mutant**
   - **Why it matters:** A performance regression / cost above first-principles bound is a bug, and collapsing two genuinely different operations into one struct violates Brooks's limit and representation-first:
     - `runKeyingAt` and `verified` never read `killEdits` or `keyUnder`, yet `weighingOf` calls `editOfKill` for every kill of every discovered property (reading each target file, decoding UTF-8, applying the kill, and running `editOf` — SHA-256 hashing and AST-parsing both `own` and `mutated` — over 2,000 parses on grizzle's 1,017+ kills, all discarded).
     - `verdictsAt` (`kills`/`mutate`/`census`) never reads search keys, seeds, or notes, yet `weighingOf` computes `searchKeyOf` (`derivedSeedOf` JSON + SHA-256 per property) and initializes `notesAt`.
     - `verified` calls `weighingOf` inside `Effect.forEach(["", ...nested], ...)`, re-running `git config remote.origin.url`, rebuilding `moduleSyntax` + `layerDigest`, creating a fresh `workingTree`, re-running `runnerRootsOf`, and re-hashing every file of the runner package (`keyGroundsOf`) once per nested runner.
     - `modulesWeighedOf` reads every `edited` file's bytes via `tree.read(path)` and discards them (`Option.as(bytes, path)`), so `editOfKill` reads and decodes each file again once per kill.
     - `editVerdictsOf` and `killVerdictsOf` linearly scan `weighed.weighed` (`Arr.findFirst`, O(P)) on every `red`, `record`, and `killEdit`, and `keyUnder` recomputes `jointClosureOf([one.closure, file])` from scratch on every read and every record (twice per kill and twice per operator mutant targeting the same `(module, file)` pair).
   - **Concrete change:** Split `weighingOf` into a repository-level context built once per command plus two lean weighers with indexed maps:
     ```ts
     type RepoContext = Readonly<{
     	repository: string
     	home: string
     	tree: Files
     	runnerRoots: ReadonlyArray<RepoPath>
     }>

     type SearchWeighed = Readonly<{
     	found: Discovered
     	closure: Closure
     	key: VerdictKey
     	seed: number
     }>

     type EditWeighing = Readonly<{
     	cache: VerdictCache
     	closures: ReadonlyMap<PropertyId, Closure>
     	editedClosure: (file: RepoPath) => Option.Option<Closure>
     	jointHash: (searched: Closure, edited: Closure) => Effect.Effect<ClosureHash>
     	killEdits: ReadonlyMap<PropertyId, ReadonlyMap<KillKey, Edit>>
     }>
     ```
     - `repoContextOf(repository)` runs `identityOf`, `workingTree`, and `runnerRootsOf` once (shared across all nested runners in `verified`, and `keyGroundsOf` memoized by config conditions/environment).
     - `searchWeighingOf` hashes only test modules + runner/config roots and computes `SearchWeighed` (zero `editOfKill`, zero `edited` reads). `notesAt` is initialized only by `runKeyingAt`, not `verified`.
     - `editWeighingOf` keeps the `ReadonlyMap<RepoPath, string>` decoded from the single `tree.read` per distinct `edited` path to compute `editOfKill`, indexes closures by `PropertyId` in a `ReadonlyMap`, and memoizes `jointClosureOf([searched, edited])` in a `Map<string, ClosureHash>` keyed by `${searched.hash}\0${edited.hash}`. Branch once on `Option` when constructing `EditVerdicts` / `KillVerdicts` instead of capturing `Option<Weighing>` inside every method.
   - **What it deletes and prevents:** Deletes `Weighing`, `Weighed`, all `editOfKill` work from `run` and `verified`, all `searchKeyOf` and `notesAt` work from `verdictsAt`, per-runner repo/toolchain re-hashing in `verified`, duplicate `tree.read`s for edited files, `Option` checks on every `red`/`record` call, and O(P) scans + repeated `jointClosureOf` recomputations.

3. **`packages/testing/src/runner/affected.ts` (`recorded`, `answersForItsKey`): collapsing 4 distinct property run fates into `kept.has(record)` deletes cache entries for unrun properties and destroys other checkouts' valid passes when a trace file changes mid-run**
   - **Why it matters:** `recorded` treats every `due` property where `!kept.has(each.record)` as a failure and runs `weighing.cache.record(key, "failed")` + `tracesRemoved(each.record)`. That causes two bugs:
     1. If a `due` property did not run in `outcome` (`each.runs` is empty — a case `notes.kept` explicitly guards against), `recorded` actively deletes any verdict and traces another lane wrote for that key.
     2. If a `due` property **passed cleanly** (`answersForItsKey` is true) but a file in its trace changed while it ran (`changed.has(each.record)`), `recorded` logs `"its pass is not kept, since ... changed while it ran"` and then deletes the verdict record and *all* traces at that key — wiping out valid passes recorded by other checkouts, violating `CONTRIBUTING.md` (`"a failure removes only the pass under its own key"`).
     Additionally, `recorded` linearly filters `outcome.properties` twice per `due` property (once for `placed.runs`, again inside `answersForItsKey`).
   - **Concrete change:** Group `outcome.properties` by `PropertyId` once in a `Map`, pass only cleanly-passed properties to `tracesWritten`, and classify each `due` property into a 4-arm sum dispatched exhaustively:
     ```ts
     type RecordFate =
     	| Readonly<{ kind: "unrun" }>
     	| Readonly<{ kind: "failed"; runs: Arr.NonEmptyReadonlyArray<Observed> }>
     	| Readonly<{ kind: "traceChanged"; runs: Arr.NonEmptyReadonlyArray<Observed>; path: string }>
     	| Readonly<{ kind: "kept"; runs: Arr.NonEmptyReadonlyArray<Observed> }>
     ```
     - `"unrun"`: do nothing (touch neither cache nor notes).
     - `"failed"` (search failed or any run had `Option.isSome(obs.unclean)`): `cache.record(key, "failed")` then `tracesRemoved(record)`, and update notes.
     - `"traceChanged"`: log why this run's pass is not kept, touch neither existing verdict nor other traces, and update notes.
     - `"kept"`: `cache.record(key, "passed")` and update notes.
   - **What it deletes and prevents:** Deletes `answersForItsKey`, the duplicate `outcome.properties` scan, and the `if (!Arr.isReadonlyArrayNonEmpty(seen)) return` guard in `notes.kept` (narrowing `seen` to `NonEmptyReadonlyArray<Observed>`). Makes wiping out unrun or mid-run-changed passes impossible.

4. **`packages/testing/src/runner/affected.ts` (`killVerdictsOf`, `withKills`): matching kills by JS object reference identity (`own === kill`) silently drops cache hits and recorded verdicts on value-equal `Kill` objects; `withKills` manually duplicates all 12 fields of `Property`**
   - **Why it matters:** `killEdit` looks up a kill's precomputed `Edit` via `Arr.findFirst(one.killEdits, ([own]) => own === kill)`. Nothing in `KillVerdicts.split` or `KillVerdicts.record` guarantees object identity with the `Kill` instances passed to `verdictsAt`. Any kill reconstructed, cloned, or round-tripped across IPC fails `own === kill`, causing `split` to silently re-judge cached kills and `record` to silently drop newly judged verdicts without caching them. Separately, `withKills` copies 12 named fields of `Property` by hand in `affected.ts`, so adding a field to `Property` silently drops it or breaks an unrelated module.
   - **Concrete change:**
     - Brand a structural value key for a kill (from its natural key: file, original, replacement) and index precomputed edits in `ReadonlyMap<PropertyId, ReadonlyMap<KillKey, Edit>>`:
       ```ts
       type KillKey = string & Brand.Brand<"KillKey">
       const killKeyOf = (kill: Kill): KillKey =>
       	Brand.nominal<KillKey>()(JSON.stringify([kill.file, kill.original, kill.replacement]))
       ```
     - Delete `withKills` from `affected.ts`: either move `withKills` onto `Property` in `#property.ts` (the owner of `Property`'s fields) or have `KillVerdicts.split` return `fresh: ReadonlyArray<Readonly<{ subject: S; kills: Arr.NonEmptyReadonlyArray<Kill> }>>` so `Property` is never cloned at all.
   - **What it deletes and prevents:** Deletes the `one.killEdits` tuple array, deletes `own === kill` reference matching and its O(K) linear scan, deletes the 12-field `Property` copy in `affected.ts`, and makes silent cache misses / dropped records on structurally equal `Kill` values impossible.

5. **`packages/testing/src/runner/affected.ts` (`NOTED`, `Noted`, `conductSeen`, `notesAt`) and `CONTRIBUTING.md`: storing one 4-state conduct across 3 separate directories admits illegal multi-note states, concurrent races, 3x I/O & hashing, and an uncoupled `conductSeen` / `observation` re-scan**
   - **Why it matters:** Encoding a single property's conduct (`"clean" | "reading" | "spawning" | "observing"`) as file presence across 3 directories (`<home>/observing/<hash>`, `<home>/spawning/<hash>`, `<home>/reading/<hash>`) represents 4 states with 3 independent booleans (8 states). The comment on `NOTED` (`"a property noted under more than one is the first's"`) admits the illegal state exists. Concurrent runs updating the same property race across separate write + unlink syscalls (capable of leaving two notes or deleting both), and every `"clean"` property still runs 3 SHA-256 hashes + 3 `fs.remove` syscalls per run. In addition, `conductSeen` discards the `Observation` it finds, forcing `notesAt.kept` to re-scan `seen` for `one.own` and write an `Option.match` with impossible arms (`observing` hitting `onNone`, `reading`/`spawning` hitting `onSome`).
   - **Concrete change:**
     - Hard-cutover notes to a single directory `<home>/conduct/<sha256(id)>` (updating the path in `CONTRIBUTING.md` in the same change) storing one atomic file whose first line is the `Noted` tag and second line is the reason (parsed once on read with a `Schema.Literals(NOTED)` check, deleted on `"clean"`). `conductOf` performs 1 hash + 1 read; `kept` performs 1 hash + 1 atomic rename (or 1 remove only when a note previously existed, skipping all I/O when `previous === "clean" && current === "clean"`).
     - Return the observation on the `"observing"` arm directly from `conductSeen`:
       ```ts
       type SeenConduct =
       	| Readonly<{ kind: "clean" }>
       	| Readonly<{ kind: "reading" }>
       	| Readonly<{ kind: "spawning" }>
       	| Readonly<{ kind: "observing"; observation: Observation }>
       ```
       and dispatch exhaustively in `kept` on `seen.kind`.
   - **What it deletes and prevents:** Deletes the 3-directory layout, the `NOTED` priority tie-breaker, 2/3 of note hashing and filesystem calls, the second scan of `seen`, and the impossible `Option.match` arms in `kept`. Makes multi-conduct disk states and concurrent cross-directory races unrepresentable.

6. **`packages/testing/src/runner/affected.ts` (`runBegan`, `runKeyingAt`): `runBegan` crashes via `Effect.orDie`, silently poisons all trace checks with epoch `0` on missing `mtime`, leaks `.run-*` temp files for the whole run, and runs on 100% cache hits**
   - **Why it matters:** Four bugs in 15 lines:
     1. `.pipe(Effect.orDie)` turns an unwritable/read-only cache directory into an uncatchable defect crash instead of `VerdictCacheUnusable` (which `runKeyingAt` already declares in its typed error channel).
     2. `Option.getOrElse(Option.map(info.mtime, ...), () => 0)` silently falls back to Unix epoch `0` (1970-01-01), causing every file read in every trace to look modified after `began` and silently preventing any property from caching.
     3. `fs.makeTempFileScoped` is not wrapped in `Effect.scoped`, so `.run-*` stays on disk in `verdicts/` for the entire test run and leaks permanently on SIGKILL even though it is never touched after `fs.stat(mark)`.
     4. `runKeyingAt` calls `runBegan` before checking cached verdicts, creating a temp file even when `due` is empty (100% cache hit).
   - **Concrete change:** Wrap `runBegan` in `Effect.scoped`, fail with `VerdictCacheUnusable` on both filesystem errors and `Option.none()` `mtime`, and call `runBegan` only when `due` is non-empty (right before returning `RunKeying`, still strictly before any `due` property executes):
     ```ts
     const runBegan = (verdicts: string): Effect.Effect<number, VerdictCacheUnusable, FileSystem.FileSystem> =>
     	Effect.scoped(
     		Effect.gen(function* () {
     			const fs = yield* FileSystem.FileSystem
     			const unusable = (path: string) => (cause: unknown) =>
     				VerdictCacheUnusable.make({ path, cause })
     			yield* Effect.mapError(fs.makeDirectory(verdicts, { recursive: true }), unusable(verdicts))
     			const mark = yield* Effect.mapError(
     				fs.makeTempFileScoped({ directory: verdicts, prefix: ".run-" }),
     				unusable(verdicts)
     			)
     			const info = yield* Effect.mapError(fs.stat(mark), unusable(mark))
     			return yield* Effect.mapError(
     				Effect.fromOption(Option.map(info.mtime, (at) => at.getTime())),
     				() => VerdictCacheUnusable.make({ path: mark, cause: "stat returned no mtime" })
     			)
     		})
     	)
     ```
   - **What it deletes and prevents:** Deletes `.pipe(Effect.orDie)`, the `() => 0` epoch fallback, temp-file leaks on killed runs, and pointless disk writes on 100%-cached runs.

7. **`packages/testing/src/runner/affected.ts` (`RunKeying`, `runKeyingAt`, `verdictsAt`, `loadKeyingAt`, `modulesWeighedOf`): `RunKeying` throws `new Error` / falls back to `"clean"`, `verdictsAt` and `loadKeyingAt` swallow `VerdictCacheUnusable`, and `loadKeyingAt` returns a service from a closed `Effect.scoped`**
   - **Why it matters:**
     - `RunKeying`'s `"keyed"` arm separates `cached` from two partial callbacks: `seedOf` throws an untyped `new Error(...)` (while populating `seeds` for cached properties that never run), and `conductOf` silently falls back to `conducts.get(id) ?? "clean"`.
     - `verdictsAt` wraps `weighingOf` in `Effect.option(...)`, silently discarding *all* failures — including `VerdictCacheUnusable` and closure failures — with no `why` (unlike `runKeyingAt` and `loadKeyingAt`), and `loadKeyingAt` uses untargeted `Effect.catch` to swallow `VerdictCacheUnusable` into `"unkeyed"`.
     - `modulesWeighedOf` calls `Layer.build(Layer.merge(moduleSyntax, layerDigest))` and leaks the built `Context` (`hashing`) out to callers, forcing 14 manual `.pipe(Effect.provide(...))` calls — and in `loadKeyingAt`, `loadCacheAt` captures `Digest` from `weighed.hashing` inside `Effect.scoped` and returns `cache` *after* the scope closes (working only by accident because `layerDigest` has no finalizer).
   - **Concrete change:**
     - Partition `answered` once into `cached` and `due`, carrying each runnable property's `seed` and `conduct` directly on `Due`:
       ```ts
       export type Due = Readonly<{ id: PropertyId; seed: number; conduct: Conduct }>

       export type RunKeying =
       	| Readonly<{
       			kind: "keyed"
       			cached: ReadonlyArray<Cached>
       			due: ReadonlyMap<PropertyId, Due>
       			record: (outcome: RunOutcome) => Effect.Effect<
       				void,
       				VerdictCacheUnusable,
       				FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner
       			>
       	  }>
       	| Readonly<{ kind: "unkeyed"; why: string }>
       ```
     - Catch only expected unkeyed failures (`AffectedRefused` and closure-unkeyed errors) into `{ kind: "unkeyed"; why: string }` across all three commands (`runKeyingAt`, `loadKeyingAt`, `verdictsAt`), letting `VerdictCacheUnusable` fail in the typed error channel everywhere instead of swallowing it via `Effect.option` / `Effect.catch`.
     - Keep `moduleSyntax` scoped strictly around `closuresOf` and `editOf`, and provide `layerDigest` once at each command entry instead of returning `hashing` / `digest` inside data records.
   - **What it deletes and prevents:** Deletes `throw new Error(...)` in `seedOf`, the `?? "clean"` fallback in `conductOf`, `Effect.option` error swallowing in `verdictsAt`, the closed-scope service escape in `loadKeyingAt`, and 14 scattered `.pipe(Effect.provide(...))` calls.

8. **`packages/testing/src/runner/affected.ts` (`runnerRootsIn`, `closuresWeighedOf`, `importClosuresAt`, `underRepository`, `editOfKill`): silent drops on runner roots and missing closures, duplicated path-prefix parsing, and repeated `repoPathOf(edit.file)` re-parsing**
   - **Why it matters:** Four boundary-parsing / silent-drop defects violate "parse, don't validate" and "no fallbacks":
     1. `runnerRootsIn` uses `Arr.some(relative.value, isInstalled)` and returns `Result.succeed([])`. If one entry lies inside `node_modules/` and another lies in repo source (or is an invalid path), `Arr.some` silently drops the repo-source runner entry from every closure root and skips `repoPathOf` validation for all entries.
     2. `closuresWeighedOf` uses `Arr.getSomes(Arr.map(input.runner, closureOf))`, silently dropping any runner/config root (`test.config.ts`, `pg.config.ts`, CLI/worker entry) that `closuresOf` failed to return instead of refusing.
     3. `importClosuresAt` silently falls back to `onNone: () => []` when a root is missing from `closures`, whereas `modulesWeighedOf` refuses with `AffectedRefused`.
     4. `underRepository` and `runnerRootsIn` duplicate `Str.startsWith(`${repository}/`)` + `Str.slice` + `repoPathOf`. Because `underRepository` collapses both failure modes into `Option.none()`, an unnormalized path inside the repository (e.g., `./foo.test.ts` passed to `importClosuresAt`, since `modules` are not resolved with `fs.realPath` like `configRoot`/`clusterRoot`) produces the false message `"lies outside the repository"`. Meanwhile `editOfKill` parses `kill.file` into a `RepoPath`, throws the proof away into `Edit.file: string`, and `modulesWeighedOf.editedOf` re-parses `repoPathOf(edit.file)` on every lookup.
   - **Concrete change:**
     - Extract one parser `repoPathIn(repository: string, path: string): Result.Result<RepoPath, AffectedRefused>` that distinguishes outside-repository from invalid `RepoPath` (and resolve module paths via `fs.realPath` just like `test.config.ts`/`pg.config.ts`). Use it in both `underRepository` and `runnerRootsIn`.
     - In `runnerRootsIn`: parse every entry with `repoPathIn` first, then partition by `isInstalled(path)`: return `[]` if all are installed, `paths` if none are installed, and fail with `AffectedRefused` on a mixed repo+installed split (never silently dropping a non-installed root).
     - In `closuresWeighedOf` and `importClosuresAt`: require every root in `input.runner`, `input.modules`, and `paths` to be present in `closures`, failing with `AffectedRefused` if any is absent.
     - Carry `RepoPath` on `Edit.file` (or keep `RepoPath` on internal edit lookups) so `edit.file` is parsed once at construction.
   - **What it deletes and prevents:** Deletes the duplicated prefix-strip/parse code, `Arr.some` silent runner drops, `Arr.getSomes` silent closure drops, `onNone: () => []`, misleading `"lies outside"` errors, and repeated `repoPathOf` re-parsing.

9. **`packages/testing/src/runner/affected.ts` (`Touched`, `unverifiedOf`, `verified`, `searchKeyOf`, `derivedSeedOf`, `required`, `trackedIn`, `changedSince`): sentinel values (`""` runner, `SeedPolicy("")`), cache checks on untouched properties, and `Str.trim` corrupting `-z` git output**
   - **Why it matters:**
     - `Touched` bundles `passed: boolean` with static closure facts (`files`, `packages`), forcing `verified` to check the verdict cache (and, once item 1 is fixed, weigh trace files on disk!) for *every untouched property* in the repository just to construct `Touched`, and then call `touchedBy(changed, one)` twice per property (once for `touched`, once inside `unverifiedOf`).
     - `verified` uses the empty-string sentinel `""` in `["", ...nested]`, forcing two `runner === ""` branches.
     - `searchKeyOf` constructs an illegal `VerdictKey` with sentinel `seeds: SeedPolicy("")` only to pass it to `derivedSeedOf`, which immediately overwrites `seeds` with `SeedPolicy("derived")`.
     - `required` runs `Str.trim(text)` on every git command's stdout, including NUL-delimited `-z` output in `trackedIn` and `changedSince` — corrupting the first path if it begins with whitespace — while both callers duplicate `\0`-splitting and empty-filtering.
   - **Concrete change:**
     - Separate static closure footprint from verification status in `verified`: filter by `touchedBy(changed, one)` *first*, and call `verdicts.stands` only on the touched properties (deleting `passed` from `Touched`, deleting `unverifiedOf`'s redundant `touchedBy` pass, and replacing `["", ...nested]` with `[{ root: grounds.packageRoot, prefix: Option.none<string>() }, ...nested.map((r) => ({ root: `${grounds.packageRoot}/${r}`, prefix: Option.some(r) }))]`).
     - Type `derivedSeedOf` over `KeyCore = Omit<VerdictKey, "seeds" | "edit">` so `searchKeyOf` builds `core`, computes `seed`, and constructs the single valid `VerdictKey` once — never minting `SeedPolicy("")`.
     - Split `required` into `gitLine(cwd, args, why)` (trims single-line output for `rev-parse` / `git-common-dir`) and `gitPaths(cwd, args, why)` (splits raw untrimmed `-z` output on `"\0"`, filtering empty entries once for both `trackedIn` and `changedSince`).
     - Deduplicate the 4 copies of `groundsOf` + `Option`->`AffectedRefused` check into one `repositoryGroundsOf(root)` boundary helper.
   - **What it deletes and prevents:** Deletes cache/trace I/O on untouched properties in `verified`, the second `touchedBy` pass, the `""` runner sentinel and its two branches, the illegal `SeedPolicy("")` `VerdictKey`, `Str.trim` corruption of `-z` git paths, duplicate `\0`-parsing, and 3 duplicate `groundsOf`->`repository` unwraps.
