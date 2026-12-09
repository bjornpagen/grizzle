# Neon review: the laws model and the law IR (call 2 of 2)

Call `laws.2-r2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/laws/model/uniques.ts (with line numbers)`

## Findings (verbatim)

Only `packages/engine/src/laws/model/uniques.ts` was attached in this call (the other files in the manifest, including `ir/expr.ts`, `ir/law.ts`, `laws/model/model.ts`, `laws/model/plan.ts`, and downstream consumers of `uniques.ts`, were not attached; any dependency on unattached files is noted explicitly below).

1. **Defect**: `rangeObject` packs `[range, ...scalars]` into `compared`, which deduplicates `c.equal` via `dedupeNonEmpty` before returning, and then peels `[rangeField, ...equal]` off the front. That breaks in three ways:
   - The invariant check `equal.includes(rangeField)` is **dead code that can never fail**: `dedupeNonEmpty` keeps the first occurrence (`rangeField` at index `0`) and removes every subsequent `===`-equal element from `...equal`. If `scalars` erroneously contains or reads `rangeField`, `compared` silently strips it and `rangeObject`'s `defect` check never triggers.
   - If `range` is a law column whose term reads `0` fields (constant) and `scalars[0]` happens to be a range field, `c.equal[0]` silently mistakes that scalar column for `rangeField`; if `range`'s term reads two or more fields `[r, s]`, `s` silently leaks into `equal` as an equality-compared scalar field.
   - `rangeObject` also computes `held` / `reach` inside `compared` and immediately discards `c.reach`.
   - **Where**: `packages/engine/src/laws/model/uniques.ts:215, 244-262`
   - **Change**: Extract a per-column decoder `decodeColumn(relation, column, lawColumns)` that returns `{ readonly field: LawField | undefined; readonly guards: ReadonlyArray<ScalarExpr>; readonly held: HeldColumn | undefined } | undefined` (enforcing at most one read field per column term; see Finding 2). In `rangeObject`, decode `range` separately from `scalars`:
     ```ts
     const decodedRange = decodeColumn(relation, range, lawColumns)
     if (decodedRange === undefined) {
     	return undefined
     }
     const rangeField = decodedRange.field
     if (rangeField === undefined || !isRangeField(rangeField)) {
     	defect(
     		`a range key's range column, a range field's values, of ${relation.name}, which the law model planned`
     	)
     }
     ```
     Then decode `scalars` separately into `equal` (deduplicated) and merge guards from `decodedRange.guards` and every decoded scalar, and check `if (equal.includes(rangeField))` against that separately decoded `equal`.
   - **Deletes**: The `[range, ...scalars]` round-trip pack/unpack (`lines 251, 255`), the dead `equal.includes(rangeField)` check over an already-deduplicated array (`line 256`), and the unused `held` / `reach` work for `WithoutOverlaps`.
   - **Makes impossible**: Silently dropping a range field that also appears in `scalars`, mistaking a scalar column for the range column when `range` reads `0` fields, or leaking extra fields read by `range`'s term into `equal`.

> **Verdict: ADAPTED** (S-ISO, small, P4). rangeObject (laws/model/uniques.ts:244-262) folds the range column in with the scalars and then splits it back out, so its defect check for a missing range can never fire. Better: decode the range column separately from the scalars, so the check guards something real. It is not reachable as a bug, since a term reads one LawField. At `packages/engine/src/laws/model/uniques.ts:244`.

> **Status:** fixed 6fffa117 — rangeObject reads its range column apart from its scalar columns (laws/model/uniques.ts), so its defect check, one range field no scalar column reads, guards something real; byte-identical.

