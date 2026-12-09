import type { CallError } from "#compiler/live/index.ts"
import type { EventFrame, WireJson } from "#compiler/plan/runtime.ts"

/**
 * The frames of a call refused before any member ran (a request line no route serves, a token, a body): its error,
 * encoded by `error`, then its end, as every failed call ends, each a write's frame of its event (live/codec.ts
 * EventFrame), the error's and the end's descriptors every shape shares.
 */
export const refusedFrames = <E extends CallError>(
	error: (value: E) => WireJson,
	refused: E
): readonly [EventFrame<"write">, EventFrame<"write">] => [
	{ event: "error", data: { error: error(refused) } },
	{ event: "end", data: {} }
]
