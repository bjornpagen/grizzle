# Verdicts: w-runtime-fill
Status: none (Neon v2 exhausted) | Cost: $0.00

Reviewer: NCUT-b08 sub-verifier (own review; Neon produced no answer). Tree: N-CUTOVER fb02f4a4, read only; no test run.

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds | Every host-computed value is proved again by PostgreSQL: a key generation by its CHECK (ir/law.ts FieldWriting keyGenerated), each drawn/accumulated/copied column through the native that reads it (fill.ts header), folds combined exactly and passed through storedValue, so a disagreement is a refused write, never a stored wrong row (own-2). Evaluator parity itself is scalar/compute's slice. One lawful case is refused before any SQL: own-1. |
| 2 | Holds | The walk draws index/next/start/end from the row's place in its own owner's family (fill.ts ruleValue), unique per group; a fresh fill draws only groups of owners the stratum inserts, puts excluded (bind.ts freshOwners `puts`), and a group holding stored members is drawn by the additions statement's scan (write/family/additions.ts HostDrawn), so no host-drawn value meets a stored member (own-3). |
| 3 | Holds | Facts collapse only at equal identity (every heading field's canonical text; bytes by digest with DigestBook refusing a second value of one digest, own-4); same-key detection is complete with or without the sort (keyConflictIn's TextsMap sees any two at one key); netting removes only exact identities (insert minus put, delete minus additions); range overlap by sorted start and running reach is exact for half-open ranges. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|---------|----------|------------------|-------------|
| own-1 | An insert computing a field a key generation reads is compiled, then refused at every call (factShape) | PROVED | refusal | compile.ts singleInput: `admitted = keyHeading(relation, stated, facts)` adds the key generation's reads from `facts`, the computed field among them; the caller's rows omit it (ComputedRow, value.ts insertAllComputed); identity.ts readFact refuses a fact whose key count differs from its heading's | Land |
| own-2 | A host-generated value differs from PostgreSQL's and is stored | DISPROVED | data | Every host-filled column is proved again in the database (CHECK for key generations and folds, FK/CHECK for copies and draws: fill.ts header, ir/law.ts keyGenerated); a mismatch refuses the write | Drop |
| own-3 | A host-drawn index/count collides with a stored member | DISPROVED | data | bind.ts freshOwners fills only owners the stratum inserts (puts' members never kept); additions.ts HostDrawn takes a host group only where it holds no stored member, else its scan draws it | Drop |
| own-4 | collect() merges two facts whose bytes values share a digest but differ | DISPROVED | data | scalar/values/bytes.ts DigestBook.holds refuses a second value of one digest at admission (normalize.ts admit passes the write's one book) | Drop |
| own-5 | sameKey's unsorted fast path misses a same-key pair that is not adjacent in canonical order | DISPROVED | refusal | normalize.ts keyConflictIn keys every addition in a TextsMap, so any two of one key and different identity are met in any order; the sort only picks which refusal is named | Drop |

## own-1: an insert computing a field a key generation reads is refused at every call

Evidence. write/frontend/compile.ts, the group builder's `case "insert"`: `stated = facts.filter(c => !computed...)` drops
the computed field `c`; `singleInput(insert, stated, owned, stated)` sets the input's `admitted` to
`keyHeading(relation, stated, facts)`. keyHeading runs ir/law.ts keyHeads over the stated fields: it keeps every field
that is no key generation and appends each key generation's `writing.reads`, then resolves each name in
`[...heading, ...facts]`, so `c`, read by the key generation `k`, is found in `facts` and joins `admitted`. The members'
rows leave `c` out (types/changeset ComputedRow; write/changeset/value.ts insertAllComputed "each key's rows an array
leaving out the fields `computed` names"). runtime/write/normalize.ts admit reads each fact by the member's normalizer over
`admitted` (bindGroup `normalizer(input.admitted)`), and scalar/values/identity.ts readFact refuses a fact whose own key
count differs from the heading's as factShape. Nothing on the way refuses the schema or the ChangeSet: analysis/schema.ts
keyGeneratedRule lets a key generation read any caller field, types/changeset ComputedRefusals and compile.ts
strataComputed let an insert compute any caller field, and no test (test/unit/write/computed*, test/types/changeset/
insert-all-computed*) pairs a computed field with a key generation. Even were `c` admitted, filledFacts would evaluate
`k` over the fact with no value of `c`, a stop refused the same way. So a lawful ChangeSet compiles and is refused at
every call, before any SQL, as an EncodingFailure at the member slot.

Trigger. R { c: text, x: int4, k: generated key generation over c and x } primary key (k); a write
`ChangeSet.insertAllComputed({ R: rows }, { c: param("c", text) })` with rows `{ x }`: every call refused factShape.

Proposed fix (hard cutover, representation-first). A key generation whose reads include a computed field is itself a
field the call computes: compile.ts lists it beside the computed fields (its term the generation over the computed terms
and the row's fields is no call term, so it joins the statement's fills, `left`, as a computed key field already does,
compared by the host at its other fields, KeyCompares `insert`), and keyHeading resolves reads in `stated` alone, deleting
its reach into `facts`. If the owner rules a key generation may not read a computed field, the refusal belongs in
strataComputed at compile, naming the field, never at the call.

Files: packages/engine/src/write/frontend/compile.ts (keyHeading, group builder insert), packages/engine/src/runtime/write/normalize.ts (filledFacts),
packages/engine/src/write/normalize/normalize.ts (keyGenerations, host checks).

Witness sketch. test/unit/write/computed.test.ts: a case whose relation keys by a key generation over the computed
field and a stated one; bind one call (runtime/write/bind.ts bindRows) and assert it binds (or, with the refusal ruling,
that compile refuses). Red at main: factShape at the member slot. Severity refusal, no stored row is wrong; reach in
qti-pie is unknown (it needs a digest key over a field a call computes).
