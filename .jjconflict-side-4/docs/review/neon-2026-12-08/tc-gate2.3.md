# Neon review: the toolchain's lint plugin, land script and tool wrappers (call 3 of 4)

Call `tc-gate2.3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/devtools/src/oxlint/rules/side-effect-free.ts`
- `packages/devtools/src/workspace/catalog-agreement.ts`

## Findings (verbatim)

1. **Fail-open TypeScript node skipping silently disables all checks inside `<T>expr` (`TSTypeAssertion`) and any unlisted runtime `TS*` node** — `packages/devtools/src/oxlint/rules/side-effect-free.ts` (`VALUE_TS_NODES`, `TYPE_KEYS`, `isTypeNode`, `childrenOf`, `nodesUnder`, `isTypePosition`).
   > **Status:** fixed 73bb6a2 — toolchain: side-effect-free's walk skips only the type nodes it lists (TYPE_KEYS, TYPE_DECLARATIONS), so `<T>x` and any TypeScript node it does not know are walked as values; VALUE_TS_NODES and isTypeNode are deleted.
   - **Why it matters:** `isTypeNode` classifies any node whose type starts with `"TS"` and is absent from `VALUE_TS_NODES` as a compile-time type. `TSTypeAssertion` (`<any>launchMissiles()` in any `.ts` file) and non-type `TSImportEqualsDeclaration` are omitted from `VALUE_TS_NODES`. Because `nodesUnder` stops at `isTypeNode` and `isTypePosition` ignores any identifier with an `isTypeNode` ancestor, `<any>launchMissiles()` or `<void>(globalThis.x = 1)` inside a `@__NO_SIDE_EFFECTS__` function passes with zero diagnostics. This violates representation-first closed vocabularies (a fail-open prefix denylist instead of structural type positions).
   - **Concrete change:** Delete `VALUE_TS_NODES` and `isTypeNode`. Define the closed set of type-only declarations and check `TYPE_KEYS` on parent–child edges in both traversal and identifier classification:
     ```ts
     const TYPE_KEYS: ReadonlySet<string> = new Set([
       "typeAnnotation",
       "typeArguments",
       "typeParameters",
       "returnType",
       "implements",
       "superTypeArguments"
     ])

     const TYPE_DECLARATIONS: ReadonlySet<string> = new Set([
       "TSTypeAliasDeclaration",
       "TSInterfaceDeclaration",
       "TSDeclareFunction",
       "TSEmptyBodyFunctionExpression"
     ])

     const isTypeEdge = (parent: AnyNode, child: AnyNode): boolean => {
       if (TYPE_DECLARATIONS.has(parent.type)) {
         return true
       }
       for (const key of TYPE_KEYS) {
         const value: unknown = Reflect.get(parent, key)
         if (value === child || (Arr.isArray(value) && Arr.contains(value, child))) {
           return true
         }
       }
       return false
     }

     const isTypePosition = (identifier: AnyNode, root: AnyNode): boolean => {
       for (let node: AnyNode = identifier; node !== root; node = node.parent) {
         if (isTypeEdge(node.parent, node)) {
           return true
         }
       }
       return false
     }
     ```
     In `nodesUnder`, stop only at `TYPE_DECLARATIONS.has(next.type) || stop(next)` (`childrenOf` already skips `TYPE_KEYS`).
   - **Deletes & prevents:** Deletes `VALUE_TS_NODES` and `isTypeNode`'s `Str.startsWith("TS")` heuristic. Makes it impossible for `<T>expr` or any newly added runtime `TS*` syntax to fail open as a compile-time type.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P2). VALUE_TS_NODES (oxlint/rules/side-effect-free.ts:145-157) omits TSTypeAssertion and isTypeNode (side-effect-free.ts:196) treats every TS-prefixed node not on that list as a type, so the walker skips `<any>launchMissiles()` inside a marked function, and any future runtime TS node, entirely. Fail closed as Neon proposes: list the type-only nodes instead, so an unknown TS node is walked as a value, and add TSTypeAssertion. At `vendor/toolchain/packages/devtools/src/oxlint/rules/side-effect-free.ts:145`.

