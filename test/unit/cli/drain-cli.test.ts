/**
 * Unit properties for `grizzle drain` (`--all | <deployment>...`), `grizzle migrate` (`--drain-all | --drain <deployment>...`),
 * usage documentation, and pure lease-drain planning (`packages/cli/src/command.ts` and `packages/cli/src/lease-drain.ts`).
 *
 * Oracle: the specification in `packages/cli/src/command.ts` and `packages/cli/src/lease-drain.ts`.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { type MigrateDrain, parseCommand, usage } from "#cli/command.ts"
import { type AcceptedContractMembers, planLeaseDrain } from "#cli/lease-drain.ts"

const drainArgShapes = [
	"all",
	"single",
	"multi-dedup",
	"empty",
	"blank-entry",
	"all-with-value",
	"all-duplicate",
	"all-then-named",
	"named-then-all",
	"unknown-flag",
	"non-nfc"
] as const

type DrainArgShape = (typeof drainArgShapes)[number]

const nfdName = "depl\u006f\u0301y"

/** `parseCommand` for `grizzle drain` accepts `--all` or one or more NFC deployment names and refuses malformed combinations. */
export const drainCommandParsesAllAndNamedTargets = property.exhaust(
	finite<DrainArgShape>((source) => source.draw(element(drainArgShapes))),
	{
		needs: {},
		situations: [...drainArgShapes] satisfies ReadonlyArray<Reached<DrainArgShape>>,
		check: (_, c: Case<DrainArgShape>) => (shape) =>
			Effect.sync(() => {
				c.note(shape)
				assert.ok(
					Str.includes("  grizzle drain <config> (--all | <deployment>...)\n")(usage) &&
						Str.includes("with --all every standing deployment")(usage),
					"usage documents grizzle drain --all"
				)
				switch (shape) {
					case "all":
						assert.deepEqual(parseCommand(["drain", "grizzle.config.ts", "--all"]), {
							kind: "command",
							command: { kind: "drain", config: "grizzle.config.ts", target: { kind: "all" } }
						})
						return
					case "single":
						assert.deepEqual(parseCommand(["drain", "grizzle.config.ts", "dep-1"]), {
							kind: "command",
							command: {
								kind: "drain",
								config: "grizzle.config.ts",
								target: { kind: "named", deployments: ["dep-1"] }
							}
						})
						return
					case "multi-dedup":
						assert.deepEqual(
							parseCommand(["drain", "grizzle.config.ts", "dep-b", "dep-a", "dep-b", "dep-c"]),
							{
								kind: "command",
								command: {
									kind: "drain",
									config: "grizzle.config.ts",
									target: { kind: "named", deployments: ["dep-b", "dep-a", "dep-c"] }
								}
							}
						)
						return
					case "empty":
						assert.equal(parseCommand(["drain", "grizzle.config.ts"]).kind, "malformed")
						return
					case "blank-entry":
						assert.equal(
							parseCommand(["drain", "grizzle.config.ts", "dep-1", ""]).kind,
							"malformed"
						)
						return
					case "all-with-value":
						assert.deepEqual(parseCommand(["drain", "grizzle.config.ts", "--all=true"]), {
							kind: "malformed",
							detail: "--all takes no value"
						})
						return
					case "all-duplicate":
						assert.deepEqual(parseCommand(["drain", "grizzle.config.ts", "--all", "--all"]), {
							kind: "malformed",
							detail: "grizzle drain takes --all at most once"
						})
						return
					case "all-then-named":
						assert.deepEqual(parseCommand(["drain", "grizzle.config.ts", "--all", "dep-1"]), {
							kind: "malformed",
							detail: "grizzle drain takes either --all alone or named deployments, not both"
						})
						return
					case "named-then-all":
						assert.deepEqual(parseCommand(["drain", "grizzle.config.ts", "dep-1", "--all"]), {
							kind: "malformed",
							detail: "grizzle drain takes either --all alone or named deployments, not both"
						})
						return
					case "unknown-flag":
						assert.equal(parseCommand(["drain", "grizzle.config.ts", "--bogus"]).kind, "malformed")
						return
					case "non-nfc":
						assert.equal(parseCommand(["drain", "grizzle.config.ts", nfdName]).kind, "malformed")
						return
				}
			}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/command.ts readDrainTarget and usage"
		},
		box: "all valid and malformed grizzle drain target combinations (11 shapes)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/command.ts",
				original: '\t\tif (arg === "--all") {\n\t\t\tif (sawAll) {',
				replacement: '\t\tif (arg === "--never-all") {\n\t\t\tif (sawAll) {',
				why: "Disabling --all in readDrainTarget rejects grizzle drain --all as malformed."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					'\t\tif (Str.startsWith("--all=")(arg)) {\n\t\t\treturn malformed("--all takes no value")\n\t\t}',
				replacement: "",
				why: "Omitting the --all= guard loses the explicit '--all takes no value' refusal."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					'\t\t\tif (names.length > 0) {\n\t\t\t\treturn malformed("grizzle drain takes either --all alone or named deployments, not both")\n\t\t\t}',
				replacement: "",
				why: "Omitting the named-then-all guard silently admits mixing named deployments with --all."
			}
		]
	}
)

