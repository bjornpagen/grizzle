# Neon review: the write path: decisions and runtime binding and fill (call 4 of 4)

Call `write-runtime.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/runtime/write/steps.ts`

## Findings (verbatim)

1. **`sentWhere` accepts parted `single` steps and silently lies by returning `always`** (`packages/engine/src/runtime/write/steps.ts`: `sentWhere`, `OwnStep`)
   > **Status:** fixed 54c30d18 — a statement's text carries its step (write/program/artifact.ts FormText, FormShape, ArtifactStatement): a whole text's is a WholeStep, every own step but a single statement's, and a parted text's a SingleStep, so sentWhere takes a WholeStep and its `single` arm is gone, as is widenedStep's and served.ts's defect on a single statement sent whole
   - **Why it matters:** `sentWhere`'s own contract restricts it to statements "sent whole" and points `single` statements to `parted.ts` (`sentUnits`), because a `single` statement is conditional on its parts' `needs` and is omitted when none hold (line 42–44). Typing its parameter as `OwnStep` (which includes `{ kind: "single" }`) and handling `case "single": return always` violates "make the state impossible" and "no fallbacks": any caller that iterates `OwnStep` values and calls `sentWhere(step)` without first branching out `single` silently treats every `single` statement as unconditionally sent, breaking conditional omission and admission/needs analysis.
   - **Concrete change:** Narrow `sentWhere` to a `WholeStep` type that excludes `single`, and delete the `case "single":` arm:
     ```ts
     /** The step of a write-program statement sent whole (not parted by unit as a single statement is). */
     export type WholeStep = Exclude<OwnStep, { readonly kind: "single" }>

     export const sentWhere = (step: WholeStep): Needs => {
     	switch (step.kind) {
     		case "write":
     		case "check":
     			return step.needs
     		case "carrier":
     		case "familyWrite":
     		case "borrow":
     			return always
     	}
     }
     ```
   - **What it deletes & prevents:** Deletes the false `case "single": return always` fallback. Makes querying whole-statement send conditions on a parted `single` step a compile-time error, forcing every caller to dispatch `single` through `parted.ts` (or aggregate `part.needs` explicitly).

> **Verdict: ADAPTED** (S-WRITE, small, P4). sentWhere's single arm (runtime/write/steps.ts:206) is unreachable today: both callers send a parted text by its units (write/program/admission.ts:89-96, runtime/write/bind.ts:286-293), and the only single step is placed parted (write/program/compile.ts:1703-1717). Narrowing the parameter alone will not type-check; type a whole text's step as Exclude<OwnStep, single> and a parted text's as the single step, then delete the arm. At `packages/engine/src/runtime/write/steps.ts:206`.

2. **Carrier steps duplicate `stratum` across `WriteStep` and `CarrierCasts` and use `StratumAt | undefined` for absence** (`packages/engine/src/runtime/write/steps.ts`: `CarrierCasts`, `WriteStep` `"carrier"` arm, `stratumOf`)
   > **Status:** fixed 7f068bce — CarrierScope is the carrier step's one statement of where it runs and what it casts: `around`, `stratum`, or `member` with its stratum and the relations it casts; CarrierCasts and the step's `StratumAt | undefined` are gone, and stratumOf and the adapter's carrierAt switch over the scope
   - **Why it matters:** The `"carrier"` arm carries both `stratum: StratumAt | undefined` and `casts: CarrierCasts`, while `CarrierCasts`'s `"member"` arm duplicates `stratum: StratumAt` (evidently so consumers checking `casts.kind === "member"` do not have to narrow `step.stratum`). This violates "make illegal states unrepresentable" and "no `undefined` meaning absent", admitting two broken states:
     - `step.stratum === undefined` with `casts: { kind: "member", relations, stratum }` — a carrier "around the strata" claiming to cast member relations of a stratum (`byStratum` drops it while cast attribution assigns it to `casts.stratum`).
     - `step.stratum !== casts.stratum` — split-brain stratum on the same step.
   - **Concrete change:** Delete `CarrierCasts` and replace the `{ stratum, casts }` pair on `"carrier"` with one 3-arm discriminated union `CarrierScope` matching the three real states:
     ```ts
     export type CarrierScope =
     	| { readonly kind: "around" }
     	| { readonly kind: "stratum"; readonly stratum: StratumAt }
     	| {
     			readonly kind: "member"
     			readonly stratum: StratumAt
     			readonly relations: NonEmptyReadonlyArray<StoredRelationName>
     	  }
     ```
     On `WriteStep`:
     ```ts
     	| {
     			readonly kind: "carrier"
     			readonly carriers: NonEmptyReadonlyArray<CarrierName>
     			readonly scope: CarrierScope
     	  }
     ```
     And in `stratumOf`:
     ```ts
     case "carrier":
     	switch (step.scope.kind) {
     		case "around":
     			return undefined
     		case "stratum":
     		case "member":
     			return step.scope.stratum
     	}
     ```
   - **What it deletes & prevents:** Deletes `CarrierCasts`, `stratum: StratumAt | undefined` on `"carrier"`, the second `stratum` field, and any downstream `step.stratum !== undefined` guards. Makes stratumless member carriers and split-brain carrier strata unrepresentable.

