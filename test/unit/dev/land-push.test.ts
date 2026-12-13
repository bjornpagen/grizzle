/**
 * scripts/land-push.sh, the one way a commit lands on main, lands a commit touching packages/*\/src only by the Neon
 * review its `Neon-review` trailer names: an answered review (review.md or combined.md, non-empty, its call ended stop)
 * or an exhausted record naming tests the commit holds; a commit touching no such path lands with no trailer. And it
 * lands a commit only from a working tree that is the commit's, holding no edit or untracked file beside it, in a lane's
 * own workspace, never the store checkout its workspaces are linked to, so every run the lane made of its tree judged
 * what lands; and only where that tree typechecks, by the typecheck land-push runs itself beside lint, dead-code and
 * format, and holds every repository law (test/unit/dev), by the tree's own runner. A refusal leaves both remotes as they were; a landing moves both to the commit. A push that loses the race to
 * another lane's landing lands anyway: land-push rebases the commit onto the main that moved, judges the rebased tree
 * again and pushes it, or, where the rebase conflicts, stops, naming the conflicting files, the working tree the
 * commit's again.
 *
 * Boxes: the review rule's, every pairing of what the commit touches (a source path, a document) with the trailer it
 * carries (none, an answered review.md, an empty one, one whose call ended length, a combined.md whose continuation
 * ended stop, an exhausted record naming a test the commit holds, one naming a test it does not), the tree the commit's;
 * and the tree rule's, every working tree (the commit's, one with an edit beside it, one with an untracked file, the
 * commit's in the store checkout a lane workspace is linked to) beside a commit the review rule lets through; and the
 * typecheck rule's, a tree that typechecks, one holding a type error (its stand-in type-error.ts, which the repository's
 * checker refuses), and one holding a type error behind turbo's warm cache, the pass of the same package's files under
 * the toolchain's checker the commit replaced (TURBO-STALE-PASS); and the race's, no race, one lost to another lane's commit touching
 * another file, which the toolchain-turbo stub pushes to both remotes during land-push's checks, and one lost to a
 * commit adding the commit's own file; and the law rule's, a tree holding every repository law and one breaking one,
 * which the toolchain-test stub refuses. The real
 * script runs in a throwaway repository with two bare remotes, hub and origin, its HOME the case's own, so its research
 * root is too; the repository is a pnpm workspace of grizzle's shape whose checks run the checkout's turbo over the
 * checkout's turbo.json, with a cache of the case's own.
 *
 * Oracle: the specification, how changes land (scripts/land-push.sh).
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
	lawed,
	legged,
	raced,
	reviewed,
	packageManagerOf,
	setupOf,
	type Tools,
	treed,
	typed,
	undone
} from "#test/unit/dev/land-push.fixtures.ts"

/**
 * A run's environment: the case's home, its caches and state under it, a fixed identity, no configuration of the
 * machine's, and turbo's cache the case's own, so no pass of another run answers for the case's trees.
 */