const migrateDrainValidForms = [
	"none",
	"drain-all-after",
	"drain-all-before",
	"drain-single",
	"drain-multi-args",
	"drain-repeated",
	"drain-inline",
	"drain-before-lockwait-with-report"
] as const

type MigrateDrainValidForm = (typeof migrateDrainValidForms)[number]

const migrateDrainBadForms = [
	"drain-all-value",
	"drain-all-duplicate",
	"drain-all-then-drain",
	"drain-then-drain-all",
	"drain-missing-value",
	"drain-followed-by-flag",
	"drain-inline-empty",
	"drain-blank-value",
	"drain-non-nfc",
	"drain-inline-non-nfc",
	"drain-all-missing-lockwait",
	"drain-inline-extra-arg"
] as const

type MigrateDrainBadForm = (typeof migrateDrainBadForms)[number]

interface MigrateParseDraw {
	readonly group: "valid" | "bad"
	readonly validForm: MigrateDrainValidForm
	readonly badForm: MigrateDrainBadForm
}

const migrateParseGen: Gen<MigrateParseDraw> = (source) => {
	const isValid = source.draw(boolean)
	return isValid
		? {
				group: "valid",
				validForm: source.draw(element(migrateDrainValidForms)),
				badForm: "drain-all-value"
			}
		: {
				group: "bad",
				validForm: "none",
				badForm: source.draw(element(migrateDrainBadForms))
			}
}

