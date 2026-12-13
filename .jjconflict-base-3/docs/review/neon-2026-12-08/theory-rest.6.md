# Neon review: analysis: theory, families, upkeep and the schema analysis (call 6 of 6)

Call `theory-rest.6`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/analysis/schema.ts (lines 2031 to 2162; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Unchecked `base.owned` vs `role.base` mismatch, triple source of truth for `owned` in `"role"` mode, and module-global nested `WeakMap` side table — `packages/engine/src/analysis/schema.ts`: `checkedRoleOver`, `roleReadings`, `CheckedSchema` constructor calls (lines 2138, 2143–2162)**
   - **Why it matters:** Violates *make illegal states unrepresentable* and *one source of truth*, and allows a real silent-corruption bug. `checkedRoleOver`'s contract requires `base` to be a reading of `role.base`, yet neither `checkedRoleOver` nor `new CheckedSchema(role.base, { kind: "role", role, base, writes: roleWrites(role, base) })` checks `base.owned === role.base`. Because `CheckedSchema` takes `owned` separately from the mode union, `"role"` mode carries three independent handles to the base schema (`owned`, `role.base`, `base.owned`) that can disagree. Passing a `base` from another schema or installation level silently builds a split-brain `CheckedSchema<RoleWorld>` (`this.owned === role.base` while `base` and `writes` come from `base.owned`) and caches that corrupted reading in `roleReadings`. Separately, `roleReadings` is a module-global mutable `WeakMap<CheckedSchema, WeakMap<OwnedRole, ...>>` standing in for a field on the reality world of `CheckedSchema`, and lines 2152–2153 execute `roleReadings.set(base, over)` unconditionally on every cache hit.
   - **Concrete change:** Fold `owned` into the `"reality"` arm of `CheckedSchema`'s constructor mode so `"role"` mode derives `this.owned` exclusively from `base.owned`, move the role cache directly onto the reality world state of `CheckedSchema`, and fail with an internal compiler error at `checkedRoleOver` if `base.owned !== role.base`:
     ```ts
     type SchemaMode =
     	| {
     			readonly kind: "reality"
     			readonly owned: Owned
     			readonly served: ReadonlySet<QueryDesc>
     			readonly reading: RealityReading
     	  }
     	| {
     			readonly kind: "role"
     			readonly role: OwnedRole
     			readonly base: CheckedSchema
     			readonly writes: RoleWrites
     	  }
     ```
     Hold `readonly roles = new WeakMap<OwnedRole, Result.Result<CheckedSchema<RoleWorld>, CompileError>>()` on the reality state (absent from `RoleWorld`), and rewrite `checkedRoleOver`:
     ```ts
     export const checkedRoleOver = (
     	role: OwnedRole,
     	base: CheckedSchema
     ): Result.Result<CheckedSchema<RoleWorld>, CompileError> => {
     	if (base.owned !== role.base) {
     		throw new InternalError("checkedRoleOver: base reading does not match role.base")
     	}
     	const known = base.roleCache.get(role)
     	if (known !== undefined) {
     		return known
     	}
     	const read = catchRefusal(
     		() => new CheckedSchema({ kind: "role", role, base, writes: roleWrites(role, base) })
     	)
     	base.roleCache.set(role, read)
     	return read
     }
     ```
   - **What it deletes & prevents:** Deletes the module-global `roleReadings` double-`WeakMap`, the `?? new WeakMap()` fallback, the unconditional `.set()` mutation on every hit, and the redundant `owned` constructor parameter in `"role"` mode. Makes split-brain `CheckedSchema<RoleWorld>` instances (`this.owned !== base.owned`) unrepresentable and turns mismatched `(role, base)` pairings into an immediate ICE instead of cached cross-schema corruption.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). roleReadings (analysis/schema.ts:2139-2162) is a module-level cache of a derived fact, which CONTRIBUTING.md:432-438 forbids. Hold the role readings on the base CheckedSchema (a private Map keyed by OwnedRole), defect when base.owned !== role.base, and drop the unconditional roleReadings.set on every hit (schema.ts:2152-2153). Every caller passes a reading of role.base today (physical/ddl/roles.ts:254, program/workload/compile.ts:396, 430, 1066), so the check is a guard, not a fix. At `packages/engine/src/analysis/schema.ts:2139`.

> **Status:** fixed 298c320b — the role readings are the base's own: CheckedSchema `roleOver(role)` holds them in the schema's private #roles WeakMap, set once on a miss, and the module-level roleReadings and checkedRoleOver are deleted. The guard is not `base.owned !== role.base`: a role is read over a reading of any level of its base (a level read within its installation), so that identity would refuse correct readings; roleOver defects on a role over no level of the schema it is read over (schema/own.ts isOwnedLevelOf, which admittedSettings' inline level comparison now reads too).

