/**
 * Unit properties for `grizzle migrate --root <key>` flag parsing (`MigrateTarget` closed sum), usage text,
 * pre-connection unknown-root refusal (`GZ0903`, exit 2, zero TCP connection attempts), and single-root
 * pre-connection isolation (leaving unselected roots' admin modules and migrations unread and accepting any
 * valid bundle apply-order position `0 <= position < totalInstallations`).
 *
 * Oracle: the specification in `packages/cli/src/command.ts`, `packages/cli/src/installations.ts`, and
 * `packages/cli/src/apply.ts`.
 */

import { createServer, type Server } from "node:net"
import { contractId, textOf } from "@bjornpagen/grizzle-text/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Record as Rec, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { buildReportName } from "#cli/build-report.ts"
import { parseCommand, usage } from "#cli/command.ts"
import { describe } from "#cli/describe.ts"
import { loadProject } from "#cli/project.ts"
import { sha256 } from "#cli/sha256.ts"

const nfdRoot = "Ro\u006f\u0301t"

const parseCases = [
	"noRoot",
	"rootAfterLockWait",
	"rootBeforeLockWait",
	"rootInline",
	"rootWithReportAndDrainAll",
	"rootAfterDrainMulti",
	"rootBeforeDrainAndReport",
	"rootMissingValue",
	"rootInlineEmpty",
	"rootEmptyArg",
	"rootFollowedByFlag",
	"rootInlineDash",
	"rootDuplicateConflicting",
	"rootDuplicateSame",
	"rootNonNfc",
	"rootInlineNonNfc",
	"rootMissingLockWait",
	"rootExtraTrailingArg",
	"usageDocumentsRoot"
] as const

type ParseCase = (typeof parseCases)[number]

