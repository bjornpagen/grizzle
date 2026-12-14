# Neon review: the CLI generator (call 1 of 4)

Call `cligen.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/cli-generator/src/emit/cli.ts (lines 1 to 1815; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Delete `emit/cli.ts`'s duplicate raw-JSON schema walker (`fieldSchema`, `fieldNode`, `FieldNode`, `FieldSchema`, `bodyField`, `encodingOf`, `bodyConstantsOf`) and carry resolved field metadata and body constants on `NamePlan` (`names/flatten.ts`) and binary `maxBytes` on `MediaAlternative` (`normalize/bodies.ts`).**
   > **Status:** fixed 92a99849 — the second walker followed $ref alone, so int64 width, items, byte bounds and help were lost through allOf or 3.1 $ref siblings and a shared file flag read its first medium only; names/field-facts.ts reads each field's facts once from flattenSchema and the plan carries them and the body constants; binary maxBytes is read from the plan's facts, not MediaAlternative (normalize is N-CLIGEN-NORM's)
   - **Defect & why it matters**: `names/flatten.ts` (`flattenBody`) already walks every body schema to plan body flags, then discards the resolved metadata and constants. `emit/cli.ts` re-implements a second 190-line walker (`fieldSchema`) and re-runs `flattenBody` inside `bodyConstantsOf`. This violates "one implementation per concept", "parse, don't validate", and "no fallbacks", and introduces five concrete bugs:
     1. **`allOf` dropped on leaf fields**: `fieldSchema`'s `property()` traverses `allOf` for intermediate objects, but once `target` is found it runs only `chain(target)` (`$ref` only). For the standard OpenAPI 3.0 pattern `allOf: [{ "$ref": "#/$defs/..." }]`: `int64` silently degrades to `"safe"` (emitting `Input.numericFlag` instead of `Input.int64Flag`); `format: password` is missed on multipart parts (security bug: fails to emit `Input.secretPartFlag`); `contentEncoding`/`format: byte` becomes `undefined` (falsely refusing a valid flag as `unsupported-flag`); `items` on an array becomes `undefined` (`settled: false`, falsely refusing a valid `int64` array); binary `maxLength` silently drops `maxBytes`; and `enum`, `default`, `deprecated`, `readOnly`, and `description` vanish from `--help`.
     2. **OpenAPI 3.1/3.2 `$ref` siblings dropped**: `fieldSchema` reads `items`, `encoding`, and `mediaType` only from `field.nodes.at(-1)`. A sibling `contentEncoding`, `contentMediaType`, or `items` on the referring node beside `$ref` is ignored, falsely refusing valid encoded/array flags or dropping help metadata.
     3. **Multi-media `Arr.findFirst` bias in `bodyField`**: when a `kind: "file"` flag is shared by `application/json` and `multipart/form-data`, `bodyField` selects only the first alternative in `operation.body.alternatives`. If JSON precedes multipart, `isSecretPart` and `partEncoding` see `codec === "json"` and silently miss multipart's `format: password` and transfer `contentEncoding`; if multipart precedes JSON, `flagEntry` skips JSON's `isEncodedField` check.
     4. **Silent error fallback in `bodyConstantsOf`**: `Result.match(flattenBody(...), { onFailure: () => [], ... })` swallows schema-flattening errors into `[]`.
     5. **Redundant work**: `flattenBody` runs 3× per JSON/form alternative (`names/`, `alternativeBody`, `constantsOf`), `fieldSchema` runs 2–3× per field (`flagEntry`, `alternativeBody`, `helpFlags`), `constantOf` runs 2× per parameter (`names/`, `constantsOf`), and `mixedParts` runs 2× (`positionalBody`, `partsHelp`). Additionally, `fileDescription` has a lying `encoding ?? "base64"` fallback because it takes `FieldSchema` (optional `encoding`) even though both callers only pass defined encodings.
   - **Concrete change**: Have `names/flatten.ts` produce per-field metadata and per-alternative constants once during flattening, attach them to `PlannedCommand` / `PlannedFlag` (taking `validationEdits` / `refusedDefaults` in `names/`, not `emit/cli.ts`), and have `normalize/bodies.ts` attach `readonly maxBytes: Option.Option<number>` to binary `MediaAlternative`:
     ```ts
     export interface ResolvedFieldMeta {
     	readonly description: Option.Option<string>
     	readonly mediaType: Option.Option<string>
     	readonly notes: HelpBodyField
     }

     // On PlannedCommand (produced once in names/):
     readonly bodyConstants: ReadonlyMap<string, readonly BodyConstant[]>
     readonly constantParameters: readonly { readonly parameter: Parameter; readonly value: Json }[]

     // Tightened fileDescription:
     const fileDescription = (
     	description: Option.Option<string>,
     	encoding: FieldEncoding,
     	mediaType: Option.Option<string>
     ): string => ...
     ```
   - **Deletes & bugs prevented**: Deletes `fieldNode`, `FieldNode`, `fieldSchema`, `FieldSchema`, `Chain`, `Work`, `unknownField`, `bodyField`, `encodingOf`, `boundKeywords`, `refPrefix`, `own`, `FieldStore`, `bodyConstantsOf`, `validationEdits` on `CliEmitInput`, `encoding ?? "base64"`, and duplicate `encoding === undefined` refusal branches in `fieldDescription` and `alternativeBody`. Eliminates schema-walker drift, all `allOf`/`$ref`-sibling/multi-media extraction bugs, silent error swallowing, and 3× redundant flattening.

> **Verdict: ACCEPTED** (S-MODEL, large, P2). fieldSchema in emit/cli.ts follows $ref only on the leaf (packages/cli-generator/src/emit/cli.ts:381-488), while names/flatten.ts classifies through allOf (packages/cli-generator/src/names/flatten.ts:603), so a field like allOf:[{$ref: int64}] gets Input.numericFlag and loses precision. bodyConstantsOf also swallows flatten errors (packages/cli-generator/src/emit/cli.ts:1762-1772) and flatten runs again. Emit from the flattened classification and delete the second walker. At `packages/cli-generator/src/emit/cli.ts:381`.

2. **Fix the generated-code bug in `foreignFlags` (`emit/cli.ts`) for repeated `PartOption` headers by representing flag cardinality once on `PlannedFlag` and unifying with `gaveFlag`.**
   > **Status:** fixed 47ac1683 — a repeated part header flag's value was read as an Option, so the generated CLI failed tsc; a parameter's and part header's ParameterInput is classified once (names/parameter-input.ts) and every flag entry and value read (presence, gaveFlag, repeats) takes its cardinality from it
   - **Defect & why it matters**: In `partOptionEntry`, a multipart part header whose schema is an array (`isArrayParameter(typed, context) === true`) is emitted with `Flag.atLeast(0)`, so its runtime value in `flags` is `readonly T[]` (an array, not an `Option`). When a command also accepts a non-multipart body alternative (e.g., `application/json`), `foreignFlags` visits that `PartOption` flag (`applies` is `false`) and computes:
     ```ts
     const repeated = source._tag === "Body" && source.repeated
     const given = repeated ? fn("Option.fromIterable", value) : value
     entries.push([flag.name, fn("Option.isSome", given)])
     ```
     Because `source._tag === "PartOption"`, `repeated` is `false`, so `cli.ts` emits `Option.isSome(flags.<header>)` on an array — failing TypeScript typechecking of the generated CLI and evaluating to `false` at runtime even when the foreign flag was passed. (`wholeBodyEntry` also hardcodes `Flag.atLeast(0)` for `--part` independently of `source.repeated`, and `foreignFlags` duplicates `gaveFlag`.)
   - **Concrete change**: Make each flag's cardinality a single property derived once (either on `PlannedFlag` or on a `BuiltFlag` record produced by `flagEntry` and threaded into `bodyPlan` / `foreignFlags` / `keyedPart`):
     ```ts
     export type FlagCardinality = "required" | "optional" | "repeated"

     const gaveFlag = (flag: Pick<PlannedFlag, "identifier" | "cardinality">): Expr => {
     	const value = flagValue(flag.identifier)
     	return flag.cardinality === "repeated"
     		? fn("Option.isSome", fn("Option.fromIterable", value))
     		: fn("Option.isSome", value)
     }
     ```
     Call `gaveFlag(flag)` from both `keyedPart` and `foreignFlags`.
   - **Deletes & bugs prevented**: Deletes the caller-supplied `repeated: boolean` argument on `gaveFlag`, the duplicated `Option.fromIterable`/`Option.isSome` logic in `foreignFlags`, and the redundant `isArrayParameter(header, context)` call in `keyedPart`. Makes Option-vs-Array mismatches on generated flags unrepresentable.

> **Verdict: ACCEPTED** (S-MODEL, small, P3). partOptionEntry builds repeatable part-header flags with Flag.atLeast(0) (packages/cli-generator/src/emit/cli.ts:879), but foreignFlags treats only Body flags as repeated (packages/cli-generator/src/emit/cli.ts:1498-1526) and emits Option.isSome over an array. The generated CLI fails to typecheck for such operations. Branch on the flag's repetition, not its source. At `packages/cli-generator/src/emit/cli.ts:1521`.

3. **Fix `positionalEntry` and `helpFlags` on `content` parameters (`emit/cli.ts`), and collapse the 5-boolean parameter classifier (`isBooleanSchema`, `isArrayParameter`, `isObjectParameter`, `numericKindOf`, `takesJsonContent`) into one `ParameterInput` sum type.**
   > **Status:** fixed 47ac1683 — the five-boolean classifier is one ParameterInput sum computed once in the names plan; the claimed content-parameter bugs did not reproduce, but the plan's negation for a deepObject boolean under the scalar switch (typed as JSON input) did and is fixed
   - **Defect & why it matters**: Parameter CLI typing is represented by five independent booleans/optionals computed across three separate schema walkers (`isBooleanSchema` in `names/plan.ts` returning `Result<boolean, { key: string }>`, plus `isScalarArraySchema` and `scalarTypeOf` in `emit/api.ts` returning `Result<..., string>`), re-evaluated with different branch orders at four call sites (`positionalEntry`, `flagEntry`, `partOptionEntry`, `helpFlags`). This violates "make illegal states unrepresentable" and "one implementation per concept", and causes three real bugs:
     1. `positionalEntry` runs `isBooleanSchema` without checking `parameter.serialization.kind === "style"`, falsely refusing a `path` parameter with `content` (e.g., `text/plain` or `application/json`) whose schema is `boolean` as `unsupported-parameter`.
     2. `positionalEntry` checks only `isObjectParameter(parameter)` instead of `takesJsonText(parameter)`, so a `path` parameter with `content: { "application/json": ... }` emits `Argument.String` (and omits `Argument.withMetavar("json")`) instead of `Input.jsonArgument`, contradicting `parameterFlagHead`'s contract ("A `content` parameter's value (any location, `querystring` included) is JSON data under JSON media").
     3. `helpFlags` passes `negatable: flag.boolean` without checking `serialization.kind === "style"`, contradicting `flagEntry`'s `if (styled && parameter.required && flag.boolean)` guard (either `--help` advertises `--no-<flag>` for a non-negatable boolean `content` parameter, or `styled` in `flagEntry` is dead defensive code).
   - **Concrete change**: Classify every `Parameter` and `EncodingHeader` once (ideally during normalization or planning, or in one `classifyParameter` function over a single schema-scalar query) into a 4-arm discriminated union:
     ```ts
     type ParameterInput =
     	| { readonly _tag: "Json"; readonly repeated: boolean }
     	| { readonly _tag: "Numeric"; readonly kind: NumericKind; readonly repeated: boolean }
     	| { readonly _tag: "String"; readonly repeated: boolean }
     	| { readonly _tag: "Boolean" }
     ```
     where `serialization.kind === "content"` yields `takesJsonContent(location, mediaType) ? { _tag: "Json", repeated: false } : { _tag: "String", repeated: false }`, and `Boolean` is produced only for styled boolean schemas. Dispatch exhaustively (ending in `never`) in `positionalEntry`, in one shared `typedFlagEntry` used by both `flagEntry` and `partOptionEntry`, and in `helpFlags` (`negatable: input._tag === "Boolean"`).
   - **Deletes & bugs prevented**: Deletes `isObjectParameter`, `takesJsonText`, `parameterFlagHead`, `numericKindOf`, `isArrayParameter`, `CommandContext.booleans`, and `cli.ts`'s `isBooleanSchema` import. Eliminates all divergence between positionals, flags, part headers, and `--help`.

> **Verdict: ADAPTED** (S-MODEL, large, P4). The bugs claimed cannot happen: emitApi has no content constructor for path parameters (packages/cli-generator/src/emit/api.ts:592-598), so content path parameters are refused, and the plan sets boolean only for styled names (packages/cli-generator/src/names/plan.ts:838-842). The duplication is real, though. Classify each parameter once on the plan (ParameterInput) and delete the isArrayParameter/numericKindOf recomputation (packages/cli-generator/src/emit/cli.ts:616). At `packages/cli-generator/src/emit/cli.ts:616`.

4. **Split `PlannedFlag.source` into distinct discriminated arms (`WholeBody`, `PositionalParts`, `BodyField` with a closed `BodyFieldValue` union) and attach direct `Parameter` / `EncodingHeader` references instead of re-searching by strings (`parameterOf`, `partHeaderOf`, `helpPartOption`).**
   > **Status:** fixed 47ac1683 — adapted: FlagSource Parameter and part header flags carry the planned Parameter and Encoding header with their input, and flagEntry, bodyEntry and bodyFlagHead are exhaustive switches over FlagSource, BodyKind and IntegerWidth; parameterOf and partHeaderOf are deleted, helpPartOption reads the header from the plan
   - **Defect & why it matters**:
     1. `PlannedFlag.source._tag === "Body"` lumps whole-body inputs (`body`, `body-file`), positional `--part`, `secret-file`, JSON/form base64-encoded file fields, multipart file parts, multipart secret file parts, and flattened scalar/JSON fields under one tag with a stringly `kind` and `repeated` flag. Downstream, `bodyFlagHead` takes `kind: string` and unnarrowed `IntegerWidth` with no exhaustiveness check (silently defaulting unknown kinds to `Input.numericFlag(..., "number")` and `"unsettled"` to `"integer"`), checks redundant `flag.boolean || kind === "boolean"`, `flagEntry` calls `fieldDescription` on `secret-file` where every branch inside `fieldDescription` requires `kind === "file"` (dead code), and `flagValues` checks `kind === "json" && !repeated` (either silently dropping `Serialize.jsonPart` on repeated JSON multipart parts if reachable, or guarding an illegal `repeated: true` state on `json`). Both `flagEntry` and `helpFlags` use non-exhaustive `if` chains with implicit fallthrough arms.
     2. `PlannedPositional`, `Parameter` flags, and `PartOption` flags discard the `Parameter`, `EncodingHeader`, and owning part flag objects they were planned from and store raw strings (`location`, `wireName`, formatted pointer `part`, `option.name`). `cli.ts` re-scans `operation.parameters` (`parameterOf`, `O(P^2)`), `alternatives -> encoding -> headers` (`partHeaderOf`), and `command.flags` (`helpPartOption`, `O(F^2)`), inventing impossible `"unplanned-parameter"` / `"unsupported-flag"` refusals and silent `Option.toArray` drops in `helpFlags`.
     3. **Real bug in `partHeaderOf`**: `Arr.findFirst(rules, ...)` stops at the first multipart alternative's encoding rule for `source.part`; if two multipart alternatives share a part and the first rule sets only `contentType` while the second declares header `option.name`, `partHeaderOf` returns `Option.none()`, falsely refusing the flag with `unsupported-flag` and omitting it from `--help`.
   - **Concrete change**: Replace `PlannedFlag.source` and `PlannedPositional` so each arm carries its own proven data and direct references (shared by reference, since `Api` is immutable):
     ```ts
     export type BodyFieldValue =
     	| { readonly kind: "string"; readonly repeated: boolean }
     	| { readonly kind: "boolean"; readonly repeated: boolean }
     	| { readonly kind: "number"; readonly repeated: boolean }
     	| { readonly kind: "integer"; readonly width: "safe" | "int64" | "unsettled"; readonly repeated: boolean }
     	| { readonly kind: "json" } // add `repeated: boolean` + `Arr.map(..., Serialize.jsonPart)` if repeated JSON parts are supported
     	| { readonly kind: "secret-file" }
     	| { readonly kind: "encoded-file"; readonly encoding: FieldEncoding }
     	| { readonly kind: "part-file"; readonly repeated: boolean; readonly password: boolean; readonly transferEncoding: Option.Option<FieldEncoding> }

     export type PlannedFlagSource =
     	| { readonly _tag: "Parameter"; readonly parameter: Parameter; readonly input: ParameterInput }
     	| { readonly _tag: "WholeBody"; readonly kind: "body" | "body-file" }
     	| { readonly _tag: "PositionalParts"; readonly media: readonly string[]; readonly prefix: readonly string[]; readonly item: Option.Option<string> }
     	| { readonly _tag: "BodyField"; readonly wireName: string; readonly media: readonly string[]; readonly value: BodyFieldValue; readonly meta: ResolvedFieldMeta }
     	| { readonly _tag: "PartOption"; readonly part: string; readonly partFlagName: string; readonly media: readonly string[]; readonly option:
     		| { readonly kind: "content-type"; readonly choices: readonly string[] }
     		| { readonly kind: "header"; readonly header: EncodingHeader; readonly input: ParameterInput } }
     ```
     (And `readonly parameter: Parameter` on `PlannedPositional`.) Dispatch with exhaustive `switch`es ending in `never` in `flagEntry`, `bodyFlagHead`, `flagValues`, `foreignFlags`, and `helpFlags`.
   - **Deletes & bugs prevented**: Deletes `isWholeBody`, `isPartFlag`, `isFieldFlag`, `wholeBodyEntry`, `isEncodedField`, `partEncoding`, `isSecretPart`, `isRepeatedPart`, `sourceMedia`, `parameterOf`, `partHeaderOf`, `partsHelp`, `helpPartOption`'s linear scan, `PackageReason` `"unplanned-parameter"`, dead `Option.isNone` failure in `partOptionEntry`, dead `fieldDescription` call on `secret-file`, and the `O(P^2)`/`O(F^2)` scans. Makes multi-alternative header lookup bugs and unhandled flag kinds impossible.

> **Verdict: ADAPTED** (S-MODEL, large, P4). The partHeaderOf first-rule bug is false: draftPartHeaders lists in each media only the alternatives that declare the header (packages/cli-generator/src/names/plan.ts:1268-1351). The better change is narrower: bodyFlagHead takes kind: string (packages/cli-generator/src/emit/cli.ts:684), so give it the typed BodyKind with an exhaustive switch, and carry Parameter references on planned flags instead of parameterOf scans. At `packages/cli-generator/src/emit/cli.ts:684`.

5. **Discriminate `MediaAlternative` by `codec`, replace `choosesType: boolean` with `BodySelection`, unify `alternativeBody`/`choiceEntry`/`bodyPlan` into one exhaustive `alternativePlan`, and fix the package-fatal crash on schemaless JSON/form bodies (`emit/cli.ts`, `model/entities.ts`).**
   > **Status:** fixed 0d6e8bfc — schemaless JSON/form bodies assert with Read.anything instead of refusing the package; BodySelection computed once and one exhaustive alternativePlan codec switch replace choosesType/isOpaque/isVerbatim/isLoaded/alternativeBody/choiceEntry; the codec-discriminated MediaAlternative and the range read in normalize are left to normalize (N-CLIGEN-NORM owns bodies.ts)
   - **Defect & why it matters**:
     1. **Package-fatal crash on schemaless JSON/form bodies**: `alternativeBody` writes `if (schemaRef === undefined || schemaName === undefined) return yield* refuse("unresolved-schema", alternative.mediaType)`, conflating a valid OpenAPI Media Type Object with no `schema` (`application/json: {}`, explicitly tolerated for `binary` and `multipart` in `formAssertion`) with a broken `NamePlan.domain` lookup, and aborting the entire package with a `PackageReason` (`"unresolved-schema"`).
     2. **11 non-exhaustive `codec` checks & duplicated dispatch**: `alternative.codec` is branched on across `isOpaque`, `isVerbatim`, `isLoaded`, `alternativeBody`, `choiceEntry`, `bodyPlan`, `foreignFlags`, `bodyConstantsOf`, `isEncodedField`, `partEncoding`, and `isSecretPart` with no exhaustive `switch` anywhere; `bodyPlan` duplicates `choiceEntry`'s 3-way dispatch (`isPositionalBody` / `multipart` / other).
     3. **Boolean flag admitting illegal states & duplicate media parsing**: `bodyPlan` takes a separate `choosesType: boolean` alongside `command.operation.body` (allowing `choosesType: false` on multi-alternative bodies or `choosesType: true` on bodyless operations), and re-parses media types with `essence` and `isRange` even though `normalize/bodies.ts` already parsed them.
   - **Concrete change**:
     - Discriminate `MediaAlternative` by `codec` so each arm carries only its own fields (e.g., `binary` carries `maxBytes: Option.Option<number>`, `multipart` carries `encoding` and `layout: "form" | "positional"`, `json`/`form` carry a required `schema: SchemaRef` if `normalize/bodies.ts` always supplies one — making `schemaRef === undefined` unrepresentable — or explicitly emit schemaless JSON/form bodies without failing `"unresolved-schema"`; plus `readonly range: boolean` computed once in `normalize/bodies.ts`).
     - Compute `BodySelection` once per command and pass it to both the `--content-type` flag emitter and `bodyPlan`:
       ```ts
       type BodySelection =
       	| { readonly _tag: "None" }
       	| { readonly _tag: "Single"; readonly required: boolean; readonly alternative: MediaAlternative }
       	| { readonly _tag: "Select"; readonly required: boolean; readonly alternatives: Arr.NonEmptyReadonlyArray<MediaAlternative> }
       ```
     - Replace `alternativeBody`, `choiceEntry`, `isOpaque`, `isVerbatim`, `isLoaded`, and `bodyPlan`'s 3-way branch with one exhaustive `alternativePlan(command, alternative, required, context): Effect.Effect<BodyPlan, OperationRefusal | CliEmitError>` switching on `alternative.codec` ending in `never`. `bodyPlan`'s `Single` arm returns `alternativePlan(...)` directly; `Select` calls `alternativePlan(...)` and folds `pipe(plan.head, plan.steps)` into each `Input.selectBody` entry.
   - **Deletes & bugs prevented**: Deletes `isOpaque`, `isVerbatim`, `isLoaded`, `essence`, `isRange`, `choiceEntry`, `choosesType: boolean`, and `bodyPlan`'s duplicated 3-way dispatch. Makes adding a new `codec` a compile-time error at every required site and eliminates the schemaless-body package crash.

> **Verdict: ADAPTED** (S-MODEL, small, P2). This is real. alternativeBody refuses with unresolved-schema (packages/cli-generator/src/emit/cli.ts:1104-1108), a PackageReason that is not in operationReasons (packages/cli-generator/src/emit/cli.ts:102), so commandsOf fails the whole package (packages/cli-generator/src/emit/cli.ts:2274), although MediaAlternative.schema is optional and flattenBody accepts a missing key (packages/cli-generator/src/names/flatten.ts:1161). The fix now: a schemaless JSON/form alternative gets only the whole-body --body/--body-file flags. The codec-discriminated MediaAlternative the finding proposes can come later. At `packages/cli-generator/src/emit/cli.ts:1106`.

6. **Split `FormPart` (`emit/api.ts`, `emit/cli.ts`) into a `Leaf | Nested` union with `keying: Option.Option<PartKeying>`, fixing `keyedPart`'s nested-part bug and removing `formBody`'s fallback branch.**
   > **Status:** fixed 23c78334 — adapted: FormPart is Leaf (sending Declared, Keyed with its PartKeying, or Positions) | Nested with non-empty parts, so no nested part carries a placeholder flag and formBody has no fallback head
   - **Defect & why it matters**: `FormPart` carries a flat `flag: PlannedFlag`, optional `nested`, and optional `key: string | undefined` gating `contentType` and `headers`. When `part.nested !== undefined`, `part.flag` is only the first nested child flag (`formAssertion` comment: "named by its first nested flag when missing"). In `keyedPart`, `const sent = yield* gaveFlag(part.flag, isRepeatedPart(part.flag))` checks only `part.flag`: if a nested part is keyed and the operator passes any nested flag other than the first, `sent` is `false`, so `Input.partOptions` rejects the operator's part options or fails to require required headers. Meanwhile `partValues` and `formAssertion` both branch/filter on `part.nested === undefined`, and `formBody` uses an awkward `[check, ...more]` + `check ?? values` + `check === undefined ? [] : ordered` branch cluster.
   - **Concrete change**:
     ```ts
     export interface PartKeying {
     	readonly contentType: PartContentType
     	readonly headers: readonly PartHeader[]
     	readonly key: string
     }

     export type FormPart =
     	| { readonly _tag: "Leaf"; readonly name: string; readonly flag: BodyFieldFlag; readonly keying: Option.Option<PartKeying> }
     	| { readonly _tag: "Nested"; readonly name: string; readonly parts: Arr.NonEmptyReadonlyArray<NestedFormPart> }
     	// (If nested parts can be keyed, include `keying: Option.Option<PartKeying>` and compute `sent` as disjunction over all `parts` flags.)
     ```
     And in `formBody`, replace the `[check, ...more]` / `check ?? values` / `check === undefined` lines with:
     ```ts
     const [head, ...rest] = Arr.append(checks, values)
     return {
     	args: [["body", path("parts")]],
     	domain: assertion.domain,
     	head,
     	parameter: "parts",
     	steps: [...Arr.map(rest, (next) => fn("Effect.andThen", next)), ...assertion.steps, ...split]
     } satisfies BodyPlan
     ```
   - **Deletes & bugs prevented**: Deletes the placeholder `part.flag` on nested parts, the `key === undefined` guard, the illegal state of `headers` without `key`, the `part.nested === undefined` filters in `partValues` and `formAssertion`, and the `check ?? values` fallback in `formBody`. Makes checking only the first child flag of a nested part unrepresentable.

> **Verdict: ADAPTED** (S-MODEL, small, P4). The placeholder-flag bug is false: nestedPartOf never sets key and leaves headers empty (packages/cli-generator/src/emit/api.ts:1209-1249), and a rule with headers is refused. A Leaf|Nested union would still state that invariant in the type, so keep the representation change at low priority. At `packages/cli-generator/src/emit/api.ts:864`.

7. **Split `CliEmitError` (`emit/cli.ts`) into public `CliEmitError` (`PackageReason` only) and internal `OperationRefusal` (`OperationReason` only).**
   > **Status:** fixed 3e504f03 — CliEmitError's reason is PackageReason only and an internal OperationRefusal (Data.TaggedError) carries the operation reasons, caught by tag where an operation's outcome is built; isOperationReason and the runtime split are deleted
   - **Defect & why it matters**: `CliEmitError` has `reason: OperationReason | PackageReason` even though its own doc comment states that the three `OperationReason`s always produce a `CliRefusal` and only `PackageReason` fails `emitCli`. That makes `emitCli`'s error channel lie to callers (forcing exhaustive matches over three impossible reasons), lets `refuse` and `specifier` mix package and operation reasons without a type error, and forces a runtime array scan + type predicate (`isOperationReason`) to split them back apart.
   - **Concrete change**:
     ```ts
     export class CliEmitError extends Data.TaggedError("CliEmitError")<{
     	readonly reason: PackageReason
     	readonly subject: string
     }> {}

     class OperationRefusal extends Data.TaggedError("OperationRefusal")<{
     	readonly reason: OperationReason
     	readonly subject: string
     }> {}
     ```
     Narrow `specifier`'s `reason` parameter to `PackageReason` (or `"unsafe-commands-module" | "unprintable-name"`), emit operation refusals with `new OperationRefusal(...)`, and catch them at the operation boundary with `Effect.catchTag("OperationRefusal", ...)`.
   - **Deletes & bugs prevented**: Deletes `operationReasons`, `isOperationReason`, and all impossible `OperationReason` cases in callers of `emitCli`. Makes leaking an `OperationReason` out of `emitCli` or catching a `PackageReason` as an operation refusal a compile-time error.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). CliEmitError mixes package-fatal reasons and per-operation refusals in one union (packages/cli-generator/src/emit/cli.ts:130-136), and callers rely on the operationReasons list to tell them apart. Two types make that split checked by the compiler and would have caught cligen.1.5. At `packages/cli-generator/src/emit/cli.ts:130`.

8. **Stop re-validating `NamePlan` identifiers and reserved segments inside `emit/cli.ts` (`flagValue`, `identifier`, `memberName`, `reservedSegments`).**
   > **Status:** fixed fcec8d45 — flagValue reads a SafeIdentifier purely (identifierMember), nine Effect.gen helpers are pure functions, cli.ts's memberName is deleted, and names/index.ts's reservedSegments is the one roster (both emitters' reserved-segment checks deleted)
   - **Defect & why it matters**: `names/` already folds every flag identifier, positional identifier, and domain schema name into a valid non-reserved identifier (`SafeIdentifier`) and already refuses reserved module segments (`reservedSegments`'s own comment: "The names plan refuses them first (`TAG-02/reserved-segment`)"). Treating `PlannedFlag.identifier` and `NamePlan.domain` values as bare `string` forces `emit/cli.ts` to re-validate them via `memberName(key)` and `identifier(schemaName)` inside `Effect`, dragging seven pure AST-building helpers (`flagValue`, `wholeBody`, `flagValues`, `partValues`, `gaveFlag`, `headerValue`, `foreignFlags`) into `Effect.gen` with `CliEmitError` for an invariant `names/` already proved. Violates "parse at the boundary; never re-validate inside" and "one implementation per concept".
   - **Concrete change**: Type `PlannedFlag.identifier`, `PlannedPositional.identifier`, and `NamePlan.domain` values as `SafeIdentifier` (with a zero-cost `identifierAsMemberName(id: Identifier): MemberName` in `emit/printer.ts` or `SafeIdentifier` branded as a subtype of `MemberName`, since every valid JS identifier is a valid member name), and mint a branded `ModuleSegment` in `names/` that excludes `["root", "security", "servers"]` at the one owner:
     ```ts
     const flagValue = (name: SafeIdentifier): Expr => member(flags, identifierAsMemberName(name))
     ```
     Convert `wholeBody`, `flagValues`, `partValues`, `gaveFlag`, `headerValue`, and `foreignFlags` from `Effect.gen` to pure synchronous functions returning `Expr` / `readonly Entry[]`.
   - **Deletes & bugs prevented**: Deletes `reservedSegments`, `PackageReason` `"reserved-segment"`, `memberName` / `identifier` calls on planned names, and `Effect` boilerplate from seven AST helpers. Eliminates drift between `names/`'s and `emit/cli.ts`'s reserved-segment rosters and prevents unprinted/unplanned strings from entering `emit/cli.ts`.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). PlannedFlag.identifier is already a SafeIdentifier (packages/cli-generator/src/names/plan.ts:99), yet emit validates it again (packages/cli-generator/src/emit/cli.ts:1021). reservedSegments is also defined twice (packages/cli-generator/src/emit/cli.ts:183 and packages/cli-generator/src/names/index.ts:154,680). Drop the recheck and keep one roster. At `packages/cli-generator/src/emit/cli.ts:1021`.
