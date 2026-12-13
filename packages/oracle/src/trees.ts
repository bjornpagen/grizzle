import { Effect, FileSystem, String as Str } from "effect"
import { type Home, toolsOf, treeOf } from "#oracle/home.ts"
import { quoted, shell, step } from "#oracle/process.ts"
import { referenceCommit } from "#oracle/reference.ts"

/** The marker a laid-out and installed tree holds, so a tree cut short is laid out again, never used. */
const readyMarker = ".oracle-ready"

/**
 * The reference commit's own scripts, laid out once from the checkout's store: consumer-copy.sh, which lays out every
 * tree the oracle reads (a commit's archive with every submodule at its gitlink), and the restater
 * (consumer-dump/restate.sh), which restates a consumer's sources to a grizzle commit's public API. They are main's,
 * frozen with its compiler, so the reference's tooling never moves under the oracle. Its path is returned.
 */
export const tools = Effect.fn("tools")(function* (home: Home) {
	const fs = yield* FileSystem.FileSystem
	const dir = toolsOf(home, referenceCommit)
	const ready = `${dir}/${readyMarker}`
	if (yield* fs.exists(ready)) {
		return dir
	}
	yield* shell(
		"lay out the reference's tools",
		`rm -rf ${quoted(dir)} && mkdir -p ${quoted(dir)}
git -C ${quoted(home.checkout)} archive ${referenceCommit} scripts/consumer-copy.sh scripts/consumer-dump | tar -x -C ${quoted(dir)}
touch ${quoted(ready)}`,
		{ cwd: home.root, env: {} }
	)
	return dir
})

/**
 * The tree of grizzle at `commit`, with its toolchain, laid out by the reference's consumer-copy.sh and installed at
 * its own lockfile: made once a commit, kept under the oracle's cache. It is made beside its place, under this process's
 * id, and renamed into it whole once installed, so a tree cut short or made by two runs at once is never taken for
 * one. Its path is returned.
 */
export const grizzleTree = Effect.fn("grizzleTree")(function* (home: Home, commit: string) {
	const fs = yield* FileSystem.FileSystem
	const dir = treeOf(home, commit)
	if (yield* fs.exists(`${dir}/${readyMarker}`)) {
		return dir
	}
	const scripts = yield* tools(home)
	const making = `${dir}.making-${String(home.pid)}`
	yield* shell(
		`lay out grizzle ${commit}`,
		`rm -rf ${quoted(making)} && mkdir -p ${quoted(`${home.root}/trees`)}
${quoted(`${scripts}/scripts/consumer-copy.sh`)} "$(${storeLine(home)})" ${commit} ${quoted(making)}`,
		{ cwd: home.root, env: {} }
	)
	yield* step(
		"install grizzle's tree",
		"pnpm",
		["install", "--frozen-lockfile", "--prefer-offline"],
		{
			cwd: making,
			env: { CI: "1" }
		}
	)
	yield* fs.writeFileString(`${making}/${readyMarker}`, `${commit}\n`)
	yield* shell(
		`place grizzle ${commit}`,
		`mv -T ${quoted(making)} ${quoted(dir)} 2> /dev/null || { [ -e ${quoted(`${dir}/${readyMarker}`)} ] && rm -rf ${quoted(making)}; }`,
		{ cwd: home.root, env: {} }
	)
	return dir
})

/** The shell line that prints the git store of the checkout the oracle runs from, which holds both sides' commits. */
export const storeLine = (home: Home): string =>
	`git -C ${quoted(home.checkout)} rev-parse --path-format=absolute --git-common-dir`

/** The candidate's commit: the checkout's HEAD, its committed state alone, so a run is of a commit. */
export const candidateCommit = (home: Home) =>
	Effect.map(
		step("read the candidate's commit", "git", ["-C", home.checkout, "rev-parse", "HEAD"], {
			cwd: home.checkout,
			env: {}
		}),
		(ran) => Str.trim(ran.stdout)
	)
