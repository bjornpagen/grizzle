# Neon review: the toolchain's lint plugin, land script and tool wrappers (call 2 of 4)

Call `tc-gate2.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/devtools/src/oxlint/rules/no-case-list.ts`

## Findings (verbatim)

1. **Shared mutable `seen: Set<AnyNode>` poisons sibling branches in `caseListOf` and `specOf` lacks cycle protection (`packages/devtools/src/oxlint/rules/no-case-list.ts`: `caseListOf`, `originOf`, `optionsOf`, `specOf`)**
   > **Status:** fixed c457e776 — toolchain: the resolver is memoized per node with a cycle answer of its own (`memoized(onCycle, compute)`), so a union's arms sharing a constant each resolve it and `const a = b; const b = a` as a spec reads as unknown where it overflowed the stack; the seen Sets are deleted.
   - **Why it matters:** A flat `Set<AnyNode>` conflates two distinct states — *currently on the active call stack (cycle)* and *already evaluated in a sibling branch* — violating *make illegal states unrepresentable*. Two concrete bugs follow directly:
     1. **False negative on shared constants in `union`:** In `case "union"`, `Arr.map(optionsOf(node.arguments, new Set()), (option) => caseListOf(option, seen))` threads one mutated `seen` set across every arm. For `const base = element(cases); oneOf(map(base, f), map(base, g))` (or `oneOf(base, base)`), arm 1 inserts `base`'s `CallExpression` initializer into `seen` and returns `Option.some(...)`; arm 2 resolves `base` to the same AST node, hits `if (seen.has(node)) return Option.none()`, and makes `Arr.every(lists, Option.isSome)` return `false`, silently missing the violation.
     2. **Linter crash on cyclic specs:** `specOf` passes no cycle guard at all; `const a = b; const b = a; exhaust(a, check)` recurses without bound and throws `RangeError: Maximum call stack size exceeded`. Backtracking (`seen.delete`) alone would also degrade to $O(2^n)$ on nested DAGs (`g1 = oneOf(g0, g0)`, etc.).
   - **Concrete change:** Replace per-call `seen: Set<AnyNode>` parameters with a 3-state memo table and one small combinator shared by `resolveTarget`, `originOf`, and `caseListOf`:
     ```ts
     type Memo<A> =
     	| Readonly<{ kind: "visiting" }>
     	| Readonly<{ kind: "done"; value: A }>

     const memoized =
     	<A>(cache: Map<AnyNode, Memo<A>>, onCycle: A, compute: (node: AnyNode) => A) =>
     	(expression: AnyNode): A => {
     		const node = bare(expression)
     		const entry = cache.get(node)
     		if (entry !== undefined) {
     			return entry.kind === "visiting" ? onCycle : entry.value
     		}
     		cache.set(node, { kind: "visiting" })
     		const value = compute(node)
     		cache.set(node, { kind: "done", value })
     		return value
     	}
     ```
   - **What it deletes & prevents:** Deletes every `seen: Set<AnyNode>` parameter and all six ad-hoc `new Set()` allocations. Makes sibling-branch cache poisoning, cyclic `const` stack overflows, and exponential DAG re-traversal impossible, bounding every analysis to $O(V + E)$.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). caseListOf threads one mutable `seen` set through every arm of a union (oxlint/rules/no-case-list.ts:432-434), so an arm reaching a node a sibling already visited (`oneOf(base, base)`) is dropped and the case list escapes the rule, and specOf (no-case-list.ts:442-448) follows constants with no visited set at all. Scope `seen` to the path being followed (a copy per branch) and give specOf the same guard. At `vendor/toolchain/packages/devtools/src/oxlint/rules/no-case-list.ts:432`.

