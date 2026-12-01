/**
 * The assertion door (test/support/assert.ts): each assertion holds exactly where its specification says, and fails as an
 * AssertionError everywhere else.
 *
 * - refused and succeeded hold exactly for a failure of the named reason and for a success. Oracle: the planted
 *   outcome, which the case states before it asserts.
 * - throwsRefused holds exactly for a thunk that throws a CompileError of its reason, and returns what it threw. Oracle:
 *   the planted outcome.
 *
 * Features: a success, the named reason and another; each thunk outcome holding and failing.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Result } from "effect"
import { CompileError, type CompileReasonTag, prose } from "#compiler/core/errors.ts"
import { formatLoc, SourceLoc } from "#compiler/core/loc.ts"
import { refusalLoc, refused, succeeded, throwsRefused } from "#test/support/assert.ts"
import {
	assertionFails,
	type PlantedFeature,
	plantedSituations,
	plantedSpace,
	type ThunkFeature,
	thunkOutcomeOf,
	thunkSituations,
	thunkSpace
} from "#test/unit/kernel/assert.fixtures.ts"

/**
 * The assertion door holds refused exactly for a failure of its reason, and succeeded exactly for a success.
 *
 * @limitKind derived
 * @owner test/unit/kernel/assert.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 50, a quarter of 200, its suite's count before the conversion (unit/kernel/refused, Vitest at
 *   grizzle 4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (assert.fixtures.ts plantedSpace, a success, or a failure naming its reason or the prose tag after
 *   it), and the runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts
 *   Turns), so no situation is pending after as many steered cases as there are situations
 */
export const theAssertionDoorHoldsRefusedExactlyForAFailureOfItsReasonAndSucceededExactlyForASuccess =
	property.explore(plantedSpace, {
		needs: {},
		situations: plantedSituations satisfies ReadonlyArray<Reached<PlantedFeature>>,
		check:
			(_, c: Case<PlantedFeature>) =>
			({ outcome, same, other, named: reason }) =>
				Effect.sync(() => {
					/** A failure of the named reason is planted half the time: other reasons are many. */
					const failureReason = same ? reason : other
					const result: Result.Result<number, CompileError> =
						outcome === 0
							? Result.succeed(7)
							: Result.fail(
									CompileError.make(
										prose(failureReason, SourceLoc("planted", []), "a planted refusal")
									)
								)
					const matches = Result.isFailure(result) && result.failure.reason._tag === reason
					c.note(Result.isSuccess(result) ? "success" : matches ? "same reason" : "other reason")
					assert.equal(
						assertionFails(() => refused(result, reason)),
						!matches
					)
					assert.equal(
						assertionFails(() => {
							succeeded(result)
						}),
						Result.isFailure(result)
					)
					if (matches) {
						assert.equal(formatLoc(refusalLoc(refused(result, reason))), "planted")
					}
					if (Result.isSuccess(result)) {
						assert.equal(succeeded(result), 7)
					}
				}),
		oracle: { kind: "specification", name: "the planted outcome and its reason" },
		budget: { floor: 50, steered: plantedSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/loc.ts",
				original: `\tconst head = path === "" ? loc.label : \`\${loc.label} at \${path}\``,
				replacement: `\tconst head = path === "" ? \`\${loc.label} at \${path}\` : loc.label`,
				why: `Operator mutant (arm-swap) at packages/engine/src/core/loc.ts:146 in formatLoc: \`path === "" ? loc.label : \`\${loc.label} at \${path}\`\` becomes \`path === "" ? \`\${loc.label} at \${path}\` : loc.label\`; the property fails (lane CATCH, grizzle 0baff5d6).`
			}
		]
	})

/**
 * The assertion door holds throwsRefused exactly for a thunk that throws a CompileError of its reason.
 *
 * @limitKind derived
 * @owner test/unit/kernel/assert.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 75, a quarter of 300, its suite's count before the conversion (unit/kernel/throws-refused, Vitest
 *   at grizzle 4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (assert.fixtures.ts thunkSpace, a thunk of the outcome naming the reason it throws, or the prose tag
 *   after it), and the runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts
 *   Turns), so no situation is pending after as many steered cases as there are situations
 */
export const theAssertionDoorHoldsThrowsRefusedExactlyForAThunkThatThrowsACompileErrorOfItsReason =
	property.explore(thunkSpace, {
		needs: {},
		situations: thunkSituations satisfies ReadonlyArray<Reached<ThunkFeature>>,
		check:
			(_, c: Case<ThunkFeature>) =>
			({ outcome, same, located, named }) =>
				Effect.sync(() => {
					const thrownReason: CompileReasonTag =
						outcome === "a collision" ? "IdentifierCollision" : located
					/** The reason thrown is named half the time: other reasons are many. */
					const reason = same ? thrownReason : named
					const thrown = thunkOutcomeOf(outcome, located)
					const thunk = (): number => {
						if (thrown.kind === "throws") {
							throw thrown.value
						}
						return 7
					}
					const holds =
						(outcome === "a refusal" || outcome === "a collision") &&
						thrown.kind === "throws" &&
						thrownReason === reason
					c.note(`${outcome} ${holds ? "holds" : "fails"}`)
					assert.equal(
						assertionFails(() => throwsRefused(thunk, reason)),
						!holds
					)
					if (holds) {
						assert.ok(
							Object.is(throwsRefused(thunk, reason), thrown.value),
							"it returns the error thrown"
						)
					}
				}),
		oracle: { kind: "specification", name: "the planted thunk's outcome and its reason" },
		budget: { floor: 75, steered: thunkSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/errors.ts",
				original: '\tError.isError(value) && "_tag" in value && value._tag === "CompileError"',
				replacement: '\tError.isError(value) && "_tag" in value && value._tag !== "CompileError"',
				why: "Operator mutant (comparison) at packages/engine/src/core/errors.ts:1015 in isCompileError: `===` becomes `!==`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})
