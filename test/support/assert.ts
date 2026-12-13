import * as Engine from "@bjornpagen/grizzle-text/base/result"
import { assertionFailed, type Why } from "@bjornpagen/testing/assert"
import { Result } from "effect"
import { messageOf } from "#test/support/message.ts"

/**
 * grizzle's own assertions, on the testing library's door (@bjornpagen/testing/assert, which holds `assert`, the
 * matchers, the collection checks, the narrowers and failureOf, and every reason as a trailing `...why: Why` tuple):
 * each reads a grizzle type, and fails through the door's assertionFailed, so every failed assertion reports alike.
 * - `succeeded`: a Result's success, unwrapped, a failure described by its fields (a CompileError's reason, location and
 *   capability); a Result is the engine's (grizzle-text's base/result.ts) or Effect's, which the shell's own steps answer (AnyResult);
 * - `failed`: a Result's failure, unwrapped;
 * - `refused`: a Result's failure of one typed reason, unwrapped and typed by that reason, so its fields read without a
 *   second check (`refused(r, "MalformedArtifact").reason.at`); the reason is a refusal's specification, its prose is
 *   not;
 * - `refusedAt`: a Result's failure whose named field holds one value of its literal union, unwrapped and typed by it,
 *   for an error whose domain is a field other than `reason` (a CliError's stage, a getter of its reason);
 * - `throwsDefect`: the Defect a thunk raises (@bjornpagen/grizzle-text/base/invariant), a bug in grizzle and never a
 *   refusal, returning every invariant it met broken;
 * - `faulted`: a Result's failure that is one fault of a string-literal fault vocabulary;
 * - `bareRecord`: a record as the row decoders deliver it, with no prototype;
 */

/**
 * A step's answer as the helpers below read it: the engine's Result (grizzle-text's base/result.ts), which every compiler pass
 * answers, or Effect's, which the shell's own steps and Effect Schema's synchronous decoders answer.
 */
type AnyResult<A, E> = Engine.Result<A, E> | Result.Result<A, E>

/** `result` as the engine's Result, read by its tag. */
const engineResult = <A, E>(result: AnyResult<A, E>): Engine.Result<A, E> =>
	Result.isResult(result)
		? Result.isSuccess(result)
			? Engine.ok(result.success)
			: Engine.err(result.failure)
		: result

/**
 * The success of `result`, unwrapped. A failure fails the assertion, described by message.ts messageOf: a
 * CompileError (every variant) by its reason, location and capability, any other tagged error by its fields.
 */
export function succeeded<A, E>(result: AnyResult<A, E>, ...why: Why): A {
	const read = engineResult(result)
	if (read.ok) {
		return read.value
	}
	return assertionFailed(
		why,
		read.error,
		"a success",
		"succeeded",
		`Expected a success, got a failure: ${messageOf(read.error)}`
	)
}