2. **`heldBy` ignores `declarator.id`, returning the whole container initializer for every destructured `const` (`packages/devtools/src/oxlint/rules/no-case-list.ts`: `heldBy`)**
   > **Status:** fixed c457e776 — toolchain: `boundBy` reads the declarator's pattern, so `const { gen } = { gen: element(cases) }` and `const [roster] = [ROSTER]` resolve to the element bound (by key, index or rest), not the whole initializer.
   - **Why it matters:** `heldBy` checks `declarator.type === "VariableDeclarator" && declaration.kind === "const" && declarator.init !== null` and immediately returns `Option.some(declarator.init)` without inspecting `declarator.id`. Treating every binding pattern as an `Identifier` causes both false positives and false negatives:
     - **False positives:** `const [roster] = [ROSTER]; exhaust({ generator: element(roster) }, check)` and `const [dict] = [dictionary(["a", "b"])]; exhaust({ generator: element(dict) }, check)` resolve `roster`/`dict` to the outer `ArrayExpression` written in test scope, flagging valid source rosters and dictionaries. `const { spec } = { generator: constant(1), spec: { generator: int(0, 10) } }; exhaust(spec, check)` resolves `spec` to the outer object, so `fieldOf` reads the sibling `generator: constant(1)` and flags a valid search.
     - **False negatives:** `const { gen } = { gen: element(cases) }; exhaust({ generator: gen }, check)` and `const [gen] = [element(cases)]; exhaust({ generator: gen }, check)` resolve `gen` to the outer object/array instead of `element(cases)`, so `caseListOf` returns `Option.none()`.
   - **Concrete change:** Project the binding pattern structurally against the resolved initializer instead of returning raw `declarator.init`:
     ```ts
     const boundInitOf = (
     	pattern: AnyNode,
     	init: AnyNode,
     	name: string
     ): Option.Option<AnyNode> => {
     	if (pattern.type === "Identifier") {
     		return pattern.name === name ? Option.some(init) : Option.none()
     	}
     	const resolved = resolveExpression(init)
     	if (Option.isNone(resolved)) {
     		return Option.none()
     	}
     	if (pattern.type === "ObjectPattern" && resolved.value.type === "ObjectExpression") {
     		return Arr.findFirst(pattern.properties, (prop) => {
     			if (prop.type !== "Property") {
     				return Option.none()
     			}
     			return Option.flatMap(propertyNameOf(prop), (key) =>
     				Option.flatMap(propertyOf(resolved.value, key), (entry) =>
     					boundInitOf(prop.value, entry.value, name)
     				)
     			)
     		})
     	}
     	if (pattern.type === "ArrayPattern" && resolved.value.type === "ArrayExpression") {
     		return Arr.findFirst(pattern.elements, (element, index) => {
     			if (element === null) {
     				return Option.none()
     			}
     			return Option.flatMap(elementAt(resolved.value, index), (value) =>
     				boundInitOf(element, value, name)
     			)
     		})
     	}
     	return Option.none()
     }
     ```
     (Where `elementAt` returns `Option.none()` if any earlier element in `ArrayExpression` is a `SpreadElement`.)
   - **What it deletes & prevents:** Replaces the unchecked `declarator.init` return in `heldBy`; makes container/element conflation on destructured `const` bindings unrepresentable.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). heldBy (oxlint/rules/no-case-list.ts:296-307) returns the declarator's init for any const definition without matching the binding against declarator.id, so `const { a, b } = lists` resolves a and b both to the whole `lists` object. Resolve the bound name through the id pattern (object and array destructuring), or treat a destructured binding as unresolved. At `vendor/toolchain/packages/devtools/src/oxlint/rules/no-case-list.ts:296`.

