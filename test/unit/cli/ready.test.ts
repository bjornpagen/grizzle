/**
 * `grizzle ready <config>`'s command parsing, usage text, diagnostic lines (`GZ0938` `NotReady`, `GZ0939`
 * `BindingUnloaded`), pure readiness verdict (`evaluateReady`), and build-artifact cross-checking (`loadReadyBuild`
 * in `packages/cli/src/ready.ts`).
 *
 * Oracle: `Migrate.AdminFunctions.acceptedWhileReady`, `packages/cli/src/command.ts`, `packages/cli/src/errors.ts`,
 * and `packages/cli/src/ready.ts`.
 */

import { contractId, jsonString, textOf } from "@bjornpagen/grizzle-text/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Record as Rec, String as Str } from "effect"
import { parseCommand, usage } from "#cli/command.ts"
import { describe } from "#cli/describe.ts"
import {
	BindingUnloaded,
	diagnosticOf,
	NotReady,
	type ReadyShortfall,
	Undrafted
} from "#cli/errors.ts"
import { textOrder } from "#cli/installations.ts"
import { loadProject } from "#cli/project.ts"
import {
	type BuildLoginMember,
	evaluateReady,
	type LiveContractMember,
	loadReadyBuild
} from "#cli/ready.ts"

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
	"GZ0938 contractNotAccepted with empty acceptedContracts",
	"GZ0938 multi-installation NotReady formats all unready roots",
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
					case "unready-failed-state":
						assert.deepEqual(
							evaluateReady(contractA, buildMembers, "failed", [contractA], fullMembers, []),
							{
								kind: "unready",
								shortfall: {
									kind: "notReadyState",
									buildContract: contractA,
									state: "failed"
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
		box: "single accepted contract, open-window multi-login role accepted, migrating state, failed state, absent contract, missing member, and mismatched member (7 cases)",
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
				why: "Skipping the contract_member digest equality check accepts corrupted login role members."
			}
		]
	}
)

const buildAuditCases = [
	"valid-multi-module-build",
	"missing-manifest",
	"malformed-manifest",
	"stale-extra-login-in-same-module",
	"stale-extra-login-in-query-only-module",
	"stale-extra-js-module-in-manifest",
	"stale-extra-js-module-of-another-name-in-manifest",
	"stale-extra-admin-in-manifest",
	"missing-js-module-in-manifest",
	"missing-admin-in-manifest",
	"missing-login-export-in-generated-js",
	"wrong-login-role-name",
	"wrong-internals-call-gate",
	"stale-js-disagrees-with-head-snapshot",
	"unrecorded-file-beside-non-emitting-local-module",
	"generated-js-beside-non-emitting-package-module",
	"non-emitting-package-module-without-generated-js",
	"unrecorded-file-beside-non-emitting-package-module-inside-project",
	"missing-committed-snapshot",
	"malformed-head-snapshot",
	"head-snapshot-without-contract"
] as const

type BuildAuditCase = (typeof buildAuditCases)[number]

/** Where each stale or partial build is refused and the words of its cause, so no case passes on another's refusal. */
const refusalOf: Readonly<
	Record<
		Exclude<
			BuildAuditCase,
			| "valid-multi-module-build"
			| "unrecorded-file-beside-non-emitting-local-module"
			| "non-emitting-package-module-without-generated-js"
			| "unrecorded-file-beside-non-emitting-package-module-inside-project"
			| "missing-committed-snapshot"
			| "malformed-head-snapshot"
			| "head-snapshot-without-contract"
		>,
		readonly [at: string, cause: string]
	>
