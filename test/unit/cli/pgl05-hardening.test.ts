/**
 * PGL-05 CLI apply/generate/command/step/main hardening (03-cli-apply-safety-and-hardening.patch):
 *
 * 1. `retryPauseNanos` scales linearly by 5 ms per lock refusal up to 100 ms and never exceeds remaining budget.
 * 2. `isAdmin` rejects any `grizzle.admin` v3 record missing `internals`, valid `migrationLocks`, `lock.utility`,
 *    `retirement.lock.utility`, or any of the 26 required `AdminHistory` statements, and `adminOf` encodes `#`/`%`
 *    in project paths via `path.toFileUrl` while `statedOf` refuses non-array `snapshot.objects`.
 * 3. `parseCommand` (`migrate cross`) refuses non-NFC names in `root` and every cross flag (`GZ0903`, exit 2).
 * 4. `stepOf` catches throwing encoders and refuses non-`Encoded` return shapes (`StepUnloaded`, `GZ0932`, exit 2).
 * 5. `runCliWith` catches unexpected defects as single-line `EngineFault` (`GZ0920`, exit 70) rather than rejecting.
 * 6. `generate` checks `drift` before writing `besides` (no partial sibling package mutation on refusal) and detects
 *    dangling symlinks in both output paths and `grizzle.generated.json` (`Symlinked`, `GZ0914`).
 *
 * Oracle: the specification of packages/cli/src/{apply,command,generate,main,step}.ts.
 */

import { readCanonical, textOf } from "@bjornpagen/grizzle-engine/protocol"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, FileSystem, Predicate, String as Str } from "effect"
import { isAdmin, migrate, retryPauseNanos } from "#cli/apply.ts"
import { parseCommand } from "#cli/command.ts"
import { generate } from "#cli/generate.ts"
import { runCliWith } from "#cli/main.ts"
import { loadProject } from "#cli/project.ts"
import { stepOf } from "#cli/step.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"
import { engine, inScratch } from "#test/unit/cli/generate.fixtures.ts"

type PauseSituation = "expired" | "clamped by remaining" | "linear ramp" | "capped at 100 ms"

const remainingNanosGen: Gen<bigint> = weighted([
	[2, (source) => -BigInt(source.draw(int(0, 10_000_000)))],
	[3, (source) => BigInt(source.draw(int(1, 50_000_000)))],
	[4, (source) => BigInt(source.draw(int(50_000_001, 500_000_000)))],
	[2, (source) => BigInt(source.draw(int(1, 60))) * 1_000_000_000n]
])

const refusalsGen: Gen<number> = weighted([
	[1, (source) => -source.draw(int(1, 5))],
	[4, (source) => source.draw(int(0, 19))],
	[3, (source) => source.draw(int(20, 200))],
	[1, () => Number.MAX_SAFE_INTEGER]
])

const pauseCaseGen: Gen<Readonly<{ r1: number; r2: number; rem1: bigint; rem2: bigint }>> = (
	source
) => ({
	r1: source.draw(refusalsGen),
	r2: source.draw(refusalsGen),
	rem1: source.draw(remainingNanosGen),
	rem2: source.draw(remainingNanosGen)
})

const expectedPauseNanos = (refusals: number, remainingNanos: bigint): bigint => {
	if (remainingNanos <= 0n) {
		return 0n
	}
	const steps = refusals < 0 ? 1 : refusals + 1 < 20 ? refusals + 1 : 20
	const cap = BigInt(steps * 5) * 1_000_000n
	return cap < remainingNanos ? cap : remainingNanos
}

