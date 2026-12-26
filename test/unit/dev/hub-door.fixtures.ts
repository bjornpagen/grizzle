/**
 * Throwaway bare-hub probe for `scripts/hub-door.sh` under a `pre-receive` hook mirroring
 * metis-box's `hub-door/pre-receive`: verifies that direct `git push` and `jj git push` of an
 * ungated commit (including a 1-byte fixture change or a spoofed `GRIZZLE_GATE_RECEIPTS` override)
 * are refused with zero ref movement, that a gated commit with a valid tree-keyed receipt is
 * accepted and forwarded cleanly, and that fast-forward, commit-message, conflict-path, `Undoes:`
 * and narrowed Q6.1 `Neon-review:` invariants hold independently at the hub.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import { element } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Stream, String as Str } from "effect"
import { ChildProcess } from "effect/process"
import { joinPath } from "#test/support/files.ts"

/** Every bare-hub door scenario `scripts/hub-door.sh` must admit or refuse. */
export type HubDoorScenario =
	| "direct git push of ungated fixture change refused"
	| "direct jj git push of ungated commit refused"
	| "spoofed GRIZZLE_GATE_RECEIPTS cannot bypass pre-receive"
	| "gated commit via git push accepted and forwarded"
	| "gated commit via jj git push accepted and forwarded"
	| "rewind with receipt refused"
	| "gated compiler/src without Neon-review refused"
	| "gated multi-commit cohesive slice sharing review.md accepted"
	| "gated commit with empty message refused"
	| "gated commit with jjconflict path refused"
	| "gated commit with dropped receipt-pinned Undoes refused"
	| "ungated wip branch passes hub without touching origin"

/** The closed roster of bare-hub door scenarios exhausted by the property. */
export const hubDoorScenarios: Gen<HubDoorScenario> = (s) =>
	s.draw(
		element([
			"direct git push of ungated fixture change refused",
			"direct jj git push of ungated commit refused",
			"spoofed GRIZZLE_GATE_RECEIPTS cannot bypass pre-receive",
			"gated commit via git push accepted and forwarded",
			"gated commit via jj git push accepted and forwarded",
			"rewind with receipt refused",
			"gated compiler/src without Neon-review refused",
			"gated multi-commit cohesive slice sharing review.md accepted",
			"gated commit with empty message refused",
			"gated commit with jjconflict path refused",
			"gated commit with dropped receipt-pinned Undoes refused",
			"ungated wip branch passes hub without touching origin"
		] as const)
	)

/** Captured result of running a child process to exit. */
interface RunResult {
	readonly exitCode: number
	readonly stdout: string
	readonly stderr: string
}

/** Isolated throwaway bare-hub, bare-origin, and lane clone for one hub-door scenario. */
interface DoorSandbox {
	readonly work: string
	readonly home: string
	readonly receipts: string
	readonly research: string
	readonly originDir: string
	readonly hubDir: string
	readonly laneDir: string
	readonly rootSha: string
	readonly env: Readonly<Record<string, string>>
}

/** Mirror of metis-box's pre-receive hook: reads scripts/hub-door.sh from $old, unsets GRIZZLE_GATE_RECEIPTS, and forwards main to origin. */
const preReceiveHook = `#!/bin/sh
set -eu
main=refs/heads/main
zero=0000000000000000000000000000000000000000
refused=0
while read -r old new ref; do
	[ "$ref" = "$main" ] || continue
	if [ "$old" = "$zero" ] || [ "$new" = "$zero" ]; then
		echo "hub: refused $main: create or delete" >&2
		refused=1
		continue
	fi
	door=$(mktemp -d "\${TMPDIR:-/tmp}/hub-door-unit.XXXXXX")
	if ! git archive "$old" scripts 2>/dev/null | tar -x -C "$door" 2>/dev/null || [ ! -f "$door/scripts/hub-door.sh" ]; then
		echo "hub: refused $main: main holds no scripts/hub-door.sh" >&2
		refused=1
	elif ! env -u METIS_GATE_RECEIPTS -u GRIZZLE_GATE_RECEIPTS sh "$door/scripts/hub-door.sh" "$old" "$new"; then
		refused=1
	else
		url=$(git remote get-url --push origin)
		if ! env -u GIT_QUARANTINE_PATH git push --quiet "$url" "$new:$main" 2>&1; then
			echo "hub: refused $main: origin did not take it" >&2
			refused=1
		fi
	fi
	rm -rf "$door"
done
exit "$refused"
`

