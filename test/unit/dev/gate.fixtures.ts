/** What the property of gate.test.ts reads: its box, the oracle's verdict and the repository a case runs the gate in. */

import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec, String as Str } from "effect"

/**
 * What the working tree does to the repository's one property, test/held.test.ts, which imports lib/value.ts (which
 * re-exports lib/deep.ts) and reads lib/data.txt at run time: keeps it green; turns it red through a module of its
 * closure (lib/deep.ts) or through the file it reads (lib/data.txt); or holds it running for good (lib/data.txt reads
 * hang), while the gate is ended from outside, as a lane's interrupted gate is. Or keeps it green in a lane workspace
 * linked to the repository (`lane`, a git worktree, as a colocated jj workspace is), the gate run there, or in the store
 * checkout such a workspace is linked to (`store`), the gate run in the store.
 */
const trees = ["green", "module", "data", "interrupted", "lane", "store"] as const

/** One case: what the working tree does to the property. */
type Tree = (typeof trees)[number]

/** The box: every working tree. */
export const gateTrees: FiniteSpace<Tree> = finite((source) => source.draw(element(trees)))

/**
 * The specification's verdict (CONTRIBUTING "How changes land", scripts/gate.sh): the gate passes exactly when every
 * property is green on the working tree of a lane's own workspace, and refuses the store checkout its workspaces are
 * linked to, which holds no lane's tree (scripts/tree.sh); and a gate ended from outside leaves no run of it behind.
 */
export const verdictOf = (tree: Tree): "passes" | "fails" | "leaves nothing" =>
	tree === "green" || tree === "lane"
		? "passes"
		: tree === "interrupted"
			? "leaves nothing"
			: "fails"

/**
 * The CPU a run of the case repository's one property may spend beyond its workers' starts and readyings (the
 * toolchain's RunBudget run): the gate's `toolchain-test run` of it.
 * @limitKind measured
 * @owner grizzle's gate fixtures (test/unit/dev/gate.fixtures.ts)
 * @unit milliseconds of CPU, the run's parent's outside its run needs' opens and its cases', their children's among it
 *   (the toolchain's runner/usage.ts UsageReport run)
 * @scope each `toolchain-test run` scripts/gate.sh makes of a case's repository
 * @evidence ~/.cache/grizzle/LAND-AFFECTED-tmp/land-gate-budget.jsonl in lane LAND-AFFECTED's tree: one line per gate
 *   run of this repository (its property as held.test.ts states it, the library linked from the checkout), each run
 *   report's run, metered and modules (~/.cache/toolchain-test/runs/<file>)
 * @observed 2026-12-11 07:05 to 07:08 UTC
 * @environment metis-box, Ubuntu 26.04.1 (Linux 7.0.0-1021-aws) on AWS Graviton (Neoverse-V3), 64 arm64 CPUs, 494 GiB,
 *   load 390 to 450 from other sessions; Node 26.13.1; grizzle at main b148f155 with vendor/toolchain at 55341a0
 * @workload the gate's run of the repository, a unit of grizzle.slice, 7 runs, one red, none cached (the runner lies
 *   outside the repository, so it keys nothing)
 * @result most 650 ms (the red run), median 393 ms
 * @decision twice the most, 1,301 ms, rounded up to the millisecond
 * @revalidate a change to the repository's property, or to the runner's own work in a run
 */
const GATE_RUN_BUDGET = 1_301

/**
 * The most modules one import of the case repository's test module may load on a worker (the toolchain's RunBudget
 * modules).
 * @limitKind measured
 * @owner grizzle's gate fixtures (test/unit/dev/gate.fixtures.ts)
 * @unit modules, a test module's import on a worker: itself and every module it reaches but Node's builtins
 * @scope each import of held.test.ts on a worker of the gate's run of a case's repository
 * @evidence ~/.cache/grizzle/LAND-AFFECTED-tmp/land-gate-budget.jsonl, each run report's modules
 * @observed 2026-12-11 07:05 to 07:08 UTC
 * @environment metis-box, Node 26.13.1; grizzle at main b148f155 with vendor/toolchain at 55341a0 (a count, the same
 *   at any load)
 * @workload held.test.ts imported once a run, 7 runs
 * @result 307 every run: effect's, the library's gen and property entries' and lib/value.ts and lib/deep.ts among them
 * @decision twice it, 614
 * @revalidate a change to held.test.ts's imports, or to what the library's entries it imports import
 */
const GATE_IMPORT_BUDGET = 614

/**
 * The repository's one property: it holds while lib/value.ts's value is 1 and lib/data.txt reads 1; while it reads
 * hang, it says it runs (writing the FIFO started, which a reader holds open) and then runs for good.
 */
