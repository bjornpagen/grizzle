/**
 * grizzle at another commit, beside this one: the tree an installation of an older format was drafted with, which the
 * crossing property (test/pg/migrate/crossing.test.ts) installs at before it repins to this tree.
 *
 * A commit's tree is built once, under the cache's `grizzle/pins/<commit>`, and kept for every case after: its files
 * (git archive of the commit), its toolchain submodule's at the commit's gitlink, and its dependencies installed from
 * the store (`pnpm install --frozen-lockfile --offline`), built whole beside its place and renamed into it, so a tree
 * there is whole (buildScript). A command line of either tree runs in a workspace inside it, so its configuration resolves
 * `@bjornpagen/grizzle` to that tree's package: the configuration of a spec as this tree's harness builds it
 * (test/pg/cli/config.child.ts), whose connection reads the cluster as this tree's toolchain settled it, which an older
 * tree's toolchain cannot read, and whose Effect and driver are the same releases in both trees; its installations are
 * those of a schema module written as text, `schema.ts`, in the spelling of that tree's grizzle.
 */
import os from "node:os"
import {
	Array as Arr,
	Effect,
	FileSystem,
	type PlatformError,
	type Scope,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, type ChildProcessSpawner } from "effect/process"
import { jsonText } from "#compiler/core/trusted.ts"
import { repoRoot } from "#test/support/files.ts"
import {
	type BinRun,
	binOf,
	type ConfigSpec,
	configName,
	harnessCaVariable
} from "#test/support/pg/cli/support.ts"
import { scopedTempDir } from "#test/support/temp.ts"

/**
 * A grizzle commit's tree: its root directory, ending in `/`, and how its configuration states the harness's
 * (test/pg/cli/config.child.ts), `base`, beside the installations writeTreeConfig states: by the members of the
 * commit's own configuration's shape, each a line of text over `base` (`Effect` and `own` in scope: `own` wraps a
 * harness's secret again as the commit's), as its grizzle refuses any member it does not read.
 */
interface Tree {
	readonly root: string
	readonly members: ReadonlyArray<string>
}

/** Where a commit's tree is built: the cache's, which outlives a run, as the store the install reads does. */
const pinsDir = `${os.homedir()}/.cache/grizzle/pins`

/**
 * Builds the tree of `pin` at `dir`, once: a tree is built whole in a directory of its own beside `dir` (its files, its
 * toolchain submodule's at its gitlink, and its dependencies), then renamed to `dir`, so `dir` holds a whole tree or
 * none. Builds that race each make their own and the first rename wins; a later one finds `dir` a non-empty directory,
 * which rename(2) refuses, and removes its own. A build that fails at any step, a pipe's either side included, removes
 * its own directory and exits non-zero with every step's output on stderr. Nothing in the tree is read by its path
 * after the rename: its bin runs as Node over the tree's source (treeBin), never through pnpm or a shim.
 */
const buildScript = `set -euo pipefail
repo=$1 pin=$2 dir=$3
[ -d "$dir" ] && exit 0
mkdir -p "$(dirname "$dir")"
own=$(mktemp -d "$dir.build-XXXXXX")
trap 'rm -r "$own"' EXIT
git -C "$repo" archive "$pin" | tar -x -C "$own"
link=$(git -C "$repo" rev-parse --verify "$pin:vendor/toolchain")
mkdir -p "$own/vendor/toolchain"
git -C "$repo/vendor/toolchain" archive "$link" | tar -x -C "$own/vendor/toolchain"
(cd "$own" && pnpm install --frozen-lockfile --offline 1>&2)
if mv -T "$own" "$dir"; then trap - EXIT; else [ -d "$dir" ]; fi
`

/** The tree of the grizzle commit `pin`, its configuration stated by `members` (Tree), built once (buildScript); a
 * build that fails fails the effect with its output. */