2. **Defect**: `compared` and `readsOf` have three soundness/correctness defects in law-column decoding plus a string sentinel:
   - **Unchecked law-column reads in guards**: `lines 187-190` check whether `native.value.term` reads any column outside `relation.fields` (such as a drawn law column) and return `undefined` if so, but `lines 191-197` call `readsOf(relation, g)` on each guard `g` without performing that check. Because `readsOf` filters `relation.fields` by `names.has(f.name)`, any drawn/law column read by a guard is silently dropped from `g.reads`, producing a `UniqueGuard` whose `predicate` references a column absent from `reads` and from declared row fields.
   - **Set size vs raw array length (and duplicate AST walk)**: `readsOf` wraps `fieldReads([predicate])` in `new Set(...)`, while `line 188` calls `fieldReads([native.value.term])` a second time and compares `fields.length` against the raw array `.length`. (`packages/engine/src/ir/expr.ts` was not attached, so whether `fieldReads` deduplicates is unverified here; if it does not, any term referencing the same declared field twice falsely trips `line 188` and drops the unique object / marks `named: false`.)
   - **Multi-field terms silently accepted**: `lines 152-154` state the soundness contract—"A column's term reads at most one field of its own row, injective where defined, so two rows agree at it where they agree at the field it reads"—yet `line 198` uses `appendAll(equal, fields)` and accepts `fields.length > 1`. Treating a multi-field term (e.g., `a + b`) as tuple equality on `[a, b]` is unsound (`(1, 4)` and `(2, 3)` conflict on `a + b` without agreeing on `(a, b)`).
   - **Sentinel `"another term"`**: `held` is typed `Array<HeldColumn | "another term">`, then `flatMap`-filtered and length-compared against `held.length` (`lines 173, 199-208, 217-220`), alongside a redundant `!isNonEmpty(others)` check.
   - **Where**: `packages/engine/src/laws/model/uniques.ts:151-222, 264-268`
   - **Change**: Replace `readsOf` with a single checked resolver used by **both** `native.value.term` and every `g` in `native.value.guard`:
     ```ts
     const declaredReads = (
     	relation: LawRelation,
     	expr: ScalarExpr
     ): ReadonlyArray<LawField> | undefined => {
     	const names = new Set(fieldReads([expr]))
     	const fields = relation.fields.filter((f) => names.has(f.name))
     	return fields.length === names.size ? fields : undefined
     }
     ```
     In `decodeColumn` / `compared`, return `undefined` if `declaredReads` returns `undefined` for `term` **or** any guard `g`; enforce the single-field invariant on `term` (`if (fields.length > 1) defect(...)`); and track `let held: Array<HeldColumn> | undefined = []` (set to `undefined` on any non-column term), computing `reach: held !== undefined && isNonEmpty(held) ? { kind: "index", columns: held } : { kind: "fields" }`.
   - **Deletes**: The duplicate `fieldReads([native.value.term])` call (`line 188`), `appendAll` import and call (`lines 1, 198`), the `"another term"` sentinel array, `flatMap`, `index.length === held.length`, and `!isNonEmpty(others)` (`lines 173, 199-208, 217-220`).
   - **Makes impossible**: Silently dropping non-declared column reads from guard expressions, falsely classifying a term that reads one declared field twice as reading a law column, silently treating a multi-field non-injective law column as tuple equality, or carrying sentinel strings inside `held`.

> **Verdict: REJECTED**. Each ResolvedTerm carries exactly one `column: LawField` (analysis/theory/laws.ts:308), so a compared term never reads several fields. Guards are selection conjuncts over the relation's own fields, and fieldReads dedupes reads (ir/expr.ts:1271), so readsOf (laws/model/uniques.ts:265) is correct for everything that reaches it. At `packages/engine/src/laws/model/uniques.ts:160`.

> **Status:** wrong — each ResolvedTerm carries one `column: LawField` (analysis/theory/laws.ts ResolvedTerm), so a compared term reads one field, and a guard is a selection conjunct over its relation's own fields whose reads fieldReads dedupes (ir/expr.ts), so readsOf (laws/model/uniques.ts) holds every field a guard or term reads, once.

