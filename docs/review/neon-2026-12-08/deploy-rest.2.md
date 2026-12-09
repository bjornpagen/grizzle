# Neon review: deploy: migration plan, ledger, rendering, snapshots, with their contract (call 2 of 4)

Call `deploy-rest.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/deploy/diff/plan.ts`

## Findings (verbatim)

1. **`Step` (`Slot × Draft`) makes illegal slot/action pairings, coalescing bypasses, and orphaned placeholder defaults representable** (`packages/engine/src/deploy/diff/plan.ts`: `Step`, `Draft`, `Action`, `TableSlot`, `isTableSlot`, `CommentSlot`).
   - **Why it matters:** `Step` is `{ readonly slot: Slot; readonly draft: Draft }`, allowing all `37 × 7 = 259` combinations even though `plan.ts`'s own contract forbids almost all of them (violating SKILL.md #1 and #2):
     - `alteration` is only legal in `TableSlot` (`"structure" | "structure.constraints"`), yet `Step` permits it in non-transactional `"indexes.concurrent"` or in `CommentSlot`s, forcing the runtime predicate `isTableSlot` to exist.
     - Conversely, `{ kind: "statement", statement: AlterTable }` is permitted inside `TableSlot`, silently bypassing per-table coalescing (causing multiple full table rewrites in `Structure`) and silently skipping `placeholderDefaultsDropped`.
     - `addColumnPlaceholder` is an `AlterTableAction` permitted inside `"structure.constraints"` alterations (which run after `structure.fill`/`structure.backfill`/`structure.recheck`) and inside plain `statement: AlterTable` steps, where `placeholderDefaultsDropped` is never emitted — leaving the placeholder as the permanent column `DEFAULT`.
     - `fill` is only legal in `"structure.fill"`, and `"structure.fill"` holds only `fill`; `CommentSlot`s hold only `COMMENT` statements; `zones` belongs only in `"setup"` ("before anything changes"); `violation` belongs only in law-checking slots (`"setup" | "structure.recheck" | "validate"`).
   - **Concrete change:** Collapse `Step` and `Draft` into one discriminated union where each arm names its exact legal `slot` type and exact legal statement/action subset (shown below using the structured `Slot` coordinates from item 2, and `Option.Option` from Effect for `fill.anchor` in place of bare `| undefined`):
     ```ts
     type NonAlterTableStatement = Exclude<SqlStatement, AlterTable>
     type NonPlaceholderAction = Exclude<AlterTableAction, { readonly kind: "addColumnPlaceholder" }>
     type PlainAlterTable = {
     	readonly kind: "alterTable"
     	readonly table: ObjectName
     	readonly actions: NonEmptyReadonlyArray<NonPlaceholderAction>
     }
     type NonTableSlotStatement = NonAlterTableStatement | PlainAlterTable
     type CommentStatement = Extract<SqlStatement, { readonly kind: "comment" }> // the AST's COMMENT node

     export type StructureSlot = { readonly file: "structure"; readonly stage: "main" }
     export type ConstraintsSlot = { readonly file: "structure"; readonly stage: "constraints" }
     export type TableSlot = StructureSlot | ConstraintsSlot
     export type FillSlot = { readonly file: "structure"; readonly stage: "fill" }
     export type ViolationSlot =
     	| { readonly file: "setup"; readonly stage: "main" }
     	| { readonly file: "structure"; readonly stage: "recheck" }
     	| { readonly file: "validate"; readonly stage: "main" }
     export type GeneralNonTableSlot = Exclude<BodySlot, TableSlot | FillSlot>

     export type Step =
     	| { readonly kind: "statement"; readonly slot: TableSlot; readonly statement: NonAlterTableStatement }
     	| { readonly kind: "statement"; readonly slot: GeneralNonTableSlot; readonly statement: NonTableSlotStatement }
     	| { readonly kind: "comment"; readonly slot: CommentSlot; readonly statement: CommentStatement }
     	| {
     			readonly kind: "alteration"
     			readonly slot: StructureSlot
     			readonly table: ObjectName
     			readonly actions: NonEmptyReadonlyArray<AlterTableAction>
     	  }
     	| {
     			readonly kind: "alteration"
     			readonly slot: ConstraintsSlot
     			readonly table: ObjectName
     			readonly actions: NonEmptyReadonlyArray<NonPlaceholderAction>
     	  }
     	| {
     			readonly kind: "fill"
     			readonly slot: FillSlot
     			readonly table: ObjectName
     			readonly fields: NonEmptyReadonlyArray<SetAside>
     			readonly anchor: Option.Option<GenerationAnchor>
     	  }
     	| { readonly kind: "violation"; readonly slot: ViolationSlot; readonly law: LawId; readonly query: OperandSelect }
     	| {
     			readonly kind: "zones"
     			readonly slot: { readonly file: "setup"; readonly stage: "main" }
     			readonly roster: DeclaredName
     			readonly zones: NonEmptyReadonlyArray<string>
     	  }
     	| {
     			readonly kind: "loss"
     			readonly slot: Exclude<BodySlot, FillSlot>
     			readonly schema: string
     			readonly abandoned: NonEmptyReadonlyArray<AbandonedSchema>
     			readonly statement: NonTableSlotStatement
     	  }
     	| {
     			readonly kind: "confirm"
     			readonly slot: Exclude<BodySlot, FillSlot>
     			readonly note: string
     			readonly instruction: string
     			readonly keep: NonEmptyReadonlyArray<NonTableSlotStatement>
     	  }
     ```
   - **Deletes:** `isTableSlot`, the separate `Step` wrapper (`{ slot, draft }`), bare `| undefined` on `fill.anchor`, and downstream runtime guards defending against invalid `(slot, draft)` pairs.
   - **Bug class made impossible:** Misplaced actions across phases or non-transactional files, raw `AlterTable` statements silently bypassing single-rewrite coalescing in `TableSlot`, `addColumnPlaceholder` leaking into slots that never emit `DROP DEFAULT`, and non-comment steps landing in comment slots.

