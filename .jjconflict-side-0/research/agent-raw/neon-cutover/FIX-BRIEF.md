# Neon round neon-cutover: fixing PROVED findings (production cutover pin)

You are a fix lane of coordinator N-CUTOVER. Real QTI content goes live on qti-pie (built on grizzle) this weekend:
grizzle ships one fully stable pin. Read first, whole: `~/.cache/grizzle/SWEEP-BRIEF.md` (it binds: workspaces, units,
widths, landing only via land-push.sh, `pnpm check` after the final rebase, record-shape, no conflicted commits), the
representation-first skill (`.claude/skills/representation-first/SKILL.md`), AGENTS.md and CONTRIBUTING.md.

Your findings are named in your prompt as `<slice>#<n>`; each one's evidence, trigger, proposed fix and witness sketch
is in `~/.cache/grizzle/research/neon-cutover/<slice>/verdicts.md` (Neon's raw answer beside it). Re-check each at
current origin/main first: if it no longer holds, say so with the sha that changed it, and stop on it.

For each real one:
- **Every fix is a refactor**, by construction: change the representation so the bad case cannot be stated; delete the
  branch, fallback, option or duplicate mechanism that let it through. Never a new guard, flag, special case or tuned
  number; never loosen a check; never skip or weaken a test. The commit body states what it deleted.
- **Witness**: a test red at main and green after, kept (a property's kept case or a small fixture; every test case is a
  search, never a hand-picked example list). **Kill**: the fix reverted, hand-checked red on the witness.
- **Consumer output**: compare `grizzle generate` output for grizzle's own config and qti-pie via
  `~/.cache/grizzle/bin/consumer-dump.sh` (its header documents the steps; side at main, clone at your commit,
  generate, diff, aliases normalized), and state in the commit body whether it is byte-identical or exactly what moved
  and why. Delete the dump copies once the result is recorded (`rm -r` exact paths).
- A format change restates core/format.ts and the record-shape digests in the same commit (and its crossing step).

Workspace: `jj -R /home/bjorn/Documents/grizzle workspace add --colocate --name <LANE> -r main@origin
/home/bjorn/.cache/grizzle/<LANE>`, then in it `git submodule update --init --recursive` (check `git -C vendor/toolchain
rev-parse --show-toplevel` is your own workspace) and `pnpm install --frozen-lockfile --offline`. Scratch only under
`/home/bjorn/.cache/grizzle/<LANE>-tmp`. Every non-trivial command is a unit: `systemd-run --user --collect --wait
--slice=grizzle.slice -p MemoryMax=64G -E PATH="$PATH" -E TMPDIR=<tmp> -E TURBO_CONCURRENCY=6.25%
--working-directory=<ws> -u grizzle-<lane>-<what> <cmd>`. Never CPUQuota, nice or taskset.

**One heavy unit at a time** (the machine is overloaded; at most four fix lanes run at once): never two of your test,
check, kills or consumer-dump units running together. Never write a lock, queue or slot script.

Land each fix at once: `jj describe` (one plain sentence of what is now true; body: cause, trigger, witness, kill,
what was deleted, consumer output, the finding id `neon-cutover <slice>#<n>`; last line `Co-Authored-By: Claude Opus
5.5 <noreply@anthropic.com>`), `jj new`, `jj git fetch`, rebase onto main@origin if moved, `pnpm check` whole plus
your touched tests after the final rebase (SWEEP-BRIEF "Landing past a moving main"), the conflict check, `jj bookmark
set main -r @-`, then `~/.cache/grizzle/bin/land-push.sh <sha>`. Never `jj git push`. Never edit
~/Documents/grizzle's working copy, another lane's workspace, a consumer checkout, or research/agent-raw/. Never `jj
abandon` a revset that can match another lane's commits.

When done: `jj workspace forget
<LANE>`, delete your workspace and scratch with `rm -r <exact path>`, stop every unit you started, and end with a
short report: each landing's sha, finding ids and what is now true; findings found wrong and why. No AskUserQuestion. No cross-pollination.
