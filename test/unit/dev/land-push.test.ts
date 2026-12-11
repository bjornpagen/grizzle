/**
 * scripts/land-push.sh, the one way a commit lands on main, lands a commit touching packages/*\/src only by the Neon
 * review its `Neon-review` trailer names: an answered review (review.md or combined.md, non-empty, its call ended stop)
 * or an exhausted record naming tests the commit holds; a commit touching no such path lands with no trailer. A refusal
 * leaves both remotes as they were; a landing moves both to the commit.
 *
 * Box: every pairing of what the commit touches (a source path, a document) with the trailer it carries (none, an
 * answered review.md, an empty one, one whose call ended length, a combined.md whose continuation ended stop, an
 * exhausted record naming a test the commit holds, one naming a test it does not). The real script runs in a
 * throwaway repository with two bare remotes, hub and origin, its HOME the case's own, so its research root is too.
 *
 * Oracle: the specification, CONTRIBUTING "How changes land".
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, FileSystem, Path, String as Str } from "effect"
import { exitedCleanly, runChild } from "#test/support/unit/dev/consumer.ts"
import { type Landing, landings, lands, setupOf } from "#test/unit/dev/land-push.fixtures.ts"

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

/** land-push lands a source commit only by an answered Neon review or an exhausted record naming its tests. */
export const landPushLandsASourceCommitOnlyByAnAnsweredNeonReviewOrAnExhaustedRecordNamingItsTests =
	property.exhaust(landings, {
		box: "what the commit touches, by the trailer it carries, landed from a throwaway repository with two bare remotes",
		needs: { checkout: Checkout.dir },
		situations: ["landed", "refused"] satisfies ReadonlyArray<Reached<"landed" | "refused">>,
		check: (resources, c: Case<"landed" | "refused">) => (l: Landing) =>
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
					const head = Str.trim((yield* runChild("git", ["rev-parse", "HEAD"], work, env)).stdout)
					const first = Str.trim(
						(yield* runChild("git", ["rev-parse", "HEAD~1"], work, env)).stdout
					)
					const landing = yield* runChild(
						"bash",
						[path.join(checkout, "scripts", "land-push.sh"), head],
						work,
						env
					)
					const expected = lands(l)
					const named = `${l.touches} with trailer ${l.trailer}`
					assert.equal(
						landing.exitCode === exitedCleanly,
						expected,
						`${named} ${expected ? "lands" : "is refused"}:\n${landing.stdout}${landing.stderr}`
					)
					for (const remote of ["hub.git", "origin.git"]) {
						const main = Str.trim(
							(yield* runChild("git", ["rev-parse", "main"], path.join(home, remote), env)).stdout
						)
						assert.equal(main, expected ? head : first, `${remote}'s main after ${named}`)
					}
					c.note(expected ? "landed" : "refused")
				})
			),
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
