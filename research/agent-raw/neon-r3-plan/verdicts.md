# Verdicts: neon-r3-plan (the grizzle 1.1 plan)
Status: stop | Cost: $0.73

| # | Finding | Verdict | Evidence | Disposition |
|---|---------|---------|----------|-------------|
| 1 | Cut can happen before W2/W3/W4/round 2 finish | PROVED | plan W1 gates only on a quiet moment and a clean run | Add a readiness gate: round-2 lanes closed, W2 roots in 1.1 landed, W3 PROVED fixed and OPEN decided, W4 budgets met |
| 2 | "Freeze nothing" does not converge | PROVED (freeze), DISPROVED (release branch) | candidates chase main's tip while features land; a release branch is refused (no release side lines, Bjorn 2026-11-19) | Feature freeze on main from candidate to cut: only red fixes land |
| 3 | W2/W3/round 2 collide on the same surfaces | PROVED (one owner per API area), DISPROVED (phasing) | sequencing to avoid clashes is refused (no-backlogging ruling 2026-11-17); duplicate fix lanes on one surface are real | One ownership matrix: each API area's W2 root and W3 findings go to one lane |
| 4 | Byte-identity gate contradicts intentional output changes | DISPROVED | the consumer dump is a diff to explain, not one required empty; lanes land moved served files and formats with the diff stated (e.g. b9c1b95d, 0f29865f) | Plan wording only |
| 5 | W2 ordered by count, not dependency | PROVED | J, H, F reshape D's types; B underlies A and C; G and N share the query-entry write path | Order W2 by a dependency DAG over the merged themes |
| 6 | Some roots collide with settled rules | PROVED (F) | "domain is an Effect Schema" meets the no-Effect-Schema-in-packages/*/src rule; needs a type-level brand design | Design note before the F lane; K/C/A/O fit as derivations or general forms |
| 7 | A timed budget test breaks test rules | DISPROVED | Bjorn ruled the submit budget test-enforced (2026-11-24), budgets count user-mode CPU (2026-12-01); deterministic counters beside it still worth adding | Keep; add count budgets |
| 8 | W4's ranked cuts cannot reach 250/50 | PROVED | handoff: cold ~655 with planning ~280 and compile/startup ~300; listed cuts sum well under the 405 ms gap; warm 70 has no profile; the advice parse-cache patch cannot ship (stock PG 19.0 only) | Profile warm; state the cuts' ceiling; escalate the gap to the owner |
| 9 | W4 measured on an outside fixture | PROVED | handoff: "a per-publish budget needs a qti-pie-shaped fixture in grizzle" | In-repo qti-pie-shaped bench fixture with deterministic counters |
| 10 | No consumer trial before the cut | PROVED | plan stops at "consumers repin to 1.1"; the tools exist (scripts/consumer-leg.sh, cold consumer typecheck) | Trial repin of metis and qti-pie in copies on the candidate, before the cut |
| 11 | Landing livelock, test selector, witness per class | DISPROVED | CONTRIBUTING: lanes land through the land queue and its gate; the importer selector is FIX-BRIEF's ruling; type-level witnesses live in test/types | Drop |
| 12 | Lane caps, semaphores, clear red first | DISPROVED | refused: no meta-constraints or lane caps (2026-11-15), no backlogging (2026-11-17) | Drop |
| 13 | OPEN items: no gate, no dedupe | PROVED | plan names no OPEN closure rule or cross-slice dedupe | One owner packet of OPENs; dedupe findings before fix lanes |
| 14 | Release gate omissions | PROVED (part) | test/schedules is in pnpm release (CONTRIBUTING); cli-generator's own tests (packages/cli-generator/test) are not in scripts/release.sh or tiers.sh; the version bump must precede the final candidate | Add cli-generator tests to the release; bump before the candidate |
| 15 | Docs and SKILL.md have no post-cutover owner | PROVED | packages/grizzle/skills/grizzle/SKILL.md is in no slice or workstream | A docs + SKILL.md pass after the API freeze, before the cut |
| 16 | Triage loop lacks branches for kill survivors and flakes | PROVED | plan step 3 has one path (replay, bisect) | Branch: survivor reruns its kill; non-reproducing red gets a flake hunt (at most 4 copies) |

PROVED 11 (2, 3 in part), DISPROVED 5 (4, 7, 11, 12, and the release-branch half of 2).
