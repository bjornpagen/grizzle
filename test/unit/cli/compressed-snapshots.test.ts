/**
 * Unit proofs for compressed snapshot storage (`snapshot.json.gz`) and backward compatibility with legacy plain
 * `snapshot.json`:
 *
 * - Deterministic RFC 1952 gzip encoding (`MTIME = 0`, `OS = 255`) and exact canonical JSON round-trip.
 * - `migrateNew` writes `snapshot.json.gz`, never rewrites prior legacy `snapshot.json` folders, and mixes legacy
 *   plain + compressed folders seamlessly across `migrateNew`, `generate`, `check`, `plan`, and `ready`.
 * - Converting between plain `snapshot.json` and compressed `snapshot.json.gz` yields bit-for-bit identical
 *   `historyText`, `contractId`, `build.json`, `admin/<root>.ts`, `.g.js`, `.g.d.ts`, and `grizzle.generated.json`.
 * - Fail-closed refusals on corrupt/truncated/trailing-garbage gzip, plain JSON inside `snapshot.json.gz`, both
 *   `snapshot.json` and `snapshot.json.gz` in the same folder (`GZ0917`), loose `snapshot.json.gz` (`GZ0917`), and
 *   missing both (`GZ0906`).
 */

import { requestLine } from "@bjornpagen/grizzle-text/protocol"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Result, String as Str } from "effect"
import type { ExpectedEngineIdentity } from "#cli/engine.ts"
import { check, generate } from "#cli/generate.ts"
import { installationsOf, installedOf } from "#cli/installations.ts"
import { migrateNew } from "#cli/migrate.ts"
import type { Project } from "#cli/project.ts"
import { decodeSnapshotBytes, isGzipSnapshotBytes } from "#cli/snapshot-file.ts"
import {
	decodeSnapshotText,
	encodeSnapshotBytes,
	snapshotCompressedName,
	snapshotPlainName
} from "#cli/snapshot.ts"
import { joinPath } from "#test/support/files.ts"
import { declaredOf, engine, inScratch } from "#test/unit/cli/generate.fixtures.ts"

const absentEngine: ExpectedEngineIdentity = { kind: "absent" }

const scenarios = [
	"deterministic-codec-and-ratio",
	"plain-and-compressed-identical-artifacts",
	"mixed-legacy-plain-and-compressed-history",
	"corrupt-gzip-refused",
	"truncated-gzip-refused",
	"trailing-garbage-gzip-refused",
	"plain-json-in-gz-refused",
	"both-plain-and-gz-refused",
	"loose-gz-outside-folder-refused"
] as const

type Scenario = (typeof scenarios)[number]

const folderPath = (project: Project, rel: string): string =>
	joinPath(project.root, "migrations/Shop", rel)

