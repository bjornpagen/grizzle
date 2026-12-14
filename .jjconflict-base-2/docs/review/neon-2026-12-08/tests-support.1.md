# Neon review: grizzle's test suite: judges, budgets, plans and the SQL verifier (call 1 of 4)

Call `tests-support.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `test/support/oracle/verify/sql.ts (lines 1 to 328; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Unconstrained 5-field product in `ExprContext` and `context()` (`test/support/oracle/verify/sql.ts`, lines 222–264)**
   - **Why it matters:** Violates representation-first #1 ("Make the state impossible") and #3 ("No fallbacks"). `ExprContext` packs `mode` (5 values), `excluded: boolean`, `returningSides: ReadonlySet<"old" | "new"> | undefined`, `underIsTrue: ReadonlySet<"old" | "new"> | undefined`, and `pl: boolean` into one flat interface with `5 × 2 × 5 × 5 × 2 = 500` representable states, almost all illegal:
     - `context("pl", false)` compiles and produces the self-contradictory `{ mode: "pl", pl: false }`.
     - `context("ddl", true)` and `context("domain", true)` compile and allow PL/pgSQL variables, `NEW`, `OLD`, and `TG_*` inside DDL/domain expressions.
     - `excluded: true` and `returningSides !== undefined` can be active simultaneously (mutually exclusive DML clauses) and can be attached to `"ddl"`, `"domain"`, `"output"`, and `"pl"`.
     - `underIsTrue` uses `undefined` to mean "same as `returningSides`" (forcing `ctx.underIsTrue ?? ctx.returningSides` fallbacks downstream), can be defined when `returningSides` is `undefined` (outside `RETURNING`), can omit sides present in `returningSides` (forbidding under `IS TRUE` what is permitted directly), and allocates `Set`s to represent a 2-element domain (`"old" | "new"`).
   - **Concrete change:** Represent `ExprContext` as a discriminated union keyed by `mode`, push `ON CONFLICT` and `RETURNING` into a disjoint `QueryScope` arm on `"query"` only, replace both `ReadonlySet<"old" | "new"> | undefined` fields with a 2-key record of per-side access levels, and delete `context(mode, pl)`:
     ```ts
     type ReturningSide = "old" | "new"
     type SideAccess = "always" | "underIsTrue" | "never"
     type ReturningSides = Readonly<Record<ReturningSide, SideAccess>>

     type QueryScope =
     	| { readonly kind: "plain" }
     	| { readonly kind: "onConflict" }
     	| { readonly kind: "returning"; readonly sides: ReturningSides }

     type ExprContext =
     	| { readonly mode: "query"; readonly pl: boolean; readonly scope: QueryScope }
     	| { readonly mode: "output"; readonly pl: boolean }
     	| { readonly mode: "ddl" }
     	| { readonly mode: "domain" }
     	| { readonly mode: "pl" }

     const ddlContext: ExprContext = { mode: "ddl" }
     const domainContext: ExprContext = { mode: "domain" }
     const plContext: ExprContext = { mode: "pl" }
     const outputContext = (pl: boolean): ExprContext => ({ mode: "output", pl })
     const queryContext = (pl: boolean, scope: QueryScope): ExprContext => ({
     	mode: "query",
     	pl,
     	scope
     })

     const inPl = (ctx: ExprContext): boolean => {
     	switch (ctx.mode) {
     		case "pl":
     			return true
     		case "query":
     		case "output":
     			return ctx.pl
     		case "ddl":
     		case "domain":
     			return false
     		default: {
     			const exhaustive: never = ctx
     			return exhaustive
     		}
     	}
     }

     const promoteSide = (access: SideAccess): SideAccess =>
     	access === "underIsTrue" ? "always" : access

     const underIsTrueContext = (ctx: ExprContext): ExprContext =>
     	ctx.mode === "query" && ctx.scope.kind === "returning"
     		? {
     				...ctx,
     				scope: {
     					kind: "returning",
     					sides: {
     						old: promoteSide(ctx.scope.sides.old),
     						new: promoteSide(ctx.scope.sides.new)
     					}
     				}
     			}
     		: ctx
     ```
   - **What it deletes and prevents:** Deletes `context()`, four cross-cutting optional/boolean fields, all `Set<"old" | "new">` allocations for `RETURNING`, and every `ctx.underIsTrue ?? ctx.returningSides` fallback. Makes contradictory PL/mode states, DDL/domain PL leakage, simultaneous `ON CONFLICT` + `RETURNING`, `underIsTrue` outside `RETURNING`, and narrower `underIsTrue` than `returningSides` unrepresentable at compile time.

> **Verdict: ACCEPTED** (S-TEST, small, P4). ExprContext (verify/sql.ts:226-250) holds mode, excluded, returningSides, underIsTrue (undefined meaning 'same as returningSides', read via fallback at sql.ts:725) and pl, built by context(mode, pl) (sql.ts:255). Every construction today is lawful (sql.ts:984-2727), but the type admits pl:false under mode 'pl', and EXCLUDED with RETURNING. A union keyed by mode, with a scope arm for onConflict and returning and per-side access, is the right representation for this verifier. At `test/support/oracle/verify/sql.ts:226`.

> **Status:** fixed 3b3d7477 — ExprContext is one union by mode: query {pl, scope: plain | onConflict | returning {images: old and new each always, underIsTrue or never}}, output {pl}, ddl, domain, pl; context(), bothSides, oldSide and newSide deleted. Only IS TRUE now reaches an image reached under IS TRUE: NOT and a negation of a NULL image are NULL, which the old shared arm let through (NOT (old.k = new.k) in an INSERT that returns the row it meets); test/unit/sql/audit/operators.ts holds that break, red before.

2. **Split `AuditRule` union and non-exhaustive `disciplineRules` fallback in `violationError` (`test/support/oracle/verify/sql.ts`, lines 95–146)**
   - **Why it matters:** Violates representation-first #3 ("No fallbacks") and #5 ("Closed vocabularies live at their owner"). `AuditRule` lists 22 rule names in a union type while `disciplineRules` lists 11 of them in a separate `ReadonlySet<AuditRule>`, and `violationError` classifies via `disciplineRules.has(violation.rule) ? "UnsupportedOperation" : "MalformedDescription"`. Any newly added discipline rule omitted from `disciplineRules` compiles without error and is silently misreported as `"MalformedDescription"` (as already obscured by `"emptyList"` appended after the discipline rules at line 117).
   - **Concrete change:** Collapse `AuditRule` and `disciplineRules` into one `as const` table mapping every rule to its `CompileError` code, derive `AuditRule` from its keys, and index directly in `violationError`:
     ```ts
     type ViolationCode = "MalformedDescription" | "UnsupportedOperation"

     const auditRuleCode = {
     	identifier: "MalformedDescription",
     	literal: "MalformedDescription",
     	type: "MalformedDescription",
     	param: "MalformedDescription",
     	arity: "MalformedDescription",
     	naming: "MalformedDescription",
     	columnList: "MalformedDescription",
     	context: "MalformedDescription",
     	positional: "MalformedDescription",
     	lex: "MalformedDescription",
     	emptyList: "MalformedDescription",
     	function: "UnsupportedOperation",
     	collation: "UnsupportedOperation",
     	null: "UnsupportedOperation",
     	outerJoin: "UnsupportedOperation",
     	selectStar: "UnsupportedOperation",
     	skipLocked: "UnsupportedOperation",
     	uncastParam: "UnsupportedOperation",
     	untypedLiteral: "UnsupportedOperation",
     	checkWithoutIsTrue: "UnsupportedOperation",
     	domainCheckRefusingNull: "UnsupportedOperation",
     	caseWithoutElse: "UnsupportedOperation"
     } as const satisfies Record<string, ViolationCode>

     type AuditRule = keyof typeof auditRuleCode

     export const violationError = (violation: SqlViolation, label: string): CompileError =>
     	CompileError.make(
     		prose(
     			auditRuleCode[violation.rule],
     			SourceLoc(label, [violation.where]),
     			`sql ${violation.rule}: ${violation.detail}`
     		)
     	)
     ```
   - **What it deletes and prevents:** Deletes the standalone `AuditRule` union, deletes `disciplineRules`, and deletes the `.has(...) ? ... : ...` fallback branch. Makes adding an unclassified or silently misclassified `AuditRule` impossible to write.

> **Verdict: ACCEPTED** (S-TEST, small, P4). AuditRule (sql.ts:92-114) and disciplineRules (sql.ts:130-142) are two lists. violationError (sql.ts:147) classifies by set membership, so a new discipline rule left out of the set reports as MalformedDescription with no compile error. One `as const satisfies Record<string, ViolationCode>` table, with AuditRule derived from its keys, makes the classification total. At `test/support/oracle/verify/sql.ts:130`.

> **Status:** fixed 3b3d7477 — auditRuleCode, one as-const table satisfying Record<string, code>, AuditRule its keys; disciplineRules deleted.

3. **`upperIdentifier` contradicts its documented disjointness invariant (`test/support/oracle/verify/sql.ts`, lines 83–89)**
   - **Why it matters:** Real verifier bug and doc-vs-code contradiction. The comment states that a whole-view alias is *"an installed identifier in upper case, every installed one being lower case, so no generated alias and no installed name."* Yet `const upperIdentifier = regex("^[A-Z_][A-Z0-9_]*$")` accepts `"_"`, `"___"`, `"_0"`, and `"_0_1"` — identifiers containing zero uppercase letters whose lowercase form is identical to themselves, overlapping the installed-identifier namespace.
   - **Concrete change:** Require a valid identifier start (`[A-Z_]`) *and* at least one uppercase letter, using a deterministic, zero-backtracking pattern:
     ```ts
     const upperIdentifier = regex("^(_[0-9_]*)?[A-Z][A-Z0-9_]*$")
     ```
   - **What it deletes and prevents:** Closes the missed rejection where underscore/digit-only identifiers pass as uppercase whole-view aliases despite colliding with lowercase installed names, in guaranteed $O(n)$ time.

> **Verdict: ACCEPTED** (S-TEST, small, P4). upperIdentifier = ^[A-Z_][A-Z0-9_]*$ (sql.ts:86) accepts '_', '__' and '_0'. These have no upper-case letter and are lower-case identifiers too, so a mis-minted alias of that form passes the whole-view-alias check at sql.ts:436 despite the doc's claim (sql.ts:80-85) and wholeViewAlias (sql/naming.ts:218, a lower-case name upper-cased). Requiring at least one letter A-Z closes it. At `test/support/oracle/verify/sql.ts:86`.

> **Status:** fixed 3b3d7477 — upperIdentifier requires a letter A-Z; "_" and "_0" join wholeViewAliasNearMisses (test/unit/sql/audit/operators.ts), admitted before.

4. **Plain `Record<string, ...>` prototype hazard, unchecked bare type names, and duplicated integer roster in `integerBounds` and `numericLikeBuiltins` (`test/support/oracle/verify/sql.ts`, lines 7, 198–215)**
   - **Why it matters:** Violates representation-first #5 ("Closed vocabularies live at their owner") and introduces a real lookup hazard in a boundary verifier. `builtinTypeNames` and `TypeRef` are already imported from `#compiler/core/literal.ts`, yet `integerBounds` is a plain object typed as `Readonly<Record<string, readonly [bigint, bigint]>>` and `numericLikeBuiltins` is `ReadonlySet<string>` listing 7 bare strings with `"smallint"`, `"integer"`, and `"bigint"` duplicated across both:
     - Because `integerBounds` inherits `Object.prototype`, indexing it directly with a bypassed AST's builtin name such as `"toString"` or `"constructor"` (explicitly within this verifier's threat model, line 156) yields a truthy `Function` instead of `undefined`.
     - Because neither collection is constrained by the closed `BuiltinTypeName` type from `#compiler/core/literal.ts`, typos, renames, or dead entries (such as `"money"` if it is not in `builtinTypeNames`, which the `"type"` rule already rejects) go unchecked by TypeScript.
   - **Concrete change:** Import or derive `BuiltinTypeName` from `#compiler/core/literal.ts`, construct `integerBounds` as a `ReadonlyMap` from typed `[BuiltinTypeName, ...]` pairs, and derive `numericLikeBuiltins`'s integer members from `integerBounds.keys()`:
     ```ts
     // BuiltinTypeName exported from #compiler/core/literal.ts (the owner of builtinTypeNames)
     const integerBoundEntries: ReadonlyArray<
     	readonly [BuiltinTypeName, readonly [bigint, bigint]]
     > = [
     	["smallint", integerRanges.int2],
     	["integer", integerRanges.int4],
     	["bigint", integerRanges.int8]
     ]

     const integerBounds: ReadonlyMap<string, readonly [bigint, bigint]> = new Map(integerBoundEntries)

     const nonIntegerNumericBuiltins: ReadonlyArray<BuiltinTypeName> = [
     	"numeric",
     	"real",
     	"double precision",
     	"money"
     ]

     const numericLikeBuiltins: ReadonlySet<string> = new Set([
     	...integerBounds.keys(),
     	...nonIntegerNumericBuiltins
     ])
     ```
     (If `"money"` fails to typecheck against `BuiltinTypeName`, delete it — the `"type"` rule already refuses non-catalogue types.)
   - **What it deletes and prevents:** Deletes the duplicated integer-type list and the prototype-inheriting lookup object; makes `Object.prototype` key collisions on untrusted ASTs and silent drift from `builtinTypeNames` impossible.