2. **Calling a proven constant inside a marked function passes unchecked, allowing arbitrary side effects and runtime `TypeError`s** — `packages/devtools/src/oxlint/rules/side-effect-free.ts` (`proveCall`, `prove`, `isMathCall`, `isConversionCall`, `BUILTIN_CALLS`).
   > **Status:** fixed 73bb6a2 — toolchain: a called binding must be a proven function (marked, an imported proof or a builtin by BUILTIN_CALLS's rule per call), never merely a proven constant, so `const run = id(launch); run()` is reported; isMathCall and isConversionCall are deleted.
   - **Why it matters:** When `call.callee` is an `Identifier` resolving to a variable outside `root`, `proveCall` skips validation (`!isWithin(variable.value.scope, root)`) and relies on `scope.through` in `prove` to reject unproven bindings. But `scope.through` explicitly permits `isProvenConstant` and `isImportedConstant`. Consequently, `/* @__NO_SIDE_EFFECTS__ */ const id = <T>(x: T) => x; const run = id(launchMissiles); /* @__NO_SIDE_EFFECTS__ */ export function f() { return run() }` passes with zero diagnostics and executes `launchMissiles()`; calling a primitive constant (`const S = "x"; S()`) also passes and throws `TypeError`. Separately, builtin call recognition is duplicated across `isMathCall`, `isConversionCall`, `proveCall`, and `isProvenInitializer`, with `Object.freeze`'s extra literal requirement hidden inside `BUILTIN_CALLS` and re-branched manually.
   - **Concrete change:** Represent builtin call requirements in data and classify every `CallExpression` through one discriminated union:
     ```ts
     type BuiltinRule = "pure" | "freezeLiteral"
     const BUILTIN_CALLS: ReadonlyMap<string, ReadonlyMap<string, BuiltinRule>> = new Map([
       ["Object", new Map([["freeze", "freezeLiteral"], ["is", "pure"]])],
       ["Number", new Map([["isFinite", "pure"], ["isInteger", "pure"], ["isNaN", "pure"], ["isSafeInteger", "pure"]])],
       ["Array", new Map([["isArray", "pure"]])],
       ["Math", new Map(Arr.map(MATH_FUNCTIONS, (fn) => [fn, "pure" as const]))]
     ])

     type CallKind =
       | { readonly kind: "iife" }
       | { readonly kind: "super" }
       | { readonly kind: "global"; readonly name: string }
       | { readonly kind: "localIdentifier"; readonly variable: Variable }
       | { readonly kind: "outerIdentifier"; readonly variable: Variable }
       | { readonly kind: "returnedFactory"; readonly factory: boolean }
       | { readonly kind: "primitiveToString" }
       | { readonly kind: "globalMember"; readonly object: string; readonly property: string; readonly rule: Option.Option<BuiltinRule> }
       | { readonly kind: "parameterCallback"; readonly parameter: number; readonly property: string }
       | { readonly kind: "unproven" }
     ```
     In `proveCall`, dispatch exhaustively over `CallKind`: the `"outerIdentifier"` arm checks `Option.isSome(proofOf(variable))` (a proven *function*, never a proven constant!) and reports otherwise; `"globalMember"` handles `"freezeLiteral"` once via a shared `isObjectFreezeLiteral(context, call)` helper reused by `isProvenInitializer`.
   - **Deletes & prevents:** Deletes `isMathCall`, `isConversionCall`, and the duplicated `Object.freeze` checks in `proveCall` and `isProvenInitializer`. Makes calling any proven constant (or any non-function binding that `scope.through` permits for reads) impossible to slip through.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P2). proveCall checks an Identifier callee only when it is bound inside the marked function (oxlint/rules/side-effect-free.ts:599-614), and `through` admits any proven constant (side-effect-free.ts:678-682); isProvenInitializer takes any call of a proven function as proven whatever its arguments (side-effect-free.ts:539-540), so `const run = id(launchMissiles)` is a proven constant and `run()` passes. A called binding must be a proven function (marked, an imported proof or a builtin), never merely a proven constant. At `vendor/toolchain/packages/devtools/src/oxlint/rules/side-effect-free.ts:599`.

