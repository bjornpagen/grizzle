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
import { formatMigrateReport, parsePreFinalDdl, planPreFinalTxSegment } from "#cli/apply.ts"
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
					output: { kind: "default" },
					drain: { kind: "none" },
					target: { kind: "all" }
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
					output: { kind: "default" },
					drain: { kind: "none" },
					target: { kind: "all" }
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
						output: { kind: "report" },
						drain: { kind: "none" },
						target: { kind: "all" }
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
						output: { kind: "report" },
						drain: { kind: "none" },
						target: { kind: "all" }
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
				Str.includes(
					"  grizzle migrate <config> --lock-wait <seconds> [--root <key>] [--report] [--drain-all | --drain <deployment>...]\n"
				)(usage) &&
					Str.includes("two wire round")(usage) &&
					Str.includes("per file on resume")(usage) &&
					Str.includes("always-run or unrecognised file precedes a probed file")(usage) &&
					Str.includes("implicit relation/type")(usage) &&
					Str.includes("the segment either commits whole or rolls back whole")(usage) &&
					Str.includes("granted within the attempt's lock_timeout")(usage) &&
					Str.includes("lock_timeout bounds each lock")(usage) &&
					Str.includes("not how long a statement runs")(usage) &&
					Str.includes("every statement succeeds, and PostgreSQL reaches COMMIT")(usage) &&
					Str.includes("before it notices the lost client; otherwise it rolls back whole")(usage) &&
					Str.includes("bounding migration lock wait")(usage) &&
					Str.includes("first file whose reply was lost")(usage) &&
					Str.includes("committing pre-online statements")(usage) &&
					Str.includes("next run reads the catalog via read-only probes")(usage) &&
					Str.includes("estimate added post-startup network latency")(usage) &&
					Str.includes("mainRoundTrips + workerRoundTrips")(usage) &&
					Str.includes("handshakes")(usage) &&
					!Str.includes("does not decide the outcome")(usage) &&
					!Str.includes("succeeds within the attempt's lock_timeout")(usage) &&
					!Str.includes("drains and commits the segment")(usage) &&
					!Str.includes("one wire round trip")(usage) &&
					!Str.includes("bound production")(usage),
				"usage pins the corrected Flight 2 disconnect/lock_timeout contract text, --report, two-RTT/all per-file cases, main+worker latency estimate, and excluded costs"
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
					"      sent, the segment either commits whole or rolls back whole: it commits only if every lock it\n      requests is granted within the attempt's lock_timeout (at most 1 s; lock_timeout bounds each lock\n      wait, not how long a statement runs), every statement succeeds, and PostgreSQL reaches COMMIT\n      before it notices the lost client; otherwise it rolls back whole. On connection loss grizzle",
				replacement:
					"      sent, the segment always commits whole after a kill. On connection loss grizzle",
				why: "Overclaiming unconditional commit after kill drops the pinned lock_timeout and lost-client contract text."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					"      migrate exits 70 (GZ0922) naming bounding migration lock wait (before the SET LOCAL reply), the",
				replacement: "      migrate exits 70 (GZ0922) naming the",
				why: "Omitting bounding migration lock wait drops the pinned pre-SET-LOCAL connection-loss diagnostic text."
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
						drained: [],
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

const pgSqlWhitespaceNames = ["space", "tab", "lf", "cr", "ff", "vt"] as const
type PgSqlWhitespaceName = (typeof pgSqlWhitespaceNames)[number]

const pgSqlWhitespaceCharOf = (name: PgSqlWhitespaceName): string => {
	switch (name) {
		case "space":
			return " "
		case "tab":
			return "\t"
		case "lf":
			return "\n"
		case "cr":
			return "\r"
		case "ff":
			return "\f"
		case "vt":
			return "\v"
	}
}

const pgWhitespaceClauses = ["sequenceName", "partitionOf"] as const
type PgWhitespaceClause = (typeof pgWhitespaceClauses)[number]
type PgWhitespaceSituation = `${PgSqlWhitespaceName}:${PgWhitespaceClause}`

const pgWhitespaceSituations: ReadonlyArray<Reached<PgWhitespaceSituation>> = [
	"space:sequenceName",
	"space:partitionOf",
	"tab:sequenceName",
	"tab:partitionOf",
	"lf:sequenceName",
	"lf:partitionOf",
	"cr:sequenceName",
	"cr:partitionOf",
	"ff:sequenceName",
	"ff:partitionOf",
	"vt:sequenceName",
	"vt:partitionOf"
]

/**
 * `planPreFinalTxSegment` treats PostgreSQL's exact lexer `space` set (`[ \t\n\r\f\v]`) as SQL whitespace inside
 * `SEQUENCE NAME` and `PARTITION OF` implicit-object wildcards, and rejects non-ASCII spaces such as NBSP (`\u00a0`).
 */
