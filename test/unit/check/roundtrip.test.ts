import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { messageOf } from "#test/support/message.ts"
import { printCase } from "#test/support/oracle/public/print.ts"
import {
	breaksOf,
	caseOf,
	caseSpace,
	type Feature,
	rewrites,
	roundTrips,
	rulesRequired
} from "#test/unit/check/roundtrip.fixtures.ts"

/** Generated queries round-trip through their descriptions a live description reads back as the same Description and IR, and a broken one is refused with its rule's reason. Its budget is its suite's before it was a property (test/unit/check/roundtrip.test.ts at 4ca3036a): 800 runs and 800 steered cases. */
export const generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason =
	property.explore(caseSpace, {
		needs: {},
		budget: { floor: 200, steered: 800 },
		situations: [
			"live",
			...Arr.map(rewrites, (r) => r.feature),
			...rulesRequired
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: Case<Feature>) => (source) =>
			Effect.sync(() => {
				const c = caseOf(source, k.draw)
				try {
					roundTrips(c, breaksOf(source), k.draw, k.note)
				} catch (e) {
					throw new Error(`${messageOf(e)}\n${printCase(c)}`, { cause: e })
				}
			}),
		oracle: {
			kind: "universal",
			name: "decode ∘ encode = id over a description, and each corruption's own reason"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/check/roundtrip.test.ts#generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason:400000000.22:0"
				),
				reason: "the range case live",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/check/roundtrip.test.ts#generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason:400000000.22:1"
				),
				reason: "the range case broken at twoRangeProducers",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/check/roundtrip.test.ts#generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason:100000000.20:1"
				),
				reason: "the range case broken at allenLiteralRange",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/check/roundtrip.test.ts#generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason:200000000.21:1"
				),
				reason: "the range case broken at allenParamRange",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/check/roundtrip.test.ts#generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason:80000000.1f:1"
				),
				reason: "the range case broken at allenEmptyMask",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/check/roundtrip.test.ts#generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason:200.9:1"
				),
				reason: "the range case broken at compareOp",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/check/roundtrip.test.ts#generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason:40000.12:1"
				),
				reason: "the range case broken at pageParentVar",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/check/roundtrip.test.ts#generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason:-:0.18.0.1.1.1.1.1.0.1.1.0.1.0.1.0.1.0.0.1.1.0.0.0.1.1.0.3.1.0.0.0.0.0.0.3.3.3.3.1.1.0.0.1.0.0.1.2.0.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.3.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.2.uca.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.4.0.4.4.0.0.1.2.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"read 2 matches Rel0x0, binding range40 to v8, then two imports of read 0, each binding a variable the other's bind map reads: the first reads v8 and binds v10, the second reads v10 and binds Bool to v8 again. The checker made a bind map reading a variable wait on every other match binding it, so the imports waited on each other and the live read was refused (census 9, seed 0x7860ce86, case 587). A bind map now waits on each binder that does not wait on it in turn, so the stored match settles v8 and the second import's binding is held to its type (check/checker.ts #matches)",
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original: "\ttransportJson(desc, everyProperty)",
				replacement: '\ttransportJson(desc, { omit: (key) => key === "dir" })',
				why: "A description's JSON drops every order's direction (ir/desc.ts descToJson); the round trip property fails."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\t\t\t\t(j) => j === index || this.#resolved.has(j) || waitsOn(j, index)\n",
				replacement: "\t\t\t\t(j) => j === index || this.#resolved.has(j)\n",
				why: "A bind map reading a variable waits on every other match binding it, those that wait on it in turn among them: the kept case's two imports, each binding a variable the other's bind map reads, wait on each other, and its live read is refused."
			}
		]
	})