/** `retryPauseNanos` grows linearly 5..100 ms, clamps to remaining budget, and stays monotone. */
export const retryPauseIsBoundedScaledAndMonotone = property.explore(pauseCaseGen, {
	needs: {},
	situations: [
		"expired",
		"clamped by remaining",
		"linear ramp",
		"capped at 100 ms"
	] satisfies ReadonlyArray<Reached<PauseSituation>>,
	check:
		(_, c: Case<PauseSituation>) =>
		({ r1, r2, rem1, rem2 }) =>
			Effect.sync(() => {
				const got = retryPauseNanos(r1, rem1)
				const expected = expectedPauseNanos(r1, rem1)
				if (rem1 <= 0n) {
					c.note("expired")
				} else if (got === rem1 && rem1 < 100_000_000n) {
					c.note("clamped by remaining")
				} else if (got === 100_000_000n) {
					c.note("capped at 100 ms")
				} else {
					c.note("linear ramp")
				}
				assert.equal(got, expected, `r=${String(r1)}, rem=${String(rem1)}`)
				assert.ok(got >= 0n && got <= 100_000_000n, `pause in [0, 100ms]: ${String(got)}`)
				if (rem1 > 0n) {
					assert.ok(got <= rem1, `pause <= remaining: ${String(got)} <= ${String(rem1)}`)
				}
				const rLo = Math.min(r1, r2)
				const rHi = Math.max(r1, r2)
				assert.ok(retryPauseNanos(rLo, rem1) <= retryPauseNanos(rHi, rem1), "monotone in refusals")
				const remLo = rem1 < rem2 ? rem1 : rem2
				const remHi = rem1 < rem2 ? rem2 : rem1
				assert.ok(
					retryPauseNanos(r1, remLo) <= retryPauseNanos(r1, remHi),
					"monotone in remaining budget"
				)
			}),
	oracle: { kind: "specification", name: "packages/cli/src/apply.ts retryPauseNanos" },
	kept: [],
	kills: [
		{
			file: "packages/cli/src/apply.ts",
			original:
				"const steps =\n\t\trefusals < 0 ? 1 : refusals + 1 < retryPauseMaxSteps ? refusals + 1 : retryPauseMaxSteps",
			replacement: "const steps = refusals < 0 ? 1 : refusals + 1",
			why: "Dropping the retry pause cap would let backoff grow past 100 ms."
		},
		{
			file: "packages/cli/src/apply.ts",
			original: "return pauseNanos < remainingNanos ? pauseNanos : remainingNanos",
			replacement: "return pauseNanos",
			why: "Returning an unclamped pause can oversleep past --lock-wait."
		}
	]
})

const parseJsonObject = (text: string): Readonly<Record<string, unknown>> => {
	const parsed: unknown = JSON.parse(text)
	if (!Predicate.isObject(parsed)) {
		return assert.fail("expected JSON object fixture")
	}
	return { ...parsed }
}

const parseRecord = (text: string): Readonly<Record<string, unknown>> => {
	const parsed = readCanonical(text)
	if (parsed.kind === "malformed" || !Predicate.isObject(parsed.value)) {
		return assert.fail("expected canonical JSON object fixture")
	}
	return { ...parsed.value }
}

const loadValidHistory = Effect.map(
	fileText(joinPath(repoRoot, "test/fixtures/apply/history.json")),
	parseJsonObject
)

const adminMutations = [
	"valid",
	"missingInternals",
	"negativeMigrationLocks",
	"missingLockUtility",
	"missingRetirementLock",
	"corruptStatement",
	"missingLockCapacity",
	"missingConnectGrantable",
	"missingMembers",
	"missingOwnerForeign",
	"missingAdvanceStaging",
	"missingFormatUpgrade",
	"badFormatVersion"
] as const