/** Runs `command` with `args` inside `cwd` and returns exit code, stdout and stderr. */
const runCommand = (
	command: string,
	args: ReadonlyArray<string>,
	cwd: string,
	env: Readonly<Record<string, string>>
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const child = yield* ChildProcess.make(command, args, {
				cwd,
				env: { ...env },
				extendEnv: true,
				stdin: "ignore"
			})
			const [stdout, stderr, exitCode] = yield* Effect.all(
				[
					child.stdout.pipe(Stream.decodeText, Stream.mkString),
					child.stderr.pipe(Stream.decodeText, Stream.mkString),
					child.exitCode
				],
				{ concurrency: "unbounded" }
			)
			const result: RunResult = { exitCode, stdout, stderr }
			return result
		})
	)

/** Runs a command that must exit 0 and returns its trimmed stdout. */
const mustRun = (
	command: string,
	args: ReadonlyArray<string>,
	cwd: string,
	env: Readonly<Record<string, string>>
) =>
	Effect.gen(function* () {
		const res = yield* runCommand(command, args, cwd, env)
		assert.equal(
			res.exitCode,
			0,
			`${command} ${Arr.join(args, " ")} failed (${String(res.exitCode)}): ${res.stderr}`
		)
		return Str.trim(res.stdout)
	})

/** Commits `content` at `relPath` inside `sandbox.laneDir` with `message` and returns its commit SHA. */
const commitFile = (sandbox: DoorSandbox, relPath: string, content: string, message: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const fullPath = joinPath(sandbox.laneDir, relPath)
		const slash = Str.lastIndexOf("/")(relPath)
		if (slash._tag === "Some") {
			yield* fs.makeDirectory(joinPath(sandbox.laneDir, Str.slice(0, slash.value)(relPath)), {
				recursive: true
			})
		}
		yield* fs.writeFileString(fullPath, `${content}\n`)
		yield* mustRun("git", ["add", "-A"], sandbox.laneDir, sandbox.env)
		yield* mustRun("git", ["commit", "-qm", message], sandbox.laneDir, sandbox.env)
		return yield* mustRun("git", ["rev-parse", "HEAD"], sandbox.laneDir, sandbox.env)
	})

/** Writes a passing tree-keyed landing receipt for `commit` inside `sandbox.receipts`. */
const writeReceipt = (sandbox: DoorSandbox, commit: string, undoes: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const tree = yield* mustRun(
			"git",
			["rev-parse", `${commit}^{tree}`],
			sandbox.laneDir,
			sandbox.env
		)
		yield* fs.writeFileString(
			joinPath(sandbox.receipts, tree),
			`rc=0 2026-12-25T00:00:00Z ${commit} undoes=${undoes}\n`
		)
		return tree
	})

/** Reads `refs/heads/main` of a bare repository. */
const mainOf = (repoDir: string, sandbox: DoorSandbox) =>
	mustRun("git", ["--git-dir", repoDir, "rev-parse", "refs/heads/main"], sandbox.work, sandbox.env)