> **Verdict: ACCEPTED** (S-WRITE, small, P4). The carrier step holds `stratum: StratumAt | undefined` beside CarrierCasts, whose member arm repeats the stratum (runtime/write/steps.ts:31-37, 59-64); the one producer of member casts sets both equal (write/program/compile.ts:1599-1605) and the adapter reads casts.stratum (packages/grizzle/src/adapter/outcomes/index.ts:153). Neon's three-arm CarrierScope makes a mismatch unrepresentable. At `packages/engine/src/runtime/write/steps.ts:31`.

3. **`single` steps admit empty `parts` and cross-stratum parts via nested `WriteStep`** (`packages/engine/src/runtime/write/steps.ts`: `WriteStep` `"single"` arm, `WritePart`, `RowsStep`, `writeRows`)
   > **Status:** fixed 7f068bce — a single step's parts are a NonEmpty of SinglePart, each a WriteAction (action, relation, result, needs) and its width, the nested WritePart step gone, so RowsStep picks from WriteAction and writeRows reads a single statement's parts as a family write's
   - **Why it matters:** First, `single.parts` is `ReadonlyArray<WritePart>` instead of `NonEmptyReadonlyArray<WritePart>` (unlike `FamilyWriteStep.parts` and `carrier.carriers`), admitting a 0-part `single` statement. Second, `WritePart` wraps a full `step: Extract<WriteStep, { readonly kind: "write" }>`, duplicating `stratum: StratumAt` (plus a redundant constant `kind: "write"`) inside a `single` step that already carries `stratum: StratumAt`. That allows parts whose `part.step.stratum` disagrees with `single.stratum` or with sibling parts, and creates an artificial asymmetry with flat `FamilyPart` (`part.step` vs `part` in `writeRows` and `Extract<WriteStep, ...>` in `RowsStep`).
   - **Concrete change:** Factor the shared per-action fields into `WriteAction`, flatten and export `WritePart`, and require non-empty `parts` on `SingleWriteStep`:
     ```ts
     export interface WriteAction {
     	/** The action's index in its stratum (ir.strata[stratum].actions). */
     	readonly action: ActionAt
     	readonly relation: StoredRelationName
     	readonly result: WriteStepResult
     	readonly needs: Needs
     }

     export interface WriteActionStep extends WriteAction {
     	readonly kind: "write"
     	readonly stratum: StratumAt
     }

     export interface WritePart extends WriteAction {
     	readonly width: number
     }

     export interface SingleWriteStep {
     	readonly kind: "single"
     	readonly stratum: StratumAt
     	readonly parts: NonEmptyReadonlyArray<WritePart>
     }

     export type RowsStep = Pick<WriteAction, "relation" | "result">
     ```
   - **What it deletes & prevents:** Deletes the nested `part.step` wrapper, the duplicate `stratum` and `kind: "write"` fields on every part, and the `Extract<WriteStep, { readonly kind: "write" }>` type extraction in `WritePart` and `RowsStep`. Makes empty `single` statements and cross-stratum `single` parts unrepresentable, and makes `WritePart` directly satisfy `RowsStep` just like `FamilyPart`.

> **Verdict: ACCEPTED** (S-WRITE, small, P4). The single step's parts are a plain ReadonlyArray (runtime/write/steps.ts:78) though its one producer maps a NonEmpty (write/program/compile.ts:1709), and each WritePart wraps a whole write step that repeats the stratum (steps.ts:124-127). Make parts NonEmpty and flatten WritePart to the action's fields plus width, so RowsStep reads it as it reads FamilyPart. At `packages/engine/src/runtime/write/steps.ts:78`.

