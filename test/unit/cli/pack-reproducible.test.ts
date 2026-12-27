/**
 * Repeatability of the standalone engine pack (`compiler/test/pack-standalone.sh`): two consecutive `--build-only`
 * runs of the same verified `grizzle-compile.ss` from one checkout on one host produce byte-identical artifacts across
 * every packed file (`grizzle-compile`, `grizzle-compile.so`, `petite.boot`, `scheme.boot`), identical execute bits,
 * and identical canonical `engine.json` manifest text (`artifactDigest` + `manifestText`).
 *
 * Scope: proves repeatability across consecutive builds of one checkout on one host (not cross-machine or cross-path
 * reproducibility).
 *
 * Oracle: SHA-256 equality of all four emitted files, file modes, and canonical `engine.json` manifest text across two
 * consecutive `--build-only` runs.
 */

import { Sha256 } from "@bjornpagen/grizzle-text/digest"
import {
	type ArtifactFile,
	artifactDigest,
	isEngineDigest,
	manifestText,
	targetOf
} from "@bjornpagen/grizzle-text/engine-manifest"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

const packedFiles = ["grizzle-compile", "grizzle-compile.so", "petite.boot", "scheme.boot"] as const

/**
 * The CPU two standalone builds of `grizzle-compile.ss` (each ~45 s CPU for Chez Scheme `compile-program` over the
 * ~8.6 MB generated Scheme + C link + smoke tests, plus cached restore on a fresh kill tree) may take: bounded at ~2.5x
 * observed (~90 s CPU) so loaded gate and kill runs never hit the 60 s default case deadline.
 *
 * @limitKind measured
 * @owner standalone engine pack reproducibility test (test/unit/cli)
 * @unit milliseconds of CPU
 * @scope two `pack-standalone.sh --build-only` runs plus SHA-256 and manifest comparison
 * @evidence /nvme/var/tmp/ws9-successor/oc-fix3/decimal-5/logs/02b-green-pack-repro-test-and-kills.log (44.3 s CPU per build)
 * @observed 2026-12-27 19:59 UTC
 * @environment metis-box, AWS Graviton Neoverse-V3, Linux arm64, Chez Scheme 10.4.1
 * @workload two standalone builds of grizzle-compile.ss
 * @result ~45 s CPU per build (~90 s for two builds)
 * @decision 240 s (about 2.6x two builds)
 * @revalidate if grizzle-compile.ss grows substantially or Chez Scheme compiler version changes
 */
const packReproDeadlineMillis = 240_000

const sha256Of = (bytes: Uint8Array): string => Sha256.toHex(Sha256.ofBytes(bytes))

const identityField = "engine_identity="

const buildStandalone = (checkoutRoot: string, outDir: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const child = yield* Effect.orDie(
				spawner.spawn(
					ChildProcess.make(
						`${checkoutRoot}/compiler/test/pack-standalone.sh`,
						["--allow-dirty", "--build-only", outDir],
						{ cwd: checkoutRoot }
					)
				)
			)
			const [out, err, status] = yield* Effect.orDie(
				Effect.all(
					[
						child.stdout.pipe(Stream.decodeText, Stream.mkString),
						child.stderr.pipe(Stream.decodeText, Stream.mkString),
						child.exitStatus
					],
					{ concurrency: "unbounded" }
				)
			)
			assert.ok(
				status._tag === "Exited" && status.code === 0,
				`pack-standalone.sh --build-only failed: ${out}\n${err}`
			)
			const identity = Option.match(
				Arr.findFirst(
					Arr.flatMap(Str.split("\n")(out), (line) => Str.split(" ")(line)),
					(word) => Str.startsWith(identityField)(word)
				),
				{ onNone: () => "", onSome: (word) => Str.slice(identityField.length)(word) }
			)
			assert.ok(
				isEngineDigest(identity),
				`pack-standalone.sh --build-only states no engine_identity: ${out}`
			)
			return identity
		})
	)

const readArtifactFiles = (dir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const files: Array<ArtifactFile> = []
		for (const name of packedFiles) {
			const filePath = `${dir}/${name}`
			const [bytes, info] = yield* Effect.orDie(
				Effect.all([fs.readFile(filePath), fs.stat(filePath)])
			)
			files.push({
				path: name,
				executable: (info.mode & 0o111) !== 0,
				bytes
			})
		}
		return files
	})

const reproCases = [
	"two packs of one checkout emit identical files and engine.json manifest"
] as const
type ReproCase = (typeof reproCases)[number]

export const standaloneEnginePackIsRepeatableInOneCheckout = property.exhaust(
	finite((source) => source.draw(element(reproCases))),
	{
		needs: { checkout: Checkout.dir, dir: Scratch.dir },
		caseDeadline: packReproDeadlineMillis,
		situations: [...reproCases] satisfies ReadonlyArray<Reached<ReproCase>>,
		check:
			({ checkout, dir }, c: Case<ReproCase>) =>
			(which) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const scratch = yield* dir
						const fs = yield* FileSystem.FileSystem
						const host = targetOf(process.platform, process.arch)
						assert.equal(host.kind, "target", "supported host target")
						if (host.kind !== "target") {
							return
						}
						const outA = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ directory: scratch, prefix: "pack-a-" })
						)
						const outB = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ directory: scratch, prefix: "pack-b-" })
						)
						const identityA = yield* buildStandalone(checkoutRoot, outA)
						const identityB = yield* buildStandalone(checkoutRoot, outB)
						const filesA = yield* readArtifactFiles(outA)
						const filesB = yield* readArtifactFiles(outB)
						for (let i = 0; i < packedFiles.length; i++) {
							const a = filesA[i] ?? assert.fail("artifact A")
							const b = filesB[i] ?? assert.fail("artifact B")
							assert.equal(a.executable, b.executable, `${a.path}: execute bit matches`)
							assert.equal(
								sha256Of(a.bytes),
								sha256Of(b.bytes),
								`${a.path} must be byte-identical across consecutive standalone builds`
							)
						}
						const manifestA = manifestText({
							format: "grizzle.engine.manifest",
							version: 2,
							target: host.target,
							entry: "grizzle-compile",
							digest: artifactDigest(host.target, "grizzle-compile", identityA, filesA),
							identity: identityA
						})
						const manifestB = manifestText({
							format: "grizzle.engine.manifest",
							version: 2,
							target: host.target,
							entry: "grizzle-compile",
							digest: artifactDigest(host.target, "grizzle-compile", identityB, filesB),
							identity: identityB
						})
						assert.equal(
							manifestA,
							manifestB,
							"canonical engine.json manifest text must be identical across two packs of one checkout"
						)
						c.note(which)
					})
				),
		oracle: {
			kind: "specification",
			name: "SHA-256 equality of all four files, execute bits, and canonical engine.json manifest text across two packs of one checkout"
		},
		box: "two consecutive standalone builds of the same verified grizzle-compile.ss in one checkout",
		kept: [],
		kills: [
			{
				file: "compiler/test/pack-standalone.sh",
				original: "open(so_path, 'wb').write(data.replace(needle, replacement))",
				replacement: "open(so_path, 'wb').write(data)",
				why: "Leaving Chez Scheme's random program UID unpinned makes consecutive standalone builds emit different grizzle-compile.so digests and engine.json manifests."
			}
		]
	}
)
