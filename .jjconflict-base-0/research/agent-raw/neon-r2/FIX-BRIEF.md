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
`<slice>#<n> wrong — why`. When all are done: `jj workspace forget`, delete your own folders with `rm -r <exact path>` (never move to aside/), stop
your units, and end with the same list.

## Parked (2026-12-09, main: grizzle.slice at 67 of 64 cores)

At most 8 R2 lanes run at once. A parked lane stops its own running units (`systemctl --user stop` on units it
started, nothing else), starts nothing, and waits with its work committed in its workspace until N-NEON-R2 releases
it. Every proved finding still lands; this is a load measure, not a cap on the work.

## Load emergency (2026-12-09, main, overrides every width above)

The systemd user manager is timing out (load 800+, ~460 transient units). Tests and gates at
`TURBO_CONCURRENCY=4%`, fuzz 2%. A landing gates on its touched tests and kills only: no census, no fuzz. A lane whose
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
changed symbol (`git grep -l <symbol> -- test/`), at 4%. A pure move of a type with byte-identical generated output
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
