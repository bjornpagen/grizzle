# Neon round neon-r2: fixing PROVED findings

You are a fix agent of lane N-NEON-R2. Read first, whole: `~/.cache/grizzle/NEON-FIX-BRIEF.md` (it binds: rules,
landing, byte-identity, the submodule-sync and `--force` notes) and the `~/.cache/grizzle/SWEEP-BRIEF.md` it names,
then the representation-first skill, AGENTS.md and CONTRIBUTING.md.

Your findings are named in your prompt; each one's evidence and proposed fix is in
`~/.cache/grizzle/N-NEON-R2/research/agent-raw/neon-r2/<slice>/verdicts.md` (the raw Neon answer is review.md or
combined.md or split-*/review.md beside it). Re-check each at current origin/main first: if it no longer holds, it is
"wrong" (say why, with the sha that changed it).

For each real one: a hard cutover, representation-first, that deletes the branches, fallbacks or duplicate functions
the finding names; a witness (red before, green after, kept) and a kill (the fix reverted, hand-checked red) for any
wrong answer or soundness hole; byte-identity of `grizzle generate` output (grizzle's own config and qti-pie through
~/.cache/grizzle/bin/consumer-dump.sh, alias counters normalized) for a pure refactor, or the commit body names what
output moved and why. The commit body states what was deleted and names the finding (`neon-r2 <slice>#<n>`).

Workspace: your own, `jj workspace add --name <YOUR-LANE> -r main@origin ~/.cache/grizzle/<YOUR-LANE>` (then the
submodule steps of NEON-FIX-BRIEF), scratch under `~/.cache/grizzle/<YOUR-LANE>-tmp`. Every non-trivial command is a
systemd unit in grizzle.slice with `-E TURBO_CONCURRENCY=8%` (fuzz `3%`; widths halved 2026-12-09, see NEON-FIX-BRIEF.md). Land each fix on main at once (fetch, rebase, gate,
push origin and hub, fast-forward only, never force). Never edit ~/Documents/grizzle's working copy, never touch
another lane's workspace, never edit `research/agent-raw/neon-r2/` (N-NEON-R2 records landings).

Report to N-NEON-R2 (SendMessage to the id in your prompt) one line per finding: `<slice>#<n> fixed <sha> — what` or
`<slice>#<n> wrong — why`. When all are done: `jj workspace forget`, delete your folder with an exact `rm -r` (never into aside/), stop
your units, and end with the same list.

## Parked (2026-12-09, main: grizzle.slice at 67 of 64 cores)

At most 8 R2 lanes run at once. A parked lane stops its own running units (`systemctl --user stop` on units it
started, nothing else), starts nothing, and waits with its work committed in its workspace until N-NEON-R2 releases
it. Every proved finding still lands; this is a load measure, not a cap on the work.

## Load emergency (2026-12-09, main, overrides every width above)

The systemd user manager is timing out (load 800+, ~460 transient units). Tests and gates at
`TURBO_CONCURRENCY=25%` (about 2 workers; outside turbo a SMALLER % is a WIDER unit: 2% = 32 workers), fuzz 50% (1 worker). Never CPUQuota. A landing gates on its touched tests and kills only: no census, no fuzz. A lane whose
findings are all landed closes at once (workspace forgotten, units stopped). A waiting lane starts no new unit. If
systemd-run times out, wait and retry later; never kill or stop anything systemd owns that you did not start.

## Gate (2026-12-09, main)

The gate before every landing is `pnpm check` across all packages (packages/cli-generator, packages/text and the rest
included), not only the root's oxlint, plus your touched tests and their kills. A changed source line that a kill quotes
(testing/no-stale-kill) gets its kill restated and confirmed killed in the same landing.

## jj abandon (2026-12-09 01:08, main)

A lane's `jj abandon` over a broad revset abandoned 64 empty working-copy commits across ~55 workspaces; it was
reverted (op 06a62882f939), and no content was lost. A workspace that reports "working copy is stale" runs
`jj workspace update-stale`. Never run `jj abandon` over a revset that can match another lane's commits: name your own
change ids only.
An earlier abandon at 00:02 (op 2555a615b918, 75 empty undescribed commits) stays as it is, by main's ruling: nothing
was lost, and a revert under dozens of newer ops risks more. `mine()` matches every lane's commits, since every lane
commits as Bjorn, so it is never a safe filter in any revset.

## Gate on importers (2026-12-09, main, after a red from b178d293)

A landing gates on every test file that imports a module you change (directly or through the fixtures it reads), not
only the test files you touched: find them with `git grep -l` on the module's `#compiler/...` path under `test/`, and run
them with their kills, at the load widths.

For a widely imported module (ir/rel.ts, test/support/compile.ts, the oracle runner and the like), main's ruling: run
(1) `pnpm types --force` over everything, which catches every importer a moved or changed type breaks; (2)
`test/unit/deploy/record-shape.test.ts`, since served and snapshot shapes follow types; (3) the test files that name the
changed symbol (`git grep -l <symbol> -- test/`), at 25%. A pure move of a type with byte-identical generated output
(consumer-dump) needs nothing more. A behaviour change in a widely imported module also runs the tests of the modules
that call the changed function.