> **Verdict: REJECTED**. Differ.push folds every alterTable statement in a table slot into that table's one alteration (diff.ts:1325-1334). An alteration is drafted only through alter(slot: TableSlot), and placeholders arise only in Structure's alteration. So neither a coalescing bypass nor an orphaned DROP DEFAULT is reachable, and a type per slot would be churn with no defect behind it. At `packages/engine/src/deploy/diff/diff.ts:1325`.

> **Status:** wrong — no reachable pairing: Differ.push folds every alterTable statement drafted in a table slot into its table's one alteration (alteredBy), an alteration is drafted only through alter(TableSlot), and placeholders arise only in Structure's alteration; the DROP DEFAULT now comes from alterationStatements alone (823e7e2d), so no slot can drop it.

2. **Inverted, duplicated slot-to-file mapping leaves contiguity, comments-last, and comment-ownership invariants unchecked** (`packages/engine/src/deploy/diff/plan.ts`: `slots`, `Slot`, `CommentSlot`, `SlotsFile`, `slotsFile`, `setupFile`..`revalidateFile`, `slotFile`, `isCommentSlot`).
   - **Why it matters:** The domain structure is 7 ordered files, each owning its ordered body slots followed by its comments slot. Encoding it backwards as a 37-element flat `slots` array, 7 unexported mutable objects (`validateFile` and `revalidateFile` share identical `{ kind, phase, transaction }` and can only be told apart by reference equality or `comments` string), and a parallel 37-key `slotFile` map repeats every slot name 2–3 times and leaves three invariants unenforced (violating SKILL.md #1, #5, #7, and the no-lying-type-predicates rule):
     1. Nothing prevents two slots mapped to the same `SlotsFile` from being non-adjacent in `slots`, which silently splits one file into two.
     2. Nothing prevents a file's comments slot from appearing before body slots in `slots`.
     3. `SlotsFile.comments: CommentSlot` accepts another file's comments slot (`slotsFile("setup", true, "publish.comments")` compiles), and `CommentSlot` (`Extract<Slot, `${string}.comments`>`) is verified only by the manual predicate `isCommentSlot` (`slotFile[slot].comments === slot`), which disagrees with the type if `comments` is miswired.
   - **Concrete change:** Make the files-first table the single `as const` roster, give each frozen file descriptor its typed `id`, and represent `Slot` as the structured coordinate `{ file, stage }`:
     ```ts
     const defineSlotsFile = <
     	const Id extends string,
     	const Phase extends DeployPhase,
     	const Body extends NonEmptyReadonlyArray<string>
     >(spec: {
     	readonly id: Id
     	readonly phase: Phase
     	readonly transaction: boolean
     	readonly body: Body
     }) =>
     	Object.freeze({
     		kind: "slots" as const,
     		id: spec.id,
     		phase: spec.phase,
     		transaction: spec.transaction,
     		body: Object.freeze(spec.body)
     	})

     export const slotFilesById = Object.freeze({
     	setup: defineSlotsFile({ id: "setup", phase: "setup", transaction: true, body: ["drop", "main"] }),
     	structure: defineSlotsFile({
     		id: "structure",
     		phase: "structure",
     		transaction: true,
     		body: [
     			"drop", "main", "immediate", "fill", "settle", "views",
     			"backfill", "stored", "heads", "foundings", "recheck",
     			"constraints", "worlds"
     		]
     	}),
     	indexes: defineSlotsFile({ id: "indexes", phase: "indexes", transaction: true, body: ["main"] }),
     	concurrentIndexes: defineSlotsFile({
     		id: "concurrentIndexes",
     		phase: "indexes",
     		transaction: false,
     		body: ["main"]
     	}),
     	validate: defineSlotsFile({ id: "validate", phase: "validate", transaction: true, body: ["main", "retrigger"] }),
     	publish: defineSlotsFile({
     		id: "publish",
     		phase: "publish",
     		transaction: true,
     		body: [
     			"attach", "references", "main", "drop", "roles", "worlds",
     			"grants", "defaults", "removed", "validate"
     		]
     	}),
     	revalidate: defineSlotsFile({ id: "revalidate", phase: "validate", transaction: true, body: ["main"] })
     })

     export const slotFiles = [
     	slotFilesById.setup,
     	slotFilesById.structure,
     	slotFilesById.indexes,
     	slotFilesById.concurrentIndexes,
     	slotFilesById.validate,
     	slotFilesById.publish,
     	slotFilesById.revalidate
     ] as const

     export type FileId = keyof typeof slotFilesById
     export type SlotsFile = (typeof slotFiles)[number]
     export type BodySlot = {
     	readonly [F in FileId]: {
     		readonly file: F
     		readonly stage: (typeof slotFilesById)[F]["body"][number]
     	}
     }[FileId]
     export type CommentSlot = {
     	readonly [F in FileId]: { readonly file: F; readonly stage: "comments" }
     }[FileId]
     export type Slot = BodySlot | CommentSlot

     export const slotFile = <S extends Slot>(slot: S): (typeof slotFilesById)[S["file"]] =>
     	slotFilesById[slot.file]
     ```
     `planFiles` now iterates `slotFiles` directly and emits `[...file.body, "comments"]` in O(|steps| + 37) without scanning `slots` or comparing object references.
   - **Deletes:** The 37-element `slots` array, the 37-entry `slotFile` object, the 7 unexported `const ...File` variables, the `slotsFile` factory, `SlotsFile.comments`, the template-literal `CommentSlot` type, and the manual `isCommentSlot` predicate (replaced everywhere by `slot.stage === "comments"`, narrowed automatically by TypeScript).
   - **Bug class made impossible:** Non-contiguous slots for one file, comments slots ordered before body slots, a file naming another file's comments slot, drift between `slots`/`slotFile`/`CommentSlot`/`isCommentSlot`, and fragile reference-equality checks distinguishing `validateFile` from `revalidateFile`.

> **Verdict: ADAPTED** (S-PLAN, small, P4). slots (plan.ts:148-186), the slot-to-file map (plan.ts:229-267) and SlotsFile.comments state one roster twice, and nothing checks that a file's slots are contiguous (phases/files.ts:18-31 runsOf would split such a file). Better: derive slots, slotFile and CommentSlot from one files-first roster, where each file lists its phase, its transaction, its body stages and then its comments, and keep Slot as the string union. isCommentSlot is used only by the test fixture rosters.fixtures.ts:481. At `packages/engine/src/deploy/diff/plan.ts:148`.

> **Status:** fixed d8d04e46 — plan.ts slotRoster lists the files in order, each { phase, transaction, body, comments }, and Slot, CommentSlot, slotFiles, slots and slotFile are derived from it, so a file's slots are contiguous by construction and Slot stays the string union; the slots array literal, the slotFile record, the seven ...File constants and slotsFile, SlotsFile.kind, the template-literal CommentSlot, isCommentSlot and phases/files.ts runsOf, FileRun and fileRuns deleted.

3. **`draftedStatements` silently omits the `DROP DEFAULT` `AlterTable` executed for placeholder columns, and `placeholderDefaultsDropped` uses bare `| undefined`** (`packages/engine/src/deploy/diff/plan.ts`: `draftedStatements`, `placeholderDefaultsDropped`).
   - **Why it matters:** This is a real contract bug. `plan.ts` states that an `alteration` containing `addColumnPlaceholder` runs two `ALTER TABLE` statements — `alterationStatement(table, actions)` followed by `placeholderDefaultsDropped(table, actions)` — yet `draftedStatements` ("The statements a drafted step runs") returns only `[alterationStatement(draft.table, draft.actions)]` and drops the `DROP DEFAULT` statement. Any caller using `draftedStatements` to audit, count, or analyze every `SqlStatement` in a plan silently misses every placeholder `DROP DEFAULT`. In addition, `placeholderDefaultsDropped` returns `AlterTable | undefined` instead of `Option.Option<AlterTable>` (violating SKILL.md #3 and the Effect vocabulary rule).
   - **Concrete change:** Have `placeholderDefaultsDropped` accept `NonEmptyReadonlyArray<AlterTableAction>` and return `Option.Option<AlterTable>`, and emit it from `draftedStatements`:
     ```ts
     export const placeholderDefaultsDropped = (
     	table: ObjectName,
     	actions: NonEmptyReadonlyArray<AlterTableAction>
     ): Option.Option<AlterTable> => {
     	const dropped = actions.flatMap((a) => (a.kind === "addColumnPlaceholder" ? [a.column.name] : []))
     	return isNonEmpty(dropped)
     		? Option.some({
     				kind: "alterTable",
     				table,
     				actions: mapNonEmpty(dropped, (column) => ({ kind: "dropDefault", column }))
     			})
     		: Option.none()
     }
     ```
     and in `draftedStatements`:
     ```ts
     case "alteration": {
     	const main = alterationStatement(draft.table, draft.actions)
     	return Option.match(placeholderDefaultsDropped(draft.table, draft.actions), {
     		onNone: () => [main],
     		onSome: (drop) => [main, drop]
     	})
     }
     ```
   - **Deletes:** Ad-hoc `!== undefined` branching at callers of `placeholderDefaultsDropped`, and the discrepancy between executed `AlterTable` statements and `draftedStatements`.
   - **Bug class made impossible:** Statement auditors or analyzers silently missing emitted `DROP DEFAULT` statements on placeholder columns.

> **Verdict: ADAPTED** (S-PLAN, small, P3). draftedStatements (plan.ts:493-507) omits the placeholders' DROP DEFAULT, which locks/demand.ts draftSteps (2797-2806) and render/sql.ts spellAction each derive again. Its current consumers (generate.ts:332, diff.ts:4028, demand.ts:2926) give no wrong answer, but there are three definitions of the statements a draft runs. Make draftedStatements include the DROP DEFAULT and derive the other two from it. Keep `| undefined` rather than the proposed Option type, as the repo does elsewhere. At `packages/engine/src/deploy/diff/plan.ts:493`.

> **Status:** fixed 823e7e2d — plan.ts alterationStatements is the one reading of what an alteration runs (its ALTER TABLE, then each placeholder column's DROP DEFAULT); draftedStatements, render/sql.ts spellAlteration and locks/demand.ts draftSteps all read it, placeholderDefaultsDropped and its two `=== undefined` ternaries deleted.

4. **`Rename` permits cross-kind renames despite its "two sides of one kind" invariant** (`packages/engine/src/deploy/diff/plan.ts`: `Rename`, `Declarations.renames`).
   - **Why it matters:** `Rename`'s own contract says `"its two sides of one kind"`, yet `{ readonly from: Named; readonly to: Named }` is the Cartesian product `Named × Named`, admitting every cross-kind pair (e.g., renaming a relation to a login or a field to a handle). Worse, even `{ from: A; to: A } | { from: B; to: B }` does not allow TypeScript to narrow `rename.to` when switching on a nested property of `rename.from`; the discriminant must sit at the top level of `Rename`. Furthermore, `Named` comes from `#compiler/core/errors.ts` (diagnostics over all named objects), whereas `Declarations` restricts renames and drops strictly to stored-state kinds (stored relation, field, handle, login). Violates SKILL.md #1 and #2.
   - **Concrete change:** Narrow `Rename` (and `Declarations.drops`) to stored-state `Named` variants and lift the discriminant (`kind`, or `_tag` if Effect-tagged) to the top level of `Rename`:
     ```ts
     type SameKindRename<N extends { readonly kind: string }> = N extends unknown
     	? {
     			readonly kind: N["kind"]
     			readonly from: Omit<N, "kind">
     			readonly to: Omit<N, "kind">
     	  }
     	: never

     export type Rename = SameKindRename<StoredNamed> // or SameKindRename<Named> if Named is already stored-state-only
     ```
     Switching once on `rename.kind` narrows both `rename.from` and `rename.to` simultaneously.
   - **Deletes:** Every downstream kind-equality check between `rename.from` and `rename.to`, and every redundant second narrowing of `rename.to` after narrowing `rename.from`.
   - **Bug class made impossible:** Cross-kind renames passing declaration parsing into diffing, and runtime kind mismatches between `from` and `to`.

> **Verdict: ACCEPTED** (S-PLAN, small, P4). Rename is {from: Named, to: Named} (plan.ts:23-26). Cross-kind renames are refused at parse (packages/grizzle/src/cli/renames.ts:254), but the type does not record that, so declared.ts:280, 315, 366 and 396 each check both kinds again. A distributive same-kind union states the rule once. At `packages/engine/src/deploy/diff/plan.ts:23`.

> **Status:** fixed 2edfd306 — Rename is a union over Named's kinds, each arm's `kind` naming both its sides', built by plan.ts renameOf (the one place two names become a rename, or none across kinds); the second kind comparison in declared.ts's four loops, in rosterFates and in rosterRenames, and cli sameNamed's four `b.kind === …` tests deleted.

5. **`alterationPass` uses a non-exhaustive fallback over `a.constraint.kind`, and `alterTablePasses` exposes 4 unreachable PostgreSQL-internal passes** (`packages/engine/src/deploy/diff/plan.ts`: `alterTablePasses`, `AlterTablePass`, `alterationPass`).
   - **Why it matters:**
     1. Inside `alterationPass`, `case "addConstraint":` dispatches with `a.constraint.kind === "check" || a.constraint.kind === "foreignKey" ? "addOtherConstraint" : "addIndexConstraint"` instead of an exhaustive `switch` (violating SKILL.md #6). Any new `TableConstraint` variant (e.g., PG 18/19 catalogued `NOT NULL` table constraints or exclusion constraints) silently falls into `"addIndexConstraint"` instead of failing to compile.
     2. `alterTablePasses` mirrors PostgreSQL's internal C enum verbatim, including 4 passes (`"oldIndex"`, `"oldConstraint"`, `"addConstraint"`, `"addIndex"`) that `alterationPass` can never return for any `AlterTableAction` (they are synthesized only inside `tablecmds.c`). Exposing unreachable union arms forces dead cases in exhaustive switches/records over `AlterTablePass` (violating SKILL.md #1 and #5), and sorting via `alterTablePasses.indexOf(alterationPass(a))` performs a linear scan on every comparison.
   - **Concrete change:** Delete the 4 unreachable passes, export an O(1) exhaustive rank table, and make `a.constraint.kind` dispatch exhaustive:
     ```ts
     export const alterTablePasses = [
     	"drop",
     	"alterType",
     	"addColumn",
     	"setExpression",
     	"columnAttributes",
     	"addIndexConstraint",
     	"addOtherConstraint",
     	"misc"
     ] as const
     export type AlterTablePass = (typeof alterTablePasses)[number]

     export const alterTablePassOrder: { readonly [P in AlterTablePass]: number } = {
     	drop: 0,
     	alterType: 1,
     	addColumn: 2,
     	setExpression: 3,
     	columnAttributes: 4,
     	addIndexConstraint: 5,
     	addOtherConstraint: 6,
     	misc: 7
     }
     ```
     and in `alterationPass`:
     ```ts
     case "addConstraint":
     	switch (a.constraint.kind) {
     		case "check":
     		case "foreignKey":
     			return "addOtherConstraint"
     		case "primaryKey":
     		case "unique":
     			return "addIndexConstraint"
     	}
     ```
   - **Deletes:** 4 unreachable members of `AlterTablePass`, any dead branches handling them, the non-exhaustive ternary, and `indexOf` scans in pass-order sorting.
   - **Bug class made impossible:** Silent misclassification of a newly added `TableConstraint` kind into the wrong PostgreSQL `ALTER TABLE` pass (breaking subcommand ordering inside merged `ALTER TABLE`s).

> **Verdict: ADAPTED** (S-PLAN, small, P4). alterationPass's ternary over constraint kinds (plan.ts:337-340) is not exhaustive. It sends exclude to addIndexConstraint, which is correct (sql/ast.ts:1635-1660), so no pass is wrong today. Make it an exhaustive switch that names exclude. Keep all twelve passes, which mirror PostgreSQL's AlterTablePass roster, rather than deleting four. At `packages/engine/src/deploy/diff/plan.ts:337`.

> **Status:** fixed 823e7e2d — alterationPass reads constraintPass, a record over every TableConstraint kind (exclude named beside primaryKey and unique), so a new kind fails to compile; the twelve passes stay as tablecmds.c lists them, as the verdict asks.

6. **`Declarations.writes` and `MigrationPlan.keptViews` use arrays where their own contracts require uniqueness by key** (`packages/engine/src/deploy/diff/plan.ts`: `Declarations`, `DeclaredWrite`, `noDeclarations`, `MigrationPlan`, `KeptView`).
   - **Why it matters:**
     - `Declarations.writes` documents `"each relation once by the name the target declares it by"`, yet `ReadonlyArray<DeclaredWrite>` admits duplicate relations and forces `declared.ts` to re-validate uniqueness.
     - `MigrationPlan.keptViews` defines each entry `"by its object's identity"` (unlike `swaps`, whose doc explicitly requires minting order), yet `ReadonlyArray<KeptView>` admits duplicate `ident` entries and forces O(n) scans or redundant `new Map(...)` rebuilds downstream.
     - Both keys are strings (value-compared in JS `Map`), and `Map` preserves insertion order. Violates SKILL.md #1 and #2.
   - **Concrete change:** Represent both as `ReadonlyMap`s (rejecting duplicate `--writes` relations once at CLI parsing):
     ```ts
     export interface Declarations {
     	readonly renames: ReadonlyArray<Rename>
     	readonly drops: ReadonlyArray<StoredNamed>
     	readonly writes: ReadonlyMap<DeclaredName, NonEmptyReadonlyArray<DeclaredName>>
     }

     export const noDeclarations: Declarations = Object.freeze({
     	renames: [],
     	drops: [],
     	writes: new Map()
     })

     export interface MigrationPlan {
     	readonly steps: ReadonlyArray<Step>
     	readonly swaps: ReadonlyArray<Swap>
     	readonly keptViews: ReadonlyMap<ObjectIdent, CreateStoredTable>
     }
     ```
   - **Deletes:** `DeclaredWrite`, `KeptView`, duplicate-relation checks inside `declared.ts`, and linear scans or `Map` rebuilds over `plan.keptViews`.
   - **Bug class made impossible:** Duplicate `--writes` entries for one relation reaching `declared.ts`, duplicate `keptViews` entries for one stored table, and O(n²) lookup loops over `keptViews`.

> **Verdict: REJECTED**. A duplicate --writes is refused at parse (packages/grizzle/src/cli/renames.ts:74, 'twice'), and keptViews gets one entry per view (deploy/snapshot/build.ts:459). Neither array can hold a repeat. At `packages/grizzle/src/cli/renames.ts:74`.

> **Status:** wrong — neither array can repeat: a second --writes of one relation is refused at parse (cli/renames.ts, 'twice'), and keptViews gets one entry per stored table (snapshot/build.ts keptViews).

7. **`Swap` decomposes `ObjectName` into bare strings, and distinct identifiers across `Swap`, `SetAside`, `KeptView`, and `Action.zones` are unbranded** (`packages/engine/src/deploy/diff/plan.ts`: `Swap`, `SetAside`, `KeptView`, `Action`).
   - **Why it matters:** Every other table reference in `plan.ts` (`WrittenTable.table`, `Action.alteration.table`, `Action.fill.table`, `alterationStatement`, `placeholderDefaultsDropped`) uses `ObjectName`. `Swap` breaks this single representation with four interchangeable bare `string` fields (`schema`, `table`, `name`, `of`): swapping `name` (the minted temporary index name) and `of` (the target/previous index name it replaces) compiles silently while inverting error-to-law attribution (`folderLaws`) and data-step index exclusion (`stepReads`). Likewise, `SetAside.aside: string` (a minted staging column name) is indistinguishable from `column.name` (real column name), `KeptView.ident: string` is unbranded despite `#compiler/core/identity.ts` and `#compiler/core/ids.ts`, and `Action.zones.roster: string` drops `DeclaredName` (already imported in `plan.ts`) right beside `zones: NonEmptyReadonlyArray<string>`. Violates SKILL.md #4 and one-implementation-per-concept.
   - **Concrete change:** Reuse `ObjectName` and `DeclaredName`, and brand minted temporary names at their declaring modules (`Brand.nominal`):
     ```ts
     export interface Swap {
     	readonly table: ObjectName
     	readonly temporary: SwapIndexName // minted only by diff.ts swapName
     	readonly target: string // or branded IndexName
     }

     export interface SetAside {
     	readonly column: ColumnDef
     	readonly aside: AsideColumnName // minted only by aside.ts
     	readonly reason: RetypeReason
     }
     ```
     Use `DeclaredName` for `Action.zones.roster` (as in item 1) and a branded `ObjectIdent` from `#compiler/core/identity.ts` for `keptViews` keys (as in item 6).
   - **Deletes:** `Swap`'s duplicate `schema`/`table` decomposition and `{ schema: swap.schema, name: swap.table }` reconstruction boilerplate at call sites.
   - **Bug class made impossible:** Silently transposing `schema`/`table`/`name`/`of` in `Swap`, passing a target column name where a staging `aside` column is required (corrupting rows or dropping the wrong column in `structure.fill`/`structure.settle`), or passing a zone name as a roster's `DeclaredName`.

> **Verdict: ADAPTED** (S-PLAN, small, P4). Swap spells its schema and table as bare strings (plan.ts:466-471), while ObjectName is used for the same pair everywhere else. Use ObjectName there. The new brands proposed for SetAside, KeptView and zones are not needed, since ObjectName already carries the pair. At `packages/engine/src/deploy/diff/plan.ts:466`.

> **Status:** fixed 45030692 — Swap is { table: ObjectName; name; of }, naming its table as the rest of the plan does, and no new brand is added; Swap.schema, the bare-string Swap.table and swapName's split of its ObjectName deleted.

8. **`Loss` is a vestigial single-variant (`kind: "schema"`) union nested inside `LossDecision`** (`packages/engine/src/deploy/diff/plan.ts`: `Loss`, `LossDecision`).
   - **Why it matters:** `Loss` declares `readonly kind: "schema"` as its sole variant — its own docstring confirms `"Every other drop is declared."` A 1-arm discriminated union carries zero bits of information, adds a pointless wrapper inside `LossDecision` (which already carries `kind: "loss"`), and forces dead single-arm `loss.kind` checks downstream (violating SKILL.md #1 and hard cutovers).
   - **Concrete change:** Delete `Loss` and inline its fields directly onto `LossDecision`:
     ```ts
     export interface LossDecision {
     	readonly kind: "loss"
     	readonly schema: string
     	readonly abandoned: NonEmptyReadonlyArray<AbandonedSchema>
     	readonly statement: SqlStatement // or NonTableSlotStatement per item 1
     }
     ```
   - **Deletes:** The `Loss` interface, the zero-information `kind: "schema"` tag, the `loses` wrapper indirection, and every single-case `loss.kind` branch downstream.
   - **Bug class made impossible:** Dead control flow and stale assumptions that undeclared non-schema losses still exist.

> **Verdict: ACCEPTED** (S-PLAN, small, P4). Loss has one arm, kind schema (plan.ts:428-432), nested in LossDecision. Inline its fields into LossDecision and into meta.json's MetaLosses (render/folder.ts:61, render/sql.ts:59). The meta.json format may change under migration bankruptcy. At `packages/engine/src/deploy/diff/plan.ts:428`.

> **Status:** fixed 823e7e2d — Loss deleted: LossDecision is { kind: "loss", schema, abandoned, statement } and meta.json's MetaLosses is { schema, abandoned }, its one-arm `kind` gone (consumer-facing: a loss step's meta.json no longer records "kind": "schema"; an existing meta.json that records it still parses and reads as before, since adapter/boundary/meta.ts decodeMeta trusts the meta whole once its seal, over the meta as written, holds, and no reader reads the kind: lossText and files-check read only schema and abandoned; no format bump). Since 08a1405f, meta.json records its format (core/format.ts formatOf.meta, artifactFormat 11) and its seal digests the meta under it, so a meta.json written before, the kind among its losses, is refused at its format (MetaFormat, check's metaFormat): purge and regenerate.