3. **Constant dereferencing, import identity, and object-property lookup are fractured across seven partial helpers (`packages/devtools/src/oxlint/rules/no-case-list.ts`: `Imported`, `importedOf`, `exportOf`, `heldBy`, `rootOf`, `fieldOf`, `specOf`, `caseListOf`, `optionsOf`)**
   > **Status:** fixed c457e776 — toolchain: one resolver, `targetOf`, follows a name through every constant, destructuring, object and array literal, spread and import (Imported tagged namespace, default or named; a lookup found, absent or unknown; `exportOf` reading every export form); the seven partial helpers are deleted.
   - **Why it matters:** Violates *one implementation per concept* and *make illegal states unrepresentable*. `Imported` overloads `name: Option.Option<string>` to mean "namespace import", and each caller re-implements a different subset of binding resolution, contradicting the rule's own contract ("a name is followed to the constant, or the property of a constant's object literal, that holds it"):
     - `caseListOf`, `specOf`, and `optionsOf` only check `Identifier`, missing `MemberExpression` (`const g = { a: element(cases) }; exhaust({ generator: g.a }, check)`, `exhaust(specs.a, check)`, `oneOf(opts.list)`).
     - `heldBy` does not transitively dereference `node.object` or call `bare` on it, missing `const alias = obj; element(alias.xs)`, `const alias = importedNs; element(alias.xs)`, `(obj as const).xs`, `obj["a-b"]` (despite `propertyNameOf` supporting string keys), and `groups[0]`. `optionsOf` inspects only one `heldBy` hop, missing `const a = [constant(1)]; const b = a; oneOf(b)`.
     - `heldBy` and `fieldOf` duplicate `ObjectExpression` property lookup and both ignore `SpreadElement`, missing `const base = { generator: element(cases) }; exhaust({ ...base, count: 10 }, check)`.
     - `importedOf` drops `ImportDefaultSpecifier` (`import cases from "#test/cases.ts"; element(cases)` is missed), and `exportOf` handles only 1-level `MemberExpression` and no `const` aliases (`import * as P from "@bjornpagen/testing/property"; P.property.explore(element(cases), spec)` and `const pick = element; pick(cases)` are missed).
   - **Concrete change:** Represent imports and resolved targets as closed discriminated unions and unify all dereferencing into one memoized `resolveTarget` plus one spread-aware `propertyOf` (scanning `ObjectExpression.properties` right-to-left and recursing through `SpreadElement` via `resolveTarget`):
     ```ts
     type Imported =
     	| Readonly<{ kind: "namespace"; module: string }>
     	| Readonly<{ kind: "named"; module: string; name: string }>
     	| Readonly<{ kind: "default"; module: string }>

     type Target =
     	| Readonly<{ kind: "expression"; node: AnyNode }>
     	| Readonly<{ kind: "import"; imported: Imported; members: ReadonlyArray<string> }>
     ```
     - `resolveTarget` unwraps `bare`, resolves `Identifier` to either `{ kind: "import", imported, members: [] }` or recursively through `boundInitOf`, and resolves `MemberExpression` (both `obj.prop` and computed literal `obj["prop"]` / `arr[0]`) by recursing on `node.object` first: extending `members` on an `import` target or projecting via `propertyOf` / `elementAt` on an `ObjectExpression` / `ArrayExpression` target.
     - `exportOf(callee)` reduces to matching `target.kind === "import"` and joining `imported` with `members` (`namespace` requires non-empty `members`; `named` prepends `imported.name`; `default` prepends `"default"`).
     - `specOf`, `caseListOf`, `originOf`, `optionsOf`, and `lengthOriginOf` all take `resolveTarget(expr)` instead of chasing `Identifier`/`MemberExpression` themselves.
   - **What it deletes & prevents:** Deletes `heldBy`, `rootOf`, the duplicate property scan in `fieldOf`, `specOf`'s bespoke recursion, `exportOf`'s two-branch AST walk, and the `Option<string>` namespace encoding in `Imported`. Eliminates every alias, member-chain, object-spread, computed-literal-key, and default-import bypass in one place.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). Resolution is split over importedOf, exportOf, heldBy, rootOf, fieldOf, specOf and caseListOf: MemberExpression is followed in caseListOf but not specOf, default imports are not handled (oxlint/rules/no-case-list.ts:178) and namespace imports only partly, so one constant resolves in one helper and not in another. One resolver for constant references (identifier, member, each import kind), used by every helper, within the one file. At `vendor/toolchain/packages/devtools/src/oxlint/rules/no-case-list.ts:178`.