const makeAdmin = (
	validHistory: Readonly<Record<string, unknown>>,
	mutation: (typeof adminMutations)[number]
): Record<string, unknown> => {
	const history: Record<string, unknown> = { ...validHistory }
	const admin: Record<string, unknown> = {
		format: "grizzle.admin",
		version: 4,
		root: "TimebackLists",
		internals: "__grizzle__TimebackLists",
		position: 0,
		history
	}
	switch (mutation) {
		case "valid":
			return admin
		case "missingInternals":
			Reflect.deleteProperty(admin, "internals")
			return admin
		case "negativeMigrationLocks":
			history["migrationLocks"] = -1
			return admin
		case "missingLockUtility":
			history["lock"] = {}
			return admin
		case "missingRetirementLock":
			history["retirement"] = {}
			return admin
		case "corruptStatement":
			history["applied"] = { name: "ok", text: 42 }
			return admin
		case "missingLockCapacity":
			Reflect.deleteProperty(history, "lockCapacity")
			return admin
		case "missingConnectGrantable":
			Reflect.deleteProperty(history, "connectGrantable")
			return admin
		case "missingMembers":
			Reflect.deleteProperty(history, "members")
			return admin
		case "missingOwnerForeign":
			Reflect.deleteProperty(history, "ownerForeign")
			return admin
		case "missingAdvanceStaging":
			Reflect.deleteProperty(history, "advanceStaging")
			return admin
		case "missingFormatUpgrade":
			Reflect.deleteProperty(history, "formatUpgrade")
			return admin
		case "badFormatVersion":
			history["formatUpgrade"] = { formatVersion: 1 }
			return admin
	}
}

/** `isAdmin` validates every required `Admin` and `AdminHistory` field instead of accepting any object. */
export const isAdminValidatesAllHistoryFields = property.exhaust(
	finite((source) => source.draw(element(adminMutations))),
	{
		needs: {},
		situations: [],
		check: () => (mutation) =>
			Effect.gen(function* () {
				const validHistory = yield* loadValidHistory
				const candidate = makeAdmin(validHistory, mutation)
				assert.equal(isAdmin(candidate), mutation === "valid", `isAdmin(${mutation})`)
			}),
		oracle: { kind: "specification", name: "packages/cli/src/apply.ts isAdmin" },
		box: "valid grizzle.admin v4 record plus each missing or malformed AdminHistory field",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original: 'isAdminHistory(v["history"])',
				replacement: 'isRecord(v["history"])',
				why: "A shallow history check accepts incomplete admin modules and crashes mid-migration."
			}
		]
	}
)

const crossNfcTargets = ["root", "--rename", "--replaces", "--empty", "--verify-derived"] as const

/** `migrate cross` refuses non-NFC text in `root` and every flag argument with `ArgumentsMalformed`. */
export const migrateCrossRefusesNonNfcNames = property.exhaust(
	finite((source) => source.draw(element(crossNfcTargets))),
	{
		needs: {},
		situations: [],
		check: () => (target) =>
			Effect.sync(() => {
				const nfd = "Cafe\u0301"
				const nfc = "Caf\u00e9"
				const argvFor = (word: string): ReadonlyArray<string> => {
					switch (target) {
						case "root":
							return ["migrate", "cross", "grizzle.config.ts", word, "--from", "v1"]
						case "--rename":
							return [
								"migrate",
								"cross",
								"grizzle.config.ts",
								"Shop",
								"--from",
								"v1",
								"--rename",
								`old=${word}`
							]
						case "--replaces":
							return [
								"migrate",
								"cross",
								"grizzle.config.ts",
								"Shop",
								"--from",
								"v1",
								"--replaces",
								`old=${word}`
							]
						case "--empty":
							return [
								"migrate",
								"cross",
								"grizzle.config.ts",
								"Shop",
								"--from",
								"v1",
								"--empty",
								`${word}.Item`
							]
						case "--verify-derived":
							return [
								"migrate",
								"cross",
								"grizzle.config.ts",
								"Shop",
								"--from",
								"v1",
								"--verify-derived",
								`v1.t=${word}.t`
							]
					}
				}
				const refused = parseCommand(argvFor(nfd))
				assert.equal(refused.kind, "malformed", `${target}: non-NFC must be malformed`)
				if (refused.kind === "malformed") {
					assert.ok(
						Str.includes("NFC")(refused.detail),
						`${target}: malformed detail mentions NFC, got ${refused.detail}`
					)
				}
				const accepted = parseCommand(argvFor(nfc))
				assert.equal(accepted.kind, "command", `${target}: NFC must parse cleanly`)
			}),
		oracle: { kind: "specification", name: "packages/cli/src/command.ts readCross NFC check" },
		box: "NFD and NFC arguments across root and every migrate cross flag",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/command.ts",
				original:
					"if (!isNfc(value)) {\n\t\t\treturn malformed(`${named} ${value}: names are NFC text`)\n\t\t}",
				replacement: "",
				why: "Omitting the NFC guard lets non-NFC flag values reach the engine as an EngineFault (exit 70)."
			}
		]
	}
)

