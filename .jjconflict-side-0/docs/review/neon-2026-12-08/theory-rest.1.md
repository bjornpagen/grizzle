# Neon review: analysis: theory, families, upkeep and the schema analysis (call 1 of 6)

Call `theory-rest.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/analysis/theory/theory.ts`

## Findings (verbatim)

1. **Fragmented stored-derived relation assembly and violated `relations` map invariant across `sidesEnvOf`, `lawSides`, `Builder.constructor`, `Builder.#stored`, `Builder.#classes`, and `storedViewKey` (`packages/engine/src/analysis/theory/theory.ts`)**
   - **Why it matters:** One concept—the set of stored derived relations (canonical subjects in `checked.canonical` plus aliases in `checked.holdings`)—is reassembled in four inconsistent places, producing four distinct bugs:
     1. **`lawSides(checked)` omits all stored derived relations:** `lawSides` constructs `new LawSides(sidesEnvOf(checked))`, whose `relations` map holds only `checked.stored` (authored and closed relations), whereas `Builder` adds `stored` and `named` to `this.sides.relations` before passing it to `Normalizer`. This directly contradicts `lawSides`'s contract ("in the sides' environment its normalization reads") and leaves `laws/model/violations.ts` blind to every stored derived relation.
     2. **`#stored` omits aliases from `known`:** `#readLive(relation)` stops inlining whenever `checked.holdings.get(relation)?.kind === "stored"`, so a higher-level stored derived relation scanning an alias `A_alias` of a lower-level canonical stored relation `A` keeps the scan of `A_alias`. Yet `#stored` only inserts `known.set(c.subject.name, admitted)`—never `A_alias`. As a result, `known.get("A_alias")` is `undefined`, `fieldOf("A_alias", f)` returns `undefined`, `proofs` cannot resolve `"A_alias"`, and `holder("A_alias")` returns `false`, silently treating a mutable stored relation as immutable in higher-level upkeeps.
     3. **`relations` violates `map.get(k).name === k`:** `named` stores `[aliasName, canonicalRel]` where `canonicalRel.name !== aliasName`. Any consumer iterating `.values()` and reading `r.name` silently drops aliases and duplicates canonicals. That bug is already live in `#classes` (`for (const r of this.sides.relations.values()) ... classes.add(FieldId(r.name, c.name), c.type)`), which never registers `FieldId(aliasName, c.name)` while `#dependencies` iterates `.keys()` and containment `pair()` uses `detail.from.relation` (`aliasName`). The same hazard propagates via `Theory.relations` into `instantRoles`.
     4. **`storedViewKey` mixes logical and physical names:** `constraint: identifierOf(identity.key(side.relation, names))` uses `side.relation` (which can be an alias) rather than the physical canonical table name (`side.rel.name`).
   - **Concrete change:**
     - Split `StoredDerivedRelation` (`ir/law.ts`) to distinguish the relation's own name from its physical canonical table:
       ```ts
       export interface StoredDerivedRelation {
           readonly kind: "stored"
           readonly name: string   // always equals the map key in Theory.relations / SidesEnv.relations
           readonly table: string  // canonical physical table name (c.subject.name)
           ...
       }
       ```
     - Define one constructor for stored derived relations and separate `authoredRelationsOf(checked)` (for `regionFactsOf`) from `sidesEnvOf(checked)` (complete, used by both `Builder` and `lawSides`):
       ```ts
       const authoredRelationsOf = (checked: CheckedSchema): ReadonlyMap<string, TheoryRelation> =>
           new Map(checked.stored.map((r) => [r.name, r] as const))

       const storedDerivedOf = (
           checked: CheckedSchema
       ): ReadonlyMap<string, StoredDerivedRelation> => {
           const out = new Map<string, StoredDerivedRelation>()
           for (const c of checked.canonical.values()) {
               if (c.holding.kind === "stored") {
                   out.set(c.subject.name, c.holding.relation)
               }
           }
           for (const [name, holding] of checked.holdings) {
               if (holding.kind === "stored") {
                   out.set(name, { ...holding.relation, name, table: holding.relation.table })
               }
           }
           return out
       }

       const sidesEnvOf = (checked: CheckedSchema): SidesEnv => {
           const typing = typingEnv(checked.owned, checked.patterns)
           return {
               relations: new Map([
                   ...authoredRelationsOf(checked),
                   ...storedDerivedOf(checked)
               ]),
               lowerEnv: {
                   fieldType: typing.fieldType,
                   patterns: typing.patterns,
                   closed: checked.closedReads
               }
           }
       }
       ```
     - In `#stored`, pre-index `aliasesByTable: Map<string, ReadonlyArray<StoredDerivedRelation>>` from `storedDerivedOf(checked)` and admit every entry for `c.subject.name` (canonical and aliases) into `known` when `c` finishes.
     - **Deletes:** `Builder.constructor`'s duplicate `named` extraction and second `this.sides` reconstruction, and `#stored`'s redundant `stored` array return value.
     - **Class of bug made impossible:** `lawSides` vs `Builder` divergence, missing aliases in `#stored`/`#classes`/`instantRoles`, and any map-key vs `r.name` mismatch across the entire compiler.

