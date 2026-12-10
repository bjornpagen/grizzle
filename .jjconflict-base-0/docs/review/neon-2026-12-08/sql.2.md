# Neon review: the SQL layer: build, transform, pull-up, naming (call 2 of 4)

Call `sql.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/sql/transform.ts (lines 1 to 1973; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Missed `TypeRef` rewrite on relation-input domain checks (`packages/engine/src/sql/transform.ts`: `Transform.sourceChildren`, `case "arrays"` → `case "columns"`, and `ArrayColumn`)**
   > **Status:** fixed b4b1f328 — Transform.arrayColumn visits an ArrayColumn's definition and its check, arrayCheck an exhaustive switch whose domain arm passes check.domain through the type hook, so a domain rename or a scratch-schema move reaches the check, and sql/reach.ts ReachOf (a Transform over the type hook) reaches its type; the carried/setting part is wrong, as the verdict says: `{definition, array}` is the whole CarriedColumn
   - **Why it matters:** `arrayReading` in the same file shows that an `ArrayColumn` carries `{ definition, array, check }` where `check.kind === "domain"` holds `check.domain: TypeRef` (printed as `$n::<domain>[]::<column>[]`). `Transform.sourceChildren` rewrites only `c.definition` and never passes `c.check.domain` through `this.type(...)`. This directly violates `AstHooks`'s contract ("`typeRef` every type reference"): any pass moving a statement to a scratch schema (`adapter/admission/drift.ts`), renaming a domain (`deploy/snapshot/objects.ts`), or rewriting refined types (`lower/shapes/refined`) rewrites `c.definition.type` and every other `TypeRef` while leaving `c.check.domain` pointing at the old schema or old domain name. In the sibling `"carried" | "setting"` branch right below it, returning `{ definition, array }` instead of `{ ...c, definition, array }` also silently drops any non-rewritten fields on those column records.
   - **Concrete change:** Rewrite `c.check` exhaustively via a dedicated `arrayColumn` method and preserve spreads in `"carried" | "setting"`:
     ```ts
     arrayColumn(c: ArrayColumn): ArrayColumn {
     	const definition = this.columnDefinition(c.definition)
     	const check = this.arrayCheck(c.check)
     	return definition === c.definition && check === c.check ? c : { ...c, definition, check }
     }

     arrayCheck(check: ArrayColumn["check"]): ArrayColumn["check"] {
     	switch (check.kind) {
     		case "domain": {
     			const domain = this.type(check.domain)
     			return domain === check.domain ? check : { ...check, domain }
     		}
     		case "base":
     			return check
     	}
     }
     ```
     (Adjust `"base"` to whatever non-domain arm tag(s) `ArrayColumn["check"]` declares in `ast.ts`, keeping the switch exhaustive.) In `"carried" | "setting"`, return `{ ...c, definition, array }`.
   - **What this deletes / makes impossible:** Eliminates stale domain references in `UNNEST` relation inputs after schema moves or domain renames, and makes any new `ArrayColumn["check"]` variant carrying a `TypeRef` a compile error instead of a silent omission.

> **Verdict: ACCEPTED** (S-LOWER, small, P3). sourceChildren's `arrays`/`columns` arms (sql/transform.ts:552-560) rewrite the arrays but never visit `check.domain` (sql/ast.ts:705-717), so a type rename (sql/reach.ts:121 misses it too) or digestedHooks (type-schemas.ts:45) leaves the check naming the installed schema's type. Visit the domain as a type reference. The carried/setting part of the finding is wrong: `{definition, array}` is the whole CarriedColumn. At `packages/engine/src/sql/transform.ts:552`.

2. **Missed `constraintName` rewrite in `INSERT ... ON CONFLICT ON CONSTRAINT` (`packages/engine/src/sql/transform.ts`: `Transform.onConflict`, `Transform.insert`)**
   > **Status:** fixed b4b1f328 — onConflict(c, table) is an exhaustive switch on c.kind whose constraint arm asks the constraint hook for the arbiter's name, by the insert's table as the statement had it (Transform.insert and sql/bind.ts pass i.table). The verdict's deletion does not hold: test/support/worlds/execute/direct.ts builds `kind: "constraint"` for a range primary key's DO NOTHING, whose exclusion constraint is an arbiter only by name, so the variant stays and is visited
   - **Why it matters:** `AstHooks` promises "`constraintName` every name a table's constraint takes, with the table its statement names as it was", and `createTable`, `alterTableAction`, `renameConstraint`, and `commentTarget` all uphold it. `Transform.onConflict` breaks it: `Transform.insert` does not even pass `i.table`, and `onConflict` immediately returns `c` untouched when `c.kind === "constraint"`. Any pass rewriting constraint names leaves `ON CONFLICT ON CONSTRAINT <name>` referring to the old constraint name. Using `if (c.kind === "constraint")` instead of an exhaustive `switch (c.kind)` also violates SKILL.md Move 6 and hides future `OnConflict` variants.
   - **Concrete change:** Pass `i.table` (the original table name) into `onConflict(c: OnConflict, table: ObjectName): OnConflict` and dispatch exhaustively on `c.kind`:
     ```ts
     onConflict(c: OnConflict, table: ObjectName): OnConflict {
     	switch (c.kind) {
     		case "constraint": {
     			const constraint = this.constraintName(table, c.constraint)
     			return constraint === c.constraint ? c : { ...c, constraint }
     		}
     		// remaining arm(s): rewrite action (and any target expressions/predicates)
     		case "...": {
     			const action = this.conflictAction(c.action)
     			return action === c.action ? c : { ...c, action }
     		}
     	}
     }
     ```
     (Using the actual constraint-name property on the `"constraint"` arm, and rewriting `c.action` on `"constraint"` as well if that arm carries one.)
   - **What this deletes / makes impossible:** Deletes the special-case early return on `c.kind === "constraint"`, makes dangling `ON CONFLICT ON CONSTRAINT` names after constraint renames impossible, and turns future `OnConflict` variants into compile errors until handled.

> **Verdict: ADAPTED** (S-LOWER, small, P4). onConflict (sql/transform.ts:879-885) does skip constraintName, but no builder ever makes `kind: constraint`: only print.ts:1728 and transform.ts:880 read it, and every producer uses `columns`. Delete the dead variant rather than add a visit for it. At `packages/engine/src/sql/transform.ts:879`.

3. **Missed target bare-name rewrite in `ALTER ... RENAME TO` (`packages/engine/src/sql/transform.ts`: `Transform.ddl`, `case "rename"`)**
   > **Status:** fixed b4b1f328 — a RENAME's `to` is a bare name of the renamed object's schema and namespace, through the name hook as an index's name is (Transform.bareName, which replaces indexName for CREATE INDEX, USING INDEX and RENAME). The verdict's rejection does not hold: renameHooks (deploy/snapshot/objects.ts) runs, through deploy/diff/aside.ts, only over recorded DDL, role defaults and public revokes, none a RENAME, and a hook maps a world's names consistently, the new name among them, as for every other name a statement introduces
   - **Why it matters:** `Transform.indexName` (`this.name({ schema: table.schema, name }, "relation").name`) proves that `AstHooks.objectName` rewrites object `.name`s, not just `.schema`s, and `case "renameConstraint"` rewrites both `s.from` and `s.to`. Yet `case "rename"` rewrites only `s.name` (and `s.args` for `"FUNCTION"`) and never passes the target bare name (`RENAME TO <newName>`) through `this.name({ schema: s.name.schema, name: ... }, space).name`. Any object-renaming pass rewrites the source half of `ALTER TABLE/INDEX/VIEW/DOMAIN/TYPE/FUNCTION ... RENAME TO ...` while leaving the target half stale.
   - **Concrete change:** Generalize `indexName` to `bareName(schema: string, name: string, namespace: NameSpace): string => this.name({ schema, name }, namespace).name` (with `indexName` either calling `bareName(table.schema, name, "relation")` or replaced by it), and in `case "rename"` rewrite both `s.name` and the target bare name in `space = objectSpace(s.object)` under `s.name.schema` (the original schema):
     ```ts
     case "rename": {
     	if (s.object === "ROLE" || s.object === "SCHEMA") {
     		return s
     	}
     	const space = objectSpace(s.object)
     	const name = this.name(s.name, space)
     	const to = this.bareName(s.name.schema, s.to, space)
     	if (s.object === "FUNCTION") {
     		const args = mapList(s.args, this.type)
     		return name === s.name && to === s.to && args === s.args ? s : { ...s, name, to, args }
     	}
     	return name === s.name && to === s.to ? s : { ...s, name, to }
     }
     ```
     (Using the actual target-name property on `RenameObject`.)
   - **What this deletes / makes impossible:** Eliminates half-renamed `ALTER ... RENAME TO` statements whenever `objectName` rewrites object names.

> **Verdict: REJECTED**. The `to` of a rename (sql/transform.ts:1439-1449) is the new name being introduced, and the rename hooks (deploy/snapshot/objects.ts:959-1004) apply only to recorded CREATE statements, mapping old names to installed ones. Rewriting `to` through an old-name map would rename the result wrongly. At `packages/engine/src/sql/transform.ts:1439`.

4. **`statementParams` contradicts its own contract and miscounts function formal arguments as bound parameters (`packages/engine/src/sql/transform.ts`: `statementParams`)**
   > **Status:** fixed b4b1f328 — statementParams counts by a BoundPlaceholders transform that does not enter a CREATE FUNCTION's or a constant's body (createFunction, createConstant), so a function's or constant's own arguments count no parameter; harmless at boundParams, as the verdict says, and now exact
   - **Why it matters:** `statementParams`'s doc states it returns "the count PostgreSQL gives the statement and a Bind message must supply" (`0` for none), then immediately excuses a bug: `Transform` descends into `createFunction` (`plpgsql` and `sql` bodies), `createConstant`, and `replaceConstant`, counting `$1..$n` formal function arguments as bound query parameters. Calling `statementParams` on a `CREATE FUNCTION` or `CREATE CONSTANT` returns `n > 0` even though PostgreSQL expects `0` Bind parameters (PostgreSQL rejects `$n` bind parameters in all utility/DDL statements). It also pays a full AST walk over DDL trees that bind zero parameters.
   - **Concrete change:** Dispatch on `statement.kind` so DDL and transaction-control statements return `0` in $O(1)$ without traversal, walking only parameter-binding statements (`Dml` and `fillStored`):
     ```ts
     export const statementParams = (statement: SqlStatement): number => {
     	switch (statement.kind) {
     		case "select":
     		case "insert":
     		case "update":
     		case "delete":
     		case "merge":
     		case "fillStored":
     			return maxPlaceholderIn(statement)
     		case "begin":
     		case "commit":
     		case "rollback":
     		case "setConstraintsImmediate":
     			return 0
     		default: {
     			const _: Ddl = statement
     			return 0
     		}
     	}
     }
     ```
     (If a caller only needs DML/executable statements, narrow the parameter type instead.) Delete the apologetic comment about function arguments.
   - **What this deletes / makes impossible:** Eliminates Bind-count mismatches on `CREATE FUNCTION` / `CREATE CONSTANT` / `REPLACE CONSTANT` and eliminates wasted full-AST walks over DDL statements.

> **Verdict: REJECTED**. statementParams' only caller is print.ts:3376 boundParams, which already holds a statement to statementMaxParams, and the doc at sql/transform.ts:1883-1887 states function arguments never exceed it. Harmless. At `packages/engine/src/sql/transform.ts:1883`.

5. **JS runtime property-order dependence in `inKeyOrder`, actively corrupted by `Transform.insert` and `Transform.#projection` (`packages/engine/src/sql/transform.ts`: `inKeyOrder`, `visitSelect`, `Transform.insert`, `Transform.insertTarget`, `Transform.coreChildren`, `Transform.#projection`)**
   - **Why it matters:**
     1. `visitSelect` documents that visit order is semantically observable (`lower/shapes/refined` memoizes in visit order), yet `inKeyOrder` derives that order from `for (const key in node)` over an untyped `ReadonlyArray<readonly [string, Step | undefined]>`. A typo or renamed AST property in a step string compiles cleanly and silently skips an entire subtree, while every visited node allocates a tuple array + closures and executes an $O(K \times S)$ scan over all object keys.
     2. `Transform.insert` actively breaks `inKeyOrder`'s assumption: when `i.source` changes, `insertTarget(i)` returns `{ columns, source }`, and `insert` returns `{ ...target, kind: "insert", with: w, table, alias: i.alias, onConflict, returning }`. That moves `columns` and `source` **ahead of `with`** in JS key order, reversing `visitSelect`'s visit order for data-modifying CTE `INSERT`s relative to untransformed `Insert` nodes (and hand-copying `alias`, which silently drops any future field added to `Insert`).
     3. `Transform.#projection` unconditionally allocates a fresh `{ distinct, targets }` object on **every** `SelectCore` visited — even when nothing changed — only for `coreChildren` to throw it away, has a literal identical-branch ternary (`c.rows === "operand" ? X : X`), and rebuilds `{ kind: "core", ...projection, ... }` instead of `{ ...c, ... }`.
   - **Concrete change:**
     1. **Delete `inKeyOrder` completely.** In `visitSelect`'s node visitors, invoke each child visit directly in the node's canonical SQL/AST field order (matching the constructor order so generated outputs stay byte-identical).
     2. **Delete `Transform.insertTarget`.** Branch directly on `isValuesTarget(i)` inside `Transform.insert` and rebuild via `{ ...i, with: w, table, source, onConflict, returning }`:
        ```ts
        insert(i: Insert): Insert {
        	const w = i.with === undefined ? undefined : this.with(i.with)
        	const table = this.table(i.table)
        	const onConflict = i.onConflict === undefined ? undefined : this.onConflict(i.onConflict, i.table)
        	const returning = this.targets(i.returning)
        	if (isValuesTarget(i)) {
        		const rows = mapNonEmptyKept(i.source.rows, this.exprs)
        		const source = rows === i.source.rows ? i.source : { ...i.source, rows }
        		return w === i.with && table === i.table && source === i.source && onConflict === i.onConflict && returning === i.returning
        			? i
        			: { ...i, with: w, table, source, onConflict, returning }
        	}
        	const query = this.setQuery(i.source.query)
        	const source = query === i.source.query ? i.source : { ...i.source, query }
        	return w === i.with && table === i.table && source === i.source && onConflict === i.onConflict && returning === i.returning
        		? i
        		: { ...i, with: w, table, source, onConflict, returning }
        }
        ```
        (Evaluate `source` before `onConflict`/`returning` to preserve child-hook order.)
     3. **Delete `Transform.#projection`.** Compute `targets` and `distinct` directly inside `coreChildren` without allocating a wrapper object, check reference equality before constructing the rebuilt core, and spread `{ ...c, ... }` so `c`'s key order and fields are preserved and unchanged cores allocate zero objects.
   - **What this deletes / makes impossible:** Deletes `inKeyOrder`, `Transform.insertTarget`, and `Transform.#projection`. Makes silent order flips after AST transforms, silent skipped subtrees from misspelled key strings, dropped fields on `Insert`, and per-node key-sniffing/projection allocations impossible.

