/**
 * `grizzle ready <config>`'s command parsing, usage text, diagnostic lines (`GZ0938` `NotReady`, `GZ0939`
 * `BindingUnloaded`), and pure readiness verdict (`evaluateReady` in `packages/cli/src/ready.ts`).
 *
 * Oracle: `Migrate.AdminFunctions.acceptedWhileReady`, `packages/cli/src/command.ts`, `packages/cli/src/errors.ts`,
 * and `packages/cli/src/ready.ts`.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { parseCommand, usage } from "#cli/command.ts"
import {
	BindingUnloaded,
	diagnosticOf,
	NotReady,
	type ReadyShortfall,
	Undrafted
} from "#cli/errors.ts"
import { type BuildLoginMember, evaluateReady, type LiveContractMember } from "#cli/ready.ts"

const contractA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const contractB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const memberA1 = "1111111111111111111111111111111111111111111111111111111111111111"
const memberA2 = "2222222222222222222222222222222222222222222222222222222222222222"
const memberWrong = "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"

const cliCases = [
	"parses ready with config",
	"rejects ready without config",
	"rejects ready with extra argument",
	"usage documents ready and check undrafted",
	"GZ0938 notInstalled with pending folders",
	"GZ0938 notInstalled with no folders",
	"GZ0938 notReadyState",
	"GZ0938 contractNotAccepted with pending folders",
	"GZ0938 contractNotAccepted with no pending folders",
	"GZ0938 memberMissing",
	"GZ0938 memberMismatch",
	"GZ0939 bindingUnloaded",
	"GZ0937 contractChanged"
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
									state: "migrating"
								}
							}
						]
					})
				),
				{
					lines: [
						`Shop GZ0938 database is not ready for contract ${contractA}: installation state is migrating, not ready (a migration is in progress or fenced)`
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
		box: "ready argument parsing, usage documentation, and every GZ0937/GZ0938/GZ0939 diagnostic variant (13 cases)",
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
							evaluateReady(contractA, buildMembers, "ready", [contractA], fullMembers, []),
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
								[]
							),
							{ kind: "ready" }
						)
						return
					case "unready-migrating-state":
						assert.deepEqual(
							evaluateReady(contractA, buildMembers, "migrating", [contractA], fullMembers, []),
							{
								kind: "unready",
								shortfall: {
									kind: "notReadyState",
									buildContract: contractA,
									state: "migrating"
								} satisfies ReadyShortfall
							}
						)
						return
					case "unready-contract-absent":
						assert.deepEqual(
							evaluateReady(contractA, buildMembers, "ready", [contractB], fullMembers, ["2_v2"]),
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
								[]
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
								[]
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
			name: "packages/cli/src/ready.ts evaluateReady and Migrate.AdminFunctions.acceptedWhileReady"
		},
		box: "single accepted contract, open-window multi-login accepted, migrating state, absent contract, missing member, and mismatched member (6 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\tif (state !== "ready") {\n\t\treturn { kind: "unready", shortfall: { kind: "notReadyState", buildContract, state } }\n\t}',
				replacement:
					'\tif (false) {\n\t\treturn { kind: "unready", shortfall: { kind: "notReadyState", buildContract, state } }\n\t}',
				why: "Ignoring installation.state reports ready even while the installation is fenced in migrating state."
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
				why: "Skipping the contract_member digest equality check accepts corrupted login members."
			}
		]
	}
)