> **Verdict: ADAPTED** (S-ISO, small, P1). The real defect is Builder.#stored's known (analysis/theory/theory.ts:654-711), which holds only canonical subject names, while every alias maps to its canonical relation (analysis/schema.ts:1286-1288). A stored relation whose definition reads alias B keeps {kind:'relation',name:B} (analysis/theory/query.ts:1867-1871), so holder(B) and fieldOf(B) miss and heldBy drops B from its upkeep holders (analysis/theory/upkeep.ts:624-637): suspected stale upkeep, needs a witness test first. Resolve reads through installedAs (analysis/schema.ts:1452) or enter every alias in known, and name storedViewKey's constraint by the canonical relation (theory.ts:1009) as plan storedKey does (laws/model/plan.ts:716); the lawSides part is speculative. At `packages/engine/src/analysis/theory/theory.ts:654`.

> **Status:** fixed d8ee05e7 — a stored relation reading an alias of a stored relation reads it by the table its canonical relation is installed as (analysis/schema.ts installedAs), its upkeep keeping the alias's holder; every reader of the stored derived relations reads one roster (theory.ts storedDerivedOf, sidesEnvOf); the evidence of a key over an alias names the canonical relation's UNIQUE (73e852fd, LawDetail storedKey). Witnesses: test/pg/derived/stored.test.ts (Hops over Targets) and test/unit/analysis/theory/heading-keys.test.ts (a key stated over Started).

