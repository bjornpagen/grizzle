import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { messageOf } from "#test/support/message.ts"
import { printCase } from "#test/support/oracle/public/print.ts"
import {
	caseSpace,
	type Feature,
	rewrites,
	roundTrips,
	rulesRequired
} from "#test/unit/check/roundtrip.fixtures.ts"

const situations = [
	"live",
	...Arr.map(rewrites, (r) => r.feature),
	...rulesRequired
] as const satisfies ReadonlyArray<Reached<Feature>>

/**
 * Generated queries round-trip through their descriptions: a live description reads back as the same Description and IR,
 * and a broken one is refused with its rule's reason.
 *
 * @limitKind derived
 * @owner test/unit/check/roundtrip.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 200, a quarter of the 800 rotating cases its suite stated before it was a property
 *   (test/unit/check/roundtrip.test.ts at 4ca3036a); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (roundtrip.fixtures.ts caseSpace: the planted case live or broken by a
 *   rule its shape holds a site of, a built program for the rest, the corruption named by the case), and the runner's
 *   turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is
 *   pending after as many steered cases as there are, where 800 was the suite's measured count; the rotating stream
 *   runs to its bound, the runner's
 */
export const generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason =
	property.explore(caseSpace, {
		needs: {},
		budget: { floor: 200, steered: situations.length },
		situations,
		check: (_, k: Case<Feature>) => (source) =>
			Effect.sync(() => {
				try {
					roundTrips(source, k.note)
				} catch (e) {
					throw new Error(`${messageOf(e)}\n${printCase(source.program)}`, { cause: e })
				}
			}),
		oracle: {
			kind: "universal",
			name: "decode ∘ encode = id over a description, and each corruption's own reason"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/check/roundtrip.test.ts#generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason:-:0.18.0.1.1.1.1.1.0.1.1.0.1.0.1.0.1.0.0.1.1.0.0.0.1.1.0.3.1.0.0.0.0.0.0.3.3.3.3.1.1.0.0.1.0.0.1.2.0.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.3.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.2.uca.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.4.0.4.4.0.0.1.2.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"read 2 matches Rel0x0, binding range40 to v8, then two imports of read 0, each binding a variable the other's bind map reads: the first reads v8 and binds v10, the second reads v10 and binds Bool to v8 again. The checker made a bind map reading a variable wait on every other match binding it, so the imports waited on each other and the live read was refused (census 9, seed 0x7860ce86, case 587). A bind map now waits on each binder that does not wait on it in turn, so the stored match settles v8 and the second import's binding is held to its type (check/checker.ts #matches)",
				since: "2026-11-30"
			},
			{
				token: ReplayToken(
					"test/unit/check/roundtrip.test.ts#generatedQueriesRoundTripThroughTheirDescriptionsALiveDescriptionReadsBackAsTheSameDescriptionAndIRAndABrokenOneIsRefusedWithItsRulesReason:0:4.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.1.0.1.2.1.2.1.0.0.1.2.1.0.1.0.1.2.1.0.0.1.0.1.0.1.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.0.0.0.0.0.4.0.0.0.0.0.0.0.m4g.0.0.0.0.0.0.0.1.0.0.0.0.0.1.3.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0"
				),
				reason:
					"the faithful rewrite \"live negation conjoined with a comparison\" compares a text key field's variable with a parameter declared at the field's type; the fixture spelled that type's JSON by hand, its language without the nfc member 89e9daef made required, and the description boundary refused it as MalformedDescription at right.type.language.nfc. The parameter is declared at the field's descriptor as its owned schema holds it, in the engine's own JSON (descToJson)",
				since: "2026-12-10"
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
				file: "packages/engine/src/ir/desc.ts",
				original: "\ttransportJson(desc, everyProperty)",
				replacement: '\ttransportJson(desc, { omit: (key) => key === "nfc" })',
				why: "A description's JSON drops a text language's NFC proof (ir/desc.ts descToJson): the kept text key's comparison parameter, and the live description, read back without the nfc the decoder requires."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\t\t\t\t(j) => j === index || this.#resolved.has(j) || waitsOn(j, index)\n",
				replacement: "\t\t\t\t(j) => j === index || this.#resolved.has(j)\n",
				why: "A bind map reading a variable waits on every other match binding it, those that wait on it in turn among them: the kept case's two imports, each binding a variable the other's bind map reads, wait on each other, and its live read is refused."
			}
		]
	})
