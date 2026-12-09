# Neon review: deploy: the schema diff (call 1 of 4)

Call `deploy-diff.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/deploy/diff/diff.ts (lines 1 to 828; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **`asideSubcommand`, `inPassOrder`, and `fillSteps` (`packages/engine/src/deploy/diff/diff.ts:676–807`): non-exhaustive action filter, duplicate AST rewrite, and silent `undefined` fallback risking nullable columns**
   - **Why it matters:**
     - **Real bug (missed expression-bearing actions):** Ten lines above `asideSubcommand`, `readsAdded` uses `addedColumn(a)` specifically because `addColumn` is not the only column-adding `AlterTableAction` (`addColumnUnchecked` also adds columns, and `SET EXPRESSION` also carries a generation expression on a kept table's Structure alteration). `asideSubcommand` filters with `if (a.kind !== "addColumn" || ...)` instead of an exhaustive `switch (a.kind)` (violating representation-first #6). Any generated column emitted as `addColumnUnchecked` or re-expressed via `SET EXPRESSION` that references a set-aside field escapes `throughAside`, remains bound to the old column `f`, and causes `fillSteps`'s `DROP COLUMN f` in `structure.settle` to fail in PostgreSQL (`2BP01 dependent_objects_still_exist`) or fail `NOT NULL` (`23502`).
     - **Real bug hazard + fallback (silent nullable column):** `inPassOrder` calls `asideSubcommand(x, aside).alteration` and discards `.checked`; `fillSteps` then takes `structure: TableAlteration | undefined` and `aside: AsideColumns` (redundant with `fill`) and re-runs `asideSubcommand` from scratch solely to recover `.checked`, with a silent fallback `structure === undefined ? [] : ...` (violating representation-first #3). A table with a `TableFill` must have a Structure alteration (at minimum adding the set-aside columns). If `fillSteps` ever receives `undefined` or a mismatched `structure`/`aside`, `asideSubcommand` drops `NOT NULL` (`addColumnUnchecked`) while `fillSteps` omits `SET NOT NULL`, silently leaving a nullable column in PostgreSQL (violating the settled "no nullable columns" rule).
     - **Wasted work:** `asideSubcommand` walks every added generated column's full AST via `generationColumns` even when `aside` is `noAside` (empty), and runs `transformExpr` a second time in `fillSteps` only to throw away every rebuilt `AlterTableAction`. Its return field `checked: ReadonlyArray<string>` also over-represents a `string | undefined` value.
   - **Concrete change:** Make `asideSubcommand` exhaustive over `AlterTableAction["kind"]` and compute both the rewritten actions and the columns needing `SET NOT NULL` in one pass:
     ```ts
     const asideSubcommand = (
     	a: AlterTableAction,
     	aside: AsideColumns
     ): { readonly alteration: AlterTableAction; readonly checked: string | undefined } => {
     	switch (a.kind) {
     		case "addColumn":
     		case "addColumnUnchecked": {
     			const g = a.column.generated
     			if (g === undefined || !generationColumns(g).some((c) => aside.has(c))) {
     				return { alteration: a, checked: undefined }
     			}
     			switch (g.kind) {
     				case "partial":
     					return {
     						alteration: {
     							...a,
     							column: {
     								...a.column,
     								generated: {
     									...g,
     									when: throughAside(g.when, aside),
     									expr: throughAside(g.expr, aside)
     								}
     							}
     						},
     						checked: undefined
     					}
     				case "stored":
     					return {
     						alteration: {
     							kind: "addColumnUnchecked",
     							column: { ...a.column, generated: { ...g, expr: throughAside(g.expr, aside) } }
     						},
     						checked: a.kind === "addColumn" ? a.column.name : undefined
     					}
     			}
     		}
     		// Explicitly handle every other AlterTableAction variant (e.g. setExpression: rewrite or defect
     		// if invariant forbids re-expressing over a set-aside column), ending with `never`.
     	}
     }

     const rewriteForAside = (
     	actions: NonEmptyReadonlyArray<AlterTableAction>,
     	aside: AsideColumns
     ): {
     	readonly actions: NonEmptyReadonlyArray<AlterTableAction>
     	readonly checked: ReadonlyArray<string>
     } => {
     	if (aside.size === 0) return { actions, checked: [] }
     	const checked: Array<string> = []
     	const rewritten = mapNonEmpty(actions, (a) => {
     		const r = asideSubcommand(a, aside)
     		if (r.checked !== undefined) checked.push(r.checked)
     		return r.alteration
     	})
     	return { actions: rewritten, checked }
     }

     const fillSteps = (
     	fill: TableFill,
     	checked: ReadonlyArray<string>,
     	generation: TableGeneration
     ): ReadonlyArray<Step> => { ... }
     ```
     Call `rewriteForAside` once per table with a fill when finalizing `Drafting`, feeding `actions` to `inPassOrder` and `checked` directly into `fillSteps`.
   - **What this deletes / prevents:** Deletes `structure` and `aside` from `fillSteps`, deletes the `structure === undefined` fallback, deletes the duplicate AST rewrite, deletes `checked` array allocation per action, and skips `generationColumns` when `aside` is empty. Makes divergence between `addColumnUnchecked` and `SET NOT NULL`—and silently skipping new expression-bearing `AlterTableAction` variants—impossible.

> **Verdict: ADAPTED** (S-PLAN, small, P3). No nullable-column bug is reachable: carryOf refuses a generated column (diff.ts:2850) and setAside adds generated: undefined (diff.ts:1404), so the filter never meets an action it mishandles. The real defect is that fillSteps re-runs asideSubcommand (diff.ts:757-768) and takes structure as TableAlteration | undefined, though setAside always alters Structure (diff.ts:1400). Better: compute the checked subcommand once, where the alteration is drafted, and have the fill hold its Structure alteration as a required field. At `packages/engine/src/deploy/diff/diff.ts:685`.

> **Status:** fixed 6d962b4e — setAside records on its fill the Structure alteration it adds the set-aside column to (TableFill.structure, required), and drafted() reads each fill's alteration once, through its set-aside columns and their `checked`, both for that alteration's draft and for the fill's settling; fillSteps' second asideSubcommand pass and its `structure === undefined` fallback, Drafting's `fill` arm, noAside and Differ.asideOf deleted.

2. **`roleSettings` (`packages/engine/src/deploy/diff/diff.ts:552–568`): silently drops trailing statements and leaks/duplicates preludes because role settings arrive as an unstructured flat statement list**
   - **Why it matters:**
     - **Real bug (silent drop):** Any non-`alterRole` statement after the last `alterRole` in `list` is appended to `prelude` and silently discarded when the loop ends.
     - **Real bug (cumulative prelude leakage/duplication):** `prelude` is never cleared after an `alterRole`, so entry $i$ receives `[...prelude]` containing every non-`alterRole` statement preceding entries $0 \dots i$. If preludes belong to the following `alterRole`, earlier preludes leak into later settings and re-execute whenever a later setting changes. If preludes are a shared setup prefix, copying them onto every entry duplicates the prefix once per changed setting.
     - **Root cause (representation-first #2):** Encoding structured `(prelude, AlterRole)` data as a flat `ReadonlyArray<SqlStatement>` forces `diff.ts` to re-parse the sequence with `s.kind === "alterRole"`.
   - **Concrete change:** Under hard cutover (migration bankruptcy), store role defaults in their structured form directly in the manifest/snapshot—either `ReadonlyArray<{ readonly prelude: ReadonlyArray<SqlStatement>; readonly statement: AlterRole }>` (if preludes are per-setting) or `{ readonly prelude: ReadonlyArray<SqlStatement>; readonly settings: ReadonlyArray<AlterRole> }` (if preludes are a shared prefix)—and delete `roleSettings`.
   - **What this deletes / prevents:** Deletes `roleSettings` and all `[...prelude]` copying. Makes trailing dropped statements, leaked per-setting preludes, and duplicated shared preludes unrepresentable.

> **Verdict: ADAPTED** (S-PLAN, large, P4). The cumulative prelude is intended: it is a shared prefix the runner dedupes by `ran` (diff.ts:4058-4068). No trailing statement other than ALTER ROLE is ever produced, so neither claimed bug occurs (diff.ts:598). The list is still re-parsed, though. Better: record role defaults in structured form (setup queries plus each ALTER ROLE's settings) where they are built (physical/ddl/roles.ts:2176-2246) and in the manifest, so the diff reads them rather than re-splitting statements. At `packages/engine/src/deploy/diff/diff.ts:598`.

> **Status:** fixed 77c06ba3 — role defaults are recorded where addWorlds builds them, and in the manifest, as groups { setup, defaults }, each default { role, setting } (ir/products.ts RoleDefaults, LoginDefault), and spelled as statements only by roleDefaultStatements; the diff reads the groups' settings, and roleSettings and roleDefaultText, its re-split of the recorded statements, deleted (consumer-facing: manifest.json records roleDefaults as groups, so a committed snapshot is refused at its format: purge and regenerate).

3. **`ColumnFate`, `KeptTable`, and `KeptPlan` (`packages/engine/src/deploy/diff/diff.ts:250–287, 433–474`): boolean side-table `reexpressed`, conflated `redefined`, boilerplate object wrappers, and unjoined maps**
   - **Why it matters:**
     - **Hidden variant in a side-table (representation-first #1):** `KeptTable.reexpressed: ReadonlySet<string>` refines `ColumnFate = "kept"` via a separate set, admitting illegal states (a column simultaneously in `reexpressed` and `converted`/`revalued`/`redefined`/`dropped`, or absent from the table). Worse, `reexpressed` columns are recomputed during Structure's `ALTER TABLE` (with PostgreSQL evaluating CHECK/key/FK before backfill), not kept unchanged: any `switch` on `ColumnFate` that handles `"kept"` without remembering to also test `kept.reexpressed.has(col)` silently misclassifies a re-expressed column as unchanged.
     - **Conflated state:** `ColumnFate = "redefined"` means both "dropped early and re-added (kept in target)" and "removed early (absent from target, dropped before Structure's alteration because its generation reads a replaced/revalued column)" (lines 254–257, 463–465). Consumers switching on `ColumnFate` cannot tell whether the target holds the column without re-checking `create.columns`.
     - **Payload-less wrappers:** All five arms of `ColumnFate` carry no fields yet wrap strings in `{ readonly kind: ... }` plus five singleton constants (`keptColumn`, `revaluedColumn`, `convertedColumn`, `droppedColumn`, `redefinedColumn`), unlike `Dropped` and `ViewDrop["fate"]` in the same file.
     - **Unjoined parallel maps:** `KeptPlan.fields`'s `"held"` arm (`{ kind: "held", column, was }`) omits `change` and `fate` even though every held field is guaranteed to exist in `table.changes` and `table.fates`, forcing fallible `.get(...)` lookups downstream.
   - **Concrete change:**
     ```ts
     type ColumnFate =
     	| "kept"
     	| "reexpressed"
     	| "revalued"
     	| "converted"
     	| "redefined"
     	| "droppedEarly"
     	| "dropped"

     type HeldColumnFate = Exclude<ColumnFate, "droppedEarly" | "dropped">
     ```
     Delete `keptColumn`, `revaluedColumn`, `convertedColumn`, `droppedColumn`, `redefinedColumn`, and `KeptTable.reexpressed`. On `KeptPlan.fields`, attach `change` and `fate` directly to the `"held"` arm:
     ```ts
     readonly fields: ReadonlyArray<
     	| { readonly kind: "added"; readonly column: ColumnDef }
     	| {
     			readonly kind: "held"
     			readonly column: ColumnDef
     			readonly was: ColumnDef
     			readonly change: FieldChange
     			readonly fate: HeldColumnFate
     	  }
     >
     ```
   - **What this deletes / prevents:** Deletes the five singleton constants, `KeptTable.reexpressed`, and downstream `table.changes.get(...)` / `reexpressed.has(...)` re-checks. Forces every `switch (fate)` to handle `"reexpressed"` and `"droppedEarly"` exhaustively, and makes illegal combinations (`reexpressed` + `dropped`, or missing `FieldChange` on a held field) unrepresentable.

> **Verdict: ADAPTED** (S-PLAN, small, P4). ColumnFate's payload-less object wrappers (diff.ts:273-283) and the reexpressed side set (diff.ts:487, built at 1268-1276 by filtering the fates) are real duplication. Folding re-expression into a flat fate enum, as proposed, would lose a combination, because a re-expressed law column can also be revalued. Better: carry the re-expression on the kept or revalued fate itself, derive the set from the fates, and use plain string tags for the payload-less arms. At `packages/engine/src/deploy/diff/diff.ts:273`.

> **Status:** fixed 38c149ee — ColumnFate's kept and revalued arms carry `reexpressed`, set where the fate is made and carried when the backfill or generatedOver revalues the column, and reexpresses and takenByReplacement read it off the fates; KeptTable.reexpressed and the filter that built it, and the five singleton fate constants (keptColumn, revaluedColumn, convertedColumn, droppedColumn, redefinedColumn) deleted. The payload-less arms stay `{ kind }` literals under the union's one discriminant, so every reader switches on `kind` alone.

4. **`Dropped`, `dropOrder`, `Drop`, and `Removal` (`packages/engine/src/deploy/diff/diff.ts:298–357, 404–407, 476–480`): `constant` tied with `functionOwner`, doc-vs-code contradiction, magic ranks with dead gaps, and unbranded `rank`/`order`**
   - **Why it matters:**
     - **Real ordering hazard:** `constant: 16` and `functionOwner: 16` share the same rank even though `constant`s are SQL functions (`rosterConstants`) and `DROP ROLE` on `functionOwner` fails (`2BP01`) while it owns any function (as line 315 explicitly warns). Any step sorting `Drop` solely by `byDropOrder` (such as `dropReplaced` or `dropWorlds`, which have no `order` tie-breaker) has no guarantee that `constant` drops before `functionOwner`, and `publish.removed` relies solely on install-order tie-breaking.
     - **Doc contradicts code:** `Dropped`'s doc (lines 298–301) states `"the schema ... outlive it"` and is never dropped, directly contradicting `Dropped` itself (which does not exclude `"schema"`), `dropOrder` (`schema: 17`), and `dropOrder`'s own doc (`"and a level's schema after everything in it"`, line 318). `dropOrder`'s doc also fails to describe `lawTrigger` and `immutableTrigger`, which sit physically out of numerical order (`3` between `9` and `11`) beside dead gaps at `7`, `8`, and `10`.
     - **Weak representation (representation-first #4, #5):** Unlike `slots` and `alterTablePasses` in the same file, `dropOrder` uses raw integers, and `Removal` stores two unbranded `number`s (`rank: number`, `order: number`) that can be swapped silently.
   - **Concrete change:** Replace magic numbers with a closed `as const` tier roster and exhaustive mapping, placing `"constants"` strictly before `"functionOwner"`, and store `tier: DropTier` on `Drop` and `Removal`:
     ```ts
     const dropTiers = [
     	"policy",
     	"view",
     	"worldFunction",
     	"triggerAndForeignKey",
     	"constraint",
     	"indexAndTableOption",
     	"roleAndViewSchema",
     	"storedTable",
     	"function",
     	"lawColumn",
     	"column",
     	"table",
     	"type",
     	"constant",
     	"functionOwner",
     	"schema"
     ] as const
     type DropTier = (typeof dropTiers)[number]

     const dropTier: { readonly [K in Dropped]: DropTier } = {
     	policy: "policy",
     	view: "view",
     	worldFunction: "worldFunction",
     	foreignKey: "triggerAndForeignKey",
     	lawTrigger: "triggerAndForeignKey",
     	immutableTrigger: "triggerAndForeignKey",
     	// ...
     	constant: "constant",
     	functionOwner: "functionOwner",
     	schema: "schema"
     }

     interface Drop {
     	readonly tier: DropTier
     	readonly draft: Action
     }
     interface Removal {
     	readonly tier: DropTier
     	readonly order: number
     	readonly draft: Draft
     }
     const byDropOrder = mapInput(compareNumbers, (d: { readonly tier: DropTier }) =>
     	dropTiers.indexOf(d.tier)
     )
     ```
     Update `Dropped`'s doc to remove the false claim that `"schema"` is never dropped.
   - **What this deletes / prevents:** Deletes magic numbers and stale gaps `7`/`8`/`10`. Makes dropping `functionOwner` before `constant` impossible in every drop step, prevents swapping `rank` and `order` on `Removal`, and keeps TypeScript exhaustiveness over every `Dropped` kind.

> **Verdict: ADAPTED** (S-PLAN, small, P4). constant and functionOwner both rank 16 (diff.ts:355-356). Both are dropped only through publish.removed, whose tie-break is reverse install order (draftRemovals, diff.ts:3849-3858), and dropWorlds and dropReplaced drop neither, so no wrong order is drafted. Better: give functionOwner its own rank after constant (the schema still after both), and correct the Dropped doc (diff.ts:298-301), which says the schema outlives it while the schema ranks 17. Leave the ranks unbranded. At `packages/engine/src/deploy/diff/diff.ts:355`.

> **Status:** fixed fc908f51 — functionOwner ranks 17, after constant's 16, and a level's schema 18, each its own rank of dropOrder (still unbranded); the Dropped and dropOrder docs say a level's schema is dropped after everything in it and the installed schema's removal is refused, the shared rank 16 and the doc's claim that no step drops a schema deleted.

5. **`Fate` and `Arrival` (`packages/engine/src/deploy/diff/diff.ts:493–545`): conflated `follows` arm and unbranded `unbound.by: string` back-reference**
   - **Why it matters:**
     - `Arrival`'s `{ kind: "follows", before: RecordedObject }` conflates two distinct relationships (lines 519–521): same-identity evolution and a differently-named primary-key swap (`Fate = "swapped"`). Consumers handling `"follows"` on a primary key must re-detect whether a swap occurred by comparing identities/names.
     - `Fate`'s `{ kind: "unbound", by: string }` stores an unbranded `string` back-link to the swapping target PK, permitting dangling/mistyped references and forcing `ownConstraint` to search `previous` for matching `unbound` foreign keys.
   - **Concrete change:** Make primary-key swaps a dedicated `Arrival` arm carrying the swapped PK and its unbound FKs directly, and remove `by: string` from `Fate`:
     ```ts
     type Fate =
     	| Taken
     	| { readonly kind: "kept" }
     	| { readonly kind: "removed" }
     	| { readonly kind: "swapped" }
     	| { readonly kind: "unbound" }

     type Arrival =
     	| { readonly kind: "new" }
     	| { readonly kind: "follows"; readonly before: RecordedObject }
     	| {
     			readonly kind: "swaps"
     			readonly before: Installed<RecordedObject> & { readonly kind: "primaryKey" }
     			readonly unbinding: ReadonlyArray<Installed<RecordedObject> & { readonly kind: "foreignKey" }>
     	  }
     	| { readonly kind: "replaced"; readonly how: Replacement }
     ```
   - **What this deletes / prevents:** Deletes the unbranded `by: string` link, deletes re-detecting PK swaps inside `follows`, and deletes scanning `previous` for `unbound` entries in `ownConstraint`. Makes orphan `unbound` FKs, mistyped `by` strings, and mishandling a PK swap as an in-place update unrepresentable.

> **Verdict: ADAPTED** (S-PLAN, small, P4). unbound.by is a bare string (diff.ts:553), filled at diff.ts:1060-1090 and resolved by scanning arrivals at diff.ts:3366. No type ties it to the arrival it names. Better than branding the string: carry the unbound foreign keys on the swapped key's arrival itself, which removes both the scan and the string key. At `packages/engine/src/deploy/diff/diff.ts:553`.

> **Status:** fixed 4ace8594 — a `follows` arrival that swaps in for the key it redefines carries `unbinding`, the removed foreign keys it unbinds in install order, which unbind drops before it rebinds the kept ones; Fate unbound's `by` string, the map from foreign key to target key and unbind's scan of every previous object deleted.

6. **`alteredBy`, `alterationDraft`, and `fillSteps` (`packages/engine/src/deploy/diff/diff.ts:739–743, 788–804, 809–828`): two parallel representations of `ALTER TABLE` on `Action`**
   - **Why it matters:** `alterationDraft` produces `{ kind: "alteration", table, actions }` (documented as "the one ALTER TABLE PostgreSQL runs as written"), while `fillSteps` produces `{ kind: "statement", statement: alterationStatement(t, ...) }` (`statement.kind === "alterTable"`). Both carry the exact same `{ table, actions }` payload. Because one concept has two representations, `alteredBy` (lines 811–828)—and any downstream consumer inspecting table alterations—must match both arms or silently miss one.
   - **Concrete change:** Collapse to one representation on `Action`: delete `Action["alteration"]` so `alterationDraft` returns `statement(alterationStatement(a.table, inPassOrder(a, aside)))` (matching `fillSteps`), reducing `alteredBy` to matching only `d.kind === "statement" && d.statement.kind === "alterTable"`—or, if `Action` needs `ALTER TABLE` elevated above opaque statements, exclude `{ kind: "alterTable" }` from `Action["statement"]`'s `SqlStatement` union and emit `{ kind: "alteration", table, actions }` in `fillSteps` too, deleting the `d.statement.kind === "alterTable"` check in `alteredBy`.
   - **What this deletes / prevents:** Deletes one entire duplicate representation and its matching branch in `alteredBy` (and every consumer switching over `Action`), making partial handling of only one `ALTER TABLE` form impossible.

> **Verdict: ACCEPTED** (S-PLAN, large, P4). Action carries both an alteration and a statement-level alterTable (plan.ts:391-397), read by alteredBy (diff.ts:808) and by advise.ts:482 alterationActions. The alteration differs only in adding the placeholders' DROP DEFAULT (locks/demand.ts:2802, render/sql.ts:252). Take Neon's second alternative: exclude alterTable from Action.statement and emit every ALTER TABLE as an alteration (about 29 alterationStatement call sites), so one form is drafted, counted and rendered. At `packages/engine/src/deploy/diff/plan.ts:391`.

> **Status:** fixed e370b3b9 — Action's statement is `Exclude<SqlStatement, AlterTable>` and plan.ts actionOf is the one place a statement becomes a draft's action, an ALTER TABLE always an alteration, so it is drafted, counted, rendered and locked in one form (an alteration outside Structure adds no placeholder, so it runs as the one ALTER TABLE it was); diff.ts's statement classifier and the statement arms of alteredBy and advise.ts alterationActions, with their alterTable tests, deleted.

7. **`readsAdded` and `inPassOrder` (`packages/engine/src/deploy/diff/diff.ts:664–675, 747–757`): $O(N^2 \cdot |\text{AST}|)$ repeated expression-tree traversal inside `dependencyOrder`**
   - **Why it matters:** A cost above its first-principles bound is a bug. `inPassOrder` passes `readsAdded` directly into `dependencyOrder(actions, readsAdded)`. For every ordered pair `(a, b)` of column-adding actions in a `TableAlteration`, `readsAdded` re-walks the entire `Expr` AST of `a.column.generated` via `generationColumns`, allocates a fresh array of column names, and linearly scans it with `.includes(read.name)`.
   - **Concrete change:** Precompute the read sets once in a single linear pass before `dependencyOrder`, and skip `dependencyOrder` altogether when no action adds a generated column:
     ```ts
     const inPassOrder = (
     	actions: NonEmptyReadonlyArray<AlterTableAction>
     ): NonEmptyReadonlyArray<AlterTableAction> => {
     	const reads = new Map<AlterTableAction, ReadonlySet<string>>()
     	for (const a of actions) {
     		const col = addedColumn(a)
     		if (col?.generated !== undefined) {
     			reads.set(a, new Set(generationColumns(col.generated)))
     		}
     	}
     	const ordered =
     		reads.size === 0
     			? actions
     			: dependencyOrder(actions, (a, b) => {
     					const read = addedColumn(b)
     					return read !== undefined && (reads.get(a)?.has(read.name) ?? false)
     				})
     	return sortNonEmpty(ordered, byPass)
     }
     ```
   - **What this deletes / prevents:** Deletes the standalone `readsAdded` helper and eliminates $O(N^2)$ AST traversals and array allocations (reducing the common no-generated-columns case to $O(

> **Verdict: ACCEPTED** (S-PLAN, small, P4). readsAdded (diff.ts:668) walks a generation expression's AST for every pair dependencyOrder compares (diff.ts:738-750), so the cost is quadratic in columns times AST size. Precompute each column's read set once and compare the sets. At `packages/engine/src/deploy/diff/diff.ts:668`.

> **Status:** fixed 882b99b3 — inPassOrder reads each subcommand once, its alteration, the column it adds and the set of columns its generation reads, and dependencyOrder compares those records by a Set lookup; readsAdded and the per-pair addedColumn and generationColumns walks deleted.
