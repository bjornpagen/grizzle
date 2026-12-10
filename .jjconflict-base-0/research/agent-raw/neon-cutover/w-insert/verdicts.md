# Verdicts: w-insert
Status: exhausted (v2: base error, retry-1 length; no v3; no Neon answer used) | Cost: $0.00

Reviewer-verifier NCUT-b07 answered every question against fb02f4a4 by reading; no check was run (none needed: no
data/security or refusal finding stood that reading did not decide).

## Questions

| Q | Answer | Mechanism |
|---|--------|-----------|
| 1 silent skip | Holds | protocol.ts buildInsert: ON CONFLICT (pk) DO SELECT (no WHERE) returns every met row; `metClass` classes a met row `met` only when equal to the request at every payload field (an exact repeat, the fact already holds), else `conflict`/`change`, whose arm raises through `sourcedRefusalGuard` (refusal.ts: LIMIT 1 refusal CTE, NOT EXISTS guard in the outer WHERE, a one-time filter evaluated whatever rv holds). Withheld (`unstored`) requests are verdict rows of their own (`withheld`, probeKey under the snapshot); a commit after the snapshot meets the kept arbiter. Range keys: no ON CONFLICT, a later commit raises 23P01 = `unseen` TransientFailure. No DO NOTHING anywhere. |
| 2 doubled / overwritten | Holds | DO SELECT never updates the occupant, so nothing is overwritten; a met row is the stored fact, never re-written. Each arbiter key is proposed once: relation inputs are host-normalized (input.ts `normalized`, normalize.ts hostPaired at every held key field, a place/instant compared at its child), carriers/described members get SELECT DISTINCT plus the same-key gate `r4`. Where the host cannot hold the pk (an instant whose child the key lacks) the INSERT proposes both rows, and PG19 ExecOnConflictSelect (SnapshotAny, no "second time" error) returns the sibling as met: its verdict against the other request differs at the payload and raises the key law, so the statement aborts, never stores two. |
| 3 wrong key / row | Holds | The pk conflict arm is witnessed by `requestedKey` (the request's own key, never the stored row's, so a range key's overlap names the caller's key); the same-key arm by r4's least shared key; non-arbiter uniques by the probe's branch marker and `refusalValue` of the requested fact (unique.ts buildProbe). |
| 4 stamp vs clock | Holds (by design) | stamp.ts: one clock reading per call (`clockReading`, transaction_timestamp() or the moved clock), the stamp function called once per head in a MATERIALIZED CTE over the distinct children, each key advanced to greatest(c, h+1) and locked to call end. Rows at one child share one instant; rows at different children may differ (a key whose head is ahead of c gets h+1): that is the documented monotone stamp, not a defect. |
| 5 row bound to another's values | Holds | input.ts readInput: one SELECT of `unnest($n::t[])` per column in one target list (lockstep SRFs, equal-length arrays by the codec); casts inside r1; the stamped input joins stamps by equality at the child key; the verdict join r2-r1 is at the full pk, one request per key by the guarantees above. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|---------|----------|------------------|-------------|
| own-1 | A relation input whose pk holds a stamped instant without its child elides the same-key check (inputGuarantees always `normalized`), so the INSERT proposes two rows at one pk | DISPROVED | refusal | protocol.ts buildInsert/returnedBody: DO SELECT (nodeModifyTable.c ExecOnConflictSelect fetches the same command's row under SnapshotAny, no error) returns the sibling as a met row; `metClass` classes it `conflict` against the other request (payloads differ, else host dedup made them one fact), the key-law arm raises with the shared requested key. Correct refusal, no row stored twice. Only the doc line "No met row is one this statement wrote" is inexact for this case (cosmetic). | Drop |
| own-2 | Rows of one write get different instants | DISPROVED | other | stamp.ts header and headStampsCte: one stamp per (head, child) per call; differing instants across children are greatest(c, h+1) by design (docs/reads-and-writes.md Instants). | Drop |

No PROVED finding; no alert written.