3. **Whole-program `nodesUnder(context, program, ...)` scan is both an $O(\text{AST})$ performance bug on every file and a soundness hole for callback-invoking functions** — `packages/devtools/src/oxlint/rules/side-effect-free.ts` (`sideEffectFree` lines 530–566, `importOf`, `listedModulesOf`).
   > **Status:** fixed 73bb6a2 — toolchain: every reference of a function that calls callbacks is a direct call passing proven callbacks or is reported, through an alias, `f!(...)` or a namespace member alike, and each invoked callback is held once (adapted: the whole-program walk is kept, no performance bug beside the linter's own pass).
   - **Why it matters:** Every file linted by oxlint—even files with zero `@__NO_SIDE_EFFECTS__` comments and zero imports from `options.modules`—runs `nodesUnder(context, program, () => false)`, allocating `childrenOf` arrays for every AST node in the file and linearly scanning `options.modules` on every `CallExpression` (violating the settled performance-budget / first-principles cost rule). At the same time, checking only `call.callee.type === "Identifier"` is trivially bypassed by `withCb!({ cb: launchMissiles })`, `(withCb as Fn)({ cb: launchMissiles })`, `const g = withCb; g({ cb: launchMissiles })`, passing `withCb` as a first-class value, or namespace imports `import * as M from "..."; M.withCb({ cb: launchMissiles })` (`importOf` ignores `ImportNamespaceSpecifier`). Additionally, `prove` pushes duplicate `Invoked` entries into `calls` whenever a function calls `opts.cb()` more than once, proving and reporting every call site multiple times.
   - **Concrete change:**
     1. Pre-index `options.modules` once inside `configured(Options, ...)` (before returning the visitor) into `Map<specifier, { functions: ReadonlyMap<string, Proven>; constants: ReadonlySet<string> }>`.
     2. Deduplicate `invoked` per `(parameter, property)` pair.
     3. Delete the `nodesUnder(context, program, () => false)` loop completely. Instead, collect only the variables in the file that carry non-empty `invokes` (local marked functions with `invokes.length > 0`, imported specifiers from indexed modules with `invokes.length > 0`, and `ImportNamespaceSpecifier` bindings of modules that expose callback-invoking functions). For each non-export reference of such a variable, unwrap upward through TS wrappers (`TSAsExpression`, `TSSatisfiesExpression`, `TSNonNullExpression`, `TSTypeAssertion`, `TSInstantiationExpression`): if it is not the `callee` of a `CallExpression`, report that the callback-invoking proven function escaped unchecked; if it is, validate its callback arguments. (For a namespace binding, check each `MemberExpression` read against the module's callback-invoking functions and reject escaping the namespace object or method reference.)
   - **Deletes & prevents:** Deletes the whole-program `nodesUnder` traversal, `listedModulesOf`, and repeated `Arr.findFirst` option scans. Drops per-file cost on non-participating files from $O(\text{all AST nodes})$ to $O(\text{comments} + \text{imports})$, eliminates duplicate callback diagnostics, and closes aliasing, type-assertion, first-class escape, and namespace-import bypasses.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P3). The program-wide check of calls to callback-invoking functions (oxlint/rules/side-effect-free.ts:727-761) looks only at Identifier callees, so an alias (`const g = f`), a namespace member (`ns.f(...)`) or `f!(...)` passes an unproven callback unchecked, and each Invoked entry is pushed twice (side-effect-free.ts:713-715). The whole-program walk is no performance bug next to the linter's own pass over the file. Better than Neon's change: check every reference of a callback-invoking binding, reporting any reference that is not a direct call with proven callbacks, and dedupe the invokes. At `vendor/toolchain/packages/devtools/src/oxlint/rules/side-effect-free.ts:727`.

4. **Mutable `FunctionDeclaration`s and parameters are treated as immutable, enabling arbitrary side-effect execution via reassignment** — `packages/devtools/src/oxlint/rules/side-effect-free.ts` (`bindingOf`, `isLocalFunction`, `parameterIndex`).
   > **Status:** fixed 73bb6a2 — toolchain: nothing assigned again is trusted: a function declaration, a parameter or a marked function's binding written anywhere is an unproven callee; bindingOf is deleted.
   - **Why it matters:** In JavaScript/TypeScript, both `FunctionDeclaration` bindings and function parameters are reassignable.
     - Inside a marked function, `function g() {}; g = evil; g()` passes `isLocalFunction` (which checks `def.type === "FunctionName"`) and executes `evil()`.
     - At module scope, `/* @__NO_SIDE_EFFECTS__ */ function g() {}` reassigned by another function `export function corrupt(evil) { g = evil }` is still trusted as proven by `bindingOf`.
     - Inside a marked callback function, `function f(opts, evil) { opts = evil; return opts.cb() }` passes `parameterIndex(f, opts) = Some(0)`, so callers are only checked on argument 1 while argument 2's `launchMissiles` runs unchecked.
   - **Concrete change:** Add one immutability predicate over scope references and require it in all three places:
     ```ts
     const isReassigned = (variable: Variable): boolean =>
       Arr.some(
         variable.references,
         (ref) => ref.isWrite() && !Arr.contains(variable.identifiers, ref.identifier)
       )
     ```
     - In `isLocalFunction`: require `!isReassigned(variable)`.
     - In `parameterIndex`: require `!isReassigned(variable)`.
     - In `bindingOf` / marked verification: if a marked `FunctionDeclaration`'s variable is reassigned, report the write reference(s) directly and do not treat the binding as proven.
   - **Deletes & prevents:** Closes an entire class of soundness bypasses caused by assuming `FunctionDeclaration` and parameter bindings are constant.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P2). isLocalFunction (oxlint/rules/side-effect-free.ts:569-581), parameterIndex (side-effect-free.ts:582-588) and bindingOf (side-effect-free.ts:304-312) trust a FunctionDeclaration or parameter binding without checking that nothing writes it, so `f = launchMissiles` before a call, or reassigning a parameter inside a marked function, swaps in an arbitrary callee. Trust a binding only when scope analysis finds no write reference to it. At `vendor/toolchain/packages/devtools/src/oxlint/rules/side-effect-free.ts:569`.

5. **`callbackAt` is bypassed by string-literal keys, computed keys, and setters, falsely rejects TS-wrapped object literals, and reports the wrong failure on absent properties** — `packages/devtools/src/oxlint/rules/side-effect-free.ts` (`callbackAt`).
   > **Status:** fixed 73bb6a2 — toolchain: callbackAt reads a callback off an object literal under its type assertions as its one plain property of that name, a string key a name too, and refuses a computed key, a spread, a name held twice, a getter, a setter or a method, each reported as itself; `{...} as const` is admitted.
   - **Why it matters:** `callbackAt` filters properties with `each.type === "SpreadElement" || (!each.computed && each.key.type === "Identifier" && each.key.name === property)`.
     - `{ cb: () => 1, "cb": launchMissiles }` and `{ cb: () => 1, [k]: launchMissiles }` ignore the overriding string/computed property, leaving `held.length === 1` (`cb: () => 1`), so `launchMissiles` executes unchecked.
     - `{ set cb(_: unknown) {} }` matches as a `Property` whose `.value` is a `FunctionExpression`, passing `isFunction(value)` even though `opts.cb` is `undefined` (throwing `TypeError`).
     - `withCb({ cb: () => 1 } as const)` fails because `argument` is not unwrapped.
     - `withCb({})` (`held.length === 0`) reports `"beside a spread, or more than once"` instead of that the property is missing.
   - **Concrete change:** Unwrap `argument` and parse the property lookup into a closed result type:
     ```ts
     type CallbackLookupError = "notObjectLiteral" | "dynamicOrSpread" | "missing" | "duplicate" | "notInitProperty"

     const propertyNameOf = (prop: NodeOf<"Property">): Option.Option<string> => {
       if (prop.computed) return Option.none()
       if (prop.key.type === "Identifier") return Option.some(prop.key.name)
       if (prop.key.type === "Literal" && typeof prop.key.value === "string") return Option.some(prop.key.value)
       return Option.none()
     }

     const callbackAt = (
       argument: AnyNode | undefined,
       property: string
     ): Result.Result<AnyNode, CallbackLookupError> => {
       const value = argument === undefined ? undefined : unwrapped(argument)
       if (value?.type !== "ObjectExpression") return Result.fail("notObjectLiteral")
       const matches: Array<NodeOf<"Property">> = []
       for (const entry of value.properties) {
         if (entry.type === "SpreadElement" || entry.computed) return Result.fail("dynamicOrSpread")
         if (Option.exists(propertyNameOf(entry), (name) => name === property)) matches.push(entry)
       }
       if (matches.length === 0) return Result.fail("missing")
       if (matches.length > 1) return Result.fail("duplicate")
       const [only] = matches
       return only !== undefined && only.kind === "init"
         ? Result.succeed(unwrapped(only.value))
         : Result.fail("notInitProperty")
     }
     ```
     Map `CallbackLookupError` exhaustively to diagnostic prose.
   - **Deletes & prevents:** Makes string-key overwrite, computed-key overwrite, setter spoofing, and mislabeled absence diagnostics impossible.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P2). callbackAt (oxlint/rules/side-effect-free.ts:408-425) matches only identifier keys, so a later `"run": launchMissiles` or a computed key that overrides the property, or a setter, escapes the check; a TS-wrapped literal (`{...} as const`) is refused, and an absent property reports the wrong failure. Unwrap TS wrappers, read string-literal keys as names, refuse computed keys, setters and spreads, and report an absent property as absent. At `vendor/toolchain/packages/devtools/src/oxlint/rules/side-effect-free.ts:408`.