const stepCases = ["valid", "throws", "rawString", "wrongTag", "inputRefused"] as const

/** `stepOf` catches throwing encoders and refuses non-`Encoded` returns as `StepUnloaded` (`GZ0932`). */
export const stepOfGuardsEncoderThrowsAndShape = property.exhaust(
	finite((source) => source.draw(element(stepCases))),
	{
		needs: {},
		situations: [],
		check: () => (kind) =>
			Effect.gen(function* () {
				const encode = (): unknown => {
					switch (kind) {
						case "valid":
							return { tag: "Encoded", value: ["alpha", new Uint8Array([0x0a, 0xff])] }
						case "throws":
							throw new Error("boom in encoder")
						case "rawString":
							return "sneaky-raw-string"
						case "wrongTag":
							return { tag: "SomethingElse", value: ["alpha"] }
						case "inputRefused":
							return { tag: "InputRefused", fault: { path: ["row", 0], fault: "bad" } }
					}
				}
				const ns = {
					default: {
						program: { tag: "Write", name: "seed", calls: { admin: { encode } } },
						principal: { role: "admin", claims: "{}" },
						input: {}
					}
				}
				if (kind === "valid") {
					const step = yield* stepOf("step.ts", ns)
					assert.deepEqual(step, {
						program: "seed",
						principal: "admin",
						claims: "{}",
						args: ["alpha", "\\x0aff"]
					})
					return
				}
				const err = yield* Effect.flip(stepOf("step.ts", ns))
				if (kind === "inputRefused") {
					assert.equal(err.reason._tag, "StepRefused")
				} else {
					assert.equal(err.reason._tag, "StepUnloaded", `${kind} must refuse as StepUnloaded`)
				}
			}),
		oracle: { kind: "specification", name: "packages/cli/src/step.ts stepOf" },
		box: "valid Encoded tuple, throwing encoder, raw-string return, wrong tag, and InputRefused",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/step.ts",
				original:
					'\t\tconst params = member(encoded, "value")\n\t\tif (member(encoded, "tag") !== "Encoded" || !Arr.isArray(params)) {\n\t\t\treturn yield* unloaded(`the program ${name}\'s encoder answered no parameters`)\n\t\t}\n\t\tconst args: Array<string> = []\n\t\tfor (const param of params) {',
				replacement:
					'\t\tconst params = member(encoded, "value")\n\t\tconst args: Array<string> = []\n\t\tfor (const param of Arr.isArray(params) ? params : [encoded]) {',
				why: "Skipping the Encoded tag/array check accepts raw-string encoder return values."
			}
		]
	}
)

const defectKinds = ["multilineError", "stringDefect"] as const

/** `runCliWith` catches unexpected defects and answers exit 70 instead of rejecting the fiber. */
export const runCliWithCatchesDefectsAsExit70 = property.exhaust(
	finite((source) => source.draw(element(defectKinds))),
	{
		needs: {},
		situations: [],
		check: () => (kind) =>
			Effect.gen(function* () {
				const status = yield* runCliWith(
					["check", "grizzle.config.ts"],
					repoRoot,
					{
						engine: Effect.die("engine unused"),
						identity: Effect.succeed({ kind: "absent" })
					},
					() =>
						kind === "multilineError"
							? Effect.die(new Error("first line\nsecond line"))
							: Effect.die("unexpected string defect")
				)
				assert.equal(status, 70, `${kind} must exit 70 (EngineFault)`)
			}),
		oracle: { kind: "specification", name: "packages/cli/src/main.ts runCliWith defect boundary" },
		box: "multi-line Error defect and raw string defect raised during CLI execution",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/main.ts",
				original:
					"\t\tEffect.catchDefect((defect) =>\n\t\t\tnew EngineFault({ detail: defectDetail(defect) }).pipe(cliError, Effect.fail)\n\t\t),\n",
				replacement: "",
				why: "Without catchDefect, unexpected defects crash Node with exit 1 instead of GZ0920 exit 70."
			}
		]
	}
)