const gitEnv = (home: string) => ({
	HOME: home,
	XDG_CACHE_HOME: `${home}/.cache`,
	XDG_STATE_HOME: `${home}/.local/state`,
	TURBO_CACHE_DIR: `${home}/turbo-cache`,
	TURBO_TELEMETRY_DISABLED: "1",
	TURBO_NO_UPDATE_NOTIFIER: "1",
	GIT_CONFIG_GLOBAL: "/dev/null",
	GIT_CONFIG_NOSYSTEM: "1",
	GIT_AUTHOR_NAME: "Lane",
	GIT_AUTHOR_EMAIL: "lane@example.com",
	GIT_COMMITTER_NAME: "Lane",
	GIT_COMMITTER_EMAIL: "lane@example.com",
	JJ_USER: "Lane",
	JJ_EMAIL: "lane@example.com",
	JJ_CONFIG: `${home}/jj-config.toml`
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
			const read = (file: string) => fs.readFileString(path.join(checkout, file))
			const lock = yield* read("pnpm-lock.yaml")
			const manifest = yield* read("package.json")
			const packageManager = packageManagerOf(manifest)
			assert.ok(
				packageManager !== undefined,
				"the checkout's package.json names its packageManager"
			)
			const tools: Tools = {
				turbo: path.join(checkout, "node_modules", ".bin", "turbo"),
				turboJson: yield* read("turbo.json"),
				packageManager,
				lockEnvironment: `${Arr.headNonEmpty(Str.split("\n---\n")(lock))}\n`
			}
			const setup = yield* runChild("bash", ["-c", setupOf(l, tools)], home, env)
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
			const named = `${l.touches} with trailer ${l.trailer}, its tree ${l.tree}, typing ${l.typing}, race ${l.race}, undo ${l.undo}, laws ${l.law}`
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
				const changed = l.touches === "src" ? "packages/engine/src/changed.ts" : "notes/changed.md"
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
			const legsRead = yield* fs.exists(path.join(home, "legs"))
			const legsLog = legsRead ? yield* fs.readFileString(path.join(home, "legs")) : ""
			const legs = Arr.filter(Str.split(legsLog, "\n"), Str.isNonEmpty)
			if (l.touches === "docs") {
				assert.deepEqual(
					legs,
					[],
					`no consumer leg runs for a commit touching no packages/*/src path, ${named}`
				)
			}
			if (expected && l.touches === "src") {
				assert.ok(
					Arr.contains(legs, hub),
					`the consumer leg judged main's tree after ${named}: ${Arr.join(legs, " ")}`
				)
				assert.ok(
					Arr.contains(legs, l.race === "none" ? first : racer),
					`the consumer leg judged the main it lands on after ${named}: ${Arr.join(legs, " ")}`
				)
				if (l.race === "lost") {
					assert.ok(
						Arr.contains(legs, head),
						`the consumer leg judged the commit before its rebase after ${named}: ${Arr.join(legs, " ")}`
					)
				}
			}
			const homeEntries = yield* fs.readDirectory(home)
			const leftovers = Arr.filter(homeEntries, (entry) => Str.startsWith("leg-logs-")(entry))
			const kept =
				!expected && l.touches === "src" && l.leg === "refuses" && Arr.contains(legs, head)
					? [`leg-logs-${head}`]
					: []
			assert.deepEqual(
				leftovers,
				kept,
				`every leg's logs are deleted but a refusing leg's after ${named}`
			)
			const cache = path.join(home, ".cache")
			const cached = yield* fs.exists(cache)
			const cacheEntries = cached ? yield* fs.readDirectory(cache) : []
			const scratch = Arr.filter(cacheEntries, (entry) => Str.startsWith("land-push-legs.")(entry))
			assert.deepEqual(scratch, [], `no scratch of the legs is left after ${named}`)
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
		oracle: { kind: "specification", name: "how changes land (scripts/land-push.sh)" },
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
	oracle: { kind: "specification", name: "how changes land (scripts/land-push.sh)" },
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

/**
 * land-push lands a commit only where its tree typechecks, judged by the typecheck itself, never a provisional one, and
 * never by a cached pass of the same files under a checker the commit replaced.
 */
export const landPushLandsACommitOnlyWhereItsTreeTypechecks = property.exhaust(typed, {
	box: "a tree that typechecks, one holding a type error, and one holding a type error behind a warm cache of the checker the commit replaced, beside a commit touching only a document with no trailer, the working tree the commit's, landed from a throwaway repository with two bare remotes",
	needs: { checkout: Checkout.dir },
	situations: ["landed", "refused"] satisfies ReadonlyArray<Reached<"landed" | "refused">>,
	check: landed,
	oracle: { kind: "specification", name: "how changes land (scripts/land-push.sh)" },
	kept: [],
	kills: [
		{
			file: "scripts/land-push.sh",
			original: "run typecheck oxlint dead-code format",
			replacement: "run oxlint dead-code format",
			why: "land-push runs no typecheck of the tree it pushes, so a commit whose tree a provisional check passed lands with a type error (2026-12-11: f5278a42's three unused imports)."
		},
		{
			file: "turbo.json",
			original: '\t\t"vendor/toolchain/packages/**",\n',
			replacement: "",
			why: "A typecheck's key leaves out the toolchain's checker, so a commit moving the checker to one that refuses its tree replays the pass the old checker gave the same files (TURBO-STALE-PASS)."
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
		oracle: { kind: "specification", name: "how changes land (scripts/land-push.sh)" },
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

/**
 * land-push lands a commit changing a packages/*\/src path only where its consumer leg passes, run on the tree it judges
 * every round, and runs none for a commit changing no such path; it leaves no scratch of the legs, but a refusing leg's
 * logs.
 */
export const landPushLandsASourceCommitOnlyWhereItsConsumerLegPasses = property.exhaust(legged, {
	box: "a commit touching a packages/*/src path or only a document, by what its consumer leg answers, with no race or one lost to another lane's commit, landed from a throwaway repository with two bare remotes",
	needs: { checkout: Checkout.dir },
	situations: ["landed", "refused"] satisfies ReadonlyArray<Reached<"landed" | "refused">>,
	check: landed,
	oracle: { kind: "specification", name: "how changes land (scripts/land-push.sh)" },
	kept: [],
	kills: [
		{
			file: "scripts/land-push.sh",
			original: '\tif [ "$leg" != 0 ]; then\n',
			replacement: "\tif false; then\n",
			why: "A source commit whose consumer leg refuses a config lands (2026-12-11: 4dd7351c, reverted)."
		},
		{
			file: "scripts/land-push.sh",
			original: "\tlegged\n}",
			replacement: "\t:\n}",
			why: "land-push runs no consumer leg, so a source commit its consumers refuse lands."
		},
		{
			file: "scripts/land-push.sh",
			original: 'if [ "$n" = 0 ]; then',
			replacement: "if false; then",
			why: "A commit touching only a document runs the consumer legs too, minutes of both consumers' generates for nothing."
		},
		{
			file: "scripts/land-push.sh",
			original: '\t[ -z "$shaLogs" ] || scratch+=("$shaLogs")\n',
			replacement: "",
			why: "A passing leg's logs and generated outputs are left behind on every landing."
		}
	]
})

/**
 * land-push lands no commit that silently undoes another lane's landed work: a change rebased onto a commit landed after
 * it was begun, which then puts back what that commit replaced (restored from the change as it was before the rebase),
 * is refused unless its message names the commit in an `Undoes:` trailer; a rewrite of the landed line into a new one
 * undoes nothing and lands (2026-12-12: COPY-ENGINE's step 2 undid f1c178e8 and 5c900395 that way).
 */
export const landPushLandsNoCommitThatSilentlyUndoesALandedChange = property.exhaust(undone, {
	box: "a change begun on main in jj, another lane's commit landed on the line it later restores, names, or rewrites, beside a commit touching only a document, landed from a throwaway repository with two bare remotes",
	needs: { checkout: Checkout.dir },
	situations: ["landed", "refused"] satisfies ReadonlyArray<Reached<"landed" | "refused">>,
	check: landed,
	oracle: { kind: "specification", name: "how changes land (scripts/land-push.sh)" },
	kept: [],
	kills: [
		{
			file: "scripts/land-push.sh",
			original: "fetched\nunreverted\nwhile :; do",
			replacement: "fetched\nwhile :; do",
			why: "land-push lands a commit that undoes a landed change its lane never meant to touch (2026-12-12: step 2's recovery undid f1c178e8's catch door)."
		},
		{
			file: "scripts/land-push.sh",
			original:
				'\t\tif (cd "$work/tree" && git apply --check --unsafe-paths "$h" 2> /dev/null); then\n',
			replacement: "\t\tif false; then\n",
			why: "No hunk ever reads as undone, so a silent undo lands."
		},
		{
			file: "scripts/land-push.sh",
			original: '\t\t\t\tif grep -qx "$x" <<< "$stack" || grep -qx "$x" <<< "$named"; then\n',
			replacement: '\t\t\t\tif grep -qx "$x" <<< "$stack"; then\n',
			why: "An undo its message names is refused all the same, so a meant undo can never land."
		}
	]
})

/**
 * land-push lands a commit only where its tree holds every repository law, every property of test/unit/dev run by the
 * tree's own runner, so a landing that breaks a settled law is refused (2026-12-12: 06ff8e15 and 0824dadf broke the
 * no-optional law, which ran only in the full suite, and landed).
 */
export const landPushLandsACommitOnlyWhereItsTreeHoldsEveryRepositoryLaw = property.exhaust(lawed, {
	box: "a tree holding every repository law and one breaking one, beside a commit touching only a document with no trailer, the working tree the commit's, landed from a throwaway repository with two bare remotes",
	needs: { checkout: Checkout.dir },
	situations: ["landed", "refused"] satisfies ReadonlyArray<Reached<"landed" | "refused">>,
	check: landed,
	oracle: { kind: "specification", name: "how changes land (scripts/land-push.sh)" },
	kept: [],
	kills: [
		{
			file: "scripts/land-push.sh",
			original: '\tif ! (cd "$top" && node_modules/.bin/toolchain-test run test/unit/dev); then\n',
			replacement: "\tif false; then\n",
			why: "land-push runs no repository law, so a landing that breaks one lands (2026-12-12: 0824dadf, 336 optional members past the bound of 333)."
		},
		{
			file: "scripts/land-push.sh",
			original: "toolchain-test run test/unit/dev)",
			replacement: "toolchain-test run test/unit/dev/optional-members.test.ts)",
			why: "land-push runs one law of its choosing, not every property of test/unit/dev, so a landing that breaks another lands."
		}
	]
})
