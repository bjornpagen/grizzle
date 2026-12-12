# Neon round migrate-fuzz (lane T-MIGRATE-FUZZ, 2026-12-09)

The design of generative and deterministic-simulation suites for a consumer's schema evolution (generate and migrate
between versions of one schema). Subject: shared/design-draft.md and the suites and runner code each slice names.
Outcome: ~/.cache/grizzle/update/migration-fuzz-design.html.

| slice | status | USD | proved | disproved | open |
|---|---|---|---|---|---|
| s1-generator | stop | 0.90 | 8 | 0 | 1 |
| s2-oracles | stop | 0.82 | 12 | 0 | 1 |
| s3-failure | length, empty; split | 0 | | | |
| s3-failure/split-a | length, empty: exhausted | 0 | | | |
| s3-failure/split-b | stop | 0.89 | 5 | 4 | 2 |
| s4-concurrency | stop | 1.05 | 9 | 2 | 0 |
| s5-consolidation | stop | 0.59 | 5 | 2 | 3 |
| s6-review-drift | stop | 0.84 | 9 | 1 | 0 |
| total | | 5.09 | 48 | 9 | 7 |

Engine findings proved:
- s6#4: a reviewer's step at the data-step place of a draft whose only data steps are fills or the backfill was never
  fully re-checked (deploy/diff/diff.ts stepWrites); a DELETE of a closed parent's last child committed with its rule
  broken. Fixed by T-MIGRATE-FUZZ: every Structure holding a data step re-checks in full.
- s3b#2: the ledger records how many files of a folder started, not which; renaming the unfinished files of a partial
  folder can make another file run first. Routed to M-APPLY.

Toolchain findings proved (s4#4, s4#5): interleave's seenNow records only ended sessions; runOnce reads spec.state
before releasing sessions. Routed to M-RACE.

Open for the owner: s1#1/s2#13/s5#1 one walk or a family of properties (recommended: the family); s5#4 the carry
model independent of the drafter or one CarryIntent (recommended: independent, the FK carry stated as spec); s5#8 the
catalog oracle per schema-changing step or every step; s3b#5 a damaged ledger row reported as moved; s3b#10 branded
file ordinals.
