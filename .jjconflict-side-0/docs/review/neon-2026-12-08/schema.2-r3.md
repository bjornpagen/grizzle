# Neon review: the schema model: relations, representability, worlds (call 2 of 2)

Call `schema.2-r3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/schema/schema.ts`

## Findings (verbatim)

1. **Cross-level `FragmentRefused` bypass in `reachesListed` (`packages/engine/src/schema/schema.ts`: `reachesListed`, `admitExtend`)**
   - **Defect:** `admitExtend` passes only the fragments listed directly in the extension's own `relations` list to `reachesListed(fragments.map((f) => f.content), baseEntry.content, stmts)`. `reachesListed` immediately returns when `fragments.length === 0`, and its loop over `below` (`for (let at = below; at !== undefined; at = at.below)`) collects only lower levels' statements (`at.canonical`), never lower levels' fragments.
   - **Why it matters:** Real soundness bug violating the documented fragment contract on `reachesListed`, `fragmentBuilder`, and `schemaBuilder` ("no statement of the schema, at any of its levels or of another fragment it lists, decides how one of the fragment's relations is written unless it is one of the fragment's own"). Given `base = schema("base", [F], [])` where `F = fragment([R], [key(R, ...)])`:
     - `schema.extend([base], "ext", [], [mutable(R)])` returns immediately at `if (fragments.length === 0) return` and never calls `fragmentReach` on `F`.
     - `schema.extend([base], "ext", [G], [])` where `G = fragment([R], [key(R, ...), mutable(R)])` checks only `G` (whose own statements include `mutable(R)`) and never checks `base`'s `F`.
     Splitting `[F]` into `base` and `[mutable(R)]` or `[G]` into an extension completely bypasses `FragmentRefused`.
   - **Concrete change:** Pass `SchemaContent` directly (deleting the `FragmentContent` wrapper dependency since `reachesListed` only reads `f.level`) and check both directions — lower levels' fragments (stored on `SchemaContent` from `levelContent`'s fourth argument) against the new level's statements, and the new level's fragments against all statements from the new level and every level in `below`:
     ```ts
     const reachesListed = (
     	ownFragments: ReadonlyArray<SchemaContent>,
     	below: SchemaContent | undefined,
     	ownCanonical: ReadonlyArray<CanonicalStatement>
     ): void => {
     	if (below !== undefined && ownCanonical.length > 0) {
     		for (let at: SchemaContent | undefined = below; at !== undefined; at = at.below) {
     			for (const f of at.fragments) {
     				fragmentReach(f, ownCanonical)
     			}
     		}
     	}
     	if (ownFragments.length === 0) {
     		return
     	}
     	const written: Array<CanonicalStatement> = [...ownCanonical]
     	for (let at = below; at !== undefined; at = at.below) {
     		appendAll(written, at.canonical)
     	}
     	for (const f of ownFragments) {
     		fragmentReach(f, written)
     	}
     }
     ```
     (Lower fragments were already verified against lower statements when their own levels were admitted, so checking them against `ownCanonical` alone is complete without $O(\text{levels}^2)$ redundant work.)
   - **What it deletes / prevents:** Deletes the `fragments.map((f) => f.content)` plumbing and eliminates the entire class of cross-level `FragmentRefused` bypasses from extension statements and extension-listed fragments.

> **Verdict: ACCEPTED** (S-MODEL, small, P1). admitExtend passes only its own listed fragments to reachesListed (schema/schema.ts:687-691), which returns at once when there are none (:383-385) and never reads the base chain's SchemaContent.fragments (schema/levels.ts:62). So schema.extend([base], 'ext', [], [mutable(R)]) over base's fragment F, or a newly listed fragment G that states mutable(R), is never refused. isLevelOf (schema/levels.ts:291-296) still admits a program over F in ext, where the extension's statement changes how its writes run, contrary to schema.ts:897-900. Neon's change is right: also check every lower fragment against the new level's own and listed statements. At `packages/engine/src/schema/schema.ts:378`.

