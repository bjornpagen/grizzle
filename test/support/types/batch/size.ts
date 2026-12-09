import { processors } from "@bjornpagen/testing/workers"

/**
 * How many cases one window of a type agreement holds (agreement.ts): the cases its search draws under one snapshot of
 * what is pending and runs at once, a constant of the agreement and never of the machine, so one seed draws the same
 * cases at any width. A worker's warm server (checker.ts) loads the sources' type graph once; a program then pays a
 * small fixed load and a little per case, so a window is checked in as many programs as typeBatches below, each on a worker of its own, and a search's streams
 * are each one window: the floor's cases one, the rotating stream's one, the steered phase's one or two.
 *
 * @limitKind measured
 * @owner the type tier's agreements (test/support/types/batch/agreement.ts)
 * @unit cases per window
 * @scope one window of a type agreement's search, checked in typeBatches programs, each written as one program and
 *   checked by one tsgo run with its default checkers; the runner's search runs a window of max(steering window,
 *   window) cases at a time (runner/search.ts exploreSearch), an exhaustion's box in programs of the ⌈typeWindow /
 *   typeBatches⌉ cases a window's are (agreement.ts boxAgreement)
 * @evidence ~/.cache/grizzle-release/TESTSYS/GZ-TYPES/measure/evidence.txt: GNU time over tsgo (node_modules/typescript/
 *   bin/tsc --pretty false -p) on the access agreement's program of 1, 38 and 150 drawn logins (measure/batches), and on
 *   every program of the old type batch (measure/progs) with one checker and with tsgo's default
 * @observed 2026-11-16, 02:12 to 02:31 UTC
 * @environment cassowary, Ubuntu 26.04 arm64, 64 cores, 247 GB, Node 26.13, TypeScript 7.1.0-beta (tsgo, patched by
 *   effect-tsgo), grizzle 4ca3036a with toolchain 487b28e; load average 47 to 355 from other sessions
 * @workload the access agreement's program (test/support/agreement/access.ts accessProgram) over 1, 38 and 150 logins
 *   sampled at one seed; the 29 programs of the old batch at their whole populations (120 to 400 cases)
 * @result access: 1 login 8.2 s of CPU and 0.90 GB RSS, 38 logins 17.8 s and 2.1 GB, 150 logins 56.1 s and 5.2 GB: a
 *   fixed load of about 7.5 s of CPU and 0.32 s a login. The smallest program of the old batch (api/surface, 16 lines)
 *   took 5.6 s of CPU and 0.68 GB with default checkers; the largest whole populations took 30 to 56 s of CPU and at
 *   most 4.2 GB. Default checkers took the same CPU as one checker and finished 1.5 to 3 times sooner
 * @decision 150, the runner's rotating stream (its default runs), so each stream of a search is one window: the
 *   floor's cases one, the rotating stream's one. A window of fewer cases runs the steered phase's windows one after
 *   another for nothing; above it no stream changes. A program of a whole window stays under 6 GB
 * @revalidate the runner's default runs or steering window changes; a TypeScript 7 or tsgo upgrade; a program whose
 *   per-case cost passes its fixed load (a case costing more than 7 s of CPU)
 */
export const typeWindow = 150

/**
 * The CPU one type-test program spends before its first case on a warm server (checker.ts): the snapshot that opens
 * its project, every source file the last batch's held reused, and its configuration's and program's diagnostics.
 *
 * @limitKind measured
 * @owner the type tier's agreements (test/support/types/batch/agreement.ts)
 * @unit seconds of CPU
 * @scope one program of a type agreement's batch, checked by a worker's warm server after its first
 * @evidence ~/.cache/grizzle-release/census/warmcheck/per-batch.tsv: the server's process tree's CPU (/proc stat) and
 *   the wall of each of 78 checks, beside its case count, logged around WarmChecker's request; measure.log the run
 * @observed 2026-12-01, 23:35 UTC
 * @environment cassowary, Ubuntu 26.04 arm64, 64 cores, Node 26.13.1, TypeScript 7.1.0-beta (tsgo, patched by
 *   effect-tsgo), grizzle 0ae35125 with this change; load average 38 to 69
 * @workload TEST_SEED=777, test/types/api/access.test.ts, test/types/harness and test/types/changeset/delete-where.test.ts
 *   on 4 workers
 * @result the harness's and delete-where's 45 programs of 1 to 25 small cases: 80 to 730 ms, median 130 ms; each
 *   server's first program 1.7 to 10.2 s (the sources' load, once a worker)
 * @decision 0.1 s, the small programs' floor, rounded: what a program pays before its cases' own work
 * @revalidate a TypeScript 7 or tsgo upgrade; a change to how the checker opens a batch's program
 */
const programCpu = 0.1

/**
 * The CPU one case adds to its program's check on a warm server.
 *
 * @limitKind measured
 * @owner the type tier's agreements (test/support/types/batch/agreement.ts)
 * @unit seconds of CPU
 * @scope one case of a type agreement's batch, in a program of the batch's cases
 * @evidence programCpu's record (per-batch.tsv)
 * @observed 2026-12-01, 23:35 UTC
 * @environment programCpu's
 * @workload programCpu's; the access agreement's 31 programs of 15 to 25 logins after each server's first
 * @result 111 to 681 ms a login, median 162 ms
 * @decision the median, 0.16 s; the evidence agreement's own cases cost less in tsgo and more in the engine (its compile
 *   of each query), which the program's worker spends beside it
 * @revalidate programCpu's
 */
const caseCpu = 0.16

/**
 * How many programs a window of typeWindow cases is checked in at once, each of at most ⌈typeWindow / typeBatches⌉
 * cases, each on a worker of its own: as many as the machine runs at once, and no more than leave each program's
 * checking of its own cases at least its fixed load, so a window's CPU at most doubles while its wall time is divided by
 * its programs. A program's cases are where they run, never what they are: each case's verdict is its own lines', so a
 * window found in many programs finds what one program finds. Each worker's server loads the sources once for its life
 * (programCpu's first programs), whichever windows it checks, so more programs a window cost no more loads than the
 * workers the run starts anyway.
 *
 * @limitKind derived
 * @owner the type tier's agreements (test/support/types/batch/agreement.ts)
 * @unit programs per window
 * @scope one window of a type agreement's search, its kept cases' window among them (runner/search.ts keptFinding)
 * @derivation ⌊typeWindow × caseCpu / programCpu⌋ = ⌊150 × 0.16 / 0.1⌋ = 240 programs of one case each would still
 *   check as much of their own as their fixed load costs, so the run's CPU allowance caps it (@bjornpagen/testing/workers
 *   processors) on any machine of fewer than 240 CPUs, and at least one program checks every window
 * @from {@link typeWindow}, {@link caseCpu}, {@link programCpu}
 */
export const typeBatches = Math.max(
	1,
	Math.min(processors, Math.floor((typeWindow * caseCpu) / programCpu))
)
