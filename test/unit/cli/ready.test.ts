/**
 * `grizzle ready <config>`'s command parsing, usage text, diagnostic lines (`GZ0937` `Undrafted`, `GZ0938` `NotReady`,
 * `GZ0939` `BindingUnloaded`), pure readiness verdict (`evaluateReady`), single-canonical-byte-form build report
 * parser (`parseBuildReport`), pre-import verification (`loadReadyBuild` in `packages/cli/src/ready.ts`,
 * `verifyAdminBytesAgainstBuildReport` / `adminOf` in `packages/cli/src/apply.ts` and `packages/cli/src/build-report.ts`,
 * shared `manifestPathsOf` in `packages/cli/src/generate.ts`), verified-bytes `load` hooks, in-process nonce reloading,
 * and snapshot verification (`packages/cli/src/installations.ts`).
 *
 * Oracle: `Migrate.AdminFunctions.acceptedWhileReady`, `packages/cli/src/command.ts`, `packages/cli/src/errors.ts`,
 * `packages/cli/src/generate.ts`, `packages/cli/src/installations.ts`, `packages/cli/src/build-report.ts`,
 * `packages/cli/src/apply.ts`, and `packages/cli/src/ready.ts`.
 */

import { createServer, type Server } from "node:net"
import {
	bundleDigest,
	contractId,
	historyText,
	jsonString,
	readCanonicalFieldTexts,
	textOf
} from "@bjornpagen/grizzle-text/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Console,
	Effect,
	FileSystem,
	Option,
	Order,
	Record as Rec,
	Result,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { adminOf } from "#cli/apply.ts"
import { buildReportName, type BuildReport, parseBuildReport } from "#cli/build-report.ts"
import { parseCommand, usage } from "#cli/command.ts"
import { describe } from "#cli/describe.ts"
import type { ExpectedEngineIdentity } from "#cli/engine.ts"
import {
	BindingUnloaded,
	diagnosticOf,
	InternalsFormatOutdated,
	NotReady,
	type ReadyShortfall,
	Undrafted
} from "#cli/errors.ts"
import { type ManifestInventory, manifestPathsOf } from "#cli/generate.ts"
import { textOrder } from "#cli/installations.ts"
import { runCliWith } from "#cli/main.ts"
import { describedProject, loadProject, type Project } from "#cli/project.ts"
import {
	type BuildLoginMember,
	evaluateReady,
	type LiveContractMember,
	loadReadyBuild
} from "#cli/ready.ts"
import { sha256 } from "#cli/sha256.ts"

const contractA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const contractB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const memberA1 = "1111111111111111111111111111111111111111111111111111111111111111"
const memberA2 = "2222222222222222222222222222222222222222222222222222222222222222"
const memberWrong = "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"
const testEngineId = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
const testEngineAt = "/opt/grizzle/targets/linux-arm64"
const knownTestEngine: ExpectedEngineIdentity = {
	kind: "known",
	identity: testEngineId,
	at: testEngineAt
}
const absentTestEngine: ExpectedEngineIdentity = { kind: "absent" }

const sha256Hex = (text: string): string => sha256(new TextEncoder().encode(text)).toHex()

/**
 * Distinct non-zero exit status emitted by a syntactically valid faulty module's first statement if it is ever
 * evaluated (outside Grizzle's 0, 1, 2, 70 and Node's unsettled-TLA 13).
 */
const payloadEvaluatedExit = 86

const cliCases = [
	"parses ready with config",
	"rejects ready without config",
	"rejects ready with extra argument",
	"usage documents ready and check undrafted",
	"GZ0938 notInstalled with pending folders",
	"GZ0938 notInstalled with no folders",
	"GZ0938 notReadyState",
	"GZ0938 notReadyState with folder",
	"GZ0938 contractNotAccepted with pending folders",
	"GZ0938 contractNotAccepted with no pending folders",
	"GZ0938 contractNotAccepted with empty acceptedContracts",
	"GZ0938 multi-installation NotReady formats all unready roots",
	"GZ0938 memberMissing",
	"GZ0938 memberMismatch",
	"GZ0939 bindingUnloaded",
	"GZ0937 contractChanged",
	"GZ0941 internalsFormatOutdated"
] as const

type CliCase = (typeof cliCases)[number]

const judgeCliCase = (c: CliCase): void => {
	switch (c) {
		case "parses ready with config":
			assert.deepEqual(
				parseCommand(["ready", "grizzle.config.ts"]),
				{ kind: "command", command: { kind: "ready", config: "grizzle.config.ts" } },
				"grizzle ready <config> parses cleanly"
			)
			return
		case "rejects ready without config":
			assert.deepEqual(
				parseCommand(["ready"]),
				{ kind: "malformed", detail: "grizzle ready takes its configuration file" },
				"grizzle ready requires a configuration path"
			)
			return
		case "rejects ready with extra argument":
			assert.deepEqual(
				parseCommand(["ready", "grizzle.config.ts", "--extra"]),
				{
					kind: "malformed",
					detail: "grizzle ready takes no argument after its configuration: --extra"
				},
				"grizzle ready rejects extra arguments"
			)
			return
		case "usage documents ready and check undrafted":
			assert.ok(
				Str.includes("  grizzle ready <config>\n")(usage) &&
					Str.includes("GZ0938")(usage) &&
					Str.includes("committed migration folder")(usage),
				"grizzle --help documents ready and check undrafted"
			)
			return
		case "GZ0938 notInstalled with pending folders":
			assert.deepEqual(
				diagnosticOf(
					new NotReady({
						configFile: "grizzle.config.ts",
						installations: [
							{
								root: "Shop",
								shortfall: {
									kind: "notInstalled",
									buildContract: contractA,
									pendingFolders: ["1_init"]
								}
							}
						]
					})
				),
				{
					lines: [
						`Shop GZ0938 database is not ready for contract ${contractA}: installation is not installed in this database (pending folders: 1_init; run grizzle migrate grizzle.config.ts --lock-wait <seconds>)`
					],
					status: 1
				}
			)
			return
		case "GZ0938 notInstalled with no folders":
			assert.deepEqual(
				diagnosticOf(
					new NotReady({
						configFile: "grizzle.config.ts",
						installations: [
							{
								root: "Shop",
								shortfall: { kind: "notInstalled", buildContract: contractA, pendingFolders: [] }
							}
						]
					})
				),
				{
					lines: [
						`Shop GZ0938 database is not ready for contract ${contractA}: installation is not installed in this database (no committed folders on disk; run grizzle migrate new grizzle.config.ts <name> then grizzle migrate grizzle.config.ts --lock-wait <seconds>)`
					],
					status: 1
				}
			)
			return
		case "GZ0938 notReadyState":
			assert.deepEqual(
				diagnosticOf(
					new NotReady({
						configFile: "grizzle.config.ts",
						installations: [
							{
								root: "Shop",
								shortfall: {
									kind: "notReadyState",
									buildContract: contractA,
									state: "migrating_crossing",
									folder: ""
								}
							}
						]
					})
				),
				{
					lines: [
						`Shop GZ0938 database is not ready for contract ${contractA}: installation state is migrating_crossing, not ready (a migration is in progress or fenced)`
					],
					status: 1
				}
			)
			return
		case "GZ0938 notReadyState with folder":
			assert.deepEqual(
				diagnosticOf(
					new NotReady({
						configFile: "grizzle.config.ts",
						installations: [
							{
								root: "Shop",
								shortfall: {
									kind: "notReadyState",
									buildContract: contractA,
									state: "applying_serving",
									folder: "2_v2"
								}
							}
						]
					})
				),
				{
					lines: [
						`Shop GZ0938 database is not ready for contract ${contractA}: installation state is applying_serving (folder 2_v2), not ready (a migration is in progress or fenced)`
					],
					status: 1
				}
			)
			return
		case "GZ0938 contractNotAccepted with pending folders":
			assert.deepEqual(
				diagnosticOf(
					new NotReady({
						configFile: "grizzle.config.ts",
						installations: [
							{
								root: "Shop",
								shortfall: {
									kind: "contractNotAccepted",
									buildContract: contractB,
									acceptedContracts: [contractA],
									pendingFolders: ["2_v2"]
								}
							}
						]
					})
				),
				{
					lines: [
						`Shop GZ0938 database is not ready for contract ${contractB}: accepted contracts are ${contractA} (pending folders: 2_v2; run grizzle migrate grizzle.config.ts --lock-wait <seconds>)`
					],
					status: 1
				}
			)
			return
		case "GZ0938 contractNotAccepted with no pending folders":
			assert.deepEqual(
				diagnosticOf(
					new NotReady({
						configFile: "grizzle.config.ts",
						installations: [
							{
								root: "Shop",
								shortfall: {
									kind: "contractNotAccepted",
									buildContract: contractA,
									acceptedContracts: [contractB],
									pendingFolders: []
								}
							}
						]
					})
				),
				{
					lines: [
						`Shop GZ0938 database is not ready for contract ${contractA}: accepted contracts are ${contractB} (no pending folders on disk; this build's contract has either been retired or not yet drafted)`
					],
					status: 1
				}
			)
			return
		case "GZ0938 contractNotAccepted with empty acceptedContracts":
			assert.deepEqual(
				diagnosticOf(
					new NotReady({
						configFile: "grizzle.config.ts",
						installations: [
							{
								root: "Shop",
								shortfall: {
									kind: "contractNotAccepted",
									buildContract: contractA,
									acceptedContracts: [],
									pendingFolders: ["1_init"]
								}
							}
						]
					})
				),
				{
					lines: [
						`Shop GZ0938 database is not ready for contract ${contractA}: accepted contracts are none (pending folders: 1_init; run grizzle migrate grizzle.config.ts --lock-wait <seconds>)`
					],
					status: 1
				}
			)
			return
		case "GZ0938 multi-installation NotReady formats all unready roots":
			assert.deepEqual(
				diagnosticOf(
					new NotReady({
						configFile: "standards-prod/grizzle.config.ts",
						installations: [
							{
								root: "Alpha",
								shortfall: {
									kind: "notInstalled",
									buildContract: contractA,
									pendingFolders: ["1_init"]
								}
							},
							{
								root: "Blueprint",
								shortfall: {
									kind: "contractNotAccepted",
									buildContract: contractB,
									acceptedContracts: [contractA],
									pendingFolders: ["3_grizzle_a5d08f23"]
								}
							}
						]
					})
				),
				{
					lines: [
						`Alpha GZ0938 database is not ready for contract ${contractA}: installation is not installed in this database (pending folders: 1_init; run grizzle migrate standards-prod/grizzle.config.ts --lock-wait <seconds>)`,
						`Blueprint GZ0938 database is not ready for contract ${contractB}: accepted contracts are ${contractA} (pending folders: 3_grizzle_a5d08f23; run grizzle migrate standards-prod/grizzle.config.ts --lock-wait <seconds>)`
					],
					status: 1
				}
			)
			return
		case "GZ0938 memberMissing":
			assert.deepEqual(
				diagnosticOf(
					new NotReady({
						configFile: "grizzle.config.ts",
						installations: [
							{
								root: "Shop",
								shortfall: {
									kind: "memberMissing",
									buildContract: contractA,
									login: "l__Shop__worker",
									expectedMember: memberA2
								}
							}
						]
					})
				),
				{
					lines: [
						`Shop GZ0938 database is not ready for contract ${contractA}: accepted contract lacks login role l__Shop__worker (expected member ${memberA2})`
					],
					status: 1
				}
			)
			return
		case "GZ0938 memberMismatch":
			assert.deepEqual(
				diagnosticOf(
					new NotReady({
						configFile: "grizzle.config.ts",
						installations: [
							{
								root: "Shop",
								shortfall: {
									kind: "memberMismatch",
									buildContract: contractA,
									login: "l__Shop__web",
									expectedMember: memberA1,
									actualMember: memberWrong
								}
							}
						]
					})
				),
				{
					lines: [
						`Shop GZ0938 database is not ready for contract ${contractA}: login role l__Shop__web member is ${memberWrong}, expected ${memberA1}`
					],
					status: 1
				}
			)
			return
		case "GZ0939 bindingUnloaded":
			assert.deepEqual(
				diagnosticOf(
					new BindingUnloaded({
						at: "shop.schema.g.js",
						detail: "does not exist; run grizzle generate"
					})
				),
				{
					lines: ["shop.schema.g.js GZ0939 does not exist; run grizzle generate"],
					status: 1
				}
			)
			return
		case "GZ0937 contractChanged":
			assert.deepEqual(
				diagnosticOf(
					new Undrafted({
						configFile: "grizzle.config.ts",
						installations: [
							{
								root: "Shop",
								state: {
									kind: "contractChanged",
									latest: "1_init",
									committedContract: contractA,
									compiledContract: contractB
								}
							}
						]
					})
				),
				{
					lines: [
						`migrations/Shop/1_init GZ0937 does not match the current build (compiled contract ${contractB} differs from committed ${contractA}): run grizzle migrate new grizzle.config.ts <name>`
					],
					status: 1
				}
			)
			return
		case "GZ0941 internalsFormatOutdated":
			assert.deepEqual(
				diagnosticOf(
					new InternalsFormatOutdated({
						configFile: "grizzle.config.ts",
						command: "ready",
						installations: [{ root: "Shop", format: "v1" }]
					})
				),
				{
					lines: [
						"Shop GZ0941 internals format is v1, expected v2: run grizzle migrate grizzle.config.ts --lock-wait <seconds> before grizzle ready"
					],
					status: 1
				}
			)
			assert.deepEqual(
				diagnosticOf(
					new InternalsFormatOutdated({
						configFile: "grizzle.config.ts",
						command: "drain",
						installations: [{ root: "Shop", format: "v2DrainingState" }]
					})
				),
				{
					lines: [
						"Shop GZ0941 internals format v1 -> v2 upgrade is incomplete (retired v1 state column pending drop): run grizzle migrate grizzle.config.ts --lock-wait <seconds> before grizzle drain"
					],
					status: 1
				}
			)
			return
	}
}

/** `grizzle ready`'s CLI parsing, usage text, and diagnostic lines for GZ0937, GZ0938, and GZ0939 match specification. */
export const readyCommandParsesAndFormatsDiagnostics = property.exhaust(
	finite((source) => source.draw(element(cliCases))),
	{
		needs: {},
		situations: [...cliCases] satisfies ReadonlyArray<Reached<CliCase>>,
		check: (_, c: Case<CliCase>) => (item) =>
			Effect.sync(() => {
				c.note(item)
				judgeCliCase(item)
			}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/command.ts usage/parseCommand and packages/cli/src/errors.ts diagnosticOf"
		},
		box: "ready argument parsing, usage documentation, and every GZ0937/GZ0938/GZ0939 diagnostic variant (15 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/command.ts",
				original:
					'\t\tcase "ready":\n\t\t\treturn { kind: "named", sub: name, words: name, args: after }',
				replacement: '\t\tcase "ready":\n\t\t\treturn { kind: "unnamed" }',
				why: "Disabling the ready command arm rejects grizzle ready <config> as an unknown command."
			}
		]
	}
)

const evalCases = [
	"ready-single-accepted",
	"ready-open-window-multi-login",
	"unready-migrating-state",
	"unready-failed-state",
	"unready-contract-absent",
	"unready-member-missing",
	"unready-member-mismatch"
] as const

type EvalCase = (typeof evalCases)[number]

/** `evaluateReady` accepts iff `state === "ready"`, `buildContract` is accepted, and every login role member matches. */
export const evaluateReadyEnforcesExactFenceAgreement = property.exhaust(
	finite((source) => source.draw(element(evalCases))),
	{
		needs: {},
		situations: [...evalCases] satisfies ReadonlyArray<Reached<EvalCase>>,
		check: (_, c: Case<EvalCase>) => (mode) =>
			Effect.sync(() => {
				c.note(mode)
				const buildMembers: readonly [BuildLoginMember, ...Array<BuildLoginMember>] = [
					{ login: "l__Shop__web", member: memberA1 },
					{ login: "l__Shop__worker", member: memberA2 }
				]
				const fullMembers: ReadonlyArray<LiveContractMember> = [
					{ contract: contractA, login: "l__Shop__web", member: memberA1 },
					{ contract: contractA, login: "l__Shop__worker", member: memberA2 },
					{ contract: contractB, login: "l__Shop__web", member: memberWrong }
				]
				switch (mode) {
					case "ready-single-accepted":
						assert.deepEqual(
							evaluateReady(contractA, buildMembers, "ready", [contractA], fullMembers, [], ""),
							{ kind: "ready" }
						)
						return
					case "ready-open-window-multi-login":
						assert.deepEqual(
							evaluateReady(
								contractA,
								buildMembers,
								"ready",
								[contractA, contractB],
								fullMembers,
								[],
								""
							),
							{ kind: "ready" }
						)
						return
					case "unready-migrating-state":
						assert.deepEqual(
							evaluateReady(
								contractA,
								buildMembers,
								"migrating_crossing",
								[contractA],
								fullMembers,
								[],
								""
							),
							{
								kind: "unready",
								shortfall: {
									kind: "notReadyState",
									buildContract: contractA,
									state: "migrating_crossing",
									folder: ""
								} satisfies ReadyShortfall
							}
						)
						return
					case "unready-failed-state":
						assert.deepEqual(
							evaluateReady(
								contractA,
								buildMembers,
								"staging",
								[contractA],
								fullMembers,
								[],
								"2_v2"
							),
							{
								kind: "unready",
								shortfall: {
									kind: "notReadyState",
									buildContract: contractA,
									state: "staging",
									folder: "2_v2"
								} satisfies ReadyShortfall
							}
						)
						return
					case "unready-contract-absent":
						assert.deepEqual(
							evaluateReady(
								contractA,
								buildMembers,
								"ready",
								[contractB],
								fullMembers,
								["2_v2"],
								""
							),
							{
								kind: "unready",
								shortfall: {
									kind: "contractNotAccepted",
									buildContract: contractA,
									acceptedContracts: [contractB],
									pendingFolders: ["2_v2"]
								} satisfies ReadyShortfall
							}
						)
						return
					case "unready-member-missing":
						assert.deepEqual(
							evaluateReady(
								contractA,
								buildMembers,
								"ready",
								[contractA],
								[{ contract: contractA, login: "l__Shop__web", member: memberA1 }],
								[],
								""
							),
							{
								kind: "unready",
								shortfall: {
									kind: "memberMissing",
									buildContract: contractA,
									login: "l__Shop__worker",
									expectedMember: memberA2
								} satisfies ReadyShortfall
							}
						)
						return
					case "unready-member-mismatch":
						assert.deepEqual(
							evaluateReady(
								contractA,
								buildMembers,
								"ready",
								[contractA],
								[
									{ contract: contractA, login: "l__Shop__web", member: memberWrong },
									{ contract: contractA, login: "l__Shop__worker", member: memberA2 }
								],
								[],
								""
							),
							{
								kind: "unready",
								shortfall: {
									kind: "memberMismatch",
									buildContract: contractA,
									login: "l__Shop__web",
									expectedMember: memberA1,
									actualMember: memberWrong
								} satisfies ReadyShortfall
							}
						)
						return
				}
			}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/ready.ts evaluateReady and Migrate.AdminFunctions.acceptedWhileServing"
		},
		box: "single accepted contract, open-window multi-login role accepted, migrating_crossing state, staging state with folder, absent contract, missing member, and mismatched member (7 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\tif (state !== "ready") {\n\t\treturn {\n\t\t\tkind: "unready",\n\t\t\tshortfall: { kind: "notReadyState", buildContract, state, folder: activeFolder }\n\t\t}\n\t}',
				replacement:
					'\tif (false) {\n\t\treturn {\n\t\t\tkind: "unready",\n\t\t\tshortfall: { kind: "notReadyState", buildContract, state, folder: activeFolder }\n\t\t}\n\t}',
				why: "Ignoring installation lifecycle tag reports ready even while the installation is fenced or staging."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\tif (!Arr.contains(acceptedContracts, buildContract)) {",
				replacement: "\tif (false) {",
				why: "Skipping the accepted_contract membership check passes unmigrated or retired contracts."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\tif (actual !== bm.member) {",
				replacement: '\t\tif (actual === "") {',
				why: "Skipping the contract_member digest equality check accepts corrupted login role members."
			}
		]
	}
)

