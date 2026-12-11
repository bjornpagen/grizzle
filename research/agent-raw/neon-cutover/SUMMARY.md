# Round neon-cutover: SUMMARY

Coordinator N-CUTOVER, 2026-12-10, grizzle origin/main fb02f4a4. Scope: the surfaces a production cutover with real content
exercises (migrate on a database holding rows; the write path; served reads; connection and session handling; text and
codec boundaries), 71 non-overlapping slices (slices.json, built by build.py; questions.py holds each slice's questions).

## Neon

Gemini 4 Neon at xhigh did not finish this round: the first brief (a defect hunt per slice, 71 calls), the skill's split of
four slices (8 calls), a fixed-question brief (v2, 71 calls) and a whole-subject invariants brief (v3, 3 calls) all ended
`length` with no answer text, except four v2 answers (mig-apply, r-http-client, r-served-engine, w-runtime-flight), all
verified below. Reported cost $4.69 (length-ended calls report no cost; they are billed). A line-level defect hunt over a
code slice is an unbounded judgment at xhigh; Neon fits design questions (rounds 2 and 3), not this.

So every slice was reviewed and verified by local Claude reviewer-verifier lanes (13 batches, batches.json), answering each
slice's questions against the code and verifying Neon's answers, with probes on PostgreSQL 19.0 where reading did not decide.
Each slice folder holds verdicts.md and verdicts.json; alert-*.md for data/security findings; *.probe/ for proving probes.

## Counts (findings.json, 115 findings; duplicates filed once under their first id)

| Verdict | data | security | refusal | other |
|---|---|---|---|---|
| PROVED | 10 | 1 | 6 | 26 |
| DISPROVED | 37 | 3 | 13 | 15 |
| OPEN | 1 | 1 | 1 | 1 |

## PROVED data, security and refusal findings (pin work)

| Finding | Severity | Title | Fix lane | Landed |
|---|---|---|---|---|
| mig-declared#own-1 | data | A stored relation moved to another level of its schema is dropped with its rows and created empty, with no dec | NC-LEVEL-MOVE | f2bf1dd4 |
| mig-apply#own-1 | data | A rerun after a stop within a no-transaction file reruns its person-written statements that committed | NC-DATASTEP | 4c48eec8 |
| mig-roles-ddl#own-1 | security | A filtered deleter of a place's relation holds table-wide SELECT and DELETE on the place's head table (no row  | NC-HEAD-GRANT | 07715ec9 |
| mig-roles-ddl#own-2 | data | A role holding INSERT on a place's (or clock's) relation through a filtered entry may call the head's SECURITY | NC-HEAD-GRANT | 07715ec9 (places), be82bc08 (clocks, int8, pairing) |
| mig-roles-ddl#own-3 | refusal | A role whose owner update rewrites a member's copies holds column UPDATE/SELECT on the member (copyGrants) but | NC-HEAD-GRANT | 023293de |
| w-frontend-rest#own-1 | refusal | An insert that stamps a clock is refused (stampedApart statements) for any role whose claims bind the relation | NC-PLAN-REFUSALS | 48d16bfc |
| w-schedule#own-1 | refusal | A later part's bound rows that read what an earlier single stratum writes crash compile when that stratum's sh | NC-PLAN-REFUSALS | 869f7f2c |
| w-borrow#own-1 | refusal | A call drawn in shares takes its unit locks share by share, in the caller's fact order, so two concurrent call | NC-SHARE-READBACK | none: DISPROVED at 271f199c by the fix lane (borrowing writes are never drawn in shares; 278-case concurrent witness) |
| w-family-removals#own-1 | data | A family member's delete removes the stored row at its key even where the stored row is a different fact | NC-MEMBER-DELETE | 271f199c |
| w-runtime-fill#own-1 | refusal | An insert computing a field a key generation reads compiles and is refused at every call (factShape) | NC-KEYGEN-REFUSAL | 8cc2f179 (+128c581f) |
| w-adapter-apply#own-1 | data | A call drawn in shares returns a read-back over only its last share's carried delta | NC-SHARE-READBACK | 88e05ba6 |
| w-ddl-stored#own-1 | data | TRUNCATE of a mutable table bypasses every judged law and stored-relation upkeep over it (a data step can comm | NC-DATASTEP | 79943d0c, 569cc748, 6dbf09a1 |
| r-optimize#own-1 | data | R07 drops the key check of a one-fact closed relation fixed by a parameter: a read returns rows at a key the r | NC-CLOSED-KEY | 5235846c |
| c-batch#own-1 | refusal | An interruption between flights of a call drawn in shares leaves its transaction open on a pooled session; the | NC-SESSION-TXN | 22df5cff (with w-adapter-apply#own-2) |
| t-text-nfc#own-1 | data | No database NFC check: a generated, derived or direct write stores text in no NFC, which grizzle then refuses  | NC-NFC-CHECK | database CHECK 89e9daef (lane R3-UTF8-3); generated-text proof 063b10a6 (NC-NFC-CHECK) |

Also landed from the round: r-http-client#own-1 (security by main's ruling: the HTTP body read only after the token is
verified, one bound) 8b4b73a3 + 56f34cce; w-adapter-apply#own-2 22df5cff; the writeOracle red the lanes classified TEST
(first bad da8e539d) 9e9107d2 + 6a2f8a27. Fix lanes reviewed their diffs with Neon before landing; the measured way to get
a Neon verdict on code is a minimal brief, the deciding source attached, one Holds/Breaks question per slice (e.g. split by
expression kind): diff-6a2f8a27/, w-runtime-fill/neon-own-1/.

