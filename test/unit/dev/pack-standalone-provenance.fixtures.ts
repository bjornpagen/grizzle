/**
 * Isolated temporary git repositories for exercising `compiler/test/pack-standalone.sh` provenance
 * enforcement: clean verified builds, auto-rebuild, and every refusal mode (missing stamp,
 * malformed stamp, mutated `.ss` bytes, mutated `.idr` source, mutated `standalone-chez.c`, dirty
 * `compiler/` tracked edit or untracked `.idr`, mismatched `--pack-repo`, and post-rebuild mismatch).
 */

import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import { element } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Stream, String as Str } from "effect"
import { ChildProcess } from "effect/process"
import { joinPath } from "#test/support/files.ts"

/** Every provenance scenario `compiler/test/pack-standalone.sh` must admit or refuse. */
export type ProvenanceScenario =
	| "clean matching stamp"
	| "missing stamp under --no-rebuild"
	| "missing stamp under --source-ss"
	| "malformed stamp"
	| "mutated .ss bytes"
	| "mutated .idr source under --no-rebuild"
	| "mutated standalone-chez.c under --no-rebuild"
	| "dirty compiler tracked edit"
	| "dirty compiler untracked .idr"
	| "mismatched --pack-repo"
	| "auto-rebuild on missing stamp"
	| "auto-rebuild still mismatched"

/** The closed roster of provenance scenarios exhausted by the property. */
export const provenanceScenarios: Gen<ProvenanceScenario> = (s) =>
	s.draw(
		element([
			"clean matching stamp",
			"missing stamp under --no-rebuild",
			"missing stamp under --source-ss",
			"malformed stamp",
			"mutated .ss bytes",
			"mutated .idr source under --no-rebuild",
			"mutated standalone-chez.c under --no-rebuild",
			"dirty compiler tracked edit",
			"dirty compiler untracked .idr",
			"mismatched --pack-repo",
			"auto-rebuild on missing stamp",
			"auto-rebuild still mismatched"
		] as const)
	)

/** Minimal Chez Scheme program answering the two standalone smoke requests (`GZ0001`, `GZ0002`). */
const stubSchemeSource = `#!/usr/bin/env scheme
(import (chezscheme))
(load-shared-object "libidris2_support.so")
(let ([line (get-line (current-input-port))])
  (if (equal? line "x")
      (display "{\\"answer\\":{\\"code\\":\\"GZ0001\\",\\"kind\\":\\"unreadable\\"},\\"format\\":\\"grizzle.engine.answer\\",\\"version\\":2}\\n")
      (display "{\\"answer\\":{\\"code\\":\\"GZ0002\\",\\"kind\\":\\"unreadable\\"},\\"format\\":\\"grizzle.engine.answer\\",\\"version\\":2}\\n")))
`

/** Stub `compiler/test/engine.sh` producing the stub `.ss` and either a fresh or stale `.stamp`. */
const stubEngineScript = `#!/usr/bin/env bash
set -euo pipefail
compiler=$(cd "$(dirname "\${BASH_SOURCE[0]}")/.." && pwd -P)
repo=$(cd "$compiler/.." && pwd -P)
source "$compiler/test/snapshot.sh"
libdir=$("$compiler/test/idris2.sh" --libdir)
tc=$(dirname "$(dirname "$libdir")")
bid=$(toolchain_build_id "$tc")
ss="$compiler/build/exec/grizzle-compile_app/grizzle-compile.ss"
mkdir -p "$(dirname "$ss")"
cat > "$ss" <<'SCHEME'
${stubSchemeSource}SCHEME
if [ "\${STUB_ENGINE_MODE:-fresh}" = "stale" ]; then
	printf 'source_key=%064d\\nss_sha256=%s\\ngit_head=%s\\n' 0 "$(sha256sum "$ss" | cut -c1-64)" "$(git_head_of "$repo")" > "\${ss}.stamp"
else
	write_engine_stamp "$compiler" "$ss" "$bid" "$repo"
fi
`