2. **Duplicate domain-collision logic, `Object.prototype` lookup hazard, and repeated serialization of schema domains — `packages/engine/src/analysis/schema.ts`: `CheckedSchema.queryFieldType` (lines 2050–2078)**
   - **Why it matters:** Violates *one implementation per concept*, *parse once at construction*, and exposes a real crash bug on valid PostgreSQL identifiers. `this.owned.domains[d.name]` indexes a plain `Record` (note line 2093 uses `Object.fromEntries(...)`, which is `Object.prototype`-backed) with a user-supplied domain name: unless `Owned.domains` is guaranteed null-prototype, a query declaring a domain with a valid lowercase identifier like `"constructor"` (or `"toString"`, `"valueOf"`) hits `Object.prototype` (`declared !== undefined`), reads `declared.desc` as `undefined`, and crashes inside `unwrap(descText(declared.desc))`. Even for normal names, lines 2064–2074 re-implement `DeclarationTable.declare`'s exact `text`-comparison and `DuplicateIdentity` refusal for schema domains, and recompute `unwrap(descText(declared.desc))` on every single query field referencing a schema domain despite `this.owned.domains` being immutable once `CheckedSchema` is built.
   - **Concrete change:** Precompute the schema's owned domains once in `CheckedSchema`'s constructor as a `ReadonlyMap<string, { readonly text: string; readonly loc: SourceLoc }>`, and give `DeclarationTable` a read-only base layer over that map (checked first in `declare(...)` using the single `text`-equality and `DuplicateIdentity` path without mutating the query-local map when an identical base declaration exists):
     ```ts
     // Built once in CheckedSchema constructor:
     readonly domainDeclarations: ReadonlyMap<string, { readonly text: string; readonly loc: SourceLoc }>

     // In queryFieldType (lines 2063–2075 collapse to):
     declarations.declare("domain", d.name, { text, loc })
     ```
     (Construct `DeclarationTable` with `base: schema.domainDeclarations` when starting a query compile.)
   - **What it deletes & prevents:** Deletes the entire `this.owned.domains[d.name]` lookup, the manual `DuplicateIdentity` branch (lines 2064–2074), and the per-field recomputation of `unwrap(descText(declared.desc))`. Makes `Object.prototype` key collisions unrepresentable by type (`ReadonlyMap`) and eliminates drift between schema-domain and query-domain `DuplicateIdentity` checks.

> **Verdict: ADAPTED** (S-MODEL, small, P3). The prototype hazard is real: Owned.domains is a plain {} record (schema/own.ts:2686-2693) indexed by a query-supplied name (analysis/schema.ts:2064), so a query declaring a domain named e.g. constructor or toString finds Object.prototype's member, reads its desc as undefined and is refused or crashes instead of declaring the domain. CONTRIBUTING.md:389-393 requires Object.hasOwn or a null-prototype record: build Owned's name-keyed records null-prototype at own.ts:2687, which also covers physical/ddl/domains.ts:1070, 1135 and schema/field-desc.ts:34. The DeclarationTable base layer and precomputed texts are optional. At `packages/engine/src/analysis/schema.ts:2064`.

> **Status:** fixed 298c320b, bddd0860 — a query's DeclarationTable starts with the schema's domains, their texts read once by ownership (298c320b), so queryFieldType has no record lookup, unwrap or DuplicateIdentity of its own; and Owned.domains and Owned.variants are records of no prototype (bddd0860), so physical/ddl/domains.ts outsideDomains no longer reads Object.prototype's `constructor` as the base's domain: test/unit/served/domains declares a context field's domain named `constructor`, which main refused as a malformed description.