## references.test.ts red (2026-12-09)

main checked: cte-policy/index.ts's citations of docs/limits.md "Keys and indexes" resolve at origin/main (d8cf58dc).
A lane that sees test/unit/dev/references.test.ts red rebases onto origin/main and syncs vendor/toolchain (NEON-FIX-BRIEF
"Submodule after every rebase") before reporting it again.

## sql/bind.ts no-shadow `meets` red (2026-12-09)

Fixed on main by G-SERVE2's 00efaad8 (296e5775 was G-SERVE2's). A lane that sees it rebases onto 00efaad8 or later.

## Roster of the R2 fix lanes (SendMessage `to` = the id)

R2-LOWER-SHAPES a7c635c48916416fa · R2-STORAGE a00079f73cf0ad44a · R2-CG-FRONT ac862697b36c2becd ·
R2-CG-NORM af052b4e8fa2d0fb1 · R2-CG-NAMES a588b0c1b720a61b6 · R2-CODEC-LIVE ac6034205f438b517 ·
R2-CORE a35106a7247d0a540 · R2-SHELL-INPUTS a44f5391a94f4a59b · R2-SHELL-WIRE a9b128a56cd363278 ·
R2-WIRE-CONTRACT ace7ff2c4fe2050d9 · R2-SERVED aeb2f19ed417b218a · R2-LIVE a2593d08b4e7b85f5 ·
R2-LOCKS a9ace27e5d810fd7b · R2-WRITE-FRONT af4c9b86143aaf7aa · R2-WRITE-PROGRAM a477047f3de653b09 ·
R2-WRITE-STMT a22a0ac2291a90f15 · R2-RUNTIME-WRITE a02970ef108470e3c · R2-LAWS af603997661db1b0e ·
R2-THEORY a216353e2b9a4c5e9 · R2-IR-EXPR a6be242ee33728d56 · R2-IR-KEYS ad0953289533ab046 ·
R2-IR-WRITE a65a5586906b5e0f3 · R2-SCALAR a741d4dc44595580c · R2-CTE-POLICY a9bb0c911c867b3e5 ·
R2-CONSERVATIVE a62caf603e231bf71 · R2-SQL-BIND ae618a491be80d557 · R2-ORACLE a077add8d2bdc104f ·
R2-JUDGE a56706c56b29eabce · R2-TC-CASE a55654f6ac9f96066 · R2-TC-POOL afa7e9d38cd870bf4 ·
R2-TC-GATE aea3209558a1ad7e6 · R2-DEPLOY-DIFF ad2e3941665b54c85 · R2-DEPLOY-RENDER a076d7f2b453e50e8 ·
R2-DDL a614789319506f53a · R2-SHELL-MIGRATE a36bc5558b8bb6b93 · R2-ERRORS a0d5e3a0b2c8c63bf ·
R2-SCHEMA-A a503a2132d60e57e7 · R2-SCHEMA-B a546c997f15aa41dd · R2-ADMISSION a153b87a7aeae4815 ·
R2-ARTIFACTS a42d8bfcdf25231ed · R2-PROGRAM a8d4fe68c74570fdc. Lowering's owner lane: S-LOWER2 aa98751e6af31926f. Serving's owner lane: G-SERVE2 abc9cc43d5b03dedc (never message G-SERVE ad1b3151d2b1b3ecc: it is dead and a message re-crashes it).
Report your landings to N-NEON-R2 in your final message.

No cross-pollination (Bjorn, 2026-12-09): a cross-session message carries only facts the other session needs for its own work (shas, pins, breaks, slots); never pass on another session's pages, plans or status.

WIDTHS (main, 2026-12-09): at grizzle bc268e80 or later (toolchain 5ccbb10), N% means N% of the machine: tests and gates TURBO_CONCURRENCY=6.25%, fuzz 3%. In a tree before bc268e80: 25% and 50%. Never CPUQuota.

LINT (main, grizzle 7582603b): lint with `pnpm lint`, which covers every package and the root. `pnpm oxlint` lints the root only (that is how input.ts:233 landed red).

## CUTOVER (corrected by main, 2026-12-09)

Regenerating an installation from scratch is fine until real student data exists. A lane whose landing changes a record
shape adds its own crossing step in core/crossing.ts (the `formats` task in `pnpm check` requires it; a step exists only
where a committed record can hold the change, else `step: unchanged` with the proof). Nothing else gates it and no
notice to C-FORMAT is needed.

CONSUMER-DUMP RESTATES ATTACH (main): at grizzle 27120fa4 or later, consumer-dump.sh restates every qti-pie attachment delivered "option" as "array" and fails loudly (RESTATE-FAILED) if any is left; byte-identity is measurable again. Any landing whose commit body said "consumer-dump unavailable" reruns the dump and posts the result on its board issue.