4. **`writeRows` / `taggedRows` is $O(P \cdot R)$ with $O(P \cdot R)$ temporary array allocations on the write hot path and duplicates tagged-row dispatch** (`packages/engine/src/runtime/write/steps.ts`: `taggedRows`, `writeRows`)
   > **Status:** fixed ce4a2f5c — a single statement's and a family write's rows are read into their parts in one pass, each row to the part its tag names, a tag past the parts (a riding read-back's) read into none
   - **Why it matters:** For a `single` or `familyWrite` statement with $P$ parts and $R$ returned rows, `writeRows` maps over all $P$ parts and calls `taggedRows`, which scans all $R$ rows via `rows.flatMap(...)` per part. That is $O(P \cdot R)$ time and $P \cdot R$ short-lived singleton/empty array allocations on every multi-part write execution — far above the first-principles $O(P + R)$ single-pass bound (a performance bug under the settled rules). It also duplicates the tagged-row dispatch between `single` and `familyWrite`.
   - **Concrete change:** Delete `taggedRows` and partition rows in one $O(P + R)$ pass directly into the final `WriteStepRows` buckets indexed by `Number(raw)` (dense array lookup, zero `Map` or `String(tag)` allocations; combined with item 3, `single` and `familyWrite` share one helper):
     ```ts
     export interface WriteStepRows {
     	readonly step: RowsStep
     	readonly rows: ReadonlyArray<ReadonlyArray<OutputText>>
     	readonly returned: FamilyPart["rows"]
     }

     const partitionTagged = <P extends RowsStep & { readonly width: number }>(
     	parts: NonEmptyReadonlyArray<P>,
     	rows: ReadonlyArray<ReadonlyArray<OutputText>>,
     	returned: (part: P) => FamilyPart["rows"]
     ): ReadonlyArray<WriteStepRows> => {
     	const buckets: ReadonlyArray<{
     		readonly step: P
     		readonly rows: Array<ReadonlyArray<OutputText>>
     		readonly returned: FamilyPart["rows"]
     	}> = parts.map((part) => ({ step: part, rows: [], returned: returned(part) }))
     	for (const row of rows) {
     		const raw = row[0]
     		if (raw === undefined || raw.length === 0) continue
     		const bucket = buckets[Number(raw)]
     		if (bucket !== undefined) bucket.rows.push(row.slice(1, 1 + bucket.step.width))
     	}
     	return buckets
     }
     ```
     And in `writeRows`:
     ```ts
     case "single":
     	return partitionTagged(step.parts, rows, () => "facts")
     case "familyWrite":
     	return partitionTagged(step.parts, rows, (part) => part.rows)
     ```
   - **What it deletes & prevents:** Deletes `taggedRows`, the duplicated `parts.map(...)` branches in `writeRows`, and $O(P \cdot R)$ scanning and temporary array allocation on the write hot path. Eliminates quadratic degradation as statements pack more parts and return more rows.

> **Verdict: ACCEPTED** (S-WRITE, small, P3). writeRows calls taggedRows once per part, and taggedRows scans all rows with a flatMap that allocates an array per row (runtime/write/steps.ts:133-140, 158-169): O(parts x rows) on every single or family statement's result, at runtime. Partition the rows once into per-tag buckets, ignoring tags past the parts (riding read-backs' rows), as Neon proposes. At `packages/engine/src/runtime/write/steps.ts:133`.

5. **`byStratum` is $O(K \cdot N)$ across multiple passes with intermediate wrapper allocations** (`packages/engine/src/runtime/write/steps.ts`: `byStratum`, `@bjornpagen/grizzle-text/base/array` imports `indices` and `maxOf`)
   > **Status:** wrong — byStratum runs over a program's statements and strata, compile-time counts, once per outcome; immaterial
   - **Why it matters:** For $N$ statements across $K$ strata, `byStratum` calls `statements.flatMap(...)` (allocating $N$ `{ stratum, statement }` wrapper objects and $N$ temporary arrays), then `placed.map(...)` for `maxOf`, then `indices(K).map((s) => placed.filter(...).map(...))`, rescanning all $N$ entries once per stratum ($O(K \cdot N)$ time and $2K$ extra arrays). The first-principles bound is a single $O(N + K)$ pass with no intermediate wrappers.
   - **Concrete change:** Replace `byStratum` with a single-pass bucket fill and delete the now-unused `indices` and `maxOf` imports:
     ```ts
     export const byStratum = <S extends { readonly step: WriteStep }>(
     	statements: ReadonlyArray<S>
     ): ReadonlyArray<ReadonlyArray<S>> => {
     	const buckets: Array<Array<S>> = []
     	for (const statement of statements) {
     		const stratum = stratumOf(statement.step)
     		if (stratum === undefined) continue
     		const existing = buckets[stratum]
     		if (existing !== undefined) {
     			existing.push(statement)
     		} else {
     			while (buckets.length < stratum) buckets.push([])
     			buckets.push([statement])
     		}
     	}
     	return buckets
     }
     ```
   - **What it deletes & prevents:** Deletes the `@bjornpagen/grizzle-text/base/array` import (`indices`, `maxOf`), all `{ stratum, statement }` wrapper allocations, `flatMap` temporaries, and $O(K \cdot N)$ rescanning.

