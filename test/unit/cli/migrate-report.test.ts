/**
 * Unit properties for `grizzle migrate`'s `--report` CLI flag parsing (`MigrateOutput` 2-constructor closed sum),
 * byte-identical error text without `--report`, usage text, and honest connection-aware rehearsal summary formatting
 * (`packages/cli/src/command.ts` and `packages/cli/src/apply.ts`).
 *
 * Oracle: the specification in `command.ts`'s `usage` / `readMigrateFlags` and `apply.ts`'s `formatMigrateReport`.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Effect, String as Str } from "effect"
import { formatMigrateReport } from "#cli/apply.ts"
import { parseCommand, usage } from "#cli/command.ts"

const cliCases = [
	"lockWaitOnly",
	"lockWaitInline",
	"lockWaitThenReport",
	"reportThenLockWait",
	"reportWithValueRefused",
	"duplicateReportRefused",
	"duplicateLockWaitWithoutReportExactText",
	"extraArgsWithoutReportExactText",
	"extraArgsAfterReportRefused",
	"missingLockWaitRefused",
	"zeroLockWaitRefused",
	"usageDocumentsReportAndFormula"
] as const

type CliCase = (typeof cliCases)[number]

const judgeCliCase = (c: CliCase): void => {
	switch (c) {
		case "lockWaitOnly":
			assert.deepEqual(parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5"]), {
				kind: "command",
				command: {
					kind: "migrate",
					config: "grizzle.config.ts",
					lockWait: { nanos: 5_000_000_000n },
					output: { kind: "default" }
				}
			})
			return
		case "lockWaitInline":
			assert.deepEqual(parseCommand(["migrate", "grizzle.config.ts", "--lock-wait=12"]), {
				kind: "command",
				command: {
					kind: "migrate",
					config: "grizzle.config.ts",
					lockWait: { nanos: 12_000_000_000n },
					output: { kind: "default" }
				}
			})
			return
		case "lockWaitThenReport":
			assert.deepEqual(
				parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--report"]),
				{
					kind: "command",
					command: {
						kind: "migrate",
						config: "grizzle.config.ts",
						lockWait: { nanos: 5_000_000_000n },
						output: { kind: "report" }
					}
				}
			)
			return
		case "reportThenLockWait":
			assert.deepEqual(
				parseCommand(["migrate", "grizzle.config.ts", "--report", "--lock-wait=3"]),
				{
					kind: "command",
					command: {
						kind: "migrate",
						config: "grizzle.config.ts",
						lockWait: { nanos: 3_000_000_000n },
						output: { kind: "report" }
					}
				}
			)
			return
		case "reportWithValueRefused":
			assert.deepEqual(
				parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--report=true"]),
				{ kind: "malformed", detail: "--report takes no value" }
			)
			return
		case "duplicateReportRefused":
			assert.deepEqual(
				parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--report", "--report"]),
				{ kind: "malformed", detail: "grizzle migrate takes --report at most once" }
			)
			return
		case "duplicateLockWaitWithoutReportExactText":
			assert.deepEqual(
				parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--lock-wait", "6"]),
				{
					kind: "malformed",
					detail: "grizzle migrate takes nothing after --lock-wait: --lock-wait 6"
				}
			)
			return
		case "extraArgsWithoutReportExactText":
			assert.deepEqual(
				parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "a", "b"]),
				{ kind: "malformed", detail: "grizzle migrate takes nothing after --lock-wait: a b" }
			)
			return
		case "extraArgsAfterReportRefused":
			assert.deepEqual(
				parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "5", "--report", "a", "b"]),
				{ kind: "malformed", detail: "grizzle migrate takes nothing after --lock-wait: a b" }
			)
			return
		case "missingLockWaitRefused":
			assert.deepEqual(parseCommand(["migrate", "grizzle.config.ts", "--report"]), {
				kind: "malformed",
				detail:
					"grizzle migrate takes its configuration file and --lock-wait <seconds>, a positive whole number"
			})
			return
		case "zeroLockWaitRefused":
			assert.deepEqual(parseCommand(["migrate", "grizzle.config.ts", "--lock-wait", "0"]), {
				kind: "malformed",
				detail:
					"grizzle migrate takes its configuration file and --lock-wait <seconds>, a positive whole number"
			})
			return
		case "usageDocumentsReportAndFormula":
			assert.ok(
				Str.includes("  grizzle migrate <config> --lock-wait <seconds> [--report]\n")(usage) &&
					Str.includes("two wire round")(usage) &&
					Str.includes("per file on resume")(usage) &&
					Str.includes("always-run or unrecognised file precedes a probed file")(usage) &&
					Str.includes("implicit relation/type")(usage) &&
					Str.includes("client's death or connection drop does not decide the outcome")(usage) &&
					Str.includes("only if every queued statement succeeds within the attempt's lock_timeout")(
						usage
					) &&
					Str.includes("otherwise it rolls back whole")(usage) &&
					Str.includes("bounding migration lock wait")(usage) &&
					Str.includes("first file whose reply was lost")(usage) &&
					Str.includes("committing pre-online statements")(usage) &&
					Str.includes("next run reads the catalog via read-only probes and converges")(usage) &&
					Str.includes("estimate added post-startup network latency")(usage) &&
					Str.includes("mainRoundTrips + workerRoundTrips")(usage) &&
					Str.includes("handshakes")(usage) &&
					!Str.includes("drains and commits the segment")(usage) &&
					!Str.includes("one wire round trip")(usage) &&
					!Str.includes("bound production")(usage),
				"usage documents --report, two-RTT/all per-file cases, accurate Flight 2 kill/disconnect contract (including lock_timeout rollback and bounding migration lock wait diagnostic), main+worker latency estimate, and excluded costs without false claims"
			)
			return
	}
}

/** `parseCommand` parses `grizzle migrate` flags (`--lock-wait` and optional `--report`) and preserves exact errors. */
export const migrateCommandParsesLockWaitAndReportFlag = property.exhaust(
	finite<CliCase>((source) => source.draw(element(cliCases))),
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
			name: "packages/cli/src/command.ts readMigrateFlags and usage"
		},
		box: "all valid and invalid grizzle migrate --lock-wait / --report flag combinations (12 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/command.ts",
				original: '\t\tif (arg === "--report") {\n\t\t\tif (output.kind === "report") {',
				replacement: '\t\tif (arg === "--never-report") {\n\t\t\tif (output.kind === "report") {',
				why: "Disabling --report refuses grizzle migrate --report as malformed."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					'\t\tif (Str.startsWith("--report=")(arg)) {\n\t\t\treturn malformed("--report takes no value")\n\t\t}',
				replacement: "",
				why: "Omitting the --report= guard loses the specific '--report takes no value' refusal message."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					'\t\t\tif (output.kind === "report") {\n\t\t\t\treturn malformed("grizzle migrate takes --report at most once")\n\t\t\t}',
				replacement: "",
				why: "Omitting the duplicate --report guard accepts repeated --report flags."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					'\t\t\treturn malformed(`grizzle migrate takes nothing after --lock-wait: ${Arr.join(left, " ")}`)',
				replacement:
					"\t\t\treturn malformed(`grizzle migrate takes nothing after --lock-wait but --report: ${arg}`)",
				why: "Changing the extra-argument refusal alters error output without --report."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					"      collision, function overload, or whenever an always-run or unrecognised file precedes a probed file);",
				replacement: "      or overload);",
				why: "Omitting the always-run/unrecognised-before-probed and implicit-collision per-file cases breaks usage completeness."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					"      segment whole only if every queued statement succeeds within the attempt's lock_timeout (at most\n      1 s), otherwise it rolls back whole; on connection loss grizzle migrate exits 70 (GZ0922) naming",
				replacement:
					"      segment whole after a kill; on connection loss grizzle migrate exits 70 (GZ0922) naming",
				why: "Overclaiming unconditional commit after kill hides the attempt lock_timeout rollback contract."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					"      bounding migration lock wait (before the SET LOCAL reply), the first file whose reply was lost,",
				replacement: "      the first file whose reply was lost,",
				why: "Omitting bounding migration lock wait drops the pre-SET-LOCAL connection-loss diagnostic."
			}
		]
	}
)

