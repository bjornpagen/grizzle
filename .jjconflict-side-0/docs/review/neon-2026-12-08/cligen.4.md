# Neon review: the CLI generator (call 4 of 4)

Call `cligen.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/cli-generator/src/normalize/bodies.ts (lines 1949 to 3081; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Property-order bug in `formParts` and duplicate implementations of design 8.5 rules 2, 3, and 11 (`packages/cli-generator/src/normalize/bodies.ts`: `formParts`, `partStyles`, `PartStyles`)**
   > **Status:** fixed 7fdb52a3 — settleParts states design 8.5 rules 2, 3 and 11 once for form, multipart and querystring parts, reading every part's PartOutcome (Accepted, Dropping, Refusable), so each refusal is reported whatever the part order; partStyles, PartStyles, unsupportedPartStyleCode and formParts' fields flag are deleted
   - **Why it matters:** Both `formParts` (with `fields === true`) and `partStyles` implement the same contract (design 8.5 rules 2, 3, and 11: optional refused fields stay at `field` scope; any required refused field drops the alternative with every entry's dropping refusals). `formParts` violates its own contract by early-returning `refusedFormParts(findings)` on the first required refusing property (`if (isRequired(requirement, input.target.name)) return refusedFormParts(findings)`). Consequently, `{ opt: <refused>, req: <refused> }` emits both refusals, `{ req: <refused>, opt: <refused> }` silently drops `opt`'s refusal, `{ req1: <refused>, req2: <refused> }` silently drops `req2`, and notices on properties after `req` appear or disappear depending on property order. Meanwhile, the same rule is written twice with poor representations: `formParts` mixes body mode and querystring fail-fast mode behind `fields: boolean`, re-checks `input.target.kind !== "property"` on the output of `propertyInputs`, caches `let requirement`, tracks dropping findings in an object-identity `Map<Finding, ...>`, and runs a second pass to rewrite them; `partStyles` uses `PartStyles { drops: boolean; findings; refusedFields }` (where `refusedFields` is always `[]` when `drops: true`) and reconstructs property names by string-matching `finding.code === unsupportedPartStyleCode` and reverse-looking up `keyOf(finding.at)`.
   - **Concrete change:** Split `formParts` into `bodyFormParts` and a small fail-fast `querystringFormParts` (for `formContentRules`), narrow `propertyInputs` to return `Result.Result<readonly PropertyRuleInput[], Finding>` (fixing `target: { readonly kind: "property"; readonly name: WireName }`), and introduce one shared settlement function used by both `bodyFormParts` and `multipartParts`:
     ```ts
     type PropertyOutcome =
     	| { readonly _tag: "Accepted"; readonly rule: EncodingRule; readonly findings: readonly Finding[] }
     	| { readonly _tag: "FieldRefused"; readonly at: CanonicalKey; readonly name: WireName; readonly findings: readonly Finding[] }
     	| { readonly _tag: "DropAlternative"; readonly findings: readonly Finding[] }

     type SettledProperties =
     	| { readonly _tag: "Dropped"; readonly findings: readonly Finding[] }
     	| {
     			readonly _tag: "Kept"
     			readonly encoding: readonly EncodingRule[]
     			readonly findings: readonly Finding[]
     			readonly refusedFields: readonly WireName[]
     	  }

     const settleBodyProperties = (
     	walk: Walk,
     	schema: CanonicalKey | undefined,
     	outcomes: readonly PropertyOutcome[]
     ): Effect.Effect<SettledProperties>
     ```
     `bodyFormParts` evaluates every property into a `PropertyOutcome` (`Accepted` or `FieldRefused`) and passes the array to `settleBodyProperties`, which checks `DropAlternative` or any required `FieldRefused` once over the whole list; if dropping, it emits all non-author-choice findings with every refusal marked dropping, and if keeping, it returns only `Accepted` rules and converts each `FieldRefused` property's refusals to `fieldRefusal(o.at, f, o.name)` with `refusedFields` containing each refused `name` exactly once.
   - **Deletes & bugs prevented:** Deletes `partStyles`, `PartStyles`, `fields: boolean`, the `Map<Finding, ...>` object-identity side-table, the `let requirement` mutable cache, the `input.target.kind !== "property"` guard, and the `keyOf(finding.at)` / `unsupportedPartStyleCode` string reverse-lookup. Makes property-order-dependent diagnostic drops, duplicate `refusedFields`, and drift between multipart and form field-refusal rules impossible.

> **Verdict: ADAPTED** (S-MODEL, small, P4). formParts returns on the first required-part refusal (packages/cli-generator/src/normalize/bodies.ts:2537-2600), which matches buildAll's fail-fast. Later diagnostics are left out, but the output is never wrong. The worthwhile part is a single settlement over all property outcomes, shared with partStyles (bodies.ts:2072), so the rules 2/3/11 logic exists once. At `packages/cli-generator/src/normalize/bodies.ts:2537`.

2. **Flat `PartInputs` array with magic-offset slicing and `encoding`/`refusedFields` disjointness bug (`packages/cli-generator/src/normalize/bodies.ts`: `partInputs`, `PartInputs`, `multipartParts`)**
   > **Status:** fixed 7fdb52a3 — PartInputs carries properties, prefix and item apart (prefixCount and the slices are deleted), and a part refused at field scope (ENC-40) keeps no rule in alternative.encoding, only its name in refusedFields
   - **Why it matters:** `partInputs` flattens three distinct sections (`properties`, `positions`, `remaining`) into one `inputs: readonly RuleInput[]` array plus a bare integer `prefixCount`. After `buildAll(ctx, inputs)`, `multipartParts` slices `built.rules` back apart using `const propertyCount = members.properties.length` (from `members`, not even from `partInputs`) and `prefixCount` (`built.rules.slice(0, propertyCount)`, `positioned.slice(0, prefixCount)`, `positioned[prefixCount]`). That creates a bug in both cases when an optional named part receives `ENC-40`: if `buildAll` retains a rule for that part, `multipartParts` emits an `EncodingRule` in `alternative.encoding` for a field it also lists in `alternative.refusedFields` (contradicting `formParts`, which omits refused fields from `encoding`); if `buildAll` omits the rule, `built.rules.slice(0, members.properties.length)` silently shifts `prefixEncoding` entries into `encoding` and `itemEncoding` into `prefixEncoding`.
   - **Concrete change:** Make `PartInputs` preserve its three sections explicitly:
     ```ts
     interface PartInputs {
     	readonly properties: readonly PropertyRuleInput[]
     	readonly prefix: readonly RuleInput[]
     	readonly item: Option.Option<RuleInput>
     }
     ```
     Evaluate `properties` into `readonly PropertyOutcome[]` (so `ENC-40` on a named part produces `FieldRefused` while hard refusals produce `DropAlternative`), evaluate `prefix` and `item` separately as positional rules, and pass the property outcomes to `settleBodyProperties` from #1.
   - **Deletes & bugs prevented:** Deletes `prefixCount`, `const propertyCount = members.properties.length`, and all three slices (`built.rules.slice(0, propertyCount)`, `built.rules.slice(propertyCount)`, `positioned.slice(0, prefixCount)`, `positioned[prefixCount]`). Makes cross-section index corruption and emitting an `EncodingRule` for a field in `refusedFields` unrepresentable.

> **Verdict: ADAPTED** (S-MODEL, small, P4). The bugs claimed are false. buildAll returns early on refusal (packages/cli-generator/src/normalize/bodies.ts:2177-2179), so rules align 1:1. The ENC-40 rule is kept on purpose so the names plan gives it no flag (~bodies.ts:1600), and propertyInputs yields one input per property (bodies.ts:1914). Carrying the sections as named fields instead of offsets (bodies.ts:1955) is still clearer. At `packages/cli-generator/src/normalize/bodies.ts:1955`.

3. **`normalizeAlternative` runs `partsOf` before `appliesDynamicKeyword`, leaking Stage-5 refusals and wasting work (`packages/cli-generator/src/normalize/bodies.ts`: `normalizeAlternative`)**
   > **Status:** fixed 951de0bc — normalizeAlternative asks appliesDynamicKeyword of schemaSitesOf's SchemaSites before partsOf, so a dynamic body schema's alternative stops before its parts are read; alternativeRows and the schema keys read the same SchemaSites
   - **Why it matters:** `normalizeAlternative` evaluates `partsOf(ctx, media, base, codec)` and returns `stopAlternative(anchorDrops(home, parts.findings))` if `parts.refused`, and only *after* that checks `appliesDynamicKeyword` and returns `stopAlternative([])`. On an alternative whose `schema` or `itemSchema` uses a dynamic keyword (already refused by Stage 3), when `parts.refused === false` all `partsOf` work and findings are thrown away; when `parts.refused === true` (e.g. a `form` or `multipart` body whose dynamic-keyword schema triggers `arrayFormData`, `unnamedParts`, `unknownKeys`, or a rule refusal), `parts.findings` leak out instead of stopping silently like every other codec. Additionally, `node.schema !== undefined && !opaque`, `node.itemSchema !== undefined && !opaque`, and `childKey(home, "schema" | "itemSchema")` are each computed three times.
   - **Concrete change:** Immediately after `readMedia`, compute the active schema sites once and check `appliesDynamicKeyword` before `partsOf`:
     ```ts
     const schemaSite = codec !== "xml" && node.schema !== undefined ? childKey(home, "schema") : undefined
     const itemSchemaSite = codec !== "xml" && node.itemSchema !== undefined ? childKey(home, "itemSchema") : undefined
     if (
     	(schemaSite !== undefined && appliesDynamicKeyword(resolution, schemaSite)) ||
     	(itemSchemaSite !== undefined && appliesDynamicKeyword(resolution, itemSchemaSite))
     ) {
     	return stopAlternative([])
     }
     const parts = yield* partsOf(ctx, media, base, codec)
     ```
     Reuse `schemaSite` and `itemSchemaSite` directly for `alternativeRows` and `schemaKeyAt`.
   - **Deletes & bugs prevented:** Deletes the `schemaSites` array allocation, two duplicate `node.schema !== undefined && !opaque` / `node.itemSchema !== undefined && !opaque` checks, and duplicate `childKey` calls. Eliminates spurious follow-on Stage-5 refusals and wasted normalization work on dynamic-keyword alternatives.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). normalizeAlternative calls partsOf and returns its findings on refusal (packages/cli-generator/src/normalize/bodies.ts:2638-2641) before the appliesDynamicKeyword check (bodies.ts:2652). A form or multipart alternative already refused by Stage 3 therefore leaks extra Stage-5 refusals, and the work is wasted otherwise. Check dynamic keywords first and compute the schema sites once. At `packages/cli-generator/src/normalize/bodies.ts:2638`.

4. **Multi-document mapping bug, quadratic $O(|T|\cdot|M|)$ join, repeated $O(|A|\cdot|C|)$ schema scan, and parse-don't-validate violations in discriminator hinting (`packages/cli-generator/src/normalize/bodies.ts`: `hintDiscriminators`, `hintAt`, `entrySchemas`, `discriminatorObject`, `listedKeyword`)**
   > **Status:** fixed 7be785c3 — mappingTarget resolves a mapping value against the base of the discriminator's document into any document of the set (Resolution.bases, resources); check and the hint share it; labels grouped once by settled target; Resolution.componentSchemas replaces entrySchemas; mapping read as `Record<string, string>`; listedComposition keeps its members
   - **Why it matters:**
     - **Multi-document bug:** `hintAt` resolves `oneOf`/`anyOf` branch targets relative to `root.document` (`childKey(root, listed, String(index))`), but resolves `discriminator.mapping` entries via `implicitComponent(resolution, "schemas", value)` without passing `root.document`. When a request body references a discriminated schema in a secondary document of the document set, fragment/relative mapping targets (e.g. `#/components/schemas/Dog` or `./dog.yaml`) cannot resolve against `root.document` and silently fail to match `targets`.
     - **Quadratic hot path:** `hintAt` builds `mapped` as a flat tuple array and linearly scans all of `mapped` inside `Arr.map(targets, ...)` (`Arr.flatMap(mapped, ([at, label]) => (at === key ? [label] : []))`), taking $O(|T|\cdot|M|)$ time per alternative.
     - **Repeated full-spec work:** `hintAt` calls `entrySchemas(resolution)` (parsing `resolution.value.components.schemas` and formatting a JSON Pointer for every component schema in the entire document) and builds `names = new Map(...)` on every discriminated alternative of every request body — $O(|A|\cdot|C|)$ across a spec.
     - **Parse, don't validate + dead fallback:** `discriminatorObject` reads `mapping` with `Read.record(Read.string, Read.anything)`, forcing a downstream `Predicate.isString(value)` check despite Stage 2 validating `mapping` values as strings; `listedKeyword(node)` proves `(node.oneOf ?? []).length > 0` or `(node.anyOf ?? []).length > 0`, throws away the array, and forces a `node[listed] ?? []` fallback downstream.
   - **Concrete change:**
     - Cache `{ components, names }` per `Resolution` in a module-level `WeakMap<Resolution, EntrySchemaIndex>` (matching `allOfReferrers(resolution)`).
     - Parse `mapping` with `Read.record(Read.string, Read.string)` in `discriminatorObject`, and replace `listedKeyword` with:
       ```ts
       type ListedComposition = { readonly keyword: "oneOf" | "anyOf"; readonly count: number }
       const listedComposition = (node: Discriminated): Option.Option<ListedComposition>
       ```
     - Pass `root.document` when resolving URI/fragment `mapping` values (keeping bare component names mapped to `#/components/schemas/<name>` in the appropriate document) and settle `$ref` targets consistently with `targets`.
     - Group `mapping` entries into a `Map<string, string[]>` keyed by target `keyOf(key)` once in $O(|M|)$, then look up `labelsByTarget.get(key) ?? []` in $O(1)$ per branch.
   - **Deletes & bugs prevented:** Deletes the `Predicate.isString(value)` re-check, `node[listed] ?? []` fallback, per-alternative `entrySchemas`/`Map` rebuilding, and quadratic `Arr.flatMap(mapped, ...)` scan. Fixes silent mapping-label loss in multi-document specs and removes $O(|T|\cdot|M|)$ and $O(|A|\cdot|C|)$ scaling regressions.