> **Verdict: ACCEPTED** (S-LOWER, small, P3). inKeyOrder (sql/transform.ts:1958) visits children in for..in key order, and the order is observable because refined casts memoize in visit order; the insert rebuild `{...target, kind, ...}` (901-924) changes that key order. State each node's child order explicitly. The #projection ternary with identical arms (700-715) is part of the same cleanup. At `packages/engine/src/sql/transform.ts:1958`.

> **Status:** fixed e4299b88 — a visit meets a node's children in the order its constructors state its fields, each of Visit's methods naming them in turn, inKeyOrder deleted; Transform.insert rebuilds a changed INSERT by spreading the insert itself, its conflict clause and RETURNING after its WITH, table and source, and the #projection ternary is gone, coreChildren allocating nothing for an unchanged projection. Generated SQL byte-identical. Witness: test/unit/sql/transform.test.ts.

6. **Duplicate `constraintName` hook call in `Transform.constraint` and an impossible defensive check in `Transform.ddl` (`case "replaceConstant"`) (`packages/engine/src/sql/transform.ts`: `Transform.constraint`, `Transform.ddl`)**
   > **Status:** fixed b4b1f328 — constraint asks the constraint hook once per name, in its primary key and foreign key arms, its unique, exclude and check arms leaving the name to inlineConstraint alone; replaceConstant rewrites through a createConstant method shared with the DDL arm, its dead kind test deleted
   - **Why it matters:**
     1. `Transform.constraint` calls `this.constraintName(table, c.name)` at line 580, then delegates `"unique" | "exclude" | "check"` to `this.inlineConstraint(c, table)`, which calls `this.constraintName(table, c.name)` a **second time** and discards the first result. Any collecting/stateful `constraintName` hook fires twice per inline constraint inside `ALTER TABLE ... ADD CONSTRAINT`.
     2. `case "replaceConstant"` routes `s.constant` (known statically to be `CreateConstant`) through `this.ddl(s.constant)`, widening its type to `Ddl`, and then guards with `constant.kind !== "createConstant" ? s : ...` — a check that can never fail (and silently drops updates if it ever did), violating "parse, don't validate" and "delete defensive checks against states the types exclude".
   - **Concrete change:**
     - In `Transform.constraint`, delegate `"unique" | "exclude" | "check"` to `this.inlineConstraint(c, table)` **before** calling `this.constraintName(table, c.name)` (or compute `name` only in `"primaryKey"` and `"foreignKey"`).
     - Extract `createConstant(s: CreateConstant): CreateConstant` on `Transform`, call it from both `case "createConstant"` and `case "replaceConstant"`, and write:
       ```ts
       case "replaceConstant": {
       	const constant = this.createConstant(s.constant)
       	return constant === s.constant ? s : { ...s, constant }
       }
       ```
   - **What this deletes / makes impossible:** Deletes the duplicate `constraintName` invocation and the unreachable `constant.kind !== "createConstant"` fallback; guarantees statically that transforming a `CreateConstant` returns a `CreateConstant`.