const reportFieldsPattern = regex(
	"^grizzle migrate: mainRoundTrips=([0-9]+) workerRoundTrips=([0-9]+) connections=([0-9]+) elapsedMs=([0-9]+) \\((.+)\\)$"
)

type ReportMode = "singleConnection" | "parallelWorkers"

/**
 * `formatMigrateReport` prints main and worker post-startup query/sync round trips apart, connection count, and an
 * honest estimate of added post-startup RTT latency (never claiming a production duration bound), explicitly noting
 * what is counted and excluded (handshakes, server execution, lock waits, and transfer time).
 */
export const formatMigrateReportReportsConnectionsAndBoundsHonestly = property.explore(
	(source) => {
		const mode = source.draw(element(["singleConnection", "parallelWorkers"] as const))
		const mainRoundTrips = source.draw(int(0, 500))
		const workerRoundTrips = mode === "singleConnection" ? 0 : source.draw(int(1, 500))
		const connections = mode === "singleConnection" ? 1 : source.draw(int(2, 16))
		const elapsedMillis = source.draw(int(0, 60_000))
		const peakBufferedBytes = source.draw(int(0, 8_388_608))
		return {
			mode,
			mainRoundTrips,
			workerRoundTrips,
			connections,
			elapsedMillis,
			peakBufferedBytes
		}
	},
	{
		needs: {},
		situations: ["singleConnection", "parallelWorkers"] satisfies ReadonlyArray<
			Reached<ReportMode>
		>,
		check:
			(_, c: Case<ReportMode>) =>
			({ mode, mainRoundTrips, workerRoundTrips, connections, elapsedMillis, peakBufferedBytes }) =>
				Effect.sync(() => {
					c.note(mode)
					const line = formatMigrateReport({
						folders: [],
						mainRoundTrips,
						workerRoundTrips,
						connections,
						peakBufferedBytes,
						elapsedMillis
					})
					const matched = reportFieldsPattern.exec(line)
					assert.ok(matched !== null, `report line matches structured fields: ${line}`)
					assert.equal(Number(matched[1]), mainRoundTrips, "mainRoundTrips reported verbatim")
					assert.equal(Number(matched[2]), workerRoundTrips, "workerRoundTrips reported verbatim")
					assert.equal(Number(matched[3]), connections, "connections reported verbatim")
					assert.equal(Number(matched[4]), elapsedMillis, "elapsedMs reported verbatim")
					const note = matched[5]
					assert.ok(
						Str.includes("estimated added post-startup RTT latency")(note) &&
							!Str.includes("bound")(note) &&
							Str.includes("counts post-startup query/sync RTTs only")(note) &&
							Str.includes(`excludes handshakes on ${String(connections)} `)(note) &&
							Str.includes("server execution, lock waits, and transfer time")(note),
						`report states honest added-latency estimate and explicit exclusions: ${note}`
					)
					if (mode === "singleConnection") {
						assert.ok(
							Str.includes(`: ${String(mainRoundTrips)} * r ms;`)(note) &&
								!Str.includes("workers overlap")(note),
							`single-connection report states sequential added-RTT latency estimate: ${note}`
						)
					} else {
						const sumTrips = mainRoundTrips + workerRoundTrips
						assert.ok(
							Str.includes(`<= ${String(sumTrips)} * r ms`)(note) &&
								Str.includes("workers overlap")(note),
							`parallel-worker report states worker-overlap added-RTT latency estimate: ${note}`
						)
					}
				}),
		oracle: { kind: "specification", name: "packages/cli/src/apply.ts formatMigrateReport" },
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original:
					"const prefix = `grizzle migrate: mainRoundTrips=${String(report.mainRoundTrips)} workerRoundTrips=${String(report.workerRoundTrips)} connections=${String(report.connections)} elapsedMs=${String(report.elapsedMillis)}`",
				replacement:
					"const prefix = `grizzle migrate: mainRoundTrips=0 workerRoundTrips=${String(report.workerRoundTrips)} connections=${String(report.connections)} elapsedMs=${String(report.elapsedMillis)}`",
				why: "Hardcoding mainRoundTrips=0 breaks honest rehearsal reporting."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "if (report.workerRoundTrips === 0 && report.connections === 1) {",
				replacement: "if (true) {",
				why: "Ignoring worker connections omits the worker-overlap added-latency qualifier."
			}
		]
	}
)
