# Neon review: the CLI: generate, migrate apply and drift (call 4 of 6)

Call `cli.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/grizzle/src/adapter/migrate/apply.ts (lines 1545 to 1613; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **`checkDriftOf` and `driftOnSession` (`packages/grizzle/src/adapter/migrate/apply.ts`, lines 1574–1596) open a PostgreSQL session before parsing `MigrationTarget`, contradicting `applyMigrations` and duplicating the parse boundary.**
   > **Status:** fixed e3c995eb — checkDriftOf and applyMigrations both run withCheckedSession, which parses every target under the connection's installation before it opens a session, so drift refuses a bad target at stage input before connecting; driftOnSession is deleted. Witness: test/unit/adapter/parse-before-connect.test.ts.
   - **Why it matters:** Violates *parse at the boundary; never re-validate inside* and *one implementation per concept*, and causes a real behavioral bug. `applyMigrations` parses `input.targets` against `connectionInstallation(input.connection)` before calling `openMigrationSession(input.connection)` ("Every target's input is checked before connecting") and hands `ReadonlyArray<Checked>` to `applyChecked`. `checkDriftOf` instead connects first and passes raw `ReadonlyArray<MigrationTarget>` to `driftOnSession`, which parses inside the live session against `session.installation`. When local targets are invalid (bad format, corrupt manifest/snapshot, mismatched installation), `grizzle drift` pays a full DB connect/handshake before refusing — or fails with a connection error instead of the target refusal when the database is unreachable. It also reads the installation from two separate places (`connectionInstallation(input.connection)` vs `session.installation`) for the same check.
   - **Concrete change:** Make `driftChecked` accept `ReadonlyArray<Checked>` like `applyChecked`, and route both `checkDriftOf` and `applyMigrations` through one shared pre-connect parse + scoped session helper:
     ```ts
     type MigrationInput = {
     	readonly connection: MigrationConnection
     	readonly targets: ReadonlyArray<MigrationTarget>
     }

     const driftChecked = Effect.fn("driftChecked")(function* (
     	session: MigrationSession,
     	checked: ReadonlyArray<Checked>
     ): Effect.fn.Return<void, MigrateError> {
     	for (const target of checked) {
     		yield* checkDrift(session, target)
     	}
     })

     const withCheckedSession = <A>(
     	input: MigrationInput,
     	run: (
     		session: MigrationSession,
     		checked: ReadonlyArray<Checked>
     	) => Effect.Effect<A, MigrateError, Scope.Scope>
     ): Effect.Effect<A, MigrateError> =>
     	Effect.scoped(
     		Effect.gen(function* () {
     			const checked = yield* Effect.fromResult(
     				checkTargets(input.targets, connectionInstallation(input.connection))
     			)
     			const session = yield* openMigrationSession(input.connection)
     			return yield* run(session, checked)
     		})
     	)

     export const checkDriftOf = Effect.fn("checkDriftOf")(function* (
     	input: MigrationInput
     ): Effect.fn.Return<void, MigrateError> {
     	return yield* withCheckedSession(input, driftChecked)
     })

     export const applyMigrations = Effect.fn("applyMigrations")(function* (
     	input: MigrationInput
     ): Effect.fn.Return<ReadonlyArray<SchemaApplyReport>, MigrateError> {
     	return yield* withCheckedSession(input, applyChecked)
     })
     ```
     (If an unattached caller earlier in `apply.ts` calls `driftOnSession` directly with raw targets, parse at that caller's boundary and delete `driftOnSession`.)
   - **What it deletes:** Raw-target parsing inside the session layer (`driftOnSession`), the duplicate inline `{ readonly connection; readonly targets }` parameter type, the duplicated `openMigrationSession` + `Effect.scoped` wiring, and the second installation lookup (`session.installation`) for target checking.
   - **Bug class eliminated:** Any migrate/drift entrypoint connecting to PostgreSQL before validating local targets, or drifting on how targets are checked against the installation.

> **Verdict: ACCEPTED** (S-PLAN, small, P3). applyMigrations checks for targets before opening a session (packages/grizzle/src/adapter/migrate/apply.ts:1603-1611), but checkDriftOf (packages/grizzle/src/adapter/migrate/apply.ts:1590-1596) connects first and only parses inside driftOnSession (apply.ts:1574-1588). An empty or invalid target set costs a connection and reports a connect error ahead of the real one; validate before connecting, as applyMigrations does. At `packages/grizzle/src/adapter/migrate/apply.ts:1590`.

2. **`applyChecked` / `surveyAll` / `lockTableHolds` (`packages/grizzle/src/adapter/migrate/apply.ts`, lines 1553–1554) validate `lockTable` imperatively after `surveyAll` returns, discarding the proof and leaking a dead field.**
   > **Status:** fixed e3c995eb — surveyAll runs lockTableHolds on the plans it makes and returns { planned, grants }, so every plan it answers has been checked against the lock table; applyChecked's separate call and the lockTable field are gone.
   - **Why it matters:** Textbook *validate, don't parse*. `surveyAll(session, checked)` returns `{ planned, grants, lockTable }`, `applyChecked` immediately calls `yield* lockTableHolds(planned, lockTable)` (which returns `void`), and `lockTable` is never referenced again in `applyChecked`. Nothing in the type of `planned` records that the lock-table invariant passed, so `surveyAll` can hand out unverified plans that a caller can pass straight to `runPlan`.
   - **Concrete change:** Enforce `yield* lockTableHolds(planned, lockTable)` inside `surveyAll` before returning, and remove `lockTable` from `surveyAll`'s return type so `applyChecked` does:
     ```ts
     const { planned, grants } = yield* surveyAll(session, checked)
     ```
     (Caveat: lines 1–1544 of `apply.ts` were not attached; if another internal caller genuinely consumes `lockTable` for something other than `lockTableHolds`, keep the field only for that consumer, while still running `lockTableHolds` inside `surveyAll` so unverified plans are never returned.)
   - **What it deletes:** The `lockTable` binding and imperative `yield* lockTableHolds(planned, lockTable)` guard in `applyChecked` (and `lockTable` from `surveyAll`'s return record if unused elsewhere).
   - **Bug class eliminated:** Constructing or executing `planned` migrations whose lock-table invariant has not been verified.

> **Verdict: ACCEPTED** (S-PLAN, small, P4). surveyAll (packages/grizzle/src/adapter/migrate/apply.ts:682-806) returns lockTable only so the caller can run lockTableHolds right after it (packages/grizzle/src/adapter/migrate/apply.ts:1553-1554). Moving the check into surveyAll keeps the survey self-contained and removes the pass-through field. At `packages/grizzle/src/adapter/migrate/apply.ts:1553`.

3. **`checkDrift`, `recordProofs`, `Checked`, and `Planned` (`packages/grizzle/src/adapter/migrate/apply.ts`, lines 1564–1565, 1579–1585) duplicate target fields across two shapes and pass them unpacked as five positional arguments.**
   > **Status:** fixed e3c995eb — as the finding's concrete change, not the verdict's DriftTarget: Checked extends ParsedTarget, Planned is { checked, plan, ledger, decoder }, and checkDrift, readDrift and recordProofs each take the one Checked. Checked is already the one value parsed before connecting, so a DriftTarget would only rename part of it.
   - **Why it matters:** Violates *one representation per concept* and *make illegal states unrepresentable*. `Checked` nests `snapshot` and `folders` under `.parsed` (`checked.parsed.snapshot`, `checked.parsed.folders`) beside `checked.statements` and `checked.proofs`, while `Planned` (`p`) copies those same four fields onto the top level (`p.snapshot`, `p.statements`, `p.proofs`, `p.folders`). Both call sites (`applyChecked` and `driftOnSession`) manually unpack all four fields into a 5-parameter positional `checkDrift(session, snapshot, statements, proofs, folders)`, and `applyChecked` unpacks `p.snapshot` and `p.proofs` again for `recordProofs`. Passing four separate fields that must come from the same target allows mixing fields across targets or silently dropping a newly required drift field when copying from `Checked` to `Planned`.
   - **Concrete change:** Embed `readonly checked: Checked` on `Planned` instead of duplicating `snapshot`, `statements`, `proofs`, and `folders` onto `Planned` (and flatten `snapshot`/`folders` onto `Checked` if `.parsed` has no independent consumer), then pass the `Checked` value directly to `checkDrift` and `recordProofs`:
     ```ts
     // signatures
     checkDrift(session: MigrationSession, target: Checked)
     recordProofs(session: MigrationSession, target: Checked, verdict: DriftVerdict)

     // in applyChecked
     for (const p of planned) {
     	const verdict = yield* checkDrift(session, p.checked)
     	yield* recordProofs(session, p.checked, verdict)
     }

     // in driftChecked
     for (const target of checked) {
     	yield* checkDrift(session, target)
     }
     ```
     (Caveat: lines 1–1544 were not attached; `driftOnSession`'s contract — "as migrate's drift stage does" — indicates `p.folders` is the target's full parsed folders rather than a narrowed subset.)
   - **What it deletes:** Four copied fields on `Planned`, manual field unpacking at both `checkDrift` call sites and `recordProofs`, three positional parameters on `checkDrift`, and one on `recordProofs`.
   - **Bug class eliminated:** Calling `checkDrift` or `recordProofs` with fields from mismatched targets, or letting `Planned`'s flattened copy drift out of sync with `Checked`.

---

**Unreviewed scope (missing attachments in call 4 of 6):** Only `packages/grizzle/src/adapter/migrate/apply.ts` lines 1545–1613 (69 lines) were attached in this prompt. None of `packages/grizzle/src/cli/*` (including `generate.ts`, `migrate.ts`, `files.ts`, `committed.ts`, `renames.ts`, `errors.ts`, etc.), `packages/grizzle/src/adapter/admission/drift.ts`, `packages/grizzle/src/adapter/migrate/*` (including `apply.ts` lines 1–1544), `sources.md`, or any contract docs were attached, so those files could not be reviewed here.

> **Verdict: ADAPTED** (S-PLAN, small, P4). The duplication is real: Planned repeats Checked's drift inputs and checkDrift takes five positional arguments (packages/grizzle/src/adapter/migrate/apply.ts:464-489, 1338, 1495). A better change is one DriftTarget record {snapshot, statements, proofs, folders} that Checked carries and Planned embeds, with checkDrift taking that record. checkDrift is exported and tests call it with [] folders (packages/grizzle/test/pg/migrate/drift-proofs.test.ts, lock-table.test.ts), so the tests need updating too. At `packages/grizzle/src/adapter/migrate/apply.ts:464`.
