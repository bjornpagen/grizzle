import { defineRunner } from "@bjornpagen/testing/runner"
import { grizzleCluster } from "#test/support/runner.ts"

/**
 * PLACEHOLDER, which PIN 3's final gate's whole run replaces: the CPU a whole run of grizzle's properties may spend
 * beyond its workers' starts and readyings and its run needs' opens (the runner's report.run, the toolchain's RunBudget
 * `run`): its parent's, and its cases' with their children's and the PostgreSQL backends their sessions were served. A
 * run past it fails, naming what it spent: a regression to find, never a number to raise. It is the whole metered
 * budget it was, every readying and open inside it, so the run part it bounds is at most that.
 *
 * @limitKind provisional
 * @owner grizzle's runner config (test.config.ts)
 * @unit milliseconds of metered CPU
 * @scope one whole run of the repository's properties (`toolchain-test run`), at its gate's width
 * @guards without a bound, a suite that grows, or a toolchain change that makes every clone dearer, passes every gate
 *   while it spends hours more (the toolchain's run budget, METIS-DBOPT's da451061)
 * @measure twice report.metered of PIN 3's final gate, a whole run with a fresh verdict cache, its run report the
 *   evidence, with the run's interval, machine, load and width
 * @origin twice the largest whole run on record, 33,234,066 ms of its processes' CPU with no backend counted
 *   (STAMPRC-chk8, 1,994 properties, ~/.cache/toolchain-test/runs/2219874524-4083661.json), 66,468,133 ms, scaled by the
 *   rotating cases the derived rule runs over those hand-stated before it: 706,768 against 457,819 (1.544, toolchain
 *   fa46e17d's rotating stream run to its bound at RISK_TARGET 0.02, each property's derived length estimated from
 *   census 9's streams, ~/.cache/grizzle/TESTRES-audit/runs-before-after.tsv), applied to the whole run as its bound
 *   from above, since floors, steered phases and exhaustions are unchanged; PIN 3's final gate replaces it
 * @recorded 2026-12-01
 */
const runBudgetMillis = 102_611_621

/**
 * The CPU one worker may spend importing one property's module as it readies the property (the runner's rows'
 * `imports`, the toolchain's RunBudget `import`): an import past it fails the run, naming its property, a module whose
 * import closure grew to find.
 *
 * @limitKind measured
 * @owner grizzle's runner config (test.config.ts)
 * @unit milliseconds of a process's own CPU, user and system
 * @scope one import of one test module, the cold import of a worker whose first module it is bounding every later one
 * @measure each of the repository's 1,213 test modules (test/**, packages/cli-generator/test/**) imported cold in a
 *   process of its own (node --disable-proto=delete --disable-sigusr1, process.cpuUsage around `await import`), 16
 *   at once: median 3,002 ms, 99th percentile 5,709, largest 14,764 (test/unit/sql/audit.test.ts), the next
 *   9,784 (test/unit/laws/union-import.test.ts); none failed to import
 * @observed 2026-11-27 22:57 to 23:05 UTC
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores and 247 GiB, shared (load average 350), grizzle at
 *   main a09f5f8376 with lane LAWS2's laws stack, toolchain 13a371cdaeeb
 * @decision twice the largest, as the toolchain's migration states (its README "a run's budget holds two parts")
 * @revalidate a test module whose import closure grows (a fixture built at import), a toolchain change to readying, a
 *   whole run's report, whose rows' imports replace this measurement
 */
const importBudgetMillis = 29_528

/**
 * The modules that run on workers at about a sixth of Node's default stack (the runner's SMALL_STACK), on that stack
 * alone. They are the engine's generative suites of the SQL printer and audit, the lowerings, the migration drafter, the
 * write compiler and the text refinements, and the canonical serializer's and the shapes', which read values nested to
 * any depth, so a per-element use of the stack fails at the widths generators reach. The rewrite universe runs on the
 * default stack: its plans are a few operators over facts of two rows, which reach no width the stack bounds, and the
 * generated rewrite modules run the same pipeline under the small stack; the runner's globs take only * and **, so the
 * rewrite modules are named one by one.
 */
const smallStackModules: ReadonlyArray<string> = [
	"test/unit/sql/**/*.test.ts",
	"test/unit/lower/*.test.ts",
	"test/unit/lower/catalog/**/*.test.ts",
	"test/unit/lower/conservative/**/*.test.ts",
	"test/unit/lower/dedup/**/*.test.ts",
	"test/unit/lower/shapes/**/*.test.ts",
	"test/unit/lower/rewrite/closed.test.ts",
	"test/unit/lower/rewrite/eliminate.test.ts",
	"test/unit/lower/rewrite/existence.test.ts",
	"test/unit/lower/rewrite/frame.test.ts",
	"test/unit/lower/rewrite/fuse.test.ts",
	"test/unit/lower/rewrite/generated.test.ts",
	"test/unit/lower/rewrite/late-fetch.test.ts",
	"test/unit/lower/rewrite/prune.test.ts",
	"test/unit/lower/rewrite/pushdown.test.ts",
	"test/unit/lower/rewrite/simplify.test.ts",
	"test/unit/deploy/**/*.test.ts",
	"test/unit/write/**/*.test.ts",
	"test/unit/text/**/*.test.ts",
	"test/unit/core/lines.test.ts",
	"test/unit/core/canonical.test.ts",
	"test/unit/ir/shape.test.ts"
]

/**
 * grizzle's tests, every test module under test/, which toolchain-test runs (`toolchain-test run [paths | ids]`): `pnpm
 * test` the tiers that need no network, test/unit and test/types, and `pnpm test:network` the tiers that talk to the
 * local cluster, test/pg and test/schedules; every property's cases on one queue over one worker a core, the
 * small-stack modules a second time on small-stack workers. The layer is grizzle's cluster (test/support/runner.ts): the
 * local family as the PgCluster every database need clones from, each worker on one member under one connection budget,
 * built the first time a need reaches it, so a run of unit modules alone never reads the family. `pnpm mutate`
 * (`toolchain-test mutate`) alone loads its mutation (test/support/mutation/mutation.ts): grizzle's two operator
 * families beside the library's operators, set-semantics, a bag and set slip in any file, and sql-world, a compiler bug
 * in the SQL that installs and enters a world (families.ts), and the mutants judged equivalent. The CLI generator's
 * test modules, every one under packages/cli-generator/test/, run here too, and `pnpm test:cli-generator` runs them
 * alone, its grizzle tier on the same cluster.
 */
export default defineRunner({
	budget: { kind: "cpu", run: runBudgetMillis, import: importBudgetMillis },
	include: ["test/**/*.test.ts", "packages/cli-generator/test/**/*.test.ts"],
	smallStack: smallStackModules,
	conditions: [],
	environment: [],
	layer: grizzleCluster,
	mutation: () => import("#test/support/mutation/mutation.ts")
})