/** `parseCommand` parses `grizzle migrate --root <key>` in any position, rejects duplicate/missing/malformed `--root`, and `usage` documents it. */
export const migrateCommandParsesRootFlag = property.exhaust(
	finite<ParseCase>((source) => source.draw(element(parseCases))),
	{
		needs: {},
		situations: [...parseCases] satisfies ReadonlyArray<Reached<ParseCase>>,
		check: (_, c: Case<ParseCase>) => (item) =>
			Effect.sync(() => {
				c.note(item)
				switch (item) {
					case "noRoot":
						assert.deepEqual(parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5"]), {
							kind: "command",
							command: {
								kind: "migrate",
								config: "grizzle.config.ts",
								lockWait: { nanos: 5_000_000_000n },
								output: { kind: "default" },
								drain: { kind: "none" },
								target: { kind: "all" }
							}
						})
						return
					case "rootAfterLockWait":
						assert.deepEqual(
							parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--root", "RootB"]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 5_000_000_000n },
									output: { kind: "default" },
									drain: { kind: "none" },
									target: { kind: "root", root: "RootB" }
								}
							}
						)
						return
					case "rootBeforeLockWait":
						assert.deepEqual(
							parseCommand(["migrate", "grizzle.config.ts", "--root", "RootB", "--lock-wait", "5"]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 5_000_000_000n },
									output: { kind: "default" },
									drain: { kind: "none" },
									target: { kind: "root", root: "RootB" }
								}
							}
						)
						return
					case "rootInline":
						assert.deepEqual(
							parseCommand(["migrate", "grizzle.config.ts", "--root=RootB", "--lock-wait=7"]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 7_000_000_000n },
									output: { kind: "default" },
									drain: { kind: "none" },
									target: { kind: "root", root: "RootB" }
								}
							}
						)
						return
					case "rootWithReportAndDrainAll":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--report",
								"--root",
								"RootB",
								"--drain-all",
								"--lock-wait",
								"10"
							]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 10_000_000_000n },
									output: { kind: "report" },
									drain: { kind: "all" },
									target: { kind: "root", root: "RootB" }
								}
							}
						)
						return
					case "rootAfterDrainMulti":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--drain",
								"dep-1",
								"dep-2",
								"--root",
								"RootB",
								"--lock-wait",
								"5"
							]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 5_000_000_000n },
									output: { kind: "default" },
									drain: { kind: "named", deployments: ["dep-1", "dep-2"] },
									target: { kind: "root", root: "RootB" }
								}
							}
						)
						return
					case "rootBeforeDrainAndReport":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--lock-wait",
								"5",
								"--root",
								"RootB",
								"--drain",
								"dep-1",
								"--report"
							]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 5_000_000_000n },
									output: { kind: "report" },
									drain: { kind: "named", deployments: ["dep-1"] },
									target: { kind: "root", root: "RootB" }
								}
							}
						)
						return
					case "rootMissingValue":
						assert.deepEqual(
							parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--root"]),
							{ kind: "malformed", detail: "--root takes an installation name" }
						)
						return
					case "rootInlineEmpty":
						assert.deepEqual(
							parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--root="]),
							{ kind: "malformed", detail: "--root takes an installation name" }
						)
						return
					case "rootEmptyArg":
						assert.deepEqual(
							parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--root", ""]),
							{ kind: "malformed", detail: "--root takes an installation name" }
						)
						return
					case "rootFollowedByFlag":
						assert.deepEqual(
							parseCommand(["migrate", "grizzle.config.ts", "--root", "--lock-wait", "5"]),
							{ kind: "malformed", detail: "--root takes an installation name" }
						)
						return
					case "rootInlineDash":
						assert.deepEqual(
							parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--root=-bad"]),
							{ kind: "malformed", detail: "--root takes an installation name" }
						)
						return
					case "rootDuplicateConflicting":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--lock-wait",
								"5",
								"--root",
								"RootA",
								"--root",
								"RootB"
							]),
							{ kind: "malformed", detail: "grizzle migrate takes --root at most once" }
						)
						return
					case "rootDuplicateSame":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--lock-wait",
								"5",
								"--root",
								"RootA",
								"--root=RootA"
							]),
							{ kind: "malformed", detail: "grizzle migrate takes --root at most once" }
						)
						return
					case "rootNonNfc":
						assert.deepEqual(
							parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--root", nfdRoot]),
							{ kind: "malformed", detail: `--root ${nfdRoot}: names are NFC text` }
						)
						return
					case "rootInlineNonNfc":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--lock-wait",
								"5",
								`--root=${nfdRoot}`
							]),
							{ kind: "malformed", detail: `--root ${nfdRoot}: names are NFC text` }
						)
						return
					case "rootMissingLockWait":
						assert.deepEqual(parseCommand(["migrate", "grizzle.config.ts", "--root", "RootB"]), {
							kind: "malformed",
							detail:
								"grizzle migrate takes its configuration file and --lock-wait <seconds>, a positive whole number"
						})
						return
					case "rootExtraTrailingArg":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--lock-wait",
								"5",
								"--root=RootB",
								"stray"
							]),
							{
								kind: "malformed",
								detail: "grizzle migrate takes nothing after --lock-wait: stray"
							}
						)
						return
					case "usageDocumentsRoot":
						assert.ok(
							Str.includes(
								"  grizzle migrate <config> --lock-wait <seconds> [--root <key>] [--report] [--drain-all | --drain <deployment>...]\n"
							)(usage) && Str.includes("With --root <key>,")(usage),
							"usage documents grizzle migrate --root <key>"
						)
						return
				}
			}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/command.ts readMigrateFlags and usage for --root"
		},
		box: "all 19 valid, malformed, duplicate, non-NFC, and usage cases for grizzle migrate --root",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/command.ts",
				original: '\t\tif (arg === "--root" || Str.startsWith("--root=")(arg)) {\n',
				replacement: '\t\tif (arg === "--never-root") {\n',
				why: "Disabling --root in readMigrateFlags rejects every grizzle migrate --root invocation as malformed."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					'\t\t\tif (target.kind === "root") {\n\t\t\t\treturn malformed("grizzle migrate takes --root at most once")\n\t\t\t}',
				replacement: "",
				why: "Removing the duplicate --root guard silently overwrites an earlier --root flag."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					'\t\t\tif (value === undefined || value === "" || Str.startsWith("-")(value)) {\n\t\t\t\treturn malformed("--root takes an installation name")\n\t\t\t}',
				replacement:
					'\t\t\tif (value === undefined) {\n\t\t\t\treturn malformed("--root takes an installation name")\n\t\t\t}',
				why: "Omitting empty and flag-like value guards admits --root= or --root --lock-wait as an installation name."
			}
		]
	}
)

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

const sha256Hex = (text: string): string => sha256(new TextEncoder().encode(text)).toHex()
const memberDigest = Str.repeat(64)("a")
const formatDigest = Str.repeat(64)("b")
const engineDigest = Str.repeat(64)("e")
const bundleDigestZero = Str.repeat(64)("0")

