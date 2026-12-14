/**
 * The plan verdict of a verifier case (packages/run/src/kit.ts verifyCase): a case is bound once, from its statement,
 * role, advice and expected plan, and decides what its lease read. The lease's settings are the program call's exactly
 * when its role, plan_cache_mode and advice are the case's (`bound`). A plan agrees with the expected plan exactly when
 * every member and item the expected plan states stands in it; under mode Off that alone decides. Under On the advice
 * is decided by pg_plan_advice's own feedback, never by the plan: Matched only when advice was supplied and every item
 * was reported exactly "matched" and the plan agrees; advice no item of which reached the planner is AdviceUnsupplied;
 * advice an item of which was not applied as written is AdviceInapplicable.
 *
 * Oracle: a model, the verdict restated over the generated case alone: the departure decided by comparing the expected
 * plan's index with the actual one, the advice by the generated feedback's flags.
 *
 * Features: advice unsupplied (unadvised, and supplied but unreported), advice inapplicable, advice applied, a plan that
 * departs, mode Off, a settings mismatch, a lease bound as its program call.
 */

import { kit, type CaseAdvice, type PlanVerdict } from "@bjornpagen/grizzle-run"
import { jsonArray, jsonObject, type Json, writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"

type Feature =
	| "advice unsupplied: the statement carries none"
	| "advice unsupplied: supplied, reported by no item"
	| "advice inapplicable"
	| "advice applied"
	| "a plan that departs"
	| "mode Off"
	| "a settings mismatch"
	| "a lease bound as its program call"

/** What pg_plan_advice reported of the supplied advice: nothing, or each item with its flags (pgpa_trove_append_flags). */
type Feedback =
	| "none"
	| "matched"
	| "not matched"
	| "partially matched"
	| "matched, inapplicable, failed"

const feedbacks = [
	"none",
	"matched",
	"not matched",
	"partially matched",
	"matched, inapplicable, failed"
] as const satisfies ReadonlyArray<Feedback>

interface Generated {
	readonly on: boolean
	readonly advised: boolean
	readonly feedback: Feedback
	/** Whether a second item, reported exactly "matched", stands before the generated one. */
	readonly second: boolean
	readonly agrees: boolean
	readonly role: "r_author" | "l_web"
	readonly planCache: "force_generic_plan" | "auto"
	readonly adviceSet: "the case's" | "none"
}

const generatedGen: Gen<Generated> = (source) => ({
	on: source.draw(boolean),
	advised: source.draw(boolean),
	feedback: source.draw(element(feedbacks)),
	second: source.draw(boolean),
	agrees: source.draw(boolean),
	role: source.draw(element(["r_author", "l_web"] as const)),
	planCache: source.draw(element(["force_generic_plan", "auto"] as const)),
	adviceSet: source.draw(element(["the case's", "none"] as const))
})

const adviceText = "INDEX_SCAN(g_0 qti.items_standard) NO_GATHER(g_0)"

const scan = (index: string): Json =>
	jsonObject([
		["Node Type", "Index Scan"],
		["Index Name", index]
	])

/** The case under test: the expected plan a Sort over an Index Scan of items_standard. */
const caseOf = (advice: CaseAdvice) =>
	kit.verifyCase({
		statement: "s_titles",
		role: "r_author",
		advice,
		prepare: "PREPARE v_titles(text) AS SELECT 1",
		explain: "EXPLAIN (COSTS OFF, FORMAT JSON) EXECUTE v_titles('S.1')",
		expected: jsonObject([
			["Node Type", "Sort"],
			["Plans", jsonArray([scan("items_standard")])]
		])
	})

/** The EXPLAIN document the server would send: the plan, and the feedback pg_plan_advice reports beside it. */
const documentOf = (d: Generated): string => {
	const plan = jsonObject([
		["Node Type", "Sort"],
		["Plans", jsonArray([scan(d.agrees ? "items_standard" : "items_pkey")])]
	])
	const lines =
		d.feedback === "none"
			? []
			: [
					...(d.second ? ["NO_GATHER(g_0) /* matched */"] : []),
					`INDEX_SCAN(g_0 qti.items_standard) /* ${d.feedback} */`
				]
	return writeJson(
		jsonArray([
			jsonObject([
				["Plan", plan],
				...(lines.length === 0
					? []
					: ([["Supplied Plan Advice", `${Arr.join(lines, "\n")}\n`]] as const))
			])
		])
	)
}

/** The model: the verdict the contract states for the generated case. */
const modelOf = (d: Generated): PlanVerdict["tag"] =>
	!d.on
		? d.agrees
			? "Agrees"
			: "Differs"
		: !d.advised
			? "AdviceUnsupplied"
			: d.feedback === "none"
				? "AdviceUnsupplied"
				: d.feedback !== "matched"
					? "AdviceInapplicable"
					: d.agrees
						? "Matched"
						: "NotMatched"

/** A case's verdict is Matched exactly for supplied advice every item of which pg_plan_advice reports applied. */
export const aCaseIsMatchedExactlyForSuppliedAdviceEveryItemOfWhichPgPlanAdviceReportsApplied =
	property.exhaust(finite(generatedGen), {
		needs: {},
		situations: [
			"advice unsupplied: the statement carries none",
			"advice unsupplied: supplied, reported by no item",
			"advice inapplicable",
			"advice applied",
			"a plan that departs",
			"mode Off",
			"a settings mismatch",
			"a lease bound as its program call"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (d) =>
			Effect.sync(() => {
				const advice: CaseAdvice = d.advised
					? { tag: "Advised", text: adviceText }
					: { tag: "Unadvised" }
				const v = caseOf(advice)
				const verdict = v.verdictOf(d.on ? "On" : "Off", documentOf(d))
				const expected = modelOf(d)
				assert.equal(verdict.tag, expected, "the verdict")
				if (verdict.tag === "Matched") {
					const applied: ReadonlyArray<string> = [
						...(d.second ? ["NO_GATHER(g_0) /* matched */"] : []),
						"INDEX_SCAN(g_0 qti.items_standard) /* matched */"
					]
					assert.deepEqual<ReadonlyArray<string>>(
						verdict.applied,
						applied,
						"Matched carries every item applied"
					)
				}
				if (verdict.tag === "AdviceInapplicable") {
					assert.deepEqual(
						verdict.items,
						[`INDEX_SCAN(g_0 qti.items_standard) /* ${d.feedback} */`],
						"AdviceInapplicable names the items not applied, with their feedback"
					)
				}
				if (verdict.tag === "AdviceUnsupplied") {
					assert.equal(
						verdict.reason,
						d.advised ? "Unreported" : "Unadvised",
						"why no advice applied"
					)
				}
				const settingsRight =
					d.role === "r_author" &&
					d.planCache === "force_generic_plan" &&
					d.adviceSet === "the case's"
				const binding = v.bound([
					d.role,
					d.planCache,
					d.adviceSet === "the case's" ? kit.adviceText(advice) : d.advised ? "" : "SEQ_SCAN(g_0)"
				])
				assert.equal(binding.tag, settingsRight ? "Bound" : "SettingsDiffer", "the lease's binding")
				c.note(settingsRight ? "a lease bound as its program call" : "a settings mismatch")
				if (!d.on) {
					c.note("mode Off")
				} else if (expected === "AdviceUnsupplied") {
					c.note(
						d.advised
							? "advice unsupplied: supplied, reported by no item"
							: "advice unsupplied: the statement carries none"
					)
				} else if (expected === "AdviceInapplicable") {
					c.note("advice inapplicable")
				} else if (expected === "Matched") {
					c.note("advice applied")
				} else {
					c.note("a plan that departs")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the verdict restated over the generated plan and feedback"
		},
		box: "every mode, advice, feedback, second item, plan, role, plan_cache_mode and advice set: the 640 cases",
		kept: [],
		kills: [
			{
				file: "packages/run/src/kit.ts",
				original: 'return { tag: "AdviceUnsupplied", reason: "Unreported" }',
				replacement: 'return { tag: "Matched", applied: ["unreported"] }',
				why: "Advice that never reached the planner reads as enforced: the verdict the verifier gave before this lane."
			},
			{
				file: "packages/run/src/kit.ts",
				original: 'onSome: (f) => ({ item: line, applied: f === "matched" })',
				replacement: 'onSome: (f) => ({ item: line, applied: Str.startsWith("matched")(f) })',
				why: "An item pg_plan_advice reports matched, inapplicable, failed (an index the relation lacks) reads as applied, and the case Matched."
			},
			{
				file: "packages/run/src/kit.ts",
				original: 'onNone: (): PlanVerdict => ({ tag: "Matched", applied }),',
				replacement:
					'onNone: (): PlanVerdict => ({ tag: "AdviceUnsupplied", reason: "Unreported" }),',
				why: "Advice every item of which applied, under an agreeing plan, never reads Matched."
			},
			{
				file: "packages/run/src/kit.ts",
				original: 'role === spec.role ? "" : `role ${role}, not ${spec.role}`,',
				replacement: '"",',
				why: "A lease planning as the login, not the program call's read role, reads as bound: the verifier's plan before this lane."
			}
		]
	})
