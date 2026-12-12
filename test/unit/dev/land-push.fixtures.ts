/** What the property of land-push.test.ts reads: its box, the oracle's verdict and the throwaway repository a case lands from. */

import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, Record as Rec, String as Str } from "effect"

/** What the commit under landing changes: a path under packages/*\/src, or only a document. */
const touches = ["src", "docs"] as const

/**
 * The Neon-review trailer the commit carries, by what its path names under the research root: none; an answered
 * review.md; an empty review.md whose call ended stop; a review.md whose call ended length; a combined.md whose last
 * continuation ended stop; an exhausted.md naming a test the commit holds; one naming a test it does not.
 */
const trailers = [
	"none",
	"review",
	"emptyReview",
	"cutReview",
	"combined",
	"exhausted",
	"untested"
] as const

/**
 * What the lane's working tree holds beside the commit: nothing (the commit itself); an edit of a file the commit holds,
 * uncommitted; or a file the commit lacks, untracked. Or nothing, in the store checkout a lane workspace is linked to (a
 * git worktree, as a colocated jj workspace is), which land-push refuses whatever it holds (scripts/tree.sh).
 */
const trees = ["commit", "edited", "untracked", "store"] as const

/**
 * Whether the commit's tree typechecks, by the repository's checker (the toolchain's check.sh): clean; holding a type error the commit adds; or holding one behind a warm cache, turbo's
 * pass of the same package's files kept from the first commit, where the toolchain's checker let it through, the commit
 * moving the checker to one that refuses it (staleChecker). A key that leaves out the checker its task runs replays the
 * first commit's pass (TURBO-STALE-PASS).
 */
const typings = ["clean", "typeError", "staleChecker"] as const

/**
 * What lands on both remotes' main while land-push checks the commit, before its push: nothing; another lane's commit
 * touching a file the commit does not, so the push loses the race and the commit lands rebased onto it; or one adding
 * the very file the commit adds, so the rebase conflicts.
 */
const races = ["none", "lost", "conflict"] as const

/**
 * What the tree's consumer leg (scripts/consumer-leg.sh, a stub here) answers for every grizzle commit it is run over:
 * every config passes, or one refuses.
 */
const legs = ["passes", "refuses"] as const

/**
 * What the lane's change does to a file another lane's commit changed after the change was begun, the change rebased
 * onto that commit in jj: nothing (the change begun on main, in git alone); undoes it, restoring the file from the change
 * as it was before the rebase, its message naming nothing; undoes it and names it in an `Undoes:` trailer; or rewrites
 * the landed line into a new one, which undoes nothing.
 */
const undos = ["none", "silent", "named", "rewritten"] as const

/**
 * Whether the commit's tree holds every repository law (test/unit/dev, judged by the tree's toolchain-test, a stub
 * here): it does, or the commit breaks one, adding test/unit/dev/broken.law, which the stub refuses.
 */
const laws = ["hold", "broken"] as const

/**
 * One landing: what the commit touches, the trailer it carries, what the working tree holds beside it, whether its
 * tree typechecks, what lands on main during its checks, what its consumer leg answers, what it undoes, and whether
 * it holds every repository law.
 */
export interface Landing {
	readonly touches: (typeof touches)[number]
	readonly trailer: (typeof trailers)[number]
	readonly tree: (typeof trees)[number]
	readonly typing: (typeof typings)[number]
	readonly race: (typeof races)[number]
	readonly leg: (typeof legs)[number]
	readonly undo: (typeof undos)[number]
	readonly law: (typeof laws)[number]
}

/** The review rule's box: every pairing of what the commit touches with the trailer it carries, the tree the commit's. */
export const reviewed: FiniteSpace<Landing> = finite((source) => ({
	touches: source.draw(element(touches)),
	trailer: source.draw(element(trailers)),
	tree: "commit",
	typing: "clean",
	race: "none",
	leg: "passes",
	undo: "none",
	law: "hold"
}))

/** The tree rule's box: every working tree, beside a commit touching only a document with no trailer. */
export const treed: FiniteSpace<Landing> = finite((source) => ({
	touches: "docs",
	trailer: "none",
	tree: source.draw(element(trees)),
	typing: "clean",
	race: "none",
	leg: "passes",
	undo: "none",
	law: "hold"
}))