const adminModuleText = (root: string, position: number): string => {
	const stmt = { name: "s", text: "SELECT 1", advice: "", params: [], columns: [] }
	const util = { utility: "SELECT 1" }
	const internals = `__grizzle__${root}`
	const q = `"${internals}"`
	const statements = Rec.fromEntries(Arr.map(adminHistoryKeys, (k) => [k, stmt] as const))
	return `export const admin = ${JSON.stringify({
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
				formatDigest,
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

const schemaSource = (root: string): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4 }, (i) => [i.id])
export const ${root} = g.schema("${root}", [Item], [])
export const reader = g.principal("reader", ${root}, [], [], [], [], [], [], [], [])
export const app = g.loginRole("app", ${root}, [reader], 4, 10_000)
`

const configSource = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["roota.schema.ts", "rootb.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const preconnectCases = [
	"unknown-root-refused-zero-connections",
	"root-b-ignores-missing-root-a-and-connects-at-position-1",
	"root-b-still-verifies-root-b-admin-zero-connections",
	"root-b-refuses-out-of-range-position-zero-connections",
	"no-root-refuses-missing-root-a-zero-connections"
] as const

type PreconnectCase = (typeof preconnectCases)[number]

/**
 * `grizzle migrate --root <key>` refuses unknown roots (`GZ0903`, exit 2) and verifies ONLY the chosen root's admin
 * module, committed folders, and bundle apply-order position bounds before connecting to PostgreSQL.
 */
export const migrateRootPreConnectionValidationAndIsolation = property.exhaust(
	finite<PreconnectCase>((source) => source.draw(element(preconnectCases))),
	{
		needs: { checkout: Checkout.dir },
		situations: [...preconnectCases] satisfies ReadonlyArray<Reached<PreconnectCase>>,
		check:
			({ checkout }, c: Case<PreconnectCase>) =>
			(mode) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(mode)
						const checkoutRoot = yield* checkout
						const fs = yield* FileSystem.FileSystem
						const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
						const top = yield* fs.makeTempDirectoryScoped({
							prefix: `grizzle-migroot-${mode}-`
						})
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${top}/node_modules`)
						const dir = `${top}/app`
						yield* fs.makeDirectory(`${dir}/admin`, { recursive: true })
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configSource)
						yield* fs.writeFileString(`${dir}/roota.schema.ts`, schemaSource("RootA"))
						yield* fs.writeFileString(`${dir}/rootb.schema.ts`, schemaSource("RootB"))

						const baseProject = yield* loadProject(`${dir}/grizzle.config.ts`)
						const described = yield* describe(baseProject, ["roota.schema.ts", "rootb.schema.ts"])
						const descB =
							Arr.findFirst(described, (d) => d.input.description.root === "RootB").pipe((o) =>
								o._tag === "Some" ? o.value.input.description : undefined
							) ?? assert.fail("expected RootB description")

						const contractB = contractId([
							{ login: "l__RootB__app", member: Uint8Array.fromHex(memberDigest) }
						])
						yield* fs.makeDirectory(`${dir}/migrations/RootB/1_init`, { recursive: true })
						yield* fs.writeFileString(`${dir}/migrations/RootB/1_init/0001.sql`, "SELECT 1;\n")
						yield* fs.writeFileString(
							`${dir}/migrations/RootB/1_init/snapshot.json`,
							textOf({
								accepted: [
									{
										id: contractB,
										members: [{ login: "l__RootB__app", member: memberDigest }]
									}
								],
								adviceMode: "off",
								description: descB,
								format: "grizzle.snapshot",
								generation: { contract: contractB, ordinal: 0 },
								objects: [
									{
										deps: [],
										drop: 'DROP TABLE "__grizzle__RootB".installation',
										key: { class: "typeRel", parts: ["__grizzle__RootB", "installation"] },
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
													type: '"__grizzle__RootB".installation_lifecycle'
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
								root: "RootB",
								version: 5,
								window: { kind: "alone", why: "same" }
							})
						)

						const posB = mode === "root-b-refuses-out-of-range-position-zero-connections" ? 2 : 1
						const adminExpectedB = adminModuleText("RootB", posB)
						const reportContentB = `${textOf({
							admin: sha256Hex(adminExpectedB),
							bundle: bundleDigestZero,
							clients: [],
							documents: [],
							engine: engineDigest,
							format: "grizzle.build",
							modules: [],
							publications: { kind: "none" },
							root: "RootB",
							version: 1
						})}\n`
						yield* fs.makeDirectory(`${dir}/reports/RootB`, { recursive: true })
						yield* fs.writeFileString(`${dir}/reports/RootB/${buildReportName}`, reportContentB)
						yield* fs.writeFileString(
							`${dir}/admin/RootB.ts`,
							mode === "root-b-still-verifies-root-b-admin-zero-connections"
								? `${adminExpectedB}// tampered\n`
								: adminExpectedB
						)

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

						const argv: ReadonlyArray<string> = (() => {
							switch (mode) {
								case "unknown-root-refused-zero-connections":
									return [
										"migrate",
										"grizzle.config.ts",
										"--lock-wait",
										"2",
										"--root",
										"NoSuchRoot"
									]
								case "no-root-refuses-missing-root-a-zero-connections":
									return ["migrate", "grizzle.config.ts", "--lock-wait", "2"]
								case "root-b-ignores-missing-root-a-and-connects-at-position-1":
								case "root-b-still-verifies-root-b-admin-zero-connections":
								case "root-b-refuses-out-of-range-position-zero-connections":
									return ["migrate", "grizzle.config.ts", "--root", "RootB", "--lock-wait", "2"]
							}
						})()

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

						switch (mode) {
							case "unknown-root-refused-zero-connections":
								assert.equal(
									connectionAttempts,
									0,
									`zero DB connections on unknown root: ${combined}`
								)
								assert.equal(status, 2, `unknown --root must exit 2: ${combined}`)
								assert.ok(
									Str.includes(
										'grizzle GZ0903 --root NoSuchRoot: "NoSuchRoot" is no installation of this project'
									)(combined),
									combined
								)
								return
							case "root-b-ignores-missing-root-a-and-connects-at-position-1":
								assert.equal(
									status,
									70,
									`--root RootB at bundle position 1 must pass pre-connection checks and reach DB listener: ${combined}`
								)
								assert.ok(Str.includes("GZ0922")(combined), combined)
								assert.ok(
									connectionAttempts >= 1,
									`expected >=1 DB connection attempt for valid --root RootB, got ${String(connectionAttempts)}`
								)
								return
							case "root-b-still-verifies-root-b-admin-zero-connections":
								assert.equal(
									connectionAttempts,
									0,
									`zero DB connections on tampered RootB admin: ${combined}`
								)
								assert.equal(status, 1, `tampered RootB admin must exit 1: ${combined}`)
								assert.ok(
									Str.includes(
										"admin/RootB.ts GZ0915 admin module differs from what grizzle generate wrote"
									)(combined),
									combined
								)
								return
							case "root-b-refuses-out-of-range-position-zero-connections":
								assert.equal(
									connectionAttempts,
									0,
									`zero DB connections on out-of-range position: ${combined}`
								)
								assert.equal(status, 1, `out-of-range position must exit 1: ${combined}`)
								assert.ok(Str.includes("admin/RootB.ts GZ0917")(combined), combined)
								return
							case "no-root-refuses-missing-root-a-zero-connections":
								assert.equal(
									connectionAttempts,
									0,
									`zero DB connections when RootA missing: ${combined}`
								)
								assert.equal(status, 1, `missing RootA without --root must exit 1: ${combined}`)
								assert.ok(
									Str.includes(`reports/RootA/${buildReportName} GZ0915`)(combined),
									combined
								)
								return
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/installations.ts migrateInstallationsOf and packages/cli/src/apply.ts orderApplyTargets"
		},
		box: "real TCP listener proving unknown-root GZ0903 refusal, RootA isolation when --root RootB is chosen, position=1 acceptance, out-of-range position GZ0917 refusal, and unchanged all-roots behavior (5 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\tif (target.kind === "root") {\n\t\t\tfor (const l of placed) {\n\t\t\t\tif (l.admin.position < 0 || l.admin.position >= totalInstallations) {',
				replacement:
					'\t\tif (false && target.kind === "root") {\n\t\t\tfor (const l of placed) {\n\t\t\t\tif (l.admin.position < 0 || l.admin.position >= totalInstallations) {',
				why: "Treating --root as a full-bundle contiguous 0..n-1 check rejects a reader root at bundle position 1 with GZ0917."
			},
			{
				file: "packages/cli/src/installations.ts",
				original:
					"\t\t\t\t\t\t\tonSome: (d): Effect.Effect<NonEmpty<Described>, CliError> => Effect.succeed([d])",
				replacement:
					"\t\t\t\t\t\t\tonSome: (): Effect.Effect<NonEmpty<Described>, CliError> => Effect.succeed(described)",
				why: "Returning every installation when target.root matches still loads unselected roots instead of isolating to target.root."
			},
			{
				file: "packages/cli/src/installations.ts",
				original:
					"\t\t\t\t\t\t\tonNone: () =>\n\t\t\t\t\t\t\t\tcliError(\n\t\t\t\t\t\t\t\t\tnew ArgumentsMalformed({\n\t\t\t\t\t\t\t\t\t\tdetail: `--root ${target.root}: ${jsonString(target.root)} is no installation of this project`\n\t\t\t\t\t\t\t\t\t})\n\t\t\t\t\t\t\t\t),",
				replacement:
					"\t\t\t\t\t\t\tonNone: (): Effect.Effect<NonEmpty<Described>, CliError> => Effect.succeed(described),",
				why: "Falling back to all installations when target.root matches nothing skips the GZ0903 unknown-root refusal."
			}
		]
	}
)