> **Verdict: REJECTED**. byStratum (runtime/write/steps.ts:214-227) runs over a program's statements and strata, both compile-time counts in the tens, once per outcome; the K x N rescan touches no data-sized input and is immaterial. Harmless. At `packages/engine/src/runtime/write/steps.ts:214`.

6. **`removedTag` uses a non-exhaustive ternary over `DeleteResult["mode"]`** (`packages/engine/src/runtime/write/steps.ts`: `removedTag`)
   > **Status:** fixed ce4a2f5c — removedTag is an exhaustive switch over its result's mode
   - **Why it matters:** `result.mode === "exact" ? "delete" : "displaced"` hides a `default` branch inside a ternary, violating exhaustive dispatch over tags. Neither TypeScript nor switch-exhaustiveness lint rules will catch a newly added `DeleteResult["mode"]` variant; any future delete mode will silently tag its removed facts as `"displaced"`.
   - **Concrete change:** Replace the conditional with a total table keyed by `DeleteResult["mode"]` (or an exhaustive `switch (result.mode)` covering every literal arm with no `default`):
     ```ts
     const removedTagByMode: Readonly<Record<DeleteResult["mode"], RemovedTag>> = {
     	exact: "delete",
     	// explicitly list every other DeleteResult["mode"] literal -> "displaced"
     }

     export const removedTag = (result: DeleteResult): RemovedTag => removedTagByMode[result.mode]
     ```
   - **What it deletes & prevents:** Deletes the implicit-default ternary branch. Makes adding or renaming a `DeleteResult["mode"]` without updating `removedTag` a compile-time error instead of silent row misclassification.

> **Verdict: ACCEPTED** (S-WRITE, small, P4). removedTag (runtime/write/steps.ts:22-23) maps DeleteResult's mode ('exact' or 'displacing', write/insert/statement.ts:198) by a ternary, so a new mode would silently tag as displaced. Use an exhaustive switch. At `packages/engine/src/runtime/write/steps.ts:22`.

7. **Distinct indices and names inside `WriteStep` remain unbranded primitives beside branded peers** (`packages/engine/src/runtime/write/steps.ts`: `WriteStep`, `WritePart`)
   > **Status:** fixed 7f068bce — the carrier step's and CarrierResult's names are CarrierNames, and an action's position is an ActionAt beside StratumAt (ir/stratum.ts), typing a write step's and a part's action, the planner's PlanAction index and the witness's StatementAt actions; widths and tags stay numbers, counts and positions, as the verdict says
   - **Why it matters:** `steps.ts` already brands `StratumAt`, `StoredRelationName`, `EntryName`, and `OutputText`, yet leaves directly adjacent distinct domains unbranded:
     - `write.action: number` (index into `ir.strata[stratum].actions`), `WritePart.width: number` (column count), and `tag: number` (part position inside `single.parts`) are all bare `number`s — in a `single` statement, a part's `tag` is not necessarily its stratum `action` index, so mixing them compiles silently.
     - `carrier.carriers: NonEmptyReadonlyArray<string>` (carrier/setting names) and `readBack.name: string` (read-back identifier) are bare `string`s right beside `StoredRelationName` and `EntryName`.
     Violates "brand what is distinct".
   - **Concrete change:** Mint nominal brands at their declaring modules (`ActionAt` beside `StratumAt`, `CarrierName` at `sql/carriers.ts`, `ReadBackName` at read-back declaration) and use them in `WriteAction`, `WriteStep["carrier"]`, and `WriteStep["readBack"]`:
     ```ts
     readonly action: ActionAt
     readonly carriers: NonEmptyReadonlyArray<CarrierName>
     readonly name: ReadBackName
     ```
   - **What it deletes & prevents:** Eliminates accidental interchange of stratum action indices with `single` part tags or column widths, and interchange of carrier setting names, read-back names, relation names, and entry names at compile time.

> **Verdict: ADAPTED** (S-WRITE, small, P4). The carrier step's names are plain strings (runtime/write/steps.ts:60) though CarrierName is already a brand (sql/naming.ts:78), and the action index is a bare number (steps.ts:44). Use CarrierName here and in CarrierResult and brand the action index as StratumAt is; branding widths and tags, which are counts and positions, adds nothing. At `packages/engine/src/runtime/write/steps.ts:60`.
