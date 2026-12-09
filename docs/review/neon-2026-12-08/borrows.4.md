# Neon review: isolation: the borrow checker (call 4 of 4)

Call `borrows.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/analysis/isolation/borrows.ts (lines 3696 to 3888; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **`packages/engine/src/analysis/isolation/borrows.ts` — `writtenRow` (lines 3737–3741) and `GeneratedLawColumn`:**
   > **Status:** fixed e2d0df8e, b3caba54 — GeneratedLawColumn holds `reads`, every written field its term and its guard read (program/isolation/input.ts generatedColumns, a generated field by its own reads), and writtenRow drops the column's kept binding when the write assigns any of them, where it tested `field` alone (test/unit/program/isolation/law-column-reads.test.ts); b3caba54 does the same for every stored generated column an update changes: the write's sets bind it at its generation over the row it makes (program/isolation/extract.ts regeneratedBinding), so a described put of a generated key's input borrows at the new value, where main borrowed at the old one (test/unit/program/isolation/regenerated-sets.test.ts, red at main); a key at a computing generation (h = sha256(p)) contained in a relation under a unit is now refused at compile (BorrowRefused, `law`), as the insert of the same row already is, a computed binding keying no unit, where main borrowed it at the found row's old digest; the witness's digest case holds the put's faults to the insert's.
   - **Defect:** `writtenRow` invalidates a generated law column's pre-update binding only when its value field `g.field` is assigned (`if (assigned.has(g.field)) assigned.add(g.column)`), ignoring every column referenced by the law column's guard predicate `φ` (`CASE WHEN φ THEN f END`, as documented on lines 3698–3699 and 3790).
   - **Why it matters:** This is a **borrow-checker soundness bug**. Suppose relation `R(id, kind, target_id)` has a generated law column `active_target = CASE WHEN kind = 'active' THEN target_id END` (`g.field = "target_id"`, guard references `kind`), and an `UPDATE` executes `UPDATE R SET kind = 'archived' WHERE active_target = $1`. Because `w.sets` assigns `kind` and not `target_id`, `assigned.has(g.field)` is `false`:
     1. `kept` retains the pre-update binding `active_target = $1` on the `present` row even though PostgreSQL now stores `NULL` in `active_target` (or flips it from `NULL` to `target_id` on an activating update).
     2. If `fields` includes `g.column`, `found` emits a `stored` binding asserting the post-update row's `g.column` still equals the pre-update row's value.
     Root cause in the representation (Representation-First, "make the state impossible / parse at the boundary"): `GeneratedLawColumn` records only its single carried field `field` and constant `pins`, discarding the full set of base columns the generation expression depends on (including non-equality guard predicates).
   - **Concrete change:** Parse the full set of base columns referenced by a generated law column's expression (`g.field` plus every column referenced anywhere in `φ`) once when constructing `GeneratedLawColumn`:
     ```ts
     export type GeneratedLawColumn = {
     	readonly column: string
     	readonly field: string
     	readonly dependsOn: ReadonlySet<string> // includes `field` and every column in guard φ
     	readonly pins: ReadonlyArray<ColumnPin>
     }
     ```
     In `writtenRow`, invalidate `g.column` whenever any column in `g.dependsOn` is assigned (PostgreSQL forbids generated columns from referencing other generated columns, so one pass is complete):
     ```ts
     for (const g of at.relations.get(w.relation)?.generated ?? []) {
     	for (const dep of g.dependsOn) {
     		if (assigned.has(dep)) {
     			assigned.add(g.column)
     			break
     		}
     	}
     }
     ```
   - **What it deletes & prevents:** Deletes the `g.field`-only special case and makes stale generated-column bindings (in both `kept` and `found`) after guard-column updates impossible to produce.

> **Verdict: ACCEPTED** (S-ISO, small, P1). writtenRow (analysis/isolation/borrows.ts:3737-3741) drops a law column's stored binding only when one of its g.field is assigned, ignoring the fields its guard reads (GeneratedLawColumn, analysis/isolation/facts.ts:99-104, records no guard reads). An update that flips the guard from false to true keeps the stored (NULL) binding in `found`, so the borrow is taken at the wrong key and the row the write lands on is not locked. Add the guard's read fields to the column's dependencies. At `packages/engine/src/analysis/isolation/borrows.ts:3737`.

2. **`packages/engine/src/analysis/isolation/borrows.ts` — `heldCheck` (lines 3809–3816), `UnitPlace`, and `KeyPlace`:**
   > **Status:** wrong — first read as real because heldCheck matched the two places' fields by array index, which looked order-dependent; it is not: no mismatch is reachable, as every UnitPlace is stated in its unit's key order (program/isolation/borrows.ts placeIn) over non-empty fields, so the match by index was a match by key field. 854e3595 deletes it all the same: heldCheck matches each key field by its key over the foreign key's ReferencePair pairs.
   - **Defect:** `heldCheck` matches `to.fields` against `from.fields` by array index `i` (`r.fields[at] === from.fields[i]?.field`) instead of by unit key field identity (`f.key`), does not check `from.fields.length === to.fields.length`, vacuously returns `true` when `to.fields` is empty, and uses `r.columns.indexOf(f.field)`, which inspects only the first matching column if two law columns carry the same target field. Meanwhile `KeyPlace.fields` and `UnitPlace.fields` are typed as `ReadonlyArray<UnitField>`, permitting empty places (forcing `isNonEmpty` checks in `referencingPlace` line 3783 and `pinnedSites` line 3804, while `heldCheck` omits it).
   - **Why it matters:** This is a **borrow-checker soundness bug** and violates "make illegal states unrepresentable" / "never re-validate inside":
     1. **False positive (unsound skip of a required borrow):** For a composite unit `U(a, b)`, if `from.fields` is `[{ key: "a", field: "x" }, { key: "b", field: "y" }]` and `to.fields` is `[{ key: "b", field: "c1" }, { key: "a", field: "c2" }]`, an FK mapping `x -> c1` and `y -> c2` (cross-wiring `a` to `b` and `b` to `a`) passes `heldCheck` as `true`. The borrow checker then skips borrowing `U(y, x)` for the FK check because the write holds `U(x, y)`.
     2. **False negative:** A valid FK matching `a -> a` and `b -> b` across differently ordered `from.fields` / `to.fields` returns `false`.
     3. **Vacuous truth / silent truncation:** Empty `to.fields` returns `true` regardless of `from.fields`, and extra fields in `from.fields` are ignored.
   - **Concrete change:** Make `fields` non-empty on both `UnitPlace` and `KeyPlace`, and take a `CarriedReference` (from item 3) in `heldCheck`, matching explicitly by `key`:
     ```ts
     type KeyPlace = {
     	readonly lock: BorrowLock
     	readonly fields: NonEmptyReadonlyArray<UnitField>
     }

     type UnitPlace = {
     	readonly unit: string
     	readonly fields: NonEmptyReadonlyArray<UnitField>
     }

     const heldCheck = (from: UnitPlace, r: CarriedReference, to: UnitPlace): boolean => {
     	if (from.unit !== to.unit || from.fields.length !== to.fields.length) {
     		return false
     	}
     	const fromByKey = new Map(from.fields.map((f) => [f.key, f.field]))
     	return (
     		fromByKey.size === to.fields.length &&
     		to.fields.every((f) => {
     			const fromField = fromByKey.get(f.key)
     			return (
     				fromField !== undefined &&
     				r.pairs.some((p) => p.to === f.field && p.from === fromField)
     			)
     		})
     	)
     }
     ```
   - **What it deletes & prevents:** Deletes `from.fields[i]?.field` optional chaining, the `r.columns.indexOf` / `at >= 0` parallel-array indexing, and the repeated `isNonEmpty(...)` re-validations in `referencingPlace` and `pinnedSites`. Makes swapped-key false positives, order-dependent false negatives, length mismatches, empty-place vacuous truths, and missed duplicate carried target columns impossible.

> **Verdict: REJECTED**. UnitPlace and KeyPlace fields are NonEmpty and stated in the key's order (analysis/isolation/borrows.ts:176-181, 397-402), and both sides name the same unit, so a positional match is a match by key field. No mismatch can be built through the constructors. At `packages/engine/src/analysis/isolation/borrows.ts:176`.

3. **`packages/engine/src/analysis/isolation/borrows.ts` — `carriedReference`, `referencingPlace`, and `pinnedSites` (lines 3696–3712, 3767–3807):**
   > **Status:** fixed 854e3595 — checkedPlace resolves each key field of the referenced unit by itself, at the referencing field that carries it, else at the constant the referenced columns' guards pin it at (CarriedReference `pins`), so a key carried in part and pinned in part is bound where it was refused `check` (test/unit/analysis/isolation/composite-checks.test.ts); Reference holds ReferencePair pairs, zipped once in program/isolation/input.ts nativeReferences, and carriedReference, referencingPlace, pinnedSites and every indexOf over its fields and columns are gone.
   - **Defect:** Four coupled representation defects across the foreign-key resolution path:
     1. **Phase conflation on `Reference`:** `carriedReference` rewrites law column names (`g.column`) into row field names (`g.field`) and returns the exact same type `Reference`. `pinnedSites` requires the raw/as-stated `Reference` (documented only in a comment on line 3788) and silently returns `[]` if given a carried `Reference`; `referencingPlace` and `heldCheck` require the carried `Reference` and silently miss law columns if given a raw `Reference`.
     2. **All-or-nothing split drops composite keys:** Because `carriedReference` discards the target law columns' `pins`, key resolution is split into two separate functions: `referencingPlace` (succeeds only when 100% of `place.fields` come from `r.columns`) and `pinnedSites` (succeeds only when 100% of `place.fields` come from `g.pins`).
     3. **Parallel arrays & `-1` sentinel indexing:** `Reference` stores `fields` and `columns` as two uncoupled `ReadonlyArray<string>`s, forcing `r.fields[r.columns.indexOf(f.field)]` (relying on `arr[-1] === undefined`), ignoring duplicate carried target columns, and linearly scanning `at.relations.get(...)?.generated` inside `.map(...)` on every column.
     4. **Ad-hoc absence & duplicate pins:** `referencingPlace` allocates two intermediate arrays (`map` + `flatMap`) and returns `KeyPlace | undefined`; `pinnedSites` returns a 0-or-1-element `ReadonlyArray<KeySite>` instead of `Option` and silently takes the first pin via `pins.find(...)` even if two law columns in `r.columns` pin the same field to conflicting constants.
   - **Why it matters:** This is a **real missed-case bug (false refusal)** plus a silent type-confusion trap. Any target relation whose unit has a composite key `(k1, k2)` where `k1` is carried by an FK column (`org -> test_org`) and `k2` is pinned by the target law column's guard (`CASE WHEN series = 'test' THEN org END`) fails **both** `referencingPlace` (`series` is not in `r.columns` → `undefined`) and `pinnedSites` (`org` is not in `pins` → `[]`), causing the borrow checker to reject a valid borrowable FK. Violates SKILL.md rules 1 (sum types, no `-1` sentinel), 2 (parse once at the boundary), 3 (use `Option` for absence), and "one implementation per concept".
   - **Concrete change:** Index `generated` by column name (`ReadonlyMap<string, GeneratedLawColumn>`) on `BorrowInstallation`'s relation metadata, parse raw `Reference` once into a distinct `CarriedReference` type that keeps both column pairs and target guard pins, and collapse `referencingPlace` + `pinnedSites` into one `referenceTargetPlace` returning `Option.Option<TargetKeyPlace>`:
     ```ts
     type CarriedPair = {
     	readonly from: string
     	readonly to: string
     }

     type TargetPin =
     	| { readonly kind: "constant"; readonly source: KeySource }
     	| { readonly kind: "conflict" }

     type CarriedReference = {
     	readonly relation: string
     	readonly pairs: NonEmptyReadonlyArray<CarriedPair>
     	readonly targetPins: ReadonlyMap<string, TargetPin>
     }

     type TargetKeyField =
     	| { readonly kind: "pinned"; readonly key: string; readonly source: KeySource }
     	| { readonly kind: "field"; readonly key: string; readonly from: NonEmptyReadonlyArray<string> }

     type TargetKeyPlace = {
     	readonly lock: BorrowLock
     	readonly fields: NonEmptyReadonlyArray<TargetKeyField>
     }

     const carryReference = (
     	at: BorrowInstallation,
     	relation: string,
     	r: Reference
     ): CarriedReference => {
     	const fromGen = at.relations.get(relation)?.generatedByColumn
     	const toGen = at.relations.get(r.relation)?.generatedByColumn
     	const targetPins = new Map<string, TargetPin>()
     	const pairs = Array.map(r.pairs, ({ field, column }): CarriedPair => {
     		const toLaw = toGen?.get(column)
     		if (toLaw !== undefined) {
     			for (const p of toLaw.pins) {
     				const prev = targetPins.get(p.field)
     				targetPins.set(
     					p.field,
     					prev === undefined
     						? { kind: "constant", source: p.constant }
     						: prev.kind === "constant" && sameKeySource(prev.source, p.constant)
     							? prev
     							: { kind: "conflict" }
     				)
     			}
     		}
     		return {
     			from: fromGen?.get(field)?.field ?? field,
     			to: toLaw?.field ?? column
     		}
     	})
     	return { relation: r.relation, pairs, targetPins }
     }

     const referenceTargetPlace = (
     	place: KeyPlace,
     	r: CarriedReference
     ): Option.Option<TargetKeyPlace> =>
     	Option.map(
     		Option.all(
     			Array.map(place.fields, (f): Option.Option<TargetKeyField> => {
     				const pin = r.targetPins.get(f.field)
     				if (pin !== undefined) {
     					return pin.kind === "constant"
     						? Option.some({ kind: "pinned", key: f.key, source: pin.source })
     						: Option.none()
     				}
     				const from = r.pairs.filter((p) => p.to === f.field).map((p) => p.from)
     				return isNonEmpty(from)
     					? Option.some({ kind: "field", key: f.key, from })
     					: Option.none()
     			})
     		),
     		(fields): TargetKeyPlace => ({ lock: place.lock, fields })
     	)
     ```
     (Where `Reference` itself stores `pairs: NonEmptyReadonlyArray<{ readonly field: string; readonly column: string }>` instead of parallel `fields`/`columns` arrays.)
   - **What it deletes & prevents:** Deletes `pinnedSites`, deletes `referencingPlace`, deletes `carriedReference`'s raw-vs-carried type ambiguity, deletes `r.fields[r.columns.indexOf(...)]` (`-1` sentinel indexing), deletes repeated `at.relations.get(...)` and linear `generated.find(...)` scans, and deletes `KeyPlace | undefined` / 0-or-1-array encodings. Makes raw-vs-carried mixups a compile error, makes composite keys combining FK columns and target guard pins resolve uniformly in one path, and prevents conflicting guard pins from silently picking the first one.

> **Verdict: ADAPTED** (S-ISO, small, P2). referencingPlace (analysis/isolation/borrows.ts:3767-3776) and pinnedSites (3787-3807) each require every key field from one source, so a key whose fields come partly from a carried foreign key and partly from a guard pin gets a false BorrowRefused. Merge them into one per-field resolver (the FK pair, else the pin) and drop the -1 indexOf sentinel; Neon's new types are more than this needs. At `packages/engine/src/analysis/isolation/borrows.ts:3767`.

4. **`packages/engine/src/analysis/isolation/borrows.ts` — `SiteRead` and `writtenRow` (lines 3726–3735, 3761–3764):**
   > **Status:** fixed ec2c37ad — siteOf returns a PlacedSite carrying its read's place (`index`, PlacedRead `at.read`), which writtenRow's stored binding names; the indexOf and its defect are gone.
   - **Defect:** `writtenRow` asserts at entry that `site.read` stands by reference identity inside `site.reads` (`const read = site.reads.indexOf(site.read); if (read < 0) defect("a placed read stands in its body's reads")`), doing an O(n) linear scan even on `w.op === "insert"` where `read` is unused. Then on exit it returns `{ read: { ...site.read, group: isNonEmpty(bound) ? { bound } : undefined }, reads: site.reads }` — a freshly allocated `read` object that is **not** in `site.reads`, so `result.reads.indexOf(result.read) === -1`.
   - **Why it matters:** `writtenRow` returns a `SiteRead` that **violates its own precondition**, so passing its return value back to `writtenRow` or any other consumer asserting `SiteRead`'s invariant crashes with an internal compiler error (`defect`). Violates SKILL.md rules 1 and 2: two distinct concepts (a read placed at a known index in `reads` vs. synthetic row bindings whose `stored` references point back into `reads`) are collapsed into one type, forcing a runtime `indexOf` recovery + `defect` guard.
   - **Concrete change:** Split the two types so `PlacedRead` carries its `index` directly (constructed once where reads are placed) and `SiteBindings` represents a (possibly synthetic) row view:
     ```ts
     type SiteBindings = {
     	readonly read: ReadFact
     	readonly reads: ReadonlyArray<ReadFact>
     }

     type PlacedRead = SiteBindings & {
     	readonly index: number
     }
     ```
     Every `PlacedRead` is directly assignable to `SiteBindings` with zero copying, while `writtenRow` returns `SiteBindings`, never `PlacedRead`. Inside `writtenRow`, use `site.index` directly in O(1).
   - **What it deletes & prevents:** Deletes `site.reads.indexOf(site.read)` and the `if (read < 0) defect("a placed read stands in its body's reads")` check entirely. Makes passing a synthetic written row where a placed body read is required a compile error, and eliminates the O(n) scan on every `writtenRow` call.

> **Verdict: ADAPTED** (S-ISO, small, P4). The synthetic read never re-enters writtenRow (its callers at analysis/isolation/borrows.ts:2717 and 2797 pass it to writtenKey), yet its index is recovered by indexOf with a defect at 3732. Carry the read's index from siteOf (1367) and delete the lookup and the defect. At `packages/engine/src/analysis/isolation/borrows.ts:3732`.

5. **`packages/engine/src/analysis/isolation/borrows.ts` — `writtenRow` (lines 3726–3765) and `WriteFact` / `Made`:**
   > **Status:** fixed ec2c37ad — writtenRow takes the row a write writes, a WrittenRow (`inserted` or `updated` with what it assigns, or `removed`) that writtenRows makes once per write, in place of (WriteFact, Made), and binds each of `fields` once; the repeated bindings were equal, so no borrow moved.
   - **Defect:** Two bugs/defects in `writtenRow`'s inputs and `found` construction:
     1. **Duplicate `stored` bindings & O(|fields| × |kept|) scan (lines 3744–3750):** `fields.flatMap` checks `assigned.has(field) || kept.some((b) => b.field === field)` without tracking fields already emitted into `found`. PostgreSQL allows a foreign key to repeat a referencing column (`FOREIGN KEY (x, x) REFERENCES t(a, b)`), in which case `fields` contains `"x"` twice and `found` emits duplicate `{ field: "x", by: { kind: "stored", ... } }` entries into `bound`, while scanning `kept` linearly per field.
     2. **Illegal `(WriteFact, Made)` product states (lines 3736, 3745):** Taking `w: WriteFact` (where `w.op` is `"insert" | "update" | "delete"` and `w.sets` is present unconditionally even on `"delete"`) beside `makes: Made` (`"present" | "absent"`) creates 6 combinations, 2 of which are illegal (`(insert, absent)` and `(delete, present)`), and forces branches (`makes === "present" ? w.sets : []`, `w.op === "insert" ? [] : ...`) plus wasted `generated` iteration on `absent`.
   - **Why it matters:** Duplicate `stored` bindings corrupt `bound` (and can multiply downstream `KeySite` combinations) on legal PostgreSQL FKs; quadratic `kept.some(...)` exceeds the first-principles linear bound; and illegal `(op, makes)` states violate SKILL.md rules 1 and 6 (discriminated union arms carrying exactly their own fields, exhaustive `switch` ending in `never`).
   - **Concrete change:** Discriminate `WriteFact` by `op` so `"delete"` carries no `sets`, and pass a 3-arm `RowEffect` to `writtenRow`, deduplicating `found` via one `covered` set:
     ```ts
     type RowEffect =
     	| {
     			readonly kind: "inserted"
     			readonly relation: string
     			readonly sets: ReadonlyArray<FieldSet>
     			readonly site: SiteBindings
     	  }
     	| {
     			readonly kind: "updated"
     			readonly relation: string
     			readonly sets: ReadonlyArray<FieldSet>
     			readonly site: PlacedRead
     	  }
     	| { readonly kind: "removed"; readonly site: PlacedRead }

     const storedBindings = (
     	site: PlacedRead,
     	covered: Set<string>,
     	fields: ReadonlyArray<string>
     ): ReadonlyArray<FieldBinding> => {
     	const out: Array<FieldBinding> = []
     	for (const field of fields) {
     		if (!covered.has(field)) {
     			covered.add(field)
     			out.push({ field, by: { kind: "stored", at: [{ uses: [], read: site.index, field }] } })
     		}
     	}
     	return out
     }

     const writtenRow = (
     	at: BorrowInstallation,
     	effect: RowEffect,
     	fields: ReadonlyArray<string>
     ): SiteBindings => {
     	switch (effect.kind) {
     		case "removed": {
     			const kept = effect.site.read.group?.bound ?? []
     			const covered = new Set(kept.map((b) => b.field))
     			const found = storedBindings(effect.site, covered, fields)
     			if (!isNonEmpty(found)) {
     				return effect.site
     			}
     			const bound = [...kept, ...found].toSorted((a, b) => compareStrings(a.field, b.field))
     			return { read: { ...effect.site.read, group: { bound } }, reads: effect.site.reads }
     		}
     		case "inserted":
     		case "updated": {
     			const assigned = new Set(effect.sets.map((s) => s.field))
     			for (const g of at.relations.get(effect.relation)?.generated ?? []) {
     				for (const dep of g.dependsOn) {
     					if (assigned.has(dep)) {
     						assigned.add(g.column)
     						break
     					}
     				}
     			}
     			const kept = (effect.site.read.group?.bound ?? []).filter((b) => !assigned.has(b.field))
     			const covered = new Set(assigned)
     			for (const b of kept) covered.add(b.field)
     			const found =
     				effect.kind === "inserted" ? [] : storedBindings(effect.site, covered, fields)
     			if (!isNonEmpty(effect.sets) && !isNonEmpty(found)) {
     				return effect.site
     			}
     			const bound = [
     				...effect.sets.flatMap((s): ReadonlyArray<FieldBinding> =>
     					s.by.kind === "bound" ? [{ field: s.field, by: s.by.binding }] : []
     				),
     				...kept,
     				...found
     			].toSorted((a, b) => compareStrings(a.field, b.field))
     			return {
     				read: { ...effect.site.read, group: isNonEmpty(bound) ? { bound } : undefined },
     				reads: effect.site.reads
     			}
     		}
     		default: {
     			const _: never = effect
     			return _
     		}
     	}
     }
     ```
   - **What it deletes & prevents:** Deletes the `makes: Made` flag beside `w: WriteFact`, dummy empty `sets` on `delete`, quadratic `kept.some(...)`, `generated` scanning on `removed`, and requiring a `PlacedRead` on `inserted`. Makes `(insert, absent)`, `(delete, present)`, and duplicate `stored` bindings on repeated FK columns impossible.

> **Verdict: ADAPTED** (S-ISO, small, P4). A repeated referencing column yields duplicate bindings in `found` (analysis/isolation/borrows.ts:3744-3750), but they are equal, binding one field the same way, so harmless. The (op, makes) product is real but small: derive the row effect from the write itself (a delete carries no sets) instead of passing `makes` beside it, which removes the illegal pairs without Neon's three new types. At `packages/engine/src/analysis/isolation/borrows.ts:3744`.

6. **`packages/engine/src/analysis/isolation/borrows.ts` — `installationOrder` and `judgeLocks` (lines 3818–3888):**
   > **Status:** wrong — no duplicate reaches the lock order: units are Map keys, derived units come from the primaryKeys Map's keys (program/isolation/input.ts derivedUnitRelations), statements are deduplicated by text (schema/own.ts #collectStatements), and a series lock is named by its one relation; lockName prefixes each lock with its kind (`unit `, `series `, `rows `), so no two kinds collide.
   - **Defect:**
     1. **Duplicate entries bug in `LockOrder` (lines 3874–3885):** `placed` holds only the lock names returned by `lockOrder(...)`. The tail `[...declared, ...derived.map(...)].filter((lock) => !placed.has(lockName(lock)))` never deduplicates within the tail or updates `placed`, while `derived` is an un-deduplicated `ReadonlyArray<string>` (unlike `judgeLocks`, which deduplicates `upkeeps` with `new Set`). Any repeated relation in `derived` (or repeated `series` statement) silently appends duplicate `BorrowLock` entries into `LockOrder`. Also `.toSorted((a, b) => compareStrings(lockName(a), lockName(b)))` recomputes `lockName` O(n log n) times.
     2. **Leaky, split boundary representation (lines 3824, 3844–3859):** `installationOrder` and `judgeLocks` duplicate a 4-level inline structural slice of `model` (`theory.upkeeps[i].stored.declared.unit`, `owned.units: ReadonlyMap<string, unknown>`, `owned.statements: ReadonlyArray<OwnedStatement>`), re-scan raw `OwnedStatement`s for `s.kind === "series"` inside `analysis/isolation`, and accept the third lock kind (`derived: ReadonlyArray<string>`) as an uncoupled external parameter computed in `program/isolation/input.ts`.
   - **Why it matters:** Duplicate entries violate `LockOrder`'s invariant that every lock kind has a single unique rank; splitting the installation's lock universe across `model` + an uncoupled `derived` array lets a caller pass a mismatched or empty `derived` list without a type error; and scanning raw `OwnedStatement`s inside `analysis/isolation` violates "parse at the boundary; never re-validate inside" and "one owner per concept".
   - **Concrete change:** Parse the installation's lock catalog once at the `program/isolation/input.ts` boundary into a single `LockCatalog` of sets, and deduplicate + key-sort unplaced locks once in `installationOrder`:
     ```ts
     export type LockCatalog = {
     	readonly judgeUnits: ReadonlySet<string>
     	readonly declaredUnits: ReadonlySet<string>
     	readonly series: ReadonlySet<string>
     	readonly derived: ReadonlySet<string>
     }

     export const installationOrder = (
     	catalog: LockCatalog,
     	members: ReadonlyArray<BorrowsAt>
     ): Result.Result<LockOrder, CompileError> => {
     	const judge = [...catalog.judgeUnits]
     		.toSorted(compareStrings)
     		.map((unit): BorrowLock => ({ kind: "unit", unit }))
     	return Result.map(
     		Result.mapError(lockOrder(members, judge), (cycle) =>
     			CompileError.make({
     				_tag: "LockOrderCycle",
     				at: SourceLoc("the installation's served writes", []),
     				cycle
     			})
     		),
     		(order): LockOrder => {
     			const placed = new Set(order.map(lockName))
     			const extra = new Map<string, BorrowLock>()
     			const add = (lock: BorrowLock): void => {
     				const name = lockName(lock)
     				if (!placed.has(name)) {
     					extra.set(name, lock)
     				}
     			}
     			for (const unit of catalog.declaredUnits) add({ kind: "unit", unit })
     			for (const relation of catalog.series) add({ kind: "series", relation })
     			for (const relation of catalog.derived) add({ kind: "rows", relation })
     			return [
     				...order,
     				...[...extra.entries()]
     					.toSorted(([a], [b]) => compareStrings(a, b))
     					.map(([, lock]) => lock)
     			]
     		}
     	)
     }
     ```
   - **What it deletes & prevents:** Deletes `judgeLocks` as a separate nested-model extractor, deletes the duplicated 4-level inline `model` types and `ReadonlyMap<string, unknown>`, deletes `OwnedStatement` scanning from `analysis/isolation/borrows.ts`, deletes the uncoupled `derived: ReadonlyArray<string>` parameter, eliminates O(n log n) `lockName` recomputation during sorting, and makes duplicate lock entries in `LockOrder` structurally impossible.

> **Verdict: REJECTED**. derivedUnitRelations (program/isolation/input.ts:157-166) is built from the primaryKeys map's keys, units come from a Map, and each relation has one series, so no duplicate can arise. The slice-type remark is not a defect. At `packages/engine/src/program/isolation/input.ts:157`.
