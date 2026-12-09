import * as Effect from "effect/Effect"
import * as Function from "effect/Function"
import * as Result from "effect/Result"
import type { Result as EngineResult } from "#compiler/plan/common.ts"

/**
 * The shell's bridge to the engine's vocabularies. The engine has no runtime Effect: its steps answer its own Result
 * (core/result.ts), absence is `T | undefined`, and the Option values of a row are spelled by the vocabulary the shell
 * passes (adapter/options.ts rowOptions). The shell carries the same values in Effect.
 */

/** An engine step's answer as an Effect: its value, or its refusal in the error channel. */
export const fromEngine = <A, E>(result: EngineResult<A, E>): Effect.Effect<A, E> =>
	result.ok ? Effect.succeed(result.value) : Effect.fail(result.error)

/** An engine step's answer as Effect's Result, for shell code that composes it with Effect's own. */
export const toResult = <A, E>(result: EngineResult<A, E>): Result.Result<A, E> =>
	result.ok ? Result.succeed(result.value) : Result.fail(result.error)

/**
 * A read of a caller's value at the boundary, over Effect's Result, as the engine's hostRead (core/host.ts) reads one
 * over its own: reading runs the caller's code (a proxy's traps, a getter), and a throw refuses the value with `fault`
 * instead of escaping as a defect.
 */
export const readHost = <A, F>(fault: F, read: () => Result.Result<A, F>): Result.Result<A, F> =>
	Result.flatMap(Result.try({ try: read, catch: () => fault }), Function.identity)
