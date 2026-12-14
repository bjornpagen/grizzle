# Verdicts: w-adapter-witness
Status: none (Neon v2 exhausted) | Cost: $0.00

Reviewed by sub-verifier NCUT-b08 against /home/bjorn/.cache/grizzle/N-CUTOVER (origin/main fb02f4a4), all subject
files read whole, consumers traced through packages/grizzle/src/adapter/apply/run.ts (flightFailure, commitRefusal,
unmatchedWitness, hiddenOccupant), adapter/wire/batch.ts, adapter/served/refusals.ts, engine write/refusal.ts,
runtime/write/refusal.ts, core/json-strings.ts, core/identity.ts and schema/own.ts. No test was run.

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1. Can a constraint error raised for one law be classified as another law's refusal? | Holds | A native violation is read only under the owner PostgreSQL reports (table, else data type), only in the installation's schemas (keylaw.ts reportedOwner, KeyLaws.tableLaws/domainLaws keyed owner then name, "a constraint name is never parsed"); every installed name comes from the naming door, readable one-to-one in its namespace or `__<stem>_<digest>` within maxIdentifierBytes with a DigestCollision census, so PostgreSQL never clips one. A 23000 is read by the law id itself (`raised`). A domain shared by several columns names only the uses in the failing statement's tables, `some` where undecided. A role writes a target through at most one entry (schema/own.ts `writeTwice`), so `entries` by target is a function. |
| 2. Can a transient error be classified as a law refusal, or a refusal as success? | Holds | outcomes/index.ts classifyServerError decides 40P01 (Deadlock) and a 23505/23P01 at a gated object (UnseenOccupant) before the classifier; 40Z01 is TransientFailure by its DETAIL reason; any SQLSTATE outside class 23 (57014 timeout, 55P03, 08xxx, 53xxx, 40001) is never a law outcome but ExecutionFailure, and a lost connection is TransportFailure or CommitUnknown (batch.ts failureAt). 40001 is unreachable at READ COMMITTED without partitions. No classifier answer yields success: the Violation kinds are rejected/outside/aborted/defect/param, and success requires the flight to succeed. A 23505 at an ungated object (family slot, removals' re-insert) stays a law refusal; a concurrent cause there is excluded by the borrows (write/borrow/statement.ts), not by this module. |
| 3. Does the classification read an error's detail in a way that breaks on real values? | Holds | Only grizzle's own DETAILs are read (23000 `k[...]`, 40Z01 `a[...]`, the witness query's row), each a JSON text: constant JSON.stringify of names, then json_build_array of `<value>::text`. JsonStrings decodes every escape escape_json writes, non-ASCII is raw UTF-8, the `, ` separator is skipped, and PostgreSQL clips no DETAIL or RAISE CONSTRAINT text; native DETAIL prose is never read. A DETAIL naming a relation or field not of the installation is `undefined`, an ExecutionFailure, never a guessed law. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|---------|----------|------------------|-------------|
| own-1 | 40P01 or another transient error in a hidden-occupant diagnosis flight leaves the call's 42501 as a non-retryable ExecutionFailure | PROVED | other | apply/run.ts::hiddenOccupant: a diagnosis refused by a deadlock classifies as `failed`, so hiddenOccupantRefusal (kind !== "rejected") is undefined and `unconfirmed`, the first flight's ExecutionFailure(42501), is returned; the call is not retried though only a concurrent writer made both flights fail. No wrong law and nothing committed | Record |
| own-2 | Truncated or colliding constraint identifiers attribute a refusal to another law | DISPROVED | refusal | core/identity.ts naming door: every hashed name is at most maxIdentifierBytes - 1 bytes, readable names refused past maxIdentifierBytes, collisions refused by censusOf as DigestCollision; 23000's constraint is RAISE text, never clipped | Drop |
| own-3 | A transient error (timeout, lost connection, 40001) classified as a law refusal | DISPROVED | refusal | witness/classify.ts violationClassifier returns undefined for every SQLSTATE outside class 23 but grizzle's 40Z01/42Z01; outcomes/index.ts maps undefined to ExecutionFailure; batch.ts failureAt maps lost connections to ConnectionLost/CommitLost | Drop |
| own-4 | Quotes, non-ASCII or long key texts break DETAIL decoding | DISPROVED | refusal | core/json-strings.ts JsonStrings handles every escape_json escape; no PostgreSQL clip on DETAIL; keys are bounded by the B-tree limit anyway (AGENTS.md No silent hashing) | Drop |
| own-5 | Same target written through two entries names the witness by the wrong entry | DISPROVED | other | adapter/served/refusals.ts writtenEntries keys by target, but schema/own.ts refuses a role writing one relation twice (`writeTwice`) | Drop |

## own-1: a transient failure in the hidden-occupant diagnosis is reported as the original 42501 ExecutionFailure

- Evidence: `packages/grizzle/src/adapter/apply/run.ts::hiddenOccupant` classifies the diagnosis's refusal with
  `classifyServerError`; a 40P01 (or a 23505 UnseenOccupant, or a 40Z01) there is `{ kind: "failed" }`, and
  `outcomes/index.ts::hiddenOccupantRefusal` returns undefined for anything not `rejected`, so the call answers
  `unconfirmed`, the first flight's `ExecutionFailure` carrying the 42501, which callers do not retry (only
  TransientFailure is retryable, outcomes/index.ts header).
- Trigger: a write through a query entry whose arbitrated INSERT meets a fact committed after its precheck's snapshot
  that the role cannot see (42501 from the DO SELECT), and whose diagnosis flight then deadlocks or meets another
  concurrent change.
- Severity: other. Nothing is committed and no wrong law is named; the call fails non-retryably where running it again
  would give the precheck's refusal.
- Fix (hard cutover): make the diagnosis's answer a variant of its own, `confirmed refusal | transient | unconfirmed`,
  and let a transient diagnosis return its TransientFailure, deleting the fall-through of every non-`rejected`
  classification to `unconfirmed`.
- Files: packages/grizzle/src/adapter/apply/run.ts, packages/grizzle/src/adapter/outcomes/index.ts
- Witness sketch: a test/schedules case driving the interleave driver: session A writes through a filtered entry at key
  k, session B commits a hidden fact at k after A's precheck and holds a lock A's diagnosis needs in a cycle; assert A's
  answer is a TransientFailure. Red at main (ExecutionFailure 42501).