> **Verdict: ADAPTED** (S-MODEL, small, P3). This is real but narrower than claimed. hintAt resolves mapping values through implicitComponent (packages/cli-generator/src/normalize/bodies.ts:2913-2914), and componentByUri resolves URIs against resolution.base and accepts only the entry document (packages/cli-generator/src/resolve/index.ts:1579-1600), despite its doc saying 'inside the set'. A secondary-document discriminator therefore loses labels or gets a spurious DSC-03 refusal from check/grammar.ts:302, which shares the resolver. The better change: resolve against the containing document's base, look up the result in resolution.documents, fix both callers, and precompute the entry component names on Resolution next to allOfReferrers instead of in a WeakMap. Hints never change validation (DSC-06). At `packages/cli-generator/src/resolve/index.ts:1579`.

5. **`Finding` is a flat optional-field bag instead of a discriminated union (`packages/cli-generator/src/normalize/bodies.ts`: `Finding`, `refusedFormParts`, `toDiagnostics`, `formParts`, `dropping`, `fieldRefusal`)**
   > **Status:** fixed a37d2e6b — Finding is a tagged union (AuthorChoice, ElementRefusal, FieldRefusal with its WireName, Notice) reported through reportOf; dropping and fieldRefusal are deleted
   - **Why it matters:** `Finding` combines `severity`, optional `scope` (with `undefined` meaning `"element"`, requiring `item.scope ?? "element"` in `toDiagnostics`), optional `wire`, optional `hint`, and optional `drops?: boolean`. That admits impossible states (a notice with `drops: true` or `wire`, a field refusal without `wire`, an element refusal with `wire`) and forces downstream code to recover structure via magic strings and flags: `refusedFormParts` strips author-choice notices by string-matching `!authorChoiceCodes.has(finding.code)` (a side-table `Set` that drifts if a new author-choice notice is added), `formParts` filters by `finding.drops === true`, and `dropping()` patches objects after creation.
   - **Concrete change:** Replace `Finding` with a 5-arm discriminated union whose arms carry only their own fields:
     ```ts
     type FindingBase = {
     	readonly anchor: string
     	readonly at: CanonicalKey
     	readonly code: string
     	readonly element: string
     	readonly message: string
     	readonly related?: readonly CanonicalKey[]
     }

     type Finding =
     	| (FindingBase & { readonly _tag: "Notice" })
     	| (FindingBase & { readonly _tag: "AuthorChoice" })
     	| (FindingBase & { readonly _tag: "ElementRefusal"; readonly hint?: string })
     	| (FindingBase & { readonly _tag: "DroppingRefusal"; readonly hint?: string })
     	| (FindingBase & { readonly _tag: "FieldRefusal"; readonly wire: WireName; readonly hint?: string })
     ```
     `refusedFormParts` drops `finding._tag === "AuthorChoice"` by tag; `anchorDrops` anchors `finding._tag === "DroppingRefusal"` by tag; `toDiagnostics` dispatches exhaustively on `item._tag` with a `never` check.
   - **Deletes & bugs prevented:** Deletes `authorChoiceCodes`, `drops?: boolean`, `scope?: ...` + `item.scope ?? "element"`, and `dropping()` flag-patching. Makes leaking a new author-choice notice on a refused alternative, emitting a `field`-scoped diagnostic without `wire`, or attaching `hint`/`wire`/`drops` to a notice a compile error.

