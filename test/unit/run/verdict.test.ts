/**
 * The plan verdict (packages/run/src/kit.ts verdictOf): a plan agrees with the compiler's expected plan exactly when
 * every member and item the expected plan states stands in the actual plan, whatever else the actual plan holds; a
 * departure is reported by its path. Under mode On the same answer reads Matched or NotMatched.
 *
 * Oracle: a model, the expected plan's values compared one by one with the actual plan's at the same path.
 *
 * Features: an agreeing plan, a plan with more than expected, a changed index, a missing node, mode On.
 */

import { kit } from "@bjornpagen/grizzle-run"
import { jsonArray, jsonObject, type Json, writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"

type Feature =
	| "an agreeing plan"
	| "more than expected"
	| "a changed index"
	| "a missing node"
	| "mode On"

interface PlanPair {
	readonly index: "items__pkey" | "items__standard__idx"
	readonly actualIndex: "items__pkey" | "items__standard__idx"
	readonly extra: boolean
	readonly child: boolean
	readonly on: boolean
}

const indexes = ["items__pkey", "items__standard__idx"] as const

const planPairGen: Gen<PlanPair> = (source) => ({
	index: source.draw(element(indexes)),
	actualIndex: source.draw(element(indexes)),
	extra: source.draw(boolean),
	child: source.draw(boolean),
	on: source.draw(boolean)
})

const scan = (index: string, extra: boolean): Json =>
	jsonObject([
		["Node Type", "Index Scan"],
		["Index Name", index],
		...(extra ? ([["Startup Cost", "0"]] as const) : [])
	])

/** A plan agrees with the expected plan exactly when every member the expected plan states stands in it. */
export const aPlanAgreesWithTheExpectedPlanExactlyWhenEveryMemberItStatesStandsInIt =
	property.exhaust(finite(planPairGen), {
		needs: {},
		situations: [
			"an agreeing plan",
			"more than expected",
			"a changed index",
			"a missing node",
			"mode On"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (d) =>
			Effect.sync(() => {
				const expected = jsonObject([
					["Node Type", "Limit"],
					["Plans", jsonArray([scan(d.index, false)])]
				])
				const actual = jsonObject([
					["Node Type", "Limit"],
					["Plans", jsonArray(d.child ? [scan(d.actualIndex, d.extra)] : [])]
				])
				const explain = writeJson(jsonArray([jsonObject([["Plan", actual]])]))
				const agrees = d.child && d.index === d.actualIndex
				const verdict = kit.verdictOf(expected)(d.on ? "On" : "Off", explain)
				assert.equal(
					verdict.tag,
					agrees ? (d.on ? "Matched" : "Agrees") : d.on ? "NotMatched" : "Differs",
					"the verdict"
				)
				c.note(agrees ? "an agreeing plan" : d.child ? "a changed index" : "a missing node")
				if (agrees && d.extra) {
					c.note("more than expected")
				}
				if (d.on) {
					c.note("mode On")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the expected plan's values compared one by one"
		},
		box: "every expected index, actual index, extra member, child and mode: the 32 cases",
		kept: [],
		kills: []
	})