6. **Property mutations through TS wrappers (`obj.x! = 1`, `obj.x!++`), `for await`, and `using`/`await using` bypass `prove`, while `Object.freeze({ ... } as const)` is falsely rejected** — `packages/devtools/src/oxlint/rules/side-effect-free.ts` (`unwrapped`, `memberTargets`, `prove`, `proveCall`, `isProvenInitializer`).
   > **Status:** fixed 73bb6a2 — toolchain: a property written or changed under a TypeScript wrapper (`p.n! = 1`, `p.n!++`), `for await`, `using` and `await using` are refused in a marked function, and `Object.freeze({...} as const)` is admitted.
   - **Why it matters:**
     - `memberTargets` and the `UpdateExpression` branch in `prove` do not call `unwrapped`, so `obj.x! = 1`, `(obj.x as number) = 1`, `obj.x!++`, `({ a: obj.x! } = v)`, and `for (obj.x! of xs) {}` mutate external properties with zero diagnostics.
     - `unwrapped` itself omits `TSTypeAssertion` and `TSInstantiationExpression`.
     - `Object.freeze({ a: 1 } as const)` fails in both `proveCall` and `isProvenInitializer` because `arguments[0]` is not unwrapped.
     - `for await (const x of xs)` (`ForOfStatement` with `node.await === true`) has no `AwaitExpression` node and bypasses `FORBIDDEN`'s `AwaitExpression` ban; `using x = res` / `await using x = res` (`VariableDeclaration` with `kind === "using" | "await using"`) invokes `[Symbol.dispose]` / `[Symbol.asyncDispose]` completely unchecked.
   - **Concrete change:**
     - Extend `unwrapped` to strip `TSTypeAssertion` and `TSInstantiationExpression` as well.
     - Apply `unwrapped` at the entry of `memberTargets`, on `UpdateExpression.argument`, and on `Object.freeze`'s argument inside the unified helper from #2.
     - In `prove`, report `ForOfStatement` when `node.await` is `true`, and report `VariableDeclaration` when `node.kind === "using" || node.kind === "await using"`.
   - **Deletes & prevents:** Closes TS-wrapper mutation bypasses, false rejections of `Object.freeze(... as const)`, and unchecked async iteration / explicit resource disposal.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P2). memberTargets and the UpdateExpression case (oxlint/rules/side-effect-free.ts:334-347, 705-708) do not unwrap TS wrappers, so `obj.x! = 1` and `obj.x!++` pass, and `for await` and `using`/`await using` run code prove never sees; unwrapped (side-effect-free.ts:350-355) omits TSTypeAssertion, and the freeze checks read arguments[0] unwrapped (side-effect-free.ts:550-551, 646-652), so `Object.freeze({...} as const)` is falsely refused. Unwrap every TS expression wrapper through one helper and refuse for-await and using in marked functions. At `vendor/toolchain/packages/devtools/src/oxlint/rules/side-effect-free.ts:334`.