> **Verdict: ACCEPTED** (S-LOWER, small, P4). constraint (sql/transform.ts:1061-1074) calls the constraintName hook twice for one name, and replaceConstant (1450-1455) tests a kind its type already excludes. Call the hook once and drop the dead check. At `packages/engine/src/sql/transform.ts:1061`.

7. **Non-exhaustive tag dispatches (`packages/engine/src/sql/transform.ts`: `placeholderHooks`, `Transform.mergeWhen`, `Transform.mergeInsert`, `Transform.probeBy`)**
   - **Why it matters:** Violates SKILL.md Move 6 ("Exhaustive dispatch over tags"):
     - `placeholderHooks` checks `if (arrays.kind === "count")` and `if (arrays.kind === "columns")`, silently ignoring any future `arrays.source.kind` variant holding a `ParamSlot` (undercounting Bind parameters and dropping slots in `placeholderReadings`/`holdsPlaceholder`).
     - `Transform.mergeWhen` uses nested ternaries (`w.match === "NOT MATCHED"`, `w.action.kind === "insert"`, `w.action.kind === "update"`), silently skipping any new `MergeWhen` match clause (e.g., `NOT MATCHED BY SOURCE`) or `MergeAction` carrying expressions. Meanwhile `mergeInsert` checks `if (a.kind === "insertDefault")` even though `mergeWhen` only invokes it after checking `w.action.kind === "insert"` — a dead branch on the internal call path.
     - `Transform.probeBy` uses `if (by.kind === "group" || by.kind === "last")` plus a catch-all `{ kind: by.kind, columns }` that silently omits extra fields on any future `ProbeBy` variant.
   - **Concrete change:**
     - In `placeholderHooks`, switch exhaustively on `arrays.kind`: handle `"count"` and `"columns"`, and explicitly list `case "carried": case "setting": break` (whose `c.array` is an `Expr` visited by the `expr` hook).
     - In `Transform.mergeWhen`, replace the nested ternaries, `mergeInsert`, `mergeUpdate`, and `#when` with an exhaustive `switch (w.match)` and exhaustive `switch (w.action.kind)` per arm.
     - In `Transform.probeBy`, switch exhaustively on `by.kind` and rebuild with `{ ...by, columns }`.
   - **What this deletes / makes impossible:** Deletes `mergeInsert`'s dead branch (and `#when` indirection) and converts future additions to `ArraysSource`, `MergeWhen`/`MergeAction`, or `ProbeBy` into compile errors instead of silent traversal omissions.