3. **Defect**: `projected` discards `c.reach` whenever `c.within` is empty and tags the result as `{ kind: "key", equal: c.equal }`, making an unguarded `UNIQUE` over law columns indistinguishable from a plain-field `UNIQUE (equal)`. `projected` is only called when `plainFields(o.columns)` returned `undefined` (at least one column is a law column)—for instance, a `UNIQUE` over `(const_col, a)` or `(pred(a))` or `(copy_a)` with empty `guard`. Promoting it to `kind: "key"` erases both cases:
   - Where `c.reach` was `{ kind: "fields" }` (e.g., `UNIQUE (pred_a)` or `UNIQUE (const_col, a)`), PostgreSQL's index does **not** cover `WHERE a = $1` (violating the invariant that a keyed read is covered by an index) and does not match `ON CONFLICT (a)`.
   - Where `c.reach` was `{ kind: "index" }` (an unguarded column copy `UNIQUE (copy_a)`), `projected` throws away the exact `HeldColumn` mapping needed to probe via `copy_a`'s index.
   *(Note: `laws/model/plan.ts` and downstream consumers of `UniqueObject` were not attached, so which unguarded law-column `UNIQUE`s `plan.ts` emits and how callers consume `kind: "key"` could not be checked in those files; however, `projected` explicitly handles `c.within.length === 0` at `lines 224-225, 236-238`.)*
   - **Where**: `packages/engine/src/laws/model/uniques.ts:66-95, 224-240, 288-292`
   - **Change**: Reserve `kind: "key"` exclusively for plain-field unique constraints (`PrimaryKey` and plain-field `Unique`, where `equal` literally is the constraint's index columns). Keep every law-column scalar `UNIQUE` carrying `reach`—either as a single arm:
     ```ts
     | {
     		readonly kind: "projected"
     		readonly equal: NonEmptyReadonlyArray<LawField>
     		readonly within: ReadonlyArray<UniqueGuard>
     		readonly reach: GuardedReach
       }
     ```
     (if no downstream caller requires `within` to be `NonEmptyReadonlyArray`), or as `{ kind: "projected"; equal; reach }` (unguarded) alongside `{ kind: "guarded"; equal; within: NonEmptyReadonlyArray<UniqueGuard>; reach }`.
   - **Deletes**: The lossy `first === undefined ? { ...named, kind: "key", equal: c.equal } : ...` downgrade in `projected` (`lines 236-239`) (and, with the single `"projected"` arm, the `w.kind === "key"` special-case split in `subsumes`).
   - **Makes impossible**: Treating a `UNIQUE` over law columns (`pred`, constant, or copy columns) as if PostgreSQL held a plain B-tree unique index directly on `equal`, or losing `HeldColumn` index reach on total law columns.

> **Verdict: ADAPTED** (S-ISO, small, P3). projected (laws/model/uniques.ts:226-240) turns an unguarded UNIQUE over a law column into role 'key' over the fields, so atObject (write/probe.ts:148-176) probes by fields instead of through the UNIQUE's own index. Better: keep the law-column reach for unguarded law-column uniques, so the probe reads the index that enforces the constraint. Neon's wider rework is not needed. At `packages/engine/src/laws/model/uniques.ts:226`.

> **Status:** fixed 6fffa117 — no UNIQUE over law columns is unguarded: a selected side's term and every predicate are guarded (laws/model/plan.ts termColumn), and a reference's constant source, the one total law column, stands in no UNIQUE, so projected forms only the guarded arm, its reach kept, and an unguarded one is a defect; the downgrade to a key over fields is deleted, byte-identical.

4. **Defect**: `UniqueObject`'s `"range"` arm uses two independent possibly-empty arrays (`equal: ReadonlyArray<LawField>` and `within: ReadonlyArray<UniqueGuard>`), admitting the illegal state `(equal: [], within: non-empty)` that `relationLaws` forbids. As a result:
   - `relationLaws` constructs `uniques`, freezes it, runs `beyondPrimary`, freezes `beyond`, and only then scans `own` at `lines 458-469` to throw `Refusal(unsupported(...))`.
   - `PrimaryKeyObject` duplicates `UniqueObject`'s `"key"` and `"range"` arms with a dummy `readonly within: readonly []` field (`line 107`) solely to remain assignable to `UniqueObject`, which in turn forces a runtime `object.within.length === 0` check plus `{ ...object, within: [] }` shallow clone (`lines 322-323`) and `within: []` in `primaryObject` (`line 403`).
   - **Where**: `packages/engine/src/laws/model/uniques.ts:80-109, 130-139, 244-262, 320-324, 403, 458-469`
   - **Change**: Split the range arm of `UniqueObject` into unguarded and guarded variants, mirroring `"key"` vs `"guarded"`:
     ```ts
     | {
     		readonly kind: "range"
     		readonly equal: ReadonlyArray<LawField>
     		readonly range: RangeField
       }
     | {
     		readonly kind: "guardedRange"
     		readonly equal: NonEmptyReadonlyArray<LawField>
     		readonly range: RangeField
     		readonly within: NonEmptyReadonlyArray<UniqueGuard>
       }
     ```
     Define `export type PrimaryKeyObject = Extract<UniqueObject, { readonly kind: "key" | "range" }>`. In `rangeObject` (receiving `relation: RelationInfo` so `relation.loc` is in hand; see Finding 7), parse directly into `"range"` when `within` is empty, `"guardedRange"` when both `within` and `equal` are non-empty, and throw `Refusal(unsupported(relation.loc, ...))` immediately when `within` is non-empty and `equal` is empty. *(Callers outside `uniques.ts` switching on `UniqueObject["kind"]` were not attached and update in the same hard cutover.)*
   - **Deletes**: The duplicated `PrimaryKeyObject` type definition and its dummy `within: readonly []` field (`lines 99-109`), the post-hoc `guardedRange` scan and late refusal in `relationLaws` (`lines 458-469`), the `object.within.length === 0` check and `{ ...object, within: [] }` clone (`lines 322-323`), `within: []` in `primaryObject` (`line 403`), and the empty `within.flatMap(...)` pass on unguarded `"range"` in `readFields` (`line 137`).
   - **Makes impossible**: Constructing or passing a guarded range-alone `UniqueObject`, omitting the empty-`equal` check in downstream write probes or pair checks, or letting `PrimaryKeyObject` drift from the unguarded arms of `UniqueObject`.

> **Verdict: ACCEPTED** (S-ISO, small, P4). The range arm of UniqueObject (laws/model/uniques.ts:89-94) admits an empty equal list beside guards, a key the write probe cannot read. It is refused only later, when the relation's objects are assembled (:458-469), and PrimaryKeyObject repeats the range arm with `within: readonly []` (:99-109). Refusing at formation and sharing one range shape removes the late path. At `packages/engine/src/laws/model/uniques.ts:89`.

> **Status:** fixed 6fffa117 — the range arm is RangeOverEvery, under no guard, or RangeOverSelection, its compared fields and its guards each non-empty, and PrimaryKeyObject is over the same shapes (laws/model/uniques.ts); rangeObject refuses a range-alone key over a selection where it forms it, so the late scan in relationLaws and its clone are deleted; byte-identical.

5. **Defect**: `subsumes` unconditionally rejects every range object (`w.kind !== "range" && u.kind !== "range"`), and `beyondPrimary` breaks ties between mutually-subsuming objects solely by index order (`j < i`) without considering index `reach`:
   - **Missed range subsumption**: Neither of these cases depends on range non-emptiness:
     1. A scalar `w` (`key` / `guarded` / `projected`) subsumes a range `u` whenever `w.equal ⊆ u.equal` and `guardsOf(w) ⊆ guardsOf(u)` (two facts conflicting on `u` agree on `u.equal ⊇ w.equal` and meet `u.within ⊇ w.within`, so they already conflict on `w`).
     2. A range `w` subsumes a range `u` whenever `w.range === u.range`, `w.equal ⊆ u.equal`, and `guardsOf(w) ⊆ guardsOf(u)` (e.g., a temporal relation with PK `(id, valid WITHOUT OVERLAPS)` and a `PERIOD` FK target superkey `(id, extra, valid WITHOUT OVERLAPS)` or a guarded side on `(id, valid)`).
     Rejecting both causes `beyondPrimary` to keep redundant range objects in `beyond`, emitting unnecessary GiST probes and abort checks on writes.
   - **Unindexed tie-break**: When two objects in `uniques.others` mutually subsume (`subsumes(w, u) && subsumes(u, w)`—identical `equal` fields and `within` guards), `j < i` keeps the earlier object even if it has `reach: { kind: "fields" }` (e.g., a `pred` term with no usable index) and the later one has `reach: { kind: "index" }` (or is a plain `key`). *(Note: if preserving law-order `LawId` reporting on simultaneous violation is required, keep the earlier object's `Named` metadata while adopting the indexed `reach`, or prefer the indexed object.)*
   - **Where**: `packages/engine/src/laws/model/uniques.ts:364-388`
   - **Change**: Extend `subsumes` (a reflexive, transitive preorder) across all `UniqueObject` arms, and drop the redundant `| PrimaryKeyObject` union on `w`:
     ```ts
     const subsumes = (w: UniqueObject, u: UniqueObject): boolean =>
     	w.equal.every((f) => u.equal.includes(f)) &&
     	guardsOf(w).every((g) => guardsOf(u).some((h) => sameGuard(h, g))) &&
     	(w.kind !== "range" && w.kind !== "guardedRange"
     		? true
     		: (u.kind === "range" || u.kind === "guardedRange") && w.range === u.range)
     ```
     In `beyondPrimary`, rank reachability

> **Verdict: ACCEPTED** (S-ISO, small, P3). subsumes (laws/model/uniques.ts:370-374) is always false when the subsumed object is a range object, so beyondPrimary (:379-388) keeps range uniques that a scalar key already implies, and every write probes them through GiST. A scalar w whose equal fields and guards are among u's implies u soundly, because two facts that conflict at u already conflict at w. Extending subsumes to that case removes the extra probes; a performance regression is a bug. At `packages/engine/src/laws/model/uniques.ts:370`.

> **Status:** fixed 9dad24d2 — objectSubsumes lets a scalar object, or a range object over the same range, imply a range object comparing its fields under its guards, so beyondPrimary probes no range key a key implies (laws/model/uniques.ts). Witness test/unit/laws/model/beyond-primary.test.ts theObjectsBeyondAPrimaryKeyHoldApartWhatItsUniqueObjectsDoEachTwoFactsNoOtherDoesARangeKeyAKeyImpliesNone, its kept case `:-:0.0.1.0.0.1.1.0.1.0` red before the fix. Found fixing it, db12caaf: an insert's checks are the law model's objects beyond its primary key (write/insert/unique.ts), so a range key over every fact is checked beside one over a selection, and a 23505 at an object a guarded key implies is an unseen occupant; witness test/unit/write/insert/probed-objects.test.ts anInsertsGateAndAnEntrysProbesHoldApartWhatAUniqueObjectDoesAndAnUnseenOccupantIsMetWhereTheGateHoldsEveryConflict, its kept cases `:-:1.0.1.2.1.1.1.1.2` and `:-:0.1.1.0.0.1.0.1.2.1` red before. Follow-up 35eb41df: impliedKeysOf (laws/model/plan.ts) implies a range key with one range term that a scalar key of its relation implies, unless a coverage references its side, so it installs no WITHOUT OVERLAPS, GiST index or law column, and a range-alone key over a selected side so implied is accepted where rangeObject refused it; witness test/unit/laws/model/implied-keys.test.ts aRangeKeyAScalarKeyImpliesInstallsNoWithoutOverlapsOfItsOwnUnlessDeclaredOrCovered, two kills; byte-identical over grizzle's own config and qti-pie's pantry and ledger. Typing UniqueObject's scalar arms so objectSubsumes' scalar-implies-range case reads a type, not its argument, is declined: no scalar field type exists, the scalar arms are built from LawField columns wherever one is formed (laws/model/uniques.ts), and typing them reaches ir/law.ts and plan.ts or adds refusals at run time; objectSubsumes' doc states the argument.
