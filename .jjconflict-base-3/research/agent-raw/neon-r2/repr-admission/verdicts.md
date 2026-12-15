# Verdicts: repr-admission
Status: stop | Cost: $1.18

Checked at origin/main 7f53010b (10 commits past 1ae9e2d0; only eda37a90 touches schema/, the native key layout, none of these claims). Probes ran on a `git archive origin/main` copy in ~/.cache/grizzle/N-NEON-R2-tmp/batch-repr-bnd/repr-admission/tree/probe (f3.ts, f5.ts, f6.ts, f7.ts, f8.ts), node 26 strip-types, node_modules borrowed by symlink.

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---------|---------|------------------|-------------|
| 1 | Admission split over admit.ts / own.ts / CheckedSchema, its proofs thrown away | OPEN | schema/admit.ts::admitted types each closed field (scalarTypeOf, builder env) and converts each cell (irLiteral), then returns recordAdmitted(r), raw LiteralDesc rows. analysis/schema.ts::#closedInfo types the fields again (#typedFields, predicate env) and converts each cell again (#cells via admittedLiteral), judging refinements there. That second pass is the documented design (#cells doc: base proved at admission, refinements judged here, with the compile's patterns). Holds: the work is done twice. Does not hold: rostersOf skipping checks (ownership still refuses level and duplicate faults later, so nothing is lost); #declaredPredicates skipping silently (its doc says such a domain is refused where its fields are typed). The #slot re-read of owner rows duplicates round 1 theory-rest.5#6 (ADAPTED, fixed bddd0860, which kept the one-pass closed build by decision). | Owner decision |
| 2 | ownKey drops its KeyLayout proof; analysis works it out again | PROVED | schema/own.ts::ownKey computes keyLayout / primaryLayout, sends any fault to the KeyLedger, and returns {fields, primary, named, constraint, loc}, dropping verdict.value. analysis/schema.ts::#ordinaryInfo keyName works the range out again (`const [range] = fields.filter(isRangeField)`), with a comment that a two-range key's first range stands. Does not hold: "an unrepresentable Owned is silently accepted". Every compile end settles the ledger (program/schema.ts plannedModel, physical/install/plan.ts:351, program/install.ts:52, laws/model/model.ts:2284), and the deferred refusal is documented (ownWith doc). The bit-key inconsistency was not tested. | Land |
| 3 | roleOver leaks upper-level rosters, closed and derived relations into a lower-level role | PROVED | Probe f3.ts: level K holds T; level N extends it with roster R1 and derived D1; role r0 is over K. Read over checkedSchema(K), r0 refuses relation("R1") and relation("D1"). Read over checkedSchema(N), r0's closed is [R1] and relation("R1") gives closed, relation("D1") gives derived. This is a production path: physical/install/plan.ts::planInstallation:740 calls checkedRole(model.checked, …) for every login's role over the installation's top-level reading, and roleOver permits it (isOwnedLevelOf). Cause, in the CheckedSchema constructor's role arm: #rosters comes from role.base (K), while read.base.closed and read.base.#definitions come from N. The `within` sub-claim was not tested. | Land |
| 4 | Role admission defers fallible checks and leaks Refusal; scope typing falls back | DISPROVED | Refusal is the kernel's internal control flow, caught at exported boundaries (core/canonical.ts Refusal doc). The deferred readers' consumers run inside catchRefusal (write/frontend/compile.ts:1192 for worldRows at :1704; planInstallation is catchRefusal), so no uncaught throw is shown. Making the scope check eager and checking it once duplicates round 1 theory-rest.4#1 (ADAPTED, open). A true minor sub-claim: schema/own.ts::ownRoleOf typeOf (:3149-3156) folds a scalarTypeOf error to undefined and reports it as ScopeRefused unitType; it belongs in theory-rest.4#1's lane. | Drop |
| 5 | datumBound collapses unindexable kinds to undefined; lookupEntry returns bare indices | DISPROVED | Probe f5.ts: domain(bytea) is refused at domain build ("no domain is over bytea"), domain(exactInteger) likewise ("no domain is over an exact value of any size"), and variant arms cannot hold bytes or tsvector (scalar/registry.ts isArmFieldType). So the bareDesc misdiagnoses cannot be reached. tsvector does give unboundedText from keyLayout, but it has no equality, so ownKey refuses it first (UnsupportedOperation). lookupEntry's one caller (physical/indexes/coverage.ts::fittingKeys) needs only the places and works no reason out again. The Infinity bounds are internal arithmetic, not exported states. | Drop |
| 6 | Parallel statement arrays; ownUnits' top is the highest statement level, not the highest schema level | PROVED | Probe f6.ts: level 0 holds A(n) and unit U(id), which holds nothing; level 1 adds R(m, x). With no level-1 statement, own refuses "unit U holds no relation". Add only key(R.x) at level 1 and the same U is admitted. schema/own.ts::Owner.run passes `statements.map((s) => s.level)` and ownUnits computes `top = levels.reduce(max, 0)`, the highest *statement* level, where its doc rule is "a unit stated at the schema's highest level". The dummy keys, mutable and fields on the closed, closedRelation and derived arms (OwnedRelation) also hold. | Land |
| 7 | Prototype records let names like toString pass admission and crash | PROVED | Probe f7.ts: decodeRoleOver accepts a whole entry named toString, constructor, __proto__ or hasOwnProperty. ownRole and ownBuiltRole then throw `TypeError: Cannot read properties of undefined (reading 'kind')` out of their Result, where "Nope" gives Refused "a whole entry is a relation of the base". Cause: Owned.relations is a plain {} (Owner.#ownRelations), read as `base.relations[e.name]` (own.ts:3016). admitSchemaDesc, the program/input.ts door for raw schemas, given primaryKey ["toString"], also throws a TypeError, at ir/desc.ts keyWriting (:4083, `r.fields[f]` on a prototype record from S.recordShape), before ownKey: Neon named the wrong site, but the core holds. | Land |
| 8 | Owned keys and checks follow written statement order, not canonical order | PROVED | Probe f8.ts: R(z, y, x) with candidate keys key(x), key(y) written x then y. ownBuilt gives keys [z, x, y], own(owned.desc) gives [z, y, x], under one fingerprint. RelationInfo.keys differ the same way ([x, y] against [y, x]). Cause: schema/own.ts::Owner.run builds #ownRelations and ownUnits from `this.#statements` before sorting into `ordered`. Field order agreed in the probe (the desc keeps insertion order), so the fields sub-claim is unproven. Also holds: ownLogin re-owns its base once per role (own.ts:3306-3323, ownRole → own(desc.base)). | Land |

## 2. ownKey drops its KeyLayout proof

**Evidence.** schema/own.ts::ownKey (:1214-1258) returns an OwnedKeyOf without the KeyLayout it has just proved. analysis/schema.ts::#ordinaryInfo keyName (:1710-1721) works the range out again with isRangeField, and carries a convention for the illegal two-range state.

**Fix.** OwnedKey holds its verdict as a union, `{ kind: "proved"; layout: KeyLayout } | { kind: "unrepresentable" }`. The ledger keeps accumulating the unrepresentable arm. KeyName reads its range from the proved layout, and an unrepresentable key carries none. This deletes the isRangeField re-derivation and the "its first stands as its range" convention.

**Files.** packages/engine/src/schema/own.ts, packages/engine/src/analysis/schema.ts, packages/engine/src/schema/representability.ts.

## 3. roleOver over an installation holds upper-level relations

**Evidence.** Probe f3.ts output: over K, `closed: []`, R1 and D1 refused. Over N, `closed: ['R1']`, R1 gives closed, D1 gives derived. physical/install/plan.ts:740 reads every login's role over model.checked, the top level.

**Fix.** A role is read only over the reading of its own base level. roleOver over an installation reads the role over the installation's level reading of role.base (RealityReading `within`, memoized per level), so RoleWorld.base.owned === role.base holds by construction and RoleWorld.base is typed CheckedSchema<RealityWorld>. This deletes the isOwnedLevelOf allowance in roleOver and the mismatch between #rosters and read.base.closed.

**Files.** packages/engine/src/analysis/schema.ts, packages/engine/src/physical/install/plan.ts, packages/engine/src/schema/own.ts (isOwnedLevelOf).

## 6. ownUnits reads top from statement levels

**Evidence.** Probe f6.ts: "ext with R, no statements" is refused (MalformedDescription "unit U holds no relation"), and "ext with R + a candidate key on R" is admitted. schema/own.ts:635 computes `const top = levels.reduce(...)` over `statements.map((s) => s.level)`.

**Fix.** Each owned statement becomes one record, `{ statement, level, entry }`, and replaces statementLevels and statementEntries. ownUnits takes the schema's top level, `this.#levels.length - 1`. This deletes the zip through defined(levels[at]) and defined(entries[at]). The closed, closedRelation and derived arms of OwnedRelation drop their dummy keys, mutable and fields, and ownedIdentities and fieldIds switch on kind.

**Files.** packages/engine/src/schema/own.ts, and readers of Owned.statementLevels and statementEntries.

## 7. Prototype-record collisions

**Evidence.** Probe f7.ts: ownRole and ownBuiltRole throw a TypeError for whole entries toString, constructor, __proto__ and hasOwnProperty, against Refused for Nope. admitSchemaDesc throws a TypeError at ir/desc.ts keyWriting for primaryKey ["toString"].

**Fix.** Owned.relations, OwnedRelation.fields, OwnedRole.relations and OwnedRole.contexts become ReadonlyMap, like Owned.units and unitOf. ir/shape.ts S.recordShape decodes into a null-prototype record, so every decoded record of outside keys (RelationDesc.fields, closed rows) holds no inherited member. This deletes every unguarded `[name]` lookup.

**Files.** packages/engine/src/schema/own.ts, packages/engine/src/analysis/schema.ts, packages/engine/src/ir/shape.ts, packages/engine/src/ir/desc.ts, and readers of Owned.relations.

## 8. Owned keys and checks in written order

**Evidence.** Probe f8.ts, order xy: built keys [z, x, y] against own(desc) keys [z, y, x], fingerprints equal.

**Fix.** Owner.run sorts the checked statements into canonical (level, identity) order once, the same `ordered` it returns, before #ownRelations and ownUnits. Every OwnedRelation key, check and unit then follows canonical order, the same in ownBuilt as in own(desc). This lands with #6's one-record statements. ownLogin passes its one owned base to ownRoleOf after checking each role's base desc, so the base is owned once.

**Files.** packages/engine/src/schema/own.ts.