2. **Frozen stored relations misclassified as mutable `holder`s, and incomplete `RegionFacts.members` during `#stored` and in `Theory.regionFacts` (`packages/engine/src/analysis/theory/theory.ts`, `Builder.#stored` and `Builder.constructor`)**
   - **Why it matters:** Three real bugs in upkeep and region-fact construction:
     1. In `#stored`, `holder` checks `kind === "relation" || kind === "stored"`, returning `true` for frozen stored derived relations (`r.kind === "stored" && r.unit.kind === "frozen"`). This contradicts `#stored`'s own spec ("frozen at the installation, whose rows no COMMIT changes") and causes any upkeep reading a frozen stored relation to treat it as a mutable write target.
     2. `Builder.constructor` passes `facts` (computed by `regionFactsOf` over `authored.relations` only) to `#stored` *before* adding stored derived relations' declared units to `facts.members`. Consequently, `proofsOf(facts, ...)` and `upkeepOf({ ..., facts, ... })` for any level-$k$ stored derived relation never see the unit membership of level-$<k$ stored derived relations it reads.
     3. When `Builder.constructor` finally builds `this.regionFacts.members`, it reads only `named` (from `checked.holdings`), silently omitting any canonical stored relation in `checked.canonical` not present in `checked.holdings` (which `table: owned.relations[c.subject.name]?.kind === "derived" ? ... : { kind: "none" }` proves can exist).
   - **Concrete change:**
     - Build `this.regionFacts` once *before* calling `#stored`, populating `members` from the unified `storedDerivedOf(checked)`:
       ```ts
       const storedDerived = storedDerivedOf(checked)
       const authored = authoredRelationsOf(checked)
       const baseFacts = regionFactsOf(
           checked.owned.statements,
           authored,
           this.definitions,
           checked.owned.unitOf
       )
       this.regionFacts = {
           ...baseFacts,
           members: new Map([
               ...baseFacts.members,
               ...[...storedDerived].flatMap(([name, r]) =>
                   r.unit.kind === "unit" ? [[name, r.unit.declared] as const] : []
               )
           ])
       }
       this.upkeeps = this.#upkeeps(authored, storedDerived, this.regionFacts)
       ```
     - Replace `holder`'s boolean `||` with an exhaustive `switch`:
       ```ts
       const holder = (relation: string): boolean => {
           const r = known.get(relation)
           if (r === undefined) return false
           switch (r.kind) {
               case "relation":
                   return true
               case "closed":
                   return false
               case "stored":
                   switch (r.unit.kind) {
                       case "unit":
                           return true
                       case "frozen":
                           return false
                   }
           }
       }
       ```
     - **Deletes:** The two-stage `facts` → `this.regionFacts` mutation/patching in `Builder.constructor`, and the `{ stored, upkeeps }` wrapper object returned by `#stored`.
     - **Class of bug made impossible:** Upkeeps seeing stale/incomplete `RegionFacts`, canonical-only stored relations disappearing from `regionFacts.members`, and non-exhaustive relation/unit mutability classification.