4. **`caseModuleOf` ignores `options.cases`, breaking imported case modules outside test scope (`packages/devtools/src/oxlint/rules/no-case-list.ts`: `ownListsAreCases`, `caseModuleOf`, `isAtAny`, `pathOfSpecifier`)**
   > **Status:** fixed c457e776 — toolchain: `isCaseFile` judges an imported module by `options.cases` as by test scope and resolves the "." and ".." specifiers, so a list imported from a case module outside test scope reports.
   - **Why it matters:** Violates *one implementation per concept* and creates a direct bug contradicting the `Options` contract ("files whose own lists are lists of cases beyond test scope, whose lists always are: a directory (`src/planted/`), or one file, from the repository root"). `ownListsAreCases` checks `isTestScope(path) || isAtAny(context.filename, options.cases)`, whereas `caseModuleOf` checks only `isTestScope(pathOfSpecifier(path, module))`. When a file under `options.cases` (e.g. `src/planted/cases.ts`) exports a list and a test imports it (`import { planted } from "./planted/cases.ts"; exhaust({ generator: element(planted) }, check)`), neither file reports an error. Additionally, `pathOfSpecifier` fails to classify `"."` and `".."` as relative specifiers (falling into the package branch and yielding `""`), and `isAtAny` matches every absolute path if an entry trims to `""`.
   - **Concrete change:** Unify "is a case-bearing file" into one predicate used by both `ownListsAreCases` and `caseModuleOf`, fix `"."`/`".."` in `pathOfSpecifier`, and normalize `options.cases` once at rule setup (rejecting empty entries and matching directory index paths):
     ```ts
     const isRelativeSpecifier = (specifier: string): boolean =>
     	specifier === "." ||
     	specifier === ".." ||
     	Str.startsWith("./")(specifier) ||
     	Str.startsWith("../")(specifier)

     const isCasePath = (filePath: string): boolean =>
     	isTestScope(filePath) || isAtAny(filePath, compiled.cases)
     ```
     In `caseModuleOf`, test `isCasePath(pathOfSpecifier(path, module))` (and for relative specifiers when `cwd` is a package root, also `isAtAny(pathOfSpecifier(context.filename, module), compiled.cases)` so repo-root `options.cases` entries still match).
   - **What it deletes & prevents:** Collapses two divergent case-scope checks into one predicate; prevents modules listed in `options.cases` from silently passing whenever their lists are imported into tests.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). caseModuleOf (oxlint/rules/no-case-list.ts:269-277) decides whether an imported module holds cases without consulting options.cases, so imported case modules outside the test scope are misjudged, and pathOfSpecifier (no-case-list.ts:127) does not resolve the bare `.` and `..` specifiers. Judge an imported module by the same options.cases test as the file's own lists and normalize `.`/`..` to their index modules. At `vendor/toolchain/packages/devtools/src/oxlint/rules/no-case-list.ts:269`.