/** The typecheck rule's box: every typing (a tree that typechecks, one holding a type error, and one holding a type error
 * behind a warm cache of the checker it replaced), beside a commit touching only a document with no
 * trailer, the tree the commit's. */
export const typed: FiniteSpace<Landing> = finite((source) => ({
	touches: "docs",
	trailer: "none",
	tree: "commit",
	typing: source.draw(element(typings)),
	race: "none",
	leg: "passes",
	undo: "none",
	law: "hold"
}))

/** The race's box: every race, beside a commit touching only a document with no trailer, the tree the commit's, clean. */
export const raced: FiniteSpace<Landing> = finite((source) => ({
	touches: "docs",
	trailer: "none",
	tree: "commit",
	typing: "clean",
	race: source.draw(element(races)),
	leg: "passes",
	undo: "none",
	law: "hold"
}))

/**
 * The consumer leg's box: a commit touching a packages/*\/src path (its review answered) or only a document, by what
 * its leg answers, with no race or one lost to another lane's commit, the tree the commit's and clean.
 */
export const legged: FiniteSpace<Landing> = finite((source) => {
	const touched = source.draw(element(touches))
	return {
		touches: touched,
		trailer: touched === "src" ? "review" : "none",
		tree: "commit",
		typing: "clean",
		race: source.draw(element(["none", "lost"] as const)),
		leg: source.draw(element(legs)),
		undo: "none",
		law: "hold"
	}
})

/**
 * The undo rule's box: every undo of a landed line, beside a commit touching only a document with no Neon trailer, the
 * tree the commit's, clean, no race.
 */
export const undone: FiniteSpace<Landing> = finite((source) => ({
	touches: "docs",
	trailer: "none",
	tree: "commit",
	typing: "clean",
	race: "none",
	leg: "passes",
	undo: source.draw(element(undos)),
	law: "hold"
}))

/**
 * The law rule's box: a tree holding every repository law and one breaking one, beside a commit touching only a
 * document with no trailer, the tree the commit's, clean, no race.
 */
export const lawed: FiniteSpace<Landing> = finite((source) => ({
	touches: "docs",
	trailer: "none",
	tree: "commit",
	typing: "clean",
	race: "none",
	leg: "passes",
	undo: "none",
	law: source.draw(element(laws))
}))

/**
 * The specification's verdict (CONTRIBUTING "How changes land"): a commit touching no packages/*\/src path passes the
 * review rule; one touching it passes only by an answered review or an exhausted record naming tests it holds; and a
 * commit lands only when it passes that rule, the working tree is the commit's, a lane's own, never the store
 * checkout its workspaces are linked to, and that tree typechecks; and its rebase onto a main that moved during the
 * checks does not conflict, a lost race landing the commit rebased and judged again; and, where the commit touches a
 * packages/*\/src path, its consumer leg passes; and it undoes no line another lane landed after its change was begun
 * unless its message names that commit in an `Undoes:` trailer; and its tree holds every repository law.
 */
export const lands = (l: Landing): boolean =>
	(l.touches === "docs" ||
		l.trailer === "review" ||
		l.trailer === "combined" ||
		l.trailer === "exhausted") &&
	l.tree === "commit" &&
	l.typing === "clean" &&
	l.race !== "conflict" &&
	(l.touches === "docs" || l.leg === "passes") &&
	l.undo !== "silent" &&
	l.law === "hold"

/**
 * The trailers the message carries, each a path relative to the research root, and the files of their slice, each
 * relative to that root.
 */
const slices: Readonly<
	Record<
		Landing["trailer"],
		{ readonly paths: ReadonlyArray<string>; readonly files: Readonly<Record<string, string>> }
	>
