# Neon review: the toolchain's test runner: cases, run, search, closure, affected (call 2 of 2)

Call `tc-runner2.2-r3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/testing/src/runner/affected.ts`

## Findings (verbatim)

1. **`packages/testing/src/runner/affected.ts` (`verified`, `runKeyingAt`, `recorded`, `Weighing`, module docstring, `derivedSeedOf` docstring): `verified` skips `traceStands`, letting stale database and runtime-reading verdicts pass the gate; docs contradict the code on PostgreSQL**
   > **Status:** fixed 89651a23 — runner/affected.ts verified reads a pass with its trace (traceStands), as a run does, so a touched property whose fixture, child's read, link, template build file or PostgreSQL moved since its pass lands unverified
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

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P1). affected.ts:1148-1152: verified reads only cache.passed, while runKeyingAt (:1056-1062) also requires traceStands; the PostgreSQL installation digest lives only in the trace (grounds.ts:15-18 KeyGrounds holds toolchain and environment only; grounds.ts:163-209 postgresStanding; CONTRIBUTING.md:156), so a pass whose trace no longer stands (a PostgreSQL upgrade, a changed fixture or catalog) still passes the gate that toolchain-test run would rerun. The module doc (:73-75), derivedSeedOf's doc (:96-98) and cli.ts:108 wrongly put PostgreSQL in the key. Route both through one check of record plus trace with a shared TraceLookup, applied to touched properties only (r3#9), and fix the docs. At `vendor/toolchain/packages/testing/src/runner/affected.ts:1148`.

2. **`packages/testing/src/runner/affected.ts` (`Weighing`, `Weighed`, `weighingOf`, `modulesWeighedOf`, `editOfKill`, `editVerdictsOf`, `killVerdictsOf`, `verdictsAt`, `verified`): one kitchen-sink weigher wastes 1,000+ file reads and 2,000+ AST parses on every `run` and `verified`, re-hashes the whole toolchain per nested runner in `verified`, and does O(P) scans + redundant `jointClosureOf` hashes per kill/mutant**
   > **Status:** fixed 765df733 — runner/affected.ts: a run and verified weigh their repository once a command and read no file a kill names (searchesOf), while the kill census and the mutator read each edited file once into the edits that read it, keyed by the property's id (EditWeighing, editedJointOf); witness consumer.test.ts aRunReadsNoKillsFile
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

> **Verdict: ACCEPTED** (TOOLCHAIN, large, P3). affected.ts:526-582: weighingOf runs editOfKill (:205: tree.read, applying the kill, and editOf's two content hashes and specifier parses, cache.ts:61-78) for every kill on every `run` and `verified`, neither of which reads them (runKeyingAt passes edited=[]). verified rebuilds hashing, the tree and keyGrounds per nested runner (:1139-1145), and killEdit (:707-720) is an O(P) findFirst. Split the search weighing from the kill/edit weighing, build the repository context once per command, and index by property id. At `vendor/toolchain/packages/testing/src/runner/affected.ts:526`.

3. **`packages/testing/src/runner/affected.ts` (`recorded`, `answersForItsKey`): collapsing 4 distinct property run fates into `kept.has(record)` deletes cache entries for unrun properties and destroys other checkouts' valid passes when a trace file changes mid-run**
   > **Status:** fixed 760a56b9 — runner/affected.ts recorded pairs each due property with its one run in one pass: a due property that never ran records nothing, a pass whose trace read a file that changed while it ran records nothing so what its key held stands (no "failed" record, no traces removed), and a run that failed records its failure; run.ts answersForItsKey replaces passedRunOf, traces.ts tracesWritten gives only the changed records; witness reuse.test.ts aRunAnswersFromItsKeyAlone's third run, red before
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

> **Verdict: ADAPTED** (TOOLCHAIN, small, P4). The 'unrun' arm cannot occur: cli.ts:150-162 runs exactly the due ids, each discovered property gets one run (run.ts:421-440), record runs only after runPackage succeeds, and searchedPassed requires a run (run.ts:115-120). The trace-changed arm is real: a search that passed but read a file changed mid-run is recorded 'failed' and every trace at its key removed (affected.ts:975-980, traces.ts:237-249), a false failure that costs other checkouts' passes a rerun (no false green; CONTRIBUTING.md:215's 'own key' means the key, not the checkout). Leave record and traces untouched in that arm rather than adding a four-arm sum, and group outcome.properties by id once; searchedPassed itself is tc-runner2.2#9. At `vendor/toolchain/packages/testing/src/runner/affected.ts:975`.

