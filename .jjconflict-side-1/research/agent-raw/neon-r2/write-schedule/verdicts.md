# Verdicts: write-schedule

Status: stop (split-b answered over a length cut-off and one continuation; the first call ended length with no text; split-a ended in a gateway stream error twice, the call and its retry, so it is recorded error) | Cost: $1.68 (first call $0.00 reported, split-a $0.00 and retry $0.00 reported, split-b $1.06, split-b cont-1 $0.62). Calls reporting $0.00 carried no usage event; their billing is unknown.

Coverage: split-b reviewed write/frontend/refill.ts, instants.ts, entry.ts, equal.ts and targets.ts (findings in split-b/combined.md). split-a (write/schedule/plan.ts, write/frontend/schedule.ts, dag.ts) returned nothing; write/frontend/compile.ts (172 KB) fit neither half and was not reviewed. Verified at origin/main 7f068bce.

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---|---|---|---|
| 1 | Refills state no ordering edges; the scheduler infers them from phase conventions | DISPROVED | At 7f068bce: each refill rides the statement that holds its change (a put root is read from the put's facts by the member's removals, an edit rides the edit's own removals, a recount the member's additions), and write/frontend/compile.ts familyWorkOf turns StratumRefill into the nodes' own fields (refilledFrom, riders, owners), which write/frontend/schedule.ts scheduleStratum orders as DAG edges: orderFamilyWrite makes a removals that refills from a plain put run before that put (node.refilledFrom), every additions follows every removals, and riders' and owners' changed columns order against every action through the immediate references (effectAt). The edges are derived per node, not by phase. | Drop |
| 2 | stratumRefill returns an empty refill shell where only cascades reach edited members | PROVED | At 7f068bce: with closure.paths empty and `reaching` non-empty, stratumRefill passes the early return, runs the role check over `reaching` (the only use of it, OutsideRole on the cascade's rows), and returns Result.ok({ families: closure.refills, members }) with both empty, so the frontend records a stratum refill (compile.ts stratumRefills) that carries nothing; consumers read .members and see the same as undefined. The ordering half of the claim is refuted: a cascade's order against the edited member's statement is the reference edges of schedule.ts orderFamilyWrite, not this value. | Land |
| 3 | Stamping ignores same-stratum head deletes and readers of a stamped relation | DISPROVED | At 7f068bce: a stratum is one statement only where each table takes one operation (core/causes.ts oneStatement, write/schedule/plan.ts realizationOf), so an insert and a group delete of one place relation are realized one after another, and write/frontend/schedule.ts orders removals before additions on one relation; the delete's placeReleases (write/insert/stamp.ts) drops the removed groups' heads, so the insert stamps from 0 again. A stratum's readers read the state before the stratum (sequential realization keeps it by its changed sets), which is the stratum's semantics, not a stamp ordering gap. | Drop |
| 4 | refuseStampsApart never compares two family statements stamping one head | PROVED | At 7f068bce: refuseStampsApart builds `family` (the heads any family writer stamps, by stratum) and refuses only an `own` action stamping one of them; two `family` actions (compile.ts: one StampingAction per relation of each nested write, writer 'family') stamping one head in one stratum are never compared, and refuseStampedStatements (write/schedule/plan.ts) counts only drafted actions' statements. The no-double-stamp guarantee for families rests on write/family/nesting.ts's 'one family statement stamps each head once' per nesting, which says nothing of two nestings of one stratum. No witness of two such statements was built; the check gap itself is in the source. | Land |
| 5 | sameWay ignores an edit root's family, so a second family's edit way to one member is dropped | PROVED | At 7f068bce: sameWay compares root.kind, root.relation and hops only; memberWay's edit root carries family: changed.family, so two edits of one relation E through families F1 and F2 reaching one refilled family dedupe to the first. Downstream, removals.ts ridersDrawn keys editFacts by root.relation alone (editFacts.set(root.relation, rewritten(root.relation, root.family))), so even both ways would keep one family's rewritten rows. Sub-claims (a) inserts excluded from `removed` and (b) mixed starts on one member are refuted: every additions follows every removals (schedule.ts), and compile.ts familyWorkOf handles 'any mix of' put, edit and recount starts by name. No witness schema with one relation member of two edited families was built. | Land |
| 6 | removalOf certifies whole-group deletion from stated names, not the delete's predicate | DISPROVED | At 7f068bce: a delete of a member removes every stored row equal to a member row at the fields its rows state; the one deletion that reads the target's own row by its predicate, write/delete/anchor.ts deleteAnchor, is recognised only where the member's head returns every field of relation.heading, the place among them, while a place relation's member states its written heading (check/member.ts writtenHeading omits the place grizzle writes). So a member stating only the group's fields compares by them and removes whole groups, whatever filter selected the groups; compile.ts passes Object.keys(source.fields) for an equality member and written.heading otherwise. | Drop |
| 7 | Flat cross-product inputs and string keys in stampsOf, refuseStampsApart and StratumWrite | PROVED | At 7f068bce: StratumWrite holds rows: 'slot' / 'query' / 'none' beside change, 'none' the sentinel for every non-put; stampsOf takes (op, removes, writer, computed) flat, removes meaningful only for a place delete; refuseStampsApart keys its family set by `${a.stratum}\u0000${clockText(s)}`, a refusal spelling joined by NUL, and refuseStampedStatements by clockText. Consequences are representational (no wrong result found). | Land |
| 8 | witnessEntry silently drops a fixed literal that fails to parse; fillQuery's variable names can collide | PROVED | At 7f068bce: witnessEntry re-parses each fixed literal with irLiteral and returns [] when !literal.ok, a silent fallback on a checked entry. fillQuery mints `entry_${headField}` for head fields and `entry_${context}_${field}` for context-fixed ones in one namespace; names are ASCII letters, digits and underscores (core/identity.ts parseNameCharacters), so a head field a_b and context a's field b mint one id and equate. Its context bindings are a plain {} tested by `bindings[value.field] === undefined`, so a field named constructor reads Object.prototype's and is never bound. | Land |
| 9 | inPlaceOf flattens Payload and matches fields by reference identity | DISPROVED | At 7f068bce: both callers (write/put/choose.ts ownerPut, compile.ts folded puts) test isNonEmpty(set) and take 'none' or no folded put for an empty one, so no path mistakes keyed-with-nothing-free for a payload. analysis/schema.ts checkedEntryOf maps every head and fixed field to target.heading's own LawField instance (byName over target.heading), the relation's heading, so identity matching is matching by field. The Via import from compile.ts is `import type`, no runtime cycle. | Drop |

## 2. stratumRefill returns an empty refill shell where only cascades reach edited members

Location: `packages/engine/src/write/frontend/refill.ts :: stratumRefill`

Evidence: At 7f068bce: with closure.paths empty and `reaching` non-empty, stratumRefill passes the early return, runs the role check over `reaching` (the only use of it, OutsideRole on the cascade's rows), and returns Result.ok({ families: closure.refills, members }) with both empty, so the frontend records a stratum refill (compile.ts stratumRefills) that carries nothing; consumers read .members and see the same as undefined. The ordering half of the claim is refuted: a cascade's order against the edited member's statement is the reference edges of schedule.ts orderFamilyWrite, not this value.

Proposed fix: Return undefined whenever closure.paths is empty, after the role check over the cascades, so a StratumRefill always holds a refilled family; type its members as a non-empty map so the empty shell is unexpressible.

Files: packages/engine/src/write/frontend/refill.ts

## 4. refuseStampsApart never compares two family statements stamping one head

Location: `packages/engine/src/write/frontend/instants.ts :: StampingWriter, refuseStampsApart`

Evidence: At 7f068bce: refuseStampsApart builds `family` (the heads any family writer stamps, by stratum) and refuses only an `own` action stamping one of them; two `family` actions (compile.ts: one StampingAction per relation of each nested write, writer 'family') stamping one head in one stratum are never compared, and refuseStampedStatements (write/schedule/plan.ts) counts only drafted actions' statements. The no-double-stamp guarantee for families rests on write/family/nesting.ts's 'one family statement stamps each head once' per nesting, which says nothing of two nestings of one stratum. No witness of two such statements was built; the check gap itself is in the source.

Proposed fix: Carry the stamping statement's identity on every StampingAction (own action or family statement) and refuse a head stamped by two statements of one stratum whatever their writers, deleting the own-versus-family special case.

Files: packages/engine/src/write/frontend/instants.ts, packages/engine/src/write/frontend/compile.ts

## 5. sameWay ignores an edit root's family, so a second family's edit way to one member is dropped

Location: `packages/engine/src/write/frontend/refill.ts :: sameWay; packages/engine/src/write/family/removals.ts :: ridersDrawn`

Evidence: At 7f068bce: sameWay compares root.kind, root.relation and hops only; memberWay's edit root carries family: changed.family, so two edits of one relation E through families F1 and F2 reaching one refilled family dedupe to the first. Downstream, removals.ts ridersDrawn keys editFacts by root.relation alone (editFacts.set(root.relation, rewritten(root.relation, root.family))), so even both ways would keep one family's rewritten rows. Sub-claims (a) inserts excluded from `removed` and (b) mixed starts on one member are refuted: every additions follows every removals (schedule.ts), and compile.ts familyWorkOf handles 'any mix of' put, edit and recount starts by name. No witness schema with one relation member of two edited families was built.

Proposed fix: Key an edit or recount root by (relation, family) in sameWay and in ridersDrawn's facts, or refuse in stratumRefill a member reached by edits of one relation through two families (as `edits` refuses two relations), so the dropped way is unexpressible.

Files: packages/engine/src/write/frontend/refill.ts, packages/engine/src/write/family/removals.ts

## 7. Flat cross-product inputs and string keys in stampsOf, refuseStampsApart and StratumWrite

Location: `packages/engine/src/write/frontend/instants.ts :: stampsOf, refuseStampsApart; packages/engine/src/write/frontend/refill.ts :: StratumWrite`

Evidence: At 7f068bce: StratumWrite holds rows: 'slot' | 'query' | 'none' beside change, 'none' the sentinel for every non-put; stampsOf takes (op, removes, writer, computed) flat, removes meaningful only for a place delete; refuseStampsApart keys its family set by `${a.stratum}\u0000${clockText(s)}`, a refusal spelling joined by NUL, and refuseStampedStatements by clockText. Consequences are representational (no wrong result found).

Proposed fix: Make StratumWrite a union by op whose put arm alone carries its rows' source, give stampsOf a per-op input (insert with writer and computed, delete with removes), and key the stamping checks by a structured (stratum, head) TupleSet; delete the 'none' sentinel and the NUL-joined keys.

Files: packages/engine/src/write/frontend/refill.ts, packages/engine/src/write/frontend/instants.ts, packages/engine/src/write/frontend/compile.ts

## 8. witnessEntry silently drops a fixed literal that fails to parse; fillQuery's variable names can collide

Location: `packages/engine/src/write/frontend/entry.ts :: witnessEntry, fillQuery`

Evidence: At 7f068bce: witnessEntry re-parses each fixed literal with irLiteral and returns [] when !literal.ok, a silent fallback on a checked entry. fillQuery mints `entry_${headField}` for head fields and `entry_${context}_${field}` for context-fixed ones in one namespace; names are ASCII letters, digits and underscores (core/identity.ts parseNameCharacters), so a head field a_b and context a's field b mint one id and equate. Its context bindings are a plain {} tested by `bindings[value.field] === undefined`, so a field named constructor reads Object.prototype's and is never bound.

Proposed fix: Hold the parsed literal on the checked entry's fixed field (parse once at check) and read it in witnessEntry, a failure a defect; mint fillQuery's variables positionally from disjoint spaces (head index, context and field index) and keep bindings in a Map.

Files: packages/engine/src/write/frontend/entry.ts, packages/engine/src/analysis/schema.ts