/** Initializes a throwaway bare origin, door-enabled bare hub, and lane checkout from `checkout`. */
const initDoorSandbox = (checkout: string, work: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const home = joinPath(work, "home")
		const receipts = joinPath(home, ".cache/grizzle/gate-receipts")
		const research = joinPath(home, ".cache/grizzle/research")
		const originDir = joinPath(work, "origin.git")
		const hubDir = joinPath(work, "hub.git")
		const laneDir = joinPath(work, "lane")
		const hooksDir = joinPath(work, "hooks")
		const jjConfig = joinPath(work, "jj.toml")
		const env: Readonly<Record<string, string>> = {
			BASH_ENV: "",
			GIT_CONFIG_GLOBAL: "/dev/null",
			GIT_CONFIG_NOSYSTEM: "1",
			GRIZZLE_GATE_RECEIPTS: "",
			HOME: home,
			JJ_CONFIG: jjConfig,
			XDG_CACHE_HOME: joinPath(home, ".cache")
		}
		yield* fs.makeDirectory(receipts, { recursive: true })
		yield* fs.makeDirectory(research, { recursive: true })
		yield* fs.makeDirectory(hooksDir, { recursive: true })
		yield* fs.makeDirectory(joinPath(laneDir, "scripts"), { recursive: true })
		yield* fs.makeDirectory(joinPath(laneDir, "compiler/src"), { recursive: true })
		yield* fs.makeDirectory(joinPath(laneDir, "compiler/test/plan/fixtures"), { recursive: true })
		yield* fs.makeDirectory(joinPath(laneDir, "packages/text/src"), { recursive: true })
		yield* fs.writeFileString(jjConfig, '[user]\nname = "probe"\nemail = "probe@example.invalid"\n')
		yield* fs.writeFileString(joinPath(hooksDir, "pre-receive"), preReceiveHook)
		yield* fs.chmod(joinPath(hooksDir, "pre-receive"), 0o755)
		yield* fs.copyFile(
			joinPath(checkout, "scripts/hub-door.sh"),
			joinPath(laneDir, "scripts/hub-door.sh")
		)
		yield* fs.copyFile(
			joinPath(checkout, "scripts/land-policy.sh"),
			joinPath(laneDir, "scripts/land-policy.sh")
		)
		yield* fs.chmod(joinPath(laneDir, "scripts/hub-door.sh"), 0o755)
		yield* fs.writeFileString(joinPath(laneDir, "compiler/grizzle.ipkg"), "package grizzle\n")
		yield* fs.writeFileString(joinPath(laneDir, "compiler/src/Main.idr"), "module Main\n")
		yield* fs.writeFileString(
			joinPath(laneDir, "compiler/test/plan/fixtures/sample.desc"),
			"fixture-0\n"
		)
		yield* fs.writeFileString(
			joinPath(laneDir, "packages/text/src/text.ts"),
			"export const x = 1\n"
		)

		yield* mustRun("git", ["init", "-q", "--bare", "--initial-branch=main", originDir], work, env)
		yield* mustRun("git", ["init", "-q", "--bare", "--initial-branch=main", hubDir], work, env)
		yield* mustRun("git", ["--git-dir", hubDir, "remote", "add", "origin", originDir], work, env)
		yield* mustRun("git", ["init", "-q", "--initial-branch=main", laneDir], work, env)
		yield* mustRun("git", ["config", "user.name", "probe"], laneDir, env)
		yield* mustRun("git", ["config", "user.email", "probe@example.invalid"], laneDir, env)
		yield* mustRun("git", ["remote", "add", "hub", hubDir], laneDir, env)
		yield* mustRun("git", ["remote", "add", "origin", originDir], laneDir, env)
		yield* mustRun("git", ["add", "-A"], laneDir, env)
		yield* mustRun("git", ["commit", "-qm", "root"], laneDir, env)
		const rootSha = yield* mustRun("git", ["rev-parse", "HEAD"], laneDir, env)
		yield* mustRun("git", ["push", "-q", "origin", `${rootSha}:refs/heads/main`], laneDir, env)
		yield* mustRun("git", ["push", "-q", "hub", `${rootSha}:refs/heads/main`], laneDir, env)
		yield* mustRun("git", ["--git-dir", hubDir, "config", "core.hooksPath", hooksDir], work, env)
		yield* mustRun("git", ["--git-dir", hubDir, "config", "metis-box.door", "true"], work, env)

		yield* fs.makeDirectory(joinPath(research, "slice-ok"), { recursive: true })
		yield* fs.writeFileString(joinPath(research, "slice-ok/review.md"), "Reviewed slice: clean.\n")
		yield* fs.writeFileString(
			joinPath(research, "slice-ok/call.log"),
			`${joinPath(research, "slice-ok")} stop 32 0.01\n`
		)

		const sandbox: DoorSandbox = {
			work,
			home,
			receipts,
			research,
			originDir,
			hubDir,
			laneDir,
			rootSha,
			env
		}
		return sandbox
	})