/** Captured result of running a child process to exit. */
interface RunResult {
	readonly exitCode: number
	readonly stdout: string
	readonly stderr: string
}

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

/** Copies the compiler scripts and initializes a clean temporary git repo at `dir`. */
const initTempRepo = (checkout: string, dir: string, mainBody: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs.makeDirectory(joinPath(dir, "compiler/src"), { recursive: true })
		yield* fs.makeDirectory(joinPath(dir, "compiler/tools"), { recursive: true })
		yield* fs.makeDirectory(joinPath(dir, "compiler/test"), { recursive: true })
		yield* fs.writeFileString(
			joinPath(dir, "compiler/grizzle.ipkg"),
			'package grizzle\nopts = "--total"\nsourcedir = "src"\nmodules = Main\nmain = Main\nexecutable = grizzle-compile\n'
		)
		yield* fs.writeFileString(joinPath(dir, "compiler/src/Main.idr"), `${mainBody}\n`)
		yield* fs.copyFile(
			joinPath(checkout, "compiler/tools/standalone-chez.c"),
			joinPath(dir, "compiler/tools/standalone-chez.c")
		)
		yield* fs.copyFile(
			joinPath(checkout, "compiler/test/snapshot.sh"),
			joinPath(dir, "compiler/test/snapshot.sh")
		)
		yield* fs.copyFile(
			joinPath(checkout, "compiler/test/idris2.sh"),
			joinPath(dir, "compiler/test/idris2.sh")
		)
		yield* fs.copyFile(
			joinPath(checkout, "compiler/test/pack-standalone.sh"),
			joinPath(dir, "compiler/test/pack-standalone.sh")
		)
		yield* fs.writeFileString(joinPath(dir, "compiler/test/engine.sh"), stubEngineScript)
		yield* fs.chmod(joinPath(dir, "compiler/tools/standalone-chez.c"), 0o644)
		yield* fs.chmod(joinPath(dir, "compiler/test/snapshot.sh"), 0o644)
		yield* fs.chmod(joinPath(dir, "compiler/test/idris2.sh"), 0o755)
		yield* fs.chmod(joinPath(dir, "compiler/test/pack-standalone.sh"), 0o755)
		yield* fs.chmod(joinPath(dir, "compiler/test/engine.sh"), 0o755)
		yield* fs.writeFileString(
			joinPath(dir, ".gitignore"),
			"compiler/**/build/\npackages/engine/targets/\n"
		)
		yield* mustRun("git", ["init", "-q"], dir, {})
		yield* mustRun("git", ["add", "-A"], dir, {})
		yield* mustRun(
			"git",
			["-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-qm", "init"],
			dir,
			{}
		)
		return yield* mustRun("git", ["rev-parse", "HEAD"], dir, {})
	})

/** Computes `source_key` and writes the stub `.ss` and its `.stamp` inside `repoDir`. */
const seedStampedArtifact = (repoDir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const ssPath = joinPath(repoDir, "compiler/build/exec/grizzle-compile_app/grizzle-compile.ss")
		yield* fs.makeDirectory(joinPath(repoDir, "compiler/build/exec/grizzle-compile_app"), {
			recursive: true
		})
		yield* fs.writeFileString(ssPath, stubSchemeSource)
		const sourceKey = yield* mustRun(
			"bash",
			[
				"-euo",
				"pipefail",
				"-c",
				Arr.join(
					[
						'source "$1/compiler/test/snapshot.sh"',
						'libdir=$("$1/compiler/test/idris2.sh" --libdir)',
						'tc=$(dirname "$(dirname "$libdir")")',
						'bid=$(toolchain_build_id "$tc")',
						'write_engine_stamp "$1/compiler" "$2" "$bid" "$1"',
						'engine_source_key "$1/compiler" "$bid"'
					],
					"\n"
				),
				"_",
				repoDir,
				ssPath
			],
			repoDir,
			{}
		)
		const ssHash = sha256(new TextEncoder().encode(stubSchemeSource)).toHex()
		return { ssPath, stampPath: `${ssPath}.stamp`, sourceKey, ssHash }
	})