5. **`originOf` and `optionsOf` miss method calls on case lists, spread elements, and non-literal weights, and retain dead guards (`packages/devtools/src/oxlint/rules/no-case-list.ts`: `originOf`, `optionsOf`, `isFunctionLiteral`, `caseListOf`)**
   > **Status:** fixed c457e776 — toolchain: a method call on a case list (`xs.slice(0)`, `flatMap`) is the list it is called on, spread arguments and array spreads are followed, a weight is read as an integer (a computed weight counts), and the dead isFunctionLiteral guards are deleted.
   - **Why it matters:** Four real false negatives plus dead control flow:
     1. **Array method calls bypassed:** `originOf`'s `CallExpression` branch checks only `node.arguments`, never `node.callee.object`. Every native array transform (`cases.filter(...)`, `cases.map(...)`, `cases.flatMap(...)`, `cases.slice(...)`, `cases.concat(...)`, `[1, 2, 3].map(...)`) returns `Option.none()`, even though `Arr.filter(cases, ...)` is caught.
     2. **Spread elements bypassed:** `originOf` returns `Option.none()` for `SpreadElement` in `CallExpression` arguments (`nonEmpty(...cases)`), and in non-test files (`!ownListsAreCases`) short-circuits `if (written) return Option.none()` on `[...importedCases, extra]` without checking the spread. `optionsOf` never unwraps `SpreadElement`, so `oneOf(...opts)` and `oneOf([...a, ...b])` return `[SpreadElement]` and fail `caseListOf`.
     3. **Non-literal weights bypass `union`:** `optionsOf` strips only raw `isPrimitiveLiteral` AST nodes, so `const W = 2; weighted([W, constant(1)], [1, constant(2)])` and `weighted([1 + 1, constant(1)], [1, constant(2)])` keep `W` / `1 + 1` as options; `caseListOf` returns `Option.none()` for them and suppresses the violation.
     4. **Dead guards:** `isFunctionLiteral(bare(argument))` in `originOf` and `isFunctionLiteral(bare(argument)) || isPrimitiveLiteral(bare(argument))` in `case "each"` do nothing because both `originOf` and `caseListOf` already return `Option.none()` on function and primitive literals.
   - **Concrete change:**
     - In `originOf` for `CallExpression` (when `!isMint(node.callee)`): check `node.callee.object` whenever `node.callee` is a `MemberExpression` whose `resolveTarget(node.callee.object)` is **not** a bare namespace import (`{ kind: "import", imported: { kind: "namespace" }, members: [] }` — avoiding false positives on `testHelpers.fromRoster(ROSTER)` while catching `cases.filter(...)`, `[1, 2].map(...)`, and `C.cases.filter(...)`), and unwrap `SpreadElement` on `node.arguments`.
     - In `originOf` for `ArrayExpression`: change `if (written) { return ownListsAreCases ? ... : Option.none() }` to `if (ownListsAreCases && written) { return Option.some({ kind: "written", list: node }) }`, falling through to inspect `SpreadElement`s when `!ownListsAreCases`.
     - In `optionsOf`: unwrap `SpreadElement` (`expr.type === "SpreadElement" ? expr.argument : expr`), resolve via `resolveTarget`, and drop any expression that is `isPrimitiveLiteral(node)` or `Option.isSome(constIntOf(node))`.
     - Delete `isFunctionLiteral` and the redundant guards in `originOf` and `case "each"`.
   - **What it deletes & prevents:** Deletes `isFunctionLiteral` and two redundant branch conditions; closes native method-chain, spread, and named/computed-weight bypasses.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). originOf (oxlint/rules/no-case-list.ts:320-343) does not follow a method call on a case list or a spread element, optionsOf (no-case-list.ts:369) drops only primitive-literal weights so a weight held in a constant is taken for an option, and the isFunctionLiteral guards (no-case-list.ts:341, 427) can never fire. Follow those forms, resolve weights through constants, and delete the dead guards. At `vendor/toolchain/packages/devtools/src/oxlint/rules/no-case-list.ts:320`.

