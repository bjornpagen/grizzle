/**
 * Isolated temporary git repositories for exercising `scripts/land-push.sh` and
 * `scripts/land-policy.sh`: narrowed Q6.1 Neon-review trigger (`compiler/test/` exempt,
 * `compiler/src/`, `compiler/grizzle.ipkg` and `packages/<pkg>/src/` enforced), multi-commit
 * cohesive slice sharing one answered `review.md`, unanswered review refusal, conflict-side path
 * refusal, invalid `Undoes:` trailer refusal, tree-keyed receipt emission, and door-enabled vs
 * mirror hub push routing.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import { element } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Stream, String as Str } from "effect"
import { ChildProcess } from "effect/process"
import { joinPath } from "#test/support/files.ts"

/** Every landing scenario `scripts/land-push.sh` and `scripts/land-policy.sh` must admit or refuse. */
export type LandPushScenario =
	| "compiler/test-only passes without Neon-review"
	| "compiler/src refuses without Neon-review"
	| "compiler/grizzle.ipkg refuses without Neon-review"
	| "packages/src refuses without Neon-review"
	| "multi-commit cohesive slice shares one review.md"
	| "multi-commit slice refuses unreviewed commit"
	| "unanswered review.md refuses"
	| "mirror hub writes receipt and pushes hub then origin"
	| "door hub writes receipt and pushes hub only"
	| "door hub self-bootstraps from hub"
	| "jjconflict path refuses before receipt"
	| "invalid Undoes trailer refuses before receipt"

/** The closed roster of landing scenarios exhausted by the property. */
export const landPushScenarios: Gen<LandPushScenario> = (s) =>
	s.draw(
		element([
			"compiler/test-only passes without Neon-review",
			"compiler/src refuses without Neon-review",
			"compiler/grizzle.ipkg refuses without Neon-review",
			"packages/src refuses without Neon-review",
			"multi-commit cohesive slice shares one review.md",
			"multi-commit slice refuses unreviewed commit",
			"unanswered review.md refuses",
			"mirror hub writes receipt and pushes hub then origin",
			"door hub writes receipt and pushes hub only",
			"door hub self-bootstraps from hub",
			"jjconflict path refuses before receipt",
			"invalid Undoes trailer refuses before receipt"
		] as const)
	)

/** Captured result of running a child process to exit. */
interface RunResult {
	readonly exitCode: number
	readonly stdout: string
	readonly stderr: string
}