4. **`packages/testing/src/runner/affected.ts` (`killVerdictsOf`, `withKills`): matching kills by JS object reference identity (`own === kill`) silently drops cache hits and recorded verdicts on value-equal `Kill` objects; `withKills` manually duplicates all 12 fields of `Property`**
   > **Status:** fixed 83a39fd8 — runner/affected.ts: a kill finds its edit by its natural key (KillKey: its file, original and replacement, length-prefixed) in a ReadonlyMap per property, the [kill, edit] list and its `own === kill` scan gone; withKills moved to property.ts beside Property and Made; representational (kills flow by reference today), `toolchain-test kills` run twice answers the second from the cache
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

> **Verdict: ADAPTED** (TOOLCHAIN, small, P4). affected.ts:714 finds a kill's edit by `own === kill`, which holds today because kills flow by reference from the discovered Property through withKills, killsOf and Judged (mutate/kills.ts:134-224, mutate/census.ts:204-211, mutate/commands.ts:134-136), so no hit or record is dropped. Still, index edits in a Map per property keyed by the kill's natural key, removing the linear scans, and move withKills (:650-664, a hand copy of 12 fields) next to Property in property.ts so a new field cannot be dropped. At `vendor/toolchain/packages/testing/src/runner/affected.ts:714`.

5. **`packages/testing/src/runner/affected.ts` (`NOTED`, `Noted`, `conductSeen`, `notesAt`) and `CONTRIBUTING.md`: storing one 4-state conduct across 3 separate directories admits illegal multi-note states, concurrent races, 3x I/O & hashing, and an uncoupled `conductSeen` / `observation` re-scan**
   > **Status:** fixed ef2ae4f0 — runner/affected.ts notesAt keeps one file per property, <home>/conduct/<SHA-256 of its id>, its conduct parsed off its first line (a line naming none is VerdictCacheUnusable), written by temp and rename, removed on clean; noteOf reads an observer's note with its observation (NOTED, conductSeen and the three directories gone); witness runner/notes.test.ts aNoteIsOneFileNamingTheLastConduct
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

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). affected.ts:816-909 keeps one four-state conduct as file presence in observing/, spawning/ and reading/ (CONTRIBUTING.md:182), so two notes can coexist (NOTED's 'the first's' tie-break admits it), and every due property hashes its id three times and does up to three writes or removes per run, even clean to clean. Keep one file `<home>/conduct/<hash>` holding the tag (and an observer's text), written by rename and removed on clean, have conductSeen return the observation on its observing arm, and update CONTRIBUTING.md. At `vendor/toolchain/packages/testing/src/runner/affected.ts:816`.

6. **`packages/testing/src/runner/affected.ts` (`runBegan`, `runKeyingAt`): `runBegan` crashes via `Effect.orDie`, silently poisons all trace checks with epoch `0` on missing `mtime`, leaks `.run-*` temp files for the whole run, and runs on 100% cache hits**
   > **Status:** fixed ab6e6c08 — runner/affected.ts runBegan is Effect.scoped, its mark removed once read; a directory it cannot make or write, or a status with no modification time, fails VerdictCacheUnusable (no Effect.orDie, no epoch 0); runKeyingAt reads it only when something is due; witness runner/began.test.ts aRunsBeginningLeavesNoMark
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

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). affected.ts:995-1005: runBegan ends in Effect.orDie, so an unwritable cache dies as a defect instead of VerdictCacheUnusable; a missing mtime falls back to 0, which would make every present read look changed and keep no pass (unreachable on Linux, still a fallback); and its makeTempFileScoped mark lives under runnerRun's scope (cli.ts:117) for the whole run and leaks on SIGKILL. Map errors to VerdictCacheUnusable, fail on no mtime, scope the mark to runBegan, and take it only when something is due. At `vendor/toolchain/packages/testing/src/runner/affected.ts:995`.