> **Verdict: ACCEPTED** (S-TEST, small, P4). At sql.ts:575 the numericLikeBuiltins guard at :571 runs first, but at sql.ts:593 `integerBounds[builtin]` runs on any builtin name. A type-bypassing 'toString' hits Object.prototype and adds a spurious 'use an integer literal' report beside the real one from :590: a wrong message, not a missed refusal. A ReadonlyMap typed by the builtin names of core/literal.ts, with numericLikeBuiltins derived from its keys, is right. 'money' is in builtinTypeNames (core/literal.ts:24), so it stays. At `test/support/oracle/verify/sql.ts:209`.

> **Status:** fixed 3b3d7477 — integerBounds a ReadonlyMap and numericLikeBuiltins a ReadonlySet derived from its keys, both typed by TypeRef's builtin names (core/literal.ts, numeric and bit among them).

5. **Duplicated `OperandBody` descent and uncaught crash on empty `setOp.arms` in `bodyWidth` and `bodyAliases` (`test/support/oracle/verify/sql.ts`, lines 309–328)**
   - **Why it matters:** Violates "one implementation per concept" and causes a real boundary-verifier crash. `bodyWidth` and `bodyAliases` implement the exact same recursive `switch` over `OperandBody` (`core`, `setOp -> arms[0]`, `select -> body`). Additionally, `bodyWidth`'s doc claims it returns the width *"when it is known statically"* while returning an unconditional `number`, and both functions index `body.arms[0]` without checking whether `arms` is empty. Because this verifier audits ASTs that may bypass TypeScript's types (line 156) and reports `"emptyList"` (line 117), a malformed `setOp` with `arms: []` inside a CTE or outer `setOp` arm causes `bodyWidth`/`bodyAliases` to throw `TypeError: Cannot read properties of undefined (reading 'kind')` instead of reporting `"emptyList"`.
   - **Concrete change:** Collapse both switches into one exhaustive `firstCore` returning `Option.Option<SelectCore>` via `Arr.head`, and derive `bodyWidth`, `selectWidth`, and `bodyAliases` from it:
     ```ts
     const firstCore = (body: OperandBody): Option.Option<SelectCore> => {
     	switch (body.kind) {
     		case "core":
     			return Option.some(body)
     		case "setOp":
     			return Option.flatMap(Arr.head(body.arms), firstCore)
     		case "select":
     			return firstCore(body.body)
     		default: {
     			const exhaustive: never = body
     			return exhaustive
     		}
     	}
     }

     const bodyWidth = (body: OperandBody): Option.Option<number> =>
     	Option.map(firstCore(body), (core) => core.targets.length)

     const selectWidth = (select: OperandSelect): Option.Option<number> => bodyWidth(select.body)

     const bodyAliases = (
     	body: OperandBody
     ): Option.Option<ReadonlyArray<string | undefined>> =>
     	Option.map(firstCore(body), (core) => Arr.map(core.targets, (target) => target.alias))
     ```
   - **What it deletes and prevents:** Deletes the duplicate `OperandBody` switch and reconciles the return type with the doc comment; makes unhandled `OperandBody` variants a compile error and eliminates `TypeError` crashes when auditing malformed empty `setOp` arms.