3. **Redundant `DerivedAnalysis` wrapper, dual representation (`relations` + `order`), `Object.prototype` lookup bug, and uncached per-call allocation — `packages/engine/src/analysis/schema.ts`: `DerivedAnalysis`, `derivedAnalysis` (lines 2084–2095)**
   - **Why it matters:** Violates *one source of truth*, *no redundant representations*, and *performance regressions are bugs*, and introduces an `Object.prototype` collision bug. `DerivedAnalysis` adds nothing that `CheckedSchema` does not already hold (`schema`, `order: schema.derived`, and a name index over `schema.derived`), yet `derivedAnalysis(schema)` rebuilds `Object.fromEntries(schema.derived.map(...))` from scratch on every call. Holding both `relations` and `order` as separate fields lets the type represent mismatched keys/entries/orders, and `Object.fromEntries` produces a prototype-backed `Record` where probing `analysis.relations["constructor"]` for a base table named `"constructor"` returns `Object.prototype.constructor` (truthy `Function`) instead of `undefined` (inconsistent with `ReadonlyMap`/`Map` used ten lines below in `storedTables` and `formsOf`).
   - **Concrete change:** Store a single insertion-ordered `ReadonlyMap<string, DerivedRelationAnalysis>` (inserted once in creation order: level then name) directly on `CheckedSchema`, and delete `DerivedAnalysis` and `derivedAnalysis`:
     ```ts
     // On CheckedSchema (populated once at construction, in creation order):
     readonly derived: ReadonlyMap<string, DerivedRelationAnalysis>
     ```
     Callers pass `CheckedSchema` directly, using `schema.derived.get(name)` for O(1) lookup and `schema.derived.values()` for creation-order traversal.
   - **What it deletes & prevents:** Deletes `export interface DerivedAnalysis`, `export const derivedAnalysis`, the O(D) array + object allocation on every call, and the second representation of the derived list. Makes `relations`/`order` divergence and `Object.prototype` collisions on relation names unrepresentable.

> **Verdict: ADAPTED** (S-MODEL, small, P4). DerivedAnalysis (analysis/schema.ts:2084-2095) only re-wraps the schema and schema.derived, and its relations record is read solely through Object.values (physical/derived/objects.ts:88), so the prototype-lookup claim does not apply. Delete the wrapper and let callers read schema.derived and schema.containments (program/schema.ts:93, laws/model/catalog.ts:64, physical/derived/objects.ts:66); a ReadonlyMap derived field is unnecessary since nothing looks one up by name. At `packages/engine/src/analysis/schema.ts:2084`.

> **Status:** fixed 737bd930 — DerivedAnalysis and derivedAnalysis are deleted; SchemaArtifacts holds the checked schema as `checked`, and every reader reads its creation-ordered `derived` and `containments`; no name-keyed copy remains.

4. **Unencoded `holding.kind === "stored"` precondition in `formsOf` — `packages/engine/src/analysis/schema.ts`: `formsOf` (lines 2103–2113)**
   - **Why it matters:** Violates *parse, don't validate* and *make illegal states unrepresentable*. `formsOf`'s doc comment states it accepts "The stored canonical relations `relations`", which the lowering substitutes as `Base` table scans, yet its parameter type is `ReadonlyArray<CanonicalRelation>` — admitting non-stored canonical relations (`holding.kind !== "stored"`, visible on line 2101). The filter proof is discarded before calling `formsOf`, so passing an unfiltered `ReadonlyArray<CanonicalRelation>` compiles cleanly and silently inserts non-stored relations into `CanonicalForms.stored` and `CanonicalForms.shapes`, causing lowering to scan tables that do not exist. `formsOf` also traverses `relations` twice and allocates two temporary `.map(...)` arrays.
   - **Concrete change:** Narrow the stored variant into an explicit type at the single filter point (without casts or type predicates) and require it in `formsOf`, populating both `stored` and `shapes` in a single pass:
     ```ts
     type StoredCanonicalRelation = Omit<CanonicalRelation, "holding"> & {
     	readonly holding: Extract<CanonicalRelation["holding"], { readonly kind: "stored" }>
     }

     // At the filter site:
     const storedCanonicals: Array<StoredCanonicalRelation> = []
     for (const c of canonicals) {
     	if (c.holding.kind === "stored") {
     		storedCanonicals.push({ ...c, holding: c.holding })
     	}
     }

     const formsOf = (relations: ReadonlyArray<StoredCanonicalRelation>): CanonicalForms => {
     	const stored = new Map<string, StoredForm>()
     	const shapes = new Set<string>()
     	for (const c of relations) {
     		stored.set(c.digest, { relation: c.subject.name, read: c.definition.read })
     		shapes.add(c.shape)
     	}
     	return { stored, shapes }
     }
     ```
   - **What it deletes & prevents:** Deletes the unverified comment-only precondition on `formsOf` and two intermediate `.map(...)` allocations. Makes passing non-stored canonical relations into `CanonicalForms` a compile-time error.

> **Verdict: REJECTED**. formsOf is module-private (analysis/schema.ts:2104, unexported) and fed only by #stored (schema.ts:1399-1405), the one filter point, so its precondition has a single producer. A narrowed StoredCanonicalRelation copy per relation adds an allocation and a parallel type for no reader, and the double map is trivial. At `packages/engine/src/analysis/schema.ts:2104`.

> **Status:** wrong — formsOf is module-private with one producer, #stored, which filters by `holding.kind === "stored"` (the verdict's REJECTED); nothing to change.