7. **`packages/testing/src/runner/affected.ts` (`RunKeying`, `runKeyingAt`, `verdictsAt`, `loadKeyingAt`, `modulesWeighedOf`): `RunKeying` throws `new Error` / falls back to `"clean"`, `verdictsAt` and `loadKeyingAt` swallow `VerdictCacheUnusable`, and `loadKeyingAt` returns a service from a closed `Effect.scoped`**
   > **Status:** fixed 477211e0 and dc575bc9 — runner/affected.ts RunKeying hands a keyed run its due properties as values (run.ts Due: id, seed, conduct), so seedOf's throw and conductOf's "clean" fallback are gone, RunRequest is { root, reach, properties }; verdictsAt prints why a kill command's verdicts are not read; Node's SHA-256 is given once at each command's entry and the module parser only around a closure's walk and an edit's reading, so Weighing's hashing and its 14 provides are gone; witness runner/unkeyed.test.ts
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

> **Verdict: ADAPTED** (TOOLCHAIN, small, P4). seedOf throws (affected.ts:1094-1098) and conductOf falls back to 'clean' (:1099) only for ids that are not due, which run.ts never asks for, so carry seed and conduct on each due entry. verdictsAt wraps weighingOf in Effect.option (:784), so kills, mutate and census silently judge every kill afresh with no reason given. Rather than failing VerdictCacheUnusable everywhere, keep the unkeyed fallback runKeyingAt and loadKeyingAt use but give verdictsAt the same printed `why`; loadKeyingAt's cache outliving its Effect.scoped (:593-618) holds only Digest, which has no finalizer, so just provide layerDigest at the command entry. At `vendor/toolchain/packages/testing/src/runner/affected.ts:784`.

8. **`packages/testing/src/runner/affected.ts` (`runnerRootsIn`, `closuresWeighedOf`, `importClosuresAt`, `underRepository`, `editOfKill`): silent drops on runner roots and missing closures, duplicated path-prefix parsing, and repeated `repoPathOf(edit.file)` re-parsing**
   > **Status:** fixed 20e3a97c — runner/affected.ts placedIn resolves a whole path and places it against the repository, a RepoPath or Misplaced (outside, root), shared by underRepository and runnerRootsIn, so an in-repository path through `..` or `//` is no longer called outside and the root is named as such; closureAt refuses a root the walk did not hash (closuresWeighedOf's getSomes and importClosuresAt's `[]` gone); Edit.file stays text (cache.ts's); witness affected.test.ts aRunnerEntryIsPlacedAsItsPathResolves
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

> **Verdict: ADAPTED** (TOOLCHAIN, small, P4). No drop is live: runnerRootsIn's entries are one package's CLI and worker entries (affected.ts:338-345), never split between node_modules and source, and walkOf fails with ModuleMissing for any root not in the tree (closure.ts:1189), so getSomes (affected.ts:393) and onNone [] (:1207) never fire. The real defect is underRepository (:163) calling an unnormalized in-repository path one that 'lies outside'. Share one parser that tells outside from invalid, have closuresOf give a total lookup over its roots, and drop the unreachable fallbacks. At `vendor/toolchain/packages/testing/src/runner/affected.ts:163`.

9. **`packages/testing/src/runner/affected.ts` (`Touched`, `unverifiedOf`, `verified`, `searchKeyOf`, `derivedSeedOf`, `required`, `trackedIn`, `changedSince`): sentinel values (`""` runner, `SeedPolicy("")`), cache checks on untouched properties, and `Str.trim` corrupting `-z` git output**
   > **Status:** fixed 0a5fde1b — runner/affected.ts: gitPaths reads a `-z` list with every path as git wrote it and gitLine trims a one-line answer (required trimmed all), derivedSeedOf hashes KeyCore so no SeedPolicy("") key is minted, repositoryIn is the one unwrap of a package's repository; with 89651a23 (touched properties filtered before a pass is read, no "" runner); witness affected.test.ts aTrackedPathIsReadAsGitWritesIt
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

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). affected.ts:158: required trims every git answer, including ls-files and diff -z output (trackedIn :147, changedSince :177), so a first path that begins with whitespace is corrupted. verified (:1135-1155) reads the cache for every property before filtering to touched ones and uses '' as the package's own runner, and searchKeyOf (:491) mints SeedPolicy('') only to overwrite it. Split a one-line answer from a -z path list, filter touched properties before reading verdicts (needed once r3#1 adds trace checks), and type derivedSeedOf over the key without seeds. At `vendor/toolchain/packages/testing/src/runner/affected.ts:158`.