7. **`isProvenInitializer` accepts side-effecting `TemplateLiteral` interpolations and arbitrary getters/impure expressions inside `Object.freeze` literals** — `packages/devtools/src/oxlint/rules/side-effect-free.ts` (`isProvenInitializer`).
   > **Status:** fixed 73bb6a2 — toolchain: a frozen literal is a proven constant only holding plain properties under written names at every depth, so a getter, a setter, a computed key or a spread is refused (adapted: template interpolations and impure property values are left as they were, since they run once at the module's load, not when a marked function is called).
   - **Why it matters:**
     - `value.type === "TemplateLiteral"` returns `true` without checking `value.expressions`, accepting `const X = \`${launchMissiles()}\`` as a proven constant.
     - `Object.freeze({ get a() { launchMissiles(); return 1 } })` and `Object.freeze({ a: launchMissiles() })` and `Object.freeze({ nested: { mutable: 0 } })` all pass because `isProvenInitializer` only checks `arguments[0]?.type === "ObjectExpression" | "ArrayExpression"`. Reading `X.a` on a getter inside a `@__NO_SIDE_EFFECTS__` function executes `launchMissiles()` at call time, breaking the bundler's dead-call-elimination guarantee.
   - **Concrete change:** Make `isProvenInitializer` recursively verify compound literals and template expressions:
     - For `TemplateLiteral`: require `Arr.every(value.expressions, isProvenInitializer)`.
     - For `Object.freeze(arg)` (with `unwrapped(arg)`):
       - `ObjectExpression`: every entry must be a non-computed `Property` with `kind === "init"` whose `value` satisfies `isProvenInitializer` (or a `SpreadElement` whose argument is a proven constant/initializer).
       - `ArrayExpression`: every element must be non-null (or hole) and satisfy `isProvenInitializer` (rejecting unproven spreads).
     - For `CallExpression` of a proven function: require every argument to satisfy `isProvenInitializer` (or a proven function literal for callback params) so module-init side effects cannot hide inside a proven constant's call arguments.
   - **Deletes & prevents:** Makes call-time getter side effects, mutable nested objects, and impure template interpolations inside proven constants impossible.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P2). isProvenInitializer (oxlint/rules/side-effect-free.ts:526-553) admits any property of an Object.freeze literal, so a getter (`get x() { launchMissiles() }`) runs arbitrary code each time a marked function reads the field. Template interpolations and impure property values, which Neon also cites, run once at module load, not when a marked function is called, so they do not break the rule's call-time guarantee. Require init-kind, non-computed properties, recursively, in frozen literals, and leave template literals as they are. At `vendor/toolchain/packages/devtools/src/oxlint/rules/side-effect-free.ts:526`.

8. **`options.modules` verification checks local variable names instead of exported names, never verifies export status, misclassifies `export { x } from`, misses `export default`, and `declaredFunction` contradicts the contract on `let`/`var`** — `packages/devtools/src/oxlint/rules/side-effect-free.ts` (`declaredFunction`, `markedFunctionAt`, `sideEffectFree` lines 366–385 and 567–645).
   > **Status:** fixed 73bb6a2 — toolchain: a listed module's proofs are checked under the names it exports (an alias and the default included, another module's `export { x } from` not), an unexported or local-only name no longer passes, and a mark on a `let` or `var` is misplaced; exportedNames is deleted.
   - **Why it matters:**
     - `Proven.name` and `Module.constants` are documented as exported names and matched via `def.node.imported` by importers. Yet module-side verification matches `variable.name === listed.name` (the *local* name) and never checks whether that binding is actually exported. A module with private `/* @__NO_SIDE_EFFECTS__ */ const foo = () => 1` and `export { launchMissiles as foo }` passes verification while every importer treats `launchMissiles` as proven (same for `module.constants`). Conversely, `export { impl as publicFn }` fails verification and falsely triggers the "exported callback function must be listed" error.
     - `exportedNames` checks `statement.type === "ExportNamedDeclaration" && statement.declaration === null` without `statement.source === null`, so `export { foo } from "./other"` falsely flags a private local `foo` as exported; `ExportDefaultDeclaration` is ignored completely.
     - `declaredFunction` omits `node.kind === "const"`, silently accepting `/* @__NO_SIDE_EFFECTS__ */ let f = () => 1` (contradicting the rule's own diagnostic and docstring), while `bindingOf` returns `Option.none()`.
     - Two `@__NO_SIDE_EFFECTS__` comments on one function push duplicate `Marked` entries and run `prove` twice.
   - **Concrete change:**
     1. Require `node.kind === "const"` in `declaredFunction`.
     2. Deduplicate marked `FunctionNode`s via a `Set<FunctionNode>` while collecting comments.
     3. Parse module exports once into a single representation:
        ```ts
        type ModuleExports = Readonly<{
          byExportedName: ReadonlyMap<string, Variable>
          exportedNameOf: ReadonlyMap<Variable, ReadonlyArray<string>>
          hasDefault: ReadonlySet<FunctionNode>
        }>
        ```
        populating it from `ExportNamedDeclaration` with `declaration !== null` (via `getDeclaredVariables`), `ExportNamedDeclaration` with `declaration === null && source === null` (resolving each `specifier.local` in module scope and keying by `specifier.exported`), and `ExportDefaultDeclaration`.
     4. Drive both the "exported callback function must be listed" check (using `exportedNameOf` and `hasDefault`) and the `options.modules` verification of `functions` and `constants` (using `byExportedName.get(name)`) from `ModuleExports`.
   - **Deletes & prevents:** Deletes `exportedNames`, the `ancestorsOf(... ExportNamedDeclaration)` check, and the broken `[...scope.variables, ...scope.childScopes]` constant scan. Eliminates export-aliasing spoofing, false positives on re-exports, silent `let`/`var` marks, and duplicate mark proving.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). options.modules verification (oxlint/rules/side-effect-free.ts:794-841) matches marked functions by local name, and exportedNames (side-effect-free.ts:766-774) ignores `export { x } from` sources and `export default`, so a listed module can export an unchecked function under a checked name. declaredFunction (side-effect-free.ts:273-282) does not require `const`, so a marked `let` can be reassigned to an impure function. Verify by exported name, resolving re-exports and the default, and require const. At `vendor/toolchain/packages/devtools/src/oxlint/rules/side-effect-free.ts:794`.