/** Isolated sandbox directories and git environment for one landing scenario. */
interface Sandbox {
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

/** Minimal pre-receive hook mirroring metis-box's hub-door hook for door-enabled landing tests. */
const doorHookScript = `#!/bin/sh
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
	door=$(mktemp -d "\${TMPDIR:-/tmp}/test-door.XXXXXX")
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

/** Writes `content` to `relPath` inside `sandbox.laneDir`, commits it with `message`, and returns its SHA. */
const commitFile = (sandbox: Sandbox, relPath: string, content: string, message: string) =>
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

/** Initializes bare `origin`, bare `hub`, and a lane workspace holding `checkout`'s landing scripts. */
const initSandbox = (checkout: string, work: string, enableDoor: boolean) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const home = joinPath(work, "home")
		const receipts = joinPath(home, ".cache/grizzle/gate-receipts")
		const research = joinPath(home, ".cache/grizzle/research")
		const originDir = joinPath(work, "origin.git")
		const hubDir = joinPath(work, "hub.git")
		const laneDir = joinPath(work, "lane")
		const hooksDir = joinPath(work, "hooks")
		const env: Readonly<Record<string, string>> = {
			BASH_ENV: "",
			GIT_CONFIG_GLOBAL: "/dev/null",
			GIT_CONFIG_NOSYSTEM: "1",
			GRIZZLE_GATE_RECEIPTS: "",
			HOME: home,
			XDG_CACHE_HOME: joinPath(home, ".cache")
		}
		yield* fs.makeDirectory(receipts, { recursive: true })
		yield* fs.makeDirectory(research, { recursive: true })
		yield* fs.makeDirectory(joinPath(laneDir, "scripts"), { recursive: true })
		yield* fs.makeDirectory(joinPath(laneDir, "node_modules/.bin"), { recursive: true })
		yield* fs.makeDirectory(joinPath(laneDir, "compiler/src"), { recursive: true })
		yield* fs.makeDirectory(joinPath(laneDir, "compiler/test/plan/fixtures"), { recursive: true })
		yield* fs.makeDirectory(joinPath(laneDir, "packages/text/src"), { recursive: true })
		yield* fs.copyFile(
			joinPath(checkout, "scripts/land-push.sh"),
			joinPath(laneDir, "scripts/land-push.sh")
		)
		yield* fs.copyFile(joinPath(checkout, "scripts/tree.sh"), joinPath(laneDir, "scripts/tree.sh"))
		yield* fs.copyFile(
			joinPath(checkout, "scripts/land-policy.sh"),
			joinPath(laneDir, "scripts/land-policy.sh")
		)
		yield* fs.copyFile(
			joinPath(checkout, "scripts/hub-door.sh"),
			joinPath(laneDir, "scripts/hub-door.sh")
		)
		yield* fs.chmod(joinPath(laneDir, "scripts/land-push.sh"), 0o755)
		yield* fs.chmod(joinPath(laneDir, "scripts/hub-door.sh"), 0o755)
		yield* fs.writeFileString(
			joinPath(laneDir, "node_modules/.bin/toolchain-turbo"),
			"#!/bin/sh\nexit 0\n"
		)
		yield* fs.writeFileString(
			joinPath(laneDir, "node_modules/.bin/toolchain-test"),
			"#!/bin/sh\nexit 0\n"
		)
		yield* fs.chmod(joinPath(laneDir, "node_modules/.bin/toolchain-turbo"), 0o755)
		yield* fs.chmod(joinPath(laneDir, "node_modules/.bin/toolchain-test"), 0o755)
		yield* fs.writeFileString(joinPath(laneDir, ".gitignore"), "node_modules/\n")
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
		yield* mustRun("git", ["remote", "add", "origin", originDir], laneDir, env)
		yield* mustRun("git", ["remote", "add", "hub", hubDir], laneDir, env)
		yield* mustRun("git", ["add", "-A"], laneDir, env)
		yield* mustRun("git", ["commit", "-qm", "root"], laneDir, env)
		const rootSha = yield* mustRun("git", ["rev-parse", "HEAD"], laneDir, env)
		yield* mustRun("git", ["push", "-q", "origin", `${rootSha}:refs/heads/main`], laneDir, env)
		yield* mustRun("git", ["push", "-q", "hub", `${rootSha}:refs/heads/main`], laneDir, env)

		if (enableDoor) {
			yield* fs.makeDirectory(hooksDir, { recursive: true })
			yield* fs.writeFileString(joinPath(hooksDir, "pre-receive"), doorHookScript)
			yield* fs.chmod(joinPath(hooksDir, "pre-receive"), 0o755)
			yield* mustRun("git", ["--git-dir", hubDir, "config", "core.hooksPath", hooksDir], work, env)
			yield* mustRun("git", ["--git-dir", hubDir, "config", "metis-box.door", "true"], work, env)
			yield* mustRun("git", ["config", "remote.origin.pushurl", "no-push"], laneDir, env)
		}

		yield* fs.makeDirectory(joinPath(research, "slice-ok"), { recursive: true })
		yield* fs.writeFileString(
			joinPath(research, "slice-ok/review.md"),
			"Cohesive slice review: clean.\n"
		)
		yield* fs.writeFileString(
			joinPath(research, "slice-ok/call.log"),
			`${joinPath(research, "slice-ok")} stop 32 0.01\n`
		)
		yield* fs.makeDirectory(joinPath(research, "slice-bad"), { recursive: true })
		yield* fs.writeFileString(joinPath(research, "slice-bad/review.md"), "Incomplete.\n")
		yield* fs.writeFileString(
			joinPath(research, "slice-bad/call.log"),
			`${joinPath(research, "slice-bad")} length 12 0.01\n`
		)

		const sandbox: Sandbox = {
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

/** Runs `scripts/land-push.sh <sha>` inside `sandbox.laneDir`. */
const runLandPush = (sandbox: Sandbox, sha: string) =>
	runCommand("bash", ["scripts/land-push.sh", sha], sandbox.laneDir, {
		...sandbox.env,
		GRIZZLE_LAND_PUSH_SELF: "main"
	})

/** Reads `refs/heads/main` of a bare repository. */
const mainOf = (repoDir: string, sandbox: Sandbox) =>
	mustRun("git", ["--git-dir", repoDir, "rev-parse", "refs/heads/main"], sandbox.work, sandbox.env)

/** Returns the tree hash of `commit` in `sandbox.laneDir`. */
const treeOf = (commit: string, sandbox: Sandbox) =>
	mustRun("git", ["rev-parse", `${commit}^{tree}`], sandbox.laneDir, sandbox.env)

/** Executes one landing scenario against `checkout`'s `scripts/land-push.sh` and asserts its outcome. */
export const runLandPushScenario = (
	checkout: string,
	scenario: LandPushScenario,
	c: Case<LandPushScenario>
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const work = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-land-push-" })
		const enableDoor =
			scenario === "door hub writes receipt and pushes hub only" ||
			scenario === "door hub self-bootstraps from hub"
		const sandbox = yield* initSandbox(checkout, work, enableDoor)
		c.note(scenario)

		switch (scenario) {
			case "compiler/test-only passes without Neon-review": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-1",
					"test(plan): update fixture only"
				)
				const res = yield* runLandPush(sandbox, sha)
				assert.equal(res.exitCode, 0, `compiler/test/-only commit should land: ${res.stderr}`)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sha)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), sha)
				return
			}
			case "compiler/src refuses without Neon-review": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/src/Main.idr",
					"module Main -- v2",
					"fix(compiler): edit without trailer"
				)
				const res = yield* runLandPush(sandbox, sha)
				assert.ok(res.exitCode !== 0, "compiler/src/ commit without Neon-review must refuse")
				assert.ok(Str.includes("Neon-review")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				return
			}
			case "compiler/grizzle.ipkg refuses without Neon-review": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/grizzle.ipkg",
					"package grizzle -- v2",
					"chore(compiler): edit ipkg without trailer"
				)
				const res = yield* runLandPush(sandbox, sha)
				assert.ok(
					res.exitCode !== 0,
					"compiler/grizzle.ipkg commit without Neon-review must refuse"
				)
				assert.ok(Str.includes("Neon-review")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				return
			}
			case "packages/src refuses without Neon-review": {
				const sha = yield* commitFile(
					sandbox,
					"packages/text/src/text.ts",
					"export const x = 2",
					"fix(text): edit without trailer"
				)
				const res = yield* runLandPush(sandbox, sha)
				assert.ok(res.exitCode !== 0, "packages/*/src/ commit without Neon-review must refuse")
				assert.ok(Str.includes("Neon-review")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				return
			}
			case "multi-commit cohesive slice shares one review.md": {
				yield* commitFile(
					sandbox,
					"compiler/src/Main.idr",
					"module Main -- slice",
					"feat(slice): compiler change\n\nNeon-review: slice-ok/review.md"
				)
				const tip = yield* commitFile(
					sandbox,
					"packages/text/src/text.ts",
					"export const x = 3",
					"feat(slice): text change\n\nNeon-review: slice-ok/review.md"
				)
				const res = yield* runLandPush(sandbox, tip)
				assert.equal(
					res.exitCode,
					0,
					`cohesive slice sharing one review.md should land: ${res.stderr}`
				)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), tip)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), tip)
				const tree = yield* treeOf(tip, sandbox)
				const receiptExists = yield* fs.exists(joinPath(sandbox.receipts, tree))
				assert.ok(receiptExists, "landing must write a tree-keyed receipt")
				return
			}
			case "multi-commit slice refuses unreviewed commit": {
				yield* commitFile(
					sandbox,
					"compiler/src/Main.idr",
					"module Main -- gap",
					"feat(slice): compiler change missing trailer"
				)
				const tip = yield* commitFile(
					sandbox,
					"packages/text/src/text.ts",
					"export const x = 4",
					"feat(slice): text change\n\nNeon-review: slice-ok/review.md"
				)
				const res = yield* runLandPush(sandbox, tip)
				assert.ok(res.exitCode !== 0, "slice containing an unreviewed source commit must refuse")
				assert.ok(Str.includes("Neon-review")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				return
			}
			case "unanswered review.md refuses": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/src/Main.idr",
					"module Main -- badrev",
					"fix(compiler): bad review\n\nNeon-review: slice-bad/review.md"
				)
				const res = yield* runLandPush(sandbox, sha)
				assert.ok(res.exitCode !== 0, "unanswered Neon review must refuse")
				assert.ok(Str.includes("slice-bad/review.md")(res.stderr), res.stderr)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				return
			}
			case "mirror hub writes receipt and pushes hub then origin": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-mirror",
					"test(plan): mirror hub landing"
				)
				const res = yield* runLandPush(sandbox, sha)
				assert.equal(res.exitCode, 0, `mirror hub landing should succeed: ${res.stderr}`)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sha)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), sha)
				const tree = yield* treeOf(sha, sandbox)
				const receiptPath = joinPath(sandbox.receipts, tree)
				assert.ok(yield* fs.exists(receiptPath), "mirror landing must emit tree-keyed receipt")
				const receiptText = yield* fs.readFileString(receiptPath)
				assert.ok(Str.includes("rc=0 ")(receiptText), receiptText)
				return
			}
			case "door hub writes receipt and pushes hub only": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-door",
					"test(plan): door hub landing"
				)
				const res = yield* runLandPush(sandbox, sha)
				assert.equal(
					res.exitCode,
					0,
					`door hub landing should succeed through hub pre-receive without pushing origin directly: ${res.stderr}`
				)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sha)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), sha)
				const tree = yield* treeOf(sha, sandbox)
				assert.ok(
					yield* fs.exists(joinPath(sandbox.receipts, tree)),
					"door landing must emit tree-keyed receipt before pushing hub"
				)
				return
			}
			case "door hub self-bootstraps from hub": {
				yield* mustRun(
					"git",
					["remote", "set-url", "origin", joinPath(work, "unreachable-origin.git")],
					sandbox.laneDir,
					sandbox.env
				)
				const sha = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-bootstrap",
					"test(plan): door hub self-bootstrap"
				)
				const res = yield* runCommand("bash", ["scripts/land-push.sh", sha], sandbox.laneDir, {
					...sandbox.env,
					GRIZZLE_LAND_PUSH_SELF: ""
				})
				assert.equal(
					res.exitCode,
					0,
					`door hub self-bootstrap must fetch scripts from hub, not origin: ${res.stderr}`
				)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sha)
				assert.equal(yield* mainOf(sandbox.originDir, sandbox), sha)
				return
			}
			case "jjconflict path refuses before receipt": {
				const sha = yield* commitFile(
					sandbox,
					".jjconflict-side-0/file.txt",
					"conflict",
					"test: accidental conflict side"
				)
				const res = yield* runLandPush(sandbox, sha)
				assert.ok(res.exitCode !== 0, "jjconflict path must refuse")
				assert.ok(Str.includes(".jjconflict")(res.stderr), res.stderr)
				const tree = yield* treeOf(sha, sandbox)
				assert.ok(
					!(yield* fs.exists(joinPath(sandbox.receipts, tree))),
					"refused commit must write no receipt"
				)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				return
			}
			case "invalid Undoes trailer refuses before receipt": {
				const sha = yield* commitFile(
					sandbox,
					"compiler/test/plan/fixtures/sample.desc",
					"fixture-undoes-bad",
					"test(plan): invalid undoes\n\nUndoes: deadbeefdeadbeef"
				)
				const res = yield* runLandPush(sandbox, sha)
				assert.ok(res.exitCode !== 0, "invalid Undoes: trailer must refuse")
				assert.ok(Str.includes("Undoes")(res.stderr), res.stderr)
				const tree = yield* treeOf(sha, sandbox)
				assert.ok(
					!(yield* fs.exists(joinPath(sandbox.receipts, tree))),
					"refused commit must write no receipt"
				)
				assert.equal(yield* mainOf(sandbox.hubDir, sandbox), sandbox.rootSha)
				return
			}
		}
	}).pipe(Effect.orDie)
