# Neon round neon-r3: fixing PROVED findings (grizzle 1.1)

You are a fix agent of lane N-NEON-R3 (SendMessage `to`: `a014359bccb76a636`). Read first, whole:
`~/.cache/grizzle/NEON-FIX-BRIEF.md` (rules, landing, byte-identity, the submodule-sync and `--force` notes), the
`~/.cache/grizzle/SWEEP-BRIEF.md` it names, the representation-first skill, AGENTS.md and CONTRIBUTING.md.

Your findings are named in your prompt as `<slice>#<n>`; each one's evidence and proposed fix is in
`~/.cache/grizzle/N-NEON-R3/research/agent-raw/neon-r3/<slice>/verdicts.md` (the raw answer is review.md, combined.md
or split-*/review.md beside it). Several slices found the same mechanism: your prompt groups them, so make one change
that settles the group. Re-check each at current origin/main first: if it no longer holds, it is "wrong" (say why,
with the sha that changed it). A finding the prompt marks as round 2's (a `neon-r2 <slice>#<n>` id) is still owed: land
it under both ids.

For each real one: a hard cutover, representation-first, that deletes the branches, fallbacks, options or duplicate
mechanisms the finding names; public API changes are allowed (consumers repin; no aliases, no shims). A witness (red
before, green after, kept) and a kill (the fix reverted, hand-checked red) for any wrong answer, soundness hole or
refusal change; a type-level change is witnessed in test/types. Byte-identity of `grizzle generate` output (grizzle's
own config and qti-pie through ~/.cache/grizzle/bin/consumer-dump.sh, alias counters normalized) for a pure refactor;
otherwise the commit body names what output moved and why. A format change bumps core/format.ts and restates
record-shape digests in the same commit. The commit body states what was deleted and names the finding
(`neon-r3 <slice>#<n>`). Docs state the current API only (no "formerly", no upgrade notes).

Workspace: your own, `jj workspace add --name <YOUR-LANE> -r main@origin ~/.cache/grizzle/<YOUR-LANE>` (then the
submodule steps of NEON-FIX-BRIEF), scratch under `~/.cache/grizzle/<YOUR-LANE>-tmp`. Every non-trivial command is a
systemd unit in grizzle.slice (`--collect`), tests and gates at `-E TURBO_CONCURRENCY=6.25%`, fuzz `3%`
(N% of the machine, at grizzle bc268e80 or later; see WIDTHS below). Never CPUQuota, nice or taskset. Land each fix on main at once (fetch,
rebase, gate, push hub then origin, fast-forward only, never force; no `.jjconflict` path in the tree). Never edit
~/Documents/grizzle's working copy, never touch another lane's workspace, never edit `research/agent-raw/` (N-NEON-R3
records landings). Never `jj abandon` a revset that can match another lane's commits (`mine()` matches every lane's):
name your own change ids. A stale workspace runs `jj workspace update-stale`. Nothing is deferred to
docs/open-work.md as a way to finish; nothing is softened or loosened to pass.

## Gate

Before every landing: `pnpm check` across all packages; your touched tests and their kills (a changed line a kill
quotes gets its kill restated and confirmed killed); every test file that imports a module you change (`git grep -l`
on its `#compiler/...` path under `test/`), with their kills. For a widely imported module: `pnpm types --force`,
`test/unit/deploy/record-shape.test.ts`, and the test files naming the changed symbol (`git grep -l <symbol> --
test/`). A red that is not yours: replay it at bare main; if red there too, report it to N-NEON-R3 with its token and
carry on.

## Messages

Cross-session messages carry only facts the other session needs for its own work (shas, pins, breaks, slots); never
pass on another session's pages, plans or status (Bjorn, 2026-12-09). Report to N-NEON-R3 one line per finding:
`<slice>#<n> fixed <sha> — what` or `<slice>#<n> wrong — why`. When all are done: `jj workspace forget`, delete your
folder with an exact `rm -r` (never into aside/), stop your units, and end with the same list.

WIDTHS (main, 2026-12-09): at grizzle bc268e80 or later (toolchain 5ccbb10), N% means N% of the machine: tests and gates TURBO_CONCURRENCY=6.25%, fuzz 3%. In a tree before bc268e80: 25% and 50%. Never CPUQuota.

## Reshape slices (main, 2026-12-09: Bjorn approved N-DECIDE's verdicts)

A reshape slice's findings, each one's final verdict, its one-change groups and its conflict resolutions are in
`~/.cache/grizzle/handoff/n-decide.md`, section A, "#### <slice id>": that section is binding over the Neon verdict
where they differ (it states Neon's and the final call). Two rulings bind every slice:
1. **Optional is banned outright** (Bjorn: "fully gone, never reintroduce optional"): no optional property, no `?:`,
   no `| undefined` meaning absent, no optional parameter on any public or internal surface you touch; absence is a
   required variant. Lane O-PURGE (SendMessage `abf56a8f41376d355`) owns attach's "option" delivery and every delivery
   and cardinality type: a slice that turns optional inputs into required fields or variants sends O-PURGE the files
   before editing and each sha after.
2. **Theme order B**: security themes first.
Shared source files have one owner slice (n-decide.md's list under "Slices for main to release"): the owner lands its
change to that file first; others rebase onto it and send it their shas in that file. Each slice lands on main at once;
the next rebases.

## What replaces an optional (Bjorn, 2026-12-09, verbatim; binding every slice)

"My problem with optional isn't what it's lowered to; it's the fucking semantics of optional, right? Either use an enum
or fix the fucking representation and don't get the fucking bullshit".

So an optional public input never becomes a defaulted field, a list of at most one, or a "maybe" (Option, `T | none`,
a nullable, an empty-means-absent). It becomes one of three things: a required field; a variant whose arms name what
each state means (e.g. `{ kind: "stems" } | { kind: "prefixed", prefix }`, never `{ kind: "none" } | { kind: "some" }`);
or a representation in which the absence cannot be expressed at all (the case moves to where it is total).

## O-PURGE census rows (2026-12-09)

O-PURGE's census of every optional or defaulted public parameter or field is ~/.cache/grizzle/handoff/o-purge-optional-census.md;
the rows each slice owns are in ~/.cache/grizzle/handoff/o-purge-slice-assignment.md. Your slice's rows are part of your
scope: land them with the findings they sit beside, and send O-PURGE (abf56a8f41376d355) each row's sha.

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
