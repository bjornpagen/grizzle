# grizzle 1.1: the plan

grizzle 1.0.1 is the version metis, den and qti-pie run; edullm is redoing its adoption. 1.1 is the next release. Four
workstreams make it, run at once by agents on one shared Linux machine (64 cores; grizzle's agents hold themselves to
about half of it: lanes are released one at a time while grizzle's slice uses under 30 cores by cgroup CPU accounting;
test units run about 2 workers each, fuzz 1).

Working rules every workstream follows: trunk-based, every change lands on main at once (fetch, rebase, gate, push);
each fix is a hard cutover (no compatibility path, no option, no alias), representation-first (the bad case is made
unexpressible), with a witness test and a kill (a mutant the witness is shown to catch); a landing's gate is `pnpm
check` (types, lint, format, dead code, all packages), the tests that import a changed module and their kills, and for
generated-output changes a byte-identity diff of the consumers' generated SQL and served files against main. Consumers
repin to main; a consumer installation may be dropped and redone (no migration compatibility). Nothing is deferred to
docs/open-work.md as a way to finish: a finding is fixed, or proved wrong, or put to the owner as a decision.

## W1. Release green

1.1 is cut when the release check passes once, clean, at one commit: `pnpm release` searches every property of both
test tiers (unit/types and database) under the release seed, each tier its own unit; and the kill census (`pnpm
kills`, every declared kill judged) runs beside or after it on the same candidate. Plan:

1. Freeze nothing; at a quiet point (no landing in flight from the review lanes of W3 and round 2), pick main's tip as
   the candidate.
2. Run `pnpm release` and `pnpm kills` on it, each as a unit.
3. Each red: replay its token at the candidate, alone; bisect to the first bad commit; route to the lane that landed
   it (or a fresh lane); the fix lands on main; rerun only that test after a red, never the full suite again for it.
4. When every red of the candidate is fixed on main, the new tip is the next candidate; repeat 2-3 until one run is
   clean, then cut 1.1 at that commit and announce its sha for consumer repins.

Known at the start: a red in test/pg/world-model/rules.test.ts at main (a refusal's DETAIL names a generated column,
not a field), with the errors lane; round-2 review lanes still landing (about ten running).

## W2. Fix consumers' workarounds at grizzle's root

metis catalogued 83 places it works around grizzle, under 18 roots (A-R, attached); an audit lane (D-AUDIT) is merging
it with edullm's, den's and qti-pie's into one list. Plan: for each root, one lane fixes grizzle so the consumer's
workaround can be deleted, as a hard cutover in grizzle's public API; the consumer deletes its workaround at its next
repin (its own session does that). Root order: by how many consumer items each deletes (A first). The likely grizzle
changes: migrate owns the whole principal lifecycle with a programmatic migrate/drift API (A); the cluster contract as
data checked at sign-in (B); a check that installs committed migrations into a throwaway database (C); exported row,
outcome and term types for served programs (D); structural identity for schema values (E); domains that carry their
Effect Schema brand (F); family origins and append-from-query (G); typed refusals per law in a write's error channel
(H); an HTTP mount and served OpenAPI (I); namespaced programs and roles shared across logins (J); derived pool and
heartbeat numbers (K); parameter-binding gaps (L); generated code following the consumer's Effect rules (M); and
N-R as listed.

## W3. Neon review round 3: half-built and duplicated features

46 review calls (slices attached), each a bounded feature: its public surface plus its implementation, ranked toward
the public API; 4 more slices come from W2's merged list once it lands. Each finding is verified against main as
PROVED, DISPROVED or OPEN (an owner decision); PROVED ones are fixed by fix lanes under the working rules, released one
at a time under the load rule; OPEN ones go to the owner. Output: a summary and an HTML page of findings and verdicts.

## W4. Finish the cold-publish budget

qti-pie's `publish` (one one-item package, 69 rows) must cost at most 250 ms of backend CPU on a session's first call
and 50 ms warm, held by a test. It is now about 655 ms cold and 70 ms warm (the lane's handoff is attached: its
measured split and its ranked next cuts). Plan: take the ranked cuts in order (one capture function per table and
event; the top-level statements' planning; then the rest of the split), each landed with its measured gain, until
both budgets hold; then hold them with a budget test that fails on a regression.

## Order and dependencies as planned

W2, W3 and W4 run now, at once, each under the load rule. W1 runs its first candidate when W3's and round 2's lanes
are quiet, and repeats until clean; 1.1 is cut at the first clean run. Consumers repin to 1.1.
