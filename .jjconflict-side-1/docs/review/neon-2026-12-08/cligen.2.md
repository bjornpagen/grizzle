# Neon review: the CLI generator (call 2 of 4)

Call `cligen.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/cli-generator/src/emit/cli.ts (lines 1816 to 2697; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Unscoped `heads` + global `apiBindings(plan)` in `moduleImports` (`packages/cli-generator/src/emit/cli.ts`: `heads`, `moduleImports`, `apiBindings`, `targetsOf`, `CommandParts`, `Commands`, `commandStatement`, `groupFile`, `rootFile`, `rootParameters`, `Binding`)**
   > **Status:** fixed 21bf3416 — the rejection missed a real clash: a schema and another group's tag folding to one suffixed name (`Client2`) failed the package with name-clash because every cli module was offered every api namespace; modules now import only their commands' namespaces, Binding holds branded names minted once, and freeNames skips names an enclosing arrow binds; rootParameters kept (the author names `args` and `groups`)
   - **Why it matters:** This single representational flaw causes four real bugs plus O(G²) waste:
     1. *Silent runtime shadowing (broken generated code):* `commandStatement` emits `(flags) => ...` and `(${plan.parameter}) => built` where `built` calls `${target.namespace}.${target.identifier}(...)`. Nothing prevents `target.namespace` (or any imported binding read inside the arrow) from colliding with `"flags"` or `plan.parameter`. For an OpenAPI tag named `"flags"` (e.g. feature flags), `cli/flags.ts` emits `import * as flags from "../api/flags.ts"` and `(flags) => pipe(flags.list(...), ...)`, where the parameter shadows the namespace and calls `.list` on the CLI flags object. `rootFile` has an ad-hoc patch `rootParameters = ["args", "groups"]` in `checkDistinct`, which covers neither `commandStatement` nor imported API namespaces.
     2. *Spurious unused imports:* `heads` ignores `Arrow.params` (`case "Arrow": heads(expr.body, into)`), leaking local parameters (`flags`, `plan.parameter`, `args`, `groups`) into `used`. Because `groupFile` and `rootFile` pass every API module in the entire spec (`apiBindings(plan)`) to `moduleImports`, any spec containing a tag `groups`, `args`, or `flags` causes `cli/root.ts` and/or every `cli/<other>.ts` to emit dead `import * as groups from "../api/groups.ts"` / `import * as flags from "../api/flags.ts"`.
     3. *False `name-clash` aborts:* Passing all of `apiBindings(plan)` to every module (while `targetsOf` computes `target.from` and never reads it!) causes any local declaration referenced in a module (e.g. `export const users = ...` in `cli/pets.ts` referenced by `Command.withSubcommands([users])`, `table` or `credentialFiles` in `cli/root.ts`, a child alias `${child.namespace}Cli`, or an author command `login` in `config.commands`) that shares a camelCase name with *any other group's* `namespace` to trip `used.has(name)` + `declared.has(name)` (or binding conflict) and abort CLI generation with `refuse("name-clash", ...)`, even though that module never calls that other API module.
     4. *Silent unbound identifiers, non-exhaustive switches, and redundant re-parsing:* `moduleImports` never checks that every free variable outside `declared` resolves to `chosen` (a typo in `globalSettings` or a missing runtime namespace silently emits broken TS); neither `heads`, `declaredNames`, nor `moduleImports`'s `Statement` loop is an exhaustive `switch`; `Binding` widens already-validated `Identifier` and `Specifier` values back to `string` so `moduleImports` re-parses every binding (including static `packageImports` and `runtimeNamespaces`) via `identifier(...)` and `specifier(...)`; and `emitCli` recomputes `apiBindings(plan)` inside the `Effect.forEach(kept, ...)` loop (O(G²)).
   - **Concrete change:**
     - Brand `Binding` at construction and carry each command's actual API binding on `CommandParts`:
       ```ts
       interface Binding {
           readonly from: Specifier
           readonly kind: "Named" | "Namespace"
           readonly name: Identifier
       }
       // CommandParts adds: readonly api: Binding (built from target.from & target.namespace)
       // Commands adds:     readonly api: readonly Binding[] (deduped by from+name+kind)
       ```
       Pre-build static bindings (`packageImports`, `runtimeNamespaces`, `rootNamespaceImports`, `security`, `servers`) once with `fixedIdentifier`/`fixedSpecifier`. Pass only `built.api` to `groupFile` and `rootFile`.
     - Replace `heads` with a scope-aware free-variable collector that tracks `bound: ReadonlySet<string>` across `Arrow.params` and ends every `Expr._tag` and `Statement._tag` switch in `never`:
       ```ts
       const collectFree = (
           expr: Expr,
           bound: ReadonlySet<string>,
           free: Set<string>
       ): void => {
           switch (expr._tag) {
               case "Identifier": {
                   if (!bound.has(expr.name)) free.add(expr.name)
                   return
               }
               case "Arrow": {
                   const next = new Set(bound)
                   for (const param of expr.params) next.add(param.name)
                   collectFree(expr.body, next, free)
                   return
               }
               // ... all remaining Expr._tag arms ...
               default: {
                   const _exhaustive: never = expr
                   return _exhaustive
               }
           }
       }
       ```
     - Prevent arrow-parameter shadowing structurally: either reserve internal binder names (`flags`, `args`, `groups`, and body-step param) in `names/reserved.ts` as one closed roster, or choose a hygienic local parameter name in `commandStatement` whenever `target.namespace` or any free identifier in `built`/`plan` equals `"flags"` or `plan.parameter` (and verify no `Arrow` param shadows any free variable of an inner sub-expression that expects a module binding).
     - In `moduleImports`, assert every `name` in `free` is in `declared` or `chosen` (failing otherwise instead of emitting an unbound reference).
   - **Deletes & prevents:** Deletes `apiBindings`, `rootParameters`, the dead `target.from` field pattern, the O(G²) `apiBindings` rebuild/filter, and the redundant `identifier`/`specifier` re-parsing loop in `moduleImports`. Makes silent namespace shadowing, spurious dead imports, false `name-clash` aborts across unrelated groups, and silent unbound identifiers impossible.

> **Verdict: REJECTED**. The namespaces are PascalCase folds planned against every CLI module name (packages/cli-generator/src/names/index.ts:1153-1203; namespaceOf uses pascal at 1157), and the local binders flags/args/groups are lowercase. They cannot shadow each other, so there is no spurious import or clash refusal. At `packages/cli-generator/src/emit/cli.ts:2112`.

2. **Flat `NamePlan.groups` with nullable string `parent?: string` (`packages/cli-generator/src/emit/cli.ts`: `emitCli` lines 2441–2493, `PlannedGroup.parent`)**
   > **Status:** fixed fcec8d45 — adapted: keptGroups is one reverse pass over the plan's parents-first groups; the orphan recheck (unknown-parent) and the fixed point are deleted
   - **Why it matters:** Representing a tag hierarchy as a flat array with a string foreign key causes three defects:
     1. *O(G³) + O(G²) performance bug:* The `while (grew)` fixed-point loop runs up to depth `G` iterations, iterating all `G` groups and calling `Arr.some(plan.groups, ...)` inside each step (**O(G³)** worst case), followed by `Arr.filter(groups, child => child.parent === group.tag)` per group (**O(G²)**). First-principles bound is **O(G)**.
     2. *Unchecked parent-cycle bug:* `emitCli` checks `unknown-parent` (`!tags.has(group.parent)`), but never checks for cycles (`A.parent = B`, `B.parent = A`, or `A.parent = A`). Cyclic groups with commands survive the fixed-point loop, emit circular top-level ESM imports where `a.ts` and `b.ts` eagerly dereference each other's `group` const (runtime TDZ `ReferenceError`), and are omitted from `rootFile`'s `topLevel` (`group.parent === undefined`), leaving dead cyclic files.
     3. *Representation-first violation (Rules 1 & 2):* A tree encoded via nullable string IDs makes orphans and cycles expressible and forces downstream consumers to re-validate graph integrity and run fixed-point pruning.
   - **Concrete change:**
     - Make `NamePlan.groups` a forest of root `PlannedGroup` nodes where each `PlannedGroup` carries `readonly children: readonly PlannedGroup[]` (deleting `parent?: string`), constructed once in `names/plan.ts` where invalid/cyclic OpenAPI tag parents are rejected at the single boundary.
     - Replace the orphan check, `while (grew)` loop, and child-filtering passes in `emitCli` with one **O(G)** post-order fold:
       ```ts
       interface GroupBuild {
           readonly kept: Option.Option<{
               readonly group: PlannedGroup
               readonly commands: Commands
               readonly children: readonly PlannedGroup[]
               readonly files: readonly EmittedFile[]
           }>
           readonly refusals: readonly CliRefusal[]
       }
       ```
       Each recursive call builds `group.commands` and recurses on `group.children`; if `commands.emitted.length === 0 && keptChildren.length === 0`, it returns `kept: Option.none()` while still returning all `refusals`. The surviving roots ARE `topLevel` for `rootFile`.
   - **Deletes & prevents:** Deletes `tags`, `orphan`, the `"unknown-parent"` `CliEmitError` reason, the mutable `emitted` Set, the O(G³) `while (grew)` loop, and the O(G²) `Arr.filter` child/root lookups. Reduces emission from O(G³) to O(G) and makes orphan groups and circular group imports unrepresentable.

> **Verdict: ADAPTED** (S-MODEL, small, P4). Cycles and unknown parents are already refused upstream (packages/cli-generator/src/names/index.ts:265-300: parent-cycle, unknown-parent, depth at most 64), and groups come ordered parents before children (packages/cli-generator/src/names/index.ts:80). One reverse pass, or children on PlannedGroup, gives O(G) and deletes the orphan recheck (packages/cli-generator/src/emit/cli.ts:2629-2668). At `packages/cli-generator/src/emit/cli.ts:2629`.

3. **`emitCli` independently re-derives `emitApi`'s contract (`packages/cli-generator/src/emit/cli.ts`: `commandStatement`, `targetsOf`, `apiModules`, `CliEmitInput`)**
   > **Status:** fixed 3e504f03 — adapted: cli/ is emitted first since c75705c6 and api/ reads its refusals, so emitApi has no contract to hand emitCli; the plan names each builder and Meta (ApiNames), cli/ decides which operations are built (buildsParameter) and api/ builds none it refused, and commandStatement's two memberName rechecks are deleted (identifierMember); targetsOf, which maps an alias to its primary's api module, stays with its unknown-primary guard
   >
   > **Status:** fixed in part 3e504f03, b49afbd0, 857f68de — the direction is wrong: cli/ is emitted first since c75705c6 and api/ reads its refusals, so emitApi has no contract to hand emitCli and cli/'s buildsParameter is the one decision; fixed: the plan names each builder and Meta (ApiNames) and commandStatement's two memberName rechecks are deleted (identifierMember, 3e504f03), each parameter's Input key is planned once (PlannedCommand.parameters, b49afbd0), and api/'s parameterParts no longer rechecks buildsParameter (857f68de); targetsOf, which maps an alias to its primary's api module, stays with its unknown-primary guard
   - **Why it matters:** Violates "one implementation per concept" and "parse, don't validate". `emitCli` re-runs `api/`'s emission predicate (`!buildsParameter(parameter)` with comment `"The api/ layer emits no builder for an operation with a parameter it does not build"`), re-constructs `../api/${group.segment}.ts` and `../api/root.ts`, re-filters primaries (`command.alias === undefined`) in `targetsOf`, string-interpolates `${target.identifier}Meta` and re-validates both builder and meta identifiers via `memberName(...)`, and independently calls `inputKeys(command.operation)`. If `emitApi` ever adds a second refusal reason, changes a meta suffix, or alters an input key, `emitCli` compiles cleanly and emits CLI handlers referencing non-existent `api/` exports. It also forces the defensive `if (target === undefined) return yield* refuse("unknown-primary", ...)` guard.
   - **Concrete change:**
     - Return an `emittedOperations: ReadonlyMap<Operation, EmittedOperation>` from `emitApi` and pass it in `CliEmitInput`:
       ```ts
       interface EmittedOperation {
           readonly binding: Binding // { from: Specifier, kind: "Namespace", name: SafeIdentifier }
           readonly builder: MemberName
           readonly meta: MemberName
           readonly inputKeys: readonly { readonly key: PropertyKey; readonly parameter: Parameter }[]
       }
       ```
     - `commandStatement` looks up `emittedOperations.get(command.operation)` once; operations `emitApi` did not emit are already refused in `api`'s refusals and skipped without duplicating `buildsParameter` or guessing module paths and member names.
   - **Deletes & prevents:** Deletes `targetsOf`, `apiModules`, the `!buildsParameter` check, `"unsupported-parameter"` and `"unknown-primary"` in `emitCli`, and both `memberName(...)` re-validations in `commandStatement`. Makes emitting a CLI call to an unemitted or misnamed `api/` builder/meta impossible.

> **Verdict: ACCEPTED** (S-MODEL, large, P4). emitCli rebuilds facts that emitApi already decided: buildsParameter (packages/cli-generator/src/emit/cli.ts:2037-2047), the `${identifier}Meta` name (packages/cli-generator/src/emit/cli.ts:2060) and targetsOf (packages/cli-generator/src/emit/cli.ts:2305). If one emitter changes, the CLI drifts from the API it calls. emitApi should export the contract and emitCli should consume it. At `packages/cli-generator/src/emit/cli.ts:2037`.

4. **Mixed `CliEmitError` channel discriminated at runtime by `isOperationReason`, plus duplicate `CliRefusal` entries for aliased operations (`packages/cli-generator/src/emit/cli.ts`: `commandStatement`, `commandsOf`, `isOperationReason`, `CliEmitError`, `emitCli`)**
   > **Status:** fixed 3e504f03 — adapted with cligen.1 #7: an operation's outcome is memoized at its first command, so a refused operation is refused once, and generate.ts's refusedOperations dedupe is deleted
   - **Why it matters:**
     1. `commandStatement` mixes recoverable per-operation refusals and module/CLI-fatal errors into one flat `CliEmitError` channel. `commandsOf` catches all errors with `Effect.result(...)` and branches on `if (!isOperationReason(reason))` to re-fail fatal errors. Adding a new error reason without updating `isOperationReason` silently aborts the entire CLI on a per-operation refusal or silently drops a command on a fatal compiler error.
     2. Because `commandsOf` runs `commandStatement` per `PlannedCommand` and records `{ operation: command.operation.key, reason, scope: "operation", subject }` (which carries no command or group identity), any multi-tagged operation (primary + aliases) that triggers an operation-scope refusal appends N byte-identical duplicate `CliRefusal` records to `CliEmitOutput.refusals`.
   - **Concrete change:**
     - Separate fatal errors from operation refusals in the return type of `commandStatement`:
       ```ts
       type CommandOutcome =
           | { readonly _tag: "Emitted"; readonly parts: CommandParts }
           | { readonly _tag: "Refused"; readonly reason: OperationRefusalReason; readonly subject: string }
       // commandStatement(...): Effect.Effect<CommandOutcome, FatalCliError>
       ```
     - Dispatch exhaustively on `outcome._tag` in `commandsOf` (no `Effect.result`, no `isOperationReason`, no re-failing).
     - Record operation refusals in a `Map<Operation, CliRefusal>` (or check operation-level refusals once per `Operation` before alias emission) so each refused `Operation` emits at most one `CliRefusal`.
   - **Deletes & prevents:** Deletes `isOperationReason` and the `Effect.result`/re-throw scaffolding in `commandsOf`. Makes misclassifying fatal errors vs operation refusals a compile error and eliminates duplicate `CliRefusal` entries for multi-tagged operations.

> **Verdict: ADAPTED** (S-MODEL, small, P4). Merge this with cligen.1.7. The duplicate refusals are already deduped downstream by refusedOperations (packages/grizzle/src/cli/generate.ts:414). Refuse once per operation in emitCli (packages/cli-generator/src/emit/cli.ts:2266) and delete that downstream dedupe. At `packages/cli-generator/src/emit/cli.ts:2266`.

5. **`PlannedCommand` discards constant and parameter links, causing 3× constant re-derivation, O(P²) re-joining in `parameterInputs`, and non-exhaustive tag sniffing in `describeParameters` (`packages/cli-generator/src/emit/cli.ts`: `parameterInputs`, `describeConstants`, `constantsHelp`, `annotationsOf`, `describeParameters`)**
   > **Status:** fixed 92a99849, fcec8d45 — the plan computes each command's constants once (PlannedCommand.constants, 92a99849) and parameterInputs reads an index of the command's positionals and flags by parameter (fcec8d45)
   >
   > **Status:** fixed 92a99849, fcec8d45, b49afbd0 — the plan computes each command's constants once (PlannedCommand.constants, 92a99849) and holds its parameters in parameter order (PlannedCommand.parameters, b49afbd0), each a constant, a positional or a flag with its Input key, which cli/'s parameterInputs and api/'s parameterParts read with exhaustive switches; fcec8d45's index by parameter, api/'s inputKeys and its constantOf and parameterInput rereads, and the unplanned-parameter refusal are deleted; describeParameters reads a flag's source exhaustively (sourceBinding), and the CONSTANTS help line stays cli/'s (constantsHelp)
   - **Why it matters:**
     1. `names/plan.ts` (via `names/constant.ts`) already classifies constant parameters when constructing `command.positionals` and `command.flags`, then throws that classification away. `emit/cli.ts` re-runs `constantOf` in `parameterInputs` and re-runs `constantsOf` *twice* inside `annotationsOf` (`describeConstants` and `constantsHelp`). Any drift between planner and emitter surfaces only at emit time as `refuse("unplanned-parameter", ...)`.
     2. `parameterInputs` iterates `inputKeys(command.operation)` and linearly scans `command.positionals` or `command.flags` by `(location, wireName)` to recover `identifier` (**O(P²)** per command), forcing the defensive `if (Option.isNone(owner)) return yield* refuse("unplanned-parameter", ...)`.
     3. `describeParameters` filters `command.flags` with `!isWholeBody(flag)` and then uses two non-exhaustive ternaries (`source._tag === "Parameter" ? source.location : "body"` and `source._tag === "PartOption" ? source.part : source.wireName`). Adding a new `FlagSource` arm silently misclassifies its location as `"body"` and reads `.wireName` with no compile error.
     4. `annotationsOf` calls `operationHelp` for help sections, then locally appends `"CONSTANTS"` via `constantsHelp`, splitting help section ownership between `emit/help.ts` and `emit/cli.ts`.
   - **Concrete change:**
     - Carry `readonly constants: readonly PlannedConstant[]` and a unified `readonly parameters: readonly PlannedParameter[]` on `PlannedCommand` from `names/plan.ts`:
       ```ts
       type PlannedParameter =
           | { readonly _tag: "Constant"; readonly parameter: Parameter; readonly constant: PlannedConstant }
           | { readonly _tag: "Positional"; readonly parameter: Parameter; readonly positional: PlannedPositional }
           | { readonly _tag: "Flag"; readonly parameter: Parameter; readonly flag: PlannedFlag }
       ```
       `parameterInputs` maps over `command.parameters` directly in O(P) with an exhaustive switch on `_tag` (skipping `"Constant"`, reading `positional.identifier` / `flag.identifier` directly).
     - Pass `command.constants` into `operationHelp` (moving `"CONSTANTS"` section formatting into `emit/help.ts`) and read `command.constants` directly in `describeConstants`.
     - Rewrite `describeParameters`'s flag mapping with `Arr.filterMap` and an exhaustive `switch (flag.source._tag)` ending in `never` (returning `Option.none()` for `"WholeBody"`).
   - **Deletes & prevents:** Deletes `constantsOf` calls and `constantsHelp` from `emit/cli.ts`, the `constantOf` re-check, the O(P²) `Arr.findFirst` joins, and the `"unplanned-parameter"` refusal path. Makes planner/emitter parameter drift and silent `FlagSource` fallthrough unrepresentable.

> **Verdict: ACCEPTED** (S-MODEL, large, P4). constantsOf runs twice per operation and parameterInputs is joined by linear scans (packages/cli-generator/src/emit/cli.ts:1786). Compute the constants once and index the inputs by parameter. At `packages/cli-generator/src/emit/cli.ts:1786`.

6. **Real `2XX`-vs-`default` bug in `matchesSuccess`, fragile `"code" in key` / `!("next" in event)` property sniffing, and duplicate `distinct` (`packages/cli-generator/src/emit/cli.ts`: `matchesSuccess`, `followsOf`, `distinct`, `choicesOf`)**
   > **Status:** fixed 42ce73d7 — --follow was offered for a default event stream beside a 2XX response; successResponses counts default only while some 2xx status is named by no other key (beside a lone 200, 201 to 299 still reach it, so there it counts), the events are read exhaustively, and distinct is Arr.dedupe
   - **Why it matters:**
     1. *Real OpenAPI semantics bug:* `matchesSuccess` returns `true` for `"default"` unconditionally, ignoring whether the operation also defines a `2XX` range (`range === 2`). In OpenAPI, `2XX` covers every status `200..299`, so `"default"` can never match a 2xx status when `2XX` is present. An operation with `2XX: application/json` and `default: text/event-stream` (containing a `ready` event) falsely emits `--follow`.
     2. *Fragile property-presence sniffing (`"next" in event` and `"code" in key`):* If an event contract object is ever constructed with `{ role: "ready", next: undefined }`, `"next" in event` evaluates to `true` and silently omits `--follow`. Likewise, `"code" in key ? ... : key.range === 2` lacks exhaustiveness checking on `ResponseKey` and duplicates response-matching and SSE stop-point semantics outside `normalize`.
     3. *Duplicate helper:* `distinct` re-implements Effect's `Arr.dedupe`, which is already imported and used on line 2170.
   - **Concrete change:**
     - Make `ResponseKey` a discriminated union `{ _tag: "Default" } | { _tag: "Code"; code: number } | { _tag: "Range"; range: 1 | 2 | 3 | 4 | 5 }`, and evaluate 2xx-matching responses at the operation level (`Default` matches 2xx only when no `Range(2)` response exists) using an exhaustive `switch (key._tag)` ending in `never`.
     - Distinguish ready stop-point events by tag on the SSE event contract union (e.g. `_tag: "ReadyStop"` vs `_tag: "ReadyNext"`, or expose one `hasStopPoint(events)` predicate from `normalize/event-stream.ts`) so `emit/cli.ts` never sniffs `!("next" in event)`.
     - Delete `distinct` and use `Arr.dedupe`.
   - **Deletes & prevents:** Deletes `distinct`, `"code" in key`, and `!("next" in event)`. Fixes the `2XX`-shadows-`default` bug and makes `{ next: undefined }` silently breaking `--follow` impossible.

> **Verdict: ACCEPTED** (S-MODEL, small, P3). matchesSuccess counts a default response as success even when a 2XX range is declared (packages/cli-generator/src/emit/cli.ts:1879-1885), so an operation whose default is an event stream gets a spurious --follow. distinct duplicates Arr.dedupe (packages/cli-generator/src/emit/cli.ts:1868). Count default only when no 2xx code or range exists. At `packages/cli-generator/src/emit/cli.ts:1879`.

7. **Boundary parsing and cross-layer internals leaked into `emit/cli.ts`: `commandsModule`/`authorCommands`, stringly-typed `refusedDefaultsOf`, `reserved-segment` re-check, and `""` sentinels in `operationHelp` (`packages/cli-generator/src/emit/cli.ts`: `commandsModule`, `authorCommands`, `refusedDefaultCode`, `childAt`, `refusedDefaultsOf`, `emitCli`, `annotationsOf`)**
   > **Status:** fixed fcec8d45 — commandsModule reads the config's CommandsModule brand without re-checking its segments (cli.ts's UnsafeCommandsModule is deleted) and the reserved-segment recheck is gone; the literal code is gone since 28878faf (N-CLIGEN-NORM), refusedDefaultsOf reading normalize/schemas.ts's removesNonconformingDefault (7e60ebbd) and naming defaults by place (92a99849); operationHelp's "" sentinels are outside the verdict and stay
   >
   > **Status:** fixed fcec8d45, dc645f6e — commandsModule reads the config's CommandsModule brand without re-checking its segments (cli.ts's UnsafeCommandsModule is deleted) and the reserved-segment recheck is gone (fcec8d45); the literal code is gone since 28878faf (N-CLIGEN-NORM), refusedDefaultsOf reading normalize/schemas.ts's removesNonconformingDefault (7e60ebbd) and naming defaults by place (92a99849); operationHelp's description and summary are Options, none where the operation has neither or the text is empty, in place of "" (dc645f6e)
   - **Why it matters:**
     1. `commandsModule` validates `AuthorConfig.commands.module` for path traversal (`./`, no `..`/`.`/empty) and `authorCommands` folds `declared.names` inside the emitter instead of at the `model/author-config.ts` boundary (and then widens the resulting `Specifier` and `Identifier` back to `string` in `Binding`, causing double parsing). Similarly, `emitCli` re-checks `reservedSegments.has(group.segment)`, an invariant `names/plan.ts` already owns.
     2. `refusedDefaultsOf` hardcodes `normalize`'s internal edit code as a bare string (`const refusedDefaultCode = "S30-27/nonconforming-default"`), re-walks `api.schemas.defs` via untyped `edit.path.slice(0, -1)` + `childAt` (where `isArray(json) ? json[Number(token)] : undefined` silently maps `""` to index `0`), and matches schemas by JS object identity in `ReadonlySet<Json>`. If `normalize` renames that edit code or changes its path shape, `refusedDefaultsOf` silently returns an empty set with zero compile error and refused 3.0 defaults silently reappear in `--help`.
     3. `annotationsOf` tests `help.description === ""` and `help.summary === ""`, using an empty-string sentinel for absence (Skill rule 1).
   - **Concrete change:**
     - Parse `AuthorConfig.commands` once in `model/author-config.ts` into `{ readonly module: PackageRelativePath; readonly names: readonly Identifier[] }` (and brand `PlannedGroup.segment` as non-reserved `GroupSegment` in `names/plan.ts`).
     - Export `refusedDefaults` directly from `normalize/schemas.ts` on the normalized schema store (populated where the S30-27 edit is produced, or via a single closed `SchemaEditCode` vocabulary owned by `normalize`).
     - Type `operationHelp`'s `description` and `summary` as `Option.Option<string>`.
   - **Deletes & prevents:** Deletes `commandsModule`, `authorCommands`'s validation/folding loop, `"unsafe-commands-module"`, `"reserved-segment"`, `refusedDefaultCode`, `childAt`, `refusedDefaultsOf`, and the `=== ""` sentinel checks in `annotationsOf`. Eliminates silent cross-layer drift on `S30-27` edit codes and prevents invalid config paths or reserved segments from ever reaching the emitter.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). CommandsModule is already brand-checked in packages/cli-generator/src/model/author-config.ts:489-497, yet emit checks it again (packages/cli-generator/src/emit/cli.ts:2383). The literal 'S30-27/nonconforming-default' (packages/cli-generator/src/emit/cli.ts:2570) duplicates the code in packages/cli-generator/src/normalize/schemas.ts:1027. Drop the recheck and import the code. At `packages/cli-generator/src/emit/cli.ts:2383`.

8. **Coupled boolean flags across `configOf` / `commandStatement` (with unchecked duplicate config keys) and triplicated `plan.credentials.length === 0` branching in `rootFile` (`packages/cli-generator/src/emit/cli.ts`: `Choices`, `configOf`, `commandStatement`, `rootFile`)**
   > **Status:** fixed 0f1f28bf — a path parameter named follow on a followable stream made the printer refuse the package (duplicate-key); the runtime's flag keys are one table (runtimeFlagKeys) the plan reserves and the emitter writes; the credentials triple branch in rootFile is kept (cosmetic)
   - **Why it matters:**
     1. `configOf` appends hardcoded entries `["contentType", ...]`, `["accept", ...]`, `["follow", ...]` keyed on `Choices`'s three booleans, and `commandStatement` (and `bodyPlan`) independently re-check the same three booleans and emit raw string paths `path("flags.accept")` and `path("flags.follow")`. Because `configOf` never checks key uniqueness on `entries`, any positional or flag whose identifier collides with `"contentType"`, `"accept"`, or `"follow"` silently emits an object literal with duplicate property keys (`TS1117`).
     2. `rootFile` checks `plan.credentials.length === 0` three separate times (lines 2332, 2346, 2349) to keep `const credentialFiles = [...]` in sync with `path("credentialFiles")` vs `arr([])`, and constructs `subcommands` and awaits `Effect.forEach(topLevel, tableEntry)` unconditionally even when `topLevel.length === 0` discards both.
   - **Concrete change:**
     - Replace `Choices` + scattered `if (choices.*)` branches with a single `negotiationPlan(operation)` producing `{ configEntries, contentTypeExpr, acceptExpr, stopPointSteps }` where each `flags.<key>` reference is built from the same `Identifier` constant as its `config` entry, and enforce distinct `entries` keys in `configOf` via `checkDistinct` (or reserve them in `names/plan.ts`).
     - Collapse the three `plan.credentials.length === 0` ternaries in `rootFile` into one `Arr.match(plan.credentials, { onEmpty: ..., onNonEmpty: ... })` returning `{ files, settings, credentialFiles }`, and move `tableEntry` and `subcommands` inside `Arr.match(topLevel, { onEmpty: ..., onNonEmpty: ... })`.
   - **Deletes & prevents:** Deletes `Choices`, two of the three `plan.credentials.length === 0` branches, and dead `subcommands`/`entries` construction in the empty-`topLevel` case. Makes config-entry / `flags.<key>` drift, duplicate config object keys, and `credentialFiles` declaration-vs-use drift impossible.

> **Verdict: ADAPTED** (S-MODEL, small, P3). The collision is real for only one key: fixedFlagIdentifiers (packages/cli-generator/src/names/index.ts:156-161) reserves accept/body/bodyFile/contentType but not follow, while configOf adds a follow entry (packages/cli-generator/src/emit/cli.ts:1935-1937). A path parameter named follow on an SSE operation emits a duplicate object key (TS1117). Derive both from one shared table. The credentials triple branch is only cosmetic. At `packages/cli-generator/src/names/index.ts:156`.
