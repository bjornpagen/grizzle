/**
 * Two `toolchain-test run`s of one property at one key, started at once (runner/claims.ts, runner/cli.ts admittedBy):
 * the run whose search first reaches a worker claims the key and runs the property; the other says it waits on that
 * claim, its own search stopped, and, once it is released, weighs the key again, answering the property from the
 * first's pass where it passed, and running it itself where it failed, since a failure keeps no pass. So two lanes'
 * runs of one tree's property pay for one search, and at most the first unit of another. Each case writes the consumer from the checkout's own library (Checkout.dir, so a kill's mutant is in it) and
 * runs the runner's own entry in two units of their own, on one worker each. Oracle: the specification, stated per case
 * (claims.fixtures.ts expectedSharedOf).
 */
import { Effect } from "effect"
import { assert } from "#assert.ts"
import { Checkout } from "#mutate/checkout.ts"
import { property } from "#property.ts"
import { Scratch } from "#resources/scratch.ts"
import {
	expectedSharedOf,
	expectedQueued,
	expectedSpannedOf,
	queuedOf,
	queuedOnce,
	sharedOf,
	sharedOutcomes,
	spannedOf
} from "#runner/claims.fixtures.ts"

export const aSecondRunWaitsForTheFirstsVerdict = property.exhaust(sharedOutcomes, {
	box: "a consumer's property that passes or fails, its first case holding until a run says it waits, run by two runs started at once",
	needs: { directory: Scratch.dir, checkout: Checkout.dir },
	situations: [],
	check:
		({ directory, checkout }) =>
		(outcome) =>
			Effect.gen(function* () {
				const scratch = yield* directory
				const library = yield* checkout
				const shared = yield* sharedOf(scratch, library, outcome)
				assert.deepEqual(shared, expectedSharedOf(outcome))
			}),
	oracle: {
		kind: "specification",
		name: "of two runs at one key, one runs the property and the other waits for its claim, answering from its pass or running it after a failure"
	},
	kept: [],
	kills: [
		{
			file: "packages/testing/src/runner/affected.ts",
			original:
				'\t\t\t\tone.due.conduct === "observing" ? Effect.succeed(true) : claimed(one.claim),\n',
			replacement: "\t\t\t\tEffect.succeed(true),\n",
			why: "A run claims nothing, so both runs run the passing property, and neither waits; the property fails."
		},
		{
			file: "packages/testing/src/runner/affected.ts",
			original:
				"\t\t\t\tstandsAt(weighed, traceLookupOf(weighed.repository, weighed.verdicts), one.weighed).pipe(\n",
			replacement:
				"\t\t\t\tEffect.as(standsAt(weighed, traceLookupOf(weighed.repository, weighed.verdicts), one.weighed), false).pipe(\n",
			why: "A run that waited finds no pass however the first's run went, so it runs the passing property again; the property fails."
		},
		{
			file: "packages/testing/src/runner/affected.ts",
			original:
				'\t\t\tholder: (one) => (one.due.conduct === "observing" ? Effect.succeedNone : holderOf(one.claim)),\n',
			replacement:
				'\t\t\tholder: (one) => (one.due.conduct === "observing" ? Effect.succeedNone : Effect.map(holderOf(one.claim), Option.map(() => Effect.void))),\n',
			why: "A run that finds a key claimed weighs it again at once, before the claimant kept its verdict, and so again and again, saying it waits each time, until the claim is released: it spins where it should wait once; the property fails."
		},
		{
			file: "packages/testing/src/runner/cli.ts",
			original:
				"\t\t\t\t\t\t\tyield* keying.record({ ...emptyOutcome, properties: [raced.ran.run] })\n",
			replacement: "",
			why: "A run keeps no verdict, so the run that waited on its claim finds no pass and runs the passing property itself; the property fails."
		}
	]
})