const buildReportJson = (report: BuildReport): string =>
	`${textOf({
		admin: report.admin,
		bundle: report.bundle,
		clients: report.clients,
		documents: report.documents,
		engine: report.engine,
		format: "grizzle.build",
		modules: report.modules,
		publications: report.publications,
		root: report.root,
		version: 1
	})}\n`

const parseBuildCases = [
	"valid-all-categories",
	"valid-no-publications",
	"missing-trailing-newline",
	"double-trailing-newline",
	"wrong-format-named",
	"wrong-version-named",
	"missing-top-level-member",
	"extra-top-level-member",
	"wrong-root",
	"invalid-admin-hex",
	"invalid-bundle-hex",
	"invalid-engine-hex",
	"module-not-ending-in-ts",
	"module-extra-key",
	"module-invalid-js-hex",
	"module-invalid-dts-hex",
	"client-invalid-login-segment",
	"client-extra-key",
	"client-invalid-sha256",
	"document-invalid-kind",
	"document-invalid-name-segment",
	"document-extra-key",
	"document-invalid-sha256",
	"publications-none-extra-key",
	"publications-present-extra-key",
	"publications-present-invalid-sha256",
	"publications-invalid-kind",
	"bundle-digest-fixed-cross-language-vector"
] as const

type ParseBuildCase = (typeof parseBuildCases)[number]

/**
 * `parseBuildReport` enforces the single canonical byte form (canonical JSON + single trailing `\n`), names
 * unsupported `format`/`version` explicitly, validates every member (`engine`, `bundle`, `admin`, entries), and
 * `bundleDigest` matches the fixed literal cross-language vector pinned identically in Idris
 * (`compiler/test/compile/src/PipelineIndexHistoryTest.idr`).
 */
