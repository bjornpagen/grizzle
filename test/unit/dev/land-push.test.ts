/**
 * scripts/land-push.sh, the one way a commit lands on main, lands a commit touching packages/*\/src only by the Neon
 * review its `Neon-review` trailer names: an answered review (review.md or combined.md, non-empty, its call ended stop)
 * or an exhausted record naming tests the commit holds; a commit touching no such path lands with no trailer. And it
 * lands a commit only from a working tree that is the commit's, holding no edit or untracked file beside it, in a lane's
 * own workspace, never the store checkout its workspaces are linked to, so every run the lane made of its tree judged
 * what lands; and only where that tree typechecks, by the typecheck land-push runs itself beside lint, dead-code and
 * format. A refusal leaves both remotes as they were; a landing moves both to the commit. A push that loses the race to
 * another lane's landing lands anyway: land-push rebases the commit onto the main that moved, judges the rebased tree
 * again and pushes it, or, where the rebase conflicts, stops, naming the conflicting files, the working tree the
 * commit's again.
 *
 * Boxes: the review rule's, every pairing of what the commit touches (a source path, a document) with the trailer it
 * carries (none, an answered review.md, an empty one, one whose call ended length, a combined.md whose continuation
 * ended stop, an exhausted record naming a test the commit holds, one naming a test it does not), the tree the commit's;
 * and the tree rule's, every working tree (the commit's, one with an edit beside it, one with an untracked file, the
 * commit's in the store checkout a lane workspace is linked to) beside a commit the review rule lets through; and the
 * typecheck rule's, a tree that typechecks and one holding a type error (its stand-in type-error.ts, which the stub
 * toolchain-turbo fails a typecheck run over); and the race's, no race, one lost to another lane's commit touching
 * another file, which the stub toolchain-turbo pushes to both remotes during land-push's checks, and one lost to a
 * commit adding the commit's own file. The real
 * script runs in a throwaway repository with two bare remotes, hub and origin, its HOME the case's own, so its research
 * root is too.
 *
 * Oracle: the specification, CONTRIBUTING "How changes land".
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { type Check, type NeedFailed, property } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Path,
	type PlatformError,
	String as Str
} from "effect"
import { exitedCleanly, runChild } from "#test/support/unit/dev/consumer.ts"
import {
	type Landing,
	lands,
	raced,
	reviewed,
	setupOf,
	treed,
	typed
} from "#test/unit/dev/land-push.fixtures.ts"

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

/**
 * A case's landing: its repository built (setupOf), land-push run on its commit, and both remotes' main read back. Where
 * the specification lands it, main is the commit, or, where another lane's commit landed during the checks, the commit
 * rebased onto that one, holding both changes; the last tree the stub judged is main's, so no unchecked tree was pushed.
 * Where it refuses it, main is the first commit, or the racer's where one landed, and a conflicting rebase names the
 * conflicting file and leaves the working tree the commit's, no rebase in progress.
 */
const landed: Check<
	Landing,
	"landed" | "refused",
	{ checkout: typeof Checkout.dir },
	NeedFailed | PlatformError.PlatformError