5. **Panicking `unwrap(descText(d))` on unvalidated query input before `#typeOf` — `packages/engine/src/analysis/schema.ts`: `CheckedSchema.queryFieldType` (lines 2063, 2066, 2077)**
   - **Why it matters:** Violates *parse at the boundary* and *no fallible types for infallible operations / no panicking unwraps on untrusted input*. `unwrap(descText(d))` takes no `loc`, so it cannot produce a located `CompileError`. Yet line 2063 runs it on `d` inside an unchecked query `FieldDesc` *before* `this.#typeOf(desc, loc, patterns)` validates `desc`. Either (a) `descText` can genuinely fail on a malformed `FieldDesc`, in which case a malformed query domain descriptor panics via `unwrap` instead of refusing a located `CompileError`, or (b) `descText` can never fail on any `FieldDesc`, in which case its fallible return type represents an impossible failure state and forces `unwrap(...)` at every caller.
   - **Concrete change:**
     - If `descText` is total over `FieldDesc`, change its return type to `string` and delete every `unwrap(descText(...))` call.
     - If `descText` can legitimately fail on malformed descriptors, validate `desc` with `this.#typeOf(desc, loc, patterns)` (and reject `isInstantDesc`) *before* calling `descText`, and convert any `descText` failure into a located refusal via `refuseWith(..., loc)` instead of `unwrap`.
   - **What it deletes & prevents:** Deletes `unwrap(...)` calls in `queryFieldType` (lines 2063, 2066) and eliminates uncaught panics on malformed query domain descriptors.

> **Verdict: REJECTED**. unwrap is no panic: it throws the CompileError as a Refusal that the compile's catchRefusal returns (core/canonical.ts:287-299). descText is the one canonical encoder over unknown (ir/desc.ts:4883), and a query's descriptors are decoded at the protocol boundary before queryFieldType reads them, so its failure arm is a refusal, not a crash. At `packages/engine/src/analysis/schema.ts:2063`.

> **Status:** fixed with 298c320b — the verdict holds that unwrap is a refusal, not a panic, but the read it guards is gone anyway: theory-rest.6 #2's fix reads each schema domain's descriptor text once, at ownership (schema/own.ts OwnedDeclaredDomain `text`), into the DeclarationTable a query's checker starts with, so queryFieldType encodes only the domain descriptors the query's own fields carry, and refuses one with no canonical text as MalformedDescription at the field's location rather than through the unwrap, which had none.

6. **Stateless boolean wrapper `CheckedSchema.admits` discarding proof — `packages/engine/src/analysis/schema.ts`: `CheckedSchema.admits` (lines 2035–2043)**
   - **Why it matters:** Violates *parse, don't validate* and creates spurious coupling to `CheckedSchema`. `admits` never reads `this` — all four arguments (`value`, `type`, `patterns`, `meeting`) are passed in and forwarded directly to `admitLiteral(value, type, { kind: "refinements", patterns }, meeting).ok`. Keeping it as an instance method forces callers to thread a `CheckedSchema` instance for a pure function over `(value, type, patterns, meeting)`, and collapsing `admitLiteral`'s judged result (line 2031: `judged.ok ? judged.value : ...`) into a bare `boolean` discards both the refined literal value and the structured refusal reason, forcing callers that need either to run `admitLiteral` a second time.
   - **Concrete change:** Delete `CheckedSchema.prototype.admits`. Callers that need the parsed literal or error call `admitLiteral(value, type, { kind: "refinements", patterns }, meeting)` directly and branch on `.ok`; pure membership checks call `admitLiteral(...).ok` without requiring a `CheckedSchema`.
   - **What it deletes & prevents:** Deletes `CheckedSchema.prototype.admits`, removes unnecessary `CheckedSchema` threading from literal-checking call sites, and prevents validate-then-reparse double work.

> **Verdict: ADAPTED** (S-MODEL, small, P4). admits (analysis/schema.ts:2036-2043) belongs to the SchemaReading interface the checker reads (check/schema.ts:117-123), so deleting it would couple the checker to analysis. The real waste is #delivers admitting twice, admits then literal (check/checker.ts:4930-4935). Replace admits with one SchemaReading method returning the admitted literal or undefined, so the boolean sites test it and #delivers compares the one admitted value. At `packages/engine/src/analysis/schema.ts:2036`.

> **Status:** fixed bddd0860 — SchemaReading's `admits` is `admitted`, returning the TypedLiteral admitted or undefined: the boolean sites test it, and #delivers compares the one admitted value where it admitted and then typed the literal a second time.