> **Status:** fixed e9e20730 — reachesListed holds every fragment a lower level lists to the extension's own statements (fragmentReach), its early return for a level that lists no fragment deleted; witness test/unit/schema/level-admission.test.ts, a unit at an extension over a base's fragment's relation and a fragment it lists stating one, each FragmentRefused naming Task.

2. **Duplicate listed fragments are never deduplicated, and `listedStatements` re-scans raw `relations` with a type predicate (`packages/engine/src/schema/schema.ts`: `admitSchema`, `admitExtend`, `rootSchema`, `extend`, `listedStatements`, `AdmittedLevel`, `statementsDeclared`)**
   - **Defect:** Both `admitSchema` and `admitExtend` unconditionally run `fragments.push(listed)` for every fragment encountered in `relations`, without checking whether a fragment with the same content (`sameContent(existing.level, listed.level)`) was already listed in this level or in `below`. Downstream:
     - `stmts` appends `fragments.flatMap((f) => f.content.statements)`, duplicating every statement of a repeated fragment in `SchemaDesc.statements` and `SchemaContent.canonical`, and duplicating its `SchemaContent` in `levelContent`.
     - `rootSchema` and `extend` discard the already-parsed fragments and call `listedStatements(relations)`, which re-scans the raw `relations` array with a type predicate `(item): item is FragmentsIn<Relations> => listedFragment(item) !== undefined`, duplicating the repeated fragment's statements into `schema.listed` as well.
     - Both `admitSchema` and `admitExtend` also feed `fragments.flatMap((f) => f.content.statements)` back into `statementsDeclared`, re-checking statements that `admitFragment` already validated against the fragment's declarations (every one of which just passed `declaresFirst`).
   - **Why it matters:** Directly breaks `fragmentBuilder`'s stated contract ("Its identity is its content: a fragment listed twice, or reached through two libraries, is one") whenever two libraries compose a shared fragment into one schema (`schema("app", [...libA, ...libB], [])`) or an extension re-lists a fragment already in `base`. Also violates "Parse, Don't Validate" (re-scanning raw `relations` and re-checking already-validated fragment statements).
   - **Concrete change:**
     - During admission, deduplicate fragments by content (`sameContent`) against both the current level's admitted fragments and every level in `below` (still running `declaresFirst` on `listed.content.declarations` so re-listed relations follow the same level-declaration rule, while skipping duplicate `fragments.push`, duplicate statements, and duplicate `levelContent` entries).
     - Run `statementsDeclared` on `ownStmts` (the level's own `statementList(...)`) only, never on `fragments.flatMap((f) => f.content.statements)`.
     - Carry the deduplicated fragment values (or their frozen statement list) on `AdmittedLevel`:
       ```ts
       interface AdmittedLevel {
       	readonly desc: SchemaDesc
       	readonly content: SchemaContent
       	readonly names: ReadonlyArray<readonly [string, unknown]>
       	readonly listed: ReadonlyArray<Statement>
       }
       ```
       and feed `admitted.listed` directly into `rootSchema` and `extend` (narrowed to the level's fragment statement union once at construction).
   - **What it deletes / prevents:** Deletes `listedStatements`, deletes its redundant scan and type predicate, deletes redundant `statementsDeclared` checks over fragment statements, and makes duplicated statements/canonicals/listed entries from diamond fragment composition impossible.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). admitSchema and admitExtend push every listed fragment (schema/schema.ts:437, :626) and append its statements again (:459, :684), and rootSchema and extend rebuild `listed` from the raw list (:531, :750, :776-783). A fragment listed twice or reached through two libraries therefore appears twice in the Description, canonical and listed, against the 'listed twice is one' contract (:853-854). Ownership keeps one statement per text (schema/own.ts:1832-1863), so no meaning changes. Dedupe by sameLevel against the level's and the base chain's fragments, read `listed` from the admitted fragments, and run statementsDeclared on the level's own statements only. At `packages/engine/src/schema/schema.ts:437`.

> **Status:** fixed 933bb5e3 — a level's list writes a fragment it lists first once (listsFirst, by sameLevel against the fragments it listed and every level below's), its relations still declared at each place; the value's listed reads the places admission found (listedOf), and statementsDeclared runs on the level's own statements alone; witness test/unit/schema/level-admission.test.ts, a fragment listed twice in one level and a fragment of the base listed again by an extension, each written once in listed and in the level's Description.

