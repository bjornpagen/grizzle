/**
 * The CPU budgets of grizzle's needs and templates (@bjornpagen/testing's Need and Template `budget`): what a need's
 * open, a template's build or the wait on another worker's build included, may spend in CPU on a worker before the
 * runner fails its property, unopened. A property's needs open at once and are judged as one group, under their budgets
 * summed, by the runner's meter (live.ts processWorkNow): the worker's CPU, its descendants' and that of every
 * PostgreSQL backend serving a socket the worker's tree holds; the runner's stall window (needStallMillis) judges their
 * waits apart from it.
 *
 * The record of both: ~/.cache/grizzle-release/handoff/NEEDBUDGET/budgets-20261126/ (README.txt). A probe of the
 * runner's pool (probe.diff, applied uncommitted to toolchain 54e53afbe) read the meter over each readying's need
 * opens, from the worker's "opening" to its "readied", its backends refreshed every 100 ms, and logged it beside the
 * run report's readyingCpu and childrenCpu, which hold no backend's CPU. replay.sh readied each property of labels.txt
 * once a run, in two runs (run1.jsonl, run2.jsonl), and each of labels-children.txt in one (run1c.jsonl), every run on
 * members made again for it, so every template open was a build; `node summary.mjs > summary.json` reads them;
 * backends-check.out shows the meter counts a busy backend's CPU (5,325 ms read for the backend's 5,320). It replaces
 * ../budgets-20261121/, which read client CPU alone, summed over a run's workers, from every run report of 2026-11-17
 * to 2026-11-21.
 */

/**
 * The CPU a fixture need may spend opening: a unit or types property's (drafts, compiled programs, a served login in a
 * child), and a pg property's need that builds no template (a cluster's services, a private cluster's member, names
 * derived from a template's digest, a fixture's data). A need whose open costs more than a fixture's holds a budget of
 * its own beside it, where cutting its open is its module's work: test/unit/deploy/rosters' transitions
 * (`transitionsBudget`) and attnums' prefixes (`draftsBudget`). Pooled here, either set this tier at several times an
 * ordinary fixture's open, so a fixture's open regressed unseen and every fixture need beside a template lent its group
 * that much.
 *
 * @limitKind measured
 * @owner grizzle's tests (every Need of test/unit, test/types and test/support but those three, and test/pg's fixture
 *   needs)
 * @unit milliseconds of CPU as the runner's meter reads it (live.ts processWorkNow): the worker's, its descendants' and
 *   its backends'
 * @scope each open of a fixture need on one worker, alone or in its property's group
 * @evidence three whole-run reports of the unit, types and pg tiers (~/.cache/toolchain-test/runs/1292640409-698583.json,
 *   main's suite, 2,585 properties; 1603519895-1219167.json, G-SERVE-FUZZ, 1,680; 2056032358-2130748.json, S-LOWER,
 *   1,658) and one run of the heaviest of them (481045844-2158175.json, R2-JUDGE-B, 20 properties: tamper, attnums,
 *   family-fold, generates, substrate/forms, deps and the type tier's budget suites, whose needs hold its declarations):
 *   each row's readyingCpu less its imports, every open of its property's needs and its readying beside them, so an
 *   upper bound of its needs' opens, over the 93 properties whose `needs` name a need of this tier; and the childrenCpu
 *   of test/unit/deps' runtime property, whose need starts a child, the whole property's
 * @observed 2026-12-07 to 2026-12-08 (the three run reports), 2026-12-09 (the run, load about 200)
 * @environment metis-box, Ubuntu 26.04 (Linux 7.0.0) on an AWS Graviton (arm64) instance with 64 logical CPUs and
 *   about 490 GiB, Node 26, PostgreSQL 19.0, shared by many lanes at once
 * @workload every property of the three runs whose needs name a need of this tier, readied once a run
 * @result the largest readying: 7.10 s (the run, test/unit/cli/tamper's decided directories, 1.63 s in the
 *   reports), the next 3.63 s (the run, test/pg/substrate/forms' case worker, 1.31 s in the reports) and 1.90 s
 *   (test/types/examples/generates' README drafts); family-fold's compiled fills at most 1.84 s; the type tier's
 *   budget suites at most 0.26 s; deps' runtime need at most 0.26 s and its child, the whole property's, at most
 *   2.22 s
 * @decision 14.20 s: twice the largest open of the tier a run bound (tamper's, 7.10 s). An open past it has regressed
 * @revalidate a fixture whose open does more (a larger draft, more children), another machine, a Node upgrade, a change
 *   of the runner's meter or of how a child is traced, a property reported unopened over its budget
 */
export const fixtureNeedBudget = 14_200

/**
 * The CPU a template's open may spend: its build, its first clone, or the wait on another worker's build
 * (Template.database, installTemplate and worldTemplate state it, every TemplateNeed over them takes it).
 *
 * @limitKind measured
 * @owner grizzle's tests (every template of test/support and test/pg)
 * @unit milliseconds of CPU as the runner's meter reads it (live.ts processWorkNow): the worker's, its descendants' and
 *   its backends'
 * @scope each open of a template need on one worker, alone or in its property's group
 * @evidence the record named above: run1.jsonl and run2.jsonl (summary.json's tier `pg`)
 * @observed 2026-11-26 21:26Z to 21:53Z (run1) and 21:54Z to 22:17Z (run2)
 * @environment cassowary, Ubuntu 26.04 (Linux 7.0.0) on an AWS Graviton3 (arm64) instance with 64 logical CPUs and
 *   247 GiB, Node 26.13.1, PostgreSQL 19.0; grizzle 875c04cf2291, toolchain 54e53afbe; load 540 to 650, memory pressure
 *   (some avg10) under 10 at each run's start; four replays at once
 * @workload one readying each, a run, in two runs, of 51 properties of the heaviest current pg readyings (labels.txt):
 *   the law modules whose templates commit their stored state through the captures and judge it at COMMIT
 *   (test/pg/laws' rule-seeding, rule-whole, rule-tokens, rule-confined, rule-copies, rule-net-write, rule-binding,
 *   rule-disjoint, rule-guard, rule-unit-bound, rule-concat-probe and check-cost), test/pg/education's staff and
 *   services, lower-shapes/ready-keys, laws/curriculum, compute/digest, derived/stored and physical/plan-shape; each
 *   run made its members again, so each open built its templates
 * @result the largest readying's opens: 10.06 s (run1, education/staff's teacher suite, its one template's build) and
 *   9.97 s (run2, rule-seeding's deep shape). The backends and descendants added 20 to 560 ms a readying, median 100 ms
 *   (run2; ready-keys' stored views the most). Not measured: a template a choice opens at its first take, and one
 *   template's open apart from its property's others
 * @decision 20.12 s: twice the largest open the meter read (education/staff's teacher suite, 10.06 s). An open past it
 *   has regressed
 * @revalidate a template with many more migrations or rows, another machine, a PostgreSQL or Node upgrade, a change of
 *   the runner's meter, a property reported unopened over its budget
 */
export const templateNeedBudget = 20_120
