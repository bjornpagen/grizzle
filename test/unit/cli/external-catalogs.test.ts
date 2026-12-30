/**
 * External published catalog configuration (`packages/cli/src/config.ts` `readConfig`), raw-byte SHA-256 and canonical
 * `grizzle.interface` v1 verification (`packages/cli/src/installations.ts` `externalCatalogsOf`, `GZ0940`), and
 * external-catalog bundle digest binding (`packages/text/src/protocol.ts` `bundleDigestWithExternal`).
 *
 * Oracle: the specification, `packages/cli/src/config.ts`, `packages/cli/src/installations.ts`, and
 * `packages/text/src/protocol.ts`.
 */

import {
	bundleDigest,
	bundleDigestWithExternal,
	requestLine,
	requestLineWithExternal
} from "@bjornpagen/grizzle-text/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Path, String as Str } from "effect"
import { type ExternalCatalog, faultText, readConfig } from "#cli/config.ts"
import { diagnosticOf } from "#cli/errors.ts"
import { externalCatalogsOf } from "#cli/installations.ts"
import type { Project } from "#cli/project.ts"
import { sha256 } from "#cli/sha256.ts"

const sampleDigest = Str.repeat(64)("a")

const baseConfig = {
	modules: ["app.schema.ts"],
	planAdvice: "off",
	installer: "managedAdministrator",
	retirements: []
} as const

const configCases = [
	"standalone without externalCatalogs",
	"consumer with relative and package externalCatalogs",
	"malformed: not array",
	"malformed: non-hex sha256",
	"malformed: duplicate root",
	"malformed: absolute path",
	"malformed: non-json relative path",
	"malformed: extra field"
] as const

type ConfigCase = (typeof configCases)[number]

export const readConfigValidatesStandaloneAndExternalCatalogConfigs = property.exhaust(
	finite((s) => s.draw(element(configCases))),
	{
		needs: {},
		situations: [],
		check: () => (c: ConfigCase) =>
			Effect.sync(() => {
				switch (c) {
					case "standalone without externalCatalogs": {
						const res = readConfig({ default: baseConfig })
						assert.ok(res.kind === "read", "standalone config without externalCatalogs is accepted")
						assert.deepEqual(res.config.externalCatalogs, [])
						break
					}
					case "consumer with relative and package externalCatalogs": {
						const res = readConfig({
							default: {
								...baseConfig,
								externalCatalogs: [
									{
										root: "PubA",
										interface: "../pub-a/migrations/PubA/0001_init/interface.json",
										sha256: sampleDigest
									},
									{
										root: "PubB",
										interface: "@acme/pub-b/interface.json",
										sha256: sampleDigest
									}
								]
							}
						})
						assert.ok(res.kind === "read", "valid consumer config is accepted")
						assert.equal(res.config.externalCatalogs.length, 2)
						break
					}
					case "malformed: not array": {
						const res = readConfig({ default: { ...baseConfig, externalCatalogs: "nope" } })
						assert.ok(res.kind === "refused" && res.fault.kind === "malformedSetting")
						assert.equal(res.fault.setting, "externalCatalogs")
						break
					}
					case "malformed: non-hex sha256": {
						const res = readConfig({
							default: {
								...baseConfig,
								externalCatalogs: [
									{ root: "Pub", interface: "pub/interface.json", sha256: Str.repeat(64)("Z") }
								]
							}
						})
						assert.ok(res.kind === "refused" && res.fault.kind === "malformedSetting")
						break
					}
					case "malformed: duplicate root": {
						const res = readConfig({
							default: {
								...baseConfig,
								externalCatalogs: [
									{ root: "Pub", interface: "a/interface.json", sha256: sampleDigest },
									{ root: "Pub", interface: "b/interface.json", sha256: sampleDigest }
								]
							}
						})
						assert.ok(
							res.kind === "refused" &&
								Str.includes("lists two external catalogs")(faultText(res.fault))
						)
						break
					}
					case "malformed: absolute path": {
						const res = readConfig({
							default: {
								...baseConfig,
								externalCatalogs: [
									{ root: "Pub", interface: "/etc/interface.json", sha256: sampleDigest }
								]
							}
						})
						assert.ok(res.kind === "refused" && res.fault.kind === "malformedSetting")
						break
					}
					case "malformed: non-json relative path": {
						const res = readConfig({
							default: {
								...baseConfig,
								externalCatalogs: [
									{ root: "Pub", interface: "../pub/interface.txt", sha256: sampleDigest }
								]
							}
						})
						assert.ok(res.kind === "refused" && res.fault.kind === "malformedSetting")
						break
					}
					case "malformed: extra field": {
						const res = readConfig({
							default: {
								...baseConfig,
								externalCatalogs: [
									{
										root: "Pub",
										interface: "pub/interface.json",
										sha256: sampleDigest,
										extra: true
									}
								]
							}
						})
						assert.ok(res.kind === "refused" && res.fault.kind === "malformedSetting")
						break
					}
				}
			}),
		oracle: { kind: "specification", name: "packages/cli/src/config.ts readConfig" },
		box: "standalone, consumer, and malformed externalCatalogs settings",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/config.ts",
				original:
					"if (Arr.some(read, (x) => x.root === root)) {\n\t\t\treturn malformedExternalCatalogs(`${jsonString(root)} lists two external catalogs`)",
				replacement:
					"if (false) {\n\t\t\treturn malformedExternalCatalogs(`${jsonString(root)} lists two external catalogs`)",
				why: "Duplicate externalCatalog roots are silently admitted instead of refused."
			}
		]
	}
)