3. **Order-dependent scoping bypass and fail-open `hasProperties` reflection on derived definitions (`packages/engine/src/schema/schema.ts`: `definitionLevel`, `admitExtend`, `declaredTwice`)**
   - **Defect:**
     1. In `admitExtend`, `if (!declaresFirst(declared, lower, { value, meaning: draft })) continue` runs *before* `definitionLevel(value)` and `isLevelOver(over, baseLevel)`. If `d_ok` (defined over `base`) and `d_foreign` (identical `DerivedDraft` content, but defined over an unrelated schema `other`) both appear in `relations`, `[d_foreign, d_ok]` throws `builderRefusal`, while `[d_ok, d_foreign]` returns `false` from `declaresFirst` and **silently skips `isLevelOver`**.
     2. `definitionLevel(value)` reads untyped `hasProperties(value) ? value["definition"] : undefined`, calls `ownedEntryOf`, checks `entry?.kind === "query"`, calls `levelOf(entry.content.schema)`, and returns `Level | undefined`. Even though `value` has already passed `derivedDraftOf(value) !== undefined` (it is a builder-made derived relation), `admitExtend` writes `if (over !== undefined && !isLevelOver(over, baseLevel))` — a **fail-open** guard that silently skips the level check if `over` is ever `undefined`.
     3. (`definitionLevel` was also inserted between `declaredTwice`'s JSDoc and `declaredTwice`, misattaching the doc comment.)
   - **Why it matters:** Real order-dependent scoping bug, plus a direct violation of "Parse, Don't Validate" and "No fallbacks": a builder-made derived relation always knows the `Level` its query was built over, so reflecting on `value["definition"]` and guarding `over !== undefined` turns a guaranteed invariant into an unchecked optional that fails open.
   - **Concrete change:**
     - Record `readonly over: Level` on the owned `"derived"` entry's `content` when the derived relation is constructed in `relation.ts`, and expose:
       ```ts
       export interface DerivedEntry {
       	readonly draft: DerivedDraft
       	readonly over: Level
       }
       export const derivedEntryOf: (value: unknown) => DerivedEntry | undefined
       ```
     - In `admitExtend`, check `DuplicateIdentity` first, then unconditionally check `if (!isLevelOver(derived.over, baseLevel))` for *every* derived item in `relations` (never skipped when an earlier item already claimed that name), and only then skip `descs.push` if already declared in the current level.
   - **What it deletes / prevents:** Deletes `definitionLevel`, deletes the `ownedEntryOf` and `levelOf` imports from `schema.ts` (their sole call site), deletes the fail-open `over !== undefined` guard, deletes the untyped `value["definition"]` lookup, and makes order-dependent bypass of derived-definition scoping impossible.

> **Verdict: ADAPTED** (S-MODEL, small, P4). admitExtend skips the isLevelOver check for a derived item whose same-content draft was already declared earlier in the list (schema/schema.ts:642-654), so whether it is refused depends on order. The accepting order keeps the identical earlier draft and admits nothing new. definitionLevel also sits between declaredTwice's doc and declaredTwice (:93-110). Better: run the level check before declaresFirst for every derived item, and move the doc; but keep `over` optional, because queryDescOf admits a JavaScript query look-alike that carries a desc and has no level (schema/protocol.ts:196-205), and its reads are still held to the levels below (schema.ts:655-666), so the guard is not fail-open. At `packages/engine/src/schema/schema.ts:642`.

> **Status:** fixed 933bb5e3 — admitExtend checks every derived definition's level (isLevelOver) before it skips an alike one already declared, `over` kept optional for a query look-alike; definitionLevel deleted, the level read by querySchemaOf of the definition, and declaredTwice's doc stands over it again; witness test/unit/schema/level-admission.test.ts, a foreign derived definition after and before an alike one, each Refused.

4. **Cross-level gap, order dependence, untyped reflection, and fail-open guards in `heldToRosters` (`packages/engine/src/schema/schema.ts`: `heldToRosters`, `closedIdRoster`, `admitExtend`, `admitSchema`, `admitFragment`)**
   - **Defect:**
     1. **Order dependence:** `heldToRosters` runs over `declared.values()` *after* `declaresFirst` has dropped duplicate closed relations whose `AdmittedClosedRelation` has `sameContent` (`AdmittedClosedRelation.fields` records `{ kind: "closedId", roster: name }`, not the source roster's handle list). For `cr_ok` (built over `roster = ["a", "b"]`, row `[{ c: "a" }]`) and `cr_bad` (built over another `"roster" = ["a", "b", "c"]`, row `[{ c: "a" }]`), `[roster, cr_bad, cr_ok]` throws `MalformedDescription` while `[roster, cr_ok, cr_bad]` is silently accepted.
     2. **Cross-level gap in `admitExtend`:** `admitExtend` calls `heldToRosters(label, declared.values(), new Map([...below, ...descs]))`. Because `ownBuilt` is lazy, a `base` schema holding a closed relation without its roster succeeds at build time; when `ext = schema.extend([base], "ext", [roster], [])` supplies the roster, `cr` lives in `below`, not in `declared.values()`, so `heldToRosters` never checks it.
     3. **Untyped reflection, fail-open guards, and redundant work:** `heldToRosters` redundantly looks up `const desc = rosters.get(meaning.name)` when `meaning` already is the desc; reflects into untyped `value["fields"]` with `hasProperties` and `rosterHandlesOf(fields[field])`, silently `continue`-ing if `!hasProperties(fields)` or `carried === undefined`; re-walks `FieldDesc` domains with `closedIdRoster`; and allocates a fresh `new Set(declared.handles)` inside the inner per-field loop on every closed-id field.
   - **Why it matters:** Allows order-dependent acceptance of mismatched-roster closed relations, skips lower-level closed relations when a higher level declares the roster, fails open on missing reflection properties, and pays repeated `Set` allocations per field.
   - **Concrete change:**
     - Capture closed-id roster bindings once at `closed.relation(...)` construction time on its owned entry's `content` (and carry them on `SchemaContent` for lower levels):
       ```ts
       export interface ClosedRosterBinding {
       	readonly relation: string
       	readonly field: string
       	readonly roster: string
       	readonly handles: ReadonlyArray<string>
       }
       ```
     - Check every `ClosedRosterBinding` from all parsed closed-relation items in the list (pre-deduplication, making the check order-independent) plus lower levels' bindings against the combined roster map, lazily caching one `ReadonlySet<string>` per referenced roster inside `heldToRosters`.
   - **What it deletes / prevents:** Deletes `closedIdRoster`, deletes the `hasProperties` and `rosterHandlesOf` imports from `schema.ts` (together with Finding 3, zero `hasProperties` calls remain in `schema.ts`), deletes the redundant `rosters.get(meaning.name)` lookup, deletes the fail-open `!hasProperties(fields)` / `carried === undefined` guards, and eliminates both order-dependent and cross-level roster-mismatch bypasses.

> **Verdict: REJECTED**. The order dependence only drops a closed relation whose AdmittedClosedRelation, rows included, equals one already checked (schema/schema.ts:121-135, :212-240), so the rows that are kept are equally valid. A lower level's closed-id field over a roster declared by a higher level, or by no level, is refused by ownership for every closedId field (schema/own.ts:1643-1646 via #rosterAt :1751-1767). Field descriptors must be builder-made (scalar/registry.ts describeField refuses unbranded ones), so the hasProperties and carried guards skip only fields that are not closed ids. The per-field Set is build-time work over a handful of handles. At `packages/engine/src/schema/schema.ts:212`.

> **Status:** wrong — as the verdict reads it: the order dependence drops only a closed relation whose AdmittedClosedRelation, rows included, equals one already held to its rosters; a closed-id field over a roster a higher level or no level declares is refused by ownership (own.ts #rosterAt); and field descriptors are builder-made, so the guards skip only fields that are no closed id. heldToRosters now reads each declaration's Description directly, without the lookup by name.

5. **Re-validating trusted base schemas and statement relation lists (`packages/engine/src/schema/schema.ts`: `admitExtend` `lower`/`below`, `Declaration`, `declarationOf`, `statementsDeclared`, `LevelStatement`)**
   - **Defect:**
     1. Every `schema.extend([base], ...)` builds two parallel maps over the exact same keys: `below = levelRelations(baseDesc)` (`Map<string, RelationDesc>`) and `lower = new Map(Object.entries(baseEntry.value.relations).map(([key, value]) => [key, declarationOf(value, ...)]))`. `baseEntry` is already an admitted schema, yet `admitExtend` re-parses every relation across all lower levels through `declarationOf` (carrying a dead `MalformedDescription` error path for `${label} base relation ${key}`) solely because `below` holds `DerivedRelationDesc` (`{ kind: "derived", name, query, level, loc }`) while `declaresFirst`/`statementsDeclared` compare `sameContent` against `DerivedDraft` (`{ name, query, reads, loc }`).
     2. `LevelStatement.over` is typed `ReadonlyArray<unknown>` even though statement builders already parsed every relation argument; `statementsDeclared` re-runs `declarationOf(value, `${label} statement relation`)` on every relation of every statement — and twice per `mirrors(...)` expansion, because `statementList` attaches the same `over` array to both expanded `LevelStatement`s.
   - **Why it matters:** Direct violation of "Parse, Don't Validate" (SKILL.md move #2: never re-validate trusted internal components), maintains two parallel maps for one concept, and incurs $O(\text{total base relations})$ re-parsing on every `schema.extend` call.
   - **Concrete change:**
     - Introduce a single discriminated `DeclaredMeaning`:
       ```ts
       export type DeclaredMeaning =
       	| { readonly kind: "relation"; readonly desc: OrdinaryRelationDesc | RosterDesc | AdmittedClosedRelation }
       	| { readonly kind: "derived"; readonly draft: DerivedDraft }
       ```
       and one comparator against `RelationDesc`:
       ```ts
       const sameDeclaration = (prior: RelationDesc, incoming: DeclaredMeaning): boolean =>
       	prior.kind === "derived"
       		? incoming.kind === "derived" &&
       			prior.name === incoming.draft.name &&
       			sameContent(prior.query, incoming.draft.query)
       		: incoming.kind === "relation" && sameContent(prior, incoming.desc)
       ```
     - Store `readonly over: ReadonlyArray<DeclaredMeaning>` on owned `"statement"` and `"expansion"` entries at statement-build time (and check an expansion's `over` once rather than duplicating it onto both expanded `LevelStatement`s).
     - Use `below: ReadonlyMap<string, RelationDesc>` directly in `declaresFirst` and `statementsDeclared`.
   - **What it deletes / prevents:** Deletes `lower` in `admitExtend`, deletes `declarationOf`, deletes dead `MalformedDescription` paths for trusted base relations and trusted statement relations, removes the duplicate `mirrors` relation re-check, and guarantees base-level declarations are read once from `below`.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). admitExtend builds `lower` by running declarationOf over every value in the base's relation record (schema/schema.ts:608-612), next to `below`, the same names read from the base's Description (:601). statementsDeclared runs declarationOf again on every relation each statement was built over, and twice for a mirrors expansion (:142-160, :303-311). For a JavaScript look-alike this re-admits the caller's object rather than reading the Description the base admitted. Comparing against `below` and storing each statement's parsed relations when the statement is built is right. At `packages/engine/src/schema/schema.ts:608`.

> **Status:** fixed dcb6d168 — declaresFirst and statementsDeclared compare a declaration's meaning (relation.ts DeclaredMeaning) with the schema's Description of its name (means), the base's read from levelRelations alone; a statement's relations are read into their meanings once, where it is built (statements.ts relationsOver, protocol.ts `over`), a mirrors' once for its two containments; Declaration, declarationOf and the base's `lower` map deleted; witness qti-pie's generated migrations byte-identical, and test/unit/schema/compose.test.ts.

6. **Triplicated level-admission pipelines without a parsed list-item sum type (`packages/engine/src/schema/schema.ts`: `admitSchema`, `admitExtend`, `admitFragment`, `ownDeclared`, `statementList`, `noDeclarations`, `noFunctions`)**
   - **Defect:** `admitSchema` (77 lines), `admitExtend` (122 lines), and `admitFragment` (50 lines) copy-paste the same admission algorithm three times, producing concrete drift and dead machinery:
     1. Each runs its own ad-hoc cascade of `listedFragment` / `functionDescOf` / `derivedDraftOf` / `relationDescOf` instead of parsing once into a closed discriminated union and switching exhaustively. As a result, `admitFragment` explicitly refuses `derived` and `fragment` but forgets `functionDescOf` (falling through to `relationDescOf`'s generic error), and the `relationValues` expectation strings drift (`admitSchema` omits functions; `admitExtend` omits both fragments and functions).
     2. All three maintain parallel `declared: Map<string, ...>` and `descs`/`declarations` arrays kept in lockstep, only to rebuild `new Map(descs.map(...))` immediately afterward.
     3. `admitExtend` splits `ownDeclared` across two `flatMap` passes over `descs` and `desc.relations` on `kind === "derived"`, even though `desc` was just built by `schemaLevelDesc({ relations: descs, ... })` and `desc.relations` already holds every derived and non-derived `SchemaRelationDesc` in declaration order.
     4. `statementList` performs two WeakMap lookups (`ownedEntry(s, "expansion")` then `ownedEntry(s, "statement")`) and manually zips two parallel 2-tuples (`expansion.desc.statements` and `expansion.content.canonical`) that stay aligned only by convention.
   - **Why it matters:** Violates "one implementation per concept", "parse at the boundary", and "exhaustive dispatch over tags" (SKILL.md moves #1, #2, #6). Every new list-item kind or admission invariant (such as Findings 1–4) must be patched in three places and silently drifts across them.
   - **Concrete change:**
     - Parse each `relations` entry once via `parseListItem(value: unknown, label: string): ListItem` into an exhaustive 5-arm union (`"relation" | "closedRelation" | "derived" | "fragment" | "function"`).
     - Collapse `admitSchema` and `admitExtend` into one `admitSchemaLevel(target: SchemaTarget, relations, statements, extra)` where:
       ```ts
       type SchemaTarget =
       	| { readonly kind: "root"; readonly name: unknown }
       	| { readonly kind: "extend"; readonly bases: unknown; readonly name: unknown }
       ```
       (keeping `export const admitSchema` as a 1-line delegate if callers import it), sharing the relation/statement admission helpers with `admitFragment`, and switching exhaustively on `item.kind` (ending in `never`).
     - Keep one `Map<string, AdmittedDeclaration>` holding `{ value, desc }` so `descs` and `names` are read directly from it without parallel arrays, and pass `desc.relations.map((d) => ({ name: d.name, desc: d }))` directly to `levelContent`.
     - Represent an `"expansion"`'s payload as `readonly statements: readonly [ExpandedItem, ExpandedItem]` (pairing each `StatementDesc` with its own `CanonicalStatement`) and dispatch `statementList` via a single `ownedEntryOf(s)` switch.
   - **What it deletes / prevents:** Deletes ~120 lines of duplicated admission code, deletes `ownDeclared`'s dead two-pass split, deletes `noDeclarations`, `noFunctions`, parallel `descs`/`declarations` arrays, and parallel-tuple zipping; makes forgetting a new list-item kind in `root`, `extend`, or `fragment` a compile error.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). admitSchema (schema/schema.ts:409-486), admitExtend (:582-716) and admitFragment (:790-847) repeat one admission loop with ad hoc dispatch, and they have drifted: a function in a fragment's list falls through to relationDescOf's generic refusal, and the expectation texts differ (:423, :599, :803). ownDeclared's two passes (:701-704) read the same objects twice, because schemaLevelDesc freezes and keeps the very descs array (ir/desc.ts:4649). One parsed list-item union with an exhaustive switch, shared by all three, is right; land it with findings 1, 2 and 5, which edit the same loops. At `packages/engine/src/schema/schema.ts:409`.

> **Status:** fixed dcb6d168 — listItem reads each item once into one kind (ListItem), admitList takes it by one exhaustive switch over the list it is (ListOver: a root's, an extension's, or a fragment's, which refuses a fragment, a function and a derived relation by one text), admitLevel builds a root's and an extension's level alike, its content read from the Description's own relations, and statementList dispatches on one ownedEntryOf; ownDeclared, noDeclarations and two of the three loops deleted; witness qti-pie's generated migrations byte-identical, and test/unit/schema/level-admission.test.ts.

7. **`levelFunctions` contradicts `declaresFunction` and `declaresFunction` returns an unused `boolean` (`packages/engine/src/schema/schema.ts`: `levelFunctions`, `declaresFunction`)**
   - **Defect:** `levelFunctions` uses `out.set(fn.name, fn)` and its JSDoc states *"a higher level's declaration of a name its own."* Yet `declaresFunction` explicitly forbids overriding a lower-level function (throwing `DuplicateIdentity` on different content, and returning early without recording on identical content). Meanwhile `levelRelations` uses `out.getOrInsert(r.name, r)` to keep the lowest level's declaration. In addition, `declaresFunction` returns `boolean`, which both call sites (`admitSchema` and `admitExtend`) discard.
   - **Why it matters:** Direct doc/code contradiction and dead return value; if two levels ever carried the same function name, `out.set` would report the higher level's location as `earlier` in `DuplicateIdentity` instead of the lowest level's.
   - **Concrete change:** Change `levelFunctions` to `out.getOrInsert(fn.name, fn)` (matching `levelRelations`) with accurate JSDoc ("the lowest level's declaration of a name"), and change `declaresFunction`'s return type from `boolean` to `void`.
   - **What it deletes / prevents:** Deletes dead boolean returns and aligns function-chain precedence with `levelRelations` and `declaresFunction`.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). levelFunctions uses out.set and documents a higher level's declaration as winning (schema/schema.ts:187-196), but declaresFunction never records a name already declared below (:167-182), and levelRelations keeps the lowest level's (:547-555). Since no chain holds a function name twice, behaviour is unchanged; still, the doc is wrong, and both callers discard the returned boolean (:442, :631). Use getOrInsert, fix the doc, and return void. At `packages/engine/src/schema/schema.ts:188`.

> **Status:** fixed 933bb5e3 — levelFunctions keeps the lowest level's declaration of a name (getOrInsert), its doc says so, and declaresFunction returns void.

8. **`schema.bases` is left unfrozen on built `Schema` values (`packages/engine/src/schema/schema.ts`: `rootSchema`, `extend`)**
   - **Defect:** `rootSchema` sets `bases: []` and `extend` sets `bases: [base]` without freezing either array, while every other nested array on the returned `Schema` value (`statements`, `listed`, `arguments.relations`, `arguments.statements`) is explicitly frozen (confirming `ownValue` does not deep-freeze its `value` argument).
   - **Why it matters:** Violates `CONTRIBUTING.md` ("Closed by default is pinned … readonly data") and `SKILL.md` ("Immutable by default: frozen values are shared by reference"): exported module-level schemas share a mutable `bases` array across all callers and test cases.
   - **Concrete change:** Define `const noBases: readonly [] = Object.freeze([])` and use `bases: noBases` in `rootSchema` and `bases: Object.freeze([base] as const)` in `extend`.
   - **What it deletes / prevents:** Eliminates mutable shared state on built `Schema` objects and avoids allocating a fresh empty `[]` for every root schema.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). rootSchema sets `bases: []` (schema/schema.ts:532) and extend sets `bases: [base]` (:760), and ownValue freezes only the top-level value (schema/protocol.ts:376-385), so a caller can mutate a built schema's bases while its statements, listed and arguments are frozen. No engine code reads value.bases, so the harm is limited to a mutable array on a public readonly value; freeze both. At `packages/engine/src/schema/schema.ts:532`.

> **Status:** fixed 933bb5e3 — a root's bases is the frozen noBases and an extension's frozenTuple([base]); witness test/unit/schema/level-admission.test.ts, a root's and an extension's bases, each frozen.