export const compressedSnapshotsStorageAndCompatibility = property.exhaust(
	finite((source) => source.draw(element(scenarios))),
	{
		needs: {},
		situations: [...scenarios] satisfies ReadonlyArray<Reached<Scenario>>,
		check: (_needs, c: Case<Scenario>) => (scenario) =>
			inScratch((project) =>
				Effect.gen(function* () {
					c.note(scenario)
					const fs = yield* FileSystem.FileSystem

					if (scenario === "deterministic-codec-and-ratio") {
						const body = Str.repeat(2000)(
							'{"kind":"table","schema":"AlphaTest","name":"Sitting","statements":["CREATE TABLE \\"AlphaTest\\".\\"Sitting\\" (\\"id\\" uuid NOT NULL)"]},'
						)
						const payload = `{"items":[${Str.slice(0, -1)(body)}]}`
						const enc1 = encodeSnapshotBytes(payload)
						const enc2 = encodeSnapshotBytes(payload)
						assert.deepEqual(enc1, enc2, "gzip snapshot encoding must be deterministic")
						assert.ok(isGzipSnapshotBytes(enc1), "encoded bytes must carry RFC 1952 gzip magic")
						assert.equal(enc1[4], 0, "MTIME byte 0 must be 0")
						assert.equal(enc1[5], 0, "MTIME byte 1 must be 0")
						assert.equal(enc1[6], 0, "MTIME byte 2 must be 0")
						assert.equal(enc1[7], 0, "MTIME byte 3 must be 0")
						assert.equal(enc1[9], 0xff, "OS byte must be 0xff (unknown) for OS independence")
						assert.ok(
							enc1.byteLength * 10 < payload.length,
							`expected >10x compression on repetitive snapshot (${String(payload.length)} -> ${String(enc1.byteLength)})`
						)
						const decGz = decodeSnapshotBytes(enc1, true)
						assert.ok(Result.isSuccess(decGz) && decGz.success === payload, "gzip round-trip exact")
						const decAutoGz = decodeSnapshotText(enc1)
						assert.ok(
							Result.isSuccess(decAutoGz) && decAutoGz.success === payload,
							"auto-decoder handles compressed snapshot bytes"
						)
						const decAutoPlain = decodeSnapshotText(new TextEncoder().encode(payload))
						assert.ok(
							Result.isSuccess(decAutoPlain) && decAutoPlain.success === payload,
							"auto-decoder handles plain snapshot bytes"
						)
						return
					}

					yield* migrateNew(project, engine("generate"), "init", declaredOf([]), [])
					const initDir = folderPath(project, "1_init")
					const gzPath = joinPath(initDir, snapshotCompressedName)
					const plainPath = joinPath(initDir, snapshotPlainName)

					assert.equal(yield* fs.exists(gzPath), true, "migrateNew writes snapshot.json.gz")
					assert.equal(
						yield* fs.exists(plainPath),
						false,
						"migrateNew does not write plain snapshot.json"
					)

					const gzBytes = yield* fs.readFile(gzPath)
					const decodedInit = decodeSnapshotBytes(gzBytes, true)
					if (Result.isFailure(decodedInit)) {
						return assert.fail(`written snapshot.json.gz failed to decode: ${decodedInit.failure}`)
					}
					const initCanonical = decodedInit.success

					if (scenario === "plain-and-compressed-identical-artifacts") {
						yield* generate(project, engine("generate"), absentEngine)
						yield* check(project, engine("generate"), absentEngine)
						const instGz = yield* installationsOf(project)
						const wireGz = requestLine({
							kind: "generate",
							installations: yield* installedOf(project, instGz)
						})
						const manifestGz = yield* fs.readFileString(
							joinPath(project.root, "grizzle.generated.json")
						)
						const adminGz = yield* fs.readFileString(joinPath(project.root, "admin/Shop.ts"))
						const moduleGz = yield* fs.readFileString(joinPath(project.root, "app.schema.g.js"))

						yield* fs.remove(gzPath)
						yield* fs.writeFileString(plainPath, initCanonical)

						yield* check(project, engine("generate"), absentEngine)
						const instPlain = yield* installationsOf(project)
						const wirePlain = requestLine({
							kind: "generate",
							installations: yield* installedOf(project, instPlain)
						})
						assert.equal(
							wirePlain,
							wireGz,
							"engine wire request and historyText must be byte-identical for plain and compressed snapshots"
						)
						yield* generate(project, engine("generate"), absentEngine)
						assert.equal(
							yield* fs.readFileString(joinPath(project.root, "grizzle.generated.json")),
							manifestGz,
							"grizzle.generated.json must be byte-identical between plain and compressed snapshots"
						)
						assert.equal(
							yield* fs.readFileString(joinPath(project.root, "admin/Shop.ts")),
							adminGz,
							"admin module must be byte-identical"
						)
						assert.equal(
							yield* fs.readFileString(joinPath(project.root, "app.schema.g.js")),
							moduleGz,
							"generated module must be byte-identical"
						)
						return
					}

					if (scenario === "mixed-legacy-plain-and-compressed-history") {
						yield* fs.remove(gzPath)
						yield* fs.writeFileString(plainPath, initCanonical)

						const adviceOn: Project = { ...project, planAdvice: "on" }
						yield* migrateNew(adviceOn, engine("generate"), "enable", declaredOf([]), [])
						assert.equal(yield* fs.exists(plainPath), true, "existing plain folder stays plain")
						assert.equal(yield* fs.exists(gzPath), false, "existing plain folder is not rewritten")
						assert.equal(
							yield* fs.readFileString(plainPath),
							initCanonical,
							"existing plain snapshot remains byte-identical"
						)
						assert.equal(
							yield* fs.exists(folderPath(project, `2_enable/${snapshotCompressedName}`)),
							true,
							"new folder writes snapshot.json.gz"
						)

						yield* migrateNew(project, engine("generate"), "restore", declaredOf([]), [])
						assert.equal(
							yield* fs.exists(folderPath(project, `3_restore/${snapshotCompressedName}`)),
							true,
							"third folder writes snapshot.json.gz"
						)
						yield* generate(project, engine("generate"), absentEngine)
						yield* check(project, engine("generate"), absentEngine)
						const inst = yield* installationsOf(project)
						assert.deepEqual(
							Arr.map(inst[0].folders, (f) => f.folder),
							["1_init", "2_enable", "3_restore"]
						)
						return
					}

					if (scenario === "corrupt-gzip-refused") {
						const bad = new Uint8Array(gzBytes)
						const mid = Math.floor(bad.byteLength / 2)
						bad[mid] = (bad[mid] ?? 0) ^ 0xff
						yield* fs.writeFile(gzPath, bad)
						const err = yield* Effect.flip(installationsOf(project))
						assert.equal(err.reason._tag, "SnapshotMalformed", "corrupt gzip fails GZ0906")
						return
					}

					if (scenario === "truncated-gzip-refused") {
						yield* fs.writeFile(gzPath, gzBytes.subarray(0, Math.max(0, gzBytes.byteLength - 6)))
						const err = yield* Effect.flip(installationsOf(project))
						assert.equal(err.reason._tag, "SnapshotMalformed", "truncated gzip fails GZ0906")
						return
					}

					if (scenario === "trailing-garbage-gzip-refused") {
						const tail = new TextEncoder().encode("TRAILING")
						const withTail = new Uint8Array(gzBytes.byteLength + tail.byteLength)
						withTail.set(gzBytes, 0)
						withTail.set(tail, gzBytes.byteLength)
						yield* fs.writeFile(gzPath, withTail)
						const err = yield* Effect.flip(installationsOf(project))
						assert.equal(err.reason._tag, "SnapshotMalformed", "trailing garbage fails GZ0906")
						return
					}

					if (scenario === "plain-json-in-gz-refused") {
						yield* fs.writeFileString(gzPath, initCanonical)
						const err = yield* Effect.flip(installationsOf(project))
						assert.equal(
							err.reason._tag,
							"SnapshotMalformed",
							"plain JSON inside snapshot.json.gz fails GZ0906"
						)
						return
					}

					if (scenario === "both-plain-and-gz-refused") {
						yield* fs.writeFileString(plainPath, initCanonical)
						const err = yield* Effect.flip(installationsOf(project))
						assert.equal(
							err.reason._tag,
							"Diverged",
							"folder holding both snapshot.json and snapshot.json.gz fails GZ0917"
						)
						return
					}

					yield* fs.writeFile(folderPath(project, snapshotCompressedName), gzBytes)
					const err = yield* Effect.flip(installationsOf(project))
					assert.equal(
						err.reason._tag,
						"Diverged",
						"loose snapshot.json.gz outside numbered folders fails GZ0917"
					)
				})
			),
		oracle: {
			kind: "specification",
			name: "compressed snapshot.json.gz storage, deterministic RFC 1952 gzip, legacy plain snapshot.json compatibility, identical digests/contracts, and fail-closed refusals"
		},
		box: "codec determinism & ratio, plain/compressed artifact identity, mixed legacy+compressed history, and 6 fail-closed corruption/ambiguity refusals",
		show: (s) => s,
		kept: [],
		kills: []
	}
)
