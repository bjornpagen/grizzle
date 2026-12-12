/**
 * A Db transaction's prologue entry binds the advice its transaction is installed under (wire/batch.ts enterOf,
 * core/parameters.ts enterValues): an advised transaction's (an Advice, its installation's `pinned`) among its values, an
 * unadvised one's (Unadvised, `absent`) never, and an advised transaction's advice text is encoded once. A write's
 * advice is the text of every plan it may send, tens of kilobytes for a large one (23,420 characters for QTI's item
 * PUT), and a served file under `absent` holds none (core/advice.ts adviceUnder), so no entry of it can read one.
 *
 * The box is exhausted: both installed advices, the entry built for the fixture's login on a write frame.
 *
 * Oracle: the specification, core/parameters.ts enterParameters: the values the entry is sent, as many as its
 * installation's parameters, the advice text among them where it is advised, read once.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { enterOf, nothingImmediate, prologueOf, writeFrame } from "#adapter/wire/batch.ts"
import { sessionSecret } from "#adapter/wire/session.ts"
import { adviceUnder, type PlanAdvice } from "#compiler/core/advice.ts"
import { enterParameters } from "#compiler/core/parameters.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { unclaimed } from "#test/support/flight/model.ts"
import { loaded, loadedApp } from "#test/unit/live/flights.fixtures.ts"

/**
 * The prologue entry of a write frame whose advice is installed under `planAdvice` (adviceUnder), and how many times the
 * frame's advice was read to build it.
 */
const entered = (planAdvice: PlanAdvice) => {
	const prologue = prologueOf(loaded.prologue, loadedApp.installed, unclaimed, loaded.fingerprint)
	const advice = adviceUnder[planAdvice](noAdvice)
	let reads = 0
	const frame = Object.defineProperty(
		{ ...writeFrame(prologue, nothingImmediate, advice) },
		"advice",
		{
			get: () => {
				reads += 1
				return advice
			}
		}
	)
	const statement = enterOf(sessionSecret("00000000-0000-0000-0000-000000000000"), frame)
	return { values: statement.params.length, reads }
}

/** A prologue entry binds its transaction's advice exactly where the transaction is advised, its text read once. */
export const aPrologueEntryBindsItsAdviceOnlyWhereItsTransactionIsAdvised = property.exhaust(
	finite((source) => source.draw(element(["pinned", "absent"] as const))),
	{
		box: "both installed advices (Advice under pinned, Unadvised under absent), the fixture's login's write frame",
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
					{ values: bound.length, reads: 1 },
					`a transaction installed under ${planAdvice} is sent its installation's parameters, its advice read once`
				)
			}),
		oracle: {
			kind: "specification",
			name: "core/parameters.ts enterParameters: as many values as the entry of the transaction's advice takes, that advice read once"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/parameters.ts",
				original: '\ttypeof advice === "string"\n',
				replacement: "\ttrue\n",
				why: "An unadvised transaction is bound as an advised one: its entry is sent a value past the absent entry's parameters, and PostgreSQL refuses the bind."
			}
		]
	}
)