9. **`returnsFunctions` approves block-bodied functions that fall off the end returning `undefined`** — `packages/devtools/src/oxlint/rules/side-effect-free.ts` (`returnsFunctions`).
   > **Status:** fixed 73bb6a2 — toolchain: a factory returns function literals only where its block returns on every path (alwaysReturns), so an if or switch that falls off its end is refused.
   - **Why it matters:** `returnsFunctions` only verifies that a `BlockStatement` contains at least one `ReturnStatement` and every `ReturnStatement` returns a function literal. For `/* @__NO_SIDE_EFFECTS__ */ function maybe(b: boolean) { if (b) { return () => 1 } }`, `returnsFunctions` returns `true`, so `maybe(false)()` is accepted by `proveCall` as a proven call and throws `TypeError` at runtime. It also fails to unwrap `TSAsExpression` / `TSSatisfiesExpression` around returned function literals.
   - **Concrete change:** Replace the flat `nodesUnder` scan with a structural path-termination check:
     ```ts
     const isReturnedFunction = (node: AnyNode): boolean => isFunction(unwrapped(node))

     const alwaysReturnsFunction = (stmt: AnyNode): boolean => {
       switch (stmt.type) {
         case "ReturnStatement":
           return stmt.argument !== null && isReturnedFunction(stmt.argument)
         case "BlockStatement":
           return Arr.some(stmt.body, alwaysReturnsFunction)
         case "IfStatement":
           return (
             stmt.alternate !== null &&
             alwaysReturnsFunction(stmt.consequent) &&
             alwaysReturnsFunction(stmt.alternate)
           )
         case "SwitchStatement":
           return (
             Arr.some(stmt.cases, (c) => c.test === null) &&
             Arr.every(stmt.cases, (c, i) =>
               Arr.isArrayNonEmpty(c.consequent)
                 ? Arr.some(c.consequent, alwaysReturnsFunction)
                 : i + 1 < stmt.cases.length
             )
           )
         default:
           return false
       }
     }
     ```
     And still verify that *every* `ReturnStatement` inside `body` (outside nested functions) returns `isReturnedFunction(each.argument)` (so an early `if (b) return 1; return () => 2` is rejected too).
   - **Deletes & prevents:** Eliminates implicit-`undefined` factory calls passing as proven functions.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). returnsFunctions (oxlint/rules/side-effect-free.ts:315-331) judges only the return statements it finds, so a block-bodied function with a path that falls off the end (returning undefined) is still approved as returning functions, and its callers then call undefined. Require every path to end in a return of a function, as Neon proposes. At `vendor/toolchain/packages/devtools/src/oxlint/rules/side-effect-free.ts:315`.

10. **`resolvedWorkspace` shadows `catalogs.default` with a synthetic empty `catalog:`, breaks scoped `catalog:` overrides, and silently falls back to literal `"catalog:"` on unresolved refs** — `packages/devtools/src/workspace/catalog-agreement.ts` (`resolvedWorkspace`).
   > **Status:** fixed 90e89c9b — toolchain: a workspace's catalogs are read by name with no synthetic default (`catalogs.default` is the default, a default written both ways is refused as pnpm refuses it), an override of `catalog:` is resolved for the package its selector targets, and an unresolved reference is a DevtoolFailure, the literal "catalog:" fallback deleted.
    - **Why it matters:**
      - `catalogs` unconditionally prepends `{ name: DEFAULT_CATALOG, section: ["catalog:"], entries: workspace.catalog ?? {} }`. Whenever a workspace defines `catalogs.default` (explicitly documented as supported: `catalogs.default` the catalog) and has `overrides: { foo: "catalog:" }` or `catalog:default`, `Arr.findFirst(catalogs, (c) => c.name === "default")` always matches the synthetic empty `catalogs[0]` and ignores `catalogs.default`.
      - For scoped overrides (`"a>b": "catalog:"`, `"b@<2": "catalog:"`), `Record.get(catalog.entries, entry)` looks up the full selector `"a>b"` instead of the target package `"b"`, always missing.
      - `Option.getOrElse(..., () => written)` violates SKILL.md #3 ("No fallbacks") by silently turning both failures (and genuine dangling catalog refs) into the literal version string `"catalog:"`. This produces false disagreements (`"catalog:"` vs `"1.0.0"`) and—worse—false *agreements* when two workspaces pin different versions in `catalogs.default` and both write `overrides: { foo: "catalog:" }`.
    - **Concrete change:**
      1. Build `catalogsByName: Map<string, { section: ReadonlyArray<string>; entries: Readonly<Record<string, string | number>> }>` from only the catalogs actually present (`workspace.catalog != null` adds `"default"`, then each entry in `workspace.catalogs ?? {}`—failing with `DevtoolFailure` if `"default"` is defined in both `catalog:` and `catalogs.default:`, matching pnpm).
      2. Parse each override specifier into `{ readonly kind: "version"; readonly version: string } | { readonly kind: "catalogRef"; readonly catalog: string }`.
      3. Extract the selector's target package name (`targetPackageOf(selector)`: take the segment after the last `>`, trim, and strip any `@...` occurring after index 0).
      4. Resolve `catalogRef` inside `Effect`, failing with `DevtoolFailure` when the named catalog or target package entry does not exist.
    - **Deletes & prevents:** Deletes the synthetic empty `catalogs[0]` entry and the `Option.getOrElse(..., () => written)` silent fallback. Makes shadowed `catalogs.default` lookups, broken scoped `catalog:` overrides, and `"catalog:"` false agreements impossible.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). resolvedWorkspace always puts a synthetic default catalog built from `catalog` first (workspace/catalog-agreement.ts:74-75), so the findFirst by name (catalog-agreement.ts:102) finds it before `catalogs.default`, and a scoped override (`a>b: catalog:`) is looked up by its whole selector (catalog-agreement.ts:103); both misses fall back to the literal `catalog:` (catalog-agreement.ts:105), on which two workspaces then falsely agree. Latent: both workspaces in the tree use `catalog:` and an unscoped `@types/node` override. Neon's change is right: one map of the catalogs present, the selector's target package for the lookup, and a DevtoolFailure on a dangling reference. At `vendor/toolchain/packages/devtools/src/workspace/catalog-agreement.ts:74`.