6. **`lengthOriginOf` and `isDegenerate` ignore `const` bindings and compare raw source text (`packages/devtools/src/oxlint/rules/no-case-list.ts`: `lengthOriginOf`, `isDegenerate`)**
   > **Status:** fixed c457e776 — toolchain: `integerOf` reads a bound through constants and the sign and arithmetic tables (`int(1_000, 1000)` is degenerate), `lengthOriginOf` follows a length a constant holds, and `isDegenerate` compares integers or the same target, never source text.
   - **Why it matters:** Raw source text is the wrong representation for numeric bounds (*choose coordinates that delete special cases*). `lengthOriginOf` never resolves `const` bindings, so `const last = cases.length - 1; int(0, last)` and `const n = cases.length; int(0, n - 1)` return `Option.none()`. `isDegenerate` compares `context.sourceCode.getText(bare(lo)) === context.sourceCode.getText(bare(hi))`, missing `const lo = 0; const hi = 0; int(lo, hi)`, `const n = 5; int(n, 5)`, `int(1_000, 1000)`, `int(1 + 2, 3)`, and whitespace differences like `int(1 + 2, 1+2)`.
   - **Concrete change:** Add a small constant-integer evaluator over `resolveTarget` and route both `lengthOriginOf` and `isDegenerate` through `resolveTarget`:
     ```ts
     const constIntOf = (expression: AnyNode): Option.Option<number> => {
     	const target = resolveTarget(expression)
     	if (target.kind !== "expression") {
     		return Option.none()
     	}
     	const { node } = target
     	if (node.type === "Literal" && typeof node.value === "number" && Number.isInteger(node.value)) {
     		return Option.some(node.value)
     	}
     	if (node.type === "UnaryExpression" && (node.operator === "-" || node.operator === "+")) {
     		return Option.map(constIntOf(node.argument), (n) => (node.operator === "-" ? -n : n))
     	}
     	if (node.type === "BinaryExpression" && (node.operator === "+" || node.operator === "-" || node.operator === "*")) {
     		return Option.flatMap(constIntOf(node.left), (l) =>
     			Option.map(constIntOf(node.right), (r) =>
     				node.operator === "+" ? l + r : node.operator === "-" ? l - r : l * r
     			)
     		)
     	}
     	return Option.none()
     }
     ```
     - In `lengthOriginOf(bound)`: resolve `bound` via `resolveTarget`; on `{ kind: "import", imported, members }`, if `Arr.last(members)` is `"length"` and it addresses a member of an exported binding (`imported.kind !== "namespace" || members.length >= 2`), check `caseModuleOf` so `const n = C.cases.length; int(0, n - 1)` is caught; on `{ kind: "expression", node }`, recurse through `BinaryExpression` (`-` on `left`, and `+` on either side when the other side is `constIntOf`) and check `.length` (`!computed && property.name === "length"` or computed `"length"`).
     - In `isDegenerate(lo, hi)`: return `true` if both evaluate to equal `constIntOf` numbers (treating `-0` and `0` as equal via `===`), or both resolve to the same `Variable` (catching `const a = n; int(a, n)`), or both have equal `getText` after `resolveTarget`.
   - **What it deletes & prevents:** Replaces brittle raw-text comparison with semantic integer evaluation and binding resolution, making aliased length bounds and reformatted/aliased degenerate ranges impossible to slip past.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). lengthOriginOf (oxlint/rules/no-case-list.ts:346-356) recognizes `xs.length` only written in place, not through `const n = xs.length`, and isDegenerate (no-case-list.ts:358-360) calls two bounds one value only when their source text matches, so `3` and a `const n = 3` differ. Resolve bounds through const bindings and compare resolved values. At `vendor/toolchain/packages/devtools/src/oxlint/rules/no-case-list.ts:346`.

7. **Untagged `Holds` union, unindexed `Options` arrays, and no file-level import bailout run `getScope()` and linear scans on every `CallExpression` in the repository (`packages/devtools/src/oxlint/rules/no-case-list.ts`: `Holds`, `Options`, `noCaseList`, `drawsOf`, `isMint`, `holdsOf`, `spaceOf`)**
   > **Status:** fixed c457e776 — toolchain: `Holds` is tagged (`{ kind: "argument", index }` or `{ kind: "field", name }`; consumers migrate, docs/migrations.md), the options are parsed once into one role per export in a Map, and a file importing none of the configured modules is passed over before any call is read.
   - **Why it matters:**
     1. **Hot-path performance bug:** `noCaseList` attaches a `CallExpression` visitor to every file in the workspace even though almost no files import a search module. Every `CallExpression` in every file executes `holdsOf` → `exportOf` → `resolve` → `context.sourceCode.getScope(identifier)` + full scope-chain walk + `importedOf` + linear `Arr.findFirst` across `options.searches`. Even within files that import searches, `drawsOf`, `isMint`, `holdsOf`, and `caseModuleOf` linearly scan option arrays on every node.
     2. **Weak representation in `Holds`:** `Schema.Union([Schema.Struct({ argument: Schema.Int }), Schema.Struct({ field: Schema.String })])` has no discriminant tag, permits negative `argument` indices (`call.arguments[-1]` is silently `undefined`), accepts objects carrying both `argument` and `field` (silently ignoring `field`), and dispatches via `"argument" in holds` instead of an exhaustive `switch`.
   - **Concrete change:**
     1. Hard-cutover `Holds` to a `kind`-discriminated union with a non-negative index constraint and exhaustive `switch (holds.kind)` in `spaceOf` (cutting over `CASE_LISTS` and rule config in the same change):
        ```ts
        const Holds = Schema.Union([
        	Schema.Struct({
        		kind: Schema.Literal("argument"),
        		index: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
        	}),
        	Schema.Struct({ kind: Schema.Literal("field"), name: Schema.String })
        ])
        ```
     2. Compile `options` once at the rule boundary into an O(1) lookup table keyed by `(module, name)` over a disjoint `ExportRole` union, plus `searchModules: ReadonlySet<string>` and `dictionaries: ReadonlySet<string>`:
        ```ts
        type ExportRole =
        	| Readonly<{ kind: "search"; space: Holds }>
        	| Readonly<{ kind: "generator"; draws: Draws }>
        	| Readonly<{ kind: "mint" }>
        ```
     3. Before building visitors in `noCaseList`, check whether `context.sourceCode.ast.body` contains any `ImportDeclaration` with `searchModules.has(stmt.source.value)`; if not, immediately `return {}` (an `ImportBinding` can only come from a top-level `ImportDeclaration`, so zero searches can match).
   - **What it deletes & prevents:** Deletes three linear-scan helpers (`drawsOf`, `isMint`, `holdsOf`) and the untagged `"argument" in holds` check; cuts work on non-search files from $O(\text{calls} \times (\text{scope depth} + |\text{searches}|))$ to $O(\text{imports})$ with zero `CallExpression` callbacks, and makes missing a new `Holds` variant or supplying a negative argument index a compile/decode error.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P4). Holds (oxlint/rules/no-case-list.ts:17-20) is an untagged union told apart by shape, and the rule runs scope lookups on every CallExpression (no-case-list.ts:464) even in files importing no generator module. Add a file-level bailout when the program imports none of the configured modules and tag Holds, cutting over the two consumers' `space: { argument: 0 }` configs (grizzle oxlint.config.ts:712, toolchain oxlint.config.ts:30). Indexing the Options arrays is unnecessary: they hold a few entries. At `vendor/toolchain/packages/devtools/src/oxlint/rules/no-case-list.ts:17`.