> = {
	none: { paths: [], files: {} },
	review: {
		paths: ["lane/slice/review.md"],
		files: { "lane/slice/review.md": "No findings.\n", "lane/slice/call.log": "d stop 13 0.10\n" }
	},
	emptyReview: {
		paths: ["lane/slice/review.md"],
		files: { "lane/slice/review.md": "\n", "lane/slice/call.log": "d stop 13 0.10\n" }
	},
	cutReview: {
		paths: ["lane/slice/review.md"],
		files: { "lane/slice/review.md": "Finding 1\n", "lane/slice/call.log": "d length 10 0.90\n" }
	},
	combined: {
		paths: ["lane/slice/combined.md"],
		files: {
			"lane/slice/combined.md": "Finding 1, whole.\n",
			"lane/slice/review.md": "Finding 1\n",
			"lane/slice/call.log": "d length 10 0.90\n",
			"lane/slice/cont-1/review.md": ", whole.\n",
			"lane/slice/cont-1/call.log": "d/cont-1 stop 8 0.20\n"
		}
	},
	exhausted: {
		paths: ["lane/slice/exhausted.md"],
		files: { "lane/slice/exhausted.md": "Status: exhausted\nCovered-by: test/unit/held.test.ts\n" }
	},
	untested: {
		paths: ["lane/slice/exhausted.md"],
		files: {
			"lane/slice/exhausted.md": "Status: exhausted\nCovered-by: test/unit/absent.test.ts\n"
		}
	}
}

/**
 * The bash that leaves the working tree as `l.tree` says, beside the commit: nothing, an edit, an untracked file, or
 * nothing with a lane workspace linked to it.
 */
const besides: Readonly<Record<Landing["tree"], ReadonlyArray<string>>> = {
	commit: [],
	edited: ["echo edited >> test/unit/held.test.ts"],
	untracked: ["echo untracked > untracked.txt"],
	store: ["git worktree add -q --detach ../lane"]
}

/** `text` quoted for bash, so the setup writes it byte for byte. */
const quoted = (text: string): string => `'${Str.replaceAll("'", `'\\''`)(text)}'`

/**
 * What the case's repository takes from the checkout: its turbo binary, its turbo.json, whose keys the case's runs are
 * judged by, the packageManager its package.json names, and the first document of its pnpm-lock.yaml (pnpm's own
 * environment), so pnpm runs a task's script as it does in the checkout and rewrites no file of the tree.
 */
export interface Tools {
	readonly turbo: string
	readonly turboJson: string
	readonly packageManager: string
	readonly lockEnvironment: string
}

/** A package.json's packageManager member, its value the first group. */
const packageManagerMember = regex('"packageManager":\\s*"([^"]+)"')

/** The packageManager a package.json names, as pnpm reads it; none where it names none. */
export const packageManagerOf = (manifest: string): string | undefined =>
	packageManagerMember.exec(manifest)?.[1]

/**
 * The toolchain-turbo the case's land-push runs: it appends the HEAD it judges to $HOME/checked; on its first run, where
 * $HOME/racer exists, it pushes racer's commit to both remotes' main, another lane landing between land-push's checks and
 * its push; then it runs the checkout's turbo itself, over the case's turbo.json, with the case's own cache.
 */
const stubOf = (turbo: string): string => `#!/bin/sh
git rev-parse HEAD >> "$HOME/checked"
if [ -d "$HOME/racer" ] && [ ! -e "$HOME/raced" ]; then
	touch "$HOME/raced"
	git -C "$HOME/racer" push -q "$HOME/hub.git" HEAD:main && git -C "$HOME/racer" push -q "$HOME/origin.git" HEAD:main || exit 1
fi
exec ${quoted(turbo)} "$@"
`

/**
 * The toolchain-test the case's land-push runs, a stub of the runner's interface: it passes exactly when it is asked to
 * run every repository law (`run test/unit/dev`), from the tree's root, and the tree holds no broken law
 * (test/unit/dev/broken.law).
 */
const lawsStub = `#!/bin/sh
[ "$*" = "run test/unit/dev" ] && [ -e .git ] && [ ! -e test/unit/dev/broken.law ]
`

/**
 * The tree's consumer leg, a stub of scripts/consumer-leg.sh's interface: it appends the grizzle commit it is run over to
 * $HOME/legs, writes that commit's tree id as its one config's generated output under its logs, which it names on its
 * first line as the real one does, and answers as the case's leg does for every commit.
 */
const legOf = (leg: Landing["leg"]): string => `#!/bin/sh
echo "$1" >> "$HOME/legs"
logs="$HOME/leg-logs-$1"
mkdir -p "$logs/out-qti-pie-config"
git rev-parse "$1^{tree}" > "$logs/out-qti-pie-config/manifest"
echo "consumer leg of grizzle $1 over $*, every log in $logs"
${leg === "passes" ? 'echo "pass qti-pie config"\nexit 0' : 'echo "FAIL qti-pie config"\nexit 1'}
`

/**
 * The toolchain's checker's two forms: lenient, which passes any tree, and strict, which refuses one holding
 * type-error.ts. It names the path whole, from the package's directory, never relative to it.
 */
const checkers = { lenient: "exit 0\n", strict: 'test ! -e "$PWD/type-error.ts"\n' } as const

/** pnpm-lock.yaml: pnpm's own environment, then the workspace's document, which resolves no package. */
const lockOf = (environment: string): string =>
	`${environment}---
