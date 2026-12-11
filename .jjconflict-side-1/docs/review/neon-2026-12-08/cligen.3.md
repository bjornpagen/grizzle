# Neon review: the CLI generator (call 3 of 4)

Call `cligen.3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/cli-generator/src/normalize/bodies.ts (lines 1 to 1948; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Separate `BlockingRefusal` from `FinalFinding` and collapse eight ad-hoc `{ refused / undefined, findings }` result structs into one `Step<A>` (`packages/cli-generator/src/normalize/bodies.ts`: `Finding`, `dropping`, `anchorDrops`, `fieldRefusal`, `Typing`, `Headers`, `Nesting`, `Batch`, `RuleResult`, `AlternativeResult`, `Parts`, `Keys`, `buildRule`)**
   > **Status:** fixed a37d2e6b — Finding is a tagged union (AuthorChoice, ElementRefusal, FieldRefusal, Notice) and every rule stage returns one Step<A> (Kept, or Refused with one cause), so buildRule returns at its first refusal; RuleResult, Typing, Batch, Keys, dropping, anchorDrops and fieldRefusal are deleted
   - **Why it matters:**
     - Violates SKILL.md #1 (illegal states unrepresentable) and #6 (exhaustive dispatch). `Finding` packs notices, element refusals, blocking alternative-dropping refusals (`drops?: true`), and field refusals (`scope?: "field"` + unbranded `wire?: string`) into one optional-field struct, admitting notices with `drops`/`hint`/`scope`/`wire`, `scope: "field"` without `wire`, and `drops: true` alongside `scope: "field"`.
     - Because blocking refusals are smuggled inside the same `readonly Finding[]` array as notices, eight internal result types (`Typing`, `Headers`, `Nesting`, `Batch`, `RuleResult`, `AlternativeResult`, `Parts`, `Keys`) repeat `{ refused: boolean; findings: readonly Finding[]; ... }` or `{ value: T | undefined; findings }`.
     - **Real bug in `buildRule`:** When `headersOf` refuses (`headers.headers === undefined`), `buildRule` fails to return early; it falls through into `nestingOf` (doing wasted work and emitting nested notices or a second `drops: true` refusal) and appends non-dropping `unsupportedPartStyle(input)` before finally returning `{ findings, rule: undefined }`. The same stray `unsupportedPartStyle` refusal also leaks whenever `nesting.refused` is `true`, even though `unsupportedPartStyle` is only valid for a kept rule (`rule` is `undefined`).
     - **Real bug in `anchorDrops`:** Re-anchors `at: home` without stripping `drops: true` (so a second pass duplicates `home` into `related`) and without checking `keyOf(finding.at) === keyOf(home)` (unlike `fieldRefusal` directly below it). `fieldRefusal` also accepts any `Finding` (even a notice), uses runtime `Struct.omit(finding, ["drops"])`, and takes unbranded `wire: string` instead of `WireName`.
   - **Concrete change:**
     - Split unanchored blocking refusals from finalized findings, brand `wire` as `WireName`, and make `related` always a `readonly CanonicalKey[]`:
       ```ts
       interface RefusalBody {
       	readonly anchor: string
       	readonly at: CanonicalKey
       	readonly code: string
       	readonly element: string
       	readonly hint: Option.Option<string>
       	readonly message: string
       	readonly related: readonly CanonicalKey[]
       }

       interface BlockingRefusal extends RefusalBody {
       	readonly _tag: "BlockingRefusal"
       }

       type FinalFinding = Data.TaggedEnum<{
       	Notice: {
       		readonly anchor: string
       		readonly at: CanonicalKey
       		readonly code: string
       		readonly element: string
       		readonly message: string
       		readonly related: readonly CanonicalKey[]
       	}
       	ElementRefusal: RefusalBody
       	FieldRefusal: RefusalBody & { readonly wire: WireName }
       }>

       type Step<A> = Data.TaggedEnum<{
       	Ok: { readonly findings: readonly FinalFinding[]; readonly value: A }
       	Refused: { readonly cause: BlockingRefusal; readonly findings: readonly FinalFinding[] }
       }>

       type PartTyping = Data.TaggedEnum<{
       	Styled: { readonly rows: ReadonlyArray<RowId>; readonly serialization: PlainSerialization }
       	Typed: {
       		readonly contentType: Arr.NonEmptyReadonlyArray<MediaRange>
       		readonly rows: ReadonlyArray<RowId>
       	}
       }>
       ```
     - Replace `anchorDrops` and `fieldRefusal` with single-cause transitions sharing one helper:
       ```ts
       const prependRelated = (
       	at: CanonicalKey,
       	previous: CanonicalKey,
       	related: readonly CanonicalKey[]
       ): readonly CanonicalKey[] => (keyOf(previous) === keyOf(at) ? related : [previous, ...related])

       const anchorDrop = (home: CanonicalKey, cause: BlockingRefusal): Extract<FinalFinding, { readonly _tag: "ElementRefusal" }> =>
       	FinalFinding.ElementRefusal({ ...cause, at: home, related: prependRelated(home, cause.at, cause.related) })

       const toFieldRefusal = (
       	entry: CanonicalKey,
       	cause: BlockingRefusal,
       	wire: WireName
       ): Extract<FinalFinding, { readonly _tag: "FieldRefusal" }> =>
       	FinalFinding.FieldRefusal({ ...cause, at: entry, related: prependRelated(entry, cause.at, cause.related), wire })
       ```
     - Return `Step<PartTyping>` from `typingOf`/`partTypingOf` (so `partTypingOf` only checks XML on the `Typed` arm), `Step<{ readonly declares: boolean; readonly headers: readonly PlainHeader[] }>` from `headersOf`, `Step<NestingOk>` from `nestingOf`, `Step<readonly PlainRule[]>` from `buildAll`, `Step<PlainRule>` from `buildRule`, `Step<PartsOk>` from multipart assembly, and `Result.Result<readonly Notice[], BlockingRefusal>` from `unknownKeys`. In `buildRule`, return immediately on every `Step.Refused` (including `headersOf` and `nestingOf`) and emit `unsupportedPartStyle` only on the `Ok` path for `PartTyping.Styled` when `!sendsFormPairs(serialization)`.
   - **Deletes:** `drops?: true`, `scope?: "field"`, `dropping`, `Struct.omit(finding, ["drops"])`, every `finding.related ?? []`, `refuseNesting`, `stopAlternative`, `refusedParts`, `noParts`, and the eight wrapper interfaces (`Typing`, `Headers`, `Nesting`, `Batch`, `RuleResult`, `AlternativeResult`, `Parts`, `Keys`).
   - **Bugs made impossible:** Returning an unanchored blocking refusal in `findings`, double-anchoring a drop, attaching `drops`/`hint`/`wire` to a notice, `scope: "field"` without a `WireName`, returning `refused: true` with zero or multiple blocking refusals, and falling through into `nestingOf` or leaking `unsupportedPartStyle` on an already-refused part.

> **Verdict: ACCEPTED** (S-MODEL, large, P3). When headersOf refuses, buildRule (packages/cli-generator/src/normalize/bodies.ts:1565-1631) still runs nestingOf and appends unsupportedPartStyle before it returns an undefined rule, so one bad part yields extra findings. anchorDrops (packages/cli-generator/src/normalize/bodies.ts:421) also keeps drops: true without the same-key check fieldRefusal does (bodies.ts:433). A discriminated Finding union with early return fixes both (merge cligen.4.5). At `packages/cli-generator/src/normalize/bodies.ts:1565`.

2. **Unify schema graph traversal into one `flattenSchema` pass that preserves OpenAPI 3.1/3.2 `$ref` siblings, fails closed on unreadable nodes, and eliminates `Requirement.sure` (`packages/cli-generator/src/normalize/bodies.ts`: `schemaObject`, `nodeAt`, `noSchemaNode`, `flatten`, `requirementOf`, `Requirement`, `isRequired`, `membersOf`, `factsOf`, `isObjectPart`, `extraFields`, `Walk`, `Context`)**
   > **Status:** fixed a2301e34 — model/schema-graph.ts flattenSchema walks a body or part schema's $ref and allOf graph once, reading the keywords beside a $ref on 3.1 and 3.2, and marks the walk incomplete at a cycle, an unfollowable $ref, a node of no schema's shape or a false schema, so a requirement read over it is none (every property counts as required); schemaObject, nodeAt, noSchemaNode, flatten, Walk, memberSchema, requirementOf's walk and Requirement.sure are deleted, and members, requirement, facts, extra fields and isObjectPart read the one FlattenedSchema
   - **Why it matters:**
     - **Real bug (OAS 3.1/3.2 `$ref` siblings dropped):** Both `flatten` and `requirementOf` immediately call `const at = settle(walk.resolution, next)` (returning a single `CanonicalKey`) and never inspect `next` itself. In OpenAPI 3.1/3.2 (JSON Schema 2020-12), sibling keywords beside `$ref` (`required`, `properties`, `allOf`, `oneOf`/`anyOf`/`if`/`not`/`dependentRequired`/`dependentSchemas`, `type`, `format`, `contentEncoding`, `items`, `prefixItems`, `additionalProperties`) apply alongside the target; all are silently ignored. In `requirementOf`, a sibling `required` or `oneOf` on a `$ref` is lost and the property is falsely treated as optional (`sure: true`).
     - **Real bug (all-or-nothing `schemaObject` + silent `noSchemaNode` fallback):** Contradicting the doc comment on `SchemaNodeValue`, `allOf`, `contentEncoding`, `format`, `prefixItems`, `properties`, and `type` use strict readers inside one `Read.struct`. A single unexpected value in any of those six keywords fails the entire `schemaObject`, and `nodeAt` collapses both parse failures and `nodeIn` failures (plus boolean schema `false`) into `noSchemaNode` — causing `requirementOf` to fail open (`sure: true`, dropping `required` and composition keywords).
     - **Illegal state + wasted work in `Requirement`:** `{ readonly names: ReadonlySet<string>; readonly sure: boolean }` carries a dead `names` set whenever `sure` is `false`, and `requirementOf` continues traversing the graph and inserting into `names` after `sure` is already `false`.
     - **Duplicate traversal & redundant `Walk`:** `flatten` (iterative) and `requirementOf` (recursive `Effect.fnUntraced`) implement the same `$ref` + `allOf` walk twice. A multipart root schema is walked 3–4 times (`membersOf`, `requirementOf`, `extraFields`), and a part schema up to 3 times (`factsOf`, `isObjectPart` → `membersOf`, `nestingOf` → `membersOf`). `Context` duplicates `resolution` and `site` both directly and inside `ctx.walk: Walk`.
   - **Concrete change:**
     - Represent a read schema node explicitly as a sum type, reading each field of `SchemaNodeValue` independently from `Read.Members` (never failing the whole object on one bad keyword):
       ```ts
       type SchemaNode = Data.TaggedEnum<{
       	Boolean: { readonly value: boolean }
       	Object: { readonly value: SchemaNodeValue }
       	Unreadable: {}
       }>

       interface FlattenedSchema {
       	readonly complete: boolean
       	readonly nodes: readonly Located[]
       }

       type Requirement = Data.TaggedEnum<{
       	All: {}
       	Known: { readonly names: ReadonlySet<string> }
       }>
       ```
     - Replace `flatten` and `requirementOf`'s walk with one iterative 3-color DFS `flattenSchema(ctx: { readonly line: SpecLine; readonly resolution: Resolution }, start: CanonicalKey): Effect.Effect<FlattenedSchema>` using explicit `Enter` / `Exit` frames to track `onPath` vs `done`:
       - When `ctx.line === "3.0"`, follow `$ref` via `settle`; when `ctx.line !== "3.0"`, inspect the referrer node itself and step one `$ref` hop via `referenceIn` so sibling keywords at every `$ref` hop are preserved.
       - Set `complete = false` on any back-edge cycle (`onPath.has(key)`), unresolved schema reference, `SchemaNode.Unreadable`, or `SchemaNode.Boolean({ value: false })`.
     - Turn `membersOf`, `requirementOf`, `extraFields`, and `isObjectPart` into pure synchronous functions over `FlattenedSchema` (computing `flattenSchema` once per root and once per part):
       - `requirementOf(flat)` immediately returns `Requirement.All()` if `!flat.complete` or any `Located` node carries an `unresolved` keyword; otherwise returns `Requirement.Known({ names })`.
       - `isObjectPart(flat, facts)` checks `Arr.contains(facts.type, "object") || (facts.type.length === 0 && Arr.some(flat.nodes, ({ node }) => Record.keys(node.properties ?? {}).length > 0))` with no `Effect` and no `membersOf` allocation.
   - **Deletes:** recursive `requirementOf` walker, `noSchemaNode`, `Walk`, `ctx.walk`, `isObjectPart`'s `Effect.fnUntraced` and `membersOf` call, and 2–3 redundant schema walks per body/part.
   - **Bugs made impossible:** Dropped OAS 3.1/3.2 `$ref` sibling keywords, one malformed schema keyword hiding `required`/`oneOf`/`properties`, fail-open optionality on unreadable/missing schema nodes, and dead `Requirement.names` when unsure.

> **Verdict: ADAPTED** (S-MODEL, large, P3). This is real for 3.1/3.2. settle goes straight to the target (packages/cli-generator/src/check/document-set.ts:113), but $ref siblings are live keywords for 3.1+ schemas (packages/cli-generator/src/resolve/index.ts:596-598), so flatten (packages/cli-generator/src/normalize/bodies.ts:468) and requirementOf (bodies.ts:583) miss sibling required/allOf. The fix is one walk that visits every hop's node, shared by both functions. The all-or-nothing schemaObject concern (bodies.ts:247) is probably moot if grammar already refuses malformed keywords (unverified). At `packages/cli-generator/src/normalize/bodies.ts:468`.

3. **Move `ENC-39` (`transferConflict`) into `headersOf` and evaluate it over `flattenSchema` (`packages/cli-generator/src/normalize/bodies.ts`: `headersOf`, `transferHeaderOf`, `transferConflict`, `writerOwnedCode`, `TransferSchemaNode`, `transferSchema`, `noTransferSchema`, `HeaderNode`, `headerObject`, `buildRule`)**
   > **Status:** fixed 28878faf — headersOf checks each Content-Transfer-Encoding header, its name folded, where it stands among the part's headers, through flattenSchema's walk (allOf, keywords beside a $ref, false), and a conflict refuses in place keeping the notices before it; transferHeaderOf, writerOwnedCode, TransferSchemaNode, transferSchema, noTransferSchema, HeaderNode and headerObject are deleted
   - **Why it matters:**
     - **Real bug (wipes out `Content-Disposition` notice):** On `ENC-39`, `buildRule` runs `Arr.filter(headers.findings, ({ code }) => code !== writerOwnedCode)` to undo the notice `headersOf` already emitted for `Content-Transfer-Encoding`. Because `Content-Disposition` emits the exact same `writerOwnedCode` (`"ENC-03/writer-owned-header"`), a `multipart/form-data` part declaring both `Content-Disposition` and a conflicting `Content-Transfer-Encoding` silently loses its `Content-Disposition` notice.
     - **Real bug (misses second casing of `Content-Transfer-Encoding`):** `transferHeaderOf` uses `Arr.findFirst`, so if `node.headers` contains both `"Content-Transfer-Encoding"` (unconstrained) and `"content-transfer-encoding"` (`const: "7bit"`), the conflict on the second entry is never checked.
     - **Real bug (`transferConflict` bypasses `allOf`, boolean schema `false`, and malformed siblings):** `transferConflict` reads a single `follow`ed schema with a separate `transferSchema` `Read.struct` and falls back to `noTransferSchema` ("admits base64"). A header schema of `{ allOf: [{ const: "7bit" }] }`, boolean schema `false`, or `{ const: "7bit", enum: "bad" }` falsely passes `ENC-39`.
     - **Dead duplicate parsing (`HeaderNode`):** `headerObject` parses `required: boolean | undefined` on every header entry of `EncodingNode`, which is never read because `headersOf` reads marks via `headerMarks(resolution, at)` (and a header `$ref` has no inline `required` anyway).
   - **Concrete change:**
     - Pass `base64: boolean` (derived from `Transfer`) into `headersOf`. Inside `headersOf`'s loop, when `folded === "content-transfer-encoding"`:
       - If `base64`, run `transferConflict(ctx, input, at)` right there; on conflict, immediately return `Step.Refused({ cause: conflict, findings })` (never emitting `writerOwned` for it, leaving any `Content-Disposition` notice untouched, and inspecting every casing variant).
       - Otherwise emit the `writerOwned` notice and continue.
     - Rewrite `transferConflict` to walk `flattenSchema(ctx, at)` (adding `const` and `enum` as independent fields on `SchemaNodeValue`): treat `SchemaNode.Boolean({ value: false })` or any `Located` node whose `const`/`enum` does not admit `"base64"` as a `BlockingRefusal`.
     - Replace `Read.record(Read.string, headerObject)` in `encodingObject` with `Read.record(Read.string, Read.members)`.
   - **Deletes:** `transferHeaderOf`, `writerOwnedCode` and the retroactive `Arr.filter` in `buildRule`, `TransferSchemaNode`, `transferSchema`, `noTransferSchema`, `HeaderNode`, and `headerObject`.
   - **Bugs made impossible:** Retroactive code-filtering stripping `Content-Disposition`'s notice, missed duplicate-casing `Content-Transfer-Encoding` conflicts, and bypassing `ENC-39` via `allOf` or boolean schema `false`.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). The writer-owned filter at packages/cli-generator/src/normalize/bodies.ts:1589 discards the ENC-39 notice that transferHeaderOf produces for Content-Disposition (bodies.ts:1489), and the findFirst header match ignores case. Keep the notice and compare names case-insensitively. At `packages/cli-generator/src/normalize/bodies.ts:1589`.

4. **Split top-level and nested rule building and fix the `encoding: {}` nesting bug (`packages/cli-generator/src/normalize/bodies.ts`: `RuleInput`, `PlainNested`, `PlainRule`, `PlainSerialization`, `explicitStyle`, `buildRule`, `buildAll`, `nestingOf`, `toNested`, `withNesting`, `factsOf`)**
   > **Status:** fixed a37d2e6b — buildNestedRule builds a nested level apart from buildRule (no depth), and nesting is read by presence, so `encoding: {}` gives a part's properties their default nested rules and is refused ENC-16 on a nested part
   - **Why it matters:**
     - **Real bug in `nestingOf` (`encoding: {}`):** `nestingOf` sets `const nests = Record.keys(node.encoding ?? {}).length > 0 || (node.prefixEncoding ?? []).length > 0`, contradicting both `nestedEntries` (`node.encoding === undefined`) and `nestedRows` (`node.encoding === undefined`). For a part with `encoding: {}` (explicit encoding-by-name using defaults for all schema properties):
       - At `depth === 0`, `nests` is `false`, so `children` becomes `noMembers`, silently dropping every property's nested rule and omitting `rule.nested`, while `rows` still claims `"ENC-07"`.
       - At `depth === 1`, `nests` is `false`, bypassing `ENC-16/nesting-too-deep`.
     - **Accidental complexity & dead code from conflating depth 0 and depth 1:** Forcing top-level and 1-level-max nested rules through one recursive `buildRule` required `depth: 0 | 1`, `formData: boolean`, `honorsStyle: boolean`, the `BuildAll` callback type, and `toNested`. At `depth === 1`, `formData` and `honorsStyle` are always `false` — making `PlainNested.serialization` and `toNested`'s `if (rule.serialization !== undefined)` completely dead code, and causing `buildRule` to compute `yield* originOf(input.actual)` and `rows: sorted([...])` only for `toNested` to discard both.
     - **Mutable builders & redundant recursion in `factsOf`:** `PlainSerialization`, `PlainNested`, `PlainRule`, and `PlainAlternative` use mutable optional fields mutated by `explicitStyle`, `toNested`, `withNesting`, and `buildRule` (with `explicitStyle` returning `{}` and `typingOf` checking `Struct.keys(given).length > 0`). Similarly, `factsOf` takes a recursive `depth: number` parameter even though it only ever reads one level of `items`.
   - **Concrete change:**
     - Split into two non-recursive functions with distinct input/output types:
       ```ts
       interface NestedInput {
       	readonly actual: CanonicalKey
       	readonly node: EncodingNode | undefined
       	readonly schema: CanonicalKey | undefined
       	readonly target: Target
       }

       interface TopLevelInput extends NestedInput {
       	readonly formData: boolean
       	readonly honorsStyle: boolean
       }

       interface PlainNested {
       	readonly contentType: ReadonlyArray<MediaRange>
       	readonly headers: readonly PlainHeader[]
       	readonly target: Target
       }
       ```
       - `buildNestedRule(ctx, input: NestedInput): Effect.Effect<Step<PlainNested>>`: refuses any nested `node.encoding !== undefined || node.prefixEncoding !== undefined || node.itemEncoding !== undefined` with `ENC-16/nesting-too-deep`, emits `styleIgnored` if `Option.isSome(explicitStyle(node))`, never sets `formData`, refuses `Transfer.Base64`, and constructs `PlainNested` directly without calling `originOf` or computing `rows`.
       - `buildRule(ctx, input: TopLevelInput): Effect.Effect<Step<PlainRule>>`: calls `nestingOf` → `buildNestedRule` directly (no recursion, no `BuildAll`), checking `const hasNested = node.encoding !== undefined || node.prefixEncoding !== undefined || node.itemEncoding !== undefined` so `encoding: {}` consistently reads `membersOf`, emits property defaults, and triggers `ENC-16` at depth 1.
     - Change `explicitStyle(node)` to return `Option.Option<PlainSerialization>` with all fields `readonly`, and construct `PlainRule` and `PlainAlternative` immutably via conditional spreads (keeping `nested` and `nestedItem` paired in one expression).
     - Replace recursive `factsOf(walk, schema, depth)` with `scalarFactsOf(flat)` + `partFactsOf(ctx, flat): Effect.Effect<PartFacts>` where `PartFacts = ScalarFacts & { readonly items: Option.Option<ScalarFacts> }`.
   - **Deletes:** `depth: 0 | 1`, `BuildAll`, `toNested`, dead `PlainNested.serialization`, `withNesting`, `Struct.keys(given).length > 0`, wasted `originOf`/`rows` work on nested parts, and `factsOf`'s `depth: number`.
   - **Bugs made impossible:** `encoding: {}` silently dropping schema properties or bypassing `ENC-16`, `honorsStyle`/`formData` ever being enabled on a nested part, `nestedItem` appearing without `nested`, and mutating shared rule structs.

> **Verdict: ADAPTED** (S-MODEL, small, P3). This is real: nestingOf decides nests by key count (packages/cli-generator/src/normalize/bodies.ts:1304-1305), while nestedEntries (bodies.ts:1201) and nestedRows (bodies.ts:1287) test `!== undefined`, so encoding: {} drops the default nested rules even though the rows claim ENC-07. Make it a one-line presence test. The proposed depth split is optional. At `packages/cli-generator/src/normalize/bodies.ts:1304`.

5. **Eliminate the O(P²) `memberSchema` scan and flat-array index slicing (`packages/cli-generator/src/normalize/bodies.ts`: `Members`, `membersOf`, `memberSchema`, `NestedEntry`, `nestedEntries`, `nestingOf`, `unknownKeys`, `propertyInputs`, `PartInputs`)**
   > **Status:** fixed 7fdb52a3 — PartInputs carries properties, prefix and item apart, and nestingOf builds a nested level's rules, then its item rule; Members.properties is an ordered Map, and memberSchema (a2301e34) and NestedEntry (a37d2e6b) are deleted
   - **Why it matters:**
     - **Performance bug (O(P²) nested encoding normalization):** `nestedEntries` iterates `members.properties` (`[name, schema]` pairs), throws `schema` away when creating `NestedEntry`, and then `nestingOf` calls `memberSchema(children, entry.target)` which runs an O(P) `Arr.findFirst(members.properties, ...)` for every property.
     - Because `Members.properties` is an array of tuples instead of an insertion-ordered `ReadonlyMap`, `membersOf` allocates a separate `seen` `Set`, and both `nestedEntries` and `unknownKeys` allocate fresh `new Set(Arr.map(members.properties, ([name]) => name))` copies on every call.
     - Violates SKILL.md #7 (coordinates that delete special cases): both `nestingOf` (`buildAll(ctx, [...inputs, ...itemInput])` followed by `rules[inputs.length]` and `rules.slice(0, inputs.length)`) and `PartInputs` (`inputs: readonly RuleInput[]` + `prefixCount: number` offset) erase three distinct rule groups into a flat array and recover them with index arithmetic.
   - **Concrete change:**
     - Store `Members.properties` as `ReadonlyMap<string, CanonicalKey>` (JS `Map` preserves document insertion order and gives O(1) `.has`/`.get`).
     - Carry `readonly schema: CanonicalKey | undefined` directly in `nestedEntries` (returning `Result.Result<readonly NestedInput[], BlockingRefusal>` — `schema` from `members.properties`, `undefined` for undeclared keys, `members.prefixItems[index]` for `positionalEntries`), and share one `propertyEntries(parent, byName, properties)` helper between `nestedEntries` and `propertyInputs`.
     - In `nestingOf`, build `inputs` via `buildNestedAll`, then if `Ok` and `node.itemEncoding !== undefined`, build the single item rule via `buildNestedRule`.
     - Replace `PartInputs` with structured fields:
       ```ts
       interface PartInputs {
       	readonly item: Option.Option<TopLevelInput>
       	readonly prefix: readonly TopLevelInput[]
       	readonly properties: readonly TopLevelInput[]
       }
       ```
   - **Deletes:** `memberSchema`, `NestedEntry` (and its mapping step in `nestingOf`), three `Set` allocations (`seen` in `membersOf`, `declared` in `nestedEntries` and `unknownKeys`), `PartInputs.prefixCount`, and `rules[inputs.length]` / `rules.slice(0, inputs.length)`.
   - **Bugs made impossible:** O(P²) slowdown on wide multipart schemas, and off-by-one slicing errors between property rules, `prefixEncoding` rules, and `itemEncoding`.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). memberSchema scans Members linearly for each target (packages/cli-generator/src/normalize/bodies.ts:550), which is O(P^2) per object, and callers slice by index. Store Members as an ordered Map keyed by name. At `packages/cli-generator/src/normalize/bodies.ts:550`.

6. **Replace `TransferResult`'s three optional fields with a 4-arm `Transfer` tagged enum (`packages/cli-generator/src/normalize/bodies.ts`: `TransferResult`, `noTransfer`, `base64Transfer`, `declaredTransfer`, `transferOf`)**
   > **Status:** fixed a37d2e6b — Transfer is Base64 | Raw | Refused; TransferResult, noTransfer and base64Transfer are deleted
   - **Why it matters:**
     - Violates SKILL.md #1 and #6: `TransferResult` has `{ encoding: "base64" | undefined; finding: Finding | undefined; row: RowId | undefined }` (8 combinations for 4 real states), and `declaredTransfer` returns `TransferResult | undefined` (using both `undefined` and `noTransfer` to mean "none").
     - In `transferOf`, `${found.row}/nested-transfer-encoding` interpolates `found.row` whose TypeScript type is `RowId | undefined` because `found.encoding !== undefined` does not narrow `found.row`, leaving `"undefined/nested-transfer-encoding"` representable.
   - **Concrete change:**
     ```ts
     type Transfer = Data.TaggedEnum<{
     	None: {}
     	Identity: { readonly row: "ENC-37" }
     	Base64: { readonly row: "ENC-37" | "ENC-38" }
     	Refused: { readonly cause: BlockingRefusal }
     }>
     ```
     - `declaredTransfer(line, label, facts): Transfer` returns `Transfer.None()` when absent.
     - `transferOf(line, label, facts)` checks `

> **Verdict: ACCEPTED** (S-MODEL, small, P4). TransferResult carries three independent optionals (packages/cli-generator/src/normalize/bodies.ts:1362), so `${found.row}` interpolates a RowId|undefined (bodies.ts:1449). A tagged Transfer union removes the impossible states. At `packages/cli-generator/src/normalize/bodies.ts:1362`.
