import { Defect, type MetDefect } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Engine from "@bjornpagen/grizzle-text/base/result"
import { assertionFailed, type Why } from "@bjornpagen/testing/assert"
import { Result } from "effect"
import {
	type CompileError,
	type CompileReason,
	type CompileReasonTag,
	isCompileError,
	type KeyRefusal,
	unservedText
} from "#compiler/core/errors.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import type { IndexLanding, IndexRef } from "#compiler/sql/index-ref.ts"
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
 * - `refusalLoc` and `placeOf`: where a CompileError refused, and that location's place, its label and path, which
 *   two refusals at one place share whatever call site each was built at; `refusedKey`: the one key an
 *   UnrepresentableKey refusal names;
 * - `throwsRefused`: the CompileError a builder throws on a malformed call, of one typed reason, typed by it;
 * - `throwsDefect`: the Defect a thunk raises (@bjornpagen/grizzle-text/base/invariant), a bug in grizzle and never a
 *   refusal, returning every invariant it met broken;
 * - `faulted`: a Result's failure that is one fault of a string-literal fault vocabulary;
 * - `bareRecord`: a record as the row decoders deliver it, with no prototype;
 * - `landedOn`: the index a request's landing lands on, a landing on none failing with its label and why.
 */

/**
 * A step's answer as the helpers below read it: the engine's Result (grizzle-text's base/result.ts), which every compiler pass
 * answers, or Effect's, which the shell's own steps and Effect Schema's synchronous decoders answer.
 */
export type AnyResult<A, E> = Engine.Result<A, E> | Result.Result<A, E>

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

/**
 * The failure of `result`, unwrapped and narrowed by `holds`, when it satisfies it: a success, or a failure that does
 * not, fails the assertion as `operator`, expecting `wanted`.
 */
const failureWhere = <E, F extends E>(
	result: AnyResult<unknown, E>,
	holds: (failure: E) => failure is F,
	wanted: string,
	operator: string,
	why: Why
): F => {
	const read = engineResult(result)
	if (read.ok) {
		return assertionFailed(why, read.value, wanted, operator, `Expected ${wanted}, got a success.`)
	}
	if (!holds(read.error)) {
		return assertionFailed(
			why,
			read.error,
			wanted,
			operator,
			`Expected ${wanted}, got: ${messageOf(read.error)}`
		)
	}
	return read.error
}

/** The failure of `result`, unwrapped: a success fails the assertion. */
export function failed<E>(result: AnyResult<unknown, E>, ...why: Why): E {
	return failureWhere(result, (_failure): _failure is E => true, "a failure", "failed", why)
}

/** A failure of E whose reason is of the tag T, typed by that reason. */
type RefusalOf<E extends { readonly reason: { readonly _tag: string } }, T> = E & {
	readonly reason: Extract<E["reason"], { readonly _tag: T }>
}

/**
 * The failure of `result`, unwrapped and typed by its reason, when its reason's tag is `tag`: a success, or a failure
 * of another reason, fails the assertion. The tag is typed by the failure's own reason (a CompileError's is
 * CompileReasonTag), so a misspelt reason is a compile error; what else the refusal states is checked on the failure's
 * reason, never through its prose.
 */
export function refused<
	E extends { readonly reason: { readonly _tag: string } },
	const T extends E["reason"]["_tag"]
>(result: AnyResult<unknown, E>, tag: T, ...why: Why): RefusalOf<E, T> {
	return failureWhere(
		result,
		(failure): failure is RefusalOf<E, T> => failure.reason._tag === tag,
		`a refusal for ${tag}`,
		"refused",
		why
	)
}

/**
 * Where a CompileError refused in the user's description or program: its reason's location, a refusal of several keys
 * at the first key the compile met. A MalformedArtifact or an ArtifactFormat refuses at a path inside an artifact, never
 * at a source location, so it fails the assertion.
 */
export function refusalLoc(error: CompileError, ...why: Why): SourceLoc {
	const reason = error.reason
	if (reason._tag === "MalformedArtifact" || reason._tag === "ArtifactFormat") {
		return assertionFailed(
			why,
			reason,
			"a refusal at a source location",
			"refusalLoc",
			`Expected a source location, got ${reason._tag}.`
		)
	}
	return reason._tag === "UnrepresentableKey" ? reason.keys[0].at : reason.at
}

/**
 * The one key an UnrepresentableKey refusal names (`refused(r, "UnrepresentableKey")`): a refusal of several keys fails
 * the assertion.
 */
export function refusedKey(
	error: { readonly reason: Extract<CompileReason, { readonly _tag: "UnrepresentableKey" }> },
	...why: Why
): KeyRefusal {
	const keys = error.reason.keys
	if (keys.length !== 1) {
		return assertionFailed(
			why,
			keys,
			"one unrepresentable key",
			"refusedKey",
			`Expected one key, got ${keys.length}.`
		)
	}
	return keys[0]
}

/**
 * Where a location is, as a refusal's domain names it: its label and its path, never its call site, which is where a
 * builder happened to run, and never its printed text (core/loc.ts formatLoc), which formats all three.
 */
export type Place = Readonly<{ label: string; path: ReadonlyArray<string | number> }>