/** Executes one provenance scenario against `checkout`'s `pack-standalone.sh` and asserts its outcome. */
export const runProvenanceScenario = (
	checkout: string,
	scenario: ProvenanceScenario,
	c: Case<ProvenanceScenario>
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const work = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-pack-prov-" })
		const repoDir = joinPath(work, "repo")
		const outDir = joinPath(work, "out")
		const packScript = joinPath(repoDir, "compiler/test/pack-standalone.sh")
		const head = yield* initTempRepo(checkout, repoDir, "module Main")
		const { ssPath, stampPath, sourceKey, ssHash } = yield* seedStampedArtifact(repoDir)
		c.note(scenario)

		switch (scenario) {
			case "clean matching stamp": {
				const res = yield* runCommand(
					"bash",
					[packScript, "--no-rebuild", "--build-only", outDir],
					repoDir,
					{}
				)
				assert.equal(res.exitCode, 0, `expected exit 0, stderr: ${res.stderr}`)
				const expectedLine = `verified source_key=${sourceKey} ss_sha256=${ssHash} head=${head}`
				const lines = Str.split(res.stdout, "\n")
				assert.ok(
					Arr.contains(lines, expectedLine),
					`expected provenance line "${expectedLine}" in stdout:\n${res.stdout}`
				)
				return
			}
			case "missing stamp under --no-rebuild": {
				yield* fs.remove(stampPath)
				const res = yield* runCommand(
					"bash",
					[packScript, "--no-rebuild", "--build-only", outDir],
					repoDir,
					{}
				)
				assert.ok(res.exitCode !== 0, "missing stamp under --no-rebuild must refuse")
				assert.ok(Str.includes("missing provenance stamp")(res.stderr), res.stderr)
				assert.ok(Str.includes(`source_key=${sourceKey}`)(res.stderr), res.stderr)
				return
			}
			case "missing stamp under --source-ss": {
				yield* fs.remove(stampPath)
				const res = yield* runCommand(
					"bash",
					[packScript, "--source-ss", ssPath, "--build-only", outDir],
					repoDir,
					{}
				)
				assert.ok(res.exitCode !== 0, "missing stamp under --source-ss must refuse")
				assert.ok(Str.includes("missing provenance stamp")(res.stderr), res.stderr)
				return
			}
			case "malformed stamp": {
				yield* fs.writeFileString(
					stampPath,
					`source_key=not-hex\nss_sha256=${ssHash}\ngit_head=${head}\n`
				)
				const res = yield* runCommand(
					"bash",
					[packScript, "--no-rebuild", "--build-only", outDir],
					repoDir,
					{}
				)
				assert.ok(res.exitCode !== 0, "malformed stamp must refuse")
				assert.ok(Str.includes("malformed provenance stamp")(res.stderr), res.stderr)
				return
			}
			case "mutated .ss bytes": {
				yield* fs.writeFileString(ssPath, `${stubSchemeSource} `)
				const res = yield* runCommand(
					"bash",
					[packScript, "--no-rebuild", "--build-only", outDir],
					repoDir,
					{}
				)
				assert.ok(res.exitCode !== 0, "mutated .ss bytes must refuse")
				assert.ok(Str.includes(`expected ss_sha256=${ssHash}`)(res.stderr), res.stderr)
				return
			}
			case "mutated .idr source under --no-rebuild": {
				yield* fs.writeFileString(
					joinPath(repoDir, "compiler/src/Main.idr"),
					"module Main\n-- mutated\n"
				)
				const res = yield* runCommand(
					"bash",
					[packScript, "--no-rebuild", "--build-only", outDir],
					repoDir,
					{}
				)
				assert.ok(res.exitCode !== 0, "mutated .idr source under --no-rebuild must refuse")
				assert.ok(Str.includes("stale provenance stamp")(res.stderr), res.stderr)
				assert.ok(Str.includes(`found stamp source_key=${sourceKey}`)(res.stderr), res.stderr)
				return
			}
			case "mutated standalone-chez.c under --no-rebuild": {
				const original = yield* fs.readFileString(
					joinPath(repoDir, "compiler/tools/standalone-chez.c")
				)
				yield* fs.writeFileString(
					joinPath(repoDir, "compiler/tools/standalone-chez.c"),
					`${original}\n/* mutated */\n`
				)
				const res = yield* runCommand(
					"bash",
					[packScript, "--no-rebuild", "--build-only", outDir],
					repoDir,
					{}
				)
				assert.ok(res.exitCode !== 0, "mutated standalone-chez.c under --no-rebuild must refuse")
				assert.ok(Str.includes("stale provenance stamp")(res.stderr), res.stderr)
				return
			}
			case "dirty compiler tracked edit": {
				yield* fs.writeFileString(
					joinPath(repoDir, "compiler/src/Main.idr"),
					"module Main\n-- dirty\n"
				)
				const res = yield* runCommand("bash", [packScript, "--no-rebuild"], repoDir, {})
				assert.ok(
					res.exitCode !== 0,
					"dirty tracked compiler/ edit must refuse without --allow-dirty"
				)
				assert.ok(Str.includes("dirty compiler/ tree")(res.stderr), res.stderr)
				return
			}
			case "dirty compiler untracked .idr": {
				yield* fs.writeFileString(joinPath(repoDir, "compiler/src/Stray.idr"), "module Stray\n")
				const res = yield* runCommand("bash", [packScript, "--no-rebuild"], repoDir, {})
				assert.ok(
					res.exitCode !== 0,
					"dirty untracked .idr in compiler/ must refuse without --allow-dirty"
				)
				assert.ok(Str.includes("dirty compiler/ tree")(res.stderr), res.stderr)
				return
			}
			case "mismatched --pack-repo": {
				const otherRepo = joinPath(work, "other-repo")
				yield* initTempRepo(checkout, otherRepo, "module Main\n-- divergent")
				const res = yield* runCommand(
					"bash",
					[packScript, "--no-rebuild", "--pack-repo", otherRepo, "--build-only", outDir],
					repoDir,
					{}
				)
				assert.ok(res.exitCode !== 0, "mismatched --pack-repo must refuse")
				assert.ok(Str.includes("compiler sources diverge")(res.stderr), res.stderr)
				return
			}
			case "auto-rebuild on missing stamp": {
				yield* fs.remove(stampPath)
				const res = yield* runCommand("bash", [packScript, "--build-only", outDir], repoDir, {
					STUB_ENGINE_MODE: "fresh"
				})
				assert.equal(res.exitCode, 0, `expected auto-rebuild to succeed, stderr: ${res.stderr}`)
				const expectedLine = `verified source_key=${sourceKey} ss_sha256=${ssHash} head=${head}`
				const lines = Str.split(res.stdout, "\n")
				assert.ok(
					Arr.contains(lines, expectedLine),
					`expected provenance line "${expectedLine}" in stdout:\n${res.stdout}`
				)
				return
			}
			case "auto-rebuild still mismatched": {
				yield* fs.remove(stampPath)
				const res = yield* runCommand("bash", [packScript, "--build-only", outDir], repoDir, {
					STUB_ENGINE_MODE: "stale"
				})
				assert.ok(res.exitCode !== 0, "post-rebuild stamp mismatch must refuse")
				assert.ok(
					Str.includes("provenance verification failed after rebuild")(res.stderr),
					res.stderr
				)
				return
			}
		}
	}).pipe(Effect.orDie)
