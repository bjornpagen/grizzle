# Verdicts: w-runtime-bind
Status: none (Neon v2 exhausted) | Cost: $0.00

Reviewer: NCUT-b08 sub-verifier (own review; Neon produced no answer). Tree: N-CUTOVER fb02f4a4, read only; no test run.

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds | Every placeholder of a member slot reads one NormalizedSlot (bind.ts encodeSlot `rows.slot`), its facts in identity order; a batched execution reads one share per slot for all its parts (batchedExecutions `shares`), and batchCuts puts every fact in exactly one cut (own-1). Fresh-fill write-back goes by the owner's own column names, which compile.ts `shadowed` keeps apart from an entry's head (own-3); keepMembers pairs filled families with their inputs by place (own-5); refilledSlot maps facts by object identity, identities kept. Declared parameters are read once at the boundary (own-2). |
| 2 | Holds | arrays.ts typedColumnArray picks the array kind by carrier alone (bytes binary bytea[], text binary text[], else text literal), the same predicate as codec/scalar.ts cellOfText, so no cell changes kind; canonical texts are the stored value's one text (numeric with no display scale, float -0 kept, keyText merges only the zeros PostgreSQL equates); refilledSlot keeps the slot's binary arrays, which is sound since no refilled column (count, end) is bytes (own-4). |
| 3 | Holds | Nested and fresh rows are built row-first (nesting.ts cellsReader: key then rest, one call per row), and executions.ts nestedSource cuts each column from the same row list; member slot parts read one share; a slot with a bytes column, whose one binary array ranges every fact, is never cut (normalize.ts cuttable). |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|---------|----------|------------------|-------------|
| own-1 | Batched executions misalign a statement's member slots across cuts | DISPROVED | other | bind.ts batchCuts: a cut at slot i, fact `at` reopens j<i empty, j=i at `at`, j>i at 0; each fact lands once; every part of a slot in an execution reads the one `shares` entry; bytes slots excluded (normalize.ts cuttable), so `binary` (never sliced) is never read by a share | Drop |
| own-2 | A declared parameter read twice (admission, then each statement's encode; computedValues re-admits) can bind different values in one call | DISPROVED | other | The only caller, grizzle adapter/apply/run.ts hostInputs, passes `host` from declaredParams, a record of values read once at the boundary; computed values feed only the witness (bind.ts judgedRow), never a placeholder | Drop |
| own-3 | freshOwners' write-back `{...fact, ...carried}` overwrites a query entry head field named like an owner count/end | DISPROVED | data | write/frontend/compile.ts (group builder) `shadowed` refuses at compile an entry field named as the owner's count or end | Drop |
| own-4 | refilledSlot keeps the slot's original bytea[] arrays after counts/ends are redrawn | DISPROVED | data | Refilled columns are OwnerSlot `family` (counts and ends); counts are naturals and ends' carriers are ir/monoid.ts stepCarriers (ints, numeric, money, code, bits, text), never bytes | Drop |
| own-5 | keepMembers pairs a filled family's members with another family's group | DISPROVED | data | fill.ts filler: FilledNode.families is `node.families` order (members pushed at `owned.place`), and freshOwners builds node.families, `inputs` and `grouped` in one order | Drop |
