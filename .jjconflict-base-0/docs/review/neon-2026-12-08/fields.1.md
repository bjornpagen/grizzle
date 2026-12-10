# Neon review: public fields, the schema API and texts (call 1 of 4)

Call `fields.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/public/fields.ts`

## Findings (verbatim)

1. **`range` hardcodes `carrierSql.range4`, drops endpoint `env` with `bareEnv`, and re-branches on raw `width` (`packages/engine/src/public/fields.ts:range`)**
   - **Why it matters:** Real runtime and type-level bug that contradicts both `range`'s own contract ("PostgreSQL's range over the endpoint the admission core admitted, `int4range`, `int8range` or `daterange`") and the barrel's invariant ("The runtime descriptors carry their literal SQL names... so each binding has its public type by construction").
     - Line 376 passes `carrierSql.range4` unconditionally to `defineField`, and line 372 types the return as `RangeField<Infer<E>, DomainOf<E>>` without the endpoint's range SQL carrier. As a result, `range(int8)`, `range(natural)`, and `range(date)` all carry `sql = "int4range"` at both runtime and the type level (`SqlOf<typeof r>`). Passing `range(date)` or `range(int8)` into `domain(...)` propagates `base.sql = "int4range"` into `defineField` and into the predicate's `Scalar<..., B["sql"], ...>` type.
     - Line 382 passes `bareEnv` instead of propagating the endpoint's `env` (unlike `domain`, `closedId`, and `bit`, which all pass `parts.env`). Because `RangeField<Infer<E>, DomainOf<E>>` explicitly preserves domain endpoints, passing `bareEnv` silently drops any domain endpoint's schema environment.
     - Lines 378–380 re-test the raw parameter `width === undefined` and attach unparsed `width` after `rangeParts(endpoint, [width, ...extra])` already parsed it, violating "parse at the boundary; never re-validate inside" (SKILL.md #2).
   - **Concrete change:**
     - Define one closed `as const` endpoint-to-range carrier table in `#compiler/scalar/range.ts` (extending `carrierSql` with `range8: "int8range"` and `daterange: "daterange"` if absent):
       ```ts
       export const rangeSql = {
       	int4: carrierSql.range4,
       	int8: carrierSql.range8,
       	date: carrierSql.daterange
       } as const
       export type RangeSqlOf<S extends keyof typeof rangeSql> = (typeof rangeSql)[S]
       ```
     - Parameterize `RangeField<Infer<E>, DomainOf<E>, RangeSqlOf<E["sql"]>>` on its true PostgreSQL range carrier and move descriptor assembly into a single `rangeField` factory in `#compiler/scalar/range.ts` that derives `parts.sql = rangeSql[parts.endpoint.sql]`, propagates `parts.env` from `endpoint`, and uses parsed `parts.width`:
       ```ts
       export const range: RangeConstructor = <E extends RangeEndpointLike>(
       	endpoint: E & Columned<Infer<E>> & NoWriting,
       	width: RangeWidthOf<Infer<E>> | undefined,
       	...extra: ReadonlyArray<never>
       ): RangeField<Infer<E>, DomainOf<E>, RangeSqlOf<E["sql"]>> =>
       	rangeField(endpoint, [width, ...extra])
       ```
   - **What it deletes & prevents:** Deletes hardcoded `carrierSql.range4`, the `bareEnv` import (its only use in `public/fields.ts`), `rangeParts`/`rangeColumn`/`defineField` orchestration in `public/fields.ts`, and the raw `width === undefined` branch. Makes SQL-carrier lies on `int8range`/`daterange` and dropped endpoint environments unrepresentable.

> **Verdict: REJECTED**. carrierSql.range4 at public/fields.ts:408 is only the SQL tag, and scalar/registry.ts:160-162 maps range4, range8 and rangeDate alike to 'range', so no range column gets a wrong carrier. bareEnv (public/fields.ts:414) only answers roster lookups (scalar/domain.ts:39 baseEnv is the same shape), which an integer or date endpoint never makes, and the width passed is the one rangeParts just admitted (public/fields.ts:404). At `packages/engine/src/public/fields.ts:399`.

> **Status:** wrong — no descriptor got a wrong carrier, type or roster: carrierSql's range4, range8 and rangeDate are all "range", defineField derives the ScalarType from the Description, and no range endpoint holds a roster. b96cda82 refactors range all the same: scalar/range.ts rangeField admits every argument once and defines the descriptor under its endpoint's carrier and environment; rangeParts, the hardcoded range4, the raw-width re-branch and bareEnv deleted, output byte-identical.

2. **`domain<typeof key>()(...)` takes the brand key only at the type level, allowing external modules to forge domains under private keys via exported `OwnKeyOf` (`packages/engine/src/public/fields.ts:domain`, `OwnKeyOf`)**
   - **Why it matters:** Soundness and capability bug contradicting `domain`'s contract ("a unique symbol the declaring module holds ... whose values only `mintOf(key)` makes on the host and the database checks on every write"), plus accidental double-call currying.
     - Because `domain` accepts `K` solely as a type argument (`domain<typeof key>()(...)`) rather than as a runtime value (unlike `mintOf(key)`, `drawn(C, key)`, and `accumulated(C, start, key)`), and `public/fields.ts` exports `OwnKeyOf`, any outside module that imports a domain `D` (without possessing its private runtime symbol) can write:
       ```ts
       const Forged = domain<OwnKeyOf<typeof D>>()("forged", int8) // no CHECK predicate
       ```
       Every type constraint (`NoWriting`, `NotInstantBase<B>`, `UniqueKey<K>`, `KeyApart<K, B>`, `OneDomainName<NoInfer<Name>>`) passes, and `Infer<typeof Forged>` is identical to `Infer<typeof D>` (`Marked<Infer<B>, K>`). Any unconstrained database value stored in or generated as `Forged` then decodes directly into `D`'s branded host type via `hostColumn(base.column)`, bypassing both `D`'s CHECK predicate and the module-private `mintOf(key)` capability.
     - The empty first call also forces `admitDomainCall(first)`, `(...first: ReadonlyArray<never>)`, prevents runtime validation of `key` for JavaScript callers, and forces `UniqueKey<K>` and `OneDomainName<NoInfer<Name>>` onto the `base` parameter instead of `key` and `name`.
   - **Concrete change:**
     - Hard-cutover `domain` to a single call that takes the runtime `key` as its first argument (validating `typeof key === "symbol"` at the boundary and never exposing `key` as a property on the returned descriptor), and move descriptor construction into `domainField` in `#compiler/scalar/domain.ts`:
       ```ts
       export const domain: DomainConstructor = <
       	const K extends symbol,
       	const Name extends string,
       	B extends FieldBase,
       	Pr extends PredicateLike = Predicate,
       	const Proved extends ReadonlyArray<keyof Facts> = readonly []
       >(
       	key: K & UniqueKey<K>,
       	name: Name & OneDomainName<NoInfer<Name>>,
       	base: B & NoWriting & NotInstantBase<B> & KeyApart<NoInfer<K>, B>,
       	predicate:
       		| ((
       				v: Scalar<DomainOf<B>, unknown, DomainValueOrigin, B["sql"], Infer<B>>
       		  ) => Pr & Parameterless<Pr>)
       		| undefined,
       	declared: { readonly proves: Proved } | undefined,
       	...extra: ReadonlyArray<never>
       ): Domain<Name, B, K, Proved> =>
       	domainField(key, name, base, [predicate, declared, ...extra])
       ```
   - **What it deletes & prevents:** Deletes `admitDomainCall`, the outer curried thunk, `(...first: ReadonlyArray<never>)`, `hostColumn`/`defineField` plumbing in `public/fields.ts`, and the `domain<typeof key>()(...)` double call everywhere. Makes forging a domain under another module's unexported key via `OwnKeyOf` impossible without runtime possession of the symbol, and unifies `domain` with `mintOf(key)`, `drawn(C, key)`, and `accumulated(C, start, key)`.

> **Verdict: REJECTED**. The domain brand (public/fields.ts:356) is compile-time hygiene inside one program, not a capability boundary: forging it takes a deliberate type-level spelling, and the database still validates every write of the domain (public/fields.ts:239-245). The spelling is the documented public API (docs/schema.md:89, :114), so narrowing it breaks callers and buys no guarantee. At `packages/engine/src/public/fields.ts:356`.

> **Status:** fixed 13066664 — the verdict rejected it, but the key is now a value its module must hold, as mintOf(key) takes it: domain(key, name, base, predicate?, { proves? }), scalar/domain.ts domainField admitting the key (a registered symbol Refused, one that is no symbol MalformedDescription) and every other argument once; admitDomainCall, the curried thunk and its `...first`, callerDomainParts and the hostColumn/defineField plumbing deleted (consumer-facing: every `domain<typeof key>()(...)` is `domain(key, ...)`, 244 call sites and the docs restated).

3. **`variant` encodes an uninitialized `self.descriptor | undefined` state, recomputes and allocates arm metadata on every `V.arm(...)` call, and crashes with an internal invariant error on invalid handles (`packages/engine/src/public/fields.ts:variant`)**
   - **Why it matters:** Violates SKILL.md #1 (make illegal states unrepresentable), #2 (parse once at the boundary), #3 (typed/admission refusal instead of internal crash), and the performance-is-a-bug rule.
     - Lines 435, 457, and 465 create a mutable box `const self: { descriptor: VariantField<Name, C, Arms> | undefined } = { descriptor: undefined }`, mutate it after `variantField(...)`, and run `defined(self.descriptor, ...)` on every `V.make(...)` call—purely because `variantMake` takes the outer `VariantField` wrapper instead of the already-computed immutable variant metadata (`parts`, `desc`, `tagColumn`), creating an artificial cycle where none exists in the data (`tag`, `cases`, `arm`, `code`, `attribute`, and `of` already work without `self`).
     - Lines 440–450 (`V.arm(value, handle)`) re-run on *every* call: a linear scan `parts.arms.find((a) => a.handle === handle)`, `defined(...)` (throwing an internal invariant error rather than an admission-core `MalformedDescription` if a JS caller passes an unknown handle), `variantDesc(parts)`, and `Object.freeze(Object.fromEntries(arm.fields))`. It also passes both `arm.fields` and its derived record `carriers` to `armRows`—two representations of the same field map.
     - Lines 425–427 expose a half-parsed `unchecked` intermediate object and a dead `const stated: Arms = arms` alias while manually orchestrating 13 internal functions across 5 compiler modules inside the public barrel.
   - **Concrete change:**
     - Move variant construction into one `makeVariant` factory in `#compiler/schema/variant.ts` that parses `(name, roster, arms, checks, extra)` in one pass into an immutable `VariantCore`:
       ```ts
       interface PreparedArm {
       	readonly handle: string
       	readonly fields: ReadonlyArray<readonly [string, Described]>
       	readonly carriers: Readonly<Record<string, Described>>
       }
       interface VariantCore {
       	readonly name: string
       	readonly desc: Description
       	readonly tagColumn: Column<string>
       	readonly armsByHandle: ReadonlyMap<string, PreparedArm>
       	readonly armLabel: string
       	readonly parts: VariantParts
       }
       ```
     - Change `variantMake` to take `VariantCore` (or the variant `Description` + `parts`) directly instead of `VariantField`, breaking the cycle completely.
     - Have `V.arm(value, handle)` perform a single O(1) `core.armsByHandle.get(handle)` lookup (refusing an unknown JS handle with `MalformedDescription`) and pass precomputed `core.desc` and `arm` (or eliminate the redundant `carriers` parameter from `armRows`).
     - Bind `variant` in `public/fields.ts` as a thin typed wrapper delegating to `makeVariant`.
   - **What it deletes & prevents:** Deletes the mutable `self` box, `self.descriptor = descriptor`, both `defined(...)` calls and the entire `import { defined }` from `public/fields.ts`, the `unchecked` intermediate object, `stated`, per-call `Object.freeze(Object.fromEntries(...))`, per-call `variantDesc(parts)`, per-call `parts.arms.find(...)`, and 12 internal imports from `public/fields.ts`. Makes uninitialized-descriptor reads unrepresentable and removes per-call O(arms + fields) scanning/allocation from `V.arm`.

> **Verdict: ADAPTED** (S-MODEL, small, P4). variant keeps its descriptor in a mutable box that make reads through defined() (public/fields.ts:494, :516-517). arm() scans parts.arms and rebuilds the carriers on every call, and a JavaScript caller's unknown handle hits defined() (:500-503), an invariant crash, not a refusal. Better: build one carrier map per arm, keyed by handle, at construction; refuse an unknown handle as MalformedDescription; and have variantField take a members factory that receives the made descriptor, so the box goes away. At `packages/engine/src/public/fields.ts:469`.

> **Status:** fixed 12fc53be — schema/variant.ts variantField admits every argument once and defines the descriptor through scalar/registry.ts defineFieldWith, whose members factory receives the descriptor's forms, so make types its value by them and the `self` box and both defined() calls are gone; one map of the admitted arms by handle serves V.arm, the spellings and cases, a handle no arm holds refused as MalformedDescription at `variant X.arm`; armRows takes the admitted arm, its `carriers` parameter deleted; the checks and the cases read the arms the admission read, not the caller's record again (variant-subset.test.ts, red at the parent); public/fields.ts variant is a one-line binding.

4. **`closedId` and `variant` duplicate roster-subset `codeColumn` assembly using unchecked type predicates, a guaranteed-false O(N) scan in `holdsEvery`, and missed handle-array sharing in total `variant`s (`packages/engine/src/public/fields.ts:closedId`, `variant`)**
   - **Why it matters:** Violates "one implementation per concept", "parse, don't validate", and the repository's "no lying type predicates" rule (SKILL.md), while adding avoidable O(N) work and allocations.
     - Both `closedId` (lines 391–409) and `variant` (lines 428–433) discard handle types inside `closedIdOf`/`readArms` (`ReadonlyArray<string>`) and reconstruct `Column<H>` in `public/fields.ts` via `new Set<string>(...)`, an unchecked type predicate `holds` (`handle is SubsetHandles<C, Subset>` / `handle is ArmHandles<C, Arms>`), and `roster.handles.filter(holds)`.
     - In `closedId`, `holdsEvery` (`only === undefined || handles.every(holds)`) exists solely as a type-predicate coercion because checking `only === undefined` does not narrow the generic `Subset` parameter. As its own doc comment admits ("at once where it holds no subset (`readSubset`), and never where it holds one, which leaves some handle out"), whenever `only !== undefined`, `handles.every(holds)` is guaranteed to return `false`—running a wasted O(N) scan over `roster.handles` immediately before `roster.handles.filter(holds)` scans it again.
     - In `variant`, there is no full-roster sharing path at all: even when arms cover every handle of `roster` (the standard total sum), it allocates `parts.arms.map(...)`, `new Set<string>(...)`, and a full copy `roster.handles.filter(holds)`, violating the zero-cost-unless-restricted invariant documented on `closedId` (lines 386–388).
   - **Concrete change:**
     - Consolidate subset column construction into one helper in `#compiler/core/decoder.ts` (the single decoder boundary already owning `codeColumn`, `bitsColumn`, and `hostColumn`):
       ```ts
       export const subsetCodeColumn = <H extends string>(
       	closed: ClosedRelationName,
       	rosterHandles: ReadonlyArray<string>,
       	allowed: ReadonlyArray<string> | undefined
       ): Column<H> => {
       	if (allowed === undefined || allowed.length === rosterHandles.length) {
       		return codeColumn<H>(closed, rosterHandles)
       	}
       	const kept = new Set(allowed)
       	return codeColumn<H>(closed, rosterHandles.filter((h) => kept.has(h)))
       }
       ```
       (If `codeColumn` matches decoded handles by name rather than requiring roster order, pass `allowed` directly when `allowed.length < rosterHandles.length` to drop the `Set` and O(|roster|) filter altogether, reducing restricted-subset construction to O(|subset|).)
   - **What it deletes & prevents:** Deletes both `holds` unchecked type predicates, `holdsEvery`, the dead `handles.every(holds)` scan, and both duplicated `Set` + `.filter` blocks in `public/fields.ts`, while giving total `variant`s the same zero-allocation handle sharing as unrestricted `closedId`s.

> **Verdict: REJECTED**. holds and holdsEvery (public/fields.ts:435-443) run once per field build, are sound membership tests, and holdsEvery is how the generic handles narrow to SubsetHandles without a cast. An unrestricted closed id shares the roster's own handle array (:451). variant's tag-column filter (:487-490) is the same one-off build-time work, so there is no defect and no measurable cost. At `packages/engine/src/public/fields.ts:424`.

> **Status:** fixed 12fc53be — the verdict rejected it, but closedId and variant built their column from the caller's `roster.handles` after the admission had read them, so a look-alike roster's getter delivered handles no admission read (descriptors.test.ts, red at the parent). scalar/closed-id.ts closedIdField and schema/variant.ts variantField now deliver the handles the admission held, shared, a variant's where its arms name every one (core/decoder.ts heldCodeColumn); holds, holdsEvery and both Set + filter blocks deleted.

5. **Inconsistent boundary admission across `bit`, `variant`, `slot`, and `Bit`: `closedIdOf(roster, [])` abuse, silent extra-argument acceptance from JS callers, leaked IR/`SourceLoc` literals, and leaked `...extra: ReadonlyArray<never>` in `slot`'s public type (`packages/engine/src/public/fields.ts:bit`, `variant`, `Bit`, `slot`)**
   - **Why it matters:** Contradicts the barrel's boundary contract ("A JavaScript caller can pass anything, an empty name, a value to the first call or a fourth argument included, which the admission cores refuse"), produces wrong error locations, allocates and discards IR nodes, and leaks implementation plumbing into the public API types.
     - Both `bit` (line 476) and `variant` (line 424) parse their `roster` argument by calling `closedIdOf(roster, [])`, which allocates and throws away a `closedId` `Description` and `SourceLoc` and misattributes invalid-roster errors to `closedId(...)` instead of `bit(...)` or `variant(name)` (even though `variant` just constructed `loc = variantLoc(name)` on line 423).
     - Neither `bit(roster)` nor `variant(name, roster, arms, checks)` accepts `...extra: ReadonlyArray<never>`, so extra arguments from JS callers are silently ignored (`bit` even passes hardcoded `[]` to `closedIdOf`). Likewise, `Bit`'s 7 manual fixed-arity arrow wrappers `(a, b) => compute.union(a, b)` (lines 504–510) strip any trailing JS arguments instead of exposing `compute`'s functions directly.
     - `bit` constructs a raw IR `Description` literal `{ kind: "bit", roster: parts.roster.closed }` and `SourceLoc(...)` directly inside `public/fields.ts` (the only use of `SourceLoc` in the file), and intersects `roster` with `& { readonly handles: ReadonlyArray<HandleOf<C>> }` even though `bit` never reads `roster.handles`.
     - `slot` (lines 551–561) is the only constructor in `public/fields.ts` without a `*Constructor` alias in `types/fields/constructors.ts`, leaking its internal runtime extra-arg catcher `...extra: ReadonlyArray<never>` directly into the public exported TypeScript signature.
   - **Concrete change:**
     - Extract one `admitRoster(roster, loc)` primitive in `#compiler/schema/relation.ts` used by `closedIdOf`, `bitField`, and `variantParts` so each reports errors under its own `SourceLoc` and builds only its own `Description`.
     - Move `bit` descriptor assembly into `bitField<C>(roster, extra)` in `#compiler/schema/relation.ts`, rejecting extra arguments and removing the unused `handles` intersection:
       ```ts
       export const bit: BitConstructor = <C extends AnyRoster>(
       	roster: C,
       	...extra: ReadonlyArray<never>
       ): BitField<C> => bitField<C>(roster, extra)
       ```
     - Pass `...extra: ReadonlyArray<never>` through `variant` into `makeVariant` (`schema/variant.ts`).
     - Define `SlotConstructor` in `types/fields/constructors.ts` (without `...extra`) and annotate `export const slot: SlotConstructor = ...` matching every other constructor in `public/fields.ts`.
     - Replace `Bit`'s 7 eta-wrappers with direct property bindings (`union: compute.union`, `intersection: compute.intersection`, ..., `singleton: compute.singleton`).
   - **What it deletes & prevents:** Deletes the `SourceLoc` import and inline `{ kind: "bit", ... }` IR literal from `public/fields.ts`, the unused `handles` intersection on `bit`, both bogus `closedIdOf(roster, [])` calls and their discarded `desc`/`loc` allocations, the 7 eta-wrappers on `Bit`, and `...extra: ReadonlyArray<never>` from `slot`'s public type. Eliminates silent extra-argument acceptance on `bit`/`variant`/`Bit.*` and misattributed `closedId` error locations on `bit`/`variant`.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). bit (public/fields.ts:535-537) and variant (:469-478) take no `...extra`, so a JavaScript caller's extra argument is silently dropped. That breaks the barrel's contract that such an argument is refused (:244-245), which range, closedId and domain keep (:402, :430, :377). Both also call closedIdOf(roster, []) (:480, :538), so a bad roster is reported under closedId's label, not the caller's. At `packages/engine/src/public/fields.ts:535`.

> **Status:** fixed 12fc53be — schema/relation.ts bitField and schema/variant.ts variantField refuse an argument past their last as MalformedDescription, and schema/relation.ts closedRosterOf(value, label) admits the roster for closedId, bit and a variant at each's own label, so both closedIdOf(roster, []) calls, bit's inline Description and SourceLoc and the handles intersection are gone; slot is typed SlotConstructor (types/fields/constructors.ts). Bit's seven wrappers are no defect: compute.union and the rest pass the core no rest of their own, so binding them directly drops the same trailing arguments.
