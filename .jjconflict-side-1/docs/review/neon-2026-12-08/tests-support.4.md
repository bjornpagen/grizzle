# Neon review: grizzle's test suite: judges, budgets, plans and the SQL verifier (call 4 of 4)

Call `tests-support.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `test/support/oracle/verify/sql.ts (lines 3451 to 3879; the rest of the file is reviewed in another call)`
- `test/support/budgets.ts`
- `test/support/plans.ts`
- `test/support/refusals.ts`
- `test/support/assert.ts`

## Findings (verbatim)

1. **`test/support/budgets.ts` — `fixtureNeedBudget` (`76_260`) and `templateNeedBudget` (`20_120`): inverted budget tiers and group-summed budgets make `templateNeedBudget` unable to fail and hide 45×–76,000× CPU regressions**
   - **Why it matters:** Violates the settled rule ("A performance regression is a bug and blocks like a red. Hot-path budgets live in tests"), Brooks' limit in `SKILL.md` (forcing genuinely different cost classes into one representation), and creates a check that cannot fail. The file's own contract states that a property's needs open together "and are judged as one group, under their budgets summed", and assigns `fixtureNeedBudget` to every unit/types/support fixture AND every `test/pg` non-template need ("a cluster's services, a private cluster's member, names derived from a template's digest, a fixture's data"). Yet `fixtureNeedBudget` is set to **76.26 s** — **3.8× larger** than `templateNeedBudget` (**20.12 s**) — solely because one single-threaded outlier (`test/unit/deploy/rosters`, 38.13 s CPU with no backend and no child) was pooled with every lightweight fixture (every other non-`strace` open was `<= 1.69 s`, and `digest`/`stored` templates-included were `<= 2.37 s`). Consequently:
     1. Any `pg` property that opens a template (`20.12 s`) alongside even one near-zero-CPU fixture need (cluster services, private member, digest-derived names, fixture data) receives a summed group budget of **`96.38 s`** (`172.64 s` with two) — allowing a template build to regress by **nearly 5×** while `templateNeedBudget` never fires.
     2. Every ordinary fixture need can regress by **45× to 76,000×** without failing.
     3. `test/unit/deploy/rosters`'s 38.13 s pure-CPU open is hidden inside the global baseline instead of being isolated as a regression outlier.
   - **Concrete change:** Cut over from two inverted globals to a closed cost-tier table keyed by resource class, and isolate extreme outliers at their own owner instead of poisoning the shared ceiling:
     ```ts
     export const needBudget = {
     	/** Pure handle/wiring needs opened alongside templates (cluster services, digest-derived names, member handles). */
     	handle: /* measured 2× bound for wiring-only opens, e.g. sub-second */,
     	/** Ordinary unit/types/pg data fixtures (measured without strace or deploy/rosters). */
     	fixture: /* measured 2× bound from the non-outlier fixture population (≤ 1.69 s observed) */,
     	/** Fixture opens that spawn a child under strace (e.g. test/unit/deps). */
     	tracedChild: /* measured 2× bound for strace-traced child opens */,
     	/** Database template builds and clones. */
     	template: 20_120,
     } as const
     ```
     Move `test/unit/deploy/rosters`'s 38.13 s outlier budget to a local measured constant in `test/unit/deploy/rosters` (and treat cutting its 38.13 s pure-CPU open down as a performance bug).
   - **What it deletes & prevents:** Deletes the blanket `76_260` budget from every non-outlier and pg-adjacent need. Makes it impossible for a zero-cost wiring need opened beside a template to silently donate 76 s of phantom budget to the template group, and restores real red-on-regression enforcement across both templates and ordinary fixtures.

> **Verdict: ACCEPTED** (S-TEST, small, P2). fixtureNeedBudget = 76,260 ms (budgets.ts:51) is twice the one rosters open (38.13 s). Every other fixture open measured was at most 1.69 s, or 9.29 s for the strace child of deps (budgets.ts:40-44). A group's budgets are summed (budgets.ts:4-5), so a pg property with a template plus any fixture need gets 96 s, and an ordinary fixture can regress about 45x unseen. 'Unable to fail' is overstated: template-only groups still meet 20.12 s. Per-class measured budgets (handle, fixture, traced child, template), rosters' own budget at its owner, and the 38 s rosters open treated as a performance bug are right. At `test/support/budgets.ts:51`.

> **Status:** fixed 35e65566 — fixtureNeedBudget is twice the largest fixture readying measured (19.34 s), rosters' transitions need holding transitionsBudget of its own.

2. **`test/support/oracle/verify/sql.ts` — `TextAuditor.word` (`CASE`/`WHEN`/`ELSE`/`END`), `OpenCases`, and `guardedTermsOf`: `SET EXPRESSION` partial generations are falsely rejected, simple `CASE` bypasses the guarded-term check, `guardedTermsOf` is non-exhaustive, and `OpenCases` uses a boolean-bag frame**
   - **Why it matters:** Four defects in one mechanism:
     1. **Real bug (contradiction between `guardedTermsOf` and `TextAuditor`):** `guardedTermsOf` explicitly counts `alterTable` action `case "setExpression": return n + partial(a.generation)` as a guarded term, but `TextAuditor.word` only sets `generation = true` after `GENERATED ALWAYS AS (` and only sets `guardedTerm = true` before `) STORED`. In PostgreSQL 19, `ALTER TABLE ... ALTER COLUMN ... SET EXPRESSION AS (CASE WHEN φ THEN t END)` has neither `GENERATED ALWAYS` nor `STORED`, so `TextAuditor` unconditionally fails it with `caseWithoutElse`.
     2. **Real bug (verifier bypass):** `TextAuditor` checks only `top.whens === 1`, never that `WHEN` immediately follows `CASE`. A **simple** `CASE` (`GENERATED ALWAYS AS (CASE x WHEN 1 THEN t END) STORED`) is falsely accepted as a guarded term even though it is not `CASE WHEN φ THEN t END`.
     3. **Exhaustiveness hole (`SKILL.md` #6):** Inside `guardedTermsOf`, `a.kind` uses an exhaustive `switch`, but `statement.kind` uses `if (statement.kind === "createTable") ... statement.kind !== "alterTable" ? 0 : ...`, so a new `SqlStatement` variant that can declare columns or generations silently returns `0`.
     4. **Illegal states (`SKILL.md` #1):** Each `OpenCases` frame is a 5-field flat record `{ statement, elseSeen, start, generation, whens }` where PL/pgSQL `CASE` statements (`statement: true`) ignore four of the five fields (`elseSeen`, `start`, `generation`, `whens`), every handler branches on `top.statement`, and ordinary `CASE` expressions carry meaningless `generation` and `whens`.
   - **Concrete change:** Replace the flat frame with a 3-arm discriminated union where transitions demote invalid guarded candidates directly into `"expr"`:
     ```ts
     type CaseFrame =
     	| { readonly kind: "statement" }
     	| { readonly kind: "expr"; readonly start: number; readonly elseSeen: boolean }
     	| {
     			readonly kind: "guarded"
     			readonly start: number
     			readonly form: "generated" | "setExpression"
     			readonly seenWhen: boolean
     	  }
     ```
     - On `CASE`: if PL/pgSQL statement, push `{ kind: "statement" }`; else if `isWord(next, "WHEN")` and preceded by `GENERATED ALWAYS AS (` or `SET EXPRESSION AS (`, push `{ kind: "guarded", start: t.start, form, seenWhen: false }`; else push `{ kind: "expr", start: t.start, elseSeen: false }`.
     - On `WHEN`: `"statement"` and `"expr"` unchanged; `"guarded"` with `!top.seenWhen` flips `seenWhen: true`; `"guarded"` with `top.seenWhen` demotes to `{ kind: "expr", start: top.start, elseSeen: false }`.
     - On `ELSE`: `"statement"` unchanged; `"expr"` sets `elseSeen: true`; `"guarded"` demotes to `{ kind: "expr", start: top.start, elseSeen: true }`.
     - On `END`: exhaustive `switch (top.kind)`:
       - `"statement"`: pop only if `isWord(next, "CASE")`.
       - `"expr"`: report `caseWithoutElse` if `!top.elseSeen`; pop.
       - `"guarded"`:
         ```ts
         const closed =
         	top.seenWhen &&
         	isPunct(next, ")") &&
         	(top.form === "generated"
         		? isWord(tokens[i + 2], "STORED")
         		: tokens[i + 2] === undefined || isPunct(tokens[i + 2], ","))
         if (!(closed && this.admitsGuardedTerm())) {
         	this.report("caseWithoutElse", top.start, "a CASE expression without ELSE")
         }
         return outer
         ```
     - At end of `statement`: exhaustive `switch (frame.kind)` reports unterminated `CASE` on `"expr"` and `"guarded"`.
     - Rewrite `guardedTermsOf` as an exhaustive `switch (statement.kind)` covering every `SqlStatement` variant.
   - **What it deletes & prevents:** Deletes `statement`, `generation`, and unbounded `whens: number` from the frame, deletes `elseSeen` from guarded frames and all 4 dead fields from statement frames, and deletes every `top.statement ?` branch. Fixes `SET EXPRESSION` false rejections, closes the simple-`CASE` bypass, and turns unhandled `SqlStatement` kinds in `guardedTermsOf` into compile errors.

> **Verdict: ACCEPTED** (S-TEST, small, P2). guardedTermsOf counts a setExpression's partial generation (sql.ts:3849-3850), which is reachable: deploy/diff/diff.ts:3238 and 4689 re-express a partial law column, and print.ts:1972 prints it as SET EXPRESSION AS (CASE WHEN .. THEN .. END). The TextAuditor marks a guarded term only after GENERATED ALWAYS AS ( and before ) STORED (sql.ts:3763-3767, 3796-3800), so the audit would refuse that lawful text with caseWithoutElse. It also checks whens === 1, not WHEN right after CASE, so a simple `CASE x WHEN 1 THEN t END` passes as a guarded term, and the statement kinds are matched by an if-chain (sql.ts:3837-3841). Neon's CaseFrame union, the setExpression form and an exhaustive switch over statement kinds are right; add the setExpression partial to the audit generator. At `test/support/oracle/verify/sql.ts:3751`.

> **Status:** fixed 47758804 — an open CASE is a CaseFrame union, a PL/pgSQL statement's, an expression's or a guarded term's candidate, and the text audit admits a partial generation's guarded term wherever a statement prints one, ALTER COLUMN ... SET EXPRESSION AS (CASE WHEN φ THEN t END) among them, and refuses a simple CASE or a second WHEN there; guardedTermsOf is an exhaustive switch over every SqlStatement kind. test/unit/sql/audit.test.ts aPartialGenerationsGuardedTermIsAdmittedWhereverAStatementPrintsItAndASimpleCaseOrASecondWhenThereIsRefused takes every site a statement prints a guarded term at, a SET EXPRESSION alone and before another action among them, by every way of taking its text; red before.

3. **`test/support/assert.ts` — `refused`, `throwsRefused`, `refusedAt`, `faulted`, `artifactRefusal`, `refusedKeys`, `refusedKey`, `refusalLoc`: validate-and-discard assertions throw away narrowed types and force duplicate re-check helpers**
   - **Why it matters:** Textbook violation of `SKILL.md` #2 ("Parse, don't validate"):
     - `refused` proves `failure.reason._tag === tag` at runtime, then returns un-narrowed `E`; `throwsRefused` proves `thrown.reason._tag === tag`, then returns un-narrowed `CompileError`; `refusedAt` proves `failure[field] === value`, then returns un-narrowed `E`.
     - Because that proof is discarded, `artifactRefusal` and `refusedKeys` had to be written purely to re-check `reason._tag !== "MalformedArtifact"` and `reason._tag !== "UnrepresentableKey"` at runtime, `refusalLoc` has to check `MalformedArtifact`/`ArtifactFormat` at runtime instead of refusing them at compile time, and callers of every other `CompileReason` tag must manually narrow again.
     - Both `refused` (`E["reason"]["_tag"]`) and `faulted<E extends string>` also admit a widened `string` (unlike `LiteralFields<E>` in `refusedAt`), silently breaking the documented guarantee that a misspelt tag/fault is a compile error, and `faulted` duplicates `failureWhere`.
   - **Concrete change:** Narrow at the boundary with a type-predicate `failureWhere` and small distributive narrowing types:
     ```ts
     type LiteralString<S> = S extends string ? (string extends S ? never : S) : never

     type NarrowReason<E, T> = E extends { readonly reason: infer R }
     	? [Extract<R, { readonly _tag: T }>] extends [never]
     		? never
     		: E & { readonly reason: Extract<R, { readonly _tag: T }> }
     	: never

     type NarrowField<E, K extends keyof E, V> = E extends unknown
     	? [Extract<E[K], V>] extends [never]
     		? never
     		: E & { readonly [P in K]: Extract<E[K], V> }
     	: never

     const failureWhere = <E, F extends E>(
     	result: AnyResult<unknown, E>,
     	holds: (failure: E) => failure is F,
     	wanted: string,
     	operator: string,
     	why: Why
     ): F => { /* unchanged body, now returning F */ }

     export function refused<
     	E extends { readonly reason: { readonly _tag: string } },
     	const T extends LiteralString<NoInfer<E["reason"]["_tag"]>>
     >(result: AnyResult<unknown, E>, tag: T, ...why: Why): NarrowReason<E, T>

     export function throwsRefused<const T extends CompileReasonTag>(
     	thunk: () => unknown,
     	tag: T,
     	...why: Why
     ): CompileError & { readonly reason: Extract<CompileReason, { readonly _tag: T }> }

     export function refusedAt<E, K extends LiteralFields<E>, const V extends NoInfer<E[K]>>(
     	result: AnyResult<unknown, E>,
     	field: K,
     	value: V,
     	...why: Why
     ): NarrowField<E, K, V>

     export function faulted<E extends string>(
     	result: AnyResult<unknown, E>,
     	fault: LiteralString<NoInfer<E>>,
     	...why: Why
     ): void {
     	failureWhere(result, (e): e is E => e === fault, `the fault ${fault}`, "faulted", why)
     }
     ```
     Delete `artifactRefusal` and `refusedKeys` outright (`refused(r, "MalformedArtifact").reason` and `refused(r, "UnrepresentableKey").reason.keys` already carry the exact narrowed types). Narrow `refusedKey` to take `Readonly<{ reason: Extract<CompileReason, { readonly _tag: "UnrepresentableKey" }> }>` (or `NonEmptyReadonlyArray<KeyRefusal>`) and narrow `refusalLoc` to take `Readonly<{ reason: Exclude<CompileReason, { readonly _tag: "MalformedArtifact" | "ArtifactFormat" }> }>`.
   - **What it deletes & prevents:** Deletes `artifactRefusal`, `refusedKeys`, the runtime tag check in `refusedKey`, the runtime unlocated-reason check in `refusalLoc`, and the duplicated `engineResult`/`assertionFailed` implementation in `faulted`. Makes calling `refusalLoc` on an unlocated refusal, calling `refusedKey` on another refusal, or passing a misspelt tag/fault on a widened `string` error unrepresentable at compile time.

> **Verdict: ACCEPTED** (S-TEST, small, P4). refused (assert.ts:104-116), throwsRefused (:233-260) and refusedAt (:212-225) prove the tag or field and return the unnarrowed E or CompileError. That forces artifactRefusal (:119-134) and refusedKeys (:159-171), 13 call sites in test/, to check the tag again at runtime. A type-predicate failureWhere returning the narrowed reason lets refused(r, 'MalformedArtifact').reason replace both. It is a cleanup, and per CONTRIBUTING's 'use the plainer type' the narrowing types should stay simple (Extract over the reason union). At `test/support/assert.ts:104`.

> **Status:** fixed 84a6e1a9 — failureWhere takes a type predicate; refused returns its failure typed by Extract over its reason, refusedAt by its value, throwsRefused by its tag; artifactRefusal and refusedKeys deleted, their callers reading refused(r, tag).reason, and 42 hand re-checks of a reason's tag in 32 modules deleted with them (oxlint no-unnecessary-condition refuses one left); refusedKey takes an UnrepresentableKey refusal; faulted reads failureWhere. refusalLoc keeps its check: its callers hold CompileErrors of every reason. The narrowing types stay Extract, per the verdict.

4. **`test/support/assert.ts` — `defectPrefix` and `throwsDefect`: prose prefix duplication and string slicing instead of a typed `InvariantDefect` error**
   - **Why it matters:** Violates `SKILL.md` #1, #2, and #5 ("one implementation per concept", "closed vocabularies live at their owner"). Right below `throwsRefused`, which properly matches `#compiler/core/errors.ts`'s `isCompileError(thrown)`, `throwsDefect` hardcodes a copy of the prose string `const defectPrefix = "grizzle internal invariant: "` from `core/invariant.ts`, identifies defects via `Str.startsWith(defectPrefix)(thrown.message)`, and parses the defect's payload back out with `Str.slice(defectPrefix.length)`. Any phrasing change in `core/invariant.ts` silently desynchronizes the test helper, and any unrelated/wrapped `Error` beginning with that text passes as a defect.
   - **Concrete change:** Export a tagged `InvariantDefect extends Error` class (carrying `readonly detail: string`) and `isInvariantDefect` from `#compiler/core/invariant.ts`, have `defect()` throw it, and replace `defectPrefix` + string slicing in `test/support/assert.ts`:
     ```ts
     if (!isInvariantDefect(thrown)) {
     	return assertionFailed(why, thrown, wanted, "throwsDefect", `Expected ${wanted}, got: ${messageOf(thrown)}`)
     }
     return thrown.detail
     ```
   - **What it deletes & prevents:** Deletes `defectPrefix`, `Str.startsWith`, and `Str.slice` from `test/support/assert.ts`. Makes prefix drift between `core/invariant.ts` and tests, and false matches against unrelated `Error` messages, impossible.

> **Verdict: ADAPTED** (S-TEST, small, P4). throwsDefect (assert.ts:262-293) copies the defect prefix and slices the message. The typed error already exists: packages/text/src/base/invariant.ts:25 exports class Defect carrying `met: NonEmptyReadonlyArray<MetDefect>`, which defect/invariant/defined throw. Better change: test `instanceof Defect` and return its met entries, deleting the prefix copy, rather than adding a new InvariantDefect class. core/decoder.ts:358 also hand-spells the prefix in another Error's message; it should become a Defect too, or stop impersonating one. At `test/support/assert.ts:262`.

> **Status:** fixed 84a6e1a9 — throwsDefect tests instanceof Defect and returns its met entries; defectPrefix deleted, here and in test/unit/ir/validate.fixtures.ts; core/decoder.ts UnlawfulDelivery extends Defect, its message unchanged.

5. **`test/support/oracle/verify/sql.ts` — `TextAuditor.statement`, `token`, `word`, `plBody`: impossible `(shape: StatementShape, pl: boolean)` state pair**
   - **Why it matters:** Violates `SKILL.md` #1 ("Replace clusters of booleans... with a `kind` union", "No `kind` plus fields that only some kinds use"). `TextAuditor.statement` sets `const shape: StatementShape = pl ? "other" : statementShape(tokens)` and then threads BOTH `shape: StatementShape` AND `pl: boolean

> **Verdict: ACCEPTED** (S-TEST, small, P4). TextAuditor.statement computes shape as `pl ? 'other' : statementShape(tokens)` (sql.ts:3495) and threads both shape and pl through token and word, so pl implies shape 'other', which the type does not say. Neon's finding is cut off, but the defect stands: one union, {kind:'pl'} | {kind:'sql', shape}, makes the pairing explicit. It is a cleanup. At `test/support/oracle/verify/sql.ts:3494`.

> **Status:** fixed 47758804 — the auditor takes one StatementShape, "plBody" among its values, in place of a shape and a pl flag; the pl boolean of statement, token, word and isSessionTableNotNull is deleted.