> **Verdict: ADAPTED** (S-TEST, small, P4). The duplication is real: bodyWidth and bodyAliases (sql.ts:301-327) and sql/ast.ts:1303 bodyPositionNames each descend to the first core. The empty-arms crash needs data that bypasses the type: arms are typed with two or more members (ast.ts:1258-1280), and such data fails loudly with a TypeError anyway. Better change: export a total firstCore(body): SelectCore from sql/ast.ts beside bodyPositionNames, with no Option since arms are nonempty by type, and derive width, aliases and position names from it. At `test/support/oracle/verify/sql.ts:301`.

> **Status:** fixed 3b3d7477 — sql/ast.ts exports firstCore(body): SelectCore beside bodyPositionNames, which reads it, as bodyWidth and bodyAliases do. The empty-arms crash is wrong, as the verdict says: arms are typed with two members or more.

6. **Hand-rolled parsing with dead `Option` fallbacks in `isDecimalText` and wasted hot-path allocations in `isGeneratedRelationName` (`test/support/oracle/verify/sql.ts`, lines 68–93, 169–196)**
   - **Why it matters:** Violates representation-first #3 ("No fallbacks") and wastes allocations on every audited statement even though `arkregex` (`regex`) is already imported on line 3 and used for `upperIdentifier`, `hexDigits`, and `packArray`:
     - `isDecimalText` is 28 lines of dual `while` loops that call `Option.getOrElse(Str.charAt(value, i), () => "")` on every single character — allocating an `Option` per character and fabricating a dead `""` fallback for an `undefined` that `i < value.length` already excluded (line 172 even indexes `value[i]` directly).
     - `isGeneratedRelationName` unconditionally executes `Str.split("n")(Str.slice(1)(name))` and array-destructures `[view, within, ...rest]` (3 allocations) *before* checking `Str.startsWith("v")(name)`, paying those allocations on every base-table identifier in every audited query.
   - **Concrete change:** Replace all three imperative recognizers with compiled `arkregex` patterns:
     ```ts
     const generatedRelationName = regex(
     	"^(r(0|[1-9][0-9]*)|v(0|[1-9][0-9]*)n(0|[1-9][0-9]*))$"
     )
     const generatedColumnName = regex("^c(0|[1-9][0-9]*)$")
     const decimalText = regex("^-?[0-9]+(\\.[0-9]+)?$")
     ```
     (Using `0|[1-9][0-9]*` also rejects non-canonical zero-padded generated names like `r00`, `v00n01`, or `c01` if `isDecimal` currently permits leading zeros.)
   - **What it deletes and prevents:** Deletes ~35 lines of stateful string slicing/splitting/looping, both dead `Option.getOrElse(..., () => "")` fallbacks, per-character `Option` allocations on numeric literals, and 3 allocations per non-`r` relation name on the audit hot path.