/**
 * A claim spans one property's search and the keeping of its verdict, never its run's other properties (runner/cli.ts
 * admittedBy): a long run of two properties, one of which holds, and a short run of the other, quick, started once the
 * long run said quick's verdict, which a keyed run says only once that verdict is kept and its claim released. The
 * short run waits on nothing while the long run's other property still runs: it answers from the long run's pass, or,
 * where quick fails, keeping no pass, claims its key and runs it itself. So a short run never waits on a long run's
 * other properties (2026-12-12: a run of grizzle's test/unit/dev waited 25 minutes and more on a full suite whose round
 * held every key it was due, and kept no verdict, until the round ended). Oracle: the specification, stated per case
 * (claims.fixtures.ts expectedSpannedOf).
 */
export const aShortRunWaitsOnNoOtherPropertyOfALongRun = property.exhaust(sharedOutcomes, {
	box: "a consumer of a holding property and a quick one that passes or fails, its long run of both and its short run of the quick one",
	needs: { directory: Scratch.dir, checkout: Checkout.dir },
	situations: [],
	check:
		({ directory, checkout }) =>
		(outcome) =>
			Effect.gen(function* () {
				const scratch = yield* directory
				const library = yield* checkout
				const spanned = yield* spannedOf(scratch, library, outcome)
				assert.deepEqual(spanned, expectedSpannedOf(outcome))
			}),
	oracle: {
		kind: "specification",
		name: "a short run of one property of a long run, started once the long run says its verdict, waits on no other property of the long run"
	},
	kept: [],
	kills: [
		{
			file: "packages/testing/src/runner/cli.ts",
			original: "\t\t\t\t\t}).pipe(Effect.ensuring(Scope.close(claims, Exit.void)))\n",
			replacement: "\t\t\t\t\t}).pipe(Effect.ensuring(Effect.void))\n",
			why: "A run keeps every claim it takes until it ends, so the short run of a failing quick waits on the long run's quick key until the long run's held property ends; the property fails."
		},
		{
			file: "packages/testing/src/runner/cli.ts",
			original:
				"\t\t\t\t\t\t\tyield* keying.record({ ...emptyOutcome, properties: [raced.ran.run] })\n",
			replacement: "",
			why: "A run keeps no verdict as each property ends, so the short run of a passing quick finds no pass and runs it again; the property fails."
		}
	]
})

/**
 * A search waiting in its run's queue holds no claim (runner/cli.ts admittedBy): a long run of two properties on one
 * worker, held holding that worker, so quick's search waits in its queue, and a short run of quick started once held's
 * case has begun. The short run waits on nothing: it settles quick, by its own search or from the long run's pass, while
 * the long run's held case still holds its worker; a key is claimed only once a unit of its search reaches a worker
 * (2026-12-12: a run of grizzle's test/unit/dev waited 10 minutes and more beside a run of test/unit whose searches of
 * the same keys sat in its queue holding their claims). Oracle: the specification (claims.fixtures.ts expectedQueued).
 */
export const aSearchWaitingInItsRunsQueueHoldsNoClaim = property.exhaust(queuedOnce, {
	box: "one consumer of a holding property and a quick one, its long run of both on one worker and its short run of the quick one",
	needs: { directory: Scratch.dir, checkout: Checkout.dir },
	situations: [],
	check:
		({ directory, checkout }) =>
		() =>
			Effect.gen(function* () {
				const scratch = yield* directory
				const library = yield* checkout
				const queued = yield* queuedOf(scratch, library)
				assert.deepEqual(queued, expectedQueued)
			}),
	oracle: {
		kind: "specification",
		name: "a short run of a property another run holds in its queue waits on nothing"
	},
	kept: [],
	kills: [
		{
			file: "packages/testing/src/runner/cli.ts",
			original: "\t\t\t\t\t\t\tyield* begun\n",
			replacement: "\t\t\t\t\t\t\tyield* Effect.void\n",
			why: "A run claims a property's key as its search starts, so the long run's quick, waiting in its queue behind held, holds its claim and the short run waits on it until held ends; the property fails."
		}
	]
})