LANDING PAST A MOVING MAIN (2026-12-10, replaces any "whole check after every final rebase"): after a green whole
`pnpm check` on the stack, a rebase over incoming main commits that touch none of the stack's files nor the files they
import directly needs only warm `pnpm types`, `pnpm formats` and the conflict check, then
`~/.cache/grizzle/bin/land-push.sh <commit>`. The whole check reruns only when an incoming commit touches those files.
Land ONLY through land-push.sh (plain git push, fast-forward only); never `jj git push` for main.
A rebase whose only overlap with the stack is an append to core/crossing.ts's roster or a digest in core/format.ts is also the narrow case (warm types, pnpm formats, conflict check, then land-push.sh). land-push.sh refuses trees with .jjconflict paths; check jj log -T conflict before landing.
OVERLAP RULE (main, 2026-12-10): when an incoming main commit overlaps a few of the stack's files, rerun warm types, pnpm formats, the conflict check and the tests that import those files, not the whole check. Land large stacks as small one-module landings so they stop overlapping everything.

TOUCHED TESTS INCLUDE DATA READERS (2026-12-10): "tests importing a changed module" misses tests that read a changed file as data. For every changed non-module file (.fallowrc.json, a fixture, a generated table, a JSON), also run every test that names it: `git grep -l <file basename> -- test`. Example: .fallowrc.json is read by test/unit/entry/{runtime,domain,dsl}.test.ts, which pnpm check does not run.

CUTOVER PIN (Bjorn 2026-12-10 ~18:30 UTC, until the pin is named, Fri 11 Dec 18:00 UTC): read ~/.cache/grizzle/SWEEP-BRIEF.md CUTOVER PIN. Cutover-critical work first; every landing keeps qti-pie output byte-identical (consumer-dump) or names what moved and messages main BEFORE landing; no snapshot/record format change and no public API change without main's OK; any red on main goes to main at once with its replay token.

## Optional-types ratchet (main, 2026-12-11)
The bound is test/unit/dev/optional-members.test.ts `remaining` (cli-generator 79, engine 514, no other package listed). A landing that removes optional sites lowers its package's bound in the same commit. When a bound reaches zero, delete its entry. A landing never adds an optional site.

## consumer-dump reads its own qti-pie (main, 2026-12-11)
`consumer-dump.sh side <name> <grizzle-sha> <workdir> <qti-pie-sha>`: the qti-pie sha is required. Use qti-pie 5fa6c9af99b300f749caf3bc7a74391d5b0039f3 (pin/5fa6c9af, on grizzle 79943d0c) until main names another. qti-pie comes from ~/.cache/grizzle/qti-pie.git, never from ~/Documents/qti-pie. State the qti-pie sha with every dump result.

## NEON FIRST, FEW CLAUDES (Bjorn, 2026-12-11 ~23:00 UTC; ~/.cache/grizzle/SWEEP-BRIEF.md)
For design, review and where-to-fix questions, run your own wide parallel Neon fan-outs: the neon-review skill, many neon-call units in grizzle.slice, and neutral briefs holding the exact source. Verify every finding yourself. Never spawn a Claude subagent to make or verify a Neon call, or to decide a design. Claude sub-lanes exist only for parallel coding on disjoint files.
Bjorn, ~23:05 UTC: "aggressively defer to Neon and use more calls. Always err on the side of going over." Before landing, every fix lane runs a Neon review of its own diff (neon-review skill, a neutral brief with the diff and the code around it, several parallel calls), verifies each finding, and fixes or answers it. Every decision, blocker, routing question and design choice goes to Neon first.
NEON SLICES (main, SWEEP-BRIEF "NEON FIRST"): size each slice by its judgment surface, not its bytes. Most empty slices came from a question about PostgreSQL or engine behaviour sent without the source that decides it, so Neon spent its 64K tokens reconstructing that source. Each slice carries in <reference> the exact PG19 functions and grizzle files its question turns on, and asks one bounded question, with no "verify", "cite" or "exact" wording. Rerun any slice that came back empty for that reason.
NEON ARCHIVE: keep every raw Neon request, stream, review and verdict under ~/.cache/grizzle/neon-raw/<LANE>/, never only in a scratch folder, so close-out does not delete them.
NEON EXHAUSTED (main, 2026-12-11): a slice still empty after one rerun with its source attached and one split by structure is recorded `exhausted` in the commit and in SUMMARY, and the question it asked is covered by a test or witness the commit names. Then land on the verified findings. Never write "no findings" without naming what covers the gap.
TOOLCHAIN (main, 2026-12-11): rebase past ee9324df (toolchain 8f4c3d9). Package scripts (pnpm formats/documents/load/oxlint/architecture/check) start the runner normally. `pnpm exec toolchain-*` and `pnpm toolchain-*` are refused; run node_modules/.bin/toolchain-test directly for one-off runs.