export const planPreFinalTxSegmentTreatsAllPgWhitespaceAsSpace = property.exhaust(
	finite((source) => ({
		wsName: source.draw(element(pgSqlWhitespaceNames)),
		clause: source.draw(element(pgWhitespaceClauses))
	})),
	{
		needs: {},
		situations: pgWhitespaceSituations,
		check:
			(_, c: Case<PgWhitespaceSituation>) =>
			({ wsName, clause }) =>
				Effect.sync(() => {
					c.note(`${wsName}:${clause}`)
					const ws = pgSqlWhitespaceCharOf(wsName)
					const sep = wsName === "space" ? "\t" : " "
					if (clause === "sequenceName") {
						const f1 = `CREATE${sep}TABLE${sep}"TimebackStored"."ws_seq_t"${sep}(id${sep}int8${sep}GENERATED${sep}ALWAYS${sep}AS${sep}IDENTITY${sep}(SEQUENCE${ws}NAME${sep}"OtherSchema"."ws_custom_seq"));\n`
						const f2 = `CREATE${sep}TABLE${sep}"OtherSchema"."ws_custom_seq"${sep}(id${sep}int8${sep}PRIMARY${sep}KEY);\n`
						assert.equal(
							parsePreFinalDdl(f1).kind,
							"createTable",
							`${wsName}: f1 parses as createTable`
						)
						assert.equal(
							parsePreFinalDdl(f2).kind,
							"createTable",
							`${wsName}: f2 parses as createTable`
						)
						assert.equal(
							planPreFinalTxSegment("migrations/Ws/2_ws", [
								{ file: "0001.sql", text: f1 },
								{ file: "0002.sql", text: f2 }
							]).kind,
							"perFile",
							`SEQUENCE${wsName}NAME must raise implicit wildcard and plan perFile`
						)
					} else {
						const f1 = `CREATE${sep}TABLE${sep}"TimebackStored"."ws_part_p"${sep}PARTITION${ws}OF${sep}"TimebackStored"."ws_part_t"${sep}FOR${sep}VALUES${sep}IN${sep}(1);\n`
						const f2 = `CREATE${sep}INDEX${sep}"ws_part_p_a_idx"${sep}ON${sep}"TimebackStored"."ws_u"${sep}(x);\n`
						assert.equal(
							parsePreFinalDdl(f1).kind,
							"createTable",
							`${wsName}: f1 parses as createTable`
						)
						assert.equal(
							parsePreFinalDdl(f2).kind,
							"createIndex",
							`${wsName}: f2 parses as createIndex`
						)
						assert.equal(
							planPreFinalTxSegment("migrations/Ws/2_ws", [
								{ file: "0001.sql", text: f1 },
								{ file: "0002.sql", text: f2 }
							]).kind,
							"perFile",
							`PARTITION${wsName}OF must raise implicit wildcard and plan perFile`
						)
					}
					assert.equal(
						parsePreFinalDdl('CREATE\u00a0TABLE "TimebackStored"."nbsp_t" (id int8 PRIMARY KEY);\n')
							.kind,
						"other",
						"non-ASCII NBSP is not PostgreSQL SQL whitespace"
					)
				}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL scan.l space [ \\t\\n\\r\\f\\v] in packages/cli/src/apply.ts isSqlSpace / scanTableImplicitDecls"
		},
		box: "(wsName: space | tab | lf | cr | ff | vt) x (clause: sequenceName | partitionOf)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\tc === " " || c === "\\t" || c === "\\n" || c === "\\r" || c === "\\f" || c === "\\v"',
				replacement: '\tc === "\\t" || c === "\\n" || c === "\\r" || c === "\\f" || c === "\\v"',
				why: "Dropping space (0x20) from isSqlSpace resets prevWord between SEQUENCE and NAME / PARTITION and OF."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\tc === " " || c === "\\t" || c === "\\n" || c === "\\r" || c === "\\f" || c === "\\v"',
				replacement: '\tc === " " || c === "\\n" || c === "\\r" || c === "\\f" || c === "\\v"',
				why: "Dropping tab (0x09) from isSqlSpace resets prevWord between SEQUENCE and NAME / PARTITION and OF."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\tc === " " || c === "\\t" || c === "\\n" || c === "\\r" || c === "\\f" || c === "\\v"',
				replacement: '\tc === " " || c === "\\t" || c === "\\r" || c === "\\f" || c === "\\v"',
				why: "Dropping LF (0x0a) from isSqlSpace resets prevWord between SEQUENCE and NAME / PARTITION and OF."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\tc === " " || c === "\\t" || c === "\\n" || c === "\\r" || c === "\\f" || c === "\\v"',
				replacement: '\tc === " " || c === "\\t" || c === "\\n" || c === "\\f" || c === "\\v"',
				why: "Dropping CR (0x0d) from isSqlSpace resets prevWord between SEQUENCE and NAME / PARTITION and OF."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\tc === " " || c === "\\t" || c === "\\n" || c === "\\r" || c === "\\f" || c === "\\v"',
				replacement: '\tc === " " || c === "\\t" || c === "\\n" || c === "\\r" || c === "\\v"',
				why: "Dropping FF (0x0c) from isSqlSpace resets prevWord between SEQUENCE and NAME / PARTITION and OF."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\tc === " " || c === "\\t" || c === "\\n" || c === "\\r" || c === "\\f" || c === "\\v"',
				replacement: '\tc === " " || c === "\\t" || c === "\\n" || c === "\\r" || c === "\\f"',
				why: "Dropping VT (0x0b) from isSqlSpace resets prevWord between SEQUENCE and NAME / PARTITION and OF."
			}
		]
	}
)