lockfileVersion: '9.0'

importers:

  .: {}

  packages/engine: {}

  packages/grizzle: {}

  packages/pg: {}
`

/** What the first commit and the commit under landing hold of the checker and the type error. */
const typingTrees: Readonly<
	Record<
		Landing["typing"],
		{
			readonly first: keyof typeof checkers
			readonly landing: keyof typeof checkers
			readonly errorFirst: boolean
			readonly errorLanding: boolean
		}
	>
> = {
	clean: { first: "strict", landing: "strict", errorFirst: false, errorLanding: false },
	typeError: { first: "strict", landing: "strict", errorFirst: false, errorLanding: true },
	staleChecker: { first: "lenient", landing: "strict", errorFirst: true, errorLanding: true }
}

/** The bash that writes `text` to `file` under the current directory, its directory made first. */
const written = (file: string, text: string): string =>
	`mkdir -p "$(dirname ${file})" && printf %s ${quoted(text)} > ${file}`

/** The bash that sets the toolchain's checker to `checker`. */
const checkerAt = (checker: keyof typeof checkers): string =>
	written("vendor/toolchain/packages/devtools/check.sh", checkers[checker])

/**
 * The bash that makes the lane's change in jj where `undo` is not none: the change begun on main (the first commit),
 * writing `changed` and described by `message`, then an empty change on it, so git's HEAD is the change; another lane's
 * commit, made in a clone of hub.git, replacing docs/landed.md's line and pushed to both remotes' main; the change
 * rebased onto it in jj; then the file undone (restored from the change as it was before the rebase), undone and named
 * in an `Undoes:` trailer, or rewritten to a line of its own.
 */
const undoneLane = (
	undo: Exclude<Landing["undo"], "none">,
	changed: string,
	message: string
): ReadonlyArray<string> => [
	"jj git init --colocate > /dev/null 2>&1",
	"jj new main > /dev/null 2>&1",
	`mkdir -p "$(dirname ${changed})" && echo changed > ${changed}`,
	`jj describe -m ${quoted(message)} > /dev/null 2>&1`,
	"jj new > /dev/null 2>&1",
	"begun=$(jj log -r @- --no-graph -T commit_id)",
	"git clone -q ../hub.git ../landed",
	"echo new > ../landed/docs/landed.md",
	"git -C ../landed commit -q -a -m Landed.",
	"git -C ../landed push -q ../hub.git HEAD:main && git -C ../landed push -q ../origin.git HEAD:main",
	"landed=$(git -C ../landed rev-parse HEAD)",
	"jj git fetch --remote hub > /dev/null 2>&1",
	"jj rebase -b @ -d main@hub > /dev/null 2>&1",
	...(undo === "rewritten"
		? ["echo newer > docs/landed.md", "jj squash > /dev/null 2>&1"]
		: ['jj restore --from "$begun" --into @- docs/landed.md > /dev/null 2>&1']),
	...(undo === "named"
		? [
				`jj describe -r @- -m "$(printf '%sUndoes: %s\n' ${quoted(message)} "$landed")" > /dev/null 2>&1`
			]
		: []),
	'test "$(git rev-parse HEAD~1)" = "$landed"'
]

/**
 * The bash that builds `l`'s landing in the current directory, the home of the run: bare hub.git and origin.git, whose
 * main holds a first commit; work, a clone of it on main with the commit under landing on top, its message carrying the
 * trailer, and what the working tree holds beside it; racer, a clone of hub.git holding another lane's commit over the
 * first, which the stub's first run pushes to both remotes' main where the case races; and the slice's files under
 * .cache/grizzle/research. The first commit is a pnpm workspace of grizzle's shape under the checkout's turbo.json:
 * packages engine and grizzle (the names the root's tasks depend on) and pg, whose typecheck runs the toolchain's checker
 * (vendor/toolchain/packages/devtools/check.sh); .gitignore naming node_modules and .turbo; scripts/consumer-leg.sh, the stub of the case's leg (legOf); and
 * test/unit/held.test.ts. Its toolchain-turbo is the stub
 * (stubOf), turbo itself under the checkout's configuration with the case's own cache, and its toolchain-test the stub
 * lawsStub. Where the typing is stale, the
 * first commit's tree is typechecked once, its pass kept in that cache, before the commit under landing moves the tool.
 */
export const setupOf = (l: Landing, tools: Tools): string => {
	const changed = l.touches === "src" ? "packages/engine/src/changed.ts" : "docs/changed.md"
	const racing = l.race === "lost" ? "docs/racer.md" : changed
	const slice = slices[l.trailer]
	const typing = typingTrees[l.typing]
	const message = `Change.\n\n${Arr.join(
		Arr.map(slice.paths, (path) => `Neon-review: ${path}\n`),
		""
	)}`
	return Arr.join(
		[
			"set -euo pipefail",
			"git init -q --bare -b main hub.git",
			"git init -q --bare -b main origin.git",
			"git init -q -b main work",
			"cd work",
			written("test/unit/held.test.ts", "held\n"),
			written("docs/landed.md", "old\n"),
			written(".gitignore", "node_modules\n.turbo\n"),
			written("turbo.json", tools.turboJson),
			written("pnpm-workspace.yaml", "packages:\n  - packages/*\nverifyDepsBeforeRun: false\n"),
			written(
				"packages/engine/package.json",
				'{ "name": "@bjornpagen/grizzle-engine", "private": true }\n'
			),
			written(
				"packages/grizzle/package.json",
				'{ "name": "@bjornpagen/grizzle", "private": true }\n'
			),
			written(
				"packages/pg/package.json",
				'{ "name": "@bjornpagen/grizzle-pg", "private": true, "scripts": { "typecheck": "sh ../../vendor/toolchain/packages/devtools/check.sh" } }\n'
			),
			written("packages/pg/src.ts", "export {}\n"),
			written("scripts/consumer-leg.sh", legOf(l.leg)),
			"chmod +x scripts/consumer-leg.sh",
			...(typing.errorFirst
				? [written("packages/pg/type-error.ts", 'const n: number = "x"\n')]
				: []),
			written(
				"package.json",
				`{ "name": "work", "private": true, "packageManager": "${tools.packageManager}" }\n`
			),
			written("pnpm-lock.yaml", lockOf(tools.lockEnvironment)),
			checkerAt(typing.first),
			"git add -A && git commit -q -m First.",
			written("node_modules/.bin/toolchain-turbo", stubOf(tools.turbo)),
			"chmod +x node_modules/.bin/toolchain-turbo",
			written("node_modules/.bin/toolchain-test", lawsStub),
			"chmod +x node_modules/.bin/toolchain-test",
			"git remote add hub ../hub.git && git remote add origin ../origin.git",
			"git push -q hub main && git push -q origin main",
			...(l.typing === "staleChecker"
				? [
						`${quoted(tools.turbo)} run typecheck --filter='./packages/*' --filter=// --output-logs=none`
					]
				: []),
			...(l.race === "none"
				? []
				: [
						"git clone -q ../hub.git ../racer",
						`mkdir -p "$(dirname ../racer/${racing})" && echo racer > ../racer/${racing}`,
						"git -C ../racer add -A && git -C ../racer commit -q -m Racer."
					]),
			...(l.undo === "none"
				? [
						`mkdir -p "$(dirname ${changed})" && echo changed > ${changed}`,
						...(typing.errorLanding && !typing.errorFirst
							? [written("packages/pg/type-error.ts", 'const n: number = "x"\n')]
							: []),
						checkerAt(typing.landing),
						...(l.law === "broken" ? [written("test/unit/dev/broken.law", "broken\n")] : []),
						`git add -A && git commit -q -m ${quoted(message)}`
					]
				: undoneLane(l.undo, changed, message)),
			...besides[l.tree],
			"cd ..",
			...Arr.map(Rec.toEntries(slice.files), ([file, text]) =>
				written(`.cache/grizzle/research/${file}`, text)
			)
		],
		"\n"
	)
}
