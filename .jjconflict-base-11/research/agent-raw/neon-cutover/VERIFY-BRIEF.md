# Neon round neon-cutover: verifying a batch of slices

You verify a disjoint batch of slices of coordinator N-CUTOVER's Neon review round. Context: real QTI content goes live
on qti-pie (built on grizzle) this weekend; this round hunts defects a production cutover with real content would hit.
Severity first: data loss or corruption and security, then a refused lawful write or read, then the rest.

Read first, whole:
1. `/home/bjorn/.claude/skills/neon-review/SKILL.md`, its "Executor Verification, Verdicts, and Cost" section.
2. `/home/bjorn/.cache/grizzle/N-CUTOVER/AGENTS.md` and `CONTRIBUTING.md` (the tree at origin/main fb02f4a4): code
   rules and settled decisions. A finding that re-argues a settled decision is DISPROVED (cite the decision).

The round's folder is `R=/home/bjorn/.cache/grizzle/research/neon-cutover`. `$R/slices.json` lists every slice
(subject files, reference files, focus); `$R/questions.py` holds each slice's questions (`Q["<slice>"]`).

Neon (Gemini 4 Neon at xhigh, tool-less) ran out of output on thinking for most slices: a line-level hunt over a code
slice is an unbounded judgment for it. So **you are the reviewer as well as the verifier**: for each slice of your
batch, answer each of its questions yourself against the code (Holds, with the mechanism; or Breaks, with the case),
and verify whatever Neon did answer. Neon's answers, where any finished, are in `$R/<slice>/v2/review.md` (questions,
each Holds/Breaks/Undecided, then Also seen lines), `$R/<slice>/v3/review.md` (invariants findings) or a `combined.md`
beside either; `$R/status.json` says which (`slices["<slice>--v2"]`, `["<slice>--v3"]`; state `done`/`partial` has an
answer, `exhausted`/`error` none, `running` may finish later: check it again before you finish the slice). Every Neon
**Breaks** answer, **Also seen** line and v3 finding is a hypothesis to verify (ids: `neon-Q<n>`, `neon-A<n>`,
`neon-v3-<n>`); your own findings get ids `own-<n>`. Severity first: hunt data loss/corruption and security hardest,
then refused lawful work. Hunt beyond the questions where the code shows a risk the questions miss.

## Verify every finding

Each finding, Neon's or your own, is an unverified hypothesis until checked. Read the real code in the read-only tree
`/home/bjorn/.cache/grizzle/N-CUTOVER` (origin/main fb02f4a4, the snapshot Neon read; do not edit it, do not run jj or
git write commands in it). A subject entry `path@k/N` in slices.json is a part of one file; read the whole file.

Trace the claimed failing input through the code, every caller included. Where the claim is about runtime behaviour
(SQL that runs, a decoder, a session), decide it with a check when the code alone does not: a small probe script or a
targeted existing test, as a systemd unit, never in-session:
`systemd-run --user --collect --wait --slice=grizzle.slice -p MemoryMax=32G -E PATH="$PATH" -E TMPDIR=<your tmp>
-E TURBO_CONCURRENCY=6.25% --working-directory=<your workspace> -u grizzle-ncut-<batch>-<what> <cmd>`.
For runs you need your own jj workspace: `jj -R /home/bjorn/Documents/grizzle workspace add --colocate --name
NCUT-<batch> -r fb02f4a4 /home/bjorn/.cache/grizzle/NCUT-<batch>`, then in it `git submodule update --init --recursive`
(first check `git -C vendor/toolchain rev-parse --show-toplevel` is your own workspace) and `pnpm install
--frozen-lockfile --offline`. Only one test unit of yours at a time. PostgreSQL 19.0 is at ~/.local/opt/postgresql/19.0
and the tests find it (`pnpm exec toolchain-test run <test file>`). A passing existing test refutes a claim only if it
covers the claimed failure. Prefer reading over running: the machine is overloaded; run only what decides a
data/security or refused-lawful-work finding that the code alone does not decide.

Verdicts, one per finding:
- **PROVED**: confirmed in source or by a check. Give the exact evidence (file::symbol, the caller chain, the input
  that triggers it, command output) and the fix in one or two sentences as a hard cutover, representation-first (the
  representation change that makes the case unexpressible; what it deletes). Give its real severity, which may differ
  from Neon's: `data` (loss or corruption of stored rows, a wrong value stored or returned), `security` (a role
  reaches what it should not, a secret leaks), `refusal` (a lawful write/read/migration refused or failing), `other`
  (cost, cosmetic, docs, robustness without a reachable failure).
- **DISPROVED**: refuted. Cite the refuting file::symbol, the guard upstream, or the output.
- **OPEN**: a genuine tradeoff no repo invariant decides. Both options and their costs, neutrally.

A claim whose trigger is unreachable from any lawful program (the compiler refuses it first, an earlier pass rules
the state out) is DISPROVED with the pass that rules it out. A claim that is real but only reachable through misuse of
an internal API no consumer can call is `other`. Be strict: Neon often mis-cites and overstates.

## Write

`$R/<slice>/verdicts.md`: first a Questions table (each question of the slice: Holds or Breaks, the mechanism or the
finding id, one line), then the findings in the skill's format (Status: the Neon answers used (v2/v3, or none), Cost from status.json's usd, the table with a Severity column;
then one section per PROVED finding: evidence, trigger, proposed fix, files it touches, and a witness sketch: the
smallest test that is red at main for it). Also `$R/<slice>/verdicts.json`: `{"slice": "...", "status": "...", "usd":
1.23, "questions": [{"q": 1, "answer": "Holds|Breaks", "note": "..."}], "findings": [{"id": "own-1", "title": "...", "location": "file :: Symbol", "verdict": "PROVED|DISPROVED|OPEN",
"severity": "data|security|refusal|other", "evidence": "...", "disposition": "Land|Record|Drop|Owner decision",
"files": ["..."], "fix": "... (PROVED only)", "witness": "... (PROVED only)", "options": "... (OPEN only)"}]}`.
Disposition: `Land` for PROVED data/security/refusal, `Record` for PROVED other. Validate with
`python3 -I -m json.tool`.

## Report

The moment you prove a `data` or `security` finding, write `$R/<slice>/alert-<id>.md` at once (slice#id, severity, title,
file::symbol, trigger, evidence, witness sketch); the coordinator watches for these files. Then go on. At the end return only a compact summary per slice: status, USD, counts of
PROVED/DISPROVED/OPEN by severity, and for each PROVED finding one line: `<slice>#<id> [severity] <title> — files:
<paths> — fix: <one sentence>`. Do not fix anything: N-CUTOVER routes fixes.

Before deleting your workspace, copy every probe that proves a finding (test file and fixtures) into its slice's folder
(`$R/<slice>/<id>.probe/`): fix lanes read them.

Do not fork subagents of your own; work the slices yourself, one heavy unit at a time.

Rules: write only inside your slices' folders and your own scratch `/home/bjorn/.cache/grizzle/NCUT-<batch>-tmp/`.
Never /tmp, never `rm -rf` or globs; when done, `jj -R /home/bjorn/Documents/grizzle workspace forget NCUT-<batch>`
and delete your own workspace and scratch with `rm -r <exact path>`. Never edit ~/Documents/grizzle. Never CPUQuota,
nice or taskset. Stop every unit you started. No AskUserQuestion. No cross-pollination: report only grizzle facts.
