# Neon review: grizzle's test suite: the oracle runner and reference evaluator (call 3 of 8)

Call `tests-oracle.3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `test/support/oracle/runner.ts (lines 1178 to 1619; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **`killSearched` smuggles counterexamples out of `searchInline` through a mutable `last` `Ref` and conflates kill verdicts with harness failures (`test/support/oracle/runner.ts`: `killSearched`, `KillFound`, `Verdict`)**
   - **Why it matters:** `searchInline` discards the typed shrunk value and typed error by formatting them into strings (`finding.printed`, `finding.failure`), so `killSearched` tries to recover `{ counterexample, verdict }` via a mutable `Ref` (`last`) updated in `Effect.tapCause(check(c)(value), recorded(value))`. Because an external tap cannot tell whether the shrinker accepted or rejected a failing candidate, and because `PropertyFailed` and defects enter the same failure channel as `Verdict` (`ComparisonFailed | InvarianceFailed`), this creates five real bugs and violates CONTRIBUTING.md Doctrine #5 ("A property reports the failure it saw. A harness or setup failure ... is that failure, never folded into the oracle's verdict"), `Verdict`'s own doc contract ("A harness failure is the property's to record, never a kill, and a defect is no verdict"), and SKILL.md #1/#2/#6:
     1. **Divergent counterexample/verdict vs. report/token:** When a shrink candidate fails with a `Verdict` without drawing fewer decisions, `recorded` overwrites `last`, but the shrinker keeps the earlier tape. `KillFound.killed` then returns the earlier case's `report` and `replay` token paired with the rejected candidate's `counterexample` and `verdict` (`KillFound`'s doc comment literally confesses this bug).
     2. **A `PropertyFailed` or defect during shrinking wipes a real kill:** If witness `v1` fails with `Verdict` and any shrink candidate `v2` (accepted or rejected) fails with `PropertyFailed` or dies with a defect, `recorded` sets `last` to `Option.none()`. If `v2` is rejected, `last` is wiped anyway and `v1`'s genuine kill becomes `{ kind: "failed" }`; if `v2` is accepted as smaller, the shrinker turns a valid kill into a harness failure.
     3. **A `PropertyFailed` or defect on the initial witness can shrink into a false kill:** Because `underPerturbation` converts defects into `PropertyFailed` and `searchInline` shrinks any failure, a harness crash on witness `v1` gets shrunk; if a smaller candidate triggers a `Verdict`, `killSearched` returns `{ kind: "killed" }` and buries the harness bug.
     4. **Generator crashes and `Scope` finalizer failures pair with stale `last`:** If a shrink candidate fails inside `space` (`finding.printed.kind !== "drawn"`) or succeeds in `check` and fails in a `Scope` finalizer, `recorded` never runs, so `killSearched` returns `{ kind: "killed" }` with the stale `v1` counterexample and `v2`'s crash report.
     5. **Fragile negative type predicate:** `(error): error is Verdict => error._tag !== "PropertyFailed"` (line 1545) uses a manual type predicate with negative exclusion (banned by SKILL.md); adding any error tag to `check` silently passes it as a `Verdict`.
   - **Concrete change:** Make `Falsified<S, E>` in `@bjornpagen/testing` (`searchInline`) carry the winning shrunk `{ readonly value: S; readonly error: E }` updated only when the shrinker accepts a strictly smaller failing tape, and separate shrinkable falsifications (`E`, here `KillVerdict`) from unshrinkable harness aborts (defects and `PropertyFailed`, e.g. lifted via an `Abort` channel/tag that stops witness search immediately with a non-`"falsified"` finding and rejects shrink candidates as non-reproductions instead of accepting them):
     ```ts
     export interface Falsified<S, E> {
     	readonly kind: "falsified"
     	readonly where: string
     	readonly shrinking: Shrinking
     	readonly printed: Printed
     	readonly failure: string
     	readonly token: string
     	readonly value: S
     	readonly error: E
     }
     ```
     In `killSearched`, drop `last`, `recorded`, and `underPerturbation`, provide `OracleSeat` and `Conditions` directly, route `PropertyFailed` into the unshrinkable abort channel so `searchInline`'s shrinkable error type is solely `KillVerdict`, and read `finding.value[0]` and `finding.error` directly from `finding`.
   - **What it deletes & prevents:** Deletes `last` (`Ref`), `recorded`, the `(error): error is Verdict` type predicate, the `Option.match(shrunk, { onNone, onSome })` fallback, `underPerturbation` inside `killSearched`, and `KillFound`'s divergence caveat. Makes counterexample/report mismatch, cross-shrinking between harness errors/defects and mutant kills, and stale side-channel reads impossible to write.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). killSearched records each candidate's verdict in a Ref last (test/support/oracle/runner.ts:1532-1600), so the reported verdict can belong to another candidate than the shrunk case printed (its doc admits it), and a PropertyFailed from a defect clears the kill. Have the toolchain's Falsified (vendor/toolchain/packages/testing/src/runner/protocol.ts:732, runner/inline.ts:173) carry the shrunk value and its typed error and read the verdict from it; callers (test/pg/oracle/mutants/support.ts:58, :125) keep catching harness errors themselves. At `test/support/oracle/runner.ts:1532`.

> **Status:** fixed with d7fe5107, in grizzle rather than the toolchain — killSearched keeps no Ref: a witness search never shrinks (reach witnesses), so its finding is the first witness that failed, and each witness whose check fails with a verdict is kept by the text it prints (showConditioned, the value and the conditions that drew it), the kill the kept case whose text the finding prints. Its check's typed failure is its verdict V alone (KillVerdict for an oracle's), so a harness failure is the caller's to record or a defect, never a verdict, and Verdict, verdictOf, the negative type predicate and KillFound's divergence caveat are deleted. Witness: test/unit/oracle-runner/kill-search.test.ts, every planting of three witnesses' endings (passing, a verdict, a death): a kill only by the reported witness's own verdict, a failure when it died, survival only when every witness checked passed, each report naming its restorage; its kill (witnesses printed by value alone, as before) hand-checked red.

2. **`underPerturbation` swallows defects and compound causes via `Effect.catchCause`, erases `InvarianceFailed`/`OracleFailure`, and `show` discards `Conditions` (`test/support/oracle/runner.ts`: `underPerturbation`, `CaseFailure`, `Explore`, `reportOf`, and `show` in `oracleProperty`, `seatedOracleProperty`, `installedOracleProperty`, `killSearched`)**
   - **Why it matters:** Putting perturbation reporting in an `Effect.catchCause` wrapper while stripping `Conditions` in `show: ([value]) => spec.show(value)` introduces multiple real bugs and breaks SKILL.md #2/#3:
     1. **Demotes defects (`Cause.die`) into typed `PropertyFailed` failures:** `underPerturbation` catches every non-interrupt-only `Cause` and turns `Cause.die` into `Effect.fail(new PropertyFailed({ report: reportOf(cause) }))`, hiding crashes as normal failures and causing `killSearched` to shrink defects.
     2. **Silently drops defects and interrupts in compound `Cause`s:** On `Sequential(Fail(PropertyFailed), Die(finalizerError))`, `Cause.squash(cause)` returns only `PropertyFailed` and `Effect.fail(failed)` drops `Die(finalizerError)`. On `Sequential(Interrupt, Die(cleanupError))` or `Parallel(Interrupt, Fail(e))`, `Cause.hasInterruptsOnly(cause)` is `false`, so the interrupt is swallowed into `Effect.fail(PropertyFailed)`.
     3. **Drops `perturbation` on hangs (`CaseHung`) and drops `restorage` on every failure and hang:** When a planner or row-repetition perturbation causes a hang, `Cause.hasInterruptsOnly(cause)` returns `Effect.interrupt` without appending `printPerturbation(perturbation)`, and `show` discards `conditions`, so the hang report never states which perturbation triggered it. Likewise, `conditions.restorage` is drawn and shrunk on every case (including `killSearched`) yet printed by neither `show` nor `underPerturbation`.
     4. **Useless asymmetric `ComparisonFailed` preservation and dead branches in `reportOf`:** `underPerturbation` checks `instanceof ComparisonFailed` twice and reconstructs `ComparisonFailed` (forcing `CaseFailure = PropertyFailed | ComparisonFailed | NeedFailed`) even though no caller reads `ComparisonFailed` from `underPerturbation`'s output (`*OracleProperty` hands errors straight to `explore`; `killSearched` had to tap inside `underPerturbation` because `underPerturbation` destroys `InvarianceFailed`). Meanwhile `reportOf` calls `Cause.squash(cause)` a second time and re-checks `PropertyFailed` and `ComparisonFailed`, which `underPerturbation` already excluded.
     5. **Split ambient references:** `underPerturbation`'s signature `<E, R>(property: Effect<void, E, R>, conditions: Conditions): Effect<void, ..., R>` shows `CurrentPerturbation` and `CurrentRestorage` are two separate fallback-defaulted `Context.Reference`s for the single `Conditions` value, allowing either half to be silently defaulted or provided out of sync.
   - **Concrete change:**
     - Print active `Conditions` in one `showConditioned` function (omitting unperturbed/unrestored defaults so plain cases print identically, while hangs, defects, and failures all display the active perturbation and restorage):
       ```ts
       const showConditioned =
       	<S>(show: (value: S) => string) =>
       	([value, conditions]: readonly [S, Conditions]): string =>
       		Arr.join(
       			[
       				show(value),
       				...(isPerturbed(conditions.perturbation) ? [printPerturbation(conditions.perturbation)] : []),
       				...formatRestorage(conditions.restorage)
       			],
       			"\n"
       		)
       ```
     - Replace `underPerturbation` with a pure service provider that does not catch errors, defects, or interrupts, and collapse `CurrentPerturbation` + `CurrentRestorage` into one `CurrentConditions` service:
       ```ts
       const withConditions = <A, E, R>(
       	effect: Effect.Effect<A, E, R>,
       	conditions: Conditions
       ): Effect.Effect<A, E, Exclude<R, CurrentConditions>> =>
       	Effect.provideService(effect, CurrentConditions, conditions)
       ```
     - Generalize `Explore` over `E` (matching `ExploreStated`, which is already polymorphic in `E`) and give `OracleFailure` `override get message(): string { return `${this.stage} failed on ${this.side}: ${this.message}` }` (matching `PropertyFailed`, `ComparisonFailed`, and `InvarianceFailed`):
       ```ts
       export type Explore<S, F extends string, N extends Needs, E> = (
       	space: Space<S> | Steered<S, F>,
       	spec: ExploreStated<S, F, N, E | NeedFailed> & RequiredSituations<F>
       ) => Property
       ```
   - **What it deletes & prevents:** Deletes `underPerturbation`'s 25-line `Effect.catchCause` block, `CaseFailure`, the duplicate `CurrentPerturbation`/`CurrentRestorage` service split, and `reportOf` (if unused in lines 1–1177, or collapses it to `failureText`). Makes swallowing `Die` defects, dropping compound finalizer defects or interrupts, losing perturbation info on `CaseHung` hangs, losing restorage info on failures/hangs, and erasing `InvarianceFailed`/`OracleFailure` impossible.

> **Verdict: ADAPTED** (S-TEST, small, P3). underPerturbation's Effect.catchCause (test/support/oracle/runner.ts:1233-1262) rewraps every failure, defects included, to attach the conditions to the message, which erases InvarianceFailed and OracleFailure's tags. Print the conditions (perturbation and restorage) once in the outcome's show and stop rewrapping, so defects stay defects; provide one CurrentConditions rather than threading it. At `test/support/oracle/runner.ts:1240`.

> **Status:** fixed d7fe5107 — underPerturbation, CaseFailure and reportOf are deleted: withConditions provides the case's perturbation and restorage and catches nothing, so a defect stays a defect, an interrupt an interrupt, and InvarianceFailed and OracleFailure keep their tags; showConditioned prints the value, the perturbation when it perturbs and the restorage, so every report, a hang's included, names them; Explore is generic over its failure E. CurrentPerturbation and CurrentRestorage stay two services, the write oracle's harness reading each apart. Witness: kill-search.test.ts's reports name their restorage.

3. **Three duplicated property builders (`oracleProperty`, `installedOracleProperty`, `seatedOracleProperty`), inverted `Omit` spec types, and inconsistent `Scope` handling (`test/support/oracle/runner.ts`: lines 1277–1465)**
   - **Why it matters:** Violates "one implementation per concept" and SKILL.md #1/#8:
     - `oracleProperty` and `installedOracleProperty` are identical except `template = baseSubstrate` (`T = void`) and an arbitrary internal need key (`{ tx }` vs. `{ installed }`) that leaks into callers' `Explore` type argument.
     - `seatedOracleProperty` repeats the same `explore(conditionedSpace(...), { ... })` assembly a third time and wraps its body in `Effect.scoped(...)`, whereas `oracleProperty`, `installedOracleProperty`, and `killSearched` all rely on `explore`'s per-case `Scope.Scope`.
     - `SeatedOracleSpec` and `InstalledOracleSpec` both use `Omit<OracleSpec<S, F, E>, "check">` to strip `"check"` back off a specialization, while `KillSpec` re-declares the exact same 4 common fields (`situations`, `budget`, `oracle`, `show`) independently.
   - **Concrete change:** Factor the shared spec hierarchy bottom-up and unify all three builders into one `oracleProperty` parameterized by a `Seat` descriptor:
     ```ts
     export interface OraclePropertyBase<S, F extends string> extends KillSpec<S, F> {
     	readonly perturb: Perturb
     	readonly kept: ReadonlyArray<KeptToken>
     	readonly kills: ReadonlyArray<Kill>
     }

     export interface Seat<S, N extends Needs, R, T> {
     	readonly needs: N
     	readonly run: <E>(
     		provided: Parameters<ExploreStated<S, never, N, E | NeedFailed>["check"]>[0],
     		value: S,
     		check: (installed: T) => Effect.Effect<void, E, R | Scope.Scope>
     	) => Effect.Effect<void, E | NeedFailed, Scope.Scope>
     }

     export interface OracleSpec<S, F extends string, R, T, E> extends OraclePropertyBase<S, F> {
     	readonly check: (
     		c: PropertyCase<F>,
     		installed: T
     	) => (value: S) => Effect.Effect<void, E, R | Scope.Scope>
     }

     export const rolledBackSeat = <T>(
     	template: SubstrateTemplate<T>
     ): Seat<unknown, { readonly seat: TemplateNeed<RolledBack<T>> }, OracleSeat, T> => ({
     	needs: { seat: Substrate.rolledBack(template) },
     	run: ({ seat }, _value, check) =>
     		Effect.flatMap(seat, (held) =>
     			Effect.provideService(check(held.value), OracleSeat, OracleSeat.rolledBack(held))
     		)
     })

     export const baseSeat = rolledBackSeat(baseSubstrate)

     export const freshSeats = <K extends string, T, S>(
     	templates: Readonly<Record<K, SubstrateTemplate<T>>>,
     	seatOf: (value: S) => K
     ): Seat<S, Readonly<Record<K, TemplateNeed<SubstrateCase<T>>>>, Substrate, T> => ({
     	needs: Substrate.oneOf(templates, Substrate.fresh),
     	run: (seats, value, check) =>
     		Effect.flatMap(seats[seatOf(value)], (taken) =>
     			Effect.provideService(check(taken.value), Substrate, taken.substrate)
     		)
     })

     export const oracleProperty = <S, N extends Needs, R, T, const F extends string, E>(
     	seat: Seat<S, N, R, T>,
     	space: OracleSpace<S, F>,
     	spec: OracleSpec<S, F, R, T, E>,
     	explore: Explore<readonly [S, Conditions], F, N, E>
     ): Property =>
     	explore(conditionedSpace(space, spec.perturb), {
     		needs: seat.needs,
     		situations: spec.situations,
     		check:
     			(provided, c) =>
     			([value, conditions]) =>
     				withConditions(seat.run(provided, value, (installed) => spec.check(c, installed)(value)), conditions),
     		oracle: spec.oracle,
     		kept: spec.kept,
     		kills: spec.kills,
     		budget: spec.budget,
     		show: showConditioned(spec.show)
     	})
     ```
   - **What it deletes & prevents:** Deletes `installedOracleProperty`, `seatedOracleProperty`, `InstalledOracleSpec`, `SeatedOracleSpec`, both `Omit<OracleSpec, "check">` definitions, two duplicate `explore(conditionedSpace(...), ...)` blocks, the `{ tx }` vs. `{ installed }` need-key split, and the inconsistent `Effect.scoped` in `seatedOracleProperty`. Makes wiring drift across oracle property variants (conditions, scope, or formatting diverging in one copy) impossible.

> **Verdict: ADAPTED** (S-TEST, small, P4). oracleProperty and installedOracleProperty (test/support/oracle/runner.ts:1345, :1438) repeat one property body over different substrates. Define oracleProperty as installedOracleProperty over the base substrate so one builder remains; Neon's Seat abstraction over all three is more machinery than the duplication warrants. At `test/support/oracle/runner.ts:1345`.

> **Status:** fixed d7fe5107 — oracleProperty is installedOracleProperty over the base template, and seatedOracleProperty shares their one OracleSpec (generic over the check's requirement), its showConditioned and withConditions; InstalledOracleSpec, SeatedOracleSpec and the tx need key are deleted. seatedOracleProperty keeps its Effect.scoped: Substrate.fresh's clone is the case's to release.

4. **`ComparisonFailed` eagerly stores denormalized `report: string`, is unexported despite appearing in exported APIs, and is duplicated by asymmetric `KillVerdict` (`test/support/oracle/runner.ts`: `ComparisonFailed`, `comparisonFailed`, `Verdict`, `KillVerdict`, `verdictOf`)**
   - **Why it matters:**
     - `comparisonFailed(outcome)` eagerly invokes `printOutcome(outcome)` and stores `report: string` alongside `outcome: OracleOutcome`. Every discarded failing shrink candidate in `oracleProperty` and `killSearched` pays full serialization of the schema, data, query, both runs, and SQL only to throw the string away (a cost bug during shrinking), and storing `report` beside `outcome` lets them drift (as `underPerturbation` already caused by patching `report` without touching `outcome`).
     - `ComparisonFailed` and `Verdict` are unexported even though exported `comparisonFailed` returns `ComparisonFailed` and exported `killSearched` accepts `Verdict` in its parameter type, preventing callers from annotating shared check helpers.
     - `KillVerdict` (`{ kind: "comparison", outcome } | { kind: "invariance", failure }`) duplicates `Verdict` (`ComparisonFailed | InvarianceFailed`) as a second isomorphic union, inconsistently unwrapping `ComparisonFailed` while keeping `InvarianceFailed` as a `TaggedError`, solely to justify `verdictOf`.
   - **Concrete change:** Export `ComparisonFailed` with only `outcome` and lazy `get message()`, and make `KillVerdict` the single union:
     ```ts
     export class ComparisonFailed extends Data.TaggedError("ComparisonFailed")<{
     	readonly outcome: OracleOutcome
     }> {
     	override get message(): string {
     		return printOutcome(this.outcome)
     	}
     }

     export const comparisonFailed = (outcome: OracleOutcome): ComparisonFailed =>
     	new ComparisonFailed({ outcome })

     export type KillVerdict = ComparisonFailed | InvarianceFailed
     ```
   - **What it deletes & prevents:** Deletes `ComparisonFailed.report`, `Verdict`, and `verdictOf`. Eliminates eager `printOutcome` allocation on every discarded shrink failure, makes `report`/`outcome` drift impossible, and eliminates two parallel verdict unions that can diverge.

> **Verdict: ACCEPTED** (S-TEST, small, P4). ComparisonFailed builds its report string eagerly (test/support/oracle/runner.ts:1213-1225) and is unexported though exported APIs return it, while KillVerdict restates it through verdictOf. Make the report a lazy getter, export the class, and let KillVerdict be ComparisonFailed | InvarianceFailed, deleting verdictOf. At `test/support/oracle/runner.ts:1213`.

> **Status:** fixed d7fe5107 — ComparisonFailed holds its outcome alone, its message printed lazily, and KillVerdict is ComparisonFailed | InvarianceFailed, Verdict and verdictOf deleted; judgedOf switches on _tag. The class stays unexported: no consumer names it (fallow's dead-code), comparisonFailed and KillVerdict being what callers read.

5. **`conditionedSpace` duck-types `"aims" in space` / `"under" in space` over a redundant `Aimed` arm, and `killSearched` rejects `OracleSpace` (`test/support/oracle/runner.ts`: `OracleSpace`, `conditionedSpace`, `killSearched`)**
   - **Why it matters:**
     - `Explore` accepts only `Space<S> | Steered<S, F>` (line 1301), never `Aimed<S, F>`. `conditionedSpace` exists largely to sniff `"aims" in space` and manually unpack `space.space` and `space.aims` into `steeredAtList` — even though `conditioned(steeredAtList(base, aims).under(steering), perturb)` produces the exact same space as `steeredAtList(conditioned(base, perturb), map(aims, conditioned)).under(steering)`. Property-presence ternaries (`"aims" in space ? ... : "under" in space ? ... : ...`) bypass exhaustiveness checking (SKILL.md #6): any renamed field or new space wrapper silently falls through to `conditioned(space, perturb)`.
     - `killSearched` takes `space: Space<S>` and calls `conditioned(space, "none")` instead of taking `OracleSpace<S, F>` and calling `conditionedSpace(space, "none")`, even though `KillSpec` declares required `situations` and a steered `budget`. That prevents kill populations from aiming their steered phase with `aimed`/`steered`, violating CONTRIBUTING.md's coverage steering doctrine ("Never raise `runs` to reach coverage: give the generator an arm, aim it, or give the steered phase more cases").
   - **Concrete change:** Have `@bjornpagen/testing`'s `aimed` return `Steered<S, F>` directly (with a discriminant tag `_tag: "Steered"` on `Steered`, or a `mapSpace` combinator on `Space | Steered`), collapse `OracleSpace<S, F>` to `Space<S> | Steered<S, F>`, and accept `OracleSpace<S, F>` in `killSearched`:
     ```ts
     export type OracleSpace<S, F extends string> = Space<S> | Steered<S, F>

     const conditionedSpace = <S, F extends string>(
     	space: OracleSpace<S, F>,
     	perturb: Perturb
     ): OracleSpace<readonly [S, Conditions], F> =>
     	typeof space === "function"
     		? conditioned(space, perturb)
     		: steered((steering) => conditioned(space.under(steering), perturb))
     ```
     And change `killSearched`'s `space` parameter to `OracleSpace<S, F>` using `conditionedSpace(space, "none")`.
   - **What it deletes & prevents:** Deletes `Aimed` from `OracleSpace`, the `"aims" in space` / `"under" in space` property sniffing, the `steeredAtList` unpacking in `runner.ts`, and the `conditioned` vs. `conditionedSpace` divergence in `killSearched`. Makes silent fall-through on space wrappers impossible and lets every kill population aim its steered phase.

> **Verdict: ADAPTED** (S-TEST, small, P4). conditionedSpace tells spaces apart by 'aims' in space and 'under' in space (test/support/oracle/runner.ts:1324-1330), though the toolchain's Aimed and Steered already carry kind (vendor/toolchain/packages/testing/src/gen.ts:127, :150). Dispatch on typeof function for a bare Gen, then switch on kind; no toolchain change is needed, and killSearched can then accept OracleSpace. At `test/support/oracle/runner.ts:1324`.

> **Status:** fixed d7fe5107 — conditionedSpace dispatches on typeof function for a bare space, then switches on the toolchain's kind (aimed, steered); killSearched takes an OracleSpace and conditions it alike.

6. **Non-exhaustive wildcard guards on `verdict.kind` / `finding.kind` and duplicated `Finding` formatting in `killSearched` (`test/support/oracle/runner.ts`: lines 1572–1589)**
   - **Why it matters:**
     - `if (verdict.kind !== "failed") { return { kind: "survived" } }` violates SKILL.md #6 ("Exhaustive dispatch over tags ... no `default` that would swallow a new one"). Any non-`"failed"` `searchInline` outcome besides `"passed"` (now or added later, such as `"aborted"` or `"skipped"`) is silently reported as `{ kind: "survived" }`. `if (finding.kind !== "falsified")` is likewise a wildcard catch-all.
     - Line 1576 formats non-`"falsified"` findings with `Formatter.format(finding)`, then lines 1580–1588 hand-assemble a second string formatter for the `"falsified"` arm (`finding.where`, `Formatter.format(finding.shrinking)`, `finding.printed`, `finding.failure`, `finding.token`), duplicating `Formatter.format` ("one implementation per concept").
   - **Concrete change:** Replace both guards and the manual `Arr.join` with exhaustive switches ending in `never` and a single call to `Formatter.format(finding)`:
     ```ts
     switch (verdict.kind) {
     	case "passed":
     		return { kind: "survived" }
     	case "failed": {
     		const finding = verdict.finding
     		switch (finding.kind) {
     			case "falsified":
     				return {
     					kind: "killed",
     					report: Formatter.format(finding),
     					counterexample: finding.value[0],
     					verdict: finding.error
     				}
     			// enumerate remaining Finding kinds explicitly:
     			case "hung":
     			case "unreached":
     			case "aborted":
     				return { kind: "failed", report: Formatter.format(finding) }
     			default:
     				return finding satisfies never
     		}
     	}
     	default:
     		return verdict satisfies never
     }
     ```
   - **What it deletes & prevents:** Deletes the 9-line hand-rolled `falsified` formatter and both wildcard `!==` guards. Makes silently treating a new non-`"passed"` search outcome as a surviving mutant a compile error and prevents `killSearched` reports from drifting from `Formatter.format`.

> **Verdict: ACCEPTED** (S-TEST, small, P4). killSearched tests verdict.kind !== 'failed' (test/support/oracle/runner.ts:1573-1578), so a new Verdict kind falls silently into the not-failed branch. Switch exhaustively over explored, exhausted, replayed and failed (vendor/toolchain/packages/testing/src/runner/protocol.ts:795) and share the finding formatting. At `test/support/oracle/runner.ts:1573`.

> **Status:** fixed d7fe5107 — killSearched switches exhaustively on the verdict's kind (explored, exhausted, replayed, failed), the finding's ten kinds and the printed case's two; a falsified finding's report prints its case as drawn, every other finding by Formatter.format.

7. **`printOutcome` prints only `o.right`'s SQL statement and omits `o.left`'s when lowered (`test/support/oracle/runner.ts`: `printOutcome`, lines 1185–1197)**
   - **Why it matters:** The differential oracle compares three implementations — conservative lowering, optimized lowering, and the reference evaluator (CONTRIBUTING.md). When conservative lowering (`o.left`) and optimized lowering (`o.right`) disagree, both sides are `"lowered"`, yet `printOutcome` only prints `o.right.program.statement.sql.text`, hiding the conservative statement that produced the left result; when conservative lowering is `o.left` and reference is `o.right`, neither SQL statement is printed.
   - **Concrete change:** Print every lowered side uniformly (assuming `o.left` and `o.right` share the same side-outcome union; if `o.left` does not, unify them to one `SideOutcome` type):
     ```ts
     const printStatement = (side: SideOutcome): ReadonlyArray<string> =>
     	side.kind === "lowered"
     		? [`${side.run.name} statement:\n${side.program.statement.sql.text}`]
     		: []

     export const printOutcome = (o: OracleOutcome): string =>
     	Arr.join(
     		[
     			...(o.name.kind === "labelled" ? [`case ${o.name.label}`] : []),
     			printOracleCase(o.case),
     			printComparison(o.comparison, o.left.run.name, o.right.run.name),
     			printRun(o.left.run),
     			printRun(o.right.run),
     			...printStatement(o.left),
     			...printStatement(o.right)
     		],
     		"\n"
     	)
     ```
   - **What it deletes & prevents:** Deletes the asymmetric `right`-only `kind === "lowered"` branch and prevents lowered-vs-lowered failure reports from omitting the left side's SQL.

> **Verdict: ACCEPTED** (S-TEST, small, P4). printOutcome prints o.right's statement but not o.left's (test/support/oracle/runner.ts:1185-1197), so a failure between two lowerings shows half of the SQL that disagreed. Print every lowered side's statement. At `test/support/oracle/runner.ts:1185`.

> **Status:** fixed 19d4970e — printOutcome prints each lowered side's statement (loweredSides): the left's always, the right's when a Lowering ran it.
