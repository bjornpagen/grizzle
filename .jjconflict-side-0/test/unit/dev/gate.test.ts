/**
 * scripts/gate.sh, every property of the repository judged on its working tree as a unit of grizzle.slice: it passes
 * exactly when every property is green there, and fails when a property is red through a module its closure holds or a
 * file it reads at run time, or when it is run in the store checkout lane workspaces are linked to, which holds no
 * lane's tree; and a gate ended from outside, as a lane's interrupted gate is, stops its unit, leaving no
 * run of it behind.
 *
 * Box: every working tree of a one-property repository: the property green; red through lib/deep.ts, a module of its
 * closure; red through lib/data.txt, a file it reads; or running for good, the gate ended by SIGTERM once it runs; or
 * green, gated from a lane workspace linked to the repository, or from the store checkout it is linked to. The
 * real script runs in a throwaway repository whose library and effect are linked from the checkout, so its run is the
 * checkout's runner's.
 *
 * Oracle: the specification, CONTRIBUTING "How changes land" (scripts/gate.sh).
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Effect, FileSystem, Path } from "effect"
import { exitedCleanly, runChild } from "#test/support/unit/dev/consumer.ts"
import { gateTrees, runOf, setupOf, verdictOf } from "#test/unit/dev/gate.fixtures.ts"

/** A git run's environment: the case's home and a fixed identity, no configuration of the machine's. */
const gitEnv = (home: string) => ({
	HOME: home,
	GIT_CONFIG_GLOBAL: "/dev/null",
	GIT_CONFIG_NOSYSTEM: "1",
	GIT_AUTHOR_NAME: "Lane",
	GIT_AUTHOR_EMAIL: "lane@example.com",
	GIT_COMMITTER_NAME: "Lane",
	GIT_COMMITTER_EMAIL: "lane@example.com"
})

/** The gate passes exactly when every property is green on the working tree, and an interrupted gate leaves no run. */
export const theGatePassesExactlyWhenEveryPropertyIsGreenOnTheWorkingTreeAndAnInterruptedGateLeavesNoRun =
	property.exhaust(gateTrees, {
		box: "a one-property repository's working tree: green, red through a module it imports, red through a file it reads, running for good with the gate ended from outside, or green gated from a linked lane workspace or from the store checkout it is linked to",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (tree) =>
			Effect.scoped(
				Effect.gen(function* () {
					const checkout = yield* resources.checkout
					const fs = yield* FileSystem.FileSystem
					const path = yield* Path.Path
					const home = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-gate-" })
					const env = gitEnv(home)
					const setup = yield* runChild("bash", ["-c", setupOf(tree, checkout)], home, env)
					assert.equal(setup.exitCode, exitedCleanly, `the setup:\n${setup.stdout}${setup.stderr}`)
					const gate = yield* runChild(
						"bash",
						["-c", runOf(tree, path.join(checkout, "scripts", "gate.sh"))],
						path.join(home, "work"),
						env
					)
					const expected = verdictOf(tree)
					assert.equal(
						gate.exitCode === exitedCleanly,
						expected !== "fails",
						`the gate over a tree ${tree} ${expected}:\n${gate.stdout}${gate.stderr}`
					)
				})
			),
		oracle: { kind: "specification", name: `CONTRIBUTING "How changes land" (scripts/gate.sh)` },
		kept: [],
		kills: [
			{
				file: "scripts/gate.sh",
				original: '"$top/node_modules/.bin/toolchain-test" run "$@" < /dev/null',
				replacement: "true < /dev/null",
				why: "The gate runs no property, so a tree whose property is red through a module it imports or a file it reads passes."
			},
			{
				file: "scripts/gate.sh",
				original: `trap 'systemctl --user stop "$unit" 2> /dev/null || true' EXIT`,
				replacement: "trap '' EXIT",
				why: "An interrupted gate leaves its unit running, a whole run nobody waits for."
			},
			{
				file: "scripts/tree.sh",
				original:
					'\tif [ "$own" = "$common" ] && [ -n "$(ls -A "$common/worktrees" 2> /dev/null)" ]; then\n',
				replacement: "\tif false; then\n",
				why: "The gate judges the store checkout its lane workspaces are linked to, a tree no landing moves, and its pass reads as the lane's: a lane's gate started from ~/Documents/grizzle replayed that checkout's pass of 2026-12-07 as its own workspace's (CONTAIN-DISTINCT, 2026-12-11)."
			},
			{
				file: "scripts/tree.sh",
				original:
					'\tif [ "$own" = "$common" ] && [ -n "$(ls -A "$common/worktrees" 2> /dev/null)" ]; then\n',
				replacement: '\tif [ -n "$(ls -A "$common/worktrees" 2> /dev/null)" ]; then\n',
				why: "The gate refuses every workspace of a repository with lane workspaces, each lane's own among them, so no lane can gate its tree."
			}
		]
	})