/** The place of a location: what two locations of one place share, compared by deepEqual. */
export const placeOf = (loc: SourceLoc): Place => ({ label: loc.label, path: loc.path })

/**
 * The fields of E whose type is a union of string literals: the fields a refusal's specification can name exactly, a getter
 * included. A field of type string (a CliError's message) is none of them.
 */
type LiteralFields<E> = {
	[K in keyof E]-?: E[K] extends string ? (string extends E[K] ? never : K) : never
}[keyof E]

/**
 * The failure of `result`, unwrapped and typed by `value`, when its field `field` holds `value`: a success, or a
 * failure whose field holds another value, fails the assertion. For an error whose domain is a field other than
 * `reason`, such as a CliError's stage: the field must be one of LiteralFields<E> and the value one of its literals, so
 * a wrong field or value is a compile error; the rest of the refusal is checked on the failure returned.
 */
export function refusedAt<E, K extends LiteralFields<E>, const V extends E[K]>(
	result: AnyResult<unknown, E>,
	field: K,
	value: V,
	...why: Why
): E & { readonly [P in K]: V } {
	return failureWhere(
		result,
		(failure): failure is E & { readonly [P in K]: V } => failure[field] === value,
		`a refusal with ${String(field)} ${String(value)}`,
		"refusedAt",
		why
	)
}

/**
 * The CompileError `thunk` throws, typed by its reason, when its reason's tag is `tag`: for a builder that throws on a
 * malformed call rather than returning a Result. A thunk that returns, throws anything but a CompileError, or throws one
 * of another reason fails the assertion. The tag is a CompileReasonTag, so a misspelt reason is a compile error; what
 * else the refusal states is checked on its reason, never through its prose.
 */
export function throwsRefused<const T extends CompileReasonTag>(
	thunk: () => unknown,
	tag: T,
	...why: Why
): RefusalOf<CompileError, T> {
	const wanted = `a CompileError for ${tag}`
	const outcome = Result.try(thunk)
	if (Result.isSuccess(outcome)) {
		return assertionFailed(
			why,
			outcome.success,
			wanted,
			"throwsRefused",
			`Expected ${wanted}, got a return.`
		)
	}
	const thrown = outcome.failure
	if (!isCompileError(thrown) || !reasonIs(thrown, tag)) {
		return assertionFailed(
			why,
			thrown,
			wanted,
			"throwsRefused",
			`Expected ${wanted}, got: ${messageOf(thrown)}`
		)
	}
	return thrown
}

/** Whether `error`'s reason is of the tag `tag`, which types it by that reason. */
const reasonIs = <T extends CompileReasonTag>(
	error: CompileError,
	tag: T
): error is RefusalOf<CompileError, T> => error.reason._tag === tag

/**
 * The Defect `thunk` raises (@bjornpagen/grizzle-text/base/invariant: defined, invariant, defect, or a compile's
 * DefectLog), every invariant it met broken returned, each what broke and where. A thunk that returns, or throws
 * anything else (a CompileError included), fails the assertion: a defect is a bug in grizzle, never a refusal of
 * anyone's input.
 */
export function throwsDefect(thunk: () => unknown, ...why: Why): NonEmptyReadonlyArray<MetDefect> {
	const wanted = "a defect"
	const outcome = Result.try(thunk)
	if (Result.isSuccess(outcome)) {
		return assertionFailed(
			why,
			outcome.success,
			wanted,
			"throwsDefect",
			`Expected ${wanted}, got a return.`
		)
	}
	const thrown = outcome.failure
	if (!(thrown instanceof Defect)) {
		return assertionFailed(
			why,
			thrown,
			wanted,
			"throwsDefect",
			`Expected ${wanted}, got: ${messageOf(thrown)}`
		)
	}
	return thrown.met
}

/**
 * The failure of `result` when it is the fault `fault`: a success, or another fault, fails the assertion, described as
 * `refused` describes one. For the readers and converters whose failure is a string literal of a fault vocabulary
 * (core/errors.ts ValueFault, kernel/strict.ts StrictFault), the fault is typed by it, so a misspelt fault is a compile
 * error.
 */
export function faulted<E extends string>(
	result: AnyResult<unknown, E>,
	fault: NoInfer<E>,
	...why: Why
): void {
	failureWhere(
		result,
		(failure): failure is E => failure === fault,
		`the fault ${fault}`,
		"faulted",
		why
	)
}

/**
 * A record as grizzle's row decoders deliver it: an object with no prototype, so that a field named like a member of
 * Object.prototype is an ordinary field (packages/engine/src/codec/row.ts). deepEqual compares prototypes, so an expected
 * decoded record is built with this.
 */
export const bareRecord = <T extends object>(fields: T): T =>
	Object.assign({ __proto__: null }, fields)

/** The index `landing` lands on (sql/index-ref.ts IndexLanding): a landing on none fails, naming its request and why. */
export function landedOn(landing: IndexLanding, ...why: Why): IndexRef {
	return landing.kind === "served"
		? landing.index
		: assertionFailed(
				why,
				landing,
				"a landing on an index",
				"landedOn",
				`Expected a landing on an index, got none: the ${landing.label} is served by no index ${unservedText(landing.relation, landing.why)}.`
			)
}