export const treeAt = (
	pin: string,
	members: ReadonlyArray<string>
): Effect.Effect<Tree, PlatformError.PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
	Effect.scoped(
		Effect.gen(function* () {
			const dir = `${pinsDir}/${pin}`
			const handle = yield* ChildProcess.make(
				"bash",
				["-c", buildScript, "bash", repoRoot, pin, dir],
				{
					extendEnv: true,
					stdin: "ignore"
				}
			)
			const [stderr, status] = yield* Effect.all(
				[handle.stderr.pipe(Stream.decodeText, Stream.mkString), handle.exitCode],
				{ concurrency: "unbounded" }
			)
			if (status !== 0) {
				return yield* Effect.die(new Error(`building grizzle ${pin} at ${dir}: ${stderr}`))
			}
			return { root: `${dir}/`, members }
		})
	)

/**
 * This tree's Redacted module: a secret the harness's configuration wraps (a password, a login's sign-in) is read
 * through it and wrapped again by the tree's own, whose registry alone reads its secrets back, the two trees' Effect
 * being one release at two paths.
 */
const harnessRedacted = import.meta.resolve("effect/Redacted")

/** A scratch workspace inside `tree`, removed when the scope closes (as test/support/pg/cli/support.ts workspace). */
export const treeWorkspace = (
	tree: Tree,
	label: string
): Effect.Effect<string, PlatformError.PlatformError, FileSystem.FileSystem | Scope.Scope> =>
	scopedTempDir(`${tree.root}test/pg/cli`, `.ws-${label}-`)

/**
 * The configuration of `dir`, a workspace of `tree`: the spec's, built by this tree's harness and stated by `tree`'s
 * members, and the installations the schema module `schemaText`, in the commit's spelling, exports as
 * `installations`, written beside it as `schema.ts`.
 */
export const writeTreeConfig = (
	tree: Tree,
	dir: string,
	spec: ConfigSpec,
	schemaText: string
): Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs.writeFileString(`${dir}/grizzle.spec.json`, jsonText(spec))
		yield* fs.writeFileString(`${dir}/schema.ts`, schemaText)
		yield* fs.writeFileString(
			`${dir}/${configName}`,
			Arr.join(
				[
					'import * as g from "@bjornpagen/grizzle"',
					'import { Effect, Redacted } from "effect"',
					`import * as Harness from ${jsonText(harnessRedacted)}`,
					`import { configModule } from ${jsonText(`${repoRoot}test/pg/cli/config.child.ts`)}`,
					'import { installations } from "./schema.ts"',
					"",
					"const base = await configModule(import.meta.dirname)",
					"const own = (secret) => Redacted.make(Harness.value(secret))",
					"",
					"export default g.defineConfig({",
					...tree.members,
					"\tinstallations: () => Promise.resolve(installations)",
					"})",
					""
				],
				"\n"
			)
		)
	})

/**
 * A command line of the bin of the grizzle tree at `root` (a commit's, or this repository's) over the configuration in
 * its workspace `dir`, named by its path, run from this repository's root: the toolchain reads the cluster's members by
 * the checkout a process runs in, which this repository's toolchain settled, and a configuration's directories are its
 * file's. The member's CA is named by `caFile` for the spec's reads.
 */
/**
 * The lock wait a tree's `grizzle migrate` is given (cli/args.ts, `--lock-wait`): none, as every test's run holds no
 * stray session over the installation's tables (test/support/migrate/lock-wait.ts), where the tree's command line takes
 * the flag, as its own cli/args.ts states it: this grizzle's and a pin's from SCHEMA-195 on; a tree of an earlier pin,
 * whose migrate takes no such flag, is given nothing.
 */
const lockWaitOf = (
	root: string,
	argv: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<string>, PlatformError.PlatformError, FileSystem.FileSystem> =>
	argv[0] !== "migrate"
		? Effect.succeed([])
		: FileSystem.FileSystem.pipe(
				Effect.flatMap((fs) => fs.readFileString(`${root}packages/grizzle/src/cli/args.ts`)),
				Effect.map((args) =>
					Str.includes("grizzle migrate <config> --lock-wait")(args) ? ["--lock-wait", "0"] : []
				)
			)

export const treeBin = (
	root: string,
	dir: string,
	argv: ReadonlyArray<string>,
	caFile: string
): Effect.Effect<
	BinRun,
	PlatformError.PlatformError,
	ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem
> =>
	Effect.flatMap(lockWaitOf(root, argv), (lockWait) =>
		binOf(root, repoRoot, [...argv, `${dir}/${configName}`, ...lockWait], [], {
			[harnessCaVariable]: caFile
		})
	)