> = (resources, c) => (l) =>
	Effect.scoped(
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const fs = yield* FileSystem.FileSystem
			const path = yield* Path.Path
			const home = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-land-push-" })
			const env = gitEnv(home)
			const setup = yield* runChild("bash", ["-c", setupOf(l)], home, env)
			assert.equal(setup.exitCode, exitedCleanly, `the setup:\n${setup.stdout}${setup.stderr}`)
			const work = path.join(home, "work")
			const git = (cwd: string, args: ReadonlyArray<string>) =>
				Effect.map(runChild("git", args, cwd, env), (r) => Str.trim(r.stdout))
			const head = yield* git(work, ["rev-parse", "HEAD"])
			const first = yield* git(work, ["rev-parse", "HEAD~1"])
			const racer =
				l.race === "none" ? first : yield* git(path.join(home, "racer"), ["rev-parse", "HEAD"])
			const landing = yield* runChild(
				"bash",
				[path.join(checkout, "scripts", "land-push.sh"), head],
				work,
				env
			)
			const expected = lands(l)
			const named = `${l.touches} with trailer ${l.trailer}, its tree ${l.tree}, typing ${l.typing}, race ${l.race}`
			assert.equal(
				landing.exitCode === exitedCleanly,
				expected,
				`${named} ${expected ? "lands" : "is refused"}:\n${landing.stdout}${landing.stderr}`
			)
			const hub = yield* git(path.join(home, "hub.git"), ["rev-parse", "main"])
			const origin = yield* git(path.join(home, "origin.git"), ["rev-parse", "main"])
			assert.equal(origin, hub, `origin.git's main is hub.git's after ${named}`)
			if (expected) {
				if (l.race === "none") {
					assert.equal(hub, head, `main is the commit after ${named}`)
				} else {
					const parent = yield* git(work, ["rev-parse", `${hub}~1`])
					assert.equal(parent, racer, `main is rebased onto the racer after ${named}`)
					const landedChanges = yield* git(work, ["diff", "--name-only", racer, hub])
					const commitChanges = yield* git(work, ["diff", "--name-only", first, head])
					assert.equal(
						landedChanges,
						commitChanges,
						`main changes over the racer what the commit changed after ${named}`
					)
				}
				const log = yield* fs.readFileString(path.join(home, "checked"))
				const checked = Arr.filter(Str.split(log, "\n"), Str.isNonEmpty)
				assert.equal(
					Arr.last(checked).pipe(Option.getOrElse(() => "")),
					hub,
					`the last tree judged is main's after ${named}`
				)
			} else {
				assert.equal(hub, l.race === "none" ? first : racer, `main after ${named}`)
			}
			if (l.race === "conflict") {
				const changed = l.touches === "src" ? "packages/engine/src/changed.ts" : "docs/changed.md"
				assert.ok(
					Str.includes(`  ${changed}\n`)(landing.stderr),
					`the refusal names ${changed}:\n${landing.stderr}`
				)
				const status = yield* runChild("git", ["diff", "--quiet", head, "--"], work, env)
				assert.equal(
					status.exitCode,
					exitedCleanly,
					`the working tree is the commit's after ${named}`
				)
				const rebasing = yield* fs.exists(path.join(work, ".git", "rebase-merge"))
				assert.equal(rebasing, false, `no rebase is in progress after ${named}`)
			}
			c.note(expected ? "landed" : "refused")
		})
	)

/** land-push lands a source commit only by an answered Neon review or an exhausted record naming its tests. */
export const landPushLandsASourceCommitOnlyByAnAnsweredNeonReviewOrAnExhaustedRecordNamingItsTests =
	property.exhaust(reviewed, {
		box: "what the commit touches, by the trailer it carries, the working tree the commit's, landed from a throwaway repository with two bare remotes",
		needs: { checkout: Checkout.dir },
		situations: ["landed", "refused"] satisfies ReadonlyArray<Reached<"landed" | "refused">>,
		check: landed,
		oracle: { kind: "specification", name: `CONTRIBUTING "How changes land"` },
		kept: [],
		kills: [
			{
				file: "scripts/land-push.sh",
				original: 'if [ -z "$(tr -d \'[:space:]\' <<< "$reviews")" ]; then',
				replacement: "if false; then",
				why: "A source commit with no Neon-review trailer lands: the trailer's absence is never refused."
			},
			{
				file: "scripts/land-push.sh",
				original:
					'[ -n "$(tr -d \'[:space:]\' < "$file" 2> /dev/null)" ] && answered "$dir/call.log"',
				replacement: 'answered "$dir/call.log"',
				why: "An empty review.md passes as an answered review when its call.log says stop."
			},
			{
				file: "scripts/land-push.sh",
				original: '[ "$finish" = stop ] && ',
				replacement: "",
				why: "A review whose call ended length, cut off, passes as answered."
			},
			{
				file: "scripts/land-push.sh",
				original: 'answered "$dir/$last/call.log"',
				replacement: 'answered "$dir/call.log"',
				why: "A combined.md is judged by its first call, which ended length, not by its last continuation, which ended stop."
			},
			{
				file: "scripts/land-push.sh",
				original: '[[ "$t" == *.test.ts ]] && git cat-file -e "$c:$t" 2> /dev/null || return 1',
				replacement: '[[ "$t" == *.test.ts ]] || return 1',
				why: "An exhausted record naming a test the commit does not hold passes."
			},
			{
				file: "scripts/land-push.sh",
				original: 'if [ "$touched" != 0 ]; then',
				replacement: 'if [ "$touched" = 0 ]; then',
				why: "The review is required of the commits touching no packages/*/src path instead of those touching one."
			}
		]
	})