const canonicalInterface = (root: string, format: string, version: number): string =>
	`{"contract":"${Str.repeat(64)("1")}","format":"${format}","ordinal":0,"publications":[],"root":"${root}","version":${String(version)}}`

const digestOfText = (text: string): string => sha256(new TextEncoder().encode(text)).toHex()

const loadCases = [
	"valid sorted ascending with trailing newline tolerance",
	"refused: root collides with local installation",
	"refused: missing file",
	"refused: SHA-256 mismatch (tampered)",
	"refused: non-canonical JSON",
	"refused: wrong format or version",
	"refused: interface root mismatch"
] as const

type LoadCase = (typeof loadCases)[number]

const makeProject = (dir: string, externalCatalogs: ReadonlyArray<ExternalCatalog>): Project => ({
	root: dir,
	configFile: "grizzle.config.ts",
	planAdvice: "off",
	installer: "managedAdministrator",
	retirements: [],
	externalCatalogs,
	inputs: { kind: "modules", modules: ["app.schema.ts"] }
})

export const externalCatalogsOfVerifiesDigestCanonicalFormatAndRoots = property.exhaust(
	finite((s) => s.draw(element(loadCases))),
	{
		needs: {},
		situations: [],
		check: () => (c: LoadCase) =>
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem
					const path = yield* Path.Path
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-extcat-" })
					const writeFile = (rel: string, text: string) =>
						fs.writeFileString(path.join(dir, rel), text)

					switch (c) {
						case "valid sorted ascending with trailing newline tolerance": {
							const textB = canonicalInterface("PubB", "grizzle.interface", 1)
							const textA = `${canonicalInterface("PubA", "grizzle.interface", 1)}\n`
							yield* writeFile("pub-b.json", textB)
							yield* writeFile("pub-a.json", textA)
							const loaded = yield* externalCatalogsOf(
								makeProject(dir, [
									{ root: "PubB", interface: "pub-b.json", sha256: digestOfText(textB) },
									{ root: "PubA", interface: "pub-a.json", sha256: digestOfText(textA) }
								]),
								["Con"]
							)
							assert.deepEqual(
								Arr.map(loaded, (x) => x.root),
								["PubA", "PubB"],
								"loaded external catalogs are sorted ascending by root"
							)
							assert.equal(loaded[0]?.text, canonicalInterface("PubA", "grizzle.interface", 1))
							assert.equal(loaded[1]?.text, canonicalInterface("PubB", "grizzle.interface", 1))
							break
						}
						case "refused: root collides with local installation": {
							const text = canonicalInterface("Pub", "grizzle.interface", 1)
							yield* writeFile("pub.json", text)
							const err = yield* Effect.flip(
								externalCatalogsOf(
									makeProject(dir, [
										{ root: "Pub", interface: "pub.json", sha256: digestOfText(text) }
									]),
									["Pub"]
								)
							)
							const diag = diagnosticOf(err.reason)
							assert.ok(
								Str.includes("GZ0940")(diag.lines[0] ?? "") &&
									Str.includes("also declared as a local installation")(diag.lines[0] ?? "")
							)
							break
						}
						case "refused: missing file": {
							const err = yield* Effect.flip(
								externalCatalogsOf(
									makeProject(dir, [
										{ root: "Pub", interface: "missing.json", sha256: sampleDigest }
									]),
									["Con"]
								)
							)
							const diag = diagnosticOf(err.reason)
							assert.ok(
								Str.includes("GZ0940")(diag.lines[0] ?? "") &&
									Str.includes("does not exist")(diag.lines[0] ?? "")
							)
							break
						}
						case "refused: SHA-256 mismatch (tampered)": {
							const text = canonicalInterface("Pub", "grizzle.interface", 1)
							yield* writeFile("pub.json", text)
							const err = yield* Effect.flip(
								externalCatalogsOf(
									makeProject(dir, [{ root: "Pub", interface: "pub.json", sha256: sampleDigest }]),
									["Con"]
								)
							)
							const diag = diagnosticOf(err.reason)
							assert.ok(
								Str.includes("GZ0940")(diag.lines[0] ?? "") &&
									Str.includes("SHA-256 digest mismatch")(diag.lines[0] ?? "")
							)
							break
						}
						case "refused: non-canonical JSON": {
							const text = `{ "version": 1, "format": "grizzle.interface", "root": "Pub" }`
							yield* writeFile("pub.json", text)
							const err = yield* Effect.flip(
								externalCatalogsOf(
									makeProject(dir, [
										{ root: "Pub", interface: "pub.json", sha256: digestOfText(text) }
									]),
									["Con"]
								)
							)
							const diag = diagnosticOf(err.reason)
							assert.ok(
								Str.includes("GZ0940")(diag.lines[0] ?? "") &&
									Str.includes("not canonical JSON")(diag.lines[0] ?? "")
							)
							break
						}
						case "refused: wrong format or version": {
							const text = canonicalInterface("Pub", "grizzle.interface", 2)
							yield* writeFile("pub.json", text)
							const err = yield* Effect.flip(
								externalCatalogsOf(
									makeProject(dir, [
										{ root: "Pub", interface: "pub.json", sha256: digestOfText(text) }
									]),
									["Con"]
								)
							)
							const diag = diagnosticOf(err.reason)
							assert.ok(
								Str.includes("GZ0940")(diag.lines[0] ?? "") &&
									Str.includes('expected format "grizzle.interface" version 1')(diag.lines[0] ?? "")
							)
							break
						}
						case "refused: interface root mismatch": {
							const text = canonicalInterface("OtherPub", "grizzle.interface", 1)
							yield* writeFile("pub.json", text)
							const err = yield* Effect.flip(
								externalCatalogsOf(
									makeProject(dir, [
										{ root: "Pub", interface: "pub.json", sha256: digestOfText(text) }
									]),
									["Con"]
								)
							)
							const diag = diagnosticOf(err.reason)
							assert.ok(
								Str.includes("GZ0940")(diag.lines[0] ?? "") &&
									Str.includes("does not match configured root")(diag.lines[0] ?? "")
							)
							break
						}
					}
				})
			),
		oracle: { kind: "specification", name: "packages/cli/src/installations.ts externalCatalogsOf" },
		box: "valid sorted catalogs and every GZ0940 refusal condition",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/installations.ts",
				original: "if (actualDigest !== entry.sha256) {",
				replacement: "if (false) {",
				why: "A tampered external catalog file whose bytes do not match its pinned sha256 is accepted."
			}
		]
	}
)