export const parseBuildReportEnforcesSingleCanonicalByteFormAndExactMembers = property.exhaust(
	finite((source) => source.draw(element(parseBuildCases))),
	{
		needs: {},
		situations: [...parseBuildCases] satisfies ReadonlyArray<Reached<ParseBuildCase>>,
		check: (_, c: Case<ParseBuildCase>) => (mode) =>
			Effect.sync(() => {
				c.note(mode)
				const validObj = {
					admin: contractA,
					bundle: contractB,
					clients: [{ login: "app", sha256: memberA1 }],
					documents: [
						{ kind: "mcp", name: "app", sha256: memberA1 },
						{ kind: "openapi", name: "app", sha256: memberA2 }
					],
					engine: testEngineId,
					format: "grizzle.build",
					modules: [{ dts: memberA2, js: memberA1, module: "app.schema.ts" }],
					publications: { kind: "present", sha256: memberA1 },
					root: "Shop",
					version: 1
				}
				const validText = `${textOf(validObj)}\n`
				switch (mode) {
					case "valid-all-categories": {
						const res = parseBuildReport(validText, "Shop")
						assert.equal(res.kind, "ok")
						if (res.kind === "ok") {
							assert.equal(res.report.root, "Shop")
							assert.equal(res.report.engine, testEngineId)
							assert.equal(res.report.modules.length, 1)
							assert.equal(res.report.clients.length, 1)
							assert.equal(res.report.documents.length, 2)
							assert.deepEqual(res.report.publications, { kind: "present", sha256: memberA1 })
						}
						return
					}
					case "valid-no-publications": {
						const res = parseBuildReport(
							`${textOf({ ...validObj, publications: { kind: "none" } })}\n`,
							"Shop"
						)
						assert.equal(res.kind, "ok")
						if (res.kind === "ok") {
							assert.deepEqual(res.report.publications, { kind: "none" })
						}
						return
					}
					case "missing-trailing-newline": {
						const res = parseBuildReport(textOf(validObj), "Shop")
						assert.equal(res.kind, "malformed")
						if (res.kind === "malformed") {
							assert.ok(Str.includes("trailing newline")(res.detail))
						}
						return
					}
					case "double-trailing-newline": {
						const res = parseBuildReport(`${validText}\n`, "Shop")
						assert.equal(res.kind, "malformed")
						return
					}
					case "wrong-format-named": {
						const res = parseBuildReport(
							`${textOf({ ...validObj, format: "grizzle.other" })}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						if (res.kind === "malformed") {
							assert.ok(
								Str.includes("format")(res.detail) && Str.includes("grizzle.other")(res.detail)
							)
						}
						return
					}
					case "wrong-version-named": {
						const res = parseBuildReport(`${textOf({ ...validObj, version: 2 })}\n`, "Shop")
						assert.equal(res.kind, "malformed")
						if (res.kind === "malformed") {
							assert.ok(Str.includes("version")(res.detail) && Str.includes("2")(res.detail))
						}
						return
					}
					case "missing-top-level-member": {
						const res = parseBuildReport('{"format":"grizzle.build","version":1}\n', "Shop")
						assert.equal(res.kind, "malformed")
						return
					}
					case "extra-top-level-member": {
						const res = parseBuildReport(`${textOf({ ...validObj, extra: 1 })}\n`, "Shop")
						assert.equal(res.kind, "malformed")
						return
					}
					case "wrong-root": {
						const res = parseBuildReport(validText, "Other")
						assert.equal(res.kind, "malformed")
						return
					}
					case "invalid-admin-hex": {
						const res = parseBuildReport(`${textOf({ ...validObj, admin: "bad" })}\n`, "Shop")
						assert.equal(res.kind, "malformed")
						return
					}
					case "invalid-bundle-hex": {
						const res = parseBuildReport(`${textOf({ ...validObj, bundle: "bad" })}\n`, "Shop")
						assert.equal(res.kind, "malformed")
						return
					}
					case "invalid-engine-hex": {
						const res = parseBuildReport(`${textOf({ ...validObj, engine: "dev" })}\n`, "Shop")
						assert.equal(res.kind, "malformed")
						return
					}
					case "module-not-ending-in-ts": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								modules: [{ dts: memberA2, js: memberA1, module: "app.schema.js" }]
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "module-extra-key": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								modules: [{ dts: memberA2, extra: 1, js: memberA1, module: "app.schema.ts" }]
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "module-invalid-js-hex": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								modules: [{ dts: memberA2, js: "bad", module: "app.schema.ts" }]
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "module-invalid-dts-hex": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								modules: [{ dts: "bad", js: memberA1, module: "app.schema.ts" }]
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "client-invalid-login-segment": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								clients: [{ login: "../evil", sha256: memberA1 }]
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "client-extra-key": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								clients: [{ extra: 1, login: "app", sha256: memberA1 }]
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "client-invalid-sha256": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								clients: [{ login: "app", sha256: "bad" }]
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "document-invalid-kind": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								documents: [{ kind: "graphql", name: "app", sha256: memberA1 }]
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "document-invalid-name-segment": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								documents: [{ kind: "openapi", name: "../evil", sha256: memberA1 }]
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "document-extra-key": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								documents: [{ extra: 1, kind: "openapi", name: "app", sha256: memberA1 }]
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "document-invalid-sha256": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								documents: [{ kind: "mcp", name: "app", sha256: "bad" }]
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "publications-none-extra-key": {
						const res = parseBuildReport(
							`${textOf({ ...validObj, publications: { extra: 1, kind: "none" } })}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "publications-present-extra-key": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								publications: { extra: 1, kind: "present", sha256: memberA1 }
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "publications-present-invalid-sha256": {
						const res = parseBuildReport(
							`${textOf({
								...validObj,
								publications: { kind: "present", sha256: "bad" }
							})}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "publications-invalid-kind": {
						const res = parseBuildReport(
							`${textOf({ ...validObj, publications: { kind: "other" } })}\n`,
							"Shop"
						)
						assert.equal(res.kind, "malformed")
						return
					}
					case "bundle-digest-fixed-cross-language-vector": {
						const entry = {
							root: "Shop",
							planAdvice: "off" as const,
							installer: "bootstrapSuperuser" as const,
							descriptionText: '{"root":"Shop"}',
							emitText: '{"exports":[]}',
							historyText: '{"kind":"fresh"}'
						}
						const fixedExpected = "0b6c5c74f494eb2c4c701c02fa6f8cdcd408442cf5a6274f9a97c0108ad28e62"
						assert.equal(bundleDigest(contractA, [entry]), fixedExpected)
						assert.notEqual(bundleDigest(contractB, [entry]), fixedExpected)
						assert.notEqual(bundleDigest(contractA, [{ ...entry, root: "Peer" }]), fixedExpected)
						assert.notEqual(
							bundleDigest(contractA, [{ ...entry, planAdvice: "on" }]),
							fixedExpected
						)
						assert.notEqual(
							bundleDigest(contractA, [{ ...entry, installer: "managedAdministrator" }]),
							fixedExpected
						)
						assert.notEqual(
							bundleDigest(contractA, [{ ...entry, descriptionText: '{"root":"Other"}' }]),
							fixedExpected
						)
						assert.notEqual(
							bundleDigest(contractA, [{ ...entry, emitText: '{"exports":["x"]}' }]),
							fixedExpected
						)
						assert.notEqual(
							bundleDigest(contractA, [
								{ ...entry, historyText: '{"kind":"installed","snapshot":{}}' }
							]),
							fixedExpected
						)
						const fixedExpected2 =
							"64653de485a734486a13d0296912e040ff5d652387f90fe5f288605e8d87169c"
						assert.equal(
							bundleDigest(contractB, [
								{
									root: "Alpha",
									planAdvice: "on",
									installer: "managedAdministrator",
									descriptionText: '{"root":"Alpha"}',
									emitText: '{"exports":["a"]}',
									historyText: '{"kind":"installed","snapshot":{"v":1}}'
								},
								{
									root: "Beta",
									planAdvice: "on",
									installer: "managedAdministrator",
									descriptionText: '{"root":"Beta"}',
									emitText: '{"exports":["b"]}',
									historyText: '{"kind":"following","previous":{"v":1},"snapshot":{"v":2}}'
								}
							]),
							fixedExpected2
						)
						return
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/build-report.ts parseBuildReport and fixed cross-language bundleDigest vector shared with compiler/test/compile/src/PipelineIndexHistoryTest.idr"
		},
		box: "single canonical byte form, explicit format/version refusals, every entry-shape invariant of parseBuildReport (including engine hex), and fixed cross-language bundleDigest vector (28 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/build-report.ts",
				original: '\tif (!Str.endsWith("\\n")(text)) {',
				replacement: "\tif (false) {",
				why: "Accepting build.json without its trailing newline admits two byte forms of one canonical file."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original: '\tif (fmt !== "grizzle.build") {',
				replacement: "\tif (false) {",
				why: "Skipping format verification accepts another format's JSON document as a build report."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original: "\tif (ver !== 1) {",
				replacement: "\tif (false) {",
				why: "Skipping version verification accepts an unsupported future or older build report version."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original: '\t\t!hasExactKeys(v, [\n\t\t\t"admin",',
				replacement: '\t\tfalse && !hasExactKeys(v, [\n\t\t\t"admin",',
				why: "Skipping exact top-level member validation accepts extra or missing keys in build.json."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original: '\t\tv["root"] !== expectedRoot ||',
				replacement: "\t\tfalse ||",
				why: "Skipping root matching accepts another installation's reports/<root>/build.json."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original: "\t\t!isHex32(engine) ||",
				replacement: '\t\ttypeof engine !== "string" ||',
				why: "Skipping isHex32(engine) accepts malformed or unstamped engine identities in build.json."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original:
					'\t\tif (typeof mod !== "string" || !Str.endsWith(".ts")(mod) || !isHex32(js) || !isHex32(dts)) {',
				replacement: '\t\tif (typeof mod !== "string" || !isHex32(js) || !isHex32(dts)) {',
				why: "Omitting the .ts suffix check admits malformed module paths whose stem slicing corrupts paths."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original:
					'\t\tif (typeof login !== "string" || !isOwnedSegment(login) || !isHex32(digest)) {',
				replacement: '\t\tif (typeof login !== "string" || !isHex32(digest)) {',
				why: "Omitting isOwnedSegment(login) admits path traversal segments in clients entries."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original:
					'\t\tconst kind = entry["kind"]\n\t\tconst name = entry["name"]\n\t\tconst digest = entry["sha256"]\n\t\tif (\n\t\t\t(kind !== "mcp" && kind !== "openapi") ||',
				replacement:
					'\t\tconst kind = entry["kind"] === "mcp" ? "mcp" : "openapi"\n\t\tconst name = entry["name"]\n\t\tconst digest = entry["sha256"]\n\t\tif (\n\t\t\tfalse ||',
				why: "Coercing unknown document kinds to openapi instead of refusing admits unsupported document directories in build.json."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original: "\t\t\t!isOwnedSegment(name) ||",
				replacement: "\t\t\tfalse ||",
				why: "Omitting isOwnedSegment(name) admits path traversal segments in documents entries."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original:
					'\tif (rawPublications["kind"] === "none" && hasExactKeys(rawPublications, ["kind"])) {',
				replacement: '\tif (rawPublications["kind"] === "none") {',
				why: "Omitting exact keys on publications kind=none admits unexpected members."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original:
					'\t\thasExactKeys(rawPublications, ["kind", "sha256"]) &&\n\t\tisHex32(rawPublications["sha256"])',
				replacement: '\t\tisHex32(rawPublications["sha256"])',
				why: "Omitting exact keys on publications kind=present admits unexpected members."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "\t\t\tencoder.encode(engineIdentity),",
				replacement: '\t\t\tencoder.encode("fixed"),',
				why: "Omitting engineIdentity from bundleDigest accepts stale build reports generated before a compiler repin."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "\t\t\t\tencoder.encode(e.root),",
				replacement: '\t\t\t\tencoder.encode(""),',
				why: "Omitting root from bundleDigest collides build digests across installations with different roots."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "\t\t\t\tencoder.encode(e.planAdvice),",
				replacement: '\t\t\t\tencoder.encode(""),',
				why: "Omitting planAdvice from bundleDigest accepts build reports generated under a different planAdvice setting."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "\t\t\t\tencoder.encode(e.installer),",
				replacement: '\t\t\t\tencoder.encode(""),',
				why: "Omitting installer from bundleDigest accepts build reports generated under a different installer setting."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "\t\t\t\tencoder.encode(e.descriptionText),",
				replacement: '\t\t\t\tencoder.encode(""),',
				why: "Omitting descriptionText from bundleDigest accepts build reports generated from different schema modules."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "\t\t\t\tencoder.encode(e.emitText),",
				replacement: '\t\t\t\tencoder.encode(""),',
				why: "Omitting emitText from bundleDigest accepts build reports generated from different emit bindings."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "\t\t\t\tencoder.encode(e.historyText)",
				replacement: '\t\t\t\tencoder.encode("")',
				why: "Omitting historyText from bundleDigest accepts build reports generated under a different migration history."
			}
		]
	}
)

const buildAuditCases = [
	"valid-multi-module-build",
	"valid-http-mcp-and-publications-build",
	"valid-outside-package-module-build",
	"valid-absent-engine-build",
	"valid-legacy-v5-head-snapshot",
	"unrecorded-file-beside-non-emitting-local-module",
	"non-emitting-package-module-without-generated-js",
	"unrecorded-file-beside-non-emitting-package-module-inside-project",
	"missing-manifest",
	"malformed-manifest",
	"missing-build-report",
	"malformed-build-report",
	"build-report-missing-newline",
	"build-report-wrong-format",
	"build-report-wrong-version",
	"build-report-extra-field",
	"build-report-wrong-root",
	"build-report-stale-bundle-digest",
	"build-report-different-history-bundle-digest",
	"build-report-different-engine-identity",
	"absent-engine-stale-bundle-digest",
	"absent-engine-mismatched-cross-root-engine",
	"build-report-unemitted-module",
	"build-report-omits-emitted-module",
	"build-report-duplicate-module",
	"build-report-duplicate-client",
	"build-report-duplicate-document",
	"missing-build-report-in-manifest",
	"stale-extra-report-in-manifest",
	"stale-extra-login-in-same-module",
	"stale-extra-login-in-query-only-module",
	"duplicate-login-role-exported-twice",
	"stale-extra-js-module-in-manifest",
	"stale-extra-js-module-of-another-name-in-manifest",
	"stale-extra-admin-in-manifest",
	"stale-extra-client-in-manifest",
	"stale-extra-mcp-in-manifest",
	"missing-js-module-in-manifest",
	"missing-admin-in-manifest",
	"missing-client-in-manifest",
	"missing-login-export-in-generated-js",
	"edited-login-role-name-in-js",
	"edited-call-gate-in-js",
	"stale-js-disagrees-with-head-snapshot",
	"generated-js-beside-non-emitting-package-module",
	"missing-committed-snapshot",
	"malformed-head-snapshot",
	"head-snapshot-without-contract",
	"head-snapshot-invalid-contract",
	"head-snapshot-invalid-advice-mode",
	"non-head-snapshot-of-another-root",
	"non-head-snapshot-wrong-ordinal",
	"non-head-snapshot-wrong-format",
	"non-head-snapshot-wrong-version",
	"non-head-snapshot-missing-contract",
	"non-head-snapshot-invalid-contract",
	"malformed-non-head-snapshot",
	"head-snapshot-advice-mode-mismatch",
	"head-snapshot-description-mismatch",
	"described-input-lacks-canonical-description-or-emit",
	"stale-admin-content-differs",
	"stale-js-body-differs",
	"stale-dts-body-differs",
	"stale-outside-package-js-differs",
	"stale-outside-package-dts-differs",
	"missing-outside-package-dts-on-disk",
	"missing-dts-on-disk",
	"missing-client-on-disk",
	"stale-client-differs",
	"stale-openapi-differs",
	"stale-mcp-differs",
	"stale-publications-differs"
] as const

type BuildAuditCase = (typeof buildAuditCases)[number]

type PassingAuditCase =
	| "valid-multi-module-build"
	| "valid-http-mcp-and-publications-build"
	| "valid-outside-package-module-build"
	| "valid-absent-engine-build"
	| "valid-legacy-v5-head-snapshot"
	| "unrecorded-file-beside-non-emitting-local-module"
	| "non-emitting-package-module-without-generated-js"
	| "unrecorded-file-beside-non-emitting-package-module-inside-project"

type RefusedAuditCase = Exclude<BuildAuditCase, PassingAuditCase>

/** Exact refusal tag, error code, location (`at`), status, and cause text for every refused build-audit mode. */
const refusalOf: Readonly<
	Record<
		RefusedAuditCase,
		readonly [
			tag:
				| "BindingUnloaded"
				| "AdminUnloaded"
				| "ManifestMalformed"
				| "SnapshotMissing"
				| "SnapshotMalformed"
				| "Diverged"
				| "EngineFault",
			code: string,
			at: string,
			cause: string,
			status: 1 | 70
		]
	>
> = {
	"missing-manifest": ["BindingUnloaded", "GZ0939", "grizzle.generated.json", "does not exist", 1],
	"malformed-manifest": [
		"ManifestMalformed",
		"GZ0908",
		"grizzle.generated.json",
		"record of generated files is malformed",
		1
	],
	"missing-build-report": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"does not exist",
		1
	],
	"malformed-build-report": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"is no generated build report",
		1
	],
	"build-report-missing-newline": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"missing trailing newline",
		1
	],
	"build-report-wrong-format": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"unsupported build report format grizzle.other",
		1
	],
	"build-report-wrong-version": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"unsupported build report version 2",
		1
	],
	"build-report-extra-field": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"is no generated build report",
		1
	],
	"build-report-wrong-root": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"is no generated build report",
		1
	],
	"build-report-stale-bundle-digest": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"was generated from different schema modules, history, configuration, or compiler",
		1
	],
	"build-report-different-history-bundle-digest": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"was generated from different schema modules, history, configuration, or compiler",
		1
	],
	"build-report-different-engine-identity": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		`was generated by engine ${memberWrong}; the engine installed at ${testEngineAt} is ${testEngineId}; if the checkout was generated by the newer engine, reinstall the engine; otherwise run grizzle generate`,
		1
	],
	"absent-engine-stale-bundle-digest": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"was generated from different schema modules, history, configuration, or compiler",
		1
	],
	"absent-engine-mismatched-cross-root-engine": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"was generated by a different compiler than another installation in this project",
		1
	],
	"build-report-unemitted-module": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"lists module ../rogue.schema.ts, which Shop does not emit",
		1
	],
	"build-report-omits-emitted-module": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"omits emitted module worker.schema.ts",
		1
	],
	"build-report-duplicate-module": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"lists module app.schema.ts twice",
		1
	],
	"build-report-duplicate-client": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"lists client app twice",
		1
	],
	"build-report-duplicate-document": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"lists document openapi/app twice",
		1
	],
	"missing-build-report-in-manifest": [
		"BindingUnloaded",
		"GZ0939",
		`reports/Shop/${buildReportName}`,
		"is not recorded in",
		1
	],
	"stale-extra-report-in-manifest": [
		"BindingUnloaded",
		"GZ0939",
		"reports/Shop/stale.txt",
		"for no report declared by the build",
		1
	],
	"stale-extra-login-in-same-module": [
		"BindingUnloaded",
		"GZ0939",
		"app.schema.g.js",
		"exports stale login role staleLegacy",
		1
	],
	"stale-extra-login-in-query-only-module": [
		"BindingUnloaded",
		"GZ0939",
		"worker.schema.g.js",
		"exports stale login role worker",
		1
	],
	"duplicate-login-role-exported-twice": [
		"BindingUnloaded",
		"GZ0939",
		"Shop",
		"login role l__Shop__app is exported twice",
		1
	],
	"stale-extra-js-module-in-manifest": [
		"BindingUnloaded",
		"GZ0939",
		"removed.schema.g.js",
		"for no schema module declared by the configuration",
		1
	],
	"stale-extra-js-module-of-another-name-in-manifest": [
		"BindingUnloaded",
		"GZ0939",
		"old.g.js",
		"for no schema module declared by the configuration",
		1
	],
	"stale-extra-admin-in-manifest": [
		"BindingUnloaded",
		"GZ0939",
		"admin/OldRoot.ts",
		"for no installation declared by the configuration",
		1
	],
	"stale-extra-client-in-manifest": [
		"BindingUnloaded",
		"GZ0939",
		"clients/Shop/removed.client.g.ts",
		"for no HTTP endpoint declared by the configuration",
		1
	],
	"stale-extra-mcp-in-manifest": [
		"BindingUnloaded",
		"GZ0939",
		"mcp/Shop/removed.json",
		"for no MCP endpoint declared by the configuration",
		1
	],
	"missing-js-module-in-manifest": [
		"BindingUnloaded",
		"GZ0939",
		"app.schema.g.js",
		"is not recorded in",
		1
	],
	"missing-admin-in-manifest": [
		"AdminUnloaded",
		"GZ0915",
		"admin/Shop.ts",
		"is not recorded in",
		1
	],
	"missing-client-in-manifest": [
		"BindingUnloaded",
		"GZ0939",
		"clients/Shop/app.client.g.ts",
		"is not recorded in",
		1
	],
	"missing-login-export-in-generated-js": [
		"BindingUnloaded",
		"GZ0939",
		"worker.schema.g.js",
		"its export worker is no generated login role binding",
		1
	],
	"edited-login-role-name-in-js": [
		"BindingUnloaded",
		"GZ0939",
		"app.schema.g.js",
		"generated module differs from what grizzle generate wrote",
		1
	],
	"edited-call-gate-in-js": [
		"BindingUnloaded",
		"GZ0939",
		"app.schema.g.js",
		"generated module differs from what grizzle generate wrote",
		1
	],
	"stale-js-disagrees-with-head-snapshot": [
		"BindingUnloaded",
		"GZ0939",
		"migrations/Shop/1_init/snapshot.json",
		"differs from committed snapshot contract",
		1
	],
	"generated-js-beside-non-emitting-package-module": [
		"BindingUnloaded",
		"GZ0939",
		"../lib/idle.schema.g.js",
		"is generated output of a listed package module that emits nothing",
		1
	],
	"missing-committed-snapshot": [
		"SnapshotMissing",
		"GZ0906",
		"migrations/Shop/1_init",
		"holds no snapshot.json",
		1
	],
	"malformed-head-snapshot": [
		"SnapshotMalformed",
		"GZ0906",
		"migrations/Shop/1_init/snapshot.json",
		"no canonical JSON text",
		1
	],
	"head-snapshot-without-contract": [
		"SnapshotMalformed",
		"GZ0906",
		"migrations/Shop/1_init/snapshot.json",
		"states no generation contract",
		1
	],
	"head-snapshot-invalid-contract": [
		"SnapshotMalformed",
		"GZ0906",
		"migrations/Shop/1_init/snapshot.json",
		"states no generation contract",
		1
	],
	"head-snapshot-invalid-advice-mode": [
		"SnapshotMalformed",
		"GZ0906",
		"migrations/Shop/1_init/snapshot.json",
		"states no valid adviceMode",
		1
	],
	"non-head-snapshot-of-another-root": [
		"Diverged",
		"GZ0917",
		"migrations/Shop/1_init/snapshot.json",
		"expected a snapshot of Shop, generation 0",
		1
	],
	"non-head-snapshot-wrong-ordinal": [
		"Diverged",
		"GZ0917",
		"migrations/Shop/1_init/snapshot.json",
		"expected a snapshot of Shop, generation 0",
		1
	],
	"non-head-snapshot-wrong-format": [
		"Diverged",
		"GZ0917",
		"migrations/Shop/1_init/snapshot.json",
		"expected a version 5 grizzle snapshot",
		1
	],
	"non-head-snapshot-wrong-version": [
		"Diverged",
		"GZ0917",
		"migrations/Shop/1_init/snapshot.json",
		"expected a version 5 grizzle snapshot",
		1
	],
	"non-head-snapshot-missing-contract": [
		"SnapshotMalformed",
		"GZ0906",
		"migrations/Shop/1_init/snapshot.json",
		"states no generation contract",
		1
	],
	"non-head-snapshot-invalid-contract": [
		"SnapshotMalformed",
		"GZ0906",
		"migrations/Shop/1_init/snapshot.json",
		"states no generation contract",
		1
	],
	"malformed-non-head-snapshot": [
		"SnapshotMalformed",
		"GZ0906",
		"migrations/Shop/1_init/snapshot.json",
		"no canonical JSON text",
		1
	],
	"head-snapshot-advice-mode-mismatch": [
		"BindingUnloaded",
		"GZ0939",
		"migrations/Shop/1_init/snapshot.json",
		"committed snapshot planAdvice on differs from configuration planAdvice off",
		1
	],
	"head-snapshot-description-mismatch": [
		"BindingUnloaded",
		"GZ0939",
		"migrations/Shop/1_init/snapshot.json",
		"committed snapshot description differs from current schema modules",
		1
	],
	"described-input-lacks-canonical-description-or-emit": [
		"EngineFault",
		"GZ0920",
		"grizzle-compile",
		"lacks canonical description or emit",
		70
	],
	"stale-admin-content-differs": [
		"BindingUnloaded",
		"GZ0939",
		"admin/Shop.ts",
		"admin module differs from what grizzle generate wrote",
		1
	],
	"stale-js-body-differs": [
		"BindingUnloaded",
		"GZ0939",
		"app.schema.g.js",
		"generated module differs from what grizzle generate wrote",
		1
	],
	"stale-dts-body-differs": [
		"BindingUnloaded",
		"GZ0939",
		"app.schema.g.d.ts",
		"generated declaration differs from what grizzle generate wrote",
		1
	],
	"stale-outside-package-js-differs": [
		"BindingUnloaded",
		"GZ0939",
		"../lib/shop.schema.g.js",
		"generated module differs from what grizzle generate wrote",
		1
	],
	"stale-outside-package-dts-differs": [
		"BindingUnloaded",
		"GZ0939",
		"../lib/shop.schema.g.d.ts",
		"generated declaration differs from what grizzle generate wrote",
		1
	],
	"missing-outside-package-dts-on-disk": [
		"BindingUnloaded",
		"GZ0939",
		"../lib/shop.schema.g.d.ts",
		"does not exist",
		1
	],
	"missing-dts-on-disk": ["BindingUnloaded", "GZ0939", "app.schema.g.d.ts", "does not exist", 1],
	"missing-client-on-disk": [
		"BindingUnloaded",
		"GZ0939",
		"clients/Shop/app.client.g.ts",
		"does not exist",
		1
	],
	"stale-client-differs": [
		"BindingUnloaded",
		"GZ0939",
		"clients/Shop/app.client.g.ts",
		"generated HTTP client module differs from what grizzle generate wrote",
		1
	],
	"stale-openapi-differs": [
		"BindingUnloaded",
		"GZ0939",
		"openapi/Shop/app.json",
		"generated OpenAPI document differs from what grizzle generate wrote",
		1
	],
	"stale-mcp-differs": [
		"BindingUnloaded",
		"GZ0939",
		"mcp/Shop/app.json",
		"generated MCP catalogue differs from what grizzle generate wrote",
		1
	],
	"stale-publications-differs": [
		"BindingUnloaded",
		"GZ0939",
		"publications/Shop.json",
		"generated publications file differs from what grizzle generate wrote",
		1
	]
}

const adminHistoryKeys = [
	"lockCapacity",
	"extensionsAbsent",
	"installer",
	"unadministered",
	"largeObjects",
	"ownerForeign",
	"applied",
	"receipt",
	"install",
	"fence",
	"rollback",
	"serveFromReady",
	"serveRetry",
	"advanceStaging",
	"enterApplying",
	"advanceApplying",
	"finishApplying",
	"adviceMode",
	"withdraw",
	"accept",
	"contract",
	"member",
	"generation",
	"live",
	"drain",
	"connectGrantable",
	"installation",
	"accepted",
	"generations",
	"members"
] as const

const adminModuleText = (root: string, position: number, prefix: string): string => {
	const stmt = { name: "s", text: "SELECT 1", advice: "", params: [], columns: [] }
	const util = { utility: "SELECT 1" }
	const internals = `__grizzle__${root}`
	const q = `"${internals}"`
	const statements = Rec.fromEntries(Arr.map(adminHistoryKeys, (k) => [k, stmt] as const))
	return `${prefix}export const admin = ${JSON.stringify({
		format: "grizzle.admin",
		version: 4,
		root,
		internals,
		position,
		history: {
			migrationLocks: 42,
			lock: {
				utility: `LOCK TABLE ${q}.migration_history IN SHARE ROW EXCLUSIVE MODE NOWAIT`
			},
			retirement: {
				lock: {
					utility: `LOCK TABLE ${q}.accepted_contract IN ACCESS EXCLUSIVE MODE NOWAIT`
				}
			},
			...statements,
			formatUpgrade: {
				formatVersion: 2,
				formatDigest: contractA,
				v1Lock: util,
				installationLock: util,
				v1Install: stmt,
				v1Generation: stmt,
				v1Installation: stmt,
				v1Generations: stmt,
				ddlBeforeUpdate: [],
				updateRow: [],
				ddlAfterUpdate: [],
				ddlPhase2: [],
				functionsOff: [],
				functionsOn: [],
				invokerFunctions: []
			}
		}
	})}\n`
}

const manifestJson = (paths: ReadonlyArray<string>): string =>
	`{"files":[${Arr.join(
		Arr.map(Arr.sort(paths, textOrder), (p) => jsonString(p)),
		","
	)}],"format":"grizzle.generated","version":1}\n`

const loginBindingJs = (
	exportName: string,
	roleName: string,
	digest: string,
	internals: string
): string =>
	`export const ${exportName} = Object.freeze({ name: ${JSON.stringify(roleName)}, bindingFormatVersion: 1, contractId: ${JSON.stringify(digest)}, callGate: Object.freeze({ utility: ${JSON.stringify(`LOCK TABLE "${internals}".call_gate IN ACCESS SHARE MODE`)} }) })\n`

const appSchemaSource = `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4 }, (i) => [i.id])
export const Shop = g.schema("Shop", [Item], [])
export const clerk = g.principal("clerk", Shop, [], [], [], [], [], [g.policy(Item, g.allTuples)], [], [])
export const app = g.loginRole("app", Shop, [clerk], 4, 10_000)
`

const appSchemaWithArtifacts = `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4 }, (i) => [i.id])
export const sharedItems = g.publish("sharedItems", Item, (i) => [i.id])
export const Shop = g.schema("Shop", [Item], [sharedItems])
export const items = g.query("items", Shop).scans(Item).rule((r) => {
	const { i } = r.vars({ i: Item })
	return r.atom(Item, { id: i.id }).project({ id: i.id })
})
export const clerk = g.principal("clerk", Shop, [], [items], [], [], [], [g.policy(Item, g.allTuples)], [], [])
export const app = g.loginRole("app", Shop, [clerk], 4, 10_000)
export const api = g.http("api", Shop, app, clerk, [g.route(g.GET, items, () => ["items"])])
export const door = g.mcp("door", Shop, "Shop Door", "Shop tools", g.appsRead, [g.tool(items, "List items", g.unconfirmed, g.noView)], [], [])
`

const peerSchemaForGrant = `import * as g from "@bjornpagen/grizzle/schema"
import { sharedItems } from "./app.schema.ts"

export const Peer = g.schema("Peer", [], [])
export const peerReader = g.principal("peerReader", Peer, [], [], [], [], [], [], [], [])
export const peerApp = g.loginRole("peerApp", Peer, [peerReader], 4, 10_000)
export const grantItems = g.grant(sharedItems, [peerReader])
`

const workerSchemaWithLogin = `import * as g from "@bjornpagen/grizzle/schema"
import { Item, Shop } from "./app.schema.ts"

export const items = g.query("items", Shop).scans(Item).rule((r) => {
	const { i } = r.vars({ i: Item })
	return r.atom(Item, { id: i.id }).project({ id: i.id })
})
export const runner = g.principal("runner", Shop, [], [items], [], [], [], [g.policy(Item, g.allTuples)], [], [])
export const worker = g.loginRole("worker", Shop, [runner], 4, 10_000)
`

const workerSchemaQueryOnly = `import * as g from "@bjornpagen/grizzle/schema"
import { Item, Shop } from "./app.schema.ts"

export const items = g.query("items", Shop).scans(Item).rule((r) => {
	const { i } = r.vars({ i: Item })
	return r.atom(Item, { id: i.id }).project({ id: i.id })
})
`

const configSource = (modules: ReadonlyArray<string>): string => `export default {
	modules: [${Arr.join(Arr.map(modules, jsonString), ", ")}],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
}
`

const expectedTwoLoginContract = contractId([
	{ login: "l__Shop__app", member: Uint8Array.fromHex(memberA1) },
	{ login: "l__Shop__worker", member: Uint8Array.fromHex(memberA2) }
])

const expectedSingleLoginContract = contractId([
	{ login: "l__Shop__app", member: Uint8Array.fromHex(memberA1) }
])

const computeProjectBundleDigest = (
	project: Project,
	engineId: string,
	historyByRoot: ReadonlyMap<string, string>
) =>
	Effect.gen(function* () {
		const described = yield* describe(
			project,
			project.inputs.kind === "modules" ? project.inputs.modules : assert.fail("modules")
		)
		const sorted = Arr.sort(
			described,
			Order.mapInput(textOrder, (d: (typeof described)[number]) => d.input.description.root)
		)
		const entries = Arr.map(sorted, (d) => {
			const slices = readCanonicalFieldTexts(d.text, ["description", "emit"])
			const descriptionText =
				slices.kind === "read"
					? (slices.value.get("description") ?? assert.fail("description slice"))
					: assert.fail("canonical input")
			const emitText =
				slices.kind === "read"
					? (slices.value.get("emit") ?? assert.fail("emit slice"))
					: assert.fail("canonical input")
			return {
				root: d.input.description.root,
				planAdvice: project.planAdvice,
				installer: project.installer,
				descriptionText,
				emitText,
				historyText: historyByRoot.get(d.input.description.root) ?? historyText({ kind: "fresh" })
			}
		})
		return { bundle: bundleDigest(engineId, entries), described: sorted }
	})

/**
 * `loadReadyBuild` enforces `grizzle.generated.json` (via `manifestPathsOf`, shared with `generate.ts`),
 * compiler-emitted `reports/<root>/build.json` (`bundle` digest covering history & engine identity + raw-byte
 * SHA-256 of `admin/<root>.ts` and every emitted module, declaration, client, OpenAPI document, MCP catalogue, and
 * publications file), package modules, and all committed migration snapshots.
 */
export const loadReadyBuildCrossChecksGeneratedManifestAndLoginBindings = property.exhaust(
	finite((source) => source.draw(element(buildAuditCases))),
	{
		needs: { checkout: Checkout.dir },
		situations: [...buildAuditCases] satisfies ReadonlyArray<Reached<BuildAuditCase>>,
		check:
			({ checkout }, c: Case<BuildAuditCase>) =>
			(mode) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(mode)
						const checkoutRoot = yield* checkout
						const fs = yield* FileSystem.FileSystem
						const top = yield* fs.makeTempDirectoryScoped({
							prefix: `grizzle-ready-audit-${mode}-`
						})
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${top}/node_modules`)
						const dir = `${top}/app`
						yield* fs.makeDirectory(`${dir}/admin`, { recursive: true })
						yield* fs.makeDirectory(`${dir}/reports/Shop`, { recursive: true })

						const usesArtifacts =
							mode === "valid-http-mcp-and-publications-build" ||
							mode === "valid-legacy-v5-head-snapshot" ||
							mode === "absent-engine-mismatched-cross-root-engine" ||
							mode === "build-report-duplicate-client" ||
							mode === "build-report-duplicate-document" ||
							mode === "missing-client-in-manifest" ||
							mode === "missing-client-on-disk" ||
							mode === "stale-client-differs" ||
							mode === "stale-openapi-differs" ||
							mode === "stale-mcp-differs" ||
							mode === "stale-publications-differs"

						const usesOutsideEmittingPkg =
							mode === "valid-outside-package-module-build" ||
							mode === "stale-outside-package-js-differs" ||
							mode === "stale-outside-package-dts-differs" ||
							mode === "missing-outside-package-dts-on-disk"

						const hasOrphan = mode === "unrecorded-file-beside-non-emitting-local-module"
						const hasPackage =
							mode === "generated-js-beside-non-emitting-package-module" ||
							mode === "non-emitting-package-module-without-generated-js"
						const hasInsidePackage =
							mode === "unrecorded-file-beside-non-emitting-package-module-inside-project"
						const queryOnlyWorker = mode === "stale-extra-login-in-query-only-module"

						const modules = usesOutsideEmittingPkg
							? ["@t/lib/shop"]
							: usesArtifacts
								? ["app.schema.ts", "peer.schema.ts"]
								: hasOrphan
									? ["app.schema.ts", "worker.schema.ts", "orphan.schema.ts"]
									: hasPackage
										? ["app.schema.ts", "worker.schema.ts", "@t/lib/idle"]
										: hasInsidePackage
											? ["app.schema.ts", "worker.schema.ts", "@t/app/idle"]
											: ["app.schema.ts", "worker.schema.ts"]

						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configSource(modules))

						if (usesOutsideEmittingPkg) {
							yield* fs.makeDirectory(`${top}/lib`)
							yield* fs.makeDirectory(`${dir}/node_modules/@t`, { recursive: true })
							yield* fs.writeFileString(`${top}/lib/shop.schema.ts`, appSchemaSource)
							yield* fs.writeFileString(
								`${top}/lib/package.json`,
								'{"name":"@t/lib","type":"module","exports":{"./shop":"./shop.schema.ts"}}'
							)
							yield* fs.symlink(`${top}/lib`, `${dir}/node_modules/@t/lib`)
						} else {
							yield* fs.writeFileString(
								`${dir}/app.schema.ts`,
								usesArtifacts ? appSchemaWithArtifacts : appSchemaSource
							)
							if (usesArtifacts) {
								yield* fs.writeFileString(`${dir}/peer.schema.ts`, peerSchemaForGrant)
								yield* fs.makeDirectory(`${dir}/reports/Peer`, { recursive: true })
							} else {
								yield* fs.writeFileString(
									`${dir}/worker.schema.ts`,
									queryOnlyWorker ? workerSchemaQueryOnly : workerSchemaWithLogin
								)
							}
						}

						if (hasOrphan) {
							yield* fs.writeFileString(`${dir}/orphan.schema.ts`, "export const unused = 1\n")
							yield* fs.writeFileString(
								`${dir}/orphan.schema.g.js`,
								loginBindingJs("orphan", "l__Shop__orphan", memberWrong, "__grizzle__Shop")
							)
						}
						if (hasPackage) {
							yield* fs.makeDirectory(`${top}/lib`)
							yield* fs.makeDirectory(`${dir}/node_modules/@t`, { recursive: true })
							yield* fs.writeFileString(`${top}/lib/idle.schema.ts`, "export const unused = 1\n")
							yield* fs.writeFileString(
								`${top}/lib/package.json`,
								'{"name":"@t/lib","type":"module","exports":{"./idle":"./idle.schema.ts"}}'
							)
							yield* fs.symlink(`${top}/lib`, `${dir}/node_modules/@t/lib`)
						}
						if (mode === "generated-js-beside-non-emitting-package-module") {
							yield* fs.writeFileString(
								`${top}/lib/idle.schema.g.js`,
								loginBindingJs("idle", "l__Shop__idle", memberWrong, "__grizzle__Shop")
							)
						}
						if (hasInsidePackage) {
							yield* fs.writeFileString(
								`${dir}/package.json`,
								'{"name":"@t/app","type":"module","exports":{"./idle":"./idle.schema.ts"}}'
							)
							yield* fs.writeFileString(`${dir}/idle.schema.ts`, "export const unused = 1\n")
							yield* fs.writeFileString(
								`${dir}/idle.schema.g.js`,
								loginBindingJs("idle", "l__Shop__idle", memberWrong, "__grizzle__Shop")
							)
						}

						const baseProject = yield* loadProject(`${dir}/grizzle.config.ts`)
						const expectedEngine: ExpectedEngineIdentity =
							mode === "valid-absent-engine-build" ||
							mode === "absent-engine-stale-bundle-digest" ||
							mode === "absent-engine-mismatched-cross-root-engine"
								? absentTestEngine
								: knownTestEngine

						if (mode === "described-input-lacks-canonical-description-or-emit") {
							const described = yield* describe(baseProject, ["app.schema.ts", "worker.schema.ts"])
							const firstDesc = described[0] ?? assert.fail("expected Shop described")
							const brokenProject = yield* describedProject(`${dir}/grizzle.config.ts`, [
								{ input: firstDesc.input, text: "{}" }
							])
							const err = yield* Effect.flip(loadReadyBuild(brokenProject, knownTestEngine))
							const [expectedTag, code, at, cause, status] = refusalOf[mode]
							assert.equal(err.reason._tag, expectedTag)
							const diagnostic = diagnosticOf(err.reason)
							assert.equal(diagnostic.status, status)
							const line = Arr.join(diagnostic.lines, "\n")
							assert.equal(
								Str.startsWith(`${at} ${code} `)(line) && Str.includes(cause)(line),
								true,
								`${mode} must fail ${at} ${code} with "${cause}", got: ${line}`
							)
							return
						}

						const initialDescribed = yield* describe(
							baseProject,
							baseProject.inputs.kind === "modules"
								? baseProject.inputs.modules
								: assert.fail("modules")
						)
						const desc = Arr.findFirst(
							initialDescribed,
							(d) => d.input.description.root === "Shop"
						).pipe(
							Option.map((d) => d.input.description),
							Option.getOrElse(() => assert.fail("Shop description"))
						)

						const makeSnapWith = (
							ordinal: number,
							contract: string,
							adviceMode: string,
							snapRoot: string,
							snapDesc: unknown,
							format: string,
							version: number
						): string =>
							textOf({
								adviceMode,
								description: snapDesc,
								format,
								generation: { contract, ordinal },
								root: snapRoot,
								version
							})

						const makeSnap = (
							ordinal: number,
							contract: string,
							adviceMode: string,
							snapRoot: string,
							snapDesc: unknown
						): string =>
							makeSnapWith(ordinal, contract, adviceMode, snapRoot, snapDesc, "grizzle.snapshot", 5)

						const historyByRoot = new Map<string, string>()

						if (mode === "valid-legacy-v5-head-snapshot") {
							const fullSnap = makeSnap(0, expectedSingleLoginContract, "off", "Shop", desc)
							const legacySnap = Str.replaceAll(
								',"query":[],"status":"200"',
								""
							)(
								Str.replaceAll(
									'{"cache":{"kind":"noStore"},"ifMatch":{"kind":"none"},',
									"{"
								)(
									Str.replaceAll(
										'{"cache":{"kind":"noCache"},"ifMatch":{"kind":"none"},',
										"{"
									)(fullSnap)
								)
							)
							assert.notEqual(
								legacySnap,
								fullSnap,
								"legacy v5 snapshot fixture drops default HTTP route fields"
							)
							yield* fs.makeDirectory(`${dir}/migrations/Shop/1_init`, { recursive: true })
							yield* fs.writeFileString(`${dir}/migrations/Shop/1_init/snapshot.json`, legacySnap)
							historyByRoot.set("Shop", historyText({ kind: "installed", snapshot: legacySnap }))
						}

						if (
							mode === "valid-multi-module-build" ||
							mode === "build-report-different-history-bundle-digest" ||
							mode === "stale-js-disagrees-with-head-snapshot" ||
							mode === "missing-committed-snapshot" ||
							mode === "malformed-head-snapshot" ||
							mode === "head-snapshot-without-contract" ||
							mode === "head-snapshot-invalid-contract" ||
							mode === "head-snapshot-invalid-advice-mode" ||
							mode === "non-head-snapshot-of-another-root" ||
							mode === "non-head-snapshot-wrong-ordinal" ||
							mode === "non-head-snapshot-wrong-format" ||
							mode === "non-head-snapshot-wrong-version" ||
							mode === "non-head-snapshot-missing-contract" ||
							mode === "non-head-snapshot-invalid-contract" ||
							mode === "malformed-non-head-snapshot" ||
							mode === "head-snapshot-advice-mode-mismatch" ||
							mode === "head-snapshot-description-mismatch"
						) {
							yield* fs.makeDirectory(`${dir}/migrations/Shop/1_init`, { recursive: true })
							if (mode === "malformed-head-snapshot") {
								yield* fs.writeFileString(
									`${dir}/migrations/Shop/1_init/snapshot.json`,
									"{not canonical"
								)
							} else if (mode === "head-snapshot-without-contract") {
								yield* fs.writeFileString(
									`${dir}/migrations/Shop/1_init/snapshot.json`,
									textOf({
										adviceMode: "off",
										description: desc,
										format: "grizzle.snapshot",
										generation: { ordinal: 0 },
										root: "Shop",
										version: 5
									})
								)
							} else if (mode === "head-snapshot-invalid-contract") {
								yield* fs.writeFileString(
									`${dir}/migrations/Shop/1_init/snapshot.json`,
									makeSnap(0, "not-a-hex-digest", "off", "Shop", desc)
								)
							} else if (mode === "head-snapshot-invalid-advice-mode") {
								yield* fs.writeFileString(
									`${dir}/migrations/Shop/1_init/snapshot.json`,
									makeSnap(0, expectedTwoLoginContract, "bogus", "Shop", desc)
								)
							} else if (mode === "stale-js-disagrees-with-head-snapshot") {
								const snapText = makeSnap(0, contractB, "off", "Shop", desc)
								yield* fs.writeFileString(`${dir}/migrations/Shop/1_init/snapshot.json`, snapText)
								historyByRoot.set("Shop", historyText({ kind: "installed", snapshot: snapText }))
							} else if (mode === "head-snapshot-advice-mode-mismatch") {
								const snapText = makeSnap(0, expectedTwoLoginContract, "on", "Shop", desc)
								yield* fs.writeFileString(`${dir}/migrations/Shop/1_init/snapshot.json`, snapText)
								historyByRoot.set("Shop", historyText({ kind: "installed", snapshot: snapText }))
							} else if (mode === "head-snapshot-description-mismatch") {
								const alteredDesc = {
									...desc,
									schemas: Arr.map(desc.schemas, (s) => ({
										...s,
										enumerations: [
											{ name: "OldEnum", values: { kind: "unordered", values: ["a"] } }
										]
									}))
								}
								const snapText = makeSnap(0, expectedTwoLoginContract, "off", "Shop", alteredDesc)
								yield* fs.writeFileString(`${dir}/migrations/Shop/1_init/snapshot.json`, snapText)
								historyByRoot.set("Shop", historyText({ kind: "installed", snapshot: snapText }))
							} else if (mode === "build-report-different-history-bundle-digest") {
								const snapText = makeSnap(0, expectedTwoLoginContract, "off", "Shop", desc)
								yield* fs.writeFileString(`${dir}/migrations/Shop/1_init/snapshot.json`, snapText)
								historyByRoot.set("Shop", historyText({ kind: "fresh" }))
							} else if (
								mode === "valid-multi-module-build" ||
								mode === "non-head-snapshot-of-another-root" ||
								mode === "non-head-snapshot-wrong-ordinal" ||
								mode === "non-head-snapshot-wrong-format" ||
								mode === "non-head-snapshot-wrong-version" ||
								mode === "non-head-snapshot-missing-contract" ||
								mode === "non-head-snapshot-invalid-contract" ||
								mode === "malformed-non-head-snapshot"
							) {
								const nonHeadText =
									mode === "malformed-non-head-snapshot"
										? "{not canonical"
										: mode === "non-head-snapshot-of-another-root"
											? makeSnap(0, contractB, "off", "OtherRoot", { ...desc, root: "OtherRoot" })
											: mode === "non-head-snapshot-wrong-ordinal"
												? makeSnap(1, contractB, "off", "Shop", desc)
												: mode === "non-head-snapshot-wrong-format"
													? makeSnapWith(0, contractB, "off", "Shop", desc, "grizzle.other", 5)
													: mode === "non-head-snapshot-wrong-version"
														? makeSnapWith(0, contractB, "off", "Shop", desc, "grizzle.snapshot", 4)
														: mode === "non-head-snapshot-missing-contract"
															? textOf({
																	adviceMode: "off",
																	description: desc,
																	format: "grizzle.snapshot",
																	generation: { ordinal: 0 },
																	root: "Shop",
																	version: 5
																})
															: mode === "non-head-snapshot-invalid-contract"
																? makeSnap(0, "not-a-hex-digest", "off", "Shop", desc)
																: makeSnap(0, contractB, "off", "Shop", desc)
								const headText = makeSnap(1, expectedTwoLoginContract, "off", "Shop", desc)
								yield* fs.writeFileString(
									`${dir}/migrations/Shop/1_init/snapshot.json`,
									nonHeadText
								)
								yield* fs.makeDirectory(`${dir}/migrations/Shop/2_v2`, { recursive: true })
								yield* fs.writeFileString(`${dir}/migrations/Shop/2_v2/snapshot.json`, headText)
								historyByRoot.set(
									"Shop",
									historyText({ kind: "following", previous: nonHeadText, snapshot: headText })
								)
							}
						}

						const bundleEngineId =
							mode === "build-report-different-engine-identity" ? memberWrong : testEngineId
						const { bundle: currentBundle } = yield* computeProjectBundleDigest(
							baseProject,
							bundleEngineId,
							historyByRoot
						)

						const shopAdminExpected = adminModuleText("Shop", usesArtifacts ? 1 : 0, "")
						const shopAdminOnDisk =
							mode === "stale-admin-content-differs"
								? adminModuleText("Shop", 99, "")
								: shopAdminExpected
						yield* fs.writeFileString(`${dir}/admin/Shop.ts`, shopAdminOnDisk)

						const dtsExpected = "export {}\n"
						const dtsOnDisk =
							mode === "stale-dts-body-differs" ? "export const stale = 1\n" : dtsExpected

						let shopModulesReport: BuildReport["modules"] = []
						let shopClientsReport: BuildReport["clients"] = []
						let shopDocumentsReport: BuildReport["documents"] = []
						let shopPublicationsReport: BuildReport["publications"] = { kind: "none" }
						let peerReport: BuildReport | undefined = undefined

						if (usesOutsideEmittingPkg) {
							const pkgJsExpected = loginBindingJs(
								"app",
								"l__Shop__app",
								memberA1,
								"__grizzle__Shop"
							)
							const pkgJsOnDisk =
								mode === "stale-outside-package-js-differs"
									? `${pkgJsExpected}export const drifted = 1\n`
									: pkgJsExpected
							yield* fs.writeFileString(`${top}/lib/shop.schema.g.js`, pkgJsOnDisk)
							if (mode !== "missing-outside-package-dts-on-disk") {
								yield* fs.writeFileString(
									`${top}/lib/shop.schema.g.d.ts`,
									mode === "stale-outside-package-dts-differs"
										? "export const staleBeside = 1\n"
										: dtsExpected
								)
							}
							shopModulesReport = [
								{
									module: "../lib/shop.schema.ts",
									js: sha256Hex(pkgJsExpected),
									dts: sha256Hex(dtsExpected)
								}
							]
						} else {
							const extraLogin =
								mode === "stale-extra-login-in-same-module"
									? loginBindingJs(
											"staleLegacy",
											"l__Shop__staleLegacy",
											memberWrong,
											"__grizzle__Shop"
										)
									: ""
							const appJsExpected = `${loginBindingJs("app", "l__Shop__app", memberA1, "__grizzle__Shop")}${extraLogin}`
							const appJsOnDisk =
								mode === "stale-js-body-differs"
									? `${appJsExpected}export const bodyDrift = 1\n`
									: mode === "edited-login-role-name-in-js"
										? loginBindingJs("app", "l__Shop__old_app", memberA1, "__grizzle__Shop")
										: mode === "edited-call-gate-in-js"
											? loginBindingJs("app", "l__Shop__app", memberA1, "__grizzle__Other")
											: appJsExpected
							yield* fs.writeFileString(`${dir}/app.schema.g.js`, appJsOnDisk)
							if (mode !== "missing-dts-on-disk") {
								yield* fs.writeFileString(`${dir}/app.schema.g.d.ts`, dtsOnDisk)
							}
							shopModulesReport = [
								{
									module: "app.schema.ts",
									js: sha256Hex(appJsExpected),
									dts: sha256Hex(dtsExpected)
								}
							]

							if (usesArtifacts) {
								const peerAdmin = adminModuleText("Peer", 0, "")
								const peerJs = loginBindingJs(
									"peerApp",
									"l__Peer__peerApp",
									memberA2,
									"__grizzle__Peer"
								)
								yield* fs.writeFileString(`${dir}/admin/Peer.ts`, peerAdmin)
								yield* fs.writeFileString(`${dir}/peer.schema.g.js`, peerJs)
								yield* fs.writeFileString(`${dir}/peer.schema.g.d.ts`, dtsExpected)
								peerReport = {
									root: "Peer",
									engine: testEngineId,
									bundle: currentBundle,
									admin: sha256Hex(peerAdmin),
									modules: [
										{
											module: "peer.schema.ts",
											js: sha256Hex(peerJs),
											dts: sha256Hex(dtsExpected)
										}
									],
									clients: [],
									documents: [],
									publications: { kind: "none" }
								}
								yield* fs.writeFileString(
									`${dir}/reports/Peer/${buildReportName}`,
									buildReportJson(peerReport)
								)

								yield* fs.makeDirectory(`${dir}/clients/Shop`, { recursive: true })
								yield* fs.makeDirectory(`${dir}/openapi/Shop`, { recursive: true })
								yield* fs.makeDirectory(`${dir}/mcp/Shop`, { recursive: true })
								yield* fs.makeDirectory(`${dir}/publications`, { recursive: true })

								const clientExpected = `export const loginName: string = "l__Shop__app";\nexport const contractId: string = ${JSON.stringify(memberA1)};\n`
								const openapiExpected = `${textOf({ info: { title: "l__Shop__app", version: memberA1 }, openapi: "3.2.0" })}\n`
								const mcpExpected = `${textOf({ endpoints: [{ name: "door" }], login: "l__Shop__app" })}\n`
								const pubExpected = `${textOf({
									format: "grizzle.publications",
									publications: [
										{
											definition: memberA1,
											publication: "Shop.sharedItems",
											relation: "Shop.Item"
										}
									],
									root: "Shop",
									version: 1
								})}\n`

								if (mode !== "missing-client-on-disk") {
									yield* fs.writeFileString(
										`${dir}/clients/Shop/app.client.g.ts`,
										mode === "stale-client-differs" ? `${clientExpected}// stale\n` : clientExpected
									)
								}
								yield* fs.writeFileString(
									`${dir}/openapi/Shop/app.json`,
									mode === "stale-openapi-differs"
										? `${textOf({ info: { title: "l__Shop__old", version: memberA1 }, openapi: "3.2.0" })}\n`
										: openapiExpected
								)
								yield* fs.writeFileString(
									`${dir}/mcp/Shop/app.json`,
									mode === "stale-mcp-differs"
										? `${textOf({ endpoints: [{ name: "door" }], login: "l__Shop__old" })}\n`
										: mcpExpected
								)
								yield* fs.writeFileString(
									`${dir}/publications/Shop.json`,
									mode === "stale-publications-differs"
										? `${textOf({
												format: "grizzle.publications",
												publications: [
													{
														definition: memberA1,
														publication: "Shop.sharedItems",
														relation: "Shop.OtherItem"
													}
												],
												root: "Shop",
												version: 1
											})}\n`
										: pubExpected
								)

								shopClientsReport = [{ login: "app", sha256: sha256Hex(clientExpected) }]
								shopDocumentsReport = [
									{ kind: "mcp", name: "app", sha256: sha256Hex(mcpExpected) },
									{ kind: "openapi", name: "app", sha256: sha256Hex(openapiExpected) }
								]
								shopPublicationsReport = { kind: "present", sha256: sha256Hex(pubExpected) }
							} else {
								const workerJs =
									mode === "missing-login-export-in-generated-js"
										? "export const items = Object.freeze({ tag: 'Read' })\n"
										: mode === "duplicate-login-role-exported-twice"
											? loginBindingJs("worker", "l__Shop__app", memberA2, "__grizzle__Shop")
											: loginBindingJs("worker", "l__Shop__worker", memberA2, "__grizzle__Shop")
								yield* fs.writeFileString(`${dir}/worker.schema.g.js`, workerJs)
								yield* fs.writeFileString(`${dir}/worker.schema.g.d.ts`, dtsExpected)
								if (mode !== "build-report-omits-emitted-module") {
									shopModulesReport = [
										...shopModulesReport,
										{
											module: "worker.schema.ts",
											js: sha256Hex(workerJs),
											dts: sha256Hex(dtsExpected)
										}
									]
								}
							}
						}

						if (mode === "build-report-unemitted-module") {
							shopModulesReport = [
								...shopModulesReport,
								{
									module: "../rogue.schema.ts",
									js: memberA1,
									dts: memberA2
								}
							]
						}
						if (mode === "build-report-duplicate-module") {
							const [firstMod] = shopModulesReport
							if (firstMod !== undefined) {
								shopModulesReport = [...shopModulesReport, firstMod]
							}
						}
						if (mode === "build-report-duplicate-client") {
							const [firstClient] = shopClientsReport
							if (firstClient !== undefined) {
								shopClientsReport = [...shopClientsReport, firstClient]
							}
						}
						if (mode === "build-report-duplicate-document") {
							const openapiDoc = Arr.findFirst(shopDocumentsReport, (d) => d.kind === "openapi")
							if (Option.isSome(openapiDoc)) {
								shopDocumentsReport = [...shopDocumentsReport, openapiDoc.value]
							}
						}

						const shopReport: BuildReport = {
							root: mode === "build-report-wrong-root" ? "Other" : "Shop",
							engine:
								mode === "absent-engine-mismatched-cross-root-engine"
									? memberWrong
									: bundleEngineId,
							bundle:
								mode === "build-report-stale-bundle-digest" ||
								mode === "absent-engine-stale-bundle-digest"
									? memberWrong
									: currentBundle,
							admin: sha256Hex(shopAdminExpected),
							modules: shopModulesReport,
							clients: shopClientsReport,
							documents: shopDocumentsReport,
							publications: shopPublicationsReport
						}

						if (mode === "missing-build-report") {
							void 0
						} else if (mode === "malformed-build-report") {
							yield* fs.writeFileString(
								`${dir}/reports/Shop/${buildReportName}`,
								'{"format":"grizzle.build","version":1}\n'
							)
						} else if (mode === "build-report-missing-newline") {
							yield* fs.writeFileString(
								`${dir}/reports/Shop/${buildReportName}`,
								Str.slice(0, -1)(buildReportJson(shopReport))
							)
						} else if (mode === "build-report-wrong-format") {
							yield* fs.writeFileString(
								`${dir}/reports/Shop/${buildReportName}`,
								`${textOf({
									admin: shopReport.admin,
									bundle: shopReport.bundle,
									clients: shopReport.clients,
									documents: shopReport.documents,
									engine: shopReport.engine,
									format: "grizzle.other",
									modules: shopReport.modules,
									publications: shopReport.publications,
									root: shopReport.root,
									version: 1
								})}\n`
							)
						} else if (mode === "build-report-wrong-version") {
							yield* fs.writeFileString(
								`${dir}/reports/Shop/${buildReportName}`,
								`${textOf({
									admin: shopReport.admin,
									bundle: shopReport.bundle,
									clients: shopReport.clients,
									documents: shopReport.documents,
									engine: shopReport.engine,
									format: "grizzle.build",
									modules: shopReport.modules,
									publications: shopReport.publications,
									root: shopReport.root,
									version: 2
								})}\n`
							)
						} else if (mode === "build-report-extra-field") {
							yield* fs.writeFileString(
								`${dir}/reports/Shop/${buildReportName}`,
								`${textOf({
									admin: shopReport.admin,
									bundle: shopReport.bundle,
									clients: shopReport.clients,
									documents: shopReport.documents,
									engine: shopReport.engine,
									extra: 1,
									format: "grizzle.build",
									modules: shopReport.modules,
									publications: shopReport.publications,
									root: shopReport.root,
									version: 1
								})}\n`
							)
						} else {
							yield* fs.writeFileString(
								`${dir}/reports/Shop/${buildReportName}`,
								buildReportJson(shopReport)
							)
						}

						const allReports = peerReport !== undefined ? [peerReport, shopReport] : [shopReport]
						const inventory: ManifestInventory = {
							modules: Arr.flatMap(allReports, (r) => Arr.map(r.modules, (m) => m.module)),
							clients: Arr.flatMap(allReports, (r) =>
								Arr.map(r.clients, (cl) => ({ root: r.root, login: cl.login }))
							),
							documents: Arr.flatMap(allReports, (r) =>
								Arr.map(r.documents, (doc) => ({ kind: doc.kind, root: r.root, name: doc.name }))
							),
							adminRoots: Arr.map(allReports, (r) => r.root),
							publicationRoots: Arr.filterMap(allReports, (r) =>
								r.publications.kind === "present" ? Result.succeed(r.root) : Result.failVoid
							),
							reports: Arr.map(allReports, (r) => ({ root: r.root, name: buildReportName }))
						}
						const baseManifest = manifestPathsOf(inventory)

						if (mode === "missing-manifest") {
							void 0
						} else if (mode === "malformed-manifest") {
							yield* fs.writeFileString(`${dir}/grizzle.generated.json`, "{bad json")
						} else if (mode === "stale-extra-js-module-in-manifest") {
							yield* fs.writeFileString(
								`${dir}/grizzle.generated.json`,
								manifestJson([...baseManifest, "removed.schema.g.js"])
							)
						} else if (mode === "stale-extra-js-module-of-another-name-in-manifest") {
							yield* fs.writeFileString(
								`${dir}/grizzle.generated.json`,
								manifestJson([...baseManifest, "old.g.js"])
							)
						} else if (mode === "stale-extra-admin-in-manifest") {
							yield* fs.writeFileString(
								`${dir}/grizzle.generated.json`,
								manifestJson([...baseManifest, "admin/OldRoot.ts"])
							)
						} else if (mode === "stale-extra-client-in-manifest") {
							yield* fs.writeFileString(
								`${dir}/grizzle.generated.json`,
								manifestJson([...baseManifest, "clients/Shop/removed.client.g.ts"])
							)
						} else if (mode === "stale-extra-mcp-in-manifest") {
							yield* fs.writeFileString(
								`${dir}/grizzle.generated.json`,
								manifestJson([...baseManifest, "mcp/Shop/removed.json"])
							)
						} else if (mode === "stale-extra-report-in-manifest") {
							yield* fs.writeFileString(
								`${dir}/grizzle.generated.json`,
								manifestJson([...baseManifest, "reports/Shop/stale.txt"])
							)
						} else if (mode === "missing-js-module-in-manifest") {
							yield* fs.writeFileString(
								`${dir}/grizzle.generated.json`,
								manifestJson(Arr.filter(baseManifest, (p) => p !== "app.schema.g.js"))
							)
						} else if (mode === "missing-admin-in-manifest") {
							yield* fs.writeFileString(
								`${dir}/grizzle.generated.json`,
								manifestJson(Arr.filter(baseManifest, (p) => p !== "admin/Shop.ts"))
							)
						} else if (mode === "missing-client-in-manifest") {
							yield* fs.writeFileString(
								`${dir}/grizzle.generated.json`,
								manifestJson(Arr.filter(baseManifest, (p) => p !== "clients/Shop/app.client.g.ts"))
							)
						} else if (mode === "missing-build-report-in-manifest") {
							yield* fs.writeFileString(
								`${dir}/grizzle.generated.json`,
								manifestJson(
									Arr.filter(baseManifest, (p) => p !== `reports/Shop/${buildReportName}`)
								)
							)
						} else {
							yield* fs.writeFileString(`${dir}/grizzle.generated.json`, manifestJson(baseManifest))
						}

						if (
							mode === "unrecorded-file-beside-non-emitting-local-module" ||
							mode === "non-emitting-package-module-without-generated-js" ||
							mode === "unrecorded-file-beside-non-emitting-package-module-inside-project" ||
							mode === "valid-absent-engine-build"
						) {
							const loaded = yield* loadReadyBuild(baseProject, expectedEngine)
							assert.equal(loaded.length, 1, "expected one installation loaded")
							assert.equal(loaded[0].buildContract, expectedTwoLoginContract)
							return
						}
						if (mode === "valid-outside-package-module-build") {
							const loaded = yield* loadReadyBuild(baseProject, expectedEngine)
							assert.equal(loaded.length, 1, "outside package module installation loaded")
							assert.equal(loaded[0].buildContract, expectedSingleLoginContract)
							return
						}
						if (
							mode === "valid-http-mcp-and-publications-build" ||
							mode === "valid-legacy-v5-head-snapshot"
						) {
							const loaded = yield* loadReadyBuild(baseProject, expectedEngine)
							assert.equal(
								loaded.length,
								2,
								"Peer and Shop loaded with HTTP, MCP, and publications"
							)
							const [firstLoaded, secondLoaded] = loaded
							assert.equal(firstLoaded.root, "Peer")
							assert.ok(secondLoaded !== undefined, "second installation Shop present")
							assert.equal(secondLoaded.root, "Shop")
							assert.equal(secondLoaded.buildContract, expectedSingleLoginContract)
							if (mode === "valid-legacy-v5-head-snapshot") {
								assert.deepEqual(secondLoaded.folders, ["1_init"])
							}
							return
						}
						if (mode === "valid-multi-module-build") {
							const loaded = yield* loadReadyBuild(baseProject, expectedEngine)
							assert.equal(loaded.length, 1, "one installation loaded")
							assert.equal(loaded[0].root, "Shop")
							assert.equal(
								loaded[0].buildContract,
								expectedTwoLoginContract,
								"buildContract matches framed digest of sorted multi-module login role bindings"
							)
							assert.deepEqual(loaded[0].members, [
								{ login: "l__Shop__app", member: memberA1 },
								{ login: "l__Shop__worker", member: memberA2 }
							])
							assert.deepEqual(loaded[0].folders, ["1_init", "2_v2"])
							return
						}

						const err = yield* Effect.flip(loadReadyBuild(baseProject, expectedEngine))
						const [expectedTag, code, at, cause, status] = refusalOf[mode]
						assert.equal(
							err.reason._tag,
							expectedTag,
							`${mode} must fail ${expectedTag}, got ${err.reason._tag}: ${err.message}`
						)
						const diagnostic = diagnosticOf(err.reason)
						assert.equal(diagnostic.status, status)
						const line = Arr.join(diagnostic.lines, "\n")
						assert.equal(
							Str.startsWith(`${at} ${code} `)(line) && Str.includes(cause)(line),
							true,
							`${mode} must be refused at ${at} ${code} for "${cause}", got: ${line}`
						)
						if (mode === "build-report-different-engine-identity") {
							const cliLines: Array<string> = []
							const noop = (): void => undefined
							const quietConsole: Console.Console = {
								assert: noop,
								clear: noop,
								count: noop,
								countReset: noop,
								debug: noop,
								dir: noop,
								dirxml: noop,
								error: (...args: ReadonlyArray<unknown>) => {
									cliLines.push(Arr.join(Arr.map(args, String), " "))
								},
								group: noop,
								groupCollapsed: noop,
								groupEnd: noop,
								info: noop,
								log: noop,
								table: noop,
								time: noop,
								timeEnd: noop,
								timeLog: noop,
								trace: noop,
								warn: noop
							}
							const cliStatus = yield* runCliWith(
								["ready", "grizzle.config.ts"],
								dir,
								{
									engine: Effect.die("ready never resolves executable"),
									identity: Effect.succeed(knownTestEngine)
								},
								loadProject
							).pipe(Effect.provideService(Console.Console, quietConsole))
							const cliOut = Arr.join(cliLines, "\n")
							assert.equal(
								cliStatus,
								1,
								`runCliWith ready must pass engine.identity and exit 1 on compiler mismatch, got ${String(cliStatus)}: ${cliOut}`
							)
							assert.ok(
								Str.includes(`was generated by engine ${memberWrong}`)(cliOut) &&
									Str.includes(`the engine installed at ${testEngineAt} is ${testEngineId}`)(
										cliOut
									) &&
									Str.includes("reinstall the engine")(cliOut) &&
									Str.includes("run grizzle generate")(cliOut),
								`runCliWith ready must name both identities, engine path, and both remedies, got: ${cliOut}`
							)
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/ready.ts loadReadyBuild build report verification, shared manifestPathsOf, and snapshot cross-checks"
		},
		box: "valid multi-module, outside-package, absent-engine, legacy v5 snapshot, and artifact builds plus every stale/missing/malformed build mismatch across manifest, build.json, bundle history/engine identity, duplicate entries, admin, modules, declarations, clients, OpenAPI, MCP, publications, package modules, and snapshots (72 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/generate.ts",
				original:
					"\tfor (const r of inventory.reports) {\n\t\tpaths.push(`reports/${r.root}/${r.name}`)\n\t}",
				replacement: "\tfor (const r of inventory.reports) {\n\t\tvoid r\n\t}",
				why: "Omitting reports from manifestPathsOf causes ready to reject reports/<root>/<name> recorded by generate."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\t\t\tif (isLoginBindingExport(val) && !expectedInModule.has(exportKey)) {",
				replacement: "\t\t\t\t\tif (false) {",
				why: "Skipping the extra-export scan lets stale login role bindings in generated modules slip past grizzle ready."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\tfor (const p of manifestPaths) {\n\t\t\tif (!expectedPaths.has(p)) {",
				replacement: "\t\tfor (const p of manifestPaths) {\n\t\t\tif (false) {",
				why: "Skipping manifest extra-entry coverage lets stale generated files from removed schema modules, installations, clients, reports, or endpoints slip past grizzle ready."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\tfor (const p of manifestPaths) {\n\t\t\tif (!expectedPaths.has(p)) {",
				replacement:
					'\t\tfor (const p of manifestPaths) {\n\t\t\tif (Str.endsWith(".schema.g.js")(p) && !expectedPaths.has(p)) {',
				why: "Judging only *.schema.g.js entries lets stale admin, client, MCP, OpenAPI, publication, report, or differently-named .g.js entries slip past grizzle ready."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\tif (!manifestSet.has(p)) {",
				replacement: "\t\t\tif (false) {",
				why: "Skipping missing-manifest-entry verification lets an incomplete grizzle.generated.json pass grizzle ready."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\tif (emittedAbs.has(absTs) || isInsidePath(shown)) {",
				replacement: "\t\t\tif (true) {",
				why: "Skipping every listed package module lets the generated file of one that emits nothing any more stand beside it past grizzle ready."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\tif (emittedAbs.has(absTs) || isInsidePath(shown)) {",
				replacement: "\t\t\tif (emittedAbs.has(absTs)) {",
				why: "Judging a listed package module inside the project refuses a build over a file the manifest does not record: one generate never wrote and never removes."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\tif (installation.head.kind === "head" && installation.head.contract !== buildContract) {',
				replacement:
					'\t\tif (installation.head.kind === "head" && installation.head.contract !== installation.head.contract) {',
				why: "Skipping head snapshot contract comparison lets stale generated bindings pass grizzle ready against an older database."
			},
			{
				file: "packages/cli/src/main.ts",
				original:
					'\t\t\tcase "ready": {\n\t\t\t\tconst expectedEngine = yield* engine.identity\n\t\t\t\tyield* ready(project, expectedEngine)',
				replacement:
					'\t\t\tcase "ready": {\n\t\t\t\tconst expectedEngine = { kind: "absent" as const }\n\t\t\t\tyield* ready(project, expectedEngine)',
				why: "Ignoring engine.identity in runCliWith disables compiler-identity checking on grizzle ready."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\tif (expectedEngine.kind === "known" && build.engine !== expectedEngine.identity) {',
				replacement:
					'\t\tif (expectedEngine.kind === "known" && build.engine !== expectedEngine.identity && expectedEngine.identity === "") {',
				why: "Skipping explicit build.engine check hides compiler mismatch diagnostics when expectedEngine is known."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					"\t\t\t\t\tdetail: `was generated by engine ${build.engine}; the engine installed at ${expectedEngine.at} is ${expectedEngine.identity}; if the checkout was generated by the newer engine, reinstall the engine; otherwise run grizzle generate`",
				replacement:
					'\t\t\t\t\tdetail: "was generated by a different compiler; run grizzle generate"',
				why: "Omitting both identities, the engine path, and the reinstall remedy misleads operators when the installed engine is the stale side."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\tif (reportedSet.has(m.module)) {",
				replacement: "\t\t\tif (false) {",
				why: "Accepting duplicate module entries in build.json allows contradictory digests for one module."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\t\tif (isInsidePath(m.module)) {\n\t\t\t\tyield* verifyArtifactDigest(project, dtsRel, m.dts, "generated declaration")\n\t\t\t} else {\n\t\t\t\tyield* verifyBesideDigest(`${absBase}.g.d.ts`, dtsRel, m.dts, "generated declaration")\n\t\t\t}',
				replacement:
					'\t\t\tif (isInsidePath(m.module)) {\n\t\t\t\tvoid dtsRel\n\t\t\t} else {\n\t\t\t\tyield* verifyBesideDigest(`${absBase}.g.d.ts`, dtsRel, m.dts, "generated declaration")\n\t\t\t}',
				why: "Skipping project-local .g.d.ts digest verification accepts edited or missing generated declaration files."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\t\tif (isInsidePath(m.module)) {\n\t\t\t\tyield* verifyArtifactDigest(project, dtsRel, m.dts, "generated declaration")\n\t\t\t} else {\n\t\t\t\tyield* verifyBesideDigest(`${absBase}.g.d.ts`, dtsRel, m.dts, "generated declaration")\n\t\t\t}',
				replacement:
					'\t\t\tif (isInsidePath(m.module)) {\n\t\t\t\tyield* verifyArtifactDigest(project, dtsRel, m.dts, "generated declaration")\n\t\t\t} else {\n\t\t\t\tvoid dtsRel\n\t\t\t}',
				why: "Skipping outside-project package .g.d.ts digest verification accepts edited or missing beside declaration files."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\tif (seenClients.has(c.login)) {",
				replacement: "\t\t\tif (false) {",
				why: "Accepting duplicate client entries in build.json allows contradictory digests for one client."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\tif (seenDocuments.has(docKey)) {",
				replacement: "\t\t\tif (false) {",
				why: "Accepting duplicate document entries in build.json allows contradictory digests for one OpenAPI/MCP document."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					"\t\t\tif (prev !== undefined && cur !== undefined && prev.login === cur.login) {",
				replacement:
					"\t\t\tif (prev !== undefined && cur !== undefined && prev.login !== prev.login) {",
				why: "Skipping duplicate login role check in buildContractOf lets two exports claim the same login role."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\t\tif (build.engine !== bundleEngineId) {",
				replacement: "\t\t\t\tif (false) {",
				why: "Skipping cross-root build.engine agreement under an absent engine accepts a partial checkout mixing two compilers."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\tif (build.bundle !== expectedBundle) {",
				replacement: "\t\tif (false) {",
				why: "Skipping bundle input digest verification accepts generated outputs compiled from stale schemas, history, configuration, or compiler."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\tif (!emittedSet.has(m.module)) {",
				replacement: "\t\t\tif (false) {",
				why: "Skipping emitted-module confinement lets an edited build report point outside the installation's emitted modules."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\tif (!reportedSet.has(mod)) {",
				replacement: "\t\t\tif (false) {",
				why: "Allowing build.json to omit an emitted module lets loadGeneratedModule import a .g.js whose SHA-256 was never verified."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					"\t\tconst bytes = yield* readExpectedArtifactBytes(project, relPath)\n\t\tif (sha256Bytes(bytes) !== expectedSha256) {",
				replacement:
					"\t\tconst bytes = yield* readExpectedArtifactBytes(project, relPath)\n\t\tif (false) {",
				why: "Skipping project-local artifact SHA-256 verification accepts stale or edited admin, module, declaration, client, OpenAPI, MCP, and publications files."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					"\t\tconst bytes = yield* readExpectedBesideBytes(absPath, shown)\n\t\tif (sha256Bytes(bytes) !== expectedSha256) {",
				replacement:
					"\t\tconst bytes = yield* readExpectedBesideBytes(absPath, shown)\n\t\tif (false) {",
				why: "Skipping outside-project package module SHA-256 verification accepts drifted beside .g.js/.g.d.ts files."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					"\t\tconst present = yield* fs\n\t\t\t.exists(absPath)\n\t\t\t.pipe(\n\t\t\t\tEffect.mapError((e) =>\n\t\t\t\t\tcliError(new BindingUnloaded({ at: shown, detail: `does not read: ${e.message}` }))\n\t\t\t\t)\n\t\t\t)\n\t\tif (!present) {",
				replacement:
					"\t\tconst present = yield* fs\n\t\t\t.exists(absPath)\n\t\t\t.pipe(\n\t\t\t\tEffect.mapError((e) =>\n\t\t\t\t\tcliError(new BindingUnloaded({ at: shown, detail: `does not read: ${e.message}` }))\n\t\t\t\t)\n\t\t\t)\n\t\tif (false && !present) {",
				why: "Skipping existence check in readExpectedBesideBytes fails to refuse a missing outside-project package declaration cleanly."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\tconst adminBytes = yield* verifyArtifactDigest(\n\t\t\tproject,\n\t\t\t`admin/${build.root}.ts`,\n\t\t\tbuild.admin,\n\t\t\t"admin module"\n\t\t)',
				replacement:
					"\t\tconst adminBytes = yield* readExpectedArtifactBytes(project, `admin/${build.root}.ts`)",
				why: "Skipping admin/<root>.ts SHA-256 verification in verifyBuildArtifacts accepts a stale or edited admin module before ready imports it."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\tfor (const c of build.clients) {",
				replacement: "\t\tfor (const c of Arr.take(build.clients, 0)) {",
				why: "Skipping client digest verification accepts stale or missing clients/<root>/<login>.client.g.ts."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\tfor (const d of build.documents) {",
				replacement: "\t\tfor (const d of Arr.take(build.documents, 0)) {",
				why: "Skipping document digest verification accepts stale OpenAPI or MCP files."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\t\tyield* verifyArtifactDigest(\n\t\t\t\tproject,\n\t\t\t\t`publications/${build.root}.json`,\n\t\t\t\tbuild.publications.sha256,\n\t\t\t\t"generated publications file"\n\t\t\t)',
				replacement: "\t\t\tvoid build.publications.sha256",
				why: "Skipping publications digest verification accepts stale publications/<root>.json."
			},
			{
				file: "packages/cli/src/installations.ts",
				original:
					"\t\t\t\t\tconst verifiedText = yield* verifyNonHeadCommittedFolder(project, root, entry, index)",
				replacement: '\t\t\t\t\tconst verifiedText = ""',
				why: "Skipping non-head snapshot verification lets another root's or a corrupt non-head snapshot slip past grizzle ready."
			},
			{
				file: "packages/cli/src/installations.ts",
				original:
					'\t\tif (fields.get("format") !== "grizzle.snapshot" || fields.get("version") !== 5) {',
				replacement: '\t\tif (fields.get("version") !== 5) {',
				why: "Skipping format check in verifyNonHeadCommittedFolder accepts another format's JSON document as a non-head snapshot."
			},
			{
				file: "packages/cli/src/installations.ts",
				original:
					'\t\tif (fields.get("format") !== "grizzle.snapshot" || fields.get("version") !== 5) {',
				replacement: '\t\tif (fields.get("format") !== "grizzle.snapshot") {',
				why: "Skipping version check in verifyNonHeadCommittedFolder accepts an older snapshot version."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: '\t\tif (fields.get("root") !== root || ordinal !== index) {',
				replacement: "\t\tif (ordinal !== index) {",
				why: "Skipping root check in verifyNonHeadCommittedFolder accepts another installation's non-head snapshot."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: '\t\tif (fields.get("root") !== root || ordinal !== index) {',
				replacement: '\t\tif (fields.get("root") !== root) {',
				why: "Skipping ordinal check in verifyNonHeadCommittedFolder accepts a non-head snapshot at the wrong generation ordinal."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: "\t\t\t!isHex32(generation.contract)",
				replacement: "\t\t\tfalse",
				why: "Skipping contract digest validation in verifyNonHeadCommittedFolder accepts a non-hex generation contract."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: "\t\t\t\t\t\t\t\tif (Option.isNone(digest) || !isHex32(digest.value)) {",
				replacement: "\t\t\t\t\t\t\t\tif (Option.isNone(digest)) {",
				why: "Skipping isHex32 on the head snapshot's contract accepts a malformed non-hex generation contract."
			},
			{
				file: "packages/cli/src/installations.ts",
				original:
					'\t\t\t\t\t\t\t\tconst advice =\n\t\t\t\t\t\t\t\t\tPredicate.isObject(committed.value) &&\n\t\t\t\t\t\t\t\t\tPredicate.hasProperty(committed.value, "adviceMode")\n\t\t\t\t\t\t\t\t\t\t? committed.value.adviceMode\n\t\t\t\t\t\t\t\t\t\t: undefined\n\t\t\t\t\t\t\t\tif (advice !== "off" && advice !== "on") {',
				replacement:
					'\t\t\t\t\t\t\t\tconst rawAdvice =\n\t\t\t\t\t\t\t\t\tPredicate.isObject(committed.value) &&\n\t\t\t\t\t\t\t\t\tPredicate.hasProperty(committed.value, "adviceMode")\n\t\t\t\t\t\t\t\t\t\t? committed.value.adviceMode\n\t\t\t\t\t\t\t\t\t\t: undefined\n\t\t\t\t\t\t\t\tconst advice: "off" | "on" = rawAdvice === "on" ? "on" : "off"\n\t\t\t\t\t\t\t\tif (advice !== "off" && advice !== "on") {',
				why: "Defaulting an invalid head snapshot adviceMode to off instead of refusing accepts malformed snapshots."
			},
			{
				file: "packages/cli/src/installations.ts",
				original:
					'\t\t\tconst descriptionText = slices.kind === "read" ? slices.value.get("description") : undefined\n\t\t\tconst emitText = slices.kind === "read" ? slices.value.get("emit") : undefined\n\t\t\tif (descriptionText === undefined || emitText === undefined) {',
				replacement:
					'\t\t\tconst descriptionText = (slices.kind === "read" ? slices.value.get("description") : undefined) ?? ""\n\t\t\tconst emitText = (slices.kind === "read" ? slices.value.get("emit") : undefined) ?? ""\n\t\t\tif (false) {',
				why: "Substituting empty strings instead of failing when canonical description or emit is absent hides malformed Described compile inputs."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\tif (installation.head.kind === "head" && installation.head.adviceMode !== project.planAdvice) {',
				replacement:
					'\t\tif (installation.head.kind === "head" && installation.head.adviceMode !== installation.head.adviceMode) {',
				why: "Skipping head snapshot adviceMode verification lets a planAdvice change slip past grizzle ready."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\t\tinstallation.head.kind === "head" &&\n\t\t\tinstallation.head.descriptionText !== installation.descriptionText',
				replacement:
					'\t\t\tinstallation.head.kind === "head" &&\n\t\t\tinstallation.head.descriptionText !== installation.head.descriptionText',
				why: "Skipping head snapshot description verification lets an undrafted same-contract schema change slip past grizzle ready."
			}
		]
	}
)

const preImportFaultCases = [
	"ready-infinite-loop-js",
	"ready-infinite-loop-admin",
	"ready-regex-await-js",
	"ready-div-await-js",
	"ready-invalid-utf8-await-js",
	"migrate-infinite-loop-admin",
	"migrate-regex-await-admin",
	"migrate-div-await-admin",
	"migrate-invalid-utf8-await-admin",
	"migrate-missing-build-report",
	"migrate-malformed-build-report"
] as const

type PreImportFaultCase = (typeof preImportFaultCases)[number]

/** Runs a child Node probe and collects its exit code and output without any wall-clock deadline. */
const runProbe = (checkoutRoot: string, script: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, ["--input-type=module", "-e", script], {
					cwd: checkoutRoot,
					stdin: "ignore"
				})
			)
			const [stdout, stderr, exit] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			return { exit: Number(exit), stdout: Str.trim(stdout), stderr: Str.trim(stderr) }
		})
	)

/**
 * Both `loadReadyBuild` (`grizzle ready`) and `adminOf` (`grizzle migrate` / `grizzle drain`) verify `reports/<root>/build.json`
 * and raw-byte SHA-256 BEFORE the first `import()`, judged strictly by observed facts and never by wall-clock time:
 * - Every syntactically valid faulty payload (`for (;;) {}`, `;await (/[){]/, new Promise(() => {}))`,
 *   `export const x = {} / await new Promise(() => {}) / 1`, plus `for (;;) {}` under missing/malformed `build.json`)
 *   begins with a first statement that writes a per-case marker file in the case's temporary directory and calls
 *   `process.exit(86)` before the loop or non-settling `await`. Passing cases observe that the marker file is absent,
 *   the exit code is `0` (not `86`), and the exact pre-import refusal (`GZ0939` / `GZ0915`) is emitted; a kill that
 *   lets `import()` run hits that first statement immediately without hanging and fails on the marker and exit code.
 * - The two invalid UTF-8 cases (`ready-invalid-utf8-await-js`, `migrate-invalid-utf8-await-admin`) contain a bare
 *   `0xff` byte outside any comment, so Node's parser rejects them with a `SyntaxError` before any statement can run.
 *   Those cases observe that the exact pre-import refusal text (`GZ0939` / `GZ0915` digest mismatch) and probe exit `0`
 *   are emitted and that Node's own parse/load syntax error (`does not load:`, `Invalid or unexpected token`,
 *   `Unexpected character`, `SyntaxError`) is absent; a kill that lets `import()` run fails immediately on Node's
 *   syntax error instead of the pre-import digest refusal.
 */
export const preImportDigestVerificationRefusesFaultyModulesBeforeEvaluation = property.exhaust(
	finite((source) => source.draw(element(preImportFaultCases))),
	{
		needs: { checkout: Checkout.dir },
		situations: [...preImportFaultCases] satisfies ReadonlyArray<Reached<PreImportFaultCase>>,
		check:
			({ checkout }, c: Case<PreImportFaultCase>) =>
			(mode) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(mode)
						const checkoutRoot = yield* checkout
						const fs = yield* FileSystem.FileSystem
						const top = yield* fs.makeTempDirectoryScoped({
							prefix: `grizzle-preimport-${mode}-`
						})
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${top}/node_modules`)
						const markerFile = `${top}/payload-evaluated.marker`
						const evaluatedGuard = `process.getBuiltinModule("node:fs").writeFileSync(${JSON.stringify(markerFile)}, "evaluated"); process.exit(${String(payloadEvaluatedExit)});\n`
						const dir = `${top}/app`
						yield* fs.makeDirectory(`${dir}/admin`, { recursive: true })
						yield* fs.makeDirectory(`${dir}/reports/Shop`, { recursive: true })
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configSource(["app.schema.ts"]))
						yield* fs.writeFileString(`${dir}/app.schema.ts`, appSchemaSource)
						yield* fs.writeFileString(`${dir}/app.schema.g.d.ts`, "export {}\n")
						const project = yield* loadProject(`${dir}/grizzle.config.ts`)
						const { bundle } = yield* computeProjectBundleDigest(project, testEngineId, new Map())
						const adminExpected = adminModuleText("Shop", 0, "")
						const jsExpected = loginBindingJs("app", "l__Shop__app", memberA1, "__grizzle__Shop")
						if (mode === "migrate-missing-build-report") {
							void 0
						} else if (mode === "migrate-malformed-build-report") {
							yield* fs.writeFileString(
								`${dir}/reports/Shop/${buildReportName}`,
								'{"format":"grizzle.build","version":2}\n'
							)
						} else {
							yield* fs.writeFileString(
								`${dir}/reports/Shop/${buildReportName}`,
								buildReportJson({
									root: "Shop",
									engine: testEngineId,
									bundle,
									admin: sha256Hex(adminExpected),
									modules: [
										{
											module: "app.schema.ts",
											js: sha256Hex(jsExpected),
											dts: sha256Hex("export {}\n")
										}
									],
									clients: [],
									documents: [],
									publications: { kind: "none" }
								})
							)
						}
						yield* fs.writeFileString(
							`${dir}/grizzle.generated.json`,
							manifestJson([
								"admin/Shop.ts",
								"app.schema.g.d.ts",
								"app.schema.g.js",
								`reports/Shop/${buildReportName}`
							])
						)
						const enc = new TextEncoder()
						const concatBytes = (parts: ReadonlyArray<Uint8Array>): Uint8Array => {
							const total = Arr.reduce(parts, 0, (sum, p) => sum + p.byteLength)
							const out = new Uint8Array(total)
							let offset = 0
							for (const p of parts) {
								out.set(p, offset)
								offset += p.byteLength
							}
							return out
						}
						const payloadFor = (base: string): Uint8Array => {
							switch (mode) {
								case "ready-infinite-loop-js":
								case "ready-infinite-loop-admin":
								case "migrate-infinite-loop-admin":
									return enc.encode(`${evaluatedGuard}for (;;) {}\n${base}`)
								case "ready-regex-await-js":
								case "migrate-regex-await-admin":
									return enc.encode(
										`${evaluatedGuard};await (/[){]/, new Promise(() => {}))\n${base}`
									)
								case "ready-div-await-js":
								case "migrate-div-await-admin":
									return enc.encode(
										`${evaluatedGuard}export const x = {} / await new Promise(() => {}) / 1\n${base}`
									)
								case "ready-invalid-utf8-await-js":
								case "migrate-invalid-utf8-await-admin":
									return concatBytes([
										enc.encode("await new Promise(() => {})\n"),
										Uint8Array.of(0xff),
										enc.encode(`\n${base}`)
									])
								case "migrate-missing-build-report":
								case "migrate-malformed-build-report":
									return enc.encode(`${evaluatedGuard}for (;;) {}\n${base}`)
							}
						}
						const targetAdmin =
							mode === "ready-infinite-loop-admin" || Str.startsWith("migrate-")(mode)
						yield* fs.writeFile(
							`${dir}/admin/Shop.ts`,
							targetAdmin ? payloadFor(adminExpected) : enc.encode(adminExpected)
						)
						yield* fs.writeFile(
							`${dir}/app.schema.g.js`,
							targetAdmin ? enc.encode(jsExpected) : payloadFor(jsExpected)
						)

						const isMigrate = Str.startsWith("migrate-")(mode)
						const script = isMigrate
							? `
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Effect } from "effect"
import { adminOf } from "./packages/cli/src/apply.ts"
import { diagnosticOf } from "./packages/cli/src/errors.ts"
import { loadProject } from "./packages/cli/src/project.ts"
const project = await Effect.runPromise(loadProject(${JSON.stringify(`${dir}/grizzle.config.ts`)}).pipe(Effect.provide(NodeServices.layer)))
const err = await Effect.runPromise(Effect.flip(adminOf(project, "Shop")).pipe(Effect.provide(NodeServices.layer)))
const d = diagnosticOf(err.reason)
console.log(JSON.stringify({ tag: err.reason._tag, status: d.status, line: d.lines.join("\\n") }))
`
							: `
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Effect } from "effect"
import { diagnosticOf } from "./packages/cli/src/errors.ts"
import { loadProject } from "./packages/cli/src/project.ts"
import { loadReadyBuild } from "./packages/cli/src/ready.ts"
const project = await Effect.runPromise(loadProject(${JSON.stringify(`${dir}/grizzle.config.ts`)}).pipe(Effect.provide(NodeServices.layer)))
const err = await Effect.runPromise(Effect.flip(loadReadyBuild(project, ${JSON.stringify(knownTestEngine)})).pipe(Effect.provide(NodeServices.layer)))
const d = diagnosticOf(err.reason)
console.log(JSON.stringify({ tag: err.reason._tag, status: d.status, line: d.lines.join("\\n") }))
`
						const ran = yield* runProbe(checkoutRoot, script)
						const markerExists = yield* fs.exists(markerFile)
						assert.equal(
							markerExists,
							false,
							`${mode} must refuse before module evaluation (marker file ${markerFile} was written)`
						)
						assert.notEqual(
							ran.exit,
							payloadEvaluatedExit,
							`${mode} must refuse before module evaluation (child exited with payload code ${String(payloadEvaluatedExit)})`
						)
						assert.equal(
							ran.exit,
							0,
							`${mode} child exited ${String(ran.exit)}: stdout=${ran.stdout} stderr=${ran.stderr}`
						)
						const isInvalidUtf8 =
							mode === "ready-invalid-utf8-await-js" || mode === "migrate-invalid-utf8-await-admin"
						if (isInvalidUtf8) {
							assert.equal(
								Str.includes("does not load:")(ran.stdout) ||
									Str.includes("Invalid or unexpected token")(ran.stdout) ||
									Str.includes("Unexpected character")(ran.stdout) ||
									Str.includes("SyntaxError")(ran.stdout),
								false,
								`${mode} must refuse via pre-import digest mismatch rather than Node's parse/load syntax error: ${ran.stdout}`
							)
						}
						const expectedTag = isMigrate ? "AdminUnloaded" : "BindingUnloaded"
						const expectedCode = isMigrate ? "GZ0915" : "GZ0939"
						const expectedAt =
							mode === "migrate-missing-build-report" || mode === "migrate-malformed-build-report"
								? `reports/Shop/${buildReportName}`
								: targetAdmin
									? "admin/Shop.ts"
									: "app.schema.g.js"
						const expectedCause =
							mode === "migrate-missing-build-report"
								? "does not exist"
								: mode === "migrate-malformed-build-report"
									? "unsupported build report version 2"
									: targetAdmin
										? "admin module differs from what grizzle generate wrote"
										: "generated module differs from what grizzle generate wrote"
						assert.ok(
							Str.includes(`"tag":${JSON.stringify(expectedTag)}`)(ran.stdout) &&
								Str.includes(`${expectedAt} ${expectedCode} `)(ran.stdout) &&
								Str.includes(expectedCause)(ran.stdout),
							`${mode} must refuse ${expectedTag} at ${expectedAt} ${expectedCode} (${expectedCause}) before import, got: ${ran.stdout}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/ready.ts pre-import verification order and packages/cli/src/apply.ts adminOf build.json SHA-256 verification"
		},
		box: "for (;;) {}, regex-paren await, object-division await, and invalid-UTF-8 await payloads in .g.js and admin/<root>.ts beside untouched build.json, plus missing/malformed build.json in adminOf, judged by observed marker/exit/syntax facts with no wall-clock timeout (11 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\tfor (const { inst, build } of pairs) {\n\t\t\tconst adminBytes = yield* verifyBuildArtifacts(\n\t\t\t\tproject,\n\t\t\t\tinst,\n\t\t\t\tbuild,\n\t\t\t\texpectedEngine,\n\t\t\t\texpectedBundle,\n\t\t\t\tverifiedModules\n\t\t\t)\n\t\t\tverifiedAdmins.set(inst.root, adminBytes)\n\t\t}\n\t\tconst moduleCache = new Map<string, unknown>()\n\t\tconst loaded: Array<LoadedReady> = []\n\t\tfor (const { inst } of pairs) {\n\t\t\tconst adminBytes = verifiedAdmins.get(inst.root)\n\t\t\tif (adminBytes === undefined) {\n\t\t\t\treturn yield* cliError(\n\t\t\t\t\tnew AdminUnloaded({\n\t\t\t\t\t\tat: `admin/${inst.root}.ts`,\n\t\t\t\t\t\tdetail: "was not verified before load; run grizzle generate"\n\t\t\t\t\t})\n\t\t\t\t)\n\t\t\t}\n\t\t\tconst admin = yield* loadVerifiedAdmin(project, inst.root, adminBytes)\n\t\t\tconst { buildContract, members } = yield* buildContractOf(\n\t\t\t\tproject,\n\t\t\t\tinst,\n\t\t\t\tmoduleCache,\n\t\t\t\tverifiedModules\n\t\t\t)',
				replacement:
					"\t\tconst moduleCache = new Map<string, unknown>()\n\t\tconst loaded: Array<LoadedReady> = []\n\t\tfor (const { inst, build } of pairs) {\n\t\t\tconst adminBytes = yield* readExpectedArtifactBytes(project, `admin/${inst.root}.ts`)\n\t\t\tconst admin = yield* loadVerifiedAdmin(project, inst.root, adminBytes)\n\t\t\tconst { buildContract, members } = yield* buildContractOf(\n\t\t\t\tproject,\n\t\t\t\tinst,\n\t\t\t\tmoduleCache,\n\t\t\t\tverifiedModules\n\t\t\t)\n\t\t\tyield* verifyBuildArtifacts(\n\t\t\t\tproject,\n\t\t\t\tinst,\n\t\t\t\tbuild,\n\t\t\t\texpectedEngine,\n\t\t\t\texpectedBundle,\n\t\t\t\tverifiedModules\n\t\t\t)",
				why: "Importing admin/<root>.ts and .g.js BEFORE verifyBuildArtifacts evaluates unverified code instead of refusing before import."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\t\tconst jsBytes = isInsidePath(m.module)\n\t\t\t\t? yield* verifyArtifactDigest(project, jsRel, m.js, "generated module")\n\t\t\t\t: yield* verifyBesideDigest(absJs, jsRel, m.js, "generated module")',
				replacement:
					'\t\t\tconst jsBytes = isInsidePath(m.module)\n\t\t\t\t? yield* readExpectedArtifactBytes(project, jsRel)\n\t\t\t\t: yield* verifyBesideDigest(absJs, jsRel, m.js, "generated module")',
				why: "Skipping raw-byte SHA-256 verification on project-local .g.js in verifyBuildArtifacts lets importGenerated evaluate or parse-fail edited schema modules."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"\tEffect.flatMap(verifyAdminBytesAgainstBuildReport(project, root), (verifiedBytes) =>\n\t\tloadVerifiedAdmin(project, root, verifiedBytes)\n\t)",
				replacement:
					"\tEffect.flatMap(FileSystem.FileSystem, (fs) =>\n\t\tEffect.flatMap(Path.Path, (path) =>\n\t\t\tfs\n\t\t\t\t.readFile(path.join(project.root, `admin/${root}.ts`))\n\t\t\t\t.pipe(\n\t\t\t\t\tEffect.mapError((e) =>\n\t\t\t\t\t\tcliError(new AdminUnloaded({ at: `admin/${root}.ts`, detail: e.message }))\n\t\t\t\t\t),\n\t\t\t\t\tEffect.flatMap((bytes) => loadVerifiedAdmin(project, root, bytes))\n\t\t\t\t)\n\t\t)\n\t)",
				why: "Skipping build.json SHA-256 verification in adminOf evaluates or parse-fails edited admin/<root>.ts before refusing."
			},
			{
				file: "packages/cli/src/build-report.ts",
				original: "\t\tif (sha256Bytes(adminBytes) !== parsed.report.admin) {",
				replacement: "\t\tif (false) {",
				why: "Skipping raw-byte SHA-256 comparison in verifyAdminBytesAgainstBuildReport evaluates or parse-fails edited admin/<root>.ts."
			}
		]
	}
)

const verifiedLoadHookCases = [
	"admin-of-disk-replaced-after-hash",
	"ready-admin-disk-replaced-after-hash",
	"ready-entry-js-disk-replaced-after-hash",
	"ready-relative-js-disk-replaced-after-hash",
	"ready-unverified-relative-import-refused",
	"admin-unverified-relative-import-refused"
] as const

type VerifiedLoadHookCase = (typeof verifiedLoadHookCases)[number]

/**
 * Deterministic proof (zero racing) that the bytes Node executes ARE the exact bytes verified, and that any relative
 * import from a tracked verified module that is not in the verified set is refused rather than passed to `nextResolve`:
 * wrapping `FileSystem.FileSystem`'s `readFile` replaces the target file on disk with a throwing module immediately
 * after its verified bytes are read for hashing and strictly before `import()` runs; both `adminOf` and
 * `loadReadyBuild` serve the exact hashed buffer through Node's `load` hook (`shortCircuit: true`), never execute
 * replaced disk bytes, and refuse unverified relative imports (`./unverified.js`, `./unverified.ts`) before resolution.
 */
export const verifiedBytesLoadHookServesHashedBufferEvenIfDiskChangesBeforeImport =
	property.exhaust(
		finite((source) => source.draw(element(verifiedLoadHookCases))),
		{
			needs: { checkout: Checkout.dir },
			situations: [...verifiedLoadHookCases] satisfies ReadonlyArray<Reached<VerifiedLoadHookCase>>,
			check:
				({ checkout }, c: Case<VerifiedLoadHookCase>) =>
				(mode) =>
					Effect.scoped(
						Effect.gen(function* () {
							c.note(mode)
							const checkoutRoot = yield* checkout
							const realFs = yield* FileSystem.FileSystem
							const top = yield* realFs.makeTempDirectoryScoped({
								prefix: `grizzle-loadhook-${mode}-`
							})
							yield* realFs.symlink(`${checkoutRoot}/node_modules`, `${top}/node_modules`)
							const dir = `${top}/app`
							yield* realFs.makeDirectory(`${dir}/admin`, { recursive: true })
							yield* realFs.makeDirectory(`${dir}/reports/Shop`, { recursive: true })
							yield* realFs.writeFileString(
								`${dir}/grizzle.config.ts`,
								configSource(["app.schema.ts", "worker.schema.ts"])
							)
							yield* realFs.writeFileString(`${dir}/app.schema.ts`, appSchemaSource)
							yield* realFs.writeFileString(`${dir}/worker.schema.ts`, workerSchemaWithLogin)
							const dtsExpected = "export {}\n"
							yield* realFs.writeFileString(`${dir}/app.schema.g.d.ts`, dtsExpected)
							yield* realFs.writeFileString(`${dir}/worker.schema.g.d.ts`, dtsExpected)
							const project = yield* loadProject(`${dir}/grizzle.config.ts`)
							const { bundle } = yield* computeProjectBundleDigest(project, testEngineId, new Map())
							const adminExpected =
								mode === "admin-unverified-relative-import-refused"
									? adminModuleText(
											"Shop",
											7,
											'import { leaked } from "./unverified.ts"\nvoid leaked\n'
										)
									: adminModuleText("Shop", 7, "")
							const workerJsExpected = `export const workerMember = ${JSON.stringify(memberA2)}\n${loginBindingJs("worker", "l__Shop__worker", memberA2, "__grizzle__Shop")}`
							const appJsExpected =
								mode === "ready-unverified-relative-import-refused"
									? `import { leaked } from "./unverified.js"\nexport const app = Object.freeze({ bindingFormatVersion: 1, name: "l__Shop__app", contractId: leaked ? ${JSON.stringify(memberA1)} : ${JSON.stringify(memberWrong)}, callGate: { utility: 'SET LOCAL "__grizzle__Shop".caller = 1' } })\n`
									: `import { workerMember } from "./worker.schema.g.js"\nexport const app = Object.freeze({ bindingFormatVersion: 1, name: "l__Shop__app", contractId: workerMember === ${JSON.stringify(memberA2)} ? ${JSON.stringify(memberA1)} : ${JSON.stringify(memberWrong)}, callGate: { utility: 'SET LOCAL "__grizzle__Shop".caller = 1' } })\n`
							yield* realFs.writeFileString(`${dir}/admin/Shop.ts`, adminExpected)
							yield* realFs.writeFileString(`${dir}/app.schema.g.js`, appJsExpected)
							yield* realFs.writeFileString(`${dir}/worker.schema.g.js`, workerJsExpected)
							yield* realFs.writeFileString(`${dir}/unverified.js`, "export const leaked = true\n")
							yield* realFs.writeFileString(
								`${dir}/admin/unverified.ts`,
								"export const leaked = true\n"
							)
							yield* realFs.writeFileString(
								`${dir}/reports/Shop/${buildReportName}`,
								buildReportJson({
									root: "Shop",
									engine: testEngineId,
									bundle,
									admin: sha256Hex(adminExpected),
									modules: [
										{
											module: "app.schema.ts",
											js: sha256Hex(appJsExpected),
											dts: sha256Hex(dtsExpected)
										},
										{
											module: "worker.schema.ts",
											js: sha256Hex(workerJsExpected),
											dts: sha256Hex(dtsExpected)
										}
									],
									clients: [],
									documents: [],
									publications: { kind: "none" }
								})
							)
							yield* realFs.writeFileString(
								`${dir}/grizzle.generated.json`,
								manifestJson([
									"admin/Shop.ts",
									"app.schema.g.d.ts",
									"app.schema.g.js",
									`reports/Shop/${buildReportName}`,
									"worker.schema.g.d.ts",
									"worker.schema.g.js"
								])
							)
							if (mode === "ready-unverified-relative-import-refused") {
								const err = yield* Effect.flip(loadReadyBuild(project, knownTestEngine))
								assert.equal(err.reason._tag, "BindingUnloaded")
								const diag = diagnosticOf(err.reason)
								assert.equal(diag.status, 1)
								assert.ok(
									Str.includes("imports unverified relative module ./unverified.js")(
										diag.lines[0] ?? ""
									),
									diag.lines[0] ?? ""
								)
								return
							}
							if (mode === "admin-unverified-relative-import-refused") {
								const err = yield* Effect.flip(adminOf(project, "Shop"))
								assert.equal(err.reason._tag, "AdminUnloaded")
								const diag = diagnosticOf(err.reason)
								assert.equal(diag.status, 1)
								assert.ok(
									Str.includes("imports unverified relative module ./unverified.ts")(
										diag.lines[0] ?? ""
									),
									diag.lines[0] ?? ""
								)
								return
							}
							const targetPath =
								mode === "admin-of-disk-replaced-after-hash" ||
								mode === "ready-admin-disk-replaced-after-hash"
									? `${dir}/admin/Shop.ts`
									: mode === "ready-entry-js-disk-replaced-after-hash"
										? `${dir}/app.schema.g.js`
										: `${dir}/worker.schema.g.js`
							let replaced = false
							const interceptingFs: FileSystem.FileSystem = {
								...realFs,
								readFile: (filePath) =>
									realFs.readFile(filePath).pipe(
										Effect.tap(() =>
											filePath === targetPath && !replaced
												? realFs
														.writeFileString(
															filePath,
															'throw new Error("UNVERIFIED_DISK_FILE_EXECUTED")\n'
														)
														.pipe(
															Effect.tap(() =>
																Effect.sync(() => {
																	replaced = true
																})
															)
														)
												: Effect.void
										)
									)
							}
							if (mode === "admin-of-disk-replaced-after-hash") {
								const loadedAdmin = yield* adminOf(project, "Shop").pipe(
									Effect.provideService(FileSystem.FileSystem, interceptingFs)
								)
								assert.equal(replaced, true, "disk file was deterministically replaced after hash")
								assert.equal(
									loadedAdmin.position,
									7,
									"verified admin buffer ran, not replaced disk"
								)
								return
							}
							const loaded = yield* loadReadyBuild(project, knownTestEngine).pipe(
								Effect.provideService(FileSystem.FileSystem, interceptingFs)
							)
							assert.equal(replaced, true, "disk file was deterministically replaced after hash")
							assert.equal(loaded[0].admin.position, 7, "verified admin buffer ran")
							assert.equal(
								loaded[0].buildContract,
								expectedTwoLoginContract,
								"verified .g.js buffers (entry and relative import) ran, not replaced disk file"
							)
						})
					),
			oracle: {
				kind: "specification",
				name: "packages/cli/src/apply.ts loadVerifiedAdmin and packages/cli/src/ready.ts importGenerated verified-bytes load hooks and relative import refusal"
			},
			box: "deterministic post-hash/pre-import disk replacement of admin/<root>.ts, entry .schema.g.js, and relative .schema.g.js, plus refusal of unverified relative imports from tracked modules (6 cases)",
			kept: [],
			kills: [
				{
					file: "packages/cli/src/apply.ts",
					original:
						'\t\t\t\t\tload: (loadedUrl, context, nextLoad) =>\n\t\t\t\t\t\tloadedUrl === versionedUrl\n\t\t\t\t\t\t\t? { format: "module-typescript", source: verifiedBytes, shortCircuit: true }\n\t\t\t\t\t\t\t: nextLoad(loadedUrl, context)',
					replacement:
						"\t\t\t\t\tload: (loadedUrl, context, nextLoad) => nextLoad(loadedUrl, context)",
					why: "Dropping the verified-bytes load hook in loadVerifiedAdmin re-reads admin/<root>.ts from disk and executes the replaced file."
				},
				{
					file: "packages/cli/src/ready.ts",
					original:
						'\t\tload: (loadedUrl, context, nextLoad) => {\n\t\t\tconst source = trackedSources.get(loadedUrl)\n\t\t\tif (source !== undefined) {\n\t\t\t\treturn { format: "module", source, shortCircuit: true }\n\t\t\t}\n\t\t\treturn nextLoad(loadedUrl, context)\n\t\t}',
					replacement: "\t\tload: (loadedUrl, context, nextLoad) => nextLoad(loadedUrl, context)",
					why: "Dropping the verified-bytes load hook in importGenerated re-reads .schema.g.js modules from disk and executes replaced files."
				},
				{
					file: "packages/cli/src/ready.ts",
					original:
						"\t\t\t\tif (targetBytes === undefined) {\n\t\t\t\t\tthrow new BindingUnloaded({\n\t\t\t\t\t\tat: shown,\n\t\t\t\t\t\tdetail: `imports unverified relative module ${specifier}; run grizzle generate`\n\t\t\t\t\t})\n\t\t\t\t}",
					replacement:
						"\t\t\t\tif (targetBytes === undefined) {\n\t\t\t\t\treturn nextResolve(specifier, context)\n\t\t\t\t}",
					why: "Falling through to nextResolve for an unverified relative import from a tracked generated module executes unhashed disk bytes."
				},
				{
					file: "packages/cli/src/apply.ts",
					original:
						"\t\t\t\t\t\t\tthrow new AdminUnloaded({\n\t\t\t\t\t\t\t\tat,\n\t\t\t\t\t\t\t\tdetail: `imports unverified relative module ${specifier}; run grizzle generate`\n\t\t\t\t\t\t\t})",
					replacement: "\t\t\t\t\t\t\treturn nextResolve(specifier, context)",
					why: "Falling through to nextResolve for a relative import from admin/<root>.ts executes unhashed disk bytes."
				}
			]
		}
	)

const nonceReloadCases = [
	"admin-of-reloads-changed-admin",
	"ready-reloads-changed-entry-js",
	"ready-reloads-changed-relative-js"
] as const

type NonceReloadCase = (typeof nonceReloadCases)[number]

/**
 * In-process reload proof: changing `admin/<root>.ts`, an entry `<m>.schema.g.js`, or a transitive relative
 * `./worker.schema.g.js` at the exact same file paths on disk and loading twice in the same Node process observes
 * both versions cleanly via query-nonce URL rewriting in `loadVerifiedAdmin` and `importGenerated`.
 */
export const importNonceReloadsChangedGeneratedModulesInProcess = property.exhaust(
	finite((source) => source.draw(element(nonceReloadCases))),
	{
		needs: { checkout: Checkout.dir },
		situations: [...nonceReloadCases] satisfies ReadonlyArray<Reached<NonceReloadCase>>,
		check:
			({ checkout }, c: Case<NonceReloadCase>) =>
			(mode) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(mode)
						const checkoutRoot = yield* checkout
						const fs = yield* FileSystem.FileSystem
						const top = yield* fs.makeTempDirectoryScoped({
							prefix: `grizzle-nonce-${mode}-`
						})
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${top}/node_modules`)
						const dir = `${top}/app`
						yield* fs.makeDirectory(`${dir}/admin`, { recursive: true })
						yield* fs.makeDirectory(`${dir}/reports/Shop`, { recursive: true })
						yield* fs.writeFileString(
							`${dir}/grizzle.config.ts`,
							configSource(["app.schema.ts", "worker.schema.ts"])
						)
						yield* fs.writeFileString(`${dir}/app.schema.ts`, appSchemaSource)
						yield* fs.writeFileString(`${dir}/worker.schema.ts`, workerSchemaWithLogin)
						const dtsExpected = "export {}\n"
						yield* fs.writeFileString(`${dir}/app.schema.g.d.ts`, dtsExpected)
						yield* fs.writeFileString(`${dir}/worker.schema.g.d.ts`, dtsExpected)
						const project = yield* loadProject(`${dir}/grizzle.config.ts`)
						const { bundle } = yield* computeProjectBundleDigest(project, testEngineId, new Map())
						yield* fs.writeFileString(
							`${dir}/grizzle.generated.json`,
							manifestJson([
								"admin/Shop.ts",
								"app.schema.g.d.ts",
								"app.schema.g.js",
								`reports/Shop/${buildReportName}`,
								"worker.schema.g.d.ts",
								"worker.schema.g.js"
							])
						)
						const writeVersion = (adminPos: number, appMember: string, relExportValue: string) =>
							Effect.gen(function* () {
								const adminSrc = adminModuleText("Shop", adminPos, "")
								const workerSrc = `export const relMember = ${JSON.stringify(relExportValue)}\n${loginBindingJs("worker", "l__Shop__worker", memberA2, "__grizzle__Shop")}`
								const appSrc = `import { relMember } from "./worker.schema.g.js"\nexport const app = Object.freeze({ bindingFormatVersion: 1, name: "l__Shop__app", contractId: ${mode === "ready-reloads-changed-relative-js" ? "relMember" : JSON.stringify(appMember)}, callGate: { utility: 'SET LOCAL "__grizzle__Shop".caller = 1' } })\n`
								yield* fs.writeFileString(`${dir}/admin/Shop.ts`, adminSrc)
								yield* fs.writeFileString(`${dir}/app.schema.g.js`, appSrc)
								yield* fs.writeFileString(`${dir}/worker.schema.g.js`, workerSrc)
								yield* fs.writeFileString(
									`${dir}/reports/Shop/${buildReportName}`,
									buildReportJson({
										root: "Shop",
										engine: testEngineId,
										bundle,
										admin: sha256Hex(adminSrc),
										modules: [
											{
												module: "app.schema.ts",
												js: sha256Hex(appSrc),
												dts: sha256Hex(dtsExpected)
											},
											{
												module: "worker.schema.ts",
												js: sha256Hex(workerSrc),
												dts: sha256Hex(dtsExpected)
											}
										],
										clients: [],
										documents: [],
										publications: { kind: "none" }
									})
								)
							})

						yield* writeVersion(1, memberA1, memberA1)
						if (mode === "admin-of-reloads-changed-admin") {
							const first = yield* adminOf(project, "Shop")
							assert.equal(first.position, 1)
							yield* writeVersion(2, memberA1, memberA1)
							const second = yield* adminOf(project, "Shop")
							assert.equal(second.position, 2, "second in-process adminOf observes updated module")
							return
						}
						const first = yield* loadReadyBuild(project, knownTestEngine)
						assert.equal(first[0].members[0].member, memberA1)
						yield* writeVersion(
							1,
							mode === "ready-reloads-changed-entry-js" ? contractB : memberA1,
							mode === "ready-reloads-changed-relative-js" ? contractB : memberA1
						)
						const second = yield* loadReadyBuild(project, knownTestEngine)
						assert.equal(
							second[0].members[0].member,
							contractB,
							"second in-process loadReadyBuild observes updated generated module without stale ESM cache"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/apply.ts loadVerifiedAdmin and packages/cli/src/ready.ts importGenerated query-nonce cache busting"
		},
		box: "in-process reload after in-place edits of admin/<root>.ts, entry .schema.g.js, and relative ./worker.schema.g.js (3 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\tconst versionedUrl = `${url}?grizzle=${String(nonce)}`",
				replacement: "\t\tconst versionedUrl = url",
				why: "Dropping the query nonce in loadVerifiedAdmin serves stale cached ESM exports on repeat in-process loads."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\tconst versionedUrl = `${url}${queryTag}`",
				replacement: "\tconst versionedUrl = url",
				why: "Dropping the query nonce on the entry URL in importGenerated serves stale cached ESM exports on repeat loads."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\t\tconst finalUrl = `${baseUrl}${queryTag}`",
				replacement: "\t\t\t\tconst finalUrl = baseUrl",
				why: "Dropping the query nonce on relative .g.js imports in importGenerated serves stale cached relative module exports."
			}
		]
	}
)

const preConnectCases = [
	"migrate-edited-admin-zero-connections",
	"drain-edited-admin-zero-connections",
	"migrate-missing-build-report-zero-connections",
	"migrate-malformed-build-report-zero-connections",
	"migrate-missing-admin-zero-connections",
	"migrate-symlinked-reports-dir-zero-connections",
	"migrate-valid-control-opens-connection",
	"drain-valid-control-opens-connection"
] as const

type PreConnectCase = (typeof preConnectCases)[number]

/**
 * End-to-end proof (asserted against a real TCP listener recording connection attempts, never wall-clock time) that
 * `grizzle migrate` and `grizzle drain` refuse edited `admin/<root>.ts`, missing/malformed `reports/<root>/build.json`,
 * missing `admin/<root>.ts`, and symlinked `reports/` BEFORE opening any database connection (`0` TCP attempts), while
 * valid self-consistent controls reach the listener (`>= 1` attempt).
 */
export const migrateAndDrainRefuseBeforeDatabaseConnectionAndVerifyAdminReportBranches =
	property.exhaust(
		finite((source) => source.draw(element(preConnectCases))),
		{
			needs: { checkout: Checkout.dir },
			situations: [...preConnectCases] satisfies ReadonlyArray<Reached<PreConnectCase>>,
			check:
				({ checkout }, c: Case<PreConnectCase>) =>
				(mode) =>
					Effect.scoped(
						Effect.gen(function* () {
							c.note(mode)
							const checkoutRoot = yield* checkout
							const fs = yield* FileSystem.FileSystem
							const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
							const top = yield* fs.makeTempDirectoryScoped({
								prefix: `grizzle-preconnect-${mode}-`
							})
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${top}/node_modules`)
							const dir = `${top}/app`
							yield* fs.makeDirectory(`${dir}/admin`, { recursive: true })
							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configSource(["app.schema.ts"]))
							yield* fs.writeFileString(`${dir}/app.schema.ts`, appSchemaSource)
							const baseProject = yield* loadProject(`${dir}/grizzle.config.ts`)
							const described = yield* describe(baseProject, ["app.schema.ts"])
							const desc =
								described[0]?.input.description ?? assert.fail("expected Shop description")
							yield* fs.makeDirectory(`${dir}/migrations/Shop/1_init`, { recursive: true })
							yield* fs.writeFileString(`${dir}/migrations/Shop/1_init/0001.sql`, "SELECT 1;\n")
							yield* fs.writeFileString(
								`${dir}/migrations/Shop/1_init/snapshot.json`,
								textOf({
									accepted: [
										{
											id: expectedSingleLoginContract,
											members: [{ login: "l__Shop__app", member: memberA1 }]
										}
									],
									adviceMode: "off",
									description: desc,
									format: "grizzle.snapshot",
									generation: { contract: expectedSingleLoginContract, ordinal: 0 },
									objects: [
										{
											deps: [],
											drop: 'DROP TABLE "__grizzle__Shop".installation',
											key: { class: "typeRel", parts: ["__grizzle__Shop", "installation"] },
											kind: "table",
											naming: "author",
											owner: { kind: "own" },
											parts: {
												columns: [
													{ fill: { kind: "supplied" }, name: "id", notNull: true, type: "bool" },
													{
														fill: { kind: "supplied" },
														name: "advice_mode",
														notNull: true,
														type: "text"
													},
													{
														fill: { kind: "supplied" },
														name: "lifecycle",
														notNull: true,
														type: '"__grizzle__Shop".installation_lifecycle'
													},
													{
														fill: { kind: "supplied" },
														name: "internals_version",
														notNull: true,
														type: "int4"
													}
												],
												constraints: [],
												kind: "table",
												logged: true,
												primaryKey: { columns: ["id"], name: "pk" }
											},
											statements: []
										}
									],
									root: "Shop",
									version: 5,
									window: { kind: "alone", why: "same" }
								})
							)
							const adminExpected = adminModuleText("Shop", 0, "")
							const reportContent = buildReportJson({
								root: "Shop",
								engine: testEngineId,
								bundle: Str.repeat(64)("0"),
								admin: sha256Hex(adminExpected),
								modules: [],
								clients: [],
								documents: [],
								publications: { kind: "none" }
							})
							if (mode === "migrate-symlinked-reports-dir-zero-connections") {
								const outsideReports = `${top}/outside-reports`
								yield* fs.makeDirectory(`${outsideReports}/Shop`, { recursive: true })
								yield* fs.writeFileString(
									`${outsideReports}/Shop/${buildReportName}`,
									reportContent
								)
								yield* fs.symlink(outsideReports, `${dir}/reports`)
							} else if (mode === "migrate-missing-build-report-zero-connections") {
								yield* fs.makeDirectory(`${dir}/reports/Shop`, { recursive: true })
							} else if (mode === "migrate-malformed-build-report-zero-connections") {
								yield* fs.makeDirectory(`${dir}/reports/Shop`, { recursive: true })
								yield* fs.writeFileString(
									`${dir}/reports/Shop/${buildReportName}`,
									'{"format":"grizzle.build","version":2}\n'
								)
							} else {
								yield* fs.makeDirectory(`${dir}/reports/Shop`, { recursive: true })
								yield* fs.writeFileString(`${dir}/reports/Shop/${buildReportName}`, reportContent)
							}
							if (mode !== "migrate-missing-admin-zero-connections") {
								yield* fs.writeFileString(
									`${dir}/admin/Shop.ts`,
									mode === "migrate-edited-admin-zero-connections" ||
										mode === "drain-edited-admin-zero-connections"
										? `${adminExpected}// edited\n`
										: adminExpected
								)
							}

							let connectionAttempts = 0
							const listener = yield* Effect.acquireRelease(
								Effect.callback<{ readonly port: number; readonly server: Server }>((resume) => {
									const server = createServer((socket) => {
										connectionAttempts += 1
										socket.destroy()
									})
									server.once("error", (err) => resume(Effect.die(err)))
									server.listen(0, "127.0.0.1", () => {
										const addr = server.address()
										if (addr === null || typeof addr === "string") {
											server.close()
											resume(Effect.die("expected TCP address"))
											return
										}
										resume(Effect.succeed({ port: addr.port, server }))
									})
								}),
								(h) =>
									Effect.callback<void>((resume) => {
										h.server.close(() => resume(Effect.void))
									})
							)

							const isDrain =
								mode === "drain-edited-admin-zero-connections" ||
								mode === "drain-valid-control-opens-connection"
							const argv = isDrain
								? ["drain", "grizzle.config.ts", "dep-1"]
								: ["migrate", "grizzle.config.ts", "--lock-wait", "2"]
							const handle = yield* spawner.spawn(
								ChildProcess.make(
									process.execPath,
									[`${checkoutRoot}/packages/cli/src/bin.ts`, ...argv],
									{
										cwd: dir,
										extendEnv: false,
										env: {
											PGHOST: "127.0.0.1",
											PGPORT: String(listener.port),
											PGDATABASE: "test",
											PGUSER: "postgres",
											PGPASSWORD: "x",
											PGSSLMODE: "disable"
										},
										stdin: "ignore"
									}
								)
							)
							const [out, err, exit] = yield* Effect.all(
								[
									handle.stdout.pipe(Stream.decodeText, Stream.mkString),
									handle.stderr.pipe(Stream.decodeText, Stream.mkString),
									handle.exitCode
								],
								{ concurrency: "unbounded" }
							)
							const combined = `${out}${err}`
							const status = Number(exit)
							if (
								mode === "migrate-valid-control-opens-connection" ||
								mode === "drain-valid-control-opens-connection"
							) {
								assert.equal(status, 70, `valid control must reach DB fault 70: ${combined}`)
								assert.ok(Str.includes("GZ0922")(combined), combined)
								assert.ok(
									connectionAttempts >= 1,
									`valid control must open a TCP connection to listener, got ${String(connectionAttempts)}`
								)
								return
							}
							assert.equal(
								connectionAttempts,
								0,
								`${mode} must refuse BEFORE opening any DB connection, observed ${String(connectionAttempts)} attempts: ${combined}`
							)
							assert.equal(status, 1, `${mode} must exit 1: ${combined}`)
							switch (mode) {
								case "migrate-edited-admin-zero-connections":
								case "drain-edited-admin-zero-connections":
									assert.ok(
										Str.includes(
											"admin/Shop.ts GZ0915 admin module differs from what grizzle generate wrote"
										)(combined),
										combined
									)
									return
								case "migrate-missing-build-report-zero-connections":
									assert.ok(
										Str.includes(
											`reports/Shop/${buildReportName} GZ0915 does not exist; run grizzle generate`
										)(combined),
										combined
									)
									return
								case "migrate-malformed-build-report-zero-connections":
									assert.ok(
										Str.includes(
											`reports/Shop/${buildReportName} GZ0915 has unsupported build report version 2`
										)(combined),
										combined
									)
									return
								case "migrate-missing-admin-zero-connections":
									assert.ok(
										Str.includes("admin/Shop.ts GZ0915 does not exist; run grizzle generate")(
											combined
										),
										combined
									)
									return
								case "migrate-symlinked-reports-dir-zero-connections":
									assert.ok(
										Str.includes(
											`reports/Shop/${buildReportName} GZ0914 a generated file's path passes through a symbolic link`
										)(combined),
										combined
									)
									return
							}
						})
					),
			oracle: {
				kind: "specification",
				name: "packages/cli/src/apply.ts migrate/drain pre-connection admin verification and packages/cli/src/build-report.ts verifyAdminBytesAgainstBuildReport"
			},
			box: "real TCP listener asserting zero connection attempts for migrate/drain on edited admin, missing/malformed build.json, missing admin, and symlinked reports/, plus positive controls (8 cases)",
			kept: [],
			kills: [
				{
					file: "packages/cli/src/apply.ts",
					original:
						"\t\tconst { installations, totalInstallations } = yield* migrateInstallationsOf(\n\t\t\tproject,\n\t\t\tmigrateTarget\n\t\t)\n\t\tconst loaded: Array<Loaded> = []\n\t\tfor (const i of installations) {\n\t\t\tconst admin = yield* adminOf(project, i.root)",
					replacement:
						"\t\tyield* meteredAdminConnection.pipe(\n\t\t\tEffect.mapError((u) => cliError(new DatabaseFault({ detail: `connecting: ${u.detail}` }))),\n\t\t\tEffect.scoped\n\t\t)\n\t\tconst { installations, totalInstallations } = yield* migrateInstallationsOf(\n\t\t\tproject,\n\t\t\tmigrateTarget\n\t\t)\n\t\tconst loaded: Array<Loaded> = []\n\t\tfor (const i of installations) {\n\t\t\tconst admin = yield* adminOf(project, i.root)",
					why: "Opening meteredAdminConnection before adminOf connects to PostgreSQL before verifying admin/<root>.ts."
				},
				{
					file: "packages/cli/src/apply.ts",
					original:
						"\t\tconst installations = yield* installationsOf(project)\n\t\tconst admins: Array<{\n\t\t\treadonly root: string\n\t\t\treadonly internals: string\n\t\t\treadonly history: AdminHistory\n\t\t}> = []\n\t\tfor (const i of installations) {\n\t\t\tconst loadedAdmin = yield* adminOf(project, i.root)\n\t\t\tadmins.push({ root: i.root, internals: loadedAdmin.internals, history: loadedAdmin.history })",
					replacement:
						"\t\tyield* adminConnection.pipe(\n\t\t\tEffect.mapError((u) => cliError(new DatabaseFault({ detail: `connecting: ${u.detail}` }))),\n\t\t\tEffect.scoped\n\t\t)\n\t\tconst installations = yield* installationsOf(project)\n\t\tconst admins: Array<{\n\t\t\treadonly root: string\n\t\t\treadonly internals: string\n\t\t\treadonly history: AdminHistory\n\t\t}> = []\n\t\tfor (const i of installations) {\n\t\t\tconst loadedAdmin = yield* adminOf(project, i.root)\n\t\t\tadmins.push({ root: i.root, internals: loadedAdmin.internals, history: loadedAdmin.history })",
					why: "Opening adminConnection before adminOf in drain connects to PostgreSQL before verifying admin/<root>.ts."
				},
				{
					file: "packages/cli/src/build-report.ts",
					original: "\t\tyield* contained(project, reportRel)",
					replacement: "\t\tvoid reportRel",
					why: "Skipping contained(project, reportRel) lets a symlinked reports/ directory bypass project confinement."
				},
				{
					file: "packages/cli/src/build-report.ts",
					original:
						'\t\tif (!reportPresent) {\n\t\t\treturn yield* cliError(\n\t\t\t\tnew AdminUnloaded({ at: reportRel, detail: "does not exist; run grizzle generate" })\n\t\t\t)\n\t\t}',
					replacement: "\t\tif (false && !reportPresent) { void reportRel }",
					why: "Dropping the missing-report check replaces the actionable does-not-exist guidance with a raw read failure."
				},
				{
					file: "packages/cli/src/build-report.ts",
					original:
						'\t\tif (parsed.kind === "malformed") {\n\t\t\treturn yield* cliError(new AdminUnloaded({ at: reportRel, detail: parsed.detail }))\n\t\t}',
					replacement:
						'\t\tif (parsed.kind === "malformed") {\n\t\t\treturn yield* fs\n\t\t\t\t.readFile(path.join(project.root, adminRel))\n\t\t\t\t.pipe(\n\t\t\t\t\tEffect.mapError((e) =>\n\t\t\t\t\t\tcliError(new AdminUnloaded({ at: adminRel, detail: `does not read: ${e.message}` }))\n\t\t\t\t\t)\n\t\t\t\t)\n\t\t}',
					why: "Skipping the malformed-report refusal in verifyAdminBytesAgainstBuildReport accepts admin/<root>.ts beside a malformed build.json."
				},
				{
					file: "packages/cli/src/build-report.ts",
					original:
						'\t\tif (!adminPresent) {\n\t\t\treturn yield* cliError(\n\t\t\t\tnew AdminUnloaded({ at: adminRel, detail: "does not exist; run grizzle generate" })\n\t\t\t)\n\t\t}',
					replacement: "\t\tif (false && !adminPresent) { void adminRel }",
					why: "Dropping the missing-admin check replaces the actionable does-not-exist guidance with a raw read failure."
				}
			]
		}
	)
