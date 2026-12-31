/**
 * Unit tests for `grizzle verify` command parsing, usage text, `GZ0942` (`PlanDiverged`) diagnostics, summary line
 * formatting (`formatVerifyLine`), `adminClientOf` `"Url"` validation, and `planVerdictOf` / `kit.verdictOf` /
 * `summarizePlan` over joins, CTEs, Bitmap Heap + Bitmap Index Scans, declared vs undeclared Seq Scans, disabled PG 19
 * plan nodes, `Limit` roots, and `Function Scan` write calls.
 *
 * Oracle: specification of `packages/cli/src/command.ts`, `packages/cli/src/errors.ts`, `packages/cli/src/verify.ts`,
 * and `packages/run/src/run.ts` (`planVerdictOf`).
 */

import { kit, type PlanAdviceMode, planVerdictOf, summarizePlan } from "@bjornpagen/grizzle-run"
import { jsonArray, jsonObject, type Json, writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { parseCommand, usage } from "#cli/command.ts"
import { diagnosticOf, PlanDiverged } from "#cli/errors.ts"
import { formatVerifyLine, type VerifyCaseOutcome } from "#cli/verify.ts"
import { adminClientOf } from "#run/layers.ts"

type PlanFeature =
	| "agrees under join"
	| "agrees under cte"
	| "agrees under bitmap index scan"
	| "agrees under declared seq scan"
	| "rejects undeclared seq scan"
	| "rejects wrong index"
	| "rejects disabled node"
	| "mode On"

interface PlanDraw {
	readonly mode: PlanAdviceMode
	readonly wrapper: "flat" | "join" | "cte" | "limit"
	readonly scanKind: "index-scan" | "index-only-scan" | "bitmap-index-scan" | "seq-scan"
	readonly indexMatches: boolean
	readonly allowSeqScan: boolean
	readonly disabled: boolean
}

const modes = ["Off", "On"] as const
const wrappers = ["flat", "join", "cte", "limit"] as const
const scanKinds = ["index-scan", "index-only-scan", "bitmap-index-scan", "seq-scan"] as const

const planDrawGen: Gen<PlanDraw> = (source) => ({
	mode: source.draw(element(modes)),
	wrapper: source.draw(element(wrappers)),
	scanKind: source.draw(element(scanKinds)),
	indexMatches: source.draw(boolean),
	allowSeqScan: source.draw(boolean),
	disabled: source.draw(boolean)
})

const leafPlanOf = (d: PlanDraw): Json => {
	const idxName = d.indexMatches ? "Order_customer_idx" : "Order_other_idx"
	switch (d.scanKind) {
		case "index-scan":
			return jsonObject([
				["Node Type", "Index Scan"],
				["Index Name", idxName],
				["Relation Name", "Order"],
				["Alias", "g__1"],
				["Disabled", d.disabled]
			])
		case "index-only-scan":
			return jsonObject([
				["Node Type", "Index Only Scan"],
				["Index Name", idxName],
				["Relation Name", "Order"],
				["Alias", "g__1"],
				["Disabled", d.disabled]
			])
		case "bitmap-index-scan":
			return jsonObject([
				["Node Type", "Bitmap Heap Scan"],
				["Relation Name", "Order"],
				["Alias", "g__1"],
				["Disabled", false],
				[
					"Plans",
					jsonArray([
						jsonObject([
							["Node Type", "Bitmap Index Scan"],
							["Index Name", idxName],
							["Disabled", d.disabled]
						])
					])
				]
			])
		case "seq-scan":
			return jsonObject([
				["Node Type", "Seq Scan"],
				["Relation Name", "Order"],
				["Alias", "g__1"],
				["Disabled", d.disabled]
			])
	}
}

const wrapPlan = (wrapper: PlanDraw["wrapper"], leaf: Json): Json => {
	switch (wrapper) {
		case "flat":
			return leaf
		case "join":
			return jsonObject([
				["Node Type", "Nested Loop"],
				["Disabled", false],
				[
					"Plans",
					jsonArray([
						jsonObject([
							["Node Type", "Function Scan"],
							["Function Name", "unnest"],
							["Alias", "g__0"],
							["Disabled", false]
						]),
						leaf
					])
				]
			])
		case "cte":
			return jsonObject([
				["Node Type", "CTE Scan"],
				["CTE Name", "q__1"],
				["Alias", "g__2"],
				["Disabled", false],
				[
					"Plans",
					jsonArray([
						jsonObject([
							["Node Type", "Limit"],
							["Parent Relationship", "InitPlan"],
							["Subplan Name", "CTE q__1"],
							["Disabled", false],
							["Plans", jsonArray([leaf])]
						])
					])
				]
			])
		case "limit":
			return jsonObject([
				["Node Type", "Limit"],
				["Disabled", false],
				["Plans", jsonArray([leaf])]
			])
	}
}

/**
 * Across every combination of mode, plan wrapper (flat, join, CTE, limit), scan kind, index match, declared seq scan,
 * and PG 19 `Disabled` flag, `kit.verdictOf` / `planVerdictOf` agrees iff every required index scan is satisfied,
 * zero undeclared Seq Scans occur, and zero nodes are disabled.
 */
export const planVerdictOfMatchesPlanTreeSpecsAndFlagsUndeclaredSeqScans = property.exhaust(
	finite(planDrawGen),
	{
		needs: {},
		situations: [
			"agrees under join",
			"agrees under cte",
			"agrees under bitmap index scan",
			"agrees under declared seq scan",
			"rejects undeclared seq scan",
			"rejects wrong index",
			"rejects disabled node",
			"mode On"
		] satisfies ReadonlyArray<Reached<PlanFeature>>,
		check: (_, c: Case<PlanFeature>) => (d) =>
			Effect.sync(() => {
				const spec = jsonObject([
					["allowedSeqScans", jsonArray(d.allowSeqScan ? ["g__1"] : [])],
					[
						"requiredScans",
						jsonArray(
							d.allowSeqScan
								? []
								: [
										jsonObject([
											["Alias", "g__1"],
											["Index Name", "Order_customer_idx"],
											["Node Type", "Index Scan"]
										])
									]
						)
					],
					...(d.wrapper === "limit" ? ([["rootNodeType", "Limit"]] as const) : [])
				])
				const explain = writeJson(
					jsonArray([jsonObject([["Plan", wrapPlan(d.wrapper, leafPlanOf(d))]])])
				)
				const expectedOk =
					!d.disabled && (d.allowSeqScan ? true : d.scanKind !== "seq-scan" && d.indexMatches)
				const expectedTag = expectedOk
					? d.mode === "On"
						? "Matched"
						: "Agrees"
					: d.mode === "On"
						? "NotMatched"
						: "Differs"
				const vKit = kit.verdictOf(spec)(d.mode, explain)
				const vRun = planVerdictOf(spec)(d.mode, explain)
				assert.equal(vKit.tag, expectedTag, "kit.verdictOf tag")
				assert.deepEqual(vKit, vRun, "kit.verdictOf and planVerdictOf agree identically")
				assert.ok(summarizePlan(explain) !== "", "summarizePlan produces a non-empty summary")
				if (d.mode === "On") {
					c.note("mode On")
				}
				if (expectedOk && d.wrapper === "join") {
					c.note("agrees under join")
				}
				if (expectedOk && d.wrapper === "cte") {
					c.note("agrees under cte")
				}
				if (expectedOk && d.scanKind === "bitmap-index-scan") {
					c.note("agrees under bitmap index scan")
				}
				if (expectedOk && d.allowSeqScan && d.scanKind === "seq-scan") {
					c.note("agrees under declared seq scan")
				}
				if (!expectedOk && !d.allowSeqScan && d.scanKind === "seq-scan") {
					c.note("rejects undeclared seq scan")
				}
				if (!expectedOk && !d.allowSeqScan && d.scanKind !== "seq-scan" && !d.indexMatches) {
					c.note("rejects wrong index")
				}
				if (d.disabled) {
					c.note("rejects disabled node")
				}
			}),
		oracle: {
			kind: "specification",
			name: "planVerdictOf specification over joins, CTEs, bitmap index scans, seq scans, limits, and disabled nodes"
		},
		box: "2 modes x 4 wrappers x 4 scan kinds x 2 index matches x 2 seq-scan policies x 2 disabled flags (256 cases)",
		kept: [],
		kills: []
	}
)

interface CliDraw {
	readonly hasConfig: boolean
	readonly flagKind: "none" | "separate" | "equals" | "empty" | "duplicate" | "unknown"
}

const flagKinds = ["none", "separate", "equals", "empty", "duplicate", "unknown"] as const

const cliDrawGen: Gen<CliDraw> = (source) => ({
	hasConfig: source.draw(boolean),
	flagKind: source.draw(element(flagKinds))
})

/** `grizzle verify` argument parsing, usage help, `GZ0942` diagnostics, summary formatting, and Url client validation. */
export const verifyCommandParsingAndDiagnosticsAreClosed = property.exhaust(finite(cliDrawGen), {
	needs: {},
	situations: [],
	check: () => (d) =>
		Effect.gen(function* () {
			assert.ok(
				Str.includes("  grizzle verify <config> [--database-url <url>]\n")(usage) &&
					Str.includes("GZ0942")(usage),
				"usage documents grizzle verify and GZ0942"
			)
			const url = "postgresql://bjorn@localhost:5433/app"
			const flagArgs: ReadonlyArray<string> = (() => {
				switch (d.flagKind) {
					case "none":
						return []
					case "separate":
						return ["--database-url", url]
					case "equals":
						return [`--database-url=${url}`]
					case "empty":
						return ["--database-url="]
					case "duplicate":
						return ["--database-url", url, "--database-url", url]
					case "unknown":
						return ["--unknown"]
				}
			})()
			const argv = d.hasConfig
				? ["verify", "grizzle.config.ts", ...flagArgs]
				: ["verify", ...flagArgs]
			const parsed = parseCommand(argv)
			if (!d.hasConfig) {
				assert.equal(parsed.kind, "malformed", "verify without config is malformed")
			} else if (d.flagKind === "none") {
				assert.deepEqual(
					parsed,
					{
						kind: "command",
						command: { kind: "verify", config: "grizzle.config.ts", target: { kind: "env" } }
					},
					"verify with config defaults to env target"
				)
			} else if (d.flagKind === "separate" || d.flagKind === "equals") {
				assert.deepEqual(
					parsed,
					{
						kind: "command",
						command: {
							kind: "verify",
							config: "grizzle.config.ts",
							target: { kind: "url", databaseUrl: url }
						}
					},
					"verify with --database-url parses url target"
				)
			} else {
				assert.equal(parsed.kind, "malformed", `verify with ${d.flagKind} flag is malformed`)
			}
			const diag = diagnosticOf(
				new PlanDiverged({
					configFile: "grizzle.config.ts",
					divergences: [
						{
							root: "Shop",
							login: "l_Shop_app",
							statement: "s_1",
							detail: "undeclared Seq Scan on Order (g__1)"
						}
					]
				})
			)
			assert.equal(diag.status, 1, "GZ0942 exits with status 1")
			assert.deepEqual(
				diag.lines,
				["Shop GZ0942 l_Shop_app s_1: undeclared Seq Scan on Order (g__1)"],
				"GZ0942 formats root, code, login, statement, and detail"
			)
			const passedLine = formatVerifyLine({
				kind: "passed",
				root: "Shop",
				login: "l_Shop_app",
				statement: "s_1",
				summary: "Index Scan (Order_customer_idx)"
			} satisfies VerifyCaseOutcome)
			const skippedLine = formatVerifyLine({
				kind: "skipped",
				root: "Shop",
				login: "l_Shop_app",
				statement: "s_2",
				detail: "requires session claims"
			} satisfies VerifyCaseOutcome)
			const divergedLine = formatVerifyLine({
				kind: "diverged",
				root: "Shop",
				login: "l_Shop_app",
				statement: "s_3",
				summary: "Seq Scan (Order)",
				detail: "undeclared Seq Scan on Order (g__1)"
			} satisfies VerifyCaseOutcome)
			assert.ok(Str.startsWith("PASS Shop ")(passedLine), "PASS prefix")
			assert.ok(Str.startsWith("SKIP Shop ")(skippedLine), "SKIP prefix")
			assert.ok(Str.startsWith("FAIL Shop ")(divergedLine), "FAIL prefix")
			const emptyUrlFail = yield* Effect.flip(
				adminClientOf({ tag: "Url", connectionString: "" }, { tag: "Default" })
			)
			assert.equal(
				emptyUrlFail._tag,
				"AdminConfigError",
				"empty Url fails closed with AdminConfigError"
			)
		}),
	oracle: {
		kind: "specification",
		name: "grizzle verify CLI parser, GZ0942 diagnostic, summary lines, and Url config validation"
	},
	box: "2 config presence states x 6 --database-url flag forms (12 cases)",
	kept: [],
	kills: []
})
