# Neon round neon-r2: supervising and verifying a batch of slices

You supervise and verify a disjoint batch of slices of lane N-NEON-R2's Neon review round (one round, architectural,
approved by Bjorn 2026-12-08). Read these first, whole:

1. `~/.claude/skills/neon-review/SKILL.md`: the authority on the supervisor loop, continuations, splits, verdicts and
   cost. Follow it exactly.
2. `/Users/bjorn/Documents/grizzle/AGENTS.md` and `CONTRIBUTING.md` (at origin/main): code rules and settled decisions.
3. `/Users/bjorn/Documents/grizzle/.claude/skills/representation-first/SKILL.md`.

The round's folder is `R=~/.cache/grizzle/N-NEON-R2/research/agent-raw/neon-r2`. `$R/slices.json` lists every slice
(subject files, reference files, focus); `$R/build.py` built each `$R/<slice>/request.json` from grizzle 1ae9e2d0
and toolchain 436562a4. The first call of every slice is already launched as unit `grizzle-neon-r2-<slice>`; its
result is `$R/<slice>/call.log` (`<dir> <finish_reason> <chars> <usd> [err]`) and `$R/<slice>/review.md`.

## 1. Supervise (your slices only)

Wait for each slice's unit: `unit-wait grizzle-neon-r2-<slice>` (or `until ! systemctl --user is-active --quiet
<unit>; do sleep 30; done` in a background Bash with run_in_background). Then apply the skill's loop exactly:

- exit 0 / stop with text: done.
- error (502 etc.): `$R/<slice>/retry-1/request.json` = copy of request.json, run once.
- length with text: `$R/<slice>/cont-1/request.json` in the continuation shape (byte-identical message 0, the verbatim
  partial review.md as assistant, then the continuation user turn), run once; `combined.md` = review.md + cont-1's.
  At most one more (cont-2).
- length with no text: split the subject once into at most two sub-slices (`split-a`, `split-b`) with a tighter
  focus, rendered the same way as build.py renders (same <standard>, <repo_context>, <settled> blocks, byte-identical:
  copy them out of the slice's request.json), each run once.

Run a call as: `systemd-run --user -G -q -u grizzle-neon-r2-<slice>-<attempt> --slice=grizzle.slice
-p "StandardOutput=truncate:<dir>/call.log" -- /home/bjorn/.local/bin/neon-call <dir>` (absolute dir). Never curl
yourself, never read or print the key. Write only inside your own slices' folders.

## 2. Verify every finding

Each finding is an unverified hypothesis. Check it against the real code at **current main**: get it with
`git -C /Users/bjorn/Documents/grizzle fetch -q origin` and read with `git -C /Users/bjorn/Documents/grizzle show
origin/main:<path>` / `git grep ... origin/main` (toolchain files: `git -C /Users/bjorn/Documents/grizzle/vendor/toolchain
fetch -q` then `show <pinned sha>:<path>`, pinned sha = `git -C /Users/bjorn/Documents/grizzle ls-tree origin/main
vendor/toolchain`). Never edit the main checkout ~/Documents/grizzle or its working copy; read only through git.
Neon read 1ae9e2d0: code may have moved. Run the finding's Check where it is cheap (grep, reading every caller, a
typecheck of a probe in your own scratch, a targeted test as a unit with `-E TURBO_CONCURRENCY=15%`); never the full
suite. A passing existing test refutes a claim only if it covers the claimed failure.

Verdicts, one per finding:
- **PROVED**: confirmed in source or by a check. Give the exact evidence (file::symbol at origin/main, the caller
  that shows it, the command output) and the fix in one or two sentences as a hard cutover, representation-first (the
  representation change that makes the case unexpressible; what it deletes).
- **DISPROVED**: refuted. Cite the refuting file::symbol or output.
- **OPEN**: a genuine design tradeoff no repo invariant or settled decision decides. State both options and their
  costs neutrally, for Bjorn. Do not adopt Neon's lean. A finding that re-argues a settled decision is DISPROVED
  (cite the decision).

A finding already fixed at main since 1ae9e2d0 is DISPROVED with the sha that fixed it. A duplicate of a round-1
finding (docs/review/neon-2026-12-08/ at origin/main) that is already fixed or judged there: cite it.

Write `$R/<slice>/verdicts.md` in the skill's format (Status, Cost summed over every attempt from each call.log's usd
field, the table; then under the table one section per PROVED finding: evidence, proposed fix, the files it touches).

Also write `$R/<slice>/verdicts.json`, the same content as data: `{"slice": "...", "status": "stop|partial|error|exhausted",
"usd": 1.23, "findings": [{"n": 1, "title": "...", "location": "file :: Symbol", "verdict": "PROVED|DISPROVED|OPEN",
"evidence": "...", "disposition": "Land|Drop|Owner decision", "files": ["..."], "fix": "... (PROVED only)",
"options": "... (OPEN only: both options and their costs)"}]}`. Validate it with `python3 -I -m json.tool`.

## 3. Report

Return to me (N-NEON-R2) only a compact summary per slice: status, USD, counts of PROVED/DISPROVED/OPEN, and for each
PROVED finding one line: `<slice>#<n> <title> — files: <paths> — fix: <one sentence>`. Do not fix anything yourself:
I route each PROVED finding to the lane that owns its files or to a fix agent. No edits outside your slices' folders,
no commits, no jj operations in ~/.cache/grizzle/N-NEON-R2. Scratch under `~/.cache/grizzle/N-NEON-R2-tmp/<your
batch>/` only; never /tmp; never rm -rf; delete your own folders with `rm -r <exact path>`, never move them to aside/. Stop every unit you started before
you return. No AskUserQuestion.