const digestCases = [
	"empty matches 2-arg",
	"external changes digest",
	"requestLineWithExternal"
] as const
type DigestCase = (typeof digestCases)[number]

export const externalCatalogsBindIntoBundleDigestAndRequestWire = property.exhaust(
	finite((s) => s.draw(element(digestCases))),
	{
		needs: {},
		situations: [],
		check: () => (c: DigestCase) =>
			Effect.sync(() => {
				const entries = [
					{
						root: "Con",
						planAdvice: "off" as const,
						installer: "managedAdministrator" as const,
						descriptionText: "{}",
						emitText: "{}",
						historyText: '{"kind":"fresh"}'
					}
				]
				switch (c) {
					case "empty matches 2-arg":
						assert.equal(
							bundleDigestWithExternal("engine-1", entries, []),
							bundleDigest("engine-1", entries)
						)
						break
					case "external changes digest": {
						const d0 = bundleDigest("engine-1", entries)
						const d1 = bundleDigestWithExternal("engine-1", entries, [
							{ root: "Pub", text: canonicalInterface("Pub", "grizzle.interface", 1) }
						])
						const d2 = bundleDigestWithExternal("engine-1", entries, [
							{ root: "Pub", text: canonicalInterface("Pub2", "grizzle.interface", 1) }
						])
						assert.ok(d0 !== d1, "adding an external catalog changes bundleDigest")
						assert.ok(d1 !== d2, "changing external catalog text changes bundleDigest")
						const fixed = bundleDigestWithExternal(
							Str.repeat(64)("a"),
							[
								{
									root: "Con",
									planAdvice: "off",
									installer: "managedAdministrator",
									descriptionText: '{"root":"Con"}',
									emitText: '{"exports":[]}',
									historyText: '{"kind":"fresh"}'
								}
							],
							[{ root: "Pub", text: canonicalInterface("Pub", "grizzle.interface", 1) }]
						)
						assert.equal(
							fixed,
							"34cbd1470cb94abf8ea40e7ee45eebc0817902748234fd72908f80db5f193099",
							"bundleDigestWithExternal matches cross-language Idris vector"
						)
						break
					}
					case "requestLineWithExternal": {
						const req = {
							kind: "generate" as const,
							installations: [
								{
									input: "{}",
									history: { kind: "fresh" as const },
									installer: "managedAdministrator" as const,
									planAdvice: "off" as const
								}
							] as const
						}
						assert.equal(requestLineWithExternal(req, []), requestLine(req))
						const withExt = requestLineWithExternal(req, [
							canonicalInterface("Pub", "grizzle.interface", 1)
						])
						assert.ok(
							Str.includes('"externalCatalogs":[')(withExt),
							"requestLineWithExternal includes externalCatalogs member in canonical key order"
						)
						break
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "packages/text/src/protocol.ts bundleDigestWithExternal and requestLineWithExternal"
		},
		box: "empty external catalog parity, digest sensitivity, and wire framing",
		kept: [],
		kills: [
			{
				file: "packages/text/src/protocol.ts",
				original: 'encoder.encode("externalCatalogs"),',
				replacement: "",
				why: "External catalog frame separator disappears from bundleDigestWithExternal."
			}
		]
	}
)