/** land-push lands a commit only from a working tree that is the commit's. */
export const landPushLandsACommitOnlyFromAWorkingTreeThatIsTheCommits = property.exhaust(treed, {
	box: "the working tree beside a commit the review rule lets through: the commit's, one with an edit, one with an untracked file, or the commit's in the store checkout a lane workspace is linked to, landed from a throwaway repository with two bare remotes",
	needs: { checkout: Checkout.dir },
	situations: ["landed", "refused"] satisfies ReadonlyArray<Reached<"landed" | "refused">>,
	check: landed,
	oracle: { kind: "specification", name: `CONTRIBUTING "How changes land"` },
	kept: [],
	kills: [
		{
			file: "scripts/land-push.sh",
			original: 'if ! git -C "$top" diff --quiet "$sha" -- || [ -n "$untracked" ]; then',
			replacement: 'if [ -n "$untracked" ]; then',
			why: "A working tree holding an edit of a file the commit holds passes, so the lane's runs judged a tree other than what lands."
		},
		{
			file: "scripts/land-push.sh",
			original: 'if ! git -C "$top" diff --quiet "$sha" -- || [ -n "$untracked" ]; then',
			replacement: 'if ! git -C "$top" diff --quiet "$sha" --; then',
			why: "A working tree holding an untracked file the commit lacks passes, so the lane's runs judged a tree other than what lands."
		},
		{
			file: "scripts/tree.sh",
			original:
				'\tif [ "$own" = "$common" ] && [ -n "$(ls -A "$common/worktrees" 2> /dev/null)" ]; then\n',
			replacement: "\tif false; then\n",
			why: "land-push lands from the store checkout its lane workspaces are linked to, whose tree no lane's run judged: every gate a lane ran judged its own workspace, never that checkout."
		}
	]
})

/** land-push lands a commit only where its tree typechecks, judged by the typecheck itself, never a provisional one. */
export const landPushLandsACommitOnlyWhereItsTreeTypechecks = property.exhaust(typed, {
	box: "a tree that typechecks and one holding a type error, beside a commit touching only a document with no trailer, the working tree the commit's, landed from a throwaway repository with two bare remotes",
	needs: { checkout: Checkout.dir },
	situations: ["landed", "refused"] satisfies ReadonlyArray<Reached<"landed" | "refused">>,
	check: landed,
	oracle: { kind: "specification", name: `CONTRIBUTING "How changes land"` },
	kept: [],
	kills: [
		{
			file: "scripts/land-push.sh",
			original: "run typecheck oxlint dead-code format",
			replacement: "run oxlint dead-code format",
			why: "land-push runs no typecheck of the tree it pushes, so a commit whose tree a provisional check passed lands with a type error (2026-12-11: f5278a42's three unused imports)."
		}
	]
})

/**
 * land-push lands a commit whose push lost the race to another lane's landing: it rebases the commit onto the main that
 * moved, judges the rebased tree again and pushes that; a rebase that conflicts stops it, naming the conflicting file,
 * the working tree the commit's again.
 */
export const landPushRebasesACommitThatLostTheRaceToMainAndJudgesItAgainOrHandsBackAConflict =
	property.exhaust(raced, {
		box: "no race, a race lost to a commit touching another file, and one lost to a commit adding the commit's own file, beside a commit touching only a document with no trailer, the working tree the commit's, landed from a throwaway repository with two bare remotes",
		needs: { checkout: Checkout.dir },
		situations: ["landed", "refused"] satisfies ReadonlyArray<Reached<"landed" | "refused">>,
		check: landed,
		oracle: { kind: "specification", name: `CONTRIBUTING "How changes land"` },
		kept: [],
		kills: [
			{
				file: "scripts/land-push.sh",
				original: "\t\trebased\n",
				replacement: "\t\t:\n",
				why: "land-push does not rebase a commit whose push lost the race, so main moving during its checks refuses the commit and the lane retries by hand."
			},
			{
				file: "scripts/land-push.sh",
				original: '\t\t\techo "  $p" >&2\n',
				replacement: "\t\t\t:\n",
				why: "A conflicting rebase hands the change back without naming the conflicting files."
			}
		]
	})