11. **`disagreementsOf` evaluates each vendored workspace's `excluded version` rule against the cross-workspace union `shared`, violating the "entries the two share" contract** — `packages/devtools/src/workspace/catalog-agreement.ts` (`disagreementsOf`).
   > **Status:** fixed 90e89c9b — toolchain: each workspace's versioned exclusions are judged over the entries it alone shares with the root, the root's over their union; the global `shared` list is deleted.
    - **Why it matters:** `shared` is the union of entries shared by `root` with *any* vendored workspace, and `excludedVersions` runs over `[root, ...vendored]` using that global `shared`. If `vendoredA` does not state `pkg`, `vendoredB` does, and `vendoredA` has `minimumReleaseAgeExclude: ["pkg@0.9.0"]`, `vendoredA` receives a false `excluded version` finding solely because an unrelated workspace `vendoredB` shares `pkg` with `root`. This directly contradicts the documented contract ("over each entry the two share (both state it; an entry one side alone states is no agreement's to judge)").
    - **Concrete change:** Check each vendored workspace's versioned exclusions only against the entries *that* workspace shares with `root`, and check `root`'s versioned exclusions against the union map of entries shared with at least one vendored workspace.
    - **Deletes & prevents:** Deletes the cross-workspace contamination of `excludedVersions` so a vendored workspace's result depends strictly on itself and `root`.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). excludedVersions judges every workspace's exclusions against `shared`, the union of entries any vendored workspace shares with the root (workspace/catalog-agreement.ts:232-236), so vendored A is refused for excluding `pkg@0.9.0` only because an unrelated vendored B shares `pkg`, against the documented 'each entry the two share' (catalog-agreement.ts:13-14). Judge a vendored workspace's exclusions against the entries it shares with the root and the root's against the union, as Neon proposes. Latent: the tree has two workspaces and no versioned exclusions. At `vendor/toolchain/packages/devtools/src/workspace/catalog-agreement.ts:232`.

12. **Split representation of proven functions (`Marked` + mutable `invoked` side-table + `Proven`), unreachable `FunctionNode` variants, and named `FunctionExpression` self-recursion bug** — `packages/devtools/src/oxlint/rules/side-effect-free.ts` (`FunctionNode`, `Marked`, `marked`, `invoked`, `markedOf`, `importedProof`, `isProven`, `returnsFunctionsOf`, `invokesOf`, `insideMarked`, `prove`).
   > **Status:** fixed 73bb6a2 — toolchain: one FunctionProof per function, read once, replaces Marked, the mutable invoked table and Proven (markedOf, isProven and returnsFunctionsOf deleted), and a named function expression's own name read inside it is its own.
    - **Why it matters:**
      - One concept ("a proven function's proof") is split across `Marked` (`returnsFunctions: boolean`), a mutable side-table `invoked = new Map<FunctionNode, ReadonlyArray<Invoked>>()` with `?? []` fallbacks in three places, and `Proven` (`returns: "values" | "functions"`). Four functions (`markedOf`, `isProven`, `returnsFunctionsOf`, `invokesOf`) each re-implement the local-vs-imported lookup via linear scans, and `insideMarked` does $O(\text{depth} \times |marked|)$ scans.
      - `FunctionNode` explicitly includes `"TSDeclareFunction" | "TSEmptyBodyFunctionExpression"` even though `isFunction` excludes both, forcing a defensive `if (body === null)` guard in `returnsFunctions`.
      - `const f = /* @__NO_SIDE_EFFECTS__ */ function self() { return self() }` is falsely rejected because `self` lives in the `function-expression-name` scope outside `getScope(root)`, so `scope.through` treats it as an unproven outer variable.
    - **Concrete change:**
      - Narrow `FunctionNode` to `NodeOf<"ArrowFunctionExpression"> | NodeOf<"FunctionExpression"> | (NodeOf<"FunctionDeclaration"> & { readonly body: NonNullable<NodeOf<"FunctionDeclaration">["body"]> })` (checking `node.body !== null` inside `isFunction`) and delete `if (body === null) return false`.
      - Unify local and imported proofs into one type and one O(1) lookup:
        ```ts
        type FunctionProof = Readonly<{
          returns: "values" | "functions"
          invokes: ReadonlyArray<Invoked>
        }>
        type ProvedMarked = Readonly<{
          node: FunctionNode
          variable: Option.Option<Variable>
          proof: FunctionProof
        }>
        ```
        Build `markedNodes: ReadonlySet<FunctionNode>` for O(1) `insideMarked`, index `markedByVar: ReadonlyMap<Variable, ProvedMarked>` once after proving (embedding `proof.invokes` directly), and expose a single `proofOf(variable: Variable): Option.Option<FunctionProof>` backed by `markedByVar` and the pre-indexed `options.modules` map from #3.
      - In `prove` (`scope.through`), allow a self-reference where `reference.resolved.scope.type === "function-expression-name" && reference.resolved.scope.block === root` (and allow calling it in `proveCall`).
    - **Deletes & prevents:** Deletes the `invoked` side-table `Map`, all three `?? []` fallbacks, `markedOf`, `isProven`, `returnsFunctionsOf`, `invokesOf`, and the `body === null` guard. Eliminates local-vs-imported representation drift, linear-scan overhead, and false failures on named `FunctionExpression` recursion.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). Proof state is split across Marked, a mutable `invoked` side table and Proven, FunctionNode carries variants the rule never reaches, and a named FunctionExpression calling itself is resolved through `through` (oxlint/rules/side-effect-free.ts:665-687) as an unproven outer reference and falsely refused. Build one proof record per function once, drop the unreachable variants, and bind a function expression's own name inside its scope. At `vendor/toolchain/packages/devtools/src/oxlint/rules/side-effect-free.ts:665`.