> **Verdict: ADAPTED** (S-ISO, small, P3). holder (analysis/theory/theory.ts:664) counts an installation-held stored relation (StoredHolding kind 'installation', ir/unit.ts:56-61; Neon's 'frozen') as a mutable holder, which only adds wasted upkeep work; make it an exhaustive switch on the holding kind. Build regionFacts before #stored so members are complete where proofs read them (theory.ts:502-509). The claim that canonical subjects miss from holdings is false (analysis/schema.ts:1230-1232). At `packages/engine/src/analysis/theory/theory.ts:664`.

> **Status:** fixed d8ee05e7 — upkeep.ts holderIn decides a holder by an exhaustive switch over the relation's kind and holding, a stored relation frozen at the installation no holder (waste only, no wrong answer); regionFacts is built before the upkeeps, its members every stored relation's. The canonical-holdings part is wrong (holdings has every canonical subject).

3. **`storedViewKey` omits its documented range check, emitting unsound scalar `UNIQUE` evidence, and duplicates eligibility validation (`packages/engine/src/analysis/theory/theory.ts`, `storedViewKey`)**
   - **Why it matters:** `storedViewKey`'s docstring states: *"A key over a selection, a term not a field, **a range**, or another relation's projection gives none."* Its guard only checks `side.rel.kind !== "stored" || fields === undefined || side.selection.conjuncts.length > 0`—it never checks whether any field is a range column. As `evidenceSides` + `theoryEvidence` (`coverage: d.pairing.kind === "range"`) prove, range columns are ordinary `field` terms accepted by `fieldTermsOf(side.terms)`. A range key on a stored derived relation therefore emits bogus immediate scalar `UNIQUE` evidence (`ranges: []`). This drift happened because `storedViewKey` re-validates `ResolvedSide` instead of reading a parsed classification shared with `laws/model/plan.ts projectedKey` (violating "parse, don't validate" and "one implementation per concept").
   - **Concrete change:**
     - Parse native-unique eligibility once when constructing the `projectedKey` law detail in `laws.ts` (consumed by both `laws/model/plan.ts` and `theoryEvidence`), storing the proven result directly as a discriminated field on `ProjectedKeyDetail`:
       ```ts
       type ProjectedKeyLowering =
           | {
                 readonly kind: "nativeStoredUnique"
                 readonly relation: string
                 readonly table: string
                 readonly fields: KeySet
                 readonly constraint: ConstraintName
             }
           | { readonly kind: "violation" }
       ```
       constructed by one function that checks `side.rel.kind === "stored"`, `side.selection.conjuncts.length === 0`, `fields = fieldTermsOf(side.terms)`, and `!fields.some((f) => rangeOf(baseOf(fieldTypeOf(side.rel, f.field))) !== undefined)`, minting `constraint` from `identity.key(side.rel.table, names)`.
     - **Deletes:** `storedViewKey` in `theory.ts` and the duplicate eligibility predicate in `laws/model/plan.ts`.
     - **Class of bug made impossible:** Unsound `KeyEvidence` for range keys on stored derived relations, alias-named constraint mismatches, and planner/evidence eligibility drift.

> **Verdict: ADAPTED** (S-ISO, small, P4). storedViewKey (analysis/theory/theory.ts:998) would emit evidence for a range key, but the plan's storedKey refuses range and selection keys on stored derived relations (laws/model/plan.ts:701-715, UnsupportedLawFamily), so no such schema compiles and no unsound evidence ships. Still unify the eligibility predicate in one function both read. At `packages/engine/src/analysis/theory/theory.ts:998`.

> **Status:** fixed 73e852fd — laws.ts projectedKeyDetail reads a key over a stored derived relation once, as a storedKey law over its scalar fields, refusing a selection, a pred term or a range there; storedViewKey is deleted, and storedKeyEvidence names the constraint by the canonical relation. The range-key unsoundness was unreachable (plan.ts refused such keys first); the real defect was the alias's constraint name, witnessed by heading-keys.test.ts.

4. **`readsStable` misses `"volatile"` expressions and uses a non-exhaustive negative exclusion list over `Call` functions (`packages/engine/src/analysis/theory/theory.ts`, `readsStable`)**
   - **Why it matters:** Line 671 checks `n.function.volatility !== "immutable"` (catching both `"stable"` and `"volatile"`), while line 672 checks `e.volatility === "stable"`, silently admitting `"volatile"` expressions in violation of `ruleViolation`'s invariant ("every value immutable"—a rule whose verdict changes without writes cannot be upheld by the judge or migration check). Simultaneously, `n.function.kind !== "split" && n.function.kind !== "series" && n.function.kind !== "arm"` violates exhaustive tag dispatch: any new `CallFunction` variant bypasses compile-time exhaustiveness checking.
   - **Concrete change:**
     - Make `readonly volatility: Volatility` a uniform field on every `CallFunction` variant in `ir/rel.ts` (with `"split"`, `"series"`, `"arm"` carrying `"immutable"`), or if keeping `CallFunction` asymmetric, dispatch exhaustively:
       ```ts
       const callVolatility = (fn: CallNode["function"]): Volatility => {
           switch (fn.kind) {
               case "split":
               case "series":
               case "arm":
                   return "immutable"
               case "declared":
                   return fn.volatility
           }
       }

       const readsNonImmutable = (dag: ValidDag): boolean =>
           topoOrder(dag).some(
               (n) =>
                   (n.kind === "Call" && callVolatility(n.function) !== "immutable") ||
                   exprsOf(n).some((e) => e.volatility !== "immutable")
           )
       ```
       (With uniform `fn.volatility`, `callVolatility` deletes completely too.)
     - **Deletes:** The three negative `!==` guards and the asymmetric `=== "stable"` check.
     - **Class of bug made impossible:** Volatile expressions slipping past rule-immutability enforcement, and new `CallFunction` variants silently bypassing volatility checking.

> **Verdict: ADAPTED** (S-ISO, small, P4). Volatility is only 'immutable' or 'stable' (ir/expr.ts:296), so there is no volatile case to miss. The CallFunction exclusion list (analysis/theory/theory.ts:974-983, over ir/rel.ts:1138) should still be an exhaustive switch so a new function kind cannot slip through. At `packages/engine/src/analysis/theory/theory.ts:974`.

> **Status:** fixed 73e852fd — readsStable's call test is callsStable, an exhaustive switch over CallFunction. The volatile part is wrong: Volatility is immutable | stable (ir/expr.ts).

5. **`theoryEvidence`, `immediateEvidence`, `KeyEvidence`, `CheckEvidence`, and `viewContainment`: non-exhaustive dispatch, discarded proof, dead constant fields, and hardcoded `coverage: false` (`packages/engine/src/analysis/theory/theory.ts`)**
   - **Why it matters:**
     1. `theoryEvidence` uses a 5-branch `if / else if` chain over a 9-arm `TheoryLaw["detail"]["kind"]` union; adding a new law detail kind silently produces no evidence with no compiler error.
     2. `immediateEvidence` filters `containments` to `"immediate"` and returns the wide `TheoryEvidence`, discarding the proof that no `"committedSnapshot"` containment remains (violating "parse, don't validate"). Meanwhile `KeyEvidence.context` and `CheckEvidence.context` are single-value `"immediate"` constants carrying zero information.
     3. `viewContainment` hardcodes `coverage: false` without checking the law's shape/pairing (unsound if a range coverage rule is ever emitted) and never verifies that `law.from`/`law.to` are stored relations rather than live derived relations (contradicting its docstring "into a stored derived relation").
   - **Concrete change:**
     - Parameterize evidence by its validity context so `immediateEvidence` preserves the proof statically (no type predicates, no casts except `as const`):
       ```ts
       interface ContainmentEvidence<C extends EvidenceContext = EvidenceContext>
           extends Omit<ContainmentFact, "context"> {
           readonly law: LawId
           readonly context: C
       }

       export interface TheoryEvidence<C extends EvidenceContext = EvidenceContext> {
           readonly keys: ReadonlyArray<KeyEvidence>
           readonly checks: ReadonlyArray<CheckEvidence>
           readonly containments: ReadonlyArray<ContainmentEvidence<C>>
       }

       export type ImmediateTheoryEvidence = TheoryEvidence<"immediate">

       export const immediateEvidence = (evidence: TheoryEvidence): ImmediateTheoryEvidence =>
           Object.freeze({
               keys: evidence.keys,
               checks: evidence.checks,
               containments: evidence.containments.flatMap((c) =>
                   c.context === "immediate" ? [{ ...c, context: c.context }] : []
               )
           })
       ```
     - Delete the redundant single-value `context: "immediate"` field from `KeyEvidence` and `CheckEvidence` (all keys and checks are immediate by type; if `storedViewKey` is ever moved to `"committedSnapshot"`, parameterize `KeyEvidence<C>` identically).
     - Replace `theoryEvidence`'s `if / else if` chain with an exhaustive `switch (d.kind)` explicitly listing `case "domain": case "family": case "tree": case "fold": break` and ending in `const _: never = d`.
     - Pass `law.shape` (or carry `coverage: boolean` on `RuleLaw`'s `"contained"` arm) into `viewContainment` instead of hardcoding `coverage: false`, and reject/exclude live derived relation names not present in `Theory.relations` if `ContainmentEvidence` is only defined over stored relations.
     - **Deletes:** `admitted`, the non-exhaustive `if / else if` chain, the constant `context: "immediate"` fields on `KeyEvidence`/`CheckEvidence`, and hardcoded `coverage: false`.
     - **Class of bug made impossible:** Passing `"committedSnapshot"` evidence to an immediate-only consumer, forgetting a new law kind in `theoryEvidence`, and silently mistaking a coverage rule for scalar containment.

> **Verdict: ADAPTED** (S-ISO, small, P4). Make theoryEvidence's if/else chain (analysis/theory/theory.ts:1045-1093) an exhaustive switch with absurd. The constant context fields and coverage: false are low value and not worth the churn. At `packages/engine/src/analysis/theory/theory.ts:1045`.

> **Status:** fixed 73e852fd — theoryEvidence is an exhaustive switch over every LawDetail kind; immediateEvidence is deleted, every reader admitting evidence by its own context (ir/evidence.ts contextAdmits). The constant context fields and coverage: false stay, per the verdict.

6. **Duplicate law-statement and side-spelling logic in `lawStatement`, `ruleStatement`, `rulePart`, and `ruleDisplay` (`packages/engine/src/analysis/theory/theory.ts` & `spelling.ts`)**
   - **Why it matters:** Violates "one implementation per concept": `ruleStatement` copy-pastes `lawStatement`'s `"check"` arm verbatim and re-implements `"projectedKey"` and `"containment"`, while `rulePart`/`ruleDisplay` duplicate `spelling.ts`'s `sidePart`/`sideDisplay`. The two copies have already drifted: `ruleStatement`'s `"contained"` hardcodes `"in"` instead of `shape === "coverage" ? "covered by" : "in"`, and both `"contained"` and `"key"` drop `sideStem` and term-kind spelling (`sideTerms`).
   - **Concrete change:**
     - Move `rulePart` and `ruleDisplay` into `spelling.ts` and unify side spelling over a single `SpelledSide` view (`ResolvedSide | LawSide` or a shared `{ relation, terms, selection }` discriminated union) exposing `sidePart`, `sideStem`, `sideTerms`, `sideDisplay`.
     - Collapse `lawStatement` and `ruleStatement` onto shared helpers (`checkStatement`, `projectedKeyStatement`, `containmentStatement`):
       ```ts
       const checkStatement = (
           shape: LawIdentity["shape"],
           relation: string,
           name: string,
           spell: Spelling
       ): LawStatement => {
           const rel = spell.relation(relation)
           return {
               parts: [shape, rel, name],
               stem: [rel, "check", name],
               display: `check ${name} of ${rel}`
           }
       }
       ```
       and route `case "rule":` through the exact same three helpers after mapping `lawOfRule(d.rule)`'s `LawSide`s through the unified `spelling.ts` functions.
     - **Deletes:** `rulePart`, `ruleDisplay`, and the duplicated `"check"`, `"key"`, and `"contained"` formatting in `ruleStatement`.
     - **Class of bug made impossible:** Law identity, stem, and display drift between stored-relation laws and query-rule laws (including when a derived relation flips between live and stored).

> **Verdict: ACCEPTED** (S-ISO, small, P4). ruleStatement (analysis/theory/theory.ts:343-371) re-implements lawStatement's check arm, and rulePart and ruleDisplay (theory.ts:327-341) re-spell sides spelling.ts already spells. One implementation per concept: route rules through lawStatement and the shared side spelling. At `packages/engine/src/analysis/theory/theory.ts:343`.

> **Status:** fixed 2e0a01a4 — rule laws are stated through the shared keyStatement, containedStatement and checkStatement, each side spelled once as a SpelledSide (spelling.ts spelledSide, spelledRuleSide), byte-identical. The stems are one rule since lane S-PHYS's query-law naming cutover: both sides are spelled by spelling.ts spelled, a rule's stem its relation and then the fields each conjunct reads in its heading's order, as a stored relation's is, so a law over a query of a stored relation's every fact names its objects as the law over that relation does (test/unit/analysis/theory/rule-query.test.ts, the fifth box).

7. **`Builder.#capabilities` misses `vector`-typed declared domains, returns untyped strings, and dispatches non-exhaustively (`packages/engine/src/analysis/theory/theory.ts`, `Builder.#capabilities`)**
   - **Why it matters:**
     1. **Real bug:** `#normalize` emits a `domain` law for every domain in `this.owned.domains` even when `uses` is empty (installing `CREATE DOMAIN ... AS vector(...)`), yet `#capabilities` only checks `this.sides.relations.values()` for `baseOf(c.type).carrier === "vector"`. A schema declaring a `vector` domain not yet stored in a table column omits `"extension:vector"` and fails installation.
     2. **Closed vocabulary violation:** `"extension:btree_gist"` and `"extension:vector"` are bare strings returned as `ReadonlyArray<string>` instead of a closed `as const` union owned by `ir/products.ts`.
     3. **Non-exhaustive dispatch:** Two separate `if`s over `law.detail.kind` leave `projectedKey` (e.g., partial range+scalar keys) and future law kinds unchecked at compile time.
   - **Concrete change:**
     - Define the closed vocabulary in `ir/products.ts`:
       ```ts
       export const CAPABILITIES = ["extension:btree_gist", "extension:vector"] as const
       export type Capability = (typeof CAPABILITIES)[number]
       ```
       and type `CheckedTheory.capabilities: ReadonlyArray<Capability>`.
     - Carry `readonly base: ScalarType` on `DomainLawDetail` and switch exhaustively in `#capabilities`:
       ```ts
       #capabilities(laws: ReadonlyArray<TheoryLaw>): ReadonlyArray<Capability> {
           const caps = new Set<Capability>()
           for (const law of laws) {
               const d = law.detail
               switch (d.kind) {
                   case "key":
                       if (d.key.range !== undefined && d.key.fields.length > 1) {
                           caps.add("extension:btree_gist")
                       }
                       break
                   case "containment":
                       if (d.pairing.kind === "range" && d.from.terms.length > 1) {
                           caps.add("extension:btree_gist")
                       }
                       break
                   case "domain":
                       if (baseOf(d.base).carrier === "vector") {
                           caps.add("extension:vector")
                       }
                       break
                   case "projectedKey":
                   case "check":
                   case "family":
                   case "tree":
                   case "rule":
                   case "fold":
                       break
               }
           }
           for (const r of this.sides.relations.values()) {
               if (r.fields.some((c) => baseOf(c.type).carrier === "vector")) {
                   caps.add("extension:vector")
                   break
               }
           }
           return Object.freeze([...caps].toSorted(compareStrings))
       }
       ```
     - **Deletes:** Bare capability string typing, non-exhaustive `if`s, and the unnecessary `[...this.sides.relations.values()]` array spread.
     - **Class of bug made impossible:** Missing `extension:vector` for vector domains, typoed capability names across compiler/DDL/tests, and new law kinds silently omitting capability requirements.

> **Verdict: ADAPTED** (S-ISO, small, P4). No vector bug: the DDL tracks the vector capability through its own provider (physical/ddl/domains.ts:171 use.vector; physical/vector/storage.ts:64-71). Theory.capabilities (analysis/theory/theory.ts:627, 893; ir/products.ts:178) has no reader anywhere, so delete the field and #capabilities rather than typing them. At `packages/engine/src/analysis/theory/theory.ts:893`.

> **Status:** fixed 73e852fd — Theory.capabilities, #capabilities and CheckedTheory `capabilities` are deleted, nothing read them. The vector claim is wrong: the DDL tracks the vector extension by its own use (physical/ddl/domains.ts).

8. **Widened `PrimaryKeyLaw.law`, temporal thunk coupling in `#written`, re-derived primary-key check in `#declaredFor`, and stale violation-DAG docs (`packages

> **Verdict: REJECTED**. The finding is truncated and states no concrete change. Its one checkable claim is wrong: #declaredFor's source.kind === 'relation' test is exactly the primary-key draft (analysis/theory/laws.ts:1179), every other key drafting as 'key' (laws.ts:1714), so nothing is re-derived. At `packages/engine/src/analysis/theory/laws.ts:1179`.

> **Status:** wrong — as the verdict states: #declaredFor's source.kind === 'relation' test is the primary-key draft itself, nothing re-derived; the rest of the finding is truncated and states no change.