const generateSafetyCases = [
	"noPartialBesideWriteOnDriftRefusal",
	"danglingOutputSymlinkRefused",
	"danglingManifestSymlinkRefused"
] as const

/**
 * `generate` never mutates `besides` before `drift()` succeeds, and `contained()`/`owned()` catch dangling symlinks
 * via `lstat` instead of letting `fs.exists` skip them.
 */
export const generateHardeningBlocksPartialBesideWritesAndDanglingSymlinks = property.exhaust(
	finite((source) => source.draw(element(generateSafetyCases))),
	{
		needs: {},
		situations: [],
		check: () => (scenario) =>
			inScratch((project) =>
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem
					if (scenario === "noPartialBesideWriteOnDriftRefusal") {
						const lib = joinPath(project.root, "lib")
						const app = joinPath(project.root, "app")
						yield* fs.makeDirectory(lib)
						yield* fs.makeDirectory(joinPath(app, "node_modules/@t"), { recursive: true })
						yield* fs.rename(
							joinPath(project.root, "app.schema.ts"),
							joinPath(lib, "shop.schema.ts")
						)
						yield* fs.writeFileString(
							joinPath(lib, "package.json"),
							'{"name":"@t/lib","type":"module","exports":{"./shop":"./shop.schema.ts"}}'
						)
						yield* fs.symlink(lib, joinPath(app, "node_modules/@t/lib"))
						const sentinel = "sentinel-before-refusal\n"
						yield* fs.writeFileString(joinPath(lib, "shop.schema.g.js"), sentinel)
						yield* fs.writeFileString(
							joinPath(app, "grizzle.generated.json"),
							"{not-valid-manifest"
						)
						const config = joinPath(app, "grizzle.config.ts")
						yield* fs.writeFileString(
							config,
							'export default { modules: ["@t/lib/shop"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n'
						)
						const appProject = yield* loadProject(config)
						const err = yield* Effect.flip(
							generate(appProject, engine("generate"), { kind: "absent" })
						)
						assert.equal(err.reason._tag, "ManifestMalformed", "corrupt manifest refuses generate")
						const after = yield* fs.readFileString(joinPath(lib, "shop.schema.g.js"))
						assert.equal(after, sentinel, "beside file must remain untouched when drift refuses")
						return
					}
					if (scenario === "danglingOutputSymlinkRefused") {
						yield* fs.makeDirectory(joinPath(project.root, "mcp/Shop"), { recursive: true })
						yield* fs.symlink(
							joinPath(project.root, "does-not-exist-target"),
							joinPath(project.root, "mcp/Shop/web.json")
						)
						const err = yield* Effect.flip(
							generate(project, engine("generate"), { kind: "absent" })
						)
						assert.equal(err.reason._tag, "Symlinked", "dangling output symlink refuses GZ0914")
						return
					}
					yield* fs.symlink(
						joinPath(project.root, "does-not-exist-manifest"),
						joinPath(project.root, "grizzle.generated.json")
					)
					const err = yield* Effect.flip(generate(project, engine("generate"), { kind: "absent" }))
					assert.equal(err.reason._tag, "Symlinked", "dangling manifest symlink refuses GZ0914")
				})
			),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/installations.ts contained and packages/cli/src/generate.ts owned and generate"
		},
		box: "refused manifest beside a workspace package, dangling symlink at generated output, dangling symlink at manifest",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/generate.ts",
				original:
					'\t\tconst drifted = yield* drift(project, files)\n\t\tconst besideDrifted = yield* besideDrift(besides, unanswered)\n\t\tfor (const d of besideDrifted) {\n\t\t\tif (d.kind === "write") {\n\t\t\t\tyield* writeAbsolute(d.beside.file, d.beside.shown, d.beside.text)\n\t\t\t} else {\n\t\t\t\tyield* removeAbsolute(d.file, d.shown)\n\t\t\t}\n\t\t}',
				replacement:
					'\t\tfor (const d of yield* besideDrift(besides, unanswered)) {\n\t\t\tif (d.kind === "write") {\n\t\t\t\tyield* writeAbsolute(d.beside.file, d.beside.shown, d.beside.text)\n\t\t\t} else {\n\t\t\t\tyield* removeAbsolute(d.file, d.shown)\n\t\t\t}\n\t\t}\n\t\tconst drifted = yield* drift(project, files)',
				why: "Writing besides before drift() mutates sibling packages before refusing a malformed manifest."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: 'if (info.value.type === "SymbolicLink") {',
				replacement: "if (false) {",
				why: "Ignoring SymbolicLink from lstat allows a dangling symlink to bypass path confinement."
			}
		]
	}
)

