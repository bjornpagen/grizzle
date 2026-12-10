# Neon review: analysis: theory, families, upkeep and the schema analysis (call 5 of 6)

Call `theory-rest.5`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/analysis/schema.ts (lines 600 to 2030; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Defect (`packages/engine/src/analysis/schema.ts`, `CheckedSchema` constructor: `#imports`, `#served`, `#importForms`, `admitted`, `admitServed`, and `within`'s `installed`)**: Unadmitted closed imports and served imports record dangling `DagDigest`s that crash level reads (`reading.kind === "within"`).
   - **Why it matters**: Real compiler crash bug and a three-state collapse (SKILL.md §1, §3). `admitted(formed, q, at)` returns `Result<CanonicalRelation, CompileError>` because a closed import of a derived relation or a served program may be inadmissible as a derived relation (explicitly documented on `admitServed`: "none where no derived relation may have it for its definition"). However, both the `closedImportsOf(r.desc.query)` loop and `admitServed(q)` push/insert `formed.form.digest` into `own` (`#imports`), `servedDigests` (`#served`), and `importForms` *before* checking `admitted(...)` and discard its `Result`. When admission returns `Err`, no entry is placed in `this.canonical`, leaving dangling digests in `#imports` and `#served`. Any subsequent level read (`reading.kind === "within"`) over that installation calls `admit(installed(digest))`, which calls `defined(installation.canonical.get(digest), ...)` and throws an internal compiler `defect`. Additionally, `#served: ReadonlyMap<QueryDesc, DagDigest>` collapses "the installation considered `q` and rejected it as inadmissible" with "the installation never saw `q`", and repeated inadmissible forms re-run `derivedDefinition` every time because `!canonical.has(digest)` stays `true`.
   - **Concrete change**: Track rejected digests locally during admission (`const rejected = new Set<DagDigest>()`), store admitted `CanonicalRelation` objects directly instead of raw digests, and represent served import outcomes with `Option`:
     ```ts
     type RealityImports = {
     	readonly imports: ReadonlyMap<string, ReadonlyArray<CanonicalRelation>>
     	readonly served: ReadonlyMap<QueryDesc, Option.Option<CanonicalRelation>>
     	readonly importForms: ReadonlyMap<InferredQuery, CanonicalRelation>
     }

     const admitOptional = (
     	formed: Formed,
     	query: QueryDesc,
     	at: Placement
     ): Option.Option<CanonicalRelation> => {
     	const existing = canonical.get(formed.form.digest)
     	if (existing !== undefined) {
     		return Option.some(existing)
     	}
     	if (rejected.has(formed.form.digest)) {
     		return Option.none()
     	}
     	const res = admitted(formed, query, at)
     	if (!res.ok) {
     		rejected.add(formed.form.digest)
     		return Option.none()
     	}
     	return Option.some(res.value)
     }
     ```
     In the `namedDerived` import loop, push `c` to `own` and set `importForms.set(q, c)` only when `Option.isSome(opt)`. In `admitServed`, record `served.set(q, opt)` and set `importForms.set(q, opt.value)` only when `Option.isSome(opt)`. In `within`:
     ```ts
     for (const c of own) {
     	admit(c)
     }
     ...
     for (const q of read.served) {
     	const entry = installationServed.get(q)
     	if (entry === undefined) {
     		defect("a level read within its installation serves only closed imports the installation saw")
     	}
     	served.set(q, entry)
     	if (Option.isSome(entry)) {
     		admit(entry.value)
     	}
     }
     ```
     **Deletes**: `installed(digest)` and its `defined(installation.canonical.get(digest), ...)` lookup, dangling-digest writes to `#imports`/`#served`/`#importForms`, and redundant `derivedDefinition` retries on shared rejected forms. **Eliminates**: `within` crashes on inadmissible imports and the entire class of dangling `DagDigest` lookups.

> **Verdict: ACCEPTED** (S-MODEL, small, P2). For a definition's closed imports and for served imports the admitted() Result is dropped (analysis/schema.ts:1273-1281, 1309-1321) after the digest is already recorded in #imports, #served and #importForms. A level read within the installation then calls admit(installed(digest)) and hits defined()'s defect (schema.ts:935-939, 959-966, 979-988): an internal error where the definition's refusal belongs. Propagate the refusal or record the digest only once admitted, as Neon proposes. At `packages/engine/src/analysis/schema.ts:1279`.

> **Status:** fixed bddd0860 — a definition's and a served program's closed imports hold the canonical relation their admission made (#imports a CanonicalRelation list, #served a CanonicalRelation or none, by one `importOf`), and an import no derived relation may have, whose admission refuses, is held as none, its definition reading it in place, so no digest is recorded that admission never made a relation of. A level read within reads the installation's relations by reference (within's installed() lookup by digest is deleted) and defects only on a served import its installation does not serve; test/unit/analysis/level-reading draws both imports, where main died on the internal invariant.

2. **Defect (`packages/engine/src/analysis/schema.ts`, `CheckedSchema` constructor `role` branch, `#definitionOf`, `#tables`, `wholeDerived`, `throughDefinitions`, `#stored`, `#storedForms`, `relation`)**: Broken handling of anonymous canonical relations in roles, split-truth partitioning of role-served derived relations, and unserved tables advertised in role `CanonicalForms`.
   - **Why it matters**: Real bugs + violation of one implementation per concept (SKILL.md §1, §5).
     1. `CheckedSchema.definition` states it serves "a named relation's and an anonymous canonical relation's alike, each by its name... a role's, over the role's own relations", and `role.#tables` explicitly serves anonymous stored canonical relations (`c?.holding.kind === "stored" && c.subject.reads.every(seesWhole)`). Yet `role.#definitionOf` queries `this.owned.relations[relation]`, refusing every anonymous canonical relation with `MalformedDescription` (breaking `role.expanded()` or write-invalidated reads of a served anonymous relation). It also re-checks aliases separately by name instead of by canonical digest.
     2. Neither `wholeDerived` nor `throughDefinitions` inserts served anonymous stored canonical relations into `role.#held`, so `role.relation(c.subject.name, loc)` hits `world.base.#held.has(name)` and refuses them with `OutsideRole`.
     3. Named derived relations are partitioned by two separate predicates: `wholeDerived` reads `read.role.wholeDerived`, whereas `#tables` and `throughDefinitions` recompute `c.subject.reads.every(roleSeesWhole(read.role))` (and `#tables` re-runs that scan on *every* `serves` and `storedImport` call). Any divergence between the two either drops a relation from `#held` (turning it into `OutsideRole`) or inserts it twice so `throughDefinitions` silently overwrites `wholeDerived`.
     4. `#stored()` filters `this.canonical` solely by `c.holding.kind === "stored"` without consulting `#tables`, so `role.rows(written).forms` advertises stored base tables the role can never serve.
   - **Concrete change**: Compute the role's served stored canonical relations **once** at construction and drive every derived-relation decision from that single set:
     ```ts
     const seesWhole = roleSeesWhole(read.role)
     const servedTables = new Set<DagDigest>()
     for (const c of read.base.canonical.values()) {
     	if (c.holding.kind === "stored" && c.subject.reads.every(seesWhole)) {
     		servedTables.add(c.digest)
     	}
     }
     ```
     - Build `wholeDerived` and `throughDefinitions` as the exact complement over `read.base.owned.relations` using `servedTables.has(c.digest)` (making overlap or omission impossible).
     - Add every anonymous stored canonical relation `c` with `servedTables.has(c.digest)` (where `read.base.owned.relations[c.subject.name] === undefined`) to `reads` from `read.base.#baseRelation(c.subject.name, c.subject.loc)` so `role.relation(c.subject.name, loc)` resolves it identically to reality.
     - Filter `#stored()` by `this.#servesTable(c)` so `role.#storedForms()` contains only tables that actually serve the role.
     - Resolve `role`'s `definition(relation)` through `#canonicalNamed.get(relation)` and cache by `c.digest`:
       ```ts
       const c = this.#canonicalNamed.get(relation)
       if (c === undefined) {
       	return refuse("MalformedDescription", SourceLoc(`derived ${relation}`, []), "a derived relation")
       }
       const cached = mode.definitions.get(c.digest)
       if (cached !== undefined) {
       	return cached
       }
       const ownedDerived = this.owned.relations[relation]
       const checked =
       	ownedDerived?.kind === "derived"
       		? unwrap(shapedDefinition(this, `derived ${relation}`, ownedDerived.desc.query, relation, ownedDerived.loc, mode.session)).checked
       		: unwrap(checkClosedImport(this, `derived ${c.subject.name}`, c.subject.query, mode.session))
       mode.definitions.set(c.digest, checked)
       return checked
       ```
     **Deletes**: Duplicate `read.role.wholeDerived` partition check, per-call `c.subject.reads.every(seesWhole)` scans, and redundant second map lookup in `#tables`. **Eliminates**: `MalformedDescription`/`OutsideRole` failures on anonymous canonical relations in roles, split-brain between `wholeDerived` and `#tables`, and unserved base tables leaking into role `CanonicalForms`.

> **Verdict: ADAPTED** (S-MODEL, small, P4). Not reachable: no role reader names an anonymous canonical relation, since storedImport is read only by reality's admission and the installation's theory (analysis/schema.ts:1082, analysis/theory/theory.ts:553) and the checker resolves only author-named relations, so the role #definitionOf refusal (schema.ts:806-812) and the missing #held entries never fire. Advertised unserved forms are filtered by serves before use (ir/derived.ts:213), so nothing leaks. Still compute the role's served stored canonical set once, by digest, and derive wholeDerived (schema/own.ts:3092), throughDefinitions (schema.ts:869-886) and #tables (schema.ts:835-838) from it. At `packages/engine/src/analysis/schema.ts:835`.

> **Status:** fixed ef145f5b — `#tables` is one set of canonical digests: reality's added as admission stores each, a role's computed once over its base's stored canonical relations whose definitions read only relations the role sees whole; serves, storedImport, wholeDerived and throughDefinitions all read it, and the per-name predicate (storedTables) is deleted.

3. **Defect (`packages/engine/src/analysis/schema.ts`, `CheckedSchema` class layout, 380-line constructor, closure fields `#definitionOf`, `#tables`, `#world`, `#claimed`, dead field `#determined`, and generic-widening casts)**: God-class mixing three worlds with closure fields that still leak V8 constructor context, dummy per-world fields, and redundant work in `role`.
   - **Why it matters**: Real memory-retention bug + illegal states representable (SKILL.md §1, §6).
     1. The comment on lines 908–914 documents a real V8 leak caused by `#definitionOf` capturing constructor locals and attempts to contain it with a `{ ... }` block. Because `#definitionOf` is assigned at line 890 (in the constructor's *outer* scope) and captures `definitions`, V8 still retains the entire outer constructor Context — including `known`, `members`, `storedDefinitions`, `units` (holding `regionFactsOf(...).containments`), `liveDefinition`, `live`, `namedDerived`, and `hold` — for the entire lifetime of every reality `CheckedSchema`.
     2. `entries` and `#worlds` are always empty on reality; `#imports` and `#served` are never read on roles (yet copied from `base`); `#world` and `#claimed` are dummy closures returning constants on reality; `#determined` is computed unconditionally at line 692 for *every* schema (including `role` and `within`), used once in `#ordinaryInfo`, and retained forever as dead state; `schemaContainments(owned)` and `#rosters` are recomputed for roles even though `owned === world.base.owned`.
     3. `this.world`'s generic parameter `World extends CheckedWorld` prevents TypeScript narrowing, forcing three manual `const ...: CheckedWorld = this.world` widenings (lines 712, 1185, 1368).
     4. `serves` and `storedImport` look up `c: CanonicalRelation` and then pass `string` to `#tables(relation)`, which performs a second `#canonicalNamed.get(relation)` lookup.
   - **Concrete change**: Replace the 4 closure fields, per-world empty fields, and 3-branch constructor with a discriminated `#mode: SchemaMode` union and three standalone builder functions (`buildRole`, `buildWithin`, `buildReality`) returning plain data:
     ```ts
     type SchemaMode =
     	| {
     			readonly kind: "reality"
     			readonly imports: ReadonlyMap<string, ReadonlyArray<CanonicalRelation>>
     			readonly served: ReadonlyMap<QueryDesc, Option.Option<CanonicalRelation>>
     	  }
     	| {
     			readonly kind: "role"
     			readonly base: CheckedSchema<RealityWorld>
     			readonly role: OwnedRole
     			readonly entries: ReadonlyArray<RoleEntry>
     			readonly worlds: ReadonlyMap<string, WorldRelation>
     			readonly servedTables: ReadonlySet<DagDigest>
     			readonly definitions: Map<DagDigest, AdmittedQuery>
     			readonly session: CheckSession
     			worldRows: WorldRows | undefined
     			claimed: ReadonlyMap<string, ClaimsMembership> | undefined
     	  }
     ```
     - Share `world.base.containments` and `world.base.#rosters` on roles (matching `patterns` and `#predicates`).
     - Compute `declaredDependencies(containments)` locally inside `buildReality` and pass it into `#ordinaryInfo`; delete the `#determined` field.
     - Implement `definition`, `worldRows`, `claimsMembership`, `relation`, `definitions`, and `#servesTable(c: CanonicalRelation): boolean` as ordinary prototype methods switching exhaustively on `this.#mode.kind` with a `never` check:
       ```ts
       #servesTable(c: CanonicalRelation): boolean {
       	switch (this.#mode.kind) {
       		case "reality":
       			return c.holding.kind === "stored" && this.canonical.has(c.digest)
       		case "role":
       			return this.#mode.servedTables.has(c.digest)
       		default:
       			return absurd(this.#mode)
       	}
       }
       ```
     **Deletes**: `#definitionOf`, `#tables`, `#world`, `#claimed`, `#worlds`, `#determined`, the `{ ... }` V8 context-isolation block, 3 `CheckedWorld` widening workarounds, `role`'s duplicate `schemaContainments`/`#rosters` work, and `role`'s pointless copies of `#imports`/`#served`. **Eliminates**: V8 closure-context memory leaks from constructor locals, world-invalid field access, and non-exhaustive world dispatch.

> **Verdict: ADAPTED** (S-MODEL, small, P3). The retention is real: #definitionOf, #world and #claimed are arrows made in the constructor's function scope (analysis/schema.ts:1066-1070), whose one V8 context also holds known, units (with its regionFacts containments), storedDefinitions, live and hold because the admission block's closures capture them (schema.ts:1033-1082), so every reality schema keeps them alive despite the block's stated intent (schema.ts:1086-1099). Build the kept closures through module-level factories, as storedTables already is (schema.ts:2098), or as prototype methods switching on the world. The full mode-union rewrite is unnecessary; roles sharing base.containments and #determined (schema.ts:744-745) is a minor extra. At `packages/engine/src/analysis/schema.ts:1066`.

> **Status:** fixed ef145f5b — worldRowsOf, canonicalDefinitions and roleDefinitions are module-level factories, so a schema keeps no admission state (known, units, storedDefinitions, live, hold) alive; #claimed is gone with RoleWorld `claims`.

4. **Defect (`packages/engine/src/analysis/schema.ts`, `CheckedSchema`: `#definitions`, `holdings`, `committedRows`, `definitionRows`)**: Denormalized parallel maps (`#canonicalNamed`, `holdings`, `#definitions`), eager wasted `#storedForms()` construction in `committedRows()`/`definitionRows()`, and O(|stored|) scanning in `definitionRows()`.
   - **Why it matters**: Violates single source of truth (SKILL.md §1) and causes an O(D²) performance bug across a schema's DDL fills/refills.
     1. Across all 3 construction paths and 4 mutation sites, `#canonicalNamed`, `holdings`, and `#definitions` hold the exact same key set with `holdings.get(k) === #canonicalNamed.get(k)?.holding` and `#definitions.get(k) === #canonicalNamed.get(k)?.definition`. Keeping three maps invites drift and triples map allocations/writes.
     2. `committedRows()` (`{ ...this.rows(noneWritten), forms: noForms }`) and `definitionRows(relation)` (`{ ...this.rows(noneWritten), forms: formsOf(...) }`) call `this.rows(noneWritten)`, eagerly evaluating `this.#storedForms()` (building `CanonicalForms` for every stored relation in the schema) and immediately overwriting and discarding `forms`.
     3. `definitionRows(relation)` computes `this.#stored().filter((c) => imported.has(c.digest))`, scanning every stored canonical relation in the schema for each derived relation (O(D²) across a schema with D stored derived relations).
   - **Concrete change**:
     - Delete `#definitions` completely; replace `readonly holdings: ReadonlyMap<string, DerivedHolding>` with `holding(relation: string): DerivedHolding | undefined { return this.#canonicalNamed.get(relation)?.holding }` (hard cutover at all call sites).
     - Extract a shared helper `#derivedRows(written: ReadonlySet<string>, forms: CanonicalForms): DerivedRows` and build `definitionRows` in O(|imports|) directly from `#importForms`:
       ```ts
       #derivedRows(written: ReadonlySet<string>, forms: CanonicalForms): DerivedRows {
       	return {
       		serves: (relation) => this.serves(relation, written),
       		definition: (relation) => this.definition(relation),
       		forms,
       		world: this.worldRows()
       	}
       }

       rows(written: ReadonlySet<string>): DerivedRows {
       	return this.#derivedRows(written, this.#storedForms())
       }

       committedRows(): DerivedRows {
       	return this.#derivedRows(noneWritten, noForms)
       }

       definitionRows(relation: string): DerivedRows {
       	const imported = new Map<DagDigest, CanonicalRelation>()
       	for (const q of closedImportsOf(this.canonicalOf(relation).subject.query)) {
       		const c = this.#importForms.get(q)
       		if (c !== undefined && this.#servesTable(c)) {
       			imported.set(c.digest, c)
       		}
       	}
       	return this.#derivedRows(noneWritten, formsOf([...imported.values()]))
       }
       ```
     **Deletes**: `#definitions`, `holdings`, 8 redundant `.set(...)` calls across construction paths, eager `#storedForms()` evaluation on `committedRows`/`definitionRows`, and the O(|stored|) scan in `definitionRows`. **Eliminates**: Map synchronization drift and O(D²) DDL `definitionRows` scaling.

> **Verdict: ADAPTED** (S-MODEL, small, P4). holdings and #definitions are always written beside #canonicalNamed with exactly its holding and definition (analysis/schema.ts:945-947, 973-975, 1230-1232, 1286-1288), so derive them from #canonicalNamed (a holding(name) reader in place of the holdings field). The eager #storedForms cost is a once-memoized value (schema.ts:1405) and the definitionRows scan (schema.ts:1388-1396) is negligible, so mapping imports through #importForms is a simplification, not a performance fix. At `packages/engine/src/analysis/schema.ts:656`.

> **Status:** fixed ef145f5b — holding(name) and holdings() read each name's canonical relation (#canonicalNamed), #definitionOf reads reality's by its canonical relation, and the `holdings` field and the #definitions map written beside #canonicalNamed are deleted.

5. **Defect (`packages/engine/src/analysis/schema.ts`, `CheckedSchema` constructor lines 920–935, 1015–1028: `formedLevel`, `formsAt`, `forms`)**: Sentinel `formedLevel = 0`, O(levels × N) rescanning of `namedDerived`, and a throwaway `forms` map requiring `defined(forms.get(r))`.
   - **Why it matters**: Violates SKILL.md §1 (no sentinel values) and §2 (don't throw away proof into a side-table). Initializing `let formedLevel = 0` silently skips forming any level-0 derived relation (crashing at `defined(forms.get(r), ...)`). Because `namedDerived` is already sorted `byLevelThenName`, rescanning the entire array on every level transition is gratuitously quadratic in levels × relations, and putting `{ r, formed }` into a `Map` forces a runtime `defined(...)` assertion on lookup.
   - **Concrete change**: Partition the already-sorted `namedDerived` into contiguous per-level slices in a single O(N) pass, pair each `r` directly with its `formed`, and iterate level-by-level:
     ```ts
     for (const level of contiguousRuns(namedDerived, (r) => r.desc.level)) {
     	const formedLevel = level.map((r) => {
     		const formed = formOf(r.desc.query, `derived ${r.name}`)
     		if (!namedForms.has(formed.form.digest)) {
     			namedForms.set(formed.form.digest, r)
     		}
     		return { r, formed }
     	})
     	for (const { r, formed } of formedLevel) {
     		...
     	}
     }
     ```
     **Deletes**: `let formedLevel = 0`, `formsAt`, `const forms = new Map<OwnedDerived, Formed>()`, and `defined(forms.get(r), ...)`. **Eliminates**: The level-0 sentinel crash, O(L × N) level rescanning, and runtime non-null assertion on `forms.get(r)`.

> **Verdict: ADAPTED** (S-MODEL, small, P4). No crash: a derived relation's level is at least 1 (schema/own.ts:1497-1503 refuses one at the base, and own.ts:1569-1588 computes its level from 1), so the sentinel never skips a level. The cleanup is still worth it: group the level-sorted namedDerived into per-level runs once and pair each relation with its form, deleting formsAt, the forms side map and defined(forms.get(r)) (analysis/schema.ts:1123-1141, 1283). At `packages/engine/src/analysis/schema.ts:1125`.

> **Status:** fixed dc640690 — formsAt and its formedLevel sentinel are gone; each level's forms are read once (getOrInsertComputed).

6. **Defect (`packages/engine/src/analysis/schema.ts`, `CheckedSchema.#slot`, lines 1326–1361, and `#closedInfo`, lines 835–844, 1277–1325)**: Misattributed `SourceLoc` bug on slot owner-key diagnostics, full re-typing of all owner fields per slot, and re-parsing of already-admitted owner rows.
   - **Why it matters**: Real diagnostic bug + violates "parse once at the boundary, never re-validate inside" (SKILL.md §2).
     1. `ownerCells` passes `at` (`childLoc(owner.loc, "rows", row, slot.fin.count)`) to `#cells` for every owner key field `f.field`. If an owner key cell fails refinement against `f.own.type`, the diagnostic points at `slot.fin.count` instead of `f.field`.
     2. `this.#lawFields(declared, () => callerWriting, patterns)` types *every* field of the owner closed relation and sorts them twice just to look up one field (`slot.fin.count`) and discard the rest.
     3. `#slot` re-parses `owner.rows` from raw `LiteralDesc` records via `#cells` and `defined(row[...])`, repeating work `#closedInfo` already performed when building the owner's `ClosedRelation`.
   - **Concrete change**: Build closed relations in two passes: pass 1 builds every closed relation's `declared` fields and admitted `rows` into `closedBuilt: Map<string, { fields: NonEmptyReadonlyArray<LawField>; rows: ReadonlyArray<ReadonlyArray<TypedLiteral>>; loc: SourceLoc; key: NonEmptyReadonlyArray<string> }>`; pass 2 resolves each relation's `slots` directly from `owner = closedBuilt.get(slot.fin.owner)`:
     ```ts
     const countField = defined(
     	owner.fields.find((f) => f.name === slot.fin.count),
     	"a slot's count is a field of its owner"
     )
     const ownerFields = mapNonEmpty(fields, (f) => ({
     	field: f.field,
     	own: f.own,
     	owner: defined(owner.fields.find((x) => x.name === f.field), "an owner's key field")
     }))
     const counts = owner.rows.map((row, i) => {
     	const count = closedCell(row, countField.position)
     	if (count.kind !== "int") {
     		return refuse("MalformedDescription", childLoc(owner.loc, "rows", i, slot.fin.count), "a natural count")
     	}
     	return {
     		owner: mapNonEmpty(ownerFields, ({ field, own, owner: src }) => {
     			const cell = closedCell(row, src.position)
     			if (sameScalarType(src.type, own.type) || !isRefined(own.type)) {
     				return cell
     			}
     			const judged = refined(cell, own.type, patterns)
     			return judged.ok
     				? judged.value
     				: refuseWith(literalRefusalReason(judged.error, childLoc(owner.loc, "rows", i, field)))
     		}),
     		count: count.value
     	}
     })
     ```
     **Deletes**: `this.#lawFields(declared, ...)` inside `#slot`, `countCell`, `ownerCells`, raw `LiteralDesc` re-parsing of `owner.rows`, and the misbound `at` closure. **Eliminates**: Wrong column blame in slot owner-key diagnostics and O(slots × (owner_fields + owner_rows)) redundant typing/parsing.

> **Verdict: ADAPTED** (S-MODEL, small, P4). The wrong loc is real (ownerCells reads at the count column's loc, analysis/schema.ts:1897-1903) but unreachable: paired key fields share one roster (schema/own.ts:1727-1731) and the owner's rows are admitted at their own types, so no owner key cell refuses. Fix cheaply: place each owner cell at childLoc(owner.loc, 'rows', i, f.field) and type only the count field instead of #lawFields over every owner field (schema.ts:1892-1898); the two-pass closed build is not worth it. At `packages/engine/src/analysis/schema.ts:1893`.

> **Status:** fixed bddd0860 — #slot types only the owner's count field, at its own field's location, and places each owner cell at childLoc(owner.loc, 'rows', row, field) rather than the count column's; #lawFields over every owner field is gone from the slot. The two-pass closed build is left, as the verdict reads it.

7. **Defect (`packages/engine/src/analysis/schema.ts`, `CheckedSchema.#ordinaryInfo`, lines 1138–1215; `#lawFields`, lines 1192–1215; `within`, lines 822–825)**: Re-typing every field referenced in a generated expression, eagerly building `closedReadsAmong` and generated-field metadata for ordinary relations with zero generated fields, and rebuilding `closedReads` from scratch in `within`.
   - **Why it matters**: Performance bug / repeated boundary parsing (SKILL.md §2). `#lawFields` already computes every field's `ScalarType` into `typed` before invoking `writing`, yet `row.written(f)` discards that work and calls `this.#typeOf(field.desc, ...)` again on every column leaf of every generated expression. Meanwhile, every ordinary relation — even those with no generated fields — allocates `generated`, `keyed`, `unwritten`, `below`, and calls `closedReadsAmong(this.closedReads, below)`. `row.above(c)` scans both `readable` and `below` linearly (`readable.some(...) && !below.some(...)`). Finally, `within` calls `closedReads([...closed.values()].filter(...), this.patterns)` from scratch even though `closedReadsAmong` already exists to subset an already-constructed `ClosedRelations`.
   - **Concrete change**:
     - Pass `types: ReadonlyMap<string, ScalarType>` from `#lawFields` into `writing`, and construct `GenerationRow` lazily (only when `generated.size > 0`):
       ```ts
       let generationRow: GenerationRow | undefined
       const rowFor = (types: ReadonlyMap<string, ScalarType>): GenerationRow =>
       	(generationRow ??= {
       		written: (f) => (isGenerated(f) ? undefined : types.get(f)),
       		closed: closedReadsAmong(
       			this.closedReads,
       			readable.filter((c) => c.relation.level <= r.level)
       		),
       		above: (c) => {
       			const rel = this.closed.get(c)
       			return rel !== undefined && !this.#rosters.has(c) && rel.relation.level > r.level
       		}
       	})
       ```
     - Guard `keyed`, `unwritten`, and the `generatedRule`/`keyGeneratedRule` loop behind `if (generated.size > 0)`.
     - In `within`, replace `closedReads(...)` with `closedReadsAmong(installation.closedReads, [...closed.values()].filter((c) => !this.#rosters.has(c.name)))`.
     **Deletes**: Re-typing via `this.#typeOf` inside `row.written`, dual linear scans in `row.above`, eager `closedReadsAmong` allocation on relations without generated fields, and full `closedReads` reconstruction in `within`. **Eliminates**: Repeated field/pattern resolution per generated leaf and redundant `ClosedRelations` compilation on level reads.

> **Verdict: ADAPTED** (S-MODEL, small, P4). Take the within fix: a level read rebuilds every closed heading with closedReads (analysis/schema.ts:915-918) though its patterns are the installation's, so closedReadsAmong(installation.closedReads, ...) (check/closed.ts:127) reuses them, as the generated-field path already does. Also pass #lawFields' typed fields into GenerationRow.written instead of re-typing each leaf (schema.ts:1558-1563); building GenerationRow lazily saves little. At `packages/engine/src/analysis/schema.ts:915`.

> **Status:** fixed 298c320b, bddd0860 — GenerationRow reads #lawFields' typed fields rather than typing each leaf again (298c320b); a level read within builds its closed headings by closedReadsAmong(installation.closedReads, ...), the installation's patterns, rather than closedReads from scratch (bddd0860).

8. **Defect (`packages/engine/src/analysis/schema.ts`, `CheckedSchema.#declaredPredicates`, lines 1397–1409)**: Eagerly typing the base of every predicate-less domain and discarding the result, while passing an empty map to `#env` so nested domains cannot reuse already-lowered predicates.
   - **Why it matters**: Wasted compilation work and duplicate predicate lowering. Line 1403 calls `scalarTypeOf(c.desc.base, env, c.loc)` *before* checking `predicate !== undefined`, throwing away the result for every domain without a predicate (and eagerly admitting regexes in its base into `this.patterns`). Passing `new Map()` instead of `out` into `this.#env` forces any domain whose base is another declared domain with a predicate to re-lower the base domain's predicate from scratch.
   - **Concrete change**:
     ```ts
     #declaredPredicates(): ReadonlyMap<string, Result.Result<ExprTable, CompileError>> {
     	const out = new Map<string, Result.Result<ExprTable, CompileError>>()
     	const env = this.#env(this.patterns, out)
     	for (const c of Object.values(this.owned.domains)) {
     		const predicate = c.desc.predicate
     		if (predicate === undefined) {
     			continue
     		}
     		const base = scalarTypeOf(c.desc.base, env, c.loc)
     		if (base.ok) {
     			out.set(c.name, env.domainPredicate(predicate, base.value, c.name, c.desc.facts))
     		}
     	}
     	return out
     }
     ```
     **Deletes**: Dead `scalarTypeOf` calls on predicate-less domains and the empty `new Map()` argument to `#env`. **Eliminates**: Unnecessary regex/type work on predicate-less domains and duplicate predicate lowering for layered domains.

> **Verdict: ADAPTED** (S-MODEL, small, P4). #declaredPredicates types every domain's base before testing for a predicate and discards the result for predicate-less domains (analysis/schema.ts:1964-1972); test the predicate first. Passing the partly filled out map into #env saves only re-lowering a nested domain's base predicate (scalar/compute/total.ts:108-125) and depends on name order, so the empty map can stay. At `packages/engine/src/analysis/schema.ts:1964`.

> **Status:** fixed bddd0860 — #declaredPredicates tests a domain's predicate first and types its base only where it has one; the empty map passed to #env stays, as the verdict reads it.