> **Verdict: ACCEPTED** (S-LOWER, small, P4). placeholderHooks (sql/transform.ts:1831-1858), mergeWhen (978-990) and probeBy (652-659) dispatch on tags with if chains that fall through for a new variant, though the types bind the cases. Replace them with exhaustive switches. At `packages/engine/src/sql/transform.ts:1831`.

> **Status:** fixed 470f4999 — placeholderHooks' ArraysSource, mergeWhen's match and action, and probeBy's ProbeBy kind are exhaustive switches, so a new variant fails the build where it fell through; mergeUpdate, mergeInsert and #when are gone, and sql/ast.ts no longer exports MergeUpdate and MergeInsert. No behavior changes. Witness: compile-time: with a mutant variant added to each union, tsc fails at probeBy and mergeWhen (TS2366, TS7029) and oxlint's switch-exhaustiveness-check at placeholderHooks.

8. **Hot-path allocation and complexity bugs across `Transform`, `changedFrom`, tuple/join rebuilds, and placeholder/column queries (`packages/engine/src/sql/transform.ts`: `Transform`, `changedFrom`, `kept`, `Transform.#operands`, `Transform.setOp`, `Transform.exprChildren` `"inList"`, `conditionsRewritten`, `placeholderHooks`, `holdsPlaceholder`, `generationColumns`)**
   - **Why it matters:** A cost above its first-principles bound is a bug (and `changedFrom` explicitly targets zero allocation on unchanged walks, yet defeats itself):
     1. Every `new Transform(hooks)` allocates **16 bound arrow-function closures** (`exprs`, `nonEmptyExprs`, `names`, `name`, `indexName`, `constraintName`, `table`, `type`, `functionName`, `expr`, `instant`, `select`, `createIndex`, `ddl`, `commentTarget`, `statement`) and copies 11 hook fields. Callers like `holdsPlaceholder`, `exprParams`, `statementParams`, `ownColumns`, `generationColumns`, and `probedKeyAt` allocate a brand-new `Transform` on every call (~20 heap allocations just to inspect a leaf expression).
     2. `changedFrom` uses `list.forEach((a, i) => ...)`, allocating a closure on **every** list of **every** node visited — even empty lists (`length === 0`) — plus 30+ call sites in `Transform` allocate another inline wrapper closure `(x) => this.method(x)` per node.
     3. `inList` (`const [first, second, ...rest] = e.list` + redundant `others.every(...)` instead of `others === rest`), `setOp` (`"disjoint" | "certified"`), `#operands` (allocating 3 arrays and throwing them away in `kept`), and `conditionsRewritten` (`core.from.map` + `mapNonEmpty` + `.every`) unconditionally allocate arrays on unchanged walks.
     4. `placeholderHooks` eagerly calls `arrayReading(c)` (calling `arrayOf`, `defined`, and allocating `{ kind: "cast", expr: { kind: "param", ... }, type }` + `{ number, read }`) for every `arrays` column, even though `statementParams`, `exprParams`, and `holdsPlaceholder` immediately discard `read`, and `placeholderReadings` discards duplicate readings after already building them. Furthermore, `holdsPlaceholder(e)` runs a full rebuilding `Transform` with no short-circuit, walking the entire remaining query tree after finding a placeholder on node 1.
     5. `generationColumns` for `"partial"` creates 2 `Transform`s, 3 `Set`s, and 4 `Array`s (`[...new Set([...ownColumns(g.when), ...ownColumns(g.expr)])]`).
   - **Concrete change:**
     - Store only `readonly #hooks: AstHooks` on `Transform`, move all 16 arrow fields to prototype methods, and change `changedFrom` / `mapList` / `mapNonEmptyKept` to a `for (let i = 0; i < list.length; i++)` loop taking `(list, ctx, fn)` (or `(list, fn)` with static method references `(t: Transform, a: A) => A`) so unchanged walks and `new Transform` allocate **zero** closures.
     - Add `mapPairOrMoreKept` built on `changedFrom` for `readonly [A, A, ...Array<A>]`; **delete `kept` and `Transform.#operands`**; use `mapPairOrMoreKept` in `inList` and `setOp`; use `mapList` and `mapNonEmptyKept` in `conditionsRewritten`.
     - Replace `placeholderHooks`'s eager `PlaceholderReading` callback with a single zero-allocation placeholder-site sink:
       ```ts
       interface PlaceholderSink {
       	readonly param: (e: Extract<Expr, { readonly kind: "param" }>) => void
       	readonly count: (slot: ParamSlot) => void
       	readonly column: (column: ArrayColumn) => void
       }
       ```
       so `statementParams`/`exprParams` read `.number` with zero AST allocation, `placeholderReadings` calls `arrayReading(c)` only when `!seen.has(c.array.number)`, and `holdsPlaceholder` short-circuits immediately on the first placeholder found (using a dedicated short-circuiting predicate or sentinel throw-free early-exit walker sharing the same exhaustive placeholder-site rules).
     - Factor `collectOwnColumns(e: Expr, out: Set<string>): void` so `ownColumns` and `generationColumns` allocate one `Set` and one output array.
   - **What this deletes / makes impossible:** Deletes `kept`, `Transform.#operands`, 16 per-instance closure fields, `forEach` per-list closures, redundant `others.every` scans, and wasted `arrayReading` AST allocations on parameter counting/existence checks. Brings read-only walks and unchanged rewrites to $O(1)$ auxiliary allocation and makes `holdsPlaceholder` $O(\text{distance to first placeholder})$ instead of $O(\text{tree size})$.