/** `parseCommand` parses `grizzle migrate` `--drain-all` and `--drain <dep>...` forms and rejects invalid combinations. */
export const migrateCommandParsesIntegratedDrainFlags = property.exhaust(finite(migrateParseGen), {
	needs: {},
	situations: [],
	check: () => (d) =>
		Effect.sync(() => {
			assert.ok(
				Str.includes("--drain-all")(usage) && Str.includes("--drain <deployment>...")(usage),
				"usage documents integrated migrate --drain-all and --drain"
			)
			if (d.group === "valid") {
				switch (d.validForm) {
					case "none":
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
					case "drain-all-after":
						assert.deepEqual(
							parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--drain-all"]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 5_000_000_000n },
									output: { kind: "default" },
									drain: { kind: "all" },
									target: { kind: "all" }
								}
							}
						)
						return
					case "drain-all-before":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--drain-all",
								"--report",
								"--lock-wait=15"
							]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 15_000_000_000n },
									output: { kind: "report" },
									drain: { kind: "all" },
									target: { kind: "all" }
								}
							}
						)
						return
					case "drain-single":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--lock-wait",
								"5",
								"--drain",
								"dep-1"
							]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 5_000_000_000n },
									output: { kind: "default" },
									drain: { kind: "named", deployments: ["dep-1"] },
									target: { kind: "all" }
								}
							}
						)
						return
					case "drain-multi-args":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--lock-wait",
								"5",
								"--drain",
								"dep-2",
								"dep-1",
								"dep-2"
							]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 5_000_000_000n },
									output: { kind: "default" },
									drain: { kind: "named", deployments: ["dep-2", "dep-1"] },
									target: { kind: "all" }
								}
							}
						)
						return
					case "drain-repeated":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--lock-wait",
								"5",
								"--drain",
								"dep-1",
								"--drain",
								"dep-2"
							]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 5_000_000_000n },
									output: { kind: "default" },
									drain: { kind: "named", deployments: ["dep-1", "dep-2"] },
									target: { kind: "all" }
								}
							}
						)
						return
					case "drain-inline":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--lock-wait",
								"5",
								"--drain=dep-1",
								"--drain=dep-2"
							]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 5_000_000_000n },
									output: { kind: "default" },
									drain: { kind: "named", deployments: ["dep-1", "dep-2"] },
									target: { kind: "all" }
								}
							}
						)
						return
					case "drain-before-lockwait-with-report":
						assert.deepEqual(
							parseCommand([
								"migrate",
								"grizzle.config.ts",
								"--drain",
								"dep-a",
								"dep-b",
								"--lock-wait",
								"10",
								"--report"
							]),
							{
								kind: "command",
								command: {
									kind: "migrate",
									config: "grizzle.config.ts",
									lockWait: { nanos: 10_000_000_000n },
									output: { kind: "report" },
									drain: { kind: "named", deployments: ["dep-a", "dep-b"] },
									target: { kind: "all" }
								}
							}
						)
						return
				}
			}
			const badArgv: ReadonlyArray<string> = (() => {
				switch (d.badForm) {
					case "drain-all-value":
						return ["migrate", "grizzle.config.ts", "--lock-wait", "5", "--drain-all=true"]
					case "drain-all-duplicate":
						return [
							"migrate",
							"grizzle.config.ts",
							"--lock-wait",
							"5",
							"--drain-all",
							"--drain-all"
						]
					case "drain-all-then-drain":
						return [
							"migrate",
							"grizzle.config.ts",
							"--lock-wait",
							"5",
							"--drain-all",
							"--drain",
							"dep-1"
						]
					case "drain-then-drain-all":
						return [
							"migrate",
							"grizzle.config.ts",
							"--lock-wait",
							"5",
							"--drain",
							"dep-1",
							"--drain-all"
						]
					case "drain-missing-value":
						return ["migrate", "grizzle.config.ts", "--lock-wait", "5", "--drain"]
					case "drain-followed-by-flag":
						return ["migrate", "grizzle.config.ts", "--lock-wait", "5", "--drain", "--report"]
					case "drain-inline-empty":
						return ["migrate", "grizzle.config.ts", "--lock-wait", "5", "--drain="]
					case "drain-blank-value":
						return ["migrate", "grizzle.config.ts", "--lock-wait", "5", "--drain", "dep-1", ""]
					case "drain-non-nfc":
						return ["migrate", "grizzle.config.ts", "--lock-wait", "5", "--drain", nfdName]
					case "drain-inline-non-nfc":
						return ["migrate", "grizzle.config.ts", "--lock-wait", "5", `--drain=${nfdName}`]
					case "drain-all-missing-lockwait":
						return ["migrate", "grizzle.config.ts", "--drain-all"]
					case "drain-inline-extra-arg":
						return ["migrate", "grizzle.config.ts", "--lock-wait", "5", "--drain=dep-1", "stray"]
				}
			})()
			assert.equal(parseCommand(badArgv).kind, "malformed", `${d.badForm} must be malformed`)
		}),
	oracle: {
		kind: "specification",
		name: "packages/cli/src/command.ts readMigrateFlags"
	},
	box: "8 valid + 12 malformed grizzle migrate --drain-all / --drain flag combinations",
	kept: [],
	kills: [
		{
			file: "packages/cli/src/command.ts",
			original: '\t\tif (arg === "--drain-all") {\n\t\t\tif (drainAll) {',
			replacement: '\t\tif (arg === "--never-drain-all") {\n\t\t\tif (drainAll) {',
			why: "Disabling --drain-all breaks grizzle migrate --drain-all parsing."
		},
		{
			file: "packages/cli/src/command.ts",
			original: '\t\tif (arg === "--drain") {\n\t\t\tif (drainAll) {',
			replacement: '\t\tif (arg === "--never-drain") {\n\t\t\tif (drainAll) {',
			why: "Disabling --drain breaks grizzle migrate --drain <dep>... parsing."
		},
		{
			file: "packages/cli/src/command.ts",
			original:
				'\t\t\tif (drainNames.length > 0) {\n\t\t\t\treturn malformed("grizzle migrate takes either --drain-all or --drain, not both")\n\t\t\t}',
			replacement: "",
			why: "Removing the mutual-exclusion check allows --drain followed by --drain-all."
		}
	]
})