> = {
	"missing-manifest": ["grizzle.generated.json", "does not exist"],
	"malformed-manifest": ["grizzle.generated.json", "GZ0908"],
	"stale-extra-login-in-same-module": ["app.schema.g.js", "exports stale login role staleLegacy"],
	"stale-extra-login-in-query-only-module": [
		"worker.schema.g.js",
		"exports stale login role worker"
	],
	"stale-extra-js-module-in-manifest": [
		"removed.schema.g.js",
		"for no schema module declared by the configuration"
	],
	"stale-extra-js-module-of-another-name-in-manifest": [
		"old.g.js",
		"for no schema module declared by the configuration"
	],
	"stale-extra-admin-in-manifest": [
		"admin/OldRoot.ts",
		"for no installation declared by the configuration"
	],
	"missing-js-module-in-manifest": ["app.schema.g.js", "is not recorded in"],
	"missing-admin-in-manifest": ["admin/Shop.ts", "is not recorded in"],
	"missing-login-export-in-generated-js": [
		"worker.schema.g.js",
		"its export worker is no generated login role binding"
	],
	"wrong-login-role-name": [
		"app.schema.g.js",
		"binds login role l__Shop__old_app, expected l__Shop__app"
	],
	"wrong-internals-call-gate": ["app.schema.g.js", "targets another installation's internals"],
	"stale-js-disagrees-with-head-snapshot": [
		"migrations/Shop/1_init/snapshot.json",
		"differs from committed snapshot contract"
	],
	"generated-js-beside-non-emitting-package-module": [
		"../lib/idle.schema.g.js",
		"is generated output of a listed package module that emits nothing"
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

const adminModuleText = (root: string): string => {
	const stmt = { name: "s", text: "SELECT 1", advice: "", params: [], columns: [] }
	const util = { utility: "LOCK TABLE x" }
	const statements = Rec.fromEntries(Arr.map(adminHistoryKeys, (k) => [k, stmt] as const))
	return `export const admin = ${JSON.stringify({
		format: "grizzle.admin",
		version: 3,
		root,
		internals: `__grizzle__${root}`,
		position: 0,
		history: { migrationLocks: 0, lock: util, retirement: { lock: util }, ...statements }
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

/**
 * `loadReadyBuild` cross-checks `grizzle.generated.json`, `admin/<root>.ts`, every emitted `<m>.schema.g.js` export,
 * and the committed head snapshot contract so stale or partial builds can never falsely
 * pass `grizzle ready`.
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

						const hasOrphan = mode === "unrecorded-file-beside-non-emitting-local-module"
						const hasPackage =
							mode === "generated-js-beside-non-emitting-package-module" ||
							mode === "non-emitting-package-module-without-generated-js"
						const hasInsidePackage =
							mode === "unrecorded-file-beside-non-emitting-package-module-inside-project"
						const queryOnlyWorker = mode === "stale-extra-login-in-query-only-module"
						const modules = hasOrphan
							? ["app.schema.ts", "worker.schema.ts", "orphan.schema.ts"]
							: hasPackage
								? ["app.schema.ts", "worker.schema.ts", "@t/lib/idle"]
								: hasInsidePackage
									? ["app.schema.ts", "worker.schema.ts", "@t/app/idle"]
									: ["app.schema.ts", "worker.schema.ts"]

						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configSource(modules))
						yield* fs.writeFileString(`${dir}/app.schema.ts`, appSchemaSource)
						yield* fs.writeFileString(
							`${dir}/worker.schema.ts`,
							queryOnlyWorker ? workerSchemaQueryOnly : workerSchemaWithLogin
						)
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
						yield* fs.writeFileString(`${dir}/admin/Shop.ts`, adminModuleText("Shop"))

						const baseManifest = ["admin/Shop.ts", "app.schema.g.js", "worker.schema.g.js"]
						switch (mode) {
							case "missing-manifest":
								break
							case "malformed-manifest":
								yield* fs.writeFileString(`${dir}/grizzle.generated.json`, "{bad json")
								break
							case "stale-extra-js-module-in-manifest":
								yield* fs.writeFileString(
									`${dir}/grizzle.generated.json`,
									manifestJson([...baseManifest, "removed.schema.g.js"])
								)
								break
							case "stale-extra-js-module-of-another-name-in-manifest":
								yield* fs.writeFileString(
									`${dir}/grizzle.generated.json`,
									manifestJson([...baseManifest, "old.g.js"])
								)
								break
							case "stale-extra-admin-in-manifest":
								yield* fs.writeFileString(
									`${dir}/grizzle.generated.json`,
									manifestJson([...baseManifest, "admin/OldRoot.ts"])
								)
								break
							case "missing-js-module-in-manifest":
								yield* fs.writeFileString(
									`${dir}/grizzle.generated.json`,
									manifestJson(["admin/Shop.ts", "worker.schema.g.js"])
								)
								break
							case "missing-admin-in-manifest":
								yield* fs.writeFileString(
									`${dir}/grizzle.generated.json`,
									manifestJson(["app.schema.g.js", "worker.schema.g.js"])
								)
								break
							case "valid-multi-module-build":
							case "stale-extra-login-in-same-module":
							case "stale-extra-login-in-query-only-module":
							case "missing-login-export-in-generated-js":
							case "wrong-login-role-name":
							case "wrong-internals-call-gate":
							case "stale-js-disagrees-with-head-snapshot":
							case "unrecorded-file-beside-non-emitting-local-module":
							case "generated-js-beside-non-emitting-package-module":
							case "non-emitting-package-module-without-generated-js":
							case "unrecorded-file-beside-non-emitting-package-module-inside-project":
							case "missing-committed-snapshot":
							case "malformed-head-snapshot":
							case "head-snapshot-without-contract":
								yield* fs.writeFileString(
									`${dir}/grizzle.generated.json`,
									manifestJson(baseManifest)
								)
								break
						}

						const appRoleName =
							mode === "wrong-login-role-name" ? "l__Shop__old_app" : "l__Shop__app"
						const appInternals =
							mode === "wrong-internals-call-gate" ? "__grizzle__Other" : "__grizzle__Shop"
						const extraLogin =
							mode === "stale-extra-login-in-same-module"
								? loginBindingJs(
										"staleLegacy",
										"l__Shop__staleLegacy",
										memberWrong,
										"__grizzle__Shop"
									)
								: ""
						yield* fs.writeFileString(
							`${dir}/app.schema.g.js`,
							`${loginBindingJs("app", appRoleName, memberA1, appInternals)}${extraLogin}`
						)
						yield* fs.writeFileString(
							`${dir}/worker.schema.g.js`,
							mode === "missing-login-export-in-generated-js"
								? "export const items = Object.freeze({ tag: 'Read' })\n"
								: loginBindingJs("worker", "l__Shop__worker", memberA2, "__grizzle__Shop")
						)

						const project = yield* loadProject(`${dir}/grizzle.config.ts`)
						if (
							mode === "valid-multi-module-build" ||
							mode === "stale-js-disagrees-with-head-snapshot" ||
							mode === "missing-committed-snapshot" ||
							mode === "malformed-head-snapshot" ||
							mode === "head-snapshot-without-contract"
						) {
							const described = yield* describe(
								project,
								project.inputs.kind === "modules" ? project.inputs.modules : assert.fail("modules")
							)
							const desc = described[0]?.input.description ?? assert.fail("Shop description")
							const makeSnap = (ordinal: number, contract: string): string =>
								textOf({
									adviceMode: "off",
									description: desc,
									format: "grizzle.snapshot",
									generation: { contract, ordinal },
									root: "Shop",
									version: 5
								})
							yield* fs.makeDirectory(`${dir}/migrations/Shop/1_init`, { recursive: true })
							if (mode === "missing-committed-snapshot") {
								const err = yield* Effect.flip(loadReadyBuild(project))
								assert.equal(
									err.reason._tag,
									"SnapshotMissing",
									"missing snapshot.json fails GZ0906"
								)
								return
							}
							if (mode === "malformed-head-snapshot") {
								yield* fs.writeFileString(
									`${dir}/migrations/Shop/1_init/snapshot.json`,
									"{not canonical"
								)
								const err = yield* Effect.flip(loadReadyBuild(project))
								assert.equal(
									err.reason._tag,
									"SnapshotMalformed",
									"corrupt head snapshot fails GZ0906"
								)
								return
							}
							if (mode === "head-snapshot-without-contract") {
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
								const err = yield* Effect.flip(loadReadyBuild(project))
								assert.equal(
									err.reason._tag,
									"SnapshotMalformed",
									`a head snapshot stating no contract fails GZ0906, got ${err.reason._tag}: ${err.message}`
								)
								return
							}
							yield* fs.writeFileString(
								`${dir}/migrations/Shop/1_init/snapshot.json`,
								mode === "valid-multi-module-build"
									? "{earlier generation snapshot is never reparsed by ready"
									: makeSnap(0, contractB)
							)
							if (mode === "valid-multi-module-build") {
								yield* fs.makeDirectory(`${dir}/migrations/Shop/2_v2`, { recursive: true })
								yield* fs.writeFileString(
									`${dir}/migrations/Shop/2_v2/snapshot.json`,
									makeSnap(1, expectedTwoLoginContract)
								)
							}
						}

						if (
							mode === "unrecorded-file-beside-non-emitting-local-module" ||
							mode === "non-emitting-package-module-without-generated-js" ||
							mode === "unrecorded-file-beside-non-emitting-package-module-inside-project"
						) {
							const loaded = yield* loadReadyBuild(project)
							assert.equal(loaded.length, 1, "a file generate never wrote refuses no build")
							assert.equal(loaded[0].buildContract, expectedTwoLoginContract)
							return
						}
						if (mode === "valid-multi-module-build") {
							const loaded = yield* loadReadyBuild(project)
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

						const err = yield* Effect.flip(loadReadyBuild(project))
						const expectedTag =
							mode === "malformed-manifest"
								? "ManifestMalformed"
								: mode === "missing-admin-in-manifest"
									? "AdminUnloaded"
									: "BindingUnloaded"
						assert.equal(
							err.reason._tag,
							expectedTag,
							`${mode} must fail ${expectedTag}, got ${err.reason._tag}: ${err.message}`
						)
						const diagnostic = diagnosticOf(err.reason)
						assert.equal(diagnostic.status, 1)
						const [at, cause] = refusalOf[mode]
						const line = Arr.join(diagnostic.lines, "\n")
						assert.equal(
							Str.startsWith(`${at} `)(line) && Str.includes(cause)(line),
							true,
							`${mode} must be refused at ${at} for "${cause}", got: ${line}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/ready.ts loadReadyBuild manifest, module export, role identity, and head snapshot cross-checks"
		},
		box: "valid multi-module build and every stale/partial build mismatch across manifest, generated exports, role identity, files generate never wrote, a listed package module's unanswered pair outside the project and unrecorded file inside it, and head snapshots (21 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\t\t\tif (isLoginBindingExport(val) && !expectedInModule.has(exportKey)) {",
				replacement: "\t\t\t\t\tif (false) {",
				why: "Skipping the extra-export scan lets stale login role bindings in generated modules slip past grizzle ready."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: '\t\t\tif (Str.endsWith(".g.js")(p) && !expectedLocalJs.has(p)) {',
				replacement: "\t\t\tif (false) {",
				why: "Skipping manifest .g.js coverage lets stale generated module files from removed schema modules slip past grizzle ready."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: '\t\t\tif (Str.endsWith(".g.js")(p) && !expectedLocalJs.has(p)) {',
				replacement: '\t\t\tif (Str.endsWith(".schema.g.js")(p) && !expectedLocalJs.has(p)) {',
				why: "Judging only *.schema.g.js entries lets a stale generated file of a module of another name slip past grizzle ready."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\t\tif (Str.startsWith("admin/")(p) && Str.endsWith(".ts")(p) && !expectedAdmins.has(p)) {',
				replacement: "\t\t\tif (false) {",
				why: "Skipping manifest admin/*.ts coverage lets stale admin modules from removed installations slip past grizzle ready."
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
				original: "\t\t\t\tif (roleName !== wantRole) {",
				replacement: "\t\t\t\tif (false) {",
				why: "Skipping expected PostgreSQL login role name matching accepts a stale binding pointing to a renamed role."
			},
			{
				file: "packages/cli/src/ready.ts",
				original: "\t\t\t\tif (callGateUtility !== expectedGate) {",
				replacement: "\t\t\t\tif (false) {",
				why: "Skipping internals callGate validation accepts a generated login role binding targeting another installation."
			},
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\tif (installation.head.kind === "head" && installation.head.contract !== buildContract) {',
				replacement:
					'\t\tif (installation.head.kind === "head" && installation.head.contract !== installation.head.contract) {',
				why: "Skipping head snapshot contract comparison lets stale generated bindings pass grizzle ready against an older database."
			}
		]
	}
)