## PROVED other (recorded)

- mig-diff-2#own-1: A stored generated field made caller-written is dropped and re-added at the reviewer's placeholder instead of keeping its values
- mig-apply#neon-Q1a: Head marked complete (Dbs admitted) before applySignIns and grantReplicationRight
- mig-apply#neon-A1: databaseEnsured never preloads pg_plan_advice on a database that stands
- mig-apply#neon-A2: Every COMMIT refusal worded as deferred laws; recordAlone skips refusalOf
- mig-input-errors#own-1: Uninstall drops any publication listing an installation table, a foreign one included
- mig-admission-roles#own-1: Admission tolerates any extra membership WITH INHERIT TRUE, SET FALSE: a login or theory role inheriting a predefined role whose power is no
- w-frontend-1#own-1: An insert appending to two families with immutable owners is checked against the first family only
- w-runtime-outcome#own-1: A unique object's refusal through a query entry names the target relation and its fields, not the entry
- w-runtime-flight#neon-A3: splitAddition maps the caller's member array outside hostRead; a sparse array crashes levelOrder
- w-adapter-apply#own-2: A defect while binding a later share or reading a share's rows leaves the transaction open on a session the pool reuses
- w-rules-ddl-1#own-1: Docs describe a removed judge mechanism: per-session temporary tables and a stand-up function (55Z03), which the code no longer has
- w-adapter-witness#own-1: A transient failure in the hidden-occupant diagnosis flight is reported as the first flight's non-retryable 42501 ExecutionFailure
- r-served-engine#neon-A2: rosterOf accepts a '~roster:' payload without ':' (lastIndexOf -1), naming a roster by the payload less its last character
- r-served-engine#neon-A3: ServedReader.value takes a record whose '~map'/'~set'/'~a' member is no list as a plain record, and ignores keys beside the markers
- r-served-engine#neon-A4: fileRoles does not check each role's members is a list; a role without one throws TypeError in servedDifference / loadRole
- r-bind-2#own-1: takenThrough's one-row fold drops a projection's DISTINCT under LIMIT 1 whatever the take's OFFSET, so LIMIT 1 OFFSET n would read the n-th 
- r-http-client#own-1: The handler reads a request body whole, with no bound and before the token is verified: an unauthenticated client can hold any amount of mem
- r-http-client#neon-Q2: Oversized/stalled body OOM or hang; duplicate keys and over-precise numbers altered by JSON.parse
- r-http-client#neon-A1: writeAnswer: a synchronous throw from writeHead/write/end is a defect Effect.catch does not catch, so response.destroy() is skipped
- r-http-client#neon-A2: new URL normalizes dot-segments and a bare trailing '?', so non-canonical targets match routes
- r-http-client#neon-A4: answerProgress: a routeCall interrupted before it resolves leaves read 'unasked', so HttpAnswer.pending waits forever
- r-http-client#neon-A5: clientCalls keeps a query string of options.url, so every call is RouteUnserved
- r-http-client#neon-A6: credentialOf uses 'token' in options, so {url, token: undefined} from JavaScript becomes a bearer of undefined
- c-pool#own-2: Every lease of a Unix-socket or WebSocket pool probes its session first: the reap window reads as 0
- c-errors#own-1: FATAL/PANIC told from a refusal by the localized severity, so under a translated lc_messages a PANIC answering COMMIT reads as CommitRefused
- t-text-nfc#own-2: The host judges NFC by the runtime's ICU tables, PostgreSQL by its own: equal only while the two Unicode versions are

## OPEN

- mig-apply#neon-Q3 [refusal]: No lock_timeout: fence LOCK waits unbounded while served Dbs are refused
- mig-drift#own-1 [data]: A constant's SQL body is never compared: a hand-replaced constant passes drift
- mig-drift#own-2 [security]: Grant on an installation object to a role outside the snapshot is not drift
- c-pool#own-1 [other]: A connection a middlebox drops silently within the reap window is leased as live; a write on it answers CommitUnknown though nothing reached

Decisions by main (2026-12-10/11, Bjorn's rules settle them; after the pin): the migration runner takes the ledger lock
without waiting and answers busy naming the holder (mig-apply neon-Q3); drift compares every installation function body,
IMMUTABLE constants included (mig-drift own-1); drift reports grants on installation objects to roles the snapshot does not
create (mig-drift own-2); the pool's probe-before-use rule extends to NAT idle drops (c-pool own-1); the plan-advice refusal
names the exact ALTER DATABASE line (mig-apply neon-A1).