const memberOld = "1111111111111111111111111111111111111111111111111111111111111111"
const memberOld2 = "2222222222222222222222222222222222222222222222222222222222222222"
const memberCur = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const policyKinds = ["none", "all", "named-full", "named-partial", "named-extra"] as const
type PolicyKind = (typeof policyKinds)[number]

const leaseScenarios = [
	"empty",
	"only-admitted",
	"single-blocked",
	"multi-blocked-with-admitted",
	"multi-row-mixed-same-deployment"
] as const
type LeaseScenario = (typeof leaseScenarios)[number]

interface LeasePlanDraw {
	readonly policy: PolicyKind
	readonly scenario: LeaseScenario
}

const leasePlanGen: Gen<LeasePlanDraw> = (source) => ({
	policy: source.draw(element(policyKinds)),
	scenario: source.draw(element(leaseScenarios))
})

/** `planLeaseDrain` is strictly fail-closed on unauthorized blocked deployments, drains exact blocked counts in deterministic order, and preserves admitted leases. */
export const planLeaseDrainEnforcesFailClosedAuthorizationAndPreservesAdmittedLeases =
	property.exhaust(finite(leasePlanGen), {
		needs: {},
		situations: [],
		check: () => (d) =>
			Effect.sync(() => {
				const accepted: ReadonlyArray<AcceptedContractMembers> = [
					{ members: [{ login: "app", member: memberCur }] }
				]
				const liveRows: ReadonlyArray<ReadonlyArray<string>> = (() => {
					switch (d.scenario) {
						case "empty":
							return []
						case "only-admitted":
							return [["dep-cur", "app", `\\x${memberCur}`]]
						case "single-blocked":
							return [["dep-old-a", "app", `\\x${memberOld}`]]
						case "multi-blocked-with-admitted":
							return [
								["dep-cur", "app", `\\x${memberCur}`],
								["dep-old-b", "app", `\\x${memberOld}`],
								["dep-old-a", "app", `\\x${memberOld}`],
								["dep-old-a", "worker", `\\x${memberOld2}`]
							]
						case "multi-row-mixed-same-deployment":
							return [
								["dep-cur", "app", `\\x${memberCur}`],
								["dep-old-a", "app", `\\x${memberCur}`],
								["dep-old-a", "worker", `\\x${memberOld2}`]
							]
					}
				})()
				const drain: MigrateDrain = (() => {
					switch (d.policy) {
						case "none":
							return { kind: "none" }
						case "all":
							return { kind: "all" }
						case "named-full":
							return { kind: "named", deployments: ["dep-old-b", "dep-old-a"] }
						case "named-partial":
							return { kind: "named", deployments: ["dep-old-b"] }
						case "named-extra":
							return { kind: "named", deployments: ["dep-old-a", "dep-old-b", "dep-gone"] }
					}
				})()
				const plan = planLeaseDrain(accepted, liveRows, drain)
				if (d.scenario === "empty" || d.scenario === "only-admitted") {
					assert.deepEqual(plan, { kind: "ok", toDrain: [], remainingLive: liveRows })
					return
				}
				if (d.policy === "none") {
					assert.equal(plan.kind, "refused", "none policy always refuses blocked deployments")
					return
				}
				if (d.policy === "named-partial") {
					assert.deepEqual(
						plan,
						{ kind: "refused", deployments: ["dep-old-a"] },
						"partial --drain refuses missing blocked deployment dep-old-a"
					)
					return
				}
				assert.equal(plan.kind, "ok", `${d.policy} on ${d.scenario} authorizes all blocked leases`)
				if (plan.kind !== "ok") {
					return
				}
				const expectedRemaining =
					d.scenario === "single-blocked" ? [] : [["dep-cur", "app", `\\x${memberCur}`]]
				assert.deepEqual(
					plan.remainingLive,
					expectedRemaining,
					"admitted deployment leases are preserved verbatim"
				)
				if (d.scenario === "multi-blocked-with-admitted") {
					const expectedOrder =
						d.policy === "named-full"
							? [
									{ deployment: "dep-old-b", leases: 1 },
									{ deployment: "dep-old-a", leases: 2 }
								]
							: [
									{ deployment: "dep-old-a", leases: 2 },
									{ deployment: "dep-old-b", leases: 1 }
								]
					assert.deepEqual(
						plan.toDrain,
						expectedOrder,
						"blocked deployments drain with exact row counts in named or textOrder"
					)
				} else if (d.scenario === "multi-row-mixed-same-deployment") {
					assert.deepEqual(
						plan.toDrain,
						[{ deployment: "dep-old-a", leases: 2 }],
						"a deployment holding both admitted and retired rows counts all rows deleted by history.drain"
					)
				} else {
					assert.deepEqual(plan.toDrain, [{ deployment: "dep-old-a", leases: 1 }])
				}
				assert.ok(
					Arr.every(plan.remainingLive, ([dep]) => dep !== "dep-old-a" && dep !== "dep-old-b"),
					"drained deployments are removed from remainingLive"
				)
			}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/lease-drain.ts planLeaseDrain"
		},
		box: "(policy: 5 kinds) x (scenario: 5 lease layouts) = 25 cases",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/lease-drain.ts",
				original:
					'\tif (drain.kind === "none") {\n\t\treturn { kind: "refused", deployments: blocked }\n\t}',
				replacement: "",
				why: "Removing the none-policy refusal drains blocked leases even when neither --drain-all nor --drain was passed."
			},
			{
				file: "packages/cli/src/lease-drain.ts",
				original:
					'\tif (drain.kind === "named") {\n\t\tconst allowed = new Set(drain.deployments)\n\t\tconst unauthorized = Arr.filter(blocked, (d) => !allowed.has(d))\n\t\tif (Arr.isReadonlyArrayNonEmpty(unauthorized)) {\n\t\t\treturn { kind: "refused", deployments: unauthorized }\n\t\t}\n\t}',
				replacement: "",
				why: "Removing named-authorization filtering lets a partial --drain silently drain unlisted blocked deployments."
			},
			{
				file: "packages/cli/src/lease-drain.ts",
				original: '\tconst remainingLive = Arr.filter(liveRows, ([d = ""]) => !drainSet.has(d))',
				replacement: "\tconst remainingLive: ReadonlyArray<ReadonlyArray<string>> = []",
				why: "Clearing all rows from remainingLive drops admitted live deployment leases."
			}
		]
	})