const HELD = `import { readFileSync, writeFileSync } from "node:fs"
import { Effect } from "effect"
import { int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { value } from "../lib/value.ts"

export const held = property.explore(int(0, 9), {
	needs: {},
	situations: [],
	check: () => (a) => {
		const data = readFileSync(new URL("../lib/data.txt", import.meta.url), "utf8")
		if (data === "hang\\n") {
			writeFileSync(new URL("../started", import.meta.url), "running\\n")
			return Effect.never
		}
		return value === 1 && data === "1\\n" && a >= 0 ? Effect.void : Effect.die("what the property loads or reads moved")
	},
	oracle: { kind: "specification", name: "the module it imports and the file it reads hold 1" },
	kept: [],
	kills: []
})
`

/**
 * The repository's files: its runner config (its properties every test module under test/, run on no cluster and
 * mutated by nothing, under the budgets measured of its runs), its property and what it loads and reads, and its
 * manifest, the library and effect linked as a workspace links them, each under vendor/ a link to the checkout's.
 */
const FILES: Readonly<Record<string, string>> = {
	".gitignore": "node_modules\n",
	"package.json":
		'{ "name": "gated", "version": "0.0.0", "private": true, "type": "module", "dependencies": { "@bjornpagen/testing": "link:vendor/testing", "effect": "link:vendor/effect" } }\n',
	"test.config.ts": `import { defineRunner, noMutation } from "@bjornpagen/testing/runner"\nimport { Layer } from "effect"\n\nexport default defineRunner({ budget: { run: ${String(GATE_RUN_BUDGET)}, modules: ${String(GATE_IMPORT_BUDGET)} }, include: ["test/**/*.test.ts"], smallStack: [], conditions: [], environment: [], layer: Layer.empty, mutation: noMutation })\n`,
	"test/held.test.ts": HELD,
	"lib/value.ts": 'export { value } from "./deep.ts"\n',
	"lib/deep.ts": "export const value = 1\n",
	"lib/data.txt": "1\n"
}

/** What each working tree writes over the repository's first commit. */
const EDITS: Readonly<Record<Tree, Readonly<Record<string, string>>>> = {
	green: {},
	module: { "lib/deep.ts": "export const value = 2\n" },
	data: { "lib/data.txt": "2\n" },
	interrupted: { "lib/data.txt": "hang\n" },
	lane: {},
	store: {}
}

/** The trees gated beside a lane workspace linked to the repository, and where the gate runs: the lane's or the store's. */
const LINKED: Readonly<Record<Tree, "none" | "lane" | "store">> = {
	green: "none",
	module: "none",
	data: "none",
	interrupted: "none",
	lane: "lane",
	store: "store"
}

/** `text` quoted for bash, so the setup writes it byte for byte. */
const quoted = (text: string): string => `'${Str.replaceAll("'", `'\\''`)(text)}'`

/** The bash that writes each of `files`, a path and its text, under the current directory. */
const written = (files: Readonly<Record<string, string>>): ReadonlyArray<string> =>
	Arr.map(
		Rec.toEntries(files),
		([file, text]) => `mkdir -p "$(dirname ${file})" && printf %s ${quoted(text)} > ${file}`
	)

/**
 * The bash that builds `tree`'s repository in the current directory, the home of the run: work, a git repository whose
 * first commit holds FILES and its lockfile, installed, its library and effect the checkout's at `checkout`, so the
 * gate runs the checkout's runner, and its working tree edited as `tree` says; and, for a tree gated beside a lane
 * workspace, lane, a worktree linked to work at its first commit, installed, from which runOf gates the `lane` tree.
 */
export const setupOf = (tree: Tree, checkout: string): string =>
	Arr.join(
		[
			"set -euo pipefail",
			"git init -q -b main work",
			"cd work",
			...written(FILES),
			"mkdir vendor",
			`ln -s ${quoted(`${checkout}/vendor/toolchain/packages/testing`)} vendor/testing`,
			`ln -s "$(readlink -f ${quoted(`${checkout}/node_modules/effect`)})" vendor/effect`,
			"pnpm install --offline --silent",
			"git add -A && git commit -q -m First.",
			...written(EDITS[tree]),
			...(LINKED[tree] === "none"
				? []
				: [
						"git worktree add -q --detach ../lane",
						"(cd ../lane && pnpm install --offline --silent)"
					])
		],
		"\n"
	)

/**
 * The bash that runs the gate at `gate` in the current directory (work), or in the lane workspace linked to it for the
 * `lane` tree: to its end, its status its own; or, interrupted, from
 * the moment its property runs (it writes the FIFO started, so its unit, grizzle-gate-<the gate's pid>, runs), ended by
 * SIGTERM, then 0 when the unit is gone and 3 when it still runs.
 */
export const runOf = (tree: Tree, gate: string): string =>
	tree === "interrupted"
		? Arr.join(
				[
					"mkfifo started",
					`bash ${quoted(gate)} & g=$!`,
					"read -r _ < started",
					'kill -TERM "$g"',
					'wait "$g" || true',
					'if systemctl --user is-active --quiet "grizzle-gate-$g"; then exit 3; fi'
				],
				"\n"
			)
		: LINKED[tree] === "lane"
			? `cd ../lane && exec bash ${quoted(gate)}`
			: `exec bash ${quoted(gate)}`