> **Verdict: ADAPTED** (S-LOWER, small, P4). This is compile-time work only, so most of the finding has little payoff. Make changedFrom (sql/transform.ts:158) a closure-free loop and let holdsPlaceholder (1911) stop at the first hit; leave the rest until a profile shows it. At `packages/engine/src/sql/transform.ts:158`.

> **Status:** fixed 39c830bb, 9ee0f1a2 — changedFrom walks a list with an index loop instead of a forEach closure, and holdsPlaceholder walks with FirstPlaceholder, which enters no further expression, query or core once it has met a placeholder, a set operation's arm among them (9ee0f1a2), so its walk ends at the first placeholder. The rest of the finding is left until a profile shows it, as the verdict says. Generated SQL byte-identical. Witness: test/unit/sql/transform.test.ts#holdsPlaceholderEndsItsWalkAtTheFirstPlaceholderItMeetsAndNeverReadsWhatFollowsIt.

9. **Duplicated 47-case DDL switch in `Transform.statement` and duplicated DML switches in `dml`/`cteBody` (`packages/engine/src/sql/transform.ts`: `Transform.statement`, `Transform.dml`, `Transform.cteBody`, `Transform.modified`)**
   - **Why it matters:** `Transform.statement` enumerates all 47 `Ddl["kind"]` tags one by one solely to call `this.ddl(s)`, which then switches on the same 47 tags a second time. Similarly, `Transform.dml` and `Transform.cteBody` both duplicate the 4-way `insert | update | delete | merge` switch already implemented by `Transform.modified`. Every new DDL statement requires editing two giant switches in lockstep (violating "one implementation per concept").
   - **Concrete change:**
     - In `Transform.statement`, after handling the 5 DML kinds, 4 transaction-control kinds, and `fillStored`, narrow the remainder directly to `Ddl`:
       ```ts
       default:
       	return this.ddl(s)
       ```
       This remains 100% compile-time exhaustive on both sides: adding a non-`Ddl` variant to `SqlStatement` fails type-checking at `this.ddl(s)` (since `s` is no longer assignable to `Ddl`), and adding a `Ddl` variant fails exhaustiveness inside `this.ddl` (which has no `default`). (If the repository's lint preset forbids `default` even when narrowed to a subtype, replace `Transform.ddl`'s switch with a typed `Record<Ddl["kind"], ...>` handler table and dispatch from `statement` by tag lookup.)
     - In `Transform.dml` and `Transform.cteBody`, handle `"select"` and delegate the remaining `Insert | Update | Delete | Merge` union directly to `this.modified(...)`.
   - **What this deletes / makes impossible:** Deletes ~55 lines of duplicated `case` dispatch while preserving strict compile-time exhaustiveness for both `SqlStatement` and `Ddl`.

> **Verdict: ACCEPTED** (S-LOWER, small, P4). statement (sql/transform.ts:1699-1705) lists 47 DDL kinds whose arms all return this.ddl(s). Dispatch once on the DDL/DML category (a Ddl sub-union of Statement) and forward the whole DDL arm to ddl, keeping dml and cteBody through `modified`, so a new DDL kind needs no edit here. At `packages/engine/src/sql/transform.ts:1699`.

> **Status:** fixed ffd6efdc — Transform.statement tests transaction control, fillStored and the DML kinds and hands every other statement, narrowed to Ddl, to ddl in one arm, so a new DDL kind takes no edit there and a new non-DDL kind fails to compile; Transform's and Visit's dml and cteBody reach insert, update, delete and merge through one `modified` each. If-chains stand where the finding's `default:` would be, which the lint's switch-exhaustiveness-check refuses. Generated SQL byte-identical. Witness: compile-time; test/unit/sql/transform.test.ts's properties hold each statement kind reaching what it reached.
