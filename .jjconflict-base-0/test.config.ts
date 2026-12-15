import { defineRunner, noMutation } from "@bjornpagen/testing/runner"
import { grizzleCluster } from "#test/support/cluster.ts"

/**
 * PLACEHOLDER, which PIN 3's final gate's whole run replaces: the CPU a whole run of grizzle's properties may spend
 * beyond its workers' starts and readyings and its run needs' opens (the runner's report.run, the toolchain's RunBudget
 * `run`): its parent's, and its cases' with their children's and the PostgreSQL backends serving their sessions. A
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
 * The most modules one import of a property's module may load on a worker (the toolchain's RunBudget `modules`): an
 * import past it fails the run, naming its property, a module whose import closure grew to find. A count of the code,
 * the same at any load, where the CPU budget it replaces moved with the machine's.
 *
 * @limitKind measured
 * @owner grizzle's runner config (test.config.ts)
 * @unit modules, a test module's import on a worker: itself and every module it reaches but Node's builtins (the
 *   toolchain's runner/usage.ts PropertyUsage modules, runner/resolutions.ts modulesLoadedBy)
 * @scope each import of a test module on a worker of a `toolchain-test run` of grizzle
 * @evidence ~/.cache/grizzle/N-TC-TESTING-tmp/count-l4-s1.log and count-l4-s2.log in lane N-TC-TESTING's tree, what
 *   count-modules.ts beside them printed: every test module the include reaches (test/**, packages/cli-generator/test/**)
 *   imported in one of two Node processes under runner/resolutions.ts's hooks, and the modules each import loads counted
 *   (modulesLoadedBy), as the toolchain's own packages measured theirs
 * @observed 2026-12-09 13:10 UTC
 * @environment metis-box, Ubuntu 26.04.1 (Linux 7.0.0-1021-aws) on AWS Graviton (Neoverse-V3), 64 arm64 CPUs, 494 GiB;
 *   Node 26.13.1; grizzle at main 665782f4 with vendor/toolchain at 10c1f6c8
 * @workload every test module of grizzle, 1,537, each imported once, none failing
 * @result the most 1,477 (test/pg/reads/union-cells.test.ts), the next 1,433 (test/schedules/worlds/*), the least 308
 *   (test/unit/http/node-body.test.ts)
 * @decision twice the most, as the toolchain's migration states (its docs/migrations.md "the import budget counts
 *   modules, never CPU")
 * @revalidate a test module whose imports grow, or a toolchain change to what its own modules import
 */
const importBudgetModules = 2_954

/**
 * The modules that run on workers at about a sixth of Node's default stack (the runner's SMALL_STACK), on that stack
 * alone, each once: the text suites, whose generators reach widths where a per-element use of the stack fails. Each
 * suite area is a directory's every module, so a module added under one runs on the small stack by where it stands.
 */
const smallStackModules: ReadonlyArray<string> = ["test/unit/text/**/*.test.ts"]

/**
 * grizzle's tests, every test module under test/, which toolchain-test runs (`toolchain-test run [paths | ids]`), every property's cases on one queue over one worker a
 * core, each small-stack module's on small-stack workers instead. No property needs a cluster yet, so the layer is
 * empty and no mutation family is grizzle's own; the runtime's and the oracle's database tiers bring theirs.
 */
export default defineRunner({
	budget: { run: runBudgetMillis, modules: importBudgetModules },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	include: ["test/**/*.test.ts", "packages/edge/test/**/*.test.ts"],
	smallStack: smallStackModules,
	conditions: [],
	environment: [],
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	include: [
		"test/**/*.test.ts",
		"packages/den-model/test/**/*.test.ts",
		"packages/edge/test/**/*.test.ts"
	],
	smallStack: smallStackModules,
	conditions: [],
	/** The QTI adoption test reads the archived T1 checkout and C4 bundle. */
	environment: ["GRIZZLE_QTI_V1_ARCHIVE", "GRIZZLE_QTI_C4_BUNDLE"],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	layer: grizzleCluster,
	mutation: noMutation
})