/** `adminOf` encodes `#` in project paths via `toFileUrl`, and `statedOf` refuses non-array `snapshot.objects`. */
export const applyLoadsHashEncodedAdminPathAndRefusesNonArraySnapshotObjects = property.exhaust(
	finite((source) => source.draw(element(["hashPathBadAdmin", "nonArrayObjects"] as const))),
	{
		needs: {},
		situations: [],
		check: () => (scenario) =>
			inScratch((base) =>
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem
					const dir = joinPath(base.root, "proj#1%20")
					yield* fs.makeDirectory(joinPath(dir, "admin"), { recursive: true })
					yield* fs.copyFile(
						joinPath(base.root, "grizzle.config.ts"),
						joinPath(dir, "grizzle.config.ts")
					)
					yield* fs.copyFile(joinPath(base.root, "app.schema.ts"), joinPath(dir, "app.schema.ts"))
					const project = yield* loadProject(joinPath(dir, "grizzle.config.ts"))
					const root = "Shop"
					const writeBuildForAdmin = (adminSource: string) =>
						Effect.gen(function* () {
							yield* fs.makeDirectory(joinPath(dir, `reports/${root}`), { recursive: true })
							yield* fs.writeFileString(
								joinPath(dir, `reports/${root}/build.json`),
								`${textOf({
									admin: sha256(new TextEncoder().encode(adminSource)).toHex(),
									bundle: Str.repeat(64)("0"),
									clients: [],
									documents: [],
									engine: Str.repeat(64)("0"),
									format: "grizzle.build",
									modules: [],
									publications: { kind: "none" },
									root,
									version: 1
								})}\n`
							)
						})
					if (scenario === "hashPathBadAdmin") {
						return yield* Effect.scoped(
							Effect.gen(function* () {
								const iso = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-hash-admin-" })
								const hashDir = joinPath(iso, "proj#1%20")
								yield* fs.makeDirectory(joinPath(hashDir, "admin"), { recursive: true })
								yield* fs.makeDirectory(joinPath(hashDir, `reports/${root}`), { recursive: true })
								yield* fs.symlink(
									joinPath(repoRoot, "node_modules"),
									joinPath(hashDir, "node_modules")
								)
								yield* fs.copyFile(
									joinPath(base.root, "grizzle.config.ts"),
									joinPath(hashDir, "grizzle.config.ts")
								)
								yield* fs.copyFile(
									joinPath(base.root, "app.schema.ts"),
									joinPath(hashDir, "app.schema.ts")
								)
								const hashProject = yield* loadProject(joinPath(hashDir, "grizzle.config.ts"))
								const badAdminSource = `import * as R from "@bjornpagen/grizzle/run"\nexport const admin = R.frozen({ format: "grizzle.admin", version: 4, root: "${root}", internals: "__grizzle__${root}", position: 0, history: {} })\n`
								yield* fs.writeFileString(joinPath(hashDir, `admin/${root}.ts`), badAdminSource)
								yield* fs.writeFileString(
									joinPath(hashDir, `reports/${root}/build.json`),
									`${textOf({
										admin: sha256(new TextEncoder().encode(badAdminSource)).toHex(),
										bundle: Str.repeat(64)("0"),
										clients: [],
										documents: [],
										engine: Str.repeat(64)("0"),
										format: "grizzle.build",
										modules: [],
										publications: { kind: "none" },
										root,
										version: 1
									})}\n`
								)
								const err = yield* Effect.flip(
									migrate(hashProject, { nanos: 1_000_000_000n }, { kind: "none" })
								)
								assert.equal(err.reason._tag, "AdminUnloaded")
								if (err.reason._tag === "AdminUnloaded") {
									assert.ok(
										Str.includes("no grizzle.admin version 4")(err.reason.detail),
										`expected deep isAdmin refusal (not URL load error), got: ${err.reason.detail}`
									)
								}
							})
						)
					}
					const validHistory = yield* loadValidHistory
					const adminText = textOf({
						...makeAdmin(validHistory, "valid"),
						root,
						internals: `__grizzle__${root}`
					})
					const validAdminSource = `export const admin = ${adminText}\n`
					yield* fs.writeFileString(joinPath(dir, `admin/${root}.ts`), validAdminSource)
					yield* writeBuildForAdmin(validAdminSource)
					const folder = joinPath(dir, `migrations/${root}/1_init`)
					yield* fs.makeDirectory(folder, { recursive: true })
					const snapText = Str.trimEnd(
						yield* fileText(joinPath(repoRoot, "test/fixtures/apply/a/snapshot.json"))
					)
					const parsedSnap = parseRecord(snapText)
					const desc = Predicate.isObject(parsedSnap["description"])
						? { ...parsedSnap["description"], root }
						: parsedSnap["description"]
					const snap = { ...parsedSnap, root, description: desc, objects: "not-an-array" }
					yield* fs.writeFileString(joinPath(folder, "snapshot.json"), textOf(snap))
					const err = yield* Effect.flip(
						migrate(project, { nanos: 1_000_000_000n }, { kind: "none" })
					)
					assert.equal(
						err.reason._tag,
						"Diverged",
						"non-array snapshot.objects must refuse Diverged"
					)
					if (err.reason._tag === "Diverged") {
						assert.ok(
							Str.includes("expected the current contract and at most its predecessor")(
								err.reason.detail
							),
							`expected statedOf refusal, got: ${err.reason.detail}`
						)
					}
				})
			),
		oracle: { kind: "specification", name: "packages/cli/src/apply.ts adminOf and statedOf" },
		box: "project root containing # and % with shallow admin module, and valid admin module with non-array snapshot.objects",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original:
					"\t\tconst url = (yield* path.toFileUrl(path.join(project.root, at)).pipe(\n\t\t\tEffect.mapError((e) =>\n\t\t\t\tcliError(\n\t\t\t\t\tnew AdminUnloaded({\n\t\t\t\t\t\tat,\n\t\t\t\t\t\tdetail: `does not load: ${e.message}; run grizzle generate`\n\t\t\t\t\t})\n\t\t\t\t)\n\t\t\t)\n\t\t)).href",
				replacement: "\t\tconst url = new URL(`file://${path.join(project.root, at)}`).href",
				why: "Raw file:// string interpolation truncates project paths containing # or %."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\t\tArr.isArray(objects) &&\n",
				replacement: "",
				why: "Omitting Arr.isArray(objects) silently treats a malformed snapshot.objects field as empty."
			}
		]
	}
)