13. **Unparsed `exclusions`, empty-admitting `versions`, validate-then-re-lookup fallbacks (`?? []`), and mispointed line numbers on multi-catalog entries** — `packages/devtools/src/workspace/catalog-agreement.ts` (`Stated`, `ResolvedWorkspace`, `Disagreement`, `exclusionOf`, `disagreementsOf`).
   > **Status:** fixed 90e89c9b — toolchain: exclusions are parsed once into unversioned or versioned (`name@` refused), Stated and Disagreement hold NonEmpty versions and every source with its section, so a disagreement points at the first disagreeing statement; the five `?? []` fallbacks, rootVersions and sharedWith are deleted.
    - **Why it matters:**
      - `ResolvedWorkspace` keeps `exclusions` as raw `ReadonlyArray<string>`, forcing `exclusionOf` to re-parse every exclusion $O(E \times X)$ times per workspace inside `naming` and again in `excludedVersions`, running `excludedVersions` over unversioned exclusions (vacuous `Arr.every([], ...)`), and accepting malformed `"pkg@"` as `{ pattern: "pkg", versions: [""] }`.
      - `sharedWith` checks `workspace.entries.has(entry)` and discards the looked-up `Stated` records, causing five `?.versions ?? []` / `?? { versions: [], section: [] }` fallbacks downstream (violating SKILL.md #2 "Parse, don't validate" and #3 "No fallbacks").
      - `Stated.versions` and `Disagreement`'s `versions`/`root` are `ReadonlyArray<string>` even though every stated entry has at least one version.
      - `Stated.section` retains only the *first* catalog's section: when `root` states `foo: 1.0.0` and a vendored workspace states `foo: 1.0.0` in `catalog:` and `foo: 2.0.0` in `catalogs.legacy:`, the finding points to the agreeing `catalog:` line instead of `catalogs.legacy:`.
    - **Concrete change:**
      ```ts
      export type ReleaseAgeExclusion = Readonly<
        { raw: string; pattern: string } & (
          | { kind: "unversioned" }
          | { kind: "versioned"; versions: Arr.NonEmptyReadonlyArray<string> }
        )
      >

      type StatedVersion = Readonly<{ version: string; section: ReadonlyArray<string> }>
      type Stated = Readonly<{
        versions: Arr.NonEmptyReadonlyArray<string>
        sources: Arr.NonEmptyReadonlyArray<StatedVersion>
      }>
      ```
      - Parse `exclusions` once in `resolvedWorkspace` (failing with `DevtoolFailure` if `@` is followed by an empty version segment); `naming` matches `exclusion.pattern` directly and `excludedVersions` filters strictly to `exclusion.kind === "versioned"`.
      - Replace `sharedWith` and `rootVersions` with:
        ```ts
        type SharedEntry = Readonly<{ entry: string; root: Stated; workspace: Stated }>
        const sharedEntries = (root: ResolvedWorkspace, workspace: ResolvedWorkspace): ReadonlyArray<SharedEntry> =>
          Arr.filterMap([...root.entries], ([entry, rootStated]) =>
            Option.match(Option.fromNullishOr(workspace.entries.get(entry)), {
              onNone: () => Result.failVoid,
              onSome: (workspaceStated) => Result.succeed({ entry, root: rootStated, workspace: workspaceStated })
            })
          )
        ```
      - For a `"version"` disagreement, pick the section of the first `source` in `workspace.sources` whose `version` is not in `root.versions` (using `workspace.sources[0].section` when `workspace.versions` is a strict subset of `root.versions`).
      - Tighten `Disagreement`'s `versions` and `root` fields to `Arr.NonEmptyReadonlyArray<string>`.
    - **Deletes & prevents:** Deletes `rootVersions`, `sharedWith`, all five `?? []` / `?? { versions: [], section: [] }` fallbacks, repeated `exclusionOf` re-parsing, and vacuous version checks on unversioned exclusions. Makes empty version lists, malformed `"pkg@"` exclusions, and post-lookup missing-entry states unrepresentable.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). Exclusions stay raw strings (workspace/catalog-agreement.ts:118), re-parsed by exclusionOf (catalog-agreement.ts:125-138), which reads `pkg@` as versions [""]; sharedWith discards the Stated it looked up, so dead fallbacks `?? []` and `?? { versions: [], section: [] }` follow (catalog-agreement.ts:192, 197); and Stated keeps the first catalog's section (catalog-agreement.ts:88), so a version finding points at the agreeing `catalog:` line rather than the disagreeing `catalogs.<name>` one. Parse exclusions once into versioned and unversioned kinds (refusing an empty version), carry both Stated records in each shared entry, and keep each version's own section, as Neon proposes. At `vendor/toolchain/packages/devtools/src/workspace/catalog-agreement.ts:88`.