> **Verdict: ADAPTED** (S-MODEL, small, P4). This duplicates cligen.3.1, so do it in that change. The authorChoiceCodes string set at refusedFormParts (packages/cli-generator/src/normalize/bodies.ts:2527) and the optional fields of Finding (bodies.ts:358) become variants of one union. At `packages/cli-generator/src/normalize/bodies.ts:358`.

6. **Duplicate `flatten()` in `isObjectBody`, 3-boolean impossible-state bag in `multipartParts`/`partInputs`, and fat `Parts` struct (`packages/cli-generator/src/normalize/bodies.ts`: `isArrayBody`, `isObjectBody`, `multipartParts`, `partInputs`, `partsOf`, `Parts`)**
   > **Status:** fixed 7fdb52a3 — multipartKindOf parses the base into MultipartKind once and PartWriter is deleted; isObjectBody and isArrayBody read one FlattenedSchema (a2301e34), and Parts is Kept | Dropped (a37d2e6b)
   - **Why it matters:**
     - `isObjectBody` calls `isArrayBody` (which runs `yield* flatten(walk, schema)`), and whenever `isArrayBody` is `false` and `members.properties.length === 0`, calls `yield* flatten(walk, schema)` a second time on the exact same schema.
     - `multipartParts` re-parses raw `base: string` five times (`base === "multipart/form-data"` x3, `base !== "multipart/form-data" && !Str.endsWith("/*")(base)`, `base === "multipart/mixed"`) and packs three interdependent booleans `{ formData, honorsStyle, mixed }` (8 states, 4 impossible: `formData` and `mixed` are mutually exclusive, and `honorsStyle` is derived from `formData && line !== "3.0"` even though `partInputs` already receives `line`).
     - `Parts` uses `refused: boolean` alongside `encoding`, `prefixEncoding`, `itemEncoding`, and `refusedFields` (all dead/

> **Verdict: ACCEPTED** (S-MODEL, small, P4). isObjectBody calls isArrayBody, which flattens the schema, then flattens the same schema again (packages/cli-generator/src/normalize/bodies.ts:2023-2060). multipartParts re-tests the base string and packs formData/honorsStyle/mixed booleans with impossible combinations (bodies.ts:2109-2170). Flatten once, and parse the base into a multipart kind union once. At `packages/cli-generator/src/normalize/bodies.ts:2043`.
