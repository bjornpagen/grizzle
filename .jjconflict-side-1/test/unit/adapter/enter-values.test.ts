/**
 * A Db transaction's prologue entry encodes only the values its installation's entry binds (wire/batch.ts enterOf,
 * core/parameters.ts enterValues): under `pinned` the transaction's plan advice among them, under `absent` never. A
 * write's advice is the text of every plan it may send, tens of kilobytes for a large one (23,420 characters for
 * QTI's item PUT), which encoding validates as text on every call's fit and again on its flight, so an `absent`
 * installation that read it paid that on every call for a value it never sends.
 *
 * The box is exhausted: both PlanAdvice values, the entry built for the fixture's login on a write frame whose advice
 * counts its reads.
 *
 * Oracle: the specification, core/parameters.ts enterParameters: the values the entry is sent, as many as its
 * installation's parameters, and the advice read once where it is one of them, never where it is not.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Number as Num } from "effect"
import { enterOf, nothingImmediate, prologueOf, writeFrame } from "#adapter/wire/batch.ts"
import { sessionSecret } from "#adapter/wire/session.ts"
import { enterParameters } from "#compiler/core/parameters.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { unclaimed } from "#test/support/flight/model.ts"
import { loaded, loadedApp } from "#test/unit/live/flights.fixtures.ts"

/** The prologue entry of a write frame under `planAdvice`, and how many times its advice was read to build it. */
const entered = (planAdvice: "pinned" | "absent") => {
	const prologue = prologueOf(
		{ ...loaded.prologue, planAdvice },
		loadedApp.installed,
		unclaimed,
		loaded.fingerprint
	)
	let reads = 0
	const frame = Object.defineProperty(
		{ ...writeFrame(prologue, nothingImmediate, noAdvice) },
		"advice",
		{
			get: () => {
				reads += 1
				return noAdvice
			}
		}
	)
	const statement = enterOf(sessionSecret("00000000-0000-0000-0000-000000000000"), frame)
	return { values: statement.params.length, reads }
}

/** A prologue entry encodes its transaction's advice exactly where its installation's entry binds it. */
export const aPrologueEntryEncodesItsAdviceOnlyWhereItsInstallationBindsIt = property.exhaust(
	finite((source) => source.draw(element(["pinned", "absent"] as const))),
	{
		box: "both PlanAdvice values, the fixture's login's write frame",
		needs: {},
		situations: [],
		check: () => (planAdvice) =>
			Effect.sync(() => {
				const bound = enterParameters[planAdvice].bind({
					snapshot: 0,
					secret: 0,
					claims: 0,
					role: 0,
					advice: 1,
					clock: 0,
					claimSettings: 0,
					claimArrays: 0
				})
				assert.deepEqual(
					entered(planAdvice),
					{ values: bound.length, reads: Num.sumAll(bound) },
					`under ${planAdvice} the entry is sent its parameters' values and reads the advice only where it binds it`
				)
			}),
		oracle: {
			kind: "specification",
			name: "core/parameters.ts enterParameters: as many values as the installation's entry takes, the advice read once where it binds it and never where it does not"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\tadvice: () => textParam(frame.advice),\n",
				replacement: "\t\t\tadvice: ((encoded) => () => encoded)(textParam(frame.advice)),\n",
				why: "The entry encodes the advice whatever its installation binds: an absent installation validates a write's whole plan advice as text on every call, for a value it never sends."
			}
		]
	}
)