8. **`CaseList` lacks a `choice` variant, causing multi-arm `union`s of constants to report a false `"one value"` diagnostic (`packages/devtools/src/oxlint/rules/no-case-list.ts`: `CaseList`, `caseListOf`, `messageOf`)**
   > **Status:** fixed c457e776 — toolchain: `CaseList` gains a `choice` arm with a message of its own (message ids single, members, indices, choice, by rule.ts `withMessages`), so `oneOf([constant(1), constant(2)])` reports a choice of case lists, not "one value".
   - **Why it matters:** Violates *make illegal states unrepresentable* and produces a factually wrong error message. Because `CaseList` only models `members | indices | single`, `case "union"` collapses all arms with `Arr.headNonEmpty(lists)`. For `oneOf(constant(1), constant(2), constant(3))` or `oneOf(constant(1), element(cases))`, the first arm is `{ kind: "single" }`, so `messageOf` reports `"This search's space is one value: its one case is an example..."` — contradicting the actual multi-value space.
   - **Concrete change:** Add a `choice` arm to `CaseList` and return it whenever a `union` has more than one arm (a 1-arm `oneOf(x)` still unwraps to `x`):
     ```ts
     type CaseList =
     	| Readonly<{ kind: "members"; origin: Origin }>
     	| Readonly<{ kind: "indices"; origin: Origin }>
     	| Readonly<{ kind: "single" }>
     	| Readonly<{ kind: "choice"; arms: Arr.NonEmptyReadonlyArray<CaseList> }>
     ```
     Handle `"choice"` exhaustively in `messageOf` (reporting that every one of the choice's `arms.length` branches is a fixed case or case list).
   - **What it deletes & prevents:** Removes the lossy `Arr.headNonEmpty(lists)` discard in `case "union"` for multi-branch choices; makes misreporting a multi-arm `oneOf`/`weighted`/`proportional` as `"one value"` unrepresentable.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). caseListOf collapses a union to its head arm (oxlint/rules/no-case-list.ts:435-437), so `oneOf(a, b)` over constants is reported with the "one value" message though it draws two; the refusal itself is right, only its diagnosis is wrong. Add a choice variant to CaseList with its own message. At `vendor/toolchain/packages/devtools/src/oxlint/rules/no-case-list.ts:435`.