/** Prepares a colocated jj workspace at `sandbox.laneDir`, returning whether `jj` is installed. */
const initColocatedJj = (sandbox: DoorSandbox) =>
	Effect.gen(function* () {
		const probe = yield* runCommand("jj", ["--version"], sandbox.laneDir, sandbox.env)
		if (probe.exitCode !== 0) {
			return false
		}
		yield* mustRun("jj", ["git", "init", "--colocate"], sandbox.laneDir, sandbox.env)
		yield* mustRun(
			"jj",
			["--quiet", "git", "fetch", "--remote", "hub"],
			sandbox.laneDir,
			sandbox.env
		)
		const track = yield* runCommand(
			"jj",
			["--quiet", "bookmark", "track", "main", "--remote=hub"],
			sandbox.laneDir,
			sandbox.env
		)
		if (track.exitCode !== 0) {
			yield* mustRun(
				"jj",
				["--quiet", "bookmark", "track", "main@hub"],
				sandbox.laneDir,
				sandbox.env
			)
		}
		return true
	})

/** Executes one bare-hub door scenario against `checkout`'s `scripts/hub-door.sh` and asserts its outcome. */
export const runHubDoorScenario = (
	checkout: string,
	scenario: HubDoorScenario,
	c: Case<HubDoorScenario>
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const work = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-hub-door-" })
		const sandbox = yield* initDoorSandbox(checkout, work)
		c.note(scenario)

		switch (scenario) {
			case "direct git push of ungated fixture change refused": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-1",
					"test: 1-byte ungated fixture change"
				)
				const res = yield* runCommand(
					"git",
					["push", "-q", "hub", `${sha}:refs/heads/main`],
					sandbox.laneDir,
					sandbox.env
				)
				assert.ok(res.exitCode !== 0, "ungated git push to main must be refused")
				assert.ok(Str.includes("no landing gate passed")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), sandbox.rootSha)
				return
			}
			case "direct jj git push of ungated commit refused": {
				const hasJj = yield* initColocatedJj(sandbox)
				if (!hasJj) {
					return
				}
				yield* mustRun(
					"jj",
					["--quiet", "new", sandbox.rootSha, "-m", "test: ungated jj fixture change"],
					sandbox.laneDir,
					sandbox.env
				)
				yield* fs.writeFileString(
					joinPath(sandbox.laneDir, "compiler/test/plan/fixtures/sample.desc"),
					"fixture-jj-1\n"
				)
				yield* mustRun(
					"jj",
					["--quiet", "bookmark", "set", "main", "-r", "@", "--allow-backwards"],
					sandbox.laneDir,
					sandbox.env
				)
				const res = yield* runCommand(
					"jj",
					["git", "push", "--remote", "hub", "-b", "main"],
					sandbox.laneDir,
					sandbox.env
				)
				assert.ok(res.exitCode !== 0, "ungated jj git push to main must be refused")
				assert.ok(Str.includes("no landing gate passed")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), sandbox.rootSha)
				return
			}
			case "spoofed GRIZZLE_GATE_RECEIPTS cannot bypass pre-receive": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-spoof",
					"test: spoofed receipts env"
				)
				const tree = yield* mustRun(
					"git",
					["rev-parse", `${sha}^{tree}`],
					sandbox.laneDir,
					sandbox.env
				)
				const spoofDir = joinPath(work, "spoof")
				yield* fs.makeDirectory(spoofDir, { recursive: true })
				yield* fs.writeFileString(joinPath(spoofDir, tree), "rc=0 spoof\n")
				const res = yield* runCommand(
					"git",
					["push", "-q", "hub", `${sha}:refs/heads/main`],
					sandbox.laneDir,
					{ ...sandbox.env, GRIZZLE_GATE_RECEIPTS: spoofDir }
				)
				assert.ok(res.exitCode !== 0, "spoofed GRIZZLE_GATE_RECEIPTS must not bypass pre-receive")
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), sandbox.rootSha)
				return
			}
			case "gated commit via git push accepted and forwarded": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-gated",
					"test: gated fixture change"
				)
				yield* writeReceipt(sandbox, sha, "none")
				const res = yield* runCommand(
					"git",
					["push", "-q", "hub", `${sha}:refs/heads/main`],
					sandbox.laneDir,
					sandbox.env
				)
				assert.equal(res.exitCode, 0, `gated git push should pass: ${res.stderr}`)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sha)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), sha)
				return
			}
			case "gated commit via jj git push accepted and forwarded": {
				const hasJj = yield* initColocatedJj(sandbox)
				if (!hasJj) {
					return
				}
				yield* mustRun(
					"jj",
					["--quiet", "new", sandbox.rootSha, "-m", "test: gated jj fixture change"],
					sandbox.laneDir,
					sandbox.env
				)
				yield* fs.writeFileString(
					joinPath(sandbox.laneDir, "compiler/test/plan/fixtures/sample.desc"),
					"fixture-jj-gated\n"
				)
				yield* mustRun(
					"jj",
					["--quiet", "bookmark", "set", "main", "-r", "@", "--allow-backwards"],
					sandbox.laneDir,
					sandbox.env
				)
				const jjc = yield* mustRun(
					"jj",
					["--quiet", "log", "-r", "@", "--no-graph", "-T", "commit_id"],
					sandbox.laneDir,
					sandbox.env
				)
				yield* writeReceipt(sandbox, jjc, "none")
				const res = yield* runCommand(
					"jj",
					["git", "push", "--remote", "hub", "-b", "main"],
					sandbox.laneDir,
					sandbox.env
				)
				assert.equal(res.exitCode, 0, `gated jj git push should pass: ${res.stderr}`)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), jjc)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), jjc)
				return
			}
			case "rewind with receipt refused": {
				const first = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-fwd",
					"test: move forward"
				)
				yield* writeReceipt(sandbox, first, "none")
				yield* mustRun(
					"git",
					["push", "-q", "hub", `${first}:refs/heads/main`],
					sandbox.laneDir,
					sandbox.env
				)
				yield* writeReceipt(sandbox, sandbox.rootSha, "none")
				const res = yield* runCommand(
					"git",
					["push", "-q", "--force", "hub", `${sandbox.rootSha}:refs/heads/main`],
					sandbox.laneDir,
					sandbox.env
				)
				assert.ok(res.exitCode !== 0, "forced rewind of main must be refused even with receipt")
				assert.ok(Str.includes("no fast-forward")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), first)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), first)
				return
			}
			case "gated compiler/src without Neon-review refused": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/src/Main.idr",
					"module Main -- no review",
					"fix(compiler): no trailer"
				)
				yield* writeReceipt(sandbox, sha, "none")
				const res = yield* runCommand(
					"git",
					["push", "-q", "hub", `${sha}:refs/heads/main`],
					sandbox.laneDir,
					sandbox.env
				)
				assert.ok(res.exitCode !== 0, "hub door must refuse compiler/src without Neon-review")
				assert.ok(Str.includes("Neon-review")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				return
			}
			case "gated multi-commit cohesive slice sharing review.md accepted": {
				yield* commitFile(
					sandbox,
					"compiler/src/Main.idr",
					"module Main -- slice",
					"feat(slice): compiler change\n\nNeon-review: slice-ok/review.md"
				)
				const tip = yield* commitFile(
					sandbox,
					"packages/text/src/text.ts",
					"export const x = 2",
					"feat(slice): text change\n\nNeon-review: slice-ok/review.md"
				)
				yield* writeReceipt(sandbox, tip, "none")
				const res = yield* runCommand(
					"git",
					["push", "-q", "hub", `${tip}:refs/heads/main`],
					sandbox.laneDir,
					sandbox.env
				)
				assert.equal(res.exitCode, 0, `gated cohesive slice should pass hub door: ${res.stderr}`)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), tip)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), tip)
				return
			}
			case "gated commit with empty message refused": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-empty-msg",
					"test: initial"
				)
				const tree = yield* writeReceipt(sandbox, sha, "none")
				const emptyCommit = yield* mustRun(
					"git",
					["commit-tree", tree, "-p", sandbox.rootSha, "-m", ""],
					sandbox.laneDir,
					sandbox.env
				)
				const res = yield* runCommand(
					"git",
					["push", "-q", "hub", `${emptyCommit}:refs/heads/main`],
					sandbox.laneDir,
					sandbox.env
				)
				assert.ok(res.exitCode !== 0, "hub door must refuse gated commit reworded to empty message")
				assert.ok(Str.includes("empty message")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				return
			}
			case "gated commit with jjconflict path refused": {
				const sha = yield* commitFile(
					sandbox,
					".jjconflict-side-0/a.txt",
					"conflict",
					"test: accidental conflict side"
				)
				yield* writeReceipt(sandbox, sha, "none")
				const res = yield* runCommand(
					"git",
					["push", "-q", "hub", `${sha}:refs/heads/main`],
					sandbox.laneDir,
					sandbox.env
				)
				assert.ok(res.exitCode !== 0, "hub door must refuse jjconflict path even with receipt")
				assert.ok(Str.includes(".jjconflict")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				return
			}
			case "gated commit with dropped receipt-pinned Undoes refused": {
				const withUndoes = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-undoes",
					`test: undo root\n\nUndoes: ${sandbox.rootSha}`
				)
				const tree = yield* writeReceipt(sandbox, withUndoes, sandbox.rootSha)
				const stripped = yield* mustRun(
					"git",
					["commit-tree", tree, "-p", sandbox.rootSha, "-m", "test: dropped undoes"],
					sandbox.laneDir,
					sandbox.env
				)
				const res = yield* runCommand(
					"git",
					["push", "-q", "hub", `${stripped}:refs/heads/main`],
					sandbox.laneDir,
					sandbox.env
				)
				assert.ok(res.exitCode !== 0, "hub door must refuse dropped receipt-pinned Undoes trailer")
				assert.ok(Str.includes("Undoes")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				return
			}
			case "ungated wip branch passes hub without touching origin": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-wip",
					"wip: scratch commit"
				)
				const res = yield* runCommand(
					"git",
					["push", "-q", "hub", `${sha}:refs/heads/wip/probe`],
					sandbox.laneDir,
					sandbox.env
				)
				assert.equal(res.exitCode, 0, `wip branch push to hub should pass: ${res.stderr}`)
				const hubWip = yield* mustRun(
					"git",
					["--git-dir", sandbox.hubDir, "rev-parse", "refs/heads/wip/probe"],
					sandbox.work,
					sandbox.env
				)
				assert.equal(hubWip, sha)
				const originWip = yield* runCommand(
					"git",
					["--git-dir", sandbox.originDir, "rev-parse", "--verify", "-q", "refs/heads/wip/probe"],
					sandbox.work,
					sandbox.env
				)
				assert.ok(originWip.exitCode !== 0, "wip branch must stay off origin")
				return
			}
		}
	}).pipe(Effect.orDie)