> **Verdict: ACCEPTED** (S-TEST, small, P4). isDecimalText (sql.ts:178-206) is a two-loop scanner with dead Option.getOrElse(..., () => '') fallbacks. isGeneratedRelationName (sql.ts:66-78) splits the name before testing for 'v'. arkregex is already imported (sql.ts:3, used at :86, :124, :127). Compiled patterns are shorter and total. Keep isDecimal's no-leading-zero rule (core/text.ts:453) for the generated names, which Neon's 0|[1-9][0-9]* does. The cost is negligible, so this is a cleanup. At `test/support/oracle/verify/sql.ts:178`.

> **Status:** fixed 3b3d7477 — generatedRelationName, generatedColumnName and decimalLiteral are arkregex patterns, a generated name's number with no leading zero as isDecimal; isDecimalText and its Option fallbacks deleted.

7. **Vestigial single-rule wrapper `builtinCallRule` (`test/support/oracle/verify/sql.ts`, lines 153–161)**
   - **Why it matters:** Violates representation-first #1 (weakened return type hiding a known constant). As its own doc comment explains, `NULLIF` and `COALESCE` are now `Expr` variants rather than function calls, so `builtinCallRule(name)` can only ever return `"function"` or `undefined`. Widening its return type to `AuditRule | undefined` erases that `"function"` is the sole possible violation and forces callers to thread an `undefined`-guarded `AuditRule` through an unnecessary indirection.
   - **Concrete change:** Delete `builtinCallRule` and check `!builtinNames.has(name)` directly at the call site, recording `"function"` directly.
   - **What it deletes and prevents:** Deletes the dead `AuditRule | undefined` wrapper and its caller-side `undefined` plumbing, making it obvious at the call site that non-catalogue builtin calls map strictly to `"function"`.

> **Verdict: ACCEPTED** (S-TEST, small, P4). builtinCallRule (sql.ts:168-169) returns only 'function' or undefined. Its one caller (sql.ts:945) re-tests for undefined. Inlining `!builtinNames.has(name)` and reporting 'function' directly removes the indirection. At `test/support/oracle/verify/sql.ts:168`.

> **Status:** fixed 3b3d7477 — builtinCallRule inlined: the call reports rule function where builtinNames lacks the name.
